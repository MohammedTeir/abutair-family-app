import type { Env } from '../env';
import { all } from './db';

/** Sends via Expo push. Lock-screen text never includes message bodies or registry details. */
export async function pushToUsers(env: Env, userIds: string[], title: string, body: string, data: Record<string, string>) {
  if (!userIds.length) return;
  const tokens: { token: string }[] = [];
  for (let i = 0; i < userIds.length; i += 90) {
    const chunk = userIds.slice(i, i + 90);
    tokens.push(...(await all<{ token: string }>(env, `SELECT token FROM push_tokens WHERE user_id IN (${chunk.map(() => '?').join(',')})`, ...chunk)));
  }
  for (let i = 0; i < tokens.length; i += 100) {
    const msgs = tokens.slice(i, i + 100).map((t) => ({ to: t.token, title, body, data, sound: 'default' }));
    try {
      await fetch('https://exp.host/--/api/v2/push/send', {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...(env.EXPO_ACCESS_TOKEN ? { authorization: `Bearer ${env.EXPO_ACCESS_TOKEN}` } : {}) },
        body: JSON.stringify(msgs),
      });
    } catch { /* best effort; never fail the request because push failed */ }
  }
}
