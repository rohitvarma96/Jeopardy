import type { Env } from '../env';
import type { FinishedMatch } from '../progression/rewards';
import { otherSide, SIDES, type Side } from '../match/shared';
import { START_RATING, updateRating, type Rating } from './glicko2';

/** Which rating a match mode changes. Friend matches and Practice change none (online plan, Phases 8-9). */
export const RATING_QUEUE: Readonly<Record<string, string | undefined>> = { open: 'quick' };
/** Ratings belong to the pre-season until Ranked brings seasons (migration 0007). */
export const CURRENT_SEASON = 'preseason';

type RatingRow = Rating & { wins: number; losses: number; draws: number };
const ATTEMPTS = 4;

/**
 * Rates a finished match (called with its rewards, in recordMatch): each human's Glicko-2 rating
 * moves by the result against the rival's rating from before the match. A bot has no rating: the
 * player is rated as if against an equal (their own rating). Draw 0.5; a forfeit is a loss.
 * Each player is rated at most once per match, however often the finish is retried.
 */
export async function rateMatch(env: Env, match: FinishedMatch, now: number) {
  const queue = RATING_QUEUE[match.mode];
  if (!queue) return;
  const human = (side: Side) => !match.seats[side].isBot && match.seats[side].userId !== null;
  for (const side of SIDES.filter(human)) {
    const userId = match.seats[side].userId!;
    const rival = otherSide(side);
    const score = match.outcome.winner === null ? 0.5 : match.outcome.winner === side ? 1 : 0;
    await rateOne(env, userId, match.matchId, queue, score, human(rival) ? match.seats[rival].userId! : null, now);
  }
}

async function current(env: Env, userId: string, queue: string) {
  return env.DB.prepare('SELECT rating, rd, volatility, wins, losses, draws FROM ratings WHERE user_id = ? AND season_id = ? AND queue = ?')
    .bind(userId, CURRENT_SEASON, queue).first<RatingRow>();
}

/** A rival's rating as it was before this match (already rated for it, or not yet). */
async function before(env: Env, userId: string, matchId: string, queue: string): Promise<Rating> {
  const rated = await env.DB.prepare('SELECT rating_before AS rating, rd_before AS rd, volatility_before AS volatility FROM rating_history WHERE user_id = ? AND match_id = ?')
    .bind(userId, matchId).first<Rating>();
  return rated ?? (await current(env, userId, queue)) ?? START_RATING;
}

async function rateOne(env: Env, userId: string, matchId: string, queue: string, score: number, rivalId: string | null, now: number) {
  const db = env.DB;
  for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
    const done = await db.prepare('SELECT 1 FROM rating_history WHERE user_id = ? AND match_id = ?').bind(userId, matchId).first();
    if (done) return;
    const row = await current(env, userId, queue);
    const mine: Rating = row ?? START_RATING;
    const opponent = rivalId ? await before(env, rivalId, matchId, queue) : mine;
    const next = updateRating(mine, [{ opponent, score }]);
    const games = row ? row.wins + row.losses + row.draws : -1;
    const record = {
      wins: (row?.wins ?? 0) + (score === 1 ? 1 : 0), losses: (row?.losses ?? 0) + (score === 0 ? 1 : 0), draws: (row?.draws ?? 0) + (score === 0.5 ? 1 : 0),
    };
    const claim = crypto.randomUUID();
    const [history] = await db.batch([
      // The claim goes in only if the rating is still the one this result was computed from.
      db.prepare(`INSERT OR IGNORE INTO rating_history (user_id, match_id, season_id, queue, rating_before, rd_before, volatility_before,
          rating_after, rd_after, volatility_after, score, against_bot, claim, created_at)
        SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
        WHERE COALESCE((SELECT wins + losses + draws FROM ratings WHERE user_id = ? AND season_id = ? AND queue = ?), -1) = ?`)
        .bind(userId, matchId, CURRENT_SEASON, queue, mine.rating, mine.rd, mine.volatility, next.rating, next.rd, next.volatility,
          score, rivalId ? 0 : 1, claim, now, userId, CURRENT_SEASON, queue, games),
      db.prepare(`INSERT INTO ratings (user_id, season_id, queue, rating, rd, volatility, wins, losses, draws, updated_at)
        SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM rating_history WHERE user_id = ? AND match_id = ? AND claim = ?)
        ON CONFLICT (user_id, season_id, queue) DO UPDATE SET rating = excluded.rating, rd = excluded.rd, volatility = excluded.volatility,
          wins = excluded.wins, losses = excluded.losses, draws = excluded.draws, updated_at = excluded.updated_at`)
        .bind(userId, CURRENT_SEASON, queue, next.rating, next.rd, next.volatility, record.wins, record.losses, record.draws, now,
          userId, matchId, claim),
    ]);
    if (history.meta.changes === 1) return;
    // Rated for this match by another request (the next check returns), or the rating moved on: retry.
  }
  console.error('Could not rate the match: the rating kept changing', { userId, matchId });
}
