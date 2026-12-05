"use client";

import { usePathname, useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type KeyboardEvent,
} from "react";
import { createPortal } from "react-dom";
import { Button } from "@/components/ui";
import {
  endTour,
  getServerTourSnapshot,
  getTourSnapshot,
  nextTourStep,
  openTour,
  previousTourStep,
  subscribeToTour,
} from "@/components/organisms/tour/tour-store";
import {
  TOUR_CARD_GAP,
  TOUR_HOME_ROUTE,
  TOUR_MOVE_MS,
  TOUR_READY_INTERVAL_MS,
  TOUR_READY_MAX_ATTEMPTS,
  TOUR_SPOTLIGHT_PADDING,
  TOUR_VIEWPORT_MARGIN,
  areHomeTargetsReady,
  findTourTarget,
  findTourTrigger,
  getAvailableTourStepIds,
  getTourStep,
  type TourStep,
} from "@/components/organisms/tour/tour-steps";
import { withMockParam } from "@/lib/dashboard-data";
import { useT } from "@/lib/i18n";

/** A box in viewport coordinates. */
interface Box {
  /** Distance from the viewport's left edge. */
  left: number;
  /** Distance from the viewport's top edge. */
  top: number;
  /** Width. */
  width: number;
  /** Height. */
  height: number;
}

/** Where the highlight and the card go for the current step. */
interface TourLayout {
  /** The cut-out around the target. */
  spotlight: Box;
  /** The card's top left corner. */
  card: { left: number; top: number };
}

/** Which side of the highlight the card sits on. */
type Side = "bottom" | "right" | "top" | "left";

/**
 * Keep a number between two limits. When the limits cross, the lower one wins.
 *
 * @param value - The number.
 * @param low - Lowest allowed.
 * @param high - Highest allowed.
 * @returns The limited number.
 */
function clamp(value: number, low: number, high: number): number {
  try {
    return Math.max(low, Math.min(value, high));
  } catch {
    return low;
  }
}

/**
 * Whether the person asked for less motion (system setting or the app's own setting).
 *
 * @returns True when movement should be skipped.
 */
function prefersReducedMotion(): boolean {
  try {
    return (
      window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches === true ||
      document?.documentElement?.getAttribute("data-motion") === "reduce"
    );
  } catch {
    return false;
  }
}

/**
 * Scroll the target into the middle of the viewport when it is not fully on screen. Smooth only
 * when motion is allowed.
 *
 * @param target - The element the step points at.
 */
function scrollTargetIntoView(target: HTMLElement): void {
  try {
    const rect = target?.getBoundingClientRect?.();
    if (!rect || (rect.top >= 0 && rect.bottom <= window.innerHeight)) {
      return;
    }
    target.scrollIntoView({ block: "center", behavior: prefersReducedMotion() ? "auto" : "smooth" });
  } catch {
    // The target stays where it is.
  }
}

/**
 * Work out the cut-out around a target and a spot for the card beside it. The card prefers below
 * (or to the right for navigation links) and flips to the first side where it fits whole.
 *
 * @param step - The current step.
 * @param card - The card element, for its size.
 * @returns The layout, or null when the target is not on screen.
 */
function computeLayout(step: TourStep, card: HTMLElement | null): TourLayout | null {
  try {
    const target = findTourTarget(step);
    if (!target || !card) {
      return null;
    }
    const rect = target.getBoundingClientRect();
    const viewportWidth = document.documentElement.clientWidth;
    const viewportHeight = window.innerHeight;
    const left = Math.max(rect.left - TOUR_SPOTLIGHT_PADDING, 0);
    const top = Math.max(rect.top - TOUR_SPOTLIGHT_PADDING, 0);
    const right = Math.min(rect.right + TOUR_SPOTLIGHT_PADDING, viewportWidth);
    const bottom = Math.min(rect.bottom + TOUR_SPOTLIGHT_PADDING, viewportHeight);
    const spotlight: Box = { left, top, width: Math.max(right - left, 0), height: Math.max(bottom - top, 0) };

    const cardWidth = card.offsetWidth;
    const cardHeight = card.offsetHeight;
    const margin = TOUR_VIEWPORT_MARGIN;
    const maxLeft = viewportWidth - cardWidth - margin;
    const maxTop = viewportHeight - cardHeight - margin;
    const places: Record<Side, { left: number; top: number }> = {
      bottom: { left: clamp(left, margin, maxLeft), top: bottom + TOUR_CARD_GAP },
      right: { left: right + TOUR_CARD_GAP, top: clamp(top, margin, maxTop) },
      top: { left: clamp(left, margin, maxLeft), top: top - TOUR_CARD_GAP - cardHeight },
      left: { left: left - TOUR_CARD_GAP - cardWidth, top: clamp(top, margin, maxTop) },
    };
    const order: Side[] =
      step.kind === "nav" ? ["right", "bottom", "top", "left"] : ["bottom", "right", "top", "left"];
    const fitting = order.find((side) => {
      const place = places[side];
      return place.left >= margin && place.top >= margin && place.left <= maxLeft && place.top <= maxTop;
    });
    if (fitting) {
      return { spotlight, card: places[fitting] };
    }
    // Nothing fits whole (a target as tall as the screen): sit on the roomier side, kept on screen.
    const roomBelow = viewportHeight - bottom;
    const fallback = roomBelow >= top ? places.bottom : places.top;
    return { spotlight, card: { left: fallback.left, top: clamp(fallback.top, margin, maxTop) } };
  } catch {
    return null;
  }
}

