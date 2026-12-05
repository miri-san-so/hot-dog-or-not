import type { CheckNotice, PhotoPick } from "@/lib/check-types";
import { MAX_SOURCE_BYTES, NOTICE_NAMES_LIMIT } from "@/lib/constants";

/** Nothing usable was offered, and nothing needs to be said about it. */
const EMPTY_PICK: PhotoPick = { photos: [], notices: [] };

/** The pick returned when something unexpected goes wrong. */
const NOT_FOUND_PICK: PhotoPick = { photos: [], notices: [{ code: "noPhotoFound" }] };

/**
 * Tell whether a file says it is an image.
 *
 * @param file - File to look at.
 * @returns True for any `image/*` type.
 */
function isImageFile(file: File | null | undefined): boolean {
  try {
    return Boolean(file?.type?.startsWith("image/"));
  } catch {
    return false;
  }
}

/**
 * Find which dropped entries are folders, by position among the dropped files.
 *
 * @param transfer - Data from a drop or paste.
 * @returns Positions of folders in `transfer.files`.
 */
function folderPositions(transfer: DataTransfer): Set<number> {
  const positions = new Set<number>();
  try {
    const fileItems = Array.from(transfer?.items ?? []).filter((item) => item?.kind === "file");
    fileItems.forEach((item, position) => {
      try {
        if (item?.webkitGetAsEntry?.()?.isDirectory) {
          positions.add(position);
        }
      } catch {
        // This browser cannot tell folders apart. The file is tried and rejected later if it is not a photo.
      }
    });
    return positions;
  } catch {
    return positions;
  }
}

/** Skipped files of one kind: how many, and the first few names. */
interface SkipTally {
  count: number;
  names: string[];
}

/**
 * Count one skipped file, keeping its name while there is room.
 *
 * @param tally - Tally to update.
 * @param file - The skipped file.
 */
function tallySkip(tally: SkipTally, file: File | null | undefined): void {
  try {
    tally.count += 1;
    if (tally.names.length < NOTICE_NAMES_LIMIT) {
      tally.names.push(file?.name ?? "");
    }
  } catch {
    // The count is what matters; a missing name is fine.
  }
}

/**
 * Sort a list of files into photos and summary notices. Only cheap checks (type, size, folder)
 * run here, so a very large selection stays fast; names are kept for at most NOTICE_NAMES_LIMIT
 * files per reason. Photos are image files plus files with no type (some HEIC photos), in their
 * original order. The count is not capped here; the caller knows how many photos are already waiting.
 *
 * @param files - Files offered, in order.
 * @param folders - Positions of folders in `files`.
 * @returns The photos and one notice per kind of skipped item.
 */
function sortFiles(files: File[], folders: Set<number>): PhotoPick {
  try {
    const photos: File[] = [];
    const notPhotos: SkipTally = { count: 0, names: [] };
    const folderSkips: SkipTally = { count: 0, names: [] };
    const empty: SkipTally = { count: 0, names: [] };
    const tooLarge: SkipTally = { count: 0, names: [] };
    files.forEach((file, position) => {
      try {
        if (folders.has(position)) {
          tallySkip(folderSkips, file);
          return;
        }
        if (!isImageFile(file) && file?.type) {
          tallySkip(notPhotos, file);
          return;
        }
        if ((file?.size ?? 0) === 0) {
          tallySkip(empty, file);
          return;
        }
        if ((file?.size ?? 0) > MAX_SOURCE_BYTES) {
          tallySkip(tooLarge, file);
          return;
        }
        photos.push(file);
      } catch {
        tallySkip(notPhotos, file);
      }
    });
    const notices: CheckNotice[] = [];
    if (notPhotos.count > 0) {
      notices.push({ code: "notPhotos", values: { count: notPhotos.count }, names: notPhotos.names });
    }
    if (folderSkips.count > 0) {
      notices.push({ code: "folders", values: { count: folderSkips.count }, names: folderSkips.names });
    }
    if (empty.count > 0) {
      notices.push({ code: "emptyFiles", values: { count: empty.count }, names: empty.names });
    }
    if (tooLarge.count > 0) {
      notices.push({
        code: "tooLarge",
        values: { count: tooLarge.count, maxMb: Math.round(MAX_SOURCE_BYTES / (1024 * 1024)) },
        names: tooLarge.names,
      });
    }
    return { photos, notices };
  } catch {
    return NOT_FOUND_PICK;
  }
}

/**
 * Find the photos in a drop. Handles several files, folders, and drops with no files at all.
 *
 * @param transfer - The drop event's data.
 * @returns The photos, plus notices about anything left out.
 */
export function pickFromDrop(transfer: DataTransfer | null | undefined): PhotoPick {
  try {
    if (!transfer) {
      return NOT_FOUND_PICK;
    }
    const pick = sortFiles(Array.from(transfer.files ?? []), folderPositions(transfer));
    if (pick.photos.length === 0 && pick.notices.length === 0) {
      return NOT_FOUND_PICK;
    }
    return pick;
  } catch {
    return NOT_FOUND_PICK;
  }
}

/**
 * Find the photos in a paste. Pasting text, or nothing, is ignored so ordinary
 * pasting elsewhere on the page is not interrupted.
 *
 * @param transfer - The paste event's data.
 * @returns The photos, plus notices about anything left out.
 */
export function pickFromPaste(transfer: DataTransfer | null | undefined): PhotoPick {
  try {
    const files = Array.from(transfer?.files ?? []);
    if (!transfer || files.length === 0) {
      return EMPTY_PICK;
    }
    return sortFiles(files, folderPositions(transfer));
  } catch {
    return EMPTY_PICK;
  }
}

/**
 * Find the photos chosen in the file picker. Closing the picker without
 * choosing gives nothing.
 *
 * @param files - The input's file list.
 * @returns The photos, plus notices about anything left out.
 */
export function pickFromInput(files: FileList | null | undefined): PhotoPick {
  try {
    const list = Array.from(files ?? []);
    if (list.length === 0) {
      return EMPTY_PICK;
    }
    return sortFiles(list, new Set<number>());
  } catch {
    return NOT_FOUND_PICK;
  }
}
