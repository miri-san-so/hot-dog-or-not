"use client";

import { useEffect, useId, useRef, type MouseEvent } from "react";
import { formatBytes, formatRelative } from "@/components/organisms/home/activity-card";
import { CloseIcon, IconButton, PhotoFrame, StatusDot, type StatusTone } from "@/components/ui";
import { VERDICT } from "@/lib/constants";
import type { BatchRow, DashboardRecord } from "@/lib/dashboard-data";
import { percentText } from "@/lib/describe-result";
import { formatNumber } from "@/lib/i18n/core";
import { useLocale, useT } from "@/lib/i18n";
import type { Verdict } from "@/lib/verdict";

/** Status dot tone for each verdict. */
const BATCH_VERDICT_TONE: Record<Verdict, StatusTone> = {
  [VERDICT.hotDog]: "positive",
  [VERDICT.notHotDog]: "negative",
  [VERDICT.unsure]: "neutral",
};

/** Props for {@link BatchDialog}. */
export interface BatchDialogProps {
  /** The Activity row that was opened. Absent while the dialog is closed. */
  row?: BatchRow | null;
  /** The records of that batch. */
  records: readonly DashboardRecord[];
  /** Whether the dialog is open. */
  isOpen: boolean;
  /** Called when the dialog closes, by any route (button, Escape, backdrop). */
  onClose: () => void;
}

/** Props for the content inside the dialog, which only exists while the dialog is open. */
interface BatchContentProps {
  row: BatchRow;
  records: readonly DashboardRecord[];
  titleId: string;
  onDone: () => void;
}

/** Props for {@link BatchTile}. */
interface BatchTileProps {
  record: DashboardRecord;
}

/**
 * One image of the batch: its thumbnail and a tag with the verdict and the confidence. Not a
 * button, and no scan animation: the check is long finished.
 *
 * @param props - The record.
 * @returns The tile.
 */
function BatchTile({ record }: BatchTileProps) {
  const translate = useT();
  const fileName = record?.fileName || translate("home.pick.unnamed");
  return (
    <li className="photo-tile">
      {record?.thumbnailUrl ? (
        <PhotoFrame className="photo-tile__image" src={record.thumbnailUrl} alt={fileName} loading="lazy" />
      ) : (
        <span className="photo-tile__image" />
      )}
      <span className="photo-tile__tag">
        <StatusDot
          tone={BATCH_VERDICT_TONE[record?.verdict] ?? "neutral"}
          label={
            <>
              {translate(`verdict.${record?.verdict}`)}
              <span className="batch-dialog__percent">{percentText(record?.probability)}</span>
            </>
          }
        />
      </span>
    </li>
  );
}

/**
 * Header and tiles of the batch dialog.
 *
 * @param props - The row, its records, the title id and a callback for when the dialog should close.
 * @returns The content.
 */
function BatchContent({ row, records, titleId, onDone }: BatchContentProps) {
  const translate = useT();
  const name = row?.uploadedBy || translate("dashboard.you");
  const images =
    (row?.totalImages ?? 0) === 1
      ? translate("home.batchImagesOne")
      : translate("home.batchImagesOther", { count: formatNumber(row?.totalImages ?? 0) });
  return (
    <div className="dialog__body batch-dialog__content">
      <div className="batch-dialog__header">
        <div className="batch-dialog__heading">
          <h3 id={titleId} className="dialog__title">
            {translate("home.batchTitle", { name, when: formatRelative(row.checkedAt) })}
          </h3>
          <p className="batch-dialog__summary">
            {translate("home.batchSummary", { images, size: formatBytes(row?.totalBytes ?? 0) })}
          </p>
        </div>
        <IconButton variant="quiet" label={translate("home.batchClose")} icon={<CloseIcon />} onClick={onDone} />
      </div>
      <ul className="batch-dialog__tiles">
        {records.map((record) => (
          <BatchTile key={record.id} record={record} />
        ))}
      </ul>
    </div>
  );
}

/**
 * Modal that shows the images of one Activity batch and the verdict of each. A native dialog:
 * Escape and a click on the backdrop close it, and focus returns to the opener.
 *
 * @param props - The row, its records, open state and close callback.
 * @returns The dialog.
 */
export function BatchDialog({ row, records, isOpen, onClose }: BatchDialogProps) {
  useLocale();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    try {
      const dialog = dialogRef.current;
      if (isOpen && !dialog?.open) {
        dialog?.showModal?.();
      } else if (!isOpen && dialog?.open) {
        dialog?.close?.();
      }
    } catch {
      // The dialog stays as it is.
    }
  }, [isOpen]);

  /**
   * Close the dialog when the backdrop is clicked.
   *
   * @param event - Click event from the dialog.
   */
  function handleBackdropClick(event: MouseEvent<HTMLDialogElement>): void {
    try {
      if (event?.target === event?.currentTarget) {
        event.currentTarget?.close?.();
      }
    } catch {
      // The dialog can still be closed with the button or Escape.
    }
  }

  return (
    <dialog
      ref={dialogRef}
      className="dialog dialog--wide batch-dialog"
      aria-labelledby={titleId}
      onClick={handleBackdropClick}
      onClose={onClose}
    >
      {isOpen && row ? <BatchContent row={row} records={records} titleId={titleId} onDone={onClose} /> : null}
    </dialog>
  );
}
