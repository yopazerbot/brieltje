"""Hand-made houses among the generated ones, package B33: thirteen houses, two by the main street and eleven at the village's west side.

  blender -b -P tools/village_houses_b33.py -- web/public/models [vh_white_stack ...]

writes web/public/models/<name>.glb for each house, or for the ones named, with the toolkit (village_houses_kit.py) and
the helpers of village_houses_b28.py to _b32.py. A house is named by its spot in the model's metres, never by an address.

Each stands on its plan from the open data; its kind, colours and main openings were compared by eye with public street
pictures (from 2019 to 2026), in which none of them is blurred. Where the data is older than a house, the pictures win. The
sides and backs that no picture shows are ours: openings of their kind, not a portrait. Nothing personal is modelled (no
number, name, letterbox, charger, vehicle, plate or business sign).
"""
# ruff: noqa: F405
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from village_houses_b32 import *  # noqa: E402,F403  (the toolkit and the helpers; its own houses are not built)

RUBBLE = {"texture": "brick_grey", "stretch": (1.5, 2.1), "normalScale": 1.0}
GREY_CHIPS = {"texture": "gravel", "tint": "#a29d94"}


# ======================================================================================================================
# Helpers of this package.
def lattice(h, a, b, tall, color, cell=.3):
    """A free-standing screen of open garden blocks: a grid with a diamond in every cell."""
    L = math.dist(a, b)
    t = ((b[0] - a[0]) / L, (b[1] - a[1]) / L)
    n = (t[1], -t[0], 0)
    g = min(h.ground(*a), h.ground(*b))
    P = lambda s, y, e: (a[0] + t[0] * s + n[0] * e, a[1] + t[1] * s + n[1] * e, g + y)  # noqa: E731
    nx, ny = max(1, round(L / cell)), max(1, round(tall / cell))
    for i in range(nx + 1):
        s = L * i / nx
        h.seg("vh_trim", P(max(0, s - .02), 0, 0)[:2], P(min(L, s + .02), 0, 0)[:2], .12, g - .1, g + tall, color)
    for j in range(ny + 1):
        h.seg("vh_trim", a, b, .11, g + tall * j / ny - .02, g + tall * j / ny + .02, color, bottom=True)
    r, w = min(L / nx, tall / ny) / 2 - .02, .035
    for i in range(nx):
        for j in range(ny):
            cs, cy = L * (i + .5) / nx, tall * (j + .5) / ny
            q = [(cs + r, cy), (cs, cy + r), (cs - r, cy), (cs, cy - r)]
            p = [(cs + (r - w), cy), (cs, cy + (r - w)), (cs - (r - w), cy), (cs, cy - (r - w))]
            for k in range(4):
                m = (k + 1) % 4
                for e in (-1, 1):
                    h.poly("vh_trim", [P(*q[k], .05 * e), P(*q[m], .05 * e), P(*p[m], .05 * e), P(*p[k], .05 * e)], (n[0] * e, n[1] * e, 0), color)
    h.seg_block("nb_white", a, b, .14, g - .1, g + tall)


def rail_fence(h, a, b, tall=.6, color="#e9e8e4", step=1.8, rails=2):
    """A low fence of level boards between square posts."""
    L = math.dist(a, b)
    n = max(1, round(L / step))
    P = lambda i: (a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n)  # noqa: E731
    for i in range(n + 1):
        p = P(i)
        g = h.ground(*p)
        h.box("vh_trim", p[0] - .05, p[0] + .05, p[1] - .05, p[1] + .05, g - .1, g + tall + .06, color)
    for i in range(n):
        p, q = P(i), P(i + 1)
        g = (h.ground(*p) + h.ground(*q)) / 2
        for k in range(rails):
            y = g + tall * (k + 1) / rails - .14
            h.seg("vh_trim", p, q, .035, y, y + .12, color, bottom=True)
    g = [h.ground(*a), h.ground(*b)]
    h.seg_block("nb_white", a, b, .1, min(g), max(g) + tall)


def slab_roof(h, ring, y0, y1, color="#ecebe7", top="#4a4b4c"):
    """A flat roof that stands out over the walls: a thick pale edge, its underside and its dark top."""
    h.prism("vh_trim", ring, y0, y1, color, bottom=True)
    h.poly("vh_stone", [(u, d, y1 + .012) for u, d in beyond(ring, -.16)], (0, 0, 1), top)


def bow_balcony(h, u, w, y, deep, color="#25272a", slab="#b9b6ae", tall=.95):
    """A shallow curved slab before a French window and its iron rail, the bars bent out a little at the foot."""
    n = 9
    P = lambda i, k=1.0: (u - w / 2 + w * i / n, -.02 - deep * k * math.sin(math.pi * i / n) ** .7)  # noqa: E731
    h.prism("vh_stone", [P(i) for i in range(n + 1)], y - .12, y, slab, bottom=True)
    for i in range(n):
        for e in (.06, tall):
            h.seg("vh_metal_small", P(i, .93), P(i + 1, .93), .03, y + e, y + e + .035, color)
    for i in range(1, 2 * n):
        a, b = P(i / 2, .93), P(i / 2, 1.06)
        h.rod("vh_metal_small", (*a, y + .08), (*b, y + .34), .008, 4, color, caps=False)
        h.rod("vh_metal_small", (*b, y + .34), (*a, y + .68), .008, 4, color, caps=False)
        h.rod("vh_metal_small", (*a, y + .68), (*a, y + tall), .008, 4, color, caps=False)


def hip_dormer(h, u, w, d, y0, top, k, inv, face, frame, over=.2, cols=2):
    """A dormer under a small hipped roof on the front slope: its face at depth d, its walls from y0 to `top`; `inv(y)`:
    the depth at which the slope has the height y."""
    a, b, e = u - w / 2, u + w / 2, w / 2 + over
    ye, tip, d0 = top - .02, top - .02 + k * e, d - over
    h.poly("vh_trim", [(a, d, y0), (b, d, y0), (b, d, top), (a, d, top)], (0, -1, 0), face)
    h.poly("vh_glass", [(a + .16, d - .012, y0 + .22), (b - .16, d - .012, y0 + .22), (b - .16, d - .012, top - .14), (a + .16, d - .012, top - .14)], (0, -1, 0))
    for i in range(cols + 1):
        x = a + .13 + (w - .26) * i / cols
        h.box("vh_frames_small", x - .035, x + .035, d - .035, d, y0 + .16, top - .08, frame)
    for y in (y0 + .16, top - .15):
        h.box("vh_frames_small", a + .1, b - .1, d - .035, d, y, y + .07, frame)
    for uu, n in ((a, -1), (b, 1)):
        h.poly("vh_trim", [(uu, d, y0), (uu, d, top), (uu, inv(top), top), (uu, inv(y0), y0)], (n, 0, 0), face)
    L, R, T = (u - e, d0, ye), (u + e, d0, ye), (u, d0 + e, tip)
    h.poly("vh_roof", [L, R, T], (0, -k, 1))
    for c, n in ((L, -1), (R, 1)):
        h.poly("vh_roof", [c, T, (u, inv(tip) + .05, tip), (c[0], inv(ye) + .05, ye)], (n * k, 0, 1))
        h.poly("vh_trim", [c, (c[0], inv(ye), ye), (c[0], inv(ye), ye - .12), (c[0], d0, ye - .12)], (n, 0, 0), frame)
    h.poly("vh_trim", [L, R, (R[0], d0, ye - .12), (L[0], d0, ye - .12)], (0, -1, 0), frame)
    h.poly("vh_trim", [(u - e, d0, ye - .12), (u + e, d0, ye - .12), (u + e, inv(ye), ye - .12), (u - e, inv(ye), ye - .12)], (0, 0, -1), frame)
    for q in (L, R):
        h.rod("vh_roof", q, T, .06, 5)
    h.rod("vh_roof", T, (u, inv(tip), tip), .06, 5)


def louvres(h, w, o, wide, color, line):
    """Open shutters of broad louvres beside a window."""
    board_shutters(h, w, o, wide, color)
    for s in (o.s - o.w / 2 - .03 - wide / 2, o.s + o.w / 2 + .03 + wide / 2):
        n = round((o.h - .1) / .16)
        for i in range(n):
            y = o.y + .1 + (o.h - .2) * i / (n - 1)
            h.wbox(*w, "vh_frames_small", s - wide / 2 + .05, s + wide / 2 - .05, y - .022, y + .022, -.056, -.045, line)


def finial(h, u, d, y, tall=.55, color="#55585b"):
    """A small lead spike on a roof's end."""
    h.rod("vh_metal_small", (u, d, y - .05), (u, d, y + tall * .5), .055, 7, color)
    h.rod("vh_metal_small", (u, d, y + tall * .5), (u, d, y + tall), .018, 5, color)
    clipped(h, "vh_metal_small", u, d, y + tall * .52, (.1, .1, .1), 1, rings=4, steps=7, rough=0)


def slant_window(h, f, u, w, y0, low, high, up, frame, reveal=.14, mesh="vh_brick"):
    """Turns the square head of a window into a slope: `low` at its outer side, `high` at its inner side; `up`: 1 where it
    rises toward the plan's right."""
    a, b = u - w / 2, u + w / 2
    out, inn = (a, b) if up > 0 else (b, a)
    W, N, T = f.w
    S = f.S
    tri = [(S(out), low), (S(inn), high), (S(inn), high + .002), (S(out), high + .002)]
    h.poly(mesh, [W(s, y, 0) for s, y in tri], N)
    h.poly(mesh, [W(*tri[0], 0), W(*tri[1], 0), W(*tri[1], reveal - .005), W(*tri[0], reveal - .005)], (0, 0, -1))
    bar = [(S(out), low - .09), (S(inn), high - .09), (S(inn), high), (S(out), low)]
    h.poly("vh_frames_small", [W(s, y, reveal - .075) for s, y in bar], N, frame)


def stoop(h, u0, u1, deep, top, n, color="#8d9093"):
    """A few stone steps up to a door."""
    g = min(h.ground(u0, -deep), h.ground(u1, -deep))
    for i in range(n):
        h.box("vh_stone", u0, u1, -deep + deep * .55 * i / n, 0, g - .3, g + (top - g) * (i + 1) / n, color)


# ======================================================================================================================
# 158. x 633, z 42: a white rendered bungalow under a low roof of grey corrugated sheets; a brown brick chimney breast runs up
# its front to an iron ornament on the stack; a screen of white open blocks at its right.
def white_stack():
    h = Snapped("vh_white_stack", [639.95, 36.12], ([624.75, 39.24], [627.0, 48.12]), 0, {
        "vh_render": render("#e9e7e1"), "vh_brick": brick("#7b5c4b"), "vh_roof": {"texture": "cladding", "tint": "#96c4fd", "stretch": (1.4, 1), "normalScale": .9}, "vh_paving": COBBLES, "vh_hedge": HEDGE, "vh_gravel": CHIPS, **MATS})
    # The roof's tint takes the brown out of the slats' wood (as farm_buildings.py `toward`): grey sheets.
    U, DB, ES, K, W_, DARK = 4.585, 15.48, 2.8, .19, "#e9e8e4", "#2d2b2a"
    main = along_u(-U, U, 0, DB, ES, K, over=.35, verge=.16, under="#dedcd5", edge=DARK, board=.2, ridge_r=.07)
    body = [(-4.58, 0), (4.58, 0), (4.58, DB), (-3.87, 15.5), (-3.8, 7.29), (-4.59, 7.3)]
    WF, DF = dict(frame=W_, reveal=.13), dict(frame=DARK, reveal=.13)
    kept = []
    ops = [at((-3.1, 0), .95, 1.1, 1.12, cols=2, **DF), at_with(kept, (2.67, 0), .42, 2.3, 1.78, cols=2, **WF), at((-4.58, 2.2), .9, 1.2, 1.15, cols=2, **WF), at((-4.58, 5.4), .05, .95, 2.05, kind="door", panels="glass", door=W_, sill=False),
           at((-3.83, 10.5), .9, 1.6, 1.15, cols=2, **WF), at((U, 3.0), .05, 1.0, 2.05, kind="door", panels="glass", door=W_, sill=False), at((U, 9.5), .9, 1.6, 1.15, cols=2, **WF), at((-1.6, DB), .9, 1.6, 1.15, cols=2, **WF), at((1.9, DB), .05, 2.4, 2.1, cols=2, sill=False, **WF)]
    walls = shell(h, [main], [], ops, [(.34, "vh_brick", None)], mesh="vh_render", ring=body)
    draw_roofs(h, [main])
    f = Face(h, body, walls, (0, 0))
    o = kept[0][1]
    f.box("vh_trim", 1.46, 3.88, 2.2, 2.42, -.09, .05, W_)
    curtain(h, f.w[0], f.w[1], o, .97, "#c9c8c3")
    f.box("vh_stone", 1.44, 3.9, .34, .42, -.06, 0, "#77716a")
    # The chimney: brick from the ground through the eaves, a pale cap, a wrought scroll on its face.
    h.box("vh_brick", -1.6, -.6, -.42, .5, h.foot, 4.25)
    h.box("vh_stone", -1.68, -.52, -.5, .58, 4.25, 4.34, "#8f8b84", bottom=True)
    h.box("vh_stone", -1.42, -.78, -.24, .32, 4.34, 4.46, "#6d675f")
    for y, r in ((3.35, .2), (3.72, .13), (3.02, .13)):
        for i in range(10):
            p, q = (math.tau * i / 10, math.tau * (i + 1) / 10)
            h.rod("vh_metal_small", (-1.1 + r * math.cos(p), -.46, y + r * math.sin(p)), (-1.1 + r * math.cos(q), -.46, y + r * math.sin(q)), .014, 4, "#1f2022", caps=False)
    h.rod("vh_metal_small", (-1.1, -.46, 2.85), (-1.1, -.46, 3.95), .014, 4, "#1f2022")
    eaves_gutters(h, -U - .1, U + .1, 0, DB, ES, K, DARK, over=.35, down=(4.4,), back=((-3.6, h.ground(-3.6, DB)),))
    # The canopy at the right and its screen of white blocks.
    h.box("vh_trim", 4.62, 6.45, .3, 6.4, 2.15, 2.3, W_, bottom=True)
    h.poly("vh_stone", [(4.65, .35, 2.31), (6.4, .35, 2.31), (6.4, 6.35, 2.31), (4.65, 6.35, 2.31)], (0, 0, 1), "#55565a")
    for d in (.45, 6.2):
        h.box("vh_metal_small", 6.3, 6.38, d - .04, d + .04, h.ground(6.3, d) - .1, 2.15, "#c9cbcc")
    lattice(h, (4.7, .42), (6.28, .42), 1.95, W_)
    drive, walk = [(-9.3, -9.0), (-4.75, -9.0), (-4.75, 7.0), (-9.3, 7.0)], [(-4.74, -1.3), (6.4, -1.3), (6.4, -.44), (-4.74, -.44)]
    h.pave(drive)
    h.pave(walk)
    h.pave([(4.62, -.43), (6.4, -.43), (6.4, 6.4), (4.62, 6.4)])
    for i, (u, d, r) in enumerate(((-3.3, -1.95, .42), (.4, -2.0, .46), (1.6, -2.3, .55), (3.9, -2.0, .42), (5.4, -2.2, .5))):
        ball(h, u, d, r, i)
    h.export(gone(h, [(-9.4, -9.2), (6.6, -9.2), (6.6, 6.5), (4.6, 6.5), (4.6, 0), (-4.6, 0), (-4.6, 7.0), (-9.4, 7.0)]))


