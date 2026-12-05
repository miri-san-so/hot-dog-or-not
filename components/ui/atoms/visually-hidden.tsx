import type { ReactNode } from "react";

/** Props for {@link VisuallyHidden}. */
export interface VisuallyHiddenProps {
  /** Element to render. Defaults to "span". */
  as?: "span" | "div";
  /** Optional id, for aria-describedby and similar. */
  id?: string;
  /** Content read by assistive technology only. */
  children: ReactNode;
}

/**
 * Content that screen readers announce but that takes no visual space (`.visually-hidden`).
 *
 * @example
 * <VisuallyHidden>{COPY.opensInDialog}</VisuallyHidden>
 *
 * @param props - Visually hidden props.
 * @returns The hidden element.
 */
export function VisuallyHidden({ as: Element = "span", id, children }: VisuallyHiddenProps) {
  return (
    <Element id={id} className="visually-hidden">
      {children}
    </Element>
  );
}
