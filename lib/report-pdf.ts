import type { jsPDF as JsPdfDocument } from "jspdf";
import { REPORT_PDF, REPORT_PDF_FILE_PREFIX, VERDICT } from "@/lib/constants";
import { dateKey, recordsInMonth, type DashboardRecord, type MonthlyReport } from "@/lib/dashboard-data";
import { formatDateTime, formatNumber, formatPercent, translateActive } from "@/lib/i18n/core";

/**
 * Monthly report as a PDF: A4 portrait, black and greys only, built-in Helvetica (its WinAnsi
 * encoding covers German and Italian accented letters, so no font is embedded). jsPDF is loaded
 * only when a report is generated, so it stays out of the initial bundle.
 */

/** What a monthly report PDF is built from. */
export interface ReportPdfInput {
  report: MonthlyReport;
  /** All records; the month's are picked out. */
  records: DashboardRecord[];
  /** Product name to print above the title. */
  productName: string;
}

/** Totals for one day in the table. */
interface DayRow {
  date: string;
  total: number;
  hotDogs: number;
  notHotDogs: number;
  unsure: number;
}

/** Layout values, all in millimetres or points as named. */
const LAYOUT = REPORT_PDF;

/**
 * File name for a month's report, such as hot-dog-report-2026-11.pdf.
 *
 * @param month - YYYY-MM.
 * @returns The file name.
 */
export function reportPdfFileName(month: string): string {
  try {
    return `${REPORT_PDF_FILE_PREFIX}-${month}.pdf`;
  } catch {
    return `${REPORT_PDF_FILE_PREFIX}.pdf`;
  }
}

/**
 * First and last day of a YYYY-MM month as local dates.
 *
 * @param month - YYYY-MM.
 * @returns The first and last day, or null when the key cannot be read.
 */
function monthBounds(month: string): { start: Date; end: Date } | null {
  try {
    const [year, monthNumber] = month.split("-").map(Number);
    if (!year || !monthNumber) {
      return null;
    }
    return { start: new Date(year, monthNumber - 1, 1), end: new Date(year, monthNumber, 0) };
  } catch {
    return null;
  }
}

/**
 * Daily totals for the month, oldest first, for days that have checks.
 *
 * @param records - The month's records.
 * @returns One row per day.
 */
export function dailyRows(records: DashboardRecord[]): DayRow[] {
  try {
    const rows = new Map<string, DayRow>();
    records.forEach((record) => {
      const date = dateKey(record.checkedAt);
      if (!date) {
        return;
      }
      const row = rows.get(date) ?? { date, total: 0, hotDogs: 0, notHotDogs: 0, unsure: 0 };
      row.total += 1;
      if (record.verdict === VERDICT.hotDog) {
        row.hotDogs += 1;
      } else if (record.verdict === VERDICT.notHotDog) {
        row.notHotDogs += 1;
      } else {
        row.unsure += 1;
      }
      rows.set(date, row);
    });
    return Array.from(rows.values()).sort((first, second) => first.date.localeCompare(second.date));
  } catch {
    return [];
  }
}

/**
 * A count with its share of the total, such as "42 (31%)".
 *
 * @param count - The count.
 * @param total - The total it is a share of.
 * @returns The formatted value.
 */
function countWithShare(count: number, total: number): string {
  try {
    return translateActive("reports.pdf.countShare", {
      count: formatNumber(count),
      share: formatPercent(total > 0 ? count / total : 0),
    });
  } catch {
    return String(count);
  }
}

/**
 * Local date from a YYYY-MM-DD key.
 *
 * @param key - YYYY-MM-DD.
 * @returns The date.
 */
function dateFromKey(key: string): Date {
  try {
    const [year, month, day] = key.split("-").map(Number);
    return new Date(year ?? 1970, (month ?? 1) - 1, day ?? 1);
  } catch {
    return new Date(Number.NaN);
  }
}

/**
 * Draw the daily table header and return the y position below it.
 *
 * @param doc - The document.
 * @param top - Top of the header row.
 * @param columns - Column x positions (right edges for numbers).
 * @returns The y position for the first body row.
 */
