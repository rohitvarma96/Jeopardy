"""Build the authored home rigs for Thorn Ranger, Iron Bastion, Ember Sentinel and Frost Warden.

Same family as build-nightblade-performance.py: every moving part is cut from the approved
painting at a fixed registration, so the rest pose reproduces the painting exactly. On top of
that pipeline this builder:

- paints hidden fill (underpaint) behind each jointed part from its surrounding paint, so the
  small authored rotations never open a gap or a flat patch at a seam;
- derives eyelid states (blink, narrowed) from the face's own skin and lash colours;
- keeps every hand and prop as painted pixels: there are no code-drawn hands. Acting comes
  from small joint rotations, prop motion and light, which the painting can actually support.

Outputs per Brawler, in assets/images/fighters/home/<id>/: atlas.png, atlas.json, rest.png.
Run: python scripts/build-home-rigs.py [--proof DIR]
"""

import argparse
import hashlib
import json
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

ROOT = Path(__file__).resolve().parents[1]
HUMAN = ROOT / "assets" / "images" / "fighters" / "human"
HOME = ROOT / "assets" / "images" / "fighters" / "home"
RATIO = 2
GUTTER = 3

# Coordinates are reference-painting pixels (origin top-left), measured from gridded zooms.
# `cut` is a polyline: the head is everything opaque inside `box` and above it.
# `underpaint` is the hidden fill depth behind a part, in reference px (0: floats over background).
RIGS = {
    "sylva": {
        "head": {"box": (55, 0, 166, 80), "cut": [(55, 72), (88, 70), (100, 66), (112, 70), (124, 74), (138, 73), (148, 68), (166, 66)],
                 "pivot": (126, 78), "underpaint": 3},
        "eyes": [(122.5, 45, 6.5, 2.2), (139.5, 46, 4.5, 2)],
        "arm": {"poly": [(176, 176), (178, 160), (186, 150), (190, 140), (184, 136), (188, 128), (196, 116), (205, 108), (218, 107),
                         (232, 113), (231, 128), (222, 140), (214, 152), (206, 161), (200, 173), (190, 181)],
                "pivot": (182, 174), "underpaint": 3},
        # The left edge follows the jacket's outline (x 176 at y 100 -> x 188 at y 120) without touching it.
        "prop": {"poly": [(181, 46), (258, 46), (258, 116), (232, 116), (226, 108), (214, 104), (204, 106), (196, 116),
                          (192, 124), (189, 120), (182, 98)],
                 "anchor": (207, 107), "underpaint": 0, "glow": (70, 175)},
        "cloth": [],
        "order": ["base", "head", "arm", "prop"],
    },
    "titan": {
        "head": {"box": (108, 0, 172, 64), "cut": [(108, 46), (118, 50), (128, 57), (140, 60), (152, 57), (162, 50), (172, 46)],
                 "pivot": (139, 64), "underpaint": 3},
        "eyes": [(141.5, 31, 5.5, 1.8), (155, 31.5, 3.2, 1.6)],
        "arm": {"poly": [(14, 178), (26, 170), (42, 166), (58, 170), (66, 182), (66, 205), (64, 230), (62, 250), (52, 259), (30, 259),
                         (20, 248), (14, 225), (12, 200)],
                "pivot": (38, 172), "underpaint": 4},
        "prop": {"poly": [(6, 262), (22, 250), (62, 250), (72, 260), (74, 296), (83, 304), (83, 352), (68, 371), (26, 375), (9, 354),
                          (5, 300)],
                 "anchor": (40, 252), "underpaint": 5},
        "cloth": [],
        "order": ["base", "head", "prop", "arm"],
    },
    "ember": {
        "head": {"box": (86, 0, 180, 72), "cut": [(86, 64), (100, 65), (115, 64), (125, 66), (140, 67), (155, 66), (166, 62), (180, 58)],
                 "pivot": (140, 72), "underpaint": 3},
        "eyes": [(137, 38.5, 5.2, 2), (153.5, 42, 4.2, 2)],
        # The orb's painted smudge around the lit fingers (max channel 19-48) leaves with the orb.
        "arm": {"poly": [(192, 150), (204, 146), (220, 146), (228, 138), (234, 130), (242, 125), (250, 127), (254, 134), (252, 148),
                         (245, 158), (236, 166), (222, 172), (206, 177), (195, 176)],
                "pivot": (197, 165), "underpaint": 3, "smudge": {"box": (224, 118, 258, 147), "range": (40, 75)}},
        # Clear of the jacket sleeve, whose outer edge reaches x ~207 below y 100.
        "prop": {"poly": [(206, 62), (290, 62), (290, 150), (256, 150), (254, 132), (244, 124), (232, 128), (226, 140), (220, 150),
                          (213, 150), (211, 100), (206, 90)],
                 "anchor": (242, 127), "underpaint": 0, "glow": (75, 185)},
        "cloth": [{"box": (160, 192, 214, 350), "pivot": (178, 198), "colour": "red"},
                  {"box": (84, 230, 128, 350), "pivot": (110, 205), "colour": "red"}],
        "order": ["cloth0", "cloth1", "base", "head", "arm", "prop"],
    },
    "frost": {
        "head": {"box": (76, 0, 148, 66), "cut": [(76, 54), (92, 56), (104, 60), (116, 62), (128, 60), (138, 56), (148, 54)],
                 "pivot": (114, 66), "underpaint": 3},
        "eyes": [(113.5, 36, 5.5, 1.8), (131.5, 36, 3.8, 1.7)],
        "arm": {"poly": [(166, 152), (184, 141), (204, 138), (222, 134), (242, 136), (248, 150), (243, 166), (224, 172), (208, 182),
                         (196, 193), (176, 193), (164, 181)],
                "pivot": (168, 172), "underpaint": 3, "smudge": {"box": (204, 128, 250, 145), "range": (45, 80)}},
        # Clear of the coat sleeve and its cyan trim: measured outer edge x 181-187 to y 140, 191-195 at y 144-148.
        "prop": {"poly": [(184, 66), (278, 66), (278, 150), (250, 150), (246, 140), (236, 134), (222, 132), (210, 136), (204, 140),
                          (199, 147), (197, 142), (194, 136), (194, 100), (186, 88)],
                 "anchor": (222, 136), "underpaint": 0, "glow": (70, 180)},
        "cloth": [],
        "order": ["base", "head", "arm", "prop"],
    },
}


