import { AppState } from 'react-native';
import { create } from 'zustand';

import { eventId, type BattleView } from '../../game/battle';
import type { BoosterId } from '../../game/types/booster';
import type { CategoryId } from '../../game/types/match';
import { matchTicket } from '../../services/live';
import { noteAsked, type AskedQuestion } from '../questions/asked';
import { usePlayerStore } from '../../store/player-store';
import type { ClientMessage, SeatSnapshot, ServerMessage } from './protocol';
import { openLiveSocket, type LiveSocket, type SocketStatus } from './socket';

type OnlineMatchState = {
  matchId: string | null;
  /** The server's latest snapshot for this player. */
  snapshot: SeatSnapshot | null;
  /** Local time the snapshot arrived (timers count down from here). */
  receivedAt: number;
  /** Server clock minus local clock, to show server deadlines locally. */
  offset: number;
  connection: SocketStatus | 'idle';
  /** When this device first saw each battle event (the arena queues strikes from these). */
  arrivals: Readonly<Record<string, number>>;
  error: { code: string; message: string } | null;
  /** The finished match is saved and the player's history has been reloaded: the result can open. */
  historyReady: boolean;
  /** The questions this player was asked, for "Report a question" on the result screen. */
  asked: readonly AskedQuestion[];
};

type OnlineMatchActions = {
  /** Connects to a match (again, after a restart or drop). */
  join: (matchId: string) => void;
  ban: (categoryId: CategoryId) => void;
  pick: (categoryId: CategoryId) => void;
  ready: () => void;
  answer: (optionIndex: number) => void;
  activateBooster: (boosterId: BoosterId) => void;
  forfeit: () => void;
  /** Withdraws an invite or walks out before the battle; the server calls the match off. */
  leave: () => void;
  reset: () => void;
};

const initial: OnlineMatchState = {
  matchId: null, snapshot: null, receivedAt: 0, offset: 0, connection: 'idle', arrivals: {}, error: null, historyReady: false, asked: [],
};

let socket: LiveSocket<ClientMessage> | null = null;
/** Whether a ping has measured the server clock for this connection (better than a snapshot's estimate). */
let clockMeasured = false;
// Coming back to the foreground reconnects at once instead of waiting out the backoff.
AppState.addEventListener?.('change', (state) => { if (state === 'active') socket?.wake(); });

/**
 * The live match this device is playing (online plan, Phase 7). The server is the referee; this
 * store only keeps its latest snapshot for this player, sends the player's actions, and notes when
 * each battle event arrived so the arena can play it.
 */
export const useOnlineMatchStore = create<OnlineMatchState & OnlineMatchActions>()((set, get) => {
  const send = (message: ClientMessage) => {
    if (socket?.send(message)) set({ error: null });
    else set({ error: { code: 'offline', message: 'Reconnecting. Try again in a moment.' } });
  };
  const receive = (matchId: string, message: ServerMessage) => {
    if (get().matchId !== matchId) return;
    if (message.type === 'error') {
      set({ error: { code: message.code, message: message.message } });
      return;
    }
    if (message.type !== 'state') return;
    const now = Date.now();
    const { arrivals, snapshot: previous, error, historyReady } = get();
    const fresh = (message.state.battle?.events ?? []).filter((event) => arrivals[eventId(event)] === undefined);
    // A rejected action's message stays until the question (or the stage) moves on.
    const moved = previous?.status !== message.state.status || previous?.battle?.question?.key !== message.state.battle?.question?.key
      || previous?.draft?.stage !== message.state.draft?.stage;
    set({
      snapshot: message.state,
      receivedAt: now,
      offset: clockMeasured ? get().offset : message.serverNow - now,
      arrivals: fresh.length ? { ...arrivals, ...Object.fromEntries(fresh.map((event) => [eventId(event), now])) } : arrivals,
      error: moved ? null : error,
      asked: noteAsked(get().asked, message.state.battle?.question),
    });
    if (message.state.result?.recorded && !historyReady) {
      void usePlayerStore.getState().refresh().finally(() => {
        if (get().matchId === matchId) set({ historyReady: true });
      });
    }
  };
  const questionKey = () => get().snapshot?.battle?.question?.key;

  return {
    ...initial,
    join: (matchId) => {
      if (get().matchId === matchId && socket) {
        socket.wake();
        return;
      }
      socket?.close();
      clockMeasured = false;
      set({ ...initial, matchId, connection: 'connecting' });
      socket = openLiveSocket<ServerMessage, ClientMessage>({
        path: `/ws/matches/${encodeURIComponent(matchId)}`,
        ticket: async () => (await matchTicket(matchId)).ticket,
        onMessage: (message) => receive(matchId, message),
        onStatus: (connection) => { if (get().matchId === matchId) set({ connection }); },
        onClock: ({ offset }) => {
          if (get().matchId !== matchId) return;
          clockMeasured = true;
          set({ offset });
        },
      });
    },
    ban: (categoryId) => send({ type: 'draft.ban', categoryId }),
    pick: (categoryId) => send({ type: 'draft.pick', categoryId }),
    ready: () => send({ type: 'ready' }),
    answer: (optionIndex) => {
      const key = questionKey();
      if (key) send({ type: 'answer', questionKey: key, optionIndex });
    },
    activateBooster: (boosterId) => {
      const key = questionKey();
      if (key) send({ type: 'booster', questionKey: key, boosterId });
    },
    forfeit: () => send({ type: 'forfeit' }),
    leave: () => {
      socket?.send({ type: 'leave' });
    },
    reset: () => {
      socket?.close();
      socket = null;
      set(initial);
    },
  };
});

/**
 * The battle view as of `now`: the server's snapshot with the question timer run down by the time
 * since it arrived (and boosters unavailable once it reaches zero), so the countdown moves smoothly
 * between server updates. The server still decides when time is up.
 */
export function liveBattleView(snapshot: SeatSnapshot | null, receivedAt: number, now: number): BattleView | null {
  const view = snapshot?.battle;
  if (!view?.question || view.question.status !== 'answering') return view ?? null;
  const remainingMs = Math.max(0, view.question.remainingMs - Math.max(0, now - receivedAt));
  return {
    ...view,
    question: { ...view.question, remainingMs },
    boosters: remainingMs > 0 ? view.boosters : view.boosters.map((booster) => ({ ...booster, canActivate: false })),
  };
}

/** A server time as a local time. */
export const toLocalTime = (serverTime: number, offset: number) => serverTime - offset;
