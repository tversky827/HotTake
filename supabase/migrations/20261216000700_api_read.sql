-- =============================================================================
-- HOT TAKE — 0700 Read API
--
-- All client reads of content go through these SECURITY DEFINER functions.
-- The single source of truth for "what a viewer may see about a post" is
-- private.post_cards — a view in the private schema (not exposed to clients)
-- that:
--   * hides deleted, removed and under-review posts (except to their author),
--   * hides content from banned accounts,
--   * applies the viewer's blocks and mutes to PUBLIC identities only,
--   * NEVER returns author identity for anonymous posts — not even to the
--     author (they get `is_mine = true` instead).
-- =============================================================================

create type public.post_card as (
  id                  uuid,
  kind                public.post_kind,
  parent_post_id      uuid,
  parent_body         text,
  category_id         smallint,
  category_slug       text,
  category_name       text,
  body                text,
  is_anonymous        boolean,
  image_path          text,
  link_url            text,
  is_sponsored        boolean,
  moderation_status   public.moderation_status,
  created_at          timestamptz,
  author_id           uuid,
  author_username     text,
  author_display_name text,
  author_avatar_path  text,
  author_is_verified  boolean,
  is_mine             boolean,
  rating_count        integer,
  avg_rating          numeric,
  r1 integer, r2 integer, r3 integer, r4 integer, r5 integer,
  comment_count       integer,
  challenge_count     integer,
  share_count         integer,
  controversy         double precision,
  my_rating           smallint,
  cursor_score        double precision
);

create or replace view private.post_cards as
select
  p.id,
  p.kind,
  p.parent_post_id,
  case when pp.deleted_at is null and pp.moderation_status = 'published' then left(pp.body, 280) end as parent_body,
  p.category_id,
  c.slug  as category_slug,
  c.name  as category_name,
  p.body,
  p.is_anonymous,
  p.image_path,
  p.link_url,
  p.is_sponsored,
  p.moderation_status,
  p.created_at,
  case when p.is_anonymous then null else p.author_id end           as author_id,
  case when p.is_anonymous then null else a.username::text end      as author_username,
  case when p.is_anonymous then null else a.display_name end        as author_display_name,
  case when p.is_anonymous then null else a.avatar_path end         as author_avatar_path,
  case when p.is_anonymous then false else a.is_verified end        as author_is_verified,
  coalesce(p.author_id = auth.uid(), false)                        as is_mine,
  s.rating_count,
  round(s.avg_rating, 2)                                            as avg_rating,
  s.r1, s.r2, s.r3, s.r4, s.r5,
  s.comment_count,
  s.challenge_count,
  s.share_count,
  case when s.rating_count >= private.config_int('min_ratings_for_controversy', 10)
       then round(s.controversy::numeric, 3)::double precision end  as controversy,
  r.value                                                           as my_rating,
  -- private columns used by feed functions for ranking/filters; stripped
  -- before returning to clients (see private.to_card)
  p.author_id   as _author_id,
  s.hot_score   as _hot_score,
  s.quality_score as _quality,
  s.controversy as _controversy,
  p.deleted_at  as _deleted_at
from public.posts p
join public.profiles a     on a.id = p.author_id
join public.categories c   on c.id = p.category_id
join public.post_stats s   on s.post_id = p.id
left join public.posts pp  on pp.id = p.parent_post_id
left join public.post_ratings r on r.post_id = p.id and r.user_id = auth.uid()
where p.deleted_at is null
  and a.status not in ('banned', 'deleted')
  and (p.moderation_status = 'published' or p.author_id = auth.uid())
  -- blocks/mutes only ever apply to PUBLIC identities (see ARCHITECTURE.md:
  -- filtering anonymous posts by author would let a viewer unmask them by
  -- blocking accounts one at a time)
  and (p.is_anonymous or not private.is_blocked_between(auth.uid(), p.author_id))
  and (p.is_anonymous or not exists (
        select 1 from public.mutes m where m.muter_id = auth.uid() and m.muted_id = p.author_id));

revoke all on private.post_cards from public, anon, authenticated;

-- Helper to project a private.post_cards row into the public composite type
-- with a cursor score (drops all underscore-prefixed private columns).
create or replace function private.to_card(v private.post_cards, p_score double precision)
returns public.post_card language sql immutable as $$
  select row(
    v.id, v.kind, v.parent_post_id, v.parent_body, v.category_id, v.category_slug, v.category_name,
    v.body, v.is_anonymous, v.image_path, v.link_url, v.is_sponsored, v.moderation_status, v.created_at,
    v.author_id, v.author_username, v.author_display_name, v.author_avatar_path, v.author_is_verified,
    v.is_mine, v.rating_count, v.avg_rating, v.r1, v.r2, v.r3, v.r4, v.r5,
    v.comment_count, v.challenge_count, v.share_count, v.controversy, v.my_rating, p_score
  )::public.post_card;
