import { createContext, useContext } from 'react';

import type { BoosterId } from '../../game/types/booster';
import { useBattleStore } from './store';

/** What the battle controls do when pressed: the local Practice engine, or the online match. */
export type BattleActions = { answer: (optionIndex: number) => void; activateBooster: (boosterId: BoosterId) => void };

export const localBattleActions: BattleActions = {
  answer: (optionIndex) => useBattleStore.getState().answer(optionIndex),
  activateBooster: (boosterId) => useBattleStore.getState().activateBooster(boosterId),
};

export const BattleActionsContext = createContext<BattleActions>(localBattleActions);

export const useBattleActions = () => useContext(BattleActionsContext);
