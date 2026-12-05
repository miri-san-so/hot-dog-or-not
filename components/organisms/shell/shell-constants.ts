/**
 * Shell constants: routes, the sidebar storage key and its pre-paint boot script.
 * Kept here (not in lib/) because only the shell uses them.
 */

/** localStorage key for the collapsed sidebar. */
export const SIDEBAR_STORAGE_KEY = "hot-dog-or-not.sidebar";

/** Stored value and <html data-sidebar> value for a collapsed sidebar. */
export const SIDEBAR_COLLAPSED = "collapsed";

/** <html> attribute that carries the sidebar state, read by CSS before React hydrates. */
export const SIDEBAR_ATTRIBUTE = "data-sidebar";

/** Default signed-in user name when BASIC_AUTH_USER is not set. */
export const DEFAULT_USER_NAME = "hotdog";

/** Routes in the sidebar, in order. `labelKey` and `icon` are resolved by the nav list. */
export const NAV_ITEMS = [
  { href: "/", labelKey: "nav.home", icon: "home" },
  { href: "/reports", labelKey: "nav.reports", icon: "reports" },
  { href: "/gallery", labelKey: "nav.gallery", icon: "gallery" },
  { href: "/settings", labelKey: "nav.settings", icon: "settings" },
] as const;

/**
 * Runs before the first paint: applies a saved collapsed sidebar so the layout never shifts.
 * Mirrors lib/display-preferences.ts DISPLAY_BOOT_SCRIPT.
 */
export const SIDEBAR_BOOT_SCRIPT = `(function(){try{if(localStorage.getItem(${JSON.stringify(
  SIDEBAR_STORAGE_KEY,
)})===${JSON.stringify(SIDEBAR_COLLAPSED)}){document.documentElement.setAttribute(${JSON.stringify(
  SIDEBAR_ATTRIBUTE,
)},${JSON.stringify(SIDEBAR_COLLAPSED)});}}catch(error){}})();`;