$$;

-- ---------------------------------------------------------------------------
-- Feeds. Keyset pagination on (cursor_score, id): pass the last row's
-- cursor_score and id to get the next page. Clients de-duplicate by id
-- because live engagement can move a post between pages.
--   for_you   : hot score + interest boost + followed-author boost − already-rated
--   trending  : hot score
--   following : newest public takes from followed accounts (never anonymous)
--   latest    : newest
-- ---------------------------------------------------------------------------
create or replace function public.get_feed(
  p_feed text default 'for_you',
  p_cursor_score double precision default null,
  p_cursor_id uuid default null,
  p_limit integer default 20
) returns setof public.post_card
language plpgsql stable security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_limit integer := least(greatest(coalesce(p_limit, 20), 1), 50);
begin
  if p_feed = 'latest' then
    return query
      select (private.to_card(v, extract(epoch from v.created_at)::double precision)).*
        from private.post_cards v
       where (p_cursor_score is null
              or (extract(epoch from v.created_at)::double precision, v.id) < (p_cursor_score, p_cursor_id))
       order by extract(epoch from v.created_at)::double precision desc, v.id desc
       limit v_limit;

  elsif p_feed = 'trending' then
    return query
      select (private.to_card(v, v._hot_score)).*
        from private.post_cards v
       where v.created_at > now() - interval '7 days'
         and (p_cursor_score is null or (v._hot_score, v.id) < (p_cursor_score, p_cursor_id))
       order by v._hot_score desc, v.id desc
       limit v_limit;

  elsif p_feed = 'following' then
    if v_uid is null then return; end if;
    return query
      select (private.to_card(v, extract(epoch from v.created_at)::double precision)).*
        from private.post_cards v
       where not v.is_anonymous
         and v._author_id in (select following_id from public.follows where follower_id = v_uid)
         and (p_cursor_score is null
              or (extract(epoch from v.created_at)::double precision, v.id) < (p_cursor_score, p_cursor_id))
       order by extract(epoch from v.created_at)::double precision desc, v.id desc
       limit v_limit;

  else -- for_you
    return query
      with scored as (
        select v,
               v._hot_score
               + case when ui.category_id is not null then 0.8 else 0 end
               + case when not v.is_anonymous and f.following_id is not null then 1.0 else 0 end
               - case when v.my_rating is not null then 0.6 else 0 end
               - case when v.is_mine then 0.4 else 0 end as score
          from private.post_cards v
          left join public.user_interests ui on ui.user_id = v_uid and ui.category_id = v.category_id
          left join public.follows f on f.follower_id = v_uid and f.following_id = v._author_id
         where v.created_at > now() - interval '14 days'
      )
      select (private.to_card(scored.v, scored.score)).*
        from scored
       where p_cursor_score is null or (scored.score, (scored.v).id) < (p_cursor_score, p_cursor_id)
       order by scored.score desc, (scored.v).id desc
       limit v_limit;
  end if;
end $$;

-- Discover lists. Same cursor contract as get_feed.
create or replace function public.get_discover(
  p_list text,
  p_category_id smallint default null,
  p_cursor_score double precision default null,
  p_cursor_id uuid default null,
  p_limit integer default 20
) returns setof public.post_card
language plpgsql stable security definer set search_path = public as $$
declare
  v_limit integer := least(greatest(coalesce(p_limit, 20), 1), 50);
  v_min integer;
