import type { ArenaDebate, BattleSide, DebateRoundType, DebateStatus } from '@/lib/api/types';

const TYPE_LABEL: Record<DebateRoundType, string> = { opening: 'Opening', rebuttal: 'Rebuttal', final: 'Closing' };

export function roundLabel(type: DebateRoundType, side: BattleSide | null) {
  return side ? `${TYPE_LABEL[type]} · Side ${side.toUpperCase()}` : TYPE_LABEL[type];
}

/** Mirrors private.debate_round_spec: odd rounds are side A, then opening, rebuttal, final. */
export function roundSpec(seq: number): { side: BattleSide; type: DebateRoundType } {
  return { side: seq % 2 === 1 ? 'a' : 'b', type: seq <= 2 ? 'opening' : seq <= 4 ? 'rebuttal' : 'final' };
}

export const totalRounds = (d: Pick<ArenaDebate, 'include_finals'>) => (d.include_finals ? 6 : 4);

export const STATUS_LABEL: Record<DebateStatus, string> = {
  invited: 'Invitation',
  active: 'Live',
  voting: 'Voting open',
  closed: 'Final verdict',
  declined: 'Declined',
  cancelled: 'Cancelled',
};

/** Votes open once both openings are in (server enforces the same rule). */
export const votingOpen = (d: Pick<ArenaDebate, 'status' | 'round_count'>) =>
  (d.status === 'active' && d.round_count >= 2) || d.status === 'voting';

export function debateWinner(d: Pick<ArenaDebate, 'status' | 'votes_a' | 'votes_b'>): BattleSide | 'tie' | null {
  if (d.status !== 'closed' || d.votes_a == null || d.votes_b == null) return null;
  if (d.votes_a === d.votes_b) return 'tie';
  return d.votes_a > d.votes_b ? 'a' : 'b';
}

export function votePercents(a: number | null, b: number | null) {
  if (a == null || b == null) return { a: 50, b: 50, total: 0 };
  const t = a + b;
  if (t === 0) return { a: 50, b: 50, total: 0 };
  const pa = Math.round((a * 100) / t);
  return { a: pa, b: 100 - pa, total: t };
}
