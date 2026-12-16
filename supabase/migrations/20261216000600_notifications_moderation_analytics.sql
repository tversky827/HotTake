-- =============================================================================
-- HOT TAKE — 0600 Notifications, moderation, reputation, analytics
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Notifications
-- actor_id is NULL whenever revealing the actor would unmask an anonymous post
-- or comment. Notifications are written only by triggers/RPCs.
-- ---------------------------------------------------------------------------
create table public.notifications (
  id           uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references public.profiles (id) on delete cascade,
  type         public.notification_type not null,
  actor_id     uuid references public.profiles (id) on delete set null,
  post_id      uuid references public.posts (id) on delete cascade,
  comment_id   uuid references public.comments (id) on delete cascade,
  battle_id    uuid references public.battles (id) on delete cascade,
  data         jsonb not null default '{}'::jsonb,
  read_at      timestamptz,
  pushed_at    timestamptz,
  created_at   timestamptz not null default now()
);
create index notifications_inbox on public.notifications (recipient_id, created_at desc, id desc);
create index notifications_unread on public.notifications (recipient_id) where read_at is null;

create table public.conversation_mutes (
  user_id    uuid not null references public.profiles (id) on delete cascade,
  post_id    uuid not null references public.posts (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, post_id)
);

create table public.push_tokens (
  token      text primary key,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  platform   text not null check (platform in ('ios', 'android')),
  created_at timestamptz not null default now(),
  last_seen  timestamptz not null default now()
);
create index push_tokens_user on public.push_tokens (user_id);

-- Central notification writer: respects preferences, blocks, conversation
-- mutes, and never notifies a user about their own action.
create or replace function private.notify(
  p_recipient uuid, p_type public.notification_type, p_actor uuid,
  p_post uuid default null, p_comment uuid default null, p_battle uuid default null,
  p_data jsonb default '{}'::jsonb, p_actor_real uuid default null
) returns void language plpgsql security definer set search_path = public as $$
declare
  s public.user_settings;
  v_real_actor uuid := coalesce(p_actor_real, p_actor);
begin
  if p_recipient is null or p_recipient = v_real_actor then return; end if;
  if v_real_actor is not null and private.is_blocked_between(p_recipient, v_real_actor) then return; end if;
  if v_real_actor is not null and exists (select 1 from public.mutes where muter_id = p_recipient and muted_id = v_real_actor) then return; end if;
  if p_post is not null and exists (select 1 from public.conversation_mutes where user_id = p_recipient and post_id = p_post) then return; end if;
  select * into s from public.user_settings where user_id = p_recipient;
  if found then
    if (p_type = 'comment' and not s.notify_comments)
       or (p_type = 'reply' and not s.notify_replies)
       or (p_type = 'challenge' and not s.notify_challenges)
       or (p_type = 'follow' and not s.notify_follows)
       or (p_type = 'rating_milestone' and not s.notify_milestones)
       or (p_type in ('battle_won', 'battle_engagement') and not s.notify_battles)
       or (p_type = 'daily_debate' and not s.notify_daily_debate) then
      return;
    end if;
  end if;
  insert into public.notifications (recipient_id, type, actor_id, post_id, comment_id, battle_id, data)
  values (p_recipient, p_type, p_actor, p_post, p_comment, p_battle, p_data);
end $$;

create or replace function private.notify_on_comment()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_post_author uuid;
  v_parent_author uuid;
  v_shown_actor uuid := case when new.is_anonymous then null else new.author_id end;
begin
  if new.post_id is not null then
    select author_id into v_post_author from public.posts where id = new.post_id;
  end if;
  if new.parent_id is not null then
    select author_id into v_parent_author from public.comments where id = new.parent_id;
    perform private.notify(v_parent_author, 'reply', v_shown_actor, new.post_id, new.id, new.battle_id,
                           '{}'::jsonb, new.author_id);
  end if;
  -- Post authors hear about top-level comments only; replies notify the
  -- parent comment's author (keeps notifications meaningful, not noisy).
  if v_post_author is not null and new.parent_id is null then
    perform private.notify(v_post_author, 'comment', v_shown_actor, new.post_id, new.id, null,
                           '{}'::jsonb, new.author_id);
  end if;
  return null;
end $$;

create trigger comments_notify after insert on public.comments
  for each row execute function private.notify_on_comment();