# ======================================================================================================================
# 159. x 629, z 26: its neighbour on the corner of the side street: white painted brick over a plinth of rubble stone, a broad
# white eaves board, a lower end with a dark coping toward the main road, a chimney with an iron ornament.
def lattice_wall():
    h = Snapped("vh_lattice_wall", [630.84, 29.49], ([635.11, 19.54], [620.67, 23.24]), 0, {
        "vh_brick": brick("#e4e2dc"), "vh_brick2": brick("#8a5a48"), "vh_stone_wall": {**RUBBLE, "tint": "#8f8b86"}, "vh_roof": tiles("#5a5552", .6), "vh_paving": SLABS, "vh_hedge": HEDGE, **MATS})
    W_, DARK, ES, K, X, DB = "#ecebe7", "#3a3532", 2.95, .24, 3.94, 10.07
    main = along_u(-7.45, X, 0, DB, ES, K, over=.35, verge=.12, under=W_, edge=W_, board=.36)
    low = Roof([(X, -.14), (7.36, -.14), (7.36, DB + .1), (X, DB + .1)], [eave((7.36, 0), (-1, 0), 2.38, .13)], under=W_, edge=DARK, board=.2)
    body = [(-7.45, 0), (7.45, 0), (7.44, DB), (-.82, DB), (-.85, 8.58), (-7.45, 8.59)]
    WF = dict(frame=W_, reveal=.13)
    kept, side = [], []
    ops = [at_with(kept, (-4.9, 0), .62, 2.6, 1.38, cols=2, **WF), at((-1.72, 0), .05, 1.4, 2.05, kind="hole", reveal=.16, sill=False), at_with(kept, (1.75, 0), .62, 3.2, 1.38, cols=2, **WF), at_with(kept, (5.65, 0), .62, 1.85, 1.4, cols=2, **WF),
           *[at_with(side, (7.45, d), 1.82, .8, .5, **WF) for d in (5.8, 6.85, 7.9)], at((-7.45, 2.8), .9, 1.5, 1.1, cols=2, **WF), at((-7.45, 6.2), .9, .8, 1.1, **WF), at((-5.4, 8.59), .9, 1.4, 1.1, cols=2, **WF), at((-2.6, 8.58), .05, 2.4, 2.1, cols=2, sill=False, **WF), at((2.0, DB), .05, 2.6, 2.1, cols=2, sill=False, **WF), at((5.6, DB), .05, .95, 2.05, kind="door", panels="glass", door=W_, sill=False)]
    walls = shell(h, [main, low], [([(7.24, -.1), (7.6, -.1), (7.6, DB + .1), (7.24, DB + .1)], 2.78)], ops, [(.42, "vh_stone_wall", None)], ring=body)
    draw_roofs(h, [main, low])
    f, r = Face(h, body, walls, (0, 0)), Face(h, body, walls, (7.45, 5))
    for _, o in kept:
        curtain(h, f.w[0], f.w[1], o, .5, "#cfcec9")
    for u, w in ((-4.9, 2.6), (1.75, 3.2), (5.65, 1.85)):
        f.box("vh_stone", u - w / 2 - .06, u + w / 2 + .06, .52, .62, -.07, 0, "#8d7c72")
    leaf(h, *f.w, *f.span(-2.4, -1.45), .05, 2.08, "#e6e5e0", .16)
    f.box("vh_glass", -2.2, -1.65, 1.15, 1.9, .1, .113)
    f.box("vh_trim", -1.44, -1.02, .05, 2.08, .1, .16, DARK)
    f.box("vh_metal_small", -1.58, -1.54, .95, 1.15, .06, .115, "#b9bcbd")
    f.box("vh_stone", -2.55, -.9, h.foot, .05, -.45, 0, "#7c7875")
    lamp(h, *f.w, f.S(-3.05), 1.5)
    # The wall toward the main road stands up past its roof, dark tiles along its top.
    h.box("vh_brick", 7.24, 7.43, .01, DB - .01, 2.1, 2.72)
    h.box("vh_trim", 7.18, 7.52, -.06, DB + .06, 2.72, 2.8, DARK, bottom=True)
    for i in range(34):
        d = .15 + .3 * i
        h.rod("vh_trim", (7.16, d, 2.81), (7.54, d, 2.81), .035, 5, "#2f2b29")
    e = ES - K * .35 - .3
    h.gutter((-7.5, -.35, e), (X, -.35, e), (0, -1, 0), W_, down=[(-7.3, -.06, h.ground(-7.3, 0))])
    h.wall((X, 0), (X, DB), [(0, ES - .05), (DB / 2, ES + K * DB / 2 - .06), (DB, ES - .05)], (), mesh="vh_brick", bottom=2.4, out=(1, 0))  # its white gable over the lower end
    h.chimney(3.1, 4.4, .75, .95, 3.4, 5.0, "vh_brick2", cap="#6d675f")
    for i in range(10):
        p, q = math.tau * i / 10, math.tau * (i + 1) / 10
        h.rod("vh_metal_small", (3.5, 4.4 + .22 * math.cos(p), 4.55 + .22 * math.sin(p)), (3.5, 4.4 + .22 * math.cos(q), 4.55 + .22 * math.sin(q)), .014, 4, "#1f2022", caps=False)
    # The canopy behind it and the screen of white blocks along the road.
    h.box("vh_trim", 3.75, 7.44, DB + .02, 11.55, 2.12, 2.26, W_, bottom=True)
    h.poly("vh_stone", [(3.8, DB + .1, 2.27), (7.4, DB + .1, 2.27), (7.4, 11.5, 2.27), (3.8, 11.5, 2.27)], (0, 0, 1), "#55565a")
    lattice(h, (7.38, DB + .1), (7.38, 12.6), 1.95, W_)
    h.box("vh_metal_small", 3.8, 3.88, 11.4, 11.48, h.ground(3.8, 11.4) - .1, 2.12, "#c9cbcc")
    h.pave([(-7.4, -2.4), (7.4, -2.6), (7.4, -.02), (-7.4, -.02)])
    for i, u in enumerate((-6.6, -3.2, 3.9, 6.9)):
        pot(h, u, -.5, .2, .4, "#77716a", .27, i)
    h.export(gone(h, [(-7.6, -2.5), (7.8, -2.7), (7.8, 0), (-7.6, 0)], [(3.7, DB), (7.6, DB), (7.6, 12.7), (3.7, 12.7)]))


# ======================================================================================================================
# 160. x -386, z -864: a long house of grey-beige brick under brown-red tiles: its left end comes forward under a flatter
# slope, over a wide dark garage door with a shallow arch; an arched plank door, a hedge between brick piers.
def garage_arch():
    h = Snapped("vh_garage_arch", [-388.18, -870.19], ([-388.94, -856.3], [-376.81, -860.93]), 0, {
        "vh_brick": brick("#b0a08d"), "vh_roof": tiles("#94604d"), "vh_paving": PAVERS, "vh_hedge": HEDGE, "vh_shrub_small": {"texture": "hedge", "tint": "#6d8444"}, **MATS})
    U, ES, K, DARK, ZN = 6.49, 2.95, .92, "#37271f", "#8d9194"
    EDGE = dict(under="#5a4a40", edge="#4a372d", board=.16)
    main = along_u(-U, U, 2.0, 10.78, ES, K, over=.35, verge=.12, **EDGE)
    F = .6
    y0 = ES - F * .35
    wing = Roof([(-U - .12, -.35), (-1.85, -.35), (-1.85, 5.75), (-U - .12, 5.75)], [eave((0, -.35), (0, 1), y0, F)], **EDGE)
    back = Roof([(-U - .12, 6.96), (-.7, 6.96), (-.7, 13.05), (-U - .12, 13.05)], [eave((0, 13.05), (0, -1), ES - .06 - F * .35, F)], **EDGE)
    ring = list(h.ring)
    FR = dict(frame=DARK, reveal=.15)
    kept = []
    ops = [at((-4.25, 0), .04, 2.98, 2.3, kind="hole", reveal=.22, sill=False), at((-1.05, 2), 1.45, .5, .8, **FR), at((.44, 2), .08, 1.02, 2.3, kind="hole", reveal=.2, sill=False), at((1.92, 2), 1.45, .5, .8, **FR), at_with(kept, (4.35, 2), .88, 1.8, 1.4, cols=3, transom=.5, **FR),
           at((U, 5.0), 4.0, .8, 1.35, **FR), at((U, 7.6), 4.0, .8, 1.35, **FR), at((U, 4.4), .9, 1.0, 1.3, cols=2, **FR), at((U, 8.3), .9, 1.0, 1.3, cols=2, **FR), at((-U, 5.2), 4.0, .8, 1.35, **FR), at((-U, 7.6), 4.0, .8, 1.35, **FR), at((-U, 3.2), 1.2, 1.2, .9, cols=2, **FR), at((-U, 9.8), .9, 1.4, 1.2, cols=2, **FR),
           at((-3.6, 12.7), .05, 2.6, 2.15, cols=2, sill=False, **FR), at((3.0, 10.78), .05, 3.0, 2.15, cols=3, sill=False, **FR)]
    walls = shell(h, [main, wing, back], [], ops, [(.28, "vh_brick", None)], ring=ring)
    draw_roofs(h, [main, wing, back])
    for u, d0, d1, sl in ((-1.99, 2.0, 5.75, wing), (-.82, 10.78, 6.96, back)):
        a, b = sorted((d0, d1))
        h.wall((u, a), (u, b), [(0, sl.height(u, a) - .06), (b - a, sl.height(u, b) - .06)], (), bottom=[(0, main.height(u, a) - .12), (b - a, main.height(u, b) - .12)], out=(1, 0))
    f, g = Face(h, ring, walls, (-4, 0)), Face(h, ring, walls, (2, 2.0))
    a, b = f.span(-5.74, -2.76)
    planks(h, *f.w, a, b, .04, 2.34, DARK, "#231812", .22, step=.2, leaves=2)
    arch_head(h, *f.w, a, b, 1.78, .56, .16, "vh_brick", ring=.24, color="#9a8876", steps=14)
    a, b = g.span(-.07, .95)
    planks(h, *g.w, a, b, .08, 2.0, "#3b2a21", "#241913", .2, step=.17, leaves=1)
    g.box("vh_glass", -.07, .95, 2.0, 2.38, .17, .19)
    g.box("vh_frames_small", -.07, .95, 1.98, 2.06, .13, .2, DARK)
    arch_head(h, *g.w, a, b, 2.06, .32, .13, "vh_brick", ring=.24, color="#9a8876")
    g.box("vh_stone", -.3, 1.2, h.foot, .08, -.6, 0, "#7f7a72")
    muntins(h, *g.w, kept[0][1], rows=2, cols=3, color=DARK)
    curtain(h, g.w[0], g.w[1], kept[0][1], .45, "#c5c2ba")
    g.headers("#9a8876", (-1.05, .5, 2.25), (1.92, .5, 2.25), (4.35, 1.8, 2.28))
    for u, w, y in ((-1.05, .5, 1.36), (1.92, .5, 1.36), (4.35, 1.8, .79)):
        g.box("vh_stone", u - w / 2 - .06, u + w / 2 + .06, y, y + .09, -.06, 0, "#6d625b")
    lamp(h, *g.w, g.S(1.32), 1.75)
    lamp(h, *f.w, f.S(-2.4), 1.75)
    h.gutter((-U - .1, -.35, y0 - .14), (-1.87, -.35, y0 - .14), (0, -1, 0), ZN, down=[(-2.2, -.06, h.ground(-2.2, 0))])
    h.gutter((-1.84, 1.65, ES - .46), (U + .1, 1.65, ES - .46), (0, -1, 0), ZN, down=[(6.3, 1.94, h.ground(6.3, 2))])
    h.chimney(3.6, 6.4, .6, .9, 6.6, 7.9, "vh_brick", cap="#6d625b")
    skylight(h, main.planes[0], 2.2, 4.0, .8, 1.1)
    drive, walk = [(-6.2, -9.0), (-2.4, -9.0), (-2.0, -.02), (-6.4, -.02)], [(-2.0, -7.6), (8.4, -7.6), (8.4, 1.96), (-2.0, 1.96)]
    h.pave(drive)
    h.pave(walk)
    for u in (-6.7, -2.0, 8.6):
        pier(h, u, -8.55, .5, 1.15, foot=.1, stone="#8d857c")
    box_hedge(h, [(-1.7, -8.55), (8.3, -8.55)], .55, .85)
    for i, (u, d) in enumerate(((3.6, 1.2), (5.8, 1.2), (4.7, 1.25))):
        lumpy(h, "vh_shrub_small", u, d, h.ground(u, d) + .35, (.6, .5, .5), i)
    h.export(gone(h, [(-7.0, -9.2), (8.9, -9.2), (8.9, 2.0), (-2.0, 2.0), (-2.0, 0), (-7.0, 0)]))


