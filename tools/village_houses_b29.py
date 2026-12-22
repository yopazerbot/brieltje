"""Hand-made houses among the generated ones, package B29: fifteen houses round the junction at Oud-Smetlede.

  blender -b -P tools/village_houses_b29.py -- web/public/models [vh_niche_gable ...]

writes web/public/models/<name>.glb for each house, or for the ones named, with the toolkit (village_houses_kit.py) and
the helpers of village_houses_b28.py. A house is named by its spot in the model's metres, never by an address.

Each stands on its plan from the open data; its kind, colours and main openings were compared by eye with public street
pictures of August 2026, in which none of them is blurred. Where the data is older than a house, the pictures win. The
sides and backs that no picture shows are ours: openings of their kind, not a portrait. Nothing personal is modelled (no
number, name, letterbox, charger, vehicle or plate).
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from village_houses_b28 import *  # noqa: E402,F403  (the toolkit and the helpers; its own houses are not built)

BLACK, WHITE, ZINC = "#24272a", "#eceae4", "#8b9094"


# ======================================================================================================================
# Helpers of this package.
def brick(tint, scale=.9, texture="nb_brick"):
    return {"texture": texture, "tint": tint, "normalScale": scale}


def tiles(tint, scale=.7):
    return {"texture": "roof_tiles", "tint": tint, "normalScale": scale}


def render(tint):
    return {"texture": "plaster", "tint": tint, "normalScale": .6}


class Face:
    """A wall by a plan point on it, measured in the plan's own u (or d, on a side wall) instead of along the wall."""

    def __init__(self, h, ring, walls, p):
        (self.W, self.N, self.T), s = spot(ring, walls, p)
        k = 0 if abs(self.T[0]) > abs(self.T[1]) else 1
        self.S = lambda q: s + (q - p[k]) * (1 if self.T[k] > 0 else -1)
        self.h, self.w = h, (self.W, self.N, self.T)

    def box(self, mesh, a, b, y0, y1, d0, d1, color=None):
        self.h.wbox(*self.w, mesh, *sorted((self.S(a), self.S(b))), y0, y1, d0, d1, color)

    def span(self, a, b):
        return sorted((self.S(a), self.S(b)))

    def headers(self, color, *openings, tall=.2):
        for q, w, y in openings:
            header(self.h, *self.w, self.S(q), w, y, color, tall)

    def beams(self, color, *openings, tall=.17, over=.2):
        """A timber or steel lintel, longer than its opening."""
        for q, w, y in openings:
            self.box("vh_trim", q - w / 2 - over, q + w / 2 + over, y, y + tall, -.03, 0, color)

    def slats(self, a, b, y0, y1, shades, proud=.05, step=.085):
        """Level timber slats, each a shade apart."""
        n = max(1, round((y1 - y0) / step))
        for i in range(n):
            y = y0 + (y1 - y0) * i / n
            self.box("vh_trim", a, b, y + .008, y + (y1 - y0) / n - .004, -proud, -proud + .02, shades[self.h.rng.randrange(len(shades))])

    def slatted(self, a, b, y0, y1, d0, d1, mesh="vh_clad"):
        """Upright boards or ribs: the game's slat texture, which stays calm far off where thin strips would shimmer."""
        self.box(mesh, a, b, y0, y1, d0, d1)


def along_u(u0, u1, d0, d1, y, k, over=.2, verge=.08, **kw):
    """A gable roof with its ridge along the front: eaves at height y over the walls at d0 and d1."""
    e = y - k * over
    return Roof([(u0 - verge, d0 - over), (u1 + verge, d0 - over), (u1 + verge, d1 + over), (u0 - verge, d1 + over)],  # noqa: F405
                [eave((0, d0 - over), (0, 1), e, k), eave((0, d1 + over), (0, -1), e, k)], **kw)  # noqa: F405


def along_d(u0, u1, d0, d1, y, k, over=.12, verge=.06, **kw):
    """A gable roof with its ridge from front to back: the gable faces the street."""
    e = y - k * over
    return Roof([(u0 - over, d0 - verge), (u1 + over, d0 - verge), (u1 + over, d1 + verge), (u0 - over, d1 + verge)],  # noqa: F405
                [eave((u0 - over, 0), (1, 0), e, k), eave((u1 + over, 0), (-1, 0), e, k)], **kw)  # noqa: F405


def eaves_gutters(h, u0, u1, d0, d1, y, k, color, over=.2, down=(), back=()):
    """Gutters under both eaves of an `along_u` roof, and downpipes at the walls."""
    e = y - k * over - .16
    h.gutter((u0, d0 - over, e), (u1, d0 - over, e), (0, -1, 0), color, down=[(u, d0 - .06, h.ground(u, d0)) for u in down])
    h.gutter((u0, d1 + over, e), (u1, d1 + over, e), (0, 1, 0), color, down=[(u, d1 + .06, y0) for u, y0 in back])


def oval(h, W, N, T, s, y, rx, ry, frame):
    """An upright oval window: a course of bricks round it, a dark frame, dark glass."""
    k = 20
    P = lambda e, i, d: W(s + (rx + e) * math.cos(math.tau * i / k), y + (ry + e) * math.sin(math.tau * i / k), d)  # noqa: F405
    for i in range(k):
        a = math.tau * (i + .5) / k  # noqa: F405
        out = tuple(T[q] * math.cos(a) + (0, 0, 1)[q] * math.sin(a) for q in range(3))  # noqa: F405
        h.poly("vh_brick", [P(0, i, -.03), P(0, i + 1, -.03), P(.13, i + 1, -.03), P(.13, i, -.03)], N)
        h.poly("vh_brick", [P(.13, i, -.03), P(.13, i + 1, -.03), P(.13, i + 1, 0), P(.13, i, 0)], out)
        h.poly("vh_frames_small", [P(-.05, i, -.014), P(-.05, i + 1, -.014), P(0, i + 1, -.014), P(0, i, -.014)], N, frame)
    h.poly("vh_glass", [P(-.05, i, -.009) for i in range(k)], N)


def blind(h, W, N, o, part, color="#e9e8e3"):
    """A roller blind let down over the upper `part` of a window, close to the glass."""
    s0, s1, r = o.s - o.w / 2 + .03, o.s + o.w / 2 - .03, o.reveal - .02
    h.poly("vh_trim", [W(s0, o.y + o.h * (1 - part), r), W(s1, o.y + o.h * (1 - part), r), W(s1, o.y + o.h, r), W(s0, o.y + o.h, r)], N, color)


def at_with(keep, p, y, w, hh, **kw):
    """`at`, and the opening made is put in the list `keep` with its plan point."""
    def make(s, L):
        o = op(s, y, w, hh, **kw)
        keep.append((p, o))
        return o
    return (p, make)


def pot(h, u, d, r, tall, color, crown, seed):
    g = h.ground(u, d)
    h.box("vh_stone", u - r, u + r, d - r, d + r, g, g + tall, color)
    h.rod("vh_frames_small", (u, d, g + tall - .02), (u, d, g + tall + .4), .025, 5, "#5c4c3c")
    clipped(h, "vh_hedge", u, d, g + tall + .4 + crown * .7, (crown, crown, crown * .8), seed)


HEDGE = {"texture": "hedge", "tint": "#6d8444"}
RIBS = {"texture": "cladding", "tint": "#2a2c2f", "stretch": (3, 1), "normalScale": .8}


# ======================================================================================================================
# 105. x 736, z 594: an old barn-like house with its gable on the pavement: orange-brown brick over a grey rendered foot,
# four windows under black timber beams, a small three-cornered niche, a chimney on the gable's tip; an iron gate beside it.
def niche_gable():
    h = Snapped("vh_niche_gable", [730.48, 590.31], ([730.48, 590.31], [732.62, 599.04]), 0, {  # noqa: F405
        "vh_brick": brick("#cf9268"), "vh_roof": tiles("#a0695a"), **MATS})
    U, DB, ES, K = 4.49, 10.49, 4.12, 1.03
    main = along_d(-U, U, 0, DB, ES, K, under="#6b5a4c", edge="#5a4238", board=.12)
    low = along_d(-4.06, 2.75, DB - .3, 15.2, 3.3, .5, under="#6b5a4c", edge="#5a4238", board=.12)
    body = [(-U, 0), (U, 0), (U, DB), (-U, DB)]
    FR = dict(frame=BLACK, reveal=.14)
    ops = [at((-2.33, 0), 3.95, .82, .95, **FR), at((1.84, 0), 3.95, .78, .95, **FR), at((-.3, 0), 1.02, 1.22, 1.62, **FR), at((3.34, 0), 1.02, 1.14, 1.62, **FR),
           at((-U, 2.2), 1.0, 1.2, 1.3, cols=2, **FR), at((-U, 5.0), .05, 1.05, 2.2, kind="door", panels="glass", door="#4a3a30", sill=False), at((-U, 7.8), 1.0, 1.2, 1.3, cols=2, **FR),
           at((U, 6.5), 1.6, .8, .8, **FR), at((3.4, DB), 1.0, 1.0, 1.2, **FR), at((0, DB), 5.6, 1.0, 1.1, cols=2, **FR)]
    walls = shell(h, [main], [], ops, [(.95, "vh_stone", "#a5a39d")], ring=body)
    back = [(-4.06, DB), (2.75, DB), (2.78, 15.2), (-4.02, 15.24)]
    shell(h, [low], [], [at((-.6, 15.2), .05, 2.4, 2.3, kind="garage", door="#5b4a3e", sill=False), at((-4.0, 12.8), 1.1, 1.1, 1.0, cols=2, **FR)], [], ring=back, skip=[(-.6, DB)])
    draw_roofs(h, [main, low])  # noqa: F405
    f = Face(h, body, walls, (0, 0))
    f.beams("#2d2825", (-2.33, .82, 4.9), (1.84, .78, 4.9), (-.3, 1.22, 2.64), (3.34, 1.14, 2.64))
    for u, w, y in ((-2.33, .82, 3.95), (1.84, .78, 3.95), (-.3, 1.22, 1.02), (3.34, 1.14, 1.02)):
        f.box("vh_brick", u - w / 2 - .08, u + w / 2 + .08, y - .1, y, -.05, 0, "#b9805f")
    c = f.S(.09)
    plate(h, *f.w, "vh_brick", [(c - .24, 5.42), (c + .24, 5.42), (c, 6.16)], -.03, 0, "#a87052")
    plate(h, *f.w, "vh_stone", [(c - .17, 5.47), (c + .17, 5.47), (c, 6.02)], -.036, 0, "#d3cdbf")
    f.box("vh_frames_small", -2.27, -2.07, .55, .72, -.01, 0, BLACK)
    for u, y in ((-2.75, 5.35), (2.75, 5.35), (-1.35, 6.75), (1.35, 6.75)):  # the dark ends of the ties
        f.box("vh_frames_small", u - .02, u + .02, y, y + .42, -.02, 0, "#3b322d")
    top = ES + K * U
    h.chimney(0, .34, .52, .52, top - .7, top + .75, "vh_brick")
    # The iron gate at its left, on a brick pier.
    g = h.ground(-4.85, .15)
    h.box("vh_brick", -5.12, -4.58, -.1, .38, g - .2, g + 1.95)
    h.box("vh_stone", -5.16, -4.54, -.14, .42, g + 1.95, g + 2.02, "#8b8983")
    h.block("nb_red", [(-5.12, -.1), (-4.49, -.1), (-4.49, .38), (-5.12, .38)], g - .2, g + 2)
    railing(h, (-5.14, .14), (-8.4, .14), 1.8)
    h.export()


