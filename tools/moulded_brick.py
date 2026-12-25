"""A hand-moulded facing brick: brown to a dull red, on one in five the white sand of the mould in long folds, on more of them a
trace of it, in grey joints (the friends' house on Molenhoek: tools/molenhoek_home.py).

One tile of 2.24 m: 36 courses of 6.2 cm (5.2 cm of brick, 1 cm of joint) on a grid of half bricks (20 of 11.2 cm across, two to a
brick), each course about half a brick against the one below, as a mason lays it by eye; in one course of four a pair of half
bricks, so the joints change over there. No two bricks are alike: its red a shade of its own, the sand's folds lying over it as
flames along its length, some nearly white, a few burnt nearly black, edges that waver by a millimetre or two.

Writes, in web/public/textures/ (and half/ for phones and tablets):
  moulded_brick_color.webp, moulded_brick_normal.webp (no roughness map: brick this dry is as rough everywhere)
and the bond itself, which the game's shader reads (web/src/world/laidBrick.ts):
  web/src/data/moulded_bond.json

Run from the project root, then the GPU copies both ways:
    tools/.venv/Scripts/python.exe tools/moulded_brick.py
    tools/.venv/Scripts/python.exe tools/ktx2.py --only moulded_brick_color moulded_brick_normal
    tools/.venv/Scripts/python.exe tools/ktx2.py --half --only moulded_brick_color moulded_brick_normal
"""
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))
from house_brick import halved, smooth  # noqa: E402
from textures import ROOT, WEB, value_noise  # noqa: E402

TILE, COURSES, SLOTS = 2.24, 36, 20
H, W = TILE / COURSES, TILE / SLOTS
JOINT, DEEP = 0.010, 0.005
DRAWN = 4096  # drawn at twice the picture's size, then averaged down


