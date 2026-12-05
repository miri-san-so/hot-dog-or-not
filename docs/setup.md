# Setup

## Summary for people

Hot Dog or Not is a Next.js 16.5 app. You add a photo and the server asks TypeSafe's Jev model whether it shows a hot dog. The server answers with a probability and a verdict. The whole app sits behind a simple sign-in. Shared storage (Supabase), webhooks and deployment to Vercel are optional.

**You need**

- Node.js 22 or newer, and npm.
- A TypeSafe API key for Jev, from the TypeSafe developer console.
- Optional: a Supabase project, to store checks and feedback (read through `GET /api/analytics`), share branding, and hold rate limits across server instances.
- Optional: a Vercel account and the Vercel CLI (`npm i -g vercel`), to deploy.
- Optional: an HTTPS endpoint that can receive webhooks.
- Optional: an OpenAI API key, for the backup classifier that answers when Jev fails. With it set, photos may also be sent to OpenAI.

**Steps**

1. Clone the repository and `cd` into it.
2. Run `npm install`.
3. Copy `.env.example` to `.env` and fill in `LLM_KEY`.
4. Run `npm run dev`.
5. Open http://localhost:3000 and sign in. The user name and password are listed in `README.md`. They come from `BASIC_AUTH_USER` and `BASIC_AUTH_PASSWORD` in `.env`, and an empty password turns sign-in off.
6. Optional: set up Supabase (see `supabase/README.md`), then deploy to Vercel.

**Time.** About 10 minutes for a local run, plus about 15 for Supabase and 10 for Vercel.

