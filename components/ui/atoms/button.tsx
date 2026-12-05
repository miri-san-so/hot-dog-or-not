"use client";

import type { ButtonHTMLAttributes, MouseEvent, Ref } from "react";
import { joinClassNames } from "@/components/ui/class-names";
import { Spinner } from "@/components/ui/atoms/spinner";

/** Visual weight of a button. */
export type ButtonVariant = "default" | "primary" | "quiet" | "danger";

/** Button size. Both keep the 2.75rem touch target; small only tightens the padding. */
export type ButtonSize = "medium" | "small";

/** Props for {@link Button}. */
export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** Visual weight. Defaults to "default". */
  variant?: ButtonVariant;
  /** Size. Defaults to "medium". */
  size?: ButtonSize;
  /** Shows a spinner, sets aria-busy, and blocks activation while true. */
  loading?: boolean;
  /** React 19 ref, passed as a normal prop. */
  ref?: Ref<HTMLButtonElement>;
}

/** Class for each variant; the default variant adds none. */
const VARIANT_CLASS: Record<ButtonVariant, string | null> = {
  default: null,
  primary: "button--primary",
  quiet: "button--quiet",
  danger: "button--danger",
};

/**
 * Button atom. Renders the shared `.button` class so it matches legacy markup.
 *
 * Disabled and loading states use `aria-disabled="true"` rather than the native `disabled`
 * attribute: the button stays in the tab order and screen readers still announce it (with its
 * label, so people learn why nothing happens), whereas a natively disabled button vanishes from
 * keyboard navigation. Activation is blocked here instead, including form submission.
 *
 * @example
 * <Button variant="primary" onClick={handleChoose}>{COPY.choosePhoto}</Button>
 * <Button loading={isSaving}>{COPY.save}</Button>
 *
 * @param props - Button props.
 * @returns The button element.
 */
export function Button({
  variant = "default",
  size = "medium",
  loading = false,
  disabled = false,
  type = "button",
  className,
  onClick,
  children,
  ref,
  ...rest
}: ButtonProps) {
  const isBlocked = disabled || loading;

  /**
   * Forward the click unless the button is disabled or loading.
   *
   * @param event - Click event from the button.
   */
  function handleClick(event: MouseEvent<HTMLButtonElement>): void {
    try {
      if (isBlocked) {
        event?.preventDefault?.();
        return;
      }
      onClick?.(event);
    } catch {
      // A failing handler leaves the button usable.
    }
  }

  return (
    <button
      {...rest}
      ref={ref}
      type={type}
      className={joinClassNames("button", VARIANT_CLASS[variant], size === "small" && "button--small", className)}
      aria-disabled={isBlocked ? true : undefined}
      aria-busy={loading ? true : undefined}
      onClick={handleClick}
    >
      {loading && <Spinner className="button__spinner" />}
      {children}
    </button>
  );
}
