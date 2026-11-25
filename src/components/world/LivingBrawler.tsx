import { BlurMask, Canvas, Oval } from '@shopify/react-native-skia';
import { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { getFighter } from '../../data/fighters';
import type { FighterId } from '../../game/types/fighter';
import { useAmbientClock } from '../../hooks/useAmbientClock';
import { useBattleMotion } from '../../hooks/useBattleMotion';
import { SceneAtmosphere } from '../atmosphere/SceneAtmosphere';
import { FighterArt } from '../fighters/FighterArt';
import { LobbyPaint } from './LobbyPaint';

function AnimatedBrawler({ fighterId, width, height, artHeight }: {
  fighterId: FighterId; width: number; height: number; artHeight: number;
}) {
  const time = useAmbientClock(true);
  const [ready, setReady] = useState(false);
  const loaded = useCallback(() => setReady(true), []);
  return <View testID="arena-living-canvas" style={StyleSheet.absoluteFill} pointerEvents="none" accessible accessibilityRole="image"
    accessibilityLabel={`${getFighter(fighterId).name} artwork`}>
    <Canvas style={{ width, height }} accessible={false}>
      <SceneAtmosphere width={width} height={height} time={time} kind="arena" enabled />
      <Oval x={width * .24} y={height - 7} width={width * .52} height={8} color="#050811" opacity={.75}>
        <BlurMask blur={3} style="normal" />
      </Oval>
      <LobbyPaint fighterId={fighterId} width={width} height={height} artHeight={artHeight} time={time} onLoad={loaded} />
    </Canvas>
    {!ready ? <View testID="brawler-loading-art" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.fallback}>
      <FighterArt fighterId={fighterId} height={artHeight} />
    </View> : null}
  </View>;
}

export function LivingBrawler(props: { fighterId: FighterId; width: number; height: number; artHeight: number }) {
  const enabled = useBattleMotion();
  return enabled ? <AnimatedBrawler key={props.fighterId} {...props} />
    : <FighterArt fighterId={props.fighterId} height={props.artHeight} />;
}

const styles = StyleSheet.create({
  fallback: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'flex-end' },
});
