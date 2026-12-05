import { api } from './api';
import { persister, queryClient } from './query';
import { useSession } from './session';
import AsyncStorage from '@react-native-async-storage/async-storage';

/** Clears tokens, the offline cache and the outbox so nothing of the family's data stays on the device. */
export async function signOutEverywhere(opts: { callServer?: boolean } = { callServer: true }) {
  const t = useSession.getState().tokens;
  if (opts.callServer && t) await api('/auth/logout', { body: { refreshToken: t.refreshToken } }).catch(() => {});
  await useSession.getState().signOut();
  queryClient.clear();
  await persister.removeClient();
  await AsyncStorage.multiRemove(['abutair.outbox.v1', 'abutair.push.asked']).catch(() => {});
}
