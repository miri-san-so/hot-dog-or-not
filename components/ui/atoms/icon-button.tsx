import type { ReactNode } from "react";
import { Button, type ButtonProps } from "@/components/ui/atoms/button";
import { joinClassNames } from "@/components/ui/class-names";

/** Props for {@link IconButton}. */
export interface IconButtonProps extends Omit<ButtonProps, "children" | "aria-label"> {
  /** Accessible name. Required because the button shows only a glyph. */
  label: string;
  /** The glyph, usually an inline SVG. Hidden from assistive technology. */
  icon: ReactNode;
}

/**
 * Square button that shows only a glyph. The label is required and becomes its accessible name.
 *
 * @example
 * <IconButton label={COPY.close} icon={<CloseGlyph />} variant="quiet" onClick={handleClose} />
 *
 * @param props - Icon button props.
 * @returns The button.
 */
export function IconButton({ label, icon, className, ...rest }: IconButtonProps) {
  return (
    <Button {...rest} className={joinClassNames("icon-button", className)} aria-label={label}>
      <span className="icon-button__glyph" aria-hidden="true">
        {icon}
      </span>
    </Button>
  );
}
