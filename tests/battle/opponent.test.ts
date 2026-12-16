import { describe, expect, test } from '@jest/globals';

import {
  BATTLE_RULES,
  fiftyFiftyRemoval,
  knowProbability,
  planOpponentTurn,
  prepareQuestion,
  type AiStep,
  type OpponentPlanInput,
} from '../../src/game/battle';
import type { BoosterId } from '../../src/game/types/booster';

const ALL: BoosterId[] = ['50-50', 'extra-time', 'second-chance', 'double-damage', 'mind-shield', 'streak-saver'];
const OPENED = 1_000;
const TIME = BATTLE_RULES.questionTimeMs;

/** A question at bank level `level` (3 Novice, 13 Apprentice, 23 Skilled: "hard" for the 50:50). */
const questionAt = (level: number) => prepareQuestion({
  id: `test-l${level}`, categoryId: 'science', level, prompt: 'Which option is right?', answer: 'Right',
  incorrect: ['Wrong A', 'Wrong B', 'Wrong C'],
}, 7);
const clamp = (p: number) => Math.min(0.95, Math.max(0.05, p));

function input(overrides: Partial<OpponentPlanInput> = {}): OpponentPlanInput {
  return {
    rules: BATTLE_RULES,
    seed: 1,
    questionKey: 'q1',
    questionNumber: 1,
    openedAtMs: OPENED,
    timeMs: TIME,
    question: questionAt(13),
    level: 3,
    hp: 100,
    combo: 0,
    available: [],
    ...overrides,
  };
}

/** Plans for many seeds; everything else comes from `overrides`. */
function plans(overrides: Partial<OpponentPlanInput> = {}, count = 600) {
  return Array.from({ length: count }, (_, n) => {
    const planInput = input({ ...overrides, seed: n + 1 });
    const steps = planOpponentTurn(planInput);
    const answers = steps.filter((s): s is Extract<AiStep, { type: 'answer' }> => s.type === 'answer');
    const boosters = steps.filter((s): s is Extract<AiStep, { type: 'booster' }> => s.type === 'booster');
    const first = answers[0];
    return {
      input: planInput,
      steps,
      answers,
      boosters: boosters.map((s) => s.boosterId),
      first,
      offset: first ? first.atMs - OPENED : null,
      firstCorrect: first ? first.optionIndex === planInput.question.correctIndex : false,
    };
  });
}

const fraction = <T>(items: T[], predicate: (item: T) => boolean) => items.filter(predicate).length / items.length;

describe('opponent accuracy', () => {
  test.each([
    [3, 0.9],
    [13, 0.7],
    [23, 0.5],
    [38, 0.2],
    [48, 0.05],
  ])('a level 3 opponent knows a bank level %p question with p = %p (its tier target), 3%% more per level', (questionLevel, base) => {
    expect(knowProbability(questionLevel, 3)).toBeCloseTo(base);
    expect(knowProbability(questionLevel, 4)).toBeCloseTo(clamp(base + 0.03));
    expect(knowProbability(questionLevel, 1)).toBeCloseTo(clamp(base - 0.06));
    expect(knowProbability(questionLevel, 10)).toBeCloseTo(clamp(base + 0.21));
  });

  test('the level bonus stops at level 10, and probabilities stay within 0.05..0.95', () => {
    for (const questionLevel of [1, 13, 25, 40, 50]) {
      expect(knowProbability(questionLevel, 100)).toBe(knowProbability(questionLevel, 10));
      expect(knowProbability(questionLevel, -100)).toBe(knowProbability(questionLevel, 1));
    }
    expect(knowProbability(1, 100)).toBe(0.95);
    expect(knowProbability(50, 1)).toBe(0.05);
  });

  test.each([3, 13, 23])(
    'the share of correct answers at bank level %p matches knowing plus a 1-in-4 guess',
    (questionLevel) => {
      const sample = plans({ question: questionAt(questionLevel) }, 2000);
      const know = knowProbability(questionLevel, 3);
      const answered = sample.filter((plan) => plan.first);
      // Guesses come from 5-15 s; those past 12 s time out instead.
      const expected = know + (1 - know) * 0.7 * 0.25;
      expect(fraction(sample, (plan) => plan.firstCorrect)).toBeCloseTo(expected, 1);
      expect(answered.length).toBeLessThan(sample.length);
    },
  );
});

