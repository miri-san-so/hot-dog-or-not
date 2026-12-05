"use client";

import { useId, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/atoms/button";
import { Card } from "@/components/ui/atoms/card";
import { formatNumber, useT } from "@/lib/i18n";
import { clearRecords, getRecords, getServerRecords, subscribeToRecords } from "@/lib/records-store";

/**
 * Clear the checks saved in this browser.
 * The store raises the confirmation toast, which offers Undo.
 */
function handleClear(): void {
  try {
    clearRecords();
  } catch {
    // The history stays as it is.
  }
}

/**
 * Settings section for the check history kept in this browser: how many checks are saved and a
 * button to clear them. Clearing can be undone from the confirmation toast. Sample data shown with
 * `?mockData=true` is never part of this history, so it is not counted or cleared here.
 *
 * @returns The history section.
 */
export function HistorySettings() {
  const translate = useT();
  const titleId = useId();
  const records = useSyncExternalStore(subscribeToRecords, getRecords, getServerRecords);
  const count = records?.length ?? 0;
  const isEmpty = count === 0;

  return (
    <Card as="section" className="settings-card" aria-labelledby={titleId}>
      <h3 id={titleId} className="settings-card__title">
        {translate("settings.historyTitle")}
      </h3>
      <div className="settings-card__rows">
        <div className="settings-row settings-row--split">
          <p className="field__hint settings-row__text" role="status">
            {isEmpty
              ? translate("settings.historyEmpty")
              : translate("settings.historyCount", { count: formatNumber(count) })}
          </p>
          <div className="settings-row__control">
            <Button variant="danger" disabled={isEmpty} onClick={handleClear}>
              {translate("settings.clearHistory")}
            </Button>
          </div>
        </div>
      </div>
    </Card>
  );
}
