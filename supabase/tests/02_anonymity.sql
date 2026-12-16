-- Anonymous identity protection: no API path may reveal who wrote an
-- anonymous take — not feeds, post detail, profiles, comments,
-- notifications, search, leaderboards, or block side-effects.
select tests.create_user('author') as author \gset
select tests.create_user('viewer') as viewer \gset
select tests.create_user('other') as other \gset

set role authenticated;
select tests.claims(:'author');
select public.create_post('Public take: tipping culture has gone too far.', 1::smallint, false) as pub \gset
select public.create_post('Anonymous take: most meetings should be emails.', 1::smallint, true) as anon \gset

-- creating a public anonymous post works and is marked mine to the author only
select tests.ok((select is_mine from public.get_post(:'anon')), 'author sees is_mine on own anonymous post');
select tests.ok((select author_id is null from public.get_post(:'anon')), 'author_id is null even for the author');

select tests.claims(:'viewer');
select tests.ok((select author_id is null and author_username is null and author_display_name is null
                        and author_avatar_path is null and author_is_verified = false
                   from public.get_post(:'anon')), 'post detail hides all author fields');
select tests.ok((select is_mine = false from public.get_post(:'anon')), 'is_mine false for others');
select tests.ok((select author_username from public.get_post(:'pub')) = 'author', 'public post shows author');

-- every feed
select tests.ok(not exists (select 1 from public.get_feed('latest') where id = :'anon' and author_id is not null), 'latest feed hides author');
select tests.ok(not exists (select 1 from public.get_feed('for_you') where id = :'anon' and author_id is not null), 'for_you hides author');
select tests.ok(not exists (select 1 from public.get_feed('trending') where id = :'anon' and author_id is not null), 'trending hides author');
select tests.ok(not exists (select 1 from public.search_posts('meetings') where author_id is not null), 'search hides author');
select tests.ok(not exists (select 1 from public.get_discover('newest') where id = :'anon' and author_id is not null), 'discover hides author');

-- following feed never includes anonymous posts (would reveal author)
select public.follow_user(:'author');
select tests.ok(exists (select 1 from public.get_feed('following') where id = :'pub'), 'following feed includes public post');
select tests.ok(not exists (select 1 from public.get_feed('following') where id = :'anon'), 'following feed excludes anonymous post');

-- profile
select tests.ok(not exists (select 1 from public.get_user_posts(:'author') where id = :'anon'), 'anonymous post not on public profile');
select tests.ok(not exists (select 1 from public.get_user_posts(:'author', 'take', true) where id = :'anon'),
                'another user cannot request include_anonymous');
select tests.ok((select take_count from public.get_profile('author')) = 1, 'profile take_count counts public only');

-- the author can see their own anonymous takes privately
select tests.claims(:'author');
select tests.ok(exists (select 1 from public.get_user_posts(:'author', 'take', true) where id = :'anon'), 'owner can list own anonymous takes');

-- OP commenting on their own anonymous post is anonymous
select public.create_comment('I stand by this.', :'anon') as op_comment \gset
select tests.claims(:'viewer');
select tests.ok((select author_id is null and author_username is null and is_anonymous and is_op
                   from public.get_comments(:'anon') where id = :'op_comment'), 'OP comment on anon post is anonymous');

-- notifications: viewer comments on anon post, then challenges it anonymously
select public.create_comment('Strong disagree.', :'anon') as vc \gset
select public.create_post('Meetings build alignment.', 1::smallint, true, :'anon') as challenge \gset
select tests.claims(:'author');
select tests.ok(exists (select 1 from public.get_notifications() where type = 'comment' and actor_id = :'viewer'),
                'author is notified of public comment with actor');
select tests.ok(exists (select 1 from public.get_notifications() where type = 'challenge' and actor_id is null),
                'anonymous challenge notification has no actor');
-- author replies (anonymously, as OP) to viewer's comment => viewer's notification has no actor
select public.create_comment('Fair, but no.', null, null, :'vc');
select tests.claims(:'viewer');
select tests.ok(exists (select 1 from public.get_notifications() where type = 'reply' and actor_id is null),
                'reply from anonymous OP does not reveal OP in notification');
select tests.ok(not exists (select 1 from public.notifications where actor_id = :'author'),
                'no notification row carries the anonymous author as actor');

-- blocking the author must NOT hide their anonymous post (would unmask it)
select public.block_user(:'author');
select tests.ok(exists (select 1 from public.get_feed('latest') where id = :'anon'), 'anonymous post still visible after blocking its author');
select tests.ok(not exists (select 1 from public.get_feed('latest') where id = :'pub'), 'public post hidden after blocking author');
-- ...and interacting with it gives no tell-tale "blocked" error
select tests.ok((select my_rating from public.rate_post(:'anon', 4::smallint)) = 4, 'rating anon post of blocked author succeeds silently');

-- leaderboard row for an anonymous take has no author
select tests.ok(not exists (select 1 from public.get_leaderboard('takes', 'all') where post_id = :'anon' and user_id is not null),
                'leaderboard hides anonymous author');
reset role;
