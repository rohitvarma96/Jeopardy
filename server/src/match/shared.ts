/**
 * The app's battle engine, online draft and live-match protocol, shared with the Match Durable
 * Object. They import nothing from React Native, so the server runs exactly the rules the app runs.
 */
export { createBattle, nextEventAt, step } from '../../../src/game/battle/engine';
export {
  answerKey, buildMatchQuestions, levelDistance, MatchFacts, matchSlots, MATCH_QUESTION_COUNT, QUESTION_RAMP, type QuestionSlot,
} from '../../../src/game/battle/questions';
export { QUESTIONS } from '../../../src/data/questions';
export type { Question } from '../../../src/game/types/question';
export { selectBattleView } from '../../../src/game/battle/view';
export { otherSide, SIDES, type BattleSetup, type BattleState, type Combatant, type Side } from '../../../src/game/battle/types';
export { CATEGORY_IDS } from '../../../src/data/categories';
export {
  chooseCategory, createSimultaneousDraft, DRAFT_STAGE_MS, draftCategoryIds, draftOptions, draftView, settleDraft,
  type SimultaneousDraft,
} from '../../../src/features/category-draft/simultaneous';
export {
  AWAY_FORFEIT_MS, BOT_AFTER_MS, CODE_TTL_MS, INVITE_TTL_MS, LATENCY_ALLOWANCE_MS, MATCH_PROTOCOL_VERSION, NO_SHOW_MS,
  QUEUE_STALE_MS, VS_MAX_MS,
  type CancelReason, type ChallengeInvite, type ClientMessage, type HubMessage, type MatchMode, type PlayerCard,
  type QueueStatus, type RoomStatus, type SeatSnapshot, type ServerMessage,
} from '../../../src/features/online-match/protocol';
export { BOOSTERS, isBattleBoosterId } from '../../../src/data/boosters';
export { FIGHTERS } from '../../../src/data/fighters';
export { PLAYER_AVATARS } from '../../../src/data/player';
export type { BoosterLoadout } from '../../../src/game/types/booster';
export type { CategoryId } from '../../../src/game/types/match';
export type { AvatarId } from '../../../src/game/types/player';
