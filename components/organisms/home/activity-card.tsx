"use client";

import { useId, useMemo, useState } from "react";
import { BatchDialog } from "@/components/organisms/home/batch-dialog";
import { TOUR_TARGET_IDS } from "@/components/organisms/tour/tour-steps";
import { Button, DataTable, Heading, StatusDot, type DataTableColumn, type StatusTone } from "@/components/ui";
import { HOME_ACTIVITY_PAGE_SIZE, HOME_ACTIVITY_SKELETON_ROWS, HOME_RELATIVE_UNITS } from "@/lib/constants";
import type { BatchRow, DashboardRecord } from "@/lib/dashboard-data";
import { formatDateTime, formatNumber, getLocale } from "@/lib/i18n/core";
import { useLocale, useT, type MessageKey, type Translate } from "@/lib/i18n";
import type { ReactNode } from "react";

/** Props for {@link ActivityCard}. */
export interface ActivityCardProps {
  rows: readonly BatchRow[];
  /** All records. The ones of a clicked row's batch are shown in the dialog. */
  records?: readonly DashboardRecord[];
  /** Export controls for the card header. */
  actions?: ReactNode;
  /** True before the data is ready: placeholder rows are shown and no empty state is claimed. */
  isLoading?: boolean;
}


/**
 * Format bytes as KB or MB with the active locale.
 *
 * @param bytes - Size in bytes.
 * @returns The formatted size.
 */
export function formatBytes(bytes: number): string {
  try {
    const safe = Math.max(0, Number(bytes) || 0);
    if (safe >= 1024 * 1024) {
      return formatNumber(safe / (1024 * 1024), { style: "unit", unit: "megabyte", maximumFractionDigits: 1 });
    }
    return formatNumber(Math.max(safe / 1024, safe > 0 ? 0.1 : 0), { style: "unit", unit: "kilobyte", maximumFractionDigits: 1 });
  } catch {
    return String(bytes);
  }
}

/**
 * Format a timestamp relative to now, such as "2 min ago", in the active locale.
 *
 * @param iso - ISO 8601 timestamp.
 * @param now - Current time in milliseconds.
 * @returns The relative time.
 */
export function formatRelative(iso: string, now: number = Date.now()): string {
  try {
    const seconds = Math.round((Date.parse(iso) - now) / 1000);
    const formatter = new Intl.RelativeTimeFormat(getLocale(), { numeric: "auto", style: "short" });
    const unit = HOME_RELATIVE_UNITS.find((entry) => Math.abs(seconds) >= entry.seconds) ?? HOME_RELATIVE_UNITS[HOME_RELATIVE_UNITS.length - 1];
    return formatter.format(Math.round(seconds / unit.seconds), unit.unit);
  } catch {
    return iso;
  }
}

/** One verdict in the Result column: its dot tone, its label and how many images got it. */
interface ResultPart {
  tone: StatusTone;
  labelKey: MessageKey;
  count: number;
}

/**
 * The verdicts a batch produced, in the same order as the chart key, leaving out the ones with
 * no images.
 *
 * @param row - Batch row.
 * @returns One part per verdict that occurred.
 */
function resultParts(row: BatchRow): ResultPart[] {
  try {
    const parts: ResultPart[] = [
      { tone: "positive", labelKey: "home.resultHotDog", count: row?.hotDogs ?? 0 },
      { tone: "neutral", labelKey: "home.resultUnsure", count: row?.unsure ?? 0 },
      { tone: "negative", labelKey: "home.resultNotHotDog", count: row?.notHotDogs ?? 0 },
    ];
    return parts.filter((part) => part.count > 0);
  } catch {
    return [];
  }
}

/**
 * The Result cell: one coloured dot and label per verdict, with its count when the batch has
 * more than one image.
 *
 * @param row - Batch row.
 * @param translate - Translate function.
 * @returns The cell content.
 */
function renderResult(row: BatchRow, translate: Translate): ReactNode {
  try {
    const parts = resultParts(row);
    const showCounts = (row?.totalImages ?? 0) > 1;
    return (
      <span className="activity__results">
        {parts.map((part) => (
          <StatusDot
            key={part.labelKey}
            tone={part.tone}
            label={
              <>
                {translate(part.labelKey)}
                {showCounts ? <span className="activity__result-count">{formatNumber(part.count)}</span> : null}
              </>
            }
          />
        ))}
      </span>
    );
  } catch {
    return null;
  }
}

