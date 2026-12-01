import type { Env } from '../env';
import { unauthorized } from '../http';
import { randomToken, REFRESH_TOKEN_TTL_MS, sha256Hex, signAccessToken } from './tokens';

export type UserRow = {
  id: string;
  username: string;
  avatar_id: string;
  is_guest: number;
  created_at: number;
  updated_at: number;
  deleted_at: number | null;
  active_match_id: string | null;
};

export type PublicUser = { id: string; username: string; avatarId: string; isGuest: boolean; createdAt: number };

export type Session = {
  user: PublicUser;
  accessToken: string;
  accessTokenExpiresAt: number;
  refreshToken: string;
  refreshTokenExpiresAt: number;
};

export const publicUser = (row: UserRow): PublicUser => ({
  id: row.id, username: row.username, avatarId: row.avatar_id, isGuest: row.is_guest === 1, createdAt: row.created_at,
});

export async function findLiveUser(db: D1Database, userId: string) {
  return db.prepare('SELECT * FROM users WHERE id = ? AND deleted_at IS NULL').bind(userId).first<UserRow>();
}

/** The live user behind a sign-in identity, if any. */
export async function findIdentityUser(db: D1Database, provider: string, subject: string) {
  return db.prepare(
    `SELECT users.* FROM auth_identities JOIN users ON users.id = auth_identities.user_id
     WHERE auth_identities.provider = ? AND auth_identities.subject = ? AND users.deleted_at IS NULL`,
  ).bind(provider, subject).first<UserRow>();
}

const GUEST_NAME_ATTEMPTS = 12;

/** "Brawler4821": four digits at first, wider once the short names get crowded. */
export function guestName(attempt: number) {
  const digits = attempt < 6 ? 4 : attempt < 10 ? 6 : 8;
  const low = 10 ** (digits - 1);
  const random = crypto.getRandomValues(new Uint32Array(1))[0];
  return `Brawler${low + (random % (9 * low))}`;
}

/** Creates a user with a unique auto name and links its first identity, in one transaction. */
export async function createUser(
  db: D1Database,
  identity: { provider: string; subject: string; email?: string | null; displayName?: string | null },
  isGuest: boolean,
  now = Date.now(),
): Promise<UserRow> {
  const id = crypto.randomUUID();
  for (let attempt = 0; attempt < GUEST_NAME_ATTEMPTS; attempt++) {
    const username = guestName(attempt);
    try {
      await db.batch([
        db.prepare('INSERT INTO users (id, username, is_guest, created_at, updated_at) VALUES (?, ?, ?, ?, ?)')
          .bind(id, username, isGuest ? 1 : 0, now, now),
        db.prepare('INSERT INTO auth_identities (provider, subject, user_id, email, display_name, created_at) VALUES (?, ?, ?, ?, ?, ?)')
          .bind(identity.provider, identity.subject, id, identity.email ?? null, identity.displayName ?? null, now),
      ]);
      const user = await findLiveUser(db, id);
      if (!user) throw new Error('The new user was not saved.');
      return user;
    } catch (error) {
      // A taken name retries with a new one; any other failure is real.
      if (!String(error).includes('users.username')) throw error;
    }
  }
  throw new Error('Could not find a free username.');
}

async function newRefreshToken(db: D1Database, userId: string, familyId: string, now: number) {
  const token = randomToken();
  const id = crypto.randomUUID();
  const expiresAt = now + REFRESH_TOKEN_TTL_MS;
  const statement = db.prepare(
    'INSERT INTO refresh_tokens (id, user_id, family_id, token_hash, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)',
  ).bind(id, userId, familyId, await sha256Hex(token), now, expiresAt);
  return { id, token, expiresAt, statement };
}

async function accessFor(env: Env, user: UserRow, now: number) {
  return signAccessToken(env, user.id, Math.floor(now / 1000));
}

/** Starts a new session (a new refresh-token family) for `user`. */
export async function startSession(env: Env, user: UserRow, now = Date.now()): Promise<Session> {
  const refresh = await newRefreshToken(env.DB, user.id, crypto.randomUUID(), now);
  await refresh.statement.run();
  const access = await accessFor(env, user, now);
  return {
    user: publicUser(user), accessToken: access.token, accessTokenExpiresAt: access.expiresAt,
    refreshToken: refresh.token, refreshTokenExpiresAt: refresh.expiresAt,
  };
}

type RefreshRow = {
  id: string; user_id: string; family_id: string; expires_at: number; revoked_at: number | null;
};

async function revokeFamily(db: D1Database, familyId: string, now: number) {
  await db.prepare('UPDATE refresh_tokens SET revoked_at = ? WHERE family_id = ? AND revoked_at IS NULL').bind(now, familyId).run();
}

/**
 * Rotates a refresh token: the presented token is revoked and replaced in the same family. Reusing
 * a revoked token (a stolen or replayed copy) revokes the whole family. Two concurrent uses of one
 * token cannot both win: the replacement is inserted only by the request that revoked it.
 */
export async function rotateSession(env: Env, presented: string, now = Date.now()): Promise<Session> {
  const db = env.DB;
  const row = await db.prepare('SELECT id, user_id, family_id, expires_at, revoked_at FROM refresh_tokens WHERE token_hash = ?')
    .bind(await sha256Hex(presented)).first<RefreshRow>();
  if (!row) throw unauthorized('invalid-refresh-token', 'This session is not valid. Sign in again.');
  if (row.revoked_at !== null) {
    await revokeFamily(db, row.family_id, now);
    throw unauthorized('refresh-token-reused', 'This session was already used. Sign in again.');
  }
  if (row.expires_at <= now) throw unauthorized('refresh-token-expired', 'This session expired. Sign in again.');
  const user = await findLiveUser(db, row.user_id);
  if (!user) throw unauthorized('account-unavailable', 'This account is no longer available.');

  const next = await newRefreshToken(db, user.id, row.family_id, now);
  const [revoke] = await db.batch([
    db.prepare('UPDATE refresh_tokens SET revoked_at = ?, replaced_by = ? WHERE id = ? AND revoked_at IS NULL').bind(now, next.id, row.id),
    db.prepare(
      `INSERT INTO refresh_tokens (id, user_id, family_id, token_hash, created_at, expires_at)
       SELECT id, user_id, family_id, token_hash, created_at, expires_at
       FROM (SELECT ? AS id, ? AS user_id, ? AS family_id, ? AS token_hash, ? AS created_at, ? AS expires_at)
       WHERE EXISTS (SELECT 1 FROM refresh_tokens WHERE id = ? AND replaced_by = ?)`,
    ).bind(next.id, user.id, row.family_id, await sha256Hex(next.token), now, next.expiresAt, row.id, next.id),
  ]);
  if (revoke.meta.changes !== 1) {
    // Another request rotated this token first: treat it as reuse.
    await revokeFamily(db, row.family_id, now);
    throw unauthorized('refresh-token-reused', 'This session was already used. Sign in again.');
  }
  const access = await accessFor(env, user, now);
  return {
    user: publicUser(user), accessToken: access.token, accessTokenExpiresAt: access.expiresAt,
    refreshToken: next.token, refreshTokenExpiresAt: next.expiresAt,
  };
}

/** Ends the session that `presented` belongs to (its whole family). Unknown tokens are ignored. */
export async function endSession(env: Env, presented: string, now = Date.now()) {
  const row = await env.DB.prepare('SELECT family_id FROM refresh_tokens WHERE token_hash = ?')
    .bind(await sha256Hex(presented)).first<{ family_id: string }>();
  if (row) await revokeFamily(env.DB, row.family_id, now);
}
