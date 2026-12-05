import { describe, it, expect } from 'vitest';
import { assertSafeConfig } from '../src/lib/config';
import type { Env } from '../src/env';

const base = { JWT_SECRET: 'x'.repeat(32), ID_ENC_KEY: 'k', APP_ENV: 'production' } as Env;
describe('startup config', () => {
  it('refuses the development login code in production', () => {
    expect(() => assertSafeConfig({ ...base, DEV_LOGIN_CODE: 'DEVPASS2' })).toThrow(/DEV_LOGIN_CODE/);
    expect(() => assertSafeConfig(base)).not.toThrow();
    expect(() => assertSafeConfig({ ...base, APP_ENV: 'development', DEV_LOGIN_CODE: 'DEVPASS2' })).not.toThrow();
  });
  it('refuses a short JWT secret and a missing ID key', () => {
    expect(() => assertSafeConfig({ ...base, JWT_SECRET: 'short' })).toThrow();
    expect(() => assertSafeConfig({ ...base, ID_ENC_KEY: '' })).toThrow();
  });
});
