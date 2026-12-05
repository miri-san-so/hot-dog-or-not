/**
 * Check that a value is a usable probability.
 *
 * @param value - Value to check, such as the model's noul answer or a number sent by the browser.
 * @returns True for a finite number from 0 to 1.
 */
export function isProbability(value: unknown): value is number {
  try {
    return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 1;
  } catch {
    return false;
  }
}