describe('opponent timing', () => {
  test('answers fall inside the timer: 2-7 s when it knows, 5-15 s when guessing; later guesses time out', () => {
    const sample = plans();
    for (const plan of sample) {
      if (!plan.first) continue;
      expect(plan.offset).toBeGreaterThanOrEqual(2000);
      expect(plan.offset).toBeLessThan(TIME);
      if (plan.offset! < 5000) expect(plan.firstCorrect).toBe(true);
      if (!plan.firstCorrect) expect(plan.offset).toBeGreaterThanOrEqual(5000);
    }
    expect(sample.some((plan) => !plan.first)).toBe(true);
    expect(sample.some((plan) => plan.offset !== null && plan.offset > 7000)).toBe(true);
  });

  test('higher levels answer faster up to level 10, but never under 0.5 s', () => {
    const fast = plans({ level: 10, question: questionAt(3) });
    // Level 10 knows a Novice question 95% of the time and answers in 0.5-5.25 s (1.75 s faster).
    const known = fast.filter((plan) => plan.first && plan.offset! < 5000);
    expect(known.length).toBeGreaterThan(fast.length * 0.85);
    expect(known.every((plan) => plan.firstCorrect && plan.offset! >= 500)).toBe(true);
    expect(Math.min(...known.map((plan) => plan.offset!))).toBe(500);
    // No faster beyond level 10: player levels have no ceiling.
    expect(plans({ level: 100, question: questionAt(3) }).map((plan) => plan.steps)).toEqual(fast.map((plan) => plan.steps));

    const slow = plans({ level: 1 });
    const slowKnown = slow.filter((plan) => plan.firstCorrect && plan.offset! < 5000);
    expect(Math.min(...slowKnown.map((plan) => plan.offset!))).toBeGreaterThanOrEqual(2500);
  });

  test('plans are deterministic per seed and question, and vary between them', () => {
    expect(planOpponentTurn(input({ seed: 42 }))).toEqual(planOpponentTurn(input({ seed: 42 })));
    const offsets = new Set(plans({}, 50).map((plan) => plan.offset));
    expect(offsets.size).toBeGreaterThan(10);
    const byKey = ['q1', 'q2', 'q3', 'q15'].map((questionKey) => planOpponentTurn(input({ questionKey })));
    expect(new Set(byKey.map((steps) => JSON.stringify(steps))).size).toBeGreaterThan(1);
  });

  test('plans are relative to when the question opened', () => {
    const later = planOpponentTurn(input({ openedAtMs: OPENED + 60_000, available: ALL, questionNumber: 13 }));
    const now = planOpponentTurn(input({ available: ALL, questionNumber: 13 }));
    expect(later).toEqual(now.map((s) => ({ ...s, atMs: s.atMs + 60_000 })));
  });
});

