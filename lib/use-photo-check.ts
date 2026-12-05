"use client";

import { useEffect, useEffectEvent, useMemo, useReducer, useRef } from "react";
import { codeError, isCheckError } from "@/lib/check-error";
import { pauseChecksUntil, returnCheckSlot, takeCheckSlot } from "@/lib/check-rate-limit";
import type {
  CheckActions,
  CheckErrorCode,
  CheckEvent,
  CheckIssue,
  CheckItem,
  CheckNotice,
  PickOutcome,
  CheckSummary,
  PhotoCheckOptions,
  PhotoPick,
  QueuePause,
  RunProgress,
} from "@/lib/check-types";
import {
  CHECK_ABORT_REASON,
  CHECK_CONCURRENCY,
  CHECK_EVENT_ID,
  CHECK_ITEMS_LIMIT,
  MAX_BATCH_SIZE,
  NOTICE_NAMES_LIMIT,
  RESULT_CACHE_LIMIT,
} from "@/lib/constants";
import { describeResult } from "@/lib/describe-result";
import { getPreferences } from "@/lib/display-preferences";
import { getSpeechLang, translateActive } from "@/lib/i18n/core";
import { fingerprintPhoto } from "@/lib/photo-hash";
import { pickFromPaste } from "@/lib/pick-photo";
import { prepareImage } from "@/lib/prepare-image";
import { makeThumbnail } from "@/lib/thumbnail";
import { isBrowserOnline, requestVerdict, type VerdictAnswer } from "@/lib/request-verdict";
import { createResultCache, type ResultCache } from "@/lib/result-cache";
import { useOnlineStatus, useSecondsUntil } from "@/lib/use-browser-status";

/** A rate limit pause as stored. Offline pauses are not stored; they follow the browser's status. */
interface StoredPause {
  reason: "clientLimit" | "serverLimit";
  until: number;
  serverCode?: string;
  serverMessage?: string;
}

/** Everything the reducer owns. */
export interface QueueState {
  /** Every photo, in the order it was added. */
  items: CheckItem[];
  pause: StoredPause | null;
  /** Messages about the photos most recently offered. */
  notices: CheckNotice[];
  /** Counts for the files most recently offered. */
  lastPick: PickOutcome | null;
}

/** A photo about to join the queue. */
interface NewItem {
  id: number;
  fileName: string;
  previewUrl: string | null;
  fileSizeBytes?: number;
}

/** Changes to the queue. Item actions with an `attempt` are ignored once that attempt is no longer current. */
export type QueueAction =
  | { type: "add"; items: NewItem[]; notices: CheckNotice[]; at: number; pick: PickOutcome }
  | { type: "start"; id: number; attempt: number; at: number }
  | {
      type: "succeed";
      id: number;
      attempt: number;
      at: number;
      answer: VerdictAnswer;
      hash: string | null;
      durationMs: number;
      fromCache: boolean;
      thumbnailUrl?: string;
    }
  | { type: "fail"; id: number; attempt: number; at: number; issue: CheckIssue; hash: string | null }
  | { type: "wait"; id: number; attempt: number; pause: StoredPause | null; hash: string | null }
  | { type: "cancel"; ids: number[] | null; at: number }
  | { type: "retry"; ids: number[] | null; at: number };

/** Options for {@link usePhotoCheck}. */
export interface UsePhotoCheckOptions extends PhotoCheckOptions {
  /**
   * Called once per item id when the item reaches `done`, after it is on screen. Never called
   * twice for the same id, across re-renders and Fast Refresh. Errors and cancellations are not
   * reported, because a retried item may still finish.
   */
  onItemFinished?: (item: CheckItem) => void;
  /**
   * Called with the photos pasted anywhere on the page, instead of adding them to the queue
   * straight away. Lets the interface hold them until the person starts the check.
   */
  onPastePick?: (pick: PhotoPick) => void;
}

/** What the hook gives the interface. */
export interface PhotoCheck {
  items: CheckItem[];
  summary: CheckSummary;
  actions: CheckActions;
}

/** A prepared upload kept so a retry does not prepare the photo again. */
interface PreparedPhoto {
  upload: Blob;
  hash: string | null;
  /** Small JPEG data URL for the gallery and history, when the browser could make one. */
  thumbnailUrl?: string;
}

/** The chosen file behind an item, kept until the item is done. */
interface ItemSource {
  file: Blob;
  key: string;
}

/** Client error codes that mean the file itself is the problem, so trying again cannot help. */
const FILE_ERROR_CODES: readonly CheckErrorCode[] = ["emptyFile", "notAnImage", "cannotOpen", "photoTooLarge", "tooLargeToSend"];

