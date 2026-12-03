import type { Env } from '../env';
import { ApiError, badRequest } from '../http';
import { playerCard } from '../match/players';
import { matchRoom, playerHub } from '../realtime/objects';
import { CODE_TTL_MS, INVITE_TTL_MS, type ChallengeInvite } from '../match/shared';

/** Invite codes: 6 characters, no look-alikes (no 0/O, 1/I/L). */
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const CODE_PATTERN = /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/;
const CODE_ATTEMPTS = 8;

function newCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return Array.from(bytes, (byte) => CODE_ALPHABET[byte % CODE_ALPHABET.length]).join('');
}

type ChallengeRow = {
  id: string; code: string | null; from_user: string; to_user: string | null; status: string; match_id: string;
  created_at: number; expires_at: number;
};

export type Challenge = { id: string; code: string | null; matchId: string; expiresAt: number; toUserId: string | null };

/** Whether either player has blocked the other. */
export async function blockedBetween(db: D1Database, a: string, b: string) {
  return !!await db.prepare('SELECT 1 FROM blocks WHERE (user_id = ? AND blocked_user_id = ?) OR (user_id = ? AND blocked_user_id = ?)')
    .bind(a, b, b, a).first();
}

/** Withdraws a player's earlier invites that nobody has answered: one open challenge at a time. */
async function withdrawPending(env: Env, userId: string, now: number) {
  const rows = await env.DB.prepare("SELECT id, match_id, to_user FROM challenges WHERE from_user = ? AND status = 'pending'")
    .bind(userId).all<{ id: string; match_id: string; to_user: string | null }>();
  for (const row of rows.results) {
    const update = await env.DB.prepare("UPDATE challenges SET status = 'cancelled', responded_at = ? WHERE id = ? AND status = 'pending'")
      .bind(now, row.id).run();
    if (update.meta.changes !== 1) continue;
    await matchRoom(env, row.match_id).cancel('cancelled');
    if (row.to_user) await playerHub(env, row.to_user).revoke(row.id);
  }
}

/**
 * Starts a friendly challenge: a direct challenge to `toUserId` (who must be online, accept
 * challenges and not be blocked either way; they get a live invite for 60 s), or, without one, an
 * invite code anyone can use once within 10 minutes. The match room opens at once with the
 * challenger in it, waiting.
 */
export async function createChallenge(env: Env, userId: string, toUserId: string | null, now = Date.now()): Promise<Challenge> {
  const host = await playerCard(env.DB, userId);
  if (!host) throw new ApiError(401, 'account-unavailable', 'This account is no longer available.');
  let invitee: { id: string; username: string } | null = null;
  if (toUserId !== null) {
    if (toUserId === userId) throw badRequest('own-challenge', 'Challenge someone else.');
    const target = await env.DB.prepare(`SELECT u.id, u.username, p.allow_challenges FROM users u JOIN profiles p ON p.user_id = u.id
      WHERE u.id = ? AND u.deleted_at IS NULL`).bind(toUserId).first<{ id: string; username: string; allow_challenges: number }>();
    if (!target || await blockedBetween(env.DB, userId, toUserId)) throw new ApiError(404, 'player-not-found', 'No such player.');
    if (target.allow_challenges !== 1) throw new ApiError(403, 'challenges-off', `${target.username} is not taking challenges.`);
    if (!await playerHub(env, toUserId).isOnline()) {
      throw new ApiError(409, 'player-offline', `${target.username} is offline. Send an invite code instead.`);
    }
    invitee = target;
  }
  await withdrawPending(env, userId, now);
  const id = crypto.randomUUID();
  const matchId = `match-${crypto.randomUUID()}`;
  const expiresAt = now + (invitee ? INVITE_TTL_MS : CODE_TTL_MS);
  let code: string | null = null;
  for (let attempt = 0; ; attempt++) {
    code = invitee ? null : newCode();
    const insert = await env.DB.prepare(`INSERT OR IGNORE INTO challenges (id, code, from_user, to_user, status, match_id, created_at, expires_at)
      VALUES (?, ?, ?, ?, 'pending', ?, ?, ?)`).bind(id, code, userId, invitee?.id ?? null, matchId, now, expiresAt).run();
    if (insert.meta.changes === 1) break;
    if (attempt >= CODE_ATTEMPTS) throw new Error('Could not find a free invite code.');
  }
  await matchRoom(env, matchId).open({ matchId, host, code, invitee: invitee?.username ?? null, inviteeId: invitee?.id ?? null, challengeId: id, expiresAt });
  if (invitee) {
    const invite: ChallengeInvite = { id, matchId, expiresAt, from: { userId, name: host.name, avatarId: host.avatarId, level: host.level } };
    await playerHub(env, invitee.id).deliver(invite);
  }
  return { id, code, matchId, expiresAt, toUserId: invitee?.id ?? null };
}

