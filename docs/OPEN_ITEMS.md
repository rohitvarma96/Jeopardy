# Open items

Everything still to do on Brain Brawlers, in one list. Tick an item when it is done, and add the
commit or date next to it.

Last updated: 17 December 2026, after the question banks went live on staging.

**Current focus:** animations (on their own branch from main). The items below wait until those are
reviewed.

---

## Question bank

Rules for questions: [GAME_SCORING_AND_LEVELLING.md](GAME_SCORING_AND_LEVELLING.md), section 5.

- [ ] **Rewrite the 206 duplicate questions** listed in
  [Question Bank/OVERLAP_CHECKLIST.md](Question%20Bank/OVERLAP_CHECKLIST.md) (the same fact in two
  categories). Then:
  - run `python validate_bank.py v2/<file>.jsonl` on each changed file and
    `python cross_check.py v2` (only the 3 known non-duplicates may remain);
  - run `node scripts/question-bank.mjs practice` and `npm run questions:import:staging` (in `server/`);
  - publish an app update (`npm run update:testers`), since the practice questions change.
- [ ] **Write the Space bank** (1,500 questions) to `GENERATION_PROMPT.md`. Run `cross_check.py`
  before calling it done: Science already has 150 space and astronomy questions.
- [ ] **Write the Technology bank** (1,500 questions). Science already has 79 everyday-technology
  questions, so check against it the same way.
- [ ] **Add the cross-category check to `validate_bank.py`**, so every bank is tested against the
  others automatically.
- [ ] **"Report question" button** in the app. The `question_reports` table already exists; the
  button and a server route are missing.
- [ ] **Tune difficulty from real results**: once there is play data, compare how often each tier is
  really answered correctly with the targets, and adjust question levels or where the ramp ends
  (`QUESTION_RAMP` in `src/game/battle/questions.ts`).
- [ ] *(Minor)* **Offline practice remembers what you have seen**, so practice questions repeat less.

## Design (Aayush)

- [ ] **Icons and crests for Literature and Art & Architecture.** The current ones are placeholders
  drawn by `scripts/build-world-icons.cjs` and `scripts/build-relay-units.cjs`.
- [ ] **Draft screen with 10 categories.** The grid now has a third row with two tiles (offline:
  `app/battle/category-draft.tsx`; online: `src/components/online/OnlineDraft.tsx`).

## Online plan ([online/Plan.md](online/Plan.md))

- [ ] **Phase 9, rest:**
  - [ ] Skill rating (Glicko-2). Open challenge pairs by level for now.
  - [ ] Check Open challenge on staging: a lone player gets a bot within 25 s, and two players
    searching together get each other.
- [ ] **Phase 10, Ranked:** tiers (Bronze to Champion), placement matches, 8-week seasons,
  leaderboard. Decide whether Ranked uses the Grandmaster and Legend questions (levels 41–50),
  which normal matches never ask.
- [ ] **Phase 12, launch readiness:**
  - [ ] Rate limits on sign-in and matchmaking; flag answers faster than 0.3 s.
  - [ ] Version check with a "please update" screen, so an old app never crashes on new content.
  - [ ] Load test: many fake players against staging at once.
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

- [x] Question banks in the app and server: easy-to-hard ramp, no repeats online, 10 categories
  (fe9c247, live on staging 17 December 2026).
- [x] Open challenge: matchmaking with a 5-level limit and bots (a1b301a, live on staging
  17 December 2026).
