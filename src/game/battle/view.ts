import { getBooster } from '../../data/boosters';
import type { BoosterId } from '../types/booster';
import type { CategoryId } from '../types/match';
import type { QuestionTier } from '../types/question';
import { isBoosterUsed } from './boosters';
import { activationError } from './engine';
import { baseDamageFor, isOverdrive } from './rules';
import {
  otherSide,
  type AnswerOutcome,
  type BattleOutcome,
  type BattleState,
  type FighterState,
  type Resolution,
  type Side,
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
  /**
   * The bank question's id, for "Report question". Optional: a server from before it was added
   * leaves it out.
   */
  questionId?: string;
  /** 1-based position in the shared question order. */
  number: number;
  categoryId: CategoryId;
  /** The question's bank tier (Novice ... Legend). */
  difficulty: QuestionTier;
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
  /** Perspective side: 'player' is always the viewer, drawn on the left. */
  side: Side;
  /** The engine seat behind this fighter. */
  seat: Side;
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

function progressView(state: BattleState, seat: Side) {
  const cursor = state.cursors[seat];
  return {
    questionNumber: cursor.index + 1,
    answered: cursor.index + (cursor.turn.status === 'final' ? 1 : 0),
    done: cursor.done,
  };
}

function fighterView(state: BattleState, seat: Side, side: Side, hidden: readonly BoosterId[]): FighterView {
  const fighter = state.fighters[seat];
  const armed = { ...fighter.armed };
  for (const key of Object.keys(ARMED_BY) as (keyof typeof ARMED_BY)[]) {
    if (hidden.includes(ARMED_BY[key])) armed[key] = false;
  }
  return {
    side,
    seat,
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
    progress: progressView(state, seat),
  };
}

/**
 * Maps an engine seat to the viewer's perspective: the viewer is always 'player' (left) and the
 * rival always 'opponent' (right), whichever seat the viewer holds.
 */
export function perspectiveSide(seat: Side, me: Side): Side {
  return seat === me ? 'player' : 'opponent';
}

function perspectiveEvent(event: Resolution, me: Side): Resolution {
  return {
    ...event,
    side: perspectiveSide(event.side, me),
    result: { ...event.result },
    hit: event.hit ? { ...event.hit, attacker: perspectiveSide(event.hit.attacker, me) } : null,
  };
}

export function perspectiveOutcome(outcome: BattleOutcome | null, me: Side): BattleOutcome | null {
  return outcome && { ...outcome, winner: outcome.winner === null ? null : perspectiveSide(outcome.winner, me) };
}

/**
 * One seat's perspective of the battle at `nowMs`. The view's `player` is always `me` and its
 * `opponent` the other seat, so every viewer sees their own Brawler on the left; events, hits and
 * the outcome are mapped to that perspective. It never includes the correct option before the
 * viewer's own answer is final, the rival's choices, its plan, or a booster the rival used on a
 * question it is still answering. It is the per-player filter for local and online play.
 */
export function selectBattleView(state: BattleState, nowMs: number, me: Side = 'player'): BattleView {
  const live = state.phase === 'live';
  const rivalSeat = otherSide(me);
  const own = state.cursors[me];
  const rival = state.cursors[rivalSeat].turn;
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
      questionId: turn.question.id,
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

  const player = state.fighters[me];
  const canAct = question !== null && question.status === 'answering' && question.remainingMs > 0;

  return {
    phase: state.phase,
    questionCount: state.rules.questionCount,
    questionNumber: own.index + 1,
    categoryId: own.turn.question.categoryId,
    player: fighterView(state, me, 'player', []),
    opponent: fighterView(state, rivalSeat, 'opponent', hiddenOpponent),
    question,
    waiting: live && own.done,
    events: state.log.map((event) => perspectiveEvent(event, me)),
    boosters: player.boosterIds.map((id) => {
      const booster = getBooster(id);
      const armedKey = (Object.keys(ARMED_BY) as (keyof typeof ARMED_BY)[]).find((key) => ARMED_BY[key] === id);
      return {
        id,
        name: booster.name,
        effect: booster.effect,
        used: isBoosterUsed(player, id),
        armed: armedKey ? player.armed[armedKey] : false,
        canActivate: canAct && activationError(state, me, id) === null,
      };
    }),
    outcome: perspectiveOutcome(state.outcome, me),
  };
}
