import { unstable_rethrow } from "next/navigation";
import { connection, type NextResponse } from "next/server";
import {
  CONTENT_TYPE_HEADER,
  ERROR_CODE,
  FEEDBACK_AFTER_DEADLINE_MS,
  FEEDBACK_MAX_BYTES,
  FEEDBACK_MESSAGE,
  HTTP_STATUS,
  JSON_CONTENT_TYPE,
  LOG_EVENT,
} from "@/lib/constants";
import type { FeedbackResponse } from "@/lib/feedback";
import { parseFeedback, rememberFeedback } from "@/lib/server/feedback";
import { runAfterResponse } from "@/lib/server/after-response";
import { saveFeedback } from "@/lib/server/feedback-store";
import { clientKeyFrom } from "@/lib/server/rate-limit";
import { takeRateSlot } from "@/lib/server/shared-rate-limit";
import { readBodyWithLimit } from "@/lib/server/read-body";
import {
  feedbackSuccessResponse,
  methodNotAllowedResponse,
  optionsResponse,
  reject,
  rejectionResponse,
  unexpectedFailureResponse,
} from "@/lib/server/responses";
import { isDeclaredLengthOver } from "@/lib/server/upload";
import { feedbackSubmittedEvent, scheduleWebhook } from "@/lib/server/webhook";

/**
 * Longest the function may run on Vercel, in seconds. Must stay a literal for Next to read it.
 * Covers the webhook sent with `after`, which must finish by FEEDBACK_AFTER_DEADLINE_MS.
 */
export const maxDuration = 10;

/**
 * Accept thumbs up or down on a check, with an optional correction and comment for "down".
 * The outcome is logged as one line, upserted into hdon_feedback when Supabase is on (after the
 * response; a missing check row is logged and tolerated), and sent as a feedback.submitted
 * webhook. Without Supabase the webhook is the only durable record. Repeating the same feedback is a quiet success that
 * sends nothing; changing it for the same check is accepted as an update.
 *
 * @param request - JSON body matching FeedbackRequest.
 * @returns `{ ok: true }`, or a failure with a code and message.
 */
export async function POST(request: Request): Promise<NextResponse<FeedbackResponse>> {
  const startedAt = Date.now();
  try {
    const contentType = request.headers?.get(CONTENT_TYPE_HEADER)?.toLowerCase() ?? "";
    if (!contentType.startsWith(JSON_CONTENT_TYPE)) {
      return rejectionResponse(
        reject(HTTP_STATUS.unsupportedMediaType, ERROR_CODE.invalidRequest, FEEDBACK_MESSAGE.invalid),
      );
    }

    const tooLarge = reject(HTTP_STATUS.payloadTooLarge, ERROR_CODE.tooLarge, FEEDBACK_MESSAGE.tooLarge, {
      maxBytes: FEEDBACK_MAX_BYTES,
    });
    if (isDeclaredLengthOver(request.headers, FEEDBACK_MAX_BYTES)) {
      return rejectionResponse(tooLarge);
    }

    const slot = await takeRateSlot("feedback", clientKeyFrom(request.headers), startedAt);
    if (!slot.allowed) {
      return rejectionResponse(
        reject(HTTP_STATUS.tooManyRequests, ERROR_CODE.rateLimited, FEEDBACK_MESSAGE.limited, {
          retryAfterSeconds: slot.retryAfterSeconds,
        }),
      );
    }

    const body = await readBodyWithLimit(request.body, FEEDBACK_MAX_BYTES);
    if (!body.ok) {
      return rejectionResponse(
        body.reason === "too-large"
          ? tooLarge
          : reject(HTTP_STATUS.badRequest, ERROR_CODE.invalidRequest, FEEDBACK_MESSAGE.invalid),
      );
    }

    const parsed = parseFeedback(body.bytes);
    if (!parsed.ok) {
      return rejectionResponse(parsed);
    }

    const feedback = parsed.value;
    const memory = rememberFeedback(feedback, startedAt);
    console.info(LOG_EVENT.feedbackReceived, {
      checkId: feedback.checkId,
      rating: feedback.rating,
      expected: feedback.expected,
      commentLength: feedback.comment?.length ?? 0,
      duplicate: memory.duplicate,
      isUpdate: memory.isUpdate,
    });
    if (!memory.duplicate) {
      runAfterResponse(saveFeedback.bind(null, feedback));
      scheduleWebhook(
        feedbackSubmittedEvent({
          ...feedback,
          isUpdate: memory.isUpdate,
          occurredAt: new Date(startedAt).toISOString(),
        }),
        startedAt + FEEDBACK_AFTER_DEADLINE_MS,
      );
    }
    return feedbackSuccessResponse();
  } catch (error) {
    console.error(LOG_EVENT.feedbackUnexpected, {
      error: error instanceof Error ? error?.name : typeof error,
      detail: error instanceof Error ? error?.message : undefined,
    });
    return unexpectedFailureResponse();
  }
}

/**
 * Answer methods other than POST with a JSON 405 and an Allow header.
 * Calls connection() first so Cache Components never prerenders the GET export.
 *
 * @returns A 405 response with the ApiFailure shape.
 */
async function notAllowed(): Promise<NextResponse<FeedbackResponse>> {
  try {
    await connection();
    return methodNotAllowedResponse();
  } catch (error) {
    unstable_rethrow(error);
    return methodNotAllowedResponse();
  }
}

/**
 * Describe the supported methods.
 *
 * @returns A 204 response with an Allow header.
 */
export async function OPTIONS(): Promise<NextResponse> {
  try {
    return optionsResponse();
  } catch {
    return optionsResponse();
  }
}

export const GET = notAllowed;
export const PUT = notAllowed;
export const PATCH = notAllowed;
export const DELETE = notAllowed;
