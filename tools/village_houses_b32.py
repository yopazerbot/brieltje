"""Hand-made houses among the generated ones, package B32: thirteen houses round the junction in Blekte.

  blender -b -P tools/village_houses_b32.py -- web/public/models [vh_tile_villa ...]

writes web/public/models/<name>.glb for each house, or for the ones named, with the toolkit (village_houses_kit.py) and
the helpers of village_houses_b28.py to _b31.py. A house is named by its spot in the model's metres, never by an address.

Each stands on its plan from the open data; its kind, colours and main openings were compared by eye with public street
pictures (April 2023, those by the eastern road July 2019), in which none of them is blurred. Where the data is older than
a house, the pictures win. The sides and backs that no picture shows are ours: openings of their kind, not a portrait.
Nothing personal is modelled (no number, name, letterbox, charger, vehicle, plate or business sign).
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from village_houses_b31 import *  # noqa: E402,F403  (the toolkit and the helpers; its own houses are not built)

BEECH = {"texture": "hedge", "tint": "#a07c4a"}
CHIPS = {"texture": "gravel", "tint": "#6d5a4b"}


# ======================================================================================================================
# Helpers of this package.
def board_shutters(h, w, o, wide, color, edge=None, lines=None):
    """Shutters standing open beside a window, `wide` each: a frame in a second colour (`edge`), or louvres (`lines`)."""
    for s, k in ((o.s - o.w / 2 - .03, -1), (o.s + o.w / 2 + .03, 1)):
        a, b = sorted((s, s + k * wide))
        h.wbox(*w, "vh_frames_small", a, b, o.y - .03, o.y + o.h + .03, -.045, 0, edge or color)
        if edge:
            h.wbox(*w, "vh_frames_small", a + .07, b - .07, o.y + .05, o.y + o.h - .05, -.055, -.045, color)
        if lines:
            y = o.y + .08
            while y < o.y + o.h - .06:
                h.wbox(*w, "vh_frames_small", a + .05, b - .05, y - .012, y + .012, -.056, -.045, lines)
                y += .09


def half_round(h, w, s0, s1, y, deep, mesh, ring=.24, color=None, steps=12):
    """Rounds the square head of a hole into a half circle springing at y (its top at y + half the width)."""
    arch_head(h, *w, s0, s1, y, (s1 - s0) / 2 - .001, deep, mesh, ring=ring, color=color, steps=steps)  # noqa: F405


def arch_wall(h, u0, u1, d, thick, clear, spring, mesh="vh_brick"):
    """A free-standing garden arch across the plan's u, its top round as well: `clear` wide inside, springing at `spring`."""
    c, R, r = (u0 + u1) / 2, (u1 - u0) / 2, clear / 2
    g, n = h.ground(c, d) - .3, 12
    for a, b in ((u0, c - r), (c + r, u1)):
        h.box(mesh, a, b, d, d + thick, g, spring)
    P = lambda q, i: (c + q * math.cos(math.pi * i / n), spring + q * math.sin(math.pi * i / n))  # noqa: E731,F405
    for i in range(n):
        a, b, e, f = P(r, i), P(r, i + 1), P(R, i + 1), P(R, i)
        for dd, k in ((d, -1), (d + thick, 1)):
            h.poly(mesh, [(p[0], dd, p[1]) for p in (a, b, e, f)], (0, k, 0))
        t = math.pi * (i + .5) / n  # noqa: F405
        for (p, q), k in (((f, e), 1), ((a, b), -1)):
            h.poly(mesh, [(p[0], d, p[1]), (q[0], d, q[1]), (q[0], d + thick, q[1]), (p[0], d + thick, p[1])], (k * math.cos(t), 0, k * math.sin(t)))  # noqa: F405
    h.block("nb_brown", [(u0, d), (u1, d), (u1, d + thick), (u0, d + thick)], g, spring + R)


def pickets(h, a, b, tall, color, step=.16, width=.07, solid=True):
    """A fence of upright boards on two rails."""
    L = math.dist(a, b)  # noqa: F405
    n = max(1, round(L / step))
    t = ((b[0] - a[0]) / L * width / 2, (b[1] - a[1]) / L * width / 2)
    g0, g1 = h.ground(*a), h.ground(*b)
    for y in (.25, tall - .2):
        h.seg("vh_frames_small", a, b, .03, min(g0, g1) + y, min(g0, g1) + y + .07, color)
    for i in range(n + 1):
        p = (a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n)
        g = g0 + (g1 - g0) * i / n
        h.seg("vh_frames_small", (p[0] - t[0], p[1] - t[1]), (p[0] + t[0], p[1] + t[1]), .055, g + .04, g + tall + .05 * math.sin(2.7 * i), color)  # noqa: F405
    if solid:
        h.seg_block("nb_brown", a, b, .1, min(g0, g1), max(g0, g1) + tall)


def pier(h, u, d, w, tall, mesh="vh_brick", foot=.5, stone="#7f8386"):
    """A brick gate pier: a stone foot, two bands and a cap."""
    g = h.ground(u, d)
    r = w / 2
    h.box("vh_stone", u - r - .02, u + r + .02, d - r - .02, d + r + .02, g - .2, g + foot, stone)
    h.box(mesh, u - r, u + r, d - r, d + r, g + foot, g + tall)
    for y in (g + foot + (tall - foot) * .36, g + foot + (tall - foot) * .74):
        h.box("vh_stone", u - r - .012, u + r + .012, d - r - .012, d + r + .012, y, y + .13, stone)
    h.box("vh_stone", u - r - .05, u + r + .05, d - r - .05, d + r + .05, g + tall, g + tall + .09, stone, bottom=True)
    h.block("nb_brown", [(u - r, d - r), (u + r, d - r), (u + r, d + r), (u - r, d + r)], g - .2, g + tall)


def corner_stones(f, u, inward, y0, y1, color):
    """Pale blocks up a wall's end at u, a long and a short one in turn, toward `inward` (1 or -1)."""
    n = max(3, round((y1 - y0) / .3))
    for i in range(n):
        x = .42 if i % 2 else .24
        f.box("vh_stone", u, u + inward * x, y0 + (y1 - y0) * i / n, y0 + (y1 - y0) * (i + 1) / n - .012, -.02, 0, color)


def gone(h, *rings, fences=True):
    """The usual extras: the street model's own yard gives way inside these plan rings."""
    r = [world(h, q) for q in rings]  # noqa: F405
    return {"clear": r, "coversGone": r, "boxesGone": r, **({"fencesGone": r} if fences else {})}


# ======================================================================================================================
# 145. x 1308, z 244: a villa of yellow-beige brick under low hipped roofs of orange-brown tiles: two white arched garage
# doors under a roof of their own, a smaller storey set back over the middle, an arched garden gate beside it.
def tile_villa():
    h = Snapped("vh_tile_villa", [1306.95, 237.18], ([1299.77, 242.17], [1298.67, 248.56]), 0, {  # noqa: F405
        "vh_brick": brick("#c4a988"), "vh_roof": tiles("#cf8a5c", 1.0), "vh_paving": PAVERS, "vh_gravel": CHIPS, "vh_hedge": HEDGE, "vh_grass_small": {"tint": "#b08a5a"}, **MATS})  # noqa: F405
    K, E, W_ = .43, 2.8, "#e9e8e3"
    EDGE = dict(under="#d8d4c8", edge="#7c8084", board=.18)
    garage = hipped(-3.24, 3.24, 0, 12, E, K, over=.5, **EDGE)  # noqa: F405
    low = hipped(-9.41, 3.25, 6.3, 19.51, E, K, over=.5, **EDGE)  # noqa: F405
    top = hipped(-7.0, 1.2, 9.2, 17.2, 5.3, K, over=.55, **EDGE)  # noqa: F405
    ring = list(h.ring)
    WF = dict(frame=W_, reveal=.14)
    ops = [at((-1.45, 0), .02, 2.35, 2.12, kind="hole", reveal=.2, sill=False), at((1.5, 0), .02, 2.35, 2.12, kind="hole", reveal=.2, sill=False), at((-7.2, 6.3), .88, 1.15, 1.12, cols=2, **WF),  # noqa: F405
           at((-5.0, 6.3), .03, 1.5, 2.15, kind="hole", reveal=.2, sill=False), at((-9.4, 10.5), .9, 1.4, 1.1, cols=2, **WF), at((-9.4, 15.5), .9, 1.8, 1.1, cols=2, **WF), at((3.25, 9), .9, .8, .8, **WF),  # noqa: F405
           at((3.25, 14), .9, 1.6, 1.2, cols=2, **WF), at((-5.5, 19.5), .05, 3.2, 2.1, cols=3, sill=False, **WF), at((-.5, 19.5), .9, 1.6, 1.2, cols=2, **WF)]  # noqa: F405
    walls = shell(h, [garage, low], [], ops, [], ring=ring)  # noqa: F405
    up = [(-7.0, 9.2), (1.2, 9.2), (1.2, 17.2), (-7.0, 17.2)]
    shell(h, [top], [], [at((-4.6, 9.2), 4.05, 1.15, .95, cols=2, **WF), at((-7.0, 11.4), 4.05, .7, .95, **WF), at((-7.0, 13.2), 4.05, .7, .95, **WF), at((1.2, 13), 4.05, 1.1, .95, cols=2, **WF), at((-3, 17.2), 4.05, 1.6, .95, cols=2, **WF)], [], ring=up,  # noqa: F405
          bottoms=[(p, 3.0) for p in ((-3, 9.2), (1.2, 13), (-3, 17.2), (-7, 13))])
    draw_roofs(h, [garage, low, top])  # noqa: F405
    f, g = Face(h, ring, walls, (0, 0)), Face(h, ring, walls, (-6, 6.3))  # noqa: F405
    for u in (-1.45, 1.5):
        a, b = f.span(u - 1.175, u + 1.175)
        leaf(h, *f.w, a, b, .02, 2.14, "#eeeeec", .2, ribs=.26, rib_color="#cfcfcb")  # noqa: F405
        arch_head(h, *f.w, a, b, 1.84, .3, .2, "vh_brick", ring=.2)  # noqa: F405
    a, b = g.span(-5.75, -4.25)
    m = g.S(-4.72)
    leaf(h, *g.w, *sorted((g.S(-5.3), g.S(-4.25))), .03, 2.18, "#e6e5e0", .2)  # noqa: F405
    g.box("vh_glass", -5.72, -5.33, .1, 2.15, .17, .19)
    g.box("vh_frames_small", -5.36, -5.28, .03, 2.18, .13, .2, W_)
    h.wbox(*g.w, "vh_metal_small", m - .03, m + .03, 1.0, 1.06, .12, .16, "#b9bcbd")
    arch_head(h, *g.w, a, b, 1.95, .23, .2, "vh_brick", ring=.2)  # noqa: F405
    for u0, u1, d, e in ((-3.7, 3.7, -.5, E - .18), (-9.9, -3.75, 5.8, E - .18)):
        h.gutter((u0, d, e), (u1, d, e), (0, -1, 0), "#7c8084", down=[(u1 - .55, d + .44, h.ground(u1, d))] if d < 0 else [(-9.3, 6.18, h.ground(-9.3, 6))])
    h.gutter((-7.5, 8.65, 5.12), (1.7, 8.65, 5.12), (0, -1, 0), "#7c8084")
    h.chimney(-7.35, 14.6, .7, 1.1, 2.9, 6.9, "vh_brick", cap="#8b7d6a")
    arch_wall(h, -11.15, -9.45, 6.25, .4, 1.05, 1.6)
    planks(h, lambda s, y, dep=0.0: (-10.85 + s, 6.4 + dep, y), (0, -1, 0), (1, 0, 0), .02, 1.08, .05, 2.08, "#7a5632", "#553a20", .1, leaves=1)  # noqa: F405
    # The wooden gate on the other side, the drive, the bed of bark.
    for u0, u1 in ((3.3, 4.6), (4.72, 6.1), (6.16, 7.6)):
        q = h.ground(u0, 1.2)
        planks(h, lambda s, y, dep=0.0, u0=u0: (u0 + s, 1.2 + dep, y), (0, -1, 0), (1, 0, 0), 0, u1 - u0, q + .05, q + 1.95, "#8c7050", "#5f4b34", .06, step=.13, leaves=1)  # noqa: F405
    h.seg_block("nb_brown", (3.3, 1.22), (7.6, 1.22), .1, h.ground(5, 1.2), h.ground(5, 1.2) + 1.95)
    drive, bed, side = [(-3.7, -7.0), (3.6, -7.0), (3.6, -.02), (-3.7, -.02)], [(-10.6, -6.6), (-3.8, -6.6), (-3.8, 6.2), (-10.6, 6.2)], [(3.65, -6.6), (7.6, -6.6), (7.6, 1.15), (3.65, 1.15)]
    h.pave(drive)
    h.pave([(-5.9, 1.0), (-3.3, 1.0), (-3.3, 6.2), (-5.9, 6.2)], lift=.05)
    h.pave(bed, mesh="vh_gravel")
    h.pave(side, mesh="vh_gravel")
    grasses(h, [(-7.6, 4.9), (-8.3, 4.7), (-6.6, 4.8), (-9.2, 1.5), (-7.0, .6), (-8.8, -2.2), (-6.2, -3.2)], .5, 3)  # noqa: F405
    box_hedge(h, [(-10.6, -6.4), (-5.4, -6.4)], 1.1, .85)  # noqa: F405
    pier(h, -4.35, -6.3, .75, 1.05, foot=.12, stone="#a8977c")
    h.export(gone(h, [(-10.8, -7.0), (7.8, -7.0), (7.8, 1.3), (3.3, 1.3), (3.3, 0), (-3.3, 0), (-3.3, 6.2), (-10.8, 6.2)]))


