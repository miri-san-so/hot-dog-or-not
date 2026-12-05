/**
 * Fill a message template that uses named placeholders, such as "Logos can be up to {size} KB".
 * Every user-visible message is one whole template so it can be translated as a unit;
 * components never assemble sentences from pieces.
 */

/** Values that can fill a placeholder. */
export type MessageValues = Readonly<Record<string, string | number>>;

/** A `{name}` placeholder. Names are letters, digits and underscores. */
const PLACEHOLDER_PATTERN = /\{([A-Za-z0-9_]+)\}/g;

/**
 * Replace each `{name}` placeholder in a template with its value.
 * Placeholders without a value are left as they are so a missing value is easy to spot.
 *
 * @param template - Message template with `{name}` placeholders.
 * @param values - Values keyed by placeholder name.
 * @returns The filled message, or the template unchanged if filling fails.
 */
export function formatMessage(template: string, values: MessageValues = {}): string {
  try {
    return (template ?? "").replace(PLACEHOLDER_PATTERN, (placeholder: string, name: string) => {
      try {
        const value = values?.[name];
        return value === undefined || value === null ? placeholder : String(value);
      } catch {
        return placeholder;
      }
    });
  } catch {
    return template ?? "";
  }
}
