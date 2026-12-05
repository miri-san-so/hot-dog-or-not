/**
 * Identify JPEG and PNG files from their bytes, and read their pixel size from the header.
 * Nothing here trusts the declared MIME type or file name.
 * Size reading is best effort: when a header is unusual it returns null and the caller lets
 * the upstream API decide, so valid photos are never turned away by a parsing gap.
 */

import { ERROR_CODE, ERROR_MESSAGE, HTTP_STATUS, MAX_IMAGE_SIDE_PX, MIN_IMAGE_SIDE_PX } from "@/lib/constants";
import { reject, type Rejection } from "@/lib/server/responses";

/** Image formats the upstream API accepts. */
export type SniffedImageType = "image/jpeg" | "image/png";

/** Pixel size of an image as stored in its header. */
export interface ImageSize {
  width: number;
  height: number;
}

/** First eight bytes of every PNG file. */
const PNG_SIGNATURE: readonly number[] = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/** "IHDR" in ASCII, the chunk that must come first in a PNG and holds its size. */
const PNG_IHDR: readonly number[] = [0x49, 0x48, 0x44, 0x52];

/** Byte offsets of the PNG width and height, inside the IHDR chunk. */
const PNG_IHDR_TYPE_OFFSET = 12;
const PNG_WIDTH_OFFSET = 16;
const PNG_HEIGHT_OFFSET = 20;
const PNG_MIN_HEADER_BYTES = 24;

/** JPEG markers. */
const JPEG_MARKER_PREFIX = 0xff;
const JPEG_START_OF_IMAGE = 0xd8;
const JPEG_END_OF_IMAGE = 0xd9;
const JPEG_START_OF_SCAN = 0xda;
const JPEG_TEMPORARY = 0x01;
const JPEG_RESTART_FIRST = 0xd0;
const JPEG_RESTART_LAST = 0xd7;

/**
 * Start-of-frame markers, which carry the image size. Covers baseline, extended, progressive,
 * lossless, hierarchical and arithmetic-coded frames. 0xC4 (DHT), 0xC8 (reserved) and 0xCC (DAC)
 * share the range but are not frames.
 */
const JPEG_FRAME_MARKERS: ReadonlySet<number> = new Set([
  0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf,
]);

/** Offsets inside a start-of-frame segment, counted from its two length bytes. */
const JPEG_FRAME_HEIGHT_OFFSET = 3;
const JPEG_FRAME_WIDTH_OFFSET = 5;
const JPEG_FRAME_MIN_BYTES = 7;

/**
 * Check whether the bytes start with a given signature.
 *
 * @param bytes - File bytes.
 * @param signature - Expected leading bytes.
 * @param offset - Where the signature should start.
 * @returns True when every signature byte matches.
 */
