/** Shared constants: verdicts, limits, messages, display settings and everything used across features. */
import { DEFAULT_BRAND } from "@/lib/brand";
import { formatMessage } from "@/lib/format-message";
import { en, type MessageKey } from "@/lib/i18n/messages/en";

/** Keys of en.ts that start with a prefix, with the prefix removed. "" picks keys with no dot. */
type SectionKeys<Prefix extends string> = MessageKey extends infer Key
  ? Prefix extends ""
    ? Key extends `${string}.${string}`
      ? never
      : Key
    : Key extends `${Prefix}${infer Rest}`
      ? Rest
      : never
  : never;

/** A deprecated message object: English text for each key in one section of en.ts. */
type MessageSection<Prefix extends string> = { readonly [Key in SectionKeys<Prefix> & string]: string };

/**
 * Build a deprecated English message object from one section of lib/i18n/messages/en.ts,
 * so the old constant objects keep working with one source of truth.
 *
 * @param prefix - Key prefix such as "error.", or "" for interface copy without a prefix.
 * @returns English text keyed by the rest of each key.
 */
function messageSection<Prefix extends string>(prefix: Prefix): MessageSection<Prefix> {
  try {
    const section: Record<string, string> = {};
    for (const [key, value] of Object.entries(en)) {
      const matches = prefix === "" ? !key.includes(".") : key.startsWith(prefix);
      if (matches) {
        section[key.slice(prefix.length)] = value;
      }
    }
    return section as MessageSection<Prefix>;
  } catch {
    return {} as MessageSection<Prefix>;
  }
}

/** Default product name shown in the header and page metadata. Set in lib/brand.ts. */
export const APP_NAME = DEFAULT_BRAND.productName;

/** Path of the classification endpoint. */
export const CLASSIFY_ENDPOINT = "/api/classify";

/** Multipart form field that carries the photo. */
export const PHOTO_FIELD = "photo";

/** Name of the environment variable holding the TypeSafe API key. */
export const API_KEY_ENV_VAR = "LLM_KEY";

/** Header that opts a request into TypeSafe image support. */
export const IMAGE_SUPPORT_HEADER = "TypeSafe-Danger-Zone-Images";

/** Value for the image support header. */
export const IMAGE_SUPPORT_HEADER_VALUE = "true";

/**
 * Timeout for a single attempt against the TypeSafe API, in milliseconds.
 * Two attempts plus one backoff (11 + 1 + 11 = 23 seconds) stay inside SERVER_TIME_BUDGET_MS.
 */
export const MODEL_TIMEOUT_MS = 11000;

/** Retries after the first failed attempt against the TypeSafe API. */
export const MODEL_MAX_RETRIES = 1;

/** MIME type the browser converts every photo to before upload. */
export const UPLOAD_MIME_TYPE = "image/jpeg";

/** MIME types the server accepts. */
export const ACCEPTED_MIME_TYPES: readonly string[] = ["image/jpeg", "image/png"];

/** Largest upload the server accepts, kept under Vercel's 4.5 MB request limit. */
export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;

/** Jev accepts images whose sides are each between these two pixel sizes. */
export const MIN_IMAGE_SIDE_PX = 280;

export const MAX_IMAGE_SIDE_PX = 1568;

/** JPEG quality used when the browser re-encodes a photo. */
export const UPLOAD_JPEG_QUALITY = 0.88;

/** Fill colour behind photos that need padding to reach the minimum size. */
export const PADDING_FILL = "#ffffff";

/** At or above this probability the photo is called a hot dog. */
export const HOT_DOG_THRESHOLD = 0.7;

/** At or below this probability the photo is called not a hot dog. */
export const NOT_HOT_DOG_THRESHOLD = 0.3;

/** Verdict identifiers shared by the server and the client. */
export const VERDICT = {
  hotDog: "hot-dog",
  notHotDog: "not-hot-dog",
  unsure: "unsure",
} as const;

/** The question put to Jev, and what counts as yes and no. */
export const HOT_DOG_QUESTION = "Does `photo` show a hot dog?";

export const HOT_DOG_YES = "A hot dog is visible: a sausage or frankfurter served in a sliced bun, with or without toppings.";

