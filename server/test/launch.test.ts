import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';

import { FAST_ANSWER_MS } from '../src/match/room';
import { RATE_LIMITS } from '../src/rate-limit';
import { call, Client, guest, peek, room, toBattle, worker } from './live';

/** A new guest account, as if from the network address `address`. */
const guestFrom = (address: string) => worker.fetch('https://api.test/v1/auth/guest', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': address },
  body: JSON.stringify({ installSecret: crypto.randomUUID() + crypto.randomUUID() }),
});

/** The limits count per clock minute: start a burst with at least 10 s of the minute left. */
async function freshWindow() {
  const into = Date.now() % 60_000;
  if (into > 50_000) await new Promise((resolve) => setTimeout(resolve, 60_000 - into + 50));
}

describe('request limits (src/rate-limit.ts)', () => {
  it(`allows ${RATE_LIMITS.SIGN_IN_LIMITER} sign-ins a minute from one network address, then answers 429`, { timeout: 30_000 }, async () => {
    await freshWindow();
    const address = `198.51.100.${Math.floor(Math.random() * 200) + 1}`;
    for (let n = 0; n < RATE_LIMITS.SIGN_IN_LIMITER; n++) expect((await guestFrom(address)).status).toBeLessThan(300);
    const refused = await guestFrom(address);
    expect(refused.status).toBe(429);
    expect(refused.headers.get('Retry-After')).toBe('60');
    expect(((await refused.json()) as { error: { code: string } }).error.code).toBe('rate-limited');
    // Another address is counted separately.
    expect((await guestFrom(`203.0.113.${Math.floor(Math.random() * 200) + 1}`)).status).toBeLessThan(300);
  });

  it(`allows each player ${RATE_LIMITS.PLAYER_LIMITER} signed-in requests a minute`, { timeout: 30_000 }, async () => {
    const [busy, other] = await Promise.all([guest(), guest()]);
    await freshWindow();
    const statuses: number[] = [];
    for (let n = 0; n <= RATE_LIMITS.PLAYER_LIMITER; n++) statuses.push((await call('/v1/me', { token: busy.token })).status);
    expect(statuses.filter((status) => status === 200).length).toBe(RATE_LIMITS.PLAYER_LIMITER);
    expect(statuses.at(-1)).toBe(429);
    expect((await call('/v1/me', { token: other.token })).status).toBe(200);
  });

  it('/v1/config reports the live-match protocol the app was built for', async () => {
    const config = await (await call('/v1/config')).json() as { protocolVersion: number };
    const { MATCH_PROTOCOL_VERSION } = await import('../src/match/shared');
    expect(config.protocolVersion).toBe(MATCH_PROTOCOL_VERSION);
  });
});

describe('implausibly fast answers (src/match/room.ts)', () => {
  it(`flags a correct answer back within ${FAST_ANSWER_MS} ms of its question, and records the count with the match`, async () => {
    const [quick, steady] = await Promise.all([guest(), guest()]);
    const created = await call('/v1/challenges', { body: {}, token: quick.token });
    const { challenge } = await created.json() as { challenge: { code: string } };
    const accepted = await call(`/v1/challenges/${challenge.code}/accept`, { method: 'POST', token: steady.token });
    const { matchId } = await accepted.json() as { matchId: string };
    const [a, b] = await Promise.all([Client.connect(matchId, quick), Client.connect(matchId, steady)]);
    const state = await toBattle(matchId, a, b);

    // The host answers question 1 at once, correctly.
    const first = state.battle!.cursors.player.turn;
    a.send({ type: 'answer', questionKey: first.key, optionIndex: first.question.correctIndex });
    await a.until((view) => view.battle?.question?.status === 'answered');
    // The guest answers it correctly too, but only after reading for a while.
    await room(matchId).advanceClock(FAST_ANSWER_MS + 200);
    const theirs = (await peek(matchId)).battle!.cursors.opponent.turn;
    b.send({ type: 'answer', questionKey: theirs.key, optionIndex: theirs.question.correctIndex });
    await b.until((view) => view.battle?.question?.status === 'answered');

    expect((await peek(matchId)).fastAnswers).toEqual({ player: 1, opponent: 0 });
    b.send({ type: 'forfeit' });
    await a.until((view) => view.result?.recorded === true);
    const rows = await env.DB.prepare('SELECT user_id, fast_answers FROM match_players WHERE match_id = ? ORDER BY seat')
      .bind(matchId).all<{ user_id: string; fast_answers: number }>();
    expect(rows.results).toEqual([{ user_id: steady.id, fast_answers: 0 }, { user_id: quick.id, fast_answers: 1 }]);
    a.close();
    b.close();
  });
});
