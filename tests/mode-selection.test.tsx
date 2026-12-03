import { expect, jest, test } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';

import Arena from '../app/(tabs)/arena';
import { usePlayerStore } from '../src/store/player-store';

jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual<typeof import('react')>('react');
  return {
    useRouter: () => ({ push: jest.fn(), navigate: jest.fn() }),
    useFocusEffect: (callback: () => void | (() => void)) => useEffect(callback, [callback]),
  };
});

test('mode selection offers AI Duel and, online, Friend Challenge', async () => {
  await usePlayerStore.getState().hydrate();
  await render(<Arena />);
  await fireEvent.press(screen.getByRole('button', { name: 'Choose game mode' }));
  expect(screen.getByRole('header', { name: 'Game modes' })).toBeTruthy();
  expect(screen.getByText('FRIEND CHALLENGE')).toBeTruthy();
  // Offline (no account connected here): Friend Challenge waits for a connection.
  expect(screen.getByRole('button', { name: 'Challenge a friend' }).props.accessibilityState.disabled).toBe(true);
  expect(screen.getByText('Friend Challenge needs an internet connection.')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'AI Duel selected' }));
  expect(screen.queryByTestId('world-overlay')).toBeNull();
});
