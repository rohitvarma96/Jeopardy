import AsyncStorage from '@react-native-async-storage/async-storage';
import { beforeEach, describe, expect, jest, test } from '@jest/globals';

import { useBattleStore } from '../src/features/battle/store';
import {
  loadPracticeSeen, PRACTICE_SEEN_KEY, PRACTICE_SEEN_MAX, practiceSeen, rememberPracticeQuestions, resetPracticeSeenForTests,
} from '../src/features/battle/practice-seen';
import { QUESTIONS } from '../src/data/questions';
import { buildMatchQuestions, matchSlots } from '../src/game/battle';
import { manualBattle, ok } from './battle/continuous-fixtures';

beforeEach(async () => {
  resetPracticeSeenForTests();
  await AsyncStorage.removeItem(PRACTICE_SEEN_KEY);
  useBattleStore.getState().reset();
});

describe('Practice remembers the questions it asked', () => {
  test('a finished Practice match saves the questions the player reached, and the next match avoids them', async () => {
    const battle = manualBattle({ matchId: 'seen-1' });
    useBattleStore.setState({ battle, nowMs: 0, arrivals: {}, error: null });
    const clock = jest.spyOn(Date, 'now').mockReturnValue(1_000); // a second into the match: still on question 1
    useBattleStore.getState().forfeit();
    clock.mockRestore();
    const reached = battle.questions.slice(0, 1).map((question) => question.id);
    expect([...practiceSeen().keys()]).toEqual(reached);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(Object.keys(JSON.parse((await AsyncStorage.getItem(PRACTICE_SEEN_KEY))!))).toEqual(reached);

    // The fixture's seed and categories (tests/battle/continuous-fixtures.ts).
    const again = buildMatchQuestions(1, ['science', 'sports', 'history', 'space', 'music'], QUESTIONS, { seen: practiceSeen() });
    expect(again.map((question) => question.id)).not.toContain(reached[0]);
  });

  test('a restart reads what was saved; a broken save counts as nothing seen', async () => {
    await AsyncStorage.setItem(PRACTICE_SEEN_KEY, JSON.stringify({ 'SCI-L001-Q001': 10, junk: 'x' }));
    await loadPracticeSeen();
    expect([...practiceSeen()]).toEqual([['SCI-L001-Q001', 10]]);
    resetPracticeSeenForTests();
    await AsyncStorage.setItem(PRACTICE_SEEN_KEY, '{not json');
    await loadPracticeSeen();
    expect(practiceSeen().size).toBe(0);
  });

  test(`keeps at most ${PRACTICE_SEEN_MAX}, forgetting the ones seen longest ago`, async () => {
    let battle = manualBattle();
    const turn = battle.cursors.player.turn;
    battle = ok(battle, { type: 'answer', side: 'player', questionKey: turn.key, optionIndex: turn.question.correctIndex, atMs: 1 });
    const many = Array.from({ length: PRACTICE_SEEN_MAX }, (_, n) => [`OLD-${n}`, n] as const);
    await AsyncStorage.setItem(PRACTICE_SEEN_KEY, JSON.stringify(Object.fromEntries(many)));
    await loadPracticeSeen();
    await rememberPracticeQuestions(battle, 9_999);
    const kept = [...practiceSeen().keys()];
    expect(kept).toHaveLength(PRACTICE_SEEN_MAX);
    expect(kept).not.toContain('OLD-0');
    expect(kept.at(-1)).toBe(battle.questions[0].id);
  });

  test('when everything has been seen, the repeat is the one seen longest ago, inside the band', () => {
    const categories = ['science', 'literature', 'art', 'geography', 'movies-tv'] as const;
    const slot = matchSlots(3, categories)[0];
    const band = QUESTIONS.filter((question) => question.categoryId === slot.categoryId && question.level >= slot.minLevel && question.level <= slot.maxLevel);
    const seen = new Map(QUESTIONS.map((question) => [question.id, 1_000]));
    const oldest = band[band.length - 1];
    seen.set(oldest.id, 5);
    expect(buildMatchQuestions(3, categories, QUESTIONS, { seen })[0].id).toBe(oldest.id);
  });
});
