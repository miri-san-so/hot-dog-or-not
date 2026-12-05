import { unstable_rethrow } from "next/navigation";
import type { NextResponse } from "next/server";
import {
  BRANDING_ALLOWED_METHODS,
  BRANDING_MAX_BYTES,
  CONTENT_TYPE_HEADER,
  DATA_SOURCE,
  ERROR_CODE,
  HTTP_STATUS,
  JSON_CONTENT_TYPE,
  STORAGE_LOG_EVENT,
  STORAGE_MESSAGE,
} from "@/lib/constants";
import type { BrandingReadResponse, BrandingWriteResponse } from "@/lib/branding-api";
import { isAdminTokenRequired } from "@/lib/server/admin-gate";
import { guardBrandingWrite, parseBrandingUpdate, storageUnavailable } from "@/lib/server/branding";
import { readBranding, toSharedBranding, updateBranding } from "@/lib/server/branding-store";
import { runPerRequest } from "@/lib/server/dynamic";
import { clientKeyFrom } from "@/lib/server/rate-limit";
import { readBodyWithLimit } from "@/lib/server/read-body";
import {
  jsonResponse,
  methodNotAllowedResponse,
  optionsResponse,
  reject,
  rejectionResponse,
  unexpectedFailureResponse,
} from "@/lib/server/responses";
import { takeRateSlot } from "@/lib/server/shared-rate-limit";
import { isSupabaseConfigured } from "@/lib/server/supabase";
import { isDeclaredLengthOver } from "@/lib/server/upload";

/** Longest the function may run on Vercel, in seconds. Must stay a literal for Next to read it. */
export const maxDuration = 15;

/**
 * Log an unexpected failure in a branding route without details that could hold secrets.
 *
 * @param error - What was thrown.
 */
function logUnexpected(error: unknown): void {
  try {
    console.error(STORAGE_LOG_EVENT.brandingUnexpected, {
      error: error instanceof Error ? error?.name : typeof error,
    });
  } catch {
    return;
  }
}

/**
 * The shared branding for this deployment. `branding` is null and `source` is "none" when
 * Supabase is off. When it is configured but unreachable, the last copy this instance read is
 * served; with no copy at all the answer is 503 storage_unavailable.
 *
 * @param request - Incoming request.
 * @returns The branding and whether changes need an admin token.
 */
export async function GET(request: Request): Promise<NextResponse<BrandingReadResponse>> {
  try {
    await runPerRequest();
    const slot = await takeRateSlot("brandingRead", clientKeyFrom(request.headers), Date.now());
    if (!slot.allowed) {
      return rejectionResponse(
        reject(HTTP_STATUS.tooManyRequests, ERROR_CODE.rateLimited, STORAGE_MESSAGE.limited, {
          retryAfterSeconds: slot.retryAfterSeconds,
        }),
      );
    }
    const requiresAdminToken = isAdminTokenRequired();
    if (!isSupabaseConfigured()) {
      return jsonResponse<BrandingReadResponse>({ ok: true, source: DATA_SOURCE.none, branding: null, requiresAdminToken });
    }
    const result = await readBranding();
    if (!result.ok) {
      return rejectionResponse(storageUnavailable());
    }
    return jsonResponse<BrandingReadResponse>({
      ok: true,
      source: DATA_SOURCE.supabase,
      branding: toSharedBranding(result.value),
      requiresAdminToken,
    });
  } catch (error) {
    unstable_rethrow(error);
    logUnexpected(error);
    return unexpectedFailureResponse();
  }
}

/**
 * Change the shared branding. JSON body: { productName?, accentColor?, logoPath? }, where a
 * field left out is kept and null clears it.
 *
 * @param request - Incoming request.
 * @returns The branding after the change, or a failure.
 */
export async function PUT(request: Request): Promise<NextResponse<BrandingWriteResponse>> {
  const startedAt = Date.now();
  try {
    const guard = await guardBrandingWrite(request, startedAt);
    if (guard) {
      return rejectionResponse(guard);
    }

    const contentType = request.headers?.get(CONTENT_TYPE_HEADER)?.toLowerCase() ?? "";
    if (!contentType.startsWith(JSON_CONTENT_TYPE)) {
      return rejectionResponse(
        reject(HTTP_STATUS.unsupportedMediaType, ERROR_CODE.invalidRequest, STORAGE_MESSAGE.invalidBranding),
      );
    }

    const tooLarge = reject(HTTP_STATUS.payloadTooLarge, ERROR_CODE.tooLarge, STORAGE_MESSAGE.invalidBranding, {
      maxBytes: BRANDING_MAX_BYTES,
    });
    if (isDeclaredLengthOver(request.headers, BRANDING_MAX_BYTES)) {
      return rejectionResponse(tooLarge);
    }
    const body = await readBodyWithLimit(request.body, BRANDING_MAX_BYTES);
    if (!body.ok) {
      return rejectionResponse(
        body.reason === "too-large"
          ? tooLarge
          : reject(HTTP_STATUS.badRequest, ERROR_CODE.invalidRequest, STORAGE_MESSAGE.invalidBranding),
      );
    }

    const parsed = parseBrandingUpdate(body.bytes);
    if (!parsed.ok) {
      return rejectionResponse(parsed);
    }

    const result = await updateBranding(parsed.patch);
    if (!result.ok) {
      return rejectionResponse(storageUnavailable());
    }
    console.info(STORAGE_LOG_EVENT.brandingChanged, { fields: Object.keys(parsed.patch) });
    return jsonResponse<BrandingWriteResponse>({ ok: true, branding: toSharedBranding(result.value) });
  } catch (error) {
    logUnexpected(error);
    return unexpectedFailureResponse();
  }
}

/**
 * Reset the shared branding: every field back to null (the app defaults) and the stored logo removed.
 *
 * @param request - Incoming request.
 * @returns The reset branding, or a failure.
 */
export async function DELETE(request: Request): Promise<NextResponse<BrandingWriteResponse>> {
  try {
    const guard = await guardBrandingWrite(request, Date.now());
    if (guard) {
      return rejectionResponse(guard);
    }
    const result = await updateBranding({ product_name: null, accent_color: null, logo_path: null });
    if (!result.ok) {
      return rejectionResponse(storageUnavailable());
    }
    console.info(STORAGE_LOG_EVENT.brandingChanged, { fields: ["reset"] });
    return jsonResponse<BrandingWriteResponse>({ ok: true, branding: toSharedBranding(result.value) });
  } catch (error) {
    logUnexpected(error);
    return unexpectedFailureResponse();
  }
}

/**
 * Answer methods the route does not support with a JSON 405 and an Allow header.
 *
 * @returns A 405 response with the ApiFailure shape.
 */
async function notAllowed(): Promise<NextResponse<BrandingWriteResponse>> {
  try {
    return methodNotAllowedResponse(BRANDING_ALLOWED_METHODS);
  } catch {
    return unexpectedFailureResponse();
  }
}

/**
 * Describe the supported methods.
 *
 * @returns A 204 response with an Allow header.
 */
export async function OPTIONS(): Promise<NextResponse> {
  try {
    return optionsResponse(BRANDING_ALLOWED_METHODS);
  } catch {
    return optionsResponse(BRANDING_ALLOWED_METHODS);
  }
}

export const POST = notAllowed;
export const PATCH = notAllowed;
