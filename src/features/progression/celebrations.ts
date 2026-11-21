import type { RewardRecord } from '../../game/rewards';
import { careerMilestones } from './career';

// Route modules can load lazily (web splits each route), so the root layout records launch time.
const moduleLoadedAt = Date.now();
let sessionStartedAt: number | null = null;
const presented = new Set<string>();

/** Called once at boot by the root layout; later calls keep the first time. */
export function beginCareerSession(at = Date.now()) {
  sessionStartedAt ??= at;
}

/**
 * The latest saved, non-forfeit result if it was earned during this app session and Career has not
 * presented it yet. Older records, forfeits and repeat visits are receipts: no XP fill or stamps.
 */
export function freshCareerRecord(matches: readonly RewardRecord[], startedAt = sessionStartedAt ?? moduleLoadedAt): RewardRecord | null {
  const latest = matches[0];
  if (!latest || latest.outcome.reason === 'forfeit' || latest.endedAtMs < startedAt || presented.has(latest.matchId)) return null;
  return latest;
}

export function markCareerPresented(matchId: string) {
  presented.add(matchId);
}

/**
 * Milestones that the latest record itself completed. Roster size changes through chests, not the
 * match, so the collection milestone is never attributed to a result.
 */
export function milestonesCompletedBy(matches: readonly RewardRecord[], ownedBrawlers: number) {
  const before = careerMilestones(matches.slice(1), ownedBrawlers);
  return careerMilestones(matches, ownedBrawlers).filter((milestone, index) =>
    milestone.id !== 'collector' && milestone.value >= milestone.goal && before[index].value < before[index].goal);
}