# ======================================================================================================================
# 161. x -406, z -856: a white painted house under black flat tiles; its door stands back behind grey-framed glass, and over it a
# pointed gable with an arched window comes through the eaves; cones of box and white tubs.
def arch_porch():
    h = Snapped("vh_arch_porch", [-413.06, -859.0], ([-409.48, -848.43], [-397.15, -853.07]), 0, {
        "vh_brick": brick("#e8e6e0"), "vh_roof": tiles("#35373a", .5), "vh_paving": SLABS, "vh_hedge": HEDGE, "vh_shrub_small": {"texture": "hedge", "tint": "#64813f"}, **MATS})
    U, ES, K, GR, W_, DARK = 6.59, 2.76, .82, "#8b9093", "#e6e5e0", "#2f3236"
    C, HW = -.79, 1.35
    main = along_u(-U - .1, U, .0, 11.8, ES, K, over=.3, verge=.1, under=W_, edge=DARK, board=.2)
    dorm = along_d(C - HW, C + HW, -.02, 5.6, 3.25, 1.12, over=.16, verge=.14, under=W_, edge=DARK, board=.14)
    ring = [(-6.78, 11.14), (-6.59, .1), (-2.58, .11), (-2.59, 1.6), (1.01, 1.59), (1.01, .9), (6.59, .9), (6.56, 11.19), (2.12, 11.19), (2.12, 11.75), (-3.51, 11.75), (-3.49, 11.2)]
    GF, DF = dict(frame=GR, reveal=.13), dict(frame=DARK, reveal=.14)
    kept = []
    ops = [at((-4.66, .1), .05, 2.35, 2.12, kind="hole", reveal=.18, sill=False), at((C, 1.6), .06, 3.3, 2.5, cols=4, sill=False, frame=GR, reveal=.1), at_with(kept, (3.7, .9), 1.0, 1.15, 1.1, cols=2, **DF), at((U, 4.6), 3.7, .85, 1.45, **DF), at((U, 7.4), 3.7, .85, 1.45, **DF), at((U, 4.0), .9, 1.2, 1.2, cols=2, **DF), at((U, 8.0), .9, 1.2, 1.2, cols=2, **DF),
           at((-6.66, 4.6), 3.7, .85, 1.45, **DF), at((-6.7, 7.4), 3.7, .85, 1.45, **DF), at((-6.7, 9), .05, .95, 2.05, kind="door", panels="glass", door=DARK, sill=False), at((-.7, 11.75), .05, 4.0, 2.2, cols=4, sill=False, **DF), at((4.3, 11.19), .9, 1.6, 1.2, cols=2, **DF)]
    walls = shell(h, [main], [], ops, [(.25, "vh_brick", None)], ring=ring)
    face = [(C - HW, -.02), (C + HW, -.02), (C + HW, 5.6), (C - HW, 5.6)]
    dw = shell(h, [dorm], [], [at((C, -.02), 2.62, 1.5, 1.62, arch=True, cols=2, frame=GR, reveal=.12)], [], ring=face, skip=[(C, 5.6)], bottoms=[((C, -.02), 2.45), ((C - HW, 3), 2.45), ((C + HW, 3), 2.45)])
    draw_roofs(h, [main, dorm])
    f, g, t = Face(h, ring, walls, (-4, .1)), Face(h, ring, walls, (4, .9)), Face(h, face, dw, (C, -.02))
    leaf(h, *f.w, *f.span(-5.835, -3.485), .05, 2.17, "#9a9fa2", .18, ribs=.42, rib_color="#7d8285")
    # The porch: its ceiling, side walls to the front line, the end walls of the right part.
    h.poly("vh_trim", [(-2.58, -.02, 2.45), (1.01, -.02, 2.45), (1.01, 1.6, 2.45), (-2.58, 1.6, 2.45)], (0, 0, -1), W_)
    for a, b in ((-2.62, -2.14), (.56, 1.01)):
        h.box("vh_brick", a, b, -.02, .2, h.foot, 2.75)
    h.box("vh_brick", 6.29, 6.585, 0, .92, h.foot, 2.72)
    h.box("vh_trim", -2.14, .56, -.03, .06, 2.4, 2.6, GR, bottom=True)
    q = Face(h, ring, walls, (C, 1.6))
    q.box("vh_trim", C + .06, C + .78, .08, 2.5, .02, .06, "#74797c")
    q.box("vh_glass", C + .2, C + .64, .5, 2.3, .01, .021)
    q.box("vh_metal_small", C + .66, C + .7, .9, 1.4, -.05, .02, "#d4d6d6")
    h.box("vh_stone", -2.6, 1.02, -.6, 1.6, h.foot, .05, "#77797c")
    t.box("vh_trim", C - .75, C + .75, 2.52, 2.62, -.05, .02, GR)
    curtain(h, g.w[0], g.w[1], kept[0][1], .5, "#c9c9c6")
    e = ES - K * .3 - .16
    for a, b, dn in ((-U - .2, C - HW - .2, -6.4), (C + HW + .2, U + .1, 6.42)):
        h.gutter((a, -.3, e), (b, -.3, e), (0, -1, 0), DARK, down=[(dn, .04 if dn < 0 else -.06, h.ground(dn, 0))])
    h.chimney(3.4, 6.3, .7, .7, 6.9, 8.4, "vh_brick", cap=DARK)
    skylight(h, main.planes[0], 3.6, 2.9, .8, 1.1)
    drive, path = [(-9.4, -9.8), (-3.0, -9.8), (-3.0, .08), (-9.4, .08)], [(-2.98, -3.0), (1.6, -3.0), (1.6, -.62), (-2.98, -.62)]
    h.pave(drive)
    h.pave(path)
    for i, u in enumerate((-2.35, .85)):
        gy = h.ground(u, -.95)
        h.box("vh_stone", u - .24, u + .24, -1.2, -.72, gy, gy + .55, "#e2e1dc")
        clipped(h, "vh_hedge", u, -.96, gy + .85, (.3, .3, .34), i)
    for i, (u, d) in enumerate(((2.3, -1.0), (4.0, -1.0), (5.7, -1.0))):
        cone(h, u, d, .38, 1.35, i)
    for i, u in enumerate((2.6, 5.4)):
        small_tree(h, u, -5.6, 1.7, (.75, .75, .7), i)
    box_hedge(h, [(-2.6, -9.2), (6.4, -9.2)], .5, .6)
    h.export(gone(h, [(-9.5, -9.9), (6.8, -9.9), (6.8, 0), (1.0, .9), (1.0, 1.6), (-2.6, 1.6), (-2.6, 0), (-9.5, 0)]))


# ======================================================================================================================
# 162. x -364, z -831: a house of beige brick, dark brick panels over and under its two wide front windows with their white
# blinds down; a white door with a dark top light, dark slates, a low wall of stone round the gravel.
def dark_panels():
    h = Snapped("vh_dark_panels", [-360.66, -821.95], ([-371.52, -836.62], [-362.12, -840.42]), 0, {
        "vh_brick": brick("#c9b594"), "vh_brick2": brick("#55504e"), "vh_roof": tiles("#4b4e54", .5), "vh_gravel": GREY_CHIPS, "vh_paving": SLABS, "vh_stone_wall": {**RUBBLE, "tint": "#96938d"}, "vh_hedge": HEDGE, "vh_shrub_small": {"texture": "hedge", "tint": "#6d8444"}, **MATS})
    for c in ([-367.69, -827.18], [-358.82, -832.26], [-362.12, -840.42]):
        replaces_all(h, c)
    U, ES, K, W_, ZN, DARK = 5.07, 3.62, 1.05, "#eceae4", "#a3a8ab", "#4d4a49"
    KB, M, DB = .8, 4.42, 10.19
    main = Roof([(-U - .16, -.4), (U + .16, -.4), (U + .16, DB + .3), (-U - .16, DB + .3)], [eave((0, -.4), (0, 1), ES - .4 * K, K), eave((0, DB + .3), (0, -1), ES + (M * K - (DB - M) * KB) - .3 * KB, KB)], under=W_, edge=W_, board=.22)
    wing = along_d(.5, 5.06, 9.0, 17.68, 3.6, .95, over=.2, verge=.1, under=W_, edge=W_, board=.18)
    body = [(-U, 0), (U, 0), (5.06, DB), (-3.59, DB), (-3.59, 8.81), (-5.08, 8.84)]
    WF = dict(frame=W_, reveal=.13)
    front, side = [], []
    ops = [at_with(front, (-2.29, 0), .7, 2.94, 1.55, cols=3, **WF), at((.48, 0), .12, .96, 2.42, kind="hole", reveal=.16, sill=False), at_with(front, (2.95, 0), .7, 2.3, 1.55, cols=2, **WF),
           *[at_with(side, (s * U, d), .75, 1.0, 1.5, **WF) for s in (-1, 1) for d in (2.6, 6.2)], *[at_with(side, (s * U, d), 4.3, 1.0, 1.35, **WF) for s in (-1, 1) for d in (3.3, 5.5)], at((-4.4, 8.83), .05, .95, 2.05, kind="door", panels="glass", door=W_, sill=False)]
    walls = shell(h, [main], [], ops, [(.3, "vh_stone", DARK)], ring=body, skip=[(3, DB)])
    rear = [(.5, DB), (5.06, DB), (5.06, 17.68), (.5, 17.67)]
    shell(h, [wing, main], [], [at((5.06, 12.5), .9, 1.4, 1.2, cols=2, **WF), at((5.06, 15.6), .9, 1.0, 1.2, **WF), at((2.7, 17.68), .05, 2.6, 2.15, cols=2, sill=False, **WF)], [(.3, "vh_stone", DARK)], ring=rear, skip=[(3, DB)])
    annex(h, [(-3.58, 10.18), (.5, 10.18), (.49, 15.91), (-2.7, 15.92), (-2.64, 11.63), (-3.58, 11.68)], 3.2, skip=[(-1.5, 10.18), (.5, 13)], ops=[at((-1.0, 15.91), .05, 2.4, 2.1, cols=2, sill=False, **WF), at((-2.67, 13.7), .9, 1.6, 1.2, cols=2, **WF)])
    draw_roofs(h, [main, wing])
    f, l, r = Face(h, body, walls, (0, 0)), Face(h, body, walls, (-U, 3)), Face(h, body, walls, (U, 3))
    for (p, o), w in zip(front, (2.94, 2.3)):
        f.box("vh_brick2", p[0] - w / 2, p[0] + w / 2, .3, .62, -.022, 0)
        f.box("vh_brick2", p[0] - w / 2, p[0] + w / 2, 2.25, ES - .2, -.022, 0)
        f.box("vh_stone", p[0] - w / 2 - .04, p[0] + w / 2 + .04, .62, .7, -.08, 0, "#2b2b2c")
        rolled(h, f.w, o, .97, color="#e9e9e5", lines="#cbcbc6")
    for i, (p, o) in enumerate(side):
        g = l if p[0] < 0 else r
        g.box("vh_brick2", p[1] - .5, p[1] + .5, o.y + o.h, o.y + o.h + .55, -.022, 0)
        g.box("vh_stone", p[1] - .54, p[1] + .54, o.y - .08, o.y, -.07, 0, "#2b2b2c")
        if i % 3 != 1:
            rolled(h, g.w, o, .45, color="#e9e9e5", lines="#cbcbc6")
    leaf(h, *f.w, *f.span(0, .96), .12, 2.14, "#ebeae5", .16)
    f.box("vh_trim", 0, .96, 2.16, 2.54, .1, .16, "#2e3033")
    for y in (.4, 1.0, 1.6):
        f.box("vh_frames_small", .14, .82, y, y + .42, .1, .115, "#dad9d3")
    f.box("vh_metal_small", .84, .88, 1.0, 1.3, .05, .115, "#9a9a96")
    f.box("vh_stone", -.2, 1.2, h.foot, .12, -.7, 0, "#77797c")
    lamp(h, *f.w, f.S(-.42), 1.9)
    h.gutter((-U - .16, -.4, ES - .4 * K - .16), (U + .16, -.4, ES - .4 * K - .16), (0, -1, 0), ZN, down=[(4.9, -.06, h.ground(4.9, 0))])
    skylight(h, main.planes[0], .55, 1.5, .8, .95)
    h.chimney(-.4, M, .6, .9, 7.9, 9.15, "vh_brick", cap="#6d675f")
    yard, path, drive = [(-5.0, -3.6), (-.45, -3.6), (-.45, -.02), (-5.0, -.02)], [(-.45, -4.3), (1.4, -4.3), (1.4, -.02), (-.45, -.02)], [(5.1, -4.4), (8.3, -4.4), (8.3, 9.0), (5.1, 9.0)]
    h.pave(yard, mesh="vh_gravel")
    h.pave([(1.4, -3.6), (5.0, -3.6), (5.0, -.02), (1.4, -.02)], mesh="vh_gravel")
    h.pave(path)
    h.pave(drive, mesh="vh_gravel")
    for a, b in (((-5.2, -3.8), (-.55, -3.8)), ((1.5, -3.8), (5.0, -3.8)), ((-5.2, -3.8), (-5.2, -.2))):
        g0 = min(h.ground(*a), h.ground(*b))
        h.seg("vh_stone_wall", a, b, .3, g0 - .2, g0 + .5)
        h.seg("vh_stone", a, b, .36, g0 + .5, g0 + .57, "#8d8780")
        h.seg_block("nb_grey", a, b, .3, g0 - .2, g0 + .57)
    for i, (u, d, r_) in enumerate(((-4.2, -2.4, .42), (-2.6, -1.8, .5), (3.4, -2.0, .48))):
        ball(h, u, d, r_, i)
    lumpy(h, "vh_shrub_small", 4.4, -2.6, h.ground(4.4, -2.6) + .4, (.5, .5, .6), 4)
    h.export(gone(h, [(-5.4, -4.3), (8.4, -4.4), (8.4, 9.0), (5.07, 9.0), (5.07, 0), (-5.4, 0)]))


