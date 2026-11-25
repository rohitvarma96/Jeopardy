# Nightblade home performance: 01 contract

| Handoff | |
| --- | --- |
| Step | 01: direct the shot and lock the contract ([chain](../BRAWLER_PERFORMANCE_CHAIN.md)) |
| Inputs | `assets/images/fighters/human/shadow.png` sha256 `7b8eb8e4…05e6483` (identity)<br>`assets/images/fighters/home/sage-source.png` sha256 `8dc03c21…6dd2a43` (process only)<br>Full hashes: [01-landmarks.json](01-landmarks.json) |
| Output revision | `01-contract r1`, 2026-11-24 |
| Produced | this file; [01-landmarks.json](01-landmarks.json); [01-reference-landmarks.png](01-reference-landmarks.png) (guide overlay); [scripts/nightblade-01-landmarks.py](../../scripts/nightblade-01-landmarks.py) |
| Evidence | Reference measurement: **PASS** (computed values reproduce exactly; hand-read values ±3 ref px)<br>Thumb reach to the crescent with fixed elbows: **FAIL** (planning check, §3)<br>All render, pixel and timeline gates: **NOT RUN** (no plates exist) |
| Approval gate | **AWAITING REVIEW**: identity, movement and registration plan |
| Needed next | Owner approval of §0. Then step 02, which needs a person with an image tool. |

No sprites, renderer or live game work was done in this step.

## 0. What you are approving

1. **Identity lock (§1).** What must not change about her.
2. **The checking arm moves from the shoulder (§3).** This is the one change
   to the chain. With both elbows fixed where the painting has them, her right
   thumb cannot comfortably reach her left bracer. Her right arm becomes a
   full-arm slot pivoting at the shoulder, under the edge of the scarf. The
   contact point is the wrist-side rim of the bracer housing, not the glowing
   crescent.
3. **One canvas for every plate (§4).** Every painted plate uses the same
   1024 × 1536 canvas with the part painted where it sits on her body.
   Registration is then a property of the painting, not a guessed offset.
4. **The five clip timings (§7).** These are the chain's durations and beats,
   with poses, holds, easing and scarf lag filled in.

If you reject (2), the fallback is to keep the elbows fixed. The thumb then
only reaches when both forearms lie in one flat line across her stomach. That
will very likely fail the no-FX visual review.

## 1. Identity lock

Measured from the reference unless stated otherwise. Reference coordinates are
in painting pixels: 248 × 483, origin top-left.

- **Adult woman.** The figure spans ref (6,6)–(242,477), 471 px tall. Hair top
  to chin is ≈ 59 px, so she is ≈ 8 heads tall. Keep these proportions.
- **Face.** Warm medium skin, dark straight brows, red-tinted lips, cool level
  stare at the viewer. Face skin spans ref x 91–123, y 23–64.
- **Head pose.** The head is turned 3/4 toward screen-left. Her left ear is
  visible at ≈ ref (121,41).
- **Hair.** Short black asymmetric bob with red rim light. The long side
  sweeps across her **right eye (screen-left)**, which stays mostly hidden.
  Her **left eye (screen-right)** carries every blink and gaze change.
- **Scarf.** Crimson, wrapped high around the neck. Its top edge sits 1–5 px
  below the chin: chin ref (102,64), scarf top y 65–69 at x 96–108. The wrap
  spans ref (55,55)–(149,104). One long tail streams to screen-right behind
  her left shoulder, spanning ref (175,95)–(239,242).
- **Clothing.**
  - Black cropped technical jacket with crimson panels and chest straps.
    The sleeves are puffed and gathered at the elbows.
  - Black crop top over a bare midriff (ref y 150–160).
  - Belt with a silver X buckle at ≈ ref (82,166).
  - Black cargo pants with crimson panels, straps and a thigh pouch.
  - Black fingerless gloves.
  - Black combat boots with crimson trim, planted in a wide stance.
