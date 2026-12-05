import { THUMBNAIL_JPEG_QUALITY, THUMBNAIL_SIDE_PX } from "@/lib/constants";

/**
 * Make a small JPEG data URL (longest side THUMBNAIL_SIDE_PX) from a prepared upload, for the
 * gallery and history. Returns undefined when the browser cannot draw it; a thumbnail is optional.
 *
 * @param photo - The prepared JPEG upload.
 * @returns The data URL, or undefined.
 */
export async function makeThumbnail(photo: Blob): Promise<string | undefined> {
  let bitmap: ImageBitmap | undefined;
  let canvas: HTMLCanvasElement | undefined;
  try {
    if (typeof createImageBitmap !== "function" || typeof document === "undefined") {
      return undefined;
    }
    bitmap = await createImageBitmap(photo);
    const scale = Math.min(1, THUMBNAIL_SIDE_PX / Math.max(bitmap.width, bitmap.height, 1));
    canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d");
    if (!context) {
      return undefined;
    }
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const url = canvas.toDataURL("image/jpeg", THUMBNAIL_JPEG_QUALITY);
    return url.startsWith("data:image/jpeg;base64,") ? url : undefined;
  } catch {
    return undefined;
  } finally {
    try {
      bitmap?.close?.();
      if (canvas) {
        canvas.width = 0;
        canvas.height = 0;
      }
    } catch {
      // Released when the page closes.
    }
  }
}
