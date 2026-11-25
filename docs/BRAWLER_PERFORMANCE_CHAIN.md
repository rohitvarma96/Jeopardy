# Brawler home performance: gated prompt chain

Source: Aayush (designer), shared 2026-11-24, written for Nightblade after the
Astral Sage pilot. The chain is reproduced below with its wording unchanged
(only blank-line spacing tidied). Use it in place of
the one-sheet prompts in [BRAWLER_SHEET_PROMPTS.md](BRAWLER_SHEET_PROMPTS.md)
for any Brawler that gets an authored home performance.

## How it is being run

Aayush is unavailable, so the project owner approves every `AWAITING REVIEW`
gate. A model's opinion is never that approval.

| Step | Run by | Needs |
| --- | --- | --- |
| 01 contract | Claude Code (vision) | reference painting + Sage sheet |
| 02 neck/scarf plates | a person with an image tool | approved 01 |
| 03 registered proof | Claude Code | approved 01 + real 02 plates |
| 04 modular kit | a person with an image tool, then Claude Code for the checks | approved 03 |
| 05-07 | Claude Code | approved 04, and the Motion Workbench |

Claude Code cannot generate images. For 02 and 04 it can only write per-plate
instructions, and those gates stay `BLOCKED` until real PNGs exist.

## Gaps between the chain and this repo (checked 2026-11-24)

- **Motion Workbench does not exist.** `npm run motion:workbench`,
  `src/components/world/SagePaint.tsx` and the "Workbench roster plans" /
  schematic SVGs are not in the working tree, on `origin/aayush-ui`, or in any
  commit. The builder must create a standalone, dev-only Workbench before
  step 05. It is not part of steps 01-04.
- The Sage precedents that do exist: [sage-performance.ts](../src/components/world/sage-performance.ts),
  [SagePerformance.tsx](../src/components/world/SagePerformance.tsx),
  [build-sage-performance.py](../scripts/build-sage-performance.py),
  [sage-performance.test.tsx](../tests/sage-performance.test.tsx).
  The Sage runtime supports one arm and one prop, so Nightblade needs new rig
  code. Sage is not modified.

## Nightblade progress

| Step | Output | Status |
| --- | --- | --- |
| 01 | [nightblade/01-contract.md](nightblade/01-contract.md) | AWAITING REVIEW |
| 02-07 | - | NOT RUN |

---

## The chain

