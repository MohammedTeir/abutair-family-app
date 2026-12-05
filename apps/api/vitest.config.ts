import { defineConfig } from 'vitest/config';
import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-plugin';

export default defineConfig(async () => {
  const migrations = await readD1Migrations('./migrations');
  return {
    plugins: [cloudflareTest({
      wrangler: { configPath: './wrangler.jsonc' },
      miniflare: {
        // Test-only values. Never used outside the local test runtime.
        bindings: { TEST_MIGRATIONS: migrations, JWT_SECRET: 'test-secret-test-secret-test-secret-00', ID_ENC_KEY: 'dGVzdC1rZXktdGVzdC1rZXktdGVzdC1rZXktMDAwMDA=', DEV_LOGIN_CODE: 'DEVPASS2', APP_ENV: 'development' },
      },
    })],
    test: { setupFiles: ['./test/setup.ts'] },
  };
});
