import { QUESTIONS } from '../../data/questions';
import { hashSeed, seededShuffle } from '../random';
import type { CategoryId } from '../types/match';
import { tierOf, type PreparedQuestion, type Question } from '../types/question';
import type { MatchQuestions } from './types';

/**
 * The difficulty ramp (docs/GAME_SCORING_AND_LEVELLING.md): every match climbs from bank level
 * `fromLevel` on question 1 to `toLevel` on the last question, in even steps, whoever is playing.
 * Players' levels never change it. 1-40 runs Novice to Master, half a tier per question; the
 * Grandmaster and Legend tiers (41-50) are kept for later modes.
 */
export type QuestionRamp = { fromLevel: number; toLevel: number };
export const QUESTION_RAMP: QuestionRamp = { fromLevel: 1, toLevel: 40 };
export const MATCH_QUESTION_COUNT = 15;

/** One position in a match: which category it asks and the bank levels it draws from. */
export type QuestionSlot = { index: number; categoryId: CategoryId; minLevel: number; maxLevel: number };

/** The bank levels question `index` (0-based) of `count` draws from: a contiguous band on the ramp. */
export function rampBand(index: number, count = MATCH_QUESTION_COUNT, ramp = QUESTION_RAMP) {
  const span = ramp.toLevel - ramp.fromLevel + 1;
  const minLevel = ramp.fromLevel + Math.floor((index * span) / count);
  const maxLevel = Math.max(minLevel, ramp.fromLevel + Math.floor(((index + 1) * span) / count) - 1);
  return { minLevel, maxLevel };
}

/**
 * Which category each question asks. The match runs in rounds of one question per category (with
 * five categories and 15 questions: questions 1-5, 6-10 and 11-15), each round in a seeded order,
 * so every category gets an easy, a middle and a hard question.
 */
export function matchSlots(
  seed: number,
  categoryIds: readonly CategoryId[],
  count = MATCH_QUESTION_COUNT,
  ramp = QUESTION_RAMP,
): QuestionSlot[] {
  if (categoryIds.length === 0) throw new Error('A battle needs at least one question category.');
  const order: CategoryId[] = [];
  for (let round = 0; order.length < count; round++) order.push(...seededShuffle(categoryIds, hashSeed(seed, 'question-round', round)));
  return order.slice(0, count).map((categoryId, index) => ({ index, categoryId, ...rampBand(index, count, ramp) }));
}

/** Answers compared loosely ("Mount Vesuvius" and "mount vesuvius" match), to keep a fact out of a match twice. */
export function answerKey(answer: string): string {
  const key = answer.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
  return key || answer.toLowerCase();
}

/** A text as plain words (accents dropped, lower case), padded with spaces for whole-word search. */
const plainWords = (text: string) =>
  ` ${text.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()} `;

/**
 * The facts a match already asks, so every question adds a new one: no question twice, no answer
 * twice, and no two questions where one names the other's answer ("Which city is home to the
 * Colosseum?" with "Which amphitheatre in Rome...?"), since one would give the other away.
 */
export class MatchFacts {
  private readonly ids = new Set<string>();
  private readonly answers = new Set<string>();
  private readonly answerWords: string[] = [];
  private readonly prompts: string[] = [];

  add(question: Pick<Question, 'id' | 'prompt' | 'answer'>) {
    this.ids.add(question.id);
    this.answers.add(answerKey(question.answer));
    const answer = plainWords(question.answer);
    if (answer.replace(/ /g, '').length > 3) this.answerWords.push(answer); // "Io", "Two": too short to tell
    this.prompts.push(plainWords(question.prompt));
  }

  /** 0: a new fact. 1: it and a question already in the match name each other's answer. 2: same answer. 3: same question. */
  clash(question: Pick<Question, 'id' | 'prompt' | 'answer'>): number {
    if (this.ids.has(question.id)) return 3;
    if (this.answers.has(answerKey(question.answer))) return 2;
    const answer = plainWords(question.answer);
    const prompt = plainWords(question.prompt);
    const named = (answer.replace(/ /g, '').length > 3 && this.prompts.some((earlier) => earlier.includes(answer)))
      || this.answerWords.some((earlier) => prompt.includes(earlier));
    return named ? 1 : 0;
  }
}

/** How far a level sits outside a slot's band (0 inside it). */
export const levelDistance = (level: number, slot: Pick<QuestionSlot, 'minLevel' | 'maxLevel'>) =>
  level < slot.minLevel ? slot.minLevel - level : level > slot.maxLevel ? level - slot.maxLevel : 0;

export type BuildQuestionsOptions = {
  count?: number;
  ramp?: QuestionRamp;
  /**
   * Question ids to avoid (already seen), used only when something unseen fits. With the time each
   * was seen (a map), a repeat is the one seen longest ago, as online.
   */
  seen?: ReadonlySet<string> | ReadonlyMap<string, number>;
};

/**
 * The match's questions in order, one per slot, from a local bank (practice, or the server's
 * fallback). For each slot, in order of preference: a new fact for this match (MatchFacts); not
 * seen; inside the slot's level band, else the nearest level; seen longest ago; then a seeded
 * tiebreak. The same order as the server's picker (server/src/questions/picker.ts).
 */
export function buildMatchQuestions(
  seed: number,
  categoryIds: readonly CategoryId[],
  bank: readonly Question[] = QUESTIONS,
  options: BuildQuestionsOptions = {},
): MatchQuestions {
  const slots = matchSlots(seed, categoryIds, options.count ?? MATCH_QUESTION_COUNT, options.ramp ?? QUESTION_RAMP);
  const byCategory = new Map<CategoryId, Question[]>();
  for (const question of bank) {
    if (categoryIds.includes(question.categoryId)) byCategory.set(question.categoryId, [...(byCategory.get(question.categoryId) ?? []), question]);
  }
  for (const categoryId of categoryIds) {
    if (!byCategory.has(categoryId)) throw new Error(`No questions available for ${categoryId}.`);
  }
  const seen = options.seen ?? new Set<string>();
  const seenAt = (id: string) => (seen instanceof Map ? seen.get(id) ?? 0 : 0);
  const facts = new MatchFacts();
  return slots.map((slot) => {
    const rank = (question: Question) => [
      facts.clash(question),
      seen.has(question.id) ? 1 : 0,
      levelDistance(question.level, slot),
      seenAt(question.id),
      hashSeed(seed, 'pick', slot.index, question.id),
    ];
    let best: Question | null = null;
    let bestRank: number[] = [];
    for (const question of byCategory.get(slot.categoryId)!) {
      const candidate = rank(question);
      if (!best || isBefore(candidate, bestRank)) {
        best = question;
        bestRank = candidate;
      }
    }
    facts.add(best!);
    return best!;
  });
}

function isBefore(a: readonly number[], b: readonly number[]) {
  for (let at = 0; at < a.length; at++) if (a[at] !== b[at]) return a[at] < b[at];
  return false;
}

export function prepareQuestion(question: Question, seed: number): PreparedQuestion {
  const options = seededShuffle([question.answer, ...question.incorrect], seed);
  return {
    id: question.id,
    categoryId: question.categoryId,
    level: question.level,
    difficulty: tierOf(question.level),
    prompt: question.prompt,
    options,
    correctIndex: options.indexOf(question.answer),
  };
}

/** Question `index` of the match, with a seeded option order. A short list repeats from the start. */
export function matchQuestion(questions: MatchQuestions, seed: number, index: number): PreparedQuestion {
  return prepareQuestion(questions[index % questions.length], hashSeed(seed, 'question', index));
}
