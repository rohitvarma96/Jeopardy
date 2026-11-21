import { useEffect, useRef, type ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  cancelAnimation, Easing, useAnimatedStyle, useSharedValue, withDelay, withTiming, type SharedValue,
} from 'react-native-reanimated';

import { getCategory } from '../../data/categories';
import { useSceneMotion } from '../../hooks/useBattleMotion';
import type { DraftCategory } from '../../game/types/match';
import { volt } from '../../theme';
import { AppText } from '../ui';
import { worldColors } from './SceneControls';
import { WorldIcon } from './WorldIcon';

/**
 * Shared commitment vocabulary (MOTION_AND_INTERACTION_PLAN section 11). Durations are the
 * plan's art-direction targets. Every clock here is cosmetic: callers commit state, saves and
 * navigation first, and nothing waits for these values.
 */
export const COMMIT_MS = { stamp: 300, belt: 360, seal: 560, fit: 520, versus: 800, reveal: 170, career: 900 } as const;

export function clamp01(value: number) {
  'worklet';
  return Math.max(0, Math.min(1, value));
}

/** Local 0..1 progress for the part of a shared clock between `start` and `end`. */
export function span(progress: number, start: number, end: number) {
  'worklet';
  return clamp01((progress - start) / (end - start));
}

export type SceneMotion = { enabled: boolean; ready: boolean };
type CommitOptions = { duration: number; delay?: number; animate?: boolean };

/**
 * Plays 0 -> 1 once per distinct `eventKey`. A null key parks at 0 while motion is possible, or at
 * the settled state when it is not. Until the motion preference is known the event waits instead
 * of being consumed. Reduced motion, blur, background and `animate: false` present the settled
 * state immediately; a key that already played is never replayed.
 */
export function useCommitClock(eventKey: string | null, { duration, delay = 0, animate = true }: CommitOptions,
  { enabled, ready }: SceneMotion): SharedValue<number> {
  const progress = useSharedValue(0);
  const played = useRef<string | null>(null);
  useEffect(() => {
    cancelAnimation(progress);
    if (!eventKey) {
      played.current = null;
      progress.set(enabled || !ready ? 0 : 1);
      return;
    }
    if (!animate || played.current === eventKey) {
      played.current = eventKey;
      progress.set(1);
      return;
    }
    if (!ready) {
      progress.set(0);
      return;
    }
    played.current = eventKey;
    if (!enabled) {
      progress.set(1);
      return;
    }
    progress.set(0);
    progress.set(withDelay(delay, withTiming(1, { duration, easing: Easing.out(Easing.cubic) })));
    return () => cancelAnimation(progress);
  }, [eventKey, animate, enabled, ready, duration, delay, progress]);
  return progress;
}

/** `useCommitClock` with this screen's own focus/background/reduced-motion lifecycle. */
export function useCommitProgress(eventKey: string | null, options: CommitOptions): SharedValue<number> {
  return useCommitClock(eventKey, options, useSceneMotion());
}

