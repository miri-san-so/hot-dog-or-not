import type { ReactNode } from "react";

/** Props for {@link Stat}. */
export interface StatProps {
  /** Short name of the measurement. */
  label: ReactNode;
  /** The measured value. */
  value: ReactNode;
  /** Optional explanatory line below the value. */
  context?: ReactNode;
  /** Extra class names appended to the stat. */
  className?: string;
}

/**
 * A labelled figure with optional context.
 *
 * @example
 * <Stat label={copy.today} value="12" context={copy.sinceMidnight} />
 */
export function Stat({ label, value, context, className }: StatProps) {
  const classes = className ? `stat ${className}` : "stat";
  return (
    <div className={classes}>
      <span className="stat__label">{label}</span>
      <span className="stat__value">{value}</span>
      {context ? <span className="stat__context">{context}</span> : null}
    </div>
  );
}
