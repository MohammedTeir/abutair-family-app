import type { Env } from '../env';

/** Refuses to start with unsafe configuration. */
export function assertSafeConfig(env: Env) {
  if (!env.JWT_SECRET || env.JWT_SECRET.length < 32) throw new Error('JWT_SECRET missing or too short');
  if (!env.ID_ENC_KEY) throw new Error('ID_ENC_KEY missing');
}
