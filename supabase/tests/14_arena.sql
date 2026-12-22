-- The Arena: categories tree, admin-controlled personality verification,
-- People's Verdict (agreement separate from ratings), Host vs Host debates,
-- personality battles, analytics, and the anonymity/permission rules.
update public.rate_limit_config set max_count = 1000, new_account_max = 1000;
select tests.create_user('hosta') as a \gset
select tests.create_user('hostb') as b \gset
select tests.create_user('fanc') as c \gset
select tests.create_user('arenamod') as mod \gset
select tests.create_user('arenaadmin') as adm \gset
update public.profiles set role = 'moderator' where id = :'mod';
update public.profiles set role = 'admin' where id = :'adm';
select id as sports from public.categories where slug = 'sports' \gset
select id as nfl from public.categories where slug = 'sports-nfl' \gset
select id as ai from public.categories where slug = 'tech-ai' \gset

set role authenticated;
select tests.claims(:'c');

-- categories
select tests.ok(not exists (select 1 from public.get_categories() where slug = 'sports-nfl'), 'subcategories are not top-level categories');
select tests.ok((select count(*) from public.get_arena_categories()) = 5, 'five launch Arena categories');
select tests.ok((select jsonb_array_length(subcategories) from public.get_arena_categories() where slug = 'sports') = 10, 'sports has 10 subcategories');
select tests.ok((select name from public.get_arena_categories() order by sort_order limit 1) = 'Sports', 'Arena categories in launch order');
select public.create_post('NFL take with a subcategory', :'sports'::smallint, false, null, null, null, null, null, :'nfl'::smallint) as sub_post \gset
select tests.ok((select subcategory_name from public.get_post(:'sub_post')) = 'NFL', 'post card carries the subcategory');
select tests.throws($$select public.create_post('x', $$ || :'sports' || $$::smallint, false, null, null, null, null, null, $$ || :'ai' || $$::smallint)$$,
                    'invalid_subcategory', 'subcategory must belong to the category');
select tests.throws($$select public.create_post('x', $$ || :'nfl' || $$::smallint)$$, 'invalid_category', 'a subcategory is not a post category');

-- verification is admin-controlled
select tests.throws($$update public.profiles set is_personality = true where id = auth.uid()$$, null, 'no direct write to the personality flag');
select tests.throws($$select public.update_personality_profile('Host', null, '[]', null, '{1}')$$, 'not_personality', 'non-personality cannot edit personality profile');
select tests.claims(:'a');
select public.submit_personality_application('Sports radio host', 'The Morning Drive',
  '[{"label":"Show","url":"https://example.com/show"}]', array[:'sports'::smallint], 'DM from the show''s official account') as app_a \gset
select tests.throws($$select public.submit_personality_application('Host', null, '[]', '{1}', 'again again again')$$, 'already_pending', 'one pending application at a time');
select tests.ok((select application_status from public.get_my_personality_status()) = 'pending', 'applicant sees own pending status');
select tests.claims(:'b');
select public.submit_personality_application('Podcast host', 'Two Takes Pod', '[]', array[:'sports'::smallint, :'ai'::smallint],
  'Email from the podcast domain') as app_b \gset
select tests.claims(:'mod');
select tests.ok((select count(*) from public.admin_list_personality_applications('pending') where id in (:'app_a', :'app_b')) = 2, 'moderators can see the queue');
select tests.throws($$select public.admin_review_personality_application('$$ || :'app_a' || $$', true)$$, 'forbidden', 'moderators cannot approve');
select tests.claims(:'c');
select tests.throws($$select * from public.admin_list_personality_applications()$$, 'forbidden', 'users cannot read applications');
select tests.claims(:'adm');
select tests.throws($$select public.admin_review_personality_application('$$ || :'app_b' || $$', false, '')$$, 'reason_required', 'rejection needs a reason');
select public.admin_review_personality_application(:'app_a', true);
select public.admin_review_personality_application(:'app_b', true, 'Confirmed via podcast email');
reset role;
select tests.ok((select is_personality from public.profiles where id = :'a'), 'approval sets the flag');
select tests.ok(exists (select 1 from public.moderation_actions where action = 'personality_approve' and target_user_id = :'a'), 'approval is audited');
select tests.ok(exists (select 1 from public.notifications where recipient_id = :'a' and type = 'personality_status'), 'applicant notified');
set role authenticated;

-- personality takes + People's Verdict
select tests.claims(:'a');
select public.create_post('Mahomes is already better than Brady.', :'sports'::smallint, false, null, null, null, null, null, :'nfl'::smallint) as take_a \gset
select public.create_post('Anonymous take from a host.', :'sports'::smallint, true) as anon_a \gset
select tests.throws($$select * from public.set_agreement('$$ || :'take_a' || $$', 'agree')$$, 'self_vote', 'no voting on your own take');
select tests.claims(:'c');
select public.create_post('Regular user take.', :'sports'::smallint) as take_c \gset
select tests.ok((select author_is_personality and author_public_role = 'Sports radio host' from public.get_post(:'take_a')), 'card shows personality + role');
select tests.ok((select not author_is_personality and author_public_role is null from public.get_post(:'anon_a')), 'anonymous take never shows personality');
select * from public.set_agreement(:'take_a', 'disagree');
select public.rate_post(:'take_a', 5::smallint);
select tests.ok((select disagree_count = 1 and agree_count = 0 and my_agreement = 'disagree' and rating_count = 1 and my_rating = 5
                   from public.get_post(:'take_a')), 'agreement and quality recorded separately');
