import type { Actor } from '@abutair/shared';

export type Env = {
  DB: D1Database;
  CACHE: KVNamespace;
  CHAT: DurableObjectNamespace;
  /** D46: private photo bucket. Absent until the owner enables R2 (release variable MEDIA_ENABLED): photo routes answer 503 photos_off. */
  MEDIA?: R2Bucket;
  RATE_LIMITER?: { limit(opts: { key: string }): Promise<{ success: boolean }> };
  /** Looser per-IP limit: many phones in Gaza share one carrier IP. */
  IP_LIMITER?: { limit(opts: { key: string }): Promise<{ success: boolean }> };
  APP_ENV: 'development' | 'preview' | 'production';
  ORPHAN_MAX_AGE: string;
  JWT_SECRET: string;
  ID_ENC_KEY: string;
  EXPO_ACCESS_TOKEN?: string;
};
export type Vars = { actor: Actor; userStatus: 'pending' | 'active' | 'blocked' };
export type AppEnv = { Bindings: Env; Variables: Vars };
