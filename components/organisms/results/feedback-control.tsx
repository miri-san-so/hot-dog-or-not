"use client";

import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { FeedbackForm } from "@/components/organisms/results/feedback-form";
import { ThumbButton } from "@/components/organisms/results/thumb-button";
import type { CheckItem } from "@/lib/check-types";
import { FEEDBACK_RATING } from "@/lib/constants";
import type { FeedbackExpected } from "@/lib/feedback";
import { startFeedbackSync, submitFeedback } from "@/lib/feedback-sync";
import { useT } from "@/lib/i18n";
import { getRecords, getServerRecords, recordFinishedItem, recordIdFor, subscribeToRecords } from "@/lib/records-store";

/** Props for {@link FeedbackControl}. Pass the queue item, or the id of a stored record. */
export interface FeedbackControlProps {
  item?: CheckItem;
  recordId?: string;
  /** "featured" shows the question and text labels; "row" is compact for result rows. */
  variant?: "featured" | "row";
}

/**
 * Thumbs up / thumbs down for one answer. Thumbs up sends at once; thumbs down opens an inline
 * form. Renders nothing until the answer is finished.
 *
 * @param props - The item or record, and the layout variant.
 * @returns The control, or null.
 */
export function FeedbackControl({ item, recordId, variant = "featured" }: FeedbackControlProps) {
  const translate = useT();
  const formId = useId();
  const questionId = useId();
  const records = useSyncExternalStore(subscribeToRecords, getRecords, getServerRecords);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const downRef = useRef<HTMLButtonElement>(null);
  const id = recordId ?? (item ? recordIdFor(item) : undefined);
  const record = id ? records.find((entry) => entry.id === id || entry.checkId === id) : undefined;
  const isFinished = Boolean(record) || (item?.status === "done" && Boolean(item?.result));

  useEffect(() => startFeedbackSync(), []);

  if (!id || !isFinished) {
    return null;
  }

  const rating = record?.feedback?.rating;
  const isRow = variant === "row";
  const fileName = record?.fileName ?? item?.fileName ?? "";
  const showPending = Boolean(record?.checkId && record?.feedback && !record.feedback.synced);

  /**
   * Make sure the answer is stored before feedback is attached to it.
   *
   * @returns The record id to use.
   */
  function ensureRecord(): string | undefined {
    try {
      if (record) {
        return record.id;
      }
      return item ? recordFinishedItem(item) : undefined;
    } catch {
      return undefined;
    }
  }

  /**
   * Send a thumbs up.
   */
  function handleUp(): void {
    try {
      const target = ensureRecord();
      if (!target) {
        return;
      }
      setIsFormOpen(false);
      void submitFeedback(target, { rating: FEEDBACK_RATING.up });
    } catch {
      // The buttons stay as they were.
    }
  }

  /**
   * Open or close the thumbs down form.
   */
  function handleDown(): void {
    try {
      if (!ensureRecord()) {
        return;
      }
      setIsFormOpen((open) => !open);
    } catch {
      // The buttons stay as they were.
    }
  }

  /**
   * Close the form and return focus to the thumbs down button.
   */
  function closeForm(): void {
    try {
      setIsFormOpen(false);
      window.requestAnimationFrame(() => downRef.current?.focus());
    } catch {
      // Focus stays where it is.
    }
  }

  /**
   * Send a thumbs down with what it really is and a comment.
   *
   * @param expected - What the photo really shows.
   * @param comment - Optional comment.
   */
  function handleSubmit(expected: FeedbackExpected | undefined, comment: string): void {
    try {
      const target = ensureRecord();
      if (!target) {
        return;
      }
      closeForm();
      void submitFeedback(target, { rating: FEEDBACK_RATING.down, expected, comment });
    } catch {
      // The form closes; the stored feedback is unchanged.
    }
  }

  return (
    <div className="feedback" data-variant={variant}>
      <div
        className="feedback__bar"
        role="group"
        aria-labelledby={isRow ? undefined : questionId}
        aria-label={isRow ? translate("feedback.questionFor", { fileName }) : undefined}
      >
        {isRow ? null : (
          <p id={questionId} className="feedback__question">
            {translate("feedback.question")}
          </p>
        )}
        <div className="feedback__buttons">
          <ThumbButton
            rating={FEEDBACK_RATING.up}
            label={translate("feedback.thumbsUp")}
            isPressed={rating === FEEDBACK_RATING.up}
            isLabelHidden={isRow}
            onPress={handleUp}
          />
          <ThumbButton
            rating={FEEDBACK_RATING.down}
            label={translate("feedback.thumbsDown")}
            isPressed={rating === FEEDBACK_RATING.down}
            isLabelHidden={isRow}
            isExpanded={isFormOpen}
            controls={formId}
            onPress={handleDown}
            buttonRef={downRef}
          />
        </div>
        {showPending ? <p className="feedback__status">{translate("feedback.notSynced")}</p> : null}
      </div>
      {isFormOpen ? (
        <FeedbackForm
          id={formId}
          initialExpected={record?.feedback?.expected}
          initialComment={record?.feedback?.comment}
          onSubmit={handleSubmit}
          onCancel={closeForm}
        />
      ) : null}
    </div>
  );
}
