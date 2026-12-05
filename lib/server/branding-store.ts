/**
 * The shared branding row and logo files in Supabase.
 *
 * Reads are cached in memory for BRANDING_CACHE_TTL_MS because GET /api/branding runs on every
 * page load. When a read fails, the last row this instance saw is served instead, however old.
 * Logos are stored under the SHA-256 of their bytes, so uploading the same file twice writes
 * the same object and the URL changes whenever the content does.
 */

import { createHash } from "node:crypto";
import {
  BRANDING_BUCKET,
  BRANDING_CACHE_TTL_MS,
  BRANDING_LOGO_FOLDER,
  BRANDING_LOGO_PATH_PATTERN,
  BRANDING_ROW_ID,
  DB_TABLE,
  LOGO_CACHE_CONTROL,
  LOGO_EXTENSION,
  LOGO_VERSION_PARAM,
  SERVER_HASH_ALGORITHM,
  SUPABASE_WRITE_TIMEOUT_MS,
} from "@/lib/constants";
import type { SharedBranding } from "@/lib/branding-api";
import type { BrandingRow } from "@/lib/server/database.types";
import type { LogoType } from "@/lib/server/logo-sniff";
import { getSupabase, StoreError, throwOnError, withStore, type StoreResult } from "@/lib/server/supabase";

/** Fields a write may change. Null clears a field. */
export type BrandingPatch = Partial<Pick<BrandingRow, "product_name" | "accent_color" | "logo_path">>;

/** The last row read or written by this instance, and when. */
let cachedRow: { row: BrandingRow | null; at: number } | undefined;

/**
 * Build the public URL of a stored logo, with a version that changes when branding changes.
 *
 * @param path - Object path inside the bucket.
 * @param updatedAt - The row's updated_at.
 * @returns The URL, or null when it cannot be built.
 */
function logoUrlFor(path: string, updatedAt: string): string | null {
  try {
    const client = getSupabase();
    const publicUrl = client?.storage.from(BRANDING_BUCKET).getPublicUrl(path)?.data?.publicUrl;
    if (!publicUrl) {
      return null;
    }
    const url = new URL(publicUrl);
    const version = Date.parse(updatedAt);
    url.searchParams.set(LOGO_VERSION_PARAM, Number.isFinite(version) ? String(version) : updatedAt);
    return url.toString();
  } catch {
    return null;
  }
}

/**
 * Turn a database row into the shape the browser receives.
 *
 * @param row - The branding row, or null when there is none.
 * @returns The shared branding with nulls for unset fields.
 */
export function toSharedBranding(row: BrandingRow | null): SharedBranding {
  try {
    return {
      productName: row?.product_name ?? null,
      accentColor: row?.accent_color ?? null,
      logoUrl: row?.logo_path ? logoUrlFor(row.logo_path, row.updated_at) : null,
    };
  } catch {
    return { productName: null, accentColor: null, logoUrl: null };
  }
}

/**
 * Read the branding row straight from the database.
 *
 * @returns The row (null when it does not exist), or why it could not be read.
 */
async function fetchBrandingRow(): Promise<StoreResult<BrandingRow | null>> {
  try {
    return await withStore<BrandingRow | null>(
      "read_branding",
      SUPABASE_WRITE_TIMEOUT_MS,
      /**
       * Read the single row.
       *
       * @param client - Supabase client.
       * @param signal - Aborts the query on timeout.
       * @returns The row, or null.
       */
      async function query(client, signal) {
        try {
          const response = await client
            .from(DB_TABLE.branding)
            .select("id, product_name, accent_color, logo_path, updated_at")
            .eq("id", BRANDING_ROW_ID)
            .abortSignal(signal)
            .maybeSingle();
          throwOnError(response);
          return response.data;
        } catch (error) {
          throw error;
        }
      },
    );
  } catch {
    return { ok: false, reason: "failed" };
  }
}

/**
 * Read the branding row, from the in-memory copy when it is fresh enough. When the database
 * fails, the last row this instance saw is returned, however old.
 *
 * @returns The row (null when there is none), or why it could not be read.
 */
