import { render, screen } from '@testing-library/react-native';
import { applyVote, canVote, splitPercents, statusLine } from '@/features/battles/battleMath';
import { normalizeLink } from '@/lib/url';
import { timeLeft } from '@/lib/format';
import { ShareCard } from '@/features/posts/ShareCard';
import type { BattleCard, PostCard } from '@/lib/api/types';

const battle = (over: Partial<BattleCard> = {}): BattleCard => ({
  id: 'b1', topic: 'Cats or dogs?', status: 'voting', category_id: null, category_name: null,
  created_at: new Date().toISOString(), voting_ends_at: new Date(Date.now() + 5 * 3600_000 + 60_000).toISOString(), voting_hours: 24,
  total_votes: 3, votes_a: null, votes_b: null, votes_visible: false, comment_count: 0, winner_side: null,
  is_sponsored: false, sponsor_name: null,
  a_user_id: 'u1', a_username: 'alice', a_display_name: null, a_avatar_path: null, a_is_verified: false, a_body: 'Cats',
  b_user_id: 'u2', b_username: 'bob', b_display_name: null, b_avatar_path: null, b_is_verified: false, b_body: 'Dogs',
  invited_username: null, my_vote: null, my_side: null, can_join: false, ...over,
});

describe('battleMath', () => {
  it('splits percentages that sum to 100', () => {
    expect(splitPercents(1, 2)).toEqual([33, 67]);
    expect(splitPercents(0, 0)).toEqual([0, 0]);
    expect(splitPercents(null, null)).toEqual([0, 0]);
  });
  it('describes status', () => {
    expect(statusLine(battle())).toBe('Voting · 5h left');
    expect(statusLine(battle({ status: 'open', invited_username: 'carol' }))).toBe('Waiting for @carol');
    expect(statusLine(battle({ status: 'closed', winner_side: null }))).toBe('Final · Tie');
  });
  it('participants cannot vote; others can while voting', () => {
    expect(canVote(battle())).toBe(true);
    expect(canVote(battle({ my_side: 'a' }))).toBe(false);
    expect(canVote(battle({ status: 'closed' }))).toBe(false);
  });
  it('optimistic vote counts once and keeps the split hidden', () => {
    const b1 = applyVote(battle(), 'a');
    expect(b1.total_votes).toBe(4);
    expect(b1.votes_visible).toBe(false);
    expect(applyVote(b1, 'b').total_votes).toBe(4);
  });
});

describe('normalizeLink', () => {
  it('accepts and upgrades web addresses', () => {
    expect(normalizeLink('example.com/a')).toBe('https://example.com/a');
    expect(normalizeLink('http://example.com')).toBe('https://example.com');
    expect(normalizeLink('https://example.com')).toBe('https://example.com');
  });
  it('rejects junk', () => {
    expect(normalizeLink('not a link')).toBeNull();
    expect(normalizeLink('localhost')).toBeNull();
    expect(normalizeLink('')).toBeNull();
  });
});

describe('timeLeft', () => {
  const now = Date.parse('2026-01-01T00:00:00Z');
  it('formats remaining time', () => {
    expect(timeLeft('2026-01-01T00:30:00Z', now)).toBe('30m left');
    expect(timeLeft('2026-01-03T12:00:00Z', now)).toBe('2d left');
    expect(timeLeft('2025-12-31T00:00:00Z', now)).toBe('Ended');
  });
});

const post = (over: Partial<PostCard> = {}): PostCard => ({
  id: 'p1', kind: 'take', parent_post_id: null, parent_body: null, category_id: 1, category_slug: 'food', category_name: 'Food',
  body: 'Breakfast for dinner is better.', is_anonymous: false, image_path: null, link_url: null, is_sponsored: false,
  moderation_status: 'published', created_at: new Date().toISOString(), author_id: 'u1', author_username: 'alice',
  author_display_name: 'Alice', author_avatar_path: null, author_is_verified: false, is_mine: false, rating_count: 12,
  avg_rating: 4.12, r1: 0, r2: 1, r3: 2, r4: 4, r5: 5, comment_count: 0, challenge_count: 0, share_count: 0,
  controversy: null, my_rating: null, cursor_score: 0,
  author_is_personality: false, author_public_role: null, subcategory_id: null, subcategory_name: null,
  agree_count: 0, disagree_count: 0, undecided_count: 0, my_agreement: null,
  debate_id: null, debate_topic: null, debate_round_type: null, debate_side: null, ...over,
});

describe('ShareCard', () => {
  it('shows author and score for public takes', async () => {
    await render(<ShareCard post={post()} host="hottakeunfiltered.com" />);
    expect(screen.getByText('— @alice')).toBeTruthy();
    expect(screen.getByText('4.12')).toBeTruthy();
  });
  it('never shows the author of an anonymous take, even to the author', async () => {
    await render(<ShareCard post={post({ is_anonymous: true, is_mine: true, author_username: 'leaked' })} host="hottakeunfiltered.com" />);
    expect(screen.getByText('— Anonymous')).toBeTruthy();
    expect(screen.queryByText(/leaked/)).toBeNull();
  });
  it('asks for ratings instead of showing a thin score', async () => {
    await render(<ShareCard post={post({ rating_count: 2 })} host="hottakeunfiltered.com" />);
    expect(screen.getByText('How would you rate this?')).toBeTruthy();
  });
});
