import {
  RATE_LIMIT_MAX_CHECKS,
  RATE_LIMIT_MAX_WAIT_MS,
  RATE_LIMIT_STORAGE_KEY,
  RATE_LIMIT_WINDOW_MS,
} from "@/lib/constants";

/**
 * Client-side sliding window rate limit for photo checks.
 *
 * Check times are kept in localStorage so every open tab shares one budget.
 * When storage is blocked or holds something unreadable, an in-memory copy is
 * used instead. Times in the future (the clock was moved back) are treated as
 * "now", and saved waits are capped, so a clock change can never lock the app
 * for longer than {@link RATE_LIMIT_MAX_WAIT_MS}.
 */

/** What is stored about recent checks. */
interface LimitRecord {
  /** Times checks were sent, in milliseconds since the epoch, oldest first. */
  stamps: number[];
  /** No check may be sent before this time. 0 when there is no pause. */
  pausedUntil: number;
}

/** Outcome of asking for a check slot. */
export type SlotDecision = { allowed: true; stamp: number } | { allowed: false; retryAt: number };

/** Copy used when localStorage cannot be read or written. */
let memoryRecord: LimitRecord = { stamps: [], pausedUntil: 0 };

/**
 * Clean up a stored record: drop anything malformed or outside the window and
 * clamp times that lie in the future.
 *
 * @param raw - Whatever was read from storage.
 * @param now - Current time in milliseconds.
 * @returns A record that is safe to use.
 */
function sanitize(raw: unknown, now: number): LimitRecord {
  try {
    const candidate = (raw ?? {}) as Partial<Record<keyof LimitRecord, unknown>>;
    const rawStamps = Array.isArray(candidate?.stamps) ? candidate.stamps : [];
    const stamps = rawStamps
      .filter((stamp): stamp is number => typeof stamp === "number" && Number.isFinite(stamp))
      .map((stamp) => Math.min(stamp, now))
      .filter((stamp) => stamp > now - RATE_LIMIT_WINDOW_MS)
      .sort((first, second) => first - second)
      .slice(-RATE_LIMIT_MAX_CHECKS);
    const rawPause = typeof candidate?.pausedUntil === "number" && Number.isFinite(candidate.pausedUntil) ? candidate.pausedUntil : 0;
    const pausedUntil = rawPause > now ? Math.min(rawPause, now + RATE_LIMIT_MAX_WAIT_MS) : 0;
    return { stamps, pausedUntil };
  } catch {
    return { stamps: [], pausedUntil: 0 };
  }
}

/**
 * Read the shared record, falling back to the in-memory copy.
 *
 * @param now - Current time in milliseconds.
 * @returns The current record.
 */
function loadRecord(now: number): LimitRecord {
  try {
    const stored = window.localStorage.getItem(RATE_LIMIT_STORAGE_KEY);
    if (stored === null) {
      return sanitize(memoryRecord, now);
    }
    return sanitize(JSON.parse(stored), now);
  } catch {
    return sanitize(memoryRecord, now);
  }
}

/**
 * Save the record to localStorage and to the in-memory copy.
 *
 * @param record - Record to save.
 */
function saveRecord(record: LimitRecord): void {
  try {
    memoryRecord = record;
    window.localStorage.setItem(RATE_LIMIT_STORAGE_KEY, JSON.stringify(record));
  } catch {
    // Storage is blocked or full. The in-memory copy still limits this tab.
  }
}

/**
 * Ask for a check slot. When one is free it is taken straight away.
 *
 * @param now - Current time in milliseconds.
 * @returns Whether the check may be sent, and if not, when the next one may.
 */
export function takeCheckSlot(now: number = Date.now()): SlotDecision {
  try {
    const record = loadRecord(now);
    const windowFullUntil =
      record.stamps.length >= RATE_LIMIT_MAX_CHECKS
        ? (record.stamps[record.stamps.length - RATE_LIMIT_MAX_CHECKS] ?? now) + RATE_LIMIT_WINDOW_MS
        : 0;
    const retryAt = Math.max(record.pausedUntil, windowFullUntil);
    if (retryAt > now) {
      return { allowed: false, retryAt };
    }
    saveRecord({ ...record, stamps: [...record.stamps, now] });
    return { allowed: true, stamp: now };
  } catch {
    return { allowed: true, stamp: now };
  }
}

/**
 * Give back a slot for a check that never reached the server, such as one
 * that failed because the connection dropped.
 *
 * @param stamp - The stamp returned by {@link takeCheckSlot}.
 */
export function returnCheckSlot(stamp: number): void {
  try {
    const now = Date.now();
    const record = loadRecord(now);
    const index = record.stamps.lastIndexOf(Math.min(stamp, now));
    if (index < 0) {
      return;
    }
    saveRecord({ ...record, stamps: record.stamps.filter((_stamp, position) => position !== index) });
  } catch {
    // The slot expires on its own at the end of the window.
  }
}

/**
 * Pause checks in every tab until a given time, used when the server answers 429.
 *
 * @param retryAt - Time the next check may be sent, in milliseconds since the epoch.
 */
export function pauseChecksUntil(retryAt: number): void {
  try {
    const now = Date.now();
    if (!Number.isFinite(retryAt) || retryAt <= now) {
      return;
    }
    const record = loadRecord(now);
    const pausedUntil = Math.min(Math.max(record.pausedUntil, retryAt), now + RATE_LIMIT_MAX_WAIT_MS);
    saveRecord({ ...record, pausedUntil });
  } catch {
    // The server keeps enforcing its own limit.
  }
}
