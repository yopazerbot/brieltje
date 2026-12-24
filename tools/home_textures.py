"""The relief of what is woven, looped, tufted, knitted and trowelled in the homes' rooms (web/src/world/homeLook.ts): one
picture with a square for each, one above the other, all made here from numbers (no photos, nothing downloaded).

    tools/.venv/Scripts/python.exe tools/home_textures.py [preview.jpg]

Writes web/public/textures/home_relief.webp. In each square: red and green how the surface leans (along x and y, 0.5 is
flat), blue how high it stands (1 the top). Every square repeats without a seam. The order and the metres a square covers
are RELIEF in homeLook.ts.
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
N = 512


def noise(cells, rng, octaves=1, shape=(N, N)):
    """Soft noise that repeats, 0 to 1; `cells` (x, y) a square."""
    out, weight = np.zeros(shape), 0
    for o in range(octaves):
        cx, cy = cells[0] << o, cells[1] << o
        g = rng.random((cy, cx))
        y, x = np.arange(shape[0]) / shape[0] * cy, np.arange(shape[1]) / shape[1] * cx
        j, i = y.astype(int), x.astype(int)
        fy, fx = y - j, x - i
        sy, sx = (fy * fy * (3 - 2 * fy))[:, None], (fx * fx * (3 - 2 * fx))[None]
        a = lambda dj, di: g[np.ix_((j + dj) % cy, (i + di) % cx)]
        out += (a(0, 0) * (1 - sx) + a(0, 1) * sx) * (1 - sy) * 0.5 ** o + (a(1, 0) * (1 - sx) + a(1, 1) * sx) * sy * 0.5 ** o
        weight += 0.5 ** o
    return out / weight


def blur(a, r):
    """A soft blur over r pixels, wrapping."""
    f = np.fft.fft2(a)
    y, x = np.fft.fftfreq(a.shape[0]) * 2 * np.pi, np.fft.fftfreq(a.shape[1]) * 2 * np.pi
    return np.fft.ifft2(f * np.exp(-0.5 * r * r * (x[None] ** 2 + y[:, None] ** 2))).real


def ranked(a, lo=1, hi=99):
    p, q = np.percentile(a, [lo, hi])
    return np.clip((a - p) / (q - p), 0, 1)


def linen(rng):
    """A plain weave of flax: threads over and under each other, each as thick as it happens to be, with a slub here and there."""
    threads = 64
    y, x = np.mgrid[0:N, 0:N] / N * threads
    wander = lambda c: (noise(c, rng, 2) - 0.5) * 0.55
    u, v = x + wander((3, 40)), y + wander((40, 3))
    i, j = np.floor(u).astype(int) % threads, np.floor(v).astype(int) % threads
    fat_u, fat_v = 0.7 + 0.6 * rng.random(threads), 0.7 + 0.6 * rng.random(threads)
    slub_u = 1 + 0.9 * np.clip(noise((threads, 9), rng) - 0.72, 0, 1) * 3
    slub_v = 1 + 0.9 * np.clip(noise((9, threads), rng) - 0.72, 0, 1) * 3
    ridge = lambda f, fat: np.clip(1 - (np.abs(f - 0.5) * 2 / np.clip(fat, 0.4, 1.35)) ** 2, 0, 1) ** 0.5
    up = np.where((i + j) % 2 == 0, 1.0, 0.0)
    wave_u = np.sin(np.pi * (v - np.floor(v))) * (2 * up - 1)
    wave_v = np.sin(np.pi * (u - np.floor(u))) * (1 - 2 * up)
    a = ridge(u - np.floor(u), fat_u[i] * slub_u) * (0.62 + 0.3 * wave_u)
    b = ridge(v - np.floor(v), fat_v[j] * slub_v) * (0.62 + 0.3 * wave_v)
    fibre = noise((180, 60), rng) * 0.5 + noise((60, 180), rng) * 0.5
    return blur(np.maximum(a, b), 0.7) + 0.12 * fibre, 1.7


def scattered(rng, count, stamp, half):
    """The highest of many small shapes laid all over, wrapping: `stamp(rng)` gives a square of heights of 2 * half + 1 a side."""
    h = np.zeros((N, N))
    at = np.arange(-half, half + 1)
    for _ in range(count):
        cx, cy = rng.integers(0, N, 2)
        s = stamp(rng)
        ix = np.ix_((cy + at) % N, (cx + at) % N)
        h[ix] = np.maximum(h[ix], s)
    return h


def boucle(rng):
    """Looped yarn: curls of every size over each other, dark in between."""
    half = 26
    y, x = np.mgrid[-half:half + 1, -half:half + 1].astype(float)

    def curl(rng):
        r = rng.uniform(6.5, 13.0)
        t = rng.uniform(3.2, 5.0)
        a, sq = rng.uniform(0, np.pi), rng.uniform(0.62, 1.0)
        u, v = x * np.cos(a) + y * np.sin(a), (-x * np.sin(a) + y * np.cos(a)) / sq
        d = np.hypot(u, v)
        ang = np.arctan2(v, u)
        ring = np.clip(1 - ((d - r) / t) ** 2, 0, 1) ** 0.5
        lift = 0.55 + 0.35 * np.sin(ang + rng.uniform(0, 6.28)) + rng.uniform(-0.1, 0.25)
        twist = 0.06 * np.sin(ang * 9 + d * 0.8)
        return np.where(ring > 0, ring * 0.4 + lift * (ring > 0) + twist * ring, 0)

    h = scattered(rng, 3200, curl, half)
    return blur(ranked(h, 0.5, 99.5), 0.9) + 0.1 * noise((120, 120), rng), 3.4


def rug(rng):
    """Short wool tufts in rows, not two alike, a few leaning over."""
    half = 9
    y, x = np.mgrid[-half:half + 1, -half:half + 1].astype(float)
    h = np.zeros((N, N))
    at = np.arange(-half, half + 1)
    rows, cols = 48, 56
    for j in range(rows):
        for i in range(cols):
            cx = int((i + 0.5 * (j % 2) + rng.normal(0, 0.16)) * N / cols)
            cy = int((j + rng.normal(0, 0.16)) * N / rows)
            r = rng.uniform(4.6, 6.6)
            a, lean = rng.uniform(0, 6.28), rng.uniform(0, 0.5)
            d = np.hypot(x, y) / r
            s = np.clip(1 - d * d, 0, 1) ** 0.6 * rng.uniform(0.6, 1.0) * (1 + lean * (x * np.cos(a) + y * np.sin(a)) / r * 0.5)
            s += 0.12 * np.sin(np.arctan2(y, x) * 5 + rng.uniform(0, 6)) * (d < 1) * d
            ix = np.ix_((cy + at) % N, (cx + at) % N)
            h[ix] = np.maximum(h[ix], s)
    return blur(h, 0.7) + 0.22 * noise((170, 170), rng), 2.6


def knit(rng):
    """Chunky knitting: rows of V's, two strands leaning to each other."""
    cols, rows = 20, 24
    y, x = np.mgrid[0:N, 0:N] / N
    u, v = x * cols + (noise((5, 5), rng, 2) - 0.5) * 0.35, y * rows + (noise((5, 5), rng, 2) - 0.5) * 0.35
    fu = u - np.floor(u)
    side = np.where(fu < 0.5, 1.0, -1.0)
    across = np.where(fu < 0.5, fu, 1 - fu) * 2              # 0 at the wale's edge, 1 in its middle
    along = v + across * 0.85
    fv = along - np.floor(along)
    strand = np.clip(1 - ((fv - 0.5) / 0.5) ** 2, 0, 1) ** 0.5 * np.clip(1 - ((across - 0.5) / 0.56) ** 2, 0, 1) ** 0.5
    ply = 0.5 + 0.5 * np.sin((fv * 3.0 + across * 2.2 * side) * 2 * np.pi)
    fuzz = noise((150, 150), rng)
    return blur(strand * (0.86 + 0.14 * ply), 0.8) + 0.1 * fuzz, 3.6


