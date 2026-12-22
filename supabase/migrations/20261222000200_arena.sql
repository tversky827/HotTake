-- =============================================================================
-- HOT TAKE — The Arena (part 2 of 2). Design: docs/ARENA.md
--
--   * category tree (subcategories) + Arena flags on the existing categories
--   * Verified Personalities: admin-controlled flag, profile extras, applications
--   * People's Verdict: agreement votes, separate from the 1–5 Take Quality rating
--   * Host vs Host debates whose rounds are ordinary posts (kind = 'debate')
--   * personality battles (existing battles, host_type = 'creator')
--   * trending personalities, Arena feed, creator analytics
--
-- Everything goes through SECURITY DEFINER RPCs; new tables get RLS with no
-- policies (deny by default), like the rest of the schema.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. Categories: one level of subcategories, Arena metadata
-- ---------------------------------------------------------------------------
alter table public.categories
  add column parent_id   smallint references public.categories (id) on delete cascade,
  add column is_arena    boolean not null default false,
  add column description text check (description is null or char_length(description) <= 200),
  add column color       text check (color is null or color ~ '^#[0-9A-Fa-f]{6}$'),
  add column icon        text check (icon is null or icon ~ '^[a-z0-9-]{1,40}$');   -- Ionicons name
create index categories_parent on public.categories (parent_id, sort_order) where parent_id is not null;

create or replace function private.check_category_depth()
returns trigger language plpgsql as $$
begin
  if new.parent_id is not null then
    if new.parent_id = new.id
       or exists (select 1 from public.categories where id = new.parent_id and parent_id is not null)
       or exists (select 1 from public.categories where parent_id = new.id) then
      raise exception 'categories support exactly one level of subcategories' using errcode = 'check_violation';
    end if;
  end if;
  return new;
end $$;
create trigger categories_depth before insert or update of parent_id on public.categories
  for each row execute function private.check_category_depth();

-- The five launch Arena categories reuse the existing rows.
update public.categories set is_arena = true, name = 'Sports', color = '#FF5A36', icon = 'trophy',
       description = 'Hosts, analysts and fans arguing about the games.' where slug = 'sports';
update public.categories set is_arena = true, name = 'Politics', color = '#4C7DFF', icon = 'megaphone',
       description = 'Commentators and the public on policy, elections and power.' where slug = 'politics';
update public.categories set is_arena = true, name = 'Entertainment & Pop Culture', color = '#B65CFF', icon = 'film',
       description = 'Movies, TV, music and the people everyone is talking about.' where slug = 'entertainment';
update public.categories set is_arena = true, name = 'Business & Money', color = '#21C17A', icon = 'briefcase',
       description = 'Founders, investors and operators on building and money.' where slug = 'business';
update public.categories set is_arena = true, name = 'Technology & AI', color = '#1FB6D9', icon = 'hardware-chip',
       description = 'AI, gadgets, platforms and where tech is going.' where slug = 'technology';
alter table public.categories add column arena_sort smallint not null default 100;
update public.categories c set arena_sort = s.o
  from (values ('sports', 1), ('politics', 2), ('entertainment', 3), ('business', 4), ('technology', 5)) s(slug, o)
 where c.slug = s.slug;

insert into public.categories (slug, name, sort_order, parent_id)
select s.slug, s.name, s.ord, p.id
  from (values
    ('sports', 'sports-nfl', 'NFL', 1), ('sports', 'sports-nba', 'NBA', 2), ('sports', 'sports-mlb', 'MLB', 3),
    ('sports', 'sports-nhl', 'NHL', 4), ('sports', 'sports-college', 'College Sports', 5),
    ('sports', 'sports-soccer', 'Soccer', 6), ('sports', 'sports-combat', 'MMA / Boxing', 7),
    ('sports', 'sports-golf', 'Golf', 8), ('sports', 'sports-fantasy', 'Fantasy Sports', 9),
    ('sports', 'sports-media', 'Sports Media', 10),
    ('politics', 'politics-us', 'US Politics', 1), ('politics', 'politics-elections', 'Elections', 2),
    ('politics', 'politics-foreign', 'Foreign Policy', 3), ('politics', 'politics-economics', 'Economics', 4),
    ('politics', 'politics-government', 'Government', 5), ('politics', 'politics-policy', 'Public Policy', 6),
    ('politics', 'politics-commentary', 'Political Commentary', 7),
    ('entertainment', 'ent-movies', 'Movies', 1), ('entertainment', 'ent-tv', 'Television', 2),
    ('entertainment', 'ent-music', 'Music', 3), ('entertainment', 'ent-celebrities', 'Celebrities', 4),
    ('entertainment', 'ent-reality', 'Reality TV', 5), ('entertainment', 'ent-comedy', 'Comedy', 6),
    ('entertainment', 'ent-streaming', 'Streaming', 7),
    ('business', 'biz-entrepreneurship', 'Entrepreneurship', 1), ('business', 'biz-investing', 'Investing', 2),
    ('business', 'biz-startups', 'Startups', 3), ('business', 'biz-real-estate', 'Real Estate', 4),
    ('business', 'biz-personal-finance', 'Personal Finance', 5), ('business', 'biz-leadership', 'Leadership', 6),
    ('technology', 'tech-ai', 'Artificial Intelligence', 1), ('technology', 'tech-consumer', 'Consumer Technology', 2),
    ('technology', 'tech-social', 'Social Media', 3), ('technology', 'tech-startups', 'Startups', 4),
    ('technology', 'tech-future', 'Future of Technology', 5)
  ) s(parent_slug, slug, name, ord)
  join public.categories p on p.slug = s.parent_slug
on conflict (slug) do nothing;

alter table public.posts add column subcategory_id smallint references public.categories (id);
create index posts_subcategory on public.posts (subcategory_id, created_at desc) where subcategory_id is not null;

-- Top-level categories only, everywhere the app already lists categories
-- (compose, onboarding interests, Discover filters).
create or replace function public.get_categories()
returns table (id smallint, slug text, name text, emoji text, sort_order smallint)
language sql stable security definer set search_path = public as $$
  select id, slug, name, emoji, sort_order from public.categories
   where is_active and parent_id is null order by sort_order, name;
$$;

create or replace function public.get_arena_categories()
returns table (id smallint, slug text, name text, description text, color text, icon text, sort_order smallint,
               subcategories jsonb)
language sql stable security definer set search_path = public as $$
  select c.id, c.slug, c.name, c.description, c.color, c.icon, c.arena_sort,
         coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'slug', s.slug, 'name', s.name) order by s.sort_order, s.name)
                     from public.categories s where s.parent_id = c.id and s.is_active), '[]'::jsonb)
    from public.categories c
   where c.is_arena and c.is_active and c.parent_id is null
   order by c.arena_sort, c.name;
$$;

-- Subcategories of any category (compose uses this after a category is picked).
create or replace function public.get_subcategories(p_category_id smallint)
returns table (id smallint, slug text, name text)
language sql stable security definer set search_path = public as $$
  select id, slug, name from public.categories
   where parent_id = p_category_id and is_active order by sort_order, name;
$$;

-- ---------------------------------------------------------------------------
-- 2. Verified Personalities
-- ---------------------------------------------------------------------------
alter table public.profiles add column is_personality boolean not null default false;
create index profiles_personality on public.profiles (id) where is_personality;

create table public.personality_profiles (
  user_id      uuid primary key references public.profiles (id) on delete cascade,
  public_role  text check (public_role is null or char_length(btrim(public_role)) between 2 and 80),
  affiliation  text check (affiliation is null or char_length(btrim(affiliation)) <= 80),
  cover_path   text,
  links        jsonb not null default '[]'::jsonb check (jsonb_typeof(links) = 'array' and jsonb_array_length(links) <= 5),
  verified_at  timestamptz,
  verified_by  uuid references public.profiles (id) on delete set null,
  revoked_at   timestamptz,
  updated_at   timestamptz not null default now()
);

create table public.personality_categories (
  user_id     uuid not null references public.profiles (id) on delete cascade,
  category_id smallint not null references public.categories (id) on delete cascade,
  primary key (user_id, category_id)
);
create index personality_categories_cat on public.personality_categories (category_id);

create table public.personality_applications (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references public.profiles (id) on delete cascade,
  public_role   text not null check (char_length(btrim(public_role)) between 2 and 80),
  affiliation   text check (affiliation is null or char_length(btrim(affiliation)) <= 80),
  links         jsonb not null default '[]'::jsonb,
  category_ids  smallint[] not null default '{}',
  evidence      text not null check (char_length(btrim(evidence)) between 10 and 1000),
  status        text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'withdrawn')),
  reviewer_id   uuid references public.profiles (id) on delete set null,
  review_note   text,
  created_at    timestamptz not null default now(),
  reviewed_at   timestamptz
);
create unique index personality_applications_one_pending on public.personality_applications (user_id) where status = 'pending';
create index personality_applications_status on public.personality_applications (status, created_at);

insert into public.rate_limit_config (action, max_count, window_seconds, new_account_max) values
  ('personality_application', 3, 2592000, 1),
  ('agreement', 300, 3600, 100),
  ('debate', 10, 86400, 2),
  ('debate_vote', 200, 3600, 60)
on conflict (action) do nothing;

alter table public.moderation_actions drop constraint if exists moderation_actions_action_check;
alter table public.moderation_actions add constraint moderation_actions_action_check check (action in (
  'remove_content', 'restore_content', 'auto_review', 'auto_block',
  'suspend', 'ban', 'reinstate', 'warn',
  'dismiss_report', 'verify', 'unverify', 'set_role', 'set_creator',
  'feature', 'unfeature', 'category_update', 'daily_debate_create',
  'appeal_resolved', 'ml_review', 'ml_remove', 'ml_clear', 'reveal_author', 'suspension_expired',
  'personality_approve', 'personality_reject', 'personality_revoke', 'debate_cancel'));

alter table public.featured_content drop constraint if exists featured_content_target_type_check;
alter table public.featured_content add constraint featured_content_target_type_check
  check (target_type in ('post', 'battle', 'daily_debate', 'personality', 'debate'));
alter table public.featured_content drop constraint if exists featured_content_placement_check;
alter table public.featured_content add constraint featured_content_placement_check
  check (placement in ('discover', 'feed', 'leaderboard', 'arena'));

create or replace function private.is_personality(p_user uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select is_personality and status = 'active' from public.profiles where id = p_user), false);
$$;

