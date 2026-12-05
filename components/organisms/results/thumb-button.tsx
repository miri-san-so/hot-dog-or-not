"use client";

import type { Ref } from "react";
import { FEEDBACK_RATING } from "@/lib/constants";
import type { FeedbackRating } from "@/lib/feedback";
import { Button } from "@/components/ui/atoms/button";

/** Props for {@link ThumbButton}. */
export interface ThumbButtonProps {
  rating: FeedbackRating;
  /** Text label. Always the accessible name; shown unless `isLabelHidden`. */
  label: string;
  isPressed: boolean;
  /** Hide the text visually (it stays available to screen readers). */
  isLabelHidden?: boolean;
  /** For the thumbs down button: whether its form is open. */
  isExpanded?: boolean;
  /** Id of the element the button opens. */
  controls?: string;
  onPress: () => void;
  buttonRef?: Ref<HTMLButtonElement>;
}

/** Thumb outline, pointing up. Turned for thumbs down. Filled when pressed, so state is not colour only. */
const THUMB_PATH =
  "M7 10v11H4a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1h3Zm2 11h8.2a2 2 0 0 0 2-1.6l1.3-7A2 2 0 0 0 18.5 10H14V5.5A2.5 2.5 0 0 0 11.5 3L9 10v11Z";

/**
 * One thumbs up or thumbs down toggle button.
 *
 * @param props - Rating, label, pressed state and handler.
 * @returns The button.
 */
export function ThumbButton({
  rating,
  label,
  isPressed,
  isLabelHidden = false,
  isExpanded,
  controls,
  onPress,
  buttonRef,
}: ThumbButtonProps) {
  const isDown = rating === FEEDBACK_RATING.down;
  return (
    <Button
      ref={buttonRef}
      className="thumb"
      data-rating={rating}
      aria-pressed={isPressed}
      aria-expanded={isExpanded}
      aria-controls={isExpanded ? controls : undefined}
      onClick={onPress}
    >
      <svg
        className="thumb__icon"
        data-down={isDown || undefined}
        viewBox="0 0 24 24"
        width="20"
        height="20"
        aria-hidden="true"
        focusable="false"
      >
        <path
          d={THUMB_PATH}
          fill={isPressed ? "currentColor" : "none"}
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinejoin="round"
        />
      </svg>
      <span className={isLabelHidden ? "visually-hidden" : "thumb__label"}>{label}</span>
    </Button>
  );
}