async function findChallenge(db: D1Database, ref: string) {
  const code = ref.trim().toUpperCase();
  return db.prepare('SELECT * FROM challenges WHERE id = ? OR code = ?').bind(ref, CODE_PATTERN.test(code) ? code : '').first<ChallengeRow>();
}

/**
 * Accepts a challenge by its code (anyone, once) or its id (the invited player). Exactly one
 * acceptance wins; the player then takes the second seat and the draft opens for both.
 */
export async function acceptChallenge(env: Env, userId: string, ref: string, now = Date.now()) {
  const row = await findChallenge(env.DB, ref);
  if (!row || (row.to_user !== null && row.to_user !== userId) || await blockedBetween(env.DB, userId, row.from_user)) {
    throw new ApiError(404, 'challenge-not-found', 'No challenge with that code.');
  }
  if (row.from_user === userId) throw new ApiError(409, 'own-challenge', 'That is your own invite. Send it to a friend.');
  if (row.status !== 'pending' || row.expires_at <= now) throw new ApiError(410, 'challenge-closed', 'That invite has run out or was already used.');
  const guest = await playerCard(env.DB, userId);
  if (!guest) throw new ApiError(401, 'account-unavailable', 'This account is no longer available.');
  const claim = await env.DB.prepare(`UPDATE challenges SET status = 'accepted', accepted_by = ?, responded_at = ?
    WHERE id = ? AND status = 'pending' AND expires_at > ?`).bind(userId, now, row.id, now).run();
  if (claim.meta.changes !== 1) throw new ApiError(410, 'challenge-closed', 'That invite has run out or was already used.');
  const joined = await matchRoom(env, row.match_id).join(guest);
  if (!joined.ok) throw new ApiError(410, 'challenge-closed', 'That invite has run out or was already used.');
  if (row.to_user) await playerHub(env, row.to_user).revoke(row.id);
  return { matchId: row.match_id };
}

/** The invited player says no, or the challenger withdraws: the room closes and the invite disappears. */
export async function closeChallenge(env: Env, userId: string, id: string, action: 'decline' | 'cancel', now = Date.now()) {
  const row = await env.DB.prepare('SELECT * FROM challenges WHERE id = ?').bind(id).first<ChallengeRow>();
  const allowed = row && (action === 'decline' ? row.to_user === userId : row.from_user === userId);
  if (!row || !allowed) throw new ApiError(404, 'challenge-not-found', 'No such challenge.');
  const status = action === 'decline' ? 'declined' : 'cancelled';
  const update = await env.DB.prepare('UPDATE challenges SET status = ?, responded_at = ? WHERE id = ? AND status = ?')
    .bind(status, now, id, 'pending').run();
  if (update.meta.changes !== 1) return { closed: false };
  await matchRoom(env, row.match_id).cancel(status);
  if (row.to_user) await playerHub(env, row.to_user).revoke(id);
  return { closed: true };
}

