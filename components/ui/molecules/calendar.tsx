"use client";

import { DayPicker, type ChevronProps, type ClassNames, type DayPickerLocale } from "react-day-picker";
import { de } from "react-day-picker/locale/de";
import { enGB } from "react-day-picker/locale/en-GB";
import { it } from "react-day-picker/locale/it";
import { ChevronIcon } from "@/components/ui/atoms/icons";
import { useLocale, type Locale } from "@/lib/i18n";

/** react-day-picker locale per app locale: month and weekday names, first weekday and aria labels. */
const DAY_PICKER_LOCALES: Readonly<Record<Locale, DayPickerLocale>> = { en: enGB, de, it };

/** Class names the project's own CSS (app/styles/molecules/calendar.css) styles. */
const CALENDAR_CLASS_NAMES: Partial<ClassNames> = {
  root: "calendar",
  months: "calendar__months",
  month: "calendar__month",
  month_caption: "calendar__caption",
  caption_label: "calendar__caption-label",
  nav: "calendar__nav",
  button_previous: "calendar__nav-button",
  button_next: "calendar__nav-button",
  chevron: "calendar__chevron",
  month_grid: "calendar__grid",
  weekdays: "calendar__weekdays",
  weekday: "calendar__weekday",
  weeks: "calendar__weeks",
  week: "calendar__week",
  day: "calendar__day",
  day_button: "calendar__day-button",
  selected: "calendar__day--selected",
  today: "calendar__day--today",
  outside: "calendar__day--outside",
  disabled: "calendar__day--disabled",
  hidden: "calendar__day--hidden",
};

/** Props for {@link Calendar}. */
export interface CalendarProps {
  /** The chosen day, as a local date. */
  selected?: Date;
  /** Called with the clicked day, or undefined when the selected day is clicked again. */
  onSelect: (date: Date | undefined) => void;
  /** Earliest day that can be chosen; earlier days are disabled. */
  min?: Date;
  /** Latest day that can be chosen; later days are disabled. */
  max?: Date;
  /** Month shown first. Defaults to the selected day's month, else the current month. */
  defaultMonth?: Date;
  /** Moves focus into the grid on mount (the selected day, else today). */
  autoFocus?: boolean;
}

/**
 * Chevron for the month buttons: the app's own icon, turned with CSS (see calendar.css).
 *
 * @param props - Props from react-day-picker; only the orientation and class name are used.
 * @returns The icon.
 */
function CalendarChevron({ className, orientation }: ChevronProps) {
  let classes = "calendar__chevron";
  try {
    classes = `${className ?? ""} calendar__chevron--${orientation ?? "down"}`.trim();
  } catch {
    // The icon keeps the base class.
  }
  return <ChevronIcon className={classes} />;
}

/**
 * Calendar molecule: a month grid for choosing one day. A thin wrapper around react-day-picker
 * (the library behind shadcn/ui's Calendar) in single mode, styled with the app's own CSS
 * instead of the library's stylesheet. Month and weekday names, the first weekday and the
 * screen reader labels follow the active locale.
 *
 * @example
 * <Calendar selected={day} onSelect={setDay} max={new Date()} />
 *
 * @param props - Calendar props.
 * @returns The calendar.
 */
export function Calendar({ selected, onSelect, min, max, defaultMonth, autoFocus }: CalendarProps) {
  const locale = useLocale();

  /**
   * Pass the clicked day on.
   *
   * @param date - The day, or undefined when the selected day was clicked again.
   */
  function handleSelect(date: Date | undefined): void {
    try {
      onSelect?.(date);
    } catch {
      // The selection stays as it was.
    }
  }

  /**
   * Days outside the allowed range.
   *
   * @returns Matchers for react-day-picker's disabled prop.
   */
  function getDisabledDays() {
    try {
      const matchers = [];
      if (min) {
        matchers.push({ before: min });
      }
      if (max) {
        matchers.push({ after: max });
      }
      return matchers;
    } catch {
      return [];
    }
  }

  return (
    <DayPicker
      mode="single"
      selected={selected}
      onSelect={handleSelect}
      defaultMonth={defaultMonth ?? selected}
      disabled={getDisabledDays()}
      locale={DAY_PICKER_LOCALES[locale] ?? enGB}
      classNames={CALENDAR_CLASS_NAMES}
      components={{ Chevron: CalendarChevron }}
      autoFocus={autoFocus}
      showOutsideDays
      fixedWeeks
      animate={false}
    />
  );
}
