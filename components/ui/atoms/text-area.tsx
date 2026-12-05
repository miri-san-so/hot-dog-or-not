"use client";

import { useState, type ChangeEvent, type Ref, type TextareaHTMLAttributes } from "react";
import { joinClassNames } from "@/components/ui/class-names";

/** Props for {@link TextArea}. */
export interface TextAreaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  /** Shows a live "length / maxLength" count below the box. Needs maxLength. */
  showCount?: boolean;
  /** Formats the count for display and screen readers, for example from the i18n catalog. */
  formatCount?: (length: number, max: number) => string;
  /** React 19 ref to the textarea. */
  ref?: Ref<HTMLTextAreaElement>;
}

/**
 * Length of a textarea value of any shape.
 *
 * @param value - The value or default value.
 * @returns The number of characters.
 */
function valueLength(value: TextareaHTMLAttributes<HTMLTextAreaElement>["value"]): number {
  try {
    if (value === undefined || value === null) {
      return 0;
    }
    return String(value).length;
  } catch {
    return 0;
  }
}

/**
 * Multi-line text input (`.field__textarea`) with an optional character count. The count is
 * a polite live region so screen reader users hear it without losing their place.
 *
 * @example
 * <TextArea {...control} maxLength={280} showCount formatCount={formatCharacterCount} />
 *
 * @param props - Textarea props.
 * @returns The textarea, plus the count when enabled.
 */
export function TextArea({
  className,
  showCount = false,
  formatCount,
  maxLength,
  onChange,
  value,
  defaultValue,
  ref,
  ...rest
}: TextAreaProps) {
  const [uncontrolledLength, setUncontrolledLength] = useState(() => valueLength(defaultValue));
  const length = value !== undefined ? valueLength(value) : uncontrolledLength;
  const countVisible = showCount && typeof maxLength === "number";

  /**
   * Track the length for the count, then forward the change.
   *
   * @param event - Change event from the textarea.
   */
  function handleChange(event: ChangeEvent<HTMLTextAreaElement>): void {
    try {
      setUncontrolledLength(event?.target?.value?.length ?? 0);
      onChange?.(event);
    } catch {
      // The text still changes; only the count may lag.
    }
  }

  return (
    <>
      <textarea
        {...rest}
        ref={ref}
        className={joinClassNames("field__textarea", className)}
        maxLength={maxLength}
        value={value}
        defaultValue={defaultValue}
        onChange={handleChange}
      />
      {countVisible && (
        <p className="field__count" aria-live="polite" data-over={length > maxLength ? "true" : undefined}>
          {formatCount ? formatCount(length, maxLength) : `${length} / ${maxLength}`}
        </p>
      )}
    </>
  );
}
