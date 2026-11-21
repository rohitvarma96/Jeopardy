import { Asset } from 'expo-asset';
import { Stack, useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { AppState, BackHandler, StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated';

import { humanFighters } from '../../src/assets/human-fighters';
import { battleAssets } from '../../src/assets/registry';
import { TypeUnit } from '../../src/components/brand/TypeUnit';
import { AppText } from '../../src/components/ui';
import { BrawlerStage } from '../../src/components/world/BrawlerStage';
import { CategoryBelt, COMMIT_MS, span, useCommitProgress } from '../../src/components/world/CommitMotion';
import { SceneAction, SceneText, worldColors } from '../../src/components/world/SceneControls';
import { WorldScene } from '../../src/components/world/WorldScene';
import { getFighter } from '../../src/data/fighters';
import type { FighterId } from '../../src/game/types/fighter';
import { useBattleStore } from '../../src/features/battle/store';
import { useMatchSetupStore, validateMatchSetup } from '../../src/features/match-setup/store';
import { useBattleMotion } from '../../src/hooks/useBattleMotion';
import { exitPreview } from '../../src/navigation/exitPreview';
import { routes } from '../../src/navigation/routes';
import { usePlayerStore } from '../../src/store/player-store';
import type { MatchSetup } from '../../src/game/types/match';

/** One matchup banner. Yours enters from the lower left, the rival's from the upper right. */
function Banner({ fighterId, label, rival, progress }: {
  fighterId: FighterId; label: string; rival: boolean; progress: SharedValue<number>;
}) {
  const motion = useAnimatedStyle(() => {
    const p = rival ? span(progress.get(), .12, .58) : span(progress.get(), 0, .46);
    const side = rival ? 1 : -1;
    return { opacity: .2 + p * .8, transform: [{ translateX: (1 - p) * 56 * side }, { translateY: (1 - p) * -22 * side }] };
  });
  return <Animated.View style={[styles.banner, rival && styles.rivalBanner, motion]}>
    <BrawlerStage fighterId={fighterId} mirror={rival} />
    <SceneText>{getFighter(fighterId).name}</SceneText>
    <AppText style={styles.label}>{label}</AppText>
  </Animated.View>;
}

export default function Versus() {
  const router = useRouter();
  const { height } = useWindowDimensions();
  const setup = useMatchSetupStore((state) => state.ready);
  const [loadedSetup, setLoadedSetup] = useState<MatchSetup | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [active, setActive] = useState(AppState.currentState !== 'background' && AppState.currentState !== 'inactive');
  const motion = useBattleMotion();
  const assetsReady = !!setup && loadedSetup === setup;
  // The reveal begins only once the real matchup and its artwork are ready; entry never waits on it.
  const reveal = useCommitProgress(assetsReady && setup ? setup.matchId : null, { duration: COMMIT_MS.versus });
  const inkPlane = useAnimatedStyle(() => ({ transform: [{ rotate: '-14deg' }, { scaleX: span(reveal.get(), 0, .4) }] }));
  const vsStamp = useAnimatedStyle(() => {
    const p = span(reveal.get(), .42, .7);
    return { opacity: p, transform: [{ scale: 1.9 - p * .9 }, { rotate: '-8deg' }] };
  });
  const headline = useAnimatedStyle(() => ({ opacity: .25 + span(reveal.get(), 0, .3) * .75 }));
  const leave = useCallback(() => {
    useMatchSetupStore.getState().reset();
    exitPreview(routes.arena);
  }, []);
  useFocusEffect(useCallback(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => { leave(); return true; });
    const app = AppState.addEventListener('change', (state) => setActive(state === 'active'));
    return () => { subscription.remove(); app.remove(); };
  }, [leave]));
  useEffect(() => {
    if (!setup) return;
    let mounted = true;
    // The battle clock does not exist until all locally bundled stage sources are ready.
    const assets = [battleAssets.arena.source, humanFighters[setup.fighterId].source, humanFighters[setup.opponent.fighterId].source];
    Promise.all(assets.map((source) => Asset.fromModule(source).downloadAsync())).then(() => {
      if (mounted) setLoadedSetup(setup);
    }, (reason: unknown) => {
      console.warn(`VS entrance assets could not load on attempt ${attempt + 1}.`, reason);
      if (mounted) setError('Arena assets could not load. Retry or return to the lobby.');
    });
    return () => { mounted = false; };
  }, [setup, attempt]);
  const enter = useCallback(() => {
    if (!setup || !assetsReady || !active) return;
    if (useMatchSetupStore.getState().ready !== setup) return;
    const player = usePlayerStore.getState();
    const errors = validateMatchSetup(useMatchSetupStore.getState(), setup.boosterIds);
    if (player.status !== 'ready') errors.push('Player data is not ready.');
    if (player.fighterId !== setup.fighterId || player.boosterIds.some((id, index) => id !== setup.boosterIds[index])) errors.push('Equipment changed. Return to the lobby and redeploy.');
    if (errors.length) { setError(errors.join(' ')); return; }
    try {
      useBattleStore.getState().start(setup);
      useMatchSetupStore.getState().reset();
      router.dismissAll();
      router.push(routes.battleArena);
    } catch (reason) {
      console.warn('VS entrance could not start the duel.', reason);
      setError(reason instanceof Error ? reason.message : 'The duel could not start.');
    }
  }, [setup, assetsReady, active, router]);
  useFocusEffect(useCallback(() => {
    if (!assetsReady || error || !active) return;
    const timer = setTimeout(enter, motion ? 850 : 0);
    return () => clearTimeout(timer);
  }, [assetsReady, error, active, enter, motion]));
  return <WorldScene title="Versus" utilities={false} onBack={leave} backLabel="Cancel entrance"
    footer={error ? <SceneAction label="Retry entrance" icon="arena" onPress={() => {
      setError(null); setLoadedSetup(null); setAttempt(attempt + 1);
    }} />
      : <SceneAction label={assetsReady ? 'Enter duel now' : 'Loading arena'} disabled={!assetsReady || !active} onPress={enter} />}>
    <Stack.Screen options={{ gestureEnabled: false }} />
    {!setup ? <View style={styles.center}><SceneText>No validated match is ready. Deploy from Arena first.</SceneText>
      <SceneAction label="Arena home" icon="arena" onPress={leave} /></View> : <>
      <Animated.View style={headline}>
        <TypeUnit lead="The fight is on." punch="Brawl ready." variant="acid" size={height < 720 ? 'compact' : 'regular'} />
      </Animated.View>
      <View style={styles.banners}>
        <Animated.View pointerEvents="none" style={[styles.inkPlane, inkPlane]} />
        <Banner fighterId={setup.fighterId} label="YOU" rival={false} progress={reveal} />
        <View style={styles.vs}><Animated.View style={vsStamp}><AppText style={styles.vsText}>VS</AppText></Animated.View></View>
        <Banner fighterId={setup.opponent.fighterId} label="LOCAL AI" rival progress={reveal} />
      </View>
      <View style={styles.categories}><CategoryBelt categories={setup.categories} progress={reveal} start={.58} end={1} /></View>
      {error ? <AppText accessibilityRole="alert" style={styles.error}>{error}</AppText>
        : <SceneText muted>{assetsReady ? 'Arena ready. The clock starts on entry.' : 'Loading local stage assets before starting the timer.'}</SceneText>}
    </>}
  </WorldScene>;
}
const styles = StyleSheet.create({
  banners: { flex: 1, minHeight: 0, flexDirection: 'row', gap: 8, paddingVertical: 12 },
  inkPlane: { position: 'absolute', left: '-10%', right: '-10%', top: '38%', height: '26%', backgroundColor: '#FF287B2E' },
  banner: { flex: 1, minWidth: 0, gap: 5, backgroundColor: '#10131A66', borderBottomWidth: 3, borderBottomColor: worldColors.acid, padding: 6 },
  rivalBanner: { borderBottomColor: worldColors.pink },
  vs: { justifyContent: 'center' },
  vsText: { color: worldColors.acid, fontFamily: 'Bangers', fontSize: 38, textShadowColor: worldColors.ink, textShadowOffset: { width: 3, height: 3 }, textShadowRadius: 1 },
  label: { color: worldColors.acid, fontFamily: 'SpaceMono-Regular', fontSize: 9, lineHeight: 15 },
  categories: { paddingVertical: 10 },
  center: { flex: 1, justifyContent: 'center', gap: 20 },
  error: { color: '#FFB7CF', fontSize: 12, lineHeight: 18 },
});
