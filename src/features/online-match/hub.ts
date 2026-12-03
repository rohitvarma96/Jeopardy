import { AppState } from 'react-native';
import { create } from 'zustand';

import { ApiRequestError } from '../../services/api';
import { acceptChallenge, declineChallenge, hubTicket } from '../../services/challenges';
import type { ChallengeInvite, HubMessage } from './protocol';
import { openLiveSocket, type LiveSocket, type SocketStatus } from './socket';

type HubState = {
  connection: SocketStatus | 'idle';
  /** Challenges waiting for this player, oldest first. */
  invites: ChallengeInvite[];
  /** Server clock minus local clock (invite deadlines are server times). */
  offset: number;
  /** The invite being accepted right now. */
  busy: string | null;
  error: string | null;
  /** Opens the hub connection (the account is online). */
  start: () => void;
  stop: () => void;
  /** Accepts a challenge: the match id to open, or null if it was gone. */
  accept: (invite: ChallengeInvite) => Promise<string | null>;
  decline: (invite: ChallengeInvite) => void;
  dismissError: () => void;
};

let socket: LiveSocket<never> | null = null;
AppState.addEventListener?.('change', (state) => { if (state === 'active') socket?.wake(); });

const without = (invites: ChallengeInvite[], id: string) => invites.filter((invite) => invite.id !== id);

/**
 * The player hub (online plan, Phase 8): while the app is open and the account is online, a
 * WebSocket to the server marks this player online and brings friends' challenges in at once.
 */
export const useHubStore = create<HubState>()((set, get) => ({
  connection: 'idle', invites: [], offset: 0, busy: null, error: null,
  start: () => {
    if (socket) return;
    socket = openLiveSocket<HubMessage, never>({
      path: '/ws/hub',
      ticket: async () => (await hubTicket()).ticket,
      onStatus: (connection) => set({ connection }),
      onClock: ({ offset }) => set({ offset }),
      onMessage: (message) => {
        if (message.type === 'invite') {
          const { invites } = get();
          if (!invites.some((invite) => invite.id === message.invite.id)) set({ invites: [...invites, message.invite] });
        } else if (message.type === 'invite.closed') {
          set({ invites: without(get().invites, message.id) });
        }
      },
    });
  },
  stop: () => {
    socket?.close();
    socket = null;
    set({ connection: 'idle', invites: [], busy: null, error: null });
  },
  accept: async (invite) => {
    set({ busy: invite.id, error: null });
    try {
      const { matchId } = await acceptChallenge(invite.id);
      set({ invites: without(get().invites, invite.id) });
      return matchId;
    } catch (error) {
      const gone = error instanceof ApiRequestError && (error.status === 404 || error.status === 410);
      set({
        invites: gone ? without(get().invites, invite.id) : get().invites,
        error: gone ? 'That challenge is no longer open.' : 'Could not accept the challenge. Check your connection and try again.',
      });
      return null;
    } finally {
      set({ busy: null });
    }
  },
  decline: (invite) => {
    set({ invites: without(get().invites, invite.id) });
    void declineChallenge(invite.id).catch(() => { /* it runs out on its own */ });
  },
  dismissError: () => set({ error: null }),
}));
