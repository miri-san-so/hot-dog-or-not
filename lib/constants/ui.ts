/** Constants used by one page or component: Home, Gallery, Reports, the tour and the pickers. */
import { DEFAULT_BRAND } from "@/lib/brand";

/** Path requested to sign out, and loaded afterwards so the browser asks for the sign-in again. */
export const SIGN_OUT_PATH = "/";

/** Deliberately wrong user name and password sent to replace the browser's saved sign-in. */
export const SIGN_OUT_USER = "signed-out";

/** Route of the gallery, where past checks are kept. */
export const GALLERY_HREF = "/gallery";

/** Days in the Home charts. */
export const HOME_CHART_DAYS = 7;

/** Rows shown in the Home activity table before "Show more", and added by each press. */
export const HOME_ACTIVITY_PAGE_SIZE = 10;

/** Placeholder rows in the Home activity table while the data is loading. */
export const HOME_ACTIVITY_SKELETON_ROWS = 6;

/** Heights of the placeholder columns in the Home charts while loading. Fixed, never random, so the server and the client render the same. */
export const HOME_CHART_SKELETON_HEIGHTS: readonly string[] = ["55%", "30%", "70%", "45%", "20%", "60%", "85%"];

/** Widths of the placeholders in the Home chart headers while loading. */
export const HOME_CHART_SKELETON_WIDTH = {
  key: "14rem",
  total: "6rem",
  tick: "1rem",
  label: "2rem",
} as const;

/** Units for relative times on Home, largest first, with their length in seconds. */
export const HOME_RELATIVE_UNITS: ReadonlyArray<{ unit: Intl.RelativeTimeFormatUnit; seconds: number }> = [
  { unit: "year", seconds: 365 * 24 * 60 * 60 },
  { unit: "month", seconds: 30 * 24 * 60 * 60 },
  { unit: "week", seconds: 7 * 24 * 60 * 60 },
  { unit: "day", seconds: 24 * 60 * 60 },
  { unit: "hour", seconds: 60 * 60 },
  { unit: "minute", seconds: 60 },
  { unit: "second", seconds: 1 },
];

/** Stable toast ids for result features. */
export const RESULTS_TOAST_ID = {
  export: "results-export",
  feedback: "results-feedback",
  records: "results-records",
} as const;

/** Placeholder rows shown while the reports table loads, and placeholder tiles for the gallery. */
export const REPORTS_SKELETON_ROWS = 6;

/** Placeholder widths (rem) for the Reports table cells: month name, a count, the agreement percent and the Download button. */
export const REPORTS_SKELETON_WIDTH = {
  month: "7rem",
  count: "2rem",
  agreement: "3rem",
  action: "5.5rem",
} as const;

export const GALLERY_SKELETON_TILES = 10;

/** Load states of a photo in a PhotoFrame. "ready" is an image that was already cached, so it appears without a fade. */
export const PHOTO_STATUS = {
  loading: "loading",
  loaded: "loaded",
  ready: "ready",
  failed: "failed",
} as const;

/** Photos on one gallery page. Divides evenly into two, three, five and six columns. */
export const GALLERY_PAGE_SIZE = 30;

/** Most toasts kept in the notification panel for this tab. The oldest are dropped first. */
export const NOTIFICATIONS_LIMIT = 30;

/** sessionStorage key for the notification history, so a reload keeps it for the tab. */
export const NOTIFICATIONS_STORAGE_KEY = "hdon.notifications";

/** Version written with the stored notifications, so the shape can change later. */
export const NOTIFICATIONS_STORAGE_VERSION = 1;

/** Space in pixels kept between the notification panel and the bottom of the screen. */
export const NOTIFICATIONS_VIEWPORT_MARGIN = 16;

/** Gap in pixels between the sidebar edge (or the top bar) and the notification panel. */
export const NOTIFICATIONS_PANEL_GAP = 8;

/** Where a notification button sits, which decides how its panel is placed. */
export const NOTIFICATIONS_PLACEMENT = {
  sidebar: "sidebar",
  topbar: "topbar",
} as const;

/** Space in pixels kept between the date picker popover and the edge of the viewport. */
export const DATE_PICKER_VIEWPORT_MARGIN = 8;

/** Gap in pixels between the date picker trigger and its popover. */
export const DATE_PICKER_GAP = 4;

/** Format of the date strings the date picker takes and gives back. */
export const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Space in pixels kept between the colour picker popover and the edge of the viewport. */
export const COLOR_PICKER_VIEWPORT_MARGIN = 8;

/** Gap in pixels between the colour picker trigger and its popover. */
export const COLOR_PICKER_GAP = 4;

/** Largest hue in degrees on the colour picker's hue slider. */
export const COLOR_PICKER_HUE_MAX = 360;

/** Percent that an arrow key moves the colour picker's saturation and brightness. */
export const COLOR_PICKER_KEY_STEP = 1;

/** Percent that Shift and an arrow key move the colour picker's saturation and brightness. */
export const COLOR_PICKER_KEY_STEP_LARGE = 10;

/** Accent colours offered in Settings, Branding. The default brand colour comes first. */
export const BRAND_ACCENT_PRESETS: readonly string[] = [
  DEFAULT_BRAND.accent,
  "#1d4ed8",
  "#0e7490",
  "#15803d",
  "#b45309",
  "#c2331f",
  "#9d174d",
  "#14161b",
];
