import { codeError, isCheckError } from "@/lib/check-error";
import type { CheckError } from "@/lib/check-error";
import {
  MAX_CANVAS_AREA_PX,
  MAX_IMAGE_SIDE_PX,
  MAX_SOURCE_AREA_PX,
  MAX_SOURCE_BYTES,
  MAX_UPLOAD_BYTES,
  MIN_IMAGE_SIDE_PX,
  PADDING_FILL,
  UPLOAD_JPEG_FALLBACK_QUALITY,
  UPLOAD_JPEG_QUALITY,
  UPLOAD_MIME_TYPE,
} from "@/lib/constants";

/** Width and height of a canvas or image, in pixels. */
export interface Size {
  width: number;
  height: number;
}

/** Where a photo is drawn on the upload canvas. */
export interface Placement {
  canvas: Size;
  drawn: Size;
  offsetX: number;
  offsetY: number;
}

/** A decoded photo that can be drawn on a canvas, plus a way to free its memory. */
interface DecodedPhoto {
  source: CanvasImageSource;
  width: number;
  height: number;
  release: () => void;
}

/**
 * Work out how to fit a photo inside the size limits Jev accepts.
 * Large photos are scaled down, small ones are scaled up, and very long or
 * narrow ones are padded so that both sides land inside the allowed range.
 *
 * @param source - Size of the original photo.
 * @returns Canvas size and the position of the photo on it.
 */
export function planPlacement(source: Size): Placement {
  try {
    /**
     * Check that a side length can be used for scaling.
     *
     * @param value - Side length in pixels.
     * @returns True when the value is a positive, finite number.
     */
    const isUsable = (value: number): boolean => {
      try {
        return Number.isFinite(value) && value > 0;
      } catch {
        return false;
      }
    };
    if (!isUsable(source?.width) || !isUsable(source?.height)) {
      const fallbackSize: Size = { width: MIN_IMAGE_SIDE_PX, height: MIN_IMAGE_SIDE_PX };
      return { canvas: fallbackSize, drawn: fallbackSize, offsetX: 0, offsetY: 0 };
    }
    const longest = Math.max(source.width, source.height);
    const shortest = Math.min(source.width, source.height);
    let scale = Math.min(1, MAX_IMAGE_SIDE_PX / longest);
    if (shortest * scale < MIN_IMAGE_SIDE_PX) {
      scale = Math.min(MIN_IMAGE_SIDE_PX / shortest, MAX_IMAGE_SIDE_PX / longest);
    }
    const drawn: Size = {
      width: Math.max(1, Math.round(source.width * scale)),
      height: Math.max(1, Math.round(source.height * scale)),
    };
    const canvas: Size = {
      width: Math.max(MIN_IMAGE_SIDE_PX, drawn.width),
      height: Math.max(MIN_IMAGE_SIDE_PX, drawn.height),
    };
    return {
      canvas,
      drawn,
      offsetX: Math.round((canvas.width - drawn.width) / 2),
      offsetY: Math.round((canvas.height - drawn.height) / 2),
    };
  } catch {
    const fallback: Size = { width: MIN_IMAGE_SIDE_PX, height: MIN_IMAGE_SIDE_PX };
    return { canvas: fallback, drawn: fallback, offsetX: 0, offsetY: 0 };
  }
}

/**
 * Turn anything that was thrown into a check error.
 *
 * @param error - The thrown value.
 * @returns The same error when it already carries a client error code, otherwise a generic one.
 */
function toCheckError(error: unknown): CheckError {
  try {
    return isCheckError(error) ? error : codeError("cannotOpen");
  } catch {
    return codeError("cannotOpen");
  }
}

/**
 * Decode a photo with createImageBitmap, applying the rotation in its metadata.
 *
 * @param file - Photo chosen by the person using the app.
 * @returns The decoded photo.
 * @throws {CheckError} The browser cannot decode the file this way.
 */
async function decodeWithBitmap(file: Blob): Promise<DecodedPhoto> {
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    return {
      source: bitmap,
      width: bitmap.width,
      height: bitmap.height,
      release: () => {
        try {
          bitmap?.close?.();
        } catch {
          // Nothing left to free.
        }
      },
    };
  } catch {
    throw codeError("cannotOpen");
  }
}

/**
 * Wait until an image element has loaded or failed.
 *
 * @param image - Image element with its source already set.
 * @returns Resolves once the image is ready to draw.
 * @throws {CheckError} The image could not be loaded.
 */
async function waitForImage(image: HTMLImageElement): Promise<void> {
  try {
    if (typeof image?.decode === "function") {
      await image.decode();
      return;
    }
    await new Promise<void>((resolve, reject) => {
      try {
        /**
         * Settle the promise once the image has loaded.
         */
        image.onload = () => {
          try {
            resolve();
          } catch {
            reject(codeError("cannotOpen"));
          }
        };
        /**
         * Settle the promise when the image fails to load.
         */
        image.onerror = () => {
          try {
            reject(codeError("cannotOpen"));
          } catch {
            reject(codeError("cannotOpen"));
          }
        };
      } catch {
        reject(codeError("cannotOpen"));
      }
    });
  } catch {
    throw codeError("cannotOpen");
  }
}

