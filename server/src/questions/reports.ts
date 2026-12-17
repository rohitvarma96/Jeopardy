import { Hono } from 'hono';

import { requireAuth } from '../auth/middleware';
import type { AppEnv, Env } from '../env';
import { ApiError, badRequest, jsonBody } from '../http';

/** Why a player reports a question (the app offers these). */
export const REPORT_REASONS = ['wrong-answer', 'two-right-answers', 'out-of-date', 'unclear', 'other'] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];
export const REPORT_NOTE_MAX = 280;
/** Reports one player may send in 24 hours; enough for honest use, too few to flood the table. */
export const REPORTS_PER_DAY = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

/** "Report question" (online plan, Phase 11; docs/GAME_SCORING_AND_LEVELLING.md, 5.5), under /v1. */
export const reportRoutes = new Hono<AppEnv>();

/**
 * Reports a question the player was asked: a reason and an optional note. One report per player
 * per question: sending again replaces the earlier one. Questions are fixed by hand, never
 * automatically. Deleting the account keeps the report without the player (account.ts).
 */
reportRoutes.post('/questions/:questionId/report', requireAuth, async (c) => {
  const body = await jsonBody(c.req.raw);
  const reason = body.reason;
  if (typeof reason !== 'string' || !(REPORT_REASONS as readonly string[]).includes(reason)) {
    throw badRequest('invalid-reason', `reason must be one of: ${REPORT_REASONS.join(', ')}.`);
  }
  const note = body.note === undefined || body.note === null ? null : body.note;
  if (note !== null && (typeof note !== 'string' || note.length > REPORT_NOTE_MAX)) {
    throw badRequest('invalid-note', `note must be text of at most ${REPORT_NOTE_MAX} characters.`);
  }
  await reportQuestion(c.env, c.get('userId'), c.req.param('questionId'), reason as ReportReason, note?.trim() || null, Date.now());
  return c.json({ reported: true });
});

export async function reportQuestion(env: Env, userId: string, questionId: string, reason: ReportReason, note: string | null, now: number) {
  const known = await env.DB.prepare('SELECT 1 FROM questions WHERE id = ?').bind(questionId).first();
  if (!known) throw new ApiError(404, 'unknown-question', 'No such question.');
  const earlier = await env.DB.prepare('SELECT id FROM question_reports WHERE question_id = ? AND user_id = ?')
    .bind(questionId, userId).first<{ id: string }>();
  if (earlier) {
    await env.DB.prepare('UPDATE question_reports SET reason = ?, note = ?, created_at = ? WHERE id = ?')
      .bind(reason, note, now, earlier.id).run();
    return;
  }
  const recent = await env.DB.prepare('SELECT COUNT(*) AS n FROM question_reports WHERE user_id = ? AND created_at > ?')
    .bind(userId, now - DAY_MS).first<{ n: number }>();
  if ((recent?.n ?? 0) >= REPORTS_PER_DAY) {
    throw new ApiError(429, 'too-many-reports', 'Thanks for all the reports. Try again tomorrow.');
  }
  await env.DB.prepare('INSERT INTO question_reports (id, question_id, user_id, reason, note, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(crypto.randomUUID(), questionId, userId, reason, note, now).run();
}
