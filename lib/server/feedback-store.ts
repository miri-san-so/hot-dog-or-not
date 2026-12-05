/**
 * Feedback in Supabase: one row per check, replaced when the feedback changes.
 * Runs after the response. When the check row is missing (its insert failed, or the check was
 * answered while storage was off), the foreign key refuses the row; that is logged and the
 * webhook still carries the feedback.
 */

import { DB_TABLE, PG_FOREIGN_KEY_VIOLATION, STORAGE_LOG_EVENT, SUPABASE_WRITE_TIMEOUT_MS } from "@/lib/constants";
import type { FeedbackRequest } from "@/lib/feedback";
import { throwOnError, withStore } from "@/lib/server/supabase";

/** What happened to the feedback row. */
export type FeedbackSaveResult = "saved" | "no-check" | "failed" | "off";

/**
 * Upsert feedback by check id. "up" ratings clear any earlier expected value and comment.
 *
 * @param feedback - Validated feedback.
 * @returns What happened.
 */
export async function saveFeedback(feedback: FeedbackRequest): Promise<FeedbackSaveResult> {
  try {
    const result = await withStore<null>(
      "upsert_feedback",
      SUPABASE_WRITE_TIMEOUT_MS,
      /**
       * Insert or replace the row for this check.
       *
       * @param client - Supabase client.
       * @param signal - Aborts the write on timeout.
       * @returns Nothing.
       */
      async function upsert(client, signal) {
        try {
          const response = await client
            .from(DB_TABLE.feedback)
            .upsert(
              {
                check_id: feedback.checkId,
                rating: feedback.rating,
                expected: feedback.expected ?? null,
                comment: feedback.comment ?? null,
              },
              { onConflict: "check_id" },
            )
            .abortSignal(signal);
          throwOnError(response);
          return null;
        } catch (error) {
          throw error;
        }
      },
    );
    if (result.ok) {
      return "saved";
    }
    if (result.reason === "off") {
      return "off";
    }
    if (result.code === PG_FOREIGN_KEY_VIOLATION) {
      console.warn(STORAGE_LOG_EVENT.feedbackOrphan, { checkId: feedback.checkId });
      return "no-check";
    }
    return "failed";
  } catch {
    return "failed";
  }
}
