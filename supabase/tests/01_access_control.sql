-- Unauthorized access attempts: direct table access, private functions,
-- admin RPCs and privilege escalation must all fail.
select tests.create_user('alice') as alice \gset
select tests.create_user('bob') as bob \gset

-- seed a post as alice (via RPC, as alice)
set role authenticated;
select tests.claims(:'alice');
select public.create_post('Pineapple belongs on pizza.', 1::smallint, false) as post \gset
select tests.claims(:'bob');
select public.create_comment('Absolutely not.', :'post') as comment \gset
select tests.claims(:'alice');

-- ---- signed-in user, direct table access ----
select tests.claims(:'bob');
select tests.throws('select * from public.posts', null, 'authenticated cannot SELECT posts directly');
select tests.throws('select * from public.post_ratings', null, 'authenticated cannot SELECT post_ratings');
select tests.throws('select * from public.reports', null, 'authenticated cannot SELECT reports');
select tests.throws('select * from public.moderation_actions', null, 'authenticated cannot SELECT moderation_actions');
select tests.throws('select * from public.blocks', null, 'authenticated cannot SELECT blocks');
select tests.throws('select * from public.account_devices', null, 'authenticated cannot SELECT device hashes');
select tests.throws($$insert into public.posts (author_id, category_id, body) values ('$$ || :'bob' || $$', 1, 'x')$$, null,
                    'authenticated cannot INSERT posts directly');
select tests.throws($$insert into public.post_ratings (post_id, user_id, value) values ('$$ || :'post' || $$', '$$ || :'bob' || $$', 5)$$, null,
                    'authenticated cannot INSERT ratings directly');
select tests.throws($$update public.posts set body = 'hacked' where id = '$$ || :'post' || $$'$$, null,
                    'authenticated cannot UPDATE another user''s post');
select tests.throws($$delete from public.posts where id = '$$ || :'post' || $$'$$, null,
                    'authenticated cannot DELETE posts directly');
select tests.throws($$update public.profiles set role = 'admin' where id = '$$ || :'bob' || $$'$$, null,
                    'user cannot escalate own role');
select tests.throws($$update public.profiles set is_verified = true where id = '$$ || :'bob' || $$'$$, null,
                    'user cannot self-verify');
select tests.throws('select * from private.post_cards', null, 'private schema is inaccessible');
select tests.throws($$select private.check_rate_limit('$$ || :'bob' || $$', 'post')$$, null, 'private functions not callable');

-- profiles: only own row is directly readable
select tests.ok((select count(*) from public.profiles) = 1, 'profiles direct read returns only own row');
select tests.ok((select id from public.profiles) = :'bob', 'that row is the caller''s');
select tests.ok((select count(*) from public.user_settings where user_id = :'alice') = 0, 'cannot read other users'' settings');

-- deleting someone else's post via RPC fails
select tests.throws($$select public.delete_post('$$ || :'post' || $$')$$, 'not_found', 'cannot delete another user''s post via RPC');

-- ---- admin RPCs as a normal user ----
select tests.throws('select * from public.admin_list_reports()', 'forbidden', 'normal user cannot list reports');
select tests.throws('select public.admin_metrics()', 'forbidden', 'normal user cannot read metrics');
select tests.throws($$select public.admin_set_user_status('$$ || :'alice' || $$', 'banned')$$, 'forbidden', 'normal user cannot ban');
select tests.throws($$select public.admin_set_user_flags('$$ || :'bob' || $$', true)$$, 'forbidden', 'normal user cannot verify self');
select tests.throws('select * from public.admin_search_users()', 'forbidden', 'normal user cannot search private user data');
select tests.ok(public.is_staff() = false, 'is_staff false for normal user');

-- ---- signed-out (anon) ----
reset role;
set role anon;
select tests.claims(null);
select tests.throws('select * from public.profiles', null, 'anon cannot read profiles table');
select tests.throws($$select public.create_post('x', 1::smallint)$$, null, 'anon cannot create posts');
select tests.throws($$select * from public.rate_post('$$ || :'post' || $$', 5::smallint)$$, null, 'anon cannot rate');
select tests.ok((select count(*) from public.get_feed('latest')) = 1, 'anon can browse the feed');
select tests.ok((select author_username from public.get_post(:'post')) = 'alice', 'anon sees public author');
-- Shared-link guest view: read the take, its challenges and its debate; nothing else.
select tests.ok((select count(*) from public.get_comments(:'post')) = 1, 'anon can read comments on a shared take');
select tests.ok((select count(*) from public.get_challenges(:'post')) = 0, 'anon can read challenges on a shared take');
select tests.ok((select bool_and(not is_mine and not liked_by_me) from public.get_comments(:'post')), 'anon gets false (not null) per-user flags on comments');
select tests.ok((select is_mine = false from public.get_post(:'post')), 'anon gets is_mine = false on posts');
select tests.throws($$select public.create_comment('drive-by', '$$ || :'post' || $$')$$, null, 'anon cannot comment');
select tests.throws($$select public.toggle_comment_like('$$ || :'comment' || $$')$$, null, 'anon cannot like comments');
select tests.throws($$select public.follow_user('$$ || :'alice' || $$')$$, null, 'anon cannot follow');
select tests.throws($$select public.report_content('post', '$$ || :'post' || $$', 'spam')$$, null, 'anon cannot report');
reset role;
