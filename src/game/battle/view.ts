import { getBooster } from '../../data/boosters';
import type { BoosterId } from '../types/booster';
import type { CategoryId } from '../types/match';
import type { Difficulty } from '../types/question';
import { isBoosterUsed } from './boosters';
import { activationError } from './engine';
import { baseDamageFor, isOverdrive } from './rules';
import type {
  AnswerOutcome,
  BattleOutcome,
  BattleState,
  FighterState,
  Resolution,
  Side,
} from './types';

export type OptionView = {
  index: number;
  label: string;
  text: string;
  removed: boolean;
  selected: boolean;
  /** Known only once this side's answer (or timeout) is final. */
  correct: boolean | null;
};

export type QuestionView = {
  key: string;
  /** 1-based position in the shared question order. */
  number: number;
  categoryId: CategoryId;
  difficulty: Difficulty;
  prompt: string;
  options: OptionView[];
  timeMs: number;
  /** The user's own window, including their Extra Time. */
  totalMs: number;
  remainingMs: number;
  /**
   * 'answered' = the user's answer (or timeout) is final. The outcome and the correct option show
   * until the next question opens.
   */
  status: 'answering' | 'answered';
  outcome: AnswerOutcome | null;
  correctIndex: number | null;
  boosterUsed: BoosterId | null;
  /** Tier base damage of a correct answer here, before Double Damage, speed and passives. */
  baseDamage: number;
  /** The final damage tier (question 11 onward with the default rules). */
  overdrive: boolean;
};

export type ProgressView = {
  /** 1-based number of the question the side is on, or last finished. */
  questionNumber: number;
  /** Questions the side has finished. */
  answered: number;
  /** Final on the last question. */
  done: boolean;
};

export type BoosterOptionView = {
  id: BoosterId;
  name: string;
  effect: string;
  used: boolean;
  armed: boolean;
  canActivate: boolean;
};

export type FighterView = Pick<FighterState, 'name' | 'fighterId' | 'level' | 'hp' | 'combo' | 'bestCombo' | 'stats'> & {
  side: Side;
  maxHp: number;
  boosterIds: readonly BoosterId[];
  usedBoosterIds: BoosterId[];
  armed: FighterState['armed'];
  progress: ProgressView;
};

export type BattleView = {
  phase: BattleState['phase'];
  questionCount: number;
  /** The user's own question number. */
  questionNumber: number;
  categoryId: CategoryId | null;
  player: FighterView;
  opponent: FighterView;
  /** The user's question; `null` once the match is over. */
  question: QuestionView | null;
  /** The user finished the last question while the rival is still answering. */
  waiting: boolean;
  /** Every published per-side result and attack, oldest first. */
  events: Resolution[];
  boosters: BoosterOptionView[];
  outcome: BattleOutcome | null;
};

const LABELS = ['A', 'B', 'C', 'D', 'E', 'F'];
const ARMED_BY: Record<keyof FighterState['armed'], BoosterId> = {
  doubleDamage: 'double-damage',
  mindShield: 'mind-shield',
  streakSaver: 'streak-saver',
};

function progressView(state: BattleState, side: Side) {
  const cursor = state.cursors[side];
  return {
    questionNumber: cursor.index + 1,
    answered: cursor.index + (cursor.turn.status === 'final' ? 1 : 0),
    done: cursor.done,
  };
}

function fighterView(state: BattleState, side: Side, hidden: readonly BoosterId[]): FighterView {
  const fighter = state.fighters[side];
  const armed = { ...fighter.armed };
  for (const key of Object.keys(ARMED_BY) as (keyof typeof ARMED_BY)[]) {
    if (hidden.includes(ARMED_BY[key])) armed[key] = false;
  }
  return {
    side,
    name: fighter.name,
    fighterId: fighter.fighterId,
    level: fighter.level,
    hp: fighter.hp,
    maxHp: state.rules.startingHp,
    combo: fighter.combo,
    bestCombo: fighter.bestCombo,
    stats: { ...fighter.stats },
    boosterIds: [...fighter.boosterIds],
    usedBoosterIds: fighter.boostersUsed.map((use) => use.boosterId).filter((id) => !hidden.includes(id)),
    armed,
    progress: progressView(state, side),
  };
}

/**
 * The user's perspective of the battle at `nowMs`. Never includes the correct option before the
 * user's own answer is final, the opponent's choices, its plan, or a booster the opponent used on
 * a question it is still answering.
 */
export function selectBattleView(state: BattleState, nowMs: number): BattleView {
  const live = state.phase === 'live';
  const own = state.cursors.player;
  const rival = state.cursors.opponent.turn;
  const hiddenOpponent = rival.status === 'answering' && rival.booster ? [rival.booster] : [];

  let question: QuestionView | null = null;
  if (live) {
    const turn = own.turn;
    const final = turn.status === 'final';
    const selected = turn.attempts[turn.attempts.length - 1]?.optionIndex ?? null;
    const correctIndex = final ? turn.question.correctIndex : null;
    const number = own.index + 1;
    question = {
      key: turn.key,
      number,
      categoryId: turn.question.categoryId,
      difficulty: turn.question.difficulty,
      prompt: turn.question.prompt,
      options: turn.question.options.map((text, index) => ({
        index,
        label: LABELS[index] ?? String(index + 1),
        text,
        removed: turn.removed.includes(index),
        selected: selected === index,
        correct: correctIndex === null ? null : index === correctIndex,
      })),
      timeMs: turn.timeMs,
      totalMs: turn.deadlineMs - turn.openedAtMs,
      remainingMs: final ? 0 : Math.max(0, turn.deadlineMs - nowMs),
      status: final ? 'answered' : 'answering',
      outcome: turn.outcome,
      correctIndex,
      boosterUsed: turn.booster,
      baseDamage: baseDamageFor(state.rules, number),
      overdrive: isOverdrive(state.rules, number),
    };
  }

  const player = state.fighters.player;
  const canAct = question !== null && question.status === 'answering' && question.remainingMs > 0;

  return {
    phase: state.phase,
    questionCount: state.rules.questionCount,
    questionNumber: own.index + 1,
    categoryId: own.turn.question.categoryId,
    player: fighterView(state, 'player', []),
    opponent: fighterView(state, 'opponent', hiddenOpponent),
    question,
    waiting: live && own.done,
    events: state.log.map((event) => ({ ...event, result: { ...event.result }, hit: event.hit ? { ...event.hit } : null })),
    boosters: player.boosterIds.map((id) => {
      const booster = getBooster(id);
      const armedKey = (Object.keys(ARMED_BY) as (keyof typeof ARMED_BY)[]).find((key) => ARMED_BY[key] === id);
      return {
        id,
        name: booster.name,
        effect: booster.effect,
        used: isBoosterUsed(player, id),
        armed: armedKey ? player.armed[armedKey] : false,
        canActivate: canAct && activationError(state, 'player', id) === null,
      };
    }),
    outcome: state.outcome,
  };
}
