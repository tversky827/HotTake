import { fireEvent, render, screen } from '@testing-library/react-native';
import { agreementSplit, applyAgreement, mergeAgreementResult } from '@/features/arena/agreementMath';
import { debateWinner, roundLabel, roundSpec, totalRounds, votePercents, votingOpen } from '@/features/arena/debateFormat';
import { VerdictPanel } from '@/features/arena/VerdictPanel';
import { personalityApplicationSchema, debateSchema } from '@/features/auth/schemas';
import { toLinks } from '@/features/arena/personalityLinks';

const counts = (a: number, d: number, u: number, mine: 'agree' | 'disagree' | 'undecided' | null = null) => ({
  agree_count: a, disagree_count: d, undecided_count: u, my_agreement: mine,
});

describe('agreement math', () => {
  it('adds, moves and clears a vote without double counting', () => {
    const v1 = applyAgreement(counts(3, 2, 1), 'agree');
    expect(v1).toEqual(counts(4, 2, 1, 'agree'));
    const v2 = applyAgreement(v1, 'disagree');
    expect(v2).toEqual(counts(3, 3, 1, 'disagree'));
    expect(applyAgreement(v2, null)).toEqual(counts(3, 2, 1, null));
    expect(applyAgreement(v2, 'disagree')).toEqual(v2);
  });
  it('never goes negative when the cache is stale', () => {
    expect(applyAgreement(counts(0, 0, 0, 'agree'), null).agree_count).toBe(0);
  });
  it('trusts the server result', () => {
    expect(mergeAgreementResult(counts(1, 1, 1, 'agree'), { agree_count: 9, disagree_count: 1, undecided_count: 0, my_agreement: 'agree' }))
      .toEqual(counts(9, 1, 0, 'agree'));
  });
  it('percentages always add up to 100', () => {
    const s = agreementSplit(counts(1, 1, 1));
    expect(s.agree + s.disagree + s.undecided).toBe(100);
    expect(agreementSplit(counts(2, 1, 0))).toMatchObject({ agree: 67, disagree: 33, undecided: 0, total: 3 });
    expect(agreementSplit(counts(0, 0, 0)).total).toBe(0);
  });
});

describe('debate rules (mirror the server)', () => {
  it('alternates sides and labels rounds', () => {
    expect([1, 2, 3, 4, 5, 6].map((n) => roundSpec(n))).toEqual([
      { side: 'a', type: 'opening' }, { side: 'b', type: 'opening' },
      { side: 'a', type: 'rebuttal' }, { side: 'b', type: 'rebuttal' },
      { side: 'a', type: 'final' }, { side: 'b', type: 'final' },
    ]);
    expect(roundLabel('final', 'b')).toBe('Closing · Side B');
    expect(totalRounds({ include_finals: false })).toBe(4);
  });
  it('opens voting after both openings and picks a winner only when closed', () => {
    expect(votingOpen({ status: 'active', round_count: 1 })).toBe(false);
    expect(votingOpen({ status: 'active', round_count: 2 })).toBe(true);
    expect(votingOpen({ status: 'closed', round_count: 6 })).toBe(false);
    expect(debateWinner({ status: 'voting', votes_a: 5, votes_b: 1 })).toBeNull();
    expect(debateWinner({ status: 'closed', votes_a: 5, votes_b: 1 })).toBe('a');
    expect(debateWinner({ status: 'closed', votes_a: 2, votes_b: 2 })).toBe('tie');
    expect(votePercents(1, 2)).toEqual({ a: 33, b: 67, total: 3 });
    expect(votePercents(null, null).total).toBe(0);
    expect(debateWinner({ status: 'closed', votes_a: null, votes_b: null })).toBeNull();
  });
});

describe('<VerdictPanel />', () => {
  it('keeps the split hidden until you vote', async () => {
    await render(<VerdictPanel agree={70} disagree={20} undecided={10} mine={null} onVote={() => {}} />);
    expect(screen.queryByText('70% agree')).toBeNull();
    expect(screen.getByText('Agree')).toBeTruthy();
  });
  it('shows the split after voting and sends taps', async () => {
    const onVote = jest.fn();
    await render(<VerdictPanel agree={70} disagree={20} undecided={10} mine="agree" onVote={onVote} />);
    expect(screen.getByText('70% agree')).toBeTruthy();
    expect(screen.getByText('20% disagree')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Disagree'));
    expect(onVote).toHaveBeenCalledWith('disagree');
  });
  it('shows authors the split but no buttons', async () => {
    await render(<VerdictPanel agree={1} disagree={1} undecided={0} mine={null} isMine onVote={() => {}} />);
    expect(screen.queryByText('Agree')).toBeNull();
    expect(screen.getByText('50% agree')).toBeTruthy();
  });
});

describe('arena forms', () => {
  it('validates personality applications', () => {
    const ok = { publicRole: 'Radio host', affiliation: '', links: ['https://example.com/me', ''], categoryIds: [1], evidence: 'Email from my work address' };
    expect(personalityApplicationSchema.safeParse(ok).success).toBe(true);
    expect(personalityApplicationSchema.safeParse({ ...ok, links: ['http://insecure.com'] }).success).toBe(false);
    expect(personalityApplicationSchema.safeParse({ ...ok, categoryIds: [] }).success).toBe(false);
    expect(personalityApplicationSchema.safeParse({ ...ok, evidence: 'me' }).success).toBe(false);
    expect(toLinks([' https://a.co ', ''])).toEqual([{ url: 'https://a.co' }]);
  });
  it('validates debate invitations', () => {
    const ok = { topic: 'Is the 3-point era good?', position: 'Yes', opponentId: 'u2', categoryId: 1, subcategoryId: null, includeFinals: true, votingHours: 48 };
    expect(debateSchema.safeParse(ok).success).toBe(true);
    expect(debateSchema.safeParse({ ...ok, opponentId: '' }).success).toBe(false);
    expect(debateSchema.safeParse({ ...ok, votingHours: 5 }).success).toBe(false);
  });
});
