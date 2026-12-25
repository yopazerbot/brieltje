"""The fine pieces of the house on the field side, for computers (Medium and up; web/src/world/houseFine.ts): its slats one by
one, clear glass with simple rooms behind it, the picnic table's folded plates, lamps under the canopy, and the small tree and
the hedge leaf by leaf. They take the place of the plain shapes in the house's own model (tools/field_house.py: `..._plain_small`).

  blender -b --python-exit-code 1 -P tools/field_house_fine.py

Reads data/field_house.json (run tools/field_house.py first). Writes web/public/models/field_house_fine.glb and
data/field_house_probes.json: thin strips beside the furniture and the slats that only tools/house_light.py knows. Run that one next.

The rooms. A window painted with a made-up room (world/glassLook.ts) holds from the front, but not where one looks through a glass
corner and out at the other side. So behind this house's panes stand real rooms: walls, floor and ceiling, cupboards, a counter, a
table, a sofa, curtains, lamps. All of it is made up and plain: nobody's home. Their light is in the house's light picture, worked out in
Blender: by day what falls in through the panes, in the evening the rooms' own lamps, which light the terrace through the glass too.
A thing in a room has no place of its own in that picture; its corners read the strip next to it that looks the same way.

Kit axes: x is u (along the front), y up from the slab, z is v (into the garden).
"""
import json
import math
import random
import sys
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
import field_garden as green  # noqa: E402
from glb_out import write  # noqa: E402
from light_places import light_places  # noqa: E402
from sparrenhof_kit import Kit, Palette, curve, ears, unit  # noqa: E402

HOUSE = json.loads((ROOT / "data/field_house.json").read_text(encoding="utf-8"))
OUT = ROOT / "web/public/models/field_house_fine.glb"
PROBES = ROOT / "data/field_house_probes.json"
SITE, LIGHT, HIGH = HOUSE["site"], HOUSE["light"], HOUSE["storeys"]
Z0 = HOUSE["floor"]["model"]
SOFFIT, PITCH = HIGH["soffit"], HOUSE["pitch"]
PANES = {p["id"]: p for p in HOUSE["panes"]}
W, H = LIGHT["size"]
TAU = math.tau

# --- what things are made of: colour, kind (web/src/world/houseFine.ts), roughness, metalness -----------------------------------
KINDS = ["plain", "wood", "cloth", "stone", "rust", "leaf", "glow", "rings", "panel", "bark", "rope", "xmas", "fir", "gap"]
C = HOUSE["colours"]
MATS = {
    # outside
    **{f"slat{i}": (c, "wood", .74, 0) for i, c in enumerate(C["slats"])},
    "slat_back": ("#917662", "gap", .74, 0), "black": (C["black"], "plain", .6, 0), "timber": (C["timber"], "wood", .66, 0), "timber2": ("#b88d69", "wood", .66, 0),
    "plate": ("#c3c7ca", "plain", .4, .12), "plate_pale": ("#dfe2e4", "plain", .4, .08), "steel": ("#a9adb0", "plain", .34, 1), "lens": ("#ffd6a0", "glow", .4, 0), "lens_cool": ("#ffe2bd", "glow", .4, 0),
    "pump": ("#d2d2cd", "plain", .5, 0), "grille": ("#2c2e30", "plain", .6, 0), "stem": ("#cbbda7", "bark", .85, 0), "twig": ("#8f8069", "bark", .9, 0), "core": ("#1b2612", "plain", 1, 0),
    **{f"tree{i}": (c, "leaf", .55, 0) for i, c in enumerate(("#3f4f31", "#53663f", "#677b4d", "#7f925f", "#9aaa79"))},
    **{f"hedge{i}": (c, "leaf", .42, 0) for i, c in enumerate(("#2a3f19", "#3a5524", "#4e6b2e", "#677f3a", "#84964b"))},
    # inside
    "wall": ("#dcd8d0", "plain", .95, 0), "wall_dark": ("#5d5850", "plain", .95, 0), "ceiling": ("#e6e3dc", "plain", .95, 0), "floor": ("#a9a298", "stone", .55, 0), "oak_floor": ("#a88c69", "wood", .6, 0),
    "front": ("#35322e", "plain", .55, 0), "oak": ("#96734c", "wood", .55, 0), "case": ("#b08c60", "wood", .6, 0), "top": ("#cdc8be", "stone", .35, 0), "sofa": ("#8d877c", "cloth", .95, 0), "sofa_dark": ("#5b5a57", "cloth", .95, 0),
    "linen": ("#cfc7b8", "cloth", .95, 0), "rug": ("#9c9384", "cloth", 1, 0), "seat": ("#6c5a48", "cloth", .9, 0), "brass": ("#b0894a", "plain", .3, 1), "shade": ("#d8cdb9", "cloth", .9, 0),
    "white": ("#dedbd4", "plain", .5, 0), "screen": ("#0c0d0f", "plain", .1, 0), "pot": ("#8b857b", "stone", .85, 0), "soil": ("#2a221b", "stone", 1, 0), "film": ("#a4abb4", "plain", .6, 0),
    **{f"book{i}": (c, "plain", .8, 0) for i, c in enumerate(("#6b3a2c", "#2f4450", "#b9ad97", "#4d5a45", "#8a7a5e", "#262729", "#a45f3a"))},
    **{f"plant{i}": (c, "leaf", .45, 0) for i, c in enumerate(("#2c4424", "#3f5d31", "#557541"))},
    "glass": ("#dfe9e8", "plain", .03, 0),
    "fir": ("#364229", "fir", .7, 0), "xmas": ("#ffc27a", "xmas", .4, 0),
}
k = Kit(False, 23, Palette(MATS))
k.cut = 2.5  # the sun lights these pixel by pixel: no corners needed along a straight piece
rnd = random.Random(8)

# --- places in the light's picture ---------------------------------------------------------------------------------------------
shell = []    # the rooms' own faces: (corners [(u, v, y)], the way they look, material, turned grain)
strips = []   # what only the light tool sees: corners [(u, v, y)] of a thin quad
flipped = []  # and whether its corners have to go round the other way to look outwards
users = []    # who reads which strip: (group, from corner, to corner, [strips by way])
through = []  # what comes through linen: [strip, the one behind it, how much of its light]


def strip_at(p, a, b, n):
    """A thin quad that looks along `n`, for the light tool; its number. (Kit axes: a mirror of the world, so it goes round the other way.)"""
    strips.append(tuple((q[0], q[2], q[1]) for q in (p, p + a, p + a + b, p + b)))
    flipped.append(float(np.cross(a, b) @ np.asarray(n, float)) > 0)
    return len(strips) - 1


