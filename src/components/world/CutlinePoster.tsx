import { Image, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { cutline } from '../../theme/cutline';
import { volt } from '../../theme';
import { AppText } from '../ui/AppText';

const fields = {
  graphite: require('../../../assets/images/relay-interface/cutline-dark.png'),
  signal: require('../../../assets/images/relay-interface/cutline-red.png'),
  paper: require('../../../assets/images/relay-interface/cutline-paper.png'),
};

export function CutlinePoster({ tone = 'graphite', word, compact, style }: {
  tone?: keyof typeof fields; word?: string; compact?: boolean; style?: StyleProp<ViewStyle>;
}) {
  return <View pointerEvents="none" aria-hidden importantForAccessibility="no-hide-descendants"
    style={[styles.field, style]}>
    <Image source={fields[tone]} accessible={false} resizeMode="stretch" style={styles.image} />
    {word ? <AppText allowFontScaling={false} numberOfLines={1}
      style={[styles.word, { color: tone === 'paper' ? '#18240E16' : '#F6F5ED20' }, compact && styles.compact]}>{word}</AppText> : null}
  </View>;
}

const styles = StyleSheet.create({
  field: { ...StyleSheet.absoluteFill, overflow: 'hidden', backgroundColor: cutline.panel },
  image: { width: '100%', height: '100%' },
  word: { position: 'absolute', top: '9%', left: '3%', right: 0, fontFamily: volt.font.display, fontSize: 115, lineHeight: 116, letterSpacing: -3 },
  compact: { fontSize: 74, lineHeight: 78, letterSpacing: -1.5 },
});
