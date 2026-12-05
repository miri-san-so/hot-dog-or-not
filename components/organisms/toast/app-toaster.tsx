"use client";

import { useMemo, useState, useSyncExternalStore, type CSSProperties, type FocusEvent } from "react";
import { createPortal } from "react-dom";
import { Toaster } from "sonner";
import { LiveAnnouncer } from "@/components/organisms/toast/live-announcer";
import { createToastIcons } from "@/components/organisms/toast/toast-icons";
import {
  getServerToastHost,
  getServerToastLayout,
  getToastHost,
  getToastLayout,
  subscribeToToastHost,
} from "@/components/organisms/toast/toast-host";
import { TOAST_GAP_PX, TOAST_VISIBLE_LIMIT } from "@/lib/constants";
import { useT } from "@/lib/i18n";
import { setToastsPaused } from "@/lib/notify";

/** Sonner's hotkey: Alt (Option on a Mac) and T. Must match the "toastHotkey" message. */
const TOAST_HOTKEY = ["altKey", "KeyT"];

/** Distance from the screen edges on phones, clear of the notch and the home indicator. */
const MOBILE_OFFSET = {
  top: "calc(1rem + env(safe-area-inset-top, 0px))",
  right: "max(1rem, env(safe-area-inset-right, 0px))",
  bottom: "calc(1rem + env(safe-area-inset-bottom, 0px))",
  left: "max(1rem, env(safe-area-inset-left, 0px))",
};

/** Distance from the screen edges on wider screens. */
const WIDE_OFFSET = {
  top: "calc(1.5rem + env(safe-area-inset-top, 0px))",
  right: "max(1.5rem, env(safe-area-inset-right, 0px))",
  bottom: "calc(1.5rem + env(safe-area-inset-bottom, 0px))",
  left: "max(1.5rem, env(safe-area-inset-left, 0px))",
};

/** Toast width in rem so it follows the text size setting; Sonner's default is a fixed 356px. */
const TOASTER_STYLE = { "--width": "min(25rem, calc(100vw - 3rem))" } as CSSProperties;

/** Class names for each part of a toast. Sonner's own styling is turned off with `unstyled`. */
const TOAST_CLASS_NAMES = {
  toast: "toast",
  content: "toast__content",
  title: "toast__title",
  description: "toast__description",
  icon: "toast__icon",
  actionButton: "toast__action",
  cancelButton: "toast__action",
  closeButton: "toast__close",
};

/**
 * Switch off Sonner's built-in polite live region. LiveAnnouncer reads toasts instead, so
 * errors can be assertive and messages the page already announces are not read twice.
 * React leaves the attribute alone afterwards because the prop never changes.
 *
 * @param section - The toaster's section element, or `null` when it unmounts.
 */
function silenceSonnerRegion(section: HTMLElement | null): void {
  try {
    section?.setAttribute("aria-live", "off");
  } catch {
    // Sonner's region keeps reading politely; LiveAnnouncer still handles errors.
  }
}

/**
 * The app's one toaster, mounted once from app/layout.tsx.
 * It renders into a host element that follows the topmost modal dialog, so toasts are never
 * trapped behind the settings sheet and stay clickable (see components/organisms/toast/toast-host.ts).
 * Toasts expand and pause while hovered or while keyboard focus is inside them.
 *
 * @returns The toaster, rendered into the host, or nothing during server rendering.
 */
export function AppToaster() {
  const host = useSyncExternalStore(subscribeToToastHost, getToastHost, getServerToastHost);
  const layout = useSyncExternalStore(subscribeToToastHost, getToastLayout, getServerToastLayout);
  const [hasFocus, setHasFocus] = useState(false);
  const translate = useT();
  const icons = useMemo(() => createToastIcons(translate), [translate]);

  /**
   * Expand and pause the toasts when keyboard focus enters them.
   */
  function handleFocus(): void {
    try {
      setHasFocus(true);
      setToastsPaused(true);
    } catch {
      // The toasts keep their timers.
    }
  }

  /**
   * Collapse and resume the toasts when focus leaves them.
   *
   * @param event - Blur event from inside the toasts.
   */
  function handleBlur(event: FocusEvent<HTMLDivElement>): void {
    try {
      if (event?.currentTarget?.contains(event?.relatedTarget as Node | null)) {
        return;
      }
      setHasFocus(false);
      setToastsPaused(false);
    } catch {
      // The toasts stay expanded until focus returns and leaves again.
    }
  }

  if (!host) {
    return null;
  }

  return createPortal(
    <div className="toast-layer" onFocus={handleFocus} onBlur={handleBlur}>
      <Toaster
        ref={silenceSonnerRegion}
        className="toaster"
        style={TOASTER_STYLE}
        position={layout.position}
        swipeDirections={layout.swipeDirections}
        expand={hasFocus}
        visibleToasts={TOAST_VISIBLE_LIMIT}
        gap={TOAST_GAP_PX}
        closeButton
        richColors={false}
        theme="light"
        hotkey={TOAST_HOTKEY}
        customAriaLabel={translate("toastRegion", { hotkey: translate("toastHotkey") })}
        offset={WIDE_OFFSET}
        mobileOffset={MOBILE_OFFSET}
        icons={icons}
        toastOptions={{
          unstyled: true,
          classNames: TOAST_CLASS_NAMES,
          closeButtonAriaLabel: translate("toastClose"),
        }}
      />
      <LiveAnnouncer />
    </div>,
    host,
  );
}