-- Validates and normalises a links array: [{label, url}], https only, ≤5.
create or replace function private.clean_links(p_links jsonb)
returns jsonb language plpgsql immutable as $$
declare
  v_out jsonb := '[]'::jsonb;
  e jsonb;
  v_url text; v_label text;
begin
  if p_links is null or jsonb_typeof(p_links) <> 'array' then return '[]'::jsonb; end if;
  if jsonb_array_length(p_links) > 5 then
    perform private.fail('too_many_links', 'Add up to 5 links.');
  end if;
  for e in select * from jsonb_array_elements(p_links) loop
    v_url := btrim(coalesce(e ->> 'url', ''));
    v_label := left(btrim(coalesce(e ->> 'label', '')), 30);
    if v_url = '' then continue; end if;
    if v_url !~* '^https://[^\s/]+\.[^\s]{2,}$' or char_length(v_url) > 300 then
      perform private.fail('invalid_link', 'Links must be full https:// addresses.');
    end if;
    v_out := v_out || jsonb_build_array(jsonb_build_object('label', nullif(v_label, ''), 'url', v_url));
  end loop;
  return v_out;
end $$;

create or replace function private.valid_arena_categories(p_ids smallint[])
returns smallint[] language plpgsql stable security definer set search_path = public as $$
declare v smallint[];
begin
  select coalesce(array_agg(distinct c.id), '{}') into v
    from unnest(coalesce(p_ids, '{}')) i join public.categories c on c.id = i
   where c.is_arena and c.is_active and c.parent_id is null;
  if cardinality(v) > 5 then perform private.fail('too_many_categories', 'Pick up to 5 categories.'); end if;
  return v;
end $$;

create or replace function public.submit_personality_application(
  p_public_role text, p_affiliation text, p_links jsonb, p_category_ids smallint[], p_evidence text
) returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := private.require_active_user();
  v_id uuid;
  v_cats smallint[];
begin
  if private.is_personality(v_uid) then
    perform private.fail('already_personality', 'You''re already a Verified Personality.');
  end if;
  if exists (select 1 from public.personality_applications where user_id = v_uid and status = 'pending') then
    perform private.fail('already_pending', 'Your application is already being reviewed.');
  end if;
  if char_length(btrim(coalesce(p_public_role, ''))) < 2 then
    perform private.fail('role_required', 'Tell us your public role (for example: "Sports radio host").');
  end if;
  if char_length(btrim(coalesce(p_evidence, ''))) < 10 then
    perform private.fail('evidence_required', 'Tell us how we can confirm it''s really you.');
  end if;
  v_cats := private.valid_arena_categories(p_category_ids);
  if cardinality(v_cats) = 0 then perform private.fail('category_required', 'Pick at least one Arena category.'); end if;
  if private.content_check(coalesce(p_public_role, '') || ' ' || coalesce(p_affiliation, '')) = 'block' then
    perform private.fail('content_blocked', 'That breaks our Community Guidelines.');
  end if;
  perform private.check_rate_limit(v_uid, 'personality_application');
  insert into public.personality_applications (user_id, public_role, affiliation, links, category_ids, evidence)
  values (v_uid, btrim(p_public_role), nullif(btrim(coalesce(p_affiliation, '')), ''), private.clean_links(p_links),
          v_cats, btrim(p_evidence))
  returning id into v_id;
  return v_id;
end $$;

create or replace function public.withdraw_personality_application()
returns void language plpgsql security definer set search_path = public as $$
declare v_uid uuid := private.require_active_user(false);
begin
  update public.personality_applications set status = 'withdrawn', reviewed_at = now()
   where user_id = v_uid and status = 'pending';
end $$;

-- The caller's own personality status (never anyone else's application).
create or replace function public.get_my_personality_status()
returns table (is_personality boolean, application_id uuid, application_status text, review_note text,
               submitted_at timestamptz, reviewed_at timestamptz)
language sql stable security definer set search_path = public as $$
  select private.is_personality(auth.uid()), a.id, a.status, a.review_note, a.created_at, a.reviewed_at
    from (select 1) one
    left join lateral (select * from public.personality_applications
                        where user_id = auth.uid() order by created_at desc limit 1) a on true
   where auth.uid() is not null;
$$;

create or replace function public.update_personality_profile(
  p_public_role text, p_affiliation text, p_links jsonb, p_cover_path text, p_category_ids smallint[]
) returns void language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := private.require_active_user();
  v_cats smallint[];
begin
  if not private.is_personality(v_uid) then
    perform private.fail('not_personality', 'Only Verified Personalities can do that.');
  end if;
  if p_cover_path is not null and p_cover_path !~ ('^' || v_uid::text || '/') then
    perform private.fail('invalid_image', 'Invalid image.');
  end if;
  if char_length(btrim(coalesce(p_public_role, ''))) < 2 then
    perform private.fail('role_required', 'Add your public role.');
  end if;
  if private.content_check(coalesce(p_public_role, '') || ' ' || coalesce(p_affiliation, '')) = 'block' then
    perform private.fail('content_blocked', 'That breaks our Community Guidelines.');
  end if;
  v_cats := private.valid_arena_categories(p_category_ids);
  if cardinality(v_cats) = 0 then perform private.fail('category_required', 'Pick at least one Arena category.'); end if;
  update public.personality_profiles
     set public_role = btrim(p_public_role), affiliation = nullif(btrim(coalesce(p_affiliation, '')), ''),
         links = private.clean_links(p_links), cover_path = p_cover_path, updated_at = now()
   where user_id = v_uid;
  delete from public.personality_categories where user_id = v_uid and category_id <> all (v_cats);
  insert into public.personality_categories (user_id, category_id)
  select v_uid, unnest(v_cats) on conflict do nothing;
end $$;