def plaster(rng):
    """A wall rolled and trowelled: long flat strokes one over the other, a fine orange skin on them."""
    h = np.zeros((N, N))
    y, x = np.mgrid[0:N, 0:N]
    for _ in range(90):
        a = rng.uniform(0, np.pi)
        cx, cy, L, W, z = rng.uniform(0, N), rng.uniform(0, N), rng.uniform(70, 190), rng.uniform(22, 60), rng.uniform(-1, 1)
        dx, dy = (x - cx + N / 2) % N - N / 2, (y - cy + N / 2) % N - N / 2
        u, v = dx * np.cos(a) + dy * np.sin(a), -dx * np.sin(a) + dy * np.cos(a)
        w = np.clip(1.4 - np.maximum(np.abs(u) / L, np.abs(v) / W) * 1.4, 0, 1)
        w = w * w * (3 - 2 * w)
        h = h * (1 - w * 0.6) + (z + 0.25 * v / W) * w * 0.6
    skin = noise((64, 64), rng, 2)
    return ranked(blur(h, 2.0)) * 0.85 + 0.15 * skin, 5.0


def square(h, strength):
    """Lean and height as colours."""
    h = ranked(h, 0.2, 99.8)
    gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * strength
    gy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * strength
    k = 1 / np.sqrt(gx * gx + gy * gy + 1)
    return np.stack([0.5 - 0.5 * gx * k, 0.5 - 0.5 * gy * k, h], axis=2)


def main():
    rng = np.random.default_rng(31)
    made = [linen(rng), boucle(rng), rug(rng), knit(rng), plaster(rng)]
    sheet = np.concatenate([square(h, s) for h, s in made])
    path = ROOT / "web/public/textures/home_relief.webp"
    Image.fromarray(np.round(sheet * 255).astype(np.uint8)).save(path, "WEBP", quality=88, method=6)
    print(f"{path.name}: {sheet.shape[1]} x {sheet.shape[0]} px, {path.stat().st_size / 1e3:.0f} KB")
    if len(sys.argv) > 1:
        lit = []
        for h, s in made:
            q = square(h, s)
            n = q[..., :2] * 2 - 1
            z = np.sqrt(np.clip(1 - (n ** 2).sum(-1), 0, 1))
            light = np.clip(n[..., 0] * -0.45 + n[..., 1] * -0.55 + z * 0.7, 0, 1) * (0.45 + 0.55 * q[..., 2])
            lit.append(light)
        Image.fromarray(np.round(np.concatenate(lit, axis=1) * 255).astype(np.uint8)).save(sys.argv[1], quality=90)


if __name__ == "__main__":
    main()