# ======================================================================================================================
# 146. x 1312, z 222: a long house of taupe brick, its plain gable to the street with a wide dark garage door in a pale
# frame; dark tiles with two roof windows and two chimneys, a beech hedge round the front lawn.
def gable_drive():
    h = Snapped("vh_gable_drive", [1320.25, 228.79], ([1304.15, 215.95], [1302.5, 225.82]), 0, {  # noqa: F405
        "vh_brick": brick("#b39a86"), "vh_roof": tiles("#57504c", .9), "vh_paving": PAVERS, "vh_beech": BEECH, **MATS})  # noqa: F405
    U, DB, ES, K, DARK = 5.0, 18.0, 3.3, .67, "#2d2a29"
    main = along_d(-U, U, 0, DB, ES, K, over=.14, verge=.07, under="#4c4642", edge="#3b3532", board=.14)  # noqa: F405
    body = list(h.ring)
    FR = dict(frame=DARK, reveal=.14)
    ops = [at((-.13, 0), 3.5, 1.15, 1.35, cols=2, **FR), at((-3.45, 0), .12, 1.15, 2.05, sill=False, **FR), at((-1.1, 0), .12, 1.2, 2.05, sill=False, **FR), at((2.55, 0), .03, 2.4, 2.17, kind="hole", reveal=.16, sill=False),  # noqa: F405
           at((U, 2.6), 1.05, 1.5, .85, cols=2, **FR), at((U, 6.4), 1.05, 1.5, .85, cols=2, **FR), at((U, 9.4), .05, 1.0, 2.1, kind="door", panels="glass", door=DARK, sill=False), at((U, 13), .9, 1.8, 1.1, cols=2, **FR),  # noqa: F405
           at((-U, 3.5), .9, 1.8, 1.2, cols=2, **FR), at((-U, 8.5), .05, 2.6, 2.1, cols=2, sill=False, **FR), at((-U, 13.8), .9, 1.8, 1.2, cols=2, **FR), at((-2.2, DB), .05, 2.8, 2.1, cols=3, sill=False, **FR), at((2.4, DB), .9, 1.4, 1.2, cols=2, **FR), at((0, DB), 3.6, 1.6, 1.2, cols=2, **FR)]  # noqa: F405
    walls = shell(h, [main], [], ops, [(.1, "vh_brick", "#8d7867")], ring=body)  # noqa: F405
    draw_roofs(h, [main])  # noqa: F405
    f = Face(h, body, walls, (0, 0))  # noqa: F405
    leaf(h, *f.w, *f.span(1.35, 3.75), .03, 2.2, "#35333a", .16, ribs=.43, rib_color="#222126")  # noqa: F405
    for a, b, y0, y1 in ((1.18, 1.36, 0, 2.36), (3.74, 3.92, 0, 2.36), (1.18, 3.92, 2.2, 2.36)):
        f.box("vh_stone", a, b, y0, y1, -.02, .02, "#c9bfae")
    for u in (1.75, 2.6):
        f.box("vh_metal_small", u - .06, u + .06, 2.58, 2.7, -.14, 0, "#dcdcd8")
    for u in (-U - .14, U + .14):
        h.gutter((u, .1, ES - .24), (u, DB - .1, ES - .24), (1 if u > 0 else -1, 0, 0), DARK, down=[(math.copysign(U + .05, u), .35, h.ground(u, .3)), (math.copysign(U + .05, u), DB - .4, h.ground(u, DB))])  # noqa: F405
    for d in (4.4, 7.4):
        skylight(h, main.planes[1], 2.3, d, 1.2, .8)  # noqa: F405
    h.chimney(1.5, 8.6, .6, .8, 5.2, 7.5, "vh_brick", cap="#4b4744")
    h.chimney(2.6, 13.4, .6, .8, 4.6, 7.2, "vh_brick", cap="#4b4744")
    drive = [(.95, -7.6), (5.6, -7.6), (5.6, -.02), (.95, -.02)]
    h.pave(drive)
    h.pave([(5.05, -.02), (7.3, -.02), (7.3, 12), (5.05, 12)])
    for pts in ([(-5.6, -6.4), (.5, -6.4)], [(.5, -6.4), (.5, -.9)], [(-5.6, -6.4), (-5.6, -.4)]):
        box_hedge(h, pts, .6, 1.25, mesh="vh_beech")  # noqa: F405
    h.export(gone(h, [(-6.0, -7.6), (7.3, -7.6), (7.3, 12), (5.0, 12), (5.0, 0), (-6.0, 0)]))


