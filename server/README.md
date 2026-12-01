# Brain Brawlers API (Cloudflare Worker)

The online backend from [docs/online/Plan.md](../docs/online/Plan.md). It is a Cloudflare Worker
(Hono) with D1, in its own npm package. The app's TypeScript, Jest, Metro and ESLint all skip this folder.

## Commands

Run these from `server/` (or use the root shortcuts `npm run server:test`, `npm run server:dev` and `npm run server:typecheck`):

| Command | What it does |
|---|---|
| `npm install` | Install the server's own dependencies |
| `npm test` | Vitest inside workerd with a real local D1 (`@cloudflare/vitest-plugin`) |
| `npm run typecheck` | TypeScript against `@cloudflare/workers-types` |
| `npm run db:migrate:local` then `npm run dev` | Local API at http://localhost:8787 with a local D1 |
| `npm run db:migrate:staging` | Apply migrations to the staging D1 |
| `npm run deploy:staging` | Deploy the staging Worker |

Point the app at a local API with `EXPO_PUBLIC_API_URL=http://<your-LAN-IP>:8787 npm start`.

## Secrets

| Name | Where |
|---|---|
| `JWT_SECRET` | `wrangler secret put JWT_SECRET --env staging` (48 random bytes, base64url). Locally it lives in `server/.dev.vars`, which is git-ignored. Create that file with `JWT_SECRET=<random>` before `npm run dev`. |

Rotating `JWT_SECRET` signs everyone out of their access tokens (at most 15 minutes) but not out of
their sessions: refresh tokens are opaque and stored as hashes.

## API (v1)

| Method and path | Auth | Purpose |
|---|---|---|
| `POST /v1/auth/guest` `{ installSecret }` | none | Create or restore this install's guest. Returns 201 for a new guest, 200 for an existing one. |
| `POST /v1/auth/refresh` `{ refreshToken }` | none | Rotate the session. Reusing a rotated token revokes the whole session. |
| `POST /v1/auth/logout` `{ refreshToken }` | none | Revoke the session. Idempotent; returns 204. |
| `GET /v1/me` | Bearer | The account and its sign-in providers |
| `GET /v1/config` | none | `minAppVersion`, `protocolVersion`, `environment` |

Sessions return `{ user, accessToken, accessTokenExpiresAt, refreshToken, refreshTokenExpiresAt }`.
Access tokens are 15-minute HS256 JWTs. Refresh tokens are opaque, last 60 days and rotate on every use.
Errors are `{ error: { code, message } }`.

**Guest identity.** The app generates a 32-byte install secret once and keeps it in
`expo-secure-store`. The server stores only `SHA-256("guest:" + secret)` as the identity subject.
The same secret always signs in the same guest, so a guest survives app restarts. Losing the secret
(for example, an Android uninstall) loses the guest unless it was linked to Google or Apple (Phase 5).

## Schema

`migrations/0001_init.sql` creates `users`, `auth_identities`, `refresh_tokens`, `profiles`,
`inventory`, `seasons`, `ratings`, `matches`, `match_players`, `reward_ledger`, `capsules`, `questions`
and `question_reports`. Times are epoch milliseconds. `reward_ledger` is unique per
(user, match, kind), which makes reward grants idempotent.
