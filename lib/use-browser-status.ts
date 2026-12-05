"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { COUNTDOWN_TICK_MS } from "@/lib/constants";
import { isBrowserOnline } from "@/lib/request-verdict";

/** A shared clock that ticks only while something is counting down. */
const clock: { nowMs: number; timer: ReturnType<typeof setInterval> | null; listeners: Set<() => void> } = {
  nowMs: 0,
  timer: null,
  listeners: new Set(),
};

/**
 * Subscribe to online and offline events.
 *
 * @param onChange - Called when the connection status changes.
 * @returns A function that removes the listeners.
 */
function subscribeOnline(onChange: () => void): () => void {
  try {
    window.addEventListener("online", onChange);
    window.addEventListener("offline", onChange);
  } catch {
    // Without events the status is still read on every check.
  }
  return () => {
    try {
      window.removeEventListener("online", onChange);
      window.removeEventListener("offline", onChange);
    } catch {
      // Nothing left to remove.
    }
  };
}

/**
 * Connection status while rendering on the server, where it is unknown.
 *
 * @returns Always true.
 */
function serverOnline(): boolean {
  try {
    return true;
  } catch {
    return true;
  }
}

/**
 * Whether the browser reports a network connection, kept up to date with the
 * online and offline events.
 *
 * @returns False when the browser is known to be offline.
 */
export function useOnlineStatus(): boolean {
  return useSyncExternalStore(subscribeOnline, isBrowserOnline, serverOnline);
}

/**
 * Subscribe to the shared clock. The first subscriber starts it and the last one stops it.
 *
 * @param onTick - Called on every tick.
 * @returns A function that unsubscribes.
 */
function subscribeClock(onTick: () => void): () => void {
  try {
    clock.listeners.add(onTick);
    if (!clock.timer) {
      clock.nowMs = Date.now();
      clock.timer = setInterval(() => {
        try {
          clock.nowMs = Date.now();
          clock.listeners.forEach((listener) => listener?.());
        } catch {
          // A missed tick is corrected by the next one.
        }
      }, COUNTDOWN_TICK_MS);
    }
  } catch {
    // Without a clock the countdown stays at its first value until the next render.
  }
  return () => {
    try {
      clock.listeners.delete(onTick);
      if (clock.listeners.size === 0 && clock.timer) {
        clearInterval(clock.timer);
        clock.timer = null;
      }
    } catch {
      // Nothing left to stop.
    }
  };
}

/**
 * Subscription used when nothing is counting down.
 *
 * @returns A function that does nothing.
 */
function subscribeNothing(): () => void {
  try {
    return () => undefined;
  } catch {
    return () => undefined;
  }
}

/**
 * Countdown value while rendering on the server, where nothing is waiting.
 *
 * @returns Always 0.
 */
function serverSeconds(): number {
  try {
    return 0;
  } catch {
    return 0;
  }
}

/**
 * Whole seconds left until a moment, updated live. Re-renders only when the
 * number of seconds changes, and stops ticking when there is nothing to wait for.
 *
 * @param until - Moment to count down to, in milliseconds since the epoch, or null.
 * @returns Seconds left, rounded up. 0 once the moment has passed.
 */
export function useSecondsUntil(until: number | null | undefined): number {
  const isWaiting = typeof until === "number" && Number.isFinite(until);
  const getSeconds = useCallback((): number => {
    try {
      if (!isWaiting) {
        return 0;
      }
      if (!clock.timer) {
        clock.nowMs = Date.now();
      }
      return Math.max(0, Math.ceil(((until as number) - clock.nowMs) / 1000));
    } catch {
      return 0;
    }
  }, [isWaiting, until]);
  return useSyncExternalStore(isWaiting ? subscribeClock : subscribeNothing, getSeconds, serverSeconds);
}

/**
 * Whether a given time has passed since a moment, for showing that work is taking a while.
 * Resets whenever `since` changes.
 *
 * @param since - Moment to measure from, in milliseconds since the epoch, or undefined.
 * @param afterMs - How long counts as a while, in milliseconds.
 * @returns True once `afterMs` has passed since `since`.
 */
export function useHasElapsed(since: number | undefined, afterMs: number): boolean {
  const [reachedFor, setReachedFor] = useState<number | null>(null);
  useEffect(() => {
    if (since === undefined) {
      return undefined;
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      timer = setTimeout(() => {
        try {
          setReachedFor(since);
        } catch {
          // The plain message stays on screen.
        }
      }, Math.max(0, since + afterMs - Date.now()));
    } catch {
      // The plain message stays on screen.
    }
    return () => {
      try {
        clearTimeout(timer);
      } catch {
        // Nothing to clear.
      }
    };
  }, [since, afterMs]);
  return since !== undefined && reachedFor === since;
}
