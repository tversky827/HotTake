-- =============================================================================
-- HOT TAKE — 0900 Administration RPCs
-- Every function checks the caller's role SERVER-SIDE via public.is_staff()
-- and writes to moderation_actions (the audit log).
-- =============================================================================

-- Survives account deletion so banned users can't simply delete & re-register
-- from the same device (legitimate-interest retention; disclosed in privacy policy).
create table public.banned_device_hashes (
  device_hash text primary key,
  banned_user uuid,
  created_at  timestamptz not null default now()
);

create or replace function private.require_staff(p_min public.user_role default 'moderator')
returns uuid language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_staff(p_min) then
    perform private.fail('forbidden', 'You don''t have permission to do that.');
  end if;
  return auth.uid();
end $$;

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
    select r.id, r.target_type, r.target_id, r.target_user_id, tu.username::text, r.reason, r.details,
           r.content_snapshot, r.status, r.reporter_id, ru.username::text, r.created_at,
           (select count(*) from public.reports x where x.target_type = r.target_type and x.target_id = r.target_id and x.status = 'open'),
           case r.target_type when 'post' then (select po.is_anonymous from public.posts po where po.id = r.target_id)
                              when 'comment' then (select co.is_anonymous from public.comments co where co.id = r.target_id) end,
           case r.target_type when 'post' then (select po.moderation_status from public.posts po where po.id = r.target_id)
                              when 'comment' then (select co.moderation_status from public.comments co where co.id = r.target_id)
                              when 'battle' then (select bo.moderation_status from public.battles bo where bo.id = r.target_id) end
      from public.reports r
      left join public.profiles tu on tu.id = r.target_user_id
      left join public.profiles ru on ru.id = r.reporter_id
     where r.status = p_status and (p_before is null or r.created_at < p_before)
     order by r.created_at asc
     limit least(greatest(coalesce(p_limit, 50), 1), 200);
end $$;

-- Content in the automated/report review queue.
create or replace function public.admin_review_queue(p_limit integer default 50)
returns table (target_type text, target_id uuid, author_id uuid, author_username text, body text,
               is_anonymous boolean, created_at timestamptz, report_count bigint)
language plpgsql stable security definer set search_path = public as $$
begin
  perform private.require_staff();
  return query
    select 'post'::text, p.id, p.author_id, a.username::text, p.body, p.is_anonymous, p.created_at,
           (select count(*) from public.reports r where r.target_type = 'post' and r.target_id = p.id and r.status = 'open')
      from public.posts p join public.profiles a on a.id = p.author_id
     where p.moderation_status = 'under_review' and p.deleted_at is null
    union all
    select 'comment', c.id, c.author_id, a.username::text, c.body, c.is_anonymous, c.created_at,
           (select count(*) from public.reports r where r.target_type = 'comment' and r.target_id = c.id and r.status = 'open')
      from public.comments c join public.profiles a on a.id = c.author_id
     where c.moderation_status = 'under_review' and c.deleted_at is null
     order by 7 asc
     limit least(greatest(coalesce(p_limit, 50), 1), 200);
end $$;

create or replace function public.admin_set_content_status(
  p_target_type text, p_target_id uuid, p_status public.moderation_status, p_reason text default null
) returns void language plpgsql security definer set search_path = public as $$
declare
  v_mod uuid := private.require_staff();
  v_owner uuid;
begin
  if p_target_type = 'post' then
    update public.posts set moderation_status = p_status, moderation_note = p_reason where id = p_target_id
    returning author_id into v_owner;
  elsif p_target_type = 'comment' then
    update public.comments set moderation_status = p_status where id = p_target_id returning author_id into v_owner;
  elsif p_target_type = 'battle' then
    update public.battles set moderation_status = p_status where id = p_target_id returning creator_id into v_owner;
  else
    perform private.fail('invalid_target', 'Unknown content type.');
  end if;
  if v_owner is null then perform private.fail('not_found', 'Content not found.'); end if;

  insert into public.moderation_actions (moderator_id, action, target_type, target_id, target_user_id, reason)
  values (v_mod, case when p_status = 'removed' then 'remove_content' else 'restore_content' end,
          p_target_type, p_target_id, v_owner, p_reason);

  -- close open reports on this target
  update public.reports set status = case when p_status = 'removed' then 'actioned'::public.report_status else 'dismissed' end,
         resolved_by = v_mod, resolved_at = now(), resolution_note = p_reason
   where target_type::text = p_target_type and target_id = p_target_id and status = 'open';

  if p_status = 'removed' then
    perform private.notify(v_owner, 'moderation', null,
      case when p_target_type = 'post' then p_target_id end, null, null,
      jsonb_build_object('target_type', p_target_type, 'reason', coalesce(p_reason, 'Community Guidelines violation')));
  end if;
