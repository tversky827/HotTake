/** Normalizes user input into an https URL, or returns null if it isn't one. */
export function normalizeLink(input: string): string | null {
  const s = input.trim();
  if (!s) return null;
  const withScheme = /^https?:\/\//i.test(s) ? s.replace(/^http:\/\//i, 'https://') : `https://${s}`;
  if (withScheme.length > 2000 || /\s/.test(withScheme)) return null;
  try {
    const u = new URL(withScheme);
    if (!u.hostname.includes('.')) return null;
    return withScheme;
  } catch {
    return null;
  }
}
