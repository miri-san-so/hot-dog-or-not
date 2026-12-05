"use client";

import { useMemo, useSyncExternalStore } from "react";
import {
  DASHBOARD_MOCK_PARAM,
  DASHBOARD_MOCK_STORAGE_KEY,
  EXPORT_FILE_PREFIX,
  FEEDBACK_EXPECTED,
  FEEDBACK_RATING,
  VERDICT,
} from "@/lib/constants";
import type { FeedbackExpected } from "@/lib/feedback";
import { formatDateTime } from "@/lib/i18n/core";
import { generateMockRecords } from "@/lib/mock-data";
import { getRecords, getServerRecords, subscribeToRecords, type CheckRecord } from "@/lib/records-store";
import type { Verdict } from "@/lib/verdict";

/**
 * Data layer for the dashboard pages (Home, Reports, Gallery).
 *
 * Real data comes from the records store (finished checks kept in this browser). With
 * `?mockData=true` in the URL, the pages show only generated data from lib/mock-data.ts and
 * never write to the real store. The flag is remembered in sessionStorage for the tab, so it
 * survives navigation; `?mockData=false` clears it.
 */

/** One finished check as the dashboard shows it. */
export interface DashboardRecord {
  id: string;
  fileName: string;
  verdict: Verdict;
  probability: number;
  /** ISO 8601 timestamp. */
  checkedAt: string;
  durationMs?: number;
  fileSizeBytes?: number;
  /** Signed-in user name or a mock name. Empty means the person using this browser ("dashboard.you"). */
  uploadedBy: string;
  /** Photos added together share one. */
  batchId: string;
  /** Small data URL or /public path. Absent means show a placeholder tile. */
  thumbnailUrl?: string;
  feedback?: { rating: "up" | "down"; expected?: string };
}

/** Checks on one day. */
export interface DailyCount {
  /** YYYY-MM-DD in local time. */
  date: string;
  /** Locale-formatted label, such as "5 Dec". */
  label: string;
  count: number;
}

/** Checks on one day, split by verdict. */
export interface DailyVerdictCount {
  /** YYYY-MM-DD in local time. */
  date: string;
  /** Locale-formatted label, such as "5 Dec". */
  label: string;
  hotDogs: number;
  notHotDogs: number;
  unsure: number;
  /** hotDogs + notHotDogs + unsure. */
  total: number;
}

/** One batch of photos added together. */
export interface BatchRow {
  batchId: string;
  uploadedBy: string;
  totalImages: number;
  totalBytes: number;
  hotDogs: number;
  notHotDogs: number;
  unsure: number;
  /** Newest check in the batch, ISO 8601. */
  checkedAt: string;
}

/** Totals for one calendar month. */
export interface MonthlyReport {
  /** YYYY-MM. */
  month: string;
  total: number;
  hotDogs: number;
  notHotDogs: number;
  unsure: number;
  /** Thumbs down on a "hot-dog" verdict. */
  falsePositives: number;
  /** Share of rated checks rated thumbs up, from 0 to 1, or null when none were rated. */
  agreementRate: number | null;
}

/** Milliseconds in a day. */
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Local calendar date of a moment as YYYY-MM-DD.
 *
 * @param value - Date or ISO string.
 * @returns The date key, or an empty string when the value is not a date.
 */
