import Ionicons from '@expo/vector-icons/Ionicons';
import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { colors, layout, radii, spacing } from '../../theme';
import { cutline } from '../../theme/cutline';
import { AppText } from './AppText';

type SelectableCardProps = {
  label: string;
  selected: boolean;
  onPress: () => void;
  disabled?: boolean;
  role?: 'radio' | 'checkbox';
  hint?: string;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
};

/** Selection is conveyed by text and icon as well as color (ARC-07). */
export function SelectableCard({
  label,
  selected,
  onPress,
  disabled = false,
  role = 'radio',
  hint,
  children,
  style,
}: SelectableCardProps) {
  const [focused, setFocused] = useState(false);
  return (
    <Pressable
      accessibilityRole={role}
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityState={{ checked: selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      style={({ pressed }) => [
        styles.card,
        selected && styles.selected,
        disabled && styles.disabled,
        pressed && !disabled && styles.pressed,
        focused && !disabled && styles.focused,
        style,
      ]}
    >
      {children}
      {selected ? (
        <View style={styles.marker} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
          <Ionicons name="checkmark-circle" size={layout.iconSmall} color={colors.gold} />
          <AppText variant="caption" tone="accent">Selected</AppText>
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    minHeight: layout.touchTarget,
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 2,
    borderRadius: radii.large,
    padding: spacing.medium,
    gap: spacing.small,
  },
  selected: { borderColor: colors.gold, backgroundColor: '#222A17' },
  focused: { borderColor: cutline.white },
  disabled: { opacity: 0.5 },
  pressed: { backgroundColor: cutline.raised },
  marker: { flexDirection: 'row', alignItems: 'center', gap: spacing.xsmall },
});
