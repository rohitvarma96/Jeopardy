import {
  BlurMask, Canvas, Circle, Group, Line, LinearGradient, Oval, RadialGradient, Rect, vec,
} from '@shopify/react-native-skia';
import { memo, useEffect, useMemo, useRef } from 'react';
import {
  Easing, cancelAnimation, useDerivedValue, useSharedValue, withRepeat, withTiming, type DerivedValue, type SharedValue,
} from 'react-native-reanimated';

import { SIDES, otherSide, type Side } from '../../game/battle/types';
import type { FighterId } from '../../game/types/fighter';
import { anticipation, BATTLE_IDLE_PERIOD_MS, stanceIntent } from '../fighters/combat/battle-idle';
import type { StrikeFrame } from '../fighters/combat/melee-rig';
import type { HumanPose } from '../fighters/combat/human-rig';
import { paintedMeshFor } from '../fighters/combat/painted-assets';
import { paintedAnchor } from '../fighters/combat/painted-mesh';
import { BrawlerSignature } from '../world/LobbyPaint';
import { HumanCombatArt } from '../fighters/HumanCombatArt';
import { COMBAT_ROSTER } from '../fighters/combat/roster';
import type { CombatCue } from './combatFeedback';
import type { CombatPresentation } from './combatPresentation';
import { SceneAtmosphere } from '../atmosphere/SceneAtmosphere';
import { useAmbientClock } from '../../hooks/useAmbientClock';
import { actorPosition, type StageGeometry } from './combatGeometry';
import { koFrame } from './signature-motion';
import { BattleFx, prepareEffect, propOf, rivalMarks, type FxScene } from './BattleFx';
import {
  bodyPoint, bodyTransform, GHOST_LAGS, stageBody, stageFrame, strikeReach, type StageFrame,
} from './choreography';

export type CombatClock = { elapsed: SharedValue<number>; idle: SharedValue<number> };
export type CombatInspection = {
  ambience: boolean; effects: boolean; lettering: boolean; backdrop: boolean;
};
export { actorPosition, type StageGeometry } from './combatGeometry';

/**
 * Drives one exchange window. The clock restarts only when `clockKey` changes; when a window grows
 * (a queued strike joins) it keeps running from where it is to the new end. With a wall-clock
 * `startMs`, the clock always sits at `now - startMs`, so a late mount never replays old strikes.
 *
 * Writes to a shared value from JS are asynchronous (scheduled on the UI thread) while reads are
 * synchronous, so the clock position is worked out here in JS and never read back after a write:
 * reading it straight after a reset returns the previous window's end, which squeezed every
 * exchange after the first into a flicker and skipped the KO dissolve.
 */
export function useCombatClock(presentation: CombatPresentation, motionEnabled: boolean, motionReady = true): CombatClock {
  const elapsed = useSharedValue(0);
  const idle = useSharedValue(0);
  const { endMs, finished, startMs } = presentation;
  const key = presentation.clockKey ?? presentation.key;
  // No key yet: the first run positions the clock (at 0, or at wall time for a late mount).
  const context = useRef<{ key: string | null; started: boolean; settled: boolean }>({ key: null, started: false, settled: false });
  useEffect(() => {
    cancelAnimation(elapsed);
    const fresh = context.current.key !== key;
    if (fresh) context.current = { key, started: false, settled: false };
    // Where the clock should be now: wall time into the window when known; otherwise 0 for a new
    // window, or the live position for a growing one (nothing was written yet in this run).
    const wall = startMs === undefined ? null : Math.min(endMs, Math.max(0, Date.now() - startMs));
    const from = wall ?? (fresh ? 0 : Math.min(endMs, elapsed.get()));
    if (!motionReady) {
      if (context.current.started) { context.current.settled = true; elapsed.set(endMs); }
      else if (fresh) elapsed.set(from);
    } else if (!motionEnabled) {
      context.current.settled = true;
      elapsed.set(endMs);
    } else if (context.current.settled) {
      elapsed.set(endMs);
    } else {
      context.current.started = true;
      const remaining = endMs - from;
      if (remaining > 0) {
        // Both writes run on the UI thread in this order: place the clock, then animate from there.
        elapsed.set(from);
        elapsed.set(withTiming(endMs, { duration: remaining, easing: Easing.linear }));
      } else {
        elapsed.set(endMs);
      }
    }
    return () => cancelAnimation(elapsed);
  }, [key, endMs, startMs, elapsed, motionEnabled, motionReady]);
  useEffect(() => {
    cancelAnimation(idle);
    idle.value = 0;
    if (motionEnabled && !finished) {
      idle.value = withRepeat(withTiming(BATTLE_IDLE_PERIOD_MS, { duration: BATTLE_IDLE_PERIOD_MS, easing: Easing.linear }), -1, false);
    }
    return () => cancelAnimation(idle);
  }, [idle, motionEnabled, finished]);
  return { elapsed, idle };
}

