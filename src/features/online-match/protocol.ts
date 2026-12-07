/**
 * The live-match protocol between the app and the Match Durable Object (online plan, Phases 7-9).
 * Types and timings only, shared word for word by the app and the Cloudflare Worker.
 *
 * One WebSocket per player per match. The server owns everything: it runs the draft, the VS ready-up
 * and the battle engine, and after every change sends each seat its own snapshot (`state`), built
 * with the same per-seat filters the app uses offline, so a seat never receives the correct answer
 * before its own answer is final, nor the rival's hidden choices.
 */
import type { BattleView } from '../../game/battle/view';
import type { Side } from '../../game/battle/types';
import type { BoosterId, BoosterLoadout } from '../../game/types/booster';
import type { FighterId } from '../../game/types/fighter';
import type { CategoryId, DraftCategory } from '../../game/types/match';
import type { AvatarId } from '../../game/types/player';
import type { DraftView } from '../category-draft/simultaneous';

export const MATCH_PROTOCOL_VERSION = 1;
/** VS: the battle starts when both players are ready, or after this long at most. */
export const VS_MAX_MS = 10_000;
/** A player whose connection is gone this long loses the match (or, before the battle, the match is called off). */
export const AWAY_FORFEIT_MS = 30_000;
/** Network allowance: an answer counts up to this much earlier than it reached the server (half the round trip, capped). */
export const LATENCY_ALLOWANCE_MS = 150;
/** An invite code works for 10 minutes; a direct challenge waits 60 seconds for an answer. */
export const CODE_TTL_MS = 10 * 60_000;
export const INVITE_TTL_MS = 60_000;
export const PING_INTERVAL_MS = 5_000;

/**
 * Open challenge (matchmaking): the app asks the queue every QUEUE_POLL_MS while it searches; a
 * player not heard from for QUEUE_STALE_MS has left the queue. Nobody found after a random 15-25 s:
 * the rival is a bot. A matched player who never connects within NO_SHOW_MS calls the match off.
 */
export const QUEUE_POLL_MS = 2_000;
export const QUEUE_STALE_MS = 8_000;
export const BOT_AFTER_MS = { min: 15_000, max: 25_000 } as const;
export const NO_SHOW_MS = 12_000;

/** A friendly match (Friend Challenge: XP only) or an open challenge (matchmaking: full rewards). */
export type MatchMode = 'friendly' | 'open';

/** The open-challenge queue, as one player sees it. */
export type QueueStatus = { status: 'searching'; since: number } | { status: 'matched'; matchId: string };

export type RoomStatus = 'waiting' | 'draft' | 'vs' | 'battle' | 'finished' | 'cancelled';
/**
 * Why a match never started or stopped early, from the viewer's side: the code or invite ran out,
 * the friend declined, the host cancelled, the viewer left, or the rival left.
 */
export type CancelReason = 'expired' | 'declined' | 'cancelled' | 'left' | 'rival-left' | 'invalid-loadout';

/** A seat's player: who they are and what they bring (their saved Brawler and boosters). */
export type PlayerCard = {
  userId: string; name: string; avatarId: AvatarId; level: number; fighterId: FighterId; boosterIds: BoosterLoadout;
};

/** Everything one seat may know about the match right now. Times are server times. */
export type SeatSnapshot = {
  matchId: string;
  mode: MatchMode;
  status: RoomStatus;
  /** The viewer's engine seat. Views are already in the viewer's perspective ('player' = the viewer). */
  seat: Side;
  /** While waiting: the invite code (or, for a direct challenge, who was asked) and when it runs out. */
  code: string | null;
  invitee: string | null;
  expiresAt: number | null;
  me: PlayerCard;
  rival: PlayerCard | null;
  rivalConnected: boolean;
  /** When the rival's connection dropped, or null. They lose after AWAY_FORFEIT_MS. */
  rivalAwaySince: number | null;
  draft: DraftView | null;
  vs: { categories: DraftCategory[]; startsBy: number; meReady: boolean; rivalReady: boolean } | null;
  battle: BattleView | null;
  /** Once finished: whether the result is saved to both accounts (then it is in match history). */
  result: { recorded: boolean } | null;
  cancelReason: CancelReason | null;
};

export type ClientMessage =
  | { type: 'ping'; t: number; rtt?: number }
  | { type: 'draft.ban'; categoryId: CategoryId }
  | { type: 'draft.pick'; categoryId: CategoryId }
  | { type: 'ready' }
  | { type: 'answer'; questionKey: string; optionIndex: number }
  | { type: 'booster'; questionKey: string; boosterId: BoosterId }
  | { type: 'forfeit' }
  | { type: 'leave' };

export type ServerMessage =
  | { type: 'state'; serverNow: number; state: SeatSnapshot }
  | { type: 'pong'; t: number; serverNow: number }
  | { type: 'error'; code: string; message: string };

/** A live challenge from another player (Phase 8), delivered through the PlayerHub. */
export type ChallengeInvite = {
  id: string; matchId: string; expiresAt: number;
  from: { userId: string; name: string; avatarId: AvatarId; level: number };
};

export type HubMessage =
  | { type: 'invite'; invite: ChallengeInvite }
  | { type: 'invite.closed'; id: string }
  | { type: 'pong'; t: number; serverNow: number };

/** Engine seats whose player is a person; re-exported so screens need not reach into the engine. */
export type Seat = Side;