# ======================================================================================================================
# 147. x 1260, z 233: a manor of orange-red brick under dark hipped roofs, its middle a step forward round the front door in
# a stone frame; beside it the coach house: a wide half-hipped gable over an arched door. Brick piers and a beech hedge.
def brick_manor():
    h = Snapped("vh_brick_manor", [1254.53, 233.08], ([1266.36, 227.9], [1265.16, 233.4]), 0, {  # noqa: F405
        "vh_brick": brick("#ad6b4f"), "vh_roof": tiles("#55534f", .6), "vh_paving": PAVERS, "vh_beech": BEECH, "vh_hedge": HEDGE, "vh_gravel": CHIPS, **MATS})  # noqa: F405
    STO, FRA, SHU, LEAD = "#9a9a96", "#c6cbd0", "#b5aa98", "#55585b"
    EDGE = dict(under="#5a5c5d", edge="#5d6164", board=.18)
    main = hipped(-6.67, 7.52, .6, 10.55, 6.05, .87, over=.35, kh=.77, **EDGE)  # noqa: F405
    bay = hipped(-2.81, 2.81, 0, 7, 6.05, .87, over=.35, kh=.77, **EDGE)  # noqa: F405
    KW = 1.1
    wing = Roof([(-14.4, -1.68), (-5.9, -1.68), (-5.9, 18.4), (-14.4, 18.4)], [eave((-14.4, 0), (1, 0), 3.55 - .73 * KW, KW), eave((-5.9, 0), (-1, 0), 3.55 - .77 * KW, KW), eave((0, -1.68), (0, 1), 5.75, 1.25)], **EDGE)  # noqa: F405
    body = [(-6.67, .61), (-2.81, .6), (-2.81, 0), (2.81, 0), (2.83, .6), (7.52, .61), (7.48, 10.59), (-6.67, 10.5)]
    FR = dict(frame=FRA, reveal=.15)
    kept = []
    up, lo = dict(cols=2, transom=.68, **FR), dict(cols=2, transom=.7, **FR)
    ops = [at((-5.7, .6), 4.05, 1.05, 1.45, **up), at((-3.85, .6), 4.05, 1.05, 1.45, **up), at((-5.7, .6), .95, 1.05, 1.85, **lo), at((-3.85, .6), .95, 1.05, 1.85, **lo), at_with(kept, (.08, 0), 4.0, 1.05, 1.55, **up),  # noqa: F405
           at((.3, 0), .3, 1.1, 2.62, kind="hole", reveal=.24, sill=False), at((2.1, 0), 2.0, .42, .75, **FR), at((3.85, .6), 4.0, .95, 1.5, **up), at((5.65, .6), 4.0, .95, 1.5, **up), at((3.85, .6), 1.05, .95, 1.72, **lo), at((5.65, .6), 1.05, .95, 1.72, **lo),  # noqa: F405
           at((7.5, 3.2), 4.0, 1.0, 1.5, **up), at((7.5, 8.2), 4.0, 1.0, 1.5, **up), at((7.5, 3.2), 1.05, 1.0, 1.7, **lo), at((-4, 10.5), 4.0, 1.05, 1.5, **up), at((0, 10.5), 4.0, 1.05, 1.5, **up), at((4.5, 10.5), 4.0, 1.05, 1.5, **up), at((3.8, 10.55), .1, 3.0, 2.4, cols=3, sill=False, **FR), at((-1, 10.5), .1, 2.0, 2.4, cols=2, sill=False, **FR)]  # noqa: F405
    walls = shell(h, [main, bay], [], ops, [(.35, "vh_stone", STO)], ring=body)  # noqa: F405
    coach = [(-13.67, -1.54), (-6.67, -1.55), (-6.67, 18.3), (-13.78, 18.34)]
    ops = [at((-8.8, -1.54), .04, 2.6, 3.0, kind="hole", reveal=.25, sill=False), at_with(kept, (-10.2, -1.54), 4.0, 1.15, 1.42, **up), at((-12.05, -1.54), 1.1, .72, 1.4, transom=.7, **FR), at((-13.7, 3), 1.1, .9, 1.4, **lo), at((-13.7, 8), 1.1, .9, 1.4, **lo), at((-13.7, 14), .06, 2.4, 2.3, cols=2, sill=False, **FR), at((-10, 18.3), 1.0, 1.6, 1.3, cols=2, **FR)]  # noqa: F405
    cw = shell(h, [wing], [], ops, [(.2, "vh_stone", STO)], ring=coach)  # noqa: F405
    draw_roofs(h, [main, bay, wing])  # noqa: F405
    annex(h, [(-6.67, 10.55), (-4.9, 10.5), (-4.93, 18.28), (-6.67, 18.3)], 3.1, skip=[(-6.67, 14), (-5.5, 10.5)], ops=[at((-4.9, 14), .06, 3.6, 2.2, cols=3, sill=False, **FR)])  # noqa: F405
    f, l, r, c = (Face(h, body, walls, (0, 0)), Face(h, body, walls, (-4, .6)), Face(h, body, walls, (5, .6)), Face(h, coach, cw, (-10, -1.54)))  # noqa: F405
    board_shutters(h, f.w, kept[0][1], .5, SHU, edge="#a2978a")
    board_shutters(h, c.w, kept[1][1], .52, SHU, edge="#a2978a")
    for g, us, w in ((l, (-5.7, -3.85), 1.05), (r, (3.85, 5.65), .95)):
        for u in us:
            for y in (3.88, .85):
                g.box("vh_stone", u - w / 2 - .1, u + w / 2 + .1, y, y + .13, -.05, 0, STO)
        g.headers("#93573f", *[(u, w, y) for u in us for y in (5.5, 2.79)])
    # The front door: a dark panelled leaf, a bow of glass over it, the stone frame, three steps, a lantern.
    leaf(h, *f.w, *f.span(-.25, .85), .3, 2.5, "#2c2a29", .24)  # noqa: F405
    for y0, y1 in ((.45, 1.05), (1.2, 2.35)):
        for u in (-.17, .34):
            f.box("vh_frames_small", u, u + .43, y0, y1, .18, .195, "#3d3a38")
    f.box("vh_glass", -.25, .85, 2.55, 2.92, .2, .22)
    f.box("vh_frames_small", -.25, .85, 2.48, 2.56, .15, .24, "#2c2a29")
    for a, b, y0, y1 in ((-.55, -.25, .1, 2.92), (.85, 1.15, .1, 2.92), (-.55, 1.15, 2.92, 3.2), (-.7, 1.3, 3.2, 3.32)):
        f.box("vh_stone", a, b, y0, y1, -.07 if y0 < 3.2 else -.16, 0, "#a9aaa6")
    g0 = h.ground(.3, -.6)
    for i in range(3):
        h.box("vh_stone", -1.0 + .12 * i, 1.6 - .12 * i, -1.25 + .33 * i, 0, g0 - .3, g0 + (.3 - g0) * (i + 1) / 3, "#8d9093")
    lamp(h, *f.w, f.S(.3), 3.45)  # noqa: F405
    a, b = c.span(-10.1, -7.5)
    mid = (a + b) / 2
    for i in range(2):
        leaf(h, *c.w, *((a, mid - .01) if i == 0 else (mid + .01, b)), .04, 3.04, "#c3c4c1", .25)  # noqa: F405
    for i in range(1, 10):
        h.wbox(*c.w, "vh_frames_small", a + .26 * i - .006, a + .26 * i + .006, .08, 3.0, .195, .205, "#9b9c99")
    arch_head(h, *c.w, a, b, 2.14, .9, .25, "vh_brick", ring=.24, color="#93573f")  # noqa: F405
    e = 6.05 - .2
    for u0, u1, d in ((-7.0, -3.2, .25), (-3.15, 3.15, -.35), (3.2, 7.85, .25)):
        h.gutter((u0, d, e), (u1, d, e), (0, -1, 0), LEAD)
    for u, d in ((-2.95, .54), (2.95, .54), (7.35, .54)):
        h.box("vh_frames_small", u - .05, u + .05, d - .06, d + .04, h.ground(u, d), e, LEAD)
    h.chimney(7.75, 6.6, .7, 1.2, 5.6, 10.3, "vh_brick", cap="#6d6a66")
    h.chimney(-3.0, 6.2, .8, .8, 9.0, 11.0, "vh_brick", cap="#6d6a66")
    # The front garden: the hedge and its piers, the drive, the path to the door between low box.
    D = -13.6
    for u in (-9.9, -5.5, -1.3, 2.8):
        pier(h, u, D, .8, 2.0)
    for a, b in ((-13.4, -10.5), (-4.9, -1.9), (3.4, 7.7)):
        box_hedge(h, [(a, D), (b, D)], .7, 1.55, mesh="vh_beech")  # noqa: F405
        h.pave([(a, D - .9), (b, D - .9), (b, D + .9), (a, D + .9)], mesh="vh_gravel")
    drive, path = [(-9.4, -15.2), (-6.0, -15.2), (-6.0, -1.56), (-10.4, -1.56)], [(-.8, -15.2), (2.3, -15.2), (2.3, -1.2), (-.8, -1.2)]
    h.pave(drive)
    h.pave(path)
    for u in (-1.15, 2.65):
        box_hedge(h, [(u, -12.6), (u, -2.0)], .35, .45, solid=False)  # noqa: F405
    box_hedge(h, [(-5.4, -12.6), (-5.4, -.6)], .4, .5, solid=False)  # noqa: F405
    for u, s in ((-2.2, 1), (4.6, 2), (6.4, 3)):
        ball(h, u, -.75, .42, s)  # noqa: F405
    h.export(gone(h, [(-13.9, -15.3), (8.2, -15.3), (8.2, .4), (-13.9, .4)]))


# ======================================================================================================================
# 148. x 1264, z 265: a new front on an old house: walls of long grey bricks, one tall slit of glass, and between two blocks
# a niche clad in black with the front door in it; solar panels on the slope behind its edge.
def black_slot():
    h = Snapped("vh_black_slot", [1258.42, 264.9], ([1271.48, 262.42], [1270.63, 265.57]), 0, {  # noqa: F405
        "vh_brick": {**brick("#8b8d92"), "stretch": (1.8, .7)}, "vh_roof": tiles("#33363a", .9), "vh_clad": {**RIBS, "tint": "#1f2124"}, "vh_gravel": {"texture": "gravel", "tint": "#6f7378"}, **MATS})  # noqa: F405
    replaces_all(h, [1258.42, 264.9])  # noqa: F405
    BLK, TOP = "#1d1f22", 6.25
    L, R = -1.63, 1.79
    main = along_u(L, R, 0, 9.5, 5.98, .755, over=0, verge=0, under=BLK, edge=BLK, board=.12)  # noqa: F405
    FR = dict(frame=BLK, reveal=.12)
    slab = [(-7.29, 2.17), (-1.62, 2.13), (-1.63, 11.95), (-7.34, 11.97)]
    annex(h, slab, TOP, coping="#2b2d30", skip=[(-1.63, 7)], ops=[at((-6.1, 2.16), .95, .78, 4.4, sill=False, **FR), at((-7.3, 6), 3.6, 1.6, 1.3, cols=2, **FR), at((-7.3, 9), .9, 1.6, 1.2, cols=2, **FR), at((-4.5, 11.96), .05, 4.2, 2.4, cols=3, sill=False, **FR), at((-4.5, 11.96), 3.4, 2.6, 1.5, cols=2, **FR)])  # noqa: F405
    body = [(L, 0), (R, 0), (R, 9.5), (L, 9.5)]
    shell(h, [], [(body, TOP)], [], [], ring=body, skip=[(L, 5), (R, 5), (0, 9.5)])  # noqa: F405
    kept = []
    side = shell(h, [main], [], [at((L, 1.12), .06, 1.15, 2.35, kind="hole", reveal=.1, sill=False), at_with(kept, (L, 1.12), 3.25, 1.1, 1.95, **FR)], [], mesh="vh_clad", ring=body, skip=[(0, 0), (R, 5), (0, 9.5)])  # noqa: F405
    draw_roofs(h, [main])  # noqa: F405
    s = Face(h, body, side, (L, 1.12))  # noqa: F405
    leaf(h, *s.w, *s.span(.545, 1.695), .06, 2.41, "#17191b", .1)  # noqa: F405
    s.box("vh_metal_small", 1.5, 1.55, .6, 1.9, .0, .04, "#8f9294")
    h.box("vh_brick", L, R, .02, .3, 5.8, TOP)
    h.box("vh_stone", L - .03, R, -.03, .33, TOP, TOP + .06, "#2b2d30", bottom=True)
    solar(h, main.planes[0], -1.35, 1.55, .75, 4.3, 3, 2)  # noqa: F405
    h.box("vh_metal_small", R - .1, R - .01, -.1, -.01, h.ground(R, 0), 6.2, "#a9adb0")
    annex(h, [(L, 9.5), (1.77, 9.5), (1.74, 11.95), (L, 11.95)], 5.6, skip=[(0, 9.5), (L, 10.5), (1.76, 10.5)], ops=[at((0, 11.95), 3.4, 1.8, 1.3, cols=2, **FR), at((0, 11.95), .05, 2.2, 2.3, cols=2, sill=False, **FR)])  # noqa: F405
    q = h.ground(-2.3, 1.1)
    h.box("vh_trim", -2.75, L - .02, .5, 1.75, q - .1, q + .1, "#7d6b55")
    yard = [[(-6.3, .8), (L, -2.0), (L, 2.12), (-7.0, 2.14)], [(L, -2.0), (1.7, -3.9), (1.7, -.02), (L, -.02)]]
    for p in yard:
        h.pave(p, mesh="vh_gravel")
    h.export(gone(h, *yard))