class item:
    """What is built inside reads its light from strips beside it: one on top, one along each side. `sheet`: a wall of slats
    or a curtain instead, one face as large as itself: (corner, along, up, the way it looks)."""

    room = "within"  # where a thing goes that names no group: "inside" where the sun comes in, as those throw shadows, else "within"

    def __init__(self, group=None, sheet=None, gap=.05):
        self.group, self.sheet, self.gap = group or item.room, sheet, gap

    def __enter__(self):
        self.start = {g: k.groups.get(g, {"n": 0})["n"] for g in (self.group, self.group + ":cut")}
        self.was, k.group = k.group, self.group
        return k

    def __exit__(self, *_):
        k.group = self.was
        new = {g: n for g, n in self.start.items() if k.groups.get(g, {"n": 0})["n"] > n}
        P = np.concatenate([np.concatenate(k.groups[g]["P"])[n:] for g, n in new.items()])
        lo, hi = P.min(0), P.max(0)
        mine = []
        if self.sheet:
            p, a, b, n = (np.asarray(v, float) for v in self.sheet)
            mine.append((strip_at(p, a, b, n), p, a, b, None))
        else:
            mid, wide, d = (lo + hi) / 2, .07, self.gap
            long = 0 if hi[0] - lo[0] >= hi[2] - lo[2] else 2
            def strip(axis, sign, along):
                """A thin quad before the side that looks along `axis`, running along `along`."""
                p, a = mid.copy(), np.zeros(3)
                p[axis] = (hi if sign > 0 else lo)[axis] + sign * d
                half = max((hi[along] - lo[along]) / 2 - .02, .08)
                p[along] -= half
                a[along] = 2 * half
                b = np.zeros(3)
                other = 3 - axis - along
                b[other], p[other] = wide, p[other] - wide / 2
                n = np.zeros(3)
                n[axis] = sign
                mine.append((strip_at(p, a, b, n), p, a, b, (axis, sign)))
            strip(1, 1, long)
            for axis, along in ((0, 2), (2, 0)):
                for sign in (-1, 1):
                    strip(axis, sign, along)
        for g, n in new.items():
            users.append((g, n, k.groups[g]["n"], mine))


def wall(a, b, inside, y0, y1, holes=(), mat="wall"):
    """A room's wall from a to b (u, v), seen from the point `inside`, with its holes [(from, to along it, from, to in height)]."""
    a, b = np.array(a, float), np.array(b, float)
    L = float(np.linalg.norm(b - a))
    t = (b - a) / L
    n = np.array([t[1], -t[0]])
    if n @ (np.array(inside) - a) < 0:
        n = -n
    cells = [(0.0, L, y0, y1)]
    for s0, s1, h0, h1 in holes:
        cut = []
        for c0, c1, d0, d1 in cells:
            p0, p1, q0, q1 = max(c0, s0), min(c1, s1), max(d0, h0), min(d1, h1)
            if p0 >= p1 or q0 >= q1:
                cut.append((c0, c1, d0, d1))
                continue
            cut += [r for r in ((c0, p0, d0, d1), (p1, c1, d0, d1), (p0, p1, d0, q0), (p0, p1, q1, d1)) if r[1] - r[0] > 1e-3 and r[3] - r[2] > 1e-3]
        cells = cut
    for s0, s1, h0, h1 in cells:
        p, q = a + t * s0, a + t * s1
        shell.append(([(*p, h0), (*q, h0), (*q, h1), (*p, h1)], (n[0], 0, n[1]), mat, False))


def room(ring, y0, y1, open_=(), floor="floor", ceiling="ceiling", mats=None, under=None):
    """A room over the ring [(u, v)]: walls but where `open_` says so ({side's number: holes or True}), floor, ceiling.
    `under`: the floor's own ring, where it stops at the terrace's slab that comes in under the glass."""
    mid = np.mean(ring, axis=0)
    for i, a in enumerate(ring):
        b = ring[(i + 1) % len(ring)]
        o = dict(open_).get(i, ())
        if o is True:
            continue
        s = area(ring)
        way = np.array([-(b[1] - a[1]), b[0] - a[0]]) * (1 if s > 0 else -1)
        wall(a, b, (np.array(a) + np.array(b)) / 2 + way, y0, y1, o, dict(mats or {}).get(i, "wall"))
    shell.append(([(*p, y0) for p in (under or ring)], (0, 1, 0), floor, True))
    shell.append(([(*p, y1) for p in ring], (0, -1, 0), ceiling, False))
    return mid


def area(ring):
    return sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(ring, ring[1:] + ring[:1])) / 2


# --- outside: the slats ----------------------------------------------------------------------------------------------------------
GAP = .023


def slat(p, q, back, y0, y1, mat):
    """One upright board from p to q (u, v) in the wall's face, `back` the way it is deep: its front and its two sides."""
    p, q, back = (np.array([c[0], 0, c[1]], float) for c in (p, q, back))
    t = unit(q - p)
    up = np.array([0, y1 - y0, 0])
    base = np.array([0, y0, 0])
    P, N, T, F = [], [], [], []
    run, cut = rnd.uniform(0, 3), rnd.uniform(0, 20)  # its own piece out of the wood
    for a, b, n in ((p + back, p, -t), (p, q, -unit(back)), (q, q + back, t)):
        at, w = len(P), float(np.linalg.norm(b - a))
        P += [a + base, b + base, b + base + up, a + base + up]
        N += [n] * 4
        T += [(cut + y0, run), (cut + y0, run + w), (cut + y1, run + w), (cut + y1, run)]
        F += [(at, at + 1, at + 2), (at, at + 2, at + 3)]
        run += w
    k.add(P, N, T, F, mat)


for r in HOUSE["slats"]:
    a, b, out = np.array(r["a"], float), np.array(r["b"], float), np.array(r["out"], float)
    L = float(np.linalg.norm(b - a))
    t = (b - a) / L
    n = max(1, round((L + GAP) / PITCH))
    step = (L + GAP) / n
    y0, y1 = r["y0"], r["y1"]
    A3 = lambda s, y, d=0.0: np.array([a[0] + t[0] * s - out[0] * d, y, a[1] + t[1] * s - out[1] * d])
    with item("things", sheet=(A3(0, y0, -.012), A3(L, y0, -.012) - A3(0, y0, -.012), (0, y1 - y0, 0), (out[0], 0, out[1]))):
        for i in range(n):
            s0 = i * step
            slat(A3(s0, 0)[[0, 2]], A3(s0 + step - GAP, 0)[[0, 2]], -out * .024, y0, y1, f"slat{rnd.choice((0, 0, 1, 1, 2, 3))}")
        # The dark behind them. From further off, where a slat is a pixel or two and the lines would crawl, the game brings it forward over them, with
        # their colour and lines as fine as a pixel can hold (world/houseFine.ts, the kind "gap": a place across it counts 65 mm a slat).
        k.add([A3(0, y0 - .02, .031), A3(L, y0 - .02, .031), A3(L, y1 + .02, .031), A3(0, y1 + .02, .031)], [(out[0], 0, out[1])] * 4,
              [(y0, 0), (y0, L / step * .065), (y1, L / step * .065), (y1, 0)], [(0, 1, 2), (0, 2, 3)], "slat_back")
