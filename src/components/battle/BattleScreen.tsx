import { Stack, useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { BackHandler, Modal, StyleSheet, View, useWindowDimensions } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { leaveBattle } from '../../features/battle/session';
import { useBattleStore } from '../../features/battle/store';
import { useBattleClock } from '../../features/battle/useBattleClock';
import { selectBattleView, SIDES, type BattleView, type QuestionView } from '../../game/battle';
import { useSceneMotion } from '../../hooks/useBattleMotion';
import { exitPreview } from '../../navigation/exitPreview';
import { routes } from '../../navigation/routes';
import { colors, layout, spacing } from '../../theme';
import { cutline } from '../../theme/cutline';
import { AppText, Button, EmptyState, Panel, Screen } from '../ui';
import { BattleHUD } from './BattleHUD';
import { BattleQuestion } from './BattleQuestion';
import { BattleScene } from './BattleScene';
import { BoosterDock } from './BoosterDock';
import { endText, outcomeText } from './battleText';
import { combatCues } from './combatFeedback';

const store = () => useBattleStore.getState();
const sidePadding = 12;

export function BattleScreen() {
  const router = useRouter();
  const battle = useBattleStore((state) => state.battle);
  const nowMs = useBattleStore((state) => state.nowMs);
  const error = useBattleStore((state) => state.error);
  const revealUntilMs = useBattleStore((state) => state.revealUntilMs);
  const [confirming, setConfirming] = useState(false);
  const window = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const usableHeight = window.height - insets.top - insets.bottom;
  const contentWidth = Math.min(window.width - insets.left - insets.right, layout.contentMaxWidth) - sidePadding * 2;
  const { enabled: motionEnabled, ready: motionReady } = useSceneMotion();
  const playing = battle !== null && battle.phase !== 'finished';
  const view = useMemo(() => (battle ? selectBattleView(battle, nowMs) : null), [battle, nowMs]);
  useBattleClock(playing);

  useFocusEffect(useCallback(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!playing) return false;
      setConfirming(true);
      return true;
    });
    return () => subscription.remove();
  }, [playing]));

  if (!battle || !view) return (
    <Screen title="Battle arena" description="No battle is in progress." previewLabel={null}>
      <EmptyState icon="flash-outline" title="No active battle"
        description="Return to Arena to start a duel."
        action={<Button label="Arena home" onPress={() => exitPreview()} />} />
    </Screen>
  );

  const question = view.question;
  const compact = usableHeight < 700 || window.fontScale > 1.15 || (question?.prompt.length ?? 0) > 115;
  const names = { player: 'You', opponent: view.opponent.name };
  const autoAdvance = view.phase === 'resolved' && revealUntilMs !== null;
  const command = view.outcome ? <Button label="View result" onPress={() => router.replace(routes.result)} />
    : view.phase === 'resolved' && !autoAdvance ? <Button label="Continue" onPress={() => store().continue()} /> : undefined;

  return (
    <SafeAreaView testID="battle-safe-area" edges={['top', 'bottom', 'left', 'right']} style={styles.screen}>
      <Stack.Screen options={{ gestureEnabled: false }} />
      <View testID="battle-layout" style={[styles.layout, compact && styles.compactLayout]}>
        <BattleHUD view={view} motionEnabled={motionEnabled} compact={compact}
          onExit={() => {
            if (playing) setConfirming(true);
            else { leaveBattle(); router.replace(routes.arena); }
          }} />
        <View testID="battle-arena-region" style={[styles.arena, { maxHeight: Math.max(110, usableHeight * 0.32) }]}>
          <BattleScene view={view} motionEnabled={motionEnabled} motionReady={motionReady} fill />
        </View>
        {question ? <BattleQuestion question={question} compact={compact} contentWidth={contentWidth}
          motionEnabled={motionEnabled} onAnswer={store().answer} /> : null}
        <View testID="battle-status" style={[styles.status, compact && styles.compactStatus]}>
          {error ? <AppText accessibilityRole="alert" numberOfLines={1}
            style={[styles.statusText, styles.error]}>{error.message}</AppText>
            : view.outcome ? <AppText accessibilityLiveRegion="polite" numberOfLines={1}
              style={[styles.statusText, styles.end]}>
              {view.outcome.winner === 'player' ? 'Victory' : 'Defeat'}. {endText(view.outcome, names)}
            </AppText>
            : view.phase === 'resolved' ? <ResolutionSummary view={view} autoAdvance={autoAdvance} />
              : question ? <QuestionStatus question={question} /> : null}
        </View>
        <BoosterDock view={view} motionEnabled={motionEnabled} condensed={usableHeight < 620 || window.fontScale > 1.15}
          command={command} />
      </View>
      {confirming && playing ? (
        <Modal transparent animationType="none" visible onRequestClose={() => setConfirming(false)}>
          <SafeAreaView style={styles.confirmation}>
            <View style={styles.confirmationContent}>
              <Panel accessibilityViewIsModal>
                <AppText variant="heading" accessibilityRole="alert">Forfeit this match?</AppText>
                <AppText tone="secondary">Forfeiting counts as a loss. The timer keeps running while you decide.</AppText>
                <View style={styles.row}>
                  <Button label="Forfeit match" onPress={() => { setConfirming(false); store().forfeit(); }} />
                  <Button label="Keep playing" variant="secondary" onPress={() => setConfirming(false)} />
                </View>
              </Panel>
            </View>
          </SafeAreaView>
        </Modal>
      ) : null}
    </SafeAreaView>
  );
}

