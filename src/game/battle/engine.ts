import { isBattleBoosterId } from '../../data/boosters';
import { CATEGORY_IDS } from '../../data/categories';
import { isFighterId } from '../../data/fighters';
import { MATCH_RULES } from '../rules';
import type { BoosterId } from '../types/booster';
import type { Question } from '../types/question';
import { applyBooster, boosterActivationError, unusedBoosters } from './boosters';
import { applyComboResult } from './combo';
import { calculateAttack } from './damage';
import { planOpponentTurn } from './opponent';
import { buildMatchQuestions, matchQuestion, type BuildQuestionsOptions } from './questions';
import { BATTLE_RULES, baseDamageFor, type BattleRules } from './rules';
import {
  otherSide,
  SIDES,
  type AnswerOutcome,
  type BattleAction,
  type BattleError,
  type BattleErrorCode,
  type BattleSetup,
  type BattleState,
  type Combatant,
  type EndReason,
  type FighterState,
  type Hit,
  type Side,
  type SideCursor,
  type SideTurn,
  type StepResult,
  type Tiebreak,
} from './types';

export type CreateBattleOptions = {
  rules?: BattleRules;
  control?: BattleState['control'];
  /** The local bank the match's questions are picked from (default: the app's practice questions). */
  bank?: readonly Question[];
  /** The match's questions, already picked and in order (online: the server picks from its database). */
  questions?: readonly Question[];
  /** Questions the player saw before, to avoid when picking from `bank` (Practice remembers these). */
  seen?: BuildQuestionsOptions['seen'];
};

const error = (code: BattleErrorCode, message: string): BattleError => ({ code, message });

/** Rule state is plain JSON. Rules, setup and questions are never mutated, so they are shared. */
function cloneState(state: BattleState): BattleState {
  const { rules, setup, questions, ...rest } = state;
  return { ...(JSON.parse(JSON.stringify(rest)) as typeof rest), rules, setup, questions };
}

function validateCombatant(combatant: Combatant, label: string) {
  if (!isFighterId(combatant.fighterId)) throw new Error(`Unknown ${label} fighter.`);
  const ids = combatant.boosterIds;
  if (ids.length !== MATCH_RULES.loadoutSize || new Set(ids).size !== ids.length || !ids.every(isBattleBoosterId)) {
    throw new Error(`The ${label} loadout must have three distinct available boosters. Second Chance is disabled.`);
  }
  if (!Number.isFinite(combatant.level)) throw new Error(`Invalid ${label} level.`);
}

function validateRules(rules: BattleRules) {
  if (!Number.isSafeInteger(rules.questionCount) || rules.questionCount < 1) {
    throw new Error('A battle needs a positive whole number of questions.');
  }
  if (!Number.isFinite(rules.nextQuestionDelayMs) || rules.nextQuestionDelayMs < 0) {
    throw new Error('The next-question delay must be a non-negative time.');
  }
  const tiers = rules.damageTiers;
  if (tiers.length === 0 || tiers[0].fromQuestion !== 1 ||
    tiers.some((tier, index) => index > 0 && tier.fromQuestion <= tiers[index - 1].fromQuestion)) {
    throw new Error('Damage tiers must start at question 1 and be in increasing question order.');
  }
}

function newFighter(combatant: Combatant, rules: BattleRules): FighterState {
  return {
    ...combatant,
    hp: rules.startingHp,
    combo: 0,
    bestCombo: 0,
    boostersUsed: [],
    armed: { doubleDamage: false, mindShield: false, streakSaver: false },
    passiveUsed: false,
    stats: { correct: 0, wrong: 0, timeouts: 0, damageDealt: 0, attacksBlocked: 0, correctTimeMs: 0 },
  };
}

export function questionKey(index: number): string {
  return `q${index + 1}`;
}

/** Opens question `index` for one side at `atMs`, planning the mock opponent's steps when it is AI. */
function openCursor(state: Omit<BattleState, 'cursors'>, side: Side, index: number, atMs: number): SideCursor {
  const { rules } = state;
  const key = questionKey(index);
  const question = matchQuestion(state.questions, state.setup.seed, index);
  const timeMs = rules.questionTimeMs;
  const turn: SideTurn = {
    key,
    question,
    openedAtMs: atMs,
    timeMs,
    deadlineMs: atMs + timeMs,
    status: 'answering',
    removed: [],
    booster: null,
    attempts: [],
    outcome: null,
    finalAtMs: null,
    aiSteps: [],
    aiCursor: 0,
  };
  if (state.control === 'ai' && side === 'opponent') {
    const fighter = state.fighters.opponent;
    turn.aiSteps = planOpponentTurn({
      rules,
      seed: state.setup.seed,
      questionKey: key,
      questionNumber: index + 1,
      openedAtMs: atMs,
      timeMs,
      question,
      level: fighter.level,
      hp: fighter.hp,
      combo: fighter.combo,
      available: unusedBoosters(fighter),
    });
  }
  return { index, turn, opensAtMs: null, done: false };
}

