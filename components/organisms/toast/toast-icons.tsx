import type { ReactNode } from "react";
import type { Translate } from "@/lib/i18n";

/** Props for {@link StatusIcon}. */
interface StatusIconProps {
  /** Words for the state, read by screen readers before the message. */
  label: string;
  /** SVG shapes drawn on a 20 by 20 grid. */
  children: ReactNode;
}

/**
 * A toast state icon. The shape tells the states apart without colour, and the hidden label says
 * the state in words for screen readers.
 *
 * @param props - Label and shapes.
 * @returns The icon.
 */
function StatusIcon({ label, children }: StatusIconProps) {
  return (
    <>
      <svg className="toast__glyph" viewBox="0 0 20 20" aria-hidden="true" focusable="false">
        {children}
      </svg>
      <span className="visually-hidden">{label}</span>
    </>
  );
}

/**
 * Icons for each toast state, passed to Sonner's `icons` prop. Drawn in currentColor.
 * Built per locale so the hidden state words are translated.
 *
 * @param translate - Translate function for the active locale.
 * @returns Icons keyed by toast state, plus the close icon.
 */
export function createToastIcons(translate: Translate) {
  return {
  success: (
    <StatusIcon label={translate("toastStatusSuccess")}>
      <circle cx="10" cy="10" r="8.25" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <path d="m6.5 10.25 2.25 2.25 4.75-5" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
    </StatusIcon>
  ),
  error: (
    <StatusIcon label={translate("toastStatusError")}>
      <circle cx="10" cy="10" r="8.25" fill="currentColor" />
      <path d="M10 5.75v5" stroke="var(--surface)" strokeWidth="1.75" strokeLinecap="round" />
      <circle cx="10" cy="13.75" r="1.05" fill="var(--surface)" />
    </StatusIcon>
  ),
  warning: (
    <StatusIcon label={translate("toastStatusWarning")}>
      <path d="M10 2.75 18 16.75H2Z" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M10 7.75v4" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
      <circle cx="10" cy="14.25" r="0.95" fill="currentColor" />
    </StatusIcon>
  ),
  info: (
    <StatusIcon label={translate("toastStatusInfo")}>
      <circle cx="10" cy="10" r="8.25" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <path d="M10 9v5" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
      <circle cx="10" cy="6.25" r="1.05" fill="currentColor" />
    </StatusIcon>
  ),
  loading: (
    <StatusIcon label={translate("toastStatusLoading")}>
      <circle cx="10" cy="10" r="7.5" fill="none" stroke="currentColor" strokeOpacity="0.25" strokeWidth="2" />
      <path className="toast__spinner" d="M10 2.5a7.5 7.5 0 0 1 7.5 7.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </StatusIcon>
  ),
  close: (
    <svg className="toast__close-glyph" viewBox="0 0 20 20" aria-hidden="true" focusable="false">
      <path d="m5.5 5.5 9 9m0-9-9 9" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
    </svg>
  ),
  };
}