export const HOT_DOG_NO =
  "No hot dog is visible. This includes a sausage with no bun, other sandwiches, burgers, other food, and anything that is not food.";

/** @deprecated Use `t("…")` from lib/i18n. Derived from lib/i18n/messages/en.ts (English only). Interface copy used in more than one place. */
export const COPY = messageSection("");

/** @deprecated Use `t("error.…")` from lib/i18n. Derived from lib/i18n/messages/en.ts (English only). Messages shown to people when something goes wrong. */
export const ERROR_MESSAGE = {
  ...messageSection("error."),
  tooSmallSides: formatMessage(en["error.tooSmallSides"], { minSidePx: MIN_IMAGE_SIDE_PX }),
  tooLargeSides: formatMessage(en["error.tooLargeSides"], { maxSidePx: MAX_IMAGE_SIDE_PX }),
} as const;

/** localStorage key for display settings. */
export const DISPLAY_STORAGE_KEY = "hdon.display";

/** Attributes set on the root element to drive theming. */
export const ROOT_ATTRIBUTE = {
  theme: "data-theme",
  textSize: "data-text",
  contrast: "data-contrast",
  motion: "data-motion",
} as const;

/** Values used for root attributes. */
export const THEME = { system: "system", light: "light", dark: "dark" } as const;

/** Text size steps: body text is 12px at small, 14px at standard (the default) and 16px at large. */
export const TEXT_SIZE = { small: "small", standard: "standard", large: "large" } as const;

export const CONTRAST_MORE = "more";

export const MOTION_REDUCE = "reduce";

/** Page background per theme, used for the browser chrome on phones. Mirrors --bg in globals.css. */
export const THEME_COLOR = { light: "#ffffff", dark: "#14161a" } as const;

/** Media queries for each device colour scheme. */
export const LIGHT_SCHEME_QUERY = "(prefers-color-scheme: light)";

/** Media query used to follow the device theme. */
export const DARK_SCHEME_QUERY = "(prefers-color-scheme: dark)";

/** Choices offered in the display settings dialog. */
export const THEME_OPTIONS = [
  { value: THEME.light, label: en["theme.light"] },
  { value: THEME.dark, label: en["theme.dark"] },
  { value: THEME.system, label: en["theme.system"] },
] as const;

export const TEXT_SIZE_OPTIONS = [
  { value: TEXT_SIZE.small, label: en["textSize.small"] },
  { value: TEXT_SIZE.standard, label: en["textSize.standard"] },
  { value: TEXT_SIZE.large, label: en["textSize.large"] },
] as const;

/*
 * Client photo check.
 * Used by components/organisms/checker/* (checker, photo-picker, check-list, verdict-panel),
 * lib/use-photo-check.ts, lib/check-types.ts, lib/check-rate-limit.ts, lib/photo-hash.ts,
 * lib/pick-photo.ts, lib/request-verdict.ts, lib/describe-result.ts and lib/prepare-image.ts.
 */

/**
 * Longest the browser waits for an answer, in milliseconds. Set above the server's
 * 30 second limit so a slow check that is still working is not cut short.
 */
export const CHECK_TIMEOUT_MS = 35000;

/** After this many milliseconds a check is shown as still working. */
export const CHECK_SLOW_AFTER_MS = 5000;

/** Checks allowed in each rate limit window. */
export const RATE_LIMIT_MAX_CHECKS = 10;

/** Length of the sliding rate limit window, in milliseconds. */
export const RATE_LIMIT_WINDOW_MS = 60000;

/** Longest wait accepted from the server or from saved data, so a bad value or a clock change cannot lock the app. */
export const RATE_LIMIT_MAX_WAIT_MS = 10 * 60 * 1000;

/** Wait used when the server asks for a pause without saying how long, in milliseconds. */
export const RATE_LIMIT_DEFAULT_WAIT_MS = 30000;

/** localStorage key for recent check times, shared by every open tab. */
export const RATE_LIMIT_STORAGE_KEY = "hdon.checks";

/** Header the server may send with a 429 response. */
export const RETRY_AFTER_HEADER = "Retry-After";

/** How often the wait countdown updates, in milliseconds. */
export const COUNTDOWN_TICK_MS = 500;

