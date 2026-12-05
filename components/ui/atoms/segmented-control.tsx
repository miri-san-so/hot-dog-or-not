"use client";

import type { ChangeEvent, ReactNode } from "react";
import { joinClassNames } from "@/components/ui/class-names";

/** One option of a {@link SegmentedControl}. */
export interface SegmentedOption<Value extends string> {
  /** Value reported on change. */
  value: Value;
  /** Visible label. Long labels wrap onto more lines instead of clipping. */
  label: ReactNode;
  /** Language of the label when it differs from the page (for example a language picker). */
  lang?: string;
}

/** Props for {@link SegmentedControl}. */
export interface SegmentedControlProps<Value extends string> {
  /** Radio group name, unique on the page. */
  name: string;
  /** The selected value, or undefined for no selection yet. */
  value: Value | undefined;
  /** The options, in display order. */
  options: readonly SegmentedOption<Value>[];
  /** Called with the newly selected value. */
  onChange: (value: Value) => void;
  /** Id of the element that labels the group (for example a fieldset legend's id). */
  labelledBy?: string;
  /** Accessible name when there is no visible label element. */
  label?: string;
  /** Extra class names. */
  className?: string;
}

/**
 * Single choice from a few options, drawn as joined segments (`.segmented`). Built on native
 * radio buttons sharing a name, so arrow keys move the selection and screen readers announce
 * "1 of 3". Options share a row and wrap when longer labels no longer fit.
 * Place it inside a `SettingsGroup` (a labelled `role="group"`, which names the group), or pass
 * `labelledBy` or `label`, which adds `role="radiogroup"` with that name.
 *
 * @example
 * <SegmentedControl name="theme" value={theme} options={THEME_OPTIONS} onChange={setTheme} />
 *
 * @param props - Segmented control props.
 * @returns The radio group.
 */
export function SegmentedControl<Value extends string>({
  name,
  value,
  options,
  onChange,
  labelledBy,
  label,
  className,
}: SegmentedControlProps<Value>) {
  /**
   * Report the option that was picked.
   *
   * @param event - Change event from one of the radios.
   */
  function handleChange(event: ChangeEvent<HTMLInputElement>): void {
    try {
      const picked = options?.find((option) => option?.value === event?.target?.value);
      if (picked) {
        onChange?.(picked.value);
      }
    } catch {
      // The previous selection stays.
    }
  }

  const isNamed = Boolean(labelledBy || label);

  return (
    <div
      className={joinClassNames("segmented", className)}
      role={isNamed ? "radiogroup" : undefined}
      aria-labelledby={labelledBy}
      aria-label={labelledBy ? undefined : label}
    >
      {options?.map((option) => (
        <label key={option.value} lang={option.lang}>
          <input
            type="radio"
            name={name}
            value={option.value}
            checked={value === option.value}
            onChange={handleChange}
          />
          {option.label}
        </label>
      ))}
    </div>
  );
}
