# Brain Brawlers: from offline prototype to a playable online game

## Context

Brain Brawlers today is a polished **offline** prototype: Expo SDK 58, a pure TypeScript battle engine
(`src/game/battle/engine.ts`), a deterministic local AI, mock matchmaking, and all progression stored
on the device (`src/store/player-store.ts` → AsyncStorage). There are no accounts, no server and no
human opponents.

This plan turns it into a real online game. It is split into **12 phases**, each with its own approval
gate, so you can approve one phase at a time.

**Backend: Cloudflare only.** This matches the original architecture doc, ARC-09.

| Cloudflare piece | Job |
|---|---|
| Workers (Hono router) | HTTP API: auth, profile, rewards, leaderboard |
| Durable Objects | Matchmaker (one per queue), Match (one per live game, authoritative engine over WebSockets) and PlayerHub (one per online player: online status and live challenge invites) |
| D1 | Database: users, sign-in identities, profiles, inventory, ratings, matches, reward ledger, questions |
| R2 | Question images and future assets |
| Workers Logs / Analytics Engine | Logs and metrics |

The only outside services are Google and Apple themselves, for verifying sign-in tokens.

**Decisions already made (from your answers):**

| Topic | Decision |
|---|---|
| Fight pace | Own pace. Both players get the same 15 questions in the same order. Each moves at their own speed. A correct answer attacks immediately. |
| No KO by Q15 | Damage escalates late. If nobody is knocked out: higher HP → more correct → faster total correct time → draw. |
| No opponent found | Unlabeled bot after 15–25 s, calibrated to the player's rating. |
| Accounts | Guest first. Link Google/Apple later. Linking is required for Ranked. |

**Existing code this builds on:**
- The engine is pure, timestamp-driven and already supports `control: 'manual'`. Its `src/data/*` imports are type-only, so it runs unchanged inside a Worker.
- `selectBattleView` (`src/game/battle/view.ts`) already hides answers and the opponent's state. It becomes the server's per-player anti-cheat filter.
- `MatchmakingService` (`src/services/mock-matchmaking.ts`) is the seam for real matchmaking.
- The combat stage already mirrors the right-hand fighter (`combatGeometry.ts` `direction`, `CombatStage.tsx` `scaleX`).
- `src/game/rewards.ts` (`grantMatch`, `revealCapsule`) is pure and moves to the server.

## Phase overview

| # | Phase | Where | Depends on | Your setup needed |
|---|---|---|---|---|
| 1 | Engine v2: own pace, 15 Q, escalation, decision | App (pure TS) | — | — |
| 2 | Own-pace battle UI + Practice mode | App | 1 | — |
| 3 | Mirrored perspective (me left, rival right) | App | 2 | — |
| 4 | Cloudflare foundation + guest accounts | Cloudflare + app | 3 | Cloudflare account, Expo/EAS account |
| 5 | Google + Apple sign-in, linking, account deletion | Cloudflare + app | 4 | Apple Developer, Google Cloud OAuth, final bundle ID |
| 6 | Server-owned progression | Cloudflare + app | 5 | — |
| 7 | Live online match (Match Durable Object) | Cloudflare + app | 6 | — |
| 8 | Friend challenges: search and challenge, or invite code | Cloudflare + app | 7 | — |
| 9 | Matchmaking, Glicko-2 rating, bots | Cloudflare + app | 7 | — |
| 10 | Ranked tiers, seasons, leaderboard, modes | Cloudflare + app | 9 | — |
| 11 | Question bank at scale | Cloudflare | 4 (can run alongside 5–10) | Question sources / review time |
| 12 | Hardening + launch readiness | All | 10, 11 | Privacy policy / ToS text, store listings |

**Execution:** phase by phase, only on your command (e.g. "start Phase 1"). A phase is never started without one.

**Rules for every phase:**
- Own branch from `main` (after `builder/brawler-performances` merges).
- Run checks and report actual results, diffing Jest (run from PowerShell) against the ~157-failure baseline.
- Update docs.
- **Stop at the gate and wait for approval.**

---

## Phase 1: Engine v2 (own pace, 15 questions, escalation, decision)

**Goal:** the new match rules, in the pure engine only, proven by tests and a balance simulation.

