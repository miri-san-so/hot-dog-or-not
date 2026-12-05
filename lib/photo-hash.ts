import { PHOTO_HASH_ALGORITHM } from "@/lib/constants";

/** FNV-1a 32 bit offset bases for the two passes of the fallback fingerprint. */
const FNV_OFFSET_BASES = [0x811c9dc5, 0x050c5d1f] as const;

/** FNV-1a 32 bit prime. */
const FNV_PRIME = 0x01000193;

/**
 * Turn bytes into lowercase hexadecimal text.
 *
 * @param bytes - Bytes to encode.
 * @returns Hexadecimal text, two characters per byte.
 */
function toHex(bytes: Uint8Array): string {
  try {
    return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  } catch {
    return "";
  }
}

/**
 * Fingerprint bytes with two FNV-1a passes, for browsers without Web Crypto
 * (pages served over plain HTTP on a local network, for example). It is not
 * cryptographic, but with the byte length included a collision between two
 * photos in a short session is vanishingly unlikely.
 *
 * @param bytes - Bytes to fingerprint.
 * @returns A fingerprint such as `fnv:123456:0a1b2c3d4e5f6071`.
 */
function fallbackFingerprint(bytes: Uint8Array): string {
  try {
    const parts = FNV_OFFSET_BASES.map((offsetBasis) => {
      let hash = offsetBasis;
      for (let index = 0; index < bytes.length; index += 1) {
        hash ^= bytes[index] ?? 0;
        hash = Math.imul(hash, FNV_PRIME) >>> 0;
      }
      return hash.toString(16).padStart(8, "0");
    });
    return `fnv:${bytes.length}:${parts.join("")}`;
  } catch {
    return `fnv:${bytes?.length ?? 0}`;
  }
}

/**
 * Fingerprint a prepared photo so the same photo is recognised when it is checked again.
 * Uses SHA-256 from Web Crypto when the browser offers it, and a fast fallback otherwise.
 *
 * @param photo - The prepared upload.
 * @returns A fingerprint, or null when the photo could not be read.
 */
export async function fingerprintPhoto(photo: Blob): Promise<string | null> {
  let bytes: Uint8Array;
  try {
    bytes = new Uint8Array(await photo.arrayBuffer());
  } catch {
    return null;
  }
  try {
    const subtle = globalThis.crypto?.subtle;
    if (!subtle?.digest) {
      return fallbackFingerprint(bytes);
    }
    const digest = await subtle.digest(PHOTO_HASH_ALGORITHM, bytes as Uint8Array<ArrayBuffer>);
    return `sha256:${toHex(new Uint8Array(digest))}`;
  } catch {
    return fallbackFingerprint(bytes);
  }
}
