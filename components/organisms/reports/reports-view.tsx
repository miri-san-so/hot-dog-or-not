"use client";

import { useMemo, useRef, useState } from "react";
import { Button, DataTable, EmptyState, Page, PageHeader, Skeleton, type DataTableColumn } from "@/components/ui";
import { getBrand } from "@/lib/brand-store";
import { ExportDialog } from "@/components/organisms/home/export-dialog";
import { EXPORT_FORMAT, REPORT_PDF_FORMAT, REPORTS_SKELETON_ROWS, REPORTS_SKELETON_WIDTH } from "@/lib/constants";
import {
  monthlyExportFileName,
  recordsInMonth,
  toExportRecords,
  toMonthlyReports,
  useDashboardRecords,
  type DashboardRecord,
  type MonthlyReport,
} from "@/lib/dashboard-data";
import { downloadRecords } from "@/lib/export-records";
import { formatDateTime, formatNumber, formatPercent, useT } from "@/lib/i18n";
import { notify } from "@/lib/notify";
import { downloadReportPdf, reportPdfFileName } from "@/lib/report-pdf";

/** Props for {@link ReportActions}. */
interface ReportActionsProps {
  report: MonthlyReport;
  records: DashboardRecord[];
  monthLabel: string;
}

/**
 * Month name for a YYYY-MM key in the active language, such as "November 2026".
 *
 * @param month - YYYY-MM.
 * @returns The month name, or the key when it cannot be read.
 */
export function monthName(month: string): string {
  try {
    const [year, monthNumber] = month.split("-").map(Number);
    if (!year || !monthNumber) {
      return month;
    }
    return formatDateTime(new Date(year, monthNumber - 1, 1), { month: "long", year: "numeric" });
  } catch {
    return month;
  }
}

/**
 * Row action: one Download button that opens the export dialog, where the person picks PDF or CSV
 * and the file name. Only one PDF is generated at a time per row; the button shows it is busy.
 *
 * @param props - The month, all records and the month's display name.
 * @returns The action.
 */
function ReportActions({ report, records, monthLabel }: ReportActionsProps) {
  const translate = useT();
  const [isGenerating, setIsGenerating] = useState(false);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const busyRef = useRef(false);
  const toastId = `report-${report.month}`;
  const formats = [
    { value: REPORT_PDF_FORMAT, label: translate("export.formatPdf") },
    { value: EXPORT_FORMAT.csv, label: translate("export.formatCsv") },
  ];

  /**
   * Build and download this month's PDF.
   *
   * @param fileName - Name for the saved file.
   */
  async function downloadPdf(fileName: string): Promise<void> {
    try {
      if (busyRef.current) {
        return;
      }
      busyRef.current = true;
      setIsGenerating(true);
      try {
        await downloadReportPdf({ report, records, productName: getBrand()?.productName ?? "" }, fileName);
        notify.success("reports.pdfDownloaded", {}, { id: toastId });
      } catch {
        notify.error("reports.pdfFailed", {}, { id: toastId });
      } finally {
        busyRef.current = false;
        setIsGenerating(false);
      }
    } catch {
      busyRef.current = false;
    }
  }

  /**
   * Download this month's records as CSV.
   *
   * @param fileName - Name for the saved file.
   */
  function downloadCsv(fileName: string): void {
    try {
      downloadRecords(toExportRecords(recordsInMonth(records, report.month)), EXPORT_FORMAT.csv, fileName);
      notify.success("notify.exportDownloaded", {}, { id: toastId });
    } catch {
      notify.error("reports.downloadFailed", {}, { id: toastId });
    }
  }

  /**
   * Download the month in the file type chosen in the dialog.
   *
   * @param format - PDF or CSV.
   * @param fileName - Full file name with extension.
   */
  function handleDownload(format: string, fileName: string): void {
    try {
      if (format === REPORT_PDF_FORMAT) {
        void downloadPdf(fileName);
        return;
      }
      downloadCsv(fileName);
    } catch {
      notify.error("reports.downloadFailed", {}, { id: toastId });
    }
  }

  /**
   * The month's default file name for a file type, without the extension.
   *
   * @param format - PDF or CSV.
   * @returns The name.
   */
  function defaultName(format: string): string {
    try {
      const fullName = format === REPORT_PDF_FORMAT ? reportPdfFileName(report.month) : monthlyExportFileName(report.month);
      return fullName.replace(/\.[^.]+$/, "");
    } catch {
      return "";
    }
  }

  /**
   * Open the download dialog.
   */
  function handleOpen(): void {
    try {
      setIsDialogOpen(true);
    } catch {
      // The dialog stays closed.
    }
  }

  /**
   * Note that the download dialog has closed.
   */
  function handleClose(): void {
    try {
      setIsDialogOpen(false);
    } catch {
      // The dialog closes itself; only the flag is stale.
    }
  }

  return (
    <div className="reports__actions">
      <Button
        size="small"
        loading={isGenerating}
        aria-label={translate("reports.downloadReportLabel", { month: monthLabel })}
        onClick={handleOpen}
      >
        {translate("export.download")}
      </Button>
      <ExportDialog
        isOpen={isDialogOpen}
        onClose={handleClose}
        title={translate("reports.downloadTitle", { month: monthLabel })}
        formats={formats}
        getDefaultName={defaultName}
        onDownload={handleDownload}
      />
    </div>
  );
}

