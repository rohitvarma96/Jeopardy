import { ColorMatrix, FilterMode, Group, ImageShader, MipmapMode, Vertices, useImage, type Transforms3d } from '@shopify/react-native-skia';
import { useEffect, useMemo, useState } from 'react';
import { useDerivedValue, type DerivedValue, type SharedValue } from 'react-native-reanimated';

import { humanFighters } from '../../assets/human-fighters';
import type { FighterId } from '../../game/types/fighter';
import type { HumanPose } from './combat/human-rig';
import { buildStrikeMesh, strikeVertices, type StrikeFrame } from './combat/melee-rig';
import { deformPaintedMesh } from './combat/painted-mesh';
import { deformLobbyIdle } from './combat/lobby-idle';
import { paintedMeshFor } from './combat/painted-assets';
import { PaintedVaporization, type DefeatPaint } from './PaintedVaporization';

/** A faded copy of the body, drawn where the body was a moment ago. */
export type Ghost = { transform: DerivedValue<Transforms3d>; opacity: DerivedValue<number> };
type Combat = {
  mode?: 'combat'; pose: DerivedValue<HumanPose>; defeat?: DefeatPaint;
  /** The whole-body transform (travel, lift, tilt, squash), in rig space. */
  body?: DerivedValue<Transforms3d>;
  /** White hit flash, 0..1. */
  flash?: DerivedValue<number>;
  ghosts?: readonly Ghost[];
  strike?: DerivedValue<StrikeFrame>;
};
type Props = { fighterId: FighterId; onLoad?: () => void } & (Combat | { mode: 'lobby'; clock: SharedValue<number> });

const SAMPLING = { filter: FilterMode.Linear, mipmap: MipmapMode.None };

export function HumanCombatArt(props: Props) {
  const { fighterId, onLoad } = props;
  const source = humanFighters[fighterId];
  const [error, setError] = useState<Error | null>(null);
  const image = useImage(source.source, setError);
  const mesh = useMemo(() => paintedMeshFor(fighterId), [fighterId]);
  const flash = props.mode === 'lobby' ? undefined : props.flash;
  const strike = props.mode === 'lobby' ? undefined : props.strike;
  // Keep one topology for the entire battle. Switching the vertex buffer when
  // a cue arrives can expose an empty frame before the UI thread catches up.
  const layered = Boolean(strike);
  const layers = useMemo(() => layered ? buildStrikeMesh(fighterId, mesh) : null, [fighterId, mesh, layered]);
  const vertices = useDerivedValue(() => {
    if (props.mode === 'lobby') return deformLobbyIdle(mesh, fighterId, props.clock.get());
    const frame = strike?.get();
    if (frame && layers) {
      const base = frame.melee?.weight === 1 ? mesh.bind : deformPaintedMesh(mesh, frame.pose);
      return strikeVertices(mesh, layers, frame, base);
    }
    return deformPaintedMesh(mesh, props.pose.get());
  });
  // A finishing cue can arrive while this fighter is still kicking or striking back.
  // Keep the articulated layers until contact, then hand the whole painting to the KO shader.
  const defeat = props.mode === 'lobby' ? undefined : props.defeat;
  // The KO fragments index the original painting, independently of the strike mesh.
  const fragments = useDerivedValue(() => defeat && props.mode !== 'lobby'
    ? deformPaintedMesh(mesh, props.pose.get()) : mesh.bind);
  const fighting = useDerivedValue(() => defeat && defeat.motionEnabled && defeat.elapsed.get() < defeat.atMs ? 1 : 0);
  const dissolving = useDerivedValue(() => 1 - fighting.get());
  // Blend every colour toward white; alpha stays, so the silhouette keeps its edge.
  const whiten = useDerivedValue(() => {
    const f = flash ? flash.get() : 0;
    return [1 - f, 0, 0, 0, f, 0, 1 - f, 0, 0, f, 0, 0, 1 - f, 0, f, 0, 0, 0, 1, 0];
  });
  useEffect(() => { if (image) onLoad?.(); }, [image, onLoad]);
  if (error) throw error;
  if (!image) return null;
  if (props.mode === 'lobby') return <Vertices vertices={vertices} textures={mesh.textures} indices={mesh.indices} mode="triangles">
    <ImageShader image={image} tx="decal" ty="decal" sampling={SAMPLING} />
  </Vertices>;
  const surface = layers ?? mesh;
  const art = (flashed: boolean) =>
    <Vertices vertices={vertices} textures={surface.textures} indices={surface.indices} mode="triangles">
      <ImageShader image={image} tx="decal" ty="decal" sampling={SAMPLING} />
      {flashed ? <ColorMatrix matrix={whiten} /> : null}
    </Vertices>;
  const painted = defeat ? <Group>
    <Group opacity={fighting}>{art(Boolean(flash))}</Group>
    <Group opacity={dissolving}>
      <PaintedVaporization fighterId={fighterId} image={image} width={source.width} height={source.height} mesh={mesh} vertices={fragments} defeat={defeat} />
    </Group>
  </Group> : art(Boolean(flash));
  return <Group>
    {props.ghosts?.map((ghost, index) => <Group key={index} transform={ghost.transform} opacity={ghost.opacity}>
      {art(false)}
    </Group>)}
    {props.body ? <Group transform={props.body}>{painted}</Group> : painted}
  </Group>;
}
