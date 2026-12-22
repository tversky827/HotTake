-- Times each read the app makes on hot paths. Median of 5 runs, in ms.
\set ON_ERROR_STOP 1
create or replace function pg_temp.bench(p_label text, p_sql text, p_runs int default 5)
returns table (query text, median_ms numeric, max_ms numeric) language plpgsql as $$
declare t timestamptz; d numeric[] := '{}'; i int;
begin
  execute p_sql;  -- warm-up
  for i in 1..p_runs loop
    t := clock_timestamp(); execute p_sql; d := d || extract(epoch from clock_timestamp() - t) * 1000;
  end loop;
  select array_agg(x order by x) into d from unnest(d) x;
  return query select p_label, round(d[(p_runs + 1) / 2], 1), round(d[p_runs], 1);
end $$;

select id as viewer from public.profiles where username = 'perf42' \gset
select id as celeb from public.profiles where username = 'perf7' \gset
select id as hot_post from public.posts p join public.post_stats s on s.post_id = p.id order by s.rating_count desc limit 1 \gset
select set_config('request.jwt.claims', json_build_object('sub', :'viewer', 'role', 'authenticated')::text, false);
select set_config('bench.viewer', :'viewer', false), set_config('bench.celeb', :'celeb', false), set_config('bench.post', :'hot_post', false);
update public.profiles set role = 'admin' where id = :'viewer';

create temp table results (query text, median_ms numeric, max_ms numeric);
insert into results select * from pg_temp.bench('feed for_you p1',  $q$select count(*) from public.get_feed('for_you')$q$);
insert into results select * from pg_temp.bench('feed trending p1', $q$select count(*) from public.get_feed('trending')$q$);
insert into results select * from pg_temp.bench('feed latest p1',   $q$select count(*) from public.get_feed('latest')$q$);
insert into results select * from pg_temp.bench('feed following p1',$q$select count(*) from public.get_feed('following')$q$);
insert into results select * from pg_temp.bench('feed latest p5 (cursor)', $q$
  select count(*) from public.get_feed('latest', (select cursor_score from public.get_feed('latest', null, null, 80) offset 79 limit 1),
                                                   (select id from public.get_feed('latest', null, null, 80) offset 79 limit 1))$q$);
insert into results select * from pg_temp.bench('discover controversial', $q$select count(*) from public.get_discover('controversial')$q$);
insert into results select * from pg_temp.bench('discover top_rated',     $q$select count(*) from public.get_discover('top_rated')$q$);
insert into results select * from pg_temp.bench('discover trending cat',  $q$select count(*) from public.get_discover('trending', 3::smallint)$q$);
insert into results select * from pg_temp.bench('post detail',      $q$select count(*) from public.get_post(current_setting('bench.post')::uuid)$q$);
insert into results select * from pg_temp.bench('comments top',     $q$select count(*) from public.get_comments(current_setting('bench.post')::uuid)$q$);
insert into results select * from pg_temp.bench('challenges',       $q$select count(*) from public.get_challenges(current_setting('bench.post')::uuid)$q$);
insert into results select * from pg_temp.bench('profile (popular)',$q$select count(*) from public.get_profile('perf7')$q$);
insert into results select * from pg_temp.bench('user posts',       $q$select count(*) from public.get_user_posts(current_setting('bench.celeb')::uuid)$q$);
insert into results select * from pg_temp.bench('notifications',    $q$select count(*) from public.get_notifications()$q$);
insert into results select * from pg_temp.bench('unread count',     $q$select public.get_unread_notification_count()$q$);
insert into results select * from pg_temp.bench('search "pineapple"', $q$select count(*) from public.search_posts('pineapple')$q$);
insert into results select * from pg_temp.bench('search users',     $q$select count(*) from public.search_users('perf12')$q$);
insert into results select * from pg_temp.bench('trending categories', $q$select count(*) from public.get_trending_categories()$q$);
insert into results select * from pg_temp.bench('leaderboard takes weekly',  $q$select count(*) from public.get_leaderboard('takes', 'weekly')$q$, 3);
insert into results select * from pg_temp.bench('leaderboard takes all',     $q$select count(*) from public.get_leaderboard('takes', 'all')$q$, 3);
insert into results select * from pg_temp.bench('leaderboard active weekly', $q$select count(*) from public.get_leaderboard('active', 'weekly')$q$, 3);
insert into results select * from pg_temp.bench('leaderboard debaters all',  $q$select count(*) from public.get_leaderboard('debaters', 'all')$q$, 3);
insert into results select * from pg_temp.bench('rate a post (write)', $q$select public.rate_post(current_setting('bench.post')::uuid, (1 + floor(random()*5))::smallint)$q$);
insert into results select * from pg_temp.bench('admin metrics',    $q$select public.admin_metrics()$q$, 3);
insert into results select * from pg_temp.bench('arena takes trending', $q$select count(*) from public.get_arena_feed('trending')$q$);
insert into results select * from pg_temp.bench('arena takes latest',   $q$select count(*) from public.get_arena_feed('latest')$q$);
insert into results select * from pg_temp.bench('arena takes controversial', $q$select count(*) from public.get_arena_feed('controversial')$q$);
insert into results select * from pg_temp.bench('arena personalities trending', $q$select count(*) from public.get_personalities()$q$, 3);
insert into results select * from pg_temp.bench('arena debates active', $q$select count(*) from public.get_debates('active')$q$);
select * from results;
