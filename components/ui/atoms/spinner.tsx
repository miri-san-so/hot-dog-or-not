import { joinClassNames } from "@/components/ui/class-names";
import { VisuallyHidden } from "@/components/ui/atoms/visually-hidden";

/** Props for {@link Spinner}. */
export interface SpinnerProps {
  /** Announced text. Leave out when the surrounding control already says it is busy. */
  label?: string;
  /** Extra class names. */
  className?: string;
}

/**
 * Spinner atom: a small rotating ring in the current text colour. Pulses instead of rotating
 * when reduced motion is on.
 *
 * @example
 * <Spinner />
 * <Spinner label={COPY.checking} />
 *
 * @param props - Spinner props.
 * @returns The spinner.
 */
export function Spinner({ label, className }: SpinnerProps) {
  if (!label) {
    return <span className={joinClassNames("spinner", className)} aria-hidden="true" />;
  }
  return (
    <span role="status">
      <span className={joinClassNames("spinner", className)} aria-hidden="true" />
      <VisuallyHidden>{label}</VisuallyHidden>
    </span>
  );
}
