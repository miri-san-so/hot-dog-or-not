/**
 * Validation and de-duplication for POST /api/feedback.
 *
 * Accepted feedback is written to one structured log line, stored in hdon_feedback when
 * Supabase is on (feedback-store.ts), and sent as a `feedback.submitted` webhook. Without
 * Supabase the webhook is the only durable sink. The de-duplication memory below is
 * per serverless instance, so a repeat that lands on another instance can fire a second
 * webhook; it carries the same deterministic event id, so receivers can drop it.
 *
 * Check ids cannot be verified without shared storage, so any well-formed id is accepted.
 * Rate limiting and the deterministic event id keep that from turning into noise. The verdict
 * and probability are as reported by the browser and are labelled that way downstream.
 */

import { createHash } from "node:crypto";
import {
  CHECK_ID_PATTERN,
  ERROR_CODE,
  FEEDBACK_COMMENT_MAX_LENGTH,
  FEEDBACK_EXPECTED,
  FEEDBACK_FIELDS,
  FEEDBACK_MESSAGE,
  FEEDBACK_RATING,
  FEEDBACK_SEEN_MAX_ENTRIES,
  FEEDBACK_SEEN_TTL_MS,
  HTTP_STATUS,
  SERVER_HASH_ALGORITHM,
  VERDICT,
} from "@/lib/constants";
import type { FeedbackExpected, FeedbackRating, FeedbackRequest } from "@/lib/feedback";
import { isProbability } from "@/lib/server/probability";
import { reject, type Rejection } from "@/lib/server/responses";
import { TtlLruCache } from "@/lib/server/result-cache";
import type { Verdict } from "@/lib/verdict";

/** Feedback that passed validation, with `expected` and `comment` dropped for "up" ratings. */
export interface ValidFeedback {
  ok: true;
  value: FeedbackRequest;
}

/** What remembering a piece of feedback found. */
export interface FeedbackMemory {
  /** The same check id, rating, expected value and comment were already accepted. */
  duplicate: boolean;
  /** Different feedback for the same check id was accepted earlier. */
  isUpdate: boolean;
}

/** Fingerprint of the last accepted feedback for each check id. */
const seenFeedback = new TtlLruCache<string>({
  maxEntries: FEEDBACK_SEEN_MAX_ENTRIES,
  ttlMs: FEEDBACK_SEEN_TTL_MS,
});

/** Control characters other than tab and newline, removed from comments. */
const CONTROL_CHARACTERS = /[\u0000-\u0008\u000B-\u001F\u007F]/g;

/**
 * The rejection for a body that is not valid feedback.
 *
 * @param field - The field that is wrong, when one can be named.
 * @returns A 400 rejection.
 */
function invalid(field?: string): Rejection {
  try {
    return reject(
      HTTP_STATUS.badRequest,
      ERROR_CODE.invalidRequest,
      FEEDBACK_MESSAGE.invalid,
      field ? { field } : undefined,
    );
  } catch {
    return reject(HTTP_STATUS.badRequest, ERROR_CODE.invalidRequest, FEEDBACK_MESSAGE.invalid);
  }
}

/**
 * Check whether a value is one of a const object's values.
 *
 * @param value - Value to check.
 * @param allowed - Object whose values are allowed.
 * @returns True when the value is one of them.
 */
function isOneOf(value: unknown, allowed: Record<string, string>): value is string {
  try {
    return typeof value === "string" && Object.values(allowed).includes(value);
  } catch {
    return false;
  }
}

/**
 * Check whether a value is a plain JSON object.
 *
 * @param value - Parsed JSON.
 * @returns True for an object that is not an array or null.
 */
function isPlainObject(value: unknown): value is Record<string, unknown> {
  try {
    return typeof value === "object" && value !== null && !Array.isArray(value);
  } catch {
    return false;
  }
}

/**
 * Clean a comment: remove control characters, trim, and treat an empty result as no comment.
 *
 * @param raw - The comment as sent.
 * @returns The cleaned comment, undefined when absent, or a rejection when it is not text or too long.
 */