select * from public.set_agreement(:'take_a', 'agree');
select tests.ok((select agree_count = 1 and disagree_count = 0 from public.get_post(:'take_a')), 'changing stance moves the count');
select tests.throws($$select * from public.set_agreement('$$ || :'take_a' || $$', 'maybe')$$, 'invalid_stance', 'stance validated');
select tests.throws($$select * from public.set_agreement('$$ || :'anon_a' || $$', 'agree')$$, 'agreement_unavailable', 'no agreement on anonymous personality take');
select tests.claims(:'b');
select tests.throws($$select * from public.set_agreement('$$ || :'take_c' || $$', 'agree')$$, 'agreement_unavailable', 'same error for a regular user''s take (no leak)');
select * from public.set_agreement(:'take_a', 'undecided');
select tests.claims(:'c');
select * from public.clear_agreement(:'take_a');
select tests.ok((select agree_count = 0 and undecided_count = 1 and my_agreement is null from public.get_post(:'take_a')), 'clearing removes only your vote');
select tests.throws($$select * from public.post_agreements$$, null, 'individual votes are not readable');
select tests.ok(exists (select 1 from public.get_arena_feed('latest') where id = :'take_a'), 'personality take in Arena feed');
select tests.ok(not exists (select 1 from public.get_arena_feed('latest') where id in (:'take_c', :'anon_a')), 'regular and anonymous takes not in Arena feed');
select tests.ok(exists (select 1 from public.get_arena_feed('trending', :'sports'::smallint, :'nfl'::smallint) where id = :'take_a'), 'Arena feed filters by subcategory');
select tests.ok(exists (select 1 from public.get_feed('latest', null, null, 50) where id = :'take_a'), 'personality take also in the regular feed');
select tests.ok((select count(*) from public.get_personalities()) >= 2, 'personalities listed');
select tests.ok((select public_role from public.get_personality(:'a')) = 'Sports radio host', 'personality details');
select tests.ok((select is_personality from public.get_profile(null, :'a')), 'profile card flags personality');

-- Host vs Host debate
select tests.throws($$select public.create_debate('$$ || :'a' || $$', 'Who is the GOAT quarterback?', 'Brady', $$ || :'sports' || $$::smallint)$$,
                    'not_personality', 'regular users cannot start debates');
select tests.claims(:'a');
select public.create_debate(:'b', 'Is Mahomes already better than Brady?', 'Mahomes already is', :'sports'::smallint, :'nfl'::smallint, false) as deb \gset
select tests.claims(:'c');
select tests.ok(public.get_debate(:'deb') is null, 'invited debate hidden from the public');
select tests.throws($$select public.respond_to_debate('$$ || :'deb' || $$', true, 'x')$$, 'not_found', 'outsiders cannot accept');
select tests.claims(:'a');
select tests.throws($$select public.submit_debate_round('$$ || :'deb' || $$', 'Opening!')$$, 'not_active', 'no rounds before acceptance');
select tests.claims(:'b');
select tests.ok(exists (select 1 from public.get_debates('invites') d where d ->> 'id' = :'deb'), 'invitee sees the invite');
select tests.ok(exists (select 1 from public.get_notifications() n where n.type = 'debate_invite' and n.debate_id = :'deb'),
                'invite notification carries debate_id (set at insert, visible to the push webhook)');
select tests.throws($$select public.respond_to_debate('$$ || :'deb' || $$', true, '')$$, 'position_required', 'invitee must state a position');
select public.respond_to_debate(:'deb', true, 'Brady is still the GOAT');
select tests.claims(:'c');
select tests.ok((public.get_debate(:'deb')) ->> 'status' = 'active', 'accepted debate is public');
select public.set_debate_follow(:'deb', true);
select tests.throws($$select public.submit_debate_round('$$ || :'deb' || $$', 'I want in')$$, 'not_participant', 'only debaters post rounds');
select tests.throws($$select * from public.vote_debate('$$ || :'deb' || $$', 'a')$$, 'too_early', 'voting waits for both openings');
select tests.claims(:'b');
select tests.throws($$select public.submit_debate_round('$$ || :'deb' || $$', 'Me first')$$, 'not_your_turn', 'turn order enforced');
select tests.claims(:'a');
select public.submit_debate_round(:'deb', 'Opening: three rings in five years.') as r1 \gset
select tests.claims(:'b');
select public.submit_debate_round(:'deb', 'Opening: seven rings.') as r2 \gset
select tests.claims(:'c');
select * from public.vote_debate(:'deb', 'a');
select * from public.set_agreement(:'r2', 'disagree');
select tests.ok((select count(*) from public.get_debate_rounds(:'deb')) = 2, 'rounds returned in order');
select tests.ok((select debate_id = :'deb' and debate_round_type = 'opening' and debate_side = 'b' from public.get_post(:'r2')), 'round post links back to its debate');
select tests.ok((public.get_debate(:'deb')) ->> 'votes_a' = '1', 'debate vote counted');
select tests.claims(:'mod');
select tests.ok((public.get_debate(:'deb')) ->> 'votes_a' is null and (public.get_debate(:'deb')) ->> 'total_votes' = '1',
                'non-voters see the total but not the split');
