import * as Crypto from 'expo-crypto';

import { ApiRequestError, registerSession, requestJson } from './api';
import { secureStorage } from './secure-storage';

/** Generated once per install; the server keeps only its hash as this device's guest identity. */
export const INSTALL_SECRET_KEY = 'brainbrawl.install-secret';
/** The current 60-day rotating refresh token. */
export const REFRESH_TOKEN_KEY = 'brainbrawl.refresh-token';

export type AccountUser = { id: string; username: string; avatarId: string; isGuest: boolean; createdAt: number };
type Session = {
  user: AccountUser;
  accessToken: string;
  accessTokenExpiresAt: number;
  refreshToken: string;
  refreshTokenExpiresAt: number;
};

const INSTALL_SECRET = /^[A-Za-z0-9_-]{43,128}$/;
/** Renew this long before the 15-minute access token runs out. */
const EARLY_REFRESH_MS = 60_000;

let access: { token: string; expiresAt: number } | null = null;
let refreshing: Promise<AccountUser> | null = null;

function base64url(bytes: Uint8Array) {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** This install's secret, created and stored on first use. */
export async function installSecret(): Promise<string> {
  const saved = await secureStorage.get(INSTALL_SECRET_KEY);
  if (saved && INSTALL_SECRET.test(saved)) return saved;
  const secret = base64url(await Crypto.getRandomBytesAsync(32));
  await secureStorage.set(INSTALL_SECRET_KEY, secret);
  return secret;
}

async function adopt(session: Session): Promise<AccountUser> {
  await secureStorage.set(REFRESH_TOKEN_KEY, session.refreshToken);
  access = { token: session.accessToken, expiresAt: session.accessTokenExpiresAt };
  return session.user;
}

async function forget() {
  access = null;
  await secureStorage.remove(REFRESH_TOKEN_KEY);
}

/** Signs in as this install's guest, creating it on the first call. */
export async function signInAsGuest(): Promise<AccountUser> {
  return adopt(await requestJson<Session>('/v1/auth/guest', { body: { installSecret: await installSecret() } }));
}

/**
 * Rotates the refresh token. Single-flight: concurrent callers share one request, because the
 * server treats a second use of a rotated token as theft and ends the session.
 */
export function refreshSession(): Promise<AccountUser> {
  refreshing ??= (async () => {
    const token = await secureStorage.get(REFRESH_TOKEN_KEY);
    if (!token) throw new ApiRequestError(401, 'no-session', 'No saved session.');
    try {
      return await adopt(await requestJson<Session>('/v1/auth/refresh', { body: { refreshToken: token } }));
    } catch (error) {
      if (error instanceof ApiRequestError && error.status === 401) await forget();
      throw error;
    }
  })().finally(() => { refreshing = null; });
  return refreshing;
}

/**
 * Restores this device's account: the saved session if it is still valid, otherwise the guest tied
 * to the install secret (the same guest every time). Network failures are thrown to the caller.
 */
export async function connect(): Promise<AccountUser> {
  if (await secureStorage.get(REFRESH_TOKEN_KEY)) {
    try {
      return await refreshSession();
    } catch (error) {
      if (!(error instanceof ApiRequestError && error.status === 401)) throw error;
    }
  }
  return signInAsGuest();
}

/** A valid access token, renewing the session first when it is about to expire. */
export async function accessToken(): Promise<string> {
  if (!access || access.expiresAt - EARLY_REFRESH_MS <= Date.now()) await refreshSession();
  if (!access) throw new ApiRequestError(401, 'no-session', 'No saved session.');
  return access.token;
}

/** Ends the session on the server (best effort) and on this device. The install secret stays. */
export async function signOut() {
  const token = await secureStorage.get(REFRESH_TOKEN_KEY);
  await forget();
  if (token) await requestJson('/v1/auth/logout', { body: { refreshToken: token } }).catch(() => undefined);
}

registerSession({ accessToken, refresh: refreshSession });
