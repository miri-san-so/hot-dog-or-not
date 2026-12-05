/** Constants used by server code: providers, webhooks, shared rate limits and storage. */

/** Upstream status the TypeSafe API uses when it is overloaded. */
export const UPSTREAM_OVERLOADED_STATUS = 529;

/** Upstream statuses the SDK retries. 429 is left out so its Retry-After goes straight back to the browser. */
export const UPSTREAM_RETRY_STATUSES: readonly number[] = [408, 500, 502, 503, 504, UPSTREAM_OVERLOADED_STATUS];

/** Upstream 4xx statuses that mean the photo itself was refused. */
export const UPSTREAM_IMAGE_REJECTED_STATUSES: readonly number[] = [400, 415, 422];

/** Upstream status for a photo over the size limit. */
export const UPSTREAM_TOO_LARGE_STATUS = 413;

/**
 * Time from the start of a request after which the route stops waiting for the model, in milliseconds.
 * Covers reading the upload too, and leaves 5 seconds of the 30 second maxDuration for the response.
 */
export const SERVER_TIME_BUDGET_MS = 25000;

/** Least time that must remain in the budget before a new model call is started, in milliseconds. */
export const SERVER_MIN_MODEL_BUDGET_MS = 3000;

/** New model calls one server instance may start in each window, across all clients. */
export const SERVER_RATE_LIMIT_UPSTREAM = 120;

/** Length of the server rate limit window, in milliseconds. */
export const SERVER_RATE_LIMIT_WINDOW_MS = 60000;

/** Most clients tracked at once. The least recently seen are dropped first. */
export const SERVER_RATE_LIMIT_MAX_CLIENTS = 5000;

/** Bucket used for the per-instance ceiling on model calls. */
export const UPSTREAM_LIMIT_KEY = "upstream";

/** Answers kept per server instance, keyed by the SHA-256 of the photo bytes. */
export const SERVER_RESULT_CACHE_MAX_ENTRIES = 500;

/** How long a remembered answer stays valid, in milliseconds. */
export const SERVER_RESULT_CACHE_TTL_MS = 10 * 60 * 1000;

/** Digest used to fingerprint uploads on the server (node:crypto name). */
export const SERVER_HASH_ALGORITHM = "sha256";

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

export const WEBHOOK_USER_AGENT = "photo-check-webhook/1";

/** Prefix of the signature header value, naming the algorithm. */
export const WEBHOOK_SIGNATURE_PREFIX = "sha256=";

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

/*
 * Server storage (Supabase) and the analytics and branding routes.
 * Used by lib/server/*, app/api/analytics, app/api/branding and the shared types in
 * lib/analytics.ts and lib/branding-api.ts. Placed last because it builds on the branding
 * limits above. Nothing here is secret: only environment variable names live here.
 */

/** Environment variables for the optional Supabase storage layer. Both must be set to turn it on. */
export const SUPABASE_URL_ENV_VAR = "SUPABASE_URL";

export const SUPABASE_SERVICE_ROLE_KEY_ENV_VAR = "SUPABASE_SERVICE_ROLE_KEY";

/** Default timeout for any Supabase request, in milliseconds. */
export const SUPABASE_FETCH_TIMEOUT_MS = 8000;

/** Tighter timeouts for calls on the photo check path, in milliseconds. A slow database is skipped, not waited for. */
export const SUPABASE_RATE_LIMIT_TIMEOUT_MS = 800;

export const SUPABASE_LOOKUP_TIMEOUT_MS = 800;

/** Timeout for background writes and for the analytics and branding routes, in milliseconds. */
export const SUPABASE_WRITE_TIMEOUT_MS = 4000;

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
