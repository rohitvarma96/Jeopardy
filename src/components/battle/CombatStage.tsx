import {
  BlurMask, Canvas, Circle, Group, Line, LinearGradient, Oval, RadialGradient, Rect, vec,
} from '@shopify/react-native-skia';
import { memo, useEffect, useMemo, useRef } from 'react';
import {
  Easing, cancelAnimation, useDerivedValue, useSharedValue, withRepeat, withTiming, type SharedValue,
} from 'react-native-reanimated';

import { SIDES, type Side } from '../../game/battle/types';
import type { FighterId } from '../../game/types/fighter';
import { anticipation, BATTLE_IDLE_PERIOD_MS, stanceIntent } from '../fighters/combat/battle-idle';
import { humanAdvance, type HumanPose } from '../fighters/combat/human-rig';
import { paintedMeshFor } from '../fighters/combat/painted-assets';
import { PAINTED_ANATOMY, paintedAnchor } from '../fighters/combat/painted-mesh';
import { BrawlerSignature, brawlerPropPoint } from '../world/LobbyPaint';
import { HumanCombatArt } from '../fighters/HumanCombatArt';
import { COMBAT_ROSTER } from '../fighters/combat/roster';
import type { CombatPresentation } from './combatPresentation';
import { SceneAtmosphere } from '../atmosphere/SceneAtmosphere';
import { useAmbientClock } from '../../hooks/useAmbientClock';
import { actorPosition, type StageGeometry } from './combatGeometry';
import { koFrame, presentedPose } from './signature-motion';
import { SignatureHit } from './SignatureHit';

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

/**
 * The Brawler's personal prop effect, pinned to the moving prop hand while the fighter is idle.
 * A side about to strike also charges its prop across the pre-attack hold: no text needed.
 */
