/**
 * Records store: the single source of truth for finished checks across reloads.
 *
 * An external store for `useSyncExternalStore`. Records are kept newest first, capped at
 * RECORDS_LIMIT, persisted to localStorage under RECORDS_STORAGE_KEY and synced across tabs through
 * the `storage` event. No image data is ever stored. When storage is blocked, corrupt or full the
 * store keeps working in memory for this visit.
 */

import { FEEDBACK_EXPECTED, FEEDBACK_RATING, RECORDS_LIMIT, RECORDS_STORAGE_KEY, RECORDS_STORAGE_VERSION, THUMBNAIL_RECORD_LIMIT, VERDICT } from "@/lib/constants";
import type { CheckItem } from "@/lib/check-types";
import type { FeedbackExpected, FeedbackRating } from "@/lib/feedback";
import { notifyResults } from "@/lib/results-notify";
import type { Verdict } from "@/lib/verdict";

/** Feedback a person gave on one record. */
export interface RecordFeedback {
  rating: FeedbackRating;
  /** What the photo really showed. Only with a "down" rating. */
  expected?: FeedbackExpected;
  /** Optional free text. Only with a "down" rating. */
  comment?: string;
  /** When the feedback was last changed, as an ISO 8601 timestamp. */
  sentAt: string;
  /** True once the server has accepted exactly this feedback. */
  synced: boolean;
}

/** One finished check, as kept across reloads. */
export interface CheckRecord {
  /** Stable id: the server's check id when there is one, otherwise a local id. */
  id: string;
  checkId?: string;
  fileName: string;
  verdict: Verdict;
  /** Probability from 0 to 1 that the photo shows a hot dog. */
  probability: number;
  /** When the answer arrived, as an ISO 8601 timestamp. */
  checkedAt: string;
  durationMs?: number;
  hash?: string;
  feedback?: RecordFeedback;
  /** Size of the chosen file, in bytes. */
  fileSizeBytes?: number;
  /** Who added the photo. Absent means the person using this browser. */
  uploadedBy?: string;
  /** Photos added together share one (the queue's run id). */
  batchId?: string;
  /** Small JPEG data URL, kept only for the newest records. */
  thumbnailUrl?: string;
}

/** Where records are being kept right now. */
export type RecordsPersistence = "storage" | "memory";

type Listener = () => void;

/** Shape written to localStorage. */
interface StoredRecords {
  version: number;
  records: CheckRecord[];
}

const EMPTY_RECORDS: readonly CheckRecord[] = Object.freeze([]);

const listeners = new Set<Listener>();
let records: readonly CheckRecord[] = EMPTY_RECORDS;
let hasLoaded = false;
let persistence: RecordsPersistence = "storage";
let isListeningToStorage = false;

/**
 * Check that a value is a non-empty string.
 *
 * @param value - Any value.
 * @returns True for a string with at least one character.
 */
function isNonEmptyString(value: unknown): value is string {
  try {
    return typeof value === "string" && value.length > 0;
  } catch {
    return false;
  }
}

/**
 * Check that a value is a finite number from 0 to 1.
 *
 * @param value - Any value.
 * @returns True for a probability.
 */
function isProbability(value: unknown): value is number {
  try {
    return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 1;
  } catch {
    return false;
  }
}

/**
 * Check that a string is a parseable ISO timestamp.
 *
 * @param value - Any value.
 * @returns True when the value is a string the Date parser accepts.
 */
function isTimestamp(value: unknown): value is string {
  try {
    return isNonEmptyString(value) && Number.isFinite(Date.parse(value));
  } catch {
    return false;
  }
}

/**
 * Validate stored feedback, dropping anything unexpected.
 *
 * @param value - Parsed JSON.
 * @returns Clean feedback, or undefined when it is not valid.
 */
function toFeedback(value: unknown): RecordFeedback | undefined {
  try {
    if (!value || typeof value !== "object") {
      return undefined;
    }
    const raw = value as Record<string, unknown>;
    const ratings: unknown[] = Object.values(FEEDBACK_RATING);
    const expectedValues: unknown[] = Object.values(FEEDBACK_EXPECTED);
    if (!ratings.includes(raw?.rating) || !isTimestamp(raw?.sentAt)) {
      return undefined;
    }
    const feedback: RecordFeedback = {
      rating: raw.rating as FeedbackRating,
      sentAt: raw.sentAt as string,
      synced: raw?.synced === true,
    };
    if (feedback.rating === FEEDBACK_RATING.down && expectedValues.includes(raw?.expected)) {
      feedback.expected = raw.expected as FeedbackExpected;
    }
    if (feedback.rating === FEEDBACK_RATING.down && isNonEmptyString(raw?.comment)) {
      feedback.comment = raw.comment;
    }
    return feedback;
  } catch {
    return undefined;
  }
}

