# Asset manifest

## Current human character artwork

Original generated adult human illustrations. The reference images informed
the broad painted/graphic treatment only; no reference characters, logos,
outfits or weapon designs are copied. No exclusive copyright claim is made.

| ID | Bundled PNG under `assets/images/fighters/human/` | Dimensions |
| --- | --- | --- |
| `arcane` | `arcane.png` | 274 x 492 RGBA |
| `shadow` | `shadow.png` | 248 x 483 RGBA |
| `sylva` | `sylva.png` | 259 x 491 RGBA |
| `titan` | `titan.png` | 267 x 492 RGBA |
| `ember` | `ember.png` | 290 x 495 RGBA |
| `frost` | `frost.png` | 278 x 496 RGBA |

The sources are statically required in `src/assets/human-fighters.ts`, with
explicit dimensions. `FighterArt` and `HumanCombatArt` share this registry.
The six PNGs have transparent backgrounds and full-body silhouettes; they are
not screenshots or animation-frame captures.

## Authored Sage home pack

The Arena-only Sage pilot uses an original, AI-assisted puppet master derived
from the approved Sage reference, not a downloaded franchise sprite. The six
original collection/combat paintings and stable fighter IDs are unchanged.

- `assets/images/fighters/home/sage-source.png`: 1254-square source sheet.
- `sage-atlas.png`: 1536-square RGBA atlas, thirteen separated pieces: body,
  six skin-only head views/expressions, three forearm/hand drawings, coat tail,
  star and stationary foreground collar.
- `sage-rest.png`: 560 x 1000 RGBA baked rest for loading/reduced motion.
- `src/assets/sage-performance.json`: sprite bounds, connection anchors and
  the anatomical neck socket. The source heads' duplicate collars are removed;
  the torso's foreground collar paints above the head/neck overlap, both live
  and in the baked poster. The exposed socket is repainted as a neck bridge.

Rebuild with `python scripts\build-sage-performance.py`. Keep source-specific
anchors and body/head/foreground-collar paint order synchronized; changing only the live head position
would reintroduce a different neck in reduced motion. The existing Skia player
shares one texture/canvas; the atlas is 9 MiB decoded before cache/GPU overhead.
No Spine/3D dependency or runtime license was added. Physical-device
memory/performance acceptance remains open.

## Authored Nightblade home pack

[The Nightblade kit](../assets/images/fighters/home/nightblade/) is derived from
the original Nightblade painting and includes 24 independent `#00FF00` source
PNGs: six heads, five states per hand, three scarf tails, a fixed wrap, the
grounded body, two forearms and the bracer shell. The builder retains foreground
mattes instead of deleting all green pixels. It registers the same parts into a
1280-square RGBA atlas (6.25 MiB decoded) and a 496 x 966 rest poster. The atlas
manifest records packing, sockets and the runtime-verified SHA-256.

Rebuild with `python scripts\build-nightblade-performance.py`. The game and
Motion Workbench share `NightbladePaint.tsx` and the pose sampler; only the
atlas and rest poster are bundled with the game. The original `shadow` PNG
remains the source for roster portraits, combat and reward scenes.

## Home rigs: Thorn Ranger, Iron Bastion, Ember Sentinel, Frost Warden

`assets/images/fighters/home/{sylva,titan,ember,frost}/` each hold:

- `atlas.png`: 1024², 4 MiB decoded;
- `atlas.json`: rects, positions, joints, paint order, prop and head bounds, and
  atlas/source SHA-256;
- `rest.png`: the 2× poster.

The parts are cut from the approved `human/<id>.png` painting at a fixed
registration:

- the base, with hidden fill grown behind each joint;
- neutral, blink and narrow heads, whose eyelids are painted from the face's own colours;
- the action forearm and hand;
- the prop (light-keyed for Sage-style glowing props; Bastion's shield is solid);
- Ember's two coat tails.

The assembled rest reproduces the painting exactly, except where the painting's
dark smudge around a glowing prop was intentionally removed.

Rebuild with `python scripts\build-home-rigs.py [ids]`; `--proof DIR` writes
elsewhere. The game and Motion Workbench share `HomeRigPaint.tsx` and the
`home-rig.ts` sampler. The original paintings remain the source for roster
portraits, combat and reward scenes.

## Runtime support

| Asset | Runtime source / purpose |
| --- | --- |
| Human combat motion | `painted-mesh.ts` / `HumanCombatArt.tsx`: exact selection textures, source-specific anatomy, weighted mesh and existing contact clocks |
| Authored Sage home acting | `SagePerformance.tsx` / `sage-performance.ts`: head/hand drawing swaps, independent forearm/coat/star, authored clips and lifecycle-safe interactions |
| Painted alpha coverage | `src/assets/painted-coverage.json`, generated from the six original PNG alpha channels; omits only empty grid cells |
| Combat VFX | Existing Skia paths, circles, gradients, blur, particles, trails and impacts |
| Signature KO | Source-local runtime shader in `signature-motion.ts`; original painted alpha, no substitute sprite or corpse pose |
| KO fragment anchors | `src/assets/brawler-fragments.json`, 32 opaque mesh vertices and exact source RGB per Brawler; generated by `scripts/build-brawler-fragments.py` |
| Arena/battle atmosphere | Built-in Skia fractal noise, radial gradients and bounded motes; shared UI-thread cosmetic clock, no new downloaded artwork or per-icon canvases |
| Battle environment | `assets/images/arenas/relay-fight-stage.jpg`, 1774 x 887; original painted shared-floor arena |
| Four chest families | `assets/images/chests/`, the eight original closed/open paintings used directly by the reference-matched ritual: Field, Arc, Overdrive, Sovereign |
| Chest ritual scene | Cutline graphite poster in the live app; `assets/images/arenas/relay-ritual.png` remains the archived exhibition vignette |
| Containment Break | `ChestBreach.tsx` / `chest-breach.ts`: original closed/open textures, baked depth-separated vapor, source-fitted rim occlusion and actual reward reveal on one finite stage canvas; no crystal or pre-open smoke |
| Duplicate Brawlers | `assets/images/fighters/duplicates/`, six grayscale derivatives with original dimensions and alpha; displayed at 24% opacity |
| Impact lettering | `assets/fonts/Bangers-Regular.ttf`, SIL OFL bundled alongside |
| World glyphs | 31 original 32-unit paths in `src/assets/world-icon-paths.ts`; 96px tintable PNGs under `assets/images/world-icons/`, generated with the installed CanvasKit tooling |
| Relay crests and devices | Eight topic insignia and six power devices, each with a colored mark, a dormant mark, and a separate illustrated field; see below |
| Utility glyphs | Existing Ionicons retained on legacy/development surfaces, not character substitutes |
| Barlow Condensed ExtraBold | `assets/fonts/BarlowCondensed-ExtraBold.ttf`, SIL OFL bundled alongside |
| Space Mono Regular | `assets/fonts/SpaceMono-Regular.ttf`, SIL OFL bundled alongside |
| Logo system | `assets/images/brand/brain-brawlers-{color,chalk,ink}.{svg,png}`; authored split-BB and outlined wordmark, 1100 x 350 |
| App icon | `assets/images/brand/brain-brawlers-icon.png`, 1024 x 1024 |
| Painterly key visual | `assets/images/brand/brawlers-key-visual.jpg`, 1672 x 940; original Brawler action composition |
| Browser graphics | Installed CanvasKit copied locally by `postinstall` into ignored `public/canvaskit.wasm` |

No runtime CDN, generated asset URLs, remote fonts, backend or image-generation
package is added. Native entry remains Expo Router; browser entry initializes
local CanvasKit before importing any Skia-dependent routes.

## Relay crests and devices

`assets/images/relay-units/` contains 42 original PNGs (about 396 KiB total). Each
set has a 112 x 112 enamel insignia, its unlit cast-metal counterpart and a
152 x 112 recessed field. Category motifs are a flask, match ball, stone
arch, clapper, ringed planet, circuit die, folded map and equalizer. Power
motifs are split gates, a chronocell, a recall spool, twin relays, a shield
iris and a momentum link. They read by silhouette before color.

Rebuild with `node scripts\build-relay-units.cjs`. The local
`src/assets/relay-units.ts` registry uses existing category and power IDs.
The field/mark layers do not own geometry or hit testing. Battle uses only
the mark, including the neutral version for spent devices. Approved dock
plates and ritual paintings still use their separate sources.
Six separate 280 x 280 schematic drawings reuse the same device geometry
at inspection scale in Armory. The compact tiles keep the smaller enamel art.

## Cutline, Career and battle artwork

`assets/images/relay-interface/cutline-*.png` contains three 640 x 760
original poster fields (graphite, signal red and paper) and two 400 x 180
dock faces using the existing angled silhouette. Run
`node scripts\build-relay-interface.cjs` to regenerate the five files. They
use a common diagonal motif and low-density drafting marks, not the
supplied reference graphics. Runtime controls use color and shape instead
of a stack of metallic textures.

`assets/images/relay-broadcast/` contains the original dossier foil,
deck face, key inlay, Nightchannel console glass and four Career insignia, each
in etched and earned forms. Only the insignia remain live. Rebuild the pack
with `node scripts\build-relay-broadcast.cjs` and the installed CanvasKit.

The Career dossier and archived rivals crop the actual bundled human-fighter
paintings. The question deck reuses the original monochrome category glyphs. These layers are
static and decorative, with no new render contexts or remote dependencies.
Milestone completion is determined by the saved record, not by the art.

The opt-in Overline sparring study pairs a 960 x 1024 far city,
256 x 256 eclipse and 1000 x 420 transparent near platform. These are original
procedural plates, rebuilt with `node scripts\build-overline-art.cjs`.
The existing combat canvas still owns the original painted Brawlers and
contact FX. The production battle painting is not replaced.

## Chest and containment sources

The containment pack under `assets/images/chests/containment/` contains one
1008 x 864 smoke atlas and four unchanged shell-alpha seam mattes. Its 36
frames store far density, near density and illumination in RGB; the shader
interpolates within each frame's bounds. The offline NumPy bake transports the
volume through three-axis flow and integrates light through the density.
`src/assets/containment.ts` supplies the local sources. Rebuild with
`python scripts\build-containment-art.py` using the existing NumPy/Pillow tools.
The atlas is about 3.32 MiB at four decoded bytes per pixel, not a native
GPU memory or frame-time measurement.

The current chest state images are transparent modern tech-shell designs:
Field 615 x 300, Arc 615 x 310, Overdrive 615 x 310, Sovereign 615 x 358.
Their prior strap/arch/royal-trim artwork is superseded. Brand assets rebuild
with `python scripts/build-brand-assets.py`; font outlines remain local.

Rebuild the ritual backdrop and grayscale paintings with
`node scripts/build-chest-ritual.cjs`. This derives the scene from the existing
Experience Board and preserves the original painted Brawler alpha; it adds no
new generated art or runtime graphics context.

The earlier 16 segmented chest layers, registry and
`scripts/build-chest-layers.py` are retained as a superseded study, not the live
opening renderer. The user-selected section 06 closed/open paintings and timing
are now the active visual contract.

## Retained historical resources

The previous raster fighters, Mystic Arena image, old vector `FighterRig`,
skeletal reference geometry and import script are retained as historical
resources. The active character renderers no longer draw the mascot-like rigs;
the reference action metadata still supplies cosmetic contact timing. The flat
human vector substitute is also retired from the active renderer. Earlier phase
screenshots and APKs are not evidence of this new artwork or fixed-page UX.

No changes to saved IDs, inventory, passives, damage, timers, progression,
capsule probabilities or duplicate conversion accompany the artwork change.
After editing a source Brawler painting, regenerate both painted coverage and
fragment anchors, then rebuild the portable study. The old fall sampler remains
historical reference math; live and native-preview presentations use vaporization.
See [art direction](ART_DIRECTION.md) and [the design system](VOLT_DESIGN_SYSTEM.md).
Native iOS/Android device acceptance remains open.
