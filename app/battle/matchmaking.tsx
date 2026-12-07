import { Stack, useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { AppState, BackHandler, StyleSheet, View } from 'react-native';

import { RivalAcquisition } from '../../src/components/battle/RivalAcquisition';
import { SceneAction, SceneText } from '../../src/components/world/SceneControls';
import { WorldScene } from '../../src/components/world/WorldScene';
import { useMatchSetupStore } from '../../src/features/match-setup/store';
import { exitPreview } from '../../src/navigation/exitPreview';
import { routes } from '../../src/navigation/routes';
import { usePlayerStore } from '../../src/store/player-store';
import { MatchmakingCancelledError, mockMatchmaking } from '../../src/services/mock-matchmaking';

export default function Matchmaking() {
  const router = useRouter();
  const modeId = useMatchSetupStore((state) => state.modeId);
  const match = useMatchSetupStore((state) => state.match);
  const matchFound = useMatchSetupStore((state) => state.matchFound);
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
      <RivalAcquisition kicker="Offline duel" rivalTag="AI rival" rivalName={match?.opponent.name} found={!!match} error={error}
        status="Looking for an AI rival" attempt={attempt} />
    </>}
  </WorldScene>;
}
const styles = StyleSheet.create({
  recovery: { flex: 1, justifyContent: 'center', gap: 18 },
});
