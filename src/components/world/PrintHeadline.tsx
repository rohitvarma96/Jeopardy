import { StyleSheet, View } from 'react-native';

import { volt } from '../../theme';
import { cutline } from '../../theme/cutline';
import { AppText } from '../ui';

export function PrintHeadline({ label, compact = false, accent = cutline.lime }: { label: string; compact?: boolean; accent?: string }) {
  return <View style={styles.group}>
    <View pointerEvents="none" aria-hidden style={[styles.mark, { backgroundColor: accent }]} />
    <AppText accessibilityRole="header" maxFontSizeMultiplier={1.2} style={[styles.text, compact && styles.compact]}>{label}</AppText>
  </View>;
}
const styles = StyleSheet.create({
  group: { alignItems: 'flex-start', gap: 5 },
  mark: { width: 30, height: 3, marginLeft: 1, transform: [{ skewX: '-25deg' }] },
  text: { color: cutline.white, fontFamily: volt.font.display, fontSize: 62, lineHeight: 60, textTransform: 'uppercase', letterSpacing: -.7 },
  compact: { fontSize: 40, lineHeight: 42, letterSpacing: -.4 },
});
