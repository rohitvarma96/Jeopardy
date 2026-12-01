import { Canvas, loadData, type SkImage } from '@shopify/react-native-skia';
import { useCallback, useEffect, useImperativeHandle, useRef, useState, type Ref, type RefObject } from 'react';
import { Image, Pressable, StyleSheet, View, type GestureResponderEvent } from 'react-native';
import Animated, {
  cancelAnimation, Easing, useAnimatedStyle, useDerivedValue, useSharedValue, withRepeat, withTiming,
} from 'react-native-reanimated';

import { useAmbientClock } from '../../hooks/useAmbientClock';
import { useSceneMotion } from '../../hooks/useBattleMotion';
import { volt } from '../../theme';
import { SceneAtmosphere } from '../atmosphere/SceneAtmosphere';
import { AppText } from '../ui/AppText';
import type { BrawlerPerformanceHandle } from './BrawlerStage';
import {
  NightbladePaint, decodeNightbladeAtlas, nightbladeAtlasSource, nightbladeRestSource, releaseNightbladeAtlas,
} from './NightbladePaint';
import { AttackButton, SigilButton, worldColors } from './SceneControls';
import {
  NIGHTBLADE_ART, NIGHTBLADE_DURATIONS, nightbladeInput, nightbladeLayout, nightbladePose,
  type NightbladeClip, type NightbladeInput,
} from './nightblade-performance';

type StageSize = { width: number; height: number };
type PerformanceProps = StageSize & { allowed: boolean; deployment?: boolean; ref?: Ref<BrawlerPerformanceHandle> };
type Layout = ReturnType<typeof nightbladeLayout>;
type Clip = { clip: NightbladeClip; from: number };
type StageInput = Exclude<NightbladeInput, 'park'>;
type InputResult = NightbladeClip | 'rest' | null;
type Texture = { attempt: number; image: SkImage } | { attempt: number; error: true };
type BracerPress = { left: number; top: number; held: boolean };
const REST: Clip = { clip: 'idle', from: NIGHTBLADE_DURATIONS.focus };
const TARGET = 48;
const SLOP = 12;
const restInput = (input: StageInput): InputResult => input === 'body' || input === 'tap' ? 'rest' : null;

function useTexture(attempt: number) {
  const [result, setResult] = useState<Texture>();
  useEffect(() => {
    let stopped = false;
    let painted: SkImage | undefined;
    async function load() {
      try {
        const image = await loadData(nightbladeAtlasSource, decodeNightbladeAtlas);
        if (!image) throw new Error('Missing Nightblade atlas.');
        if (stopped) image.dispose();
        else {
          painted = image;
          setResult({ attempt, image });
        }
      } catch (error) {
        if (!stopped) {
          console.warn('Could not load Nightblade animation.', error);
          setResult({ attempt, error: true });
        }
      }
    }
    void load();
    return () => {
      stopped = true;
      if (painted) releaseNightbladeAtlas(painted);
    };
  }, [attempt]);
  return result?.attempt === attempt ? result : undefined;
}

function NightbladeRest({ layout }: { layout: Layout }) {
  return <Image source={nightbladeRestSource} resizeMode="contain" accessible accessibilityRole="image"
    accessibilityLabel="Nightblade artwork" pointerEvents="none" style={{
      position: 'absolute', left: layout.left, top: layout.top, width: NIGHTBLADE_ART.stage.width * layout.scale,
      height: NIGHTBLADE_ART.stage.height * layout.scale,
    }} />;
}

function inHoldZone(press: BracerPress, { nativeEvent: { pageX, pageY } }: GestureResponderEvent) {
  const x = pageX - press.left, y = pageY - press.top;
  return x >= -SLOP && x <= TARGET + SLOP && y >= -SLOP && y <= TARGET + SLOP;
}

