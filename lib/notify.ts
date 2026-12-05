/**
 * notify: the one way to raise a notification toast.
 *
 * Toasts are for the outcome of an action (saved, sent, downloaded, failed). They are not for
 * things already visible on screen, and not for field validation, which belongs next to its field.
 * Never import `toast` from sonner in components; call `notify` instead.
 *
 * Every message is a key, never literal text: any key in lib/i18n/messages/en.ts, usually
 * "notify.*" or "error.*". Text is resolved in the active locale when the toast is raised, and
 * `{name}` placeholders are filled from `values`.
 *
 * API (all calls return the toast id, except `promise` and `dismiss`):
 *
 *   notify.success(key, values?, options?)
 *   notify.info(key, values?, options?)      about 4 s, longer for long text
 *   notify.warning(key, values?, options?)
 *   notify.error(key, values?, options?)     about 8 s; stays until closed when it has an action
 *   notify.loading(key, values?, options?)   stays until updated with the same id or dismissed
 *   notify.promise(task, { loading, success, error }, options?)   returns the task's promise
 *   notify.dismiss(id?)                      one toast, or all of them without an id
 *
 *   options = {
 *     id?: string,               defaults to the message key: the same event raised twice updates
 *                                one toast instead of stacking. Pass an id to share one toast
 *                                between several messages (for example loading, then success).
 *     action?: { labelKey, onAction },   one button, such as Undo. Clicking it closes the toast.
 *     description?: { key, values? },    a second, quieter line.
 *     announce?: boolean,        default true. Pass false when the page already announces the
 *                                same news in its own live region (offline status, rate limits),
 *                                so screen readers do not hear it twice.
 *   }
 *
 * Errors are announced assertively, everything else politely. Every toast has a close button,
 * pauses while hovered, focused, or while the tab is hidden, and can be swiped away.
 *
 * @example
 * // A batch of checks finished.
 * notify.success("notify.batchFinished", { done: 4, total: 5 }, { id: "batch" });
 *
 * @example
 * // Export: a loading toast that turns into success or an error. Then a toast with an Undo button.
 * await notify.promise(downloadExport(), {
 *   loading: { key: "notify.exportPreparing" },
 *   success: { key: "notify.exportDownloaded" },
 *   error: { key: "error.unknown" },
 * }, { id: "export" });
 *
 * notify.success("notify.brandingReset", {}, {
 *   id: TOAST_ID.brandReset,
 *   action: { labelKey: "notify.undo", onAction: () => restoreBrand(snapshot) },
 * });
 */

import { toast as sonnerToast, type ExternalToast } from "sonner";
import { TOAST_TIMING } from "@/lib/constants";
import type { MessageValues } from "@/lib/format-message";
import { translateActive, type MessageKey } from "@/lib/i18n/core";
import { en } from "@/lib/i18n/messages/en";
import { addNotification } from "@/lib/notifications-store";

/** Any message key in lib/i18n/messages/en.ts, resolved through the active locale when raised. */
export type NotifyKey = MessageKey | LegacyNotifyKey;

/**
 * Old short keys ("logoSaved", "logoQuota") from before localization.
 * @deprecated Pass the full key, such as "notify.logoSaved" or "error.logoQuota".
 */
export type LegacyNotifyKey = StripPrefix<MessageKey, "notify."> | StripPrefix<MessageKey, "error.">;

/** Keys with a prefix, with the prefix removed. */
type StripPrefix<Key extends string, Prefix extends string> = Key extends `${Prefix}${infer Rest}` ? Rest : never;

/** A message key with the values its template needs. */
export interface NotifyMessage {
  key: NotifyKey;
  values?: MessageValues;
}

/** One button on a toast. */
export interface NotifyAction {
  /** Key of the button label. */
  labelKey: NotifyKey;
  /** Runs when the button is pressed. The toast then closes. */
  onAction: () => void;
}

