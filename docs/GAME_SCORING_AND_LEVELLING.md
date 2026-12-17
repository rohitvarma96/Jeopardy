# Game scoring and player levelling

How a Brain Brawlers match is scored, how players earn XP and level up, how Open challenge pairs
players, and which questions a match asks. This is the single place for these choices. When you
change one of the numbers, change it in the file named next to it, then update this document in
the same commit.

Last updated: 17 December 2026 (question banks connected to the app and server).

---

## 1. At a glance

| Topic | The rule |
|---|---|
| Match | 15 questions, the same for both players and in the same order; each player moves at their own pace |
| Question difficulty | Rises steadily from question 1 (Novice) to question 15 (Master), the same in every match. **The players' levels never change it.** |
| Categories | 10. Each match uses 5, and asks 3 questions from each |
| Repeats | Online, a player is never given a question they (or their opponent) have already seen, while unseen ones remain |
| Damage | A correct answer hits for 10, 12 or 15 (questions 1–5, 6–10, 11–15), plus up to 3 for speed |
| Winning | Knock the rival out; otherwise more HP after question 15, then more correct answers, then faster correct answers |
| XP | Win 100, draw 75, loss 50, plus 5 per correct answer |
| Levels | The next level needs 100 × (current level + 1) XP. Levels have no ceiling |
| Matchmaking | Open challenge pairs players at most 5 levels apart; nobody suitable within 15–25 s means a bot |

---

## 2. A match, and how it is scored

**Code:** `src/game/battle/rules.ts` (numbers), `src/game/battle/damage.ts`, `src/game/battle/engine.ts`.
More detail: `docs/GAMEPLAY_DECISIONS.md` ("Own-pace combat").

- Both players start with **100 HP** and get the same **15 questions**, in the same order with the
  same answer order.
- Each question has a **12-second timer**, started when that player's question opens. Players answer
  at their own speed; the next question opens 0.4 s after an answer or timeout.
- **One answer per question.** A wrong answer or a timeout does no damage and costs no HP.
- A **correct answer attacks at once**:

  | Questions | Base damage |
  |---|---|
  | 1–5 | 10 |
  | 6–10 | 12 |
  | 11–15 ("overdrive") | 15 |

  - **Speed bonus:** +3 if answered in under 3 s, +2 under 6 s, +1 under 9 s, otherwise 0.
  - **Double Damage** (booster) doubles the base damage of the next correct answer.
  - **Brawler passives**, once per match: Arcane and Sylva +3 on the first correct answer; Shadow
    +3 on the first correct answer under 6 s; Titan takes 3 less from the first hit.
  - **Mind Shield** (booster) blocks the next incoming attack completely.
- **How a match ends:**
  1. **Knockout:** HP reaches 0. The match ends on the spot.
  2. **Decision**, if nobody is knocked out after both finish question 15: more HP wins; if equal,
     more correct answers; if equal, less total time spent on correct answers.
  3. **Draw**, if all three are equal.
  4. **Forfeit:** leaving, or being disconnected for 30 s, loses the match.
- **Combo:** consecutive correct answers are counted (and shown), but do not add damage.
  Streak Saver (booster) protects a combo from one miss.
- **"Score"** in match history is the damage a player dealt.

**Boosters:** each player takes 3 different boosters into a match and can use each once, at most
one per question: 50:50, Extra Time (+5 s), Double Damage, Mind Shield, Streak Saver.
Second Chance is switched off.

---

## 3. XP, coins, chests and levels

**Code:** `src/game/rewards.ts` (`REWARD_RULES`, `xpForLevel`); granted on the server in
`server/src/progression/rewards.ts`. The app never grants rewards itself.

### What a match pays

| Result | XP | Coins | Chest |
|---|---|---|---|
| Win | 100 + 5 per correct answer | 50 | Yes |
| Draw | 75 + 5 per correct answer | 35 | Yes |
| Loss | 50 + 5 per correct answer | 25 | Yes |
| Forfeit (either side) | 0 | 0 | No |

