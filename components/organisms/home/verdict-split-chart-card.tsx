"use client";

import { useId, useState } from "react";
import { Card, Heading, Skeleton, StatusDot } from "@/components/ui";
import { TOUR_TARGET_IDS } from "@/components/organisms/tour/tour-steps";
import { HOME_CHART_SKELETON_HEIGHTS, HOME_CHART_SKELETON_WIDTH } from "@/lib/constants";
import type { DailyVerdictCount } from "@/lib/dashboard-data";
import { formatNumber, formatPercent } from "@/lib/i18n/core";
import { useT, type MessageKey } from "@/lib/i18n";

/** Props for {@link VerdictSplitChartCard}. */
export interface VerdictSplitChartCardProps {
  titleKey: MessageKey;
  emptyKey: MessageKey;
  days: number;
  counts: readonly DailyVerdictCount[];
  isLoading: boolean;
}

/** Axis step sizes that read well as tick values: 1, 2, 5, 10, 20, 50 and so on. */
const AXIS_STEP_BASES = [1, 2, 5] as const;

/** Most gaps between ticks, so the axis has at most four ticks including 0. */
const AXIS_MAX_DIVISIONS = 3;

/** Fewest gaps between ticks, so the axis has at least three ticks including 0. */
const AXIS_MIN_DIVISIONS = 2;

/** One segment of a column, bottom to top. */
interface SegmentSpec {
  key: "hotDogs" | "unsure" | "notHotDogs";
  tone: "positive" | "neutral" | "negative";
}

/** Draw order from the top of a column down: not hot dog, can't tell, hot dog (hot dog sits on the baseline). */
const SEGMENTS_TOP_DOWN: readonly SegmentSpec[] = [
  { key: "notHotDogs", tone: "negative" },
  { key: "unsure", tone: "neutral" },
  { key: "hotDogs", tone: "positive" },
];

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
 * Work out a y-axis whose top is a round number at or above the largest daily total, with whole
 * number ticks: 3 or 4 ticks including 0 (steps of 1, 2, 5, 10, 20, 50 and so on).
 *
 * @param largestTotal - The largest daily total.
 * @returns The tick values from 0 up, and the axis maximum.
 */
function buildAxis(largestTotal: number): { ticks: number[]; max: number } {
  try {
    const safeTotal = Math.max(0, Math.ceil(largestTotal || 0));
    let step = 1;
    for (let magnitude = 1; magnitude <= 1e9; magnitude *= 10) {
      const fitting = AXIS_STEP_BASES.map((base) => base * magnitude).find(
        (candidate) => Math.ceil(safeTotal / candidate) <= AXIS_MAX_DIVISIONS,
      );
      if (fitting) {
        step = fitting;
        break;
      }
    }
    const divisions = Math.max(AXIS_MIN_DIVISIONS, Math.ceil(safeTotal / step));
    return { ticks: Array.from({ length: divisions + 1 }, (_unused, index) => index * step), max: divisions * step };
  } catch {
    return { ticks: [0, 1, 2], max: 2 };
  }
}

/**
 * Format a share of a day for the active locale.
 *
 * @param part - Count in one verdict.
 * @param whole - Total for the day.
 * @returns The share, such as "44%", or an empty string when the day has no checks.
 */
function formatShare(part: number, whole: number): string {
  try {
    return whole > 0 ? formatPercent(part / whole) : "";
  } catch {
    return "";
  }
}

/**
 * A card with a stacked daily bar chart: each day is a column of separate blocks, hot dog at the
 * bottom, can't tell in the middle and not hot dog on top. It keeps the card shell, period total
 * and empty state of the daily chart card, and adds a key and a y-axis with dashed gridlines.
 * The hot dog block is striped, so the series are not told apart by colour alone. The plot has a
 * fixed height in every state and no entrance animation.
 *
 * @param props - Title, empty message, period and per-day verdict counts.
 * @returns The card.
 */
