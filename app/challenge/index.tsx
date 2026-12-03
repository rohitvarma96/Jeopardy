import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { SettingsButton, SettingsHeading, SettingsNotice } from '../../src/components/settings/SettingsParts';
import { AppText } from '../../src/components/ui';
import { PagedItems } from '../../src/components/ui/PagedItems';
import { SceneAction, SceneText, worldColors } from '../../src/components/world/SceneControls';
import { SceneTabs } from '../../src/components/world/SceneTabs';
import { WorldIcon } from '../../src/components/world/WorldIcon';
import { WorldOverlay } from '../../src/components/world/WorldOverlay';
import { WorldScene } from '../../src/components/world/WorldScene';
import { useOnlineMatchStore } from '../../src/features/online-match/store';
import { routes } from '../../src/navigation/routes';
import { ApiRequestError, isNetworkError } from '../../src/services/api';
import {
  acceptChallenge, blockPlayer, createChallenge, searchPlayers, tidyCode, type FoundPlayer,
} from '../../src/services/challenges';
import { useAccountStore } from '../../src/store/account-store';
import { volt } from '../../src/theme';

type Tab = 'code' | 'find';
const TABS = [{ id: 'code', label: 'Invite code' }, { id: 'find', label: 'Find player' }] as const;
/** Searching waits this long after the last keystroke. */
const SEARCH_DELAY_MS = 350;

const problemText = (error: unknown, fallback: string) => isNetworkError(error)
  ? 'No connection. Check your internet and try again.'
  : error instanceof ApiRequestError ? error.message : fallback;

/**
 * Friend Challenge (online plan, Phase 8): a friendly match against someone you know. Make an invite
 * code to send (or type a friend's), or find a player by name and challenge them directly. Friendly
 * matches pay XP only and never change a rating.
 */
export default function Challenge() {
  const router = useRouter();
  const online = useAccountStore((state) => state.status === 'online');
  const [tab, setTab] = useState<Tab>('code');
  const [code, setCode] = useState('');
  const [query, setQuery] = useState('');
  const [found, setFound] = useState<{ query: string; players: FoundPlayer[] } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [blocking, setBlocking] = useState<FoundPlayer | null>(null);

  const open = (matchId: string) => {
    useOnlineMatchStore.getState().reset();
    router.push({ pathname: routes.onlineMatch, params: { matchId } });
  };
  const run = async (key: string, action: () => Promise<void>, fallback: string) => {
    setBusy(key);
    setProblem(null);
    try {
      await action();
    } catch (error) {
      setProblem(problemText(error, fallback));
    } finally {
      setBusy(null);
    }
  };

  const searchText = query.trim();
  const searching = tab === 'find' && searchText.length >= 2 && online;
  // Results belong to the query they answered; a changed query shows none until its own arrive.
  const players = searching && found?.query === searchText ? found.players : null;
  useEffect(() => {
    if (!searching) return;
    let current = true;
    const timer = setTimeout(() => {
      searchPlayers(searchText).then((result) => { if (current) setFound({ query: searchText, players: result.players }); }, (error: unknown) => {
        if (current) setProblem(problemText(error, 'Search failed. Try again.'));
      });
    }, SEARCH_DELAY_MS);
    return () => { current = false; clearTimeout(timer); };
  }, [searchText, searching]);

  return <WorldScene title="Friend challenge" utilities={false}
    onBack={() => (router.canGoBack() ? router.back() : router.replace(routes.arena))} backLabel="Back">
    <SceneTabs label="Challenge options" items={TABS} selected={tab} onSelect={(next) => { setTab(next); setProblem(null); }} />
    {!online ? <View style={styles.center}>
      <SceneText>Friend challenges need an internet connection. Practice still works offline.</SceneText>
    </View> : tab === 'code' ? <View style={styles.panel}>
      <View style={styles.group}>
        <SettingsHeading>Send a code</SettingsHeading>
        <SceneText muted>Make a code and send it to a friend. It works once, for 10 minutes. You both play a friendly match: XP only.</SceneText>
        <SceneAction label="Create code" icon="deploy" loading={busy === 'create'}
          onPress={() => run('create', async () => open((await createChallenge()).challenge.matchId), 'Could not make a code. Try again.')} />
      </View>
      <View style={styles.group}>
        <SettingsHeading nativeID="code-label">Got a code?</SettingsHeading>
        <TextInput accessibilityLabel="Friend's invite code" accessibilityHint="Six letters and numbers from your friend."
          value={code} onChangeText={(text) => { setCode(tidyCode(text)); setProblem(null); }}
          autoCapitalize="characters" autoCorrect={false} maxLength={7} placeholder="K7QX2M" placeholderTextColor="#677183"
          returnKeyType="go" onSubmitEditing={() => { if (code.length === 6) void run('join', async () => open((await acceptChallenge(code)).matchId), 'Could not join. Check the code.'); }}
          style={styles.codeInput} />
        <SettingsButton label="Join match" icon="next" loading={busy === 'join'} disabled={code.length !== 6}
          onPress={() => void run('join', async () => open((await acceptChallenge(code)).matchId), 'Could not join. Check the code.')} />
      </View>
      {problem ? <SettingsNotice problem>{problem}</SettingsNotice> : null}
    </View> : <View style={styles.panel}>
      <TextInput accessibilityLabel="Search players" accessibilityHint="Type the start of a player name."
        value={query} onChangeText={(text) => { setQuery(text); setProblem(null); }} autoCorrect={false} autoCapitalize="none"
        placeholder="Player name" placeholderTextColor="#677183" returnKeyType="search" style={styles.search} />
      {problem ? <SettingsNotice problem>{problem}</SettingsNotice> : null}
      {players === null ? <SceneText muted>{searching ? 'Searching...'
        : 'Type at least 2 letters of their name. Offline players cannot get a direct challenge: send them a code instead.'}</SceneText>
        : players.length === 0 ? <SceneText muted>No players found with that name.</SceneText>
          : <PagedItems items={players} keyExtractor={(player) => player.id} label="Players" itemHeight={76}
            renderItem={(player) => <View style={styles.player}>
              <View style={styles.playerCopy}>
                <AppText numberOfLines={1} style={styles.playerName}>{player.username}</AppText>
                <View style={styles.statusRow}>
                  <View style={[styles.dot, player.online ? styles.online : styles.offline]} />
                  <AppText style={styles.status}>{`LV ${player.level} / ${player.online ? 'ONLINE' : 'OFFLINE'}`}</AppText>
                </View>
              </View>
              <Pressable accessibilityRole="button" accessibilityLabel={`Block ${player.username}`} onPress={() => setBlocking(player)}
                style={({ pressed }) => [styles.block, pressed && styles.pressed]}>
                <WorldIcon name="ban" size={18} color={worldColors.muted} />
              </Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel={`Challenge ${player.username}`}
                accessibilityState={{ disabled: !player.online || busy !== null }} disabled={!player.online || busy !== null}
                onPress={() => void run(`challenge-${player.id}`, async () => open((await createChallenge(player.id)).challenge.matchId), 'Could not send the challenge.')}
                style={({ pressed }) => [styles.challenge, !player.online && styles.dim, pressed && styles.pressed]}>
                <AppText style={styles.challengeText}>{busy === `challenge-${player.id}` ? '...' : 'CHALLENGE'}</AppText>
              </Pressable>
            </View>} />}
    </View>}
    {blocking ? <WorldOverlay title={`Block ${blocking.username}?`} onClose={() => setBlocking(null)}>
      <SceneText>They will not find you, challenge you or join your codes, and you will not see them in search.</SceneText>
      <SceneAction label="Block" icon="ban" variant="signal" onPress={() => {
        const target = blocking;
        setBlocking(null);
        void run(`block-${target.id}`, async () => {
          await blockPlayer(target.id);
          setFound((last) => last && { ...last, players: last.players.filter((player) => player.id !== target.id) });
        }, 'Could not block that player.');
      }} />
      <SceneAction label="Cancel" icon="back" variant="outline" onPress={() => setBlocking(null)} />
    </WorldOverlay> : null}
  </WorldScene>;
}

