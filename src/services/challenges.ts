import type { ChallengeInvite } from '../features/online-match/protocol';
import type { AvatarId } from '../game/types/player';
import { apiRequest } from './api';
import type { SocketTicket } from './live';

/** A challenge just made: an invite code to share, or a direct challenge to one player. */
export type CreatedChallenge = { id: string; code: string | null; matchId: string; expiresAt: number; toUserId: string | null; link: string | null };
export type FoundPlayer = { id: string; username: string; avatarId: AvatarId; level: number; online: boolean };

/** With a player id: challenge them directly (they must be online). Without: make an invite code. */
export const createChallenge = (toUserId?: string) =>
  apiRequest<{ challenge: CreatedChallenge }>('/v1/challenges', { body: toUserId ? { toUserId } : {} });

/** Joins with an invite code, or accepts a direct challenge by its id. */
export const acceptChallenge = (ref: string) =>
  apiRequest<{ matchId: string }>(`/v1/challenges/${encodeURIComponent(ref)}/accept`, { method: 'POST' });

export const declineChallenge = (id: string) =>
  apiRequest<{ closed: boolean }>(`/v1/challenges/${encodeURIComponent(id)}/decline`, { method: 'POST' });

export const fetchIncomingChallenges = () => apiRequest<{ invites: ChallengeInvite[] }>('/v1/challenges/incoming');

export const searchPlayers = (query: string) =>
  apiRequest<{ players: FoundPlayer[] }>(`/v1/players/search?q=${encodeURIComponent(query)}`);

export const blockPlayer = (id: string) => apiRequest<{ blocked: true }>(`/v1/players/${encodeURIComponent(id)}/block`, { method: 'POST' });

export const hubTicket = () => apiRequest<SocketTicket>('/v1/hub/ticket', { method: 'POST' });

/** What a player typed as an invite code, tidied: capitals only, no spaces or dashes. */
export const tidyCode = (text: string) => text.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
