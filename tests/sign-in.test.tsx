import { afterEach, describe, expect, jest, test } from '@jest/globals';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import * as AppleAuthentication from 'expo-apple-authentication';
import Constants, { ExecutionEnvironment } from 'expo-constants';

import Settings from '../app/settings';
import Welcome from '../app/welcome';
import { routes } from '../src/navigation/routes';
import { INSTALL_SECRET_KEY, REFRESH_TOKEN_KEY } from '../src/services/auth';
import { secureStorage } from '../src/services/secure-storage';
import { availableProviders } from '../src/services/social-auth';
import { useAccountStore, WELCOMED_KEY } from '../src/store/account-store';
import { usePlayerStore } from '../src/store/player-store';
import { fakeApi } from './fake-api';

const mockRouter = { replace: jest.fn(), push: jest.fn(), back: jest.fn(), navigate: jest.fn(), canGoBack: () => false };
jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual<typeof import('react')>('react');
  return {
    get router() { return mockRouter; }, useRouter: () => mockRouter, Stack: { Screen: () => null },
    useFocusEffect: function useFocusEffect(callback: () => void | (() => void)) { useEffect(callback, [callback]); },
    Link: ({ children }: { children: unknown }) => children,
  };
});

const apple = AppleAuthentication as jest.Mocked<typeof AppleAuthentication>;
const store = () => useAccountStore.getState();
/** A cold launch: memory is gone, secure storage and AsyncStorage remain. */
const relaunch = () => useAccountStore.setState(useAccountStore.getInitialState(), true);

/** The Apple sheet signs the nonce it was given, like Apple does. */
function appleSheet(subject: string) {
  apple.isAvailableAsync.mockResolvedValue(true);
  apple.signInAsync.mockImplementation(async (options) => ({
    user: subject, identityToken: `apple:${subject}:${options?.nonce}`, authorizationCode: 'one-time-code',
    fullName: { givenName: 'Ada', familyName: 'Lovelace', middleName: null, namePrefix: null, nameSuffix: null, nickname: null },
    email: null, realUserStatus: 1, state: null,
  }) as never);
}

afterEach(() => { jest.restoreAllMocks(); });

describe('first launch', () => {
  test('a device that can offer Apple shows Welcome; Play now creates the guest and is remembered', async () => {
    appleSheet('unused');
    const api = fakeApi();
    await store().connect();
    expect(store()).toMatchObject({ status: 'welcome', available: ['apple'] });
    // Only the public config was read: no account exists until the player chooses.
    expect(api.requests.map((request) => request.path)).toEqual(['/v1/config']);
    await store().playAsGuest();
    expect(store()).toMatchObject({ status: 'online', user: { isGuest: true }, providers: ['guest'] });
    expect(await AsyncStorage.getItem(WELCOMED_KEY)).toBe('1');
    relaunch();
    await store().connect();
    expect(store().status).toBe('online');
    expect(api.requests.map((request) => request.path)).toContain('/v1/auth/refresh');
  });

  test('a device with no sign-in provider skips Welcome and starts the guest at once', async () => {
    fakeApi();
    await store().connect();
    expect(store()).toMatchObject({ status: 'online', available: [], user: { isGuest: true } });
  });

  test('a provider is offered only if the server can verify it, and never in Expo Go', async () => {
    apple.isAvailableAsync.mockResolvedValue(true);
    expect(await availableProviders({ apple: true, google: true })).toEqual(['apple']);
    // Google also needs its client IDs in the build; Apple needs the server's audience.
    expect(await availableProviders({ apple: false, google: true })).toEqual([]);
    jest.replaceProperty(Constants, 'executionEnvironment', ExecutionEnvironment.StoreClient);
    expect(await availableProviders({ apple: true, google: true })).toEqual([]);
  });

  test('a server that cannot verify Apple skips Welcome even on an iPhone', async () => {
    apple.isAvailableAsync.mockResolvedValue(true);
    fakeApi({});
    await store().connect();
    expect(store()).toMatchObject({ status: 'online', available: [], user: { isGuest: true } });
  });

  test('Continue with Apple on Welcome creates a full account, sending the raw nonce whose hash Apple signed', async () => {
    appleSheet('apple-new');
    const api = fakeApi();
    await store().connect();
    await store().signInWith('apple');
    expect(store()).toMatchObject({ status: 'online', user: { isGuest: false }, providers: ['apple'] });
    const request = api.requests.find((entry) => entry.path === '/v1/auth/apple')!;
    const nonce = apple.signInAsync.mock.calls[0][0]?.nonce;
    expect(api.sha256(String(request.body.rawNonce))).toBe(nonce);
    expect(request.body).toMatchObject({ authorizationCode: 'one-time-code', fullName: { givenName: 'Ada', familyName: 'Lovelace' }, mode: 'signin' });
    expect(request.bearer).toBeNull();
  });

  test('the Welcome screen enters the arena after Play now', async () => {
    appleSheet('unused');
    fakeApi();
    await store().connect();
    await render(<Welcome />);
    expect(screen.getByRole('button', { name: 'Continue with Apple' })).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Play now as a guest' }));
    expect(mockRouter.replace).toHaveBeenCalledWith(routes.arena);
    expect(store().user?.isGuest).toBe(true);
  });
});