export async function readBranding(): Promise<StoreResult<BrandingRow | null>> {
  try {
    const now = Date.now();
    if (cachedRow && now - cachedRow.at < BRANDING_CACHE_TTL_MS) {
      return { ok: true, value: cachedRow.row };
    }
    const result = await fetchBrandingRow();
    if (result.ok) {
      cachedRow = { row: result.value, at: now };
      return result;
    }
    if (result.reason === "failed" && cachedRow) {
      return { ok: true, value: cachedRow.row };
    }
    return result;
  } catch {
    return { ok: false, reason: "failed" };
  }
}

/**
 * Delete a logo this server stored. Only paths in the server's own logo folder are touched. Best effort.
 *
 * @param path - Object path inside the bucket.
 */
async function removeLogoObject(path: string | null | undefined): Promise<void> {
  try {
    if (!path || !BRANDING_LOGO_PATH_PATTERN.test(path)) {
      return;
    }
    await withStore<null>(
      "remove_logo",
      SUPABASE_WRITE_TIMEOUT_MS,
      /**
       * Remove the object.
       *
       * @param client - Supabase client.
       * @returns Nothing.
       */
      async function remove(client) {
        try {
          const response = await client.storage.from(BRANDING_BUCKET).remove([path]);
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

/**
 * Change the branding row, creating it if the seed row is missing, and remove a logo that is no
 * longer used.
 *
 * @param patch - Fields to change. Fields left out keep their value.
 * @returns The updated row, or why it could not be written.
 */
export async function updateBranding(patch: BrandingPatch): Promise<StoreResult<BrandingRow>> {
  try {
    const before = await fetchBrandingRow();
    const result = await withStore<BrandingRow>(
      "write_branding",
      SUPABASE_WRITE_TIMEOUT_MS,
      /**
       * Upsert the single row and read it back.
       *
       * @param client - Supabase client.
       * @param signal - Aborts the write on timeout.
       * @returns The row after the change.
       */
      async function write(client, signal) {
        try {
          const response = await client
            .from(DB_TABLE.branding)
            .upsert({ id: BRANDING_ROW_ID, ...patch }, { onConflict: "id" })
            .select("id, product_name, accent_color, logo_path, updated_at")
            .abortSignal(signal)
            .single();
          throwOnError(response);
          if (!response.data) {
            throw new StoreError(undefined, "EmptyResult");
          }
          return response.data;
        } catch (error) {
          throw error;
        }
      },
    );
    if (result.ok) {
      cachedRow = { row: result.value, at: Date.now() };
      const oldPath = before.ok ? before.value?.logo_path : null;
      if ("logo_path" in patch && oldPath && oldPath !== result.value.logo_path) {
        await removeLogoObject(oldPath);
      }
    }
    return result;
  } catch {
    return { ok: false, reason: "failed" };
  }
}

/**
 * Upload a logo under the SHA-256 of its bytes. Uploading the same bytes again overwrites the
 * same object with identical content.
 *
 * @param bytes - Validated logo bytes.
 * @param type - Type found by sniffLogoType.
 * @returns The object path, or why it could not be stored.
 */
export async function uploadLogo(bytes: Uint8Array, type: LogoType): Promise<StoreResult<string>> {
  try {
    const digest = createHash(SERVER_HASH_ALGORITHM).update(bytes).digest("hex");
    const path = `${BRANDING_LOGO_FOLDER}/${digest}.${LOGO_EXTENSION[type]}`;
    return await withStore<string>(
      "upload_logo",
      SUPABASE_WRITE_TIMEOUT_MS,
      /**
       * Upload the file.
       *
       * @param client - Supabase client.
       * @returns The object path.
       */
      async function upload(client) {
        try {
          const response = await client.storage.from(BRANDING_BUCKET).upload(path, bytes, {
            contentType: type,
            cacheControl: LOGO_CACHE_CONTROL,
            upsert: true,
          });
          throwOnError(response);
          return path;
        } catch (error) {
          throw error;
        }
      },
    );
  } catch {
    return { ok: false, reason: "failed" };
  }
}
