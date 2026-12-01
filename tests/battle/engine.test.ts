import { describe, expect, test } from '@jest/globals';

import {
  BATTLE_RULES,
  baseDamageFor,
  createBattle,
  isOverdrive,
  nextEventAt,
  planOpponentTurn,
  step,
  type BattleRules,
  type BattleSetup,
  type BattleState,
} from '../../src/game/battle';
import {
  activate,
  correctOption,
  deepFreeze,
  FLAT,
  keyOf,
  last,
  makeSetup,
  manualBattle,
  move,
  moves,
  ok,
  openNext,
  OPPONENT,
  PLAYER,
  playBoth,
  rejected,
  turnOf,
  withHp,
  wrongOption,
  type Move,
} from './helpers';

const repeat = (kind: Move, count: number): Move[] => Array.from({ length: count }, () => kind);
const answerAt = (state: BattleState, side: 'player' | 'opponent', correct: boolean, atMs: number) => ok(state, {
  type: 'answer', side, questionKey: keyOf(state, side),
  optionIndex: correct ? correctOption(state, side) : wrongOption(state, side), atMs,
});

describe('battle setup', () => {
  test('both fighters start at 100 HP on the same first question, each with a private 12 s timer', () => {
    const state = manualBattle();
    expect(state.rules.questionCount).toBe(15);
    expect(state.phase).toBe('live');
    expect(state.fighters.player.hp).toBe(100);
    expect(state.fighters.opponent.hp).toBe(100);
    for (const side of ['player', 'opponent'] as const) {
      expect(state.cursors[side]).toMatchObject({ index: 0, opensAtMs: null, done: false });
      expect(turnOf(state, side)).toMatchObject({ key: 'q1', openedAtMs: 0, timeMs: 12_000, deadlineMs: 12_000, status: 'answering' });
    }
    expect(turnOf(state, 'player').question).toEqual(turnOf(state, 'opponent').question);
    expect(state.log).toEqual([]);
    expect(state.outcome).toBeNull();
  });

  test.each<[string, Partial<BattleSetup>]>([
    ['four categories', { categoryIds: ['science', 'sports', 'history', 'space'] }],
    ['a repeated category', { categoryIds: ['science', 'science', 'history', 'space', 'music'] }],
    ['an unknown category', { categoryIds: ['science', 'sports', 'history', 'space', 'cooking' as never] }],
    ['an unknown fighter', { player: { ...PLAYER, fighterId: 'ninja' as never } }],
    ['two boosters', { player: { ...PLAYER, boosterIds: ['50-50', 'extra-time'] as never } }],
    ['a repeated booster', { opponent: { ...OPPONENT, boosterIds: ['mind-shield', 'mind-shield', 'streak-saver'] } }],
    ['Second Chance', { player: { ...PLAYER, boosterIds: ['50-50', 'extra-time', 'second-chance'] } }],
    ['a fractional seed', { seed: 1.5 }],
    ['a non-finite level', { opponent: { ...OPPONENT, level: Number.NaN } }],
  ])('rejects a setup with %s', (_label, overrides) => {
    expect(() => manualBattle(overrides)).toThrow();
  });

  test.each<[string, Partial<BattleRules>]>([
    ['no questions', { questionCount: 0 }],
    ['a fractional question count', { questionCount: 2.5 }],
    ['a negative next-question delay', { nextQuestionDelayMs: -1 }],
    ['no damage tiers', { damageTiers: [] }],
    ['tiers that do not start at question 1', { damageTiers: [{ fromQuestion: 2, base: 10 }] }],
    ['tiers out of order', { damageTiers: [{ fromQuestion: 1, base: 10 }, { fromQuestion: 6, base: 12 }, { fromQuestion: 6, base: 15 }] }],
  ])('rejects rules with %s', (_label, rules) => {
    expect(() => createBattle(makeSetup(), 0, { rules: { ...BATTLE_RULES, ...rules } })).toThrow();
  });

  test('rejects a non-finite start time', () => {
    expect(() => createBattle(makeSetup(), Number.NaN)).toThrow();
  });
});