/**
 * Recent batches as a table, newest first, ten at a time with "Show more".
 *
 * @param props - Rows and header actions.
 * @returns The card.
 */
export function ActivityCard({ rows, records = [], actions, isLoading = false }: ActivityCardProps) {
  const translate = useT();
  useLocale();
  const titleId = useId();
  const [visibleCount, setVisibleCount] = useState(HOME_ACTIVITY_PAGE_SIZE);
  const [openBatchId, setOpenBatchId] = useState<string | null>(null);
  const openRow = openBatchId === null ? null : (rows.find((row) => row.batchId === openBatchId) ?? null);
  const openRecords = useMemo(() => {
    try {
      return openBatchId === null ? [] : records.filter((record) => record?.batchId === openBatchId);
    } catch {
      return [];
    }
  }, [openBatchId, records]);
  const visible = rows.slice(0, visibleCount);
  const hasMore = rows.length > visibleCount;

  const columns: ReadonlyArray<DataTableColumn<BatchRow>> = [
    { key: "uploadedBy", header: translate("home.uploadedBy"), render: (row) => row.uploadedBy || translate("dashboard.you"), skeletonWidth: "5rem" },
    {
      key: "totalImages",
      header: translate("home.totalImages"),
      align: "end",
      numeric: true,
      render: (row) => formatNumber(row.totalImages),
      skeletonWidth: "2rem",
    },
    { key: "totalSize", header: translate("home.totalSize"), align: "end", numeric: true, render: (row) => formatBytes(row.totalBytes), skeletonWidth: "2rem" },
    {
      key: "result",
      header: translate("home.result"),
      render: (row) => renderResult(row, translate),
      skeletonWidth: "9rem",
      skeletonDot: true,
    },
    {
      key: "when",
      header: translate("home.when"),
      skeletonWidth: "4rem",
      render: (row) => (
        <time dateTime={row.checkedAt} title={formatDateTime(row.checkedAt)}>
          {formatRelative(row.checkedAt)}
        </time>
      ),
    },
  ];

  /**
   * Open the dialog with the images of a batch.
   *
   * @param row - The clicked row.
   */
  function handleOpenBatch(row: BatchRow): void {
    try {
      setOpenBatchId(row?.batchId ?? null);
    } catch {
      // The dialog stays closed.
    }
  }

  /**
   * Note that the batch dialog has closed.
   */
  function handleCloseBatch(): void {
    try {
      setOpenBatchId(null);
    } catch {
      // The dialog closes itself; only the id is stale.
    }
  }

  /**
   * The name of a row's button, such as "Show the images Mihir checked 3 hr. ago".
   *
   * @param row - Batch row.
   * @returns The label.
   */
  function getBatchLabel(row: BatchRow): string {
    try {
      const when = formatRelative(row.checkedAt);
      return row.uploadedBy
        ? translate("home.batchOpen", { name: row.uploadedBy, when })
        : translate("home.batchOpenOwn", { when });
    } catch {
      return "";
    }
  }

  /**
   * Show the next page of rows.
   */
  function handleShowMore(): void {
    try {
      setVisibleCount((count) => count + HOME_ACTIVITY_PAGE_SIZE);
    } catch {
      // The current rows stay.
    }
  }

  return (
    <section className="activity" data-tour={TOUR_TARGET_IDS.activity} aria-labelledby={titleId} aria-busy={isLoading || undefined}>
      <div className="activity__header">
        <Heading level={2} size="subtitle" id={titleId}>
          {translate("home.activity")}
        </Heading>
        {actions}
      </div>
      <DataTable
        label={translate("home.activity")}
        columns={columns}
        rows={visible}
        getRowKey={(row) => row.batchId}
        stacked
        onRowClick={handleOpenBatch}
        getRowLabel={getBatchLabel}
        empty={translate("home.noActivity")}
        loadingRows={isLoading ? HOME_ACTIVITY_SKELETON_ROWS : undefined}
      />
      <BatchDialog row={openRow} records={openRecords} isOpen={openRow !== null} onClose={handleCloseBatch} />
      {hasMore ? (
        <div className="activity__more">
          <Button onClick={handleShowMore}>{translate("home.showMore")}</Button>
        </div>
      ) : null}
    </section>
  );
}
