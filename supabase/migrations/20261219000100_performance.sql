-- =============================================================================
-- HOT TAKE — Phase 5: performance fixes found with supabase/scripts/db-perf.sh
-- * Latest/Following feeds ordered by an expression (epoch) couldn't use the
--   (created_at, id) indexes, so every request read every post. They now order
--   by the columns. The cursor is still epoch seconds, so the API is unchanged.
-- * For You scored every post from the last 14 days per request (linear in
--   volume). It now personalises a bounded candidate pool: the 600 hottest recent
--   posts plus up to 200 recent posts from people you follow.
-- * admin_metrics retention used a correlated EXISTS per cohort member.
-- * Indexes for live posts (latest, per author); get_user_posts ordered by columns.
-- * Top Takes leaderboard picks candidates from post_stats before applying the view.
-- * Index for "has staff already restored this?" lookups in apply_ml_moderation.
-- =============================================================================

-- post_cards shows published posts OR the viewer's own under-review posts, so
-- the partial "published only" index can't serve it. Index all live posts.
create index if not exists posts_live_latest on public.posts (created_at desc, id desc) where deleted_at is null;
create index if not exists posts_author_live on public.posts (author_id, kind, created_at desc, id desc) where deleted_at is null;
create index if not exists moderation_actions_target on public.moderation_actions (target_type, target_id, action);
create index if not exists post_stats_recent_hot on public.post_stats (hot_score desc) include (post_id);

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
  v_cursor_ts timestamptz := case when p_cursor_score is not null then to_timestamp(p_cursor_score) end;
begin
  if p_feed = 'latest' then
    return query
      select (private.to_card(v, extract(epoch from v.created_at)::double precision)).*
        from private.post_cards v
       where (v_cursor_ts is null or (v.created_at, v.id) < (v_cursor_ts, p_cursor_id))
       order by v.created_at desc, v.id desc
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
         and (v_cursor_ts is null or (v.created_at, v.id) < (v_cursor_ts, p_cursor_id))
       order by v.created_at desc, v.id desc
       limit v_limit;

  else -- for_you
    return query
      with pool as (
        (select s.post_id from public.post_stats s join public.posts p on p.id = s.post_id
          where p.created_at > now() - interval '14 days' and p.deleted_at is null and p.moderation_status = 'published'
          order by s.hot_score desc limit 600)
        union
        (select p.id from public.posts p
          where v_uid is not null and not p.is_anonymous and p.deleted_at is null and p.moderation_status = 'published'
            and p.created_at > now() - interval '14 days'
            and p.author_id in (select following_id from public.follows where follower_id = v_uid)
          order by p.created_at desc limit 200)
      ),
      scored as (
        select v,
               v._hot_score
               + case when ui.category_id is not null then 0.8 else 0 end
               + case when not v.is_anonymous and f.following_id is not null then 1.0 else 0 end
               - case when v.my_rating is not null then 0.6 else 0 end
               - case when v.is_mine then 0.4 else 0 end as score
          from pool
          join private.post_cards v on v.id = pool.post_id
          left join public.user_interests ui on ui.user_id = v_uid and ui.category_id = v.category_id
          left join public.follows f on f.follower_id = v_uid and f.following_id = v._author_id
      )
      select (private.to_card(scored.v, scored.score)).*
        from scored
       where p_cursor_score is null or (scored.score, (scored.v).id) < (p_cursor_score, p_cursor_id)
       order by scored.score desc, (scored.v).id desc
       limit v_limit;
  end if;
end $$;

create or replace function public.admin_metrics(p_days integer default 30)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v jsonb;
begin
  perform private.require_staff();
  with active as materialized (
    select distinct user_id, date_trunc('day', created_at)::date as d
      from public.analytics_events
     where user_id is not null and created_at > now() - interval '60 days'
  ),
  cohort as (
    select id as user_id, created_at::date as signup from public.profiles
     where created_at > now() - make_interval(days => greatest(p_days, 31) + 30)
  ),
  retention as (
    -- hash joins instead of a correlated EXISTS per cohort member
    select
      avg((a1.user_id is not null)::int) filter (where c.signup <= current_date - 1)  as d1,
      avg((a7.user_id is not null)::int) filter (where c.signup <= current_date - 7)  as d7,
      avg((a30.user_id is not null)::int) filter (where c.signup <= current_date - 30) as d30
    from cohort c
    left join active a1  on a1.user_id  = c.user_id and a1.d  = c.signup + 1
    left join active a7  on a7.user_id  = c.user_id and a7.d  = c.signup + 7
    left join active a30 on a30.user_id = c.user_id and a30.d = c.signup + 30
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

-- Ordered by columns so the per-author index applies (was ordered by an expression).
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
         and (p_cursor_score is null or (v.created_at, v.id) < (to_timestamp(p_cursor_score), p_cursor_id))
       order by v.created_at desc, v.id desc
       limit least(greatest(coalesce(p_limit, 20), 1), 50);
  else
    return query
      select (private.to_card(v, extract(epoch from v.created_at)::double precision)).*
        from private.post_cards v
       -- _author_id (the raw column) so the (author_id, kind, created_at) index applies;
       -- "not is_anonymous" keeps anonymous posts out exactly as before.
       where v._author_id = p_user_id and v.kind = p_kind and not v.is_anonymous
         and (p_cursor_score is null or (v.created_at, v.id) < (to_timestamp(p_cursor_score), p_cursor_id))
       order by v.created_at desc, v.id desc
       limit least(greatest(coalesce(p_limit, 20), 1), 50);
  end if;
end $$;

create or replace function public.get_leaderboard(p_board text default 'takes', p_period text default 'weekly', p_limit integer default 25)
returns table (rank bigint, user_id uuid, username text, display_name text, avatar_path text, is_verified boolean,
               post_id uuid, value double precision, label text)
language plpgsql stable security definer set search_path = public as $$
declare
  v_since timestamptz := case p_period when 'daily' then now() - interval '1 day'
                                       when 'weekly' then now() - interval '7 days'
                                       else '-infinity'::timestamptz end;
  v_limit integer := least(greatest(coalesce(p_limit, 25), 1), 100);
  v_min integer := private.config_int('min_ratings_for_top_rated', 10);
begin
  if p_board = 'takes' then
    -- Highest-rated PUBLIC takes (anonymous takes are listed without author)
    -- Pick candidates straight from posts/post_stats, then apply the viewer's
    -- visibility rules (blocks, mutes, moderation) through post_cards.
    return query
      with recent as materialized (
        -- daily/weekly: start from the date index (a bounded slice of posts)
        select p.id from public.posts p
         where p_period in ('daily', 'weekly') and p.created_at >= v_since
           and p.deleted_at is null and p.moderation_status = 'published'
      ),
      candidates as (
        (select s.post_id as id, s.quality_score from recent r join public.post_stats s on s.post_id = r.id
          where s.rating_count >= v_min
          order by s.quality_score desc limit v_limit * 3)
        union all
        -- all time: walk the partial quality index (rating_count >= 10)
        (select s.post_id, s.quality_score from public.post_stats s join public.posts p on p.id = s.post_id
          where p_period not in ('daily', 'weekly') and s.rating_count >= 10 and s.rating_count >= v_min
            and p.deleted_at is null and p.moderation_status = 'published'
          order by s.quality_score desc limit v_limit * 3)
      )
      select row_number() over (order by v._quality desc), v.author_id, v.author_username, v.author_display_name,
             v.author_avatar_path, v.author_is_verified, v.id, v._quality, left(v.body, 140)
        from candidates c join private.post_cards v on v.id = c.id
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
