/**
 * Shared constants for the Hot Dog or Not app.
 * Strings used in more than one place live here so the client and server stay in sync.
 */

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

/** Short description used for page metadata. Set in lib/brand.ts. */
export const APP_DESCRIPTION = DEFAULT_BRAND.description;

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

/** Number of earlier checks kept on screen. */
export const HISTORY_LIMIT = 6;

/** Verdict identifiers shared by the server and the client. */
export const VERDICT = {
  hotDog: "hot-dog",
  notHotDog: "not-hot-dog",
  unsure: "unsure",
} as const;

/** @deprecated Use `t("verdict.…")` from lib/i18n. Derived from lib/i18n/messages/en.ts (English only). Headline shown for each verdict. */
export const VERDICT_TITLE: Record<string, string> = {
  [VERDICT.hotDog]: en["verdict.hot-dog"],
  [VERDICT.notHotDog]: en["verdict.not-hot-dog"],
  [VERDICT.unsure]: en["verdict.unsure"],
};

/** Supporting sentence shown for the unsure verdict. */
/** @deprecated Use `t("verdict.unsureHint")`. */
export const UNSURE_HINT = en["verdict.unsureHint"];

/** Labels at each end of the likelihood scale. */
/** @deprecated Use `t("verdict.scaleNo")` and `t("verdict.scaleYes")`. */
export const SCALE_LABEL_NO = en["verdict.scaleNo"];
/** @deprecated Use `t("verdict.scaleYes")`. */
export const SCALE_LABEL_YES = en["verdict.scaleYes"];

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

/** File type of the monthly PDF report, also its file extension. */
export const REPORT_PDF_FORMAT = "pdf";

/** Path requested to sign out, and loaded afterwards so the browser asks for the sign-in again. */
export const SIGN_OUT_PATH = "/";

/** Deliberately wrong user name and password sent to replace the browser's saved sign-in. */
export const SIGN_OUT_USER = "signed-out";

/** Route of the gallery, where past checks are kept. */
export const GALLERY_HREF = "/gallery";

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

/** Upstream status the TypeSafe API uses when it is overloaded. */
export const UPSTREAM_OVERLOADED_STATUS = 529;

/** Upstream statuses the SDK retries. 429 is left out so its Retry-After goes straight back to the browser. */
export const UPSTREAM_RETRY_STATUSES: readonly number[] = [408, 500, 502, 503, 504, UPSTREAM_OVERLOADED_STATUS];

/** Upstream 4xx statuses that mean the photo itself was refused. */
export const UPSTREAM_IMAGE_REJECTED_STATUSES: readonly number[] = [400, 415, 422];

/** Upstream status for a photo over the size limit. */
export const UPSTREAM_TOO_LARGE_STATUS = 413;

/** First SDK backoff delay before a retry, in milliseconds. */
export const MODEL_BACKOFF_INITIAL_MS = 500;

/** Longest SDK backoff delay, and the longest upstream Retry-After the SDK will wait for, in milliseconds. */
export const MODEL_BACKOFF_MAX_MS = 1000;

/** SDK log level. Set explicitly so TYPESAFE_LOG_LEVEL=debug cannot make the SDK log photo bytes. */
export const MODEL_LOG_LEVEL = "warn";

/**
 * Time from the start of a request after which the route stops waiting for the model, in milliseconds.
 * Covers reading the upload too, and leaves 5 seconds of the 30 second maxDuration for the response.
 */
export const SERVER_TIME_BUDGET_MS = 25000;

/** Least time that must remain in the budget before a new model call is started, in milliseconds. */
export const SERVER_MIN_MODEL_BUDGET_MS = 3000;

/** Multipart content type the route accepts. */
export const MULTIPART_CONTENT_TYPE = "multipart/form-data";

/** Room allowed for multipart boundaries and part headers on top of the photo itself, in bytes. */
export const MULTIPART_OVERHEAD_BYTES = 64 * 1024;

/** Largest request body the route will read, in bytes. */
export const MAX_REQUEST_BYTES = MAX_UPLOAD_BYTES + MULTIPART_OVERHEAD_BYTES;

/** Requests one client may make in each server rate limit window. */
export const SERVER_RATE_LIMIT_PER_CLIENT = 20;

