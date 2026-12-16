# Gameplay decisions

Interpretations made where the specs leave room (ARC-05). Phase 3 covers the
pre-battle journey; Phase 4 combat and Phase 6 rewards are below. Combat
numbers live in `src/game/battle/rules.ts`; reward numbers in `src/game/rewards.ts`.

## Category draft (CTX-08)

- Order: player ban, opponent ban, player pick, opponent pick, system fill.
- Five match categories (`MATCH_RULES.categoryCount = 5`): the player's pick,
  the opponent's pick, and three seeded system choices from the six remaining
  categories (ten in all since the question banks; the rest are unused).
- Which questions a match asks (the difficulty ramp, three per category, no
  repeats online) is in docs/GAME_SCORING_AND_LEVELLING.md, section 5.
- Local AI strategy: take the first still-available category in the
  opponent's fixed ban/pick priority list (`src/data/opponents.ts`), falling
  back to canonical category order. No randomness, so a draft is reproducible.
- Invalid actions (banning twice, picking a banned/picked category, picking
  during the ban stage) throw; the UI disables them first.

## Mock matchmaking

- `src/services/mock-matchmaking.ts` implements a `MatchmakingService`
  interface so a real service can replace it later. No network access.
- Fixed 1.2 s delay, cancellable through `AbortSignal` (timer cleared).
- The pure mock resolver uses seed `n` and opponent `OPPONENTS[(n - 1) % 4]`.
  The seed starts at 1 on each app launch and advances per found match.
  Phase 6's screen replaces the resolver's temporary `local-n` ID with a
  durably reserved `reward-match-k` ID before accepting the match. The
  persisted counter prevents collisions across app restarts without changing
  seeded AI/question behavior. Cancelling before resolution does not reserve
  an ID; cancelling during its write can leave a harmless counter gap.
- Only Practice (formerly Offline Duel, mode id `practice`) is selectable. Ranked Online and Friend Challenge are
  shown as unavailable future modes.

## Selections and persistence

- **Superseded by online Phase 6 (server-owned progression), below.** The account's progression now
  lives on the server; the device keeps only a copy and its own sound and motion settings.
- Defaults: Astral Sage (stable ID `arcane`); boosters 50:50, Extra Time, Mind Shield.
- (Historical) prototype Phase 6 used `brain-brawl/player-data`, version 2, for equipment, profile,
  inventory, completed reward records and the match-ID counter in one
  serialized write. State is published only after storage succeeds.
- The old version-1 `brain-brawl/player-selections` key is read once during
  migration and left unchanged. Malformed legacy fields and unowned old
  selections reset to the owned starter equipment with a warning.
- Current records validate IDs, balances, XP/levels, owned equipment, unique
  match claims, capsule settlements and counter consistency. Malformed or
  unsupported data fails closed, is not overwritten, and shows a retry error.
  This avoids clearing an idempotency ledger and granting old matches again.
- Fighter is saved when confirmed; the loadout is saved when battle entry
  passes validation. Match state (mode, opponent, draft) is transient and is
  never persisted.
- Battle entry requires an available mode, a found match, a complete draft
  (5 distinct, non-banned categories), an owned fighter and exactly three distinct
  owned, battle-available boosters (`validateMatchSetup`). Second Chance cannot
  be equipped for a new battle; a saved loadout containing it must be changed.
  Failed selection saves do not enter
  battle. An unsaved finished match cannot be replaced by the next battle.

## Fighter passives - approved, active from Phase 4

The product context does not specify passive effects and asks for a minimal,
explicit, balanced proposal. Each passive triggers once per match for a 3 HP
swing and is visible to both players. Enabled in
combat for both sides (user decision, Phase 4; `BATTLE_RULES.passivesEnabled`).

| Fighter | Passive | Effect |
|---|---|---|
| Astral Sage (`arcane`) | Arcane Insight | First correct answer deals +3 damage |
| Nightblade (`shadow`) | Swift Strike | First correct answer in the first half of the timer deals +3 damage |
| Thorn Ranger (`sylva`) | Keen Eye | First correct answer deals +3 damage |
| Iron Bastion (`titan`) | Bulwark | First hit taken deals 3 less damage |
| Ember Sentinel (`ember`) | Solar Resolve | First correct answer deals +3 damage |
| Frost Warden (`frost`) | Glacial Guard | First hit taken deals 3 less damage |

The combat visual replacement retains the original four IDs, ownership and
passive behavior; Ember/Frost reuse existing passive triggers and amounts.
Action timing, weapons, specials and Skia effects are presentation only.

Phase 6 uses fixed collection rarity only; it does not alter fighter combat power.

## Demo data