function ResolutionSummary({ view, autoAdvance }: { view: BattleView; autoAdvance: boolean }) {
  const cues = combatCues(view);
  return (
    <View testID="question-resolution" style={styles.resolution}>
      {SIDES.map((side) => {
        const result = view.reveal?.results[side];
        const damage = cues.filter((cue) => cue.attacker === side).reduce((total, cue) => total + cue.damage, 0);
        if (!result) return null;
        const text = `${side === 'player' ? 'You' : view.opponent.name}: ${outcomeText(result.outcome)}. ${damage} damage dealt.`;
        return <AppText key={side} accessibilityLiveRegion="polite" accessibilityLabel={text} numberOfLines={1}
          maxFontSizeMultiplier={1.3} style={[styles.result, side === 'player' && styles.resultPlayer]}>
          {side === 'player' ? 'You' : 'Rival'}: {damage} damage
        </AppText>;
      })}
      {autoAdvance ? <AppText variant="caption" tone="secondary" numberOfLines={1} maxFontSizeMultiplier={1.3}
        accessibilityLabel="Next exchange automatically">Next</AppText> : null}
    </View>
  );
}

function QuestionStatus({ question }: { question: QuestionView }) {
  const text = question.status === 'locked' ? 'Locked. Waiting for your rival.'
        : question.remainingMs <= 0 ? "Time's up"
          : question.opponentLocked ? 'Your rival has answered.' : 'Choose an answer';
  return (
    <View style={styles.statusRow}>
      <AppText accessibilityLiveRegion="polite" variant="caption" maxFontSizeMultiplier={1.3} numberOfLines={1}
        tone="secondary" style={styles.statusText}>{text}</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  layout: {
    flex: 1, width: '100%', maxWidth: layout.contentMaxWidth, alignSelf: 'center',
    paddingHorizontal: sidePadding, paddingBottom: 6, gap: 6,
  },
  arena: { flex: 1, flexShrink: 1, flexBasis: '23%', minHeight: 80, zIndex: 0 },
  compactLayout: { gap: 3 },
  status: { minHeight: 24, flexShrink: 0, justifyContent: 'center', backgroundColor: cutline.panel },
  compactStatus: { minHeight: layout.touchTarget },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  statusText: { flex: 1, color: cutline.muted, textAlign: 'center' },
  resolution: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  result: { flex: 1, fontSize: 11, lineHeight: 16, textAlign: 'center', color: cutline.muted },
  resultPlayer: { color: cutline.white },
  end: { color: cutline.white, fontSize: 12, lineHeight: 16 },
  error: { color: cutline.warning, fontSize: 12, lineHeight: 16 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.small },
  confirmation: { flex: 1, backgroundColor: colors.background },
  confirmationContent: { flexGrow: 1, justifyContent: 'center', padding: spacing.medium },
});
