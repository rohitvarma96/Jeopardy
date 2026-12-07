# Brain Brawlers - Project status and resume log

Updated: three ways to play from the Arena, and Open challenge matchmaking with bot rivals (2026-12-07).

## Handoff summary

The core game UX is implemented. The latest button-fidelity and chest-reference
tasks are complete and verified. Initial Arena idles/smoke and battle ambience
are now implemented. The first signature contact/KO/victory slice is also
implemented. Astral Sage now has a layered, authored five-clip home pilot.
Containment Break replaces the rejected Relay Breach crystal effect. Closed
pressure, a 250 ms hold, mouth-rooted release and an actual-reward handoff share
one cinematic stage/clock. The distracting pre-open smoke is removed.
All six Brawlers now have an authored home performance in Arena and the
Brawlers hangar: Sage, Nightblade (Aayush), and four home rigs for Thorn Ranger,
Iron Bastion, Ember Sentinel and Frost Warden. Five of them also play a ready cue
during opponent acquisition. Broader commitment/equipment transitions and final
branding polish remain incomplete.

The Sage pilot and follow-up neck fix are complete. Remaining home art expansion
and physical-device acceptance precede a claim of roster-wide completion.
The local app preview
remains available at <http://127.0.0.1:8191/arena>.

## Three ways to play, and Open challenge (online plan Phase 9, first part)

Built on branch `builder/game-modes` (from `main`), 2026-12-07.

- The Arena offers **Open challenge** (matchmaking: the main red button), **Play friend** (Friend
  Challenge) and **Play offline** (Practice vs AI) directly, replacing the "AI duel / Or a friend" chip,
  the single Duel button and the Game modes panel. Live modes are greyed out while offline; a broken
  loadout shows only Repair kit. Names and taglines come from `src/data/modes.ts`.
- Server: a `Matchmaker` Durable Object (server/src/matchmaking/matchmaker.ts), one per queue.
  `POST /v1/queue` joins or keeps a search alive (the app asks every 2 s), `DELETE /v1/queue` leaves.
  Pairing: oldest searcher first, closest level inside both players' windows (5 levels, widening by 1
  per second of waiting), never players who blocked each other, no immediate rematch. Nobody found
  after a random 15-25 s: a bot rival (plausible name, avatar, Brawler and loadout, level within one of
  the player's; the engine's AI answers at that level). A searcher silent for 8 s leaves the queue.
- `MatchRoom.pair()` opens an open-challenge room straight into the draft. Bots make their draft choices
  after 1.5-5 s and are ready at VS at once; the battle runs with `control: 'ai'`. A matched player who
  never connects within 12 s calls the match off ("rival left"; Search again). A player's first
  connection gives them the ban stage's full 10 s (friend challenges benefit too).
- Rewards: open challenges pay in full (XP, coins, a chest), friendly matches XP only, a forfeit nothing.
  Bots earn nothing and are recorded with `is_bot = 1`, server-side only.
- App: `app/online/search.tsx` ("Finding a rival", Aayush's opponent-acquisition layout, now shared as
  `src/components/battle/RivalAcquisition.tsx`), "Open challenge · +XP · +coins" on the result card,
  **Find a new rival** on open results, **Search again** when an open match is called off.
- Gate: server 77/77 (10 new: pairing order, window widening, rematch and blocks, bot persona, two
  players paired and told once, full rewards for an open match, bot after 15-25 s that drafts, readies
  and plays, no-show, stale searcher). App: 8 new tests; 22 failing, all baseline (the same 22 as on
  main), 0 new.
