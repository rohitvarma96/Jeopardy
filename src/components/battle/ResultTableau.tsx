import { useEffect, useRef, useState } from 'react';
import { cancelAnimation, Easing, useSharedValue, withTiming } from 'react-native-reanimated';

import type { RewardRecord } from '../../game/rewards';
import type { PlayerProfile } from '../../game/types/player';
import { useSceneMotion } from '../../hooks/useBattleMotion';
import { ResultTableauView } from './ResultTableauView';

let lastCelebratedMatch: string | null = null;

export function ResultTableau({ record, fresh, account }: {
  record: RewardRecord; fresh: boolean; account?: PlayerProfile;
}) {
  const { enabled, ready } = useSceneMotion();
  const won = record.outcome.winner === 'player';
  const animate = fresh && record.outcome.reason !== 'forfeit';
  // Decided once on mount, before the effect below records this match as celebrated.
  const [levelUp] = useState(() => animate && lastCelebratedMatch !== record.matchId && record.levelAfter > record.levelBefore);
  const progress = useSharedValue(animate ? 0 : 1);
  const played = useRef(false);
  useEffect(() => {
    cancelAnimation(progress);
    if (!ready) {
      if (played.current) progress.set(1);
      return;
    }
    if (played.current) { progress.set(1); return; }
    played.current = true;
    const first = animate && lastCelebratedMatch !== record.matchId;
    if (animate) lastCelebratedMatch = record.matchId;
    progress.set(first && enabled ? 0 : 1);
    if (first && enabled) progress.set(withTiming(1, { duration: won ? 820 : 520, easing: Easing.out(Easing.cubic) }));
    return () => cancelAnimation(progress);
  }, [animate, enabled, ready, record.matchId, won, progress]);
  return <ResultTableauView record={record} account={account} progress={progress} levelUp={levelUp} />;
}
