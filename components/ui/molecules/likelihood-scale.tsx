import type { ReactNode } from "react";

/** Props for {@link LikelihoodScale}. */
export interface LikelihoodScaleProps {
  /** Position of the marker from 0 to 100; values outside are clamped. */
  percent: number;
  /** Label at the low end of the scale. */
  lowLabel: ReactNode;
  /** Label at the high end of the scale. */
  highLabel: ReactNode;
}

/**
 * Clamps a percentage to the 0..100 range.
 *
 * @param value - The raw percentage.
 * @returns The clamped value, or 0 when the input is not a finite number.
 */
function clampPercent(value: number): number {
  try {
    if (!Number.isFinite(value)) {
      return 0;
    }
    return Math.min(100, Math.max(0, value));
  } catch {
    return 0;
  }
}

/**
 * Decorative track with a marker showing how likely an outcome is.
 * Hidden from assistive technology; the verdict text carries the meaning.
 *
 * @example
 * <LikelihoodScale percent={72} lowLabel={copy.unlikely} highLabel={copy.likely} />
 */
export function LikelihoodScale({ percent, lowLabel, highLabel }: LikelihoodScaleProps) {
  const clamped = clampPercent(percent);
  return (
    <div className="scale" aria-hidden="true">
      <div className="scale__track">
        <div className="scale__fill" style={{ inlineSize: `${clamped}%` }} />
      </div>
      <div className="scale__ends">
        <span>{lowLabel}</span>
        <span>{highLabel}</span>
      </div>
    </div>
  );
}