/**
 * Move focus back to the "Take tour" button (or the menu button on narrow screens).
 */
function returnFocusToTrigger(): void {
  try {
    findTourTrigger()?.focus?.();
  } catch {
    // Focus stays where it is.
  }
}

/**
 * The open tour: spotlight, card, and the keyboard and focus behaviour. Mounted only while a
 * step is showing, so its layout state starts fresh on every run.
 *
 * @returns The portal with the tour.
 */
function TourOpen() {
  const translate = useT();
  const snapshot = useSyncExternalStore(subscribeToTour, getTourSnapshot, getServerTourSnapshot);
  const titleId = useId();
  const bodyId = useId();
  const cardRef = useRef<HTMLDivElement>(null);
  const nextRef = useRef<HTMLButtonElement>(null);
  const previousStepIdRef = useRef<string | undefined>(undefined);
  const [layout, setLayout] = useState<TourLayout | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  const stepId = snapshot.stepIds[snapshot.index];
  const step = getTourStep(stepId);
  const total = snapshot.stepIds.length;
  const isFirst = snapshot.index === 0;
  const isLast = snapshot.index >= total - 1;

  /**
   * Measure the target and place the highlight and the card.
   */
  const updateLayout = useCallback((): void => {
    try {
      if (step) {
        setLayout(computeLayout(step, cardRef.current));
      }
    } catch {
      // The highlight stays where it was.
    }
  }, [step]);

  /**
   * End the tour and give focus back to the entry point.
   */
  function finish(): void {
    try {
      endTour();
      window.requestAnimationFrame(returnFocusToTrigger);
    } catch {
      // The tour is already closed.
    }
  }

  /**
   * Go to the next step, or finish after the last one.
   */
  function handleNext(): void {
    try {
      if (isLast) {
        finish();
        return;
      }
      nextTourStep();
    } catch {
      // The tour stays on this step.
    }
  }

  /**
   * Arrow keys move between steps while focus is in the card.
   *
   * @param event - Key event from the card.
   */
  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>): void {
    try {
      if (event.key === "ArrowRight") {
        event.preventDefault();
        handleNext();
      } else if (event.key === "ArrowLeft") {
        event.preventDefault();
        previousTourStep();
      }
    } catch {
      // The tour stays on this step.
    }
  }

  // New step: scroll to it, move to it, and hand focus to the card.
  useEffect(() => {
    try {
      if (!step) {
        return undefined;
      }
      const target = findTourTarget(step);
      if (!target) {
        // Not on screen any more (the window changed): skip to the next step or end.
        nextTourStep();
        return undefined;
      }
      scrollTargetIntoView(target);
      let timer: number | undefined;
      if (previousStepIdRef.current && previousStepIdRef.current !== step.id) {
        // The root's attribute switches the movement transitions on; set on the DOM so it is in
        // place before the new position is painted.
        const root = rootRef.current;
        root?.setAttribute("data-moving", "");
        timer = window.setTimeout(() => root?.removeAttribute("data-moving"), TOUR_MOVE_MS);
      }
      previousStepIdRef.current = step.id;
      updateLayout();
      nextRef.current?.focus?.({ preventScroll: true });
      return () => {
        try {
          window.clearTimeout(timer);
        } catch {
          // Nothing to clear.
        }
      };
    } catch {
      return undefined;
    }
  }, [step, updateLayout]);

  // Keep the highlight on the target while the page scrolls or resizes.
  useEffect(() => {
    let frame = 0;

    /**
     * Re-measure on the next frame, at most once per frame.
     */
    function handleViewportChange(): void {
      try {
        window.cancelAnimationFrame(frame);
        frame = window.requestAnimationFrame(updateLayout);
      } catch {
        // The highlight stays where it was.
      }
    }

    let observer: ResizeObserver | undefined;
    try {
      window.addEventListener("scroll", handleViewportChange, { capture: true, passive: true });
      window.addEventListener("resize", handleViewportChange);
      // The target or the page above it can change size after the step opens (data arriving).
      observer = new ResizeObserver(handleViewportChange);
      observer.observe(document.body);
      const target = step ? findTourTarget(step) : null;
      if (target) {
        observer.observe(target);
      }
    } catch {
      // The highlight is placed when the step changes.
    }
    return () => {
      try {
        observer?.disconnect();
        window.cancelAnimationFrame(frame);
        window.removeEventListener("scroll", handleViewportChange, { capture: true });
        window.removeEventListener("resize", handleViewportChange);
      } catch {
        // Nothing to remove.
      }
    };
  }, [step, updateLayout]);

  if (!step) {
    return null;
  }

  const cardStyle: CSSProperties | undefined = layout
    ? { transform: `translate(${layout.card.left}px, ${layout.card.top}px)` }
    : undefined;
  const spotlightStyle: CSSProperties | undefined = layout
    ? {
        width: layout.spotlight.width,
        height: layout.spotlight.height,
        transform: `translate(${layout.spotlight.left}px, ${layout.spotlight.top}px)`,
      }
    : undefined;

  return createPortal(
    <div ref={rootRef} className="tour">
      <div className="tour__blocker" aria-hidden="true" />
      {layout ? <div className="tour__spotlight" style={spotlightStyle} aria-hidden="true" /> : null}
      <div
        ref={cardRef}
        className="tour__card"
        role="dialog"
        aria-modal="false"
        aria-labelledby={titleId}
        aria-describedby={bodyId}
        data-ready={layout ? "" : undefined}
        style={cardStyle}
        onKeyDown={handleKeyDown}
      >
        <div className="tour__header">
          <h2 id={titleId} className="tour__title">
            {translate(step.titleKey)}
          </h2>
          <p className="tour__count">{translate("tour.stepOf", { step: snapshot.index + 1, total })}</p>
        </div>
        <p id={bodyId} className="tour__body">
          {translate(step.bodyKey)}
        </p>
        <div className="tour__actions">
          <Button variant="quiet" size="small" className="tour__skip" onClick={finish}>
            {translate("tour.skip")}
          </Button>
          <div className="tour__steps">
            {isFirst ? null : (
              <Button size="small" onClick={previousTourStep}>
                {translate("tour.back")}
              </Button>
            )}
            <Button ref={nextRef} variant="primary" size="small" onClick={handleNext}>
              {translate(isLast ? "tour.done" : "tour.next")}
            </Button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}

