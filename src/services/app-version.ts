import Constants from 'expo-constants';
import { Platform } from 'react-native';

import { MATCH_PROTOCOL_VERSION } from '../features/online-match/protocol';

/** Where to get the current app (the bundle ID and App Store ID are in app.config.js and docs/online). */
export const STORE_URLS = {
  ios: 'https://apps.apple.com/app/id6842131729',
  android: 'https://play.google.com/store/apps/details?id=com.ideaverse.brainbrawlers',
} as const;

export const storeUrl = () => (Platform.OS === 'android' ? STORE_URLS.android : STORE_URLS.ios);

/** This build's version (app.json `version`); null if it cannot be read (never treated as old). */
export const appVersion = (): string | null => Constants.expoConfig?.version ?? null;

/** Compares dotted version numbers ("1.2.10" > "1.2.9"): negative, zero or positive. */
export function compareVersions(a: string, b: string): number {
  const parts = (version: string) => version.split('.').map((part) => Number.parseInt(part, 10) || 0);
  const [x, y] = [parts(a), parts(b)];
  for (let at = 0; at < Math.max(x.length, y.length); at++) {
    const difference = (x[at] ?? 0) - (y[at] ?? 0);
    if (difference !== 0) return difference;
  }
  return 0;
}

/**
 * Whether this build is too old for the server (online plan, Phase 12): older than its
 * `minAppVersion`, or built for an older live-match protocol. Raise MIN_APP_VERSION (wrangler.jsonc)
 * or MATCH_PROTOCOL_VERSION before shipping anything an older app cannot handle, so it asks the
 * player to update instead of breaking. A build whose version cannot be read is never locked out
 * by version (only by protocol).
 */
export function updateRequired(config: { minAppVersion?: string; protocolVersion?: number }, version = appVersion()) {
  const tooOld = version !== null && typeof config.minAppVersion === 'string' && compareVersions(version, config.minAppVersion) < 0;
  const oldProtocol = typeof config.protocolVersion === 'number' && config.protocolVersion > MATCH_PROTOCOL_VERSION;
  return tooOld || oldProtocol;
}
