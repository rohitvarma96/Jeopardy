import { useAccountStore } from '../store/account-store';

/**
 * Tester tools (the "Add a test match win" button in Settings, Account): on in development builds,
 * and in any build talking to a server that is not production (staging, a local Worker). It follows
 * the server the app reached, not a build setting, so store builds and over-the-air updates agree, and
 * pointing a build at the production server switches it off. The production server refuses them too.
 * Until online matches exist (Phase 7) this is the only way testers can earn rewards and chests.
 */
export function testToolsEnabled(serverEnvironment: string | null, development = __DEV__) {
  return development || (serverEnvironment !== null && serverEnvironment !== 'production');
}

export function useTestTools() {
  return testToolsEnabled(useAccountStore((state) => state.serverEnvironment));
}
