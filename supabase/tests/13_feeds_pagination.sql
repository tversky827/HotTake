-- Feed ordering + cursor pagination after the performance rewrite, and the
-- Top Takes leaderboard's eligibility rules.
select tests.create_user('pagauthor') as author \gset
select tests.create_user('pagreader') as reader \gset
select tests.create_user('pagfollowed') as followed \gset

update public.rate_limit_config set max_count = 1000, new_account_max = 1000;
-- 45 posts with distinct timestamps; every 3rd anonymous; one under review
set role authenticated;
select tests.claims(:'author');
select count(public.create_post('Paged take ' || g, 1::smallint, g % 3 = 0)) from generate_series(1, 45) g;
reset role;
update public.posts p set created_at = now() - (x.rn * interval '1 minute')
  from (select id, row_number() over (order by body) rn from public.posts where body like 'Paged take %') x where x.id = p.id;
update public.posts set moderation_status = 'under_review' where body = 'Paged take 2';
select id as review_post from public.posts where body = 'Paged take 2' \gset

set role authenticated;
select tests.claims(:'reader');
-- walk Latest in pages of 20 using the returned cursor
create temp table seen (id uuid, page int);
insert into seen select id, 1 from public.get_feed('latest', null, null, 20);
select cursor_score as c1, id as i1 from public.get_feed('latest', null, null, 20) offset 19 limit 1 \gset
insert into seen select id, 2 from public.get_feed('latest', :c1, :'i1', 20);
select cursor_score as c2, id as i2 from public.get_feed('latest', :c1, :'i1', 20) offset 19 limit 1 \gset
insert into seen select id, 3 from public.get_feed('latest', :c2, :'i2', 20);
select tests.ok((select count(*) from seen) = 44, 'latest pages cover every visible post (44 of 45; one under review)');
select tests.ok((select count(distinct id) from seen) = 44, 'no duplicates across pages');
select tests.ok(not exists (select 1 from seen where id = :'review_post'), 'others never see under-review posts');
select tests.claims(:'author');
select tests.ok(exists (select 1 from public.get_feed('latest', null, null, 50) where id = :'review_post'), 'author sees own under-review post');

-- profile: public only for others, anonymous only in the owner's private list
select tests.claims(:'reader');
select tests.ok((select count(*) from public.get_user_posts(:'author', 'take', false, null, null, 50)) = 29, 'profile lists public takes (30 public minus 1 under review)');
select tests.ok((select count(*) from public.get_user_posts(:'author', 'take', true, null, null, 50)) = 29, 'others cannot list anonymous takes');
select tests.claims(:'author');
select tests.ok((select count(*) from public.get_user_posts(:'author', 'take', true, null, null, 50)) = 15, 'owner sees their anonymous takes');
select cursor_score as uc, id as ui from public.get_user_posts(:'author', 'take', false, null, null, 10) offset 9 limit 1 \gset
select tests.ok((select count(*) from public.get_user_posts(:'author', 'take', false, :uc, :'ui', 50)) = 20, 'profile cursor continues after page 1');

-- for you includes followed authors' posts even if not hot
select tests.claims(:'followed');
select public.create_post('Quiet take from someone you follow', 2::smallint) as quiet \gset
select tests.claims(:'reader');
select public.follow_user(:'followed');
select tests.ok(exists (select 1 from public.get_feed('for_you', null, null, 50) where id = :'quiet'), 'for you includes followed authors');

-- leaderboard: needs >= 10 ratings; anonymous takes listed without author
reset role;
select id as top_anon from public.posts where body = 'Paged take 3' \gset
select id as top_pub from public.posts where body = 'Paged take 4' \gset
select id as thin from public.posts where body = 'Paged take 5' \gset
select set_config('t.anon', :'top_anon', false), set_config('t.pub', :'top_pub', false), set_config('t.thin', :'thin', false);
do $$
declare r uuid; i int;
begin
  for i in 1..12 loop
    r := tests.create_user('lbrater' || i);
    insert into public.post_ratings (post_id, user_id, value) values (current_setting('t.anon')::uuid, r, 5), (current_setting('t.pub')::uuid, r, 4);
    if i <= 5 then insert into public.post_ratings (post_id, user_id, value) values (current_setting('t.thin')::uuid, r, 5); end if;
  end loop;
end $$;
set role authenticated;
select tests.claims(:'reader');
select tests.ok((select post_id from public.get_leaderboard('takes', 'weekly') where rank = 1) = :'top_anon', 'best take ranks first');
select tests.ok((select username is null and user_id is null from public.get_leaderboard('takes', 'weekly') where post_id = :'top_anon'), 'anonymous take has no author on the board');
select tests.ok((select username from public.get_leaderboard('takes', 'all') where post_id = :'top_pub') = 'pagauthor', 'all-time board shows public author');
select tests.ok(not exists (select 1 from public.get_leaderboard('takes', 'all') where post_id = :'thin'), 'takes with < 10 ratings excluded');