- **Bracers.** Armoured forearm shells carry a glowing crescent on the
  **outer** face of each forearm:
  - anatomical right: core ref x 22–30, y 171–195
  - anatomical left: core ref x 169–177, y 168–193
- **Light and style.** Dark values with crimson rim light from both sides.
  Painterly cel shading with crisp dark linework.
- **Glow rule.** The soft red halo around each crescent is **not painted on
  plates**. Soft bloom does not key cleanly off green. Plates carry the bright
  crescent core only, and the halo returns as an FX layer. With FX off, the
  core alone must still read.
- **Prohibited:**
  - no mirrored or substitute hand
  - no new prop, weapon, emblem or combat action
  - no change to the face, hair side or costume
  - no full-body bob, scale or tilt
  - no camera move

## 2. Anatomical sides

She faces the viewer, so screen-right is her anatomical **left**.

| On screen | Anatomical | Role |
| --- | --- | --- |
| Right arm | Left | **Bracer arm.** Its crescent housing is the contact surface. |
| Left arm | Right | **Checking arm.** Its thumb pad makes the contact. |
| Left boot | Right foot | Support anchor A |
| Right boot | Left foot | Support anchor B |
| Visible eye | Left | Blink and gaze reads |

Never mirror one arm to make the other. Every hand drawing is painted as that
hand.

## 3. Movement decision: where the thumb meets the bracer

Measured by [the script](../../scripts/nightblade-01-landmarks.py), in
reference px. Elbows, wrists and the thumb are hand-read (±3 px).

| Quantity | Value |
| --- | --- |
| Checking elbow → thumb pad, wrist straight (max reach) | 83.0 |
| Comfortable reach (85%) | 70.5 |
| Gap between the two elbows | 113.0 |
| Bracer elbow → crescent centre | 30.7 |
| **Closest the crescent can get, both elbows fixed** | **82.3 (99% of max)**: not a comfortable reach |
| Bracer elbow → housing distal rim | 45.7 |
| Closest the rim can get, both elbows fixed | 67.3 (81%), only with both forearms collinear across the midriff |
| Rim with the bracer raised 30°, both elbows fixed | 77.5 (93%): a strained, straight arm |
| **Proposed:** checking arm swung 0.24 rad at the shoulder, bracer raised 30° | **65.1 (78%)**: relaxed, readable V |

**Decision D1.**
- The checking arm (anatomical right) is a **shoulder-socketed full-arm slot**.
  Each state is a whole upper arm + forearm + hand drawing.
- The shoulder join sits under the lower-left edge of the fixed scarf wrap.
  This is the same concealment the neck uses.
- The bracer arm (anatomical left) stays an **elbow-socketed forearm slot**.
- The contact marker is the bracer housing's **distal (wrist-side) rim, top
  face**. The glowing crescent itself is not the contact point.
- Planned contact zone: ref x 110–122, y 135–152 (rig x 252–276, y 308–342).
  Prefer the low end, in front of the bare midriff. A dark glove over skin
  reads with FX off; a dark glove over the dark jacket hem does not.

The overlay draws this geometry:
- yellow circle: thumb reach
- cyan circle: crescent locus about the fixed bracer elbow
- magenta: the proposed V

Exact markers are `MEASURE_AT_ASSEMBLY` on the step 04 plates.

## 4. Stage, camera and registration

