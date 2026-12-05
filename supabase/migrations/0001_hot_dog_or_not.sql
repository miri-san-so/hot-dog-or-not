-- =============================================================================
-- Hot Dog or Not: database schema
-- =============================================================================
-- Every object is prefixed `hdon_` so this can live in a shared Supabase project.
-- The migration is idempotent: running it twice is harmless.
--
-- Access model: only the Next.js server touches these objects, using the
-- service role key (which bypasses RLS). RLS is enabled on every table with NO
-- policies, table privileges are revoked from anon/authenticated, and function
-- execute is granted to service_role only. The publishable/anon key gets nothing.
--
-- No image bytes are ever stored; checks keep only the SHA-256 of the image.
-- =============================================================================


-- -----------------------------------------------------------------------------
-- 1. hdon_checks: one row per distinct check (classification)
-- -----------------------------------------------------------------------------
create table if not exists public.hdon_checks (
  id            uuid primary key,
  image_sha256  text not null
                constraint hdon_checks_image_sha256_hex check (image_sha256 ~ '^[0-9a-f]{64}$'),
  verdict       text not null
                constraint hdon_checks_verdict_valid check (verdict in ('hot-dog', 'not-hot-dog', 'unsure')),
  probability   double precision not null
                constraint hdon_checks_probability_range check (probability >= 0 and probability <= 1),
  duration_ms   integer
                constraint hdon_checks_duration_nonneg check (duration_ms is null or duration_ms >= 0),
  model         text
                constraint hdon_checks_model_len check (model is null or char_length(model) <= 200),
  client_id     text
                constraint hdon_checks_client_id_len check (client_id is null or char_length(client_id) <= 128),
  locale        text
                constraint hdon_checks_locale_len check (locale is null or char_length(locale) <= 35),
  created_at    timestamptz not null default now()
);

create index if not exists hdon_checks_image_sha256_idx on public.hdon_checks (image_sha256);
create index if not exists hdon_checks_created_at_idx on public.hdon_checks (created_at desc);

alter table public.hdon_checks enable row level security;
revoke all on table public.hdon_checks from anon, authenticated;
grant select, insert, update, delete on table public.hdon_checks to service_role;

comment on table public.hdon_checks is
  'Hot Dog or Not: one row per classification. id is the app-generated checkId. No image bytes are stored, only the SHA-256.';
comment on column public.hdon_checks.id is 'App-generated checkId (uuid).';
comment on column public.hdon_checks.image_sha256 is 'Lowercase hex SHA-256 of the uploaded image bytes (64 chars).';
comment on column public.hdon_checks.verdict is 'Model verdict: hot-dog, not-hot-dog or unsure.';
comment on column public.hdon_checks.probability is 'Model probability that the image is a hot dog, 0..1.';
comment on column public.hdon_checks.duration_ms is 'Server-side classification time in milliseconds.';
comment on column public.hdon_checks.model is 'Identifier of the model that produced the verdict.';
comment on column public.hdon_checks.client_id is 'Anonymous per-browser id (not linked to any account). Nullable.';
comment on column public.hdon_checks.locale is 'Client locale, e.g. en-US (BCP 47, max 35 chars).';
comment on column public.hdon_checks.created_at is 'When the check was recorded.';


-- -----------------------------------------------------------------------------
-- Shared trigger function: keep updated_at current on UPDATE
-- -----------------------------------------------------------------------------
create or replace function public.hdon_touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

comment on function public.hdon_touch_updated_at() is
  'Hot Dog or Not: BEFORE UPDATE trigger that sets updated_at = now().';

revoke execute on function public.hdon_touch_updated_at() from public, anon, authenticated;
grant execute on function public.hdon_touch_updated_at() to service_role;


