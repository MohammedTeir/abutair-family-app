// Device preferences (not secret, so AsyncStorage is fine). D12: data saver loads images only on tap. D75: the chat style.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { isChatStyle, type ChatStyle } from './chat-skin';

const KEY = 'abutair.prefs.v1';
type Prefs = { dataSaver: boolean; chatStyle: ChatStyle };
const save = (p: Prefs) => AsyncStorage.setItem(KEY, JSON.stringify(p)).catch(() => {});
export const usePrefs = create<Prefs & { load: () => Promise<void>; setDataSaver: (v: boolean) => void; setChatStyle: (v: ChatStyle) => void }>((set, get) => ({
  dataSaver: false,
  chatStyle: 'olive',
  load: async () => {
    try {
      const raw = await AsyncStorage.getItem(KEY); if (!raw) return;
      const p = JSON.parse(raw) as Partial<Prefs>;
      set({ dataSaver: !!p.dataSaver, chatStyle: isChatStyle(p.chatStyle) ? p.chatStyle : 'olive' });
    } catch { /* defaults */ }
  },
  setDataSaver: (v) => { set({ dataSaver: v }); const { dataSaver, chatStyle } = get(); save({ dataSaver, chatStyle }); },
  setChatStyle: (v) => { set({ chatStyle: v }); const { dataSaver, chatStyle } = get(); save({ dataSaver, chatStyle }); },
}));
