import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppText } from '../../src/components/ui';
import { SceneAction, SceneText, worldColors } from '../../src/components/world/SceneControls';
import { WorldScene } from '../../src/components/world/WorldScene';
import { useOnlineMatchStore } from '../../src/features/online-match/store';
import { exitPreview } from '../../src/navigation/exitPreview';
import { routes } from '../../src/navigation/routes';
import { ApiRequestError, isNetworkError } from '../../src/services/api';
import { acceptChallenge, tidyCode } from '../../src/services/challenges';
import { useAccountStore } from '../../src/store/account-store';
import { volt } from '../../src/theme';

/**
 * An invite link opened the app (brainbrawl://challenge/K7QX2M, Phase 8): join that match as soon as
 * the account is connected. A first launch plays as a guest straight away, so a friend can join
 * right after installing.
 */
export default function ChallengeLink() {
  const router = useRouter();
  const params = useLocalSearchParams<{ code?: string }>();
  const code = tidyCode(params.code ?? '');
  const status = useAccountStore((state) => state.status);
  const [problem, setProblem] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (code.length !== 6) return;
    if (status === 'welcome') void useAccountStore.getState().playAsGuest();
    if (status !== 'online') return;
    let current = true;
    acceptChallenge(code).then(({ matchId }) => {
      if (!current) return;
      useOnlineMatchStore.getState().reset();
      router.replace({ pathname: routes.onlineMatch, params: { matchId } });
    }, (error: unknown) => {
      if (!current) return;
      setProblem(isNetworkError(error) ? 'No connection. Check your internet and try again.'
        : error instanceof ApiRequestError ? error.message : 'Could not join that match.');
    });
    return () => { current = false; };
  }, [code, status, attempt, router]);

  return <WorldScene title="Friend challenge" utilities={false} notices={false} onBack={() => exitPreview(routes.arena)} backLabel="Arena home">
    <View style={styles.body}>
      <AppText allowFontScaling={false} style={styles.code}>{code || '------'}</AppText>
      {code.length !== 6 ? <SceneText>That invite link is not complete. Ask your friend for the code and enter it under Friend Challenge.</SceneText>
        : problem ? <>
          <SceneText>{problem}</SceneText>
          <SceneAction label="Try again" icon="next" onPress={() => { setProblem(null); setAttempt(attempt + 1); }} />
        </> : <SceneText muted>{status === 'online' ? 'Joining the match...' : 'Connecting your account...'}</SceneText>}
      <SceneAction label="Arena home" icon="arena" variant="outline" onPress={() => exitPreview(routes.arena)} />
    </View>
  </WorldScene>;
}

const styles = StyleSheet.create({
  body: { flex: 1, justifyContent: 'center', gap: 18 },
  code: { color: worldColors.acid, fontFamily: volt.font.technical, fontSize: 40, letterSpacing: 8, textAlign: 'center' },
});
