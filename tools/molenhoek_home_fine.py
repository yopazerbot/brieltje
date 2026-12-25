"""The friends' house on Molenhoek, what only a computer draws of its outside (Medium and up; web/src/world/houseFine.ts): the
roof's edges tile by tile, half-round gutters, leads in steps, bricks set on the slant, the carved front door and the ribbed
garage doors, the glass room's panes, everything on the terrace, the bed with its pavers, dead leaves on the lawn.

  tools/.venv/Scripts/python.exe tools/molenhoek_home_fine.py

Run it after tools/molenhoek_home.py, whose data/molenhoek_home.json says where all of it stands (that tool also makes the
plain shapes these pieces take the place of, and the blocks one walks against), and before tools/house_light.py. It writes
web/public/models/molenhoek_home_fine.glb. What is general is in tools/garden_things.py and tools/roof_things.py.

The frame is that of tools/molenhoek_home.py: u along the front, v into the house, y over the floor. Everything is made here
from plain shapes; nothing personal, no names, numbers or brands.
"""
import json
import math
import random
import re
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from roof_things import *  # noqa: E402, F403 (the kit `k`, the garden's things and the roof's)

HOUSE = json.loads((ROOT / "data/molenhoek_home.json").read_text(encoding="utf-8"))
SITE, ROOF, CANOPY, GLASS = HOUSE["site"], HOUSE["roof"], HOUSE["site"]["canopy"], HOUSE["site"]["glass"]
AT = SITE["furniture"]
TER, LEVEL = HOUSE["terrace"]["y"], HOUSE["gravel"]["level"]
g, put = ground(HOUSE), putter(TER)
OPEN = {o["id"]: o for o in HOUSE["openings"]}
MATS.update({
    "cream": ("#ece5d3", "plain", .42, 0), "cream_low": ("#c9c1ad", "plain", .5, 0), "rib": ("#eee8da", "plain", .5, 0), "pane": ("#8f9b96", "plain", .16, 0),
    "alu": ("#74746b", "plain", .42, 0), "opal": ("#ffe6bf", "glow", .25, 0), "socket": ("#1e1f20", "plain", .6, 0), "cable": ("#17181a", "plain", .8, 0),
    "white_wood": ("#d9d8d2", "plain", .55, 0), "old_wood": ("#857b6c", "wood", .9, 0), "old_wood_dark": ("#6d6355", "wood", .92, 0), "pale_wood": ("#b99f7c", "wood", .6, 0),
    "shell": ("#cfcabd", "plain", .35, 0), "cord": ("#5b4b3b", "rope", .92, 0), "washed": ("#80705a", "pebble", .8, 0), "wedge": ("#9b958b", "plain", .5, .12), "joint": ("#a2978b", "stone", .95, 0), "brick_wall": ("#8d7a6f", "stone", .92, 0), "brick_wall_dark": ("#7e6b61", "stone", .92, 0),
    "stove": ("#1d1e20", "plain", .55, 0), "ember": ("#ff7a2a", "glow", .4, 0), "paver": ("#716a5e", "stone", .92, 0), "paver_dark": ("#5b554a", "stone", .94, 0), "stone": ("#8f8a7f", "stone", .85, 0),
    "hazel": ("#6d5a45", "bark", .95, 0), "twig_pale": ("#6d6c62", "plain", .5, 0), "leaf_ivy": ("#35502a", "leaf", .5, 0), "leaf_long": ("#5d7040", "leaf", .5, 0), "leaf_long_pale": ("#8a8f5a", "leaf", .55, 0),
    "weed": ("#4c5e2c", "leaf", .7, 0), "weed_dry": ("#8c7d50", "leaf", .8, 0), "leaf_big": ("#634d39", "leaf", .9, 0), "leaf_big_dark": ("#3f2d1e", "leaf", .92, 0), "leaf_big_pale": ("#7a6650", "leaf", .9, 0),
    "rubble": ("#8b8578", "stone", .95, 0), "rubble_red": ("#6f5145", "stone", .95, 0), "sheet": ("#a7aca6", "plain", .55, 0),
    "screen_glass": ("#0d0e10", "plain", .08, 0), "terracotta": ("#8c5a42", "stone", .85, 0), "cheek_board": ("#5e463c", "wood", .85, 0),
})
P, PL, OVER, EAVES = ROOF["pitch"], ROOF["low"], ROOF["over"], ROOF["eaves"]
STEEP = math.hypot(1, P)
VM, VF, LEFT = HOUSE["blocks"]["main"][1][1], ROOF["front"], ROOF["left"]
UN, UE = ROOF["side"]
front_h = lambda v: EAVES + P * (v + OVER)
rear_h = lambda v: EAVES + P * (VM + OVER - v)
q = random.Random(61)  # this tool's own numbers

# ------------------------------------------------------------------------------------------------ the roof's edges
main, hip, garage, far, *dormers = ROOF["ridges"]
ridge_tiles(*main)
ridge_tiles(hip[1], hip[0])
ridge_tiles(garage[1], garage[0])
ridge_tiles(far[1], far[0])
for a, b in dormers:
    ridge_tiles(a, b, r=.098)
    ridge_end(a, b, r=.108)
ridge_end(*main)
ridge_end(garage[1], garage[0])
# The course over the gutters: the front, the garage's two sides, the back (not where the glass room's roof runs up over it).
pan_course((LEFT, -OVER, EAVES), (UN, -OVER, EAVES), (0, 1, P), LEFT)
pan_course((UN, -OVER, EAVES), (UN, VF, EAVES), (1, 0, PL), OVER)
pan_course((UE, VF, EAVES), (UE, VM + OVER, EAVES), (-1, 0, PL), VF)
pan_course((UE, VM + OVER, EAVES), (6.0, VM + OVER, EAVES), (0, -1, P), -UE)
pan_course((2.3, VM + OVER, EAVES), (LEFT, VM + OVER, EAVES), (0, -1, P), -2.3)
for v0, v1 in ((-OVER, main[0][1]), (VM + OVER, main[0][1])):
    roll_edge((LEFT + .03, v0, EAVES), (LEFT + .03, v1, ROOF["ridge"]))
