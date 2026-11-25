# Brawler puppet sheets: image prompts

Astral Sage's home animation is built from one painted "puppet sheet":
[sage-source.png](../assets/images/fighters/home/sage-source.png). The code cuts
it into parts and swaps or rotates them to act. The other five Brawlers each
need a sheet with the **same layout**. Generate them with the same image AI
used for the original paintings. Once a sheet is saved in the repo, the builder
wires it into the game.

> **Nightblade does not use this sheet.** Since 2026-11-24 she follows the gated
> plate-by-plate chain in [BRAWLER_PERFORMANCE_CHAIN.md](BRAWLER_PERFORMANCE_CHAIN.md),
> starting from [nightblade/01-contract.md](nightblade/01-contract.md). That chain
> is the intended route for the other four as well, once Nightblade's run is accepted.

## How to make one sheet

1. Open the image tool and attach **two reference images**:
   - the Brawler's current painting, from `assets/images/fighters/human/<id>.png`
   - Sage's sheet, `assets/images/fighters/home/sage-source.png` (layout reference only)
2. Paste the Brawler's prompt below, unchanged.
3. Check the result against the checklist at the bottom. Regenerate if it fails.
4. Save it as `assets/images/fighters/home/<id>-source.png`.

| Brawler | Painting to attach | Save sheet as | Background |
| --- | --- | --- | --- |
| ~~Nightblade~~ | replaced: see the note above | n/a | n/a |
| Thorn Ranger | `human/sylva.png` | `home/sylva-source.png` | **magenta `#FF00FF`** (her outfit is green) |
| Iron Bastion | `human/titan.png` | `home/titan-source.png` | green `#00FF00` |
| Ember Sentinel | `human/ember.png` | `home/ember-source.png` | green `#00FF00` |
| Frost Warden | `human/frost.png` | `home/frost-source.png` | green `#00FF00` |

Start with **one** Brawler. That proves the pipeline before you spend time on all five.

## Sheet layout (same for every Brawler)

```
+-----------+-------------+-------------+-------------+
|           |  HEAD 1     |  HEAD 2     |  HEAD 3     |
|           |  neutral    |  looks at   |  acknowledge|
|   BODY    |             |  prop       |             |
|  headless,+-------------+-------------+-------------+
|  prop arm |  HEAD 4     |  HEAD 5     |  HEAD 6     |
|  cut at   |  blink      |  glance at  |  ready      |
|  elbow    |             |  viewer     |             |
|           +-------------+-------------+-------------+
|           |  FOREARM 1  |  FOREARM 2  |  FOREARM 3  |
|           |  rest       |  focus grip |  release    |
|           +-------------+-------------+-------------+
|           |  CLOTH A    |  CLOTH B    |  PROP       |
+-----------+-------------+-------------+-------------+
```

---

## Nightblade (`shadow`): replaced, do not use

Kept for history only. This prompt asks for a floating crescent emblem (a new
prop), forearms for one arm only and a two-finger flick. The
[01 contract](nightblade/01-contract.md) rules all three out.

```text
Create a single square 1:1 character animation puppet sheet of the woman in the
first attached painting ("Nightblade"). Match her exactly: same face, short black
asymmetric bob falling over one eye, crimson scarf, black cropped jacket with
crimson panels, glowing red crescent-ring bracers on both forearms, black cargo
pants, black combat boots. Same painterly cel-shaded style as the painting:
crisp dark linework, angular painted shadow planes, red/violet rim light.

Use the second attached image ONLY as a layout reference. Do not copy that
character.

Background: one flat, pure chroma green (#00FF00) everywhere. No shadows, no
gradient, no floor, no text, no labels. Nothing in the character may be green.
Every part is separate, with clear green space around it. Nothing touches or
overlaps.

Layout:
- LEFT THIRD: her full body standing exactly as in the painting, but with the
  HEAD REMOVED just above the collar/scarf knot, and her RIGHT-SIDE-OF-IMAGE ARM
  removed at the elbow, showing a clean empty sleeve end. Keep the other arm.
  Keep the scarf knot on the body; remove the long loose scarf tail.
- TOP RIGHT, two rows of three: six separate head-and-neck drawings of the same
  face, identical size and 3/4 angle, cut cleanly at the neck:
  row 1: (1) neutral cool stare, (2) eyes looking down at her own wrist bracer,
  (3) a slight one-sided smirk, chin lifted;
  row 2: (4) eyes closed in a blink, (5) eyes cut sharply toward the viewer,
  (6) ready: eyes narrowed, jaw set, head turned slightly toward the right.
- THIRD ROW: three separate forearms (elbow to fingertips, with the sleeve and the
  glowing crescent bracer), same scale as the body:
  (1) relaxed hand hanging loose, (2) wrist turned up so the bracer catches the
  light, hand in a tight fist, (3) a crisp two-finger flick forward.
- BOTTOM ROW: (A) the long crimson scarf tail hanging straight, (B) the same scarf
  tail blown slightly to the right, (C) the glowing red crescent ring by itself,
  as a light emblem.
```

