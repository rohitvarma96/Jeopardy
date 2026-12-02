# Battle moves: punch, kick, signature and finisher for all six Brawlers

## Context

Battle animations look weak on a phone, and the heroes' signature attacks (built for the home screen) never appear in a fight. Measured on a typical phone (arena 366 x 250 px, fighters 210 px tall, 143 px apart):

| Problem | Cause in the code |
| --- | --- |
| Punches don't reach | Fist moves 28-66 px, body 15 px, and stops 45-71 px short of the rival. `painted-mesh.ts` pins the back foot, which cancels the lunge (`pose.x`). The impact star then pops on the rival with nothing touching them. |
| Bodies look rubbery | One flat standing painting is bent on a 24 x 48 grid. In a punch or kick 5-22 triangles fold inside-out and some stretch 6-20x. Skin weights switch hard between the two nearest bones. |
| All heroes attack the same | One shared punch and one shared "Power Kick" (`human-rig.ts`). Only the tint differs. |
| Signatures unused | `attack-fx.ts` is tied to the home rigs' poses and coordinates. Nothing in `src/components/battle` calls it. |
| Predictable, twitchy timing | `combatQueue.ts` picks kick only at combo >= 3; a target's recoil is cut after 180 ms; the idle prop glow never returns after the first exchange. |

Outcome wanted: every correct answer produces a big, readable, hero-specific attack that visibly connects, with no torn paintings, and a knockout that feels like a finisher.

## Where the problems live

| What | Where |
| --- | --- |
| Move choice (kick only at combo >= 3, Double Damage or KO) | `src/components/battle/combatQueue.ts:50` |
| Queue gap of 180 ms, 1.5 s skip | `combatQueue.ts:7-13`, `:53-56` |
| Back foot pinned, lunge cancelled | `src/components/fighters/combat/painted-mesh.ts:165-169` |
| Hard two-bone skin weights | `painted-mesh.ts:122-128` |
| Punch arm forced to aim | `painted-mesh.ts:150-158` |
| Punch and kick limb targets | `src/components/fighters/combat/human-rig.ts:159-178` |
| Per-frame pose for a side | `presentedPose`, `src/components/battle/signature-motion.ts:58-97` |
| Actor draw and prop glow that never returns | `src/components/battle/CombatStage.tsx:120-145`, `:105` |
| Small ink-star hit effect | `src/components/battle/SignatureHit.tsx` |
| STRIKE / BLOCK / KO word | `src/components/battle/ImpactWord.tsx:23` |
| Shake, damage number | `src/components/battle/BattleScene.tsx:45-58`, `:100-121` |
| KO dissolve timing and shader | `signature-motion.ts:10-31`, `:99-131` |
| Result panel shown the instant the match ends | `src/components/battle/BattleScreen.tsx:105-115` |
| HP bar drops at contact | `useLandedHp`, `BattleScreen.tsx:29-46` |
| Home signature effects | `src/components/world/attack-fx.ts` (home rigs: `home-rig.ts`, `nightblade-performance.ts`, `sage-performance.ts`) |

How the numbers above were measured, so step 1 can turn them into tests:

- Stage: `actorPosition` from `combatGeometry.ts` with width 366, height 250, `fighterHeight = min(height - 40, (width - 24) * 0.65)`.
- Reach: build the mesh with `createPaintedMesh`, sample `sampleHumanPose(action, contact, duration, contact, humanAdvance(gap / scale))`, and read the limb tip with `paintedAnchor(mesh, pose, 'frontHand' | 'frontFoot')`. Compare its screen x with the rival's chest, `paintedAnchor(mesh, rest, 'torso', .55)` mirrored about the rival's centre.
- Distortion: run `deformPaintedMesh` and compare each triangle's signed area with its bind area. Negative means folded.

## Decisions (approved by the user, 2026-12-02)

