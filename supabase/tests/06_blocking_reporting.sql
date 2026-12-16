-- Blocking and reporting.
select tests.create_user('victim') as victim \gset
select tests.create_user('troll') as troll \gset
select tests.create_user('bystander') as bystander \gset

set role authenticated;
select tests.claims(:'victim');
select public.create_post('Pineapple pizza is elite.', 6::smallint) as vpost \gset
select tests.claims(:'troll');
select public.create_post('Pineapple pizza is a crime.', 6::smallint) as tpost \gset
select public.create_comment('lol', :'vpost') as tcomment \gset
select public.follow_user(:'victim');

select tests.claims(:'victim');
select public.block_user(:'troll');
select tests.ok((select i_blocked from public.get_profile('troll')), 'block recorded');

-- troll can no longer interact with victim's public identity
select tests.claims(:'troll');
select tests.throws($$select public.create_comment('again', '$$ || :'vpost' || $$')$$, 'blocked', 'blocked user cannot comment');
select tests.throws($$select * from public.rate_post('$$ || :'vpost' || $$', 1::smallint)$$, 'blocked', 'blocked user cannot rate');
select tests.throws($$select public.follow_user('$$ || :'victim' || $$')$$, 'blocked', 'blocked user cannot re-follow');
select tests.throws($$select public.create_post('No u', 6::smallint, false, '$$ || :'vpost' || $$')$$, 'blocked', 'blocked user cannot challenge');
select tests.ok(public.get_profile('victim') is null, 'blocker''s profile invisible to blocked user');
select tests.ok(not exists (select 1 from public.get_feed('latest') where id = :'vpost'), 'blocker''s posts hidden from blocked user');
reset role;
select tests.ok(not exists (select 1 from public.follows where follower_id = :'troll' and following_id = :'victim'), 'block removes follow');
set role authenticated;

-- victim no longer sees troll's posts or comments
select tests.claims(:'victim');
select tests.ok(not exists (select 1 from public.get_feed('latest') where id = :'tpost'), 'blocked user''s posts hidden');
select tests.ok(not exists (select 1 from public.get_comments(:'vpost') where id = :'tcomment'), 'blocked user''s comments hidden');
select tests.ok(exists (select 1 from public.get_blocked_users() where id = :'troll'), 'blocked list');
select public.unblock_user(:'troll');
select tests.ok(exists (select 1 from public.get_feed('latest') where id = :'tpost'), 'unblock restores visibility');

-- mute
select public.mute_user(:'troll');
select tests.ok(not exists (select 1 from public.get_feed('latest') where id = :'tpost'), 'muted user''s posts hidden');
select public.unmute_user(:'troll');

-- reporting
select tests.claims(:'bystander');
select public.report_content('post', :'tpost', 'harassment', 'mean');
select public.report_content('post', :'tpost', 'harassment', 'dup');  -- duplicate ignored
reset role;
select tests.ok((select count(*) from public.reports where target_id = :'tpost') = 1, 'duplicate report ignored');
select tests.ok((select target_user_id from public.reports where target_id = :'tpost') = :'troll', 'report records target owner internally');
set role authenticated;
select tests.claims(:'troll');
select tests.throws($$select public.report_content('post', '$$ || :'tpost' || $$', 'spam')$$, 'self_report', 'cannot report own post');
select public.report_content('user', :'victim', 'impersonation');

-- auto-review threshold: 5 distinct reports pull the post from public view
reset role;
select set_config('t.reps', array_agg(tests.create_user('reporter' || g))::text, false) from generate_series(1, 4) g;
select set_config('t.post', :'tpost', false);
set role authenticated;
do $$
declare r uuid; p uuid := current_setting('t.post')::uuid;
begin
  foreach r in array current_setting('t.reps')::uuid[] loop
    perform tests.claims(r);
    perform public.report_content('post', p, 'spam');
  end loop;
end $$;
select tests.claims(:'bystander');
select tests.ok(public.get_post(:'tpost') is null, 'post hidden after reaching report threshold');
select tests.claims(:'troll');
select tests.ok((select moderation_status from public.get_post(:'tpost')) = 'under_review', 'author still sees own post as under review');
reset role;
select tests.ok(exists (select 1 from public.moderation_actions where action = 'auto_review' and target_id = :'tpost'), 'auto review logged');