/** Props for {@link ReportsSkeleton}. */
interface ReportsSkeletonProps {
  columns: readonly DataTableColumn<MonthlyReport>[];
  label: string;
}

/**
 * Placeholder table while records load. It uses the same markup and `data-table__*` classes as
 * {@link DataTable}, with the real header row, so rows, padding and edges line up with the loaded
 * table and nothing moves when the data arrives.
 * TODO: switch to the shared DataTable skeleton API once it exists.
 *
 * @param props - The real columns and the table's accessible name.
 * @returns The skeleton table.
 */
function ReportsSkeleton({ columns, label }: ReportsSkeletonProps) {
  return (
    <div className="data-table reports__table" role="region" aria-label={label} aria-busy="true" data-stacked="">
      <table className="data-table__table">
        <caption className="visually-hidden">{label}</caption>
        <thead>
          <tr>
            {columns?.map((column) => (
              <th
                key={column.key}
                scope="col"
                className="data-table__head"
                data-align={column.align}
                data-numeric={column.numeric ? "" : undefined}
              >
                {column.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: REPORTS_SKELETON_ROWS }, (_unused, rowIndex) => (
            <tr key={rowIndex} className="data-table__row">
              {columns?.map((column) => (
                <td
                  key={column.key}
                  className="data-table__cell"
                  data-label={typeof column.header === "string" ? column.header : undefined}
                  data-align={column.align}
                  data-numeric={column.numeric ? "" : undefined}
                >
                  {column.key === "actions" ? (
                    <Skeleton
                      shape="block"
                      width={REPORTS_SKELETON_WIDTH.action}
                      height="var(--button-height-small)"
                      className="reports__skeleton-cell"
                    />
                  ) : (
                    <Skeleton
                      shape="text"
                      width={
                        column.key === "month"
                          ? REPORTS_SKELETON_WIDTH.month
                          : column.key === "agreement"
                            ? REPORTS_SKELETON_WIDTH.agreement
                            : REPORTS_SKELETON_WIDTH.count
                      }
                      className={column.numeric ? "reports__skeleton-cell" : undefined}
                    />
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * The Reports page: a table of monthly totals, newest first, with a PDF report and a CSV of
 * each month's records. Real data comes from this browser; `?mockData=true` shows sample data.
 *
 * @returns The reports page.
 */
export function ReportsView() {
  const translate = useT();
  const { records, isReady } = useDashboardRecords();
  const reports = useMemo(() => toMonthlyReports(records), [records]);

  const columns: DataTableColumn<MonthlyReport>[] = [
    { key: "month", header: translate("reports.month"), render: (report) => monthName(report.month) },
    { key: "total", header: translate("reports.classifications"), numeric: true, render: (report) => formatNumber(report.total) },
    { key: "hotDogs", header: translate("reports.hotDogs"), numeric: true, render: (report) => formatNumber(report.hotDogs) },
    { key: "notHotDogs", header: translate("reports.notHotDogs"), numeric: true, render: (report) => formatNumber(report.notHotDogs) },
    { key: "unsure", header: translate("reports.unsure"), numeric: true, render: (report) => formatNumber(report.unsure) },
    {
      key: "falsePositives",
      header: translate("reports.falsePositives"),
      numeric: true,
      render: (report) => formatNumber(report.falsePositives),
    },
    {
      key: "agreement",
      header: translate("reports.agreement"),
      numeric: true,
      render: (report) =>
        report.agreementRate === null ? translate("reports.agreementNone") : formatPercent(report.agreementRate),
    },
    {
      key: "actions",
      header: <span className="visually-hidden">{translate("reports.actions")}</span>,
      align: "end",
      render: (report) => <ReportActions report={report} records={records} monthLabel={monthName(report.month)} />,
    },
  ];

  return (
    <Page>
      <PageHeader title={translate("reports.title")} />

      {!isReady && (
        <>
          <p className="visually-hidden" role="status">
            {translate("dashboard.loading")}
          </p>
          <ReportsSkeleton columns={columns} label={translate("reports.title")} />
        </>
      )}

      {isReady && (
        <DataTable
          className="reports__table"
          label={translate("reports.title")}
          columns={columns}
          rows={reports}
          getRowKey={(report) => report.month}
          stacked
          empty={<EmptyState title={translate("reports.emptyTitle")}>{translate("reports.emptyBody")}</EmptyState>}
        />
      )}
    </Page>
  );
}
