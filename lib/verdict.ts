import { ERROR_CODE, HOT_DOG_THRESHOLD, LOGO_ERROR_CODE, NOT_HOT_DOG_THRESHOLD, VERDICT } from "@/lib/constants";

/** One of the three outcomes a check can have. */
export type Verdict = (typeof VERDICT)[keyof typeof VERDICT];

/**
 * Stable machine-readable failure code. The browser translates by this.
 * Includes the logo codes so the shared logo upload reports the same codes as the local one.
 */
export type ErrorCode =
  | (typeof ERROR_CODE)[keyof typeof ERROR_CODE]
  | (typeof LOGO_ERROR_CODE)[keyof typeof LOGO_ERROR_CODE];

/** Body returned by the classification endpoint when a check succeeds. */
export interface ClassifySuccess {
  ok: true;
  /** Probability from 0 to 1 that the photo shows a hot dog. */
  probability: number;
  verdict: Verdict;
  /**
   * Id of the check that produced this answer. Sending the same photo again while it is
   * cached returns the same id, so it can be used to de-duplicate. Needed for feedback.
   */
  checkId?: string;
  /** Provider that answered: "jev", or "openai" when the backup answered. Missing for answers reused from storage. */
  provider?: "jev" | "openai";
  /** Model that answered, when known. Different providers' probabilities are not directly comparable. */
  model?: string;
}

/**
 * Values a translated message may need. Each is sent only with the codes that use it.
 * These are body fields, not only baked into `message`.
 */
export interface FailureDetails {
  /** Seconds to wait before trying again. Sent with `rate_limited` and `busy`. */
  retryAfterSeconds?: number;
  /** Largest accepted size in bytes. Sent with `too_large`. */
  maxBytes?: number;
  /** Smallest accepted side in pixels. Sent with `bad_dimensions`. */
  minSidePx?: number;
  /** Largest accepted side in pixels. Sent with `bad_dimensions`. */
  maxSidePx?: number;
  /** Name of the request field that was wrong. Sent with feedback `invalid_request`. */
  field?: string;
  /** Longest accepted length in characters for `field`. Sent with a comment that is too long. */
  maxLength?: number;
}

/** Failure body shared by every API route. */
export interface ApiFailure extends FailureDetails {
  ok: false;
  /** Stable code to translate by. */
  code: ErrorCode;
  /** English message that is safe to show when there is no translation for `code`. */
  message: string;
}

/** Body returned by the classification endpoint when a check fails. */
export type ClassifyFailure = ApiFailure;

/** Any body the classification endpoint can return. */
export type ClassifyResponse = ClassifySuccess | ClassifyFailure;

/**
 * Turn a probability into a verdict.
 * Probabilities between the two thresholds are reported as unsure instead of forcing a yes or no.
 *
 * @param probability - Probability from 0 to 1 that the photo shows a hot dog.
 * @returns The verdict for that probability.
 */
export function toVerdict(probability: number): Verdict {
  try {
    if (probability >= HOT_DOG_THRESHOLD) {
      return VERDICT.hotDog;
    }
    if (probability <= NOT_HOT_DOG_THRESHOLD) {
      return VERDICT.notHotDog;
    }
    return VERDICT.unsure;
  } catch {
    return VERDICT.unsure;
  }
}

/**
 * Format a probability as a whole percentage.
 *
 * @param probability - Probability from 0 to 1.
 * @returns A whole number from 0 to 100.
 */
export function toPercent(probability: number): number {
  try {
    const bounded = Math.min(1, Math.max(0, Number(probability) || 0));
    return Math.round(bounded * 100);
  } catch {
    return 0;
  }
}
