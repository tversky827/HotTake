-- Staff tools: role enforcement, content removal, bans, audit log.
select tests.create_user('mod') as mod \gset
select tests.create_user('admin1') as admin1 \gset
select tests.create_user('user1') as user1 \gset
update public.profiles set role = 'moderator' where id = :'mod';
update public.profiles set role = 'admin' where id = :'admin1';

set role authenticated;
select tests.claims(:'user1');
select public.create_post('Hot dogs are sandwiches.', 1::smallint) as post \gset
select tests.claims(:'admin1');
select public.report_content('post', :'post', 'spam');

-- moderator
select tests.claims(:'mod');
select tests.ok(public.is_staff(), 'moderator is staff');
select tests.ok(not public.is_staff('admin'), 'moderator is not admin');
select tests.ok((select count(*) from public.admin_list_reports()) = 1, 'moderator sees report queue');
select public.admin_set_content_status('post', :'post', 'removed', 'spam');
select tests.ok(public.get_post(:'post') is null, 'removed post hidden');
select tests.ok((select count(*) from public.admin_list_reports()) = 0, 'reports closed when content removed');
select tests.throws($$select public.admin_set_user_flags('$$ || :'user1' || $$', null, null, 'admin')$$, 'forbidden', 'moderator cannot grant roles');
select tests.throws($$select public.admin_set_user_status('$$ || :'admin1' || $$', 'banned')$$, 'forbidden', 'moderator cannot ban an admin');
select tests.throws($$select public.admin_upsert_category('x-cat', 'X', 1::smallint)$$, 'forbidden', 'moderator cannot manage categories');

-- author sees removal notification
select tests.claims(:'user1');
select tests.ok(exists (select 1 from public.get_notifications() where type = 'moderation'), 'author notified of removal');

-- suspension blocks posting; ban blocks everything & hides content
select tests.claims(:'mod');
select public.admin_set_user_status(:'user1', 'suspended', now() + interval '1 day', 'cool off');
select tests.claims(:'user1');
select tests.throws($$select public.create_post('test', 1::smallint)$$, 'account_suspended', 'suspended user cannot post');
select tests.throws($$select public.create_post('test anon', 1::smallint, true)$$, 'account_suspended', 'suspended user cannot post anonymously either');
select public.submit_appeal('I think this suspension was a mistake, please review.');

select tests.claims(:'admin1');
select public.admin_set_user_status(:'user1', 'banned', null, 'repeat spam');
select tests.ok(public.get_profile('user1') is null, 'banned profile hidden');
select tests.ok((select count(*) from public.admin_list_appeals()) = 1, 'appeal visible to staff');
select public.admin_set_user_flags(:'mod', true, true, null, 'creator program');
select tests.ok((select is_verified and is_creator from public.get_profile('mod')), 'admin can verify / mark creator');
select tests.ok((select email from public.admin_search_users('user1') limit 1) = 'user1@test.local', 'admin search returns private email');
select tests.ok((public.admin_metrics() ->> 'total_users')::int >= 3, 'metrics available to staff');

select tests.claims(:'user1');
select tests.throws($$select public.create_comment('hi', '$$ || :'post' || $$')$$, 'account_banned', 'banned user cannot comment');

reset role;
select tests.ok((select count(*) from public.moderation_actions where moderator_id in (:'mod', :'admin1')) >= 4, 'staff actions audited');
select tests.ok(exists (select 1 from public.moderation_actions where action = 'ban' and target_user_id = :'user1'), 'ban audited');
