import { useId, type ReactNode } from "react";

/** Accessibility props a {@link Field} hands to its control. Spread them onto the input. */
export interface FieldControlProps {
  /** Id that the label points at. */
  id: string;
  /** Ids of the hint and error, space separated. */
  "aria-describedby": string;
  /** True while an error is shown. */
  "aria-invalid": boolean | undefined;
}

/** Props for {@link Field}. */
export interface FieldProps {
  /** Visible label text. */
  label: ReactNode;
  /** Help text below the control. */
  hint?: ReactNode;
  /** Error text. The error element is always rendered (empty when valid) so it works as a live region. */
  error?: ReactNode;
  /** Renders the control with the wiring props. */
  children: (control: FieldControlProps) => ReactNode;
  /** Optional fixed id for the control; one is generated otherwise. */
  controlId?: string;
}

/**
 * Field atom: label, control, hint and error, with ids wired up (`label[for]`,
 * `aria-describedby`, `aria-invalid`). Renders the shared `.field` classes.
 *
 * @example
 * <Field label={COPY.brandName} hint={COPY.brandNameHint} error={nameError}>
 *   {(control) => <TextField {...control} value={name} onChange={handleNameChange} />}
 * </Field>
 *
 * @param props - Field props.
 * @returns The field.
 */
export function Field({ label, hint, error, children, controlId }: FieldProps) {
  const generatedId = useId();
  const id = controlId ?? generatedId;
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const hasError = Boolean(error);
  const describedBy = [hint ? hintId : null, errorId].filter(Boolean).join(" ");

  return (
    <div className="field">
      <label htmlFor={id} className="field__label">
        {label}
      </label>
      {children({ id, "aria-describedby": describedBy, "aria-invalid": hasError ? true : undefined })}
      {hint && (
        <p id={hintId} className="field__hint">
          {hint}
        </p>
      )}
      <p id={errorId} className="field__error" role="alert">
        {error}
      </p>
    </div>
  );
}
