// Sign in with Apple token revocation (App Store guideline 5.1.1(v)).
//
// When a user who signed in with Apple deletes their account, the app must
// revoke the user's Apple tokens. The app gets a fresh authorization code from
// Apple (re-authentication), the server exchanges it for a refresh token at
// /auth/token and revokes that token at /auth/revoke. Both calls use a
// short-lived ES256 "client secret" JWT signed with the Sign in with Apple key
// (.p8) from the Apple Developer account.
//
// Pure WebCrypto + fetch: runs on Deno (Edge Functions) and Node 22 (tests).

export type AppleConfig = {
  teamId: string; // APPLE_TEAM_ID
  keyId: string; // APPLE_KEY_ID
  clientId: string; // APPLE_CLIENT_ID — the iOS bundle id for native sign-in
  privateKey: string; // APPLE_PRIVATE_KEY — contents of the .p8 file (PEM)
};

const APPLE = 'https://appleid.apple.com';

export function appleConfigFromEnv(get: (k: string) => string | undefined): AppleConfig | null {
  const teamId = get('APPLE_TEAM_ID');
  const keyId = get('APPLE_KEY_ID');
  const clientId = get('APPLE_CLIENT_ID');
  const privateKey = get('APPLE_PRIVATE_KEY');
  if (!teamId || !keyId || !clientId || !privateKey) return null;
  // Secrets set via the CLI often carry literal "\n" sequences.
  return { teamId, keyId, clientId, privateKey: privateKey.replace(/\\n/g, '\n') };
}

const b64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const b64urlJson = (v: unknown) => b64url(new TextEncoder().encode(JSON.stringify(v)));

function pemToPkcs8(pem: string): ArrayBuffer {
  const body = pem.replace(/-----(BEGIN|END) PRIVATE KEY-----/g, '').replace(/\s+/g, '');
  const bin = atob(body);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out.buffer;
}

/** ES256 client-secret JWT, valid for 5 minutes (Apple allows up to 6 months). */
export async function makeClientSecret(cfg: AppleConfig, nowSeconds = Math.floor(Date.now() / 1000)): Promise<string> {
  const key = await crypto.subtle.importKey('pkcs8', pemToPkcs8(cfg.privateKey), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const header = { alg: 'ES256', kid: cfg.keyId, typ: 'JWT' };
  const claims = { iss: cfg.teamId, iat: nowSeconds, exp: nowSeconds + 300, aud: APPLE, sub: cfg.clientId };
  const input = `${b64urlJson(header)}.${b64urlJson(claims)}`;
  // WebCrypto returns the raw r||s signature JWS expects (not DER).
  const sig = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(input)));
  return `${input}.${b64url(sig)}`;
}

export type RevokeResult = { revoked: true } | { revoked: false; reason: string };

/** Exchanges the authorization code and revokes the resulting token. Never throws. */
export async function revokeWithAuthorizationCode(
  code: string,
  cfg: AppleConfig,
  fetchImpl: typeof fetch = fetch,
): Promise<RevokeResult> {
  try {
    const clientSecret = await makeClientSecret(cfg);
    const tokenRes = await fetchImpl(`${APPLE}/auth/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: cfg.clientId, client_secret: clientSecret, code, grant_type: 'authorization_code' }),
    });
    if (!tokenRes.ok) return { revoked: false, reason: `token_exchange_${tokenRes.status}` };
    const tokens = (await tokenRes.json()) as { refresh_token?: string; access_token?: string };
    const token = tokens.refresh_token ?? tokens.access_token;
    if (!token) return { revoked: false, reason: 'no_token' };
    const revokeRes = await fetchImpl(`${APPLE}/auth/revoke`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: cfg.clientId,
        client_secret: clientSecret,
        token,
        token_type_hint: tokens.refresh_token ? 'refresh_token' : 'access_token',
      }),
    });
    return revokeRes.ok ? { revoked: true } : { revoked: false, reason: `revoke_${revokeRes.status}` };
  } catch (e) {
    return { revoked: false, reason: e instanceof Error ? e.message : 'error' };
  }
}