| Mode | What it pays |
|---|---|
| Open challenge (against a player or a bot) | Everything above |
| Play friend | XP only: no coins and no chest, so nobody can farm rewards with a second account |
| Play offline (practice) | Nothing: no XP, coins or chest |

**Chests** hold one collectible: common 70%, rare 25%, epic 5%. A duplicate turns into shards:
5 for a common, 15 for a rare, 40 for an epic. Each match pays out once per player, however often
the server retries the write.

### Levels

The XP needed to go from your level to the next is **100 × (your level + 1)**: 200 XP from level 1
to 2, 1,100 XP from level 10 to 11. There is no top level.

At roughly 115 XP a match (a mix of wins and losses), that is about:

| Level | Matches to get there |
|---|---|
| 5 | 12 |
| 10 | 47 |
| 15 | 103 |
| 20 | 182 |
| 25 | 282 |
| 30 | 403 |
| 40 | 712 |

**What a level does:** it decides who Open challenge pairs you with (section 4) and how strong a bot
rival plays. **It does not change which questions you get** (section 5).

---

## 4. Matchmaking (Open challenge)

**Code:** `server/src/matchmaking/matchmaker.ts` (`MAX_LEVEL_GAP`, `REMATCH_AFTER_MS`),
`server/src/matchmaking/bots.ts`, `src/features/online-match/protocol.ts` (`BOT_AFTER_MS`).

- You are paired with a player **at most 5 levels from you**, the closest level first. The gap does
  not widen however long you wait.
- Whoever has waited longest is paired first.
- Never with someone either of you has blocked.
- Not with the person you just played (for 3 minutes), unless you have both waited 10 seconds.
- If nobody suitable turns up within **15–25 seconds** (random), you get a **bot**: a believable
  name, avatar, Brawler and boosters, at a level within 1 of yours.
- **Play friend** has no level limit: you choose who you play. **Play offline** is always a bot.

### How strong a bot is

**Code:** `src/game/battle/opponent.ts` (`TIER_KNOW`, `knowProbability`).