/** Options shared by every notify call. */
export interface NotifyOptions {
  /** Stable id. Defaults to the message key, so repeats update one toast. */
  id?: string;
  /** One button, such as Undo. */
  action?: NotifyAction;
  /** A second, quieter line. */
  description?: NotifyMessage;
  /** Announce to screen readers. Default true; pass false when the page already announces it. */
  announce?: boolean;
}

/** Messages for {@link notify.promise}. Success and error may depend on the result. */
export interface NotifyPromiseMessages<Result> {
  loading: NotifyMessage;
  success: NotifyMessage | ((result: Result) => NotifyMessage);
  error: NotifyMessage | ((error: unknown) => NotifyMessage);
}

/** Kinds of toast. */
export type NotifyType = "success" | "error" | "warning" | "info" | "loading";

/** Politeness of a screen reader announcement. */
export type Politeness = "polite" | "assertive";

/** The latest announcement for each live region. `count` changes on every announcement. */
export interface AnnouncementState {
  polite: { text: string; count: number };
  assertive: { text: string; count: number };
}

/** A raised toast, kept so it can be paused and resumed. */
interface ActiveToast {
  type: NotifyType;
  title: string;
  data: ExternalToast;
}

type Listener = () => void;

/** Sonner function for each kind of toast. */
const SONNER_BY_TYPE: Record<NotifyType, (message: string, data?: ExternalToast) => string | number> = {
  success: sonnerToast.success,
  error: sonnerToast.error,
  warning: sonnerToast.warning,
  info: sonnerToast.info,
  loading: sonnerToast.loading,
};

const EMPTY_ANNOUNCEMENTS: AnnouncementState = {
  polite: { text: "", count: 0 },
  assertive: { text: "", count: 0 },
};

const activeToasts = new Map<string, ActiveToast>();
const announcementListeners = new Set<Listener>();
let announcements: AnnouncementState = EMPTY_ANNOUNCEMENTS;
let isPaused = false;

/**
 * Resolve a key to an en.ts key. Accepts full keys ("notify.logoSaved", "error.logoQuota") and,
 * for callers not yet converted, the old short keys ("logoSaved"), looked up under "notify." then "error.".
 *
 * @param key - A message key or an old short key.
 * @returns The full message key.
 */
function resolveKey(key: NotifyKey): MessageKey {
  try {
    if (key in en) {
      return key as MessageKey;
    }
    const notifyKey = `notify.${key}`;
    if (notifyKey in en) {
      return notifyKey as MessageKey;
    }
    const errorKey = `error.${key}`;
    if (errorKey in en) {
      return errorKey as MessageKey;
    }
    return "error.unknown";
  } catch {
    return "error.unknown";
  }
}

/**
 * Turn a key and values into text in the active locale.
 *
 * @param key - Message key.
 * @param values - Values for the template's placeholders.
 * @returns The message text.
 */
function render(key: NotifyKey, values?: MessageValues): string {
  try {
    return translateActive(resolveKey(key), values ?? {});
  } catch {
    return translateActive("error.unknown");
  }
}

/**
 * How long a toast stays. Errors and warnings stay longer than success and info, toasts with an
 * action stay longer still, and long text gets extra reading time.
 *
 * @param type - Kind of toast.
 * @param textLength - Characters in the title and description.
 * @param hasAction - Whether the toast has a button.
 * @returns Milliseconds, or Infinity for toasts that stay until closed.
 */
function durationFor(type: NotifyType, textLength: number, hasAction: boolean): number {
  try {
    if (type === "loading") {
      return Infinity;
    }
    const isUrgent = type === "error" || type === "warning";
    if (isUrgent && hasAction) {
      return Infinity;
    }
    const base = isUrgent ? TOAST_TIMING.long : hasAction ? TOAST_TIMING.withAction : TOAST_TIMING.short;
    const reading = TOAST_TIMING.readingBase + textLength * TOAST_TIMING.perCharacter;
    return Math.min(Math.max(base, reading), TOAST_TIMING.max);
  } catch {
    return TOAST_TIMING.long;
  }
}

/**
 * Tell the live announcer to read a message.
 *
 * @param politeness - Which live region to use.
 * @param text - What to read.
 */
