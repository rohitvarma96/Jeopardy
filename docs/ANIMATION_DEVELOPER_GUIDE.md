# Animation developer guide

This is the technical handoff for someone developing the main Expo app while
animation work happens separately. It explains what runs in the app, how the
motion is calculated, which files to change, and what still needs device testing.

**Snapshot:** 2026-11-25, from `aayush-ui`, with animation implementation baseline
`7bf43d5`. This describes that working tree, not a claim that every referenced
module already exists on `main`. Integrate the matching source, assets and
dependency changes before expecting the same behavior on another branch.

## 1. The two-minute summary

- The game is **Expo + React Native + TypeScript**, not a website embedded in a
  mobile shell.
- **React Native Skia** draws characters, textured meshes, painted layers,
  atmosphere, chest smoke and shader-based knockout effects.
- **React Native Reanimated** supplies animation clocks, shared values and
  animated native-view styles. **React Native Worklets** supports the UI-runtime
  execution model.
- The main pattern is **time -> pose/frame data -> drawing**. Most visual motion
  comes from deterministic math and keyed values, not video playback.
- There are **two character-animation techniques**: weighted deformation of a
  full painting for combat/older lobby idles, and layered painted puppets for
  Sage's and Nightblade's authored home acting.
- The battle engine decides hits, damage and outcomes. Animation only presents
  published results. Likewise, a chest reward is saved before its reveal plays.
- The **Motion Workbench is browser-only tooling**, but it imports shared app
  renderers. Its HTML controls and browser playhead are not mobile components.
- The current stack supports native Android/iOS. Successful web playback or
  native JavaScript export does **not** prove correct playback or performance on
  a physical phone.

## 2. Stack and responsibilities

The versions below are the declarations at this snapshot. Use
[package.json](../package.json) and [package-lock.json](../package-lock.json) as
the source of truth when integrating branches; do not independently upgrade
native animation dependencies just to match this table.

| Layer | Current technology | Responsibility |
| --- | --- | --- |
| App/runtime | Expo `~58.0.19`, React Native `0.88.0`, React `19.3.0` | Native app lifecycle, components, touch input and platform integration |
| Language | TypeScript `~6.0.3` | Typed poses, animation commands, presentation and game data |
| Navigation | Expo Router `~58.0.26` | Screens, routing and focus lifecycle |
| Drawing | `@shopify/react-native-skia` `2.14.0` | Canvas, image textures, mesh vertices, atlas sprites, paths, blurs and runtime shaders |
| Motion | `react-native-reanimated` `4.7.1` | Shared values, timing/repeat animations, derived frame data and animated view styles |
| UI-runtime support | `react-native-worklets` `0.13.0` | Worklet transformation/execution and explicit runtime scheduling where needed |
| State | Zustand | Player, battle and setup stores; not a per-frame animation transport |
| Persistence | AsyncStorage | Saved player settings, equipment, progression and reward receipts |
| Assets/layout | Expo Asset, Expo Font, safe-area context | Bundled images/fonts, readiness and device-safe layout |
| Browser target | React Native Web, React DOM, Skia CanvasKit | Web app and standalone animation preview |
| Local workbench build | Node.js, esbuild, Babel worklets plugin | Separate local preview server and browser bundle |
| Validation | Jest, Jest Expo, React Native Testing Library, CanvasKit | Logic, interaction, regression and selected rendered-pixel tests |

This implementation does not use a Three.js/3D scene, a physics engine, Lottie
files, Spine runtime or a video as its primary character-animation system.
Skia canvases are native drawing surfaces on mobile, not HTML canvas elements
inside a WebView.

### Native versus browser startup

- [index.js](../index.js) starts Expo Router for the native app.
- [index.web.js](../index.web.js) first loads Skia's CanvasKit WebAssembly runtime,
  then imports the router. Its browser reload/error UI belongs to the web entry.
- The `postinstall` script prepares the web Skia files. A WebAssembly asset in the
  project does not mean mobile animation depends on a browser.
