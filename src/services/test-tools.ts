/**
 * Tester tools (the "Add a test match win" button in Settings, Account): on in development, and in
 * store test builds (TestFlight, Play internal testing) whose build profile sets
 * EXPO_PUBLIC_TEST_TOOLS=1. They talk to the staging server; the production server refuses them.
 * Until online matches exist (Phase 7) this is the only way testers can earn rewards and chests.
 */
export const TEST_TOOLS = __DEV__ || process.env.EXPO_PUBLIC_TEST_TOOLS === '1';
