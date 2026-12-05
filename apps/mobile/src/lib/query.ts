import { QueryClient } from '@tanstack/react-query';
import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { ApiError } from './api';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      gcTime: 7 * 24 * 3600_000,
      networkMode: 'offlineFirst',
      retry: (n, e) => !(e instanceof ApiError && e.status >= 400 && e.status < 500) && n < 2,
    },
    mutations: { networkMode: 'always' },
  },
});

export const persister = createAsyncStoragePersister({ storage: AsyncStorage, key: 'abutair.cache.v1', throttleTime: 2000 });
/**
 * Offline cache keeps only what members need to read offline. Admin data (orphans, sponsorships,
 * other households, audit) is never written to disk on the device.
 */
const PERSISTED = new Set(['me', 'announcements', 'conversations', 'messages', 'my-household', 'branches']);
export const shouldPersist = (key: readonly unknown[]) => PERSISTED.has(String(key[0]));