u0, u1, yb = ROOF["break"]
top = garage[1]
for a, b in (((UN, VF, EAVES), (u0, VF, yb)), ((u0, VF, yb), top), ((UE, VF, EAVES), (u1, VF, yb)), ((u1, VF, yb), top)):
    edge_tiles(a, b, (0, -1))
D = ROOF["dormers"]
for c in D["at"]:
    v0, e = D["face"] - .12, D["top"] - D["pitch"] * D["halfRoof"]
    ve = (e - EAVES) / P - OVER  # where its eaves meet the slope
    for s in (-1, 1):
        ue = c + s * D["halfRoof"]
        edge_tiles((ue, v0, e), (c, v0, D["top"]), (0, -1), step=.28, tall=.13)
        pan_course((ue, v0, e), (ue, ve, e), (-s, 0, D["pitch"]), s * v0, s)
        w = c + s * D["halfWidth"]  # lead in steps where its cheek stands in the tiles, boards over it
        stepped_lead(((w, D["face"] - .1, front_h(D["face"] - .1)), (w, D["cheek"] - .06, front_h(D["cheek"] - .06))), .15, (s, 0, 0))
        yt = e + D["pitch"] * (D["halfRoof"] - D["halfWidth"]) - D["thick"] - .02
        for i in range(9):  # the cheek's boards, each over the next one's top
            y1 = yt - .155 * i
            y0 = y1 - .165
            va, vb = D["face"] + .155, (y1 - EAVES) / P - OVER  # to where the slope cuts it
            if y0 < front_h(va) - .02:
                y0 = front_h(va) - .02
            vc = (y0 - EAVES) / P - OVER
            if vb < va + .05 or y1 - y0 < .03:
                break
            X = [(w + s * d, y, v) for d, y, v in ((.02, y0, va), (.02, y0, max(vc, va)), (.005, y1, vb), (.005, y1, va))]
            k.add(X, [(s, .1, 0)] * 4, [(v, y) for _, y, v in X], [(0, 1, 2), (0, 2, 3)], "cheek_board")
            k.add([X[0], X[1], (w, y0, X[1][2]), (w, y0, X[0][2])], [(0, -1, 0)] * 4, [(0, 0)] * 4, [(0, 1, 2), (0, 2, 3)], "dark")
    stepped = [(c - D["halfWidth"] - .04, D["face"] - .012, front_h(D["face"] - .012)), (c + D["halfWidth"] + .04, D["face"] - .012, front_h(D["face"] - .012))]
    stepped_lead(stepped, .2, (0, -1, -P), step=.62)
for (a, b, d), y, w in zip([(p[0], p[1], p[2]) for p in SITE["pipes"]], (2.475, 2.475, 2.3, 2.3, 2.3), range(9)):
    half = (.046, .036) if d[1] else (.036, .046)
    clamps(a, b, (y, 1.337, .35), half, d)
for a, b, out in ROOF["gutters"]:
    gutter((*a, ROOF["gutter"][0]), (*b, ROOF["gutter"][0]), out)
for a, b, d in SITE["pipes"]:  # the box under the gutter each pipe starts from
    with k.at(a + d[0] * .29, 3.0, b + d[1] * .29):
        k.box(-.062, .062, -.1, .1, -.062, .062, "zinc", r=.004)
up_f, up_b = (0, 1, P), (0, -1, P)
for u, s in ((1.58, 1.02), (5.78, 1.03), (8.25, 1.03), (13.74, .94), (13.0, 2.16), (13.7, 5.36), (1.42, 5.55), (8.1, 5.5)):
    v = s / STEEP - OVER
    vent_tile((u, v, front_h(v)), up_f)
for u, s in ((18.85, 1.11), (16.23, 1.08), (10.35, 1.05), (5.49, 1.04), (16.31, 6.27)):
    v = VM + OVER - s / STEEP
    vent_tile((u, v, rear_h(v)), up_b)
for u0, u1, v0, v1, yt in ROOF["chimneys"]:  # two rows of bricks on the slant under the corbels, lead at the foot
    slope = front_h if v0 < main[0][1] else rear_h
    out = lambda m: [(u0 - m, v0 - m), (u1 + m, v0 - m), (u1 + m, v1 + m), (u0 - m, v1 + m)]
    teeth(out(.004), yt - .455)
    teeth(out(.034), yt - .262)
    k.box(u0 - .1, u1 + .1, yt - .012, yt + .012, v0 - .1, v1 + .1, "stone", r=.008)
    for s, u in ((-1, u0), (1, u1)):
        a, b = sorted((v0, v1), key=slope)
        stepped_lead(((u, a, slope(a)), (u, b, slope(b))), .13, (s, 0, 0), step=.22)
# A band under the front's eaves: two courses of bricks, every second one a little proud.
y0, y1 = SITE["dentils"]
for row, y in ((0, y0), (1, (y0 + y1) / 2 + .005)):
    for i in range(int((UN + .02 - .15) / .21)):
        u = .13 + i * .21 + .105 * row
        k.box(u, u + .1, y, y + .052, -.010, 0, pick(("brick", "brick", "brick_dark", "brick_wall_dark")), r=0, skip="+z")
u, v, y = SITE["vent"]  # the vent in the gable: bricks on the slant round a small one with two slots
with k.at(u, y, v + .004, roll=45):  # as good as flush in the wall
    k.box(-.172, .172, -.172, .172, -.0075, .01, "joint", r=0, skip="+z")
    for turn in range(4):
        with k.at(roll=90 * turn):
            k.box(-.160, .088, .107, .157, -.0105, .01, pick(("brick_wall", "brick_wall", "brick_wall_dark")), r=.002)
    k.box(-.088, .088, -.088, .088, -.0095, .01, "brick_wall", r=.002)
for du in (-.03, .03):
    k.box(u + du - .007, u + du + .007, y - .036, y + .036, v - .0065, v, "dark", r=0)


# ------------------------------------------------------------------------------------------------ doors: skins on their leaves
def bead(points, r, mat="cream", closed=False):
    k.sweep([(x, y, -.03) for x, y in points], r, mat, sides=6, closed=closed, caps=not closed)


