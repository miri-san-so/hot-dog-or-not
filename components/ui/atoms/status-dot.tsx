import type { ReactNode } from "react";
import { joinClassNames } from "@/components/ui/class-names";

/** What the dot reports. Never the only signal: the label always says it in words. */
export type StatusTone = "positive" | "negative" | "neutral" | "pending";

/** Props for {@link StatusDot}. */
export interface StatusDotProps {
  /** State, which sets the dot colour (positive = hot dog, negative = not hot dog, neutral = unsure, pending = checking). */
  tone: StatusTone;
  /** Required text shown next to the dot, so the state never depends on colour alone. */
  label: ReactNode;
  /** Extra class names. */
  className?: string;
}

/**
 * A small coloured marker followed by its text label, for a verdict or check state in a table
 * or list. The dot is decorative; the label carries the meaning.
 *
 * @example
 * <StatusDot tone="positive" label={translate("verdict.hot-dog")} />
 *
 * @param props - Status dot props.
 * @returns The labelled marker.
 */
export function StatusDot({ tone, label, className }: StatusDotProps) {
  return (
    <span className={joinClassNames("status-dot", className)} data-tone={tone}>
      <span className="status-dot__marker" aria-hidden="true" />
      <span className="status-dot__label">{label}</span>
    </span>
  );
}