/** New model calls one server instance may start in each window, across all clients. */
export const SERVER_RATE_LIMIT_UPSTREAM = 120;

/** Length of the server rate limit window, in milliseconds. */
export const SERVER_RATE_LIMIT_WINDOW_MS = 60000;

/** Most clients tracked at once. The least recently seen are dropped first. */
export const SERVER_RATE_LIMIT_MAX_CLIENTS = 5000;

/** Longest client key kept, in characters. Longer header values are cut so they cannot use up memory. */
export const CLIENT_KEY_MAX_LENGTH = 64;

/** Bucket shared by every request whose address cannot be read. */
export const SHARED_CLIENT_KEY = "shared";

/** Bucket used for the per-instance ceiling on model calls. */
export const UPSTREAM_LIMIT_KEY = "upstream";

/** Headers that carry the client address, in the order they are trusted. */
export const FORWARDED_FOR_HEADER = "x-forwarded-for";
export const REAL_IP_HEADER = "x-real-ip";

/** Retry-After sent when the upstream asks for a pause without saying how long, in seconds. */
export const DEFAULT_RETRY_AFTER_SECONDS = 10;

/** Longest Retry-After passed on to the browser, in seconds. */
export const MAX_RETRY_AFTER_SECONDS = 300;

/** Answers kept per server instance, keyed by the SHA-256 of the photo bytes. */
export const SERVER_RESULT_CACHE_MAX_ENTRIES = 500;

/** How long a remembered answer stays valid, in milliseconds. */
export const SERVER_RESULT_CACHE_TTL_MS = 10 * 60 * 1000;

/** Digest used to fingerprint uploads on the server (node:crypto name). */
export const SERVER_HASH_ALGORITHM = "sha256";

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

/** Environment variables that turn on webhook notifications. Set by the deployer only. */
export const WEBHOOK_URL_ENV_VAR = "WEBHOOK_URL";
export const WEBHOOK_SECRET_ENV_VAR = "WEBHOOK_SECRET";

/** Webhook event types. */
export const WEBHOOK_EVENT = {
  checkCompleted: "check.completed",
  feedbackSubmitted: "feedback.submitted",
} as const;

/** Webhook request headers. */
export const WEBHOOK_SIGNATURE_HEADER = "X-Webhook-Signature";
export const WEBHOOK_TIMESTAMP_HEADER = "X-Webhook-Timestamp";
export const WEBHOOK_ID_HEADER = "X-Webhook-Id";
export const WEBHOOK_EVENT_HEADER = "X-Webhook-Event";
export const USER_AGENT_HEADER = "User-Agent";
export const WEBHOOK_USER_AGENT = "photo-check-webhook/1";

/** Prefix of the signature header value, naming the algorithm. */
export const WEBHOOK_SIGNATURE_PREFIX = "sha256=";

/** How far a receiver should allow the timestamp to drift before rejecting a delivery, in seconds. */
export const WEBHOOK_SIGNATURE_TOLERANCE_SECONDS = 300;

/** Prefix of webhook event ids. */
export const WEBHOOK_EVENT_ID_PREFIX = "evt_";

/** Hosts allowed over plain http, for local development only. */
export const WEBHOOK_LOCAL_HOSTS: readonly string[] = ["localhost", "127.0.0.1", "[::1]"];

/** Timeout for one webhook attempt, in milliseconds. */
export const WEBHOOK_TIMEOUT_MS = 5000;

/** Pause before the single webhook retry, in milliseconds. */
export const WEBHOOK_RETRY_DELAY_MS = 500;

/** Least time worth starting a webhook attempt with, in milliseconds. */
export const WEBHOOK_MIN_ATTEMPT_MS = 1000;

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

/*
 * Notification toasts (lib/notify.ts, components/organisms/toast/**).
 */

/**
 * Toast messages, raised by key through `notify` in lib/notify.ts. `notify` also accepts any
 * ERROR_MESSAGE key, so keys here must not repeat one of those. Templates use {name} placeholders.
  *
 * @deprecated Use `t("notify.…")` from lib/i18n. Derived from lib/i18n/messages/en.ts (English only).
 */
export const NOTIFY_MESSAGE = messageSection("notify.");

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

