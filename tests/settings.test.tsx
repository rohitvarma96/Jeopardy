import { afterEach, expect, jest, test } from '@jest/globals';
import { act, fireEvent, render, screen } from '@testing-library/react-native';

import Settings from '../app/settings';
import { useAccountStore } from '../src/store/account-store';
import { usePlayerStore } from '../src/store/player-store';
import { onlineProgression } from './fake-api';

const mockRouter = { replace: jest.fn(), push: jest.fn(), back: jest.fn(), canGoBack: () => true };
jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual<typeof import('react')>('react');
  return {
    useRouter: () => mockRouter,
    useFocusEffect: (callback: () => void | (() => void)) => useEffect(callback, [callback]),
  };
});

afterEach(() => { jest.clearAllMocks(); jest.restoreAllMocks(); });

test('Settings is three tabs on one screen, with a back arrow and no paging or bottom bar', async () => {
  await onlineProgression();
  await render(<Settings />);
  for (const name of ['Profile', 'Account', 'Preferences']) expect(screen.getByRole('tab', { name })).toBeTruthy();
  expect(screen.getByRole('tab', { name: 'Profile' }).props.accessibilityState.selected).toBe(true);
  expect(screen.getByLabelText('Player name')).toBeTruthy();
  for (const gone of ['Next section', 'Previous section', 'Arena', 'Career']) expect(screen.queryByRole('button', { name: gone })).toBeNull();

  await fireEvent.press(screen.getByRole('tab', { name: 'Account' }));
  expect(screen.queryByLabelText('Player name')).toBeNull();
  expect(screen.getByTestId('account-status').props.children).toBe('GUEST · ONLINE');
  expect(screen.getByTestId('running-code').props.children).toMatch(/^App .* · as built$/);

  await fireEvent.press(screen.getByRole('tab', { name: 'Preferences' }));
  expect(screen.getByRole('switch', { name: 'Reduce motion' })).toBeTruthy();
  expect(screen.getByRole('switch', { name: 'Sound effects' })).toBeTruthy();

  await fireEvent.press(screen.getByRole('button', { name: 'Back' }));
  expect(mockRouter.back).toHaveBeenCalledTimes(1);
});

test('the profile saves name and avatar to the account with one button, and edits survive switching tabs', async () => {
  await onlineProgression();
  await render(<Settings />);
  const save = () => screen.getByRole('button', { name: 'Save profile' });
  expect(save().props.accessibilityState.disabled).toBe(true);

  await fireEvent.changeText(screen.getByLabelText('Player name'), 'X');
  expect(screen.getByText('Use a player name between 2 and 24 characters.')).toBeTruthy();
  expect(save().props.accessibilityState.disabled).toBe(true);

  await fireEvent.changeText(screen.getByLabelText('Player name'), 'Small Screen Brawler');
  await fireEvent.press(screen.getByRole('radio', { name: 'Star avatar' }));
  expect(screen.getByText('Not saved yet')).toBeTruthy();
  await fireEvent.press(screen.getByRole('tab', { name: 'Preferences' }));
  await fireEvent.press(screen.getByRole('tab', { name: 'Profile' }));
  expect(screen.getByLabelText('Player name').props.value).toBe('Small Screen Brawler');
  expect(screen.getByRole('radio', { name: 'Star avatar' }).props.accessibilityState.checked).toBe(true);

  await act(async () => { await fireEvent.press(save()); });
  expect(screen.getByText('Profile saved.')).toBeTruthy();
  expect(usePlayerStore.getState()).toMatchObject({ profile: { username: 'Small Screen Brawler' }, avatarId: 'star' });
  expect(save().props.accessibilityState.disabled).toBe(true);
});

test('preferences switch at once and say so', async () => {
  await onlineProgression();
  await render(<Settings />);
  await fireEvent.press(screen.getByRole('tab', { name: 'Preferences' }));
  await act(async () => { await fireEvent.press(screen.getByRole('switch', { name: 'Reduce motion' })); });
  expect(screen.getByRole('switch', { name: 'Reduce motion' }).props.accessibilityState.checked).toBe(true);
  expect(screen.getByText('Preference saved.')).toBeTruthy();
  expect(usePlayerStore.getState().settings.reducedMotion).toBe(true);
});

test('offline, the account tab says so and offers a retry', async () => {
  await onlineProgression();
  useAccountStore.setState({ status: 'offline', error: 'Offline. Practice still works; your account connects when you are back online.' });
  await render(<Settings />);
  await fireEvent.press(screen.getByRole('tab', { name: 'Account' }));
  expect(screen.getByTestId('account-status').props.children).toBe('OFFLINE · PRACTICE STILL WORKS');
  expect(screen.getByRole('button', { name: 'Retry connection' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Delete account' })).toBeNull();
});