/** Results remembered for this page, keyed by the fingerprint of the prepared photo. */
export const RESULT_CACHE_LIMIT = 100;

/** Digest used to fingerprint prepared photos. */
export const PHOTO_HASH_ALGORITHM = "SHA-256";

/** File name given to the prepared photo in the upload. */
export const UPLOAD_FILE_NAME = "photo.jpg";

/** JPEG quality used for a second attempt when the first encode is over the upload limit. */
export const UPLOAD_JPEG_FALLBACK_QUALITY = 0.72;

/** Largest file the browser will try to open, in bytes. */
export const MAX_SOURCE_BYTES = 40 * 1024 * 1024;

/** Largest photo the browser will try to draw, in pixels. Covers 108 megapixel phone cameras. */
export const MAX_SOURCE_AREA_PX = 150_000_000;

/** Largest canvas iOS Safari will draw, in pixels. */
export const MAX_CANVAS_AREA_PX = 16_777_216;

/** Photos checked at the same time. */
export const CHECK_CONCURRENCY = 2;

/** Most photos that can wait to be checked at once. Photos over this are skipped with a message. */
export const MAX_BATCH_SIZE = 20;

/** Most photos kept in the list. The oldest finished ones are dropped first. */
export const CHECK_ITEMS_LIMIT = 60;

/** In a batch, progress is announced to screen readers each time this many more photos are finished. */
export const PROGRESS_ANNOUNCE_STEP = 5;

/** Why a running check was stopped. Kept on the AbortSignal as its reason. */
export const CHECK_ABORT_REASON = {
  cancelled: "cancelled",
  timeout: "timeout",
  unmounted: "unmounted",
} as const;

/**
 * Interface copy for the photo check. Every entry is one whole message; `{name}` placeholders
 * are filled with formatMessage from lib/format-message.ts. Entries ending in One / Other are
 * the singular and plural forms of the same message.
  *
 * @deprecated Use `t("check.…")` from lib/i18n. Derived from lib/i18n/messages/en.ts (English only).
 */
export const CHECK_COPY = messageSection("check.");

/**
 * Why a photo could not be checked, keyed by the client error code stored on the item.
 * Server failures also keep the server's own `code` (see ERROR_CODE) and message on the item.
  *
 * @deprecated Use `t("check.error.…")` from lib/i18n. Derived from lib/i18n/messages/en.ts (English only).
 */
export const CHECK_MESSAGE = messageSection("check.error.");

/** @deprecated Use `t("check.notice.…")` from lib/i18n. Derived from lib/i18n/messages/en.ts (English only). Messages about photos that were offered but not added to the list. */
export const CHECK_NOTICE = messageSection("check.notice.");

/**
 * Messages for queue events the hook reports through its `onEvent` option, meant for toasts.
 * Keyed by event code. `photosSkipped` events use CHECK_NOTICE[event.notice.code] instead.
  *
 * @deprecated Use `t("check.event.…")` from lib/i18n. Derived from lib/i18n/messages/en.ts (English only).
 */
export const CHECK_EVENT_MESSAGE = messageSection("check.event.");

/** Stable ids for queue events, so a repeated event updates its toast instead of adding one. */
export const CHECK_EVENT_ID = {
  connection: "check-connection",
  pause: "check-pause",
  runPrefix: "check-run-",
  skippedPrefix: "check-skipped-",
} as const;

/*
 * Server classify route.
 * Used by app/api/classify/route.ts and lib/server/*. Nothing here is secret, but none of it
 * is needed in the browser either.
 */

/** HTTP status codes the classify route returns. */
export const HTTP_STATUS = {
  noContent: 204,
  badRequest: 400,
  unauthorized: 401,
  forbidden: 403,
  methodNotAllowed: 405,
  payloadTooLarge: 413,
  unsupportedMediaType: 415,
  unprocessableEntity: 422,
  tooManyRequests: 429,
  /** Non-standard: the client went away before the answer was ready. Nobody reads this response. */
  clientClosedRequest: 499,
  internalServerError: 500,
  badGateway: 502,
  serviceUnavailable: 503,
  gatewayTimeout: 504,
} as const;

/** First SDK backoff delay before a retry, in milliseconds. */
export const MODEL_BACKOFF_INITIAL_MS = 500;