/**
 * Decode a photo with an image element. Browsers apply the rotation in the
 * photo's metadata when they draw an image element.
 *
 * @param file - Photo chosen by the person using the app.
 * @returns The decoded photo.
 * @throws {CheckError} The browser cannot decode the file.
 */
async function decodeWithImageElement(file: Blob): Promise<DecodedPhoto> {
  let objectUrl: string | undefined;
  try {
    objectUrl = URL.createObjectURL(file);
    const image = new Image();
    image.decoding = "async";
    image.src = objectUrl;
    await waitForImage(image);
    return {
      source: image,
      width: image.naturalWidth,
      height: image.naturalHeight,
      release: () => {
        try {
          image.src = "";
        } catch {
          // Nothing left to free.
        }
      },
    };
  } catch {
    throw codeError("cannotOpen");
  } finally {
    if (objectUrl) {
      URL.revokeObjectURL(objectUrl);
    }
  }
}

/**
 * Decode a photo, preferring createImageBitmap and falling back to an image element.
 *
 * @param file - Photo chosen by the person using the app.
 * @returns The decoded photo.
 * @throws {CheckError} Neither decoding path can open the file.
 */
async function decodePhoto(file: Blob): Promise<DecodedPhoto> {
  try {
    if (typeof createImageBitmap === "function") {
      try {
        return await decodeWithBitmap(file);
      } catch {
        // Older Safari rejects the options object or the format. Try an image element.
      }
    }
    return await decodeWithImageElement(file);
  } catch {
    throw codeError("cannotOpen");
  }
}

/**
 * Encode a canvas as a JPEG blob.
 *
 * @param canvas - Canvas holding the prepared photo.
 * @param quality - JPEG quality between 0 and 1.
 * @returns The encoded photo.
 * @throws {CheckError} The browser could not encode the canvas.
 */
function encodeCanvas(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  try {
    return new Promise<Blob>((resolve, reject) => {
      try {
        canvas.toBlob(
          (blob) => {
            try {
              if (blob) {
                resolve(blob);
                return;
              }
              reject(codeError("cannotOpen"));
            } catch {
              reject(codeError("cannotOpen"));
            }
          },
          UPLOAD_MIME_TYPE,
          quality,
        );
      } catch {
        reject(codeError("cannotOpen"));
      }
    });
  } catch {
    return Promise.reject(codeError("cannotOpen"));
  }
}

/**
 * Prepare a photo for upload: rotate it upright, fit it inside the size limits
 * Jev accepts, and re-encode it as a JPEG. This also converts formats the API
 * does not take (such as WebP) whenever the browser can open them.
 *
 * @param file - Photo chosen by the person using the app.
 * @returns A JPEG blob that is safe to send to the classification endpoint.
 * @throws {CheckError} Carries a client error code. The file is not a photo the browser can open. Its code says why.
 */
export async function prepareImage(file: Blob): Promise<Blob> {
  let decoded: DecodedPhoto | undefined;
  let canvas: HTMLCanvasElement | undefined;
  try {
    if (!file) {
      throw codeError("cannotOpen");
    }
    if (file.size === 0) {
      throw codeError("emptyFile");
    }
    if (file.type && !file.type.startsWith("image/")) {
      throw codeError("notAnImage");
    }
    if (file.size > MAX_SOURCE_BYTES) {
      throw codeError("photoTooLarge");
    }
    decoded = await decodePhoto(file);
    if (!Number.isFinite(decoded.width) || !Number.isFinite(decoded.height) || decoded.width <= 0 || decoded.height <= 0) {
      throw codeError("cannotOpen");
    }
    if (decoded.width * decoded.height > MAX_SOURCE_AREA_PX) {
      throw codeError("photoTooLarge");
    }
    const placement = planPlacement({ width: decoded.width, height: decoded.height });
    if (placement.canvas.width * placement.canvas.height > MAX_CANVAS_AREA_PX) {
      throw codeError("photoTooLarge");
    }
    canvas = document.createElement("canvas");
    canvas.width = placement.canvas.width;
    canvas.height = placement.canvas.height;
    const context = canvas.getContext("2d");
    if (!context) {
      throw codeError("cannotOpen");
    }
    context.fillStyle = PADDING_FILL;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.imageSmoothingQuality = "high";
    context.drawImage(decoded.source, placement.offsetX, placement.offsetY, placement.drawn.width, placement.drawn.height);
    let encoded = await encodeCanvas(canvas, UPLOAD_JPEG_QUALITY);
    if (encoded.size > MAX_UPLOAD_BYTES) {
      encoded = await encodeCanvas(canvas, UPLOAD_JPEG_FALLBACK_QUALITY);
    }
    if (encoded.size > MAX_UPLOAD_BYTES) {
      throw codeError("tooLargeToSend");
    }
    return encoded;
  } catch (error) {
    throw toCheckError(error);
  } finally {
    decoded?.release?.();
    if (canvas) {
      // iOS keeps canvas memory alive until the canvas is shrunk.
      canvas.width = 0;
      canvas.height = 0;
    }
  }
}
