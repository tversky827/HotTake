import type { BattleCard, BattleSide } from '@/lib/api/types';
import { timeLeft } from '@/lib/format';

/** Whole-number percentages for each side that always sum to 100 (or both 0). */
export function splitPercents(a: number | null, b: number | null): [number, number] {
  const va = a ?? 0;
  const vb = b ?? 0;
  const total = va + vb;
  if (total === 0) return [0, 0];
  const pa = Math.round((va / total) * 100);
  return [pa, 100 - pa];
}

export function statusLine(b: BattleCard, now = Date.now()): string {
  switch (b.status) {
    case 'open':
      return b.invited_username ? `Waiting for @${b.invited_username}` : 'Waiting for an opponent';
    case 'voting':
      return `Voting · ${timeLeft(b.voting_ends_at, now)}`;
    case 'closed':
      return b.winner_side ? 'Final' : 'Final · Tie';
    default:
      return 'Cancelled';
  }
}

/** Can the signed-in viewer vote on this battle right now? */
export const canVote = (b: BattleCard) => b.status === 'voting' && !b.my_side;

/**
 * Optimistic state after the viewer picks a side. The split stays hidden
 * until the server responds (we don't know other people's votes yet).
 */
export function applyVote(b: BattleCard, side: BattleSide): BattleCard {
  return { ...b, my_vote: side, total_votes: b.my_vote ? b.total_votes : b.total_votes + 1 };
}

export const sideName = (b: BattleCard, side: BattleSide) =>
  side === 'a' ? b.a_display_name ?? b.a_username : b.b_display_name ?? b.b_username;