export function createBattle(setup: BattleSetup, atMs: number, options: CreateBattleOptions = {}): BattleState {
  const rules = options.rules ?? BATTLE_RULES;
  if (!Number.isFinite(atMs)) throw new Error('Battle start time must be finite.');
  if (!Number.isSafeInteger(setup.seed)) throw new Error('Battle seed must be an integer.');
  if (
    setup.categoryIds.length !== MATCH_RULES.categoryCount ||
    new Set(setup.categoryIds).size !== setup.categoryIds.length ||
    !setup.categoryIds.every((id) => CATEGORY_IDS.includes(id))
  ) {
    throw new Error(`A battle needs ${MATCH_RULES.categoryCount} distinct question categories.`);
  }
  validateRules(rules);
  validateCombatant(setup.player, 'player');
  validateCombatant(setup.opponent, 'opponent');
  if (options.questions && (options.questions.length === 0 || !options.questions.every((question) => setup.categoryIds.includes(question.categoryId)))) {
    throw new Error("A battle's questions must come from its categories.");
  }

  const base: Omit<BattleState, 'cursors'> = {
    rules,
    setup,
    control: options.control ?? 'ai',
    questions: options.questions ?? buildMatchQuestions(setup.seed, setup.categoryIds, options.bank, { count: rules.questionCount, seen: options.seen }),
    startedAtMs: atMs,
    nowMs: atMs,
    phase: 'live',
    fighters: { player: newFighter(setup.player, rules), opponent: newFighter(setup.opponent, rules) },
    log: [],
    outcome: null,
  };
  // Both sides open the same first question together; from then on each moves at its own pace.
  return { ...base, cursors: { player: openCursor(base, 'player', 0, atMs), opponent: openCursor(base, 'opponent', 0, atMs) } };
}

/** Whether `side` may activate `boosterId` right now. Shared by the engine and the UI view. */
export function activationError(state: BattleState, side: Side, boosterId: BoosterId): BattleError | null {
  return boosterActivationError(state, side, boosterId);
}

function finish(state: BattleState, winner: Side | null, reason: EndReason, atMs: number, decidedBy?: Tiebreak) {
  state.outcome = decidedBy ? { winner, reason, atMs, decidedBy } : { winner, reason, atMs };
  state.phase = 'finished';
}

/** Nobody was knocked out: higher HP, then more correct answers, then less total correct-answer time. */
function decide(state: BattleState, atMs: number) {
  const player = state.fighters.player;
  const opponent = state.fighters.opponent;
  const ladder: [Tiebreak, number][] = [
    ['hp', player.hp - opponent.hp],
    ['correct', player.stats.correct - opponent.stats.correct],
    ['speed', opponent.stats.correctTimeMs - player.stats.correctTimeMs],
  ];
  for (const [step, lead] of ladder) {
    if (lead !== 0) {
      finish(state, lead > 0 ? 'player' : 'opponent', 'decision', atMs, step);
      return;
    }
  }
  finish(state, null, 'draw', atMs);
}

/**
 * Rejects actions that do not target the side's open question. The key protects against a late
 * answer (or booster) for a question that already timed out landing on the next one.
 */
function keyError(state: BattleState, side: Side, key: string): BattleError | null {
  if (state.phase === 'finished') return error('match-finished', 'The match is over.');
  const cursor = state.cursors[side];
  if (key === cursor.turn.key) return null;
  if (cursor.opensAtMs !== null && key === questionKey(cursor.index + 1)) {
    return error('no-open-question', 'The next question has not opened yet.');
  }
  return error('stale-question', 'That question is no longer open.');
}

