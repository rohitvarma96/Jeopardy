import { jest } from '@jest/globals';

import { DEFAULT_LOADOUT } from '../src/data/boosters';
import { getCollectible, STARTER_COLLECTION, type CollectibleId } from '../src/data/collectibles';
import { DEFAULT_FIGHTER_ID, isFighterId } from '../src/data/fighters';
import { isAvatarId, normalizeUsername, usernameError } from '../src/data/player';
import { isValidLoadout } from '../src/features/loadout/loadout';
import { grantMatch, REWARD_RULES, xpForLevel, type MatchRecord, type MatchSummary, type RewardRecord } from '../src/game/rewards';

type Progress = { level: number; xp: number; coins: number; shards: number; fighterId: string; boosterIds: string[]; items: Set<string>; allowChallenges?: boolean };
type Chest = { id: string; userId: string; matchId: string; collectibleId: CollectibleId; opened: boolean; duplicate: boolean; shards: number };

/**
 * An in-memory stand-in for the Worker API (the real one is tested in server/ against workerd and
 * D1). It follows the same rules for guests, refresh rotation, provider linking, conflicts and
 * deletion, and (Phase 6) for progression: starter profiles, renames, equipment ownership, match
 * history, once-only grants and chests. The app's flows can be tested without a network.
 */