/** Longest SDK backoff delay, and the longest upstream Retry-After the SDK will wait for, in milliseconds. */
export const MODEL_BACKOFF_MAX_MS = 1000;

/** SDK log level. Set explicitly so TYPESAFE_LOG_LEVEL=debug cannot make the SDK log photo bytes. */
export const MODEL_LOG_LEVEL = "warn";

/** Multipart content type the route accepts. */
export const MULTIPART_CONTENT_TYPE = "multipart/form-data";

/** Room allowed for multipart boundaries and part headers on top of the photo itself, in bytes. */
export const MULTIPART_OVERHEAD_BYTES = 64 * 1024;

/** Largest request body the route will read, in bytes. */
export const MAX_REQUEST_BYTES = MAX_UPLOAD_BYTES + MULTIPART_OVERHEAD_BYTES;

/** Requests one client may make in each server rate limit window. */
export const SERVER_RATE_LIMIT_PER_CLIENT = 20;

/** Longest client key kept, in characters. Longer header values are cut so they cannot use up memory. */
export const CLIENT_KEY_MAX_LENGTH = 64;

/** Bucket shared by every request whose address cannot be read. */
export const SHARED_CLIENT_KEY = "shared";

/** Headers that carry the client address, in the order they are trusted. */
export const FORWARDED_FOR_HEADER = "x-forwarded-for";

export const REAL_IP_HEADER = "x-real-ip";

/** Retry-After sent when the upstream asks for a pause without saying how long, in seconds. */
export const DEFAULT_RETRY_AFTER_SECONDS = 10;

/** Longest Retry-After passed on to the browser, in seconds. */
export const MAX_RETRY_AFTER_SECONDS = 300;

/** Characters of the photo fingerprint written to logs. */
export const LOG_HASH_PREFIX_LENGTH = 12;

/** Response header names and values set by the classify route. */
export const CACHE_CONTROL_HEADER = "Cache-Control";

export const NO_STORE = "no-store";

export const ALLOW_HEADER = "Allow";

export const ALLOWED_METHODS = "OPTIONS, POST";

export const CONTENT_TYPE_HEADER = "content-type";

export const CONTENT_LENGTH_HEADER = "content-length";

/** Debug header saying whether an answer came from the server cache, a shared call or a new call. */
export const RESULT_SOURCE_HEADER = "X-Result-Source";

export const RESULT_SOURCE = { cache: "cache", store: "store", shared: "shared", model: "model" } as const;

/** Event names written to the server log. */
export const LOG_EVENT = {
  modelAnswered: "classify.model_answered",
  modelFailed: "classify.model_failed",
  badAnswer: "classify.model_bad_answer",
  unexpected: "classify.unexpected_error",
  feedbackReceived: "feedback.received",
  feedbackUnexpected: "feedback.unexpected_error",
  webhookDelivered: "webhook.delivered",
  webhookFailed: "webhook.failed",
  webhookMisconfigured: "webhook.misconfigured",
  fallback: "classify.fallback",
  breakerOpened: "classify.jev_breaker_opened",
} as const;

/**
 * Stable, machine-readable failure codes sent as `code` in every failure body.
 * The browser translates by code; `message` stays as the English fallback.
 * Values never change once shipped. Add new codes instead of renaming old ones.
 */
export const ERROR_CODE = {
  missingKey: "missing_key",
  rejectedKey: "rejected_key",
  methodNotAllowed: "method_not_allowed",
  invalidRequest: "invalid_request",
  uploadIncomplete: "upload_incomplete",
  noPhoto: "no_photo",
  tooManyPhotos: "too_many_photos",
  wrongType: "wrong_type",
  notAnImage: "not_an_image",
  tooLarge: "too_large",
  badDimensions: "bad_dimensions",
  unreadableImage: "unreadable_image",
  rateLimited: "rate_limited",
  busy: "busy",
  upstreamTimeout: "upstream_timeout",
  upstreamUnavailable: "upstream_unavailable",
  cancelled: "cancelled",
  unknown: "unknown",
  storageUnavailable: "storage_unavailable",
  adminTokenRequired: "admin_token_required",
  adminTokenInvalid: "admin_token_invalid",
  logoUnsafe: "logo_unsafe",
  dailyLimit: "daily_limit",
  /** Sent by proxy.ts for API requests without a valid sign-in. proxy.ts keeps its own copy of this value. */
  unauthorized: "unauthorized",
} as const;

