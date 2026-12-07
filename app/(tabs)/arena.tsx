import { useRouter } from 'expo-router';
import { useRef } from 'react';
import { Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';

import { powerDevices } from '../../src/assets/relay-units';
import { getBooster, isBattleBoosterId } from '../../src/data/boosters';
import { getFighter } from '../../src/data/fighters';
import { getGameMode } from '../../src/data/modes';
import { preparationError } from '../../src/features/loadout/preparation';
import { useMatchSetupStore } from '../../src/features/match-setup/store';
import { useRejoinableMatch } from '../../src/features/online-match/rejoin';
import { accountSummary, useAccountStore } from '../../src/store/account-store';
import { usePlayerStore } from '../../src/store/player-store';
import { routes } from '../../src/navigation/routes';
import { volt } from '../../src/theme';
import { cutline } from '../../src/theme/cutline';
import { AppText } from '../../src/components/ui';
import { PressTravel } from '../../src/components/ui/RelayFeedback';
import { UnitArt, UnitField } from '../../src/components/ui/RelayUnit';
import { BrawlerStage, type BrawlerPerformanceHandle } from '../../src/components/world/BrawlerStage';
import { CutlinePoster } from '../../src/components/world/CutlinePoster';
import { SceneAction, SceneText, SigilButton, worldColors } from '../../src/components/world/SceneControls';
import { WorldIcon, type WorldIconName } from '../../src/components/world/WorldIcon';
import { WorldScene } from '../../src/components/world/WorldScene';

export default function Arena() {
  const router = useRouter();
  const player = usePlayerStore();
  const account = useAccountStore();
  const { width, height, fontScale } = useWindowDimensions();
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
  // Live play (Open challenge, Play friend) needs the account connected; Play offline always works.
  const online = account.status === 'online';
  const playOffline = () => {
    performance.current?.ready();
    useMatchSetupStore.getState().beginSetup('practice');
    router.push(routes.matchmaking);
  };
  const openChallenge = () => {
    performance.current?.ready();
    router.push(routes.onlineSearch);
  };
  // Three ways to play: Open challenge (matchmaking) leads; Play friend and Play offline sit above it.
  // Every mode needs a valid loadout, so a broken one shows only the way to repair it.
  return <WorldScene title="Arena" tab edgeToEdge footer={!ready ? undefined : problem
    ? <SceneAction label="Repair kit" icon="armory" onPress={() => router.navigate(routes.armory)} />
    : <View style={styles.modes}>
      <View style={styles.modeRow}>
        <ModeTile mode="friend-challenge" icon="brawlers" compact={compact} disabled={!online} onPress={() => router.push(routes.challenge)} />
        <ModeTile mode="practice" icon="arena" compact={compact} onPress={playOffline} />
      </View>
      <SceneAction label={getGameMode('open-challenge').name} icon="deploy" variant="signal" disabled={!online}
        style={compact && styles.compactCommand} onPress={openChallenge} />
    </View>}>
    {ready ? <>
      {rejoin ? <Pressable testID="rejoin-match" accessibilityRole="button" accessibilityLabel="Rejoin your match in progress"
        onPress={() => router.push({ pathname: routes.onlineMatch, params: { matchId: rejoin } })}
        style={[styles.rejoin, { marginHorizontal: compact ? 10 : 20 }]}>
        <WorldIcon name="arena" size={18} color={cutline.ink} />
        <AppText allowFontScaling={false} style={styles.rejoinText}>MATCH IN PROGRESS / TAP TO REJOIN</AppText>
      </Pressable> : null}
      <View style={[styles.identity, { paddingHorizontal: compact ? 10 : 20 }]}>
        <Pressable accessibilityRole="button" accessibilityLabel={`Open Career. Playing as ${name}, ${summary.text.toLowerCase()}`}
          onPress={() => router.navigate(routes.career)} style={styles.player}>
          <View accessible accessibilityLabel={`Level ${player.profile.level}`} style={styles.crest}>
            <AppText style={styles.level}>{player.profile.level}</AppText>
          </View>
          <View style={styles.playerCopy}>
            <AppText testID="arena-player-name" numberOfLines={1} maxFontSizeMultiplier={1.2} style={styles.playerName}>{name}</AppText>
            <View style={styles.statusRow}>
              <View style={[styles.statusDot, styles[summary.tone]]} />
              <AppText testID="arena-account-status" allowFontScaling={false} style={styles.status}>{summary.text}</AppText>
            </View>
            <AppText allowFontScaling={false} style={styles.micro}>{player.profile.xp} of {player.profile.xpForNextLevel} XP</AppText>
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
          <CutlinePoster tone="signal" word={fighter.name.split(' ')[0].toUpperCase()} compact={compact} />
          <View style={styles.stageTouch}>
            <BrawlerStage fighterId={fighter.id} animated interactive ref={performance}
              onInspect={() => router.navigate(routes.brawlers)} />
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel="Change Brawler" accessibilityHint="Open the Brawler hangar."
            onPress={() => router.navigate(routes.brawlers)} style={styles.brawlerCopy}>
            <AppText maxFontSizeMultiplier={1.2} style={[styles.name, compact && styles.compactName]}>{fighter.name.toUpperCase()}</AppText>
            <View style={styles.inspectRow}><AppText maxFontSizeMultiplier={1.2} style={styles.passive}>{fighter.passive.name}</AppText>
              <WorldIcon name="next" size={15} color={cutline.muted} /></View>
          </Pressable>
        </View>
        <View style={[styles.prep, wide && styles.widePrep, { paddingHorizontal: compact ? 10 : 20 }]}>
          {wide ? <AppText style={styles.broadcastType}>Ready for the next duel?</AppText> : null}
          <AppText maxFontSizeMultiplier={1.2} style={styles.prepLabel}>Equipped powers</AppText>
          <View style={styles.sockets}>
            {player.boosterIds.map((id, index) => {
              const art = powerDevices[id];
              const compatible = isBattleBoosterId(id);
              return <Pressable key={index} accessibilityRole="button" accessibilityHint={getBooster(id).name}
                accessibilityLabel={`Inspect power socket ${index + 1}`} onPress={() => router.navigate(routes.armory)}
                style={[styles.socket, { borderBottomColor: compatible ? cutline.edge : cutline.red }]}>
                {({ pressed }) => <>
                  <UnitField art={art} dormant={!compatible} pressed={pressed} />
                  <PressTravel pressed={pressed} pointerEvents="none">
                    <UnitArt art={art} size={compact ? 23 : 29} drawSize={compact ? 31 : 37} dormant={!compatible} />
                  </PressTravel>
                  <AppText allowFontScaling={false} style={styles.slot}>0{index + 1}</AppText>
                </>}
              </Pressable>;
            })}
          </View>
          {problem ? <SceneText style={styles.repair}>{problem}</SceneText> : null}
        </View>
      </View>
    </> : null}
  </WorldScene>;
}

/** A game mode in Aayush's mode-chip style: icon, name and a short line saying what it is. */
function ModeTile({ mode, icon, compact, disabled = false, onPress }: {
  mode: 'friend-challenge' | 'practice'; icon: WorldIconName; compact: boolean; disabled?: boolean; onPress: () => void;
}) {
  const { name, tagline } = getGameMode(mode);
  const note = disabled ? 'Needs a connection' : tagline;
  return <Pressable accessibilityRole="button" accessibilityLabel={name} accessibilityHint={note}
    accessibilityState={{ disabled }} disabled={disabled} onPress={onPress}
    style={({ pressed }) => [styles.mode, compact && styles.compactMode, pressed && styles.modeContact, disabled && styles.modeOff]}>
    {({ pressed }) => <>
      <WorldIcon name={icon} size={20} color={pressed ? cutline.lime : disabled ? cutline.muted : cutline.white} />
      <View style={styles.modeCopy}>
        <AppText maxFontSizeMultiplier={1.2} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={styles.modeName}>{name}</AppText>
        <SceneText muted style={styles.micro}>{note}</SceneText>
      </View>
    </>}
  </Pressable>;
}

const styles = StyleSheet.create({
  rejoin: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, minHeight: 44, marginBottom: 8, backgroundColor: cutline.lime },
  rejoinText: { color: worldColors.ink, fontFamily: volt.font.technical, fontSize: 11, letterSpacing: 0.6 },
  identity: { flexDirection: 'row', gap: 12, alignItems: 'center', justifyContent: 'space-between' },
  player: { flex: 1, minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 10 },
  crest: { width: 38, height: 44, backgroundColor: cutline.paper, borderBottomWidth: 3, borderBottomColor: cutline.red, alignItems: 'center', justifyContent: 'center' },
  level: { fontFamily: volt.font.display, fontSize: 27, lineHeight: 30, color: worldColors.ink },
  playerCopy: { flex: 1, maxWidth: 230, gap: 2 },
  playerName: { color: cutline.white, fontFamily: volt.font.display, fontSize: 22, lineHeight: 24 },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  statusDot: { width: 7, height: 7, borderRadius: 4 },
  online: { backgroundColor: cutline.lime },
  connecting: { backgroundColor: cutline.muted },
  offline: { backgroundColor: cutline.red },
  status: { color: cutline.white, fontFamily: volt.font.technical, fontSize: 9, lineHeight: 13, letterSpacing: 0.8 },
  micro: { color: worldColors.muted, fontSize: 11, lineHeight: 15 },
  xpTrack: { backgroundColor: cutline.rule, height: 3, width: '100%' },
  xp: { backgroundColor: worldColors.acid, height: 3 },
  main: { flex: 1, minHeight: 0, gap: 8 },
  wideMain: { flexDirection: 'row', gap: 40 },
  stage: { flex: 1, minHeight: 0, overflow: 'hidden', backgroundColor: '#521B23' },
  wideStage: { flex: 1.5 },
  stageTouch: { flex: 1, minHeight: 0 },
  brawlerCopy: { position: 'absolute', left: 8, bottom: 9, minHeight: 48, maxWidth: '77%', backgroundColor: cutline.glassStrong, paddingVertical: 5, paddingHorizontal: 9, borderLeftWidth: 2, borderLeftColor: cutline.white, borderWidth: 1, borderColor: cutline.glassRule },
  inspectRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  name: { color: worldColors.paper, fontFamily: volt.font.display, fontSize: 42, lineHeight: 40 },
  compactName: { fontSize: 30, lineHeight: 30 },
  passive: { color: cutline.muted, fontSize: 12, lineHeight: 16 },
  prep: { gap: 5 },
  widePrep: { flex: 1, justifyContent: 'center' },
  prepLabel: { color: cutline.white, fontFamily: volt.font.display, fontSize: 17, lineHeight: 20 },
  sockets: { flexDirection: 'row', gap: 8 },
  socket: { flex: 1, minHeight: 49, flexDirection: 'row', gap: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: cutline.glass, borderWidth: 1, borderColor: cutline.glassRule, borderBottomWidth: 2 },
  slot: { color: worldColors.muted, fontSize: 11, fontFamily: volt.font.technical },
  repair: { color: cutline.warning, fontSize: 12, lineHeight: 16 },
  modes: { gap: 8 },
  modeRow: { flexDirection: 'row', gap: 8 },
  mode: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderColor: cutline.edge, padding: 9, minHeight: 56, backgroundColor: cutline.panel },
  compactMode: { minHeight: 48, paddingVertical: 6 },
  modeContact: { borderColor: cutline.lime },
  modeOff: { opacity: 0.5 },
  modeCopy: { flex: 1, minWidth: 0 },
  modeName: { color: worldColors.paper, fontFamily: volt.font.display, fontSize: 22, lineHeight: 24 },
  compactCommand: { minHeight: 56 },
  broadcastType: { color: worldColors.paper, fontFamily: volt.font.display, fontSize: 68, lineHeight: 64, textTransform: 'uppercase', marginBottom: 16 },
});