export function fakeApi(signIn: { apple?: boolean; google?: boolean } = { apple: true }) {
  type User = { id: string; username: string; avatarId: string; isGuest: boolean; createdAt: number; deleted?: boolean };
  const users = new Map<string, User>();
  const identities = new Map<string, string>(); // `${provider}:${subject}` -> userId
  const refresh = new Map<string, { userId: string; used: boolean }>();
  const access = new Map<string, string>(); // access token -> userId
  const requests: { path: string; method: string; body: Record<string, unknown>; bearer: string | null }[] = [];
  /** What GET /v1/config reports; tests may raise minAppVersion or protocolVersion. */
  const config = { minAppVersion: '1.0.0', protocolVersion: 1 };
  let counter = 0;

  const json = (status: number, body: unknown) => ({ status, ok: status < 300, json: async () => body }) as Response;
  const fail = (status: number, code: string, extra: Record<string, unknown> = {}) => json(status, { error: { code, message: code, ...extra } });
  const newUser = (isGuest: boolean) => {
    const user = { id: `user-${users.size + 1}`, username: `Brawler${1000 + users.size}`, avatarId: 'initials', isGuest, createdAt: 1 };
    users.set(user.id, user);
    return user;
  };
  const session = (userId: string, status = 200, extra: Record<string, unknown> = {}) => {
    counter += 1;
    const token = `refresh-${counter}-${'x'.repeat(40)}`;
    const accessToken = `access-${counter}`;
    refresh.set(token, { userId, used: false });
    access.set(accessToken, userId);
    return json(status, {
      user: users.get(userId), accessToken, accessTokenExpiresAt: Date.now() + 15 * 60_000,
      refreshToken: token, refreshTokenExpiresAt: Date.now() + 60 * 86_400_000, ...extra,
    });
  };
  const providersOf = (userId: string) => [...identities].filter(([, id]) => id === userId).map(([key]) => key.split(':')[0]);

  // Phase 6 progression, per user.
  const progress = new Map<string, Progress>();
  const history = new Map<string, MatchRecord[]>(); // userId -> records, newest first
  const chests = new Map<string, Chest>();
  /** Set to make every progression write fail with this status (e.g. 503), as a server outage. */
  const outage = { status: 0 };
  /** Set to hold progression writes until it resolves, as a slow server. */
  const pause: { until: Promise<void> | null } = { until: null };
  /** Phase 7: the match each account is playing (GET /v1/live). */
  const live = new Map<string, string>();
  /** Phase 8: other players search can find, and challenges made (newest last). */
  const players: { id: string; username: string; avatarId: string; level: number; online: boolean }[] = [];
  const challenges: { id: string; code: string | null; matchId: string; toUserId: string | null }[] = [];
  const blocked = new Set<string>();
  /** Codes or challenge ids that have run out or were used. */
  const closed = new Set<string>();
  /** Phase 9: what the open-challenge queue answers next (one entry per poll; then "searching"). */
  const queue: { answers: ({ status: 'searching'; since: number } | { status: 'matched'; matchId: string })[]; polls: number; left: number } = { answers: [], polls: 0, left: 0 };
  const progressOf = (userId: string) => {
    if (!progress.has(userId)) {
      progress.set(userId, { level: 1, xp: 0, coins: 0, shards: 0, fighterId: DEFAULT_FIGHTER_ID, boosterIds: [...DEFAULT_LOADOUT], items: new Set(STARTER_COLLECTION) });
    }
    return progress.get(userId)!;
  };
  const progression = (userId: string) => {
    const user = users.get(userId)!, state = progressOf(userId);
    return {
      username: user.username, avatarId: user.avatarId, level: state.level, xp: state.xp, xpForNextLevel: xpForLevel(state.level),
      coins: state.coins, shards: state.shards, fighterId: state.fighterId, boosterIds: [...state.boosterIds], collectionIds: [...state.items],
      allowChallenges: state.allowChallenges ?? true,
    };
  };
  /** The record as the server sends it: a chest's contents stay hidden until it is opened. */
  const visible = (record: MatchRecord): MatchRecord => {
    const chest = record.capsule ? chests.get(record.capsule.id)! : null;
    return { ...record, capsule: chest ? { id: chest.id, opened: chest.opened, duplicate: chest.duplicate, shards: chest.shards, collectibleId: chest.opened ? chest.collectibleId : null } : null };
  };
  /**
   * Records a finished match for `userId` and grants its rewards once, like the Worker's
   * `recordMatch`. `collectibleId` fixes the chest's contents (otherwise rolled). Returns the record.
   */
  const grant = (userId: string, summary: MatchSummary, collectibleId?: CollectibleId): MatchRecord => {
    const existing = history.get(userId)?.find((record) => record.matchId === summary.matchId);
    if (existing) return visible(existing);
    const state = progressOf(userId);
    const { profile, record } = grantMatch({ id: userId, username: '', rank: '', level: state.level, xp: state.xp, xpForNextLevel: xpForLevel(state.level), coins: state.coins, shards: state.shards }, summary, 7);
    Object.assign(state, { level: profile.level, xp: profile.xp, coins: profile.coins });
    const chest = record.capsule ? { id: `chest-${summary.matchId}`, userId, matchId: summary.matchId, collectibleId: collectibleId ?? record.capsule.collectibleId, opened: false, duplicate: false, shards: 0 } : null;
    if (chest) chests.set(chest.id, chest);
    const saved: MatchRecord = { ...record, mode: 'sample', capsule: chest ? { id: chest.id, opened: false, duplicate: false, shards: 0, collectibleId: null } : null };
    history.set(userId, [saved, ...(history.get(userId) ?? [])].sort((a, b) => b.endedAtMs - a.endedAtMs));
    return visible(saved);
  };
  const sha256 = (value: string) => jest.requireActual<{ createHash: (a: string) => { update: (v: string) => { digest: (e: string) => string } } }>('node:crypto')
    .createHash('sha256').update(value).digest('hex');

  const handle = async (url: string, init?: RequestInit) => {
    const path = url.replace(/^.*?\/v1/, '/v1');
    const method = init?.method ?? 'GET';
    const body = init?.body ? JSON.parse(String(init.body)) as Record<string, unknown> : {};
    const header = (init?.headers as Record<string, string> | undefined)?.Authorization ?? null;
    const bearer = header?.replace(/^Bearer /, '') ?? null;
    requests.push({ path, method, body, bearer });
    const current = bearer ? access.get(bearer) : undefined;
    if (bearer && (!current || users.get(current)?.deleted)) return fail(401, 'invalid-access-token');

    if (path === '/v1/auth/guest') {
      const key = `guest:${String(body.installSecret)}`;
      const existing = identities.get(key);
      if (existing && !users.get(existing)?.deleted) return session(existing);
      const user = newUser(true);
      identities.set(key, user.id);
      return session(user.id, 201);
    }
    if (path === '/v1/auth/refresh') {
      const entry = refresh.get(String(body.refreshToken));
      if (!entry || entry.used || users.get(entry.userId)?.deleted) return fail(401, 'refresh-token-reused');
      entry.used = true;
      return session(entry.userId);
    }
    if (path === '/v1/auth/logout') {
      const entry = refresh.get(String(body.refreshToken));
      if (entry) entry.used = true;
      return { status: 204, ok: true, json: async () => null } as Response;
    }
    if (path === '/v1/auth/apple' || path === '/v1/auth/google') {
      const provider = path.endsWith('apple') ? 'apple' : 'google';
      const token = String(body.idToken);
      // Fake ID tokens are "<provider>:<subject>:<nonce hash>"; Apple's nonce must match like the server checks.
      const [tokenProvider, subject, nonceHash] = token.split(':');
      if (tokenProvider !== provider) return fail(401, 'invalid-id-token');
      if (provider === 'apple' && nonceHash !== sha256(String(body.rawNonce))) return fail(401, 'invalid-id-token');
      const key = `${provider}:${subject}`;
      const owner = identities.get(key);
      if (owner) {
        if (current && current !== owner && body.mode !== 'switch') {
          return fail(409, 'identity-in-use', { existingUsername: users.get(owner)?.username });
        }
        return session(owner, 200, { outcome: !current ? 'signed-in' : current === owner ? 'already-linked' : 'switched' });
      }
      if (current) {
        identities.set(key, current);
        users.set(current, { ...users.get(current)!, isGuest: false });
        return session(current, 200, { outcome: 'linked' });
      }
      const user = newUser(false);
      identities.set(key, user.id);
      return session(user.id, 201, { outcome: 'created' });
    }
    if (path === '/v1/config') return json(200, { ...config, signIn });
    if (path === '/v1/me' && method === 'GET') {
      if (!current) return fail(401, 'invalid-access-token');
      return json(200, { user: users.get(current), providers: providersOf(current), progression: progression(current) });
    }
    if (path === '/v1/me' && method === 'PUT') {
      if (!current) return fail(401, 'invalid-access-token');
      if (outage.status) return fail(outage.status, 'unavailable');
      const state = progressOf(current), user = users.get(current)!;
      if (body.username !== undefined) {
        if (typeof body.username !== 'string' || usernameError(body.username)) return fail(400, 'invalid-username');
        const name = normalizeUsername(body.username);
        if ([...users.values()].some((other) => other.id !== current && !other.deleted && other.username.toLowerCase() === name.toLowerCase())) {
          return fail(409, 'username-taken');
        }
      }
      if (body.avatarId !== undefined && !isAvatarId(body.avatarId)) return fail(400, 'invalid-avatar');
      if (body.fighterId !== undefined && (!isFighterId(body.fighterId) || !state.items.has(`fighter:${body.fighterId}`))) return fail(403, 'not-owned');
      if (body.boosterIds !== undefined && (!isValidLoadout(body.boosterIds) || !body.boosterIds.every((id) => state.items.has(`booster:${id}`)))) {
        return fail(403, 'not-owned');
      }
      if (typeof body.username === 'string') user.username = normalizeUsername(body.username);
      if (typeof body.avatarId === 'string') user.avatarId = body.avatarId;
      if (typeof body.fighterId === 'string') state.fighterId = body.fighterId;
      if (Array.isArray(body.boosterIds)) state.boosterIds = [...body.boosterIds] as string[];
      if (typeof body.allowChallenges === 'boolean') state.allowChallenges = body.allowChallenges;
      return json(200, { user, progression: progression(current) });
    }
    if (path === '/v1/matches' && method === 'GET') {
      if (!current) return fail(401, 'invalid-access-token');
      return json(200, { matches: (history.get(current) ?? []).map(visible) });
    }
    const opening = /^\/v1\/capsules\/([^/]+)\/open$/.exec(path);
    if (opening && method === 'POST') {
      if (!current) return fail(401, 'invalid-access-token');
      if (pause.until) await pause.until;
      if (outage.status) return fail(outage.status, 'unavailable');
      const chest = chests.get(decodeURIComponent(opening[1]));
      if (!chest || chest.userId !== current) return fail(404, 'capsule-not-found');
      const state = progressOf(current);
      let opened = false;
      if (!chest.opened) {
        const item = getCollectible(chest.collectibleId);
        chest.duplicate = state.items.has(item.id);
        chest.shards = chest.duplicate ? REWARD_RULES.shards[item.rarity] : 0;
        chest.opened = opened = true;
        state.shards += chest.shards;
        state.items.add(item.id);
      }
      const record = history.get(current)!.find((entry) => entry.matchId === chest.matchId)!;
      return json(200, { opened, record: visible(record), progression: progression(current) });
    }
    if (path === '/v1/dev/matches' && method === 'POST') {
      if (!current) return fail(401, 'invalid-access-token');
      counter += 1;
      const record = grant(current, sampleSummary(`sample-${counter}`, users.get(current)!.username, Date.now()));
      return json(201, { match: record, progression: progression(current) });
    }
    const ticket = /^\/v1\/matches\/([^/]+)\/ticket$/.exec(path);
    if (ticket && method === 'POST') {
      if (!current) return fail(401, 'invalid-access-token');
      return json(200, { ticket: `ticket-${decodeURIComponent(ticket[1])}-${current}`, expiresAt: Date.now() + 60_000 });
    }
    if (path === '/v1/live' && method === 'GET') {
      if (!current) return fail(401, 'invalid-access-token');
      return json(200, { matchId: live.get(current) ?? null });
    }
    if (path === '/v1/challenges' && method === 'POST') {
      if (!current) return fail(401, 'invalid-access-token');
      const toUserId = typeof body.toUserId === 'string' ? body.toUserId : null;
      const target = toUserId ? players.find((player) => player.id === toUserId) : null;
      if (toUserId && !target) return fail(404, 'player-not-found');
      if (target && !target.online) return fail(409, 'player-offline', { message: `${target.username} is offline. Send an invite code instead.` });
      const number = challenges.length + 1;
      const challenge = { id: `challenge-${number}`, code: toUserId ? null : `K7QX${number}M`.slice(0, 6), matchId: `match-${number}`, toUserId };
      challenges.push(challenge);
      return json(201, { challenge: { ...challenge, expiresAt: Date.now() + 60_000, link: challenge.code ? `https://api.test/c/${challenge.code}` : null } });
    }
    const accepting = /^\/v1\/challenges\/([^/]+)\/accept$/.exec(path);
    if (accepting && method === 'POST') {
      if (!current) return fail(401, 'invalid-access-token');
      const ref = decodeURIComponent(accepting[1]);
      if (closed.has(ref)) return fail(410, 'challenge-closed', { message: 'That invite has run out or was already used.' });
      return json(200, { matchId: `match-for-${ref}` });
    }
    const declining = /^\/v1\/challenges\/([^/]+)\/decline$/.exec(path);
    if (declining && method === 'POST') return current ? json(200, { closed: true }) : fail(401, 'invalid-access-token');
    if (path.startsWith('/v1/players/search') && method === 'GET') {
      if (!current) return fail(401, 'invalid-access-token');
      const query = decodeURIComponent(new URL(`https://api.test${path}`).searchParams.get('q') ?? '').toLowerCase();
      return json(200, { players: players.filter((player) => !blocked.has(player.id) && player.username.toLowerCase().startsWith(query)) });
    }
    const blocking = /^\/v1\/players\/([^/]+)\/block$/.exec(path);
    if (blocking && method === 'POST') {
      if (!current) return fail(401, 'invalid-access-token');
      blocked.add(decodeURIComponent(blocking[1]));
      return json(200, { blocked: true });
    }
    if (path === '/v1/queue' && (method === 'POST' || method === 'DELETE')) {
      if (!current) return fail(401, 'invalid-access-token');
      if (method === 'DELETE') {
        queue.left += 1;
        return json(200, { left: true });
      }
      queue.polls += 1;
      return json(200, queue.answers.shift() ?? { status: 'searching', since: 0 });
    }
    if (path === '/v1/hub/ticket' && method === 'POST') {
      return current ? json(200, { ticket: `hub-ticket-${current}`, expiresAt: Date.now() + 60_000 }) : fail(401, 'invalid-access-token');
    }
    if (path === '/v1/me' && method === 'DELETE') {
      if (!current) return fail(401, 'invalid-access-token');
      users.set(current, { ...users.get(current)!, deleted: true });
      for (const [key, id] of [...identities]) if (id === current) identities.delete(key);
      return json(200, { deleted: true, appleTokenRevoked: null });
    }
    return fail(404, 'not-found');
  };

  globalThis.fetch = jest.fn((url: string | URL | Request, init?: RequestInit) => handle(String(url), init)) as unknown as typeof fetch;
  return { config, users, identities, requests, sha256, progress, chests, outage, pause, grant, progressOf, live, players, challenges, blocked, closed, queue };
}

