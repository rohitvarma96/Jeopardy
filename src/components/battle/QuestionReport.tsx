import { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { getCategory } from '../../data/categories';
import type { AskedQuestion } from '../../features/questions/asked';
import { ApiRequestError } from '../../services/api';
import { REPORT_NOTE_MAX, REPORT_REASONS, reportQuestion, type ReportReason } from '../../services/questions';
import { layout, spacing, typography } from '../../theme';
import { cutline } from '../../theme/cutline';
import { PagedItems } from '../ui/PagedItems';
import { VoltOption } from '../volt';
import { SceneAction, SceneText } from '../world/SceneControls';
import { WorldOverlay } from '../world/WorldOverlay';

/**
 * "Report a question" for the match just played (docs/GAME_SCORING_AND_LEVELLING.md, 5.5): pick one
 * of its questions, say what is wrong, send. Reports are checked by hand. The look is a working
 * placeholder for the designer.
 */
export function QuestionReport({ asked, onClose }: { asked: readonly AskedQuestion[]; onClose: () => void }) {
  const [question, setQuestion] = useState<AskedQuestion | null>(null);
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [note, setNote] = useState('');
  const [noteFocused, setNoteFocused] = useState(false);
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [reported, setReported] = useState<ReadonlySet<string>>(new Set());
  const [sent, setSent] = useState(false);

  const choose = (next: AskedQuestion | null) => {
    setQuestion(next);
    setReason(null);
    setNote('');
    setProblem(null);
    setSent(false);
  };
  const send = async () => {
    if (!question || !reason) return;
    setSending(true);
    setProblem(null);
    try {
      await reportQuestion(question.questionId, reason, note);
      setReported(new Set([...reported, question.questionId]));
      setSent(true);
    } catch (error) {
      setProblem(error instanceof ApiRequestError ? error.message : 'Could not send the report. Check your connection and try again.');
    } finally {
      setSending(false);
    }
  };

  if (!question) {
    return <WorldOverlay title="Report a question" onClose={onClose}>
      <SceneText muted>Which question was wrong? Reports are checked by hand.</SceneText>
      <PagedItems items={asked} keyExtractor={(item) => item.questionId} label="Questions in this match" itemHeight={76}
        renderItem={(item) => <Pressable accessibilityRole="button"
          accessibilityLabel={`Question ${item.number}, ${getCategory(item.categoryId).name}: ${item.prompt}${reported.has(item.questionId) ? '. Reported' : ''}`}
          onPress={() => choose(item)} style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}>
          <SceneText muted style={styles.meta}>
            Question {item.number} · {getCategory(item.categoryId).name}{reported.has(item.questionId) ? ' · Reported' : ''}
          </SceneText>
          <SceneText style={styles.prompt}>{item.prompt}</SceneText>
        </Pressable>} />
    </WorldOverlay>;
  }

  return <WorldOverlay title="Report a question" onClose={onClose} footer={sent
    ? <View style={styles.actions}>
      <SceneAction label="Report another" icon="back" variant="outline" style={styles.action} onPress={() => choose(null)} />
      <SceneAction label="Done" icon="next" style={styles.action} onPress={onClose} />
    </View>
    : <View style={styles.actions}>
      <SceneAction label="Back" icon="back" variant="outline" style={styles.action} onPress={() => choose(null)} />
      <SceneAction label="Send report" icon="deploy" style={styles.action} disabled={!reason} loading={sending} onPress={send} />
    </View>}>
    <SceneText muted style={styles.meta}>Question {question.number} · {getCategory(question.categoryId).name}</SceneText>
    <SceneText style={styles.prompt}>{question.prompt}</SceneText>
    {question.answer ? <SceneText muted>Answer given as right: {question.answer}</SceneText> : null}
    {sent ? <SceneText>Thanks. We will check this question.</SceneText> : <>
      <View accessibilityRole="radiogroup" accessibilityLabel="What is wrong?" style={styles.reasons}>
        {REPORT_REASONS.map((option) => <VoltOption key={option.id} role="radio" label={option.label}
          selected={reason === option.id} onPress={() => setReason(option.id)} style={styles.reason} />)}
      </View>
      <TextInput accessibilityLabel="Note (optional)" accessibilityHint="For example, what the right answer is."
        placeholder="Note (optional): what should it say?" placeholderTextColor={cutline.muted}
        value={note} onChangeText={setNote} maxLength={REPORT_NOTE_MAX} editable={!sending}
        onFocus={() => setNoteFocused(true)} onBlur={() => setNoteFocused(false)}
        selectionColor={cutline.lime} style={[styles.input, noteFocused && styles.inputFocus]} />
      {problem ? <SceneText style={styles.problem}>{problem}</SceneText> : null}
    </>}
  </WorldOverlay>;
}

const styles = StyleSheet.create({
  row: { flex: 1, gap: 2, padding: spacing.small, borderWidth: 1, borderColor: cutline.edge, backgroundColor: cutline.panel },
  rowPressed: { borderColor: cutline.lime },
  meta: { fontSize: 11, lineHeight: 15 },
  prompt: { fontSize: 14, lineHeight: 19 },
  reasons: { gap: 6 },
  reason: { minHeight: 40 },
  input: {
    minHeight: layout.touchTarget, color: cutline.white, backgroundColor: cutline.panel,
    borderColor: cutline.edge, borderWidth: 1, padding: spacing.small, fontSize: typography.body,
  },
  inputFocus: { borderColor: cutline.lime },
  problem: { color: cutline.warning },
  actions: { flexDirection: 'row', gap: 8 },
  action: { flex: 1 },
});
