"use client";

import { useMemo, useRef, useState } from "react";
import { GalleryTile } from "@/components/organisms/gallery/gallery-tile";
import { Button, DatePicker, EmptyState, Field, Page, PageHeader, SegmentedControl, Skeleton } from "@/components/ui";
import { GALLERY_PAGE_SIZE, GALLERY_SKELETON_TILES, VERDICT } from "@/lib/constants";
import { dateKey, useDashboardRecords, type DashboardRecord } from "@/lib/dashboard-data";
import { formatNumber, useT } from "@/lib/i18n";
import type { Verdict } from "@/lib/verdict";

/** Classification filter: every photo, or one verdict. */
type StatusFilter = "all" | Verdict;

/**
 * Keep the records inside the date range and with the chosen verdict.
 *
 * @param records - All records, newest first.
 * @param from - First day to include (YYYY-MM-DD), or empty for no limit.
 * @param until - Last day to include (YYYY-MM-DD), or empty for no limit.
 * @param status - Verdict to keep, or "all".
 * @returns The matching records, in the same order.
 */
export function filterGallery(records: DashboardRecord[], from: string, until: string, status: StatusFilter): DashboardRecord[] {
  try {
    return records.filter((record) => {
      const day = dateKey(record.checkedAt);
      if (from && day < from) {
        return false;
      }
      if (until && day > until) {
        return false;
      }
      return status === "all" || record.verdict === status;
    });
  } catch {
    return records;
  }
}

/**
 * A loading tile with the same box as {@link GalleryTile}: a square media area, then the verdict
 * line (marker and name on the left, percentage on the right) and the file line (name on the left,
 * date on the right). Each line keeps the height of a real line, so the grid does not move when the
 * photos arrive.
 *
 * @returns The placeholder tile.
 */
function GallerySkeletonTile() {
  return (
    <li className="gallery__tile">
      <div className="gallery__media">
        <Skeleton shape="block" />
      </div>
      <div className="gallery__body">
        <div className="gallery__verdict gallery__skeleton-line">
          <span className="gallery__skeleton-group">
            <Skeleton shape="circle" width="var(--status-dot-size)" />
            <Skeleton shape="text" width="5rem" />
          </span>
          <Skeleton shape="text" width="2rem" />
        </div>
        <div className="gallery__meta gallery__skeleton-line">
          <Skeleton shape="text" width="60%" />
          <Skeleton shape="text" width="4rem" />
        </div>
      </div>
    </li>
  );
}

/**
 * The Gallery page: date range and classification filters above a responsive grid of photo tiles.
 * Filters are local state. Real data comes from this browser; `?mockData=true` shows sample data.
 *
 * @returns The gallery.
 */
