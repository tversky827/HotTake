-- Phase 4: anonymous authors hidden from staff, acting without revealing,
-- admin-only logged reveal, automated moderation rules, scheduled jobs.
select tests.create_user('modtwo') as mod \gset
select tests.create_user('admintwo') as adm \gset
select tests.create_user('anonwriter') as writer \gset
select tests.create_user('reporter2') as reporter \gset
update public.profiles set role = 'moderator' where id = :'mod';
update public.profiles set role = 'admin' where id = :'adm';

set role authenticated;
select tests.claims(:'writer');
select public.create_post('My secret opinion about pineapple.', 1::smallint, true) as anon_post \gset
select public.create_post('My public opinion about pineapple.', 1::smallint, false) as pub_post \gset
select tests.claims(:'reporter');
select public.report_content('post', :'anon_post', 'harassment');
select public.report_content('post', :'pub_post', 'spam');

-- moderators never see who wrote anonymous content
select tests.claims(:'mod');
select tests.ok((select target_username is null and target_user_id is null and target_is_anonymous
                   from public.admin_list_reports() where target_id = :'anon_post'), 'report queue masks anonymous author');
select tests.ok((select target_username from public.admin_list_reports() where target_id = :'pub_post') = 'anonwriter',
                'report queue shows public author');
select tests.ok((select author_id is null and author_username is null from public.admin_get_content('post', :'anon_post')),
                'content detail masks anonymous author');

-- moderator removes + suspends the anonymous author without learning who it is
select public.admin_set_content_status('post', :'anon_post', 'removed', 'harassment');
select public.admin_act_on_author('post', :'anon_post', 'suspended', now() + interval '1 day', 'harassment');
reset role;
select tests.ok((select status from public.profiles where id = :'writer') = 'suspended', 'author suspended via content');
set role authenticated;
select tests.claims(:'mod');
select tests.ok(not exists (select 1 from public.admin_audit_log() where target_id = :'anon_post' and target_username is not null),
                'audit log masks author of anonymous content');
select tests.throws($$select * from public.admin_reveal_author('post', '$$ || :'anon_post' || $$', 'need to check repeat abuse')$$,
                    'forbidden', 'moderators cannot reveal anonymous authors');
select tests.throws($$select public.admin_act_on_author('post', '$$ || :'anon_post' || $$', 'suspended', now() - interval '1 day', 'x')$$,
                    'invalid_until', 'suspension needs a future end');

-- admin reveal: needs a reason, is logged
select tests.claims(:'adm');
select tests.throws($$select * from public.admin_reveal_author('post', '$$ || :'anon_post' || $$', 'why')$$,
                    'reason_required', 'reveal needs a real reason');
select tests.ok((select username from public.admin_reveal_author('post', :'anon_post', 'law enforcement request #123')) = 'anonwriter',
                'admin can reveal with a reason');
select tests.ok(exists (select 1 from public.admin_audit_log() where action = 'reveal_author' and target_id = :'anon_post'
                          and target_username = 'anonwriter' and moderator_username = 'admintwo'), 'reveal is logged with who and why');
select tests.claims(:'mod');
select tests.ok((select target_username from public.admin_audit_log() where action = 'reveal_author' and target_id = :'anon_post') is null,
                'moderators do not see the revealed name in the log');

select tests.ok((select count(*) from public.admin_list_categories()) >= 15, 'staff can list all categories');
select public.admin_upsert_daily_debate((now() at time zone 'utc')::date + 1, 'Should tipping be abolished?');
select tests.ok(exists (select 1 from public.admin_list_daily_debates() where question = 'Should tipping be abolished?'), 'staff can list scheduled debates');

