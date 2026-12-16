import type { Question } from '../game/types/question';
import practice from './questions/practice.json';
import samples from './questions/samples.json';

/**
 * Questions that ship inside the app (docs/GAME_SCORING_AND_LEVELLING.md):
 * - Practice: 2 per level for levels 1-40 of every banked category, picked from the question banks
 *   by `node scripts/question-bank.mjs practice`. Online matches never use them, so the app holds
 *   no answers to online questions.
 * - Samples: Space and Technology, until their banks are written. These are also online.
 * Online matches draw from the full banks in the server's database; this list is only the
 * server's fallback when the database returns nothing.
 */
export const PRACTICE_QUESTIONS = practice as unknown as readonly Question[];
export const SAMPLE_QUESTIONS = samples as unknown as readonly Question[];
export const QUESTIONS: readonly Question[] = [...PRACTICE_QUESTIONS, ...SAMPLE_QUESTIONS];