# ======================================================================================================================
# 149. x 1268, z 258: its neighbour under the same ridge: two storeys of red brick, black glazed tiles over a white eaves
# box, a white door with three small panes; a lawn behind a fence of red-brown pickets.
def glazed_red():
    h = Snapped("vh_glazed_red", [1273.19, 256.09], ([1271.52, 262.27], [1273.19, 256.09]), 0, {  # noqa: F405
        "vh_brick": brick("#ab5a43"), "vh_roof": tiles("#2f343a", 1.1), "vh_paving": SLABS, "vh_clinker": {"texture": "pavers", "tint": "#857068"}, "vh_grass": {"texture": "grass", "tint": "#8fae58"}, "vh_hedge": HEDGE, **MATS})  # noqa: F405
    for c in ([1257.5, 252.91], [1257.389, 252.729]):
        replaces_all(h, c)  # noqa: F405
    U, DB, ES, K, W_ = 3.2, 9.5, 6.0, .755, "#e8e7e2"
    main = along_u(-U, U, 0, DB, ES, K, over=.32, verge=.06, under=W_, edge="#3a3d40", board=.14)  # noqa: F405
    body = [(-U, 0), (U, 0), (3.21, DB), (-3.18, DB)]
    WF = dict(frame=W_, reveal=.13)
    kept = []
    ops = [at((-1.95, 0), .16, .95, 2.15, kind="hole", reveal=.16, sill=False), at((-1.92, 0), 3.75, .78, 1.3, **WF), at_with(kept, (1.08, 0), 3.78, 2.2, 1.2, cols=3, **WF), at_with(kept, (1.05, 0), .8, 2.1, 1.48, cols=3, **WF),  # noqa: F405
           at_with(kept, (U, 2.5), 3.7, 1.35, 1.15, cols=2, **WF), at((U, 2.4), .85, 1.6, 1.35, cols=3, **WF), at((U, 4.2), 6.9, .95, .95, cols=2, **WF), at((U, 7.4), 3.7, .9, 1.1, **WF), at((-1.4, DB), 3.7, 1.2, 1.2, cols=2, **WF), at((1.4, DB), 3.7, 1.2, 1.2, cols=2, **WF)]  # noqa: F405
    walls = shell(h, [main], [], ops, [(.42, "vh_stone", "#7d746a")], ring=body, skip=[(-U, 5)])  # noqa: F405
    draw_roofs(h, [main])  # noqa: F405
    f, r = Face(h, body, walls, (0, 0)), Face(h, body, walls, (U, 2.5))  # noqa: F405
    leaf(h, *f.w, *f.span(-2.425, -1.475), .16, 2.31, "#e6e4dd", .16)  # noqa: F405
    for y in (.5, 1.2, 1.9):
        f.box("vh_glass", -2.12, -1.9, y, y + .22, .1, .115)
    f.box("vh_metal_small", -1.62, -1.58, 1.0, 1.5, .06, .11, "#b9bcbd")
    f.box("vh_stone", -2.6, -1.3, h.foot, .14, -.35, 0, "#6f7174")
    f.headers("#8d4634", (-1.95, .95, 2.31), (-1.92, .78, 5.05), (1.08, 2.2, 4.98), (1.05, 2.1, 2.28))
    r.headers("#8d4634", (2.5, 1.35, 4.85), (2.4, 1.6, 2.2), (4.2, .95, 7.85))
    for (p, o) in kept[:2]:
        curtain(h, f.w[0], f.w[1], o, .55, "#c4c3bd")  # noqa: F405
    rolled(h, r.w, kept[2][1], .5, color="#e6e4dd")  # noqa: F405
    f.box("vh_trim", -U - .05, U + .1, ES - .3, ES - .16, -.34, 0, W_)
    h.gutter((-U, -.34, ES - .12), (U + .05, -.34, ES - .12), (0, -1, 0), W_)
    h.box("vh_metal_small", -U + .02, -U + .11, -.1, -.01, h.ground(-U, 0), ES - .3, "#a9adb0")
    h.chimney(-.6, 4.4, .55, .55, 9.0, 10.3, "vh_brick")
    low = [(-3.18, DB), (3.21, DB), (3.22, 12.75), (8.14, 12.84), (7.95, 20.07), (-3.11, 19.79)]
    a = annex(h, low, 3.05, coping="#8d8f90", skip=[(0, DB)], ops=[at((4.15, 12.8), .05, .95, 2.1, kind="door", door=W_, sill=False), at((6.55, 12.8), .05, 2.5, 2.15, kind="garage", door=W_, sill=False), at((3.2, 11), .9, 1.4, 1.2, cols=2, **WF), at((8, 16.5), .9, 1.4, 1.0, cols=2, **WF), at((2.5, 19.9), .05, 3.0, 2.2, cols=3, sill=False, **WF)])  # noqa: F405
    lamp(h, *Face(h, low, a, (5, 12.8)).w, 1.0, 2.35)  # noqa: F405
    lawn, slabs, drive = [(-2.9, -3.5), (3.0, -3.5), (3.0, -1.1), (-2.9, -1.1)], [(-3.1, -1.1), (3.6, -1.1), (3.6, -.02), (-3.1, -.02)], [(3.7, -3.8), (8.0, -3.8), (8.0, 12.7), (3.7, 12.7)]
    h.pave(slabs)
    h.pave(drive, mesh="vh_clinker")
    for a, b in (((-3.0, -3.6), (3.3, -3.6)), ((-3.05, -3.6), (-3.05, -.3)), ((3.3, -3.6), (3.3, -1.3))):
        pickets(h, a, b, .95, "#4f312a")
    q = h.ground(1.4, -2.2)  # a small bare fruit tree
    h.rod("vh_frames_small", (1.4, -2.2, q - .1), (1.42, -2.2, q + 1.25), .07, 7, "#5b4d43")
    for i in range(9):
        t, e = 2.4 * i, .75 + .15 * (i % 3)
        p = (1.42 + e * .55 * math.cos(t), -2.2 + e * .55 * math.sin(t), q + 1.55 + .12 * (i % 4))  # noqa: F405
        h.rod("vh_frames_small", (1.42, -2.2, q + 1.0 + .03 * i), p, .035, 5, "#5b4d43")
        for k in (-1, 0, 1):
            h.rod("vh_frames_small", p, (p[0] + .35 * math.cos(t + k * .7), p[1] + .35 * math.sin(t + k * .7), p[2] + .3 + .08 * k), .014, 4, "#6a5b50")  # noqa: F405
    h.export(gone(h, [(-3.1, -4.0), (8.2, -4.0), (8.2, 12.7), (3.3, 12.7), (3.3, 0), (-3.1, 0)]))


# ======================================================================================================================
# 150. x 1268, z 174: a long low cottage right on the road: narrow pale grey bricks on a foot of black tiles, black louvred
# shutters, cream boxes over half-closed blinds, a white eaves box under dark slates; its gables and back are whitewashed.
def black_shutters():
    h = Snapped("vh_black_shutters", [1261.75, 170.49], ([1258.12, 178.86], [1269.88, 183.96]), 0, {  # noqa: F405
        "vh_brick": {**brick("#dcdcd9"), "stretch": (1.25, .8)}, "vh_plaster": render("#e2e0da"), "vh_brick2": brick("#a08a7c"), "vh_roof": tiles("#4d4641", .8), "vh_gravel": {"texture": "gravel", "tint": "#84868a"}, **MATS})  # noqa: F405
    U, DB, ES, K, W_, CR, SH = 6.41, 9.15, 3.1, .62, "#e9e8e4", "#e3d9b8", "#2b2728"
    EDGE = dict(under=W_, edge=W_, board=.2)
    main = along_u(-U, U, 0, DB, ES, K, over=.3, verge=.08, **EDGE)  # noqa: F405
    wing = along_d(1.62, 6.45, DB, 19.1, 2.9, .75, over=.12, under="#5b5650", edge="#5b5650", board=.12)  # noqa: F405
    body = [(-U, 0), (U, 0), (6.43, DB), (-U, DB)]
    WF = dict(frame="#e6dfc8", reveal=.13)
    kept = []
    ops = [at_with(kept, (-3.75, 0), .7, 1.6, 1.32, **WF), at_with(kept, (.97, 0), .7, 1.5, 1.32, **WF), at_with(kept, (4.42, 0), .7, 1.35, 1.32, **WF), at((-.98, 0), .05, .85, 2.02, kind="hole", reveal=.18, sill=False)]  # noqa: F405
    front = shell(h, [main], [], ops, [(.33, "vh_stone", "#2c2f34")], ring=body, skip=[(U, 4), (-U, 4), (0, DB)])  # noqa: F405
    side = []
    walls = shell(h, [main], [], [at_with(side, (-U, 3.5), 3.75, .6, .95, **WF), at_with(side, (-U, 5.6), 3.75, .6, .95, **WF), at((-U, 6.4), .9, 1.2, 1.1, cols=2, **WF), at_with(side, (U, 3.5), 3.75, .65, .95, **WF), at_with(side, (U, 5.6), 3.75, .65, .95, **WF), at((-3.8, DB), .9, 1.4, 1.1, cols=2, **WF), at((-.6, DB), .05, 1.0, 2.05, kind="door", panels="glass", door=W_, sill=False)],  # noqa: F405
                  [(.3, "vh_plaster", "#8c8a86")], mesh="vh_plaster", ring=body, skip=[(0, 0)])
    rear = [(1.62, DB), (6.43, DB), (6.44, 19.1), (1.62, 19.1)]
    shell(h, [wing], [], [at((6.44, 11.5), .9, 1.2, 1.2, cols=2, **WF), at((6.44, 15.8), .9, .9, 1.2, **WF), at((1.62, 12), .05, 1.0, 2.05, kind="door", panels="glass", door=W_, sill=False), at((1.62, 15.5), .9, 1.6, 1.1, cols=2, **WF)], [(.3, "vh_plaster", "#8c8a86")], mesh="vh_plaster", ring=rear, skip=[(4, DB)])  # noqa: F405
    draw_roofs(h, [main, wing])  # noqa: F405
    annex(h, [(-.2, 19.13), (2.26, 19.13), (2.25, 24.93), (-.25, 25.0)], 2.5, mesh="vh_plaster", ops=[at((-.2, 22), .05, .95, 2.05, kind="door", door="#5b4a3d", sill=False)])  # noqa: F405
    f = Face(h, body, front, (0, 0))  # noqa: F405
    for (p, o), wd in zip(kept, (.52, .5, .5)):
        board_shutters(h, f.w, o, wd, SH, lines="#474244")
        rolled(h, f.w, o, .42, color="#e9e9e6", lines="#c8c8c4")  # noqa: F405
        curtain(h, f.w[0], f.w[1], o, .3, "#c9c9c6")  # noqa: F405
        f.box("vh_trim", p[0] - o.w / 2 - .06, p[0] + o.w / 2 + .06, 1.98, 2.12, -.07, .02, CR)
        f.box("vh_stone", p[0] - o.w / 2 - .06, p[0] + o.w / 2 + .06, .6, .69, -.07, 0, "#8b8a86")
        f.headers("#c3c3c0", (p[0], o.w, 2.12))
    f.headers("#c3c3c0", (-.98, .85, 2.12))
    f.box("vh_trim", -1.45, -.51, 2.0, 2.12, -.07, .02, CR)
    f.box("vh_glass", -1.35, -.61, .5, 1.98, .15, .17)
    f.box("vh_trim", -1.405, -.555, .05, .5, .12, .18, "#2b2728")
    for a, b in ((-1.405, -1.34), (-.62, -.555), (-1.0, -.96)):
        f.box("vh_frames_small", a, b, .05, 2.02, .1, .18, CR)
    for i in range(4):
        u = -1.27 + .19 * i
        f.box("vh_frames_small", u, u + .09, .55, 1.95, .14, .15, "#8f8768")
    f.box("vh_stone", -1.5, -.46, h.foot, .05, -.22, 0, "#6f7174")
    lamp(h, *f.w, f.S(-1.82), 1.6)  # noqa: F405
    f.box("vh_trim", -U - .06, U + .06, ES - .3, ES - .14, -.32, 0, W_)
    for i, o in enumerate(q for _, q in side):
        g = Face(h, body, walls, (-U if i < 2 else U, 4))  # noqa: F405
        board_shutters(h, g.w, o, .3, "#5b3e33")
    h.gutter((-U, -.32, ES - .14), (U, -.32, ES - .14), (0, -1, 0), W_, down=[(6.3, -.06, h.ground(6.3, 0))])
    h.chimney(-6.0, DB / 2, .6, 1.0, 5.4, 6.7, "vh_plaster", cap="#8b8a86")
    h.chimney(.35, DB / 2 - .2, .5, .5, 5.6, 6.6, "vh_brick2")
    yard = [(-6.4, -3.2), (5.4, -.45), (5.4, -.02), (-6.4, -.02)]
    h.pave(yard, mesh="vh_gravel")
    railing(h, (-9.6, .3), (-6.55, .3), 1.25, "#1f2022", step=.14)  # noqa: F405
    q = h.ground(-8, .3)
    for a, b in ((-9.5, -8.12), (-8.02, -6.6)):
        h.box("vh_trim", a, b, .28, .32, q + .12, q + .5, "#1f2022")
    h.export(gone(h, yard, [(-10.0, -.3), (-6.4, -.3), (-6.4, .8), (-10.0, .8)]))


