import { beforeEach, jest } from '@jest/globals';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as AppleAuthentication from 'expo-apple-authentication';
import '@shopify/react-native-skia/jestSetup';

import { useBattleStore } from '../src/features/battle/store';
import { useMatchSetupStore } from '../src/features/match-setup/store';
import { useAccountStore } from '../src/store/account-store';
import { usePlayerStore } from '../src/store/player-store';

// Keep the upstream Skia mock on the CommonJS build used by this Jest preset.
jest.mock('@shopify/react-native-skia/lib/module/mock', () =>
  jest.requireActual('@shopify/react-native-skia/lib/commonjs/mock'),
);

jest.mock('react-native-worklets', () =>
  jest.requireActual('react-native-worklets/src/mock'),
);
// The upstream mock imports native CSS initialization, which has no implementation in Jest.
jest.mock('react-native-reanimated/src/initializers.native', () => ({ initializeReanimatedModule: jest.fn() }));
jest.mock('react-native-reanimated', () => {
  const mock = jest.requireActual<typeof import('react-native-reanimated')>('react-native-reanimated/mock');
  const { useRef } = jest.requireActual<typeof import('react')>('react');
  return {
    ...mock,
    useSharedValue: function useSharedValue<T>(initial: T) {
      return useRef(mock.useSharedValue(initial)).current;
    },
  };
});

// Metro font assets are checked on Android, not loaded by the Node test renderer.
jest.mock('expo-font', () => ({
  ...jest.requireActual<typeof import('expo-font')>('expo-font'),
  isLoaded: jest.fn(() => true),
  loadAsync: jest.fn(async () => {}),
  useFonts: jest.fn(() => [true, null]),
}));

// In-memory storage provided by the package; device persistence is checked on Android.
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

// Keychain/Keystore in memory: survives "restarts" within a test, cleared between tests.
const mockSecureStore = new Map<string, string>();
jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(async (key: string) => mockSecureStore.get(key) ?? null),
  setItemAsync: jest.fn(async (key: string, value: string) => { mockSecureStore.set(key, value); }),
  deleteItemAsync: jest.fn(async (key: string) => { mockSecureStore.delete(key); }),
}));

// Secure random bytes from Node's crypto (the native module is not available in Jest).
jest.mock('expo-crypto', () => ({
  ...jest.requireActual<object>('expo-crypto'),
  getRandomBytesAsync: async (count: number) =>
    new Uint8Array(jest.requireActual<{ randomBytes: (size: number) => Uint8Array }>('node:crypto').randomBytes(count)),
  // Only SHA-256 hex is used (the Sign in with Apple nonce).
  digestStringAsync: async (_algorithm: string, data: string) =>
    jest.requireActual<{ createHash: (a: string) => { update: (v: string) => { digest: (e: string) => string } } }>('node:crypto')
      .createHash('sha256').update(data).digest('hex'),
}));

// Sign in with Apple: unavailable unless a test turns it on (so the Welcome screen stays off).
jest.mock('expo-apple-authentication', () => {
  const { createElement } = jest.requireActual<typeof import('react')>('react');
  const { Pressable, Text } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    isAvailableAsync: jest.fn(async () => false),
    signInAsync: jest.fn(async () => { throw Object.assign(new Error('Not mocked'), { code: 'ERR_REQUEST_UNKNOWN' }); }),
    AppleAuthenticationScope: { FULL_NAME: 0, EMAIL: 1 },
    AppleAuthenticationButtonType: { SIGN_IN: 0, CONTINUE: 1, SIGN_UP: 2 },
    AppleAuthenticationButtonStyle: { WHITE: 0, WHITE_OUTLINE: 1, BLACK: 2 },
    AppleAuthenticationButton: ({ onPress, testID }: { onPress: () => void; testID?: string }) =>
      createElement(Pressable, { accessibilityRole: 'button', accessibilityLabel: 'Continue with Apple', onPress, testID },
        createElement(Text, null, 'Continue with Apple')),
  };
});
jest.mock('@react-native-google-signin/google-signin', () => ({
  GoogleSignin: { configure: jest.fn(), hasPlayServices: jest.fn(async () => true), signIn: jest.fn(), signOut: jest.fn(async () => null) },
  isSuccessResponse: (response: { type: string }) => response.type === 'success',
  isErrorWithCode: () => false,
  statusCodes: { SIGN_IN_CANCELLED: 'SIGN_IN_CANCELLED' },
}));

// No test talks to a real server: the account connects "offline" unless a test provides fetch.
const offlineFetch = () => Promise.reject(new TypeError('Network request failed (tests run offline).'));

// Module-level stores outlive a render; start every test from a cold launch.
beforeEach(async () => {
  mockSecureStore.clear();
  useAccountStore.setState(useAccountStore.getInitialState(), true);
  // Mock implementations survive clearMocks: put Sign in with Apple back to "unavailable".
  jest.mocked(AppleAuthentication.isAvailableAsync).mockResolvedValue(false);
  jest.mocked(AppleAuthentication.signInAsync).mockReset();
  globalThis.fetch = jest.fn(offlineFetch) as unknown as typeof fetch;
  await AsyncStorage.clear();
  usePlayerStore.setState(usePlayerStore.getInitialState(), true);
  useMatchSetupStore.setState(useMatchSetupStore.getInitialState(), true);
  useBattleStore.setState(useBattleStore.getInitialState(), true);
});