describe('own pace', () => {
  test('a side resolves alone and at once: a correct answer strikes before the rival has answered', () => {
    const state = move(manualBattle(), 'player', 'correct', 1_000);
    expect(state.log).toEqual([{
      key: 'q1', side: 'player', atMs: 1_000,
      result: { outcome: 'correct', comboAfter: 1, comboSaved: false, boosterId: null },
      hit: expect.objectContaining({ attacker: 'player', base: 10, speedBonus: 3, damage: 13, targetHp: 87, blocked: false }),
    }]);
    expect(state.fighters.opponent.hp).toBe(87);
    expect(state.fighters.player.stats).toEqual({
      correct: 1, wrong: 0, timeouts: 0, damageDealt: 13, attacksBlocked: 0, correctTimeMs: 1_000,
    });
    expect(turnOf(state, 'player')).toMatchObject({ status: 'final', outcome: 'correct', finalAtMs: 1_000 });
    expect(turnOf(state, 'opponent')).toMatchObject({ status: 'answering', key: 'q1' });
    expect(state.cursors.player.opensAtMs).toBe(1_000 + BATTLE_RULES.nextQuestionDelayMs);
  });

  test("the next question opens after the short delay, on that side's clock only", () => {
    const answered = move(manualBattle(), 'player', 'wrong', 1_000);
    const before = ok(answered, { type: 'tick', atMs: 1_399 });
    expect(turnOf(before, 'player')).toMatchObject({ key: 'q1', status: 'final' });
    const opened = ok(before, { type: 'tick', atMs: 1_400 });
    expect(opened.cursors.player).toMatchObject({ index: 1, opensAtMs: null, done: false });
    expect(turnOf(opened, 'player')).toMatchObject({ key: 'q2', openedAtMs: 1_400, deadlineMs: 13_400, status: 'answering' });
    expect(turnOf(opened, 'opponent')).toMatchObject({ key: 'q1', openedAtMs: 0, deadlineMs: 12_000 });
  });

  test('sides move at their own speed: one can be several questions ahead of the other', () => {
    let state = moves(manualBattle(), 'player', ['wrong', 'wrong', 'wrong', 'wrong'], 500);
    state = openNext(state, 'player');
    expect(state.cursors.player.index).toBe(4);
    expect(turnOf(state, 'player').openedAtMs).toBe(3_600);
    expect(state.cursors.opponent.index).toBe(0);
    state = answerAt(state, 'opponent', true, 4_000);
    // The rival is still on question 1: its own tier and its own 4 s elapsed (+2 speed).
    expect(last(state.log)).toMatchObject({ key: 'q1', side: 'opponent', hit: { base: 10, speedBonus: 2, damage: 12 } });
    expect(state.log.map((event) => `${event.side}:${event.key}`)).toEqual([
      'player:q1', 'player:q2', 'player:q3', 'player:q4', 'opponent:q1',
    ]);
  });

  test('both sides get the same questions in the same order, with the same option order', () => {
    const state = playBoth(manualBattle(), { player: ['wrong', 'wrong'], opponent: ['correct', 'wrong'] }, { player: 700, opponent: 3_000 });
    const player = openNext(state, 'player');
    const both = openNext(player, 'opponent');
    expect(both.cursors.player.index).toBe(2);
    expect(both.cursors.opponent.index).toBe(2);
    expect(turnOf(both, 'player').question).toEqual(turnOf(both, 'opponent').question);
  });

  test('an unanswered question times out at its deadline and not before', () => {
    let state = ok(manualBattle(), { type: 'tick', atMs: 11_999 });
    expect(state.log).toEqual([]);
    state = ok(state, { type: 'tick', atMs: 12_000 });
    expect(state.log.map((event) => [event.side, event.result.outcome, event.atMs, event.hit])).toEqual([
      ['player', 'timeout', 12_000, null],
      ['opponent', 'timeout', 12_000, null],
    ]);
    expect(state.fighters.player.stats.timeouts).toBe(1);
    expect(state.cursors.player.opensAtMs).toBe(12_400);
  });

  test('an answer at 11.999 s counts; at exactly 12 s the question has already timed out', () => {
    const state = manualBattle();
    const inTime = answerAt(state, 'player', true, 11_999);
    expect(last(inTime.log)).toMatchObject({ result: { outcome: 'correct' }, hit: { speedBonus: 0, damage: 10 } });

    const late = step(state, { type: 'answer', side: 'player', questionKey: 'q1', optionIndex: correctOption(state, 'player'), atMs: 12_000 });
    expect(late.ok).toBe(false);
    if (!late.ok) expect(late.error.code).toBe('stale-question');
    expect(late.state.log[0]).toMatchObject({ side: 'player', result: { outcome: 'timeout' } });
    expect(late.state.fighters.opponent.hp).toBe(100);
  });

  test("the speed bonus is measured from the side's own question opening", () => {
    let state = move(manualBattle(), 'player', 'wrong', 1_000);
    state = move(state, 'player', 'correct', 2_500);
    expect(turnOf(state, 'player').openedAtMs).toBe(1_400);
    expect(last(state.log).hit).toMatchObject({ speedBonus: 3, damage: 13 });
    expect(state.fighters.player.stats.correctTimeMs).toBe(2_500);
  });
});

