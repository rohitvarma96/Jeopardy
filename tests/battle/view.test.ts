import { describe, expect, test } from '@jest/globals';

import { selectBattleView, type BattleState } from '../../src/game/battle';
import {
  activate,
  correctOption,
  manualBattle,
  move,
  moves,
  ok,
  openNext,
  turnOf,
} from './helpers';

const view = (state: BattleState, atMs = state.nowMs) => selectBattleView(state, atMs);
const activatable = (state: BattleState, atMs = state.nowMs) =>
  Object.fromEntries(view(state, atMs).boosters.map((booster) => [booster.id, booster.canActivate]));

describe('battle view: hidden information', () => {
  test("the correct option stays hidden until the user's own answer is final", () => {
    let state = manualBattle();
    const fresh = view(state);
    expect(fresh.question).toMatchObject({
      key: 'q1', number: 1, status: 'answering', correctIndex: null, outcome: null,
      timeMs: 12_000, totalMs: 12_000, remainingMs: 12_000, baseDamage: 10, overdrive: false,
    });
    expect(fresh.question!.options.every((option) => option.correct === null)).toBe(true);
    expect(fresh.questionCount).toBe(15);

    // The rival answering first reveals nothing about the user's question.
    state = move(state, 'opponent', 'correct', 800);
    expect(view(state).question!.correctIndex).toBeNull();

    state = move(state, 'player', 'correct', 1_000);
    const answered = view(state);
    const correct = correctOption(state, 'player');
    expect(answered.question).toMatchObject({ status: 'answered', correctIndex: correct, outcome: 'correct', remainingMs: 0 });
    expect(answered.question!.options.map((option) => option.correct)).toEqual([0, 1, 2, 3].map((index) => index === correct));
    expect(answered.question!.options.filter((option) => option.selected)).toHaveLength(1);

    const next = view(openNext(state, 'player'));
    expect(next.question).toMatchObject({ key: 'q2', number: 2, status: 'answering', correctIndex: null, outcome: null });
    expect(next.question!.options.some((option) => option.selected || option.correct !== null)).toBe(false);
  });

  test("the rival's choice never reaches the view, and its booster stays hidden until its question is over", () => {
    let state = activate(manualBattle(), 'opponent', 'mind-shield', 500);
    const before = view(state);
    expect(before.opponent.usedBoosterIds).toEqual([]);
    expect(before.opponent.armed.mindShield).toBe(false);

    state = move(state, 'opponent', 'wrong', 1_000);
    const after = view(state);
    expect(after.opponent.usedBoosterIds).toEqual(['mind-shield']);
    expect(after.opponent.armed.mindShield).toBe(true);
    expect(after.events).toEqual([expect.objectContaining({ side: 'opponent', result: expect.objectContaining({ outcome: 'wrong', boosterId: 'mind-shield' }) })]);
    expect(JSON.stringify(after.events)).not.toMatch(/optionIndex|attempts|aiSteps/);
    expect(after.question!.options.some((option) => option.selected)).toBe(false);
  });

  test('extra time only changes the user window; the remaining time counts down from it', () => {
    const state = activate(manualBattle(), 'player', 'extra-time', 1_000);
    expect(view(state, 3_000).question).toMatchObject({ timeMs: 12_000, totalMs: 17_000, remainingMs: 14_000 });
  });
});

describe('battle view: own-pace progress', () => {
  test('both sides show their own question number and how many they have finished', () => {
    let state = moves(manualBattle(), 'player', ['wrong', 'wrong', 'wrong'], 500);
    state = openNext(state, 'player');
    const current = view(state);
    expect(current.questionNumber).toBe(4);
    expect(current.player.progress).toEqual({ questionNumber: 4, answered: 3, done: false });
    expect(current.opponent.progress).toEqual({ questionNumber: 1, answered: 0, done: false });
    expect(current.waiting).toBe(false);
  });

  test('every published result and attack is in the event feed, oldest first', () => {
    let state = move(manualBattle(), 'player', 'correct', 1_000);
    state = move(state, 'opponent', 'correct', 2_000);
    const events = view(state).events;
    expect(events.map((event) => [event.side, event.key, event.hit?.damage])).toEqual([['player', 'q1', 13], ['opponent', 'q1', 13]]);
    expect(view(state).player.hp).toBe(87);
  });

  test('after question 15 the user waits while the rival plays on', () => {
    const state = moves(manualBattle(), 'player', Array.from({ length: 15 }, () => 'wrong' as const), 300);
    const waiting = view(state);
    expect(waiting.waiting).toBe(true);
    expect(waiting.player.progress).toEqual({ questionNumber: 15, answered: 15, done: true });
    expect(waiting.question).toMatchObject({ key: 'q15', status: 'answered' });
    expect(waiting.boosters.every((booster) => !booster.canActivate)).toBe(true);
  });

  test('question 11 shows the overdrive tier', () => {
    const state = openNext(moves(manualBattle(), 'player', Array.from({ length: 10 }, () => 'wrong' as const), 300), 'player');
    expect(view(state).question).toMatchObject({ number: 11, baseDamage: 15, overdrive: true });
  });

  test('a finished match has no question, only the outcome', () => {
    const state = ok(manualBattle(), { type: 'forfeit', side: 'player', atMs: 100 });
    const finished = view(state);
    expect(finished.question).toBeNull();
    expect(finished.outcome).toEqual({ winner: 'opponent', reason: 'forfeit', atMs: 100 });
    expect(finished.boosters.every((booster) => !booster.canActivate)).toBe(true);
  });
});

describe('battle view: boosters', () => {
  test('boosters can be used only while the user is answering and time remains', () => {
    const state = manualBattle();
    expect(activatable(state)).toEqual({ '50-50': true, 'extra-time': true, 'mind-shield': true });
    expect(activatable(state, 12_000)).toEqual({ '50-50': false, 'extra-time': false, 'mind-shield': false });
    const used = activate(state, 'player', '50-50', 100);
    expect(view(used).boosters.find((booster) => booster.id === '50-50')).toMatchObject({ used: true, canActivate: false });
    expect(activatable(used)['extra-time']).toBe(false);
    const answered = move(state, 'player', 'wrong');
    expect(Object.values(activatable(answered)).some(Boolean)).toBe(false);
    expect(Object.values(activatable(openNext(answered, 'player'))).every(Boolean)).toBe(true);
  });

  test('an armed shield shows as armed for the user', () => {
    const state = activate(manualBattle(), 'player', 'mind-shield', 100);
    expect(view(state).boosters.find((booster) => booster.id === 'mind-shield')).toMatchObject({ used: true, armed: true });
    expect(turnOf(state, 'player').booster).toBe('mind-shield');
  });
});
