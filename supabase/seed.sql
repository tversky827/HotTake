-- =============================================================================
-- DEVELOPMENT FIXTURES ONLY — loaded by `supabase db reset` on a LOCAL stack.
-- Never run against production. All accounts use the @dev.hottake.local domain.
-- =============================================================================
insert into auth.users (id, email) values
  ('00000000-0000-4000-8000-000000000001', 'maya@dev.hottake.local'),
  ('00000000-0000-4000-8000-000000000002', 'dre@dev.hottake.local'),
  ('00000000-0000-4000-8000-000000000003', 'sam@dev.hottake.local')
on conflict do nothing;

update public.profiles p set username = v.u, display_name = v.d, bio = v.b, onboarded_at = now()
from (values
  ('00000000-0000-4000-8000-000000000001'::uuid, 'maya', 'Maya (dev)', 'Dev fixture account'),
  ('00000000-0000-4000-8000-000000000002'::uuid, 'dre', 'Dre (dev)', 'Dev fixture account'),
  ('00000000-0000-4000-8000-000000000003'::uuid, 'sam', 'Sam (dev)', 'Dev fixture account')
) as v(id, u, d, b) where p.id = v.id;

insert into public.posts (author_id, category_id, body, is_anonymous) values
  ('00000000-0000-4000-8000-000000000001', 13, '[DEV] College is a complete waste of money for most people.', false),
  ('00000000-0000-4000-8000-000000000002', 6,  '[DEV] Breakfast for dinner beats dinner for dinner.', false),
  ('00000000-0000-4000-8000-000000000003', 7,  '[DEV] Most meetings should have been an email.', true),
  ('00000000-0000-4000-8000-000000000001', 3,  '[DEV] The regular season is pointless in every major sport.', false);

-- ---------------------------------------------------------------------------
-- Arena fixtures. FICTIONAL personalities for local development only. They
-- are not real people, and none of these names should ever reach production.
-- ---------------------------------------------------------------------------
insert into auth.users (id, email) values
  ('00000000-0000-4000-8000-000000000011', 'host.fixture@dev.hottake.local'),
  ('00000000-0000-4000-8000-000000000012', 'pod.fixture@dev.hottake.local')
on conflict do nothing;

update public.profiles p set username = v.u, display_name = v.d, bio = v.b, onboarded_at = now(), is_personality = true
from (values
  ('00000000-0000-4000-8000-000000000011'::uuid, 'dev_radio_host', 'Radio Host (DEV FIXTURE)', 'Fictional sports host for local testing'),
  ('00000000-0000-4000-8000-000000000012'::uuid, 'dev_podcaster', 'Podcaster (DEV FIXTURE)', 'Fictional tech podcaster for local testing')
) as v(id, u, d, b) where p.id = v.id;

insert into public.personality_profiles (user_id, public_role, affiliation, verified_at) values
  ('00000000-0000-4000-8000-000000000011', 'Sports radio host (fixture)', 'Fictional Morning Show', now()),
  ('00000000-0000-4000-8000-000000000012', 'Tech podcaster (fixture)', 'Fictional Pod', now())
on conflict do nothing;
insert into public.personality_categories (user_id, category_id)
select '00000000-0000-4000-8000-000000000011'::uuid, id from public.categories where slug = 'sports'
union all select '00000000-0000-4000-8000-000000000012'::uuid, id from public.categories where slug in ('technology', 'business')
on conflict do nothing;

insert into public.posts (author_id, category_id, subcategory_id, body)
select '00000000-0000-4000-8000-000000000011'::uuid, c.id, s.id, '[DEV] A running back has never been worth a top-10 pick.'
  from public.categories c join public.categories s on s.parent_id = c.id and s.slug = 'sports-nfl' where c.slug = 'sports'
union all
select '00000000-0000-4000-8000-000000000012'::uuid, c.id, s.id, '[DEV] Most AI startups are a feature, not a company.'
  from public.categories c join public.categories s on s.parent_id = c.id and s.slug = 'tech-ai' where c.slug = 'technology';