# ======================================================================================================================
# 151. x 1299, z 171: an L of mottled brick on the corner of the side street: bands and corner blocks of sandstone, an oak
# door in the corner of the L beside a small stone niche, old slates, a heavy chimney with a bent metal hood; a hedge round it.
def sandstone_bands():
    h = Snapped("vh_sandstone_bands", [1294.1, 165.11], ([1292.84, 177.65], [1298.44, 180.88]), 0, {  # noqa: F405
        "vh_brick": brick("#a37e70"), "vh_roof": tiles("#807a70", .5), "vh_paving": SLABS, "vh_hedge": HEDGE, "vh_shrub_small": {"texture": "hedge", "tint": "#5f7a3f"}, **MATS})  # noqa: F405
    STO, FRA, OAK = "#a89b84", "#8f8a80", "#6a5746"
    EDGE = dict(under="#5a5048", edge="#4a4744", board=.12)
    wing = along_d(-3.23, 3.23, 0, 8.6, 4.35, .87, over=.14, verge=.06, **EDGE)  # noqa: F405
    right = along_u(1.0, 10.54, 6.15, 11.56, 4.2, .92, over=.14, verge=.06, **EDGE)  # noqa: F405
    left = along_u(-7.85, 1.0, 5.69, 11.8, 4.0, .85, over=.14, verge=.06, **EDGE)  # noqa: F405
    back = along_d(-8.32, -1.6, 11.6, 20.65, 2.5, .8, over=.12, verge=.06, **EDGE)  # noqa: F405
    ring = [(-3.24, 5.69), (-3.23, 0), (3.23, 0), (3.2, 6.12), (10.54, 6.18), (10.54, 11.56), (1.0, 11.56), (-1.65, 11.8), (-7.85, 11.8), (-7.84, 5.69)]
    FR = dict(frame=FRA, reveal=.17)
    ops = [at((-1.2, 0), 3.95, 1.0, 1.35, cols=2, **FR), at((.5, 0), 3.95, 1.0, 1.35, cols=2, **FR), at((1.85, 0), .95, .75, 1.25, **FR), at((-1.7, 0), .95, .75, 1.25, **FR), at((3.22, 2.2), .82, 2.15, 1.38, cols=2, **FR), at((3.21, 5.05), .04, .82, 2.08, kind="hole", reveal=.22, sill=False),  # noqa: F405
           at((5.35, 6.15), 2.05, .52, .92, kind="hole", reveal=.14, sill=False), at((8.53, 6.17), .82, .75, 1.32, frame="#3c342e", reveal=.17), at((10.54, 9.6), 3.95, .85, 1.1, **FR), at((10.54, 7.6), .9, .8, 1.2, **FR), at((-7.84, 8.8), .9, 1.6, 1.2, cols=2, **FR), at((-5.5, 5.69), .9, 1.4, 1.2, cols=2, **FR), at((4.0, 11.56), .05, 2.6, 2.15, cols=2, sill=False, **FR), at((8, 11.56), .9, 1.4, 1.2, cols=2, **FR)]  # noqa: F405
    walls = shell(h, [wing, right, left], [], ops, [(.25, "vh_brick", "#7f675c")], ring=ring)  # noqa: F405
    rear = [(-8.28, 11.8), (-1.65, 11.8), (-1.56, 20.61), (-8.28, 20.68)]
    shell(h, [back], [], [at((-1.6, 15), .05, 2.4, 2.1, cols=2, sill=False, **FR), at((-8.28, 16), .9, 1.6, 1.0, cols=2, **FR), at((-5, 20.6), .05, 2.4, 2.1, kind="garage", door="#6a5746", sill=False)], [], ring=rear, skip=[(-5, 11.8)])  # noqa: F405
    draw_roofs(h, [wing, right, left, back])  # noqa: F405
    f, s, r, e = (Face(h, ring, walls, p) for p in ((0, 0), (3.21, 3), (7, 6.15), (10.54, 9)))  # noqa: F405
    for g, a, b in ((f, -3.23, 3.23), (s, 0, 6.1), (r, 3.25, 10.54), (e, 6.18, 11.56)):
        g.box("vh_stone", a, b, 3.12, 3.32, -.015, 0, STO)
    for g, u, k in ((f, 3.23, -1), (f, -3.23, 1), (s, 0, 1), (r, 10.54, -1), (e, 6.18, 1), (e, 11.56, -1)):
        corner_stones(g, u, k, .1, 4.1, STO)
    for g, u, w, y0, y1 in ((s, 2.2, 2.15, .82, 2.2), (r, 8.53, .75, .82, 2.14), (f, 1.85, .75, .95, 2.2), (f, -1.2, 1.0, 3.95, 5.3), (f, .5, 1.0, 3.95, 5.3)):
        quoins(g, u, w, y0, y1, STO)  # noqa: F405
    s.headers("#8c6a5d", (2.2, 2.3, 2.36), (5.05, .9, 2.3))
    quoins(s, 5.05, .82, .04, 2.12, STO, sill=False)  # noqa: F405
    planks(h, *s.w, *s.span(4.64, 5.46), .04, 2.12, OAK, "#46382d", .22, leaves=1)  # noqa: F405
    for i in range(1, 12):  # the iron bars before the wide window
        u = 1.125 + 2.15 * i / 12
        s.box("vh_metal_small", u - .009, u + .009, .9, 2.14, .02, .04, "#d4d2cb")
    r.box("vh_stone", 5.02, 5.68, 2.0, 3.02, .13, .15, "#8d8069")  # the niche: an arched stone frame, empty
    a, b = r.span(5.09, 5.61)
    half_round(h, r.w, a, b, 2.71, .14, "vh_stone", ring=.13, color=STO)
    for u0, u1, y0, y1 in ((4.93, 5.09, 2.0, 2.72), (5.61, 5.77, 2.0, 2.72), (4.9, 5.8, 1.9, 2.05)):
        r.box("vh_stone", u0, u1, y0, y1, -.05, 0, STO)
    e.box("vh_stone", 7.0, 7.55, 3.32, 3.95, -.03, 0, STO)
    e.box("vh_stone", 9.0, 10.2, 5.05, 5.2, -.06, 0, STO)
    skylight(h, right.planes[0], 4.7, 7.25, .75, .95)  # noqa: F405
    # The chimney over the gable and its hood of bent metal.
    cd = 8.86
    h.chimney(10.15, cd, .8, 1.15, 6.0, 7.85, "vh_brick", cap="#6d665c")
    P = lambda t: (cd + .68 * math.cos(t), 7.98 + .36 * math.sin(t))  # noqa: E731,F405
    for i in range(8):
        (d0, y0), (d1, y1) = P(math.pi * i / 8), P(math.pi * (i + 1) / 8)  # noqa: F405
        for k in (1, -1):
            h.poly("vh_metal_small", [(9.7, d0, y0 + .01 * k), (10.6, d0, y0 + .01 * k), (10.6, d1, y1 + .01 * k), (9.7, d1, y1 + .01 * k)], (0, k * math.cos(math.pi * (i + .5) / 8), k * math.sin(math.pi * (i + .5) / 8)), "#4a4644")  # noqa: F405
    h.gutter((3.37, 0, 4.05), (3.37, 5.9, 4.05), (1, 0, 0), "#5b4a40", down=[(3.3, 5.98, h.ground(3.4, 6))])
    h.gutter((3.4, 6.0, 3.9), (10.5, 6.0, 3.9), (0, -1, 0), "#5b4a40")
    path = [(3.4, 3.9), (9.4, 3.9), (9.4, 6.1), (3.4, 6.1)]
    h.pave(path)
    for pts in ([(-5.0, -3.0), (1.6, -3.0)], [(1.6, -3.0), (8.9, 3.4)]):
        box_hedge(h, pts, .8, 1.0)  # noqa: F405
    for i, (u, d, q, t) in enumerate(((-4.4, -1.4, 1.0, 1.0), (-4.7, .8, 1.2, 1.5), (-3.9, 3.0, .7, 1.2), (-2.7, -.9, .7, .8))):
        lumpy(h, "vh_shrub_small", u, d, h.ground(u, d) + t * .7, (q, q * .9, t), i)  # noqa: F405
    h.export(gone(h, [(-5.6, -3.6), (1.9, -3.6), (9.8, 3.4), (10.4, 6.1), (3.2, 6.1), (3.2, 0), (-3.2, 0), (-5.6, 5.6)]))


# ======================================================================================================================
# 152. x 1296, z 272: a house of red-brown brick with its steep gable to the junction, one eaves lower than the other; cream
# shutters edged in dark green, clipped balls of box behind a low hedge, cobbles before it.
def green_shutters():
    h = Snapped("vh_green_shutters", [1305.45, 269.98], ([1288.89, 266.76], [1287.64, 274.82]), 0, {  # noqa: F405
        "vh_brick": brick("#a3634f"), "vh_roof": tiles("#b87858"), "vh_paving": PAVERS, "vh_cobbles": COBBLES, "vh_hedge": HEDGE, "vh_gravel": CHIPS, **MATS})  # noqa: F405
    CRE, GRN, FRA = "#ddd8c6", "#1f3a30", "#c9cbc8"
    EDGE = dict(under="#6b5a50", edge="#7a5040", board=.12)
    main = Roof([(-4.24, -.06), (4.22, -.06), (4.22, 16.9), (-4.24, 16.9)], [eave((-4.24, 0), (1, 0), 2.43, .92), eave((4.22, 0), (-1, 0), 2.88, 1.0)], **EDGE)  # noqa: F405
    cross = along_u(-4.1, .4, 9.2, 14.4, 3.7, .92, over=.12, verge=.14, **EDGE)  # noqa: F405
    body = [(-4.08, 0), (4.08, 0), (4.08, 16.79), (-3.95, 16.85)]
    FR = dict(frame=FRA, reveal=.14)
    kept, side = [], []
    ops = [at_with(kept, (-.55, 0), 3.15, .72, 1.08, **FR), at_with(kept, (1.05, 0), 3.15, .72, 1.08, **FR), at_with(kept, (.32, 0), 1.2, .76, .95, **FR), at_with(side, (-4.05, 4.8), .95, .85, 1.2, cols=2, **FR), at_with(side, (-4.03, 7.4), .95, .85, 1.2, cols=2, **FR), at_with(side, (-3.99, 12.6), .95, .85, 1.2, cols=2, **FR), at((-4.07, 2.2), .05, .95, 2.05, kind="door", panels="glass", door=GRN, sill=False),  # noqa: F405
           at_with(side, (-3.99, 11.8), 3.3, .8, 1.05, **FR), at((4.08, 4), 1.0, 1.0, 1.1, cols=2, **FR), at((4.08, 9), 1.0, 1.2, 1.1, cols=2, **FR), at((4.08, 13.5), .05, 1.0, 2.05, kind="door", panels="glass", door=GRN, sill=False), at((-1.6, 16.8), .05, 2.2, 2.1, cols=2, sill=False, **FR), at((1.0, 16.8), 3.2, 1.0, 1.1, cols=2, **FR)]  # noqa: F405
    walls = shell(h, [main, cross], [], ops, [(.3, "vh_brick", "#7d4b3c")], ring=body)  # noqa: F405
    draw_roofs(h, [main, cross])  # noqa: F405
    f, l = Face(h, body, walls, (0, 0)), Face(h, body, walls, (-4.05, 5))  # noqa: F405
    for (p, o), w in zip(kept, (.27, .27, .4)):
        board_shutters(h, f.w, o, w, CRE, edge=GRN)
    for p, o in side:
        board_shutters(h, l.w, o, .38, CRE, edge=GRN)
    f.headers("#8b5140", (-.55, .72, 4.23), (1.05, .72, 4.23), (.32, .76, 2.15))
    for u, w, y in ((-.55, .72, 3.05), (1.05, .72, 3.05), (.32, .76, 1.1)):
        f.box("vh_stone", u - w / 2 - .06, u + w / 2 + .06, y, y + .1, -.06, 0, "#77736c")
    f.box("vh_metal_small", 1.62, 1.8, 2.24, 2.44, -.02, 0, "#c9c9c4")
    lamp(h, *f.w, f.S(-3.0), 1.75)  # noqa: F405
    h.gutter((-4.24, 0, 2.3), (-4.24, 9.0, 2.3), (-1, 0, 0), "#6e5a4e", down=[(-4.12, .25, h.ground(-4.1, .2))])
    h.gutter((4.22, 0, 2.75), (4.22, 16.8, 2.75), (1, 0, 0), "#6e5a4e", down=[(4.13, .25, h.ground(4.1, .2))])
    skylight(h, main.planes[0], -2.0, 5.2, .8, .8)  # noqa: F405
    h.chimney(.4, 15.4, .7, .7, 6.0, 7.7, "vh_brick")
    bed, drive, front = [(-3.3, -2.0), (4.0, -2.0), (4.0, -.02), (-3.3, -.02)], [(-7.8, -3.4), (-4.2, -3.4), (-4.2, 15.0), (-7.8, 15.0)], [(-4.2, -3.4), (4.0, -3.4), (4.0, -2.3), (-4.2, -2.3)]
    h.pave(bed, mesh="vh_gravel")
    h.pave(drive)
    h.pave(front, mesh="vh_cobbles")
    for pts in ([(-3.2, -2.1), (4.0, -2.1)], [(4.0, -2.1), (4.0, -.2)]):
        box_hedge(h, pts, .42, .42)  # noqa: F405
    for i, (u, r) in enumerate(((-2.5, .55), (-1.2, .68), (0, .52), (1.35, .66), (2.95, .62))):
        ball(h, u, -1.05 - .15 * (i % 2), r, i)  # noqa: F405
    h.export(gone(h, [(-7.9, -3.5), (4.2, -3.5), (4.2, 0), (-4.1, 0), (-4.1, 15), (-7.9, 15)]))


