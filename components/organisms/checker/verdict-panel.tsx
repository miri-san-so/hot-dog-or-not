"use client";

import type { ReactNode } from "react";
import type { CheckActions, CheckItem, CheckResult, CheckSummary, QueuePause, RunProgress } from "@/lib/check-types";
import { CHECK_SLOW_AFTER_MS, VERDICT } from "@/lib/constants";
import { countdownText, issueText, likelihoodSentence, pauseText } from "@/lib/describe-result";
import { useHasElapsed } from "@/lib/use-browser-status";
import { isRetryable } from "@/lib/use-photo-check";
import { toPercent } from "@/lib/verdict";
import { useLocale, useT } from "@/lib/i18n";
import { Button } from "@/components/ui/atoms/button";
import { ProgressBar } from "@/components/ui/atoms/progress-bar";
import { LikelihoodScale } from "@/components/ui/molecules/likelihood-scale";
import { StatusDot, type StatusTone } from "@/components/ui";
import type { Verdict } from "@/lib/verdict";

/** Status dot tone for each verdict. */
const VERDICT_TONE: Record<Verdict, StatusTone> = {
  [VERDICT.hotDog]: "positive",
  [VERDICT.notHotDog]: "negative",
  [VERDICT.unsure]: "neutral",
};

/** Props for {@link VerdictPanel}. */
interface VerdictPanelProps {
  summary: CheckSummary;
  actions: CheckActions;
  /** Extra controls under the featured verdict, such as feedback buttons. Only called for `done` items. */
  renderActions?: (item: CheckItem) => ReactNode;
}

/** Props for {@link BatchProgress}. */
interface BatchProgressProps {
  run: RunProgress;
  /** Failed photos across the whole list. */
  failedTotal: number;
  isRunning: boolean;
  onCancelRemaining: () => void;
  onRetryFailed: () => void;
}

/** Props for {@link FeaturedItem}. */
interface FeaturedItemProps {
  item: CheckItem | null;
  /** True when the current run has more than one photo, so batch controls are shown instead. */
  isBatch: boolean;
  onRetry: (id: number) => void;
  onCancel: (id: number) => void;
  renderActions?: (item: CheckItem) => ReactNode;
}

/**
 * Progress of a batch: how many are checked, how many failed, and the batch controls.
 * Shown as text first; the bar repeats it visually and is hidden from screen readers.
 *
 * @param props - Run progress and actions.
 * @returns The progress block.
 */
function BatchProgress({ run, failedTotal, isRunning, onCancelRemaining, onRetryFailed }: BatchProgressProps) {
  const translate = useT();
  const fraction = run.total > 0 ? run.finished / run.total : 0;

  return (
    <div className="batch">
      <p className="batch__text">
        {!isRunning && run.failed > 0
          ? translate("check.runSummary", { done: run.done, failed: run.failed })
          : translate("check.progress", { finished: run.finished, total: run.total })}
      </p>
      <ProgressBar value={fraction} />
      {run.failed > 0 && (
        <p className="batch__failed">{translate("check.progressFailed", { failed: run.failed })}</p>
      )}
      {isRunning && (
        <Button className="batch__action" onClick={onCancelRemaining}>
          {translate("check.cancelRemaining")}
        </Button>
      )}
      {!isRunning && failedTotal > 0 && (
        <Button className="batch__action" onClick={onRetryFailed}>
          {translate("check.retryFailed")}
        </Button>
      )}
    </div>
  );
}

/**
 * Why checking is paused, with a live countdown for rate limits. The countdown is
 * hidden from screen readers; the announcer says once that checking will continue.
 *
 * @param props - The pause.
 * @returns The pause block.
 */
function PauseNotice({ pause }: { pause: QueuePause }) {
  useLocale();
  const countdown = countdownText(pause.seconds);

  return (
    <div className="answer__pause">
      <p>{pauseText(pause)}</p>
      {countdown && (
        <p className="answer__wait" aria-hidden="true">
          {countdown}
        </p>
      )}
    </div>
  );
}

/** Props for {@link VerdictResult}. */
interface VerdictResultProps {
  /** The finished check. */
  result: CheckResult;
  /** Local preview of the checked photo, or null when it cannot be previewed. */
  previewUrl?: string | null;
}

/**
 * The checked photo beside its verdict, with the likelihood on a scale from "Not hot dog" to
 * "Hot dog".
 *
 * @param props - The finished check and the photo preview.
 * @returns The verdict block.
 */
