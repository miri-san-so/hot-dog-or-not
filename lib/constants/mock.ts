/** Constants for the generated sample data (lib/mock-data.ts). */
import {
  VERDICT,
} from "@/lib/constants/core";

/** Seed for the mock data generator, so every visit shows the same data. */
export const MOCK_SEED = 20261205;

/** Number of generated records. */
export const MOCK_RECORD_COUNT = 180;

/** Days of history the mock data covers. */
export const MOCK_DAYS = 183;

/** Uploader names used in mock data. */
export const MOCK_UPLOADERS: readonly string[] = ["Mihir", "Ana", "Jonas", "Giulia", "Priya", "Tom"];

/** Smallest and largest mock file size, in bytes. */
export const MOCK_MIN_BYTES = 200 * 1024;

export const MOCK_MAX_BYTES = 4 * 1024 * 1024;

/**
 * Extra mock checks for each of the last seven days (index 0 is today), added on top of the
 * seeded ones so the Home charts always show a full week: how many photos got each verdict, and
 * how many of the hot dog verdicts were rated wrong (false positives).
 */
export const MOCK_WEEK_PLAN: ReadonlyArray<{ hotDogs: number; notHotDogs: number; unsure: number; falsePositives: number }> = [
  { hotDogs: 3, notHotDogs: 2, unsure: 0, falsePositives: 1 },
  { hotDogs: 4, notHotDogs: 3, unsure: 1, falsePositives: 2 },
  { hotDogs: 2, notHotDogs: 4, unsure: 0, falsePositives: 0 },
  { hotDogs: 5, notHotDogs: 2, unsure: 1, falsePositives: 3 },
  { hotDogs: 3, notHotDogs: 3, unsure: 0, falsePositives: 1 },
  { hotDogs: 2, notHotDogs: 1, unsure: 1, falsePositives: 1 },
  { hotDogs: 4, notHotDogs: 4, unsure: 0, falsePositives: 2 },
];

/** Hour of the day the extra weekly mock checks start at. */
export const MOCK_WEEK_START_HOUR = 9;

/** Folder under public/ that holds the sample photos of the mock data. */
export const MOCK_PHOTO_DIR = "/mock";

/**
 * Sample photos for the mock data, by the verdict a record already has. The photo is chosen from
 * the verdict, so the counts per day and batch do not change. The chilli illustration is the
 * borderline case.
 */
export const MOCK_PHOTOS = {
  [VERDICT.hotDog]: ["hot-dogs-plate.webp", "hot-dog-mustard.webp"],
  [VERDICT.unsure]: ["hot-dog-chilli-illustration.webp"],
  [VERDICT.notHotDog]: [
    "croissant-tray.webp",
    "bananas-green.webp",
    "radishes-dark.webp",
    "croissants-cloth.webp",
    "bananas-plant.webp",
    "radishes-light.webp",
    "bananas-white.webp",
  ],
} as const satisfies Record<(typeof VERDICT)[keyof typeof VERDICT], readonly string[]>;

/** Largest number of photos in one mock batch. */
export const MOCK_MAX_BATCH = 12;

/** Share of mock records with feedback. High enough that the false positives chart has bars on most active days. */
export const MOCK_FEEDBACK_SHARE = 0.6;

/** Share of mock records the model calls a hot dog. */
export const MOCK_HOT_DOG_SHARE = 0.46;

/** Share of rated mock hot dog verdicts that were rated wrong (false positives). */
export const MOCK_FALSE_POSITIVE_SHARE = 0.6;

/** Share of mock batches placed in the most recent days, and how many days that covers. */
export const MOCK_RECENT_SHARE = 0.45;

export const MOCK_RECENT_DAYS = 14;