-- Staff: applications. Email is included so staff can confirm account control.
create or replace function public.admin_list_personality_applications(p_status text default 'pending', p_limit integer default 50)
returns table (id uuid, user_id uuid, username text, display_name text, avatar_path text, email text,
               account_created_at timestamptz, follower_count bigint, public_role text, affiliation text,
               links jsonb, categories text[], evidence text, status text, review_note text,
               reviewer_username text, created_at timestamptz, reviewed_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  perform private.require_staff();
  return query
    select a.id, a.user_id, p.username::text, p.display_name, p.avatar_path, u.email::text, p.created_at,
           (select count(*) from public.follows f where f.following_id = p.id),
           a.public_role, a.affiliation, a.links,
           array(select c.name from public.categories c where c.id = any (a.category_ids) order by c.arena_sort),
           a.evidence, a.status, a.review_note, r.username::text, a.created_at, a.reviewed_at
      from public.personality_applications a
      join public.profiles p on p.id = a.user_id
      left join auth.users u on u.id = a.user_id
      left join public.profiles r on r.id = a.reviewer_id
     where p_status is null or a.status = p_status
     order by case when a.status = 'pending' then a.created_at end asc, a.reviewed_at desc nulls last
     limit least(greatest(coalesce(p_limit, 50), 1), 200);
end $$;

create or replace function public.admin_review_personality_application(p_id uuid, p_approve boolean, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_admin uuid := private.require_staff('admin');
  a public.personality_applications;
begin
  select * into a from public.personality_applications where id = p_id for update;
  if not found or a.status <> 'pending' then
    perform private.fail('not_pending', 'This application has already been handled.');
  end if;
  if not p_approve and char_length(btrim(coalesce(p_note, ''))) < 5 then
    perform private.fail('reason_required', 'Give the applicant a reason (5+ characters).');
  end if;
  update public.personality_applications
     set status = case when p_approve then 'approved' else 'rejected' end,
         reviewer_id = v_admin, review_note = nullif(btrim(coalesce(p_note, '')), ''), reviewed_at = now()
   where id = p_id;
  if p_approve then
    update public.profiles set is_personality = true where id = a.user_id;
    insert into public.personality_profiles (user_id, public_role, affiliation, links, verified_at, verified_by)
    values (a.user_id, a.public_role, a.affiliation, a.links, now(), v_admin)
    on conflict (user_id) do update set public_role = excluded.public_role, affiliation = excluded.affiliation,
      links = excluded.links, verified_at = now(), verified_by = v_admin, revoked_at = null, updated_at = now();
    delete from public.personality_categories where user_id = a.user_id;
    insert into public.personality_categories (user_id, category_id)
    select a.user_id, unnest(a.category_ids) on conflict do nothing;
  end if;
  insert into public.moderation_actions (moderator_id, action, target_type, target_id, target_user_id, reason)
  values (v_admin, case when p_approve then 'personality_approve' else 'personality_reject' end,
          'personality_application', p_id, a.user_id, p_note);
  perform private.notify(a.user_id, 'personality_status', null,
    p_data => jsonb_build_object('approved', p_approve, 'note', p_note));
end $$;

create or replace function public.admin_revoke_personality(p_user_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
declare v_admin uuid := private.require_staff('admin');
begin
  if char_length(btrim(coalesce(p_reason, ''))) < 5 then
    perform private.fail('reason_required', 'Give a reason (5+ characters).');
  end if;
  update public.profiles set is_personality = false where id = p_user_id and is_personality;
  if not found then perform private.fail('not_personality', 'That account isn''t a Verified Personality.'); end if;
  update public.personality_profiles set revoked_at = now(), updated_at = now() where user_id = p_user_id;
  update public.featured_content set ends_at = now()
   where target_type = 'personality' and target_id = p_user_id and (ends_at is null or ends_at > now());
  insert into public.moderation_actions (moderator_id, action, target_type, target_id, target_user_id, reason)
  values (v_admin, 'personality_revoke', 'user', p_user_id, p_user_id, p_reason);
  perform private.notify(p_user_id, 'personality_status', null,
    p_data => jsonb_build_object('approved', false, 'revoked', true, 'note', p_reason));
end $$;

-- ---------------------------------------------------------------------------
-- 3. People's Verdict — agreement (separate from Take Quality ratings)
-- ---------------------------------------------------------------------------
create table public.post_agreements (
  post_id    uuid not null references public.posts (id) on delete cascade,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  stance     text not null check (stance in ('agree', 'disagree', 'undecided')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (post_id, user_id)
);
create index post_agreements_user on public.post_agreements (user_id, updated_at desc);
create index post_agreements_recent on public.post_agreements (updated_at desc);

alter table public.post_stats
  add column agree_count     integer not null default 0 check (agree_count >= 0),
  add column disagree_count  integer not null default 0 check (disagree_count >= 0),
  add column undecided_count integer not null default 0 check (undecided_count >= 0);

create or replace function private.on_agreement_change()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_post uuid := coalesce(new.post_id, old.post_id);
begin
  if tg_op = 'DELETE' and not exists (select 1 from public.posts where id = v_post) then return null; end if;
  if tg_op in ('UPDATE', 'DELETE') then
    execute format('update public.post_stats set %I = %I - 1, last_engaged_at = now() where post_id = $1',
                   old.stance || '_count', old.stance || '_count') using v_post;
  end if;
  if tg_op in ('INSERT', 'UPDATE') then
    execute format('update public.post_stats set %I = %I + 1, last_engaged_at = now() where post_id = $1',
                   new.stance || '_count', new.stance || '_count') using v_post;
  end if;
  return null;
end $$;
create trigger post_agreements_after after insert or update of stance or delete on public.post_agreements
  for each row execute function private.on_agreement_change();

-- Agreement is accepted only on PUBLIC takes by a current personality. The
-- same error is returned for anonymous takes whoever wrote them, so the
-- response can't be used to learn who is behind an anonymous take.
create or replace function private.agreement_target(p_post_id uuid, p_uid uuid)
returns public.posts language plpgsql stable security definer set search_path = public as $$
declare p public.posts;
begin
  select * into p from public.posts where id = p_post_id and deleted_at is null and moderation_status = 'published';
  if not found then perform private.fail('not_found', 'That take is no longer available.'); end if;
  if p.is_anonymous or not private.is_personality(p.author_id) then
    perform private.fail('agreement_unavailable', 'Agree/disagree voting is only on Arena takes.');
  end if;
  if p.author_id = p_uid then perform private.fail('self_vote', 'You can''t vote on your own take.'); end if;
  if private.is_blocked_between(p_uid, p.author_id) then
    perform private.fail('blocked', 'You can''t interact with this account.');
  end if;
  return p;
end $$;

create or replace function public.set_agreement(p_post_id uuid, p_stance text)
returns table (agree_count integer, disagree_count integer, undecided_count integer, my_agreement text)
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := private.require_active_user();
begin
  if p_stance not in ('agree', 'disagree', 'undecided') then
    perform private.fail('invalid_stance', 'Pick agree, disagree or undecided.');
  end if;
  perform private.agreement_target(p_post_id, v_uid);
  perform private.check_rate_limit(v_uid, 'agreement');
  insert into public.post_agreements (post_id, user_id, stance) values (p_post_id, v_uid, p_stance)
  on conflict (post_id, user_id) do update set stance = excluded.stance, updated_at = now()
   where public.post_agreements.stance <> excluded.stance;
  return query select s.agree_count, s.disagree_count, s.undecided_count, p_stance
                 from public.post_stats s where s.post_id = p_post_id;
end $$;

create or replace function public.clear_agreement(p_post_id uuid)
returns table (agree_count integer, disagree_count integer, undecided_count integer, my_agreement text)
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := private.require_active_user();
begin
  delete from public.post_agreements where post_id = p_post_id and user_id = v_uid;
  return query select s.agree_count, s.disagree_count, s.undecided_count, null::text
                 from public.post_stats s where s.post_id = p_post_id;
end $$;

-- ---------------------------------------------------------------------------
-- 4. Host vs Host debates. Each round is a post (kind = 'debate'), so it
--    gets ratings, agreement, comments, reports and moderation unchanged.
-- ---------------------------------------------------------------------------
alter table public.posts drop constraint challenge_has_parent;
alter table public.posts add constraint challenge_has_parent check (
  (kind = 'challenge' and parent_post_id is not null) or (kind <> 'challenge' and parent_post_id is null));

create table public.arena_debates (
  id               uuid primary key default gen_random_uuid(),
  topic            text not null check (char_length(btrim(topic)) between 5 and 140),
  category_id      smallint not null references public.categories (id),
  subcategory_id   smallint references public.categories (id),
  created_by       uuid references public.profiles (id) on delete set null,
  side_a_user      uuid not null references public.profiles (id) on delete cascade,
  side_b_user      uuid not null references public.profiles (id) on delete cascade,
  side_a_position  text not null check (char_length(btrim(side_a_position)) between 2 and 140),
  side_b_position  text check (side_b_position is null or char_length(btrim(side_b_position)) between 2 and 140),
  include_finals   boolean not null default true,
  -- invited: waiting for acceptance (private to participants + staff)
  status           text not null default 'invited'
                     check (status in ('invited', 'active', 'voting', 'closed', 'declined', 'cancelled')),
  a_accepted_at    timestamptz,
  b_accepted_at    timestamptz,
  voting_hours     smallint not null default 48 check (voting_hours between 1 and 168),
  voting_ends_at   timestamptz,
  votes_a          integer not null default 0,
  votes_b          integer not null default 0,
  moderation_status public.moderation_status not null default 'published',
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  constraint debate_two_people check (side_a_user <> side_b_user)
);
create index arena_debates_status on public.arena_debates (status, updated_at desc);
create index arena_debates_a on public.arena_debates (side_a_user, created_at desc);
create index arena_debates_b on public.arena_debates (side_b_user, created_at desc);

create table public.arena_debate_rounds (
  debate_id  uuid not null references public.arena_debates (id) on delete cascade,
  seq        smallint not null check (seq between 1 and 6),
  side       public.battle_side not null,
  round_type text not null check (round_type in ('opening', 'rebuttal', 'final')),
  post_id    uuid not null unique references public.posts (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (debate_id, seq)
);

create table public.arena_debate_votes (
  debate_id  uuid not null references public.arena_debates (id) on delete cascade,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  side       public.battle_side not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (debate_id, user_id)
);

create table public.arena_debate_follows (
  debate_id  uuid not null references public.arena_debates (id) on delete cascade,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (debate_id, user_id)
);
create index arena_debate_follows_user on public.arena_debate_follows (user_id);

alter table public.notifications add column debate_id uuid references public.arena_debates (id) on delete cascade;

create or replace function private.on_debate_vote_change()
returns trigger language plpgsql security definer set search_path = public as $$
declare v uuid := coalesce(new.debate_id, old.debate_id);
begin
  update public.arena_debates d set
    votes_a = (select count(*) from public.arena_debate_votes where debate_id = v and side = 'a'),
    votes_b = (select count(*) from public.arena_debate_votes where debate_id = v and side = 'b')
   where d.id = v;
  return null;
end $$;
create trigger arena_debate_votes_after after insert or update of side or delete on public.arena_debate_votes
  for each row execute function private.on_debate_vote_change();

-- Round schedule: 1 A opening, 2 B opening, 3 A rebuttal, 4 B rebuttal, 5 A final, 6 B final.
create or replace function private.debate_round_spec(p_seq integer)
returns table (side public.battle_side, round_type text) language sql immutable as $$
  select case when p_seq % 2 = 1 then 'a'::public.battle_side else 'b'::public.battle_side end,
         case when p_seq <= 2 then 'opening' when p_seq <= 4 then 'rebuttal' else 'final' end;
$$;

-- 'voting' once the last round is in; 'closed' once voting time has passed.
create or replace function private.debate_effective_status(d public.arena_debates)
returns text language sql stable as $$
  select case when d.status = 'voting' and d.voting_ends_at <= now() then 'closed' else d.status end;
$$;

-- Notify everyone following a debate plus both participants (minus the actor).
create or replace function private.notify_debate(p_debate uuid, p_type public.notification_type, p_actor uuid, p_data jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare r record;
begin
  for r in
    select distinct uid from (
      select user_id as uid from public.arena_debate_follows where debate_id = p_debate
      union select side_a_user from public.arena_debates where id = p_debate
      union select side_b_user from public.arena_debates where id = p_debate) x
  loop
    if r.uid is distinct from p_actor then
      perform private.notify(r.uid, p_type, p_actor, p_data => p_data, p_debate => p_debate);
    end if;
  end loop;
end $$;

create or replace function public.create_debate(
  p_opponent_id uuid, p_topic text, p_my_position text, p_category_id smallint,
  p_subcategory_id smallint default null, p_include_finals boolean default true, p_voting_hours integer default 48,
  -- staff only: set both sides; both personalities must then accept
  p_side_a_user uuid default null
) returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := private.require_active_user();
  v_staff boolean := public.is_staff('moderator');
  v_a uuid := coalesce(p_side_a_user, v_uid);
  v_id uuid;
begin
  if p_side_a_user is not null and not v_staff then
    perform private.fail('forbidden', 'You don''t have permission to do that.');
  end if;
  if not v_staff and not private.is_personality(v_uid) then
    perform private.fail('not_personality', 'Only Verified Personalities can start Arena debates.');
  end if;
  if not private.is_personality(v_a) or not private.is_personality(p_opponent_id) then
    perform private.fail('not_personality', 'Both sides of an Arena debate must be Verified Personalities.');
  end if;
  if v_a = p_opponent_id then perform private.fail('same_person', 'Pick a different opponent.'); end if;
  if private.is_blocked_between(v_a, p_opponent_id) then
    perform private.fail('blocked', 'You can''t interact with this account.');
  end if;
  if not exists (select 1 from public.categories where id = p_category_id and is_active and parent_id is null) then
    perform private.fail('invalid_category', 'Pick a category.');
  end if;
  if p_subcategory_id is not null and not exists (
       select 1 from public.categories where id = p_subcategory_id and parent_id = p_category_id and is_active) then
    perform private.fail('invalid_subcategory', 'Pick a subcategory from that category.');
  end if;
  if private.content_check(coalesce(p_topic, '') || ' ' || coalesce(p_my_position, '')) = 'block' then
    perform private.fail('content_blocked', 'That breaks our Community Guidelines.');
  end if;
  perform private.check_rate_limit(v_uid, 'debate');
  insert into public.arena_debates (topic, category_id, subcategory_id, created_by, side_a_user, side_b_user,
                                    side_a_position, include_finals, voting_hours, a_accepted_at)
  values (btrim(p_topic), p_category_id, p_subcategory_id, v_uid, v_a, p_opponent_id, btrim(p_my_position),
          coalesce(p_include_finals, true), least(greatest(coalesce(p_voting_hours, 48), 1), 168),
          case when v_a = v_uid then now() end)
  returning id into v_id;
  perform private.notify(p_opponent_id, 'debate_invite', v_a, p_data => jsonb_build_object('topic', btrim(p_topic)), p_debate => v_id);
  if v_a <> v_uid then
    perform private.notify(v_a, 'debate_invite', null, p_data => jsonb_build_object('topic', btrim(p_topic)), p_debate => v_id);
  end if;
  return v_id;
end $$;

-- The invitee (and, for staff-created debates, side A) must accept before
-- the debate is shown to anyone else. Side B states their position here.
create or replace function public.respond_to_debate(p_debate_id uuid, p_accept boolean, p_position text default null)
returns text language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := private.require_active_user();
  d public.arena_debates;
begin
  select * into d from public.arena_debates where id = p_debate_id for update;
  if not found or v_uid not in (d.side_a_user, d.side_b_user) then
    perform private.fail('not_found', 'Debate not found.');
  end if;
  if d.status <> 'invited' then perform private.fail('not_pending', 'This invitation is no longer open.'); end if;
  if not p_accept then
    update public.arena_debates set status = 'declined', updated_at = now() where id = d.id;
    perform private.notify(case when v_uid = d.side_a_user then d.side_b_user else d.side_a_user end,
                           'debate_invite', v_uid, p_data => jsonb_build_object('topic', d.topic, 'declined', true),
                           p_debate => d.id);
    return 'declined';
  end if;
  if not private.is_personality(v_uid) then
    perform private.fail('not_personality', 'Only Verified Personalities can take part.');
  end if;
  if v_uid = d.side_b_user then
    if char_length(btrim(coalesce(p_position, ''))) < 2 then
      perform private.fail('position_required', 'State your side of the argument.');
    end if;
    if private.content_check(p_position) = 'block' then
      perform private.fail('content_blocked', 'That breaks our Community Guidelines.');
    end if;
    update public.arena_debates set b_accepted_at = now(), side_b_position = btrim(p_position), updated_at = now()
     where id = d.id;
  else
    update public.arena_debates set a_accepted_at = now(), updated_at = now() where id = d.id;
  end if;
  update public.arena_debates set status = 'active', updated_at = now()
   where id = d.id and a_accepted_at is not null and b_accepted_at is not null;
  if found then
    insert into public.arena_debate_follows (debate_id, user_id) values (d.id, d.side_a_user), (d.id, d.side_b_user)
    on conflict do nothing;
    perform private.notify_debate(d.id, 'debate_round', v_uid, jsonb_build_object('topic', d.topic, 'started', true));
    return 'active';
  end if;
  return 'accepted';
end $$;

create or replace function public.submit_debate_round(p_debate_id uuid, p_body text, p_link_url text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := private.require_active_user();
  d public.arena_debates;
  v_next integer;
  v_last integer;
  v_spec record;
  v_body text := btrim(coalesce(p_body, ''));
  v_check text;
  v_post uuid;
begin
  select * into d from public.arena_debates where id = p_debate_id for update;
  if not found or d.moderation_status <> 'published' then perform private.fail('not_found', 'Debate not found.'); end if;
  if v_uid not in (d.side_a_user, d.side_b_user) then
    perform private.fail('not_participant', 'Only the two debaters can post rounds.');
  end if;
  if d.status <> 'active' then perform private.fail('not_active', 'This debate isn''t taking new rounds.'); end if;
  if not private.is_personality(v_uid) then
    perform private.fail('not_personality', 'Only Verified Personalities can take part.');
  end if;
  v_last := case when d.include_finals then 6 else 4 end;
  select coalesce(max(seq), 0) + 1 into v_next from public.arena_debate_rounds where debate_id = d.id;
  select * into v_spec from private.debate_round_spec(v_next);
  if (v_spec.side = 'a' and v_uid <> d.side_a_user) or (v_spec.side = 'b' and v_uid <> d.side_b_user) then
    perform private.fail('not_your_turn', 'Wait for your opponent''s round.');
  end if;
  if char_length(v_body) = 0 then perform private.fail('empty', 'Write your argument first.'); end if;
  if char_length(v_body) > private.config_int('max_debate_round_length', 1500) then
    perform private.fail('too_long', 'Rounds are limited to 1,500 characters.');
  end if;
  if p_link_url is not null and (p_link_url !~* '^https://\S{3,}$' or char_length(p_link_url) > 2000) then
    perform private.fail('invalid_link', 'Links must start with https://');
  end if;
  v_check := private.content_check(v_body);
  if v_check = 'block' then
    perform private.fail('content_blocked', 'This breaks our Community Guidelines and can''t be posted.');
  end if;
  perform private.check_rate_limit(v_uid, 'post');
  insert into public.posts (author_id, kind, category_id, subcategory_id, body, link_url, moderation_status)
  values (v_uid, 'debate', d.category_id, d.subcategory_id, v_body, p_link_url,
          case when v_check = 'review' then 'under_review'::public.moderation_status else 'published' end)
  returning id into v_post;
  if v_check = 'review' then
    insert into public.moderation_actions (action, target_type, target_id, target_user_id, reason)
    values ('auto_review', 'post', v_post, v_uid, 'automated content check');
  end if;
  insert into public.arena_debate_rounds (debate_id, seq, side, round_type, post_id)
  values (d.id, v_next, v_spec.side, v_spec.round_type, v_post);
  if v_next >= v_last then
    update public.arena_debates set status = 'voting', voting_ends_at = now() + make_interval(hours => voting_hours),
           updated_at = now() where id = d.id;
  else
    update public.arena_debates set updated_at = now() where id = d.id;
  end if;
  perform private.notify_debate(d.id, 'debate_round', v_uid,
    jsonb_build_object('topic', d.topic, 'round_type', v_spec.round_type, 'seq', v_next, 'last', v_next >= v_last));
  return v_post;
end $$;

-- Ends a debate early: either participant can end it after the openings
-- (it moves straight to voting); staff can cancel it outright.
create or replace function public.end_debate(p_debate_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := private.require_active_user();
  d public.arena_debates;
begin
  select * into d from public.arena_debates where id = p_debate_id for update;
  if not found or v_uid not in (d.side_a_user, d.side_b_user) then perform private.fail('not_found', 'Debate not found.'); end if;
  if d.status = 'invited' then
    update public.arena_debates set status = 'cancelled', updated_at = now() where id = d.id;
    return;
  end if;
  if d.status <> 'active' then perform private.fail('not_active', 'This debate has already ended.'); end if;
  if (select count(*) from public.arena_debate_rounds where debate_id = d.id) < 2 then
    perform private.fail('too_early', 'Both openings must be posted before the debate can go to a vote.');
  end if;
  update public.arena_debates set status = 'voting', voting_ends_at = now() + make_interval(hours => voting_hours),
         updated_at = now() where id = d.id;
  perform private.notify_debate(d.id, 'debate_round', v_uid, jsonb_build_object('topic', d.topic, 'last', true));
end $$;

create or replace function public.vote_debate(p_debate_id uuid, p_side public.battle_side)
returns table (votes_a integer, votes_b integer, my_vote public.battle_side)
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := private.require_active_user();
  d public.arena_debates;
begin
  select * into d from public.arena_debates where id = p_debate_id;
  if not found or d.status not in ('active', 'voting') or d.moderation_status <> 'published' then
    perform private.fail('not_found', 'Debate not found.');
  end if;
  if private.debate_effective_status(d) = 'closed' then perform private.fail('closed', 'Voting has closed.'); end if;
  if v_uid in (d.side_a_user, d.side_b_user) then perform private.fail('participant', 'Debaters can''t vote.'); end if;
  if (select count(*) from public.arena_debate_rounds where debate_id = d.id) < 2 then
    perform private.fail('too_early', 'Voting opens once both sides have made their opening statements.');
  end if;
  perform private.check_rate_limit(v_uid, 'debate_vote');
  insert into public.arena_debate_votes (debate_id, user_id, side) values (d.id, v_uid, p_side)
  on conflict (debate_id, user_id) do update set side = excluded.side, updated_at = now();
  return query select ad.votes_a, ad.votes_b, p_side from public.arena_debates ad where ad.id = d.id;
end $$;

create or replace function public.set_debate_follow(p_debate_id uuid, p_follow boolean)
returns void language plpgsql security definer set search_path = public as $$
declare v_uid uuid := private.require_active_user();
begin
  if p_follow then
    if not exists (select 1 from public.arena_debates where id = p_debate_id and status not in ('invited', 'declined', 'cancelled')) then
      perform private.fail('not_found', 'Debate not found.');
    end if;
    insert into public.arena_debate_follows (debate_id, user_id) values (p_debate_id, v_uid) on conflict do nothing;
  else
    delete from public.arena_debate_follows where debate_id = p_debate_id and user_id = v_uid;
  end if;
end $$;

-- Job: notify followers when voting closes (scheduled with the other jobs).
create or replace function private.close_due_debates()
returns integer language plpgsql security definer set search_path = public as $$
declare d public.arena_debates; n integer := 0;
begin
  for d in select * from public.arena_debates where status = 'voting' and voting_ends_at <= now() for update skip locked loop
    update public.arena_debates set status = 'closed', updated_at = now() where id = d.id;
    perform private.notify_debate(d.id, 'debate_result', null, jsonb_build_object('topic', d.topic,
      'winner', case when d.votes_a > d.votes_b then 'a' when d.votes_b > d.votes_a then 'b' else 'tie' end));
    n := n + 1;
  end loop;
  return n;
end $$;

-- Staff: cancel/remove a debate (rounds are posts and can be removed with the normal tools too).
create or replace function public.admin_cancel_debate(p_debate_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
declare v_mod uuid := private.require_staff();
begin
  update public.arena_debates set status = 'cancelled', moderation_status = 'removed', updated_at = now()
   where id = p_debate_id;
  if not found then perform private.fail('not_found', 'Debate not found.'); end if;
  insert into public.moderation_actions (moderator_id, action, target_type, target_id, reason)
  values (v_mod, 'debate_cancel', 'debate', p_debate_id, p_reason);
end $$;

-- ---------------------------------------------------------------------------
-- 5. Card types: append Arena fields to post_card and profile_card
-- ---------------------------------------------------------------------------
alter type public.post_card
  add attribute author_is_personality boolean,
  add attribute author_public_role    text,
  add attribute subcategory_id        smallint,
  add attribute subcategory_name      text,
  add attribute agree_count           integer,
  add attribute disagree_count        integer,
  add attribute undecided_count       integer,
  add attribute my_agreement          text,
  add attribute debate_id             uuid,
  add attribute debate_topic          text,
  add attribute debate_round_type     text,
  add attribute debate_side           text;

create or replace view private.post_cards as
select
  p.id,
  p.kind,
  p.parent_post_id,
  case when pp.deleted_at is null and pp.moderation_status = 'published' then left(pp.body, 280) end as parent_body,
  p.category_id,
  c.slug  as category_slug,
  c.name  as category_name,
  p.body,
  p.is_anonymous,
  p.image_path,
  p.link_url,
  p.is_sponsored,
  p.moderation_status,
  p.created_at,
  case when p.is_anonymous then null else p.author_id end           as author_id,
  case when p.is_anonymous then null else a.username::text end      as author_username,
  case when p.is_anonymous then null else a.display_name end        as author_display_name,
  case when p.is_anonymous then null else a.avatar_path end         as author_avatar_path,
  case when p.is_anonymous then false else a.is_verified end        as author_is_verified,
  coalesce(p.author_id = auth.uid(), false)                        as is_mine,
  s.rating_count,
  round(s.avg_rating, 2)                                            as avg_rating,
  s.r1, s.r2, s.r3, s.r4, s.r5,
  s.comment_count,
  s.challenge_count,
  s.share_count,
  case when s.rating_count >= private.config_int('min_ratings_for_controversy', 10)
       then round(s.controversy::numeric, 3)::double precision end  as controversy,
  r.value                                                           as my_rating,
  p.author_id   as _author_id,
  s.hot_score   as _hot_score,
  s.quality_score as _quality,
  s.controversy as _controversy,
  p.deleted_at  as _deleted_at,
  -- Arena (appended). Only cheap columns here; lookups that need other
  -- tables (role, subcategory name, my agreement, debate info) happen in
  -- private.to_card so they run once per returned row. Never set for anonymous takes.
  case when p.is_anonymous then false else coalesce(a.is_personality, false) end as author_is_personality,
  p.subcategory_id,
  s.agree_count,
  s.disagree_count,
  s.undecided_count
from public.posts p
join public.profiles a     on a.id = p.author_id
join public.categories c   on c.id = p.category_id
join public.post_stats s   on s.post_id = p.id
left join public.posts pp  on pp.id = p.parent_post_id
left join public.post_ratings r on r.post_id = p.id and r.user_id = auth.uid()
where p.deleted_at is null
  and a.status not in ('banned', 'deleted')
  and (p.moderation_status = 'published' or p.author_id = auth.uid())
  and (p.is_anonymous or not private.is_blocked_between(auth.uid(), p.author_id))
  and (p.is_anonymous or not exists (
        select 1 from public.mutes m where m.muter_id = auth.uid() and m.muted_id = p.author_id))
  -- rounds of a removed debate disappear with it (checked only for debate
  -- rounds, so the planner keeps its index paths for everything else)
  and (p.kind <> 'debate' or exists (
        select 1 from public.arena_debate_rounds r2 join public.arena_debates d2 on d2.id = r2.debate_id
         where r2.post_id = p.id and d2.moderation_status = 'published'));

revoke all on private.post_cards from public, anon, authenticated;

-- plpgsql (not inlined): the extra lookups run only for rows that need them.
-- Callers that return many personality/debate rows should call it once per row
-- via LATERAL rather than `(to_card(...)).*`, which evaluates it per column.
create or replace function private.to_card(v private.post_cards, p_score double precision)
returns public.post_card language plpgsql stable security definer set search_path = public as $$
declare
  r public.post_card;
  dr public.arena_debate_rounds;
begin
  r := row(
    v.id, v.kind, v.parent_post_id, v.parent_body, v.category_id, v.category_slug, v.category_name,
    v.body, v.is_anonymous, v.image_path, v.link_url, v.is_sponsored, v.moderation_status, v.created_at,
    v.author_id, v.author_username, v.author_display_name, v.author_avatar_path, v.author_is_verified,
    v.is_mine, v.rating_count, v.avg_rating, v.r1, v.r2, v.r3, v.r4, v.r5,
    v.comment_count, v.challenge_count, v.share_count, v.controversy, v.my_rating, p_score,
    v.author_is_personality, null, v.subcategory_id, null,
    v.agree_count, v.disagree_count, v.undecided_count, null, null, null, null, null);
  if v.author_is_personality then
    select public_role into r.author_public_role from public.personality_profiles where user_id = v._author_id;
    if v.agree_count + v.disagree_count + v.undecided_count > 0 then
      select stance into r.my_agreement from public.post_agreements where post_id = v.id and user_id = auth.uid();
    end if;
  end if;
  if v.subcategory_id is not null then
    select name into r.subcategory_name from public.categories where id = v.subcategory_id;
  end if;
  if v.kind = 'debate' then
    select * into dr from public.arena_debate_rounds where post_id = v.id;
    r.debate_id := dr.debate_id;
    r.debate_round_type := dr.round_type;
    r.debate_side := dr.side::text;
    select topic into r.debate_topic from public.arena_debates where id = dr.debate_id;
  end if;
  return r;
end $$;

alter type public.profile_card add attribute is_personality boolean;

create or replace function private.build_profile_card(p public.profiles)
returns public.profile_card language sql stable security definer set search_path = public as $$
  with pub as (
    select po.id, s.rating_count, s.rating_sum, s.quality_score
      from public.posts po join public.post_stats s on s.post_id = po.id
     where po.author_id = p.id and not po.is_anonymous
       and po.deleted_at is null and po.moderation_status = 'published'
  )
  select row(
    p.id, p.username::text, p.display_name, p.bio, p.avatar_path, p.is_verified, p.is_creator, p.created_at,
    (select count(*) from public.follows where following_id = p.id),
    (select count(*) from public.follows where follower_id = p.id),
    (select count(*) from pub),
    (select coalesce(sum(rating_count), 0) from pub),
    (select round(sum(rating_sum)::numeric / nullif(sum(rating_count), 0), 2) from pub),
    coalesce((select score from public.user_reputation where user_id = p.id), 0),
    (select id from pub where rating_count >= 5 order by quality_score desc, rating_count desc limit 1),
    p.id = auth.uid(),
    exists (select 1 from public.follows where follower_id = auth.uid() and following_id = p.id),
    exists (select 1 from public.follows where follower_id = p.id and following_id = auth.uid()),
    exists (select 1 from public.blocks where blocker_id = auth.uid() and blocked_id = p.id),
    exists (select 1 from public.mutes where muter_id = auth.uid() and muted_id = p.id),
    p.is_personality and p.status = 'active'
  )::public.profile_card;
$$;

-- ---------------------------------------------------------------------------
-- 6. create_post: optional subcategory; category must be top-level
-- ---------------------------------------------------------------------------
drop function public.create_post(text, smallint, boolean, uuid, text, text, uuid, text);
create function public.create_post(
  p_body text,
  p_category_id smallint,
  p_is_anonymous boolean default false,
  p_parent_post_id uuid default null,
  p_image_path text default null,
  p_link_url text default null,
  p_daily_debate_id uuid default null,
  p_stance text default null,
  p_subcategory_id smallint default null
) returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_uid    uuid := private.require_active_user();
  v_body   text := btrim(coalesce(p_body, ''));
  v_max    integer := private.config_int('max_post_length', 500);
  v_check  text;
  v_parent public.posts;
  v_id     uuid;
  v_kind   public.post_kind := case when p_parent_post_id is null then 'take' else 'challenge' end;
begin
  if char_length(v_body) = 0 then
    perform private.fail('empty', 'Write your take first.');
  end if;
  if char_length(v_body) > v_max then
    perform private.fail('too_long', format('Takes are limited to %s characters.', v_max));
  end if;
  if not exists (select 1 from public.categories where id = p_category_id and is_active and parent_id is null) then
    perform private.fail('invalid_category', 'Pick a category.');
  end if;
  if p_subcategory_id is not null and not exists (
       select 1 from public.categories where id = p_subcategory_id and parent_id = p_category_id and is_active) then
    perform private.fail('invalid_subcategory', 'Pick a subcategory from that category.');
  end if;
  if p_image_path is not null and (
       (not coalesce(p_is_anonymous, false) and p_image_path !~ ('^' || v_uid::text || '/'))
    or (coalesce(p_is_anonymous, false) and not exists (
          select 1 from public.anon_image_uploads where path = p_image_path and user_id = v_uid))) then
    perform private.fail('invalid_image', 'Invalid image.');
  end if;
  if p_link_url is not null and (p_link_url !~* '^https://\S{3,}$' or char_length(p_link_url) > 2000) then
    perform private.fail('invalid_link', 'Links must start with https://');
  end if;

  if v_kind = 'challenge' then
    select * into v_parent from public.posts
     where id = p_parent_post_id and deleted_at is null and moderation_status = 'published';
    if not found then
      perform private.fail('not_found', 'That take is no longer available.');
    end if;
    if v_parent.author_id = v_uid then
      perform private.fail('self_challenge', 'You can''t challenge your own take.');
    end if;
    if not v_parent.is_anonymous and private.is_blocked_between(v_uid, v_parent.author_id) then
      perform private.fail('blocked', 'You can''t interact with this account.');
    end if;
    perform private.check_rate_limit(v_uid, 'challenge');
  else
    perform private.check_rate_limit(v_uid, 'post');
  end if;

  v_check := private.content_check(v_body);
  if v_check = 'block' then
    insert into public.moderation_actions (action, target_type, target_user_id, reason, metadata)
    values ('auto_block', 'post', v_uid, 'blocked term', jsonb_build_object('body', left(v_body, 500)));
    perform private.fail('content_blocked', 'This take breaks our Community Guidelines and can''t be posted.');
  end if;

  insert into public.posts (author_id, kind, parent_post_id, category_id, subcategory_id, body, is_anonymous,
                            image_path, link_url, moderation_status)
  values (v_uid, v_kind, p_parent_post_id, p_category_id, p_subcategory_id, v_body, coalesce(p_is_anonymous, false),
          p_image_path, p_link_url,
          case when v_check = 'review' then 'under_review'::public.moderation_status else 'published' end)
  returning id into v_id;

  if v_check = 'review' then
    insert into public.moderation_actions (action, target_type, target_id, target_user_id, reason)
    values ('auto_review', 'post', v_id, v_uid, 'automated content check');
  end if;

  if p_daily_debate_id is not null then
    if p_stance not in ('agree', 'disagree', 'nuanced') then
      perform private.fail('invalid_stance', 'Pick a side.');
    end if;
    if not exists (select 1 from public.daily_debates where id = p_daily_debate_id
                   and debate_date >= (now() at time zone 'utc')::date - 1) then
      perform private.fail('debate_closed', 'This debate is closed.');
    end if;
    begin
      insert into public.daily_debate_submissions (debate_id, user_id, post_id, stance)
      values (p_daily_debate_id, v_uid, v_id, p_stance);
    exception when unique_violation then
      perform private.fail('already_submitted', 'You''ve already taken a side today.');
    end;
  end if;

  return v_id;
end $$;

-- ---------------------------------------------------------------------------
-- 7. Personality battles: existing battles between two personalities are
--    marked host_type = 'creator' (the value the battles table reserved).
-- ---------------------------------------------------------------------------
create or replace function private.mark_personality_battle()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.host_type = 'user' and new.invited_user_id is not null
     and private.is_personality(new.creator_id) and private.is_personality(new.invited_user_id) then
    new.host_type := 'creator';
  end if;
  return new;
end $$;
create trigger battles_mark_personality before insert on public.battles
  for each row execute function private.mark_personality_battle();

create or replace function public.get_personality_battles(p_category_id smallint default null, p_limit integer default 20)
returns setof public.battle_card language sql stable security definer set search_path = public as $$
  select v.* from private.battle_cards v
    join public.battles x on x.id = v.id
   where x.host_type = 'creator' and (p_category_id is null or x.category_id = p_category_id)
   order by (v.status in ('open', 'voting')) desc, v.created_at desc
   limit least(greatest(coalesce(p_limit, 20), 1), 50);
$$;

-- ---------------------------------------------------------------------------
-- 8. Reads: personalities, trending, Arena feed, debates
-- ---------------------------------------------------------------------------

-- Balances recent engagement with sustained activity; follower count is not
-- an input, and per-take log damping stops one viral take from dominating.
create or replace function private.personality_trending_score(p_user uuid)
returns double precision language sql stable security definer set search_path = public as $$
  with takes as (
    select po.id, po.created_at, s.rating_count + s.agree_count + s.disagree_count + s.undecided_count
             + s.comment_count + 2 * s.share_count + s.challenge_count as engagement
      from public.posts po join public.post_stats s on s.post_id = po.id
     where po.author_id = p_user and not po.is_anonymous and po.deleted_at is null
       and po.moderation_status = 'published' and po.created_at > now() - interval '7 days'
  ),
  parts as (
    select
      coalesce((select sum(ln(1 + engagement) * exp(-extract(epoch from now() - created_at) / 86400.0 / 2.9)) from takes), 0) as eng,
      (select count(*) from public.follows where following_id = p_user and created_at > now() - interval '7 days') as new_followers,
      (select count(*) from public.arena_debate_rounds r join public.posts po on po.id = r.post_id
        where po.author_id = p_user and r.created_at > now() - interval '7 days') as rounds,
      (select count(distinct date_trunc('day', created_at)) from public.posts
        where author_id = p_user and not is_anonymous and deleted_at is null and created_at > now() - interval '14 days') as active_days
  )
  select (eng + 2 * ln(1 + new_followers) + 1.5 * ln(1 + rounds)) * (0.6 + 0.4 * least(active_days, 14) / 14.0)
    from parts;
$$;

create or replace function public.get_personalities(
  p_category_id smallint default null, p_sort text default 'trending', p_limit integer default 20, p_offset integer default 0
) returns table (id uuid, username text, display_name text, avatar_path text, cover_path text, public_role text,
                 affiliation text, is_verified boolean, category_ids smallint[], follower_count bigint, take_count bigint,
                 trending_score double precision, is_featured boolean, i_follow boolean)
language sql stable security definer set search_path = public as $$
  with base as (
    select p.*, pers.cover_path, pers.public_role, pers.affiliation, pers.verified_at,
           array(select category_id from public.personality_categories pc where pc.user_id = p.id order by category_id) as cats,
           exists (select 1 from public.featured_content f where f.target_type = 'personality' and f.target_id = p.id
                    and f.starts_at <= now() and (f.ends_at is null or f.ends_at > now())) as featured
      from public.profiles p
      join public.personality_profiles pers on pers.user_id = p.id
     where p.is_personality and p.status = 'active' and p.username is not null
       and not private.is_blocked_between(auth.uid(), p.id)
       and (p_category_id is null or exists (select 1 from public.personality_categories pc
                                              where pc.user_id = p.id and pc.category_id = p_category_id))
       and (p_sort <> 'featured' or exists (select 1 from public.featured_content f where f.target_type = 'personality'
              and f.target_id = p.id and f.starts_at <= now() and (f.ends_at is null or f.ends_at > now())))
  ),
  scored as (
    select b.*, private.personality_trending_score(b.id) as score,
           (select count(*) from public.follows where following_id = b.id) as followers
      from base b
  )
  select s.id, s.username::text, s.display_name, s.avatar_path, s.cover_path, s.public_role, s.affiliation, s.is_verified,
         s.cats, s.followers,
         (select count(*) from public.posts po where po.author_id = s.id and po.kind = 'take' and not po.is_anonymous
            and po.deleted_at is null and po.moderation_status = 'published'),
         round(s.score::numeric, 3)::double precision, s.featured,
         exists (select 1 from public.follows where follower_id = auth.uid() and following_id = s.id)
    from scored s
   order by case when p_sort = 'new' then extract(epoch from s.verified_at) end desc nulls last,
            case when p_sort = 'followers' then s.followers end desc nulls last,
            s.score desc, s.followers desc, s.id
   limit least(greatest(coalesce(p_limit, 20), 1), 50)
  offset greatest(coalesce(p_offset, 0), 0);
$$;

create or replace function public.get_personality(p_user_id uuid)
returns table (id uuid, public_role text, affiliation text, cover_path text, links jsonb, verified_at timestamptz,
               categories jsonb, take_count bigint, debate_count bigint, battle_count bigint, ratings_received bigint,
               avg_quality numeric, agree_total bigint, disagree_total bigint, undecided_total bigint,
               trending_score double precision)
language sql stable security definer set search_path = public as $$
  with pub as (
    select s.* from public.posts po join public.post_stats s on s.post_id = po.id
     where po.author_id = p_user_id and not po.is_anonymous and po.deleted_at is null and po.moderation_status = 'published'
  )
  select pers.user_id, pers.public_role, pers.affiliation, pers.cover_path, pers.links, pers.verified_at,
         coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'slug', c.slug, 'name', c.name, 'color', c.color) order by c.arena_sort)
                     from public.personality_categories pc join public.categories c on c.id = pc.category_id
                    where pc.user_id = pers.user_id), '[]'::jsonb),
         (select count(*) from public.posts po where po.author_id = p_user_id and po.kind = 'take' and not po.is_anonymous
            and po.deleted_at is null and po.moderation_status = 'published'),
         (select count(*) from public.arena_debates d where p_user_id in (d.side_a_user, d.side_b_user)
            and d.status in ('active', 'voting', 'closed') and d.moderation_status = 'published'),
         (select count(*) from public.battles b where b.host_type = 'creator' and b.deleted_at is null
            and exists (select 1 from public.battle_participants bp where bp.battle_id = b.id and bp.user_id = p_user_id)),
         (select coalesce(sum(rating_count), 0) from pub),
         (select round(sum(rating_sum)::numeric / nullif(sum(rating_count), 0), 2) from pub),
         (select coalesce(sum(agree_count), 0) from pub),
         (select coalesce(sum(disagree_count), 0) from pub),
         (select coalesce(sum(undecided_count), 0) from pub),
         round(private.personality_trending_score(p_user_id)::numeric, 3)::double precision
    from public.personality_profiles pers
    join public.profiles p on p.id = pers.user_id
   where pers.user_id = p_user_id and p.is_personality and p.status = 'active'
     and not exists (select 1 from public.blocks b where b.blocker_id = p_user_id and b.blocked_id = auth.uid());
$$;

-- Arena takes: public takes (and debate rounds) by personalities.
--   trending | discussed | controversial | top | latest
-- Personalities are a small set: drive the Arena feed from them, not from every post.
create index if not exists profiles_personality on public.profiles (id) where is_personality;

create or replace function public.get_arena_feed(
  p_sort text default 'trending', p_category_id smallint default null, p_subcategory_id smallint default null,
  p_cursor_score double precision default null, p_cursor_id uuid default null, p_limit integer default 20,
  p_include_rounds boolean default false
) returns setof public.post_card
language plpgsql stable security definer set search_path = public as $$
declare v_limit integer := least(greatest(coalesce(p_limit, 20), 1), 50);
begin
  -- pick the page first, then build each card once (LATERAL), since every row
  -- here is a personality take and takes the extra lookups in to_card
  return query
  select c.* from (
  select v, sc.score
    from private.post_cards v
    cross join lateral (select
           case p_sort
             when 'latest' then extract(epoch from v.created_at)::double precision
             when 'discussed' then (v.comment_count + v.challenge_count)::double precision
                                   + extract(epoch from v.created_at)::double precision / 1e10
             when 'controversial' then
               case when v.agree_count + v.disagree_count >= 5
                    then 1 - abs(v.agree_count - v.disagree_count)::double precision / (v.agree_count + v.disagree_count)
                    else coalesce(v._controversy, 0) * 0.5 end
               + ln(1 + v.agree_count + v.disagree_count + v.rating_count) / 100.0
             when 'top' then v._quality + ln(1 + v.rating_count) / 100.0
             else v._hot_score
           end as score) sc
   where v._author_id in (select pp.id from public.profiles pp where pp.is_personality)
     and v.author_is_personality
     and v.moderation_status = 'published'
     and (v.kind = 'take' or (p_include_rounds and v.kind = 'debate'))
     and (p_category_id is null or v.category_id = p_category_id)
     and (p_subcategory_id is null or v.subcategory_id = p_subcategory_id)
     and (p_sort <> 'top' or v.rating_count >= 3)
     and (p_cursor_score is null or (sc.score, v.id) < (p_cursor_score, p_cursor_id))
   order by sc.score desc, v.id desc
   limit v_limit
  ) pg cross join lateral private.to_card(pg.v, pg.score) c
  order by pg.score desc, (pg.v).id desc;
end $$;

create or replace function private.debate_json(d public.arena_debates)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', d.id, 'topic', d.topic, 'category_id', d.category_id, 'category_name', c.name, 'category_color', c.color,
    'subcategory_name', sc.name,
    'status', private.debate_effective_status(d),
    'include_finals', d.include_finals, 'voting_ends_at', d.voting_ends_at,
    'created_at', d.created_at, 'updated_at', d.updated_at,
    'side_a', jsonb_build_object('user_id', a.id, 'username', a.username, 'display_name', a.display_name,
               'avatar_path', a.avatar_path, 'public_role', pa.public_role, 'position', d.side_a_position,
               'accepted', d.a_accepted_at is not null),
    'side_b', jsonb_build_object('user_id', b.id, 'username', b.username, 'display_name', b.display_name,
               'avatar_path', b.avatar_path, 'public_role', pb.public_role, 'position', d.side_b_position,
               'accepted', d.b_accepted_at is not null),
    'round_count', (select count(*) from public.arena_debate_rounds r where r.debate_id = d.id),
    'next_side', case when d.status = 'active' then
                   (select (private.debate_round_spec(coalesce(max(seq), 0) + 1)).side::text
                      from public.arena_debate_rounds r where r.debate_id = d.id) end,
    'is_participant', auth.uid() in (d.side_a_user, d.side_b_user),
    'my_role', case when auth.uid() = d.side_a_user then 'a' when auth.uid() = d.side_b_user then 'b' end,
    -- the overall vote split is shown once you've voted, take part, or voting is closed
    'votes_visible', coalesce(auth.uid() in (d.side_a_user, d.side_b_user), false)
                     or private.debate_effective_status(d) = 'closed'
                     or exists (select 1 from public.arena_debate_votes v where v.debate_id = d.id and v.user_id = auth.uid()),
    -- counts stay null until the split is visible to this viewer (same rule as battles)
    'votes_a', case when coalesce(auth.uid() in (d.side_a_user, d.side_b_user), false)
                         or private.debate_effective_status(d) = 'closed'
                         or exists (select 1 from public.arena_debate_votes v where v.debate_id = d.id and v.user_id = auth.uid())
                    then d.votes_a end,
    'votes_b', case when coalesce(auth.uid() in (d.side_a_user, d.side_b_user), false)
                         or private.debate_effective_status(d) = 'closed'
                         or exists (select 1 from public.arena_debate_votes v where v.debate_id = d.id and v.user_id = auth.uid())
                    then d.votes_b end,
    'total_votes', d.votes_a + d.votes_b,
    'my_vote', (select v.side::text from public.arena_debate_votes v where v.debate_id = d.id and v.user_id = auth.uid()),
    'i_follow', exists (select 1 from public.arena_debate_follows f where f.debate_id = d.id and f.user_id = auth.uid()),
    'follower_count', (select count(*) from public.arena_debate_follows f where f.debate_id = d.id),
    -- per-side Take Quality across that side's published rounds
    'quality_a', (select round(sum(s.rating_sum)::numeric / nullif(sum(s.rating_count), 0), 2)
                    from public.arena_debate_rounds r join public.post_stats s on s.post_id = r.post_id
                    join public.posts po on po.id = r.post_id
                   where r.debate_id = d.id and r.side = 'a' and po.moderation_status = 'published' and po.deleted_at is null),
    'quality_b', (select round(sum(s.rating_sum)::numeric / nullif(sum(s.rating_count), 0), 2)
                    from public.arena_debate_rounds r join public.post_stats s on s.post_id = r.post_id
                    join public.posts po on po.id = r.post_id
                   where r.debate_id = d.id and r.side = 'b' and po.moderation_status = 'published' and po.deleted_at is null),
    'is_featured', exists (select 1 from public.featured_content f where f.target_type = 'debate' and f.target_id = d.id
                            and f.starts_at <= now() and (f.ends_at is null or f.ends_at > now()))
  )
  from public.profiles a, public.profiles b, public.categories c
  left join public.categories sc on sc.id = d.subcategory_id
  left join public.personality_profiles pa on pa.user_id = d.side_a_user
  left join public.personality_profiles pb on pb.user_id = d.side_b_user
  where a.id = d.side_a_user and b.id = d.side_b_user and c.id = d.category_id;
$$;

-- Visibility: invited/declined/cancelled debates only to participants + staff.
create or replace function private.can_see_debate(d public.arena_debates)
returns boolean language sql stable security definer set search_path = public as $$
  select (d.status in ('active', 'voting', 'closed') and d.moderation_status = 'published'
          and not private.is_blocked_between(auth.uid(), d.side_a_user)
          and not private.is_blocked_between(auth.uid(), d.side_b_user))
      or coalesce(auth.uid() in (d.side_a_user, d.side_b_user), false)
      or public.is_staff('moderator');
$$;

create or replace function public.get_debate(p_debate_id uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare d public.arena_debates;
begin
  select * into d from public.arena_debates where id = p_debate_id;
  if not found or not private.can_see_debate(d) then return null; end if;
  return private.debate_json(d);
end $$;

-- Rounds in order, as post cards (so the client reuses the take UI).
create or replace function public.get_debate_rounds(p_debate_id uuid)
returns setof public.post_card language plpgsql stable security definer set search_path = public as $$
declare d public.arena_debates;
begin
  select * into d from public.arena_debates where id = p_debate_id;
  if not found or not private.can_see_debate(d) then return; end if;
  return query
    select c.*
      from public.arena_debate_rounds r
      join private.post_cards v on v.id = r.post_id
      cross join lateral private.to_card(v, r.seq::double precision) c
     where r.debate_id = p_debate_id
     order by r.seq;
end $$;

--   filter: active (in progress + voting) | closed | mine | invites | all
create or replace function public.get_debates(
  p_filter text default 'active', p_category_id smallint default null, p_user_id uuid default null,
  p_before timestamptz default null, p_limit integer default 20
) returns setof jsonb language sql stable security definer set search_path = public as $$
  select private.debate_json(d)
    from public.arena_debates d
   where private.can_see_debate(d)
     and (p_category_id is null or d.category_id = p_category_id)
     and (p_user_id is null or p_user_id in (d.side_a_user, d.side_b_user))
     and (p_before is null or d.updated_at < p_before)
     and case p_filter
           when 'active' then d.status = 'active' or (d.status = 'voting' and d.voting_ends_at > now())
           when 'closed' then d.status = 'closed' or (d.status = 'voting' and d.voting_ends_at <= now())
           when 'mine' then auth.uid() in (d.side_a_user, d.side_b_user)
           when 'invites' then d.status = 'invited' and auth.uid() in (d.side_a_user, d.side_b_user)
           else d.status in ('active', 'voting', 'closed')
         end
   order by (exists (select 1 from public.featured_content f where f.target_type = 'debate' and f.target_id = d.id
                      and f.starts_at <= now() and (f.ends_at is null or f.ends_at > now()))) desc,
            d.updated_at desc
   limit least(greatest(coalesce(p_limit, 20), 1), 50);
$$;

-- ---------------------------------------------------------------------------
-- 9. Creator analytics (caller's own; personalities only). Only metrics the
--    system actually records: no view/impression counts exist, so none are shown.
-- ---------------------------------------------------------------------------
create or replace function public.get_personality_analytics(p_days integer default 30)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_uid uuid := private.require_active_user();
  v_days integer := least(greatest(coalesce(p_days, 30), 7), 90);
  v_since timestamptz := date_trunc('day', now()) - make_interval(days => v_days - 1);
begin
  if not private.is_personality(v_uid) then
    perform private.fail('not_personality', 'Analytics are for Verified Personalities.');
  end if;
  return (
    with mine as (
      select po.id, po.created_at, s.* from public.posts po join public.post_stats s on s.post_id = po.id
       where po.author_id = v_uid and not po.is_anonymous and po.deleted_at is null
    ),
    days as (select generate_series(v_since, date_trunc('day', now()), interval '1 day') as day),
    daily as (
      select d.day,
        (select count(*) from public.follows f where f.following_id = v_uid and f.created_at >= d.day and f.created_at < d.day + interval '1 day') as followers_gained,
        (select count(*) from public.post_ratings r join mine m on m.id = r.post_id where r.created_at >= d.day and r.created_at < d.day + interval '1 day') as ratings,
        (select count(*) from public.post_agreements a join mine m on m.id = a.post_id where a.created_at >= d.day and a.created_at < d.day + interval '1 day') as agreement_votes,
        (select count(*) from public.comments c join mine m on m.id = c.post_id where c.created_at >= d.day and c.created_at < d.day + interval '1 day' and c.deleted_at is null) as comments
      from days d
    )
    select jsonb_build_object(
      'days', v_days,
      'followers_total', (select count(*) from public.follows where following_id = v_uid),
      'followers_gained', (select count(*) from public.follows where following_id = v_uid and created_at >= v_since),
      'posts_in_period', (select count(*) from mine where created_at >= v_since),
      'ratings_total', (select coalesce(sum(rating_count), 0) from mine),
      'avg_quality', (select round(sum(rating_sum)::numeric / nullif(sum(rating_count), 0), 2) from mine),
      'agree', (select coalesce(sum(agree_count), 0) from mine),
      'disagree', (select coalesce(sum(disagree_count), 0) from mine),
      'undecided', (select coalesce(sum(undecided_count), 0) from mine),
      'comments_total', (select coalesce(sum(comment_count), 0) from mine),
      'challenges_total', (select coalesce(sum(challenge_count), 0) from mine),
      'shares_total', (select coalesce(sum(share_count), 0) from mine),
      'engagement_per_post', (select round(avg(rating_count + agree_count + disagree_count + undecided_count + comment_count + share_count)::numeric, 1)
                                from mine where created_at >= v_since),
      'debate_invites', (select count(*) from public.arena_debates where side_b_user = v_uid and created_at >= v_since),
      'debates_participated', (select count(*) from public.arena_debates where v_uid in (side_a_user, side_b_user)
                                 and status in ('active', 'voting', 'closed')),
      'debates_won', (select count(*) from public.arena_debates d where private.debate_effective_status(d) = 'closed'
                        and ((d.side_a_user = v_uid and d.votes_a > d.votes_b) or (d.side_b_user = v_uid and d.votes_b > d.votes_a))),
      'views_tracked', false,
      'daily', (select jsonb_agg(jsonb_build_object('day', day::date, 'followers_gained', followers_gained,
                  'ratings', ratings, 'agreement_votes', agreement_votes, 'comments', comments) order by day) from daily),
      'top_posts', (select coalesce(jsonb_agg(t), '[]'::jsonb) from (
                     select id, left(m.body, 120) as body, rating_count, round(avg_rating, 2) as avg_rating,
                            agree_count, disagree_count, undecided_count, comment_count, share_count
                       from mine m2 join public.posts m using (id)
                      where m2.created_at >= v_since
                      order by (rating_count + agree_count + disagree_count + comment_count) desc limit 5) t)
    )
  );
end $$;

-- ---------------------------------------------------------------------------
-- 10. Admin: categories with tree fields, personalities list
-- ---------------------------------------------------------------------------
drop function public.admin_upsert_category(text, text, smallint, boolean);
create function public.admin_upsert_category(
  p_slug text, p_name text, p_sort_order smallint default 100, p_is_active boolean default true,
  p_parent_slug text default null, p_is_arena boolean default false, p_description text default null,
  p_color text default null, p_icon text default null
) returns void language plpgsql security definer set search_path = public as $$
declare
  v_mod uuid := private.require_staff('admin');
  v_parent smallint;
begin
  if p_slug !~ '^[a-z0-9-]{2,32}$' then perform private.fail('invalid_slug', 'Slug: 2–32 lowercase letters, digits or dashes.'); end if;
  if char_length(btrim(coalesce(p_name, ''))) not between 1 and 40 then perform private.fail('invalid_name', 'Name: 1–40 characters.'); end if;
  if p_parent_slug is not null then
    select id into v_parent from public.categories where slug = p_parent_slug and parent_id is null;
    if not found then perform private.fail('invalid_parent', 'Parent category not found.'); end if;
  end if;
  insert into public.categories (slug, name, sort_order, is_active, parent_id, is_arena, description, color, icon)
  values (p_slug, btrim(p_name), p_sort_order, p_is_active, v_parent, coalesce(p_is_arena, false) and v_parent is null,
          nullif(btrim(coalesce(p_description, '')), ''), p_color, p_icon)
  on conflict (slug) do update set name = excluded.name, sort_order = excluded.sort_order, is_active = excluded.is_active,
    parent_id = excluded.parent_id, is_arena = excluded.is_arena, description = excluded.description,
    color = excluded.color, icon = excluded.icon,
    arena_sort = case when excluded.is_arena and not public.categories.is_arena then excluded.sort_order else public.categories.arena_sort end;
  insert into public.moderation_actions (moderator_id, action, target_type, reason, metadata)
  values (v_mod, 'category_update', 'category', null,
          jsonb_build_object('slug', p_slug, 'name', p_name, 'active', p_is_active, 'parent', p_parent_slug, 'arena', p_is_arena));
end $$;

drop function public.admin_list_categories();
create function public.admin_list_categories()
returns table (id smallint, slug text, name text, sort_order smallint, is_active boolean, post_count bigint,
               parent_id smallint, parent_slug text, is_arena boolean, description text, color text, icon text)
language plpgsql stable security definer set search_path = public as $$
begin
  perform private.require_staff();
  return query
    select c.id, c.slug, c.name, c.sort_order, c.is_active,
           (select count(*) from public.posts p where (p.category_id = c.id or p.subcategory_id = c.id) and p.deleted_at is null),
           c.parent_id, par.slug, c.is_arena, c.description, c.color, c.icon
      from public.categories c left join public.categories par on par.id = c.parent_id
     order by coalesce(par.sort_order, c.sort_order), coalesce(par.name, c.name), c.parent_id nulls first, c.sort_order, c.name;
end $$;

create or replace function public.admin_list_personalities(p_query text default null, p_limit integer default 100)
returns table (id uuid, username text, display_name text, public_role text, affiliation text, categories text[],
               follower_count bigint, verified_at timestamptz, verified_by_username text, is_featured boolean,
               open_impersonation_reports bigint)
language plpgsql stable security definer set search_path = public as $$
begin
  perform private.require_staff();
  return query
    select p.id, p.username::text, p.display_name, pers.public_role, pers.affiliation,
           array(select c.name from public.personality_categories pc join public.categories c on c.id = pc.category_id
                  where pc.user_id = p.id order by c.arena_sort),
           (select count(*) from public.follows f where f.following_id = p.id),
           pers.verified_at, v.username::text,
           exists (select 1 from public.featured_content f where f.target_type = 'personality' and f.target_id = p.id
                    and f.starts_at <= now() and (f.ends_at is null or f.ends_at > now())),
           (select count(*) from public.reports r where r.status = 'open' and r.reason = 'impersonation'
              and r.target_type = 'user' and r.target_id = p.id)
      from public.profiles p
      join public.personality_profiles pers on pers.user_id = p.id
      left join public.profiles v on v.id = pers.verified_by
     where p.is_personality
       and (p_query is null or p.username::text ilike '%' || p_query || '%' or p.display_name ilike '%' || p_query || '%')
     order by pers.verified_at desc nulls last
     limit least(greatest(coalesce(p_limit, 100), 1), 500);
end $$;

create or replace function public.admin_list_debates(p_status text default null, p_limit integer default 100)
returns setof jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform private.require_staff();
  return query
    select private.debate_json(d) || jsonb_build_object('raw_status', d.status, 'moderation_status', d.moderation_status,
                                                        'votes_a', d.votes_a, 'votes_b', d.votes_b)
      from public.arena_debates d
     where p_status is null or d.status = p_status
     order by d.updated_at desc
     limit least(greatest(coalesce(p_limit, 100), 1), 500);
end $$;

-- ---------------------------------------------------------------------------
-- 11. Notification preference: debate notifications follow notify_battles.
-- ---------------------------------------------------------------------------
-- Adds p_debate (stored in notifications.debate_id at insert time, so the
-- push webhook sees it). Dropped first: a new defaulted arg would otherwise
-- create an ambiguous overload.
drop function private.notify(uuid, public.notification_type, uuid, uuid, uuid, uuid, jsonb, uuid);
create function private.notify(
  p_recipient uuid, p_type public.notification_type, p_actor uuid,
  p_post uuid default null, p_comment uuid default null, p_battle uuid default null,
  p_data jsonb default '{}'::jsonb, p_actor_real uuid default null, p_debate uuid default null
) returns void language plpgsql security definer set search_path = public as $$
declare
  s public.user_settings;
  v_real_actor uuid := coalesce(p_actor_real, p_actor);
begin
  if p_recipient is null or p_recipient = v_real_actor then return; end if;
  if v_real_actor is not null and private.is_blocked_between(p_recipient, v_real_actor) then return; end if;
  if v_real_actor is not null and exists (select 1 from public.mutes where muter_id = p_recipient and muted_id = v_real_actor) then return; end if;
  if p_post is not null and exists (select 1 from public.conversation_mutes where user_id = p_recipient and post_id = p_post) then return; end if;
  select * into s from public.user_settings where user_id = p_recipient;
  if found then
    if (p_type = 'comment' and not s.notify_comments)
       or (p_type = 'reply' and not s.notify_replies)
       or (p_type = 'challenge' and not s.notify_challenges)
       or (p_type = 'follow' and not s.notify_follows)
       or (p_type = 'rating_milestone' and not s.notify_milestones)
       or (p_type in ('battle_won', 'battle_engagement', 'debate_round', 'debate_result') and not s.notify_battles)
       or (p_type = 'daily_debate' and not s.notify_daily_debate) then
      return;
    end if;
  end if;
  insert into public.notifications (recipient_id, type, actor_id, post_id, comment_id, battle_id, data, debate_id)
  values (p_recipient, p_type, p_actor, p_post, p_comment, p_battle, p_data, p_debate);
end $$;

-- ---------------------------------------------------------------------------
-- 12. RLS on new tables (no policies => no direct access) + grants + jobs
-- ---------------------------------------------------------------------------
alter table public.personality_profiles enable row level security;
alter table public.personality_categories enable row level security;
alter table public.personality_applications enable row level security;
alter table public.post_agreements enable row level security;
alter table public.arena_debates enable row level security;
alter table public.arena_debate_rounds enable row level security;
alter table public.arena_debate_votes enable row level security;
alter table public.arena_debate_follows enable row level security;
revoke all on public.personality_profiles, public.personality_categories, public.personality_applications,
  public.post_agreements, public.arena_debates, public.arena_debate_rounds, public.arena_debate_votes,
  public.arena_debate_follows from anon, authenticated;

revoke execute on all functions in schema private from public, anon, authenticated;
do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig from pg_proc p
     where p.pronamespace = 'public'::regnamespace
       and p.proname in ('get_arena_categories', 'get_subcategories', 'submit_personality_application',
         'withdraw_personality_application', 'get_my_personality_status', 'update_personality_profile',
         'admin_list_personality_applications', 'admin_review_personality_application', 'admin_revoke_personality',
         'set_agreement', 'clear_agreement', 'create_debate', 'respond_to_debate', 'submit_debate_round', 'end_debate',
         'vote_debate', 'set_debate_follow', 'admin_cancel_debate', 'create_post', 'get_personality_battles',
         'get_personalities', 'get_personality', 'get_arena_feed', 'get_debate', 'get_debate_rounds', 'get_debates',
         'get_personality_analytics', 'admin_upsert_category', 'admin_list_categories', 'admin_list_personalities',
         'admin_list_debates')
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.sig);
  end loop;
end $$;

-- Readable by signed-out visitors (Arena browsing, shared debate links).
grant execute on function
  public.get_arena_categories(),
  public.get_subcategories(smallint),
  public.get_personalities(smallint, text, integer, integer),
  public.get_personality(uuid),
  public.get_personality_battles(smallint, integer),
  public.get_arena_feed(text, smallint, smallint, double precision, uuid, integer, boolean),
  public.get_debate(uuid),
  public.get_debate_rounds(uuid),
  public.get_debates(text, smallint, uuid, timestamptz, integer)
to anon, authenticated;

grant execute on function
  public.create_post(text, smallint, boolean, uuid, text, text, uuid, text, smallint),
  public.submit_personality_application(text, text, jsonb, smallint[], text),
  public.withdraw_personality_application(),
  public.get_my_personality_status(),
  public.update_personality_profile(text, text, jsonb, text, smallint[]),
  public.set_agreement(uuid, text),
  public.clear_agreement(uuid),
  public.create_debate(uuid, text, text, smallint, smallint, boolean, integer, uuid),
  public.respond_to_debate(uuid, boolean, text),
  public.submit_debate_round(uuid, text, text),
  public.end_debate(uuid),
  public.vote_debate(uuid, public.battle_side),
  public.set_debate_follow(uuid, boolean),
  public.get_personality_analytics(integer),
  public.admin_list_personality_applications(text, integer),
  public.admin_review_personality_application(uuid, boolean, text),
  public.admin_revoke_personality(uuid, text),
  public.admin_cancel_debate(uuid, text),
  public.admin_upsert_category(text, text, smallint, boolean, text, boolean, text, text, text),
  public.admin_list_categories(),
  public.admin_list_personalities(text, integer),
  public.admin_list_debates(text, integer)
to authenticated;

grant execute on all functions in schema public to service_role;
grant all on all tables in schema public to service_role;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('close-due-debates', '*/5 * * * *', 'select private.close_due_debates()');
  end if;
end $$;
