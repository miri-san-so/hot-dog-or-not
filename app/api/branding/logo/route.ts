import { unstable_rethrow } from "next/navigation";
import { connection, type NextResponse } from "next/server";
import {
  BRANDING_LOGO_MAX_BYTES,
  CONTENT_TYPE_HEADER,
  ERROR_CODE,
  ERROR_MESSAGE,
  HTTP_STATUS,
  LOGO_ERROR_CODE,
  LOGO_FIELD,
  LOGO_RASTER_TYPES,
  LOGO_SVG_TYPE,
  MULTIPART_CONTENT_TYPE,
  MULTIPART_OVERHEAD_BYTES,
  STORAGE_LOG_EVENT,
  STORAGE_MESSAGE,
} from "@/lib/constants";
import type { BrandingWriteResponse } from "@/lib/branding-api";
import { guardBrandingWrite, storageUnavailable } from "@/lib/server/branding";
import { toSharedBranding, updateBranding, uploadLogo } from "@/lib/server/branding-store";
import { isSafeSvg, sniffLogoType } from "@/lib/server/logo-sniff";
import { readBodyWithLimit } from "@/lib/server/read-body";
import {
  jsonResponse,
  methodNotAllowedResponse,
  optionsResponse,
  reject,
  rejectionResponse,
  unexpectedFailureResponse,
  type Rejection,
} from "@/lib/server/responses";
import { isDeclaredLengthOver } from "@/lib/server/upload";

/** Longest the function may run on Vercel, in seconds. Must stay a literal for Next to read it. */
export const maxDuration = 15;

/** Largest request body read, allowing for multipart boundaries. */
const MAX_LOGO_REQUEST_BYTES = BRANDING_LOGO_MAX_BYTES + MULTIPART_OVERHEAD_BYTES;

/**
 * The rejection for a logo over the size limit.
 *
 * @returns A 413 rejection with maxBytes.
 */
function logoTooLarge(): Rejection {
  try {
    return reject(HTTP_STATUS.payloadTooLarge, LOGO_ERROR_CODE.tooLarge, STORAGE_MESSAGE.logoTooLarge, {
      maxBytes: BRANDING_LOGO_MAX_BYTES,
    });
  } catch {
    return reject(HTTP_STATUS.payloadTooLarge, LOGO_ERROR_CODE.tooLarge, STORAGE_MESSAGE.logoTooLarge);
  }
}

/**
 * The rejection for an upload that is not one readable logo file.
 *
 * @returns A 400 rejection.
 */
function logoUnreadable(): Rejection {
  try {
    return reject(HTTP_STATUS.badRequest, LOGO_ERROR_CODE.unreadable, ERROR_MESSAGE.logoUnreadable);
  } catch {
    return reject(HTTP_STATUS.badRequest, ERROR_CODE.unknown, ERROR_MESSAGE.logoUnreadable);
  }
}

/**
 * Read exactly one logo file from a multipart request.
 *
 * @param request - Incoming request.
 * @returns The file, or a rejection.
 */
async function readLogoFile(request: Request): Promise<File | Rejection> {
  try {
    const body = await readBodyWithLimit(request.body, MAX_LOGO_REQUEST_BYTES);
    if (!body.ok) {
      return body.reason === "too-large" ? logoTooLarge() : logoUnreadable();
    }
    let form: FormData;
    try {
      form = await new Response(body.bytes, {
        headers: { [CONTENT_TYPE_HEADER]: request.headers?.get(CONTENT_TYPE_HEADER) ?? MULTIPART_CONTENT_TYPE },
      }).formData();
    } catch {
      return logoUnreadable();
    }
    const files = Array.from(form.values()).filter(isFileEntry);
    const logos = form.getAll(LOGO_FIELD);
    if (files.length !== 1 || logos.length !== 1 || !(logos[0] instanceof File)) {
      return reject(HTTP_STATUS.badRequest, ERROR_CODE.invalidRequest, ERROR_MESSAGE.logoUnknown);
    }
    return logos[0];
  } catch {
    return logoUnreadable();
  }
}

/**
 * Check whether a form entry is a file.
 *
 * @param entry - Form entry value.
 * @returns True for a File.
 */
