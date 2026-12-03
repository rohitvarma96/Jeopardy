import { env, exports } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';

import type { ChallengeInvite, HubMessage, SeatSnapshot, ServerMessage } from '../src/match/shared';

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
async function guest(name?: string): Promise<Account> {
  const response = await call('/v1/auth/guest', { body: { installSecret: crypto.randomUUID() + crypto.randomUUID() } });
  const session = await response.json() as { user: { id: string; username: string }; accessToken: string };
  const account = { id: session.user.id, username: session.user.username, token: session.accessToken };
  await call('/v1/me', { token: account.token }); // the app loads its progression on launch
  if (name) {
    const renamed = await call('/v1/me', { method: 'PUT', body: { username: name }, token: account.token });
    expect(renamed.status).toBe(200);
    account.username = name;
  }
  return account;
}

const room = (matchId: string) => env.MATCH_ROOM.get(env.MATCH_ROOM.idFromName(matchId));
const unique = () => crypto.randomUUID().replace(/-/g, '').slice(0, 6);

/** A socket (match or hub) and everything it received. */
class Socket<T extends { type: string }> {
  readonly messages: T[] = [];
  private constructor(readonly socket: WebSocket) {
    socket.addEventListener('message', (event) => this.messages.push(JSON.parse(event.data as string) as T));
  }

  static async open<T extends { type: string }>(path: string) {
    const response = await worker.fetch(`https://api.test${path}`, { headers: { Upgrade: 'websocket' } });
    expect(response.status).toBe(101);
    response.webSocket!.accept();
    return new Socket<T>(response.webSocket!);
  }

  async until(test: (message: T) => boolean, timeoutMs = 3_000) {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      const found = this.messages.find(test);
      if (found) return found;
      if (Date.now() > deadline) throw new Error(`Timed out; got ${JSON.stringify(this.messages.map((message) => message.type))}`);
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
  }

  close() {
    this.socket.close(1000, 'bye');
  }
}

async function hub(account: Account) {
  const { ticket } = await (await call('/v1/hub/ticket', { method: 'POST', token: account.token })).json() as { ticket: string };
  return Socket.open<HubMessage>(`/ws/hub?ticket=${encodeURIComponent(ticket)}`);
}

async function matchSocket(account: Account, matchId: string) {
  const { ticket } = await (await call(`/v1/matches/${matchId}/ticket`, { method: 'POST', token: account.token })).json() as { ticket: string };
  return Socket.open<ServerMessage>(`/ws/matches/${matchId}?ticket=${encodeURIComponent(ticket)}`);
}

const state = (test: (snapshot: SeatSnapshot) => boolean) => (message: ServerMessage) => message.type === 'state' && test(message.state);

async function challenge(from: Account, toUserId?: string) {
  const response = await call('/v1/challenges', { body: toUserId ? { toUserId } : {}, token: from.token });
  return { status: response.status, body: await response.json() as {
    challenge: { id: string; code: string | null; matchId: string; expiresAt: number; link: string | null }; error?: { code: string; message: string };
  } };
}

const accept = (account: Account, ref: string) => call(`/v1/challenges/${ref}/accept`, { method: 'POST', token: account.token });
const statusOf = async (id: string) => (await env.DB.prepare('SELECT status FROM challenges WHERE id = ?').bind(id).first<{ status: string }>())!.status;

