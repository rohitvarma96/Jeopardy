import { describe, expect, test } from '@jest/globals';

import { ANIMATION_PREVIEWS } from '../../src/components/battle/animationPreviews';
import { combatCues } from '../../src/components/battle/combatFeedback';
import { actionPresentation, battlePresentation } from '../../src/components/battle/combatPresentation';
import {
  actionClip, actionContact, actionDuration, BONE_NAMES, boneMatrices, COMBAT_ACTIONS,
  REST_POSE, sampleAction, sampleTimeline,
} from '../../src/components/fighters/combat/actions';
import reference from '../../src/components/fighters/combat/reference.json';
import { COMBAT_ROSTER } from '../../src/components/fighters/combat/roster';
import { COLLECTIBLES } from '../../src/data/collectibles';
import { FIGHTERS, isFighterId } from '../../src/data/fighters';
import { ATTACK_LEAD_MS, RECOIL_GAP_MS } from '../../src/components/battle/combatQueue';
import { stageFrame } from '../../src/components/battle/choreography';
import { BLOCK_CONTACT_MS, isMove, moveBeats, PREVIEW_ACTIONS } from '../../src/components/battle/moves';
import { SIDES } from '../../src/game/battle';
import { KO_END_MS } from '../../src/components/battle/signature-motion';

const ids = FIGHTERS.map((fighter) => fighter.id);
/** One move and its reaction stay short, so own-pace strikes rarely back up the queue. */
const EXCHANGE_BUDGET_MS = 2200;
/** Both sides' moves, one after the other. */
const TWO_MOVE_BUDGET_MS = 3800;
/**
 * A move and then a finisher: the full signature cut (up to 2.35 s to contact) and its knockout.
 * Only the match's last blow is a finisher, so this never backs up a question.
 */
const FINISHER_BUDGET_MS = 5100;
/** The attack lead, a signature, and then the finishing blow with its knockout: the heaviest case. */
const TWO_STRIKE_BUDGET_MS = 5300;

