/**
 * Analytics from the hdon_analytics database function.
 */

import { DB_FUNCTION, SUPABASE_WRITE_TIMEOUT_MS } from "@/lib/constants";
import type { AnalyticsReport } from "@/lib/analytics";
import { throwOnError, withStore, type StoreResult } from "@/lib/server/supabase";

/**
 * Check that the function returned the shape the browser expects.
 *
 * @param value - What the function returned.
 * @returns True when the main fields are present with the right types.
 */
function looksLikeReport(value: unknown): value is AnalyticsReport {
  try {
    if (typeof value !== "object" || value === null) {
      return false;
    }
    const report = value as Partial<AnalyticsReport>;
    return (
      typeof report.days === "number" &&
      typeof report.total_checks === "number" &&
      typeof report.verdicts === "object" &&
      typeof report.feedback === "object" &&
      Array.isArray(report.daily)
    );
  } catch {
    return false;
  }
}

/**
 * Read analytics for the last `days` UTC days.
 *
 * @param days - Window length, already clamped by the route.
 * @returns The report, or why there is none. An unexpected shape counts as a failure.
 */
export async function readAnalytics(days: number): Promise<StoreResult<AnalyticsReport>> {
  try {
    const result = await withStore<unknown>(
      "read_analytics",
      SUPABASE_WRITE_TIMEOUT_MS,
      /**
       * Call the analytics function.
       *
       * @param client - Supabase client.
       * @param signal - Aborts the call on timeout.
       * @returns The jsonb result.
       */
      async function call(client, signal) {
        try {
          const response = await client.rpc(DB_FUNCTION.analytics, { p_days: days }).abortSignal(signal);
          throwOnError(response);
          return response.data;
        } catch (error) {
          throw error;
        }
      },
    );
    if (!result.ok) {
      return result;
    }
    return looksLikeReport(result.value) ? { ok: true, value: result.value } : { ok: false, reason: "failed" };
  } catch {
    return { ok: false, reason: "failed" };
  }
}
