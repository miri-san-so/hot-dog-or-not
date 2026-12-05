import type { ToasterProps } from "sonner";

/**
 * Where the toasts live in the document, and where they sit on screen.
 *
 * Why the host moves: an open modal <dialog> (the settings sheet) is in the browser's top layer,
 * above every z-index, and it makes everything outside itself inert, so toasts outside it would be
 * hidden behind it and could not be clicked or focused. A popover would be drawn above the dialog
 * but would still be inert. So the toaster renders into one host element that is moved into the
 * topmost open modal dialog while it is open, and back to <body> when it closes. React portals
 * keep working when their container node moves, so no toast state is lost.
 */

/** Sonner position and swipe directions for the current screen and dialog state. */
export interface ToastLayout {
  position: NonNullable<ToasterProps["position"]>;
  swipeDirections: NonNullable<ToasterProps["swipeDirections"]>;
}

type Listener = () => void;

/** Matches the 40rem breakpoint in globals.css: bottom-right from here up. */
const WIDE_QUERY = "(min-width: 40rem)";

/** On phones: bottom centre, clear of the home indicator. */
const PHONE_LAYOUT: ToastLayout = { position: "bottom-center", swipeDirections: ["bottom", "left", "right"] };

/** From 40rem up: bottom right. */
const WIDE_LAYOUT: ToastLayout = { position: "bottom-right", swipeDirections: ["right", "bottom"] };

/** While a modal dialog is open: top centre, so toasts never cover the sheet's primary button. */
const MODAL_LAYOUT: ToastLayout = { position: "top-center", swipeDirections: ["top", "left", "right"] };

const listeners = new Set<Listener>();
let host: HTMLDivElement | null = null;
let layout: ToastLayout = PHONE_LAYOUT;
let observer: MutationObserver | null = null;
let wideQuery: MediaQueryList | null = null;

/**
 * Whether a dialog is open as a modal (in the top layer and making the page inert).
 *
 * @param dialog - A dialog element.
 * @returns Whether it is an open modal dialog.
 */
function isOpenModal(dialog: HTMLDialogElement): boolean {
  try {
    return dialog.matches(":modal");
  } catch {
    // Browsers without :modal: treat any open dialog as modal.
    return dialog?.open === true;
  }
}

/**
 * The topmost open modal dialog, if any. Later dialogs in the document are opened on top.
 *
 * @returns The dialog, or `null`.
 */
function findTopModal(): HTMLDialogElement | null {
  try {
    const open = Array.from(document.querySelectorAll<HTMLDialogElement>("dialog[open]")).filter(isOpenModal);
    return open[open.length - 1] ?? null;
  } catch {
    return null;
  }
}

/**
 * Move the host into the topmost modal dialog, or back to <body>, and work out the layout.
 * Tells subscribers only when the layout changes.
 */
function sync(): void {
  try {
    if (!host) {
      return;
    }
    const modal = findTopModal();
    const target: HTMLElement = modal ?? document.body;
    if (host.parentNode !== target) {
      target.appendChild(host);
    }
    const isWide = wideQuery?.matches === true;
    const next = modal ? MODAL_LAYOUT : isWide ? WIDE_LAYOUT : PHONE_LAYOUT;
    if (next !== layout) {
      layout = next;
      listeners.forEach((listener) => listener?.());
    }
  } catch {
    // The toasts stay where they are.
  }
}

/**
 * Start watching dialogs and screen width. Runs when the first subscriber arrives.
 */
function startWatching(): void {
  try {
    observer = new MutationObserver(sync);
    observer.observe(document.body, { subtree: true, attributes: true, attributeFilter: ["open"] });
    wideQuery = window.matchMedia?.(WIDE_QUERY) ?? null;
    wideQuery?.addEventListener?.("change", sync);
    sync();
  } catch {
    // Toasts still show at the default position.
  }
}

/**
 * Stop watching. Runs when the last subscriber leaves.
 */
function stopWatching(): void {
  try {
    observer?.disconnect();
    observer = null;
    wideQuery?.removeEventListener?.("change", sync);
    wideQuery = null;
  } catch {
    // Nothing left to clean up.
  }
}

/**
 * Subscribe to host and layout changes. Designed for `useSyncExternalStore`.
 *
 * @param listener - Called when the layout changes.
 * @returns A function that removes the subscription.
 */
export function subscribeToToastHost(listener: Listener): () => void {
  try {
    listeners.add(listener);
    if (listeners.size === 1) {
      startWatching();
    }
    return () => {
      try {
        listeners.delete(listener);
        if (listeners.size === 0) {
          stopWatching();
        }
      } catch {
        // Already gone.
      }
    };
  } catch {
    return () => undefined;
  }
}

/**
 * The host element the toaster renders into. Created on first use in the browser.
 *
 * @returns The host element.
 */
export function getToastHost(): HTMLDivElement | null {
  try {
    if (!host) {
      host = document.createElement("div");
      host.className = "toast-host";
      document.body.appendChild(host);
    }
    return host;
  } catch {
    return null;
  }
}

/**
 * No host during server rendering; the toaster renders only in the browser.
 *
 * @returns `null`.
 */
export function getServerToastHost(): HTMLDivElement | null {
  try {
    return null;
  } catch {
    return null;
  }
}

/**
 * The current layout.
 *
 * @returns Position and swipe directions.
 */
export function getToastLayout(): ToastLayout {
  try {
    return layout;
  } catch {
    return PHONE_LAYOUT;
  }
}

/**
 * Layout during server rendering.
 *
 * @returns The phone layout.
 */
export function getServerToastLayout(): ToastLayout {
  try {
    return PHONE_LAYOUT;
  } catch {
    return PHONE_LAYOUT;
  }
}