-- -----------------------------------------------------------------------------
-- 2. hdon_feedback: at most one feedback per check (repeat = upsert)
-- -----------------------------------------------------------------------------
create table if not exists public.hdon_feedback (
  check_id    uuid primary key references public.hdon_checks (id) on delete cascade,
  rating      text not null
              constraint hdon_feedback_rating_valid check (rating in ('up', 'down')),
  expected    text
              constraint hdon_feedback_expected_valid check (expected is null or expected in ('hot-dog', 'not-hot-dog', 'other')),
  comment     text
              constraint hdon_feedback_comment_len check (comment is null or char_length(comment) <= 500),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

drop trigger if exists hdon_feedback_touch_updated_at on public.hdon_feedback;
create trigger hdon_feedback_touch_updated_at
  before update on public.hdon_feedback
  for each row execute function public.hdon_touch_updated_at();

alter table public.hdon_feedback enable row level security;
revoke all on table public.hdon_feedback from anon, authenticated;
grant select, insert, update, delete on table public.hdon_feedback to service_role;

comment on table public.hdon_feedback is
  'Hot Dog or Not: user feedback on a check. One row per check; submit again with INSERT ... ON CONFLICT (check_id) DO UPDATE.';
comment on column public.hdon_feedback.check_id is 'The check this feedback is about. Deleting the check deletes the feedback.';
comment on column public.hdon_feedback.rating is 'up = the verdict was right, down = it was wrong.';
comment on column public.hdon_feedback.expected is 'What the user says the image actually was (usually with a thumbs-down). Nullable.';
comment on column public.hdon_feedback.comment is 'Optional free-text comment, max 500 characters.';
comment on column public.hdon_feedback.created_at is 'When feedback was first given.';
comment on column public.hdon_feedback.updated_at is 'When feedback was last changed (maintained by trigger).';


-- -----------------------------------------------------------------------------
-- 3. Rate limiting: atomic fixed-window counter
-- -----------------------------------------------------------------------------
create table if not exists public.hdon_rate_limits (
  bucket        text not null,
  window_start  timestamptz not null,
  count         integer not null default 0,
  primary key (bucket, window_start)
);

-- Supports the occasional global sweep of expired windows.
create index if not exists hdon_rate_limits_window_start_idx on public.hdon_rate_limits (window_start);

alter table public.hdon_rate_limits enable row level security;
revoke all on table public.hdon_rate_limits from anon, authenticated;
grant select, insert, update, delete on table public.hdon_rate_limits to service_role;

comment on table public.hdon_rate_limits is
  'Hot Dog or Not: fixed-window rate-limit counters. Written only by hdon_take_rate_limit(); rows are swept automatically.';
comment on column public.hdon_rate_limits.bucket is 'Opaque bucket key, e.g. classify:ip:203.0.113.7.';
comment on column public.hdon_rate_limits.window_start is 'Start of the fixed window (aligned to the Unix epoch).';
comment on column public.hdon_rate_limits.count is 'Number of attempts in this window (capped at limit + 1).';

create or replace function public.hdon_take_rate_limit(
  p_bucket          text,
  p_limit           integer,
  p_window_seconds  integer
)
returns table (allowed boolean, remaining integer, retry_after_seconds integer)
language plpgsql
volatile
set search_path = ''
as $$
declare
  v_now           timestamptz := clock_timestamp();
  v_window_start  timestamptz;
  v_window_end    timestamptz;
  v_count         integer;
begin
  if p_bucket is null or char_length(p_bucket) = 0 or char_length(p_bucket) > 256 then
    raise exception 'hdon_take_rate_limit: p_bucket must be 1..256 characters'
      using errcode = '22023';
  end if;
  if p_limit is null or p_limit < 0 then
    raise exception 'hdon_take_rate_limit: p_limit must be >= 0'
      using errcode = '22023';
  end if;
  if p_window_seconds is null or p_window_seconds < 1 or p_window_seconds > 86400 then
    raise exception 'hdon_take_rate_limit: p_window_seconds must be 1..86400'
      using errcode = '22023';
  end if;

  v_window_start := to_timestamp(
    floor(extract(epoch from v_now) / p_window_seconds) * p_window_seconds
  );
  v_window_end := v_window_start + make_interval(secs => p_window_seconds);

  -- Single atomic statement: the row lock taken by ON CONFLICT DO UPDATE
  -- serialises concurrent callers, so every caller sees a distinct count and
  -- two callers can never both get the last slot. The counter is capped at
  -- limit + 1 so sustained abuse cannot overflow it.
  insert into public.hdon_rate_limits as rl (bucket, window_start, count)
  values (p_bucket, v_window_start, 1)
  on conflict (bucket, window_start) do update
    set count = least(rl.count + 1, p_limit + 1)
  returning rl.count into v_count;

  -- Cheap housekeeping: drop this bucket's expired windows (PK index range scan).
  delete from public.hdon_rate_limits
  where bucket = p_bucket
    and window_start < v_window_start - make_interval(secs => p_window_seconds * 2);

  -- Occasionally (about 1 call in 100) sweep a bounded batch of rows from any
  -- bucket that are older than 2 days. Windows are capped at 1 day, so no live
  -- window is ever removed.
  if random() < 0.01 then
    delete from public.hdon_rate_limits
    where ctid in (
      select stale.ctid
      from public.hdon_rate_limits as stale
      where stale.window_start < v_now - interval '2 days'
      limit 1000
    );
  end if;

  allowed := v_count <= p_limit;
  remaining := greatest(p_limit - v_count, 0);
  if allowed then
    retry_after_seconds := 0;
  else
    retry_after_seconds := greatest(
      ceil(extract(epoch from (v_window_end - v_now)))::integer,
      1
    );
  end if;
  return next;
end;
$$;

comment on function public.hdon_take_rate_limit(text, integer, integer) is
  'Hot Dog or Not: atomically take one slot from a fixed-window rate limit. Returns allowed, remaining slots after this call, and retry_after_seconds (0 when allowed, >= 1 when refused). p_limit >= 0, p_window_seconds 1..86400.';

revoke execute on function public.hdon_take_rate_limit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.hdon_take_rate_limit(text, integer, integer) to service_role;


-- -----------------------------------------------------------------------------
-- 4. hdon_branding: a single shared row of white-label settings
-- -----------------------------------------------------------------------------
create table if not exists public.hdon_branding (
  id            text primary key default 'default'
                constraint hdon_branding_singleton check (id = 'default'),
  product_name  text
                constraint hdon_branding_product_name_len check (product_name is null or char_length(product_name) <= 60),
  accent_color  text
                constraint hdon_branding_accent_color_hex check (accent_color is null or accent_color ~ '^#[0-9a-fA-F]{6}$'),
  logo_path     text
                constraint hdon_branding_logo_path_len check (logo_path is null or char_length(logo_path) <= 512),
  updated_at    timestamptz not null default now()
);

drop trigger if exists hdon_branding_touch_updated_at on public.hdon_branding;
create trigger hdon_branding_touch_updated_at
  before update on public.hdon_branding
  for each row execute function public.hdon_touch_updated_at();

alter table public.hdon_branding enable row level security;
revoke all on table public.hdon_branding from anon, authenticated;
grant select, insert, update, delete on table public.hdon_branding to service_role;

-- Seed the single row so the app can always UPDATE (or upsert) it.
insert into public.hdon_branding (id) values ('default') on conflict (id) do nothing;

comment on table public.hdon_branding is
  'Hot Dog or Not: white-label settings. Exactly one row, id = ''default''. NULL fields mean "use the app default".';
comment on column public.hdon_branding.id is 'Always ''default'' (enforced by check constraint).';
comment on column public.hdon_branding.product_name is 'Display name of the product, max 60 characters.';
comment on column public.hdon_branding.accent_color is 'Accent colour as #RRGGBB.';
comment on column public.hdon_branding.logo_path is 'Object path of the logo inside the hdon-branding storage bucket.';
comment on column public.hdon_branding.updated_at is 'When branding was last changed (maintained by trigger).';


-- -----------------------------------------------------------------------------
-- 5. Storage bucket for logos: public read, uploads only via the server
-- -----------------------------------------------------------------------------
-- No storage.objects policies are created: anon/authenticated cannot upload,
-- update or delete. The app server uploads with the service role key. Public
-- read works through the bucket's `public` flag (public object URLs).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'hdon-branding',
  'hdon-branding',
  true,
  524288,
  array['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml']
)
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;