# ======================================================================================================================
# 163. x -380, z -827: a pair: the left half in beige render on a blue-grey foot, the right one of red brick with a rubble stone
# panel beside its door and a bent iron balcony before a French window; slates, two brick chimneys.
def plaster_red():
    h = Snapped("vh_plaster_red", [-384.22, -820.22], ([-391.0, -827.54], [-378.48, -832.58]), 0, {
        "vh_brick": brick("#a35340"), "vh_plaster": render("#d8cbb2"), "vh_stone_wall": {**RUBBLE, "tint": "#8d8a86"}, "vh_roof": tiles("#4f535a", .5), "vh_paving": PAVERS, "vh_hedge": HEDGE, **MATS})
    for c in ([-385.31, -820.11], [-375.93, -808.25], [-378.03, -813.62], [-381.31, -822.0], [-375.19, -824.4]):
        replaces_all(h, c)
    P, ES, W_, BLU, ZN = -.21, 5.9, "#ebe9e3", "#6b7680", "#a3a8ab"
    EDGE = dict(under=W_, edge=W_, board=.22)
    left = Roof([(-6.87, -.45), (P, -.45), (P, 9.4), (-6.87, 9.4)], [eave((0, -.45), (0, 1), ES - .45 * .9, .9), eave((0, 9.4), (0, -1), ES - .45 * .9, .9)], **EDGE)
    right = Roof([(P, -.45), (7.15, -.45), (7.15, 9.4), (P, 9.4)], [eave((0, -.45), (0, 1), ES - .45 * .9, .9), eave((0, 9.4), (0, -1), ES - .45 * .9, .9), eave((7.15, 0), (-1, 0), ES - .4 * .9, .9)], **EDGE)
    WF = dict(frame=W_, reveal=.13)
    lr, rr = [(-6.75, 0), (P, 0), (P, 8.82), (-6.74, 8.82)], [(P, 0), (6.75, 0), (6.73, 9.02), (P, 9.02)]
    kl, kr = [], []
    ops = [at_with(kl, (-4.9, 0), 3.8, 2.25, 1.1, cols=3, **WF), at_with(kl, (-1.44, 0), 3.5, .95, 1.42, **WF), at_with(kl, (-4.87, 0), .95, 2.27, 1.42, cols=3, **WF), at((-1.4, 0), .42, 1.02, 2.0, kind="hole", reveal=.2, sill=False),
           at((-6.75, 4.1), 6.45, 1.5, 1.15, cols=2, **WF), at((-6.75, .95), 3.65, .95, 1.33, **WF), at((-6.75, 7.65), 3.65, 1.3, 1.33, cols=2, **WF), at((-6.75, 1.2), 1.5, 1.2, .85, cols=2, **WF), at((-6.75, 5.9), 1.05, 1.4, 1.3, cols=2, **WF), at((-5.5, 8.82), 3.7, 1.2, 1.2, cols=2, **WF)]
    lw = shell(h, [left], [], ops, [(.68, "vh_stone", BLU)], mesh="vh_plaster", ring=lr, skip=[(P, 4)])
    ops = [at_with(kr, (.72, 0), 4.45, 1.25, .62, cols=2, **WF), at((4.16, 0), 3.3, 1.5, 1.75, cols=2, sill=False, **WF), at((.65, 0), .42, 1.15, 2.05, kind="hole", reveal=.2, sill=False), at_with(kr, (4.25, 0), .92, 2.7, 1.52, cols=3, **WF),
           at((6.74, 2.4), 3.7, 1.0, 1.3, cols=2, **WF), at((6.74, 6.6), 3.7, 1.0, 1.3, cols=2, **WF), at((6.74, 6.0), .95, 1.4, 1.3, cols=2, **WF), at((1.6, 9.02), 3.7, 1.0, 1.2, **WF), at((5.0, 9.02), 3.7, 1.4, 1.2, cols=2, **WF), at((5.0, 9.02), .05, 2.4, 2.15, cols=2, sill=False, **WF)]
    rw = shell(h, [right], [], ops, [(.68, "vh_stone_wall", None)], ring=rr, skip=[(P, 4)])
    draw_roofs(h, [left, right])
    # What stands behind: the left half's storeys of render, the right half's long low part.
    annex(h, [(-4.27, 8.82), (-.17, 8.82), (-.09, 17.76), (-3.92, 17.79), (-3.88, 13.5), (-4.24, 13.5)], 5.0, mesh="vh_plaster", skip=[(-2, 8.82)], ops=[at((-3.9, 15.6), 3.4, 1.2, 1.1, cols=2, **WF), at((-2.0, 17.77), 3.6, 1.4, 1.0, cols=2, **WF)])
    annex(h, [(-3.92, 17.79), (-.09, 17.76), (0, 26.25), (-3.3, 26.29), (-3.45, 22.94), (-3.98, 22.79)], 3.0, mesh="vh_plaster", skip=[(-2, 17.78)], ops=[at((-3.95, 20.3), .05, 2.4, 2.1, cols=2, sill=False, **WF), at((-1.7, 26.27), .9, 1.4, 1.1, cols=2, **WF)])
    annex(h, [(-6.74, 8.82), (-4.26, 8.82), (-4.24, 13.46), (-6.74, 13.46)], 2.7, mesh="vh_plaster", skip=[(-5.5, 8.82), (-4.25, 11)], ops=[at((-5.5, 13.46), .05, .95, 2.05, kind="door", panels="glass", door=W_, sill=False), at((-6.74, 11), 1.0, 1.4, 1.0, cols=2, **WF)])
    annex(h, [(-.08, 9.02), (3.19, 9.02), (3.3, 23.51), (-.03, 23.52)], 3.25, skip=[(1.5, 9.02), (-.05, 16)], ops=[at((3.22, 12.5), .9, 1.4, 1.2, cols=2, **WF), at((3.25, 16.5), .05, 2.4, 2.1, cols=2, sill=False, **WF), at((3.27, 20.5), .9, 1.4, 1.2, cols=2, **WF), at((1.6, 23.5), .9, 1.4, 1.2, cols=2, **WF)])
    f, g = Face(h, lr, lw, (-3, 0)), Face(h, rr, rw, (3, 0))
    for (_, o), c in zip(kl, (.5, .5, .6)):
        curtain(h, f.w[0], f.w[1], o, c, "#c9c7c0")
    curtain(h, g.w[0], g.w[1], kr[1][1], .5, "#c9c7c0")
    for q, u, w, y in ((f, -4.9, 2.25, 3.72), (f, -1.44, .95, 3.42), (f, -4.87, 2.27, .87), (g, .72, 1.25, 4.37), (g, 4.25, 2.7, .84)):
        q.box("vh_stone", u - w / 2 - .06, u + w / 2 + .06, y, y + .08, -.07, 0, "#6d7378")
    g.headers("#8a4434", (.72, 1.25, 5.07), (4.16, 1.5, 5.05), (4.25, 2.7, 2.44))
    leaf(h, *f.w, *f.span(-1.91, -.89), .42, 2.42, "#d9d3c4", .2)
    f.box("vh_glass", -1.66, -1.14, 1.4, 2.2, .14, .157)
    for a, b, y0, y1 in ((-2.13, -1.91, .1, 2.64), (-.89, -.67, .1, 2.64), (-2.13, -.67, 2.42, 2.64)):
        f.box("vh_stone", a, b, y0, y1, -.05, 0, BLU)
    leaf(h, *g.w, *g.span(.08, .88), .42, 2.47, "#ebeae5", .2)
    g.box("vh_glass", .95, 1.22, .5, 2.42, .17, .19)
    g.box("vh_frames_small", .88, .95, .42, 2.47, .13, .2, W_)
    g.box("vh_glass", .28, .68, 1.45, 2.25, .14, .157)
    for q, u in ((f, -1.0), (g, .8)):
        q.box("vh_metal_small", u - .02, u + .02, 1.35, 1.55, .1, .157, "#9a9a96")
    g.box("vh_stone_wall", 1.3, 2.8, .6, 2.72, -.05, 0)
    g.box("vh_stone_wall", -.1, 1.3, 2.47, 2.72, -.05, 0)
    stoop(h, -2.13, -.67, .95, .42, 3)
    stoop(h, -.1, 1.35, .95, .42, 3)
    bow_balcony(h, 4.16, 2.3, 3.28, .5)
    for a, b in ((-6.8, P), (P, 7.0)):
        h.box("vh_trim", a, b, -.4, .02, ES - .52, ES - .36, W_, bottom=True)
    h.gutter((-6.87, -.45, ES - .55), (7.15, -.45, ES - .55), (0, -1, 0), W_, down=[(P, -.06, h.ground(P, 0))])
    h.gutter((7.15, -.45, ES - .52), (7.15, 9.4, ES - .52), (1, 0, 0), W_, down=[(6.8, 8.8, h.ground(6.8, 8.8))])
    h.chimney(-5.9, 4.4, .6, .9, 9.2, 11.0, "vh_brick", cap="#6d675f")
    h.chimney(.35, 4.5, .6, 1.0, 9.0, 10.9, "vh_brick", cap="#6d675f")
    skylight(h, left.planes[0], -2.6, 1.9, .8, 1.05)
    for a, b, d in ((-2.2, -.6, -5.6), (-.15, 1.45, -5.6)):
        h.pave([(a, d), (b, d), (b, -.96), (a, -.96)])
    h.pave([(6.8, -5.8), (9.6, -5.8), (9.6, 9.0), (6.8, 9.0)])
    box_hedge(h, [(-6.6, -5.2), (-2.5, -5.2)], .5, .7)
    box_hedge(h, [(1.8, -5.2), (6.5, -5.2)], .5, .8)
    for i, (u, r) in enumerate(((-6.0, .42), (-4.6, .5), (3.0, .45), (5.4, .5))):
        ball(h, u, -.75, r, i)
    h.export(gone(h, [(-7.0, -5.7), (9.7, -5.9), (9.7, 9.0), (6.75, 9.0), (6.75, 0), (-7.0, 0)]))


