import { Stack, useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { AppState, BackHandler, StyleSheet, View } from 'react-native';

import { RivalAcquisition } from '../../src/components/battle/RivalAcquisition';
import { SceneAction, SceneText } from '../../src/components/world/SceneControls';
import { WorldScene } from '../../src/components/world/WorldScene';
import { QUEUE_POLL_MS } from '../../src/features/online-match/protocol';
import { useOnlineMatchStore } from '../../src/features/online-match/store';
import { exitPreview } from '../../src/navigation/exitPreview';
import { routes } from '../../src/navigation/routes';
import { ApiRequestError } from '../../src/services/api';
import { leaveQueue, seekMatch } from '../../src/services/queue';
import { useAccountStore } from '../../src/store/account-store';

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

/**
 * Open challenge (online plan, Phase 9): searches the matchmaking queue for a live rival near the
 * player's level, asking the server every 2 s while the screen is open and the app is in front. The
 * server finds a player, or a bot after 15-25 s; the match itself then runs on the online match screen.
 * Leaving the screen stops the search.
 */
export default function OpenSearch() {
  const router = useRouter();
  const online = useAccountStore((state) => state.status === 'online');
  const [attempt, setAttempt] = useState(0);
  // Why the latest search stopped (a retry starts a new attempt, which clears it).
  const [failure, setFailure] = useState<{ attempt: number; message: string }>();
  const [found, setFound] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const matched = useRef(false);

  const cancel = useCallback(() => {
    if (!matched.current) leaveQueue().catch(() => { /* the server drops a silent searcher anyway */ });
    exitPreview(routes.arena);
  }, []);
  useFocusEffect(useCallback(() => {
    const listener = BackHandler.addEventListener('hardwareBackPress', () => { cancel(); return true; });
    return () => listener.remove();
  }, [cancel]));

  useFocusEffect(useCallback(() => {
    if (!online) return;
    let stopped = false;
    let busy = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const poll = async () => {
      timer = null;
      if (stopped || busy || matched.current) return;
      busy = true;
      try {
        const result = await seekMatch();
        if (stopped) return;
        setFailure(undefined);
        if (result.status === 'matched') {
          matched.current = true;
          setFound(true);
          useOnlineMatchStore.getState().reset();
          router.replace({ pathname: routes.onlineMatch, params: { matchId: result.matchId } });
          return;
        }
        timer = setTimeout(() => void poll(), QUEUE_POLL_MS);
      } catch (reason) {
        if (!stopped) setFailure({ attempt, message: reason instanceof ApiRequestError ? reason.message : 'Could not reach the server. Check your connection.' });
      } finally {
        busy = false;
      }
    };
    const pause = () => { if (timer) clearTimeout(timer); timer = null; };
    setSeconds(0);
    if (AppState.currentState !== 'background') void poll();
    // In the background the app stops asking, and the server soon takes the player out of the queue.
    const subscription = AppState.addEventListener('change', (state) => state === 'active' ? void poll() : pause());
    const tick = setInterval(() => setSeconds((value) => value + 1), 1_000);
    return () => { stopped = true; pause(); clearInterval(tick); subscription.remove(); };
  }, [online, attempt, router]));

  // Offline: no search starts.
  const error = !online ? 'Open challenge needs an internet connection. Play offline still works.'
    : failure?.attempt === attempt ? failure.message : undefined;

  return <WorldScene title="Open challenge" label="Find a rival" utilities={false} onBack={cancel} backLabel="Cancel search"
    footer={error ? <View style={styles.actions}>
      <SceneAction label="Retry search" icon="arena" disabled={!online} onPress={() => setAttempt(attempt + 1)} />
      <SceneAction label="Arena home" icon="back" variant="outline" onPress={cancel} />
    </View> : undefined}>
    <Stack.Screen options={{ gestureEnabled: false }} />
    <RivalAcquisition kicker="Open challenge" rivalTag="Rival" found={found} error={error} attempt={attempt}
      status={`Looking for a rival · ${clock(seconds)}`} />
    {!error && !found ? <SceneText muted style={styles.hint}>A live rival near your level. Wins earn XP, coins and a chest.</SceneText> : null}
  </WorldScene>;
}

const styles = StyleSheet.create({
  actions: { gap: 8 },
  hint: { textAlign: 'center', paddingTop: 6 },
});
