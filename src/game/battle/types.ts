import type { BoosterId, BoosterLoadout } from '../types/booster';
import type { FighterId } from '../types/fighter';
import type { CategoryId } from '../types/match';
import type { PreparedQuestion, Question } from '../types/question';
import type { BattleRules } from './rules';

export type Side = 'player' | 'opponent';
export const SIDES = ['player', 'opponent'] as const satisfies readonly Side[];
export const otherSide = (side: Side): Side => (side === 'player' ? 'opponent' : 'player');

export type Combatant = {
  name: string;
  fighterId: FighterId;
  boosterIds: BoosterLoadout;
  /** Skill level; drives the mock opponent's accuracy and speed. */
  level: number;
};

export type BattleSetup = {
  matchId: string;
  seed: number;
  player: Combatant;
  opponent: Combatant;
  categoryIds: readonly CategoryId[];
};

export type AnswerOutcome = 'correct' | 'wrong' | 'timeout';
/**
 * How a match ended. `decision` and `draw` are reached when nobody is knocked out by the last
 * question. HP-lead and sudden-death reasons remain readable in previously saved match history.
 */
export type EndReason = 'knockout' | 'decision' | 'draw' | 'forfeit' | 'hp-lead' | 'sudden-death';
/** Tiebreak ladder step that settled a decision: higher HP, then more correct, then faster correct. */
export type Tiebreak = 'hp' | 'correct' | 'speed';

export type Attempt = { optionIndex: number; atMs: number; correct: boolean };

/** Precomputed mock-opponent step, executed through the same validated actions as the user. */
export type AiStep =
  | { atMs: number; type: 'booster'; boosterId: BoosterId }
  | { atMs: number; type: 'answer'; optionIndex: number };

/** One side's attempt at one question. Each side opens, answers and times out on its own clock. */
export type SideTurn = {
  key: string;
  question: PreparedQuestion;
  openedAtMs: number;
  /** Base timer; also the speed-bonus window. Extra Time only moves `deadlineMs`. */
  timeMs: number;
  deadlineMs: number;
  status: 'answering' | 'final';
  removed: number[];
  booster: BoosterId | null;
  attempts: Attempt[];
  outcome: AnswerOutcome | null;
  finalAtMs: number | null;
  aiSteps: AiStep[];
  aiCursor: number;
};

/** A side's own-pace position in the shared question order. */
export type SideCursor = {
  /** Zero-based index of `turn` in the shared question order. */
  index: number;
  /** The side's open question, or the one it just finished while its next question is pending. */
  turn: SideTurn;
  /** When the side's next question opens: set once `turn` is final and more questions remain. */
  opensAtMs: number | null;
  /** Final on the last question; the side waits for the rival. */
  done: boolean;
};

export type BoosterUse = { boosterId: BoosterId; questionKey: string; atMs: number };

export type FighterStats = {
  correct: number;
  wrong: number;
  timeouts: number;
  damageDealt: number;
  attacksBlocked: number;
  /** Summed time from opening to answer over correct answers; the last tiebreak before a draw. */
  correctTimeMs: number;
};

export type FighterState = Combatant & {
  hp: number;
  combo: number;
  bestCombo: number;
  boostersUsed: BoosterUse[];
  armed: { doubleDamage: boolean; mindShield: boolean; streakSaver: boolean };
  passiveUsed: boolean;
  stats: FighterStats;
};

export type Hit = {
  attacker: Side;
  /** Tier base for the attacker's question, doubled when Double Damage was armed. */
  base: number;
  doubled: boolean;
  speedBonus: number;
  passiveBonus: number;
  raw: number;
  blocked: boolean;
  bulwarkReduction: number;
  damage: number;
  targetHp: number;
};

export type SideResult = {
  outcome: AnswerOutcome;
  comboAfter: number;
  comboSaved: boolean;
  boosterId: BoosterId | null;
};

/** One side finishing one question: its result and, for a correct answer, the attack it made. */
export type Resolution = {
  key: string;
  side: Side;
  atMs: number;
  result: SideResult;
  hit: Hit | null;
};

/** Stable id of a per-side event: one side finishes each question once. */
export const eventId = (event: Pick<Resolution, 'side' | 'key'>) => `${event.side}-${event.key}`;

export type BattleOutcome = {
  /** `null` only for a draw. */
  winner: Side | null;
  reason: EndReason;
  atMs: number;
  /** For a decision: the tiebreak step that separated the players. */
  decidedBy?: Tiebreak;
};

/** Ordered pool; question n uses pool[n % length] with a fresh option shuffle. */
export type MatchQuestions = readonly Question[];

export type BattleState = {
  rules: BattleRules;
  setup: BattleSetup;
  /** 'ai' runs the deterministic mock opponent; 'manual' accepts actions for both sides. */
  control: 'ai' | 'manual';
  questions: MatchQuestions;
  startedAtMs: number;
  nowMs: number;
  phase: 'live' | 'finished';
  cursors: Record<Side, SideCursor>;
  fighters: Record<Side, FighterState>;
  /** Per-side events in the order they happened. */
  log: Resolution[];
  outcome: BattleOutcome | null;
};

export type BattleAction =
  | { type: 'answer'; side: Side; questionKey: string; optionIndex: number; atMs: number }
  | { type: 'activateBooster'; side: Side; questionKey: string; boosterId: BoosterId; atMs: number }
  | { type: 'tick'; atMs: number }
  | { type: 'forfeit'; side: Side; atMs: number };

export type BattleErrorCode =
  | 'invalid-time'
  | 'match-finished'
  | 'no-open-question'
  | 'stale-question'
  | 'opponent-is-ai'
  | 'already-answered'
  | 'invalid-option'
  | 'option-unavailable'
  | 'booster-not-equipped'
  | 'booster-unavailable'
  | 'booster-used'
  | 'booster-limit'
  | 'booster-window';

export type BattleError = { code: BattleErrorCode; message: string };

export type StepResult =
  | { ok: true; state: BattleState }
  | { ok: false; state: BattleState; error: BattleError };