end $$;

create or replace function public.admin_dismiss_report(p_report_id uuid, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_mod uuid := private.require_staff();
  v_r public.reports;
begin
  update public.reports set status = 'dismissed', resolved_by = v_mod, resolved_at = now(), resolution_note = p_note
   where id = p_report_id returning * into v_r;
  if v_r.id is null then perform private.fail('not_found', 'Report not found.'); end if;
  insert into public.moderation_actions (moderator_id, action, target_type, target_id, target_user_id, report_id, reason)
  values (v_mod, 'dismiss_report', v_r.target_type::text, v_r.target_id, v_r.target_user_id, v_r.id, p_note);
end $$;

create or replace function public.admin_set_user_status(
  p_user_id uuid, p_status public.account_status, p_until timestamptz default null, p_reason text default null
) returns void language plpgsql security definer set search_path = public as $$
declare
  v_mod uuid := private.require_staff();
  v_target public.profiles;
begin
  if p_status = 'deleted' then perform private.fail('invalid_status', 'Use account deletion instead.'); end if;
  select * into v_target from public.profiles where id = p_user_id;
  if not found then perform private.fail('not_found', 'User not found.'); end if;
  if p_user_id = v_mod then perform private.fail('self_action', 'You can''t change your own status.'); end if;
  -- moderators can't act on staff; only admins can
  if v_target.role <> 'user' and not public.is_staff('admin') then
    perform private.fail('forbidden', 'Only admins can change staff accounts.');
  end if;

  update public.profiles
     set status = p_status,
         suspended_until = case when p_status = 'suspended' then p_until end
   where id = p_user_id;

  if p_status = 'banned' then
    insert into public.banned_device_hashes (device_hash, banned_user)
    select device_hash, p_user_id from public.account_devices where user_id = p_user_id
    on conflict do nothing;
    delete from public.push_tokens where user_id = p_user_id;
  end if;

  insert into public.moderation_actions (moderator_id, action, target_type, target_id, target_user_id, reason, metadata)
  values (v_mod, case p_status when 'banned' then 'ban' when 'suspended' then 'suspend' else 'reinstate' end,
          'user', p_user_id, p_user_id, p_reason, jsonb_build_object('until', p_until));
end $$;

create or replace function public.admin_set_user_flags(
  p_user_id uuid, p_is_verified boolean default null, p_is_creator boolean default null,
  p_role public.user_role default null, p_reason text default null
) returns void language plpgsql security definer set search_path = public as $$
declare
  v_mod uuid := private.require_staff();
begin
  if p_role is not null then
    perform private.require_staff('admin');
    if p_user_id = v_mod then perform private.fail('self_action', 'You can''t change your own role.'); end if;
    update public.profiles set role = p_role where id = p_user_id;
    insert into public.moderation_actions (moderator_id, action, target_type, target_id, target_user_id, reason, metadata)
    values (v_mod, 'set_role', 'user', p_user_id, p_user_id, p_reason, jsonb_build_object('role', p_role));
  end if;
  if p_is_verified is not null then
    update public.profiles set is_verified = p_is_verified where id = p_user_id;
    insert into public.moderation_actions (moderator_id, action, target_type, target_id, target_user_id, reason)
    values (v_mod, case when p_is_verified then 'verify' else 'unverify' end, 'user', p_user_id, p_user_id, p_reason);
  end if;
  if p_is_creator is not null then
    update public.profiles set is_creator = p_is_creator where id = p_user_id;
    insert into public.moderation_actions (moderator_id, action, target_type, target_id, target_user_id, reason, metadata)
    values (v_mod, 'set_creator', 'user', p_user_id, p_user_id, p_reason, jsonb_build_object('is_creator', p_is_creator));
  end if;
end $$;

-- Staff user search includes PRIVATE fields (email, devices) — staff only.
create or replace function public.admin_search_users(p_query text default null, p_limit integer default 50, p_offset integer default 0)
returns table (id uuid, username text, display_name text, email text, role public.user_role,
               status public.account_status, suspended_until timestamptz, is_verified boolean, is_creator boolean,
               created_at timestamptz, post_count bigint, report_count bigint, shares_banned_device boolean)
language plpgsql stable security definer set search_path = public, auth as $$
begin
  perform private.require_staff();
  return query
    select p.id, p.username::text, p.display_name, u.email::text, p.role, p.status, p.suspended_until,
           p.is_verified, p.is_creator, p.created_at,
           (select count(*) from public.posts where author_id = p.id),
           (select count(*) from public.reports where target_user_id = p.id),
           exists (select 1 from public.account_devices d join public.banned_device_hashes b using (device_hash)
                    where d.user_id = p.id and b.banned_user is distinct from p.id)
      from public.profiles p
      left join auth.users u on u.id = p.id
     where p_query is null or btrim(p_query) = ''
        or p.username::text ilike '%' || btrim(p_query) || '%'
        or p.display_name ilike '%' || btrim(p_query) || '%'
        or u.email::text ilike '%' || btrim(p_query) || '%'
        or p.id::text = btrim(p_query)
     order by p.created_at desc
     limit least(greatest(coalesce(p_limit, 50), 1), 200)
    offset greatest(coalesce(p_offset, 0), 0);
end $$;

create or replace function public.admin_upsert_category(
  p_slug text, p_name text, p_sort_order smallint default 100, p_is_active boolean default true
) returns void language plpgsql security definer set search_path = public as $$
declare
  v_mod uuid := private.require_staff('admin');
begin
  insert into public.categories (slug, name, sort_order, is_active) values (p_slug, p_name, p_sort_order, p_is_active)
  on conflict (slug) do update set name = excluded.name, sort_order = excluded.sort_order, is_active = excluded.is_active;
  insert into public.moderation_actions (moderator_id, action, target_type, reason, metadata)
  values (v_mod, 'category_update', 'category', null, jsonb_build_object('slug', p_slug, 'name', p_name, 'active', p_is_active));
end $$;

create or replace function public.admin_upsert_daily_debate(
  p_date date, p_question text, p_description text default null, p_category_id smallint default null,
  p_sponsor_name text default null
) returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_mod uuid := private.require_staff();
  v_id uuid;
begin
  insert into public.daily_debates (debate_date, question, description, category_id, is_sponsored, sponsor_name, created_by)
  values (p_date, btrim(p_question), p_description, p_category_id, p_sponsor_name is not null, p_sponsor_name, v_mod)
  on conflict (debate_date) do update
    set question = excluded.question, description = excluded.description, category_id = excluded.category_id,
        is_sponsored = excluded.is_sponsored, sponsor_name = excluded.sponsor_name
  returning id into v_id;
  insert into public.moderation_actions (moderator_id, action, target_type, target_id, metadata)
  values (v_mod, 'daily_debate_create', 'daily_debate', v_id, jsonb_build_object('date', p_date, 'question', p_question));
  return v_id;
end $$;

create or replace function public.admin_feature(
  p_target_type text, p_target_id uuid, p_placement text default 'discover',
  p_ends_at timestamptz default null, p_sponsor_name text default null
) returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_mod uuid := private.require_staff();
  v_id uuid;
begin
  insert into public.featured_content (target_type, target_id, placement, ends_at, is_sponsored, sponsor_name, created_by)
  values (p_target_type, p_target_id, p_placement, p_ends_at, p_sponsor_name is not null, p_sponsor_name, v_mod)
  returning id into v_id;
  insert into public.moderation_actions (moderator_id, action, target_type, target_id, metadata)
  values (v_mod, 'feature', p_target_type, p_target_id, jsonb_build_object('placement', p_placement, 'sponsor', p_sponsor_name));
  return v_id;
end $$;

create or replace function public.admin_unfeature(p_featured_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_mod uuid := private.require_staff();
begin
  update public.featured_content set ends_at = now() where id = p_featured_id;
  insert into public.moderation_actions (moderator_id, action, target_type, target_id)
  values (v_mod, 'unfeature', 'featured_content', p_featured_id);
end $$;

create or replace function public.admin_audit_log(p_before timestamptz default null, p_limit integer default 100)
returns table (id uuid, created_at timestamptz, moderator_username text, action text, target_type text,
               target_id uuid, target_username text, reason text, metadata jsonb)
language plpgsql stable security definer set search_path = public as $$
begin
  perform private.require_staff();
  return query
    select m.id, m.created_at, mp.username::text, m.action, m.target_type, m.target_id, tp.username::text, m.reason, m.metadata
      from public.moderation_actions m
      left join public.profiles mp on mp.id = m.moderator_id
      left join public.profiles tp on tp.id = m.target_user_id
     where p_before is null or m.created_at < p_before
     order by m.created_at desc
     limit least(greatest(coalesce(p_limit, 100), 1), 500);
end $$;

create or replace function public.admin_list_appeals(p_status text default 'open')
returns table (id uuid, user_id uuid, username text, message text, status text, created_at timestamptz,
               action text, action_reason text)
language plpgsql stable security definer set search_path = public as $$
begin
  perform private.require_staff();
  return query
    select a.id, a.user_id, p.username::text, a.message, a.status, a.created_at, m.action, m.reason
      from public.appeals a
      join public.profiles p on p.id = a.user_id
      left join public.moderation_actions m on m.id = a.moderation_action_id
     where a.status = p_status
     order by a.created_at asc limit 200;
end $$;

create or replace function public.admin_resolve_appeal(p_appeal_id uuid, p_overturn boolean, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_mod uuid := private.require_staff();
  v_a public.appeals;
begin
  update public.appeals set status = case when p_overturn then 'overturned' else 'upheld' end,
         resolved_by = v_mod, resolved_at = now()
   where id = p_appeal_id and status = 'open' returning * into v_a;
  if v_a.id is null then perform private.fail('not_found', 'Appeal not found.'); end if;
  insert into public.moderation_actions (moderator_id, action, target_type, target_id, target_user_id, reason, metadata)
  values (v_mod, 'appeal_resolved', 'appeal', v_a.id, v_a.user_id, p_note, jsonb_build_object('overturned', p_overturn));
end $$;

-- ---------------------------------------------------------------------------
-- Platform metrics. Retention uses first-party session_start events.
-- ---------------------------------------------------------------------------
create or replace function public.admin_metrics(p_days integer default 30)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v jsonb;
begin
  perform private.require_staff();
  with active as (
    select distinct user_id, date_trunc('day', created_at)::date as d
      from public.analytics_events
     where user_id is not null and created_at > now() - interval '60 days'
  ),
  cohort as (
    select id as user_id, created_at::date as signup from public.profiles
     where created_at > now() - make_interval(days => greatest(p_days, 31) + 30)
  ),
  retention as (
    select
      avg(case when exists (select 1 from active a where a.user_id = c.user_id and a.d = c.signup + 1) then 1.0 else 0 end)
        filter (where c.signup <= current_date - 1)  as d1,
      avg(case when exists (select 1 from active a where a.user_id = c.user_id and a.d = c.signup + 7) then 1.0 else 0 end)
        filter (where c.signup <= current_date - 7)  as d7,
      avg(case when exists (select 1 from active a where a.user_id = c.user_id and a.d = c.signup + 30) then 1.0 else 0 end)
        filter (where c.signup <= current_date - 30) as d30
    from cohort c
  )
  select jsonb_build_object(
    'dau', (select count(distinct user_id) from active where d = current_date),
    'mau', (select count(distinct user_id) from active where d > current_date - 30),
    'total_users', (select count(*) from public.profiles where status <> 'deleted'),
    'new_users_7d', (select count(*) from public.profiles where created_at > now() - interval '7 days'),
    'retention_d1', (select round(d1, 4) from retention),
    'retention_d7', (select round(d7, 4) from retention),
    'retention_d30', (select round(d30, 4) from retention),
    'posts_7d', (select count(*) from public.posts where created_at > now() - interval '7 days'),
    'anonymous_posts_7d', (select count(*) from public.posts where is_anonymous and created_at > now() - interval '7 days'),
    'ratings_7d', (select count(*) from public.rating_events where created_at > now() - interval '7 days'),
    'comments_7d', (select count(*) from public.comments where created_at > now() - interval '7 days'),
    'shares_7d', (select count(*) from public.analytics_events where event_name = 'share' and created_at > now() - interval '7 days'),
    'avg_session_seconds_7d', (
      select round(avg((properties ->> 'duration_s')::numeric), 1) from public.analytics_events
       where event_name = 'session_end' and created_at > now() - interval '7 days'
         and properties ? 'duration_s'),
    'open_reports', (select count(*) from public.reports where status = 'open'),
    'reports_7d', (select count(*) from public.reports where created_at > now() - interval '7 days'),
    'moderation_actions_7d', (select count(*) from public.moderation_actions where created_at > now() - interval '7 days'),
    'daily_active_series', (
      select coalesce(jsonb_agg(jsonb_build_object('day', d, 'users', n) order by d), '[]'::jsonb)
        from (select d, count(distinct user_id) n from active where d > current_date - p_days group by d) s)
  ) into v;
  return v;
end $$;