## Thorn Ranger (`sylva`)

```text
Create a single square 1:1 character animation puppet sheet of the woman in the
first attached painting ("Thorn Ranger"). Match her exactly: same face, curly
brown hair in a high ponytail, olive technical cropped jacket with bright green
accents, white top, chest strap, olive cargo pants with knee pads, green-trimmed
boots, handheld botanical scanner that projects a glowing green leaf hologram.
Same painterly cel-shaded style as the painting: crisp dark linework, angular
painted shadow planes, warm rim light.

Use the second attached image ONLY as a layout reference. Do not copy that
character.

Background: one flat, pure MAGENTA (#FF00FF) everywhere. No shadows, no gradient,
no floor, no text, no labels. Nothing in the character may be magenta or pink.
Every part is separate, with clear magenta space around it. Nothing touches or
overlaps.

Layout:
- LEFT THIRD: her full body standing exactly as in the painting, but with the
  HEAD (including the ponytail) REMOVED just above the jacket collar, and her
  RIGHT-SIDE-OF-IMAGE ARM (the one holding the scanner) removed at the elbow,
  showing a clean empty sleeve end. Keep the other arm.
- TOP RIGHT, two rows of three: six separate head-and-neck drawings of the same
  face and ponytail, identical size and 3/4 angle, cut cleanly at the neck:
  row 1: (1) neutral, relaxed, (2) eyes down studying the scanner, curious,
  (3) a small curious half-smile, head tilted;
  row 2: (4) eyes closed in a blink, (5) eyes glancing toward the viewer,
  (6) ready: focused, eyebrows set, looking slightly right.
- THIRD ROW: three separate forearms (elbow to fingertips, olive sleeve), each
  holding the same small handheld scanner, same scale as the body:
  (1) scanner held loosely at chest height, (2) scanner raised and turned to
  study it, thumb on the button, (3) arm extended, scanner pointed forward.
- BOTTOM ROW: (A) leave empty magenta, (B) leave empty magenta, (C) the glowing
  green leaf hologram by itself.
```

## Iron Bastion (`titan`)

```text
Create a single square 1:1 character animation puppet sheet of the man in the
first attached painting ("Iron Bastion"). Match him exactly: same face, short
braided hair, beard, broad shoulders, long ivory utility coat with black and gold
trim, black shirt, gold belt buckle, black gloves and boots, rectangular
gold-framed amber energy shield. Same painterly cel-shaded style as the painting:
crisp dark linework, angular painted shadow planes, warm rim light.

Use the second attached image ONLY as a layout reference. Do not copy that
character.

Background: one flat, pure chroma green (#00FF00) everywhere. No shadows, no
gradient, no floor, no text, no labels. Nothing in the character may be green.
Every part is separate, with clear green space around it. Nothing touches or
overlaps.

Layout:
- LEFT THIRD: his full body standing exactly as in the painting, but with the
  HEAD REMOVED just above the coat collar, his LEFT-SIDE-OF-IMAGE ARM (the
  shield arm) removed at the elbow, showing a clean empty sleeve end, and the
  long rear coat tail removed. Keep the other arm.
- TOP RIGHT, two rows of three: six separate head-and-neck drawings of the same
  face, identical size and 3/4 angle, cut cleanly at the neck:
  row 1: (1) neutral, calm and steady, (2) eyes down toward the shield at his
  hip, (3) a small reassuring nod with a slight smile;
  row 2: (4) eyes closed in a blink, (5) eyes toward the viewer, (6) ready:
  brows lowered, jaw set, looking slightly left.
- THIRD ROW: three separate forearms (elbow to fingertips, ivory sleeve, black
  glove), same scale as the body:
  (1) hand gripping a shield handle, hanging low, (2) hand gripping the handle,
  rotated and lifted as if raising the shield, (3) open flat palm held out
  steady.
- BOTTOM ROW: (A) the long ivory rear coat tail hanging straight, (B) the same
  coat tail swung slightly outward, (C) the gold-framed amber energy shield by
  itself, facing the viewer.
```

## Ember Sentinel (`ember`)