/** State before any photo is added. */
const INITIAL_STATE: QueueState = { items: [], pause: null, notices: [], lastPick: null };

/**
 * Tell whether an item is waiting or being checked.
 *
 * @param item - The item.
 * @returns True for `queued` and `checking`.
 */
export function isPending(item: CheckItem | null | undefined): boolean {
  try {
    return item?.status === "queued" || item?.status === "checking";
  } catch {
    return false;
  }
}

/**
 * Tell whether checking an item again could help.
 *
 * @param item - The item.
 * @returns True for cancelled items and for failures that are not about the file itself.
 */
export function isRetryable(item: CheckItem | null | undefined): boolean {
  try {
    if (item?.status === "cancelled") {
      return true;
    }
    return item?.status === "error" && !FILE_ERROR_CODES.includes(item?.error?.code ?? "unknown");
  } catch {
    return false;
  }
}

/**
 * Work out which run new or retried photos join: the current one while anything
 * is pending, otherwise a new one.
 *
 * @param items - Current items.
 * @returns The run id.
 */
function joiningRunId(items: CheckItem[]): number {
  try {
    const latest = items.reduce((highest, item) => Math.max(highest, item?.runId ?? 0), 0);
    return items.some(isPending) ? latest : latest + 1;
  } catch {
    return 1;
  }
}

/**
 * Drop the oldest finished items once the list is over its limit.
 *
 * @param items - Items, oldest first.
 * @returns Items within the limit. Pending items are never dropped.
 */
function pruneItems(items: CheckItem[]): CheckItem[] {
  try {
    let excess = items.length - CHECK_ITEMS_LIMIT;
    if (excess <= 0) {
      return items;
    }
    return items.filter((item) => {
      if (excess > 0 && !isPending(item)) {
        excess -= 1;
        return false;
      }
      return true;
    });
  } catch {
    return items;
  }
}

/**
 * Apply a change to the item an action is about, when that action is still current.
 *
 * @param state - Current state.
 * @param id - Item id.
 * @param attempt - Attempt the action belongs to.
 * @param change - Builds the updated item.
 * @returns The new item list, or null when the action is stale.
 */
function updateCurrent(
  state: QueueState,
  id: number,
  attempt: number,
  change: (item: CheckItem) => CheckItem,
): CheckItem[] | null {
  try {
    const target = state.items.find((item) => item.id === id);
    if (target?.status !== "checking" || target?.attempt !== attempt) {
      return null;
    }
    return state.items.map((item) => (item.id === id ? change(item) : item));
  } catch {
    return null;
  }
}

/**
 * The single source of truth for the photo check queue.
 *
 * @param state - Current state.
 * @param action - What happened.
 * @returns The next state. Unchanged for stale or unknown actions.
 */
export function queueReducer(state: QueueState, action: QueueAction): QueueState {
  try {
    if (action.type === "add") {
      const runId = joiningRunId(state.items);
      const added: CheckItem[] = action.items.map((item) => ({
        ...item,
        status: "queued",
        queuedAt: action.at,
        runId,
        attempt: 0,
      }));
      return {
        ...state,
        items: pruneItems([...state.items, ...added]),
        notices: action.notices,
        lastPick: action.pick,
      };
    }
    if (action.type === "start") {
      const target = state.items.find((item) => item.id === action.id);
      if (!isPending(target)) {
        return state;
      }
      const pause = state.pause && state.pause.until <= action.at ? null : state.pause;
      const items = state.items.map((item): CheckItem =>
        item.id === action.id
          ? { ...item, status: "checking", attempt: action.attempt, startedAt: action.at, finishedAt: undefined }
          : item,
      );
      return { ...state, items, pause };
    }
    if (action.type === "succeed") {
      const items = updateCurrent(state, action.id, action.attempt, (item) => ({
        ...item,
        status: "done",
        result: action.answer.result,
        checkId: action.answer.checkId,
        hash: action.hash ?? undefined,
        fromCache: action.fromCache,
        thumbnailUrl: action.thumbnailUrl ?? item.thumbnailUrl,
        durationMs: action.durationMs,
        checkedAt: new Date(action.at).toISOString(),
        finishedAt: action.at,
        error: undefined,
      }));
      return items ? { ...state, items } : state;
    }
    if (action.type === "fail") {
      const items = updateCurrent(state, action.id, action.attempt, (item) => ({
        ...item,
        status: "error",
        error: action.issue,
        hash: action.hash ?? item.hash,
        finishedAt: action.at,
      }));
      return items ? { ...state, items } : state;
    }
    if (action.type === "wait") {
      const items = updateCurrent(state, action.id, action.attempt, (item) => ({
        ...item,
        status: "queued",
        hash: action.hash ?? item.hash,
      }));
      if (!items) {
        return state;
      }
      const pause =
        action.pause && action.pause.until > (state.pause?.until ?? 0) ? action.pause : state.pause;
      return { ...state, items, pause };
    }
    if (action.type === "cancel") {
      const items = state.items.map((item): CheckItem =>
        isPending(item) && (action.ids === null || action.ids.includes(item.id))
          ? { ...item, status: "cancelled", finishedAt: action.at }
          : item,
      );
      return { ...state, items };
    }
    if (action.type === "retry") {
      const runId = joiningRunId(state.items);
      const items = state.items.map((item): CheckItem => {
        const isTarget = action.ids === null ? item.status === "error" : action.ids.includes(item.id);
        if (!isTarget || !isRetryable(item)) {
          return item;
        }
        return { ...item, status: "queued", error: undefined, queuedAt: action.at, finishedAt: undefined, runId };
      });
      return { ...state, items };
    }
    return state;
  } catch {
    return state;
  }
}

