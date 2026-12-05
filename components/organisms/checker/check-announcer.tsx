import type { CheckSummary } from "@/lib/check-types";
import { PROGRESS_ANNOUNCE_STEP } from "@/lib/constants";
import { describeResult, issueText, pauseText } from "@/lib/describe-result";
import { useT, type Translate } from "@/lib/i18n";

/** Props for {@link CheckAnnouncer}. */
interface CheckAnnouncerProps {
  summary: CheckSummary;
}

/**
 * What to announce politely. A single photo is announced as it goes; a batch only
 * when it starts, every {@link PROGRESS_ANNOUNCE_STEP} finished photos, and at the end.
 *
 * @param summary - Queue summary.
 * @param translate - Translate function for the active locale.
 * @returns Text for the polite live region.
 */
function politeText(summary: CheckSummary, translate: Translate): string {
  try {
    const { run, featured } = summary;
    if (run.total === 0) {
      return "";
    }
    if (run.total === 1) {
      if (featured?.status === "checking") {
        return translate("check.checking");
      }
      if (featured?.status === "queued") {
        return translate("check.waiting");
      }
      if (featured?.status === "done" && featured.result) {
        return describeResult(featured.result);
      }
      return featured?.status === "cancelled" ? translate("check.cancelled") : "";
    }
    if (run.isRunning) {
      if (run.finished < PROGRESS_ANNOUNCE_STEP) {
        return translate("check.runStarted", { total: run.total });
      }
      const milestone = Math.floor(run.finished / PROGRESS_ANNOUNCE_STEP) * PROGRESS_ANNOUNCE_STEP;
      return translate("check.progress", { finished: milestone, total: run.total });
    }
    const key = run.failed + run.cancelled === 0 ? "check.runFinished" : "check.runFinishedWithProblems";
    return translate(key, { total: run.total, done: run.done });
  } catch {
    return "";
  }
}

/**
 * The single-photo error to announce at once, if any.
 *
 * @param summary - Queue summary.
 * @returns Text for the assertive live region.
 */
function errorText(summary: CheckSummary): string {
  try {
    if (summary.run.total !== 1 || summary.featured?.status !== "error") {
      return "";
    }
    return issueText(summary.featured.error);
  } catch {
    return "";
  }
}

/**
 * Hidden live regions that tell screen reader users what the queue is doing,
 * without reading out every photo in a batch or every second of a countdown.
 *
 * @param props - Queue summary.
 * @returns The live regions.
 */
export function CheckAnnouncer({ summary }: CheckAnnouncerProps) {
  const translate = useT();
  const pause = summary.pause;
  const error = errorText(summary);

  return (
    <div className="visually-hidden">
      <p role="status">{politeText(summary, translate)}</p>
      <div role="alert">
        {pause && <p>{pauseText(pause)}</p>}
        {pause && pause.reason !== "offline" && <p>{translate("check.pausedAnnouncement")}</p>}
        {!pause && error && <p>{error}</p>}
      </div>
    </div>
  );
}