def rays(mid, outline, z, deep, n):
    """A panel carved in rays from `mid` to its outline, every second one lower."""
    ends = []
    for i in range(n + 1):
        f = i / n * (len(outline) - 1)
        a = min(int(f), len(outline) - 2)
        ends.append(tuple(outline[a][j] + (outline[a + 1][j] - outline[a][j]) * (f - a) for j in (0, 1)))
    for i, (a, b) in enumerate(zip(ends, ends[1:])):
        T3 = np.array([(*mid, z), (*a, z + deep * (i % 2)), (*b, z + deep * ((i + 1) % 2))])
        n3 = np.cross(T3[1] - T3[0], T3[2] - T3[0])
        k.add(T3, [n3 if n3[2] < 0 else -n3] * 3, T3[:, :2], [(0, 1, 2)], "cream")


def dense(points, step=.05):
    """A line's points no further than `step` apart."""
    out = []
    for a, b in zip(points, points[1:]):
        n = max(1, math.ceil(math.dist(a, b) / step))
        out += [(a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n) for i in range(n)]
    return [*out, points[-1]]


with k.into("leaf_mh-home-front"):
    W, c = .88, .44
    swell = lambda x, a: a * math.exp(-((x - c) / .155) ** 2)
    xs = np.linspace(.055, W - .055, 23)
    crown = lambda x, y: y - .075 * ((x - c) / (c - .055)) ** 2
    frame = [(.045, .11), (.045, crown(.045, 2.225)), *[(x, crown(x, 2.225)) for x in xs], (W - .045, crown(W - .045, 2.225)), (W - .045, .11)]
    bead(frame, .011, closed=True)
    wave_up, wave_low = [(x, 1.055 + swell(x, .12)) for x in xs], [(x, .905 - swell(x, .075)) for x in xs]
    for line in (wave_up, wave_low):
        bead(line, .013)
        bead([(x, y + (.034 if line is wave_up else -.034)) for x, y in line], .008)
    upper = [(.095, 1.12), (.095, crown(.095, 2.16)), *[(x, crown(x, 2.16)) for x in np.linspace(.095, W - .095, 15)[1:-1]], (W - .095, crown(W - .095, 2.16)), (W - .095, 1.12)]
    lower = [(.095, .84), (.095, .17), (W - .095, .17), (W - .095, .84)]
    foot_u = [(x, 1.12 + swell(x, .12)) for x in np.linspace(.095, W - .095, 15)]
    head_l = [(x, .84 - swell(x, .075)) for x in np.linspace(.095, W - .095, 15)]
    bead([*upper, *foot_u[::-1][1:-1]], .007, closed=True)
    bead([*lower, *head_l[::-1][1:-1]], .007, closed=True)
    rays((c, 1.24), dense(upper), -.0335, -.0065, 58)
    rays((c, .765), dense(lower), -.0335, -.0065, 40)
    k.box(0, W, 0, .07, -.036, -.03, "cream", r=.003)
for i, side in ((1, -1), (2, 1)):  # the garage's doors: ribs, a joint between the sections, three panes along the outer side
    o = OPEN[f"garage-door-{i}"]
    wide = math.dist(o["a"], o["b"]) - .06
    with k.into(f"leaf_mh-home-garage-{i}"):
        line, y, joints = [], .012, (.634, 1.258, 1.882, 2.375)
        low = .012
        for joint in joints:
            n = round((joint - low) / .104)
            for j in range(n):
                a, b = low + (joint - low) * j / n, low + (joint - low) * (j + 1) / n
                gap = .005 if j == 0 else .0025
                line += [(-.0305, a), (-.0345, a + gap + .004), (-.036, (a + b) / 2), (-.0345, b - .006)]
            low = joint
        line.append((-.0305, 2.375))
        moulding(line, 0, wide, "rib", hard=.35)
        x0 = .1 if side < 0 else wide - .638
        for y in (.953, 1.571, 2.115):
            k.box(x0 - .043, x0 + .555, y - .17, min(y + .17, 2.262), -.0415, -.03, "cream", r=.004)
            k.box(x0, x0 + .512, y - .127, min(y + .127, 2.225), -.0425, -.036, "pane", r=0)
        k.box(0, wide, 0, .014, -.034, -.0, "rubber", r=0)
# The dark side lights beside the front door: thin twigs in their glass.
o = OPEN["front-door"]
mid = (o["a"][0] + o["b"][0]) / 2
for s in (-1, 1):
    a, b = sorted((mid + s * .6, mid + s * .9))
    for i in range(18):
        x, y = a + (b - a) * q.random(), .3 + 1.7 * i / 18
        lean, tall = (q.random() - .5) * .12, .14 + .1 * q.random()
        path = [(min(max(x + lean * t + .012 * math.sin(t * 5 + i), a + .01), b - .01), y + tall * t, o["depth"] - .0035) for t in np.linspace(0, 1, 4)]
        k.sweep(path, (.0014, .0007), "twig_pale", shape="rect", up=(1, 0, 0), caps=False, worn=0)
        for j in (1, 2):
            w = 1 if j % 2 else -1
            p1, p2 = path[j], (min(max(path[j][0] + w * .03, a + .005), b - .005), path[j][1] + .03, path[j][2])
            k.sweep([p1, p2], (.0022, .0007), "twig_pale", shape="rect", up=(0, 1, 0), caps=False, worn=0, scale=[1, .3])
for u in SITE["lamps"]:  # a round foot beside each steel wedge, its light on top
    with k.at(u - .062, 1.86, -.035, roll=90):
        k.lathe([(0, -.01), (.036, -.01), (.036, .012), (0, .012)], "wedge", 18)
    k.box(u - .058, u + .058, 1.975, 1.995, -.09, -.002, "wedge", r=.003)
    k.box(u - .044, u + .044, 1.9952, 1.997, -.078, -.012, "lens", r=0)

# ------------------------------------------------------------------------------------------------ the glass room and the canopy
C0, C1 = GLASS["u"]
CV, (CM, CRY, CP) = GLASS["front"], GLASS["ridge"]
glass_h = lambda u: CRY - CP * abs(u - CM)
with k.into("glass"):
    for pane in SITE["panes"]:
        X = np.array([at3(p) for p in pane])
        n3 = unit(np.cross(X[1] - X[0], X[2] - X[0]))
        for s in (-1, 1):
            k.add(X + n3 * .006 * s, [n3 * s] * len(X), X[:, :2], [(0, i, i + 1) for i in range(1, len(X) - 1)], "glass")
