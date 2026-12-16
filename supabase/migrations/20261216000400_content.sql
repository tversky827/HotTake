-- =============================================================================
-- HOT TAKE — 0400 Content: posts (takes + challenges), ratings, comments
--
-- Design notes
--   * A challenge IS a post (kind = 'challenge', parent_post_id = original).
--     This gives challenges ratings, comments, sharing, reporting and
--     moderation for free and keeps one code path to secure. This replaces the
--     separate `challenges` / `challenge_ratings` tables from the brief.
--   * posts.author_id is ALWAYS set (anonymous posts still belong to an
--     account). Clients can never select from `posts` directly; they read the
--     `api_posts` view which nulls the author for anonymous posts.
--   * Posts are not editable after publishing (protects rating integrity).
--     Authors may delete.
-- =============================================================================

create table public.app_config (
  key        text primary key,
  value      jsonb not null,
  updated_at timestamptz not null default now()
);

insert into public.app_config (key, value) values
  ('max_post_length', '500'),
  ('max_comment_length', '1000'),
  ('min_ratings_for_controversy', '10'),
  ('min_ratings_for_top_rated', '10'),
  ('auto_review_report_threshold', '5'),
  ('max_comment_depth', '2');

create or replace function private.config_int(p_key text, p_default integer)
returns integer language sql stable security definer set search_path = public as $$
  select coalesce((select (value #>> '{}')::integer from public.app_config where key = p_key), p_default);
$$;

-- ---------------------------------------------------------------------------
-- posts
-- ---------------------------------------------------------------------------
create table public.posts (
  id                uuid primary key default gen_random_uuid(),
  author_id         uuid not null references public.profiles (id) on delete cascade,
  kind              public.post_kind not null default 'take',
  parent_post_id    uuid references public.posts (id) on delete cascade,
  category_id       smallint not null references public.categories (id),
  body              text not null,
  is_anonymous      boolean not null default false,
  image_path        text,
  link_url          text,
  moderation_status public.moderation_status not null default 'published',
  moderation_note   text,
  is_sponsored      boolean not null default false,   -- future monetization; always labeled
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  deleted_at        timestamptz,
  constraint body_len check (char_length(btrim(body)) between 1 and 2000),
  constraint challenge_has_parent check (
    (kind = 'challenge' and parent_post_id is not null) or (kind = 'take' and parent_post_id is null)
  ),
  constraint link_format check (link_url is null or (link_url ~* '^https://\S{3,}$' and char_length(link_url) <= 2000))
);

create index posts_latest      on public.posts (created_at desc, id desc) where deleted_at is null and moderation_status = 'published';
create index posts_author      on public.posts (author_id, created_at desc);
create index posts_parent      on public.posts (parent_post_id, created_at desc) where parent_post_id is not null;
create index posts_category    on public.posts (category_id, created_at desc);
create index posts_body_trgm   on public.posts using gin (body gin_trgm_ops);

create trigger posts_touch before update on public.posts
  for each row execute function private.touch_updated_at();

-- ---------------------------------------------------------------------------
-- post_stats: denormalized aggregates maintained by triggers. Never written
-- by clients. Ranking scores are computed here so feeds can use indexes.
-- ---------------------------------------------------------------------------
create table public.post_stats (
  post_id          uuid primary key references public.posts (id) on delete cascade,
  rating_count     integer not null default 0,
  rating_sum       integer not null default 0,
  r1 integer not null default 0,
  r2 integer not null default 0,
  r3 integer not null default 0,
  r4 integer not null default 0,
  r5 integer not null default 0,
  comment_count    integer not null default 0,
  challenge_count  integer not null default 0,
  share_count      integer not null default 0,
  report_count     integer not null default 0,
  avg_rating       numeric(4,3) generated always as
                     (case when rating_count > 0 then rating_sum::numeric / rating_count else null end) stored,
  quality_score    double precision not null default 3,   -- Bayesian average (prior 3.0, weight 5)
  controversy      double precision not null default 0,   -- 0..1, normalized rating variance
  hot_score        double precision not null default 0,   -- time-weighted engagement score
  last_engaged_at  timestamptz not null default now(),
  constraint counts_consistent check (rating_count = r1 + r2 + r3 + r4 + r5)
);

create index post_stats_hot          on public.post_stats (hot_score desc, post_id desc);
create index post_stats_controversy  on public.post_stats (controversy desc, post_id desc) where rating_count >= 10;
create index post_stats_quality      on public.post_stats (quality_score desc, post_id desc) where rating_count >= 10;

-- Pure scoring function (unit-testable). Returns quality, controversy, hot.
--   quality     = (5*3 + sum) / (5 + n)                    — Bayesian average
--   controversy = variance / 4                             — 4 is the max variance on a 1..5 scale
--                 (all ratings split between 1 and 5 => 1.0; unanimous => 0.0)
--   hot         = ln(1 + engagement) + quality & controversy nudges + created_epoch / 45000
--                 (45000s ≈ 12.5h: a post needs ~e× the engagement to beat one 12.5h newer,
--                  so no single post can dominate forever)
create or replace function public.compute_post_scores(
  r1 integer, r2 integer, r3 integer, r4 integer, r5 integer,
  comments integer, challenges integer, shares integer, created timestamptz,
  out quality double precision, out controversy double precision, out hot double precision
) language plpgsql immutable as $$
declare
  n   integer := r1 + r2 + r3 + r4 + r5;
  s   integer := r1 + 2*r2 + 3*r3 + 4*r4 + 5*r5;
  sq  integer := r1 + 4*r2 + 9*r3 + 16*r4 + 25*r5;
  mu  double precision;
  var double precision;
  engagement double precision;
begin
  quality := (15.0 + s) / (5.0 + n);
  if n >= 2 then
    mu  := s::double precision / n;
    var := greatest(sq::double precision / n - mu * mu, 0);
    controversy := least(var / 4.0, 1.0);
  else
    controversy := 0;
  end if;
  engagement := n + 2.0 * comments + 3.0 * challenges + 2.0 * shares;
  hot := ln(1 + engagement)
       + (quality - 3.0) * 0.35
       + case when n >= 10 then controversy * 0.6 else 0 end
       + extract(epoch from created) / 45000.0;
end $$;

create or replace function private.refresh_post_scores(p_post uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  update public.post_stats s
     set quality_score = c.quality,
         controversy   = c.controversy,
         hot_score     = c.hot,
         last_engaged_at = now()
    from (select (public.compute_post_scores(st.r1, st.r2, st.r3, st.r4, st.r5,
                    st.comment_count, st.challenge_count, st.share_count, p.created_at)).*
            from public.post_stats st join public.posts p on p.id = st.post_id
           where st.post_id = p_post) c
   where s.post_id = p_post;
end $$;

create or replace function private.on_post_insert()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.post_stats (post_id) values (new.id);
  perform private.refresh_post_scores(new.id);
  if new.kind = 'challenge' then
    update public.post_stats set challenge_count = challenge_count + 1 where post_id = new.parent_post_id;
    perform private.refresh_post_scores(new.parent_post_id);
  end if;
  return new;
end $$;

create trigger posts_after_insert after insert on public.posts
  for each row execute function private.on_post_insert();

-- ---------------------------------------------------------------------------
-- post_ratings: one active rating per (post, user). Changes are logged.
-- ---------------------------------------------------------------------------
create table public.post_ratings (
  post_id    uuid not null references public.posts (id) on delete cascade,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  value      smallint not null check (value between 1 and 5),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (post_id, user_id)
);
create index post_ratings_user on public.post_ratings (user_id, created_at desc);

-- Append-only audit trail for abuse detection (rating flips, brigading).
create table public.rating_events (
  id         bigint generated always as identity primary key,
  post_id    uuid not null references public.posts (id) on delete cascade,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  old_value  smallint,
  new_value  smallint,
  created_at timestamptz not null default now()
);
create index rating_events_post on public.rating_events (post_id, created_at desc);
create index rating_events_user on public.rating_events (user_id, created_at desc);

create or replace function private.on_rating_change()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_post uuid := coalesce(new.post_id, old.post_id);
begin
  -- cascaded delete of the post itself: nothing to maintain
  if tg_op = 'DELETE' and not exists (select 1 from public.posts where id = v_post) then
    return null;
  end if;
  if tg_op in ('UPDATE', 'DELETE') then
    execute format('update public.post_stats set r%s = r%s - 1, rating_count = rating_count - 1,
                    rating_sum = rating_sum - $1 where post_id = $2', old.value, old.value)
      using old.value, v_post;
  end if;
  if tg_op in ('INSERT', 'UPDATE') then
    execute format('update public.post_stats set r%s = r%s + 1, rating_count = rating_count + 1,
                    rating_sum = rating_sum + $1 where post_id = $2', new.value, new.value)
      using new.value, v_post;
  end if;
  -- skip the audit row when the rater's account is being deleted
  if exists (select 1 from public.profiles where id = coalesce(new.user_id, old.user_id)) then
    insert into public.rating_events (post_id, user_id, old_value, new_value)
    values (v_post, coalesce(new.user_id, old.user_id),
            case when tg_op <> 'INSERT' then old.value end,
            case when tg_op <> 'DELETE' then new.value end);
  end if;
  perform private.refresh_post_scores(v_post);
  return null;
end $$;

create trigger post_ratings_after after insert or update of value or delete on public.post_ratings
  for each row execute function private.on_rating_change();

-- ---------------------------------------------------------------------------
-- comments (threaded; depth 0..max_comment_depth)
-- ---------------------------------------------------------------------------
create table public.comments (
  id                uuid primary key default gen_random_uuid(),
  post_id           uuid references public.posts (id) on delete cascade,
  battle_id         uuid,                                  -- FK added in 0500
  parent_id         uuid references public.comments (id) on delete cascade,
  root_id           uuid references public.comments (id) on delete cascade,
  depth             smallint not null default 0 check (depth between 0 and 5),
  author_id         uuid not null references public.profiles (id) on delete cascade,
  -- When the author of an anonymous post comments on that post, the comment is
  -- shown as "Anonymous (OP)" so it can't be used to unmask the post.
  is_anonymous      boolean not null default false,
  body              text not null,
  like_count        integer not null default 0,
  reply_count       integer not null default 0,
  top_score         double precision not null default 0,
  moderation_status public.moderation_status not null default 'published',
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  deleted_at        timestamptz,
  constraint comment_body_len check (char_length(btrim(body)) between 1 and 2000),
  constraint comment_target check ((post_id is null) <> (battle_id is null))
);

create index comments_post_new on public.comments (post_id, created_at desc) where parent_id is null;
create index comments_post_top on public.comments (post_id, top_score desc, id) where parent_id is null;
create index comments_battle   on public.comments (battle_id, created_at desc) where parent_id is null;
create index comments_parent   on public.comments (parent_id, created_at);
create index comments_author   on public.comments (author_id, created_at desc);

create trigger comments_touch before update on public.comments
  for each row execute function private.touch_updated_at();

create or replace function private.comment_top_score(likes integer, replies integer, body text)
returns double precision language sql immutable as $$
  -- Rewards discussion (replies) and substance (length, capped) over raw likes.
  select likes * 1.0 + replies * 0.75 + least(char_length(body), 400) / 400.0;
$$;

create or replace function private.on_comment_insert()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.post_id is not null then
    update public.post_stats set comment_count = comment_count + 1 where post_id = new.post_id;
    perform private.refresh_post_scores(new.post_id);
  end if;
  if new.parent_id is not null then
    update public.comments
       set reply_count = reply_count + 1,
           top_score = private.comment_top_score(like_count, reply_count + 1, body)
     where id = new.parent_id;
  end if;
  update public.comments set top_score = private.comment_top_score(0, 0, new.body) where id = new.id;
  return null;
end $$;

create trigger comments_after_insert after insert on public.comments
  for each row execute function private.on_comment_insert();

-- ---------------------------------------------------------------------------
-- comment_reactions (likes for now; `kind` allows more later)
-- ---------------------------------------------------------------------------
create table public.comment_reactions (
  comment_id uuid not null references public.comments (id) on delete cascade,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  kind       text not null default 'like' check (kind in ('like')),
  created_at timestamptz not null default now(),
  primary key (comment_id, user_id)
);
create index comment_reactions_user on public.comment_reactions (user_id);

create or replace function private.on_reaction_change()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_delta integer := case when tg_op = 'INSERT' then 1 else -1 end;
  v_id uuid := coalesce(new.comment_id, old.comment_id);
begin
  update public.comments
     set like_count = greatest(like_count + v_delta, 0),
         top_score = private.comment_top_score(greatest(like_count + v_delta, 0), reply_count, body)
   where id = v_id;
  return null;
end $$;

create trigger comment_reactions_after after insert or delete on public.comment_reactions
  for each row execute function private.on_reaction_change();