function announce(politeness: Politeness, text: string): void {
  try {
    if (!text) {
      return;
    }
    const previous = announcements[politeness];
    announcements = { ...announcements, [politeness]: { text, count: (previous?.count ?? 0) + 1 } };
    announcementListeners.forEach((listener) => listener?.());
  } catch {
    // The toast is still shown and can be reached with the hotkey.
  }
}

/**
 * Show a toast through Sonner, honouring the paused state.
 *
 * @param entry - The toast to show.
 */
function show(entry: ActiveToast): void {
  try {
    const data = isPaused && entry.type !== "loading" ? { ...entry.data, duration: Infinity } : entry.data;
    SONNER_BY_TYPE[entry.type]?.(entry.title, data);
  } catch {
    // Nothing more can be done; the announcement has still been made.
  }
}

/**
 * Forget a toast once it has closed.
 *
 * @param id - Toast id.
 */
function forget(id: string): void {
  try {
    activeToasts.delete(id);
  } catch {
    // Already gone.
  }
}

/**
 * Raise or update a toast.
 *
 * @param type - Kind of toast.
 * @param key - Message key.
 * @param values - Values for the template.
 * @param options - Id, action, description and announcement.
 * @returns The toast id.
 */
function raise(type: NotifyType, key: NotifyKey, values?: MessageValues, options?: NotifyOptions): string {
  try {
    const id = options?.id ?? key;
    const title = render(key, values);
    const description = options?.description ? render(options.description.key, options.description.values) : "";
    const action = options?.action;
    const data: ExternalToast = {
      id,
      // Always set, so updating a toast clears a description or action it had before.
      description: description || undefined,
      action: action
        ? {
            label: render(action.labelKey),
            onClick: () => {
              try {
                // Sonner closes the toast after an action without calling onDismiss.
                forget(id);
                action.onAction?.();
              } catch {
                // The toast closes; the action reports its own failure if it has one.
              }
            },
          }
        : undefined,
      duration: durationFor(type, title.length + description.length, Boolean(action)),
      onDismiss: () => forget(id),
      onAutoClose: () => forget(id),
    };
    const entry: ActiveToast = { type, title, data };
    activeToasts.set(id, entry);
    show(entry);
    if (type !== "loading") {
      // The panel behind the sidebar bell keeps one entry per toast id, so an update replaces it.
      addNotification({ id, tone: type, messageKey: resolveKey(key), values });
    }
    if (options?.announce !== false) {
      const spoken = description ? translateActive("toastAnnouncement", { message: title, description }) : title;
      announce(type === "error" ? "assertive" : "polite", spoken);
    }
    return id;
  } catch {
    return options?.id ?? key;
  }
}

/**
 * Show a success toast.
 *
 * @param key - Message key.
 * @param values - Values for the template.
 * @param options - Id, action, description and announcement.
 * @returns The toast id.
 */
function success(key: NotifyKey, values?: MessageValues, options?: NotifyOptions): string {
  try {
    return raise("success", key, values, options);
  } catch {
    return options?.id ?? key;
  }
}

/**
 * Show an error toast. Announced assertively.
 *
 * @param key - Message key.
 * @param values - Values for the template.
 * @param options - Id, action, description and announcement.
 * @returns The toast id.
 */
function error(key: NotifyKey, values?: MessageValues, options?: NotifyOptions): string {
  try {
    return raise("error", key, values, options);
  } catch {
    return options?.id ?? key;
  }
}

/**
 * Show a warning toast.
 *
 * @param key - Message key.
 * @param values - Values for the template.
 * @param options - Id, action, description and announcement.
 * @returns The toast id.
 */
function warning(key: NotifyKey, values?: MessageValues, options?: NotifyOptions): string {
  try {
    return raise("warning", key, values, options);
  } catch {
    return options?.id ?? key;
  }
}

/**
 * Show an information toast.
 *
 * @param key - Message key.
 * @param values - Values for the template.
 * @param options - Id, action, description and announcement.
 * @returns The toast id.
 */