function drawTableHeader(doc: JsPdfDocument, top: number, columns: readonly number[]): number {
  try {
    const right = LAYOUT.pageWidth - LAYOUT.margin;
    doc.setDrawColor(LAYOUT.ruleStrong);
    doc.setLineWidth(LAYOUT.ruleStrongWidth);
    doc.line(LAYOUT.margin, top, right, top);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(LAYOUT.bodySize);
    doc.setTextColor(LAYOUT.ink);
    const baseline = top + LAYOUT.rowHeight - LAYOUT.rowPadding;
    doc.text(translateActive("reports.pdf.date"), LAYOUT.margin, baseline);
    const headers = [
      translateActive("reports.classifications"),
      translateActive("reports.hotDogs"),
      translateActive("reports.notHotDogs"),
      translateActive("reports.unsure"),
    ];
    headers.forEach((header, index) => {
      doc.text(header, columns[index] ?? right, baseline, { align: "right" });
    });
    const bottom = top + LAYOUT.rowHeight;
    doc.line(LAYOUT.margin, bottom, right, bottom);
    doc.setFont("helvetica", "normal");
    return bottom;
  } catch {
    return top + LAYOUT.rowHeight;
  }
}

/**
 * Build the PDF for one month.
 *
 * @param input - Report, records and product name.
 * @returns The jsPDF document, ready to save.
 * @throws When jsPDF cannot be loaded or the document cannot be built, so the caller can report it.
 */