| Space | Definition |
| --- | --- |
| **Rig (canonical)** | 560 × 1000 units, origin top-left, +x right, +y down. Same box as Sage, so `BrawlerStage` fits it identically. No Sage socket or mask is reused. |
| **Master plate canvas** | 1024 × 1536 px, opaque sRGB on exact #00FF00. **Every plate of every slot uses this canvas**, with the part painted in place where it sits on the body. |
| **Reference → plate** | `plate = 3·(ref − (124,477)) + (512,1480)`: figure centred, soles on y 1480, ≥ 56 px padding. Planned. |
| **Plate → rig (source-to-rig scale)** | `rig = (2/3)·(plate − (512,1480)) + (280,992)`. One uniform factor for every plate. The real factor and offset are `MEASURE_AT_ASSEMBLY` from the approved base plate at 03, then frozen. A failed plate is never rescaled or recentred individually. |
| **Reference → rig** | `rig = 2·ref + (32,38)`. Planning only. |
| **Camera** | Fixed orthographic 3/4 front, as in the painting. No zoom or focus push in any clip. |
| **Rotation** | Radians, positive = clockwise on screen (Skia `rotate`). |
| **Stage fit** | `scale = min(stageW/560, artH/1000)`, `left = (stageW − 560·scale)/2`, `top = stageH − 1000·scale`, `artH = min(stageH − 4, stageW·1.65)` |
| **Atlas texel density** | Planned 1.5 texels per rig unit (plate resolution) if everything fits one ≤ 2048² atlas (16 MiB decoded). Otherwise one uniform downscale for all parts to fit 1536² (9 MiB). Measured and decided at 04. |
| **Rest poster** | Rendered by the same CanvasKit sampler as the live actor, not resized in PIL, so poster and live rest match exactly. |

## 5. Reference landmarks and sockets

Rig values come from `rig = 2·ref + (32,38)`.
- *computed*: exact from pixels
- *hand-read*: ±3 ref = ±6 rig
- **M**: production value is `MEASURE_AT_ASSEMBLY`

| Landmark | Ref | Rig | Method | Used for |
| --- | --- | --- | --- | --- |
| Figure bbox | (6,6)–(242,477) | (44,50)–(516,992) | computed | stage extents |
| Chin, lowest skin | (102,64) | (236,166) | computed | jaw band |
| Scarf top under chin | y 69/67/66/65 at x 96/100/104/108 | y 176/172/170/168 | computed | slit/bury band |
| Visible eye (anat. L) | (108,39) | (248,116) | hand-read | gaze |
| Ear (anat. L) | (121,41) | (274,120) | hand-read | ear band |
| Jaw angle | (118,52) | (268,142) | hand-read | jaw band |
| **Head socket: neck root** | (110,76) | (252,190) | planned, **M** | head pivot (all six heads) |
| Nape entry into wrap | (126,60) | (284,158) | planned, **M** | nape back-edge band |
| **Scarf tail root** | (160,78) | (352,194) | planned, **M** | tail pivot |
| **Checking shoulder** (anat. R) | (62,102) | (156,242) | hand-read, **M** | checking-arm socket |
| Checking elbow, rest | (45,160) | (122,358) | hand-read | reach budget |
| Checking wrist, rest | (21,210) | (74,458) | hand-read | |
| Checking thumb pad, rest | (23,240) | (78,518) | hand-read, **M** | thumb-pad marker |
| **Bracer elbow** (anat. L) | (158,158) | (348,354) | hand-read, **M** | bracer forearm socket |
| Bracer wrist, rest | (168,210) | (368,458) | hand-read | |
| Crescent core (anat. L) | centroid (174.6,183.8) | (381,406) | computed | catchlight anchor |
| Housing distal rim | (166,203) | (364,444) | hand-read, **M** | housing contact marker |
| Crescent core (anat. R) | centroid (24.5,187.3) | (81,413) | computed | identity only |
| Belt buckle | (82,166) | (196,370) | hand-read | midline |
| **Support foot A** (anat. R) | sole x 10–66 at y 472 | x 52–164, y 982 | computed | fixed anchor |
| **Support foot B** (anat. L) | sole x 184–221 at y 476 | x 400–474, y 990 | computed | fixed anchor |

These are planning values from a 248 px painting. At 03, the sockets and
bands are re-measured on the approved plates and then frozen before any
candidate is judged.

## 6. Slots, states and paint order

Z-order runs from back (0) to front.

