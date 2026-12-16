-- Pure scoring function properties.
select tests.ok((select controversy from public.compute_post_scores(50,0,0,0,50,0,0,0,now())) = 1,
                'even 1/5 split => max controversy');
select tests.ok((select controversy from public.compute_post_scores(0,0,0,0,100,0,0,0,now())) = 0,
                'unanimous 5s => zero controversy');
select tests.ok((select controversy from public.compute_post_scores(100,0,0,0,0,0,0,0,now())) = 0,
                'unanimous 1s => zero controversy');
-- high-rated agreed vs low-rated agreed vs divided are distinguishable
select tests.ok((select quality from public.compute_post_scores(0,0,0,10,90,0,0,0,now()))
              > (select quality from public.compute_post_scores(90,10,0,0,0,0,0,0,now())), 'quality separates good from bad');
select tests.ok((select controversy from public.compute_post_scores(45,5,0,5,45,0,0,0,now()))
              > (select controversy from public.compute_post_scores(0,0,0,10,90,0,0,0,now())) + 0.5, 'divided beats agreed on controversy');
-- Bayesian quality: a single 5 doesn't beat 200 ratings averaging 4.6
select tests.ok((select quality from public.compute_post_scores(0,0,0,1,0,0,0,0,now()) ) < 4, 'one rating is shrunk toward prior');
select tests.ok((select quality from public.compute_post_scores(0,0,0,0,1,0,0,0,now()))
              < (select quality from public.compute_post_scores(0,0,10,60,130,0,0,0,now())), 'volume of strong ratings wins');
-- time decay: same engagement, 2 days newer wins
select tests.ok((select hot from public.compute_post_scores(10,10,10,10,10,20,2,0,now() - interval '2 days'))
              < (select hot from public.compute_post_scores(1,1,1,1,1,2,0,0,now())), 'recency beats old engagement (no permanent domination)');