# ======================================================================================================================
# 106. x 737, z 604: beside it a village house of two storeys in dark red-brown brick, a broad white cornice, white
# windows under courses on end of darker brick, a grey front door; a chimney on each gable.
def three_bay():
    h = Snapped("vh_three_bay", [732.75, 600.25], ([732.75, 600.25], [734.51, 607.89]), 0, {  # noqa: F405
        "vh_brick": brick("#96574a"), "vh_roof": tiles("#94705e"), **MATS})
    UL, UR, DB, ES, K = -3.92, 3.92, 7.3, 5.4, .62
    main = along_u(UL, UR, 0, DB, ES, K, over=.3, under=WHITE, edge="#7d4a3b", board=.12)
    body = [(UL, 0), (UR, 0), (UR, DB), (UL, DB)]
    W_ = dict(frame="#e8e6df", reveal=.13)
    ops = [at((-2.17, 0), 3.52, 1.62, 1.22, cols=3, **W_), at((.02, 0), 3.52, .84, 1.22, cols=2, **W_), at((2.2, 0), 3.52, 1.68, 1.22, cols=3, **W_),
           at((-2.17, 0), .92, 1.68, 1.45, **W_), at((2.2, 0), .92, 1.72, 1.45, **W_), at((.02, 0), .1, .98, 2.28, kind="hole", reveal=.3, sill=False),
           at((UR, 3.6), 5.4, .7, .9, cols=1, **W_), at((-2.3, DB), 3.6, 1.1, 1.2, cols=2, **W_), at((2.2, DB), 3.6, 1.1, 1.2, cols=2, **W_), at((2.4, DB), .9, 1.3, 1.3, cols=2, **W_)]
    walls = shell(h, [main], [], ops, [(.3, "vh_stone", "#4b413d")], ring=body)
    back = [(-3.96, DB), (.6, DB), (.57, 9.76), (-4.02, 9.77)]
    annex(h, back, 2.75, ops=[at((-1.0, 9.76), .05, .95, 2.05, kind="door", panels="glass", door="#d5d3cc", sill=False), at((-2.9, 9.76), 1.0, 1.0, 1.0, cols=2, **W_)], skip=[(-1.7, DB)])
    draw_roofs(h, [main])  # noqa: F405
    f = Face(h, body, walls, (0, 0))
    f.headers("#7f3c31", (-2.17, 1.62, 4.74), (.02, .84, 4.74), (2.2, 1.68, 4.74), (-2.17, 1.68, 2.37), (2.2, 1.72, 2.37), (.02, 1.02, 2.38))
    f.box("vh_trim", UL - .1, UR + .1, ES - .42, ES - .1, -.34, 0, WHITE)
    f.box("vh_trim", UL - .12, UR + .12, ES - .14, ES - .06, -.4, 0, "#dad8d1")
    leaf(h, *f.w, *f.span(-.47, .51), .1, 2.38, "#7f8990", .3)
    f.box("vh_frames_small", .4, .43, .95, 1.35, .2, .255, "#3c3f42")
    f.box("vh_stone", -.6, .64, h.foot, .1, -.3, .3, BLUESTONE)
    h.rod("vh_metal_small", (UL + .1, -.07, h.ground(UL, 0)), (UL + .1, -.07, ES - .4), .045, 7, "#c9c8c4")
    RY = ES + K * DB / 2
    for u in (UL + .32, UR - .32):
        h.chimney(u, DB / 2, .56, .62, RY - .6, RY + .72, "vh_brick")
    h.export()


# ======================================================================================================================
# 107. x 738, z 614: a small old barn with its gable on the pavement: weathered grey-brown render over a red-brown painted
# foot, a pair of dark boarded doors under one long beam.
def grey_barn():
    h = Snapped("vh_grey_barn", [751.2, 612.34], ([734.79, 610.78], [736.38, 616.48]), 0, {  # noqa: F405
        "vh_brick": render("#857c6e"), "vh_roof": tiles("#96685a"), **MATS})
    U, ES, K = 2.96, 3.62, .95
    main = along_d(-U, U, 0, 10.45, ES, K, under="#6b5a4c", edge="#7d7568", board=.1)
    body = [(-U, 0), (U, 0), (U, 10.45), (-U, 10.45)]
    walls = shell(h, [main], [], [at((-.73, 0), .06, 2.3, 2.16, kind="hole", reveal=.16, sill=False), at((U, 4.0), 1.5, .7, .6, frame="#5a4a40"), at((-U, 6.0), 1.5, .7, .6, frame="#5a4a40")],
                  [(.45, "vh_stone", "#5e443c")], ring=body)
    back = [(-U, 10.45), (U, 10.45), (2.95, 15.39), (-U, 15.58)]
    annex(h, back, 2.7, ops=[at((0, 15.4), .05, 2.2, 2.1, kind="garage", door="#5a4a42", sill=False)], skip=[(0, 10.45)])
    draw_roofs(h, [main])  # noqa: F405
    f = Face(h, body, walls, (0, 0))
    planks(h, *f.w, *f.span(-1.88, .42), .06, 2.22, "#49332f", "#33221f", .16, step=.13)
    f.beams("#332b27", (-.73, 2.3, 2.24), tall=.22, over=.45)
    railing(h, (-5.3, .12), (-3.0, .12), 1.3, "#5a4d47", step=.1)
    h.export()


# ======================================================================================================================
# 108. x 727, z 473: a new house in an old style: pale mixed brick, black windows, a great round-arched timber door with an
# upright oval window beside it; its left gable stands free under orange-red tiles.
def timber_arch():
    h = Snapped("vh_timber_arch", [723.28, 471.95], ([723.28, 471.95], [731.15, 473.25]), 0, {  # noqa: F405
        "vh_brick": brick("#c39479"), "vh_roof": tiles("#a06f5c"), **MATS})
    UL, UR, DB, ES, K = -3.99, 3.99, 12.0, 6.8, .65
    main = along_u(UL, UR, 0, DB, ES, K, over=.12, under="#4a4038", edge="#6e4a3e", board=.1)
    body = [(UL, 0), (UR, 0), (UR, DB), (UL, DB)]
    FR = dict(frame=BLACK, reveal=.17, lintel=None)
    wood, line = "#66503c", "#46362a"
    ops = [at((u, 0), 4.27, w, 1.28, mun=(2, 2), **FR) for u, w in ((-2.59, 1.1), (-.71, 1.12), (1.62, 1.0))]
    ops += [at((-2.6, 0), .98, 1.2, 1.48, cols=2, **FR), at((-.7, 0), .98, 1.16, 1.48, cols=2, **FR), at((1.66, 0), .22, 1.76, 3.07, kind="hole", reveal=.26, sill=False),
            at((UL, 6.0), 7.4, .85, 1.05, **FR), at((UL, 5.3), 4.25, 1.5, 1.25, cols=2, **FR), at((UL, 6.0), 1.3, 1.7, 1.2, cols=2, **FR), at((UL, 9.6), 4.25, 1.0, 1.25, **FR)]
    ops += [at((u, DB), 4.1, 1.2, 1.35, cols=2, **FR) for u in (-2.4, .2, 2.7)] + [at((-2.3, DB), .08, 2.6, 2.2, cols=2, sill=False, **FR)]
    walls = shell(h, [main], [], ops, [], ring=body)
    back = [(-.44, DB), (4.0, DB), (4.0, 13.75), (-.42, 13.81)]
    annex(h, back, 2.9, ops=[at((1.8, 13.78), .08, 2.6, 2.2, cols=2, sill=False, **FR)], skip=[(1.8, DB)], coping="#3a3c3e")
    draw_roofs(h, [main])  # noqa: F405
    f = Face(h, body, walls, (0, 0))
    f.headers("#ab7a63", (-2.59, 1.1, 5.55), (-.71, 1.12, 5.55), (1.62, 1.0, 5.55), (-2.6, 1.2, 2.46), (-.7, 1.16, 2.46))
    a, b = f.span(.78, 2.54)
    planks(h, *f.w, a, b, .22, 3.29, wood, line, .26, step=.17)
    f.box("vh_frames_small", .78, 2.54, 2.36, 2.46, .2, .24, line)
    arch_head(h, *f.w, a, b, 2.41, .88, .26, "vh_brick", ring=.2, steps=14)
    f.box("vh_glass", 1.86, 2.2, 1.66, 2.0, .2, .212)
    f.box("vh_frames_small", 2.0, 2.06, 1.66, 2.0, .19, .2, line)
    f.box("vh_frames_small", 1.86, 2.2, 1.8, 1.86, .19, .2, line)
    oval(h, *f.w, f.S(3.23), 1.98, .24, .43, BLACK)
    lamp(h, *f.w, f.S(.22), 2.3)  # noqa: F405
    f.box("vh_stone", .5, 2.9, h.foot, .2, -.75, .26, "#8c8a85")
    f.box("vh_stone", .7, 2.7, h.foot, .06, -1.15, -.75, "#8c8a85")
    eaves_gutters(h, UL, UR, 0, DB, ES, K, ZINC, over=.12, down=[UL + .1], back=[(UL + .1, h.ground(UL, DB))])
    skylight(h, main.planes[0], -1.6, 2.6, .9, 1.3)
    skylight(h, main.planes[0], 1.4, 2.6, .9, 1.3)
    h.export({"clear": [world(h, [(-4, -3), (4, -3), (4, 0), (-4, 0)])]})


