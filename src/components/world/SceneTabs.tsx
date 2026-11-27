import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { volt } from '../../theme';
import { cutline } from '../../theme/cutline';
import { AppText } from '../ui/AppText';
import { PressTravel, RelayStroke } from '../ui/RelayFeedback';
import { WorldIcon, type WorldIconName } from './WorldIcon';

type Section<T extends string> = { id: T; label: string; icon?: WorldIconName; count?: number; accessibilityLabel?: string };

export function SceneTabs<T extends string>({ label, items, selected, onSelect }: {
  label: string; items: readonly Section<T>[]; selected: T; onSelect: (id: T) => void;
}) {
  return <View accessibilityRole="tablist" accessibilityLabel={label} style={styles.rail}>
    {items.map(item => <Tab key={item.id} item={item} active={selected === item.id} onPress={() => onSelect(item.id)} />)}
  </View>;
}

function Tab({ item, active, onPress }: { item: Section<string>; active: boolean; onPress: () => void }) {
  const [focused, setFocused] = useState(false);
  return <Pressable accessibilityRole="tab" accessibilityLabel={item.accessibilityLabel ?? item.label}
    aria-selected={active} accessibilityState={{ selected: active }} onPress={onPress}
    onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
    style={({ pressed }) => [styles.tab, active && styles.active, pressed && styles.pressed, focused && styles.focus]}>
    {({ pressed }) => <>
      {item.icon ? <PressTravel pointerEvents="none" pressed={pressed}>
        <WorldIcon name={item.icon} size={15} color={active ? cutline.white : cutline.muted} />
      </PressTravel> : null}
      <AppText numberOfLines={1} maxFontSizeMultiplier={1.2} style={[styles.label, active && styles.activeLabel]}>{item.label}</AppText>
      {item.count !== undefined ? <AppText allowFontScaling={false} style={styles.count}>{item.count}</AppText> : null}
      {active ? <RelayStroke style={styles.underline} color={cutline.lime} /> : null}
    </>}
  </Pressable>;
}

const styles = StyleSheet.create({
  rail: { flexDirection: 'row', borderBottomWidth: 1, borderColor: cutline.rule, gap: 3 },
  tab: { flex: 1, minWidth: 0, minHeight: 48, borderWidth: 1, borderColor: 'transparent', paddingHorizontal: 3,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5 },
  active: { backgroundColor: cutline.panel },
  pressed: { backgroundColor: cutline.raised },
  focus: { borderColor: cutline.white },
  label: { color: cutline.muted, fontFamily: volt.font.display, fontSize: 17, lineHeight: 20 },
  activeLabel: { color: cutline.white },
  count: { color: cutline.muted, fontFamily: volt.font.technical, fontSize: 10, lineHeight: 16 },
  underline: { position: 'absolute', left: 3, right: 3, bottom: 0, height: 2 },
});
