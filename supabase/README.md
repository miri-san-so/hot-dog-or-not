# Supabase schema for Hot Dog or Not

Everything is prefixed `hdon_` so it can share a Supabase project with other apps.
Only the Next.js server talks to the database, using the **service role key**.
Every table has Row Level Security on and **no policies**, table privileges are revoked
from `anon`/`authenticated`, and the functions can only be executed by `service_role`.
The publishable (anon) key can do nothing here. No image bytes are ever stored.

## Files

| File | What it is |
| --- | --- |
| `migrations/0001_hot_dog_or_not.sql` | The schema. Idempotent: safe to run more than once. |
| `scripts/smoke_test.sql` | Checks RLS, rate limiting, inserts and analytics inside a transaction that is rolled back (leaves no rows). |
| `scripts/drop_hdon.sql` | Removes every `hdon_` object. Also shows how to wipe only the data. |

## Objects

| Object | Purpose |
| --- | --- |
| `hdon_checks` | One row per classification: `id` (the app's checkId), `image_sha256` (lowercase hex), `verdict` (`hot-dog` / `not-hot-dog` / `unsure`), `probability` (0..1), `duration_ms`, `model`, `client_id` (anonymous per-browser id), `locale`, `created_at`. |
| `hdon_feedback` | One feedback per check (`check_id` is the primary key, cascades on check delete): `rating` (`up` / `down`), `expected` (`hot-dog` / `not-hot-dog` / `other`), `comment` (max 500 chars), `created_at`, `updated_at`. Re-submitting is an upsert: `insert ... on conflict (check_id) do update`. |
| `hdon_rate_limits` + `hdon_take_rate_limit(bucket, limit, window_seconds)` | Atomic fixed-window rate limiter. Returns `allowed`, `remaining`, `retry_after_seconds`. Safe under concurrency (one `insert ... on conflict do update ... returning`). Expired rows are cleaned up automatically. Window must be 1..86400 seconds. |
| `hdon_branding` | One shared row (`id = 'default'`, seeded by the migration): `product_name` (max 60), `accent_color` (`#RRGGBB`), `logo_path` (path inside the bucket), `updated_at`. |
| Storage bucket `hdon-branding` | Logos. Public read, 512 KB limit, PNG / JPEG / WebP / SVG. No upload policies: the server uploads with the service role key. |
| `hdon_analytics(days default 30)` | Returns a JSON object for the last `days` UTC days (clamped 1..366): totals, verdict counts, average probability, median and p95 duration, feedback up/down, agreement rate, `expected` counts among thumbs-down, and a zero-filled daily series. |
| `hdon_webhook_deliveries` | Log of outgoing webhook attempts (`event_id`, `event_type`, `status_code`, `ok`, `attempt`, `error`, `created_at`). |

## Apply the migration

Pick one:

- **SQL editor:** Supabase Dashboard > SQL Editor > paste the contents of
  `migrations/0001_hot_dog_or_not.sql` > Run. Then paste and run `scripts/smoke_test.sql`.
  It should finish without errors and print notices ending in a JSON analytics object.
- **Supabase CLI:** from the repo root, `supabase link --project-ref <your-ref>` once, then
  `supabase db push`.

## Environment variables the app needs

| Variable | Where to find it | Notes |
| --- | --- | --- |
| `SUPABASE_URL` | Project Settings > Data API (Project URL), e.g. `https://<ref>.supabase.co` | Not secret. |
| `SUPABASE_SERVICE_ROLE_KEY` | Project Settings > API Keys > `service_role` (legacy) or a secret key | **Server-only.** Never prefix it with `NEXT_PUBLIC_`, never send it to the browser, never commit it. It bypasses RLS. |

## Wipe the data

- **Data only (keep the schema):** run the `truncate` / `update` statements at the top of
  `scripts/drop_hdon.sql`.
- **Remove everything:** first empty and delete the `hdon-branding` bucket in
  Dashboard > Storage (Supabase does not allow deleting storage objects with raw SQL),
  then run `scripts/drop_hdon.sql`. Nothing outside `hdon_` is touched.
