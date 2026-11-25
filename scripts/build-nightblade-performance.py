"""Author Nightblade's source-registered plates and pack them for the Workbench."""

import argparse
import hashlib
import json
from pathlib import Path

import numpy as np
from PIL import Image, ImageChops, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "assets" / "images" / "fighters" / "human" / "shadow.png"
OUTPUT = ROOT / "assets" / "images" / "fighters" / "home" / "nightblade"
RATIO = 2
WIDTH, HEIGHT = 248, 483
ATLAS = (1280, 1280)
GREEN = (0, 255, 0)

JOINTS = {
    "neck": (103, 62),
    "scarf": (146, 81),
    "bracerElbow": (155, 150),
    "bracerWrist": (166, 209),
    "bracerContact": (176, 181),
    "checkingElbow": (44, 161),
    "checkingWrist": (20, 216),
    "thumbPad": (23, 236),
    "leftBoot": (42, 470),
    "rightBoot": (197, 471),
}

HEAD = [(48, 0), (142, 0), (140, 55), (125, 58), (116, 58), (109, 63),
        (101, 66), (91, 64), (82, 63), (75, 66), (65, 66), (52, 63)]
WRAP = [(56, 77), (76, 67), (92, 62), (102, 66), (114, 59), (144, 55),
        (147, 66), (153, 71), (154, 79), (143, 78), (128, 84), (111, 95),
        (90, 97), (64, 90), (62, 84)]
TAIL = [(143, 77), (154, 77), (247, 95), (248, 233), (220, 228), (194, 176),
        (183, 155), (180, 135), (168, 131), (159, 109), (150, 92)]
BRACER_ARM = [(140, 148), (174, 145), (194, 154), (197, 257), (158, 256),
              (153, 242), (151, 229), (151, 208), (148, 185), (139, 169)]
CHECK_ARM = [(29, 160), (52, 156), (55, 167), (49, 185), (40, 203), (36, 211),
             (34, 223), (31, 245), (28, 258), (0, 260), (0, 171)]
BRACER_HAND = [(146, 210), (180, 206), (188, 224), (179, 258), (146, 258)]
CHECK_HAND = [(7, 217), (30, 211), (32, 239), (34, 257), (2, 263), (0, 229)]
SHELL = [(162, 162), (170, 160), (197, 170), (196, 206), (169, 204), (163, 196)]

PLATE_BOX = {
    "base": (0, 0, WIDTH, HEIGHT), "wrap": (50, 47, 160, 105),
    "head": (43, 0, 145, 78), "tail": (137, 70, 248, 231),
    "bracerArm": (135, 139, 202, 221), "checkingArm": (2, 151, 62, 230),
    "shell": (151, 151, 200, 209), "bracerHand": (140, 200, 197, 259),
    "checkingHand": (0, 207, 58, 269),
}


def point(xy):
    return tuple(round(value * RATIO) for value in xy)


def polygon_mask(points, size):
    mask = Image.new("L", size)
    ImageDraw.Draw(mask).polygon([point(xy) for xy in points], fill=255)
    return mask


def crop_mask(image, mask):
    out = image.copy()
    out.putalpha(ImageChops.multiply(out.getchannel("A"), mask))
    return out


def paint(draw, polygon, color):
    draw.polygon([point(xy) for xy in polygon], fill=color)


def line(draw, points, color, width):
    draw.line([point(xy) for xy in points], fill=color, width=max(1, round(width * RATIO)), joint="curve")


def eye_state(neutral, state):
    image = neutral.copy()
    if state == "neutral":
        return image
    draw = ImageDraw.Draw(image)
    dark, light, warm = "#3b2629", "#deaf8d", "#b57b5f"
    eye = [(99, 37.4), (103, 35.5), (109.7, 35), (112.9, 38.6), (109.2, 41), (102.2, 41.3)]
    paint(draw, eye, warm)
    if state == "blink":
        paint(draw, [(100, 37.5), (105, 36.7), (112.6, 37.8), (109, 40.5), (102, 40.1)], light)
        line(draw, [(100.1, 38.2), (105.8, 39.8), (111.8, 37.9)], dark, 1.1)
        return image
    low = state in ("down", "track")
    paint(draw, [(101, 38), (105, 37 if not low else 38.2), (110, 37.6 if not low else 39),
                 (111.4, 38.8 if not low else 39.6), (108, 40.1), (104, 40)], "#b7a08f")
    iris_x, iris_y = {"down": (108.4, 39.3), "track": (104.8, 39.4),
                      "glance": (104.1, 38.7), "ready": (108.6, 38.4)}[state]
    draw.ellipse((*point((iris_x - 1.4, iris_y - 1.3)), *point((iris_x + 1.2, iris_y + 1.15))), fill="#392529")
    draw.point(point((iris_x - .2, iris_y - .45)), fill="#f0dcca")
    line(draw, [(100.3, 38.1), (104.8, 36.7 if not low else 38), (110, 36.9 if not low else 38.6), (112.1, 38.5 if not low else 39.5)], dark, 1)
    if state == "glance":
        line(draw, [(98.1, 54.4), (101.7, 55), (105.1, 54.05)], "#a25c51", .75)
    return image


