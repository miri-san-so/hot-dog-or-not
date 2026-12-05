# Security and abuse prevention

How Hot Dog or Not limits misuse, what each control does when it triggers, and what it does not cover. The README's "Limits and abuse protection" table is the short version; this file is the reference. Status codes, error codes and response bodies are described in full in [api.md](api.md).

"Memory" below means the memory of one server instance (one warm Vercel Function). "Supabase-backed" means the count is also kept in the `hdon_rate_limits` table, so it holds across instances when `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are set. Every limit in `lib/constants.ts` is changed by editing that constant and redeploying, unless an environment variable is named.

## Controls

### Sign-in gate

| | |
|---|---|
| Protects against | Use of the app or its API by anyone without the password, and password guessing |
| Rule | HTTP Basic Auth on every page and API route (build assets excepted). The password is compared in constant time (`timingSafeEqual` on SHA-256 digests). After 10 failed sign-ins from one client in 10 minutes, further attempts are refused without the password being checked until the window ends. A request without an `Authorization` header is not counted, because browsers send one first. |
| Set by | `BASIC_AUTH_USER`, `BASIC_AUTH_PASSWORD` (empty turns sign-in off); `SIGN_IN_MAX_FAILURES` = 10 and `SIGN_IN_WINDOW_MS` = 10 minutes in `lib/server/basic-auth.ts` (kept there, not in `lib/constants.ts`, because Proxy code cannot import it) |
| Implemented in | `proxy.ts`, `lib/server/basic-auth.ts` |
| Client sees | 401 with `WWW-Authenticate`, so the browser shows its sign-in prompt; API paths get JSON `{ ok: false, code: "unauthorized" }`. When throttled, 429 with `Retry-After` and code `rate_limited` ("Too many sign-in attempts. Wait a few minutes and try again."). |
| Across instances | No, memory per instance (at most 5000 clients tracked) |
| Change it | Set the password in the environment; edit the two constants in `lib/server/basic-auth.ts` |

### Batch cap in the browser

| | |
|---|---|
| Protects against | A selection or drop of thousands of files freezing the tab |
| Rule | At most 20 photos wait at once. Files over the cap are counted and skipped before any per-file work (preview URL, hashing, thumbnail). Non-photos, folders, empty files, files over 40 MB and duplicates are skipped too. Up to 5 names per reason are kept. |
| Set by | `MAX_BATCH_SIZE`, `MAX_SOURCE_BYTES`, `NOTICE_NAMES_LIMIT` in `lib/constants.ts` |
| Implemented in | `lib/pick-photo.ts`, `addPhotos` in `lib/use-photo-check.ts`, shown by `components/organisms/home/pick-summary.tsx` |
| Client sees | "3 of 5 files are being checked." and a "Not checked" list by reason (`home.pick.*`, `check.notice.*`); when nothing is usable, "None of the N selected files can be checked." |
| Across instances | Not applicable (browser only) |
| Change it | Edit the constants |

### Rate limits

| Limit | Value | Constant | Held in | Client sees |
|---|---|---|---|---|
| Checks per browser | 10 per 60 s, sliding, counted across tabs | `RATE_LIMIT_MAX_CHECKS`, `RATE_LIMIT_WINDOW_MS` | localStorage (`hdon.checks`); memory when storage is blocked | The queue pauses with a countdown and resumes (`check.pauseClientLimit`, `check.pauseCountdown*`); nothing fails |
| Classify requests per client | 20 per 60 s per IP address | `SERVER_RATE_LIMIT_PER_CLIENT`, `RATE_LIMIT_SCOPE.classify` | Memory, then Supabase-backed | 429 `rate_limited` with `retryAfterSeconds` and `Retry-After`; the browser pauses for exactly that long |
| Feedback | 20 per 60 s per IP address | `FEEDBACK_RATE_LIMIT_PER_CLIENT`, `RATE_LIMIT_SCOPE.feedback` | Memory, then Supabase-backed | 429 `rate_limited`; feedback is kept in the browser and retried |
| Branding changes | 10 per 60 s per IP address | `RATE_LIMIT_SCOPE.brandingWrite` | Memory, then Supabase-backed | 429 `rate_limited` |
| Branding reads | 60 per 60 s per IP address | `RATE_LIMIT_SCOPE.brandingRead` | Memory only | 429 `rate_limited` |
| `GET /api/analytics` | 30 per 60 s per IP address | `RATE_LIMIT_SCOPE.analytics` | Memory only | 429 `rate_limited` |
| New model calls | 120 per 60 s per instance | `SERVER_RATE_LIMIT_UPSTREAM` | Memory | 429 `busy` with `retryAfterSeconds`; the browser pauses |

The client key is the first address in `x-forwarded-for`, then `x-real-ip` (`clientKeyFrom` in `lib/server/rate-limit.ts`). On Vercel the platform sets `x-forwarded-for`. Server limits are implemented in `lib/server/rate-limit.ts` and `lib/server/shared-rate-limit.ts`; the browser limit in `lib/check-rate-limit.ts`. A clock moved backwards cannot lock the browser for more than `RATE_LIMIT_MAX_WAIT_MS` (10 minutes).

### Daily caps on model calls

| | |
|---|---|
| Protects against | Running up the model bill over a day |
| Rule | New model calls per IP address per day, and in total per day. Windows reset at 00:00 UTC. Counted only right before a model call, so cache hits, stored answers and shared calls never count. |
| Set by | `DAILY_CHECK_LIMIT_PER_CLIENT` (default 500) and `DAILY_CHECK_LIMIT_TOTAL` (default 5000); `0` or empty turns a cap off. Defaults in `DAILY_CHECK_LIMIT_PER_CLIENT_DEFAULT` and `DAILY_CHECK_LIMIT_TOTAL_DEFAULT`. |
| Implemented in | `takeDailySlot` in `lib/server/shared-rate-limit.ts`, called from `lib/server/classify.ts` |
| Client sees | 429 `daily_limit` with `retryAfterSeconds` until the reset; message `code.daily_limit` ("Today's limit for photo checks has been reached. Try again tomorrow.") |
| Across instances | Memory (at most 10000 clients tracked), then Supabase-backed |
| Change it | Set the environment variables and redeploy |

### One model call per distinct photo

| | |
|---|---|
| Protects against | Repeated uploads of the same photo costing model calls |
| Rule | Photos are keyed by SHA-256. The browser answers repeats from memory (100 answers per page) and lets duplicates in one batch share a request. The server answers from a cache (500 entries, 10 minutes), lets identical uploads in flight share one call, and with Supabase reuses another instance's stored answer. Repeats return the same `checkId`. |
| Set by | `RESULT_CACHE_LIMIT`, `SERVER_RESULT_CACHE_MAX_ENTRIES`, `SERVER_RESULT_CACHE_TTL_MS` |
| Implemented in | `lib/photo-hash.ts`, `lib/result-cache.ts`, `lib/server/classify.ts`, `lib/server/result-cache.ts`, `lib/server/check-store.ts` |
| Client sees | The same answer; `X-Result-Source` says `cache`, `shared`, `store` or `model` |
| Across instances | Cache and in-flight sharing per instance; the stored-answer lookup is Supabase-backed |

### Upload validation

| Check | Rule | Status and code |
|---|---|---|
| Declared size | `Content-Length` over the limit is refused before the body is read | 413 `too_large` |
| Capped body read | Reading stops at 4 MiB plus room for the multipart wrapper (`MAX_UPLOAD_BYTES`) | 413 `too_large`; 400 `upload_incomplete` for a broken upload |
| Content type | `multipart/form-data` only | 415 `invalid_request` |
| One file | Exactly one file in field `photo` | 400 `too_many_photos` or `no_photo` |
| Real image bytes | JPEG or PNG identified from the bytes; the declared type and file name are ignored | 415 `wrong_type` or `not_an_image` |
| Dimensions | 280 to 1568 px on each side (`MIN_IMAGE_SIDE_PX`, `MAX_IMAGE_SIDE_PX`), read from the header | 422 `bad_dimensions` with `minSidePx` and `maxSidePx` |

Implemented in `lib/server/read-body.ts`, `lib/server/upload.ts` and `lib/server/image-sniff.ts`. The browser shows `code.<code>` in the active language. All of these run before the model is called.

### Feedback

| | |
|---|---|
| Protects against | Feedback spam and storage growth |
| Rule | JSON only, body up to 4096 bytes (`FEEDBACK_MAX_BYTES`), comment up to 500 characters (`FEEDBACK_COMMENT_MAX_LENGTH`), 20 requests a minute per IP address. Keyed by `checkId`: a repeat within 24 hours on the same instance is reported as a duplicate (`FEEDBACK_SEEN_TTL_MS`, `FEEDBACK_SEEN_MAX_ENTRIES` = 2000), and in Supabase it is an upsert on `check_id`, so one check never has more than one feedback row. The comment text is never logged. |
| Implemented in | `app/api/feedback/route.ts`, `lib/server/feedback.ts`, `lib/server/feedback-store.ts` |
| Client sees | 200 with `duplicate`; 413 `too_large`, 415 or 400 `invalid_request`, 429 `rate_limited` |

### Shared branding

| | |
|---|---|
| Protects against | Changing the brand for everyone, and hostile logo files |
| Rule | With `ADMIN_TOKEN` set, `PUT`, `DELETE` and the logo upload need a matching `X-Admin-Token`, compared in constant time. Logos are identified from their bytes (PNG, JPEG, WebP or SVG) and limited to 512 KB (`BRANDING_LOGO_MAX_BYTES`). SVGs with scripts, event handlers, external references or embedded documents are refused, and only same-document `#` references are allowed. Logos are only ever shown through `<img>`, where SVG scripts do not run. Branding bodies are limited to 2048 bytes (`BRANDING_MAX_BYTES`), names to 40 characters, colours to six-digit hex. |
| Implemented in | `lib/server/admin-gate.ts`, `lib/server/logo-sniff.ts`, `app/api/branding/route.ts`, `app/api/branding/logo/route.ts` |
| Client sees | 401 `admin_token_required` or 403 `admin_token_invalid`, shown next to the Admin token field; 413 `logo_too_large`, 415 `logo_wrong_type`, 422 `logo_unsafe` |
| Across instances | Yes for the token rule (it is in the environment) |
| Change it | Set `ADMIN_TOKEN`. In this deployment it is empty, so anyone who can sign in can change the shared branding. |

