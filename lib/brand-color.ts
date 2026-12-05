import { DEFAULT_BRAND } from "@/lib/brand";
import { BRAND_PROPERTY, MIN_TEXT_CONTRAST, ON_COLOR } from "@/lib/constants";

/** A strict six digit hex colour, such as "#3805f0". Shorthand and named colours are rejected. */
const HEX_COLOR_PATTERN = /^#[0-9a-f]{6}$/i;

/**
 * Validate a colour and return it as lowercase six digit hex.
 *
 * @param value - Anything that might be a hex colour.
 * @returns The normalised colour, or `null` when the value is not a strict six digit hex colour.
 */
export function normalizeHex(value: unknown): string | null {
  try {
    if (typeof value !== "string") {
      return null;
    }
    const trimmed = value.trim();
    return HEX_COLOR_PATTERN.test(trimmed) ? trimmed.toLowerCase() : null;
  } catch {
    return null;
  }
}

/**
 * Convert one sRGB channel (0 to 255) to linear light, as WCAG defines it.
 *
 * @param channel - Channel value from 0 to 255.
 * @returns The linear value from 0 to 1.
 */
function linearChannel(channel: number): number {
  try {
    const scaled = channel / 255;
    return scaled <= 0.03928 ? scaled / 12.92 : Math.pow((scaled + 0.055) / 1.055, 2.4);
  } catch {
    return 0;
  }
}

/**
 * WCAG relative luminance of a hex colour.
 *
 * @param hex - A six digit hex colour.
 * @returns Luminance from 0 (black) to 1 (white). Invalid colours count as black.
 */
export function relativeLuminance(hex: string): number {
  try {
    const color = normalizeHex(hex);
    if (!color) {
      return 0;
    }
    const red = linearChannel(parseInt(color.slice(1, 3), 16));
    const green = linearChannel(parseInt(color.slice(3, 5), 16));
    const blue = linearChannel(parseInt(color.slice(5, 7), 16));
    return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
  } catch {
    return 0;
  }
}

/**
 * WCAG contrast ratio between two hex colours.
 *
 * @param first - A six digit hex colour.
 * @param second - Another six digit hex colour.
 * @returns The ratio from 1 to 21.
 */
export function contrastRatio(first: string, second: string): number {
  try {
    const firstLuminance = relativeLuminance(first);
    const secondLuminance = relativeLuminance(second);
    const lighter = Math.max(firstLuminance, secondLuminance);
    const darker = Math.min(firstLuminance, secondLuminance);
    return (lighter + 0.05) / (darker + 0.05);
  } catch {
    return 1;
  }
}

/**
 * Pick the text colour for a brand colour: near-black or white, whichever contrasts more.
 * For a few mid-tone colours neither reaches 4.5:1 with near-black, so pure black is used instead;
 * the better of pure black and white always reaches at least 4.58:1.
 *
 * Mirrored by the boot script in lib/brand-store.ts. Keep the two in step.
 *
 * @param background - The brand colour as six digit hex.
 * @returns The text colour as six digit hex.
 */
export function pickOnColor(background: string): string {
  try {
    const onDark = contrastRatio(background, ON_COLOR.dark);
    const onLight = contrastRatio(background, ON_COLOR.light);
    const best = onDark >= onLight ? ON_COLOR.dark : ON_COLOR.light;
    if (Math.max(onDark, onLight) >= MIN_TEXT_CONTRAST) {
      return best;
    }
    return ON_COLOR.black;
  } catch {
    return ON_COLOR.black;
  }
}

/**
 * The brand colour custom properties for the deployer defaults in lib/brand.ts.
 * Rendered as an inline style on <html> so lib/brand.ts is the source of truth for colour.
 * Invalid hex values in lib/brand.ts are skipped, leaving the fallbacks in globals.css.
 *
 * @returns Custom property names mapped to colour values.
 */
export function getDefaultBrandTokens(): Record<string, string> {
  try {
    const tokens: Record<string, string> = {};
    const accent = normalizeHex(DEFAULT_BRAND?.accent);
    if (accent) {
      tokens[BRAND_PROPERTY.accent] = accent;
      tokens[BRAND_PROPERTY.onAccent] = pickOnColor(accent);
    }
    const negative = normalizeHex(DEFAULT_BRAND?.negative);
    if (negative) {
      tokens[BRAND_PROPERTY.negative] = negative;
      tokens[BRAND_PROPERTY.onNegative] = pickOnColor(negative);
    }
    return tokens;
  } catch {
    return {};
  }
}
