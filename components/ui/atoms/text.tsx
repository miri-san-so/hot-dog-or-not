import type { ReactNode } from "react";
import { joinClassNames } from "@/components/ui/class-names";

/** Props for {@link Text}. */
export interface TextProps {
  /** Element to render. Defaults to "p". */
  as?: "p" | "span" | "div";
  /** Colour. Defaults to "default" (ink). */
  tone?: "default" | "muted";
  /** Size. Defaults to "body". */
  size?: "body" | "small";
  /** Weight. Defaults to "regular". */
  weight?: "regular" | "strong";
  /** Optional id, for aria-describedby. */
  id?: string;
  /** Extra class names. */
  className?: string;
  /** Text content. */
  children: ReactNode;
}

/**
 * Text atom for body copy: tone, size and weight from the semantic type tokens.
 *
 * @example
 * <Text tone="muted" size="small">{COPY.privacy}</Text>
 *
 * @param props - Text props.
 * @returns The text element.
 */
export function Text({
  as: Element = "p",
  tone = "default",
  size = "body",
  weight = "regular",
  id,
  className,
  children,
}: TextProps) {
  return (
    <Element
      id={id}
      className={
        joinClassNames(
          tone === "muted" && "text--muted",
          size === "small" && "text--small",
          weight === "strong" && "text--strong",
          className,
        ) || undefined
      }
    >
      {children}
    </Element>
  );
}
