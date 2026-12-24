-- =============================================================================
-- Database webhooks → Edge Functions (send-push, moderate-content).
--
-- Replaces the dashboard "Database Webhooks" click-ops with versioned SQL.
-- Secrets are NOT in this file: the trigger reads them from Supabase Vault at
-- call time. Create them once per project (values never committed):
--
--   select vault.create_secret('https://<ref>.supabase.co', 'hottake_project_url');
--   select vault.create_secret('<random>', 'push_webhook_secret');        -- = PUSH_WEBHOOK_SECRET
--   select vault.create_secret('<random>', 'moderation_webhook_secret');  -- = MODERATION_WEBHOOK_SECRET
--
-- If pg_net or Vault is unavailable (plain local Postgres used by db-test.sh)
-- or a secret is missing, the trigger is a silent no-op. Calls are async
-- (pg_net) and any error is swallowed, so an insert can never fail because of
-- a webhook. Payload matches Supabase's webhook format: {type, table, schema,
-- record, old_record}.
-- =============================================================================

do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_net') then
    create extension if not exists pg_net;
  end if;
end $$;

create or replace function private.call_webhook()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_fn text := tg_argv[0];          -- edge function slug
  v_secret_name text := tg_argv[1]; -- vault secret holding the shared header
  v_url text;
  v_secret text;
begin
  if to_regproc('net.http_post') is null or to_regclass('vault.decrypted_secrets') is null then
    return null;
  end if;

  execute 'select decrypted_secret from vault.decrypted_secrets where name = $1 limit 1'
    into v_url using 'hottake_project_url';
  execute 'select decrypted_secret from vault.decrypted_secrets where name = $1 limit 1'
    into v_secret using v_secret_name;
  if v_url is null or v_secret is null then
    return null;
  end if;

  execute 'select net.http_post(url := $1, body := $2, headers := $3, timeout_milliseconds := 5000)'
    using rtrim(v_url, '/') || '/functions/v1/' || v_fn,
          jsonb_build_object('type', tg_op, 'table', tg_table_name, 'schema', tg_table_schema,
                             'record', to_jsonb(new), 'old_record', null),
          jsonb_build_object('Content-Type', 'application/json', 'x-webhook-secret', v_secret);
  return null;
exception when others then
  raise warning 'webhook % failed: %', v_fn, sqlerrm;
  return null;
end;
$$;

revoke execute on function private.call_webhook() from public;

drop trigger if exists webhook_send_push on public.notifications;
create trigger webhook_send_push after insert on public.notifications
  for each row execute function private.call_webhook('send-push', 'push_webhook_secret');

drop trigger if exists webhook_moderate on public.posts;
create trigger webhook_moderate after insert on public.posts
  for each row execute function private.call_webhook('moderate-content', 'moderation_webhook_secret');

drop trigger if exists webhook_moderate on public.comments;
create trigger webhook_moderate after insert on public.comments
  for each row execute function private.call_webhook('moderate-content', 'moderation_webhook_secret');

drop trigger if exists webhook_moderate on public.battles;
create trigger webhook_moderate after insert on public.battles
  for each row execute function private.call_webhook('moderate-content', 'moderation_webhook_secret');

drop trigger if exists webhook_moderate on public.battle_participants;
create trigger webhook_moderate after insert on public.battle_participants
  for each row execute function private.call_webhook('moderate-content', 'moderation_webhook_secret');