function NightbladeControls({ layout, disabled = false, animate, markerStyle, onInput }: {
  layout: Layout; disabled?: boolean; animate: boolean; markerStyle?: ReturnType<typeof useAnimatedStyle<{ opacity: number }>>;
  onInput: (input: StageInput) => InputResult;
}) {
  const press = useRef<BracerPress | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [caption, setCaption] = useState('');
  const [focused, setFocused] = useState<'body' | 'bracer' | null>(null);
  const { x, y } = NIGHTBLADE_ART.joints.bracerContact;
  useEffect(() => () => clearTimeout(timer.current), []);

  function respond(input: StageInput) {
    const next = onInput(input);
    if (!next) return null;
    const message = input === 'body' ? 'Nightblade acknowledges you.'
      : next === 'signature' ? 'Crescent Storm'
      : next === 'focus' ? 'Checking bracer.'
      : next === 'rest' ? 'Bracer checked.' : '';
    setCaption(message);
    clearTimeout(timer.current);
    if (message) timer.current = setTimeout(() => setCaption(''), 1600);
    return next;
  }

  function finishHold(inside: boolean) {
    const last = press.current;
    press.current = null;
    if (last?.held) respond(inside ? 'release' : 'cancel');
  }

  return <>
    <Pressable testID="nightblade-body" accessibilityRole="button" accessibilityLabel="Acknowledge Nightblade"
      disabled={disabled} onPress={() => respond('body')}
      onFocus={() => setFocused('body')} onBlur={() => setFocused(null)}
      style={[styles.body, {
        left: layout.left + 58 * layout.scale, top: layout.top + 25 * layout.scale,
        width: Math.max(TARGET, 73 * layout.scale), height: Math.max(TARGET, 122 * layout.scale),
      }, !disabled && focused === 'body' && styles.focus]} />
    <Pressable testID="nightblade-bracer" accessibilityRole="button" accessibilityLabel="Interact with Nightblade's bracer"
      accessibilityHint={animate ? 'Tap to play Crescent Storm, or hold until her wrist settles and release.' : undefined}
      disabled={disabled} delayLongPress={300} onPress={() => respond('tap')}
      onFocus={() => setFocused('bracer')} onBlur={() => { setFocused(null); finishHold(false); }}
      onPressIn={animate ? ({ nativeEvent: { pageX, pageY, locationX, locationY } }) => {
        const left = pageX - locationX, top = pageY - locationY;
        press.current = Number.isFinite(left) && Number.isFinite(top) ? { left, top, held: false } : null;
      } : undefined}
      onLongPress={animate ? () => { if (press.current) press.current.held = respond('hold') === 'focus'; } : undefined}
      onPressMove={event => { if (press.current?.held && !inHoldZone(press.current, event)) finishHold(false); }}
      onPressOut={event => {
        const type = 'type' in event.nativeEvent ? event.nativeEvent.type : event.type;
        const cancelled = typeof type === 'string' && /cancel|terminate|contextmenu|selectionchange/i.test(type);
        finishHold(!cancelled && !!press.current && inHoldZone(press.current, event));
      }}
      onTouchCancel={() => finishHold(false)}
      style={[styles.bracer, {
        left: layout.left + x * layout.scale - TARGET / 2, top: layout.top + y * layout.scale - TARGET / 2,
      }, !disabled && focused === 'bracer' && styles.focus]}>
      {!disabled ? <Animated.View pointerEvents="none" style={[styles.bracerMark, markerStyle]} /> : null}
    </Pressable>
    <View style={styles.signature}>
      <AttackButton icon="armory" attack="Crescent Storm" onPress={() => respond('tap')} disabled={disabled} />
    </View>
    <View pointerEvents="none" style={styles.caption} accessibilityLiveRegion="polite">
      <AppText maxFontSizeMultiplier={1.2} style={styles.captionText}>{disabled ? '' : caption}</AppText>
    </View>
  </>;
}

