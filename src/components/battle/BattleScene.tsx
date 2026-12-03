import { useState } from 'react';
import { Image, StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';

import { battleAssets } from '../../assets/registry';
import { getBooster } from '../../data/boosters';
import { getFighter } from '../../data/fighters';
import { SIDES, type Side } from '../../game/battle/types';
import type { BattleView } from '../../game/battle/view';
import { colors, radii, spacing } from '../../theme';
import { AppText } from '../ui/AppText';
import { CombatStage, actorPosition, useCombatClock, type CombatClock, type CombatInspection, type StageGeometry } from './CombatStage';
import { impactWords, transitionFeedback, type CombatCue } from './combatFeedback';
import { battlePresentation, type CombatPresentation } from './combatPresentation';
import type { EventArrivals } from './combatQueue';
import { FeedbackPulse } from './FeedbackPulse';
import { ImpactWord } from './ImpactWord';
import { KnockoutTakeover } from './KnockoutTakeover';
import { SIGNATURE_NAMES } from './moves';

type SceneProps = {
  view: BattleView; motionEnabled: boolean; motionReady?: boolean; outcomeOnly?: boolean; fill?: boolean;
  openBackdrop?: boolean;
  presentation?: CombatPresentation;
  /** When each event reached this device; the arena queues strikes from them. Omitted: all at once. */
  arrivals?: EventArrivals;
  replayKey?: number;
  inspection?: CombatInspection & { clock: CombatClock };
};

export function BattleScene({ view, motionEnabled, motionReady = true, outcomeOnly = false, fill = false, openBackdrop = false, presentation: study, arrivals, replayKey = 0, inspection }: SceneProps) {
  const window = useWindowDimensions();
  const [width, setWidth] = useState(window.width - spacing.large * 2);
  const [measuredHeight, setMeasuredHeight] = useState(80);
  const height = fill ? measuredHeight : Math.min(260, Math.max(170, window.height * 0.26));
  const fighterHeight = Math.max(1, Math.min(height - (height < 120 ? 16 : 40), (width - 24) * 0.65));
  const geometry = { width, height, fighterHeight };
  const presentation = study ?? battlePresentation(view, outcomeOnly, arrivals);
  const liveClock = useCombatClock({
    ...presentation, key: `${presentation.key}-${replayKey}`, clockKey: `${presentation.clockKey ?? presentation.key}-${replayKey}`,
  }, motionEnabled && !inspection, motionReady && !inspection);
  const clock = inspection?.clock ?? liveClock;
  const { elapsed } = clock;
  const transition = transitionFeedback(view);
  const { cues } = presentation;
  const scheduledWords = impactWords(cues, Boolean(study));
  const words = motionEnabled ? scheduledWords : scheduledWords.slice(-1);

  return (
    <View testID="battle-scene" pointerEvents="none"
      onLayout={(event) => {
        const measured = event.nativeEvent.layout;
        if (measured.width > 0) setWidth(measured.width);
        if (fill && measured.height > 0) setMeasuredHeight(measured.height);
      }}
      style={[styles.scene, fill ? styles.fill : { height }, openBackdrop && styles.openBackdrop]}>
      {!openBackdrop && (inspection?.backdrop ?? true) ? <Image source={battleAssets.arena.source}
        resizeMode={width / height > battleAssets.arena.width / battleAssets.arena.height ? 'contain' : 'cover'}
        style={[StyleSheet.absoluteFill, { width: '100%', height: '100%' }]} accessible={false} /> : null}
      <View testID="battle-camera" style={StyleSheet.absoluteFill}>
        <CombatStage presentation={presentation} geometry={geometry} clock={clock} motionEnabled={motionEnabled} inspection={inspection} />
      </View>
      {SIDES.map((side) => <View key={side} testID={`fighter-${side}`} accessible accessibilityRole="image"
        accessibilityLabel={`${getFighter(presentation.fighters[side]).name} artwork`}
        accessibilityHint={presentation.defeats[side] === undefined ? undefined : 'Defeated Brawler. Its silhouette disappears from the arena.'}
        style={{
          position: 'absolute', width: fighterHeight * 2 / 3, height: fighterHeight,
          left: actorPosition(side, geometry).x - fighterHeight / 3,
          bottom: height < 120 ? 5 : 14,
        }} />)}
      {(inspection?.lettering ?? true) && !openBackdrop && !study && !cues.some(cue => cue.finishing) && (!fill || height >= 110) ? <View style={styles.transition}>
        <FeedbackPulse eventKey={transition.key} motionEnabled={motionEnabled} elapsed={inspection?.clock.elapsed}>
          <AppText testID={transition.overdrive ? 'overdrive-banner' : 'arena-banner'} variant="caption" maxFontSizeMultiplier={1.3}
            style={[styles.sceneLabel, view.outcome?.winner === 'player' && styles.winningLabel,
              transition.overdrive && styles.overdriveLabel]}>{transition.label}</AppText>
        </FeedbackPulse>
      </View> : null}
      {(inspection?.lettering ?? true) && !study ? cues.map((cue) => <DamageLabel key={cue.key} cue={cue} clock={clock} geometry={geometry} motionEnabled={motionEnabled} />) : null}
      {(inspection?.lettering ?? true) ? words.map((cue, index) => <ImpactWord key={`word-${cue.key}`} cue={cue} elapsed={elapsed}
        height={height} width={width} top={Math.max(4, actorPosition('player', geometry).ground - fighterHeight * .5)}
        name={SIGNATURE_NAMES[presentation.fighters[cue.attacker]]}
        motionEnabled={motionEnabled} study={Boolean(study)} untilMs={words[index + 1]?.contactMs} />) : null}
      {(inspection?.lettering ?? true) ? words.filter((cue) => cue.finishing).map((cue) => (
        <KnockoutTakeover key={`ko-${cue.key}`} cue={cue} elapsed={elapsed}
          winner={view.outcome?.winner === 'player'} motionEnabled={motionEnabled} />
      )) : null}
      {(inspection?.lettering ?? true) && !openBackdrop && !outcomeOnly && !study ? SIDES.map((side) => (
        <FighterFeedback key={side} view={view} side={side} motionEnabled={motionEnabled} elapsed={inspection?.clock.elapsed} />
      )) : null}
    </View>
  );
}

function DamageLabel({ cue, clock, geometry, motionEnabled }: {
  cue: CombatCue; clock: CombatClock; geometry: StageGeometry; motionEnabled: boolean;
}) {
  const position = actorPosition(cue.target, geometry);
  const { elapsed } = clock;
  const style = useAnimatedStyle(() => {
    const progress = (elapsed.value - cue.contactMs) / 900;
    return {
      opacity: motionEnabled ? progress < 0 ? 0 : Math.max(0, Math.min(1, (1 - progress) * 3)) : 1,
      transform: [
        { translateY: motionEnabled ? -Math.max(0, progress) * 26 : 0 },
        { scale: motionEnabled ? 1 + Math.sin(Math.max(0, Math.min(1, progress)) * Math.PI) * 0.12 : 1 },
      ],
    };
  });
  const tint = cue.blocked ? '#BFE9FF' : cue.move === 'signature' || cue.move === 'finisher' ? colors.gold : '#FFF0D7';
  const label = cue.blocked ? 'Shielded' : cue.damage === 0 ? 'No damage' : `-${cue.damage}`;
  return <Animated.View testID={`damage-${cue.key}`}
    style={[styles.damage, { left: Math.max(4, Math.min(geometry.width - 116, position.x - position.direction * 28 - 56)), top: geometry.height * 0.25 }, style]}>
    <AppText variant="heading" maxFontSizeMultiplier={1.3} style={{ color: tint, fontSize: cue.finishing ? 22 : 26 }}>{label}</AppText>
  </Animated.View>;
}

function FighterFeedback({ view, side, motionEnabled, elapsed }: { view: BattleView; side: Side; motionEnabled: boolean; elapsed?: CombatClock['elapsed'] }) {
  const latest = [...view.events].reverse().find((event) => event.side === side);
  const result = latest?.result;
  const boosterId = side === 'player' ? view.question?.boosterUsed : result?.boosterId;
  const key = side === 'player' ? view.question?.key : latest?.key;
  // No right/wrong wording here: a strike or a fizzle in the arena shows how each side did.
  const lines = [
    boosterId ? `${getBooster(boosterId).name} activated` : null,
    result && (result.comboAfter >= 2 || result.comboSaved)
      ? `Combo x${result.comboAfter}${result.comboSaved ? ' saved!' : '!'}` : null,
  ].filter((line): line is string => line !== null);
  if (lines.length === 0) return null;
  return <View style={[styles.feedback, side === 'player' ? styles.left : styles.right,
    view.outcome && styles.outcomeFeedback,
    view.outcome && (side === 'player' ? styles.outcomePlayer : styles.outcomeOpponent)]}>
    <FeedbackPulse eventKey={`${key}-${boosterId}-${result?.outcome}-${result?.comboAfter}`} motionEnabled={motionEnabled} elapsed={elapsed}>
      {lines.map((line) => <AppText key={line} variant="caption" maxFontSizeMultiplier={1.25} style={styles.feedbackText}>{line}</AppText>)}
    </FeedbackPulse>
  </View>;
}

const styles = StyleSheet.create({
  scene: { borderRadius: radii.large, overflow: 'hidden', borderWidth: 1, borderColor: colors.border, backgroundColor: colors.background },
  openBackdrop: { borderWidth: 0, borderRadius: 0, backgroundColor: 'transparent' },
  fill: { flex: 1 },
  transition: { position: 'absolute', top: 7, maxWidth: '94%', alignSelf: 'center' },
  sceneLabel: { color: '#E8D3A5', backgroundColor: '#101422DD', paddingHorizontal: 10, paddingVertical: 3, borderRadius: radii.full, fontSize: 10, letterSpacing: 0.6 },
  winningLabel: { color: colors.success },
  overdriveLabel: { color: colors.background, backgroundColor: colors.gold, fontWeight: '700', letterSpacing: 1.2 },
  feedback: { position: 'absolute', bottom: 3, width: '50%', paddingHorizontal: 6, alignItems: 'center' },
  outcomeFeedback: { top: 8, bottom: undefined },
  outcomePlayer: { alignItems: 'flex-start' },
  outcomeOpponent: { alignItems: 'flex-end' },
  left: { left: 0 },
  right: { right: 0 },
  feedbackText: { alignSelf: 'center', textAlign: 'center', backgroundColor: '#101422E8',
    color: colors.text, fontSize: 9, lineHeight: 12, paddingHorizontal: 5, borderRadius: 4 },
  damage: { position: 'absolute', width: 112, alignItems: 'center' },
  finisher: { color: colors.gold, fontSize: 9, letterSpacing: 1.5 },
});