# The black panels beside the upper windows: fine upright ribs.
for r in HOUSE["ribs"]:
    p, q, out = np.array(r["p"], float), np.array(r["q"], float), np.array(r["out"], float)
    L = float(np.linalg.norm(q[:2] - p[:2]))
    t = (q[:2] - p[:2]) / L
    n = round(L / .05)
    for i in range(n):
        s = (i + .5) * L / n
        c = p[:2] + t * s + out * .016
        slat(c - t * .011, c + t * .011, -out * .016, p[2], q[2], "black")

# --- the glass ---------------------------------------------------------------------------------------------------------------------
with k.into("glass"):
    for p in HOUSE["panes"]:
        a, b, out = np.array(p["a"], float), np.array(p["b"], float), np.array(p["out"], float)
        k.quad((a[0], p["y0"], a[1]), (b[0] - a[0], 0, b[1] - a[1]), (0, p["y1"] - p["y0"], 0), (out[0], 0, out[1]), "glass")

# --- the picnic table: boards on two folded plates (its published size: 2.38 x 1.63 x 0.74 m) -------------------------------------


def plate(points, mat, thick=.007):
    """A flat piece of plate with a few corners, its two faces and its edges."""
    p = np.asarray(points, float)
    n = unit(np.cross(p[1] - p[0], p[2] - p[0]))
    long = unit(p[1] - p[0])
    side = np.cross(n, long)
    flat = np.stack([p @ long, p @ side], 1)
    tri = ears(flat if area([tuple(q) for q in flat]) > 0 else flat[::-1])
    if area([tuple(q) for q in flat]) < 0:
        tri = [tuple(len(p) - 1 - i for i in f) for f in tri]
    for s in (-1, 1):
        k.add(p + n * s * thick / 2, [n * s] * len(p), flat, tri, mat)
    for i, a in enumerate(p):
        b = p[(i + 1) % len(p)]
        m = unit(np.cross(b - a, n))
        m = m if m @ (a - p.mean(0)) > 0 else -m
        k.add([a - n * thick / 2, b - n * thick / 2, b + n * thick / 2, a + n * thick / 2], [m] * 4, [(0, 0), (1, 0), (1, thick), (0, thick)], [(0, 1, 2), (0, 2, 3)], mat)


(tu, tv), (long, broad, high), bench = SITE["table"]["at"], SITE["table"]["size"], SITE["table"]["bench"]
with item("things"), k.at(tu, 0, tv):
    e0 = long / 2
    for i in range(5):
        z = -.4 + i * .1615
        k.box(-e0 + .1, e0 - .1, high - .036, high, z, z + .154, "timber" if i % 2 else "timber2", r=.004, grain="x")
    for s in (-1, 1):
        for i in range(2):
            z = sorted((s * (.472 + i * .173), s * (.638 + i * .173)))
            k.box(-e0 + .02, e0 - .02, bench - .034, bench, *z, "timber" if (i + s) % 2 else "timber2", r=.004, grain="x")
    for z in (-.25, .25):
        k.box(-e0 + .13, e0 - .13, high - .066, high - .036, z - .025, z + .025, "plate", r=.002)
    for e in (-1, 1):
        for s in (-1, 1):
            X = lambda x, y, z: (e * x, y, s * z)
            fold = X(e0 - .056, .3, .526)
            plate([X(e0 - .13, .7, .1), X(e0 - .13, .7, .4), X(e0, 0, .62), X(e0, 0, .36)], "plate")
            plate([X(e0, 0, .62), X(e0 + .02, 0, .73), X(e0, .416, .815), X(e0 - .075, .416, .5), fold], "plate_pale")

# --- lamps, the wall's small things ------------------------------------------------------------------------------------------------
for l in LIGHT["lamps"]:
    u, v, y = l["at"]
    if l["kind"] == "spot":
        with k.into("within"):  # they throw no shadow: a rim of 6 mm drew blots down the slats
            k.lathe([(.03, y - .001), (.036, y - .006), (.047, y - .006), (.05, y)], "white" if l.get("room") else "black", 14, u, v)
            k.lathe([(0, y - .003), (.03, y - .003)], "lens", 14, u, v)
    elif l["kind"] == "wall":
        du, dv = l["way"]
        with k.at(u, y, v, turn=math.degrees(math.atan2(-du, dv))):
            k.box(-.04, .04, -.08, .08, .0, .07, "black", r=.003)
            for s in (-1, 1):
                k.lathe([(0, s * .081), (.022, s * .081)][::-s], "lens", 10, 0, .038)
    elif l["kind"] == "down":  # its box is in the house's own model
        k.lathe([(0, y - .081), (.028, y - .081)], "lens", 14, u + l["way"][0] * .056, v + l["way"][1] * .056)
pu0, pu1, pv0, pv1, ptop = SITE["pump"]
with k.at((pu0 + pu1) / 2, 0, (pv0 + pv1) / 2):  # the heat pump's grille, before the plain box
    d = (pu1 - pu0) / 2
    for i in range(9):
        k.box(d + .004, d + .016, .2 + i * .058, .216 + i * .058, -.4, .28, "grille", r=.001)
    k.lathe([(.225, 0), (.235, .012), (.245, .012), (.25, 0)], "grille", 24) if False else None
k.box(-.03, -.012, .95, 1.25, 1.62, 1.645, "steel", r=.004)      # the black door's handle beside the slim pane
k.box(9.972, 9.99, .8, 1.3, 8.74, 8.765, "steel", r=.004)        # and the side door's: a bar on two feet
for y in (.86, 1.24):
    k.box(9.95, 9.974, y - .008, y + .008, 8.745, 8.76, "steel", r=.002)

# --- the tree and the hedge, leaf by leaf --------------------------------------------------------------------------------------------


