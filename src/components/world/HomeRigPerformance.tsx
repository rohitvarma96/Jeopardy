import { Canvas, loadData, type SkImage } from '@shopify/react-native-skia';
import { useCallback, useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import { Image, Pressable, StyleSheet, View, type GestureResponderEvent } from 'react-native';
import Animated, {
  cancelAnimation, Easing, useAnimatedStyle, useDerivedValue, useSharedValue, withRepeat, withTiming,
} from 'react-native-reanimated';

import { getFighter } from '../../data/fighters';
import { useAmbientClock } from '../../hooks/useAmbientClock';
import { useSceneMotion } from '../../hooks/useBattleMotion';
import { volt } from '../../theme';
import { SceneAtmosphere } from '../atmosphere/SceneAtmosphere';
import { AppText } from '../ui/AppText';
import type { BrawlerPerformanceHandle } from './BrawlerStage';
import { HOME_RIG_SOURCES, HomeRigPaint, decodeHomeRigAtlas, releaseHomeRigAtlas } from './HomeRigPaint';
import { AttackButton, SigilButton, worldColors } from './SceneControls';
import {
  HOME_RIG_ART, HOME_RIG_SPECS, homeRigDuration, homeRigInput, homeRigLayout, homeRigPose,
  type HomeRigClip, type HomeRigFighter, type HomeRigInput,
} from './home-rig';

type StageSize = { width: number; height: number };
type Layout = ReturnType<typeof homeRigLayout>;
type Clip = { clip: HomeRigClip; from: number };
type StageInput = Exclude<HomeRigInput, 'park'>;
type InputResult = HomeRigClip | 'rest' | null;
type Texture = { attempt: number; image: SkImage } | { attempt: number; error: true };
type PropPress = { left: number; top: number; held: boolean };
const TARGET = 48;
const SLOP = 12;
const restInput = (input: StageInput): InputResult => input === 'body' || input === 'tap' ? 'rest' : null;
/** Arrival plays once per Brawler per session, not on every return to the screen. */
const arrived = new Set<HomeRigFighter>();

function useTexture(fighter: HomeRigFighter, attempt: number) {
  const [result, setResult] = useState<Texture>();
  useEffect(() => {
    let stopped = false;
    let painted: SkImage | undefined;
    async function load() {
      try {
        const image = await loadData(HOME_RIG_SOURCES[fighter].atlas, decodeHomeRigAtlas(fighter));
        if (!image) throw new Error(`Missing ${fighter} atlas.`);
        if (stopped) image.dispose();
        else {
          painted = image;
          setResult({ attempt, image });
        }
      } catch (error) {
        if (!stopped) {
          console.warn(`Could not load ${fighter} animation.`, error);
          setResult({ attempt, error: true });
        }
      }
    }
    void load();
    return () => {
      stopped = true;
      if (painted) releaseHomeRigAtlas(painted);
    };
  }, [attempt, fighter]);
  return result?.attempt === attempt ? result : undefined;
}

function Rest({ fighter, layout }: { fighter: HomeRigFighter; layout: Layout }) {
  const { stage } = HOME_RIG_ART[fighter];
  return <Image source={HOME_RIG_SOURCES[fighter].rest} resizeMode="contain" accessible accessibilityRole="image"
    accessibilityLabel={`${getFighter(fighter).name} artwork`} pointerEvents="none" style={{
      position: 'absolute', left: layout.left, top: layout.top, width: stage.width * layout.scale, height: stage.height * layout.scale,
    }} />;
}

function inHoldZone(press: PropPress, { nativeEvent: { pageX, pageY } }: GestureResponderEvent) {
  const x = pageX - press.left, y = pageY - press.top;
  return x >= -SLOP && x <= TARGET + SLOP && y >= -SLOP && y <= TARGET + SLOP;
}

function Controls({ fighter, layout, disabled = false, animate, markerStyle, onInput }: {
  fighter: HomeRigFighter; layout: Layout; disabled?: boolean; animate: boolean;
  markerStyle?: ReturnType<typeof useAnimatedStyle<{ opacity: number }>>; onInput: (input: StageInput) => InputResult;
}) {
  const press = useRef<PropPress | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [caption, setCaption] = useState('');
  const [focused, setFocused] = useState<'body' | 'prop' | null>(null);
  const { name } = getFighter(fighter);
  const spec = HOME_RIG_SPECS[fighter], art = HOME_RIG_ART[fighter];
  const prop = { x: art.propBounds.x + art.propBounds.width / 2, y: art.propBounds.y + art.propBounds.height / 2 };
  const head = art.headBounds;
  useEffect(() => () => clearTimeout(timer.current), []);

  function respond(input: StageInput) {
    const next = onInput(input);
    if (!next) return null;
    const message = input === 'body' ? `${name} acknowledges you.`
      : next === 'signature' ? spec.signature
      : next === 'focus' ? `Focusing the ${spec.prop}.`
      : next === 'rest' ? spec.caption : '';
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
    <Pressable testID={`${fighter}-body`} accessibilityRole="button" accessibilityLabel={`Acknowledge ${name}`}
      disabled={disabled} onPress={() => respond('body')}
      onFocus={() => setFocused('body')} onBlur={() => setFocused(null)}
      style={[styles.body, {
        left: layout.left + head.x * layout.scale, top: layout.top + head.y * layout.scale,
        width: Math.max(TARGET, head.width * layout.scale), height: Math.max(TARGET, art.stage.height * .42 * layout.scale),
      }, !disabled && focused === 'body' && styles.focus]} />
    <Pressable testID={`${fighter}-prop`} accessibilityRole="button" accessibilityLabel={`Interact with ${name}'s ${spec.prop}`}
      accessibilityHint={animate ? `Tap to play ${spec.signature}, or hold until it settles and release.` : undefined}
      disabled={disabled} delayLongPress={300} onPress={() => respond('tap')}
      onFocus={() => setFocused('prop')} onBlur={() => { setFocused(null); finishHold(false); }}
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
      style={[styles.prop, {
        left: layout.left + prop.x * layout.scale - TARGET / 2, top: layout.top + prop.y * layout.scale - TARGET / 2,
      }, !disabled && focused === 'prop' && styles.focus]}>
      {!disabled ? <Animated.View pointerEvents="none" style={[styles.propMark, { borderColor: `${spec.fx.color}6A` }, markerStyle]} /> : null}
    </Pressable>
    <View style={styles.signature}>
      <AttackButton icon={spec.icon} attack={spec.signature} onPress={() => respond('tap')} disabled={disabled} />
    </View>
    <View pointerEvents="none" style={styles.caption} accessibilityLiveRegion="polite">
      <AppText maxFontSizeMultiplier={1.2} style={styles.captionText}>{disabled ? '' : caption}</AppText>
    </View>
  </>;
}

function Player({ fighter, width, height, deployment, ref }: StageSize & {
  fighter: HomeRigFighter; deployment: boolean; ref?: Ref<BrawlerPerformanceHandle>;
}) {
  const [attempt, setAttempt] = useState(0);
  const result = useTexture(fighter, attempt);
  const image = result && 'image' in result ? result.image : null;
  const prepare = HOME_RIG_SPECS[fighter].prepare;
  const clock = useAmbientClock(!!image && !deployment);
  const frame = useSharedValue<Clip>({ clip: 'idle', from: prepare });
  const elapsed = useSharedValue(0);
  const current = useRef({ clip: 'idle' as HomeRigClip, started: 0 });
  const end = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const layout = homeRigLayout(fighter, width, height);
  const { name } = getFighter(fighter);

  const play = useCallback(function playCue(clip: HomeRigClip, offset = 0, from = prepare) {
    clearTimeout(end.current);
    current.current = { clip, started: performance.now() - offset };
    frame.set({ clip, from });
    cancelAnimation(elapsed);
    elapsed.set(offset);
    const total = homeRigDuration(fighter, clip), duration = total - offset;
    if (duration > 0) {
      const tween = withTiming(total, { duration, easing: Easing.linear });
      elapsed.set(clip === 'idle' ? withRepeat(tween, -1, false) : tween);
    }
    // The hold waits for the player; ready holds its final frame until navigation.
    if (clip !== 'idle' && clip !== 'focus' && clip !== 'ready') end.current = setTimeout(() => playCue('idle'), duration);
    // Showcase: one breath, then the attack, for as long as the Brawler is on screen.
    else if (clip === 'idle' && !deployment) end.current = setTimeout(() => playCue('signature'), total);
  }, [deployment, elapsed, fighter, frame, prepare]);

  useEffect(() => {
    if (!image) return;
    const first = !arrived.has(fighter);
    arrived.add(fighter);
    if (deployment) play('ready', first ? 0 : homeRigDuration(fighter, 'ready'));
    else play(first ? 'arrival' : 'idle');
    return () => { clearTimeout(end.current); cancelAnimation(elapsed); };
  }, [deployment, elapsed, fighter, image, play]);
  useImperativeHandle(ref, () => ({ ready: () => { if (image) play('ready'); } }), [image, play]);

  function interact(input: StageInput): InputResult {
    if (!image) return restInput(input);
    const { clip, started } = current.current;
    // A non-idle clip stays current only until its end timer returns to idle, so it is still running.
    const time = clip === 'focus' ? Math.min(elapsed.get(), Math.max(0, performance.now() - started)) : 0;
    const next = homeRigInput(fighter, clip, time, input);
    if (!next) return null;
    play(next.clip, next.offset, next.from);
    return next.clip;
  }

  const pose = useDerivedValue(() => {
    const { clip, from } = frame.get();
    return homeRigPose(fighter, clip, elapsed.get(), from);
  });
  const markerStyle = useAnimatedStyle(() => ({ opacity: frame.get().clip === 'idle' ? 1 : 0 }));
  return <>
    {image ? <View testID="arena-living-canvas" pointerEvents="none" style={StyleSheet.absoluteFill}
      accessible accessibilityRole="image" accessibilityLabel={`${name} artwork`}>
      <Canvas style={{ width, height }} accessible={false}>
        {!deployment ? <SceneAtmosphere width={width} height={height} time={clock} kind="arena" enabled /> : null}
        <HomeRigPaint fighter={fighter} width={width} height={height} image={image} pose={pose} />
      </Canvas>
    </View> : <Rest fighter={fighter} layout={layout} />}
    {!deployment ? <Controls fighter={fighter} layout={layout} animate={!!image} markerStyle={markerStyle} onInput={interact} /> : null}
    {!deployment && result && 'error' in result ? <View style={styles.error}>
      <AppText accessibilityRole="alert" style={styles.errorText}>{name} animation could not load.</AppText>
      <SigilButton icon="next" label={`Retry ${name} animation`} onPress={() => setAttempt(value => value + 1)} />
    </View> : null}
  </>;
}

export function HomeRigPerformance({ fighter, width, height, allowed, deployment = false, ref }: StageSize & {
  fighter: HomeRigFighter; allowed: boolean; deployment?: boolean; ref?: Ref<BrawlerPerformanceHandle>;
}) {
  const motion = useSceneMotion(!allowed);
  const layout = homeRigLayout(fighter, width, height);
  return <View testID={deployment ? `${fighter}-deployment` : `${fighter}-performance`}
    pointerEvents="box-none" style={StyleSheet.absoluteFill}>
    {motion.enabled ? <Player key={fighter} fighter={fighter} width={width} height={height} deployment={deployment} ref={ref} />
      : <>
        <Rest fighter={fighter} layout={layout} />
        {!deployment ? <Controls fighter={fighter} layout={layout} animate={false} disabled={!allowed} onInput={restInput} /> : null}
      </>}
  </View>;
}

const styles = StyleSheet.create({
  body: { position: 'absolute', borderRadius: 8 },
  prop: { position: 'absolute', width: TARGET, height: TARGET, borderRadius: TARGET / 2, alignItems: 'center', justifyContent: 'center' },
  propMark: { width: 30, height: 30, borderRadius: 15, borderWidth: 1 },
  focus: { borderWidth: 2, borderColor: worldColors.paper },
  signature: { position: 'absolute', bottom: 8, right: 0 },
  caption: { position: 'absolute', top: 2, right: 0, maxWidth: '62%' },
  captionText: { color: worldColors.paper, fontFamily: volt.font.technical, fontSize: 9, lineHeight: 14 },
  error: { position: 'absolute', top: 0, left: 0, right: 0, padding: 8, backgroundColor: worldColors.ink, flexDirection: 'row', alignItems: 'center', gap: 8 },
  errorText: { flex: 1, color: worldColors.paper, fontFamily: volt.font.technical, fontSize: 11, lineHeight: 16 },
});