**Rules** (`src/game/battle/rules.ts`):
- Add `questionCount: 15` and `nextQuestionDelayMs: ~400`.
- Add `damageTiers`: Q1–5 base 10, Q6–10 base 12, Q11–15 base 15. The attacker's own question number picks the tier.
- Keep the 12 s timer, speed bonus, boosters and passives as they are.

**Engine refactor** (`engine.ts`, `types.ts`):
- Per-side cursor `{ index, turn, opensAtMs, done }` replaces the shared `turn`.
- Each answer or timeout resolves that side alone. A correct answer strikes immediately.
- `Resolution` becomes a per-side event `{ key, side, atMs, result, hit | null }`.
- Remove the `'resolved'` phase and the `advance` action. Phase becomes `'live' | 'finished'`.
- `answer` / `activateBooster` carry a `questionKey`. A stale key returns a `stale-question` error.
- End conditions: KO immediately. Otherwise, once both sides are final on Q15, apply the tiebreak ladder (HP → correct count → summed `correctTimeMs` → draw).
- `BattleOutcome.winner: Side | null`. New end reasons `'decision' | 'draw'`; legacy reasons stay readable.

**Draws and storage:**
- Draw rewards (e.g. 75 XP / 35 coins) in `src/game/rewards.ts`.
- Validation of draws in `src/services/player-storage.ts`.

**Balance simulation:**
- `scripts/simulate-matches.ts` runs about 10k AI-vs-AI matches using the existing `planOpponentTurn` and reports KO, decision and draw rates and average length.
- Tune the tiers until KO is ≥ 75% and draws are < 1%.

**Docs:** rewrite the continuous-combat section of `docs/GAMEPLAY_DECISIONS.md`.

**Gate:**
- Engine tests pass: own-pace ordering, simultaneous attacks, KO voiding a later hit, stale key, per-side Extra Time, tiers, each tiebreak step, draw.
- The sim report meets its targets.
- Typecheck passes.

**Out of scope:** UI changes (the battle screen may be temporarily broken behind the old store until Phase 2), any networking.

---

## Phase 2: Own-pace battle UI + Practice mode

**Goal:** a full offline match against the AI on the new rules, feeling continuous.

**Battle store** (`src/features/battle/store.ts`):
- Drop `REVEAL_MS`, `attackHoldMs` gating and the advance logic. Expose the per-side event feed.

**Question card:**
- On answer, lock and flash the correct option for ~350 ms (`answerFlashMs`), then the next question slides in.

**HUD:**
- "Q 7/15" plus a rival progress pip.
- An OVERDRIVE banner at Q11.
- After your Q15, "Waiting for rival · Q12/15" while the arena stays live.

**Combat stage** (`CombatStage.tsx`):
- Plays a keyed **event queue**: overlapping attacks play back to back.
- If the queue falls more than ~1.5 s behind, wind-ups are skipped. Animations never gate input or the clock.

**Results:** the result screen shows decision and draw outcomes.

**Modes:** rename the offline mode to **Practice** (`src/data/modes.ts`).

**Tests:** rewrite the affected battle, pacing and animation tests.

**Gate:**
- Full Practice matches play in the browser and the Android emulator: a KO, a decision and a forfeit.
- Rewards and the chest still settle exactly once.
- Jest shows no new failures against the baseline.

**Out of scope:** perspective changes, server.

---

## Phase 3: Mirrored perspective

**Goal:** every player sees their own Brawler on the left and the rival on the right. Attacks and effects mirror correctly.

**View:**
- `selectBattleView(state, nowMs, me: Side = 'player')`: the view's `player` is always "me".
- Hit attackers and per-side results map to that perspective.

**Battle effects:**
- When the signature effects from `src/components/world/attack-fx.ts` come into battle, they take a `direction` and draw inside a `scale(-1, 1)` transform about the attacker.
- STRIKE/BLOCK/KO lettering and damage numbers are drawn outside the flip, so text never reads backwards.

**Test:** render one state from both seats.

**Gate:**
- Tests show each Brawler on its owner's left and the rival's right, hit directions swapped and text never mirrored.
- Visual check of one match from both seats in the dev preview.

**Out of scope:** server.

---

## Phase 4: Cloudflare foundation + guest accounts

**Goal:** a deployed Cloudflare backend the app can talk to, with instant guest accounts.

