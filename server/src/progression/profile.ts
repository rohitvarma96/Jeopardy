import { ApiError, badRequest } from '../http';
import { findLiveUser, publicUser, type PublicUser } from '../auth/sessions';
import { isNameAllowed } from './profanity';
import {
  DEFAULT_FIGHTER_ID, DEFAULT_LOADOUT, isAvatarId, isFighterId, isValidLoadout, normalizeUsername, STARTER_COLLECTION,
  usernameError, xpForLevel,
} from './shared';

export type ProfileRow = {
  user_id: string; level: number; xp: number; coins: number; shards: number;
  fighter_id: string; booster_ids: string; updated_at: number; allow_challenges: number;
};

/** The account's progression as the app shows and equips it. The server is its only source of truth. */
export type Progression = {
  username: string; avatarId: string;
  level: number; xp: number; xpForNextLevel: number; coins: number; shards: number;
  fighterId: string; boosterIds: string[]; collectionIds: string[];
  /** Whether other players can find and challenge this one (Phase 8). */
  allowChallenges: boolean;
};

/**
 * Gives an account its starting profile (level 1, nothing earned) and the starter collection the
 * first time it is needed. Safe to call on every request: an existing profile is left alone.
 */
export async function ensureProfile(db: D1Database, userId: string, now = Date.now()) {
  const existing = await db.prepare('SELECT 1 FROM profiles WHERE user_id = ?').bind(userId).first();
  if (existing) return;
  await db.batch([
    db.prepare(`INSERT OR IGNORE INTO profiles (user_id, level, xp, coins, shards, fighter_id, booster_ids, updated_at)
      VALUES (?, 1, 0, 0, 0, ?, ?, ?)`).bind(userId, DEFAULT_FIGHTER_ID, JSON.stringify(DEFAULT_LOADOUT), now),
    ...STARTER_COLLECTION.map((item) => db.prepare(
      "INSERT OR IGNORE INTO inventory (user_id, item_id, acquired_at, source) VALUES (?, ?, ?, 'starter')",
    ).bind(userId, item, now)),
  ]);
}

export async function ownedItems(db: D1Database, userId: string) {
  const rows = await db.prepare('SELECT item_id FROM inventory WHERE user_id = ? ORDER BY acquired_at, item_id')
    .bind(userId).all<{ item_id: string }>();
  return rows.results.map((row) => row.item_id);
}

/** The account's progression, creating its starting profile if it has none yet. */
export async function loadProgression(db: D1Database, userId: string): Promise<Progression> {
  await ensureProfile(db, userId);
  const [user, profile] = await Promise.all([
    findLiveUser(db, userId),
    db.prepare('SELECT * FROM profiles WHERE user_id = ?').bind(userId).first<ProfileRow>(),
  ]);
  if (!user || !profile) throw new ApiError(401, 'account-unavailable', 'This account is no longer available.');
  return {
    username: user.username, avatarId: user.avatar_id,
    level: profile.level, xp: profile.xp, xpForNextLevel: xpForLevel(profile.level), coins: profile.coins, shards: profile.shards,
    fighterId: profile.fighter_id, boosterIds: JSON.parse(profile.booster_ids) as string[],
    collectionIds: await ownedItems(db, userId),
    allowChallenges: profile.allow_challenges !== 0,
  };
}

/**
 * Applies a `PUT /v1/me` change: a new name (2-24 characters, unique ignoring case, not offensive),
 * an avatar, an equipped Brawler or a loadout of three distinct boosters. Equipment must be owned.
 * Everything is checked before anything is written, then written in one transaction.
 */
export async function updateMe(db: D1Database, userId: string, body: Record<string, unknown>, now = Date.now()): Promise<PublicUser> {
  const { username, avatarId, fighterId, boosterIds, allowChallenges } = body;
  if (username === undefined && avatarId === undefined && fighterId === undefined && boosterIds === undefined && allowChallenges === undefined) {
    throw badRequest('nothing-to-change', 'Send a username, avatarId, fighterId, boosterIds or allowChallenges.');
  }
  if (allowChallenges !== undefined && typeof allowChallenges !== 'boolean') throw badRequest('invalid-setting', 'allowChallenges must be true or false.');
  await ensureProfile(db, userId, now);
  const statements: D1PreparedStatement[] = [];
  let name: string | undefined;
  if (username !== undefined) {
    if (typeof username !== 'string') throw badRequest('invalid-username', 'Use a player name between 2 and 24 characters.');
    const problem = usernameError(username);
    if (problem) throw badRequest('invalid-username', problem);
    name = normalizeUsername(username);
    if (!isNameAllowed(name) || /^deleted-/i.test(name)) throw badRequest('username-not-allowed', 'That name is not allowed. Choose another.');
  }
  if (avatarId !== undefined && !isAvatarId(avatarId)) throw badRequest('invalid-avatar', 'Choose a supported avatar.');
  const owned = fighterId !== undefined || boosterIds !== undefined ? new Set(await ownedItems(db, userId)) : new Set<string>();
  if (fighterId !== undefined) {
    if (!isFighterId(fighterId)) throw badRequest('invalid-fighter', 'Unknown Brawler.');
    if (!owned.has(`fighter:${fighterId}`)) throw new ApiError(403, 'not-owned', 'Collect this Brawler before equipping it.');
  }
  if (boosterIds !== undefined) {
    if (!isValidLoadout(boosterIds)) throw badRequest('invalid-loadout', 'A loadout needs exactly three distinct boosters.');
    if (!boosterIds.every((id) => owned.has(`booster:${id}`))) throw new ApiError(403, 'not-owned', 'Collect each booster before equipping it.');
  }

  if (name !== undefined || avatarId !== undefined) {
    statements.push(db.prepare('UPDATE users SET username = COALESCE(?, username), avatar_id = COALESCE(?, avatar_id), updated_at = ? WHERE id = ?')
      .bind(name ?? null, (avatarId as string | undefined) ?? null, now, userId));
  }
  if (fighterId !== undefined || boosterIds !== undefined) {
    statements.push(db.prepare('UPDATE profiles SET fighter_id = COALESCE(?, fighter_id), booster_ids = COALESCE(?, booster_ids), updated_at = ? WHERE user_id = ?')
      .bind((fighterId as string | undefined) ?? null, boosterIds === undefined ? null : JSON.stringify(boosterIds), now, userId));
  }
  if (allowChallenges !== undefined) {
    statements.push(db.prepare('UPDATE profiles SET allow_challenges = ?, updated_at = ? WHERE user_id = ?').bind(allowChallenges ? 1 : 0, now, userId));
  }
  try {
    await db.batch(statements);
  } catch (error) {
    if (String(error).includes('users.username')) throw new ApiError(409, 'username-taken', 'That name is taken. Choose another.');
    throw error;
  }
  const user = await findLiveUser(db, userId);
  if (!user) throw new ApiError(401, 'account-unavailable', 'This account is no longer available.');
  return publicUser(user);
}
