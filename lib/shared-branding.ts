import {
  ADMIN_TOKEN_HEADER,
  BRANDING_ENDPOINT,
  BRANDING_LOGO_ENDPOINT,
  CONTENT_TYPE_HEADER,
  JSON_CONTENT_TYPE,
  LOGO_EXTENSION,
  LOGO_FIELD,
} from "@/lib/constants";
import type {
  BrandingReadResponse,
  BrandingUpdateRequest,
  BrandingWriteResponse,
  SharedBranding,
} from "@/lib/branding-api";

/**
 * Browser client for the shared branding routes (/api/branding and /api/branding/logo).
 * Shared branding applies to everyone using this deployment when the server's source is "supabase".
 * The admin token, when the server asks for one, lives only in memory for this page.
 */

/** Outcome of a write: the new shared branding, or the server's error code. */
export type SharedWriteResult = { ok: true; branding: SharedBranding } | { ok: false; code: string };

let adminToken = "";

/**
 * Remember the admin token for this page only. Never stored.
 *
 * @param token - Token as typed.
 */
export function setAdminToken(token: string): void {
  try {
    adminToken = (token ?? "").trim();
  } catch {
    adminToken = "";
  }
}

/**
 * Headers for a write, with the admin token when one was entered.
 *
 * @param extra - Other headers.
 * @returns The headers.
 */
function writeHeaders(extra: Record<string, string> = {}): Record<string, string> {
  try {
    return adminToken ? { ...extra, [ADMIN_TOKEN_HEADER]: adminToken } : extra;
  } catch {
    return extra;
  }
}

/**
 * Turn a write response into a result.
 *
 * @param response - Fetch response.
 * @returns The new branding or the error code.
 */
async function readWrite(response: Response): Promise<SharedWriteResult> {
  try {
    const body = (await response.json()) as BrandingWriteResponse;
    if (body?.ok === true && body.branding) {
      return { ok: true, branding: body.branding };
    }
    return { ok: false, code: body?.ok === false ? (body.code ?? "unknown") : "unknown" };
  } catch {
    return { ok: false, code: "unknown" };
  }
}

/**
 * Read the shared branding.
 *
 * @returns The server's answer, or `null` when it could not be reached.
 */
export async function fetchSharedBranding(): Promise<BrandingReadResponse | null> {
  try {
    const response = await fetch(BRANDING_ENDPOINT, { cache: "no-store" });
    return (await response.json()) as BrandingReadResponse;
  } catch {
    return null;
  }
}

/**
 * Change shared fields. Leave a field out to keep it; null clears it.
 *
 * @param update - Fields to change.
 * @returns The new branding or the error code.
 */
export async function saveSharedBranding(update: BrandingUpdateRequest): Promise<SharedWriteResult> {
  try {
    const response = await fetch(BRANDING_ENDPOINT, {
      method: "PUT",
      headers: writeHeaders({ [CONTENT_TYPE_HEADER]: JSON_CONTENT_TYPE }),
      body: JSON.stringify(update),
    });
    return await readWrite(response);
  } catch {
    return { ok: false, code: "network" };
  }
}

/**
 * Clear all shared branding, back to the deployment defaults.
 *
 * @returns The new branding or the error code.
 */
export async function resetSharedBranding(): Promise<SharedWriteResult> {
  try {
    const response = await fetch(BRANDING_ENDPOINT, { method: "DELETE", headers: writeHeaders() });
    return await readWrite(response);
  } catch {
    return { ok: false, code: "network" };
  }
}

/**
 * Upload a prepared logo (a data URL from prepareLogo) as the shared logo.
 *
 * @param dataUrl - Logo data URL.
 * @returns The new branding or the error code.
 */
export async function uploadSharedLogo(dataUrl: string): Promise<SharedWriteResult> {
  try {
    const blob = await (await fetch(dataUrl)).blob();
    const form = new FormData();
    form.append(LOGO_FIELD, blob, `logo.${LOGO_EXTENSION[blob.type] ?? "png"}`);
    const response = await fetch(BRANDING_LOGO_ENDPOINT, { method: "POST", headers: writeHeaders(), body: form });
    return await readWrite(response);
  } catch {
    return { ok: false, code: "network" };
  }
}