# ======================================================================================================================
# 109. x 735, z 467: joined to it a plain modern block of long dark grey bricks: one wide strip of windows with white blinds
# over a black ribbed garage door, a flat roof behind a black coping.
def dark_band():
    h = Snapped("vh_dark_band", [740.86, 459.82], ([731.15, 473.25], [738.47, 474.55]), 0, {  # noqa: F405
        "vh_brick": brick("#4d4947", 1.1), "vh_clad": RIBS, "vh_paving": {"texture": "pavers", "tint": "#a5a39d"}, **MATS})
    R, TOP = h.ring, 6.65
    FR = dict(frame=BLACK, reveal=.16)
    kept = []
    ops = [at_with(kept, (-.18, 0), 4.21, 5.5, 1.22, cols=2, **FR), at((-1.45, 0), .1, 3.0, 2.52, kind="hole", reveal=.18, sill=False),
           at((3.65, 4.0), .06, 1.05, 2.25, kind="door", panels="glass", door=BLACK, sill=False), at((3.65, 6.6), 1.0, 1.6, 1.3, cols=2, **FR), at((3.6, 5.0), 4.2, 1.2, 1.2, **FR), at((3.55, 10.5), 4.2, 2.0, 1.2, cols=2, **FR),
           at((-.2, 14.86), .06, 5.2, 2.4, cols=3, sill=False, **FR), at((-1.9, 14.86), 4.1, 1.8, 1.3, cols=2, **FR), at((1.7, 14.86), 4.1, 1.8, 1.3, cols=2, **FR)]
    walls = shell(h, [], [(R, TOP)], ops, [])
    flat_roof(h, R, TOP, coping="#26282a")
    f = Face(h, R, walls, (0, 0))
    for _, o in kept:
        blind(h, f.W, f.N, o, .97, "#b4b3b0")
    f.slatted(-2.95, .05, .1, 2.62, .12, .18)
    f.box("vh_frames_small", -.25, -.11, 4.21, 5.43, .02, .14, BLACK)
    for u in (2.95, 3.2):
        f.box("vh_metal_small", u - .05, u + .05, 1.62, 1.84, -.09, 0, "#1c1e20")
    for u, d in ((-2.8, 2.4), (-1.0, 3.0)):
        h.rod("vh_metal_small", (u, d, TOP - .05), (u, d, TOP + .5), .07, 7, "#2b2d30")
    h.pave([(-3.7, -1.6), (3.7, -1.6), (3.7, -.02), (-3.7, -.02)], mesh="vh_paving")
    h.export({"boxesGone": [world(h, [(-4, -3.2), (4, -3.2), (4, 0), (-4, 0)])]})


# ======================================================================================================================
# 110. x 717, z 520: two homes in one white rendered cube: the ground floor's left and right in upright boards of silvered
# wood with a tall dark pane in each, dark windows above; a thin white canopy on one post at the left.
def timber_cube():
    h = Snapped("vh_timber_cube", [709.7, 514.46], ([709.7, 514.46], [714.33, 525.35]), 0, {  # noqa: F405
        "vh_brick": render("#d8d5cd"), "vh_wood": {"texture": "cladding", "tint": "#e2f6ff", "stretch": (2, 1), "normalScale": .9}, "vh_hedge": HEDGE, **MATS})
    also_replaces(h, [712.0, 519.86])
    also_replaces(h, [714.23, 512.54])  # the plain carport of the data, under our canopy
    body, TOP = [(-5.92, 0), (5.92, 0), (5.91, 11.88), (-5.91, 11.88)], 6.55
    FR = dict(frame=BLACK, reveal=.18)
    ops = [at((-4.02, 0), 4.15, 1.6, 1.52, cols=2, **FR), at((-1.53, 0), 4.15, 1.0, 1.52, **FR), at((1.91, 0), 4.15, .6, 1.52, **FR), at((4.15, 0), 4.15, 1.56, 1.52, cols=2, **FR),
           at((-4.28, 0), .08, .98, 2.56, sill=False, **FR), at((4.45, 0), .08, .96, 2.56, sill=False, **FR)]
    for u in (-5.92, 5.92):
        ops += [at((u, 3.2), 4.4, .6, 1.3, **FR), at((u, 8.0), 4.4, 1.2, 1.2, **FR)]
    for u in (-2.95, 2.95):
        ops += [at((u, 11.88), .08, 4.4, 2.4, cols=3, sill=False, **FR), at((u - 1.3, 11.88), 4.1, 1.6, 1.5, cols=2, **FR), at((u + 1.4, 11.88), 4.1, 1.2, 1.5, **FR)]
    walls = shell(h, [], [(body, TOP)], ops, [(.1, "vh_stone", "#6d6e6e")], ring=body)
    flat_roof(h, body, TOP, coping="#2a2c2e")
    f = Face(h, body, walls, (0, 0))
    for a, b, g0, g1 in ((-5.92, -1.03, -4.77, -3.79), (1.14, 5.92, 3.97, 4.93)):
        f.slatted(a, g0, .1, 2.66, -.04, 0, "vh_wood")
        f.slatted(g1, b, .1, 2.66, -.04, 0, "vh_wood")
    for u in (-2.6, 2.7):  # the timber front doors, told by their grips
        f.box("vh_frames_small", u, u + .03, .9, 1.5, -.09, -.04, BLACK)
        f.box("vh_frames_small", u - .82, u - .81, .1, 2.4, -.046, -.03, "#3b3027")
        f.box("vh_stone", u - 1.1, u + .4, h.foot, .1, -.9, 0, "#a8a6a0")
    # The canopy over the drive at the left.
    CY = 3.0
    h.box("vh_trim", -8.95, -5.92, .02, 4.9, CY, CY + .36, "#e9e6de", bottom=True)
    h.box("vh_stone", -8.99, -5.92, -.02, 4.94, CY + .36, CY + .42, "#2a2c2e")
    for d in (.2, 4.7):
        g = h.ground(-8.75, d)
        h.box("vh_frames_small", -8.8, -8.7, d - .05, d + .05, g - .1, CY, "#b9b8b4")
        h.block("steel", [(-8.8, d - .05), (-8.7, d - .05), (-8.7, d + .05), (-8.8, d + .05)], g, CY)
    for u in (-5.0, -2.9 + .1):
        pot(h, u - .6, -1.5, .3, .45, "#3b3d40", .38, u)
    h.export({"boxesGone": [world(h, [(-6, -4), (6, -4), (6, 0), (-6, 0)])]})