- [app/_layout.tsx](../app/_layout.tsx) loads fonts and hydrates player data.
  Native stack transitions are explicitly `animation: 'none'`; movement inside
  scenes is a separate presentation layer.

## 3. Shared animation architecture

The recurring flow is:

```text
App state or user input
        |
        v
Controller chooses a clip, cue or saved outcome
        |
        v
Reanimated shared time/progress value
        |
        v
Pure pose/frame functions
        |
        v
Skia drawing props and/or Animated.View styles
```

### Clocks and frame evaluation

- `useSharedValue` holds elapsed milliseconds, normalized progress or the active
  clip. `withTiming` advances it, usually linearly when a pose function already
  contains the authored easing. `withRepeat` drives loops.
- `useDerivedValue` converts those shared values into poses, opacity, geometry,
  texture selections and shader uniforms.
- `useAnimatedStyle` drives React Native view transforms/opacity for interface
  effects, labels and some interaction overlays.
- Pure helpers called on the UI runtime have a `'worklet'` directive. Keep
  newly extracted helper functions worklet-compatible too; browser success
  alone is not evidence that an ordinary JS callback can run on that runtime.
- React state and refs manage discrete events such as loading, clip selection,
  focus and captions. Do not introduce React state updates for every frame.
- JS timers handle some clip transitions, quiet-window scheduling and caption
  cleanup. They are not the source of every interpolated animation frame.
- UI-to-JS completion notifications use `runOnJS` where needed, rather than
  mutating app stores from a rendering worklet.

For example, Nightblade's controller advances `elapsed`, her pose function
chooses hand/head drawings and joint angles, and her paint component turns that
pose into Skia atlas sprites. These are separate responsibilities:
[NightbladePerformance.tsx](../src/components/world/NightbladePerformance.tsx),
[nightblade-performance.ts](../src/components/world/nightblade-performance.ts)
and [NightbladePaint.tsx](../src/components/world/NightbladePaint.tsx).

### Lifecycle and reduced motion

Use the existing hooks instead of creating a second motion-preference system:

- [useReducedMotion.ts](../src/hooks/useReducedMotion.ts) combines the OS
  accessibility preference with the saved app setting using logical OR. The app
  cannot override system reduction. Motion starts conservatively disabled until
  the initial OS preference is resolved.
- [useBattleMotion.ts](../src/hooks/useBattleMotion.ts) provides `useSceneMotion`
  and `useBattleMotion`. Motion requires route focus, active app state, permission
  from the preference, and no caller-forced reduction.
- `ready` is not identical to `enabled`: initial preference/focus readiness must
  not accidentally be interpreted as an explicit request to skip a reveal.
- [useAmbientClock.ts](../src/hooks/useAmbientClock.ts) supplies a cancellable
  repeating clock. Controllers cancel animations and clean up timers on the
  relevant lifecycle changes.

Reduced motion must preserve the outcome, artwork, feedback and usable controls.
Depending on the component, that means a rest poster, a settled static pose, or
the saved discovery shown without the cinematic.

## 4. Home Brawlers: two rendering paths

[BrawlerStage.tsx](../src/components/world/BrawlerStage.tsx) is the app-facing
entry point. It measures the stage, handles fitting/mirroring, and selects a
renderer according to fighter ID and props such as `animated`, `interactive`
and `deployment`.

Internal IDs remain `arcane` for Astral Sage and `shadow` for Nightblade. Keep
those IDs consistent with existing game/storage data; display names do not
replace persistence keys.

### A. Older lobby idles: deform the full painting

[LivingBrawler.tsx](../src/components/world/LivingBrawler.tsx) combines the
character, shadow and atmosphere in a Skia canvas.
[LobbyPaint.tsx](../src/components/world/LobbyPaint.tsx) and
[lobby-idle.ts](../src/components/fighters/combat/lobby-idle.ts) provide the
per-character idle treatment. The shared
[HumanCombatArt.tsx](../src/components/fighters/HumanCombatArt.tsx) can render
this lobby mode as well as combat mode.