def scaled(points):
    return [(x * RATIO, y * RATIO) for x, y in points]


def polygon_mask(shape, points):
    # Hard-edged split: both sides keep exact painted pixels, so the assembled rest is the painting.
    mask = Image.new("L", (shape[1], shape[0]), 0)
    ImageDraw.Draw(mask).polygon(scaled(points), fill=255)
    return np.asarray(mask) > 127


def box_mask(shape, box):
    mask = np.zeros(shape, bool)
    x0, y0, x1, y1 = (round(v * RATIO) for v in box)
    mask[y0:y1, x0:x1] = True
    return mask


def above_line(shape, line):
    columns = np.arange(shape[1]) / RATIO
    cut = np.interp(columns, [p[0] for p in line], [p[1] for p in line]) * RATIO
    return np.arange(shape[0])[:, None] < cut[None, :]


def largest_component(mask):
    labels, count = ndimage.label(mask)
    if count <= 1:
        return mask
    sizes = ndimage.sum(mask, labels, range(1, count + 1))
    return labels == (int(np.argmax(sizes)) + 1)


def colour_mask(rgba, rule):
    r, g, b = (rgba[..., i].astype(np.float32) for i in range(3))
    if rule == "red":  # crimson cloth, not the orange trims (g/r > .45) or black pants
        return (r >= 70) & (g <= .45 * r) & (b <= .55 * r)
    raise ValueError(rule)


