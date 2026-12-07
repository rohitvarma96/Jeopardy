import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { BackHandler, StyleSheet, View } from 'react-native';

import { BattleStage } from '../../src/components/battle/BattleScreen';
import { OnlineDraft } from '../../src/components/online/OnlineDraft';
import { OnlineVersus } from '../../src/components/online/OnlineVersus';
import { WaitingRoom } from '../../src/components/online/WaitingRoom';
import { AppText } from '../../src/components/ui';
import { SceneAction, SceneText, worldColors } from '../../src/components/world/SceneControls';
import { WorldOverlay } from '../../src/components/world/WorldOverlay';
import { WorldScene } from '../../src/components/world/WorldScene';
import { leaveBattle } from '../../src/features/battle/session';
import type { CancelReason, SeatSnapshot } from '../../src/features/online-match/protocol';
import { useOnlineBattleSource } from '../../src/features/online-match/source';
import { useOnlineMatchStore } from '../../src/features/online-match/store';
import { routes } from '../../src/navigation/routes';
import { volt } from '../../src/theme';

function OnlineBattle() {
  return <BattleStage source={useOnlineBattleSource()} />;
}

const TITLES: Record<SeatSnapshot['status'], string> = {
  waiting: 'Waiting room', draft: 'Category draft', vs: 'Versus', battle: 'Battle', finished: 'Battle', cancelled: 'Match off',
};

function calledOffText(reason: CancelReason | null, rival: string) {
  switch (reason) {
    case 'expired': return 'The invite ran out before anyone joined.';
    case 'declined': return `${rival} declined the challenge.`;
    case 'cancelled': return 'The challenge was withdrawn.';
    case 'left': return 'You left the match.';
    case 'rival-left': return `${rival} left the match.`;
    case 'invalid-loadout': return 'The match could not start: a loadout was not valid. Check your boosters in the Armory.';
    default: return 'The match was called off.';
  }
}

/**
 * A live online match (online plan, Phases 7-8), from the waiting room to the final blow. One screen
 * follows the server: it shows the waiting room, the draft, VS, the battle or why the match was called
 * off, whichever the server says the match is in. Leaving before the battle calls the match off.
 */
export default function OnlineMatch() {
  const router = useRouter();
  const { matchId } = useLocalSearchParams<{ matchId?: string }>();
  const snapshot = useOnlineMatchStore((state) => state.snapshot);
  const connection = useOnlineMatchStore((state) => state.connection);
  const [confirm, setConfirm] = useState(false);
  useEffect(() => {
    if (matchId) useOnlineMatchStore.getState().join(matchId);
  }, [matchId]);
  const status = snapshot?.status;
  const settled = status === 'cancelled' || !snapshot;
  const back = useCallback(() => {
    if (settled) leaveBattle();
    else setConfirm(true);
  }, [settled]);
  useFocusEffect(useCallback(() => {
    if (status === 'battle' || status === 'finished') return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => { back(); return true; });
    return () => subscription.remove();
  }, [status, back]));

  if (status === 'battle' || status === 'finished') return <>
    <Stack.Screen options={{ gestureEnabled: false }} />
    <OnlineBattle />
  </>;

  const open = snapshot?.mode === 'open';
  const rival = snapshot?.rival?.name ?? (open ? 'Your rival' : 'Your friend');
  // An open challenge that never got going (a rival who did not show up): search again straight away.
  const searchAgain = () => {
    useOnlineMatchStore.getState().reset();
    router.replace(routes.onlineSearch);
  };
  return <WorldScene title={snapshot ? TITLES[snapshot.status] : 'Connecting'} utilities={false} notices={false}
    onBack={back} backLabel={settled ? 'Arena home' : 'Leave match'}
    footer={status !== 'cancelled' ? undefined : open ? <View style={styles.actions}>
      <SceneAction label="Search again" icon="deploy" variant="signal" onPress={searchAgain} />
      <SceneAction label="Arena home" icon="arena" variant="outline" onPress={leaveBattle} />
    </View> : <SceneAction label="Arena home" icon="arena" onPress={leaveBattle} />}>
    <Stack.Screen options={{ gestureEnabled: false }} />
    {connection === 'reconnecting' && snapshot ? <AppText accessibilityRole="alert" style={styles.notice}>Connection lost. Reconnecting...</AppText> : null}
    {!snapshot ? <View style={styles.center}>
      <SceneText>{!matchId ? 'No match to join. Start from the Arena.' : connection === 'reconnecting' ? 'Cannot reach the match yet. Retrying...' : 'Connecting to the match...'}</SceneText>
      <SceneAction label="Arena home" icon="arena" variant="outline" onPress={leaveBattle} />
    </View> : status === 'waiting' ? <WaitingRoom snapshot={snapshot} />
      : status === 'draft' ? <OnlineDraft key={snapshot.draft?.stage} snapshot={snapshot} />
        : status === 'vs' ? <OnlineVersus snapshot={snapshot} />
          : <View style={styles.center}>
            <AppText style={styles.headline}>MATCH OFF.</AppText>
            <SceneText>{calledOffText(snapshot.cancelReason, rival)}</SceneText>
          </View>}
    {confirm ? <WorldOverlay title="Leave the match?" onClose={() => setConfirm(false)}>
      <SceneText>{status === 'waiting' ? 'Your invite will be withdrawn.' : `The match will be called off for you and ${rival}.`}</SceneText>
      <SceneAction label="Leave" icon="close" variant="signal" onPress={() => {
        setConfirm(false);
        useOnlineMatchStore.getState().leave();
        leaveBattle();
      }} />
      <SceneAction label="Stay" icon="back" variant="outline" onPress={() => setConfirm(false)} />
    </WorldOverlay> : null}
  </WorldScene>;
}

const styles = StyleSheet.create({
  actions: { gap: 8 },
  center: { flex: 1, justifyContent: 'center', gap: 18 },
  headline: { color: worldColors.pink, fontFamily: volt.font.display, fontSize: 44, lineHeight: 46 },
  notice: { color: '#FFB7CF', fontSize: 12, lineHeight: 17, paddingBottom: 6 },
});
