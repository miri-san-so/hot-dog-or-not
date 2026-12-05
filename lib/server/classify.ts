/**
 * Ask Jev whether a photo shows a hot dog, with caching, de-duplication and cancellation.
 *
 * - Answers are cached by the SHA-256 of the photo bytes, so the same photo gets the same
 *   answer without another model call. Only successes are cached.
 * - Identical photos that arrive while a call for them is still running share that call.
 * - A shared call is cancelled only when every request waiting on it has gone away or run out
 *   of time, so one impatient browser cannot cancel the answer for another.
 * - Each request waits no longer than its own time budget, which keeps the route inside maxDuration.
 *
 * - With Supabase on, a cache miss first looks for the same photo in hdon_checks (any instance),
 *   inside the shared call, so identical concurrent requests share one lookup too.
 * - Every distinct model call gets a new checkId. A cache hit or a shared call returns the
 *   original checkId, and only the first request to receive a fresh answer is told to announce
 *   it, so there is one check.completed event per distinct check.
 *
 * All of this state is per serverless instance; see rate-limit.ts for what that means.
 */

import { createHash, randomUUID } from "node:crypto";
import {
  ERROR_CODE,
  ERROR_MESSAGE,
  HTTP_STATUS,
  LOG_EVENT,
  LOG_HASH_PREFIX_LENGTH,
  RESULT_SOURCE,
  SERVER_HASH_ALGORITHM,
  SERVER_MIN_MODEL_BUDGET_MS,
  SERVER_RESULT_CACHE_MAX_ENTRIES,
  SERVER_RESULT_CACHE_TTL_MS,
  UPSTREAM_LIMIT_KEY,
} from "@/lib/constants";
import { findRecentCheck } from "@/lib/server/check-store";
import { sniffImageType } from "@/lib/server/image-sniff";
import { answerWithProviders } from "@/lib/server/providers/pipeline";
import { ProviderError, type ProviderName } from "@/lib/server/providers/types";
import { takeUpstreamSlot } from "@/lib/server/rate-limit";
import { takeDailySlot } from "@/lib/server/shared-rate-limit";
import { reject, type Rejection } from "@/lib/server/responses";
import { TtlLruCache } from "@/lib/server/result-cache";
import type { CheckCompletedData } from "@/lib/server/webhook";
import { toVerdict } from "@/lib/verdict";

/** Where an answer came from. */
export type ResultSource = (typeof RESULT_SOURCE)[keyof typeof RESULT_SOURCE];

/** A validated answer from the model. */
export interface ClassifyAnswer {
  ok: true;
  /** Probability from 0 to 1 that the photo shows a hot dog. */
  probability: number;
  /** Id of the check that produced the answer. The same for cache hits and shared calls. */
  checkId: string;
  source: ResultSource;
  /** Provider that produced the answer, when known (unknown for answers reused from storage). */
  provider?: ProviderName;
  /** Model that produced the answer, when known. */
  model?: string;
  /** Set only on the one request that should announce this check with check.completed. */
  announce?: CheckCompletedData;
}

/**
 * What a shared call settles with. It never rejects, so nobody has to be listening for errors.
 * `fresh` is true when the model answered, false when the answer was reused from storage.
 */
type UpstreamOutcome = { ok: true; check: CheckCompletedData; fresh: boolean } | Rejection;

/** Input for one classification. */
export interface ClassifyInput {
  /** Rate limit key of the client, for the daily cap on new model calls. */
  clientKey: string;
  bytes: Uint8Array;
  /** The request's signal, aborted when the browser cancels or disconnects. */
  signal: AbortSignal;
  /** Time, in milliseconds since the epoch, after which this request stops waiting. */
  deadlineAt: number;
}

/**
 * The rejection for a failure nobody planned for.
 *
 * @returns A 500 rejection.
 */
function unknownRejection(): Rejection {
  try {
    return reject(HTTP_STATUS.internalServerError, ERROR_CODE.unknown, ERROR_MESSAGE.unknown);
  } catch {
    return { ok: false, status: HTTP_STATUS.internalServerError, code: ERROR_CODE.unknown, message: ERROR_MESSAGE.unknown };
  }
}

/**
 * The rejection for a request that ran out of time.
 *
 * @returns A 504 rejection.
 */
function timeoutRejection(): Rejection {
  try {
    return reject(HTTP_STATUS.gatewayTimeout, ERROR_CODE.upstreamTimeout, ERROR_MESSAGE.timeout);
  } catch {
    return unknownRejection();
  }
}

/**
 * One model call that several identical requests can wait on together.
 * The call is aborted when the last waiter leaves before it settles.
 */
class SharedUpstreamCall {
  /** Settles with the outcome of the call. Never rejects. */
  readonly outcome: Promise<UpstreamOutcome>;
  private readonly controller = new AbortController();
  private waiters = 0;
  private settled = false;
  private announced = false;

  /**
   * Start the call.
   *
   * @param task - The model call, given the signal that cancels it.
   */
  constructor(task: (signal: AbortSignal) => Promise<UpstreamOutcome>) {
    try {
      this.outcome = this.track(task(this.controller.signal));
    } catch {
      this.settled = true;
      this.outcome = Promise.resolve(unknownRejection());
    }
  }

