import type { ReactNode, Ref, SelectHTMLAttributes } from "react";
import { joinClassNames } from "@/components/ui/class-names";

/** One option of a {@link Select}. */
export interface SelectOption {
  /** Submitted value. */
  value: string;
  /** Visible label. */
  label: ReactNode;
}

/** Props for {@link Select}. */
export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  /** The options. Children are rendered after them if given. */
  options?: readonly SelectOption[];
  /** React 19 ref to the select. */
  ref?: Ref<HTMLSelectElement>;
}

/**
 * Native select (`.field__select`), so the platform picker, keyboard and screen reader support
 * come for free. Use inside {@link Field}.
 *
 * @example
 * <Select {...control} value={locale} options={LOCALE_OPTIONS} onChange={handleLocaleChange} />
 *
 * @param props - Select props.
 * @returns The select.
 */
export function Select({ className, options, children, ref, ...rest }: SelectProps) {
  return (
    <select {...rest} ref={ref} className={joinClassNames("field__select", className)}>
      {options?.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
      {children}
    </select>
  );
}
