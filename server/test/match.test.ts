import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';

import { AWAY_FORFEIT_MS } from '../src/match/shared';
import { call, Client, guest, open, peek, playOut, room, ticket, toBattle, type Account } from './live';

/** The host makes an invite code and the other player joins with it: both are in the match's draft. */
async function directMatch(host: Account, opponent: Account) {
  const created = await call('/v1/challenges', { body: {}, token: host.token });
  expect(created.status).toBe(201);
  const { challenge } = await created.json() as { challenge: { code: string } };
  const accepted = await call(`/v1/challenges/${challenge.code}/accept`, { method: 'POST', token: opponent.token });
  expect(accepted.status).toBe(200);
  return (await accepted.json() as { matchId: string }).matchId;
}

describe('live match (Phase 7)', () => {
  it('two players draft, ready up and play a full match; the result is saved once, XP only', async () => {
    const [hostAccount, guestAccount] = await Promise.all([guest(), guest()]);
    const matchId = await directMatch(hostAccount, guestAccount);
    const [a, b] = await Promise.all([Client.connect(matchId, hostAccount), Client.connect(matchId, guestAccount)]);
    const start = await toBattle(matchId, a, b);
    expect(start.draft!.categories.map((entry) => entry.categoryId)).toEqual(expect.arrayContaining(['science', 'history']));
    expect(start.draft!.categories).toHaveLength(5);
    expect(start.draft!.categories.some((entry) => entry.categoryId === 'music' || entry.categoryId === 'sports')).toBe(false);

    // Each player sees themselves on the left ('player') and the rival on the right.
    expect(a.state.battle!.player.name).toBe(hostAccount.username);
    expect(b.state.battle!.player.name).toBe(guestAccount.username);
    expect(b.state.battle!.opponent.name).toBe(hostAccount.username);

    await playOut(matchId, a, b);
    const end = await a.until((state) => state.result?.recorded === true);
    expect(end.battle!.outcome).toMatchObject({ winner: 'player', reason: 'knockout' });
    expect((await b.until((state) => state.result?.recorded === true)).battle!.outcome!.winner).toBe('opponent');

    for (const [account, won] of [[hostAccount, true], [guestAccount, false]] as const) {
      const matches = (await (await call('/v1/matches', { token: account.token })).json() as {
        matches: { matchId: string; mode: string; xp: number; coins: number; capsule: unknown; outcome: { winner: string | null } }[];
      }).matches;
      const record = matches.find((match) => match.matchId === matchId)!;
      expect(record).toMatchObject({ mode: 'friendly', coins: 0, capsule: null, outcome: { winner: won ? 'player' : 'opponent' } });
      expect(record.xp).toBeGreaterThan(0);
    }
    // More timers firing after the end grant nothing more.
    await Promise.all([room(matchId).advanceClock(1), room(matchId).advanceClock(1), room(matchId).advanceClock(1)]);
    const ledger = await env.DB.prepare('SELECT COUNT(*) AS n FROM reward_ledger WHERE match_id = ?').bind(matchId).first<{ n: number }>();
    expect(ledger!.n).toBe(2);
    const live = await (await call('/v1/live', { token: hostAccount.token })).json() as { matchId: string | null };
    expect(live.matchId).toBeNull();
    // A friendly match changes no rating (Phase 8).
    const ratings = await env.DB.prepare('SELECT COUNT(*) AS n FROM ratings WHERE user_id IN (?, ?)').bind(hostAccount.id, guestAccount.id).first<{ n: number }>();
    expect(ratings!.n).toBe(0);
  });

  it('never sends a seat the correct answer before its own answer is final, nor the rival\'s hidden choices', async () => {
    const [hostAccount, guestAccount] = await Promise.all([guest(), guest()]);
    const matchId = await directMatch(hostAccount, guestAccount);
    const [a, b] = await Promise.all([Client.connect(matchId, hostAccount), Client.connect(matchId, guestAccount)]);
    await a.until((state) => state.status === 'draft');
    a.send({ type: 'draft.ban', categoryId: 'music' });
    const locked = await b.until((state) => state.draft?.rivalLocked === true);
    expect(locked.draft!.rivalBan).toBeNull();
    b.send({ type: 'draft.ban', categoryId: 'sports' });
    expect((await b.until((state) => state.draft?.stage === 'pick')).draft!.rivalBan).toBe('music');

    a.send({ type: 'draft.pick', categoryId: 'science' });
    b.send({ type: 'draft.pick', categoryId: 'history' });
    await a.until((state) => state.status === 'vs');
    a.send({ type: 'ready' });
    b.send({ type: 'ready' });
    await a.until((state) => state.status === 'battle');

    const before = a.state.battle!.question!;
    expect(before.correctIndex).toBeNull();
    expect(before.options.every((option) => option.correct === null)).toBe(true);
    for (const message of [...a.messages, ...b.messages]) {
      if (message.type === 'state') expect(message.state.battle?.question?.status === 'answering' ? message.state.battle.question.correctIndex : null).toBeNull();
    }
    // A booster the rival armed on a question it is still answering stays hidden.
    const server = await peek(matchId);
    const seen = a.messages.length;
    b.send({ type: 'booster', questionKey: server.battle!.cursors.opponent.turn.key, boosterId: server.seats.opponent!.boosterIds[0] });
    await b.until((state) => state.battle!.player.usedBoosterIds.length === 1);
    const rivalView = await a.until(() => a.messages.length > seen);
    expect((await peek(matchId)).battle!.cursors.opponent.turn.booster).toBe(server.seats.opponent!.boosterIds[0]);
    expect(rivalView.battle!.opponent.usedBoosterIds).toEqual([]);

    a.send({ type: 'answer', questionKey: before.key, optionIndex: 0 });
    const after = await a.until((state) => state.battle?.question?.status === 'answered' || (state.battle?.question?.number ?? 1) > 1);
    expect(after.battle!.events.some((event) => event.side === 'player')).toBe(true);
  });

  it('a dropped player can reconnect and carry on; the rival sees them go and come back', async () => {
    const [hostAccount, guestAccount] = await Promise.all([guest(), guest()]);
    const matchId = await directMatch(hostAccount, guestAccount);
    const [a, b] = await Promise.all([Client.connect(matchId, hostAccount), Client.connect(matchId, guestAccount)]);
    await toBattle(matchId, a, b);
    b.close();
    expect((await a.until((state) => state.rivalAwaySince !== null)).rivalConnected).toBe(false);

    const again = await Client.connect(matchId, guestAccount);
    const resumed = await again.until((state) => state.status === 'battle');
    expect(resumed.battle!.player.name).toBe(guestAccount.username);
    await a.until((state) => state.rivalAwaySince === null && state.rivalConnected);
    const turn = (await peek(matchId)).battle!.cursors.opponent.turn;
    again.send({ type: 'answer', questionKey: turn.key, optionIndex: turn.question.correctIndex });
    await again.until((state) => !!state.battle?.events.some((event) => event.side === 'player'));
  });

  it('a player gone for 30 s loses by forfeit (and a forfeit pays nothing)', async () => {
    const [hostAccount, guestAccount] = await Promise.all([guest(), guest()]);
    const matchId = await directMatch(hostAccount, guestAccount);
    const [a, b] = await Promise.all([Client.connect(matchId, hostAccount), Client.connect(matchId, guestAccount)]);
    await toBattle(matchId, a, b);
    b.close();
    await a.until((state) => state.rivalAwaySince !== null);
    await room(matchId).advanceClock(AWAY_FORFEIT_MS - 2_000);
    expect((await peek(matchId)).status).toBe('battle');
    await room(matchId).advanceClock(3_000);
    const end = await a.until((state) => state.result?.recorded === true);
    expect(end.battle!.outcome).toMatchObject({ winner: 'player', reason: 'forfeit' });
    const xp = await env.DB.prepare('SELECT SUM(xp) AS xp FROM reward_ledger WHERE match_id = ?').bind(matchId).first<{ xp: number }>();
    expect(xp!.xp).toBe(0);
  });

  it('runs out the draft and VS timers for players who do not choose', async () => {
    const [hostAccount, guestAccount] = await Promise.all([guest(), guest()]);
    const matchId = await directMatch(hostAccount, guestAccount);
    const [a] = await Promise.all([Client.connect(matchId, hostAccount), Client.connect(matchId, guestAccount)]);
    await a.until((state) => state.status === 'draft');
    await room(matchId).advanceClock(10_500);
    const pick = await a.until((state) => state.draft?.stage === 'pick');
    expect(pick.draft!.myBan).not.toBeNull();
    await room(matchId).advanceClock(10_500);
    const vs = await a.until((state) => state.status === 'vs');
    expect(vs.vs!.categories).toHaveLength(5);
    await room(matchId).advanceClock(10_500);
    await a.until((state) => state.status === 'battle');
  });

  it('leaving during the draft calls the match off for both', async () => {
    const [hostAccount, guestAccount] = await Promise.all([guest(), guest()]);
    const matchId = await directMatch(hostAccount, guestAccount);
    const [a, b] = await Promise.all([Client.connect(matchId, hostAccount), Client.connect(matchId, guestAccount)]);
    await a.until((state) => state.status === 'draft');
    b.send({ type: 'leave' });
    expect((await a.until((state) => state.status === 'cancelled')).cancelReason).toBe('rival-left');
    expect((await b.until((state) => state.status === 'cancelled')).cancelReason).toBe('left');
  });

  it('only the two players, with a genuine ticket for this match, can connect', async () => {
    const [hostAccount, guestAccount, stranger] = await Promise.all([guest(), guest(), guest()]);
    const matchId = await directMatch(hostAccount, guestAccount);
    expect((await open(matchId, 'forged.ticket')).status).toBe(401);
    expect((await open(matchId, await ticket('another-match', hostAccount))).status).toBe(401);
    expect((await open(matchId, await ticket(matchId, stranger))).status).toBe(403);
  });
});
