"""The light in the café at the church (code id `keet`), worked out beforehand: how much of each lamp and of the windows'
daylight reaches every spot of its rooms, with the shade under the tables and the light the walls and floors pass on.

  tools/.venv/Scripts/python.exe tools/keet_light.py [more.json [out.bin]]

Reads web/src/data/keet_rooms.json, keet_shell.json and keet_more.json; writes web/public/models/cafe_light.bin, a gzip
file: a line of JSON (the grid's size, its cell, the scales), then eight planes of bytes over the grid (u fastest, then
height, then v), each byte the step from the one before it. The planes: the lamps' light passed on by the surfaces (red,
green, blue), the lamps' own light, the way it comes from (x, y, z), the daylight. All but the way are stored as square
roots. world/cafeLook.ts reads it. Medium and up only.

How: the rooms are filled in on a grid of 4 cm; from the middle of every 12 cm cell of air 64 rays look round once, and
what each hits is kept, so the light can be passed on four times cheaply.
"""
import gzip
import json
import math
import sys
import time
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
MORE = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "web/src/data/keet_more.json"
OUT = Path(sys.argv[2]) if len(sys.argv) > 2 else ROOT / "web/public/models/cafe_light.bin"
rooms = json.loads((ROOT / "web/src/data/keet_rooms.json").read_text(encoding="utf-8"))
more = json.loads(MORE.read_text(encoding="utf-8"))
SIZE = (5.73, 2.80, 17.44)
F, G = .04, .12  # the fine cells that stop light, the cells that hold it
fine = tuple(math.ceil(s / F) for s in SIZE)
grid = tuple(math.ceil(s / G) for s in SIZE)
AIR, NET = 0, 1
OPAL, BULB, NET_C = "#efe6cf", "#ffd9a0", "#f1ede2"
TINT = {"wall": "#f4f1ec", "ceiling": "#f7f5f1", "tile": "#b3b4b3", "cement": "#b9a888", "wood": "#c9b79f", "oak": "#d9ad78", "bath": "#ededeb", "c": "#efede8", "concrete": "#9a9b99"}
palette, index = [np.zeros(3), np.zeros(3)], {}
solid = np.zeros(fine, np.uint8)


def shade(hex_):
    if hex_ not in index:
        c = np.array([int(hex_[k:k + 2], 16) / 255 for k in (1, 3, 5)])
        palette.append(np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4))
        index[hex_] = len(palette) - 1
    return index[hex_]


def fill(lo, hi, what):
    a = [max(0, min(fine[k] - 1, math.floor(lo[k] / F + .3))) for k in range(3)]
    b = [max(a[k] + 1, min(fine[k], math.ceil(hi[k] / F - .3))) for k in range(3)]
    solid[a[0]:b[0], a[1]:b[1], a[2]:b[2]] = what


for p in rooms["prisms"]:
    if p["m"] == "glassfix" or (p.get("v") == 0 and p["m"] != "wall"):
        continue
    us, vs = [q[0] for q in p["p"][0]], [q[1] for q in p["p"][0]]
    fill((min(us), p["y0"], min(vs)), (max(us), p["y1"], max(vs)), shade(p.get("c") or TINT[p["m"]]))
# The doors that stand shut: the front and the back one, the corridor's, the toilets'.
for lo, hi, c in (((4.26, 0, .15), (5.2, 2.09, .2), "#f1f0ea"), ((.15, 0, 12.05), (.2, 2.26, 12.95), "#5a3a2a"), ((2.73, 0, 12.05), (2.77, 2.05, 12.95), "#4a2e1c"),
                  ((2.73, 0, 13.5), (2.77, 2.05, 14.4), "#4a2e1c"), ((1.68, 0, 14.63), (2.58, 2.05, 14.67), "#4a2e1c"), ((.42, 0, 14.63), (1.32, 2.05, 14.67), "#4a2e1c")):
    fill(lo, hi, shade(c))