type Frames = DerivedValue<Record<Side, StageFrame>>;

/**
 * Everything the arena needs per side, worked out once per presentation and arena size: the meshes,
 * how far each strike must travel to land, the rival's marks, and where the side stands on screen.
 */
export function stageScene(presentation: CombatPresentation, geometry: StageGeometry): FxScene {
  const sides = {} as FxScene['sides'];
  for (const side of SIDES) {
    const fighterId = presentation.fighters[side], rivalId = presentation.fighters[otherSide(side)];
    const position = actorPosition(side, geometry), rival = actorPosition(otherSide(side), geometry);
    const mesh = paintedMeshFor(fighterId), rivalMesh = paintedMeshFor(rivalId);
    const distance = Math.abs(rival.x - position.x) / position.scale;
    sides[side] = {
      fighterId, commands: presentation.commands[side], mesh, prop: propOf(fighterId), position,
      context: { reach: strikeReach(fighterId, mesh, rivalMesh, distance), scale: position.scale },
      rival: rivalMarks(rivalMesh, distance),
      top: 540 - position.ground / position.scale,
    };
  }
  const cues = presentation.cues.map(cue => prepareEffect(sides[cue.attacker], cue));
  return { sides, cues, preview: Boolean(presentation.preview) };
}

/**
 * The Brawler's personal prop effect, pinned to the moving prop hand while the fighter stands in its
 * stance; it gives way while the side acts and returns when the move ends. A side about to strike
 * charges its prop across the pre-attack hold: no text needed.
 */
function PropSignature({ fighterId, frames, side, elapsed, firstActionAt, charging, time }: {
  fighterId: FighterId; frames: Frames; side: Side; elapsed: SharedValue<number>; firstActionAt: number;
  charging: boolean; time: SharedValue<number>;
}) {
  const mesh = useMemo(() => paintedMeshFor(fighterId), [fighterId]);
  const { joint, point: prop } = propOf(fighterId);
  const rest = useMemo(() => paintedAnchor(mesh, mesh.rest, joint), [mesh, joint]);
  const follow = useDerivedValue(() => {
    const frame = frames.get()[side], hand = bodyPoint(frame.body, paintedAnchor(mesh, frame.pose, joint));
    return [{ translateX: hand.x - rest.x }, { translateY: hand.y - rest.y }];
  });
  const opacity = useDerivedValue(() => frames.get()[side].rest);
  const accent = COMBAT_ROSTER[fighterId].accent;
  const charge = useDerivedValue(() => charging && elapsed.get() < firstActionAt ? anticipation(elapsed.get(), firstActionAt) : 0);
  const glow = useDerivedValue(() => 8 + charge.get() * 16);
  const glowOpacity = useDerivedValue(() => charge.get() * .55);
  const core = useDerivedValue(() => charge.get() * 4);
  return <Group opacity={opacity} transform={follow}>
    <BrawlerSignature fighterId={fighterId} time={time} />
    {charging ? <Group>
      <Circle cx={prop.x} cy={prop.y} r={glow} color={accent} opacity={glowOpacity}><BlurMask blur={9} style="normal" /></Circle>
      <Circle cx={prop.x} cy={prop.y} r={core} color="#FFF6DA" opacity={glowOpacity} />
    </Group> : null}
  </Group>;
}

