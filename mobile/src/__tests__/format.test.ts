import { compactNumber, controversyLabel, distributionPercents, formatRating, timeAgo } from '@/lib/format';

describe('format', () => {
  const now = new Date('2026-12-16T12:00:00Z').getTime();
  it('timeAgo buckets', () => {
    expect(timeAgo('2026-12-16T11:59:50Z', now)).toBe('now');
    expect(timeAgo('2026-12-16T11:55:00Z', now)).toBe('5m');
    expect(timeAgo('2026-12-16T09:00:00Z', now)).toBe('3h');
    expect(timeAgo('2026-12-14T12:00:00Z', now)).toBe('2d');
  });
  it('compactNumber', () => {
    expect(compactNumber(950)).toBe('950');
    expect(compactNumber(1200)).toBe('1.2K');
    expect(compactNumber(3_400_000)).toBe('3.4M');
    expect(compactNumber(null)).toBe('0');
  });
  it('formatRating', () => {
    expect(formatRating(3.456)).toBe('3.46');
    expect(formatRating(null)).toBe('–');
  });
  it('distribution percents sum to 100 (brief example)', () => {
    expect(distributionPercents([100, 150, 200, 300, 250])).toEqual([10, 15, 20, 30, 25]);
    const p = distributionPercents([1, 1, 1, 0, 0]);
    expect(p.reduce((a, b) => a + b, 0)).toBe(100);
    expect(distributionPercents([0, 0, 0, 0, 0])).toEqual([0, 0, 0, 0, 0]);
  });
  it('controversy labels', () => {
    expect(controversyLabel(null)).toBeNull();
    expect(controversyLabel(0.9)).toBe('Very divisive');
    expect(controversyLabel(0.05)).toBe('Consensus');
  });
});