/**
 * Validate one stored record, dropping anything unexpected. Unknown fields are not kept.
 *
 * @param value - Parsed JSON.
 * @returns A clean record, or null when it is not valid.
 */
export function toRecord(value: unknown): CheckRecord | null {
  try {
    if (!value || typeof value !== "object") {
      return null;
    }
    const raw = value as Record<string, unknown>;
    const verdicts: unknown[] = Object.values(VERDICT);
    if (!isNonEmptyString(raw?.id) || !verdicts.includes(raw?.verdict) || !isProbability(raw?.probability)) {
      return null;
    }
    if (!isTimestamp(raw?.checkedAt) || typeof raw?.fileName !== "string") {
      return null;
    }
    const record: CheckRecord = {
      id: raw.id,
      fileName: raw.fileName,
      verdict: raw.verdict as Verdict,
      probability: raw.probability,
      checkedAt: raw.checkedAt,
    };
    if (isNonEmptyString(raw?.checkId)) {
      record.checkId = raw.checkId;
    }
    if (typeof raw?.durationMs === "number" && Number.isFinite(raw.durationMs) && raw.durationMs >= 0) {
      record.durationMs = raw.durationMs;
    }
    if (isNonEmptyString(raw?.hash)) {
      record.hash = raw.hash;
    }
    if (typeof raw?.fileSizeBytes === "number" && Number.isFinite(raw.fileSizeBytes) && raw.fileSizeBytes >= 0) {
      record.fileSizeBytes = raw.fileSizeBytes;
    }
    if (isNonEmptyString(raw?.uploadedBy)) {
      record.uploadedBy = raw.uploadedBy;
    }
    if (isNonEmptyString(raw?.batchId)) {
      record.batchId = raw.batchId;
    }
    if (typeof raw?.thumbnailUrl === "string" && raw.thumbnailUrl.startsWith("data:image/jpeg;base64,")) {
      record.thumbnailUrl = raw.thumbnailUrl;
    }
    const feedback = toFeedback(raw?.feedback);
    if (feedback) {
      record.feedback = feedback;
    }
    return record;
  } catch {
    return null;
  }
}

/**
 * Validate a whole stored list: drop invalid and duplicate records, sort newest first, cap the length.
 *
 * @param value - Parsed JSON: the stored object, or a bare array.
 * @returns Clean records, newest first.
 */
export function toRecords(value: unknown): CheckRecord[] {
  try {
    const list = Array.isArray(value) ? value : (value as Partial<StoredRecords> | null)?.records;
    if (!Array.isArray(list)) {
      return [];
    }
    const seen = new Set<string>();
    const clean: CheckRecord[] = [];
    list.forEach((entry: unknown) => {
      const record = toRecord(entry);
      if (!record || seen.has(record.id) || (record.checkId && seen.has(record.checkId))) {
        return;
      }
      seen.add(record.id);
      if (record.checkId) {
        seen.add(record.checkId);
      }
      clean.push(record);
    });
    clean.sort((first, second) => Date.parse(second.checkedAt) - Date.parse(first.checkedAt));
    return clean.slice(0, RECORDS_LIMIT);
  } catch {
    return [];
  }
}

/**
 * Read records from localStorage.
 *
 * @returns Stored records, or null when storage cannot be read.
 */
function readStored(): CheckRecord[] | null {
  try {
    const text = window.localStorage.getItem(RECORDS_STORAGE_KEY);
    if (!text) {
      return [];
    }
    return toRecords(JSON.parse(text));
  } catch {
    return null;
  }
}

/**
 * Drop thumbnails from all but the newest `keep` records.
 *
 * @param list - Records, newest first.
 * @param keep - How many of the newest records keep their thumbnail.
 * @returns The records, with older thumbnails removed.
 */
function limitThumbnails(list: readonly CheckRecord[], keep: number): CheckRecord[] {
  try {
    return list.map((record, index) => {
      if (index < keep || !record.thumbnailUrl) {
        return record;
      }
      const withoutThumbnail: CheckRecord = { ...record };
      delete withoutThumbnail.thumbnailUrl;
      return withoutThumbnail;
    });
  } catch {
    return [...list];
  }
}

/**
 * Save records to localStorage. Only the newest THUMBNAIL_RECORD_LIMIT records keep a thumbnail.
 * When storage is full, thumbnails are dropped first; then the oldest half of the records is
 * dropped from what is saved (the page keeps them in memory); when that still fails the store
 * keeps working in memory only.
 *
 * @param next - Records to save.
 */
