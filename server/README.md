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
| `APPLE_TEAM_ID`, `APPLE_KEY_ID`, `APPLE_PRIVATE_KEY`, `APPLE_CLIENT_ID` | Sign in with Apple server key, used for code exchange and revocation on deletion (Phase 5) |

Rotating `JWT_SECRET` signs everyone out of their access tokens (at most 15 minutes) but not out of
their sessions: refresh tokens are opaque and stored as hashes.

## API (v1)

| Method and path | Auth | Purpose |
|---|---|---|
| `POST /v1/auth/guest` `{ installSecret }` | none | Create or restore this install's guest. Returns 201 for a new guest, 200 for an existing one. |
| `POST /v1/auth/refresh` `{ refreshToken }` | none | Rotate the session. Reusing a rotated token revokes the whole session. |
| `POST /v1/auth/logout` `{ refreshToken }` | none | Revoke the session. Idempotent; returns 204. |
| `POST /v1/auth/google` `{ idToken, mode? }` | optional Bearer | Sign in with Google, or link it to the presented account. See "Linking" below. |
| `POST /v1/auth/apple` `{ idToken, rawNonce, authorizationCode?, fullName?, mode? }` | optional Bearer | Sign in with Apple, or link it. The token's `nonce` claim must equal SHA-256(`rawNonce`). |
| `GET /v1/me` | Bearer | The account and its sign-in providers |
| `DELETE /v1/me` | Bearer | In-app account deletion (see below) |
| `GET /v1/config` | none | `minAppVersion`, `protocolVersion`, `environment` |

Sessions return `{ user, accessToken, accessTokenExpiresAt, refreshToken, refreshTokenExpiresAt }`.
Access tokens are 15-minute HS256 JWTs. Refresh tokens are opaque, last 60 days and rotate on every use.
Errors are `{ error: { code, message } }`.

**Guest identity.** The app generates a 32-byte install secret once and keeps it in
`expo-secure-store`. The server stores only `SHA-256("guest:" + secret)` as the identity subject.
The same secret always signs in the same guest, so a guest survives app restarts. Losing the secret
(for example, an Android uninstall) loses the guest unless it was linked to Google or Apple (Phase 5).

**Linking.** These rules apply to `/v1/auth/google` and `/v1/auth/apple`:

| Situation | Result |
|---|---|
| New identity, no session | Creates a full account (201, `outcome: created`) |
| New identity with a session | Attaches it to that account; a guest keeps its progress (`linked`) |
| Identity owned by the presented account | Nothing to change (`already-linked`) |
| Identity owned by another account | Returns `409 identity-in-use` with `existingUsername`. Sending again with `mode: 'switch'` moves the device to that account (`switched`); the guest is left behind. |

ID tokens are verified with the providers' published key sets (`createRemoteJWKSet`), checking the
issuer and the audience against `GOOGLE_CLIENT_IDS` / `APPLE_AUDIENCES`. If neither is configured,
the route returns `503 provider-not-configured`.

**Deletion.** `DELETE /v1/me` does the following, in order:
1. Revokes Apple's token through Apple's revoke API. This needs the `APPLE_*` secrets.
2. Soft-deletes the user and frees the username (it becomes `deleted-<id>`).
3. Removes the sign-in identities, so the same Google or Apple ID can start afresh.
4. Revokes every session.
5. Anonymises match history (`Deleted player`) and drops profile, inventory and ratings.

**Phase 5 setup** (client IDs, Apple key, secrets): see [docs/online/PHASE_5_SETUP.md](../docs/online/PHASE_5_SETUP.md).

## Schema

`migrations/0001_init.sql` creates `users`, `auth_identities`, `refresh_tokens`, `profiles`,
`inventory`, `seasons`, `ratings`, `matches`, `match_players`, `reward_ledger`, `capsules`, `questions`
and `question_reports`. `0002_provider_tokens.sql` stores Apple's refresh token per Apple identity, so
the account can be revoked on deletion. Times are epoch milliseconds. `reward_ledger` is unique per
(user, match, kind), which makes reward grants idempotent.
