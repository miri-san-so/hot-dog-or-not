/**
 * Localization core: English, German and Italian. Safe to import on the server (no React).
 * Components import from "@/lib/i18n", which adds the `useT` and `useLocale` hooks.
 *
 * - `translate(locale, key, values?)` fills a message template; falls back to English, then to the key.
 * - `useT()` gives components a stable `translate(key, values?)` for the active locale.
 * - `getLocale()` / `setLocale()` read and change the locale outside React. The choice is saved in
 *   localStorage ("hdon.locale"); with nothing saved it follows navigator.languages, else English.
 * - `<html lang>` follows the locale: set by LOCALE_BOOT_SCRIPT before the first paint, then on change.
 * - `formatNumber`, `formatPercent`, `formatDateTime` format with the active locale.
 * - `getSpeechLang()` is the language for read-aloud utterances.
 *
 * Messages live in lib/i18n/messages/*.ts. en.ts is the source of truth; de.ts and it.ts must
 * contain every key.
 */

import { formatMessage, type MessageValues } from "@/lib/format-message";
import { de } from "@/lib/i18n/messages/de";
import { en, type MessageKey } from "@/lib/i18n/messages/en";
import { it } from "@/lib/i18n/messages/it";

export type { MessageKey } from "@/lib/i18n/messages/en";
export type { MessageValues } from "@/lib/format-message";

/** Supported locales. */
export const LOCALES = ["en", "de", "it"] as const;

/** A supported locale. */
export type Locale = (typeof LOCALES)[number];

/** Locale used when nothing else matches. */
export const DEFAULT_LOCALE: Locale = "en";

/** localStorage key for the chosen locale. */
export const LOCALE_STORAGE_KEY = "hdon.locale";

/** Each language in its own name, for the language picker. Not translated on purpose. */
export const LOCALE_NAMES: Readonly<Record<Locale, string>> = { en: "English", de: "Deutsch", it: "Italiano" };

/** Language tag for speech synthesis per locale. */
const SPEECH_LANG: Readonly<Record<Locale, string>> = { en: "en-GB", de: "de-DE", it: "it-IT" };

/** Messages per locale. */
const MESSAGES: Readonly<Record<Locale, Readonly<Record<MessageKey, string>>>> = { en, de, it };

/** A translate function bound to a locale. */
export type Translate = (key: MessageKey, values?: MessageValues) => string;

type Listener = () => void;

const listeners = new Set<Listener>();
let current: Locale = DEFAULT_LOCALE;
let hasLoaded = false;

/**
 * Script that runs before the first paint so <html lang> matches the saved or browser locale.
 * Mirrors `detectLocale` and must stay dependency free.
 */
export const LOCALE_BOOT_SCRIPT = `(function(){try{var supported=${JSON.stringify(
  LOCALES,
)};var locale=null;try{locale=localStorage.getItem(${JSON.stringify(
  LOCALE_STORAGE_KEY,
)});}catch(storageError){}if(supported.indexOf(locale)<0){locale=null;var languages=navigator.languages||[navigator.language];for(var index=0;index<languages.length&&!locale;index++){var primary=String(languages[index]||"").toLowerCase().split("-")[0];if(supported.indexOf(primary)>=0){locale=primary;}}}document.documentElement.setAttribute("lang",locale||${JSON.stringify(
  DEFAULT_LOCALE,
)});}catch(error){}})();`;

/**
 * Whether a value is a supported locale.
 *
 * @param value - Anything.
 * @returns Whether it is one of LOCALES.
 */
export function isLocale(value: unknown): value is Locale {
  try {
    return typeof value === "string" && (LOCALES as readonly string[]).includes(value);
  } catch {
    return false;
  }
}

/**
 * Fill a message for a locale. Falls back to English, then to the key itself.
 *
 * @param locale - Locale to use.
 * @param key - Message key.
 * @param values - Values for the template's placeholders.
 * @returns The message text.
 */
export function translate(locale: Locale, key: MessageKey, values?: MessageValues): string {
  try {
    const template = MESSAGES[locale]?.[key] ?? en[key] ?? key;
    return formatMessage(template, values ?? {});
  } catch {
    return key;
  }
}

/**
 * Pick the locale: the saved one, else the first browser language we support, else English.
 *
 * @returns The locale.
 */
