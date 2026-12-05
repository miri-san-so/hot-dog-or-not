"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/atoms/button";
import { CalendarIcon } from "@/components/ui/atoms/icons";
import { Calendar } from "@/components/ui/molecules/calendar";
import { DATE_PICKER_GAP, DATE_PICKER_VIEWPORT_MARGIN, ISO_DATE_PATTERN } from "@/lib/constants";
import { formatDateTime, useT } from "@/lib/i18n";

/** Props for {@link DatePicker}. */
export interface DatePickerProps {
  /** The chosen day as "YYYY-MM-DD", or "" for none. */
  value: string;
  /** Called with the new day as "YYYY-MM-DD", or "" when cleared. */
  onChange: (value: string) => void;
  /** Earliest day that can be chosen ("YYYY-MM-DD"). */
  min?: string;
  /** Latest day that can be chosen ("YYYY-MM-DD"). */
  max?: string;
  /** Id of the trigger button, so a `<label htmlFor>` names and focuses it. */
  id?: string;
  /** Ids of the hint and error elements. */
  "aria-describedby"?: string;
  /** Accepted so a Field control can be spread on; a button has no invalid state, so it is not used. */
  "aria-invalid"?: boolean;
}

/**
 * Turn "YYYY-MM-DD" into a local date. Never uses `new Date(string)`, which reads the string as
 * UTC midnight and shows the previous day west of Greenwich.
 *
 * @param value - The ISO date string.
 * @returns The local date, or undefined for an empty or invalid string.
 */
