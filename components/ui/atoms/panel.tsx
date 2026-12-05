import type { HTMLAttributes, ReactNode } from "react";
import { joinClassNames } from "@/components/ui/class-names";

/** Props for {@link Panel}. */
export interface PanelProps extends HTMLAttributes<HTMLElement> {
  /** Element to render. Defaults to "div"; use "section" with an aria-label or aria-labelledby. */
  as?: "div" | "section" | "article" | "aside";
  /** Adds the standard inner padding. */
  padded?: boolean;
  /** Uses the sunken surface colour. */
  sunken?: boolean;
  /** Panel content. */
  children?: ReactNode;
}

/**
 * Panel (surface) atom: bordered, rounded container on the surface colour (`.panel`).
 *
 * @example
 * <Panel as="section" aria-labelledby={titleId} padded>...</Panel>
 *
 * @param props - Panel props.
 * @returns The panel.
 */
export function Panel({ as: Element = "div", padded = false, sunken = false, className, children, ...rest }: PanelProps) {
  return (
    <Element
      {...rest}
      className={joinClassNames("panel", padded && "panel--padded", sunken && "panel--sunken", className)}
    >
      {children}
    </Element>
  );
}
