# API reference

Server routes for Hot Dog or Not. Every route lives under `app/api/`, runs on the Node runtime and is implemented with small modules in `lib/server/`. Types the browser can import live in `lib/verdict.ts`, `lib/feedback.ts`, `lib/analytics.ts` and `lib/branding-api.ts`. Constants (limits, header names, messages, codes) live in `lib/constants.ts`.

## Conventions

- Every response body is JSON with `ok: true | false`, except `OPTIONS` (204, empty).
- Every response sends `Cache-Control: no-store`.
- Every failure has the shape `ApiFailure` from `lib/verdict.ts`:

  ```json
  { "ok": false, "code": "rate_limited", "message": "English fallback text.", "retryAfterSeconds": 12 }
  ```

  `code` is stable and is what the UI translates. `message` is the English fallback. Values a translation needs are separate fields, sent only with the codes that use them:

  | Field | Sent with |
  |---|---|
  | `retryAfterSeconds` | `rate_limited`, `busy`, `daily_limit` (also sent as the `Retry-After` header) |
  | `maxBytes` | `too_large`, `logo_too_large` |
  | `minSidePx`, `maxSidePx` | `bad_dimensions` |
  | `field` | `invalid_request` when one field is to blame |
  | `maxLength` | `invalid_request` for a text field that is too long |

