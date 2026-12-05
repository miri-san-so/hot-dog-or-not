import type { CheckErrorCode, CheckIssue } from "@/lib/check-types";

/**
 * An Error that carries a {@link CheckIssue}. Its `message` is the error code, never
 * display text; text is looked up from the code when it is shown.
 */
export type CheckError = Error & {
  issue: CheckIssue;
  /** For rate limit failures: when the next check may be sent, in milliseconds since the epoch. */
  retryAt?: number;
};

/**
 * Build an error that carries a check issue.
 *
 * @param issue - What went wrong, as a code and values.
 * @param retryAt - For rate limit failures, when the next check may be sent.
 * @returns The error, ready to throw.
 */
export function checkError(issue: CheckIssue, retryAt?: number): CheckError {
  try {
    return Object.assign(new Error(issue?.code), { issue, retryAt });
  } catch {
    const fallback: CheckIssue = { code: "unknown" };
    return Object.assign(new Error(fallback.code), { issue: fallback });
  }
}

/**
 * Build an error for a client error code with no values.
 *
 * @param code - Client error code.
 * @returns The error, ready to throw.
 */
export function codeError(code: CheckErrorCode): CheckError {
  try {
    return checkError({ code });
  } catch {
    return checkError({ code: "unknown" });
  }
}

/**
 * Tell whether a thrown value is a {@link CheckError}.
 *
 * @param value - Whatever was thrown.
 * @returns True when the value carries a check issue.
 */
export function isCheckError(value: unknown): value is CheckError {
  try {
    return value instanceof Error && typeof (value as Partial<CheckError>)?.issue?.code === "string";
  } catch {
    return false;
  }
}