| Z | Slot | Parent / socket | States | Planned rotation range |
| --- | --- | --- | --- | --- |
| 0 | `scarfTail` | base / tail root | `rest`, `lag`, `follow` | −0.04 … +0.06 |
| 1 | `base` | stage / identity | `base` (one drawing) | fixed |
| 2 | `checkingArm` (anat. R) | base / shoulder | `low`, `lift`†, `approach`, `contact`, `peel`, `closeReady` | ±0.05 about each drawing's painted pose |
| 3 | `bracerArm` (anat. L) | base / elbow | `loose`, `inwardRoll`, `presented`, `soften`, `ready` | ±0.06 about each drawing's painted pose |
| 4 | `bracerShell` | bracerArm / per-state mount markers | `side`, `rolled`, `presented` | none of its own (rigid) |
| 5 | `checkingThumbFront` | checkingArm / same transform | `contact`, `peel` | inherits |
| 6 | `head` | base / neck root | `neutral`, `blink`, `bracerDown`, `acknowledge`, `trackingReturn`, `ready` | −0.02 … +0.02 |
| 7 | `scarfWrap` | base / identity | `wrap` (one drawing) | fixed |
| 8 | `catchlight` (FX) | bracerShell / crescent anchor | `on` | opacity only |

**Slot notes:**
- † `lift` is an optional in-between. Hanging → raised across the body is too
  large for one swap. Paint it only if the 04 contact strip shows a pop.
- `checkingThumbFront` is not painted separately. It is the `contact` / `peel`
  drawing cut by a protected front-thumb mask and drawn above the shell. The
  rest of that hand stays behind the bracer forearm: it is her far arm.
- **Shell pairing** is reserved and finalised at 04:

  | bracerArm state | Shell drawing |
  | --- | --- |
  | `loose` | `side` |
  | `inwardRoll` | `rolled` |
  | `presented` | `presented` |
  | `soften` | `rolled` |
  | `ready` | `side` |

  The shell offset for each pairing is exact and never animated.
- `base` and `scarfWrap` have identity transforms at every sample. There is
  no body motion of any kind.
- Swaps happen only between compatible silhouettes. Never crossfade two heads
  or morph a hand.

**Plate count:**

| Family | Plates |
| --- | --- |
| `base` | 1 |
| `head` | 6 |
| `scarfWrap` | 1 |
| `scarfTail` | 3 |
| `bracerArm` | 5 |
| `bracerShell` | 3 |
| `checkingArm` | 5, plus optional `lift` |
| `catchlight` | 1 |
| **Total** | **25 (+1)** |

Step 02 paints only five of them: `base`, `scarfWrap`, `scarfTail.rest`,
`head.neutral` and `head.bracerDown`. The 02 `base` is the **final**
base: headless, scarfless, checking arm removed at the shoulder, bracer
forearm removed at the elbow. This avoids repainting it at 04 and
invalidating the 03 evidence.

## 7. Hidden paint and masks

**Underpaint.** This is paint that is normally covered and must exist so
motion never exposes a hole.

| ID | Where | Why |
| --- | --- | --- |
| U1 | `base`: neck skin bridge from the collar up into the wrap region | Head rotation must never show the jacket or background at the neck |
| U2 | `base`: collar, shoulders and chest top restored under the scarf | `scarfWrap` is the only scarf; no scarf is painted on the base |
| U3 | `base`: jacket side, belt end, hip and outer thigh under the rest checking arm (ref x 10–70, y 100–250) | Revealed once the arm swings inward |
| U4 | `base`: hip and thigh under the rest bracer forearm and hand (ref x 150–182, y 158–250) | Revealed by `inwardRoll` and `presented` |
| U5 | `checkingArm`: every drawing extends its sleeve up under the wrap's lower-left edge (overlap **M**) | Closes the shoulder seam, as the skin underlap closes the nape |
| U6 | `bracerArm`: every drawing's gathered cuff overlaps the base's upper sleeve (overlap **M**); `base` paints the upper sleeve into the gather | Closes the elbow seam at the outer edge |
| U7 | `checkingArm.contact` / `peel`: full hand painted, including fingers that end up behind the bracer forearm | Z-order hides them; no hole if the arms shift a pixel |
| U8 | `bracerArm`: gauntlet base painted under the shell footprint | A shell offset can never open a gap |
| U9 | `scarfTail`: root extends under the wrap and shoulder (overlap **M**) | Tail rotation never detaches the root |
| U10 | `head`: skin-only neck reaching down under the wrap to overlap U1; no collar, scarf or torso | Same proven structure as Sage, with Nightblade's own geometry |

