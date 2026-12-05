/**
 * Export finished checks as CSV or JSON. Content is locale independent: ISO timestamps,
 * dot decimals and stable English column names.
 */

import {
  CSV_COLUMNS,
  CSV_FORMULA_PREFIXES,
  CSV_LINE_BREAK,
  EXPORT_APP_ID,
  EXPORT_FILE_PREFIX,
  EXPORT_FORMAT,
  EXPORT_MIME_TYPE,
  EXPORT_PROBABILITY_DECIMALS,
  EXPORT_REVOKE_DELAY_MS,
  UTF8_BOM,
} from "@/lib/constants";
import type { CheckRecord } from "@/lib/records-store";

/** Export file format. */
export type ExportFormat = (typeof EXPORT_FORMAT)[keyof typeof EXPORT_FORMAT];

/** Shape of a JSON export. */
export interface RecordsExport {
  exportedAt: string;
  app: string;
  count: number;
  records: CheckRecord[];
}

/** Characters that force a CSV cell to be quoted. */
const NEEDS_QUOTES_PATTERN = /[",\r\n]/;

/**
 * Make one CSV cell safe: neutralise spreadsheet formulas, then quote per RFC 4180 when needed.
 *
 * @param value - Cell value.
 * @returns The escaped cell.
 */
export function escapeCsvCell(value: string | number | undefined | null): string {
  try {
    if (value === undefined || value === null) {
      return "";
    }
    let text = String(value);
    const isNumber = typeof value === "number";
    if (!isNumber && text.length > 0 && CSV_FORMULA_PREFIXES.includes(text.charAt(0))) {
      text = `'${text}`;
    }
    if (!NEEDS_QUOTES_PATTERN.test(text)) {
      return text;
    }
    return `"${text.replace(/"/g, '""')}"`;
  } catch {
    return "";
  }
}

/**
 * Format a probability for export: a 0..1 number with fixed decimals, dot separated.
 *
 * @param probability - Probability from 0 to 1.
 * @returns The formatted number.
 */
function formatProbability(probability: number): string {
  try {
    const bounded = Math.min(1, Math.max(0, Number(probability) || 0));
    return bounded.toFixed(EXPORT_PROBABILITY_DECIMALS);
  } catch {
    return "";
  }
}

/**
 * Format a probability as a percent number for export, with two decimals.
 *
 * @param probability - Probability from 0 to 1.
 * @returns The percent, such as "72.35".
 */
function formatPercentCell(probability: number): string {
  try {
    const bounded = Math.min(1, Math.max(0, Number(probability) || 0));
    // Round from the same 4-decimal probability as the probability column, so the two always agree.
    const scale = 10 ** EXPORT_PROBABILITY_DECIMALS;
    return (Math.round(bounded * scale) / (scale / 100)).toFixed(EXPORT_PROBABILITY_DECIMALS - 2);
  } catch {
    return "";
  }
}

/**
 * Normalise a timestamp to ISO 8601 in UTC.
 *
 * @param value - Timestamp string.
 * @returns The ISO string, or the input when it cannot be parsed.
 */
function toIso(value: string): string {
  try {
    const time = Date.parse(value);
    return Number.isFinite(time) ? new Date(time).toISOString() : value;
  } catch {
    return value;
  }
}

/**
 * Build a CSV document for records: UTF-8 BOM, a header row, CRLF line breaks.
 *
 * @param records - Records to export.
 * @returns The CSV text.
 */
export function recordsToCsv(records: readonly CheckRecord[]): string {
  try {
    const header = CSV_COLUMNS.map((column) => escapeCsvCell(column)).join(",");
    const rows = (records ?? []).map((record) =>
      [
        escapeCsvCell(toIso(record?.checkedAt ?? "")),
        escapeCsvCell(record?.fileName ?? ""),
        escapeCsvCell(record?.verdict ?? ""),
        formatProbability(record?.probability ?? 0),
        formatPercentCell(record?.probability ?? 0),
        record?.durationMs === undefined ? "" : String(Math.round(record.durationMs)),
        escapeCsvCell(record?.checkId ?? ""),
        escapeCsvCell(record?.feedback?.rating ?? ""),
        escapeCsvCell(record?.feedback?.expected ?? ""),
        escapeCsvCell(record?.feedback?.comment ?? ""),
      ].join(","),
    );
    return `${UTF8_BOM}${[header, ...rows].join(CSV_LINE_BREAK)}${CSV_LINE_BREAK}`;
  } catch {
    return UTF8_BOM;
  }
}

/**
 * Build a JSON export document.
 *
 * @param records - Records to export.
 * @param now - Time of the export.
 * @returns The JSON text.
 */
export function recordsToJson(records: readonly CheckRecord[], now: Date = new Date()): string {
  try {
    const body: RecordsExport = {
      exportedAt: now.toISOString(),
      app: EXPORT_APP_ID,
      count: records?.length ?? 0,
      records: [...(records ?? [])],
    };
    return JSON.stringify(body, null, 2);
  } catch {
    return "{}";
  }
}

/**
 * File name for an export, such as hot-dog-checks-2026-12-05.csv, using the local date.
 *
 * @param format - Export format.
 * @param now - Time of the export.
 * @returns The file name.
 */
export function exportFileName(format: ExportFormat, now: Date = new Date()): string {
  try {
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, "0");
    const day = String(now.getDate()).padStart(2, "0");
    return `${EXPORT_FILE_PREFIX}-${year}-${month}-${day}.${format}`;
  } catch {
    return `${EXPORT_FILE_PREFIX}.${format}`;
  }
}

/**
 * Download records as a file through a temporary object URL that is revoked afterwards.
 *
 * @param records - Records to export.
 * @param format - CSV or JSON.
 * @param fileName - Optional file name. Defaults to {@link exportFileName} for today.
 * @throws When the browser cannot create the file, so the caller can report it.
 */
export function downloadRecords(records: readonly CheckRecord[], format: ExportFormat, fileName?: string): void {
  try {
    const now = new Date();
    const text = format === EXPORT_FORMAT.csv ? recordsToCsv(records) : recordsToJson(records, now);
    const blob = new Blob([text], { type: EXPORT_MIME_TYPE[format] });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = fileName || exportFileName(format, now);
    link.rel = "noopener";
    link.style.display = "none";
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => {
      try {
        URL.revokeObjectURL(url);
      } catch {
        // The URL is released when the page closes.
      }
    }, EXPORT_REVOKE_DELAY_MS);
  } catch (failure) {
    throw failure;
  }
}