create or replace function private.notify_on_challenge()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_parent_author uuid;
begin
  if new.kind = 'challenge' then
    select author_id into v_parent_author from public.posts where id = new.parent_post_id;
    perform private.notify(v_parent_author, 'challenge',
                           case when new.is_anonymous then null else new.author_id end,
                           new.id, null, null,
                           jsonb_build_object('original_post_id', new.parent_post_id),
                           new.author_id);
  end if;
  return null;
end $$;

create trigger posts_notify_challenge after insert on public.posts
  for each row execute function private.notify_on_challenge();

create or replace function private.notify_on_follow()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform private.notify(new.following_id, 'follow', new.follower_id);
  return null;
end $$;

create trigger follows_notify after insert on public.follows
  for each row execute function private.notify_on_follow();

create or replace function private.notify_on_rating_milestone()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_author uuid;
begin
  if new.rating_count > old.rating_count
     and new.rating_count in (10, 50, 100, 500, 1000, 5000, 10000, 50000, 100000) then
    select author_id into v_author from public.posts where id = new.post_id;
    perform private.notify(v_author, 'rating_milestone', null, new.post_id, null, null,
                           jsonb_build_object('count', new.rating_count,
                                              'avg', round(new.avg_rating, 2)));
  end if;
  return null;
end $$;

create trigger post_stats_milestone after update of rating_count on public.post_stats
  for each row execute function private.notify_on_rating_milestone();

create or replace function private.notify_on_battle_close()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_winner uuid;
begin
  if new.status = 'closed' and old.status <> 'closed' and new.winner_side is not null then
    select user_id into v_winner from public.battle_participants
     where battle_id = new.id and side = new.winner_side;
    perform private.notify(v_winner, 'battle_won', null, null, null, new.id,
                           jsonb_build_object('votes_a', new.votes_a, 'votes_b', new.votes_b));
  end if;
  if (new.votes_a + new.votes_b) in (100, 1000, 10000) and (old.votes_a + old.votes_b) < (new.votes_a + new.votes_b) then
    perform private.notify(bp.user_id, 'battle_engagement', null, null, null, new.id,
                           jsonb_build_object('votes', new.votes_a + new.votes_b))
      from public.battle_participants bp where bp.battle_id = new.id;
  end if;
  return null;
end $$;

create trigger battles_notify after update on public.battles
  for each row execute function private.notify_on_battle_close();

-- ---------------------------------------------------------------------------
-- Reports
-- ---------------------------------------------------------------------------
create table public.reports (
  id               uuid primary key default gen_random_uuid(),
  reporter_id      uuid references public.profiles (id) on delete set null,
  target_type      public.report_target not null,
  target_id        uuid not null,
  target_user_id   uuid references public.profiles (id) on delete set null,  -- internal; never exposed to reporter
  reason           public.report_reason not null,
  details          text check (details is null or char_length(details) <= 1000),
  content_snapshot text,     -- copy of the reported text at report time (evidence survives deletion)
  status           public.report_status not null default 'open',
  resolved_by      uuid references public.profiles (id) on delete set null,
  resolved_at      timestamptz,
  resolution_note  text,
  created_at       timestamptz not null default now(),
  unique (reporter_id, target_type, target_id)
);
create index reports_queue on public.reports (status, created_at);
create index reports_target on public.reports (target_type, target_id);

-- ---------------------------------------------------------------------------
-- Moderation actions = the audit log for every staff action.
-- ---------------------------------------------------------------------------
create table public.moderation_actions (
  id             uuid primary key default gen_random_uuid(),
  moderator_id   uuid references public.profiles (id) on delete set null,  -- null = automated system
  action         text not null check (action in (
                   'remove_content', 'restore_content', 'auto_review', 'auto_block',
                   'suspend', 'ban', 'reinstate', 'warn',
                   'dismiss_report', 'verify', 'unverify', 'set_role', 'set_creator',
                   'feature', 'unfeature', 'category_update', 'daily_debate_create',
                   'appeal_resolved')),
  target_type    text,
  target_id      uuid,
  target_user_id uuid references public.profiles (id) on delete set null,
  report_id      uuid references public.reports (id) on delete set null,
  reason         text,
  metadata       jsonb not null default '{}'::jsonb,
  created_at     timestamptz not null default now()
);
create index moderation_actions_recent on public.moderation_actions (created_at desc);
create index moderation_actions_user on public.moderation_actions (target_user_id, created_at desc);