export function parseIsoDate(value: string | undefined): Date | undefined {
  try {
    const match = ISO_DATE_PATTERN.exec(value ?? "");
    if (!match) {
      return undefined;
    }
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const date = new Date(year, month - 1, day);
    const isSameDay = date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
    return isSameDay ? date : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Turn a local date into "YYYY-MM-DD" with local getters (`toISOString` would shift the day).
 *
 * @param date - The local date.
 * @returns The ISO date string, or "" for no date.
 */
export function formatIsoDate(date: Date | undefined): string {
  try {
    if (!date) {
      return "";
    }
    const year = String(date.getFullYear()).padStart(4, "0");
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  } catch {
    return "";
  }
}

/**
 * Date picker molecule: a button that looks like a text input and opens a calendar in a native
 * popover (top layer, closes on Escape and on a click outside). Values are "YYYY-MM-DD" strings,
 * so it replaces `<input type="date">` without changing the state around it. Place it in a
 * `Field`: spread the control props and the label focuses the button.
 *
 * @example
 * <Field label="From">
 *   {(control) => <DatePicker {...control} value={from} max={until} onChange={setFrom} />}
 * </Field>
 *
 * @param props - Date picker props.
 * @returns The trigger and its popover.
 */
export function DatePicker({ value, onChange, min, max, id, "aria-describedby": describedBy }: DatePickerProps) {
  const translate = useT();
  const popoverId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const wasOpenOnPress = useRef(false);
  const [isOpen, setIsOpen] = useState(false);
  const [openCount, setOpenCount] = useState(0);
  const selected = parseIsoDate(value);

  useEffect(() => {
    const popover = popoverRef.current;
    if (!popover) {
      return undefined;
    }

    /**
     * Keep the open state in step with the popover, however it was closed (Escape, click outside).
     *
     * @param event - The popover's toggle event.
     */
    function handleToggle(event: Event): void {
      try {
        const open = (event as ToggleEvent).newState === "open";
        setIsOpen(open);
        if (open) {
          setOpenCount((count) => count + 1);
        }
      } catch {
        // The open state stays as it was.
      }
    }

    popover.addEventListener("toggle", handleToggle);
    return () => popover.removeEventListener("toggle", handleToggle);
  }, []);

  useEffect(() => {
    if (!isOpen) {
      return undefined;
    }

    /**
     * Close when the page scrolls or resizes: the popover is fixed and would drift from the trigger.
     *
     * @param event - The scroll or resize event.
     */
    function handleViewportChange(event: Event): void {
      try {
        if (event.target instanceof Node && popoverRef.current?.contains(event.target)) {
          return;
        }
        popoverRef.current?.hidePopover?.();
      } catch {
        // The popover stays open.
      }
    }

    window.addEventListener("scroll", handleViewportChange, true);
    window.addEventListener("resize", handleViewportChange);
    return () => {
      window.removeEventListener("scroll", handleViewportChange, true);
      window.removeEventListener("resize", handleViewportChange);
    };
  }, [isOpen]);

  /**
   * Place the open popover under the trigger, left edges aligned. It flips to right-aligned or
   * above when it would leave the viewport.
   */
  function positionPopover(): void {
    try {
      const trigger = triggerRef.current;
      const popover = popoverRef.current;
      if (!trigger || !popover) {
        return;
      }
      const anchor = trigger.getBoundingClientRect();
      const size = popover.getBoundingClientRect();
      const margin = DATE_PICKER_VIEWPORT_MARGIN;
      const fitsRight = anchor.left + size.width <= window.innerWidth - margin;
      const fitsBelow = anchor.bottom + DATE_PICKER_GAP + size.height <= window.innerHeight - margin;
      const fitsAbove = anchor.top - DATE_PICKER_GAP - size.height >= margin;
      const isAbove = !fitsBelow && fitsAbove;
      const rawLeft = fitsRight ? anchor.left : anchor.right - size.width;
      const left = Math.max(margin, rawLeft);
      const top = isAbove ? anchor.top - DATE_PICKER_GAP - size.height : anchor.bottom + DATE_PICKER_GAP;
      popover.style.left = `${left}px`;
      popover.style.top = `${Math.max(margin, top)}px`;
      popover.dataset.side = isAbove ? "top" : "bottom";
      popover.dataset.align = fitsRight ? "start" : "end";
    } catch {
      // The popover keeps its last position.
    }
  }

  /**
   * Remember whether the popover was open before this press: a click outside closes it first,
   * so the click that follows on the trigger must not reopen it.
   */
  function handleTriggerPointerDown(): void {
    try {
      wasOpenOnPress.current = Boolean(popoverRef.current?.matches(":popover-open"));
    } catch {
      wasOpenOnPress.current = false;
    }
  }

  /**
   * Open the popover, or close it when the press that just happened closed it already.
   */
  function handleTriggerClick(): void {
    try {
      const popover = popoverRef.current;
      const shouldSkip = wasOpenOnPress.current;
      wasOpenOnPress.current = false;
      if (!popover || shouldSkip) {
        return;
      }
      if (popover.matches(":popover-open")) {
        popover.hidePopover();
        return;
      }
      popover.showPopover();
      positionPopover();
    } catch {
      // The popover stays closed.
    }
  }

  /**
   * Choose the day, close the popover and give focus back to the trigger.
   *
   * @param date - The clicked day, or undefined when the chosen day was clicked again.
   */
  function handleSelect(date: Date | undefined): void {
    try {
      onChange?.(formatIsoDate(date));
      popoverRef.current?.hidePopover?.();
      triggerRef.current?.focus();
    } catch {
      // The value stays as it was.
    }
  }

  /**
   * Clear the date from the popover footer.
   */
  function handleClear(): void {
    try {
      handleSelect(undefined);
    } catch {
      // The value stays as it was.
    }
  }

  const label = selected ? formatDateTime(selected, { day: "numeric", month: "short", year: "numeric" }) : null;

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        id={id}
        className="field__input date-picker__trigger"
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        aria-controls={popoverId}
        aria-describedby={describedBy}
        onPointerDown={handleTriggerPointerDown}
        onClick={handleTriggerClick}
      >
        <span className={label ? "date-picker__value" : "date-picker__value date-picker__value--empty"}>
          {label ?? translate("datePicker.placeholder")}
        </span>
        <CalendarIcon className="date-picker__icon" />
      </button>
      <div
        ref={popoverRef}
        id={popoverId}
        popover="auto"
        role="dialog"
        aria-label={translate("datePicker.label")}
        className="date-picker__popover"
        data-side="bottom"
        data-align="start"
      >
        {openCount > 0 && (
          <>
            <Calendar
              key={openCount}
              selected={selected}
              onSelect={handleSelect}
              min={parseIsoDate(min)}
              max={parseIsoDate(max)}
              autoFocus
            />
            {selected && (
              <div className="date-picker__footer">
                <Button variant="quiet" size="small" onClick={handleClear}>
                  {translate("datePicker.clear")}
                </Button>
              </div>
            )}
          </>
        )}
      </div>
    </>
  );
}
