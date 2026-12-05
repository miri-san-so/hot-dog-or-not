import { FILE_NAME_DISPLAY_LENGTH } from "@/lib/constants";

/**
 * Shorten a long file name in the middle, keeping the start and the extension end.
 *
 * @param name - File name.
 * @returns The name, at most FILE_NAME_DISPLAY_LENGTH characters.
 */
export function truncateMiddle(name: string): string {
  try {
    const characters = Array.from(name ?? "");
    if (characters.length <= FILE_NAME_DISPLAY_LENGTH) {
      return name ?? "";
    }
    const keep = FILE_NAME_DISPLAY_LENGTH - 1;
    const head = Math.ceil(keep / 2);
    const tail = keep - head;
    return `${characters.slice(0, head).join("")}…${characters.slice(characters.length - tail).join("")}`;
  } catch {
    return name ?? "";
  }
}