create table public.appeals (
  id                   uuid primary key default gen_random_uuid(),
  user_id              uuid not null references public.profiles (id) on delete cascade,
  moderation_action_id uuid references public.moderation_actions (id) on delete set null,
  message              text not null check (char_length(btrim(message)) between 10 and 2000),
  status               text not null default 'open' check (status in ('open', 'upheld', 'overturned')),
  resolved_by          uuid references public.profiles (id) on delete set null,
  resolved_at          timestamptz,
  created_at           timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Reputation (recomputed periodically; formula lives in one function so it
-- can evolve). Deliberately NOT based on follower count or post volume.
-- ---------------------------------------------------------------------------
create table public.user_reputation (
  user_id             uuid primary key references public.profiles (id) on delete cascade,
  score               integer not null default 0,
  take_quality        double precision not null default 0,
  comment_quality     double precision not null default 0,
  ratings_received    integer not null default 0,
  battles_won         integer not null default 0,
  active_days_30      integer not null default 0,
  updated_at          timestamptz not null default now()
);

create or replace function private.recompute_reputation(p_user uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_quality double precision;
  v_ratings integer;
  v_comment_q double precision;
  v_wins integer;
  v_days integer;
  v_score integer;
begin
  -- Average Bayesian quality of public AND anonymous takes (anonymous still
  -- counts toward internal reputation but is never attributed publicly).
  select coalesce(avg(s.quality_score) filter (where s.rating_count >= 3), 0),
         coalesce(sum(s.rating_count), 0)
    into v_quality, v_ratings
    from public.posts p join public.post_stats s on s.post_id = p.id
   where p.author_id = p_user and p.deleted_at is null and p.moderation_status = 'published';

  select coalesce(avg(least(c.top_score, 20)), 0) into v_comment_q
    from public.comments c
   where c.author_id = p_user and c.deleted_at is null and c.moderation_status = 'published';

  select count(*) into v_wins
    from public.battles b join public.battle_participants bp
      on bp.battle_id = b.id and bp.side = b.winner_side
   where bp.user_id = p_user and b.status = 'closed';

  select count(distinct date_trunc('day', created_at)) into v_days
    from (select created_at from public.posts where author_id = p_user and created_at > now() - interval '30 days'
          union all
          select created_at from public.comments where author_id = p_user and created_at > now() - interval '30 days'
          union all
          select created_at from public.post_ratings where user_id = p_user and created_at > now() - interval '30 days') a;

  -- Quality dominates; volume is log-damped so spam doesn't pay.
  v_score := round(
      greatest(v_quality - 2.5, 0) * 200            -- strong takes
    + ln(1 + v_ratings) * 25                         -- reach, heavily damped
    + least(v_comment_q, 10) * 15                    -- thoughtful comments
    + v_wins * 40                                    -- debate wins
    + v_days * 5                                     -- consistency
  );

  insert into public.user_reputation as r
    (user_id, score, take_quality, comment_quality, ratings_received, battles_won, active_days_30, updated_at)
  values (p_user, v_score, v_quality, v_comment_q, v_ratings, v_wins, v_days, now())
  on conflict (user_id) do update
    set score = excluded.score, take_quality = excluded.take_quality,
        comment_quality = excluded.comment_quality, ratings_received = excluded.ratings_received,
        battles_won = excluded.battles_won, active_days_30 = excluded.active_days_30,
        updated_at = now();
end $$;

-- ---------------------------------------------------------------------------
-- Analytics events (first-party, privacy-respecting).
-- If the user opted out, events are dropped server-side.
-- ---------------------------------------------------------------------------
create table public.analytics_events (
  id          bigint generated always as identity primary key,
  user_id     uuid references public.profiles (id) on delete set null,
  event_name  text not null check (event_name ~ '^[a-z_]{2,48}$'),
  properties  jsonb not null default '{}'::jsonb,
  session_id  uuid,
  platform    text,
  app_version text,
  created_at  timestamptz not null default now()
);
create index analytics_events_time on public.analytics_events (created_at desc);
create index analytics_events_user_time on public.analytics_events (user_id, created_at desc);
create index analytics_events_name_time on public.analytics_events (event_name, created_at desc);