function isFileEntry(entry: FormDataEntryValue): boolean {
  try {
    return typeof entry !== "string";
  } catch {
    return false;
  }
}

/**
 * Upload one logo for the shared branding: multipart form data with the file in the `logo`
 * field. PNG, JPEG, WebP or SVG up to 512 KB, identified from the bytes. SVGs with scripts,
 * event handlers or references to other files are refused. The file is stored under the
 * SHA-256 of its bytes and becomes the shared logo.
 *
 * @param request - Incoming request.
 * @returns The branding after the change, or a failure.
 */
export async function POST(request: Request): Promise<NextResponse<BrandingWriteResponse>> {
  const startedAt = Date.now();
  try {
    const guard = await guardBrandingWrite(request, startedAt);
    if (guard) {
      return rejectionResponse(guard);
    }

    const contentType = request.headers?.get(CONTENT_TYPE_HEADER)?.toLowerCase() ?? "";
    if (!contentType.startsWith(MULTIPART_CONTENT_TYPE)) {
      return rejectionResponse(
        reject(HTTP_STATUS.unsupportedMediaType, ERROR_CODE.invalidRequest, ERROR_MESSAGE.logoUnknown),
      );
    }
    if (isDeclaredLengthOver(request.headers, MAX_LOGO_REQUEST_BYTES)) {
      return rejectionResponse(logoTooLarge());
    }

    const file = await readLogoFile(request);
    if (!(file instanceof File)) {
      return rejectionResponse(file);
    }
    if (file.size === 0) {
      return rejectionResponse(logoUnreadable());
    }
    if (file.size > BRANDING_LOGO_MAX_BYTES) {
      return rejectionResponse(logoTooLarge());
    }
    const declared = file.type?.toLowerCase() ?? "";
    if (declared && !LOGO_RASTER_TYPES.includes(declared) && declared !== LOGO_SVG_TYPE) {
      return rejectionResponse(
        reject(HTTP_STATUS.unsupportedMediaType, LOGO_ERROR_CODE.wrongType, ERROR_MESSAGE.logoWrongType),
      );
    }

    const bytes = new Uint8Array(await file.arrayBuffer());
    const type = sniffLogoType(bytes);
    if (!type) {
      return rejectionResponse(
        reject(HTTP_STATUS.unsupportedMediaType, LOGO_ERROR_CODE.wrongType, ERROR_MESSAGE.logoWrongType),
      );
    }
    if (type === LOGO_SVG_TYPE && !isSafeSvg(bytes)) {
      return rejectionResponse(
        reject(HTTP_STATUS.unprocessableEntity, ERROR_CODE.logoUnsafe, STORAGE_MESSAGE.logoUnsafe),
      );
    }

    const stored = await uploadLogo(bytes, type);
    if (!stored.ok) {
      return rejectionResponse(storageUnavailable());
    }
    const result = await updateBranding({ logo_path: stored.value });
    if (!result.ok) {
      return rejectionResponse(storageUnavailable());
    }
    console.info(STORAGE_LOG_EVENT.brandingChanged, { fields: ["logo_path"], type, bytes: bytes.byteLength });
    return jsonResponse<BrandingWriteResponse>({ ok: true, branding: toSharedBranding(result.value) });
  } catch (error) {
    console.error(STORAGE_LOG_EVENT.brandingUnexpected, {
      error: error instanceof Error ? error?.name : typeof error,
    });
    return unexpectedFailureResponse();
  }
}

/**
 * Answer methods other than POST with a JSON 405 and an Allow header.
 * Calls connection() first so Cache Components never prerenders the GET export.
 *
 * @returns A 405 response with the ApiFailure shape.
 */
async function notAllowed(): Promise<NextResponse<BrandingWriteResponse>> {
  try {
    await connection();
    return methodNotAllowedResponse();
  } catch (error) {
    unstable_rethrow(error);
    return methodNotAllowedResponse();
  }
}

/**
 * Describe the supported methods.
 *
 * @returns A 204 response with an Allow header.
 */
export async function OPTIONS(): Promise<NextResponse> {
  try {
    return optionsResponse();
  } catch {
    return optionsResponse();
  }
}

export const GET = notAllowed;
export const PUT = notAllowed;
export const PATCH = notAllowed;
export const DELETE = notAllowed;
