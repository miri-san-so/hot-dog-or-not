/**
 * Toasts for the results features (history, export, feedback), raised through `notify`.
 * Keeps every toast key of these features in one place, so a change to the notify key format
 * touches only `toNotifyKey`.
 */

import type { MessageValues } from "@/lib/format-message";
import { notify, type NotifyKey, type NotifyOptions } from "@/lib/notify";

/** Toast keys used by the results features. Each one is "notify.<key>" in lib/i18n/messages/en.ts. */
export type ResultsToastKey =
  | "undo"
  | "exportDownloaded"
  | "exportFailed"
  | "feedbackSent"
  | "feedbackSaved"
  | "feedbackQueued"
  | "feedbackLimited"
  | "feedbackFailed"
  | "feedbackRejected"
  | "recordsCleared"
  | "recordsRestored";

/** Options with the action label typed as a results toast key. */
export interface ResultsToastOptions extends Omit<NotifyOptions, "action"> {
  action?: { labelKey: ResultsToastKey; onAction: () => void };
}

/**
 * Turn a results toast key into the key notify expects.
 *
 * @param key - Results toast key.
 * @returns The notify key.
 */
function toNotifyKey(key: ResultsToastKey): NotifyKey {
  try {
    return `notify.${key}` satisfies NotifyKey;
  } catch {
    return "error.unknown";
  }
}

/**
 * Convert results toast options to notify options.
 *
 * @param options - Results toast options.
 * @returns Notify options.
 */
function toNotifyOptions(options?: ResultsToastOptions): NotifyOptions | undefined {
  try {
    if (!options) {
      return undefined;
    }
    const { action, ...rest } = options;
    return action ? { ...rest, action: { labelKey: toNotifyKey(action.labelKey), onAction: action.onAction } } : rest;
  } catch {
    return undefined;
  }
}

/**
 * Raise a success toast.
 *
 * @param key - Results toast key.
 * @param values - Template values.
 * @param options - Toast options.
 * @returns The toast id.
 */
function success(key: ResultsToastKey, values?: MessageValues, options?: ResultsToastOptions): string {
  try {
    return notify.success(toNotifyKey(key), values, toNotifyOptions(options));
  } catch {
    return options?.id ?? key;
  }
}

/**
 * Raise an information toast.
 *
 * @param key - Results toast key.
 * @param values - Template values.
 * @param options - Toast options.
 * @returns The toast id.
 */
function info(key: ResultsToastKey, values?: MessageValues, options?: ResultsToastOptions): string {
  try {
    return notify.info(toNotifyKey(key), values, toNotifyOptions(options));
  } catch {
    return options?.id ?? key;
  }
}

/**
 * Raise a warning toast.
 *
 * @param key - Results toast key.
 * @param values - Template values.
 * @param options - Toast options.
 * @returns The toast id.
 */
function warning(key: ResultsToastKey, values?: MessageValues, options?: ResultsToastOptions): string {
  try {
    return notify.warning(toNotifyKey(key), values, toNotifyOptions(options));
  } catch {
    return options?.id ?? key;
  }
}

/**
 * Raise an error toast.
 *
 * @param key - Results toast key.
 * @param values - Template values.
 * @param options - Toast options.
 * @returns The toast id.
 */
function error(key: ResultsToastKey, values?: MessageValues, options?: ResultsToastOptions): string {
  try {
    return notify.error(toNotifyKey(key), values, toNotifyOptions(options));
  } catch {
    return options?.id ?? key;
  }
}

/** Toasts for the results features. */
export const notifyResults = { success, info, warning, error } as const;