describe('invite codes (Phase 8)', () => {
  it('a code makes a waiting match that one friend can join once; the draft opens for both', async () => {
    const [host, friend, third] = await Promise.all([guest(), guest(), guest()]);
    const created = await challenge(host);
    expect(created.status).toBe(201);
    const { code, matchId, link } = created.body.challenge;
    expect(code).toMatch(/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/);
    expect(link).toBe(`https://api.test/c/${code}`);

    const hostSocket = await matchSocket(host, matchId);
    const waiting = await hostSocket.until(state((snapshot) => snapshot.status === 'waiting'));
    expect(waiting.type === 'state' && waiting.state.code).toBe(code);

    expect((await accept(host, code!)).status).toBe(409);
    const joined = await accept(friend, code!.toLowerCase());
    expect(joined.status).toBe(200);
    expect(await joined.json()).toEqual({ matchId });
    await hostSocket.until(state((snapshot) => snapshot.status === 'draft' && snapshot.rival?.userId === friend.id));
    // Single use.
    expect((await accept(third, code!)).status).toBe(410);
    expect((await accept(third, 'ZZZZZZ')).status).toBe(404);
  });

  it('a code runs out after 10 minutes', async () => {
    const [host, friend] = await Promise.all([guest(), guest()]);
    const { id, code, matchId } = (await challenge(host)).body.challenge;
    const hostSocket = await matchSocket(host, matchId);
    await room(matchId).advanceClock(10 * 60_000 + 1_000);
    const ended = await hostSocket.until(state((snapshot) => snapshot.status === 'cancelled'));
    expect(ended.type === 'state' && ended.state.cancelReason).toBe('expired');
    expect(await statusOf(id)).toBe('expired');
    expect((await accept(friend, code!)).status).toBe(410);
  });

  it('a new invite withdraws the previous one', async () => {
    const host = await guest();
    const first = (await challenge(host)).body.challenge;
    await challenge(host);
    expect(await statusOf(first.id)).toBe('cancelled');
  });

  it('the invite link opens the app at the challenge', async () => {
    const page = await call('/c/k7qx2m');
    expect(page.status).toBe(200);
    const html = await page.text();
    expect(html).toContain('brainbrawl://challenge/K7QX2M');
    expect(html).toContain('K7QX2M');
    expect((await call('/c/not-a-code<script>')).status).toBe(404);
  });
});

describe('direct challenges and the player hub (Phase 8)', () => {
  it('reaches an online player at once; accepting puts both in the draft', async () => {
    const [host, friend] = await Promise.all([guest(), guest()]);
    expect((await challenge(host, friend.id)).body.error?.code).toBe('player-offline');

    const friendHub = await hub(friend);
    const sent = await challenge(host, friend.id);
    expect(sent.status).toBe(201);
    expect(sent.body.challenge.code).toBeNull();
    const delivered = await friendHub.until((message) => message.type === 'invite');
    const invite = (delivered as { invite: ChallengeInvite }).invite;
    expect(invite).toMatchObject({ id: sent.body.challenge.id, matchId: sent.body.challenge.matchId, from: { userId: host.id, name: host.username } });

    const incoming = await (await call('/v1/challenges/incoming', { token: friend.token })).json() as { invites: ChallengeInvite[] };
    expect(incoming.invites.map((entry) => entry.id)).toEqual([invite.id]);

    const hostSocket = await matchSocket(host, invite.matchId);
    const waiting = await hostSocket.until(state((snapshot) => snapshot.status === 'waiting'));
    expect(waiting.type === 'state' && waiting.state.invitee).toBe(friend.username);
    expect((await accept(friend, invite.id)).status).toBe(200);
    await hostSocket.until(state((snapshot) => snapshot.status === 'draft'));
    await friendHub.until((message) => message.type === 'invite.closed');
  });

  it('a hub that connects later still gets the challenges waiting for it', async () => {
    const [host, friend] = await Promise.all([guest(), guest()]);
    const first = await hub(friend);
    const sent = (await challenge(host, friend.id)).body.challenge;
    const second = await hub(friend);
    await second.until((message) => message.type === 'invite' && message.invite.id === sent.id);
    first.close();
  });

  it('declining, withdrawing and running out each close the invite for both', async () => {
    const [host, friend] = await Promise.all([guest(), guest()]);
    const friendHub = await hub(friend);

    const declined = (await challenge(host, friend.id)).body.challenge;
    const hostSocket = await matchSocket(host, declined.matchId);
    expect((await call(`/v1/challenges/${declined.id}/decline`, { method: 'POST', token: host.token })).status).toBe(404);
    expect(await (await call(`/v1/challenges/${declined.id}/decline`, { method: 'POST', token: friend.token })).json()).toEqual({ closed: true });
    const off = await hostSocket.until(state((snapshot) => snapshot.status === 'cancelled'));
    expect(off.type === 'state' && off.state.cancelReason).toBe('declined');
    expect(await statusOf(declined.id)).toBe('declined');
    await friendHub.until((message) => message.type === 'invite.closed' && message.id === declined.id);

    const withdrawn = (await challenge(host, friend.id)).body.challenge;
    expect(await (await call(`/v1/challenges/${withdrawn.id}/cancel`, { method: 'POST', token: host.token })).json()).toEqual({ closed: true });
    await friendHub.until((message) => message.type === 'invite.closed' && message.id === withdrawn.id);
    expect((await accept(friend, withdrawn.id)).status).toBe(410);

    const timedOut = (await challenge(host, friend.id)).body.challenge;
    await room(timedOut.matchId).advanceClock(61_000);
    await friendHub.until((message) => message.type === 'invite.closed' && message.id === timedOut.id);
    expect(await statusOf(timedOut.id)).toBe('expired');
  });

  it('a player who turned challenges off, or blocked the challenger, cannot be challenged', async () => {
    const [host, friend] = await Promise.all([guest(), guest()]);
    await hub(friend);
    await call('/v1/me', { method: 'PUT', body: { allowChallenges: false }, token: friend.token });
    expect((await challenge(host, friend.id)).body.error?.code).toBe('challenges-off');
    await call('/v1/me', { method: 'PUT', body: { allowChallenges: true }, token: friend.token });
    expect((await challenge(host, friend.id)).status).toBe(201);
    expect((await call(`/v1/players/${host.id}/block`, { method: 'POST', token: friend.token })).status).toBe(200);
    expect((await challenge(host, friend.id)).body.error?.code).toBe('player-not-found');
  });
});

