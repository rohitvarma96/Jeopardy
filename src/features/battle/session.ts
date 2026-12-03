import { router } from 'expo-router';

import { exitPreview } from '../../navigation/exitPreview';
import { routes, type TabHref } from '../../navigation/routes';
import { useMatchSetupStore } from '../match-setup/store';
import { useOnlineMatchStore } from '../online-match/store';
import { useBattleStore } from './store';
import { usePlayerStore } from '../../store/player-store';
import { preparationError } from '../loadout/preparation';

/** Ends the battle session and returns to Arena home without stale battle history. */
function finishSession(destination: TabHref) {
  exitPreview(destination);
  // Practice is never saved (rewards come only from server-recorded matches), so nothing waits.
  useBattleStore.getState().reset();
  useMatchSetupStore.getState().reset();
  useOnlineMatchStore.getState().reset();
}

export function leaveBattle() {
  finishSession(routes.arena);
}

export function returnToVault() {
  finishSession(routes.vault);
}

/** Starts setup again for another Practice duel. */
export function playAgain() {
  const error = preparationError(usePlayerStore.getState());
  if (error) {
    finishSession(routes.armory);
    return;
  }
  useBattleStore.getState().reset();
  useMatchSetupStore.getState().beginSetup('practice');
  router.dismissAll();
  router.push(routes.matchmaking);
}