# ======================================================================================================================
# 153. x 1352, z 213: a new pair of taupe brick under one hipped roof of dark tiles: each half with a window round its outer
# corner, a slit of glass over both storeys and a dark door beside a pane. The right half was still to be built in the
# picture; here it mirrors the left.
def corner_pane():
    h = Snapped("vh_corner_pane", [1353.66, 207.16], ([1347.64, 206.03], [1361.4, 208.59]), 0, {  # noqa: F405
        "vh_brick": brick("#b5a593"), "vh_roof": tiles("#55575b", .9), "vh_paving": SLABS, "vh_hedge": HEDGE, "vh_grass_small": {"tint": "#a8915f"}, **MATS})  # noqa: F405
    also_replaces(h, [1347.64, 206.03])  # noqa: F405
    ES, BLK, M, ZINC_ = 6.3, "#26282b", .87, "#a9adb0"
    main = hipped(-7.05, 8.8, 0, 12.25, ES - .2, .62, over=.3, kh=.72, under="#d9d7d1", edge="#8c9092", board=.16)  # noqa: F405
    ring = [(-7.0, 0), (7.0, 0), (7.0, 1.02), (8.8, 1.02), (8.77, 12.27), (.87, 12.26), (-7.1, 12.19)]
    FR = dict(frame=BLK, reveal=.13)
    ops = [at((-6.15, 0), 4.28, 1.6, 1.3, **FR), at((-7.0, .85), 4.28, 1.55, 1.3, **FR), at((-2.62, 0), .16, .66, 5.4, transom=.5, sill=False, **FR), at((-.65, 0), 4.6, 1.9, .95, cols=2, **FR), at((-1.18, 0), 1.55, .92, .87, **FR), at((-.17, 0), .1, 1.05, 2.32, kind="hole", reveal=.15, sill=False),  # noqa: F405
           at((6.2, 0), 4.28, 1.5, 1.3, **FR), at((4.15, 0), .16, .66, 5.4, transom=.5, sill=False, **FR), at((2.4, 0), 4.6, 1.9, .95, cols=2, **FR), at((2.93, 0), 1.55, .92, .87, **FR), at((1.91, 0), .1, 1.05, 2.32, kind="hole", reveal=.15, sill=False),  # noqa: F405
           at((-7.05, 5), .9, 1.0, 1.2, **FR), at((-7.05, 8.5), 4.0, 1.2, 1.2, **FR), at((8.8, 4), 4.0, 1.2, 1.2, **FR), at((8.8, 8.5), .9, 1.0, 1.2, **FR), *[at((u, 12.2), y, w, q, cols=c, sill=y > 1, **FR) for u in (-3.6, 5.0) for y, w, q, c in ((.05, 4.0, 2.2, 3), (4.0, 1.8, 1.2, 2))]]  # noqa: F405
    walls = shell(h, [main], [], ops, [(.12, "vh_stone", "#6c6e70")], ring=ring)  # noqa: F405
    draw_roofs(h, [main])  # noqa: F405
    f = Face(h, ring, walls, (0, 0))  # noqa: F405
    for u, p in ((-.17, -.55), (1.91, 2.29)):
        leaf(h, *f.w, *f.span(u - .525, u + .525), .1, 2.42, "#303236", .15)  # noqa: F405
        f.box("vh_metal_small", p, p + .04, .7, 1.8, .04, .09, "#b9bcbd")
        f.box("vh_stone", u - .75, u + .75, h.foot, .1, -.8, 0, "#8d9093")
    for a, b in ((-1.64, -.7), (2.44, 3.39)):  # the dark panel under the pane beside the door
        f.box("vh_trim", a, b, .12, 1.5, -.012, 0, "#303236")
        f.box("vh_frames_small", a, b, 1.49, 1.56, -.03, 0, BLK)
    h.gutter((-7.3, -.3, ES - .36), (9.05, -.3, ES - .36), (0, -1, 0), ZINC_, down=[(M, -.06, h.ground(M, 0))])
    for u in (-.3, 2.1):
        h.box("vh_metal_small", u - .2, u + .2, 4.6, 4.9, ES + 3.3, ES + 3.62, "#3a3c40", bottom=True)
    P = [[(-1.1, -5.4), (.45, -5.4), (.45, -.02), (-1.1, -.02)], [(1.3, -5.4), (2.85, -5.4), (2.85, -.02), (1.3, -.02)], [(-6.8, -5.4), (-3.6, -5.4), (-3.6, -.02), (-6.8, -.02)], [(5.2, -5.4), (8.4, -5.4), (8.4, -.02), (5.2, -.02)]]
    for q in P:
        h.pave(q)
    box_hedge(h, [(M, -5.2), (M, -.5)], .4, .7)  # noqa: F405
    for a, b in ((-3.3, -1.4), (3.1, 4.9)):
        box_hedge(h, [(a, -5.2), (b, -5.2)], .45, .75)  # noqa: F405
    grasses(h, [(-3.1, -.6), (4.9, -.6)], .8, 2)  # noqa: F405
    h.export(gone(h, [(-7.3, -5.5), (9.0, -5.5), (9.0, 0), (-7.3, 0)]))


# ======================================================================================================================
# 154. x 1357, z 175: a whitewashed barn front with two tall arched doors of black boards under a half-hipped roof of mottled
# tiles; behind it the brick house stands across, dark windows and an oak door in a stone frame; cobbles, a paling fence.
def two_arches():
    h = Snapped("vh_two_arches", [1354.84, 165.93], ([1349.28, 181.51], [1356.36, 184.04]), 0, {  # noqa: F405
        "vh_brick": brick("#a8634b"), "vh_plaster": render("#dfddd6"), "vh_roof": tiles("#77695f", .9), "vh_clad": {**RIBS, "tint": "#1e1f20"}, "vh_paving": COBBLES, "vh_slabs": PAVERS, "vh_hedge": HEDGE, "vh_grass_small": {"tint": "#7d8f4a"}, **MATS})  # noqa: F405
    BLK, STO, ES, K = "#232425", "#6d7377", 3.25, 1.05
    barn = Roof([(-4.0, -.1), (4.0, -.1), (4.0, 12.2), (-4.0, 12.2)], [eave((-4.0, 0), (1, 0), ES - .24 * K, K), eave((4.0, 0), (-1, 0), ES - .24 * K, K), eave((0, -.1), (0, 1), 6.2, 1.0)], under="#d9d6cd", edge="#7d5a4a", board=.12)  # noqa: F405
    house = along_u(-3.77, 8.68, 7.93, 16.55, 6.2, .8, over=.16, verge=.06, under="#5b5049", edge="#4d4845", board=.13)  # noqa: F405
    front = [(-3.76, 0), (3.76, 0), (3.82, 7.93), (-3.76, 7.93)]
    FR = dict(frame=BLK, reveal=.14)
    ops = [at((-1.67, 0), .04, 2.5, 3.4, kind="hole", arch=True, reveal=.22, sill=False), at((1.5, 0), .04, 2.5, 3.4, kind="hole", arch=True, reveal=.22, sill=False), at((-.08, 0), 3.88, 1.08, 1.35, cols=2, transom=.62, **FR), at((3.78, 2.5), 1.38, .42, .8, **FR), at((3.8, 3.4), 1.38, .42, .8, **FR), at((-3.76, 4), 1.2, 1.2, 1.0, cols=2, **FR)]  # noqa: F405
    fw = shell(h, [barn], [], ops, [(.12, "vh_stone", "#8b8a86")], mesh="vh_plaster", ring=front, skip=[(0, 7.93)])  # noqa: F405
    body = [(-3.77, 7.93), (8.68, 7.95), (8.66, 16.56), (-3.77, 16.54)]
    ops = [at((5.0, 7.95), 4.0, 1.12, 1.28, cols=2, **FR), at((6.8, 7.95), 4.0, 1.12, 1.28, cols=2, **FR), at((6.85, 7.95), .87, 1.15, 1.6, cols=2, **FR), at((5.0, 7.95), .05, 1.15, 2.4, kind="hole", reveal=.2, sill=False),  # noqa: F405
           at((8.67, 11.4), 7.15, .7, 1.05, **FR), at((8.67, 13.1), 7.15, .7, 1.05, **FR), at((8.67, 10.2), .9, .8, 1.2, **FR), at((-3.77, 10.4), 4.0, .9, 1.2, **FR), at((-3.77, 12.2), 7.15, .8, 1.05, **FR), at((0, 16.55), .05, 3.2, 2.3, cols=3, sill=False, **FR), at((5.8, 16.55), .05, 3.2, 2.3, cols=3, sill=False, **FR), at((0, 16.55), 4.0, 1.2, 1.3, cols=2, **FR), at((5.8, 16.55), 4.0, 1.2, 1.3, cols=2, **FR)]  # noqa: F405
    walls = shell(h, [house], [], ops, [], ring=body)  # noqa: F405
    draw_roofs(h, [barn, house])  # noqa: F405
    f, b, s = Face(h, front, fw, (0, 0)), Face(h, body, walls, (5, 7.95)), Face(h, front, fw, (3.78, 3))  # noqa: F405
    for u in (-1.67, 1.5):
        f.box("vh_clad", u - 1.26, u + 1.26, .04, 3.45, .2, .22)
        f.box("vh_frames_small", u - .012, u + .012, .04, 3.44, .185, .2, "#0f1011")
    f.box("vh_stone", -.75, .6, 3.78, 3.88, -.06, 0, "#5d6266")
    b.box("vh_stone", 4.22, 4.425, 0, 2.66, -.05, 0, STO)
    b.box("vh_stone", 5.575, 5.78, 0, 2.66, -.05, 0, STO)
    b.box("vh_stone", 4.22, 5.78, 2.45, 2.7, -.05, 0, STO)
    planks(h, *b.w, *b.span(4.425, 5.575), .05, 2.45, "#6e5640", "#4c3a28", .2, step=.19, leaves=1)  # noqa: F405
    b.headers("#8f5140", (5.0, 1.12, 5.28), (6.8, 1.12, 5.28), (6.85, 1.15, 2.47))
    for u in (5.0, 6.8):
        b.box("vh_stone", u - .62, u + .62, 3.9, 4.0, -.05, 0, STO)
    for u in (4.05, 5.95):
        lamp(h, *b.w, b.S(u), 1.75)  # noqa: F405
    h.gutter((4.0, .05, ES - .4), (4.0, 7.7, ES - .4), (1, 0, 0), "#85888a", down=[(3.84, .4, h.ground(3.9, .4))])
    h.gutter((-4.0, .05, ES - .4), (-4.0, 7.7, ES - .4), (-1, 0, 0), "#85888a", down=[(-3.82, .4, h.ground(-3.9, .4))])
    h.gutter((4.1, 7.77, 5.95), (8.7, 7.77, 5.95), (0, -1, 0), "#6e7276", down=[(8.45, 7.87, h.ground(8.5, 7.9))])
    for d, u in ((4.4, 1.7), (5.8, 2.8)):
        y = barn.height(u, d)
        h.rod("vh_metal_small", (u, d, y - .1), (u, d, y + .4), .07, 8, "#3d3633")
        h.rod("vh_metal_small", (u, d, y + .4), (u, d, y + .5), .12, 8, "#3d3633")
    h.chimney(8.25, 12.24, .65, 1.0, 9.0, 10.7, "vh_brick", cap="#5b5049")
    court, path = [(-4.6, -5.4), (3.9, -5.4), (3.9, -.02), (-4.6, -.02)], [(3.92, -5.2), (5.4, -5.2), (5.4, 7.9), (3.92, 7.9)]
    h.pave(court)
    h.pave(path, mesh="vh_slabs")
    pickets(h, (5.5, -5.1), (9.0, -4.7), .85, "#8d7355", step=.13, width=.05)
    box_hedge(h, [(9.35, -4.5), (9.35, 7.0)], .8, 1.6)  # noqa: F405
    grasses(h, [(5.55, -3.6), (5.6, -1.6), (5.55, .6), (5.6, 2.8), (5.55, 5.0)], .5, 1)  # noqa: F405
    ball(h, 3.35, -.45, .3, 3)  # noqa: F405
    h.export(gone(h, [(-4.8, -5.5), (9.8, -5.5), (9.8, 7.9), (3.8, 7.9), (3.8, 0), (-4.8, 0)]))