ang = math.degrees(math.atan(CP))
with k.at(.2, glass_h(.2) + .085, CV - .11, roll=ang):  # the case of its blind along the left raking beam, on brackets
    k.box(0, 4.15, -.055, .055, -.055, .055, "alu", r=.012)
    for x in (.33, 1.57, 2.15, 2.8):
        k.box(x - .02, x + .02, -.12, -.05, -.05, .05, "alu", r=.004)
with k.at(CM + .1, CRY + .16, CV - .02, tilt=-28, turn=8):  # a flood lamp at its top
    k.box(-.085, .085, -.055, .055, -.02, .03, "steel_black", r=.006)
    k.box(-.07, .07, -.042, .042, -.0215, -.019, "white", r=0)
k.box(CM + .07, CM + .13, CRY + .02, CRY + .13, CV - .02, CV + .02, "steel_black", r=.004)
for u, _ in SITE["posts"]:
    k.box(u - .085, u + .085, TER, TER + .008, 11.4 - .085, 11.4 + .085, "alu", r=.002)
    for du in (-.066, .066):
        for dv in (-.066, .066):
            k.lathe([(.009, .008), (.008, .014), (0, .014)], "steel", 6, x=u + du, z=11.4 + dv, y=TER)
K0, K1 = CANOPY["u"]
KV = CANOPY["front"]
for u in (K0 + 4.4, K0 + 8.8):  # the joints of its beam, and the lip of the gutter in it
    k.box(u - .0015, u + .0015, 2.553, 2.707, KV - .151, KV + .0012, "rubber", r=0)
k.box(K0, K1, 2.705, 2.722, KV - .018, KV + .006, "alu", r=.004)
k.box(K0, K1, 2.55, 2.562, KV - .006, KV + .006, "alu", r=.002)
for (ua, va, ya), (ub, vb, yb), n, sag in SITE["strings"]:  # white bulbs on a cable
    line = [(ua + (ub - ua) * t, ya + (yb - ya) * t - sag * 4 * t * (1 - t), va + (vb - va) * t) for t in np.linspace(0, 1, 13)]
    k.sweep(line, .0045, "cable", sides=5, caps=False)
for u, v, y in SITE["bulbs"]:
    with k.at(u, y, v):
        k.lathe([(.016, .038), (.017, .085), (.008, .092)], "socket", 8)
        k.lathe([(0, -.05), (.024, -.044), (.041, -.025), (.047, 0), (.04, .024), (.022, .04), (.015, .044)], "opal", 12, hard=2)
u, v = SITE["flue"]
for y in (.98, 1.98, 2.98, 3.98, 4.98, 5.98):  # the flue's joints, two rods that hold it to the roof
    k.lathe([(.096, -.022), (.104, -.018), (.104, .018), (.096, .022)], "steel", 20, x=u, z=v, y=y)
for dv in (-.55, .55):
    k.sweep([(u, 5.0, v), (u + 1.05, rear_h(VM + .1) + .62, v - 1.0 + dv)], .008, "steel", sides=6)
k.lathe([(.13, 0), (.155, 0), (.15, .02), (.05, .11), (0, .13)], "steel", 20, x=u, z=v, y=7.17)


# ------------------------------------------------------------------------------------------------ on the terrace and in the glass room
def boards_up(x0, x1, z, tops, tall=.1, mat="white_wood", thick=.022):
    for y in tops:
        k.box(x0, x1, y - tall, y, z - thick / 2, z + thick / 2, mat, r=.004)


def lounge():
    """A corner seat of white slats, its back to +z and to -x, as the plain one of tools/molenhoek_home.py."""
    for x0, x1, z0, z1 in ((-1.25, 1.25, -.05, .75), (-1.25, -.45, -.85, -.05)):
        n = round((z1 - z0) / .1)
        for i in range(n):
            a = z0 + (z1 - z0) * i / n
            k.box(x0, x1, .3, .322, a + .006, a + (z1 - z0) / n - .006, "white_wood", r=.004)
        for z in (z0 + .03, z1 - .03):
            k.box(x0, x1, .22, .3, z - .02, z + .02, "white_wood", r=.004)
        for x in (x0 + .02, x1 - .02):
            k.box(x - .02, x + .02, .22, .3, z0, z1, "white_wood", r=.004)
    for x, z in ((-1.22, .72), (1.22, .72), (1.22, -.02), (-1.22, -.82), (-.48, -.82), (-.48, -.02)):
        back = z > .5 or x < -1
        k.box(x - .035, x + .035, 0, .74 if back else .3, z - .035, z + .035, "white_wood", r=.005)
    k.box(-.02, .02, .3, .74, .7, .74, "white_wood", r=.004)
    boards_up(-1.22, 1.22, .745, (.74, .61, .48))
    with k.at(turn=90):  # x along the room's -z ... the short back at -x
        boards_up(-.82, .72, 1.245, (.74, .61, .48))


def slat_table():
    for i in range(7):
        a = -.38 + .76 * i / 7
        k.box(-.38, .38, .33, .352, a + .006, a + .76 / 7 - .006, "white_wood", r=.004)
    for x in (-.33, .33):
        for z in (-.33, .33):
            k.box(x - .03, x + .03, 0, .33, z - .03, z + .03, "white_wood", r=.004)
    for z in (-.33, .33):
        k.box(-.33, .33, .25, .33, z - .012, z + .012, "white_wood", r=.003)
        k.box(z - .012, z + .012, .25, .33, -.33, .33, "white_wood", r=.003)


