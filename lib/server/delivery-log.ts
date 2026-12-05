/**
 * Webhook delivery attempts in Supabase, one row per attempt. Does nothing when storage is off.
 */

import { DB_TABLE, SUPABASE_WRITE_TIMEOUT_MS } from "@/lib/constants";
import { throwOnError, withStore } from "@/lib/server/supabase";

/** One delivery attempt. `error` is a short error name, never a URL, secret or response body. */
export interface DeliveryAttempt {
  eventId: string;
  eventType: string;
  statusCode?: number;
  ok: boolean;
  attempt: number;
  error?: string;
}

/**
 * Record one delivery attempt. Never throws.
 *
 * @param entry - The attempt.
 */
export async function recordDeliveryAttempt(entry: DeliveryAttempt): Promise<void> {
  try {
    await withStore<null>(
      "insert_webhook_delivery",
      SUPABASE_WRITE_TIMEOUT_MS,
      /**
       * Insert the row.
       *
       * @param client - Supabase client.
       * @param signal - Aborts the insert on timeout.
       * @returns Nothing.
       */
      async function insert(client, signal) {
        try {
          const response = await client
            .from(DB_TABLE.webhookDeliveries)
            .insert({
              event_id: entry.eventId,
              event_type: entry.eventType,
              status_code: entry.statusCode ?? null,
              ok: entry.ok,
              attempt: entry.attempt,
              error: entry.error ?? null,
            })
            .abortSignal(signal);
          throwOnError(response);
          return null;
        } catch (error) {
          throw error;
        }
      },
    );
  } catch {
    return;
  }
}
