import { NextResponse } from "next/server";
import {
  ALLOW_HEADER,
  ALLOWED_METHODS,
  CACHE_CONTROL_HEADER,
  ERROR_CODE,
  ERROR_MESSAGE,
  HTTP_STATUS,
  NO_STORE,
  RESULT_PROVIDER_HEADER,
  RESULT_SOURCE_HEADER,
  RETRY_AFTER_HEADER,
} from "@/lib/constants";
import type { FeedbackSuccess } from "@/lib/feedback";
import { toVerdict, type ApiFailure, type ClassifySuccess, type ErrorCode, type FailureDetails } from "@/lib/verdict";

/** A request the route will not or could not answer, with what to tell the browser. */
export interface Rejection {
  ok: false;
  /** HTTP status code to respond with. */
  status: number;
  /** Stable code the browser translates by. */
  code: ErrorCode;
  /** English message that is safe to show to the person using the app. */
  message: string;
  /** Values a translated message needs, sent as body fields. retryAfterSeconds also becomes Retry-After. */
  details?: FailureDetails;
}

/**
 * Build a rejection.
 *
 * @param status - HTTP status code.
 * @param code - Stable failure code.
 * @param message - English message that is safe to show to the person using the app.
 * @param details - Values a translated message needs, such as retryAfterSeconds.
 * @returns The rejection.
 */
export function reject(status: number, code: ErrorCode, message: string, details?: FailureDetails): Rejection {
  try {
    return details === undefined ? { ok: false, status, code, message } : { ok: false, status, code, message, details };
  } catch {
    return {
      ok: false,
      status: HTTP_STATUS.internalServerError,
      code: ERROR_CODE.unknown,
      message: ERROR_MESSAGE.unknown,
    };
  }
}

/**
 * Headers sent with every API response.
 *
 * @param extra - Further headers for this response.
 * @returns The headers, with caching turned off.
 */
function baseHeaders(extra?: Record<string, string>): Record<string, string> {
  try {
    return { ...extra, [CACHE_CONTROL_HEADER]: NO_STORE };
  } catch {
    return { [CACHE_CONTROL_HEADER]: NO_STORE };
  }
}

/**
 * Turn a rejection into a JSON response with the ApiFailure shape.
 *
 * @param rejection - What went wrong.
 * @returns The JSON response, with Retry-After when there is a known wait.
 */
export function rejectionResponse(rejection: Rejection): NextResponse<ApiFailure> {
  try {
    const body: ApiFailure = {
      ...rejection?.details,
      ok: false,
      code: rejection.code,
      message: rejection.message,
    };
    const retryAfterSeconds = rejection?.details?.retryAfterSeconds;
    const headers =
      retryAfterSeconds === undefined
        ? baseHeaders()
        : baseHeaders({ [RETRY_AFTER_HEADER]: String(retryAfterSeconds) });
    return NextResponse.json(body, { status: rejection.status, headers });
  } catch {
    return unexpectedFailureResponse();
  }
}

/**
 * The response for a failure nobody planned for. Falls back to a hand-built response so it cannot fail again.
 *
 * @returns A 500 JSON response with the ApiFailure shape.
 */
export function unexpectedFailureResponse(): NextResponse<ApiFailure> {
  const body: ApiFailure = { ok: false, code: ERROR_CODE.unknown, message: ERROR_MESSAGE.unknown };
  try {
    return NextResponse.json(body, { status: HTTP_STATUS.internalServerError, headers: baseHeaders() });
  } catch {
    return new NextResponse(JSON.stringify(body), {
      status: HTTP_STATUS.internalServerError,
      headers: baseHeaders(),
    });
  }
}

/** What a classify success response carries. */
export interface SuccessDetails {
  probability: number;
  checkId: string;
  /** Where the answer came from, sent as X-Result-Source. */
  source: string;
  /** Provider that answered, sent as X-Result-Provider and in the body when known. */
  provider?: "jev" | "openai";
  /** Model that answered, when known. */
  model?: string;
}

/**
 * Build the classify success response with the ClassifySuccess shape.
 * Verdict thresholds are the same whichever provider answered.
 *
 * @param details - Probability, check id, source and, when known, provider and model.
 * @returns The JSON response.
 */
export function successResponse(details: SuccessDetails): NextResponse<ClassifySuccess> {
  const body: ClassifySuccess = {
    ok: true,
    probability: details.probability,
    verdict: toVerdict(details.probability),
    checkId: details.checkId,
  };
  try {
    if (details.provider) {
      body.provider = details.provider;
    }
    if (details.model) {
      body.model = details.model;
    }
    const extra: Record<string, string> = { [RESULT_SOURCE_HEADER]: details.source };
    if (details.provider) {
      extra[RESULT_PROVIDER_HEADER] = details.provider;
    }
    return NextResponse.json(body, { headers: baseHeaders(extra) });
  } catch {
    return NextResponse.json(body, { headers: { [CACHE_CONTROL_HEADER]: NO_STORE } });
  }
}

/**
 * Build a JSON success response with caching turned off.
 *
 * @param body - The body to send.
 * @returns The JSON response.
 */
export function jsonResponse<Body>(body: Body): NextResponse<Body> {
  try {
    return NextResponse.json(body, { headers: baseHeaders() });
  } catch {
    return NextResponse.json(body, { headers: { [CACHE_CONTROL_HEADER]: NO_STORE } });
  }
}

/**
 * Build the feedback success response.
 *
 * @returns `{ ok: true }` as JSON.
 */
export function feedbackSuccessResponse(): NextResponse<FeedbackSuccess> {
  try {
    return NextResponse.json({ ok: true }, { headers: baseHeaders() });
  } catch {
    return NextResponse.json({ ok: true }, { headers: { [CACHE_CONTROL_HEADER]: NO_STORE } });
  }
}

/**
 * Build the 405 response for methods a route does not answer.
 *
 * @param allowed - Value for the Allow header. Defaults to POST and OPTIONS.
 * @returns A JSON 405 response with an Allow header.
 */
export function methodNotAllowedResponse(allowed: string = ALLOWED_METHODS): NextResponse<ApiFailure> {
  try {
    return NextResponse.json(
      { ok: false, code: ERROR_CODE.methodNotAllowed, message: ERROR_MESSAGE.methodNotAllowed },
      { status: HTTP_STATUS.methodNotAllowed, headers: baseHeaders({ [ALLOW_HEADER]: allowed }) },
    );
  } catch {
    return unexpectedFailureResponse();
  }
}

/**
 * Build the OPTIONS response, listing only the methods the route really supports.
 *
 * @param allowed - Value for the Allow header. Defaults to POST and OPTIONS.
 * @returns An empty 204 response with an Allow header.
 */
export function optionsResponse(allowed: string = ALLOWED_METHODS): NextResponse {
  try {
    return new NextResponse(null, {
      status: HTTP_STATUS.noContent,
      headers: baseHeaders({ [ALLOW_HEADER]: allowed }),
    });
  } catch {
    return new NextResponse(null, { status: HTTP_STATUS.noContent });
  }
}
