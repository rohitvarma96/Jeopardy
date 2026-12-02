import { ApiError } from '../http';
import { findMatch } from './history';
import { loadProgression } from './profile';
import { getCollectible, REWARD_RULES, type CollectibleId } from './shared';

type CapsuleRow = { id: string; user_id: string; match_id: string; collectible_id: string; opened_at: number | null };

/**
 * Opens one of the player's chests. A new item joins the collection; an item already owned becomes
 * shards (5 common, 15 rare, 40 epic). A chest opens once: a second open, even at the same moment,
 * returns the same reveal and grants nothing more. Returns the match record and the progression.
 */
export async function openCapsule(db: D1Database, userId: string, capsuleId: string, now = Date.now()) {
  const capsule = await db.prepare('SELECT id, user_id, match_id, collectible_id, opened_at FROM capsules WHERE id = ? AND user_id = ?')
    .bind(capsuleId, userId).first<CapsuleRow>();
  if (!capsule) throw new ApiError(404, 'capsule-not-found', 'No such chest.');
  let opened = false;
  if (capsule.opened_at === null) {
    const item = getCollectible(capsule.collectible_id as CollectibleId), token = crypto.randomUUID();
    const owned = 'EXISTS (SELECT 1 FROM inventory WHERE user_id = ? AND item_id = ?)';
    const mine = 'EXISTS (SELECT 1 FROM capsules WHERE id = ? AND open_token = ?)';
    const [reveal] = await db.batch([
      // Duplicate or new is decided against the inventory inside the transaction that opens it.
      db.prepare(`UPDATE capsules SET opened_at = ?, open_token = ?,
          duplicate = CASE WHEN ${owned} THEN 1 ELSE 0 END, shards = CASE WHEN ${owned} THEN ? ELSE 0 END
        WHERE id = ? AND opened_at IS NULL`).bind(now, token, userId, item.id, userId, item.id, REWARD_RULES.shards[item.rarity], capsuleId),
      db.prepare(`UPDATE profiles SET shards = shards + (SELECT shards FROM capsules WHERE id = ?), updated_at = ?
        WHERE user_id = ? AND ${mine}`).bind(capsuleId, now, userId, capsuleId, token),
      db.prepare(`INSERT OR IGNORE INTO inventory (user_id, item_id, acquired_at, source)
        SELECT ?, ?, ?, 'capsule' WHERE ${mine}`).bind(userId, item.id, now, capsuleId, token),
    ]);
    opened = reveal.meta.changes === 1;
  }
  const record = await findMatch(db, userId, capsule.match_id);
  if (!record) throw new ApiError(404, 'capsule-not-found', 'No such chest.');
  return { opened, record, progression: await loadProgression(db, userId) };
}
