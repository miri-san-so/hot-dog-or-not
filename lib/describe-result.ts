import type { CheckEvent, CheckIssue, CheckNotice, CheckResult, QueuePause } from "@/lib/check-types";
import { RATE_LIMIT_MAX_CHECKS } from "@/lib/constants";
import type { MessageValues } from "@/lib/format-message";
import { formatPercent, translateActive, type MessageKey } from "@/lib/i18n/core";
import { en } from "@/lib/i18n/messages/en";

/**
 * Turn stored codes and values into display text in the active locale. This is the one place
 * where check state becomes words. These functions read the locale from the i18n store, so
 * components that show their output must re-render on a locale change: call `useT()` or
 * `useLocale()` in that component.
 */

/**
 * Whether a string is a key in the message catalog.
 *
 * @param key - Candidate key.
 * @returns Whether en.ts has it.
 */
function isMessageKey(key: string): key is MessageKey {
  try {
    return key in en;
  } catch {
    return false;
  }
}

/**
 * Translate a key built from a code, falling back to another key when the code is unknown.
 *
 * @param key - Key built from a stored code.
 * @param fallback - Key to use when `key` is not in the catalog.
 * @param values - Values for the template.
 * @returns The message in the active locale.
 */
function translateCode(key: string, fallback: MessageKey, values?: MessageValues): string {
  try {
    return translateActive(isMessageKey(key) ? key : fallback, values ?? {});
  } catch {
    return translateActive(fallback);
  }
}

/**
 * Show a probability as a percentage.
 *
 * @param probability - Probability from 0 to 1.
 * @returns Text such as "97%" ("97 %" in German).
 */
export function percentText(probability: number): string {
  try {
    return formatPercent(probability);
  } catch {
    return "";
  }
}

/**
 * Build the sentence that states the likelihood.
 *
 * @param probability - Probability from 0 to 1 that the photo shows a hot dog.
 * @returns A sentence such as "97% likely to be a hot dog".
 */
export function likelihoodSentence(probability: number): string {
  try {
    return translateActive("check.likelihood", { percent: formatPercent(probability) });
  } catch {
    return "";
  }
}

/**
 * Describe a result in one spoken phrase, such as "Hot dog. 97% likely to be a hot dog."
 *
 * @param result - The finished check.
 * @returns Text to read aloud or announce.
 */
export function describeResult(result: CheckResult): string {
  try {
    return translateActive("check.spokenResult", {
      verdict: translateCode(`verdict.${result?.verdict}`, "verdict.unsure"),
      percent: formatPercent(result?.probability),
    });
  } catch {
    return likelihoodSentence(result?.probability);
  }
}

/**
 * Text for a failed check. A server failure is translated by its code ("code.<code>"); the
 * server's English message is the fallback when the code has no translation.
 *
 * @param issue - The stored issue.
 * @returns The message to show.
 */
export function issueText(issue: CheckIssue | null | undefined): string {
  try {
    const serverKey = `code.${issue?.serverCode ?? ""}`;
    if (issue?.serverCode && isMessageKey(serverKey)) {
      return translateActive(serverKey, issue?.values ?? {});
    }
    if (issue?.serverMessage) {
      return issue.serverMessage;
    }
    return translateCode(`check.error.${issue?.code ?? "unknown"}`, "check.error.unknown", issue?.values);
  } catch {
    return translateActive("check.error.unknown");
  }
}

/**
 * Text for a message about photos that were not added.
 *
 * @param notice - The stored notice.
 * @returns The message to show.
 */
export function noticeText(notice: CheckNotice): string {
  try {
    return translateCode(`check.notice.${notice?.code}`, "check.notice.noPhotoFound", notice?.values);
  } catch {
    return translateActive("check.notice.noPhotoFound");
  }
}

/**
 * Text for a queue event, for whoever shows it as a toast.
 *
 * @param event - The event from the photo check hook.
 * @returns The message to show.
 */
export function eventText(event: CheckEvent): string {
  try {
    if (event?.code === "photosSkipped") {
      return event.notice ? noticeText(event.notice) : translateActive("check.notice.noPhotoFound");
    }
    const key = `check.event.${event?.code}`;
    return isMessageKey(key) ? translateActive(key, event?.values ?? {}) : "";
  } catch {
    return "";
  }
}

/**
 * Why the queue is paused, without the countdown.
 *
 * @param pause - The pause.
 * @returns The message to show.
 */
export function pauseText(pause: QueuePause): string {
  try {
    if (pause?.reason === "offline") {
      return translateActive("check.pauseOffline");
    }
    if (pause?.reason === "serverLimit") {
      const serverKey = `code.${pause?.serverCode ?? ""}`;
      if (pause?.serverCode && isMessageKey(serverKey)) {
        return translateActive(serverKey);
      }
      return pause?.serverMessage ?? translateActive("check.error.busy");
    }
    return translateActive("check.pauseClientLimit", { max: RATE_LIMIT_MAX_CHECKS });
  } catch {
    return translateActive("check.pausedAnnouncement");
  }
}

/**
 * The live countdown shown while the queue is paused.
 *
 * @param seconds - Whole seconds left.
 * @returns A sentence such as "Checking continues in 42 seconds.", or an empty string at 0.
 */
export function countdownText(seconds: number): string {
  try {
    if (seconds <= 0) {
      return "";
    }
    return seconds === 1
      ? translateActive("check.pauseCountdownOne")
      : translateActive("check.pauseCountdownOther", { seconds });
  } catch {
    return "";
  }
}
