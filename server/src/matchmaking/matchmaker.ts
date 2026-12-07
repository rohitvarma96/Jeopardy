import { DurableObject } from 'cloudflare:workers';

import type { Env } from '../env';
import { BOT_AFTER_MS, NO_SHOW_MS, QUEUE_STALE_MS, type PlayerCard, type QueueStatus } from '../match/shared';
import { matchRoom } from '../realtime/objects';
import { botCard } from './bots';

/** Two players pair when their levels are this close, widening by one level per second of waiting. */
export const LEVEL_WINDOW_START = 5;
export const LEVEL_WINDOW_WIDEN_MS = 1_000;
/** Two players who just played each other pair again only once both have waited this long. */
export const REMATCH_AFTER_MS = 10_000;
/** How long "just played each other" lasts. */
const RECENT_MS = 3 * 60_000;

export type Seeker = { card: PlayerCard; joinedAt: number; lastSeen: number; botAt: number };
type Queue = {
  waiting: Seeker[];
  /** Matches made for players who have not heard yet: the next poll hands them over once. */
  found: Record<string, { matchId: string; at: number }>;
  /** Each player's latest pairing, to avoid an immediate rematch. */
  recent: Record<string, { rival: string; at: number }>;
};

export const levelWindow = (seeker: Seeker, now: number) => LEVEL_WINDOW_START + Math.floor((now - seeker.joinedAt) / LEVEL_WINDOW_WIDEN_MS);

/**
 * Who plays whom, oldest searcher first: each is paired with the closest level inside both players'
 * windows (ties: whoever has waited longest), never with someone either has blocked, and not with
 * their last rival until both have waited REMATCH_AFTER_MS.
 */
export function pairUp(waiting: readonly Seeker[], now: number, recent: Queue['recent'] = {}, blocked: ReadonlySet<string> = new Set()) {
  const pool = [...waiting].sort((a, b) => a.joinedAt - b.joinedAt);
  const taken = new Set<string>();
  const pairs: [Seeker, Seeker][] = [];
  const rematch = (a: Seeker, b: Seeker) => [[a, b], [b, a]].some(([x, y]) => {
    const last = recent[x.card.userId];
    return last?.rival === y.card.userId && now - last.at < RECENT_MS;
  });
  for (const a of pool) {
    if (taken.has(a.card.userId)) continue;
    let best: Seeker | null = null;
    for (const b of pool) {
      if (b === a || taken.has(b.card.userId)) continue;
      const gap = Math.abs(a.card.level - b.card.level);
      if (gap > levelWindow(a, now) || gap > levelWindow(b, now)) continue;
      if (blocked.has(pairKey(a.card.userId, b.card.userId))) continue;
      if (rematch(a, b) && (now - a.joinedAt < REMATCH_AFTER_MS || now - b.joinedAt < REMATCH_AFTER_MS)) continue;
      if (!best || gap < Math.abs(a.card.level - best.card.level)) best = b;
    }
    if (best) {
      taken.add(a.card.userId).add(best.card.userId);
      pairs.push([a, best]);
    }
  }
  return pairs;
}

const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

/**
 * The open-challenge queue (online plan, Phase 9): one Durable Object per queue. The app polls it
 * every 2 s while searching (`seek`), which also runs the pairing; a player not heard from for
 * QUEUE_STALE_MS has left. Two players pair into a new Match room at once; a player nobody suits
 * within a random 15-25 s gets a bot rival instead. Queue operations run one at a time.
 */
export class Matchmaker extends DurableObject<Env> {
  private queue: Queue | null = null;
  private lock: Promise<unknown> = Promise.resolve();
  /** Development only: how far tests have moved this queue's clock ahead. */
  private skew = 0;

  private now() {
    return Date.now() + this.skew;
  }

  /** Development only (tests): moves this queue's clock forward. */
  async advanceClock(ms: number) {
    if (this.env.ENVIRONMENT !== 'development') throw new Error('The test clock is for development only.');
    this.skew += ms;
  }

