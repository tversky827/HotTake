-- Battle cards: hidden vote split, effective status, can_join, invites, notifications.
select tests.create_user('creator1') as creator \gset
select tests.create_user('rival01') as rival \gset
select tests.create_user('voter01') as voter \gset
select tests.create_user('lurker1') as lurker \gset
select tests.create_user('invitee1') as invitee \gset

set role authenticated;
select tests.claims(:'creator');
select public.create_battle('Cats are better than dogs?', 'Cats, obviously.') as battle \gset
select public.create_battle('Invite only: tabs vs spaces', 'Tabs.', null, :'invitee') as invite_battle \gset

-- open battle, before anyone joins
select tests.claims(:'lurker');
select tests.ok((select status from public.get_battle(:'battle')) = 'open', 'new battle is open');
select tests.ok((select can_join from public.get_battle(:'battle')), 'others can join an open battle');
select tests.ok(not (select can_join from public.get_battle(:'invite_battle')), 'non-invitee cannot join invite-only battle');
select tests.ok((select invited_username from public.get_battle(:'invite_battle')) = 'invitee1', 'invited username shown');
select tests.ok((select count(*) from public.get_battles('open') where id in (:'battle', :'invite_battle')) = 2, 'open filter');
select tests.claims(:'creator');
select tests.ok(not (select can_join from public.get_battle(:'battle')), 'creator cannot join own battle');
select tests.ok((select my_side from public.get_battle(:'battle')) = 'a', 'creator sees my_side = a');
select tests.ok((select count(*) from public.get_battles('mine') where id = :'battle') = 1, 'mine filter');

-- invite notification
select tests.claims(:'invitee');
select tests.ok(exists (select 1 from public.get_notifications() where type = 'battle_engagement' and battle_id = :'invite_battle'),
                'invited user notified');
select tests.ok((select can_join from public.get_battle(:'invite_battle')), 'invitee can join');

-- join -> voting, creator notified
select tests.claims(:'rival');
select public.join_battle(:'battle', 'Dogs, obviously.');
select tests.ok((select status from public.get_battle(:'battle')) = 'voting', 'battle moves to voting');
select tests.ok((select b_username from public.get_battle(:'battle')) = 'rival01', 'side b filled');
select tests.claims(:'creator');
select tests.ok(exists (select 1 from public.get_notifications() where type = 'battle_engagement' and battle_id = :'battle' and actor_id = :'rival'),
                'creator notified when opponent joins');

-- vote split hidden until you vote
select tests.claims(:'voter');
select public.vote_battle(:'battle', 'a');
select tests.claims(:'lurker');
select tests.ok((select votes_a is null and votes_b is null and not votes_visible from public.get_battle(:'battle')),
                'non-voter cannot see the split');
select tests.ok((select total_votes from public.get_battle(:'battle')) = 1, 'total votes always visible');
select tests.claims(:'voter');
select tests.ok((select votes_a = 1 and votes_visible from public.get_battle(:'battle')), 'voter sees the split');
select tests.claims(:'rival');
select tests.ok((select votes_visible from public.get_battle(:'battle')), 'participant sees the split');

-- signed out
reset role;
set role anon;
select tests.claims(null);
select tests.ok((select topic from public.get_battle(:'battle')) is not null, 'anon can read a battle');
select tests.ok(not (select votes_visible from public.get_battle(:'battle')), 'anon cannot see the split of a live battle');
select tests.ok(not (select can_join from public.get_battle(:'battle')), 'anon cannot join');
select tests.throws($$select * from public.vote_battle('$$ || :'battle' || $$', 'a')$$, null, 'anon cannot vote');

-- past the window: reads as closed with a winner even before the close job runs
reset role;
update public.battles set voting_ends_at = now() - interval '1 minute' where id = :'battle';
set role authenticated;
select tests.claims(:'lurker');
select tests.ok((select status = 'closed' and winner_side = 'a' and votes_visible from public.get_battle(:'battle')),
                'expired battle reads as closed with winner and visible split');
select tests.throws($$select * from public.vote_battle('$$ || :'battle' || $$', 'b')$$, 'not_voting', 'cannot vote after window');

-- blocking hides the battle
select tests.claims(:'rival');
select public.block_user(:'lurker');
select tests.claims(:'lurker');
select tests.ok((select id from public.get_battle(:'battle')) is null, 'battle with a blocked participant is hidden');
select tests.ok((select count(*) from public.get_user_battles(:'creator') where id = :'battle') = 0, 'hidden from profile battles too');
reset role;