/** Path of the feedback endpoint. */
export const FEEDBACK_ENDPOINT = "/api/feedback";

/** Ratings a person can give a check. */
export const FEEDBACK_RATING = { up: "up", down: "down" } as const;

/** What the photo really showed, offered with a "down" rating. */
export const FEEDBACK_EXPECTED = { hotDog: "hot-dog", notHotDog: "not-hot-dog", other: "other" } as const;

/** Longest feedback comment accepted, in characters after trimming. */
export const FEEDBACK_COMMENT_MAX_LENGTH = 500;

/** Largest feedback request body accepted, in bytes. */
export const FEEDBACK_MAX_BYTES = 4096;

/** Fields a feedback body may contain. Anything else is rejected. */
export const FEEDBACK_FIELDS: readonly string[] = ["checkId", "rating", "verdict", "probability", "expected", "comment"];

/** Feedback requests one client may make in each server rate limit window. */
export const FEEDBACK_RATE_LIMIT_PER_CLIENT = 20;

/** Feedback remembered per instance for de-duplication, by check id. */
export const FEEDBACK_SEEN_MAX_ENTRIES = 2000;

/** How long feedback is remembered for de-duplication, in milliseconds. */
export const FEEDBACK_SEEN_TTL_MS = 24 * 60 * 60 * 1000;

/** Format of a check id: a lowercase version 4 UUID from crypto.randomUUID. */
export const CHECK_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

/** JSON content type. */
export const JSON_CONTENT_TYPE = "application/json";

/** Messages for feedback failures. English fallbacks; the browser translates by code. */
export const FEEDBACK_MESSAGE = {
  invalid: "That feedback could not be read. Reload the page and try again.",
  tooLarge: "That feedback is too long to send. Shorten it and try again.",
  commentTooLong: `That comment is too long. Keep it to ${FEEDBACK_COMMENT_MAX_LENGTH} characters or fewer.`,
  limited: "You have sent a lot of feedback in a short time. Wait a little and try again.",
} as const;

export const USER_AGENT_HEADER = "User-Agent";

/**
 * Time from the start of a request by which webhook work must finish, in milliseconds.
 * `after` callbacks share the route's maxDuration (30 s for classify, 10 s for feedback).
 */
export const CLASSIFY_AFTER_DEADLINE_MS = 29000;

export const FEEDBACK_AFTER_DEADLINE_MS = 9000;

/*
 * White-label branding.
 * Deployer defaults live in lib/brand.ts. Everything below supports the per-browser
 * branding options in display settings (lib/brand-store.ts, lib/brand-logo.ts, lib/brand-color.ts).
 */

/** localStorage key for the custom product name and accent colour. Kept small so the boot script reads it quickly. */
export const BRAND_STORAGE_KEY = "hdon.brand";

/** localStorage key for the custom logo data URL. Separate so a large logo never blocks saving the name or colour. */
export const BRAND_LOGO_STORAGE_KEY = "hdon.brand.logo";

/** Longest custom product name, in characters. */
export const BRAND_NAME_MAX_LENGTH = 40;

/** Custom properties on the root element that carry the brand colours. Mirrors the --brand-* tokens in globals.css. */
export const BRAND_PROPERTY = {
  accent: "--brand-accent",
  onAccent: "--brand-on-accent",
  negative: "--brand-negative",
  onNegative: "--brand-on-negative",
} as const;

/** Text colours placed on brand colours. Dark matches --ink; black is the fallback when dark is not enough. */
export const ON_COLOR = { dark: "#14161b", light: "#ffffff", black: "#000000" } as const;

/** Lowest contrast ratio allowed between a brand colour and its text (WCAG AA for normal text). */
export const MIN_TEXT_CONTRAST = 4.5;

/** Longest side of a raster logo after downscaling, in pixels. */
export const LOGO_MAX_SIDE_PX = 256;