These are subtle animated paintings, not the complete authored acting packs.
The four Brawlers without authored home packs still use this path.

### B. Sage and Nightblade: layered painted puppets

An atlas is one texture containing multiple painted body parts and alternate
drawings. Metadata records crop rectangles, anchors and registration. The
renderer draws the selected pieces in a deliberate back-to-front order.

Motion combines rotation around anatomical pivots, small translations and
**drawing swaps** for heads/hands/cloth. It is not a sequence of full-screen
frames, and rotating an entire PNG is not equivalent to this system.

| Character | Controller | Pose/metadata logic | Drawing |
| --- | --- | --- | --- |
| Astral Sage | [SagePerformance.tsx](../src/components/world/SagePerformance.tsx) | [sage-performance.ts](../src/components/world/sage-performance.ts), [atlas metadata](../src/assets/sage-performance.json) | [SagePaint.tsx](../src/components/world/SagePaint.tsx) |
| Nightblade | [NightbladePerformance.tsx](../src/components/world/NightbladePerformance.tsx) | [nightblade-performance.ts](../src/components/world/nightblade-performance.ts), [atlas metadata](../assets/images/fighters/home/nightblade/atlas.json) | [NightbladePaint.tsx](../src/components/world/NightbladePaint.tsx) |

Both have arrival, idle, acknowledge, focus, recover, signature and ready states.
The controllers handle body taps, prop taps, optional hold/release, cancellation,
and a separate accessible signature button. These are cosmetic interactions:
they must not equip a character, grant ownership or change combat stats.

**Sage:** keyed smooth interpolation drives head/hand selection, arm/coat motion,
star position/scale and constellation effects. The normal signature is 2.6 s.
Its controller can schedule a signature after a 24 s quiet window. The collar is
a separate foreground layer; head anchors and paint order are important to
avoiding neck seams.

**Nightblade:** keyed motion coordinates the bracer, checking arm/hand, head and
scarf. `nightbladeInput` is the input-transition function; `nightbladePose` and
`nightbladeSprite` evaluate the selected clip. The 1.98 s signature has a thumb
contact marker at 770 ms. Hold reaches the 430 ms focus pose; a settled release
continues into the signature, while early/outside cancellation recovers. Skia
`Atlas` draws the selected sprites with per-part transforms.

Nightblade explicitly decodes and validates the atlas, disposes owned image
resources, and exposes loading failure/retry. The web-specific deferred-disposal
branch in the paint module is intentional; do not assume native and browser
image lifetimes are interchangeable.

### Where these paths are currently connected

- [Arena](../app/(tabs)/arena.tsx) supplies the equipped Brawler and a performance
  ref. `ready()` is a visual preparation cue, not permission to start a match.
- [Brawlers](../app/(tabs)/brawlers.tsx) currently enables the authored interactive
  preview specifically for Nightblade; do not assume every gallery character
  gets the same interaction props as Arena.
- [Matchmaking](../app/battle/matchmaking.tsx) uses Nightblade's deployment/ready
  presentation. Match acquisition must still work when cosmetic art cannot load.
- Authored home clips are not automatically used for combat, VS or reward art.

## 5. Combat: published events become a visual timeline

The separation from gameplay is the most important invariant:

```text
Battle engine / battle store
        |
        v
BattleView with published resolution hits and outcome
        |
        v
combatCues -> battlePresentation
        |
        v
useCombatClock -> CombatStage -> painted characters and effects
```

1. [BattleScreen.tsx](../src/components/battle/BattleScreen.tsx) reads game state
   and selects the battle view.
2. [combatFeedback.ts](../src/components/battle/combatFeedback.ts) reads published,
   non-void resolution hits. It derives attacker/target, existing damage, blocked
   and finishing flags, action selection and contact timing. It does **not**
   guess hits from an HP difference or from an answer animation.
3. [combatPresentation.ts](../src/components/battle/combatPresentation.ts) builds
   commands per side, effect cues, defeat times, an event key and the presentation
   end time. A block is aligned with contact; a damaging non-finisher gets a
   knockback; a finisher schedules defeat.
