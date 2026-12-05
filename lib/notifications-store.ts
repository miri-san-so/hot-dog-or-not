/**
 * Notifications store: the history of toasts shown in this tab, for the bell in the sidebar.
 *
 * An external store for `useSyncExternalStore`. Entries are kept newest first, capped at
 * NOTIFICATIONS_LIMIT and written to sessionStorage under NOTIFICATIONS_STORAGE_KEY, so a reload
 * keeps them for the tab. When storage is blocked, corrupt or full the store keeps working in
 * memory. Storage and the clock are only touched after a call from the client: the server
 * snapshot is always empty.
 *
 * Entries keep the message key and its values, not finished text, so the panel shows them in the
 * language that is active when it is opened. Toasts are recorded by `notify` in lib/notify.ts.
 */

import {
  NOTIFICATIONS_LIMIT,
  NOTIFICATIONS_STORAGE_KEY,
  NOTIFICATIONS_STORAGE_VERSION,
  NOTIFICATION_TONES,
} from "@/lib/constants";
import type { MessageValues } from "@/lib/format-message";
import type { MessageKey } from "@/lib/i18n/core";

/** Tone of a notification. */
export type NotificationTone = (typeof NOTIFICATION_TONES)[number];

/** One recorded toast. */
export interface NotificationEntry {
  /** Toast id. A toast updated under the same id replaces its entry. */
  id: string;
  tone: NotificationTone;
  /** Message key in lib/i18n/messages/en.ts. */
  messageKey: MessageKey;
  /** Values for the message's placeholders. */
  values?: MessageValues;
  /** When the toast was shown, as an ISO 8601 timestamp. */
  at: string;
  /** False until the panel has been opened and closed. */
  read: boolean;
}

/** What `addNotification` needs. */
export interface NewNotification {
  id: string;
  tone: NotificationTone;
  messageKey: MessageKey;
  values?: MessageValues;
}

type Listener = () => void;

/** Shape written to sessionStorage. */
interface StoredNotifications {
  version: number;
  entries: NotificationEntry[];
}

const EMPTY_ENTRIES: readonly NotificationEntry[] = Object.freeze([]);

const listeners = new Set<Listener>();
let entries: readonly NotificationEntry[] = EMPTY_ENTRIES;
let hasLoaded = false;

/**
 * Check that a stored value is a usable entry.
 *
 * @param value - Any value.
 * @returns True when it has every field of a NotificationEntry.
 */
function isEntry(value: unknown): value is NotificationEntry {
  try {
    const candidate = value as Partial<NotificationEntry> | null;
    return (
      typeof candidate?.id === "string" &&
      typeof candidate?.messageKey === "string" &&
      typeof candidate?.at === "string" &&
      typeof candidate?.read === "boolean" &&
      NOTIFICATION_TONES.includes(candidate?.tone as NotificationTone)
    );
  } catch {
    return false;
  }
}

/**
 * Load the stored entries once, on the first client call. Corrupt or blocked storage leaves the
 * store empty.
 */
function ensureLoaded(): void {
  try {
    if (hasLoaded || typeof window === "undefined") {
      return;
    }
    hasLoaded = true;
    try {
      const raw = window.sessionStorage.getItem(NOTIFICATIONS_STORAGE_KEY);
      const parsed = raw ? (JSON.parse(raw) as Partial<StoredNotifications>) : null;
      if (parsed?.version === NOTIFICATIONS_STORAGE_VERSION && Array.isArray(parsed?.entries)) {
        entries = Object.freeze(parsed.entries.filter(isEntry).slice(0, NOTIFICATIONS_LIMIT));
      }
    } catch {
      // Storage blocked or corrupt: start empty and keep entries in memory.
    }
  } catch {
    // Nothing loaded.
  }
}

/**
 * Write the entries to sessionStorage. A failure leaves them in memory only.
 */
function persist(): void {
  try {
    const stored: StoredNotifications = { version: NOTIFICATIONS_STORAGE_VERSION, entries: [...entries] };
    window.sessionStorage.setItem(NOTIFICATIONS_STORAGE_KEY, JSON.stringify(stored));
  } catch {
    // Storage blocked or full: the entries stay in memory for this visit.
  }
}

/**
 * Replace the entries, save them and tell every listener.
 *
 * @param next - The new entries, newest first.
 */
function commit(next: readonly NotificationEntry[]): void {
  try {
    entries = Object.freeze([...next]);
    persist();
    listeners.forEach((listener) => listener?.());
  } catch {
    // The entries keep their previous value.
  }
}

/**
 * Subscribe to notification changes (for useSyncExternalStore).
 *
 * @param listener - Called after every change.
 * @returns A function that removes the listener.
 */
export function subscribeToNotifications(listener: Listener): () => void {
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
 * The current entries, newest first. Loads the saved ones on the first client call.
 *
 * @returns The entries. The same array until something changes.
 */
export function getNotifications(): readonly NotificationEntry[] {
  try {
    ensureLoaded();
    return entries;
  } catch {
    return EMPTY_ENTRIES;
  }
}

/**
 * Server snapshot: no entries, matching the first client render before storage is read.
 *
 * @returns An empty list.
 */
export function getServerNotifications(): readonly NotificationEntry[] {
  try {
    return EMPTY_ENTRIES;
  } catch {
    return EMPTY_ENTRIES;
  }
}

/**
 * Record a toast as the newest, unread entry. An entry with the same id is replaced, so a toast
 * that is updated shows once. Only the oldest entries beyond the limit are dropped.
 *
 * @param notification - Id, tone, message key and values of the toast.
 */
export function addNotification(notification: NewNotification): void {
  try {
    if (typeof window === "undefined") {
      return;
    }
    ensureLoaded();
    const entry: NotificationEntry = {
      id: notification.id,
      tone: notification.tone,
      messageKey: notification.messageKey,
      values: notification.values,
      at: new Date().toISOString(),
      read: false,
    };
    const others = entries.filter((existing) => existing?.id !== notification.id);
    commit([entry, ...others].slice(0, NOTIFICATIONS_LIMIT));
  } catch {
    // The toast is still shown.
  }
}

/**
 * Mark every entry as read. Does nothing when all are read already.
 */
export function markAllNotificationsRead(): void {
  try {
    ensureLoaded();
    if (entries.every((entry) => entry?.read)) {
      return;
    }
    commit(entries.map((entry) => (entry?.read ? entry : { ...entry, read: true })));
  } catch {
    // The entries keep their state.
  }
}

/**
 * Remove every entry.
 */
export function clearNotifications(): void {
  try {
    ensureLoaded();
    if (entries.length === 0) {
      return;
    }
    commit(EMPTY_ENTRIES);
  } catch {
    // The entries stay.
  }
}