  /** Whether a new request may still wait on this call. */
  get joinable(): boolean {
    try {
      return !this.settled && !this.controller.signal.aborted;
    } catch {
      return false;
    }
  }

  /**
   * Register a request that will wait on this call.
   */
  join(): void {
    try {
      this.waiters += 1;
    } catch {
      return;
    }
  }

  /**
   * Unregister a waiting request. Cancels the call when nobody is left waiting for it.
   */
  leave(): void {
    try {
      this.waiters = Math.max(0, this.waiters - 1);
      if (this.waiters === 0 && !this.settled) {
        this.controller.abort();
      }
    } catch {
      return;
    }
  }

  /**
   * Claim the right to announce this call's answer. Only the first caller gets it.
   *
   * @returns True the first time, false after that.
   */
  claimAnnouncement(): boolean {
    try {
      if (this.announced) {
        return false;
      }
      this.announced = true;
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Mark the call as settled once its task finishes, whatever the result.
   *
   * @param pending - The running task.
   * @returns The task's outcome.
   */
  private async track(pending: Promise<UpstreamOutcome>): Promise<UpstreamOutcome> {
    try {
      return await pending;
    } catch {
      return unknownRejection();
    } finally {
      this.settled = true;
    }
  }
}

/** Finished checks by photo hash. */
const resultCache = new TtlLruCache<CheckCompletedData>({
  maxEntries: SERVER_RESULT_CACHE_MAX_ENTRIES,
  ttlMs: SERVER_RESULT_CACHE_TTL_MS,
});

/** Calls still running, by photo hash. Bounded by the number of requests in progress. */
const inFlight = new Map<string, SharedUpstreamCall>();

/**
 * Fingerprint photo bytes.
 *
 * @param bytes - Photo bytes.
 * @returns Hex SHA-256 digest.
 */
export function hashPhoto(bytes: Uint8Array): string {
  try {
    return createHash(SERVER_HASH_ALGORITHM).update(bytes).digest("hex");
  } catch {
    return "";
  }
}

/**
 * Get a fresh answer from the providers (Jev, then the backup when allowed) and cache it.
 *
 * @param bytes - Photo bytes.
 * @param hash - Photo fingerprint.
 * @param deadlineAt - Time, in milliseconds since the epoch, by which an answer is needed.
 * @param signal - Cancels the call.
 * @returns The check, or a rejection. Never rejects.
 */
async function callModel(bytes: Uint8Array, hash: string, deadlineAt: number, signal: AbortSignal): Promise<UpstreamOutcome> {
  const photo = hash.slice(0, LOG_HASH_PREFIX_LENGTH);
  try {
    const started = Date.now();
    const mimeType = sniffImageType(bytes) ?? "image/jpeg";
    const answer = await answerWithProviders(bytes, mimeType, signal, deadlineAt, photo);
    const finished = Date.now();
    const check: CheckCompletedData = {
      checkId: randomUUID(),
      verdict: toVerdict(answer.probability),
      probability: answer.probability,
      imageSha256: hash,
      durationMs: finished - started,
      provider: answer.provider,
      occurredAt: new Date(finished).toISOString(),
    };
    if (answer.model) {
      check.model = answer.model;
    }
    if (hash) {
      resultCache.set(hash, check, finished);
    }
    console.info(LOG_EVENT.modelAnswered, {
      photo,
      checkId: check.checkId,
      provider: answer.provider,
      upstreamRequestId: answer.requestId,
      ms: check.durationMs,
    });
    return { ok: true, check, fresh: true };
  } catch (error) {
    return error instanceof ProviderError ? error.rejection : unknownRejection();
  }
}

/**
 * Wait for a promise, but stop early when a signal aborts.
 *
 * @param pending - Promise to wait for. Must not reject.
 * @param signal - Stops the wait.
 * @returns The outcome, or null when the signal aborted first.
 */
function waitUnlessAborted<Result>(pending: Promise<Result>, signal: AbortSignal): Promise<Result | null> {
  try {
    if (signal.aborted) {
      return Promise.resolve(null);
    }
    return new Promise<Result | null>(
      /**
       * Resolve with the outcome, or with null if the signal aborts first.
       *
       * @param resolve - Settles the wrapping promise.
       */
      function settle(resolve) {
        try {
          /** Resolve with null when the signal aborts. */
          function onAbort(): void {
            try {
              resolve(null);
            } catch {
              return;
            }
          }
          /**
           * Resolve with the outcome and stop listening for the abort.
           *
           * @param result - The outcome.
           */
          function onDone(result: Result): void {
            try {
              signal.removeEventListener("abort", onAbort);
              resolve(result);
            } catch {
              resolve(result);
            }
          }
          signal.addEventListener("abort", onAbort, { once: true });
          pending.then(onDone, onAbort);
        } catch {
          resolve(null);
        }
      },
    );
  } catch {
    return Promise.resolve(null);
  }
}

/**
 * Wait on a shared call within this request's budget, then leave it.
 *
 * @param call - The shared call.
 * @param hash - Photo fingerprint, to clean up the in-flight table.
 * @param input - This request's signal and deadline.
 * @param source - What to report as the answer's source.
 * @returns The answer, or a rejection.
 */
async function waitForCall(
  call: SharedUpstreamCall,
  hash: string,
  input: ClassifyInput,
  source: ResultSource,
): Promise<ClassifyAnswer | Rejection> {
  try {
    call.join();
    const remainingMs = Math.max(0, Math.floor(input.deadlineAt - Date.now()));
    const stop = AbortSignal.any([input.signal, AbortSignal.timeout(remainingMs)]);
    const outcome = await waitUnlessAborted(call.outcome, stop);
    if (outcome === null) {
      return input.signal.aborted
        ? reject(HTTP_STATUS.clientClosedRequest, ERROR_CODE.cancelled, ERROR_MESSAGE.unknown)
        : timeoutRejection();
    }
    if (!outcome.ok) {
      return outcome;
    }
    const answer: ClassifyAnswer = {
      ok: true,
      probability: outcome.check.probability,
      checkId: outcome.check.checkId,
      source: !outcome.fresh && source === RESULT_SOURCE.model ? RESULT_SOURCE.store : source,
      provider: outcome.check.provider,
      model: outcome.check.model,
    };
    if (outcome.fresh && call.claimAnnouncement()) {
      answer.announce = outcome.check;
    }
    return answer;
  } catch {
    return unknownRejection();
  } finally {
    call.leave();
    if (!call.joinable && inFlight.get(hash) === call) {
      inFlight.delete(hash);
    }
  }
}

/**
 * The work behind a shared call: reuse a check stored by any instance, otherwise ask the model
 * if this instance's ceiling allows it. Never rejects.
 *
 * @param bytes - Photo bytes.
 * @param hash - Photo fingerprint.
 * @param clientKey - Rate limit key of the client that started the call, for the daily cap.
 * @param deadlineAt - The first request's deadline, which bounds the provider calls.
 * @param signal - Cancels the work.
 * @returns The outcome to share with every waiting request.
 */
async function lookUpThenCallModel(
  bytes: Uint8Array,
  hash: string,
  clientKey: string,
  deadlineAt: number,
  signal: AbortSignal,
): Promise<UpstreamOutcome> {
  try {
    const stored = await findRecentCheck(hash);
    if (stored) {
      resultCache.set(hash, stored, Date.now());
      return { ok: true, check: stored, fresh: false };
    }
    if (signal.aborted) {
      return reject(HTTP_STATUS.clientClosedRequest, ERROR_CODE.cancelled, ERROR_MESSAGE.unknown);
    }
    const ceiling = takeUpstreamSlot(UPSTREAM_LIMIT_KEY, Date.now());
    if (!ceiling.allowed) {
      return reject(HTTP_STATUS.tooManyRequests, ERROR_CODE.busy, ERROR_MESSAGE.busy, {
        retryAfterSeconds: ceiling.retryAfterSeconds,
      });
    }
    const daily = await takeDailySlot(clientKey, Date.now());
    if (!daily.allowed) {
      return reject(HTTP_STATUS.tooManyRequests, ERROR_CODE.dailyLimit, ERROR_MESSAGE.dailyLimit, {
        retryAfterSeconds: daily.retryAfterSeconds,
      });
    }
    return await callModel(bytes, hash, deadlineAt, signal);
  } catch {
    return unknownRejection();
  }
}

/**
 * Classify a photo whose bytes have already been checked.
 * Order: this instance's cache, then an identical call already running here, then a new shared
 * call that first looks for the answer in storage and only then asks the model, if the
 * per-instance ceiling and the time budget allow it.
 *
 * @param input - Key, photo bytes, the request's signal and its deadline.
 * @returns The answer, or a rejection to send to the browser.
 */
export async function classifyPhoto(input: ClassifyInput): Promise<ClassifyAnswer | Rejection> {
  try {
    const hash = hashPhoto(input.bytes);
    const now = Date.now();
    if (hash) {
      const cached = resultCache.get(hash, now);
      if (cached !== undefined) {
        return {
          ok: true,
          probability: cached.probability,
          checkId: cached.checkId,
          source: RESULT_SOURCE.cache,
          provider: cached.provider,
          model: cached.model,
        };
      }
      const running = inFlight.get(hash);
      if (running?.joinable) {
        return await waitForCall(running, hash, input, RESULT_SOURCE.shared);
      }
    }
    if (input.deadlineAt - now < SERVER_MIN_MODEL_BUDGET_MS) {
      return timeoutRejection();
    }
    const call = new SharedUpstreamCall(lookUpThenCallModel.bind(null, input.bytes, hash, input.clientKey, input.deadlineAt));
    if (hash) {
      inFlight.set(hash, call);
    }
    return await waitForCall(call, hash, input, RESULT_SOURCE.model);
  } catch {
    return unknownRejection();
  }
}
