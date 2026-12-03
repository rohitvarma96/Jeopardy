import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { getCategory } from '../../data/categories';
import { useBattleActions } from '../../features/battle/actions';
import type { OptionView, QuestionView } from '../../game/battle';
import { layout, radii, volt } from '../../theme';
import { cutline } from '../../theme/cutline';
import { AppText, ProgressBar } from '../ui';
import { PressTravel, RelaySeal, RelayStroke } from '../ui/RelayFeedback';
import { WorldIcon, type WorldIconName } from '../world/WorldIcon';

/**
 * After an answer the card locks and lights the correct option, inside the engine's next-question
 * delay (BATTLE_RULES.nextQuestionDelayMs), so the reveal never holds play up.
 */
export const ANSWER_FLASH_MS = 350;
/** The next question slides in over this long. */
export const QUESTION_SLIDE_MS = 180;
/**
 * Every prompt reserves this many lines, so the card (and the arena above it) keep one size from
 * question to question instead of rescaling the Brawlers whenever a prompt wraps differently.
 */
export const PROMPT_LINES = 3;

const meterTicks = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
const compactPadding = 8;
const answerGap = 6;
type OverlineSize = 'tight' | 'regular' | 'roomy' | false;

export function BattleQuestion({ question, compact, contentWidth: width, motionEnabled, onAnswer, overline = false, standby = false }: {
  question: QuestionView; compact: boolean; contentWidth?: number; motionEnabled: boolean;
  /** Defaults to the battle's own actions (the local Practice engine or the online match). */
  onAnswer?: (index: number) => void; overline?: OverlineSize;
  /** Shown before a duel starts (the broadcast preview): inactive, nothing to answer. */
  standby?: boolean;
}) {
  const actions = useBattleActions();
  const answer = onAnswer ?? actions.answer;
  const window = useWindowDimensions();
  const contentWidth = width ?? window.width - 24;
  const canAnswer = !standby && question.status === 'answering' && question.remainingMs > 0;
  const seconds = Math.ceil(question.remainingMs / 1000);
  // Own-pace engine: a question is answering until this player's answer (or timeout) is final, then
  // it shows the correct option until the next one opens.
  const locked = false;
  const resolved = question.status === 'answered';
  const abandoned = standby;
  const entrance = useSharedValue(1);
  useEffect(() => {
    cancelAnimation(entrance);
    if (!motionEnabled) {
      entrance.set(1);
      return;
    }
    entrance.set(0);
    entrance.set(withTiming(1, { duration: QUESTION_SLIDE_MS, easing: Easing.out(Easing.cubic) }));
    return () => cancelAnimation(entrance);
  }, [question.key, motionEnabled, entrance]);
  const slide = useAnimatedStyle(() => ({
    opacity: 0.35 + entrance.get() * 0.65,
    transform: [{ translateX: (1 - entrance.get()) * 28 }],
  }));
  const urgent = question.status === 'answering' && seconds <= 3;
  const difficulty = question.difficulty.charAt(0).toUpperCase() + question.difficulty.slice(1);
  const solution = resolved ? question.options.find((option) => option.correct === true) : undefined;
  if (resolved && !solution) throw new Error('Resolved battle question is missing its correct answer.');
  return (
    <View testID="battle-question" style={[styles.panel, compact ? styles.compactPanel : styles.spaciousPanel, overline && styles.overlinePanel]}>
      <Animated.View testID="battle-question-card" style={[styles.card, compact ? styles.compactCard : styles.spaciousPanel, slide]}>
      <View style={[styles.brief, compact && styles.compactBrief]}>
        <View pointerEvents="none" aria-hidden style={[styles.briefPaper, compact && styles.compactPaper]}>
          <View style={styles.printCut} /><View style={styles.printLine} />
        </View>
        <View style={styles.metadata}>
          <View style={styles.crest} pointerEvents="none" aria-hidden>
            <WorldIcon name={question.categoryId} size={15} color={cutline.white} />
          </View>
          <AppText variant="caption" maxFontSizeMultiplier={1.3} style={styles.category}>{getCategory(question.categoryId).name} · {difficulty}</AppText>
          <AppText testID="question-clock" maxFontSizeMultiplier={1.3}
            accessibilityLabel={solution ? `Correct answer: ${solution.text}` : undefined}
            accessibilityLiveRegion={resolved ? 'polite' : undefined}
            style={[styles.clock, overline && styles.overlineClock, locked && styles.clockLocked,
              resolved && styles.clockResolved, abandoned && styles.clockInactive, urgent && styles.urgent]}>
            {resolved ? 'REVEAL' : abandoned ? overline ? 'STANDBY' : 'ENDED' : locked ? 'LOCKED'
              : seconds <= 0 ? 'TIME UP' : `${String(seconds).padStart(2, '0')}s`}
          </AppText>
        </View>
        <AppText testID="question-prompt" accessibilityRole="header" maxFontSizeMultiplier={1.4}
          style={[styles.prompt, compact && styles.compactPrompt, overline && styles.overlinePrompt]}>{question.prompt}</AppText>
      </View>
      <View style={styles.timer}>
        <ProgressBar label="Seconds remaining" value={seconds} max={Math.ceil(question.totalMs / 1000)}
          showLabel={false} appearance="signal" tone={urgent ? 'danger' : 'primary'} />
        <View pointerEvents="none" aria-hidden style={styles.ticks}>
          {meterTicks.map((index) => <View key={index} style={styles.tick} />)}
        </View>
      </View>
      <View testID="battle-answers" style={[styles.options, compact
        ? [styles.grid, { columnGap: contentWidth - compactPadding * 2 < 300 ? '2%' : answerGap }]
        : styles.spaciousPanel]}>
        {question.options.map((option) => (
          <View key={`${question.key}-${option.index}`} style={compact ? styles.gridSlot : styles.spaciousPanel}>
            <AnswerOption option={option} compact={compact} motionEnabled={motionEnabled} onAnswer={answer} overline={overline}
              disabled={!canAnswer || option.removed} />
          </View>
        ))}
      </View>
      </Animated.View>
    </View>
  );
}

