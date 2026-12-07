import type { QueueStatus } from '../features/online-match/protocol';
import { apiRequest } from './api';

/** Open challenge: joins the matchmaking queue, or keeps the search alive (call every QUEUE_POLL_MS). */
export const seekMatch = () => apiRequest<QueueStatus>('/v1/queue', { method: 'POST' });

/** Stops searching. */
export const leaveQueue = () => apiRequest<{ left: boolean }>('/v1/queue', { method: 'DELETE' });
