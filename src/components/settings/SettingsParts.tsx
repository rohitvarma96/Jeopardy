import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { volt } from '../../theme';
import { AppText } from '../ui';
import { cutline } from '../../theme/cutline';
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
    {loading ? <ActivityIndicator color={cutline.white} style={styles.spinner} />
      : <WorldIcon name={icon} size={18} color={danger ? cutline.red : cutline.lime} />}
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
      <AppText maxFontSizeMultiplier={1.2} style={styles.toggleLabel}>{label}</AppText>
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

// Aayush's "cutline" look (src/theme/cutline.ts), matching Settings' Preference rows and toggles.
const styles = StyleSheet.create({
  heading: { color: cutline.muted, fontFamily: volt.font.technical, fontSize: 10, lineHeight: 14, letterSpacing: 1 },
  button: {
    minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 12,
    backgroundColor: cutline.panel, borderWidth: 1, borderColor: cutline.rule,
  },
  danger: { borderColor: cutline.red, backgroundColor: '#2B181A' },
  buttonText: { flexShrink: 1, color: cutline.white, fontFamily: volt.font.display, fontSize: 18, lineHeight: 22 },
  dangerText: { color: cutline.warning },
  spinner: { width: 20 },
  dim: { opacity: 0.45 },
  pressed: { backgroundColor: cutline.raised },
  toggle: {
    minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 8, padding: 7,
    borderWidth: 1, borderColor: cutline.rule, backgroundColor: cutline.panel,
  },
  toggleOn: {},
  toggleText: { flex: 1, minWidth: 0, gap: 3 },
  toggleLabel: { color: cutline.white, fontSize: 14, lineHeight: 19, fontWeight: '700' },
  description: { color: cutline.muted, fontSize: 12, lineHeight: 17 },
  track: { width: 40, height: 23, borderWidth: 1, borderColor: cutline.edge, padding: 3, justifyContent: 'center' },
  trackOn: { borderColor: cutline.lime, backgroundColor: cutline.lime },
  knob: { width: 14, height: 14, backgroundColor: cutline.muted },
  knobOn: { alignSelf: 'flex-end', backgroundColor: cutline.ink },
  notice: { color: cutline.lime, fontSize: 13, lineHeight: 19 },
  problem: { color: cutline.warning },
});
