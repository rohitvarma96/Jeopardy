import { afterEach, expect, jest, test } from '@jest/globals';
import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import { AppState, StyleSheet } from 'react-native';
import * as ReactNative from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { PROMPT_LINES } from '../../src/components/battle/BattleQuestion';
import { BattleScreen } from '../../src/components/battle/BattleScreen';
import { useBattleStore } from '../../src/features/battle/store';
import { manualBattle, ok } from './helpers';

jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual<typeof import('react')>('react');
  return {
    Stack: { Screen: () => null },
    useRouter: () => ({ replace: jest.fn() }),
    useFocusEffect: function useFocusEffect(callback: () => void | (() => void)) { useEffect(callback, [callback]); },
  };
});

const initialAppState = AppState.currentState;
afterEach(() => {
  AppState.currentState = initialAppState;
  jest.restoreAllMocks();
  jest.useRealTimers();
});

type Node = { type: string; children: (Node | string)[] | null };
/** Walks the rendered host tree; stringifying it would serialise the whole Skia scene. */
function hostTypes(node: Node | Node[] | string | null, found = new Set<string>()) {
  if (!node || typeof node === 'string') return found;
  if (Array.isArray(node)) {
    node.forEach((child) => hostTypes(child, found));
    return found;
  }
  found.add(node.type);
  node.children?.forEach((child) => hostTypes(child, found));
  return found;
}

async function openBattle(width = 390, height = 844, fontScale = 1, prompt?: string) {
  jest.useFakeTimers();
  jest.setSystemTime(0);
  AppState.currentState = 'active';
  jest.spyOn(ReactNative, 'useWindowDimensions').mockReturnValue({ width, height, fontScale, scale: 1 });
  const battle = structuredClone(manualBattle());
  if (prompt) battle.cursors.player.turn.question.prompt = prompt;
  useBattleStore.setState({ battle, nowMs: 0 });
  return render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width, height }, insets: { top: 47, bottom: 34, left: 0, right: 0 } }}>
      <BattleScreen />
    </SafeAreaProvider>,
  );
}

test.each([[390, 844, 1], [360, 640, 1], [430, 932, 1], [390, 844, 2]])(
  '%sx%s at font scale %s retains four answers, three dock slots and no scroll container',
  async (width, height, fontScale) => {
    await openBattle(width, height, fontScale);
    const types = hostTypes(screen.toJSON() as Node | Node[]);
    expect([...types].some((type) => /ScrollView|FlatList/.test(type))).toBe(false);
    expect(screen.getByTestId('battle-safe-area').props.edges).toEqual({
      top: 'additive', bottom: 'additive', left: 'additive', right: 'additive',
    });
    expect(screen.getByTestId('fighter-player')).toBeTruthy();
    expect(screen.getByTestId('fighter-opponent')).toBeTruthy();
    for (let index = 0; index < 4; index++) {
      expect(StyleSheet.flatten(screen.getByTestId(`answer-${index}`).props.style).minHeight).toBeGreaterThanOrEqual(48);
    }
    for (const id of ['50-50', 'extra-time', 'mind-shield']) {
      expect(StyleSheet.flatten(screen.getByTestId(`booster-${id}`).props.style).minHeight).toBeGreaterThanOrEqual(48);
      expect(screen.getByTestId(`booster-${id}`).props.accessibilityState.disabled).toBe(false);
    }
    expect(screen.queryByTestId('booster-second-chance')).toBeNull();
    expect(screen.getByRole('progressbar', { name: 'Seconds remaining' }).props.accessibilityValue.now).toBe(12);
  },
);

test('long prompts stay complete and use the compact two-column answer layout', async () => {
  const prompt = 'Sunlight travels through the vacuum of space before it reaches our planet. Approximately how many minutes does light from the Sun take to reach the surface of Earth?';
  await openBattle(390, 844, 1, prompt);
  expect(screen.getByText(prompt).props.numberOfLines).toBeUndefined();
  expect(StyleSheet.flatten(screen.getByTestId('battle-answers').props.style).flexWrap).toBe('wrap');
  expect(screen.getAllByTestId(/^answer-/)).toHaveLength(4);
});

test('50:50 keeps removed answers visible and disables further boosters without resetting the clock', async () => {
  await openBattle();
  await act(() => jest.advanceTimersByTime(1000));
  await fireEvent.press(screen.getByTestId('booster-50-50'));
  expect(screen.getByRole('progressbar', { name: 'Seconds remaining' }).props.accessibilityValue.now).toBe(11);
  expect(screen.getAllByTestId(/^answer-/)).toHaveLength(4);
  expect(screen.getAllByRole('button', { name: /removed by 50:50/ })).toHaveLength(2);
  expect(screen.getByTestId('booster-extra-time').props.accessibilityState.disabled).toBe(true);
  expect(screen.getByTestId('booster-50-50').props.accessibilityLabel).toContain('used');
});

test('every prompt reserves three lines, so the arena keeps one size from question to question', async () => {
  await openBattle();
  const prompt = StyleSheet.flatten(screen.getByTestId('question-prompt').props.style);
  expect(prompt.minHeight).toBe(prompt.lineHeight * PROMPT_LINES);
});

test('a rejected action shows in the status row instead of adding a row', async () => {
  await openBattle();
  await act(() => useBattleStore.setState({ error: { code: 'booster-window', message: 'Boosters must be used while your question is open.' } }));
  const status = screen.getByTestId('question-status');
  expect(status.props.children).toBe('Boosters must be used while your question is open.');
  expect(status.props.accessibilityRole).toBe('alert');
  // Shown once, inside the status row: no extra row pushes the arena around.
  expect(screen.getAllByText('Boosters must be used while your question is open.')).toHaveLength(1);
  expect(within(screen.getByTestId('battle-status')).getByText('Boosters must be used while your question is open.')).toBeTruthy();
});

test('at the knockout the arena holds its size and View result sits in the end panel', async () => {
  await openBattle();
  await fireEvent(screen.getByTestId('battle-arena-region'), 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 366, height: 204 } } });
  const battle = useBattleStore.getState().battle!;
  await act(() => useBattleStore.setState({ battle: ok(battle, { type: 'forfeit', side: 'opponent', atMs: 1 }), nowMs: 1 }));
  const arena = StyleSheet.flatten(screen.getByTestId('battle-arena-region').props.style);
  expect(arena).toMatchObject({ height: 204, flexGrow: 0, flexShrink: 0 });
  expect(arena.maxHeight).toBeUndefined();
  expect(screen.getByRole('button', { name: 'View result' })).toBeTruthy();
  expect(within(screen.getByTestId('battle-status')).queryByRole('button')).toBeNull();
});
