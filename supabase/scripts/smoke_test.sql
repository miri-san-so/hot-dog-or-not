-- =============================================================================
-- Hot Dog or Not: smoke test. Run AFTER the migration (SQL editor or psql).
-- Everything happens inside a transaction that is rolled back, so it leaves
-- zero rows behind. Each block raises an exception if a check fails.
-- =============================================================================
begin;

-- RLS must be on for every hdon_ table.
do $$
declare
  v_missing text;
begin
  select string_agg(cls.relname, ', ') into v_missing
  from pg_class as cls
  join pg_namespace as nsp on nsp.oid = cls.relnamespace
  where nsp.nspname = 'public' and cls.relkind = 'r'
    and cls.relname like 'hdon\_%' and not cls.relrowsecurity;
  if v_missing is not null then
    raise exception 'RLS is off for: %', v_missing;
  end if;
end;
$$;

-- Rate limit: limit 3 -> calls 1..3 allowed, call 4 refused with retry_after >= 1.
do $$
declare
  v_row record;
  v_index integer;
begin
  for v_index in 1..4 loop
    select * into v_row from public.hdon_take_rate_limit('smoke:test', 3, 60);
    raise notice 'call %: allowed=% remaining=% retry_after=%',
      v_index, v_row.allowed, v_row.remaining, v_row.retry_after_seconds;
    if v_index <= 3 and (not v_row.allowed or v_row.remaining <> 3 - v_index or v_row.retry_after_seconds <> 0) then
      raise exception 'call % should be allowed', v_index;
    end if;
    if v_index = 4 and (v_row.allowed or v_row.remaining <> 0
        or v_row.retry_after_seconds < 1 or v_row.retry_after_seconds > 60) then
      raise exception 'call 4 should be refused with 1..60s retry_after';
    end if;
  end loop;
end;
$$;

-- Check + feedback (upsert) + analytics shape.
do $$
declare
  v_check_id uuid := gen_random_uuid();
  v_stats jsonb;
begin
  insert into public.hdon_checks (id, image_sha256, verdict, probability, duration_ms, model, client_id, locale)
  values (v_check_id, repeat('ab', 32), 'hot-dog', 0.93, 412, 'smoke-model', 'smoke-client', 'en-US');

  insert into public.hdon_feedback (check_id, rating) values (v_check_id, 'up');
  insert into public.hdon_feedback (check_id, rating, expected, comment)
  values (v_check_id, 'down', 'not-hot-dog', 'it was a taco')
  on conflict (check_id) do update
    set rating = excluded.rating, expected = excluded.expected, comment = excluded.comment;

  v_stats := public.hdon_analytics(7);
  raise notice 'analytics: %', v_stats;

  if (v_stats ->> 'total_checks')::integer < 1
     or jsonb_array_length(v_stats -> 'daily') <> 7
     or (v_stats -> 'feedback' ->> 'down')::integer < 1
     or (v_stats -> 'feedback' -> 'expected_among_down' ->> 'not-hot-dog')::integer < 1
     or not (v_stats ? 'verdicts' and v_stats ? 'duration_ms' and v_stats ? 'avg_probability') then
    raise exception 'unexpected analytics shape: %', v_stats;
  end if;
end;
$$;

rollback;