4. [CombatStage.tsx](../src/components/battle/CombatStage.tsx) owns
   `useCombatClock`: a finite elapsed clock for the presentation and a separate
   idle clock. The presentation key distinguishes successive events/replays.
5. [BattleScene.tsx](../src/components/battle/BattleScene.tsx) composes the stage,
   backdrop, shake, damage labels and impact lettering from the same clock.

**Never make collision, shader completion, limb contact, animation completion or
browser frame rate decide whether damage happened.** The renderer is not the
game engine and must not dispatch another hit when an effect completes.

### Painted-mesh character animation

- [actions.ts](../src/components/fighters/combat/actions.ts) and
  [reference.json](../src/components/fighters/combat/reference.json) contain shared
  action timing/reference data. Actions include idle, attack, block, knockback,
  special and the historical `fall` identifier.
- [human-rig.ts](../src/components/fighters/combat/human-rig.ts) and
  [signature-motion.ts](../src/components/battle/signature-motion.ts) evaluate the
  presented human pose for the current command/time.
- [painted-mesh.ts](../src/components/fighters/combat/painted-mesh.ts) constructs a
  textured triangle mesh with source-specific anatomical bones and vertex
  weights. Head/torso/prop handling preserves important painted features;
  support-foot correction helps keep the character grounded.
- [HumanCombatArt.tsx](../src/components/fighters/HumanCombatArt.tsx) draws the
  deformed vertices with the original painting as an image shader.
- [SignatureHit.tsx](../src/components/battle/SignatureHit.tsx) anchors contact
  signals/smears to the painted anatomy rather than arbitrary screen locations.

The actual combat character is therefore a deforming textured painting, not a
replacement flat vector mannequin. Shared reference/skeleton utilities also
exist, but should not be mistaken for the final painted renderer.

### Knockout / vaporization

[PaintedVaporization.tsx](../src/components/fighters/PaintedVaporization.tsx)
compiles a Skia runtime shader from the material in
[signature-motion.ts](../src/components/battle/signature-motion.ts). The effect
holds an upright recoil, dissolves the **original source alpha**, and emits
bounded source-colored fragments anchored to the deformed character.

Fragment anchors come from [brawler-fragments.json](../src/assets/brawler-fragments.json).
They must match the source dimensions and mesh. The live finisher does not
schedule the old collapse just because the `fall` action name still exists.

### Gameplay time is separate

[useBattleClock.ts](../src/features/battle/useBattleClock.ts) ticks the gameplay
store every 250 ms while foregrounded and enabled. Gameplay uses timestamps and
catches up immediately on resume. This is separate from the smooth animation
clock; reducing or parking motion must not freeze question deadlines, change
answers or alter rewards.

## 6. Chests: persistence first, cinematic second

The current chest direction is **Containment Break**, not the earlier floating
crystal or reconstructed hinge.

```text
Open request -> store transaction saves actual outcome
                         |
                         v
             saved/opened state + art readiness
                         |
                         v
             one shared 0..1 presentation clock
                         |
                         v
            pressure -> hold -> smoke -> discovery
```

- [player-store.ts](../src/store/player-store.ts) owns `claimMatch` and
  `openCapsule`. Match grants and opened chest records are idempotent and saved
  through the existing transaction/write path. An already-open record is reused.
- [rewards.tsx](../app/battle/rewards.tsx) requests settlement and coordinates the
  presenting state. The animation must never choose or grant the reward.
- [useChestOpening.ts](../src/hooks/useChestOpening.ts) waits for saved/opened
  state, initial motion readiness and required art/layout readiness. It owns
  progress and uses generation/mount/completion guards so stale callbacks do not
  finish a newer presentation.
- [ChestRitual.tsx](../src/components/player/ChestRitual.tsx) shares that progress
  between the full-stage cinematic, reward/title/receipt and accessibility/input
  handoff. Do not add a competing reveal clock to a child.