describe('simultaneous attacks', () => {
  test('both sides answering correctly at the same moment both land, in arrival order', () => {
    let state = answerAt(manualBattle(), 'player', true, 1_000);
    state = answerAt(state, 'opponent', true, 1_000);
    expect(state.log.map((event) => [event.side, event.hit?.damage])).toEqual([['player', 13], ['opponent', 13]]);
    expect(state.fighters.player.hp).toBe(87);
    expect(state.fighters.opponent.hp).toBe(87);
  });

  test('a knockout ends the match on the spot and voids the later hit', () => {
    let state = withHp(manualBattle(), { player: 10, opponent: 10 });
    state = answerAt(state, 'opponent', true, 1_500);
    expect(state.phase).toBe('finished');
    expect(state.outcome).toEqual({ winner: 'opponent', reason: 'knockout', atMs: 1_500 });
    expect(last(state.log).hit).toMatchObject({ raw: 13, damage: 10, targetHp: 0 });
    expect(state.fighters.player.hp).toBe(0);

    const later = step(state, { type: 'answer', side: 'player', questionKey: 'q1', optionIndex: correctOption(state, 'player'), atMs: 2_000 });
    expect(later.ok).toBe(false);
    if (!later.ok) expect(later.error.code).toBe('match-finished');
    expect(later.state.fighters.opponent.hp).toBe(10);
    expect(later.state.log).toHaveLength(1);
    expect(ok(state, { type: 'tick', atMs: 60_000 }).log).toHaveLength(1);
  });

  test('at the same millisecond, the answer processed first takes the knockout', () => {
    let state = withHp(manualBattle(), { player: 5, opponent: 5 });
    state = answerAt(state, 'player', true, 2_000);
    expect(state.outcome).toEqual({ winner: 'player', reason: 'knockout', atMs: 2_000 });
    expect(rejected(state, { type: 'answer', side: 'opponent', questionKey: 'q1', optionIndex: 0, atMs: 2_000 })).toBe('match-finished');
  });

  test('HP never goes below 0', () => {
    const end = move(withHp(manualBattle(), { opponent: 4 }), 'player', 'correct');
    expect(end.fighters.opponent.hp).toBe(0);
    expect(last(end.log).hit).toMatchObject({ raw: 13, damage: 4 });
    expect(end.outcome).toMatchObject({ winner: 'player', reason: 'knockout' });
  });
});

