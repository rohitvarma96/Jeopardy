import { runInDurableObject } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';

import { NO_SHOW_MS, QUEUE_STALE_MS, type PlayerCard, type QueueStatus } from '../src/match/shared';
import { botCard } from '../src/matchmaking/bots';
import { MAX_LEVEL_GAP, pairUp, REMATCH_AFTER_MS, type Matchmaker, type Seeker } from '../src/matchmaking/matchmaker';
import { call, Client, guest, peek, playOut, room, toBattle, type Account } from './live';

const queue = () => env.MATCHMAKER.get(env.MATCHMAKER.idFromName('open'));

/** Every test starts with an empty queue on the real clock. */
beforeEach(async () => {
  await runInDurableObject(queue(), async (instance: Matchmaker, state) => {
    await state.storage.deleteAll();
    Object.assign(instance, { queue: null, skew: 0 });
  });
});

async function seek(account: Account) {
  const response = await call('/v1/queue', { method: 'POST', token: account.token });
  expect(response.status).toBe(200);
  return response.json() as Promise<QueueStatus>;
}

const card = (userId: string, level: number): PlayerCard => ({
  userId, name: userId, avatarId: 'initials', level, fighterId: 'arcane', boosterIds: ['50-50', 'extra-time', 'mind-shield'],
});
const seeker = (userId: string, level: number, joinedAt: number): Seeker => ({ card: card(userId, level), joinedAt, lastSeen: joinedAt, botAt: joinedAt + 20_000 });
const ids = (pairs: [Seeker, Seeker][]) => pairs.map(([a, b]) => [a.card.userId, b.card.userId]);

describe('pairing rules (Phase 9)', () => {
  it('pairs the oldest searcher first, with the closest level inside both windows', () => {
    const now = 100_000;
    const pairs = pairUp([seeker('c', 7, now), seeker('a', 5, now - 3_000), seeker('b', 9, now - 1_000), seeker('d', 6, now)], now);
    expect(ids(pairs)).toEqual([['a', 'd'], ['b', 'c']]);
  });

  it('pairs players at most five levels apart, however long they have waited', () => {
    const now = 100_000;
    expect(MAX_LEVEL_GAP).toBe(5);
    expect(ids(pairUp([seeker('low', 1, now), seeker('high', 1 + MAX_LEVEL_GAP, now)], now))).toEqual([['low', 'high']]);
    expect(pairUp([seeker('low', 1, now), seeker('high', 2 + MAX_LEVEL_GAP, now)], now)).toEqual([]);
    // The gap never widens: a long wait ends in a bot, not a mismatched rival.
    expect(pairUp([seeker('low', 1, now - 60_000), seeker('high', 2 + MAX_LEVEL_GAP, now - 60_000)], now)).toEqual([]);
  });

  it('avoids an immediate rematch until both have waited, and never pairs players who blocked each other', () => {
    const now = 100_000;
    const recent = { a: { rival: 'b', at: now - 5_000 }, b: { rival: 'a', at: now - 5_000 } };
    expect(pairUp([seeker('a', 1, now - 1_000), seeker('b', 1, now)], now, recent)).toEqual([]);
    expect(ids(pairUp([seeker('a', 1, now - REMATCH_AFTER_MS), seeker('b', 1, now - REMATCH_AFTER_MS)], now, recent))).toEqual([['a', 'b']]);
    expect(pairUp([seeker('a', 1, now - 60_000), seeker('b', 1, now - 60_000)], now, {}, new Set(['a|b']))).toEqual([]);
  });

  it('a bot rival looks like a player near your level, with a valid Brawler and loadout', () => {
    for (let index = 0; index < 50; index++) {
      const bot = botCard(card('me', 4));
      expect(bot.name).not.toBe('me');
      expect(Math.abs(bot.level - 4)).toBeLessThanOrEqual(1);
      expect(new Set(bot.boosterIds).size).toBe(3);
      expect(bot.boosterIds).not.toContain('second-chance');
    }
  });
});

