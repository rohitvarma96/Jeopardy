import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { usePlayerStore } from '../../store/player-store';
import { volt } from '../../theme';
import { cutline } from '../../theme/cutline';
import { AppText } from '../ui';
import { PressTravel, RelayMotion } from '../ui/RelayFeedback';
import { DOCK_ARC_MS, dockArcFrame, type DockArc } from './dock-arc';
import { worldColors } from './SceneControls';
import { WorldIcon, type WorldIconName } from './WorldIcon';

const dockRest = require('../../../assets/images/relay-interface/cutline-key.png');
const dockSelected = require('../../../assets/images/relay-interface/cutline-key-active.png');

const destinations: readonly { name: string; label: string; icon: WorldIconName }[] = [
  { name: 'arena', label: 'Arena', icon: 'arena' }, { name: 'brawlers', label: 'Brawlers', icon: 'brawlers' },
  { name: 'armory', label: 'Armory', icon: 'armory' }, { name: 'vault', label: 'Vault', icon: 'vault' },
  { name: 'career', label: 'Career', icon: 'career' },
];

export function WorldNav({ state, emitter, navigateToTab }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const pending = usePlayerStore((store) => store.matches.filter((match) => match.capsule && !match.capsule.opened).length);
  const motion = useContext(RelayMotion);
  const selected = destinations.findIndex((destination) => destination.name === state.routes[state.index].name);
  if (selected === -1) throw Error(`Missing selected world destination: ${state.routes[state.index].name}`);
  const [width, setWidth] = useState(0);
  const pitch = width / destinations.length;
  const enabled = motion && pitch > 0;
  const previous = useRef(selected);
  const progress = useSharedValue(1);
  const arc = useSharedValue<DockArc>({ from: selected, to: selected, source: selected, charge: 1 });
  useLayoutEffect(() => {
    const source = previous.current;
    previous.current = selected;
    if (!enabled) {
      cancelAnimation(progress);
      arc.set({ from: selected, to: selected, source: selected, charge: 1 });
      progress.set(1);
    } else if (source !== selected) {
      const current = dockArcFrame(arc.get(), progress.get());
      cancelAnimation(progress);
      arc.set({ from: current.position, to: selected, source, charge: current.receive });
      progress.set(0);
      progress.set(withTiming(1, { duration: DOCK_ARC_MS, easing: Easing.linear }));
    }
  }, [arc, enabled, progress, selected]);
  useEffect(() => () => cancelAnimation(progress), [progress]);
  const carrier = useAnimatedStyle(() => {
    const frame = dockArcFrame(arc.get(), progress.get());
    return {
      opacity: enabled ? frame.signal : 0,
      transform: [{ translateX: (frame.position + .5) * pitch - 22 }, { scaleX: frame.direction }],
    };
  }, [enabled, pitch]);
  return <View accessibilityRole="tablist" testID="world-navigation" style={[styles.nav, {
    paddingBottom: Math.max(4, insets.bottom), paddingLeft: Math.max(4, insets.left), paddingRight: Math.max(4, insets.right),
  }]}>
    <View pointerEvents="none" style={[styles.rail, { left: Math.max(12, insets.left), right: Math.max(12, insets.right) }]}>
      <View style={styles.railStart} /><View style={styles.railEnd} />
    </View>
    <View style={styles.row} onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}>
      {destinations.map((destination, index) => {
        const route = state.routes.find((entry) => entry.name === destination.name);
        if (!route) throw new Error(`Missing world destination: ${destination.name}`);
        const focused = index === selected;
        return <Pressable key={route.key} accessibilityRole="tab" accessibilityLabel={`${destination.label} tab`}
          aria-selected={focused} accessibilityState={{ selected: focused }}
          onPress={() => {
            const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
            if (!focused && !event.defaultPrevented) navigateToTab(route.key);
          }}
          onLongPress={() => emitter.emit({ type: 'tabLongPress', target: route.key })}
          style={styles.item}>
          {({ pressed }) => <>
            <DockFace destination={destination} pressed={pressed} />
            <DockCharge destination={destination} pressed={pressed} focused={focused} enabled={enabled}
              index={index} pitch={pitch} progress={progress} arc={arc} />
            {destination.name === 'vault' && pending > 0 ? <View style={styles.badge}><AppText allowFontScaling={false} style={styles.badgeText}>{pending}</AppText></View> : null}
          </>}
        </Pressable>;
      })}
      <Animated.View testID="world-tab-carrier" pointerEvents="none" aria-hidden style={[styles.carrier, carrier]}>
        <View style={styles.carrierTrail} /><View style={styles.carrierRail} /><View style={styles.carrierTip} />
      </Animated.View>
    </View>
  </View>;
}