**Repo:**
- New `server/`: wrangler + Hono + its own tsconfig (`@cloudflare/workers-types`).
- Exclude it from the Expo tsconfig, Jest and Metro.
- ESLint boundary: `src/game/**` and the shared `src/data/*` may not import `react-native`, `expo-*` or `src/components` at runtime.

**Environments:**
- `wrangler dev` (local D1/DO), `staging`, `production`.
- Secrets via `wrangler secret`.

**D1 migration** `server/migrations/0001_init.sql`:

| Table | Purpose |
|---|---|
| `users` | Account: username (unique, case-insensitive), avatar, `is_guest`, `deleted_at`, `active_match_id` |
| `auth_identities` | (provider, subject) → user; provider is guest, google or apple |
| `refresh_tokens` | Hashed, rotating, with expiry and revocation |
| `profiles` | Level, XP, coins, shards, fighter, booster IDs |
| `inventory` | Collectibles owned |
| `seasons` | Season start and end |
| `ratings` | Per (user, season, queue): rating, RD, volatility, record |
| `matches` | One row per match |
| `match_players` | Per-seat match record; `user_id` NULL plus `is_bot` for bots |
| `reward_ledger` | unique(user, match, kind), which makes grants idempotent |
| `capsules` | Earned capsules and their opened state |
| `questions` | Question bank |
| `question_reports` | Player-reported problems |

**Guest auth:**
- The app generates an install secret (`expo-crypto`) and keeps it in `expo-secure-store`.
- `POST /v1/auth/guest` creates a user with an auto name (e.g. `Brawler4821`).
- Tokens: a 15-minute access JWT (`jose`) and a 60-day rotating refresh token.

**API skeleton:**
- `/v1/auth/{guest,refresh,logout}`
- `GET /v1/me`
- `GET /v1/config` (minimum app version)

**App:**
- `src/services/api.ts` (auth headers, refresh on 401) and `src/services/auth.ts`.
- Add `expo-dev-client` and an EAS development build profile. Native sign-in in Phase 5 cannot run in Expo Go; EAS builds iOS without a Mac.

**Gate:**
- Server tests with `@cloudflare/vitest-pool-workers` (real workerd + D1) cover the guest flow, refresh rotation and revoked tokens.
- Staging is deployed; the app creates a guest on first launch, and that guest survives app restart.

**Out of scope:** Google/Apple sign-in, moving progression to the server.

---

## Phase 5: Google + Apple sign-in, linking, account deletion

**Goal:** players can secure their guest progress with Google or Apple and sign in on another device.

**App:**
- `@react-native-google-signin/google-signin` (iOS + Android).
- `expo-apple-authentication` (iOS, native button).
- Welcome screen: **Play now** / **Continue with Apple** / **Continue with Google**.
- A "Link account" card in Career/Settings.

**Worker:**
- `POST /v1/auth/google` and `/v1/auth/apple` verify the ID token with `jose.createRemoteJWKSet` (Google or Apple keys; check `iss` and `aud`; nonce for Apple).
- Capture Apple's name and email on first authorization only.

**Linking:**
- New identity while signed in as a guest: attach it, keeping progress.
- Identity owned by another account: offer "Switch to that account" (guest progress left behind) or Cancel.

**Account deletion:** `DELETE /v1/me` soft-deletes, anonymizes match history and revokes the Apple token through Apple's revoke API. Apple requires in-app deletion.

**Later in this phase:** Apple sign-in on Android through a web flow (`expo-auth-session` to a Worker callback).

**Design:** new screens use the VOLT design system and are a good handoff to Aayush for visuals.

**Your setup:**
- Apple Developer Program, with Sign in with Apple enabled on the final bundle ID.
- Google Cloud OAuth clients (iOS, Android using the EAS SHA-1, Web).
- Final bundle ID and package name. `com.brainbrawl.app` is QA-only today.

**Gate:**
- Server tests pass with mocked JSON Web Key Sets (JWKS): valid and invalid tokens, linking, conflict, deletion.
- On physical iPhone and Android dev builds: guest → link Google → reinstall → sign in → same progress. The same check passes with Apple on iPhone.

**Out of scope:** progression on the server.

---

## Phase 6: Server-owned progression

**Goal:** the server is the source of truth for XP, coins, shards, inventory, loadout, match history and capsules.