# ======================================================================================================================
# 111. x 707, z 496: a pair of two storeys under one hipped roof of dark tiles with broad white eaves: the left half in brown
# brick with dark windows, the right in red with white ones and a pale front door behind a low white fence.
def red_pair():
    h = Snapped("vh_red_pair", [702.26, 498.96], ([699.41, 492.29], [705.19, 505.8]), 0, {  # noqa: F405
        "vh_brick": brick("#b05a45"), "vh_brick2": brick("#a2745d"), "vh_roof": tiles("#5c5754"), "vh_hedge": HEDGE, **MATS})
    also_replaces(h, [710.09, 487.73])
    U, UM, DB, ES, K, O = 7.35, -.09, 9.5, 6.2, .56, .62
    e = ES - .12
    main = Roof([(-U - O, -O), (U + O, -O), (U + O, DB + O), (-U - O, DB + O)],  # noqa: F405
                [eave((0, -O), (0, 1), e, K), eave((0, DB + O), (0, -1), e, K), eave((-U - O, 0), (1, 0), e, K), eave((U + O, 0), (-1, 0), e, K)], under=WHITE, edge=WHITE, board=.24)  # noqa: F405
    D, L = dict(frame="#4a3a33", reveal=.14), dict(frame="#e6e4de", reveal=.13)
    left = [(-U, 0), (UM, 0), (UM, DB), (-U, DB)]
    right = [(UM, 0), (U, 0), (U, DB), (UM, DB)]
    ol = [at((u, 0), 3.68, 1.28, 1.45, cols=2, **D) for u in (-5.85, -3.99, -1.49)] + [at((u, 0), .72, 1.26, 1.5, cols=2, **D) for u in (-5.83, -3.92)]
    ol += [at((-1.45, 0), .16, 1.2, 2.1, kind="hole", reveal=.5, sill=False), at((-U, 3.0), 3.7, 1.0, 1.3, **D), at((-U, 6.6), .9, 1.2, 1.3, cols=2, **D), at((-5.4, DB), 3.7, 1.2, 1.3, cols=2, **D), at((-2.2, DB), 3.7, 1.2, 1.3, cols=2, **D)]
    kept = []
    oR = [at((1.18, 0), 3.65, .92, 1.45, box=True, **L), at_with(kept, (4.6, 0), 3.6, 2.76, 1.5, cols=3, **L), at_with(kept, (4.62, 0), .5, 2.75, 1.72, cols=3, **L),
          at((1.26, 0), .04, 1.0, 2.14, kind="hole", reveal=.16, sill=False), at((U, 3.0), 3.7, 1.0, 1.3, **L), at((U, 6.6), .9, 1.2, 1.3, cols=2, **L), at((2.2, DB), 3.7, 1.2, 1.3, cols=2, **L), at((5.4, DB), 3.7, 1.2, 1.3, cols=2, **L)]
    wl = shell(h, [main], [], ol, [], mesh="vh_brick2", ring=left, skip=[(UM, 5)])
    wr = shell(h, [main], [], oR, [], ring=right, skip=[(UM, 5)])
    draw_roofs(h, [main])  # noqa: F405
    annex(h, [(-7.34, DB), (UM, DB), (-.08, 15.98), (-5.82, 16.01), (-5.83, 11.6), (-7.34, 11.61)], 3.05, mesh="vh_brick2", skip=[(-3.5, DB), (-.08, 13)],
          ops=[at((-3.0, 16.0), .06, 2.4, 2.15, cols=2, sill=False, **D), at((-7.34, 10.5), 1.0, .9, 1.1, **D)])
    annex(h, [(UM, DB), (7.35, DB), (7.42, 11.95), (7.8, 12.0), (7.78, 15.97), (7.32, 15.97), (7.31, 18.12), (3.86, 18.23), (3.81, 19.97), (.03, 20.07), (-.08, 15.98)], 3.1, skip=[(3.5, DB)],
          ops=[at((5.6, 18.2), .06, 2.4, 2.15, cols=2, sill=False, **L), at((1.9, 20.0), 1.0, 1.4, 1.1, cols=2, **L), at((7.79, 14), 1.0, 1.4, 1.1, cols=2, **L)])
    f, g = Face(h, left, wl, (-3.7, 0)), Face(h, right, wr, (3.7, 0))
    f.headers("#8d6250", *[(u, 1.28, 5.13) for u in (-5.85, -3.99, -1.49)], *[(u, 1.26, 2.22) for u in (-5.83, -3.92)], (-1.45, 1.2, 2.26))
    g.headers("#94442f", (1.18, .92, 5.1), (4.6, 2.76, 5.1), (4.62, 2.75, 2.22), (1.26, 1.0, 2.18))
    leaf(h, *f.w, *f.span(-2.05, -.85), .16, 2.26, "#3a2f2c", .5)
    leaf(h, *g.w, *g.span(.76, 1.76), .04, 2.18, "#dfe0dd", .16)
    g.box("vh_glass", 1.0, 1.14, .5, 1.85, .1, .112)
    g.box("vh_frames_small", 1.6, 1.63, .8, 1.5, .06, .1, "#8b9094")
    curtain(h, g.W, g.N, kept[1][1], .92, "#8e8f8c")
    curtain(h, g.W, g.N, kept[0][1], .55, "#9b9c98")
    h.rod("vh_metal_small", (UM, -.06, h.ground(UM, 0)), (UM, -.06, ES - .3), .05, 7, "#4a4d50")
    top = ES + K * (DB / 2)
    h.chimney(-.9, DB / 2 - .2, .75, .6, top - .8, top + .85, "vh_brick2")
    h.chimney(5.9, 2.9, .6, .6, ES + .7, top + .35, "vh_brick")
    # The low white fence before the right half, the hedge before the left.
    d = -1.7
    for a, b in ((-.1, 7.3),):
        lo = min(h.ground(a, d), h.ground(b, d))
        h.box("vh_stone", a, b, d - .06, d + .06, lo - .2, lo + .34, "#e4e2dc")
        h.box("vh_stone", a, b, d - .05, d + .05, lo + .62, lo + .76, "#e4e2dc", bottom=True)
        n = 3
        for i in range(n + 1):
            u = a + (b - a) * i / n
            h.box("vh_stone", u - .08, u + .08, d - .09, d + .09, lo - .2, lo + .9, "#e4e2dc")
        h.block("nb_white", [(a, d - .08), (b, d - .08), (b, d + .08), (a, d + .08)], lo - .2, lo + .8)
    box_hedge(h, [(-7.6, -1.7), (-2.7, -1.7)], .7, 1.25, step=1.7)
    railing(h, (-2.3, -1.7), (-.3, -1.7), .95)
    h.export()


# ======================================================================================================================
# 112. x 689, z 459: on the corner a low cream rendered house with one cut-off corner, under a steep roof of dark glazed
# tiles with two roof windows: one square window and one small high one to the junction.
def corner_cream():
    h = Snapped("vh_corner_cream", [690.83, 452.85], ([687.16, 463.16], [692.71, 464.17]), 0, {  # noqa: F405
        "vh_brick": render("#cfc4ad"), "vh_roof": tiles("#474a50", .9), "vh_shrub_small": HEDGE, **MATS})
    DB, ES, K = 9.75, 3.35, .85
    main = along_u(-3.78, 2.68, 0, DB, ES, K, over=.14, verge=.05, under="#4b3a30", edge="#35373a", board=.12)
    body = [(-2.82, 0), (2.82, 0), (2.68, DB), (-3.66, DB), (-3.71, 5.87), (-3.76, 1.12)]
    FR = dict(frame="#3a3d41", reveal=.14)
    ops = [at((-.5, 0), .78, 1.35, 1.32, cols=2, **FR), at((1.78, 0), 1.72, .56, .82, **FR), at((-3.73, 3.5), .9, 1.1, 1.2, cols=2, **FR), at((-3.69, 7.6), 1.4, .7, .8, **FR), at((-3.7, 4.9), 4.2, 1.0, 1.1, cols=2, **FR)]
    walls = shell(h, [main], [], ops, [(.22, "vh_stone", "#3c3f43")], ring=body)
    back = [(-3.66, DB), (2.68, DB), (2.52, 24.22), (-1.06, 24.23), (-1.07, 19.67), (-1.25, 19.67), (-1.25, 14.67), (-1.05, 14.66), (-1.06, 10.8), (-3.64, 10.83)]
    annex(h, back, 3.0, skip=[(0, DB)], ops=[at((-1.25, 17.2), .06, 2.4, 2.2, cols=2, sill=False, **FR), at((-1.05, 12.6), .9, 1.4, 1.2, cols=2, **FR), at((-1.06, 22), .9, 1.4, 1.2, cols=2, **FR), at((.7, 24.2), .06, 1.0, 2.1, kind="door", panels="glass", door="#54585c", sill=False)])
    draw_roofs(h, [main])  # noqa: F405
    # Under the roof's overhanging corner: a small soffit over the cut-off corner.
    h.poly("vh_trim", [(-3.78, 1.12, ES - .16), (-2.82, 0, ES - .16), (-3.78, 0, ES - .16)], (0, 0, -1), "#e2d9c6")
    pl = main.planes[0]
    skylight(h, pl, -1.55, 2.5, 1.0, 1.15)
    skylight(h, pl, 1.0, 2.5, .72, 1.0)
    e = ES - K * .14 - .16
    h.gutter((-3.8, -.14, e), (2.6, -.14, e), (0, -1, 0), "#4b4e52", down=[(2.62, -.06, h.ground(2.6, 0))])
    f = Face(h, body, walls, (0, 0))
    f.box("vh_frames_small", 2.0, 2.1, 1.2, 1.32, -.02, 0, "#6b6b68")
    g = h.ground(-4.3, 1.9)
    clipped(h, "vh_shrub_small", -4.35, 2.3, g + .95, (.45, .8, 1.05), 3, square=.7)
    h.export()


