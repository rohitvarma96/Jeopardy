import { describe, expect, jest, test } from '@jest/globals';
import { Skia, type SkCanvas } from '@shopify/react-native-skia';
import { render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { BattleScene } from '../../src/components/battle/BattleScene';
import { combatCues } from '../../src/components/battle/combatFeedback';
import { actorPosition } from '../../src/components/battle/combatGeometry';
import { drawHomeRigAttack, drawNightbladeAttack, drawSageStrike, type Facing } from '../../src/components/world/attack-fx';
import { HOME_RIG_ART, HOME_RIG_FIGHTERS, homeRigPose } from '../../src/components/world/home-rig';
import { NIGHTBLADE_ART, nightbladePose } from '../../src/components/world/nightblade-performance';
import { getFighter } from '../../src/data/fighters';
import { selectBattleView, type BattleState, type Side } from '../../src/game/battle';
import { activate, manualBattle, move, ok, turnOf } from './helpers';

const { readFileSync } = jest.requireActual<{ readFileSync: (path: string, encoding: 'utf8') => string }>('node:fs');

/** Seat 1 (Astral Sage) strikes on q1; seat 2 (Nightblade) arms a shield, then strikes back. */
function exchange(): BattleState {
  let state = move(manualBattle(), 'player', 'correct', 1_000);
  state = activate(state, 'opponent', 'mind-shield', 1_100);
  return move(state, 'opponent', 'correct', 1_500);
}
const seats: Side[] = ['player', 'opponent'];
const fighterOf = { player: 'arcane', opponent: 'shadow' } as const;

describe('one state, both seats', () => {
  test("each seat's view puts its own Brawler first and maps every side to that perspective", () => {
    const state = exchange();
    const [mine, theirs] = seats.map((seat) => selectBattleView(state, state.nowMs, seat));
    expect(mine.player).toMatchObject({ side: 'player', seat: 'player', fighterId: 'arcane', hp: state.fighters.player.hp });
    expect(mine.opponent).toMatchObject({ side: 'opponent', seat: 'opponent', fighterId: 'shadow', hp: state.fighters.opponent.hp });
    expect(theirs.player).toMatchObject({ side: 'player', seat: 'opponent', fighterId: 'shadow', hp: state.fighters.opponent.hp });
    expect(theirs.opponent).toMatchObject({ side: 'opponent', seat: 'player', fighterId: 'arcane', hp: state.fighters.player.hp });

    // Hit attackers and per-side results swap with the seat; keys and numbers do not.
    expect(mine.events.map((event) => [event.key, event.side, event.hit?.attacker, event.hit?.damage])).toEqual([
      ['q1', 'player', 'player', 13], ['q1', 'opponent', 'opponent', 13],
    ]);
    expect(theirs.events.map((event) => [event.key, event.side, event.hit?.attacker, event.hit?.damage])).toEqual([
      ['q1', 'opponent', 'opponent', 13], ['q1', 'player', 'player', 13],
    ]);

    // Each seat answers its own question with its own boosters.
    expect(mine.question?.key).toBe(turnOf(state, 'player').key);
    expect(theirs.question?.key).toBe(turnOf(state, 'opponent').key);
    expect(theirs.boosters.map((booster) => booster.id)).toEqual(['double-damage', 'mind-shield', 'streak-saver']);
    expect(theirs.boosters.find((booster) => booster.id === 'mind-shield')).toMatchObject({ used: true, armed: true });
    expect(mine.opponent.armed.mindShield).toBe(true);

    const over = ok(state, { type: 'forfeit', side: 'player', atMs: 2_000 });
    expect(selectBattleView(over, 2_000, 'player').outcome?.winner).toBe('opponent');
    expect(selectBattleView(over, 2_000, 'opponent').outcome?.winner).toBe('player');
    // Draws have no winner from either seat.
    const drawn = ok(manualBattle(), { type: 'tick', atMs: 15 * 12_400 });
    expect(seats.map((seat) => selectBattleView(drawn, drawn.nowMs, seat).outcome?.winner)).toEqual([null, null]);
  });

  test("hidden information is symmetric: neither seat sees the other's answer or open booster", () => {
    let state = activate(manualBattle(), 'player', 'extra-time', 200);
    state = move(state, 'opponent', 'wrong', 1_000);
    const mine = selectBattleView(state, state.nowMs, 'player');
    const theirs = selectBattleView(state, state.nowMs, 'opponent');
    expect(theirs.question).toMatchObject({ status: 'answered', correctIndex: turnOf(state, 'opponent').question.correctIndex });
    expect(mine.question).toMatchObject({ status: 'answering', correctIndex: null });
    expect(mine.question!.options.some((option) => option.selected)).toBe(false);
    // Seat 2 cannot see seat 1's Extra Time while seat 1 is still answering.
    expect(theirs.opponent.usedBoosterIds).toEqual([]);
    expect(mine.player.usedBoosterIds).toEqual(['extra-time']);
    expect(mine.opponent.progress).toEqual({ questionNumber: 1, answered: 1, done: false });
  });
});

type HostNode = { type: string; props: { style?: unknown; testID?: string }; children: (HostNode | string)[] | null };
function hostNodes(node: HostNode | HostNode[] | string | null, found: HostNode[] = []) {
  if (!node || typeof node === 'string') return found;
  if (Array.isArray(node)) {
    node.forEach((child) => hostNodes(child, found));
    return found;
  }
  found.push(node);
  node.children?.forEach((child) => hostNodes(child, found));
  return found;
}
const mirrored = (style: unknown) => ((StyleSheet.flatten(style as never)?.transform ?? []) as Record<string, unknown>[])
  .some((part) => (typeof part.scaleX === 'number' && part.scaleX < 0) || (typeof part.scale === 'number' && part.scale < 0)
    || part.rotateY === '180deg');

describe('the arena from both seats', () => {
  test.each(seats)("seat %s sees its own Brawler on the left and the rival on the right", async (seat) => {
    const state = exchange();
    const view = selectBattleView(state, state.nowMs, seat);
    await render(<BattleScene view={view} motionEnabled={false} />);
    const rival = seat === 'player' ? 'opponent' : 'player';
    const left = StyleSheet.flatten(screen.getByTestId('fighter-player').props.style);
    const right = StyleSheet.flatten(screen.getByTestId('fighter-opponent').props.style);
    expect(screen.getByTestId('fighter-player').props.accessibilityLabel).toBe(`${getFighter(fighterOf[seat]).name} artwork`);
    expect(screen.getByTestId('fighter-opponent').props.accessibilityLabel).toBe(`${getFighter(fighterOf[rival]).name} artwork`);
    expect(left.left).toBeLessThan(right.left);
  });

  test('the same hit travels toward the rival from either seat: directions swap, numbers do not', () => {
    const state = exchange();
    const geometry = { width: 360, height: 220, fighterHeight: 180 };
    const strikeBy = (seat: Side, attackerSeat: Side) => {
      const cues = combatCues(selectBattleView(state, state.nowMs, seat));
      return cues.find((cue) => (attackerSeat === seat) === (cue.attacker === 'player'))!;
    };
    for (const attackerSeat of seats) {
      const own = strikeBy(attackerSeat, attackerSeat);
      const watched = strikeBy(attackerSeat === 'player' ? 'opponent' : 'player', attackerSeat);
      expect(own.attacker).toBe('player');
      expect(watched.attacker).toBe('opponent');
      expect(own.damage).toBe(watched.damage);
      // From the attacker's seat the strike flies left-to-right; from the rival's, right-to-left.
      const ownFrom = actorPosition(own.attacker, geometry), ownTo = actorPosition(own.target, geometry);
      const watchedFrom = actorPosition(watched.attacker, geometry), watchedTo = actorPosition(watched.target, geometry);
      expect(ownFrom.direction).toBe(1);
      expect(ownTo.x).toBeGreaterThan(ownFrom.x);
      expect(watchedFrom.direction).toBe(-1);
      expect(watchedTo.x).toBeLessThan(watchedFrom.x);
    }
  });

  test.each(seats)('from seat %s, STRIKE/BLOCK/KO lettering and damage numbers are never mirrored', async (seat) => {
    const state = exchange();
    const view = selectBattleView(state, state.nowMs, seat);
    await render(<BattleScene view={view} motionEnabled />);
    const nodes = hostNodes(screen.toJSON() as HostNode | HostNode[]);
    const cues = combatCues(view);
    expect(cues).toHaveLength(2);
    for (const cue of cues) {
      expect(screen.getByTestId(`damage-${cue.key}`)).toBeTruthy();
      expect(screen.getByTestId(`impact-word-${cue.key}`, { includeHiddenElements: true })).toBeTruthy();
    }
    // The only flip is the rival Brawler's art inside the Skia canvas; no view or text is mirrored.
    expect(nodes.filter((node) => mirrored(node.props.style)).map((node) => node.props.testID ?? node.type)).toEqual([]);
    // Damage numbers sit over their target: damage to me on the left half, to the rival on the right.
    const centreOf = (testID: string) => {
      const style = StyleSheet.flatten(screen.getByTestId(testID).props.style);
      return style.left + style.width / 2;
    };
    const middle = (centreOf('fighter-player') + centreOf('fighter-opponent')) / 2;
    for (const cue of cues) {
      const label = centreOf(`damage-${cue.key}`);
      if (cue.target === 'player') expect(label).toBeLessThan(middle);
      else expect(label).toBeGreaterThan(middle);
    }
  });
});

describe('signature effects facing either way', () => {
  const SIZE = 1200;
  /** Alpha channel of one frame, with the attacker's centre line `pivot` at the canvas centre. */
  function alpha(pivot: number, draw: (canvas: SkCanvas) => void) {
    const surface = Skia.Surface.MakeOffscreen(SIZE, 700);
    if (!surface) throw new Error('No offscreen surface.');
    try {
      const canvas = surface.getCanvas();
      canvas.clear(Skia.Color('transparent'));
      canvas.translate(SIZE / 2 - pivot, 100);
      draw(canvas);
      const image = surface.makeImageSnapshot();
      try {
        const pixels = image.readPixels();
        if (!(pixels instanceof Uint8Array)) throw new Error('Expected 8-bit pixels.');
        return Array.from({ length: pixels.length / 4 }, (_, index) => pixels[index * 4 + 3]);
      } finally { image.dispose(); }
    } finally { surface.dispose(); }
  }
  /** Facing left draws the exact mirror image about the attacker; facing right is unchanged. */
  function expectMirror(pivot: number, draw: (canvas: SkCanvas, direction: Facing) => void) {
    const right = alpha(pivot, (canvas) => draw(canvas, 1));
    const left = alpha(pivot, (canvas) => draw(canvas, -1));
    const lit = right.filter((value) => value > 24).length;
    expect(lit).toBeGreaterThan(300);
    let mismatched = 0;
    for (let index = 0; index < right.length; index++) {
      const x = index % SIZE, y = Math.floor(index / SIZE);
      if (Math.abs(right[index] - left[y * SIZE + (SIZE - 1 - x)]) > 24) mismatched++;
    }
    expect(mismatched / lit).toBeLessThan(.01);
    // And it is not symmetric already: facing really changes the frame.
    let same = 0;
    for (let index = 0; index < right.length; index++) if (right[index] > 24 && left[index] > 24) same++;
    expect(same / lit).toBeLessThan(.8);
  }

  test.each(HOME_RIG_FIGHTERS)('%s attack effects mirror about the attacker', (fighter) => {
    const { stage } = HOME_RIG_ART[fighter], pivot = stage.width / 2;
    const view = { left: pivot - 500, right: pivot + 500, top: -10 };
    const landing = { sylva: 1250, titan: 1500, ember: 1300, frost: 1400 }[fighter];
    expectMirror(pivot, (canvas, direction) => drawHomeRigAttack(canvas, fighter, homeRigPose(fighter, 'signature', landing), view, direction));
  });

  test('Nightblade and Sage attack effects mirror about the attacker', () => {
    const blade = NIGHTBLADE_ART.stage.width / 2;
    expectMirror(blade, (canvas, direction) => drawNightbladeAttack(canvas, nightbladePose('signature', 1500),
      { left: blade - 500, right: blade + 500, top: -10 }, direction));
    expectMirror(280, (canvas, direction) => {
      canvas.translate(280, 0);
      canvas.scale(.5, .5);
      canvas.translate(-280, 0);
      drawSageStrike(canvas, 1900, { left: 280 - 1000, right: 280 + 1000, top: -10 }, direction);
    });
  });

  test('attack effects never draw text, so nothing inside a flip can read backwards', () => {
    expect(readFileSync('src/components/world/attack-fx.ts', 'utf8')).not.toMatch(/drawText|TextBlob|Paragraph|matchFont/);
  });
});
