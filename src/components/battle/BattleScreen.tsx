import { Stack, useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { BackHandler, Modal, StyleSheet, View, useWindowDimensions } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { BattleActionsContext, localBattleActions, type BattleActions } from '../../features/battle/actions';
import { leaveBattle } from '../../features/battle/session';
import { useBattleStore } from '../../features/battle/store';
import { useBattleClock } from '../../features/battle/useBattleClock';
import { eventId, selectBattleView, type BattleView, type QuestionView, type Side } from '../../game/battle';
import { useSceneMotion } from '../../hooks/useBattleMotion';
import { exitPreview } from '../../navigation/exitPreview';
import { routes } from '../../navigation/routes';
import { colors, layout, spacing } from '../../theme';
import { cutline } from '../../theme/cutline';
import { AppText, Button, EmptyState, Panel, Screen } from '../ui';
import { BattleHUD, progressLabel } from './BattleHUD';
import { BattleQuestion } from './BattleQuestion';
import { BattleScene } from './BattleScene';
import { BoosterDock } from './BoosterDock';
import { endText, outcomeText } from './battleText';
import { combatWindow, type EventArrivals } from './combatQueue';

const store = () => useBattleStore.getState();
const sidePadding = 12;

/**
 * HP as the viewer should see it: the engine has already applied every hit, but a hit is shown on
 * the bars only once its queued strike makes contact. The queue never holds the engine up, so this
 * lags the authoritative HP by at most the queue. Without motion the authoritative values show at once.
 */
function useLandedHp(view: BattleView | null, arrivals: EventArrivals, motionEnabled: boolean) {
  const [now, setNow] = useState(() => Date.now());
  const window = view && motionEnabled ? combatWindow(view, arrivals) : null;
  const pending = window
    ? window.cues.filter((cue) => cue.damage > 0)
      .map((cue) => ({ target: cue.target, damage: cue.damage, landsAt: window.startMs + cue.contactMs }))
    : [];
  const nextLanding = Math.min(Infinity, ...pending.filter((hit) => hit.landsAt > now).map((hit) => hit.landsAt));
  useEffect(() => {
    if (!Number.isFinite(nextLanding)) return;
    const timer = setTimeout(() => setNow(Date.now()), Math.max(0, nextLanding - Date.now()));
    return () => clearTimeout(timer);
  }, [nextLanding]);
  if (!view) return null;
  const hp: Record<Side, number> = { player: view.player.hp, opponent: view.opponent.hp };
  for (const hit of pending) if (hit.landsAt > now) hp[hit.target] += hit.damage;
  return hp;
}

/** The Victory/Defeat panel waits at most this long after the match ends for the finisher. */
export const FINISHER_HOLD_MS = 4000;
/** And appears this long after the finishing blow lands, so the knockout is under way. */
export const KO_READ_MS = 500;

/**
 * True while the result panel should wait: the match is over but its finishing blow is still
 * playing in the arena. Never with reduced motion, and never past FINISHER_HOLD_MS after the end.
 */
function useFinisherHold(view: BattleView | null, arrivals: EventArrivals, motionEnabled: boolean) {
  const [mountedAt] = useState(() => Date.now());
  const window = view?.outcome && motionEnabled ? combatWindow(view, arrivals) : null;
  const finisher = window?.cues.find((cue) => cue.finishing);
  // The knockout event, and when this device received it: the moment the match ended here.
  const knockout = finisher ? view?.events.find((event) => event.hit?.targetHp === 0 && event.hit.attacker === view.outcome?.winner) : undefined;
  const endedAt = knockout ? arrivals[eventId(knockout)] : undefined;
  const releaseAt = window && finisher && endedAt !== undefined
    ? Math.min(window.startMs + finisher.contactMs + KO_READ_MS, endedAt + FINISHER_HOLD_MS) : 0;
  const [released, setReleased] = useState(0);
  useEffect(() => {
    if (!releaseAt) return;
    const timer = setTimeout(() => setReleased(releaseAt), Math.max(0, releaseAt - Date.now()));
    return () => clearTimeout(timer);
  }, [releaseAt]);
  // A screen opened after the blow already landed shows the result at once.
  return releaseAt > mountedAt && released !== releaseAt;
}

/**
 * What drives a battle screen: the local Practice engine, or a live online match. Everything the
 * arena, question card and booster dock show comes from `view` and `arrivals`; presses go to `actions`.
 */
export type BattleSource = {
  view: BattleView | null;
  arrivals: EventArrivals;
  /** A rejected action's message, shown in the status row until the player acts again. */
  error: string | null;
  actions: BattleActions;
  forfeit: () => void;
  /** Leaves once the match is over (or when there is none). */
  leave: () => void;
  /** Opens the result screen; null while the result is not ready yet (an online match still saving). */
  openResult: (() => void) | null;
  /** A connection note for the status row ("Reconnecting"), or null. */
  notice: string | null;
};

function useLocalBattleSource(): BattleSource {
  const router = useRouter();
  const battle = useBattleStore((state) => state.battle);
  const nowMs = useBattleStore((state) => state.nowMs);
  const error = useBattleStore((state) => state.error);
  const arrivals = useBattleStore((state) => state.arrivals);
  useBattleClock(battle !== null && battle.phase !== 'finished');
  const view = useMemo(() => (battle ? selectBattleView(battle, nowMs) : null), [battle, nowMs]);
  return {
    view, arrivals, error: error?.message ?? null, actions: localBattleActions, notice: null,
    forfeit: () => store().forfeit(),
    leave: () => { leaveBattle(); router.replace(routes.arena); },
    openResult: () => router.replace(routes.result),
  };
}

/** The Practice battle against the local AI. */
export function BattleScreen() {
  return <BattleStage source={useLocalBattleSource()} />;
}

export function BattleStage({ source }: { source: BattleSource }) {
  const { view, arrivals } = source;
  const [confirming, setConfirming] = useState(false);
  const [arenaHeight, setArenaHeight] = useState<number | null>(null);
  const window = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const usableHeight = window.height - insets.top - insets.bottom;
  const contentWidth = Math.min(window.width - insets.left - insets.right, layout.contentMaxWidth) - sidePadding * 2;
  const { enabled: motionEnabled, ready: motionReady } = useSceneMotion();
  const playing = view !== null && view.phase !== 'finished';
  const landedHp = useLandedHp(view, arrivals, motionEnabled);
  const holding = useFinisherHold(view, arrivals, motionEnabled);

  useFocusEffect(useCallback(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!playing) return false;
      setConfirming(true);
      return true;
    });
    return () => subscription.remove();
  }, [playing]));

  if (!view) return (
    <Screen title="Battle arena" description="No battle is in progress." previewLabel={null}>
      <EmptyState icon="flash-outline" title="No active battle"
        description="Return to Arena to start a duel."
        action={<Button label="Arena home" onPress={() => exitPreview()} />} />
    </Screen>
  );

  const question = view.question;
  // The arena keeps one size for the whole match; at the end it holds that size so the KO plays
  // in the same frame instead of jumping as the question card gives way to the result.
  const arenaStyle = view.outcome && arenaHeight !== null
    ? { height: arenaHeight, flexGrow: 0, flexShrink: 0 }
    : { maxHeight: Math.max(110, usableHeight * 0.32) };
  const compact = usableHeight < 700 || window.fontScale > 1.15 || (question?.prompt.length ?? 0) > 115;
  const names = { player: 'You', opponent: view.opponent.name };
  // The match is over and its finishing blow has landed: the result line and View result appear.
  const ended = view.outcome !== null && !holding;
  const command = ended ? <Button label={source.openResult ? 'View result' : 'Saving result...'} disabled={!source.openResult}
    onPress={() => source.openResult?.()} /> : undefined;

  return (
    <BattleActionsContext.Provider value={source.actions}>
    <SafeAreaView testID="battle-safe-area" edges={['top', 'bottom', 'left', 'right']} style={styles.screen}>
      <Stack.Screen options={{ gestureEnabled: false }} />
      <View testID="battle-layout" style={[styles.layout, compact && styles.compactLayout]}>
        <BattleHUD view={view} hp={landedHp ?? undefined} motionEnabled={motionEnabled} compact={compact}
          onExit={() => {
            if (playing) setConfirming(true);
            else source.leave();
          }} />
        {/* One stable layout: the exchange plays in the arena above the question, which stays put and reveals in place. */}
        <View testID="battle-arena-region" style={[styles.arena, arenaStyle]}
          onLayout={(event) => { if (!view.outcome) setArenaHeight(event.nativeEvent.layout.height); }}>
          <BattleScene view={view} arrivals={arrivals} motionEnabled={motionEnabled} motionReady={motionReady} fill />
        </View>
        {question ? <BattleQuestion question={question} compact={compact} contentWidth={contentWidth} motionEnabled={motionEnabled} />
          // After the match the card's space stays empty while the finisher lands, then the result line shows below.
          : <View testID={holding ? 'result-held' : 'result-ready'} style={styles.transition} />}
        {/* One fixed-height row: status, the end of the match, or a rejected action's message in its place. */}
        <View testID="battle-status" style={[styles.status, compact && styles.compactStatus]}>
          {source.error ? <AppText testID="question-status" accessibilityRole="alert" numberOfLines={1}
            style={[styles.statusText, styles.error]}>{source.error}</AppText>
            : view.outcome ? ended ? <AppText testID="battle-end" accessibilityLiveRegion="polite" numberOfLines={1}
              style={[styles.statusText, styles.end]}>
              {view.outcome.winner === null ? 'Draw' : view.outcome.winner === 'player' ? 'Victory' : 'Defeat'}. {endText(view.outcome, names)}
            </AppText> : null
              : question ? <QuestionStatus view={view} question={question} notice={source.notice} /> : null}
          <ResolutionAnnouncement view={view} />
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
                  <Button label="Forfeit match" onPress={() => { setConfirming(false); source.forfeit(); }} />
                  <Button label="Keep playing" variant="secondary" onPress={() => setConfirming(false)} />
                </View>
              </Panel>
            </View>
          </SafeAreaView>
        </Modal>
      ) : null}
    </SafeAreaView>
    </BattleActionsContext.Provider>
  );
}

