# Live matches and friend challenges (online plan, Phases 7 and 8)

How two players play each other through the Cloudflare Worker. Written 2026-12-03.

## The flow a player sees

1. **Start a challenge** (Arena → the mode button under the Arena → **Challenge a friend**, or the
   `/challenge` screen):
   - **Invite code:** **Create code** opens the waiting room with a 6-character code (no 0/O or 1/I/L)
     and **Share invite** (the phone's share sheet: WhatsApp, iMessage...). The code works once, for 10 minutes.
   - **Find player:** type 2+ letters of a name; results show level and an online dot. **Challenge**
     (online players only) sends a live invite that waits 60 seconds. **Block** hides both players from
     each other.
2. **The friend joins**: types the code under Friend Challenge → **Join match**, or taps the link
   (`https://<api>/c/CODE` opens `brainbrawl://challenge/CODE`), or taps **FIGHT** on the invite banner
   that appears over any screen. A first launch from a link plays as a guest straight away.
3. **Draft** (both at once): ban (10 s), then pick (10 s). A stage closes as soon as both have chosen;
   the server chooses for anyone who does not. The rival's choice is hidden until the stage closes.
   Both picks (once if the same) plus system choices make five categories.
4. **VS**: each phone loads the arena and says ready; the battle starts when both are ready, or after
   10 s at most.
5. **Battle**: the same own-pace engine as Practice, run by the server. Each player sees themselves on
   the left.
6. **Result**: saved to both accounts as a **friendly** match: XP only (no coins, no chest), no rating
   change. A forfeit pays nothing to either side. **Rematch** challenges the same friend again.

Leaving before the battle calls the match off for both. In the battle, the back button asks to forfeit.
A dropped connection reconnects by itself; a player gone 30 s loses by forfeit (before the battle the
match is called off). After an app restart the Arena shows **MATCH IN PROGRESS / TAP TO REJOIN**.

## Server pieces (server/src)

| Piece | Job |
| --- | --- |
| `match/room.ts` `MatchRoom` (Durable Object, one per match) | Waiting → draft → VS → battle → finished/cancelled. Hibernatable WebSockets tagged by seat; one alarm for every timer; per-seat snapshots; records the result once (single flight, idempotent SQL, retried every 5 s up to 12 times). |
| `hub/hub.ts` `PlayerHub` (Durable Object, one per player) | Online status (an open hub socket), live invites (`invite`, `invite.closed`), pending invites sent on connect, a soft search rate limit. |
| `challenges/challenges.ts` | Create (code or direct), accept (exactly one wins), decline, cancel, incoming, search, block/unblock. A new invite withdraws the player's previous unanswered one. |
| `realtime/tickets.ts` | One-minute HMAC tickets for WebSockets (`POST /v1/matches/:id/ticket`, `POST /v1/hub/ticket`), so access tokens never go in URLs. |
| `challenges/link.ts` | The `/c/:code` page. |
| migration `0004_challenges.sql` | `challenges`, `blocks`, `profiles.allow_challenges`. |

Endpoints: `POST /v1/challenges` (`{toUserId}` or `{}`), `POST /v1/challenges/:codeOrId/accept`,
`POST /v1/challenges/:id/decline|cancel`, `GET /v1/challenges/incoming`, `GET /v1/players/search?q=`,
`POST|DELETE /v1/players/:id/block`, `GET /v1/live`, `PUT /v1/me {allowChallenges}`,
WebSockets `/ws/matches/:id?ticket=` and `/ws/hub?ticket=`.

Timing rules (`src/features/online-match/protocol.ts`): timers run 150 ms behind the clock, and an
answer counts from half the measured round trip earlier (capped at 150 ms), never before the engine's
present. The worker's entry module (`src/index.ts`) may export only the app and the Durable Object
classes; constants live elsewhere (workerd refuses to start otherwise).

The protocol in one line: the app sends `ping`, `draft.ban`, `draft.pick`, `ready`, `answer`,
`booster`, `forfeit`, `leave`; the server sends `state` (the seat's whole snapshot), `pong`, `error`.

## App pieces (src)

`features/online-match/`: `protocol.ts` (shared with the server), `socket.ts` (reconnecting WebSocket:
backoff, ping/pong clock, silence detection, wake on foreground), `store.ts` (the match), `hub.ts` (the
hub), `source.ts` (the battle source and countdown hooks), `rejoin.ts`. Screens: `app/online/match.tsx`
(one screen that follows the server), `app/challenge/index.tsx`, `app/challenge/[code].tsx`;
`components/online/` (draft, VS, waiting room, invite banner). `BattleStage` runs from a `BattleSource`;
the battle controls use `BattleActionsContext`.

## Testing

- Server: `cd server && npm test` (workerd + local D1). Rooms have a development-only test clock
  (`advanceClock`), so timers and the 30 s forfeit run instantly.
- App: `tests/online-draft.test.ts`, `tests/online-match.test.tsx`, `tests/friend-challenge.test.tsx`
  (fake API plus `tests/fake-socket.ts`).
- End to end against a running Worker: two simulated players (a declined direct challenge, then a code,
  the draft, VS, a full battle and the saved result). The script lives outside the repo; the steps are
  the same as the server tests' helpers.
- Local Worker: `cd server && npm run db:migrate:local && npm run dev`, then point the app at it with
  `EXPO_PUBLIC_API_URL=http://<your-PC-LAN-IP>:8787 npm start` (phones) or `http://127.0.0.1:8787` (web).

## Deploying (staging)

1. `cd server`, make sure `npx wrangler whoami` shows the **Ideaverse007** account (error 7403 means the
   wrong account: run `npx wrangler login`).
2. `npm run db:migrate:staging` (applies any new file in `migrations/`).
3. `npm run questions:import:staging` whenever the question banks changed (safe to repeat; see
   docs/GAME_SCORING_AND_LEVELLING.md).
4. `npm run deploy:staging` (creates the `MatchRoom` and `PlayerHub` Durable Objects on first deploy).
5. Then publish the app over the air: `npm run update:testers` in the project root.
