import { Pressable, StyleSheet, View } from 'react-native';

import { getCategory } from '../../data/categories';
import { getFighter } from '../../data/fighters';
import type { BattleView, FighterView, Side } from '../../game/battle';
import { layout } from '../../theme';
import { cutline } from '../../theme/cutline';
import { AppText, HealthBar } from '../ui';
import { WorldIcon } from '../world/WorldIcon';
import { FeedbackPulse } from './FeedbackPulse';

/** "Q5/15", or "DONE" once that side has answered the last question. */
export function progressLabel(fighter: FighterView, questionCount: number) {
  return fighter.progress.done ? 'DONE' : `Q${fighter.progress.questionNumber}/${questionCount}`;
}

export function BattleHUD({ view, hp, motionEnabled, onExit, compact }: {
  view: BattleView; motionEnabled: boolean; onExit: () => void; compact: boolean;
  /** Displayed HP while an animated hit has not landed yet; defaults to the authoritative value. */
  hp?: Record<Side, number>;
}) {
  const overdrive = view.question?.overdrive ?? false;
  return (
    <View testID="battle-hud" style={styles.hud}>
      <View style={styles.heading}>
        <AppText variant="label" style={styles.category} maxFontSizeMultiplier={1.3}>
          {view.categoryId ? getCategory(view.categoryId).name.toUpperCase() : 'MIXED'}
        </AppText>
        {overdrive ? <FeedbackPulse eventKey="overdrive" motionEnabled={motionEnabled}>
          <AppText testID="overdrive-chip" maxFontSizeMultiplier={1.2} style={styles.overdrive}>OVERDRIVE</AppText>
        </FeedbackPulse> : null}
        <AppText testID="question-progress" variant="caption" style={styles.progress} maxFontSizeMultiplier={1.3}
          accessibilityLabel={`Question ${view.questionNumber} of ${view.questionCount}`}>
          Q {view.questionNumber}/{view.questionCount}
        </AppText>
        <Pressable accessibilityRole="button" accessibilityLabel={view.outcome ? 'Arena home' : 'Forfeit'}
          onPress={onExit} style={({ pressed }) => [styles.exit, pressed && styles.pressed]}>
          <WorldIcon name="close" size={20} color={cutline.white} />
        </Pressable>
      </View>
      <View style={styles.duel}>
        <FighterHealth fighter={view.player} shownHp={hp?.player ?? view.player.hp} motionEnabled={motionEnabled} compact={compact} />
        <AppText variant="caption" tone="accent" maxFontSizeMultiplier={1.3} style={styles.vs}>VS</AppText>
        <FighterHealth fighter={view.opponent} shownHp={hp?.opponent ?? view.opponent.hp} motionEnabled={motionEnabled}
          compact={compact} questionCount={view.questionCount} />
      </View>
    </View>
  );
}

function FighterHealth({ fighter, shownHp: hp, motionEnabled, compact, questionCount }: {
  fighter: FighterView; shownHp: number; motionEnabled: boolean; compact: boolean;
  /** Shown for the rival: its own-pace progress pip. */
  questionCount?: number;
}) {
  const player = fighter.side === 'player';
  const name = player ? `${getFighter(fighter.fighterId).name} / YOU` : fighter.name;
  const pip = questionCount === undefined ? null : <AppText testID="rival-progress" maxFontSizeMultiplier={1.2}
    accessibilityLabel={fighter.progress.done ? `${fighter.name} finished all ${questionCount} questions`
      : `${fighter.name} on question ${fighter.progress.questionNumber} of ${questionCount}`}
    style={[styles.pip, fighter.progress.done && styles.pipDone]}>{progressLabel(fighter, questionCount)}</AppText>;
  return (
    <View style={styles.health}>
      <View style={styles.identity}>
        <AppText variant="label" maxFontSizeMultiplier={1.3} style={styles.name}>
          {name}
        </AppText>
        {compact ? pip : null}
        {compact ? <View style={styles.hpCell}>
          <AppText variant="caption" maxFontSizeMultiplier={1.3} aria-hidden style={[styles.hp, styles.hpMeasure]}>{fighter.maxHp} HP</AppText>
          <AppText variant="caption" maxFontSizeMultiplier={1.3} style={[styles.hp, styles.hpValue]}>{hp} HP</AppText>
        </View> : null}
      </View>
      <View>
        <HealthBar label={player ? 'Your health' : `${fighter.name} health`} value={hp}
          max={fighter.maxHp} animate={motionEnabled} showLabel={false} appearance="signal" />
        {compact && fighter.combo ? <AppText accessibilityLabel={`Combo ${fighter.combo}`}
          allowFontScaling={false} style={styles.combo}>x{fighter.combo}</AppText> : null}
      </View>
      {!compact ? <View style={styles.healthDetail}>
        <AppText variant="caption" maxFontSizeMultiplier={1.3} numberOfLines={1} style={styles.hp}>{hp} HP</AppText>
        {pip ?? <AppText variant="caption" maxFontSizeMultiplier={1.3} numberOfLines={1} tone={fighter.combo ? 'accent' : 'secondary'}>
          {fighter.combo ? `x${fighter.combo} COMBO` : getFighter(fighter.fighterId).name}
        </AppText>}
      </View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  hud: { flexShrink: 0, paddingHorizontal: 4 },
  heading: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  category: { color: cutline.white, fontSize: 12, letterSpacing: .6 },
  overdrive: {
    color: cutline.ink, backgroundColor: cutline.lime, fontSize: 10, lineHeight: 14, fontWeight: '700',
    letterSpacing: 1, paddingHorizontal: 6, overflow: 'hidden',
  },
  progress: { flex: 1, color: cutline.muted, textAlign: 'right', fontSize: 11, fontVariant: ['tabular-nums'] },
  exit: { width: layout.touchTarget, height: layout.touchTarget, alignItems: 'center', justifyContent: 'center', backgroundColor: cutline.panel },
  pressed: { backgroundColor: cutline.raised },
  duel: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  health: { flex: 1, gap: 4 },
  name: { color: cutline.white, fontSize: 12, lineHeight: 16 },
  identity: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 4 },
  vs: { color: cutline.red },
  healthDetail: { flexDirection: 'row', justifyContent: 'space-between', gap: 4 },
  hp: { fontWeight: '700' },
  pip: {
    color: cutline.white, backgroundColor: cutline.raised, fontSize: 10, lineHeight: 14, fontWeight: '700',
    paddingHorizontal: 6, overflow: 'hidden', fontVariant: ['tabular-nums'],
  },
  pipDone: { color: cutline.ink, backgroundColor: cutline.lime },
  hpCell: { flexShrink: 1 },
  hpMeasure: { opacity: 0 },
  hpValue: { ...StyleSheet.absoluteFill },
  combo: { position: 'absolute', alignSelf: 'center', top: -3, paddingHorizontal: 4,
    color: cutline.lime, backgroundColor: cutline.ink, fontWeight: '700', fontSize: 9, lineHeight: 13 },
});