def leafy(p, way, size, mat, face, wide=.42, fold=.3):
    """A leaf at p along `way`, folded along its rib, its light that of the green it is part of (`face`); the shader cuts its outline."""
    p, way, face = np.asarray(p, float), unit(way), unit(face)
    side = unit(np.cross(way, face) + np.array([1e-5, 0, 2e-5]))
    up = np.cross(side, way)
    up = up if up @ face > 0 else -up
    w, P, T, N = size * wide, [], [], []
    for s in (0, 1):
        c = p + way * size * s - np.array([0, size * .16 * s, 0])
        for q in (-1, 0, 1):
            P.append(c + side * q * w + up * abs(q) * w * fold)
            T.append((.1 * s, 1 + .05 * q))
            N.append(up * .45 + face * .75 - side * q * .25)
    with k.into("things:cut"):
        k.add(P, N, T, [(0, 1, 4), (0, 4, 3), (1, 2, 5), (1, 5, 4)], mat, raw=True)


K3 = lambda p: np.array([p[0], p[2], p[1]], float)  # (u, v, y) in kit axes
foot = np.array([SITE["tree"][0], 0, SITE["tree"][1]])
for points, r0, r1 in green.STEMS:
    line = curve([foot + K3(p) for p in points], 3)
    k.sweep(line, 1.0, "stem", sides=6, scale=np.linspace(r0, r1, len(line)), caps=False)
for a, b, c in green.twigs():
    line = curve([foot + K3(p) for p in (a, b, c)], 2)
    k.sweep(line, 1.0, "twig", sides=3, scale=np.linspace(.0055, .0018, len(line)), caps=False)
for p, way, size, tone in green.tree_leaves(50, .054):  # small ones: flat, two triangles each
    p, way, face = foot + K3(p), unit(K3(way)), unit(K3(green.outwards(p)))
    side = unit(np.cross(way, face) + np.array([1e-5, 0, 2e-5])) * size * .31
    tip = p + way * size - np.array([0, size * .2, 0])
    with k.into("crown:cut"):  # a mesh of their own, in no order: the game draws as many as the date leaves on the tree
        k.add([p - side, p + side, tip + side, tip - side], [unit(face * .8 + np.array([0, .4, 0]) + q * side / size) for q in (-1, 1, 1, -1)], [(0, .95), (0, 1.05), (.1, 1.05), (.1, .95)],
              [(0, 1, 2), (0, 2, 3)], f"tree{min(4, int(tone * 5))}", raw=True)
hu0, hu1, hv0, hv1, htop = SITE["hedge"]
k.cushion(hu0 + .11, hu1 - .11, -.12, htop - .13, hv0 + .11, hv1 - .11, "core", r=.1, seg=2)
for p, way, size, tone, face in green.hedge_leaves(1700, .125, seed=21):  # darker, flat ones further in, so that no bare core shows between the others
    p, way, face = K3(p) - unit(K3(face)) * .055, unit(K3(way)), unit(K3(face))
    side = unit(np.cross(way, face) + np.array([1e-5, 0, 2e-5])) * size * .3
    with k.into("things:cut"):
        k.add([p - side, p + side, p + side + way * size, p - side + way * size], [face + np.array([0, .3, 0])] * 4, [(0, .95), (0, 1.05), (.1, 1.05), (.1, .95)],
              [(0, 1, 2), (0, 2, 3)], f"hedge{min(1, int(tone * 3))}", raw=True)
for p, way, size, tone, face in green.hedge_leaves(4300, .092):
    leafy(K3(p), K3(way), size, f"hedge{min(4, int(tone * 5))}", K3(face) + np.array([0, .4, 0]), .31)

# --- the rooms ------------------------------------------------------------------------------------------------------------------------
CEIL, UP0, UP1 = 2.69, HIGH["first"] + .012, 6.19
IN = .1  # so far the terrace's slab comes in under the walls and the glass
# The long room: a counter along the field, a table, a sofa behind the glass corner, up to the garden's end.
living = [(.04, 3.35), (6.4, 3.35), (6.4, 9.9), (9.7, 9.9), (9.7, 14.78), (4.03, 14.78), (4.03, 11.97), (1.23, 11.97), (1.23, 7.74), (.3, 7.74), (.3, 7.35), (.04, 7.35)]
room(living, .004, CEIL, {5: [(.15, 2.78, 0, CEIL)], 6: True, 7: True, 11: True}, under=[(IN, 3.35), (6.4, 3.35), (6.4, 9.9), (9.7, 9.9), (9.7, 14.78), (4.0 + IN, 14.78), (4.0 + IN, 12.0 - IN), (1.2 + IN, 12.0 - IN),
     (1.2 + IN, 7.6), (IN, 7.6)], mats={1: "wall_dark"})
# The front room behind the big pane to the lane.
room([(4.3, .19), (9.7, .19), (9.7, 3.2), (4.1, 3.2), (4.1, .19)], .004, CEIL, {0: [(0, 3.37, .3, 2.66)], 4: [(0, .12, .3, 2.66)]}, floor="oak_floor")
# The hall with its slim pane, and the back hall behind the wide pane towards the main house.
room([(.04, 1.1), (4.1, 1.1), (4.1, 3.2), (.04, 3.2)], .004, CEIL, {3: [(.15, .73, 0, CEIL)]}, under=[(IN, 1.1), (4.1, 1.1), (4.1, 3.2), (IN, 3.2)])
room([(6.55, 3.35), (9.9, 3.35), (9.9, 9.75), (6.55, 9.75)], .004, CEIL, {1: [(2.42, 5.28, 0, CEIL)]})
# Upstairs one mostly sees ceilings.
room([(.115, 1.2), (4.6, 1.2), (4.6, 5.0), (.115, 5.0)], UP0, UP1, {3: [(1.0, 3.5, UP0, UP1)]}, floor="oak_floor")
room([(.3, 5.15), (3.2, 5.15), (3.2, 7.555), (.3, 7.555)], UP0, UP1, {2: [(1.25, 1.72, UP0, UP1)]}, floor="oak_floor")
room([(2.315, 7.9), (5.8, 7.9), (5.8, 11.7), (2.315, 11.7)], UP0, UP1, {3: [(.13, 2.67, UP0, UP1)]}, floor="oak_floor")
room([(5.95, 7.9), (9.7, 7.9), (9.7, 11.805), (5.95, 11.805)], UP0, UP1, {2: [(1.37, 3.37, UP0, UP1)]}, floor="oak_floor")
room([(6.8, 1.075), (9.7, 1.075), (9.7, 4.6), (6.8, 4.6)], UP0, UP1, {0: [(.73, 1.73, UP0, UP1)]}, floor="oak_floor")


def between(a, b, y0, y1, out):
    """The gap between a room's ceiling and its window's head: dark."""
    k.quad((a[0], y0, a[1]), (b[0] - a[0], 0, b[1] - a[1]), (0, y1 - y0, 0), out, "black")


