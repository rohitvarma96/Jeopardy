import { useEffect, type ReactNode } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withSequence, withTiming, type SharedValue } from 'react-native-reanimated';

export function FeedbackPulse({
  eventKey, motionEnabled, wrong = false, interactive = false, children, style, elapsed, durationMs = 330,
}: {
  eventKey: string;
  /** Total pulse length: a third to swell, the rest to settle. */
  durationMs?: number;
  motionEnabled: boolean;
  wrong?: boolean;
  interactive?: boolean;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  elapsed?: SharedValue<number>;
}) {
  const emphasis = useSharedValue(0);
  const shake = useSharedValue(0);

  useEffect(() => {
    emphasis.value = 0;
    shake.value = 0;
    if (motionEnabled && !elapsed) {
      emphasis.value = withSequence(withTiming(1, { duration: durationMs / 3 }), withTiming(0, { duration: durationMs * 2 / 3 }));
      if (wrong) {
        shake.value = withSequence(
          withTiming(-3, { duration: 50 }), withTiming(3, { duration: 70 }), withTiming(0, { duration: 80 }),
        );
      }
    }
    return () => {
      cancelAnimation(emphasis);
      cancelAnimation(shake);
    };
  }, [eventKey, motionEnabled, wrong, emphasis, shake, elapsed, durationMs]);
  const animatedStyle = useAnimatedStyle(() => {
    const time = elapsed?.get() ?? 0;
    const pulse = elapsed ? motionEnabled ? Math.max(0, Math.min(time / 110, (330 - time) / 220)) : 0 : emphasis.get();
    return { transform: [{ translateX: shake.get() }, { scale: 1 + pulse * .025 }] };
  });

  return <Animated.View pointerEvents={interactive ? 'auto' : 'none'} style={[style, animatedStyle]}>{children}</Animated.View>;
}