- Its chance of knowing an answer is the share of people the question bank expects to know it
  (section 5's tiers: 90% for Novice down to 5% for Legend), **plus 3% for each level above 3**.
  The bonus stops growing at level 10 (+21%), so high-level bots stay beatable. The chance always
  stays between 5% and 95%.
- When it does not know, it guesses among the options it can see.
- It answers in 2–7 s when it knows (0.25 s faster per level above 3, up to level 10, never under
  0.5 s) and in 5–15 s when guessing, so it sometimes times out.
- It uses 50:50 on questions from level 21 (Skilled) up that it does not know.

### Skill rating

**Code:** `server/src/rating/glicko2.ts`, `server/src/rating/ratings.ts`; tables `ratings` and
`rating_history` (`server/migrations/0007_ratings.sql`).

- Every Open challenge match changes each player's **Glicko-2 rating**: a rating (start 1500),
  how sure the system is of it (RD, start 350) and how erratic the player is (volatility, start
  0.06; τ = 0.5). Each match is its own rating period.
- A win scores 1, a draw 0.5, a loss 0; **a forfeit is a loss**.
- Against a person, each player is rated against the other's rating from before the match.
  Against a **bot**, the player is rated as if against an equal (their own rating): a win gains as
  much as a loss costs.
- **Friend matches and Practice never change it.**
- Not shown in the app yet, and **pairing still goes by level** (above). The rating is collected
  now so Ranked (tiers, seasons, leaderboard) can start from real numbers. Until Ranked brings
  seasons, every rating belongs to a "Pre-season".

---

## 5. Questions

### Categories

There are **10 categories**. A match uses 5: each player picks one, and the system adds 3 from those
neither player banned.

| Category | Questions |
|---|---|
| Science, Sports, History, Movies & TV, Geography, Music, Literature, Art & Architecture | Full banks: 1,500 each |
| Space, Technology | 8 sample questions each, until their banks are written |

Literature and Art & Architecture were added with the banks. Their icons and crests are
placeholders (`scripts/build-world-icons.cjs`, `scripts/build-relay-units.cjs`) until design
redraws them.

### The banks

**Source:** `docs/Question Bank/v2/*.jsonl`, written to `docs/Question Bank/GENERATION_PROMPT.md`
and checked with `validate_bank.py` (inside one category) and `cross_check.py` (across categories).

Every question has a **level from 1 to 50**, in ten tiers of five levels:

| Tier | Levels | Name | Share of people who would know it |
|---|---|---|---|
| 1 | 1–5 | Novice | about 90% |
| 2 | 6–10 | Beginner | 80% |
| 3 | 11–15 | Apprentice | 70% |
| 4 | 16–20 | Intermediate | 60% |
| 5 | 21–25 | Skilled | 50% |
| 6 | 26–30 | Advanced | 40% |
| 7 | 31–35 | Expert | 30% |
| 8 | 36–40 | Master | 20% |
| 9 | 41–45 | Grandmaster | 10% |
| 10 | 46–50 | Legend | 5% |

The question card shows the tier, for example "Science · Apprentice".

### The difficulty ramp

**Code:** `src/game/battle/questions.ts` (`QUESTION_RAMP`, `rampBand`, `matchSlots`).

Every match climbs evenly from **level 1 on question 1 to level 40 on question 15**, about half a
tier per question. Each question is drawn from its own band of levels:

| Question | Levels | Tier | A typical player gets it right* | Damage |
|---|---|---|---|---|
| 1 | 1–2 | Novice | ~93% | 10 |
| 2 | 3–5 | Novice | ~93% | 10 |
| 3 | 6–8 | Beginner | ~85% | 10 |
| 4 | 9–10 | Beginner | ~85% | 10 |
| 5 | 11–13 | Apprentice | ~78% | 10 |
| 6 | 14–16 | Apprentice | ~78% | 12 |
| 7 | 17–18 | Intermediate | ~70% | 12 |
| 8 | 19–21 | Intermediate | ~70% | 12 |
| 9 | 22–24 | Skilled | ~63% | 12 |
| 10 | 25–26 | Skilled | ~63% | 12 |
| 11 | 27–29 | Advanced | ~55% | 15 |
| 12 | 30–32 | Advanced | ~55% | 15 |
| 13 | 33–34 | Expert | ~48% | 15 |
| 14 | 35–37 | Expert | ~48% | 15 |
| 15 | 38–40 | Master | ~40% | 15 |

\* The bank's "share who know it" plus a 1-in-4 lucky guess. These are design targets; tester
results will show the real numbers, and the ramp's end is a single setting
(`QUESTION_RAMP.toLevel`) if it needs moving.

- **Both players always get the same questions**, so the ramp is equally fair to both, whatever
  their levels.
- **Grandmaster and Legend (levels 41–50)** are not used in normal matches. They are kept for
  later modes, such as Ranked's top divisions or a hard mode.
- **Categories along the ramp:** the match runs in three rounds (questions 1–5, 6–10, 11–15). Each
  round asks one question from every category, in a shuffled order, so each category gets an easy,
  a middle and a hard question.
- **No fact twice in one match** (`MatchFacts` in `src/game/battle/questions.ts`): no question
  and no answer appears twice in the same match (this also catches the same fact filed in two
  categories; see `docs/Question Bank/OVERLAP_CHECKLIST.md`). Nor do two questions where one names
  the other's answer, such as "Which city is home to the Colosseum?" and "Which amphitheatre in Rome
  held gladiator fights?", since one would give the other away. Answers of 3 letters or fewer are
  too short to tell and are not checked.
- **Space and Technology** have fewer levels than the ramp needs, so they use the nearest level
  they have.

### No repeats (online)

**Code:** `server/src/questions/picker.ts`, table `question_seen`
(`server/migrations/0005_question_bank.sql`, made compact in `0006_question_tables.sql`).

- When a match's draft ends, during the VS screen, the server picks the 15 questions. For each
  question it takes, in this order:
  1. a question from the right category and level band that **neither player has seen**;
  2. otherwise an unseen one at the nearest level;
  3. otherwise (that player has seen the whole category) the question at the nearest level that
     they saw **longest ago**, so even a repeat keeps the ramp.
- Only human players count. A bot has no history.
- When the match ends, each player's history records the questions they actually reached.
- **How long a bank lasts:** normal matches use levels 1–40, which is 1,120 online questions per
  banked category (1,200 minus the 80 kept for practice). A match takes 3 from each of its 5
  categories, and each category is in about half of all matches, so a typical player sees no
  repeat in a category for roughly **750 matches** (about 370 if that category is in every match).
- **Phones never get the answers early.** The phone receives the question and its four options;
  the correct answer arrives only after that player has answered.
- If the database cannot be reached, the match uses the questions built into the app instead,
  by the same rules, so a match never stalls.
- Deleting an account deletes its question history.
- **History is kept for 180 days** (`SEEN_KEEP_DAYS`). A daily job (03:17 UTC, the Worker's cron
  trigger) forgets older entries, so such a question counts as unseen again. This keeps the table
  to recent play: one row per question a player saw, at about 75 bytes each, so a player who has
  seen every question (about 760 matches) uses under 1 MB.

### Reporting a question

**Code:** `server/src/questions/reports.ts`, table `question_reports`; in the app
`src/components/battle/QuestionReport.tsx`.

- After a match, **Report a question** on the result screen lists the questions that match asked
  (online: the ones the player reached; Practice: the same). The player picks one, chooses what is
  wrong (the answer is wrong, more than one answer is right, out of date, unclear or a typo,
  something else) and can add a note of up to 280 characters.
- One report per player per question: sending again replaces it. At most **30 new reports per
  player per day**.
- Reports are read and fixed by hand; nothing changes automatically. A fix goes into the bank file
  and the next import.
- Deleting an account keeps its reports, without the player's id.

### Offline practice

**Code:** `src/data/questions.ts`, `src/data/questions/practice.json`.

- Practice uses **640 questions built into the app**: 2 per level for levels 1–40, in each of the
  8 banked categories, plus the Space and Technology samples. The same ramp applies.
- These 640 are **never used online**, so the app itself holds no answers to online questions.
  (The server keeps a switched-off copy of them, only so a Practice question can be reported.)
- **Practice remembers what it asked**, on the phone only (`src/features/battle/practice-seen.ts`):
  the questions reached in each finished Practice match. The next Practice match skips them while
  unseen ones fit, then repeats the ones seen longest ago, the same order as online. It keeps the
  latest 800, more than the whole pack.

### Getting the banks into the app and server

**Code:** `scripts/question-bank.mjs`.

| Step | Command | What it does |
|---|---|---|
| 1 | `node scripts/question-bank.mjs practice` | Rebuilds the app's practice questions from the banks |
| 2 | `npm run questions:import:staging` (in `server/`) | Uploads the 11,376 online questions to the staging database, plus the 640 practice questions switched off (never asked online; there only so a player can report one) |

The import can be run again safely: questions are updated by id, and questions no longer in the
banks are switched off (never deleted, since player history refers to them). After the overlap
fixes or the Space and Technology banks, run both steps again; step 1 changes the app, so it also
needs an app update.

---

## 6. Where every number lives

| Setting | Value | File |
|---|---|---|
| Questions per match | 15 | `src/game/battle/rules.ts` (`questionCount`) |
| Question timer | 12 s | `src/game/battle/rules.ts` (`questionTimeMs`) |
| Starting HP | 100 | `src/game/battle/rules.ts` (`startingHp`) |
| Damage by question | 10 / 12 / 15 | `src/game/battle/rules.ts` (`damageTiers`) |
| Speed bonus | up to 3 | `src/game/battle/rules.ts` (`speedBonusMax`) |
| Difficulty ramp | levels 1 → 40 | `src/game/battle/questions.ts` (`QUESTION_RAMP`) |
| Categories per match | 5 | `src/game/rules.ts` (`MATCH_RULES.categoryCount`) |
| XP, coins, chest odds | see section 3 | `src/game/rewards.ts` (`REWARD_RULES`) |
| XP per level | 100 × (level + 1) | `src/game/rewards.ts` (`xpForLevel`) |
| Matchmaking level gap | 5 | `server/src/matchmaking/matchmaker.ts` (`MAX_LEVEL_GAP`) |
| Bot arrives after | 15–25 s | `src/features/online-match/protocol.ts` (`BOT_AFTER_MS`) |
| Bot knowledge | tier share + 3% per level above 3, up to level 10 | `src/game/battle/opponent.ts` |
| Practice questions | 2 per level, levels 1–40 | `scripts/question-bank.mjs` (`PRACTICE_PER_LEVEL`) |
| Online question history kept | 180 days | `server/src/questions/picker.ts` (`SEEN_KEEP_DAYS`) |
| Question reports per player | 30 a day | `server/src/questions/reports.ts` (`REPORTS_PER_DAY`) |
| Skill rating start | 1500, RD 350, volatility 0.06, τ 0.5 | `server/src/rating/glicko2.ts` |

**Balance check:** `npm run simulate` plays 10,000 bot-against-bot matches through the real engine.
With the ramp (17 December 2026): 97.2% end in a knockout (target: at least 75%), 0% draws (target:
under 1%), and about 36% of matches between average bots reach overdrive (question 11).

---

## 7. Decisions and why

| Date | Decision | Why | Rejected |
|---|---|---|---|
| 16 Dec 2026 | Difficulty follows a fixed ramp through the match, the same for everyone | Level measures how much someone has played, not how much they know. A fixed ramp gives newcomers hard questions at the end of every match and never stalls a long-time casual player on expert-only matches. It also needs no special rule for friend matches | Questions by player level; questions by the average of both players' levels (the higher-level player would get easier questions than their level, and the lower-level player harder ones) |
| 17 Dec 2026 | The ramp ends at Master (level 40), not Legend | At Legend about 29% answer correctly, barely above a 25% guess, so the highest-damage questions would be luck | Ramp to Legend (level 50) |
| 16 Dec 2026 | Open challenge level gap at most 5, never widening | A fair match matters more than a quick one; while few people play, a bot is the better fallback | The gap widening by one level per second of waiting |
| 16 Dec 2026 | 10 categories: Literature and Art & Architecture added; Space and Technology kept on samples | Every banked category is playable; adding all ten now means a new bank later needs no app update | Replacing Space and Technology |
| 16 Dec 2026 | A fact in two categories is fixed by rewriting one copy | Keeps every question unique for the no-repeat rule | Linking the copies on import |
| 17 Dec 2026 | Bot knowledge from the bank's tier shares; level bonus stops at level 10 | Uncapped, a level-15 bot knew nearly everything | The old easy/medium/hard table with 5% per level |
| 17 Dec 2026 | Online question history: stored compactly, forgotten after 180 days | The table grows with every match; this keeps it to recent play and well inside the database's 10 GB limit. A repeat after six months is fine | Keeping history forever; a per-player bitmap (smaller still, but a bigger change: kept in reserve) |
| 17 Dec 2026 | Glicko-2 rating recorded for Open challenge, pairing left by level | Ranked needs real ratings to start from; pairing by level was decided on 16 December and stays until Ranked | Pairing by rating now (the plan's original search window) |
| 17 Dec 2026 | Facts asked the other way round in two categories are kept apart in a match, not rewritten | Across matches they are normal trivia; only inside one match does one give the other away. The rule also catches pairs the scan misses | Rewriting about 137 more questions |

---

## 8. Still open

The open items (question bank, design, Ranked, launch readiness) are tracked in one checklist:
[OPEN_ITEMS.md](OPEN_ITEMS.md).
