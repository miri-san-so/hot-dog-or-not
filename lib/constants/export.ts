/** Constants for CSV, JSON and PDF exports. */

/** File type of the monthly PDF report, also its file extension. */
export const REPORT_PDF_FORMAT = "pdf";

/** First part of export file names, followed by the date. */
export const EXPORT_FILE_PREFIX = "hot-dog-checks";

/** App identifier written into JSON exports. */
export const EXPORT_APP_ID = "hot-dog-or-not";

/** Export formats. */
export const EXPORT_FORMAT = { csv: "csv", json: "json" } as const;

/** Characters (and control codes) that are not allowed in a file name. */
export const EXPORT_FILE_NAME_INVALID_PATTERN = /[\\/:*?"<>|\u0000-\u001f]/g;

/** Longest file name, without extension, that the export dialog accepts. */
export const EXPORT_FILE_NAME_MAX_LENGTH = 100;

/** Media types for export downloads. */
export const EXPORT_MIME_TYPE = {
  csv: "text/csv;charset=utf-8",
  json: "application/json;charset=utf-8",
} as const;

/** CSV column headers, in order. Locale independent. */
export const CSV_COLUMNS: readonly string[] = [
  "checked_at",
  "file_name",
  "verdict",
  "probability",
  "percent",
  "duration_ms",
  "check_id",
  "feedback_rating",
  "feedback_expected",
  "feedback_comment",
];

/** Line break between CSV rows (RFC 4180). */
export const CSV_LINE_BREAK = "\r\n";

/** First characters that make a spreadsheet treat a cell as a formula. Such cells get a leading quote. */
export const CSV_FORMULA_PREFIXES: readonly string[] = ["=", "+", "-", "@", "\t", "\r"];

/** Decimal places for probabilities in exports. */
export const EXPORT_PROBABILITY_DECIMALS = 4;

/** Delay before an export's object URL is revoked, so the download can start. */
export const EXPORT_REVOKE_DELAY_MS = 1000;

/** File name prefix for monthly report PDFs: hot-dog-report-2026-11.pdf. */
export const REPORT_PDF_FILE_PREFIX = "hot-dog-report";
