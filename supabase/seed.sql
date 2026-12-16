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
