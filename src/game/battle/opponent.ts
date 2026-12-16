import { createRng, hashSeed } from '../random';
import type { BoosterId } from '../types/booster';
import { tierNumber, type PreparedQuestion } from '../types/question';
import { fiftyFiftyRemoval } from './boosters';
import type { BattleRules } from './rules';
import type { AiStep } from './types';

/**
 * Share of players who know a question at each bank tier, Novice to Legend: the targets the
 * question banks were written to (docs/Question Bank/GENERATION_PROMPT.md).
 */
export const TIER_KNOW = [0.9, 0.8, 0.7, 0.6, 0.5, 0.4, 0.3, 0.2, 0.1, 0.05] as const;
/** Bank level 21 (Skilled) onward counts as hard for the opponent's 50:50. */
const HARD_FROM_LEVEL = 21;
const MIN_RESPONSE_MS = 500;
/**
 * The opponent's skill from its player level. Level 3 plays like a typical player; each level above
 * adds 3% knowledge and answers 0.25 s faster, up to level 10 (player levels have no ceiling, so an
 * uncapped bonus would make high-level bots unbeatable).
 */
const skill = (level: number) => Math.min(10, Math.max(1, level));

export function knowProbability(questionLevel: number, level: number): number {
  return Math.min(0.95, Math.max(0.05, TIER_KNOW[tierNumber(questionLevel) - 1] + (skill(level) - 3) * 0.03));
}

/** Public information only: never the user's answer, choice timing or boosters. */
export type OpponentPlanInput = {
  rules: BattleRules;
  seed: number;
  questionKey: string;
  questionNumber: number;
  openedAtMs: number;
  timeMs: number;
  question: PreparedQuestion;
  level: number;
  hp: number;
  combo: number;
  /** Equipped boosters the opponent has not used yet. */
  available: readonly BoosterId[];
};

/**
 * Deterministic mock-opponent plan for one question, fixed when the question opens.
 * All random draws happen up front so the sequence never depends on the branch taken.
 */
export function planOpponentTurn(input: OpponentPlanInput): AiStep[] {
  const { rules, question, timeMs } = input;
  const rng = createRng(hashSeed(input.seed, input.questionKey, 'opponent-plan'));
  const [knowRoll, responseRoll, boosterRoll, guessRoll] = Array.from({ length: 4 }, rng);

  const knows = knowRoll < knowProbability(question.level, input.level);
  const responseMs = knows
    ? Math.max(MIN_RESPONSE_MS, Math.round(2000 + responseRoll * 5000 - (skill(input.level) - 3) * 250))
    : Math.round(5000 + responseRoll * 10000);
  const has = (id: BoosterId) => input.available.includes(id);

  let booster: BoosterId | null = null;
  if (has('mind-shield') && (input.hp <= 60 || input.questionNumber >= 13)) booster = 'mind-shield';
  else if (has('double-damage') && knows && input.questionNumber >= 5) booster = 'double-damage';
  else if (has('extra-time') && responseMs >= timeMs && responseMs < timeMs + rules.extraTimeMs) booster = 'extra-time';
  else if (has('50-50') && !knows && question.level >= HARD_FROM_LEVEL) booster = '50-50';
  else if (has('streak-saver') && !knows && input.combo >= 2) booster = 'streak-saver';

  const at = (offsetMs: number) => input.openedAtMs + offsetMs;
  const steps: AiStep[] = [];
  if (booster) {
    steps.push({ atMs: at(Math.min(600 + Math.round(boosterRoll * 1000), responseMs - 100)), type: 'booster', boosterId: booster });
  }

  const deadline = timeMs + (booster === 'extra-time' ? rules.extraTimeMs : 0);
  if (responseMs >= deadline) return steps;

  const removed =
    booster === '50-50'
      ? fiftyFiftyRemoval(input.seed, input.questionKey, 'opponent', question, rules.fiftyFiftyRemoves)
      : [];
  const visible = question.options.map((_, index) => index).filter((index) => !removed.includes(index));
  const choice = knows ? question.correctIndex : visible[Math.floor(guessRoll * visible.length)];
  steps.push({ atMs: at(responseMs), type: 'answer', optionIndex: choice });

  return steps;
}