export function VerdictSplitChartCard({ titleKey, emptyKey, days, counts, isLoading }: VerdictSplitChartCardProps) {
  const translate = useT();
  const titleId = useId();
  const total = counts.reduce((sum, entry) => sum + (entry?.total ?? 0), 0);
  const isEmpty = !isLoading && total === 0;
  const title = translate(titleKey);
  const axis = buildAxis(Math.max(0, ...counts.map((entry) => entry?.total ?? 0)));
  const lastIndex = counts.length - 1;
  const [dismissedDate, setDismissedDate] = useState<string | null>(null);
  const segmentLabels: Record<SegmentSpec["key"], string> = {
    hotDogs: translate("home.resultHotDog"),
    unsure: translate("home.resultUnsure"),
    notHotDogs: translate("home.resultNotHotDog"),
  };

  return (
    <Card as="section" className="chart-card" data-tour={titleKey === "home.classifications" ? TOUR_TARGET_IDS.classifications : undefined} aria-labelledby={titleId} padded>
      <div className="chart-card__header">
        <Heading level={2} size="subtitle" id={titleId}>
          {title}
        </Heading>
        {isLoading ? (
          <div className="split-chart__meta" aria-hidden="true">
            <div className="split-chart__key" data-skeleton="">
              <Skeleton shape="text" width={HOME_CHART_SKELETON_WIDTH.key} className="split-chart__skeleton-key" />
            </div>
            <p className="chart-card__total" data-skeleton="">
              <Skeleton shape="text" width={HOME_CHART_SKELETON_WIDTH.total} />
            </p>
          </div>
        ) : (
          <div className="split-chart__meta">
            <div className="split-chart__key">
              <StatusDot tone="positive" label={segmentLabels.hotDogs} />
              <StatusDot tone="neutral" label={segmentLabels.unsure} className="split-chart__key-neutral" />
              <StatusDot tone="negative" label={segmentLabels.notHotDogs} />
            </div>
            <p className="chart-card__total">
              {translate("home.periodTotal", { days, count: formatCount(total) })}
            </p>
          </div>
        )}
      </div>
      <div className="chart-card__body">
        {isEmpty ? (
          <p className="chart-card__empty">{translate(emptyKey)}</p>
        ) : (
          <figure className="split-chart">
            <div className="split-chart__frame">
              <div className="split-chart__axis" aria-hidden="true">
                {axis.ticks.map((tick) => (
                  <span
                    key={tick}
                    className="split-chart__tick"
                    style={{ insetBlockEnd: `${(tick / axis.max) * 100}%` }}
                  >
                    {isLoading ? <Skeleton shape="text" width={HOME_CHART_SKELETON_WIDTH.tick} /> : formatCount(tick)}
                  </span>
                ))}
              </div>
              <div className="split-chart__plot">
                <div className="split-chart__columns">
                  {axis.ticks.map((tick) => (
                    <span
                      key={tick}
                      className="split-chart__gridline"
                      aria-hidden="true"
                      data-baseline={tick === 0 || undefined}
                      style={{ insetBlockEnd: `${(tick / axis.max) * 100}%` }}
                    />
                  ))}
                  {counts.map((entry, index) => {
                    const columnLabel = translate("home.chartColumnTitle", {
                      date: entry.label,
                      hotDog: segmentLabels.hotDogs,
                      hotDogs: formatCount(entry.hotDogs),
                      unsure: segmentLabels.unsure,
                      unsureCount: formatCount(entry.unsure),
                      notHotDog: segmentLabels.notHotDogs,
                      notHotDogs: formatCount(entry.notHotDogs),
                    });
                    return (
                    <div
                      key={entry.date}
                      className="split-chart__column"
                      role={isLoading ? undefined : "img"}
                      tabIndex={isLoading ? undefined : 0}
                      aria-label={isLoading ? undefined : columnLabel}
                      data-edge={index === 0 ? "start" : index === lastIndex ? "end" : undefined}
                      data-dismissed={dismissedDate === entry.date || undefined}
                      onPointerEnter={() => setDismissedDate(null)}
                      onBlur={() => setDismissedDate(null)}
                      onKeyDown={(event) => {
                        try {
                          if (event.key === "Escape") {
                            setDismissedDate(entry.date);
                          }
                        } catch {
                          // Nothing to dismiss.
                        }
                      }}
                    >
                      {isLoading ? (
                        <Skeleton
                          shape="block"
                          className="split-chart__skeleton-bar"
                          height={HOME_CHART_SKELETON_HEIGHTS[index % HOME_CHART_SKELETON_HEIGHTS.length]}
                        />
                      ) : entry.total > 0 ? (
                        <span
                          className="split-chart__stack"
                          style={{ blockSize: `${(entry.total / axis.max) * 100}%` }}
                        >
                          {SEGMENTS_TOP_DOWN.map((segment) =>
                            (entry?.[segment.key] ?? 0) > 0 ? (
                              <span
                                key={segment.key}
                                className="split-chart__segment"
                                data-tone={segment.tone}
                                style={{ flexGrow: entry[segment.key] }}
                              />
                            ) : null,
                          )}
                        </span>
                      ) : null}
                      {isLoading ? null : (
                        <span className="split-chart__tooltip" aria-hidden="true">
                          <span className="split-chart__tooltip-title">{entry.label}</span>
                          {entry.total > 0 ? (
                            <>
                              {SEGMENTS_TOP_DOWN.map((segment) => (
                                <span key={segment.key} className="split-chart__tooltip-row">
                                  <StatusDot tone={segment.tone} label={segmentLabels[segment.key]} className={segment.tone === "neutral" ? "split-chart__key-neutral" : undefined} />
                                  <span className="split-chart__tooltip-count">{formatCount(entry?.[segment.key] ?? 0)}</span>
                                  <span className="split-chart__tooltip-share">
                                    {formatShare(entry?.[segment.key] ?? 0, entry.total)}
                                  </span>
                                </span>
                              ))}
                              <span className="split-chart__tooltip-row" data-total>
                                <span>{translate("home.chartTotal")}</span>
                                <span className="split-chart__tooltip-count">{formatCount(entry.total)}</span>
                                <span className="split-chart__tooltip-share" />
                              </span>
                            </>
                          ) : (
                            <span className="split-chart__tooltip-empty">{translate("home.noClassifications")}</span>
                          )}
                        </span>
                      )}
                    </div>
                    );
                  })}
                </div>
                <div className="split-chart__labels" aria-hidden="true">
                  {counts.map((entry, index) => (
                    <span
                      key={entry.date}
                      className="split-chart__label"
                      data-thin={(index % 2 === 1 && index !== lastIndex) || undefined}
                      data-skeleton={isLoading || undefined}
                    >
                      {isLoading ? <Skeleton shape="text" width={HOME_CHART_SKELETON_WIDTH.label} /> : entry.label}
                    </span>
                  ))}
                </div>
              </div>
            </div>
            {isLoading ? null : (
              <table className="visually-hidden">
                <caption>{title}</caption>
                <thead>
                  <tr>
                    <th scope="col">{translate("home.chartDate")}</th>
                    <th scope="col">{segmentLabels.hotDogs}</th>
                    <th scope="col">{segmentLabels.unsure}</th>
                    <th scope="col">{segmentLabels.notHotDogs}</th>
                    <th scope="col">{translate("home.chartTotal")}</th>
                  </tr>
                </thead>
                <tbody>
                  {counts.map((entry) => (
                    <tr key={entry.date}>
                      <th scope="row">{entry.label}</th>
                      <td>{formatCount(entry.hotDogs)}</td>
                      <td>{formatCount(entry.unsure)}</td>
                      <td>{formatCount(entry.notHotDogs)}</td>
                      <td>{formatCount(entry.total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </figure>
        )}
      </div>
    </Card>
  );
}