# ======================================================================================================================
# 164. x -403, z -815: a pair: a flat-fronted half of cream painted brick on a grey foot beside one with an upper storey of
# red and yellow bricks standing out over a pale ground floor with a long slot of a window; brown-red tiles.
def cream_mixed():
    h = Snapped("vh_cream_mixed", [-393.84, -806.14], ([-410.6, -819.85], [-397.55, -824.97]), 0, {
        "vh_brick": brick("#dcd2bb"), "vh_brick2": brick("#a48f84", texture="mixed_brick"), "vh_brick3": brick("#d9c594"), "vh_brick4": brick("#a4583f"), "vh_render": render("#e2dfd6"),
        "vh_roof": tiles("#8d5745"), "vh_paving": PAVERS, "vh_hedge": HEDGE, "vh_grass_small": {"tint": "#a8915f"}, **MATS})
    for c in ([-393.84, -806.14], [-396.479, -813.959], [-403.98, -822.43], [-400.146, -812.688], [-397.205, -805.214]):
        replaces_all(h, c)
    P, W_, TAU, STO, R, DB = -.1, "#ecebe6", "#8d8173", "#7f8386", 7.05, 10.5
    TF, WF = dict(frame=TAU, reveal=.14), dict(frame=W_, reveal=.13)
    cream = [(-7.02, 0), (P, 0), (P, 10.6), (-7.02, 10.53)]
    kept = []
    ops = [at_with(kept, (-4.66, 0), 4.0, 1.92, 1.24, cols=2, **TF), at((-1.26, 0), 4.6, 1.34, .64, cols=2, **TF), at_with(kept, (-4.68, 0), 1.05, 2.9, 1.5, cols=3, **TF), at((-1.25, 0), .32, 1.33, 2.25, kind="hole", reveal=.2, sill=False),
           at((-7.02, 3.2), 4.1, .9, 1.1, **TF), at((-7.02, 7.4), 4.1, .9, 1.1, **TF), at((-7.02, 5.4), 1.05, 1.4, 1.3, cols=2, **TF), at((-5.2, 10.55), 4.0, 1.4, 1.2, cols=2, **TF), at((-2.0, 10.57), 4.0, 1.4, 1.2, cols=2, **TF), at((-5.4, 10.55), .9, 2.0, 1.3, cols=2, **TF)]
    cw = annex(h, cream, 5.9, ops=ops, skip=[(P, 5)], bands=[(.75, "vh_stone", STO)], coping=W_)
    f = Face(h, cream, cw, (-3, 0))
    h.box("vh_trim", -7.14, P, -.14, .0, 5.72, 6.0, W_, bottom=True)
    # The other half: the upper storey, and the ground floor set back under it.
    main = Roof([(P, -.3), (R + .1, -.3), (R + .1, DB + .3), (P, DB + .3)], [eave((0, -.3), (0, 1), 5.85 - .3 * .62, .62), eave((0, DB + .3), (0, -1), 5.85 - .3 * .62, .62)], under=W_, edge=W_, board=.2)
    up = [(P, 0), (R, 0), (R, DB), (P, DB)]
    k2 = []
    uw = shell(h, [main], [], [at_with(k2, (1.85, 0), 3.42, 1.8, 1.85, cols=3, transom=.5, sill=False, **WF), at_with(k2, (5.0, 0), 4.2, 1.7, 1.05, cols=2, **WF), at((1.8, DB), 4.0, 1.4, 1.2, cols=2, **WF), at((5.0, DB), 4.0, 1.4, 1.2, cols=2, **WF)], [], mesh="vh_brick2", ring=up, skip=[(R, 5), (P, 5)], bottoms=[((3, 0), 3.02)])
    sw = shell(h, [main], [], [at((R, 2.8), 3.9, .9, 1.2, **WF), at((R, 7.2), 3.9, .9, 1.2, **WF), at((R, 5.2), 6.9, .9, .9, **WF), at((R, 7.6), .1, .95, 2.1, kind="door", panels="glass", door=W_, sill=False), at((R, 4.0), 1.1, 1.2, 1.2, cols=2, **WF)], [(.3, "vh_stone", STO)], mesh="vh_brick4", ring=up, skip=[(3, 0), (P, 5), (3, DB)])
    top = lambda d: 5.85 + .62 * min(d, DB - d) - .05  # noqa: E731
    h.poly("vh_render", [(P, .0, 5.8), (P, DB / 2, top(DB / 2)), (P, DB, 5.8)], (-1, 0, 0))
    draw_roofs(h, [main])
    grd = [(P, 0), (.89, 0), (.89, .6), (6.6, .6), (6.6, 0), (R, 0)]
    gd = [*grd, (R, 3), (P, 3)]
    gw = shell(h, [], [(gd, 3.02)], [at((1.75, .6), 2.2, 1.35, .42, sill=False, frame="#2b2d30", reveal=.1), at((4.35, .6), .06, 2.4, 2.35, kind="garage", door=W_, sill=False)], [(.3, "vh_stone", STO)], mesh="vh_brick3", ring=gd, skip=[(R, 1.5), (P, 1.5), (3, 3)])
    h.poly("vh_trim", [(.89, 0, 3.02), (6.6, 0, 3.02), (6.6, .6, 3.02), (.89, .6, 3.02)], (0, 0, -1), W_)
    g, u_, s = Face(h, gd, gw, (3, .6)), Face(h, up, uw, (3, 0)), Face(h, up, sw, (R, 5))
    u_.box("vh_stone", P, R, 3.0, 3.12, -.02, 0, "#b9b2a2")
    u_.headers("#a4583f", (1.85, 1.8, 5.27), (5.0, 1.7, 5.25))
    muntins(h, *u_.w, k2[1][1], rows=2, cols=2, color=W_)
    s.headers("#8c4a36", (2.8, .9, 5.1), (7.2, .9, 5.1), (7.6, .95, 2.2))
    curtain(h, u_.w[0], u_.w[1], k2[1][1], .5, "#cfcdc6")
    for _, o in kept:
        rolled(h, f.w, o, .5, color="#cfc6b4", lines="#a99f8e")
    for u, w, y in ((-4.66, 1.92, 3.92), (-1.26, 1.34, 4.52), (-4.68, 2.9, .97)):
        f.box("vh_stone", u - w / 2 - .05, u + w / 2 + .05, y, y + .08, -.07, 0, STO)
    leaf(h, *f.w, *f.span(-1.915, -.98), .32, 2.57, "#93877a", .2)
    f.box("vh_glass", -.93, -.585, .4, 2.52, .17, .19)
    f.box("vh_frames_small", -.98, -.91, .32, 2.57, .13, .2, TAU)
    f.box("vh_metal_small", -1.1, -1.05, .8, 1.9, .09, .155, "#c4c6c6")
    stoop(h, -2.1, -.4, .8, .32, 2)
    lamp(h, *f.w, f.S(-2.35), 2.0)
    h.gutter((P + .05, -.3, 5.85 - .36), (R + .1, -.3, 5.85 - .36), (0, -1, 0), "#a3a8ab", down=[(R - .15, -.06, h.ground(R, 0))])
    h.box("vh_metal_small", P - .05, P + .05, -.12, -.02, h.ground(P, 0), 5.7, "#a3a8ab")
    h.chimney(5.7, DB / 2, .6, .8, 8.6, 10.2, "vh_brick4", cap="#6d675f")
    skylight(h, main.planes[0], 2.6, 2.4, .8, 1.0)
    annex(h, [(-3.79, 10.57), (P, 10.6), (-.12, 20.9), (-3.63, 21.92), (-3.59, 18.88)], 2.75, skip=[(-2, 10.58)], ops=[at((-3.7, 13), .9, 1.6, 1.2, cols=2, **TF), at((-3.62, 16.6), .05, 2.4, 2.1, cols=2, sill=False, **TF), at((-1.9, 21.4), .9, 1.4, 1.1, cols=2, **TF)])
    annex(h, [(P, DB), (5.34, DB), (5.04, 21.12), (-.12, 20.9)], 2.75, mesh="vh_brick4", skip=[(3, DB), (-.11, 15)], ops=[at((5.25, 13), .9, 1.6, 1.2, cols=2, **WF), at((5.15, 17), .05, 2.4, 2.1, cols=2, sill=False, **WF), at((2.4, 21), .9, 1.4, 1.1, cols=2, **WF)])
    for a, b, e in ((-2.2, -.4, -.8), (2.9, 6.0, .55)):
        h.pave([(a, -5.9), (b, -5.9), (b, e), (a, e)])
    h.pave([(.9, -1.0), (2.9, -1.0), (2.9, .55), (.9, .55)])
    box_hedge(h, [(-6.8, -5.4), (-2.5, -5.4)], .5, .7)
    box_hedge(h, [(-.1, -5.4), (2.6, -5.4)], .5, .7)
    grasses(h, [(-6.2, -.7), (-5.2, -.8), (-4.0, -.7), (-3.0, -.8)], .6, 4)
    h.export(gone(h, [(-7.2, -6.0), (7.2, -6.2), (7.2, 0), (6.6, .6), (.9, .6), (.9, 0), (-7.2, 0)]))


# ======================================================================================================================
# 165. x -420, z -803: a flat-roofed pair of the 1970s in beige-brown brick: dark brick at the corners and foot, a thick white
# roof edge standing out, one broad chimney with four pots in the middle; a white rail along the lawn.
def flat_twins():
    h = Snapped("vh_flat_twins", [-423.51, -814.59], ([-429.75, -812.07], [-417.2, -817.14]), 0, {
        "vh_brick": brick("#ac967d"), "vh_brick2": brick("#4f3d35"), "vh_paving": SLABS, "vh_hedge": HEDGE, "vh_shrub_small": {"texture": "hedge", "tint": "#6d8444"}, **MATS})
    replaces_all(h, [-423.51, -814.59])
    X, D, Y, W_, DK = 6.77, 8.14, 3.32, "#ecebe7", "#3b3a3a"
    ring = [(-X, 0), (X, 0), (X, D), (7.93, D), (7.96, 20.52), (-7.81, 20.59), (-7.92, D), (-X, D)]
    LF, RF = dict(frame=DK, reveal=.13), dict(frame=W_, reveal=.13)
    kl, kr = [], []
    ops = [at_with(kl, (-3.2, 0), .8, 2.3, 1.62, cols=2, **LF), at((-1.35, 0), .06, 1.0, 2.36, kind="hole", reveal=.15, sill=False), at_with(kr, (3.5, 0), .8, 1.65, 1.62, cols=2, **RF), at((1.65, 0), .06, 1.85, 2.36, kind="hole", reveal=.15, sill=False),
           at_with(kr, (X, 1.6), .85, 1.9, 1.5, cols=2, **RF), at((X, 5.2), 1.5, 1.6, .85, cols=2, **RF), at((-X, 1.6), .85, 1.9, 1.5, cols=2, **LF), at((-X, 5.2), 1.5, 1.6, .85, cols=2, **LF), at((7.4, D), .06, .9, 2.1, kind="door", panels="glass", door=W_, sill=False), at((-7.4, D), .06, .9, 2.1, kind="door", panels="glass", door=DK, sill=False),
           at((7.95, 11), .95, 1.4, 1.2, cols=2, **RF), at((7.95, 15.5), .95, 1.4, 1.2, cols=2, **RF), at((-7.9, 11), .95, 1.4, 1.2, cols=2, **LF), at((-7.85, 15.5), .95, 1.4, 1.2, cols=2, **LF), at((4, 20.5), .05, 3.0, 2.2, cols=3, sill=False, **RF), at((-4, 20.55), .05, 3.0, 2.2, cols=3, sill=False, **LF)]
    walls = shell(h, [], [(ring, Y + .05)], ops, [(.42, "vh_brick2", None)], ring=ring)
    slab_roof(h, [(-X - .5, -.55), (X + .5, -.55), (X + .5, D - .3), (8.3, D - .3), (8.3, 20.9), (-8.25, 20.95), (-8.25, D - .3), (-X - .5, D - .3)], Y, Y + .36)
    f, r, l = Face(h, ring, walls, (0, 0)), Face(h, ring, walls, (X, 3)), Face(h, ring, walls, (-X, 3))
    for a, b in ((-X, -4.42), (4.42, X)):
        f.box("vh_brick2", a, b, .42, Y, -.02, 0)
    for g in (r, l):
        g.box("vh_brick2", 0, .55, .42, Y, -.02, 0)
        g.box("vh_brick2", 2.65, 4.3, .42, Y, -.02, 0)
    f.box("vh_brick2", -.62, .62, .42, Y, -.02, 0)
    leaf(h, *f.w, *f.span(-1.85, -.85), .06, 2.42, "#4a4745", .15)
    f.box("vh_glass", -1.62, -1.08, .5, 2.2, .09, .107)
    leaf(h, *f.w, *f.span(.725, 1.7), .06, 2.42, "#e6e5e0", .15)
    f.box("vh_glass", .95, 1.5, .5, 2.2, .09, .107)
    f.box("vh_glass", 1.76, 2.575, .12, 2.36, .12, .14)
    for a, b, y0, y1 in ((1.7, 1.77, .06, 2.42), (2.5, 2.575, .06, 2.42), (1.77, 2.5, .06, .16), (1.77, 2.5, 2.34, 2.42)):
        f.box("vh_frames_small", a, b, y0, y1, .08, .15, W_)
    for u in (-.98, .86):
        f.box("vh_metal_small", u - .02, u + .02, .95, 1.25, .04, .107, "#c4c6c6")
    f.box("vh_stone", -2.0, 2.65, h.foot, .06, -.75, 0, "#7c7875")
    for _, o in kl:
        curtain(h, f.w[0], f.w[1], o, .95, "#bdbab2")
    curtain(h, f.w[0], f.w[1], kr[0][1], .5, "#cfcdc6")
    for u, w in ((-3.2, 2.3), (3.5, 1.65)):
        f.box("vh_stone", u - w / 2 - .05, u + w / 2 + .05, .72, .8, -.08, 0, "#55504d")
    h.chimney(0, 3.6, 1.75, .85, Y + .3, 4.85, "vh_brick2", cap="#6d675f")
    for i in range(4):
        h.rod("vh_stone", (-.6 + .4 * i, 3.6, 4.9), (-.6 + .4 * i, 3.6, 5.28), .12, 9, "#262626")
    h.rod("vh_metal_small", (1.15, 3.6, Y + .3), (1.15, 3.6, 5.9), .07, 8, "#9a9da0")
    h.rod("vh_metal_small", (1.15, 3.6, 5.9), (1.15, 3.6, 6.0), .13, 8, "#9a9da0")
    for u in (-7.18, 7.18):
        h.box("vh_trim", u - .05, u + .05, D - .1 - .05, D - .1 + .05, h.ground(u, D) - .1, Y, W_)
    for u in (-X + .12, X - .12):
        h.box("vh_metal_small", u - .045, u + .045, -.13, -.03, h.ground(u, 0), Y, "#a3a8ab")
    h.pave([(-1.95, -6.4), (-.5, -6.4), (-.5, -.76), (-1.95, -.76)])
    h.pave([(.6, -6.5), (2.3, -6.5), (2.3, -.76), (.6, -.76)])
    for s in (-1, 1):
        h.pave([(s * 6.9, -6.4), (s * 9.6, -6.4), (s * 9.6, 8.0), (s * 6.9, 8.0)])
    for a, b in ((-6.6, -2.1), (2.5, 6.6)):
        rail_fence(h, (a, -5.7), (b, -5.7), .5)
    box_hedge(h, [(.05, -5.5), (.05, -.9)], .45, .7)
    for i, (u, d) in enumerate(((-6.0, -.8), (-4.6, -.8), (-3.0, -.8), (3.4, -.8), (4.9, -.8), (6.1, -.8))):
        lumpy(h, "vh_shrub_small", u, d, h.ground(u, d) + .28, (.45, .38, .36), i)
    h.export(gone(h, [(-9.7, -6.5), (9.7, -6.6), (9.7, 8.0), (7.9, 8.1), (6.77, 8.1), (6.77, 0), (-6.77, 0), (-6.77, 8.1), (-9.7, 8.0)]))