begin
  if p_list = 'controversial' then
    v_min := private.config_int('min_ratings_for_controversy', 10);
    return query
      select (private.to_card(v, v._controversy)).*
        from private.post_cards v
       where v.rating_count >= v_min
         and (p_category_id is null or v.category_id = p_category_id)
         and (p_cursor_score is null or (v._controversy, v.id) < (p_cursor_score, p_cursor_id))
       order by v._controversy desc, v.id desc
       limit v_limit;
  elsif p_list = 'top_rated' then
    v_min := private.config_int('min_ratings_for_top_rated', 10);
    return query
      select (private.to_card(v, v._quality)).*
        from private.post_cards v
       where v.rating_count >= v_min
         and (p_category_id is null or v.category_id = p_category_id)
         and (p_cursor_score is null or (v._quality, v.id) < (p_cursor_score, p_cursor_id))
       order by v._quality desc, v.id desc
       limit v_limit;
  elsif p_list = 'newest' then
    return query
      select (private.to_card(v, extract(epoch from v.created_at)::double precision)).*
        from private.post_cards v
       where (p_category_id is null or v.category_id = p_category_id)
         and (p_cursor_score is null
              or (extract(epoch from v.created_at)::double precision, v.id) < (p_cursor_score, p_cursor_id))
       order by extract(epoch from v.created_at)::double precision desc, v.id desc
       limit v_limit;
  else -- trending
    return query
      select (private.to_card(v, v._hot_score)).*
        from private.post_cards v
       where v.created_at > now() - interval '7 days'
         and (p_category_id is null or v.category_id = p_category_id)
         and (p_cursor_score is null or (v._hot_score, v.id) < (p_cursor_score, p_cursor_id))
       order by v._hot_score desc, v.id desc
       limit v_limit;
  end if;
end $$;

create or replace function public.get_post(p_post_id uuid)
returns public.post_card
language sql stable security definer set search_path = public as $$
  select (private.to_card(v, 0)).* from private.post_cards v where v.id = p_post_id;
$$;

-- Challenges to a post, best first.
create or replace function public.get_challenges(
  p_post_id uuid,
  p_cursor_score double precision default null,
  p_cursor_id uuid default null,
  p_limit integer default 20
) returns setof public.post_card
language sql stable security definer set search_path = public as $$
  select (private.to_card(v, v._quality)).*
    from private.post_cards v
   where v.parent_post_id = p_post_id and v.kind = 'challenge'
     and (p_cursor_score is null or (v._quality, v.id) < (p_cursor_score, p_cursor_id))
   order by v._quality desc, v.id desc
   limit least(greatest(coalesce(p_limit, 20), 1), 50);
$$;

-- A user's PUBLIC posts. Anonymous posts are only included when the viewer
-- is the owner AND explicitly asks for them (private "My anonymous takes").
create or replace function public.get_user_posts(
  p_user_id uuid,
  p_kind public.post_kind default 'take',
  p_include_anonymous boolean default false,
  p_cursor_score double precision default null,
  p_cursor_id uuid default null,
  p_limit integer default 20
) returns setof public.post_card
language plpgsql stable security definer set search_path = public as $$
begin
  if p_include_anonymous and p_user_id = auth.uid() then
    return query
      select (private.to_card(v, extract(epoch from v.created_at)::double precision)).*
        from private.post_cards v
       where v._author_id = p_user_id and v.kind = p_kind and v.is_anonymous
         and (p_cursor_score is null
              or (extract(epoch from v.created_at)::double precision, v.id) < (p_cursor_score, p_cursor_id))
       order by extract(epoch from v.created_at)::double precision desc, v.id desc
       limit least(greatest(coalesce(p_limit, 20), 1), 50);
  else
    return query
      select (private.to_card(v, extract(epoch from v.created_at)::double precision)).*
        from private.post_cards v
       where v.author_id = p_user_id and v.kind = p_kind and not v.is_anonymous
         and (p_cursor_score is null
              or (extract(epoch from v.created_at)::double precision, v.id) < (p_cursor_score, p_cursor_id))
       order by extract(epoch from v.created_at)::double precision desc, v.id desc
       limit least(greatest(coalesce(p_limit, 20), 1), 50);
  end if;
end $$;

create or replace function public.search_posts(
  p_query text,
  p_category_id smallint default null,
  p_cursor_score double precision default null,
  p_cursor_id uuid default null,
  p_limit integer default 20
) returns setof public.post_card
language plpgsql stable security definer set search_path = public as $$
declare
  q text := left(btrim(coalesce(p_query, '')), 100);
