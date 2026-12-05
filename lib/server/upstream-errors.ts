/**
 * Map failures from the TypeSafe SDK to responses, and log them without secrets.
 * Logs carry the error class, upstream status and request id, and a short photo fingerprint.
 * They never carry the API key, the image bytes or the upstream error body.
 */

import {
  APIConnectionError,
  APIError,
  APITimeoutError,
  APIUserAbortError,
  AuthenticationError,
  PermissionDeniedError,
  RateLimitError,
} from "@typesafe-ai/sdk";
import {
  DEFAULT_RETRY_AFTER_SECONDS,
  ERROR_CODE,
  ERROR_MESSAGE,
  HTTP_STATUS,
  LOG_EVENT,
  MAX_RETRY_AFTER_SECONDS,
  RETRY_AFTER_HEADER,
  UPSTREAM_IMAGE_REJECTED_STATUSES,
  UPSTREAM_OVERLOADED_STATUS,
  UPSTREAM_TOO_LARGE_STATUS,
} from "@/lib/constants";
import type { ProviderFailureKind } from "@/lib/server/providers/types";
import { reject, type Rejection } from "@/lib/server/responses";
import { tooLargeRejection } from "@/lib/server/upload";

/** What the logs should say about a failed call. */
interface FailureLog {
  event: string;
  photo: string;
  error: string;
  /** SDK error message, for errors that are not HTTP responses. Never an upstream body. */
  detail?: string;
  upstreamStatus?: number;
  upstreamRequestId?: string;
  retryAfterSeconds?: number;
}

/**
 * Keep a Retry-After value within sensible bounds.
 *
 * @param seconds - Requested wait in seconds, possibly fractional or missing.
 * @returns Whole seconds from 1 to MAX_RETRY_AFTER_SECONDS.
 */
export function clampRetryAfter(seconds: number | undefined): number {
  try {
    if (seconds === undefined || !Number.isFinite(seconds)) {
      return DEFAULT_RETRY_AFTER_SECONDS;
    }
    return Math.min(MAX_RETRY_AFTER_SECONDS, Math.max(1, Math.ceil(seconds)));
  } catch {
    return DEFAULT_RETRY_AFTER_SECONDS;
  }
}

/**
 * Read how long the upstream asked us to wait. Prefers the SDK's parsed value on rate limit
 * errors, then a plain number of seconds in Retry-After.
 *
 * @param error - Upstream error.
 * @returns Whole seconds to wait.
 */
function retryAfterFrom(error: APIError): number {
  try {
    if (error instanceof RateLimitError && error?.retryAfterMs !== undefined) {
      return clampRetryAfter(error.retryAfterMs / 1000);
    }
    const header = error?.headers?.get(RETRY_AFTER_HEADER);
    const seconds = header ? Number(header) : undefined;
    return clampRetryAfter(seconds);
  } catch {
    return DEFAULT_RETRY_AFTER_SECONDS;
  }
}

/**
 * Write one structured log line for a failed upstream call.
 *
 * @param details - What to log.
 * @param level - Log as an error or as a warning.
 */
function logFailure(details: FailureLog, level: "error" | "warn"): void {
  try {
    if (level === "error") {
      console.error(LOG_EVENT.modelFailed, details);
    } else {
      console.warn(LOG_EVENT.modelFailed, details);
    }
  } catch {
    return;
  }
}

/**
 * Translate an HTTP error from the TypeSafe API into a rejection.
 *
 * @param error - Upstream HTTP error.
 * @param photo - Short photo fingerprint for the logs.
 * @returns The rejection to send to the browser.
 */
function rejectionFromHttpError(error: APIError, photo: string): Rejection {
  try {
    const status = error?.status;
    const base: FailureLog = {
      event: LOG_EVENT.modelFailed,
      photo,
      error: error?.name,
      upstreamStatus: status,
      upstreamRequestId: error?.requestId,
    };
    if (error instanceof AuthenticationError || error instanceof PermissionDeniedError) {
      logFailure(base, "error");
      return reject(HTTP_STATUS.badGateway, ERROR_CODE.rejectedKey, ERROR_MESSAGE.rejectedKey);
    }
    if (error instanceof RateLimitError) {
      const retryAfterSeconds = retryAfterFrom(error);
      logFailure({ ...base, retryAfterSeconds }, "warn");
      return reject(HTTP_STATUS.tooManyRequests, ERROR_CODE.busy, ERROR_MESSAGE.busy, { retryAfterSeconds });
    }
    if (status === UPSTREAM_TOO_LARGE_STATUS) {
      logFailure(base, "warn");
      return tooLargeRejection();
    }
    if (UPSTREAM_IMAGE_REJECTED_STATUSES.includes(status)) {
      logFailure(base, "warn");
      return reject(HTTP_STATUS.unprocessableEntity, ERROR_CODE.unreadableImage, ERROR_MESSAGE.unreadable);
    }
    if (status === UPSTREAM_OVERLOADED_STATUS || status === HTTP_STATUS.serviceUnavailable) {
      const retryAfterSeconds = retryAfterFrom(error);
      logFailure({ ...base, retryAfterSeconds }, "warn");
      return reject(HTTP_STATUS.serviceUnavailable, ERROR_CODE.busy, ERROR_MESSAGE.busy, { retryAfterSeconds });
    }
    // Any other 4xx means this server sent something wrong, not that the photo is bad.
    logFailure(base, "error");
    return reject(HTTP_STATUS.badGateway, ERROR_CODE.upstreamUnavailable, ERROR_MESSAGE.unavailable);
  } catch {
    return reject(HTTP_STATUS.badGateway, ERROR_CODE.upstreamUnavailable, ERROR_MESSAGE.unavailable);
  }
}

