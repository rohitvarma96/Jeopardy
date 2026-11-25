import { Canvas, Skia, type SkImage } from '@shopify/react-native-skia';
import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from 'react';
import { useDerivedValue, type SharedValue } from 'react-native-reanimated';

import { SceneAtmosphere } from '../src/components/atmosphere/SceneAtmosphere';
import { HOME_RIG_SOURCES, HomeRigPaint, decodeHomeRigAtlas, releaseHomeRigAtlas } from '../src/components/world/HomeRigPaint';
import {
  HOME_RIG_ART, HOME_RIG_SPECS, homeRigLayout, homeRigPose,
  type HomeRigClip, type HomeRigFighter, type HomeRigInput,
} from '../src/components/world/home-rig';
import { getFighter } from '../src/data/fighters';

const HOLD_MS = 300;
const TOUCH_SLOP = 12;
type StageProps = {
  fighter: HomeRigFighter; width: number; height: number; elapsed: SharedValue<number>; clip: HomeRigClip; recoveryFrom: number;
  reduced: boolean; ambience: boolean; effects: boolean; onInput: (input: HomeRigInput) => boolean;
};
type Press = { pointer: number; area: DOMRect; held: boolean; timer: ReturnType<typeof setTimeout> | undefined };
type LoadedAtlas = { attempt: number; image: SkImage; hash: string } | { attempt: number; error: string };

function useAtlas(fighter: HomeRigFighter, attempt: number) {
  const [loaded, setLoaded] = useState<LoadedAtlas>();
  useEffect(() => {
    const abort = new AbortController();
    let image: SkImage | undefined;
    async function load() {
      const response = await fetch(String(HOME_RIG_SOURCES[fighter].atlas), { signal: abort.signal, cache: 'no-store' });
      if (!response.ok) throw new Error(`Atlas request failed (${response.status}).`);
      const bytes = await response.arrayBuffer();
      const digest = await crypto.subtle.digest('SHA-256', bytes);
      const hash = Array.from(new Uint8Array(digest), n => n.toString(16).padStart(2, '0')).join('');
      const expected = (HOME_RIG_ART[fighter] as unknown as { atlasSha256: string }).atlasSha256;
      if (hash !== expected) throw new Error('Atlas and rig versions differ. Rebuild with scripts/build-home-rigs.py and reload.');
      if (abort.signal.aborted) return;
      image = decodeHomeRigAtlas(fighter)(Skia.Data.fromBytes(new Uint8Array(bytes)));
      setLoaded({ attempt, image, hash });
    }
    void load().catch(error => {
      if (!abort.signal.aborted) setLoaded({ attempt, error: error instanceof Error ? error.message : String(error) });
    });
    return () => {
      abort.abort();
      if (image) releaseHomeRigAtlas(image);
    };
  }, [attempt, fighter]);
  return loaded?.attempt === attempt ? loaded : undefined;
}