-- regular users cannot call any of this
select tests.claims(:'reporter');
select tests.throws('select * from public.admin_list_categories()', 'forbidden', 'users cannot list admin categories');
select tests.throws($$select * from public.admin_get_content('post', '$$ || :'pub_post' || $$')$$, 'forbidden', 'users cannot read admin content');
select tests.throws($$select public.admin_act_on_author('post', '$$ || :'pub_post' || $$', 'banned', null, 'x')$$, 'forbidden', 'users cannot act on authors');
select tests.throws($$select public.apply_ml_moderation('post', '$$ || :'pub_post' || $$', true, '{}')$$, null, 'users cannot call ML hook');

-- ---- automated moderation (service role) ----
reset role;
update public.profiles set status = 'active', suspended_until = null where id = :'writer';
set role authenticated;
select tests.claims(:'writer');
select public.create_post('A perfectly fine take about soup.', 1::smallint) as ok_post \gset
select public.create_post('A borderline take.', 1::smallint) as border_post \gset
select public.create_post('A severe take.', 1::smallint) as severe_post \gset
select public.create_post('A take staff already restored.', 1::smallint) as restored_post \gset
reset role;
set role service_role;
select tests.ok(public.apply_ml_moderation('post', :'ok_post', false, '{"harassment": 0.02}') = 'clear', 'clean content cleared');
select tests.ok(public.apply_ml_moderation('post', :'border_post', true, '{"harassment": 0.61}') = 'review', 'flagged content goes to review');
select tests.ok(public.apply_ml_moderation('post', :'severe_post', true, '{"harassment/threatening": 0.97}') = 'remove', 'severe content removed');
select tests.ok(public.apply_ml_moderation('post', :'border_post', true, '{"harassment": 0.61}') = 'skipped_already_in_review', 'idempotent');
reset role;
select tests.ok((select moderation_status from public.posts where id = :'ok_post') = 'published', 'cleared stays published');
select tests.ok((select moderation_status from public.posts where id = :'border_post') = 'under_review', 'review status set');
select tests.ok((select moderation_status from public.posts where id = :'severe_post') = 'removed', 'removed status set');
select tests.ok(exists (select 1 from public.notifications where recipient_id = :'writer' and type = 'moderation' and post_id = :'severe_post'),
                'author told about automated removal');
select tests.ok(exists (select 1 from public.moderation_actions where target_id = :'severe_post' and action = 'ml_remove' and moderator_id is null),
                'automated action logged');
set role authenticated;
select tests.claims(:'mod');
select public.admin_set_content_status('post', :'restored_post', 'published', 'false positive');
reset role;
set role service_role;
select tests.ok(public.apply_ml_moderation('post', :'restored_post', true, '{"violence/graphic": 0.99}') = 'skipped_staff_restored',
                'automation never overrides a staff restore');
reset role;
select tests.ok((select moderation_status from public.posts where id = :'restored_post') = 'published', 'restored post stays up');

-- ---- scheduled jobs ----
-- suspension expiry
update public.profiles set status = 'suspended', suspended_until = now() - interval '1 minute' where id = :'reporter';
select tests.ok(private.expire_suspensions() >= 1, 'expired suspension lifted');
select tests.ok((select status from public.profiles where id = :'reporter') = 'active', 'user active again');

-- daily debate fan-out, idempotent, respects preference
insert into public.daily_debates (debate_date, question) values ((now() at time zone 'utc')::date, 'Is cereal soup?');
update public.user_settings set notify_daily_debate = false where user_id = :'mod';
select tests.ok(private.notify_daily_debate() >= 3, 'daily debate notifications sent');
select tests.ok(private.notify_daily_debate() = 0, 'daily debate notification is idempotent');
select tests.ok(not exists (select 1 from public.notifications where recipient_id = :'mod' and type = 'daily_debate'), 'opt-out respected');

-- reputation + purge
select tests.ok(private.recompute_recent_reputation() >= 1, 'recent reputation recomputed');
insert into public.rate_limit_events (user_id, action, created_at) values (:'writer', 'post', now() - interval '3 days');
select tests.ok((private.purge_old_data() ->> 'rate_limit_events')::int >= 1, 'old rate-limit rows purged');
