-- Notifications carry debate_id so the app can open the debate.
drop function public.get_notifications(timestamptz, integer);
create function public.get_notifications(p_before timestamptz default null, p_limit integer default 30)
returns table (
  id uuid, type public.notification_type, created_at timestamptz, read_at timestamptz,
  post_id uuid, comment_id uuid, battle_id uuid, data jsonb,
  actor_id uuid, actor_username text, actor_display_name text, actor_avatar_path text,
  post_preview text, debate_id uuid
)
language sql stable security definer set search_path = public as $$
  select n.id, n.type, n.created_at, n.read_at, n.post_id, n.comment_id, n.battle_id, n.data,
         a.id, a.username::text, a.display_name, a.avatar_path,
         left(p.body, 120), n.debate_id
    from public.notifications n
    left join public.profiles a on a.id = n.actor_id and a.status not in ('banned', 'deleted')
    left join public.posts p on p.id = n.post_id and p.deleted_at is null
   where n.recipient_id = auth.uid()
     and (p_before is null or n.created_at < p_before)
   order by n.created_at desc, n.id desc
   limit least(greatest(coalesce(p_limit, 30), 1), 100);
$$;
revoke all on function public.get_notifications(timestamptz, integer) from public, anon;
grant execute on function public.get_notifications(timestamptz, integer) to authenticated;

-- Staff: stop featuring a target without needing the featured_content id.
create or replace function public.admin_unfeature_target(p_target_type text, p_target_id uuid)
returns integer language plpgsql security definer set search_path = public as $$
declare
  v_mod uuid := private.require_staff();
  n integer;
begin
  update public.featured_content set ends_at = now()
   where target_type = p_target_type and target_id = p_target_id
     and starts_at <= now() and (ends_at is null or ends_at > now());
  get diagnostics n = row_count;
  insert into public.moderation_actions (moderator_id, action, target_type, target_id, metadata)
  values (v_mod, 'unfeature', p_target_type, p_target_id, jsonb_build_object('ended', n));
  return n;
end $$;
revoke all on function public.admin_unfeature_target(text, uuid) from public, anon;
grant execute on function public.admin_unfeature_target(text, uuid) to authenticated;
