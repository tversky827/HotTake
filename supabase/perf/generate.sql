-- Synthetic load for performance checks (local only, never run in production).
-- Sizes via psql vars: users, posts, ratings, comments.
\set ON_ERROR_STOP 1
set session_replication_role = replica;  -- bulk load: skip per-row triggers, stats rebuilt below

insert into auth.users (id, email)
select gen_random_uuid(), 'perf' || g || '@perf.local' from generate_series(1, :users) g;
insert into public.profiles (id, username, display_name, onboarded_at, created_at)
select id, 'perf' || row_number() over (), 'Perf User', now() - interval '30 days', now() - (random() * interval '90 days')
  from auth.users where email like '%@perf.local';
insert into public.user_settings (user_id) select id from public.profiles where username like 'perf%' on conflict do nothing;

create temp table u as select row_number() over () as n, id from public.profiles where username like 'perf%';
create index on u (n);
select count(*) as nu from u \gset

insert into public.posts (author_id, category_id, body, is_anonymous, created_at)
select (select id from u where n = 1 + (g * 7919) % :nu),
       1 + (g % 15),
       'Perf take number ' || g || case when g % 50 = 0 then ' about pineapple pizza' else ' about something else entirely' end,
       g % 10 = 0,
       now() - (random() * interval '60 days')
  from generate_series(1, :posts) g;

create temp table p as select row_number() over () as n, id, created_at from public.posts;
create index on p (n);
select count(*) as np from p \gset

-- 5% challenges
insert into public.posts (author_id, kind, parent_post_id, category_id, body, created_at)
select (select id from u where n = 1 + (g * 104729) % :nu), 'challenge',
       (select id from p where n = 1 + (g * 31) % :np), 1 + (g % 15), 'Perf challenge ' || g,
       now() - (random() * interval '30 days')
  from generate_series(1, :posts / 20) g;

insert into public.post_stats (post_id) select id from public.posts on conflict do nothing;

-- ratings: skewed so some posts get lots (power-law-ish)
insert into public.post_ratings (post_id, user_id, value, created_at)
select p.id, u.id, 1 + floor(random() * 5)::int, now() - (random() * interval '30 days')
  from (select 1 + floor(:np * power(random(), 3))::int pn, 1 + floor(random() * :nu)::int un from generate_series(1, :ratings)) r
  join p on p.n = r.pn join u on u.n = r.un
on conflict do nothing;

insert into public.comments (post_id, author_id, body, top_score, like_count, created_at)
select p.id, u.id, 'Perf comment', random() * 20, floor(random() * 30)::int, now() - (random() * interval '30 days')
  from (select 1 + floor(:np * power(random(), 3))::int pn, 1 + floor(random() * :nu)::int un from generate_series(1, :comments)) r
  join p on p.n = r.pn join u on u.n = r.un;

insert into public.follows (follower_id, following_id)
select a.id, b.id
  from (select 1 + floor(random() * :nu)::int x, 1 + floor(random() * least(:nu, 2000))::int y from generate_series(1, :users * 10)) r
  join u a on a.n = r.x join u b on b.n = r.y
 where a.id <> b.id
on conflict do nothing;

insert into public.notifications (recipient_id, type, post_id, created_at, read_at)
select u.id, 'comment', p.id, now() - (random() * interval '30 days'), case when random() < 0.7 then now() end
  from (select 1 + floor(random() * :nu)::int un, 1 + floor(random() * :np)::int pn from generate_series(1, :users * 15)) r
  join p on p.n = r.pn join u on u.n = r.un;

insert into public.analytics_events (user_id, event_name, created_at)
select u.id, 'session_start', now() - (random() * interval '60 days')
  from (select 1 + floor(random() * :nu)::int un from generate_series(1, :users * 20)) r join u on u.n = r.un;

set session_replication_role = origin;

-- rebuild aggregates the triggers would have maintained
update public.post_stats s set
  r1 = a.r1, r2 = a.r2, r3 = a.r3, r4 = a.r4, r5 = a.r5, rating_count = a.n, rating_sum = a.total
from (select post_id, count(*) n, sum(value) total,
             count(*) filter (where value = 1) r1, count(*) filter (where value = 2) r2, count(*) filter (where value = 3) r3,
             count(*) filter (where value = 4) r4, count(*) filter (where value = 5) r5
        from public.post_ratings group by post_id) a
where a.post_id = s.post_id;
update public.post_stats s set comment_count = c.n
  from (select post_id, count(*) n from public.comments where post_id is not null group by post_id) c where c.post_id = s.post_id;
update public.post_stats s set challenge_count = c.n
  from (select parent_post_id, count(*) n from public.posts where parent_post_id is not null group by parent_post_id) c where c.parent_post_id = s.post_id;
update public.post_stats s set quality_score = x.quality, controversy = x.controversy, hot_score = x.hot
  from (select st.post_id, (public.compute_post_scores(st.r1, st.r2, st.r3, st.r4, st.r5, st.comment_count, st.challenge_count, st.share_count, po.created_at)).*
          from public.post_stats st join public.posts po on po.id = st.post_id) x
 where x.post_id = s.post_id;

-- Arena: 0.5% of users are personalities; synthetic agreement votes on their takes.
update public.profiles set is_personality = true
 where id in (select id from public.profiles where username like 'perf%' order by id limit greatest(:users / 200, 5));
insert into public.personality_profiles (user_id, public_role, verified_at)
select id, 'Synthetic personality', now() from public.profiles where is_personality on conflict do nothing;
insert into public.personality_categories (user_id, category_id)
select p.id, c.id from public.profiles p join public.categories c on c.is_arena where p.is_personality and (hashtext(p.id::text || c.slug) % 3 = 0)
on conflict do nothing;
insert into public.post_agreements (post_id, user_id, stance)
select po.id, u.id, (array['agree', 'disagree', 'undecided'])[1 + (hashtext(po.id::text || u.id::text) & 3) % 3]
  from public.posts po join public.profiles a on a.id = po.author_id and a.is_personality
  cross join lateral (select id from public.profiles where id <> po.author_id order by md5(po.id::text || id::text) limit 20) u
 where not po.is_anonymous
on conflict do nothing;
update public.post_stats s set agree_count = x.a, disagree_count = x.d, undecided_count = x.u
  from (select post_id, count(*) filter (where stance = 'agree') a, count(*) filter (where stance = 'disagree') d,
               count(*) filter (where stance = 'undecided') u from public.post_agreements group by post_id) x
 where x.post_id = s.post_id;

vacuum analyze;
select (select count(*) from public.profiles) users, (select count(*) from public.posts) posts,
       (select count(*) from public.post_ratings) ratings, (select count(*) from public.comments) comments,
       (select count(*) from public.follows) follows, (select count(*) from public.notifications) notifications;
