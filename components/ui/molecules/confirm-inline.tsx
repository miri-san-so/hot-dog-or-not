"use client";

import { useId } from "react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/atoms/button";

/** Props for {@link ConfirmInline}. */
export interface ConfirmInlineProps {
  /** The question or warning shown before the buttons. */
  prompt: ReactNode;
  /** Label of the confirm button. */
  confirmLabel: string;
  /** Label of the cancel button. */
  cancelLabel: string;
  /** Called when the person confirms. */
  onConfirm: () => void;
  /** Called when the person cancels. */
  onCancel: () => void;
  /** Styles the confirm button as dangerous. */
  destructive?: boolean;
  /** Extra class names appended to the group. */
  className?: string;
}

/**
 * Inline confirmation step that replaces a modal dialog.
 *
 * @example
 * <ConfirmInline
 *   prompt={copy.deletePrompt}
 *   confirmLabel={copy.delete}
 *   cancelLabel={copy.cancel}
 *   destructive
 *   onConfirm={remove}
 *   onCancel={close}
 * />
 */
export function ConfirmInline({
  prompt,
  confirmLabel,
  cancelLabel,
  onConfirm,
  onCancel,
  destructive,
  className,
}: ConfirmInlineProps) {
  const promptId = useId();
  const classes = className ? `confirm-inline ${className}` : "confirm-inline";
  return (
    <div className={classes} role="group" aria-labelledby={promptId}>
      <p className="confirm-inline__prompt" id={promptId}>
        {prompt}
      </p>
      <div className="confirm-inline__actions">
        <Button variant={destructive ? "danger" : "primary"} onClick={onConfirm}>
          {confirmLabel}
        </Button>
        <Button onClick={onCancel}>{cancelLabel}</Button>
      </div>
    </div>
  );
}