function strike(state: BattleState, attacker: Side): Hit {
  const cursor = state.cursors[attacker];
  const turn = cursor.turn;
  const a = state.fighters[attacker];
  const defender = state.fighters[otherSide(attacker)];
  const result = calculateAttack({
    rules: state.rules,
    baseDamage: baseDamageFor(state.rules, cursor.index + 1),
    elapsedMs: (turn.finalAtMs ?? turn.openedAtMs) - turn.openedAtMs,
    timeMs: turn.timeMs,
    attacker: { fighterId: a.fighterId, passiveUsed: a.passiveUsed, doubleDamageArmed: a.armed.doubleDamage },
    defender: {
      fighterId: defender.fighterId,
      passiveUsed: defender.passiveUsed,
      shieldArmed: defender.armed.mindShield,
      hp: defender.hp,
    },
  });

  if (result.consumes.doubleDamage) a.armed.doubleDamage = false;
  if (result.consumes.attackerPassive) a.passiveUsed = true;
  if (result.consumes.shield) {
    defender.armed.mindShield = false;
    defender.stats.attacksBlocked += 1;
  }
  if (result.consumes.defenderPassive) defender.passiveUsed = true;
  defender.hp -= result.damage;
  a.stats.damageDealt += result.damage;

  return {
    attacker,
    base: result.base,
    doubled: result.doubled,
    speedBonus: result.speedBonus,
    passiveBonus: result.passiveBonus,
    raw: result.raw,
    blocked: result.blocked,
    bulwarkReduction: result.bulwarkReduction,
    damage: result.damage,
    targetHp: defender.hp,
  };
}

/**
 * One side's question ends (answer or timeout). It resolves for that side alone, at once: combo,
 * stats and, for a correct answer, an immediate attack. A knockout ends the match on the spot.
 */
function resolveSide(state: BattleState, side: Side, outcome: AnswerOutcome, atMs: number) {
  const cursor = state.cursors[side];
  const turn = cursor.turn;
  turn.status = 'final';
  turn.outcome = outcome;
  turn.finalAtMs = atMs;
  state.nowMs = atMs;

  const fighter = state.fighters[side];
  const correct = outcome === 'correct';
  const combo = applyComboResult(
    { combo: fighter.combo, bestCombo: fighter.bestCombo, streakSaverArmed: fighter.armed.streakSaver },
    correct,
  );
  fighter.combo = combo.combo;
  fighter.bestCombo = combo.bestCombo;
  fighter.armed.streakSaver = combo.streakSaverArmed;
  if (correct) {
    fighter.stats.correct += 1;
    fighter.stats.correctTimeMs += atMs - turn.openedAtMs;
  } else if (outcome === 'wrong') fighter.stats.wrong += 1;
  else fighter.stats.timeouts += 1;

  const hit = correct ? strike(state, side) : null;
  state.log.push({
    key: turn.key,
    side,
    atMs,
    result: { outcome, comboAfter: combo.combo, comboSaved: combo.saved, boosterId: turn.booster },
    hit,
  });
  if (hit && hit.targetHp <= 0) {
    finish(state, side, 'knockout', atMs);
    return;
  }

  if (cursor.index + 1 < state.rules.questionCount) {
    cursor.opensAtMs = atMs + state.rules.nextQuestionDelayMs;
    return;
  }
  cursor.done = true;
  if (SIDES.every((each) => state.cursors[each].done)) decide(state, atMs);
}

function doAnswer(state: BattleState, side: Side, key: string, optionIndex: number, atMs: number): BattleError | null {
  const failure = keyError(state, side, key);
  if (failure) return failure;
  const turn = state.cursors[side].turn;
  if (turn.status === 'final') {
    return turn.attempts.length > 0
      ? error('already-answered', 'This answer is locked.')
      : error('stale-question', 'That question timed out.');
  }
  if (!Number.isInteger(optionIndex) || optionIndex < 0 || optionIndex >= turn.question.options.length) {
    return error('invalid-option', 'That option does not exist.');
  }
  if (turn.removed.includes(optionIndex)) return error('option-unavailable', 'That option was removed.');

  const correct = optionIndex === turn.question.correctIndex;
  turn.attempts.push({ optionIndex, atMs, correct });
  resolveSide(state, side, correct ? 'correct' : 'wrong', atMs);
  return null;
}

function doActivate(state: BattleState, side: Side, key: string, boosterId: BoosterId, atMs: number): BattleError | null {
  const failure = keyError(state, side, key) ?? boosterActivationError(state, side, boosterId);
  if (failure) return failure;
  applyBooster(state, side, boosterId, atMs);
  return null;
}

type DueEvent = { atMs: number; priority: number; side: Side; type: 'deadline' | 'ai' | 'open' };

