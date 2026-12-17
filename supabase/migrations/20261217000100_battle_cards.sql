-- =============================================================================
-- HOT TAKE — 1200 Battle cards (Phase 3)
-- One shape for every battle read (list, detail, profile), with:
--   * effective status (a battle past its voting window reads as closed even
--     before the close job runs, and the winner is computed on the fly)
--   * vote split hidden until the viewer has voted, is a participant, or the
--     battle is closed (prevents bandwagon voting); total votes always shown
--   * can_join computed on the server
-- Plus notifications for battle invites and when an opponent joins.
-- =============================================================================

drop function if exists public.get_battles(text, timestamptz, integer);
drop function if exists public.get_user_battles(uuid, timestamptz, integer);

create type public.battle_card as (
  id uuid, topic text, status public.battle_status, category_id smallint, category_name text,
  created_at timestamptz, voting_ends_at timestamptz, voting_hours smallint,
  total_votes integer, votes_a integer, votes_b integer, votes_visible boolean,
  comment_count integer, winner_side public.battle_side,
  is_sponsored boolean, sponsor_name text,
  a_user_id uuid, a_username text, a_display_name text, a_avatar_path text, a_is_verified boolean, a_body text,
  b_user_id uuid, b_username text, b_display_name text, b_avatar_path text, b_is_verified boolean, b_body text,
  invited_username text, my_vote public.battle_side, my_side public.battle_side, can_join boolean
);

create or replace view private.battle_cards as
with base as (
  select b.*,
         case when b.status = 'voting' and b.voting_ends_at <= now() then 'closed'::public.battle_status
              else b.status end as eff_status
    from public.battles b
   where b.deleted_at is null and b.moderation_status = 'published' and b.status <> 'cancelled'
)
select
  b.id, b.topic, b.eff_status as status, b.category_id, c.name as category_name,
  b.created_at, b.voting_ends_at, b.voting_hours,
  (b.votes_a + b.votes_b) as total_votes,
  case when vis.visible then b.votes_a end as votes_a,
  case when vis.visible then b.votes_b end as votes_b,
  vis.visible as votes_visible,
  b.comment_count,
  case when b.eff_status = 'closed' then
         coalesce(b.winner_side, case when b.votes_a > b.votes_b then 'a'::public.battle_side
                                      when b.votes_b > b.votes_a then 'b'::public.battle_side end)
  end as winner_side,
  b.is_sponsored, b.sponsor_name,
  pa.user_id as a_user_id, ua.username::text as a_username, ua.display_name as a_display_name,
  ua.avatar_path as a_avatar_path, coalesce(ua.is_verified, false) as a_is_verified, pa.body as a_body,
  pb.user_id as b_user_id, ub.username::text as b_username, ub.display_name as b_display_name,
  ub.avatar_path as b_avatar_path, coalesce(ub.is_verified, false) as b_is_verified, pb.body as b_body,
  ui.username::text as invited_username,
  v.side as my_vote,
  case when pa.user_id = auth.uid() then 'a'::public.battle_side
       when pb.user_id = auth.uid() then 'b'::public.battle_side end as my_side,
  coalesce(auth.uid() is not null and b.eff_status = 'open' and pb.user_id is null
     and pa.user_id is distinct from auth.uid()
     and (b.invited_user_id is null or b.invited_user_id = auth.uid()), false) as can_join
from base b
left join public.categories c on c.id = b.category_id
left join public.battle_participants pa on pa.battle_id = b.id and pa.side = 'a'
left join public.profiles ua on ua.id = pa.user_id
left join public.battle_participants pb on pb.battle_id = b.id and pb.side = 'b'
left join public.profiles ub on ub.id = pb.user_id
left join public.profiles ui on ui.id = b.invited_user_id
left join public.battle_votes v on v.battle_id = b.id and v.user_id = auth.uid()
cross join lateral (
  select coalesce(b.eff_status = 'closed' or v.side is not null
                  or pa.user_id = auth.uid() or pb.user_id = auth.uid(), false) as visible
) vis
where coalesce(ua.status::text, 'active') not in ('banned', 'deleted')
  and coalesce(ub.status::text, 'active') not in ('banned', 'deleted')
  and not private.is_blocked_between(auth.uid(), pa.user_id)
  and not private.is_blocked_between(auth.uid(), pb.user_id);

revoke all on private.battle_cards from public, anon, authenticated;

create or replace function public.get_battles(
  p_status text default 'active', p_before timestamptz default null, p_limit integer default 20
) returns setof public.battle_card
language sql stable security definer set search_path = public as $$
  select v.* from private.battle_cards v
   where (p_status = 'all'
          or (p_status = 'active' and v.status in ('open', 'voting'))
          or (p_status = 'open' and v.status = 'open')
          or (p_status = 'voting' and v.status = 'voting')
          or (p_status = 'closed' and v.status = 'closed')
          or (p_status = 'mine' and v.my_side is not null))
     and (p_before is null or v.created_at < p_before)
   order by v.created_at desc
   limit least(greatest(coalesce(p_limit, 20), 1), 50);
$$;

create or replace function public.get_battle(p_battle_id uuid)
returns public.battle_card
language sql stable security definer set search_path = public as $$
  select v.* from private.battle_cards v where v.id = p_battle_id;
$$;

create or replace function public.get_user_battles(p_user_id uuid, p_before timestamptz default null, p_limit integer default 20)
returns setof public.battle_card
language sql stable security definer set search_path = public as $$
  select v.* from private.battle_cards v
   where (v.a_user_id = p_user_id or v.b_user_id = p_user_id)
     and (p_before is null or v.created_at < p_before)
   order by v.created_at desc
   limit least(greatest(coalesce(p_limit, 20), 1), 50);
$$;

-- ---- notifications -------------------------------------------------------
create or replace function private.notify_on_battle_participant()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_creator uuid;
begin
  if new.side = 'b' then
    select user_id into v_creator from public.battle_participants where battle_id = new.battle_id and side = 'a';
    perform private.notify(v_creator, 'battle_engagement', new.user_id, null, null, new.battle_id,
                           jsonb_build_object('event', 'opponent_joined'));
  end if;
  return null;
end $$;

create trigger battle_participants_notify after insert on public.battle_participants
  for each row execute function private.notify_on_battle_participant();

create or replace function private.notify_on_battle_invite()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.invited_user_id is not null then
    perform private.notify(new.invited_user_id, 'battle_engagement', new.creator_id, null, null, new.id,
                           jsonb_build_object('event', 'invited', 'topic', left(new.topic, 140)));
  end if;
  return null;
end $$;

create trigger battles_notify_invite after insert on public.battles
  for each row execute function private.notify_on_battle_invite();

revoke execute on function private.notify_on_battle_participant(), private.notify_on_battle_invite() from public, anon, authenticated;

grant execute on function
  public.get_battles(text, timestamptz, integer),
  public.get_battle(uuid),
  public.get_user_battles(uuid, timestamptz, integer)
to anon, authenticated;
grant execute on function
  public.get_battles(text, timestamptz, integer),
  public.get_battle(uuid),
  public.get_user_battles(uuid, timestamptz, integer)
to service_role;
