import { runInDurableObject } from 'cloudflare:test';
import { env, exports } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';

import type { Room } from '../src/match/room';
import { AWAY_FORFEIT_MS, type ClientMessage, type SeatSnapshot, type ServerMessage } from '../src/match/shared';

const worker = (exports as unknown as { default: Fetcher }).default;

function call(path: string, init: { method?: string; body?: unknown; token?: string } = {}) {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (init.token) headers.Authorization = `Bearer ${init.token}`;
  return worker.fetch(`https://api.test${path}`, {
    method: init.method ?? (init.body === undefined ? 'GET' : 'POST'), headers,
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
}

type Account = { id: string; username: string; token: string };
async function guest(): Promise<Account> {
  const response = await call('/v1/auth/guest', { body: { installSecret: crypto.randomUUID() + crypto.randomUUID() } });
  const session = await response.json() as { user: { id: string; username: string }; accessToken: string };
  return { id: session.user.id, username: session.user.username, token: session.accessToken };
}

/** The host makes an invite code and the other player joins with it: both are in the match's draft. */
async function directMatch(host: Account, opponent: Account) {
  const created = await call('/v1/challenges', { body: {}, token: host.token });
  expect(created.status).toBe(201);
  const { challenge } = await created.json() as { challenge: { code: string } };
  const accepted = await call(`/v1/challenges/${challenge.code}/accept`, { method: 'POST', token: opponent.token });
  expect(accepted.status).toBe(200);
  return (await accepted.json() as { matchId: string }).matchId;
}

const room = (matchId: string) => env.MATCH_ROOM.get(env.MATCH_ROOM.idFromName(matchId));
/** The room's full server state (answers included): only tests may look. */
const peek = (matchId: string) => runInDurableObject(room(matchId), async (_instance, state) => (await state.storage.get<Room>('room'))!);

async function ticket(matchId: string, account: Account) {
  const response = await call(`/v1/matches/${matchId}/ticket`, { method: 'POST', token: account.token });
  return (await response.json() as { ticket: string }).ticket;
}

function open(matchId: string, ticketValue: string) {
  return worker.fetch(`https://api.test/ws/matches/${matchId}?ticket=${encodeURIComponent(ticketValue)}`, { headers: { Upgrade: 'websocket' } });
}

/** A player's app: one WebSocket, every message it received, and a way to wait for a state. */
class Client {
  readonly messages: ServerMessage[] = [];
  private waiters: (() => void)[] = [];

  private constructor(readonly socket: WebSocket) {
    socket.addEventListener('message', (event) => {
      this.messages.push(JSON.parse(event.data as string) as ServerMessage);
      for (const wake of this.waiters.splice(0)) wake();
    });
  }

  static async connect(matchId: string, account: Account) {
    const response = await open(matchId, await ticket(matchId, account));
    expect(response.status).toBe(101);
    const socket = response.webSocket!;
    socket.accept();
    return new Client(socket);
  }

  send(message: ClientMessage) {
    this.socket.send(JSON.stringify(message));
  }

  get state(): SeatSnapshot {
    const last = [...this.messages].reverse().find((message) => message.type === 'state');
    if (!last || last.type !== 'state') throw new Error('No state yet.');
    return last.state;
  }

  async until(test: (state: SeatSnapshot) => boolean, timeoutMs = 3_000): Promise<SeatSnapshot> {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      const found = this.messages.some((message) => message.type === 'state') && test(this.state) ? this.state : null;
      if (found) return found;
      if (Date.now() > deadline) throw new Error(`Timed out waiting; last status ${this.messages.length ? this.state.status : 'none'}.`);
      await new Promise<void>((resolve) => {
        this.waiters.push(resolve);
        setTimeout(resolve, 50);
      });
    }
  }

  errors() {
    return this.messages.filter((message) => message.type === 'error');
  }

  close() {
    this.socket.close(1000, 'bye');
  }
}

/** Both players draft (different bans and picks) and say ready: the battle is running. */
async function toBattle(matchId: string, a: Client, b: Client) {
  await a.until((state) => state.status === 'draft');
  a.send({ type: 'draft.ban', categoryId: 'music' });
  b.send({ type: 'draft.ban', categoryId: 'sports' });
  await a.until((state) => state.draft?.stage === 'pick');
  a.send({ type: 'draft.pick', categoryId: 'science' });
  b.send({ type: 'draft.pick', categoryId: 'history' });
  await a.until((state) => state.status === 'vs');
  a.send({ type: 'ready' });
  b.send({ type: 'ready' });
  await a.until((state) => state.status === 'battle');
  await b.until((state) => state.status === 'battle');
  return peek(matchId);
}

/** Plays until the end: the first seat always right, the second always wrong. */
async function playOut(matchId: string, a: Client, b: Client) {
  for (let guard = 0; guard < 80; guard++) {
    const state = await peek(matchId);
    if (state.status !== 'battle' || !state.battle) return state;
    let acted = false;
    for (const [seat, client] of [['player', a], ['opponent', b]] as const) {
      const turn = state.battle.cursors[seat].turn;
      if (turn.status !== 'answering') continue;
      const optionIndex = seat === 'player' ? turn.question.correctIndex : (turn.question.correctIndex + 1) % turn.question.options.length;
      client.send({ type: 'answer', questionKey: turn.key, optionIndex });
      await client.until((view) => view.status !== 'battle' || !!view.battle?.events.some((event) => event.key === turn.key && event.side === 'player'));
      acted = true;
    }
    // Let the next questions open.
    if (!acted) await room(matchId).advanceClock(600);
  }
  throw new Error('The match did not end.');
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