lamps = []  # (points, power, only downwards)
for p in rooms["parts"] + more["dressing"]:
    kind, colour = p[0], next(x for x in p[1:] if isinstance(x, str))
    if colour in (OPAL, BULB):
        if kind == "b":  # the pool table's long lamp
            n = 6
            pts = [(p[1] + p[4] * ((k + .5) / n - .5), p[2] - .03, p[3]) for k in range(n)]
            lamps.append((np.array(pts), 1.35, True))
        else:
            r, h = max(q[0] for q in p[4]), max(q[1] for q in p[4])
            if r < .01:
                continue  # a candle's flame: too little
            mid = np.array([p[1], p[2] + h / 2, p[3]])
            ring = np.array([(0, -1, 0), (.8, -.4, 0), (-.8, -.4, 0), (0, -.4, .8), (0, -.4, -.8), (0, .6, 0)]) * max(r, .04)
            power = .5 if colour == BULB else 1.25 if r > .15 else .8 if r > .1 else .55 if r > .08 else .3
            lamps.append((mid + ring, power, False))
        continue
    if kind == "b":
        fill((p[1] - p[4] / 2, p[2], p[3] - p[6] / 2), (p[1] + p[4] / 2, p[2] + p[5], p[3] + p[6] / 2), shade(colour))
    elif kind == "l":
        prof = p[4]
        for (r0, h0), (r1, h1) in zip(prof, prof[1:]):
            r = max(r0, r1)
            if r < .05:
                continue
            for y in np.arange(min(h0, h1), max(h0, h1) + .001, F):
                for x in np.arange(-r, r + .001, F):
                    z = math.sqrt(max(0, r * r - x * x))
                    fill((p[1] + x - .02, p[2] + y, p[3] - z), (p[1] + x + .02, p[2] + y + .02, p[3] + z), shade(colour))
    elif kind in "rk":
        a, b = np.array(p[1:4]), np.array(p[4:7])
        thick = p[7] if kind == "r" else max(p[7], p[8]) / 2
        if thick < .025:
            continue
        for t in np.linspace(0, 1, max(2, int(np.linalg.norm(b - a) / F) + 1)):
            q = a + (b - a) * t
            half = (thick, thick if kind == "r" else p[8] / 2, thick)
            fill(q - half, q + half, shade(colour))
    elif kind == "s":
        fill((min(p[1], p[3]) - .01, p[5], min(p[2], p[4]) - .01), (max(p[1], p[3]) + .01, p[6], max(p[2], p[4]) + .01), NET if colour == NET_C else shade(colour))
colours = np.array(palette)
flat = solid.ravel()

ii = np.stack(np.meshgrid(*[np.arange(n) for n in grid], indexing="ij"), -1).reshape(-1, 3)
spots = (ii + .5) * G
cell = np.minimum((spots / F).astype(np.int32), np.array(fine) - 1)
air = flat[np.ravel_multi_index(cell.T, fine)] == AIR
rooms_only = np.zeros(len(spots), bool)
for u0, v0, u1, v1 in ((.14, .14, 5.59, 7.61), (.14, 7.61, 5.59, 17.3)):
    rooms_only |= (spots[:, 0] > u0) & (spots[:, 0] < u1) & (spots[:, 2] > v0) & (spots[:, 2] < v1)
live = np.flatnonzero(air & rooms_only & (spots[:, 1] < 2.75))
print(f"{len(live)} of {len(spots)} cells hold air; {len(lamps)} lamps", flush=True)


def march(pos, way, far):
    """Each ray to the first thing in its way: what that is (0: it got `far`, or left the café), and the light's cell just before it."""
    n = len(pos)
    hit = np.zeros(n, np.uint8)
    before = np.zeros(n, np.int32)
    out = np.zeros(n, bool)
    at = np.arange(n)
    p, w, f = pos.astype(np.float32), way.astype(np.float32) * F, np.broadcast_to(np.asarray(far, np.float32), n).copy()
    size, gs = np.array(fine, np.float32) * F, np.array(grid)
    travelled = 0.0
    while len(at):
        prev = p
        p = p + w
        travelled += F
        gone = ((p < 0) | (p >= size)).any(1)
        c = np.clip((p / F).astype(np.int32), 0, np.array(fine) - 1)
        what = flat[(c[:, 0] * fine[1] + c[:, 1]) * fine[2] + c[:, 2]]
        what[gone] = 0
        stop = gone | (what > 0) | (travelled >= f)
        if stop.any():
            s = at[stop]
            hit[s] = what[stop]
            out[s] = gone[stop]
            g = np.minimum((prev[stop] / G).astype(np.int32), gs - 1)
            before[s] = (g[:, 0] * grid[1] + g[:, 1]) * grid[2] + g[:, 2]
            keep = ~stop
            at, p, w, f = at[keep], p[keep], w[keep], f[keep]
    return hit, before, out


t0 = time.time()
N = len(spots)
direct, way = np.zeros(N), np.zeros((N, 3))
for pts, power, down in lamps:
    for q in pts:
        d = q - spots[live]
        r = np.maximum(np.linalg.norm(d, axis=1), 1e-3)
        near = np.flatnonzero((r < 5.2) & ((d[:, 1] > .02) | (not down)))
        dirs = d[near] / r[near, None]
        hit, _, out = march(spots[live[near]], dirs, np.maximum(r[near] - .13, .001))
        seen = (hit <= NET) & ~out
        e = power / len(pts) * seen / (r[near] ** 2 + .06)
        if down:
            e *= 2.2 * dirs[:, 1]
        e *= np.clip((5.2 - r[near]) / 1.5, 0, 1)
        np.add.at(direct, live[near], e)
        np.add.at(way, live[near], e[:, None] * dirs)