```text
Create a single square 1:1 character animation puppet sheet of the woman in the
first attached painting ("Ember Sentinel"). Match her exactly: same face, short
wavy copper-red hair, orange cropped utility jacket with high collar, white crop
top, black choker, dark cargo pants with orange trim, long red rear coat tails,
orange-trimmed boots, glowing amber light orb. Same painterly cel-shaded style as
the painting: crisp dark linework, angular painted shadow planes, warm amber rim
light.

Use the second attached image ONLY as a layout reference. Do not copy that
character.

Background: one flat, pure chroma green (#00FF00) everywhere. No shadows, no
gradient, no floor, no text, no labels. Nothing in the character may be green.
Every part is separate, with clear green space around it. Nothing touches or
overlaps.

Layout:
- LEFT THIRD: her full body standing exactly as in the painting, but with the
  HEAD REMOVED just above the jacket collar, her RIGHT-SIDE-OF-IMAGE ARM (the
  orb arm) removed at the elbow, showing a clean empty sleeve end, and the long
  red rear coat tails removed. Keep the hand-on-hip arm.
- TOP RIGHT, two rows of three: six separate head-and-neck drawings of the same
  face, identical size and 3/4 angle, cut cleanly at the neck:
  row 1: (1) neutral, confident, (2) eyes on the glowing orb in her hand,
  (3) a confident grin;
  row 2: (4) eyes closed in a blink, (5) eyes toward the viewer, (6) ready:
  intense, eyes narrowed, looking slightly right.
- THIRD ROW: three separate forearms (elbow to fingertips, orange sleeve), same
  scale as the body, with NO orb drawn:
  (1) open palm facing up, cradling, (2) fingers curling inward, compressing,
  (3) fingers flicked open forward, releasing.
- BOTTOM ROW: (A) the long red rear coat tails hanging straight, (B) the same
  tails blown slightly outward, (C) the glowing amber light orb by itself.
```

## Frost Warden (`frost`)

```text
Create a single square 1:1 character animation puppet sheet of the man in the
first attached painting ("Frost Warden"). Match him exactly: same face, swept-back
dark hair with a silver streak, long blue-gray coat with cyan trim, dark navy
turtleneck, black trousers, black boots with cyan accents, a cyan holographic
wrist device that projects a glowing data hologram. Same painterly cel-shaded
style as the painting: crisp dark linework, angular painted shadow planes, cool
cyan rim light.

Use the second attached image ONLY as a layout reference. Do not copy that
character.

Background: one flat, pure chroma green (#00FF00) everywhere. No shadows, no
gradient, no floor, no text, no labels. Nothing in the character may be green.
Every part is separate, with clear green space around it. Nothing touches or
overlaps.

Layout:
- LEFT THIRD: his full body standing exactly as in the painting, but with the
  HEAD REMOVED just above the turtleneck, his RIGHT-SIDE-OF-IMAGE ARM (the
  hologram arm) removed at the elbow, showing a clean empty sleeve end, and the
  long lower coat tail removed. Keep the hand-in-pocket arm.
- TOP RIGHT, two rows of three: six separate head-and-neck drawings of the same
  face, identical size and 3/4 angle, cut cleanly at the neck:
  row 1: (1) neutral, measured, (2) eyes on the hologram above his hand,
  analytical, (3) a slight knowing nod;
  row 2: (4) eyes closed in a blink, (5) eyes toward the viewer, (6) ready:
  cold focus, looking slightly right.
- THIRD ROW: three separate forearms (elbow to fingertips, blue-gray sleeve with
  the cyan wrist device), same scale as the body, with NO hologram drawn:
  (1) open palm facing up, presenting, (2) two fingers raised, drawing a line in
  the air, (3) flat palm held level, settling.
- BOTTOM ROW: (A) the long lower coat tail hanging straight, (B) the same coat
  tail swung slightly outward, (C) the glowing cyan data hologram by itself.
```

---

## Check the result before saving

- [ ] Square image, background a single flat colour (green, or magenta for Thorn Ranger).
- [ ] All six heads are the **same person**, same size and same angle. Only the eyes, brows and mouth change.
- [ ] Each head is cut at the neck. The collar stays on the body.
- [ ] The body has one arm ending in an **empty sleeve** at the elbow.
- [ ] The three forearms have the same sleeve as that empty end, at the same scale.
- [ ] No part touches another; there is background colour all around every part.
- [ ] No background colour (green or magenta) appears anywhere on the character.
- [ ] No text, labels, grid lines, shadows or floor.

If one head drifts (a different face, hairstyle or angle), regenerate. The
animation swaps heads instantly, so a mismatch shows as a face that changes.

## A brand-new Brawler instead

1. First generate the **selection painting**: one full-body figure, standing in a
   3/4 pose, about 1:1.8 tall, on a plain background, in the same style as the
   other six. It becomes `assets/images/fighters/human/<new-id>.png`.
2. Then make its puppet sheet with a prompt in the same format as above.
3. Give the builder its name, role, one-line identity, prop and passive. Wiring a
   new Brawler also touches the roster, collection, combat rig coverage and
   tests. That is builder work, not art work.
