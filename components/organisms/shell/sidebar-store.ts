import { SIDEBAR_ATTRIBUTE, SIDEBAR_COLLAPSED, SIDEBAR_STORAGE_KEY } from "@/components/organisms/shell/shell-constants";

/** Change listener. */
type Listener = () => void;

/** Components waiting for sidebar changes. */
const listeners = new Set<Listener>();

/**
 * Subscribe to sidebar collapse changes (for useSyncExternalStore).
 *
 * @param listener - Called after every change.
 * @returns A function that removes the listener.
 */
export function subscribeToSidebar(listener: Listener): () => void {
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
 * Whether the sidebar is collapsed, read from <html data-sidebar> (set by the boot script).
 *
 * @returns True when collapsed.
 */
export function isSidebarCollapsed(): boolean {
  try {
    return document?.documentElement?.getAttribute(SIDEBAR_ATTRIBUTE) === SIDEBAR_COLLAPSED;
  } catch {
    return false;
  }
}

/**
 * Server snapshot: always expanded, matching the HTML before the boot script runs.
 *
 * @returns False.
 */
export function getServerSidebarCollapsed(): boolean {
  try {
    return false;
  } catch {
    return false;
  }
}

/**
 * Collapse or expand the sidebar, remember it on this device, and notify listeners.
 *
 * @param collapsed - The new state.
 */
export function setSidebarCollapsed(collapsed: boolean): void {
  try {
    const root = document?.documentElement;
    if (collapsed) {
      root?.setAttribute(SIDEBAR_ATTRIBUTE, SIDEBAR_COLLAPSED);
    } else {
      root?.removeAttribute(SIDEBAR_ATTRIBUTE);
    }
    try {
      if (collapsed) {
        window.localStorage.setItem(SIDEBAR_STORAGE_KEY, SIDEBAR_COLLAPSED);
      } else {
        window.localStorage.removeItem(SIDEBAR_STORAGE_KEY);
      }
    } catch {
      // Storage blocked: the change applies to this visit.
    }
    listeners.forEach((listener) => listener?.());
  } catch {
    // The sidebar keeps its current state.
  }
}
