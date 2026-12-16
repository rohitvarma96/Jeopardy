import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated';

import { AppText } from '../ui/AppText';
import type { CombatCue } from './combatFeedback';

/** How long a word stays on screen after contact; a signature's name stays a little longer to read. */
const WORD_MS = 500;
const NAME_MS = 800;

/** The width a callout of `text` needs at `size` px in the Bangers face, plate included. */
function stampWidth(text: string, size: number) {
  return text.length * size * .42 + size * .65;
}

/** A font size that fits `text` on one line inside `width`, capped at `size`. */
export function fitWord(text: string, size: number, width: number) {
  return Math.max(14, Math.min(size, width * .92 / (text.length * .42 + .65)));
}

/** The stamp itself: a skewed plate behind a comic word. */
function Stamp({ label, size, width, tone }: { label: string; size: number; width: number; tone: 'strike' | 'block' | 'ko' | 'name' }) {
  const fitted = fitWord(label, size, width);
  return <View style={styles.stamp}>
    <View style={[styles.plate, { width: Math.min(width * .96, stampWidth(label, fitted)), height: fitted * .85 },
      tone === 'block' && styles.blockPlate, tone === 'ko' && styles.koPlate, tone === 'name' && styles.namePlate]} />
    <AppText allowFontScaling={false} numberOfLines={1} adjustsFontSizeToFit
      style={[styles.word, { fontSize: fitted, lineHeight: fitted * 1.1, maxWidth: width * .94 },
        tone === 'block' && styles.block, tone === 'ko' && styles.ko, tone === 'name' && styles.name]}>{label}</AppText>
  </View>;
}

/**
 * The word stamped at contact: STRIKE, BLOCK, a signature's name (THORN VOLLEY!), or KO for the
 * finishing blow. `name` is the attacker's signature.
 */
export function ImpactWord({ cue, elapsed, motionEnabled, height, width, top, name, study = false, untilMs }: {
  cue: CombatCue; elapsed: SharedValue<number>; motionEnabled: boolean; height: number; width: number; top: number;
  name: string; study?: boolean; untilMs?: number;
}) {
  const named = !cue.blocked && !cue.finishing && cue.move === 'signature';
  const lasts = named ? NAME_MS : WORD_MS;
  const label = cue.blocked ? 'BLOCK' : cue.finishing ? 'KO' : named ? `${name.toUpperCase()}!` : 'STRIKE';
  // Leave the contact point clear even on a shallow phone arena.
  const size = Math.min(cue.finishing ? 44 : 30, Math.max(14, height * .135), width / (label.length * .56 + 1.8));
  const offset = Math.max(0, Math.min(height - top - size * 1.65, height * .26));
  const side = cue.attacker === 'player' ? -1 : 1;
  const animation = useAnimatedStyle(() => {
    const time = elapsed.value - cue.contactMs;
    const visible = time >= 0 && (untilMs === undefined || elapsed.value < untilMs) && (cue.finishing || time < lasts);
    const pop = motionEnabled ? Math.max(0, Math.min(1, time / 125)) : 1;
    const fade = Math.max(0, Math.min(1, (time - lasts + 160) / 160));
    return {
      opacity: motionEnabled ? visible ? 1 - fade : 0 : 1,
      transform: [
        { translateX: named ? 0 : side * width * (.27 + .035 * (1 - pop)) },
        { translateY: offset - (motionEnabled ? fade * 7 : 0) },
        { scale: 1 + .12 * (1 - pop) }, { rotate: named ? '-3deg' : '-7deg' },
      ],
    };
  });
  if (!study && !cue.blocked && cue.damage <= 0) return null;
  return <Animated.View testID={`impact-word-${cue.key}`} pointerEvents="none"
    accessible={false} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden
    style={[styles.container, { top }, animation]}>
    <Stamp label={label} size={size} width={width} tone={cue.blocked ? 'block' : cue.finishing ? 'ko' : named ? 'name' : 'strike'} />
  </Animated.View>;
}

/**
 * A finisher calls its name as it begins, over the dimmed arena, and gives way just before the
 * blow lands (when KO takes over).
 */
export function FinisherCallout({ cue, elapsed, motionEnabled, height, width, top, name }: {
  cue: CombatCue; elapsed: SharedValue<number>; motionEnabled: boolean; height: number; width: number; top: number; name: string;
}) {
  const animation = useAnimatedStyle(() => {
    const time = elapsed.value - cue.delayMs - 120, until = cue.contactMs - cue.delayMs - 260;
    const pop = Math.max(0, Math.min(1, time / 140));
    const opacity = time < 0 || time > until ? 0 : Math.min(1, time / 90, (until - time) / 160);
    return {
      opacity: motionEnabled ? opacity : 0,
      transform: [{ scale: 1.35 - Math.sin(pop * Math.PI / 2) * .35 }, { rotate: '-5deg' }],
    };
  });
  if (!motionEnabled) return null;
  const size = Math.max(20, Math.min(38, height * .15));
  return <Animated.View testID={`finisher-callout-${cue.key}`} pointerEvents="none"
    accessible={false} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden
    style={[styles.container, { top }, animation]}>
    <Stamp label={`${name.toUpperCase()}!`} size={size} width={width} tone="name" />
  </Animated.View>;
}

const styles = StyleSheet.create({
  container: { position: 'absolute', width: '100%', alignItems: 'center' },
  stamp: { alignItems: 'center', justifyContent: 'center' },
  plate: { position: 'absolute', backgroundColor: '#10131AE8', borderBottomWidth: 3, borderBottomColor: '#FF287B', transform: [{ skewX: '-12deg' }, { rotate: '-2deg' }] },
  blockPlate: { borderBottomColor: '#9CE2EF' },
  koPlate: { backgroundColor: '#FF354F', borderBottomColor: '#E9FF3C' },
  namePlate: { backgroundColor: '#10131AF2', borderBottomColor: '#E9FF3C' },
  word: {
    fontFamily: 'Bangers', color: '#F1F0E8', letterSpacing: 2, textAlign: 'center',
    textShadowColor: '#11141D', textShadowOffset: { width: 4, height: 4 }, textShadowRadius: 2,
  },
  block: { color: '#9CE2EF' },
  ko: { color: '#E9FF3C', textShadowColor: '#BC1938' },
  name: { color: '#E9FF3C', letterSpacing: 1.5 },
});
