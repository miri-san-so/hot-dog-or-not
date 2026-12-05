/**
 * Ask Jev, and fall back to the OpenAI backup when Jev fails on its side.
 *
 * Fallback rules:
 * - Only when BACKUP_LLM_KEY is set. Without it, this is exactly the old Jev-only path.
 * - Only for provider-side Jev failures: timeout, connection error, overload (529/503), other
 *   5xx, upstream 429, rejected or missing LLM_KEY, an unusable answer. Never for an image Jev
 *   refused (the upload's fault), and never for a cancelled call. Our own rate limits and daily
 *   caps run before this module, so their refusals never reach it.
 * - While the Jev circuit breaker is open (3 provider-side failures in a row on this instance),
 *   Jev is skipped for 60 s and the backup answers directly.
 *
 * Time: with a backup, Jev gets one attempt of at most JEV_TIMEOUT_WITH_BACKUP_MS and never eats
 * into the BACKUP_TIMEOUT_MS reserved for the backup; both stay inside the request deadline.
 */

import {
  BACKUP_MIN_BUDGET_MS,
  BACKUP_TIMEOUT_MS,
  ERROR_CODE,
  ERROR_MESSAGE,
  HTTP_STATUS,
  JEV_MIN_BUDGET_MS,
  JEV_TIMEOUT_WITH_BACKUP_MS,
  LOG_EVENT,
  PROVIDER,
} from "@/lib/constants";
import { jevBreaker } from "@/lib/server/providers/breaker";
import { createJevProvider } from "@/lib/server/providers/jev";
import { getBackupProvider } from "@/lib/server/providers/openai";
import { ProviderError, type ProviderAnswer } from "@/lib/server/providers/types";
import { reject } from "@/lib/server/responses";

/** Jev without a backup: the original retry policy. */
const jevAlone = createJevProvider(false);

/** Jev with a backup behind it: one shortened attempt. */
const jevWithBackup = createJevProvider(true);

/**
 * Turn anything thrown by a provider into a ProviderError.
 *
 * @param error - What was thrown.
 * @returns A ProviderError.
 */
function asProviderError(error: unknown): ProviderError {
  try {
    if (error instanceof ProviderError) {
      return error;
    }
    return new ProviderError(
      "provider",
      "unknown",
      reject(HTTP_STATUS.internalServerError, ERROR_CODE.unknown, ERROR_MESSAGE.unknown),
    );
  } catch {
    return new ProviderError(
      "provider",
      "unknown",
      reject(HTTP_STATUS.internalServerError, ERROR_CODE.unknown, ERROR_MESSAGE.unknown),
    );
  }
}

/**
 * The failure to report when Jev and the backup both failed: 504 upstream_timeout when either
 * timed out, otherwise 502 upstream_unavailable.
 *
 * @param jevClass - Jev's failure class, or "skipped" when the breaker skipped it.
 * @param backupClass - The backup's failure class.
 * @returns The ProviderError to throw.
 */
function bothFailed(jevClass: string, backupClass: string): ProviderError {
  try {
    if (jevClass === "timeout" || backupClass === "timeout") {
      return new ProviderError(
        "provider",
        "both_failed",
        reject(HTTP_STATUS.gatewayTimeout, ERROR_CODE.upstreamTimeout, ERROR_MESSAGE.timeout),
      );
    }
    return new ProviderError(
      "provider",
      "both_failed",
      reject(HTTP_STATUS.badGateway, ERROR_CODE.upstreamUnavailable, ERROR_MESSAGE.unavailable),
    );
  } catch {
    return asProviderError(undefined);
  }
}

/**
 * Get an answer from Jev, or from the backup when the rules above allow it.
 *
 * @param bytes - Validated JPEG or PNG bytes.
 * @param mimeType - Type found from the bytes.
 * @param signal - Cancels the work when every waiting browser has gone away.
 * @param deadlineAt - Time, in milliseconds since the epoch, by which an answer is needed.
 * @param photo - Short photo fingerprint for logs.
 * @returns The answer. Throws a ProviderError whose `rejection` is what the browser should get.
 */
export async function answerWithProviders(
  bytes: Uint8Array,
  mimeType: string,
  signal: AbortSignal,
  deadlineAt: number,
  photo: string,
): Promise<ProviderAnswer> {
  try {
    const backup = getBackupProvider();
    if (!backup) {
      return await jevAlone.classify(bytes, mimeType, signal, deadlineAt - Date.now(), photo);
    }

    let jevClass = "skipped";
    if (!jevBreaker.isOpen(Date.now())) {
      const jevBudget = Math.max(
        JEV_MIN_BUDGET_MS,
        Math.min(JEV_TIMEOUT_WITH_BACKUP_MS, deadlineAt - Date.now() - BACKUP_TIMEOUT_MS),
      );
      try {
        const answer = await jevWithBackup.classify(bytes, mimeType, signal, jevBudget, photo);
        jevBreaker.recordSuccess();
        return answer;
      } catch (error) {
        const failure = asProviderError(error);
        if (failure.kind !== "provider") {
          throw failure;
        }
        jevClass = failure.failureClass;
        if (jevBreaker.recordFailure(Date.now())) {
          console.warn(LOG_EVENT.breakerOpened, { provider: PROVIDER.jev, lastFailure: jevClass });
        }
      }
    }

    if (signal.aborted) {
      throw new ProviderError(
        "aborted",
        "aborted",
        reject(HTTP_STATUS.clientClosedRequest, ERROR_CODE.cancelled, ERROR_MESSAGE.unknown),
      );
    }
    const backupBudget = Math.min(BACKUP_TIMEOUT_MS, deadlineAt - Date.now());
    if (backupBudget < BACKUP_MIN_BUDGET_MS) {
      console.warn(LOG_EVENT.fallback, { photo, jevFailure: jevClass, backup: "out_of_time" });
      throw bothFailed(jevClass, "timeout");
    }
    try {
      const answer = await backup.classify(bytes, mimeType, signal, backupBudget, photo);
      console.info(LOG_EVENT.fallback, { photo, jevFailure: jevClass, backup: "ok", model: answer.model });
      return answer;
    } catch (error) {
      const failure = asProviderError(error);
      if (failure.kind === "aborted") {
        throw failure;
      }
      console.warn(LOG_EVENT.fallback, { photo, jevFailure: jevClass, backup: failure.failureClass });
      throw bothFailed(jevClass, failure.failureClass);
    }
  } catch (error) {
    throw asProviderError(error);
  }
}