/*
 * Server storage (Supabase) and the analytics and branding routes.
 * Used by lib/server/*, app/api/analytics, app/api/branding and the shared types in
 * lib/analytics.ts and lib/branding-api.ts. Placed last because it builds on the branding
 * limits above. Nothing here is secret: only environment variable names live here.
 */

/** Environment variables for the optional Supabase storage layer. Both must be set to turn it on. */
export const SUPABASE_URL_ENV_VAR = "SUPABASE_URL";
export const SUPABASE_SERVICE_ROLE_KEY_ENV_VAR = "SUPABASE_SERVICE_ROLE_KEY";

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

/** Default timeout for any Supabase request, in milliseconds. */
export const SUPABASE_FETCH_TIMEOUT_MS = 8000;

/** Tighter timeouts for calls on the photo check path, in milliseconds. A slow database is skipped, not waited for. */
export const SUPABASE_RATE_LIMIT_TIMEOUT_MS = 800;
export const SUPABASE_LOOKUP_TIMEOUT_MS = 800;

/** Timeout for background writes and for the analytics and branding routes, in milliseconds. */
export const SUPABASE_WRITE_TIMEOUT_MS = 4000;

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

/** Paths of the analytics and branding endpoints. */
export const ANALYTICS_ENDPOINT = "/api/analytics";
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

/** Environment variables for the daily caps on new model calls. Unset means the default; 0 or empty turns a cap off. */
export const DAILY_CHECK_LIMIT_PER_CLIENT_ENV_VAR = "DAILY_CHECK_LIMIT_PER_CLIENT";
export const DAILY_CHECK_LIMIT_TOTAL_ENV_VAR = "DAILY_CHECK_LIMIT_TOTAL";

/** Default daily caps on new model calls, per client and across all clients. */
export const DAILY_CHECK_LIMIT_PER_CLIENT_DEFAULT = 500;
export const DAILY_CHECK_LIMIT_TOTAL_DEFAULT = 5000;

/** Length of the daily window, in milliseconds. Windows are aligned to the Unix epoch, so they reset at 00:00 UTC. */
export const DAILY_WINDOW_MS = 24 * 60 * 60 * 1000;

/** Shared bucket names for the daily caps, as in "classify:day:ip:203.0.113.7" and "classify:day:all". */
export const DAILY_CLIENT_BUCKET_PREFIX = "classify:day:ip:";
export const DAILY_TOTAL_BUCKET = "classify:day:all";

/** Most clients tracked by the in-memory daily counter. The least recently seen are dropped first. */
export const DAILY_MAX_TRACKED_CLIENTS = 10000;

/*
 * Backup classifier (OpenAI), used only when Jev fails on the provider side.
 * See lib/server/providers/ and docs/api.md, section Backup classifier.
 */

/** Model providers. */
export const PROVIDER = { jev: "jev", openai: "openai" } as const;

/** Response header naming the provider that produced the answer (missing for answers reused from storage). */
export const RESULT_PROVIDER_HEADER = "X-Result-Provider";

/** Environment variables for the backup. The backup is off while BACKUP_LLM_KEY is empty. */
export const BACKUP_LLM_KEY_ENV_VAR = "BACKUP_LLM_KEY";
export const BACKUP_LLM_MODEL_ENV_VAR = "BACKUP_LLM_MODEL";

/**
 * Jev's limits while a backup is configured: one attempt, no retries, so a failing Jev leaves
 * room for the backup inside SERVER_TIME_BUDGET_MS. Without a backup, MODEL_TIMEOUT_MS and
 * MODEL_MAX_RETRIES apply as before.
 */
export const JEV_TIMEOUT_WITH_BACKUP_MS = 9000;

/** Longest a backup call may take, and the time kept free for it while Jev runs, in milliseconds. */
export const BACKUP_TIMEOUT_MS = 10000;

/** Least time worth starting a backup call with, in milliseconds. */
export const BACKUP_MIN_BUDGET_MS = 3000;

/** Least time Jev gets when a backup is configured, in milliseconds. */
export const JEV_MIN_BUDGET_MS = 2000;

/** Jev circuit breaker (only used when a backup is configured): failures in a row, and cool-down. */
export const JEV_BREAKER_FAILURE_THRESHOLD = 3;
export const JEV_BREAKER_COOLDOWN_MS = 60000;

