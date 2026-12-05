/**
 * Guards and validation shared by the branding write routes (PUT and DELETE /api/branding,
 * POST /api/branding/logo).
 */

import {
  ACCENT_COLOR_PATTERN,
  BRAND_NAME_MAX_LENGTH,
  BRANDING_FIELDS,
  BRANDING_LOGO_PATH_PATTERN,
  ERROR_CODE,
  HTTP_STATUS,
  STORAGE_MESSAGE,
} from "@/lib/constants";
import { checkAdminToken } from "@/lib/server/admin-gate";
import type { BrandingPatch } from "@/lib/server/branding-store";
import { clientKeyFrom } from "@/lib/server/rate-limit";
import { reject, type Rejection } from "@/lib/server/responses";
import { takeRateSlot } from "@/lib/server/shared-rate-limit";
import { isSupabaseConfigured } from "@/lib/server/supabase";

/** A validated branding update. */
export interface ValidBrandingPatch {
  ok: true;
  patch: BrandingPatch;
}

/** Control characters, removed from product names. */
const CONTROL_CHARACTERS = /[\u0000-\u001F\u007F]/g;

/**
 * The rejection for storage being off or unreachable.
 *
 * @returns A 503 rejection with code storage_unavailable.
 */
export function storageUnavailable(): Rejection {
  try {
    return reject(HTTP_STATUS.serviceUnavailable, ERROR_CODE.storageUnavailable, STORAGE_MESSAGE.unavailable);
  } catch {
    return reject(HTTP_STATUS.serviceUnavailable, ERROR_CODE.unknown, STORAGE_MESSAGE.unavailable);
  }
}

/**
 * Guards every branding write runs first: storage must be configured, the client must be within
 * its write limit (memory, then database), and the admin token must match when one is set.
 * The rate limit comes before the token check so the token cannot be guessed quickly.
 *
 * @param request - Incoming request.
 * @param now - Request start time in milliseconds.
 * @returns A rejection, or null when the write may go ahead.
 */
export async function guardBrandingWrite(request: Request, now: number): Promise<Rejection | null> {
  try {
    if (!isSupabaseConfigured()) {
      return storageUnavailable();
    }
    const slot = await takeRateSlot("brandingWrite", clientKeyFrom(request.headers), now);
    if (!slot.allowed) {
      return reject(HTTP_STATUS.tooManyRequests, ERROR_CODE.rateLimited, STORAGE_MESSAGE.limited, {
        retryAfterSeconds: slot.retryAfterSeconds,
      });
    }
    return checkAdminToken(request.headers);
  } catch {
    return storageUnavailable();
  }
}

/**
 * The rejection for a branding body that is not valid.
 *
 * @param field - The field that is wrong, when one can be named.
 * @returns A 400 rejection.
 */
function invalidBranding(field?: string): Rejection {
  try {
    return reject(
      HTTP_STATUS.badRequest,
      ERROR_CODE.invalidRequest,
      STORAGE_MESSAGE.invalidBranding,
      field ? { field } : undefined,
    );
  } catch {
    return reject(HTTP_STATUS.badRequest, ERROR_CODE.invalidRequest, STORAGE_MESSAGE.invalidBranding);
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
    return !BRANDING_FIELDS.includes(field);
  } catch {
    return true;
  }
}

/**
 * Validate a product name: null or empty clears it, otherwise trimmed text of at most
 * BRAND_NAME_MAX_LENGTH characters without control characters.
 *
 * @param raw - The value sent.
 * @returns The value to store, or a rejection.
 */
function cleanProductName(raw: unknown): string | null | Rejection {
  try {
    if (raw === null) {
      return null;
    }
    if (typeof raw !== "string") {
      return invalidBranding("productName");
    }
    const cleaned = raw.replace(CONTROL_CHARACTERS, "").trim();
    if (!cleaned) {
      return null;
    }
    if (Array.from(cleaned).length > BRAND_NAME_MAX_LENGTH) {
      return reject(HTTP_STATUS.badRequest, ERROR_CODE.invalidRequest, STORAGE_MESSAGE.nameTooLong, {
        field: "productName",
        maxLength: BRAND_NAME_MAX_LENGTH,
      });
    }
    return cleaned;
  } catch {
    return invalidBranding("productName");
  }
}

/**
 * Parse and validate a PUT /api/branding body. Unknown fields are rejected and at least one
 * known field must be present. accentColor must be exactly #rrggbb and is stored in lowercase.
 * logoPath only accepts null or a path in this server's logo folder.
 *
 * @param bytes - Raw request body.
 * @returns The patch to apply, or a rejection naming the first bad field.
 */
export function parseBrandingUpdate(bytes: Uint8Array): ValidBrandingPatch | Rejection {
  try {
    let parsed: unknown;
    try {
      parsed = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    } catch {
      return invalidBranding();
    }
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      return invalidBranding();
    }
    const body = parsed as Record<string, unknown>;
    const keys = Object.keys(body);
    const unknownField = keys.find(isUnknownField);
    if (unknownField !== undefined) {
      return invalidBranding(unknownField);
    }
    if (keys.length === 0) {
      return invalidBranding();
    }
    const patch: BrandingPatch = {};
    if ("productName" in body) {
      const name = cleanProductName(body.productName);
      if (typeof name === "object" && name !== null) {
        return name;
      }
      patch.product_name = name;
    }
    if ("accentColor" in body) {
      const accent = body.accentColor;
      if (accent !== null && (typeof accent !== "string" || !ACCENT_COLOR_PATTERN.test(accent))) {
        return invalidBranding("accentColor");
      }
      patch.accent_color = accent === null ? null : accent.toLowerCase();
    }
    if ("logoPath" in body) {
      const path = body.logoPath;
      if (path !== null && (typeof path !== "string" || !BRANDING_LOGO_PATH_PATTERN.test(path))) {
        return invalidBranding("logoPath");
      }
      patch.logo_path = path;
    }
    return { ok: true, patch };
  } catch {
    return invalidBranding();
  }
}
