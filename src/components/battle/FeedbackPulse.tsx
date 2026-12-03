import { useEffect, type ReactNode } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withSequence, withTiming, type SharedValue } from 'react-native-reanimated';

export function FeedbackPulse({
  eventKey, motionEnabled, children, style, elapsed,
}: {
  eventKey: string;
  /** Total pulse length: a third to swell, the rest to settle. */
  durationMs?: number;
  motionEnabled: boolean;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  elapsed?: SharedValue<number>;
}) {
  const emphasis = useSharedValue(0);

  useEffect(() => {
    emphasis.value = 0;
    if (motionEnabled && !elapsed) {
      emphasis.value = withSequence(withTiming(1, { duration: 110 }), withTiming(0, { duration: 220 }));
    }
    return () => cancelAnimation(emphasis);
  }, [eventKey, motionEnabled, emphasis, elapsed]);
  const animatedStyle = useAnimatedStyle(() => {
    const time = elapsed?.get() ?? 0;
    const pulse = elapsed ? motionEnabled ? Math.max(0, Math.min(time / 110, (330 - time) / 220)) : 0 : emphasis.get();
    return { transform: [{ scale: 1 + pulse * .025 }] };
  });

  return <Animated.View pointerEvents="none" style={[style, animatedStyle]}>{children}</Animated.View>;
}