# ======================================================================================================================
# 166. x -439, z -798: another flat-roofed pair: yellow brick on the left, cream paint on the right, dark brick over and under the
# wide outer windows; a gravel garden of clipped box, cones and balls before it.
def box_parterre():
    h = Snapped("vh_box_parterre", [-435.58, -788.56], ([-449.28, -805.18], [-437.22, -810.03]), 0, {
        "vh_brick": brick("#c7a76f"), "vh_painted": brick("#e2d9c4"), "vh_brick2": brick("#4b3a33"), "vh_paving": SLABS, "vh_gravel": GREY_CHIPS, "vh_hedge": HEDGE, **MATS})
    also_replaces(h, [-441.61, -786.1])
    X, DB, Y, W_, BLK = 6.5, 20.5, 3.3, "#ecebe7", "#2a2b2d"
    WF, BF = dict(frame=W_, reveal=.13), dict(frame=BLK, reveal=.13)
    lr, rr = [(-X, 0), (0, 0), (0, DB), (-X, DB)], [(0, 0), (X, 0), (X, DB), (0, DB)]
    kl, kr = [], []
    lw = shell(h, [], [(lr, Y + .05)], [at_with(kl, (-4.13, 0), .95, 2.45, 1.5, cols=2, **WF), at_with(kl, (-1.03, 0), 1.25, 1.2, 1.2, **WF), at((-X, 4.6), .06, 1.0, 2.15, kind="door", panels="glass", door=W_, sill=False), at((-X, 1.9), .95, 1.8, 1.4, cols=2, **WF), at((-X, 9.5), .95, 1.4, 1.2, cols=2, **WF), at((-X, 14.5), .95, 1.4, 1.2, cols=2, **WF), at((-3.3, DB), .05, 3.0, 2.2, cols=3, sill=False, **WF)], [(.36, "vh_brick2", None)], ring=lr, skip=[(0, 9)])
    rw = shell(h, [], [(rr, Y + .05)], [at_with(kr, (4.13, 0), .95, 2.45, 1.5, cols=2, **BF), at_with(kr, (1.1, 0), 1.25, 1.2, 1.2, **BF), at((X, 4.6), .06, 1.0, 2.15, kind="door", panels="glass", door=BLK, sill=False), at((X, 1.9), .95, 1.8, 1.4, cols=2, **BF), at((X, 9.5), .95, 1.4, 1.2, cols=2, **BF), at((X, 14.5), .95, 1.4, 1.2, cols=2, **BF), at((3.3, DB), .05, 3.0, 2.2, cols=3, sill=False, **BF)], [(.36, "vh_brick2", None)], mesh="vh_painted", ring=rr, skip=[(0, 9)])
    slab_roof(h, [(-X - .75, -.6), (X + .7, -.6), (X + .7, DB + .3), (-X - .75, DB + .3)], Y, Y + .34)
    f, g = Face(h, lr, lw, (-3, 0)), Face(h, rr, rw, (3, 0))
    for q, u, c in ((f, -4.13, "#5d534b"), (g, 4.13, "#5d534b")):
        q.box("vh_brick2", u - 1.225, u + 1.225, .36, .87, -.02, 0)
        q.box("vh_brick2", u - 1.225, u + 1.225, 2.45, Y, -.02, 0)
        q.box("vh_stone", u - 1.28, u + 1.28, .87, .95, -.08, 0, c)
    for q, u in ((f, -1.03), (g, 1.1)):
        q.box("vh_stone", u - .65, u + .65, 1.17, 1.25, -.08, 0, "#5d534b")
    curtain(h, f.w[0], f.w[1], kl[0][1], .55, "#cfcdc6")
    curtain(h, f.w[0], f.w[1], kl[1][1], .95, "#cfcdc6")
    rolled(h, g.w, kr[0][1], .35, color="#d6d3ca")
    rolled(h, g.w, kr[1][1], .8, color="#d6d3ca")
    h.box("vh_metal_small", -.05, .05, -.13, -.03, h.ground(0, 0), Y, "#a3a8ab")
    for u, c in ((-1.3, "vh_brick2"), (1.3, "vh_brick2")):
        h.chimney(u, 5.2, .75, .75, Y + .28, 5.0, c, pots=((0, 0),), cap="#6d675f")
    # The parterre: low box round beds of gravel, a cone at each corner; balls before the other half.
    bed = [(-6.4, -5.4), (-.5, -5.4), (-.5, -.7), (-6.4, -.7)]
    h.pave(bed, mesh="vh_gravel")
    h.pave([(.5, -5.4), (6.4, -5.4), (6.4, -.7), (.5, -.7)], mesh="vh_gravel")
    for u0, u1 in ((-6.2, -3.7), (-3.2, -.7)):
        box_hedge(h, [(u0, -5.1), (u1, -5.1), (u1, -1.1), (u0, -1.1), (u0, -5.1)], .3, .34, solid=False)
        m = (u0 + u1) / 2
        cone(h, m, -3.1, .45, 1.45, u0)
        for u in (u0 + .02, u1 - .02):
            for d in (-5.08, -1.12):
                ball(h, u, d, .26, u + d)
    for i, (u, d, r) in enumerate(((1.4, -1.6, .45), (2.9, -2.4, .6), (4.5, -1.7, .5), (5.7, -3.0, .45), (1.9, -4.2, .5), (3.9, -4.4, .42))):
        ball(h, u, d, r, i)
    box_hedge(h, [(0, -5.4), (0, -.4)], .4, .6)
    for s in (-1, 1):
        h.pave([(s * 6.6, -6.1), (s * 9.2, -6.1), (s * 9.2, 9.0), (s * 6.6, 9.0)])
        g0 = h.ground(s * 7, 4.6)
        h.box("vh_stone", *sorted((s * 6.5, s * 7.3)), 4.0, 5.2, g0 - .2, .05, "#7c7875")
    h.export(gone(h, [(-9.3, -6.2), (9.3, -6.2), (9.3, 9.0), (X, 9.0), (X, 0), (-X, 0), (-X, 9.0), (-9.3, 9.0)]))


# ======================================================================================================================
# 167. x -460, z -775: a red pair of the 1930s: at each end a steep gable to the street, between them level eaves with one
# downpipe; the left half keeps its brick and its white bargeboards, the right one is painted brighter with grey boards.
def red_peaks():
    h = Snapped("vh_red_peaks", [-466.19, -769.73], ([-464.28, -763.92], [-468.14, -775.65]), 0, {
        "vh_brick": brick("#96503f"), "vh_brick2": brick("#b9503c", .5), "vh_stone_wall": {**RUBBLE, "tint": "#86837e"}, "vh_roof": tiles("#7a5a4c"), "vh_paving": {"texture": "pavers", "tint": "#9c7266"}, "vh_hedge": HEDGE, **MATS})
    for c in ([-466.19, -769.73], [-457.35, -772.84], [-456.1, -769.29], [-448.58, -770.94], [-443.98, -780.93], [-457.43, -772.82], [-458.72, -776.49]):
        replaces_all(h, c)
    C, A, KG, W_, GR, DB = 3.94, 8.5, 2.08, "#eceae4", "#5f666b", 9.35
    WE, GE = dict(under="#d9d6cd", edge=W_, board=.2), dict(under="#8b9093", edge=GR, board=.2)
    y6 = A - KG * (6.4 - C)
    gable = lambda s, e: Roof([(s * 1.4, -.16), (s * 6.4, -.16), (s * 6.4, DB + .12), (s * 1.4, DB + .12)], [eave((s * 6.4, 0), (-s, 0), y6, KG), eave((s * 1.4, 0), (s, 0), A - KG * (C - 1.4), KG)], **e)  # noqa: E731
    gl, gr = gable(-1, WE), gable(1, GE)
    mid = Roof([(-C, -.16), (C, -.16), (C, DB + .12), (-C, DB + .12)], [eave((0, -.16), (0, 1), 5.66, .54), eave((0, DB + .12), (0, -1), 5.66, .54)], under=W_, edge=W_, board=.2)
    bl = Roof([(-7.55, 3.75), (-5.4, 3.75), (-5.4, 9.8), (-7.55, 9.8)], [eave((-7.55, 0), (1, 0), 2.6, .95)], **WE)
    br = Roof([(7.5, 3.75), (5.4, 3.75), (5.4, 9.65), (7.5, 9.65)], [eave((7.5, 0), (-1, 0), 2.65, .95)], **GE)
    lr = [(0, 0), (-6.17, 0), (-6.16, 3.87), (-7.41, 3.92), (-7.38, 9.66), (-6.2, 9.62), (-6.2, DB), (0, DB)]
    rr = [(0, 0), (6.17, 0), (6.18, 3.91), (7.25, 3.86), (7.13, 9.53), (6.2, 9.5), (6.2, DB), (0, DB)]
    WF = dict(frame=W_, reveal=.14)
    kl, kr = [], []
    roofs = [gl, gr, mid, bl, br]
    lw = shell(h, roofs, [], [at((-C, 0), 3.0, 1.55, 2.05, cols=2, sill=False, **WF), at_with(kl, (-.98, 0), 4.0, .95, 1.0, cols=2, **WF), at_with(kl, (-3.9, 0), .8, 2.56, 1.45, cols=4, transom=.7, **WF), at((-1.0, 0), .16, .97, 2.08, kind="hole", reveal=.18, sill=False),
                              at((-6.17, 2.0), .9, 1.0, 1.3, **WF), at((-7.4, 6.8), 1.0, 1.6, 1.1, cols=3, **WF), at((-3.9, DB), 3.7, 1.4, 1.3, cols=2, **WF), at((-1.2, DB), 4.2, .9, 1.0, **WF), at((-5.0, DB), .9, 1.6, 1.3, cols=2, **WF)], [(.42, "vh_stone_wall", None)], ring=lr, skip=[(0, 5)])
    rw = shell(h, roofs, [], [at_with(kr, (C, 0), 3.0, 1.45, 2.0, cols=2, **WF), at_with(kr, (1.13, 0), 4.0, .93, .98, **WF), at_with(kr, (3.97, 0), .8, 2.4, 1.4, cols=3, **WF), at((1.12, 0), .16, .95, 2.06, kind="hole", reveal=.18, sill=False),
                              at((6.17, 2.0), .9, 1.0, 1.3, **WF), at((7.2, 6.7), 1.0, 1.6, 1.1, cols=2, **WF), at((3.9, DB), 3.7, 1.4, 1.3, cols=2, **WF), at((1.2, DB), 4.2, .9, 1.0, **WF)], [(.42, "vh_stone_wall", None)], mesh="vh_brick2", ring=rr, skip=[(0, 5)])
    draw_roofs(h, roofs)
    f, g = Face(h, lr, lw, (-3, 0)), Face(h, rr, rw, (3, 0))
    for q, s, c, ln in ((f, -1, W_, "#c9c7c0"), (g, 1, "#7d8488", "#646b70")):  # the boards in the tips
        hw = (A - .1 - 7.02) / KG
        plate(h, *q.w, "vh_trim", [(q.S(s * C - hw), 7.02), (q.S(s * C + hw), 7.02), (q.S(s * C), A - .1)], -.04, 0, c)
        for i in range(-3, 4):
            x, t = i * .15, A - .16 - KG * abs(i * .15)
            if t > 7.1:
                q.box("vh_frames_small", s * C + x - .008, s * C + x + .008, 7.04, t, -.046, -.04, ln)
        q.box("vh_trim", s * C - hw - .1, s * C + hw + .1, 6.94, 7.04, -.07, 0, c)
    f.headers("#7d4032", (-C, 1.55, 5.05), (-.98, .95, 5.0), (-3.9, 2.56, 2.25), (-1.0, .97, 2.24))
    quoins(f, -.98, .95, 4.0, 5.0, "#7d4032")
    g.headers("#a34431", (C, 1.45, 5.0), (1.13, .93, 4.98), (3.97, 2.4, 2.2), (1.12, .95, 2.22))
    g.box("vh_stone", 1.0, 1.24, 2.18, 2.5, -.06, 0, "#cfccc4")
    for (_, o), c in zip(kl, (.6, .55)):
        curtain(h, f.w[0], f.w[1], o, c, "#cfcdc6")
    for (_, o), c in zip(kr, (.55, .75, .45)):
        rolled(h, g.w, o, c, color="#d9d6cd")
    leaf(h, *f.w, *f.span(-1.485, -.515), .16, 2.24, "#eae8e2", .18)
    oval(h, *f.w, f.S(-1.0), 1.62, .16, .3, "#d9d6cd")
    h.faces["vh_brick"] = [q for q in h.faces["vh_brick"] if not (len(q[0]) == 4 and all(abs(p[0] + 1.0) < .31 and 1.1 < p[2] < 2.1 and -.05 < p[1] < .01 for p in q[0]))]  # the oval's ring of bricks: this one is in a door
    leaf(h, *g.w, *g.span(.645, 1.595), .16, 2.22, "#eae8e2", .18)
    for q, u in ((f, -.6), (g, 1.5)):
        q.box("vh_metal_small", u - .02, u + .02, 1.1, 1.3, .08, .135, "#9a9a96")
    for q, u in ((f, -1.0), (g, 1.12)):
        q.box("vh_stone", u - .7, u + .7, h.foot, .16, -.5, 0, "#7f7a72")
    bow_balcony(h, -C, 2.2, 2.98, .5)
    e = 5.44
    h.gutter((-2.65, -.16, e), (2.65, -.16, e), (0, -1, 0), "#a3a8ab", down=[(0, -.06, h.ground(0, 0))])
    h.gutter((-7.55, 3.8, 2.42), (-7.55, 9.8, 2.42), (-1, 0, 0), "#a3a8ab", down=[(-7.46, 9.4, h.ground(-7.5, 9.4))])
    h.gutter((7.5, 3.8, 2.47), (7.5, 9.6, 2.47), (1, 0, 0), "#a3a8ab", down=[(7.26, 9.2, h.ground(7.3, 9.2))])
    h.chimney(-5.1, 4.9, .62, .8, 5.6, 9.6, "vh_brick", cap="#6d675f")
    h.chimney(1.4, 4.7, .6, .8, 7.6, 9.3, "vh_brick", cap="#6d675f")
    # Behind: the left half's flat parts, the right half's low gable.
    annex(h, [(-3.35, DB), (0, DB), (-.3, 17.29), (-3.51, 17.22)], 3.75, skip=[(-2, DB)], ops=[at((-3.45, 13), .05, 2.4, 2.15, cols=2, sill=False, **WF)])
    annex(h, [(-3.51, 17.22), (-.3, 17.29), (-.47, 24.79), (-3.64, 24.6)], 2.35, skip=[(-2, 17.25)], ops=[at((-2.0, 24.7), .05, 1.0, 2.0, kind="door", door="#5b4a3d", sill=False), at((-3.58, 21), 1.0, 1.4, .9, cols=2, **WF)])
    wing = along_d(-.05, 4.5, DB + .15, 17.15, 2.6, .72, over=.12, verge=.06, **GE)
    shell(h, [wing], [], [at((2.2, 17.15), .9, 1.8, 1.3, cols=2, **WF)], [], mesh="vh_brick2", ring=[(-.05, DB), (4.5, DB), (4.42, 17.15), (-.3, 17.15)], skip=[(2, DB), (4.46, 13), (-.2, 13)])
    draw_roofs(h, [wing])
    annex(h, [(4.42, DB), (6.97, DB), (6.86, 17.14), (4.42, 17.15)], 2.5, mesh="vh_brick2", skip=[(5.5, DB), (4.42, 13)], ops=[at((6.9, 12), .05, .95, 2.05, kind="door", panels="glass", door=W_, sill=False), at((6.88, 14.8), .95, 1.4, 1.1, cols=2, **WF)])
    for a, b in ((-1.75, -.3), (.4, 1.9)):
        h.pave([(a, -5.3), (b, -5.3), (b, -.51), (a, -.51)])
    for s in (-1, 1):
        h.pave([(s * 6.3, -5.4), (s * 9.0, -5.4), (s * 9.0, 9.0), (s * 7.5, 9.0), (s * 7.5, 3.7), (s * 6.3, 3.7)])
        a, b = sorted((s * 2.1, s * 6.1))
        for p, q in (((a, -5.05), (b, -5.05)), ((a, -5.05), (a, -.1)), ((b, -5.05), (b, -.1))):
            y = min(h.ground(*p), h.ground(*q))
            h.seg("vh_stone", p, q, .1, y - .2, max(h.ground(*p), h.ground(*q)) + .1, "#9a968e")
    for i, (u, r) in enumerate(((-5.4, .4), (-2.6, .36), (2.7, .4), (5.5, .36))):
        ball(h, u, -.65, r, i)
    h.export(gone(h, [(-9.1, -5.5), (9.1, -5.5), (9.1, 9.0), (7.3, 9.0), (7.3, 3.8), (6.2, 3.8), (6.2, 0), (-6.2, 0), (-6.2, 3.8), (-7.4, 3.8), (-7.4, 9.0), (-9.1, 9.0)]))


