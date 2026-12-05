/**
 * Read a request body into memory with a hard size cap.
 */

/** Outcome of reading a request body. */
export type BodyRead = { ok: true; bytes: Uint8Array<ArrayBuffer> } | { ok: false; reason: "too-large" | "unreadable" };

/**
 * Swallow an error on purpose, for clean-up steps whose failure changes nothing.
 */
function ignoreError(): void {
  try {
    return;
  } catch {
    return;
  }
}

/**
 * Read a request body, stopping as soon as it passes the limit so a client that lies about
 * Content-Length, or sends none, still cannot make the server buffer an unbounded body.
 *
 * @param body - Request body stream.
 * @param limit - Most bytes to accept.
 * @returns The bytes, or why they could not be read.
 */
export async function readBodyWithLimit(body: ReadableStream<Uint8Array> | null, limit: number): Promise<BodyRead> {
  try {
    if (!body) {
      return { ok: false, reason: "unreadable" };
    }
    const reader = body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      total += value?.byteLength ?? 0;
      if (total > limit) {
        await reader.cancel().catch(ignoreError);
        return { ok: false, reason: "too-large" };
      }
      if (value) {
        chunks.push(value);
      }
    }
    const bytes = new Uint8Array(total);
    let position = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, position);
      position += chunk.byteLength;
    }
    return { ok: true, bytes };
  } catch {
    return { ok: false, reason: "unreadable" };
  }
}