```text
Use one numbered prompt at a time. Paste the shared handoff instructions below with that prompt and attach its listed approved inputs, even if changing models or chats. Use a vision-capable planning model for 01, an authorized image tool for 02 and 04, and a local coding agent with the project and test runner for 03 and 05-07. A text-only model can draft image instructions, but cannot pass a PNG or rendered-pixel gate.

First attach the approved Nightblade painting (assets\images\fighters\human\shadow.png) and the original Sage parts sheet (assets\images\fighters\home\sage-source.png). Nightblade is the identity reference; Sage is the production-process reference only. The working Sage rest is assets\images\fighters\home\sage-rest.png. The Workbench roster plans are blocking guides, not paint masters. No output from this chain is intended to replace the approved character identity or the live game without a separate approval.

What worked on Sage: separate state drawings at consistent registration, a fixed foreground collar over a real skin underlap, source-alpha inspection in CanvasKit, and a fresh preview verified against the actual atlas. What did not work: nudging the head downward, checking just the middle of the join, or judging a stale preview. Keep the tests; do not copy Sage's anatomy, offsets or angles.

DEPENDENCIES AND GATES

01 Lock the score + registration contract
-> 02 Paint the minimum neck/scarf proof on green
-> 03 Key, assemble and prove the neck + scale
-> 04 Paint the complete modular kit and prove contact
-> 05 Animate only the signature in the standalone Workbench
-> 06 Add the other four clips and the interaction states
-> 07 Run acceptance on the exact candidate and recommend ship or hold

SHARED HANDOFF INSTRUCTIONS (paste with each numbered prompt)

Do only the numbered step. If a gate fails, fix the smallest failing slot, mask, key or integration in its owning step. Keep everything else locked. Regenerate affected derivatives, invalidate the old evidence, and rerun the failed gate and downstream checks. Do not batch-generate the whole character to fix a cuff. Do not silently recenter or rescale a failed plate. A model's opinion is not human visual approval.

For each prompt use this handoff: step ID, input revision(s), output revision, produced files or written outputs, `PASS / FAIL / BLOCKED / NOT RUN` evidence with actual measurements where applicable, and what is needed next. Mark the approval gate `AWAITING REVIEW` until it is actually approved. Stop if a required input is missing. Never present hypothetical render captures, pixel coordinates, tool executions or tests as observed.

END SHARED HANDOFF INSTRUCTIONS

For the next Brawler, keep the gate order and replace the identity reference, gesture score, part inventory, and contact constraints in 01. Measure the next character's own sockets, seam masks, and motion bounds anew. For example, Bastion's shield handle stays in his palm; Ember's pulse transfers between hands. Do not reuse Nightblade's pose timings or geometry by default.

================================================================
COPY PROMPT 01 | DIRECT THE SHOT AND LOCK THE CONTRACT
================================================================

You are the lead 2D character animator and rig TD for Brain Brawlers. Plan a portrait-oriented, painterly 2.5D home performance for Nightblade. Attachments: the approved Nightblade painting, then Sage's original green-screen component sheet as a pipeline reference. Preserve Nightblade's adult face, black asymmetrical hair, dark technical gear, crimson scarf, crescent bracers, boots, original lighting and proportions. Use the screen-right bracer and the opposite checking hand in this view; record the anatomical side and never mirror a substitute hand. No new prop or combat action.

Write the exposure sheet for five clips: arrival 950 ms, planted quiet idle 7200 ms with a single blink around 2900-3000 ms, tap acknowledgement 540 ms with eyes responding near 85 ms, signature 1980 ms, and ready 630 ms. Arrival is for first eligible entry or real equip, not every return. Ready must never delay valid Duel navigation. Assign anticipation, pose holds, easing and staggered scarf follow-through, not just durations.

Signature beats: 0 ms neutral, 150 eyes down, 430 wrist roll and thumb approach (hold pose), 770 thumb seats against the bracer housing, 1150 thumb clears before wrist reverses, 1500 controlled eye contact, 1980 exact neutral. Build it to read with FX off: eyes lead, checking thumb contacts a real surface, scarf tail settles last. A single hard catchlight can be added after the acting passes. No full-body bob.

Specify a slot tree, per-slot replacement states, paint/occlusion order, underpaint and mask list. Include planted base, skin-only head/neck, fixed scarf wrap, free scarf tail, both forearms/hands with sleeves/cuffs, bracer shell and separate catchlight. Reserve head states neutral, blink, bracer-down, acknowledgement, tracking return and ready. Explain where the forearm and head overlaps need hidden paint.

Lock canonical stage units (top-left +x right, +y down), authored local plate sizes, camera, shared source-to-rig scale, original reference landmarks, socket identities, support-foot anchors, and wrist/elbow plus thumb-pad/housing contact markers. Reserve separate guide overlays and clean unkeyed #00FF00 PNG states. Specify the planned test matrix before rendering. Use measured coordinates only from actual plates or the supplied reference; mark unknowns `MEASURE_AT_ASSEMBLY`. Distinguish planned numeric tolerances from measured evidence. Do not reuse Sage's (216,172) socket or copy its neck masks and rotation limits.

Return `01-contract`: identity lock, 5-clip score, slot/state inventory, stage/registration convention, pose and acceptance matrix. No sprites, renderer or live game work. Stop for approval of identity, movement and registration plan.

================================================================
COPY PROMPT 02 | PAINT THE SMALLEST NECK AND SCARF PROOF
================================================================

You are the character sprite artist. Required inputs: approved `01-contract`, Nightblade identity reference and Sage sheet for the separation convention. Make only the plates needed to prove the neck and scarf join before committing to hand generation.

Produce an independently separated neutral torso/base with planted feet, painted nape/skin bridge and covered jacket restored; a fixed front scarf wrap/collar that can occlude the head; the rear scarf tail in rest; and two skin-only head attachments: neutral and bracer-down. No second scarf wrap, duplicate collar or built-in torso on either head. Preserve the nape contour and neck root across views. Do not bake your alignment into a new full-body pose or guess production coordinates from an image model. Provide an annotated alignment guide on a separate reference image, with fixed-pose landmarks for jaw, ear, nape, collar and feet.

For each state deliver its own lossless opaque sRGB PNG against exact #00FF00 (0,255,0). For the same slot keep projection, scale, pivot registration, local canvas dimensions and safe padding fixed. No automatic zoom/recentering, outlines added just for keying, unwanted green bounce, text, guides, drop shadows or bloom on the backing. Provide protected masks if required and mark deliberately keyable enclosed openings, separately. If an image tool cannot reliably produce a flat green field, record that; require a deterministic masking/compositing pass before claiming a clean plate.

Return `02-neck-plates`: per-part file list and source sizes, green masters, reference/pivot guides and any masks. If you cannot produce images, return per-plate generation instructions and label the image gate BLOCKED. Do not create arms, all six heads, effects or code yet. Stop for identity and plate approval.

================================================================
COPY PROMPT 03 | PROVE THE NECK AND SCALE WITH THE REAL RENDERER
================================================================

You are the local rig/graphics engineer. Required inputs: approved `01-contract` and actual `02-neck-plates`. Use tests\sage-performance.test.tsx, src\components\world\sage-performance.ts, src\components\world\SagePaint.tsx and scripts\build-sage-performance.py as precedents only. Do not modify Sage or any in-game route.

Key connected background and deliberately masked holes; protect the foreground, preserve antialiased edges and despill boundary only. Retain the original green masters and export straight-alpha RGBA. Measure each crop/trim offset, local anchor, parent/socket, neutral transform, mask and draw order. Build a temporary bounded proof atlas. Assemble body/skin bridge -> head -> fixed foreground scarf wrap where it covers the neckline; tail roots behind the wrap. Render the assembled neutral and reduced-motion rest from the same registered geometry. Compare proportions to the approved painting at phone size. Do not fix a hole by lowering or shrinking the head.

Implement the following gated checks, using actual decoded atlas pixels and the intended Skia transforms, not a screenshot mock:

* Registration: ratify fixed Nightblade neck/jaw landmark bands from the reference and approved neutral; use the same anatomical pivot for each head. Require that the scarf foreground stays registered to the torso; production pose must neither show a slit nor bury the jaw. On isolated heads check authoritative alpha/masks at the neckline: valid skin overlap and no opaque duplicate garment beneath it. Freeze the expected ranges before judging candidate frames.

* Sample actual pixels: on an offscreen transparent CanvasKit surface render body + each neck drawing + wrap, with FX off. Test neutral, min and max approved turn for each drawing and adjacent attachment-boundary samples when available. Define a fixed interior center join and an interior band along the whole back edge of the nape, from the approved reference. Exclude intentionally transparent exterior/matted edges, not interior holes. At canonical resolution require core alpha 255, back-edge alpha >=250, zero violating pixels in these masks. Test the same join on the baked rest. The Sage baseline used six heads x [-.015, 0, .028] radians on 560 x 1000; x=213..219, y=140..190 core and x=196..212, y=160..178 rear are Sage-only fixtures, not Nightblade measurements.

* Stage-fit regression: use the Sage stage sizes 300x240, 350x480, 260x100 and 900x600 and the authored height constraint `min(height - 4, width * 1.65)` for comparison to the Arena layout. Under tall, short and wide layouts use one uniform contain scale and a bottom-locked, horizontally centered stage; assert positive finite transforms, containment, unchanged facing/aspect and fixed support-foot positions. For canonical rig W x H, derive expected `scale = min(stageWidth / W, artHeight / H)`, `left = (stageWidth - W * scale) / 2`, `top = stageHeight - H * scale`; compare expected projections from the approved rig, not values read back from the candidate. Use stage dimensions, not raw window dimensions. Render the pose samples at those sizes, including a fractional scale. Check actual painted extents and seam masks, not just the theoretical rig rect; FX bounds are separate. Map the fixed masks through the expected scale and check interior pixels only (with antialiasing/bilinear filtering at the exterior). If no interior sample survives at a tiny scale, record it explicitly and review a real-size capture; do not count an empty mask as passing. Compare all four layouts' canonical anchor projections and static/live rest registration.

* Evidence: plate overlay on dark and bright backdrops, canonical pixel-mask result, and an actual-size composition. Include the worst pixel/coordinate or signed anchor displacement, view, angle, scale and sample count. Prove the checks can fail with intentionally gapped back neck and a buried head (landmark test), in-memory only. A center patch of opaque pixels by itself is not a pass.

Return `03-registered-proof`: measured socket/trim/paint-order spec, proof atlas + rest + builder/test commands, reviewed neutral reference/captures, and scale/neck report. Scope is only plates that exist; the complete head set repeats these gates at 04 and 07. Hang all future states on this approved registration. Stop on any failure. Do not start the clip renderer until the fit is approved.

================================================================
COPY PROMPT 04 | COMPLETE THE MODULAR KIT, ONE PART FAMILY AT A TIME
================================================================

You are a 2.5D paint supervisor with a local rig checker. Required inputs: `01-contract`, `02-neck-plates` with its green-screen contract, approved `03-registered-proof`, and the Nightblade master. Keep the approved torso, scale, sockets, registered rest, palette, scarf join and handedness. Generate by part family, with one state plate per draw: do not ask for an independent full-body image per key.

A. Finish the head states: existing neutral/bracer-down, plus blink, sidelong acknowledgement, tracking return and ready (add an in-between only if needed for silhouette continuity). Maintain fixed scarf-wrap overlap at the nape; keep new states skin-only at the neckline.

B. Bracer-side forearm/hand: loose, inward roll, presented, soften/release, ready. Checking forearm/hand: low, approach, thumb-pad contact, peel, close/ready. Draw the true hands; no mirrored duplicate or elastic warp. Keep the cuff fixed at the wrist socket and include the sleeve underpaint and a front-thumb mask where the contact pose overlaps the bracer.

C. Separate the rigid crescent shell/strap mounting points from the optional reflection layer. Keep the scarf wrap fixed at the torso and provide tail rest/lag/follow drawings at a shared root. Separate overlap masks instead of baking scarf into either head or arm.

Use exact green backing and all `02-neck-plates` rules for every plate. For an individual image-model call use: "Produce only [slot/state] on #00FF00, matching this approved local rest plate's canvas, projection, scale, lighting, and pivot landmarks. [Describe one precise silhouette change]. Preserve everything outside that part and keep masks/guides separate." Reject wrong hands or drift before generating dependent drawings.

Have the local agent assemble a no-FX strip: neutral, wrist roll, thumb approach, pad contact, thumb peel, neutral. Verify elbow/cuff overlaps; the bracer's parent/strap offset does not change; the thumb pad actually seats on the housing surface without gap/sliding/penetration. Set the permitted contact error from this approved assembly (starting target: <=1 canonical rig pixel between matching markers during contact, no visual penetration). Use one checked-in angle/state range, not a moving tolerance chosen after each failure. Rerun the neck mask/landmark and scale checks from 03 over the now-complete head matrix including the baked rest. Inspect actual painted areas and silhouette with FX off. No timeline yet.

Return `04-locked-kit`: individual green masters, keyed textures, padded atlas and manifest, clean rest, six-pose assembly, masks and technical evidence. Manifest includes version, atlas size, local crop and trim, pivot, parent/socket, neutral transform, contact markers, masks/z-order and references to source files. Record measured atlas/pixel budget; one 1536x1536 RGBA atlas = 9 MiB decoded is a starting reference, not a shipping requirement or measured device cost. Stop for review of the whole kit and contact/neck poses.

================================================================
COPY PROMPT 05 | ANIMATE ONLY THE SIGNATURE IN MOTION WORKBENCH
================================================================

You are the local animation engineer. Required inputs: approved score `01-contract` and `04-locked-kit`. Implement only Catch the Edge in the standalone Motion Workbench, using existing Skia/Reanimated conventions and a deterministic timestamp-to-pose sampler. No Expo routes, game stores, equipment logic, rewards or live Arena changes. Do not use the schematic planning SVGs as final art.

Use the 1980 ms exposure sheet. Key attachment IDs, transforms/easing, visibility and draw order. Swap head and hand drawings at compatible poses, not by crossfading two heads or morphing one hand. Key a distinct thumb approach, surface contact and peel. Keep both boots on the same anchors and the shell parented throughout. At 430 ms lock an exact prepared pose that can be held/continued. At 1980 ms match the authored rest exactly. Make the pose readable without lighting FX; add the one catchlight only after the no-FX edit passes. Give the Workbench deterministic replay, pause, scrub and beat jumps. Ensure a full repeat after seek has the same result.

Run targeted sampler checks for finite transforms and actual positions across each discrete key boundary (before, at, after), at 60 Hz between keys, and at intended rotation extrema. Compare local contact markers after FK to canonical stage coords across the full contact interval; measure max error and require agreement with 04. Run real offscreen seam/fit checks at every distinct head key and rotation bound and inspect representative interpolated frames; verify planted feet rather than just a fixed torso enum. Capture normal-speed and slow/stepped views, with FX off, then on. Show the exact versions loaded by a fresh Workbench, not the stale tab.

Return `05-signature`: playable Workbench preview, authored timeline and runnable tests, capture list and design/QA evidence. Review feet, contact and scarf lag at real phone scale. Stop before adding clips or wiring Arena; if it reads as warped paint or a floating prop, fix the key or source drawing before proceeding.

================================================================
COPY PROMPT 06 | COMPLETE THE PERFORMANCE AND INPUT STATES
================================================================

You are the local interaction/animation engineer. Required inputs: approved `05-signature`, `04-locked-kit`, `01-contract`. Keep the established rig and signature. Add arrival, idle, acknowledgement and ready in the standalone Workbench using the timings already approved; no app integration or save writes. Use authored attachment swaps and independent scarf follow-through; do not loop the showcase to fake idle.

Specify and exercise explicit phase guards: idle / arrival / acknowledgement / focus / signature / recovery / ready / parked. Body tap acknowledges; prop tap and a no-hold accessible control perform; long press reaches exactly the 430 ms prepared pose. Release inside continues from the matching pose, not from zero. Define the release policy while still transitioning into focus (finish to the matched pose before continuing, or take safe recovery; never snap). Release outside, cancel or suspension before contact must not fire the contact beat. Interruption after contact must not replay it. Use a compatible peel/lower recovery while visible, otherwise park without catch-up. Coalesce repeat taps during a signature; already played arrival does not restart on ordinary rerenders/tab re-entry. A valid ready cue does not delay navigation. Reduced motion uses the same registered rest poster plus concise feedback. Show a missing-texture error with usable rest and retry, not fake success.

Test stable inputs and priority transitions with fake time plus real Workbench input, including tap, hold, release, cancel, spam, interruption, replay and reduced motion. Verify focus terminal pose equals signature at 430 ms, recovery starts at its actual exit pose and ends at neutral, idle loops seamlessly, and ready ends on its specified held pose. Non-ready clips that return to idle must land on the authored rest. Require no leaked timers/animation work on unmount, an accessible equivalent to hold, and no player state dependency/writes. Record tests and open issues rather than using a demo playback alone as proof.

Return `06-complete-candidate`: all five clips, interaction state table, Workbench evidence, remaining issues and commands. Stop after Workbench validation; do not edit Arena or any gameplay.

================================================================
COPY PROMPT 07 | ACCEPTANCE: INDEPENDENT TESTS AND REVIEW
================================================================

You are the verification lead using the local project and rendering/test tools. Required inputs: `01-contract`, `03-registered-proof`, `04-locked-kit`, approved `05-signature`, `06-complete-candidate`. Verify this exact candidate; do not change the accepted criteria or silently tweak positions. The goal is zero known defects across a declared matrix, not a promise of perfect behavior on untested devices.

1. Asset integrity: decode the real atlas; compare actual dimensions/rects, pivots, trim offsets, gutters, replacement states and masks to the manifest. Confirm every referenced attachment is separate, valid and inside bounds with no accidental green spill, cropped fingers, double garment or identity drift. Flat green masters and annotations remain separate. Check standalone environment does not require the game process.

2. Neck/scale: repeat 03 on all six drawings and any added in-betweens x selected and actual permitted extreme turns, and sample both sides of swaps. Require center 255 and interior rear >=250 in the canonical masks, zero violating pixels; inspect whole visible edge on bright and dark stages. Check approved jaw/ear/nape placement bands separately to reject a sunk head that happens to have opaque pixels. Check posterior neckline, fixed scarf wrap, cuff seams and rest/live pose equivalence at all four stage sizes. Verify uniform scale, actor extents, transition/prop reach, grounded boot anchors and no clipped head/hands. Use viewport captures at 320x568, 390x844 and 1366x768 for responsive review; include session DPR and at least a fractional fit. Stage units and viewport/DPR pixels are not interchangeable. If doing device acceptance, test actual iOS and Android devices separately; browser captures or bundle exports are not device acceptance.

3. Contact and behavior: use FX-off real frames for thumb approach, hold, seat and peel. Assert max contact displacement stays within the ratified 04 tolerance with no prop penetration or duplicate hand, record worst time. Test all authored keys, loop/settle contracts, input priority, repeated taps, hold/release/cancel, valid ready, blur/background or mode inspection, loading failure + retry and reduced motion. Compare supported foot projection before/after. Review neck and cuff joins, deliberate blink and clean late scarf timing at phone size. Validate that other Workbench characters and Sage are unchanged.

4. Fresh-preview check: reload from a fresh page and compare the actual served atlas SHA-256 and loaded socket/registration or version to the local accepted candidate, then scrub/replay at normal and slowed speed. Verify the visible run uses one actor canvas when active and no idle leaks when inactive. Save reproducible named captures and commands (for example `npm run motion:workbench` and the targeted Jest command for the new Nightblade tests plus `npm test -- --runTestsByPath tests\sage-performance.test.tsx`). Report only what ran; label skipped, blocked and native-not-tested cases explicitly. Do not mark PASS based on lint, timeline math or a code diff alone.

Return `07-acceptance`: expected/observed limits, tested matrix and counts, worst result and failing view/time/scale if any, exact preview hash/version, artifacts and a GO/HOLD recommendation. Require human visual sign-off in the real preview with FX off. Live Arena integration is a separate approval: once authorized, gate to Nightblade, preserve all other Brawlers, navigation and saves, and rerun the asset/scale/interaction checks in Arena before enabling by default. Repeat the pipeline for the next character only after this candidate's process is accepted.
```