/**
 * Translate anything thrown by the model call into a rejection, and log it.
 * A cancelled call is not logged: it only happens when every browser waiting for it went away.
 *
 * @param error - Whatever the SDK call rejected with.
 * @param photo - Short photo fingerprint for the logs.
 * @returns The rejection to send to the browser.
 */
export function rejectionFromUpstreamError(error: unknown, photo: string): Rejection {
  try {
    if (error instanceof APIUserAbortError) {
      return reject(HTTP_STATUS.clientClosedRequest, ERROR_CODE.cancelled, ERROR_MESSAGE.unknown);
    }
    if (error instanceof APIError) {
      return rejectionFromHttpError(error, photo);
    }
    if (error instanceof APITimeoutError) {
      logFailure({ event: LOG_EVENT.modelFailed, photo, error: error?.name }, "warn");
      return reject(HTTP_STATUS.gatewayTimeout, ERROR_CODE.upstreamTimeout, ERROR_MESSAGE.timeout);
    }
    if (error instanceof APIConnectionError) {
      logFailure({ event: LOG_EVENT.modelFailed, photo, error: error?.name, detail: error?.message }, "error");
      return reject(HTTP_STATUS.badGateway, ERROR_CODE.upstreamUnavailable, ERROR_MESSAGE.unavailable);
    }
    const name = error instanceof Error ? error?.name : typeof error;
    const detail = error instanceof Error ? error?.message : undefined;
    logFailure({ event: LOG_EVENT.modelFailed, photo, error: name, detail }, "error");
    return reject(HTTP_STATUS.internalServerError, ERROR_CODE.unknown, ERROR_MESSAGE.unknown);
  } catch {
    return reject(HTTP_STATUS.internalServerError, ERROR_CODE.unknown, ERROR_MESSAGE.unknown);
  }
}

/**
 * Say who a Jev failure belongs to, so the pipeline knows whether a backup may try.
 * Image problems (400, 413, 415, 422) are the upload's fault and a cancelled call is nobody's;
 * everything else (auth, rate limit, overload, 5xx, other 4xx, timeout, connection) is Jev's.
 *
 * @param error - Whatever the SDK call rejected with.
 * @returns The failure kind and a short class for logs.
 */
export function failureOf(error: unknown): { kind: ProviderFailureKind; failureClass: string } {
  try {
    if (error instanceof APIUserAbortError) {
      return { kind: "aborted", failureClass: "aborted" };
    }
    if (error instanceof AuthenticationError || error instanceof PermissionDeniedError) {
      return { kind: "provider", failureClass: "auth" };
    }
    if (error instanceof RateLimitError) {
      return { kind: "provider", failureClass: "rate_limited" };
    }
    if (error instanceof APIError) {
      const status = error?.status;
      if (status === UPSTREAM_TOO_LARGE_STATUS || UPSTREAM_IMAGE_REJECTED_STATUSES.includes(status)) {
        return { kind: "input", failureClass: "invalid_image" };
      }
      if (status === UPSTREAM_OVERLOADED_STATUS || status === HTTP_STATUS.serviceUnavailable) {
        return { kind: "provider", failureClass: "overloaded" };
      }
      return { kind: "provider", failureClass: status >= 500 ? "server" : "client_error" };
    }
    if (error instanceof APITimeoutError) {
      return { kind: "provider", failureClass: "timeout" };
    }
    if (error instanceof APIConnectionError) {
      return { kind: "provider", failureClass: "connection" };
    }
    return { kind: "provider", failureClass: "unknown" };
  } catch {
    return { kind: "provider", failureClass: "unknown" };
  }
}