def luminance_key(rgba, region, span):
    """Inside `region`, fade pixels to transparent as their brightest channel drops from span[1] to span[0]."""
    low, high = span
    out = rgba.copy()
    bright = rgba[..., :3].max(axis=2).astype(np.float32)
    keep = np.where(region, np.clip((bright - low) / (high - low), 0, 1), 1)
    out[..., 3] = np.uint8(np.rint(rgba[..., 3] * keep))
    return out


def underpaint(rgba, region, depth):
    """Grow the surrounding paint into `region` by `depth` reference px (hidden under the part at rest)."""
    image = rgba.astype(np.float32)
    for _ in range(round(depth * RATIO)):
        solid = image[..., 3] > 0
        hole = region & ~solid
        if not hole.any():
            break
        padded = np.pad(image, ((1, 1), (1, 1), (0, 0)))
        weight = np.pad(solid, 1).astype(np.float32)
        total = np.zeros(image.shape[:2] + (3,), np.float32)
        count = np.zeros(image.shape[:2], np.float32)
        h, w = image.shape[:2]
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                if dy == dx == 0:
                    continue
                near = weight[1 + dy:1 + dy + h, 1 + dx:1 + dx + w]
                total += padded[1 + dy:1 + dy + h, 1 + dx:1 + dx + w, :3] * near[..., None]
                count += near
        grow = hole & (count > 0)
        image[grow, :3] = total[grow] / count[grow, None]
        image[grow, 3] = 255
    return np.uint8(np.clip(np.rint(image), 0, 255))


def lids(head, eyes, state):
    """Paint eyelids from the face's own colours: `blink` closes, `narrow` lowers the upper lid."""
    out = head.astype(np.float32)
    h, w = out.shape[:2]
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    for cx, cy, rx, ry in eyes:
        cx, cy, rx, ry = cx * RATIO, cy * RATIO, rx * RATIO, ry * RATIO
        # Lid skin: a ring around the eye, keeping mid-bright pixels (not brow, lash, hair or highlights).
        ring = np.sqrt(((xx - cx) / (rx + 1.5 * RATIO)) ** 2 + ((yy - cy) / (ry + 1.5 * RATIO)) ** 2)
        band = (ring >= 1) & (ring <= 1.6) & (out[..., 3] > 200)
        colours = out[band][:, :3]
        light = colours.mean(1)
        skin = np.median(colours[(light >= np.percentile(light, 50)) & (light <= np.percentile(light, 88))], 0)
        inside = (((xx - cx) / rx) ** 2 + ((yy - cy) / ry) ** 2 <= 1) & (out[..., 3] > 200)
        eye = out[inside][:, :3]
        lash = np.median(eye[eye.mean(1) <= np.percentile(eye.mean(1), 10)], 0) * .9
        u = np.clip((xx - cx) / rx, -1, 1)
        if state == "blink":  # closed: the lash line becomes a downward arc low in the eye
            edge = cy + .25 * ry + .45 * ry * (1 - u ** 2)
            thickness = .95 * RATIO
        else:  # narrowed: the upper lid comes down over the top third of the eye
            edge = cy - .2 * ry + .18 * ry * (1 - u ** 2)
            thickness = .8 * RATIO
        # Cover the eye and its original lash outline, soft at the rim, only above the new lid edge.
        ellipse = np.sqrt(((xx - cx) / (rx + .7 * RATIO)) ** 2 + ((yy - cy) / (ry + .75 * RATIO)) ** 2)
        cover = np.clip((1 - ellipse) * (ry + RATIO) + .5, 0, 1) * np.clip(edge - yy + .5, 0, 1) * (out[..., 3] / 255)
        shade = np.clip((yy - (cy - ry - RATIO)) / (edge - (cy - ry - RATIO) + 1e-3), 0, 1)[..., None]
        lid = skin * (1.03 - .17 * shade)  # a little light on the lid, darker into the lash line
        out[..., :3] = out[..., :3] * (1 - cover[..., None]) + lid * cover[..., None]
        if state == "blink":  # a faint crease gives the closed lid volume
            crease = np.clip(.45 * RATIO - np.abs(yy - (edge - 1.5 * RATIO)), 0, 1) * (1 - np.abs(u) ** 2) * .28
            out[..., :3] = out[..., :3] * (1 - crease[..., None]) + skin * .8 * crease[..., None]
        width = thickness * (1 - np.abs(u) ** 3)
        line = np.clip(width / 2 - np.abs(yy - edge) + .5, 0, 1) * (np.abs(xx - cx) <= rx) * .95
        out[..., :3] = out[..., :3] * (1 - line[..., None]) + lash * line[..., None]
    return np.uint8(np.clip(np.rint(out), 0, 255))


