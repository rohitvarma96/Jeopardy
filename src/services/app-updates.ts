import Constants from 'expo-constants';
import * as Updates from 'expo-updates';

import { volt } from '../theme';

/**
 * Over-the-air updates (EAS Update). A store or TestFlight build downloads the newest JavaScript and
 * images published to its channel (`npm run update:testers`) for its runtime version (the app
 * version in app.json). Native changes (a new native module, an app.json plugin or permission) need a
 * new build and a new app version instead; see docs/online/STORE_TESTING.md.
 */

/** A downloaded update may restart the app only this soon after launch; later, it waits for the next launch. */
export const RELOAD_WINDOW_MS = 10_000;
const launchedAt = Date.now();

export type LaunchUpdate = 'skipped' | 'current' | 'reloading' | 'next-launch' | 'failed';

/**
 * At launch: check the channel, download a newer update and restart into it while the player is
 * still on the first screen. Development builds, Expo Go and the web skip this. Failures are quiet:
 * the app keeps running the code it has, and expo-updates also tries again on the next launch.
 */
export async function applyLaunchUpdate({ now = Date.now, development = __DEV__ }: { now?: () => number; development?: boolean } = {}): Promise<LaunchUpdate> {
  if (development || !Updates.isEnabled) return 'skipped';
  try {
    if (!(await Updates.checkForUpdateAsync()).isAvailable) return 'current';
    if (!(await Updates.fetchUpdateAsync()).isNew) return 'current';
    if (now() - launchedAt > RELOAD_WINDOW_MS) return 'next-launch';
    await Updates.reloadAsync({ reloadScreenOptions: { backgroundColor: volt.color.ink, spinner: { color: volt.color.acid } } });
    return 'reloading';
  } catch {
    return 'failed';
  }
}

const UPDATE_TIME = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/**
 * Which code this app is running, for testers: "App 1.0.0 · update 3 Dec, 14:05 (a1b2c3d)" after an
 * over-the-air update, "App 1.0.0 · as built" before one.
 */
export function runningCodeLabel(running: {
  version?: string | null; updateId?: string | null; createdAt?: Date | null; embedded?: boolean;
} = {
  version: Constants.expoConfig?.version, updateId: Updates.updateId, createdAt: Updates.createdAt, embedded: Updates.isEmbeddedLaunch,
}) {
  const app = `App ${running.version ?? 'unknown'}`;
  if (running.embedded !== false || !running.updateId) return `${app} · as built`;
  const when = running.createdAt ? `${UPDATE_TIME.format(running.createdAt)} ` : '';
  return `${app} · update ${when}(${running.updateId.slice(0, 7)})`;
}
