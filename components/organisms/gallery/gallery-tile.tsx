"use client";

import { PhotoFrame, StatusDot, type StatusTone } from "@/components/ui";
import type { DashboardRecord } from "@/lib/dashboard-data";
import { formatDateTime, formatPercent, useT, type MessageKey } from "@/lib/i18n";
import type { Verdict } from "@/lib/verdict";

/** Catalogue key for each verdict's name. */
export const VERDICT_KEY: Readonly<Record<Verdict, MessageKey>> = {
  "hot-dog": "verdict.hot-dog",
  "not-hot-dog": "verdict.not-hot-dog",
  unsure: "verdict.unsure",
};

/** Status dot tone for each verdict. Colour marks state only; the label carries the meaning. */
export const VERDICT_TONE: Readonly<Record<Verdict, StatusTone>> = {
  "hot-dog": "positive",
  "not-hot-dog": "negative",
  unsure: "neutral",
};

/** Props for {@link GalleryTile}. */
export interface GalleryTileProps {
  record: DashboardRecord;
}

/**
 * One photo in the gallery: thumbnail or placeholder (a skeleton sweep until the thumbnail has loaded), file name, verdict in words with a small
 * marker, likelihood and date. The image area has a fixed aspect ratio, so nothing shifts as
 * thumbnails load. The thumbnail is decorative because the file name is right below it.
 *
 * @param props - The record to show.
 * @returns The tile.
 */
export function GalleryTile({ record }: GalleryTileProps) {
  const translate = useT();
  const name = record.fileName || translate("gallery.untitled");

  return (
    <li className="gallery__tile">
      <div className="gallery__media">
        {record.thumbnailUrl ? (
          <PhotoFrame className="gallery__image" src={record.thumbnailUrl} loading="lazy" />
        ) : (
          <span className="gallery__placeholder" aria-hidden="true" />
        )}
      </div>
      <div className="gallery__body">
        <p className="gallery__verdict">
          <StatusDot
            tone={VERDICT_TONE[record.verdict] ?? "neutral"}
            label={translate(VERDICT_KEY[record.verdict] ?? "verdict.unsure")}
          />
          <span className="gallery__percent">{formatPercent(record.probability)}</span>
        </p>
        <p className="gallery__meta">
          <span className="gallery__name" title={name}>
            {name}
          </span>
          <time className="gallery__date" dateTime={record.checkedAt}>
            {formatDateTime(record.checkedAt, { day: "numeric", month: "short", year: "numeric" })}
          </time>
        </p>
      </div>
    </li>
  );
}
