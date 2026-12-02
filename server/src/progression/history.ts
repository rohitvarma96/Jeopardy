import { getCollectible, type CollectibleId } from './shared';

/** A chest as the app sees it. Its contents stay on the server until it is opened. */
export type CapsuleView = { id: string; opened: boolean; duplicate: boolean; shards: number; collectibleId: CollectibleId | null };

/** One finished match from the requesting player's side: they are always `player`. */
export type MatchRecord = {
  matchId: string; mode: string; seed: number; endedAtMs: number; startingHp: number;
  outcome: { winner: 'player' | 'opponent' | null; reason: string; atMs: number; decidedBy?: string };
  fighters: Record<'player' | 'opponent', {
    name: string; fighterId: string; hp: number; score: number;
    stats: Record<string, number>; bestCombo: number; boostersUsed: string[];
  }>;
  xp: number; coins: number; levelBefore: number; levelAfter: number;
  capsule: CapsuleView | null;
};

type Row = {
  id: string; mode: string; seed: number; ended_at: number; end_reason: string; winner_seat: string | null;
  decided_by: string | null; starting_hp: number | null; my_seat: string;
  my_name: string; my_fighter: string; my_hp: number | null; my_score: number | null; my_stats: string | null;
  their_name: string; their_fighter: string; their_hp: number | null; their_score: number | null; their_stats: string | null;
  xp: number | null; coins: number | null; level_before: number | null; level_after: number | null;
  capsule_id: string | null; collectible_id: string | null; opened_at: number | null; duplicate: number | null; shards: number | null;
};

const SELECT = `SELECT m.id, m.mode, m.seed, m.ended_at, m.end_reason, m.winner_seat, m.decided_by, m.starting_hp,
    me.seat AS my_seat, me.display_name AS my_name, me.fighter_id AS my_fighter, me.final_hp AS my_hp, me.score AS my_score, me.stats AS my_stats,
    them.display_name AS their_name, them.fighter_id AS their_fighter, them.final_hp AS their_hp, them.score AS their_score, them.stats AS their_stats,
    l.xp, l.coins, l.level_before, l.level_after,
    c.id AS capsule_id, c.collectible_id, c.opened_at, c.duplicate, c.shards
  FROM match_players me
  JOIN matches m ON m.id = me.match_id
  JOIN match_players them ON them.match_id = me.match_id AND them.seat <> me.seat
  LEFT JOIN reward_ledger l ON l.user_id = me.user_id AND l.match_id = m.id AND l.kind = 'match'
  LEFT JOIN capsules c ON c.user_id = me.user_id AND c.match_id = m.id
  WHERE me.user_id = ? AND m.status = 'finished'`;

function fighter(name: string, fighterId: string, hp: number | null, score: number | null, stats: string | null) {
  const { bestCombo = 0, boostersUsed = [], ...counts } = stats ? JSON.parse(stats) as Record<string, unknown> : {};
  return {
    name, fighterId, hp: hp ?? 0, score: score ?? 0,
    stats: counts as Record<string, number>, bestCombo: bestCombo as number, boostersUsed: boostersUsed as string[],
  };
}

function toRecord(row: Row): MatchRecord {
  const winner = row.winner_seat === null ? null : row.winner_seat === row.my_seat ? 'player' : 'opponent';
  const opened = row.opened_at !== null;
  return {
    matchId: row.id, mode: row.mode, seed: row.seed, endedAtMs: row.ended_at, startingHp: row.starting_hp ?? 0,
    outcome: { winner, reason: row.end_reason, atMs: row.ended_at, ...(row.decided_by ? { decidedBy: row.decided_by } : {}) },
    fighters: {
      player: fighter(row.my_name, row.my_fighter, row.my_hp, row.my_score, row.my_stats),
      opponent: fighter(row.their_name, row.their_fighter, row.their_hp, row.their_score, row.their_stats),
    },
    xp: row.xp ?? 0, coins: row.coins ?? 0, levelBefore: row.level_before ?? 1, levelAfter: row.level_after ?? 1,
    capsule: row.capsule_id === null ? null : {
      id: row.capsule_id, opened, duplicate: row.duplicate === 1, shards: row.shards ?? 0,
      // Unopened, the contents stay secret.
      collectibleId: opened && row.collectible_id ? getCollectible(row.collectible_id as CollectibleId).id : null,
    },
  };
}

export const HISTORY_LIMIT = 50;

/** The player's finished matches, newest first. `before` pages back by end time. */
export async function listMatches(db: D1Database, userId: string, { limit = HISTORY_LIMIT, before }: { limit?: number; before?: number } = {}) {
  const rows = before === undefined
    ? await db.prepare(`${SELECT} ORDER BY m.ended_at DESC LIMIT ?`).bind(userId, limit).all<Row>()
    : await db.prepare(`${SELECT} AND m.ended_at < ? ORDER BY m.ended_at DESC LIMIT ?`).bind(userId, before, limit).all<Row>();
  return rows.results.map(toRecord);
}

/** One of the player's matches, or null if they did not play it. */
export async function findMatch(db: D1Database, userId: string, matchId: string) {
  const row = await db.prepare(`${SELECT} AND m.id = ?`).bind(userId, matchId).first<Row>();
  return row ? toRecord(row) : null;
}
