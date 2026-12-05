"use client";

import { TourIcon } from "@/components/ui/atoms/icons";
import { requestTour } from "@/components/organisms/tour/tour-store";
import { TOUR_TRIGGER_ATTRIBUTE } from "@/components/organisms/tour/tour-steps";
import { useT } from "@/lib/i18n";

/** Props for {@link TourButton}. */
interface TourButtonProps {
  /** Show the label only as a tooltip and accessible name (the collapsed rail). */
  isRail?: boolean;
  /** Called before the tour starts, so the mobile drawer can close first. */
  onBeforeStart?: () => void;
}

/**
 * The "Take tour" entry in the sidebar and drawer footer. Looks like a nav link but is a button,
 * because it starts something instead of going somewhere.
 *
 * @param props - Rail state and the before-start hook.
 * @returns The button.
 */
export function TourButton({ isRail = false, onBeforeStart }: TourButtonProps) {
  const translate = useT();
  const label = translate("tour.start");

  /**
   * Close the drawer if the button is in it, then start the tour.
   */
  function handleClick(): void {
    try {
      onBeforeStart?.();
      requestTour();
    } catch {
      // The tour does not start.
    }
  }

  return (
    <button
      type="button"
      className="nav__link nav__link--button"
      {...{ [TOUR_TRIGGER_ATTRIBUTE]: "" }}
      title={isRail ? label : undefined}
      onClick={handleClick}
    >
      <TourIcon className="nav__icon" />
      <span className="nav__label">{label}</span>
    </button>
  );
}