/** Direct challenges waiting for this player (the hub pushes these too; this is the fallback). */
export async function incomingChallenges(env: Env, userId: string, now = Date.now()): Promise<ChallengeInvite[]> {
  const rows = await env.DB.prepare(`SELECT c.id, c.match_id, c.expires_at, u.id AS from_id, u.username, u.avatar_id, p.level
    FROM challenges c JOIN users u ON u.id = c.from_user JOIN profiles p ON p.user_id = u.id
    WHERE c.to_user = ? AND c.status = 'pending' AND c.expires_at > ? AND u.deleted_at IS NULL ORDER BY c.created_at`)
    .bind(userId, now).all<{ id: string; match_id: string; expires_at: number; from_id: string; username: string; avatar_id: string; level: number }>();
  return rows.results.map((row) => ({
    id: row.id, matchId: row.match_id, expiresAt: row.expires_at,
    from: { userId: row.from_id, name: row.username, avatarId: row.avatar_id as ChallengeInvite['from']['avatarId'], level: row.level },
  }));
}

export const SEARCH_LIMIT = 10;
/** Searches per player: at most this many per window (soft, in the player's hub). */
export const SEARCH_RATE = { limit: 20, windowMs: 10_000 };

/**
 * Players whose name starts with `query` (ignoring case): never the searcher, deleted accounts,
 * players either side has blocked, or players who turned challenges off. Shortest names first.
 */
export async function searchPlayers(env: Env, userId: string, query: string) {
  const prefix = query.trim();
  if (prefix.length < 2 || prefix.length > 24) throw badRequest('invalid-query', 'Type at least 2 letters of a player name.');
  if (!await playerHub(env, userId).allow(SEARCH_RATE.limit, SEARCH_RATE.windowMs)) {
    throw new ApiError(429, 'slow-down', 'Too many searches. Wait a few seconds.');
  }
  const pattern = `${prefix.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;
  const rows = await env.DB.prepare(`SELECT u.id, u.username, u.avatar_id, p.level FROM users u JOIN profiles p ON p.user_id = u.id
    WHERE u.username LIKE ? ESCAPE '\\' AND u.deleted_at IS NULL AND u.id != ? AND p.allow_challenges = 1
      AND NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.user_id = ? AND b.blocked_user_id = u.id) OR (b.user_id = u.id AND b.blocked_user_id = ?))
    ORDER BY length(u.username), u.username LIMIT ?`).bind(pattern, userId, userId, userId, SEARCH_LIMIT)
    .all<{ id: string; username: string; avatar_id: string; level: number }>();
  const online = await Promise.all(rows.results.map((row) => playerHub(env, row.id).isOnline()));
  return rows.results.map((row, index) => ({ id: row.id, username: row.username, avatarId: row.avatar_id, level: row.level, online: online[index] }));
}

/** Blocks a player: no search, challenges or joins between the two; open challenges between them close. */
export async function blockPlayer(env: Env, userId: string, blockedId: string, now = Date.now()) {
  if (blockedId === userId) throw badRequest('own-account', 'You cannot block yourself.');
  const target = await env.DB.prepare('SELECT id FROM users WHERE id = ?').bind(blockedId).first();
  if (!target) throw new ApiError(404, 'player-not-found', 'No such player.');
  await env.DB.prepare('INSERT OR IGNORE INTO blocks (user_id, blocked_user_id, created_at) VALUES (?, ?, ?)').bind(userId, blockedId, now).run();
  const open = await env.DB.prepare(`SELECT id, from_user FROM challenges WHERE status = 'pending'
    AND ((from_user = ? AND to_user = ?) OR (from_user = ? AND to_user = ?))`).bind(userId, blockedId, blockedId, userId)
    .all<{ id: string; from_user: string }>();
  for (const row of open.results) await closeChallenge(env, row.from_user, row.id, 'cancel', now);
}

export async function unblockPlayer(env: Env, userId: string, blockedId: string) {
  await env.DB.prepare('DELETE FROM blocks WHERE user_id = ? AND blocked_user_id = ?').bind(userId, blockedId).run();
}