# ======================================================================================================================
# 168. x -497, z -797: a low white cottage on the corner of a lane: grey slates, a pointed gable in the middle of its front,
# black bricks round its windows and its dark red door; behind it a small brick barn under orange tiles.
def corner_cottage():
    h = Snapped("vh_corner_cottage", [-502.73, -798.96], ([-489.0, -791.74], [-496.34, -809.71]), 0, {
        "vh_brick": brick("#e6e4de"), "vh_brick2": brick("#a0563f"), "vh_roof": tiles("#6f7479", .5), "vh_roof2": tiles("#c0764f"), "vh_clad": {**RIBS, "tint": "#232325"}, "vh_gravel": GREY_CHIPS, "vh_hedge": HEDGE, **MATS})
    W_, BLK, BLU, DARK, ES, K, D = "#eceae4", "#2b2a2b", "#4c5660", "#33302f", 3.05, 1.16, 4.95
    X, C = 5.15, -4.12
    main = Roof([(-9.86, -.28), (X + .05, -.28), (X + .05, D + .02), (-9.86, D + .02)], [eave((0, -.28), (0, 1), ES - .28 * K, K), eave((0, D + .02), (0, -1), ES, K)], under=W_, edge=W_, board=.16)
    peak = along_d(C - 1.72, C + 1.72, 0, 2.5, 3.1, 1.5, over=.14, verge=.16, under=W_, edge=W_, board=.16)
    barn = Roof([(-11.32, D + .02), (-3.45, D + .02), (-3.45, 13.0), (-11.32, 13.0)], [eave((0, D + .02), (0, 1), 2.85, .78), eave((0, 13.0), (0, -1), 2.75, .78)], under="#5a4a40", edge="#5a4a40", board=.12, mesh="vh_roof2", ridge_mesh="vh_roof2")
    front = [(-9.71, 0), (X, 0), (X, D), (-9.76, D)]
    DF, WF = dict(frame=DARK, reveal=.14), dict(frame=W_, reveal=.13)
    kept = []
    ops = [at_with(kept, (-7.12, 0), 1.0, 1.55, 1.25, cols=2, **DF), at((-4.16, 0), .12, 1.0, 2.15, kind="hole", reveal=.18, sill=False), at_with(kept, (-.77, 0), 1.0, 1.55, 1.25, cols=2, **DF), at_with(kept, (3.07, 0), 1.0, 1.55, 1.25, cols=2, **DF), at((-4.18, 0), 3.4, .78, 1.3, cols=2, **DF)]
    fw = shell(h, [main, peak], [], ops, [(.62, "vh_stone", BLU)], ring=front, skip=[(-9.73, 2), (0, D), (X, 2)])
    side = shell(h, [main], [], [at((-9.73, 1.6), 1.1, .55, .95, **DF), at((-9.74, 3.4), 1.1, .55, .95, **DF)], [(.3, "vh_stone", BLU)], mesh="vh_brick2", ring=front, skip=[(0, 0), (0, D), (X, 2)])
    shell(h, [main], [], [], [], ring=front, skip=[(0, 0), (0, D), (-9.73, 2)], bottoms=[((X, 2), 2.9)])
    annex(h, [(X, 0), (9.71, 0), (9.7, D), (X, D)], 3.3, skip=[(X, 2), (6, D)], bands=[(.62, "vh_stone", BLU)], coping="#8d9093", ops=[at((9.7, 2.6), 1.0, 1.4, 1.2, cols=2, **DF)])
    b_ring = [(-10.9, D), (-3.5, D), (-3.5, 11.21), (-11.24, 12.88)]
    bw = shell(h, [barn], [], [at((-11.1, 9.3), .06, 2.7, 2.3, kind="hole", reveal=.2, sill=False), at((-10.95, 6.3), 1.1, .85, 1.0, cols=2, **WF), at((-7.4, 12.05), .95, 1.4, 1.0, cols=2, **WF)], [], mesh="vh_brick2", ring=b_ring, skip=[(-7, D), (-3.5, 8)])
    draw_roofs(h, [main, peak])
    draw_roofs(h, [barn])
    low = [(-3.5, D), (7.05, D), (7.11, 6.71), (1.64, 6.96), (1.66, 8.44), (1.86, 8.41), (2.17, 9.98), (-3.5, 11.21)]
    annex(h, low, 2.8, skip=[(0, D), (-3.5, 8)], ops=[at((1.9, 7.7), .95, .8, 1.1, **WF), at((4.4, 6.83), .05, 2.4, 2.1, cols=2, sill=False, **WF), at((-.7, 10.6), .05, 2.4, 2.1, cols=2, sill=False, **WF)])
    h.wall((-3.5, D), (-3.5, 11.21), [(0, 2.8), (3.9, 5.5), (6.26, 4.1)], (), mesh="vh_brick2", bottom=2.7, out=(1, 0))
    f, s, b = Face(h, front, fw, (-2, 0)), Face(h, front, side, (-9.73, 2)), Face(h, b_ring, bw, (-11.1, 9))
    for p, o in kept:  # black bricks round each opening
        u, w = p[0], o.w
        for a, c, y0, y1 in ((u - w / 2 - .2, u - w / 2, .8, 2.45), (u + w / 2, u + w / 2 + .2, .8, 2.45), (u - w / 2, u + w / 2, 2.25, 2.45), (u - w / 2, u + w / 2, .8, 1.0)):
            f.box("vh_stone", a, c, y0, y1, -.025, 0, BLK)
        curtain(h, f.w[0], f.w[1], o, .5, "#cfcdc6")
    for a, c, y0, y1 in ((-4.86, -4.66, .1, 2.47), (-3.66, -3.46, .1, 2.47), (-4.66, -3.66, 2.27, 2.47), (-4.77, -4.57, 3.2, 4.9), (-3.79, -3.59, 3.2, 4.9), (-4.57, -3.79, 4.7, 4.9), (-4.57, -3.79, 3.24, 3.4)):
        f.box("vh_stone", a, c, y0, y1, -.025, 0, BLK)
    leaf(h, *f.w, *f.span(-4.66, -3.66), .12, 2.27, "#6a2523", .18)
    for x in (-4.54, -4.12):
        for y0, y1 in ((.3, 1.0), (1.15, 2.1)):
            f.box("vh_frames_small", x, x + .34, y0, y1, .12, .135, "#7d3230")
    f.box("vh_metal_small", -3.8, -3.76, 1.1, 1.24, .08, .135, "#c9b26a")
    f.box("vh_stone", -4.95, -3.37, h.foot, .12, -.45, 0, "#5f6468")
    lamp(h, *f.w, f.S(-5.35), 1.9)
    s.headers("#8a4836", (1.6, .55, 2.05), (3.4, .55, 2.05))
    a, c = b.span(7.95, 10.65)
    b.box("vh_clad", 7.95, 10.65, .06, 2.36, .17, .2)
    h.wbox(*b.w, "vh_trim", a, c, .06, 2.36, .125, .17, "#29292a")
    for i in range(1, 14):
        h.wbox(*b.w, "vh_frames_small", a + 2.7 * i / 14 - .008, a + 2.7 * i / 14 + .008, .08, 2.34, .118, .125, "#141415")
    b.box("vh_trim", 7.65, 10.95, 2.36, 2.56, -.03, 0, "#5b4640")
    b.headers("#8a4836", (6.3, .85, 2.1))
    h.gutter((-9.8, -.28, ES - .5), (C - 1.95, -.28, ES - .5), (0, -1, 0), "#a3a8ab", down=[(-9.5, -.06, h.ground(-9.5, 0))])
    h.gutter((C + 1.95, -.28, ES - .5), (X, -.28, ES - .5), (0, -1, 0), "#a3a8ab", down=[(4.95, -.06, h.ground(4.95, 0))])
    for u in (-8.9, 2.0):
        h.chimney(u, D / 2, .5, .6, 5.5, 6.75, "vh_brick2", cap="#6d675f")
    h.pave([(-9.6, -.95), (9.7, -.95), (9.7, -.02), (-9.6, -.02)], mesh="vh_gravel")
    rail_fence(h, (-9.4, -.85), (-5.2, -.85), .55)
    rail_fence(h, (-3.1, -.85), (5.1, -.85), .55)
    h.export(gone(h, [(-10.2, -1.0), (9.9, -1.0), (9.9, 0), (-10.2, 0)]))