# ======================================================================================================================
# 113. x 700, z 461: joined to it a long old cottage of pale mixed brick over a bluestone foot: beige windows in deep holes
# with white roller blinds, three small ones under the eaves, a beige door over two steps; a lower wing with a pair of
# weathered timber garage doors.
def long_cottage():
    h = Snapped("vh_long_cottage", [701.49, 457.33], ([692.68, 464.34], [707.39, 467.44]), 0, {  # noqa: F405
        "vh_brick": brick("#bd8c73"), "vh_roof": tiles("#986855"), **MATS})
    UL, UM, UR = -7.52, -.34, 7.52
    E1, K1, D1, E2, K2, D2 = 4.4, .85, 8.62, 3.62, .87, 5.55
    a = along_u(UL, UM, 0, D1, E1, K1, over=.16, verge=.02, under="#4b3a30", edge="#74483b", board=.12)
    b = along_u(UM + .04, UR, 0, D2, E2, K2, over=.16, verge=.06, under="#4b3a30", edge="#74483b", board=.12)
    main, wing = [(UL, 0), (UM, 0), (UM, D1), (-7.88, D1)], [(UM, 0), (UR, 0), (7.32, D2), (UM, D2)]
    BE = dict(frame="#d8cfbe", reveal=.26, lintel=None)
    PL, BLUE = .56, "#565e68"
    kept = []
    o1 = [at((u, 0), 3.48, .54, .68, **BE) for u in (-5.76, -3.6, -1.69)] + [at_with(kept, (u, 0), 1.06, 1.1, 1.9, cols=2, **BE) for u in (-5.55, -1.62)]
    o1 += [at((-3.4, 0), .32, .92, 2.62, kind="hole", reveal=.28, sill=False), at((UM, 7.2), 3.0, .8, 1.0, **BE), at((-6.0, D1), 1.0, 1.2, 1.3, cols=2, **BE), at((-2.6, D1), .1, 2.2, 2.2, cols=2, sill=False, **BE)]
    w1 = shell(h, [a], [], o1, [(PL, "vh_stone", BLUE)], ring=main)
    o2 = [at((.86, 0), 1.8, .8, .7, cols=2, **BE), at((2.6, 0), 1.8, .94, .7, cols=2, **BE), at((5.4, 0), .06, 2.8, 2.84, kind="hole", reveal=.2, sill=False), at((7.4, 3.0), 1.6, .9, .8, cols=2, **BE)]
    w2 = shell(h, [b], [], o2, [(PL, "vh_stone", BLUE)], ring=wing, skip=[(UM, 3)])
    annex(h, [(UM, D2), (7.32, D2), (7.31, 5.92), (5.13, 5.85), (4.87, 10.29), (-.32, 10.31), (UM, D1)], 2.9, skip=[(3, D2), (UM, 7)], ops=[at((2.4, 10.3), .08, 2.6, 2.2, cols=2, sill=False, **BE)])
    draw_roofs(h, [a, b])  # noqa: F405
    f, g = Face(h, main, w1, (-3.9, 0)), Face(h, wing, w2, (3.5, 0))
    f.headers("#a87762", *[(u, 1.1, 2.96) for u in (-5.55, -1.62)], (-3.4, .92, 2.94))
    g.headers("#a87762", (.86, .8, 2.5), (2.6, .94, 2.5), (5.4, 2.8, 2.9), tall=.24)
    for _, o in kept:
        blind(h, f.W, f.N, o, .34, "#efeeea")
    s0, s1 = f.span(-3.86, -2.94)
    leaf(h, *f.w, s0, s1, .32, 2.38, "#d3c8b6", .28)
    f.box("vh_glass", -3.8, -3.0, 2.46, 2.88, .2, .23)
    for k in range(1, 3):
        f.box("vh_frames_small", -3.8 + .8 * k / 3 - .015, -3.8 + .8 * k / 3 + .015, 2.44, 2.92, .18, .2, "#d8cfbe")
    f.box("vh_frames_small", -3.86, -2.94, 2.36, 2.46, .17, .24, "#d8cfbe")
    f.box("vh_stone", -4.0, -2.8, h.foot, .3, -.28, .28, BLUE)
    f.box("vh_stone", -4.15, -2.65, h.foot, .14, -.6, -.28, BLUE)
    for u in (-5.55, -1.62):
        f.box("vh_stone", u - .68, u + .68, .98, 1.06, -.07, 0, "#4a4e54")
    planks(h, *g.w, *g.span(4.0, 6.8), .06, 2.9, "#5f5245", "#40362d", .2, step=.2)
    for y in (1.0, 1.95):
        g.box("vh_frames_small", 4.0, 6.8, y - .008, y + .008, .148, .155, "#5c4433")
    lamp(h, *f.w, f.S(-4.1), 1.95)  # noqa: F405
    e = E1 - K1 * .16 - .16
    h.gutter((UL + .02, -.16, e), (UM, -.16, e), (0, -1, 0), ZINC, down=[(UM + .1, -.06, h.ground(UM, 0))])
    e2 = E2 - K2 * .16 - .16
    h.gutter((UM + .1, -.16, e2), (UR + .04, -.16, e2), (0, -1, 0), ZINC)
    for u in (-5.6, -1.8):
        skylight(h, a.planes[0], u, 2.1, 1.05, 1.35, "#54585c")
    RY = E1 + K1 * D1 / 2
    h.chimney(UL + .5, D1 / 2, .7, .6, RY - .7, RY + .55, "vh_stone", "#a9a399")
    h.export()


# ======================================================================================================================
# 114. x 672, z 465: across the street a brown-grey brick house of two storeys: white shutters beside the upper windows,
# dark red beams over every opening, flower boxes, a flat garage with a white door at its side.
def white_shutters():
    h = Snapped("vh_white_shutters", [670.89, 473.56], ([678.7, 468.25], [677.35, 458.86]), 0, {  # noqa: F405
        "vh_brick": brick("#b49a86"), "vh_roof": tiles("#4c4a4a"), "vh_shrub_small": {"texture": "hedge", "tint": "#9fc04a"}, **MATS})
    U, DB, ES, K, GH = 4.74, 8.3, 5.4, .44, 3.0
    RED, SH = "#6b2f32", "#e4e1d6"
    main = along_u(-U, U, 0, DB, ES, K, over=.1, under="#2f3134", edge="#2f3134", board=.2)
    body = [(-U, 0), (U, 0), (U, 8.06), (U, DB), (-U, DB)]
    FR = dict(frame="#7a6a5c", reveal=.15)
    ups, dns = ((-2.54, .92), (.12, .76), (2.66, .92)), ((-2.54, 1.72, 2), (2.46, 1.56, 2))
    ops = [at((u, 0), 3.66, w, .98, cols=2, **FR) for u, w in ups] + [at((u, 0), .62, w, 1.52, cols=c, **FR) for u, w, c in dns]
    ops += [at((.16, 0), .02, .88, 2.16, kind="hole", reveal=.34, sill=False), at((-U, 2.62), 3.86, .78, .98, cols=2, **FR), at((U, 4.2), 3.7, .9, 1.0, cols=2, **FR), at((U, 5.8), .7, 1.4, 1.4, cols=2, **FR)]
    ops += [at((u, DB), 3.7, 1.1, 1.1, cols=2, **FR) for u in (-2.6, 2.2)]
    walls = shell(h, [main], [], ops, [], ring=body)
    gar = [(-8.88, 2.05), (-U, 2.05), (-U, DB), (-8.89, 8.49)]
    gw = annex(h, gar, GH, skip=[(-U, 5)], ops=[at((-6.88, 2.05), -.08, 2.4, 2.18, kind="hole", reveal=.16, sill=False), at((-8.88, 5.5), 1.4, 1.2, .7, cols=3, frame="#c9c8c4")])
    annex(h, [(-3.7, DB), (U, DB), (6.6, 15.24), (1.5, 16.74), (-1.88, 11.21), (-3.66, 9.4)], 2.8, skip=[(0, DB)], ops=[at((4.0, 16.0), .06, 2.0, 2.15, cols=2, sill=False, **FR), at((5.7, 12), .9, 1.6, 1.2, cols=2, **FR)])
    draw_roofs(h, [main])  # noqa: F405
    f, s = Face(h, body, walls, (0, 0)), Face(h, body, walls, (-U, 4.0))
    f.beams(RED, *[(u, w, 4.64) for u, w in ups], *[(u, w, 2.14) for u, w, _ in dns], (.16, .88, 2.18), tall=.13, over=.1)
    s.beams(RED, (2.62, .78, 4.84), tall=.13, over=.1)
    for q, w, y, k in [(u, w, 3.66, f) for u, w in ups] + [(2.62, .78, 3.86, s)]:
        shutters(h, *k.w, op(k.S(q), y, w, .98), SH)  # noqa: F405
    leaf(h, *f.w, *f.span(-.28, .6), .02, 2.18, "#4f1f22", .34)
    f.box("vh_stone", -.4, .72, h.foot, .02, -.3, .34, BLUESTONE)
    for u, w, _ in dns:  # the flower boxes
        f.box("vh_trim", u - w / 2, u + w / 2, .5, .66, -.24, -.02, "#4c4038")
        n = round(w / .28)
        for i in range(n):
            q = f.W(f.S(u - w / 2 + .14 + (w - .28) * i / max(1, n - 1)), .74, -.13)
            clipped(h, "vh_shrub_small", q[0], q[1], q[2], (.17, .15, .14), i + u, rings=4, steps=8, rough=.12)
    f.box("vh_trim", -U - .06, U + .06, ES - .3, ES - .04, -.16, 0, "#34373b")
    g = Face(h, gar, gw, (-6.88, 2.05))
    leaf(h, *g.w, *g.span(-8.08, -5.68), -.08, 2.1, "#e9e8e4", .16, ribs=.44, rib_color="#c9c8c4")
    g.beams(RED, (-6.88, 2.4, 2.1), tall=.13, over=.2)
    h.rod("vh_metal_small", (-U + .1, -.07, h.ground(-U, 0)), (-U + .1, -.07, ES - .2), .05, 7, "#2b2d30")
    RY = ES + K * DB / 2
    h.chimney(-U + .42, DB / 2 + .3, .6, .75, RY - .7, RY + .5, "vh_brick", pots=())
    h.export()


