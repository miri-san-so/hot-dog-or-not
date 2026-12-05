import { Skeleton } from "@/components/ui/atoms/skeleton";
import { HOME_CHART_SKELETON_HEIGHTS, HOME_CHART_SKELETON_WIDTH } from "@/lib/constants";

/** One bar. */
export interface BarPoint {
  /** Stable key, such as the date. */
  key: string;
  /** Label under the bar and in the table, already formatted for the locale. */
  label: string;
  value: number;
}

/** Props for {@link BarSeries}. */
export interface BarSeriesProps {
  points: readonly BarPoint[];
  /** Caption for the screen reader table. */
  caption: string;
  labelHeader: string;
  valueHeader: string;
  /** Formats a value for display. */
  formatValue: (value: number) => string;
  /**
   * "ends": first and last labels under the plot, value on the latest bar (insights).
   * "each": a label under every bar (thinned on narrow widths), values on the tallest and latest bar.
   */
  labels?: "ends" | "each";
  /** Shows placeholder columns and labels instead of the values; the table is left out. */
  isLoading?: boolean;
}

/**
 * Bars as plain HTML in one data colour, with direct value labels and no gridlines or legend.
 * The same numbers are in a visually hidden table for screen readers. The plot has a fixed
 * height so loading and empty states do not shift the layout.
 *
 * @param props - Points, labels and formatters.
 * @returns The chart.
 */
export function BarSeries({
  points,
  caption,
  labelHeader,
  valueHeader,
  formatValue,
  labels = "ends",
  isLoading = false,
}: BarSeriesProps) {
  const max = Math.max(1, ...points.map((point) => point?.value ?? 0));
  const lastIndex = points.length - 1;
  const maxIndex = points.reduce(
    (best, point, index) => ((point?.value ?? 0) > (points[best]?.value ?? 0) ? index : best),
    0,
  );
  const first = points[0];
  const last = points[lastIndex];
  const isEach = labels === "each";

  return (
    <figure className="bars" data-labels={labels} aria-busy={isLoading || undefined}>
      <div className="bars__plot" aria-hidden="true">
        {points.map((point, index) => {
          const value = point?.value ?? 0;
          const isLatest = index === lastIndex;
          const showValue = !isLoading && value > 0 && (isLatest || (isEach && index === maxIndex));
          return (
            <div key={point.key} className="bars__column" data-latest={isLatest || undefined}>
              {isLoading ? (
                <Skeleton
                  shape="block"
                  className="bars__skeleton"
                  height={HOME_CHART_SKELETON_HEIGHTS[index % HOME_CHART_SKELETON_HEIGHTS.length]}
                />
              ) : (
                <span
                  className="bars__bar"
                  data-zero={value === 0 || undefined}
                  style={{ blockSize: `${(value / max) * 100}%` }}
                >
                  {showValue ? <span className="bars__value">{formatValue(value)}</span> : null}
                </span>
              )}
            </div>
          );
        })}
      </div>
      {isEach ? (
        <div className="bars__labels" aria-hidden="true">
          {points.map((point, index) => (
            <span
              key={point.key}
              className="bars__label"
              data-thin={(index % 2 === 1 && index !== lastIndex) || undefined}
              data-skeleton={isLoading || undefined}
            >
              {isLoading ? <Skeleton shape="text" width={HOME_CHART_SKELETON_WIDTH.label} /> : point.label}
            </span>
          ))}
        </div>
      ) : first && last ? (
        <div className="bars__axis" aria-hidden="true" data-skeleton={isLoading || undefined}>
          {isLoading ? (
            <>
              <Skeleton shape="text" width={HOME_CHART_SKELETON_WIDTH.label} />
              <Skeleton shape="text" width={HOME_CHART_SKELETON_WIDTH.label} />
            </>
          ) : (
            <>
              <span>{first.label}</span>
              <span>{last.label}</span>
            </>
          )}
        </div>
      ) : null}
      {isLoading ? null : (
        <table className="visually-hidden">
          <caption>{caption}</caption>
          <thead>
            <tr>
              <th scope="col">{labelHeader}</th>
              <th scope="col">{valueHeader}</th>
            </tr>
          </thead>
          <tbody>
            {points.map((point) => (
              <tr key={point.key}>
                <th scope="row">{point.label}</th>
                <td>{formatValue(point.value)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </figure>
  );
}
