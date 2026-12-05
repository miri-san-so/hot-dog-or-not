# Hot Dog or Not

Add one photo or a batch of them and find out whether each shows a hot dog. The verdict comes from [Jev](https://docs.typesafe.ai/images), TypeSafe's System One model, which returns a probability rather than generated text. In a live check, Jev (model `jev-1.14.0`) returned 0.98 for a hot dog photo and 0.02 for a pizza, in about 400 ms each. The app is built with Next.js 16 (App Router), deploys to Vercel, and runs its API routes as Vercel Functions.

## Sign-in

The whole app, including the API routes, sits behind HTTP Basic Auth. A request without a valid sign-in gets 401, for pages and API routes alike.

The user name and password come from the `BASIC_AUTH_USER` and `BASIC_AUTH_PASSWORD` environment variables (see `.env.example`). Leave the password empty to turn sign-in off. Keep the real values out of the repository.

## Run it

```bash
npm install
npm run dev
```

Open http://localhost:3000 and sign in. Requires Node.js 22 or newer.

| Command | What it does |
|---|---|
| `npm run dev` | Start the development server. |
| `npm run build` | Build for production. |
| `npm start` | Serve the production build. |
| `npm run lint` | Run ESLint. |

## What using it is like

### The dashboard

From 56 rem wide, a dark sidebar on the left holds Home, Reports, Gallery and Settings, a notification bell that opens a panel of recent messages, a "Take tour" button that walks through the app in six steps, and the signed-in user name with a sign-out button (shown when sign-in is on). The sidebar collapses to an icon rail, and the choice is remembered in this browser. Below 56 rem, a top bar with a menu button opens the same navigation as a slide-in panel.

| Page | What it shows |
|---|---|
| Home | An upload bar (browse, drop or paste), the current check, bar charts of classifications and of false positives reported by users for the last 7 days, and an activity table of recent batches (uploader, number of images, total size, result, time; 10 rows at a time with "Show more"). Export CSV and Export JSON in the table header download this browser's finished checks; in sample data mode they still export the real history, never the sample. |
| Gallery | A grid of checked photos with a date range and a classification filter. Real uploads keep a small thumbnail (240 px JPEG) in this browser for the 60 newest checks; older entries drop theirs first when storage is full. |
| Reports | A table with one row per month, newest first: classifications, verdict split, false positives reported and agreement. Each row has "Download PDF" (an A4 report with a summary and daily totals, built in the browser when pressed) and a smaller CSV download with that month's records. |
| Settings | A full page with every display, language and branding setting, and a History section that shows how many checks are saved in this browser and clears them. Clearing can be undone from the confirmation toast. |

#### Sample data

Add `?mockData=true` to any page address to fill Home, Gallery and Reports with generated sample data: 180 checks over the last six months, the same on every visit. The choice is remembered for the browser tab (sessionStorage key `hdon.mockData`), so it survives moving between pages. `?mockData=false` turns it off, as does closing the tab. Sample data is never written to the real history in this browser or to the server.

### Checking photos

Pick, drop or paste one photo or up to 20 at once. Each photo gets one of three verdicts:

| Verdict | Probability |
|---|---|
| Hot dog | 0.7 or higher |
| Not hot dog | 0.3 or lower |
| Can't tell | In between, with a hint to try a clearer photo |

Two photos are checked at a time. The answer panel shows the most recent result on a scale from "Not hot dog" to "Hot dog", and a list below shows every photo with its status in words. Photos added while a batch runs join the same batch.

When only some of the selected files can be checked, the valid photos go ahead and a summary on Home says so ("3 of 5 files are being checked.") and lists the others under "Not checked", grouped by reason, with up to five file names per reason (long names shortened in the middle) and "and 2 more" for the rest:

| Reason | Shown as |
|---|---|
| Not a photo | Not a JPEG or PNG photo |
| Folder | Folder: add the photos inside it instead |
| Empty file | Empty file |
| Too large to open | Larger than 40 MB |
| Over the batch cap | Over the limit of 20 photos per batch: add them after this batch finishes |
| Duplicate | Already in this batch |

The summary has "Add more photos" and "Dismiss". When none of the selected files can be checked, it says "None of the 5 selected files can be checked." and offers "Choose different photos" instead.

The browser rotates each photo upright, resizes it into the 280 to 1568 px range Jev accepts, and re-encodes it as JPEG before upload, so a large phone photo goes out as a small upload. Formats the browser can open but the API does not take, such as WebP, are converted on the way. Image bytes are never stored.

### On a slow or unreliable connection

- After five seconds the panel changes from "Checking the photo" to "Still checking. This can take longer on a slow connection."
- Each request gives up after 35 seconds, just above the server's 30 second limit, and the photo is marked with its own message and a Try again button.
- When the connection drops, the queue pauses and says so. Photos that were waiting stay waiting, and checking carries on by itself when the browser is back online. Going offline does not use up a rate limit slot.
- A single photo can be cancelled while it is checked. A batch has "Cancel remaining".
- A timeout, a lost connection, an unreadable server answer and a server error each get their own message. One failed photo never stops the rest of a batch.

### Limits that pause rather than fail

Each browser may send 10 checks a minute, counted across all its tabs. When that is used up, or the server answers 429, the queue pauses with a live countdown ("Checking continues in 42 seconds.") and resumes on its own. No photo is marked as failed because of a rate limit.

Checking the same photo again is answered from memory in the browser, with no request and no rate limit slot used. Two copies of one photo in the same batch share a single request.

### Results, history and feedback

| Feature | What it does |
|---|---|
| History | The 500 newest finished checks are kept in this browser (localStorage key `hdon.records`; no image data apart from the small gallery thumbnails) and shared across tabs. Home, Gallery and Reports read it. |
| Export | Download every finished check as CSV (UTF-8 with BOM, CRLF line endings, cells guarded against spreadsheet formulas) or JSON. |
| Feedback | Thumbs up or down on each result. Thumbs down asks what the photo really shows. Feedback that cannot be sent is kept and retried when back online or on the next visit. |
| Dashboard figures | Home's 7 day charts and activity table, the Gallery and the monthly Reports are worked out in the browser from this browser's history (or from sample data with `?mockData=true`), also when Supabase is set up. |

### Settings for every reader

The Settings page holds light and dark themes (or match the device), three text sizes, higher contrast, reduced motion and "Read results aloud". A small script applies saved settings before the first paint, so a dark theme or large text is in place when the page appears. Every size is in rem, so the larger text sizes scale the whole interface. Controls are at least 2.75 rem tall, hover effects only apply to devices that can hover, and every control has a visible focus ring.

Screen readers hear a single photo's result as it arrives. A batch is announced when it starts, every five finished photos, and when it ends, rather than photo by photo. A rate limit countdown is shown, not read out every second.

### Languages

English, German and Italian. The language follows the browser and can be changed in Settings. Numbers, percentages and dates use the chosen language's format, and "Read results aloud" speaks in it.

### Notifications

Outcomes of actions (a batch finished, export downloaded, history cleared, connection lost or back) appear as stacked toasts. Each kind of event has a stable id, so a repeat updates one toast instead of piling up. Toasts pause while hovered, focused or while the tab is hidden, and can be swiped away. When the page already announces the same news, the toast is not announced a second time.

### Your own brand

A deployer sets the product name, description, logo, accent colour and negative colour in one file. People can change the name, logo and accent for their own browser, or for everyone when Supabase is set up. See [White-labeling](#white-labeling).

## How it is built

### The request path

```
Browser                                   Server (Vercel Function)              TypeSafe
-------                                   ------------------------              --------
pick / drop / paste
  -> skip non-photos, cap at 20
  -> queue (2 at a time)
  -> rotate, resize, re-encode as JPEG
  -> SHA-256 of the upload
  -> answered before?  ---- yes ----> show it
  -> offline? rate limited? -> pause
  -> POST /api/classify  ------------>  sign-in gate (proxy.ts)
                                          guards, in order:
                                          key, content type, declared size,
                                          per-client rate limit, capped body read,
                                          form, file count, type, size,
                                          magic bytes, pixel size
                                        SHA-256 of the bytes
                                          cached?  in flight?  stored?
                                        model call  --------------------------->  Jev
                                        <--------------------------------------  probability
                                          if Jev fails on its side and
                                          BACKUP_LLM_KEY is set: same question --->  OpenAI (backup)
                                        verdict + checkId to the browser
                                        after the response:
                                          store the check, send the webhook
  <- validate the answer shape
  -> show it, keep it in history
```

Each guard on the server returns either a rejection or nothing, so the route reads as a list of checks. Uploads are identified by their bytes, never by the declared type or file name: a file that claims to be a JPEG but is not one gets 415 `not_an_image`.

### Idempotency at both ends

| Where | Keyed by | What happens to a repeat |
|---|---|---|
| Browser | SHA-256 of the prepared upload | Answered from memory, no request. Duplicates in one batch share one request. |
| Server, one instance | SHA-256 of the photo bytes | Answered from a 500 entry cache for 10 minutes. Uploads that arrive while the same photo is being checked wait for that call. |
| Server, all instances | Same, with Supabase on | Another instance's stored answer is reused. |

A repeated upload returns the same `checkId` as the first. Webhooks and stored rows are written once per distinct check, not for repeats. The `X-Result-Source` response header says whether an answer came from the model, the cache, the store or a shared call.

A shared call is cancelled only when every request waiting on it has gone away, so one impatient browser cannot cancel the answer for another.

### Rate limiting at both ends

| Where | Limit | Held in |
|---|---|---|
| Browser | 10 checks per minute, sliding window | localStorage, shared across tabs. Falls back to memory when storage is blocked. A clock moved backwards cannot lock it for more than 10 minutes. |
| Server, per client | 20 classify requests per minute | Memory, then a Supabase counter across instances when configured |
| Server, per instance | 120 new model calls per minute | Memory. Cache hits and shared calls do not count. |

The server sends `retryAfterSeconds` and a `Retry-After` header with every 429, and the browser pauses for exactly that long.

### One source of truth per concern

| Concern | Owner | Everything else is derived |
|---|---|---|
| Photo checks in this visit | `lib/use-photo-check.ts`, one reducer over an ordered list of items | Counts, batch progress, the featured photo and the pause state are computed from it. |
| Finished checks across visits | `lib/records-store.ts` | Home, Gallery, Reports and export read it through `lib/dashboard-data.ts`. |
| Every user-visible string | `lib/i18n/messages/en.ts` | German and Italian must define every key or the type-check fails. |
| Deployment brand | `lib/brand.ts` | Header, page title and colour tokens. |
| Colour, type and spacing | `app/styles/tokens/` | Components read semantic or component tokens only. |
| Limits, thresholds, storage keys | `lib/constants.ts` | |

The client stores (records, display preferences, brand, locale) share one pattern: a small external store read through `useSyncExternalStore`, persisted to localStorage, synced across tabs, and kept in memory for the visit when storage is blocked.

### Optional Supabase, contained failures

Supabase adds shared storage. Without it, every feature keeps working on per-browser or per-instance memory. With it, a database call that fails or is slow falls back to that same in-memory behaviour, so a database outage does not stop photo checks. The service role key stays on the server: the module that uses it is marked `server-only`, so a build that imports it into client code fails.

### After the response

Storing a check, storing feedback and sending webhooks run after the response has been sent (Next.js `after`). A slow database or webhook receiver does not slow the answer down. Webhooks go only to the deployer's `WEBHOOK_URL`, never to an address from the browser, and are signed with HMAC-SHA256 when `WEBHOOK_SECRET` is set.

### Errors as codes

Every API failure carries a stable `code` (for example `rate_limited`, `bad_dimensions`), an English `message`, and the numbers a translation needs as separate fields (`retryAfterSeconds`, `minSidePx`, `maxSidePx`, `maxBytes`). The browser shows `code.<code>` from the message catalogue in the active language and falls back to the English message. Upstream error bodies, stack traces and keys are never sent to the browser or written to logs.

### Where time and bytes are saved

Upload and network

| What is done | What it saves |
|---|---|
| The browser rotates, resizes (280 to 1568 px per side) and re-encodes each photo as JPEG at quality 0.88, trying 0.72 if the first encode is over 4 MiB (`lib/prepare-image.ts`). | A large phone photo goes out as a small upload, under Vercel's 4.5 MB request limit. |
| The photo is sent as multipart file bytes (`FormData`), not as base64 text. | No base64 overhead on the upload. |
| Two photos are checked at a time (`CHECK_CONCURRENCY`). | A batch moves without flooding the server or the rate limit. |
| Only the photos that fit under the cap of 20 waiting photos get an item and a preview URL; hashing and thumbnails run when a photo's turn comes. | A very large selection costs a count, not per-file work. |
| One model call per distinct photo: the browser keys photos by SHA-256 of the prepared upload (100 answers kept for the page), the server keeps 500 answers for 10 minutes, identical uploads in flight share one call, and with Supabase other instances' stored answers are reused. | Repeats cost no model call, and in the browser no request or rate limit slot. |

Server

| What is done | What it saves |
|---|---|
| Guards run cheapest first: API key, content type, declared size and the per-client rate limit before the body is read, then a capped body read, file count, type, size, image bytes and pixel size, and only then the model call. | Bad or oversized requests are refused before the body is read or the model is called. |
| The TypeSafe client is created once per instance. Each model attempt times out after 11 s, with one retry and at most 1 s of backoff, inside a 25 s budget under the route's 30 s limit. | No client setup per request, and a slow upstream ends as a clear timeout instead of a cut-off function. |
| A browser that cancels or disconnects aborts the model call, unless another request is still waiting on the same shared call. | No model time spent on answers nobody will read. |
| Storing checks and feedback and sending webhooks run after the response (Next.js `after`). | The answer is not held up by the database or a webhook receiver. |
| Rate limits are counted in memory first, then in Supabase. Database calls on the photo check path time out after 800 ms, and after one fails they are skipped on that instance for 30 s. | A slow or failing database adds at most a short wait to a check, then none. |

Rendering and loading

| What is done | What it saves |
|---|---|
| Pages fetch no data on the server, so they are prerendered as static shells; records are read in the browser after load. | Pages are served from the build output without server work. |
| Four small inline scripts apply theme, text size, brand colour, language and the collapsed sidebar before the first paint. | No flash of the wrong theme, colour or layout. |
| Charts, tables and gallery tiles have fixed-size placeholders while records load, gallery tiles have a fixed 4:3 frame, and the header logo has a fixed box. | No layout shift when data or images arrive. |
| One variable font (Noto Sans) with `display: swap` and a metric-matched local fallback. | Text shows at once and barely moves when the font arrives. |
| jsPDF is imported only when "Download PDF" is pressed. Gallery images load lazily and decode asynchronously; thumbnails are 240 px JPEGs, kept for the 60 newest checks. | A smaller first load, and less storage and decoding for the gallery. |
| Animations change only transform, opacity or background colour, and reduced motion turns movement off. | Animations stay off layout and paint-heavy properties. |

State and updates

| What is done | What it saves |
|---|---|
| Client state lives in small external stores read with `useSyncExternalStore`; counts, batch progress, chart series and reports are computed from the stored list, not stored separately. | Only components that read a value re-render, and derived figures cannot drift out of step. |
| A repeated event updates its toast instead of adding one, the accent colour is saved 400 ms after the picker stops moving, and the rate limit countdown is shown but not read out every second. | No wall of toasts, one save per colour choice, and quiet screen readers during a pause. |
| History keeps the 500 newest checks without image data apart from thumbnails. When storage is full, thumbnails are dropped first, then the oldest half of the records. | Storage stays bounded and history keeps saving. |
| Styles are plain CSS files in cascade layers, imported once from `app/globals.css` and driven by tokens. | No CSS-in-JS work at runtime, and themes switch by changing attributes on `<html>`. |

## Limits and abuse protection

Each row answers one way the app could be misused. [docs/security.md](docs/security.md) has the exact constants, files, status codes and how to change each limit.

| If someone... | What happens | Where it is enforced |
|---|---|---|
| guesses the password | Every page and API route needs the sign-in. Passwords are compared in constant time. After 10 wrong passwords from one IP address in 10 minutes, further attempts get 429 with `Retry-After` for the rest of the window, without the password being checked. | `proxy.ts`, `lib/server/basic-auth.ts`; memory per instance |
| selects or drops thousands of files | Only 20 photos can wait at once. The cap is applied before any per-file work (preview, hashing, thumbnail), and the skipped files are listed by reason with their names. | Browser (`lib/use-photo-check.ts`) |
| hammers the check | 10 checks a minute per browser, counted across tabs; 20 classify requests a minute per IP address; 120 new model calls a minute per server instance. The browser queue pauses with a countdown and resumes, so no photo fails because of a limit. | Browser (localStorage); server memory, plus a Supabase counter across instances when configured |
| tries to run up the model bill over a day | 500 new model calls per IP address and 5000 in total per day, resetting at 00:00 UTC (`DAILY_CHECK_LIMIT_PER_CLIENT`, `DAILY_CHECK_LIMIT_TOTAL`; 0 turns a cap off). Over the cap, checks get 429 `daily_limit` with the time until the reset. Cache hits, stored answers and shared calls are free. | Server memory, plus a Supabase counter when configured |
| sends the same photo again and again | One model call per distinct photo: the browser answers repeats from memory, the server from a 10 minute cache or from a call already in flight, and with Supabase from a stored answer. Repeats return the same `checkId`. | Browser and server |
| uploads something that is not a photo, is too big or has the wrong size | The declared size is checked before the body is read, and the read stops at 4 MiB. Only one file per request, identified by its real JPEG or PNG bytes (the declared type and file name are ignored), 280 to 1568 px on each side. Each refusal has its own status and code. | Server (`lib/server/upload.ts`, `lib/server/image-sniff.ts`) |
| spams feedback | 20 feedback requests a minute per IP address, bodies up to 4 KB and comments up to 500 characters. Feedback is keyed by check, so a repeat is a duplicate or an update, never a new row. | Server; memory, and an upsert in Supabase |
| tampers with the branding | With `ADMIN_TOKEN` set, changes need it (compared in constant time). Logos are identified from their bytes (PNG, JPEG, WebP or SVG, up to 512 KB). SVGs with scripts, event handlers, external references or embedded documents are refused. Logos are only ever shown through `<img>`. Branding changes are limited to 10 a minute per IP address. | Server (`lib/server/admin-gate.ts`, `lib/server/logo-sniff.ts`) |
| tries to make the server call an address of their choosing | Webhooks go only to `WEBHOOK_URL` from the environment, which must be https (http only on localhost). Redirects are not followed. No route takes a URL from the request. | Server (`lib/server/webhook.ts`) |
| plants a spreadsheet formula in a file name or comment | Exported CSV cells that start like a formula are neutralised. | Browser (`lib/export-records.ts`) |
| embeds the app in another site or relies on content sniffing | `X-Frame-Options: DENY` and `Content-Security-Policy: frame-ancestors 'none'`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, a `Permissions-Policy` that turns off camera, microphone and location, and `Strict-Transport-Security`. | Every page, route and file (`next.config.ts`) |
| hopes for a leaked secret | API keys are only read on the server; the Supabase module is marked `server-only`, so importing it into browser code fails the build. Keys, image bytes and upstream error bodies are never logged or sent to the browser. | Server |
| makes a dependency slow or unavailable | Each model attempt times out after 11 s inside a 25 s budget; with `BACKUP_LLM_KEY` set, OpenAI answers when Jev fails on its side, and after 3 such failures in a row Jev is skipped for 60 s. Database calls time out (800 ms on the photo check path, 4 s for writes) and fall back to in-memory behaviour; after one failure on the photo check path the database is skipped for 30 s. Storage and webhooks run after the response. | Server (`lib/server/supabase.ts`, `lib/server/classify.ts`, `lib/server/providers/`) |

Not covered:

- Without Supabase, the server limits, daily caps and cache are per instance, so traffic spread over many instances is limited less. The failed sign-in limit is always per instance.
- One shared sign-in password, no individual accounts, and no record of who did what.
- No bot protection such as a challenge or CAPTCHA.
- The Content-Security-Policy only stops framing. There is no script or style policy, because the pre-paint scripts and brand styles are inline and would need nonces.
- Limits are keyed by the IP address from `x-forwarded-for`. Many people behind one address share a limit, and one person with many addresses gets more.
- With `ADMIN_TOKEN` empty, as in this deployment, anyone who can sign in can change the shared branding for everyone.

## Environment variables

Copy `.env.example` to `.env` and fill in what you need. On Vercel, add the same names under Project Settings, Environment Variables.

| Name | Required | Purpose |
|---|---|---|
| `LLM_KEY` | Yes | TypeSafe API key. Server only. |
| `BASIC_AUTH_USER` | No | Sign-in user name. Has a built-in default when unset. |
| `BASIC_AUTH_PASSWORD` | No | Sign-in password. Empty turns sign-in off. |
| `SUPABASE_URL` | No | Supabase project URL. |
| `SUPABASE_SERVICE_ROLE_KEY` | No | Supabase service role key. Server only. Never give it a `NEXT_PUBLIC_` prefix. |
| `ADMIN_TOKEN` | No | When set, changing the shared branding requires this token. Empty means anyone signed in can change it. |
| `WEBHOOK_URL` | No | HTTPS endpoint that receives `check.completed` and `feedback.submitted` events. |
| `WEBHOOK_SECRET` | No | When set, webhook requests are signed with HMAC-SHA256. |
| `DAILY_CHECK_LIMIT_PER_CLIENT` | No | New model calls per IP address per day. Defaults to 500; 0 turns the cap off. |
| `DAILY_CHECK_LIMIT_TOTAL` | No | New model calls per day across all clients. Defaults to 5000; 0 turns the cap off. |
| `BACKUP_LLM_KEY` | No | OpenAI API key for the backup classifier, used only when Jev fails on its side. Server only. Empty turns the backup off. |
| `BACKUP_LLM_MODEL` | No | OpenAI model for the backup. Empty uses `gpt-6-luna`. |

## White-labeling

There are three levels.

1. **Deployment defaults.** Edit `lib/brand.ts`: product name, description, logo file in `/public`, accent colour and negative colour. Text colours on the accent and negative are computed to meet WCAG AA contrast (4.5:1).
2. **In the app.** Settings, Branding: product name, logo upload (PNG, JPEG, WebP or SVG) and accent colour, with Reset branding to return to the defaults. Per browser, or shared by everyone when Supabase is set up.
3. **Tokens.** `app/styles/tokens/` holds the CSS custom properties in three layers: `primitives.css` (raw scales), `semantic.css` (meaning per theme and setting; the top of the file explains how to re-skin) and `components.css` (per-component values such as button height). The brand tokens (`--brand-accent`, `--brand-on-accent`, `--brand-negative`, `--brand-on-negative`, `--brand-font-display`, `--brand-font-interface`) feed the semantic layer.

The typeface is DM Sans, loaded in `app/layout.tsx`.

## Supabase setup

Without Supabase, history is kept per browser, branding is per browser, and server rate limits and the result cache are held in memory per server instance. With Supabase, checks and feedback are stored and available through `GET /api/analytics` and the `hdon_` tables, rate limits hold across instances, and branding is shared. The dashboard figures stay per browser either way.

1. Run `supabase/migrations/0001_hot_dog_or_not.sql` in the Supabase SQL editor. It is safe to run twice. Everything it creates is prefixed `hdon_`.
2. Optionally run `supabase/scripts/smoke_test.sql`, which checks the result and rolls itself back.
3. Set `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`.

Row Level Security is on for every table with no policies, so only the server, using the service role key, can read or write. `supabase/scripts/drop_hdon.sql` removes everything.

## Deploy to Vercel

1. Push the repository and import it in Vercel. No build settings need changing.
2. Add the environment variables above.
3. Deploy.

Vercel Functions accept request bodies up to 4.5 MB. Photos are resized in the browser first, and the server refuses uploads over 4 MiB. The classify function may run for up to 30 seconds.

## Known limitations

- Jev's image support is marked experimental by TypeSafe and is enabled through the `TypeSafe-Danger-Zone-Images` request header. Limits and formats can change between releases.
- **Privacy:** photos are sent to TypeSafe for checking. When `BACKUP_LLM_KEY` is set and Jev fails, the same photo is also sent to OpenAI.
- The backup classifier is a different model, so its probabilities are not directly comparable with Jev's; the same verdict thresholds apply to both. Answers say which provider produced them (`provider` in the response, `X-Result-Provider` header).
- The Jev circuit breaker (skip Jev for 60 s after 3 failures in a row, when a backup is set) is per serverless instance.
- Without Supabase, the server's rate limits and result cache live in each serverless instance's memory. They damp abuse from one client on a warm instance but are not shared between instances.
- Without Supabase, nothing is stored on the server: history and branding stay in each browser, and webhooks are the only durable record of checks and feedback.
- The dashboard charts, activity table, Gallery and Reports show this browser's checks only, even with Supabase.
- On a full page load in German or Italian, text shows in English until the page hydrates.
- The German and Italian strings were written without review by a native speaker.

## Project layout

```
app/
  api/classify            POST a photo, get a verdict
  api/feedback            POST thumbs up or down
  api/analytics           GET aggregate figures (Supabase only); not used by the interface
  api/branding            GET, PUT, DELETE shared branding; POST logo
  page.tsx                Home
  gallery/                Gallery page
  reports/                Reports page
  settings/               Settings page
  globals.css             imports only, in cascade layer order
  styles/                 tokens, base, atoms, molecules, organisms, utilities
components/
  ui/atoms                Button, Switch, SegmentedControl, Field, InlineScript, ...
  ui/molecules            Stat, EmptyState, ErrorState, LikelihoodScale, ...
  organisms/              shell, home, gallery, reports, settings, checker, results, branding, toast
lib/
  dashboard-data.ts       records for Home, Gallery and Reports, and the sample data switch
  mock-data.ts            generated sample data
  report-pdf.ts           monthly report as an A4 PDF (jsPDF, loaded only when a report is made)
  server/                 server-only code: guards, rate limits, cache, webhooks, Supabase
  i18n/                   message catalogues and locale store
  use-photo-check.ts      the check queue
  records-store.ts        finished checks kept in the browser
  constants.ts            limits, thresholds, storage keys
proxy.ts                  sign-in gate
supabase/                 migration and scripts
docs/                     setup, API and frontend architecture references
```

## Read more

| Document | Covers |
|---|---|
| [docs/setup.md](docs/setup.md) | Full setup and deployment guide, written so it can be handed to a coding assistant |
| [docs/security.md](docs/security.md) | Every abuse control with its limit, constant, file, client-facing result and how to change it; data handling; secrets; a checklist for public deployment |
| [docs/api.md](docs/api.md) | Every route, status code and error code, idempotency, rate limits, webhook payloads and signature checks |
| [docs/frontend-architecture.md](docs/frontend-architecture.md) | Tokens, cascade layers, routes and the app shell, component layers, dashboard data and sample data, client state, localization, notifications, accessibility conventions |
| [components/README.md](components/README.md) | Component layers and where a new component belongs |
| [supabase/README.md](supabase/README.md) | Each table and database function |