describe('question keys', () => {
  test('an answer for a question that already timed out is stale and never lands on the next one', () => {
    const timedOut = ok(manualBattle(), { type: 'tick', atMs: 12_200 });
    expect(rejected(timedOut, { type: 'answer', side: 'player', questionKey: 'q1', optionIndex: 0, atMs: 12_200 })).toBe('stale-question');
    const next = openNext(timedOut, 'player');
    expect(rejected(next, { type: 'answer', side: 'player', questionKey: 'q1', optionIndex: 0, atMs: 12_500 })).toBe('stale-question');
    expect(turnOf(next, 'player')).toMatchObject({ key: 'q2', status: 'answering', attempts: [] });
  });

  test('the next question cannot be answered before it opens, nor a far-off question at all', () => {
    const answered = move(manualBattle(), 'player', 'wrong', 1_000);
    expect(rejected(answered, { type: 'answer', side: 'player', questionKey: 'q2', optionIndex: 0, atMs: 1_100 })).toBe('no-open-question');
    expect(rejected(answered, { type: 'answer', side: 'player', questionKey: 'q9', optionIndex: 0, atMs: 1_100 })).toBe('stale-question');
    expect(rejected(answered, { type: 'answer', side: 'player', questionKey: 'q1', optionIndex: 0, atMs: 1_100 })).toBe('already-answered');
  });

  test('boosters carry the question key too', () => {
    const timedOut = ok(manualBattle(), { type: 'tick', atMs: 12_000 });
    const opened = openNext(timedOut, 'player');
    expect(rejected(opened, { type: 'activateBooster', side: 'player', questionKey: 'q1', boosterId: '50-50', atMs: 12_500 })).toBe('stale-question');
    expect(turnOf(ok(opened, { type: 'activateBooster', side: 'player', questionKey: 'q2', boosterId: '50-50', atMs: 12_500 }), 'player').removed).toHaveLength(2);
  });

  test('answers validate the option', () => {
    const state = activate(manualBattle(), 'player', '50-50', 100);
    const removed = turnOf(state, 'player').removed[0];
    expect(rejected(state, { type: 'answer', side: 'player', questionKey: 'q1', optionIndex: removed, atMs: 200 })).toBe('option-unavailable');
    expect(rejected(state, { type: 'answer', side: 'player', questionKey: 'q1', optionIndex: 4, atMs: 200 })).toBe('invalid-option');
    expect(rejected(state, { type: 'answer', side: 'player', questionKey: 'q1', optionIndex: 1.5, atMs: 200 })).toBe('invalid-option');
  });
});

describe('damage tiers', () => {
  test('questions 1-5 hit for base 10, 6-10 for 12 and 11-15 for 15; question 11 starts overdrive', () => {
    const bases = Array.from({ length: 15 }, (_, index) => baseDamageFor(BATTLE_RULES, index + 1));
    expect(bases).toEqual([10, 10, 10, 10, 10, 12, 12, 12, 12, 12, 15, 15, 15, 15, 15]);
    expect(Array.from({ length: 15 }, (_, index) => isOverdrive(BATTLE_RULES, index + 1)).indexOf(true)).toBe(10);
  });

  test("the attacker's own question number picks the tier, whatever question the rival is on", () => {
    let state = manualBattle({}, FLAT);
    state = moves(state, 'player', [...repeat('wrong', 5), 'correct'], 500);
    expect(last(state.log)).toMatchObject({ key: 'q6', side: 'player', hit: { base: 12, damage: 12 } });
    state = moves(state, 'player', [...repeat('wrong', 4), 'correct'], 500);
    expect(last(state.log)).toMatchObject({ key: 'q11', side: 'player', hit: { base: 15, damage: 15 } });
    expect(state.cursors.opponent.index).toBe(0);
    state = answerAt(state, 'opponent', true, state.nowMs + 100);
    expect(last(state.log)).toMatchObject({ key: 'q1', side: 'opponent', hit: { base: 10, damage: 10 } });
  });

  test('Double Damage doubles the tier base, not the speed bonus', () => {
    let state = moves(manualBattle(), 'opponent', repeat('wrong', 10), 500);
    state = activate(state, 'opponent', 'double-damage', 100);
    state = move(state, 'opponent', 'correct', 1_000);
    expect(last(state.log)).toMatchObject({ key: 'q11', hit: { base: 30, doubled: true, speedBonus: 3, damage: 33 } });
  });
});

