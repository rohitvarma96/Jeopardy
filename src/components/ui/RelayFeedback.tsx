import { createContext, useContext, useEffect, useRef } from 'react';
import { StyleSheet, View, type ColorValue, type ViewProps } from 'react-native';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

export const RelayMotion = createContext(false);

type Travel = 'plate' | 'glyph' | 'gear' | 'back' | 'next' | 'latch';

export function PressTravel({ pressed, kind = 'glyph', motionEnabled, style, ...props }: ViewProps & {
  pressed: boolean; kind?: Travel; motionEnabled?: boolean;
}) {
  const preference = useContext(RelayMotion);
  const enabled = motionEnabled ?? preference;
  const depth = useSharedValue(0);
  const wasPressed = useRef(false);
  useEffect(() => {
    if (!enabled) {
      cancelAnimation(depth);
      depth.set(0);
      wasPressed.current = false;
    } else if (pressed !== wasPressed.current) {
      wasPressed.current = pressed;
      depth.set(withTiming(pressed ? 1 : 0, { duration: pressed ? 75 : 130, easing: Easing.out(Easing.cubic) }));
    }
  }, [depth, enabled, pressed]);
  useEffect(() => () => cancelAnimation(depth), [depth]);
  const travel = useAnimatedStyle(() => {
    const d = enabled ? depth.get() : 0;
    return {
      transform: [
        { translateX: kind === 'back' ? -3 * d : kind === 'next' ? 3 * d : 0 },
        { translateY: (kind === 'plate' ? 2.5 : kind === 'glyph' || kind === 'latch' ? 1.5 : 0) * d },
        { rotate: `${kind === 'gear' ? 12 * d : 0}deg` },
        { scaleX: 1 - (kind === 'glyph' ? .06 : kind === 'latch' ? .012 : 0) * d },
        { scaleY: 1 - (kind === 'plate' ? .05 : kind === 'glyph' ? .06 : kind === 'latch' ? .012 : 0) * d },
      ],
    };
  });
  return <Animated.View {...props} style={[style, travel]} />;
}

function useCommitCue(enabled: boolean, duration = 200) {
  const amount = useSharedValue(enabled ? 0 : 1);
  const first = useRef(true);
  useEffect(() => {
    if (first.current && enabled) {
      amount.set(0);
      amount.set(withTiming(1, { duration, easing: Easing.out(Easing.cubic) }));
    } else amount.set(1);
    first.current = false;
    return () => cancelAnimation(amount);
  }, [amount, duration, enabled]);
  return amount;
}

type CueProps = Pick<ViewProps, 'style' | 'testID' | 'children'> & { motionEnabled?: boolean };

export function RelayStroke({ color, style, testID, motionEnabled }: CueProps & { color: ColorValue }) {
  const preference = useContext(RelayMotion);
  const enabled = motionEnabled ?? preference;
  const amount = useCommitCue(enabled);
  const stroke = useAnimatedStyle(() => {
    const p = enabled ? amount.get() : 1;
    return { opacity: .62 + .38 * p, transform: [{ scaleX: .16 + .84 * p }] };
  });
  return <View testID={testID} style={style} pointerEvents="none">
    <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: color }, stroke]} />
  </View>;
}

export function RelaySeal({ style, testID, children, motionEnabled }: CueProps) {
  const preference = useContext(RelayMotion);
  const enabled = motionEnabled ?? preference;
  const amount = useCommitCue(enabled);
  const seal = useAnimatedStyle(() => {
    const p = enabled ? amount.get() : 1;
    return { opacity: .72 + .28 * p, transform: [{ scale: 1.16 - .16 * p }] };
  });
  return <Animated.View testID={testID} style={[style, seal]} pointerEvents="none"
    accessible={false} importantForAccessibility="no-hide-descendants">{children}</Animated.View>;
}

export function RelayGlint({ color }: { color: ColorValue }) {
  const enabled = useContext(RelayMotion);
  const amount = useCommitCue(enabled, 310);
  const beam = useAnimatedStyle(() => {
    const p = amount.get();
    return {
      opacity: enabled ? Math.sin(Math.PI * p) * .58 : 0,
      transform: [{ translateX: (2 * p - 1) * 105 }, { skewX: '-21deg' }],
    };
  });
  return <View pointerEvents="none" aria-hidden style={styles.receiver}>
    <Animated.View style={[styles.glint, { borderColor: color }, beam]} />
  </View>;
}

export function RelayReceiver({ color }: { color: ColorValue }) {
  const enabled = useContext(RelayMotion);
  const amount = useCommitCue(enabled, 720);
  const sweep = useAnimatedStyle(() => {
    const p = amount.get();
    return {
      opacity: enabled ? .6 * Math.sin(p * Math.PI) : 0,
      transform: [{ translateY: (p - .5) * 92 }, { scaleX: .64 + .36 * p }],
    };
  });
  return <View testID="relay-receiver" style={styles.receiver} pointerEvents="none">
    <View style={[styles.receiverCorner, styles.cornerStart, { borderColor: color }]} />
    <View style={[styles.receiverCorner, styles.cornerEnd, { borderColor: color }]} />
    <Animated.View style={[styles.scanBand, { borderColor: color }, sweep]} />
  </View>;
}

export function RelayClamps({ color, phase, testID }: { color: ColorValue; phase: 'preview' | 'writing' | 'seated'; testID?: string }) {
  const enabled = useContext(RelayMotion);
  const spread = phase === 'preview' ? 8 : phase === 'writing' ? 6 : 0;
  const jaw = useSharedValue(0);
  useEffect(() => {
    jaw.set(enabled ? withTiming(spread, { duration: 235, easing: Easing.out(Easing.cubic) }) : spread);
    return () => cancelAnimation(jaw);
  }, [enabled, jaw, spread]);
  const left = useAnimatedStyle(() => ({ transform: [{ translateX: -(enabled ? jaw.get() : spread) }] }));
  const right = useAnimatedStyle(() => ({ transform: [{ translateX: enabled ? jaw.get() : spread }] }));
  return <View testID={testID} pointerEvents="none" accessible={false} style={StyleSheet.absoluteFill} importantForAccessibility="no-hide-descendants">
    <Animated.View style={[styles.bracket, styles.left, { borderColor: color }, left]} />
    <Animated.View style={[styles.bracket, styles.right, { borderColor: color }, right]} />
  </View>;
}

const styles = StyleSheet.create({
  receiver: { ...StyleSheet.absoluteFill, overflow: 'hidden' },
  receiverCorner: { position: 'absolute', width: 34, height: 27 },
  cornerStart: { top: 10, left: 10, borderTopWidth: 2, borderLeftWidth: 3 },
  cornerEnd: { bottom: 10, right: 10, borderBottomWidth: 2, borderRightWidth: 3 },
  scanBand: { position: 'absolute', top: '47%', left: '4%', right: '4%', height: 25,
    borderBottomWidth: 3, borderTopWidth: 1, backgroundColor: '#EEFA3633' },
  glint: { position: 'absolute', top: 0, bottom: 0, width: '25%', left: '37.5%',
    borderLeftWidth: 3, borderRightWidth: 1, backgroundColor: '#F3FFF922' },
  bracket: { position: 'absolute', top: '24%', bottom: '24%', width: 10, borderWidth: 3 },
  left: { left: 14, borderRightWidth: 0 },
  right: { right: 14, borderLeftWidth: 0 },
});
