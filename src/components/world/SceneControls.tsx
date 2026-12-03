import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { volt } from '../../theme';
import { cutline } from '../../theme/cutline';
import { AppText } from '../ui/AppText';
import { PressTravel, RelayStroke } from '../ui/RelayFeedback';
import { WorldIcon, type WorldIconName } from './WorldIcon';

export const worldColors = {
  ink: cutline.ink, panel: cutline.panel, paper: cutline.white,
  acid: cutline.lime, pink: cutline.red, muted: cutline.muted, confirmed: cutline.confirm,
} as const;

export function SceneText({ children, muted = false, style }: {
  children: ReactNode; muted?: boolean; style?: StyleProp<import('react-native').TextStyle>;
}) {
  return <AppText style={[{ color: muted ? worldColors.muted : worldColors.paper, fontSize: 13, lineHeight: 19 }, style]}>{children}</AppText>;
}

export function SigilButton({ icon, label, onPress, disabled = false, selected = false, badge, size = 48 }: {
  icon: WorldIconName; label: string; onPress: () => void; disabled?: boolean;
  selected?: boolean; badge?: number; size?: number;
}) {
  const [focused, setFocused] = useState(false);
  return <Pressable accessibilityRole="button" accessibilityLabel={label}
    accessibilityState={{ disabled, selected }} disabled={disabled}
    onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} onPress={onPress}
    style={({ pressed }) => [styles.sigil, { minWidth: size, minHeight: size },
      selected && styles.selected, pressed && !disabled && styles.sigilPressed, focused && styles.focused, disabled && styles.disabled]}>
    {({ pressed }) => <>
      <PressTravel pointerEvents="none" pressed={pressed && !disabled} kind={icon === 'settings' ? 'gear' : icon === 'back' || icon === 'next' ? icon : 'glyph'}>
        <WorldIcon name={icon} size={22} color={selected ? cutline.ink : pressed && !disabled ? cutline.lime : cutline.white} />
      </PressTravel>
      {badge && badge > 0 ? <View style={styles.badge}><AppText allowFontScaling={false} style={styles.badgeText}>{badge}</AppText></View> : null}
    </>}
  </Pressable>;
}

function ActionPlate({ color, inset = 0 }: { color: string; inset?: number }) {
  const cut = 12 - inset;
  return <View pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants"
    style={[StyleSheet.absoluteFill, { top: inset, right: inset, bottom: inset, left: inset }]}>
    <View testID={inset === 0 ? 'scene-action-fill' : undefined}
      style={[styles.plateCenter, { left: cut, right: cut, backgroundColor: color }]} />
    <View style={[styles.plateLeft, { top: cut, width: cut, backgroundColor: color }]} />
    <View style={[styles.plateRight, { bottom: cut, width: cut, backgroundColor: color }]} />
    <View testID={inset === 0 ? 'scene-action-top-cut' : undefined}
      style={[styles.plateTopCut, { borderLeftWidth: cut, borderBottomWidth: cut, borderBottomColor: color }]} />
    <View style={[styles.plateBottomCut, { borderRightWidth: cut, borderTopWidth: cut, borderTopColor: color }]} />
  </View>;
}

/** The stage's attack trigger: a red plate that says ATTACK and names the move. */
export function AttackButton({ icon, attack, onPress, disabled = false }: {
  icon: WorldIconName; attack: string; onPress: () => void; disabled?: boolean;
}) {
  const [focused, setFocused] = useState(false);
  const fill = disabled ? worldColors.panel : volt.color.red, ink = disabled ? worldColors.muted : worldColors.paper;
  return <Pressable accessibilityRole="button" accessibilityLabel={`Attack: ${attack}`} accessibilityState={{ disabled }}
    disabled={disabled} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} onPress={onPress}
    style={({ pressed }) => [styles.attack, pressed && !disabled && styles.pressed]}>
    <ActionPlate color={focused && !disabled ? worldColors.paper : fill} />
    {focused && !disabled ? <ActionPlate color={fill} inset={2} /> : null}
    <WorldIcon name={icon} size={24} color={ink} />
    <View>
      <AppText maxFontSizeMultiplier={1.2} style={[styles.attackText, { color: ink }]}>ATTACK</AppText>
      <AppText maxFontSizeMultiplier={1.2} numberOfLines={1} style={[styles.attackName, { color: ink }]}>{attack.toUpperCase()}</AppText>
    </View>
  </Pressable>;
}

export type SceneActionVariant = 'primary' | 'signal' | 'outline';

