import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { volt } from '../../theme';
import { AppText } from '../ui';
import { worldColors } from '../world/SceneControls';
import { WorldIcon, type WorldIconName } from '../world/WorldIcon';

/** A small caps label above a group of settings ("PLAYER NAME", "KEEP YOUR PROGRESS"). */
export function SettingsHeading({ children, nativeID }: { children: string; nativeID?: string }) {
  return <AppText nativeID={nativeID} allowFontScaling={false} style={styles.heading}>{children.toUpperCase()}</AppText>;
}

/** A full-width settings action in the Career row style: dark plate, coloured edge, icon and label. */
export function SettingsButton({ label, icon, onPress, disabled = false, loading = false, tone = 'default', testID }: {
  label: string; icon: WorldIconName; onPress: () => void; disabled?: boolean; loading?: boolean;
  tone?: 'default' | 'danger'; testID?: string;
}) {
  const unavailable = disabled || loading;
  const danger = tone === 'danger';
  return <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label}
    accessibilityState={{ disabled: unavailable, busy: loading }} disabled={unavailable} onPress={onPress}
    style={({ pressed }) => [styles.button, danger && styles.danger, unavailable && styles.dim, pressed && !unavailable && styles.pressed]}>
    {loading ? <ActivityIndicator color={worldColors.paper} style={styles.spinner} />
      : <WorldIcon name={icon} size={20} color={danger ? volt.color.red : worldColors.acid} />}
    <AppText maxFontSizeMultiplier={1.2} numberOfLines={1} style={[styles.buttonText, danger && styles.dangerText]}>{label.toUpperCase()}</AppText>
  </Pressable>;
}

/** An on/off preference: the whole row is the switch. */
export function ToggleRow({ label, description, value, disabled = false, onPress }: {
  label: string; description: string; value: boolean; disabled?: boolean; onPress: () => void;
}) {
  return <Pressable accessibilityRole="switch" accessibilityLabel={label} accessibilityHint={description}
    accessibilityState={{ checked: value, disabled }} disabled={disabled} onPress={onPress}
    style={({ pressed }) => [styles.toggle, value && styles.toggleOn, disabled && styles.dim, pressed && !disabled && styles.pressed]}>
    <View style={styles.toggleText}>
      <AppText maxFontSizeMultiplier={1.2} style={styles.toggleLabel}>{label.toUpperCase()}</AppText>
      <AppText maxFontSizeMultiplier={1.3} style={styles.description}>{description}</AppText>
    </View>
    <View style={[styles.track, value && styles.trackOn]}>
      <View style={[styles.knob, value && styles.knobOn]} />
    </View>
  </Pressable>;
}

/** A short status line under an action: success in acid, problems as an alert. */
export function SettingsNotice({ children, problem = false }: { children: ReactNode; problem?: boolean }) {
  return <View accessibilityRole={problem ? 'alert' : undefined} accessibilityLiveRegion="polite">
    <AppText maxFontSizeMultiplier={1.3} style={[styles.notice, problem && styles.problem]}>{children}</AppText>
  </View>;
}

const styles = StyleSheet.create({
  heading: { color: worldColors.muted, fontFamily: volt.font.technical, fontSize: 10, lineHeight: 14, letterSpacing: 1 },
  button: {
    minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14,
    backgroundColor: '#10131ADD', borderLeftWidth: 3, borderLeftColor: worldColors.pink,
  },
  danger: { borderLeftColor: volt.color.red, backgroundColor: '#FF354F14' },
  buttonText: { flexShrink: 1, color: worldColors.paper, fontFamily: volt.font.display, fontSize: 20, lineHeight: 24 },
  dangerText: { color: volt.color.red },
  spinner: { width: 20 },
  dim: { opacity: 0.45 },
  pressed: { transform: [{ translateY: 2 }], opacity: 0.85 },
  toggle: {
    minHeight: 72, flexDirection: 'row', alignItems: 'center', gap: 14, padding: 14,
    backgroundColor: '#10131ADD', borderLeftWidth: 3, borderLeftColor: '#677183',
  },
  toggleOn: { borderLeftColor: worldColors.acid },
  toggleText: { flex: 1, minWidth: 0, gap: 3 },
  toggleLabel: { color: worldColors.paper, fontFamily: volt.font.display, fontSize: 20, lineHeight: 24 },
  description: { color: worldColors.muted, fontSize: 12, lineHeight: 17 },
  track: { width: 50, height: 28, padding: 3, justifyContent: 'center', backgroundColor: worldColors.ink, borderWidth: 1, borderColor: '#677183' },
  trackOn: { backgroundColor: worldColors.acid, borderColor: worldColors.acid },
  knob: { width: 20, height: 20, backgroundColor: worldColors.muted },
  knobOn: { alignSelf: 'flex-end', backgroundColor: worldColors.ink },
  notice: { color: worldColors.acid, fontSize: 13, lineHeight: 19 },
  problem: { color: worldColors.paper },
});