The former demo profile is the persisted starting baseline (level 3, 240/400
XP, 1250 coins, 40 shards). Username/rank and missions remain demo content.
Earned progression, currencies, inventory and match history are now persisted.
Missions do not track progress or grant anything in Phase 6.

## Own-pace combat (CTX-04, CTX-05, ARC-05; engine v2)

Replaces the shared-question loop. Approved in docs/online/Plan.md (Phase 1).

### Match flow and endings
- Both players start at 100 HP and get the same 15 questions in the same order,
  with the same option order (`questionCount: 15`). Each moves at their own
  pace: answering (or timing out) resolves that player's question alone and at
  once, then their next question opens `nextQuestionDelayMs` (400 ms) later.
  Nothing waits for the rival.
- A correct answer attacks immediately. A knockout ends the match on the spot;
  any later answer from the rival is rejected (`match-finished`), so it never
  lands.
- A player who finishes question 15 waits while the arena stays live. The rival
  keeps answering and can still hit them.
- If nobody is knocked out once both players are final on question 15, the
  tiebreak ladder decides (`reason: 'decision'`, with `decidedBy`): higher HP,
  then more correct answers, then less summed correct-answer time
  (`stats.correctTimeMs`, opening to answer). Level on all three is a draw
  (`winner: null`, `reason: 'draw'`).
- Forfeit is unchanged. Legacy HP-lead/sudden-death results remain readable in
  saved match history.
- One answer per player per question. Second Chance stays disabled.

### Timers and speed bonus
- Each player's question has its own 12 s timer from when it opened for them.
  Extra Time extends only the activating player's deadline by 5 s. An answer
  must arrive strictly before the deadline; at or after it is a timeout.
- Speed bonus = `max - floor(elapsed * (max + 1) / 12 s)` from the player's own
  question opening, clamped to 0..max. Max is 3: <3 s = 3, <6 s = 2, <9 s = 1,
  else 0. Extra Time does not change the 12 s bonus window.

### Damage and escalation
- Raw damage = tier base (Double Damage x2 on base only) + speed bonus +
  eligible attacker passive. The attacker's own question number picks the tier:
  questions 1-5 base 10, 6-10 base 12, 11-15 base 15 (`damageTiers`). Question
  11 onward is "overdrive".
- Mind Shield blocks the whole attack and is consumed; otherwise Titan Bulwark
  reduces the first unblocked hit by 3. Damage cannot reduce HP below zero.
  Double Damage and offensive passives are spent even on a shielded attack.
- Wrong answers and timeouts cause no attack and no HP penalty.
- There is no initiative any more: attacks are ordered by when they happen.
  Two answers at the same millisecond resolve in the order they reach the
  engine.

### Balance
`npm run simulate` plays 10,000 AI-vs-AI matches through the real engine (both
seats use the mock-opponent planner). With the tiers above and the question
difficulty ramp, on 2026-12-17: KO 97.2%, decision 2.8%, draw 0.0%, average
10.1 questions and about 60 s per match between level 1-5 bots. A match reaches
overdrive (question 11) in 36% of matches between level 1-5 bots and 54%
between two level-1 bots. Targets: KO >= 75%, draws < 1%.
tests/battle/balance.test.ts runs a small slice in Jest.

### Boosters
- Exactly 3 distinct available boosters per player, each once per match, at most
  one activation per player per question, only while that player's own question
  is open and unanswered.
- 50:50 removes two incorrect options for its activating player only.
- Extra Time adds 5 s to the activating player's current deadline.
- Double Damage stays armed until the next correct-answer attack and doubles
  its tier base, not speed or passive bonuses.
- Mind Shield stays armed until it blocks the next incoming attack.
- Streak Saver stays armed until a wrong answer or timeout would reset combo.
- Second Chance remains in collection/storage for compatibility but cannot be
  equipped or activated in a new battle. Saved loadouts containing it show an
  error until the player replaces it.
- A rival's booster stays hidden while it is still answering that question and
  is revealed with that question's result.

### Combo and passives
- A correct answer adds 1 to combo; a wrong answer or timeout resets it unless
  Streak Saver is armed. Current and best combo are tracked, with no damage
  multiplier.
- Arcane and Sylva: first correct answer +3. Shadow: first correct answer in
  the first half of the base timer (<6 s) +3. Titan: first unblocked incoming
  hit -3. Each passive triggers once per match.

### Deterministic opponent
- Each of its questions is planned when that question opens for it, from the
  match seed, question key and public state (its HP, combo, unused boosters),
  never from the player's answer.
- Knows the answer with p = the question tier's expected share (Novice 0.9 ...
  Legend 0.05) + 0.03 per level above 3, the level counted up to 10, clamped to
  0.05-0.95; otherwise guesses among visible options. Response is 2-7 s when
  knowing (0.25 s faster per level above 3, up to level 10, minimum 0.5 s) or
  5-15 s when guessing, with timeouts possible. 50:50 from bank level 21 up.
  See docs/GAME_SCORING_AND_LEVELLING.md, section 4.