### Outbound requests

| | |
|---|---|
| Protects against | Making the server call an address an attacker chooses |
| Rule | The only outbound calls are to TypeSafe, to OpenAI when `BACKUP_LLM_KEY` is set (a fixed address, `OPENAI_RESPONSES_URL`), to Supabase and to `WEBHOOK_URL`, all from the environment or the code. No route takes a URL from the request. `WEBHOOK_URL` must be https (http only on localhost); a bad value is reported once in the log, without printing it, and webhooks stay off. Redirects are not followed (`redirect: "manual"`). Each delivery times out after 5 s (`WEBHOOK_TIMEOUT_MS`). Requests are signed with HMAC-SHA256 when `WEBHOOK_SECRET` is set. |
| Implemented in | `lib/server/webhook.ts` |

### CSV export

Cells that start like a spreadsheet formula are neutralised before quoting, so a file name or comment cannot run a formula when the export is opened in a spreadsheet. Implemented in `lib/export-records.ts`.

### Security headers

Set on every page, route and file in `next.config.ts`:

| Header | Value | Stops |
|---|---|---|
| `X-Content-Type-Options` | `nosniff` | Browsers guessing content types |
| `Referrer-Policy` | `strict-origin-when-cross-origin` | Full URLs leaking to other sites |
| `X-Frame-Options` | `DENY` | Framing by another site (older browsers) |
| `Content-Security-Policy` | `frame-ancestors 'none'` | Framing by another site |
| `Permissions-Policy` | `camera=(), microphone=(), geolocation=()` | Use of those devices |
| `Strict-Transport-Security` | `max-age=31536000; includeSubDomains` | Downgrade to http |

