/**
 * Checks in Supabase: a lookup that lets instances reuse each other's answers, and the insert
 * that records each distinct check. Both fall back to doing nothing when storage is off or failing.
 */

import {
  CHECK_ID_PATTERN,
  CLIENT_ID_HEADER,
  CLIENT_ID_PATTERN,
  DB_TABLE,
  LOCALE_HEADER,
  SERVER_RESULT_CACHE_TTL_MS,
  SUPABASE_LOOKUP_TIMEOUT_MS,
  SUPABASE_WRITE_TIMEOUT_MS,
} from "@/lib/constants";
import { isLocale } from "@/lib/i18n/core";
import { isProbability } from "@/lib/server/probability";
import { throwOnError, withStore } from "@/lib/server/supabase";
import type { CheckRow } from "@/lib/server/database.types";
import type { CheckCompletedData } from "@/lib/server/webhook";
import { toVerdict } from "@/lib/verdict";

/** Optional facts about the browser that asked, stored with the check. */
export interface CheckMeta {
  clientId?: string;
  locale?: string;
}

/** Shape of a stored image fingerprint. */
const SHA256_HEX_PATTERN = /^[0-9a-f]{64}$/;

/** Columns read back when reusing a stored check. */
type StoredCheck = Pick<CheckRow, "id" | "probability" | "duration_ms" | "model" | "created_at">;

/**
 * Read the optional X-Client-Id and X-Locale headers. Invalid values are ignored rather than
 * refused, because they are only analytics and must never fail a photo check.
 *
 * @param headers - Request headers.
 * @returns The values that passed validation.
 */
export function checkMetaFrom(headers: Headers): CheckMeta {
  try {
    const meta: CheckMeta = {};
    const clientId = headers?.get(CLIENT_ID_HEADER)?.trim();
    if (clientId && CLIENT_ID_PATTERN.test(clientId)) {
      meta.clientId = clientId;
    }
    const locale = headers?.get(LOCALE_HEADER)?.trim()?.toLowerCase();
    if (isLocale(locale)) {
      meta.locale = locale;
    }
    return meta;
  } catch {
    return {};
  }
}

/**
 * Find the newest stored check for the same photo bytes within the cache time to live.
 * One query on the image_sha256 index with a tight timeout; a slow database is skipped.
 *
 * @param hash - Hex SHA-256 of the photo.
 * @returns The stored check, or null when there is none or storage is off or failing.
 */
export async function findRecentCheck(hash: string): Promise<CheckCompletedData | null> {
  try {
    if (!SHA256_HEX_PATTERN.test(hash)) {
      return null;
    }
    const since = new Date(Date.now() - SERVER_RESULT_CACHE_TTL_MS).toISOString();
    const result = await withStore<StoredCheck | null>(
      "find_check",
      SUPABASE_LOOKUP_TIMEOUT_MS,
      /**
       * Read the newest matching row.
       *
       * @param client - Supabase client.
       * @param signal - Aborts the query on timeout.
       * @returns The row, or null.
       */
      async function query(client, signal) {
        try {
          const response = await client
            .from(DB_TABLE.checks)
            .select("id, probability, duration_ms, model, created_at")
            .eq("image_sha256", hash)
            .gte("created_at", since)
            .order("created_at", { ascending: false })
            .limit(1)
            .abortSignal(signal)
            .maybeSingle();
          throwOnError(response);
          return response.data;
        } catch (error) {
          throw error;
        }
      },
      { hotPath: true },
    );
    const row = result.ok ? result.value : null;
    if (!row || !CHECK_ID_PATTERN.test(row.id) || !isProbability(row.probability)) {
      return null;
    }
    const stored: CheckCompletedData = {
      checkId: row.id,
      verdict: toVerdict(row.probability),
      probability: row.probability,
      imageSha256: hash,
      durationMs: row.duration_ms ?? 0,
      occurredAt: row.created_at,
    };
    if (row.model) {
      stored.model = row.model;
    }
    return stored;
  } catch {
    return null;
  }
}

/**
 * Record a distinct check. Meant to run after the response; failures are logged by withStore and ignored.
 *
 * @param check - The finished check.
 * @param meta - Optional client id and locale.
 */
export async function saveCheck(check: CheckCompletedData, meta: CheckMeta): Promise<void> {
  try {
    if (!SHA256_HEX_PATTERN.test(check?.imageSha256)) {
      return;
    }
    await withStore<null>(
      "insert_check",
      SUPABASE_WRITE_TIMEOUT_MS,
      /**
       * Insert the row. A row that already exists is left alone.
       *
       * @param client - Supabase client.
       * @param signal - Aborts the insert on timeout.
       * @returns Nothing.
       */
      async function insert(client, signal) {
        try {
          const response = await client
            .from(DB_TABLE.checks)
            .upsert(
              {
                id: check.checkId,
                image_sha256: check.imageSha256,
                verdict: check.verdict,
                probability: check.probability,
                duration_ms: Math.max(0, Math.round(check.durationMs)),
                model: check.model ?? null,
                client_id: meta?.clientId ?? null,
                locale: meta?.locale ?? null,
                created_at: check.occurredAt,
              },
              { onConflict: "id", ignoreDuplicates: true },
            )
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
