import { createRemoteJWKSet, jwtVerify, type JWTPayload } from 'jose';

import { ApiError, badRequest } from '../http';
import { sha256Hex } from './tokens';

export type Provider = 'google' | 'apple';

/** A verified identity from a provider's ID token. */
export type VerifiedIdentity = { provider: Provider; subject: string; email: string | null };

const GOOGLE_ISSUERS = ['https://accounts.google.com', 'accounts.google.com'];
const APPLE_ISSUER = 'https://appleid.apple.com';

// Module-level so the key sets are fetched once per isolate and cached by jose.
const googleKeys = createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'));
const appleKeys = createRemoteJWKSet(new URL('https://appleid.apple.com/auth/keys'));

/** Comma-separated config list ("a, b") to an array; empty means the provider is not configured. */
export const configList = (value: string | undefined) => (value ?? '').split(',').map((item) => item.trim()).filter(Boolean);

const invalid = () => new ApiError(401, 'invalid-id-token', 'The sign-in could not be verified. Try again.');

async function verify(token: string, keys: typeof googleKeys, issuer: string | string[], audience: string[]) {
  try {
    const { payload } = await jwtVerify(token, keys, { issuer, audience, algorithms: ['RS256'] });
    return payload;
  } catch {
    throw invalid();
  }
}

function requireConfigured(audiences: string[], provider: Provider) {
  if (audiences.length === 0) {
    throw new ApiError(503, 'provider-not-configured', `${provider === 'google' ? 'Google' : 'Apple'} sign-in is not set up on this server yet.`);
  }
}

function idTokenOf(body: Record<string, unknown>) {
  const token = body.idToken;
  if (typeof token !== 'string' || token.length < 20 || token.length > 8192) throw badRequest('invalid-id-token', 'idToken is required.');
  return token;
}

const subjectOf = (payload: JWTPayload) => {
  if (typeof payload.sub !== 'string' || payload.sub.length === 0) throw invalid();
  return payload.sub;
};

/**
 * Google: the ID token from Google Sign-In, signed by Google, for one of our OAuth client IDs
 * (iOS, Android or Web: `GOOGLE_CLIENT_IDS`).
 */
export async function verifyGoogle(body: Record<string, unknown>, clientIds: string[]): Promise<VerifiedIdentity> {
  requireConfigured(clientIds, 'google');
  const payload = await verify(idTokenOf(body), googleKeys, GOOGLE_ISSUERS, clientIds);
  const email = typeof payload.email === 'string' && payload.email_verified === true ? payload.email : null;
  return { provider: 'google', subject: subjectOf(payload), email };
}

/**
 * Apple: the identity token from Sign in with Apple, for our bundle ID (or a services ID:
 * `APPLE_AUDIENCES`). The app passes SHA-256(rawNonce) to Apple and the raw nonce to us; the token
 * must carry that hash, so a captured token cannot be replayed with a different request.
 */
export async function verifyApple(body: Record<string, unknown>, audiences: string[]): Promise<VerifiedIdentity> {
  requireConfigured(audiences, 'apple');
  const rawNonce = body.rawNonce;
  if (typeof rawNonce !== 'string' || rawNonce.length < 16 || rawNonce.length > 256) throw badRequest('invalid-nonce', 'rawNonce is required.');
  const payload = await verify(idTokenOf(body), appleKeys, APPLE_ISSUER, audiences);
  if (payload.nonce !== await sha256Hex(rawNonce)) throw invalid();
  // Apple sends the email only on the first authorization (and it may be a private relay address).
  const email = typeof payload.email === 'string' ? payload.email : null;
  return { provider: 'apple', subject: subjectOf(payload), email };
}

/** Apple's name arrives only once, from the app, on the first authorization. */
export function appleDisplayName(body: Record<string, unknown>): string | null {
  const name = body.fullName;
  if (typeof name !== 'object' || name === null) return null;
  const { givenName, familyName } = name as Record<string, unknown>;
  const parts = [givenName, familyName].filter((part): part is string => typeof part === 'string' && part.trim().length > 0);
  return parts.length ? parts.join(' ').slice(0, 80) : null;
}
