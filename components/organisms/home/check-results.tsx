"use client";

import Link from "next/link";
import { useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { ExportDialog } from "@/components/organisms/home/export-dialog";
import { FeedbackControl } from "@/components/organisms/results/feedback-control";
import { Button, Card, Heading, StatusDot, type StatusTone } from "@/components/ui";
import type { CheckActions, CheckItem, CheckSummary } from "@/lib/check-types";
import { GALLERY_HREF, VERDICT } from "@/lib/constants";
import { describeResult, issueText, likelihoodSentence, pauseText } from "@/lib/describe-result";
import { formatNumber } from "@/lib/i18n/core";
import { useT, type Translate } from "@/lib/i18n";
import { getRecords, getServerRecords, recordIdFor, subscribeToRecords } from "@/lib/records-store";
import { isRetryable } from "@/lib/use-photo-check";
import type { Verdict } from "@/lib/verdict";

/** Status dot tone for each verdict. */
const VERDICT_TONE: Record<Verdict, StatusTone> = {
  [VERDICT.hotDog]: "positive",
  [VERDICT.notHotDog]: "negative",
  [VERDICT.unsure]: "neutral",
};

/** Props for {@link CheckResults}. */
export interface CheckResultsProps {
  /** The photos of the current run, in the order they were added. */
  items: readonly CheckItem[];
  /** Queue summary, for progress, pauses and failures. */
  summary: CheckSummary;
  /** Queue actions: retry and cancel. */
  actions: CheckActions;
  /** Id for the panel heading, so the region can be labelled by it. */
  titleId: string;
  /** Content shown above the tiles, such as the summary of skipped files. */
  children?: ReactNode;
}

/** Props for {@link ResultTile}. */
interface ResultTileProps {
  item: CheckItem;
  isSelected: boolean;
  onSelect: (id: number) => void;
}

/**
 * The words on a tile's tag: the verdict for a finished photo, otherwise its status.
 *
 * @param item - The photo.
 * @param translate - Translate function for the active locale.
 * @returns The tag text.
 */
function tagLabel(item: CheckItem, translate: Translate): string {
  try {
    if (item?.status === "done" && item?.result) {
      return translate(`verdict.${item.result.verdict}`);
    }
    if (item?.status === "checking") {
      return translate("check.statusChecking");
    }
    if (item?.status === "error") {
      return translate("check.statusError");
    }
    if (item?.status === "cancelled") {
      return translate("check.statusCancelled");
    }
    return translate("check.statusQueued");
  } catch {
    return "";
  }
}

/**
 * The detail behind a tile's tag: the confidence for a finished photo, the reason for a failed
 * one, and nothing while it waits.
 *
 * @param item - The photo.
 * @returns The detail text, or an empty string.
 */
function tagDetail(item: CheckItem): string {
  try {
    if (item?.status === "done" && item?.result) {
      return likelihoodSentence(item.result.probability);
    }
    if (item?.status === "error") {
      return issueText(item?.error);
    }
    return "";
  } catch {
    return "";
  }
}

/**
 * One photo of the run: its thumbnail, a scan shimmer while it is checked, and a tag with the
 * verdict. Hovering the tag, or focusing the tile, shows the confidence. Pressing the tile
 * selects it, which opens its details under the tiles.
 *
 * @param props - The photo and its selection state.
 * @returns The tile.
 */
function ResultTile({ item, isSelected, onSelect }: ResultTileProps) {
  const translate = useT();
  const source = item?.previewUrl ?? item?.thumbnailUrl ?? null;
  const label = tagLabel(item, translate);
  const detail = tagDetail(item);
  const tone: StatusTone = item?.status === "done" && item?.result ? VERDICT_TONE[item.result.verdict] : "pending";
  const fileName = item?.fileName || translate("home.pick.unnamed");
  const spoken = item?.status === "done" && item?.result ? describeResult(item.result) : [label, detail].filter(Boolean).join(". ");

  /**
   * Select this tile, or clear the selection when it is already selected.
   */
  function handleClick(): void {
    try {
      onSelect(item.id);
    } catch {
      // The selection stays as it was.
    }
  }

  return (
    <li className="photo-tile" data-status={item?.status}>
      <button
        type="button"
        className="photo-tile__button"
        aria-pressed={isSelected}
        aria-label={`${fileName}: ${spoken}`}
        onClick={handleClick}
      >
        {source ? (
          // A local blob preview; next/image cannot optimise it. The button's label describes it.
          // eslint-disable-next-line @next/next/no-img-element
          <img className="photo-tile__image" src={source} alt="" />
        ) : (
          <span className="photo-tile__image" />
        )}
        <span className="photo-tile__scan" />
        <span className="photo-tile__tag">
          <StatusDot tone={tone} label={label} />
          {detail ? <span className="photo-tile__tip">{detail}</span> : null}
        </span>
      </button>
    </li>
  );
}

/**
 * The current run as a panel of photo tiles: a heading with the progress or the number
 * classified, the run's actions, one tile per photo, and the details of the selected photo
 * (confidence, feedback, or the reason it failed and a way to try again). A run with a single
 * photo has it selected from the start.
 *
 * @param props - The run's photos, the queue summary and its actions.
 * @returns The results panel.
 */
export function CheckResults({ items, summary, actions, titleId, children }: CheckResultsProps) {
  const translate = useT();
  const storedRecords = useSyncExternalStore(subscribeToRecords, getRecords, getServerRecords);
  const [pickedId, setPickedId] = useState<number | null>(null);
  const [isExportOpen, setIsExportOpen] = useState(false);
  const run = summary?.run;
  const isRunning = summary?.isRunning === true;
  const doneCount = items.filter((item) => item?.status === "done").length;
  const failedCount = items.filter((item) => item?.status === "error").length;
  const selected = items.find((item) => item.id === pickedId) ?? (items.length === 1 ? items[0] : null);
  const selectedDetail = selected ? tagDetail(selected) : "";
  const runRecords = useMemo(() => {
    try {
      const ids = new Set(items.map((item) => recordIdFor(item)).filter(Boolean));
      return storedRecords.filter((record) => ids.has(record?.id));
    } catch {
      return [];
    }
  }, [items, storedRecords]);

  /**
   * Select a tile, or clear the selection when the selected tile is pressed again.
   *
   * @param id - The photo's id.
   */
  function handleSelect(id: number): void {
    try {
      setPickedId((current) => (current === id ? null : id));
    } catch {
      // The selection stays as it was.
    }
  }

  /**
   * Check the selected photo again.
   */
  function handleRetrySelected(): void {
    try {
      if (selected) {
        actions.retry(selected.id);
      }
    } catch {
      // The button can be pressed again.
    }
  }

  /**
   * Open the export dialog for this run's results.
   */
  function handleOpenExport(): void {
    try {
      if (runRecords.length > 0) {
        setIsExportOpen(true);
      }
    } catch {
      // The dialog stays closed.
    }
  }

  /**
   * Note that the export dialog has closed.
   */
  function handleCloseExport(): void {
    try {
      setIsExportOpen(false);
    } catch {
      // The dialog closes itself; only the flag is stale.
    }
  }

  const title = isRunning
    ? translate("check.progress", { finished: formatNumber(run?.finished ?? 0), total: formatNumber(run?.total ?? 0) })
    : doneCount === 1
      ? translate("home.classifiedOne")
      : translate("home.classifiedOther", { count: formatNumber(doneCount) });

  return (
    <Card as="section" sunken className="check-panel" aria-labelledby={titleId}>
      <div className="check-panel__header">
        <div className="check-panel__heading">
          <Heading level={2} size="subtitle" id={titleId}>
            {title}
          </Heading>
          {failedCount > 0 ? (
            <p className="check-panel__note">{translate("check.progressFailed", { failed: formatNumber(failedCount) })}</p>
          ) : null}
          {summary?.pause ? <p className="check-panel__note">{pauseText(summary.pause)}</p> : null}
        </div>
        <div className="check-panel__actions">
          {isRunning ? (
            <Button onClick={actions.cancelRemaining}>{translate("check.cancelRemaining")}</Button>
          ) : (
            <>
              {failedCount > 0 ? <Button onClick={actions.retryFailed}>{translate("check.retryFailed")}</Button> : null}
              <Link className="button" href={GALLERY_HREF}>
                {translate("home.viewHistory")}
              </Link>
              <Button variant="primary" disabled={runRecords.length === 0} onClick={handleOpenExport}>
                {translate("home.downloadResults")}
              </Button>
            </>
          )}
        </div>
      </div>
      {children}
      {items.length > 0 ? (
        <ul className="check-panel__tiles">
          {items.map((item) => (
            <ResultTile key={item.id} item={item} isSelected={selected?.id === item.id} onSelect={handleSelect} />
          ))}
        </ul>
      ) : null}
      {selected ? (
        <div className="check-panel__detail">
          <p className="check-panel__file">{selected?.fileName || translate("home.pick.unnamed")}</p>
          {selectedDetail ? <p className="check-panel__note">{selectedDetail}</p> : null}
          {selected?.result?.verdict === VERDICT.unsure ? (
            <p className="check-panel__note">{translate("verdict.unsureHint")}</p>
          ) : null}
          {isRetryable(selected) ? (
            <div>
              <Button onClick={handleRetrySelected}>
                {selected?.status === "cancelled" ? translate("check.checkAgain") : translate("check.tryAgain")}
              </Button>
            </div>
          ) : null}
          {selected?.status === "done" ? <FeedbackControl item={selected} /> : null}
        </div>
      ) : null}
      <ExportDialog records={runRecords} isOpen={isExportOpen} onClose={handleCloseExport} />
    </Card>
  );
}