# ======================================================================================================================
# 115. x 769, z 662: a big grey-buff brick house of two storeys under dark glazed tiles, a lower wing with two dark red
# garage doors at its left, a balcony door over the entrance, a broad chimney; a clipped hedge on a low brick wall.
def two_garages():
    h = Snapped("vh_two_garages", [773.46, 654.58], ([760.24, 659.32], [772.21, 671.35]), 0, {  # noqa: F405
        "vh_brick": brick("#c0b3a0"), "vh_roof": tiles("#50535a", 1.0), "vh_paving": {"texture": "pavers", "tint": "#b0a797"}, "vh_hedge": {"texture": "hedge", "tint": "#7c8c45"}, **MATS})
    UL, UM, UR, DB = -8.49, -2.98, 8.49, 8.51
    ES, K, EL, KL = 6.4, .72, 3.2, .76
    BROWN, DOOR = "#35231f", "#38201d"
    main = along_u(UM, UR, 0, DB, ES, K, over=.45, verge=.4, under="#33231f", edge="#33231f", board=.18)
    wing = along_u(UL, UM + .05, 0, DB, EL, KL, over=.4, verge=.35, under="#33231f", edge="#33231f", board=.18)
    body, side = [(UM, 0), (UR, 0), (UR, DB), (UM, DB)], [(UL, 0), (UM, 0), (UM, DB), (UL, DB)]
    FR = dict(frame=BROWN, reveal=.15)
    ops = [at((-1.46, 0), 3.95, .98, 1.3, **FR), at((1.2, 0), 3.15, 1.94, 2.1, cols=3, sill=False, **FR), at((4.31, 0), 4.35, .95, .9, **FR), at((6.53, 0), 4.35, .95, .9, **FR),
           at((-1.46, 0), .62, .98, 1.55, **FR), at((1.2, 0), .06, 1.5, 2.2, kind="hole", reveal=.4, sill=False), at((4.31, 0), .75, 1.4, 1.4, cols=2, **FR), at((6.7, 0), .75, 1.4, 1.4, cols=2, **FR),
           at((UR, 2.5), 3.9, 1.2, 1.3, cols=2, **FR), at((UR, 5.6), .75, 1.6, 1.4, cols=2, **FR), at((UM, 6.6), 6.6, .9, .9, **FR)]
    ops += [at((u, DB), 3.9, 1.3, 1.3, cols=2, **FR) for u in (-1.0, 2.8, 6.4)]
    walls = shell(h, [main], [], ops, [(.28, "vh_brick", "#6b625a")], ring=body)
    sw = shell(h, [wing], [], [at((-6.83, 0), .03, 2.3, 2.12, kind="hole", reveal=.2, sill=False), at((-4.26, 0), .03, 2.34, 2.12, kind="hole", reveal=.2, sill=False), at((UL, 4.2), 3.4, .9, 1.0, cols=2, **FR), at((-5.7, DB), 1.0, 1.4, 1.1, cols=2, **FR)],
               [], ring=side, skip=[(UM, 4)])
    draw_roofs(h, [main, wing])  # noqa: F405
    annex(h, [(-8.48, DB), (UR, DB), (8.49, 15.03), (-2.6, 15.1), (-2.52, 12.71), (-8.48, 12.71)], 2.95, skip=[(0, DB)], ops=[at((u, 15.06), .06, 2.6, 2.2, cols=3, sill=False, **FR) for u in (.6, 5.2)] + [at((-6, 12.71), .9, 1.6, 1.2, cols=2, **FR)])
    f, g = Face(h, body, walls, (3, 0)), Face(h, side, sw, (-5.6, 0))
    for u, w in ((-6.83, 2.3), (-4.26, 2.34)):
        a, b = g.span(u - w / 2, u + w / 2)
        planks(h, *g.w, a, b, .03, 2.15, DOOR, "#331716", .2, step=w / 3, leaves=2)
        for i in range(3):  # the raised panels
            c0, c1 = a + (b - a) * i / 3 + .12, a + (b - a) * (i + 1) / 3 - .12
            for y0, y1 in ((.2, .72), (.86, 1.98)):
                h.wbox(*g.w, "vh_frames_small", c0, c1, y0, y1, .13, .156, "#422723")
    leaf(h, *f.w, *f.span(.45, 1.95), .06, 2.26, DOOR, .4)
    f.box("vh_glass", 1.45, 1.85, .4, 2.1, .33, .352)
    f.box("vh_stone", .3, 2.1, h.foot, .06, -.6, .4, BLUESTONE)
    f.box("vh_stone", .1, 2.3, 3.02, 3.15, -.7, 0, "#a29b8e")
    railing_y = 3.15
    for u in (.12, 2.28):
        f.box("vh_metal_small", u - .02, u + .02, railing_y, railing_y + .95, -.68, -.64, BROWN)
    f.box("vh_metal_small", .1, 2.3, railing_y + .9, railing_y + .95, -.69, -.64, BROWN)
    for i in range(1, 17):
        u = .12 + 2.16 * i / 17
        f.box("vh_metal_small", u - .009, u + .009, railing_y + .06, railing_y + .92, -.67, -.65, BROWN)
    f.headers("#ab9d8a", (-1.46, .98, 5.25), (1.2, 1.94, 5.25), (4.31, .95, 5.25), (6.53, .95, 5.25), (-1.46, .98, 2.17), (4.31, 1.4, 2.15), (6.7, 1.4, 2.15), (1.2, 1.5, 2.26))
    g.headers("#ab9d8a", (-6.83, 2.3, 2.15), (-4.26, 2.34, 2.15))
    e, el = ES - K * .45 - .17, EL - KL * .4 - .17
    h.gutter((UM - .4, -.45, e), (UR + .4, -.45, e), (0, -1, 0), BROWN, down=[(UR - .15, -.06, h.ground(UR, 0))])
    h.gutter((UL - .35, -.4, el), (UM, -.4, el), (0, -1, 0), BROWN, down=[(UL + .1, -.06, h.ground(UL, 0))])
    RY, RL = ES + K * DB / 2, EL + KL * DB / 2
    h.chimney(5.2, DB / 2 - .3, 1.35, .7, RY - 1.0, RY + 1.3, "vh_brick")
    h.chimney(-6.7, DB / 2 + .4, .95, .6, RL - .8, RL + .42, "vh_brick")
    # The low wall with its pier, the clipped hedge behind it, the paved drive.
    d = -3.1
    G = lambda u: h.ground(u, d)
    for u0, u1 in ((-3.0, 1.0), (1.0, 5.0), (5.0, 8.9)):
        lo = min(G(u0), G(u1))
        h.box("vh_brick", u0, u1, d - .12, d + .12, lo - .3, lo + .72)
        h.box("vh_stone", u0, u1, d - .16, d + .16, lo + .72, lo + .78, "#6e675f")
    h.block("nb_brown", [(-3.0, d - .14), (8.9, d - .14), (8.9, d + .14), (-3.0, d + .14)], G(3) - .3, G(3) + .8)
    lo = G(-3.3)
    h.box("vh_brick", -3.6, -3.0, d - .3, d + .3, lo - .3, lo + 1.2)
    h.box("vh_stone", -3.66, -2.94, d - .36, d + .36, lo + 1.2, lo + 1.28, "#6e675f")
    h.block("nb_brown", [(-3.6, d - .3), (-3.0, d - .3), (-3.0, d + .3), (-3.6, d + .3)], lo - .3, lo + 1.25)
    box_hedge(h, [(-1.5, d + .62), (8.9, d + .62)], .85, 2.45, step=2.1)
    drive = [(-9.4, d - .1), (-3.7, d - .1), (-3.0, -1.6), (2.2, -1.6), (2.2, -.02), (UL, -.02)]
    h.pave(drive)
    h.export({"coversGone": [world(h, drive)], "clear": [world(h, drive)]})