function info(key: NotifyKey, values?: MessageValues, options?: NotifyOptions): string {
  try {
    return raise("info", key, values, options);
  } catch {
    return options?.id ?? key;
  }
}

/**
 * Show a loading toast. It stays until updated with the same id or dismissed.
 *
 * @param key - Message key.
 * @param values - Values for the template.
 * @param options - Id, description and announcement. Loading toasts take no action.
 * @returns The toast id.
 */
function loading(key: NotifyKey, values?: MessageValues, options?: NotifyOptions): string {
  try {
    return raise("loading", key, values, { ...options, action: undefined });
  } catch {
    return options?.id ?? key;
  }
}

/**
 * Show a loading toast while a task runs, then turn it into success or an error.
 *
 * @param task - A promise, or a function that starts one.
 * @param messages - Loading, success and error messages. Success and error may be functions of the outcome.
 * @param options - Id, description and announcement. The id defaults to the loading key.
 * @returns The task's own promise, so callers can await the result.
 */
function promise<Result>(
  task: Promise<Result> | (() => Promise<Result>),
  messages: NotifyPromiseMessages<Result>,
  options?: NotifyOptions,
): Promise<Result> {
  try {
    const id = options?.id ?? messages.loading.key;
    const shared = { ...options, id, action: undefined };
    loading(messages.loading.key, messages.loading.values, shared);
    const running = typeof task === "function" ? task() : task;
    running.then(
      (result) => {
        try {
          const message = typeof messages.success === "function" ? messages.success(result) : messages.success;
          success(message.key, message.values, shared);
        } catch {
          dismiss(id);
        }
      },
      (failure: unknown) => {
        try {
          const message = typeof messages.error === "function" ? messages.error(failure) : messages.error;
          error(message.key, message.values, shared);
        } catch {
          dismiss(id);
        }
      },
    );
    return running;
  } catch (failure) {
    error("error.unknown", {}, { ...options, action: undefined });
    return Promise.reject(failure);
  }
}

/**
 * Close one toast, or all of them.
 *
 * @param id - Toast id. Leave out to close every toast.
 */
function dismiss(id?: string): void {
  try {
    if (id === undefined) {
      activeToasts.clear();
      sonnerToast.dismiss();
      return;
    }
    forget(id);
    sonnerToast.dismiss(id);
  } catch {
    // The toast closes on its own timer.
  }
}

/** The one way to raise a notification toast. See the comment at the top of this file. */
export const notify = { success, error, warning, info, loading, promise, dismiss } as const;

/**
 * Pause or resume every toast timer. Used while keyboard focus is inside the toasts, so people
 * reading or tabbing through them are not raced by a timer. Resuming restarts each timer in full.
 *
 * @param paused - Whether timers should stop.
 */
export function setToastsPaused(paused: boolean): void {
  try {
    if (paused === isPaused) {
      return;
    }
    isPaused = paused;
    activeToasts.forEach((entry) => {
      if (Number.isFinite(entry.data.duration)) {
        show(entry);
      }
    });
  } catch {
    // Timers keep their previous state.
  }
}

/**
 * Subscribe to announcements. Designed for `useSyncExternalStore`.
 *
 * @param listener - Called on every announcement.
 * @returns A function that removes the subscription.
 */
export function subscribeToAnnouncements(listener: Listener): () => void {
  try {
    announcementListeners.add(listener);
    return () => {
      try {
        announcementListeners.delete(listener);
      } catch {
        // Already gone.
      }
    };
  } catch {
    return () => undefined;
  }
}

/**
 * The latest announcements.
 *
 * @returns Text and a change counter for each live region.
 */
export function getAnnouncements(): AnnouncementState {
  try {
    return announcements;
  } catch {
    return EMPTY_ANNOUNCEMENTS;
  }
}

/**
 * Announcements during server rendering: none.
 *
 * @returns Empty announcements.
 */
export function getServerAnnouncements(): AnnouncementState {
  try {
    return EMPTY_ANNOUNCEMENTS;
  } catch {
    return EMPTY_ANNOUNCEMENTS;
  }
}
