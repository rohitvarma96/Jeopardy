import { describe, expect, test } from '@jest/globals';

import { CATEGORY_IDS } from '../../src/data/categories';
import { QUESTIONS } from '../../src/data/questions';
import {
  BATTLE_RULES,
  buildMatchQuestions,
  createBattle,
  matchQuestion,
  prepareQuestion,
} from '../../src/game/battle';
import type { CategoryId } from '../../src/game/types/match';
import { makeSetup } from './helpers';

const CATEGORIES: CategoryId[] = ['science', 'sports', 'history', 'space', 'music'];
const byId = new Map(QUESTIONS.map((question) => [question.id, question]));
const firstFifteen = (seed: number) =>
  Array.from({ length: BATTLE_RULES.questionCount }, (_, index) => matchQuestion(buildMatchQuestions(seed, CATEGORIES), seed, index));

describe('question fixtures', () => {
  test('8 questions per category (3 easy, 3 medium, 2 hard) with unique ids and 4 distinct options', () => {
    expect(QUESTIONS).toHaveLength(CATEGORY_IDS.length * 8);
    expect(new Set(QUESTIONS.map((question) => question.id)).size).toBe(QUESTIONS.length);
    for (const categoryId of CATEGORY_IDS) {
      const inCategory = QUESTIONS.filter((question) => question.categoryId === categoryId);
      const count = (difficulty: string) => inCategory.filter((question) => question.difficulty === difficulty).length;
      expect([count('easy'), count('medium'), count('hard')]).toEqual([3, 3, 2]);
    }
    for (const question of QUESTIONS) {
      expect(new Set([question.answer, ...question.incorrect]).size).toBe(4);
      expect(question.prompt.trim()).not.toBe('');
    }
  });
});

describe('match question order', () => {
  test.each([1, 2, 3, 77, -5, 123_456])('seed %p: 15 distinct questions, all from the five drafted categories', (seed) => {
    const questions = firstFifteen(seed);
    expect(new Set(questions.map((question) => question.id)).size).toBe(15);
    expect(questions.every((question) => CATEGORIES.includes(question.categoryId))).toBe(true);
  });

  test('banned and unused categories never enter the order', () => {
    const pool = buildMatchQuestions(4, CATEGORIES);
    expect(pool).toHaveLength(CATEGORIES.length * 8);
    expect(pool.some((question) => question.categoryId === 'geography')).toBe(false);
  });

  test('options are a permutation of the answer and the incorrect options; correctIndex marks the answer', () => {
    const positions = new Set<number>();
    for (let seed = 1; seed <= 20; seed++) {
      for (const prepared of firstFifteen(seed)) {
        const source = byId.get(prepared.id)!;
        expect([...prepared.options].sort()).toEqual([source.answer, ...source.incorrect].sort());
        expect(prepared.options[prepared.correctIndex]).toBe(source.answer);
        positions.add(prepared.correctIndex);
      }
    }
    expect([...positions].sort()).toEqual([0, 1, 2, 3]);
  });

  test('the order is deterministic per seed and differs between seeds', () => {
    expect(firstFifteen(9)).toEqual(firstFifteen(9));
    const orders = new Set(Array.from({ length: 10 }, (_, seed) => firstFifteen(seed + 1).map((question) => question.id).join()));
    expect(orders.size).toBeGreaterThan(1);
    expect(prepareQuestion(QUESTIONS[0], 5)).toEqual(prepareQuestion(QUESTIONS[0], 5));
  });

  test('a small pool repeats with a fresh option order', () => {
    const bank = QUESTIONS.filter((question) => question.difficulty === 'hard');
    const pool = buildMatchQuestions(6, CATEGORIES, bank);
    expect(pool).toHaveLength(10);
    const first = matchQuestion(pool, 6, 0);
    const repeats = [0, 10, 20, 30].map((index) => matchQuestion(pool, 6, index));
    expect(repeats.every((question) => question.id === first.id)).toBe(true);
    expect(new Set(repeats.map((question) => question.options.join())).size).toBeGreaterThan(1);
  });

  test('a drafted category without questions is rejected', () => {
    const bank = QUESTIONS.filter((question) => question.categoryId !== 'music');
    expect(() => buildMatchQuestions(1, CATEGORIES, bank)).toThrow('No questions available for music.');
    expect(() => createBattle(makeSetup(), 0, { bank })).toThrow('No questions available for music.');
  });
});