const decorative = { accessible: false, accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants' } as const;
type Tone = 'acid' | 'pink' | 'paper' | 'ink';
const toneColor: Record<Tone, string> = { acid: worldColors.acid, pink: worldColors.pink, paper: worldColors.paper, ink: worldColors.ink };

/** A short Bangers word on a skewed ink plate that lands with a 1.35 -> 1 stamp. */
export function StampWord({ label, progress, start = 0, end = 1, tone = 'acid', size = 12, style }: {
  label: string; progress: SharedValue<number>; start?: number; end?: number; tone?: Tone; size?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const motion = useAnimatedStyle(() => {
    const p = span(progress.get(), start, end);
    return { opacity: p, transform: [{ scale: 1.35 - p * .35 }, { rotate: '-6deg' }] };
  });
  return <Animated.View pointerEvents="none" {...decorative} style={[styles.stamp, style, motion]}>
    <View style={[styles.stampPlate, { borderBottomColor: toneColor[tone] }]} />
    <AppText allowFontScaling={false} style={[styles.stampText, { color: toneColor[tone], fontSize: size, lineHeight: size * 1.15 }]}>
      {label}
    </AppText>
  </Animated.View>;
}

const chips = [[-18, -14, 4], [16, -18, 3], [22, 10, 5]] as const;

/** One angled ink scar drawn across a crest, with three small chips that break away. */
export function BanSlash({ progress }: { progress: SharedValue<number> }) {
  const stroke = useAnimatedStyle(() => ({
    transform: [{ rotate: '-32deg' }, { scaleX: span(progress.get(), 0, .55) }],
  }));
  return <View pointerEvents="none" {...decorative} style={StyleSheet.absoluteFill}>
    <Animated.View testID="ban-slash" style={[styles.slash, stroke]} />
    {chips.map(([x, y, size], index) => <Chip key={index} progress={progress} x={x} y={y} size={size} />)}
  </View>;
}

function Chip({ progress, x, y, size }: { progress: SharedValue<number>; x: number; y: number; size: number }) {
  const motion = useAnimatedStyle(() => {
    const p = span(progress.get(), .35, 1);
    return {
      opacity: p > 0 && p < 1 ? 1 - p : 0,
      transform: [{ translateX: x * p }, { translateY: y * p }, { rotate: `${p * 90}deg` }],
    };
  });
  return <Animated.View style={[styles.chip, { width: size, height: size }, motion]} />;
}

/** A crest frame that locks from a loose 1.18 outline into its committed position. */
export function LockFrame({ progress, tone = 'acid', delayed = 0 }: {
  progress: SharedValue<number>; tone?: Tone; delayed?: number;
}) {
  const motion = useAnimatedStyle(() => {
    const p = span(progress.get(), delayed, Math.min(1, delayed + .6));
    return { opacity: p, transform: [{ scale: 1.18 - p * .18 }] };
  });
  return <Animated.View pointerEvents="none" {...decorative} style={[styles.lock, { borderColor: toneColor[tone] }, motion]} />;
}

/** A compact saved seal (EQUIPPED, LOCKED IN). The surrounding control carries the accessible state. */
export function SavedSeal({ label, progress, start = 0, end = 1, style }: {
  label: string; progress: SharedValue<number>; start?: number; end?: number; style?: StyleProp<ViewStyle>;
}) {
  const motion = useAnimatedStyle(() => {
    const p = span(progress.get(), start, end);
    return { opacity: p, transform: [{ scale: 1.5 - p * .5 }, { rotate: `${-14 + p * 8}deg` }] };
  });
  return <Animated.View pointerEvents="none" {...decorative} testID={`saved-seal-${label}`} style={[styles.seal, style, motion]}>
    <WorldIcon name="equip" size={14} color={worldColors.ink} />
    <AppText allowFontScaling={false} style={styles.sealText}>{label}</AppText>
  </Animated.View>;
}

/** A diagonal print-mask band that sweeps once across its parent, then clears. */
export function PrintWipe({ progress, start = 0, end = .55, tone = 'pink' }: {
  progress: SharedValue<number>; start?: number; end?: number; tone?: Tone;
}) {
  const motion = useAnimatedStyle(() => {
    const p = span(progress.get(), start, end);
    return { opacity: p > 0 && p < 1 ? .9 : 0, left: `${-70 + p * 180}%` };
  });
  return <View pointerEvents="none" {...decorative} style={[StyleSheet.absoluteFill, styles.clip]}>
    <Animated.View style={[styles.wipe, { backgroundColor: toneColor[tone] }, motion]} />
  </View>;
}

const sourceLabel = { player: 'YOU', opponent: 'RIVAL', system: 'SYS' } as const;

/** The actual five drafted categories, stamped in order. Shared by the draft and VS entrance. */
export function CategoryBelt({ categories, progress, start = 0, end = 1, children }: {
  categories: readonly DraftCategory[]; progress: SharedValue<number>; start?: number; end?: number; children?: ReactNode;
}) {
  return <View accessibilityRole="list" accessibilityLabel="Battle categories" style={styles.belt}>
    {categories.map((category, index) => {
      const step = (end - start) / (categories.length + 1);
      return <BeltCrest key={category.categoryId} category={category} progress={progress}
        start={start + index * step} end={start + index * step + step * 2} />;
    })}
    {children}
  </View>;
}

function BeltCrest({ category, progress, start, end }: {
  category: DraftCategory; progress: SharedValue<number>; start: number; end: number;
}) {
  const motion = useAnimatedStyle(() => {
    const p = span(progress.get(), start, end);
    return { opacity: .15 + p * .85, transform: [{ translateY: (1 - p) * -10 }, { scale: 1.2 - p * .2 }] };
  });
  const name = getCategory(category.categoryId).name;
  return <Animated.View accessible accessibilityLabel={`${name}, ${category.source === 'player' ? 'your pick'
    : category.source === 'opponent' ? 'rival pick' : 'system choice'}`} style={[styles.crest, motion]}>
    <WorldIcon name={category.categoryId} size={22} color={category.source === 'opponent' ? worldColors.pink : worldColors.acid} />
    <AppText allowFontScaling={false} style={styles.crestSource}>{sourceLabel[category.source]}</AppText>
  </Animated.View>;
}

const styles = StyleSheet.create({
  stamp: { position: 'absolute', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 5 },
  stampPlate: { ...StyleSheet.absoluteFill, backgroundColor: '#10131AEE', borderBottomWidth: 2, transform: [{ skewX: '-12deg' }] },
  stampText: { fontFamily: 'Bangers', letterSpacing: 1 },
  slash: { position: 'absolute', top: '39%', left: '10%', width: '84%', height: 3, backgroundColor: worldColors.pink },
  chip: { position: 'absolute', top: '42%', left: '48%', backgroundColor: worldColors.pink },
  lock: { ...StyleSheet.absoluteFill, borderWidth: 2 },
  seal: {
    position: 'absolute', flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 3,
    backgroundColor: worldColors.acid, borderWidth: 2, borderColor: worldColors.ink,
  },
  sealText: { color: worldColors.ink, fontFamily: 'Bangers', fontSize: 16, lineHeight: 19, letterSpacing: 1 },
  clip: { overflow: 'hidden' },
  wipe: { position: 'absolute', top: '-10%', bottom: '-10%', width: '55%', transform: [{ skewX: '-18deg' }] },
  belt: { flexDirection: 'row', justifyContent: 'center', gap: 6 },
  crest: {
    width: 44, height: 46, alignItems: 'center', justifyContent: 'center', gap: 1,
    borderWidth: 1, borderColor: '#677183', backgroundColor: '#10131ABB',
  },
  crestSource: { color: worldColors.muted, fontFamily: volt.font.technical, fontSize: 6, lineHeight: 8 },
});