function PropSignature({ fighterId, pose, elapsed, firstActionAt, charging, time }: {
  fighterId: FighterId; pose: SharedValue<HumanPose>; elapsed: SharedValue<number>; firstActionAt: number;
  charging: boolean; time: SharedValue<number>;
}) {
  const mesh = useMemo(() => paintedMeshFor(fighterId), [fighterId]);
  const joint = PAINTED_ANATOMY[fighterId].attachment?.joint ?? 'frontHand';
  const rest = useMemo(() => paintedAnchor(mesh, mesh.rest, joint), [mesh, joint]);
  const follow = useDerivedValue(() => {
    const hand = paintedAnchor(mesh, pose.get(), joint);
    return [{ translateX: hand.x - rest.x }, { translateY: hand.y - rest.y }];
  });
  // Visible while answering and through the pre-attack hold; it never competes with a strike.
  // Fades out over the last 150 ms before the first action, so the charge reads as released into it.
  const opacity = useDerivedValue(() => Math.max(0, Math.min(1, (firstActionAt - elapsed.get()) / 150)));
  const prop = brawlerPropPoint(fighterId), accent = COMBAT_ROSTER[fighterId].accent;
  const charge = useDerivedValue(() => charging ? anticipation(elapsed.get(), firstActionAt) : 0);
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

function Actor({ side, presentation, geometry, clock, motionEnabled, ambience }: {
  side: Side; presentation: CombatPresentation; geometry: StageGeometry; clock: CombatClock; motionEnabled: boolean;
  ambience: SharedValue<number>;
}) {
  const fighterId = presentation.fighters[side];
  const commands = presentation.commands[side];
  const position = actorPosition(side, geometry);
  const { elapsed, idle } = clock;
  const opponentPosition = actorPosition(side === 'player' ? 'opponent' : 'player', geometry);
  const advance = humanAdvance(Math.abs(position.x - opponentPosition.x) / position.scale);
  const defeatedAt = presentation.defeats[side];
  const pose = useDerivedValue<HumanPose>(() => presentedPose(
    fighterId, commands, elapsed.get(), idle.get(), advance, motionEnabled, defeatedAt,
  ));
  return <Group transform={[
    { translateX: position.x }, { translateY: position.ground },
    { scaleX: position.direction * position.scale }, { scaleY: position.scale },
    { translateX: -260 }, { translateY: -540 },
  ]}>
    <HumanCombatArt fighterId={fighterId} pose={pose}
      defeat={defeatedAt === undefined ? undefined : { atMs: defeatedAt, elapsed, motionEnabled }} />
    {motionEnabled && defeatedAt === undefined && !presentation.finished ? <PropSignature fighterId={fighterId} pose={pose}
      elapsed={elapsed} firstActionAt={commands.length ? commands[0].atMs : Infinity}
      charging={stanceIntent(commands) > 0} time={ambience} /> : null}
  </Group>;
}

function ActorShadow({ side, geometry, presentation, clock, motionEnabled }: {
  side: Side; geometry: StageGeometry; presentation: CombatPresentation; clock: CombatClock; motionEnabled: boolean;
}) {
  const atMs = presentation.defeats[side], position = actorPosition(side, geometry);
  const opacity = useDerivedValue(() => atMs === undefined ? 1 : koFrame(clock.elapsed.get() - atMs, motionEnabled).shadow);
  return <Group opacity={opacity}>
    <Oval x={position.x - geometry.fighterHeight * .2} y={position.ground - 3}
      width={geometry.fighterHeight * .4} height={8} color="#03070B" opacity={.8}>
      <BlurMask blur={3} style="normal" />
    </Oval>
    <Line p1={vec(position.x - 12, position.ground + 2)} p2={vec(position.x + 12, position.ground + 2)}
      color={COMBAT_ROSTER[presentation.fighters[side]].accent} opacity={.25} />
  </Group>;
}

function Floor({ geometry, presentation, clock, motionEnabled }: {
  geometry: StageGeometry; presentation: CombatPresentation; clock: CombatClock; motionEnabled: boolean;
}) {
  const { width, height } = geometry;
  const ground = actorPosition('player', geometry).ground;
  return <Group>
    <Rect x={0} y={0} width={width} height={height}>
      <LinearGradient start={vec(0, 0)} end={vec(0, height)}
        colors={['#10142330', '#14152955', '#0B101DD9']} positions={[0, 0.65, 1]} />
    </Rect>
    {SIDES.map(side => <ActorShadow key={side} side={side} geometry={geometry}
      presentation={presentation} clock={clock} motionEnabled={motionEnabled} />)}
    {Array.from({ length: 9 }, (_, i) => <Line key={i}
      p1={vec(width * (0.14 + i * 0.09), ground + 4)}
      p2={vec(width * (0.14 + i * 0.09) + 3, ground + 7)} color="#EAD6A2" strokeWidth={1} opacity={0.3} />)}
  </Group>;
}

export const CombatStage = memo(function CombatStage({ presentation, geometry, clock, motionEnabled, inspection }: {
  presentation: CombatPresentation; geometry: StageGeometry; clock: CombatClock; motionEnabled: boolean;
  inspection?: CombatInspection;
}) {
  const ambienceEnabled = motionEnabled && (inspection?.ambience ?? !presentation.finished);
  const ambience = useAmbientClock(ambienceEnabled && !inspection);
  return <Canvas testID="combat-skia-canvas" style={{ width: geometry.width, height: geometry.height }} accessible={false}>
    <Floor geometry={geometry} presentation={presentation} clock={clock} motionEnabled={motionEnabled} />
    <SceneAtmosphere width={geometry.width} height={geometry.height} time={inspection ? clock.elapsed : ambience} kind="battle" enabled={ambienceEnabled} />
    {SIDES.map((side) => <Actor key={`${side}-${presentation.fighters[side]}`} side={side}
      presentation={presentation} geometry={geometry} clock={clock} motionEnabled={motionEnabled} ambience={ambience} />)}
    {motionEnabled && (inspection?.effects ?? true) ? presentation.cues.map(cue => <SignatureHit key={cue.key} cue={cue}
      presentation={presentation} geometry={geometry} elapsed={clock.elapsed} />) : null}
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
