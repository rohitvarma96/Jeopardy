import { runInDurableObject } from 'cloudflare:test';
import { env, exports } from 'cloudflare:workers';
import { expect } from 'vitest';

import type { Room } from '../src/match/room';
import type { ClientMessage, SeatSnapshot, ServerMessage } from '../src/match/shared';

/** Shared by the live-match tests: the Worker, guest accounts, match rooms and a player's WebSocket. */
export const worker = (exports as unknown as { default: Fetcher }).default;

export function call(path: string, init: { method?: string; body?: unknown; token?: string } = {}) {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (init.token) headers.Authorization = `Bearer ${init.token}`;
  return worker.fetch(`https://api.test${path}`, {
    method: init.method ?? (init.body === undefined ? 'GET' : 'POST'), headers,
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
}

export type Account = { id: string; username: string; token: string };
export async function guest(): Promise<Account> {
  const response = await call('/v1/auth/guest', { body: { installSecret: crypto.randomUUID() + crypto.randomUUID() } });
  const session = await response.json() as { user: { id: string; username: string }; accessToken: string };
  return { id: session.user.id, username: session.user.username, token: session.accessToken };
}

export const room = (matchId: string) => env.MATCH_ROOM.get(env.MATCH_ROOM.idFromName(matchId));
/** The room's full server state (answers included): only tests may look. */
export const peek = (matchId: string) => runInDurableObject(room(matchId), async (_instance, state) => (await state.storage.get<Room>('room'))!);

export async function ticket(matchId: string, account: Account) {
  const response = await call(`/v1/matches/${matchId}/ticket`, { method: 'POST', token: account.token });
  return (await response.json() as { ticket: string }).ticket;
}

export function open(matchId: string, ticketValue: string) {
  return worker.fetch(`https://api.test/ws/matches/${matchId}?ticket=${encodeURIComponent(ticketValue)}`, { headers: { Upgrade: 'websocket' } });
}

/** A player's app: one WebSocket, every message it received, and a way to wait for a state. */
export class Client {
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
export async function toBattle(matchId: string, a: Client, b: Client) {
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
export async function playOut(matchId: string, a: Client, b: Client) {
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