with k.into("within"):
    for p in HOUSE["panes"]:
        if p["y0"] > 3:
            a, b, out = np.array(p["a"], float), np.array(p["b"], float), np.array(p["out"], float)
            d = -out * .012
            between(a + d, b + d, UP1 - .005, p["y1"] + .02, (out[0], 0, out[1]))


def curtain(a, b, y0, y1, out, mat="linen", wave=.115, deep=.045):
    """A linen curtain hanging in folds from a to b (u, v), seen from both sides."""
    a, b, out = (np.array([q[0], 0, q[1]], float) for q in (a, b, out))
    L = float(np.linalg.norm(b - a))
    folds = max(2, round(L / wave))
    q = rnd.random() * 9

    def at(s, t):
        f = math.sin(s * folds * TAU + .5 * math.sin(s * 13 + q)) * deep * (.8 + .3 * math.sin(s * 7 + q))
        return a + (b - a) * (s + .006 * math.sin(s * folds * TAU * 2 + q) * (1 - t)) + out * f * (.75 + .25 * (1 - t)) + np.array([0, y0 + (y1 - y0) * t, 0])
    for side in (-1, 1):  # what the room sees of it, and what the window does
        with item(sheet=(a + out * side * (deep + .02) + np.array([0, y0, 0]), b - a, (0, y1 - y0, 0), out * side)):
            k.sheet(at, folds * 8, 1, mat, out=(a + b) / 2 - out * side * 50)
    i = len(strips) - 2
    through.extend(([i, i + 1, .55], [i + 1, i, .55]))


def pendant(u, v, y, top, r=.09, tall=.16, mat="black"):
    with item():
        with k.at(u, y, v):
            k.lathe([(r, 0), (r * .92, tall * .35), (r * .4, tall * .92), (.012, tall), (0, tall)], mat, 18)
            k.lathe([(0, .012), (r * .9, .012)], "lens_cool", 14)
            k.lathe([(.0025, tall), (.0025, top - y)], "black", 5)


def books(x0, x1, y, z0, z1):
    """Books on a shelf, some leaning, with gaps."""
    x = x0 + rnd.random() * .06
    while x < x1 - .05:
        if rnd.random() < .16:
            x += rnd.uniform(.08, .28)
            continue
        w, h = rnd.uniform(.014, .042), rnd.uniform(.17, .27)
        k.box(x, x + w, y, y + h, z0 + rnd.uniform(.02, .07), z1, f"book{rnd.randrange(7)}", r=.001)
        x += w + .001


def plant(u, v, tall=1.3, pot=.2, seed=1):
    """A big-leaved plant in a pale pot."""
    q = random.Random(seed)
    with item():
        with k.at(u, .004, v):
            k.lathe([(0, 0), (pot * .72, 0), (pot, .36), (pot * .93, .36), (pot * .9, .32), (0, .32)], "pot", 20)
            k.lathe([(0, .325), (pot * .9, .325)], "soil", 14)
    for i in range(26):
        turn, rise = q.random() * TAU, q.uniform(.3, 1)
        base = np.array([u, .34, v])
        reach = np.array([math.cos(turn), 0, math.sin(turn)]) * (1 - rise * .6) * .55
        tip = base + reach + np.array([0, (tall - .34) * rise, 0])
        with item(gap=.03):
            k.sweep([base, (base + tip) / 2 + np.array([0, .08, 0]), tip], .006, "plant0", sides=3, caps=False)
        way = unit(unit(reach) * .75 + np.array([0, .5 - 1.1 * q.random(), 0]))
        side, size, droop = unit(np.cross(way, (0, 1, 0))), q.uniform(.24, .4), q.uniform(.25, .5)
        blade = lambda s, t: tip + way * size * t - np.array([0, droop * size * t * t, 0]) + side * (s - .5) * size * .62 * math.sin(math.pi * min(1, t * .96 + .02) ** .7) + np.array([0, .05 * size * abs(s - .5), 0])
        with item(gap=.03):
            k.sheet(blade, 2, 6, f"plant{q.randrange(3)}", both=True)


# Tall cupboards along the inner wall, a counter with three lamps over it.
with item() as _:
    for i in range(6):
        v0 = 3.55 + i * .605
        if i == 2:  # an oven in its niche
            k.box(5.79, 6.39, .1, .78, v0, v0 + .6, "front", r=.002, skip="+x")
            k.box(5.782, 6.39, .79, 1.38, v0, v0 + .6, "screen", r=.002, skip="+x")
            k.box(5.76, 5.775, 1.28, 1.295, v0 + .06, v0 + .54, "steel", r=.002)
            k.box(5.79, 6.39, 1.39, 2.44, v0, v0 + .6, "front", r=.002, skip="+x")
        else:
            k.box(5.79, 6.39, .1, 2.44, v0, v0 + .6, "front", r=.002, skip="+x")
    k.box(5.84, 6.39, 0.004, .1, 3.55, 7.18, "black", r=.001)
with item():
    k.box(2.86, 3.66, .1, .87, 3.95, 6.55, "oak", r=.003, grain="z")
    k.box(2.92, 3.6, .004, .1, 4.0, 6.5, "black", r=.001)
    k.box(2.72, 3.72, .88, .92, 3.85, 6.65, "top", r=.004)
    k.sweep(curve([(3.5, .92, 5.7), (3.5, 1.2, 5.7), (3.42, 1.27, 5.7), (3.3, 1.24, 5.7), (3.28, 1.17, 5.7)], 4), .011, "steel", sides=8)
    k.lathe([(0, .92), (.13, .92), (.17, 1.0), (.165, 1.0), (.125, .93), (0, .93)], "pot", 18, 3.2, 4.4)
for v in (4.45, 5.25, 6.05):
    with item():
        with k.at(2.42, .004, v):
            k.lathe([(0, .63), (.17, .63), (.18, .645), (.17, .67), (0, .675)], "seat", 18)
            for a in range(4):
                c, s = math.cos(a * TAU / 4 + .78), math.sin(a * TAU / 4 + .78)
                k.sweep([(c * .13, .63, s * .13), (c * .19, 0, s * .19)], .009, "black", sides=6)
            k.sweep([(.165 * math.cos(q), .24, .165 * math.sin(q)) for q in np.linspace(0, TAU, 17)], .006, "black", sides=5, caps=False)
# The table with six chairs and a long lamp.
TAB = (3.35, 9.75)
with item(), k.at(TAB[0], .004, TAB[1]):
    k.box(-.48, .48, .71, .745, -1.2, 1.2, "oak", r=.006, grain="z")
    for x in (-.36, .36):
        for z in (-1.0, 1.0):
            k.sweep([(x, .71, z), (x * 1.12, 0, z * 1.06)], .02, "black", sides=8)
    k.lathe([(0, .745), (.1, .745), (.16, .8), (.155, .8), (.095, .755), (0, .755)], "pot", 18, 0, .2)