def neck_parts(source):
    blank = Image.new("RGBA", source.size)
    head = crop_mask(source, polygon_mask(HEAD, source.size))
    wrap = crop_mask(source, polygon_mask(WRAP, source.size))
    tail = crop_mask(source, polygon_mask(TAIL, source.size))
    base = source.copy()
    base.putalpha(ImageChops.multiply(base.getchannel("A"),
        ImageChops.invert(polygon_mask(HEAD, source.size))))
    # The neck bridge belongs to the torso and extends under the skin-only head.
    bridge = blank.copy()
    brush = ImageDraw.Draw(bridge)
    paint(brush, [(86, 56), (102, 58), (115, 54), (118, 66), (111, 72), (89, 71), (82, 66)], "#39222c")
    paint(brush, [(95, 57), (106, 58), (114, 56), (116, 64), (107, 70), (94, 68), (90, 64)], "#9b5b49")
    paint(brush, [(106, 57), (113, 55), (114.5, 62), (107, 65), (102, 64)], "#bc7c5e")
    base.alpha_composite(bridge)
    # Match hidden tail roots to the scarf seam without leaving a duplicate tail in the base.
    base.putalpha(ImageChops.multiply(base.getchannel("A"), ImageChops.invert(polygon_mask(TAIL, source.size))))
    return head, wrap, tail, base


def arm_parts(source, base):
    arm_masks = [polygon_mask(points, source.size) for points in (BRACER_ARM, CHECK_ARM)]
    masks = [ImageChops.darker(polygon_mask(points, source.size), arm_masks[side])
             for points, side in ((BRACER_HAND, 0), (CHECK_HAND, 1), (SHELL, 0))]
    right, left = [crop_mask(source, mask) for mask in arm_masks]
    bracer_hand, checking_hand, shell = [crop_mask(source, mask) for mask in masks]
    right.putalpha(ImageChops.multiply(right.getchannel("A"), ImageChops.invert(ImageChops.lighter(masks[0], masks[2]))))
    left.putalpha(ImageChops.multiply(left.getchannel("A"), ImageChops.invert(masks[1])))
    base.putalpha(ImageChops.multiply(base.getchannel("A"),
        ImageChops.invert(ImageChops.lighter(arm_masks[0], arm_masks[1]))))
    # Repaint the inside of the sleeves so they stay joined through a turn.
    sockets = Image.new("RGBA", source.size)
    brush = ImageDraw.Draw(sockets)
    paint(brush, [(145, 143), (158, 141), (167, 147), (169, 154), (163, 159), (150, 158), (144, 153)], "#262128")
    paint(brush, [(146, 145), (158, 143), (158, 149), (150, 154), (145, 151)], "#453940")
    paint(brush, [(35, 155), (47, 152), (55, 158), (53, 165), (46, 169), (36, 164)], "#29202a")
    paint(brush, [(38, 156), (48, 154), (50, 158), (43, 164), (37, 162)], "#49323c")
    sockets.alpha_composite(base)
    base.paste(sockets)
    return right, left, bracer_hand, checking_hand, shell


