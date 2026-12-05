/** A class name part: strings are kept, anything falsy is dropped. */
export type ClassNamePart = string | false | null | undefined;

/**
 * Join class names, skipping empty and falsy parts.
 *
 * @example
 * joinClassNames("button", isPrimary && "button--primary", className);
 *
 * @param parts - Class names or falsy values.
 * @returns The space separated class string.
 */
export function joinClassNames(...parts: ClassNamePart[]): string {
  try {
    return parts.filter((part): part is string => typeof part === "string" && part.length > 0).join(" ");
  } catch {
    return "";
  }
}
