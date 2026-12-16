-- =============================================================================
-- HOT TAKE — 0200 Profiles, settings, categories, interests
-- =============================================================================

-- ---------------------------------------------------------------------------
-- profiles: PUBLIC identity only. Never store email/phone/etc here —
-- private account data stays in auth.users or user_settings.
-- ---------------------------------------------------------------------------
create table public.profiles (
  id                uuid primary key references auth.users (id) on delete cascade,
  username          citext unique,               -- null until onboarding sets it
  display_name      text,
  bio               text,
  avatar_path       text,                        -- storage path in `avatars` bucket
  role              public.user_role not null default 'user',
  status            public.account_status not null default 'active',
  suspended_until   timestamptz,
  is_verified       boolean not null default false,
  is_creator        boolean not null default false,
  onboarded_at      timestamptz,
  username_changed_at timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  constraint username_format check (
    username is null or username ~ '^[a-z0-9_]{3,20}$'
  ),
  constraint display_name_len check (
    display_name is null or char_length(btrim(display_name)) between 1 and 40
  ),
  constraint bio_len check (bio is null or char_length(bio) <= 160)
);

create index profiles_username_trgm on public.profiles using gin ((username::text) gin_trgm_ops);
create index profiles_display_name_trgm on public.profiles using gin (display_name gin_trgm_ops);

create trigger profiles_touch before update on public.profiles
  for each row execute function private.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Reserved / blocked usernames (impersonation + brand protection)
-- ---------------------------------------------------------------------------
create table public.reserved_usernames (
  pattern    text primary key,     -- matched as a substring of the username
  reason     text not null default 'reserved',
  created_at timestamptz not null default now()
);

insert into public.reserved_usernames (pattern, reason) values
  ('admin', 'staff'), ('moderator', 'staff'), ('hottake', 'brand'), ('hot_take', 'brand'),
  ('support', 'staff'), ('official', 'impersonation'), ('staff', 'staff'),
  ('apple', 'impersonation'), ('system', 'staff'), ('root', 'staff'),
  ('help', 'staff'), ('security', 'staff'), ('verified', 'impersonation'),
  ('anonymous', 'confusion'), ('deleted', 'confusion');

-- Profanity/slur fragments that are not allowed in usernames.
-- Kept deliberately short here; extend via admin dashboard.
create table public.blocked_terms (
  term       text primary key,
  severity   smallint not null default 2 check (severity between 1 and 3),
  -- 1 = flag for review, 2 = block in usernames, 3 = block everywhere
  created_at timestamptz not null default now()
);

insert into public.blocked_terms (term, severity) values
  ('nazi', 3), ('hitler', 2), ('rape', 3), ('kkk', 3),
  ('fuck', 2), ('shit', 1), ('cunt', 2), ('nigg', 3), ('fag', 3), ('retard', 2);

create or replace function private.username_problem(p_username text)
returns text language plpgsql stable security definer set search_path = public as $$
declare
  v text := lower(coalesce(p_username, ''));
begin
  if v !~ '^[a-z0-9_]{3,20}$' then
    return 'invalid_format';
  end if;
  if exists (select 1 from public.reserved_usernames r where position(r.pattern in v) > 0) then
    return 'reserved';
  end if;
  if exists (select 1 from public.blocked_terms b where b.severity >= 2 and position(b.term in v) > 0) then
    return 'inappropriate';
  end if;
  return null;
end $$;

-- ---------------------------------------------------------------------------
-- user_settings: PRIVATE, one row per user, only the owner can read/write.
-- ---------------------------------------------------------------------------
create table public.user_settings (
  user_id                 uuid primary key references public.profiles (id) on delete cascade,
  default_post_visibility public.post_visibility_default not null default 'public',
  notify_comments         boolean not null default true,
  notify_replies          boolean not null default true,
  notify_challenges       boolean not null default true,
  notify_follows          boolean not null default true,
  notify_milestones       boolean not null default true,
  notify_battles          boolean not null default true,
  notify_daily_debate     boolean not null default true,
  push_enabled            boolean not null default true,
  analytics_opt_in        boolean not null default true,
  terms_accepted_at       timestamptz,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now()
);

create trigger user_settings_touch before update on public.user_settings
  for each row execute function private.touch_updated_at();

-- ---------------------------------------------------------------------------
-- categories + user_interests
-- ---------------------------------------------------------------------------
create table public.categories (
  id          smallint generated always as identity primary key,
  slug        text not null unique check (slug ~ '^[a-z0-9-]{2,32}$'),
  name        text not null,
  emoji       text,
  sort_order  smallint not null default 100,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now()
);

insert into public.categories (slug, name, sort_order) values
  ('general', 'General Life', 1),
  ('pop-culture', 'Pop Culture', 2),
  ('sports', 'Sports', 3),
  ('relationships', 'Relationships', 4),
  ('technology', 'Technology', 5),
  ('food', 'Food', 6),
  ('business', 'Business', 7),
  ('finance', 'Finance', 8),
  ('entertainment', 'Entertainment', 9),
  ('politics', 'Politics', 10),
  ('lifestyle', 'Lifestyle', 11),
  ('health', 'Health', 12),
  ('education', 'Education', 13),
  ('parenting', 'Parenting', 14),
  ('religion', 'Religion', 15);

create table public.user_interests (
  user_id     uuid not null references public.profiles (id) on delete cascade,
  category_id smallint not null references public.categories (id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (user_id, category_id)
);

create index user_interests_category on public.user_interests (category_id);

-- ---------------------------------------------------------------------------
-- New auth user -> profile + settings rows
-- ---------------------------------------------------------------------------
create or replace function private.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id) values (new.id) on conflict do nothing;
  insert into public.user_settings (user_id) values (new.id) on conflict do nothing;
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

-- ---------------------------------------------------------------------------
-- Role / status helpers (SECURITY DEFINER so they can read profiles under RLS)
-- ---------------------------------------------------------------------------
create or replace function public.is_staff(p_min public.user_role default 'moderator')
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid()
      and p.status = 'active'
      and (case p.role when 'admin' then 2 when 'moderator' then 1 else 0 end)
          >= (case p_min when 'admin' then 2 when 'moderator' then 1 else 0 end)
  );
$$;

-- Ensures the caller is signed in, onboarded, and not suspended/banned.
-- Returns the caller's id. Used at the top of every write RPC.
create or replace function private.require_active_user(p_require_onboarded boolean default true)
returns uuid language plpgsql stable security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_p   public.profiles;
begin
  if v_uid is null then
    perform private.fail('not_authenticated', 'You need to sign in first.');
  end if;
  select * into v_p from public.profiles where id = v_uid;
  if not found then
    perform private.fail('no_profile', 'Your profile could not be found.');
  end if;
  if v_p.status = 'banned' or v_p.status = 'deleted' then
    perform private.fail('account_banned', 'This account has been banned.');
  end if;
  if v_p.status = 'suspended' and (v_p.suspended_until is null or v_p.suspended_until > now()) then
    perform private.fail('account_suspended', 'This account is temporarily suspended.');
  end if;
  if p_require_onboarded and v_p.username is null then
    perform private.fail('not_onboarded', 'Finish setting up your profile first.');
  end if;
  return v_uid;
end $$;