- [RewardChest.tsx](../src/components/player/RewardChest.tsx) supports either an
  autonomous presentation or the parent-supplied one. Opening/busy input is
  disabled, so repeated chest taps do not skip or grant again.
- [ChestBreach.tsx](../src/components/player/ChestBreach.tsx) draws the paintings,
  mouth-anchored vapor, shader distortion, lighting and actual reward reveal.

The presentation lasts **3200 ms**, defined in
[chest-motion.ts](../src/components/player/chest-motion.ts).
[chest-breach.ts](../src/components/player/chest-breach.ts) maps that clock to
isolation, pressure, a **1000-1250 ms hold**, rupture, smoke volume, emergence
and receipt. Reward visibility begins at 2200 ms; the receipt/action handoff
begins at 2650 ms.

The shell uses the approved closed/open illustrations, with light, smoke and
compositing concealing the transition. It is **not** a newly modeled continuous
3D lid hinge. Older geometry helpers are not the authority for this cinematic.

Practice outcomes and workbench fixtures must remain separate from real earned
records. A save failure must not look like a successfully opened real chest.
Reduced motion reveals the saved result without waiting through the cinematic.

## 7. Results, atmosphere and interface motion

- [ResultTableau.tsx](../src/components/battle/ResultTableau.tsx) controls a fresh,
  non-forfeit result entrance: 820 ms for a win and 520 ms for a loss. Its
  in-memory match/instance guards avoid replaying the same celebration in the
  normal session flow; they are not the durable reward ledger.
- [ResultTableauView.tsx](../src/components/battle/ResultTableauView.tsx) is the
  reusable visual layer. It consumes a reward record/account and progress rather
  than performing reward writes, which also makes it usable in the workbench.
- [SceneAtmosphere.tsx](../src/components/atmosphere/SceneAtmosphere.tsx) and
  [motion.ts](../src/components/atmosphere/motion.ts) draw deterministic haze,
  reactor light and motes. The ambient clock repeats over 24 s; battle atmosphere
  is deliberately quieter than Arena atmosphere. This is stylized compositing,
  not a fluid simulation.
- [WorldScene.tsx](../src/components/world/WorldScene.tsx) provides a bounded
  260 ms scene entrance. [ProgressBar.tsx](../src/components/ui/ProgressBar.tsx),
  [FeedbackPulse.tsx](../src/components/battle/FeedbackPulse.tsx) and
  [ImpactWord.tsx](../src/components/battle/ImpactWord.tsx) cover smaller UI motion.

Decorative effects should not capture input or obscure the question/answer
controls. Preserve the existing safe-area-aware layout and readable static
feedback. Current saved audio preferences do not imply an implemented audio
animation/sound system.

## 8. Motion Workbench: shared art, browser-only controls

Run from the repository root:

```powershell
npm run motion:workbench
# No automatic browser launch:
npm run motion:workbench -- --no-open
# Alternative local port:
npm run motion:workbench -- --port 8240
```

The default address is <http://127.0.0.1:8237>. Refresh after source changes.

- [motion-workbench.cjs](../scripts/motion-workbench.cjs) runs a separate
  loopback-only Node server and builds with esbuild, React Native Web aliases and
  the worklets Babel plugin.
- [entry.js](../motion-workbench/entry.js) starts React DOM after CanvasKit loads.
- [Workbench.tsx](../motion-workbench/Workbench.tsx) provides Home, Combat,
  Results, Chest reveal and Art & Parts inspection.
- [playhead.ts](../motion-workbench/playhead.ts) uses browser
  `requestAnimationFrame` and document visibility to drive preview time. It
  supports seeking, stepping by 1/60 s, speed changes, pause and looping.
- [Stages.tsx](../motion-workbench/Stages.tsx) and
  [NightbladeStage.tsx](../motion-workbench/NightbladeStage.tsx) import shared app
  paint/pose/presentation modules and supply synthetic state.
- The launcher rejects imports of app routes, stores, services, features, Router
  and AsyncStorage to keep previews from mutating game data.

