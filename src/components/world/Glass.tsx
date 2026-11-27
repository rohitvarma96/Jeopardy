import { useContext, useEffect } from 'react';
import { StyleSheet, View, type StyleProp, type ViewProps, type ViewStyle } from 'react-native';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';

import { volt } from '../../theme';
import { cutline } from '../../theme/cutline';
import { AppText } from '../ui/AppText';
import { RelayMotion } from '../ui/RelayFeedback';

/**
 * Translucent chrome: a hairline-edged glass fill that lets whatever art or scene sits behind it
 * (a Brawler portrait, a poster, a dimmed overlay scrim) read through the UI, Valorant-lobby style.
 */
export function GlassPanel({ tone = 'soft', edge, style, children, ...props }: ViewProps & {
  tone?: 'soft' | 'strong'; edge?: string; style?: StyleProp<ViewStyle>; children?: React.ReactNode;
}) {
  return <View {...props} style={[styles.base, tone === 'strong' ? styles.strong : styles.soft,
    edge ? { borderTopWidth: 2, borderTopColor: edge } : null, style]}>
    {children}
  </View>;
}

export type PillTone = 'ready' | 'searching' | 'idle' | 'alert';

const pillColor: Record<PillTone, string> = {
  ready: cutline.confirm, searching: cutline.lime, idle: cutline.muted, alert: cutline.warning,
};

/** A dot-and-label status chip, e.g. the READY / SEARCHING tags on a lobby banner. */
export function StatusPill({ label, tone = 'idle', pulse = false, style }: {
  label: string; tone?: PillTone; pulse?: boolean; style?: StyleProp<ViewStyle>;
}) {
  const dot = pillColor[tone];
  return <View style={[styles.pill, { borderColor: `${dot}4D` }, style]}>
    <PillDot color={dot} pulse={pulse} />
    <AppText allowFontScaling={false} style={[styles.pillText, { color: dot }]}>{label.toUpperCase()}</AppText>
  </View>;
}

function PillDot({ color, pulse }: { color: string; pulse: boolean }) {
  const motion = useContext(RelayMotion);
  const enabled = motion && pulse;
  const amount = useSharedValue(1);
  useEffect(() => {
    if (!enabled) { cancelAnimation(amount); amount.set(1); return; }
    amount.set(withRepeat(withTiming(0.3, { duration: 650, easing: Easing.inOut(Easing.sin) }), -1, true));
    return () => cancelAnimation(amount);
  }, [amount, enabled]);
  const glow = useAnimatedStyle(() => ({ opacity: amount.get() }));
  return <Animated.View style={[styles.dot, { backgroundColor: color }, glow]} />;
}

const styles = StyleSheet.create({
  base: { borderWidth: 1 },
  soft: { backgroundColor: cutline.glass, borderColor: cutline.glassRule },
  strong: { backgroundColor: cutline.glassStrong, borderColor: cutline.glassRule },
  pill: {
    flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start',
    paddingVertical: 3, paddingHorizontal: 9, borderRadius: 999, borderWidth: 1, backgroundColor: cutline.glass,
  },
  dot: { width: 6, height: 6, borderRadius: 3 },
  pillText: { fontFamily: volt.font.technical, fontSize: 10, lineHeight: 13, letterSpacing: 1 },
});
