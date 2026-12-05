/**
 * Localization for components: everything from lib/i18n/core.ts plus the React hooks.
 *
 * - `useT()` gives a stable `translate(key, values?)` for the active locale.
 * - `useLocale()` gives the active locale and re-renders when it changes.
 *
 * Server code and app/layout.tsx import from "@/lib/i18n/core" instead, which has no React.
 */

import { useCallback, useSyncExternalStore } from "react";
import type { MessageValues } from "@/lib/format-message";
import {
  getLocale,
  getServerLocale,
  subscribeToLocale,
  translate,
  type Locale,
  type MessageKey,
  type Translate,
} from "@/lib/i18n/core";

export * from "@/lib/i18n/core";

/**
 * The active locale in a component. Re-renders when it changes.
 *
 * @returns The locale.
 */
export function useLocale(): Locale {
  return useSyncExternalStore(subscribeToLocale, getLocale, getServerLocale);
}

/**
 * A stable translate function for the active locale. Changes identity only when the locale changes.
 *
 * @returns `translate(key, values?)`.
 */
export function useT(): Translate {
  const locale = useLocale();
  return useCallback((key: MessageKey, values?: MessageValues) => translate(locale, key, values), [locale]);
}

