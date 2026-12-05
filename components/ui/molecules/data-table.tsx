import type { ReactNode } from "react";
import { Skeleton } from "@/components/ui/atoms/skeleton";
import { joinClassNames } from "@/components/ui/class-names";

/** Describes one column of a {@link DataTable}. */
export interface DataTableColumn<Row> {
  /** Stable key identifying the column. */
  key: string;
  /** Header content; a string header is also used as the stacked-layout cell label. */
  header: ReactNode;
  /** Renders the cell content for a row. */
  render: (row: Row) => ReactNode;
  /** Horizontal alignment of the column; defaults to start. */
  align?: "start" | "end";
  /** Marks the column as numeric so digits use tabular figures. */
  numeric?: boolean;
  /** Width of this column's placeholder while `loadingRows` is shown, such as "5rem". Defaults to 60%. */
  skeletonWidth?: string;
  /** Puts a small circle placeholder before the text placeholder, for columns that start with a dot. */
  skeletonDot?: boolean;
}

/** Props for {@link DataTable}. */
export interface DataTableProps<Row> {
  /** Accessible name of the table, used for the region label and the hidden caption. */
  label: string;
  /** Column definitions, in display order. */
  columns: readonly DataTableColumn<Row>[];
  /** Rows to display. */
  rows: readonly Row[];
  /** Returns a stable unique key for a row. */
  getRowKey: (row: Row) => string;
  /** Collapses each row into a stacked block on narrow viewports. */
  stacked?: boolean;
  /** Content shown in a single cell when there are no rows. */
  empty?: ReactNode;
  /**
   * Shows this many placeholder rows instead of the rows or the empty content, while the data is
   * loading. The header row stays real. Each cell holds a text placeholder as wide as the column's
   * `skeletonWidth`, in a line as tall as real text, so the table does not move when rows arrive.
   * The placeholder rows are hidden from assistive technology; announce loading once on the page.
   */
  loadingRows?: number;
  /** Extra class names for the wrapper element. */
  className?: string;
  /**
   * Makes each row open something. Clicking anywhere on the row calls it, and the first cell's
   * content becomes a real button so keyboard and screen reader users can do the same.
   */
  onRowClick?: (row: Row) => void;
  /** Accessible name of a row's button. Needed with `onRowClick`, since the cell text alone says little. */
  getRowLabel?: (row: Row) => string;
}

/**
 * Scrollable, keyboard-focusable data table with optional stacked layout on small screens.
 *
 * @example
 * <DataTable
 *   label={copy.scansTable}
 *   columns={[{ key: "name", header: copy.name, render: (row) => row.name }]}
 *   rows={scans}
 *   getRowKey={(row) => row.id}
 *   stacked
 *   empty={copy.noScans}
 *   loadingRows={isLoading ? 6 : undefined}
 *   onRowClick={(row) => openScan(row.id)}
 *   getRowLabel={(row) => copy.openScan(row.name)}
 * />
 */
export function DataTable<Row>({
  label,
  columns,
  rows,
  getRowKey,
  stacked,
  empty,
  loadingRows,
  className,
  onRowClick,
  getRowLabel,
}: DataTableProps<Row>) {
  const isClickable = typeof onRowClick === "function";
  const skeletonRowCount = Math.max(0, Math.floor(loadingRows ?? 0));
  const isLoadingRows = skeletonRowCount > 0;
  const showEmpty = !isLoadingRows && (rows?.length ?? 0) === 0 && empty !== undefined && empty !== null;
  return (
    <div
      className={joinClassNames("data-table", className)}
      role="region"
      aria-label={label}
      tabIndex={0}
      data-stacked={stacked ? "" : undefined}
    >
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
          {isLoadingRows ? (
            Array.from({ length: skeletonRowCount }, (_unused, rowIndex) => (
              <tr key={rowIndex} className="data-table__row" data-skeleton="" aria-hidden="true">
                {columns?.map((column) => (
                  <td
                    key={column.key}
                    className="data-table__cell"
                    data-label={typeof column.header === "string" ? column.header : undefined}
                    data-align={column.align}
                    data-numeric={column.numeric ? "" : undefined}
                  >
                    <span className="data-table__skeleton">
                      {column.skeletonDot ? <Skeleton shape="circle" className="data-table__skeleton-dot" /> : null}
                      <Skeleton shape="text" width={column.skeletonWidth ?? "60%"} className="data-table__skeleton-text" />
                    </span>
                  </td>
                ))}
              </tr>
            ))
          ) : showEmpty ? (
            <tr className="data-table__row">
              <td colSpan={columns?.length} className="data-table__empty">
                {empty}
              </td>
            </tr>
          ) : (
            rows?.map((row) => (
              <tr
                key={getRowKey(row)}
                className="data-table__row"
                data-clickable={isClickable ? "" : undefined}
                onClick={isClickable ? () => onRowClick?.(row) : undefined}
              >
                {columns?.map((column, columnIndex) => (
                  <td
                    key={column.key}
                    className="data-table__cell"
                    data-label={typeof column.header === "string" ? column.header : undefined}
                    data-align={column.align}
                    data-numeric={column.numeric ? "" : undefined}
                  >
                    {isClickable && columnIndex === 0 ? (
                      <button type="button" className="data-table__row-action" aria-label={getRowLabel?.(row)}>
                        {column.render(row)}
                      </button>
                    ) : (
                      column.render(row)
                    )}
                  </td>
                ))}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}