describe('boosters on own pace', () => {
  test("Extra Time moves only the activating side's deadline; the speed window stays 12 s", () => {
    let state = activate(manualBattle(), 'player', 'extra-time', 500);
    expect(turnOf(state, 'player').deadlineMs).toBe(17_000);
    expect(turnOf(state, 'opponent').deadlineMs).toBe(12_000);
    state = ok(state, { type: 'tick', atMs: 12_000 });
    expect(state.log.map((event) => event.side)).toEqual(['opponent']);
    expect(turnOf(state, 'player').status).toBe('answering');
    state = answerAt(state, 'player', true, 16_000);
    expect(last(state.log).hit).toMatchObject({ speedBonus: 0, damage: 10 });
    expect(last(state.log).result.boosterId).toBe('extra-time');
  });

  test('50:50 removes two wrong options for its side only', () => {
    const state = activate(manualBattle(), 'player', '50-50', 300);
    const removed = turnOf(state, 'player').removed;
    expect(removed).toHaveLength(2);
    expect(removed).not.toContain(correctOption(state, 'player'));
    expect(turnOf(state, 'opponent').removed).toEqual([]);
  });

  test('Mind Shield blocks the next incoming attack and is spent', () => {
    let state = activate(manualBattle(), 'opponent', 'mind-shield', 200);
    state = answerAt(state, 'player', true, 1_000);
    expect(last(state.log).hit).toMatchObject({ blocked: true, raw: 13, damage: 0, targetHp: 100 });
    expect(state.fighters.opponent.armed.mindShield).toBe(false);
    expect(state.fighters.opponent.stats.attacksBlocked).toBe(1);
    state = move(state, 'player', 'correct', 1_000);
    expect(last(state.log).hit).toMatchObject({ blocked: false, damage: 13, targetHp: 87 });
  });

  test('one booster per question, once per match, and only before answering', () => {
    let state = activate(manualBattle(), 'player', '50-50', 100);
    expect(rejected(state, { type: 'activateBooster', side: 'player', questionKey: 'q1', boosterId: 'extra-time', atMs: 200 })).toBe('booster-limit');
    state = move(state, 'player', 'wrong', 1_000);
    state = openNext(state, 'player');
    expect(rejected(state, { type: 'activateBooster', side: 'player', questionKey: 'q2', boosterId: '50-50', atMs: state.nowMs })).toBe('booster-used');
    state = move(state, 'player', 'wrong', 1_000);
    expect(rejected(state, { type: 'activateBooster', side: 'player', questionKey: 'q2', boosterId: 'extra-time', atMs: state.nowMs })).toBe('booster-window');
    expect(rejected(state, { type: 'activateBooster', side: 'player', questionKey: 'q2', boosterId: 'double-damage', atMs: state.nowMs })).toBe('booster-not-equipped');
  });

  test('Streak Saver keeps the combo through one miss', () => {
    let state = moves(manualBattle(), 'opponent', ['correct', 'correct'], 3_500);
    state = activate(state, 'opponent', 'streak-saver', 100);
    state = move(state, 'opponent', 'wrong', 1_000);
    expect(last(state.log).result).toMatchObject({ outcome: 'wrong', comboAfter: 2, comboSaved: true, boosterId: 'streak-saver' });
    state = move(state, 'opponent', 'wrong', 1_000);
    expect(last(state.log).result).toMatchObject({ comboAfter: 0, comboSaved: false });
    expect(state.fighters.opponent.bestCombo).toBe(2);
  });
});

