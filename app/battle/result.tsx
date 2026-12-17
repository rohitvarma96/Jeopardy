import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { QuestionReport } from '../../src/components/battle/QuestionReport';
import { ResultTableau } from '../../src/components/battle/ResultTableau';
import { PagedItems } from '../../src/components/ui/PagedItems';
import { SceneAction, SceneText, SigilButton } from '../../src/components/world/SceneControls';
import { WorldOverlay } from '../../src/components/world/WorldOverlay';
import { WorldScene } from '../../src/components/world/WorldScene';
import { leaveBattle, playAgain } from '../../src/features/battle/session';
import { useBattleStore } from '../../src/features/battle/store';
import { useOnlineMatchStore } from '../../src/features/online-match/store';
import { askedInBattle, type AskedQuestion } from '../../src/features/questions/asked';
import { routes } from '../../src/navigation/routes';
import { ApiRequestError } from '../../src/services/api';
import { createChallenge } from '../../src/services/challenges';
import { practiceRecord, usePlayerStore } from '../../src/store/player-store';

const NONE_ASKED: readonly AskedQuestion[] = [];

/**
 * A finished match: the Practice duel just played (it earns nothing and is not saved), or, with a
 * `matchId`, a match from the server's history with its rewards and chest.
 */
export default function Result() {
  const router = useRouter();
  const { matchId, from } = useLocalSearchParams<{ matchId?: string; from?: string }>();
  const archive = from === 'archive' && !!matchId;
  const battle = useBattleStore((state) => state.battle);
  const player = usePlayerStore();
  const [details, setDetails] = useState(false);
  const [rematchProblem, setRematchProblem] = useState<string | null>(null);
  // The Practice duel just played is shown but never saved; anything else comes from the server's history.
  const practice = !archive && !matchId && battle?.outcome ? practiceRecord(battle, player.profile) : null;
  const record = practice ?? player.matches.find((match) => match.matchId === (matchId ?? player.matches[0]?.matchId));
  const won = record?.outcome.winner === 'player';
  const drew = record?.outcome.winner === null;
  const chest = record?.capsule && !record.capsule.opened ? record.capsule : null;
  const backToArchive = () => { if (router.canGoBack()) router.back(); else router.replace(routes.career); };
  // A friendly match's Rematch challenges the same friend again (Phase 8); an open challenge searches
  // for a new rival (Phase 9); Practice starts a new duel.
  const rival = useOnlineMatchStore((state) => (record && state.snapshot?.matchId === record.matchId ? state.snapshot.rival : null));
  // "Report a question": the questions of the match just played (not one opened from the archive).
  const onlineAsked = useOnlineMatchStore((state) => (record && state.snapshot?.matchId === record.matchId ? state.asked : NONE_ASKED));
  const asked = archive ? NONE_ASKED : practice ? askedInBattle(battle) : onlineAsked;
  const [reporting, setReporting] = useState(false);
  const open = record?.mode === 'open';
  const searchAgain = () => {
    useOnlineMatchStore.getState().reset();
    router.replace(routes.onlineSearch);
  };
  const rematch = archive ? null : open ? searchAgain : record?.mode === 'friendly' ? rival ? async () => {
    setRematchProblem(null);
    try {
      const { challenge } = await createChallenge(rival.userId);
      useOnlineMatchStore.getState().reset();
      router.replace({ pathname: routes.onlineMatch, params: { matchId: challenge.matchId } });
    } catch (error) {
      setRematchProblem(error instanceof ApiRequestError ? error.message : 'Could not send the rematch. Check your connection.');
    }
  } : null : playAgain;
  return <WorldScene title={record ? won ? 'Victory' : drew ? 'Draw' : 'Defeat' : 'Results'} utilities={false}
    entrance={false}
    onBack={archive ? backToArchive : leaveBattle} backLabel={archive ? 'Back to duel archive' : 'Leave results'} footer={record ? <View style={styles.actions}>
      <SceneAction label={chest ? 'Open chest' : 'Arena'}
        accessibilityLabel={chest ? 'Open earned chest' : 'Arena home'} icon={chest ? 'vault' : 'arena'}
        style={styles.primary} onPress={() => chest
          ? router.push({ pathname: routes.rewards, params: { matchId: record.matchId } }) : leaveBattle()} />
      {rematch ? <SigilButton icon="deploy" label={open ? 'Find a new rival' : 'Rematch'} onPress={() => void rematch()} /> : null}
      <SigilButton icon="career" label="Inspect match record" onPress={() => setDetails(true)} />
      {asked.length ? <SigilButton icon="info" label="Report a question" onPress={() => setReporting(true)} /> : null}
    </View> : undefined}>
    {!record ? <View style={styles.recovery}>
      <SceneText>{matchId ? 'The requested match was not found.' : 'No results yet. Finish a duel first.'}</SceneText>
      <SceneAction label={archive ? 'Duel archive' : 'Arena home'} icon={archive ? 'career' : 'arena'} onPress={archive ? backToArchive : leaveBattle} />
    </View> : <ResultTableau key={record.matchId} record={record}
      fresh={Boolean(practice)}
      account={!practice && player.matches[0]?.matchId === record.matchId && player.profile.level === record.levelAfter ? player.profile : undefined} />}
    {rematchProblem ? <SceneText>{rematchProblem}</SceneText> : null}
    {details && record ? <WorldOverlay title="Match record" onClose={() => setDetails(false)}>
      <PagedItems items={[
        { label: 'Your damage score', value: record.fighters.player.score },
        { label: 'Rival damage score', value: record.fighters.opponent.score },
        { label: 'Your final HP', value: record.fighters.player.hp },
        { label: 'Rival final HP', value: record.fighters.opponent.hp },
        { label: 'Correct answers', value: record.fighters.player.stats.correct },
        { label: 'Wrong answers', value: record.fighters.player.stats.wrong },
        { label: 'Timeouts', value: record.fighters.player.stats.timeouts },
        { label: 'Attacks blocked', value: record.fighters.player.stats.attacksBlocked },
      ]} keyExtractor={(item) => item.label} label="Match details" itemHeight={52}
        renderItem={(item) => <SceneText>{item.label}: {item.value}</SceneText>} />
    </WorldOverlay> : null}
    {reporting ? <QuestionReport asked={asked} onClose={() => setReporting(false)} /> : null}
  </WorldScene>;
}
const styles = StyleSheet.create({
  actions: { flexDirection: 'row', gap: 6, alignItems: 'center' },
  primary: { flex: 1 },
  recovery: { flex: 1, justifyContent: 'center', gap: 20 },
});
