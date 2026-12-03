import { Stack, useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { AppState, BackHandler, Image, StyleSheet, View, useWindowDimensions } from 'react-native';

import { BrawlerStage, deploysReadyCue } from '../../src/components/world/BrawlerStage';
import { CutlinePoster } from '../../src/components/world/CutlinePoster';
import { GlassPanel, StatusPill } from '../../src/components/world/Glass';
import { SceneAction, SceneText, worldColors } from '../../src/components/world/SceneControls';
import { WorldIcon } from '../../src/components/world/WorldIcon';
import { WorldScene } from '../../src/components/world/WorldScene';
import { getFighter } from '../../src/data/fighters';
import { useMatchSetupStore } from '../../src/features/match-setup/store';
import { exitPreview } from '../../src/navigation/exitPreview';
import { routes } from '../../src/navigation/routes';
import { usePlayerStore } from '../../src/store/player-store';
import { MatchmakingCancelledError, mockMatchmaking } from '../../src/services/mock-matchmaking';
import { AppText } from '../../src/components/ui';
import { RelayReceiver } from '../../src/components/ui/RelayFeedback';
import { volt } from '../../src/theme';
import { cutline } from '../../src/theme/cutline';

const receiverArt = require('../../assets/images/relay-interface/receiver.png');

export default function Matchmaking() {
  const router = useRouter();
  const modeId = useMatchSetupStore((state) => state.modeId);
  const match = useMatchSetupStore((state) => state.match);
  const matchFound = useMatchSetupStore((state) => state.matchFound);
  const fighterId = usePlayerStore((state) => state.fighterId);
  const fighter = getFighter(fighterId);
  const { width, height, fontScale } = useWindowDimensions();
  const compact = width < 540 || height < 700 || fontScale >= 1.4;
  const receiverSize = Math.min(370, width * .44, height * (height < 480 ? .24 : .49));
  const [error, setError] = useState<string>();
  const [attempt, setAttempt] = useState(0);
  const cancel = useCallback(() => {
    useMatchSetupStore.getState().reset();
    exitPreview(routes.arena);
  }, []);
  useFocusEffect(useCallback(() => {
    const listener = BackHandler.addEventListener('hardwareBackPress', () => { cancel(); return true; });
    return () => listener.remove();
  }, [cancel]));
  useFocusEffect(useCallback(() => {
    if (!modeId || match) return;
    let controller: AbortController | null = null;
    const stop = () => { controller?.abort(); controller = null; };
    const seed = useMatchSetupStore.getState().nextSeed;
    const start = () => {
      if (controller) return;
      const request = new AbortController();
      controller = request;
      setError(undefined);
      mockMatchmaking.findOpponent({ modeId, seed }, request.signal).then(async (found) => {
        if (request.signal.aborted) return;
        const matchId = await usePlayerStore.getState().reserveMatchId();
        if (request.signal.aborted) return;
        if (!matchId) { setError('Could not save the duel. Try again.'); return; }
        matchFound({ ...found, matchId });
      }).catch((reason: unknown) => {
        if (!request.signal.aborted && !(reason instanceof MatchmakingCancelledError)) {
          console.warn(`Local opponent acquisition failed on attempt ${attempt + 1}.`, reason);
          setError('Could not find a rival. Try again or return to Arena.');
        }
      });
    };
    if (AppState.currentState !== 'background' && AppState.currentState !== 'inactive') start();
    const subscription = AppState.addEventListener('change', (state) => state === 'active' ? start() : stop());
    return () => { stop(); subscription.remove(); };
  }, [modeId, match, matchFound, attempt]));
  useEffect(() => {
    if (match) router.replace(routes.categoryDraft);
  }, [match, router]);
  return <WorldScene title="Opponent acquisition" label="Find a rival" utilities={false} onBack={cancel} backLabel="Cancel search"
    footer={error ? <SceneAction label="Retry search" icon="arena" onPress={() => setAttempt(attempt + 1)} /> : undefined}>
    <Stack.Screen options={{ gestureEnabled: false }} />
    {!modeId ? <View style={styles.recovery}><SceneText>No search is running. Start a duel from Arena.</SceneText>
      <SceneAction label="Arena home" icon="arena" onPress={cancel} /></View> : <>
      <View testID="relay-acquisition" style={[styles.acquisition, compact && styles.acquisitionCompact]}>
        <View style={styles.head}>
          <View style={styles.kicker}><View style={styles.marker} />
            <AppText style={styles.micro}>Offline duel</AppText>
          </View>
          <AppText accessibilityRole="header" maxFontSizeMultiplier={1.2} style={[styles.title, compact && styles.titleCompact]}>
            {error ? 'Search interrupted' : match ? 'Rival found' : 'Finding a rival'}
          </AppText>
        </View>
        <View style={styles.banners}>
          <View style={[styles.banner, styles.player]}>
            <CutlinePoster tone="signal" word="01" compact={compact} />
            <GlassPanel tone="soft" style={styles.codeTag}><AppText style={styles.micro}>You</AppText></GlassPanel>
            <View testID="relay-acquisition-player" style={styles.fighter}>
              <View style={styles.actorFrame}>
                <BrawlerStage fighterId={fighterId} deployment animated={deploysReadyCue(fighterId) && !error} />
              </View>
            </View>
            <GlassPanel tone="strong" edge={cutline.red} style={styles.plate}>
              <AppText maxFontSizeMultiplier={1.15} style={[styles.plateName, compact && styles.plateNameCompact]}>{fighter.name.toUpperCase()}</AppText>
              <StatusPill tone="ready" label="Ready" />
            </GlassPanel>
          </View>
          <View style={[styles.banner, styles.rival]}>
            <CutlinePoster tone="graphite" />
            <GlassPanel tone="soft" style={styles.codeTag}><AppText style={styles.micro}>AI rival</AppText></GlassPanel>
            <View style={styles.signal}>
              <Image source={receiverArt} accessible={false} resizeMode="contain"
                style={[styles.receiverArt, { width: receiverSize, height: receiverSize }, error && styles.receiverOffline]} />
              {!error && !match ? <RelayReceiver key={attempt} color={worldColors.acid} /> : null}
              <WorldIcon name={error ? 'close' : 'arena'} size={compact ? 30 : 54}
                color={error ? '#FF9EB0' : worldColors.acid} />
            </View>
            <GlassPanel tone="strong" edge={cutline.edge} style={styles.plate}>
              <AppText maxFontSizeMultiplier={1.15} style={[styles.plateName, compact && styles.plateNameCompact]}>{error ? 'Unavailable' : match?.opponent.name ?? 'Searching'}</AppText>
              {error || match ? <StatusPill tone={error ? 'alert' : 'ready'} label={error ? 'Offline' : 'Ready'} /> : null}
            </GlassPanel>
          </View>
          <View pointerEvents="none" style={[styles.splitMark, compact && styles.splitCompact]}>
            <AppText accessible={false} allowFontScaling={false} style={styles.splitText}>VS</AppText>
          </View>
        </View>
        <GlassPanel tone="soft" style={[styles.status, { borderLeftColor: error ? '#FF9EB0' : cutline.lime }]}>
          <View style={styles.statusHeading}>
            <WorldIcon name={error ? 'close' : 'arena'} size={20} color={error ? '#FF9EB0' : worldColors.acid} />
            <AppText allowFontScaling={false} accessibilityLiveRegion="polite" style={[styles.micro, error ? styles.errorTone : styles.primary]}>
              {error ? 'Search stopped' : match ? 'Match ready' : 'Looking for an AI rival'}
            </AppText>
          </View>
          {error ? <AppText accessibilityRole="alert" style={styles.error}>{error}</AppText> : null}
        </GlassPanel>
      </View>
    </>}
  </WorldScene>;
}
const styles = StyleSheet.create({
  acquisition: { flex: 1, minHeight: 0, gap: 15, paddingVertical: 10 },
  acquisitionCompact: { gap: 9, paddingVertical: 4 },
  head: { gap: 4, alignItems: 'flex-start' },
  kicker: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  marker: { width: 22, height: 3, backgroundColor: cutline.red, transform: [{ skewX: '-26deg' }] },
  micro: { color: cutline.muted, fontSize: 12, lineHeight: 15 },
  title: { color: worldColors.paper, fontFamily: volt.font.display, fontSize: 72, lineHeight: 68, letterSpacing: -1, textTransform: 'uppercase' },
  titleCompact: { fontSize: 45, lineHeight: 44 },
  banners: { flex: 1, minHeight: 0, flexDirection: 'row', gap: 5 },
  banner: { flex: 1, minWidth: 0, minHeight: 0, overflow: 'hidden', borderWidth: 1 },
  player: { borderColor: '#99404A', backgroundColor: cutline.panel },
  codeTag: { position: 'absolute', top: 8, left: 8, zIndex: 1, paddingHorizontal: 7, paddingVertical: 3 },
  fighter: { flex: 1, minHeight: 0, justifyContent: 'center', alignItems: 'center' },
  actorFrame: { width: '100%', maxHeight: '100%', aspectRatio: .61 },
  rival: { borderColor: cutline.rule, backgroundColor: cutline.panel },
  signal: { flex: 1, minHeight: 0, overflow: 'hidden', justifyContent: 'center', alignItems: 'center' },
  receiverArt: { position: 'absolute', tintColor: cutline.edge },
  receiverOffline: { opacity: .30 },
  plate: { minHeight: 56, paddingHorizontal: 8, paddingVertical: 7, justifyContent: 'center', gap: 4, borderTopWidth: 2 },
  plateName: { fontFamily: volt.font.display, fontSize: 39, lineHeight: 39, color: worldColors.paper, textTransform: 'uppercase' },
  plateNameCompact: { fontSize: 24, lineHeight: 25 },
  primary: { color: worldColors.acid },
  errorTone: { color: '#FF9EB0' },
  splitMark: { position: 'absolute', top: '41%', left: '50%', marginLeft: -27, width: 54, height: 36, alignItems: 'center',
    justifyContent: 'center', backgroundColor: cutline.paper, transform: [{ skewX: '-13deg' }] },
  splitCompact: { marginLeft: -17, width: 34, height: 28 },
  splitText: { fontFamily: volt.font.display, fontSize: 21, lineHeight: 24, color: worldColors.ink, transform: [{ skewX: '13deg' }] },
  status: { gap: 3, paddingVertical: 7, paddingHorizontal: 10, borderLeftWidth: 2, borderLeftColor: cutline.lime },
  statusHeading: { minHeight: 20, flexDirection: 'row', alignItems: 'center', gap: 7 },
  recovery: { flex: 1, justifyContent: 'center', gap: 18 },
  error: { color: '#FFB7CF', fontSize: 13, lineHeight: 19 },
});
