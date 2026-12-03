import { ensureProfile } from '../progression/profile';
import type { AvatarId, BoosterLoadout, PlayerCard } from './shared';

/**
 * A player as a match seat sees them: name, avatar, level and their saved Brawler and boosters,
 * read from the server's own records (never from the app), so equipment is always owned and valid.
 */
export async function playerCard(db: D1Database, userId: string): Promise<PlayerCard | null> {
  await ensureProfile(db, userId);
  const row = await db.prepare(`SELECT u.id, u.username, u.avatar_id, p.level, p.fighter_id, p.booster_ids
    FROM users u JOIN profiles p ON p.user_id = u.id WHERE u.id = ? AND u.deleted_at IS NULL`).bind(userId)
    .first<{ id: string; username: string; avatar_id: string; level: number; fighter_id: string; booster_ids: string }>();
  return row && {
    userId: row.id, name: row.username, avatarId: row.avatar_id as AvatarId, level: row.level,
    fighterId: row.fighter_id as PlayerCard['fighterId'], boosterIds: JSON.parse(row.booster_ids) as BoosterLoadout,
  };
}