**Worker endpoints:**
- `GET/PUT /v1/me` (loadout, identity with username uniqueness and a profanity filter).
- `GET /v1/matches`, `GET /v1/matches/:id`.
- `POST /v1/capsules/:id/open`.

**Reward logic:**
- `grantMatch` / `revealCapsule` run on the server.
- The capsule RNG is seeded with a server secret plus the match ID, so drops can't be predicted.

**App:**
- `src/store/player-store.ts` keeps its public API, now backed by API calls with an AsyncStorage read cache.
- The "UI updates only after the save succeeds" behavior maps directly to "after the server returns 200"; the chest ritual flow is unchanged.
- Practice gives no rewards.
- Local demo data is not migrated; new accounts start with the starter collection.

**Gate:**
- Server tests pass: grants are idempotent under a double call, a capsule opens once, unowned equipment is rejected.
- In the app: equip, rename and open a capsule; the data persists across reinstall plus sign-in.

**Out of scope:** online matches. Server match results are seeded by test fixtures in this phase.

---

## Phase 7: Live online match (Match Durable Object)

**Goal:** two real players complete a full match through Cloudflare.

**Match lifecycle:** `waiting` → `draft` → `vs` → `battle` → `finished`.

- **Draft (simultaneous):**
  - Both players ban at the same time (10 s), then pick at the same time (10 s), then the system fills to 5 categories. A shared pick counts once.
  - On timeout the server picks for the player. This adapts `src/features/category-draft/draft.ts`.
- **Questions:** 15 from D1 for the 5 categories, ordered easier to harder, passed to `createBattle(..., { bank })`.
- **VS:** both clients send `ready` after assets load. The battle starts when both are ready, or after 10 s at most.
- **Battle:**
  - Every client message becomes `step()` with a server timestamp.
  - A DO alarm fires at the next deadline, question opening or AI step.
  - State is saved to DO storage after each step.
  - WebSockets use the Hibernation API.
- **Per-seat output:** each seat gets `selectBattleView(state, now, seat)` plus new events. The correct answer is never sent early.
- **Time sync and latency:**
  - Ping/pong measures clock offset and round-trip time (RTT).
  - `answer.atMs = serverReceive − min(RTT/2, 150 ms)`, never earlier than the question's opening.
- **Disconnects:**
  - Timers keep running.
  - The client auto-reconnects from a snapshot ("Reconnecting…").
  - Absent for more than 30 s means forfeit.
  - `active_match_id` drives **Rejoin** after an app restart.
- **Finish:** one D1 `batch()` writes match, players, rewards and capsule. It is idempotent and retried by alarm, and the result is pushed to both clients.
- **Protocol v1:**
  - Client → server: `hello`, `ping`, `draft.ban`, `draft.pick`, `ready`, `answer{questionKey, optionIndex}`, `booster{questionKey, boosterId}`, `forfeit`.
  - Server → client: `pong`, `snapshot`, `draft.state`, `battle.view`, `battle.events`, `result`, `error`.
- **Testing pairing:** a dev-only "direct match" endpoint pairs two test accounts. Phase 8 replaces it with invite codes; real matchmaking comes in Phase 9.

**App:**
- `src/features/online-match/{connection,store}.ts`.
- A `useBattleSource()` hook lets Battle, Draft and VS screens run on the local store (Practice) or the online store, without changing their rendering components.

**Gate:**
- Server tests: a full match with two fake socket clients, reconnect, 30 s forfeit, a double result write that grants exactly once, and a check that no answer leaks before resolution.
- End to end: web plus Android emulator play a full match through staging, each seeing itself on the left.

**Out of scope:** matchmaking, rating, bots.

---

## Phase 8: Friend challenges (search a player, or share an invite code)

**Goal:** challenge a specific person, either by finding them by username or by sending them a code or link.

**Two ways to start a challenge:**

| Way | Flow |
|---|---|
| Search and challenge | Search by username → tap **Challenge** → they get a live invite (Accept / Decline, 60 s) → both go straight to the draft |
| Invite code | Tap **Create code** → get a 6-character code (e.g. `K7QX2M`) and a link → share through the phone's share sheet (WhatsApp, iMessage…) → the friend types the code or taps the link → both go straight to the draft |