# Source-side and checking-side drawings are authored independently in cuff coordinates.
FINGERS = {
    "bracerHand": {
        "roll": [[(3, 15), (5, 22), (2, 27)], [(7, 15), (11, 21), (8, 27)], [(10, 14), (15, 19), (13, 24)],
                 [(12, 13), (17, 16), (16, 20)], [(-3, 9), (-7, 13), (-5, 18)]],
        "present": [[(3, 16), (5, 24), (3, 31)], [(7, 15), (10, 23), (9, 31)], [(10, 14), (14, 22), (13, 29)],
                    [(13, 13), (16, 19), (16, 25)], [(-4, 9), (-8, 15), (-7, 21)]],
        "soften": [[(3, 16), (3, 23), (0, 28)], [(7, 15), (8, 22), (6, 28)], [(10, 14), (13, 21), (11, 26)],
                   [(13, 13), (16, 18), (15, 23)], [(-4, 9), (-7, 14), (-6, 19)]],
        "ready": [[(2, 14), (3, 19), (0, 22)], [(6, 14), (8, 19), (5, 23)], [(9, 13), (12, 18), (9, 22)],
                  [(12, 12), (15, 16), (13, 20)], [(-3, 8), (-6, 12), (-3, 16)]],
    },
    "checkingHand": {
        "approach": [[(-5, 15), (-7, 22), (-10, 26)], [(-2, 16), (-3, 24), (-6, 28)], [(2, 15), (1, 23), (-2, 27)],
                     [(5, 14), (5, 20), (3, 23)], [(5, 8), (8, 13), (7, 18)]],
        "contact": [[(-6, 15), (-9, 22), (-10, 27)], [(-2, 16), (-5, 24), (-6, 30)], [(2, 15), (-1, 24), (-2, 29)],
                    [(5, 14), (3, 22), (1, 25)], [(5, 8), (7, 13), (3, 20)]],
        "peel": [[(-5, 15), (-6, 21), (-10, 24)], [(-2, 16), (-3, 23), (-7, 26)], [(2, 15), (2, 23), (-2, 26)],
                 [(5, 14), (6, 20), (3, 22)], [(5, 8), (10, 12), (12, 15)]],
        "ready": [[(-5, 14), (-6, 19), (-9, 20)], [(-2, 15), (-2, 20), (-6, 22)], [(2, 15), (3, 19), (-2, 22)],
                  [(5, 14), (6, 16), (3, 19)], [(5, 7), (8, 10), (6, 14)]],
    },
}


def hands(source, side, state):
    image = Image.new("RGBA", source.size)
    draw = ImageDraw.Draw(image)
    left = side == "checkingHand"
    x, y = JOINTS["checkingWrist" if left else "bracerWrist"]

    def placed(points):
        return [(x + dx, y + dy) for dx, dy in points]

    for i, finger in enumerate(FINGERS[side][state]):
        rooted = placed(finger)
        last = rooted[-1]
        line(draw, rooted, "#201923", 5.2 if i == 4 else 4.6)
        line(draw, rooted[1:], "#a96150" if i < 4 else "#bc7960", 3.7)
        line(draw, [(rooted[1][0] - .25, rooted[1][1]), (last[0] - .25, last[1])], "#d99775", 1.25)
        draw.ellipse((*point((last[0] - 1.35, last[1] - 1.25)), *point((last[0] + 1.15, last[1] + 1.2))), fill="#b4755b")
    palm = [(-7, -3), (5, -5), (9, 3), (8, 12), (4, 19), (-5, 20), (-11, 15), (-10, 6)] if left else [
        (-8, -4), (7, -5), (11, 1), (13, 11), (10, 18), (3, 20), (-6, 17), (-9, 9)]
    paint(draw, placed(palm), "#221e29")
    paint(draw, placed([(-6, 1), (5, -2), (8, 6), (4, 13), (-4, 14), (-7, 8)]), "#37313a")
    paint(draw, placed([(-7, 5), (-3, 7), (-4, 15), (-8, 16), (-10, 13)]), "#442637")
    line(draw, placed([(-7, 1), (4, -1), (8, 4)]), "#835268", 1.2)
    line(draw, placed([(-6, 11), (0, 12), (6, 9)]), "#50424c", .9)
    # Keep the thumb tip in front of the glove at contact with the hardware.
    if left and state == "contact":
        line(draw, placed([(7, 12), (6, 16), (3, 20)]), "#bc7960", 3.2)
        line(draw, placed([(7, 13), (3, 20)]), "#e0a384", 1)
    return image


def scarf_shape(tail, state):
    if state == "rest":
        return tail
    # These painted folds retain the source root, gathering progressively toward the tip.
    pixels = np.asarray(tail)
    yy, xx = np.indices(pixels.shape[:2], dtype=np.float64) / RATIO
    span = np.clip((xx - 146) / 96, 0, 1)
    rise, reach = (12, 5) if state == "drag" else (-9, 7)
    sx = np.clip(np.rint((xx + span ** 2 * reach) * RATIO).astype(int), 0, pixels.shape[1] - 1)
    sy = np.clip(np.rint((yy + span ** 2 * rise) * RATIO).astype(int), 0, pixels.shape[0] - 1)
    return Image.fromarray(pixels[sy, sx].copy())


def green_plate(part, path):
    background = Image.new("RGBA", part.size, GREEN + (255,))
    background.alpha_composite(part)
    background.convert("RGB").save(path, optimize=True)
    alpha = np.asarray(part.getchannel("A"), dtype=np.float32)[:, :, None] / 255
    backing = np.asarray(background.convert("RGB"), dtype=np.float32)
    # The authored source matte protects semi-transparent ink and finger gaps.
    unkeyed = (backing - np.array(GREEN) * (1 - alpha)) / np.maximum(alpha, 1 / 255)
    # At low alpha, retain the authored edge color rather than amplify roundoff.
    rgb = np.where(alpha > .25, unkeyed, np.asarray(part)[:, :, :3])
    keyed = Image.fromarray(np.uint8(np.clip(np.rint(rgb), 0, 255)))
    keyed.putalpha(part.getchannel("A"))
    return keyed


