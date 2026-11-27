"""Bake the chest's advected vapor volume and the source-fitted seam-light mattes."""

from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "assets" / "images" / "chests" / "containment"
SEAMS = {
    "field": [(95, 151), (248, 164), (423, 180), (565, 151)],
    "arc": [(92, 146), (165, 155), (192, 169), (389, 188), (405, 173), (486, 173), (562, 156)],
    "overdrive": [(86, 127), (230, 151), (404, 157), (550, 127)],
    "sovereign": [(93, 116), (420, 157), (559, 121)],
}

WIDTH, HEIGHT, DEPTH = 168, 144, 28
COLUMNS, FRAMES, FRAME_MS = 6, 36, 42
SOURCE_Y = .81


def drift(field, u, v, w):
    dz, dy, dx = field.shape
    z, y, x = np.ogrid[:dz, :dy, :dx]
    px = np.clip(x - u, 0, dx - 1.001)
    py = np.clip(y - v, 0, dy - 1.001)
    pz = np.clip(z - w, 0, dz - 1.001)
    ix, iy, iz = px.astype(np.intp), py.astype(np.intp), pz.astype(np.intp)
    fx, fy, fz = (px - ix).astype(np.float32), (py - iy).astype(np.float32), (pz - iz).astype(np.float32)
    layer = []
    for k in (0, 1):
        a = field[iz + k, iy, ix] * (1 - fx) + field[iz + k, iy, ix + 1] * fx
        b = field[iz + k, iy + 1, ix] * (1 - fx) + field[iz + k, iy + 1, ix + 1] * fx
        layer.append(a * (1 - fy) + b * fy)
    return layer[0] * (1 - fz) + layer[1] * fz


