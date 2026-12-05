import {
  CONTRAST_MORE,
  DARK_SCHEME_QUERY,
  DISPLAY_STORAGE_KEY,
  MOTION_REDUCE,
  ROOT_ATTRIBUTE,
  TEXT_SIZE,
  THEME,
} from "@/lib/constants";

/** Theme chosen in display settings. */
export type ThemeChoice = (typeof THEME)[keyof typeof THEME];

/** Text size chosen in display settings. */
export type TextSize = (typeof TEXT_SIZE)[keyof typeof TEXT_SIZE];

/** Everything a person can change in display settings. */
export interface DisplayPreferences {
  theme: ThemeChoice;
  textSize: TextSize;
  highContrast: boolean;
  reduceMotion: boolean;
  readAloud: boolean;
}

/** Settings used until a person changes them, and during server rendering. */
export const DEFAULT_PREFERENCES: DisplayPreferences = {
  theme: THEME.system,
  textSize: TEXT_SIZE.standard,
  highContrast: false,
  reduceMotion: false,
  readAloud: false,
};

/**
 * Script that runs before the first paint so saved settings apply without a flash.
 * It mirrors `applyPreferences` and must stay dependency free.
 */
export const DISPLAY_BOOT_SCRIPT = `(function(){try{var saved=JSON.parse(localStorage.getItem(${JSON.stringify(
  DISPLAY_STORAGE_KEY,
)})||"{}")||{};var root=document.documentElement;var theme=saved.theme==="${THEME.light}"||saved.theme==="${
  THEME.dark
}"?saved.theme:(matchMedia("${DARK_SCHEME_QUERY}").matches?"${THEME.dark}":"${THEME.light}");root.setAttribute("${
  ROOT_ATTRIBUTE.theme
}",theme);if(saved.textSize){root.setAttribute("${
  ROOT_ATTRIBUTE.textSize
}",saved.textSize);}if(saved.highContrast){root.setAttribute("${
  ROOT_ATTRIBUTE.contrast
}","${CONTRAST_MORE}");}if(saved.reduceMotion){root.setAttribute("${
  ROOT_ATTRIBUTE.motion
}","${MOTION_REDUCE}");}}catch(error){}})();`;

type Listener = () => void;

const listeners = new Set<Listener>();
let current: DisplayPreferences = DEFAULT_PREFERENCES;
let hasLoaded = false;

/**
 * Read saved settings from localStorage, falling back to defaults for anything missing or invalid.
 *
 * @returns The saved settings.
 */
function readStored(): DisplayPreferences {
  try {
    const saved = JSON.parse(window.localStorage.getItem(DISPLAY_STORAGE_KEY) ?? "{}") ?? {};
    const themes: string[] = Object.values(THEME);
    const sizes: string[] = Object.values(TEXT_SIZE);
    return {
      theme: themes.includes(saved?.theme) ? saved.theme : DEFAULT_PREFERENCES.theme,
      textSize: sizes.includes(saved?.textSize) ? saved.textSize : DEFAULT_PREFERENCES.textSize,
      highContrast: saved?.highContrast === true,
      reduceMotion: saved?.reduceMotion === true,
      readAloud: saved?.readAloud === true,
    };
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

/**
 * Set or remove an attribute on the root element.
 *
 * @param name - Attribute name.
 * @param value - Attribute value, or `null` to remove the attribute.
 */
function setRootAttribute(name: string, value: string | null): void {
  try {
    const root = document.documentElement;
    if (value === null) {
      root?.removeAttribute(name);
      return;
    }
    root?.setAttribute(name, value);
  } catch {
    // Styling falls back to the defaults when the document is unavailable.
  }
}

/**
 * Match the phone's browser chrome to the page background of the active theme.
 */
function syncBrowserChrome(): void {
  try {
    const background = window.getComputedStyle(document.documentElement).getPropertyValue("--bg")?.trim();
    if (!background) {
      return;
    }
    document.querySelectorAll('meta[name="theme-color"]').forEach((meta) => meta?.setAttribute("content", background));
  } catch {
    // The browser chrome keeps the colour from the page metadata.
  }
}

/**
 * Apply settings to the page by setting attributes on the root element.
 *
 * @param preferences - Settings to apply.
 */
function applyPreferences(preferences: DisplayPreferences): void {
  try {
    const prefersDark = window.matchMedia?.(DARK_SCHEME_QUERY)?.matches === true;
    const deviceTheme = prefersDark ? THEME.dark : THEME.light;
    const theme = preferences?.theme === THEME.system ? deviceTheme : preferences?.theme;
    setRootAttribute(ROOT_ATTRIBUTE.theme, theme ?? deviceTheme);
    setRootAttribute(
      ROOT_ATTRIBUTE.textSize,
      preferences?.textSize === TEXT_SIZE.standard ? null : (preferences?.textSize ?? null),
    );
    setRootAttribute(ROOT_ATTRIBUTE.contrast, preferences?.highContrast ? CONTRAST_MORE : null);
    setRootAttribute(ROOT_ATTRIBUTE.motion, preferences?.reduceMotion ? MOTION_REDUCE : null);
    syncBrowserChrome();
  } catch {
    // Styling falls back to the defaults when the document is unavailable.
  }
}

/**
 * Re-apply the theme when the device switches between light and dark.
 */
function handleDeviceThemeChange(): void {
  try {
    applyPreferences(getPreferences());
  } catch {
    // Nothing to recover: the previous theme stays in place.
  }
}

/**
 * Subscribe to settings changes. Designed for `useSyncExternalStore`.
 *
 * @param listener - Called whenever settings change.
 * @returns A function that removes the subscription.
 */
export function subscribeToPreferences(listener: Listener): () => void {
  try {
    listeners.add(listener);
    applyPreferences(getPreferences());
    const deviceTheme = window.matchMedia?.(DARK_SCHEME_QUERY);
    deviceTheme?.addEventListener?.("change", handleDeviceThemeChange);
    return () => {
      try {
        listeners.delete(listener);
        deviceTheme?.removeEventListener?.("change", handleDeviceThemeChange);
      } catch {
        // The listener is already gone.
      }
    };
  } catch {
    return () => undefined;
  }
}

/**
 * Current settings in the browser. Reads localStorage the first time it is called.
 *
 * @returns The current settings.
 */
export function getPreferences(): DisplayPreferences {
  try {
    if (!hasLoaded) {
      current = readStored();
      hasLoaded = true;
    }
    return current;
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

/**
 * Settings used while rendering on the server.
 *
 * @returns The default settings.
 */
export function getServerPreferences(): DisplayPreferences {
  try {
    return DEFAULT_PREFERENCES;
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

/**
 * Change one or more settings, apply them to the page, and save them.
 *
 * @param changes - Settings to change.
 */
export function updatePreferences(changes: Partial<DisplayPreferences>): void {
  try {
    current = { ...getPreferences(), ...changes };
    applyPreferences(current);
    try {
      window.localStorage.setItem(DISPLAY_STORAGE_KEY, JSON.stringify(current));
    } catch {
      // Storage can be blocked (private windows). The change still applies to this visit.
    }
    listeners.forEach((listener) => listener?.());
  } catch {
    // Leave the previous settings in place.
  }
}