const answerLights = {
  ready: { edge: cutline.edge, ink: cutline.white, plate: cutline.panel, flange: cutline.raised, icon: null },
  cut: { edge: cutline.rule, ink: cutline.muted, plate: cutline.ink, flange: cutline.panel, icon: 'ban' },
  locked: { edge: cutline.white, ink: cutline.white, plate: '#252722', flange: '#36392F', icon: 'lock' },
  correct: { edge: '#5D9C69', ink: cutline.confirm, plate: '#16231A', flange: '#283D2D', icon: 'equip' },
  wrong: { edge: '#B75B62', ink: cutline.warning, plate: '#2B181A', flange: '#492B2C', icon: 'close' },
  quiet: { edge: cutline.rule, ink: cutline.muted, plate: cutline.panel, flange: '#20211E', icon: null },
} satisfies Record<string, { edge: string; ink: string; plate: string; flange: string; icon: WorldIconName | null }>;

function AnswerOption({ option, disabled, motionEnabled, compact, onAnswer, overline }: {
  option: OptionView; disabled: boolean; motionEnabled: boolean; compact: boolean; onAnswer: (index: number) => void; overline: OverlineSize;
}) {
  const [focused, setFocused] = useState(false);
  const unavailable = option.removed;
  const tone = option.correct === true ? 'correct' : option.correct === false && option.selected ? 'wrong'
    : unavailable ? 'cut' : option.selected ? 'locked' : disabled ? 'quiet' : 'ready';
  const light = answerLights[tone];
  const committed = tone === 'locked' || tone === 'correct' || tone === 'wrong';
  const notes = [
    option.removed ? 'removed by 50:50' : null,
    option.selected ? 'your answer' : null, tone === 'correct' ? 'correct answer' : null,
    tone === 'wrong' ? 'wrong' : tone === 'locked' ? 'locked' : null,
  ].filter((note): note is string => note !== null);
  return (
    <Pressable testID={`answer-${option.index}`} accessibilityRole="button"
      accessibilityLabel={[`${option.label}. ${option.text}`, ...notes].join(', ')}
      accessibilityState={{ disabled, selected: option.selected }} disabled={disabled}
      onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
      onPress={() => onAnswer(option.index)}
      style={({ pressed }) => [styles.option, compact && styles.gridOption, overline && styles.overlineOption,
        overline === 'roomy' && styles.roomyOption, { borderColor: light.edge },
        !disabled && (pressed || focused) && { borderColor: pressed ? cutline.lime : cutline.white }]}>
      {({ pressed }) => {
        const engaged = pressed && !disabled;
        const ink = engaged ? cutline.lime : light.ink;
        const icon = light.icon;
        return <>
          <View pointerEvents="none" aria-hidden style={[styles.face, { backgroundColor: engaged ? '#263019' : light.plate }]}>
            <View style={styles.cornerCut} />
          </View>
          <PressTravel pointerEvents="none" aria-hidden pressed={engaged} motionEnabled={motionEnabled}
            style={[styles.address, { backgroundColor: engaged ? '#394B1E' : light.flange }]}>
            <View style={[styles.addressPin, { backgroundColor: ink }]} />
          </PressTravel>
          <AppText maxFontSizeMultiplier={1.3} style={[styles.letter, { color: ink }]}>{option.label}</AppText>
          <AppText maxFontSizeMultiplier={1.4}
            style={[styles.optionText, overline === 'tight' && styles.tightOptionText, unavailable && styles.cutText]}>{option.text}</AppText>
          {engaged ? <View testID="signal-contact" pointerEvents="none" aria-hidden style={styles.contactBlade} /> : null}
          {committed ? <RelayStroke key={tone} color={ink} style={styles.resultRail} motionEnabled={motionEnabled} /> : null}
          {icon ? <View style={styles.answerIcon} pointerEvents="none" aria-hidden>
            {committed ? <RelaySeal key={tone} motionEnabled={motionEnabled}><WorldIcon name={icon} size={17} color={ink} /></RelaySeal>
              : <WorldIcon name={icon} size={16} color={ink} />}
          </View> : null}
        </>;
      }}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  panel: { flexShrink: 0, padding: 10, backgroundColor: cutline.ink, borderRadius: radii.large },
  card: { gap: 8 },
  compactCard: { gap: 4 },
  compactPanel: { padding: compactPadding },
  overlinePanel: { borderColor: cutline.rule, borderWidth: 1, borderRadius: 0 },
  spaciousPanel: { flexGrow: 1 },
  brief: { gap: 8 },
  compactBrief: { gap: 4 },
  briefPaper: { ...StyleSheet.absoluteFill, top: -10, left: -10, right: -10, bottom: -3, backgroundColor: cutline.glassStrong,
    borderWidth: 1, borderColor: cutline.glassRule, overflow: 'hidden' },
  compactPaper: { top: -8, left: -8, right: -8, bottom: -2 },
  printCut: { position: 'absolute', top: 0, bottom: 0, left: '65%', width: '22%', backgroundColor: '#F6F5ED12', transform: [{ skewX: '-32deg' }] },
  printLine: { position: 'absolute', top: 0, left: 0, width: '24%', height: 2, backgroundColor: cutline.red },
  metadata: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  crest: { position: 'absolute', left: 0, top: '50%', marginTop: -8 },
  category: { flex: 1, color: cutline.muted, paddingLeft: 21, fontFamily: volt.font.display, fontSize: 14, lineHeight: 16, letterSpacing: .45, textTransform: 'uppercase' },
  clock: { color: cutline.lime, fontFamily: volt.font.display, fontSize: 16, lineHeight: 18, paddingHorizontal: 5, backgroundColor: cutline.raised,
    letterSpacing: .6, fontVariant: ['tabular-nums'] },
  clockLocked: { color: cutline.white, backgroundColor: cutline.raised },
  overlineClock: { fontSize: 20, lineHeight: 23, letterSpacing: 1.1 },
  clockResolved: { color: cutline.confirm, backgroundColor: '#15251A' },
  clockInactive: { color: cutline.muted },
  urgent: { color: cutline.white, backgroundColor: '#91252D' },
  prompt: { color: cutline.white, fontSize: 21, lineHeight: 27, minHeight: 27 * PROMPT_LINES, fontWeight: '700' },
  compactPrompt: { fontSize: 18, lineHeight: 23, minHeight: 23 * PROMPT_LINES },
  overlinePrompt: { fontSize: 20, lineHeight: 24, minHeight: 24 * PROMPT_LINES },
  timer: { backgroundColor: cutline.ink },
  ticks: { ...StyleSheet.absoluteFill, flexDirection: 'row', justifyContent: 'space-evenly', alignItems: 'center' },
  tick: { width: 2, height: 4, backgroundColor: cutline.ink },
  options: { rowGap: answerGap },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  gridSlot: { width: '49%' },
  option: {
    minHeight: layout.touchTarget, flexGrow: 1, flexDirection: 'row', alignItems: 'center', gap: 8,
    paddingVertical: 8, paddingLeft: 10, paddingRight: 28, borderRadius: radii.medium, borderWidth: 1,
    backgroundColor: cutline.ink,
  },
  gridOption: { minHeight: layout.touchTarget, flexGrow: 1 },
  overlineOption: { paddingVertical: 6, paddingRight: 20 },
  roomyOption: { minHeight: 62 },
  face: { ...StyleSheet.absoluteFill, borderRadius: radii.medium, overflow: 'hidden' },
  cornerCut: { position: 'absolute', width: 9, height: 9, bottom: -5, right: -5, backgroundColor: cutline.ink, transform: [{ rotate: '45deg' }] },
  address: { position: 'absolute', left: 4, top: 5, bottom: 5, width: 20 },
  addressPin: { position: 'absolute', left: 0, top: 1, width: 5, height: 2, transform: [{ skewX: '-22deg' }] },
  contactBlade: { position: 'absolute', right: 5, top: 5, bottom: 5, width: 3, backgroundColor: cutline.lime, transform: [{ skewX: '-13deg' }] },
  letter: { fontSize: 12, lineHeight: 18, fontWeight: '700' },
  optionText: { color: cutline.white, flex: 1, fontSize: 15, lineHeight: 20 },
  tightOptionText: { fontSize: 14, lineHeight: 18 },
  answerIcon: { position: 'absolute', right: 5, top: '50%', marginTop: -8.5 },
  resultRail: { position: 'absolute', bottom: 0, left: 27, right: 5, height: 2 },
  cutText: { color: cutline.muted },
});