# ======================================================================================================================
# 155. x 1375, z 181: a narrow tall house of dark red brick, orange-brown tiles between two chimneys over a pale eaves box;
# white windows, red geraniums on the sill, a step of bluestone and old cobbles before it.
def flower_sill():
    h = Snapped("vh_flower_sill", [1380.24, 174.82], ([1368.07, 187.76], [1373.75, 189.68]), 0, {  # noqa: F405
        "vh_brick": brick("#95493a"), "vh_brick2": brick("#a4735c"), "vh_roof": tiles("#c07c5a"), "vh_paving": COBBLES, "vh_hedge": HEDGE, "vh_shrub_small": {"texture": "hedge", "tint": "#5f7a3f"}, "vh_bloom_small": {"tint": "#b3262b"}, **MATS})  # noqa: F405
    U, DB, ES, K, W_ = 3.0, 9.5, 6.15, .85, "#dcdad2"
    main = along_u(-U, U, 0, DB, ES, K, over=.28, verge=.04, under=W_, edge=W_, board=.22)  # noqa: F405
    body = [(-U, 0), (U, 0), (2.99, DB), (-3.03, DB)]
    WF = dict(frame="#e3e1da", reveal=.13)
    kept = []
    front = shell(h, [main], [], [at_with(kept, (-.87, 0), 3.93, 1.9, 1.26, cols=3, **WF), at_with(kept, (1.6, 0), 3.93, .92, 1.26, cols=2, **WF), at_with(kept, (-.86, 0), .98, 1.9, 1.5, cols=3, **WF), at((1.62, 0), .13, .85, 2.35, kind="hole", reveal=.16, sill=False)], [], ring=body, skip=[(U, 4), (-U, 4), (0, DB)])  # noqa: F405
    sides = shell(h, [main], [], [at((-U, 3.2), 6.6, .4, .8, **WF), at((-U, 5.6), 4.6, .4, .8, **WF), at((-U, 7.6), .9, 1.1, 1.3, cols=2, **WF), at((-U, 4.2), .9, .6, 1.2, **WF), at((U, 3.4), 6.6, .4, .8, **WF), at((U, 6.2), 3.9, .8, 1.1, **WF), at((-1.2, DB), 3.9, 1.1, 1.2, cols=2, **WF), at((1.4, DB), 3.9, 1.1, 1.2, cols=2, **WF)],  # noqa: F405
                  [(.35, "vh_stone", "#77736d")], mesh="vh_brick2", ring=body, skip=[(0, 0)])
    draw_roofs(h, [main])  # noqa: F405
    low = [(-3.03, DB), (4.49, DB), (4.39, 16.16), (-3.06, 16.11)]
    annex(h, low, 3.4, mesh="vh_brick2", ops=[at((4.45, 12), .9, 1.4, 1.2, cols=2, **WF), at((-.5, 16.1), .05, 2.8, 2.2, cols=3, sill=False, **WF), at((-3.04, 13), .9, 1.4, 1.1, cols=2, **WF)])  # noqa: F405
    f = Face(h, body, front, (0, 0))  # noqa: F405
    assert sides
    for _, o in kept:
        curtain(h, f.w[0], f.w[1], o, .55, "#b9b7b0")  # noqa: F405
    # The door: glass behind white iron bars.
    f.box("vh_glass", 1.27, 1.97, .35, 2.2, .12, .15)
    f.box("vh_trim", 1.195, 2.045, .13, .5, .1, .16, "#dcdad2")
    for a, b in ((1.195, 1.27), (1.97, 2.045)):
        f.box("vh_frames_small", a, b, .13, 2.48, .08, .16, "#dcdad2")
    f.box("vh_frames_small", 1.195, 2.045, 2.2, 2.28, .08, .16, "#dcdad2")
    f.box("vh_glass", 1.27, 1.97, 2.28, 2.46, .12, .15)
    for i in range(1, 5):
        f.box("vh_metal_small", 1.27 + .14 * i - .008, 1.27 + .14 * i + .008, .5, 2.2, .08, .1, "#e9e8e4")
    f.headers("#7d3c30", (-.87, 1.9, 5.19), (1.6, .92, 5.19), (-.86, 1.9, 2.48), (1.62, .85, 2.48))
    for u, w, y in ((-.87, 1.9, 3.83), (1.6, .92, 3.83), (-.86, 1.9, .86)):
        f.box("vh_stone", u - w / 2 - .06, u + w / 2 + .06, y, y + .1, -.09, 0, "#5f6468")
    f.box("vh_trim", -U - .06, U + .06, ES - .34, ES - .16, -.3, 0, W_)
    for i, u in enumerate((-1.5, -.87, -.24)):  # the geraniums
        f.box("vh_stone", u - .28, u + .28, .96, 1.1, -.2, -.02, "#4d4f52")
        lumpy(h, "vh_shrub_small", u, -.12, 1.17, (.27, .12, .1), i)  # noqa: F405
        for k in range(9):
            clipped(h, "vh_bloom_small", u - .24 + .06 * k, -.12 - .07 * (k % 2), 1.24 + .05 * ((k * 5) % 3), (.05, .05, .045), k, rings=3, steps=5)  # noqa: F405
    for u in (-2.68, 2.68):
        h.chimney(u, DB / 2, .55, .8, 9.3, 11.1, "vh_brick2", cap="#6d665c")
    h.box("vh_metal_small", -U + .03, -U + .12, -.1, -.01, h.ground(-U, 0), ES - .3, "#a9adb0")
    g0 = min(h.ground(-U, -.8), h.ground(U, -.8))
    h.box("vh_stone", -1.6, 3.15, -.85, 0, g0 - .3, .1, "#767c80")
    yard = [(-3.6, -3.0), (3.8, -3.0), (3.8, -.02), (-3.6, -.02)]
    h.pave(yard)
    h.export(gone(h, [(-3.9, -3.1), (4.2, -3.1), (4.2, 0), (-3.9, 0)]))