# ======================================================================================================================
# 116. x 698, z 659: a new pair of flat-roofed homes in pale brown-grey brick, each the other's mirror: a tall window over a
# box of level timber slats that runs down one side of the glass doors; a stepped wall of stones in wire between the two
# gardens, a low garage at the left and a dark canopy at the right.
def gabion_pair():
    h = Snapped("vh_gabion_pair", [704.17, 656.33], ([703.15, 652.43], [689.32, 655.96]), 0, {  # noqa: F405
        "vh_brick": brick("#cbb39d"), "vh_paving": {"texture": "pavers", "tint": "#77797c"}, "vh_gravel": {"texture": "gravel", "tint": "#e6e4de"},
        "vh_shrub_small": {"texture": "hedge", "tint": "#94a267"}, "vh_wire": {"texture": "gravel", "tint": "#6d747a"}, **MATS})
    also_replaces(h, [689.32, 655.96])
    also_replaces(h, [691.99, 666.63])  # the plain carport of the data, where our garage stands
    U, DB, TOP = 7.14, 11.0, 6.45
    body = [(-U, 0), (U, 0), (7.19, DB), (-7.1, 11.17)]
    FR = dict(frame="#3a3f44", reveal=.16)
    kept = []
    ops = [at((-5.4, 0), 4.24, 1.06, 1.18, **FR), at((5.27, 0), 4.24, 1.06, 1.18, **FR), at_with(kept, (-2.05, 0), 3.24, 2.1, 2.2, cols=2, sill=False, **FR), at((1.83, 0), 3.24, 2.08, 2.2, cols=2, sill=False, **FR),
           at_with(kept, (-2.58, 0), .05, 3.2, 2.4, cols=2, sill=False, **FR), at_with(kept, (2.51, 0), .05, 2.95, 2.4, cols=2, sill=False, **FR)]
    ops += [at((-7.13, 2.0), 1.0, .6, 1.5, **FR), at((7.16, 2.6), .06, 1.05, 2.25, kind="door", panels="glass", door="#3a3f44", sill=False), at((-7.11, 7.5), 4.2, 1.4, 1.2, cols=2, **FR), at((7.17, 7.5), 4.2, 1.4, 1.2, cols=2, **FR)]
    for u in (-3.5, 3.6):
        ops += [at((u, 11.08), .06, 4.6, 2.4, cols=3, sill=False, **FR), at((u - 1.4, 11.08), 4.1, 1.6, 1.4, cols=2, **FR), at((u + 1.5, 11.08), 4.1, 1.2, 1.4, **FR)]
    walls = shell(h, [], [(body, TOP)], ops, [], ring=body)
    flat_roof(h, body, TOP, coping="#33373b")
    gar = [(-11.15, 3.98), (-7.12, 4.03), (-7.1, 11.17), (-11.0, 11.26)]
    gw = annex(h, gar, 3.25, coping="#33373b", skip=[(-7.1, 8)], ops=[at((-9.5, 4.0), .04, 2.3, 2.2, kind="hole", reveal=.14, sill=False), at((-9, 11.2), .06, 1.0, 2.1, kind="door", panels="glass", door="#3a3f44", sill=False)])
    f, g = Face(h, body, walls, (0, 0)), Face(h, gar, gw, (-9.5, 4.0))
    curtain(h, f.W, f.N, kept[0][1], .97, "#d9d9d6")
    blind(h, f.W, f.N, kept[1][1], .97, "#d6cfb9")
    curtain(h, f.W, f.N, kept[2][1], .97, "#cfd1cb")
    shades = ["#7a5a45", "#85644d", "#70523f", "#7f5e48"]
    # The timber boxes over the glass doors, down one side each.
    for a, b, leg in ((-4.9, -.14, (-.94, -.14)), (.14, 5.12, (.14, .98))):
        f.box("vh_trim", a, b, 2.52, 3.12, -.55, 0, "#6d4836")
        f.slats(a - .01, b + .01, 2.52, 3.12, shades, proud=.57)
        f.box("vh_stone", a - .04, b + .04, 3.12, 3.2, -.61, 0, "#33373b")
        f.box("vh_trim", *leg, .02, 2.52, -.55, 0, "#6d4836")
        f.slats(leg[0] - .01, leg[1] + .01, .02, 2.52, shades, proud=.57)
        h.block("wood", [(leg[0], -.55), (leg[1], -.55), (leg[1], 0), (leg[0], 0)], 0, 2.5)
    a, b = g.span(-10.65, -8.35)
    leaf(h, *g.w, a, b, .04, 2.24, "#6d4836", .14)
    g.slats(-10.65, -8.35, .04, 2.24, shades, proud=-.07, step=.12)
    f.box("vh_metal_small", 6.72, 6.82, .02, TOP + .02, -.1, 0, "#33373b")
    for u, w in ((-5.4, 1.06), (5.27, 1.06), (-2.05, 2.1), (1.83, 2.08)):
        header(h, *f.w, f.S(u), w, 5.42, "#bda58f")
    # The stones in wire, stepping down toward the road.
    for d0, d1, y in ((-.62, -1.9, 1.75), (-1.9, -3.4, 1.35), (-3.4, -7.4, .98)):
        n = max(1, round((d0 - d1) / 1.4))
        for i in range(n):
            a, b = d0 + (d1 - d0) * i / n, d0 + (d1 - d0) * (i + 1) / n
            lo = min(h.ground(0, a), h.ground(0, b))
            h.box("vh_wire", -.16, .16, b, a, lo - .2, lo + y)
        h.seg_block("steel", (0, d0), (0, d1), .32, h.ground(0, d1) - .2, h.ground(0, d0) + y)
    # The canopy at the right: a dark frame on two posts.
    h.box("vh_stone", U + .02, 10.72, .1, 6.2, 2.58, 2.92, "#3b4147", bottom=True)
    for d in (.3, 6.0):
        q = h.ground(10.6, d)
        h.box("vh_frames_small", 10.54, 10.66, d - .06, d + .06, q - .1, 2.58, "#3b4147")
        h.block("steel", [(10.54, d - .06), (10.66, d - .06), (10.66, d + .06), (10.54, d + .06)], q, 2.6)
    # Gravel beds and low plants, a drive of big slabs at either side.
    drive, right = [(-10.9, -7.0), (-7.3, -7.0), (-7.3, 0), (-7.2, 3.95), (-11.0, 3.95)], [(7.3, -7.0), (10.8, -7.0), (10.8, 6.0), (7.3, 6.0)]
    h.pave(drive)
    h.pave(right)
    for bed in ([(-6.6, -1.9), (-3.4, -1.9), (-3.4, -.6), (-6.6, -.6)], [(-3.0, -7.0), (-.3, -7.0), (-.3, -4.4), (-3.0, -4.4)], [(.4, -1.7), (5.8, -1.7), (5.8, -.6), (.4, -.6)], [(.4, -7.0), (3.4, -7.0), (3.4, -5.6), (.4, -5.6)]):
        h.pave(bed, mesh="vh_gravel")
        us, ds = [p[0] for p in bed], [p[1] for p in bed]
        for i in range(5):
            u, d = h.rng.uniform(min(us) + .3, max(us) - .3), h.rng.uniform(min(ds) + .25, max(ds) - .25)
            r = h.rng.uniform(.16, .34)
            clipped(h, "vh_shrub_small", u, d, h.ground(u, d) + r * .6, (r, r, r * h.rng.uniform(.7, 1.3)), i + u, rings=5, steps=9, rough=.12)
    front = world(h, [(-11, -7.4), (10.9, -7.4), (10.9, 0), (-11, 0)])
    h.export({"coversGone": [front], "clear": [front]})


# ======================================================================================================================
# 117. x 715, z 462: a narrow modern house of dark red brick: no window in its front but one tall slot up to the eaves, the
# whole ground floor behind black upright ribs, a plain roof of flat dark tiles.
def red_slot():
    h = Snapped("vh_red_slot", [717.61, 469.84], ([711.1, 468.73], [717.61, 469.84]), 0, {  # noqa: F405
        "vh_brick": brick("#7b382c", 1.1), "vh_clad": RIBS, "vh_roof": tiles("#41444a", .5), "vh_gravel": {"texture": "gravel", "tint": "#d8c9a8"}, **MATS})
    U, DB, ES, K = 3.3, 11.2, 6.35, .74
    main = along_u(-3.29, 3.3, 0, DB, ES, K, over=.05, verge=.03, under=BLACK, edge="#26282b", board=.12)
    body = [(-U, 0), (U, 0), (3.29, DB), (-3.28, DB)]
    FR = dict(frame=BLACK, reveal=.2)
    kept = []
    ops = [at_with(kept, (2.0, 0), 3.2, .94, 2.86, **FR), at((.17, 0), .1, 5.86, 2.4, kind="hole", reveal=.2, sill=False),
           at((U, 2.6), 3.3, 1.2, 1.7, **FR), at((U, 7.4), .3, 2.0, 2.2, cols=2, sill=False, **FR), at((-U, 5.0), 7.2, .8, 1.3, **FR), at((-U, 8.0), 3.4, 1.2, 1.5, **FR),
           at((-1.4, DB), 3.4, 1.8, 1.6, cols=2, **FR), at((1.6, DB), 3.4, 1.2, 1.6, **FR)]
    walls = shell(h, [main], [], ops, [], ring=body)
    annex(h, [(-3.28, DB), (3.29, DB), (3.29, 14.96), (-3.26, 14.95)], 3.1, coping="#26282b", skip=[(0, DB)], ops=[at((0, 14.95), .06, 5.0, 2.4, cols=3, sill=False, **FR)])
    draw_roofs(h, [main])  # noqa: F405
    f = Face(h, body, walls, (0, 0))
    f.slatted(-2.76, 3.1, .1, 2.5, .1, .16)
    f.box("vh_frames_small", 1.72, 1.75, .1, 2.5, .06, .1, "#0f1011")
    f.box("vh_metal_small", 1.5, 1.54, 1.0, 1.35, .02, .07, "#3d4043")
    blind(h, f.W, f.N, kept[0][1], .55, "#85888b")  # shorter than a door: the game takes an upright sheet of a door's size for one
    e = ES - K * .05 - .15
    h.gutter((-U, -.06, e), (U, -.06, e), (0, -1, 0), "#26282b", down=[(-U + .1, -.06, h.ground(-U, 0))])
    for u in (-1.7, .9):
        skylight(h, main.planes[0], u, 2.4, 1.0, 1.4)
    h.rod("vh_metal_small", (-.4, DB / 2 - .6, ES + K * DB / 2 - .5), (-.4, DB / 2 - .6, ES + K * DB / 2 + .7), .08, 7, "#26282b")
    # Slabs of pale concrete up to the door, over yellow gravel.
    bed = [(-3.2, -1.9), (4.2, -1.9), (4.2, -.02), (-3.2, -.02)]
    h.pave(bed, mesh="vh_gravel")
    g = h.ground(1.5, -1)
    for u0, u1, d0, d1, y in ((-.2, 1.1, -1.5, -.7, .1), (.9, 2.2, -1.25, -.45, .2), (1.75, 3.3, -.95, -.02, .3)):
        h.box("vh_stone", u0, u1, d0, d1, g - .3, g + y, "#8f8d87")
    h.export({"clear": [world(h, bed)], "boxesGone": [world(h, [(-3.6, -3.2), (4.4, -3.2), (4.4, 0), (-3.6, 0)])]})