function NightbladePlayer({ width, height, deployment, introduced, ref }: StageSize & {
  deployment: boolean; introduced: RefObject<boolean>; ref?: Ref<BrawlerPerformanceHandle>;
}) {
  const [attempt, setAttempt] = useState(0);
  const result = useTexture(attempt);
  const image = result && 'image' in result ? result.image : null;
  const clock = useAmbientClock(!!image && !deployment);
  const frame = useSharedValue<Clip>(REST);
  const elapsed = useSharedValue(0);
  const current = useRef({ clip: REST.clip, started: 0 });
  const end = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const layout = nightbladeLayout(width, height);

  const play = useCallback(function playCue(clip: NightbladeClip, offset = 0, from = NIGHTBLADE_DURATIONS.focus) {
    clearTimeout(end.current);
    current.current = { clip, started: performance.now() };
    frame.set({ clip, from });
    cancelAnimation(elapsed);
    elapsed.set(offset);
    const duration = NIGHTBLADE_DURATIONS[clip] - offset;
    if (duration > 0) {
      const tween = withTiming(NIGHTBLADE_DURATIONS[clip], { duration, easing: Easing.linear });
      elapsed.set(clip === 'idle' ? withRepeat(tween, -1, false) : tween);
    }
    // The hold waits for the player; ready holds its final frame until navigation.
    if (clip !== 'idle' && clip !== 'focus' && clip !== 'ready') end.current = setTimeout(() => playCue('idle'), duration);
    // Showcase: one breath, then the attack, for as long as Nightblade is on screen.
    else if (clip === 'idle' && !deployment) end.current = setTimeout(() => playCue('signature'), NIGHTBLADE_DURATIONS.idle);
  }, [deployment, elapsed, frame]);

  useEffect(() => {
    if (!image) return;
    const first = !introduced.current;
    introduced.current = true;
    if (deployment) play('ready', first ? 0 : NIGHTBLADE_DURATIONS.ready);
    else play(first ? 'arrival' : 'idle');
    return () => { clearTimeout(end.current); cancelAnimation(elapsed); };
  }, [deployment, elapsed, image, introduced, play]);
  useImperativeHandle(ref, () => ({ ready: () => { if (image) play('ready'); } }), [image, play]);

  function interact(input: StageInput): InputResult {
    if (!image) return restInput(input);
    const { clip, started } = current.current;
    const time = clip === 'focus' ? Math.min(elapsed.get(), Math.max(0, performance.now() - started)) : 0;
    const next = nightbladeInput(clip, time, input);
    if (!next) return null;
    play(next.clip, next.offset, next.from);
    return next.clip;
  }

  const pose = useDerivedValue(() => {
    const { clip, from } = frame.get();
    return nightbladePose(clip, elapsed.get(), from);
  });
  const markerStyle = useAnimatedStyle(() => ({ opacity: frame.get().clip === 'idle' ? 1 : 0 }));
  return <>
    {image ? <View testID="arena-living-canvas" pointerEvents="none" style={StyleSheet.absoluteFill}
      accessible accessibilityRole="image" accessibilityLabel="Nightblade artwork">
      <Canvas style={{ width, height }} accessible={false}>
        {!deployment ? <SceneAtmosphere width={width} height={height} time={clock} kind="arena" enabled /> : null}
        <NightbladePaint width={width} height={height} image={image} pose={pose} />
      </Canvas>
    </View> : <NightbladeRest layout={layout} />}
    {!deployment ? <NightbladeControls layout={layout} animate={!!image} markerStyle={markerStyle} onInput={interact} /> : null}
    {!deployment && result && 'error' in result ? <View style={styles.error}>
      <AppText accessibilityRole="alert" style={styles.errorText}>Nightblade animation could not load.</AppText>
      <SigilButton icon="next" label="Retry Nightblade animation" onPress={() => setAttempt(value => value + 1)} />
    </View> : null}
  </>;
}

export function NightbladePerformance({ width, height, allowed, deployment = false, ref }: PerformanceProps) {
  const motion = useSceneMotion(!allowed);
  const introduced = useRef(false);
  const layout = nightbladeLayout(width, height);
  return <View testID={deployment ? 'nightblade-deployment' : 'nightblade-performance'}
    pointerEvents="box-none" style={StyleSheet.absoluteFill}>
    {motion.enabled ? <NightbladePlayer width={width} height={height} deployment={deployment} introduced={introduced} ref={ref} />
      : <>
        <NightbladeRest layout={layout} />
        {!deployment ? <NightbladeControls layout={layout} animate={false} disabled={!allowed} onInput={restInput} /> : null}
      </>}
  </View>;
}

const styles = StyleSheet.create({
  body: { position: 'absolute', borderRadius: 8 },
  bracer: { position: 'absolute', width: TARGET, height: TARGET, borderRadius: TARGET / 2, alignItems: 'center', justifyContent: 'center' },
  bracerMark: { width: 30, height: 30, borderRadius: 15, borderWidth: 1, borderColor: '#FFAAA36A' },
  focus: { borderWidth: 2, borderColor: worldColors.paper },
  signature: { position: 'absolute', bottom: 8, right: 0 },
  caption: { position: 'absolute', top: 2, right: 0, maxWidth: '62%' },
  captionText: { color: worldColors.paper, fontFamily: volt.font.technical, fontSize: 9, lineHeight: 14 },
  error: { position: 'absolute', top: 0, left: 0, right: 0, padding: 8, backgroundColor: worldColors.ink, flexDirection: 'row', alignItems: 'center', gap: 8 },
  errorText: { flex: 1, color: worldColors.paper, fontFamily: volt.font.technical, fontSize: 11, lineHeight: 16 },
});
