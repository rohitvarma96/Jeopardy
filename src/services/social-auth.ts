import * as AppleAuthentication from 'expo-apple-authentication';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import * as Crypto from 'expo-crypto';
import { Platform } from 'react-native';

/**
 * Native Google and Apple sign-in, producing the credential the API verifies (online plan, Phase 5).
 *
 * - Apple: iOS only, with the native Apple button and a nonce (we send SHA-256(nonce) to Apple and the
 *   raw nonce to our server).
 * - Google: needs EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID (plus EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID on iOS).
 *
 * Both need a development or production build (in Expo Go, Google's native module is missing and
 * Apple signs tokens for Expo Go's own app ID), and both are offered only when the server says it can
 * verify them (GET /v1/config `signIn`).
 */
export type ProviderId = 'google' | 'apple';

export type ProviderCredential =
  | { provider: 'google'; idToken: string }
  | {
      provider: 'apple'; idToken: string; rawNonce: string; authorizationCode: string | null;
      fullName: { givenName: string | null; familyName: string | null } | null;
    };

/** The player closed the provider's sheet: not an error worth showing. */
export class SignInCancelled extends Error {
  constructor() {
    super('Sign-in was cancelled.');
    this.name = 'SignInCancelled';
  }
}

export const PROVIDER_NAMES: Record<ProviderId, string> = { google: 'Google', apple: 'Apple' };

const GOOGLE_WEB_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID;
const GOOGLE_IOS_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID;

const inExpoGo = () => Constants.executionEnvironment === ExecutionEnvironment.StoreClient;

/** Providers this device can offer right now, given which ones the server can verify. */
export async function availableProviders(server: Partial<Record<ProviderId, boolean>>): Promise<ProviderId[]> {
  if (Platform.OS === 'web' || inExpoGo()) return [];
  const providers: ProviderId[] = [];
  if (server.apple && Platform.OS === 'ios' && await AppleAuthentication.isAvailableAsync().catch(() => false)) providers.push('apple');
  const googleConfigured = Boolean(GOOGLE_WEB_CLIENT_ID) && (Platform.OS !== 'ios' || Boolean(GOOGLE_IOS_CLIENT_ID));
  if (server.google && googleConfigured) providers.push('google');
  return providers;
}

function base64url(bytes: Uint8Array) {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

type GoogleModule = typeof import('@react-native-google-signin/google-signin');

async function google(): Promise<ProviderCredential> {
  // Loaded on demand: importing the native module where it does not exist (Expo Go, web) throws.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { GoogleSignin, isSuccessResponse, isErrorWithCode, statusCodes } = require('@react-native-google-signin/google-signin') as GoogleModule;
  GoogleSignin.configure({ webClientId: GOOGLE_WEB_CLIENT_ID, iosClientId: GOOGLE_IOS_CLIENT_ID });
  try {
    if (Platform.OS === 'android') await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
    const response = await GoogleSignin.signIn();
    if (!isSuccessResponse(response)) throw new SignInCancelled();
    if (!response.data.idToken) throw new Error('Google did not return an ID token. Check the web client ID.');
    return { provider: 'google', idToken: response.data.idToken };
  } catch (error) {
    if (isErrorWithCode(error) && error.code === statusCodes.SIGN_IN_CANCELLED) throw new SignInCancelled();
    throw error;
  }
}

async function apple(): Promise<ProviderCredential> {
  const rawNonce = base64url(await Crypto.getRandomBytesAsync(32));
  const nonce = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, rawNonce);
  try {
    const credential = await AppleAuthentication.signInAsync({
      requestedScopes: [AppleAuthentication.AppleAuthenticationScope.FULL_NAME, AppleAuthentication.AppleAuthenticationScope.EMAIL],
      nonce,
    });
    if (!credential.identityToken) throw new Error('Apple did not return an identity token.');
    return {
      provider: 'apple', idToken: credential.identityToken, rawNonce, authorizationCode: credential.authorizationCode,
      fullName: credential.fullName ? { givenName: credential.fullName.givenName, familyName: credential.fullName.familyName } : null,
    };
  } catch (error) {
    if ((error as { code?: string }).code === 'ERR_REQUEST_CANCELED') throw new SignInCancelled();
    throw error;
  }
}

/** Runs the provider's native sign-in sheet. Throws `SignInCancelled` if the player backs out. */
export function providerCredential(provider: ProviderId): Promise<ProviderCredential> {
  return provider === 'google' ? google() : apple();
}

/** Forgets the provider's own device session (best effort), e.g. after account deletion. */
export async function forgetProviderSessions() {
  if (Platform.OS === 'web' || inExpoGo() || !GOOGLE_WEB_CLIENT_ID) return;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { GoogleSignin } = require('@react-native-google-signin/google-signin') as GoogleModule;
    await GoogleSignin.signOut();
  } catch {
    // Not signed in with Google on this device.
  }
}
