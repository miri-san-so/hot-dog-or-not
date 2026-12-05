/**
 * Guided tour steps: ids, copy keys, how each target is found, and the helpers that find it.
 * Targets carry a `data-tour="<id>"` attribute (see TOUR_TARGET_ATTRIBUTE), so the tour never
 * depends on class names.
 */

import type { MessageKey } from "@/lib/i18n/messages/en";

/** Attribute that marks an element a tour step can point at. */
export const TOUR_TARGET_ATTRIBUTE = "data-tour";

/** Attribute on the "Take tour" buttons, so focus can return to the visible one. */
export const TOUR_TRIGGER_ATTRIBUTE = "data-tour-trigger";

/** Value of the target attribute on the top bar menu button, the stand-in for hidden nav links. */
export const TOUR_MENU_TARGET = "menu";

/** Extra space around the highlighted element, in CSS pixels. */
export const TOUR_SPOTLIGHT_PADDING = 6;

/** Gap between the highlight and the card, in CSS pixels (matches --tour-card-gap). */
export const TOUR_CARD_GAP = 12;

/** Smallest distance between the card and the viewport edge, in CSS pixels. */
export const TOUR_VIEWPORT_MARGIN = 16;

/** How long to wait between checks for Home's targets, in milliseconds. */
export const TOUR_READY_INTERVAL_MS = 100;

/** How many checks to make before starting with whatever targets exist (about 3 seconds). */
export const TOUR_READY_MAX_ATTEMPTS = 30;

/** How long the step-to-step movement lasts, in milliseconds (matches --duration-sheet). */
export const TOUR_MOVE_MS = 300;

/** Ids of the tour steps, also the values of the target attribute. */
export const TOUR_TARGET_IDS = {
  upload: "upload",
  classifications: "classifications",
  activity: "activity",
  reports: "reports",
  gallery: "gallery",
  settings: "settings",
} as const;

/** A tour step id. */
export type TourStepId = (typeof TOUR_TARGET_IDS)[keyof typeof TOUR_TARGET_IDS];

/** Where a step's target lives: on the Home page, or in the navigation. */
export type TourStepKind = "page" | "nav";

/** One tour step. */
export interface TourStep {
  /** Step id, also the target attribute value. */
  id: TourStepId;
  /** Home content, or a navigation link (which falls back to the menu button on narrow screens). */
  kind: TourStepKind;
  /** i18n key of the title. */
  titleKey: MessageKey;
  /** i18n key of the body. */
  bodyKey: MessageKey;
}

/** The tour, in order. Six steps at most. Steps whose target is not on screen are dropped. */
export const TOUR_STEPS: readonly TourStep[] = [
  { id: "upload", kind: "page", titleKey: "tour.upload.title", bodyKey: "tour.upload.body" },
  {
    id: "classifications",
    kind: "page",
    titleKey: "tour.classifications.title",
    bodyKey: "tour.classifications.body",
  },
  { id: "activity", kind: "page", titleKey: "tour.activity.title", bodyKey: "tour.activity.body" },
  { id: "reports", kind: "nav", titleKey: "tour.reports.title", bodyKey: "tour.reports.body" },
  { id: "gallery", kind: "nav", titleKey: "tour.gallery.title", bodyKey: "tour.gallery.body" },
  { id: "settings", kind: "nav", titleKey: "tour.settings.title", bodyKey: "tour.settings.body" },
];

/** Navigation routes that are tour targets, by route. */
const TOUR_NAV_TARGETS: Readonly<Record<string, TourStepId>> = {
  "/reports": "reports",
  "/gallery": "gallery",
  "/settings": "settings",
};

/** The Home route, where steps of kind "page" live. */
export const TOUR_HOME_ROUTE = "/";

/**
 * The tour target id of a navigation link, if it has one.
 *
 * @param href - The link's route.
 * @returns The id, or undefined for routes the tour does not point at.
 */
export function getTourNavTarget(href: string): TourStepId | undefined {
  try {
    return TOUR_NAV_TARGETS[href];
  } catch {
    return undefined;
  }
}

/**
 * Whether an element is on screen (rendered, with a size).
 *
 * @param element - The element to test.
 * @returns True when it has a layout box.
 */
function isVisible(element: Element): boolean {
  try {
    const rect = element?.getBoundingClientRect?.();
    return Boolean(rect) && rect.width > 0 && rect.height > 0;
  } catch {
    return false;
  }
}

/**
 * Find the first visible element carrying a target value.
 *
 * @param value - The `data-tour` value.
 * @returns The element, or null.
 */
function findVisibleTarget(value: string): HTMLElement | null {
  try {
    const candidates = document?.querySelectorAll?.<HTMLElement>(`[${TOUR_TARGET_ATTRIBUTE}="${value}"]`);
    return Array.from(candidates ?? []).find(isVisible) ?? null;
  } catch {
    return null;
  }
}

/**
 * Find the "Take tour" button that is on screen, or the menu button when the sidebar is hidden.
 * Focus returns here when the tour ends.
 *
 * @returns The element, or null.
 */
export function findTourTrigger(): HTMLElement | null {
  try {
    const triggers = document?.querySelectorAll?.<HTMLElement>(`[${TOUR_TRIGGER_ATTRIBUTE}]`);
    return Array.from(triggers ?? []).find(isVisible) ?? findVisibleTarget(TOUR_MENU_TARGET);
  } catch {
    return null;
  }
}

/**
 * Find what a step points at. Navigation steps use the top bar menu button when the links are
 * hidden (narrow screens).
 *
 * @param step - The step.
 * @returns The element, or null when nothing for this step is on screen.
 */
export function findTourTarget(step: TourStep): HTMLElement | null {
  try {
    const target = findVisibleTarget(step.id);
    if (target || step.kind !== "nav") {
      return target;
    }
    return findVisibleTarget(TOUR_MENU_TARGET);
  } catch {
    return null;
  }
}

/**
 * The steps whose target is on screen right now.
 *
 * @returns Step ids in tour order.
 */
export function getAvailableTourStepIds(): TourStepId[] {
  try {
    return TOUR_STEPS.filter((step) => findTourTarget(step) !== null).map((step) => step.id);
  } catch {
    return [];
  }
}

/**
 * Whether every Home target is on screen, meaning Home has rendered.
 *
 * @returns True when all steps of kind "page" have a target.
 */
export function areHomeTargetsReady(): boolean {
  try {
    return TOUR_STEPS.filter((step) => step.kind === "page").every((step) => findTourTarget(step) !== null);
  } catch {
    return false;
  }
}

/**
 * Look up a step by id.
 *
 * @param id - The step id.
 * @returns The step, or undefined.
 */
export function getTourStep(id: TourStepId | undefined): TourStep | undefined {
  try {
    return TOUR_STEPS.find((step) => step.id === id);
  } catch {
    return undefined;
  }
}