  /** Starts or continues a player's search. A match made for them is handed over exactly once. */
  async seek(card: PlayerCard): Promise<QueueStatus> {
    return this.exclusive(async (queue, now) => {
      const handOver = (): QueueStatus | null => {
        const found = queue.found[card.userId];
        if (!found) return null;
        delete queue.found[card.userId];
        // Too late: the room has called the match off for a no-show by now. Search afresh.
        return now - found.at < NO_SHOW_MS ? { status: 'matched', matchId: found.matchId } : null;
      };
      const ready = handOver();
      if (ready) return ready;
      let me = queue.waiting.find((seeker) => seeker.card.userId === card.userId);
      if (me) Object.assign(me, { card, lastSeen: now });
      else queue.waiting.push(me = { card, joinedAt: now, lastSeen: now, botAt: now + botDelay() });
      await this.matchUp(queue, now);
      return handOver() ?? { status: 'searching', since: me.joinedAt };
    });
  }

  /** Stops a player's search (a match already made for them goes ahead without them). */
  async leave(userId: string) {
    return this.exclusive(async (queue) => {
      queue.waiting = queue.waiting.filter((seeker) => seeker.card.userId !== userId);
      delete queue.found[userId];
      return { left: true };
    });
  }

  /** The queue right now (tests and diagnostics). */
  async peek() {
    return this.exclusive(async (queue) => structuredClone(queue));
  }

  /** Runs `task` after every earlier queue operation, then saves the queue. */
  private exclusive<T>(task: (queue: Queue, now: number) => Promise<T>): Promise<T> {
    const run = this.lock.then(async () => {
      this.queue ??= (await this.ctx.storage.get<Queue>('queue')) ?? { waiting: [], found: {}, recent: {} };
      try {
        return await task(this.queue, this.now());
      } finally {
        await this.ctx.storage.put('queue', this.queue);
      }
    });
    this.lock = run.catch(() => undefined);
    return run;
  }

  /** Drops players who stopped polling, pairs whoever suits, and gives bots to those who waited long enough. */
  private async matchUp(queue: Queue, now: number) {
    queue.waiting = queue.waiting.filter((seeker) => now - seeker.lastSeen <= QUEUE_STALE_MS);
    for (const [id, last] of Object.entries(queue.recent)) if (now - last.at >= RECENT_MS) delete queue.recent[id];
    for (const [id, found] of Object.entries(queue.found)) if (now - found.at >= RECENT_MS) delete queue.found[id];
    for (const [a, b] of pairUp(queue.waiting, now, queue.recent, await this.blocks(queue.waiting))) {
      await this.start(queue, a, b, now);
    }
    for (const seeker of queue.waiting.filter((waiting) => now >= waiting.botAt)) await this.start(queue, seeker, null, now);
  }

  /** Opens the Match room for a pair (or a player and a bot). If it cannot open, they stay in the queue. */
  private async start(queue: Queue, a: Seeker, b: Seeker | null, now: number) {
    const matchId = `match-${crypto.randomUUID()}`;
    try {
      await matchRoom(this.env, matchId).pair({ matchId, player: a.card, opponent: b?.card ?? botCard(a.card), bot: !b });
    } catch (error) {
      console.error('Could not open a matched room', matchId, error);
      return;
    }
    for (const seeker of b ? [a, b] : [a]) {
      queue.waiting = queue.waiting.filter((waiting) => waiting !== seeker);
      queue.found[seeker.card.userId] = { matchId, at: now };
    }
    if (b) {
      queue.recent[a.card.userId] = { rival: b.card.userId, at: now };
      queue.recent[b.card.userId] = { rival: a.card.userId, at: now };
    }
  }

  /** Pairs among the waiting players where either has blocked the other. */
  private async blocks(waiting: readonly Seeker[]) {
    const blocked = new Set<string>();
    if (waiting.length < 2) return blocked;
    const ids = waiting.map((seeker) => seeker.card.userId);
    const present = new Set(ids);
    // D1 binds at most 100 values per query.
    for (let from = 0; from < ids.length; from += 90) {
      const chunk = ids.slice(from, from + 90);
      const rows = await this.env.DB.prepare(`SELECT user_id, blocked_user_id FROM blocks WHERE user_id IN (${chunk.map(() => '?').join(', ')})`)
        .bind(...chunk).all<{ user_id: string; blocked_user_id: string }>();
      for (const row of rows.results) if (present.has(row.blocked_user_id)) blocked.add(pairKey(row.user_id, row.blocked_user_id));
    }
    return blocked;
  }
}

const botDelay = () => BOT_AFTER_MS.min + Math.floor(Math.random() * (BOT_AFTER_MS.max - BOT_AFTER_MS.min));