def cord_chair():
    """A round chair of cord on a black frame with three thin legs, leaning back."""
    a = np.linspace(0, TAU, 29)[:-1]
    rim = np.array([(.39 * math.cos(w), .52 + .33 * math.sin(w) * .82, .02 + .3 * math.sin(w)) for w in a])
    low = np.array([(.13 * math.cos(w), .3 + .035 * math.sin(w), -.06 + .12 * math.sin(w)) for w in a])
    k.sweep(rim, .011, "steel_black", sides=7, closed=True)
    k.sweep(low, .008, "steel_black", sides=6, closed=True)
    n = 44
    on = lambda line, t: line[int(t * len(line)) % len(line)] * (1 - (t * len(line)) % 1) + line[(int(t * len(line)) + 1) % len(line)] * ((t * len(line)) % 1)
    for i in range(n):
        p, r = on(rim, i / n), on(low, i / n)
        m = (p + r) / 2 + np.array([0, -.035, .01])
        k.sweep([p, m, r], .0048, "cord", sides=5, caps=False)
    for t in np.linspace(.2, .95, 3):  # rings of cord round the bowl
        k.sweep([on(rim, w / 28) * t + on(low, w / 28) * (1 - t) - np.array([0, .13 * t * (1 - t), 0]) for w in range(28)], .004, "cord", sides=5, closed=True)
    for x, z in ((-.3, -.2), (.3, -.2), (0, .33)):
        k.sweep([(x * .55, .33 if z < 0 else .4, z * .55), (x, 0, z)], .0095, "steel_black", sides=7)


def screen(length, tall):
    """Weathered boards one over the other on two posts, seen from both sides; along x, its middle at 0."""
    for x in (-length / 2 + .12, length / 2 - .1):
        k.box(x - .035, x + .035, 0, tall, -.02, .03, "old_wood_dark", r=.004)
    y = .04
    while y < tall - .08:
        w = .11 + .03 * q.random()
        with k.at((q.random() - .5) * .05, y + w / 2, -.031, roll=(q.random() - .5) * 1.3):
            half = length / 2 + .04 * (q.random() - .4)
            k.box(-half, half, -w / 2, w / 2, -.011, .011, pick(("old_wood", "old_wood", "old_wood_dark")), r=.004)
        y += w + .028 + .035 * q.random()


def tall_plant():
    """A pale pot with long-leaved stems, half its leaves gone yellow."""
    pot([(0, 0), (.17, 0), (.18, .01), (.262, .47), (.275, .475), (.275, .5), (.245, .5), (.235, .45)], "pot_pale", .238, .45)
    for i in range(17):
        a, lean = q.random() * TAU, .1 + .32 * q.random()
        tall = .55 + .6 * q.random()
        top_ = np.array([math.cos(a) * lean, .45 + tall, math.sin(a) * lean])
        foot = np.array([math.cos(a) * .1 * q.random(), .44, math.sin(a) * .1 * q.random()])
        mid_ = (foot + top_) / 2 + np.array([-math.cos(a) * .05, .06, -math.sin(a) * .05])
        k.sweep([foot, mid_, top_], .0055, "leaf_long_pale", sides=5, scale=[1, .8, .5])
        for j in range(13):
            t = .3 + .7 * j / 12
            p = (1 - t) ** 2 * foot + 2 * t * (1 - t) * mid_ + t * t * top_
            w = j * 2.4 + a
            k.leaf(p, (math.cos(w), .75 - .9 * (1 - t) * q.random(), math.sin(w)), .13 + .05 * q.random(), "leaf_long_pale" if q.random() < .28 else "leaf_long", droop=.35, wide=.09)


def parasol_foot():
    k.lathe([(0, 0), (.255, 0), (.275, .02), (.27, .055), (.225, .09)], "washed", 30, hard=.9)
    n, P, N, T, F = 30, [(0, .11, 0)], [(0, 1, 0)], [(0, 0)], []  # its low top: the pebbles straight across it, which a lathe draws out
    for j in (1, 2, 3):
        for i in range(n):
            a, r = TAU * i / n, .075 * j
            P.append((r * math.cos(a), .11 - .02 * (j / 3) ** 2, r * math.sin(a)))
            N.append(unit(np.array([.06 * j * math.cos(a), 1, .06 * j * math.sin(a)])))
            T.append((r * math.cos(a), r * math.sin(a)))
            i2, a0, b0 = (i + 1) % n, 1 + (j - 2) * n, 1 + (j - 1) * n
            F += [(0, b0 + i2, b0 + i)] if j == 1 else [(a0 + i, a0 + i2, b0 + i2), (a0 + i, b0 + i2, b0 + i)]
    k.add(P, N, T, F, "washed")
    k.lathe([(.027, .1), (.027, .5), (.023, .5), (.023, .3)], "steel", 16)
    k.lathe([(.032, .13), (.036, .13), (.036, .2), (.03, .21)], "steel", 16)


def shell_chair():
    """A pale moulded shell on thin black legs; it looks to -z."""
    def seat(a, b):
        x = .235 * (2 * a - 1)
        rim = abs(2 * a - 1) ** 3
        if b < .5:
            z, y = -.21 + .8 * b, .435 + .03 * rim - .018 * math.sin(math.pi * b * 2) + .012 * (1 - 2 * b) ** 4 * -1
        else:
            t = (b - .5) * 2
            z, y = .19 + .055 * t - .05 * rim * t, .435 + .36 * t ** 1.15 + .02 * rim * (1 - t)
        return (x * (1 - .2 * max(0, b - .75) * 4 * .4), y, z)
    k.sheet(seat, 10, 14, "shell", out=(0, 1, -.6), both=True)
    for x in (-1, 1):
        for z in (-1, 1):
            k.sweep([(x * .13, .42, z * .1), (x * .21, 0, z * .2)], .0065, "steel_black", sides=6)
        k.sweep([(x * .17, .21, -.15), (x * .17, .21, .15)], .0045, "steel_black", sides=5)
    k.sweep([(-.17, .21, 0), (.17, .21, 0)], .0045, "steel_black", sides=5)


def plain_table(hx, hz, mat, leg="steel_black", slant=.05):
    boards(-hx, hx, -hz, hz, .715, .032, .15, mat, along="x" if hx > hz else "z")
    for x in (-1, 1):
        for z in (-1, 1):
            k.sweep([(x * (hx - .1), .715, z * (hz - .1)), (x * (hx - .1 + slant), 0, z * (hz - .1 + slant * .5))], (.02, .02), leg, shape="rect", up=(1, 0, 0))
    k.box(-hx + .08, hx - .08, .67, .713, -hz + .08, -hz + .1, leg, r=.002)
    k.box(-hx + .08, hx - .08, .67, .713, hz - .1, hz - .08, leg, r=.002)


