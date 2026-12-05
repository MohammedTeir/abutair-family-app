import * as Notifications from 'expo-notifications';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { api } from './api';

const ASKED = 'abutair.push.asked';
/**
 * Asked only after the user has seen value (first announcement opened) — DESIGN rule 4.
 * Returns silently if the user declines; the app works without notifications.
 */
export async function maybeAskForPush() {
  if (Platform.OS === 'web' || (await AsyncStorage.getItem(ASKED))) return;
  await AsyncStorage.setItem(ASKED, '1');
  await registerPush(true);
}
export async function registerPush(prompt: boolean) {
  if (Platform.OS === 'web') return false;
  try {
    let { status } = await Notifications.getPermissionsAsync();
    if (status !== 'granted' && prompt) status = (await Notifications.requestPermissionsAsync()).status;
    if (status !== 'granted') return false;
    // eslint-disable-next-line import/namespace -- re-exported enum; tsc resolves it, the import plugin does not follow `export *`
    if (Platform.OS === 'android') await Notifications.setNotificationChannelAsync('default', { name: 'إشعارات العائلة', importance: Notifications.AndroidImportance.DEFAULT });
    const token = (await Notifications.getExpoPushTokenAsync()).data;
    await api('/push-tokens', { body: { token, platform: Platform.OS } });
    return true;
  } catch { return false; }
}
