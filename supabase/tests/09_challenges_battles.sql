-- Challenges and Hot Take Battles.
select tests.create_user('orig') as orig \gset
select tests.create_user('challenger') as challenger \gset
select tests.create_user('voter') as voter \gset

set role authenticated;
select tests.claims(:'orig');
select public.create_post('College is a complete waste of money.', 13::smallint) as post \gset
select tests.throws($$select public.create_post('No it isn''t', 13::smallint, false, '$$ || :'post' || $$')$$, 'self_challenge', 'cannot challenge own take');

select tests.claims(:'challenger');
select public.create_post('College is still one of the best investments most people can make.', 13::smallint, false, :'post') as ch \gset
select tests.ok((select kind = 'challenge' and parent_post_id = :'post' from public.get_post(:'ch')), 'challenge links to original');
select tests.ok((select parent_body from public.get_post(:'ch')) like 'College is a complete%', 'challenge carries original preview');
select tests.ok((select challenge_count from public.get_post(:'post')) = 1, 'challenge_count incremented');
select tests.ok(exists (select 1 from public.get_challenges(:'post') where id = :'ch'), 'get_challenges lists it');

-- challenges are rateable / commentable like any take
select tests.claims(:'voter');
select tests.ok((select rating_count from public.rate_post(:'ch', 4::smallint)) = 1, 'challenge can be rated');
select public.create_comment('Good counter.', :'ch');
select tests.claims(:'orig');
select tests.ok(exists (select 1 from public.get_notifications() where type = 'challenge' and actor_id = :'challenger'),
                'original author notified of public challenge');

-- battles
select tests.claims(:'orig');
select public.create_battle('Is working from home more productive?', 'WFH makes employees less productive.') as battle \gset
select tests.throws($$select public.join_battle('$$ || :'battle' || $$', 'me again')$$, 'self_battle', 'cannot battle yourself');
select tests.claims(:'voter');
select tests.throws($$select * from public.vote_battle('$$ || :'battle' || $$', 'a')$$, 'not_voting', 'cannot vote before opponent joins');
select tests.claims(:'challenger');
select public.join_battle(:'battle', 'WFH makes employees more productive.');
select tests.throws($$select * from public.vote_battle('$$ || :'battle' || $$', 'a')$$, 'participant_vote', 'participants cannot vote');

select tests.claims(:'voter');
select tests.ok((select votes_a from public.vote_battle(:'battle', 'a')) = 1, 'vote counted');
select tests.ok((select votes_a = 0 and votes_b = 1 from public.vote_battle(:'battle', 'b')), 'changing vote moves it, no double count');
select public.vote_battle(:'battle', 'b');
select tests.ok((select votes_b from public.get_battles('active') where id = :'battle') = 1, 'repeat vote ignored');
select tests.ok((select my_vote from public.get_battles('active') where id = :'battle') = 'b', 'my_vote returned');
select public.create_comment('Team B!', null, :'battle');
select tests.ok((select comment_count from public.get_battles('active') where id = :'battle') = 1, 'battle comments');

-- close & winner
reset role;
update public.battles set voting_ends_at = now() - interval '1 minute' where id = :'battle';
select tests.ok(private.close_due_battles() = 1, 'due battle closed');
select tests.ok((select winner_side from public.battles where id = :'battle') = 'b', 'winner computed');
select tests.ok(exists (select 1 from public.notifications where recipient_id = :'challenger' and type = 'battle_won'), 'winner notified');