for s in (-1, 1):
    for z in (-.76, 0, .76):
        with item(), k.at(TAB[0] + s * .62, .004, TAB[1] + z + rnd.uniform(-.04, .04), turn=90 * s + rnd.uniform(-7, 7)):
            k.cushion(-.22, .22, .43, .47, -.22, .22, "seat", r=.018)
            k.sheet(lambda q, t: (.23 * math.sin((q - .5) * 2.2), .5 + .3 * t, .2 + .09 * math.cos((q - .5) * 2.2) + .05 * t), 8, 2, "seat", both=True)
            for x in (-.17, .17):
                for zz in (-.17, .17):
                    k.sweep([(x, .43, zz), (x * 1.2, 0, zz * 1.2)], .009, "black", sides=6)
with item(), k.at(TAB[0], 0, TAB[1]):
    k.box(-.025, .025, 1.6, 1.65, -.75, .75, "black", r=.004)
    k.quad((-.018, 1.598, -.73), (.036, 0, 0), (0, 0, 1.46), (0, -1, 0), "lens_cool")
    for z in (-.6, .6):
        k.sweep([(0, 1.65, z), (0, CEIL, z)], .0025, "black", sides=4, caps=False)
# The sitting corner: a sofa on a rug, a low table, a low cupboard with a dark screen, a standing lamp.
with item():
    k.box(4.9, 8.5, .004, .016, 10.6, 13.2, "rug", r=.004)
with item(), k.at(6.7, .004, 10.95):
    k.box(-1.35, 1.35, .1, .24, -.45, .45, "sofa_dark", r=.02)
    for x0, x1 in ((-1.14, -.01), (.01, 1.14)):
        k.cushion(x0, x1, .24, .43, -.28, .46, "sofa", r=.05, mid=2, puff=.02)
        with k.at((x0 + x1) / 2, .6, -.3, tilt=-10):
            k.cushion(-(x1 - x0) / 2 + .01, (x1 - x0) / 2 - .01, -.2, .22, -.09, .09, "sofa", r=.07, mid=2)
    for x in (-1.25, 1.25):
        k.cushion(x - .1, x + .1, .22, .58, -.45, .46, "sofa", r=.05)
    k.box(-1.35, 1.35, .22, .66, -.46, -.36, "sofa", r=.03)
    for x, turn, mat in ((-.86, 14, "shade"), (.8, -18, "book0")):
        with k.at(x, .6, -.1, turn=turn, tilt=-18):
            k.cushion(-.22, .22, -.2, .2, -.06, .06, mat, r=.055, mid=2)
with item(), k.at(6.6, .004, 12.35):
    k.lathe([(0, .3), (.42, .3), (.43, .315), (.42, .33), (0, .33)], "oak", 28)
    k.lathe([(0, 0), (.24, 0), (.24, .012), (.03, .02), (.03, .3), (0, .3)], "black", 20)
    k.box(-.16, .1, .33, .355, -.12, .07, "book2", r=.001)
with item():
    k.box(5.3, 8.4, .14, .5, 14.36, 14.77, "oak", r=.004, grain="x")
    k.box(5.95, 7.6, .62, 1.55, 14.70, 14.765, "screen", r=.004)
    k.lathe([(0, .5), (.07, .5), (.1, .62), (.05, .78), (.045, .78), (.04, .7), (0, .7)], "pot", 16, 8.05, 14.56)
with item(), k.at(9.1, .004, 11.2):
    k.lathe([(0, 0), (.15, 0), (.15, .015), (.012, .02), (.012, 1.4), (0, 1.4)], "black", 18)
    k.lathe([(.2, 1.35), (.15, 1.62), (.148, 1.62), (.198, 1.35)], "shade", 22)
    k.lathe([(0, 1.44), (.045, 1.46), (.05, 1.5), (0, 1.55)], "lens_cool", 10)
plant(3.45, 11.35, 1.55, .21, 4)
for v in (4.5, 5.25, 6.0):
    pendant(3.22, v, 1.72, CEIL)
item.room = "inside"
# The front room: a wall of books, a desk with its lamp, a chair.
with item():
    for i in range(9):
        k.box(4.5 + i * .62, 4.52 + i * .62, .004, 2.5, 2.88, 3.19, "case", r=.001, grain="y")
    for j in range(8):
        y = .08 + j * .345
        k.box(4.5, 9.48, y - .02, y, 2.88, 3.19, "case", r=.001, grain="x")
    k.quad((4.5, .06, 3.185), (4.98, 0, 0), (0, 2.44, 0), (0, 0, -1), "case")
with item("within", gap=.12):
    for j in range(7):
        for i in range(8):
            x, y, what = 4.53 + i * .62, .08 + j * .345, rnd.random()
            if what < .84:
                books(x, x + .57, y, 2.9, 3.16)
            elif what < .93:  # a few lying down
                for q in range(rnd.randint(2, 4)):
                    k.box(x + .1, x + .1 + rnd.uniform(.2, .27), y + q * .031, y + .029 + q * .031, 2.95, 3.14, f"book{rnd.randrange(7)}", r=.001)
            else:  # a bowl
                k.lathe([(0, .004), (.05, .004), (.12, .07), (.11, .07), (.045, .015), (0, .015)], "pot", 16, x + .27, 3.02, y)
with item(), k.at(6.2, .004, 1.55, turn=0):
    k.box(-.85, .85, .7, .735, -.37, .37, "oak", r=.004, grain="x")
    for x in (-.78, .78):
        k.box(x - .02, x + .02, 0, .7, -.33, .33, "black", r=.003)
    k.box(-.62, -.3, .735, .755, -.1, .14, "book1", r=.001)
    k.box(.1, .52, .737, .752, -.12, .16, "screen", r=.002)
    k.sweep(curve([(.7, .737, .2), (.68, 1.05, .22), (.5, 1.18, .12)], 5), .008, "black", sides=6)
    k.lathe([(.07, 1.1), (.03, 1.19), (0, 1.2)], "black", 16, .47, .1)
with item(), k.at(6.1, .004, 2.25, turn=172):
    k.cushion(-.24, .24, .43, .5, -.24, .22, "seat", r=.03)
    k.sheet(lambda q, t: (.25 * math.sin((q - .5) * 2.2), .56 + .34 * t, .18 + .1 * math.cos((q - .5) * 2.2) + .05 * t), 8, 2, "seat", both=True)
    k.lathe([(0, .06), (.03, .06), (.03, .43), (0, .43)], "steel", 10)
    for a in range(5):
        k.sweep([(0, .07, 0), (.27 * math.cos(a * TAU / 5), .05, .27 * math.sin(a * TAU / 5))], .014, "black", sides=6)
