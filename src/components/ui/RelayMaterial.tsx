import { Image, StyleSheet, View } from 'react-native';

const finishes = {
  alloy: require('../../../assets/images/relay-interface/finish-alloy.png'),
  graphite: require('../../../assets/images/relay-interface/finish-graphite.png'),
  signal: require('../../../assets/images/relay-interface/finish-signal.png'),
  charge: require('../../../assets/images/relay-interface/finish-charge.png'),
  chalk: require('../../../assets/images/relay-interface/finish-chalk.png'),
} as const;

export const relayGradeSource = require('../../../assets/images/relay-interface/world-grade.png');

/** Paint inside the existing component; border, shape and input stay with its owner. */
export function RelayMaterial({ finish = 'alloy', inset = 0, radius = 0, tint, edge }: {
  finish?: keyof typeof finishes; inset?: number; radius?: number; tint?: string; edge?: string;
}) {
  return <View pointerEvents="none" accessible={false} aria-hidden importantForAccessibility="no-hide-descendants"
    style={[styles.mask, {
      left: inset, top: inset, right: inset, bottom: inset, borderRadius: Math.max(0, radius - inset),
    }]}>
    <Image source={finishes[finish]} resizeMode="stretch" accessible={false} style={styles.image} />
    {tint ? <View style={[StyleSheet.absoluteFill, { backgroundColor: tint }]} /> : null}
    {edge ? <View style={[styles.edge, { backgroundColor: edge }]} /> : null}
  </View>;
}

const styles = StyleSheet.create({
  mask: { ...StyleSheet.absoluteFill, overflow: 'hidden' },
  image: { width: '100%', height: '100%' },
  edge: { position: 'absolute', top: 0, right: 3, width: 20, height: 2, transform: [{ skewX: '-24deg' }] },
});
