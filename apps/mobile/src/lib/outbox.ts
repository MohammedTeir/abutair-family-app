import AsyncStorage from '@react-native-async-storage/async-storage';
import { onlineManager } from '@tanstack/react-query';
import { create } from 'zustand';
import { api, ApiError } from './api';
import { queryClient } from './query';

/** Writes made offline (chat messages, change requests) wait here and are sent when the connection returns. */
export type OutboxItem = { id: string; path: string; body: Record<string, unknown>; kind: 'message' | 'change'; conversationId?: string; createdAt: string; failed?: string };
const KEY = 'abutair.outbox.v1';
type S = { items: OutboxItem[]; loaded: boolean; add: (i: OutboxItem) => void; remove: (id: string) => void; markFailed: (id: string, msg: string) => void; load: () => Promise<void> };
export const useOutbox = create<S>((set, get) => ({
  items: [], loaded: false,
  add: (i) => { set({ items: [...get().items, i] }); persist(); flush(); },
  remove: (id) => { set({ items: get().items.filter((x) => x.id !== id) }); persist(); },
  markFailed: (id, msg) => { set({ items: get().items.map((x) => (x.id === id ? { ...x, failed: msg } : x)) }); persist(); },
  load: async () => { const raw = await AsyncStorage.getItem(KEY); set({ items: raw ? JSON.parse(raw) : [], loaded: true }); flush(); },
}));
const persist = () => AsyncStorage.setItem(KEY, JSON.stringify(useOutbox.getState().items)).catch(() => {});

let flushing = false;
export async function flush() {
  if (flushing || !onlineManager.isOnline()) return;
  flushing = true;
  try {
    for (const item of useOutbox.getState().items.filter((x) => !x.failed)) {
      try {
        await api(item.path, { body: item.body });
        useOutbox.getState().remove(item.id);
        if (item.conversationId) queryClient.invalidateQueries({ queryKey: ['messages', item.conversationId] });
        if (item.kind === 'change') queryClient.invalidateQueries({ queryKey: ['my-requests'] });
      } catch (e) {
        if (e instanceof ApiError && e.offline) break; // still offline: keep the rest queued
        useOutbox.getState().markFailed(item.id, e instanceof ApiError ? e.message : 'تعذّر الإرسال');
      }
    }
  } finally { flushing = false; }
}
onlineManager.subscribe((online) => { if (online) flush(); });
export const newClientId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
