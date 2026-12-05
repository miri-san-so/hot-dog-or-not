import { unstable_rethrow } from "next/navigation";
import type { NextResponse } from "next/server";
import {
  ANALYTICS_ALLOWED_METHODS,
  ANALYTICS_DAYS_PARAM,
  ANALYTICS_DEFAULT_DAYS,
  ANALYTICS_MAX_DAYS,
  ANALYTICS_MIN_DAYS,
  DATA_SOURCE,
  ERROR_CODE,
  HTTP_STATUS,
  STORAGE_LOG_EVENT,
  STORAGE_MESSAGE,
} from "@/lib/constants";
import type { AnalyticsResponse } from "@/lib/analytics";
import { readAnalytics } from "@/lib/server/analytics-store";
import { storageUnavailable } from "@/lib/server/branding";
import { runPerRequest } from "@/lib/server/dynamic";
import { clientKeyFrom } from "@/lib/server/rate-limit";
import {
  jsonResponse,
  methodNotAllowedResponse,
  optionsResponse,
  reject,
  rejectionResponse,
  unexpectedFailureResponse,
  type Rejection,
} from "@/lib/server/responses";
import { takeRateSlot } from "@/lib/server/shared-rate-limit";
import { isSupabaseConfigured } from "@/lib/server/supabase";

/** Longest the function may run on Vercel, in seconds. Must stay a literal for Next to read it. */
export const maxDuration = 10;

/**
 * Read the `days` query parameter: missing means the default, a number is rounded and clamped
 * to 1..90, anything else is refused.
 *
 * @param request - Incoming request.
 * @returns The number of days, or a rejection.
 */
function readDays(request: Request): number | Rejection {
  try {
    const raw = new URL(request.url).searchParams.get(ANALYTICS_DAYS_PARAM);
    if (raw === null || raw.trim() === "") {
      return ANALYTICS_DEFAULT_DAYS;
    }
    const days = Number(raw);
    if (!Number.isFinite(days)) {
      return reject(HTTP_STATUS.badRequest, ERROR_CODE.invalidRequest, STORAGE_MESSAGE.invalidDays, {
        field: ANALYTICS_DAYS_PARAM,
      });
    }
    return Math.min(ANALYTICS_MAX_DAYS, Math.max(ANALYTICS_MIN_DAYS, Math.round(days)));
  } catch {
    return ANALYTICS_DEFAULT_DAYS;
  }
}

/**
 * Shared analytics for the last `days` UTC days. Answers `{ ok: true, source: "none" }` when
 * Supabase is off so the browser can show its local numbers instead, and 503
 * storage_unavailable when Supabase is configured but cannot be reached.
 *
 * @param request - Incoming request, with an optional `days` query parameter.
 * @returns The analytics, "none", or a failure.
 */
export async function GET(request: Request): Promise<NextResponse<AnalyticsResponse>> {
  try {
    await runPerRequest();
    const startedAt = Date.now();
    const slot = await takeRateSlot("analytics", clientKeyFrom(request.headers), startedAt);
    if (!slot.allowed) {
      return rejectionResponse(
        reject(HTTP_STATUS.tooManyRequests, ERROR_CODE.rateLimited, STORAGE_MESSAGE.limited, {
          retryAfterSeconds: slot.retryAfterSeconds,
        }),
      );
    }

    const days = readDays(request);
    if (typeof days !== "number") {
      return rejectionResponse(days);
    }

    if (!isSupabaseConfigured()) {
      return jsonResponse<AnalyticsResponse>({ ok: true, source: DATA_SOURCE.none });
    }

    const result = await readAnalytics(days);
    if (!result.ok) {
      return rejectionResponse(storageUnavailable());
    }
    return jsonResponse<AnalyticsResponse>({ ok: true, source: DATA_SOURCE.supabase, analytics: result.value });
  } catch (error) {
    unstable_rethrow(error);
    console.error(STORAGE_LOG_EVENT.analyticsUnexpected, {
      error: error instanceof Error ? error?.name : typeof error,
    });
    return unexpectedFailureResponse();
  }
}

/**
 * Answer methods other than GET with a JSON 405 and an Allow header.
 *
 * @returns A 405 response with the ApiFailure shape.
 */
async function notAllowed(): Promise<NextResponse<AnalyticsResponse>> {
  try {
    return methodNotAllowedResponse(ANALYTICS_ALLOWED_METHODS);
  } catch {
    return unexpectedFailureResponse();
  }
}

/**
 * Describe the supported methods.
 *
 * @returns A 204 response with an Allow header.
 */
export async function OPTIONS(): Promise<NextResponse> {
  try {
    return optionsResponse(ANALYTICS_ALLOWED_METHODS);
  } catch {
    return optionsResponse(ANALYTICS_ALLOWED_METHODS);
  }
}

export const POST = notAllowed;
export const PUT = notAllowed;
export const PATCH = notAllowed;
export const DELETE = notAllowed;
