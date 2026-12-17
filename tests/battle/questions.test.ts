import { describe, expect, test } from '@jest/globals';

import { CATEGORY_IDS } from '../../src/data/categories';
import { PRACTICE_QUESTIONS, QUESTIONS, SAMPLE_QUESTIONS } from '../../src/data/questions';
import {
  answerKey,
  BATTLE_RULES,
  buildMatchQuestions,
  createBattle,
  MatchFacts,
  matchQuestion,
  matchSlots,
  prepareQuestion,
  QUESTION_RAMP,
  rampBand,
} from '../../src/game/battle';
import type { CategoryId } from '../../src/game/types/match';
import { tierOf, type Question } from '../../src/game/types/question';
import { makeSetup } from './helpers';

const CATEGORIES: CategoryId[] = ['science', 'sports', 'history', 'space', 'music'];
/** Five categories with full banks: every slot's band has questions. */
const BANKED: CategoryId[] = ['science', 'literature', 'art', 'geography', 'movies-tv'];
const byId = new Map(QUESTIONS.map((question) => [question.id, question]));
const firstFifteen = (seed: number, categories = CATEGORIES) => {
  const questions = buildMatchQuestions(seed, categories);
  return Array.from({ length: BATTLE_RULES.questionCount }, (_, index) => matchQuestion(questions, seed, index));
};

describe('questions inside the app', () => {
  test('practice: 2 per level, levels 1-40, for each of the 8 banked categories; samples: 8 each for Space and Technology', () => {
    const banked = CATEGORY_IDS.filter((id) => id !== 'space' && id !== 'technology');
    expect(banked).toHaveLength(8);
    for (const categoryId of banked) {
      const inCategory = PRACTICE_QUESTIONS.filter((question) => question.categoryId === categoryId);
      expect(inCategory).toHaveLength(80);
      for (let level = 1; level <= 40; level++) expect(inCategory.filter((question) => question.level === level)).toHaveLength(2);
    }
    for (const categoryId of ['space', 'technology'] as const) {
      expect(SAMPLE_QUESTIONS.filter((question) => question.categoryId === categoryId)).toHaveLength(8);
    }
    expect(QUESTIONS).toHaveLength(PRACTICE_QUESTIONS.length + SAMPLE_QUESTIONS.length);
  });

  test('every question is well formed: unique id, known category, level 1-50, a prompt and 4 distinct options', () => {
    expect(new Set(QUESTIONS.map((question) => question.id)).size).toBe(QUESTIONS.length);
    for (const question of QUESTIONS) {
      expect(CATEGORY_IDS).toContain(question.categoryId);
      expect(Number.isInteger(question.level) && question.level >= 1 && question.level <= 50).toBe(true);
      expect(question.prompt.trim()).not.toBe('');
      expect(question.incorrect).toHaveLength(3);
      expect(new Set([question.answer, ...question.incorrect]).size).toBe(4);
    }
  });
});

describe('the difficulty ramp', () => {
  test('15 questions climb from bank level 1 to 40 in contiguous bands, Novice to Master', () => {
    expect(QUESTION_RAMP).toEqual({ fromLevel: 1, toLevel: 40 });
    const bands = Array.from({ length: 15 }, (_, index) => rampBand(index));
    expect(bands[0]).toEqual({ minLevel: 1, maxLevel: 2 });
    expect(bands[1]).toEqual({ minLevel: 3, maxLevel: 5 });
    expect(bands[14]).toEqual({ minLevel: 38, maxLevel: 40 });
    bands.forEach((band, index) => {
      expect(band.maxLevel).toBeGreaterThanOrEqual(band.minLevel);
      if (index > 0) expect(band.minLevel).toBe(bands[index - 1].maxLevel + 1);
    });
    // Half a tier per question: questions 1-2 start in Novice, 3-4 Beginner ... 13-14 Expert, 15 Master.
    expect(bands.map((band) => tierOf(band.minLevel))).toEqual([
      'Novice', 'Novice', 'Beginner', 'Beginner', 'Apprentice', 'Apprentice', 'Intermediate', 'Intermediate',
      'Skilled', 'Skilled', 'Advanced', 'Advanced', 'Expert', 'Expert', 'Master',
    ]);
  });

  test('each category asks one question in each third of the match (1-5, 6-10, 11-15)', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const slots = matchSlots(seed, CATEGORIES);
      expect(slots).toHaveLength(15);
      for (const round of [0, 1, 2]) {
        expect(slots.slice(round * 5, round * 5 + 5).map((slot) => slot.categoryId).sort()).toEqual([...CATEGORIES].sort());
      }
    }
  });

  test('banked categories: every question sits in its slot band, so difficulty only rises', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const questions = buildMatchQuestions(seed, BANKED);
      const slots = matchSlots(seed, BANKED);
      questions.forEach((question, index) => {
        expect(question.categoryId).toBe(slots[index].categoryId);
        expect(question.level).toBeGreaterThanOrEqual(slots[index].minLevel);
        expect(question.level).toBeLessThanOrEqual(slots[index].maxLevel);
        if (index > 0) expect(question.level).toBeGreaterThanOrEqual(questions[index - 1].level);
      });
    }
  });

  test('a sample category takes the nearest level it has', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const slots = matchSlots(seed, CATEGORIES);
      const questions = buildMatchQuestions(seed, CATEGORIES);
      const lastSpace = slots.filter((slot) => slot.categoryId === 'space').at(-1)!;
      // Space samples stop at level 27; the last third gets one of its two hardest (levels 22 and 27).
      expect(lastSpace.minLevel).toBeGreaterThanOrEqual(27);
      expect(['spa-h1', 'spa-h2']).toContain(questions[lastSpace.index].id);
    }
  });
});

