import type { DashboardRecord } from "@/lib/dashboard-data";
import {
  FEEDBACK_EXPECTED,
  FEEDBACK_RATING,
  HOT_DOG_THRESHOLD,
  MOCK_DAYS,
  MOCK_FALSE_POSITIVE_SHARE,
  MOCK_FEEDBACK_SHARE,
  MOCK_HOT_DOG_SHARE,
  MOCK_MAX_BATCH,
  MOCK_MAX_BYTES,
  MOCK_MIN_BYTES,
  MOCK_PHOTO_DIR,
  MOCK_PHOTOS,
  MOCK_RECENT_DAYS,
  MOCK_RECENT_SHARE,
  MOCK_RECORD_COUNT,
  MOCK_SEED,
  MOCK_UPLOADERS,
  MOCK_WEEK_PLAN,
  MOCK_WEEK_START_HOUR,
  NOT_HOT_DOG_THRESHOLD,
  VERDICT,
} from "@/lib/constants";
import type { Verdict } from "@/lib/verdict";

/**
 * Deterministic mock data for the dashboard. The same seed always gives the same records;
 * only the dates move with today, so charts are always full. No Math.random. Each record gets a
 * sample photo from public/mock that fits its verdict (see MOCK_PHOTOS).
 */

/** Milliseconds in a day. */
const DAY_MS = 24 * 60 * 60 * 1000;

/** Relative weight of each weekday, Sunday first: busier mid-week, quiet at weekends. */
const WEEKDAY_WEIGHT = [0.35, 0.9, 1.1, 1.2, 1.1, 0.85, 0.4] as const;

/** Number of values the old file name stem list had. It is still drawn so the seeded sequence, and with it every count, stays as it was. */
const LEGACY_STEM_COUNT = 6;

/**
 * A small seeded pseudo-random generator (mulberry32).
 *
 * @param seed - Seed value.
 * @returns A function giving numbers from 0 (inclusive) to 1 (exclusive).
 */
function createRandom(seed: number): () => number {
  let state = seed >>> 0;
  /**
   * Next number in the sequence.
   *
   * @returns A number from 0 (inclusive) to 1 (exclusive).
   */
  const next = (): number => {
    try {
      state = (state + 0x6d2b79f5) >>> 0;
      let value = state;
      value = Math.imul(value ^ (value >>> 15), value | 1);
      value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
      return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
    } catch {
      return 0.5;
    }
  };
  return next;
}

/**
 * Pick a probability that fits a realistic verdict mix: mostly clear answers, some unsure.
 *
 * @param random - Seeded generator.
 * @returns Probability and its verdict.
 */
function pickOutcome(random: () => number): { probability: number; verdict: Verdict } {
  try {
    const roll = random();
    if (roll < MOCK_HOT_DOG_SHARE) {
      const probability = HOT_DOG_THRESHOLD + random() * (1 - HOT_DOG_THRESHOLD);
      return { probability: Math.round(probability * 1000) / 1000, verdict: VERDICT.hotDog };
    }
    if (roll < 0.9) {
      const probability = random() * NOT_HOT_DOG_THRESHOLD;
      return { probability: Math.round(probability * 1000) / 1000, verdict: VERDICT.notHotDog };
    }
    const probability = NOT_HOT_DOG_THRESHOLD + random() * (HOT_DOG_THRESHOLD - NOT_HOT_DOG_THRESHOLD);
    return { probability: Math.round(probability * 1000) / 1000, verdict: VERDICT.unsure };
  } catch {
    return { probability: 0.5, verdict: VERDICT.unsure };
  }
}

/**
 * Pick a day offset (0 is today) with the weekday rhythm applied. A share of batches lands in
 * the last two weeks so the daily charts are always full.
 *
 * @param random - Seeded generator.
 * @param today - Today.
 * @returns Days before today.
 */
function pickDayOffset(random: () => number, today: Date): number {
  try {
    if (random() < MOCK_RECENT_SHARE) {
      return Math.floor(random() * MOCK_RECENT_DAYS);
    }
    for (let attempt = 0; attempt < 12; attempt += 1) {
      const offset = Math.floor(random() * MOCK_DAYS);
      const weekday = new Date(today.getTime() - offset * DAY_MS).getDay();
      if (random() < (WEEKDAY_WEIGHT[weekday] ?? 1) / 1.2) {
        return offset;
      }
    }
    return Math.floor(random() * MOCK_DAYS);
  } catch {
    return 0;
  }
}

/**
 * Fixed extra checks for each of the last seven days, from {@link MOCK_WEEK_PLAN}, so the Home
 * charts show a full week whatever the seeded records land on. Each day is one batch from one
 * uploader. No randomness: the same plan always gives the same records.
 *
 * @param today - The date the data should end on.
 * @returns The extra records.
 */
