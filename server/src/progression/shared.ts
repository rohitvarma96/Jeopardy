/**
 * The app's pure game rules, shared with the server: rewards, the collectible catalogue, loadouts
 * and player names. They import nothing from React Native, so the Worker bundles them as they are,
 * and the app and the server can never disagree about a reward or a valid loadout.
 */
export {
  REWARD_RULES, grantMatch, xpForLevel, type MatchSummary, type Payout, type RewardRecord, type SavedStats,
} from '../../../src/game/rewards';
export { STARTER_COLLECTION, getCollectible, isCollectibleId, type CollectibleId } from '../../../src/data/collectibles';
export { DEFAULT_FIGHTER_ID, isFighterId } from '../../../src/data/fighters';
export { DEFAULT_LOADOUT } from '../../../src/data/boosters';
export { isValidLoadout } from '../../../src/features/loadout/loadout';
export { isAvatarId, normalizeUsername, usernameError } from '../../../src/data/player';
export type { BattleOutcome, Side } from '../../../src/game/battle/types';
export type { BoosterId } from '../../../src/game/types/booster';
export type { FighterId } from '../../../src/game/types/fighter';
export type { PlayerProfile } from '../../../src/game/types/player';
