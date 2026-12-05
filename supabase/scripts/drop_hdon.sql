-- =============================================================================
-- Hot Dog or Not: remove EVERYTHING this app created (all hdon_ objects).
-- Destructive and irreversible. Not a migration: run it by hand only.
--
-- Storage: Supabase blocks deleting storage objects/buckets with raw SQL. First
-- empty and delete the `hdon-branding` bucket in Dashboard > Storage (or via
-- the Storage API), then run this script.
--
-- To wipe only the DATA and keep the schema, run instead:
--   truncate public.hdon_feedback, public.hdon_checks, public.hdon_rate_limits,
--            public.hdon_webhook_deliveries;
--   update public.hdon_branding
--      set product_name = null, accent_color = null, logo_path = null;
-- =============================================================================

drop function if exists public.hdon_analytics(integer);
drop function if exists public.hdon_take_rate_limit(text, integer, integer);

drop table if exists public.hdon_feedback;
drop table if exists public.hdon_checks;
drop table if exists public.hdon_rate_limits;
drop table if exists public.hdon_branding;
drop table if exists public.hdon_webhook_deliveries;

-- Dropped last: the triggers that used it went with their tables.
drop function if exists public.hdon_touch_updated_at();
