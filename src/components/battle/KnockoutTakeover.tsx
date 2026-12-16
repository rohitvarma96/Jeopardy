import { useEffect, useState } from 'react';
import { Modal, StyleSheet, View } from 'react-native';
import Animated, {
  Easing, cancelAnimation, runOnJS, useAnimatedReaction, useAnimatedStyle, useSharedValue,
  withSequence, withTiming, type SharedValue,
} from 'react-native-reanimated';

import { volt } from '../../theme';
import { cutline } from '../../theme/cutline';
import { AppText } from '../ui/AppText';
import type { CombatCue } from './combatFeedback';

// Leave the first beat for the arena stamp and the elemental break.
const BREAK_MS = 500;
const HOLD_MS = 1500;
/** Extrusion depth, back to front: deepest shadow first, brightest face last. */
const LAYERS = [
  { offset: 10, color: '#4A0A11' }, { offset: 8, color: '#6B0E18' }, { offset: 6, color: '#8B121F' },
  { offset: 4, color: cutline.red }, { offset: 2, color: cutline.red },
] as const;

/** Both stamps follow the actual finishing hit, even if strikes were queued. */
export function KnockoutTakeover({ cue, elapsed, winner, motionEnabled }: {
  cue: CombatCue; elapsed: SharedValue<number>; winner: boolean; motionEnabled: boolean;
}) {
  const [state, setState] = useState({ key: cue.key, active: false });
  // A new finishing cue resets the stamp; this mirrors React's documented "adjust state
  // during render" pattern instead of a setState-in-effect, which cascades an extra render.
  const live = state.key === cue.key ? state : { key: cue.key, active: false };
  if (live !== state) setState(live);
  const active = live.active;
  const delay = motionEnabled ? BREAK_MS : 0;
  useAnimatedReaction(() => elapsed.get() >= cue.contactMs + delay, (ready, already) => {
    if (ready && !already) runOnJS(setState)({ key: cue.key, active: true });
  }, [cue.key, cue.contactMs, delay]);
  useEffect(() => {
    if (!active) return;
    const timer = setTimeout(() => setState((previous) => previous.key === cue.key ? { ...previous, active: false } : previous), HOLD_MS - delay);
    return () => clearTimeout(timer);
  }, [active, cue.key, delay]);
  const progress = useSharedValue(0);
  const shake = useSharedValue(0);
  useEffect(() => {
    if (!active) return;
    cancelAnimation(progress);
    cancelAnimation(shake);
    if (!motionEnabled) { progress.set(1); shake.set(0); return; }
    progress.set(0);
    progress.set(withTiming(1, { duration: 460, easing: Easing.out(Easing.back(1.8)) }));
    shake.set(withSequence(
      withTiming(1, { duration: 35 }), withTiming(-1, { duration: 35 }), withTiming(.55, { duration: 35 }),
      withTiming(-.3, { duration: 35 }), withTiming(0, { duration: 70 }),
    ));
    return () => { cancelAnimation(progress); cancelAnimation(shake); };
  }, [active, cue.key, motionEnabled, progress, shake]);
  const flash = useAnimatedStyle(() => ({ opacity: motionEnabled ? .16 * Math.max(0, 1 - progress.get() * 2.4) : 0 }));
  const frame = useAnimatedStyle(() => ({
    opacity: Math.min(1, progress.get() * 2),
    transform: [
      { translateX: motionEnabled ? shake.get() * 9 : 0 },
      { scale: .55 + Math.min(1, progress.get()) * .45 },
      { skewX: `${-9 + Math.min(1, progress.get()) * 9}deg` },
    ],
  }));
  const subtitle = useAnimatedStyle(() => ({
    opacity: Math.max(0, Math.min(1, progress.get() * 2 - .6)),
    transform: [{ translateY: (1 - Math.max(0, Math.min(1, progress.get() * 2 - .6))) * 14 }],
  }));
  if (!active) return null;
  return (
    <Modal transparent animationType="none" visible onRequestClose={() => {}}>
      <View testID="knockout-takeover" pointerEvents="none" aria-hidden
        importantForAccessibility="no-hide-descendants" style={styles.root}>
        <Animated.View pointerEvents="none" style={[styles.flash, flash]} />
        <Animated.View pointerEvents="none" style={[styles.stack, frame]}>
          {LAYERS.map((layer, index) => (
            <AppText key={index} allowFontScaling={false}
              style={[styles.word, styles.wordLayer, { color: layer.color, transform: [{ translateX: layer.offset }, { translateY: layer.offset }] }]}>
              K.O.
            </AppText>
          ))}
          <AppText allowFontScaling={false} style={[styles.word, styles.wordFace]}>K.O.</AppText>
        </Animated.View>
        <Animated.View pointerEvents="none" style={[styles.subtitleWrap, subtitle]}>
          <AppText allowFontScaling={false} style={[styles.subtitle, winner ? styles.victory : styles.defeat]}>
            {winner ? 'Victory' : 'Defeat'}
          </AppText>
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#000000A6' },
  flash: { ...StyleSheet.absoluteFill, backgroundColor: cutline.white },
  stack: { alignItems: 'center', justifyContent: 'center' },
  word: {
    fontFamily: 'Bangers', fontSize: 92, lineHeight: 96, letterSpacing: 4,
  },
  wordLayer: { position: 'absolute' },
  wordFace: { color: cutline.white },
  subtitleWrap: { marginTop: 6 },
  subtitle: {
    fontFamily: volt.font.display, fontSize: 30, lineHeight: 33, letterSpacing: 4, textTransform: 'uppercase',
  },
  victory: { color: cutline.lime },
  defeat: { color: cutline.warning },
});
