"""The main house's facing brick: a slim, nearly white hand-moulded brick in deep grey joints.

One tile of 2.10 m: 40 courses of 5.25 cm (4 cm of brick, 1.2 cm of joint), laid in a wild bond on a grid of half bricks
(18 of 11.67 cm across, two to a brick). Two or four half bricks a course, never side by side, and every course shifted
about half a grid step against the one below, so no two joints line up. No two bricks are alike: the white of each a shade
of its own, on one in three a streak of ochre, pink or grey from the sand of its mould, folds and creases in the clay, sharp
edges that waver by half a millimetre, each brick a hair out of plane. The joints lie 9 mm back in mid-grey mortar, dark
under the brick above them (a fifth lighter since 25 Dec 2026: close by they were too strong).

Writes, in web/public/textures/ (and half/ for phones and tablets):
  house_brick_color.webp, house_brick_normal.webp (no roughness map: brick this dry is as rough everywhere)
and the bond itself, which the game's shader and the openwork read (web/src/world/houseBrick.ts, openwork.ts):
  web/src/data/brick_bond.json

Run from the project root, then the GPU copies both ways:
    tools/.venv/Scripts/python.exe tools/house_brick.py
    tools/.venv/Scripts/python.exe tools/ktx2.py --only house_brick_color house_brick_normal
    tools/.venv/Scripts/python.exe tools/ktx2.py --half --only house_brick_color house_brick_normal
"""
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))
from textures import ROOT, WEB, value_noise  # noqa: E402

TILE, COURSES, SLOTS = 2.10, 40, 18
H, W = TILE / COURSES, TILE / SLOTS
JOINT, DEEP = 0.012, 0.009
DRAWN, SIZE = 4096, 2048  # drawn at twice the size, then averaged down