function writeStored(next: readonly CheckRecord[]): void {
  try {
    const attempts: CheckRecord[][] = [
      limitThumbnails(next, THUMBNAIL_RECORD_LIMIT),
      limitThumbnails(next, 0),
      limitThumbnails(next.slice(0, Math.floor(next.length / 2)), 0),
    ];
    for (const attempt of attempts) {
      try {
        const payload: StoredRecords = { version: RECORDS_STORAGE_VERSION, records: attempt };
        window.localStorage.setItem(RECORDS_STORAGE_KEY, JSON.stringify(payload));
        persistence = "storage";
        return;
      } catch {
        // Try again with less data.
      }
    }
    persistence = "memory";
  } catch {
    persistence = "memory";
  }
}

/**
 * Tell every subscriber that records changed.
 */
function emit(): void {
  try {
    listeners.forEach((listener) => listener?.());
  } catch {
    // A failing subscriber must not stop the others; they re-read on their next render.
  }
}

/**
 * Replace all records, save them and notify subscribers.
 *
 * @param next - New records, newest first.
 */
function commit(next: readonly CheckRecord[]): void {
  try {
    records = next.length === 0 ? EMPTY_RECORDS : limitThumbnails(next.slice(0, RECORDS_LIMIT), THUMBNAIL_RECORD_LIMIT);
    hasLoaded = true;
    writeStored(records);
    emit();
  } catch {
    // Keep the previous records.
  }
}

/**
 * Pick up changes made in another tab.
 *
 * @param event - The storage event.
 */
function handleStorage(event: StorageEvent): void {
  try {
    if (event?.key !== RECORDS_STORAGE_KEY && event?.key !== null) {
      return;
    }
    const stored = readStored();
    if (stored === null) {
      return;
    }
    records = stored.length === 0 ? EMPTY_RECORDS : stored;
    emit();
  } catch {
    // This tab keeps its own copy until the next change.
  }
}

/**
 * Subscribe to record changes. Designed for `useSyncExternalStore`.
 *
 * @param listener - Called whenever records change.
 * @returns A function that removes the subscription.
 */
export function subscribeToRecords(listener: Listener): () => void {
  try {
    listeners.add(listener);
    if (!isListeningToStorage && typeof window !== "undefined") {
      window.addEventListener("storage", handleStorage);
      isListeningToStorage = true;
    }
    return () => {
      try {
        listeners.delete(listener);
        if (listeners.size === 0 && isListeningToStorage) {
          window.removeEventListener("storage", handleStorage);
          isListeningToStorage = false;
        }
      } catch {
        // Already gone.
      }
    };
  } catch {
    return () => undefined;
  }
}

/**
 * All records, newest first. Reads localStorage the first time it is called in the browser.
 * Returns the same array until records change, as `useSyncExternalStore` requires.
 *
 * @returns Records, newest first.
 */
export function getRecords(): readonly CheckRecord[] {
  try {
    if (!hasLoaded && typeof window !== "undefined") {
      hasLoaded = true;
      const stored = readStored();
      if (stored === null) {
        persistence = "memory";
      } else {
        records = stored.length === 0 ? EMPTY_RECORDS : stored;
      }
    }
    return records;
  } catch {
    return EMPTY_RECORDS;
  }
}

/**
 * Records during server rendering: none.
 *
 * @returns An empty list.
 */
export function getServerRecords(): readonly CheckRecord[] {
  try {
    return EMPTY_RECORDS;
  } catch {
    return EMPTY_RECORDS;
  }
}

/**
 * Whether records are being saved to storage or only kept in memory for this visit.
 *
 * @returns "storage" or "memory".
 */
export function getRecordsPersistence(): RecordsPersistence {
  try {
    return persistence;
  } catch {
    return "memory";
  }
}

/**
 * Find one record by its id or check id.
 *
 * @param idOrCheckId - Record id or server check id.
 * @returns The record, or undefined.
 */
export function getRecord(idOrCheckId: string): CheckRecord | undefined {
  try {
    if (!idOrCheckId) {
      return undefined;
    }
    return getRecords().find((record) => record.id === idOrCheckId || record.checkId === idOrCheckId);
  } catch {
    return undefined;
  }
}

/**
 * Add a finished check. Idempotent: a record whose id or check id is already stored is left alone.
 *
 * @param record - The record to add.
 * @returns True when the record was added.
 */
