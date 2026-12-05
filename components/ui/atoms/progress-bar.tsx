import { joinClassNames } from "@/components/ui/class-names";

/** Props for {@link ProgressBar}. */
export interface ProgressBarProps {
  /** Progress from 0 to 1. Leave out for an indeterminate bar. */
  value?: number;
  /** Accessible name. Without one the bar is decorative (aria-hidden), for when text nearby says the same. */
  label?: string;
  /** Extra class names. */
  className?: string;
}

/**
 * Clamp a fraction to 0..1, treating anything that is not a finite number as 0.
 *
 * @param value - The fraction.
 * @returns The clamped fraction.
 */
function clampFraction(value: number): number {
  try {
    if (!Number.isFinite(value)) {
      return 0;
    }
    return Math.min(1, Math.max(0, value));
  } catch {
    return 0;
  }
}

/**
 * Progress bar. Determinate (`.progress-bar`, fill scaled with transform) when `value` is given,
 * otherwise the indeterminate sliding bar (`.progress`), which pulses under reduced motion.
 *
 * @example
 * <ProgressBar />
 * <ProgressBar value={finished / total} label={progressText} />
 *
 * @param props - Progress bar props.
 * @returns The bar.
 */
export function ProgressBar({ value, label, className }: ProgressBarProps) {
  const a11y = label
    ? { role: "progressbar" as const, "aria-label": label }
    : { "aria-hidden": true as const };

  if (value === undefined) {
    return <div {...a11y} className={joinClassNames("progress", className)} />;
  }

  const fraction = clampFraction(value);
  return (
    <div
      {...a11y}
      className={joinClassNames("progress-bar", className)}
      aria-valuemin={label ? 0 : undefined}
      aria-valuemax={label ? 100 : undefined}
      aria-valuenow={label ? Math.round(fraction * 100) : undefined}
    >
      <div className="progress-bar__fill" style={{ transform: `scaleX(${fraction})` }} />
    </div>
  );
}