def build_parts(rig, source):
    shape = source.shape[:2]
    solid = source[..., 3] > 0
    masks, joints, pieces = {}, {}, {}
    prop = rig["prop"]
    masks["prop"] = (polygon_mask(shape, prop["poly"]) if "poly" in prop else box_mask(shape, prop["box"])) & solid
    masks["arm"] = polygon_mask(shape, rig["arm"]["poly"]) & solid & ~masks["prop"]
    if "poly" in prop:  # a held prop: the gripping hand stays on the arm
        masks["prop"] &= ~masks["arm"]
    head = rig["head"]
    masks["head"] = box_mask(shape, head["box"]) & above_line(shape, head["cut"]) & solid & ~masks["arm"] & ~masks["prop"]
    for i, cloth in enumerate(rig["cloth"]):
        found = box_mask(shape, cloth["box"]) & colour_mask(source, cloth["colour"]) & solid
        masks[f"cloth{i}"] = largest_component(ndimage.binary_closing(found, iterations=1) & solid)
        joints[f"cloth{i}"] = cloth["pivot"]
    joints.update(head=head["pivot"], arm=rig["arm"]["pivot"], prop=prop["anchor"])

    base = source.copy()
    for mask in masks.values():
        base[mask] = 0
    # Hidden fill only inside the opaque interior: soft outline pixels stay soft in the poster.
    interior = source[..., 3] == 255
    for name, depth in (("head", head["underpaint"]), ("arm", rig["arm"]["underpaint"]), ("prop", prop["underpaint"])):
        if depth:
            base = underpaint(base, masks[name] & interior, depth)
    for name, mask in masks.items():
        part = np.zeros_like(source)
        part[mask] = source[mask]
        pieces[name] = part
    if "glow" in prop:
        # A light-made prop keeps only its light: the painting's dark smudge behind it becomes
        # transparent, and the runtime adds a real glow instead.
        pieces["prop"] = luminance_key(pieces["prop"], np.ones(shape, bool), prop["glow"])
    if "smudge" in rig["arm"]:
        smudge = rig["arm"]["smudge"]
        pieces["arm"] = luminance_key(pieces["arm"], box_mask(shape, smudge["box"]), smudge["range"])
    pieces["base"] = base
    pieces["head-neutral"] = pieces.pop("head")
    pieces["head-blink"] = lids(pieces["head-neutral"], rig["eyes"], "blink")
    pieces["head-narrow"] = lids(pieces["head-neutral"], rig["eyes"], "narrow")
    return pieces, joints, masks


def pack(pieces, side):
    atlas = Image.new("RGBA", (side, side))
    parts = {}
    trimmed = []
    for key, array in pieces.items():
        image = Image.fromarray(array)
        bbox = image.getbbox()
        if bbox is None:
            raise ValueError(f"Empty part: {key}")
        trimmed.append((key, bbox, image.crop(bbox)))
    x, y, row = GUTTER, GUTTER, 0
    for key, bbox, sprite in sorted(trimmed, key=lambda p: (-p[2].height, p[0])):
        w, h = sprite.size
        if x + w + GUTTER > side:
            x, y, row = GUTTER, y + row + GUTTER * 2, 0
        if y + h + GUTTER > side:
            return None
        # Extrude edge colour into the transparent gutter so linear filtering never pulls in black.
        data = np.asarray(sprite).copy()
        edged = np.pad(data, ((GUTTER, GUTTER), (GUTTER, GUTTER), (0, 0)), mode="edge")
        edged[:GUTTER, :, 3] = edged[-GUTTER:, :, 3] = 0
        edged[:, :GUTTER, 3] = edged[:, -GUTTER:, 3] = 0
        atlas.paste(Image.fromarray(edged), (x - GUTTER, y - GUTTER))
        parts[key] = {"rect": {"x": x, "y": y, "width": w, "height": h},
                      "position": {"x": bbox[0] / RATIO, "y": bbox[1] / RATIO}}
        x, row = x + w + GUTTER * 2, max(row, h)
    return atlas, parts