describe('linking and switching', () => {
  test("linking Apple keeps the guest's account and ends the replaced session", async () => {
    appleSheet('apple-link');
    const api = fakeApi();
    await store().playAsGuest();
    const guest = store().user!;
    const before = await secureStorage.get(REFRESH_TOKEN_KEY);
    await store().signInWith('apple');
    expect(store()).toMatchObject({ user: { id: guest.id, username: guest.username, isGuest: false }, providers: ['guest', 'apple'] });
    const link = api.requests.find((entry) => entry.path === '/v1/auth/apple')!;
    expect(link.bearer).toMatch(/^access-/);
    expect(api.requests.some((entry) => entry.path === '/v1/auth/logout' && entry.body.refreshToken === before)).toBe(true);
  });

  test('an Apple ID that already has an account asks first; Cancel keeps the guest, Switch moves to that account', async () => {
    appleSheet('apple-owned');
    const api = fakeApi();
    // Someone already made an account with this Apple ID on another phone.
    await fetch('https://api.test/v1/auth/apple', { method: 'POST', body: JSON.stringify({
      idToken: `apple:apple-owned:${api.sha256('other-phone-nonce')}`, rawNonce: 'other-phone-nonce',
    }) });
    const owner = [...api.users.values()].find((user) => !user.isGuest)!;
    await store().playAsGuest();
    const guest = store().user!;
    await store().signInWith('apple');
    expect(store().conflict).toMatchObject({ existingUsername: owner.username });
    expect(store().user?.id).toBe(guest.id);
    store().cancelSwitch();
    expect(store().conflict).toBeNull();
    expect(store().user?.id).toBe(guest.id);

    await store().signInWith('apple');
    await store().switchAccount();
    expect(store()).toMatchObject({ conflict: null, user: { id: owner.id }, providers: ['apple'] });
    expect(api.requests.filter((entry) => entry.path === '/v1/auth/apple').at(-1)?.body.mode).toBe('switch');
  });

  test('closing the Apple sheet is not an error and sends nothing', async () => {
    apple.isAvailableAsync.mockResolvedValue(true);
    apple.signInAsync.mockRejectedValue(Object.assign(new Error('cancelled'), { code: 'ERR_REQUEST_CANCELED' }));
    const api = fakeApi();
    await store().playAsGuest();
    await store().signInWith('apple');
    expect(store().error).toBeNull();
    expect(api.requests.some((entry) => entry.path === '/v1/auth/apple')).toBe(false);
  });
});

describe('account deletion', () => {
  test('deleting removes the account and both secrets; the next connection is a brand-new guest', async () => {
    const api = fakeApi();
    await store().connect();
    const first = store().user!;
    expect(await store().deleteAccount()).toBe(true);
    expect(api.requests.some((entry) => entry.path === '/v1/me' && entry.method === 'DELETE')).toBe(true);
    expect(api.users.get(first.id)?.deleted).toBe(true);
    expect(store().user?.id).not.toBe(first.id);
    expect(store().status).toBe('online');
    expect(await secureStorage.get(INSTALL_SECRET_KEY)).not.toBeNull();
  });

  test('Settings > Account links Apple and deletes only after confirmation', async () => {
    appleSheet('apple-settings');
    const api = fakeApi();
    await usePlayerStore.getState().hydrate();
    await store().connect();
    await store().playAsGuest();
    await render(<Settings />);
    expect(screen.queryByTestId('account-username')).toBeNull();
    await fireEvent.press(screen.getByRole('tab', { name: 'Account' }));
    expect(screen.getByTestId('account-username').props.children).toBe(store().user!.username);
    await act(async () => { await fireEvent.press(screen.getByRole('button', { name: 'Continue with Apple' })); });
    expect(store().providers).toEqual(['guest', 'apple']);
    expect(screen.getByText('Signed in with Apple')).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'Delete account' }));
    expect(screen.getByTestId('account-delete-confirm')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Keep account' }));
    expect(api.requests.some((entry) => entry.method === 'DELETE')).toBe(false);
    await fireEvent.press(screen.getByRole('button', { name: 'Delete account' }));
    await act(async () => { await fireEvent.press(screen.getByRole('button', { name: 'Delete permanently' })); });
    expect(api.requests.some((entry) => entry.path === '/v1/me' && entry.method === 'DELETE')).toBe(true);
  });
});
