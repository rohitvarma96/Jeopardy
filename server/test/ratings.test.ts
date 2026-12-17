import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';

import { DEFAULT_LOADOUT } from '../src/progression/shared';
import { recordMatch, type FinishedMatch, type SeatResult } from '../src/progression/rewards';
import { START_RATING, updateRating } from '../src/rating/glicko2';
import { CURRENT_SEASON } from '../src/rating/ratings';
import { call, guest } from './live';

const stats = { correct: 10, wrong: 3, timeouts: 1, damageDealt: 80, attacksBlocked: 0, correctTimeMs: 30_000 };
const seat = (userId: string | null): SeatResult => ({
  userId, isBot: userId === null, name: userId ?? 'Bot', fighterId: 'arcane', boosterIds: DEFAULT_LOADOUT,
  hp: 50, stats, bestCombo: 4, boostersUsed: [],
});
function finished(mode: string, player: SeatResult, opponent: SeatResult, outcome: Partial<FinishedMatch['outcome']> = {}): FinishedMatch {
  const endedAt = Date.now();
  return {
    matchId: `m-${crypto.randomUUID()}`, mode, seed: 7, rulesVersion: 2, startedAt: endedAt - 60_000, endedAt, startingHp: 100,
    outcome: { winner: 'player', reason: 'knockout', atMs: endedAt, ...outcome } as FinishedMatch['outcome'],
    seats: { player, opponent },
  };
}
const ratingOf = (userId: string) => env.DB.prepare('SELECT rating, rd, volatility, wins, losses, draws FROM ratings WHERE user_id = ? AND season_id = ? AND queue = ?')
  .bind(userId, CURRENT_SEASON, 'quick').first<{ rating: number; rd: number; volatility: number; wins: number; losses: number; draws: number }>();

describe('Glicko-2 (src/rating/glicko2.ts)', () => {
  it("matches Glickman's published example", () => {
    const next = updateRating({ rating: 1500, rd: 200, volatility: 0.06 }, [
      { opponent: { rating: 1400, rd: 30 }, score: 1 },
      { opponent: { rating: 1550, rd: 100 }, score: 0 },
      { opponent: { rating: 1700, rd: 300 }, score: 0 },
    ]);
    expect(next.rating).toBeCloseTo(1464.06, 1);
    expect(next.rd).toBeCloseTo(151.52, 1);
    expect(next.volatility).toBeCloseTo(0.05999, 4);
  });

  it('a period without games only grows the RD, never past a new player\'s 350', () => {
    const idle = updateRating({ rating: 1600, rd: 50, volatility: 0.06 }, []);
    expect(idle.rating).toBe(1600);
    expect(idle.rd).toBeCloseTo(Math.sqrt((50 / 173.7178) ** 2 + 0.06 ** 2) * 173.7178, 6);
    expect(updateRating(START_RATING, []).rd).toBe(350);
  });

  it('beating a stronger player gains more than beating a weaker one', () => {
    const me = { rating: 1500, rd: 80, volatility: 0.06 };
    const strong = updateRating(me, [{ opponent: { rating: 1700, rd: 80 }, score: 1 }]).rating - 1500;
    const weak = updateRating(me, [{ opponent: { rating: 1300, rd: 80 }, score: 1 }]).rating - 1500;
    expect(strong).toBeGreaterThan(weak);
    expect(weak).toBeGreaterThan(0);
  });
});

describe('ratings after a match (recordMatch)', () => {
  it('Open challenge between two players: the winner gains what the loser drops, each once however often the finish is retried', async () => {
    const [winner, loser] = await Promise.all([guest(), guest()]);
    const match = finished('open', seat(winner.id), seat(loser.id));
    await recordMatch(env, match);
    await recordMatch(env, match);
    const [won, lost] = [(await ratingOf(winner.id))!, (await ratingOf(loser.id))!];
    expect(won.rating).toBeGreaterThan(1500);
    expect(won.rating - 1500).toBeCloseTo(1500 - lost.rating, 6);
    expect(won.rd).toBeLessThan(350);
    expect([won.wins, won.losses, won.draws, lost.wins, lost.losses, lost.draws]).toEqual([1, 0, 0, 0, 1, 0]);
    const history = await env.DB.prepare('SELECT user_id, rating_before, score, against_bot FROM rating_history WHERE match_id = ? ORDER BY score')
      .bind(match.matchId).all();
    expect(history.results).toEqual([
      { user_id: loser.id, rating_before: 1500, score: 0, against_bot: 0 },
      { user_id: winner.id, rating_before: 1500, score: 1, against_bot: 0 },
    ]);
  });

  it("each player is rated against the rival's rating from before the match", async () => {
    const [strong, weak] = await Promise.all([guest(), guest()]);
    for (let n = 0; n < 3; n++) await recordMatch(env, finished('open', seat(strong.id), seat((await guest()).id)));
    const strongBefore = (await ratingOf(strong.id))!;
    await recordMatch(env, finished('open', seat(weak.id), seat(strong.id)));
    const weakAfter = (await ratingOf(weak.id))!;
    const expected = updateRating(START_RATING, [{ opponent: strongBefore, score: 1 }]);
    expect(weakAfter.rating).toBeCloseTo(expected.rating, 6);
  });

  it('against a bot the player is rated as if against an equal; a forfeit is a loss', async () => {
    const me = await guest();
    await recordMatch(env, finished('open', seat(me.id), seat(null)));
    const afterWin = (await ratingOf(me.id))!;
    expect(afterWin.rating).toBeCloseTo(updateRating(START_RATING, [{ opponent: START_RATING, score: 1 }]).rating, 6);
    await recordMatch(env, finished('open', seat(null), seat(me.id), { winner: 'player', reason: 'forfeit' }));
    const afterForfeit = (await ratingOf(me.id))!;
    expect(afterForfeit.rating).toBeLessThan(afterWin.rating);
    expect([afterForfeit.wins, afterForfeit.losses]).toEqual([1, 1]);
    const bot = await env.DB.prepare('SELECT COUNT(*) AS n FROM rating_history WHERE user_id = ? AND against_bot = 1').bind(me.id).first<{ n: number }>();
    expect(bot!.n).toBe(2);
  });

  it('a draw between equals leaves the rating and narrows the RD', async () => {
    const [a, b] = await Promise.all([guest(), guest()]);
    await recordMatch(env, finished('open', seat(a.id), seat(b.id), { winner: null, reason: 'decision' }));
    const rating = (await ratingOf(a.id))!;
    expect(rating.rating).toBeCloseTo(1500, 6);
    expect(rating.rd).toBeLessThan(350);
    expect(rating.draws).toBe(1);
  });

  it('friend matches and other modes leave ratings alone', async () => {
    const [a, b] = await Promise.all([guest(), guest()]);
    await recordMatch(env, finished('friendly', seat(a.id), seat(b.id)));
    await recordMatch(env, finished('sample', seat(a.id), seat(null)));
    expect(await ratingOf(a.id)).toBeNull();
    expect(await ratingOf(b.id)).toBeNull();
  });

  it('deleting an account deletes its rating and rating history', async () => {
    const me = await guest();
    await recordMatch(env, finished('open', seat(me.id), seat(null)));
    expect((await call('/v1/me', { method: 'DELETE', token: me.token })).status).toBeLessThan(300);
    expect(await ratingOf(me.id)).toBeNull();
    const left = await env.DB.prepare('SELECT COUNT(*) AS n FROM rating_history WHERE user_id = ?').bind(me.id).first<{ n: number }>();
    expect(left!.n).toBe(0);
  });
});
