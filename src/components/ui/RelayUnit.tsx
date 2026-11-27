import { Image, StyleSheet, View } from 'react-native';

import type { RelayUnitArtwork } from '../../assets/relay-units';
import { cutline } from '../../theme/cutline';

export function UnitField({ art, dormant = false, pressed = false }: {
  art: RelayUnitArtwork; dormant?: boolean; pressed?: boolean;
}) {
  return <View pointerEvents="none" aria-hidden importantForAccessibility="no-hide-descendants" style={styles.field}>
    <Image accessible={false} source={art.field} resizeMode="stretch" style={[styles.image, dormant && styles.cold]} />
    {pressed ? <View style={[StyleSheet.absoluteFill, { backgroundColor: `${art.accent}25` }]} /> : null}
  </View>;
}

export function UnitArt({ art, size, drawSize = size, aboveLabel = false, dormant = false, faded = false, testID }: {
  art: RelayUnitArtwork; size: number; drawSize?: number; aboveLabel?: boolean;
  dormant?: boolean; faded?: boolean; testID?: string;
}) {
  const offset = (size - drawSize) / 2;
  return <View pointerEvents="none" aria-hidden importantForAccessibility="no-hide-descendants" style={{ width: size, height: size }}>
    <Image testID={testID} accessible={false} resizeMode="contain" source={dormant ? art.dormant : art.mark}
      style={[styles.mark, { width: drawSize, height: drawSize, left: offset, top: aboveLabel ? size - drawSize + 4 : offset },
        faded && styles.faded]} />
  </View>;
}

export function UnitSelection({ color }: { color: string }) {
  return <View pointerEvents="none" aria-hidden style={[styles.selection, { borderColor: color }]} />;
}

const styles = StyleSheet.create({
  field: { ...StyleSheet.absoluteFill, top: 1, left: 1, bottom: 1, right: 1, overflow: 'hidden', backgroundColor: cutline.raised },
  image: { width: '100%', height: '100%', opacity: .19 },
  cold: { opacity: 0 },
  mark: { position: 'absolute' },
  faded: { opacity: .65 },
  selection: { position: 'absolute', top: 2, left: 2, width: 14, height: 12, borderLeftWidth: 3, borderTopWidth: 2 },
});