**Masks.** Each mask is a separate PNG. None is baked into a plate.

| ID | Mask | Defined at |
| --- | --- | --- |
| M1 | `neckCore`: fixed interior centre join | 03, from the approved neutral |
| M2 | `napeBand`: interior band along the whole back edge of the nape, around `napeEntry` | 03 |
| M3 | Landmark bands for ear, jaw angle, chin and nape entry | 03 for neutral and bracerDown; 04 for the rest |
| M4 | `checkingShoulderBand`: interior band at the shoulder join | 04 |
| M5 | `bracerElbowBand`: interior band at the cuff join | 04 |
| M6 | `frontThumb` for `contact` and `peel` (protected mask) | 04 |
| M7 | `shellInterior`: penetration test | 04 |
| M8 | Per-plate protected-foreground and keyable-hole masks | 02/04, **M** |

For M8: keying floods background from the canvas border, so any enclosed
opening (for example a thumb–finger loop) needs an explicit keyable-hole mask.

## 8. Exposure sheets

**How to read the tables:**
- Each cell gives the drawing and rotation reached at that time.
- **Bold** marks a drawing swap at that exact time (step).
- The easing named in a cell applies to the segment ending at that time:
  - `inOut`: smoothstep
  - `out`: decelerate, zero velocity at the key
  - `in`: accelerate
- A blank cell means hold.
- Rotation values are planned. Swap offsets are set at 05 so silhouettes line
  up, within §6 ranges that are frozen at 04.

### Signature "Catch the Edge": 1980 ms

| ms | head | bracerArm | checkingArm | scarfTail | Beat |
| --- | --- | --- | --- | --- | --- |
| 0 | neutral 0 | loose 0 | low 0 | rest 0 | Exact rest |
| 110 | | loose +0.02 inOut | low +0.01 inOut | | Anticipation: arms ease outward, away from the move |
| 150 | **bracerDown** 0 | | | | Eyes lead to the bracer |
| 260 | | | | **lag** 0 | |
| 290 | −0.015 out | **inwardRoll** +0.04 (from loose −0.05 in) | −0.03 in | | Forearm commits; swap at a matched silhouette |
| 330 | | | **lift**† +0.03 | | |
| 380 | | | **approach** +0.02 | | |
| **430** | bracerDown −0.015 | inwardRoll 0 out | approach 0 out | lag +0.03 out | **Prepared pose.** Exact, holdable; the focus clip ends here |
| 520 | | **presented** +0.02 | | | Wrist completes the roll into the light |
| 600 | | presented 0 out | | lag +0.025 inOut | |
| 700 | | | **contact** +0.02 | **follow** +0.02 | Thumb closes the last gap |
| **770** | | presented 0 | contact 0 out | | **Pad seats on the housing rim**; contact interval begins |
| 950 | −0.02 inOut | | | | Small "seat" settle in the head |
| 1100 | | | | follow −0.01 inOut | |
| **1150** | | presented 0 (still) | **peel** 0 | | **Thumb clears first** |
| 1230 | | **soften** 0 | | | Wrist reverses only after the thumb has cleared |
| 1260 | | | peel −0.03 in | | |
| 1330 | **trackingReturn** −0.01 | | | | Eyes travel back |
| 1400 | | | **lift**† +0.04 | **lag** +0.015 | |
| **1500** | **neutral** 0 inOut | soften +0.03 inOut | | | **Controlled eye contact** |
| 1560 | | | **low** +0.03 | | |
| 1620 | | **loose** −0.02 | | | |
| 1760 | | | low 0 out | **rest** +0.02 | |
| 1800 | | loose 0 out | | | |
| **1980** | neutral 0 | loose 0 | low 0 | rest 0 out | **Exact rest.** The tail settles last |