const styles = StyleSheet.create({
  center: { flex: 1, justifyContent: 'center' },
  panel: { flex: 1, minHeight: 0, gap: 18 },
  group: { gap: 8 },
  codeInput: {
    minHeight: 56, paddingHorizontal: 14, color: worldColors.acid, fontFamily: volt.font.technical, fontSize: 26, letterSpacing: 6,
    backgroundColor: '#10131AEE', borderWidth: 1, borderColor: '#677183', borderLeftWidth: 3, borderLeftColor: worldColors.pink,
  },
  search: {
    minHeight: 52, paddingHorizontal: 14, color: worldColors.paper, fontSize: 17,
    backgroundColor: '#10131AEE', borderWidth: 1, borderColor: '#677183', borderLeftWidth: 3, borderLeftColor: worldColors.pink,
  },
  player: { minHeight: 68, flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 12, backgroundColor: '#10131ADD', borderLeftWidth: 2, borderLeftColor: worldColors.pink },
  playerCopy: { flex: 1, minWidth: 0, gap: 3 },
  playerName: { color: worldColors.paper, fontFamily: volt.font.display, fontSize: 22, lineHeight: 25 },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 7, height: 7, borderRadius: 4 },
  online: { backgroundColor: worldColors.acid },
  offline: { backgroundColor: '#677183' },
  status: { color: worldColors.muted, fontFamily: volt.font.technical, fontSize: 9, letterSpacing: 0.6 },
  block: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  challenge: { minHeight: 44, paddingHorizontal: 12, marginRight: 8, justifyContent: 'center', backgroundColor: worldColors.acid },
  challengeText: { color: worldColors.ink, fontFamily: volt.font.display, fontSize: 17 },
  dim: { opacity: 0.4 },
  pressed: { opacity: 0.8, transform: [{ translateY: 1 }] },
});