- Booster priority: shield, double damage, extra time, 50:50, streak saver.
  Shield at HP <= 60 or question 13 onward; Double Damage when knowing, from
  question 5.

### Battle screen (Practice, own pace)
- No reveal pause, no hold and no Continue: the store dispatches straight to the
  engine and records when each event reached this device (`arrivals`).
- Answering locks the card and lights the correct option, with a
  `ANSWER_FLASH_MS` (350 ms) flash inside the 400 ms engine gap. The next
  question then slides in (`QUESTION_SLIDE_MS`, 180 ms). The battle clock ticks
  every 250 ms plus once exactly when the user's next question opens.
- HUD: "Q 7/15", a rival progress pip ("Q5/15", "DONE"), and an OVERDRIVE chip
  from question 11, with a matching arena banner ("OVERDRIVE - Q11 hits for
  15"). After the user's question 15 the status reads "Waiting for rival ·
  Q12/15" while the arena stays live.
- The arena plays a keyed event queue (src/components/battle/combatQueue.ts).
  A new strike loads up for 300 ms, then plays its move to contact. Moves play
  one at a time on one continuous clock: the next starts no sooner than the
  previous contact + hit-stop + 240 ms, and a side's next move waits for its own
  body. A move more than 1.2 s behind its event plays as a quick punch; more
  than 2.5 s behind, it lands at once. A finisher is never downgraded. HP bars
  drop on contact. None of this gates input or the battle clock.
- The combat clock follows wall time from each window's first arrival. It never reads a shared
  value back right after writing one (Reanimated applies JS writes later, on the UI thread), so
  every exchange and the KO dissolve play their full length (fixed 2026-12-02).
- The arena keeps one size for the whole match. Every prompt reserves three lines (the bank's
  longest is 83 characters), a rejected action's message replaces the status line instead of adding
  one, and at the end the arena holds its last size while the result panel (with View result)
  takes the question's place.
- Results show victory, defeat, draw and forfeit, with "Decision on health /
  correct answers / speed" or "Knockout". Career counts draws separately.

### Battle moves (docs/online/Plan2.md, built 2026-12-02)
Presentation only: the engine, damage and rules are unchanged, and no animation
gates answering.
- **Which move a correct answer plays** (src/components/battle/moves.ts, from
  the published hit and result, so it is the same for the rival and online):
  the knockout blow is the **finisher**; Double Damage, or every 3rd correct
  answer in a row, is the **signature**; a fast answer (speed bonus 2+, under
  6 s) is a **kick**; otherwise a **punch**.
- Big motion is the whole body (dash, leap, lean, squash), because a flat
  painting tears if a joint bends far. The kick is the exception: the front leg
  is drawn as its own layer and swings up from the hip, so the body stays
  upright.
- Each Brawler's signature has a short cut (about 1.4 s) mid-match and its full
  cut (1.3-2.35 s to contact) as the finisher. The finisher dims the arena and
  calls its name; KO lands on its last beat.
- The loser's knockout takes the winner's element: Frost freezes then shatters,
  Ember burns away, Astral Sage breaks into rising star motes, Nightblade splits
  along a red X into shadow, Thorn Ranger scatters into leaves, Iron Bastion
  lifts away in gold light.
- The Victory/Defeat panel waits for the finishing blow to land (at most 4 s
  after the match ends; at once with reduced motion).
- Callouts: a signature stamps its name (THORN VOLLEY!) instead of STRIKE; a
  finisher shows its name as it starts and KO at contact.
- **Fizzle (reverses the earlier "nothing on screen says right or wrong"):** a
  wrong answer or timeout makes that side's prop sputter out and its body slump
  for 450 ms, for either side. It plays once the side's own body is free, and
  never delays a strike. There is still no right/wrong wording on the arena;
  screen readers hear the result from the live region.

### Mirrored perspective (online Phase 3)
- `selectBattleView(state, nowMs, me)` builds one seat's view. Its `player` is
  always the viewer (drawn on the left) and its `opponent` the other seat (on
  the right), whichever engine seat the viewer holds. Each fighter view carries
  its engine `seat`. Event sides, hit attackers and the winner are mapped to
  that perspective; question keys, numbers and HP are not. Practice uses
  `me = 'player'`, which is the identity; online play passes the client's seat.
- The combat stage already faces each actor toward the rival
  (`combatGeometry.ts` `direction`, the `scaleX` in `CombatStage.tsx`), so a hit
  flies left-to-right from the attacker's seat and right-to-left from the
  target's.
- On the home screen the signature effects in src/components/world/attack-fx.ts
  take a `Facing` (1 or -1) and draw inside a scale(-1, 1) about the attacker.
  In battle, BattleFx draws each attack in its attacker's own mirrored rig
  space. The effects draw no text: STRIKE/BLOCK/KO, signature names and damage
  numbers are React Native views outside any flip, so text never reads
  backwards.
- Dev check: Combat atelier (`/battle/animation-preview`). Each side has a
  Brawler dropdown with its attacks (Idle, Punch, Kick, Signature, Finisher,
  Block, Fizzle) right below it. Under **More options → Battle replays**,
  "Mirror / seat 1 view" and "Mirror / seat 2 view" show one real engine
  exchange from both seats.

### Actions, questions and visibility
- Answers and boosters carry the `questionKey` (`q1`..`q15`) they target. A
  key for a question that already ended returns `stale-question`; the next
  question's key before it opens returns `no-open-question`. A late answer can
  therefore never land on the following question.
- The engine is pure and timestamp-driven. `nextEventAt(state)` gives the next
  deadline, opponent step or question opening, for scheduling ticks (and,
  later, Durable Object alarms).
- The local bank has 8 questions per category (3 easy, 3 medium, 2 hard), with
  4 options. All questions in the five drafted categories form one seeded
  shuffle; the first 15 are played. No banned or unused category enters.
- The user's view never exposes the correct option before the user's own answer
  (or timeout) is final, the rival's chosen options, its plan, or a booster the
  rival used on a question it is still answering. The rival's progress
  (question number, finished count) and every published result and attack are
  public.

## Server-owned progression (online plan Phase 6, docs/online/Plan.md)

From online Phase 6 the Cloudflare server owns level, XP, coins, shards, the collection, the equipped
Brawler and loadout, match history and chests (server/README.md, "Progression"). The reward rules
below are unchanged and are shared code: the server computes every grant with them.

- **Practice earns nothing.** The offline AI duel shows its result ("PRACTICE / NO REWARDS") and is
  never saved, so it never holds up the next duel. Rewards come only from matches the server records:
  online matches from Phase 7, and until then a development-only sample match (Settings, Account).
- **New accounts** start at level 1 with nothing earned and the starter collection. The earlier
  on-device demo progression (level 3, 1250 coins) is not migrated.
- **Saves go through the server first.** Renaming, equipping and opening a chest show only after the
  server accepts them. Offline, the app shows the device's copy and says changes wait for the account;
  Practice still works.
- **Chests** are rolled from a server-secret seed when earned, and their contents are sent only once
  opened. Each chest opens once.
- **Names** are unique ignoring case and pass a small offensive-word filter.

## Prototype Phase 6 progression and rewards (PH-09, CTX-07, CTX-08)

Approved by the user before implementation (the rules still apply; the storage described at the end
of this section is replaced by the server, above):

- Win: 100 XP and 50 coins. Draw: 75 XP and 35 coins (engine v2). Loss: 50 XP
  and 25 coins. Add 5 XP per correct player answer. Forfeit: 0 XP, 0 coins, no capsule, but keep the match history.
- XP is within the current level; level `L` costs `100 * (L + 1)` XP. Carry
  surplus across one or multiple levels. Preserve the existing starting profile.
- Final player/opponent score means damage dealt (the existing battle stat),
  not HP or XP; match outcome remains the engine's decision.
- One capsule per non-forfeit match, draws included. Duplicate common/rare/epic collectibles
  convert to 5/15/40 shards, with no duplicate inventory entry.
- Start with Arcane and the default three boosters (50:50, Extra Time,
  Mind Shield). Lock unowned fighters/boosters in selection and at validation.
  Owned boosters are permanent unlocks; Phase 4 usage rules are unchanged.

Deterministic prototype catalogue:

| Rarity | Collectibles |
|---|---|
| Common | Astral Sage, 50:50, Extra Time |
| Rare | Nightblade, Thorn Ranger, Ember Sentinel, Second Chance, Mind Shield |
| Epic | Iron Bastion, Frost Warden, Double Damage, Streak Saver |

The capsule uses the existing PRNG/hash with `(capsule-v1, seed, matchId)`.
Demo rarity weights are 70% common, 25% rare, 5% epic, then a uniform item
within the fixed rarity pool. Rarity never changes damage or passives.
Only existing roster/booster IDs and MVP art/UI treatments are used.

Claiming a completed match saves XP, coins, its summary and sealed capsule
together under the stable match ID. Opening the capsule saves inventory/shards
and the opened/duplicate receipt together. Both operations are serialized and
idempotent, including concurrent calls. Results, Vault and Profile share this
same record. All claims are retained; only recent history display is limited
to ten entries. No payments, capsule purchases, missions, cloud sync or server
inventory were implemented.
