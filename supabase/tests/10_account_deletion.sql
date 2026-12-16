-- Account deletion (performed by the delete-account Edge Function with the
-- service role, which deletes the auth user). Personal data must cascade.
select tests.create_user('leaver') as leaver \gset
select tests.create_user('stayer') as stayer \gset

set role authenticated;
select tests.claims(:'leaver');
select public.create_post('Goodbye take.', 1::smallint) as post \gset
select public.create_post('Goodbye anon take.', 1::smallint, true) as anon \gset
select public.follow_user(:'stayer');
select tests.claims(:'stayer');
select public.rate_post(:'post', 3::smallint);
select public.report_content('user', :'leaver', 'spam');
select tests.claims(:'leaver');
select public.register_device('device-abcdefghijklmnop');
reset role;

-- ban them first so we can check device-ban retention survives deletion
update public.profiles set role = 'admin' where id = :'stayer';
set role authenticated;
select tests.claims(:'stayer');
select public.admin_set_user_status(:'leaver', 'banned', null, 'test');
reset role;

delete from auth.users where id = :'leaver';

select tests.ok(not exists (select 1 from public.profiles where id = :'leaver'), 'profile deleted');
select tests.ok(not exists (select 1 from public.user_settings where user_id = :'leaver'), 'settings deleted');
select tests.ok(not exists (select 1 from public.posts where author_id = :'leaver'), 'posts (incl. anonymous) deleted');
select tests.ok(not exists (select 1 from public.post_ratings where post_id = :'post'), 'ratings on deleted posts removed');
select tests.ok(not exists (select 1 from public.follows where follower_id = :'leaver'), 'follows deleted');
select tests.ok(not exists (select 1 from public.account_devices where user_id = :'leaver'), 'device records deleted');
select tests.ok(exists (select 1 from public.banned_device_hashes where banned_user = :'leaver'), 'ban-evasion hash retained (disclosed)');
select tests.ok((select target_user_id is null and content_snapshot is not null from public.reports where target_id = :'leaver'),
                'report kept as evidence with identity link nulled');
select tests.ok(exists (select 1 from public.moderation_actions where action = 'ban' and target_user_id is null),
                'moderation log retained without identity link');