def stove():
    """A dark stove, its door to +x where the seats are."""
    k.box(-.25, .25, .09, .98, -.27, .27, "stove", r=.012)
    k.box(-.27, .27, .98, 1.02, -.29, .29, "stove", r=.008)
    k.box(-.2, .2, 0, .09, -.22, .22, "stove", r=.004)
    k.box(.248, .262, .36, .86, -.2, .2, "stove", r=.006)
    k.box(.26, .264, .4, .82, -.165, .165, "screen_glass", r=0)
    k.box(.2645, .2655, .43, .5, -.13, .13, "ember", r=0)
    k.box(.262, .29, .58, .6, .17, .185, "steel", r=.003)


def planter():
    """A trough on legs, last summer's stalks in it."""
    k.box(-.42, .42, .48, .78, -.2, -.185, "anthracite", r=.003)
    k.box(-.42, .42, .48, .78, .185, .2, "anthracite", r=.003)
    k.box(-.42, -.405, .48, .78, -.2, .2, "anthracite", r=.003)
    k.box(.405, .42, .48, .78, -.2, .2, "anthracite", r=.003)
    k.box(-.41, .41, .5, .74, -.19, .19, "soil", r=0)
    for x in (-.39, .39):
        for z in (-.17, .17):
            k.box(x - .018, x + .018, 0, .5, z - .018, z + .018, "anthracite", r=.002)
    for i in range(34):
        x, z, a = (q.random() - .5) * .74, (q.random() - .5) * .3, q.random() * TAU
        k.leaf(np.array([x, .74, z]), (math.cos(a) * .4, 1, math.sin(a) * .4), .1 + .16 * q.random(), "weed_dry" if q.random() < .55 else "weed", droop=.4, wide=.1)


def side_table():
    boards(-.27, .27, -.21, .21, .63, .025, .09, "pale_wood")
    boards(-.25, .25, -.19, .19, .2, .02, .09, "pale_wood")
    for x in (-.24, .24):
        for z in (-.18, .18):
            k.box(x - .018, x + .018, 0, .63, z - .018, z + .018, "pale_wood", r=.003)
    for x, z, r in ((-.12, .02, .07), (.1, -.04, .055)):
        k.lathe([(0, .655), (r * .75, .655), (r, .655 + r * 1.7), (r * .9, .655 + r * 1.7), (r * .8, .655 + r * 1.4), (0, .655 + r * 1.4)], "terracotta", 16, x=x, z=z)
        for i in range(9):
            a = q.random() * TAU
            k.leaf(np.array([x, .655 + r * 1.4, z]), (math.cos(a) * .7, 1, math.sin(a) * .7), .07 + .06 * q.random(), "weed", droop=.5, wide=.2)


put(lounge, *AT["lounge"], turn=180)
put(slat_table, *AT["low_table"])
put(cord_chair, *AT["round_chair"], turn=172)
(ua, va), (ub, vb) = SITE["screen"]
put(screen, (ua + ub) / 2, (va + vb) / 2, turn=math.degrees(math.atan2(vb - va, ub - ua)), length=math.dist((ua, va), (ub, vb)), tall=2.42)
put(tall_plant, *AT["pot_plant"])
put(olive, *AT["pot_olive"], tall=1.45, r_pot=.36, h_pot=.52, mat="pot_pale", seed=4)
put(parasol_foot, *AT["parasol"], turn=20)
put(plain_table, *AT["table_out"], hx=1.1, hz=.5, mat="teak_grey")
put(lantern, AT["table_out"][0] + .45, AT["table_out"][1] + .05, TER + .748, 20, h=.3, w=.15)
put(plain_table, *AT["table_in"], hx=.45, hz=.95, mat="pale_wood")
put(plain_table, *AT["table_in2"], hx=.95, hz=.45, mat="pale_wood")
for u, v, w in SITE["chairs"]:
    put(shell_chair, u, v, turn=90 * w + 6 * (q.random() - .5))
put(lantern, AT["table_in"][0] + .05, AT["table_in"][1] - .3, TER + .748, 12, h=.32, w=.16)
put(stove, *AT["stove"])
u, v = AT["stove"]
tube(bend([(u, TER + 1.02, v), (u, TER + 1.22, v), (u - .3, TER + 1.22, v)], .08), .06, "stove", 14)
for i, (u, v, r, tall) in enumerate(SITE["pots"]):  # two pots with a small evergreen in the corner by the garage
    with k.at(u, LEVEL, v, turn=40 * i):
        pot([(0, 0), (r * .78, 0), (r * .8, .01), (r, tall - .03), (r * 1.06, tall - .03), (r * 1.06, tall), (r * .9, tall), (r * .88, tall - .06)], "concrete", r * .89, tall - .05, sides=24)
        for j in range(150):
            a, lean, up = q.random() * TAU, q.random() ** .6, q.random()
            p = np.array([math.cos(a) * r * .95 * lean, tall - .03 + (.3 + .1 * i) * up * (1.05 - .55 * lean), math.sin(a) * r * .95 * lean])
            k.leaf(p, (math.cos(a) * (.3 + lean), .55 + .5 * q.random(), math.sin(a) * (.3 + lean)), .045 + .03 * q.random(), "leaf_box_dark" if q.random() < .45 else "leaf_ivy", droop=.3, wide=.32)
put(planter, *AT["planter"], turn=3)
put(side_table, *AT["side_table"], turn=-7)
with k.at(16.9, TER, 9.8):  # the mat before the garage's glass door
    k.box(-.75, .75, 0, .013, -.3, .3, "coir", r=.004)
u0, u1 = SITE["steps"]  # the two blocks one steps up from the lawn by, worn
for i in (1, 2):
    v0, y = 15.9 + .34 * (i - 1), TER - .16 * i
    k.box(u0 - .006, u1 + .006, y - .2, y + .006, v0 - .004, v0 + .346, "concrete", r=.012)