function Actor({ side, presentation, scene, frames, clock, motionEnabled, ambience }: {
  side: Side; presentation: CombatPresentation; scene: FxScene; frames: Frames; clock: CombatClock; motionEnabled: boolean;
  ambience: SharedValue<number>;
}) {
  const { fighterId, commands, position, context } = scene.sides[side];
  const { elapsed } = clock;
  const defeatedAt = presentation.defeats[side];
  const pose = useDerivedValue<HumanPose>(() => frames.get()[side].pose);
  const body = useDerivedValue(() => bodyTransform(frames.get()[side].body));
  const flash = useDerivedValue(() => frames.get()[side].flash);
  const strike = useDerivedValue<StrikeFrame>(() => frames.get()[side]);
  const elbowTurn = useDerivedValue(() => frames.get()[side].elbowTurn);
  const melee = motionEnabled && commands.some(command => command.action === 'punch' || command.action === 'kick');
  // Two faded copies of the body trail a dash; they reuse the same painted vertices.
  const nearGhost = useDerivedValue(() => bodyTransform(stageBody(fighterId, commands, elapsed.get() - GHOST_LAGS[0], context)));
  const farGhost = useDerivedValue(() => bodyTransform(stageBody(fighterId, commands, elapsed.get() - GHOST_LAGS[1], context)));
  const nearOpacity = useDerivedValue(() => frames.get()[side].ghost * .4);
  const farOpacity = useDerivedValue(() => frames.get()[side].ghost * .2);
  // The striker is drawn in front of its rival while it moves.
  const zIndex = useDerivedValue(() => frames.get()[side].striking ? 1 : 0);
  return <Group zIndex={zIndex} transform={[
    { translateX: position.x }, { translateY: position.ground },
    { scaleX: position.direction * position.scale }, { scaleY: position.scale },
    { translateX: -260 }, { translateY: -540 },
  ]}>
    <HumanCombatArt fighterId={fighterId} pose={pose} body={body} flash={flash}
      strike={melee ? strike : undefined} elbowTurn={commands.length ? elbowTurn : undefined}
      ghosts={motionEnabled && commands.some(command => command.action === 'signature' || command.action === 'finisher')
        ? [{ transform: farGhost, opacity: farOpacity }, { transform: nearGhost, opacity: nearOpacity }] : undefined}
      defeat={defeatedAt === undefined ? undefined : { atMs: defeatedAt, elapsed, motionEnabled, by: presentation.fighters[otherSide(side)] }} />
    {motionEnabled && defeatedAt === undefined && !presentation.finished ? <PropSignature fighterId={fighterId} frames={frames} side={side}
      elapsed={elapsed} firstActionAt={commands.length ? commands[0].atMs : Infinity}
      charging={stanceIntent(commands) > 0} time={ambience} /> : null}
  </Group>;
}

/** The shadow follows the body's travel and shrinks as it leaves the floor. */
function ActorShadow({ side, geometry, presentation, clock, frames, motionEnabled }: {
  side: Side; geometry: StageGeometry; presentation: CombatPresentation; clock: CombatClock; frames: Frames; motionEnabled: boolean;
}) {
  const atMs = presentation.defeats[side], position = actorPosition(side, geometry);
  const opacity = useDerivedValue(() => atMs === undefined ? 1 : koFrame(clock.elapsed.get() - atMs, motionEnabled).shadow);
  const transform = useDerivedValue(() => {
    const body = frames.get()[side].body, shrink = Math.max(.45, 1 + body.lift / 260);
    return [{ translateX: position.x + position.direction * position.scale * body.travel }, { translateY: position.ground }, { scaleX: shrink }, { scaleY: shrink }];
  });
  return <Group opacity={opacity} transform={transform}>
    <Oval x={-geometry.fighterHeight * .2} y={-3} width={geometry.fighterHeight * .4} height={8} color="#03070B" opacity={.8}>
      <BlurMask blur={3} style="normal" />
    </Oval>
    <Line p1={vec(-12, 2)} p2={vec(12, 2)} color={COMBAT_ROSTER[presentation.fighters[side]].accent} opacity={.25} />
  </Group>;
}

function Floor({ geometry, presentation, clock, frames, motionEnabled }: {
  geometry: StageGeometry; presentation: CombatPresentation; clock: CombatClock; frames: Frames; motionEnabled: boolean;
}) {
  const { width, height } = geometry;
  const ground = actorPosition('player', geometry).ground;
  return <Group>
    <Rect x={0} y={0} width={width} height={height}>
      <LinearGradient start={vec(0, 0)} end={vec(0, height)}
        colors={['#10142330', '#14152955', '#0B101DD9']} positions={[0, 0.65, 1]} />
    </Rect>
    {SIDES.map(side => <ActorShadow key={side} side={side} geometry={geometry}
      presentation={presentation} clock={clock} frames={frames} motionEnabled={motionEnabled} />)}
    {Array.from({ length: 9 }, (_, i) => <Line key={i}
      p1={vec(width * (0.14 + i * 0.09), ground + 4)}
      p2={vec(width * (0.14 + i * 0.09) + 3, ground + 7)} color="#EAD6A2" strokeWidth={1} opacity={0.3} />)}
  </Group>;
}

