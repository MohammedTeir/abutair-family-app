import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { create } from 'zustand';
import type { Me, Tokens } from '@abutair/shared';

// Tokens live in the Keychain / Keystore (expo-secure-store), never in AsyncStorage (DESIGN rule 2).
const KEY = 'abutair.tokens.v1';
const store = {
  get: async () => (Platform.OS === 'web' ? null : SecureStore.getItemAsync(KEY)),
  set: async (v: string) => { if (Platform.OS !== 'web') await SecureStore.setItemAsync(KEY, v, { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY }); },
  del: async () => { if (Platform.OS !== 'web') await SecureStore.deleteItemAsync(KEY); },
};
let webMemory: Tokens | null = null; // web build is for screenshots only; tokens are kept in memory there

type State = {
  ready: boolean;
  tokens: Tokens | null;
  me: Me | null;
  load: () => Promise<void>;
  setTokens: (t: Tokens) => Promise<void>;
  setMe: (m: Me | null) => void;
  signOut: () => Promise<void>;
};
export const useSession = create<State>((set) => ({
  ready: false, tokens: null, me: null,
  load: async () => {
    const raw = await store.get();
    set({ tokens: raw ? (JSON.parse(raw) as Tokens) : webMemory, ready: true });
  },
  setTokens: async (t) => { webMemory = t; await store.set(JSON.stringify(t)); set({ tokens: t }); },
  setMe: (me) => set({ me }),
  signOut: async () => { webMemory = null; await store.del(); set({ tokens: null, me: null }); },
}));
