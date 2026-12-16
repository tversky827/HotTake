-- =============================================================================
-- HOT TAKE — 1000 Row Level Security & privileges
--
-- Principle: deny by default. RLS is enabled on EVERY table in `public`.
-- Clients get direct table access only to a handful of their own private
-- rows. Everything else goes through the RPCs defined in 0700–0900.
-- =============================================================================

-- 1. Enable RLS everywhere.
do $$
declare t record;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t.tablename);
  end loop;
end $$;

-- 2. Strip every default privilege Supabase grants on public tables/functions.
revoke all on all tables    in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
-- (functions owned by extensions such as citext/pg_trgm keep their grants,
--  otherwise operators like citext = citext would break for API roles)
do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig
      from pg_proc p
     where p.pronamespace = 'public'::regnamespace
       and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.sig);
  end loop;
end $$;
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;

-- private schema: never accessible to API roles
revoke all on all tables in schema private from public, anon, authenticated;
revoke execute on all functions in schema private from public, anon, authenticated;

-- 3. Direct-table access (own rows only).
grant select on public.categories to anon, authenticated;
create policy categories_read on public.categories for select to anon, authenticated using (is_active);

grant select on public.app_config to anon, authenticated;
create policy app_config_read on public.app_config for select to anon, authenticated using (true);

grant select on public.profiles to authenticated;
create policy profiles_self_read on public.profiles for select to authenticated using (id = auth.uid());

grant select on public.user_settings to authenticated;
create policy user_settings_self_read on public.user_settings for select to authenticated using (user_id = auth.uid());

grant select on public.user_interests to authenticated;
create policy user_interests_self_read on public.user_interests for select to authenticated using (user_id = auth.uid());

-- notifications: own rows only; SELECT is needed for Supabase Realtime.
grant select on public.notifications to authenticated;
create policy notifications_self_read on public.notifications for select to authenticated using (recipient_id = auth.uid());

-- No policies (=> no access) on: posts, post_stats, post_ratings, rating_events,
-- comments, comment_reactions, follows, blocks, mutes, battles, battle_*,
-- daily_debate*, featured_content, reports, moderation_actions, appeals,
-- user_reputation, analytics_events, rate_limit_*, account_devices,
-- banned_device_hashes, push_tokens, conversation_mutes, reserved_usernames,
-- blocked_terms.

-- 4. RPC execute grants.
-- Read RPCs available to signed-out visitors (deep-linked shares, browsing).
grant execute on function
  public.get_feed(text, double precision, uuid, integer),
  public.get_discover(text, smallint, double precision, uuid, integer),
  public.get_post(uuid),
  public.get_challenges(uuid, double precision, uuid, integer),
  public.get_user_posts(uuid, public.post_kind, boolean, double precision, uuid, integer),
  public.search_posts(text, smallint, double precision, uuid, integer),
  public.get_profile(text, uuid),
  public.search_users(text, integer, integer),
  public.get_follow_list(uuid, text, integer, timestamptz),
  public.get_categories(),
  public.get_trending_categories(integer),
  public.get_comments(uuid, uuid, text, double precision, uuid, integer),
  public.get_replies(uuid, timestamptz, integer),
  public.get_battles(text, timestamptz, integer),
  public.get_user_battles(uuid, timestamptz, integer),
  public.get_daily_debate(date),
  public.get_daily_debate_posts(uuid, text, double precision, uuid, integer),
  public.get_leaderboard(text, text, integer),
  public.check_username(text),
  public.compute_post_scores(integer, integer, integer, integer, integer, integer, integer, integer, timestamptz),
  public.record_share(uuid, text),
  public.track_events(jsonb)
to anon, authenticated;

-- Signed-in only.
grant execute on function
  public.is_staff(public.user_role),
  public.get_my_account(),
  public.get_blocked_users(),
  public.get_muted_users(),
  public.get_notifications(timestamptz, integer),
  public.get_unread_notification_count(),
  public.complete_onboarding(text, text, smallint[], text, text, boolean),
  public.update_profile(text, text, text),
  public.change_username(text),
  public.set_interests(smallint[]),
  public.update_settings(jsonb),
  public.create_post(text, smallint, boolean, uuid, text, text, uuid, text),
  public.delete_post(uuid),
  public.rate_post(uuid, smallint),
  public.clear_rating(uuid),
  public.create_comment(text, uuid, uuid, uuid),
  public.delete_comment(uuid),
  public.toggle_comment_like(uuid),
  public.follow_user(uuid),
  public.unfollow_user(uuid),
  public.block_user(uuid),
  public.unblock_user(uuid),
  public.mute_user(uuid),
  public.unmute_user(uuid),
  public.set_conversation_muted(uuid, boolean),
  public.report_content(public.report_target, uuid, public.report_reason, text),
  public.submit_appeal(text, uuid),
  public.mark_notifications_read(uuid[]),
  public.register_push_token(text, text),
  public.unregister_push_token(text),
  public.register_device(text),
  public.create_battle(text, text, smallint, uuid, integer),
  public.join_battle(uuid, text),
  public.vote_battle(uuid, public.battle_side),
  -- admin RPCs check roles internally; granting execute only lets them be called
  public.admin_list_reports(public.report_status, timestamptz, integer),
  public.admin_review_queue(integer),
  public.admin_set_content_status(text, uuid, public.moderation_status, text),
  public.admin_dismiss_report(uuid, text),
  public.admin_set_user_status(uuid, public.account_status, timestamptz, text),
  public.admin_set_user_flags(uuid, boolean, boolean, public.user_role, text),
  public.admin_search_users(text, integer, integer),
  public.admin_upsert_category(text, text, smallint, boolean),
  public.admin_upsert_daily_debate(date, text, text, smallint, text),
  public.admin_feature(text, uuid, text, timestamptz, text),
  public.admin_unfeature(uuid),
  public.admin_audit_log(timestamptz, integer),
  public.admin_list_appeals(text),
  public.admin_resolve_appeal(uuid, boolean, text),
  public.admin_metrics(integer)
to authenticated;

-- service_role (Edge Functions) keeps full access.
grant usage on schema private to service_role;
grant all on all tables in schema public to service_role;
grant execute on all functions in schema public to service_role;
grant execute on all functions in schema private to service_role;