/**
 * The guided tour. Mount once in the app shell. When a start is requested it goes to Home if
 * needed, waits for Home's targets, then opens the first step. Escape ends the tour.
 *
 * @returns The open tour, or nothing.
 */
export function Tour() {
  const pathname = usePathname();
  const router = useRouter();
  const snapshot = useSyncExternalStore(subscribeToTour, getTourSnapshot, getServerTourSnapshot);
  const phase = snapshot.phase;

  // Starting: move to Home, wait for its targets, then open.
  useEffect(() => {
    try {
      if (phase !== "starting") {
        return undefined;
      }
      if (pathname !== TOUR_HOME_ROUTE) {
        router.push(withMockParam(TOUR_HOME_ROUTE));
        return undefined;
      }
      let attempts = 0;
      const timer = window.setInterval(() => {
        try {
          attempts += 1;
          if (areHomeTargetsReady() || attempts >= TOUR_READY_MAX_ATTEMPTS) {
            window.clearInterval(timer);
            openTour(getAvailableTourStepIds());
          }
        } catch {
          window.clearInterval(timer);
          endTour();
        }
      }, TOUR_READY_INTERVAL_MS);
      return () => {
        try {
          window.clearInterval(timer);
        } catch {
          // Nothing to clear.
        }
      };
    } catch {
      return undefined;
    }
  }, [phase, pathname, router]);

  // Escape skips the tour, whatever has focus.
  useEffect(() => {
    /**
     * End the tour on Escape.
     *
     * @param event - Key event from the document.
     */
    function handleEscape(event: globalThis.KeyboardEvent): void {
      try {
        if (event.key === "Escape") {
          endTour();
          window.requestAnimationFrame(returnFocusToTrigger);
        }
      } catch {
        // The tour stays open.
      }
    }

    try {
      if (phase === "idle") {
        return undefined;
      }
      document.addEventListener("keydown", handleEscape);
      return () => {
        try {
          document.removeEventListener("keydown", handleEscape);
        } catch {
          // Nothing to remove.
        }
      };
    } catch {
      return undefined;
    }
  }, [phase]);

  return phase === "open" ? <TourOpen /> : null;
}