### Slow or failing dependencies

| Dependency | Rule | Constant |
|---|---|---|
| TypeSafe | 11 s per attempt, one retry, backoff up to 1 s, inside a 25 s budget under the route's 30 s `maxDuration`. A timeout gives 504 `upstream_timeout`. | `MODEL_TIMEOUT_MS`, `MODEL_MAX_RETRIES`, `MODEL_BACKOFF_MAX_MS`, `SERVER_TIME_BUDGET_MS` |
| TypeSafe with the OpenAI backup configured | Jev gets one attempt of at most 9 s, and 10 s stays reserved for the backup inside the same budget. On a provider-side Jev failure (timeout, connection error, 5xx or overload, upstream 429, rejected or missing key, unusable answer) OpenAI answers instead; an image Jev refused, a cancelled request or our own limits never fall back. After 3 provider-side Jev failures in a row an instance skips Jev for 60 s and asks the backup directly, then tries Jev again. One photo takes one daily cap slot whichever provider answers. If both fail: 504 `upstream_timeout` when either timed out, otherwise 502 `upstream_unavailable`. The answering provider is named in `X-Result-Provider`. | `BACKUP_LLM_KEY`, `BACKUP_LLM_MODEL`, `JEV_TIMEOUT_WITH_BACKUP_MS`, `BACKUP_TIMEOUT_MS`, `BACKUP_MIN_BUDGET_MS`, `JEV_BREAKER_FAILURE_THRESHOLD`, `JEV_BREAKER_COOLDOWN_MS`; `lib/server/providers/` |
| Supabase on the photo check path | 800 ms for rate limits and the stored-answer lookup; after one failure the database is skipped on that instance for 30 s and in-memory behaviour is used | `SUPABASE_RATE_LIMIT_TIMEOUT_MS`, `SUPABASE_LOOKUP_TIMEOUT_MS`, `STORAGE_HOT_PATH_BACKOFF_MS` |
| Supabase elsewhere | 4 s for writes and the analytics and branding routes, 8 s default; failures are logged at most once a minute per kind | `SUPABASE_WRITE_TIMEOUT_MS`, `SUPABASE_FETCH_TIMEOUT_MS`, `STORAGE_LOG_THROTTLE_MS` |
| Storage and webhooks | Run after the response (Next.js `after`), so they never delay an answer | `lib/server/after-response.ts` |
| Browser | Each check gives up after 35 s and shows its own message with Try again | `CHECK_TIMEOUT_MS` |