describe('match question order', () => {
  test.each([1, 2, 3, 77, -5, 123_456])('seed %p: 15 distinct questions and 15 distinct answers, all from the five drafted categories', (seed) => {
    const questions = firstFifteen(seed);
    expect(new Set(questions.map((question) => question.id)).size).toBe(15);
    expect(new Set(questions.map((question) => answerKey(question.options[question.correctIndex]))).size).toBe(15);
    expect(questions.every((question) => CATEGORIES.includes(question.categoryId))).toBe(true);
  });

  test('MatchFacts: a question clashes with one already in the match by id, by answer, or by naming its answer', () => {
    const facts = new MatchFacts();
    facts.add({ id: 'colosseum-city', prompt: 'Which city is home to the Colosseum?', answer: 'Rome' });
    facts.add({ id: 'io', prompt: 'Which moon of Jupiter has the most volcanoes?', answer: 'Io' });
    expect(facts.clash({ id: 'colosseum-city', prompt: 'Which city is home to the Colosseum?', answer: 'Rome' })).toBe(3);
    expect(facts.clash({ id: 'italy', prompt: 'What is the capital of Italy?', answer: 'ROME' })).toBe(2);
    // An earlier question names its answer, or it names an earlier answer: one would give the other away.
    expect(facts.clash({ id: 'amphitheatre', prompt: 'Which amphitheatre in Rome held gladiator fights?', answer: 'Colosseum' })).toBe(1);
    expect(facts.clash({ id: 'tiber', prompt: 'Which river flows through Rome?', answer: 'Tiber' })).toBe(1);
    expect(facts.clash({ id: 'largest', prompt: 'Which is the largest planet?', answer: 'JUPITER' })).toBe(1);
    // Whole words only, and answers of 3 letters or fewer are too short to tell.
    expect(facts.clash({ id: 'romeo', prompt: 'Who wrote Romeo and Juliet?', answer: 'William Shakespeare' })).toBe(0);
    expect(facts.clash({ id: 'io-opera', prompt: 'Which Io opera did Handel never finish?', answer: 'Semele' })).toBe(0);
  });

  test('over many matches, no question names the answer of another question in the same match', () => {
    const words = (text: string) => ` ${text.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()} `;
    for (let seed = 1; seed <= 60; seed++) {
      const questions = buildMatchQuestions(seed, BANKED);
      for (const asked of questions) {
        for (const other of questions) {
          const answer = words(other.answer);
          if (other === asked || answer.replace(/ /g, '').length <= 3) continue;
          expect(words(asked.prompt).includes(answer) ? `${asked.id} names ${other.id}'s answer` : null).toBeNull();
        }
      }
    }
  });

  test('questions already seen are skipped while unseen ones fit', () => {
    const first = buildMatchQuestions(8, BANKED);
    const again = buildMatchQuestions(8, BANKED, QUESTIONS, { seen: new Set(first.map((question) => question.id)) });
    expect(again.filter((question) => first.some((seen) => seen.id === question.id))).toEqual([]);
  });

  test('options are a permutation of the answer and the incorrect options; correctIndex marks the answer', () => {
    const positions = new Set<number>();
    for (let seed = 1; seed <= 20; seed++) {
      for (const prepared of firstFifteen(seed)) {
        const source = byId.get(prepared.id)!;
        expect([...prepared.options].sort()).toEqual([source.answer, ...source.incorrect].sort());
        expect(prepared.options[prepared.correctIndex]).toBe(source.answer);
        expect(prepared.difficulty).toBe(tierOf(source.level));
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

  test('a short list repeats with a fresh option order', () => {
    const short: Question[] = QUESTIONS.filter((question) => question.categoryId === 'space').slice(0, 2);
    const first = matchQuestion(short, 6, 0);
    const repeats = [0, 2, 4, 6].map((index) => matchQuestion(short, 6, index));
    expect(repeats.every((question) => question.id === first.id)).toBe(true);
    expect(new Set(repeats.map((question) => question.options.join())).size).toBeGreaterThan(1);
  });

  test('a drafted category without questions is rejected', () => {
    const bank = QUESTIONS.filter((question) => question.categoryId !== 'music');
    expect(() => buildMatchQuestions(1, CATEGORIES, bank)).toThrow('No questions available for music.');
    expect(() => createBattle(makeSetup(), 0, { bank })).toThrow('No questions available for music.');
  });

  test('a battle plays questions picked elsewhere (the server) in their order, and rejects ones off its categories', () => {
    const setup = makeSetup();
    const picked = buildMatchQuestions(99, setup.categoryIds).slice().reverse();
    const battle = createBattle(setup, 0, { questions: picked });
    expect(battle.questions.map((question) => question.id)).toEqual(picked.map((question) => question.id));
    expect(battle.cursors.player.turn.question.id).toBe(picked[0].id);
    const foreign = QUESTIONS.find((question) => !setup.categoryIds.includes(question.categoryId))!;
    expect(() => createBattle(setup, 0, { questions: [foreign] })).toThrow("A battle's questions must come from its categories.");
  });
});