- **Move rule, speed + streak.** Knockout blow = finisher. Double Damage, or every 3rd correct in a row = signature. Fast correct answer (speed bonus >= 2, under 6 s) = kick. Otherwise punch.
- **Signature length.** About 1.4 s mid-match; the full 2.7 s version only as the knockout finisher.
- **Extras in scope.** Element-themed knockouts, attack name callouts, wrong-answer fizzle. Vibration is not in scope.

Everything here is presentation only. The engine, damage, rules and the online plan are untouched, and animation still never gates answering.

## Approach

Stop asking a flat painting to bend like a 3D fighter. Big motion comes from moving the whole body (dash, hop, lean, squash, the vocabulary that already works on the home screen). Limbs bend only as far as the painting can carry. Effects carry the rest and physically cover the gap to the rival.

### 1. Moves and the queue

New `src/components/battle/moves.ts` (pure, worklet-safe):

- `chooseMove(event, finishing)` implements the rule above from the published `Hit` and `SideResult` only, so it works for the rival and online.
- A per-hero table of beats in ms from move start:

| Move | Contact | Hit-stop | Body free | Notes |
| --- | --- | --- | --- | --- |
| punch | 290 | 60 | 720 | load 0-170, dash 170-290, hop back |
| kick | 380 | 90 | 880 | crouch, leaping arc, land, hop back |
| signature (short) | 520-1000 by hero | 80 | 900-1150 | effect tail may run to 1600 |
| finisher (full) | 1330-2350 by hero | 140 | n/a | stage dims, name callout |
| fizzle | none | none | 450 | never queued |

`combatQueue.ts` changes:

- A cue carries `move`, `bodyEndMs` and `fxEndMs` beside `delayMs` and `contactMs`. `contactMs` stays the single source for the HP bar, damage number, shake and recoil.
- Moves play one at a time. The next begins no sooner than the previous contact + hit-stop + 240 ms, so a recoil is readable; the same side waits for its own `bodyEndMs`.
- Catch-up replaces the single skip: more than 1.2 s behind plays as a quick punch; more than 2.5 s behind lands at once (today's behaviour). A finisher is never downgraded.
- Wrong answers and timeouts add a fizzle beat that keeps the window's clock alive but never delays a strike.

### 2. Body performance

New `src/components/battle/choreography.ts` replaces `presentedPose` (now in `signature-motion.ts`). For one side at one time it returns the mesh pose plus a whole-body transform: travel toward the rival, lift, lean, squash, hit flash and ghost trail.

- `CombatStage.tsx` `Actor` applies that transform about the feet, like `homeRigBody` in `home-rig.ts`. Travel distance comes from the real gap (`humanAdvance`), so a strike reaches at every arena size.
- Target reactions: white flash for 80 ms, a knockback slide of 12-24 px, and the existing recoil pose. Both sides hold for the hit-stop.
- Two faded copies of the body trail a dash. They reuse the current vertices, so no extra mesh maths.
- The shadow follows the travel and shrinks with lift. The idle prop glow returns when a move ends.

Rubber fix in `painted-mesh.ts` and `human-rig.ts`:

- Smooth the skin weights across neighbouring grid points, and cap each joint's turn to what the painting carries.
- The kick becomes a leaping body arc with a moderate leg raise, not a 100 degree leg swing.
- Add `paintedPoint(mesh, pose, joint, bindPoint)` so effects can ride a prop or hand.

### 3. Effects

Refactor `src/components/world/attack-fx.ts` so each effect draws from a small stage contract instead of a home-rig pose:

```ts
type AttackStage = {
  emitter: (atMs: number) => { at: Point; angle: number }; // prop or hand, now or in the past
  feet: Point; floor: number;
  opponent: { x: number; floor: number; chest: number; head: number; top: number };
};
```

- The home screen keeps thin adapters (`drawHomeRigAttack`, `drawNightbladeAttack`, `drawSageStrike`) and must stay pixel-identical.
- Battle builds the stage from the mesh. Effects draw in the attacker's own mirrored group, so the right-hand Brawler is flipped for free and no text is ever mirrored.
- Each signature gets a beat table per cut (`short`, `full`). The short cut is re-timed beats at real speed, not the full one sped up, so sparks and rubble still fall naturally.

| Hero | Signature | Short cut (contact) | Finisher contact |
| --- | --- | --- | --- |
| Astral Sage | Constellation Strike | stars form round the orb, five streak across (700) | 2190 |
| Nightblade | Crescent Storm | arm flick, rift, four crescents, giant X (1000) | 2350 |
| Thorn Ranger | Thorn Volley | two thorns, then the charged shot (860) | 1805 |
| Iron Bastion | Bulwark Slam | hop, slam, shockwave, pillars (760) | 1330 |
| Ember Sentinel | Solar Lance | lance from the palm, explosion (700) | 1480 |
| Frost Warden | Cryo Lock | reticle, lock, ice erupts (520) | 1880, the shatter |

- New `drawMeleeFx`: an element-shaped trail from the hand or foot to the rival's chest, plus an impact sized to the fighter (star, crescent, thorns, gold plate, flame, ice). Punch and kick differ by hero without new art.
- New `src/components/battle/BattleFx.tsx` draws all active cues as one Skia picture per frame and replaces `SignatureHit.tsx`. It returns a cached empty picture when the stage is calm.
- A blocked move plays in full and breaks on a shield flash at contact.

### 4. Finisher and element knockouts

- The finisher dims the stage, shows the attack name, and the knockout triggers on its last beat.
- `BattleScreen.tsx` holds the Victory/Defeat panel until the finisher lands (capped at 4 s, immediate with reduced motion). Today the panel would announce the result up to 3 s before the blow.
- `signature-motion.ts` and `PaintedVaporization.tsx`: the dissolve shader gains a few style uniforms, and fragments get per-element motion, chosen by the winner's element.

| Winner | Loser's knockout |
| --- | --- |
| Frost Warden | Freezes from the feet up, then shatters into falling shards |
| Ember Sentinel | Burns away bottom to top with rising embers |
| Astral Sage | Breaks into star motes that streak upward |
| Nightblade | Splits along a red X and fades to shadow |
| Thorn Ranger | Scatters into drifting leaves |
| Iron Bastion | Lifted by gold light and dissolved |

### 5. Callouts and fizzle

- `ImpactWord.tsx`: a signature shows its name (THORN VOLLEY!) in place of STRIKE; a finisher shows the name at the start and KO at contact. Long names auto-fit on one line.
- Fizzle: on a wrong answer or timeout the prop sputters and the body slumps slightly for 450 ms, for either side. This reverses the earlier "nothing on screen says right or wrong" decision; record that in `docs/GAMEPLAY_DECISIONS.md`.

## Build order

Work on a new branch `builder/battle-moves` from the current HEAD. Leave the uncommitted `app.json` change alone.

1. **Baseline.** Render contact sheets of today's punch, kick and KO for all six, and turn the reach and distortion measurements into permanent tests that fail today.
2. **Melee and timing.** `moves.ts`, queue rules, `choreography.ts`, body transform, rubber fix, `drawMeleeFx`, `BattleFx`. Punch and kick reach and stay clean.
3. **Signatures.** `attack-fx.ts` stage contract, home adapters, six short cuts, atelier and Workbench buttons.
   **Phone review 1:** you check punch, kick and signatures in Combat atelier and one Practice match.
4. **Finisher and knockouts.** Full cuts, stage dim, result-panel hold, six element knockouts.
5. **Callouts, fizzle, docs.** Then **phone review 2.**

## Files

- New: `src/components/battle/moves.ts`, `choreography.ts`, `BattleFx.tsx`.
- Rewritten in part: `combatQueue.ts`, `combatFeedback.ts`, `combatPresentation.ts`, `CombatStage.tsx`, `BattleScene.tsx`, `ImpactWord.tsx`, `signature-motion.ts`, `BattleScreen.tsx` (all in `src/components/battle`).
- Rig: `src/components/fighters/combat/human-rig.ts`, `painted-mesh.ts`, `actions.ts`; `src/components/fighters/PaintedVaporization.tsx`.
- Effects: `src/components/world/attack-fx.ts`, split by hero if it passes about 1200 lines, keeping the import path.
- Removed: `src/components/battle/SignatureHit.tsx`.
- Preview: `app/battle/animation-preview.tsx`, `animationPreviews.ts`, `motion-workbench/Workbench.tsx` gain Punch, Kick, Signature, Finisher, Block, Fizzle.
- Docs: `GAMEPLAY_DECISIONS.md`, `COMBAT_AND_CHESTS.md`, `PROJECT_STATUS.md`.

Reuse, don't rebuild: `track()` keyframes (`home-rig.ts`), `blendPose`, `anticipation`, `stanceIntent` (`battle-idle.ts`), the drawing helpers and `hit`, `rubble`, `crescent`, `leafShell` in `attack-fx.ts`, `paintedAnchor`, `actorPosition`, `koFrame`, `koFragment`, and `useCombatClock` unchanged. Shared code stays in `src/components` or `src/game`, because the Workbench cannot import `src/features`, `src/store`, `src/services` or `app/`.

## Verification

- **Reach test:** at contact the strike reaches within 6 px of the rival's chest, for all 36 pairings at three arena sizes.
- **Distortion test:** for every hero, move and 16 ms frame, zero folded triangles and a capped stretch. Today: 5-22 folded, worst 6-20x.
- **Home unchanged:** hash home-screen effect frames before and after the `attack-fx.ts` refactor; existing `home-rigs` and `perspective` tests stay green.
- **Queue and rule tests:** move choice for every case; serial ordering; recoil gap; catch-up; fizzle never delays a strike; finisher never downgraded; HP still drops exactly at contact.
- **Existing suites updated, not deleted:** `combat-queue`, `battle-pacing-motion`, `signature-combat`, `painted-combat`, `animation-smoke`, `combat-actions`. Compare the full suite against the failure baseline recorded before step 1 (run Jest from PowerShell).
- **Look:** contact sheets through CanvasKit in a temporary Jest test, inspected by me for every hero and move, then deleted.
- **Build:** `npx expo export --platform android` with `NO_COLOR` set; `npm run lint`; `npm run typecheck` on touched files.
- **Reduced motion:** every move shows its settled state; a knockout stays gone.
- **Phone:** the two reviews above, in Expo Go.

## Notes for whoever builds this

- The user judges the work by watching it in Expo Go on a phone. Small acting reads as "nothing working" there: motion must be big and obvious.
- Run Jest from PowerShell. Never stringify a `BattleScreen` `toJSON()` tree in a test; it runs out of memory.
- Record the full-suite failure list before step 1. Some old failures exist; only new ones count.
- Contact sheets: a temporary Jest test using the CanvasKit environment in `tests/skia-environment.js`, the real paintings and the real effect code. Delete the test afterwards.
- Under PowerShell, `npx expo export` prints colour warnings that make a good exit look like a failure. Set `NO_COLOR` and unset `FORCE_COLOR`.
- Claude cannot generate images. Everything here uses the existing paintings and code-drawn effects.
- Stop at each phone review and wait for the user.

## Other suggestions, not in this plan

- **Sound, then vibration.** The largest remaining gain in hit feel. Needs sound files.
- **Painted action poses.** Two or three drawings per hero (strike, hurt) through Aayush's chain is the real quality ceiling; the choreography here can swap them in later.
- **A taller arena on tall phones.** The arena is capped at 32% of the screen.
- **Overdrive mood.** Tint the stage and speed the idle from question 11.
