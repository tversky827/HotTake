-- Registration/onboarding rules, username policy, content checks, rate limits.
select tests.create_user('newbie', false, '0 seconds') as newbie \gset
select tests.create_user('taken_name') as existing \gset

set role authenticated;
select tests.claims(:'newbie');
select tests.throws($$select public.create_post('hi', 1::smallint)$$, 'not_onboarded', 'cannot post before onboarding');
select tests.throws($$select public.complete_onboarding('good_name', 'Good', '{1,2}', null, null, false)$$, 'terms_required', 'terms required');
select tests.throws($$select public.complete_onboarding('ab', 'Good', '{}', null, null, true)$$, 'username_invalid_format', 'too short');
select tests.throws($$select public.complete_onboarding('Bad Name!', 'Good', '{}', null, null, true)$$, 'username_invalid_format', 'bad chars');
select tests.throws($$select public.complete_onboarding('hottake_official', 'Good', '{}', null, null, true)$$, 'username_reserved', 'reserved/impersonation');
select tests.throws($$select public.complete_onboarding('xx_fuck_xx', 'Good', '{}', null, null, true)$$, 'username_inappropriate', 'profane');
select tests.throws($$select public.complete_onboarding('taken_name', 'Good', '{}', null, null, true)$$, 'username_taken', 'taken');
select tests.ok(public.check_username('taken_name') = 'taken', 'check_username taken');
select tests.ok(public.check_username('fresh_name') = 'available', 'check_username available');
select tests.throws($$select public.complete_onboarding('fresh_name', 'Good', '{}', null, 'someone/else.jpg', true)$$, 'invalid_avatar', 'avatar path must be in own folder');
select public.complete_onboarding('Fresh_Name', 'Fresh', '{1,3,5}', 'I have takes.', null, true);
select tests.ok((select username from public.get_my_account()) = 'fresh_name', 'username normalized to lowercase');
select tests.ok((select interests from public.get_my_account()) = '{1,3,5}', 'interests saved');
select tests.throws($$select public.complete_onboarding('another', 'x', '{}', null, null, true)$$, 'already_onboarded', 'cannot onboard twice');

-- content checks
select tests.throws($$select public.create_post('', 1::smallint)$$, 'empty', 'empty post rejected');
select tests.throws($$select public.create_post(repeat('a', 501), 1::smallint)$$, 'too_long', '500 char limit');
select tests.throws($$select public.create_post('ok', 999::smallint)$$, 'invalid_category', 'bad category');
select tests.throws($$select public.create_post('the kkk were right', 1::smallint)$$, 'content_blocked', 'severe content blocked pre-publication');
select tests.throws($$select public.create_post('ok', 1::smallint, false, null, null, 'http://insecure.example')$$, 'invalid_link', 'https only');
select public.create_post('this is shit honestly', 1::smallint) as flagged \gset
select tests.ok((select moderation_status from public.get_post(:'flagged')) = 'under_review', 'mild profanity queued for review');

-- new-account rate limit (3 posts/hour for accounts < 24h). One post already made.
select public.create_post('two', 1::smallint);
select public.create_post('three', 1::smallint);
select tests.throws($$select public.create_post('four', 1::smallint)$$, 'rate_limited', 'new account post rate limit');

-- update profile / username change
select public.update_profile('Fresh Again', 'new bio', null);
select tests.ok((select display_name from public.get_profile('fresh_name')) = 'Fresh Again', 'display name updated');
select public.change_username('fresh_name2');
select tests.ok((public.get_profile('fresh_name2')).id is not null, 'username changed');
reset role;