function Targets({ fighter, width, height, onInput }: Pick<StageProps, 'fighter' | 'width' | 'height' | 'onInput'>) {
  const layout = homeRigLayout(fighter, width, height), art = HOME_RIG_ART[fighter], spec = HOME_RIG_SPECS[fighter];
  const { name } = getFighter(fighter);
  const press = useRef<Press | null>(null);
  const currentInput = useRef(onInput);
  useLayoutEffect(() => { currentInput.current = onInput; }, [onInput]);
  useEffect(() => {
    const park = () => {
      if (press.current?.timer !== undefined) clearTimeout(press.current.timer);
      press.current = null;
      currentInput.current('park');
    };
    const visibility = () => { if (document.hidden) park(); };
    window.addEventListener('blur', park);
    document.addEventListener('visibilitychange', visibility);
    return () => {
      window.removeEventListener('blur', park);
      document.removeEventListener('visibilitychange', visibility);
      if (press.current?.timer !== undefined) clearTimeout(press.current.timer);
      press.current = null;
    };
  }, []);

  function startPress(event: PointerEvent<HTMLButtonElement>) {
    if (!event.isPrimary || event.button !== 0 || press.current) return;
    const pointer = event.pointerId;
    event.currentTarget.setPointerCapture(pointer);
    const active: Press = { pointer, area: event.currentTarget.getBoundingClientRect(), held: false, timer: undefined };
    active.timer = setTimeout(() => {
      if (press.current !== active) return;
      active.timer = undefined;
      active.held = currentInput.current('hold');
    }, HOLD_MS);
    press.current = active;
  }

  function endPress(event: PointerEvent<HTMLButtonElement>, cancelled = false) {
    const active = press.current;
    if (!active || active.pointer !== event.pointerId) return;
    press.current = null;
    if (active.timer !== undefined) clearTimeout(active.timer);
    const { clientX: x, clientY: y } = event, { left, top, right, bottom } = active.area;
    const inside = !cancelled && x >= left - TOUCH_SLOP && x <= right + TOUCH_SLOP && y >= top - TOUCH_SLOP && y <= bottom + TOUCH_SLOP;
    if (active.held) currentInput.current(inside ? 'release' : 'cancel');
    else if (inside) currentInput.current('tap');
  }

  const head = art.headBounds, prop = art.propBounds;
  return <>
    <button type="button" className="nightblade-target" aria-label={`Acknowledge ${name} on stage`}
      style={{ left: layout.left + head.x * layout.scale, top: layout.top + head.y * layout.scale,
        width: head.width * layout.scale, height: art.stage.height * .42 * layout.scale }} onClick={() => onInput('body')} />
    <button type="button" className="nightblade-target nightblade-bracer" aria-label={`Interact with ${name}'s ${spec.prop}`}
      style={{ left: layout.left + (prop.x + prop.width / 2) * layout.scale, top: layout.top + (prop.y + prop.height / 2) * layout.scale }}
      onPointerDown={startPress} onPointerUp={endPress} onPointerCancel={event => endPress(event, true)}
      onLostPointerCapture={event => endPress(event, true)} onClick={event => {
        if (event.detail === 0) onInput('tap');
      }} />
  </>;
}

function Preview({ fighter, width, height, elapsed, clip, recoveryFrom, ambience, effects, image, hash, onInput }: Omit<StageProps, 'reduced'> & {
  image: SkImage; hash: string;
}) {
  const pose = useDerivedValue(() => homeRigPose(fighter, clip, elapsed.get(), recoveryFrom));
  return <div className="nightblade-actor" data-testid={`${fighter}-rig`} data-atlas-sha256={hash}>
    <Canvas style={{ width, height }} accessible={false}>
      <SceneAtmosphere width={width} height={height} time={elapsed} kind="arena" enabled={ambience} />
      <HomeRigPaint fighter={fighter} width={width} height={height} image={image} pose={pose} effects={effects} />
    </Canvas>
    <Targets fighter={fighter} width={width} height={height} onInput={onInput} />
  </div>;
}

function RestPose({ fighter, width, height }: Pick<StageProps, 'fighter' | 'width' | 'height'>) {
  const layout = homeRigLayout(fighter, width, height), { stage } = HOME_RIG_ART[fighter];
  return <img className="nightblade-rest" src={String(HOME_RIG_SOURCES[fighter].rest)} alt={`${getFighter(fighter).name}'s registered rest pose`}
    style={{ left: layout.left, top: layout.top, width: stage.width * layout.scale, height: stage.height * layout.scale }} />;
}

function Loaded(props: Omit<StageProps, 'reduced'>) {
  const [attempt, setAttempt] = useState(0);
  const result = useAtlas(props.fighter, attempt);
  const still = <RestPose fighter={props.fighter} width={props.width} height={props.height} />;
  if (!result) return <>{still}<p className="nightblade-feedback" role="status">Loading registered paint...</p></>;
  if ('error' in result) return <>{still}
    <div className="nightblade-feedback" role="alert">{result.error} <button type="button"
      onClick={() => setAttempt(value => value + 1)}>Retry atlas</button></div>
  </>;
  return <Preview {...props} image={result.image} hash={result.hash} />;
}

/** Thorn Ranger, Iron Bastion, Ember Sentinel and Frost Warden: the same renderer and sampler as the game. */
export function HomeRigStage({ reduced, ...props }: StageProps) {
  return reduced ? <RestPose fighter={props.fighter} width={props.width} height={props.height} /> : <Loaded {...props} />;
}