Contact interval 770–1150: `bracerArm` and `checkingArm` are both static, so
marker error comes only from the drawings and must be ≤ 1 rig unit.

FX layer (off during the acting review), catchlight opacity:

| ms | 0 | 780 | 860 | 960 | 1100 |
| --- | --- | --- | --- | --- | --- |
| Opacity | 0 | 0 | 1 out | 1 | 0 in |

Only one hard catchlight, on the housing surface.

### Arrival: 950 ms

Plays only on the first eligible presentation or a real equip. If the rest
poster is already settled on screen (for example after a slow texture load),
arrival is skipped and idle starts at rest. This avoids a pop from poster to
frame 0.

| ms | head | bracerArm | checkingArm | scarfTail | Beat |
| --- | --- | --- | --- | --- | --- |
| 0 | trackingReturn −0.01 | soften +0.03 | low +0.02 | follow +0.03 | Thoughtful entry pose |
| 140 | | | | | Hold so the pose reads |
| 260 | **neutral** −0.01 | soften +0.015 inOut | low +0.01 inOut | | Eyes lead up to the viewer |
| 300 | | | | **lag** +0.015 | |
| 400 | neutral 0 out | | low 0 out | | |
| 420 | | **loose** 0 out | | | |
| 640 | | | | **rest** +0.015 | |
| **950** | neutral 0 | loose 0 | low 0 | rest 0 out | **Exact rest.** Tail last |

### Idle: 7200 ms loop, planted

| Track | Keys (ms: value) | Easing |
| --- | --- | --- |
| head drawing | neutral; **blink 2900–2990**; neutral | step |
| head rotation | 0: 0 · 3600: +0.004 · 7200: 0 | inOut |
| bracerArm (loose) | 0: 0 · 2000: −0.008 · 4800: +0.004 · 7200: 0 | inOut |
| checkingArm (low) | 0: 0 · 2600: +0.005 · 5600: −0.004 · 7200: 0 | inOut |
| scarfTail (rest) | 0: 0 · 1800: +0.012 · 4300: −0.006 · 6000: +0.008 · 7200: 0 | inOut |
| base, scarfWrap | identity | n/a |

- The blink is a single 90 ms blink, about 5 frames, and must read on the
  visible left eye.
- Arm and tail curves are deliberately out of phase. Nothing moves as one
  synchronised sine.
- Loop contract: pose(0) equals pose(7200) exactly, and every track has zero
  slope at both ends.
- The signature is never looped to fake idle.

### Tap acknowledgement: 540 ms

| ms | head | bracerArm | checkingArm | scarfTail | Beat |
| --- | --- | --- | --- | --- | --- |
| 0 | neutral 0 | loose 0 | low 0 | rest 0 | |
| **85** | **acknowledge** 0 | | | | Eyes respond |
| 200 | +0.012 out | | +0.008 out | | |
| 220 | | −0.025 out | | | Small bracer turn toward the touch |
| 260 | | | | +0.012 inOut | |
| 380 | **neutral** +0.012 | | | | |
| **540** | neutral 0 inOut | loose 0 inOut | low 0 inOut | rest 0 inOut | **Exact rest** |

FX only: an optional catchlight flick at 0.5 opacity, 120–300 ms. Repeat taps
during any clip are coalesced and never restart the signature.

### Ready: 630 ms, ends held

| ms | head | bracerArm | checkingArm | scarfTail | Beat |
| --- | --- | --- | --- | --- | --- |
| 0 | neutral 0 | loose 0 | low 0 | rest 0 | |
| 60 | | +0.015 in | −0.01 in | | Anticipation |
| 110 | **ready** 0 | | | | Eyes narrow, jaw sets |
| 180 | | | | **follow** 0 | |
| 240 | | **ready** +0.03 | | | |
| 260 | +0.01 out | | **closeReady** +0.02 | | |
| 300 | | | | +0.04 out | |
| 400 | | ready 0 out | | | |
| 420 | | | closeReady 0 out | **lag** +0.04 | |
| **630** | ready +0.01 | ready 0 | closeReady 0 | lag +0.02 out | **Held end pose** |

