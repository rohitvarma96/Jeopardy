import { useState, type ReactNode } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ANIMATION_PREVIEWS } from '../../src/components/battle/animationPreviews';
import { BattleScene } from '../../src/components/battle/BattleScene';
import { actionPresentation } from '../../src/components/battle/combatPresentation';
import { PREVIEW_ACTIONS, type PreviewAction } from '../../src/components/battle/moves';
import { COMBAT_ROSTER } from '../../src/components/fighters/combat/roster';
import { AppText, Button, Screen } from '../../src/components/ui';
import { VoltOption } from '../../src/components/volt';
import { FIGHTERS, getFighter } from '../../src/data/fighters';
import type { Side } from '../../src/game/battle';
import type { FighterId } from '../../src/game/types/fighter';
import { useSceneMotion } from '../../src/hooks/useBattleMotion';
import { routes } from '../../src/navigation/routes';
import { colors, spacing } from '../../src/theme';

/**
 * Button text for each attack. A finisher knocks the other side out in this side's element; a
 * fizzle is a wrong answer (the prop sputters, the body slumps).
 */
const ACTION_TEXT: Record<PreviewAction, string> = {
  idle: 'Idle', punch: 'Punch', kick: 'Kick', signature: 'Signature', finisher: 'Finisher', block: 'Block', fizzle: 'Fizzle',
};
const SIDE_NAME: Record<Side, string> = { player: 'Left', opponent: 'Right' };

/** Which pop-up list is open: one side's Brawlers, or the extra options. */
type Sheet = { kind: 'brawler'; side: Side } | { kind: 'more' } | null;

/**
 * Combat atelier: pick a Brawler and an attack for each side and watch just that animation, with no
 * match. Each side has a Brawler dropdown with its attacks right below it.
 */
export default function AnimationPreview() {
  const [fighters, setFighters] = useState<Record<Side, FighterId>>({ player: 'ember', opponent: 'frost' });
  const [actions, setActions] = useState<Record<Side, PreviewAction>>({ player: 'idle', opponent: 'idle' });
  const [fixture, setFixture] = useState<number | null>(null);
  const [replay, setReplay] = useState(0);
  const [reduced, setReduced] = useState(false);
  const [sheet, setSheet] = useState<Sheet>(null);
  const { enabled: motionEnabled, ready: motionReady } = useSceneMotion(reduced);
  const preview = ANIMATION_PREVIEWS[fixture ?? 0];
  // Battle replays (seat fixtures) keep their own Brawlers.
  const view = preview.seat ? preview.view : {
    ...preview.view,
    player: { ...preview.view.player, fighterId: fighters.player },
    opponent: { ...preview.view.opponent, fighterId: fighters.opponent },
  };
  const presentation = fixture === null ? actionPresentation(fighters, actions, replay) : undefined;
  const play = () => { setFixture(null); setReplay((value) => value + 1); };
  const pickFighter = (side: Side, fighterId: FighterId) => {
    setFighters((value) => ({ ...value, [side]: fighterId }));
    setSheet(null);
    play();
  };
  const pickAction = (side: Side, action: PreviewAction) => { setActions((value) => ({ ...value, [side]: action })); play(); };

  if (!__DEV__) {
    return <Screen title="Combat atelier" description="Animation previews." backHref={routes.arena} previewLabel={null}>
      <AppText>Animation previews are available in development builds only.</AppText>
    </Screen>;
  }
  return <Screen title="Combat atelier" description="Pick a Brawler and an attack for each side. Left attacks first."
    backHref={routes.arena} previewLabel={null}
    footer={<View style={styles.row}>
      <Button label="Replay animation" style={styles.replay} onPress={() => setReplay((value) => value + 1)} />
      <Button label="More options" variant="secondary" onPress={() => setSheet({ kind: 'more' })} />
    </View>}>
    <View style={styles.scene}>
      <BattleScene replayKey={replay} view={view} motionEnabled={motionEnabled} motionReady={motionReady} presentation={presentation} fill />
    </View>
    {fixture !== null ? <AppText variant="caption" tone="accent">
      Playing battle replay: {preview.label}. Tap any attack to go back to your picks.
    </AppText> : null}
    <View style={styles.sides}>
      {(['player', 'opponent'] as const).map((side) => <SidePanel key={side} side={side}
        fighterId={view[side].fighterId} action={fixture === null ? actions[side] : null}
        onOpen={() => setSheet({ kind: 'brawler', side })} onAction={(action) => pickAction(side, action)} />)}
    </View>
    {sheet?.kind === 'brawler' ? <ChoiceSheet title={`Choose the ${SIDE_NAME[sheet.side].toLowerCase()} Brawler`} onClose={() => setSheet(null)}>
      {FIGHTERS.map((fighter) => <VoltOption key={fighter.id} role="radio" label={`${SIDE_NAME[sheet.side]} Brawler ${fighter.name}`}
        selected={fighters[sheet.side] === fighter.id} onPress={() => pickFighter(sheet.side, fighter.id)} style={styles.choice}>
        <View style={[styles.dot, { backgroundColor: COMBAT_ROSTER[fighter.id].accent }]} />
        <AppText variant="label">{fighter.name}</AppText>
      </VoltOption>)}
    </ChoiceSheet> : null}
    {sheet?.kind === 'more' ? <ChoiceSheet title="More options" onClose={() => setSheet(null)}>
      <AppText variant="label">Battle replays</AppText>
      <AppText variant="caption" tone="secondary">Real exchanges recorded from the battle engine.</AppText>
      {ANIMATION_PREVIEWS.map((item, index) => <VoltOption key={item.label} role="radio" label={item.label}
        selected={fixture === index} onPress={() => { setFixture(index); setReplay((value) => value + 1); setSheet(null); }}>
        <AppText variant="label">{item.label}</AppText>
      </VoltOption>)}
      <AppText variant="label" style={styles.gap}>Motion</AppText>
      <Button label={reduced ? 'Use system motion preference' : 'Preview reduced motion'} variant="secondary"
        onPress={() => setReduced((value) => !value)} />
    </ChoiceSheet> : null}
  </Screen>;
}