/**
 * A connected guest whose progression has loaded from a fresh fake server (Phase 6: the server owns
 * it). `own` adds collectibles to the account on the server first; `progress` overrides its level,
 * XP, coins or shards; `username` renames it.
 */
export async function onlineProgression(options: {
  own?: CollectibleId[]; progress?: Partial<Omit<Progress, 'items'>>; username?: string;
} = {}) {
  const api = fakeApi({});
  const { useAccountStore } = jest.requireActual<typeof import('../src/store/account-store')>('../src/store/account-store');
  const { usePlayerStore } = jest.requireActual<typeof import('../src/store/player-store')>('../src/store/player-store');
  await useAccountStore.getState().connect();
  const userId = useAccountStore.getState().user!.id;
  const state = api.progressOf(userId);
  for (const item of options.own ?? []) state.items.add(item);
  Object.assign(state, options.progress);
  if (options.username) api.users.get(userId)!.username = options.username;
  await usePlayerStore.getState().hydrate();
  await usePlayerStore.getState().refresh();
  return { api, userId };
}

/** A record computed with the shared reward rules, in the shape the app gets from the server. */
export function toMatchRecord(record: RewardRecord): MatchRecord {
  return { ...record, mode: 'sample', capsule: record.capsule ? { ...record.capsule, id: `chest-${record.matchId}` } : null };
}

/** A finished knockout win for the player, as the server would record it from a match. */
export function sampleSummary(matchId: string, name = 'You', endedAtMs = 1_000, patch: Partial<MatchSummary> = {}): MatchSummary {
  const stats = (correct: number, damage: number) => ({ correct, wrong: 3, timeouts: 1, damageDealt: damage, attacksBlocked: 0, correctTimeMs: 40_000 });
  return {
    matchId, seed: 99, endedAtMs, startingHp: 100,
    outcome: { winner: 'player', reason: 'knockout', atMs: endedAtMs },
    fighters: {
      player: { name, fighterId: 'arcane', hp: 40, score: 100, stats: stats(11, 100), bestCombo: 5, boostersUsed: [] },
      opponent: { name: 'Training Bot', fighterId: 'frost', hp: 0, score: 60, stats: stats(7, 60), bestCombo: 3, boostersUsed: [] },
    },
    ...patch,
  };
}