Navigation never waits for this clip, and a route change may cut it at any
frame.

### Reserved for 06: focus and recovery

- **Focus** (long press) is the signature over 0–430 ms. Its terminal pose
  equals signature(430) exactly. Releasing inside continues from 430, not
  from zero.
- **Recovery** (planned 450 ms) starts from the actual sampled exit pose and
  ends at exact rest:

  | Exit time | Path |
  | --- | --- |
  | Before 700 | Reverse through the swaps. `contact` never appears. |
  | 700–770 (contact drawing showing, not seated) | Swap back to `approach`, then lower. No contact beat. |
  | 770 or later | Go straight to `peel` → `lift`/`low`. The contact is never replayed. |

  If the actor is not visible, park at rest without catch-up.
- **Phases:** idle / arrival / acknowledgement / focus / signature / recovery
  / ready / parked. Priority follows
  [HOME_BRAWLER_PERFORMANCE_PLAN §7](../HOME_BRAWLER_PERFORMANCE_PLAN.md).
  Step 06 owns the full guard table.

## 9. Planned tolerances

These are **planned** values, not measured evidence. Each is frozen at the
step shown, before candidate frames are judged, and is never loosened after a
failure.

| Check | Planned threshold | Frozen at |
| --- | --- | --- |
| Neck core (M1) | alpha = 255 at every pixel | 03 |
| Nape back-edge band (M2) | alpha ≥ 250 at every pixel; zero violators | 03 |
| Landmark bands (M3), neutral-family heads | ear, jaw angle, chin, nape within ±2 rig u of the approved neutral at rotation 0 | 03 |
| Landmark bands, tilted heads (bracerDown, acknowledge, trackingReturn, ready) | per-drawing bands from the approved plates; ≥ 60% of the neutral's visible jaw contour stays above the wrap | 03/04 |
| Head socket | identical coordinates for all six drawings | 03 |
| Head turn bounds | −0.02 / +0.02 rad (Sage's −.015/.028 is not reused) | 03 |
| Base, wrap and support feet | identity transform; foot anchors exact in rig space; projected anchors match the stage-fit formula within 1e-6 | 03 |
| Stage fit | finite, positive, uniform, contained, bottom-locked, centred at all sizes | 03 |
| Rest poster vs live rest | exact pixel equality at 560 × 1000 (same renderer) | 03 |
| Shoulder and elbow seam bands (M4, M5) | alpha ≥ 250 across every state × rotation bound | 04 |
| Contact | thumb-pad marker to housing-rim marker ≤ 1 rig u at every 60 Hz sample, 770–1150 ms | 04 (ratified), enforced at 05/07 |
| Penetration | `frontThumb` ∩ `shellInterior` = 0 px beyond a 1 px antialias rim | 04 |
| Shell mount | shell transform = bracerArm transform ∘ fixed pairing offset, exact | 04 |
| Swap continuity | silhouette overlap (alpha ≥ 128, IoU) ≥ 0.85 within the slot at every swap; ratified from the approved kit | 04/05 |
| Timeline | finite everywhere; sample(1980) = rest; focus terminal = signature(430); seek/replay deterministic | 05 |
| Atlas | one atlas, target 1536² (9 MiB decoded), ceiling 2048² (16 MiB) | 04, measured |

## 10. Planned test matrix

All pixel checks use decoded atlas pixels rendered through the intended Skia
transforms on an offscreen transparent CanvasKit surface, with FX off. None
use screenshots or mocks.

| ID | Step | Check | Samples | Negative control (must fail) |
| --- | --- | --- | --- | --- |
| T03-1 | 03 | Registration and landmark bands | neutral, bracerDown | head lowered 6 rig u in memory (buried head with an opaque core) |
| T03-2 | 03 | Neck core + nape band | each 02 head × {−0.02, 0, +0.02} + baked rest | nape band erased 3 rig u wide in memory |
| T03-3 | 03 | Isolated-head neckline | each head's alpha at the neckline: skin overlap present, no opaque garment | head with a collar strip pasted in memory |
| T03-4 | 03 | Stage fit | 300×240, 350×480, 260×100, 900×600, 333×517 (fractional) | an anchor offset by 1 rig u must be caught |
| T03-5 | 03 | Painted extents and mapped seam masks | same five sizes; an empty interior mask is reported as NO SAMPLE, never PASS | n/a |
| T03-6 | 03 | Evidence | plate overlays on dark and bright, actual-size composition, worst value with view/angle/scale/count | n/a |
| T04-1 | 04 | No-FX contact strip | neutral → wrist roll → approach → contact → peel → neutral | thumb marker shifted 2 rig u |
| T04-2 | 04 | Shoulder and elbow seam bands | every arm state × rotation bounds | sleeve underlap trimmed in memory |
| T04-3 | 04 | T03-1…5 again | all six heads + rest | as in 03 |
| T04-4 | 04 | Manifest vs decoded atlas | every rect, pivot, trim, gutter, mask | rect off by 1 px |
| T05-1 | 05 | Sampler | every key at t−1, t, t+1 ms; 60 Hz grid; rotation extrema | n/a |
| T05-2 | 05 | Contact after FK, in stage coords | every 60 Hz sample 770–1150; worst time recorded | n/a |
| T05-3 | 05 | Seam/fit at every distinct head key and bound, plus interpolated frames | | n/a |
| T05-4 | 05 | Feet anchors | every sample | n/a |
| T05-5 | 05 | Seek/replay determinism | seek-then-play equals continuous play | n/a |
| T06-* | 06 | Phase guards and interactions | tap, hold, release in/out, cancel, spam, interruption, replay, reduced motion, unmount leaks, texture failure + retry | n/a |
| T07-* | 07 | Acceptance | as in the chain; viewports 320×568, 390×844, 1366×768 with session DPR and a fractional fit | n/a |

## 11. Files

| Path | Contents |
| --- | --- |
| `assets/images/fighters/home/nightblade/green/<slot>.<state>.png` | Unkeyed #00FF00 masters, 1024 × 1536, never edited after approval |
| `assets/images/fighters/home/nightblade/guides/<slot>.<state>.guide.png` | Annotated guides; never green, never keyed |
| `assets/images/fighters/home/nightblade/masks/<slot>.<state>.<mask>.png` | Protected, keyable-hole and seam masks |
| `assets/images/fighters/home/nightblade-atlas.png`, `nightblade-rest.png` | Runtime outputs from 03/04 |
| `src/assets/nightblade-performance.json` | Manifest: version, atlas size, crops/trims, pivots, sockets, neutral transforms, markers, masks, z-order, source hashes |
| `scripts/build-nightblade-performance.py` | Builder (03/04) |
| `tests/nightblade-performance.test.tsx` | Gates (03 onward) |
| `docs/nightblade/0N-*.md` | Step handoffs |

Unimported files under `assets/` are not bundled by Metro.

## 12. Open items

- **`MEASURE_AT_ASSEMBLY`:**
  - every production socket (neck root, tail root, checking shoulder, bracer
    elbow)
  - the true plate → rig factor and offset
  - all masks M1–M8
  - contact and thumb-pad markers
  - every underlap depth (U5, U6, U9, U10)
  - the shell pairing offsets
- **The Motion Workbench does not exist** (see the
  [chain notes](../BRAWLER_PERFORMANCE_CHAIN.md)). The builder creates it
  before 05. It is not needed for 02–04.
- **Reference resolution.** The identity painting is 248 × 483, so
  identity and proportion checks compare at that resolution. All production
  precision comes from the plates.
- **Image-tool capability.** If the tool cannot hold the 1024 × 1536 canvas
  or keep registration between plates, step 02 records that as BLOCKED. Plates
  are not recentred by hand to compensate.
