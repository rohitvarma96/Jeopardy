import type { Env } from '../env';
import {
  answerKey, buildMatchQuestions, levelDistance, matchSlots, QUESTIONS, type CategoryId, type Question, type QuestionSlot,
} from '../match/shared';

type Row = { id: string; category_id: string; level: number; prompt: string; answer: string; incorrect: string };

/** Unseen candidates fetched per slot; spares cover a clash with a question or answer already in the match. */
const BAND_CANDIDATES = 6;
const WIDE_CANDIDATES = 40;
/** D1 binds at most 100 values per statement: 3 per seen row. */
const SEEN_ROWS_PER_INSERT = 33;

function toQuestion(row: Row): Question | null {
  try {
    const incorrect = JSON.parse(row.incorrect) as unknown;
    if (!Array.isArray(incorrect) || incorrect.length !== 3 || !incorrect.every((option) => typeof option === 'string')) return null;
    return {
      id: row.id, categoryId: row.category_id as CategoryId, level: row.level, prompt: row.prompt, answer: row.answer,
      incorrect: incorrect as unknown as Question['incorrect'],
    };
  } catch {
    return null;
  }
}

/**
 * Picks an online match's questions from the database (docs/GAME_SCORING_AND_LEVELLING.md). Each
 * of the 15 slots on the difficulty ramp gets, in order of preference:
 *   1. a question from its category and level band that neither player has seen;
 *   2. else an unseen one at the nearest level; else (the category is used up) a seen one at the
 *      nearest level, the longest-ago seen first, so a repeat still fits the ramp;
 *   3. else (empty or unreachable database) the app's built-in questions, by the same rules.
 * No question, and no answer, appears twice in one match. Only humans' history counts: a bot has none.
 */
export async function pickMatchQuestions(
  env: Env, seed: number, categoryIds: readonly CategoryId[], userIds: readonly string[],
): Promise<Question[]> {
  const slots = matchSlots(seed, categoryIds);
  const [first, second] = [userIds[0] ?? '', userIds[1] ?? userIds[0] ?? ''];
  const picked: (Question | null)[] = slots.map(() => null);
  const usedIds = new Set<string>();
  const usedAnswers = new Set<string>();
  const take = (slot: QuestionSlot, candidates: readonly (Question | null)[]) => {
    for (const question of candidates) {
      if (!question || question.categoryId !== slot.categoryId || usedIds.has(question.id) || usedAnswers.has(answerKey(question.answer))) continue;
      usedIds.add(question.id);
      usedAnswers.add(answerKey(question.answer));
      picked[slot.index] = question;
      return;
    }
  };

  try {
    const db = env.DB;
    const band = db.prepare(`SELECT id, category_id, level, prompt, answer, incorrect FROM questions q
      WHERE q.category_id = ? AND q.active = 1 AND q.level BETWEEN ? AND ?
        AND NOT EXISTS (SELECT 1 FROM question_seen s WHERE s.user_id IN (?, ?) AND s.question_id = q.id)
      ORDER BY random() LIMIT ${BAND_CANDIDATES}`);
    const inBand = await db.batch<Row>(slots.map((slot) => band.bind(slot.categoryId, slot.minLevel, slot.maxLevel, first, second)));
    slots.forEach((slot) => take(slot, inBand[slot.index].results.map(toQuestion)));

    const open = slots.filter((slot) => !picked[slot.index]);
    if (open.length) {
      // Rare for a full bank: unseen first; then by distance from the band; then the longest-ago seen.
      const wide = db.prepare(`SELECT q.id, q.category_id, q.level, q.prompt, q.answer, q.incorrect,
          (SELECT MAX(s.seen_at) FROM question_seen s WHERE s.user_id IN (?, ?) AND s.question_id = q.id) AS last_seen
        FROM questions q WHERE q.category_id = ? AND q.active = 1
        ORDER BY last_seen IS NOT NULL,
          CASE WHEN q.level < ? THEN ? - q.level WHEN q.level > ? THEN q.level - ? ELSE 0 END,
          last_seen, random()
        LIMIT ${WIDE_CANDIDATES}`);
      const results = await db.batch<Row>(open.map((slot) =>
        wide.bind(first, second, slot.categoryId, slot.minLevel, slot.minLevel, slot.maxLevel, slot.maxLevel)));
      open.forEach((slot, n) => take(slot, results[n].results.map(toQuestion)));
    }
  } catch (error) {
    console.error('Picking questions from the database failed; using the built-in questions', error);
  }

  const missing = slots.filter((slot) => !picked[slot.index]);
  if (missing.length) {
    const local = buildMatchQuestions(seed, categoryIds, QUESTIONS);
    for (const slot of missing) {
      const nearest = QUESTIONS.filter((question) => question.categoryId === slot.categoryId)
        .sort((a, b) => levelDistance(a.level, slot) - levelDistance(b.level, slot) || a.id.localeCompare(b.id));
      take(slot, [local[slot.index], ...nearest]);
      // A category smaller than the match (never with real banks): allow a repeat rather than fail.
      picked[slot.index] ??= local[slot.index];
    }
  }
  return picked as Question[];
}

/**
 * Remembers which questions each human saw: the ones up to where they got in the match. Best
 * effort (a failure is logged, never retried): it must not hold up the result or the rewards.
 */
export async function recordSeenQuestions(env: Env, seen: readonly { userId: string; questionIds: readonly string[] }[], now: number) {
  const statements = seen.flatMap((entry) => {
    const chunks: string[][] = [];
    for (let from = 0; from < entry.questionIds.length; from += SEEN_ROWS_PER_INSERT) chunks.push(entry.questionIds.slice(from, from + SEEN_ROWS_PER_INSERT));
    return chunks.map((ids) => env.DB.prepare(`INSERT INTO question_seen (user_id, question_id, seen_at) VALUES ${ids.map(() => '(?, ?, ?)').join(', ')}
      ON CONFLICT(user_id, question_id) DO UPDATE SET seen_at = excluded.seen_at`)
      .bind(...ids.flatMap((id) => [entry.userId, id, now])));
  });
  if (!statements.length) return;
  try {
    await env.DB.batch(statements);
  } catch (error) {
    console.error('Could not record seen questions', error);
  }
}
