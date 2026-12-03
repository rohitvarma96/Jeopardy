import { useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';

import { getFighter } from '../../src/data/fighters';
import { preparationError } from '../../src/features/loadout/preparation';
import { useMatchSetupStore } from '../../src/features/match-setup/store';
import { useRejoinableMatch } from '../../src/features/online-match/rejoin';
import { accountSummary, useAccountStore } from '../../src/store/account-store';
import { usePlayerStore } from '../../src/store/player-store';
import { routes } from '../../src/navigation/routes';
import { volt } from '../../src/theme';
import { AppText } from '../../src/components/ui';
import { BrawlerStage, type BrawlerPerformanceHandle } from '../../src/components/world/BrawlerStage';
import { SceneAction, SceneText, SigilButton, worldColors } from '../../src/components/world/SceneControls';
import { WorldIcon } from '../../src/components/world/WorldIcon';
import { WorldOverlay } from '../../src/components/world/WorldOverlay';
import { WorldScene } from '../../src/components/world/WorldScene';

export default function Arena() {
  const router = useRouter();
  const player = usePlayerStore();
  const account = useAccountStore();
  const { width, height, fontScale } = useWindowDimensions();
  const [modes, setModes] = useState(false);
  const performance = useRef<BrawlerPerformanceHandle>(null);
  const ready = player.status === 'ready';
  const fighter = getFighter(player.fighterId);
  const compact = height < 720 || fontScale >= 1.5;
  const wide = width >= 850 && fontScale < 1.5;
  const pending = player.matches.filter((match) => match.capsule && !match.capsule.opened).length;
  const problem = preparationError(player);
  // Who is playing, and whether the account is connected: always visible on the Arena.
  const name = account.user?.username ?? player.profile.username;
  const summary = accountSummary(account);
  const rejoin = useRejoinableMatch();
  const deploy = () => {
    if (problem) return;
    performance.current?.ready();
    useMatchSetupStore.getState().beginSetup('practice');
    router.push(routes.matchmaking);
  };
  return <WorldScene title="Arena" tab footer={ready ? <View style={styles.deployRow}>
    <Pressable accessibilityRole="button" accessibilityLabel="Choose game mode" onPress={() => setModes(true)} style={styles.mode}>
      <WorldIcon name="arena" size={20} color={worldColors.acid} />
      <View><AppText maxFontSizeMultiplier={1.2} style={styles.modeName}>AI DUEL</AppText><AppText allowFontScaling={false} style={styles.micro}>TAP: AI OR FRIEND</AppText></View>
    </Pressable>
    <SceneAction label={problem ? 'Repair kit' : 'Duel'} icon={problem ? 'armory' : 'deploy'}
      variant={problem ? 'primary' : 'signal'} disabled={!ready} style={styles.deploy}
      onPress={problem ? () => router.navigate(routes.armory) : deploy} />
  </View> : undefined}>
    {ready ? <>
      {rejoin ? <Pressable testID="rejoin-match" accessibilityRole="button" accessibilityLabel="Rejoin your match in progress"
        onPress={() => router.push({ pathname: routes.onlineMatch, params: { matchId: rejoin } })} style={styles.rejoin}>
        <WorldIcon name="arena" size={18} color={worldColors.ink} />
        <AppText allowFontScaling={false} style={styles.rejoinText}>MATCH IN PROGRESS / TAP TO REJOIN</AppText>
      </Pressable> : null}
      <View style={styles.identity}>
        <Pressable accessibilityRole="button" accessibilityLabel={`Open Career. Playing as ${name}, ${summary.text.toLowerCase()}`}
          onPress={() => router.navigate(routes.career)} style={styles.player}>
          <View accessible accessibilityLabel={`Level ${player.profile.level}`} style={styles.crest}><AppText style={styles.level}>{player.profile.level}</AppText></View>
          <View style={styles.playerCopy}>
            <AppText testID="arena-player-name" numberOfLines={1} maxFontSizeMultiplier={1.2} style={styles.playerName}>{name}</AppText>
            <View style={styles.statusRow}>
              <View style={[styles.statusDot, styles[summary.tone]]} />
              <AppText testID="arena-account-status" allowFontScaling={false} style={styles.status}>{summary.text}</AppText>
            </View>
            <AppText allowFontScaling={false} style={styles.micro}>{player.profile.xp} / {player.profile.xpForNextLevel} XP</AppText>
            <View accessible accessibilityRole="progressbar" accessibilityLabel={`XP to level ${player.profile.level + 1}`}
              accessibilityValue={{ min: 0, max: player.profile.xpForNextLevel, now: player.profile.xp }} style={styles.xpTrack}>
              <View style={[styles.xp, { width: `${player.profile.xp / player.profile.xpForNextLevel * 100}%` }]} />
            </View>
          </View>
        </Pressable>
        <SigilButton icon="vault" label="Open earned chests" badge={pending} onPress={() => router.navigate(routes.vault)} />
      </View>
      <View style={[styles.main, wide && styles.wideMain]}>
        <View style={[styles.stage, wide && styles.wideStage]}>
          <View style={styles.stageTouch}>
            <BrawlerStage fighterId={fighter.id} animated={!modes} interactive ref={performance}
              onInspect={() => router.navigate(routes.brawlers)} />
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel="Change Brawler" accessibilityHint="Open the Brawler hangar."
            onPress={() => router.navigate(routes.brawlers)} style={styles.brawlerCopy}>
            <AppText maxFontSizeMultiplier={1.2} style={[styles.name, compact && styles.compactName]}>{fighter.name.toUpperCase()}</AppText>
            <View style={styles.inspectRow}><AppText maxFontSizeMultiplier={1.2} style={styles.passive}>{fighter.passive.name}</AppText>
              <WorldIcon name="brawlers" size={16} color={worldColors.acid} /></View>
          </Pressable>
        </View>
        <View style={[styles.prep, wide && styles.widePrep]}>
          <View style={styles.prepHeader}>
            <AppText maxFontSizeMultiplier={1.2} style={styles.micro}>YOUR THREE POWERS</AppText>
            {!compact ? <SceneText muted>Outthink. Outplay.</SceneText> : null}
          </View>
          <View style={styles.sockets}>
            {player.boosterIds.map((id, index) => <Pressable key={index} accessibilityRole="button"
              accessibilityLabel={`Inspect power socket ${index + 1}`} onPress={() => router.navigate(routes.armory)} style={styles.socket}>
              <WorldIcon name={id} size={compact ? 23 : 29} color={worldColors.acid} />
              <AppText allowFontScaling={false} style={styles.slot}>0{index + 1}</AppText>
            </Pressable>)}
          </View>
          {problem ? <SceneText style={styles.repair}>{problem}</SceneText> : null}
          {wide ? <View style={styles.broadcast}>
            <AppText style={styles.broadcastType}>THINK FAST.{'\n'}HIT HARDER.</AppText>
            <SceneText muted>Knowledge is your weapon.</SceneText>
          </View> : null}
        </View>
      </View>
      <AppText allowFontScaling={false} style={styles.local}>SAVED TO YOUR ACCOUNT / {player.profile.rank.toUpperCase()}</AppText>
    </> : <View style={styles.loading}><SceneText>Your Brawler appears when your progress loads.</SceneText></View>}
    {modes ? <WorldOverlay title="Game modes" onClose={() => setModes(false)}>
      <AppText style={styles.overlayTitle}>AI DUEL</AppText>
      <SceneText>Practice against the computer at your own pace. Works offline; earns nothing.</SceneText>
      <SceneAction label="AI Duel selected" icon="equip" onPress={() => setModes(false)} />
      <AppText style={styles.overlayTitle}>FRIEND CHALLENGE</AppText>
      <SceneText>A live match against a friend: send an invite code, or find them by name. Friendly: XP only.</SceneText>
      <SceneAction label="Challenge a friend" icon="deploy" variant="outline" disabled={account.status !== 'online'}
        onPress={() => { setModes(false); router.push(routes.challenge); }} />
      <SceneText muted>{account.status === 'online' ? 'Ranked Online comes later.' : 'Friend Challenge needs an internet connection.'}</SceneText>
    </WorldOverlay> : null}
  </WorldScene>;
}

const styles = StyleSheet.create({
  rejoin: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, minHeight: 44, marginBottom: 8, backgroundColor: worldColors.acid },
  rejoinText: { color: worldColors.ink, fontFamily: volt.font.technical, fontSize: 11, letterSpacing: 0.6 },
  identity: { flexDirection: 'row', gap: 12, alignItems: 'center', justifyContent: 'space-between' },
  player: { flex: 1, minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 10 },
  crest: { width: 38, height: 44, backgroundColor: worldColors.paper, borderBottomWidth: 5, borderBottomColor: worldColors.pink, alignItems: 'center', justifyContent: 'center', transform: [{ rotate: '-4deg' }] },
  level: { fontFamily: volt.font.display, fontSize: 27, lineHeight: 30, color: worldColors.ink },
  playerCopy: { flex: 1, maxWidth: 260, gap: 2 },
  playerName: { color: worldColors.paper, fontFamily: volt.font.display, fontSize: 22, lineHeight: 24 },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  statusDot: { width: 7, height: 7, borderRadius: 4 },
  online: { backgroundColor: worldColors.acid },
  connecting: { backgroundColor: worldColors.muted },
  offline: { backgroundColor: worldColors.pink },
  status: { color: worldColors.paper, fontFamily: volt.font.technical, fontSize: 9, lineHeight: 13, letterSpacing: 0.8 },
  micro: { color: worldColors.muted, fontFamily: volt.font.technical, fontSize: 8, lineHeight: 13, letterSpacing: 0.6 },
  xpTrack: { backgroundColor: '#050A13', height: 3, width: '100%' },
  xp: { backgroundColor: worldColors.acid, height: 3 },
  main: { flex: 1, minHeight: 0, gap: 8 },
  wideMain: { flexDirection: 'row', gap: 40 },
  stage: { flex: 1, minHeight: 0 },
  wideStage: { flex: 1.5 },
  stageTouch: { flex: 1, minHeight: 0 },
  brawlerCopy: { position: 'absolute', left: 0, bottom: 9, minHeight: 48, maxWidth: '75%', backgroundColor: '#10131AB0', padding: 6, borderLeftWidth: 3, borderLeftColor: worldColors.pink },
  inspectRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  name: { color: worldColors.paper, fontFamily: volt.font.display, fontSize: 42, lineHeight: 40 },
  compactName: { fontSize: 30, lineHeight: 30 },
  passive: { color: worldColors.acid, fontSize: 11, lineHeight: 16 },
  prep: { gap: 5 },
  widePrep: { flex: 1, justifyContent: 'center' },
  prepHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  sockets: { flexDirection: 'row', gap: 8 },
  socket: { flex: 1, minHeight: 49, flexDirection: 'row', gap: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: '#10131AC0', borderWidth: 1, borderColor: '#8D9A9370', borderBottomWidth: 2, borderBottomColor: worldColors.acid },
  slot: { color: worldColors.muted, fontSize: 9 },
  repair: { color: '#FFB7CF', fontSize: 11, lineHeight: 15 },
  local: { color: worldColors.muted, fontSize: 7, lineHeight: 11, textAlign: 'center', marginTop: 4 },
  deployRow: { flexDirection: 'row', gap: 10 },
  mode: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderColor: '#748398', padding: 9, minHeight: 56, backgroundColor: '#10131AC0' },
  modeName: { color: worldColors.paper, fontFamily: volt.font.display, fontSize: 24, lineHeight: 25 },
  deploy: { width: '44%', minWidth: 144, maxWidth: 224 },
  broadcast: { gap: 12, marginTop: 28 },
  broadcastType: { color: worldColors.paper, fontFamily: 'Bangers', fontSize: 66, lineHeight: 63, transform: [{ rotate: '-4deg' }] },
  loading: { flex: 1, justifyContent: 'center' },
  overlayTitle: { color: worldColors.paper, fontFamily: volt.font.display, fontSize: 30, lineHeight: 33 },
});
