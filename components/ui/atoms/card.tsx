import type { HTMLAttributes, ReactNode } from "react";
import { joinClassNames } from "@/components/ui/class-names";

/** Props for {@link Card}. */
export interface CardProps extends HTMLAttributes<HTMLElement> {
  /** Element to render. Defaults to "section"; give it aria-labelledby pointing at its heading. */
  as?: "section" | "article" | "div";
  /** Adds the standard inner padding. Defaults to true. */
  padded?: boolean;
  /** Uses the sunken surface (for the upload band and similar). */
  sunken?: boolean;
  /** Card content. */
  children?: ReactNode;
}

/**
 * Dashboard card: a bordered, rounded surface (`.card`) sized by the component tokens
 * --card-radius and --card-padding.
 *
 * @example
 * <Card aria-labelledby={titleId}>
 *   <Heading level={2} size="subtitle" id={titleId}>{translate("home.classifications")}</Heading>
 * </Card>
 *
 * @param props - Card props.
 * @returns The card.
 */
export function Card({ as: Element = "section", padded = true, sunken = false, className, children, ...rest }: CardProps) {
  return (
    <Element
      {...rest}
      className={joinClassNames("card", padded && "card--padded", sunken && "card--sunken", className)}
    >
      {children}
    </Element>
  );
}