**Cloudflare:**
- Migration `0002_challenges.sql`:
  - `challenges`: id, code (unique), from_user, to_user (nullable), status (pending, accepted, declined, cancelled, expired), match_id, expires_at.
  - `blocks`: user_id, blocked_user_id.
- `GET /v1/players/search?q=`:
  - Username prefix search on a case-insensitive index.
  - Returns name, avatar, level, tier and online status.
  - Rate limited. Excludes deleted users, blocked users and players who turned challenges off.
- `POST /v1/challenges`: send `toUserId` for a direct invite, or nothing for a code. For a code, the Worker creates the Match DO in `waiting` right away and maps code → match.
- `POST /v1/challenges/:code/accept` and `POST /v1/challenges/:id/{decline,cancel}`. Codes are single-use and expire after 10 minutes; direct invites expire after 60 s.
- **PlayerHub Durable Object** (one per user):
  - The app keeps a hibernated WebSocket open to it while the app is in use.
  - It tracks online status and delivers incoming invites instantly.
  - Offline players can't get direct invites; the UI says "Offline — send an invite code instead".
- Share link `https://<api-domain>/c/K7QX2M`, served by the Worker. It opens the app through the existing `brainbrawl://` scheme (already in `app.json`), or shows store links if the app isn't installed. Universal Links / App Links can come later.

**Friendly match rules:**
- No rating change. XP only (no coins or capsules), so nobody can farm rewards with a second account.
- Same engine, draft, mirrored view and reconnect rules as Phase 7.
- A **Rematch** button on the result screen sends a new direct challenge to the same player.
- Guests can create and join codes, so a friend can play right after installing.
- Settings get an "Allow challenges" toggle, and a player card gets a **Block** action.

**App:**
- Enable the existing `friend-challenge` mode in `src/data/modes.ts` (currently shown as unavailable).
- A Challenge screen with two tabs:
  - **Find player**: search box, results with an online dot, and a Challenge button.
  - **Invite code**: create a code and share it via `Share`, or enter a friend's code.
- An incoming-invite banner that appears on any screen, with a countdown.
- A deep-link route `app/challenge/[code].tsx`.
- This replaces Phase 7's dev-only direct-match endpoint.

**Gate:**
- Server tests:
  - search: prefix matching, blocked players, opted-out players
  - codes: creation, expiry, single use
  - direct invites: accept, decline, timeout, cancel
  - PlayerHub online status
  - a friendly match grants XP only and leaves ratings unchanged
- End to end, two flows each ending in a full match:
  - device A searches for B and challenges; B accepts
  - A creates a code; B joins once by typing it and once via the link

**Out of scope:** push notifications to offline friends, a friends list.

---

## Phase 9: Matchmaking, Glicko-2 rating and bots

**Goal:** press Duel and get a fair opponent: a human of similar rating, or a bot.

**Rating:**
- `server/src/rating/glicko2.ts`: start at 1500 / RD 350 / volatility 0.06; one match per rating period.
- Draw counts as 0.5; forfeit or abandon counts as a loss.
- Ratings are separate per queue (quick, ranked) and are updated in the Phase 7 finish batch.

**Matchmaker DO** (one per queue):
- The Worker authenticates the player and validates the loadout from D1.
- While players are waiting, the DO ticks every 1 s.
- Search window: `min(400, 75 + 25 × secondsWaited) + RD/4`. The oldest players are matched first, to the closest rating inside both players' windows, avoiding an immediate rematch.
- A pair creates a Match DO and both players receive a signed ticket. If someone fails to connect within 10 s, the match is aborted and the present player is re-queued at the front.
- A user can be in one queue or match at a time.

**Bots (unlabeled):**
- After a randomized 15–25 s, the Matchmaker starts a Match DO with a bot seat.
- Bot persona: a name from a curated pool, a plausible Brawler and loadout, and a level and tier near the player's.
- Strength: rating mapped to the existing AI `level`, targeting about a 50% win rate.
- Rating effect: the player's rating updates as if against an equal-rated opponent; the bot has no stored rating.
- `is_bot` is recorded server-side only.
- Terms of Service will state that matches may include AI opponents.

**App:**
- `src/services/online-matchmaking.ts` implements `MatchmakingService`.
- `FoundMatch` gains `transport` and `ticket`.
- The search screen shows a neutral "Searching…".