- Not yet: Glicko-2 rating (pairing uses level for now), the staging deploy and the over-the-air update.
  The Terms of Service must say that matches may include AI opponents (the plan's bot rule).

## Online plan Phase 8 - friend challenges

- Invite codes (6 characters, single use, 10 minutes, share sheet and `/c/CODE` link that opens
  `brainbrawl://challenge/CODE`) and direct challenges (search by name, online players only, 60 s live
  invite through the `PlayerHub` Durable Object). Accept, decline, cancel, expiry; blocks; "Allow
  challenges" in Settings, Account. Replaces Phase 7's dev direct-match endpoint.
- App: Friend Challenge in the Arena's mode panel, `app/challenge/index.tsx` (Invite code / Find player),
  the invite banner over every screen, the deep-link route, Rematch on friendly results, "FRIENDLY / XP
  ONLY" on the result. Details: docs/online/LIVE_MATCHES.md.
- Friendly matches pay XP only and change no rating; a forfeit pays nothing.
- Gate: server 66/66 (12 new: codes, expiry, single use, withdrawal, link page, direct invites with
  accept/decline/cancel/timeout, hub delivery and reconnect, opt-out and blocks, search prefix/blocks/
  opt-out/rate limit, no rating change); app 673 tests, 22 failing, all baseline, 0 new. End to end on a
  local Worker over real HTTP and WebSockets: a declined direct challenge, then a code, draft, VS, a full
  15-question battle and the saved friendly result for both, no answer leaked. Screens checked at
  iPhone size in the web preview (challenge, waiting room, draft, VS, live battle).
- Found and fixed while running locally: the Worker entry exported a plain constant, which workerd
  refuses once Durable Objects are exported (it would have broken the deploy).
- Not yet: the staging deploy (wrangler was logged into the wrong Cloudflare account) and the
  over-the-air update to testers. Unblock list in the UI, push notifications and a friends list are out
  of scope (plan).

## Online plan Phase 7 - live online match

- `MatchRoom` Durable Object (server/src/match/room.ts), one per match: waiting → simultaneous draft
  (both ban, then both pick, 10 s each; the server chooses for anyone who does not) → VS (both ready,
  10 s at most) → battle on the shared engine in manual control → finished. Every client message is a
  timestamped engine step; one alarm covers all timers. Timers trail the clock by 150 ms and answers
  count from half the measured round trip earlier (capped at 150 ms).
- Each seat gets its own snapshot after every change (`selectBattleView` per seat, draft choices hidden
  until the stage closes). Hibernatable WebSockets at `/ws/matches/:id?ticket=` with one-minute signed
  tickets (`POST /v1/matches/:id/ticket`), so access tokens never appear in URLs.
- Disconnects: timers keep running, the app reconnects (backoff, ping/pong, silence detection), and a
  player gone 30 s forfeits (before the battle, the match is called off). `GET /v1/live` drives the
  Arena's "Match in progress / tap to rejoin" after a restart.
- Finish: `recordMatch` once (single flight, idempotent SQL, retried by alarm). Friendly matches pay
  XP only (`grantMatch` payout `xp-only`); forfeits pay nothing, as before.
- App: `src/features/online-match/{protocol,socket,store,source,rejoin}.ts`, `app/online/match.tsx`
  (one screen that follows the server: waiting, draft, VS, battle, called off). `BattleStage` runs from a
  `BattleSource` (local Practice or online); controls use `BattleActionsContext`.
- The shared pure draft is `src/features/category-draft/simultaneous.ts`. Questions still come from the
  bundled bank (Phase 11 moves them to D1).
- Testing pairing: staging/dev-only `POST /v1/dev/direct-match`. Phase 8 adds the real entry points.
- Gate: server 55/55 (7 new: full match with two socket clients, no answer leak, reconnect, 30 s
  forfeit, draft and VS timers, leave, ticket checks); app 667 tests, 22 failing, all baseline (4 old
  failures now pass), 0 new.

## Online plan Phase 6 - server-owned progression

Built on branch `builder/online-p6-progression` (stacked on `builder/battle-moves`), 2026-12-02.
Rules: [GAMEPLAY_DECISIONS.md](GAMEPLAY_DECISIONS.md), "Server-owned progression". API and
guarantees: [server/README.md](../server/README.md), "Progression".

- The Cloudflare Worker owns level, XP, coins, shards, collection, loadout, match history and chests
  (`PUT /v1/me`, `GET /v1/matches`, `POST /v1/capsules/:id/open`, migration 0003).
- Grants are idempotent under double and concurrent calls; a chest opens once; unowned equipment is
  refused. Chest contents come from a server-secret seed and stay hidden until opened.
- The app's player store reads and writes through the server, keeps a device copy for offline, and
  follows the account (switch or deletion never shows another account's progression).
- Practice earns nothing and is not saved. An "Add a test match win" button (Settings, Account; on in
  development builds and on any non-production server) asks staging for a sample match so chests and
  Career can be tried before Phase 7.
- Store test builds (TestFlight; Play later) take over-the-air updates on the `production` channel:
  `npm run update:testers`. See docs/online/STORE_TESTING.md.
- Gate status: server tests pass (46, workerd + D1); app suite has no new failures. The in-app check
  (equip, rename, open a chest, persists across reinstall plus sign-in) waits for the user; sign-in
  testing is deferred by the user.

## Builder pass - battle moves (Plan2)

Built on branch `builder/battle-moves` from [Plan2](online/Plan2.md), 2026-12-02.
Presentation only: engine, damage and rules unchanged; nothing gates answering.
Rules and timings: [GAMEPLAY_DECISIONS.md](GAMEPLAY_DECISIONS.md), "Battle moves".

- Every correct answer plays a punch, kick, signature (short cut) or, for the
  knockout blow, the finisher (full cut, arena dimmed, name called out).
- Strikes reach the rival's chest in every pairing and arena size, and the
  paintings no longer tear (both are permanent tests in
  [strike-reach](../tests/battle/strike-reach.test.ts)). The kick swings the
  front leg as its own layer.
- The loser's knockout takes the winner's element; the result panel waits for
  the finishing blow (at most 4 s).
- A wrong answer or timeout fizzles: the prop sputters and the body slumps. This
  replaces "nothing on screen says right or wrong" from builder pass 2 below;
  there is still no right/wrong wording.
- The Combat atelier was rebuilt: a Brawler dropdown per side with its attacks
  below it.
- Checked on contact sheets rendered from the real paintings and on an
  iPhone-sized web render. Phone review 2 (Expo Go) is pending.

## Builder pass - commitment effects and brand moments

Implemented on branch `builder/effects-brand-pass`, from section 11 C-G of the
[motion plan](MOTION_AND_INTERACTION_PLAN.md). Shared vocabulary:
[CommitMotion](../src/components/world/CommitMotion.tsx). Every clock is
cosmetic: state, saves and navigation commit first, and nothing waits for a stamp.

| Moment | What plays | Truthfulness guard |
| --- | --- | --- |
| Opponent acquisition | Scan arc on the LOCAL AI slot | Only while the real request is pending |
| Draft | Ban slash + chips, pick lock frame, YOUR/RIVAL/SYSTEM stamps, five-crest belt | Rival stamps follow yours and are attributed by name; the next action is never held |
| Duel into VS | Opposing diagonal banners, ink plane, VS stamp, attributed belt, `THE FIGHT IS ON. / BRAWL READY.` | Starts only after the artwork loads; fits inside the existing 850 ms entry |
| Brawler equip | Print wipe, name stamp, EQUIPPED seal; quick reveal on inspect | Seal only after `saveFighter` returns true |
| Power fit | Glyph rises into the socket, seat flash, console trace, LOCKED IN seal | Only for the tuple that actually saved |
| Result | LEVEL UP medallion | First fresh view of a real level change only; never history |
| Career | XP fill from the pre-match value, `+N XP SAVED`, level medallion, milestone stamp | Once per result earned this session; no forfeits; roster size never attributed to a match |
| Boot | Logo instead of a bare spinner while fonts load | - |

Reduced motion, blur and background present every settled state. A key that
already played never replays. Tests: [commitment-effects](../tests/commitment-effects.test.tsx)
(10 passing). The full-suite failure set is unchanged from main. Production web
and Android Hermes exports pass. Physical-device review is still open.

### Builder pass 2 - battle pacing, battle idle, mobile smoothness

- **Show, don't tell (no zoom):** the layout no longer changes at resolution.
  The exchange plays in the arena above the question, and the question card
  stays put. On the card only the correct option lights up; your own pick stays
  a neutral "your pick", with no red, no X and no shake. Nothing on screen says
  right or wrong for either side. A hidden live region still tells screen
  readers who scored.
- **Body language across the [1000 ms](../src/game/battle/timing.ts) hold:**
  a side about to strike loads up (leans in, dips, eyes locked, prop charges
  with a glow), and a side about to be hit braces back. On a double miss
  nobody moves. Then the strike lands and the bar drops at contact. The reveal
  grows by the hold only for exchanges with an attack.
- **No pose snaps:** every action blends in from the current stance (or the
  previous action) over 120 ms and settles back over 160 ms.
- **Stage redraw without a zoom:** a reveal shares its question's key, so the
  [presentation key](../src/components/battle/combatPresentation.ts) now names the
  phase (`ask-` / `reveal-`). The memoised stage redraws on that key alone; the old
  zoom had been forcing the redraw by resizing the arena.
- **Answering stance:** a [battle idle](../src/components/fighters/combat/battle-idle.ts)
  per Brawler (breath, sway, glances, prop drift). Feet stay planted and props
  stay upright. The home prop effect now also plays in battle, pinned to the
  moving hand, and hides once that Brawler starts acting.
- **Phone smoothness:** the haze's fractal noise is rasterized once instead of
  every frame (checked against the original: mean difference 0.009/255). Sage
  draws as one atlas call instead of six rotated-clip layers. The star's hit
  target moves by transform, not layout. The constellation's blurred stars
  exist only during the signature.

## Home performances for all six Brawlers

Branch `builder/brawler-performances`: Aayush's 25-11 work merged as-is, then
four new home rigs.

**See them in the Expo app:** open **Brawlers** and select any Brawler (no unlock
needed to preview). They never stand still: a 2.8 s breathing idle, then the
Brawler's attack plays by itself, forever. Tap the body to acknowledge; tap the
red **ATTACK** button at the bottom right of the stage (or the glowing prop) for the attack; hold the prop until it
settles, then release to continue, or release early or outside to cancel. Equip
one to see it in **Arena**, and press Duel to see its ready cue.

The opponent is imaginary and always stands on the Brawler's right, inside the visible
canvas; every attack flies to it or takes effect under it.

| Brawler | Attack | What happens |
| --- | --- | --- |
| Astral Sage | Constellation (Aayush) + strike | Aayush's pinch and constellation unchanged; then its five stars shoot across and strike the opponent |
| Nightblade | Crescent Storm (2.7 s), meteor shower | Her thumb ignites a blade on the bracer; she flicks the light up to a red rift above the opponent; crescent blades rain through them into the floor, then a giant crescent leaves a red X |
| Thorn Ranger | Thorn Volley (2.6 s), shooting | The leaf loads into the scanner; three seeker thorns hit the opponent's head, chest and belly, then a charged shot lands centre-mass; the leaf blooms back |
| Iron Bastion | Bulwark Slam (2.8 s), ground smash | Gold charges the shield; he hops and slams; a shockwave races along the floor to the opponent and gold pillars burst up beneath them |
| Ember Sentinel | Solar Lance (2.7 s), fire beam | She tosses the pulse high; it hangs and burns a lance of fire into the opponent, who explodes in flame; the pulse drops back to her palm |
| Frost Warden | Cryo Lock (2.8 s), lock-on strike | The hologram spins up and fires a reticle onto the floor under the opponent; on lock, ice erupts beneath them and shatters |

Body weight (lean, hop, squash) moves the whole painting about the feet, so no
joint opens. Effects are drawn by [attack-fx.ts](../src/components/world/attack-fx.ts)
as one Skia picture per frame from the attack clock, shared with the Motion
Workbench. The showcase timing is [showcase.ts](../src/components/world/showcase.ts).

**How they are made** ([builder](../scripts/build-home-rigs.py),
[rig](../src/components/world/home-rig.ts), [paint](../src/components/world/HomeRigPaint.tsx),
[player](../src/components/world/HomeRigPerformance.tsx)):

- Every moving part (head, action forearm, prop, Ember's coat tails) is cut from
  the approved painting, so the rest pose *is* the painting (0 error).
- Hidden fill is grown from surrounding paint behind every joint, so small
  rotations never show a gap or a flat patch.
- Blink and narrowed eyelids are painted from each face's own skin and lash colours.
- Glowing props keep only their light. The painting's dark smudge around them is
  removed, and a runtime glow replaces it.
- There are no code-drawn hands. Joint turns stay small (up to about 0.08 rad), as
  far as the painted pixels can carry without new drawings; the big motion comes
  from whole-body weight, props made of light, and the attack effects.
- One 1024² atlas per Brawler (4 MiB decoded). One atlas draw per frame.
- Rebuild with `python scripts\build-home-rigs.py`.

**Verified:**

- **Tests:** [home-rigs tests](../tests/home-rigs.test.tsx), 27 passing.
  - Atlas fingerprints.
  - Live rest equals the shipped poster.
  - Neck, elbow and shield-grip pixels stay solid across every clip frame and face.
  - Clips settle on exact rest.
  - Every painted prop pixel stays on stage.
  - Hangar input flow, reduced-motion poster, atlas retry and a non-blocking matchmaking ready cue.
- **Full suite:** no new failures against the pre-merge baseline.
- **Android:** the production (Hermes) export bundles all four atlases.
- **Workbench:** shows all four with clip buttons and scrubbing.
- **Not done:** physical-phone review.

**Merge fixes:**

- Sage's single-atlas draw moved into the shared `SagePaint`.
- `brawlerPropPoint`/`BrawlerSignature` moved into the shared `LobbyPaint`.
- The level-up medallion moved into `ResultTableauView`.
- The battle `timing` constants moved to `src/game/battle/timing.ts`, because the
  Workbench may not import `src/features`.

## Standalone Motion Workbench

Run `npm run motion:workbench` for <http://127.0.0.1:8237>. It previews the
shared home, combat, result and chest animation renderers without the game
router or player stores. Art & Parts has all six source paintings, Sage's
original rig sheet, Nightblade's actual painted plates and
[the five other-than-Sage movement plans](HOME_BRAWLER_PERFORMANCE_PLAN.md#roster-production-boards).
The four home rigs play in Home with the same renderer as the game; their Art & Parts tab still shows Aayush's blockout studies. See the
[README launch and iteration instructions](../README.md#standalone-motion-workbench).

### Nightblade - Arena, Brawlers and opponent search

Open [Brawlers](http://127.0.0.1:8191/brawlers) and select Nightblade (no
unlock needed to preview). On the stage, tap her body to acknowledge or play
**Crescent Storm** (2.7 s; formerly Catch the Edge, 1.98 s, whose wrist roll and
thumb contact it keeps) using her bracer or the red ATTACK button. A settled
hold continues from the wrist-roll pose; an early or outside release recovers.
Equip Nightblade to see the same acting in [Arena](http://127.0.0.1:8191/arena)
and the ready cue when searching. Combat, VS, results, reward cinematics,
progression and ownership rules are unchanged.

- **8 targeted suites / 90 tests passed.** CanvasKit checks real pixels for
  six heads at three angles, rear-neck coverage, four actor scales, both
  wrists and fixed boots. Live route tests cover holds, lock/equip, atlas
  retry, motion settings and search with the animation atlas unavailable.
- The live browser loaded the exact approved atlas. Production browser checks
  covered equipped Arena at 320 x 568, 390 x 844 and 1366 x 768, motion parking,
  a single live canvas, unchanged data from cosmetic inputs, and ready/search
  through to the existing draft. Web and Android/iOS bundles export; physical-device
  testing remains open.
- [Nightblade in Workbench](http://127.0.0.1:8237/?fighter=shadow) still allows
  scrub-to-contact at 770 ms and **Art & Parts -> Painted plates** exposes all 24
  green PNGs and keyed crops. Rebuild with `python scripts\build-nightblade-performance.py`.

## Authored home performance - Sage pilot implemented

See the [Home Brawler Performance Plan](HOME_BRAWLER_PERFORMANCE_PLAN.md).
Sage uses a new identity-matched puppet atlas, six head drawings, three hand/
forearm drawings, independent coat/prop and authored arrival/idle/acknowledgement/
signature/ready timing. Body tap acknowledges; star tap or optional hold/release
interacts; the constellation sigil is the accessible alternative. Nameplates
and the Brawlers destination retain selection.

The first neck offset/paint-order correction was visually rejected. It left
each head's duplicate shirt collar pasted over the torso. The replacement trims
all six heads to the skin neckline, registers the anatomical neck root,
repaints the exposed neck bridge and restores the torso collar as a separate
stationary foreground layer. The reduced-motion poster uses the same assembly.

The final seam repair expands the concealed skin overlap at the back edge,
where the previous center-only check missed the gap. The anatomical socket is
`(216, 172)`; the accumulated stale-preview offsets are removed. A disconnected
Metro preview had stayed at `(216, 168)` while local offsets accumulated to
`(216, 247)`. Always reload a disconnected preview and verify its loaded
registration before judging another visual adjustment.

The four Brawlers without authored packs still use their earlier mesh idles. Full-body turning, lip sync,
kit/result-specific home acting and physical-device quality/performance
acceptance are not complete. No new renderer/runtime dependency was introduced.

### Latest home pilot - verification

- Initial pilot: **11 affected suites / 169 tests passed**.
- Final seam repair: **4 affected suites / 55 tests passed**, including fixed
  back-neck pixel coverage, bounded socket placement, six head registrations
  and spam/hold/cancel/lifecycle/error-retry checks.
- Real CanvasKit checks all six drawings at three turn angles: no alpha gaps
  below 250 in the fixed 25 x 19 back-neck band. The static poster's same band
  has alpha 251-255. Render differences outside the head/neck are zero.
- The refreshed Arena reports the correct `(216, 172)` registration, one canvas
  and no new page exceptions. Its served atlas SHA-256 matches the rebuilt
  local texture, rather than assuming hot reload applied it.
- Application/affected-test types and affected-file lint pass. The earlier
  pilot's repository lint and production web/Android/iOS Hermes exports passed;
  physical-device acceptance remains open.
- Real isolated production-browser interactions verified body/prop/sigil input,
  hold/release/cancel, repeated taps, system reduction, mode inspection and five
  leave/return cycles. Cosmetics left saved player data byte-for-byte unchanged.
- 320 x 568, 390 x 844 and 1366 x 768 scenes remain non-scrolling, with controls
  in bounds. Nameplate navigation and immediate Duel -> draft remain functional.
- One 1536-square RGBA atlas is 9 MiB decoded. This is an asset-size calculation,
  not measured physical-phone memory/FPS acceptance.

## Signature motion direction - first slice implemented

The next visual direction is documented in the
[Signature Motion Pitch](MOTION_SIGNATURE_PITCH.html) and
[director's plan](MOTION_AND_INTERACTION_PLAN.md#11-signature-motion-directors-pass-proposal).
The pitch contains three original replayable animatics, scrubbing/reduced-motion
controls and linked verified references. They remain design studies, not gameplay
recordings. The initial production slice now implements the published hit ->
source-aware vaporization KO -> saved victory tableau.

Next: Duel/VS + draft stamps, then Brawler equip/power sockets and broader Career
celebrations. The approved chest ritual stays unchanged.

## Done

| Area | Implemented |
| --- | --- |
| Game identity | Public name Brain Brawlers; characters called Brawlers. Initial split-BB logo, wordmark, app icon and painterly key visual are integrated. |
| Design language | Punchy condensed typography, ink/paper surfaces, acid/pink accents, original iconography and shared game controls. |
| Game-style UX | Fixed, non-scrolling scenes with Arena, Brawlers, Armory, Vault and Career destinations. Persistent preparation replaces repeated setup forms. |
| Brawlers | Six adult human paintings. Owned/locked inspection, explicit persistent equip and three-socket power replacement. |
| Combat art parity | Combat uses the exact selection paintings on articulated, weighted meshes rather than flat vector stand-ins. |
| Fight presentation | Grounded Relay fight setting, limb-driven attacks/reactions and STRIKE / BLOCK / KO lettering. |
| Match flow | Duel -> local AI acquisition -> ban/pick -> VS readiness -> battle -> saved result -> chest/discovery. |
| Progression safety | Persistent equipment, real local progression, exactly-once reward settlement and saved receipts. |
| Button correction | Duel and draft commitments use reference-style red cut-corner plates and inset borders. Pick is compact/centered. Acid primary and dark outline types remain distinct. |
| Four modern chests | Field, Arc, Overdrive and Sovereign; cosmetic families do not change rarity odds or rewards. |
| Reference chest ritual | Experience Board section 06 closed/open paintings, Relay composition, typography and discovery/duplicate states are implemented in practice and earned flows. |
| Practice chests | Four repeatable choices are available without completing a match. An empty Vault defaults to Practice. No inventory, currency or match-record writes. |
| Arena idles | All six use authored home performances (Sage, Nightblade, and the four home rigs). The painted-mesh breathing idle remains only as a fallback for non-interactive stages. |
| Authored Sage home performance | New head/hand drawings, layered prop/coat, five clips, body/prop/sigil interactions, corrected neck/collar registration and shared static rest. No gameplay changes. |
| Arena atmosphere | Two procedural haze layers, slow reactor light and eight quiet motes share one active canvas with the Brawler. Focus/background, motion reduction and mode inspection stop the living layer. |
| Battle atmosphere | Two quieter haze layers, reactor pulse and six motes reuse the existing battle canvas behind the fighters. No overlays on questions/answers and no gameplay-clock changes. |
| Signature contact | Published resolutions drive a signal into the actual painted hand/foot, short limb smear and ink impact. Block/zero-damage/void/forfeit behavior stays truthful; one word owns each contact beat. |
| Vaporization KO | Upright recoil hold, original-alpha dissolve, emissive edge and 32 exact source-colored fragment anchors per Brawler. The loser remains gone across reduction, blur/resume and settled re-entry. No live collapse or KO zoom-out. |
| Saved result tableau | Actual winning Brawler, bounded VICTORY/DEFEAT composition, real saved latest-account XP and level receipt. History/repeated entry and forfeits do not replay earned celebrations; compact OPEN/HOME commands do not wait for animation. |

### Latest signature slice - verification

- Ten affected suites / **157 tests passed**, with application/affected-test
  types and repository lint also passing.
- Original Skia dissolve material compiled in real CanvasKit with eight numeric
  uniform floats; no image/pose substitute or rectangle mask fallback.
- All 192 fragment anchors were checked against opaque source pixels and exact
  original RGB values.
- All six GPU KO materials and either losing side were captured in the native
  renderer's browser studio. Former loser-region pixels stayed unchanged after
  reduction and blur/resume.
- A production web export completed a real eight-question duel and saved level
  transition (3 -> 4), compact victory/forfeit layouts, result reload, protected
  chest opening and receipt reload without another grant.
- The dev-mode static export reported an unknown-module error; acceptance used
  the successful production web build instead. The live development preview
  remains available; this is not a claim that every dev export mode is healthy.
- Final production web and Android/iOS Hermes exports pass. The final production
  browser journey also checks actor-relative lettering, short compact commands
  and native/web saved-XP accessibility.
- Physical-device GPU/frame-time acceptance remains pending.

### Latest ambience task - verification

- Seven targeted suites / **95 tests passed** across ambient math/lifecycle,
  painted source/rig behavior, battle deadlines, Arena/layout and navigation.
- All six Brawlers were captured in a fresh, isolated browser profile; decorative
  frames did not write saved player data.
- Opaque painted foot pixels had zero RGB difference between idle captures while
  upper-body/environment pixels changed.
- Exactly one Arena canvas was active. Reduced motion and mode inspection
  released it; compact 320 x 568 controls stayed in bounds.
- Twenty Arena leave/return cycles retained one active canvas with no WebGL
  context warnings or runtime errors.
- A real eight-question duel completed with battle ambience and no browser
  exceptions.
- Application and seven affected motion/world test files type-check; lint and
  final Android/iOS Hermes exports pass.
- A headless browser sample recorded 16.72 ms average / 17.10 ms p95 animation
  callback intervals over 180 frames. This is not a native-device FPS guarantee.

### Latest chest task - final state

The approved visual contract is
[Experience Board / 06 Chest / Discovery Ritual](GAME_EXPERIENCE_BOARD.html#reward-phone).

- Tap the original closed painting.
- Real rewards stay closed until the save succeeds.
- Show the original open painting for **650 ms**, after artwork readiness.
- Add **800 ms Relay Breach**: mouth-anchored vapor, signal gathering, an 80 ms
  pressure hold and graphic release. The original open painting stays in place.
- Reveal discovery with a **250 ms ease-out fade and 12 px upward settle**.
- Use the full-body Brawler painting, large condensed name and compact EQUIP.
- Duplicates retain a faded grayscale painting at 24% opacity and show the
  actual saved shard conversion.
- Repeated taps do not skip the open-state hold or grant again.
- Reduced motion reveals the saved result without the motion sequence.
- Reopening a settled earned record does not replay a new-item event or grant.
- Practice uses the board's Nightblade / +15 rare-duplicate examples for every
  family. The info control exposes family selection, Reset study and Preview
  duplicate. Open again restores the closed scene.
- Practice Equip is explicitly a non-mutating preview.

The reconstructed lid/charge/beam/spark version is superseded and inactive.
Do not substitute it for the user-selected painted states.

The last blockers are resolved: the doubled web-image glow now belongs to its
frame, and image positioning uses supported React Native style properties.

### Containment Break - implemented

The [cinematic direction](CHEST_CINEMATIC_DIRECTION.md) now has a shared runtime
and original smoke/light pack. One 3200 ms clock separates successful saving
from visual closed pressure, a 250 ms still hold, open release, actual incoming
reward and settled receipt. No crystal, mirrored cubic ribbons or pre-open
vapor remains. Smoke starts inside each chest mouth, grows upward with internal
shade/light motion, and is overlapped by the lid/front rim.

The initial cinematic frame matches the static chest's placement and brightness,
avoiding a pop before opening. The incoming Brawler/power/duplicate art gates
readiness; identities appear from 2200 ms and actions/receipt from 2650 ms.
The finite canvas releases at 3200 ms. Reduced motion, controls, navigation and
background settle safely without replay or extra grants.

Verification: **7 suites / 81 tests passed**; final alignment changes also passed
four focused suites / 38 tests. Application/affected-test types, affected-file
lint and production web/Android/iOS Hermes exports pass. An isolated browser
checks all four mouths, 320 x 568 layout, unchanged practice data, real
new-Brawler/power/duplicate settlement, unchanged receipt reload, controls/
family-reset cancellation, reduced motion and back navigation. No shared-user
browser storage was seeded.

The raster atlas is 1536 x 384 RGBA (2.25 MiB decoded), plus the selected shell
light mask. Physical-device performance/visual acceptance and optional
audio/haptics remain pending. This is layered stylized smoke, not fluid simulation.

## Pending

These are remaining design/backlog items, not currently running tasks.

| Recommended order | Area | Remaining work |
| --- | --- | --- |
| 1 | Premium home Brawler performance | Review all six on physical phones. Quality upgrade path: properly painted plates via the [gated chain](BRAWLER_PERFORMANCE_CHAIN.md) (real hand/head drawings), starting with Nightblade, whose hands and eyes are currently code-drawn. |
| 2 | Commitment bridge | **Initial pass implemented** (builder pass above). Remaining: phone-size review of timing and feel. |
| 3 | Equipment interactions | **Initial pass implemented** (equip seal, socket seating). Remaining: phone-size review. |
| 4 | Broader progression polish | **Career XP/level/milestone presentation implemented.** No unapproved rewards or rank-ups were added. |
| Separate art pass | Latest branding revision | The later requested logo/rebranding direction is not implemented. The initial Brain Brawlers identity is still live. |
| Separate art pass | Production character animation | All six have layered home acting. Only Sage's comes from a newly painted parts sheet; the others reuse the approved paintings, so hand poses, head turns and expressions are limited to what those paintings contain. Broader cloth, full-body/difficult poses and facial/lip-sync work remain. |
| Final acceptance | Physical-device QA | Real Android/iOS visual, frame-time and memory testing, including repeated navigation and reduced motion. Bundle exports are not device acceptance. |

The reference chest artwork/composition and Containment Break have no
remaining implementation blocker. Keep their saved-outcome, duplicate, practice
and reduced-motion safeguards; do not restore the discarded reconstructed lid.

Audio/haptics, online modes, purchases, cloud sync and backend features remain
separate/deferred scope; they were not implemented to simulate a finished game.

## Verification checkpoint

- **6 targeted suites / 70 tests passed** on the final chest implementation.
- Application and six affected chest/world test files type-check.
- Repository lint passes.
- All four closed/open/discovery scenes were compared with board captures.
- Reference and live Brawler artwork bounds match exactly.
- Browser checks cover compact 320 x 568 layouts, reduced motion, reset,
  duplicate and Equip previews.
- Practice saved player data remains byte-for-byte unchanged.
- A real eight-question duel verified earned settlement before discovery and
  no second grant after settled-record reload.
- Final Android and iOS Hermes bundle exports pass after the last rendering fix.
- Physical-device acceptance remains pending.

```powershell
npm test -- --runTestsByPath tests\chest-opening.test.tsx tests\chest-ritual.test.tsx tests\chest-discovery.test.tsx tests\combat-chests.test.tsx tests\world-experience.test.tsx tests\navigation.test.tsx
npm run lint
```

The repository-wide type check still includes historical tests for retired
rounds/clash APIs. Do not describe the entire historical suite as green.

## Resume pointers

- [Motion plan and remaining acceptance](MOTION_AND_INTERACTION_PLAN.md)
- [Implemented world experience](WORLD_EXPERIENCE_IMPLEMENTATION.md)
- [Combat/chest implementation and verification](COMBAT_AND_CHESTS.md)
- [Shared chest scene](../src/components/player/ChestRitual.tsx)
- [Chest state images](../src/components/player/RewardChest.tsx)
- [Opening lifecycle](../src/hooks/useChestOpening.ts)
- [Earned reward controller](../app/battle/rewards.tsx)
- [Practice controller](../app/chest-forge.tsx)
- [Reference derivative builder](../scripts/build-chest-ritual.cjs)
- [Shared button types](../src/components/world/SceneControls.tsx)
- [Living Arena Brawler](../src/components/world/LivingBrawler.tsx)
- [Shared Arena/battle atmosphere](../src/components/atmosphere/SceneAtmosphere.tsx)
- [Grounded painted idle](../src/components/fighters/combat/lobby-idle.ts)
- [Independent ambient clock](../src/hooks/useAmbientClock.ts)
- [Signature contact treatment](../src/components/battle/SignatureHit.tsx)
- [New home performance direction](HOME_BRAWLER_PERFORMANCE_PLAN.md)
- [Authored Sage player](../src/components/world/SagePerformance.tsx)
- [Sage pose timing and registered head socket](../src/components/world/sage-performance.ts)
- [Sage atlas and static-poster builder](../scripts/build-sage-performance.py)
- [KO timing, noise and material source](../src/components/battle/signature-motion.ts)
- [Painted vaporization renderer](../src/components/fighters/PaintedVaporization.tsx)
- [Saved result tableau](../src/components/battle/ResultTableau.tsx)
- [Source fragment builder](../scripts/build-brawler-fragments.py)

Suggested resume instruction:

> Read docs/PROJECT_STATUS.md and the Signature Motion Pitch. Buttons, the
> reference chest ritual and initial Arena/battle ambience are complete. The new
> initial hit -> vaporization KO -> saved victory slice is implemented. Before
> Duel/VS, review HOME_BRAWLER_PERFORMANCE_PLAN.md: the authored Sage pilot and
> corrected neck are implemented, and Nightblade uses her approved rig in
> Arena, the hangar and opponent search. Validate both on physical phones.
> Preserve approved chest states, registered neck assemblies and gameplay/reward rules.

Changes remain in the local working tree. This session did not create a commit
or push changes; existing staged/unstaged work was left intact.
