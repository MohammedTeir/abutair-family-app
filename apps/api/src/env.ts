import type { Actor } from '@abutair/shared';

export type Env = {
  DB: D1Database;
  CACHE: KVNamespace;
  CHAT: DurableObjectNamespace;
  RATE_LIMITER?: { limit(opts: { key: string }): Promise<{ success: boolean }> };
  APP_ENV: 'development' | 'preview' | 'production';
  ORPHAN_MAX_AGE: string;
  JWT_SECRET: string;
  ID_ENC_KEY: string;
  OTP_DEV_CODE?: string;
  TWILIO_ACCOUNT_SID?: string;
  TWILIO_AUTH_TOKEN?: string;
  TWILIO_VERIFY_SID?: string;
  EXPO_ACCESS_TOKEN?: string;
};
export type Vars = { actor: Actor; userStatus: 'pending' | 'active' | 'blocked' };
export type AppEnv = { Bindings: Env; Variables: Vars };