# ======================================================================================================================
# 156. x 1373, z 220: a house of pale pink-beige brick under brown-red tiles, a tall chimney through the front slope beside a
# brick dormer with a pointed gable; under it the arched door in a shallow recess; white blinds, a clipped hedge in front.
def chimney_dormer():
    h = Snapped("vh_chimney_dormer", [1372.55, 223.3], ([1367.93, 212.15], [1380.16, 213.78]), 0, {  # noqa: F405
        "vh_brick": brick("#bda093"), "vh_roof": tiles("#a86a53"), "vh_paving": PAVERS, "vh_hedge": HEDGE, **MATS})  # noqa: F405
    U, DB, ES, K, DARK, RED = 6.17, 10.59, 3.3, .88, "#4a2f27", "#7d3b28"
    EDGE = dict(under="#4a3a33", edge="#3a2c27", board=.2)
    main = along_u(-U, U, 0, DB, ES, K, over=.32, verge=.12, **EDGE)  # noqa: F405
    wing = along_d(.1, 6.18, 9.0, 18.05, 3.0, .8, over=.2, verge=.1, **EDGE)  # noqa: F405
    A0, A1, DD = -.05, 1.95, 1.2
    dorm = along_d(A0, A1, DD, 6.0, 5.4, 1.5, over=.16, verge=.1, under=DARK, edge="#8a5646", board=.12)  # noqa: F405
    ring = [(-U, 0), (-.45, 0), (-.45, .45), (1.95, .45), (1.95, 0), (U, 0), (6.17, DB), (.12, DB), (-6.16, 10.5)]
    FR = dict(frame=DARK, reveal=.13)
    kept = []
    ops = [at_with(kept, (-4.62, 0), .62, 1.45, 1.6, **FR), at_with(kept, (-2.4, 0), .62, 1.42, 1.6, **FR), at_with(kept, (4.0, 0), .7, 1.35, 1.58, **FR), at((.75, .45), .06, .95, 2.5, kind="hole", arch=True, reveal=.2, sill=False), at((-.12, .45), 1.45, .26, .75, **FR), at((1.62, .45), 1.45, .26, .75, **FR),  # noqa: F405
           at_with(kept, (U, 3.4), 3.6, .8, 1.15, **FR), at_with(kept, (U, 5.6), 3.6, .8, 1.15, **FR), at_with(kept, (U, 4.4), .7, 1.4, 1.5, **FR), at_with(kept, (-U, 3.4), 3.6, .8, 1.15, **FR), at_with(kept, (-U, 5.4), 3.6, .8, 1.15, **FR), at_with(kept, (-U, 4.4), .7, 1.4, 1.5, **FR), at((-U, 8.4), .05, .95, 2.1, kind="door", door="#5e6d62", sill=False), at((-3.0, 10.55), .05, 3.4, 2.2, cols=3, sill=False, **FR)]  # noqa: F405
    walls = shell(h, [main], [], ops, [], ring=ring, skip=[(3, DB)])  # noqa: F405
    rear = [(.12, DB), (6.17, DB), (6.18, 18.1), (.08, 17.98)]
    shell(h, [wing, main], [], [at((6.18, 14.5), .05, 2.5, 2.15, kind="garage", door="#e9e8e4", sill=False), at((.1, 14), .9, 1.6, 1.2, cols=2, **FR), at((3.2, 18), .9, 1.6, 1.2, cols=2, **FR)], [], ring=rear, skip=[(3, DB)])  # noqa: F405
    face = [(A0, DD), (A1, DD), (A1, 5.5), (A0, 5.5)]
    dw = []
    fw = shell(h, [dorm], [], [at_with(dw, (.95, DD), 4.55, .85, 1.0, cols=2, transom=.5, **FR)], [], ring=face, skip=[(1, 5.5)], bottoms=[(p, 4.1) for p in ((1, DD), (A1, 3), (A0, 3))])  # noqa: F405
    draw_roofs(h, [main, wing, dorm])  # noqa: F405
    f, r, l, p, q = (Face(h, ring, walls, s) for s in ((-3, 0), (4, 0), (-U, 4), (.75, .45), (U, 4)))  # noqa: F405
    for (c, o), g in zip(kept, (f, f, r, q, q, q, l, l, l)):
        rolled(h, g.w, o, .94, color="#eeeeea", lines="#cfcfca")  # noqa: F405
    for u, w, y in ((-4.62, 1.45, 2.22), (-2.4, 1.42, 2.22)):
        f.headers("#c9b19c", (u, w, y))
        f.box("vh_stone", u - w / 2 - .06, u + w / 2 + .06, .5, .61, -.07, 0, "#6d625b")
    r.headers("#c9b19c", (4.0, 1.35, 2.28))
    r.box("vh_stone", 3.26, 4.74, .58, .69, -.07, 0, "#6d625b")
    f.box("vh_brick", -U, -.45, ES - .5, ES - .36, -.03, 0, "#a98d80")
    r.box("vh_brick", 1.95, U, ES - .5, ES - .36, -.03, 0, "#a98d80")
    p.box("vh_brick", -.45, 1.95, 2.86, ES - .02, -.44, -.3)
    planks(h, *p.w, *p.span(.275, 1.225), .06, 2.08, RED, "#55271a", .2, step=.16, leaves=1)  # noqa: F405
    p.box("vh_glass", .275, 1.225, 2.12, 2.6, .17, .19)
    for u in (.55, .75, .95):
        p.box("vh_frames_small", u - .015, u + .015, 2.1, 2.58, .14, .17, RED)
    p.box("vh_frames_small", .275, 1.225, 2.06, 2.13, .12, .2, RED)
    seg_arch(h, *p.w, *p.span(.275, 1.225), 2.085, .474, .2, "vh_brick", "#c9b19c", steps=12)  # noqa: F405
    p.box("vh_stone", .1, 1.4, h.foot, .06, -.7, 0, "#8d857c")
    t = Face(h, face, fw, (.95, DD))  # noqa: F405
    t.box("vh_trim", .48, 1.42, 4.44, 4.55, -.06, 0, DARK)
    h.gutter((-U - .1, -.32, ES - .5), (U + .1, -.32, ES - .5), (0, -1, 0), "#3a2c27", down=[(-6.0, -.06, h.ground(-6, 0)), (6.0, -.06, h.ground(6, 0))])
    h.chimney(-.85, 2.7, .82, .7, 5.0, 8.75, "vh_brick", cap="#a98d80")
    h.box("vh_brick", -1.31, -.39, 2.3, 3.1, 8.5, 8.75)
    h.box("vh_metal_small", -1.33, -.37, 2.25, 2.33, 4.75, 5.45, "#c9ccce")
    for u, s in ((3.05, 1), (5.4, 2)):
        ball(h, u, -.7, .48, s)  # noqa: F405
    path, drive, court = [(.2, -5.4), (1.3, -5.4), (1.3, -3.0), (.2, -3.0)], [(-8.9, -6.0), (-6.5, -6.0), (-6.5, 9.5), (-8.9, 9.5)], [(-6.5, -3.0), (2.9, -3.0), (2.9, -.02), (-6.5, -.02)]
    for q in (path, drive, court, [(-.44, -.02), (1.94, -.02), (1.94, .43), (-.44, .43)]):
        h.pave(q)
    for a, b in ((-6.2, -.15), (1.65, 6.6)):
        box_hedge(h, [(a, -5.4), (b, -5.4)], .8, .95)  # noqa: F405
    h.export(gone(h, [(-9.0, -6.1), (7.0, -6.1), (7.0, 0), (-6.2, 0), (-6.2, 9.5), (-9.0, 9.5)]))


# ======================================================================================================================
# 157. x 1338, z 168: a long low house of dark brown brick with its gable to the road, dark brown shutters closed over its
# front windows, a side part with its own roof; before it a high hedge of purple beech.
def brown_long():
    h = Snapped("vh_brown_long", [1339.54, 156.77], ([1330.55, 174.76], [1341.75, 178.78]), 0, {  # noqa: F405
        "vh_brick": brick("#85695b"), "vh_roof": tiles("#62564f", .9), "vh_beech": {"texture": "hedge", "tint": "#5c4540"}, "vh_gravel": {"texture": "gravel", "tint": "#c9beac"}, "vh_shrub_small": {"texture": "hedge", "tint": "#6d8444"}, **MATS})  # noqa: F405
    also_replaces(h, [1332.49, 175.45])  # noqa: F405
    ES, K, DARK = 3.55, .72, "#33261f"
    EDGE = dict(under="#43362f", edge="#33261f", board=.14)
    main = along_d(-3.89, 5.95, 0, 17.6, ES, K, over=.16, verge=.1, **EDGE)  # noqa: F405
    side = along_u(-5.95, 1.0, 0.02, 12.8, 2.55, .6, over=.08, verge=.1, **EDGE)  # noqa: F405
    FR = dict(frame=DARK, reveal=.14)
    front = [(-3.89, 0), (5.95, 0), (5.94, 17.6), (-3.9, 17.6)]
    kept = []
    ops = [at((.88, 0), 4.35, 1.3, 1.28, cols=2, **FR), at((-1.65, 0), 1.35, 1.25, 1.35, kind="hole", reveal=.1), at((2.95, 0), 1.35, 1.25, 1.35, kind="hole", reveal=.1), *[at_with(kept, (5.95, d), 1.35, 1.05, 1.15, cols=2, **FR) for d in (2.2, 5.6, 8.6, 11.5, 14.6)], at((-3.9, 15), .9, 1.6, 1.2, cols=2, **FR)]  # noqa: F405
    walls = shell(h, [main], [], ops, [(.25, "vh_brick", "#675146")], ring=front, skip=[(0, 17.6)])  # noqa: F405
    left = [(-5.95, 0), (-3.89, 0), (-3.89, 12.8), (-4.66, 12.8), (-4.71, 6.4), (-5.95, 6.41)]
    shell(h, [side], [], [at((-5.95, 3.2), 1.0, 1.4, 1.1, cols=2, **FR), at((-4.7, 9.5), .05, .95, 2.05, kind="door", door=DARK, sill=False)], [(.25, "vh_brick", "#675146")], ring=left, skip=[(-3.89, 6)])  # noqa: F405
    draw_roofs(h, [main, side])  # noqa: F405
    f, r = Face(h, front, walls, (0, 0)), Face(h, front, walls, (5.95, 5))  # noqa: F405
    for u in (-1.65, 2.95):
        for a, b in ((u - .625, u - .01), (u + .01, u + .625)):
            f.box("vh_frames_small", a, b, 1.35, 2.7, .03, .08, "#3b2a24")
            for y in (1.55, 2.45):
                f.box("vh_frames_small", a + .03, b - .03, y, y + .08, .015, .03, "#2a1d19")
        f.box("vh_stone", u - .7, u + .7, 1.24, 1.35, -.05, 0, "#5d534b")
    f.headers("#6f574b", (-1.65, 1.25, 2.7), (2.95, 1.25, 2.7), (.88, 1.3, 5.63))
    for p, o in kept:
        board_shutters(h, r.w, o, .5, "#3b2a24")
        r.headers("#6f574b", (p[1], o.w, 2.52))
    h.gutter((6.11, .1, ES - .27), (6.11, 17.4, ES - .27), (1, 0, 0), "#6e6a66", down=[(6.02, .3, h.ground(6, .3)), (6.02, 17.2, h.ground(6, 17))])
    h.chimney(2.4, 13.6, .7, .7, 5.6, 7.7, "vh_brick", cap="#4b423c")
    annex(h, [(-3.89, 17.6), (5.94, 17.6), (5.94, 19.94), (-3.57, 19.97)], 2.75, skip=[(0, 17.6)], ops=[at((1.5, 19.95), .05, 3.2, 2.2, cols=3, sill=False, **FR), at((-2, 19.96), .9, 1.2, 1.1, cols=2, **FR)])  # noqa: F405
    annex(h, [(-4.66, 12.8), (-3.89, 12.8), (-3.89, 17.95), (-4.6, 17.87)], 2.5, skip=[(-3.89, 15)])  # noqa: F405
    box_hedge(h, [(-6.0, -3.9), (6.4, -3.9)], .9, 1.4, mesh="vh_beech")  # noqa: F405
    pier(h, 7.05, -3.9, .5, 1.5, foot=.1, stone="#6d5c52")
    walk = [(6.2, -1.4), (7.6, -1.4), (7.6, 12), (6.2, 12)]
    h.pave(walk, mesh="vh_gravel")
    for i, (u, d, q, t) in enumerate(((-4.6, -1.6, 1.0, 1.3), (6.6, -2.8, .7, 1.0))):
        lumpy(h, "vh_shrub_small", u, d, h.ground(u, d) + t * .7, (q, q * .9, t), i)  # noqa: F405
    h.export(gone(h, [(-6.6, -4.5), (7.6, -4.5), (7.6, 12), (5.95, 12), (5.95, 0), (-6.6, 0)]))


HOUSES = {"vh_tile_villa": tile_villa, "vh_gable_drive": gable_drive, "vh_brick_manor": brick_manor, "vh_black_slot": black_slot, "vh_glazed_red": glazed_red, "vh_black_shutters": black_shutters, "vh_sandstone_bands": sandstone_bands,
          "vh_green_shutters": green_shutters, "vh_corner_pane": corner_pane, "vh_two_arches": two_arches, "vh_flower_sill": flower_sill, "vh_chimney_dormer": chimney_dormer, "vh_brown_long": brown_long}
if __name__ == "__main__":
    for _name, _build in HOUSES.items():
        if not ONLY or _name in ONLY:  # noqa: F405
            _build()
