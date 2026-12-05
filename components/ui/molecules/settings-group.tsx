import { useId, type ReactNode } from "react";

/** Props for {@link SettingsGroup}. */
export interface SettingsGroupProps {
  /** Visible group title; it also names the group for screen readers. */
  legend: ReactNode;
  /** The controls that belong to the group. */
  children: ReactNode;
  /** Extra class names appended to the group. */
  className?: string;
}

/**
 * A labelled group of related settings controls: the title on the left and the controls on the
 * right (stacked when the card is narrow). Rendered as `role="group"` named by its visible title,
 * so it lays out as a row, which a fieldset legend cannot.
 *
 * @example
 * <SettingsGroup legend={copy.theme}>
 *   <SegmentedControl ... />
 * </SettingsGroup>
 */
export function SettingsGroup({ legend, children, className }: SettingsGroupProps) {
  const legendId = useId();
  const classes = className ? `settings__group ${className}` : "settings__group";
  return (
    <div className={classes} role="group" aria-labelledby={legendId}>
      <span id={legendId} className="settings__legend">
        {legend}
      </span>
      {children}
    </div>
  );
}
