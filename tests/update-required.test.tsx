import { afterEach, describe, expect, jest, test } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { Linking } from 'react-native';

import { UpdateRequired } from '../src/components/UpdateRequired';
import { MATCH_PROTOCOL_VERSION } from '../src/features/online-match/protocol';
import { appVersion, compareVersions, STORE_URLS, updateRequired } from '../src/services/app-version';
import { accountSummary, useAccountStore } from '../src/store/account-store';
import { fakeApi } from './fake-api';

const store = () => useAccountStore.getState();

afterEach(() => {
  useAccountStore.setState(useAccountStore.getInitialState(), true);
  jest.restoreAllMocks();
});

describe('which builds must update', () => {
  test('versions compare number by number', () => {
    expect(compareVersions('1.0.0', '1.0.0')).toBe(0);
    expect(compareVersions('1.2.10', '1.2.9')).toBeGreaterThan(0);
    expect(compareVersions('1.9', '1.10.0')).toBeLessThan(0);
    expect(compareVersions('2', '1.99.99')).toBeGreaterThan(0);
  });

  test('a build older than minAppVersion, or built for an older match protocol, must update', () => {
    expect(updateRequired({ minAppVersion: '1.0.0', protocolVersion: MATCH_PROTOCOL_VERSION }, '1.0.0')).toBe(false);
    expect(updateRequired({ minAppVersion: '1.1.0', protocolVersion: MATCH_PROTOCOL_VERSION }, '1.0.9')).toBe(true);
    expect(updateRequired({ minAppVersion: '1.0.0', protocolVersion: MATCH_PROTOCOL_VERSION + 1 }, '1.0.0')).toBe(true);
    // A server behind the app (during a deploy) does not lock the app out.
    expect(updateRequired({ minAppVersion: '1.0.0', protocolVersion: MATCH_PROTOCOL_VERSION - 1 }, '1.0.0')).toBe(false);
    expect(updateRequired({}, '1.0.0')).toBe(false);
    // A build whose version cannot be read is never locked out by version; the protocol still counts.
    expect(updateRequired({ minAppVersion: '99.0.0', protocolVersion: MATCH_PROTOCOL_VERSION }, null)).toBe(false);
    expect(updateRequired({ minAppVersion: '1.0.0', protocolVersion: MATCH_PROTOCOL_VERSION + 1 }, null)).toBe(true);
  });
});

describe('the update screen', () => {
  test('a server that needs a newer app stops the account from connecting', async () => {
    const api = fakeApi();
    api.config.protocolVersion = MATCH_PROTOCOL_VERSION + 1;
    await store().connect();
    expect(store().status).toBe('update-required');
    expect(accountSummary(store()).text).toBe('UPDATE REQUIRED');
    expect(api.requests.map((request) => request.path)).toEqual(['/v1/config']);
  });

  test('an unreachable server never blocks the app', async () => {
    fakeApi().config.protocolVersion = MATCH_PROTOCOL_VERSION + 1;
    jest.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Network request failed'));
    await store().connect();
    expect(store().status).not.toBe('update-required');
  });

  test('Update now opens the store page', async () => {
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    await render(<UpdateRequired />);
    expect(screen.getByText('Update required')).toBeTruthy();
    expect(screen.getByText(`Your version: ${appVersion() ?? 'unknown'}`)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Update now' }));
    expect(open).toHaveBeenCalledWith(STORE_URLS.ios);
  });
});
