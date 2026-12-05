"use client";

import { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore, type ToggleEvent } from "react";
import { BellIcon } from "@/components/ui/atoms/icons";
import { Button } from "@/components/ui/atoms/button";
import { IconButton } from "@/components/ui/atoms/icon-button";
import { StatusDot, type StatusTone } from "@/components/ui/atoms/status-dot";
import { formatRelative } from "@/components/organisms/home/activity-card";
import { NOTIFICATIONS_PANEL_GAP, NOTIFICATIONS_PLACEMENT, NOTIFICATIONS_VIEWPORT_MARGIN } from "@/lib/constants";
import { useT } from "@/lib/i18n";
import {
  clearNotifications,
  getNotifications,
  getServerNotifications,
  markAllNotificationsRead,
  subscribeToNotifications,
  type NotificationTone,
} from "@/lib/notifications-store";

/** Props for {@link NotificationsButton}. */
interface NotificationsButtonProps {
  /** "sidebar" opens the panel beside the sidebar, "topbar" under the mobile top bar. */
  placement: (typeof NOTIFICATIONS_PLACEMENT)[keyof typeof NOTIFICATIONS_PLACEMENT];
}

/** Dot tone for each notification tone: warnings and information stay neutral. */
const DOT_TONE: Record<NotificationTone, StatusTone> = {
  success: "positive",
  error: "negative",
  warning: "neutral",
  info: "neutral",
};

/**
 * The bell in the shell's brand row and the panel of recent toasts it opens. The panel is a
 * native popover, so it sits in the top layer (the sidebar scrolls and would clip it) and gets
 * light dismiss and Escape from the browser. It is placed with fixed coordinates measured from
 * the bell when it opens and when the window resizes. Closing it marks every entry read.
 *
 * @param props - Where the bell sits.
 * @returns The bell button and its panel.
 */
export function NotificationsButton({ placement }: NotificationsButtonProps) {
  const translate = useT();
  const panelId = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [now, setNow] = useState(0);
  const entries = useSyncExternalStore(subscribeToNotifications, getNotifications, getServerNotifications);
  const unreadCount = entries.filter((entry) => !entry?.read).length;
  const isTopbar = placement === NOTIFICATIONS_PLACEMENT.topbar;

  /**
   * Place the panel next to the bell and keep it inside the viewport. In the top bar only the
   * top is set, because the stylesheet gives the panel its width and side margins there.
   */
  const positionPanel = useCallback((): void => {
    try {
      const panel = panelRef.current;
      const bell = buttonRef.current;
      if (!panel || !bell) {
        return;
      }
      const bellRect = bell.getBoundingClientRect();
      const wanted = isTopbar
        ? (bell.closest("header")?.getBoundingClientRect()?.bottom ?? bellRect.bottom) + NOTIFICATIONS_PANEL_GAP
        : bellRect.top;
      const lowest = window.innerHeight - NOTIFICATIONS_VIEWPORT_MARGIN - panel.offsetHeight;
      panel.style.top = `${Math.max(NOTIFICATIONS_VIEWPORT_MARGIN, Math.min(wanted, lowest))}px`;
      if (!isTopbar) {
        const edge = bell.closest("aside")?.getBoundingClientRect()?.right ?? bellRect.right;
        panel.style.left = `${edge + NOTIFICATIONS_PANEL_GAP}px`;
      }
    } catch {
      // The panel keeps its last position.
    }
  }, [isTopbar]);

  /**
   * Follow the popover's open state: place it and read the clock when it opens (so relative times
   * are never computed during render), and mark everything read when it closes.
   *
   * @param event - The popover's toggle event.
   */
  function handleToggle(event: ToggleEvent<HTMLDivElement>): void {
    try {
      const opened = event?.newState === "open";
      setIsOpen(opened);
      if (opened) {
        setNow(Date.now());
        positionPanel();
      } else {
        markAllNotificationsRead();
      }
    } catch {
      // The panel stays as it is.
    }
  }

  /**
   * Set the panel's position before the browser shows it, so it never flashes at the old spot.
   */
  function handleButtonClick(): void {
    try {
      positionPanel();
    } catch {
      // The panel keeps its last position.
    }
  }

  useEffect(() => {
    try {
      if (!isOpen) {
        return undefined;
      }
      positionPanel();
      window.addEventListener("resize", positionPanel);
      return () => {
        try {
          window.removeEventListener("resize", positionPanel);
        } catch {
          // The page is going away.
        }
      };
    } catch {
      return undefined;
    }
  }, [isOpen, entries.length, positionPanel]);

  const label =
    unreadCount > 0 ? translate("notifications.labelUnread", { count: unreadCount }) : translate("notifications.label");

  return (
    <>
      <IconButton
        ref={buttonRef}
        variant="quiet"
        className="notifications__button"
        label={label}
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        aria-controls={panelId}
        popoverTarget={panelId}
        icon={
          <span className="notifications__icon">
            <BellIcon />
            {unreadCount > 0 ? <span className="notifications__dot" aria-hidden="true" /> : null}
          </span>
        }
        onClick={handleButtonClick}
      />
      <div
        ref={panelRef}
        id={panelId}
        className="notifications__panel"
        data-placement={placement}
        popover="auto"
        role="dialog"
        aria-label={translate("notifications.title")}
        onToggle={handleToggle}
      >
        <div className="notifications__header">
          <h3 className="notifications__title">{translate("notifications.title")}</h3>
          {entries.length > 0 ? (
            <Button variant="quiet" size="small" onClick={clearNotifications}>
              {translate("notifications.clearAll")}
            </Button>
          ) : null}
        </div>
        {entries.length === 0 ? (
          <p className="notifications__empty">{translate("notifications.empty")}</p>
        ) : (
          <ul className="notifications__list">
            {entries.map((entry) => (
              <li key={entry.id} className="notifications__item" data-read={entry.read}>
                <p className="notifications__message">{translate(entry.messageKey, entry.values)}</p>
                <StatusDot
                  className="notifications__meta"
                  tone={DOT_TONE[entry.tone] ?? "neutral"}
                  label={now > 0 ? formatRelative(entry.at, now) : ""}
                />
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}
