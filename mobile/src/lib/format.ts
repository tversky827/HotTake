/** Compact relative time: "now", "5m", "3h", "2d", "Mar 4". */
export function timeAgo(iso: string, now: number = Date.now()): string {
  const t = new Date(iso).getTime();
  const s = Math.max(0, Math.floor((now - t) / 1000));
  if (s < 45) return 'now';
  const m = Math.floor(s / 60);
  if (m < 60) return `${Math.max(1, m)}m`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h`;
  const d = Math.floor(h / 24);
  if (d < 7) return `${d}d`;
  const date = new Date(t);
  const sameYear = date.getFullYear() === new Date(now).getFullYear();
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...(sameYear ? {} : { year: 'numeric' }) });
}

/** 950 → "950", 1200 → "1.2K", 3400000 → "3.4M" */
export function compactNumber(n: number | null | undefined): string {
  const v = n ?? 0;
  if (v < 1000) return String(v);
  if (v < 1_000_000) return `${trim(v / 1000)}K`;
  return `${trim(v / 1_000_000)}M`;
}

function trim(x: number) {
  return (x >= 100 ? Math.round(x) : Math.round(x * 10) / 10).toString();
}

export function formatRating(avg: number | string | null | undefined): string {
  if (avg == null) return '–';
  return Number(avg).toFixed(2);
}

/** Percentages for a 1..5 distribution, rounded so they sum to 100. */
export function distributionPercents(counts: [number, number, number, number, number]): number[] {
  const total = counts.reduce((a, b) => a + b, 0);
  if (total === 0) return [0, 0, 0, 0, 0];
  const raw = counts.map((c) => (c / total) * 100);
  const floored = raw.map(Math.floor);
  let remainder = 100 - floored.reduce((a, b) => a + b, 0);
  const order = raw.map((r, i) => [r - Math.floor(r), i] as const).sort((a, b) => b[0] - a[0]);
  for (const [, i] of order) {
    if (remainder <= 0) break;
    floored[i] += 1;
    remainder -= 1;
  }
  return floored;
}

/** Human label for the controversy score (0..1). */
export function controversyLabel(c: number | null | undefined): string | null {
  if (c == null) return null;
  if (c >= 0.6) return 'Very divisive';
  if (c >= 0.4) return 'Divisive';
  if (c >= 0.2) return 'Mixed';
  return 'Consensus';
}

/** Time remaining until `iso`: "2d left", "5h left", "12m left", "Ending now", or "Ended". */
export function timeLeft(iso: string | null | undefined, now: number = Date.now()): string {
  if (!iso) return '';
  const s = Math.floor((new Date(iso).getTime() - now) / 1000);
  if (s <= 0) return 'Ended';
  if (s < 60) return 'Ending now';
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m left`;
  const h = Math.floor(m / 60);
  if (h < 48) return `${h}h left`;
  return `${Math.floor(h / 24)}d left`;
}