/** Largest raster logo file accepted before downscaling. */
export const LOGO_RASTER_MAX_BYTES = 5 * 1024 * 1024;

/** Largest SVG logo file accepted. SVGs are stored as they are, so this keeps them small. */
export const LOGO_SVG_MAX_BYTES = 100 * 1024;

/** Longest stored logo data URL, in characters. Leaves plenty of room in localStorage. */
export const LOGO_DATA_URL_MAX_LENGTH = 400_000;

/** Raster logo MIME types accepted. */
export const LOGO_RASTER_TYPES: readonly string[] = ["image/png", "image/jpeg", "image/webp"];

/** SVG MIME type and file extension. */
export const LOGO_SVG_TYPE = "image/svg+xml";

export const LOGO_SVG_EXTENSION = ".svg";

/** Value for the logo file input's accept attribute. */
export const LOGO_ACCEPT = [...LOGO_RASTER_TYPES, LOGO_SVG_TYPE, LOGO_SVG_EXTENSION].join(",");

/** Formats a raster logo is re-encoded to, tried in order until one fits. */
export const LOGO_OUTPUT_TYPES: readonly string[] = ["image/png", "image/webp"];

/** Quality used when a logo is re-encoded as WebP. */
export const LOGO_OUTPUT_QUALITY = 0.92;

/** Error codes for logo uploads. Text lives in ERROR_MESSAGE and is filled in at display time. */
export const LOGO_ERROR_CODE = {
  wrongType: "logo_wrong_type",
  tooLarge: "logo_too_large",
  tooDetailed: "logo_too_detailed",
  unreadable: "logo_unreadable",
  quota: "logo_quota",
  blocked: "logo_blocked",
  unknown: "logo_unknown",
} as const;

/** Upload limits in display units, used to fill the logo hint and error templates. */
export const LOGO_LIMIT_VALUES = {
  rasterMb: LOGO_RASTER_MAX_BYTES / (1024 * 1024),
  svgKb: LOGO_SVG_MAX_BYTES / 1024,
} as const;

/** Stable toast ids, so the same event raised again updates its toast instead of adding another. */
export const TOAST_ID = {
  brandLogo: "brand-logo",
  brandReset: "brand-reset",
  brandRestored: "brand-restored",
  brandShared: "brand-shared",
} as const;

/** How long toasts stay, in milliseconds. Longer text stays longer, up to `max`. */
export const TOAST_TIMING = {
  /** Success and info. */
  short: 4000,
  /** Errors and warnings. */
  long: 8000,
  /** Success and info toasts that offer an action such as Undo. */
  withAction: 10000,
  /** Reading time: a base plus a little per character. */
  readingBase: 1000,
  perCharacter: 60,
  max: 20000,
} as const;

/** Most toasts shown at once; older ones wait in the stack. */
export const TOAST_VISIBLE_LIMIT = 3;

/** Gap between expanded toasts, in pixels (Sonner takes a number). */
export const TOAST_GAP_PX = 12;

/** Environment variable holding the optional admin token for shared branding changes. */
export const ADMIN_TOKEN_ENV_VAR = "ADMIN_TOKEN";

/** Request headers. */
export const ADMIN_TOKEN_HEADER = "X-Admin-Token";

export const CLIENT_ID_HEADER = "X-Client-Id";

export const LOCALE_HEADER = "X-Locale";

/** An anonymous per-browser id: 8 to 64 letters, digits, dashes or underscores. Anything else is ignored. */
export const CLIENT_ID_PATTERN = /^[A-Za-z0-9_-]{8,64}$/;

/** Database tables, functions and the storage bucket created by supabase/migrations/0001_hot_dog_or_not.sql. */
export const DB_TABLE = {
  checks: "hdon_checks",
  feedback: "hdon_feedback",
  branding: "hdon_branding",
  webhookDeliveries: "hdon_webhook_deliveries",
} as const;

export const DB_FUNCTION = {
  takeRateLimit: "hdon_take_rate_limit",
  analytics: "hdon_analytics",
} as const;

export const BRANDING_BUCKET = "hdon-branding";

export const BRANDING_ROW_ID = "default";

/** Postgres error code for a foreign key violation. */
export const PG_FOREIGN_KEY_VIOLATION = "23503";

