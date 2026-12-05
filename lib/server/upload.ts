/**
 * Cheap checks on the incoming classify request, and a bounded read of the uploaded photo.
 * Each check returns a Rejection or null so the route reads as a list of guards.
 */

import {
  ACCEPTED_MIME_TYPES,
  API_KEY_ENV_VAR,
  CONTENT_LENGTH_HEADER,
  CONTENT_TYPE_HEADER,
  ERROR_CODE,
  ERROR_MESSAGE,
  HTTP_STATUS,
  MAX_REQUEST_BYTES,
  MAX_UPLOAD_BYTES,
  MULTIPART_CONTENT_TYPE,
  PHOTO_FIELD,
} from "@/lib/constants";
import { readBodyWithLimit } from "@/lib/server/read-body";
import { reject, type Rejection } from "@/lib/server/responses";

/** The uploaded photo, read into memory. */
export interface Upload {
  ok: true;
  bytes: Uint8Array;
}

/**
 * Read the API key from the environment.
 *
 * @returns The trimmed key, or undefined when it is not set.
 */
export function readApiKey(): string | undefined {
  try {
    return process.env[API_KEY_ENV_VAR]?.trim() || undefined;
  } catch {
    return undefined;
  }
}

/**
 * The rejection for a photo or request over the size limit. The limit is sent as maxBytes.
 *
 * @returns A 413 rejection.
 */
export function tooLargeRejection(): Rejection {
  try {
    return reject(HTTP_STATUS.payloadTooLarge, ERROR_CODE.tooLarge, ERROR_MESSAGE.tooLarge, {
      maxBytes: MAX_UPLOAD_BYTES,
    });
  } catch {
    return reject(HTTP_STATUS.payloadTooLarge, ERROR_CODE.tooLarge, ERROR_MESSAGE.tooLarge);
  }
}

/**
 * The rejection for an upload that could not be read.
 *
 * @returns A 400 rejection.
 */
function uploadIncompleteRejection(): Rejection {
  try {
    return reject(HTTP_STATUS.badRequest, ERROR_CODE.uploadIncomplete, ERROR_MESSAGE.uploadIncomplete);
  } catch {
    return reject(HTTP_STATUS.badRequest, ERROR_CODE.unknown, ERROR_MESSAGE.unknown);
  }
}

/**
 * Check that the request is multipart form data.
 *
 * @param headers - Request headers.
 * @returns A 415 rejection, or null when the content type is right.
 */
export function checkContentType(headers: Headers): Rejection | null {
  try {
    const contentType = headers?.get(CONTENT_TYPE_HEADER)?.toLowerCase() ?? "";
    if (!contentType.startsWith(MULTIPART_CONTENT_TYPE)) {
      return reject(HTTP_STATUS.unsupportedMediaType, ERROR_CODE.invalidRequest, ERROR_MESSAGE.notMultipart);
    }
    return null;
  } catch {
    return reject(HTTP_STATUS.unsupportedMediaType, ERROR_CODE.invalidRequest, ERROR_MESSAGE.notMultipart);
  }
}

/**
 * Check a declared Content-Length before reading anything. A missing header is allowed
 * because the body read enforces the same limit as it streams.
 *
 * @param headers - Request headers.
 * @param limit - Most bytes allowed.
 * @returns True when the header is present and over the limit.
 */
export function isDeclaredLengthOver(headers: Headers, limit: number): boolean {
  try {
    const declared = headers?.get(CONTENT_LENGTH_HEADER);
    if (declared === null || declared === undefined || declared.trim() === "") {
      return false;
    }
    const length = Number(declared);
    return Number.isFinite(length) && length > limit;
  } catch {
    return false;
  }
}

/**
 * Check the declared Content-Length of a photo upload.
 *
 * @param headers - Request headers.
 * @returns A 413 rejection, or null when the declared size is acceptable or absent.
 */
export function checkDeclaredLength(headers: Headers): Rejection | null {
  try {
    return isDeclaredLengthOver(headers, MAX_REQUEST_BYTES) ? tooLargeRejection() : null;
  } catch {
    return null;
  }
}

/**
 * Count the files in a form, across every field.
 *
 * @param form - Parsed form.
 * @returns Number of file entries.
 */
function countFiles(form: FormData): number {
  try {
    let count = 0;
    for (const [, entry] of form.entries()) {
      if (typeof entry !== "string") {
        count += 1;
      }
    }
    return count;
  } catch {
    return 0;
  }
}

/**
 * Read the uploaded photo: a bounded body read, a multipart parse, then checks that there is
 * exactly one non-empty file in the photo field, with an accepted declared type and size.
 * The declared type is only a first filter; the bytes are checked separately.
 *
 * @param request - Incoming request. Its content type has already been checked.
 * @returns The photo bytes, or a rejection describing what is wrong with the upload.
 */
export async function readUpload(request: Request): Promise<Upload | Rejection> {
  try {
    const body = await readBodyWithLimit(request.body, MAX_REQUEST_BYTES);
    if (!body.ok) {
      return body.reason === "too-large" ? tooLargeRejection() : uploadIncompleteRejection();
    }

    let form: FormData;
    try {
      const contentType = request.headers?.get(CONTENT_TYPE_HEADER) ?? MULTIPART_CONTENT_TYPE;
      form = await new Response(body.bytes, {
        headers: { [CONTENT_TYPE_HEADER]: contentType },
      }).formData();
    } catch {
      return uploadIncompleteRejection();
    }

    const photos = form?.getAll(PHOTO_FIELD) ?? [];
    if (countFiles(form) > 1 || photos.length > 1) {
      return reject(HTTP_STATUS.badRequest, ERROR_CODE.tooManyPhotos, ERROR_MESSAGE.tooManyPhotos);
    }
    const photo = photos[0];
    if (!(photo instanceof File) || photo.size === 0) {
      return reject(HTTP_STATUS.badRequest, ERROR_CODE.noPhoto, ERROR_MESSAGE.noPhoto);
    }
    if (!ACCEPTED_MIME_TYPES.includes(photo.type?.toLowerCase())) {
      return reject(HTTP_STATUS.unsupportedMediaType, ERROR_CODE.wrongType, ERROR_MESSAGE.wrongType);
    }
    if (photo.size > MAX_UPLOAD_BYTES) {
      return tooLargeRejection();
    }
    return { ok: true, bytes: new Uint8Array(await photo.arrayBuffer()) };
  } catch {
    return uploadIncompleteRejection();
  }
}