/**
 * Pick the photo to feature in the answer panel: the most recently finished one
 * since photos were last added or retried, otherwise the first of those photos
 * that is being checked, otherwise the first of them.
 *
 * @param items - All items.
 * @returns The featured item, or null when there are none.
 */
function pickFeatured(items: CheckItem[]): CheckItem | null {
  try {
    if (items.length === 0) {
      return null;
    }
    const latestQueuedAt = items.reduce((latest, item) => Math.max(latest, item.queuedAt), 0);
    const finishedSince = items.filter((item) => (item.finishedAt ?? -1) >= latestQueuedAt);
    if (finishedSince.length > 0) {
      return finishedSince.reduce((newest, item) =>
        (item.finishedAt ?? 0) > (newest.finishedAt ?? 0) ||
        ((item.finishedAt ?? 0) === (newest.finishedAt ?? 0) && item.id > newest.id)
          ? item
          : newest,
      );
    }
    const latestBatch = items.filter((item) => item.queuedAt === latestQueuedAt);
    return latestBatch.find((item) => item.status === "checking") ?? latestBatch[0] ?? null;
  } catch {
    return items[items.length - 1] ?? null;
  }
}

/**
 * Work out everything the interface needs from the state.
 *
 * @param state - Queue state.
 * @param isOnline - Whether the browser reports a connection.
 * @param waitSeconds - Seconds left on the stored pause.
 * @returns The summary.
 */
export function summarize(state: QueueState, isOnline: boolean, waitSeconds: number): CheckSummary {
  const empty: RunProgress = { id: 0, total: 0, finished: 0, done: 0, failed: 0, cancelled: 0, isRunning: false };
  try {
    const { items } = state;
    /**
     * Count items with a status.
     *
     * @param list - Items to count.
     * @param status - Status to look for.
     * @returns How many items have it.
     */
    const count = (list: CheckItem[], status: CheckItem["status"]): number => {
      try {
        return list.filter((item) => item.status === status).length;
      } catch {
        return 0;
      }
    };
    const runId = items.reduce((highest, item) => Math.max(highest, item.runId), 0);
    const runItems = items.filter((item) => item.runId === runId);
    const run: RunProgress = {
      id: runId,
      total: runItems.length,
      done: count(runItems, "done"),
      failed: count(runItems, "error"),
      cancelled: count(runItems, "cancelled"),
      finished: runItems.filter((item) => !isPending(item)).length,
      isRunning: runItems.some(isPending),
    };
    const isRunning = items.some(isPending);
    let pause: QueuePause | null = null;
    if (isRunning && state.pause && waitSeconds > 0) {
      pause = { ...state.pause, seconds: waitSeconds };
    } else if (isRunning && !isOnline) {
      pause = { reason: "offline", seconds: 0 };
    }
    return {
      total: items.length,
      queued: count(items, "queued"),
      checking: count(items, "checking"),
      done: count(items, "done"),
      failed: count(items, "error"),
      cancelled: count(items, "cancelled"),
      isRunning,
      run,
      featured: pickFeatured(items),
      pause,
      isOnline,
      notices: state.notices,
      lastPick: state.lastPick ?? null,
    };
  } catch {
    return {
      total: 0,
      queued: 0,
      checking: 0,
      done: 0,
      failed: 0,
      cancelled: 0,
      isRunning: false,
      run: empty,
      featured: null,
      pause: null,
      isOnline,
      notices: [],
      lastPick: null,
    };
  }
}