describe('opponent boosters', () => {
  test('no boosters are planned when none are available', () => {
    expect(plans({ questionNumber: 15, hp: 10, combo: 5 }).every((plan) => plan.boosters.length === 0)).toBe(true);
  });

  test('at most one booster per question, always before the answer', () => {
    for (const overrides of [{ questionNumber: 1 }, { questionNumber: 5, combo: 3 }, { questionNumber: 13 }, { hp: 50 }]) {
      for (const plan of plans({ ...overrides, available: ALL, question: questionAt(23) })) {
        const regular = plan.boosters.filter((id) => id !== 'second-chance');
        expect(regular.length).toBeLessThanOrEqual(1);
        if (regular.length === 1) expect(plan.boosters).toEqual(regular);
        const booster = plan.steps.find((s) => s.type === 'booster' && s.boosterId !== 'second-chance');
        if (booster && plan.first) expect(booster.atMs).toBeLessThan(plan.first.atMs);
      }
    }
  });

  test('Mind Shield first when health is 60 or less, or from question 13', () => {
    const shielded = (overrides: Partial<OpponentPlanInput>) =>
      plans({ available: ALL, ...overrides }).map((plan) => plan.boosters[0] === 'mind-shield');
    expect(shielded({ hp: 60 }).every(Boolean)).toBe(true);
    expect(shielded({ questionNumber: 13 }).every(Boolean)).toBe(true);
    expect(shielded({ hp: 61, questionNumber: 12 }).some(Boolean)).toBe(false);
  });

  test('Double Damage only from question 5, and only on a question it knows', () => {
    expect(plans({ available: ['double-damage'], questionNumber: 4 }).some((plan) => plan.boosters.length > 0)).toBe(false);
    const sample = plans({ available: ['double-damage'], questionNumber: 5 });
    for (const plan of sample) {
      if (plan.boosters.includes('double-damage')) expect(plan.firstCorrect && plan.offset! <= 7000).toBe(true);
      if (plan.firstCorrect && plan.offset! < 5000) expect(plan.boosters).toEqual(['double-damage']);
      if (!plan.firstCorrect) expect(plan.boosters).toEqual([]);
    }
  });

  test('Extra Time only when its answer would otherwise come too late; it then answers before the new deadline', () => {
    const sample = plans({ available: ['extra-time'] });
    for (const plan of sample) {
      expect(plan.first).toBeDefined();
      const late = plan.offset! >= TIME;
      expect(plan.boosters).toEqual(late ? ['extra-time'] : []);
      expect(plan.offset).toBeLessThan(TIME + BATTLE_RULES.extraTimeMs);
    }
    expect(sample.some((plan) => plan.boosters.length > 0)).toBe(true);
  });

  test('50:50 only on hard questions it does not know; the guess avoids the removed options', () => {
    expect(plans({ available: ['50-50'], question: questionAt(13) }).some((plan) => plan.boosters.length > 0)).toBe(
      false,
    );
    const sample = plans({ available: ['50-50'], question: questionAt(23) });
    for (const plan of sample) {
      if (plan.boosters.length === 0) {
        expect(plan.firstCorrect).toBe(true);
        continue;
      }
      expect(plan.boosters).toEqual(['50-50']);
      const removed = fiftyFiftyRemoval(plan.input.seed, plan.input.questionKey, 'opponent', plan.input.question, 2);
      if (plan.first) expect(removed).not.toContain(plan.first.optionIndex);
    }
    const guesses = sample.filter((plan) => plan.boosters.length > 0 && plan.first);
    // Two options left: about half of the guesses are right.
    expect(fraction(guesses, (plan) => plan.firstCorrect)).toBeGreaterThan(0.35);
    expect(fraction(guesses, (plan) => plan.firstCorrect)).toBeLessThan(0.65);
  });

  test('Streak Saver only with a combo of 2 or more on a question it does not know', () => {
    expect(plans({ available: ['streak-saver'], combo: 1 }).some((plan) => plan.boosters.length > 0)).toBe(false);
    for (const plan of plans({ available: ['streak-saver'], combo: 2 })) {
      if (plan.boosters.length > 0) {
        expect(plan.boosters).toEqual(['streak-saver']);
        if (plan.first) expect(plan.offset).toBeGreaterThanOrEqual(5000);
      } else expect(plan.firstCorrect && plan.offset! <= 7000).toBe(true);
    }
  });

  test('priority: Extra Time over 50:50 over Streak Saver', () => {
    const hard = questionAt(23);
    for (const plan of plans({ available: ['extra-time', '50-50', 'streak-saver'], combo: 3, question: hard })) {
      if (plan.firstCorrect && plan.offset! < 5000) continue;
      if (plan.boosters[0] === 'extra-time') expect(plan.offset).toBeGreaterThanOrEqual(TIME);
      else if (!plan.firstCorrect || plan.offset! >= 5000) expect(['50-50', undefined]).toContain(plan.boosters[0]);
      expect(plan.boosters).not.toContain('streak-saver');
    }
    const medium = plans({ available: ['50-50', 'streak-saver'], combo: 3, question: questionAt(13) });
    expect(medium.some((plan) => plan.boosters[0] === 'streak-saver')).toBe(true);
    expect(medium.some((plan) => plan.boosters[0] === '50-50')).toBe(false);
  });
});

describe('final answers', () => {
  test('a wrong answer is final: the plan never retries, even with Second Chance listed', () => {
    for (const plan of plans()) expect(plan.steps.length).toBeLessThanOrEqual(1);
    for (const plan of plans({ available: ['second-chance'] })) {
      expect(plan.answers.length).toBeLessThanOrEqual(1);
      expect(plan.boosters).toEqual([]);
    }
  });
});
