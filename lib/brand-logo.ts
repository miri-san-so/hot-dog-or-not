import {
  LOGO_DATA_URL_MAX_LENGTH,
  LOGO_ERROR_CODE,
  LOGO_LIMIT_VALUES,
  LOGO_MAX_SIDE_PX,
  LOGO_OUTPUT_QUALITY,
  LOGO_OUTPUT_TYPES,
  LOGO_RASTER_MAX_BYTES,
  LOGO_RASTER_TYPES,
  LOGO_SVG_EXTENSION,
  LOGO_SVG_MAX_BYTES,
  LOGO_SVG_TYPE,
} from "@/lib/constants";
import type { MessageValues } from "@/lib/format-message";

/**
 * Logo data URLs accepted from storage. Only base64 PNG, JPEG, WebP and SVG.
 * SVG logos are only ever shown through <img>, where they cannot run script or load other files.
 */
const LOGO_DATA_URL_PATTERN = /^data:image\/(?:png|jpeg|webp|svg\+xml);base64,[A-Za-z0-9+/]+={0,2}$/;

/** A quick check that SVG text contains an <svg> element. */
const SVG_ROOT_PATTERN = /<svg[\s>]/i;

/** Bytes converted per String.fromCharCode call, small enough to avoid argument limits. */
const BASE64_CHUNK_SIZE = 0x8000;

/** Code for a logo problem. The message text is looked up at display time. */
export type LogoErrorCode = (typeof LOGO_ERROR_CODE)[keyof typeof LOGO_ERROR_CODE];

/** A logo problem: a code plus any values its message template needs. */
export interface LogoError {
  code: LogoErrorCode;
  values?: MessageValues;
}

/** Outcome of preparing a logo file. */
export type LogoResult = { ok: true; dataUrl: string } | { ok: false; error: LogoError };

/**
 * Build a failed logo result.
 *
 * @param code - What went wrong.
 * @param values - Values for the message template, if it has placeholders.
 * @returns The failed result.
 */
export function logoFailure(code: LogoErrorCode, values?: MessageValues): LogoResult {
  try {
    return { ok: false, error: values ? { code, values } : { code } };
  } catch {
    return { ok: false, error: { code: LOGO_ERROR_CODE.unknown } };
  }
}

/**
 * Check that a value is a logo data URL this app would have produced.
 *
 * @param value - Anything read from storage.
 * @returns Whether the value is safe to use as a logo source.
 */
export function isValidLogoDataUrl(value: unknown): value is string {
  try {
    return typeof value === "string" && value.length <= LOGO_DATA_URL_MAX_LENGTH && LOGO_DATA_URL_PATTERN.test(value);
  } catch {
    return false;
  }
}

/**
 * Whether a file is an SVG. Some systems give SVG files no MIME type, so the extension is checked too.
 *
 * @param file - The chosen file.
 * @returns Whether the file should be handled as SVG.
 */
function isSvgFile(file: File): boolean {
  try {
    if (file?.type === LOGO_SVG_TYPE) {
      return true;
    }
    return !file?.type && (file?.name?.toLowerCase()?.endsWith(LOGO_SVG_EXTENSION) ?? false);
  } catch {
    return false;
  }
}

/**
 * Encode bytes as base64.
 *
 * @param bytes - Bytes to encode.
 * @returns The base64 text, or an empty string when encoding fails.
 */
function bytesToBase64(bytes: Uint8Array): string {
  try {
    let binary = "";
    for (let offset = 0; offset < bytes.length; offset += BASE64_CHUNK_SIZE) {
      binary += String.fromCharCode(...Array.from(bytes.subarray(offset, offset + BASE64_CHUNK_SIZE)));
    }
    return window.btoa(binary);
  } catch {
    return "";
  }
}

/**
 * Load an image and wait until it can be drawn.
 *
 * @param source - Image URL (object URL or data URL).
 * @returns The decoded image, or `null` when the browser cannot read it.
 */
async function loadImage(source: string): Promise<HTMLImageElement | null> {
  try {
    const image = new Image();
    image.decoding = "async";
    image.src = source;
    await image.decode();
    return image;
  } catch {
    return null;
  }
}

/**
 * Turn an SVG file into a base64 data URL after checking it is a readable SVG.
 *
 * @param file - The chosen SVG file.
 * @returns The data URL, or an error message.
 */
