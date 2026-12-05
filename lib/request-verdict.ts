import { checkError, codeError, isCheckError } from "@/lib/check-error";
import type { CheckErrorCode, CheckIssue, CheckResult } from "@/lib/check-types";
import {
  CHECK_ABORT_REASON,
  CHECK_TIMEOUT_MS,
  CLASSIFY_ENDPOINT,
  PHOTO_FIELD,
  RATE_LIMIT_DEFAULT_WAIT_MS,
  RATE_LIMIT_MAX_WAIT_MS,
  RETRY_AFTER_HEADER,
  UPLOAD_FILE_NAME,
  VERDICT,
} from "@/lib/constants";
import type { Verdict } from "@/lib/verdict";

/** A validated answer from the classification endpoint. */
export interface VerdictAnswer {
  result: CheckResult;
  /** Id the server gave this check, when it sent one. */
  checkId?: string;
}

/** Longest server message or code kept as is. Anything longer is ignored. */
const MAX_SERVER_TEXT_LENGTH = 300;

/** Numeric failure details the server may send, passed on as message values. */
const DETAIL_FIELDS = ["retryAfterSeconds", "maxBytes", "minSidePx", "maxSidePx", "maxLength"] as const;

/** Every verdict the server may send. */
const KNOWN_VERDICTS: readonly string[] = Object.values(VERDICT);

/**
 * Tell whether the browser reports a network connection.
 * Browsers that do not say are assumed to be online.
 *
 * @returns False only when the browser is known to be offline.
 */
export function isBrowserOnline(): boolean {
  try {
    return typeof navigator === "undefined" || navigator?.onLine !== false;
  } catch {
    return true;
  }
}

/**
 * Read a short, non-empty string field from a parsed body.
 *
 * @param payload - Parsed response body.
 * @param field - Field name.
 * @returns The trimmed text, or undefined.
 */
function readText(payload: unknown, field: string): string | undefined {
  try {
    const value = (payload as Record<string, unknown> | null)?.[field];
    if (typeof value !== "string") {
      return undefined;
    }
    const trimmed = value.trim();
    if (!trimmed || trimmed.length > MAX_SERVER_TEXT_LENGTH) {
      return undefined;
    }
    return trimmed;
  } catch {
    return undefined;
  }
}

/**
 * Validate a success body before trusting it.
 *
 * @param payload - Parsed response body.
 * @returns The answer, or null when the body is not a valid success.
 */
export function readAnswer(payload: unknown): VerdictAnswer | null {
  try {
    const candidate = payload as { ok?: unknown; probability?: unknown; verdict?: unknown } | null;
    if (candidate?.ok !== true) {
      return null;
    }
    const probability = candidate?.probability;
    if (typeof probability !== "number" || !Number.isFinite(probability) || probability < 0 || probability > 1) {
      return null;
    }
    const verdict = candidate?.verdict;
    if (typeof verdict !== "string" || !KNOWN_VERDICTS.includes(verdict)) {
      return null;
    }
    const checkId = readText(payload, "checkId");
    return { result: { probability, verdict: verdict as Verdict }, ...(checkId ? { checkId } : {}) };
  } catch {
    return null;
  }
}

/**
 * Work out how long to wait after a 429, from the body's `retryAfterSeconds`
 * or the Retry-After header (seconds or an HTTP date). Bounded so a bad value
 * cannot hold the queue for long.
 *
 * @param payload - Parsed response body.
 * @param header - Value of the Retry-After header, if any.
 * @param now - Current time in milliseconds.
 * @returns Wait in milliseconds.
 */
export function readRetryWait(payload: unknown, header: string | null, now: number = Date.now()): number {
  try {
    const bodySeconds = (payload as { retryAfterSeconds?: unknown } | null)?.retryAfterSeconds;
    let waitMs = Number.NaN;
    if (typeof bodySeconds === "number" && Number.isFinite(bodySeconds) && bodySeconds > 0) {
      waitMs = bodySeconds * 1000;
    } else if (header?.trim()) {
      const headerSeconds = Number(header.trim());
      waitMs = Number.isFinite(headerSeconds) ? headerSeconds * 1000 : Date.parse(header) - now;
    }
    if (!Number.isFinite(waitMs) || waitMs <= 0) {
      return RATE_LIMIT_DEFAULT_WAIT_MS;
    }
    return Math.min(Math.max(waitMs, 1000), RATE_LIMIT_MAX_WAIT_MS);
  } catch {
    return RATE_LIMIT_DEFAULT_WAIT_MS;
  }
}

