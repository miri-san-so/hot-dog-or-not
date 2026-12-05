import type { ReactNode } from "react";
import { joinClassNames } from "@/components/ui/class-names";

/** Heading level, which sets the element (h1 to h4) and the document outline. */
export type HeadingLevel = 1 | 2 | 3 | 4;

/** Visual size, chosen independently of the level. */
export type HeadingSize = "display" | "page" | "title" | "subtitle" | "body";

/** Props for {@link Heading}. */
export interface HeadingProps {
  /** Outline level. */
  level: HeadingLevel;
  /** Visual size. Defaults to "title". */
  size?: HeadingSize;
  /** Optional id, for aria-labelledby. */
  id?: string;
  /** Extra class names. */
  className?: string;
  /** Heading text. */
  children: ReactNode;
}

/** Element for each level. */
const HEADING_TAG = { 1: "h1", 2: "h2", 3: "h3", 4: "h4" } as const;

/**
 * Heading atom. Level and size are separate so the outline stays correct whatever it looks like.
 * Noto Sans carries the hierarchy through weight, size and tracking (semantic --type-* tokens).
 *
 * @example
 * <Heading level={2} size="title" id={titleId}>{COPY.displayTitle}</Heading>
 *
 * @param props - Heading props.
 * @returns The heading element.
 */
export function Heading({ level, size = "title", id, className, children }: HeadingProps) {
  const Tag = HEADING_TAG[level] ?? "h2";
  return (
    <Tag id={id} className={joinClassNames("heading", `heading--${size}`, className)}>
      {children}
    </Tag>
  );
}
