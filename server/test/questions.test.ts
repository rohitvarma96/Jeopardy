import { createScheduledController } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';

import type { Env } from '../src/env';
import worker from '../src/index';
import { answerKey, matchSlots, QUESTIONS, type CategoryId } from '../src/match/shared';
import { forgetOldSeenQuestions, pickMatchQuestions, recordSeenQuestions, SEEN_KEEP_DAYS } from '../src/questions/picker';
import { call, Client, guest, peek, playOut, toBattle } from './live';

/** Writes `perLevel` questions per level 1-40 for each category, ids `<prefix>-<category>-<level>-<n>`. */
async function seedBank(prefix: string, categories: readonly CategoryId[], perLevel = 1) {
  const insert = env.DB.prepare(`INSERT INTO questions (id, category_id, level, prompt, answer, incorrect, source, batch, created_at)
    VALUES (?, ?, ?, ?, ?, ?, 'test', 'test', 0)`);
  const rows = categories.flatMap((category) => Array.from({ length: 40 * perLevel }, (_, index) => {
    const level = 1 + Math.floor(index / perLevel);
    const id = `${prefix}-${category}-${level}-${index % perLevel}`;
    return insert.bind(id, category, level, `${prefix} question ${id}?`, `Answer ${id}`, JSON.stringify([`Not ${id} 1`, `Not ${id} 2`, `Not ${id} 3`]));
  }));
  for (let from = 0; from < rows.length; from += 100) await env.DB.batch(rows.slice(from, from + 100));
}

const FIVE: CategoryId[] = ['science', 'sports', 'history', 'literature', 'art'];

