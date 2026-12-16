-- =============================================================================
-- HOT TAKE — 0500 Battles, Daily Debates, Featured content
-- =============================================================================

create table public.battles (
  id              uuid primary key default gen_random_uuid(),
  creator_id      uuid not null references public.profiles (id) on delete cascade,
  topic           text not null check (char_length(btrim(topic)) between 5 and 140),
  category_id     smallint references public.categories (id),
  status          public.battle_status not null default 'open',
  -- 'user' now; 'creator' and 'scheduled' are reserved for creator-hosted and
  -- staff-scheduled battles so they can be added without a migration.
  host_type       text not null default 'user' check (host_type in ('user', 'creator', 'scheduled')),
  invited_user_id uuid references public.profiles (id) on delete set null,
  starts_at       timestamptz,
  voting_hours    smallint not null default 24 check (voting_hours between 1 and 168),
  voting_ends_at  timestamptz,
  votes_a         integer not null default 0,
  votes_b         integer not null default 0,
  comment_count   integer not null default 0,
  winner_side     public.battle_side,
  is_sponsored    boolean not null default false,
  sponsor_name    text,
  moderation_status public.moderation_status not null default 'published',
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  deleted_at      timestamptz,
  constraint sponsor_labeled check (not is_sponsored or sponsor_name is not null)
);
create index battles_status on public.battles (status, created_at desc);
create index battles_creator on public.battles (creator_id, created_at desc);

create trigger battles_touch before update on public.battles
  for each row execute function private.touch_updated_at();

alter table public.comments
  add constraint comments_battle_fk foreign key (battle_id) references public.battles (id) on delete cascade;

create table public.battle_participants (
  battle_id  uuid not null references public.battles (id) on delete cascade,
  side       public.battle_side not null,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  body       text not null check (char_length(btrim(body)) between 1 and 500),
  joined_at  timestamptz not null default now(),
  primary key (battle_id, side),
  unique (battle_id, user_id)
);
create index battle_participants_user on public.battle_participants (user_id, joined_at desc);

create table public.battle_votes (
  battle_id  uuid not null references public.battles (id) on delete cascade,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  side       public.battle_side not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (battle_id, user_id)
);

create or replace function private.on_battle_vote()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op in ('UPDATE', 'DELETE') then
    update public.battles
       set votes_a = votes_a - (old.side = 'a')::int,
           votes_b = votes_b - (old.side = 'b')::int
     where id = old.battle_id;
  end if;
  if tg_op in ('INSERT', 'UPDATE') then
    update public.battles
       set votes_a = votes_a + (new.side = 'a')::int,
           votes_b = votes_b + (new.side = 'b')::int
     where id = new.battle_id;
  end if;
  return null;
end $$;

create trigger battle_votes_after after insert or update of side or delete on public.battle_votes
  for each row execute function private.on_battle_vote();

create or replace function private.on_battle_comment()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.battle_id is not null then
    update public.battles set comment_count = comment_count + 1 where id = new.battle_id;
  end if;
  return null;
end $$;

create trigger comments_battle_count after insert on public.comments
  for each row execute function private.on_battle_comment();

-- Closes battles whose voting window has ended and records the winner.
-- Schedule with pg_cron:  select cron.schedule('close-battles', '*/5 * * * *', 'select private.close_due_battles()');
create or replace function private.close_due_battles()
returns integer language plpgsql security definer set search_path = public as $$
declare
  v_count integer;
begin
  with closed as (
    update public.battles
       set status = 'closed',
           winner_side = case when votes_a > votes_b then 'a'::public.battle_side
                              when votes_b > votes_a then 'b'::public.battle_side end
     where status = 'voting' and voting_ends_at <= now()
    returning id
  ) select count(*) into v_count from closed;
  return v_count;
end $$;

-- ---------------------------------------------------------------------------
-- Daily Debate
-- ---------------------------------------------------------------------------
create table public.daily_debates (
  id           uuid primary key default gen_random_uuid(),
  debate_date  date not null unique,
  question     text not null check (char_length(btrim(question)) between 5 and 200),
  description  text,
  category_id  smallint references public.categories (id),
  is_sponsored boolean not null default false,
  sponsor_name text,
  created_by   uuid references public.profiles (id) on delete set null,
  created_at   timestamptz not null default now(),
  constraint dd_sponsor_labeled check (not is_sponsored or sponsor_name is not null)
);

-- A submission is a regular post (so it can be rated, commented, challenged)
-- linked to the day's debate with a stance.
create table public.daily_debate_submissions (
  debate_id  uuid not null references public.daily_debates (id) on delete cascade,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  post_id    uuid not null unique references public.posts (id) on delete cascade,
  stance     text not null check (stance in ('agree', 'disagree', 'nuanced')),
  created_at timestamptz not null default now(),
  primary key (debate_id, user_id)
);

-- ---------------------------------------------------------------------------
-- Featured / sponsored placements (staff-managed)
-- ---------------------------------------------------------------------------
create table public.featured_content (
  id           uuid primary key default gen_random_uuid(),
  target_type  text not null check (target_type in ('post', 'battle', 'daily_debate')),
  target_id    uuid not null,
  placement    text not null default 'discover' check (placement in ('discover', 'feed', 'leaderboard')),
  starts_at    timestamptz not null default now(),
  ends_at      timestamptz,
  is_sponsored boolean not null default false,
  sponsor_name text,
  created_by   uuid references public.profiles (id) on delete set null,
  created_at   timestamptz not null default now(),
  constraint fc_sponsor_labeled check (not is_sponsored or sponsor_name is not null)
);
create index featured_active on public.featured_content (placement, starts_at desc);