def build(out, proof):
    source = Image.open(SOURCE).convert("RGBA")
    if source.size != (WIDTH, HEIGHT):
        raise ValueError(f"Unexpected Nightblade source size: {source.size}")
    source = source.resize(point(source.size), Image.Resampling.LANCZOS)
    head, wrap, tail, base = neck_parts(source)
    pieces = {"head-neutral": head, "head-down": eye_state(head, "down"),
              "wrap": wrap, "tail-rest": tail}
    order = ["tail-rest", "base", "head-neutral", "wrap"]
    if not proof:
        right, left, right_hand, left_hand, shell = arm_parts(source, base)
        pieces.update({"bracerArm": right, "checkingArm": left, "bracerHand-rest": right_hand,
                       "checkingHand-rest": left_hand, "shell": shell})
        pieces.update({f"head-{state}": eye_state(head, state) for state in ["blink", "glance", "track", "ready"]})
        for side, states in FINGERS.items():
            pieces.update({f"{side}-{state}": hands(source, side, state) for state in states})
        for state in ["drag", "follow"]:
            pieces[f"tail-{state}"] = scarf_shape(tail, state)
        order += ["bracerArm", "shell", "bracerHand-rest", "checkingArm", "checkingHand-rest"]
    pieces["base"] = base

    plate_dir = out / "plates"
    plate_dir.mkdir(parents=True, exist_ok=True)
    merged = Image.new("RGBA", source.size)
    atlas = Image.new("RGBA", ATLAS)
    parts = {}
    packed = []
    for key, image in pieces.items():
        box = PLATE_BOX[key.split("-")[0]]
        plate = image.crop(tuple(value * RATIO for value in box))
        keyed = green_plate(plate, plate_dir / f"{key}.png")
        bbox = keyed.getbbox()
        if bbox is None:
            raise ValueError(f"Empty attachment: {key}")
        sprite = keyed.crop(bbox)
        packed.append((key, box, keyed, bbox, sprite))
    gutter = 3
    x, y, row = gutter, gutter, 0
    for key, box, keyed, bbox, sprite in sorted(packed, key=lambda p: (-p[-1].height, p[0])):
        w, h = sprite.size
        if x + w + gutter > ATLAS[0]:
            x, y, row = gutter, y + row + gutter * 2, 0
        if y + h + gutter > ATLAS[1]:
            raise ValueError(f"Atlas overflow: {key}")
        # Extrude edge RGB in transparent gutters, but keep separate alpha silhouettes.
        data = np.asarray(sprite).copy()
        edged = np.pad(data, ((gutter, gutter), (gutter, gutter), (0, 0)), mode="edge")
        edged[:gutter, :, 3] = edged[-gutter:, :, 3] = 0
        edged[:, :gutter, 3] = edged[:, -gutter:, 3] = 0
        atlas.paste(Image.fromarray(edged), (x - gutter, y - gutter))
        parts[key] = {"rect": {"x": x, "y": y, "width": w, "height": h},
                      "position": {"x": box[0] + bbox[0] / RATIO, "y": box[1] + bbox[1] / RATIO},
                      "plate": {"x": box[0], "y": box[1], "width": keyed.width, "height": keyed.height},
                      "trim": {"x": bbox[0], "y": bbox[1]}}
        x, row = x + w + gutter * 2, max(row, h)
    for key in order:
        _, box, keyed, _, _ = next(p for p in packed if p[0] == key)
        merged.alpha_composite(keyed, point(box[:2]))
    atlas.save(out / "atlas.png", optimize=True)
    merged.save(out / "rest.png", optimize=True)
    manifest = {"atlasSha256": hashlib.sha256((out / "atlas.png").read_bytes()).hexdigest(),
                "sourceSha256": hashlib.sha256(SOURCE.read_bytes()).hexdigest(),
                "stage": {"width": WIDTH, "height": HEIGHT}, "width": ATLAS[0], "height": ATLAS[1],
                "pixelRatio": RATIO, "joints": {key: {"x": x, "y": y} for key, (x, y) in JOINTS.items()},
                "neutralOrder": order, "parts": parts}
    (out / "atlas.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf8")
    print(f"Built {'neck proof' if proof else 'Nightblade kit'}: {len(packed)} separate green plates, atlas and rest.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--proof-dir", type=Path, help="Build only the neck/scarf proof in a separate directory.")
    args = parser.parse_args()
    build(args.proof_dir or OUTPUT, proof=args.proof_dir is not None)
