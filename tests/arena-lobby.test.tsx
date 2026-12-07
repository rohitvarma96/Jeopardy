import { afterEach, expect, jest, test } from '@jest/globals';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { render, screen } from '@testing-library/react-native';

import Arena from '../app/(tabs)/arena';
import { usePlayerStore } from '../src/store/player-store';
import { accountSummary, useAccountStore } from '../src/store/account-store';
import { onlineProgression } from './fake-api';

jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual<typeof import('react')>('react');
  return {
    useRouter: () => ({ push: jest.fn(), navigate: jest.fn() }),
    useFocusEffect: (callback: () => void | (() => void)) => useEffect(callback, [callback]),
  };
});

afterEach(() => { jest.restoreAllMocks(); });

test('scene lobby shows the saved identity, real balances and authoritative XP', async () => {
  await onlineProgression({ progress: { level: 3, xp: 240, coins: 1250, shards: 40 } });
  expect(await usePlayerStore.getState().saveIdentity('Arena Champion', 'star')).toBe(true);
  await render(<Arena />);
  expect(screen.getByText('Arena Champion')).toBeTruthy();
  expect(screen.getByLabelText('Coins: 1250')).toBeTruthy();
  expect(screen.getByLabelText('Shards: 40')).toBeTruthy();
  expect(screen.getByLabelText('Level 3')).toBeTruthy();
  expect(screen.getByRole('progressbar', { name: 'XP to level 4' }).props.accessibilityValue).toMatchObject({ now: 240, max: 400 });
  expect(screen.getByText('Arcane Insight')).toBeTruthy();
  expect(screen.queryByText('Missions')).toBeNull();
});

test.each(['idle', 'loading', 'error'] as const)('%s player data does not expose a playable stale kit', async (status) => {
  usePlayerStore.setState({ status, error: status === 'error' ? 'Unable to load player data.' : null });
  await render(<Arena />);
  expect(screen.queryByRole('button', { name: 'Play offline' })).toBeNull();
  expect(screen.queryByLabelText('Astral Sage artwork')).toBeNull();
});

test('an unreadable device copy never blocks play: the starter kit deploys and the server refills it', async () => {
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  // The progression lives on the server (Phase 6); the device copy is only a copy.
  jest.spyOn(AsyncStorage, 'getItem').mockRejectedValueOnce(new Error('Storage unavailable'));
  await usePlayerStore.getState().hydrate();
  await render(<Arena />);
  expect(screen.queryByRole('alert')).toBeNull();
  expect(screen.getByRole('button', { name: 'Play offline', disabled: false })).toBeTruthy();
});

test('the Arena always shows who is playing and whether the account is connected', async () => {
  await onlineProgression();
  const app = await render(<Arena />);
  const username = useAccountStore.getState().user!.username;
  expect(screen.getByTestId('arena-player-name').props.children).toBe(username);
  expect(screen.getByTestId('arena-account-status').props.children).toBe('GUEST · ONLINE');
  await app.unmount();
  // No server: the guest plays Practice offline, and the Arena says so.
  useAccountStore.setState({ status: 'offline' });
  await render(<Arena />);
  expect(screen.getByTestId('arena-account-status').props.children).toBe('OFFLINE · PRACTICE STILL WORKS');
});

test('a linked Apple or Google account shows instead of GUEST', () => {
  expect(accountSummary({ status: 'online', providers: ['guest', 'apple'] }).text).toBe('APPLE · ONLINE');
  expect(accountSummary({ status: 'online', providers: ['google'] }).text).toBe('GOOGLE · ONLINE');
  expect(accountSummary({ status: 'connecting', providers: [] })).toMatchObject({ text: 'CONNECTING…', tone: 'connecting' });
});