test('six complete designs have different silhouettes, weapons and elemental palettes', () => {
  expect(ids).toHaveLength(6);
  expect(Object.keys(COMBAT_ROSTER).sort()).toEqual([...ids].sort());
  for (const field of ['silhouette', 'weapon', 'element', 'accent'] as const) {
    expect(new Set(ids.map((id) => COMBAT_ROSTER[id][field])).size).toBe(6);
  }
  for (const id of ids) {
    expect(isFighterId(id)).toBe(true);
    expect(COLLECTIBLES.some((item) => item.id === `fighter:${id}`)).toBe(true);
    expect(Object.values(COMBAT_ROSTER[id].palette).every((value) => /^#[A-F0-9]{6}$/i.test(value))).toBe(true);
  }
  expect(isFighterId('missing')).toBe(false);
});

test('the adapted 19-bone bind pose reproduces the reference transforms and three-bone cape weights', () => {
  const matrices = boneMatrices(REST_POSE);
  expect(matrices).toHaveLength(19);
  BONE_NAMES.forEach((name, index) => {
    const rest = reference.bind[name];
    expect(matrices[index].x).toBeCloseTo(rest.x, 3);
    expect(matrices[index].y).toBeCloseTo(rest.y, 3);
    expect(matrices[index].a).toBeCloseTo(Math.cos(rest.rotation), 3);
    expect(matrices[index].b).toBeCloseTo(Math.sin(rest.rotation), 3);
  });
  for (const panel of reference.skins.sentinel.cape) {
    expect(panel.weights.length).toBe(panel.points.length);
    for (const weights of panel.weights) expect(weights.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 8);
  }
});

describe.each(ids)('%s action library', (id) => {
  test.each(COMBAT_ACTIONS)('%s has an independent, finite skeletal trajectory', (action) => {
    const duration = actionDuration(action), clip = actionClip(id, action);
    expect(actionContact(id, action)).toBeGreaterThanOrEqual(0);
    expect(actionContact(id, action)).toBeLessThanOrEqual(duration);
    const before = JSON.stringify(clip);
    const poses = [0, 0.1, 0.3, 0.5, 0.8, 1, 2].map((phase) => sampleAction(id, action, duration * phase));
    for (const pose of poses) {
      expect(pose).toHaveLength(REST_POSE.length);
      expect(pose.every(Number.isFinite)).toBe(true);
      expect(boneMatrices(pose).every((matrix) => Object.values(matrix).every(Number.isFinite))).toBe(true);
    }
    expect(poses.some((pose) => pose.some((value, channel) => Math.abs(value - poses[0][channel]) > 0.001))).toBe(true);
    expect(JSON.stringify(clip)).toBe(before);
    if (action === 'fall') expect(poses[6]).toEqual(poses[5]);
    else expect(poses[5]).toEqual(poses[6]);
  });

  test('interruptions blend from the current pose, recover to idle, and never automatically revive a fall', () => {
    const commands = [{ action: 'attack' as const, atMs: 0 }, { action: 'block' as const, atMs: 200 }];
    expect(sampleTimeline(id, commands, 200)).toEqual(sampleAction(id, 'attack', 200));
    expect(sampleTimeline(id, commands, 270)).toEqual(sampleAction(id, 'block', 70));
    expect(sampleTimeline(id, commands, 1200, 100)).toEqual(sampleAction(id, 'idle', 100));
    const fall = [{ action: 'fall' as const, atMs: 0 }];
    expect(sampleTimeline(id, fall, 9000)).toEqual(sampleAction(id, 'fall', actionDuration('fall')));
    expect(sampleTimeline(id, [...fall, { action: 'idle', atMs: 9500 }], 10000, 0))
      .toEqual(sampleAction(id, 'idle', 500));
  });
});

test('all 36 character pairings compose every combination of the atelier actions', () => {
  const context = { reach: { punch: 180, kick: 180 }, scale: .44 };
  for (const player of ids) for (const opponent of ids) {
    for (const left of PREVIEW_ACTIONS) for (const right of PREVIEW_ACTIONS) {
      const presentation = actionPresentation({ player, opponent }, { player: left, opponent: right }, 1);
      for (const side of SIDES) for (const time of [0, 300, 700, 1300]) {
        const frame = stageFrame(presentation.fighters[side], presentation.commands[side], time, 0, context, true, presentation.defeats[side]);
        expect([...Object.values(frame.pose.angles), ...Object.values(frame.body)].every(Number.isFinite)).toBe(true);
      }
      expect(presentation.endMs).toBeLessThan(left === 'finisher' || right === 'finisher' ? FINISHER_BUDGET_MS
        : isMove(left) && isMove(right) ? TWO_MOVE_BUDGET_MS : EXCHANGE_BUDGET_MS);
      // A finisher always knocks its rival out, and a knocked-out side never strikes back.
      if (left === 'finisher') expect(presentation.cues.map((cue) => cue.attacker)).toEqual(['player']);
      if (left === 'finisher' || right === 'finisher') expect(Object.keys(presentation.defeats)).toHaveLength(1);
      for (const cue of presentation.cues) {
        expect(cue.contactMs).toBe(cue.delayMs + moveBeats(presentation.fighters[cue.attacker], cue.move).contact);
        if (cue.blocked) expect(presentation.commands[cue.target][0]).toEqual({ action: 'block', atMs: cue.contactMs - BLOCK_CONTACT_MS });
      }
    }
  }
});

test('a signature then a finisher, reactions, particles and damage labels stay inside the two-strike budget for every pairing', () => {
  const base = ANIMATION_PREVIEWS[1].view;
  const event = base.events[0];
  const hit = event.hit!;
  for (const player of ids) for (const opponent of ids) {
    const view = {
      ...base, player: { ...base.player, fighterId: player }, opponent: { ...base.opponent, fighterId: opponent },
      events: [
        { ...event, hit: { ...hit, doubled: true } },
        { ...event, side: 'opponent' as const, hit: { ...hit, attacker: 'opponent' as const, doubled: true, targetHp: 0 } },
      ],
      outcome: { winner: 'opponent' as const, reason: 'knockout' as const, atMs: 1 },
    };
    const before = JSON.stringify(view);
    const presentation = battlePresentation(view);
    expect(presentation.cues.map((cue) => cue.move)).toEqual(['signature', 'finisher']);
    expect(presentation.cues[0].contactMs).toBeGreaterThanOrEqual(ATTACK_LEAD_MS);
    expect(presentation.endMs).toBeLessThan(TWO_STRIKE_BUDGET_MS);
    expect(presentation.defeats.player).toBe(presentation.cues[1].contactMs);
    expect(presentation.commands.player.some(command => command.action === 'fall')).toBe(false);
    expect(presentation.cues[1].delayMs).toBe(presentation.cues[0].contactMs + presentation.cues[0].hitStopMs + RECOIL_GAP_MS);
    expect(JSON.stringify(view)).toBe(before);
  }
});

test('only published hits produce effects; shields and zero damage never recoil a target', () => {
  const view = ANIMATION_PREVIEWS[1].view;
  const event = view.events[0];
  expect(combatCues({ ...view, events: [], opponent: { ...view.opponent, hp: 0 } })).toEqual([]);
  expect(combatCues({ ...view, events: [{ ...event, hit: null }] })).toEqual([]);
  for (const blocked of [true, false]) {
    const presentation = battlePresentation({ ...view, events: [{ ...event, hit: { ...event.hit!, damage: 0, blocked } }] });
    expect(presentation.commands.opponent.map((command) => command.action)).toEqual(blocked ? ['block'] : []);
  }
});

test('forfeit has no invented knockout while result-only knockout keeps the loser absent', () => {
  const view = ANIMATION_PREVIEWS.find((fixture) => fixture.label === 'Finisher / victory')!.view;
  const result = battlePresentation(view, true);
  expect(result.cues).toEqual([]);
  expect(result.commands.opponent).toEqual([]);
  expect(result.defeats.opponent).toBe(-KO_END_MS);
  expect(battlePresentation({ ...view, events: [], outcome: { ...view.outcome!, reason: 'forfeit' } }).commands.opponent).toEqual([]);
});
