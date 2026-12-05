import type { CSSProperties } from "react";
import { joinClassNames } from "@/components/ui/class-names";

/** Props for {@link Skeleton}. */
export interface SkeletonProps {
  /** Shape: a line of text, a block (image, chart, card area) or a circle (avatar, dot). */
  shape?: "text" | "block" | "circle";
  /** Width as a CSS length or percentage, such as "60%" or "8rem". Defaults to the full width. */
  width?: string;
  /** Height as a CSS length in rem. Defaults to one line of text for "text", the full height otherwise. */
  height?: string;
  /** Extra class names, for sizes that come from a stylesheet. */
  className?: string;
}

/**
 * A placeholder for content that is still loading: a quiet block in the shape of what will
 * appear, with a soft sweep of light across it. It is decorative and hidden from screen readers;
 * the page says "Loading" once in a status region instead. Give it the same size as the real
 * content so nothing moves when the content arrives. The sweep stops under reduced motion.
 *
 * @example
 * <Skeleton shape="text" width="40%" />
 * <Skeleton shape="block" height="10rem" />
 *
 * @param props - Skeleton props.
 * @returns The placeholder.
 */
export function Skeleton({ shape = "text", width, height, className }: SkeletonProps) {
  const style: CSSProperties = {};
  if (width) {
    style.inlineSize = width;
  }
  if (height) {
    style.blockSize = height;
  }
  return <span className={joinClassNames("skeleton", `skeleton--${shape}`, className)} style={style} aria-hidden="true" />;
}
