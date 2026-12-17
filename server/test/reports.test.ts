import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';

import { REPORTS_PER_DAY } from '../src/questions/reports';
import { call, guest } from './live';

async function question(id: string) {
  await env.DB.prepare(`INSERT OR IGNORE INTO questions (id, category_id, level, prompt, answer, incorrect, source, batch, created_at)
    VALUES (?, 'science', 3, 'Which planet is known as the Red Planet?', 'Mars', '["Venus","Jupiter","Mercury"]', 'test', 'test', 0)`).bind(id).run();
}
const reportsOf = (userId: string) => env.DB.prepare('SELECT question_id, reason, note FROM question_reports WHERE user_id = ? ORDER BY question_id')
  .bind(userId).all<{ question_id: string; reason: string; note: string | null }>();

describe('Report question (POST /v1/questions/:id/report)', () => {
  it('stores a report with its reason and note; reporting the same question again replaces it', async () => {
    await question('REP-1');
    const me = await guest();
    const first = await call('/v1/questions/REP-1/report', { body: { reason: 'wrong-answer', note: '  It is Mars, but option B also says Mars.  ' }, token: me.token });
    expect(first.status).toBe(200);
    expect(await first.json()).toEqual({ reported: true });
    const again = await call('/v1/questions/REP-1/report', { body: { reason: 'two-right-answers' }, token: me.token });
    expect(again.status).toBe(200);
    expect((await reportsOf(me.id)).results).toEqual([{ question_id: 'REP-1', reason: 'two-right-answers', note: null }]);
  });

  it('rejects an unknown question, an unknown reason, a long note, and a missing sign-in', async () => {
    await question('REP-2');
    const me = await guest();
    const unknown = await call('/v1/questions/NOPE-1/report', { body: { reason: 'unclear' }, token: me.token });
    expect(unknown.status).toBe(404);
    expect(((await unknown.json()) as { error: { code: string } }).error.code).toBe('unknown-question');
    const reason = await call('/v1/questions/REP-2/report', { body: { reason: 'boring' }, token: me.token });
    expect(reason.status).toBe(400);
    const note = await call('/v1/questions/REP-2/report', { body: { reason: 'other', note: 'x'.repeat(281) }, token: me.token });
    expect(note.status).toBe(400);
    const anonymous = await call('/v1/questions/REP-2/report', { body: { reason: 'unclear' } });
    expect(anonymous.status).toBe(401);
    expect((await reportsOf(me.id)).results).toEqual([]);
  });

  it(`allows ${REPORTS_PER_DAY} new reports a day per player; changing an earlier report still works`, async () => {
    const me = await guest();
    const ids = Array.from({ length: REPORTS_PER_DAY + 1 }, (_, n) => `REP-DAY-${String(n).padStart(2, '0')}`);
    for (const id of ids) await question(id);
    for (const id of ids.slice(0, REPORTS_PER_DAY)) {
      expect((await call(`/v1/questions/${id}/report`, { body: { reason: 'unclear' }, token: me.token })).status).toBe(200);
    }
    const over = await call(`/v1/questions/${ids.at(-1)}/report`, { body: { reason: 'unclear' }, token: me.token });
    expect(over.status).toBe(429);
    expect((await call(`/v1/questions/${ids[0]}/report`, { body: { reason: 'out-of-date' }, token: me.token })).status).toBe(200);
    expect((await reportsOf(me.id)).results).toHaveLength(REPORTS_PER_DAY);
  });

  it('deleting the account keeps its reports, without the player', async () => {
    await question('REP-3');
    const me = await guest();
    await call('/v1/questions/REP-3/report', { body: { reason: 'out-of-date' }, token: me.token });
    expect((await call('/v1/me', { method: 'DELETE', token: me.token })).status).toBeLessThan(300);
    expect((await reportsOf(me.id)).results).toEqual([]);
    const kept = await env.DB.prepare("SELECT COUNT(*) AS n FROM question_reports WHERE question_id = 'REP-3' AND user_id IS NULL AND reason = 'out-of-date'").first<{ n: number }>();
    expect(kept!.n).toBe(1);
  });
});