export function dateKey(value: Date | string): string {
  try {
    const date = typeof value === "string" ? new Date(value) : value;
    if (Number.isNaN(date.getTime())) {
      return "";
    }
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${date.getFullYear()}-${month}-${day}`;
  } catch {
    return "";
  }
}

/**
 * Local calendar month of a moment as YYYY-MM.
 *
 * @param value - ISO string.
 * @returns The month key, or an empty string when the value is not a date.
 */
function monthKey(value: string): string {
  try {
    return dateKey(value).slice(0, 7);
  } catch {
    return "";
  }
}

/**
 * Read the mock flag from the URL, remembering it for the tab.
 *
 * @returns True when mock data is on.
 */
export function isMockMode(): boolean {
  try {
    if (typeof window === "undefined") {
      return false;
    }
    // The name and value are matched without regard to case, so ?mockdata=true and ?MockData=TRUE work too.
    const wantedName = DASHBOARD_MOCK_PARAM.toLowerCase();
    const entry = Array.from(new URLSearchParams(window.location?.search ?? "").entries()).find(
      ([name]) => name?.toLowerCase() === wantedName,
    );
    const value = entry?.[1]?.toLowerCase() ?? null;
    if (value === "true") {
      window.sessionStorage?.setItem(DASHBOARD_MOCK_STORAGE_KEY, "true");
      return true;
    }
    if (value === "false") {
      window.sessionStorage?.removeItem(DASHBOARD_MOCK_STORAGE_KEY);
      return false;
    }
    return window.sessionStorage?.getItem(DASHBOARD_MOCK_STORAGE_KEY) === "true";
  } catch {
    return false;
  }
}

/**
 * Keep `?mockData=true` on an internal link while mock mode is on.
 *
 * @param href - Internal path, such as "/gallery".
 * @returns The path, with the mock parameter added when mock mode is on.
 */
export function withMockParam(href: string): string {
  try {
    if (!isMockMode() || !href?.startsWith("/")) {
      return href;
    }
    const [path, hash = ""] = href.split("#");
    const separator = path.includes("?") ? "&" : "?";
    return `${path}${separator}${DASHBOARD_MOCK_PARAM}=true${hash ? `#${hash}` : ""}`;
  } catch {
    return href;
  }
}

/**
 * Subscribe to URL changes from the back and forward buttons.
 *
 * @param onChange - Called when the URL may have changed.
 * @returns A function that removes the listener.
 */
function subscribeToLocation(onChange: () => void): () => void {
  try {
    window.addEventListener("popstate", onChange);
    return () => {
      try {
        window.removeEventListener("popstate", onChange);
      } catch {
        // Nothing left to remove.
      }
    };
  } catch {
    return () => undefined;
  }
}

/**
 * Subscription that never fires, for values that only differ between server and browser.
 *
 * @returns A function that does nothing.
 */
function subscribeNever(): () => void {
  try {
    return () => undefined;
  } catch {
    return () => undefined;
  }
}

/**
 * Value on the server, where mock mode and hydration are unknown.
 *
 * @returns Always false.
 */
function serverFalse(): boolean {
  try {
    return false;
  } catch {
    return false;
  }
}

/**
 * Value in the browser once hydrated.
 *
 * @returns Always true.
 */
function browserTrue(): boolean {
  try {
    return true;
  } catch {
    return true;
  }
}

/**
 * Turn a stored record into a dashboard record.
 *
 * @param record - Record from the records store.
 * @returns The dashboard record.
 */
function fromCheckRecord(record: CheckRecord): DashboardRecord {
  try {
    return {
      id: record.id,
      fileName: record.fileName ?? "",
      verdict: record.verdict,
      probability: record.probability,
      checkedAt: record.checkedAt,
      durationMs: record.durationMs,
      fileSizeBytes: record.fileSizeBytes,
      uploadedBy: record.uploadedBy ?? "",
      batchId: record.batchId ?? record.id,
      thumbnailUrl: record.thumbnailUrl,
      feedback: record.feedback ? { rating: record.feedback.rating, expected: record.feedback.expected } : undefined,
    };
  } catch {
    return {
      id: record?.id ?? "",
      fileName: "",
      verdict: VERDICT.unsure,
      probability: 0.5,
      checkedAt: record?.checkedAt ?? "",
      uploadedBy: "",
      batchId: record?.id ?? "",
    };
  }
}

/**
 * Records for the dashboard: real ones from this browser, or only generated ones in mock mode.
 * `isReady` is false during server rendering and the first hydration pass, so pages can show a
 * neutral state instead of a flash of "no data". Until then the result is empty and nothing reads
 * the clock (Cache Components refuses a prerender that does).
 *
 * @returns Records (newest first), whether they are mock data, and whether the browser has loaded them.
 */
export function useDashboardRecords(): { records: DashboardRecord[]; isMock: boolean; isReady: boolean } {
  const isReady = useSyncExternalStore(subscribeNever, browserTrue, serverFalse);
  const isMock = useSyncExternalStore(subscribeToLocation, isMockMode, serverFalse);
  const stored = useSyncExternalStore(subscribeToRecords, getRecords, getServerRecords);
  const records = useMemo(() => {
    try {
      if (!isReady) {
        return [];
      }
      if (isMock) {
        return generateMockRecords(new Date());
      }
      return stored.map(fromCheckRecord);
    } catch {
      return [];
    }
  }, [isReady, isMock, stored]);
  return { records, isMock, isReady };
}

/**
 * The last `days` days ending on `today`, oldest first, as date keys with their locale labels.
 * Shared by every daily chart so their dates and labels always match.
 *
 * @param days - Number of days, ending today.
 * @param today - Last day of the range. Reads the clock when absent, so call only after `isReady`.
 * @returns One date key and label per day.
 */
function dayRange(days: number, today?: Date): { date: string; label: string }[] {
  try {
    const end = today ?? new Date();
    const result: { date: string; label: string }[] = [];
    for (let offset = Math.max(1, days) - 1; offset >= 0; offset -= 1) {
      const day = new Date(end.getTime() - offset * DAY_MS);
      result.push({ date: dateKey(day), label: formatDateTime(day, { day: "numeric", month: "short" }) });
    }
    return result;
  } catch {
    return [];
  }
}

/**
 * One entry per day for the last `days` days, oldest first, counting records that match.
 *
 * @param records - Records to count.
 * @param days - Number of days, ending today.
 * @param matches - Which records count.
 * @param today - Last day of the range. Reads the clock when absent, so call only after `isReady`.
 * @returns The daily counts.
 */
function countByDay(
  records: DashboardRecord[],
  days: number,
  matches: (record: DashboardRecord) => boolean,
  today?: Date,
): DailyCount[] {
  try {
    const totals = new Map<string, number>();
    records.forEach((record) => {
      if (!matches(record)) {
        return;
      }
      const key = dateKey(record.checkedAt);
      totals.set(key, (totals.get(key) ?? 0) + 1);
    });
    return dayRange(days, today).map((day) => ({ ...day, count: totals.get(day.date) ?? 0 }));
  } catch {
    return [];
  }
}

/**
 * Checks per day for the last `days` days, oldest first.
 *
 * @param records - Records to count.
 * @param days - Number of days, ending today.
 * @param today - Optional last day. Without it the clock is read, so call only after `isReady`.
 * @returns The daily counts.
 */
export function dailyClassifications(records: DashboardRecord[], days: number, today?: Date): DailyCount[] {
  try {
    return countByDay(records, days, () => true, today);
  } catch {
    return [];
  }
}

/**
 * Checks per day for the last `days` days, split by verdict, oldest first.
 *
 * @param records - Records to count.
 * @param days - Number of days, ending today.
 * @param today - Optional last day. Without it the clock is read, so call only after `isReady`.
 * @returns The daily verdict counts.
 */
export function dailyVerdictSplit(records: DashboardRecord[], days: number, today?: Date): DailyVerdictCount[] {
  try {
    const byDay = new Map<string, DailyVerdictCount>();
    const range = dayRange(days, today);
    range.forEach((day) => {
      byDay.set(day.date, { ...day, hotDogs: 0, notHotDogs: 0, unsure: 0, total: 0 });
    });
    records.forEach((record) => {
      const entry = byDay.get(dateKey(record?.checkedAt ?? ""));
      if (!entry) {
        return;
      }
      if (record.verdict === VERDICT.hotDog) {
        entry.hotDogs += 1;
      } else if (record.verdict === VERDICT.notHotDog) {
        entry.notHotDogs += 1;
      } else {
        entry.unsure += 1;
      }
      entry.total += 1;
    });
    return range.map((day) => byDay.get(day.date) as DailyVerdictCount);
  } catch {
    return [];
  }
}

/**
 * Tell whether a record is a false positive reported by its user: thumbs down on a "hot-dog" verdict.
 *
 * @param record - The record.
 * @returns True for a reported false positive.
 */
export function isFalsePositive(record: DashboardRecord): boolean {
  try {
    return record?.verdict === VERDICT.hotDog && record?.feedback?.rating === FEEDBACK_RATING.down;
  } catch {
    return false;
  }
}

/**
 * False positives reported by users per day for the last `days` days, oldest first.
 *
 * @param records - Records to count.
 * @param days - Number of days, ending today.
 * @param today - Optional last day. Without it the clock is read, so call only after `isReady`.
 * @returns The daily counts.
 */
export function dailyFalsePositives(records: DashboardRecord[], days: number, today?: Date): DailyCount[] {
  try {
    return countByDay(records, days, isFalsePositive, today);
  } catch {
    return [];
  }
}

/**
 * Group records into batches, newest first.
 *
 * @param records - Records to group.
 * @returns One row per batch.
 */
export function toBatchRows(records: DashboardRecord[]): BatchRow[] {
  try {
    const rows = new Map<string, BatchRow>();
    records.forEach((record) => {
      const row = rows.get(record.batchId) ?? {
        batchId: record.batchId,
        uploadedBy: record.uploadedBy,
        totalImages: 0,
        totalBytes: 0,
        hotDogs: 0,
        notHotDogs: 0,
        unsure: 0,
        checkedAt: record.checkedAt,
      };
      row.totalImages += 1;
      row.totalBytes += record.fileSizeBytes ?? 0;
      if (record.verdict === VERDICT.hotDog) {
        row.hotDogs += 1;
      } else if (record.verdict === VERDICT.notHotDog) {
        row.notHotDogs += 1;
      } else {
        row.unsure += 1;
      }
      if (record.checkedAt > row.checkedAt) {
        row.checkedAt = record.checkedAt;
      }
      rows.set(record.batchId, row);
    });
    return Array.from(rows.values()).sort((first, second) => second.checkedAt.localeCompare(first.checkedAt));
  } catch {
    return [];
  }
}

/**
 * Records that belong to one calendar month.
 *
 * @param records - All records.
 * @param month - YYYY-MM.
 * @returns The month's records.
 */
export function recordsInMonth(records: DashboardRecord[], month: string): DashboardRecord[] {
  try {
    return records.filter((record) => monthKey(record.checkedAt) === month);
  } catch {
    return [];
  }
}

/**
 * Monthly totals, newest month first.
 *
 * @param records - Records to summarise.
 * @returns One report per month that has records.
 */
export function toMonthlyReports(records: DashboardRecord[]): MonthlyReport[] {
  try {
    const reports = new Map<string, MonthlyReport & { rated: number; agreed: number }>();
    records.forEach((record) => {
      const month = monthKey(record.checkedAt);
      if (!month) {
        return;
      }
      const report = reports.get(month) ?? {
        month,
        total: 0,
        hotDogs: 0,
        notHotDogs: 0,
        unsure: 0,
        falsePositives: 0,
        agreementRate: null,
        rated: 0,
        agreed: 0,
      };
      report.total += 1;
      if (record.verdict === VERDICT.hotDog) {
        report.hotDogs += 1;
      } else if (record.verdict === VERDICT.notHotDog) {
        report.notHotDogs += 1;
      } else {
        report.unsure += 1;
      }
      if (isFalsePositive(record)) {
        report.falsePositives += 1;
      }
      if (record.feedback?.rating) {
        report.rated += 1;
        report.agreed += record.feedback.rating === FEEDBACK_RATING.up ? 1 : 0;
      }
      reports.set(month, report);
    });
    return Array.from(reports.values())
      .map(({ rated, agreed, ...report }) => ({ ...report, agreementRate: rated > 0 ? agreed / rated : null }))
      .sort((first, second) => second.month.localeCompare(first.month));
  } catch {
    return [];
  }
}

/**
 * Turn dashboard records into the shape the export helpers take, so any month (real or mock)
 * can be downloaded with lib/export-records.ts.
 *
 * @param records - Records to export.
 * @returns Export-ready records.
 */
export function toExportRecords(records: DashboardRecord[]): CheckRecord[] {
  try {
    const expectedValues: readonly string[] = Object.values(FEEDBACK_EXPECTED);
    return records.map((record) => ({
      id: record.id,
      fileName: record.fileName,
      verdict: record.verdict,
      probability: record.probability,
      checkedAt: record.checkedAt,
      durationMs: record.durationMs,
      fileSizeBytes: record.fileSizeBytes,
      feedback: record.feedback
        ? {
            rating: record.feedback.rating,
            expected: expectedValues.includes(record.feedback.expected ?? "")
              ? (record.feedback.expected as FeedbackExpected)
              : undefined,
            sentAt: record.checkedAt,
            synced: true,
          }
        : undefined,
    }));
  } catch {
    return [];
  }
}

/**
 * File name for one month's CSV, such as hot-dog-checks-2026-11.csv.
 *
 * @param month - YYYY-MM.
 * @returns The file name.
 */
export function monthlyExportFileName(month: string): string {
  try {
    return `${EXPORT_FILE_PREFIX}-${month}.csv`;
  } catch {
    return `${EXPORT_FILE_PREFIX}.csv`;
  }
}
