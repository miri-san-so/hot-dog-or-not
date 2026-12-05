"use client";

import { useSyncExternalStore } from "react";
import { getAnnouncements, getServerAnnouncements, subscribeToAnnouncements } from "@/lib/notify";

/**
 * The live regions that read toasts aloud: polite for most, assertive for errors.
 * Sonner's own live region is switched off so nothing is read twice. Each announcement replaces
 * the node (keyed by a counter), so the same message raised again is read again.
 * Rendered inside the toast host so it moves into an open modal dialog with the toasts;
 * live regions outside a modal dialog are inert and would not be read.
 *
 * @returns The two visually hidden live regions.
 */
export function LiveAnnouncer() {
  const announcements = useSyncExternalStore(subscribeToAnnouncements, getAnnouncements, getServerAnnouncements);

  return (
    <div className="visually-hidden">
      <div role="status" aria-live="polite" aria-atomic="true">
        {announcements?.polite?.text ? <p key={announcements.polite.count}>{announcements.polite.text}</p> : null}
      </div>
      <div role="alert" aria-live="assertive" aria-atomic="true">
        {announcements?.assertive?.text ? (
          <p key={announcements.assertive.count}>{announcements.assertive.text}</p>
        ) : null}
      </div>
    </div>
  );
}
