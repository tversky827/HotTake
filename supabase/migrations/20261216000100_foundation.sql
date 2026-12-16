-- =============================================================================
-- HOT TAKE — 0100 Foundation
-- Extensions, enums, private schema, and shared helper functions.
--
-- Security model summary (see docs/ARCHITECTURE.md):
--   * Every table has RLS enabled.
--   * Content tables (posts, comments, ratings, votes...) are NOT directly
--     readable or writable by clients. Reads go through `api_*` views/functions
--     that strip anonymous authorship; writes go through SECURITY DEFINER RPCs
--     that enforce bans, rate limits, moderation and business rules.
--   * Helper functions that must not be callable by clients live in `private`.
-- =============================================================================

create extension if not exists citext;
create extension if not exists pg_trgm;
create extension if not exists pgcrypto;

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to postgres, service_role;

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------
create type public.user_role         as enum ('user', 'moderator', 'admin');
create type public.account_status    as enum ('active', 'suspended', 'banned', 'deleted');
create type public.post_kind         as enum ('take', 'challenge');
create type public.moderation_status as enum ('published', 'under_review', 'removed');
create type public.battle_status     as enum ('draft', 'open', 'voting', 'closed', 'cancelled');
create type public.battle_side       as enum ('a', 'b');
create type public.report_reason     as enum (
  'harassment', 'hate', 'violence', 'spam', 'sexual', 'impersonation', 'personal_info', 'other'
);
create type public.report_status     as enum ('open', 'actioned', 'dismissed');
create type public.report_target     as enum ('post', 'comment', 'user', 'battle');
create type public.notification_type as enum (
  'comment', 'reply', 'challenge', 'follow', 'rating_milestone',
  'battle_won', 'battle_engagement', 'moderation', 'daily_debate'
);
create type public.post_visibility_default as enum ('public', 'anonymous');

-- ---------------------------------------------------------------------------
-- Generic helpers
-- ---------------------------------------------------------------------------
create or replace function private.touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- Raise a client-facing error with a stable, machine-readable code in DETAIL.
-- The mobile client maps `hint` values to friendly copy.
create or replace function private.fail(code text, message text)
returns void language plpgsql as $$
begin
  raise exception using errcode = 'P0001', message = message, hint = code;
end $$;