async function prepareSvg(file: File): Promise<LogoResult> {
  try {
    if (file.size > LOGO_SVG_MAX_BYTES) {
      return logoFailure(LOGO_ERROR_CODE.tooLarge, LOGO_LIMIT_VALUES);
    }
    const bytes = new Uint8Array(await file.arrayBuffer());
    const text = new TextDecoder().decode(bytes);
    if (!SVG_ROOT_PATTERN.test(text)) {
      return logoFailure(LOGO_ERROR_CODE.unreadable);
    }
    const base64 = bytesToBase64(bytes);
    if (!base64) {
      return logoFailure(LOGO_ERROR_CODE.unreadable);
    }
    const dataUrl = `data:${LOGO_SVG_TYPE};base64,${base64}`;
    if (!isValidLogoDataUrl(dataUrl)) {
      return logoFailure(LOGO_ERROR_CODE.tooDetailed);
    }
    const image = await loadImage(dataUrl);
    if (!image) {
      return logoFailure(LOGO_ERROR_CODE.unreadable);
    }
    return { ok: true, dataUrl };
  } catch {
    return logoFailure(LOGO_ERROR_CODE.unreadable);
  }
}

/**
 * Draw an image onto a canvas no larger than the logo size and encode it as a data URL.
 * Tries each output format in turn and keeps the first that fits in storage.
 *
 * @param image - A decoded image.
 * @returns The data URL, or an error message.
 */
function encodeRaster(image: HTMLImageElement): LogoResult {
  try {
    const width = image?.naturalWidth ?? 0;
    const height = image?.naturalHeight ?? 0;
    if (width <= 0 || height <= 0) {
      return logoFailure(LOGO_ERROR_CODE.unreadable);
    }
    const scale = Math.min(1, LOGO_MAX_SIDE_PX / Math.max(width, height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const context = canvas.getContext("2d");
    if (!context) {
      return logoFailure(LOGO_ERROR_CODE.unreadable);
    }
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = "high";
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    for (const outputType of LOGO_OUTPUT_TYPES) {
      const dataUrl = canvas.toDataURL(outputType, LOGO_OUTPUT_QUALITY);
      // Browsers that cannot encode a format fall back to PNG; the pattern check still accepts that.
      if (isValidLogoDataUrl(dataUrl)) {
        return { ok: true, dataUrl };
      }
    }
    return logoFailure(LOGO_ERROR_CODE.tooDetailed);
  } catch {
    return logoFailure(LOGO_ERROR_CODE.unreadable);
  }
}

/**
 * Downscale a PNG, JPEG or WebP logo so its longest side is at most the logo size.
 *
 * @param file - The chosen raster file.
 * @returns The data URL, or an error message.
 */
async function prepareRaster(file: File): Promise<LogoResult> {
  let objectUrl = "";
  try {
    if (file.size > LOGO_RASTER_MAX_BYTES) {
      return logoFailure(LOGO_ERROR_CODE.tooLarge, LOGO_LIMIT_VALUES);
    }
    objectUrl = URL.createObjectURL(file);
    const image = await loadImage(objectUrl);
    if (!image) {
      return logoFailure(LOGO_ERROR_CODE.unreadable);
    }
    return encodeRaster(image);
  } catch {
    return logoFailure(LOGO_ERROR_CODE.unreadable);
  } finally {
    if (objectUrl) {
      URL.revokeObjectURL(objectUrl);
    }
  }
}

/**
 * Check a chosen logo file and turn it into a data URL small enough for localStorage.
 * Raster logos are downscaled on a canvas; SVG logos are kept as they are.
 *
 * @param file - The file the person chose.
 * @returns The data URL, or a message saying what went wrong and what to do.
 */
export async function prepareLogo(file: File | null | undefined): Promise<LogoResult> {
  try {
    if (!file) {
      return logoFailure(LOGO_ERROR_CODE.unreadable);
    }
    if (isSvgFile(file)) {
      return await prepareSvg(file);
    }
    if (LOGO_RASTER_TYPES.includes(file?.type ?? "")) {
      return await prepareRaster(file);
    }
    return logoFailure(LOGO_ERROR_CODE.wrongType);
  } catch {
    return logoFailure(LOGO_ERROR_CODE.unreadable);
  }
}
