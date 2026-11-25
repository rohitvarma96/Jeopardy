"""Step 01 evidence for Nightblade's home performance: reference landmarks and reach budget.

Measures the approved identity painting (assets/images/fighters/human/shadow.png),
writes docs/nightblade/01-landmarks.json and a guide overlay drawn on the planned
1024 x 1536 master plate canvas. The overlay is a separate guide image: never a paint
master and never on #00FF00.

Each landmark carries its method:
  computed  - derived from pixels by this script, reproducible exactly
  hand-read - read by eye from gridded 5-8x zooms of the painting, +/-3 reference px
These are planning coordinates. Production sockets, masks and contact markers are
measured on the approved plates at steps 03/04 (MEASURE_AT_ASSEMBLY).

Run: python scripts/nightblade-01-landmarks.py
"""

import hashlib
import json
import math
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
REFERENCE = ROOT / "assets" / "images" / "fighters" / "human" / "shadow.png"
PIPELINE_REFERENCE = ROOT / "assets" / "images" / "fighters" / "home" / "sage-source.png"
OUT_DIR = ROOT / "docs" / "nightblade"

# Planned spaces (see 01-contract.md section 4). Ratios are exact: plate = 3 x ref, rig = 2 x ref.
REF_ANCHOR = (124, 477)       # reference figure centre-x, sole line
CANVAS = (1024, 1536)
CANVAS_ANCHOR = (512, 1480)
RIG = (560, 1000)
RIG_ANCHOR = (280, 992)


def to_canvas(p):
    return (3 * (p[0] - REF_ANCHOR[0]) + CANVAS_ANCHOR[0], 3 * (p[1] - REF_ANCHOR[1]) + CANVAS_ANCHOR[1])


def to_rig(p):
    return (2 * (p[0] - REF_ANCHOR[0]) + RIG_ANCHOR[0], 2 * (p[1] - REF_ANCHOR[1]) + RIG_ANCHOR[1])


# Read by eye from gridded zooms. Screen sides are as viewed; she faces the viewer,
# so screen-right is her anatomical LEFT.
HAND_READ = {
    "hairTop": (100, 5),
    "visibleEye_anatLeft": (108, 39),
    "ear_anatLeft": (121, 41),
    "jawAngle_anatLeft": (118, 52),
    "neckRootPivot_planned": (110, 76),
    "napeEntry_planned": (126, 60),
    "scarfTailRoot_planned": (160, 78),
    "checkingShoulder_anatRight": (62, 102),
    "checkingElbow_anatRight": (45, 160),
    "checkingWrist_anatRight": (21, 210),
    "checkingThumbPad_anatRight": (23, 240),
    "bracerElbow_anatLeft": (158, 158),
    "bracerWrist_anatLeft": (168, 210),
    "bracerShellDistalRim_anatLeft": (166, 203),
    "beltBuckle": (82, 166),
}