export function GalleryView() {
  const translate = useT();
  const { records, isReady } = useDashboardRecords();
  const [from, setFrom] = useState("");
  const [until, setUntil] = useState("");
  const [status, setStatus] = useState<StatusFilter>("all");
  const [page, setPage] = useState(1);
  const gridRef = useRef<HTMLUListElement>(null);
  const shown = useMemo(() => filterGallery(records, from, until, status), [records, from, until, status]);
  const hasFilters = Boolean(from || until || status !== "all");
  const pageCount = Math.max(1, Math.ceil(shown.length / GALLERY_PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const pageStart = (currentPage - 1) * GALLERY_PAGE_SIZE;
  const pageItems = shown.slice(pageStart, pageStart + GALLERY_PAGE_SIZE);

  const statusOptions = [
    { value: "all" as const, label: translate("gallery.statusAll") },
    { value: VERDICT.hotDog, label: translate("verdict.hot-dog") },
    { value: VERDICT.notHotDog, label: translate("verdict.not-hot-dog") },
    { value: VERDICT.unsure, label: translate("verdict.unsure") },
  ];

  /**
   * Show another page and bring the top of the grid back into view.
   *
   * @param nextPage - The page to show, counted from 1.
   */
  function goToPage(nextPage: number): void {
    try {
      setPage(Math.min(Math.max(1, nextPage), pageCount));
      gridRef.current?.scrollIntoView?.({ block: "start" });
    } catch {
      // The current page stays.
    }
  }

  /**
   * Show the previous page.
   */
  function handlePreviousPage(): void {
    try {
      goToPage(currentPage - 1);
    } catch {
      // The current page stays.
    }
  }

  /**
   * Show the next page.
   */
  function handleNextPage(): void {
    try {
      goToPage(currentPage + 1);
    } catch {
      // The current page stays.
    }
  }

  /**
   * Keep the classification filter and go back to the first page.
   *
   * @param nextStatus - The chosen classification.
   */
  function handleStatusChange(nextStatus: StatusFilter): void {
    try {
      setStatus(nextStatus);
      setPage(1);
    } catch {
      // The previous filter stays.
    }
  }

  /**
   * Keep the start date.
   *
   * @param nextFrom - The chosen day (YYYY-MM-DD), or "" when cleared.
   */
  function handleFromChange(nextFrom: string): void {
    try {
      setPage(1);
      setFrom(nextFrom ?? "");
    } catch {
      // The field keeps its previous value.
    }
  }

  /**
   * Keep the end date.
   *
   * @param nextUntil - The chosen day (YYYY-MM-DD), or "" when cleared.
   */
  function handleUntilChange(nextUntil: string): void {
    try {
      setPage(1);
      setUntil(nextUntil ?? "");
    } catch {
      // The field keeps its previous value.
    }
  }

  /**
   * Clear both dates.
   */
  function clearDates(): void {
    try {
      setPage(1);
      setFrom("");
      setUntil("");
    } catch {
      // The dates can be cleared by hand.
    }
  }

  /**
   * Clear every filter.
   */
  function clearFilters(): void {
    try {
      clearDates();
      setStatus("all");
    } catch {
      // The filters can be cleared by hand.
    }
  }

  return (
    <Page>
      <PageHeader title={translate("gallery.title")} />
      <section className="gallery__filters" aria-label={translate("gallery.filters")}>
        <SegmentedControl
          name="gallery-status"
          label={translate("gallery.status")}
          value={status}
          options={statusOptions}
          onChange={handleStatusChange}
        />
        <div className="gallery__dates">
          {from || until ? (
            <Button variant="quiet" size="small" className="gallery__clear" onClick={clearDates}>
              {translate("gallery.clearDates")}
            </Button>
          ) : null}
          <Field label={translate("gallery.from")}>
            {(control) => <DatePicker {...control} value={from} max={until || undefined} onChange={handleFromChange} />}
          </Field>
          <Field label={translate("gallery.to")}>
            {(control) => <DatePicker {...control} value={until} min={from || undefined} onChange={handleUntilChange} />}
          </Field>
        </div>
      </section>

      {!isReady && (
        <>
          <p className="visually-hidden" role="status">
            {translate("dashboard.loading")}
          </p>
          <div className="gallery__count gallery__count--skeleton" aria-hidden="true">
            <Skeleton shape="text" width="9rem" />
          </div>
        </>
      )}

      {isReady && (
        <p className="gallery__count" role="status">
          {shown.length > GALLERY_PAGE_SIZE
            ? translate("gallery.range", {
                start: formatNumber(pageStart + 1),
                end: formatNumber(pageStart + pageItems.length),
                count: formatNumber(shown.length),
              })
            : translate("gallery.count", { count: formatNumber(shown.length) })}
        </p>
      )}

      {!isReady && (
        <ul className="gallery__grid" aria-hidden="true" aria-busy="true">
          {Array.from({ length: GALLERY_SKELETON_TILES }, (_unused, index) => (
            <GallerySkeletonTile key={index} />
          ))}
        </ul>
      )}

      {isReady && records.length === 0 && (
        <EmptyState title={translate("gallery.emptyTitle")}>{translate("gallery.emptyBody")}</EmptyState>
      )}

      {isReady && records.length > 0 && shown.length === 0 && (
        <EmptyState
          title={translate("gallery.noMatchTitle")}
          action={
            hasFilters ? <Button onClick={clearFilters}>{translate("gallery.clearFilters")}</Button> : undefined
          }
        >
          {translate("gallery.noMatchBody")}
        </EmptyState>
      )}

      {shown.length > 0 && (
        <ul ref={gridRef} className="gallery__grid">
          {pageItems.map((record) => (
            <GalleryTile key={record.id} record={record} />
          ))}
        </ul>
      )}

      {pageCount > 1 && (
        <nav className="gallery__pager" aria-label={translate("gallery.pages")}>
          <Button size="small" disabled={currentPage <= 1} onClick={handlePreviousPage}>
            {translate("gallery.previous")}
          </Button>
          <p className="gallery__page" aria-current="page">
            {translate("gallery.pageOf", { page: formatNumber(currentPage), pages: formatNumber(pageCount) })}
          </p>
          <Button size="small" disabled={currentPage >= pageCount} onClick={handleNextPage}>
            {translate("gallery.next")}
          </Button>
        </nav>
      )}
    </Page>
  );
}