# ======================================================================================================================
# 118. x 754, z 466: a long old house with its gable to the street, brown brick: brown shutters beside the gable's windows,
# timber beams over them, a white glazed door on the yard side and a long white dormer over it.
def corner_dormer():
    h = Snapped("vh_corner_dormer", [759.73, 453.52], ([749.04, 478.97], [754.78, 480.07]), 0, {  # noqa: F405
        "vh_brick": brick("#ab8d70"), "vh_roof": tiles("#7a736b"), "vh_paving": {"texture": "pavers", "tint": "#9a9488"}, "vh_shrub_small": HEDGE, **MATS})
    U, DB, ES, K = 2.92, 22.5, 3.35, .96
    BEAM, SH = "#4e4038", "#4d3a37"
    main = along_d(-U, U, 0, DB, ES, K, over=.16, verge=.12, under="#3a3230", edge="#383130", board=.18)
    body = [(-U, 0), (U, 0), (2.83, 18.82), (2.81, DB), (-3.2, DB)]
    FR = dict(frame="#e6e4de", reveal=.14)
    left = lambda d: -U - .28 * d / DB
    ops = [at((-.08, 0), 3.42, 1.0, 1.05, cols=2, **FR), at((-.1, 0), .72, 1.5, 1.26, cols=2, **FR),
           at((left(1.4), 1.4), .92, 1.4, 1.08, cols=2, **FR), at((left(4.15), 4.15), .08, 1.1, 2.0, cols=2, sill=False, **FR), at((left(6.55), 6.55), 1.05, 1.1, .95, cols=2, **FR)]
    ops += [at((left(d), d), 1.0, 1.3, 1.1, cols=2, **FR) for d in (10.5, 14.0)] + [at((left(18.5), 18.5), .06, 2.6, 2.2, kind="garage", door="#5b4a3e", sill=False), at((-.2, DB), 3.6, 1.0, 1.0, cols=2, **FR), at((2.82, 21.0), 1.4, .7, .8, **FR)]
    walls = shell(h, [main], [], ops, [], ring=body)
    back = [(-3.2, DB), (2.81, DB), (2.79, 27.01), (-1.45, 26.89), (-1.35, 25.27), (-1.89, 25.21), (-1.82, 24.05), (-3.25, 24.03)]
    annex(h, back, 2.6, skip=[(0, DB)], ops=[at((.7, 26.95), .06, 1.0, 2.05, kind="door", panels="glass", door="#6b5a4c", sill=False)])
    draw_roofs(h, [main])  # noqa: F405
    f, s = Face(h, body, walls, (0, 0)), Face(h, body, walls, (left(4), 4))
    f.beams(BEAM, (-.08, 1.0, 4.47), (-.1, 1.5, 1.98), tall=.16, over=.18)
    s.beams(BEAM, (1.4, 1.4, 2.0), (4.15, 1.1, 2.08), (6.55, 1.1, 2.0), tall=.15, over=.16)
    for q, y, w, hh in ((-.08, 3.42, 1.0, 1.05), (-.1, .72, 1.5, 1.26)):
        for k in (-1, 1):
            e = q + k * (w / 2 + .05)
            f.box("vh_frames_small", *sorted((e, e + k * .4)), y - .05, y + hh + .05, -.05, 0, SH)
            for i in range(9):
                yy = y + .06 + (hh - .1) * i / 9
                f.box("vh_frames_small", *sorted((e + k * .05, e + k * .35)), yy, yy + .05, -.062, -.05, "#5d4845")
    # The white board under the eaves on the yard side, and the long white dormer.
    s.box("vh_trim", -.1, DB, ES - .34, ES - .06, -.2, 0, WHITE)
    D0, D1, uf, y0, y1 = 2.3, 7.4, -2.62, 3.5, 4.72
    roof_y = lambda u: ES + K * (u + U)
    ut = -U + (y1 - ES) / K
    h.box("vh_trim", uf, ut + .1, D0, D1, y0, y1, WHITE)
    h.box("vh_stone", uf - .16, ut + .1, D0 - .1, D1 + .1, y1, y1 + .14, "#dcdad3", bottom=True)
    for i in range(4):  # roller blinds let down in four bays
        a, b = D0 + .12 + (D1 - D0 - .24) * i / 4, D0 + .12 + (D1 - D0 - .24) * (i + 1) / 4 - .1
        h.box("vh_trim", uf - .02, uf, a, b, y0 + .12, y1 - .1, "#d6d5cf")
        for j in range(1, 9):
            y = y0 + .12 + (y1 - y0 - .22) * j / 9
            h.box("vh_frames_small", uf - .028, uf - .02, a, b, y - .006, y + .006, "#b9b8b2")
    h.rod("vh_metal_small", (-U - .06, .16, h.ground(-U, 0)), (-U - .06, .16, ES - .3), .05, 7, "#26282b")
    f.box("vh_stone", -U, U, h.foot, .06, -.32, 0, "#7d6c5e")
    s.box("vh_stone", 0, 8.2, h.foot, .06, -.45, 0, "#7d6c5e")
    yard = [(-6.6, -.9), (-3.4, -.9), (-3.4, 9.0), (-6.6, 9.0)]
    h.pave(yard)
    g = h.ground(-7.3, .2)
    for d, r in ((-.2, 1.0), (1.5, 1.15), (3.2, .95)):
        clipped(h, "vh_shrub_small", -7.4, d, h.ground(-7.4, d) + 1.0, (.95, r, 1.1), d, square=.9, rings=12, steps=22, rough=.05)
    h.block("nb_hedge", [(-8.2, -1.0), (-6.6, -1.0), (-6.6, 4.0), (-8.2, 4.0)], g - .2, g + 1.8)
    h.export({"clear": [world(h, yard)]})


# ======================================================================================================================
# 119. x 765, z 479: joined to it a low house of pale red-brown brick, long along the street under one steep brown tile roof,
# a dark front door over pale steps; a tall clipped hedge hides its windows from the road.
def hedge_long():
    h = Snapped("vh_hedge_long", [775.51, 483.72], ([754.78, 480.07], [775.51, 483.72]), 0, {  # noqa: F405
        "vh_brick": brick("#b88d7b"), "vh_roof": tiles("#75594b"), "vh_hedge": HEDGE, "vh_shrub_small": HEDGE, **MATS})
    U, DB, ES, K = 10.52, 6.6, 3.72, 1.1
    main = along_u(-U, U, 0, DB, ES, K, over=.22, verge=.12, under="#2f2a28", edge="#3a2f2a", board=.16)
    body = [(-U, 0), (U, 0), (U, DB), (-10.45, DB)]
    FR = dict(frame=BLACK, reveal=.16)
    ops = [at((-9.34, 0), 1.95, .58, .78, **FR), at((-6.76, 0), .2, 1.5, 2.6, kind="hole", reveal=.7, sill=False), at((-1.06, 0), 1.0, 1.82, 1.75, cols=2, **FR), at((3.18, 0), 1.0, 1.86, 1.75, cols=2, **FR), at((7.34, 0), 1.0, 1.76, 1.75, cols=2, **FR),
           at((U, 3.3), 4.6, 1.0, 1.2, cols=2, **FR), at((U, 3.3), 1.0, 1.4, 1.3, cols=2, **FR), at((-1.0, DB), .9, 1.6, 1.4, cols=2, **FR), at((3.4, DB), .08, 2.6, 2.2, cols=2, sill=False, **FR), at((8.4, DB), .9, 1.2, 1.4, cols=2, **FR)]
    walls = shell(h, [main], [], ops, [], ring=body)
    back = [(-10.45, DB), (-4.41, DB), (-4.36, 11.4), (-1.5, 11.39), (-1.53, 18.7), (-7.24, 18.81), (-7.17, 22.53), (-10.3, 22.59)]
    annex(h, back, 2.95, skip=[(-7, DB)], ops=[at((-4.38, 9.0), .08, 2.2, 2.2, cols=2, sill=False, **FR), at((-1.52, 15), .9, 1.8, 1.2, cols=2, **FR), at((-4.4, 18.75), .06, 1.0, 2.1, kind="door", panels="glass", door="#4a4e52", sill=False), at((-8.7, 22.55), .9, 1.4, 1.2, cols=2, **FR)])
    draw_roofs(h, [main])  # noqa: F405
    f = Face(h, body, walls, (0, 0))
    leaf(h, *f.w, *f.span(-7.51, -6.01), .2, 2.8, "#2b2d30", .7)
    f.box("vh_glass", -6.45, -6.1, .5, 2.6, .62, .652)
    f.headers("#b98a77", (-9.34, .58, 2.73), (-6.76, 1.5, 2.8), (-1.06, 1.82, 2.75), (3.18, 1.86, 2.75), (7.34, 1.76, 2.75))
    f.box("vh_stone", -7.9, -5.6, h.foot, .19, -.6, .7, "#8c8a85")
    g = h.ground(-6.8, -1)
    h.box("vh_stone", -8.1, -5.4, -1.25, -.6, g - .3, max(g + .05, .06), "#8c8a85")
    e = ES - K * .22 - .17
    h.gutter((-U, -.22, e), (U + .1, -.22, e), (0, -1, 0), "#26282b", down=[(-4.2, -.06, h.ground(-4.2, 0)), (U - .12, -.06, h.ground(U, 0))])
    h.gutter((-U, DB + .22, e), (U + .1, DB + .22, e), (0, 1, 0), "#26282b", down=[(U - .12, DB + .06, h.ground(U, DB))])
    RY = ES + K * DB / 2
    h.chimney(-7.8, DB / 2 + .5, .6, .6, RY - 1.0, RY + .6, "vh_brick")
    box_hedge(h, [(-5.0, -2.6), (10.9, -2.6)], .9, 1.95, step=2.2)
    u, d = -9.0, -1.7
    q = h.ground(u, d)
    h.rod("vh_frames_small", (u, d, q - .2), (u, d, q + 1.3), .06, 7, "#4b4036")
    clipped(h, "vh_shrub_small", u, d, q + 1.72, (.85, .85, .55), 4, square=.85, rings=8, steps=16, rough=.05)
    h.export()


HOUSES = {"vh_niche_gable": niche_gable, "vh_three_bay": three_bay, "vh_grey_barn": grey_barn, "vh_timber_arch": timber_arch, "vh_dark_band": dark_band,
          "vh_timber_cube": timber_cube, "vh_red_pair": red_pair, "vh_corner_cream": corner_cream, "vh_long_cottage": long_cottage, "vh_white_shutters": white_shutters,
          "vh_two_garages": two_garages, "vh_gabion_pair": gabion_pair, "vh_red_slot": red_slot, "vh_corner_dormer": corner_dormer, "vh_hedge_long": hedge_long}
if __name__ == "__main__":
    for _name, _build in HOUSES.items():
        if not ONLY or _name in ONLY:  # noqa: F405
            _build()