with item(), k.at(6.35, 0, 1.6):
    k.lathe([(.26, 2.0), (.24, 2.1), (.01, 2.13), (0, 2.13)], "shade", 24)
    k.lathe([(0, 2.02), (.23, 2.02)], "lens_cool", 18)
    k.lathe([(.003, 2.12), (.003, CEIL)], "black", 5)
# The hall: a bench; the back hall: a low cupboard, a picture of three plain fields.
with item():
    k.box(1.0, 2.5, .4, .45, 2.8, 3.18, "oak", r=.004, grain="x")
    for u in (1.1, 2.4):
        k.box(u - .02, u + .02, .004, .4, 2.84, 3.14, "black", r=.002)
    k.box(2.9, 3.8, .004, 2.15, 3.17, 3.195, "oak", r=.002, grain="y")
with item():
    k.box(6.56, 6.98, .1, .92, 4.1, 6.9, "front", r=.003)
    k.box(6.56, 7.0, .92, .945, 4.08, 6.92, "oak", r=.003, grain="z")
    k.lathe([(0, .945), (.08, .945), (.12, 1.1), (.05, 1.28), (.045, 1.28), (0, 1.15)], "pot", 18, 6.78, 4.7)
with item():
    k.box(6.555, 6.58, 1.05, 1.95, 7.55, 8.75, "black", r=.002)
    for v0, v1, y0, y1, out, mat in ((7.58, 8.72, 1.08, 1.46, .001, "book1"), (7.58, 8.72, 1.46, 1.92, .001, "book2"), (8.08, 8.42, 1.38, 1.72, .002, "book6")):
        k.quad((6.58 + out, y0, v0), (0, 0, v1 - v0), (0, y1 - y0, 0), (1, 0, 0), mat)
# Curtains at the ends of the panes.
curtain((7.35, .42), (7.62, .42), .32, 2.68, (0, -1))
curtain((4.36, .42), (4.68, .42), .32, 2.68, (0, -1))
curtain((9.78, 5.82), (9.78, 6.5), .01, 2.68, (1, 0))
item.room = "within"
curtain((1.45, 7.86), (1.45, 8.5), .01, 2.68, (-1, 0))
curtain((.24, 6.72), (.24, 7.28), .01, 2.68, (-1, 0))
curtain((4.22, 14.05), (4.22, 14.6), .01, 2.68, (-1, 0))
curtain((.3, 3.35), (.3, 4.0), UP0, UP1, (-1, 0))
curtain((2.5, 9.1), (2.5, 9.75), UP0, UP1, (-1, 0))
curtain((6.4, 11.62), (7.0, 11.62), UP0, UP1, (0, 1))
curtain((7.75, 11.62), (8.27, 11.62), UP0, UP1, (0, 1))
# The slot towards the lane: pale film on the glass but for its top, as over a stair.
s = PANES["up-lane-slot"]
p, a, b = np.array([s["a"][0] - .045, s["y0"] + .045, s["a"][1] + .006]), np.array([s["b"][0] - s["a"][0] + .09, 0, 0]), np.array([0, 2.22, 0])
back = np.array([0, 0, .03])
with item(sheet=(p - back, a, b, (0, 0, -1))):
    k.quad(p, a, b, (0, 0, -1), "film")
strip_at(p + back, a, b, back)
through.append([len(strips) - 2, len(strips) - 1, .7])  # the lit stair glows in it
for u, v, y, r in ((2.4, 3.0, 5.75, .2), (4.1, 9.8, 5.75, .18), (7.9, 9.9, 5.75, .2), (8.2, 2.8, 5.75, .16)):
    with item(), k.at(u, y, v):
        k.ball(r * .8, "shade", sides=16, rows=10)
        k.lathe([(.003, r * .8), (.003, UP1 - y)], "black", 5)

# --- the weeks round Christmas: the game shows these only then ----------------------------------------------------------------------------
def bulb(p, r=.01):
    """A small warm light."""
    P = np.array([(r, 0, 0), (-r, 0, 0), (0, r * 1.5, 0), (0, -r * 1.5, 0), (0, 0, r), (0, 0, -r)])
    k.add(P + np.asarray(p, float), P, np.zeros((6, 2)), [(a, b, c) for a in (0, 1) for b in (2, 3) for c in (4, 5)], "xmas", raw=True)


def fir(u, v, tall, wide, seed=3):
    """A small fir in a pot: twigs round the stem, longer the lower, with twigs of their own; lights, a few plain balls."""
    q = random.Random(seed)
    foot = np.array([u, .2, v])
    k.lathe([(0, .004), (.13, .004), (.16, .25), (.145, .25), (.13, .2), (0, .2)], "pot", 18, u, v)
    k.sweep([foot, foot + np.array([0, tall * .97, 0])], 1.0, "stem", sides=5, scale=np.array([.02, .005]), caps=False)
    for i in range(170):
        f = (i + .5) / 170
        h, a = .09 + .9 * f, i * 2.39996 + q.uniform(-.3, .3)
        reach = wide * (1 - h) ** .85 * q.uniform(.8, 1.08) + .03
        way, up = np.array([math.cos(a), 0, math.sin(a)]), np.array([0, 1.0, 0])
        o = foot + up * tall * h
        line = lambda t, o=o, way=way, reach=reach, f=f: o + way * reach * t + up * reach * ((.42 * f - .12) * t - .3 * t * t * (1 - f))
        across = np.cross(way, up)
        k.spray([line(0), line(.5), line(1)], .03, "fir", across)
        k.spray([line(.25), line(.6), line(1)], .026, "fir", up * .9 + across * .4)
        for s in (-1, 1):
            for t in ((.35, .65) if reach > .16 else (.5,)):
                side = unit(way + across * s * q.uniform(.8, 1.2) + up * q.uniform(-.15, .1))
                k.spray([line(t), line(t) + side * reach * (1 - t) * .4, line(t) + side * reach * (1 - t) * .75 - up * .008], .026, "fir", np.cross(side, up))
        if i % 6 == 2 and reach > .1:
            k.ball(.021 + .006 * q.random(), q.choice(("brass", "book6", "white")), *(line(.96) - up * .035), 10, 7)
    for i in range(120):
        f = i / 119
        a, w = f * TAU * 8.5, wide * (1 - (.08 + .88 * f)) ** .85 * (.72 + .3 * q.random()) + .02
        bulb(foot + np.array([w * math.cos(a), tall * (.08 + .88 * f) + .05 * (q.random() - .5), w * math.sin(a)]), .008)
    k.ball(.026, "brass", u, .2 + tall, v, 10, 7)