def bond(rng):
    """The bricks: for every course from the ground up its shift (in half bricks) and, a bit for each half brick of the
    grid, where a brick starts."""
    starts, shifts = [], []
    for r in range(COURSES):
        heads = int(rng.choice([2, 2, 4]))
        while True:  # half bricks among whole ones, none beside another
            kinds = [1] * heads + [2] * ((SLOTS - heads) // 2)
            rng.shuffle(kinds)
            if not any(a == b == 1 for a, b in zip(kinds, kinds[1:] + kinds[:1])):
                break
        at, bits = int(rng.integers(0, SLOTS)), 0
        for k in kinds:
            bits |= 1 << (at % SLOTS)
            at += k
        starts.append(bits)
    while True:  # each course half a step or so from the one below, also from the last to the first
        shifts = [0.0]
        for _ in range(COURSES - 1):
            shifts.append((shifts[-1] + rng.uniform(0.36, 0.64)) % 1)
        if 0.36 <= (shifts[0] - shifts[-1]) % 1 <= 0.64:
            break
    return starts, [round(s, 3) for s in shifts]


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def draw(seed=2026):
    rng = np.random.default_rng(seed)
    starts, shifts = bond(rng)
    n = DRAWN
    m = TILE / n  # metres a pixel
    f32 = np.float32
    x = (np.arange(n, dtype=f32) + 0.5)[None, :] * m
    y = (np.arange(n, dtype=f32) + 0.5)[:, None] * m  # up from the tile's foot
    noise = lambda cell: value_noise((n, n), cell, rng).astype(f32)

    def streaks(cx, cy):
        """Noise drawn out along the bricks: `cx` by `cy` pixels a grain."""
        k = max(1, cx // cy)
        small = value_noise((n, n // k), cy, rng).astype(f32)
        wide = np.concatenate([small, small[:, :2]], 1)
        at = np.arange(n) / k
        i = np.floor(at).astype(int)
        t = (at - i).astype(f32)[None, :]
        return wide[:, i] * (1 - t) + wide[:, i + 1] * t

    # Which brick a pixel is in, and where in it.
    row = np.minimum(np.floor(y / H).astype(int), COURSES - 1)
    bits = np.array([[(b >> s) & 1 for s in range(SLOTS)] for b in starts])
    along = (x / W - np.array(shifts, dtype=f32)[row]) % SLOTS
    slot = np.minimum(np.floor(along).astype(int), SLOTS - 1)
    first = np.where(bits[row, slot] == 1, slot, (slot - 1) % SLOTS)
    long = np.where(bits[row, (first + 1) % SLOTS] == 1, 1, 2)
    own = (row * SLOTS + first).astype(int)
    u = (((along - first) % SLOTS) - long / 2).astype(f32) * W
    v = np.broadcast_to(y - (row + 0.5) * H, (n, n)).astype(f32)
    N = COURSES * SLOTS
    per = lambda lo, hi: rng.uniform(lo, hi, N).astype(f32)[own]

    # Its outline: sharp, but hand-made. A rounded box, its size and place a little off, its edge wavering.
    wob = 0.00055
    pu = u + wob * (2 * noise(64) - 1) + wob * 0.5 * (2 * noise(16) - 1) + per(-0.0007, 0.0007)
    pv = v + wob * (2 * noise(128) - 1) + wob * 0.6 * (2 * noise(16) - 1) + per(-0.0005, 0.0005) + u * per(-0.004, 0.004)
    r = 0.0022
    qx = np.abs(pu) - (long * W / 2 - JOINT / 2 + per(-0.0008, 0.0006) - r)
    qy = np.abs(pv) - (H / 2 - JOINT / 2 + per(-0.0006, 0.0005) - r)
    d = np.hypot(np.maximum(qx, 0), np.maximum(qy, 0)) + np.minimum(np.maximum(qx, qy), 0) - r  # metres out of the brick
    brick = 1 - smooth(-0.0004, 0.0004, d)

    # Its face, in millimetres: folds and creases of the clay, drag marks along it, sand; every brick a hair tilted.
    big, mid, small, sand = noise(64), noise(32), noise(8), rng.random((n, n)).astype(f32)
    drag = streaks(256, 8)
    # (no single grains of sand in the relief: a picture this fine shows them only as noise, and they tripled its size)
    face = 0.6 * (big - 0.5) + 0.42 * (mid - 0.5) + 0.14 * (drag - 0.5)
    face += u * 1000 * per(-0.006, 0.006) + v * 1000 * per(-0.016, 0.016)
    folds = np.zeros((n, n), f32)
    wander = 0.0045 * (noise(64) - 0.5) + 0.0016 * (noise(16) - 0.5)
    for chance in (0.5, 0.3, 0.2):
        has = (rng.random(N) < chance).astype(f32)[own]
        line = per(-0.013, 0.013) + per(-0.0045, 0.0045) * np.sin(u * per(14, 46) + per(0, 6.3)) + u * per(-0.05, 0.05) + wander
        reach = smooth(1.0, 0.55, np.abs(u - per(-0.05, 0.05)) / per(0.03, 0.11))
        gap = (v - line) / per(0.0006, 0.0013)
        folds = np.maximum(folds, has * reach * np.exp(-gap * gap) * (0.45 + 0.55 * mid))
    face -= 0.55 * folds
    pits = smooth(0.80, 0.9, noise(8)) * smooth(0.55, 0.8, mid)
    face -= 0.35 * pits
    edge = np.clip((d * 1000 + 1.7) / 1.7, 0, 1)
    face -= 1.3 * (1 - np.sqrt(np.clip(1 - edge * edge, 0, 1)))  # the rounded edge

    # The mortar: struck back, coarse with sand, a little fuller against the brick it lies on.
    out = np.clip(d * 1000, 0, None)
    grit = 0.5 * noise(4) + 0.5 * sand
    mortar = 1.1 * (mid - 0.5) + 0.8 * np.exp(-out / 1.2)
    step = 3.2  # the step between them as the light sees it (it is 9 mm; a picture this fine shows no more)
    height = brick * face + (1 - brick) * (mortar - step)

    # Colours (sRGB): nearly white, a shade of its own each; the mould's sand in streaks and patches.
    tone = (1 + 0.026 * np.clip(rng.standard_normal(N), -2.2, 1.6)).astype(f32)
    white = np.array([0.898, 0.876, 0.846], f32)
    lean = rng.uniform(-1, 1, N).astype(f32)
    base = white[None, :] * tone[:, None] * np.stack([1 + 0.007 * lean, np.ones_like(lean), 1 - 0.012 * lean], -1)
    kind = rng.random(N)
    stain = np.zeros((N, 3), f32) + np.array([0.80, 0.765, 0.71], f32)  # most: a breath of sand
    much = rng.uniform(0.10, 0.42, N).astype(f32)
    for lo, hi, colour, a, b in ((0.00, 0.13, (0.78, 0.69, 0.56), 0.5, 0.95), (0.13, 0.23, (0.80, 0.69, 0.635), 0.45, 0.9),
                                 (0.23, 0.31, (0.70, 0.69, 0.675), 0.5, 0.95), (0.31, 0.34, (0.66, 0.60, 0.53), 0.6, 1.0)):
        these = (kind >= lo) & (kind < hi)
        stain[these] = colour
        much[these] = rng.uniform(a, b, int(these.sum()))
    patch = 0.5 * streaks(512, 32) + 0.3 * streaks(128, 16) + 0.2 * mid
    where = smooth(0.46, 0.74, patch + 0.10 * (big - 0.5))
    colour = base[own]
    colour += (stain[own] - colour) * (much[own] * where)[..., None]
    shade = 1 + 0.045 * (streaks(256, 16) - 0.5) + 0.05 * (big - 0.5) + 0.05 * (small - 0.5) + 0.035 * (sand - 0.5)
    shade *= 1 - 0.16 * folds - 0.20 * pits
    grains = noise(4)
    shade *= 1 - 0.20 * smooth(0.90, 0.97, grains) + 0.05 * smooth(0.1, 0.03, grains)
    shade *= 1 - 0.10 * smooth(0.55, 1.0, edge)
    colour = colour * shade[..., None]
    # The joint's own shade: the brick above hides the sky, so dark at its top, and darkest in the corners.
    up = np.clip(v / (H / 2), -1, 1)  # -1 and 1 in the middle of the bed joints under and over the brick
    under = np.where(up < 0, smooth(-1.0, -0.72, up), smooth(0.72, 1.0, up) * 0.0)  # 1 right under the brick
    hidden = 0.80 + 0.20 * smooth(0, 5, out) - 0.16 * under
    grey = np.array([0.555, 0.545, 0.525], f32) * (0.9 + 0.12 * noise(256) + 0.16 * (grit - 0.5) + 0.05 * (mid - 0.5))[..., None]
    joint = (np.power(np.clip(grey, 0, 1), 2.2) * hidden[..., None]) ** (1 / 2.2)
    colour = colour * brick[..., None] + joint * (1 - brick)[..., None]
    return starts, shifts, np.clip(colour, 0, 1), height


def halved(a):
    return (a[0::2, 0::2] + a[1::2, 0::2] + a[0::2, 1::2] + a[1::2, 1::2]) / 4


def main():
    starts, shifts, colour, height = draw()
    small = halved(colour.astype(np.float32) ** 2.2) ** (1 / 2.2)  # averaged as light, not as numbers
    per_mm = TILE * 1000 / DRAWN
    wrap = np.pad(height, 1, mode="wrap")
    gx = (wrap[1:-1, 2:] - wrap[1:-1, :-2]) / (2 * per_mm)
    gy = (wrap[2:, 1:-1] - wrap[:-2, 1:-1]) / (2 * per_mm)
    steep = np.maximum(1, np.hypot(gx, gy) / 1.5)  # no steeper than 56 degrees: steeper only flickers
    normal = np.stack([-gx / steep, -gy / steep, np.ones_like(gx)], -1)
    normal = halved(normal / np.linalg.norm(normal, axis=-1, keepdims=True))
    normal /= np.linalg.norm(normal, axis=-1, keepdims=True)
    up = lambda a: Image.fromarray((np.clip(a, 0, 1)[::-1] * 255 + 0.5).astype(np.uint8))  # a picture's first row is its top
    pictures = {"house_brick_color": (up(small), 90), "house_brick_normal": (up(normal * 0.5 + 0.5), 92)}
    (WEB / "half").mkdir(parents=True, exist_ok=True)
    for name, (img, quality) in pictures.items():
        img.save(WEB / f"{name}.webp", "WEBP", quality=quality, method=6)
        img.resize((SIZE // 2, SIZE // 2), Image.LANCZOS).save(WEB / "half" / f"{name}.webp", "WEBP", quality=86, method=6)
        print(name, (WEB / f"{name}.webp").stat().st_size // 1024, "KB, half", (WEB / "half" / f"{name}.webp").stat().st_size // 1024, "KB")
    sizes = json.loads((WEB / "sizes.json").read_text(encoding="utf-8"))
    sizes["house_brick"] = TILE
    with open(WEB / "sizes.json", "w", encoding="utf-8", newline="\n") as f:
        f.write(json.dumps(sizes, indent=1))
    laid = {"tile": TILE, "courses": COURSES, "slots": SLOTS, "joint": JOINT, "deep": DEEP, "starts": starts, "shifts": shifts}
    with open(ROOT / "web/src/data/brick_bond.json", "w", encoding="utf-8", newline="\n") as f:
        f.write(json.dumps(laid) + "\n")
    print("mean colour", [round(float(c) * 255) for c in small.reshape(-1, 3).mean(0)])


if __name__ == "__main__":
    main()