def sha256(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def measure(image):
    px = image.load()
    w, h = image.size

    def region(box, pred):
        x0, y0, x1, y1 = box
        pts = [(x, y) for y in range(y0, y1) for x in range(x0, x1) if px[x, y][3] > 200 and pred(px[x, y])]
        xs, ys = [p[0] for p in pts], [p[1] for p in pts]
        return {
            "count": len(pts),
            "bbox": [min(xs), min(ys), max(xs), max(ys)],
            "centroid": [round(sum(xs) / len(xs), 1), round(sum(ys) / len(ys), 1)],
        }

    glow_core = lambda c: c[0] > 220 and c[2] >= c[1] and c[2] > 150  # white/pink core; excludes skin (b < g)
    skin = lambda c: c[0] > 170 and 110 < c[1] < 200 and 80 < c[2] < 170 and c[0] - c[2] > 50
    crimson = lambda c: c[0] > 120 and c[1] < 70 and c[2] < 90 and c[0] - c[1] > 80

    def lowest(x0, x1):
        best = None
        for x in range(x0, x1):
            for y in range(h - 1, 0, -1):
                if px[x, y][3] > 128:
                    if best is None or y > best[1]:
                        best = (x, y)
                    break
        return best

    def sole_span(x0, x1, depth=8):
        _, low = lowest(x0, x1)
        cols = [x for x in range(x0, x1) if any(px[x, y][3] > 128 for y in range(low - depth, low + 1))]
        return [min(cols), max(cols)], low

    chin = max(((x, max(y for y in range(40, 72) if px[x, y][3] > 200 and skin(px[x, y])))
                for x in range(94, 112)), key=lambda p: p[1])
    scarf_top = {x: next(y for y in range(60, 80) if px[x, y][3] > 200 and crimson(px[x, y])) for x in (96, 100, 104, 108)}
    left_span, left_low = sole_span(0, 124)
    right_span, right_low = sole_span(124, w)
    return {
        "size": [w, h],
        "figureBBox": list(image.getbbox()),
        "crescentCore_anatRight": region((5, 160, 50, 210), glow_core),
        "crescentCore_anatLeft": region((150, 160, 190, 210), glow_core),
        "faceSkin": region((80, 15, 130, 70), skin),
        "midriffSkin": region((60, 145, 120, 165), skin),
        "scarfWrapCrimson": region((55, 55, 150, 105), crimson),
        "scarfTailCrimson": region((175, 40, 248, 250), crimson),
        "chinLowest": list(chin),
        "scarfTopUnderChin": scarf_top,
        "sole_anatRight_screenLeft": {"lowest": list(lowest(0, 124)), "span": left_span, "lowY": left_low},
        "sole_anatLeft_screenRight": {"lowest": list(lowest(124, w)), "span": right_span, "lowY": right_low},
    }


def reach_budget(m):
    """Planning check: can the anatomical-right thumb pad seat on the anatomical-left housing?"""
    e_r, e_l = HAND_READ["checkingElbow_anatRight"], HAND_READ["bracerElbow_anatLeft"]
    pad = HAND_READ["checkingThumbPad_anatRight"]
    crescent = m["crescentCore_anatLeft"]["centroid"]
    rim = HAND_READ["bracerShellDistalRim_anatLeft"]
    d = lambda a, b: math.dist(a, b)
    reach_max = d(e_r, pad)                 # rest hand hangs in line with the forearm: straight-wrist max
    elbow_gap = d(e_r, e_l)
    crescent_radius, rim_radius = d(e_l, crescent), d(e_l, rim)
    # Forearm can only rotate about its fixed elbow, so the closest the point can come is gap - radius.
    crescent_min = elbow_gap - crescent_radius
    rim_min = elbow_gap - rim_radius
    # Proposed: anatomical-right arm socketed at the shoulder swings its elbow inward ~0.24 rad;
    # anatomical-left forearm raised ~30 degrees up-inward across the body.
    s = HAND_READ["checkingShoulder_anatRight"]
    v = (e_r[0] - s[0], e_r[1] - s[1])
    a = -0.24
    moved = (s[0] + v[0] * math.cos(a) - v[1] * math.sin(a), s[1] + v[0] * math.sin(a) + v[1] * math.cos(a))
    raised = (e_l[0] - rim_radius * math.cos(math.radians(30)), e_l[1] - rim_radius * math.sin(math.radians(30)))
    proposed = d(moved, raised)
    r = lambda x: round(x, 1)
    return {
        "units": "reference px (248 x 483 painting); hand-read inputs +/-3 px",
        "checkingElbowToThumbPadMax": r(reach_max),
        "comfortableReach85pct": r(reach_max * .85),
        "elbowGap": r(elbow_gap),
        "crescentRadiusFromBracerElbow": r(crescent_radius),
        "crescentMinDistanceFixedElbows": r(crescent_min),
        "crescentReachableFixedElbows": crescent_min <= reach_max * .85,
        "distalRimRadiusFromBracerElbow": r(rim_radius),
        "distalRimMinDistanceFixedElbows": r(rim_min),
        "distalRimFixedElbowsNote": "only reachable when both forearms lie collinear across the midriff",
        "fixedElbowsRaisedRimDistance": r(d(e_r, raised)),
        "fixedElbowsRaisedRimReachFraction": r(d(e_r, raised) / reach_max),
        "proposedMovedCheckingElbow": [r(moved[0]), r(moved[1])],
        "proposedRaisedRim": [r(raised[0]), r(raised[1])],
        "proposedDistance": r(proposed),
        "proposedReachFraction": round(proposed / reach_max, 2),
    }, moved, raised


def overlay(image, m, moved, raised):
    canvas = Image.new("RGBA", CANVAS, (28, 30, 38, 255))
    scaled = image.resize((image.width * 3, image.height * 3), Image.Resampling.LANCZOS)
    canvas.alpha_composite(scaled, (int(to_canvas((0, 0))[0]), int(to_canvas((0, 0))[1])))
    draw = ImageDraw.Draw(canvas)
    cyan, yellow, magenta, white = (0, 230, 255, 255), (255, 214, 0, 255), (255, 70, 200, 255), (235, 235, 235, 255)

    def mark(p, colour, label, r=6):
        x, y = to_canvas(p)
        draw.ellipse((x - r, y - r, x + r, y + r), outline=colour, width=2)
        draw.line((x - r - 4, y, x + r + 4, y), fill=colour)
        draw.line((x, y - r - 4, x, y + r + 4), fill=colour)
        rig = to_rig(p)
        draw.text((x + r + 6, y - 7), f"{label} rig({rig[0]:.0f},{rig[1]:.0f})", fill=colour)

    for name, p in HAND_READ.items():
        mark(p, magenta if name.endswith("_planned") else yellow, name)
    for key in ("crescentCore_anatRight", "crescentCore_anatLeft"):
        mark(m[key]["centroid"], cyan, key, 9)
    mark(m["chinLowest"], cyan, "chinLowest", 4)
    for key in ("sole_anatRight_screenLeft", "sole_anatLeft_screenRight"):
        x0, x1 = m[key]["span"]
        y = m[key]["lowY"]
        a, b = to_canvas((x0, y)), to_canvas((x1, y))
        draw.line((a, b), fill=cyan, width=3)
        draw.text((a[0], a[1] + 8), f"{key} support anchor span", fill=cyan)

    # Reach budget: max reach circle around the fixed checking elbow vs the housing locus.
    e_r, e_l = to_canvas(HAND_READ["checkingElbow_anatRight"]), to_canvas(HAND_READ["bracerElbow_anatLeft"])
    reach = 3 * math.dist(HAND_READ["checkingElbow_anatRight"], HAND_READ["checkingThumbPad_anatRight"])
    crescent = 3 * math.dist(HAND_READ["bracerElbow_anatLeft"], m["crescentCore_anatLeft"]["centroid"])
    draw.ellipse((e_r[0] - reach, e_r[1] - reach, e_r[0] + reach, e_r[1] + reach), outline=yellow)
    draw.ellipse((e_l[0] - crescent, e_l[1] - crescent, e_l[0] + crescent, e_l[1] + crescent), outline=cyan)
    mm, rr = to_canvas(moved), to_canvas(raised)
    draw.line((to_canvas(HAND_READ["checkingShoulder_anatRight"]), mm), fill=magenta, width=2)
    draw.line((mm, rr), fill=magenta, width=2)
    draw.line((e_l, rr), fill=magenta, width=2)
    mark(moved, magenta, "proposed checking elbow", 5)
    mark(raised, magenta, "proposed contact (housing distal rim)", 5)

    legend = [
        (white, "Nightblade 01 guide - reference landmarks on the planned 1024x1536 master canvas (3x reference)."),
        (white, "Guide only: not a paint master, not keyed, not #00FF00. rig = 2 x ref + (32, 38)."),
        (cyan, "cyan = computed from pixels"),
        (yellow, "yellow = hand-read (+/-3 ref px = +/-9 canvas px); yellow circle = checking thumb max reach"),
        (magenta, "magenta = planned (MEASURE_AT_ASSEMBLY); cyan circle = crescent locus about fixed bracer elbow"),
    ]
    for i, (colour, text) in enumerate(legend):
        draw.text((16, 12 + i * 15), text, fill=colour)
    return canvas


def main():
    image = Image.open(REFERENCE).convert("RGBA")
    m = measure(image)
    budget, moved, raised = reach_budget(m)
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    result = {
        "step": "01",
        "inputs": {
            str(REFERENCE.relative_to(ROOT)).replace("\\", "/"): sha256(REFERENCE),
            str(PIPELINE_REFERENCE.relative_to(ROOT)).replace("\\", "/"): sha256(PIPELINE_REFERENCE),
        },
        "spaces": {
            "reference": "248 x 483 px painting, origin top-left, +x right, +y down",
            "canvas": "1024 x 1536 master plate px; canvas = 3 * (ref - (124, 477)) + (512, 1480)",
            "rig": "560 x 1000 canonical units; rig = 2 * (ref - (124, 477)) + (280, 992) = 2 * ref + (32, 38)",
        },
        "computed": m,
        "handRead": {k: {"ref": list(v), "rig": list(to_rig(v)), "canvas": list(to_canvas(v))} for k, v in HAND_READ.items()},
        "reachBudget": budget,
    }
    (OUT_DIR / "01-landmarks.json").write_text(json.dumps(result, indent=2) + "\n")
    overlay(image, m, moved, raised).convert("RGB").save(OUT_DIR / "01-reference-landmarks.png", optimize=True)
    print(json.dumps({"computed": m, "reachBudget": budget}, indent=2))


if __name__ == "__main__":
    main()