**When something fails.** Check the terminal running `npm run dev`; server log lines start with an event name such as `classify.model_failed` or `storage.failed`. API failures carry a `code` (see the [troubleshooting table](#troubleshooting) below and `docs/api.md`).

Everything below the next heading is written for a coding assistant. You can hand it this file as is.

---

## Instructions for an LLM assistant

You have shell access in the project root. Follow the steps in order. Each step has a command and a check. Do not move on until the check passes.

### Ground rules

1. Never print, log, commit or echo the values of `LLM_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `WEBHOOK_SECRET`, `ADMIN_TOKEN` or `BASIC_AUTH_PASSWORD`. Refer to them by name. Do not `cat .env`. When a command needs a value, load it from `.env` into the shell (step 4) and pass it as a variable.
2. Never give a server secret a `NEXT_PUBLIC_` prefix. That would send it to the browser.
3. If a secret is missing, ask the person for it. Never invent or guess one.
4. Do not run destructive SQL or `supabase/scripts/drop_hdon.sql` unless the person asks for it explicitly.
5. Read `AGENTS.md` first. This Next.js version (16.5) differs from older ones: the request gate is `proxy.ts` (not `middleware.ts`), and the documentation for this version is in `node_modules/next/dist/docs/`. Read it there rather than relying on memory.
6. Do not edit application code to make a check pass unless the person asks. Report the failure with its `code` instead.

### 1. Check Node.js

```bash
node -v
npm -v
```

Check: `node -v` prints `v22` or higher. If it is lower, stop and ask the person to install Node.js 22 (for example `nvm install 22 && nvm use 22`).

### 2. Install dependencies

```bash
npm install
```

Check: the command exits with code 0 and `node_modules/next/package.json` exists. Peer-dependency warnings are fine; errors are not.

### 3. Create `.env`

```bash
test -f .env || cp .env.example .env
```

Check: `.env` exists and `.env` is listed in `.gitignore` (`grep -n "^\.env" .gitignore`). Then ask the person for `LLM_KEY` and write it into `.env` without echoing it. Set the other variables only if the person wants those features.

| Variable | Required | What it does | Where to get it | When empty |
|---|---|---|---|---|
| `LLM_KEY` | Yes | TypeSafe API key the server uses to call Jev | TypeSafe developer console | Every check fails with 500 `missing_key` |
| `BASIC_AUTH_USER` | No | Sign-in user name | Chosen by the person; `.env.example` sets `hotdog` | Defaults to `hotdog` |
| `BASIC_AUTH_PASSWORD` | No | Sign-in password for every page and API route | Chosen by the person; see `README.md` | Sign-in is off: no 401s |
| `SUPABASE_URL` | No | Supabase project URL | Supabase dashboard, Project Settings, Data API | Shared storage off (see step 8) |
| `SUPABASE_SERVICE_ROLE_KEY` | No | Server-only Supabase key; bypasses row level security | Supabase dashboard, Project Settings, API Keys | Shared storage off |
| `ADMIN_TOKEN` | No | Required in `X-Admin-Token` to change shared branding | Chosen by the person | Anyone who can sign in may change shared branding |
| `DAILY_CHECK_LIMIT_PER_CLIENT` | No | Cap on new model calls per client per UTC day | Chosen by the person | Unset: 500. Set to `0` or left empty (`NAME=`): no per-client cap |
| `DAILY_CHECK_LIMIT_TOTAL` | No | Cap on new model calls across all clients per UTC day | Chosen by the person | Unset: 5000. Set to `0` or left empty (`NAME=`): no total cap |
| `BACKUP_LLM_KEY` | No | OpenAI key for the backup classifier, used only when Jev fails on its side. Photos are then also sent to OpenAI | OpenAI platform, API keys | No backup: Jev only, exactly as before |
| `BACKUP_LLM_MODEL` | No | OpenAI model for the backup | Chosen by the person | `gpt-6-luna` |
| `WEBHOOK_URL` | No | Receives `check.completed` and `feedback.submitted` events | The person's endpoint; `https`, or `http` on localhost | No webhooks, nothing logged |
| `WEBHOOK_SECRET` | No | Signs webhook requests with HMAC-SHA256 | Chosen by the person | Webhooks are sent unsigned |
| `DAILY_CHECK_LIMIT_PER_CLIENT` | No | New model calls allowed per IP address per day (resets at 00:00 UTC); `0` turns the cap off | Chosen by the person | 500 |
| `DAILY_CHECK_LIMIT_TOTAL` | No | New model calls allowed per day across all clients; `0` turns the cap off | Chosen by the person | 5000 |

### 4. Start the development server

```bash
npm run dev
```

Run it in the background or a second terminal. Check: the output shows `http://localhost:3000` and `Ready`. A warning about the workspace root and a `package-lock.json` in a parent folder is harmless (see [troubleshooting](#troubleshooting)).

In the shell you use for the checks, load `.env` without printing it:

```bash
set -a; . ./.env; set +a
```

### 5. Check the sign-in gate

```bash
curl -s -o /dev/null -w "%{http_code}\n" http://localhost:3000/
curl -s -o /dev/null -w "%{http_code}\n" -u "$BASIC_AUTH_USER:$BASIC_AUTH_PASSWORD" http://localhost:3000/
```

Check: with `BASIC_AUTH_PASSWORD` set, the first prints `401` and the second `200`. With it empty, both print `200`. Use `-u "$BASIC_AUTH_USER:$BASIC_AUTH_PASSWORD"` on every request below when sign-in is on.

### 6. Check a photo

The browser resizes photos itself; curl does not. The API accepts JPEG or PNG, at most 4 MiB, each side 280 to 1568 px. Make a test image from any JPEG photo:

```bash
# macOS
sips -Z 1024 input.jpg --out /tmp/hdon-test.jpg
# or ImageMagick
magick input.jpg -resize 1024x1024 /tmp/hdon-test.jpg
```

If no photo is available, ask the person for one. Then:

```bash
curl -s -i -u "$BASIC_AUTH_USER:$BASIC_AUTH_PASSWORD" \
  -F "photo=@/tmp/hdon-test.jpg;type=image/jpeg" \
  http://localhost:3000/api/classify
```

Check: status `200`, header `cache-control: no-store`, header `x-result-source: model`, and a body of this shape:

```json
{ "ok": true, "probability": 0.98, "verdict": "hot-dog", "checkId": "6f1c2d3e-…-…" }
```

`verdict` is `hot-dog`, `not-hot-dog` or `unsure`. Run the same command again. Check: status `200`, the same `checkId`, and `x-result-source: cache`.

A failure body looks like `{ "ok": false, "code": "...", "message": "..." }`. Look the `code` up in the [troubleshooting table](#troubleshooting).

### Try it with sample data

Open http://localhost:3000/?mockData=true and sign in. Home, Gallery and Reports show generated sample data (180 checks over six months, the same every time) instead of this browser's history. The setting is remembered for the tab; open http://localhost:3000/?mockData=false, or close the tab, to turn it off. Sample data is never saved to the history or sent to the server.

### 7. Type check, lint and build

Stop the dev server first: `next build` and `next dev` share the `.next` folder.

```bash
npx tsc --noEmit
npm run lint
npm run build
```

Check: each exits with code 0. `npm run build` ends with a route list that includes `/api/classify`, `/api/feedback`, `/api/analytics`, `/api/branding` and `/api/branding/logo`. Restart `npm run dev` afterwards.

### 8. Optional: Supabase

Without Supabase the app still works fully:
- History stays in each browser, and branding is per browser. The dashboard (Home, Gallery, Reports) always reads this browser's history, with or without Supabase.
- `GET /api/analytics` returns `{ "ok": true, "source": "none" }`.
- Changing shared branding returns 503 `storage_unavailable`.
- Rate limits and the answer cache live in each server instance's memory.

To turn it on:

1. Apply `supabase/migrations/0001_hot_dog_or_not.sql`. It is safe to run more than once. Use one of:
   - The Supabase dashboard SQL editor: paste the file and run it.
   - The Supabase CLI: `supabase link --project-ref <ref>` once, then `supabase db push`.
   - A Supabase MCP server's migration tool, if you have one, applying this file unchanged.
2. Run `supabase/scripts/smoke_test.sql` the same way. Check: it finishes without errors. It rolls itself back and leaves no rows.
3. Ask the person for `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`, write them into `.env` without echoing them, restart `npm run dev`, and reload `.env` in your shell.
4. Verify:

   ```bash
   curl -s -u "$BASIC_AUTH_USER:$BASIC_AUTH_PASSWORD" "http://localhost:3000/api/analytics?days=7"
   curl -s -u "$BASIC_AUTH_USER:$BASIC_AUTH_PASSWORD" http://localhost:3000/api/branding
   ```

   Check: analytics returns `"ok":true,"source":"supabase"` with an `analytics` object containing `total_checks`, `verdicts` and `daily`. Branding returns `"ok":true,"source":"supabase"` with a `branding` object (fields may be `null`) and `requiresAdminToken`. A 503 with `storage_unavailable` means the URL or key is wrong, or the migration was not applied.
5. Run step 6 again with a new photo, then call analytics again. Check: `total_checks` went up by one. Rows can take a moment, because they are written after the response.

### 9. Optional: webhooks

1. For a local test, start a tiny listener in another terminal:

   ```bash
   node -e 'require("http").createServer((req, res) => { let body = ""; req.on("data", (chunk) => (body += chunk)); req.on("end", () => { console.log(req.headers["x-webhook-event"], body); res.end("ok"); }); }).listen(4000)'
   ```

2. In `.env`, set `WEBHOOK_URL=http://localhost:4000/hook`. Use `https` for anything other than localhost; any other `http` URL turns webhooks off and logs `webhook.misconfigured` once. Optionally ask the person for a `WEBHOOK_SECRET`.
3. Restart `npm run dev` and check a photo the listener has not seen (step 6).

Check: the listener prints `check.completed` and a JSON envelope `{ "id": "evt_…", "type": "check.completed", "occurredAt": "…", "data": { "checkId": "…", ... } }`. The dev server logs `webhook.delivered`. A repeat of the same photo sends nothing. For the payloads, headers, retries and the signature verification code, see `docs/api.md`, section Webhooks.

### 9b. Optional: backup classifier

1. Ask the person for an OpenAI API key and whether they accept that photos may also be sent to OpenAI when Jev fails. Write `BACKUP_LLM_KEY` into `.env` without echoing it. Leave `BACKUP_LLM_MODEL` empty for the default.
2. Restart `npm run dev` and reload `.env` in your shell.
3. Check a new photo as in step 6. Check: still `x-result-provider: jev`; the backup is only used when Jev fails.
4. To see the fallback once, stop the server and temporarily run it with a wrong TypeSafe key, without editing `.env`: `LLM_KEY=invalid npm run dev`. Check a new photo. Check: status `200`, `"provider":"openai"`, header `x-result-provider: openai`, and a `classify.fallback` log line with `jevFailure: 'auth'` and `backup: 'ok'`. Then restart normally.
5. A 502 `upstream_unavailable` in that test with `backup: 'auth'` in the log means OpenAI refused `BACKUP_LLM_KEY`.

### 10. Deploy to Vercel

1. Link and deploy: `vercel` (first time, accept the detected Next.js settings), or import the repository in the Vercel dashboard. No build settings need changing.
2. Add each environment variable the person uses, for Production and Preview, without echoing values:

   ```bash
   printf '%s' "$LLM_KEY" | vercel env add LLM_KEY production
   printf '%s' "$LLM_KEY" | vercel env add LLM_KEY preview
   ```

   Repeat for `BASIC_AUTH_USER`, `BASIC_AUTH_PASSWORD`, and any of `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `ADMIN_TOKEN`, `WEBHOOK_URL`, `WEBHOOK_SECRET`, `DAILY_CHECK_LIMIT_PER_CLIENT`, `DAILY_CHECK_LIMIT_TOTAL`, `BACKUP_LLM_KEY` and `BACKUP_LLM_MODEL` that are set. Never add a `NEXT_PUBLIC_` variant.
3. Deploy to production: `vercel --prod`. Note the deployment URL.
4. Check, with `URL` set to the deployment URL:

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$URL/"
   curl -s -o /dev/null -w "%{http_code}\n" -u "$BASIC_AUTH_USER:$BASIC_AUTH_PASSWORD" "$URL/"
   curl -s -i -u "$BASIC_AUTH_USER:$BASIC_AUTH_PASSWORD" -F "photo=@/tmp/hdon-test.jpg;type=image/jpeg" "$URL/api/classify"
   ```

   Expected: `401`, then `200`, then a `200` classify response as in step 6.

Limits to know on Vercel:
- Request bodies are capped at 4.5 MB; the app accepts photos up to 4 MiB.
- `/api/classify` runs for at most 30 seconds and answers 504 `upstream_timeout` at 25 seconds.
- Without Supabase, rate limits and the answer cache are per serverless instance and reset on cold starts: best effort, not a guarantee.

### Troubleshooting

| Symptom | Likely cause | Fix |
|---|---|---|
| 401 on every page and API call | Sign-in is on (`BASIC_AUTH_PASSWORD` set) | Sign in with the user name and password from `README.md`, or use `curl -u "$BASIC_AUTH_USER:$BASIC_AUTH_PASSWORD"` |
| 500 `missing_key` | `LLM_KEY` empty, or the server started before it was set | Set `LLM_KEY` in `.env` (or in Vercel) and restart the server or redeploy |
| 502 `rejected_key` | TypeSafe refused the key (upstream 401 or 403), and no backup is configured | Ask the person for a valid key from the TypeSafe developer console |
| 502 `upstream_unavailable` with a `classify.fallback` log line showing `backup: 'auth'` | OpenAI refused `BACKUP_LLM_KEY` while Jev was failing | Ask the person for a valid OpenAI key, or empty `BACKUP_LLM_KEY` to turn the backup off |
| Answers suddenly show `"provider":"openai"` | Jev is failing (see `jevFailure` in the `classify.fallback` log) and the backup is answering, possibly with the breaker open for 60 s | Fix the Jev side (key, TypeSafe status); answers return to Jev on their own |
| Every photo gives 422 `unreadable_image`, and the log shows `classify.model_failed` with `BadRequestError` and `upstreamStatus: 400` | The image support header `TypeSafe-Danger-Zone-Images: true` is not reaching TypeSafe, or the account lacks image access | Check that `IMAGE_SUPPORT_HEADER` and `IMAGE_SUPPORT_HEADER_VALUE` in `lib/constants.ts` are unchanged; ask the person to check image access on the TypeSafe account |
| 422 `bad_dimensions` when calling the API by hand | A side is under 280 or over 1568 px | Resize as in step 6. The body has `minSidePx` and `maxSidePx` |
| 415 `not_an_image` or `wrong_type` by hand | The file is not JPEG or PNG, or curl sent another content type | Use a real JPEG or PNG and add `;type=image/jpeg` (or `image/png`) to `-F` |
| 413 `too_large` | Photo over 4 MiB | Resize or recompress |
| 429 `rate_limited` | More than 20 checks per minute from one address (feedback 20, branding writes 10) | Wait `retryAfterSeconds`. Without Supabase, restarting the dev server also resets the counts |
| 429 or 503 `busy` | This instance's model call ceiling, or TypeSafe is rate limiting or overloaded | Wait `retryAfterSeconds` |
| 429 `daily_limit` | The daily cap on new model calls is reached, for this client or in total | Wait until 00:00 UTC (`retryAfterSeconds`), or raise `DAILY_CHECK_LIMIT_PER_CLIENT` / `DAILY_CHECK_LIMIT_TOTAL` and restart |
| 429 "Too many sign-in attempts" on every page | 10 wrong passwords from this address in 10 minutes | Wait for `Retry-After` (up to 10 minutes), then sign in with the right password. Restarting the dev server also clears it |
| 504 `upstream_timeout` | TypeSafe answered too slowly | Try again; if it persists, check TypeSafe status |
| 503 `storage_unavailable` | Branding write with Supabase not configured, or Supabase unreachable or the migration missing | Set both Supabase variables, apply the migration, restart. The log shows `storage.failed` with the operation and error code |
| `npx tsc --noEmit` or `npm run build` fails on a missing property in `lib/i18n/messages/de.ts` or `it.ts` | A message key was added to `en.ts` without German or Italian text (both are typed `Record<MessageKey, string>`) | Add the key named in the error to `de.ts` and `it.ts` |
| `npm install` or `npm run dev` fails with syntax or engine errors | Node.js older than 22 | Install Node.js 22 or newer, delete `node_modules`, run `npm install` again |
| `EADDRINUSE` or "Port 3000 is in use" | Another process holds port 3000 | Stop it, or run `npm run dev -- -p 3001` and use that port in the checks |
| Warning that Next.js inferred the workspace root because of a `package-lock.json` in a parent folder | A lockfile exists in a parent directory | Harmless. To silence it, set `turbopack: { root: __dirname }` in `next.config.ts` |
| Classify works but no rows appear in Supabase | Rows are written after the response, or Supabase is failing | Wait a moment and query again; check the log for `storage.failed` |

### Definition of done

- [ ] `node -v` is 22 or newer.
- [ ] `npm install` succeeded.
- [ ] `.env` exists, is git-ignored, has `LLM_KEY` set, and no secret value was printed, logged or committed.
- [ ] `npm run dev` serves http://localhost:3000.
- [ ] Without credentials a request returns 401 (when `BASIC_AUTH_PASSWORD` is set), and with them 200.
- [ ] `POST /api/classify` with a 280 to 1568 px JPEG returns 200 with `ok`, `probability`, `verdict` and `checkId`.
- [ ] Repeating that request returns the same `checkId` and `x-result-source: cache`.
- [ ] `npx tsc --noEmit`, `npm run lint` and `npm run build` exit with code 0.
- [ ] If Supabase is used: migration and smoke test ran without errors, and `GET /api/analytics` and `GET /api/branding` return `"source":"supabase"`.
- [ ] If webhooks are used: a delivery arrived for a new photo, and none for a repeat.
- [ ] If the backup is used: the person agreed that photos may go to OpenAI, and the fallback test in step 9b answered with `"provider":"openai"`.
- [ ] If deployed: the deployment returns 401 without credentials, 200 with them, and one classify call returns 200.
- [ ] The person has been told which optional features are on and which are off.
