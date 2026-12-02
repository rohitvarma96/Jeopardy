import { afterEach, expect, jest, test } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { AccessibilityInfo, AppState } from 'react-native';

import AnimationPreview from '../../app/battle/animation-preview';
import { FIGHTERS } from '../../src/data/fighters';
import { useBattleStore } from '../../src/features/battle/store';
import { usePlayerStore } from '../../src/store/player-store';

jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual<typeof import('react')>('react');
  return {
    useRouter: () => ({ replace: jest.fn(), back: jest.fn(), canGoBack: () => false }),
    useFocusEffect: function useFocusEffect(callback: () => void | (() => void)) { useEffect(callback, [callback]); },
  };
});

const initialAppState = AppState.currentState;
afterEach(() => {
  AppState.currentState = initialAppState;
  jest.restoreAllMocks();
});

const ATTACKS = ['Idle', 'Punch', 'Kick', 'Signature', 'Finisher', 'Block', 'Fizzle'];

test('each side picks its Brawler from a dropdown and its attack right below, without touching battle or player state', async () => {
  AppState.currentState = 'active';
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
  const battle = useBattleStore.getState(), player = usePlayerStore.getState();
  await render(<AnimationPreview />);
  expect(screen.getByRole('header', { name: 'Combat atelier' })).toBeTruthy();
  // Both sides' attacks are on screen at once: no pages to flip through.
  for (const side of ['Left', 'Right']) for (const attack of ATTACKS) {
    expect(screen.getByRole('radio', { name: `${side} attack ${attack}` })).toBeTruthy();
  }

  for (const fighter of FIGHTERS) {
    await fireEvent.press(screen.getByRole('button', { name: /^Left Brawler: / }));
    await fireEvent.press(screen.getByRole('radio', { name: `Left Brawler ${fighter.name}` }));
    // The list closes and the dropdown shows the pick.
    expect(screen.queryByRole('radio', { name: `Left Brawler ${fighter.name}` })).toBeNull();
    expect(screen.getByRole('button', { name: `Left Brawler: ${fighter.name}` })).toBeTruthy();
    expect(screen.getByTestId('fighter-player').props.accessibilityLabel).toBe(`${fighter.name} artwork`);
    expect(screen.getByTestId('fighter-opponent').props.accessibilityLabel).toBe('Frost Warden artwork');
  }
  await fireEvent.press(screen.getByRole('button', { name: 'Right Brawler: Frost Warden' }));
  await fireEvent.press(screen.getByRole('radio', { name: 'Right Brawler Nightblade' }));
  expect(screen.getByTestId('fighter-opponent').props.accessibilityLabel).toBe('Nightblade artwork');

  for (const attack of ATTACKS) {
    const name = `Left attack ${attack}`;
    await fireEvent.press(screen.getByRole('radio', { name }));
    expect(screen.getByRole('radio', { name, checked: true })).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'Right attack Idle', checked: true })).toBeTruthy();
  }
  await fireEvent.press(screen.getByRole('radio', { name: 'Right attack Block' }));
  expect(screen.getByRole('radio', { name: 'Right attack Block', checked: true })).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Replay animation' }));

  // The extras live under More options: the reduced-motion preview and the recorded battle replays.
  await fireEvent.press(screen.getByRole('button', { name: 'More options' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Preview reduced motion' }));
  expect(screen.getByRole('button', { name: 'Use system motion preference' })).toBeTruthy();
  await fireEvent.press(screen.getByRole('radio', { name: 'Mirror / seat 1 view' }));
  expect(screen.queryByRole('radio', { name: 'Mirror / seat 1 view' })).toBeNull();
  expect(screen.queryByRole('radio', { name: 'Left attack Block', checked: true })).toBeNull();
  // An attack takes the stage back from the replay.
  await fireEvent.press(screen.getByRole('radio', { name: 'Left attack Kick' }));
  expect(screen.getByRole('radio', { name: 'Left attack Kick', checked: true })).toBeTruthy();

  expect(useBattleStore.getState()).toBe(battle);
  expect(usePlayerStore.getState()).toBe(player);
});
