-- =============================================================================
-- HOT TAKE — 0800 Write API (SECURITY DEFINER RPCs)
--
-- Every mutating action a client can take is one of these functions. Each:
--   1. calls private.require_active_user() (auth + ban/suspension check)
--   2. applies a rate limit
--   3. enforces business rules (no self-rating, blocks, anonymity, …)
-- Error codes are returned in the HINT field (see private.fail).
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Onboarding & profile
-- ---------------------------------------------------------------------------
create or replace function public.complete_onboarding(
  p_username text,
  p_display_name text,
  p_interests smallint[] default '{}',
  p_bio text default null,
  p_avatar_path text default null,
  p_accept_terms boolean default false
) returns void language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := private.require_active_user(false);
  v_problem text;
  v_username text := lower(btrim(p_username));
begin
  if not p_accept_terms then
    perform private.fail('terms_required', 'You need to accept the Community Guidelines and Terms to continue.');
  end if;
  if exists (select 1 from public.profiles where id = v_uid and username is not null) then
    perform private.fail('already_onboarded', 'Your profile is already set up.');
  end if;
  v_problem := private.username_problem(v_username);
  if v_problem is not null then
    perform private.fail('username_' || v_problem, 'That username isn''t allowed.');
  end if;
  if private.content_check(p_display_name) <> 'ok' or private.content_check(p_bio) = 'block' then
    perform private.fail('inappropriate', 'Please choose a different display name or bio.');
  end if;
  if p_avatar_path is not null and p_avatar_path !~ ('^' || v_uid::text || '/') then
    perform private.fail('invalid_avatar', 'Invalid avatar.');
  end if;

  begin
    update public.profiles
       set username = v_username,
           display_name = btrim(p_display_name),
           bio = nullif(btrim(coalesce(p_bio, '')), ''),
           avatar_path = p_avatar_path,
           onboarded_at = now()
     where id = v_uid;
  exception when unique_violation then
    perform private.fail('username_taken', 'That username is taken.');
  end;

  update public.user_settings set terms_accepted_at = now() where user_id = v_uid;

  delete from public.user_interests where user_id = v_uid;
  insert into public.user_interests (user_id, category_id)
  select v_uid, c.id from public.categories c where c.id = any(coalesce(p_interests, '{}')) and c.is_active
  on conflict do nothing;
end $$;

create or replace function public.update_profile(
  p_display_name text, p_bio text default null, p_avatar_path text default null
) returns void language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := private.require_active_user();
begin
  if private.content_check(p_display_name) <> 'ok' or private.content_check(p_bio) = 'block' then
    perform private.fail('inappropriate', 'Please choose a different display name or bio.');
  end if;
  if p_avatar_path is not null and p_avatar_path !~ ('^' || v_uid::text || '/') then
    perform private.fail('invalid_avatar', 'Invalid avatar.');
  end if;
  update public.profiles
     set display_name = btrim(p_display_name),
         bio = nullif(btrim(coalesce(p_bio, '')), ''),
         avatar_path = p_avatar_path
   where id = v_uid;
end $$;

create or replace function public.change_username(p_username text)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := private.require_active_user();
  v_username text := lower(btrim(p_username));
  v_problem text := private.username_problem(v_username);
begin
  if v_problem is not null then
    perform private.fail('username_' || v_problem, 'That username isn''t allowed.');
  end if;
  perform private.check_rate_limit(v_uid, 'username_change');
  begin
    update public.profiles set username = v_username, username_changed_at = now() where id = v_uid;
  exception when unique_violation then
    perform private.fail('username_taken', 'That username is taken.');
  end;
end $$;

create or replace function public.set_interests(p_interests smallint[])
returns void language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := private.require_active_user(false);
begin
  delete from public.user_interests where user_id = v_uid;
  insert into public.user_interests (user_id, category_id)
  select v_uid, c.id from public.categories c where c.id = any(coalesce(p_interests, '{}')) and c.is_active
  on conflict do nothing;
end $$;

