"use client";

import type { ReactNode } from "react";
import { Button } from "@/components/ui/atoms/button";

/** Props for {@link ErrorState}. */
export interface ErrorStateProps {
  /** The error message shown to the person. */
  message: ReactNode;
  /** Label of the retry button; the button shows only when this and onRetry are set. */
  retryLabel?: string;
  /** Called when the retry button is pressed. */
  onRetry?: () => void;
  /** Live region role; "alert" interrupts, "status" is polite. Defaults to "alert". */
  role?: "alert" | "status";
  /** Extra class names appended to the state. */
  className?: string;
}

/**
 * Error message with an optional retry action.
 *
 * @example
 * <ErrorState message={copy.failed} retryLabel={copy.retry} onRetry={reload} />
 */
export function ErrorState({
  message,
  retryLabel,
  onRetry,
  role = "alert",
  className,
}: ErrorStateProps) {
  const classes = className ? `error-state ${className}` : "error-state";
  const showRetry = Boolean(onRetry && retryLabel);
  return (
    <div className={classes} role={role}>
      <p className="error-state__message">{message}</p>
      {showRetry ? (
        <Button size="small" onClick={onRetry}>
          {retryLabel}
        </Button>
      ) : null}
    </div>
  );
}