function detectLocale(): Locale {
  try {
    let saved: string | null = null;
    try {
      saved = window.localStorage.getItem(LOCALE_STORAGE_KEY);
    } catch {
      // Storage blocked: follow the browser.
    }
    if (isLocale(saved)) {
      return saved;
    }
    const languages = window.navigator?.languages?.length ? window.navigator.languages : [window.navigator?.language];
    for (const language of languages) {
      const primary = (language ?? "").toLowerCase().split("-")[0];
      if (isLocale(primary)) {
        return primary;
      }
    }
    return DEFAULT_LOCALE;
  } catch {
    return DEFAULT_LOCALE;
  }
}

/**
 * Set <html lang> to the locale.
 *
 * @param locale - Locale to apply.
 */
function applyLocale(locale: Locale): void {
  try {
    if (document.documentElement?.getAttribute("lang") !== locale) {
      document.documentElement?.setAttribute("lang", locale);
    }
  } catch {
    // The page keeps its previous lang attribute.
  }
}

/**
 * Subscribe to locale changes. Designed for `useSyncExternalStore`.
 *
 * @param listener - Called when the locale changes.
 * @returns A function that removes the subscription.
 */
export function subscribeToLocale(listener: Listener): () => void {
  try {
    listeners.add(listener);
    applyLocale(getLocale());
    return () => {
      try {
        listeners.delete(listener);
      } catch {
        // Already gone.
      }
    };
  } catch {
    return () => undefined;
  }
}

/**
 * The active locale. Detects it the first time it is called in the browser.
 *
 * @returns The locale.
 */
export function getLocale(): Locale {
  try {
    if (typeof window === "undefined") {
      return DEFAULT_LOCALE;
    }
    if (!hasLoaded) {
      current = detectLocale();
      hasLoaded = true;
    }
    return current;
  } catch {
    return DEFAULT_LOCALE;
  }
}

/**
 * Locale used while rendering on the server.
 *
 * @returns English.
 */
export function getServerLocale(): Locale {
  try {
    return DEFAULT_LOCALE;
  } catch {
    return DEFAULT_LOCALE;
  }
}

/**
 * Change the locale, apply it to <html lang>, and save it. Setting the same locale again does nothing.
 *
 * @param locale - The new locale.
 */
export function setLocale(locale: Locale): void {
  try {
    if (!isLocale(locale) || locale === getLocale()) {
      return;
    }
    current = locale;
    applyLocale(locale);
    try {
      window.localStorage.setItem(LOCALE_STORAGE_KEY, locale);
    } catch {
      // Storage blocked: the change applies to this visit.
    }
    listeners.forEach((listener) => listener?.());
  } catch {
    // The previous locale stays.
  }
}

/**
 * Translate with the active locale, outside React (for example in notify or event handlers).
 *
 * @param key - Message key.
 * @param values - Values for the template.
 * @returns The message text.
 */
export function translateActive(key: MessageKey, values?: MessageValues): string {
  try {
    return translate(getLocale(), key, values);
  } catch {
    return key;
  }
}

/**
 * Format a number with the active locale.
 *
 * @param value - The number.
 * @param options - Intl.NumberFormat options.
 * @returns The formatted number.
 */
export function formatNumber(value: number, options?: Intl.NumberFormatOptions): string {
  try {
    return new Intl.NumberFormat(getLocale(), options).format(value);
  } catch {
    return String(value);
  }
}

/**
 * Format a fraction from 0 to 1 as a whole percent with the active locale ("72 %" in German).
 *
 * @param fraction - Value from 0 to 1.
 * @returns The formatted percent.
 */
export function formatPercent(fraction: number): string {
  try {
    return new Intl.NumberFormat(getLocale(), { style: "percent", maximumFractionDigits: 0 }).format(fraction);
  } catch {
    return `${Math.round((fraction ?? 0) * 100)}%`;
  }
}

/**
 * Format a date and time with the active locale.
 *
 * @param value - Date, timestamp or ISO string.
 * @param options - Intl.DateTimeFormat options. Defaults to medium date and short time.
 * @returns The formatted date and time.
 */
export function formatDateTime(value: Date | number | string, options?: Intl.DateTimeFormatOptions): string {
  try {
    const date = value instanceof Date ? value : new Date(value);
    return new Intl.DateTimeFormat(getLocale(), options ?? { dateStyle: "medium", timeStyle: "short" }).format(date);
  } catch {
    return String(value);
  }
}

/**
 * Language tag for read-aloud utterances, from the active locale.
 *
 * @returns A BCP 47 tag such as "de-DE".
 */
export function getSpeechLang(): string {
  try {
    return SPEECH_LANG[getLocale()] ?? SPEECH_LANG.en;
  } catch {
    return SPEECH_LANG.en;
  }
}
