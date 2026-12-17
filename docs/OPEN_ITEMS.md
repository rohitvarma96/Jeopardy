# Open items

Everything still to do on Brain Brawlers, in one list. Tick an item when it is done, and add the
commit or date next to it.

Last updated: 17 December 2026. Animations level 1 and the first batch below are in main
(35215e6, pushed); the server side is live on staging (worker be3dd04a).

---

## Question bank

Rules for questions: [GAME_SCORING_AND_LEVELLING.md](GAME_SCORING_AND_LEVELLING.md), section 5.

- [x] **Rewrite the 206 duplicate questions** listed in
  [Question Bank/OVERLAP_CHECKLIST.md](Question%20Bank/OVERLAP_CHECKLIST.md) (the same fact in two
  categories). *(17 December 2026: all 8 banks PASS with 0 warnings; `cross_check.py v2` finds 0
  pairs; practice pack rebuilt, 14 of its questions changed.)* Still to do:
  - [x] `npm run questions:import:staging` (in `server/`): the 206 rows updated in place, now
    version 2 *(e593174, staging, 17 December 2026)*.
  - [ ] A new app build, since the practice questions changed.
- [ ] **Write the Space bank** (1,500 questions) to `GENERATION_PROMPT.md`. Run `cross_check.py`
  before calling it done: Science already has 150 space and astronomy questions.
- [ ] **Write the Technology bank** (1,500 questions). Science already has 79 everyday-technology
  questions, so check against it the same way.
- [x] **Add the cross-category check to `validate_bank.py`**, so every bank is tested against the
  others automatically. *(35215e6)* Each bank FAILs until its overlap rewrites are done.
- [x] **"Report question" button** in the app: on the result screen, with a server route and a
  limit of 30 a day. *(35215e6; server live on staging 17 December 2026; the app needs a new build)*
- [ ] **Tune difficulty from real results**: once there is play data, compare how often each tier is
  really answered correctly with the targets, and adjust question levels or where the ramp ends
  (`QUESTION_RAMP` in `src/game/battle/questions.ts`).
- [x] *(Minor)* **Offline practice remembers what you have seen**, so practice questions repeat less.
  *(35215e6; needs a new build)*
- [x] **Question history kept small:** `question_seen` stored once (migration 0006) and forgotten
  after 180 days by a daily job. *(35215e6; live on staging 17 December 2026)*
- [x] **No giveaways inside a match:** two questions where one names the other's answer are never
  in the same match. *(35215e6)*

## Design (Aayush)

- [ ] **Icons and crests for Literature and Art & Architecture.** The current ones are placeholders
  drawn by `scripts/build-world-icons.cjs` and `scripts/build-relay-units.cjs`.
- [ ] **Draft screen with 10 categories.** The grid now has a third row with two tiles (offline:
  `app/battle/category-draft.tsx`; online: `src/components/online/OnlineDraft.tsx`).

## Online plan ([online/Plan.md](online/Plan.md))

- [ ] **Phase 9, rest:**
  - [x] Skill rating (Glicko-2): recorded for every Open challenge match; pairing stays by level.
    *(35215e6; live on staging 17 December 2026)*
  - [x] Check Open challenge on staging (17 December 2026): a lone player got a bot after 26.8 s of
    searching (a bot is due 15-25 s after joining; the app sees it at its next 2-second poll); two players searching together got each
    other in 1-2.5 s; both matches were rated and recorded, and the test guests deleted.
- [ ] **Phase 10, Ranked:** tiers (Bronze to Champion), placement matches, 8-week seasons,
  leaderboard. Decide whether Ranked uses the Grandmaster and Legend questions (levels 41–50),
  which normal matches never ask.
- [ ] **Phase 12, launch readiness:**
  - [x] Rate limits on sign-in (30 a minute per network address) and on every signed-in request
    (120 a minute per player); correct answers faster than 0.3 s counted per match for review.
    *(638fdd7, live on staging 18 December 2026, worker 5beaaf9d. Cloudflare's counting is
    approximate: on staging the limits cut in at roughly twice the number, the 63rd sign-in call
    and the 243rd request in a minute.)*
  - [x] Version check with an "Update required" screen, so an old app never meets content it
    cannot handle. *(638fdd7; needs a new build. Raise `MIN_APP_VERSION` or
    `MATCH_PROTOCOL_VERSION` before shipping anything an older app cannot handle.)*
  - [ ] Load test: many fake players against staging at once. The script is ready
    (`npm run load-test`); a 6-player run on 18 December finished every match with no errors
    (answer round trip: 65 ms median, 93 ms at the 95th percentile). Still to do: a large run
    (for example 100 players) after the next deploy, and agree the target.
  - [ ] Privacy policy and Terms of Service, including that opponents may be AI.
  - [ ] Store paperwork: age rating, data-safety forms, account deletion verified.
  - [ ] Real-device checks on iPhone and Android, recorded.
  - [ ] Production server (the app still talks to staging).

## Waiting on Rohit

- [ ] **Phone checks** for Phases 2–5, and the Phase 6 check in the app: equip a Brawler, change
  your name, open a chest.
- [ ] **Google and Apple sign-in:** set up and test (iPhone: Google and Apple; Android: Google).
- [ ] **Google Play internal testing:** on hold; next are the Play Console forms.

---

## Done recently

- [x] Animations level 1 (`astra-branch`, 17 December 2026).
- [x] Question banks in the app and server: easy-to-hard ramp, no repeats online, 10 categories
  (fe9c247, live on staging 17 December 2026).
- [x] Open challenge: matchmaking with a 5-level limit and bots (a1b301a, live on staging
  17 December 2026).
