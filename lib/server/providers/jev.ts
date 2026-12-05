/**
 * Jev (TypeSafe System One), the primary provider.
 *
 * The SDK client is created once per instance and rebuilt only when the key changes.
 * Without a backup: MODEL_TIMEOUT_MS per attempt and MODEL_MAX_RETRIES retries, as before.
 * With a backup: one attempt of at most JEV_TIMEOUT_WITH_BACKUP_MS (or less when the budget is
 * smaller) and no retries, so the backup still has time.
 */

import { TypeSafeClient, image, noul, type RequestOptions } from "@typesafe-ai/sdk";
import {
  ERROR_CODE,
  ERROR_MESSAGE,
  HOT_DOG_NO,
  HOT_DOG_QUESTION,
  HOT_DOG_YES,
  HTTP_STATUS,
  IMAGE_SUPPORT_HEADER,
  IMAGE_SUPPORT_HEADER_VALUE,
  LOG_EVENT,
  MODEL_BACKOFF_INITIAL_MS,
  MODEL_BACKOFF_MAX_MS,
  MODEL_LOG_LEVEL,
  MODEL_MAX_RETRIES,
  MODEL_TIMEOUT_MS,
  PROVIDER,
  UPSTREAM_RETRY_STATUSES,
} from "@/lib/constants";
import { isProbability } from "@/lib/server/probability";
import { ProviderError, type ClassifierProvider, type ProviderAnswer } from "@/lib/server/providers/types";
import { reject } from "@/lib/server/responses";
import { readApiKey } from "@/lib/server/upload";
import { failureOf, rejectionFromUpstreamError } from "@/lib/server/upstream-errors";

/** The SDK client and the key it was built with, created on first use. */
let clientHolder: { apiKey: string; client: TypeSafeClient } | undefined;

/**
 * Return the TypeSafe client for this instance, building it on first use or when the key changes.
 * Worst case per call without a backup: MODEL_TIMEOUT_MS x (MODEL_MAX_RETRIES + 1) + MODEL_BACKOFF_MAX_MS x MODEL_MAX_RETRIES.
 * 429 is not retried here so its Retry-After can go straight back to the browser.
 *
 * @param apiKey - TypeSafe API key.
 * @returns The client.
 */
function getClient(apiKey: string): TypeSafeClient {
  try {
    if (clientHolder?.apiKey === apiKey) {
      return clientHolder.client;
    }
    const client = new TypeSafeClient({
      apiKey,
      timeout: MODEL_TIMEOUT_MS,
      logLevel: MODEL_LOG_LEVEL,
      retry: {
        maxRetries: MODEL_MAX_RETRIES,
        backoffInitialMs: MODEL_BACKOFF_INITIAL_MS,
        backoffMaxMs: MODEL_BACKOFF_MAX_MS,
        maxRetryAfterMs: MODEL_BACKOFF_MAX_MS,
        httpStatuses: new Set(UPSTREAM_RETRY_STATUSES),
      },
      defaultHeaders: { [IMAGE_SUPPORT_HEADER]: IMAGE_SUPPORT_HEADER_VALUE },
    });
    clientHolder = { apiKey, client };
    return client;
  } catch (error) {
    clientHolder = undefined;
    throw error;
  }
}

/**
 * Build the per-call SDK options.
 *
 * @param signal - Cancels the call.
 * @param budgetMs - Longest the call may take, used only when a backup waits behind it.
 * @param shortened - True when a backup is configured.
 * @returns Options for systemOne.
 */
function callOptions(signal: AbortSignal, budgetMs: number, shortened: boolean): RequestOptions {
  try {
    if (!shortened) {
      return { signal };
    }
    return { signal, timeout: Math.max(1, Math.floor(budgetMs)), retry: { maxRetries: 0 } };
  } catch {
    return { signal };
  }
}

/**
 * Create the Jev provider.
 *
 * @param shortened - True when a backup is configured: one attempt within `budgetMs`, no retries.
 * @returns The provider.
 */
export function createJevProvider(shortened: boolean): ClassifierProvider {
  try {
    return {
      name: PROVIDER.jev,
      /**
       * Ask Jev the hot dog question.
       *
       * @param bytes - Validated JPEG or PNG bytes.
       * @param mimeType - Not needed by Jev, which reads the format from the bytes.
       * @param signal - Cancels the call.
       * @param budgetMs - Longest the call may take when a backup is configured.
       * @param photo - Short photo fingerprint for logs.
       * @returns The answer. Throws a ProviderError on failure.
       */
      async classify(bytes, mimeType, signal, budgetMs, photo = ""): Promise<ProviderAnswer> {
        try {
          const apiKey = readApiKey();
          if (!apiKey) {
            throw new ProviderError(
              "provider",
              "missing_key",
              reject(HTTP_STATUS.internalServerError, ERROR_CODE.missingKey, ERROR_MESSAGE.missingKey),
            );
          }
          const { data, requestId } = await getClient(apiKey)
            .systemOne(
              {
                state: { photo: image(bytes) },
                questions: {
                  hotDog: noul(HOT_DOG_QUESTION, { true: HOT_DOG_YES, false: HOT_DOG_NO }),
                },
              },
              callOptions(signal, budgetMs, shortened),
            )
            .withResponse();
          const probability: unknown = data?.answers?.hotDog?.noul;
          if (!isProbability(probability)) {
            console.error(LOG_EVENT.badAnswer, {
              photo,
              provider: PROVIDER.jev,
              upstreamRequestId: requestId,
              answerType: typeof probability,
            });
            throw new ProviderError(
              "provider",
              "bad_answer",
              reject(HTTP_STATUS.badGateway, ERROR_CODE.unknown, ERROR_MESSAGE.unknown),
            );
          }
          const answer: ProviderAnswer = { probability, provider: PROVIDER.jev, requestId };
          if (typeof data?.model === "string" && data.model) {
            answer.model = data.model;
          }
          return answer;
        } catch (error) {
          if (error instanceof ProviderError) {
            throw error;
          }
          const failure = failureOf(error);
          throw new ProviderError(failure.kind, failure.failureClass, rejectionFromUpstreamError(error, photo));
        }
      },
    };
  } catch (error) {
    throw error;
  }
}