describe('player search (Phase 8)', () => {
  it('finds players by name prefix, ignoring case, with their online status', async () => {
    const tag = unique();
    const [me, first, second] = await Promise.all([guest(`Me${tag}`), guest(`Vex${tag}a`), guest(`vex${tag}bb`)]);
    const firstHub = await hub(first);
    const search = async (q: string) => (await (await call(`/v1/players/search?q=${encodeURIComponent(q)}`, { token: me.token })).json() as {
      players: { id: string; username: string; online: boolean; level: number }[];
    }).players;
    const found = await search(`VEX${tag}`);
    expect(found.map((player) => player.id)).toEqual([first.id, second.id]);
    expect(found.map((player) => player.online)).toEqual([true, false]);
    expect(found[0].level).toBe(1);
    expect(await search(`Me${tag}`)).toEqual([]);
    expect(await search('%%')).toEqual([]);
    expect((await call('/v1/players/search?q=a', { token: me.token })).status).toBe(400);
    firstHub.close();
  });

  it('leaves out blocked players (both ways) and players who turned challenges off', async () => {
    const tag = unique();
    const [me, blockedByMe, blocksMe, shy] = await Promise.all([guest(), guest(`Kip${tag}1`), guest(`Kip${tag}2`), guest(`Kip${tag}3`)]);
    await call(`/v1/players/${blockedByMe.id}/block`, { method: 'POST', token: me.token });
    await call(`/v1/players/${me.id}/block`, { method: 'POST', token: blocksMe.token });
    await call('/v1/me', { method: 'PUT', body: { allowChallenges: false }, token: shy.token });
    const result = await (await call(`/v1/players/search?q=Kip${tag}`, { token: me.token })).json() as { players: unknown[] };
    expect(result.players).toEqual([]);
    await call(`/v1/players/${blockedByMe.id}/block`, { method: 'DELETE', token: me.token });
    const after = await (await call(`/v1/players/search?q=Kip${tag}`, { token: me.token })).json() as { players: { id: string }[] };
    expect(after.players.map((player) => player.id)).toEqual([blockedByMe.id]);
  });

  it('limits how fast one player can search', async () => {
    const me = await guest();
    const statuses: number[] = [];
    for (let index = 0; index < 22; index++) statuses.push((await call('/v1/players/search?q=Brawler', { token: me.token })).status);
    expect(statuses.slice(0, 20).every((status) => status === 200)).toBe(true);
    expect(statuses.at(-1)).toBe(429);
  });
});
