import { create } from 'zustand';

import { ApiRequestError, isNetworkError } from '../services/api';
import { connect, type AccountUser } from '../services/auth';

/**
 * The online account. On launch the app restores its session or signs in as this install's guest
 * (created on first launch). Practice never waits for it: offline simply means "not connected yet".
 */
type AccountStore = {
  status: 'idle' | 'connecting' | 'online' | 'offline' | 'error';
  user: AccountUser | null;
  error: string | null;
  connect: () => Promise<void>;
};

let pending: Promise<void> | null = null;

export const useAccountStore = create<AccountStore>()((set) => ({
  status: 'idle',
  user: null,
  error: null,
  connect: () => {
    pending ??= (async () => {
      set({ status: 'connecting', error: null });
      try {
        set({ status: 'online', user: await connect(), error: null });
      } catch (error) {
        const message = isNetworkError(error) ? 'Offline. Practice still works; your account connects when you are back online.'
          : error instanceof ApiRequestError ? error.message : 'Could not connect your account.';
        set({ status: isNetworkError(error) ? 'offline' : 'error', error: message });
      }
    })().finally(() => { pending = null; });
    return pending;
  },
}));
