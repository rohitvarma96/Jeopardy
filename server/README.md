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
| `GET /v1/me` | Bearer | The account, its sign-in providers and its `progression` (Phase 6) |
| `PUT /v1/me` `{ username?, avatarId?, fighterId?, boosterIds? }` | Bearer | Rename, change avatar, equip an owned Brawler or an owned loadout of three distinct boosters. Returns `{ user, progression }`. |
| `GET /v1/matches` `?limit=&before=` | Bearer | Finished matches, newest first, from the caller's side |
| `GET /v1/matches/:id` | Bearer | One of the caller's matches (404 for anyone else's) |
| `POST /v1/capsules/:id/open` | Bearer | Opens a chest once. Returns `{ opened, record, progression }`. |
| `POST /v1/dev/matches` `{ result: 'win' \| 'loss' \| 'draw' }` | Bearer | Not in production: a finished match against a bot with real rewards (see below) |
| `DELETE /v1/me` | Bearer | In-app account deletion (see below) |
| `POST /v1/queue` | Bearer | Open challenge (Phase 9): joins the matchmaking queue or keeps the search alive (the app calls it every 2 s). Returns `{ status: 'searching', since }` or, once, `{ status: 'matched', matchId }`. A bot rival comes after a random 15-25 s if no player suits. |
| `DELETE /v1/queue` | Bearer | Stops searching |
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
5. Anonymises match history (`Deleted player`) and drops profile, inventory, chests, the reward ledger and ratings.

**Phase 5 setup** (client IDs, Apple key, secrets): see [docs/online/PHASE_5_SETUP.md](../docs/online/PHASE_5_SETUP.md).

## Progression (Phase 6)

The server is the only source of truth for level, XP, coins, shards, the collection, the equipped
Brawler and loadout, match history and chests. The code is in `src/progression/`; the reward rules
themselves are the app's (`src/game/rewards.ts`, `src/data/*`), imported through
`src/progression/shared.ts`, so the app and the server cannot disagree.

- **A new account** gets level 1, nothing earned, the starter collection and the default loadout the
  first time it is read. The old on-device demo progression is not migrated.
- **Names** are 2-24 characters, unique ignoring case, and pass a small filter
  (`src/progression/profanity.ts`). A taken name is `409 username-taken`; an offensive one is
  `400 username-not-allowed`.
- **Equipment** must be owned: `403 not-owned` otherwise.
- **Grants.** `recordMatch()` writes the match, both seats and each human player's rewards. Phase 7's
  match finish calls it; in Phase 6 test fixtures and the dev endpoint do. A grant happens at most
  once per (user, match), however often or concurrently it is called: the `reward_ledger` row is the
  claim, and the profile and chest are written in the same transaction only if the claim went in.
- **Chests.** A chest's contents are rolled when it is earned, from a seed that is
  HMAC-SHA256(`JWT_SECRET`, user and match), so nobody can predict a drop from the match seed. The
  API sends a chest's `collectibleId` only after it is opened. Opening is once only, even for
  simultaneous requests (`open_token`): a new item joins the collection; an owned one becomes shards
  (5 common, 15 rare, 40 epic).
- **The dev endpoint** `POST /v1/dev/matches` records a match against a bot with real rewards. It
  exists so the app's result, chest and Career screens can be tried on staging before online
  matches (Phase 7). Production answers 404. The app shows it as a development-only button in
  Settings, Account.
- **Practice** (the offline AI duel) earns nothing and is never sent to the server.

## Schema

`migrations/0001_init.sql` creates `users`, `auth_identities`, `refresh_tokens`, `profiles`,
`inventory`, `seasons`, `ratings`, `matches`, `match_players`, `reward_ledger`, `capsules`, `questions`
and `question_reports`. `0002_provider_tokens.sql` stores Apple's refresh token per Apple identity, so
the account can be revoked on deletion. `0003_progression.sql` (Phase 6) adds what match history
shows (`matches.starting_hp`, `matches.decided_by`), the level before and after each grant, and the
chest's `open_token`. `0005_question_bank.sql` recreates `questions` with bank levels 1-50 and adds
`question_seen` (which questions each player has been shown, so online matches avoid repeats); fill
it with `npm run questions:import:local` or `npm run questions:import:staging`
(docs/GAME_SCORING_AND_LEVELLING.md). `0006_question_tables.sql` stores `question_seen` without a
hidden row id (about half the space) and indexes `question_reports` by player. A daily cron trigger
(`wrangler.jsonc`, 03:17 UTC) forgets seen questions older than 180 days; players report questions
with `POST /v1/questions/:id/report`. `0007_ratings.sql` adds the `preseason` season and
`rating_history`: every Open challenge match updates both players' Glicko-2 rating in `ratings`
(`src/rating/`). `0008_fast_answers.sql` adds `match_players.fast_answers` (see Fair play below).
Times are epoch milliseconds. `reward_ledger` is unique per (user, match, kind), which makes reward
grants idempotent.

## Fair play and old apps (Phase 12)

**Request limits** (`src/rate-limit.ts`, `ratelimits` in `wrangler.jsonc`; separate counters per
environment):

| Limit | Counted per | Allowed |
|---|---|---|
| Sign-in and new guest accounts (`/v1/auth/*`) | network address (`CF-Connecting-IP`) | 30 a minute |
| Every signed-in request | player | 120 a minute (the Open challenge search polls about 30) |

Over the limit the API answers `429` with `code: "rate-limited"` and `Retry-After: 60`. The counts are
Cloudflare's: per location and approximate, enough to stop floods. On staging (18 December 2026)
they cut in at roughly twice the number: the 63rd sign-in call and the 243rd request in a minute. Requests without an address (local
tests) are not limited by address.

**Implausibly fast answers** (`src/match/room.ts`): a correct answer that reaches the server less
than 300 ms (`FAST_ANSWER_MS`) after the question was sent to that player is counted, network time
included, so nobody could have read the question that fast. The count is saved with the match
(`match_players.fast_answers`) and logged; nothing happens automatically. To review:

```sql
SELECT user_id, SUM(fast_answers) AS fast, COUNT(*) AS matches FROM match_players
WHERE fast_answers > 0 GROUP BY user_id ORDER BY fast DESC;
```

**Old apps**: `GET /v1/config` reports `minAppVersion` (the `MIN_APP_VERSION` var) and
`protocolVersion` (the live-match protocol, `MATCH_PROTOCOL_VERSION` in the app). An app older than
`minAppVersion`, or built for an older protocol, shows only an "Update required" screen with a link
to its store (`src/services/app-version.ts` in the app). Before shipping anything an older app cannot
handle (a new category, booster or message), raise one of the two, then deploy.

**Load test** (`npm run load-test -- --players 40` from the repo root; `--base <url>` for another
server): throwaway guests play live matches at once, half through friend challenges and half
through Open challenge, answering after 1-5 s like people. It prints connect time, time from
"ready" to the first question, answer round trips (median and 95th percentile), matches finished,
dropped sockets, HTTP statuses and errors, then deletes every guest. Guests are made 25 a minute
(under the sign-in limit), so 100 players take about four minutes to set up. If a run is
interrupted: `node scripts/load-test.mjs --cleanup <guests file>` (the path is printed at the start).