describe('the decision after question 15', () => {
  const allWrong = repeat('wrong', 15);
  const pattern = (head: Move[]) => [...head, ...repeat('wrong', 15 - head.length)];

  test('a side that finishes first waits; the rival keeps answering and can still hit it', () => {
    let state = moves(manualBattle({}, FLAT), 'player', allWrong, 300);
    expect(state.cursors.player).toMatchObject({ index: 14, done: true, opensAtMs: null });
    expect(state.phase).toBe('live');
    expect(nextEventAt(state)).toBe(12_000);
    state = move(state, 'opponent', 'correct', 6_000);
    expect(state.fighters.player.hp).toBe(90);
    expect(rejected(state, { type: 'answer', side: 'player', questionKey: 'q15', optionIndex: 0, atMs: state.nowMs })).toBe('already-answered');
    state = moves(state, 'opponent', repeat('wrong', 14), 500);
    expect(state.outcome).toEqual({ winner: 'opponent', reason: 'decision', decidedBy: 'hp', atMs: state.nowMs });
    expect(state.phase).toBe('finished');
    expect(nextEventAt(state)).toBeNull();
  });

  test('step 1: higher HP wins', () => {
    const state = playBoth(manualBattle({}, FLAT), {
      player: pattern(['correct', 'correct', 'correct']), opponent: pattern(['correct']),
    });
    expect(state.fighters.player.hp).toBe(90);
    expect(state.fighters.opponent.hp).toBe(70);
    expect(state.outcome).toMatchObject({ winner: 'player', reason: 'decision', decidedBy: 'hp' });
    expect(state.outcome?.atMs).toBe(last(state.log).atMs);
  });

  test('step 2: equal HP, more correct answers wins', () => {
    // The rival's Mind Shield eats one of the player's two hits, so HP ends level at 90-90.
    let state = activate(manualBattle({}, FLAT), 'opponent', 'mind-shield', 0);
    state = playBoth(state, { player: pattern(['correct', 'correct']), opponent: pattern(['correct']) });
    expect([state.fighters.player.hp, state.fighters.opponent.hp]).toEqual([90, 90]);
    expect(state.outcome).toMatchObject({ winner: 'player', reason: 'decision', decidedBy: 'correct' });
  });

  test('step 3: equal HP and correct count, the faster total correct-answer time wins', () => {
    const state = playBoth(manualBattle({}, FLAT), { player: pattern(['correct']), opponent: pattern(['correct']) },
      { player: 2_000, opponent: 1_000 });
    expect([state.fighters.player.hp, state.fighters.opponent.hp]).toEqual([90, 90]);
    expect([state.fighters.player.stats.correctTimeMs, state.fighters.opponent.stats.correctTimeMs]).toEqual([2_000, 1_000]);
    expect(state.outcome).toMatchObject({ winner: 'opponent', reason: 'decision', decidedBy: 'speed' });
  });

  test('step 4: identical HP, correct count and time is a draw', () => {
    const state = playBoth(manualBattle({}, FLAT), { player: pattern(['correct']), opponent: pattern(['correct']) });
    expect(state.outcome).toEqual({ winner: null, reason: 'draw', atMs: last(state.log).atMs });
    expect(state.log).toHaveLength(30);
  });

  test('a match where both sides only time out is a draw after 15 private timers', () => {
    const state = ok(manualBattle(), { type: 'tick', atMs: 15 * 12_400 });
    expect(state.log).toHaveLength(30);
    expect(state.outcome).toMatchObject({ winner: null, reason: 'draw' });
  });

  test('a knockout before question 15 ends the match without a decision', () => {
    const state = moves(manualBattle(), 'player', repeat('correct', 8), 500);
    expect(state.outcome).toMatchObject({ winner: 'player', reason: 'knockout' });
    expect(state.cursors.player.index).toBeLessThan(14);
  });
});

