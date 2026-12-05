"use client";

import { useEffect, useRef, useState, type ChangeEvent, type FormEvent, type KeyboardEvent } from "react";
import { FEEDBACK_COMMENT_MAX_LENGTH, FEEDBACK_EXPECTED } from "@/lib/constants";
import type { FeedbackExpected } from "@/lib/feedback";
import { formatNumber, useT, type MessageKey } from "@/lib/i18n";
import { Button } from "@/components/ui/atoms/button";

/** Props for {@link FeedbackForm}. */
export interface FeedbackFormProps {
  /** Unique prefix for element ids. */
  id: string;
  initialExpected?: FeedbackExpected;
  initialComment?: string;
  onSubmit: (expected: FeedbackExpected | undefined, comment: string) => void;
  onCancel: () => void;
}

/** Choices for "What is it really?", in order. */
const EXPECTED_OPTIONS: ReadonlyArray<{ value: FeedbackExpected; labelKey: MessageKey }> = [
  { value: FEEDBACK_EXPECTED.hotDog, labelKey: "feedback.expectedHotDog" },
  { value: FEEDBACK_EXPECTED.notHotDog, labelKey: "feedback.expectedNotHotDog" },
  { value: FEEDBACK_EXPECTED.other, labelKey: "feedback.expectedOther" },
];

/**
 * Inline form shown after a thumbs down: what the photo really shows and an optional comment.
 *
 * @param props - Ids, initial values and handlers.
 * @returns The form.
 */
export function FeedbackForm({ id, initialExpected, initialComment, onSubmit, onCancel }: FeedbackFormProps) {
  const translate = useT();
  const [expected, setExpected] = useState<FeedbackExpected | undefined>(initialExpected);
  const [comment, setComment] = useState(initialComment ?? "");
  const fieldsetRef = useRef<HTMLFieldSetElement>(null);
  const remaining = FEEDBACK_COMMENT_MAX_LENGTH - comment.length;
  const countId = `${id}-count`;

  useEffect(() => {
    fieldsetRef.current?.querySelector<HTMLInputElement>("input:checked, input")?.focus();
  }, []);

  /**
   * Remember the chosen option.
   *
   * @param event - Change event from a radio button.
   */
  function handleExpectedChange(event: ChangeEvent<HTMLInputElement>): void {
    try {
      setExpected(event?.target?.value as FeedbackExpected);
    } catch {
      // The previous choice stays.
    }
  }

  /**
   * Keep the comment within the limit.
   *
   * @param event - Change event from the textarea.
   */
  function handleCommentChange(event: ChangeEvent<HTMLTextAreaElement>): void {
    try {
      setComment((event?.target?.value ?? "").slice(0, FEEDBACK_COMMENT_MAX_LENGTH));
    } catch {
      // The previous text stays.
    }
  }

  /**
   * Send the form.
   *
   * @param event - Submit event.
   */
  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    try {
      event.preventDefault();
      onSubmit(expected, comment);
    } catch {
      // The form stays open so nothing typed is lost.
    }
  }

  /**
   * Close the form with Escape.
   *
   * @param event - Key event.
   */
  function handleKeyDown(event: KeyboardEvent<HTMLFormElement>): void {
    try {
      if (event.key !== "Escape") {
        return;
      }
      event.stopPropagation();
      onCancel();
    } catch {
      // The Cancel button still works.
    }
  }

  return (
    <form id={id} className="feedback-form" onSubmit={handleSubmit} onKeyDown={handleKeyDown}>
      <fieldset ref={fieldsetRef} className="field feedback-form__group">
        <legend className="field__label">{translate("feedback.expectedLegend")}</legend>
        <div className="segmented">
          {EXPECTED_OPTIONS.map((option) => (
            <label key={option.value}>
              <input
                type="radio"
                name={`${id}-expected`}
                value={option.value}
                checked={expected === option.value}
                onChange={handleExpectedChange}
              />
              {translate(option.labelKey)}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="field">
        <label className="field__label" htmlFor={`${id}-comment`}>
          {translate("feedback.commentLabel")}
        </label>
        <textarea
          id={`${id}-comment`}
          className="field__input feedback-form__comment"
          rows={3}
          maxLength={FEEDBACK_COMMENT_MAX_LENGTH}
          value={comment}
          onChange={handleCommentChange}
          aria-describedby={countId}
        />
        <p id={countId} className="field__hint">
          {translate("feedback.commentRemaining", { count: formatNumber(remaining) })}
        </p>
      </div>
      <div className="feedback-form__actions">
        <Button type="submit" variant="primary">
          {translate("feedback.send")}
        </Button>
        <Button onClick={onCancel}>{translate("feedback.cancel")}</Button>
      </div>
    </form>
  );
}
