import type { Actor } from '@abutair/shared';

export type Env = {
  DB: D1Database;
  CACHE: KVNamespace;
  CHAT: DurableObjectNamespace;
  RATE_LIMITER?: { limit(opts: { key: string }): Promise<{ success: boolean }> };
  /** Looser per-IP limit: many phones in Gaza share one carrier IP. */
  IP_LIMITER?: { limit(opts: { key: string }): Promise<{ success: boolean }> };
  APP_ENV: 'development' | 'preview' | 'production';
  ORPHAN_MAX_AGE: string;
  JWT_SECRET: string;
  ID_ENC_KEY: string;
  /** Development and tests only: a login code accepted for any active account. Refused at startup in production. */
  DEV_LOGIN_CODE?: string;
  EXPO_ACCESS_TOKEN?: string;
};
export type Vars = { actor: Actor; userStatus: 'pending' | 'active' | 'blocked' };
export type AppEnv = { Bindings: Env; Variables: Vars };