function DockFace({ destination, pressed, charged = false }: {
  destination: (typeof destinations)[number]; pressed: boolean; charged?: boolean;
}) {
  return <View style={styles.face} pointerEvents="none" aria-hidden importantForAccessibility="no-hide-descendants">
    <View style={[styles.plate, pressed && styles.contact]}>
      <Image source={charged ? dockSelected : dockRest} accessible={false} resizeMode="stretch" style={styles.art} />
    </View>
    <PressTravel pointerEvents="none" pressed={pressed}>
      <WorldIcon name={destination.icon} size={22} color={charged ? worldColors.ink : cutline.white} />
    </PressTravel>
    <AppText allowFontScaling={false} style={[styles.label, charged && styles.keyLabel]}>{destination.label.toUpperCase()}</AppText>
  </View>;
}

function DockCharge({ destination, pressed, focused, enabled, index, pitch, progress, arc }: {
  destination: (typeof destinations)[number]; pressed: boolean; focused: boolean; enabled: boolean; index: number; pitch: number;
  progress: SharedValue<number>; arc: SharedValue<DockArc>;
}) {
  const travel = useAnimatedStyle(() => {
    if (!enabled) return { opacity: focused ? 1 : 0, transform: [{ translateX: 0 }] };
    const route = arc.get();
    const frame = dockArcFrame(route, progress.get());
    const reveal = index === route.to ? frame.receive : index === route.source ? frame.send : 0;
    return { opacity: reveal > 0 ? 1 : 0, transform: [{ translateX: (reveal - 1) * pitch * frame.direction }] };
  }, [enabled, focused, index, pitch]);
  // Counter-travel the painted face so clipping changes, but the art and lettering never stretch.
  const anchor = useAnimatedStyle(() => {
    const route = arc.get(), frame = dockArcFrame(route, progress.get());
    const reveal = index === route.to ? frame.receive : index === route.source ? frame.send : 0;
    return { transform: [{ translateX: enabled ? (1 - reveal) * pitch * frame.direction : 0 }] };
  }, [enabled, index, pitch]);
  const edge = useAnimatedStyle(() => {
    const route = arc.get(), frame = dockArcFrame(route, progress.get());
    return { opacity: enabled && index === route.to ? frame.flare : 0,
      transform: [{ translateX: frame.direction === 1 ? pitch - 9 : 5 }, { skewX: '-16deg' }] };
  }, [enabled, index, pitch]);
  return <View style={styles.clip} pointerEvents="none">
    <Animated.View testID={focused ? 'world-tab-seat' : undefined} style={[styles.clip, travel]} pointerEvents="none">
      <Animated.View style={[StyleSheet.absoluteFill, anchor]} pointerEvents="none">
        <DockFace destination={destination} pressed={pressed} charged />
      </Animated.View>
      <Animated.View aria-hidden style={[styles.ignition, edge]} />
    </Animated.View>
  </View>;
}

const styles = StyleSheet.create({
  nav: { backgroundColor: cutline.ink, borderTopWidth: 1, borderTopColor: cutline.rule, paddingTop: 2 },
  row: { flexDirection: 'row', alignSelf: 'center', width: '100%', maxWidth: 650 },
  item: { flex: 1, minWidth: 0, minHeight: 58 },
  face: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', gap: 3, paddingTop: 5 },
  clip: { ...StyleSheet.absoluteFill, overflow: 'hidden' },
  plate: { position: 'absolute', top: 2, bottom: 1, left: '4%', right: '4%' },
  art: { width: '100%', height: '100%' },
  contact: { opacity: .65 },
  keyLabel: { color: worldColors.ink },
  label: { fontFamily: volt.font.display, fontSize: 13, lineHeight: 14, letterSpacing: .35, color: cutline.white },
  rail: { position: 'absolute', top: 0, height: 1, flexDirection: 'row', justifyContent: 'space-between' },
  railStart: { width: 26, backgroundColor: cutline.red },
  railEnd: { width: 26, backgroundColor: cutline.edge },
  carrier: { position: 'absolute', left: 0, width: 38, height: 8, top: -1, justifyContent: 'center' },
  carrierTrail: { position: 'absolute', left: 0, right: 7, height: 2, top: 3, backgroundColor: '#6A8648' },
  carrierRail: { position: 'absolute', left: 12, right: 4, height: 3, top: 2, backgroundColor: cutline.lime },
  carrierTip: { position: 'absolute', width: 8, height: 6, right: 0, top: 0, backgroundColor: '#E4FFA6', transform: [{ skewX: '-28deg' }] },
  ignition: { position: 'absolute', width: 4, top: 9, bottom: 8, backgroundColor: '#FFFFCF', borderLeftWidth: 1, borderLeftColor: '#FFF' },
  badge: { position: 'absolute', top: 4, right: '15%', backgroundColor: worldColors.pink, paddingHorizontal: 3, minWidth: 14, alignItems: 'center' },
  badgeText: { color: worldColors.ink, fontSize: 8, lineHeight: 13, fontWeight: '700' },
});