# ======================================================================================================================
# 169. x -341, z -891: a modern gable of mottled beige brick: the windows at its sides slope with the roof, a three-sided brick
# pier runs up the middle under a lead cap, small squares of bluestone sit in the brick; a dark garage door.
def slant_windows():
    h = Snapped("vh_slant_windows", [-338.2, -900.15], ([-343.69, -881.67], [-336.63, -882.24]), 0, {
        "vh_brick": brick("#c9b391", 1.0), "vh_roof": tiles("#97614c"), "vh_paving": PAVERS, "vh_hedge": HEDGE, "vh_shrub_small": {"texture": "hedge", "tint": "#6d8444"}, **MATS})
    replaces_all(h, [-336.648, -882.427])
    U, ES, K, DB, DK, LEAD = 3.54, 4.66, .9, 17.85, "#2e2a28", "#4a4e53"
    main = along_d(-U, U, 0, DB, ES, K, over=.5, verge=.45, under="#4a3f39", edge="#40352f", board=.18)
    ring = [(-U, 0), (U, 0), (3.42, DB), (-U, DB)]
    FR = dict(frame=DK, reveal=.14)
    kept = []
    ops = [at((-1.8, 0), .04, 2.3, 2.15, kind="hole", reveal=.18, sill=False), *[at((s * 1.05, 0), 3.52, .74, 1.38, **FR) for s in (-1, 1)], *[at((s * 2.44, 0), 3.52, .78, 1.34, **FR) for s in (-1, 1)],
           at((U, 3.4), .06, 1.0, 2.2, kind="door", panels="glass", door=DK, sill=False), at_with(kept, (U, 6.6), .9, 1.8, 1.3, cols=2, **FR), at((3.45, 11.5), .06, 2.8, 2.2, cols=3, sill=False, **FR), at((-U, 6), 1.6, 1.4, .8, cols=2, **FR), at((-U, 11), .95, 1.6, 1.2, cols=2, **FR), at((-1.5, DB), 3.6, 1.2, 1.3, cols=2, **FR), at((1.4, DB), 3.6, 1.2, 1.3, cols=2, **FR), at((2.6, DB), .06, 1.0, 2.1, kind="door", panels="glass", door=DK, sill=False)]
    walls = shell(h, [main], [], ops, [(.14, "vh_stone", "#6f6a64")], ring=ring)
    draw_roofs(h, [main])
    f, r = Face(h, ring, walls, (1, 0)), Face(h, ring, walls, (3.5, 6))
    for s in (-1, 1):
        slant_window(h, f, s * 2.44, .78, 3.52, 4.16, 4.86, 1 if s < 0 else -1, DK)
        for u, w in ((s * 1.05, .74), (s * 2.44, .78)):
            f.box("vh_stone", u - w / 2 - .04, u + w / 2 + .04, 3.43, 3.52, -.06, 0, "#5f6468")
    planks(h, *f.w, *f.span(-2.95, -.65), .04, 2.19, "#3f2d25", "#271b16", .18, step=.23, leaves=1)
    f.box("vh_stone", -3.0, -.6, 2.19, 2.33, -.02, 0, "#5f6468")
    for u, y in ((-.78, 5.62), (0, 5.62), (.78, 5.62), (0, 4.8), (0, 3.98), (0, 6.44)):
        f.box("vh_stone", u - .14, u + .14, y - .14, y + .14, -.025, 0, "#5f6468")
    # The three-sided pier and its cap.
    T, tip = 2.95, (0, -.72)
    for a in (-.68, .68):
        n = (math.copysign(.72, a), -.68, 0)
        h.poly("vh_brick", [(a, 0, h.foot), (*tip, h.foot), (*tip, T), (a, 0, T)], n)
        h.poly("vh_trim", [(a * 1.08, .0, T), (0, -.8, T), (0, -.8, T - .1), (a * 1.08, .0, T - .1)], n, LEAD)
        h.poly("vh_trim", [(a * 1.08, .0, T), (0, -.8, T), (0, 0, T + .55)], (n[0], n[1], 1.2), LEAD)
    lamp(h, *f.w, f.S(2.2), 1.9)
    curtain(h, r.w[0], r.w[1], kept[0][1], .5, "#c9c7c0")
    for u in (-U - .5, U + .5):
        h.gutter((u, -.4, ES - .5 * K - .16), (u, DB + .4, ES - .5 * K - .16), (math.copysign(1, u), 0, 0), "#7f8487", down=[(math.copysign(U + .06, u), .35, h.ground(u, .3))])
    solar(h, main.planes[1], .9, 3.5, 2.2, 8.7, 2, 6)
    h.chimney(-.6, 12.4, .7, .9, 6.6, 8.9, "vh_brick", cap="#5f6468")
    annex(h, [(-U, DB), (1.61, DB), (1.61, 21.32), (-U, 21.32)], 2.6, skip=[(-1, DB)], ops=[at((-1, 21.32), .05, 2.6, 2.15, cols=2, sill=False, **FR), at((1.61, 19.6), .95, 1.4, 1.2, cols=2, **FR)], coping="#5f6468")
    drive = [(-3.4, -5.2), (-.5, -5.2), (-.5, -.02), (-3.4, -.02)]
    h.pave(drive)
    h.pave([(3.6, -3.4), (4.9, -3.4), (4.9, 12.5), (3.6, 12.5)])
    h.pave([(-.6, -2.4), (4.9, -2.4), (4.9, -.75), (-.6, -.75)])
    g0 = min(h.ground(.6, -3.9), h.ground(4.2, -3.9))
    h.box("vh_brick", 1.6, 4.1, -4.0, -3.78, g0 - .3, g0 + .75)
    h.box("vh_stone", 1.56, 4.14, -4.05, -3.73, g0 + .75, g0 + .83, "#3d3f42", bottom=True)
    h.block("nb_brown", [(1.6, -4.0), (4.1, -4.0), (4.1, -3.78), (1.6, -3.78)], g0 - .3, g0 + .83)
    h.box("vh_brick", 4.1, 4.6, -4.14, -3.64, g0 - .3, g0 + 1.25)
    h.box("vh_stone", 4.04, 4.66, -4.2, -3.58, g0 + 1.25, g0 + 1.35, "#3d3f42", bottom=True)
    h.block("nb_brown", [(4.1, -4.14), (4.6, -4.14), (4.6, -3.64), (4.1, -3.64)], g0 - .3, g0 + 1.35)
    for i, (u, d) in enumerate(((1.9, -3.2), (2.7, -3.1), (3.5, -3.2))):
        lumpy(h, "vh_shrub_small", u, d, h.ground(u, d) + .3, (.5, .4, .42), i)
    h.export(gone(h, [(-3.7, -5.4), (-.2, -5.4), (5.0, -4.4), (5.0, 12.5), (3.5, 12.5), (3.5, 0), (-3.6, 0)]))


# ======================================================================================================================
# 170. x -360, z -886: a wide low villa of beige-brown brick under a dark hipped roof with two hipped dormers: arched windows
# between dark louvred shutters, an arched door in a pale stone frame up a few steps, a white rail along its lawn.
def louvre_villa():
    h = Snapped("vh_louvre_villa", [-354.2, -893.55], ([-369.33, -878.12], [-356.29, -880.42]), 0, {
        "vh_brick": brick("#a98d72"), "vh_roof": tiles("#43464a", .6), "vh_paving": PAVERS, "vh_hedge": HEDGE, **MATS})
    replaces_all(h, [-352.41, -892.6])
    ES, K, DK, STO, X0, X1 = 2.75, .645, "#33261f", "#cfc7b4", -6.7, 12.65
    main = hipped(X0, X1, -.85, 11.3, ES - .45 * K, K, over=.45, under="#d9d4c6", edge="#4a4340", board=.2)
    ring = [(-6.8, 10.96), (-6.62, 0), (6.62, 0), (6.65, -.85), (12.73, -.75), (12.56, 11.3), (10.99, 11.3), (4.16, 11.2)]
    FR = dict(frame=DK, reveal=.16)
    kept = []
    arch = dict(cols=2, transom=.62, **FR)
    ops = [at((-5.0, 0), .05, 2.2, 2.15, kind="hole", reveal=.22, sill=False), at_with(kept, (-1.55, 0), .8, 1.12, 1.45, **arch), at_with(kept, (1.2, 0), .8, 1.18, 1.45, **arch), at((4.55, 0), .32, 1.15, 2.2, kind="hole", reveal=.24, sill=False), at_with(kept, (9.7, -.8), .8, 1.7, 1.45, cols=3, transom=.62, **FR),
           at((12.7, 3.4), .85, 1.5, 1.35, cols=2, **FR), at((12.6, 8), .85, 1.5, 1.35, cols=2, **FR), at((-6.65, 3.2), .95, 1.2, 1.2, cols=2, **FR), at((-6.75, 8), .06, .95, 2.1, kind="door", panels="glass", door=DK, sill=False), at((-2.8, 11.03), .85, 1.8, 1.35, cols=2, **FR), at((1.6, 11.1), .05, 3.0, 2.2, cols=3, sill=False, **FR), at((7.5, 11.25), .05, 4.0, 2.2, cols=4, sill=False, **FR)]
    walls = shell(h, [main], [], ops, [(.34, "vh_brick", None)], ring=ring)
    draw_roofs(h, [main])
    f, g = Face(h, ring, walls, (0, 0)), Face(h, ring, walls, (9, -.8))
    a, b = f.span(-6.1, -3.9)
    planks(h, *f.w, a, b, .05, 2.2, DK, "#1f1713", .22, step=.22, leaves=2)
    arch_head(h, *f.w, a, b, 1.75, .45, .17, "vh_brick", ring=.24, color="#8d745d", steps=12)
    for p, o in kept:
        q = f if p[0] < 6 else g
        a, b = q.span(p[0] - o.w / 2, p[0] + o.w / 2)
        arch_head(h, *q.w, a, b, 1.99, .26, .085, "vh_brick", ring=.22, color="#8d745d")
        louvres(h, q.w, o, .5, "#3f2d25", "#5b4538")
        q.box("vh_stone", p[0] - o.w / 2 - .08, p[0] + o.w / 2 + .08, .7, .8, -.07, 0, STO)
        curtain(h, q.w[0], q.w[1], o, .5, "#cfcabd")
    oval(h, *f.w, f.S(2.95), 1.62, .24, .4, DK)
    # The door in its frame of pale stone, up a wide flight of steps.
    a, b = f.span(3.975, 5.125)
    planks(h, *f.w, a, b, .32, 2.52, "#4a3529", "#2c1f18", .24, step=.19, leaves=1)
    f.box("vh_glass", 4.32, 4.78, 1.45, 2.15, .18, .197)
    arch_head(h, *f.w, a, b, 2.0, .52, .19, "vh_stone", ring=.3, color=STO, steps=12)
    for u in (3.82, 5.28):
        f.box("vh_stone", u - .155, u + .155, .2, 2.0, -.06, 0, STO)
        f.box("vh_stone", u - .2, u + .2, 1.95, 2.08, -.09, 0, STO)
    f.box("vh_stone", 4.42, 4.68, 2.5, 2.62, -.09, 0, STO)
    stoop(h, 3.3, 5.8, 1.5, .32, 3, STO)
    for u in (3.35, 5.75):
        lamp(h, *f.w, f.S(u), 1.75)
    inv = lambda y: (y - ES) / K - .85 + .0  # noqa: E731
    for u in (1.25, 7.6):
        hip_dormer(h, u, 1.7, .75, 3.7, 4.72, .75, inv, "#4a4340", "#2c211b")
    m = (X1 - X0 + .9) / 2 - (12.15 + .9) / 2
    top = main.height((X0 + X1) / 2, 5.22)
    for u in ((X0 + X1) / 2 - m, (X0 + X1) / 2 + m):
        finial(h, u, 5.22, top)
    h.chimney(6.1, 6.2, .75, 1.0, 5.4, 7.7, "vh_brick", cap="#6d675f")
    e = ES - .45 * K - .15
    h.gutter((X0 - .45, -1.3, e), (X1 + .45, -1.3, e), (0, -1, 0), DK)
    for u, d in ((-6.4, -.07), (6.4, -.07), (12.4, -.86)):
        h.box("vh_frames_small", u - .045, u + .045, d - .045, d + .045, h.ground(u, d), e, DK)
        h.seg("vh_frames_small", (u, -1.3), (u, d), .07, e - .06, e + .01, DK, bottom=True)
    drive, path = [(-6.5, -23.4), (-3.4, -23.4), (-3.6, -.02), (-6.4, -.02)], [(-3.55, -3.4), (6.0, -3.4), (6.0, -1.52), (-3.55, -1.52)]
    h.pave(drive)
    h.pave(path)
    rail_fence(h, (-3.0, -21.6), (11.6, -15.4), .75, step=2.2)
    for i, (u, d, r) in enumerate(((-2.6, -.7, .4), (0, -.7, .45), (2.4, -.7, .4), (7.4, -1.6, .45), (11.8, -1.6, .45))):
        ball(h, u, d, r, i)
    h.export(gone(h, [(-6.7, -23.6), (-3.2, -23.6), (-3.2, -3.6), (12.9, -3.6), (12.9, -.9), (6.6, -.9), (6.6, 0), (-6.7, 0)], [(-3.1, -22.2), (11.9, -16.0), (11.5, -14.9), (-3.1, -21.0)]))


HOUSES = {"vh_white_stack": white_stack, "vh_lattice_wall": lattice_wall, "vh_garage_arch": garage_arch, "vh_arch_porch": arch_porch, "vh_dark_panels": dark_panels, "vh_plaster_red": plaster_red, "vh_cream_mixed": cream_mixed,
          "vh_flat_twins": flat_twins, "vh_box_parterre": box_parterre, "vh_red_peaks": red_peaks, "vh_corner_cottage": corner_cottage, "vh_slant_windows": slant_windows, "vh_louvre_villa": louvre_villa}
if __name__ == "__main__":
    for _name, _build in HOUSES.items():
        if not ONLY or _name in ONLY:
            _build()