/**
 * OpenAI Responses API endpoint and default backup model.
 * Checked on 2026-12-05 against developers.openai.com: the models page and the GPT-6 Luna model
 * page (cheapest listed model, "most efficient model for focused, high-volume tasks", text and
 * image input, reasoning.effort none to max, logprobs not listed), the images and vision guide
 * (input_image with detail low, high, auto or original), the structured outputs guide and the
 * Responses API reference (POST /v1/responses, recommended for new projects).
 * Whether Luna accepts `temperature` is not stated, so the request leaves it out.
 * Override the model with BACKUP_LLM_MODEL.
 */
export const OPENAI_RESPONSES_URL = "https://api.openai.com/v1/responses";
export const OPENAI_DEFAULT_MODEL = "gpt-6-luna";

/** Image detail sent to OpenAI. Low is cheap and enough for a yes or no about food. */
export const OPENAI_IMAGE_DETAIL = "low";

/** Reasoning effort sent to OpenAI. "none" is the fastest; the model's default is "medium". */
export const OPENAI_REASONING_EFFORT = "none";

/** Most output tokens for the backup answer, which is one small JSON object (the API minimum is 16; reasoning counts too). */
export const OPENAI_MAX_OUTPUT_TOKENS = 64;

/** Name of the structured output schema, and the one property it requires. */
export const OPENAI_SCHEMA_NAME = "hot_dog_check";
export const OPENAI_PROBABILITY_FIELD = "hot_dog_probability";

/** Header carrying OpenAI's request id, kept in logs for debugging. */
export const OPENAI_REQUEST_ID_HEADER = "x-request-id";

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

/** First part of export file names, followed by the date. */
export const EXPORT_FILE_PREFIX = "hot-dog-checks";

/** App identifier written into JSON exports. */
export const EXPORT_APP_ID = "hot-dog-or-not";

/** Export formats. */
export const EXPORT_FORMAT = { csv: "csv", json: "json" } as const;