-- -----------------------------------------------------------------------------
-- 6. hdon_analytics: dashboard numbers computed in SQL
-- -----------------------------------------------------------------------------
create or replace function public.hdon_analytics(p_days integer default 30)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  v_days       integer := least(greatest(coalesce(p_days, 30), 1), 366);
  v_to_date    date := (now() at time zone 'UTC')::date;
  v_from_date  date;
  v_since      timestamptz;
  v_result     jsonb;
begin
  v_from_date := v_to_date - (v_days - 1);
  v_since := v_from_date::timestamp at time zone 'UTC';

  with window_checks as (
    select chk.id, chk.verdict, chk.probability, chk.duration_ms, chk.created_at
    from public.hdon_checks as chk
    where chk.created_at >= v_since
  ),
  check_stats as (
    select
      count(*)::integer                                           as total,
      count(*) filter (where wc.verdict = 'hot-dog')::integer     as hot_dog,
      count(*) filter (where wc.verdict = 'not-hot-dog')::integer as not_hot_dog,
      count(*) filter (where wc.verdict = 'unsure')::integer      as unsure,
      avg(wc.probability)                                         as avg_probability,
      percentile_cont(0.5)  within group (order by wc.duration_ms) as median_ms,
      percentile_cont(0.95) within group (order by wc.duration_ms) as p95_ms
    from window_checks as wc
  ),
  feedback_stats as (
    select
      count(*)::integer                                                                   as total,
      count(*) filter (where fb.rating = 'up')::integer                                   as up,
      count(*) filter (where fb.rating = 'down')::integer                                 as down,
      count(*) filter (where fb.rating = 'down' and fb.expected = 'hot-dog')::integer     as exp_hot_dog,
      count(*) filter (where fb.rating = 'down' and fb.expected = 'not-hot-dog')::integer as exp_not_hot_dog,
      count(*) filter (where fb.rating = 'down' and fb.expected = 'other')::integer       as exp_other,
      count(*) filter (where fb.rating = 'down' and fb.expected is null)::integer         as exp_unspecified
    from public.hdon_feedback as fb
    join window_checks as wc on wc.id = fb.check_id
  ),
  daily as (
    select
      series.day::date                                            as day,
      count(wc.id)::integer                                       as checks,
      count(wc.id) filter (where wc.verdict = 'hot-dog')::integer     as hot_dog,
      count(wc.id) filter (where wc.verdict = 'not-hot-dog')::integer as not_hot_dog,
      count(wc.id) filter (where wc.verdict = 'unsure')::integer      as unsure
    from generate_series(v_from_date::timestamp, v_to_date::timestamp, interval '1 day') as series(day)
    left join window_checks as wc
      on (wc.created_at at time zone 'UTC')::date = series.day::date
    group by series.day
  )
  select jsonb_build_object(
    'days', v_days,
    'from', v_from_date,
    'to', v_to_date,
    'total_checks', cs.total,
    'verdicts', jsonb_build_object(
      'hot-dog', cs.hot_dog,
      'not-hot-dog', cs.not_hot_dog,
      'unsure', cs.unsure
    ),
    'avg_probability', cs.avg_probability,
    'duration_ms', jsonb_build_object(
      'median', cs.median_ms,
      'p95', cs.p95_ms
    ),
    'feedback', jsonb_build_object(
      'total', fs.total,
      'up', fs.up,
      'down', fs.down,
      'agreement_rate', case when fs.total > 0 then fs.up::double precision / fs.total end,
      'expected_among_down', jsonb_build_object(
        'hot-dog', fs.exp_hot_dog,
        'not-hot-dog', fs.exp_not_hot_dog,
        'other', fs.exp_other,
        'unspecified', fs.exp_unspecified
      )
    ),
    'daily', (
      select coalesce(
        jsonb_agg(
          jsonb_build_object(
            'date', dd.day,
            'checks', dd.checks,
            'hot_dog', dd.hot_dog,
            'not_hot_dog', dd.not_hot_dog,
            'unsure', dd.unsure
          )
          order by dd.day
        ),
        '[]'::jsonb
      )
      from daily as dd
    )
  )
  into v_result
  from check_stats as cs
  cross join feedback_stats as fs;

  return v_result;
