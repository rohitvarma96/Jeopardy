import { useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';

import { powerDevices } from '../../src/assets/relay-units';
import { getBooster, isBattleBoosterId } from '../../src/data/boosters';
import { getFighter } from '../../src/data/fighters';
import { useBattleStore } from '../../src/features/battle/store';
import { preparationError } from '../../src/features/loadout/preparation';
import { useMatchSetupStore } from '../../src/features/match-setup/store';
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
import { WorldIcon } from '../../src/components/world/WorldIcon';
import { WorldOverlay } from '../../src/components/world/WorldOverlay';
import { WorldScene } from '../../src/components/world/WorldScene';

export default function Arena() {
  const router = useRouter();
  const player = usePlayerStore();
  const battle = useBattleStore((state) => state.battle);
  const { width, height, fontScale } = useWindowDimensions();
  const [modes, setModes] = useState(false);
  const performance = useRef<BrawlerPerformanceHandle>(null);
  const ready = player.status === 'ready';
  const fighter = getFighter(player.fighterId);
  const compact = height < 720 || fontScale >= 1.5;
  const wide = width >= 850 && fontScale < 1.5;
  const pending = player.matches.filter((match) => match.capsule && !match.capsule.opened).length;
  const problem = preparationError(player);
  const unsaved = !!battle?.outcome && !player.matches.some((record) => record.matchId === battle.setup.matchId);
  const deploy = () => {
    if (problem || unsaved) return;
    performance.current?.ready();
    useMatchSetupStore.getState().beginSetup('offline-duel');
    router.push(routes.matchmaking);
  };
  return <WorldScene title="Arena" tab edgeToEdge footer={ready ? <View style={styles.deployRow}>
    <Pressable accessibilityRole="button" accessibilityLabel="Choose game mode" onPress={() => setModes(true)}
      style={({ pressed }) => [styles.mode, pressed && styles.modeContact]}>
      {({ pressed }) => <>
        <WorldIcon name="arena" size={20} color={pressed ? cutline.lime : cutline.white} />
        <View style={styles.modeCopy}><AppText maxFontSizeMultiplier={1.2} style={styles.modeName}>AI duel</AppText><SceneText muted style={styles.micro}>Offline</SceneText></View>
      </>}
    </Pressable>
    <SceneAction label={problem ? 'Repair kit' : 'Duel'} icon={problem ? 'armory' : 'deploy'}
      variant={problem ? 'primary' : 'signal'} disabled={!ready || unsaved} style={styles.deploy}
      onPress={problem ? () => router.navigate(routes.armory) : deploy} />
  </View> : undefined}>
    {ready ? <>
      <View style={[styles.identity, { paddingHorizontal: compact ? 10 : 20 }]}>
        <Pressable accessibilityRole="button" accessibilityLabel="Open Career" onPress={() => router.navigate(routes.career)} style={styles.player}>
          <View accessible accessibilityLabel={`Level ${player.profile.level}`} style={styles.crest}>
            <AppText style={styles.level}>{player.profile.level}</AppText>
          </View>
          <View style={styles.playerCopy}>
            <SceneText>{player.profile.username}</SceneText>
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
            <BrawlerStage fighterId={fighter.id} animated={!modes} interactive ref={performance}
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
    {modes ? <WorldOverlay title="Game modes" onClose={() => setModes(false)}>
      <WorldIcon name="arena" size={48} color={cutline.lime} />
      <AppText style={styles.overlayTitle}>AI duel</AppText>
      <SceneText>Play offline against an AI rival. You both answer the same question. Faster correct answers deal more damage.</SceneText>
      <SceneAction label="Done" icon="equip" onPress={() => setModes(false)} />
    </WorldOverlay> : null}
  </WorldScene>;
}

const styles = StyleSheet.create({
  identity: { flexDirection: 'row', gap: 12, alignItems: 'center', justifyContent: 'space-between' },
  player: { flex: 1, minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 10 },
  crest: { width: 38, height: 44, backgroundColor: cutline.paper, borderBottomWidth: 3, borderBottomColor: cutline.red, alignItems: 'center', justifyContent: 'center' },
  level: { fontFamily: volt.font.display, fontSize: 27, lineHeight: 30, color: worldColors.ink },
  playerCopy: { flex: 1, maxWidth: 230, gap: 2 },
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
  deployRow: { flexDirection: 'row', gap: 10 },
  mode: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderColor: cutline.edge, padding: 9, minHeight: 56, backgroundColor: cutline.panel },
  modeContact: { borderColor: cutline.lime },
  modeCopy: { flexShrink: 1 },
  modeName: { color: worldColors.paper, fontFamily: volt.font.display, fontSize: 24, lineHeight: 25 },
  deploy: { width: '44%', minWidth: 144, maxWidth: 224 },
  broadcastType: { color: worldColors.paper, fontFamily: volt.font.display, fontSize: 68, lineHeight: 64, textTransform: 'uppercase', marginBottom: 16 },
  overlayTitle: { color: worldColors.paper, fontFamily: volt.font.display, fontSize: 46, lineHeight: 48 },
});