export function SceneAction({ label, accessibilityLabel = label, icon = 'deploy', onPress, disabled = false, loading = false, variant = 'primary', style }: {
  label: string; accessibilityLabel?: string; icon?: WorldIconName; onPress: () => void | Promise<void>; disabled?: boolean;
  loading?: boolean; variant?: SceneActionVariant; style?: StyleProp<ViewStyle>;
}) {
  const unavailable = disabled || loading;
  const [focus, setFocus] = useState({ active: false, unavailable });
  // Web can suppress blur when a focused action becomes disabled between phases.
  if (focus.unavailable !== unavailable) setFocus({ active: false, unavailable });
  const focused = focus.active && !unavailable;
  const fill = unavailable ? worldColors.panel : variant === 'outline' ? worldColors.ink
    : variant === 'signal' ? cutline.red : cutline.lime;
  const foreground = unavailable ? worldColors.muted : variant === 'outline' ? worldColors.paper : cutline.ink;
  return <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel}
    aria-busy={loading} accessibilityState={{ disabled: unavailable, busy: loading }} disabled={unavailable}
    onFocus={() => setFocus({ active: true, unavailable })} onBlur={() => setFocus({ active: false, unavailable })} onPress={onPress}
    style={[styles.action, variant === 'signal' && styles.command, style]}>
    {({ pressed }) => {
      const contact = pressed && !unavailable;
      const activeFill = contact ? cutline.raised : fill;
      const rim = focused ? cutline.white : variant === 'outline' ? cutline.edge : activeFill;
      const lettering = contact ? cutline.lime : foreground;
      return <>
        <ActionPlate color={rim} />
        {focused || variant === 'outline' ? <ActionPlate color={activeFill} inset={focused ? 2 : 1} /> : null}
        <PressTravel testID="scene-action-face" pointerEvents="none" pressed={contact} kind="plate" style={styles.actionFace}>
          <View pointerEvents="none" testID="scene-action-keyline" style={[styles.actionKeyline, {
            backgroundColor: focused ? cutline.white : contact ? cutline.lime : unavailable || variant === 'outline' ? cutline.edge : '#171A1059',
          }]} />
        </PressTravel>
        {loading ? <RelayStroke color={worldColors.acid} style={styles.busyRail} /> : null}
        <PressTravel pointerEvents="none" pressed={contact}><WorldIcon name={icon} size={25} color={lettering} /></PressTravel>
        <AppText maxFontSizeMultiplier={1.2} style={[styles.actionText, { color: lettering }]}>
          {loading ? 'SAVING...' : label.toUpperCase()}
        </AppText>
      </>;
    }}
  </Pressable>;
}

const styles = StyleSheet.create({
  sigil: { position: 'relative', alignItems: 'center', justifyContent: 'center', backgroundColor: cutline.glass, borderWidth: 1, borderColor: cutline.glassRule },
  selected: { backgroundColor: worldColors.acid, borderColor: worldColors.acid },
  focused: { borderColor: worldColors.paper },
  disabled: { opacity: 0.45 },
  sigilPressed: { backgroundColor: cutline.raised, borderColor: worldColors.acid },
  /** The Brawler performances' attack plate (AttackButton) dips when pressed. */
  pressed: { transform: [{ translateY: 2 }], opacity: 0.85 },
  action: {
    minHeight: 64, minWidth: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10,
    paddingVertical: 10, paddingHorizontal: 18,
  },
  command: { minHeight: 72 },
  attack: { minHeight: 52, minWidth: 48, flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 7, paddingLeft: 12, paddingRight: 16 },
  attackText: { fontFamily: volt.font.display, fontSize: 24, lineHeight: 26 },
  attackName: { fontFamily: volt.font.technical, fontSize: 9, lineHeight: 12, maxWidth: 120 },
  actionText: { fontFamily: volt.font.display, fontSize: 30, lineHeight: 34, flexShrink: 1, textAlign: 'center' },
  actionFace: { ...StyleSheet.absoluteFill },
  actionKeyline: { position: 'absolute', right: 13, top: 7, height: 2, width: 21, transform: [{ skewX: '-25deg' }] },
  busyRail: { position: 'absolute', bottom: 6, height: 2, width: '36%', alignSelf: 'center' },
  plateCenter: { position: 'absolute', top: 0, bottom: 0 },
  plateLeft: { position: 'absolute', left: 0, bottom: 0 },
  plateRight: { position: 'absolute', right: 0, top: 0 },
  plateTopCut: { position: 'absolute', left: 0, top: 0, width: 0, height: 0, borderLeftColor: 'transparent' },
  plateBottomCut: { position: 'absolute', right: 0, bottom: 0, width: 0, height: 0, borderRightColor: 'transparent' },
  badge: { position: 'absolute', right: -2, top: -4, backgroundColor: worldColors.pink, minWidth: 18, paddingHorizontal: 3, alignItems: 'center' },
  badgeText: { color: worldColors.ink, fontSize: 10, lineHeight: 18, fontWeight: '700' },
});