function cleanComment(raw: unknown): string | undefined | Rejection {
  try {
    if (raw === undefined || raw === null) {
      return undefined;
    }
    if (typeof raw !== "string") {
      return invalid("comment");
    }
    const cleaned = raw.replace(CONTROL_CHARACTERS, "").trim();
    if (!cleaned) {
      return undefined;
    }
    if (Array.from(cleaned).length > FEEDBACK_COMMENT_MAX_LENGTH) {
      return reject(HTTP_STATUS.badRequest, ERROR_CODE.invalidRequest, FEEDBACK_MESSAGE.commentTooLong, {
        field: "comment",
        maxLength: FEEDBACK_COMMENT_MAX_LENGTH,
      });
    }
    return cleaned;
  } catch {
    return invalid("comment");
  }
}

/**
 * Parse and validate a feedback body. Unknown fields are rejected. `expected` and `comment`
 * are validated whatever the rating, then dropped when the rating is "up".
 *
 * @param bytes - Raw request body.
 * @returns The validated feedback, or a rejection naming the first bad field.
 */
export function parseFeedback(bytes: Uint8Array): ValidFeedback | Rejection {
  try {
    let parsed: unknown;
    try {
      parsed = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    } catch {
      return invalid();
    }
    if (!isPlainObject(parsed)) {
      return invalid();
    }
    const unknownField = Object.keys(parsed).find(isUnknownField);
    if (unknownField !== undefined) {
      return invalid(unknownField);
    }
    const { checkId, rating, verdict, probability, expected } = parsed;
    if (typeof checkId !== "string" || !CHECK_ID_PATTERN.test(checkId)) {
      return invalid("checkId");
    }
    if (!isOneOf(rating, FEEDBACK_RATING)) {
      return invalid("rating");
    }
    if (!isOneOf(verdict, VERDICT)) {
      return invalid("verdict");
    }
    if (!isProbability(probability)) {
      return invalid("probability");
    }
    if (expected !== undefined && expected !== null && !isOneOf(expected, FEEDBACK_EXPECTED)) {
      return invalid("expected");
    }
    const comment = cleanComment(parsed?.comment);
    if (typeof comment === "object") {
      return comment;
    }
    const value: FeedbackRequest = {
      checkId,
      rating: rating as FeedbackRating,
      verdict: verdict as Verdict,
      probability,
    };
    if (rating === FEEDBACK_RATING.down) {
      if (typeof expected === "string") {
        value.expected = expected as FeedbackExpected;
      }
      if (comment) {
        value.comment = comment;
      }
    }
    return { ok: true, value };
  } catch {
    return invalid();
  }
}

/**
 * Check whether a body field is not part of the contract.
 *
 * @param field - Field name.
 * @returns True when the field is not allowed.
 */
function isUnknownField(field: string): boolean {
  try {
    return !FEEDBACK_FIELDS.includes(field);
  } catch {
    return true;
  }
}

/**
 * Fingerprint the parts of feedback that make it different from earlier feedback.
 *
 * @param feedback - Validated feedback.
 * @returns Hex digest of rating, expected and comment.
 */
function fingerprint(feedback: FeedbackRequest): string {
  try {
    return createHash(SERVER_HASH_ALGORITHM)
      .update([feedback.rating, feedback.expected ?? "", feedback.comment ?? ""].join("\n"))
      .digest("hex");
  } catch {
    return `${feedback?.rating}`;
  }
}

/**
 * Remember feedback and report whether it repeats or replaces earlier feedback for the same check.
 * Check and store happen with no await in between, so two identical requests cannot both pass.
 *
 * @param feedback - Validated feedback.
 * @param now - Current time in milliseconds.
 * @returns Whether it is a duplicate or an update.
 */
export function rememberFeedback(feedback: FeedbackRequest, now: number): FeedbackMemory {
  try {
    const current = fingerprint(feedback);
    const previous = seenFeedback.get(feedback.checkId, now);
    if (previous === current) {
      return { duplicate: true, isUpdate: false };
    }
    seenFeedback.set(feedback.checkId, current, now);
    return { duplicate: false, isUpdate: previous !== undefined };
  } catch {
    return { duplicate: false, isUpdate: false };
  }
}
