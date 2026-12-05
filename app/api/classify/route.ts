import { unstable_rethrow } from "next/navigation";
import { connection, type NextResponse } from "next/server";
import {
  CLASSIFY_AFTER_DEADLINE_MS,
  ERROR_CODE,
  ERROR_MESSAGE,
  HTTP_STATUS,
  LOG_EVENT,
  SERVER_TIME_BUDGET_MS,
} from "@/lib/constants";
import { classifyPhoto } from "@/lib/server/classify";
import { checkImageBytes } from "@/lib/server/image-sniff";
import { checkMetaFrom, saveCheck } from "@/lib/server/check-store";
import { runAfterResponse } from "@/lib/server/after-response";
import { clientKeyFrom } from "@/lib/server/rate-limit";
import {
  methodNotAllowedResponse,
  optionsResponse,
  reject,
  rejectionResponse,
  successResponse,
  unexpectedFailureResponse,
} from "@/lib/server/responses";
import { takeRateSlot } from "@/lib/server/shared-rate-limit";
import { isBackupConfigured } from "@/lib/server/providers/openai";
import { checkContentType, checkDeclaredLength, readApiKey, readUpload } from "@/lib/server/upload";
import { checkCompletedEvent, scheduleWebhook } from "@/lib/server/webhook";
import type { ClassifyResponse } from "@/lib/verdict";

/**
 * Longest the function may run on Vercel, in seconds. Must stay a literal for Next to read it.
 * The route stops waiting after SERVER_TIME_BUDGET_MS (25 s), leaving room to send the answer.
 */
export const maxDuration = 30;

/**
 * Check whether an uploaded photo shows a hot dog.
 * Expects multipart form data with one JPEG or PNG in the `photo` field. Guards run from
 * cheapest to most expensive and each returns early with a ClassifyFailure body.
 * Rate limiting counts every request that gets as far as reading a body, including ones later
 * answered from the cache, because reading and hashing the upload is the cost being protected.
 * A fresh answer is stored in hdon_checks (with the optional X-Client-Id and X-Locale) and
 * announced with a check.completed webhook, both after the response; cache hits, stored answers
 * and shared calls are not stored or announced again.
 *
 * @param request - Incoming request.
 * @returns JSON with the verdict, or a message explaining the failure.
 */
export async function POST(request: Request): Promise<NextResponse<ClassifyResponse>> {
  const startedAt = Date.now();
  try {
    if (!readApiKey() && !isBackupConfigured()) {
      return rejectionResponse(reject(HTTP_STATUS.internalServerError, ERROR_CODE.missingKey, ERROR_MESSAGE.missingKey));
    }

    const headerProblem = checkContentType(request.headers) ?? checkDeclaredLength(request.headers);
    if (headerProblem) {
      return rejectionResponse(headerProblem);
    }

    const clientKey = clientKeyFrom(request.headers);
    const slot = await takeRateSlot("classify", clientKey, startedAt);
    if (!slot.allowed) {
      return rejectionResponse(
        reject(HTTP_STATUS.tooManyRequests, ERROR_CODE.rateLimited, ERROR_MESSAGE.clientLimited, {
          retryAfterSeconds: slot.retryAfterSeconds,
        }),
      );
    }

    const upload = await readUpload(request);
    if (!upload.ok) {
      return rejectionResponse(upload);
    }

    const imageProblem = checkImageBytes(upload.bytes);
    if (imageProblem) {
      return rejectionResponse(imageProblem);
    }

    const answer = await classifyPhoto({
      clientKey,
      bytes: upload.bytes,
      signal: request.signal,
      deadlineAt: startedAt + SERVER_TIME_BUDGET_MS,
    });
    if (!answer.ok) {
      return rejectionResponse(answer);
    }
    if (answer.announce) {
      runAfterResponse(saveCheck.bind(null, answer.announce, checkMetaFrom(request.headers)));
      scheduleWebhook(checkCompletedEvent(answer.announce), startedAt + CLASSIFY_AFTER_DEADLINE_MS);
    }
    return successResponse(answer);
  } catch (error) {
    console.error(LOG_EVENT.unexpected, {
      error: error instanceof Error ? error?.name : typeof error,
      detail: error instanceof Error ? error?.message : undefined,
    });
    return unexpectedFailureResponse();
  }
}

/**
 * Answer methods other than POST with a JSON 405 and an Allow header, instead of Next's empty 405.
 * Calls connection() first so Cache Components never prerenders the GET export, and rethrows
 * Next's internal prerender signal instead of swallowing it.
 *
 * @returns A 405 response with the ClassifyFailure shape.
 */
async function notAllowed(): Promise<NextResponse<ClassifyResponse>> {
  try {
    await connection();
    return methodNotAllowedResponse();
  } catch (error) {
    unstable_rethrow(error);
    return methodNotAllowedResponse();
  }
}

/**
 * Describe the supported methods. Defined so Next's automatic OPTIONS does not list the 405 handlers.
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
