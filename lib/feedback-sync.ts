/**
 * Sends thumbs up / thumbs down feedback to POST /api/feedback.
 *
 * Updates the records store first (optimistic), then sends. One request per record at a time:
 * changes made while a request is in flight are coalesced into one follow-up request. Feedback that
 * could not be sent stays in the store with `synced: false` and is retried when the browser comes
 * back online, after a server-requested wait, or on the next page load. Records without a check id
 * keep their feedback on this device only.
 */

import {
  ERROR_CODE,
  FEEDBACK_ENDPOINT,
  FEEDBACK_RATING,
  FEEDBACK_RETRY_DEFAULT_SECONDS,
  HTTP_STATUS,
  JSON_CONTENT_TYPE,
  MAX_RETRY_AFTER_SECONDS,
  RESULTS_TOAST_ID,
} from "@/lib/constants";
import type { FeedbackExpected, FeedbackRating, FeedbackRequest, FeedbackResponse } from "@/lib/feedback";
import { getRecord, getRecords, setFeedback, type CheckRecord, type RecordFeedback } from "@/lib/records-store";
import { notifyResults } from "@/lib/results-notify";

/** Feedback as chosen in the interface. */
export interface FeedbackChoice {
  rating: FeedbackRating;
  expected?: FeedbackExpected;
  comment?: string;
}

/** Outcome of one send attempt. */
type SendOutcome = "sent" | "offline" | "limited" | "failed" | "rejected" | "skipped";

const inFlight = new Map<string, Promise<void>>();
const needsResend = new Set<string>();
let retryTimer: number | undefined;
let isListeningOnline = false;
let hasRetriedOnLoad = false;

/**
 * Whether two pieces of feedback say the same thing (ignoring timestamps and sync state).
 *
 * @param first - Feedback already stored.
 * @param second - New choice.
 * @returns True when rating, expected and comment all match.
 */
export function isSameFeedback(first: FeedbackChoice | undefined, second: FeedbackChoice | undefined): boolean {
  try {
    if (!first || !second) {
      return false;
    }
    if (first.rating !== second.rating) {
      return false;
    }
    if (first.rating === FEEDBACK_RATING.up) {
      return true;
    }
    return (first.expected ?? "") === (second.expected ?? "") && (first.comment ?? "") === (second.comment ?? "");
  } catch {
    return false;
  }
}

/**
 * Build the request body for a record's feedback.
 *
 * @param record - Record with a check id and feedback.
 * @returns The body, or null when there is nothing to send.
 */
function toRequest(record: CheckRecord): FeedbackRequest | null {
  try {
    const feedback = record?.feedback;
    if (!record?.checkId || !feedback) {
      return null;
    }
    const body: FeedbackRequest = {
      checkId: record.checkId,
      rating: feedback.rating,
      verdict: record.verdict,
      probability: record.probability,
    };
    if (feedback.rating === FEEDBACK_RATING.down && feedback.expected) {
      body.expected = feedback.expected;
    }
    if (feedback.rating === FEEDBACK_RATING.down && feedback.comment) {
      body.comment = feedback.comment;
    }
    return body;
  } catch {
    return null;
  }
}

/**
 * Seconds to wait before retrying, bounded.
 *
 * @param seconds - Seconds from the server, if any.
 * @returns Whole seconds from 1 to MAX_RETRY_AFTER_SECONDS.
 */
function boundedWait(seconds: number | undefined): number {
  try {
    const value = Number.isFinite(seconds) && (seconds ?? 0) > 0 ? Math.ceil(seconds ?? 0) : FEEDBACK_RETRY_DEFAULT_SECONDS;
    return Math.min(MAX_RETRY_AFTER_SECONDS, Math.max(1, value));
  } catch {
    return FEEDBACK_RETRY_DEFAULT_SECONDS;
  }
}

/**
 * Retry unsent feedback after a delay. Only one timer runs; the earliest wins.
 *
 * @param seconds - Seconds to wait.
 */
function scheduleRetry(seconds: number): void {
  try {
    if (typeof window === "undefined" || retryTimer !== undefined) {
      return;
    }
    retryTimer = window.setTimeout(() => {
      try {
        retryTimer = undefined;
        retryPendingFeedback();
      } catch {
        // Tried again on the next online event or page load.
      }
    }, seconds * 1000);
  } catch {
    // Tried again on the next online event or page load.
  }
}

/**
 * Send the current feedback of one record once.
 *
 * @param recordId - Record id.
 * @returns What happened.
 */
async function sendOnce(recordId: string): Promise<{ outcome: SendOutcome; seconds?: number }> {
  try {
    const record = getRecord(recordId);
    const body = record ? toRequest(record) : null;
    if (!record || !body || record.feedback?.synced) {
      return { outcome: "skipped" };
    }
    if (typeof navigator !== "undefined" && navigator?.onLine === false) {
      return { outcome: "offline" };
    }
    const sentAt = record.feedback?.sentAt;
    let response: Response;
    try {
      response = await fetch(FEEDBACK_ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": JSON_CONTENT_TYPE },
        body: JSON.stringify(body),
      });
    } catch {
      return { outcome: "offline" };
    }
    const result = (await response.json().catch(() => null)) as FeedbackResponse | null;
    if (response.ok && result?.ok) {
      const latest = getRecord(recordId);
      if (latest?.feedback && latest.feedback.sentAt === sentAt) {
        setFeedback(latest.id, { ...latest.feedback, synced: true });
      }
      return { outcome: "sent" };
    }
    const failure = result && !result.ok ? result : undefined;
    if (response.status === HTTP_STATUS.tooManyRequests || failure?.code === ERROR_CODE.rateLimited) {
      return { outcome: "limited", seconds: boundedWait(failure?.retryAfterSeconds) };
    }
    if (failure?.code === ERROR_CODE.invalidRequest || response.status === HTTP_STATUS.badRequest) {
      return { outcome: "rejected" };
    }
    return { outcome: "failed", seconds: boundedWait(failure?.retryAfterSeconds) };
  } catch {
    return { outcome: "failed", seconds: FEEDBACK_RETRY_DEFAULT_SECONDS };
  }
}

