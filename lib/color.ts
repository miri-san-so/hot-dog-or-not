import { normalizeHex } from "@/lib/brand-color";

/** A colour as hue (0 to 360 degrees), saturation (0 to 100) and brightness (0 to 100). */
export interface Hsv {
  hue: number;
  saturation: number;
  brightness: number;
}

/** Shorthand ("#rgb" or "rgb") or full ("#rrggbb" or "rrggbb") hex as typed by a person. */
const HEX_INPUT_PATTERN = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i;

/**
 * Limit a number to a range. Not a number gives the minimum.
 *
 * @param value - The number to limit.
 * @param min - Lowest allowed value.
 * @param max - Highest allowed value.
 * @returns The value, no lower than `min` and no higher than `max`.
 */
export function clamp(value: number, min: number, max: number): number {
  try {
    if (Number.isNaN(value)) {
      return min;
    }
    return Math.min(max, Math.max(min, value));
  } catch {
    return min;
  }
}

/**
 * Turn what a person typed into a lowercase six digit hex colour. Accepts "#rgb", "rgb",
 * "#rrggbb" and "rrggbb", with spaces around it.
 *
 * @param input - The typed text.
 * @returns The colour as "#rrggbb", or `null` when the text is not a hex colour.
 */
export function parseHexInput(input: string | null | undefined): string | null {
  try {
    const match = HEX_INPUT_PATTERN.exec((input ?? "").trim());
    const digits = match?.[1]?.toLowerCase();
    if (!digits) {
      return null;
    }
    const full = digits.length === 3 ? digits.replace(/./g, (digit) => digit + digit) : digits;
    return normalizeHex(`#${full}`);
  } catch {
    return null;
  }
}

/**
 * Convert a hex colour to hue, saturation and brightness. The values are not rounded, so
 * converting back gives the same hex.
 *
 * @param hex - A six digit hex colour.
 * @returns The colour as HSV, or `null` when the hex is not valid. Greys get hue 0.
 */
export function hexToHsv(hex: string): Hsv | null {
  try {
    const color = normalizeHex(hex);
    if (!color) {
      return null;
    }
    const red = parseInt(color.slice(1, 3), 16) / 255;
    const green = parseInt(color.slice(3, 5), 16) / 255;
    const blue = parseInt(color.slice(5, 7), 16) / 255;
    const max = Math.max(red, green, blue);
    const min = Math.min(red, green, blue);
    const delta = max - min;
    let hue = 0;
    if (delta > 0) {
      if (max === red) {
        hue = ((green - blue) / delta) % 6;
      } else if (max === green) {
        hue = (blue - red) / delta + 2;
      } else {
        hue = (red - green) / delta + 4;
      }
      hue = (hue * 60 + 360) % 360;
    }
    return {
      hue,
      saturation: max === 0 ? 0 : (delta / max) * 100,
      brightness: max * 100,
    };
  } catch {
    return null;
  }
}

/**
 * Turn a channel from 0 to 1 into two lowercase hex digits.
 *
 * @param channel - Channel value from 0 to 1.
 * @returns Two hex digits, such as "f0".
 */
function channelToHex(channel: number): string {
  try {
    return Math.round(clamp(channel, 0, 1) * 255)
      .toString(16)
      .padStart(2, "0");
  } catch {
    return "00";
  }
}

/**
 * Convert hue, saturation and brightness to a lowercase six digit hex colour.
 *
 * @param hsv - The colour as HSV. Out of range values are limited.
 * @returns The colour as "#rrggbb".
 */
export function hsvToHex(hsv: Hsv): string {
  try {
    const hue = (((hsv?.hue ?? 0) % 360) + 360) % 360;
    const saturation = clamp(hsv?.saturation ?? 0, 0, 100) / 100;
    const brightness = clamp(hsv?.brightness ?? 0, 0, 100) / 100;
    const chroma = brightness * saturation;
    const sector = hue / 60;
    const second = chroma * (1 - Math.abs((sector % 2) - 1));
    const offset = brightness - chroma;
    const sectorChannels: Array<[number, number, number]> = [
      [chroma, second, 0],
      [second, chroma, 0],
      [0, chroma, second],
      [0, second, chroma],
      [second, 0, chroma],
      [chroma, 0, second],
    ];
    const [red, green, blue] = sectorChannels[Math.min(5, Math.floor(sector))];
    return `#${channelToHex(red + offset)}${channelToHex(green + offset)}${channelToHex(blue + offset)}`;
  } catch {
    return "#000000";
  }
}