/** Storage failures of the same kind are logged at most once in this many milliseconds. */
export const STORAGE_LOG_THROTTLE_MS = 60000;

/**
 * After a storage call on the photo check path fails or times out, such calls skip the database
 * for this many milliseconds and use the in-memory fallback at once, so an outage costs one
 * timeout instead of one per call. Background writes keep trying.
 */
export const STORAGE_HOT_PATH_BACKOFF_MS = 30000;

/** Rate limit scopes: per-client requests per window, and whether the shared database counter is also used. */
export const RATE_LIMIT_SCOPE = {
  classify: { bucket: "classify", limit: SERVER_RATE_LIMIT_PER_CLIENT, shared: true },
  feedback: { bucket: "feedback", limit: FEEDBACK_RATE_LIMIT_PER_CLIENT, shared: true },
  brandingWrite: { bucket: "branding-write", limit: 10, shared: true },
  brandingRead: { bucket: "branding-read", limit: 60, shared: false },
  analytics: { bucket: "analytics", limit: 30, shared: false },
} as const;

/** Separator in shared rate limit bucket names, as in "classify:ip:203.0.113.7". */
export const RATE_LIMIT_BUCKET_IP = ":ip:";

/** Analytics window: default, smallest and largest number of days. */
export const ANALYTICS_DEFAULT_DAYS = 30;

export const ANALYTICS_MIN_DAYS = 1;

export const ANALYTICS_MAX_DAYS = 90;

export const ANALYTICS_DAYS_PARAM = "days";

/** Where data came from in the analytics and branding responses. */
export const DATA_SOURCE = { supabase: "supabase", none: "none" } as const;

export const BRANDING_ENDPOINT = "/api/branding";

export const BRANDING_LOGO_ENDPOINT = "/api/branding/logo";

/** Methods each route answers, for Allow headers. HEAD comes with GET automatically. */
export const ANALYTICS_ALLOWED_METHODS = "GET, HEAD, OPTIONS";

export const BRANDING_ALLOWED_METHODS = "DELETE, GET, HEAD, OPTIONS, PUT";

/** How long the shared branding row is kept in memory before reading it again, in milliseconds. */
export const BRANDING_CACHE_TTL_MS = 10000;

/** Largest branding update body, in bytes. */
export const BRANDING_MAX_BYTES = 2048;

/** Fields a branding update may contain. Anything else is rejected. */
export const BRANDING_FIELDS: readonly string[] = ["productName", "accentColor", "logoPath"];

/** Accent colours must be exactly #rrggbb. */
export const ACCENT_COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/;

/** Multipart field that carries a logo upload. */
export const LOGO_FIELD = "logo";

/** Largest shared logo, in bytes. Matches the bucket's file size limit. */
export const BRANDING_LOGO_MAX_BYTES = 512 * 1024;

/** Folder for shared logos inside the bucket. File names are the SHA-256 of the bytes. */
export const BRANDING_LOGO_FOLDER = "logos";

/** Shape of a logo path this server created, so PUT cannot point at arbitrary objects. */
export const BRANDING_LOGO_PATH_PATTERN = /^logos\/[0-9a-f]{64}\.(png|jpg|webp|svg)$/;

/** File extension for each stored logo type. */
export const LOGO_EXTENSION: Readonly<Record<string, string>> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  [LOGO_SVG_TYPE]: "svg",
};

/** Cache-Control for stored logos. Safe to cache for a year because the file name changes with the bytes. */
export const LOGO_CACHE_CONTROL = "31536000";

/** Query parameter that busts caches of the logo URL when branding changes. */
export const LOGO_VERSION_PARAM = "v";

/** Messages for storage, branding and analytics failures. English fallbacks; the browser translates by code. */
export const STORAGE_MESSAGE = {
  unavailable: "Shared settings are not available right now. Changes stay in this browser only.",
  adminTokenRequired: "Changing the shared branding needs an admin token. Enter it and try again.",
  adminTokenInvalid: "That admin token was not accepted. Check it and try again.",
  invalidBranding: "Those branding settings could not be saved. Check them and try again.",
  nameTooLong: `That name is too long. Keep it to ${BRAND_NAME_MAX_LENGTH} characters or fewer.`,
  invalidDays: `Choose a number of days from ${ANALYTICS_MIN_DAYS} to ${ANALYTICS_MAX_DAYS}.`,
  logoTooLarge: `That logo is too large to share. Use a file under ${BRANDING_LOGO_MAX_BYTES / 1024} KB.`,
  logoUnsafe: "That SVG has scripts or links to other files, so it cannot be used. Export a plain SVG and try again.",
  limited: "Too many requests in a short time. Wait a little and try again.",
} as const;

