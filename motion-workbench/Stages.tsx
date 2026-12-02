import { BlurMask, Canvas, Group, Oval, useImage } from '@shopify/react-native-skia';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useDerivedValue, type SharedValue } from 'react-native-reanimated';

import { CHESTS, type ChestFamily } from '../src/assets/chests';
import { duplicateBrawlers, ritualBackdrop } from '../src/assets/chest-ritual';
import { humanFighters } from '../src/assets/human-fighters';
import { worldIcons } from '../src/assets/world-icons';
import { SceneAtmosphere } from '../src/components/atmosphere/SceneAtmosphere';
import { ResultTableauView } from '../src/components/battle/ResultTableauView';
import { FighterArt } from '../src/components/fighters/FighterArt';
import { ChestBreach, type CinematicReward } from '../src/components/player/ChestBreach';
import { CHEST_PRESENTATION_MS } from '../src/components/player/chest-motion';
import { LobbyPaint } from '../src/components/world/LobbyPaint';
import { SagePaint, sageAtlasSource, sageRestSource, type SageLayer } from '../src/components/world/SagePaint';
import { sagePose, sageStageLayout, type SageClip } from '../src/components/world/sage-performance';
import { getFighter } from '../src/data/fighters';
import type { MatchRecord } from '../src/game/rewards';
import type { FighterId } from '../src/game/types/fighter';
import type { PlayerProfile } from '../src/game/types/player';

type Size = { width: number; height: number };
type ClockStage = Size & { elapsed: SharedValue<number>; reduced: boolean };
export type HomeInteraction = (clip: SageClip, offset?: number) => void;

export function HomeStage({ width, height, fighterId, clip, elapsed, reduced, ambience, effects, layers, interact, inspect }: ClockStage & {
  fighterId: FighterId; clip: SageClip; ambience: boolean; effects: boolean; layers: SageLayer[];
  interact: HomeInteraction; inspect: () => void;
}) {
  const sage = fighterId === 'arcane';
  const artHeight = Math.min(height - 16, width * 1.65);
  const layout = sageStageLayout(width, height - 12, artHeight);
  const [assetError, setAssetError] = useState<Error>();
  const atlas = useImage(sage && !reduced ? sageAtlasSource : null, setAssetError);
  const pose = useDerivedValue(() => sagePose(clip, elapsed.get()));
  const star = useAnimatedStyle(() => ({
    left: layout.left + pose.get().starX * layout.scale - 24,
    top: layout.top + pose.get().starY * layout.scale - 24,
  }));
  const holding = useRef(false);
  useEffect(() => () => { holding.current = false; }, []);
  if (assetError) throw assetError;
  return <>
    {reduced || (sage && !atlas) ? <div className="still-art">
      {sage ? <img src={sageRestSource} alt="Astral Sage authored rest pose" style={{ height: artHeight }} />
        : <FighterArt fighterId={fighterId} height={artHeight} />}
    </div> : <Canvas style={{ width, height }} accessible={false}>
      <SceneAtmosphere width={width} height={height} time={elapsed} kind="arena" enabled={ambience} />
      <Oval x={width * .22} y={height - 18} width={width * .56} height={8} color="#050811" opacity={.75}>
        <BlurMask blur={3} style="normal" />
      </Oval>
      {sage && atlas ? <Group transform={[{ translateX: layout.left }, { translateY: layout.top }, { scale: layout.scale }]}>
        <SagePaint pose={pose} image={atlas} layers={layers} effects={effects} />
      </Group> : <LobbyPaint fighterId={fighterId} width={width} height={height - 12} artHeight={artHeight} time={elapsed} effects={effects} />}
    </Canvas>}
    {!reduced && sage && atlas ? <>
      <Pressable accessibilityRole="button" accessibilityLabel="Acknowledge Astral Sage on stage"
        style={{ position: 'absolute', left: layout.left + 95 * layout.scale, top: layout.top + 30 * layout.scale,
          width: Math.max(48, 280 * layout.scale), height: Math.max(48, 650 * layout.scale) }}
        onPress={() => interact('acknowledge')} />
      {layers.includes('star') ? <Animated.View style={[styles.star, star]} pointerEvents="box-none">
        <Pressable accessibilityRole="button" accessibilityLabel="Interact with Sage's star on stage"
          accessibilityHint="Tap for the signature, or hold and release to focus it first."
          style={styles.touch} delayLongPress={300}
          onLongPress={() => { holding.current = true; interact('focus'); }}
          onTouchCancel={() => { if (holding.current) { holding.current = false; interact('recover'); } }}
          onPressOut={({ nativeEvent: { locationX: x, locationY: y } }) => {
            if (!holding.current) return;
            holding.current = false;
            const inside = x >= -12 && x <= 60 && y >= -12 && y <= 60;
            interact(inside ? 'signature' : 'recover', inside ? 650 : 0);
          }}
          onPress={() => interact('signature')}><View pointerEvents="none" style={styles.starMark} /></Pressable>
      </Animated.View> : null}
    </> : !sage ? <button className="actor-target" aria-label={`Inspect ${getFighter(fighterId).name} on stage`} onClick={inspect} /> : null}
  </>;
}