export async function buildReportPdf(input: ReportPdfInput): Promise<JsPdfDocument> {
  try {
    const { jsPDF } = await import("jspdf");
    const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4", compress: true });
    const { report, productName } = input;
    const right = LAYOUT.pageWidth - LAYOUT.margin;
    const bounds = monthBounds(report.month);
    const monthName = bounds ? formatDateTime(bounds.start, { month: "long", year: "numeric" }) : report.month;
    let cursor: number = LAYOUT.margin;

    // Title block.
    doc.setFont("helvetica", "normal");
    doc.setFontSize(LAYOUT.smallSize);
    doc.setTextColor(LAYOUT.inkMuted);
    doc.text(productName, LAYOUT.margin, cursor + LAYOUT.smallSize * LAYOUT.ptToMm);
    cursor += LAYOUT.smallSize * LAYOUT.ptToMm + LAYOUT.gapSmall;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(LAYOUT.titleSize);
    doc.setTextColor(LAYOUT.ink);
    cursor += LAYOUT.titleSize * LAYOUT.ptToMm;
    doc.text(translateActive("reports.pdf.title", { month: monthName }), LAYOUT.margin, cursor);
    cursor += LAYOUT.gapMedium;

    // Period and generated-at, as label and value.
    doc.setFontSize(LAYOUT.bodySize);
    const metaRows: [string, string][] = [
      [
        translateActive("reports.pdf.period"),
        bounds
          ? translateActive("reports.pdf.periodValue", {
              start: formatDateTime(bounds.start, { day: "numeric", month: "long", year: "numeric" }),
              end: formatDateTime(bounds.end, { day: "numeric", month: "long", year: "numeric" }),
            })
          : report.month,
      ],
      [
        translateActive("reports.pdf.generated"),
        formatDateTime(new Date(), { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" }),
      ],
    ];
    metaRows.forEach(([label, value]) => {
      cursor += LAYOUT.rowHeight;
      doc.setFont("helvetica", "normal");
      doc.setTextColor(LAYOUT.inkMuted);
      doc.text(label, LAYOUT.margin, cursor);
      doc.setTextColor(LAYOUT.ink);
      doc.text(value, LAYOUT.margin + LAYOUT.labelWidth, cursor);
    });
    cursor += LAYOUT.gapMedium;
    doc.setDrawColor(LAYOUT.rule);
    doc.setLineWidth(LAYOUT.ruleWidth);
    doc.line(LAYOUT.margin, cursor, right, cursor);
    cursor += LAYOUT.gapLarge;

    // Summary: labels left, values right-aligned in one column.
    doc.setFont("helvetica", "bold");
    doc.setFontSize(LAYOUT.headingSize);
    doc.text(translateActive("reports.pdf.summary"), LAYOUT.margin, cursor);
    cursor += LAYOUT.gapSmall;
    doc.setFontSize(LAYOUT.bodySize);
    const valueRight = LAYOUT.margin + LAYOUT.summaryWidth;
    const summaryRows: [string, string][] = [
      [translateActive("reports.pdf.total"), formatNumber(report.total)],
      [translateActive("reports.hotDogs"), countWithShare(report.hotDogs, report.total)],
      [translateActive("reports.notHotDogs"), countWithShare(report.notHotDogs, report.total)],
      [translateActive("reports.unsure"), countWithShare(report.unsure, report.total)],
      [translateActive("reports.falsePositives"), formatNumber(report.falsePositives)],
      [
        translateActive("reports.agreement"),
        report.agreementRate === null ? translateActive("reports.agreementNone") : formatPercent(report.agreementRate),
      ],
    ];
    summaryRows.forEach(([label, value]) => {
      cursor += LAYOUT.rowHeight;
      doc.setFont("helvetica", "normal");
      doc.setTextColor(LAYOUT.inkMuted);
      doc.text(label, LAYOUT.margin, cursor);
      doc.setTextColor(LAYOUT.ink);
      doc.text(value, valueRight, cursor, { align: "right" });
    });
    cursor += LAYOUT.gapLarge;

    // Daily totals table, with the header repeated on every page.
    doc.setFont("helvetica", "bold");
    doc.setFontSize(LAYOUT.headingSize);
    doc.setTextColor(LAYOUT.ink);
    doc.text(translateActive("reports.pdf.daily"), LAYOUT.margin, cursor);
    cursor += LAYOUT.gapSmall;
    const columns = LAYOUT.columnRights.map((offset) => LAYOUT.margin + offset);
    cursor = drawTableHeader(doc, cursor, columns);
    const rows = dailyRows(recordsInMonth(input.records, report.month));
    const pageBottom = LAYOUT.pageHeight - LAYOUT.margin - LAYOUT.footerSpace;
    doc.setFontSize(LAYOUT.bodySize);
    rows.forEach((row) => {
      if (cursor + LAYOUT.rowHeight > pageBottom) {
        doc.addPage();
        cursor = drawTableHeader(doc, LAYOUT.margin, columns);
      }
      const baseline = cursor + LAYOUT.rowHeight - LAYOUT.rowPadding;
      doc.setTextColor(LAYOUT.ink);
      doc.text(formatDateTime(dateFromKey(row.date), { weekday: "short", day: "numeric", month: "short" }), LAYOUT.margin, baseline);
      [row.total, row.hotDogs, row.notHotDogs, row.unsure].forEach((value, index) => {
        doc.text(formatNumber(value), columns[index] ?? right, baseline, { align: "right" });
      });
      cursor += LAYOUT.rowHeight;
      doc.setDrawColor(LAYOUT.rule);
      doc.setLineWidth(LAYOUT.ruleWidth);
      doc.line(LAYOUT.margin, cursor, right, cursor);
    });
    if (cursor + LAYOUT.rowHeight > pageBottom) {
      doc.addPage();
      cursor = drawTableHeader(doc, LAYOUT.margin, columns);
    }
    const totalBaseline = cursor + LAYOUT.rowHeight - LAYOUT.rowPadding;
    doc.setFont("helvetica", "bold");
    doc.text(translateActive("reports.pdf.totalRow"), LAYOUT.margin, totalBaseline);
    [report.total, report.hotDogs, report.notHotDogs, report.unsure].forEach((value, index) => {
      doc.text(formatNumber(value), columns[index] ?? right, totalBaseline, { align: "right" });
    });
    cursor += LAYOUT.rowHeight;
    doc.setDrawColor(LAYOUT.ruleStrong);
    doc.setLineWidth(LAYOUT.ruleStrongWidth);
    doc.line(LAYOUT.margin, cursor, right, cursor);

    // Footer on every page: product name and page numbers.
    const pages = doc.getNumberOfPages();
    for (let page = 1; page <= pages; page += 1) {
      doc.setPage(page);
      const footerY = LAYOUT.pageHeight - LAYOUT.margin / 2;
      doc.setFont("helvetica", "normal");
      doc.setFontSize(LAYOUT.smallSize);
      doc.setTextColor(LAYOUT.inkMuted);
      doc.text(productName, LAYOUT.margin, footerY);
      doc.text(translateActive("reports.pdf.page", { page: formatNumber(page), pages: formatNumber(pages) }), right, footerY, {
        align: "right",
      });
    }
    return doc;
  } catch (failure) {
    throw failure;
  }
}

/**
 * Build a month's report and download it.
 *
 * @param input - Report, records and product name.
 * @param fileName - Name for the saved file. Defaults to the month's report name.
 * @throws When the PDF cannot be built or saved, so the caller can report it.
 */
export async function downloadReportPdf(input: ReportPdfInput, fileName?: string): Promise<void> {
  try {
    const doc = await buildReportPdf(input);
    doc.save(fileName || reportPdfFileName(input.report.month));
  } catch (failure) {
    throw failure;
  }
}