with item("xmas_in"):  # in the front room's window, where the lane sees it
    fir(4.99, 1.02, 1.72, .43)
with k.into("xmas"):  # a string of lights in the small tree before the garden wall
    q = random.Random(9)
    for points, r0, r1 in green.STEMS[1:]:
        line = curve([foot + K3(p) for p in points], 3)
        for a, b in zip(line, line[1:]):
            n = max(1, round(float(np.linalg.norm(b - a)) / .085))
            for i in range(n):
                turn = q.uniform(0, TAU)
                bulb(a + (b - a) * i / n + np.array([math.cos(turn), 0, math.sin(turn)]) * (r0 + .012))
    for a, b, c in green.twigs()[::3]:
        bulb(foot + K3(c))
        bulb(foot + K3(b))

# --- the light's places -----------------------------------------------------------------------------------------------------------------
# The house's own walls have the upper half of the picture (tools/field_house.py), the rooms and the strips the lower half.
places = light_places({"hf_rooms": [(p,) for p, *_ in shell], "strips": [(p,) for p in strips]}, {"hf_rooms": .085, "strips": .05}, (W, H // 2))
low = lambda q: (q[0], .5 + q[1] / 2)
AWAY = (1.5 / W, 1.5 / H)  # the corner of the picture that says: open sky, no lamp


def light_of(group, P, N):
    """The place each corner reads: along the strip beside it that looks its way."""
    L = np.tile(np.array(AWAY), (len(P), 1))
    for g, start, end, mine in users:
        if g != group:
            continue
        p, n = P[start:end], N[start:end]
        side = np.abs(n[:, [0, 2]])
        best = np.where(n[:, 1] > np.maximum(side.max(1), .5), 0, np.where(side[:, 0] >= side[:, 1], np.where(n[:, 0] < 0, 1, 2), np.where(n[:, 2] < 0, 3, 4)))
        for j, (i, o, a, b, way) in enumerate(mine):
            own = best == j if way else np.ones(len(p), bool)
            q = np.array([low(c) for c in places["strips"][i]])
            s = np.clip(((p - o) @ a) / (a @ a), .02, .98)[:, None]
            t = np.full_like(s, .5) if way else np.clip(((p - o) @ b) / (b @ b), .01, .99)[:, None]
            at = q[0] * (1 - s) * (1 - t) + q[1] * s * (1 - t) + q[2] * s * t + q[3] * (1 - s) * t
            L[start:end][own] = at[own]
    return L


# --- the file ----------------------------------------------------------------------------------------------------------------------------
FRAME = np.array([[1.0, 0, 0], [0, 1, 0], [0, 0, -1]])  # v runs against the world's z: the frame is a mirror of the world
parts = []
for name, group in k.groups.items():
    P, Nn, Tt, M, F = (np.concatenate(group[q]) for q in "PNTMF")
    more = {} if name == "glass" or (name.endswith(":cut") and name not in {g for g, *_ in users}) else {"L": light_of(name, P, Nn)}
    P, Nn, F = P @ FRAME + [0, Z0, 0], Nn @ FRAME, F[:, ::-1]
    face = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]])
    assert ((face * Nn[F].sum(1)).sum(1) >= -1e-9).mean() > .999, name
    if name.endswith(":cut"):
        name = name[:-4] + "_cut"
    parts.append(dict(name="hf_" + name, P=P, N=Nn, T=Tt, M=M, F=F, material={"alphaMode": "BLEND"} if name == "glass" else {}, **more))
P, Nn, Tt, M, L, F = [], [], [], [], [], []
for i, (pts, n, mat, lies) in enumerate(shell):
    p = np.array([K3(q) for q in pts])
    if lies or abs(n[1]) > .5:
        flat = p[:, [0, 2]]
    else:
        t = np.array([-n[2], 0, n[0]])
        flat = np.stack([p @ t, p[:, 1]], 1)
    turned = area([tuple(q) for q in flat]) < 0
    tri = ears(flat[::-1] if turned else flat)
    tri = [tuple(len(p) - 1 - q for q in f) for f in tri] if turned else tri
    tri = np.array(tri)
    face = np.cross(p[tri[:, 1]] - p[tri[:, 0]], p[tri[:, 2]] - p[tri[:, 0]])
    wrong = face @ np.array(n, float) < 0
    tri[wrong] = tri[wrong][:, ::-1]
    F.append(tri + sum(len(q) for q in P))
    P.append(p), Nn.append(np.tile(np.array(n, float), (len(p), 1))), Tt.append(flat), M.append(np.full(len(p), k.palette(mat), np.uint8))
    L.append(np.array([low(q) for q in places["hf_rooms"][i]]))
P, Nn, Tt, M, L, F = (np.concatenate(q) for q in (P, Nn, Tt, M, L, F))
parts.append(dict(name="hf_rooms", P=P @ FRAME + [0, Z0, 0], N=Nn @ FRAME, T=Tt, M=M, F=F[:, ::-1], L=L, material={}))
palette = [[row["color"], KINDS.index(row["kind"]), row["rough"], row["metal"]] for row in k.palette.rows]
A = HOUSE["frame"]["A"]
# `pane`: three panes thick: how much it mirrors straight on, how much of what is behind it it swallows, its tint. `skyRoot`: the light's picture has the
# root of the sky's share (web/src/world/houseLight.ts), as little of it reaches a room.
# `turns`: rows that take another colour in autumn, the small tree's leaves.
AUTUMN = ("#74441f", "#96592a", "#b36b2c", "#c98a3a", "#d6a551")
turns = {row: AUTUMN[i] for i in range(5) for row in [k.palette(f"tree{i}")]}
count, size = write(OUT, parts, {"palette": palette, "kinds": KINDS, "turns": turns, "origin": [float(A[0]), float(A[1])], "pane": [.13, .3, "#161b19"], "skyRoot": True})
way = lambda i, pts: [pts[q] for q in ((0, 3, 2, 1) if flipped[i] else (0, 1, 2, 3))]
flat = [[round(float(c), 4) for q in way(i, pts) for c in (q[0], q[2] + Z0, -q[1])] for i, pts in enumerate(strips)]
PROBES.write_text(json.dumps({"note": "strips the light tool measures at: four corners in the model's own space, and their places", "through": through, "P": flat,
                              "L": [[round(float(c), 5) for q in way(i, places["strips"][i]) for c in low(q)] for i in range(len(strips))]}, separators=(",", ":")) + "\n", encoding="utf-8", newline="\n")
print(f"field_house_fine: {sum(count.values())} triangles {count}, {len(palette)} materials, {len(strips)} strips, {size / 1024:.0f} KB")