**Reuse the underlying renderer/pose functions in the app, not the workbench
screen.** HTML elements, CSS, downloads, DOM events and its browser playhead are
tooling. Native controllers provide the real lifecycle, touch and persistence
connections. Workbench and app controllers can differ even when drawing the same
pose, so preview approval must be followed by in-app testing.

The separate [combat study](COMBAT_STUDY.html) is another browser artifact.
Rebuild it with [build-combat-study.cjs](../scripts/build-combat-study.cjs) when
its shared motion source changes; do not treat it as a native app screen.

## 9. Art changes and generated data

| Change | Related source/build tool |
| --- | --- |
| Sage source sheet, head/hand crops and rest assembly | [build-sage-performance.py](../scripts/build-sage-performance.py), [home artwork](../assets/images/fighters/home), [Sage metadata](../src/assets/sage-performance.json) |
| Nightblade plates, keyed atlas and rest assembly | [build-nightblade-performance.py](../scripts/build-nightblade-performance.py), [Nightblade artwork/metadata](../assets/images/fighters/home/nightblade) |
| Combat painting geometry/alpha coverage | [build-painted-coverage.py](../scripts/build-painted-coverage.py), [painted-coverage.json](../src/assets/painted-coverage.json) |
| KO source-color/vertex anchors | [build-brawler-fragments.py](../scripts/build-brawler-fragments.py), [brawler-fragments.json](../src/assets/brawler-fragments.json) |
| Chest seam/vapor art | [build-containment-art.py](../scripts/build-containment-art.py), [containment registry](../src/assets/containment.ts) |
| Portable combat study | [build-combat-study.cjs](../scripts/build-combat-study.cjs) |

Run only the relevant generator when deliberately changing its source art or
metadata. These are development tools, not scripts executed on a phone. Keep
generated textures, registration metadata and static fallback art together in
the integration.

When character source dimensions or mesh topology change, review both coverage
and fragment generation, plus the anatomical mapping. Runtime checks explicitly
reject stale dimensions/anchors; do not remove those checks to hide bad data.
Check head/neck overlap, wrist contact, paint order, grounded feet and multiple
render scales, not just one attractive frame.

PNG download size is not decoded texture memory. For example, Sage's
1536 x 1536 RGBA atlas is approximately 9 MiB before additional GPU/runtime
overhead. This calculation is not a device memory measurement.

## 10. Developing against main

1. **Bring over the complete feature dependency set.** A controller alone is not
   enough: include shared hooks/helpers, paint modules, atlas/JSON/rest art,
   registries and relevant manifest/lockfile changes.
2. **Preserve contracts.** Keep fighter IDs, ownership/equipment rules, published
   battle events and saved reward records compatible with main's game logic.
3. **Choose the right edit point.**
   - Timing/drawing selection: pose functions and their keyed tracks.
   - Input/cancellation/clip scheduling: controller components.
   - Crops/pivots/overlap: art pipeline and registration metadata.
   - Rendering/shader appearance: paint, mesh and effect components.
   - Damage/rewards/deadlines: existing game/store logic, not the renderer.
4. **Use native input and lifecycle primitives.** Follow the existing `Pressable`,
   route-focus, `AppState` and motion hooks; keep DOM APIs in browser tooling.
5. **Keep the failure path usable.** Preserve static art, explicit error/retry
   behavior and asset-readiness gating. Never block match acquisition on an
   optional cosmetic performance.
6. **Keep cosmetic actions cosmetic.** Tapping a signature, replaying a preview
   or navigating away must not write progression or grant another reward.

Example PowerShell development commands:

```powershell
# On a fresh checkout, restore the committed dependency graph:
npm ci

# Main Expo app:
npm start
# Or request a platform through Expo:
npm run android
npm run ios

# General checks:
npm run typecheck
npm run lint

# Focused animation/reveal regression checks:
npm test -- --runTestsByPath tests\nightblade-performance.test.ts tests\sage-performance.test.tsx tests\chest-opening.test.tsx tests\signature-combat.test.tsx

# Example checks using both Expo platform presets:
npm run test:platforms -- --runTestsByPath tests\reduced-motion.test.tsx tests\scene-ambience.test.tsx
```