def bounds(mask):
    ys, xs = np.nonzero(mask)
    return {"x": float(xs.min() / RATIO), "y": float(ys.min() / RATIO),
            "width": float((xs.max() - xs.min() + 1) / RATIO), "height": float((ys.max() - ys.min() + 1) / RATIO)}


def build(fighter, rig, out_dir):
    path = HUMAN / f"{fighter}.png"
    painting = Image.open(path).convert("RGBA")
    stage = painting.size
    source = np.asarray(painting.resize((stage[0] * RATIO, stage[1] * RATIO), Image.Resampling.LANCZOS)).copy()
    pieces, joints, masks = build_parts(rig, source)
    for side in (1024, 1280, 1536):
        packed = pack(pieces, side)
        if packed:
            break
    else:
        raise ValueError(f"{fighter}: parts do not fit a 1536 atlas")
    atlas, parts = packed
    out_dir.mkdir(parents=True, exist_ok=True)
    atlas.save(out_dir / "atlas.png", optimize=True)
    # The poster is the assembled rest pose from the same parts and order the player draws.
    rest = Image.new("RGBA", (stage[0] * RATIO, stage[1] * RATIO))
    for layer in rig["order"]:
        key = "head-neutral" if layer == "head" else layer
        rest.alpha_composite(Image.fromarray(pieces[key]))
    rest.save(out_dir / "rest.png", optimize=True)
    manifest = {
        "id": fighter,
        "source": f"assets/images/fighters/human/{fighter}.png",
        "sourceSha256": hashlib.sha256(path.read_bytes()).hexdigest(),
        "atlasSha256": hashlib.sha256((out_dir / "atlas.png").read_bytes()).hexdigest(),
        "stage": {"width": stage[0], "height": stage[1]},
        "width": side, "height": side, "pixelRatio": RATIO,
        "joints": {key: {"x": x, "y": y} for key, (x, y) in joints.items()},
        "order": rig["order"],
        "propBounds": bounds(masks["prop"]),
        "headBounds": bounds(masks["head"]),
        "parts": parts,
    }
    (out_dir / "atlas.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf8")
    # Everything but a glow-keyed prop must reproduce the painting exactly.
    assembled = np.asarray(rest).astype(int)
    exact = ~masks["prop"] if "glow" in rig["prop"] else np.ones(masks["prop"].shape, bool)
    if "smudge" in rig["arm"]:
        exact &= ~(masks["arm"] & box_mask(masks["arm"].shape, rig["arm"]["smudge"]["box"]))
    alpha_error = np.abs(assembled[..., 3] - source[..., 3].astype(int))[exact].max()
    opaque = (source[..., 3] == 255) & exact
    colour_error = np.abs(assembled[..., :3] - source[..., :3].astype(int))[opaque].max()
    print(f"{fighter}: {len(parts)} parts in a {side}x{side} atlas ({side * side * 4 / 2**20:.2f} MiB decoded); "
          f"rest vs painting: alpha error {alpha_error}, opaque colour error {colour_error}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--proof", type=Path, help="Write to this directory instead of the game assets.")
    parser.add_argument("fighters", nargs="*", default=list(RIGS))
    args = parser.parse_args()
    for fighter in args.fighters:
        build(fighter, RIGS[fighter], (args.proof / fighter) if args.proof else HOME / fighter)