# ------------------------------------------------------------------------------------------------ before the house
gravel = lambda u, v: max(LEVEL - .3 * max(0, 1 - u / 2.2) * max(0, min(1, -v / 1.36)) + .07 * max(0, min(1, (v + 3.4) / 1.7)) * max(0, min(1, (u - 14.1) / .5)), g(u, v) + .05)  # as the house's tool lays it
edge_in = [(11.75, -4.05), (12.35, -4.62), (13.0, -5.05), (13.65, -5.42), (14.2, -5.5)]  # a border of pavers in the bed, two rows, sunk and out of line
bed_h = lambda u, v: max(g(u, v) + .035, -.2) + .06
for row in (0, 1):
    pts = []
    for a, b in zip(edge_in, edge_in[1:]):
        n = max(1, round(math.dist(a, b) / .212))
        pts += [((a[0] + (b[0] - a[0]) * i / n), a[1] + (b[1] - a[1]) * i / n, math.degrees(math.atan2(b[1] - a[1], b[0] - a[0]))) for i in range(n)]
    for u, v, turn in pts:
        if math.dist((u, v), SITE["magnolia"]) < .45:  # none in its foot
            continue
        t = math.radians(turn)
        slab((u - math.sin(t) * .115 * row, v + math.cos(t) * .115 * row, bed_h(u, v) - .048 + .022 * q.random() - .014 * row), (.203, .102, .07), turn + 5 * (q.random() - .5), q.choice(("paver", "paver", "paver_dark")), 4 * (q.random() - .5))
for u, v, turn in ((12.7, -3.4, 30), (13.2, -4.2, 74), (13.5, -4.75, 12), (12.45, -2.5, 51)):
    slab((u, v, bed_h(u, v) - .025), (.2, .1, .065), turn, "paver_dark", 7)
with k.at(12.5, bed_h(12.5, -4.35), -4.35, turn=25):  # a stone, half in the soil
    k.ball(.12, "stone", 0, 0, 0, 9, 5, squash=.55)
with k.at(16.8, LEVEL + .004, -4.97, turn=4):  # a rusty plate over a pit in the drive
    k.box(-.45, .45, 0, .006, -.58, .58, "corten", r=.002)
with k.at(14.45, max(LEVEL, g(14.45, -8.5)) + .045, -8.5):  # a round lamp in the kerb
    k.lathe([(.098, -.05), (.098, 0), (.095, .012), (.062, .012), (.062, .004)], "steel", 24)
    k.lathe([(.062, .008), (0, .008)], "lens_low", 20)
hu, hv = 12.3, -3.05  # a hazel with corkscrew twigs
for i in range(24):
    a, lean, tall = i * 2.4 + q.random(), .25 + .55 * q.random(), .7 + 1.0 * q.random()
    twist, turns = .035 + .035 * q.random(), 2.2 + 2 * q.random()
    line = []
    for t in np.linspace(0, 1, 13):
        w = a + t * TAU * turns
        line.append((hu + math.cos(a) * lean * t ** 1.3 + twist * t ** .5 * math.cos(w), bed_h(hu, hv) - .04 + tall * t ** .8 + twist * .5 * math.sin(2 * w), hv + math.sin(a) * lean * t ** 1.3 + twist * t ** .5 * math.sin(w)))
    k.sweep(line, .012 + .006 * q.random(), "hazel", sides=5, scale=np.linspace(1, .22, 13), caps=False)
    for j in (6, 8, 10):
        p = np.array(line[j])
        w = q.random() * TAU
        k.sweep([p + np.array([math.cos(w + s * 2.2) * .05 * s, .05 * s, math.sin(w + s * 2.2) * .05 * s]) for s in range(5)], .0042, "hazel", sides=4, scale=[1, .85, .7, .5, .3], caps=False)
for i in range(420):  # ivy up the garage's right corner
    t = q.random() ** 1.5
    y = LEVEL + 2.35 * t
    reach = (.75 - .5 * t) * (.35 + .65 * q.random())
    if q.random() < .6:
        p, n3 = np.array([21.45 - reach, y, VF + .06 - .02 - .03 * q.random()]), np.array([0, 0, -1])
    else:
        p, n3 = np.array([21.45 + .02 + .03 * q.random(), y, VF + .06 + reach]), np.array([1, 0, 0])
    k.leaf(p, unit(n3 * .7 + np.array([(q.random() - .5), -.5 + .5 * q.random(), (q.random() - .5)])), .06 + .045 * q.random(), "leaf_box_dark" if q.random() < .4 else "leaf_ivy", droop=.4, wide=.45)


# ------------------------------------------------------------------------------------------------ weeds, and what fell from the trees
def tuft(u, v, y, n, tall, mats=("weed", "weed", "weed_dry"), off=.02):
    for _ in range(n):
        a = q.random() * TAU
        k.leaf(np.array([u + off * math.cos(a), y, v + off * math.sin(a)]), (math.cos(a) * .7, .5 + q.random(), math.sin(a) * .7), tall * (.6 + .7 * q.random()), q.choice(mats), droop=.7, wide=.13)


SLABS = [tuple(map(int, s)) for s in re.findall(r"\[(\d), (\d), (\d), (\d)\]", (ROOT / "web/src/world/laidSlabs.ts").read_text(encoding="utf-8"))]
for i in range(36):  # in the terrace's joints, most of them along two lines; the slabs lie as laidSlabs.ts draws them
    a, b = ((12.93, 15.7)[i % 2] + .16 * (q.random() - .5) - 10.4) / .1545, (11.9 + 3.6 * q.random() - 12.407) / .1545
    row = math.floor(b / 5)
    x, y = (a - 6 * row) % 10, b - 5 * row
    near_ = [abs(x - e - s) for sx, sy, sw, sd in SLABS for s in (-10, 0, 10) for e in (sx, sx + sw) if sy - (sy + sd > 5) * 5 * (y < sy + sd - 5) <= y <= sy + sd] or [0]
    off = min(near_)
    side = 1 if any(abs(x + off - e - s) < 1e-6 for sx, _, sw, _ in SLABS for s in (-10, 0, 10) for e in (sx, sx + sw)) else -1
    tuft(10.4 + (a + side * off) * .1545, 12.407 + b * .1545, TER - .005, 6, .022, ("weed", "weed", "leaf_ivy", "weed_dry"), .006)
for i in range(46):  # along the terrace's edge and the foot of the walls
    t = q.random()
    u, v, y = (.4 + 17 * t, 15.86, TER) if i % 2 else (14.6 + 6.7 * t, VF + .02 - .05 * q.random(), LEVEL)
    if i % 2 == 0 and 7.4 < u < 9.6:  # not on the steps
        continue
    tuft(u, v, y, 6, .07)
