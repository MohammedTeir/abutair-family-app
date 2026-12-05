// Device preferences (not secret, so AsyncStorage is fine). D12: data saver loads images only on tap.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';

const KEY = 'abutair.prefs.v1';
type Prefs = { dataSaver: boolean };
export const usePrefs = create<Prefs & { load: () => Promise<void>; setDataSaver: (v: boolean) => void }>((set, get) => ({
  dataSaver: false,
  load: async () => { try { const raw = await AsyncStorage.getItem(KEY); if (raw) set(JSON.parse(raw) as Prefs); } catch { /* defaults */ } },
  setDataSaver: (v) => { set({ dataSaver: v }); AsyncStorage.setItem(KEY, JSON.stringify({ dataSaver: get().dataSaver })).catch(() => {}); },
}));
