"use client";

import { useId } from "react";
import { BarSeries } from "@/components/organisms/results/bar-series";
import { Card, Heading, Skeleton } from "@/components/ui";
import { HOME_CHART_SKELETON_WIDTH } from "@/lib/constants";
import type { DailyCount } from "@/lib/dashboard-data";
import { formatNumber } from "@/lib/i18n/core";
import { useT, type MessageKey } from "@/lib/i18n";

/** Props for {@link DailyChartCard}. */
export interface DailyChartCardProps {
  titleKey: MessageKey;
  emptyKey: MessageKey;
  days: number;
  counts: readonly DailyCount[];
  isLoading: boolean;
}

/**
 * Format a count for the active locale.
 *
 * @param value - Count.
 * @returns The formatted count.
 */
function formatCount(value: number): string {
  try {
    return formatNumber(value);
  } catch {
    return String(value);
  }
}

/**
 * A card with a daily bar chart, its period total beside the title, and an empty state when
 * every count is zero. The plot keeps a fixed height in every state.
 *
 * @param props - Title, empty message, period and counts.
 * @returns The card.
 */
export function DailyChartCard({ titleKey, emptyKey, days, counts, isLoading }: DailyChartCardProps) {
  const translate = useT();
  const titleId = useId();
  const total = counts.reduce((sum, entry) => sum + (entry?.count ?? 0), 0);
  const isEmpty = !isLoading && total === 0;
  const title = translate(titleKey);

  return (
    <Card as="section" className="chart-card" aria-labelledby={titleId} padded>
      <div className="chart-card__header">
        <Heading level={2} size="subtitle" id={titleId}>
          {title}
        </Heading>
        {isLoading ? (
          <p className="chart-card__total" aria-hidden="true" data-skeleton="">
            <Skeleton shape="text" width={HOME_CHART_SKELETON_WIDTH.total} />
          </p>
        ) : (
          <p className="chart-card__total">{translate("home.periodTotal", { days, count: formatCount(total) })}</p>
        )}
      </div>
      <div className="chart-card__body">
        {isEmpty ? (
          <p className="chart-card__empty">{translate(emptyKey)}</p>
        ) : (
          <BarSeries
            points={counts.map((entry) => ({ key: entry.date, label: entry.label, value: entry.count }))}
            caption={title}
            labelHeader={translate("home.chartDate")}
            valueHeader={translate("home.chartCount")}
            formatValue={formatCount}
            labels="each"
            isLoading={isLoading}
          />
        )}
      </div>
    </Card>
  );
}
