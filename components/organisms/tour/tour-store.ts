import type { TourStepId } from "@/components/organisms/tour/tour-steps";

/** Where the tour is: not running, waiting for Home to be ready, or showing a step. */
export type TourPhase = "idle" | "starting" | "open";

/** Immutable tour state. */
export interface TourSnapshot {
  /** Where the tour is. */
  phase: TourPhase;
  /** Steps shown in this run (those whose target was on screen when it began). */
  stepIds: readonly TourStepId[];
  /** Index into stepIds while open. */
  index: number;
}

/** Change listener. */
type Listener = () => void;

/** The tour at rest. */
const IDLE_SNAPSHOT: TourSnapshot = { phase: "idle", stepIds: [], index: 0 };

/** Components waiting for tour changes. */
const listeners = new Set<Listener>();

/** Current state. Replaced, never mutated, so useSyncExternalStore sees each change. */
let snapshot: TourSnapshot = IDLE_SNAPSHOT;

/**
 * Replace the state and tell listeners.
 *
 * @param next - The new state.
 */
function setSnapshot(next: TourSnapshot): void {
  try {
    snapshot = next;
    listeners.forEach((listener) => listener?.());
  } catch {
    // The tour keeps its previous state.
  }
}

/**
 * Subscribe to tour changes (for useSyncExternalStore).
 *
 * @param listener - Called after every change.
 * @returns A function that removes the listener.
 */
export function subscribeToTour(listener: Listener): () => void {
  try {
    listeners.add(listener);
    return () => {
      try {
        listeners.delete(listener);
      } catch {
        // Nothing to remove.
      }
    };
  } catch {
    return () => undefined;
  }
}

/**
 * The current tour state.
 *
 * @returns The snapshot.
 */
export function getTourSnapshot(): TourSnapshot {
  try {
    return snapshot;
  } catch {
    return IDLE_SNAPSHOT;
  }
}

/**
 * Server snapshot: no tour.
 *
 * @returns The idle snapshot.
 */
export function getServerTourSnapshot(): TourSnapshot {
  try {
    return IDLE_SNAPSHOT;
  } catch {
    return IDLE_SNAPSHOT;
  }
}

/**
 * Ask for the tour to begin. The Tour component moves to Home if needed, waits for the targets
 * and then opens the first step.
 */
export function requestTour(): void {
  try {
    if (snapshot.phase === "idle") {
      setSnapshot({ phase: "starting", stepIds: [], index: 0 });
    }
  } catch {
    // The tour does not start.
  }
}

/**
 * Show the first step of a run.
 *
 * @param stepIds - The steps to show. An empty list ends the tour.
 */
export function openTour(stepIds: readonly TourStepId[]): void {
  try {
    setSnapshot(stepIds?.length ? { phase: "open", stepIds, index: 0 } : IDLE_SNAPSHOT);
  } catch {
    // The tour stays as it was.
  }
}

/**
 * Go to the next step, or end the tour after the last one.
 */
export function nextTourStep(): void {
  try {
    if (snapshot.phase !== "open") {
      return;
    }
    if (snapshot.index >= snapshot.stepIds.length - 1) {
      setSnapshot(IDLE_SNAPSHOT);
      return;
    }
    setSnapshot({ ...snapshot, index: snapshot.index + 1 });
  } catch {
    // The tour stays on this step.
  }
}

/**
 * Go back one step. Does nothing on the first step.
 */
export function previousTourStep(): void {
  try {
    if (snapshot.phase === "open" && snapshot.index > 0) {
      setSnapshot({ ...snapshot, index: snapshot.index - 1 });
    }
  } catch {
    // The tour stays on this step.
  }
}

/**
 * End the tour (skipped, finished or cancelled).
 */
export function endTour(): void {
  try {
    if (snapshot.phase !== "idle") {
      setSnapshot(IDLE_SNAPSHOT);
    }
  } catch {
    // The tour stays as it was.
  }
}
