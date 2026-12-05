"use client";

import { Button } from "@/components/ui";
import type { CheckNotice, PickOutcome } from "@/lib/check-types";
import { truncateMiddle } from "@/lib/file-name";
import { formatNumber } from "@/lib/i18n/core";
import { useT, type MessageKey } from "@/lib/i18n";

/** Props for {@link PickSummary}. */
export interface PickSummaryProps {
  outcome: PickOutcome;
  notices: readonly CheckNotice[];
  /** Opens the file picker. */
  onAddMore: () => void;
  /** Hides the summary. Not offered when nothing was accepted. */
  onDismiss: () => void;
}

/** Reason text for each notice code. */
const REASON_KEY: Record<string, MessageKey> = {
  notPhotos: "home.pick.reason.notPhotos",
  folders: "home.pick.reason.folders",
  emptyFiles: "home.pick.reason.emptyFiles",
  tooLarge: "home.pick.reason.tooLarge",
  overLimit: "home.pick.reason.overLimit",
  duplicates: "home.pick.reason.duplicates",
  noPhotoFound: "home.pick.reason.noPhotoFound",
};

/**
 * Outcome of the files most recently offered: how many are being checked, and which were not
 * checked and why, grouped by reason, with what to do next. When nothing could be checked it is
 * shown as an error with "Choose different photos".
 *
 * @param props - Counts, notices and actions.
 * @returns The summary.
 */
export function PickSummary({ outcome, notices, onAddMore, onDismiss }: PickSummaryProps) {
  const translate = useT();
  const isNoneValid = outcome.accepted === 0;
  const summary = isNoneValid
    ? translate("home.pick.noneValid", { selected: formatNumber(outcome.selected) })
    : translate("home.pick.summary", {
        accepted: formatNumber(outcome.accepted),
        selected: formatNumber(outcome.selected),
      });

  return (
    <div className="pick-summary" data-state={isNoneValid ? "error" : "partial"} role={isNoneValid ? "alert" : undefined}>
      <p className="pick-summary__line">{summary}</p>
      {notices.length > 0 ? (
        <div className="pick-summary__groups">
          <p className="pick-summary__heading">{translate("home.pick.notChecked")}</p>
          <ul className="pick-summary__list">
            {notices.map((notice) => {
              const count = Number(notice?.values?.count) || 0;
              const names = notice.code === "overLimit" ? [] : (notice?.names ?? []);
              const hidden = Math.max(0, count - names.length);
              return (
                <li key={notice.code} className="pick-summary__group">
                  <p className="pick-summary__reason">
                    {translate(REASON_KEY[notice.code] ?? "home.pick.reason.noPhotoFound", notice?.values)}
                  </p>
                  {names.length > 0 ? (
                    <p className="pick-summary__names">
                      {names.map((name, index) => (
                        <span key={`${index}-${name}`} className="pick-summary__name" title={name}>
                          {name ? truncateMiddle(name) : translate("home.pick.unnamed")}
                        </span>
                      ))}
                      {hidden > 0 ? (
                        <span className="pick-summary__more">{translate("home.pick.more", { count: formatNumber(hidden) })}</span>
                      ) : null}
                    </p>
                  ) : count > 0 ? (
                    <p className="pick-summary__names">{translate("home.pick.fileCount", { count: formatNumber(count) })}</p>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
      <div className="pick-summary__actions">
        <Button variant={isNoneValid ? "primary" : "default"} onClick={onAddMore}>
          {isNoneValid ? translate("home.pick.chooseDifferent") : translate("home.pick.addMore")}
        </Button>
        <Button variant="quiet" onClick={onDismiss}>
          {translate("home.pick.dismiss")}
        </Button>
      </div>
    </div>
  );
}