**Gate:**
- Server tests: window widening, pairing, rematch avoidance, bot timing, abort and requeue, and Glicko-2 values matching Glickman's published example.
- End to end: two clients get paired with each other, and a lone client gets a bot within 25 s. Ratings change after both kinds of match.

**Out of scope:** visible tiers, leaderboard.

---

## Phase 10: Ranked tiers, seasons, leaderboard, modes

**Goal:** a visible ranking ladder that players can climb.

**Tiers:**

| Tier | Rating band | Divisions |
|---|---|---|
| Bronze | < 1100 | III–I |
| Silver | 1100–1300 | III–I |
| Gold | 1300–1500 | III–I |
| Platinum | 1500–1700 | III–I |
| Diamond | 1700–1900 | III–I |
| Champion | 1900+ | — |

- The visible tier comes from `rating − 2·RD`, so new players start low and climb as the system gains confidence.
- The first 5 ranked matches show "Placement n/5".

**Seasons:** 8 weeks each, with a soft reset (`rating = 1500 + (rating − 1500)/2`, `RD = min(350, RD + 100)`).

**Leaderboard:** `GET /v1/leaderboard`, top 100 per season, cached 60 s with the Cache API.

**Modes** (`src/data/modes.ts`):

| Mode | Who can play |
|---|---|
| Quick Duel | guests allowed |
| Ranked | linked accounts only (prompts to link) |
| Friend Challenge | anyone (from Phase 8) |
| Practice | anyone, offline |

**Real ranks:** Arena and Career show real ranks, and the "Rank is labeled demo" README note is removed.

**Gate:**
- Tests cover tier mapping, placement, season reset and leaderboard order.
- In the app: a rank-up after wins, a guest blocked from Ranked until linked, and the leaderboard loads.

---

## Phase 11: Question bank at scale (can run alongside Phases 5–10)

**Goal:** enough fact-checked questions that online matches rarely repeat.

**Target:** at least 300 per category (2,400+) at launch, in D1. The server chooses questions; the client never holds the bank for online play.

**Import:** `server/scripts/import-questions.ts` imports versioned CSV/JSON.

**Sources:**
- Licensed datasets; check the license (Open Trivia DB is CC BY-SA).
- AI-drafted questions, fact-checked by a person before activation.

**Quality loop:**
- Per-question correct rate recalibrates difficulty.
- An in-game **Report question** button.

**Practice:** keeps a modestly expanded bundled bank.

**Gate:** the import runs against staging, and a category audit shows the counts and difficulty spread. The report button writes to D1.

---

## Phase 12: Hardening + launch readiness

**Security:**
- Rate limits on auth and queue.
- Flag implausibly fast answers (< 300 ms).
- Protocol version check, with a force-update screen driven by `/v1/config`.

**Observability:**
- Workers Logs and Analytics Engine metrics: KO rate, match length, queue time, bot rate, disconnects.
- Client crash reporting is optional (Sentry).

**Load test:** N fake WebSocket clients against staging.

**Legal and stores:**
- Privacy policy and Terms of Service, including the AI-opponent clause.
- Age rating, data-safety forms, and in-app account deletion (verified).

**Device QA:** physical iOS and Android, per the existing phase plan (PH-11).

**Gate:** the load test holds the target concurrency, and a physical-device QA checklist is completed and recorded.

---

## Risks

| Risk | Mitigation |
|---|---|
| Unlabeled bots | Some store and consumer rules treat undisclosed bots as deceptive. Disclose in the Terms of Service and revisit before any paid features. |
| Own-pace animation overload | The Phase 2 event queue skips wind-ups when it falls behind. |
| Latency fairness | Bounded RTT compensation, measured on real mobile networks in staging. |
| Native sign-in can't run in Expo Go | EAS dev builds from Phase 4. Expo Go stays usable for Practice-only UI work. |
| Player search can expose bots | A bot's name from matchmaking returns no player when searched. Bot persona names are reserved so no human can register them. Showing bots as offline profiles would hide this better, but it deepens the deception. Recommendation: accept the risk. |

## Later (not in this plan)

Push notifications (including challenges to offline friends), friends list, emotes, region sharding,
season rewards, purchases, localization, spectating.