/** Characters (and control codes) that are not allowed in a file name. */
export const EXPORT_FILE_NAME_INVALID_PATTERN = /[\\/:*?"<>|\u0000-\u001f]/g;

/** Longest file name, without extension, that the export dialog accepts. */
export const EXPORT_FILE_NAME_MAX_LENGTH = 100;

/** Media types for export downloads. */
export const EXPORT_MIME_TYPE = {
  csv: "text/csv;charset=utf-8",
  json: "application/json;charset=utf-8",
} as const;

/** CSV column headers, in order. Locale independent. */
export const CSV_COLUMNS: readonly string[] = [
  "checked_at",
  "file_name",
  "verdict",
  "probability",
  "percent",
  "duration_ms",
  "check_id",
  "feedback_rating",
  "feedback_expected",
  "feedback_comment",
];

/** Byte order mark so spreadsheet apps open CSV exports as UTF-8. */
export const UTF8_BOM = "﻿";

/** Line break between CSV rows (RFC 4180). */
export const CSV_LINE_BREAK = "\r\n";

/** First characters that make a spreadsheet treat a cell as a formula. Such cells get a leading quote. */
export const CSV_FORMULA_PREFIXES: readonly string[] = ["=", "+", "-", "@", "\t", "\r"];

/** Decimal places for probabilities in exports. */
export const EXPORT_PROBABILITY_DECIMALS = 4;

/** Delay before an export's object URL is revoked, so the download can start. */
export const EXPORT_REVOKE_DELAY_MS = 1000;

/** Wait before retrying feedback when the server gave no Retry-After. */
export const FEEDBACK_RETRY_DEFAULT_SECONDS = 30;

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

/** File names kept per skip reason when photos are offered; the rest are counted only. */
export const NOTICE_NAMES_LIMIT = 5;

/** Characters kept from a long file name before it is shortened in the middle. */
export const FILE_NAME_DISPLAY_LENGTH = 32;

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

/*
 * Dashboard data (lib/dashboard-data.ts, lib/mock-data.ts) and the Gallery and Reports pages.
 */

/** URL parameter that turns mock data on ("true") or off ("false"). */
export const DASHBOARD_MOCK_PARAM = "mockData";

/** sessionStorage key that remembers mock mode for the tab. */
export const DASHBOARD_MOCK_STORAGE_KEY = "hdon.mockData";

/** Seed for the mock data generator, so every visit shows the same data. */
export const MOCK_SEED = 20261205;

/** Number of generated records. */
export const MOCK_RECORD_COUNT = 180;

/** Days of history the mock data covers. */
export const MOCK_DAYS = 183;

/** Uploader names used in mock data. */
export const MOCK_UPLOADERS: readonly string[] = ["Mihir", "Ana", "Jonas", "Giulia", "Priya", "Tom"];

/** Smallest and largest mock file size, in bytes. */
export const MOCK_MIN_BYTES = 200 * 1024;
export const MOCK_MAX_BYTES = 4 * 1024 * 1024;

/**
 * Extra mock checks for each of the last seven days (index 0 is today), added on top of the
 * seeded ones so the Home charts always show a full week: how many photos got each verdict, and
 * how many of the hot dog verdicts were rated wrong (false positives).
 */
export const MOCK_WEEK_PLAN: ReadonlyArray<{ hotDogs: number; notHotDogs: number; unsure: number; falsePositives: number }> = [
  { hotDogs: 3, notHotDogs: 2, unsure: 0, falsePositives: 1 },
  { hotDogs: 4, notHotDogs: 3, unsure: 1, falsePositives: 2 },
  { hotDogs: 2, notHotDogs: 4, unsure: 0, falsePositives: 0 },
  { hotDogs: 5, notHotDogs: 2, unsure: 1, falsePositives: 3 },
  { hotDogs: 3, notHotDogs: 3, unsure: 0, falsePositives: 1 },
  { hotDogs: 2, notHotDogs: 1, unsure: 1, falsePositives: 1 },
  { hotDogs: 4, notHotDogs: 4, unsure: 0, falsePositives: 2 },
];

/** Hour of the day the extra weekly mock checks start at. */
export const MOCK_WEEK_START_HOUR = 9;

/** Folder under public/ that holds the sample photos of the mock data. */
export const MOCK_PHOTO_DIR = "/mock";

/**
 * Sample photos for the mock data, by the verdict a record already has. The photo is chosen from
 * the verdict, so the counts per day and batch do not change. The chilli illustration is the
 * borderline case.
 */
export const MOCK_PHOTOS = {
  [VERDICT.hotDog]: ["hot-dogs-plate.webp", "hot-dog-mustard.webp"],
  [VERDICT.unsure]: ["hot-dog-chilli-illustration.webp"],
  [VERDICT.notHotDog]: [
    "croissant-tray.webp",
    "bananas-green.webp",
    "radishes-dark.webp",
    "croissants-cloth.webp",
    "bananas-plant.webp",
    "radishes-light.webp",
    "bananas-white.webp",
  ],
} as const satisfies Record<(typeof VERDICT)[keyof typeof VERDICT], readonly string[]>;

/** Largest number of photos in one mock batch. */
export const MOCK_MAX_BATCH = 12;

/** Share of mock records with feedback. High enough that the false positives chart has bars on most active days. */
export const MOCK_FEEDBACK_SHARE = 0.6;

/** Share of mock records the model calls a hot dog. */
export const MOCK_HOT_DOG_SHARE = 0.46;

/** Share of rated mock hot dog verdicts that were rated wrong (false positives). */
export const MOCK_FALSE_POSITIVE_SHARE = 0.6;

/** Longest side of a stored thumbnail, in pixels, and its JPEG quality. */
export const THUMBNAIL_SIDE_PX = 240;
export const THUMBNAIL_JPEG_QUALITY = 0.7;

/** Newest records that keep a thumbnail. Older ones drop it first when storage is full. */
export const THUMBNAIL_RECORD_LIMIT = 60;

/** Share of mock batches placed in the most recent days, and how many days that covers. */
export const MOCK_RECENT_SHARE = 0.45;
export const MOCK_RECENT_DAYS = 14;

/** File name prefix for monthly report PDFs: hot-dog-report-2026-11.pdf. */
export const REPORT_PDF_FILE_PREFIX = "hot-dog-report";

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

/** Tones a notification can have. Loading toasts are never recorded. */
export const NOTIFICATION_TONES = ["success", "error", "warning", "info"] as const;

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
