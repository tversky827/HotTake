-- =============================================================================
-- HOT TAKE — 0300 Social graph, safety primitives, rate limiting
-- =============================================================================

-- ---------------------------------------------------------------------------
-- follows
-- ---------------------------------------------------------------------------
create table public.follows (
  follower_id  uuid not null references public.profiles (id) on delete cascade,
  following_id uuid not null references public.profiles (id) on delete cascade,
  created_at   timestamptz not null default now(),
  primary key (follower_id, following_id),
  constraint no_self_follow check (follower_id <> following_id)
);
create index follows_following on public.follows (following_id, created_at desc);

-- ---------------------------------------------------------------------------
-- blocks / mutes
-- Block: neither party can interact with the other's public identity.
-- Mute: blocker simply stops seeing the muted user's public content.
-- ---------------------------------------------------------------------------
create table public.blocks (
  blocker_id uuid not null references public.profiles (id) on delete cascade,
  blocked_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  constraint no_self_block check (blocker_id <> blocked_id)
);
create index blocks_blocked on public.blocks (blocked_id);

create table public.mutes (
  muter_id   uuid not null references public.profiles (id) on delete cascade,
  muted_id   uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (muter_id, muted_id),
  constraint no_self_mute check (muter_id <> muted_id)
);

-- True if either user has blocked the other.
create or replace function private.is_blocked_between(a uuid, b uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select a is not null and b is not null and exists (
    select 1 from public.blocks
    where (blocker_id = a and blocked_id = b) or (blocker_id = b and blocked_id = a)
  );
$$;

-- ---------------------------------------------------------------------------
-- Rate limiting
-- A sliding-window counter per (user, action). Limits are configurable data.
-- ---------------------------------------------------------------------------
create table public.rate_limit_config (
  action          text primary key,
  max_count       integer not null check (max_count > 0),
  window_seconds  integer not null check (window_seconds > 0),
  -- Tighter limit for accounts younger than 24h (anti-bot / anti-spam)
  new_account_max integer check (new_account_max > 0)
);

insert into public.rate_limit_config (action, max_count, window_seconds, new_account_max) values
  ('post',      10,   3600, 3),
  ('challenge', 10,   3600, 3),
  ('comment',   60,   3600, 20),
  ('rating',    300,  3600, 100),
  ('follow',    100,  3600, 30),
  ('report',    20,   3600, 10),
  ('battle',    5,    86400, 1),
  ('battle_vote', 200, 3600, 60),
  ('reaction',  300,  3600, 100),
  ('username_change', 2, 2592000, 2);

create table public.rate_limit_events (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  action     text not null,
  created_at timestamptz not null default now()
);
create index rate_limit_events_lookup on public.rate_limit_events (user_id, action, created_at desc);

create or replace function private.check_rate_limit(p_user uuid, p_action text)
returns void language plpgsql security definer set search_path = public as $$
declare
  cfg     public.rate_limit_config;
  v_count integer;
  v_max   integer;
  v_new   boolean;
begin
  select * into cfg from public.rate_limit_config where action = p_action;
  if not found then
    return;                                   -- unknown action: no limit configured
  end if;

  select created_at > now() - interval '24 hours' into v_new
  from public.profiles where id = p_user;

  v_max := case when v_new and cfg.new_account_max is not null
                then cfg.new_account_max else cfg.max_count end;

  select count(*) into v_count
  from public.rate_limit_events
  where user_id = p_user and action = p_action
    and created_at > now() - make_interval(secs => cfg.window_seconds);

  if v_count >= v_max then
    perform private.fail('rate_limited', 'Slow down — you''re doing that too often. Try again later.');
  end if;

  insert into public.rate_limit_events (user_id, action) values (p_user, p_action);
end $$;

-- ---------------------------------------------------------------------------
-- Automated pre-publication content check.
-- Returns: 'block' | 'review' | 'ok'. Text matching a severity-3 term is
-- rejected outright; severity 1–2 is published but flagged for review.
-- Designed to be replaced/augmented by an Edge Function calling a
-- moderation model later (see supabase/functions/moderate-content).
-- ---------------------------------------------------------------------------
create or replace function private.content_check(p_text text)
returns text language plpgsql stable security definer set search_path = public as $$
declare
  v text := lower(coalesce(p_text, ''));
  v_max smallint;
begin
  select max(severity) into v_max from public.blocked_terms where position(term in v) > 0;
  if v_max = 3 then return 'block'; end if;
  if v_max is not null and v_max >= 1 then return 'review'; end if;
  -- crude spam heuristics: many links, or a single char repeated a lot
  if (select count(*) from regexp_matches(v, 'https?://', 'g')) > 3 then return 'review'; end if;
  if v ~ '(.)\1{24,}' then return 'review'; end if;
  return 'ok';
end $$;

-- ---------------------------------------------------------------------------
-- Ban-evasion support: hashed device identifiers seen per account.
-- The client sends a per-install random id (never IDFA); we store a salted
-- hash only. Staff can see when a new account shares a device with a banned one.
-- ---------------------------------------------------------------------------
create table public.account_devices (
  user_id     uuid not null references public.profiles (id) on delete cascade,
  device_hash text not null,
  first_seen  timestamptz not null default now(),
  last_seen   timestamptz not null default now(),
  primary key (user_id, device_hash)
);
create index account_devices_hash on public.account_devices (device_hash);
