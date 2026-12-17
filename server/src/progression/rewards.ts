import type { Env } from '../env';
import { rateMatch } from '../rating/ratings';
import { ensureProfile, type ProfileRow } from './profile';
import {
  grantMatch, xpForLevel, type BattleOutcome, type Payout, type BoosterId, type FighterId, type MatchSummary, type PlayerProfile,
  type SavedStats, type Side,
} from './shared';

/** One seat of a finished match. A bot has no user and earns nothing. */
export type SeatResult = {
  userId: string | null; isBot: boolean; name: string; fighterId: FighterId; boosterIds: readonly BoosterId[];
  hp: number; stats: SavedStats; bestCombo: number; boostersUsed: BoosterId[];
  /** Correct answers faster than the match room's FAST_ANSWER_MS (live matches only). */
  fastAnswers?: number;
};

/** A finished match as the server records it. Seats and the winner are engine seats. */
export type FinishedMatch = {
  matchId: string; mode: string; seed: number; rulesVersion: number;
  startedAt: number; endedAt: number; startingHp: number;
  outcome: BattleOutcome;
  seats: Record<Side, SeatResult>;
};

const other = (side: Side): Side => side === 'player' ? 'opponent' : 'player';

/** The match as one seat sees it: that seat is `player`, as in the app's own history. */
export function summaryFor(match: FinishedMatch, seat: Side): MatchSummary {
  const fighter = (side: Side): MatchSummary['fighters']['player'] => {
    const result = match.seats[side];
    return {
      name: result.name, fighterId: result.fighterId, hp: result.hp, score: result.stats.damageDealt,
      stats: { ...result.stats }, bestCombo: result.bestCombo, boostersUsed: [...result.boostersUsed],
    };
  };
  const winner = match.outcome.winner === null ? null : match.outcome.winner === seat ? 'player' : 'opponent';
  return {
    matchId: match.matchId, seed: match.seed, endedAtMs: match.endedAt, startingHp: match.startingHp,
    outcome: { ...match.outcome, winner, atMs: match.endedAt } as BattleOutcome,
    fighters: { player: fighter(seat), opponent: fighter(other(seat)) },
  };
}

/**
 * The seed a chest's contents are rolled from: HMAC-SHA256 of the user and match under the server's
 * secret. Nobody without the secret can predict a drop from the match seed.
 */
export async function capsuleSeed(env: Env, userId: string, matchId: string) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(env.JWT_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`capsule-v1|${userId}|${matchId}`));
  return new DataView(mac).getUint32(0);
}

const GRANT_ATTEMPTS = 4;

/**
 * Grants one user's rewards for one match: XP, coins, a level-up and (unless they forfeited) a
 * chest. A grant happens at most once per (user, match), however often or concurrently it is
 * called: the ledger row is the claim, and the profile and chest are written only by the request
 * whose claim went in. Returns whether this call granted.
 */
export async function grantRewards(env: Env, userId: string, summary: MatchSummary, now = Date.now(), payout: Payout = 'full') {
  const db = env.DB;
  await ensureProfile(db, userId, now);
  const seed = await capsuleSeed(env, userId, summary.matchId);
  for (let attempt = 0; attempt < GRANT_ATTEMPTS; attempt++) {
    const done = await db.prepare("SELECT 1 FROM reward_ledger WHERE user_id = ? AND match_id = ? AND kind = 'match'")
      .bind(userId, summary.matchId).first();
    if (done) return { granted: false };
    const row = await db.prepare('SELECT * FROM profiles WHERE user_id = ?').bind(userId).first<ProfileRow>();
    if (!row) throw new Error('The profile disappeared during a grant.');
    const before: PlayerProfile = {
      id: userId, username: '', rank: '', level: row.level, xp: row.xp, xpForNextLevel: xpForLevel(row.level),
      coins: row.coins, shards: row.shards,
    };
    const { profile, record } = grantMatch(before, summary, seed, payout);
    const claim = crypto.randomUUID();
    const claimed = 'EXISTS (SELECT 1 FROM reward_ledger WHERE id = ?)';
    const [ledger] = await db.batch([
      // The claim goes in only if the profile is still the one these rewards were computed from.
      db.prepare(`INSERT OR IGNORE INTO reward_ledger (id, user_id, match_id, kind, xp, coins, shards, created_at, level_before, level_after)
        SELECT ?, ?, ?, 'match', ?, ?, 0, ?, ?, ?
        WHERE EXISTS (SELECT 1 FROM profiles WHERE user_id = ? AND level = ? AND xp = ? AND coins = ?)`)
        .bind(claim, userId, summary.matchId, record.xp, record.coins, now, record.levelBefore, record.levelAfter,
          userId, row.level, row.xp, row.coins),
      db.prepare(`UPDATE profiles SET level = ?, xp = ?, coins = ?, updated_at = ? WHERE user_id = ? AND ${claimed}`)
        .bind(profile.level, profile.xp, profile.coins, now, userId, claim),
      ...(record.capsule ? [db.prepare(`INSERT OR IGNORE INTO capsules (id, user_id, match_id, collectible_id, created_at)
        SELECT ?, ?, ?, ?, ? WHERE ${claimed}`).bind(crypto.randomUUID(), userId, summary.matchId, record.capsule.collectibleId, now, claim)] : []),
    ]);
    if (ledger.meta.changes === 1) return { granted: true };
    // Either another request granted this match (the next check returns) or the profile moved on.
  }
  throw new Error('Could not grant the match rewards: the profile kept changing.');
}

/**
 * Records a finished match and grants each player's rewards (Phase 7's match finish calls this;
 * in Phase 6 test fixtures and the dev endpoint do). Recording and granting are both idempotent,
 * so a retried finish changes nothing.
 */
export async function recordMatch(env: Env, match: FinishedMatch, now = Date.now()) {
  const db = env.DB;
  const seat = (side: Side) => {
    const result = match.seats[side];
    const stats = { ...result.stats, bestCombo: result.bestCombo, boostersUsed: result.boostersUsed };
    return db.prepare(`INSERT OR IGNORE INTO match_players (match_id, seat, user_id, is_bot, display_name, fighter_id, booster_ids, final_hp, score, stats, fast_answers)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(match.matchId, side, result.userId, result.isBot ? 1 : 0, result.name,
      result.fighterId, JSON.stringify(result.boosterIds), result.hp, result.stats.damageDealt, JSON.stringify(stats), result.fastAnswers ?? 0);
  };
  await db.batch([
    db.prepare(`INSERT OR IGNORE INTO matches (id, mode, seed, rules_version, status, created_at, started_at, ended_at, end_reason, winner_seat, starting_hp, decided_by)
      VALUES (?, ?, ?, ?, 'finished', ?, ?, ?, ?, ?, ?, ?)`).bind(match.matchId, match.mode, match.seed, match.rulesVersion, now,
      match.startedAt, match.endedAt, match.outcome.reason, match.outcome.winner, match.startingHp, match.outcome.decidedBy ?? null),
    seat('player'), seat('opponent'),
  ]);
  for (const side of ['player', 'opponent'] as const) {
    const userId = match.seats[side].userId;
    // Friendly matches between players pay XP only (no coins or chests to farm with a second account).
    if (userId && !match.seats[side].isBot) await grantRewards(env, userId, summaryFor(match, side), now, match.mode === 'friendly' ? 'xp-only' : 'full');
  }
  // Open challenge moves each player's skill rating (Phase 9); friend matches do not.
  await rateMatch(env, match, now);
}