end;
$$;

comment on function public.hdon_analytics(integer) is
  'Hot Dog or Not: analytics for the last p_days UTC days (clamped to 1..366, today included). All figures cover checks created in that window; feedback is counted for those checks. Returns jsonb.';

revoke execute on function public.hdon_analytics(integer) from public, anon, authenticated;
grant execute on function public.hdon_analytics(integer) to service_role;


-- -----------------------------------------------------------------------------
-- 7. hdon_webhook_deliveries: outgoing webhook delivery log
-- -----------------------------------------------------------------------------
create table if not exists public.hdon_webhook_deliveries (
  id           uuid primary key default gen_random_uuid(),
  event_id     text not null,
  event_type   text not null,
  status_code  integer,
  ok           boolean not null,
  attempt      integer not null default 1
               constraint hdon_webhook_deliveries_attempt_pos check (attempt >= 1),
  error        text,
  created_at   timestamptz not null default now()
);

create index if not exists hdon_webhook_deliveries_created_at_idx
  on public.hdon_webhook_deliveries (created_at desc);

alter table public.hdon_webhook_deliveries enable row level security;
revoke all on table public.hdon_webhook_deliveries from anon, authenticated;
grant select, insert, update, delete on table public.hdon_webhook_deliveries to service_role;

comment on table public.hdon_webhook_deliveries is
  'Hot Dog or Not: log of outgoing webhook delivery attempts (one row per attempt).';
comment on column public.hdon_webhook_deliveries.event_id is 'Id of the event being delivered (stable across retries).';
comment on column public.hdon_webhook_deliveries.event_type is 'Event type, e.g. check.created.';
comment on column public.hdon_webhook_deliveries.status_code is 'HTTP status returned by the receiver; NULL on network error or timeout.';
comment on column public.hdon_webhook_deliveries.ok is 'True when the receiver acknowledged with a 2xx.';
comment on column public.hdon_webhook_deliveries.attempt is 'Attempt number for this event, starting at 1.';
comment on column public.hdon_webhook_deliveries.error is 'Error message for failed attempts.';
