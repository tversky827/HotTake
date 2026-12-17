-- =============================================================================
-- HOT TAKE — Phase 4: moderation operations
-- 1. Anonymous authorship is hidden from moderators too. Staff screens
--    never show who wrote anonymous content. Moderators can still remove it
--    and suspend its author (admin_act_on_author) without learning who that
--    is. Only admins can reveal an author, with a written reason, and every
--    reveal is logged.
-- 2. Automated (ML) moderation: apply_ml_moderation(), called by the
--    `moderate-content` Edge Function with the service role.
-- 3. Scheduled jobs (pg_cron): close battles, reputation, Daily Debate
--    notifications, suspension expiry, data retention.
-- =============================================================================

alter table public.moderation_actions drop constraint if exists moderation_actions_action_check;
alter table public.moderation_actions add constraint moderation_actions_action_check check (action in (
  'remove_content', 'restore_content', 'auto_review', 'auto_block',
  'suspend', 'ban', 'reinstate', 'warn',
  'dismiss_report', 'verify', 'unverify', 'set_role', 'set_creator',
  'feature', 'unfeature', 'category_update', 'daily_debate_create',
  'appeal_resolved', 'ml_review', 'ml_remove', 'ml_clear', 'reveal_author', 'suspension_expired'));

insert into public.app_config (key, value) values
  ('ml_review_threshold_pct', '50'),
  ('ml_remove_threshold_pct', '90'),
  ('ml_minors_remove_threshold_pct', '30')
on conflict (key) do nothing;

