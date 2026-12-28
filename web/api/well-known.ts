// /.well-known/apple-app-site-association and /.well-known/assetlinks.json,
// generated from env vars so no IDs are hardcoded in the repo.
import { aasa, assetLinks } from '../lib/render.ts';
import { env } from '../lib/config.ts';

export const config = { runtime: 'edge' };

export default function handler(req: Request): Response {
  const file = new URL(req.url).searchParams.get('file');
  if (file === 'aasa') {
    if (!env('APPLE_TEAM_ID')) return new Response('APPLE_TEAM_ID not configured', { status: 503 });
    return json(aasa(env('APPLE_TEAM_ID'), env('IOS_BUNDLE_ID') || 'com.tversky.hottake'));
  }
  if (file === 'assetlinks') {
    const prints = env('ANDROID_SHA256_CERT_FINGERPRINTS').split(',').map((s) => s.trim()).filter(Boolean);
    if (!prints.length) return new Response('ANDROID_SHA256_CERT_FINGERPRINTS not configured', { status: 503 });
    return json(assetLinks(env('ANDROID_PACKAGE') || 'com.tversky.hottake', prints));
  }
  return new Response('Not found', { status: 404 });
}

const json = (body: unknown) =>
  new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=3600' } });
