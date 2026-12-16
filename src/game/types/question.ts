import type { CategoryId } from './match';

/**
 * The question bank's ten difficulty tiers, five levels each (level 1-5 Novice ... 46-50 Legend).
 * See docs/GAME_SCORING_AND_LEVELLING.md and docs/Question Bank/GENERATION_PROMPT.md.
 */
export const QUESTION_TIERS = [
  'Novice', 'Beginner', 'Apprentice', 'Intermediate', 'Skilled',
  'Advanced', 'Expert', 'Master', 'Grandmaster', 'Legend',
] as const;
export type QuestionTier = (typeof QUESTION_TIERS)[number];

export const MIN_QUESTION_LEVEL = 1;
export const MAX_QUESTION_LEVEL = 50;
export const LEVELS_PER_TIER = 5;

/** 1-based tier number (1 Novice ... 10 Legend) of a question level 1-50. */
export function tierNumber(level: number): number {
  const clamped = Math.min(MAX_QUESTION_LEVEL, Math.max(MIN_QUESTION_LEVEL, Math.round(level)));
  return Math.ceil(clamped / LEVELS_PER_TIER);
}

export const tierOf = (level: number): QuestionTier => QUESTION_TIERS[tierNumber(level) - 1];

/** Stored form: the correct answer is kept apart and options are shuffled per match. */
export type Question = {
  id: string;
  categoryId: CategoryId;
  /** Bank difficulty level, 1 (easiest) to 50 (hardest). */
  level: number;
  prompt: string;
  answer: string;
  incorrect: readonly [string, string, string];
};

/** A question as presented in one match: shuffled options and the resulting correct index. */
export type PreparedQuestion = {
  id: string;
  categoryId: CategoryId;
  level: number;
  /** The tier name of `level`, shown on the question card ("Science · Apprentice"). */
  difficulty: QuestionTier;
  prompt: string;
  options: readonly string[];
  correctIndex: number;
};