-- Is this piece of content anonymous? (posts/comments only; battles never are)
create or replace function private.is_anonymous_content(p_type text, p_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select case p_type
    when 'post' then coalesce((select is_anonymous from public.posts where id = p_id), false)
    when 'comment' then coalesce((select is_anonymous from public.comments where id = p_id), false)
    else false end;
$$;

-- ---------------------------------------------------------------------------
-- Masked staff reads (replace the 0900 versions)
-- ---------------------------------------------------------------------------
create or replace function public.admin_list_reports(
  p_status public.report_status default 'open', p_before timestamptz default null, p_limit integer default 50
) returns table (
  id uuid, target_type public.report_target, target_id uuid, target_user_id uuid, target_username text,
  reason public.report_reason, details text, content_snapshot text, status public.report_status,
  reporter_id uuid, reporter_username text, created_at timestamptz, open_reports_on_target bigint,
  target_is_anonymous boolean, target_moderation_status public.moderation_status
)
language plpgsql stable security definer set search_path = public as $$
begin
  perform private.require_staff();
  return query
    select r.id, r.target_type, r.target_id,
           case when x.anon then null else r.target_user_id end,
           case when x.anon then null else tu.username::text end,
           r.reason, r.details, r.content_snapshot, r.status, r.reporter_id, ru.username::text, r.created_at,
           (select count(*) from public.reports y where y.target_type = r.target_type and y.target_id = r.target_id and y.status = 'open'),
           x.anon,
           case r.target_type when 'post' then (select po.moderation_status from public.posts po where po.id = r.target_id)
                              when 'comment' then (select co.moderation_status from public.comments co where co.id = r.target_id)
                              when 'battle' then (select bo.moderation_status from public.battles bo where bo.id = r.target_id) end
      from public.reports r
      cross join lateral (select private.is_anonymous_content(r.target_type::text, r.target_id) as anon) x
      left join public.profiles tu on tu.id = r.target_user_id
      left join public.profiles ru on ru.id = r.reporter_id
     where r.status = p_status and (p_before is null or r.created_at < p_before)
     order by r.created_at asc
     limit least(greatest(coalesce(p_limit, 50), 1), 200);
end $$;

create or replace function public.admin_review_queue(p_limit integer default 50)
returns table (target_type text, target_id uuid, author_id uuid, author_username text, body text,
               is_anonymous boolean, created_at timestamptz, report_count bigint)
language plpgsql stable security definer set search_path = public as $$
begin
  perform private.require_staff();
  return query
    select q.* from (
      select 'post'::text, p.id,
             case when p.is_anonymous then null else p.author_id end,
             case when p.is_anonymous then null else a.username::text end,
             p.body, p.is_anonymous, p.created_at,
             (select count(*) from public.reports r where r.target_type = 'post' and r.target_id = p.id and r.status = 'open')
        from public.posts p join public.profiles a on a.id = p.author_id
       where p.moderation_status = 'under_review' and p.deleted_at is null
      union all
      select 'comment', c.id,
             case when c.is_anonymous then null else c.author_id end,
             case when c.is_anonymous then null else a.username::text end,
             c.body, c.is_anonymous, c.created_at,
             (select count(*) from public.reports r where r.target_type = 'comment' and r.target_id = c.id and r.status = 'open')
        from public.comments c join public.profiles a on a.id = c.author_id
       where c.moderation_status = 'under_review' and c.deleted_at is null
      union all
      select 'battle', b.id, b.creator_id, a.username::text, b.topic, false, b.created_at,
             (select count(*) from public.reports r where r.target_type = 'battle' and r.target_id = b.id and r.status = 'open')
        from public.battles b join public.profiles a on a.id = b.creator_id
       where b.moderation_status = 'under_review' and b.deleted_at is null
    ) q
     order by 7 asc
     limit least(greatest(coalesce(p_limit, 50), 1), 200);
end $$;

create or replace function public.admin_audit_log(p_before timestamptz default null, p_limit integer default 100)
returns table (id uuid, created_at timestamptz, moderator_username text, action text, target_type text,
               target_id uuid, target_username text, reason text, metadata jsonb)
language plpgsql stable security definer set search_path = public as $$
begin
  perform private.require_staff();
  return query
    select m.id, m.created_at, mp.username::text, m.action, m.target_type, m.target_id,
           -- Actions on anonymous content never show the author, except the
           -- reveal record itself, which admins can see.
           case when private.is_anonymous_content(m.target_type, m.target_id)
                     and not (m.action = 'reveal_author' and public.is_staff('admin'))
                then null else tp.username::text end,
           m.reason, m.metadata
      from public.moderation_actions m
      left join public.profiles mp on mp.id = m.moderator_id
      left join public.profiles tp on tp.id = m.target_user_id
     where p_before is null or m.created_at < p_before
     order by m.created_at desc
     limit least(greatest(coalesce(p_limit, 100), 1), 500);
end $$;

-- Content detail for the dashboard (author masked when anonymous).
create or replace function public.admin_get_content(p_target_type text, p_target_id uuid)
returns table (target_type text, target_id uuid, body text, image_path text, link_url text, is_anonymous boolean,
               author_id uuid, author_username text, moderation_status public.moderation_status,
               created_at timestamptz, deleted boolean, open_reports bigint, parent_post_id uuid)
language plpgsql stable security definer set search_path = public as $$
begin
  perform private.require_staff();
  if p_target_type = 'post' then
    return query select 'post'::text, p.id, p.body, p.image_path, p.link_url, p.is_anonymous,
      case when p.is_anonymous then null else p.author_id end,
      case when p.is_anonymous then null else a.username::text end,
      p.moderation_status, p.created_at, p.deleted_at is not null,
      (select count(*) from public.reports r where r.target_type = 'post' and r.target_id = p.id and r.status = 'open'),
      p.parent_post_id
      from public.posts p join public.profiles a on a.id = p.author_id where p.id = p_target_id;
  elsif p_target_type = 'comment' then
    return query select 'comment'::text, c.id, c.body, null::text, null::text, c.is_anonymous,
      case when c.is_anonymous then null else c.author_id end,
      case when c.is_anonymous then null else a.username::text end,
      c.moderation_status, c.created_at, c.deleted_at is not null,
      (select count(*) from public.reports r where r.target_type = 'comment' and r.target_id = c.id and r.status = 'open'),
      c.post_id
      from public.comments c join public.profiles a on a.id = c.author_id where c.id = p_target_id;
  elsif p_target_type = 'battle' then
    return query select 'battle'::text, b.id, b.topic, null::text, null::text, false, b.creator_id, a.username::text,
      b.moderation_status, b.created_at, b.deleted_at is not null,
      (select count(*) from public.reports r where r.target_type = 'battle' and r.target_id = b.id and r.status = 'open'),
      null::uuid
      from public.battles b join public.profiles a on a.id = b.creator_id where b.id = p_target_id;
  end if;
end $$;

-- Lists for the dashboard's management pages.
create or replace function public.admin_list_daily_debates(p_from date default null, p_limit integer default 60)
returns table (id uuid, debate_date date, question text, description text, category_id smallint,
               sponsor_name text, submissions bigint)
language plpgsql stable security definer set search_path = public as $$
begin
  perform private.require_staff();
  return query
    select d.id, d.debate_date, d.question, d.description, d.category_id, d.sponsor_name,
           (select count(*) from public.daily_debate_submissions s where s.debate_id = d.id)
      from public.daily_debates d
     where d.debate_date >= coalesce(p_from, (now() at time zone 'utc')::date - 7)
     order by d.debate_date asc
     limit least(greatest(coalesce(p_limit, 60), 1), 365);
end $$;

create or replace function public.admin_list_categories()
returns table (id smallint, slug text, name text, sort_order smallint, is_active boolean, post_count bigint)
language plpgsql stable security definer set search_path = public as $$
begin
  perform private.require_staff();
  return query
    select c.id, c.slug, c.name, c.sort_order, c.is_active,
           (select count(*) from public.posts p where p.category_id = c.id and p.deleted_at is null)
      from public.categories c order by c.sort_order, c.name;
end $$;

-- ---------------------------------------------------------------------------
-- Acting on the author of a piece of content without revealing them
-- ---------------------------------------------------------------------------
create or replace function private.content_author(p_type text, p_id uuid)
returns uuid language sql stable security definer set search_path = public as $$
  select case p_type
    when 'post' then (select author_id from public.posts where id = p_id)
    when 'comment' then (select author_id from public.comments where id = p_id)
    when 'battle' then (select creator_id from public.battles where id = p_id) end;
$$;

create or replace function public.admin_act_on_author(
  p_target_type text, p_target_id uuid, p_status public.account_status, p_until timestamptz default null, p_reason text default null
) returns void language plpgsql security definer set search_path = public as $$
declare
  v_mod uuid := private.require_staff();
  v_author uuid := private.content_author(p_target_type, p_target_id);
  v_role public.user_role;
begin
  if v_author is null then perform private.fail('not_found', 'Content not found.'); end if;
  if p_status not in ('suspended', 'banned') then perform private.fail('invalid_status', 'Suspend or ban only.'); end if;
  if p_status = 'suspended' and (p_until is null or p_until <= now()) then
    perform private.fail('invalid_until', 'Pick when the suspension ends.');
  end if;
  if coalesce(btrim(p_reason), '') = '' then perform private.fail('reason_required', 'Give a reason.'); end if;
  if v_author = v_mod then perform private.fail('self_action', 'You can''t change your own status.'); end if;
  select role into v_role from public.profiles where id = v_author;
  if v_role <> 'user' and not public.is_staff('admin') then
    perform private.fail('forbidden', 'Only admins can change staff accounts.');
  end if;

  update public.profiles set status = p_status, suspended_until = case when p_status = 'suspended' then p_until end
   where id = v_author;
  if p_status = 'banned' then
    insert into public.banned_device_hashes (device_hash, banned_user)
    select device_hash, v_author from public.account_devices where user_id = v_author on conflict do nothing;
    delete from public.push_tokens where user_id = v_author;
  end if;
  -- Logged against the CONTENT so the audit log masks it for anonymous content.
  insert into public.moderation_actions (moderator_id, action, target_type, target_id, target_user_id, reason, metadata)
  values (v_mod, case when p_status = 'banned' then 'ban' else 'suspend' end, p_target_type, p_target_id, v_author,
          p_reason, jsonb_build_object('until', p_until, 'via', 'content'));
end $$;

create or replace function public.admin_reveal_author(p_target_type text, p_target_id uuid, p_reason text)
returns table (user_id uuid, username text)
language plpgsql security definer set search_path = public as $$
declare
  v_admin uuid := private.require_staff('admin');
  v_author uuid := private.content_author(p_target_type, p_target_id);
begin
  if v_author is null then perform private.fail('not_found', 'Content not found.'); end if;
  if char_length(btrim(coalesce(p_reason, ''))) < 10 then
    perform private.fail('reason_required', 'Explain why you need to see who wrote this (at least 10 characters).');
  end if;
  insert into public.moderation_actions (moderator_id, action, target_type, target_id, target_user_id, reason)
  values (v_admin, 'reveal_author', p_target_type, p_target_id, v_author, btrim(p_reason));
  return query select p.id, p.username::text from public.profiles p where p.id = v_author;
end $$;

-- ---------------------------------------------------------------------------
-- Automated moderation
-- ---------------------------------------------------------------------------
-- p_scores: {"category": 0.0..1.0, ...} from the provider (e.g. OpenAI
-- omni-moderation). Decision rules live here, not in the Edge Function:
--   remove  if a severe category is above ml_remove_threshold_pct
--           (sexual/minors uses the lower ml_minors_remove_threshold_pct)
--   review  if flagged or any category above ml_review_threshold_pct
--   clear   otherwise
-- Only escalates published content, and never overrides a staff restore.
create or replace function public.apply_ml_moderation(
  p_target_type text, p_target_id uuid, p_flagged boolean, p_scores jsonb, p_provider text default 'openai'
) returns text language plpgsql security definer set search_path = public as $$
declare
  v_review numeric := private.config_int('ml_review_threshold_pct', 50) / 100.0;
  v_remove numeric := private.config_int('ml_remove_threshold_pct', 90) / 100.0;
  v_minors numeric := private.config_int('ml_minors_remove_threshold_pct', 30) / 100.0;
  v_max numeric;
  v_top text;
  v_severe boolean;
  v_decision text;
  v_status public.moderation_status;
  v_author uuid := private.content_author(p_target_type, p_target_id);
begin
  if v_author is null then return 'not_found'; end if;

  select key, value::numeric into v_top, v_max
    from jsonb_each_text(coalesce(p_scores, '{}'::jsonb)) order by value::numeric desc limit 1;
  v_severe := exists (
    select 1 from jsonb_each_text(coalesce(p_scores, '{}'::jsonb)) s
     where (s.key = 'sexual/minors' and s.value::numeric >= v_minors)
        or (s.key in ('hate/threatening', 'harassment/threatening', 'violence/graphic',
                      'self-harm/instructions', 'illicit/violent') and s.value::numeric >= v_remove));

  v_decision := case when v_severe then 'remove'
                     when coalesce(p_flagged, false) or coalesce(v_max, 0) >= v_review then 'review'
                     else 'clear' end;

  select case p_target_type
           when 'post' then (select moderation_status from public.posts where id = p_target_id)
           when 'comment' then (select moderation_status from public.comments where id = p_target_id)
           when 'battle' then (select moderation_status from public.battles where id = p_target_id) end
    into v_status;

  if v_decision = 'clear' then return 'clear'; end if;

  -- Staff already looked at it and restored it: record, don't override.
  if exists (select 1 from public.moderation_actions where target_type = p_target_type and target_id = p_target_id
              and action = 'restore_content') then
    v_decision := 'skipped_staff_restored';
  elsif v_status = 'removed' then
    v_decision := 'skipped_already_removed';
  elsif v_decision = 'review' and v_status = 'under_review' then
    v_decision := 'skipped_already_in_review';
  else
    v_status := case when v_decision = 'remove' then 'removed'::public.moderation_status else 'under_review'::public.moderation_status end;
    if p_target_type = 'post' then
      update public.posts set moderation_status = v_status, moderation_note = 'automated: ' || v_top where id = p_target_id;
    elsif p_target_type = 'comment' then
      update public.comments set moderation_status = v_status where id = p_target_id;
    elsif p_target_type = 'battle' then
      update public.battles set moderation_status = v_status where id = p_target_id;
    end if;
    if v_decision = 'remove' then
      perform private.notify(v_author, 'moderation', null,
        case when p_target_type = 'post' then p_target_id end, null, null,
        jsonb_build_object('target_type', p_target_type, 'reason', 'Community Guidelines violation (automated)'));
    end if;
  end if;

  insert into public.moderation_actions (moderator_id, action, target_type, target_id, target_user_id, reason, metadata)
  values (null, case when v_decision = 'remove' then 'ml_remove' else 'ml_review' end,
          p_target_type, p_target_id, v_author, 'automated: ' || coalesce(v_top, 'flagged'),
          jsonb_build_object('provider', p_provider, 'decision', v_decision, 'top_category', v_top,
                             'top_score', v_max, 'flagged', p_flagged));
  return v_decision;
end $$;

-- ---------------------------------------------------------------------------
-- Scheduled maintenance (called by pg_cron below; also callable by service role)
-- ---------------------------------------------------------------------------
create or replace function private.notify_daily_debate()
returns integer language plpgsql security definer set search_path = public as $$
declare
  v_debate public.daily_debates;
  v_count integer;
begin
  select * into v_debate from public.daily_debates where debate_date = (now() at time zone 'utc')::date;
  if not found then return 0; end if;
  -- idempotent: one notification per user per debate
  insert into public.notifications (recipient_id, type, data)
  select p.id, 'daily_debate', jsonb_build_object('debate_id', v_debate.id, 'question', left(v_debate.question, 140))
    from public.profiles p
    join public.user_settings s on s.user_id = p.id
   where p.status = 'active' and p.onboarded_at is not null and s.notify_daily_debate
     and not exists (select 1 from public.notifications n
                      where n.recipient_id = p.id and n.type = 'daily_debate' and n.data ->> 'debate_id' = v_debate.id::text);
  get diagnostics v_count = row_count;
  return v_count;
end $$;

create or replace function private.recompute_recent_reputation()
returns integer language plpgsql security definer set search_path = public as $$
declare
  v_user uuid;
  v_count integer := 0;
begin
  for v_user in
    select distinct uid from (
      select author_id as uid from public.posts where updated_at > now() - interval '2 hours'
      union select p.author_id from public.post_ratings r join public.posts p on p.id = r.post_id where r.updated_at > now() - interval '2 hours'
      union select author_id from public.comments where created_at > now() - interval '2 hours'
      union select bp.user_id from public.battle_participants bp join public.battles b on b.id = bp.battle_id
             where b.status = 'closed' and b.updated_at > now() - interval '2 hours'
    ) a where uid is not null
  loop
    perform private.recompute_reputation(v_user);
    v_count := v_count + 1;
  end loop;
  return v_count;
end $$;

create or replace function private.expire_suspensions()
returns integer language plpgsql security definer set search_path = public as $$
declare
  v_count integer;
begin
  with done as (
    update public.profiles set status = 'active', suspended_until = null
     where status = 'suspended' and suspended_until is not null and suspended_until <= now()
    returning id
  ), logged as (
    insert into public.moderation_actions (action, target_type, target_id, target_user_id, reason)
    select 'suspension_expired', 'user', id, id, 'suspension ended' from done returning 1
  ) select count(*) into v_count from logged;
  return v_count;
end $$;

-- Retention: rate-limit bookkeeping 2 days; read notifications 90 days;
-- analytics events 13 months. Reports, moderation actions and rating audit
-- rows are kept (legitimate interest; see PROJECT_STATUS.md).
create or replace function private.purge_old_data()
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  a integer; b integer; c integer;
begin
  delete from public.rate_limit_events where created_at < now() - interval '2 days';
  get diagnostics a = row_count;
  delete from public.notifications where read_at is not null and created_at < now() - interval '90 days';
  get diagnostics b = row_count;
  delete from public.analytics_events where created_at < now() - interval '13 months';
  get diagnostics c = row_count;
  return jsonb_build_object('rate_limit_events', a, 'notifications', b, 'analytics_events', c);
end $$;

revoke execute on function
  private.is_anonymous_content(text, uuid), private.content_author(text, uuid),
  private.notify_daily_debate(), private.recompute_recent_reputation(), private.expire_suspensions(), private.purge_old_data()
from public, anon, authenticated;

revoke execute on function public.apply_ml_moderation(text, uuid, boolean, jsonb, text) from public, anon, authenticated;
grant execute on function public.apply_ml_moderation(text, uuid, boolean, jsonb, text) to service_role;

revoke execute on function
  public.admin_list_daily_debates(date, integer), public.admin_list_categories(),
  public.admin_get_content(text, uuid),
  public.admin_act_on_author(text, uuid, public.account_status, timestamptz, text),
  public.admin_reveal_author(text, uuid, text)
from public, anon;
grant execute on function
  public.admin_list_daily_debates(date, integer), public.admin_list_categories(),
  public.admin_get_content(text, uuid),
  public.admin_act_on_author(text, uuid, public.account_status, timestamptz, text),
  public.admin_reveal_author(text, uuid, text)
to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- pg_cron schedule. Supabase provides pg_cron; skipped where unavailable
-- (e.g. the local test database), in which case call the functions directly.
-- ---------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('close-due-battles',     '*/5 * * * *', 'select private.close_due_battles()');
    perform cron.schedule('recompute-reputation',  '17 * * * *',  'select private.recompute_recent_reputation()');
    perform cron.schedule('expire-suspensions',    '*/10 * * * *', 'select private.expire_suspensions()');
    perform cron.schedule('daily-debate-notify',   '0 15 * * *',  'select private.notify_daily_debate()');  -- 15:00 UTC = 10/11am US Eastern
    perform cron.schedule('purge-old-data',        '43 4 * * *',  'select private.purge_old_data()');
  else
    raise notice 'pg_cron not available; scheduled jobs not installed';
  end if;
end $$;
