import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';

import { applyLaunchUpdate, RELOAD_WINDOW_MS, runningCodeLabel } from '../src/services/app-updates';
import { testToolsEnabled } from '../src/services/test-tools';

jest.mock('expo-updates', () => ({
  __esModule: true,
  isEnabled: true,
  updateId: null,
  createdAt: null,
  isEmbeddedLaunch: true,
  checkForUpdateAsync: jest.fn(),
  fetchUpdateAsync: jest.fn(),
  reloadAsync: jest.fn(),
}));

const mockUpdates = jest.requireMock<{
  isEnabled: boolean;
  checkForUpdateAsync: jest.Mock<() => Promise<{ isAvailable: boolean }>>;
  fetchUpdateAsync: jest.Mock<() => Promise<{ isNew: boolean }>>;
  reloadAsync: jest.Mock<(options?: unknown) => Promise<void>>;
}>('expo-updates');
/** Jest runs from the project root. */
const { readFileSync } = jest.requireActual<{ readFileSync: (path: string, encoding: 'utf8') => string }>('node:fs');
/** A store or TestFlight build. */
const storeBuild = { development: false };

describe('launch update', () => {
  beforeEach(() => {
    mockUpdates.isEnabled = true;
    mockUpdates.checkForUpdateAsync.mockResolvedValue({ isAvailable: true });
    mockUpdates.fetchUpdateAsync.mockResolvedValue({ isNew: true });
    mockUpdates.reloadAsync.mockResolvedValue();
  });
  afterEach(() => { jest.clearAllMocks(); });

  test('development builds and Expo Go never check', async () => {
    expect(await applyLaunchUpdate({ development: true })).toBe('skipped');
    mockUpdates.isEnabled = false;
    expect(await applyLaunchUpdate(storeBuild)).toBe('skipped');
    expect(mockUpdates.checkForUpdateAsync).not.toHaveBeenCalled();
  });

  test('a new update right after launch restarts the app into it', async () => {
    expect(await applyLaunchUpdate(storeBuild)).toBe('reloading');
    expect(mockUpdates.reloadAsync).toHaveBeenCalledTimes(1);
  });

  test('nothing new, or arriving late, never restarts a running game', async () => {
    mockUpdates.checkForUpdateAsync.mockResolvedValueOnce({ isAvailable: false });
    expect(await applyLaunchUpdate(storeBuild)).toBe('current');
    mockUpdates.fetchUpdateAsync.mockResolvedValueOnce({ isNew: false });
    expect(await applyLaunchUpdate(storeBuild)).toBe('current');
    expect(await applyLaunchUpdate({ ...storeBuild, now: () => Date.now() + RELOAD_WINDOW_MS + 1 })).toBe('next-launch');
    expect(mockUpdates.reloadAsync).not.toHaveBeenCalled();
  });

  test('an unreachable update server leaves the app on the code it has', async () => {
    mockUpdates.checkForUpdateAsync.mockRejectedValueOnce(new Error('offline'));
    expect(await applyLaunchUpdate(storeBuild)).toBe('failed');
  });
});

test('Settings shows testers which code is running', () => {
  expect(runningCodeLabel({ version: '1.0.0', embedded: true })).toBe('App 1.0.0 · as built');
  const label = runningCodeLabel({ version: '1.0.0', embedded: false, updateId: 'a1b2c3d4-0000', createdAt: new Date(2026, 11, 3, 14, 5) });
  expect(label).toMatch(/^App 1\.0\.0 · update 3 Dec, 14:05 \(a1b2c3d\)$/);
});

test('tester tools follow the server: on for staging and local servers, off for production', () => {
  expect(testToolsEnabled('staging', false)).toBe(true);
  expect(testToolsEnabled('development', false)).toBe(true);
  expect(testToolsEnabled('production', false)).toBe(false);
  expect(testToolsEnabled(null, false)).toBe(false);
  expect(testToolsEnabled('production', true)).toBe(true);
});

test('builds and over-the-air updates share one runtime, one channel per profile and the same public settings', () => {
  const app = JSON.parse(readFileSync('app.json', 'utf8')).expo;
  const eas = JSON.parse(readFileSync('eas.json', 'utf8'));
  expect(app.runtimeVersion).toEqual({ policy: 'appVersion' });
  expect(app.updates.url).toBe(`https://u.expo.dev/${app.extra.eas.projectId}`);
  // Tester builds (TestFlight, and the installable Android APK from `preview`) share one channel, so one
  // `npm run update:testers` reaches every tester's phone.
  expect(Object.fromEntries(Object.entries<{ channel: string }>(eas.build).map(([profile, build]) => [profile, build.channel])))
    .toEqual({ development: 'development', preview: 'production', production: 'production' });
  expect(eas.build.preview.android).toEqual({ buildType: 'apk' });

  // Store builds take these from eas.json; over-the-air updates from .env (scripts/update-testers.cjs).
  const dotenv = Object.fromEntries(readFileSync('.env', 'utf8').split(/\r?\n/)
    .filter((line) => /^[A-Z_]+=/.test(line)).map((line) => [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1)]));
  for (const profile of ['preview', 'production']) {
    const env = eas.build[profile].env as Record<string, string>;
    for (const name of Object.keys(env).filter((key) => key.startsWith('EXPO_PUBLIC_') || key === 'GOOGLE_IOS_URL_SCHEME')) {
      expect([profile, name, dotenv[name]]).toEqual([profile, name, env[name]]);
    }
  }
});
