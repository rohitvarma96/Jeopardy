import { env, exports } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';

import { DEFAULT_LOADOUT, REWARD_RULES, STARTER_COLLECTION } from '../src/progression/shared';
import { grantSampleMatch } from '../src/progression/dev';
import { isNameAllowed } from '../src/progression/profanity';
import { capsuleSeed, grantRewards, recordMatch, summaryFor, type FinishedMatch, type SeatResult } from '../src/progression/rewards';

const worker = (exports as unknown as { default: Fetcher }).default;

function call(path: string, init: { method?: string; body?: unknown; token?: string } = {}) {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (init.token) headers.Authorization = `Bearer ${init.token}`;
  return worker.fetch(`https://api.test${path}`, {
    method: init.method ?? (init.body === undefined ? 'GET' : 'POST'),
    headers,
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
}

type Progression = {
  username: string; avatarId: string; level: number; xp: number; xpForNextLevel: number; coins: number; shards: number;
  fighterId: string; boosterIds: string[]; collectionIds: string[];
};
type Capsule = { id: string; opened: boolean; duplicate: boolean; shards: number; collectibleId: string | null };
type MatchRecord = {
  matchId: string; outcome: { winner: string | null; reason: string }; xp: number; coins: number;
  levelBefore: number; levelAfter: number; capsule: Capsule | null;
  fighters: { player: { name: string; hp: number }; opponent: { name: string; hp: number } };
};

async function guest() {
  const response = await call('/v1/auth/guest', { body: { installSecret: crypto.randomUUID() + crypto.randomUUID() } });
  const session = await response.json() as { user: { id: string; username: string }; accessToken: string };
  return { id: session.user.id, username: session.user.username, token: session.accessToken };
}

async function me(token: string) {
  return (await (await call('/v1/me', { token })).json() as { progression: Progression }).progression;
}

async function put(token: string, body: Record<string, unknown>) {
  const response = await call('/v1/me', { method: 'PUT', body, token });
  return { status: response.status, body: await response.json() as { progression: Progression; user: { username: string; avatarId: string }; error?: { code: string } } };
}

async function history(token: string) {
  return (await (await call('/v1/matches', { token })).json() as { matches: MatchRecord[] }).matches;
}

const stats = (correct: number, damage: number) => ({ correct, wrong: 3, timeouts: 1, damageDealt: damage, attacksBlocked: 0, correctTimeMs: 30_000 });
const seat = (userId: string | null, name: string, patch: Partial<SeatResult> = {}): SeatResult => ({
  userId, isBot: userId === null, name, fighterId: 'arcane', boosterIds: DEFAULT_LOADOUT,
  hp: 50, stats: stats(10, 80), bestCombo: 4, boostersUsed: [], ...patch,
});
/** A finished match: `player` wins by knockout unless `outcome` says otherwise. */
function finished(player: SeatResult, opponent: SeatResult, outcome: Partial<FinishedMatch['outcome']> = {}, endedAt = Date.now()): FinishedMatch {
  return {
    matchId: `m-${crypto.randomUUID()}`, mode: 'test', seed: 1234, rulesVersion: 2, startedAt: endedAt - 60_000, endedAt, startingHp: 100,
    outcome: { winner: 'player', reason: 'knockout', atMs: endedAt, ...outcome } as FinishedMatch['outcome'],
    seats: { player, opponent },
  };
}

describe('a new account', () => {
  it('starts at level 1 with nothing earned, the starter collection and the default loadout', async () => {
    const { token } = await guest();
    const progression = await me(token);
    expect(progression).toMatchObject({ level: 1, xp: 0, xpForNextLevel: 200, coins: 0, shards: 0, fighterId: 'arcane', boosterIds: DEFAULT_LOADOUT });
    expect([...progression.collectionIds].sort()).toEqual([...STARTER_COLLECTION].sort());
    expect(await history(token)).toEqual([]);
  });

  it('needs a session for every progression endpoint', async () => {
    for (const [path, method] of [['/v1/me', 'GET'], ['/v1/me', 'PUT'], ['/v1/matches', 'GET'], ['/v1/capsules/x/open', 'POST'], ['/v1/dev/matches', 'POST']]) {
      expect((await call(path, { method, body: method === 'GET' ? undefined : {} })).status).toBe(401);
    }
  });
});

describe('identity and loadout (PUT /v1/me)', () => {
  it('renames and changes avatar; a name is unique ignoring case', async () => {
    const first = await guest(), second = await guest();
    const name = `Nova ${crypto.randomUUID().slice(0, 6)}`;
    const renamed = await put(first.token, { username: `  ${name}  `, avatarId: 'spark' });
    expect(renamed.status).toBe(200);
    expect(renamed.body.user).toMatchObject({ username: name, avatarId: 'spark' });
    expect(renamed.body.progression).toMatchObject({ username: name, avatarId: 'spark' });
    const taken = await put(second.token, { username: name.toUpperCase() });
    expect(taken.status).toBe(409);
    expect(taken.body.error?.code).toBe('username-taken');
  });

  it('rejects malformed and offensive names, but not ordinary words that contain a short root', async () => {
    const { token } = await guest();
    for (const [username, code] of [['x', 'invalid-username'], ['a'.repeat(25), 'invalid-username'], [42, 'invalid-username'],
      ['Sh1t Lord', 'username-not-allowed'], ['big $hit', 'username-not-allowed'], ['Admin', 'username-not-allowed'],
      ['deleted-123', 'username-not-allowed']] as const) {
      const response = await put(token, { username });
      expect([username, response.status, response.body.error?.code]).toEqual([username, 400, code]);
    }
    expect(isNameAllowed('Charles Dickens')).toBe(true);
    expect(isNameAllowed('Grape Ape')).toBe(true);
    expect(isNameAllowed('Dick Grayson')).toBe(false);
    expect((await put(token, { avatarId: 'dragon' })).body.error?.code).toBe('invalid-avatar');
    expect((await put(token, {})).body.error?.code).toBe('nothing-to-change');
  });

  it('equips only owned Brawlers and owned loadouts of three distinct boosters', async () => {
    const { token } = await guest();
    expect(await put(token, { fighterId: 'frost' })).toMatchObject({ status: 403, body: { error: { code: 'not-owned' } } });
    expect(await put(token, { fighterId: 'nobody' })).toMatchObject({ status: 400, body: { error: { code: 'invalid-fighter' } } });
    expect(await put(token, { boosterIds: ['50-50', '50-50', 'extra-time'] })).toMatchObject({ status: 400, body: { error: { code: 'invalid-loadout' } } });
    expect(await put(token, { boosterIds: ['50-50', 'extra-time', 'double-damage'] })).toMatchObject({ status: 403, body: { error: { code: 'not-owned' } } });
    const reordered = [...DEFAULT_LOADOUT].reverse();
    const saved = await put(token, { fighterId: 'arcane', boosterIds: reordered });
    expect(saved.status).toBe(200);
    expect(saved.body.progression).toMatchObject({ fighterId: 'arcane', boosterIds: reordered });
    expect((await me(token)).boosterIds).toEqual(reordered);
  });
});

describe('match rewards', () => {
  it('a win grants XP for the result and each correct answer, coins and a chest, once', async () => {
    const user = await guest();
    const match = finished(seat(user.id, user.username, { stats: stats(10, 90) }), seat(null, 'Bot', { hp: 0 }));
    await recordMatch(env, match);
    await recordMatch(env, match);
    const progression = await me(user.token);
    const xp = REWARD_RULES.winXp + 10 * REWARD_RULES.correctXp;
    expect(progression).toMatchObject({ level: 1, xp, coins: REWARD_RULES.winCoins });
    const [record] = await history(user.token);
    expect(record).toMatchObject({ matchId: match.matchId, outcome: { winner: 'player', reason: 'knockout' }, xp, coins: REWARD_RULES.winCoins, levelBefore: 1, levelAfter: 1 });
    // The chest's contents stay secret until it is opened.
    expect(record.capsule).toMatchObject({ opened: false, duplicate: false, shards: 0, collectibleId: null });
    const ledger = await env.DB.prepare('SELECT COUNT(*) AS n FROM reward_ledger WHERE user_id = ?').bind(user.id).first<{ n: number }>();
    expect(ledger?.n).toBe(1);
  });

  it('grants exactly once when the same result arrives many times at once', async () => {
    const user = await guest();
    const match = finished(seat(user.id, user.username), seat(null, 'Bot', { hp: 0 }));
    await recordMatch(env, match);
    const summary = summaryFor(match, 'player');
    const results = await Promise.all(Array.from({ length: 6 }, () => grantRewards(env, user.id, summary)));
    expect(results.filter((result) => result.granted)).toHaveLength(0);
    const other = finished(seat(user.id, user.username), seat(null, 'Bot', { hp: 0 }));
    const racing = await Promise.all(Array.from({ length: 6 }, () => grantRewards(env, user.id, summaryFor(other, 'player'))));
    expect(racing.filter((result) => result.granted)).toHaveLength(1);
    expect((await me(user.token)).coins).toBe(2 * REWARD_RULES.winCoins);
    expect(await history(user.token)).toHaveLength(1);
  });

  it('levels up across grants, and each record keeps its level before and after', async () => {
    const user = await guest();
    for (let index = 0; index < 3; index++) {
      await recordMatch(env, finished(seat(user.id, user.username, { stats: stats(15, 100) }), seat(null, 'Bot', { hp: 0 }), {}, Date.now() + index));
    }
    // 3 x (100 + 75) = 525 XP: level 1 needs 200, level 2 needs 300, leaving 25 into level 3.
    expect(await me(user.token)).toMatchObject({ level: 3, xp: 25, xpForNextLevel: 400 });
    const records = await history(user.token);
    expect(records.map((record) => [record.levelBefore, record.levelAfter])).toEqual([[2, 3], [1, 2], [1, 1]]);
  });

  it('a forfeit earns nothing and no chest; a draw and a loss still earn', async () => {
    const user = await guest();
    await recordMatch(env, finished(seat(user.id, user.username), seat(null, 'Bot'), { winner: 'opponent', reason: 'forfeit' }, 1_000));
    await recordMatch(env, finished(seat(user.id, user.username, { stats: stats(0, 0) }), seat(null, 'Bot'), { winner: null, reason: 'draw' }, 2_000));
    await recordMatch(env, finished(seat(user.id, user.username, { stats: stats(0, 0) }), seat(null, 'Bot'), { winner: 'opponent' }, 3_000));
    const [loss, draw, forfeit] = await history(user.token);
    expect(forfeit).toMatchObject({ xp: 0, coins: 0, capsule: null, outcome: { winner: 'opponent', reason: 'forfeit' } });
    expect(draw).toMatchObject({ xp: REWARD_RULES.drawXp, coins: REWARD_RULES.drawCoins, outcome: { winner: null } });
    expect(loss).toMatchObject({ xp: REWARD_RULES.lossXp, coins: REWARD_RULES.lossCoins });
    expect(draw.capsule).not.toBeNull();
    expect(loss.capsule).not.toBeNull();
  });

  it('two players each see the match from their own side; a bot earns nothing', async () => {
    const alice = await guest(), bob = await guest();
    const match = finished(seat(alice.id, 'Alice', { hp: 0 }), seat(bob.id, 'Bob', { hp: 60 }), { winner: 'opponent' });
    await recordMatch(env, match);
    const [forAlice] = await history(alice.token), [forBob] = await history(bob.token);
    expect(forAlice).toMatchObject({ outcome: { winner: 'opponent' }, fighters: { player: { name: 'Alice' }, opponent: { name: 'Bob' } } });
    expect(forBob).toMatchObject({ outcome: { winner: 'player' }, fighters: { player: { name: 'Bob', hp: 60 }, opponent: { name: 'Alice' } } });
    expect((await me(alice.token)).coins).toBe(REWARD_RULES.lossCoins);
    expect((await me(bob.token)).coins).toBe(REWARD_RULES.winCoins);
    expect((await call(`/v1/matches/${match.matchId}`, { token: (await guest()).token })).status).toBe(404);
    expect((await call(`/v1/matches/${match.matchId}`, { token: bob.token })).status).toBe(200);
  });

  it('chest contents come from the server secret, not just the match', async () => {
    const first = await capsuleSeed(env, 'user', 'match');
    expect(await capsuleSeed(env, 'user', 'match')).toBe(first);
    expect(await capsuleSeed(env, 'other-user', 'match')).not.toBe(first);
    expect(await capsuleSeed({ ...env, JWT_SECRET: 'a-different-server-secret-0123456789' }, 'user', 'match')).not.toBe(first);
  });
});

describe('opening chests', () => {
  /** A won match whose chest holds `item`. */
  async function chest(user: { id: string; username: string; token: string }, item: string) {
    const match = finished(seat(user.id, user.username), seat(null, 'Bot', { hp: 0 }));
    await recordMatch(env, match);
    await env.DB.prepare('UPDATE capsules SET collectible_id = ? WHERE match_id = ?').bind(item, match.matchId).run();
    return (await history(user.token)).find((record) => record.matchId === match.matchId)!.capsule!;
  }
  async function open(token: string, id: string) {
    const response = await call(`/v1/capsules/${id}/open`, { method: 'POST', token });
    return { status: response.status, body: await response.json() as { opened: boolean; record: MatchRecord; progression: Progression; error?: { code: string } } };
  }

  it('a new item joins the collection; opening again grants nothing more', async () => {
    const user = await guest();
    const capsule = await chest(user, 'fighter:frost');
    const first = await open(user.token, capsule.id);
    expect(first.status).toBe(200);
    expect(first.body.opened).toBe(true);
    expect(first.body.record.capsule).toMatchObject({ opened: true, duplicate: false, shards: 0, collectibleId: 'fighter:frost' });
    expect(first.body.progression.collectionIds).toContain('fighter:frost');
    const again = await open(user.token, capsule.id);
    expect(again.body.opened).toBe(false);
    expect(again.body.record.capsule).toEqual(first.body.record.capsule);
    // Now owned, it can be equipped.
    expect((await put(user.token, { fighterId: 'frost' })).status).toBe(200);
  });

  it('an item already owned becomes shards by rarity, once, even when opened many times at once', async () => {
    const user = await guest();
    const capsule = await chest(user, 'fighter:arcane');
    const results = await Promise.all(Array.from({ length: 6 }, () => open(user.token, capsule.id)));
    expect(results.filter((result) => result.body.opened)).toHaveLength(1);
    const progression = await me(user.token);
    expect(progression.shards).toBe(REWARD_RULES.shards.common);
    expect((await history(user.token))[0].capsule).toMatchObject({ duplicate: true, shards: REWARD_RULES.shards.common, collectibleId: 'fighter:arcane' });
  });

  it("another player's chest and unknown chests are not found", async () => {
    const owner = await guest(), stranger = await guest();
    const capsule = await chest(owner, 'booster:streak-saver');
    expect((await open(stranger.token, capsule.id)).body.error?.code).toBe('capsule-not-found');
    expect((await open(owner.token, 'nope')).status).toBe(404);
  });
});

describe('the dev sample match', () => {
  it('records a match against a bot with real rewards, outside production only', async () => {
    const user = await guest();
    const response = await call('/v1/dev/matches', { body: { result: 'win' }, token: user.token });
    expect(response.status).toBe(201);
    const body = await response.json() as { match: MatchRecord; progression: Progression };
    expect(body.match).toMatchObject({ outcome: { winner: 'player' }, coins: REWARD_RULES.winCoins, capsule: { opened: false } });
    expect(body.progression.coins).toBe(REWARD_RULES.winCoins);
    expect((await call('/v1/dev/matches', { body: { result: 'lose' }, token: user.token })).status).toBe(400);
    await expect(grantSampleMatch({ ...env, ENVIRONMENT: 'production' }, user.id, 'win')).rejects.toMatchObject({ status: 404 });
  });
});

describe('account deletion', () => {
  it('drops the profile, collection, chests and reward ledger, and keeps the match anonymised', async () => {
    const user = await guest();
    const match = finished(seat(user.id, user.username), seat(null, 'Bot', { hp: 0 }));
    await recordMatch(env, match);
    expect((await call('/v1/me', { method: 'DELETE', token: user.token })).status).toBe(200);
    for (const table of ['profiles', 'inventory', 'capsules', 'reward_ledger']) {
      const left = await env.DB.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE user_id = ?`).bind(user.id).first<{ n: number }>();
      expect([table, left?.n]).toEqual([table, 0]);
    }
    const kept = await env.DB.prepare("SELECT user_id, display_name FROM match_players WHERE match_id = ? AND seat = 'player'")
      .bind(match.matchId).first<{ user_id: string | null; display_name: string }>();
    expect(kept).toEqual({ user_id: null, display_name: 'Deleted player' });
  });
});