`npm run ios` starts Expo with the iOS target; it does not make Windows capable of
building or running Apple's simulator. Use a compatible Expo Go client where its
bundled native modules match, or an appropriate development build. Native
dependency changes may require rebuilding that development client.

The existing handoffs note historical retired rounds/clash test expectations.
Compare failures against the actual baseline; do not restore obsolete gameplay
or change engine rules merely to satisfy stale tests.

## 11. What is verified, and what is not

These are different levels of evidence:

| Evidence | What it establishes | What it does not establish |
| --- | --- | --- |
| TypeScript/lint | Static consistency and configured code checks | Native rendering or smoothness |
| Jest interaction/logic tests | Tested transitions, preference handling, guards and store behavior | Real native threading, gestures or GPU output |
| Selected real CanvasKit pixel tests | Sampled geometry/art composition and pixel expectations | Metal/Android GPU parity on a phone |
| Browser app/workbench testing | Web visuals and the tested browser interactions | Native lifecycle/input/performance |
| Android/iOS Metro/Hermes export | Platform-targeted JS/assets can bundle | A successful native compile, install or device run |
| Native simulator/device run | Actual runtime behavior on that tested configuration | Every device, OS or sustained-performance condition |

[tests/setup.ts](../tests/setup.ts) mocks Reanimated, Worklets and native-facing
APIs; [jest.platforms.config.js](../jest.platforms.config.js) runs Android/iOS Expo
presets. The custom [Skia test environment](../tests/skia-environment.js) also
loads CanvasKit, and selected tests exercise offscreen pixels. Neither mechanism
substitutes for native-device acceptance.

At this snapshot:

- The project status records successful web and Android/iOS bundle exports and
  browser acceptance for recent animation work.
- Earlier Android emulator/native evidence exists, but predates the current
  renderer and must not be presented as validation of the latest animations.
- Physical Android/iPhone visual, frame-time and memory acceptance remains open.
- Sage and Nightblade have authored home performances; four other authored home
  packs remain incomplete. Blockout studies are not finished gameplay assets.
- Broader equipment/commitment transitions and other planned choreography remain
  separate work. There is no roster-wide completion or guaranteed-FPS claim.

### Minimum native acceptance checklist

- Test a representative physical Android and iPhone with a compatible native
  runtime/build; record the model, OS and build used.
- Exercise home idles/signatures, tap/hold/outside-release/cancel, ready/search,
  real combat impacts/KO, results and every chest family.
- Background/resume and leave/re-enter repeatedly; check parked motion,
  cleanup, stale callbacks, asset reloads and unchanged gameplay deadlines.
- Enable both system and app reduced motion; confirm readable saved outcomes
  and accessible alternative actions.
- Check compact screens, safe areas, font scaling and screen-reader labels.
- Measure frame time and memory across repeated navigation/reveals and a longer
  play session. Inspect texture/shader behavior on native GPUs, not only web.
- Verify failed saves keep real chests closed, successful rewards survive
  restart, and cosmetic/repeated inputs never grant or equip anything twice.

## 12. Further context

- [Project status](PROJECT_STATUS.md): latest implementation scope and evidence.
- [Combat and chests](COMBAT_AND_CHESTS.md): renderer/cinematic decisions and
  detailed verification history.
- [Home Brawler performance plan](HOME_BRAWLER_PERFORMANCE_PLAN.md): art direction,
  authored acting and remaining roster work.
- [Motion and interaction plan](MOTION_AND_INTERACTION_PLAN.md): broader motion
  roadmap; distinguish planned features from implemented code.
- [Platform verification](PLATFORM_VERIFICATION.md): historical platform audit
  and explicit native acceptance gaps.

**Working rule:** keep app state authoritative, clocks deterministic, renderers
reusable, browser tooling isolated, and native claims tied to actual native tests.