/**
 * Earliest pending event at or before `atMs`: deadlines first, then mock-opponent steps, then a
 * side's next question opening. Equal times keep that priority, then player before opponent.
 */
function nextDue(state: BattleState, atMs: number): DueEvent | null {
  if (state.phase !== 'live') return null;
  let next: DueEvent | null = null;
  const consider = (event: DueEvent) => {
    if (event.atMs > atMs) return;
    if (!next || event.atMs < next.atMs || (event.atMs === next.atMs && event.priority < next.priority)) next = event;
  };
  for (const side of SIDES) {
    const cursor = state.cursors[side];
    const turn = cursor.turn;
    if (turn.status === 'answering') {
      consider({ atMs: turn.deadlineMs, priority: 0, side, type: 'deadline' });
      const aiStep = state.control === 'ai' && side === 'opponent' ? turn.aiSteps[turn.aiCursor] : undefined;
      if (aiStep) consider({ atMs: aiStep.atMs, priority: 1, side, type: 'ai' });
    } else if (cursor.opensAtMs !== null) {
      consider({ atMs: cursor.opensAtMs, priority: 2, side, type: 'open' });
    }
  }
  return next;
}

/**
 * When the engine next changes on its own (a deadline, an AI step or a question opening), or
 * `null` once the match is over. Clients and servers use it to schedule their next tick.
 */
export function nextEventAt(state: BattleState): number | null {
  return nextDue(state, Infinity)?.atMs ?? null;
}

function runAiStep(state: BattleState) {
  const turn = state.cursors.opponent.turn;
  const aiStep = turn.aiSteps[turn.aiCursor];
  if (!aiStep) return;
  turn.aiCursor += 1;
  // Plan steps go through the same validation as user actions; an invalid step is skipped.
  if (aiStep.type === 'booster') doActivate(state, 'opponent', turn.key, aiStep.boosterId, aiStep.atMs);
  else doAnswer(state, 'opponent', turn.key, aiStep.optionIndex, aiStep.atMs);
}

/** Processes every deadline, opponent step and question opening due at or before `atMs`, in time order. */
function advanceTo(state: BattleState, atMs: number): BattleState {
  if (!nextDue(state, atMs)) return state.nowMs === atMs ? state : { ...state, nowMs: atMs };
  const working = cloneState(state);
  for (let guard = 0; ; guard++) {
    const due = nextDue(working, atMs);
    if (!due) break;
    if (guard > 10_000) throw new Error('Battle events did not settle.');
    working.nowMs = due.atMs;
    const cursor = working.cursors[due.side];
    if (due.type === 'deadline') resolveSide(working, due.side, 'timeout', cursor.turn.deadlineMs);
    else if (due.type === 'ai') runAiStep(working);
    else working.cursors[due.side] = openCursor(working, due.side, cursor.index + 1, due.atMs);
  }
  working.nowMs = atMs;
  return working;
}

function apply(state: BattleState, action: Exclude<BattleAction, { type: 'tick' }>): BattleError | null {
  switch (action.type) {
    case 'answer':
      return doAnswer(state, action.side, action.questionKey, action.optionIndex, action.atMs);
    case 'activateBooster':
      return doActivate(state, action.side, action.questionKey, action.boosterId, action.atMs);
    case 'forfeit':
      if (state.phase === 'finished') return error('match-finished', 'The match is over.');
      finish(state, otherSide(action.side), 'forfeit', action.atMs);
      return null;
  }
}

/**
 * Pure transition: returns a new state and never mutates the input. Every action carries its own
 * timestamp; pending deadlines, opponent steps and question openings up to that time are processed first.
 */
export function step(state: BattleState, action: BattleAction): StepResult {
  if (!Number.isFinite(action.atMs) || action.atMs < state.nowMs) {
    return { ok: false, state, error: error('invalid-time', 'Actions cannot move time backwards.') };
  }
  const advanced = advanceTo(state, action.atMs);
  if (action.type === 'tick') return { ok: true, state: advanced };
  if ('side' in action && action.side === 'opponent' && advanced.control === 'ai') {
    return { ok: false, state: advanced, error: error('opponent-is-ai', 'The opponent is controlled by the engine.') };
  }

  const working = cloneState(advanced);
  working.nowMs = action.atMs;
  const failure = apply(working, action);
  if (failure) return { ok: false, state: advanced, error: failure };
  working.nowMs = action.atMs;
  return { ok: true, state: working };
}
