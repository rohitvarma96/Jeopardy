import { generateKeyPairSync } from 'node:crypto';

import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-plugin';
import { defineConfig } from 'vitest/config';

/** Test-only Sign in with Apple key: Apple's token and revoke endpoints are mocked in the tests. */
const appleTestKey = generateKeyPairSync('ec', { namedCurve: 'prime256v1' }).privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();

// Server tests run inside workerd with a real local D1, migrated before each test file.
export default defineConfig(async () => {
  const migrations = await readD1Migrations('./migrations');
  return {
    plugins: [cloudflareTest({
      wrangler: { configPath: './wrangler.jsonc' },
      miniflare: {
        bindings: {
          TEST_MIGRATIONS: migrations,
          JWT_SECRET: 'test-only-signing-secret-0123456789abcdef',
          GOOGLE_CLIENT_IDS: 'test-ios.apps.googleusercontent.com, test-web.apps.googleusercontent.com',
          APPLE_AUDIENCES: 'com.brainbrawl.app',
          APPLE_TEAM_ID: 'TESTTEAM01',
          APPLE_KEY_ID: 'TESTKEY001',
          APPLE_PRIVATE_KEY: appleTestKey,
          APPLE_CLIENT_ID: 'com.brainbrawl.app',
        },
      },
    })],
    test: { setupFiles: ['./test/setup.ts'] },
  };
});
