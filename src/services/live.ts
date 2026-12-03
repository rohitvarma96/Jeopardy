import { apiRequest } from './api';

/** A one-minute ticket to open a live WebSocket (a match's, or the player hub's). */
export type SocketTicket = { ticket: string; expiresAt: number };

export const matchTicket = (matchId: string) =>
  apiRequest<SocketTicket>(`/v1/matches/${encodeURIComponent(matchId)}/ticket`, { method: 'POST' });

/** The match this account is playing right now, if any (to rejoin after a restart). */
export const fetchLiveMatch = () => apiRequest<{ matchId: string | null }>('/v1/live');
