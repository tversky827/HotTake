-- Rating system: one rating per user, changeable, aggregated server-side,
-- no self-rating, anonymous posting != anonymous voting, controversy metric.
select tests.create_user('poster') as poster \gset

set role authenticated;
select tests.claims(:'poster');
select public.create_post('Cereal is a soup.', 1::smallint, true) as post \gset

-- self-rating blocked, even on anonymous posts
select tests.throws($$select * from public.rate_post('$$ || :'post' || $$', 5::smallint)$$, 'self_rating', 'cannot rate own (anonymous) take');

-- 10 raters
reset role;
select set_config('t.raters', array_agg(tests.create_user('rater' || lpad(g::text, 2, '0')) order by g)::text, false)
  from generate_series(1, 10) g;
select set_config('t.post', :'post', false);
set role authenticated;

do $$
declare r uuid; i int := 0; v smallint;
  ids uuid[] := current_setting('t.raters')::uuid[];
  post uuid := current_setting('t.post')::uuid;
begin
  foreach r in array ids loop
    i := i + 1;
    perform tests.claims(r);
    -- 5 x "1" and 5 x "5" => maximally divided
    v := case when i <= 5 then 1 else 5 end;
    perform public.rate_post(post, v);
  end loop;
end $$;

select tests.claims(:'poster');
select tests.ok((select rating_count from public.get_post(:'post')) = 10, '10 ratings counted');
select tests.ok((select avg_rating from public.get_post(:'post')) = 3.00, 'average computed server-side = 3.00');
select tests.ok((select r1 = 5 and r5 = 5 and r2 = 0 from public.get_post(:'post')), 'distribution stored');
select tests.ok((select controversy from public.get_post(:'post')) = 1, 'split 1/5 ratings => controversy 1.0');

-- change a rating: count stays, distribution moves
select (current_setting('t.raters')::uuid[])[1] as r1user \gset
select tests.claims(:'r1user');
select tests.ok((select rating_count from public.rate_post(:'post', 4::smallint)) = 10, 'changing rating keeps count at 10');
select tests.ok((select r1 = 4 and r4 = 1 from public.get_post(:'post')), 'distribution updated after change');
select tests.ok((select my_rating from public.get_post(:'post')) = 4, 'my_rating reflects change');
-- same value again is a no-op (no duplicate, no event)
select public.rate_post(:'post', 4::smallint);
select tests.ok((select rating_count from public.get_post(:'post')) = 10, 'repeat vote does not inflate count');

select tests.throws($$select * from public.rate_post('$$ || :'post' || $$', 6::smallint)$$, 'invalid_rating', 'rating 6 rejected');
select tests.throws($$select * from public.rate_post('$$ || :'post' || $$', 0::smallint)$$, 'invalid_rating', 'rating 0 rejected');

reset role;
select tests.ok((select count(*) from public.post_ratings where post_id = :'post') = 10, 'exactly one rating row per user');
select tests.ok((select count(*) from public.rating_events where post_id = :'post' and user_id = :'r1user') = 2,
                'rating change logged for abuse detection (insert + change)');
select tests.ok((select rating_count = r1 + r2 + r3 + r4 + r5 from public.post_stats where post_id = :'post'), 'stats internally consistent');

-- clear rating
set role authenticated;
select tests.claims(:'r1user');
select public.clear_rating(:'post');
select tests.ok((select rating_count from public.get_post(:'post')) = 9, 'clearing rating decrements count');

-- controversy hidden below threshold
select tests.claims(:'poster');
select public.create_post('Tea > coffee.', 1::smallint) as post2 \gset
select tests.claims(:'r1user');
select public.rate_post(:'post2', 5::smallint);
select tests.ok((select controversy is null from public.get_post(:'post2')), 'controversy hidden under 10 ratings');

-- rating milestone notification at 10 ratings went to poster without actor
select tests.claims(:'poster');
select tests.ok(exists (select 1 from public.get_notifications() where type = 'rating_milestone' and actor_id is null),
                'milestone notification sent at 10 ratings');
reset role;