describe('question picking (docs/GAME_SCORING_AND_LEVELLING.md)', () => {
  it('takes 15 database questions along the ramp: each inside its slot band, no question or answer twice', async () => {
    await seedBank('RAMP', FIVE, 2);
    const me = await guest();
    for (const seed of [1, 2, 3]) {
      const questions = await pickMatchQuestions(env, seed, FIVE, [me.id]);
      const slots = matchSlots(seed, FIVE);
      expect(questions).toHaveLength(15);
      questions.forEach((question, index) => {
        expect(question.id.startsWith('RAMP-')).toBe(true);
        expect(question.categoryId).toBe(slots[index].categoryId);
        expect(question.level).toBeGreaterThanOrEqual(slots[index].minLevel);
        expect(question.level).toBeLessThanOrEqual(slots[index].maxLevel);
      });
      expect(new Set(questions.map((question) => question.id)).size).toBe(15);
      expect(new Set(questions.map((question) => answerKey(question.answer))).size).toBe(15);
    }
  });

  it("skips what either player has seen; then the nearest unseen level; then, nearest level first, what they saw longest ago", async () => {
    const [me, rival] = await Promise.all([guest(), guest()]);
    await seedBank('SEEN', ['geography', 'music', 'movies-tv', 'space', 'technology']);
    const categories: CategoryId[] = ['geography', 'music', 'movies-tv', 'space', 'technology'];
    const slots = matchSlots(5, categories);
    const firstGeography = slots.find((slot) => slot.categoryId === 'geography')!;
    // The rival has seen every Geography question in that slot's band: the pick moves to the nearest unseen level.
    const band = Array.from({ length: firstGeography.maxLevel - firstGeography.minLevel + 1 }, (_, n) => `SEEN-geography-${firstGeography.minLevel + n}-0`);
    await recordSeenQuestions(env, [{ userId: rival.id, questionIds: band }], 1_000);
    const picked = await pickMatchQuestions(env, 5, categories, [me.id, rival.id]);
    const question = picked[firstGeography.index];
    expect(band).not.toContain(question.id);
    // One level outside the band, on either side (a tie is broken at random).
    expect([firstGeography.minLevel - 1, firstGeography.maxLevel + 1]).toContain(question.level);

    // Seen everything in Music: a repeat keeps the ramp (in the slot's band), the longest-ago seen
    // there first. An even older question far off the band does not jump the queue.
    const firstMusic = slots.find((slot) => slot.categoryId === 'music')!;
    const music = Array.from({ length: 40 }, (_, n) => `SEEN-music-${n + 1}-0`);
    const oldestInBand = `SEEN-music-${firstMusic.maxLevel}-0`;
    await recordSeenQuestions(env, [{ userId: me.id, questionIds: music }], 5_000);
    await recordSeenQuestions(env, [{ userId: me.id, questionIds: [oldestInBand] }], 2_000);
    await recordSeenQuestions(env, [{ userId: me.id, questionIds: ['SEEN-music-40-0'] }], 1_000);
    expect(firstMusic.maxLevel).toBeLessThan(30);
    const again = await pickMatchQuestions(env, 5, categories, [me.id]);
    expect(again[firstMusic.index].id).toBe(oldestInBand);
  });

  it('an unreachable database falls back to the built-in questions', async () => {
    const down = { DB: { prepare() { throw new Error('D1 is down'); } } } as unknown as Env;
    const questions = await pickMatchQuestions(down, 11, FIVE, ['someone']);
    const local = new Set(QUESTIONS.map((question) => question.id));
    expect(questions).toHaveLength(15);
    expect(questions.every((question) => local.has(question.id) && FIVE.includes(question.categoryId))).toBe(true);
    expect(new Set(questions.map((question) => question.id)).size).toBe(15);
  });

  it('no picked question names the answer of another in the same match', async () => {
    const down = { DB: { prepare() { throw new Error('D1 is down'); } } } as unknown as Env;
    const words = (text: string) => ` ${text.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()} `;
    for (let seed = 1; seed <= 25; seed++) {
      const questions = await pickMatchQuestions(down, seed, ['geography', 'art', 'history', 'literature', 'science'], ['someone']);
      for (const asked of questions) {
        for (const other of questions) {
          if (other !== asked && words(other.answer).replace(/ /g, '').length > 3) expect(words(asked.prompt)).not.toContain(words(other.answer));
        }
      }
    }
  });

  it('remembers seen questions and refreshes the time when one is seen again', async () => {
    const me = await guest();
    await recordSeenQuestions(env, [{ userId: me.id, questionIds: ['X-1', 'X-2'] }], 100);
    await recordSeenQuestions(env, [{ userId: me.id, questionIds: ['X-2'] }], 200);
    const rows = await env.DB.prepare('SELECT question_id, seen_at FROM question_seen WHERE user_id = ? ORDER BY question_id').bind(me.id).all();
    expect(rows.results).toEqual([{ question_id: 'X-1', seen_at: 100 }, { question_id: 'X-2', seen_at: 200 }]);
  });

  it('a live match plays the picked questions and remembers what each player reached', async () => {
    await seedBank('LIVE', ['science', 'sports', 'history', 'movies-tv', 'space', 'technology', 'geography', 'music', 'literature', 'art']);
    const [host, joiner] = await Promise.all([guest(), guest()]);
    const created = await call('/v1/challenges', { body: {}, token: host.token });
    const { challenge } = await created.json() as { challenge: { code: string } };
    const accepted = await call(`/v1/challenges/${challenge.code}/accept`, { method: 'POST', token: joiner.token });
    const { matchId } = await accepted.json() as { matchId: string };
    const [a, b] = await Promise.all([Client.connect(matchId, host), Client.connect(matchId, joiner)]);
    await toBattle(matchId, a, b);
    const state = await peek(matchId);
    const ids = state.battle!.questions.map((question) => question.id);
    expect(ids).toHaveLength(15);
    expect(ids.every((id) => id.startsWith('LIVE-') || id.startsWith('RAMP-') || id.startsWith('SEEN-'))).toBe(true);
    // The phone sees the question, never its answer before answering.
    expect(a.state.battle!.question!.prompt).toBe(state.battle!.questions[0].prompt);
    expect(a.state.battle!.question!.correctIndex).toBeNull();
    expect(a.state.battle!.question!.difficulty).toBe('Novice');

    await playOut(matchId, a, b);
    await a.until((view) => view.result?.recorded === true);
    const finished = await peek(matchId);
    for (const [account, seat] of [[host, 'player'], [joiner, 'opponent']] as const) {
      const reached = finished.battle!.cursors[seat].index + 1;
      const seen = await env.DB.prepare('SELECT question_id FROM question_seen WHERE user_id = ?').bind(account.id).all<{ question_id: string }>();
      expect(seen.results.map((row) => row.question_id).sort()).toEqual(ids.slice(0, reached).sort());
    }
  });

  it('the daily job forgets seen questions older than 180 days and keeps the rest', async () => {
    const day = 24 * 60 * 60 * 1000;
    const now = 1_000 * day;
    const me = await guest();
    await recordSeenQuestions(env, [{ userId: me.id, questionIds: ['AGE-old', 'AGE-again'] }], now - 181 * day);
    await recordSeenQuestions(env, [{ userId: me.id, questionIds: ['AGE-recent'] }], now - 179 * day);
    await recordSeenQuestions(env, [{ userId: me.id, questionIds: ['AGE-again'] }], now - day); // seen again lately: kept
    await worker.scheduled(createScheduledController({ scheduledTime: now, cron: '17 3 * * *' }), env);
    const left = await env.DB.prepare('SELECT question_id FROM question_seen WHERE user_id = ? ORDER BY question_id').bind(me.id).all<{ question_id: string }>();
    expect(left.results.map((row) => row.question_id)).toEqual(['AGE-again', 'AGE-recent']);
    expect(SEEN_KEEP_DAYS).toBe(180);
  });

  it('a large backlog is forgotten in chunks', async () => {
    const me = await guest();
    const ids = Array.from({ length: 5_200 }, (_, n) => `BULK-${n}`);
    for (let from = 0; from < ids.length; from += 1_000) await recordSeenQuestions(env, [{ userId: me.id, questionIds: ids.slice(from, from + 1_000) }], 3);
    expect(await forgetOldSeenQuestions(env, 200 * 24 * 60 * 60 * 1000)).toBeGreaterThanOrEqual(5_200);
    const left = await env.DB.prepare('SELECT COUNT(*) AS n FROM question_seen WHERE user_id = ?').bind(me.id).first<{ n: number }>();
    expect(left!.n).toBe(0);
  });

  it('question_seen is stored once: keyed by player and question, without a hidden row id', async () => {
    const table = await env.DB.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'question_seen'").first<{ sql: string }>();
    expect(table!.sql).toMatch(/WITHOUT ROWID/i);
    const indexes = await env.DB.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'index' AND tbl_name = 'question_seen'").first<{ n: number }>();
    expect(indexes!.n).toBe(0);
  });

  it('deleting an account deletes its seen-question history', async () => {
    const me = await guest();
    await recordSeenQuestions(env, [{ userId: me.id, questionIds: ['GONE-1'] }], 1);
    const deleted = await call('/v1/me', { method: 'DELETE', token: me.token });
    expect(deleted.status).toBeLessThan(300);
    const left = await env.DB.prepare('SELECT COUNT(*) AS n FROM question_seen WHERE user_id = ?').bind(me.id).first<{ n: number }>();
    expect(left!.n).toBe(0);
  });
});
