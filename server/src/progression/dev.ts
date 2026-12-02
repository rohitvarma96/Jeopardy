import type { Env } from '../env';
import { findLiveUser } from '../auth/sessions';
import { ApiError } from '../http';
import { recordMatch, type FinishedMatch } from './rewards';
import { DEFAULT_FIGHTER_ID, DEFAULT_LOADOUT } from './shared';

export type SampleResult = 'win' | 'loss' | 'draw';

/**
 * Development and staging only: records a finished match against a bot for the caller and grants
 * its rewards, exactly as a real match will in Phase 7. It lets the app's result, chest and Career
 * screens be tried against the real server before online matches exist. Production answers 404.
 */
export async function grantSampleMatch(env: Env, userId: string, result: SampleResult, now = Date.now()) {
  if (env.ENVIRONMENT === 'production') throw new ApiError(404, 'not-found', 'No such endpoint.');
  const user = await findLiveUser(env.DB, userId);
  if (!user) throw new ApiError(401, 'account-unavailable', 'This account is no longer available.');
  const profile = await env.DB.prepare('SELECT fighter_id, booster_ids FROM profiles WHERE user_id = ?').bind(userId)
    .first<{ fighter_id: string; booster_ids: string }>();
  const won = result === 'win', drew = result === 'draw';
  const stats = (correct: number, damage: number) => ({
    correct, wrong: 15 - correct - 1, timeouts: 1, damageDealt: damage, attacksBlocked: 1, correctTimeMs: correct * 4200,
  });
  const match: FinishedMatch = {
    matchId: `sample-${crypto.randomUUID()}`, mode: 'sample', seed: crypto.getRandomValues(new Uint32Array(1))[0],
    rulesVersion: 2, startedAt: now - 75_000, endedAt: now, startingHp: 100,
    outcome: drew ? { winner: null, reason: 'draw', atMs: now }
      : { winner: won ? 'player' : 'opponent', reason: 'knockout', atMs: now },
    seats: {
      player: {
        userId, isBot: false, name: user.username, fighterId: (profile?.fighter_id ?? DEFAULT_FIGHTER_ID) as FinishedMatch['seats']['player']['fighterId'],
        boosterIds: profile ? JSON.parse(profile.booster_ids) : DEFAULT_LOADOUT,
        hp: won ? 34 : drew ? 40 : 0, stats: stats(won ? 11 : drew ? 9 : 7, won || drew ? 100 : 66), bestCombo: won ? 5 : 3, boostersUsed: [],
      },
      opponent: {
        userId: null, isBot: true, name: 'Training Bot', fighterId: 'frost', boosterIds: DEFAULT_LOADOUT,
        hp: won ? 0 : drew ? 40 : 28, stats: stats(won ? 7 : drew ? 9 : 10, won ? 66 : drew ? 60 : 100), bestCombo: 3, boostersUsed: [],
      },
    },
  };
  await recordMatch(env, match, now);
  return match.matchId;
}