/** Darkness over the arena while a finisher plays; the fighters and its effects stay lit. */
export const FINISHER_DIM = .55;

/** How dark the arena is `t` ms into the stage clock: in over 250 ms, out after the knockout reads. */
export function finisherDim(cues: readonly CombatCue[], t: number) {
  'worklet';
  let dim = 0;
  for (const cue of cues) {
    if (cue.move !== 'finisher') continue;
    const into = Math.max(0, Math.min(1, (t - cue.delayMs) / 250));
    const out = Math.max(0, Math.min(1, (t - cue.contactMs - 700) / 600));
    dim = Math.max(dim, FINISHER_DIM * into * (1 - out));
  }
  return dim;
}

function FinisherDim({ cues, clock, geometry }: { cues: CombatCue[]; clock: CombatClock; geometry: StageGeometry }) {
  const opacity = useDerivedValue(() => finisherDim(cues, clock.elapsed.get()));
  return <Rect x={0} y={0} width={geometry.width} height={geometry.height} color="#02040A" opacity={opacity} />;
}

export const CombatStage = memo(function CombatStage({ presentation, geometry, clock, motionEnabled, inspection }: {
  presentation: CombatPresentation; geometry: StageGeometry; clock: CombatClock; motionEnabled: boolean;
  inspection?: CombatInspection;
}) {
  const ambienceEnabled = motionEnabled && (inspection?.ambience ?? !presentation.finished);
  const effects = motionEnabled && (inspection?.effects ?? true);
  const ambience = useAmbientClock(ambienceEnabled && !inspection);
  const { width, height, fighterHeight } = geometry;
  const scene = useMemo(() => stageScene(presentation, { width, height, fighterHeight }), [presentation, width, height, fighterHeight]);
  const { elapsed, idle } = clock;
  const frames = useDerivedValue(() => {
    const frame = (side: Side) => {
      const info = scene.sides[side];
      return stageFrame(info.fighterId, info.commands, elapsed.get(), idle.get(), info.context, motionEnabled, presentation.defeats[side]);
    };
    return { player: frame('player'), opponent: frame('opponent') };
  });
  return <Canvas testID="combat-skia-canvas" style={{ width: geometry.width, height: geometry.height }} accessible={false}>
    <Floor geometry={geometry} presentation={presentation} clock={clock} frames={frames} motionEnabled={motionEnabled} />
    <SceneAtmosphere width={geometry.width} height={geometry.height} time={inspection ? clock.elapsed : ambience} kind="battle" enabled={ambienceEnabled} />
    {motionEnabled && presentation.cues.some((cue) => cue.move === 'finisher')
      ? <FinisherDim cues={presentation.cues} clock={clock} geometry={geometry} /> : null}
    {effects && presentation.cues.length > 0 ? <BattleFx behind scene={scene} elapsed={clock.elapsed} geometry={geometry} /> : null}
    <Group>
      {SIDES.map((side) => <Actor key={`${side}-${presentation.fighters[side]}`} side={side} presentation={presentation}
        scene={scene} frames={frames} clock={clock} motionEnabled={motionEnabled} ambience={ambience} />)}
    </Group>
    {effects ? <BattleFx scene={scene} elapsed={clock.elapsed} geometry={geometry} /> : null}
    <Rect x={0} y={0} width={geometry.width} height={geometry.height}>
      <RadialGradient c={vec(geometry.width / 2, geometry.height * 0.52)}
        r={geometry.width * 0.7} colors={['#0B0F1A00', '#080B1555']} />
    </Rect>
  </Canvas>;
}, (before, after) =>
  before.presentation.key === after.presentation.key &&
  before.presentation.fighters.player === after.presentation.fighters.player &&
  before.presentation.fighters.opponent === after.presentation.fighters.opponent &&
  before.geometry.width === after.geometry.width &&
  before.geometry.height === after.geometry.height &&
  before.geometry.fighterHeight === after.geometry.fighterHeight &&
  before.presentation.finished === after.presentation.finished &&
  before.clock.elapsed === after.clock.elapsed && before.clock.idle === after.clock.idle &&
  before.inspection === after.inspection &&
  before.motionEnabled === after.motionEnabled,
);