/** Server log events for the storage layer and the new routes. */
export const STORAGE_LOG_EVENT = {
  failed: "storage.failed",
  feedbackOrphan: "storage.feedback_without_check",
  analyticsUnexpected: "analytics.unexpected_error",
  brandingUnexpected: "branding.unexpected_error",
  brandingChanged: "branding.changed",
} as const;

/*
 * Backup classifier (OpenAI), used only when Jev fails on the provider side.
 * See lib/server/providers/ and docs/api.md, section Backup classifier.
 */

/** Model providers. */
export const PROVIDER = { jev: "jev", openai: "openai" } as const;

/** Response header naming the provider that produced the answer (missing for answers reused from storage). */
export const RESULT_PROVIDER_HEADER = "X-Result-Provider";

/*
 * Features: results history, export and feedback.
 * Used by lib/records-store.ts, lib/export-records.ts, lib/feedback-sync.ts
 * and components/organisms/results/**.
 */

/** localStorage key for finished checks. Never holds image data. */
export const RECORDS_STORAGE_KEY = "hdon.records";

/** Version written with stored records, so the shape can change later. */
export const RECORDS_STORAGE_VERSION = 1;

/** Most finished checks kept in this browser. The oldest are dropped first. */
export const RECORDS_LIMIT = 500;

/** Byte order mark so spreadsheet apps open CSV exports as UTF-8. */
export const UTF8_BOM = "﻿";

/** Wait before retrying feedback when the server gave no Retry-After. */
export const FEEDBACK_RETRY_DEFAULT_SECONDS = 30;

/** File names kept per skip reason when photos are offered; the rest are counted only. */
export const NOTICE_NAMES_LIMIT = 5;

/** Characters kept from a long file name before it is shortened in the middle. */
export const FILE_NAME_DISPLAY_LENGTH = 32;

/*
 * Dashboard data (lib/dashboard-data.ts, lib/mock-data.ts) and the Gallery and Reports pages.
 */

/** URL parameter that turns mock data on ("true") or off ("false"). */
export const DASHBOARD_MOCK_PARAM = "mockData";

/** sessionStorage key that remembers mock mode for the tab. */
export const DASHBOARD_MOCK_STORAGE_KEY = "hdon.mockData";

/** Longest side of a stored thumbnail, in pixels, and its JPEG quality. */
export const THUMBNAIL_SIDE_PX = 240;

export const THUMBNAIL_JPEG_QUALITY = 0.7;

/** Newest records that keep a thumbnail. Older ones drop it first when storage is full. */
export const THUMBNAIL_RECORD_LIMIT = 60;

/**
 * Layout of the monthly report PDF (lib/report-pdf.ts). Lengths in millimetres, font sizes in
 * points, colours as greys (0 black to 255 white).
 */
export const REPORT_PDF = {
  pageWidth: 210,
  pageHeight: 297,
  margin: 18,
  footerSpace: 8,
  ptToMm: 0.3528,
  titleSize: 18,
  headingSize: 11,
  bodySize: 9.5,
  smallSize: 8,
  rowHeight: 6.5,
  rowPadding: 2,
  gapSmall: 2,
  gapMedium: 4,
  gapLarge: 10,
  labelWidth: 32,
  summaryWidth: 100,
  /** Right edges of the numeric columns, measured from the left margin. */
  columnRights: [92, 118, 146, 174] as const,
  ink: 20,
  inkMuted: 100,
  rule: 210,
  ruleStrong: 40,
  ruleWidth: 0.2,
  ruleStrongWidth: 0.4,
} as const;

/** Tones a notification can have. Loading toasts are never recorded. */
export const NOTIFICATION_TONES = ["success", "error", "warning", "info"] as const;