/**
 * Build a key that identifies a chosen file, so the same photo is not queued twice.
 *
 * @param file - The chosen file.
 * @param fallbackId - Used for plain blobs, which have no name or date.
 * @returns The key.
 */
function sourceKey(file: Blob, fallbackId: number): string {
  try {
    if (file instanceof File) {
      return [file.name, file.size, file.type, file.lastModified].join("|");
    }
    return `blob|${fallbackId}`;
  } catch {
    return `blob|${fallbackId}`;
  }
}

/**
 * Release a preview URL created with `URL.createObjectURL`.
 *
 * @param url - The URL to release.
 */
function releasePreview(url: string | null | undefined): void {
  try {
    if (!url) {
      return;
    }
    URL.revokeObjectURL(url);
  } catch {
    // The URL was already released.
  }
}

/**
 * Speak text when "Read results aloud" is switched on.
 *
 * @param text - Sentence to speak.
 */
function speak(text: string): void {
  try {
    if (!text || !getPreferences()?.readAloud || !window.speechSynthesis) {
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = getSpeechLang();
    window.speechSynthesis.speak(utterance);
  } catch {
    // Speech is optional. Results are still shown and announced to screen readers.
  }
}

/**
 * Milliseconds since an arbitrary start, for measuring durations without clock changes.
 *
 * @returns A monotonic time in milliseconds.
 */
function monotonicNow(): number {
  try {
    return performance.now();
  } catch {
    return Date.now();
  }
}

/** Values last seen by the event reporter, to tell what changed. */
interface ReportedState {
  isOnline: boolean | null;
  pauseReason: QueuePause["reason"] | null;
  runId: number;
  isRunning: boolean;
  notices: CheckNotice[];
}

/**
 * Work out which toast-worthy events happened between two renders.
 *
 * @param previous - Values seen last time.
 * @param summary - Current summary.
 * @param notices - Current notices array; a new array means photos were just offered.
 * @returns The events, in the order they should be shown.
 */
export function detectEvents(previous: ReportedState, summary: CheckSummary, notices: CheckNotice[]): CheckEvent[] {
  try {
    const events: CheckEvent[] = [];
    const { run } = summary;
    if (previous.isOnline !== null && previous.isOnline !== summary.isOnline) {
      events.push({
        id: CHECK_EVENT_ID.connection,
        code: summary.isOnline ? "backOnline" : "wentOffline",
        tone: summary.isOnline ? "success" : "warning",
      });
    }
    const pauseReason = summary.pause?.reason === "offline" ? null : (summary.pause?.reason ?? null);
    if (pauseReason && !previous.pauseReason) {
      events.push({
        id: CHECK_EVENT_ID.pause,
        code: "paused",
        values: { seconds: summary.pause?.seconds ?? 0 },
        tone: "warning",
      });
    } else if (!pauseReason && previous.pauseReason && summary.isRunning) {
      events.push({ id: CHECK_EVENT_ID.pause, code: "resumed", tone: "info" });
    }
    if (notices !== previous.notices) {
      notices.forEach((notice) => {
        events.push({
          id: `${CHECK_EVENT_ID.skippedPrefix}${notice.code}`,
          code: "photosSkipped",
          values: notice.values,
          tone: "warning",
          notice,
        });
      });
    }
    const runJustFinished = run.id === previous.runId && previous.isRunning && !run.isRunning;
    if (runJustFinished && run.total > 1) {
      events.push({
        id: `${CHECK_EVENT_ID.runPrefix}${run.id}`,
        code: "runFinished",
        values: { done: run.done, total: run.total, failed: run.failed, cancelled: run.cancelled },
        tone: run.failed > 0 ? "warning" : "success",
      });
    }
    return events;
  } catch {
    return [];
  }
}

/**
 * Own the photo check queue: adding photos, preparing and fingerprinting them,
 * checking a few at a time, pausing for rate limits and lost connections,
 * cancelling, retrying, and releasing previews.
 *
 * Guarantees:
 * - At most {@link CHECK_CONCURRENCY} requests run at once, each with its own AbortController.
 * - A photo already waiting or being checked is not queued again.
 * - Photos with the same prepared bytes are answered from memory, or share one request.
 * - One failure never stops the rest; each failed photo can be tried again.
 * - Rate limits (from this browser or the server) and going offline pause the queue,
 *   which carries on by itself afterwards. No photo fails because of them.
 * - Outcomes for an attempt that is no longer current are ignored.
 * - Preview URLs are released once nothing shows them, and all of them on unmount.
 * - Toast-worthy events (batch finished, offline and back online, pause and resume,
 *   photos skipped) are passed to `options.onEvent` as codes and values.
 *
 * @param options - Optional event and finished-item callbacks.
 * @returns Items, a summary worked out from them, and actions.
 */
export function usePhotoCheck(options?: UsePhotoCheckOptions): PhotoCheck {
  const [state, dispatch] = useReducer(queueReducer, INITIAL_STATE);
  const isOnline = useOnlineStatus();
  const waitSeconds = useSecondsUntil(state.pause?.until ?? null);
  const summary = useMemo(() => summarize(state, isOnline, waitSeconds), [state, isOnline, waitSeconds]);
  const isHeld = !isOnline || (state.pause !== null && waitSeconds > 0);

  const counterRef = useRef(0);
  /** Requests in flight, by item id. The source of truth for how many checks are running. */
  const runningRef = useRef<Map<number, AbortController>>(new Map());
  const sourcesRef = useRef<Map<number, ItemSource>>(new Map());
  const preparedRef = useRef<Map<number, PreparedPhoto>>(new Map());
  /** Requests in flight, by photo fingerprint, so duplicates can share one. */
  const inflightRef = useRef<Map<string, Promise<VerdictAnswer>>>(new Map());
  const cacheRef = useRef<ResultCache<VerdictAnswer> | null>(null);
  /** Preview URLs not yet released, mapped to the id of their item. */
  const previewsRef = useRef<Map<string, number>>(new Map());
  /** Highest item id seen in committed state. Newer previews may not be committed yet. */
  const newestShownRef = useRef(0);
  /** Run and progress last read aloud, so each finished run is spoken once. */
  const spokenRef = useRef("");
  /** Ids of items already passed to `onItemFinished`. */
  const finishedReportedRef = useRef<Set<number>>(new Set());
  /** Values last seen by the event reporter. */
  const reportedRef = useRef<ReportedState>({
    isOnline: null,
    pauseReason: null,
    runId: 0,
    isRunning: false,
    notices: INITIAL_STATE.notices,
  });

  /**
   * Get the result cache, creating it on first use.
   *
   * @returns The cache.
   */
  function getCache(): ResultCache<VerdictAnswer> {
    try {
      cacheRef.current ??= createResultCache<VerdictAnswer>(RESULT_CACHE_LIMIT);
      return cacheRef.current;
    } catch {
      return createResultCache<VerdictAnswer>(RESULT_CACHE_LIMIT);
    }
  }

  /**
   * Forget the running request for an item, if it is still the one given.
   *
   * @param id - Item id.
   * @param controller - The controller of the attempt that is ending.
   */
  function release(id: number, controller: AbortController): void {
    try {
      if (runningRef.current.get(id) === controller) {
        runningRef.current.delete(id);
      }
    } catch {
      // The slot frees up when the item settles.
    }
  }

  /**
   * Forget the file and prepared upload behind an item that no longer needs them.
   *
   * @param id - Item id.
   */
  function forgetSource(id: number): void {
    try {
      sourcesRef.current.delete(id);
      preparedRef.current.delete(id);
    } catch {
      // Released when the page closes.
    }
  }

  /**
   * Prepare and fingerprint an item's photo, reusing an earlier preparation.
   *
   * @param id - Item id.
   * @returns The upload and its fingerprint.
   * @throws {CheckError} The photo cannot be opened or prepared.
   */
  async function prepareItem(id: number): Promise<PreparedPhoto> {
    try {
      const existing = preparedRef.current.get(id);
      if (existing) {
        return existing;
      }
      const source = sourcesRef.current.get(id)?.file;
      if (!source) {
        throw codeError("cannotOpen");
      }
      const upload = await prepareImage(source);
      const [hash, thumbnailUrl] = await Promise.all([fingerprintPhoto(upload), makeThumbnail(upload)]);
      const prepared: PreparedPhoto = { upload, hash, thumbnailUrl };
      preparedRef.current.set(id, prepared);
      return prepared;
    } catch (error) {
      throw isCheckError(error) ? error : codeError("cannotOpen");
    }
  }

  /**
   * Get an answer for a prepared photo: from memory, from a request another item
   * already sent for the same photo, or from a new request.
   *
   * @param id - Item id.
   * @param attempt - Attempt number.
   * @param controller - Controller for this attempt.
   * @param prepared - The prepared photo.
   */
  async function answerItem(id: number, attempt: number, controller: AbortController, prepared: PreparedPhoto): Promise<void> {
    const { signal } = controller;
    const { hash } = prepared;
    let request: Promise<VerdictAnswer> | undefined;
    let slotStamp: number | null = null;
    try {
      const cached = getCache().get(hash);
      if (cached) {
        release(id, controller);
        forgetSource(id);
        dispatch({ type: "succeed", id, attempt, at: Date.now(), answer: cached, hash, durationMs: 0, fromCache: true, thumbnailUrl: prepared.thumbnailUrl });
        return;
      }
      const shared = hash ? inflightRef.current.get(hash) : undefined;
      if (shared) {
        try {
          const answer = await shared;
          if (signal.aborted) {
            return;
          }
          release(id, controller);
          forgetSource(id);
          dispatch({
            type: "succeed",
            id,
            attempt,
            at: Date.now(),
            answer,
            hash,
            durationMs: 0,
            fromCache: true,
            thumbnailUrl: prepared.thumbnailUrl,
          });
          return;
        } catch {
          // The other request failed or was cancelled. This item sends its own.
        }
      }
      if (signal.aborted) {
        return;
      }
      if (!isBrowserOnline()) {
        release(id, controller);
        dispatch({ type: "wait", id, attempt, pause: null, hash });
        return;
      }
      const slot = takeCheckSlot();
      if (!slot.allowed) {
        release(id, controller);
        dispatch({ type: "wait", id, attempt, pause: { reason: "clientLimit", until: slot.retryAt }, hash });
        return;
      }
      slotStamp = slot.stamp;
      const sentAt = monotonicNow();
      request = requestVerdict(prepared.upload, signal);
      if (hash) {
        inflightRef.current.set(hash, request);
      }
      const answer = await request;
      if (signal.aborted) {
        return;
      }
      getCache().set(hash, answer);
      release(id, controller);
      forgetSource(id);
      dispatch({
        type: "succeed",
        id,
        attempt,
        at: Date.now(),
        answer,
        hash,
        durationMs: Math.max(0, Math.round(monotonicNow() - sentAt)),
        fromCache: false,
        thumbnailUrl: prepared.thumbnailUrl,
      });
    } catch (error) {
      if (signal.aborted) {
        return;
      }
      release(id, controller);
      const issue: CheckIssue = isCheckError(error) ? error.issue : { code: "unknown" };
      const retryAt = isCheckError(error) ? error.retryAt : undefined;
      if (slotStamp !== null && (issue.code === "offline" || issue.code === "network")) {
        returnCheckSlot(slotStamp);
      }
      if (issue.code === "offline") {
        dispatch({ type: "wait", id, attempt, pause: null, hash });
        return;
      }
      if (retryAt) {
        pauseChecksUntil(retryAt);
        const pause: StoredPause = {
          reason: "serverLimit",
          until: retryAt,
          serverCode: issue.serverCode,
          serverMessage: issue.serverMessage,
        };
        dispatch({ type: "wait", id, attempt, pause, hash });
        return;
      }
      dispatch({ type: "fail", id, attempt, at: Date.now(), issue, hash });
    } finally {
      if (hash && request && inflightRef.current.get(hash) === request) {
        inflightRef.current.delete(hash);
      }
    }
  }

  /**
   * Check one item from start to finish. Bails out quietly when it is cancelled.
   *
   * @param id - Item id.
   * @param attempt - Attempt number.
   * @param controller - Controller for this attempt.
   */
  async function processItem(id: number, attempt: number, controller: AbortController): Promise<void> {
    try {
      const prepared = await prepareItem(id);
      if (controller.signal.aborted) {
        return;
      }
      await answerItem(id, attempt, controller, prepared);
    } catch (error) {
      if (controller.signal.aborted) {
        return;
      }
      release(id, controller);
      const issue: CheckIssue = isCheckError(error) ? error.issue : { code: "cannotOpen" };
      dispatch({ type: "fail", id, attempt, at: Date.now(), issue, hash: null });
    }
  }

  /**
   * Start checking an item.
   *
   * @param id - Item id.
   */
  const launch = useEffectEvent((id: number) => {
    try {
      if (runningRef.current.has(id)) {
        return;
      }
      const controller = new AbortController();
      runningRef.current.set(id, controller);
      counterRef.current += 1;
      const attempt = counterRef.current;
      dispatch({ type: "start", id, attempt, at: Date.now() });
      void processItem(id, attempt, controller);
    } catch {
      runningRef.current.delete(id);
    }
  });

  /**
   * Create a preview for a chosen file. Files that say they are not images get none.
   *
   * @param file - The chosen file.
   * @param id - Item id the preview belongs to.
   * @returns The preview URL, or null.
   */
  function createPreview(file: Blob, id: number): string | null {
    try {
      if (file?.type && !file.type.startsWith("image/")) {
        return null;
      }
      const url = URL.createObjectURL(file);
      previewsRef.current.set(url, id);
      return url;
    } catch {
      return null;
    }
  }

  /**
   * Add photos to the queue. Photos already waiting are skipped, and so are
   * photos over {@link MAX_BATCH_SIZE}; each kind of skip gets one message.
   *
   * @param pick - Photos and messages from the picker, a drop or a paste.
   */
  function addPhotos(pick: PhotoPick): void {
    try {
      const waitingKeys = new Set<string>();
      state.items.filter(isPending).forEach((item) => {
        const key = sourcesRef.current.get(item.id)?.key;
        if (key) {
          waitingKeys.add(key);
        }
      });
      const room = Math.max(0, MAX_BATCH_SIZE - state.items.filter(isPending).length);
      const accepted: NewItem[] = [];
      let duplicates = 0;
      let overLimit = 0;
      const duplicateNames: string[] = [];
      (pick?.photos ?? []).forEach((file) => {
        const id = counterRef.current + 1;
        const key = sourceKey(file, id);
        if (waitingKeys.has(key)) {
          duplicates += 1;
          if (duplicateNames.length < NOTICE_NAMES_LIMIT) {
            duplicateNames.push(file?.name ?? "");
          }
          return;
        }
        waitingKeys.add(key);
        if (accepted.length >= room) {
          overLimit += 1;
          return;
        }
        counterRef.current = id;
        sourcesRef.current.set(id, { file, key });
        accepted.push({ id, fileName: file?.name ?? "", previewUrl: createPreview(file, id), fileSizeBytes: file?.size });
      });
      const notices: CheckNotice[] = [...(pick?.notices ?? [])];
      if (duplicates > 0) {
        notices.push({ code: "duplicates", values: { count: duplicates }, names: duplicateNames });
      }
      if (overLimit > 0) {
        notices.push({ code: "overLimit", values: { count: overLimit, max: MAX_BATCH_SIZE } });
      }
      if (accepted.length === 0 && notices.length === 0) {
        return;
      }
      const skipped = (pick?.notices ?? []).reduce((sum, notice) => sum + (Number(notice?.values?.count) || 0), 0);
      const selected = (pick?.photos?.length ?? 0) + skipped;
      dispatch({ type: "add", items: accepted, notices, at: Date.now(), pick: { selected, accepted: accepted.length } });
    } catch {
      dispatch({
        type: "add",
        items: [],
        notices: [{ code: "noPhotoFound" }],
        at: Date.now(),
        pick: { selected: 0, accepted: 0 },
      });
    }
  }

  /**
   * Check one failed or cancelled photo again. Does nothing for other photos,
   * so repeated presses cannot queue it twice.
   *
   * @param id - Item id.
   */
  function retry(id: number): void {
    try {
      dispatch({ type: "retry", ids: [id], at: Date.now() });
    } catch {
      // The button can be pressed again.
    }
  }

  /**
   * Check every failed photo again.
   */
  function retryFailed(): void {
    try {
      dispatch({ type: "retry", ids: null, at: Date.now() });
    } catch {
      // The button can be pressed again.
    }
  }

  /**
   * Stop one photo that is waiting or being checked.
   *
   * @param id - Item id.
   */
  function cancel(id: number): void {
    try {
      const controller = runningRef.current.get(id);
      runningRef.current.delete(id);
      controller?.abort(CHECK_ABORT_REASON.cancelled);
      dispatch({ type: "cancel", ids: [id], at: Date.now() });
    } catch {
      // The check finishes on its own or times out.
    }
  }

  /**
   * Stop every photo that is waiting or being checked.
   */
  function cancelRemaining(): void {
    try {
      const running = Array.from(runningRef.current.values());
      runningRef.current.clear();
      running.forEach((controller) => controller?.abort(CHECK_ABORT_REASON.cancelled));
      dispatch({ type: "cancel", ids: null, at: Date.now() });
    } catch {
      // Checks finish on their own or time out.
    }
  }

  const handlePaste = useEffectEvent((event: ClipboardEvent) => {
    try {
      const pick = pickFromPaste(event?.clipboardData);
      if (pick.photos.length === 0 && pick.notices.length === 0) {
        return;
      }
      event.preventDefault();
      if (options?.onPastePick) {
        options.onPastePick(pick);
      } else {
        addPhotos(pick);
      }
    } catch {
      // Pasting is optional; the file picker still works.
    }
  });

  useEffect(() => {
    /**
     * Forward paste events from anywhere on the page.
     *
     * @param event - Paste event.
     */
    function onPaste(event: ClipboardEvent): void {
      try {
        handlePaste(event);
      } catch {
        // Pasting is optional; the file picker still works.
      }
    }
    window.addEventListener("paste", onPaste);
    return () => {
      try {
        window.removeEventListener("paste", onPaste);
      } catch {
        // Nothing left to remove.
      }
    };
  }, []);

  // Start waiting photos while there is room, unless the queue is paused. Items shown as
  // checking but with no request in flight (after a hot reload, say) are started again.
  useEffect(() => {
    try {
      if (isHeld) {
        return;
      }
      const running = runningRef.current;
      const free = CHECK_CONCURRENCY - running.size;
      if (free <= 0) {
        return;
      }
      state.items
        .filter((item) => isPending(item) && !running.has(item.id))
        .slice(0, free)
        .forEach((item) => launch(item.id));
    } catch {
      // The next change to the queue tries again.
    }
  }, [state.items, isHeld]);

  const reportEvents = useEffectEvent(() => {
    try {
      const events = detectEvents(reportedRef.current, summary, state.notices);
      reportedRef.current = {
        isOnline: summary.isOnline,
        pauseReason: summary.pause?.reason === "offline" ? null : (summary.pause?.reason ?? null),
        runId: summary.run.id,
        isRunning: summary.run.isRunning,
        notices: state.notices,
      };
      events.forEach((event) => {
        try {
          options?.onEvent?.(event);
        } catch {
          // A failing listener must not stop the queue or the other events.
        }
      });
    } catch {
      // Events are a convenience; the panel and announcer still show the state.
    }
  });

  const reportFinishedItems = useEffectEvent(() => {
    try {
      const reported = finishedReportedRef.current;
      state.items.forEach((item) => {
        if (item.status !== "done" || reported.has(item.id)) {
          return;
        }
        reported.add(item.id);
        try {
          options?.onItemFinished?.(item);
        } catch {
          // A failing listener must not stop the queue or the other items.
        }
      });
    } catch {
      // Reporting is a convenience; the item is still shown.
    }
  });

  // Report each newly finished item once, after it is on screen.
  useEffect(() => {
    try {
      reportFinishedItems();
    } catch {
      // Reporting is a convenience.
    }
  }, [state.items]);

  // Report toast-worthy changes after they are on screen.
  useEffect(() => {
    try {
      reportEvents();
    } catch {
      // Events are a convenience.
    }
  }, [summary]);

  // Read a finished run aloud once.
  useEffect(() => {
    try {
      const { run, featured } = summary;
      if (run.total === 0 || run.isRunning) {
        return;
      }
      const key = `${run.id}:${run.total}:${run.finished}`;
      if (spokenRef.current === key) {
        return;
      }
      spokenRef.current = key;
      if (run.total === 1) {
        speak(featured?.result ? describeResult(featured.result) : "");
        return;
      }
      const finishedKey = run.failed + run.cancelled === 0 ? "check.runFinished" : "check.runFinishedWithProblems";
      speak(translateActive(finishedKey, { total: run.total, done: run.done }));
    } catch {
      // Speech is optional.
    }
  }, [summary]);

  // Release previews nothing shows any more.
  useEffect(() => {
    try {
      const shown = new Set<string>();
      let newestId = newestShownRef.current;
      state.items.forEach((item) => {
        if (item?.previewUrl) {
          shown.add(item.previewUrl);
        }
        newestId = Math.max(newestId, item?.id ?? 0);
        if (!isPending(item) && item?.status === "done") {
          sourcesRef.current.delete(item.id);
        }
      });
      newestShownRef.current = newestId;
      previewsRef.current.forEach((id, url) => {
        if (shown.has(url) || id > newestId) {
          return;
        }
        releasePreview(url);
        previewsRef.current.delete(url);
        sourcesRef.current.delete(id);
        preparedRef.current.delete(id);
      });
    } catch {
      // Unreleased previews are released when the page closes.
    }
  }, [state.items]);

  useEffect(() => {
    const running = runningRef.current;
    const previews = previewsRef.current;
    return () => {
      try {
        running.forEach((controller) => controller?.abort(CHECK_ABORT_REASON.unmounted));
        running.clear();
        previews.forEach((_id, url) => releasePreview(url));
        previews.clear();
      } catch {
        // The page is going away; the browser releases what is left.
      }
    };
  }, []);

  return {
    items: state.items,
    summary,
    actions: { addPhotos, retry, retryFailed, cancel, cancelRemaining },
  };
}
