import { useRef, useState } from 'react';
import { Image, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';

import { powerDevices } from '../../src/assets/relay-units';
import { BOOSTERS, getBooster, isBattleBoosterId } from '../../src/data/boosters';
import { replacePower } from '../../src/features/loadout/preparation';
import type { BoosterId } from '../../src/game/types/booster';
import { usePlayerStore } from '../../src/store/player-store';
import { volt } from '../../src/theme';
import { cutline } from '../../src/theme/cutline';
import { AppText } from '../../src/components/ui';
import { PressTravel, RelayClamps, RelayGlint } from '../../src/components/ui/RelayFeedback';
import { UnitArt, UnitField, UnitSelection } from '../../src/components/ui/RelayUnit';
import { CutlinePoster } from '../../src/components/world/CutlinePoster';
import { SceneAction, SceneText, SigilButton, worldColors } from '../../src/components/world/SceneControls';
import { WorldIcon } from '../../src/components/world/WorldIcon';
import { WorldOverlay } from '../../src/components/world/WorldOverlay';
import { WorldScene } from '../../src/components/world/WorldScene';

export default function Armory() {
  const player = usePlayerStore();
  const [slot, setSlot] = useState(0);
  const [inspected, setInspected] = useState<BoosterId | null>(null);
  const [saving, setSaving] = useState(false);
  const [fitError, setFitError] = useState<string | null>(null);
  const write = useRef(false);
  const [seated, setSeated] = useState<{ index: number; id: BoosterId } | null>(null);
  const [guide, setGuide] = useState(false);
  const { height, fontScale } = useWindowDimensions();
  const compact = height < 720 || fontScale >= 1.5;
  const selected = inspected ?? player.boosterIds[slot];
  const power = getBooster(selected);
  const owned = player.collectionIds.includes(`booster:${selected}`);
  const compatible = isBattleBoosterId(selected);
  const duplicate = player.boosterIds.some((id, index) => id === selected && index !== slot);
  const already = player.boosterIds[slot] === selected;
  const canFit = owned && compatible && !duplicate && !already;
  const saveError = !saving && fitError !== null && player.error === fitError;
  const reason = !compatible ? 'This legacy power cannot be used in duels.' : !owned ? 'Find this power in an earned chest.'
    : duplicate ? 'Already equipped in another slot.' : already ? `Equipped in slot ${slot + 1}.` : `Ready to fit in slot ${slot + 1}.`;
  return <WorldScene title="Armory" tab inlineSaveError={saving || saveError} footer={<View style={styles.actions}>
    <SigilButton icon="info" label="Inspect power guide" onPress={() => setGuide(true)} />
    <SceneAction label={already ? 'Equipped' : `Fit to slot ${slot + 1}`}
      accessibilityLabel={already ? 'Equipped' : `Fit socket ${slot + 1}`} icon="equip" loading={saving}
      disabled={player.status !== 'ready' || !canFit}
      style={styles.fit} onPress={async () => {
        if (write.current) return;
        const next = replacePower(player.boosterIds, slot, selected);
        write.current = true;
        setSeated(null);
        setSaving(true);
        try {
          if (await player.saveLoadout(next)) {
            setFitError(null);
            setSeated({ index: slot, id: selected });
          } else setFitError(usePlayerStore.getState().error);
        } finally { write.current = false; setSaving(false); }
      }} />
  </View>}>
    {player.status === 'ready' ? <>
      <View style={styles.intro}>
        <AppText maxFontSizeMultiplier={1.2} style={[styles.title, compact && styles.compactTitle]}>Loadout</AppText>
        <SceneText muted>Choose a slot, then a power.</SceneText>
      </View>
      <View style={styles.workbench}>
        <CutlinePoster />
        <View style={styles.inspection}>
          <AppText maxFontSizeMultiplier={1.2} style={styles.powerName}>{power.name.toUpperCase()}</AppText>
          {compatible ? <SceneText style={styles.effect}>{power.effect}</SceneText> : null}
          {saveError ? <AppText accessibilityRole="alert" style={[styles.reason, styles.saveError]}>
            Changes not saved. Your kit is unchanged.
          </AppText> : <SceneText style={styles.reason}>{reason}</SceneText>}
        </View>
        {!compact ? <View pointerEvents="none" aria-hidden style={styles.blueprint}>
          <Image accessible={false} source={powerDevices[selected].schematic}
            resizeMode="contain" style={[styles.device, (!owned || !compatible) && styles.dormantDevice]} />
        </View> : null}
        <View style={styles.console}>
        {player.boosterIds.map((id, index) => {
          const active = slot === index;
          const fitted = seated?.index === index && seated.id === id;
          const phase = active && saving ? 'writing' : fitted ? 'seated' : active && canFit ? 'preview' : null;
          const compatibleSocket = isBattleBoosterId(id);
          const status = phase === 'writing' ? 'SAVING' : phase === 'seated' ? 'FITTED'
            : phase === 'preview' ? 'PREVIEW' : compatibleSocket ? 'READY' : 'REPAIR';
          return <Pressable key={index} accessibilityRole="radio"
            accessibilityLabel={`Power socket ${index + 1}: ${getBooster(id).name}`}
            accessibilityHint={phase === 'preview' ? `${power.name} preview, not fitted.` : status}
            aria-checked={active} accessibilityState={{ checked: active, disabled: saving }} disabled={saving}
            onPress={() => { setSlot(index); setInspected(null); setSeated(null); }}
            style={({ pressed }) => [styles.socket, active && styles.activeSocket, !compatibleSocket && styles.repair,
              pressed && !saving && styles.contact]}>
            {({ pressed }) => <>
              {!active ? <UnitField art={powerDevices[id]} dormant={!compatibleSocket} pressed={pressed && !saving} /> : null}
              {active ? <UnitSelection color={cutline.ink} /> : null}
              {fitted ? <RelayGlint color={worldColors.confirmed} /> : null}
              {phase ? <RelayClamps phase={phase} testID={fitted ? 'power-seated' : 'power-socket-preview'} color={worldColors.ink} /> : null}
              {phase === 'preview' || phase === 'writing' ? <View pointerEvents="none" aria-hidden style={styles.candidate}>
                <UnitArt art={powerDevices[selected]} size={18} />
              </View> : null}
              <PressTravel pressed={pressed && !saving} pointerEvents="none">
                <UnitArt art={powerDevices[id]} size={compact ? 30 : 44} drawSize={compact ? 44 : 58} dormant={!compatibleSocket} />
              </PressTravel>
              <AppText allowFontScaling={false} style={[styles.socketNumber, active && { color: worldColors.ink }]}>0{index + 1} · {status}</AppText>
            </>}
          </Pressable>;
        })}
        </View>
      </View>
      <View accessibilityRole="radiogroup" accessibilityLabel="Power collection" style={styles.collection}>
        {BOOSTERS.map((booster) => {
          const collected = player.collectionIds.includes(`booster:${booster.id}`);
          const legacy = !isBattleBoosterId(booster.id);
          const installed = player.boosterIds.indexOf(booster.id);
          const focused = selected === booster.id;
          const art = powerDevices[booster.id];
          const inventory = legacy ? 'Legacy, unavailable in duels.' : !collected ? 'Locked.'
            : installed !== -1 ? `Fitted to socket ${installed + 1}.` : 'Owned.';
          return <Pressable key={booster.id} accessibilityRole="radio" accessibilityLabel={booster.name}
            accessibilityHint={`${booster.effect} ${inventory}`}
            aria-checked={focused} accessibilityState={{ checked: focused, disabled: saving }} disabled={saving}
            onPress={() => { setInspected(booster.id); setSeated(null); }}
            style={({ pressed }) => [styles.power, focused && styles.selectedPower, pressed && !saving && styles.contact]}>
            {({ pressed }) => <>
              <UnitField art={art} dormant={!collected || legacy} pressed={pressed && !saving} />
              <PressTravel pressed={pressed && !saving} pointerEvents="none">
                <UnitArt art={art} size={compact ? 22 : 27} drawSize={compact ? 32 : 40} aboveLabel dormant={!collected || legacy} />
              </PressTravel>
              <AppText allowFontScaling={false} style={styles.powerLabel}>{booster.name}</AppText>
              {focused ? <UnitSelection color={worldColors.acid} /> : null}
              {legacy || !collected || installed !== -1 ? <View pointerEvents="none" aria-hidden style={styles.inventory}>
                {!collected && !legacy ? <WorldIcon name="lock" size={11} /> : <AppText allowFontScaling={false}
                  style={[styles.inventoryLabel, !legacy && styles.fittedLabel]}>{legacy ? 'LEGACY' : `0${installed + 1}`}</AppText>}
              </View> : null}
            </>}
          </Pressable>;
        })}
      </View>
    </> : null}
    {guide ? <WorldOverlay title={power.name} onClose={() => setGuide(false)}>
      <UnitArt art={powerDevices[selected]} size={70} dormant={!owned || !compatible} />
      <SceneText>{power.effect}</SceneText>
      <SceneText muted>Each power can be used once per duel. Use at most one before answering a question.</SceneText>
      <SceneText>{reason}</SceneText>
    </WorldOverlay> : null}
  </WorldScene>;
}
const styles = StyleSheet.create({
  intro: { gap: 3, paddingBottom: 5 },
  title: { color: worldColors.paper, fontFamily: volt.font.display, fontSize: 53, lineHeight: 51, textTransform: 'uppercase' },
  compactTitle: { fontSize: 30, lineHeight: 33 },
  workbench: { flex: 1, minHeight: 155, justifyContent: 'space-between', padding: 6, gap: 4, marginBottom: 5, overflow: 'hidden' },
  blueprint: { flex: 1, minHeight: 0, alignItems: 'center', justifyContent: 'center' },
  device: { width: '66%', height: '92%', maxWidth: 230, maxHeight: 225 },
  dormantDevice: { opacity: .58 },
  console: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  socket: { flex: 1, minHeight: 78, borderWidth: 1, borderColor: cutline.edge, backgroundColor: cutline.raised, alignItems: 'center', justifyContent: 'center', gap: 7 },
  activeSocket: { backgroundColor: cutline.lime, borderColor: cutline.white },
  repair: { borderColor: worldColors.pink },
  socketNumber: { color: worldColors.paper, fontFamily: volt.font.display, fontSize: 11, lineHeight: 14 },
  inspection: { gap: 2, paddingHorizontal: 3, backgroundColor: cutline.panel },
  powerName: { color: worldColors.paper, fontFamily: volt.font.display, fontSize: 27, lineHeight: 28 },
  effect: { color: cutline.white, fontSize: 12, lineHeight: 16 },
  reason: { color: worldColors.muted, fontSize: 12, lineHeight: 17 },
  saveError: { color: '#FFB7CF' },
  collection: { flexDirection: 'row', flexWrap: 'wrap', gap: '2%', rowGap: 6 },
  power: { width: '32%', minHeight: 61, padding: 5, gap: 3, alignItems: 'center', justifyContent: 'center', backgroundColor: cutline.panel, borderWidth: 1, borderColor: cutline.rule },
  selectedPower: { borderColor: cutline.lime },
  contact: { opacity: .85 },
  powerLabel: { color: worldColors.paper, fontFamily: volt.font.display, fontSize: 13, lineHeight: 14, textAlign: 'center' },
  inventory: { position: 'absolute', top: 3, right: 3, minWidth: 15, minHeight: 13,
    paddingHorizontal: 2, alignItems: 'center', justifyContent: 'center', backgroundColor: cutline.ink, borderBottomColor: cutline.edge, borderBottomWidth: 1 },
  inventoryLabel: { color: worldColors.paper, fontFamily: volt.font.display, fontSize: 8, lineHeight: 10, letterSpacing: .3 },
  fittedLabel: { color: worldColors.confirmed },
  candidate: { position: 'absolute', top: 5, right: 5, width: 20, height: 19, alignItems: 'center', justifyContent: 'center',
    backgroundColor: cutline.raised, borderBottomWidth: 1, borderBottomColor: worldColors.ink },
  actions: { flexDirection: 'row', gap: 8 },
  fit: { flex: 1 },
});