/**
 * Sighted players read each result from the arena: a right answer strikes (the hit lands, the bar
 * drops) and a wrong one fizzles (the prop sputters, the body slumps). Screen readers cannot see
 * that, so they hear the latest result, from this visually hidden live region.
 */
function ResolutionAnnouncement({ view }: { view: BattleView }) {
  const latest = view.events[view.events.length - 1];
  const who = latest?.side === 'player' ? 'You' : view.opponent.name;
  const text = latest
    ? `${who}: ${outcomeText(latest.result.outcome)}. ${latest.hit ? latest.hit.blocked ? 'Attack blocked.' : `${latest.hit.damage} damage dealt.` : 'No attack.'}`
    : '';
  return <View testID="question-resolution" style={styles.visuallyHidden}>
    <AppText accessibilityLiveRegion="polite" accessibilityLabel={text} style={styles.hiddenText}>{text}</AppText>
  </View>;
}

function QuestionStatus({ view, question, notice }: { view: BattleView; question: QuestionView; notice: string | null }) {
  const text = notice ?? (view.waiting ? `Waiting for rival · ${progressLabel(view.opponent, view.questionCount)}`
    : question.status === 'answered' ? 'Answer locked'
      : question.remainingMs <= 0 ? "Time's up" : 'Choose an answer');
  return (
    <View style={styles.statusRow}>
      <AppText testID="question-status" accessibilityLiveRegion="polite" variant="caption" maxFontSizeMultiplier={1.3} numberOfLines={1}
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
  transition: { flex: 1 },
  status: { minHeight: 24, flexShrink: 0, justifyContent: 'center', backgroundColor: cutline.panel },
  compactStatus: { minHeight: layout.touchTarget },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  statusText: { flex: 1, color: cutline.muted, textAlign: 'center' },
  end: { color: cutline.white, fontSize: 12, lineHeight: 16 },
  // Clipped rather than transparent, so Android live regions still announce it.
  visuallyHidden: { position: 'absolute', width: 1, height: 1, overflow: 'hidden' },
  hiddenText: { color: 'transparent', fontSize: 1, lineHeight: 1 },
  error: { color: cutline.warning, fontSize: 12, lineHeight: 16 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.small },
  confirmation: { flex: 1, backgroundColor: colors.background },
  confirmationContent: { flexGrow: 1, justifyContent: 'center', padding: spacing.medium },
});
