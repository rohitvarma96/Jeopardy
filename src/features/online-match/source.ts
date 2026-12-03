import { useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';

import type { BattleSource } from '../../components/battle/BattleScreen';
import { routes } from '../../navigation/routes';
import type { BattleActions } from '../battle/actions';
import { leaveBattle } from '../battle/session';
import { AWAY_FORFEIT_MS } from './protocol';
import { liveBattleView, toLocalTime, useOnlineMatchStore } from './store';

const onlineActions: BattleActions = {
  answer: (optionIndex) => useOnlineMatchStore.getState().answer(optionIndex),
  activateBooster: (boosterId) => useOnlineMatchStore.getState().activateBooster(boosterId),
};

/** The local clock, re-read every `everyMs` while `running`. */
export function useNow(running: boolean, everyMs = 250) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => setNow(Date.now()), everyMs);
    return () => clearInterval(timer);
  }, [running, everyMs]);
  return now;
}

/** Whole seconds left until a server deadline (never negative). */
export function useSecondsLeft(serverDeadline: number | null) {
  const offset = useOnlineMatchStore((state) => state.offset);
  const now = useNow(serverDeadline !== null);
  return serverDeadline === null ? 0 : Math.max(0, Math.ceil((toLocalTime(serverDeadline, offset) - now) / 1000));
}

/** The live online match as a battle source: the server's view, timed down locally, and its actions. */
export function useOnlineBattleSource(): BattleSource {
  const router = useRouter();
  const snapshot = useOnlineMatchStore((state) => state.snapshot);
  const receivedAt = useOnlineMatchStore((state) => state.receivedAt);
  const arrivals = useOnlineMatchStore((state) => state.arrivals);
  const error = useOnlineMatchStore((state) => state.error);
  const connection = useOnlineMatchStore((state) => state.connection);
  const historyReady = useOnlineMatchStore((state) => state.historyReady);
  const live = snapshot?.status === 'battle';
  const now = useNow(live);
  const view = useMemo(() => liveBattleView(snapshot, receivedAt, now), [snapshot, receivedAt, now]);
  const awaySeconds = useSecondsLeft(live && snapshot?.rivalAwaySince ? snapshot.rivalAwaySince + AWAY_FORFEIT_MS : null);
  const notice = connection === 'reconnecting' ? 'Connection lost. Reconnecting...'
    : live && snapshot?.rivalAwaySince ? `${snapshot.rival?.name ?? 'Rival'} disconnected. They lose in ${awaySeconds} s` : null;
  const matchId = snapshot?.matchId;
  return {
    view, arrivals, error: error?.message ?? null, actions: onlineActions, notice,
    forfeit: () => useOnlineMatchStore.getState().forfeit(),
    leave: () => leaveBattle(),
    openResult: matchId && historyReady ? () => router.replace({ pathname: routes.result, params: { matchId } }) : null,
  };
}