describe('forfeit, time and purity', () => {
  test('either side can forfeit; the other wins and the match is over', () => {
    const state = ok(move(manualBattle(), 'player', 'correct'), { type: 'forfeit', side: 'player', atMs: 2_000 });
    expect(state.outcome).toEqual({ winner: 'opponent', reason: 'forfeit', atMs: 2_000 });
    expect(rejected(state, { type: 'forfeit', side: 'opponent', atMs: 2_100 })).toBe('match-finished');
    expect(ok(manualBattle(), { type: 'forfeit', side: 'opponent', atMs: 0 }).outcome?.winner).toBe('player');
  });

  test('actions cannot move time backwards', () => {
    const state = ok(manualBattle(), { type: 'tick', atMs: 5_000 });
    expect(rejected(state, { type: 'tick', atMs: 4_999 })).toBe('invalid-time');
    expect(rejected(state, { type: 'tick', atMs: Number.NaN })).toBe('invalid-time');
  });

  test('step never mutates its input', () => {
    const state = deepFreeze(manualBattle());
    const snapshot = JSON.stringify(state);
    move(state, 'player', 'correct');
    ok(state, { type: 'tick', atMs: 30_000 });
    expect(JSON.stringify(state)).toBe(snapshot);
  });

  test('nextEventAt names the next deadline or opening', () => {
    const state = manualBattle();
    expect(nextEventAt(state)).toBe(12_000);
    expect(nextEventAt(move(state, 'player', 'wrong', 1_000))).toBe(1_400);
  });
});

describe('mock opponent', () => {
  test('in AI control the opponent answers on its own plan and moves on by itself', () => {
    const state = ok(createBattle(makeSetup({ seed: 3 }), 0), { type: 'tick', atMs: 40_000 });
    const events = state.log.filter((event) => event.side === 'opponent');
    expect(events.length).toBeGreaterThan(1);
    expect(state.cursors.opponent.index).toBeGreaterThan(1);
    // The player never acted, so every player event is a timeout.
    expect(state.log.filter((event) => event.side === 'player').every((event) => event.result.outcome === 'timeout')).toBe(true);
  });

  test("its plan is fixed when its question opens and never depends on the user's actions", () => {
    for (let seed = 1; seed <= 25; seed++) {
      const start = createBattle(makeSetup({ seed }), 0);
      const correct = correctOption(start, 'player');
      const variants = [
        start,
        ok(start, { type: 'answer', side: 'player', questionKey: 'q1', optionIndex: correct, atMs: 300 }),
        ok(start, { type: 'answer', side: 'player', questionKey: 'q1', optionIndex: (correct + 1) % 4, atMs: 11_000 }),
        ok(start, { type: 'activateBooster', side: 'player', questionKey: 'q1', boosterId: 'extra-time', atMs: 100 }),
      ].map((state) => ok(state, { type: 'tick', atMs: Math.max(state.nowMs, 17_000) }));
      const firstEvents = variants.map((state) => state.log.find((event) => event.side === 'opponent' && event.key === 'q1'));
      for (const event of firstEvents.slice(1)) expect(event?.result).toEqual(firstEvents[0]?.result);
      expect(firstEvents[0]).toBeDefined();
    }
  });

  test('its plan uses public information only, and its actions go through the same validation', () => {
    const state = createBattle(makeSetup({ seed: 3 }), 0);
    const turn = turnOf(state, 'opponent');
    expect(turn.aiSteps).toEqual(planOpponentTurn({
      rules: state.rules, seed: 3, questionKey: 'q1', questionNumber: 1, openedAtMs: 0, timeMs: 12_000,
      question: turn.question, level: state.fighters.opponent.level, hp: 100, combo: 0,
      available: state.fighters.opponent.boosterIds,
    }));
    expect(rejected(state, { type: 'answer', side: 'opponent', questionKey: 'q1', optionIndex: 0, atMs: 1 })).toBe('opponent-is-ai');
  });
});