def bond(rng):
    """The bricks: for every course from the ground up its shift (in half bricks) and, a bit for each half brick of the
    grid, where a brick starts."""
    starts, shifts = [], []
    for r in range(COURSES):
        heads = r % 4 == 2
        off = rng.uniform(.27, .4) * rng.choice([-1, 1]) if heads else rng.uniform(-.16, .16)
        kinds = [2] * (SLOTS // 2)
        if heads:  # two half bricks for a whole one, well apart
            kinds = [2] * (SLOTS // 2 - 1)
            a = int(rng.integers(0, 4))
            kinds.insert(a, 1)
            kinds.insert(a + int(rng.integers(3, 7)), 1)
        at, bits = r % 2 - int(off < 0), 0
        for k in kinds:
            bits |= 1 << (at % SLOTS)
            at += k
        starts.append(bits)
        shifts.append(round(float(off) % 1, 3))
    return starts, shifts


def draw(seed=2612):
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

    # Its outline: thrown in a mould by hand. A rounded box, its size and place off by a millimetre, its edge wavering.
    big, mid, small, fine = noise(128), noise(32), noise(16), noise(4)
    sand = rng.random((n, n)).astype(f32)
    wob = 0.0016
    pu = u + wob * (2 * big - 1) + wob * 0.5 * (2 * small - 1) + per(-0.0016, 0.0016)
    pv = v + wob * 0.9 * (2 * noise(128) - 1) + wob * 0.6 * (2 * mid - 1) + wob * 0.35 * (2 * small - 1) + per(-0.0012, 0.0012) + u * per(-0.009, 0.009)
    r = 0.0045
    qx = np.abs(pu) - (long * W / 2 - JOINT / 2 + per(-0.0022, 0.0012) - r)
    qy = np.abs(pv) - (H / 2 - JOINT / 2 + per(-0.0016, 0.0010) - r)
    d = np.hypot(np.maximum(qx, 0), np.maximum(qy, 0)) + np.minimum(np.maximum(qx, qy), 0) - r  # metres out of the brick
    brick = 1 - smooth(-0.0007, 0.0007, d)

    # The sand's folds: pale strands drawn out along the brick, bent as the clay ran in its mould; how much of it lies on a
    # brick, and where, is that brick's own.
    kind = rng.random(N)
    much = np.where(kind < 0.21, rng.uniform(0.50, 0.95, N), np.where(kind < 0.56, rng.uniform(0.16, 0.42, N), rng.uniform(0.0, 0.12, N))).astype(f32)
    bend = 46 * (noise(128) - 0.5) + 30 * (noise(64) - 0.5) + 13 * (mid - 0.5) + u * 1000 * per(-0.16, 0.16)  # pixels up or down
    at_y = (np.arange(n)[:, None] + np.round(bend + 900 * rng.random(N).astype(f32)[own])).astype(int) % n
    at_x = (np.arange(n)[None, :] + (n * rng.random(N))[own].astype(int)) % n
    strands = 0.42 * streaks(192, 32)[at_y, at_x] + 0.33 * streaks(64, 16)[at_y, at_x] + 0.25 * streaks(32, 16)[at_y, at_x]
    where = 0.6 * noise(128)[at_y, at_x] + 0.4 * noise(64)[at_y, at_x]
    level = 0.80 - 0.46 * much[own] + 0.42 * (0.5 - where)
    smear = smooth(-0.05, 0.12, strands - level + 0.10 * (small - 0.5) + 0.05 * (noise(8) - 0.5))
    heavy = smooth(0.02, 0.22, strands - level)  # where it lies thickest
    crease = np.exp(-((strands - level + 0.045) / 0.016) ** 2) * smooth(0.12, 0.5, much[own])

    # Its face, in millimetres: the folds, drag marks, pits; every brick a hair tilted.
    drag = streaks(256, 8)
    face = 1.5 * (big - 0.5) + 0.9 * (mid - 0.5) + 0.28 * (small - 0.5) + 0.2 * (drag - 0.5)
    face += u * 1000 * per(-0.008, 0.008) + v * 1000 * per(-0.024, 0.024)
    face += 1.5 * (strands - 0.5) * (0.25 + much[own]) + 0.45 * heavy - 0.25 * crease
    pits = smooth(0.80, 0.9, noise(8)) * smooth(0.55, 0.8, mid)
    face -= 0.35 * pits
    edge = np.clip((d * 1000 + 3.2) / 3.2, 0, 1)
    face -= 2.0 * (1 - np.sqrt(np.clip(1 - edge * edge, 0, 1)))  # the rounded edge

    # The mortar: struck nearly flush, coarse with sand, here and there over the brick's edge.
    out = np.clip(d * 1000, 0, None)
    grit = 0.5 * fine + 0.5 * sand
    mortar = 0.9 * (mid - 0.5) + 0.35 * (grit - 0.5) + 0.7 * np.exp(-out / 1.4)
    height = brick * face + (1 - brick) * (mortar - 2.3)

    # Colours (sRGB): the reds, each brick its own.
    reds = np.array([[0.505, 0.408, 0.374], [0.520, 0.392, 0.350], [0.462, 0.374, 0.348], [0.560, 0.462, 0.420], [0.420, 0.340, 0.318], [0.560, 0.372, 0.318]], f32)
    pick = rng.choice(len(reds), N, p=[0.40, 0.12, 0.24, 0.12, 0.10, 0.02])
    base = reds[pick] * (1 + 0.05 * np.clip(rng.standard_normal(N), -2, 2)).astype(f32)[:, None]
    odd = rng.random(N)
    burnt = odd < 0.014
    base[burnt] = np.array([0.335, 0.306, 0.296], f32)
    base[(odd >= 0.014) & (odd < 0.035)] = np.array([0.620, 0.540, 0.460], f32)
    much_burnt = burnt.astype(f32)[own]
    smear *= 1 - 0.8 * much_burnt
    lean = rng.uniform(-1, 1, N).astype(f32)
    pale = np.array([0.875, 0.835, 0.775], f32)[None, :] * rng.uniform(0.92, 1.05, N).astype(f32)[:, None] * np.stack([1 + 0.012 * lean, np.ones_like(lean), 1 - 0.03 * lean], -1)
    base += (pale - base) * (0.13 * much)[:, None]  # under the folds a breath of sand all over
    colour = base[own]
    # Within a brick: darker and redder in the hollows, a breath of sand on the high parts.
    colour *= (1 + 0.24 * (streaks(256, 16) - 0.5) + 0.20 * (big - 0.5) + 0.20 * (mid - 0.5) + 0.20 * (small - 0.5) + 0.10 * (sand - 0.5))[..., None]
    dust = smooth(0.45, 0.85, 0.5 * streaks(128, 16) + 0.5 * mid) * 0.13
    colour += (pale[own] - colour) * np.clip(smear * (0.52 + 0.36 * heavy + 0.7 * (small - 0.5) + 0.4 * (mid - 0.5)) + dust * (1 - smear), 0, 1)[..., None]
    shade = 1 - 0.13 * crease - 0.30 * pits
    grains = noise(4)
    shade *= 1 - 0.22 * smooth(0.90, 0.97, grains) + 0.07 * smooth(0.1, 0.03, grains)
    shade *= 1 - 0.14 * smooth(0.6, 1.0, edge)
    # A brick's lower edge turns from the sky, its upper one takes a little more of it.
    up = np.clip(v / (H / 2), -1, 1)
    shade *= 1 - 0.30 * smooth(-0.52, -0.84, up) + 0.07 * smooth(0.55, 0.82, up)
    colour = colour * shade[..., None]
    # The joint: grey, a dark line where it meets the brick over it.
    under = np.where(up < -0.78, smooth(-1.0, -0.82, up), 0.0)  # in the joints along the courses, not in those up the wall
    hidden = 0.76 + 0.16 * smooth(0, 3, out) - 0.48 * under
    grey = np.array([0.625, 0.580, 0.540], f32) * (0.93 + 0.10 * noise(256) + 0.16 * (grit - 0.5) + 0.08 * (mid - 0.5))[..., None]
    joint = (np.power(np.clip(grey, 0, 1), 2.2) * hidden[..., None]) ** (1 / 2.2)
    colour = colour * brick[..., None] + joint * (1 - brick)[..., None]
    return starts, shifts, np.clip(colour, 0, 1), height


def main():
    starts, shifts, colour, height = draw()
    small = halved(colour.astype(np.float32) ** 2.2) ** (1 / 2.2)  # averaged as light, not as numbers
    per_mm = TILE * 1000 / DRAWN
    wrap = np.pad(height, 1, mode="wrap")
    gx = (wrap[1:-1, 2:] - wrap[1:-1, :-2]) / (2 * per_mm)
    gy = (wrap[2:, 1:-1] - wrap[:-2, 1:-1]) / (2 * per_mm)
    steep = np.maximum(1, np.hypot(gx, gy) / 1.5)  # no steeper than 56 degrees: steeper only flickers
    normal = np.stack([-gx / steep, -gy / steep, np.ones_like(gx)], -1)
    normal = halved(halved(normal / np.linalg.norm(normal, axis=-1, keepdims=True)))  # half the colours' size: nothing in it is finer, and it is the big file of the two
    normal /= np.linalg.norm(normal, axis=-1, keepdims=True)
    up = lambda a: Image.fromarray((np.clip(a, 0, 1)[::-1] * 255 + 0.5).astype(np.uint8))  # a picture's first row is its top
    pictures = {"moulded_brick_color": (up(small), 88), "moulded_brick_normal": (up(normal * 0.5 + 0.5), 92)}
    (WEB / "half").mkdir(parents=True, exist_ok=True)
    for name, (img, quality) in pictures.items():
        img.save(WEB / f"{name}.webp", "WEBP", quality=quality, method=6)
        img.resize((img.width // 2, img.height // 2), Image.LANCZOS).save(WEB / "half" / f"{name}.webp", "WEBP", quality=84, method=6)
        print(name, (WEB / f"{name}.webp").stat().st_size // 1024, "KB, half", (WEB / "half" / f"{name}.webp").stat().st_size // 1024, "KB")
    sizes = json.loads((WEB / "sizes.json").read_text(encoding="utf-8"))
    sizes["moulded_brick"] = TILE
    with open(WEB / "sizes.json", "w", encoding="utf-8", newline="\n") as f:
        f.write(json.dumps(sizes, indent=1))
    laid = {"tile": TILE, "courses": COURSES, "slots": SLOTS, "joint": JOINT, "deep": DEEP, "starts": starts, "shifts": shifts}
    with open(ROOT / "web/src/data/moulded_bond.json", "w", encoding="utf-8", newline="\n") as f:
        f.write(json.dumps(laid) + "\n")
    print("mean colour", [round(float(c) * 255) for c in small.reshape(-1, 3).mean(0)])


if __name__ == "__main__":
    main()
