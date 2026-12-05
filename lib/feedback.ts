/**
 * Contract for POST /api/feedback, shared by the browser and the server.
 * Types only, plus constants re-exported for convenience. No server-only imports.
 */

import { FEEDBACK_EXPECTED, FEEDBACK_RATING } from "@/lib/constants";
import type { ApiFailure, Verdict } from "@/lib/verdict";

/** Thumbs up or thumbs down. */
export type FeedbackRating = (typeof FEEDBACK_RATING)[keyof typeof FEEDBACK_RATING];

/** What the photo really showed, offered with a "down" rating. */
export type FeedbackExpected = (typeof FEEDBACK_EXPECTED)[keyof typeof FEEDBACK_EXPECTED];

/**
 * JSON body sent to POST /api/feedback with Content-Type application/json.
 * `expected` and `comment` are only used with a "down" rating and are ignored with "up".
 */
export interface FeedbackRequest {
  /** The `checkId` from the classify response. */
  checkId: string;
  rating: FeedbackRating;
  /** The verdict the person saw. */
  verdict: Verdict;
  /** The probability the person saw, from 0 to 1. */
  probability: number;
  expected?: FeedbackExpected;
  /** Free text, trimmed by the server, at most FEEDBACK_COMMENT_MAX_LENGTH characters. */
  comment?: string;
}

/** Body returned when feedback is accepted, including a repeat of feedback already accepted. */
export interface FeedbackSuccess {
  ok: true;
}

/** Body returned when feedback is refused. */
export type FeedbackFailure = ApiFailure;

/** Any body the feedback endpoint can return. */
export type FeedbackResponse = FeedbackSuccess | FeedbackFailure;

export { FEEDBACK_EXPECTED, FEEDBACK_RATING };
