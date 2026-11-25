import { useState, type Ref } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import type { FighterId } from '../../game/types/fighter';
import { FighterArt } from '../fighters/FighterArt';
import { HomeRigPerformance } from './HomeRigPerformance';
import { isHomeRigFighter } from './home-rig';
import { LivingBrawler } from './LivingBrawler';
import { NightbladePerformance } from './NightbladePerformance';
import { SagePerformance } from './SagePerformance';

export type BrawlerPerformanceHandle = { ready: () => void };

/** Every Brawler now has an authored home performance (Sage, Nightblade and the four home rigs). */
export function hasAuthoredPerformance(fighterId: FighterId) {
  return fighterId === 'arcane' || deploysReadyCue(fighterId);
}

/** Brawlers whose performance also plays the nonblocking ready cue during opponent acquisition. */
export function deploysReadyCue(fighterId: FighterId) {
  return fighterId === 'shadow' || isHomeRigFighter(fighterId);
}

export function BrawlerStage({ fighterId, mirror = false, animated = false, interactive = false, deployment = false, onInspect, ref }: {
  fighterId: FighterId; mirror?: boolean; animated?: boolean; interactive?: boolean; deployment?: boolean; onInspect?: () => void;
  ref?: Ref<BrawlerPerformanceHandle>;
}) {
  const [size, setSize] = useState({ width: 180, height: 240 });
  const height = Math.max(1, Math.min(size.height - 4, size.width * 1.65));
  return <View testID="brawler-stage" style={styles.stage} onLayout={(event) => {
    const { width, height: measured } = event.nativeEvent.layout;
    if (width > 0 && measured > 0) setSize((current) => current.width === width && current.height === measured ? current : { width, height: measured });
  }}>
    <View pointerEvents="none" style={styles.orbit} />
    <View pointerEvents="none" style={styles.floor} />
    {fighterId === 'shadow' && (interactive || deployment) && !mirror
      ? <NightbladePerformance width={size.width} height={size.height} allowed={animated} deployment={deployment} ref={ref} />
      : isHomeRigFighter(fighterId) && (interactive || deployment) && !mirror
      ? <HomeRigPerformance key={fighterId} fighter={fighterId} width={size.width} height={size.height}
        allowed={animated} deployment={deployment} ref={ref} />
      : interactive && fighterId === 'arcane' && !mirror
      ? <SagePerformance width={size.width} height={size.height} artHeight={height} allowed={animated} ref={ref} />
      : <Pressable disabled={!onInspect} accessibilityRole={onInspect ? 'button' : undefined}
        accessibilityLabel={onInspect ? 'Inspect Brawler' : undefined} onPress={onInspect}
        style={styles.presentation}>
        {animated && !mirror ? <LivingBrawler fighterId={fighterId} width={size.width} height={size.height} artHeight={height} />
          : <View style={mirror ? styles.mirror : undefined}><FighterArt fighterId={fighterId} height={height} /></View>}
      </Pressable>}
  </View>;
}
const styles = StyleSheet.create({
  stage: { flex: 1, minHeight: 0, minWidth: 0, alignItems: 'center', justifyContent: 'flex-end' },
  orbit: { position: 'absolute', width: '86%', aspectRatio: 1, borderRadius: 500, top: '9%', borderWidth: 1, borderColor: '#FF287B70', backgroundColor: '#FF287B0A' },
  floor: { position: 'absolute', bottom: 3, width: '72%', height: 12, borderRadius: 100, backgroundColor: '#050811BB', borderBottomWidth: 1, borderBottomColor: '#EEFA3660', transform: [{ scaleY: 0.6 }] },
  mirror: { transform: [{ scaleX: -1 }] },
  presentation: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'flex-end' },
});