function VerdictResult({ result, previewUrl }: VerdictResultProps) {
  const translate = useT();
  const percent = toPercent(result?.probability ?? 0);
  const verdict = result?.verdict ?? VERDICT.unsure;

  return (
    <div className="verdict" data-verdict={verdict}>
      {previewUrl ? (
        // A local blob preview; next/image cannot optimise it.
        // eslint-disable-next-line @next/next/no-img-element
        <img className="verdict__photo" src={previewUrl} alt={translate("photoAlt")} />
      ) : null}
      <div className="verdict__body">
        <div className="verdict__row">
          <StatusDot className="verdict__title" tone={VERDICT_TONE[verdict]} label={translate(`verdict.${verdict}`)} />
          <p className="verdict__detail">{likelihoodSentence(result.probability)}</p>
        </div>
        {verdict === VERDICT.unsure && <p className="verdict__hint">{translate("verdict.unsureHint")}</p>}
        <LikelihoodScale percent={percent} lowLabel={translate("verdict.scaleNo")} highLabel={translate("verdict.scaleYes")} />
      </div>
    </div>
  );
}

/**
 * The featured photo's state: waiting, checking (with cancel for a single photo),
 * a failure with a way to try again, cancelled, or the verdict.
 *
 * @param props - The featured item and actions.
 * @returns The featured block.
 */
function FeaturedItem({ item, isBatch, onRetry, onCancel, renderActions }: FeaturedItemProps) {
  const translate = useT();
  const isSlow = useHasElapsed(item?.status === "checking" ? item.startedAt : undefined, CHECK_SLOW_AFTER_MS);

  /**
   * Check the featured photo again.
   */
  function handleRetry(): void {
    try {
      if (item) {
        onRetry(item.id);
      }
    } catch {
      // The button can be pressed again.
    }
  }

  /**
   * Stop checking the featured photo.
   */
  function handleCancel(): void {
    try {
      if (item) {
        onCancel(item.id);
      }
    } catch {
      // The check finishes on its own or times out.
    }
  }

  if (!item) {
    return <p className="answer__empty">{translate("noResult")}</p>;
  }

  if (item.status === "done" && item.result) {
    return (
      <>
        <VerdictResult key={item.id} result={item.result} previewUrl={item.previewUrl} />
        {renderActions && <div className="answer__slot">{renderActions(item)}</div>}
      </>
    );
  }

  if (item.status === "queued" || item.status === "checking") {
    return (
      <div className="answer__checking">
        <p>{item.status === "queued" ? translate("check.waiting") : isSlow ? translate("check.slow") : translate("check.checking")}</p>
        <ProgressBar />
        {!isBatch && (
          <Button className="answer__cancel" onClick={handleCancel}>
            {translate("check.cancelCheck")}
          </Button>
        )}
      </div>
    );
  }

  const isCancelled = item.status === "cancelled";
  return (
    <div className="answer__error">
      <p>{isCancelled ? translate("check.cancelled") : issueText(item.error)}</p>
      {isRetryable(item) && (
        <Button onClick={handleRetry}>{isCancelled ? translate("check.checkAgain") : translate("check.tryAgain")}</Button>
      )}
    </div>
  );
}

/**
 * The answer area: batch progress and pauses at the top, then the featured photo.
 * Announcements are made by the checker's announcer, not by this panel, so a batch
 * is not read out photo by photo.
 *
 * @param props - Queue summary and actions.
 * @returns The panel.
 */
export function VerdictPanel({ summary, actions, renderActions }: VerdictPanelProps) {
  const translate = useT();
  const isBatch = summary.run.total > 1;

  return (
    <section className="answer" aria-label={translate("check.answerRegion")}>
      <div className="answer__status">
        {isBatch && (
          <BatchProgress
            run={summary.run}
            failedTotal={summary.failed}
            isRunning={summary.isRunning}
            onCancelRemaining={actions.cancelRemaining}
            onRetryFailed={actions.retryFailed}
          />
        )}
        {summary.pause && <PauseNotice pause={summary.pause} />}
      </div>
      <div className="answer__featured">
        <FeaturedItem
          item={summary.featured}
          isBatch={isBatch}
          onRetry={actions.retry}
          onCancel={actions.cancel}
          renderActions={renderActions}
        />
      </div>
    </section>
  );
}
