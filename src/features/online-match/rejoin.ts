import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import { fetchLiveMatch } from '../../services/live';
import { useAccountStore } from '../../store/account-store';
import { useOnlineMatchStore } from './store';

/**
 * A match this account is still in but this device is not showing (the app restarted or was
 * closed mid-match). The Arena offers to rejoin it; the server's 30 s forfeit clock is running.
 */
export function useRejoinableMatch() {
  const online = useAccountStore((state) => state.status === 'online');
  const [matchId, setMatchId] = useState<string | null>(null);
  useFocusEffect(useCallback(() => {
    if (!online) return;
    let current = true;
    fetchLiveMatch().then((live) => {
      if (current) setMatchId(live.matchId && live.matchId !== useOnlineMatchStore.getState().matchId ? live.matchId : null);
    }, () => { /* offline: nothing to offer */ });
    return () => { current = false; };
  }, [online]));
  return matchId;
}
