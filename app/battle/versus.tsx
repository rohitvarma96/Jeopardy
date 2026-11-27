import { Asset } from 'expo-asset';
import { Stack, useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { AppState, BackHandler, StyleSheet, View } from 'react-native';

import { humanFighters } from '../../src/assets/human-fighters';
import { categoryCrests } from '../../src/assets/relay-units';
import { battleAssets } from '../../src/assets/registry';
import { AppText } from '../../src/components/ui';
import { UnitArt } from '../../src/components/ui/RelayUnit';
import { BrawlerStage } from '../../src/components/world/BrawlerStage';
import { CutlinePoster } from '../../src/components/world/CutlinePoster';
import { SceneAction, SceneText, worldColors } from '../../src/components/world/SceneControls';
import { WorldScene } from '../../src/components/world/WorldScene';
import { getCategory } from '../../src/data/categories';
import { getFighter } from '../../src/data/fighters';
import { useBattleStore } from '../../src/features/battle/store';
import { useMatchSetupStore, validateMatchSetup } from '../../src/features/match-setup/store';
import { useBattleMotion } from '../../src/hooks/useBattleMotion';
import { exitPreview } from '../../src/navigation/exitPreview';
import { routes } from '../../src/navigation/routes';
import { usePlayerStore } from '../../src/store/player-store';
import type { MatchSetup } from '../../src/game/types/match';
import { cutline } from '../../src/theme/cutline';

export default function Versus() {
  const router = useRouter();
  const setup = useMatchSetupStore((state) => state.ready);
  const [loadedSetup, setLoadedSetup] = useState<MatchSetup | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [active, setActive] = useState(AppState.currentState !== 'background' && AppState.currentState !== 'inactive');
  const motion = useBattleMotion();
  const assetsReady = !!setup && loadedSetup === setup;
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
      if (mounted) setError('Could not load the arena. Retry or go back.');
    });
    return () => { mounted = false; };
  }, [setup, attempt]);
  const enter = useCallback(() => {
    if (!setup || !assetsReady || !active) return;
    if (useMatchSetupStore.getState().ready !== setup) return;
    const player = usePlayerStore.getState();
    const errors = validateMatchSetup(useMatchSetupStore.getState(), setup.boosterIds);
    if (player.status !== 'ready') errors.push('Player data is not ready.');
    if (player.fighterId !== setup.fighterId || player.boosterIds.some((id, index) => id !== setup.boosterIds[index])) errors.push('Your equipment changed. Return to Arena and start a duel again.');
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
    {!setup ? <View style={styles.center}><SceneText>No duel is ready. Start one from Arena.</SceneText>
      <SceneAction label="Arena home" icon="arena" onPress={leave} /></View> : <>
      <AppText accessibilityRole="header" style={styles.title}>Head to head</AppText>
      <View style={styles.banners}>
        <View style={styles.banner}>
          <CutlinePoster tone="signal" />
          <BrawlerStage fighterId={setup.fighterId} />
          <View style={styles.nameplate}><AppText style={styles.fighter}>{getFighter(setup.fighterId).name}</AppText><AppText style={styles.label}>You</AppText></View>
        </View>
        <View style={styles.vs}><AppText style={styles.vsText}>VS</AppText></View>
        <View style={styles.banner}>
          <CutlinePoster tone="graphite" />
          <BrawlerStage fighterId={setup.opponent.fighterId} mirror />
          <View style={styles.nameplate}><AppText style={styles.fighter}>{getFighter(setup.opponent.fighterId).name}</AppText><AppText style={styles.label}>AI rival</AppText></View>
        </View>
      </View>
      <View style={styles.categories}>{setup.categories.map(({ categoryId }) => <View key={categoryId}
        accessible accessibilityLabel={getCategory(categoryId).name} style={styles.crest}>
        <UnitArt art={categoryCrests[categoryId]} size={24} drawSize={35} />
      </View>)}</View>
      {error ? <AppText accessibilityRole="alert" style={styles.error}>{error}</AppText>
        : <SceneText muted>{assetsReady ? 'Arena ready.' : 'Loading the stage…'}</SceneText>}
    </>}
  </WorldScene>;
}
const styles = StyleSheet.create({
  title: { color: worldColors.paper, fontFamily: 'BarlowCondensed-ExtraBold', fontSize: 40, lineHeight: 41, textTransform: 'uppercase' },
  banners: { flex: 1, minHeight: 0, flexDirection: 'row', gap: 8, paddingVertical: 12 },
  banner: { flex: 1, minWidth: 0, gap: 5, backgroundColor: cutline.panel, overflow: 'hidden' },
  vs: { justifyContent: 'center' },
  vsText: { color: worldColors.acid, fontFamily: 'BarlowCondensed-ExtraBold', fontSize: 32, lineHeight: 36 },
  nameplate: { padding: 6, backgroundColor: cutline.panel, borderTopWidth: 1, borderColor: cutline.edge },
  fighter: { color: cutline.white, fontFamily: 'BarlowCondensed-ExtraBold', fontSize: 20, lineHeight: 22 },
  label: { color: cutline.muted, fontSize: 11, lineHeight: 15 },
  categories: { flexDirection: 'row', justifyContent: 'center', gap: 8, paddingVertical: 10 },
  crest: { width: 42, height: 44, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: cutline.rule, backgroundColor: cutline.panel },
  center: { flex: 1, justifyContent: 'center', gap: 20 },
  error: { color: '#FFB7CF', fontSize: 12, lineHeight: 18 },
});
