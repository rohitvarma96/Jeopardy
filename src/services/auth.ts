import * as Crypto from 'expo-crypto';

import { ApiRequestError, apiRequest, registerSession, requestJson } from './api';
import { secureStorage } from './secure-storage';
import type { ProviderCredential } from './social-auth';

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

export type ServerConfig = {
  /** 'staging', 'production' or 'development' (a local Worker). */
  environment?: string;
  minAppVersion: string;
  protocolVersion: number;
  /** Sign-in providers the server can verify. */
  signIn?: { google?: boolean; apple?: boolean };
};

/** Public server settings (no account needed). */
export function fetchServerConfig(): Promise<ServerConfig> {
  return requestJson('/v1/config', { timeoutMs: 8_000 });
}

/** True when this device holds a session (it may still need refreshing). */
export async function hasSavedSession() {
  return (await secureStorage.get(REFRESH_TOKEN_KEY)) !== null;
}

/** The signed-in account and the providers linked to it. */
export async function fetchAccount(): Promise<{ user: AccountUser; providers: string[] }> {
  return apiRequest('/v1/me');
}

export type SignInOutcome = 'created' | 'signed-in' | 'linked' | 'already-linked' | 'switched';
export type ProviderSignIn =
  | { kind: 'signed-in'; user: AccountUser; outcome: SignInOutcome }
  /** The identity belongs to another account; ask before switching (`mode: 'switch'`). */
  | { kind: 'conflict'; existingUsername: string | null };

/**
 * Signs in with a Google/Apple credential. With a session on this device the identity is linked
 * to it (a guest keeps its progress); an identity owned by another account comes back as a
 * conflict, and `mode: 'switch'` then moves this device to that account. The replaced session is
 * ended on the server.
 */
export async function signInWithProvider(credential: ProviderCredential, mode: 'signin' | 'switch' = 'signin'): Promise<ProviderSignIn> {
  const previous = await secureStorage.get(REFRESH_TOKEN_KEY);
  const token = previous ? await accessToken().catch(() => undefined) : undefined;
  const { provider, ...payload } = credential;
  let session: Session & { outcome: SignInOutcome };
  try {
    session = await requestJson(`/v1/auth/${provider}`, { body: { ...payload, mode }, token });
  } catch (error) {
    if (error instanceof ApiRequestError && error.status === 409 && error.code === 'identity-in-use') {
      const name = error.details.existingUsername;
      return { kind: 'conflict', existingUsername: typeof name === 'string' ? name : null };
    }
    throw error;
  }
  const replaced = await secureStorage.get(REFRESH_TOKEN_KEY);
  const user = await adopt(session);
  if (replaced) await requestJson('/v1/auth/logout', { body: { refreshToken: replaced } }).catch(() => undefined);
  return { kind: 'signed-in', user, outcome: session.outcome };
}

/**
 * Deletes the online account (Apple requires in-app deletion), then forgets this device's session
 * and install secret, so the next connection starts a brand-new guest.
 */
export async function deleteAccount() {
  await apiRequest('/v1/me', { method: 'DELETE' });
  await forget();
  await secureStorage.remove(INSTALL_SECRET_KEY);
}

registerSession({ accessToken, refresh: refreshSession });