print(f"lamps {time.time() - t0:.0f} s", flush=True)

RAYS = 64
k = np.arange(RAYS) + .5
ph, th = np.arccos(1 - 2 * k / RAYS), math.pi * (1 + 5 ** .5) * k
round_ = np.stack([np.cos(th) * np.sin(ph), np.cos(ph), np.sin(th) * np.sin(ph)], 1)
hits, cells, outs = [], [], []
for w in round_:
    h, c, o = march(spots[live], np.broadcast_to(w, (len(live), 3)), 20)
    hits.append(h), cells.append(c), outs.append(o)
hits, cells, outs = np.array(hits), np.array(cells), np.array(outs)
print(f"rays {time.time() - t0:.0f} s", flush=True)
WARM = np.array([1.0, .8, .56])
passed, day = np.zeros((N, 3)), np.zeros(N)
grey = colours @ np.array([.3, .59, .11])
for _ in range(4):
    source = direct[:, None] * .5 * WARM + passed
    new = np.zeros((len(live), 3))
    sky = np.zeros(len(live))
    for h, c, o in zip(hits, cells, outs):
        new += colours[h] * source[c]
        sky += np.where(o, 1.0, np.where(h == NET, .55, grey[h] * day[c]))
    passed[live], day[live] = new / RAYS, sky / RAYS

# The cells in walls and furniture take their neighbours' light, so a surface that reads between two cells isn't darkened.
known = np.zeros(N, bool)
known[live] = True
data = np.concatenate([passed, direct[:, None], way / np.maximum(direct, 1e-6)[:, None], day[:, None]], 1).reshape(*grid, 8)
known = known.reshape(grid)
for _ in range(4):
    total, count = np.zeros_like(data), np.zeros(grid)
    for axis in range(3):
        for step in (1, -1):
            ok = np.roll(known, step, axis)
            edge = [slice(None)] * 3
            edge[axis] = 0 if step == 1 else -1
            ok[tuple(edge)] = False
            total += np.roll(data, step, axis) * ok[..., None]
            count += ok
    fresh = ~known & (count > 0)
    data[fresh] = total[fresh] / count[fresh][:, None]
    known |= fresh

# Softened a little: 64 rays leave a grain, which costs more to send than it says.
for i in (0, 1, 2, 4, 5, 6, 7):
    for axis in range(3):
        near = [np.roll(known, s, axis) for s in (1, -1)]
        for n, s in zip(near, (1, -1)):
            edge = [slice(None)] * 3
            edge[axis] = 0 if s == 1 else -1
            n[tuple(edge)] = False
        both = 2.0 + near[0] + near[1]
        data[..., i] = np.where(known, (2 * data[..., i] + np.roll(data[..., i], 1, axis) * near[0] + np.roll(data[..., i], -1, axis) * near[1]) / both, 0)

scale = {"passed": float(np.percentile(data[..., :3][known], 99.8)), "direct": 6.0, "day": float(np.percentile(data[..., 7][known], 99.8))}
planes = [np.sqrt(np.clip(data[..., i] / scale["passed"], 0, 1)) for i in range(3)]
planes.append(np.sqrt(np.clip(data[..., 3] / scale["direct"], 0, 1)))
planes += [data[..., i] * .5 + .5 for i in (4, 5, 6)]
planes.append(np.sqrt(np.clip(data[..., 7] / scale["day"], 0, 1)))
body = b""
for i, p in enumerate(planes):
    steps = 63 if 4 <= i <= 6 else 255  # the way needs no more
    b = np.round(np.round(p.transpose(2, 1, 0) * steps) * (255 / steps)).astype(np.uint8).ravel()  # u fastest, then height, then v
    body += np.diff(b, prepend=np.uint8(0)).tobytes()
head = json.dumps({"size": grid, "cell": G, **{k: round(v, 5) for k, v in scale.items()}}).encode() + b"\n"
OUT.write_bytes(gzip.compress(head + body, 9, mtime=0))
print(f"{time.time() - t0:.0f} s; scales {scale}; median lamps {np.median(direct[live]):.3f}, passed on {np.median(passed[live]):.3f}, day {np.median(day[live]):.3f}; {OUT.stat().st_size / 1024:.0f} KB")
