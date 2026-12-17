import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';

import { ApiRequestError, isNetworkError } from '../services/api';
import { updateRequired } from '../services/app-version';
import {
  connect, deleteAccount, fetchAccount, fetchServerConfig, hasSavedSession, signInWithProvider, type AccountUser,
} from '../services/auth';
import {
  availableProviders, forgetProviderSessions, PROVIDER_NAMES, providerCredential, SignInCancelled,
  type ProviderCredential, type ProviderId,
} from '../services/social-auth';

/** Set once the player has picked "Play now" (or signed in) on the Welcome screen. */
export const WELCOMED_KEY = 'brain-brawl/welcomed';

/**
 * The online account. On launch the app restores its session; a first launch shows Welcome when this
 * device can offer Apple or Google sign-in, and otherwise starts a guest straight away. Practice
 * never waits for any of this: offline simply means "not connected yet".
 */
type AccountStore = {
  /** 'update-required': this build is too old for the server (src/services/app-version.ts). */
  status: 'idle' | 'connecting' | 'welcome' | 'online' | 'offline' | 'error' | 'update-required';
  user: AccountUser | null;
  /** Sign-in providers linked to the account ('guest', 'google', 'apple'). */
  providers: string[];
  /** Providers this device can offer. */
  available: ProviderId[];
  /** The server's environment ('staging', 'production', ...), once it has answered. */
  serverEnvironment: string | null;
  error: string | null;
  busy: boolean;
  /** An identity that belongs to another account, waiting for the player to switch or cancel. */
  conflict: { credential: ProviderCredential; existingUsername: string | null } | null;
  connect: () => Promise<void>;
  playAsGuest: () => Promise<void>;
  signInWith: (provider: ProviderId) => Promise<void>;
  switchAccount: () => Promise<void>;
  cancelSwitch: () => void;
  deleteAccount: () => Promise<boolean>;
};

/**
 * A short account line for the Arena: how the account is held (GUEST, or the linked providers) and
 * whether it is connected. `tone` drives the status dot.
 */
export function accountSummary(account: Pick<AccountStore, 'status' | 'providers'>) {
  if (account.status === 'online') {
    const linked = account.providers.filter((provider): provider is ProviderId => provider === 'apple' || provider === 'google');
    const kind = linked.length ? linked.map((provider) => PROVIDER_NAMES[provider].toUpperCase()).join(' + ') : 'GUEST';
    return { text: `${kind} · ONLINE`, tone: 'online' as const };
  }
  if (account.status === 'offline' || account.status === 'error') return { text: 'OFFLINE · PRACTICE STILL WORKS', tone: 'offline' as const };
  if (account.status === 'welcome') return { text: 'NOT SIGNED IN', tone: 'offline' as const };
  if (account.status === 'update-required') return { text: 'UPDATE REQUIRED', tone: 'offline' as const };
  return { text: 'CONNECTING…', tone: 'connecting' as const };
}

let pending: Promise<void> | null = null;

const messageOf = (error: unknown, fallback: string) => isNetworkError(error)
  ? 'Offline. Practice still works; your account connects when you are back online.'
  : error instanceof ApiRequestError ? error.message : fallback;

export const useAccountStore = create<AccountStore>()((set, get) => {
  const online = async (user: AccountUser) => {
    set({ status: 'online', user, error: null });
    try {
      const account = await fetchAccount();
      set({ user: account.user, providers: account.providers });
    } catch {
      // The session works; the provider list can wait for the next refresh.
    }
  };
  const failed = (error: unknown, fallback: string) =>
    set({ status: isNetworkError(error) ? 'offline' : 'error', error: messageOf(error, fallback) });

  return {
    status: 'idle', user: null, providers: [], available: [], serverEnvironment: null, error: null, busy: false, conflict: null,

    connect: () => {
      pending ??= (async () => {
        set({ status: 'connecting', error: null });
        // Offline or unreachable: offer no providers, so a first launch simply starts as a guest.
        const server = await fetchServerConfig().catch(() => null);
        // A build the server no longer supports never connects: it asks the player to update.
        if (server && updateRequired(server)) {
          set({ status: 'update-required', serverEnvironment: server.environment ?? null });
          return;
        }
        const available = await availableProviders(server?.signIn ?? {}).catch(() => [] as ProviderId[]);
        set({ available, serverEnvironment: server?.environment ?? null });
        if (!await hasSavedSession() && available.length > 0 && !await AsyncStorage.getItem(WELCOMED_KEY)) {
          set({ status: 'welcome' });
          return;
        }
        try {
          await online(await connect());
        } catch (error) {
          failed(error, 'Could not connect your account.');
        }
      })().finally(() => { pending = null; });
      return pending;
    },

    playAsGuest: async () => {
      await AsyncStorage.setItem(WELCOMED_KEY, '1');
      set({ status: 'connecting', error: null });
      try {
        await online(await connect());
      } catch (error) {
        failed(error, 'Could not create your guest account.');
      }
    },

    signInWith: async (provider) => {
      set({ busy: true, error: null });
      try {
        const credential = await providerCredential(provider);
        const result = await signInWithProvider(credential);
        if (result.kind === 'conflict') {
          set({ conflict: { credential, existingUsername: result.existingUsername } });
          return;
        }
        await AsyncStorage.setItem(WELCOMED_KEY, '1');
        await online(result.user);
      } catch (error) {
        if (error instanceof SignInCancelled) return;
        // API errors carry their own message; a failed fetch is offline; anything else is the provider's.
        set({ error: error instanceof ApiRequestError || error instanceof TypeError
          ? messageOf(error, `${PROVIDER_NAMES[provider]} sign-in failed.`)
          : `${PROVIDER_NAMES[provider]} sign-in failed: ${(error as Error).message}` });
      } finally {
        set({ busy: false });
      }
    },

    switchAccount: async () => {
      const conflict = get().conflict;
      if (!conflict) return;
      set({ busy: true, error: null });
      try {
        const result = await signInWithProvider(conflict.credential, 'switch');
        if (result.kind === 'signed-in') {
          await AsyncStorage.setItem(WELCOMED_KEY, '1');
          await online(result.user);
        }
        set({ conflict: null });
      } catch (error) {
        set({ error: messageOf(error, 'Could not switch accounts.') });
      } finally {
        set({ busy: false });
      }
    },

    cancelSwitch: () => set({ conflict: null }),

    deleteAccount: async () => {
      set({ busy: true, error: null });
      try {
        await deleteAccount();
        await forgetProviderSessions();
        await AsyncStorage.removeItem(WELCOMED_KEY);
        set({ status: 'idle', user: null, providers: [], conflict: null });
        await get().connect();
        return true;
      } catch (error) {
        set({ error: messageOf(error, 'Could not delete the account. Nothing was changed.') });
        return false;
      } finally {
        set({ busy: false });
      }
    },
  };
});