## Data handling

| Where | What is kept | What is never kept |
|---|---|---|
| Browser | History of the 500 newest checks (`hdon.records`: verdict, probability, file name and size, time, feedback), 240 px JPEG thumbnails for the 60 newest, settings, branding, locale, recent check times | Full images |
| Server without Supabase | Nothing durable. Per-instance memory holds the result cache (hash and answer), rate limit counters and recently seen feedback ids. | Image bytes |
| Supabase | `hdon_checks`: check id, SHA-256 of the image, verdict, probability, duration, model, time, the browser's language and an optional anonymous per-browser id. `hdon_feedback`: rating, expected answer, optional comment. `hdon_rate_limits`: bucket names, which contain client IP addresses, and counts per window. `hdon_branding`: shared name, colour and logo path. `hdon_webhook_deliveries`: delivery outcomes. The shared logo file in the `hdon-branding` storage bucket. | Image bytes of checked photos |
| TypeSafe | Each photo is sent to TypeSafe (Jev) to be checked | |
| OpenAI | The photo is sent only when `BACKUP_LLM_KEY` is set and Jev fails on the provider side; never for invalid uploads, cancelled requests or requests refused by our limits. Sent with image detail `low` to the model in `BACKUP_LLM_MODEL` (default `gpt-6-luna`). | Anything when `BACKUP_LLM_KEY` is empty |
| Webhook receiver | `check.completed` and `feedback.submitted` events, with the image hash, never the image | Image bytes |

Row Level Security is on for every `hdon_` table with no policies, so only the server, with the service role key, can read or write.

## Secrets and configuration

- `LLM_KEY`, `BACKUP_LLM_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `WEBHOOK_SECRET`, `ADMIN_TOKEN` and `BASIC_AUTH_PASSWORD` are read only on the server. `BACKUP_LLM_KEY` is sent only in the `Authorization` header of the OpenAI request and never logged. None has a `NEXT_PUBLIC_` prefix, and none must be given one.
- `lib/server/supabase.ts` imports `server-only`, so a build that pulls it into browser code fails.
- Keys, image bytes and upstream error bodies are never logged and never sent to the browser. API failures carry a stable code, an English message and only the numbers a translation needs.
- The sign-in password in the README is in the repository. Change it before sharing the app widely.
- Configuration is read at runtime from the environment; see the README's environment variables table and [setup.md](setup.md).

## Not covered, and suggested next steps

| Gap | Effect | Suggested next step |
|---|---|---|
| Per-instance limits without Supabase; the sign-in throttle is always per instance | Traffic spread over many instances is limited less | Set up Supabase, or add limits in the platform firewall (for example Vercel's WAF rate limiting) in front of the app |
| One shared password, no individual accounts | No way to revoke one person or see who did what | Individual accounts through an identity provider, with roles for branding changes |
| No bot protection | Scripted traffic that stays under the limits is not told apart from people | A challenge (for example Vercel BotID or Cloudflare Turnstile) on upload |
| Content-Security-Policy only sets `frame-ancestors` | Injected script or style would not be blocked by policy | A nonce-based policy for scripts and styles; the pre-paint scripts and inline brand styles need the nonce |
| Limits keyed by IP address | Many people behind one address share a limit; one person with many addresses gets more | Key limits by account once accounts exist |
| `ADMIN_TOKEN` empty in this deployment | Anyone who can sign in can change the shared branding | Set `ADMIN_TOKEN` |

## Checklist for a public deployment

- [ ] Change `BASIC_AUTH_PASSWORD` from the value in the README, or put the app behind real accounts.
- [ ] Set `ADMIN_TOKEN` if only some people should change the shared branding.
- [ ] Set `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` so rate limits and daily caps hold across instances.
- [ ] Choose `DAILY_CHECK_LIMIT_PER_CLIENT` and `DAILY_CHECK_LIMIT_TOTAL` to match the model budget.
- [ ] Decide whether sending photos to a second provider (OpenAI) is acceptable before setting `BACKUP_LLM_KEY`. Without it, photos only go to TypeSafe.
- [ ] If webhooks are used, make `WEBHOOK_URL` https and set `WEBHOOK_SECRET`, and verify signatures on the receiver.
- [ ] Add platform firewall rate limiting or bot protection if the app is reachable by anyone.
- [ ] Check the response headers on the deployed URL (`curl -sI`).