/**
 * Raise the toast for a send outcome.
 *
 * @param outcome - What happened.
 * @param seconds - Wait before the retry, if any.
 * @param isQuiet - True for background retries: only success is reported.
 */
function report(outcome: SendOutcome, seconds: number | undefined, isQuiet: boolean): void {
  try {
    const options = { id: RESULTS_TOAST_ID.feedback };
    if (outcome === "sent") {
      notifyResults.success("feedbackSent", undefined, options);
      return;
    }
    if (isQuiet || outcome === "skipped") {
      return;
    }
    if (outcome === "offline") {
      notifyResults.info("feedbackQueued", undefined, options);
      return;
    }
    if (outcome === "limited") {
      notifyResults.warning("feedbackLimited", { seconds: seconds ?? FEEDBACK_RETRY_DEFAULT_SECONDS }, options);
      return;
    }
    if (outcome === "rejected") {
      notifyResults.error("feedbackRejected", undefined, options);
      return;
    }
    notifyResults.warning("feedbackFailed", undefined, options);
  } catch {
    // The control still shows the stored feedback.
  }
}

/**
 * Send a record's feedback, coalescing with any request already in flight.
 *
 * @param recordId - Record id.
 * @param isQuiet - True for background retries.
 * @returns Resolves when this record has no request in flight.
 */
function flush(recordId: string, isQuiet: boolean): Promise<void> {
  try {
    const running = inFlight.get(recordId);
    if (running) {
      needsResend.add(recordId);
      return running;
    }
    const task = (async () => {
      try {
        let attempt = await sendOnce(recordId);
        while (needsResend.has(recordId) && (attempt.outcome === "sent" || attempt.outcome === "skipped")) {
          needsResend.delete(recordId);
          attempt = await sendOnce(recordId);
        }
        needsResend.delete(recordId);
        report(attempt.outcome, attempt.seconds, isQuiet);
        if (attempt.outcome === "limited" || attempt.outcome === "failed") {
          scheduleRetry(attempt.seconds ?? FEEDBACK_RETRY_DEFAULT_SECONDS);
        }
        if (attempt.outcome === "rejected") {
          const record = getRecord(recordId);
          if (record?.feedback) {
            // The server will never accept this; keep it locally without retrying.
            setFeedback(record.id, { ...record.feedback, synced: true });
          }
        }
      } finally {
        inFlight.delete(recordId);
      }
    })();
    inFlight.set(recordId, task);
    return task;
  } catch {
    return Promise.resolve();
  }
}

/**
 * Give or change feedback on a record. Same choice again is a no-op; a different one is an update.
 *
 * @param recordId - Record id.
 * @param choice - Rating, plus what it really is and a comment for a thumbs down.
 * @returns Resolves when sending has finished or been queued.
 */
export function submitFeedback(recordId: string, choice: FeedbackChoice): Promise<void> {
  try {
    const record = getRecord(recordId);
    if (!record || !choice?.rating) {
      return Promise.resolve();
    }
    if (isSameFeedback(record.feedback, choice)) {
      return Promise.resolve();
    }
    const isDown = choice.rating === FEEDBACK_RATING.down;
    const comment = isDown ? choice.comment?.trim() : undefined;
    const feedback: RecordFeedback = {
      rating: choice.rating,
      sentAt: new Date().toISOString(),
      synced: false,
    };
    if (isDown && choice.expected) {
      feedback.expected = choice.expected;
    }
    if (comment) {
      feedback.comment = comment;
    }
    setFeedback(record.id, feedback);
    if (!record.checkId) {
      notifyResults.success("feedbackSaved", undefined, { id: RESULTS_TOAST_ID.feedback });
      return Promise.resolve();
    }
    return flush(record.id, false);
  } catch {
    return Promise.resolve();
  }
}

/**
 * Whether a record has a feedback request in flight.
 *
 * @param recordId - Record id.
 * @returns True while sending.
 */
export function isFeedbackSending(recordId: string): boolean {
  try {
    return inFlight.has(recordId);
  } catch {
    return false;
  }
}

/**
 * Retry every unsent feedback that has a check id. Background: only success is reported.
 */
export function retryPendingFeedback(): void {
  try {
    getRecords()
      .filter((record) => record.checkId && record.feedback && !record.feedback.synced)
      .forEach((record) => {
        void flush(record.id, true);
      });
  } catch {
    // Tried again on the next online event or page load.
  }
}

/**
 * Handle the browser coming back online.
 */
function handleOnline(): void {
  try {
    retryPendingFeedback();
  } catch {
    // Tried again on the next page load.
  }
}

/**
 * Start retrying unsent feedback: once now (the page just loaded) and whenever the browser comes
 * back online. Safe to call many times.
 *
 * @returns A function that stops listening for the online event.
 */
export function startFeedbackSync(): () => void {
  try {
    if (typeof window === "undefined") {
      return () => undefined;
    }
    if (!isListeningOnline) {
      window.addEventListener("online", handleOnline);
      isListeningOnline = true;
    }
    if (!hasRetriedOnLoad) {
      hasRetriedOnLoad = true;
      retryPendingFeedback();
    }
    return () => {
      try {
        window.removeEventListener("online", handleOnline);
        isListeningOnline = false;
      } catch {
        // Already removed.
      }
    };
  } catch {
    return () => undefined;
  }
}
