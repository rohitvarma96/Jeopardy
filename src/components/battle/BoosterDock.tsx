import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { powerDevices } from '../../assets/relay-units';
import { getBooster, isBattleBoosterId } from '../../data/boosters';
import { useBattleActions } from '../../features/battle/actions';
import type { BattleView } from '../../game/battle';
import type { BoosterId } from '../../game/types/booster';
import { colors, layout, radii } from '../../theme';
import { cutline } from '../../theme/cutline';
import { AppText } from '../ui';
import { PressTravel, RelayStroke } from '../ui/RelayFeedback';
import { UnitArt } from '../ui/RelayUnit';

const shortLabels: Record<Exclude<BoosterId, 'second-chance'>, string> = {
  '50-50': '50:50', 'extra-time': 'Time +5s',
  'double-damage': 'Double hit', 'mind-shield': 'Shield', 'streak-saver': 'Streak',
};

export function BoosterDock({ view, motionEnabled, condensed = false, command, onActivate }: {
  view: BattleView; motionEnabled: boolean; condensed?: boolean; command?: ReactNode; onActivate?: (id: BoosterId) => void;
}) {
  // The local Practice engine or the online match, whichever runs this battle (BattleActionsContext).
  const actions = useBattleActions();
  const activate = onActivate ?? actions.activateBooster;
  return (
    <View testID="booster-dock" style={styles.dock}>
      <View style={[styles.row, command != null && styles.inactive]} aria-hidden={command != null}
        accessibilityElementsHidden={command != null} importantForAccessibility={command != null ? 'no-hide-descendants' : 'auto'}
        pointerEvents={command != null ? 'none' : 'auto'}>
        {view.boosters.map((state) => {
          if (!isBattleBoosterId(state.id)) return null;
          const booster = getBooster(state.id);
          const art = powerDevices[state.id];
          const accent = art.accent;
          const note = state.used ? state.armed ? 'Used / armed' : 'Used' : state.canActivate ? 'Ready' : 'Wait';
          const disabled = state.used || !state.canActivate;
          const label = condensed && booster.id === 'extra-time' ? 'Time'
            : condensed && booster.id === 'double-damage' ? '2x hit' : shortLabels[state.id];
          return (
            <View key={booster.id} style={styles.slot}>
              <Pressable testID={`booster-${booster.id}`} accessibilityRole="button"
                accessibilityLabel={`${booster.name} booster, ${note.toLowerCase()}`}
                accessibilityHint={booster.effect} accessibilityState={{ disabled }}
                disabled={disabled} onPress={() => activate(booster.id)}
                style={({ pressed }) => [styles.ability, { borderColor: state.canActivate ? cutline.edge : cutline.rule },
                  condensed && styles.condensedAbility, state.used && styles.used,
                  pressed && !disabled && [styles.pressed, { borderColor: accent }]]}>
                {({ pressed }) => <>
                  <View pointerEvents="none" aria-hidden
                    style={[styles.pin, { backgroundColor: state.canActivate ? cutline.lime : cutline.rule }]} />
                  <PressTravel pressed={pressed && !disabled} motionEnabled={motionEnabled} pointerEvents="none"
                    accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
                    style={[styles.icon, { borderColor: `${accent}52` },
                      condensed && styles.condensedIcon, state.used && styles.usedIcon]}>
                    <UnitArt testID={`power-icon-${booster.id}`} art={art} size={condensed ? 18 : 20}
                      drawSize={condensed ? 24 : 29} dormant={state.used} faded={!state.used && !state.canActivate} />
                  </PressTravel>
                  <View style={styles.label}>
                    <AppText maxFontSizeMultiplier={1.25} style={[styles.name, state.used && styles.usedText]}>{label}</AppText>
                    <AppText maxFontSizeMultiplier={1.25}
                      style={[styles.note, { color: state.canActivate ? cutline.lime : cutline.muted }, state.used && styles.usedText]}>
                      {condensed && state.armed ? 'ARMED' : note.toUpperCase()}
                    </AppText>
                  </View>
                  {state.armed ? <RelayStroke color={accent} style={styles.armed} motionEnabled={motionEnabled} /> : null}
                </>}
              </Pressable>
            </View>
          );
        })}
      </View>
      {command != null ? <View style={styles.command}>{command}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  dock: { flexShrink: 0, marginTop: 'auto', gap: 6, paddingTop: 6, borderTopWidth: 1, borderTopColor: cutline.rule },
  inactive: { opacity: 0 },
  command: { position: 'absolute', top: 6, bottom: 0, left: 0, right: 0, justifyContent: 'center' },
  row: { flexDirection: 'row', gap: 6 },
  slot: { flex: 1 },
  ability: {
    minHeight: 72, flexDirection: 'row', alignItems: 'center', gap: 6, padding: 8,
    borderRadius: radii.large, borderWidth: 1, backgroundColor: cutline.panel,
  },
  pin: { position: 'absolute', top: 0, left: 3, width: 10, height: 2, transform: [{ skewX: '-24deg' }] },
  icon: { width: 32, height: 36, borderRadius: radii.medium, borderWidth: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: cutline.ink },
  label: { flex: 1, gap: 2 },
  condensedAbility: { minHeight: layout.touchTarget, padding: 6, borderRadius: radii.medium },
  condensedIcon: { width: 26, height: 30, borderRadius: radii.small },
  name: { color: cutline.white, fontSize: 12, lineHeight: 16, fontWeight: '700' },
  note: { fontSize: 10, lineHeight: 14, fontWeight: '700' },
  used: { backgroundColor: colors.track, borderColor: colors.border },
  usedIcon: { backgroundColor: colors.background, borderColor: colors.border },
  usedText: { color: colors.muted },
  armed: { position: 'absolute', bottom: 1, left: 7, right: 7, height: 2 },
  pressed: { backgroundColor: '#2A331C' },
});