/**
 * Build the issue for a failure body: a client code to fall back on, plus the
 * server's own code, message and numeric details for translation later.
 *
 * @param code - Client error code to fall back on.
 * @param payload - Parsed response body, or null.
 * @returns The issue.
 */
function issueFromBody(code: CheckErrorCode, payload: unknown): CheckIssue {
  try {
    const values: Record<string, number> = {};
    DETAIL_FIELDS.forEach((field) => {
      try {
        const value = (payload as Record<string, unknown> | null)?.[field];
        if (typeof value === "number" && Number.isFinite(value)) {
          values[field] = value;
        }
      } catch {
        // A missing detail only leaves its placeholder unfilled.
      }
    });
    const serverCode = readText(payload, "code");
    const serverMessage = readText(payload, "message");
    return {
      code,
      ...(Object.keys(values).length > 0 ? { values } : {}),
      ...(serverCode ? { serverCode } : {}),
      ...(serverMessage ? { serverMessage } : {}),
    };
  } catch {
    return { code };
  }
}

/**
 * Turn a response that is not a valid success into an error to throw.
 *
 * @param response - The HTTP response.
 * @param payload - Parsed body, or null when it was not JSON.
 * @returns The error.
 */
function errorFromResponse(response: Response, payload: unknown): Error {
  try {
    if (response.status === 429) {
      const retryAt = Date.now() + readRetryWait(payload, response.headers?.get(RETRY_AFTER_HEADER) ?? null);
      return checkError(issueFromBody("busy", payload), retryAt);
    }
    if (response.ok || payload === null) {
      return codeError(response.status >= 500 ? "unavailable" : "badResponse");
    }
    if (response.status === 504) {
      return checkError(issueFromBody("timeout", payload));
    }
    return checkError(issueFromBody(response.status >= 500 ? "unavailable" : "unknown", payload));
  } catch {
    return codeError("unknown");
  }
}

/**
 * Send a prepared photo to the classification endpoint and validate the answer.
 * Gives up after {@link CHECK_TIMEOUT_MS}.
 *
 * @param photo - JPEG prepared by `prepareImage`.
 * @param signal - Stops the request when the check is cancelled.
 * @returns The validated answer.
 * @throws {CheckError} The check failed. Rate limit failures carry `retryAt`; codes `offline`
 *   and `network` mean the request probably never reached the server.
 * @throws The signal's reason, when `signal` was aborted. Callers check `signal.aborted` first.
 */
export async function requestVerdict(photo: Blob, signal: AbortSignal): Promise<VerdictAnswer> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  /**
   * Pass a cancel from the caller on to the request.
   */
  const forwardAbort = (): void => {
    try {
      controller.abort(signal?.reason);
    } catch {
      // The request has already finished.
    }
  };

  try {
    if (signal?.aborted) {
      throw signal.reason;
    }
    signal?.addEventListener?.("abort", forwardAbort, { once: true });
    timer = setTimeout(() => {
      try {
        controller.abort(CHECK_ABORT_REASON.timeout);
      } catch {
        // The request has already finished.
      }
    }, CHECK_TIMEOUT_MS);

    const body = new FormData();
    body.append(PHOTO_FIELD, photo, UPLOAD_FILE_NAME);
    const response = await fetch(CLASSIFY_ENDPOINT, { method: "POST", body, signal: controller.signal });
    const text = await response.text();
    let payload: unknown = null;
    try {
      payload = text ? JSON.parse(text) : null;
    } catch {
      payload = null;
    }
    const answer = response.ok ? readAnswer(payload) : null;
    if (answer) {
      return answer;
    }
    throw errorFromResponse(response, payload);
  } catch (error) {
    if (signal?.aborted) {
      throw signal.reason;
    }
    if (isCheckError(error)) {
      throw error;
    }
    if (controller.signal.aborted && controller.signal.reason === CHECK_ABORT_REASON.timeout) {
      throw codeError("timeout");
    }
    throw codeError(isBrowserOnline() ? "network" : "offline");
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener?.("abort", forwardAbort);
  }
}
