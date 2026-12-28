// Run: node --experimental-strip-types --test supabase/functions/delete-account/apple.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, verify } from 'node:crypto';
import { appleConfigFromEnv, makeClientSecret, revokeWithAuthorizationCode, type AppleConfig } from './apple.ts';

// Throwaway key generated per run — mirrors the format of an Apple .p8 file.
const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
const cfg: AppleConfig = {
  teamId: 'TEAM123456',
  keyId: 'KEY1234567',
  clientId: 'com.tversky.hottake',
  privateKey: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
};
const decode = (s: string) => JSON.parse(Buffer.from(s, 'base64url').toString());

test('client secret is a valid ES256 JWT with Apple claims', async () => {
  const jwt = await makeClientSecret(cfg, 1_800_000_000);
  const [h, c, s] = jwt.split('.');
  assert.deepEqual(decode(h), { alg: 'ES256', kid: 'KEY1234567', typ: 'JWT' });
  assert.deepEqual(decode(c), { iss: 'TEAM123456', iat: 1_800_000_000, exp: 1_800_000_300, aud: 'https://appleid.apple.com', sub: 'com.tversky.hottake' });
  const ok = verify('sha256', Buffer.from(`${h}.${c}`), { key: publicKey, dsaEncoding: 'ieee-p1363' }, Buffer.from(s, 'base64url'));
  assert.equal(ok, true);
});

test('config from env requires all four values and unescapes newlines', () => {
  assert.equal(appleConfigFromEnv(() => undefined), null);
  const env: Record<string, string> = { APPLE_TEAM_ID: 't', APPLE_KEY_ID: 'k', APPLE_CLIENT_ID: 'c', APPLE_PRIVATE_KEY: 'a\\nb' };
  assert.equal(appleConfigFromEnv((k) => env[k])?.privateKey, 'a\nb');
});

test('exchanges the code then revokes the refresh token', async () => {
  const calls: { url: string; body: URLSearchParams }[] = [];
  const fake = (async (url: string, init: RequestInit) => {
    const body = init.body as URLSearchParams;
    calls.push({ url, body });
    if (url.endsWith('/auth/token')) return new Response(JSON.stringify({ refresh_token: 'r-tok', access_token: 'a-tok' }));
    return new Response('', { status: 200 });
  }) as unknown as typeof fetch;
  const res = await revokeWithAuthorizationCode('auth-code', cfg, fake);
  assert.deepEqual(res, { revoked: true });
  assert.equal(calls[0].body.get('code'), 'auth-code');
  assert.equal(calls[0].body.get('grant_type'), 'authorization_code');
  assert.equal(calls[1].url, 'https://appleid.apple.com/auth/revoke');
  assert.equal(calls[1].body.get('token'), 'r-tok');
  assert.equal(calls[1].body.get('token_type_hint'), 'refresh_token');
});

test('reports failure instead of throwing', async () => {
  const fake = (async () => new Response('{"error":"invalid_grant"}', { status: 400 })) as unknown as typeof fetch;
  assert.deepEqual(await revokeWithAuthorizationCode('bad', cfg, fake), { revoked: false, reason: 'token_exchange_400' });
});
