/**
 * Identify logo files from their bytes, and refuse SVGs that could run code or load other files.
 * The app only shows logos through <img>, where SVG scripts never run; these checks are
 * defence in depth for anyone who opens the stored file directly.
 */

import { LOGO_SVG_TYPE } from "@/lib/constants";
import { sniffImageType } from "@/lib/server/image-sniff";

/** Logo formats the shared bucket accepts. */
export type LogoType = "image/png" | "image/jpeg" | "image/webp" | typeof LOGO_SVG_TYPE;

/** "RIFF" and "WEBP" in ASCII, at offsets 0 and 8 of a WebP file. */
const RIFF_SIGNATURE: readonly number[] = [0x52, 0x49, 0x46, 0x46];
const WEBP_SIGNATURE: readonly number[] = [0x57, 0x45, 0x42, 0x50];
const WEBP_TAG_OFFSET = 8;

/** How much of an SVG is searched for its root element, in characters. */
const SVG_HEAD_CHARACTERS = 4096;

/**
 * An SVG root: optional XML declaration, comments and doctype, then `<svg`.
 * A doctype with an internal subset (`[`) does not match, which also rules out entity tricks.
 */
const SVG_ROOT_PATTERN = /^\s*(?:<\?xml[^>]*>\s*)?(?:<!--[\s\S]*?-->\s*)*(?:<!doctype[^>[]*>\s*)?(?:<!--[\s\S]*?-->\s*)*<svg[\s>]/i;

/**
 * Content that makes an SVG unsafe: scripts, event handlers, external references, embedded documents.
 * href and url() are allowed only for same-document fragments such as "#gradient"; the quote is
 * matched explicitly so an optional quote cannot be skipped to satisfy the lookahead.
 */
const SVG_UNSAFE_PATTERNS: readonly RegExp[] = [
  /<script[\s>/]/i,
  /[\s"'/]on[a-z]+\s*=/i,
  /<foreignObject[\s>/]/i,
  /<(?:iframe|embed|object|audio|video|meta|link|base)[\s>/]/i,
  /\b(?:xlink:)?href\s*=\s*(?:"\s*(?!#)|'\s*(?!#)|(?!["'#]))/i,
  /\bsrc\s*=/i,
  /url\(\s*(?:"\s*(?!#)|'\s*(?!#)|(?!["'#]))/i,
  /@import/i,
  /javascript:/i,
  /<!ENTITY/i,
  /<\?xml-stylesheet/i,
];

/**
 * Check whether the bytes at an offset match a signature.
 *
 * @param bytes - File bytes.
 * @param signature - Expected bytes.
 * @param offset - Where to look.
 * @returns True on a match.
 */
function matchesAt(bytes: Uint8Array, signature: readonly number[], offset: number): boolean {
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
 * Decode bytes as strict UTF-8 text.
 *
 * @param bytes - File bytes.
 * @returns The text, or null when the bytes are not valid UTF-8.
 */
export function decodeUtf8(bytes: Uint8Array): string | null {
  try {
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: false }).decode(bytes);
  } catch {
    return null;
  }
}

/**
 * Work out a logo's type from its bytes.
 *
 * @param bytes - File bytes.
 * @returns The type, or null when it is not a PNG, JPEG, WebP or SVG.
 */
export function sniffLogoType(bytes: Uint8Array): LogoType | null {
  try {
    const raster = sniffImageType(bytes);
    if (raster) {
      return raster;
    }
    if (matchesAt(bytes, RIFF_SIGNATURE, 0) && matchesAt(bytes, WEBP_SIGNATURE, WEBP_TAG_OFFSET)) {
      return "image/webp";
    }
    const text = decodeUtf8(bytes);
    if (text !== null && SVG_ROOT_PATTERN.test(text.slice(0, SVG_HEAD_CHARACTERS))) {
      return LOGO_SVG_TYPE;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Check an SVG for content that could run code or load other files.
 *
 * @param bytes - SVG file bytes, already identified by sniffLogoType.
 * @returns True when none of the unsafe patterns appear.
 */
export function isSafeSvg(bytes: Uint8Array): boolean {
  try {
    const text = decodeUtf8(bytes);
    if (text === null) {
      return false;
    }
    for (const pattern of SVG_UNSAFE_PATTERNS) {
      if (pattern.test(text)) {
        return false;
      }
    }
    return true;
  } catch {
    return false;
  }
}
