import { jwtVerify, SignJWT } from 'jose';

import type { Env } from '../env';

export const ISSUER = 'brain-brawlers';
export const AUDIENCE = 'brain-brawlers-app';
/** Access tokens are short-lived JWTs (15 minutes). */
export const ACCESS_TOKEN_TTL_S = 15 * 60;
/** Refresh tokens rotate on every use and expire after 60 days without use. */
export const REFRESH_TOKEN_TTL_MS = 60 * 24 * 60 * 60 * 1000;

const encoder = new TextEncoder();

function signingKey(env: Pick<Env, 'JWT_SECRET'>) {
  if (!env.JWT_SECRET || env.JWT_SECRET.length < 32) throw new Error('JWT_SECRET must be at least 32 characters.');
  return encoder.encode(env.JWT_SECRET);
}

export async function signAccessToken(env: Pick<Env, 'JWT_SECRET'>, userId: string, issuedAtS: number) {
  const token = await new SignJWT({ typ: 'access' })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(userId)
    .setIssuer(ISSUER)
    .setAudience(AUDIENCE)
    .setIssuedAt(issuedAtS)
    .setExpirationTime(issuedAtS + ACCESS_TOKEN_TTL_S)
    .sign(signingKey(env));
  return { token, expiresAt: (issuedAtS + ACCESS_TOKEN_TTL_S) * 1000 };
}

/** The user ID of a valid, unexpired access token, or null. */
export async function verifyAccessToken(env: Pick<Env, 'JWT_SECRET'>, token: string): Promise<string | null> {
  try {
    const { payload } = await jwtVerify(token, signingKey(env), { issuer: ISSUER, audience: AUDIENCE, algorithms: ['HS256'] });
    return payload.typ === 'access' && typeof payload.sub === 'string' ? payload.sub : null;
  } catch {
    return null;
  }
}

function base64url(bytes: Uint8Array) {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** An unguessable opaque token (32 random bytes, base64url). */
export function randomToken(bytes = 32) {
  return base64url(crypto.getRandomValues(new Uint8Array(bytes)));
}

export async function sha256Hex(value: string) {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(value)));
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('');
}