describe('open challenge queue (Phase 9)', () => {
  it('pairs two searching players into one open match; each hears about it once', async () => {
    const [ada, ben] = await Promise.all([guest(), guest()]);
    expect(await seek(ada)).toMatchObject({ status: 'searching' });
    const found = await seek(ben);
    expect(found.status).toBe('matched');
    const matchId = (found as { matchId: string }).matchId;
    expect(await seek(ada)).toEqual({ status: 'matched', matchId });
    // Handed over once: the next search is a new one.
    expect(await seek(ada)).toMatchObject({ status: 'searching' });
    expect((await call('/v1/queue', { method: 'DELETE', token: ada.token })).status).toBe(200);
    expect((await queue().peek()).waiting).toEqual([]);

    const state = await peek(matchId);
    expect(state).toMatchObject({ mode: 'open', status: 'draft', bot: null });
    expect([state.seats.player.userId, state.seats.opponent!.userId].sort()).toEqual([ada.id, ben.id].sort());
    for (const account of [ada, ben]) {
      expect(await (await call('/v1/live', { token: account.token })).json()).toEqual({ matchId });
    }
  });

  it('an open match between players pays full rewards: XP, coins and a chest', async () => {
    const [ada, ben] = await Promise.all([guest(), guest()]);
    await seek(ada);
    const { matchId } = await seek(ben) as { matchId: string };
    const first = (await peek(matchId)).seats.player.userId === ada.id ? ada : ben;
    const second = first === ada ? ben : ada;
    const [a, b] = await Promise.all([Client.connect(matchId, first), Client.connect(matchId, second)]);
    await toBattle(matchId, a, b);
    await playOut(matchId, a, b);
    expect((await a.until((state) => state.result?.recorded === true)).mode).toBe('open');
    const matches = (await (await call('/v1/matches', { token: first.token })).json() as {
      matches: { matchId: string; mode: string; coins: number; capsule: unknown }[];
    }).matches;
    const record = matches.find((match) => match.matchId === matchId)!;
    expect(record.mode).toBe('open');
    expect(record.coins).toBeGreaterThan(0);
    expect(record.capsule).not.toBeNull();
  });

  it('a player nobody suits gets a bot after 15-25 s, who drafts, readies and plays like a person', async () => {
    const ada = await guest();
    expect(await seek(ada)).toMatchObject({ status: 'searching' });
    await queue().advanceClock(14_000);
    expect(await seek(ada)).toMatchObject({ status: 'searching' });
    await queue().advanceClock(11_001);
    const found = await seek(ada);
    expect(found.status).toBe('matched');
    const matchId = (found as { matchId: string }).matchId;
    const state = await peek(matchId);
    expect(state).toMatchObject({ mode: 'open', status: 'draft', bot: 'opponent' });
    expect(state.seats.player.userId).toBe(ada.id);

    const a = await Client.connect(matchId, ada);
    const view = await a.until((snapshot) => snapshot.status === 'draft');
    // Nothing tells the player their rival is a bot.
    expect(view.rivalConnected).toBe(true);
    expect(view.rival!.userId).not.toMatch(/bot/i);
    await room(matchId).advanceClock(5_200);
    expect((await a.until((snapshot) => snapshot.draft?.rivalLocked === true)).draft!.stage).toBe('ban');
    a.send({ type: 'draft.ban', categoryId: 'music' });
    await a.until((snapshot) => snapshot.draft?.stage === 'pick');
    await room(matchId).advanceClock(5_200);
    await a.until((snapshot) => snapshot.draft?.rivalLocked === true);
    a.send({ type: 'draft.pick', categoryId: 'science' });
    expect((await a.until((snapshot) => snapshot.status === 'vs')).vs!.rivalReady).toBe(true);
    a.send({ type: 'ready' });
    await a.until((snapshot) => snapshot.status === 'battle');
    expect((await peek(matchId)).battle!.control).toBe('ai');

    // The player answers every question right; the engine answers for the bot.
    for (let guard = 0; guard < 400; guard++) {
      const live = await peek(matchId);
      if (live.status !== 'battle' || !live.battle) break;
      const turn = live.battle.cursors.player.turn;
      if (turn.status === 'answering') {
        a.send({ type: 'answer', questionKey: turn.key, optionIndex: turn.question.correctIndex });
        await a.until((snapshot) => snapshot.status !== 'battle' || !!snapshot.battle?.events.some((event) => event.key === turn.key && event.side === 'player'));
      } else await room(matchId).advanceClock(2_000);
    }
    await a.until((snapshot) => snapshot.result?.recorded === true);
    const seats = await env.DB.prepare('SELECT seat, user_id, is_bot FROM match_players WHERE match_id = ? ORDER BY seat').bind(matchId)
      .all<{ seat: string; user_id: string | null; is_bot: number }>();
    expect(seats.results).toEqual([{ seat: 'opponent', user_id: null, is_bot: 1 }, { seat: 'player', user_id: ada.id, is_bot: 0 }]);
    const ledger = await env.DB.prepare('SELECT COUNT(*) AS n FROM reward_ledger WHERE match_id = ?').bind(matchId).first<{ n: number }>();
    expect(ledger!.n).toBe(1);
    expect(await (await call('/v1/live', { token: ada.token })).json()).toEqual({ matchId: null });
  });

  it('a matched player who never connects calls the match off, and the other can search again', async () => {
    const [ada, ben] = await Promise.all([guest(), guest()]);
    await seek(ada);
    const { matchId } = await seek(ben) as { matchId: string };
    const b = await Client.connect(matchId, ben);
    await b.until((snapshot) => snapshot.status === 'draft');
    await room(matchId).advanceClock(NO_SHOW_MS);
    expect((await b.until((snapshot) => snapshot.status === 'cancelled')).cancelReason).toBe('rival-left');
    expect(await (await call('/v1/live', { token: ben.token })).json()).toEqual({ matchId: null });
    expect(await (await call('/v1/live', { token: ada.token })).json()).toEqual({ matchId: null });
    expect(await seek(ben)).toMatchObject({ status: 'searching' });
  });

  it('a player who stops asking leaves the queue', async () => {
    const [ada, ben] = await Promise.all([guest(), guest()]);
    await seek(ada);
    await queue().advanceClock(QUEUE_STALE_MS + 1);
    expect(await seek(ben)).toMatchObject({ status: 'searching' });
    expect((await queue().peek()).waiting.map((entry) => entry.card.userId)).toEqual([ben.id]);
  });

  it('needs a signed-in player', async () => {
    expect((await call('/v1/queue', { method: 'POST' })).status).toBe(401);
  });
});
