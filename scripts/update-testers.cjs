/**
 * Publishes the current code over the air to TestFlight and Play test builds (the "production"
 * channel): `npm run update:testers`. Extra arguments go to `eas update`, e.g.
 * `npm run update:testers -- --message "Fix the kick"` or `-- --platform ios`.
 *
 * `eas update --environment` deliberately ignores .env files, so this loads the committed .env (the
 * staging API address and the Google client IDs) into the environment first. Without it, the update
 * would be bundled without the Google client IDs and "Continue with Google" would disappear.
 */
const { spawnSync } = require('node:child_process');
const path = require('node:path');

const root = path.resolve(path.dirname(process.argv[1]), '..');
process.loadEnvFile(path.join(root, '.env'));
for (const name of ['EXPO_PUBLIC_API_URL', 'EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID', 'EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID']) {
  if (!process.env[name]) {
    console.error(`${name} is missing from .env; not publishing.`);
    process.exit(1);
  }
}

const extra = process.argv.slice(2);
const message = extra.some((arg) => arg === '-m' || arg.startsWith('--message')) ? [] : ['--auto'];
const args = ['--yes', 'eas-cli@latest', 'update', '--channel', 'production', '--environment', 'production', ...message, ...extra];
console.log(`Publishing to TestFlight / Play test builds (server: ${process.env.EXPO_PUBLIC_API_URL})`);
// Windows runs npx through the shell, which splits on spaces: quote arguments such as the message.
const windows = process.platform === 'win32';
const quoted = windows ? args.map((arg) => (/[\s"]/.test(arg) ? `"${arg.replace(/"/g, '\\"')}"` : arg)) : args;
const result = spawnSync('npx', quoted, { cwd: root, stdio: 'inherit', shell: windows, env: process.env });
process.exit(result.status ?? 1);