function startsWith(bytes: Uint8Array, signature: readonly number[], offset = 0): boolean {
  try {
    if (bytes.length < offset + signature.length) {
      return false;
    }
    for (let index = 0; index < signature.length; index += 1) {
      if (bytes[offset + index] !== signature[index]) {
        return false;
      }
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Work out whether the bytes are a JPEG or a PNG.
 *
 * @param bytes - File bytes.
 * @returns The detected type, or null when the bytes are neither.
 */
export function sniffImageType(bytes: Uint8Array): SniffedImageType | null {
  try {
    if (startsWith(bytes, PNG_SIGNATURE)) {
      return "image/png";
    }
    if (startsWith(bytes, [JPEG_MARKER_PREFIX, JPEG_START_OF_IMAGE, JPEG_MARKER_PREFIX])) {
      return "image/jpeg";
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Read the size of a PNG from its IHDR chunk.
 *
 * @param bytes - PNG file bytes.
 * @returns The size, or null when the header is not where the format says it must be.
 */
export function readPngSize(bytes: Uint8Array): ImageSize | null {
  try {
    if (bytes.length < PNG_MIN_HEADER_BYTES || !startsWith(bytes, PNG_IHDR, PNG_IHDR_TYPE_OFFSET)) {
      return null;
    }
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const width = view.getUint32(PNG_WIDTH_OFFSET);
    const height = view.getUint32(PNG_HEIGHT_OFFSET);
    return width > 0 && height > 0 ? { width, height } : null;
  } catch {
    return null;
  }
}

/**
 * Check whether a JPEG marker stands alone, without a length field after it.
 *
 * @param marker - Marker byte that follows 0xFF.
 * @returns True for SOI, TEM and the restart markers.
 */
function isStandaloneJpegMarker(marker: number): boolean {
  try {
    return (
      marker === JPEG_START_OF_IMAGE ||
      marker === JPEG_TEMPORARY ||
      (marker >= JPEG_RESTART_FIRST && marker <= JPEG_RESTART_LAST)
    );
  } catch {
    return false;
  }
}

/**
 * Read the size of a JPEG by walking its segments up to the first start-of-frame marker.
 * Works for baseline and progressive files. Returns null instead of guessing when the stream
 * is unusual, for example when the scan starts before any frame header or the height is
 * deferred to a DNL marker.
 *
 * @param bytes - JPEG file bytes.
 * @returns The size, or null when it cannot be read safely.
 */
export function readJpegSize(bytes: Uint8Array): ImageSize | null {
  try {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let offset = 2;
    while (offset + 1 < bytes.length) {
      if (bytes[offset] !== JPEG_MARKER_PREFIX) {
        return null;
      }
      // Any number of 0xFF fill bytes may come before the marker byte itself.
      let markerOffset = offset + 1;
      while (markerOffset < bytes.length && bytes[markerOffset] === JPEG_MARKER_PREFIX) {
        markerOffset += 1;
      }
      if (markerOffset >= bytes.length) {
        return null;
      }
      const marker = bytes[markerOffset];
      const segmentStart = markerOffset + 1;
      if (isStandaloneJpegMarker(marker)) {
        offset = segmentStart;
        continue;
      }
      if (marker === JPEG_END_OF_IMAGE || marker === JPEG_START_OF_SCAN) {
        return null;
      }
      if (segmentStart + 2 > bytes.length) {
        return null;
      }
      const segmentLength = view.getUint16(segmentStart);
      if (segmentLength < 2) {
        return null;
      }
      if (JPEG_FRAME_MARKERS.has(marker)) {
        if (segmentStart + JPEG_FRAME_MIN_BYTES > bytes.length) {
          return null;
        }
        const height = view.getUint16(segmentStart + JPEG_FRAME_HEIGHT_OFFSET);
        const width = view.getUint16(segmentStart + JPEG_FRAME_WIDTH_OFFSET);
        return width > 0 && height > 0 ? { width, height } : null;
      }
      offset = segmentStart + segmentLength;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Read the size of a JPEG or PNG.
 *
 * @param bytes - File bytes.
 * @param type - Type found by sniffImageType.
 * @returns The size, or null when it cannot be read safely.
 */
export function readImageSize(bytes: Uint8Array, type: SniffedImageType): ImageSize | null {
  try {
    return type === "image/png" ? readPngSize(bytes) : readJpegSize(bytes);
  } catch {
    return null;
  }
}

/**
 * Check that the bytes really are a JPEG or PNG, and that each side is within the upstream limits
 * when the size can be read. Rotation from EXIF data does not matter because both sides share
 * the same limits.
 *
 * @param bytes - Uploaded file bytes.
 * @returns A rejection describing the problem, or null when the photo can be sent.
 */
export function checkImageBytes(bytes: Uint8Array): Rejection | null {
  try {
    const type = sniffImageType(bytes);
    if (!type) {
      return reject(HTTP_STATUS.unsupportedMediaType, ERROR_CODE.notAnImage, ERROR_MESSAGE.notAnImage);
    }
    const size = readImageSize(bytes, type);
    if (!size) {
      return null;
    }
    const limits = { minSidePx: MIN_IMAGE_SIDE_PX, maxSidePx: MAX_IMAGE_SIDE_PX };
    if (size.width < MIN_IMAGE_SIDE_PX || size.height < MIN_IMAGE_SIDE_PX) {
      return reject(HTTP_STATUS.unprocessableEntity, ERROR_CODE.badDimensions, ERROR_MESSAGE.tooSmallSides, limits);
    }
    if (size.width > MAX_IMAGE_SIDE_PX || size.height > MAX_IMAGE_SIDE_PX) {
      return reject(HTTP_STATUS.unprocessableEntity, ERROR_CODE.badDimensions, ERROR_MESSAGE.tooLargeSides, limits);
    }
    return null;
  } catch {
    return null;
  }
}