- Methods a route does not support get a JSON 405 with `code: "method_not_allowed"` and an `Allow` header. `OPTIONS` answers 204 with the same `Allow` header.
- Upstream error bodies, stack traces, the TypeSafe key, the Supabase service role key and the webhook secret are never sent to the browser or written to logs.
- The sign-in gate in `proxy.ts` (Basic Auth) runs before every route when it is configured. See [Sign-in gate](#sign-in-gate).
- Every response also carries the [security headers](#security-headers).

## Environment variables

| Variable | Required | Effect |
|---|---|---|
| `LLM_KEY` | Yes | TypeSafe API key. Missing gives 500 `missing_key` on classify, unless a backup is configured, which then answers. |
| `WEBHOOK_URL` | No | Turns on webhooks. Must be `https`, or `http` on `localhost`, `127.0.0.1` or `[::1]`. |
| `WEBHOOK_SECRET` | No | Signs webhook deliveries. |
| `SUPABASE_URL` | No | With the key below, turns on shared storage. |
| `SUPABASE_SERVICE_ROLE_KEY` | No | Service role key. Server only; never sent to the browser or logged. |
| `ADMIN_TOKEN` | No | When set, branding changes need a matching `X-Admin-Token` header. |
| `DAILY_CHECK_LIMIT_PER_CLIENT` | No | New model calls per client per UTC day. Unset means 500; `0` or an empty value turns the cap off. |
| `DAILY_CHECK_LIMIT_TOTAL` | No | New model calls across all clients per UTC day. Unset means 5000; `0` or an empty value turns the cap off. |
| `BASIC_AUTH_USER`, `BASIC_AUTH_PASSWORD` | No | Sign-in for the whole app. An empty password turns sign-in off. |
| `BACKUP_LLM_KEY` | No | OpenAI API key for the [backup classifier](#backup-classifier). Empty turns the backup off. Server only. |
| `BACKUP_LLM_MODEL` | No | OpenAI model for the backup. Empty means `gpt-6-luna`. |

## Routes

### POST /api/classify

Checks whether a photo shows a hot dog.

**Request.** `multipart/form-data` with exactly one file in the field `photo`: JPEG or PNG, at most 4 MiB, each side 280 to 1568 px. Optional headers:

| Header | Format | Use |
|---|---|---|
| `X-Client-Id` | 8 to 64 characters of `A-Z a-z 0-9 _ -` | Anonymous per-browser id, stored with the check |
| `X-Locale` | `en`, `de` or `it` | Stored with the check |

Invalid values in these two headers are ignored, not refused.

**Response 200** (`ClassifySuccess`):

```json
{ "ok": true, "probability": 0.92, "verdict": "hot-dog", "checkId": "6f1c2d3e-…", "provider": "jev", "model": "jev-1.14.0" }
```

`verdict` is `hot-dog` (probability at least 0.7), `not-hot-dog` (at most 0.3) or `unsure`, with the same thresholds for both providers. The `X-Result-Source` header says where the answer came from (see [Idempotency](#idempotency)). `provider` (`jev` or `openai`) and `model` say who answered; the same provider is also sent as `X-Result-Provider`. Both are missing for answers reused from another instance's stored check, because storage keeps the model but not the provider.

**Guards, in order.** Missing key, content type, declared `Content-Length`, per-client rate limit, body read (capped while streaming), form parse, file count, empty file, declared type, size, magic bytes, pixel size, then the model call.

| Status | Code | When |
|---|---|---|
| 200 | | Answer returned |
| 400 | `upload_incomplete` | Body could not be read or is not valid multipart |
| 400 | `no_photo` | No file, or an empty file, in `photo` |
| 400 | `too_many_photos` | More than one file in the form |
| 405 | `method_not_allowed` | Any method other than POST or OPTIONS |
| 413 | `too_large` | Declared or actual body over the limit, or upstream 413 (`maxBytes`) |
| 415 | `invalid_request` | Not `multipart/form-data` |
| 415 | `wrong_type` | Declared type is not JPEG or PNG |
| 415 | `not_an_image` | Bytes are not JPEG or PNG, whatever the declared type |
| 422 | `bad_dimensions` | A side under 280 px or over 1568 px (`minSidePx`, `maxSidePx`) |
| 422 | `unreadable_image` | Upstream refused the image (400, 415, 422) |
| 429 | `rate_limited` | Per-client limit reached (`retryAfterSeconds`) |
| 429 | `busy` | This instance's model call ceiling reached, or upstream 429 (its Retry-After is passed on) |
| 429 | `daily_limit` | The client's or the total daily cap on new model calls is reached (`retryAfterSeconds` until 00:00 UTC) |
| 499 | `cancelled` | The browser cancelled or disconnected; nobody reads this response |
| 500 | `missing_key` | `LLM_KEY` not set |
| 500 | `unknown` | Unexpected error |
| 502 | `rejected_key` | Upstream 401 or 403 |
| 502 | `upstream_unavailable` | Connection error, upstream 5xx after retry, or another upstream 4xx |
| 502 | `unknown` | The model's answer was not a number from 0 to 1 |
| 503 | `busy` | Upstream overloaded (529 or 503) after one retry (`retryAfterSeconds`) |
| 504 | `upstream_timeout` | Upstream timed out, or the request ran out of its time budget |

Pixel size is read from the PNG or JPEG header (baseline and progressive). When a header is unusual the check is skipped and the upstream API decides, so valid photos are never refused by a parsing gap.

### POST /api/feedback

Thumbs up or down on a check.

**Request.** `application/json`, at most 4096 bytes (`FeedbackRequest` in `lib/feedback.ts`):

```json
{
  "checkId": "6f1c2d3e-…",
  "rating": "down",
  "verdict": "hot-dog",
  "probability": 0.92,
  "expected": "not-hot-dog",
  "comment": "It is a bratwurst."
}
```

| Field | Rule |
|---|---|
| `checkId` | Lowercase version 4 UUID, as returned by classify |
| `rating` | `up` or `down` |
| `verdict` | `hot-dog`, `not-hot-dog` or `unsure` |
| `probability` | Finite number from 0 to 1 |
| `expected` | Optional: `hot-dog`, `not-hot-dog` or `other` |
| `comment` | Optional text. Control characters removed, trimmed, empty means absent, at most 500 characters |

Unknown fields are refused. `expected` and `comment` are type-checked whatever the rating, then dropped when the rating is `up`. Check ids cannot be verified without shared storage, so any well-formed id is accepted.

**Response 200** (`FeedbackSuccess`): `{ "ok": true }`. Sending the same `checkId`, `rating`, `expected` and `comment` again also returns 200, but does nothing else. Changed feedback for the same `checkId` is accepted as an update.

| Status | Code | When |
|---|---|---|
| 200 | | Accepted, or a repeat of accepted feedback |
| 400 | `invalid_request` | Not valid JSON, not an object, unknown field, or a field that breaks its rule (`field`, plus `maxLength` for `comment`) |
| 405 | `method_not_allowed` | Any method other than POST or OPTIONS |
| 413 | `too_large` | Body over 4096 bytes (`maxBytes`) |
| 415 | `invalid_request` | Not `application/json` |
| 429 | `rate_limited` | Per-client feedback limit reached (`retryAfterSeconds`) |
| 500 | `unknown` | Unexpected error |

Each request writes one `feedback.received` log line with the check id, rating, expected value and comment length (never the comment text).

### GET /api/analytics

Shared numbers from Supabase. No headers needed. The app's interface does not call this route: the dashboard works from each browser's own history. It is there for scripts and other tools.

**Request.** Optional query `days`. Missing means 30. A number is rounded and clamped to 1..90.

**Response 200** (`AnalyticsResponse` in `lib/analytics.ts`):

```json
{ "ok": true, "source": "supabase", "analytics": { "...": "AnalyticsReport" } }
```

or, when Supabase is not configured:

```json
{ "ok": true, "source": "none" }
```

`AnalyticsReport` is the `hdon_analytics` result passed through as is:

```json
{
  "days": 14, "from": "2026-11-22", "to": "2026-12-05", "total_checks": 120,
  "verdicts": { "hot-dog": 40, "not-hot-dog": 70, "unsure": 10 },
  "avg_probability": 0.41,
  "duration_ms": { "median": 1830, "p95": 4200 },
  "feedback": {
    "total": 12, "up": 9, "down": 3, "agreement_rate": 0.75,
    "expected_among_down": { "hot-dog": 1, "not-hot-dog": 1, "other": 1, "unspecified": 0 }
  },
  "daily": [{ "date": "2026-12-05", "checks": 9, "hot_dog": 3, "not_hot_dog": 5, "unsure": 1 }]
}
```

Keys are hyphenated under `verdicts` and `expected_among_down`, and underscored in `daily`. `avg_probability`, the duration figures and `agreement_rate` are `null` when there is no data.

| Status | Code | When |
|---|---|---|
| 200 | | Report, or `source: "none"` |
| 400 | `invalid_request` | `days` is not a number (`field: "days"`) |
| 405 | `method_not_allowed` | Any method other than GET, HEAD or OPTIONS |
| 429 | `rate_limited` | Per-client limit reached |
| 503 | `storage_unavailable` | Supabase configured but failing, or it returned an unexpected shape |
| 500 | `unknown` | Unexpected error |

### GET /api/branding

Branding shared by everyone using this deployment.

**Response 200** (`BrandingReadSuccess` in `lib/branding-api.ts`):

```json
{
  "ok": true,
  "source": "supabase",
  "branding": { "productName": "Frank's", "accentColor": "#aabbcc", "logoUrl": "https://…/hdon-branding/logos/<sha256>.svg?v=1764950000000" },
  "requiresAdminToken": false
}
```

A `null` field means "use the app default". With Supabase off, the response is `{ "ok": true, "source": "none", "branding": null, "requiresAdminToken": <bool> }`. `logoUrl` is the public storage URL with a `v` parameter taken from the row's `updated_at`.

| Status | Code | When |
|---|---|---|
| 200 | | Branding, `source: "none"`, or this instance's last copy while the database is failing |
| 405 | `method_not_allowed` | POST or PATCH |
| 429 | `rate_limited` | Per-client read limit reached |
| 503 | `storage_unavailable` | Database failing and this instance has no earlier copy |
| 500 | `unknown` | Unexpected error |

### PUT /api/branding

Changes the shared branding. Needs `X-Admin-Token` when `ADMIN_TOKEN` is set.

**Request.** `application/json`, at most 2048 bytes (`BrandingUpdateRequest`). A field left out is kept; `null` clears it. At least one field is required, and unknown fields are refused.

| Field | Rule |
|---|---|
| `productName` | Text. Control characters removed, trimmed, empty means `null`, at most 40 characters |
| `accentColor` | Exactly `#rrggbb`, stored in lowercase |
| `logoPath` | `null`, or a path this server created: `logos/<64 hex>.(png\|jpg\|webp\|svg)`. Upload new logos through POST /api/branding/logo |

**Response 200** (`BrandingWriteSuccess`): `{ "ok": true, "branding": { ... } }`. When `logoPath` changes, the previous logo object is deleted.

### DELETE /api/branding

Resets every field to `null` and deletes the stored logo. Needs `X-Admin-Token` when `ADMIN_TOKEN` is set. Response 200 is the same shape as PUT, with every field `null`.

**Status codes for PUT and DELETE:**

| Status | Code | When |
|---|---|---|
| 200 | | Saved |
| 400 | `invalid_request` | Bad JSON or field (`field`, plus `maxLength` for `productName`) |
| 401 | `admin_token_required` | `ADMIN_TOKEN` is set and the header is missing |
| 403 | `admin_token_invalid` | The header does not match |
| 413 | `too_large` | Body over 2048 bytes (`maxBytes`), PUT only |
| 415 | `invalid_request` | Not `application/json`, PUT only |
| 429 | `rate_limited` | Per-client write limit reached |
| 503 | `storage_unavailable` | Supabase not configured, or failing |
| 500 | `unknown` | Unexpected error |

### POST /api/branding/logo

Uploads the shared logo and makes it current. Needs `X-Admin-Token` when `ADMIN_TOKEN` is set.

**Request.** `multipart/form-data` with exactly one file in the field `logo`: PNG, JPEG, WebP or SVG, at most 512 KB. The type is decided from the bytes. The declared type must be one of the four, or empty.

The file is stored in the public bucket `hdon-branding` at `logos/<sha256 of the bytes>.<ext>`. Uploading the same bytes again writes the same object, and the URL changes whenever the content does. The previous logo object is deleted.

**Response 200**: `{ "ok": true, "branding": { ... } }`.

| Status | Code | When |
|---|---|---|
| 200 | | Stored and set |
| 400 | `logo_unreadable` | Empty file or unreadable upload |
| 400 | `invalid_request` | Not exactly one file, or not in `logo` |
| 401 | `admin_token_required` | Token missing |
| 403 | `admin_token_invalid` | Token wrong |
| 405 | `method_not_allowed` | Any method other than POST or OPTIONS |
| 413 | `logo_too_large` | Over 512 KB (`maxBytes: 524288`) |
| 415 | `invalid_request` | Not `multipart/form-data` |
| 415 | `logo_wrong_type` | Declared type or bytes are not one of the four formats |
| 422 | `logo_unsafe` | SVG fails the safety rules below |
| 429 | `rate_limited` | Per-client write limit reached |
| 503 | `storage_unavailable` | Supabase not configured, or the upload or row update failed |
| 500 | `unknown` | Unexpected error |

## Error codes

Defined once in `ERROR_CODE` (and `LOGO_ERROR_CODE` for logos) in `lib/constants.ts`; the type is `ErrorCode` in `lib/verdict.ts`.

| Code | Meaning |
|---|---|
| `missing_key` | The server has no TypeSafe API key |
| `rejected_key` | The TypeSafe API refused the key |
| `method_not_allowed` | The route does not support this method |
| `invalid_request` | The request is malformed: wrong content type, bad JSON, unknown or invalid field |
| `upload_incomplete` | The photo upload could not be read |
| `no_photo` | No photo, or an empty one |
| `too_many_photos` | More than one file was sent |
| `wrong_type` | The declared photo type is not JPEG or PNG |
| `not_an_image` | The photo bytes are not JPEG or PNG |
| `too_large` | The body or photo is over the size limit |
| `bad_dimensions` | A photo side is outside 280..1568 px |
| `unreadable_image` | The model service could not read the photo |
| `rate_limited` | This client sent too many requests; wait `retryAfterSeconds` |
| `busy` | The server or the model service is at capacity; wait `retryAfterSeconds` |
| `upstream_timeout` | The check took too long |
| `upstream_unavailable` | The model service is not responding correctly |
| `cancelled` | The browser cancelled the request |
| `unknown` | Unexpected error |
| `storage_unavailable` | Shared storage is off or unreachable; keep using local data |
| `admin_token_required` | Branding changes need the admin token |
| `admin_token_invalid` | The admin token did not match |
| `logo_unsafe` | The SVG has scripts, event handlers or external references |
| `logo_wrong_type` | The logo is not PNG, JPEG, WebP or SVG |
| `logo_too_large` | The logo is over 512 KB |
| `logo_unreadable` | The logo upload could not be read |
| `daily_limit` | Today's cap on new model calls is reached, for this client or for everyone; wait `retryAfterSeconds` (until 00:00 UTC) |
| `unauthorized` | Sent by the sign-in gate for `/api/` paths without a valid sign-in (401) |

`LOGO_ERROR_CODE` also defines `logo_too_detailed`, `logo_quota`, `logo_blocked` and `logo_unknown`, which only the browser uses.

## Rate limits

Full reference for this control, its limits and how to change them: [security.md](security.md).

Each scope has its own per-client counters, keyed by the first address in `X-Forwarded-For`, then `X-Real-IP`. On Vercel the platform sets `X-Forwarded-For`, so its first hop is the real client. Requests with neither header share one bucket. The window is 60 seconds.

| Scope | Routes | Limit per client per minute | Supabase-backed |
|---|---|---|---|
| `classify` | POST /api/classify | 20 | Yes |
| `feedback` | POST /api/feedback | 20 | Yes |
| `brandingWrite` | PUT and DELETE /api/branding, POST /api/branding/logo | 10 | Yes |
| `brandingRead` | GET /api/branding | 60 | No |
| `analytics` | GET /api/analytics | 30 | No |

There is also an in-memory ceiling of 120 new model calls per instance per minute (429 `busy`). Cache hits, stored answers and shared calls do not count against it.

**Daily caps on new model calls.** They stop a signed-in client from running up the model bill at 20 a minute all day.

| Cap | Default | Bucket |
|---|---|---|
| Per client (`DAILY_CHECK_LIMIT_PER_CLIENT`) | 500 | `classify:day:ip:<address>` |
| All clients (`DAILY_CHECK_LIMIT_TOTAL`) | 5000 | `classify:day:all` |

- Only new model calls count, checked right before the call: cache hits, stored answers and shared calls never count.
- The per-client cap is checked first, then the total. Either refusal is 429 `daily_limit` with `retryAfterSeconds` until the window resets.
- Windows are fixed, aligned to the Unix epoch, so they reset at 00:00 UTC.
- Same path as the other limits: an in-memory counter first, then `hdon_take_rate_limit` with an 86400-second window when Supabase is on. Without Supabase the caps are per instance, so the real ceiling is the cap times the number of warm instances.
- Unset means the default; `0` or an empty value turns a cap off. A line such as `DAILY_CHECK_LIMIT_TOTAL=` in `.env` therefore turns that cap off.

**How a request is counted.**

1. The in-memory sliding window always runs first. A flood is refused on the instance without touching the database.
2. If memory allows the request and the scope is Supabase-backed, the database function `hdon_take_rate_limit` is called with the bucket `<scope>:ip:<address>`. It uses a fixed window, shared by every instance.
3. If the database is off, fails or takes more than 800 ms, the in-memory decision stands. A database problem never blocks a request.

The classify limit is checked before the body is read, so cache hits count against it too, because reading and hashing the upload is the cost being protected. The admin token is checked after the rate limit, so the token cannot be guessed quickly.

**What "best effort per instance" means.** On Vercel every serverless instance has its own memory and instances start and stop freely. Without Supabase, a client spread across several instances can get more than the limit, and a cold start resets the counts. In-memory counters are capped at 5000 clients per scope, idle ones are dropped first, and under pressure the least recently seen are dropped (forgetting their counts). Treat in-memory limits as abuse damping, not a guarantee. For a hard limit, turn on Supabase, or use Vercel Firewall rate limiting rules or a shared store such as Upstash.

## Idempotency

Classify identifies a photo by the SHA-256 of its bytes.

| `X-Result-Source` | Meaning | Model called | Stored and announced |
|---|---|---|---|
| `model` | New answer from the model | Yes | Yes, once |
| `cache` | This instance answered the same bytes in the last 10 minutes | No | No |
| `store` | Another instance stored an answer for the same bytes in the last 10 minutes (Supabase on) | No | No |
| `shared` | An identical upload was already being checked here; this request waited for that call | No (shares it) | No |

- Only successful answers are cached. The in-memory cache holds 500 entries per instance.
- Every distinct model call gets a new `checkId` (`crypto.randomUUID`). Cache hits, stored answers and shared calls return the original `checkId`, so it can be used to de-duplicate.
- Exactly one request per distinct check is told to announce it, so there is one `hdon_checks` row and one `check.completed` event per check.
- A shared call is cancelled only when every request waiting on it has gone away or run out of time. One browser cancelling does not break the answer for another.
- Feedback: the same `checkId`, `rating`, `expected` and `comment` again is a quiet 200 that sends no webhook. This memory is per instance and lasts 24 hours; across instances the deterministic event id lets receivers drop repeats.

## Webhooks

Configured by the deployer only, through environment variables. The target never comes from a browser. With `WEBHOOK_URL` unset the feature is off and nothing is logged. An unusable `WEBHOOK_URL` is reported once per instance, without printing the URL.

### Events

| Type | When | Not sent for |
|---|---|---|
| `check.completed` | A distinct check finished with a valid answer | Cache hits, stored answers, shared calls, failures |
| `feedback.submitted` | Feedback accepted, new or changed | Exact repeats on the same instance |

Envelope: `{ id, type, occurredAt, data }`. `id` is deterministic: for `check.completed` it is derived from the `checkId`; for `feedback.submitted` from the `checkId`, rating, expected value and comment. A repeat has the same id and a change has a new one.

```json
{
  "id": "evt_1fad66bda764d2658d4635aaee8a136d",
  "type": "check.completed",
  "occurredAt": "2026-12-05T15:58:00.000Z",
  "data": {
    "checkId": "6f1c2d3e-…",
    "verdict": "hot-dog",
    "probability": 0.92,
    "imageSha256": "<64 hex characters>",
    "durationMs": 1830,
    "model": "jev-1.14.0",
    "provider": "jev",
    "occurredAt": "2026-12-05T15:58:00.000Z"
  }
}
```

```json
{
  "id": "evt_89853883e13ab490d07a7a7c8141d267",
  "type": "feedback.submitted",
  "occurredAt": "2026-12-05T16:01:12.000Z",
  "data": {
    "checkId": "6f1c2d3e-…",
    "rating": "down",
    "verdict": "hot-dog",
    "probability": 0.92,
    "expected": "not-hot-dog",
    "comment": "It is a bratwurst.",
    "isUpdate": false,
    "occurredAt": "2026-12-05T16:01:12.000Z"
  }
}
```

In `feedback.submitted`, `verdict` and `probability` are as reported by the browser. `model` is present only when the provider reported it. `provider` is `jev`, or `openai` when the backup answered. `isUpdate` is true when this replaces earlier feedback for the same check seen by the same instance.

### Request headers

| Header | Value |
|---|---|
| `Content-Type` | `application/json` |
| `User-Agent` | `photo-check-webhook/1` |
| `X-Webhook-Id` | The envelope `id` |
| `X-Webhook-Event` | The envelope `type` |
| `X-Webhook-Timestamp` | Unix seconds (only with `WEBHOOK_SECRET`) |
| `X-Webhook-Signature` | `sha256=<hex HMAC-SHA256 of "${timestamp}.${rawBody}">` (only with `WEBHOOK_SECRET`) |

### Verifying a signature

1. Read the raw body as text, before parsing it.
2. Reject the delivery if `X-Webhook-Timestamp` is more than 300 seconds from your clock.
3. Compute `"sha256=" + hex(HMAC-SHA256(WEBHOOK_SECRET, `${timestamp}.${rawBody}`))`.
4. Compare it with `X-Webhook-Signature` in constant time.
5. De-duplicate on the envelope `id`.

```ts
import { createHmac, timingSafeEqual } from "node:crypto";

function verifyWebhook(rawBody: string, timestamp: string, signature: string, secret: string): boolean {
  const ageSeconds = Math.abs(Date.now() / 1000 - Number(timestamp));
  if (!Number.isFinite(ageSeconds) || ageSeconds > 300) return false;
  const expected = "sha256=" + createHmac("sha256", secret).update(`${timestamp}.${rawBody}`).digest("hex");
  const expectedBytes = Buffer.from(expected);
  const givenBytes = Buffer.from(signature);
  return expectedBytes.length === givenBytes.length && timingSafeEqual(expectedBytes, givenBytes);
}
```

### Delivery, retries and timing

- Sent after the response with `after` from `next/server`, so nobody waits on it.
- Each attempt times out after 5 seconds. There is one retry, 500 ms later, on a network error, timeout or 5xx. 3xx and 4xx are not retried, and redirects are not followed.
- `after` work shares the route's `maxDuration`, so delivery must finish 29 s after the request started for classify and 9 s for feedback. An attempt with less than 1 s left is skipped.
- Delivery is best effort: there is no queue. A receiver that is down for longer than one retry misses the event.
- Logs (`webhook.delivered`, `webhook.failed`) show the event id, type, receiver host, status and attempt. They never show the full URL, the secret or the signature.

### Delivery log

With Supabase on, each attempt is written to `hdon_webhook_deliveries` (`event_id`, `event_type`, `status_code`, `ok`, `attempt`, `error`). `error` is a short name such as `TimeoutError` or `status_500`. These writes run alongside the retry and are awaited before the delivery finishes.

## Supabase storage

Turned on by `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`; the schema is `supabase/migrations/0001_hot_dog_or_not.sql`. The client is created once per instance and is server only: `lib/server/supabase.ts` imports `server-only`, so importing it into client code fails the build.

Every call goes through `withStore()`, which applies a timeout, turns any error or timeout into a "failed" result instead of throwing, and logs each kind of failure (`storage.failed`, with operation, reason and code only) at most once a minute. No image bytes are ever stored, only their SHA-256.

### Fallback matrix

| Feature | Supabase off | Supabase on and healthy | Supabase failing or slow |
|---|---|---|---|
| Rate limits and daily caps | In memory only | Memory first, then `hdon_take_rate_limit` for shared scopes and the daily caps | Memory decision stands (800 ms timeout, then the circuit breaker below) |
| Classify reuse | In-memory cache only | Also one query on `image_sha256` within 10 minutes; reuses `checkId` | Lookup skipped after 800 ms; the model is asked |
| Check rows | None | `hdon_checks` row after the response, fresh checks only, with client id and locale | Logged and ignored |
| Feedback rows | None; the webhook is the only record | Upsert into `hdon_feedback` by `check_id` after the response | Logged and ignored. A missing check row (foreign key, code 23503) logs `storage.feedback_without_check`; the webhook is still sent |
| Webhook delivery log | None | One row per attempt | Logged and ignored |
| GET /api/analytics | 200 `source: "none"` | 200 report | 503 `storage_unavailable` |
| GET /api/branding | 200 `source: "none"`, `branding: null` | 200 row, cached 10 s per instance | 200 with this instance's last copy, else 503 `storage_unavailable` |
| Branding writes and logo upload | 503 `storage_unavailable` | Saved | 503 `storage_unavailable` |

A photo check never fails because of Supabase. Calls on the photo check path (rate limits, daily caps, the stored-answer lookup) share a circuit breaker: after one fails or times out, they skip the database for 30 seconds on that instance and use the in-memory fallback at once. An outage therefore costs one 800 ms timeout per instance per 30 seconds, not one per call. Background writes keep trying.

## Admin token

Full reference for this control, its limits and how to change them: [security.md](security.md).

- `ADMIN_TOKEN` empty or unset: anyone who gets past the sign-in gate may change branding.
- `ADMIN_TOKEN` set: PUT and DELETE /api/branding and POST /api/branding/logo need `X-Admin-Token`. A missing header gives 401 `admin_token_required`; a wrong one gives 403 `admin_token_invalid`.
- The comparison hashes both values with SHA-256 and compares the digests in constant time, so neither the content nor the length of the token leaks through timing.
- GET /api/branding reports `requiresAdminToken` so the UI knows to ask for it.
- Reads (GET /api/branding, GET /api/analytics) never need the token.

## SVG logo safety

Full reference for this control, its limits and how to change them: [security.md](security.md).

Logos are stored in a public bucket, so SVG uploads are checked on the server even though the app only shows them through `<img>`, where scripts never run.

An SVG must be valid UTF-8, and its root must be `<svg`, optionally preceded by an XML declaration, comments and a doctype without an internal subset. It is refused with 422 `logo_unsafe` if it contains any of:

- `<script`
- an event handler attribute (`on…=`)
- `<foreignObject>`
- `<iframe>`, `<embed>`, `<object>`, `<audio>`, `<video>`, `<meta>`, `<link>` or `<base>`
- `href` or `xlink:href` with a value that is not a same-document fragment (`#id`)
- `url(…)` that is not a same-document fragment
- `src=`
- `@import`
- `javascript:`
- `<!ENTITY`
- `<?xml-stylesheet`

Raster logos are identified by magic bytes: PNG signature, JPEG `FF D8 FF`, and WebP `RIFF….WEBP`.

## Backup classifier

When `BACKUP_LLM_KEY` is set, OpenAI answers the same question when Jev fails on its side. Without the key, classify works exactly as before.

**Privacy.** When the fallback runs, the photo is sent to OpenAI as well as to TypeSafe. With `BACKUP_LLM_KEY` empty, photos only go to TypeSafe.

### When it falls back

| Jev result | Falls back | Response if the backup also fails |
|---|---|---|
| Timeout | Yes | 504 `upstream_timeout` |
| Connection error | Yes | 502 `upstream_unavailable` |
| 529 or 503 (overloaded), other 5xx | Yes | 502 `upstream_unavailable` |
| 429 (upstream rate limit) | Yes | 502 `upstream_unavailable` |
| 401 or 403 (rejected key), or `LLM_KEY` missing | Yes | 502 `upstream_unavailable` |
| Unusable answer (not a number from 0 to 1) | Yes | 502 `upstream_unavailable` |
| Other 4xx | Yes | 502 `upstream_unavailable` |
| 400, 413, 415, 422 (the image was refused) | No | As before: 422 `unreadable_image` or 413 `too_large` |
| Browser cancelled | No | 499 `cancelled` |
| Our rate limit, ceiling or daily cap refused | Never reaches a provider | 429 as before |

If either provider timed out when both fail, the code is `upstream_timeout` (504); otherwise `upstream_unavailable` (502). No new error code was needed.

### Circuit breaker

With a backup configured, 3 provider-side Jev failures in a row on an instance open a breaker. Jev is then skipped for 60 seconds and the backup answers directly, so an outage does not cost every request a Jev timeout. After the cool-down the next request tries Jev again: a success closes the breaker, a failure opens it again. Per instance, in memory (`JEV_BREAKER_FAILURE_THRESHOLD`, `JEV_BREAKER_COOLDOWN_MS`).

### The OpenAI request

Plain `fetch`, no SDK, to `POST https://api.openai.com/v1/responses` with `Authorization: Bearer <BACKUP_LLM_KEY>`. The key is sent only in that header and never logged. Checked against the OpenAI docs on 2026-12-05: the models page and the GPT-6 Luna model page (cheapest listed model, text and image input, `reasoning.effort` from `none` to `max`, logprobs not listed), the images and vision guide (`input_image`, `detail` low, high, auto or original), the structured outputs guide and the Responses API reference. The docs do not say whether Luna accepts `temperature`, so it is not sent.

```json
{
  "model": "gpt-6-luna",
  "input": [{ "role": "user", "content": [
    { "type": "input_text", "text": "Does the attached photo show a hot dog?\nYes means: …\nNo means: …\nAnswer with hot_dog_probability: your probability from 0 to 1 that the answer is yes." },
    { "type": "input_image", "image_url": "data:image/jpeg;base64,…", "detail": "low" }
  ] }],
  "text": { "format": { "type": "json_schema", "name": "hot_dog_check", "strict": true,
    "schema": { "type": "object", "properties": { "hot_dog_probability": { "type": "number", "description": "Probability from 0 to 1 that the photo shows a hot dog." } },
                "required": ["hot_dog_probability"], "additionalProperties": false } } },
  "reasoning": { "effort": "none" },
  "max_output_tokens": 64,
  "store": false
}
```

The question and the yes and no criteria are the same ones Jev gets (`HOT_DOG_QUESTION`, `HOT_DOG_YES`, `HOT_DOG_NO`). The answer is read from the `output` item of type `message`, content type `output_text`, parsed as JSON. A response whose `status` is not `completed`, a refusal, text that is not JSON, or a number outside 0..1 is a provider failure. The schema has no `minimum`/`maximum`; the server checks the range. Probabilities come from the structured number, not from token log probabilities.

### What stays the same

Result cache, in-flight sharing, `checkId`, Supabase check rows (`model` holds the model that actually answered), webhooks (with `provider`), and the daily caps all treat a backup answer like a Jev answer. A check counts once against the per-instance ceiling and the daily caps, whether Jev, the backup or both were called.

### Logs

One `classify.fallback` line per fallback: `{ photo, jevFailure, backup, model }`, where `jevFailure` is the Jev failure class (`timeout`, `connection`, `overloaded`, `server`, `rate_limited`, `auth`, `missing_key`, `bad_answer`, `client_error`, or `skipped` while the breaker is open) and `backup` is `ok` or the backup's failure class. `classify.jev_breaker_opened` marks the breaker opening. No bodies or keys are logged.

## Sign-in gate

Full reference for this control, its limits and how to change them: [security.md](security.md).

`proxy.ts` asks for HTTP Basic Auth on every page and API route (build assets excepted) when `BASIC_AUTH_PASSWORD` is set. The user name defaults to `hotdog`. The comparison is constant time.

| Status | When | Body |
|---|---|---|
| 401 | No `Authorization` header, or a wrong one | `/api/` paths: `{ "ok": false, "code": "unauthorized", "message": "Sign in to continue." }`. Pages: plain text. Always with `WWW-Authenticate: Basic realm="Hot Dog or Not"` and `Cache-Control: no-store` |
| 429 | 10 wrong sign-ins from one address in 10 minutes | `/api/` paths: `{ "ok": false, "code": "rate_limited", "message", "retryAfterSeconds" }`. Pages: plain text. With `Retry-After` and `Cache-Control: no-store` |

- While a client is throttled, its password is not checked at all, even a correct one.
- Only requests that carry a wrong `Authorization` header count. A request without one (a browser's first visit) gets the 401 challenge but is not a guess.
- A successful sign-in clears that client's own failures and nobody else's.
- The client is keyed like the rate limits (first `X-Forwarded-For` hop, then `X-Real-IP`). At most 5000 clients are tracked; idle ones are dropped first, then the least recently seen.
- The throttle lives in `lib/server/basic-auth.ts` and does not import shared app modules, as the Next.js 16 Proxy docs advise. It is per instance and best effort.

## Security headers

Full reference for this control, its limits and how to change them: [security.md](security.md).

Set for every path through `headers()` in `next.config.ts`:

| Header | Value |
|---|---|
| `X-Content-Type-Options` | `nosniff` |
| `Referrer-Policy` | `strict-origin-when-cross-origin` |
| `X-Frame-Options` | `DENY` |
| `Content-Security-Policy` | `frame-ancestors 'none'` (nothing else; see [Not covered](#not-covered)) |
| `Permissions-Policy` | `camera=(), microphone=(), geolocation=()` |
| `Strict-Transport-Security` | `max-age=31536000; includeSubDomains` |

None of these limit images (`blob:`, `data:`, the Supabase storage logo URL) or speech synthesis.

## Timeouts against maxDuration

| Route | `maxDuration` |
|---|---|
| POST /api/classify | 30 s |
| POST /api/feedback | 10 s |
| GET /api/analytics | 10 s |
| /api/branding | 15 s |
| POST /api/branding/logo | 15 s |

**Classify.**

| Step | Worst case |
|---|---|
| Shared rate limit check (Supabase on) | 0.8 s |
| Stored-answer lookup (Supabase on) | 0.8 s |
| Daily caps, per client and total (Supabase on) | 2 x 0.8 s |
| Model: two attempts of 11 s and one backoff of at most 1 s | 23 s |
| Time budget, from request start, including the upload | 25 s |

With a hanging database only the first of these four calls waits its full 0.8 s; the circuit breaker skips the rest. The route stops waiting after 25 s and answers 504 `upstream_timeout`. A new model call is not started with less than 3 s left. That leaves 5 s of the 30 s `maxDuration` to send the response, and the `after` work (check row insert, webhook until 29 s) runs inside the same 30 s.

**With a backup configured.** Jev gets one attempt (no retries) of at most 9 s, and never eats into the 10 s kept for the backup:

| Step | Worst case |
|---|---|
| Upload, shared rate limit, lookup, daily caps | about 2 to 4 s (database calls 0.8 s each, cut short by the circuit breaker) |
| Jev, one attempt | 9 s (`JEV_TIMEOUT_WITH_BACKUP_MS`; less if the deadline is closer, at least 2 s) |
| OpenAI backup | 10 s (`BACKUP_TIMEOUT_MS`, or whatever is left before the deadline; skipped under 3 s) |
| Total | about 23 s, inside the 25 s budget and the 30 s `maxDuration` |

While the breaker is open, Jev is skipped and only the backup's 10 s applies.

The SDK does not retry upstream 429 (its Retry-After goes back to the browser). It retries 408, 500, 502, 503, 504 and 529 once. The SDK log level is fixed at `warn` so `TYPESAFE_LOG_LEVEL=debug` cannot make it log photo bytes.

**Supabase.** Every request has an 8 s default timeout. Calls on the photo check path use 800 ms; background writes and the analytics and branding routes use 4 s.

**Webhooks.** 5 s per attempt and one retry, cut to fit the deadlines above.

## Not covered

Full reference for this control, its limits and how to change them: [security.md](security.md).

- **No database when Supabase is off.** Checks and feedback are then kept only in per-instance memory and in webhook deliveries; nothing survives a restart. Analytics return `source: "none"`, and branding writes return 503.
- **Per-instance state.** Without Supabase, rate limits, the answer cache, in-flight sharing and feedback de-duplication are all per serverless instance and reset on cold starts. Even with Supabase on, the answer cache, in-flight sharing and feedback de-duplication stay per instance (the stored-answer lookup is the shared part).
- **Check ids are not verified.** Feedback accepts any well-formed `checkId`.
- **Webhook delivery is best effort.** There is no queue or later redelivery.
- **Branding `logoPath` is checked by pattern only.** A well-formed path that was never uploaded shows a broken image.
- **The backup is a different model.** Its probabilities are not directly comparable with Jev's, even though the same thresholds turn them into verdicts.
- **The Jev circuit breaker is per instance.** Each warm instance learns about a Jev outage on its own.
- **The live OpenAI call has not been run.** The request was checked against the OpenAI docs on 2026-12-05 and against mocks, not against the real API.
- **The analytics and branding read routes have no shared database rate limit**, by design, because branding is read on every page load.
- **No full Content-Security-Policy.** The CSP only sets `frame-ancestors 'none'`. The app relies on inline pre-paint scripts and inline brand styles, so a script and style policy needs nonces, which are not in place yet.
- **The sign-in throttle is per instance**, in memory, and resets when an instance restarts. Without a shared store, a guesser spread over several instances gets 10 attempts per 10 minutes on each.
