/** Only allow same-site relative paths as post-action redirect targets. */
export function safeBack(input: unknown, fallback = '/'): string {
  if (typeof input !== 'string') return fallback;
  if (!input.startsWith('/') || input.startsWith('//') || input.startsWith('/\\')) return fallback;
  return input.split('#')[0];
}

/** Append ?ok= / ?error= to a path, replacing any previous flash params. */
export function withFlash(path: string, kind: 'ok' | 'error', message: string): string {
  const [base, query = ''] = path.split('?');
  const params = new URLSearchParams(query);
  params.delete('ok');
  params.delete('error');
  params.set(kind, message.slice(0, 300));
  return `${base}?${params.toString()}`;
}

/** "1d" | "7d" | "30d" → ISO timestamp in the future. */
export function untilFromDuration(d: unknown, now = Date.now()): string | null {
  const m = typeof d === 'string' ? /^(\d{1,3})d$/.exec(d) : null;
  if (!m) return null;
  const days = Number(m[1]);
  if (days < 1 || days > 365) return null;
  return new Date(now + days * 86_400_000).toISOString();
}