/** One side: its Brawler dropdown, with that side's attacks right below. */
function SidePanel({ side, fighterId, action, onOpen, onAction }: {
  side: Side; fighterId: FighterId; action: PreviewAction | null; onOpen: () => void; onAction: (action: PreviewAction) => void;
}) {
  const name = getFighter(fighterId).name;
  return <View style={styles.side}>
    <Pressable accessibilityRole="button" accessibilityLabel={`${SIDE_NAME[side]} Brawler: ${name}`}
      accessibilityHint="Opens the list of Brawlers." onPress={onOpen}
      style={({ pressed }) => [styles.dropdown, pressed && styles.pressed]}>
      <View style={[styles.dot, { backgroundColor: COMBAT_ROSTER[fighterId].accent }]} />
      <View style={styles.dropdownText}>
        <AppText variant="caption" tone="secondary" numberOfLines={1}>{SIDE_NAME[side].toUpperCase()} BRAWLER</AppText>
        <AppText variant="label" numberOfLines={1} adjustsFontSizeToFit>{name}</AppText>
      </View>
      <AppText variant="label" tone="accent" accessible={false}>▾</AppText>
    </Pressable>
    <View accessibilityRole="radiogroup" accessibilityLabel={`${SIDE_NAME[side]} attack`} style={styles.actions}>
      {PREVIEW_ACTIONS.map((entry) => <VoltOption key={entry} role="radio" label={`${SIDE_NAME[side]} attack ${ACTION_TEXT[entry]}`}
        selected={action === entry} onPress={() => onAction(entry)} style={styles.action}>
        <AppText variant="label" numberOfLines={1} adjustsFontSizeToFit>{ACTION_TEXT[entry]}</AppText>
      </VoltOption>)}
    </View>
  </View>;
}

/** A pop-up list over the screen. Tapping outside it or Close dismisses it. */
function ChoiceSheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return <Modal transparent animationType="fade" visible onRequestClose={onClose}>
    <SafeAreaView style={styles.overlay}>
      <Pressable accessibilityRole="button" accessibilityLabel="Close list" style={StyleSheet.absoluteFill} onPress={onClose} />
      <View accessibilityViewIsModal style={styles.sheet}>
        <View style={styles.sheetHeader}>
          <AppText variant="label" style={styles.sheetTitle}>{title}</AppText>
          <Button label="Close" variant="secondary" onPress={onClose} />
        </View>
        <ScrollView contentContainerStyle={styles.list}>{children}</ScrollView>
      </View>
    </SafeAreaView>
  </Modal>;
}

const styles = StyleSheet.create({
  scene: { flex: 1, minHeight: 140 },
  sides: { flexDirection: 'row', gap: spacing.small },
  side: { flex: 1, minWidth: 0, gap: 6 },
  dropdown: {
    minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: spacing.small, paddingHorizontal: 10,
    borderWidth: 2, borderColor: colors.primary, backgroundColor: colors.surface,
  },
  dropdownText: { flex: 1, minWidth: 0 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  pressed: { opacity: 0.8 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  action: { flexBasis: '45%', flexGrow: 1, paddingHorizontal: 4, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', gap: spacing.small },
  replay: { flex: 1 },
  overlay: { flex: 1, justifyContent: 'center', padding: spacing.medium, backgroundColor: 'rgba(10, 10, 16, 0.85)' },
  sheet: {
    maxHeight: '85%', width: '100%', maxWidth: 480, alignSelf: 'center', padding: spacing.medium, gap: spacing.small,
    backgroundColor: colors.background, borderWidth: 1, borderColor: colors.border,
  },
  sheetHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.small },
  sheetTitle: { flex: 1 },
  list: { gap: spacing.small },
  choice: { flexDirection: 'row', alignItems: 'center' },
  gap: { marginTop: spacing.small },
});
