import { Canvas, Skia, type SkImage } from '@shopify/react-native-skia';
import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from 'react';
import { useDerivedValue, type SharedValue } from 'react-native-reanimated';

import { SceneAtmosphere } from '../src/components/atmosphere/SceneAtmosphere';
import {
  NightbladePaint, decodeNightbladeAtlas, nightbladeAtlasSource, nightbladeRestSource, releaseNightbladeAtlas,
} from '../src/components/world/NightbladePaint';
import {
  NIGHTBLADE_ART, nightbladeContact, nightbladeLayout, nightbladePose,
  type NightbladeClip, type NightbladeInput, type NightbladeLayer,
} from '../src/components/world/nightblade-performance';

const HOLD_MS = 300;
const TOUCH_SLOP = 12;
type StageProps = {
  width: number; height: number; elapsed: SharedValue<number>; clip: NightbladeClip; recoveryFrom: number;
  reduced: boolean; ambience: boolean; effects: boolean; layers: NightbladeLayer[];
  onInput: (input: NightbladeInput) => boolean;
};
type Press = { pointer: number; area: DOMRect; held: boolean; timer: ReturnType<typeof setTimeout> | undefined };
type LoadedAtlas = { attempt: number; image: SkImage; hash: string } | { attempt: number; error: string };

function useNightbladeAtlas(attempt: number) {
  const [loaded, setLoaded] = useState<LoadedAtlas>();
  useEffect(() => {
    const abort = new AbortController();
    let image: SkImage | undefined;
    async function load() {
      const response = await fetch(nightbladeAtlasSource, { signal: abort.signal, cache: 'no-store' });
      if (!response.ok) throw new Error(`Atlas request failed (${response.status}).`);
      const bytes = await response.arrayBuffer();
      const digest = await crypto.subtle.digest('SHA-256', bytes);
      const hash = Array.from(new Uint8Array(digest), n => n.toString(16).padStart(2, '0')).join('');
      if (hash !== NIGHTBLADE_ART.atlasSha256) throw new Error('Atlas and rig versions differ. Reload the Workbench.');
      if (abort.signal.aborted) return;
      image = decodeNightbladeAtlas(Skia.Data.fromBytes(new Uint8Array(bytes)));
      setLoaded({ attempt, image, hash });
    }
    void load().catch(error => {
      if (!abort.signal.aborted) setLoaded({ attempt, error: error instanceof Error ? error.message : String(error) });
    });
    return () => {
      abort.abort();
      if (image) releaseNightbladeAtlas(image);
    };
  }, [attempt]);
  return loaded?.attempt === attempt ? loaded : undefined;
}

function NightbladePreview({ width, height, elapsed, clip, recoveryFrom, ambience, effects, layers, image, hash, onInput }: Omit<StageProps, 'reduced'> & {
  image: SkImage; hash: string;
}) {
  const layout = nightbladeLayout(width, height);
  const bracerOrigin = nightbladeContact(nightbladePose('idle', 0)).housing;
  const pose = useDerivedValue(() => nightbladePose(clip, elapsed.get(), recoveryFrom));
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
    const inside = !cancelled && x >= left - TOUCH_SLOP && x <= right + TOUCH_SLOP &&
      y >= top - TOUCH_SLOP && y <= bottom + TOUCH_SLOP;
    if (active.held) currentInput.current(inside ? 'release' : 'cancel');
    else if (inside) currentInput.current('tap');
  }

  return <div className="nightblade-actor" data-testid="nightblade-rig" data-atlas-sha256={hash}>
    <Canvas style={{ width, height }} accessible={false}>
      <SceneAtmosphere width={width} height={height} time={elapsed} kind="arena" enabled={ambience} />
      <NightbladePaint width={width} height={height} image={image} pose={pose} effects={effects} layers={layers} />
    </Canvas>
    {layers.includes('base') ? <button type="button" className="nightblade-target" aria-label="Acknowledge Nightblade on stage"
      style={{ left: layout.left + 58 * layout.scale, top: layout.top + 25 * layout.scale, width: 73 * layout.scale,
        height: 122 * layout.scale }} onClick={() => onInput('body')} /> : null}
    {layers.includes('shell') ? <button type="button" className="nightblade-target nightblade-bracer" aria-label="Interact with Nightblade's bracer"
      style={{ left: layout.left + bracerOrigin.x * layout.scale, top: layout.top + bracerOrigin.y * layout.scale }}
      onPointerDown={startPress} onPointerUp={endPress} onPointerCancel={event => endPress(event, true)}
      onLostPointerCapture={event => endPress(event, true)} onClick={event => {
        if (event.detail === 0) onInput('tap');
      }} /> : null}
  </div>;
}

function RestPose({ width, height }: Pick<StageProps, 'width' | 'height'>) {
  const layout = nightbladeLayout(width, height);
  return <img className="nightblade-rest" src={nightbladeRestSource} alt="Nightblade's registered rest pose"
    style={{ left: layout.left, top: layout.top, width: NIGHTBLADE_ART.stage.width * layout.scale,
      height: NIGHTBLADE_ART.stage.height * layout.scale }} />;
}

function LoadedNightbladeStage(props: Omit<StageProps, 'reduced'>) {
  const [attempt, setAttempt] = useState(0);
  const result = useNightbladeAtlas(attempt);
  const still = <RestPose width={props.width} height={props.height} />;
  if (!result) return <>{still}<p className="nightblade-feedback" role="status">Loading registered paint...</p></>;
  if ('error' in result) return <>{still}
    <div className="nightblade-feedback" role="alert">{result.error} <button type="button"
      onClick={() => setAttempt(value => value + 1)}>Retry atlas</button></div>
  </>;
  return <NightbladePreview {...props} image={result.image} hash={result.hash} />;
}

function ReducedNightbladeStage({ width, height }: Pick<StageProps, 'width' | 'height'>) {
  const [feedback, setFeedback] = useState('');
  const layout = nightbladeLayout(width, height);
  return <>
    <RestPose width={width} height={height} />
    <button type="button" className="nightblade-target" aria-label="Acknowledge Nightblade on stage"
      style={{ left: layout.left + 60 * layout.scale, top: layout.top + 24 * layout.scale,
        width: 80 * layout.scale, height: 126 * layout.scale }} onClick={() => setFeedback('Nightblade acknowledged.')} />
    <button type="button" className="nightblade-target nightblade-bracer" aria-label="Interact with Nightblade's bracer"
      style={{ left: layout.left + NIGHTBLADE_ART.joints.bracerContact.x * layout.scale,
        top: layout.top + NIGHTBLADE_ART.joints.bracerContact.y * layout.scale }}
      onClick={() => setFeedback('Bracer check. Reduced motion is on.')} />
    {feedback ? <p className="nightblade-feedback" role="status">{feedback}</p> : null}
  </>;
}

export function NightbladeStage({ reduced, ...props }: StageProps) {
  return reduced ? <ReducedNightbladeStage width={props.width} height={props.height} /> : <LoadedNightbladeStage {...props} />;
}
