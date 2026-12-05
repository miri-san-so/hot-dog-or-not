import type { InputHTMLAttributes, Ref } from "react";
import { joinClassNames } from "@/components/ui/class-names";

/** Props for {@link TextField}. */
export interface TextFieldProps extends InputHTMLAttributes<HTMLInputElement> {
  /** React 19 ref to the input. */
  ref?: Ref<HTMLInputElement>;
}

/**
 * Single line text input (`.field__input`). Font size stays at least 1rem so iOS does not zoom.
 * Use inside {@link Field} for the label, hint and error.
 *
 * @example
 * <TextField {...control} value={name} maxLength={40} onChange={handleNameChange} />
 *
 * @param props - Input props.
 * @returns The input.
 */
export function TextField({ className, type = "text", ref, ...rest }: TextFieldProps) {
  return <input {...rest} ref={ref} type={type} className={joinClassNames("field__input", className)} />;
}