function generateWeekRecords(today: Date): DashboardRecord[] {
  try {
    const records: DashboardRecord[] = [];
    MOCK_WEEK_PLAN.forEach((plan, dayOffset) => {
      const dayStart = new Date(today.getTime() - dayOffset * DAY_MS);
      dayStart.setHours(MOCK_WEEK_START_HOUR, 0, 0, 0);
      const uploader = MOCK_UPLOADERS[dayOffset % MOCK_UPLOADERS.length] ?? "";
      const verdicts: Verdict[] = [
        ...Array.from({ length: plan?.hotDogs ?? 0 }, () => VERDICT.hotDog),
        ...Array.from({ length: plan?.notHotDogs ?? 0 }, () => VERDICT.notHotDog),
        ...Array.from({ length: plan?.unsure ?? 0 }, () => VERDICT.unsure),
      ];
      verdicts.forEach((verdict, position) => {
        const photos = MOCK_PHOTOS[verdict] ?? MOCK_PHOTOS[VERDICT.notHotDog];
        const photoName = photos[(position + dayOffset) % photos.length] ?? photos[0];
        const step = (position % 5) * 0.02;
        const probability =
          verdict === VERDICT.hotDog
            ? 0.97 - step
            : verdict === VERDICT.notHotDog
              ? 0.04 + step
              : (HOT_DOG_THRESHOLD + NOT_HOT_DOG_THRESHOLD) / 2;
        const isFalsePositive = verdict === VERDICT.hotDog && position < (plan?.falsePositives ?? 0);
        const isRatedRight = !isFalsePositive && position % 2 === 0;
        records.push({
          id: `mock-week-${dayOffset}-${position}`,
          fileName: photoName,
          verdict,
          probability: Math.round(probability * 1000) / 1000,
          checkedAt: new Date(Math.min(dayStart.getTime() + position * 9000, today.getTime())).toISOString(),
          durationMs: 320 + position * 40,
          fileSizeBytes: MOCK_MIN_BYTES + ((position + dayOffset) % 7) * Math.floor((MOCK_MAX_BYTES - MOCK_MIN_BYTES) / 8),
          uploadedBy: uploader,
          batchId: `mock-week-batch-${dayOffset}`,
          thumbnailUrl: `${MOCK_PHOTO_DIR}/${photoName}`,
          feedback: isFalsePositive
            ? { rating: FEEDBACK_RATING.down, expected: FEEDBACK_EXPECTED.other }
            : isRatedRight
              ? { rating: FEEDBACK_RATING.up }
              : undefined,
        });
      });
    });
    return records;
  } catch {
    return [];
  }
}

/**
 * Generate mock records, newest first. The seeded records are followed by a fixed set for the
 * last seven days (see {@link generateWeekRecords}). Batches of 1 to {@link MOCK_MAX_BATCH} photos share an
 * uploader, a batch id and a time within a few minutes. About {@link MOCK_FEEDBACK_SHARE} of
 * records have feedback; a thumbs down on a hot dog verdict counts as a false positive.
 *
 * @param today - The date the data should end on.
 * @returns The records.
 */
export function generateMockRecords(today: Date): DashboardRecord[] {
  try {
    const random = createRandom(MOCK_SEED);
    const records: DashboardRecord[] = [];
    let batchNumber = 0;
    while (records.length < MOCK_RECORD_COUNT) {
      batchNumber += 1;
      const batchSize = Math.min(1 + Math.floor(random() ** 2 * MOCK_MAX_BATCH), MOCK_RECORD_COUNT - records.length);
      const uploader = MOCK_UPLOADERS[Math.floor(random() * MOCK_UPLOADERS.length)] ?? "";
      const dayStart = new Date(today.getTime() - pickDayOffset(random, today) * DAY_MS);
      dayStart.setHours(8 + Math.floor(random() * 10), Math.floor(random() * 60), 0, 0);
      const startMs = Math.min(dayStart.getTime(), today.getTime() - 60 * 1000);
      for (let position = 0; position < batchSize; position += 1) {
        const outcome = pickOutcome(random);
        const index = records.length + 1;
        // Drawn and ignored: keeps the seeded sequence unchanged.
        Math.floor(random() * LEGACY_STEM_COUNT);
        const photos = MOCK_PHOTOS[outcome.verdict] ?? MOCK_PHOTOS[VERDICT.notHotDog];
        const photoName = photos[index % photos.length] ?? photos[0];
        const hasFeedback = random() < MOCK_FEEDBACK_SHARE;
        const isWrongHotDog = outcome.verdict === VERDICT.hotDog && random() < MOCK_FALSE_POSITIVE_SHARE;
        records.push({
          id: `mock-${index}`,
          fileName: photoName,
          verdict: outcome.verdict,
          probability: outcome.probability,
          checkedAt: new Date(Math.min(startMs + position * 9000, today.getTime())).toISOString(),
          durationMs: 280 + Math.floor(random() * 900),
          fileSizeBytes: Math.floor(MOCK_MIN_BYTES + random() * (MOCK_MAX_BYTES - MOCK_MIN_BYTES)),
          uploadedBy: uploader,
          batchId: `mock-batch-${batchNumber}`,
          thumbnailUrl: `${MOCK_PHOTO_DIR}/${photoName}`,
          feedback: hasFeedback
            ? isWrongHotDog
              ? { rating: FEEDBACK_RATING.down, expected: FEEDBACK_EXPECTED.other }
              : { rating: FEEDBACK_RATING.up }
            : undefined,
        });
      }
    }
    records.push(...generateWeekRecords(today));
    return records.sort((first, second) => second.checkedAt.localeCompare(first.checkedAt));
  } catch {
    return [];
  }
}