export function addRecord(record: CheckRecord): boolean {
  try {
    const clean = toRecord(record);
    if (!clean) {
      return false;
    }
    const current = getRecords();
    const exists = current.some(
      (entry) =>
        entry.id === clean.id || (clean.checkId !== undefined && (entry.checkId === clean.checkId || entry.id === clean.checkId)),
    );
    if (exists) {
      return false;
    }
    commit([clean, ...current]);
    return true;
  } catch {
    return false;
  }
}

/**
 * Set, change or remove the feedback on a record.
 *
 * @param id - Record id.
 * @param feedback - New feedback, or undefined to remove it.
 * @returns True when the record was found.
 */
export function setFeedback(id: string, feedback: RecordFeedback | undefined): boolean {
  try {
    const current = getRecords();
    const index = current.findIndex((record) => record.id === id);
    if (index < 0) {
      return false;
    }
    const next = [...current];
    const updated: CheckRecord = { ...current[index] };
    if (feedback) {
      updated.feedback = feedback;
    } else {
      delete updated.feedback;
    }
    next[index] = updated;
    commit(next);
    return true;
  } catch {
    return false;
  }
}

/**
 * Put records back exactly as they were, for Undo.
 *
 * @param snapshot - Records taken before a change.
 */
function restoreRecords(snapshot: readonly CheckRecord[]): void {
  try {
    const merged = toRecords([...getRecords(), ...snapshot]);
    commit(merged);
    notifyResults.success("recordsRestored");
  } catch {
    // Nothing to restore.
  }
}

/**
 * Remove every record, with an Undo button on the toast.
 */
export function clearRecords(): void {
  try {
    const snapshot = getRecords();
    if (snapshot.length === 0) {
      return;
    }
    commit(EMPTY_RECORDS);
    notifyResults.success("recordsCleared", undefined, {
      action: { labelKey: "undo", onAction: () => restoreRecords(snapshot) },
    });
  } catch {
    // Records stay as they were.
  }
}

/**
 * Stable record id for a queue item: the server check id, or a local id from the time and item id.
 *
 * @param item - A finished queue item.
 * @returns The record id, or undefined when the item has no answer yet.
 */
export function recordIdFor(item: Pick<CheckItem, "id" | "checkId" | "checkedAt" | "finishedAt">): string | undefined {
  try {
    if (item?.checkId) {
      return item.checkId;
    }
    const time = item?.checkedAt ?? (item?.finishedAt ? new Date(item.finishedAt).toISOString() : undefined);
    if (!time) {
      return undefined;
    }
    return `local:${time}:${item.id}`;
  } catch {
    return undefined;
  }
}

/** Extra details for {@link recordFinishedItem}. */
export interface RecordDetails {
  /** Name of the signed-in person. Empty or absent shows as "You". */
  uploadedBy?: string;
}

/** Short id for this page load, so batch ids from different visits never collide. */
let sessionId: string | null = null;

/**
 * Short random id created once per page load.
 *
 * @returns The session id.
 */
function getSessionId(): string {
  try {
    if (sessionId) {
      return sessionId;
    }
    const uuid = globalThis.crypto?.randomUUID?.();
    sessionId = (uuid ?? `${Date.now().toString(36)}${Math.floor(performance.now() * 1000).toString(36)}`).slice(0, 8);
    return sessionId;
  } catch {
    sessionId = Date.now().toString(36);
    return sessionId;
  }
}

/**
 * Bridge for the checker: call when a queue item changes. Only a finished item with an answer is
 * recorded, and calling it again for the same item is a no-op. File size and thumbnail come from
 * the item itself; photos added together share a batch id that is unique across page loads.
 *
 * @param item - The queue item.
 * @param details - Optional extra details, such as the signed-in user name.
 * @returns The record id when the item is (or already was) recorded.
 */
export function recordFinishedItem(item: CheckItem, details?: RecordDetails): string | undefined {
  try {
    if (item?.status !== "done" || !item?.result) {
      return undefined;
    }
    const id = recordIdFor(item);
    if (!id) {
      return undefined;
    }
    const uploadedBy = details?.uploadedBy?.trim();
    addRecord({
      id,
      checkId: item.checkId,
      fileName: item.fileName ?? "",
      verdict: item.result.verdict,
      probability: item.result.probability,
      checkedAt: item.checkedAt ?? new Date(item.finishedAt ?? Date.now()).toISOString(),
      durationMs: item.durationMs,
      hash: item.hash,
      fileSizeBytes: item.fileSizeBytes,
      batchId: `run-${getSessionId()}-${item.runId}`,
      thumbnailUrl: item.thumbnailUrl,
      ...(uploadedBy ? { uploadedBy } : {}),
    });
    return id;
  } catch {
    return undefined;
  }
}