begin
  if char_length(q) < 2 then return; end if;
  return query
    select (private.to_card(v, x.score)).*
      from private.post_cards v,
           lateral (select (similarity(v.body, q) + v._quality / 50.0)::double precision as score) x
     where v.body ilike '%' || replace(replace(replace(q, '\', '\\'), '%', '\%'), '_', '\_') || '%'
       and (p_category_id is null or v.category_id = p_category_id)
       and (p_cursor_score is null or (x.score, v.id) < (p_cursor_score, p_cursor_id))
     order by x.score desc, v.id desc
     limit least(greatest(coalesce(p_limit, 20), 1), 50);
end $$;

-- ---------------------------------------------------------------------------
-- Profiles
-- ---------------------------------------------------------------------------
create type public.profile_card as (
  id                  uuid,
  username            text,
  display_name        text,
  bio                 text,
  avatar_path         text,
  is_verified         boolean,
  is_creator          boolean,
  created_at          timestamptz,
  follower_count      bigint,
  following_count     bigint,
  take_count          bigint,
  ratings_received    bigint,
  avg_rating_received numeric,
  reputation          integer,
  best_post_id        uuid,
  is_me               boolean,
  i_follow            boolean,
  follows_me          boolean,
  i_blocked           boolean,
  i_muted             boolean
);

-- Public profile. Counts and the "best take" only consider PUBLIC posts so a
-- profile never leaks anything about the user's anonymous activity.
create or replace function private.build_profile_card(p public.profiles)
returns public.profile_card language sql stable security definer set search_path = public as $$
  with pub as (
    select po.id, s.rating_count, s.rating_sum, s.quality_score
      from public.posts po join public.post_stats s on s.post_id = po.id
     where po.author_id = p.id and not po.is_anonymous
       and po.deleted_at is null and po.moderation_status = 'published'
  )
  select row(
    p.id, p.username::text, p.display_name, p.bio, p.avatar_path, p.is_verified, p.is_creator, p.created_at,
    (select count(*) from public.follows where following_id = p.id),
    (select count(*) from public.follows where follower_id = p.id),
    (select count(*) from pub),
    (select coalesce(sum(rating_count), 0) from pub),
    (select round(sum(rating_sum)::numeric / nullif(sum(rating_count), 0), 2) from pub),
    -- public reputation is exposed as a single number only
    coalesce((select score from public.user_reputation where user_id = p.id), 0),
    (select id from pub where rating_count >= 5 order by quality_score desc, rating_count desc limit 1),
    p.id = auth.uid(),
    exists (select 1 from public.follows where follower_id = auth.uid() and following_id = p.id),
    exists (select 1 from public.follows where follower_id = p.id and following_id = auth.uid()),
    exists (select 1 from public.blocks where blocker_id = auth.uid() and blocked_id = p.id),
    exists (select 1 from public.mutes where muter_id = auth.uid() and muted_id = p.id)
  )::public.profile_card;
$$;

create or replace function public.get_profile(p_username text default null, p_user_id uuid default null)
returns public.profile_card
language plpgsql stable security definer set search_path = public as $$
declare
  p public.profiles;
begin
  select * into p from public.profiles
   where (p_user_id is not null and id = p_user_id)
      or (p_user_id is null and username = p_username::citext)
   limit 1;
  if not found or p.status in ('banned', 'deleted') or p.username is null then
    return null;
  end if;
  -- Someone who blocked the viewer appears not to exist.
  if exists (select 1 from public.blocks where blocker_id = p.id and blocked_id = auth.uid()) then
    return null;
  end if;
  return private.build_profile_card(p);
end $$;

create or replace function public.search_users(p_query text, p_limit integer default 20, p_offset integer default 0)
returns table (id uuid, username text, display_name text, avatar_path text, is_verified boolean)
language sql stable security definer set search_path = public as $$
  select p.id, p.username::text, p.display_name, p.avatar_path, p.is_verified
    from public.profiles p
   where char_length(btrim(coalesce(p_query, ''))) >= 1
     and p.username is not null
     and p.status not in ('banned', 'deleted')
     and not exists (select 1 from public.blocks b where b.blocker_id = p.id and b.blocked_id = auth.uid())
     and (p.username::text ilike replace(lower(btrim(p_query)), '@', '') || '%'
          or p.display_name ilike '%' || btrim(p_query) || '%')
   order by (p.username::text = replace(lower(btrim(p_query)), '@', '')) desc,
            p.is_verified desc,
            similarity(p.username::text, lower(btrim(p_query))) desc,
            p.username
   limit least(greatest(coalesce(p_limit, 20), 1), 50)
  offset greatest(coalesce(p_offset, 0), 0);
$$;

create or replace function public.get_follow_list(
  p_user_id uuid, p_direction text default 'followers', p_limit integer default 30, p_before timestamptz default null
) returns table (id uuid, username text, display_name text, avatar_path text, is_verified boolean, followed_at timestamptz)
language sql stable security definer set search_path = public as $$
  select p.id, p.username::text, p.display_name, p.avatar_path, p.is_verified, f.created_at
    from public.follows f
    join public.profiles p on p.id = case when p_direction = 'following' then f.following_id else f.follower_id end
   where (case when p_direction = 'following' then f.follower_id else f.following_id end) = p_user_id
     and p.status not in ('banned', 'deleted')
     and (p_before is null or f.created_at < p_before)
   order by f.created_at desc
   limit least(greatest(coalesce(p_limit, 30), 1), 100);
$$;

create or replace function public.get_categories()
returns table (id smallint, slug text, name text, emoji text, sort_order smallint)
language sql stable security definer set search_path = public as $$
  select id, slug, name, emoji, sort_order from public.categories where is_active order by sort_order, name;
$$;

-- Categories ranked by activity in the last 48h.
create or replace function public.get_trending_categories(p_limit integer default 8)
returns table (id smallint, slug text, name text, post_count bigint, engagement bigint)
language sql stable security definer set search_path = public as $$
  select c.id, c.slug, c.name, count(p.id),
         coalesce(sum(s.rating_count + s.comment_count * 2 + s.challenge_count * 3), 0)
    from public.categories c
    join public.posts p on p.category_id = c.id
                       and p.created_at > now() - interval '48 hours'
                       and p.deleted_at is null and p.moderation_status = 'published'
    join public.post_stats s on s.post_id = p.id
   where c.is_active
   group by c.id
   order by 5 desc, 4 desc
   limit least(greatest(coalesce(p_limit, 8), 1), 20);
$$;

-- ---------------------------------------------------------------------------
-- Comments
-- ---------------------------------------------------------------------------
create type public.comment_card as (
  id                  uuid,
  post_id             uuid,
  battle_id           uuid,
  parent_id           uuid,
  depth               smallint,
  body                text,
  is_anonymous        boolean,
  is_deleted          boolean,
  author_id           uuid,
  author_username     text,
  author_display_name text,
  author_avatar_path  text,
  author_is_verified  boolean,
  is_mine             boolean,
  is_op               boolean,
  like_count          integer,
  reply_count         integer,
  liked_by_me         boolean,
  created_at          timestamptz,
  cursor_score        double precision
);

create or replace view private.comment_cards as
select
  c.id, c.post_id, c.battle_id, c.parent_id, c.depth,
  case when c.deleted_at is not null or c.moderation_status = 'removed' then null else c.body end as body,
  c.is_anonymous,
  (c.deleted_at is not null or c.moderation_status = 'removed') as is_deleted,
  case when c.is_anonymous or c.deleted_at is not null then null else c.author_id end            as author_id,
  case when c.is_anonymous or c.deleted_at is not null then null else a.username::text end       as author_username,
  case when c.is_anonymous or c.deleted_at is not null then null else a.display_name end         as author_display_name,
  case when c.is_anonymous or c.deleted_at is not null then null else a.avatar_path end          as author_avatar_path,
  case when c.is_anonymous or c.deleted_at is not null then false else a.is_verified end         as author_is_verified,
  coalesce(c.author_id = auth.uid(), false) as is_mine,
  -- "OP" badge: comment author wrote the post. For anonymous posts this only
  -- reveals that an anonymous comment is from the anonymous OP — by design.
  (p.author_id is not null and c.author_id = p.author_id) as is_op,
  c.like_count, c.reply_count,
  exists (select 1 from public.comment_reactions r where r.comment_id = c.id and r.user_id = auth.uid()) as liked_by_me,
  c.created_at,
  c.top_score as _top_score
from public.comments c
join public.profiles a on a.id = c.author_id
left join public.posts p on p.id = c.post_id
where a.status not in ('banned', 'deleted')
  and (c.moderation_status <> 'under_review' or c.author_id = auth.uid())
  -- deleted comments stay as "[deleted]" placeholders only if they have replies
  and (c.deleted_at is null or c.reply_count > 0)
  -- the viewer never sees comments from accounts in a block relationship or
  -- muted by them. Applied to the comment's real author, but only when that
  -- comment is public (same unmasking argument as posts).
  and (c.is_anonymous or not private.is_blocked_between(auth.uid(), c.author_id))
  and (c.is_anonymous or not exists (select 1 from public.mutes m where m.muter_id = auth.uid() and m.muted_id = c.author_id));

revoke all on private.comment_cards from public, anon, authenticated;

create or replace function private.to_comment_card(v private.comment_cards, p_score double precision)
returns public.comment_card language sql immutable as $$
  select row(v.id, v.post_id, v.battle_id, v.parent_id, v.depth, v.body, v.is_anonymous, v.is_deleted,
             v.author_id, v.author_username, v.author_display_name, v.author_avatar_path, v.author_is_verified,
             v.is_mine, case when v.is_deleted then false else v.is_op end,
             v.like_count, v.reply_count, v.liked_by_me, v.created_at, p_score)::public.comment_card;
$$;

-- Top-level comments for a post OR battle. sort: 'top' | 'newest'
create or replace function public.get_comments(
  p_post_id uuid default null,
  p_battle_id uuid default null,
  p_sort text default 'top',
  p_cursor_score double precision default null,
  p_cursor_id uuid default null,
  p_limit integer default 20
) returns setof public.comment_card
language plpgsql stable security definer set search_path = public as $$
declare
  v_limit integer := least(greatest(coalesce(p_limit, 20), 1), 50);
begin
  if p_post_id is not null and not exists (select 1 from private.post_cards where id = p_post_id) then
    return;
  end if;
  if p_sort = 'newest' then
    return query
      select (private.to_comment_card(v, extract(epoch from v.created_at)::double precision)).*
        from private.comment_cards v
       where v.parent_id is null
         and ((p_post_id is not null and v.post_id = p_post_id) or (p_battle_id is not null and v.battle_id = p_battle_id))
         and (p_cursor_score is null
              or (extract(epoch from v.created_at)::double precision, v.id) < (p_cursor_score, p_cursor_id))
       order by extract(epoch from v.created_at)::double precision desc, v.id desc
       limit v_limit;
  else
    return query
      select (private.to_comment_card(v, v._top_score)).*
        from private.comment_cards v
       where v.parent_id is null
         and ((p_post_id is not null and v.post_id = p_post_id) or (p_battle_id is not null and v.battle_id = p_battle_id))
         and (p_cursor_score is null or (v._top_score, v.id) < (p_cursor_score, p_cursor_id))
       order by v._top_score desc, v.id desc
       limit v_limit;
  end if;
end $$;

-- Replies to a comment, oldest first (reads like a conversation).
create or replace function public.get_replies(
  p_comment_id uuid,
  p_after timestamptz default null,
  p_limit integer default 20
) returns setof public.comment_card
language sql stable security definer set search_path = public as $$
  select (private.to_comment_card(v, extract(epoch from v.created_at)::double precision)).*
    from private.comment_cards v
   where v.parent_id = p_comment_id
     and (p_after is null or v.created_at > p_after)
   order by v.created_at asc, v.id asc
   limit least(greatest(coalesce(p_limit, 20), 1), 50);
$$;

-- ---------------------------------------------------------------------------
-- Notifications (own only). Actor identity was already stripped at write
-- time for anonymous actions; we still re-check here for defense in depth.
-- ---------------------------------------------------------------------------
create or replace function public.get_notifications(p_before timestamptz default null, p_limit integer default 30)
returns table (
  id uuid, type public.notification_type, created_at timestamptz, read_at timestamptz,
  post_id uuid, comment_id uuid, battle_id uuid, data jsonb,
  actor_id uuid, actor_username text, actor_display_name text, actor_avatar_path text,
  post_preview text
)
language sql stable security definer set search_path = public as $$
  select n.id, n.type, n.created_at, n.read_at, n.post_id, n.comment_id, n.battle_id, n.data,
         a.id, a.username::text, a.display_name, a.avatar_path,
         left(p.body, 120)
    from public.notifications n
    left join public.profiles a on a.id = n.actor_id and a.status not in ('banned', 'deleted')
    left join public.posts p on p.id = n.post_id and p.deleted_at is null
   where n.recipient_id = auth.uid()
     and (p_before is null or n.created_at < p_before)
   order by n.created_at desc, n.id desc
   limit least(greatest(coalesce(p_limit, 30), 1), 100);
$$;

create or replace function public.get_unread_notification_count()
returns integer language sql stable security definer set search_path = public as $$
  select count(*)::integer from public.notifications where recipient_id = auth.uid() and read_at is null;
$$;

-- ---------------------------------------------------------------------------
-- Battles
-- ---------------------------------------------------------------------------
create or replace function public.get_battles(
  p_status text default 'active', p_before timestamptz default null, p_limit integer default 20
) returns table (
  id uuid, topic text, status public.battle_status, category_id smallint, created_at timestamptz,
  voting_ends_at timestamptz, votes_a integer, votes_b integer, comment_count integer, winner_side public.battle_side,
  is_sponsored boolean, sponsor_name text,
  a_user_id uuid, a_username text, a_display_name text, a_avatar_path text, a_body text,
  b_user_id uuid, b_username text, b_display_name text, b_avatar_path text, b_body text,
  my_vote public.battle_side
)
language sql stable security definer set search_path = public as $$
  select b.id, b.topic, b.status, b.category_id, b.created_at, b.voting_ends_at, b.votes_a, b.votes_b,
         b.comment_count, b.winner_side, b.is_sponsored, b.sponsor_name,
         pa.user_id, ua.username::text, ua.display_name, ua.avatar_path, pa.body,
         pb.user_id, ub.username::text, ub.display_name, ub.avatar_path, pb.body,
         v.side
    from public.battles b
    left join public.battle_participants pa on pa.battle_id = b.id and pa.side = 'a'
    left join public.profiles ua on ua.id = pa.user_id
    left join public.battle_participants pb on pb.battle_id = b.id and pb.side = 'b'
    left join public.profiles ub on ub.id = pb.user_id
    left join public.battle_votes v on v.battle_id = b.id and v.user_id = auth.uid()
   where b.deleted_at is null and b.moderation_status = 'published'
     and (p_status = 'all'
          or (p_status = 'active' and b.status in ('open', 'voting'))
          or (p_status = 'closed' and b.status = 'closed')
          or (p_status = 'mine' and exists (select 1 from public.battle_participants x
                                             where x.battle_id = b.id and x.user_id = auth.uid())))
     and not private.is_blocked_between(auth.uid(), pa.user_id)
     and (pb.user_id is null or not private.is_blocked_between(auth.uid(), pb.user_id))
     and (p_before is null or b.created_at < p_before)
   order by b.created_at desc
   limit least(greatest(coalesce(p_limit, 20), 1), 50);
$$;

create or replace function public.get_user_battles(p_user_id uuid, p_before timestamptz default null, p_limit integer default 20)
returns setof uuid language sql stable security definer set search_path = public as $$
  select b.id from public.battles b
    join public.battle_participants bp on bp.battle_id = b.id and bp.user_id = p_user_id
   where b.deleted_at is null and b.moderation_status = 'published'
     and (p_before is null or b.created_at < p_before)
   order by b.created_at desc
   limit least(greatest(coalesce(p_limit, 20), 1), 50);
$$;

-- ---------------------------------------------------------------------------
-- Daily debate
-- ---------------------------------------------------------------------------
create or replace function public.get_daily_debate(p_date date default null)
returns table (
  id uuid, debate_date date, question text, description text, category_id smallint,
  is_sponsored boolean, sponsor_name text,
  agree_count bigint, disagree_count bigint, nuanced_count bigint, my_post_id uuid
)
language sql stable security definer set search_path = public as $$
  select d.id, d.debate_date, d.question, d.description, d.category_id, d.is_sponsored, d.sponsor_name,
         count(*) filter (where s.stance = 'agree'),
         count(*) filter (where s.stance = 'disagree'),
         count(*) filter (where s.stance = 'nuanced'),
         max(s.post_id::text) filter (where s.user_id = auth.uid())::uuid
    from public.daily_debates d
    left join public.daily_debate_submissions s on s.debate_id = d.id
   where d.debate_date = coalesce(p_date, (now() at time zone 'utc')::date)
   group by d.id;
$$;

create or replace function public.get_daily_debate_posts(
  p_debate_id uuid, p_stance text default null,
  p_cursor_score double precision default null, p_cursor_id uuid default null, p_limit integer default 20
) returns setof public.post_card
language sql stable security definer set search_path = public as $$
  select (private.to_card(v, v._quality)).*
    from private.post_cards v
    join public.daily_debate_submissions s on s.post_id = v.id
   where s.debate_id = p_debate_id
     and (p_stance is null or s.stance = p_stance)
     and (p_cursor_score is null or (v._quality, v.id) < (p_cursor_score, p_cursor_id))
   order by v._quality desc, v.id desc
   limit least(greatest(coalesce(p_limit, 20), 1), 50);
$$;

-- ---------------------------------------------------------------------------
-- Leaderboards
-- ---------------------------------------------------------------------------
create or replace function public.get_leaderboard(p_board text default 'takes', p_period text default 'weekly', p_limit integer default 25)
returns table (rank bigint, user_id uuid, username text, display_name text, avatar_path text, is_verified boolean,
               post_id uuid, value double precision, label text)
language plpgsql stable security definer set search_path = public as $$
declare
  v_since timestamptz := case p_period when 'daily' then now() - interval '1 day'
                                       when 'weekly' then now() - interval '7 days'
                                       else '-infinity'::timestamptz end;
  v_limit integer := least(greatest(coalesce(p_limit, 25), 1), 100);
begin
  if p_board = 'takes' then
    -- Highest-rated PUBLIC takes (anonymous takes are listed without author)
    return query
      select row_number() over (order by v._quality desc), v.author_id, v.author_username, v.author_display_name,
             v.author_avatar_path, v.author_is_verified, v.id, v._quality, left(v.body, 140)
        from private.post_cards v
       where v.created_at >= v_since and v.rating_count >= private.config_int('min_ratings_for_top_rated', 10)
       order by v._quality desc
       limit v_limit;
  elsif p_board = 'debaters' then
    -- Best average comment top_score with a minimum volume (public comments only)
    return query
      select row_number() over (order by avg(c.top_score) desc), p.id, p.username::text, p.display_name,
             p.avatar_path, p.is_verified, null::uuid, avg(c.top_score)::double precision, null::text
        from public.comments c join public.profiles p on p.id = c.author_id
       where c.created_at >= v_since and not c.is_anonymous and c.deleted_at is null
         and c.moderation_status = 'published' and p.status = 'active'
       group by p.id
      having count(*) >= 3
       order by avg(c.top_score) desc
       limit v_limit;
  elsif p_board = 'battles' then
    return query
      select row_number() over (order by count(*) desc), p.id, p.username::text, p.display_name,
             p.avatar_path, p.is_verified, null::uuid, count(*)::double precision, null::text
        from public.battles b
        join public.battle_participants bp on bp.battle_id = b.id and bp.side = b.winner_side
        join public.profiles p on p.id = bp.user_id
       where b.status = 'closed' and b.updated_at >= v_since and p.status = 'active'
       group by p.id
       order by count(*) desc
       limit v_limit;
  elsif p_board = 'creators' then
    return query
      select row_number() over (order by coalesce(r.score, 0) desc), p.id, p.username::text, p.display_name,
             p.avatar_path, p.is_verified, null::uuid, coalesce(r.score, 0)::double precision, null::text
        from public.profiles p left join public.user_reputation r on r.user_id = p.id
       where p.is_creator and p.status = 'active'
       order by coalesce(r.score, 0) desc
       limit v_limit;
  else -- 'active': most active by public activity
    return query
      select row_number() over (order by count(*) desc), p.id, p.username::text, p.display_name,
             p.avatar_path, p.is_verified, null::uuid, count(*)::double precision, null::text
        from (select author_id as uid from public.posts where not is_anonymous and created_at >= v_since and deleted_at is null
              union all
              select author_id from public.comments where not is_anonymous and created_at >= v_since and deleted_at is null) a
        join public.profiles p on p.id = a.uid
       where p.status = 'active'
       group by p.id
       order by count(*) desc
       limit v_limit;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- My account (private data for the signed-in user only)
-- ---------------------------------------------------------------------------
create or replace function public.get_my_account()
returns table (
  id uuid, username text, display_name text, bio text, avatar_path text,
  role public.user_role, status public.account_status, suspended_until timestamptz,
  is_verified boolean, is_creator boolean, onboarded_at timestamptz, username_changed_at timestamptz,
  interests smallint[]
)
language sql stable security definer set search_path = public as $$
  select p.id, p.username::text, p.display_name, p.bio, p.avatar_path, p.role, p.status, p.suspended_until,
         p.is_verified, p.is_creator, p.onboarded_at, p.username_changed_at,
         coalesce(array(select category_id from public.user_interests where user_id = p.id order by category_id), '{}')
    from public.profiles p where p.id = auth.uid();
$$;

create or replace function public.get_blocked_users()
returns table (id uuid, username text, display_name text, avatar_path text, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select p.id, p.username::text, p.display_name, p.avatar_path, b.created_at
    from public.blocks b join public.profiles p on p.id = b.blocked_id
   where b.blocker_id = auth.uid() order by b.created_at desc;
$$;

create or replace function public.get_muted_users()
returns table (id uuid, username text, display_name text, avatar_path text, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select p.id, p.username::text, p.display_name, p.avatar_path, m.created_at
    from public.mutes m join public.profiles p on p.id = m.muted_id
   where m.muter_id = auth.uid() order by m.created_at desc;
$$;

create or replace function public.check_username(p_username text)
returns text language plpgsql stable security definer set search_path = public as $$
declare
  v_problem text := private.username_problem(p_username);
begin
  if v_problem is not null then return v_problem; end if;
  if exists (select 1 from public.profiles where username = lower(p_username)::citext and id <> coalesce(auth.uid(), '00000000-0000-0000-0000-000000000000')) then
    return 'taken';
  end if;
  return 'available';
end $$;