def exposed_volume(field, grain, x, y, z):
    scatter = np.maximum(0, field * (.8 + .46 * grain) - .012)
    light = np.zeros_like(field)
    for i in range(1, 10):
        light += np.roll(scatter, (i // 3, 2 * i, i), axis=(0, 1, 2)) * .39
    # Top light crosses the density; the smaller cavity light fills the underside.
    cavity = np.exp(-((x - .5) / .3) ** 2 - ((y - SOURCE_Y) / .28) ** 2 - (z / .45) ** 2)
    lit = np.clip(.09 + .82 * np.exp(-light * 1.27) + .27 * cavity, 0, 1)
    passes = []
    for half in (slice(0, DEPTH // 2), slice(DEPTH // 2, DEPTH)):
        tau = scatter[half][::-1] * .36
        prior = np.cumsum(tau, axis=0) - tau
        weight = (1 - np.exp(-tau)) * np.exp(-prior)
        alpha = weight.sum(axis=0)
        luminance = (lit[half][::-1] * weight).sum(axis=0)
        passes.append((alpha, luminance))
    (far, shade_far), (near, shade_near) = passes
    exposure = (shade_far + shade_near) / np.maximum(.001, far + near)
    return np.stack((far, near, exposure * np.minimum(1, (far + near) * 18)), axis=-1)


def vapor_atlas():
    z, y, x = np.ogrid[:DEPTH, :HEIGHT, :WIDTH]
    x, y, z = (x / (WIDTH - 1)).astype(np.float32), (y / (HEIGHT - 1)).astype(np.float32), (z / (DEPTH - 1) - .5).astype(np.float32)
    rng = np.random.default_rng(1423)
    phase = rng.uniform(0, 6, 9)
    grain = (.45 * np.sin(x * 62 + y * 49 + z * 11 + phase[0])
             + .25 * np.sin(x * 111 - y * 84 + z * 53 + phase[1])
             + .16 * np.sin(x * 148 - y * 154 - z * 51 + phase[2]))
    field = np.zeros((DEPTH, HEIGHT, WIDTH), dtype=np.float32)
    atlas = Image.new("RGB", (WIDTH * COLUMNS, HEIGHT * (FRAMES // COLUMNS)))
    edge = np.clip(x * 22, 0, 1) * np.clip((1 - x) * 22, 0, 1) * np.clip(y * 25, 0, 1) * np.clip((1 - y) * 22, 0, 1)
    depth_edge = np.clip((.5 - np.abs(z)) * 14, 0, 1)
    from_source = y - SOURCE_Y
    dt = FRAME_MS / 2000
    for frame in range(FRAMES):
        time = frame * FRAME_MS / 1000
        if frame > 0:
            for substep in range(2):
                t = time - (2 - substep) * dt
                burst = np.exp(-t * 5.2)
                spread = np.exp(-(from_source / .255) ** 2) * np.tanh((x - .50) * 10)
                u = .035 + spread * (.24 + .71 * burst) + .12 * np.sin(y * 21 - z * 12 - t * 5)
                v = -.23 - (.42 + z * -.41) * burst - .08 * np.sin(x * 16 + z * 6 + t * 3)
                w = .14 * np.sin(x * 14 - y * 11 + t * 3) - z * .36
                for cx, cy, strength, radius in [
                    (.35 - .11 * t, SOURCE_Y - .14 - .20 * t, -6.4, .14),
                    (.62 + .15 * t, SOURCE_Y - .12 - .27 * t, 6.9, .145),
                    (.54 + .05 * t, SOURCE_Y - .31 - .23 * t, -4.8, .14),
                    (.26 - .04 * t, SOURCE_Y - .10 - .25 * t, 8.7, .05),
                    (.49 + .09 * t, SOURCE_Y - .12 - .37 * t, -9.1, .06),
                    (.68 + .04 * t, SOURCE_Y - .21 - .28 * t, -8.3, .054),
                    (.37 + .08 * t, SOURCE_Y - .23 - .33 * t, 8.9, .045),
                ]:
                    rx, ry = x - cx - z * .12, y - cy
                    swirl = strength * np.exp(-(rx**2 + ry**2) / radius**2)
                    u = u - ry * swirl
                    v = v + rx * swirl
                u = u + .071 * np.sin(y * 66 + z * 34 + t * 7 + phase[4]) * np.cos(x * 45 + phase[3])
                v = v + .067 * np.sin(x * 54 - y * 37 + z * 18 - t * 8 + phase[5])
                w = w + .1 * np.cos(x * 37 + y * 32 + t * 5 + phase[6])
                ux, vy, wz = u * dt * WIDTH, v * dt * HEIGHT, w * dt * DEPTH
                carried = drift(field, ux, vy, wz)
                recovered = drift(carried, -ux, -vy, -wz)
                # Counter numerical diffusion without growing spurious density along an edge.
                field = np.clip(carried + .35 * (field - recovered), 0, carried * 1.4 + .017)
                field *= (.974 - min(.035, t * .035))
                for cx, depth, pace, sx in [(.42, -.14, .085, .087), (.57, .15, .16, .08), (.51, -.18, .24, .061)]:
                    pulse = np.exp(-((t - pace) / .095) ** 2)
                    plume = np.exp(-((x - cx) / sx) ** 2 - ((from_source + .022) / .066) ** 2 - ((z - depth) / .142) ** 2)
                    split = .61 + .22 * np.sin(x * 49 + z * 28 + t * 13 + phase[8]) + .13 * np.sin(y * 98 - z * 36 + phase[7])
                    field += plume * split * pulse * .83
                field *= edge * depth_edge
        frame_data = exposed_volume(field, grain, x, y, z)
        tail = 1 - np.clip((time - 1.02) / .43, 0, 1) ** 1.6
        frame_data[:, :, :2] *= tail
        atlas.paste(Image.fromarray(np.round(np.clip(frame_data, 0, 1) * 255).astype(np.uint8)),
                    (frame % COLUMNS * WIDTH, frame // COLUMNS * HEIGHT))
    return atlas


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    vapor_atlas().save(OUT / "vapor-atlas.png", optimize=True)
    for family, seam in SEAMS.items():
        source = Image.open(ROOT / "assets" / "images" / "chests" / f"{family}-closed.png").convert("RGBA")
        core = Image.new("L", source.size)
        ImageDraw.Draw(core).line(seam, fill=255, width=2)
        soft = core.filter(ImageFilter.GaussianBlur(6))
        alpha = np.maximum(np.asarray(core), np.asarray(soft) * 1.8)
        alpha = np.minimum(alpha, np.asarray(source.getchannel("A")))
        layer = Image.new("RGBA", source.size, (242, 246, 255, 0))
        layer.putalpha(Image.fromarray(np.clip(alpha, 0, 255).astype(np.uint8)))
        layer.save(OUT / f"{family}-seam.png", optimize=True)
    print("Baked 36 frames of advected, self-shadowed vapor and four source-alpha seam mattes.")


if __name__ == "__main__":
    main()
