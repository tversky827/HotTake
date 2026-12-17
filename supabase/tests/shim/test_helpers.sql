-- Test helpers (loaded after migrations; test-only).
create schema if not exists tests;
grant usage on schema tests to anon, authenticated, service_role;

-- Create an auth user (+ profile via trigger). Optionally onboard them.
create or replace function tests.create_user(p_username text, p_onboard boolean default true, p_age interval default '7 days')
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  insert into auth.users (email) values (p_username || '@test.local') returning id into v_id;
  update public.profiles set created_at = now() - p_age where id = v_id;
  if p_onboard then
    update public.profiles set username = p_username, display_name = initcap(p_username), onboarded_at = now()
     where id = v_id;
  end if;
  return v_id;
end $$;

-- Switch the session's identity. Role switching is done by the caller with
-- SET ROLE (not allowed inside functions that might be security definer).
create or replace function tests.claims(p_uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims',
         case when p_uid is null then '' else json_build_object('sub', p_uid, 'role', 'authenticated')::text end,
         false);
$$;

create or replace function tests.ok(p_cond boolean, p_msg text) returns void language plpgsql as $$
begin
  if p_cond is distinct from true then
    raise exception 'ASSERTION FAILED: %', p_msg;
  end if;
  raise notice 'ok - %', p_msg;
end $$;

-- Run SQL and assert it raises. If p_hint is given, the error's HINT must
-- match (our business-rule errors) — otherwise any error (e.g. permission
-- denied) passes. Returns the SQLSTATE seen.
create or replace function tests.throws(p_sql text, p_hint text, p_msg text) returns void language plpgsql as $$
declare
  v_hint text; v_state text; v_text text;
begin
  begin
    execute p_sql;
  exception when others then
    get stacked diagnostics v_hint = pg_exception_hint, v_state = returned_sqlstate, v_text = message_text;
    if p_hint is not null and v_hint is distinct from p_hint then
      raise exception 'ASSERTION FAILED: % (expected hint %, got % / % / %)', p_msg, p_hint, v_hint, v_state, v_text;
    end if;
    raise notice 'ok - % (%: %)', p_msg, coalesce(v_hint, v_state), v_text;
    return;
  end;
  raise exception 'ASSERTION FAILED: % (expected an error, none raised)', p_msg;
end $$;

grant execute on all functions in schema tests to anon, authenticated, service_role;
