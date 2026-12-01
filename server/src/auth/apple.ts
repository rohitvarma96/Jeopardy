import { importPKCS8, SignJWT } from 'jose';

/**
 * Sign in with Apple server calls: exchange the one-time authorization code for Apple's refresh
 * token at sign-in, and revoke that token when the account is deleted (Apple requires in-app
 * deletion to revoke). Both need a client secret: a short ES256 JWT signed with our .p8 key.
 */
export type AppleCredentials = { teamId: string; keyId: string; privateKey: string; clientId: string };

export function appleCredentials(env: {
  APPLE_TEAM_ID?: string; APPLE_KEY_ID?: string; APPLE_PRIVATE_KEY?: string; APPLE_CLIENT_ID?: string;
}): AppleCredentials | null {
  const { APPLE_TEAM_ID: teamId, APPLE_KEY_ID: keyId, APPLE_PRIVATE_KEY: privateKey, APPLE_CLIENT_ID: clientId } = env;
  return teamId && keyId && privateKey && clientId ? { teamId, keyId, privateKey, clientId } : null;
}

async function clientSecret(credentials: AppleCredentials) {
  const key = await importPKCS8(credentials.privateKey.replace(/\\n/g, '\n'), 'ES256');
  const now = Math.floor(Date.now() / 1000);
  return new SignJWT({})
    .setProtectedHeader({ alg: 'ES256', kid: credentials.keyId })
    .setIssuer(credentials.teamId)
    .setSubject(credentials.clientId)
    .setAudience('https://appleid.apple.com')
    .setIssuedAt(now)
    .setExpirationTime(now + 300)
    .sign(key);
}

async function post(path: string, form: Record<string, string>) {
  return fetch(`https://appleid.apple.com${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(form).toString(),
  });
}

/** Apple's refresh token for this authorization, or null if the exchange fails. */
export async function exchangeAppleCode(credentials: AppleCredentials, code: string): Promise<string | null> {
  const response = await post('/auth/token', {
    client_id: credentials.clientId, client_secret: await clientSecret(credentials), code, grant_type: 'authorization_code',
  });
  if (!response.ok) return null;
  const body = await response.json() as { refresh_token?: unknown };
  return typeof body.refresh_token === 'string' ? body.refresh_token : null;
}

/** Revokes Apple's refresh token for this user. Returns whether Apple accepted it. */
export async function revokeAppleToken(credentials: AppleCredentials, refreshToken: string): Promise<boolean> {
  const response = await post('/auth/revoke', {
    client_id: credentials.clientId, client_secret: await clientSecret(credentials),
    token: refreshToken, token_type_hint: 'refresh_token',
  });
  return response.ok;
}