for i in range(60):
    u, v = 14.6 + 7 * q.random(), -2 - 12 * q.random()
    if min(abs(u - 18), abs(u - 15.5) * 2) > .9:
        tuft(u, v, gravel(u, v), 5, .06)
with k.into("fall"):
    def lie(u, v, y, size, mats, tip=.5):
        a = q.random() * TAU
        k.leaf(np.array([u, y, v]), (math.cos(a), (q.random() - .4) * tip, math.sin(a)), size, q.choice(mats), droop=.35 * q.random(), wide=.33)
    small, big = ("leaf_dead", "leaf_dead", "leaf_dead_pale", "leaf_dead_dark"), ("leaf_big", "leaf_big_dark", "leaf_big_pale", "leaf_dead")
    mu, mv = SITE["magnolia"]
    thick = lambda u, v: 1.15 * math.exp(-math.hypot(u - mu, v - mv) / 6.5) + .14 * (1 + math.sin(u * 1.3 + v * .9)) - .08
    def off_bed(u, v):
        """How far a place on the lawn is from the bed and the drive's kerb (below 0: in them)."""
        ring = SITE["bed"]
        inside = sum((a[1] > v) != (b[1] > v) and u < a[0] + (v - a[1]) * (b[0] - a[0]) / (b[1] - a[1]) for a, b in zip(ring, ring[1:] + ring[:1])) % 2
        d = min(math.dist((u, v), (a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)) for a, b in zip(ring, ring[1:] + ring[:1]) for t in [max(0, min(1, ((u - a[0]) * (b[0] - a[0]) + (v - a[1]) * (b[1] - a[1])) / math.dist(a, b) ** 2))])
        return -d if inside else min(d, 14.35 - u) if v < -5 else d if u < 12.6 else -1
    on_lawn = lambda u, v: v < -1.6 and off_bed(u, v) > .12
    litter(-2.6, 14.3, -14.3, -1.6, g, lambda u, v: thick(u, v) * min(1, off_bed(u, v) / .35) if on_lawn(u, v) else 0, step=.55)
    litter(10.6, 14.5, -6.9, -1.9, bed_h, lambda u, v: .5 if off_bed(u, v) < -.12 else 0, step=.4, lift=-.01)
    litter(14.5, 21.6, VF - .55, VF, gravel, lambda u, v: .3, step=.55, lift=.012)
    litter(14.45, 15.25, -15.5, -7.2, gravel, lambda u, v: .28, step=.8, lift=.012)
    litter(14.4, 15.5, -7.2, -2.6, gravel, lambda u, v: .5, step=.55, lift=.012)
    n = 0
    while n < 190:  # the magnolia's own large ones over the lawn, thicker towards it
        u, v = -1.5 + 15.5 * q.random(), -1.5 - 12.5 * q.random()
        if q.random() > thick(u, v) or not on_lawn(u, v):
            continue
        lie(u, v, g(u, v) + .035 + .02 * q.random(), .09 + .07 * q.random(), big)
        n += 1
    for i in range(120):  # in the bed, and what the wind left along it on the drive
        u, v = 11.2 + 3.2 * q.random(), -2.2 - 4.6 * q.random()
        if math.hypot(u - 12.9, v + 4.3) < 2.2:
            lie(u, v, bed_h(u, v) - .01, .07 + .09 * q.random(), big)
    for i in range(110):
        t, off = q.random(), q.expovariate(1 / .16)
        if i % 3:
            u, v = 14.42 + off, -3.6 - 10 * t
        else:
            u, v = 14.7 + 6.6 * t, VF - .02 - off * .6
        lie(u, v, gravel(u, v) + .012, .05 + .07 * q.random(), big if q.random() < .4 else small)
    for i in range(110):  # on the terrace, in its corners
        t, off = q.random(), q.expovariate(1 / .22)
        u, v = (8.4 + 12 * t, VM + .1 + off) if i % 2 else (.4 + 20 * t, 15.4 - off * 2)
        lie(u, v, TER + .012, .04 + .05 * q.random(), small)
    for i in range(9):
        lie(16.8 + .7 * (q.random() - .5), -4.97 + .9 * (q.random() - .5), LEVEL + .022, .1 + .06 * q.random(), big)

# ------------------------------------------------------------------------------------------------ the weeks round Christmas
with k.into("xmas"):
    a, b, c = (C0 + .05, glass_h(C0) - .24, CV - .13), (CM, CRY - .24, CV - .13), (C1 - .05, glass_h(C1) - .24, CV - .13)
    string([a, b, c], .13)  # inside the glass room's gable
    string([(C1 - .13, 2.44, CV - .2), (C1 - .13, 2.44, VM + .4)], .16)

# ------------------------------------------------------------------------------------------------ and
v0, v1, uo, ya, yb = SITE["side"]  # the ribs of the sheets over the path along the left gable
tip = math.degrees(math.atan2(ya - yb, -uo))
for i in range(int((v1 - v0) / .29) + 1):
    with k.at(0, ya + .002, v0 + .06 + i * .29, roll=tip):
        k.box(-math.hypot(uo, ya - yb), 0, -.002, .028, -.024, .024, "sheet", r=.006, skip="-y")
        k.box(-math.hypot(uo, ya - yb) + .03, 0, -.062, -.05, -.02, .02, "sheet", r=0)
for i, (u, v, w, d, t, turn) in enumerate(((10.02, 15.64, .3, .2, .16, 20), (10.36, 15.7, .26, .2, .13, -35), (10.22, 15.62, .22, .11, .06, 75), (10.5, 15.63, .19, .09, .06, 12))):  # where a slab has gone: broken stones in the hole
    slab((u, v, TER - .16 + (.1 if i == 2 else 0)), (w, d, t), turn, ("rubble", "concrete", "rubble_red", "rubble_red")[i], 6 * (q.random() - .5))
for i in range(16):
    tuft(9.95 + .62 * q.random(), 15.6 + .16 * q.random(), TER - .15, 6, .12)

save("molenhoek_home", HOUSE, share={"leaf_mh-home-front": .72, "leaf_mh-home-garage-1": .9, "leaf_mh-home-garage-2": .9})
