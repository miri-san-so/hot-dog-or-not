"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import { ActivityCard } from "@/components/organisms/home/activity-card";
import { DailyChartCard } from "@/components/organisms/home/daily-chart-card";
import { ExportDialog } from "@/components/organisms/home/export-dialog";
import { VerdictSplitChartCard } from "@/components/organisms/home/verdict-split-chart-card";
import { HomeChecker } from "@/components/organisms/home/home-checker";
import { HOME_CHART_DAYS } from "@/lib/constants";
import type { CheckItem } from "@/lib/check-types";
import {
  dailyFalsePositives,
  dailyVerdictSplit,
  toBatchRows,
  useDashboardRecords,
  type BatchRow,
  type DailyCount,
  type DailyVerdictCount,
} from "@/lib/dashboard-data";
import { useT } from "@/lib/i18n";
import { getRecords, getServerRecords, recordFinishedItem, subscribeToRecords } from "@/lib/records-store";
import { Button, Page, PageHeader } from "@/components/ui";
import { useCurrentUser } from "@/components/organisms/shell/current-user";

/** Placeholder days for the chart skeletons. No dates, so nothing reads the clock on the server. */
const SKELETON_COUNTS: DailyCount[] = Array.from({ length: HOME_CHART_DAYS }, (_unused, index) => ({
  date: `skeleton-${index}`,
  label: "",
  count: 0,
}));

/** Placeholder days for the stacked chart skeleton. */
const SKELETON_VERDICT_COUNTS: DailyVerdictCount[] = SKELETON_COUNTS.map((entry) => ({
  date: entry.date,
  label: "",
  hotDogs: 0,
  notHotDogs: 0,
  unsure: 0,
  total: 0,
}));

/** No activity rows before the data is ready. */
const EMPTY_ROWS: BatchRow[] = [];

/**
 * The Home dashboard: upload bar and current check, daily charts, and recent activity with export.
 *
 * @returns The page content.
 */
export function HomePage() {
  const translate = useT();
  const user = useCurrentUser();
  const { records, isReady } = useDashboardRecords();
  const storedRecords = useSyncExternalStore(subscribeToRecords, getRecords, getServerRecords);
  const [isExportOpen, setIsExportOpen] = useState(false);
  const classifications = useMemo(
    // The date range needs the clock, which must not be read while the page is prerendered.
    () => (isReady ? dailyVerdictSplit(records, HOME_CHART_DAYS) : SKELETON_VERDICT_COUNTS),
    [records, isReady],
  );
  const falsePositives = useMemo(
    () => (isReady ? dailyFalsePositives(records, HOME_CHART_DAYS) : SKELETON_COUNTS),
    [records, isReady],
  );
  const rows = useMemo(() => (isReady ? toBatchRows(records) : EMPTY_ROWS), [isReady, records]);
  const isLoading = !isReady;
  const isExportEmpty = storedRecords.length === 0;

  /**
   * Record a finished photo in the records store, with the signed-in person as uploader.
   *
   * @param item - Finished queue item.
   */
  function handleItemFinished(item: CheckItem): void {
    try {
      recordFinishedItem(item, { uploadedBy: user?.name ?? "" });
    } catch {
      // The answer is still shown; it is just not kept in history.
    }
  }

  /**
   * Open the export dialog.
   */
  function handleOpenExport(): void {
    try {
      if (!isExportEmpty) {
        setIsExportOpen(true);
      }
    } catch {
      // The dialog stays closed.
    }
  }

  /**
   * Mark the export dialog as closed.
   */
  function handleCloseExport(): void {
    try {
      setIsExportOpen(false);
    } catch {
      // The dialog closes itself; only the flag is stale.
    }
  }

  const exportActions = (
    <div className="activity__export" role="group" aria-label={translate("home.exportGroup")}>
      {isExportEmpty && !isLoading ? <p className="activity__export-note">{translate("export.empty")}</p> : null}
      <Button disabled={isExportEmpty || isLoading} onClick={handleOpenExport}>
        {translate("export.button")}
      </Button>
      <ExportDialog records={storedRecords} isOpen={isExportOpen} onClose={handleCloseExport} />
    </div>
  );

  return (
    <Page className="home">
      <PageHeader title={translate("home.title")} />
      <HomeChecker onItemFinished={handleItemFinished} />
      {isLoading ? (
        <p className="visually-hidden" role="status">
          {translate("dashboard.loading")}
        </p>
      ) : null}
      <div className="home__charts" aria-busy={isLoading || undefined}>
        <VerdictSplitChartCard
          titleKey="home.classifications"
          emptyKey="home.noClassifications"
          days={HOME_CHART_DAYS}
          counts={classifications}
          isLoading={isLoading}
        />
        <DailyChartCard
          titleKey="home.falsePositives"
          emptyKey="home.noReports"
          days={HOME_CHART_DAYS}
          counts={falsePositives}
          isLoading={isLoading}
        />
      </div>
      <ActivityCard rows={rows} records={records} actions={exportActions} isLoading={isLoading} />
    </Page>
  );
}
