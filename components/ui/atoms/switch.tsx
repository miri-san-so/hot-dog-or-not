import type { InputHTMLAttributes, ReactNode, Ref } from "react";
import { joinClassNames } from "@/components/ui/class-names";

/** Props for {@link Switch}. */
export interface SwitchProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "role"> {
  /** Visible label; clicking it toggles the switch. */
  label: ReactNode;
  /** React 19 ref to the checkbox. */
  ref?: Ref<HTMLInputElement>;
}

/**
 * On/off switch: a native checkbox with `role="switch"` inside a full-width `.switch` label row,
 * so the whole row is the touch target and the state is announced as on or off.
 *
 * @example
 * <Switch label={COPY.reduceMotion} checked={reduceMotion} onChange={handleMotionChange} />
 *
 * @param props - Switch props.
 * @returns The labelled switch.
 */
export function Switch({ label, className, ref, ...rest }: SwitchProps) {
  return (
    <label className={joinClassNames("switch", className)}>
      {label}
      <input {...rest} ref={ref} type="checkbox" role="switch" />
    </label>
  );
}
