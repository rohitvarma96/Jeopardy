import { useRouter } from 'expo-router';
import { useEffect, type ReactNode } from 'react';
import { StyleSheet, View, useWindowDimensions, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useBattleMotion } from '../../hooks/useBattleMotion';
import { usePlayerStore } from '../../store/player-store';
import { useBattleStore } from '../../features/battle/store';
import { routes } from '../../navigation/routes';
import { volt } from '../../theme';
import { cutline } from '../../theme/cutline';
import { BrandLogo } from '../brand/BrandLogo';
import { AppText } from '../ui';
import { PlayerDataNotice } from '../player/PlayerDataNotice';
import { GlassPanel } from './Glass';
import { SceneText, SigilButton, worldColors } from './SceneControls';
import { WorldIcon } from './WorldIcon';

export function SceneEntrance({ children, style, eventKey = 'scene' }: {
  children: ReactNode; style?: StyleProp<ViewStyle>; eventKey?: string;
}) {
  const motion = useBattleMotion();
  const progress = useSharedValue(1);
  useEffect(() => {
    cancelAnimation(progress);
    progress.value = motion ? 0 : 1;
    if (motion) progress.value = withTiming(1, { duration: 195, easing: Easing.out(Easing.cubic) });
    return () => cancelAnimation(progress);
  }, [motion, eventKey, progress]);
  const edge = useAnimatedStyle(() => ({
    opacity: motion ? .78 * progress.get() * (1 - progress.get()) : 0,
    transform: [{ translateX: progress.get() * 145 }, { skewX: '-18deg' }],
  }));
  return <View testID="scene-entrance" style={[styles.entrance, style]}>
    {children}
    <Animated.View pointerEvents="none" style={[styles.entranceEdge, edge]}>
      <View style={styles.entranceCore} />
    </Animated.View>
  </View>;
}

export function WorldScene({ title, label = title, children, footer, onBack, backLabel = 'Back to Arena', tab = false, utilities = true, notices = true, inlineSaveError = false, recoveryAction, entrance = true, edgeToEdge = false }: {
  label?: string;
  title: string; children: ReactNode; footer?: ReactNode; onBack?: () => void;
  backLabel?: string; tab?: boolean; utilities?: boolean; notices?: boolean; inlineSaveError?: boolean;
  recoveryAction?: ReactNode;
  entrance?: boolean;
  /** Lets the body bleed to the screen edges (e.g. a full-bleed hero backdrop) while the
   * header and footer keep their usual inset padding. Only the body loses its padding. */
  edgeToEdge?: boolean;
}) {
  const router = useRouter();
  const { height, width, fontScale } = useWindowDimensions();
  const compact = height < 720 || fontScale >= 1.5;
  const inset = edgeToEdge ? { paddingHorizontal: compact ? 10 : 20 } : undefined;
  const ready = usePlayerStore((state) => state.status === 'ready');
  const error = usePlayerStore((state) => state.error);
  const matches = usePlayerStore((state) => state.matches);
  const battle = useBattleStore((state) => state.battle);
  const profile = usePlayerStore((state) => state.profile);
  const unsaved = !!battle?.outcome && !matches.some((match) => match.matchId === battle.setup.matchId);
  const recovery = notices && (!ready || unsaved || (!!error && !inlineSaveError));
  return <SafeAreaView testID="world-scene" edges={tab ? ['top', 'left', 'right'] : ['top', 'bottom', 'left', 'right']} style={styles.screen}>
    <View style={[styles.layout, compact && styles.compact, edgeToEdge && styles.layoutEdge]}>
      <View style={[styles.top, inset]}>
        {onBack ? <SigilButton icon="back" label={backLabel} onPress={onBack} /> : <BrandLogo width={compact ? 100 : 126} />}
        <View style={styles.topTitle}>
          <AppText accessibilityRole="header" maxFontSizeMultiplier={1.2}
            accessibilityLabel={title} numberOfLines={1} style={styles.title}>{label.toUpperCase()}</AppText>
        </View>
        {utilities ? <>
          {ready && width >= 360 ? <View style={styles.balances}>
            <GlassPanel tone="soft" style={styles.balance}><View accessible accessibilityLabel={`Coins: ${profile.coins}`} style={styles.balanceRow}><WorldIcon name="coin" size={13} color={cutline.muted} /><SceneText style={styles.amount}>{profile.coins.toLocaleString()}</SceneText></View></GlassPanel>
            <GlassPanel tone="soft" style={styles.balance}><View accessible accessibilityLabel={`Shards: ${profile.shards}`} style={styles.balanceRow}><WorldIcon name="shard" size={13} color={cutline.muted} /><SceneText style={styles.amount}>{profile.shards}</SceneText></View></GlassPanel>
          </View> : null}
          <SigilButton icon="settings" label="Settings" onPress={() => router.push(routes.settings)} />
        </> : null}
      </View>
      <View style={styles.bodyClip}>
        {recovery ? <View style={[styles.recovery, inset]}><PlayerDataNotice />{recoveryAction}</View>
          : entrance ? <SceneEntrance eventKey={title} style={styles.body}>{children}</SceneEntrance>
            : <View style={styles.body}>{children}</View>}
      </View>
      {footer ? <View style={[styles.footer, inset]}>{footer}</View> : null}
    </View>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, minHeight: 0, backgroundColor: worldColors.ink },
  layout: { flex: 1, minHeight: 0, width: '100%', maxWidth: 1280, alignSelf: 'center', paddingHorizontal: 20, paddingTop: 12, paddingBottom: 10, gap: 10 },
  compact: { paddingHorizontal: 10, paddingTop: 6, paddingBottom: 6, gap: 6 },
  layoutEdge: { paddingHorizontal: 0 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48, borderBottomWidth: 1, borderColor: cutline.rule },
  topTitle: { flex: 1, minWidth: 0 },
  title: { color: worldColors.paper, fontFamily: volt.font.display, fontSize: 22, lineHeight: 25 },
  balances: { gap: 4 },
  balance: { paddingVertical: 2, paddingHorizontal: 7 },
  balanceRow: { flexDirection: 'row', gap: 5, alignItems: 'center' },
  amount: { fontSize: 12, lineHeight: 16, fontVariant: ['tabular-nums'] },
  body: { flex: 1, minHeight: 0 },
  bodyClip: { flex: 1, minHeight: 0, overflow: 'hidden' },
  recovery: { flex: 1, minHeight: 0, justifyContent: 'center' },
  entrance: { flex: 1, minHeight: 0 },
  entranceEdge: { position: 'absolute', top: 0, bottom: 0, left: -38, width: 33, backgroundColor: '#C4FF391F' },
  entranceCore: { position: 'absolute', top: 0, bottom: 0, right: 4, width: 2, backgroundColor: cutline.lime },
  footer: { gap: 8, flexShrink: 0 },
});