export type DiscoveryKind = 'brawler' | 'duplicate' | 'power';

export function DiscoveryStage({ width, height, elapsed, reduced, fighterId, family, kind }: ClockStage & {
  fighterId: FighterId; family: ChestFamily; kind: DiscoveryKind;
}) {
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<Error>();
  const progress = useDerivedValue(() => reduced ? 1 : Math.min(1, elapsed.get() / CHEST_PRESENTATION_MS));
  const duplicate = kind === 'duplicate';
  const reward = useMemo<CinematicReward>(() => kind === 'power'
    ? { source: worldIcons['double-damage'], width: 96, height: 96, power: true, duplicate: false }
    : { ...humanFighters[fighterId], source: duplicate ? duplicateBrawlers[fighterId] : humanFighters[fighterId].source,
      power: false, duplicate }, [duplicate, fighterId, kind]);
  const label = kind === 'power' ? 'Double Damage' : getFighter(fighterId).name;
  const title = useAnimatedStyle(() => ({ opacity: Math.max(0, Math.min(1, (progress.get() * CHEST_PRESENTATION_MS - 2200) / 450)) }));
  const receipt = useAnimatedStyle(() => ({ opacity: Math.max(0, Math.min(1, (progress.get() * CHEST_PRESENTATION_MS - 2650) / 330)) }));
  if (error) throw error;
  return <>
    <img className="scene-backdrop" src={ritualBackdrop} alt="" />
    {!ready && !reduced ? <img className="loading-chest" src={CHESTS[family].closed} alt="Loading the painted chest" /> : null}
    {!reduced ? <ChestBreach family={family} width={width} height={height} active={ready} fullStage
      reward={reward} progress={progress} onReady={() => setReady(true)} onError={setError} />
      : <div className="still-art"><img src={typeof reward.source === 'string' ? reward.source : undefined} alt={label}
          style={{ height: kind === 'power' ? height * .21 : height * .56, opacity: duplicate ? .24 : 1 }} /></div>}
    <Animated.View pointerEvents="none" style={[styles.discovery, title]}>
      <span className="eyebrow">{kind === 'power' ? 'NEW POWER' : duplicate ? 'DUPLICATE BRAWLER' : 'NEW BRAWLER'}</span>
      <strong>{label}</strong>
    </Animated.View>
    <Animated.View pointerEvents="none" style={[styles.receipt, receipt]}>
      <span className="eyebrow">{duplicate ? 'EXAMPLE SHARD CONVERSION' : 'DISCOVERY / FIXTURE ONLY'}</span>
    </Animated.View>
  </>;
}

export function ResultStage({ elapsed, reduced, fighterId, rival, won }: Pick<ClockStage, 'elapsed' | 'reduced'> & {
  fighterId: FighterId; rival: FighterId; won: boolean;
}) {
  const progress = useDerivedValue(() => 1 - (1 - (reduced ? 1 : Math.min(1, elapsed.get() / (won ? 820 : 520)))) ** 3);
  const record = useMemo<MatchRecord>(() => {
    const player = { name: getFighter(won ? fighterId : rival).name, fighterId: won ? fighterId : rival,
      hp: won ? 42 : 0, score: 72, bestCombo: 3, boostersUsed: [],
      stats: { correct: 5, wrong: 2, timeouts: 1, attacksBlocked: 0, damageDealt: 72 } };
    const opponent = { ...player, name: getFighter(won ? rival : fighterId).name, fighterId: won ? rival : fighterId, hp: won ? 0 : 42 };
    return { matchId: 'workbench-result', mode: 'workbench', seed: 1, endedAtMs: 1, outcome: { winner: won ? 'player' : 'opponent', reason: 'knockout', atMs: 1 },
      startingHp: 100, fighters: { player, opponent }, xp: 120, coins: 40, levelBefore: 3, levelAfter: 4, capsule: null };
  }, [fighterId, rival, won]);
  const account: PlayerProfile = { id: 'preview', username: 'Preview', level: 4, xp: 35, xpForNextLevel: 500, rank: 'Bronze II', coins: 40, shards: 0 };
  return <div className="result-sample"><ResultTableauView record={record} account={account} progress={progress} /></div>;
}

const styles = StyleSheet.create({
  star: { position: 'absolute', width: 48, height: 48 },
  touch: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  starMark: { width: 36, height: 36, borderRadius: 18, borderWidth: 1, borderColor: '#CEBBFF66' },
  discovery: { position: 'absolute', top: '8%', left: 0, right: 0, alignItems: 'center' },
  receipt: { position: 'absolute', bottom: '7%', left: 0, right: 0, alignItems: 'center' },
});