select tests.claims(null::uuid);
select tests.ok((public.get_debate(:'deb')) ->> 'votes_b' is null, 'signed-out visitors cannot read the split');
select tests.claims(:'c');
select tests.ok(exists (select 1 from public.notifications where type = 'debate_round' and debate_id = :'deb'), 'follower notified of new rounds');
select tests.claims(:'a');
select tests.throws($$select * from public.vote_debate('$$ || :'deb' || $$', 'a')$$, 'participant', 'debaters cannot vote');
select public.submit_debate_round(:'deb', 'Rebuttal: longevity is not quality.');
select tests.claims(:'b');
select public.submit_debate_round(:'deb', 'Rebuttal: rings are the measure.');
select tests.ok((public.get_debate(:'deb')) ->> 'status' = 'voting', 'debate moves to voting after the last round');
select tests.throws($$select public.submit_debate_round('$$ || :'deb' || $$', 'One more thing')$$, 'not_active', 'no rounds after the debate ends');
reset role;
update public.arena_debates set voting_ends_at = now() - interval '1 minute' where id = :'deb';
select tests.ok(private.close_due_debates() = 1, 'job closes finished debates');
select tests.ok(exists (select 1 from public.notifications where type = 'debate_result' and debate_id = :'deb' and recipient_id = :'c'), 'result notification sent');
set role authenticated;

-- personality battles
select tests.claims(:'a');
select public.create_battle('Best QB of the decade?', 'Mahomes', :'sports'::smallint, :'b', 24) as pb \gset
select tests.ok(exists (select 1 from public.get_personality_battles() where id = :'pb'), 'battle between personalities is a personality battle');
select tests.claims(:'c');
select public.create_battle('Pizza or tacos?', 'Pizza', :'sports'::smallint, null, 24) as ub \gset
select tests.ok(not exists (select 1 from public.get_personality_battles() where id = :'ub'), 'user battles stay out of the Arena list');

-- analytics: personalities only, no invented view counts
select tests.throws($$select public.get_personality_analytics(30)$$, 'not_personality', 'analytics are personality-only');
select tests.claims(:'a');
select tests.ok((public.get_personality_analytics(30) ->> 'views_tracked')::boolean = false, 'analytics says views are not tracked');
select tests.ok((public.get_personality_analytics(30) ->> 'ratings_total')::int >= 1, 'analytics counts ratings received');

-- revocation
select tests.claims(:'adm');
select public.admin_revoke_personality(:'a', 'Account control could not be confirmed');
select tests.claims(:'c');
select tests.ok((select not author_is_personality from public.get_post(:'take_a')), 'revoked: badge gone from existing takes');
select tests.throws($$select * from public.set_agreement('$$ || :'take_a' || $$', 'agree')$$, 'agreement_unavailable', 'revoked: no new agreement votes');
select tests.ok(not exists (select 1 from public.get_personalities() where id = :'a'), 'revoked: not listed');
reset role;
select tests.ok(exists (select 1 from public.moderation_actions where action = 'personality_revoke' and target_user_id = :'a'), 'revocation is audited');

-- link validation + featured targets
select tests.throws($$select private.clean_links('[{"url":"http://insecure.com"}]')$$, 'invalid_link', 'links must be https');
select tests.ok(private.clean_links('[{"label":"Show","url":"https://example.com/x"},{"url":""}]') = '[{"label":"Show","url":"https://example.com/x"}]'::jsonb, 'links normalised, blanks dropped');
insert into public.featured_content (target_type, target_id, placement) values ('personality', :'b', 'arena');
set role authenticated;
select tests.claims(:'c');
select tests.ok((select is_featured from public.get_personalities(null, 'featured') where id = :'b'), 'featured personalities');
reset role;
-- unfeature by target (staff only, audited)
set role authenticated;
select tests.claims(:'c');
select tests.throws($$select public.admin_unfeature_target('personality', '$$ || :'b' || $$')$$, 'forbidden', 'users cannot unfeature');
select tests.claims(:'mod');
select tests.ok(public.admin_unfeature_target('personality', :'b') = 1, 'staff end the active featuring');
select tests.ok(not coalesce((select is_featured from public.get_personalities() where id = :'b'), false), 'no longer featured');
reset role;
select tests.ok(exists (select 1 from public.moderation_actions where action = 'unfeature' and target_id = :'b'), 'unfeature audited');