create or replace function public.update_settings(p_settings jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := private.require_active_user(false);
begin
  update public.user_settings s set
    default_post_visibility = coalesce((p_settings ->> 'default_post_visibility')::public.post_visibility_default, s.default_post_visibility),
    notify_comments     = coalesce((p_settings ->> 'notify_comments')::boolean, s.notify_comments),
    notify_replies      = coalesce((p_settings ->> 'notify_replies')::boolean, s.notify_replies),
    notify_challenges   = coalesce((p_settings ->> 'notify_challenges')::boolean, s.notify_challenges),
    notify_follows      = coalesce((p_settings ->> 'notify_follows')::boolean, s.notify_follows),
    notify_milestones   = coalesce((p_settings ->> 'notify_milestones')::boolean, s.notify_milestones),
    notify_battles      = coalesce((p_settings ->> 'notify_battles')::boolean, s.notify_battles),
    notify_daily_debate = coalesce((p_settings ->> 'notify_daily_debate')::boolean, s.notify_daily_debate),
    push_enabled        = coalesce((p_settings ->> 'push_enabled')::boolean, s.push_enabled),
    analytics_opt_in    = coalesce((p_settings ->> 'analytics_opt_in')::boolean, s.analytics_opt_in)
  where s.user_id = v_uid;
end $$;

-- ---------------------------------------------------------------------------
-- Posts & challenges
-- ---------------------------------------------------------------------------
create or replace function public.create_post(
  p_body text,
  p_category_id smallint,
  p_is_anonymous boolean default false,
  p_parent_post_id uuid default null,       -- set => this is a challenge
  p_image_path text default null,
  p_link_url text default null,
  p_daily_debate_id uuid default null,
  p_stance text default null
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
  if not exists (select 1 from public.categories where id = p_category_id and is_active) then
    perform private.fail('invalid_category', 'Pick a category.');
  end if;
  -- Public posts: image must be in the caller's own post-images folder.
  -- Anonymous posts: image must be an anon-images upload owned by the caller.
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
    -- Can't challenge a PUBLIC take from someone you're in a block with.
    -- (For anonymous takes we can't say no without leaking who wrote it; the
    -- author simply never sees it — see private.post_cards.)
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

  insert into public.posts (author_id, kind, parent_post_id, category_id, body, is_anonymous, image_path, link_url,
                            moderation_status)
  values (v_uid, v_kind, p_parent_post_id, p_category_id, v_body, coalesce(p_is_anonymous, false),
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

create or replace function public.delete_post(p_post_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := private.require_active_user(false);
begin
  update public.posts set deleted_at = now()
   where id = p_post_id and author_id = v_uid and deleted_at is null;
  if not found then
    perform private.fail('not_found', 'Take not found.');
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Ratings
-- ---------------------------------------------------------------------------
create or replace function public.rate_post(p_post_id uuid, p_value smallint)
returns table (rating_count integer, avg_rating numeric, r1 integer, r2 integer, r3 integer, r4 integer, r5 integer,
               controversy double precision, my_rating smallint)
language plpgsql security definer set search_path = public as $$
declare
  v_uid  uuid := private.require_active_user();
  v_post public.posts;
begin
  if p_value is null or p_value not between 1 and 5 then
    perform private.fail('invalid_rating', 'Ratings go from 1 to 5.');
  end if;
  select * into v_post from public.posts
   where id = p_post_id and deleted_at is null and moderation_status = 'published';
  if not found then
    perform private.fail('not_found', 'That take is no longer available.');
  end if;
  -- Anonymous posting is never anonymous voting: ownership is checked on the
  -- real author_id regardless of is_anonymous.
  if v_post.author_id = v_uid then
    perform private.fail('self_rating', 'You can''t rate your own take.');
  end if;
  if not v_post.is_anonymous and private.is_blocked_between(v_uid, v_post.author_id) then
    perform private.fail('blocked', 'You can''t interact with this account.');
  end if;

  -- Only count genuinely new/changed ratings against the limit.
  if not exists (select 1 from public.post_ratings pr where pr.post_id = p_post_id and pr.user_id = v_uid and pr.value = p_value) then
    perform private.check_rate_limit(v_uid, 'rating');
    insert into public.post_ratings (post_id, user_id, value)
    values (p_post_id, v_uid, p_value)
    on conflict (post_id, user_id) do update set value = excluded.value, updated_at = now()
      where public.post_ratings.value is distinct from excluded.value;
  end if;

  return query
    select s.rating_count, round(s.avg_rating, 2), s.r1, s.r2, s.r3, s.r4, s.r5,
           case when s.rating_count >= private.config_int('min_ratings_for_controversy', 10)
                then round(s.controversy::numeric, 3)::double precision end,
           p_value
      from public.post_stats s where s.post_id = p_post_id;
end $$;

create or replace function public.clear_rating(p_post_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := private.require_active_user();
begin
  delete from public.post_ratings where post_id = p_post_id and user_id = v_uid;
end $$;

-- ---------------------------------------------------------------------------
-- Comments
-- ---------------------------------------------------------------------------
create or replace function public.create_comment(
  p_body text, p_post_id uuid default null, p_battle_id uuid default null, p_parent_id uuid default null
) returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_uid    uuid := private.require_active_user();
  v_body   text := btrim(coalesce(p_body, ''));
  v_max    integer := private.config_int('max_comment_length', 1000);
  v_parent public.comments;
  v_post   public.posts;
  v_depth  smallint := 0;
  v_root   uuid;
  v_check  text;
  v_id     uuid;
  v_anon   boolean := false;
  v_post_id uuid := p_post_id;
  v_battle_id uuid := p_battle_id;
begin
  if char_length(v_body) = 0 then perform private.fail('empty', 'Write something first.'); end if;
  if char_length(v_body) > v_max then
    perform private.fail('too_long', format('Comments are limited to %s characters.', v_max));
  end if;

  if p_parent_id is not null then
    select * into v_parent from public.comments where id = p_parent_id and deleted_at is null;
    if not found then perform private.fail('not_found', 'That comment is no longer available.'); end if;
    v_post_id := v_parent.post_id;
    v_battle_id := v_parent.battle_id;
    if v_parent.depth >= private.config_int('max_comment_depth', 2) then
      -- flatten: reply to the deepest allowed level's parent thread
      v_depth := v_parent.depth;
      v_root := coalesce(v_parent.root_id, v_parent.id);
      p_parent_id := coalesce(v_parent.parent_id, v_parent.id);
    else
      v_depth := v_parent.depth + 1;
      v_root := coalesce(v_parent.root_id, v_parent.id);
    end if;
    if not v_parent.is_anonymous and private.is_blocked_between(v_uid, v_parent.author_id) then
      perform private.fail('blocked', 'You can''t interact with this account.');
    end if;
  end if;

  if (v_post_id is null) = (v_battle_id is null) then
    perform private.fail('invalid_target', 'Nothing to comment on.');
  end if;

  if v_post_id is not null then
    select * into v_post from public.posts where id = v_post_id and deleted_at is null and moderation_status = 'published';
    if not found then perform private.fail('not_found', 'That take is no longer available.'); end if;
    if not v_post.is_anonymous and private.is_blocked_between(v_uid, v_post.author_id) then
      perform private.fail('blocked', 'You can''t interact with this account.');
    end if;
    -- The author of an anonymous post always comments anonymously on it.
    v_anon := v_post.is_anonymous and v_post.author_id = v_uid;
  else
    if not exists (select 1 from public.battles where id = v_battle_id and deleted_at is null
                   and moderation_status = 'published' and status <> 'cancelled') then
      perform private.fail('not_found', 'That battle is no longer available.');
    end if;
  end if;

  perform private.check_rate_limit(v_uid, 'comment');
  v_check := private.content_check(v_body);
  if v_check = 'block' then
    insert into public.moderation_actions (action, target_type, target_user_id, reason, metadata)
    values ('auto_block', 'comment', v_uid, 'blocked term', jsonb_build_object('body', left(v_body, 500)));
    perform private.fail('content_blocked', 'This comment breaks our Community Guidelines.');
  end if;

  insert into public.comments (post_id, battle_id, parent_id, root_id, depth, author_id, is_anonymous, body, moderation_status)
  values (v_post_id, v_battle_id, p_parent_id, v_root, v_depth, v_uid, v_anon, v_body,
          case when v_check = 'review' then 'under_review'::public.moderation_status else 'published' end)
  returning id into v_id;
  return v_id;
end $$;

create or replace function public.delete_comment(p_comment_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := private.require_active_user(false);
begin
  update public.comments set deleted_at = now()
   where id = p_comment_id and author_id = v_uid and deleted_at is null;
  if not found then perform private.fail('not_found', 'Comment not found.'); end if;
end $$;

create or replace function public.toggle_comment_like(p_comment_id uuid)
returns boolean language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := private.require_active_user();
  v_c   public.comments;
begin
  select * into v_c from public.comments where id = p_comment_id and deleted_at is null;
  if not found then perform private.fail('not_found', 'Comment not found.'); end if;
  if v_c.author_id = v_uid then perform private.fail('self_like', 'You can''t like your own comment.'); end if;
  if not v_c.is_anonymous and private.is_blocked_between(v_uid, v_c.author_id) then
    perform private.fail('blocked', 'You can''t interact with this account.');
  end if;
  delete from public.comment_reactions where comment_id = p_comment_id and user_id = v_uid;
  if found then return false; end if;
  perform private.check_rate_limit(v_uid, 'reaction');
  insert into public.comment_reactions (comment_id, user_id) values (p_comment_id, v_uid);
  return true;
end $$;

-- ---------------------------------------------------------------------------
-- Social graph & safety
-- ---------------------------------------------------------------------------
create or replace function public.follow_user(p_user_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := private.require_active_user();
begin
  if p_user_id = v_uid then perform private.fail('self_follow', 'You can''t follow yourself.'); end if;
  if not exists (select 1 from public.profiles where id = p_user_id and status not in ('banned', 'deleted') and username is not null) then
    perform private.fail('not_found', 'User not found.');
  end if;
  if private.is_blocked_between(v_uid, p_user_id) then
    perform private.fail('blocked', 'You can''t follow this account.');
  end if;
  if exists (select 1 from public.follows where follower_id = v_uid and following_id = p_user_id) then return; end if;
  perform private.check_rate_limit(v_uid, 'follow');
  insert into public.follows (follower_id, following_id) values (v_uid, p_user_id) on conflict do nothing;
end $$;

create or replace function public.unfollow_user(p_user_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := private.require_active_user(false);
begin
  delete from public.follows where follower_id = v_uid and following_id = p_user_id;
end $$;

create or replace function public.block_user(p_user_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := private.require_active_user(false);
begin
  if p_user_id = v_uid then perform private.fail('self_block', 'You can''t block yourself.'); end if;
  insert into public.blocks (blocker_id, blocked_id) values (v_uid, p_user_id) on conflict do nothing;
  -- blocking severs follows in both directions
  delete from public.follows
   where (follower_id = v_uid and following_id = p_user_id) or (follower_id = p_user_id and following_id = v_uid);
end $$;

create or replace function public.unblock_user(p_user_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := private.require_active_user(false);
begin
  delete from public.blocks where blocker_id = v_uid and blocked_id = p_user_id;
end $$;

create or replace function public.mute_user(p_user_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := private.require_active_user(false);
begin
  if p_user_id = v_uid then perform private.fail('self_mute', 'You can''t mute yourself.'); end if;
  insert into public.mutes (muter_id, muted_id) values (v_uid, p_user_id) on conflict do nothing;
end $$;

create or replace function public.unmute_user(p_user_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := private.require_active_user(false);
begin
  delete from public.mutes where muter_id = v_uid and muted_id = p_user_id;
end $$;

create or replace function public.set_conversation_muted(p_post_id uuid, p_muted boolean)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := private.require_active_user(false);
begin
  if p_muted then
    insert into public.conversation_mutes (user_id, post_id) values (v_uid, p_post_id) on conflict do nothing;
  else
    delete from public.conversation_mutes where user_id = v_uid and post_id = p_post_id;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Reporting. Reporter learns nothing about the target's identity. Reaching
-- the configured number of distinct reports pulls content into review.
-- ---------------------------------------------------------------------------
create or replace function public.report_content(
  p_target_type public.report_target, p_target_id uuid, p_reason public.report_reason, p_details text default null
) returns void language plpgsql security definer set search_path = public as $$
declare
  v_uid       uuid := private.require_active_user(false);
  v_owner     uuid;
  v_snapshot  text;
  v_threshold integer := private.config_int('auto_review_report_threshold', 5);
  v_count     integer;
begin
  if p_target_type = 'post' then
    select author_id, body into v_owner, v_snapshot from public.posts where id = p_target_id;
  elsif p_target_type = 'comment' then
    select author_id, body into v_owner, v_snapshot from public.comments where id = p_target_id;
  elsif p_target_type = 'user' then
    select id, coalesce(username::text, '') || ' / ' || coalesce(display_name, '') || ' / ' || coalesce(bio, '')
      into v_owner, v_snapshot from public.profiles where id = p_target_id;
  elsif p_target_type = 'battle' then
    select creator_id, topic into v_owner, v_snapshot from public.battles where id = p_target_id;
  end if;
  if v_owner is null then perform private.fail('not_found', 'Nothing to report.'); end if;
  if v_owner = v_uid then perform private.fail('self_report', 'You can''t report yourself.'); end if;

  perform private.check_rate_limit(v_uid, 'report');
  insert into public.reports (reporter_id, target_type, target_id, target_user_id, reason, details, content_snapshot)
  values (v_uid, p_target_type, p_target_id, v_owner, p_reason, left(p_details, 1000), left(v_snapshot, 4000))
  on conflict (reporter_id, target_type, target_id) do nothing;

  select count(*) into v_count from public.reports
   where target_type = p_target_type and target_id = p_target_id and status = 'open';

  if p_target_type = 'post' then
    update public.post_stats set report_count = v_count where post_id = p_target_id;
    if v_count >= v_threshold then
      update public.posts set moderation_status = 'under_review'
       where id = p_target_id and moderation_status = 'published';
      if found then
        insert into public.moderation_actions (action, target_type, target_id, target_user_id, reason)
        values ('auto_review', 'post', p_target_id, v_owner, format('%s reports', v_count));
      end if;
    end if;
  elsif p_target_type = 'comment' and v_count >= v_threshold then
    update public.comments set moderation_status = 'under_review'
     where id = p_target_id and moderation_status = 'published';
    if found then
      insert into public.moderation_actions (action, target_type, target_id, target_user_id, reason)
      values ('auto_review', 'comment', p_target_id, v_owner, format('%s reports', v_count));
    end if;
  end if;
end $$;

create or replace function public.submit_appeal(p_message text, p_moderation_action_id uuid default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();   -- suspended/banned users must be able to appeal
  v_id uuid;
begin
  if v_uid is null then perform private.fail('not_authenticated', 'Sign in first.'); end if;
  if (select count(*) from public.appeals where user_id = v_uid and created_at > now() - interval '1 day') >= 3 then
    perform private.fail('rate_limited', 'You''ve already sent several appeals today.');
  end if;
  insert into public.appeals (user_id, moderation_action_id, message)
  values (v_uid, p_moderation_action_id, btrim(p_message)) returning id into v_id;
  return v_id;
end $$;

-- ---------------------------------------------------------------------------
-- Notifications
-- ---------------------------------------------------------------------------
create or replace function public.mark_notifications_read(p_ids uuid[] default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  update public.notifications set read_at = now()
   where recipient_id = auth.uid() and read_at is null
     and (p_ids is null or id = any(p_ids));
end $$;

create or replace function public.register_push_token(p_token text, p_platform text)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := private.require_active_user(false);
begin
  if p_token !~ '^(ExponentPushToken|ExpoPushToken)\[[A-Za-z0-9_-]+\]$' then
    perform private.fail('invalid_token', 'Invalid push token.');
  end if;
  insert into public.push_tokens (token, user_id, platform) values (p_token, v_uid, p_platform)
  on conflict (token) do update set user_id = excluded.user_id, platform = excluded.platform, last_seen = now();
end $$;

create or replace function public.unregister_push_token(p_token text)
returns void language sql security definer set search_path = public as $$
  delete from public.push_tokens where token = p_token and user_id = auth.uid();
$$;

-- ---------------------------------------------------------------------------
-- Sharing & analytics
-- ---------------------------------------------------------------------------
create or replace function public.record_share(p_post_id uuid, p_channel text default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
begin
  if not exists (select 1 from public.posts where id = p_post_id and deleted_at is null and moderation_status = 'published') then
    return;
  end if;
  -- count at most one share per user per post per hour toward ranking
  if v_uid is null or not exists (
       select 1 from public.analytics_events
        where user_id = v_uid and event_name = 'share' and properties ->> 'post_id' = p_post_id::text
          and created_at > now() - interval '1 hour') then
    update public.post_stats set share_count = share_count + 1 where post_id = p_post_id;
    perform private.refresh_post_scores(p_post_id);
  end if;
  insert into public.analytics_events (user_id, event_name, properties)
  values (v_uid, 'share', jsonb_build_object('post_id', p_post_id, 'channel', left(p_channel, 32)));
end $$;

create or replace function public.track_events(p_events jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_opt boolean;
begin
  if jsonb_typeof(p_events) <> 'array' or jsonb_array_length(p_events) > 50 then
    perform private.fail('invalid_events', 'Invalid analytics batch.');
  end if;
  select analytics_opt_in into v_opt from public.user_settings where user_id = v_uid;
  if v_uid is not null and v_opt is false then return; end if;
  insert into public.analytics_events (user_id, event_name, properties, session_id, platform, app_version, created_at)
  select v_uid,
         e ->> 'name',
         coalesce(e -> 'properties', '{}'::jsonb),
         nullif(e ->> 'session_id', '')::uuid,
         left(e ->> 'platform', 16),
         left(e ->> 'app_version', 32),
         least(coalesce((e ->> 'at')::timestamptz, now()), now())
    from jsonb_array_elements(p_events) e
   where (e ->> 'name') ~ '^[a-z_]{2,48}$'
     and pg_column_size(coalesce(e -> 'properties', '{}'::jsonb)) < 2048;
end $$;

create or replace function public.register_device(p_device_id text)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null or p_device_id is null or char_length(p_device_id) not between 16 and 128 then return; end if;
  insert into public.account_devices (user_id, device_hash)
  values (v_uid, encode(digest('hottake-device:' || p_device_id, 'sha256'), 'hex'))
  on conflict (user_id, device_hash) do update set last_seen = now();
end $$;

-- ---------------------------------------------------------------------------
-- Battles
-- ---------------------------------------------------------------------------
create or replace function public.create_battle(
  p_topic text, p_body text, p_category_id smallint default null,
  p_invited_user_id uuid default null, p_voting_hours integer default 24
) returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := private.require_active_user();
  v_id uuid;
begin
  if private.content_check(p_topic) = 'block' or private.content_check(p_body) = 'block' then
    perform private.fail('content_blocked', 'This battle breaks our Community Guidelines.');
  end if;
  if p_invited_user_id is not null and (p_invited_user_id = v_uid or private.is_blocked_between(v_uid, p_invited_user_id)) then
    perform private.fail('invalid_opponent', 'You can''t invite that account.');
  end if;
  perform private.check_rate_limit(v_uid, 'battle');
  insert into public.battles (creator_id, topic, category_id, invited_user_id, status, voting_hours)
  values (v_uid, btrim(p_topic), p_category_id, p_invited_user_id, 'open',
          least(greatest(coalesce(p_voting_hours, 24), 1), 168))
  returning id into v_id;
  -- the voting window starts when an opponent takes side B (see join_battle)
  insert into public.battle_participants (battle_id, side, user_id, body) values (v_id, 'a', v_uid, btrim(p_body));
  return v_id;
end $$;

create or replace function public.join_battle(p_battle_id uuid, p_body text)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := private.require_active_user();
  v_b public.battles;
  v_a_user uuid;
begin
  select * into v_b from public.battles where id = p_battle_id and deleted_at is null for update;
  if not found or v_b.status <> 'open' then perform private.fail('not_open', 'This battle isn''t accepting opponents.'); end if;
  if v_b.invited_user_id is not null and v_b.invited_user_id <> v_uid then
    perform private.fail('not_invited', 'This battle is invite-only.');
  end if;
  select user_id into v_a_user from public.battle_participants where battle_id = p_battle_id and side = 'a';
  if v_a_user = v_uid then perform private.fail('self_battle', 'You can''t battle yourself.'); end if;
  if private.is_blocked_between(v_uid, v_a_user) then perform private.fail('blocked', 'You can''t join this battle.'); end if;
  if private.content_check(p_body) = 'block' then
    perform private.fail('content_blocked', 'This take breaks our Community Guidelines.');
  end if;
  insert into public.battle_participants (battle_id, side, user_id, body) values (p_battle_id, 'b', v_uid, btrim(p_body));
  update public.battles set status = 'voting', starts_at = now(), voting_ends_at = now() + make_interval(hours => v_b.voting_hours)
   where id = p_battle_id;
end $$;

create or replace function public.vote_battle(p_battle_id uuid, p_side public.battle_side)
returns table (votes_a integer, votes_b integer, my_vote public.battle_side)
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := private.require_active_user();
  v_b public.battles;
begin
  select * into v_b from public.battles where id = p_battle_id and deleted_at is null and moderation_status = 'published';
  if not found or v_b.status <> 'voting' or v_b.voting_ends_at <= now() then
    perform private.fail('not_voting', 'Voting is closed for this battle.');
  end if;
  if exists (select 1 from public.battle_participants where battle_id = p_battle_id and user_id = v_uid) then
    perform private.fail('participant_vote', 'You can''t vote in your own battle.');
  end if;
  if exists (select 1 from public.battle_participants bp where bp.battle_id = p_battle_id
             and private.is_blocked_between(v_uid, bp.user_id)) then
    perform private.fail('blocked', 'You can''t vote in this battle.');
  end if;
  perform private.check_rate_limit(v_uid, 'battle_vote');
  insert into public.battle_votes (battle_id, user_id, side) values (p_battle_id, v_uid, p_side)
  on conflict (battle_id, user_id) do update set side = excluded.side, updated_at = now()
    where public.battle_votes.side is distinct from excluded.side;
  return query select b.votes_a, b.votes_b, p_side from public.battles b where b.id = p_battle_id;
end $$;
