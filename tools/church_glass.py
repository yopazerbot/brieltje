"""The village church's leaded windows, drawn from scratch: one picture with every window on it, as the light comes through.

  tools/.venv python tools/church_glass.py [--preview <png>]

Writes web/public/models/church_glass.webp (2048 px) and church_glass_low.webp (1024): the colour of the glass in each
window, its lead black. tools/church_plan.py has the windows and where each lies on the picture (`glass_at`); the game draws
the panes with it and throws the same colours on the floor.

Our own designs, no copies: pale glass in the lattice one sees from outside (octagons with small squares), a border of coloured
pieces, and in the middle of each a round field with something of this village and its patron saint: geese, bread, a well,
wheat, a star, a crown, lilies, a dove.
"""
import math
import random
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from shapely import affinity
from shapely.geometry import LineString, MultiPolygon, Point, Polygon, box
from shapely.ops import unary_union

sys.path.insert(0, str(Path(__file__).resolve().parent))
import church_plan as plan  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "web/public/models"
SIZE, DENS, OVER = plan.GLASS_SIZE, plan.GLASS_DENS, 3          # the picture's side, its dots a metre, how much finer it is drawn first
LEAD, BOLD, FRAME = 0.0095, 0.021, 0.032         # a lead's width in metres; round a field and inside the border; the iron frame round it all

# What the windows show, in the order of tools/church_plan.py WINDOWS (the nave's north side from the tower, then its south).
SUBJECTS = ["wheat", "lily", "star", "dove", "bread", "goose", "well", "crown", "rose", "geese", "chalice", "grapes", *["plain"] * 6, *["tower"] * 2]
PLACES = [w["glass_at"] for w in plan.WINDOWS]

PALE = ["#c9bf83", "#b3c295", "#d6b56c", "#a3bcae", "#cbb27f", "#9fb7c6", "#c2c79c", "#cf9f86"]        # the lattice: straw, sea green, honey, grey blue, a little rose
RED, BLUE, GOLD, GREEN, VIOLET, SKY, WHITE = "#b3121a", "#1d3f9e", "#e2a320", "#2f7d3a", "#6a2c86", "#5f9fd0", "#eef0e6"


def rgb(c):
    return np.array([int(c[i:i + 2], 16) for i in (1, 3, 5)], float)


class Pane:
    """One window: coloured pieces between leads. Metres from its sill's left end, up."""

    def __init__(self, w, h, rise, seed):
        self.w, self.h, self.rnd = w, h, random.Random(seed)
        r = (w * w / 4 + rise * rise) / (2 * rise)
        a = math.asin(min(1.0, w / 2 / r))
        top = [(w / 2 + r * math.sin(t), h - r + r * math.cos(t)) for t in np.linspace(a, -a, 25)]
        self.shape = Polygon([(0, 0), (w, 0), *top])
        self.free = self.shape                  # what has no glass yet
        self.pieces = []                        # (polygon, colour, how much its colour varies)
        self.paint = []                         # dark paint on the glass: (shape, how dark)
        self.bold = []                          # outlines held by a broad lead

    def put(self, shape, colour, vary=0.10, lead=True):
        """A piece of glass on what is still free."""
        got = shape.intersection(self.free)
        for g in getattr(got, "geoms", [got]):
            if g.geom_type == "Polygon" and g.area > 2e-5:
                self.pieces.append((g, colour, vary, lead))
        self.free = self.free.difference(shape)

    def border(self, wide, colours, step=0.12, gap=0.02):
        """A frame of coloured pieces, a thin white line inside it."""
        inner = self.shape.buffer(-wide, join_style="mitre")
        ring = self.shape.difference(inner)
        line = self.shape.buffer(-wide / 2, join_style="mitre").exterior
        n = max(4, round(line.length / step))
        parts = []
        for i in range(n):
            a, b = (line.interpolate((i + e) / n, normalized=True) for e in (0, 1))
            m = line.interpolate((i + 0.5) / n, normalized=True)
            cell = unary_union([LineString([a, m]), LineString([m, b])]).buffer(wide * 0.62, cap_style="flat", join_style="mitre")
            parts.append((cell, colours[i % len(colours)]))
        for cell, c in parts:
            self.put(cell.intersection(ring), c, 0.16)
        self.put(ring, colours[0], 0.16)
        thin = inner.difference(inner.buffer(-gap, join_style="mitre"))
        self.put(thin, "#e3cd86", 0.05)
        self.bold.append(inner)

    def lattice(self, cols, tint=PALE, clear=0.0):
        """Octagons in square panels with a small square where four of them meet, each octagon with a smaller one in it."""
        a = self.w / cols
        c = a * 0.29
        rows = math.ceil(self.h / a) + 1
        for j in range(rows):
            for i in range(cols):
                x, y = i * a, j * a
                small = affinity.scale(Polygon([(x + c, y), (x + a - c, y), (x + a, y + c), (x + a, y + a - c), (x + a - c, y + a), (x + c, y + a), (x, y + a - c), (x, y + c)]), 0.56, 0.56)
                self.put(small, self.rnd.choice(tint), 0.07)
                whole = Polygon([(x + c, y), (x + a - c, y), (x + a, y + c), (x + a, y + a - c), (x + a - c, y + a), (x + c, y + a), (x, y + a - c), (x, y + c)])
                mid = Point(x + a / 2, y + a / 2)
                for k in range(8):                                   # the ring between the two octagons, in eight
                    t0, t1 = math.radians(22.5 + 45 * k), math.radians(67.5 + 45 * k)
                    wedge = Polygon([mid, (mid.x + a * math.cos(t0), mid.y + a * math.sin(t0)), (mid.x + a * math.cos(t1), mid.y + a * math.sin(t1))])
                    self.put(whole.intersection(wedge), self.rnd.choice(tint), 0.07)
        for j in range(rows + 1):
            for i in range(cols + 1):
                d = Polygon([(i * a - c, j * a), (i * a, j * a - c), (i * a + c, j * a), (i * a, j * a + c)])
                self.put(d, [GOLD, "#c9d8e6", "#d8a9a0", "#bcd3b0"][(i + j) % 4] if clear < 0.5 else self.rnd.choice(tint), 0.12)
        self.put(self.shape, tint[0], 0.05)

    def picture(self, over):
        """Drawn `over` times finer than the picture it goes on."""
        k = DENS * over
        wide, high = round(self.w * DENS) * over, round(self.h * DENS) * over
        im = Image.new("RGB", (wide, high), (0, 0, 0))
        dr = ImageDraw.Draw(im)
        xy = lambda ring: [(x * k, high - y * k) for x, y in ring.coords]
        # The largest outlines first: what lies in a ring is painted over it.
        self.pieces.sort(key=lambda q: -Polygon(q[0].exterior).area)
        for g, c, vary, _ in self.pieces:
            v = rgb(c)
            v = np.clip(v * (1 + self.rnd.uniform(-vary, vary)) + np.array([self.rnd.uniform(-5, 5) for _ in range(3)]), 0, 255)
            dr.polygon(xy(g.exterior), fill=tuple(int(q) for q in v))
        # The glass itself: seeds and streaks, a little darker towards the leads.
        a = np.asarray(im).astype(float)
        rs = np.random.default_rng(int(self.rnd.random() * 1e9))
        for cells, amount in ((90, 0.10), (28, 0.08), (9, 0.05)):
            n = rs.random((max(2, high // (cells * over // 3)), max(2, wide // (cells * over // 3))))
            n = np.asarray(Image.fromarray((n * 255).astype(np.uint8)).resize((wide, high), Image.BICUBIC)).astype(float) / 255 - 0.5
            a *= (1 + n * 2 * amount)[..., None]
        im = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))
        shade = Image.new("L", (wide, high), 255)
        ds = ImageDraw.Draw(shade)
        for g, _, _, lead in self.pieces:
            if lead:
                ds.line(xy(g.exterior), fill=120, width=round(LEAD * k * 3.2), joint="curve")
        shade = shade.filter(ImageFilter.GaussianBlur(LEAD * k * 0.9))
        a = np.asarray(im).astype(float) * (0.62 + 0.38 * np.asarray(shade).astype(float)[..., None] / 255)
        im = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))
        dr = ImageDraw.Draw(im)
        for shape, dark in self.paint:                               # brown-black enamel lines on the glass
            for g in getattr(shape, "geoms", [shape]):
                if g.geom_type == "Polygon" and not g.is_empty:
                    dr.polygon(xy(g.exterior), fill=tuple(int(q * (1 - dark)) for q in (90, 60, 30)))
        for g, _, _, lead in self.pieces:
            if lead:
                dr.line(xy(g.exterior), fill=(6, 6, 8), width=max(1, round(LEAD * k)), joint="curve")
        for g in self.bold:
            dr.line(xy(g.exterior), fill=(5, 5, 6), width=round(BOLD * k), joint="curve")
        ring = xy(self.shape.exterior)
        dr.line([*ring, ring[1]], fill=(4, 4, 5), width=round(FRAME * 2 * k), joint="curve")
        return im.resize((wide // over, high // over), Image.LANCZOS)


# ---------------------------------------------------------------- what the round fields show; about (0, 0), in a circle of 1
def blob(x, y, rx, ry, turn=0.0):
    return affinity.translate(affinity.rotate(affinity.scale(Point(0, 0).buffer(1, 24), rx, ry), turn, origin=(0, 0)), x, y)


def stroke(points, wide, n=8):
    p = np.array(points, float)
    if len(p) > 2:
        q = np.concatenate([[2 * p[0] - p[1]], p, [2 * p[-1] - p[-2]]])
        out = []
        for i in range(1, len(q) - 2):
            a, b, c, d = q[i - 1:i + 3]
            for t in np.arange(n) / n:
                out.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
        p = np.array([*out, q[-2]])
    return LineString(p).buffer(wide)


def goose(s=1.0, flip=False):
    """A goose: (shape, colour) from front to back, and paint."""
    body = unary_union([blob(0.02, -0.16, 0.4, 0.24, 8), Polygon([(-0.3, -0.12), (-0.62, 0.02), (-0.36, -0.28)])])
    neck = stroke([(0.3, -0.05), (0.42, 0.18), (0.33, 0.4), (0.36, 0.5)], 0.075)
    head = blob(0.4, 0.52, 0.12, 0.09, -8)
    beak = Polygon([(0.49, 0.56), (0.68, 0.48), (0.48, 0.46)])
    legs = unary_union([stroke([(-0.02, -0.36), (-0.02, -0.6)], 0.025), stroke([(0.12, -0.36), (0.14, -0.6)], 0.025), Polygon([(-0.08, -0.62), (0.1, -0.62), (-0.02, -0.56)]), Polygon([(0.08, -0.62), (0.28, -0.62), (0.14, -0.56)])])
    wing = blob(-0.06, -0.12, 0.27, 0.13, 10)
    paint = [stroke([(-0.28, -0.13), (-0.1, -0.2), (0.14, -0.12)], 0.008), stroke([(-0.26, -0.06), (-0.08, -0.13), (0.14, -0.05)], 0.008), blob(0.42, 0.54, 0.016, 0.016)]
    out = [(beak, "#e07818"), (legs, "#d9741c"), (wing, "#d5dde6"), (unary_union([neck, head]), WHITE), (body, "#f1f2ea")]
    f = lambda g: affinity.scale(affinity.scale(g, -1 if flip else 1, 1, origin=(0, 0)), s, s, origin=(0, 0))
    return [(f(g), c) for g, c in out], [f(g) for g in paint]


def subject(name):
    """(pieces from the front to the back, paint, the field's colour)."""
    out, paint, field = [], [], "#2b57b4"
    if name in ("goose", "geese"):
        got = [(goose(1.0), 0, 0)] if name == "goose" else [(goose(0.62), -0.3, -0.1), (goose(0.5, True), 0.42, -0.22)]
        for (g, p), x, y in got:
            out += [(affinity.translate(q, x, y), c) for q, c in g]
            paint += [affinity.translate(q, x, y) for q in p]
        if name == "geese":                                          # a loaf over them
            out += [(blob(0.05, 0.42, 0.3, 0.17), "#d99a3a")]
            paint += [stroke([(-0.12, 0.34), (-0.05, 0.5)], 0.012), stroke([(0.03, 0.32), (0.1, 0.5)], 0.012), stroke([(0.18, 0.34), (0.24, 0.48)], 0.012)]
        out += [(box(-1, -1, 1, -0.56), "#4f8f3c"), (box(-1, -0.56, 1, -0.46), "#8bb84f")]
        field = "#3a72c4"
    elif name == "bread":
        for x, y, r in ((-0.27, -0.2, 0.33), (0.3, -0.18, 0.31), (0.02, 0.18, 0.34)):
            out.append((blob(x, y, r, r * 0.62, 6 * x), ["#d99333", "#c97f28", "#e2a94a"][len(out) % 3]))
            paint += [stroke([(x - r * 0.5 + r * 0.45 * i, y - r * 0.22), (x - r * 0.4 + r * 0.45 * i, y + r * 0.26)], 0.014) for i in range(3)]
        out = out[::-1]
        out.append((Polygon([(-0.78, -0.42), (0.78, -0.42), (0.6, -0.72), (-0.6, -0.72)]), "#9a5a24"))
        paint += [stroke([(-0.7 + 0.2 * i, -0.44), (-0.6 + 0.18 * i, -0.7)], 0.01) for i in range(8)]
        field = RED
    elif name == "well":
        out += [(Polygon([(-0.74, 0.3), (0, 0.74), (0.74, 0.3), (0.62, 0.22), (0, 0.58), (-0.62, 0.22)]), RED), (box(-0.52, -0.2, -0.42, 0.36), "#8a5a2a"), (box(0.42, -0.2, 0.52, 0.36), "#8a5a2a"),
                (stroke([(-0.42, 0.24), (0.42, 0.24)], 0.035), "#a56d33"), (box(-0.012, 0.0, 0.012, 0.24), "#e6d9a8"), (Polygon([(-0.13, 0.02), (0.13, 0.02), (0.1, -0.16), (-0.1, -0.16)]), "#c98f3c"),
                (blob(0, -0.2, 0.55, 0.1), "#5fb2d8")]
        for j in range(3):
            for i in range(5):
                x = -0.55 + 0.22 * i + (0.11 if j % 2 else 0)
                out.append((box(max(-0.55, x), -0.62 + 0.13 * j, min(0.55, x + 0.22), -0.49 + 0.13 * j), ["#a9adb0", "#8f969c", "#bdbfb8"][(i + j) % 3]))
        out.append((box(-1, -1, 1, -0.62), "#4f8f3c"))
        field = "#3f7fcb"
    elif name == "wheat":
        for i in range(-2, 3):
            tip = (0.27 * i, 0.68 - 0.09 * abs(i))
            root = (0.05 * i, -0.72)
            for j in range(6):
                f = 1 - j * 0.085
                x, y = root[0] + (tip[0] - root[0]) * f, root[1] + (tip[1] - root[1]) * f
                for s in (-1, 1):
                    out.append((blob(x + s * 0.045, y, 0.036, 0.075, -s * 24 - 9 * i), "#f0b52e" if (i + j) % 2 else "#d8942a"))
            out.append((stroke([root, tip], 0.02), "#c9a13a"))
        out.insert(0, (stroke([(-0.3, -0.3), (0.0, -0.36), (0.3, -0.28)], 0.06), RED))
        field = "#2a4fa8"
    elif name == "star":
        pts = [(math.sin(i * math.pi / 8) * (0.82 if i % 4 == 0 else 0.5 if i % 2 == 0 else 0.2), math.cos(i * math.pi / 8) * (0.82 if i % 4 == 0 else 0.5 if i % 2 == 0 else 0.2)) for i in range(16)]
        for i in range(16):
            out.append((Polygon([(0, 0), pts[i], pts[(i + 1) % 16]]), "#f6cf56" if i % 2 else "#e39d22"))
        for x, y in ((-0.6, 0.45), (0.62, 0.42), (-0.55, -0.55), (0.55, -0.6)):
            out.append((blob(x, y, 0.06, 0.06), WHITE))
        field = "#1b2f86"
    elif name == "dove":
        out += [(Polygon([(0.5, 0.16), (0.68, 0.1), (0.5, 0.06)]), "#e2a320"), (unary_union([blob(0.42, 0.12, 0.13, 0.1), blob(0.08, 0.0, 0.38, 0.17, 12), Polygon([(-0.2, -0.02), (-0.66, -0.22), (-0.56, -0.02), (-0.24, 0.06)])]), WHITE),
                (Polygon([(0.0, 0.08), (-0.36, 0.66), (-0.1, 0.62), (0.08, 0.5), (0.24, 0.12)]), "#dfe8f0"), (Polygon([(0.02, -0.08), (-0.2, -0.6), (0.06, -0.46), (0.24, -0.06)]), "#d3dfea")]
        paint += [stroke([(-0.2, 0.52), (0.04, 0.16)], 0.009), stroke([(-0.08, 0.52), (0.1, 0.18)], 0.009), stroke([(-0.08, -0.42), (0.1, -0.1)], 0.009), blob(0.45, 0.14, 0.016, 0.016)]
        for i in range(12):
            a = i * math.pi / 6 + 0.13
            out.append((Polygon([(0.1 * math.cos(a - 0.5), 0.1 * math.sin(a - 0.5)), (math.cos(a - 0.11), math.sin(a - 0.11)), (math.cos(a + 0.11), math.sin(a + 0.11)), (0.1 * math.cos(a + 0.5), 0.1 * math.sin(a + 0.5))]), "#f0bb3c"))
        field = "#a81d22"
    elif name == "crown":
        out += [(blob(x, 0.42 + (0.14 if x == 0 else 0), 0.07, 0.07), RED if x else "#4c86d8") for x in (-0.56, -0.28, 0, 0.28, 0.56)]
        out += [(Polygon([(-0.6, -0.1), (-0.56, 0.38), (-0.36, 0.08), (-0.28, 0.4), (-0.12, 0.1), (0, 0.52), (0.12, 0.1), (0.28, 0.4), (0.36, 0.08), (0.56, 0.38), (0.6, -0.1)]), "#f0b52e"), (box(-0.62, -0.3, 0.62, -0.1), "#d8942a")]
        out = [(blob(x, -0.2, 0.06, 0.05), c) for x, c in ((-0.4, "#2f7d3a"), (0, RED), (0.4, "#2f7d3a"))] + out
        for s in (-1, 1):
            out.append((stroke([(s * 0.05, -0.78), (s * 0.5, -0.66), (s * 0.78, -0.3)], 0.03), "#3b7d38"))
            for i in range(4):
                out.append((blob(s * (0.24 + 0.15 * i), -0.66 + 0.09 * i, 0.09, 0.045, s * (60 - 20 * i)), "#4f9a45"))
        field = VIOLET
    elif name == "lily":
        for x, y, a in ((0, 0.46, 0), (-0.36, 0.14, 28), (0.36, 0.08, -28)):
            for q in (-34, 34, 0):
                p = affinity.rotate(blob(0, 0.13, 0.075, 0.2), a + q, origin=(0, 0))
                out.append((affinity.translate(p, x, y), WHITE if q else "#e2e8f2"))
            out.insert(0, (affinity.translate(blob(0, 0.03, 0.035, 0.035), x, y), GOLD))
        out += [(stroke([(0, -0.8), (0, 0.44)], 0.024), "#3b7d38"), (stroke([(0, -0.3), (-0.2, -0.05), (-0.35, 0.12)], 0.02), "#3b7d38"), (stroke([(0, -0.36), (0.2, -0.1), (0.35, 0.06)], 0.02), "#3b7d38")]
        out += [(blob(s * 0.22, -0.5, 0.07, 0.27, s * -42), "#5aa04c") for s in (-1, 1)]
        field = "#24489f"
    elif name == "rose":                                             # a rose in twelve petals round a star
        out.append((blob(0, 0, 0.14, 0.14), GOLD))
        for r, n, c, w in ((0.28, 6, "#e9b9c0", 0.15), (0.52, 8, RED, 0.2), (0.8, 12, "#8f1230", 0.2)):
            for i in range(n):
                a = 360 * i / n + (15 if n == 8 else 0)
                out.append((affinity.rotate(blob(0, r, w * 0.9, w * 0.8), a, origin=(0, 0)), c if i % 2 else "#c8283a" if n > 6 else "#f1d3d3"))
        field = "#2c7a3a"
    elif name == "chalice":
        out += [(blob(0, 0.52, 0.22, 0.22), WHITE), (Polygon([(-0.34, 0.3), (0.34, 0.3), (0.2, -0.08), (0.06, -0.16), (-0.06, -0.16), (-0.2, -0.08)]), "#e8b030"), (box(-0.055, -0.5, 0.055, -0.16), "#cf9426"), (blob(0, -0.3, 0.12, 0.07), "#f2c84f"),
                (Polygon([(-0.34, -0.68), (0.34, -0.68), (0.08, -0.48), (-0.08, -0.48)]), "#e8b030")]
        paint += [stroke([(0, 0.4), (0, 0.64)], 0.014), stroke([(-0.1, 0.54), (0.1, 0.54)], 0.014)]
        field = RED
    elif name == "grapes":
        for j in range(5):
            for i in range(5 - j):
                out.append((blob((i - (4 - j) / 2) * 0.24, 0.2 - 0.2 * j, 0.125, 0.125), ["#6d2f91", "#8443a6", "#55227a"][(i + j) % 3]))
        out += [(blob(-0.3, 0.56, 0.24, 0.17, 24), "#4f9a45"), (blob(0.3, 0.56, 0.24, 0.17, -24), "#3b8a3b"), (stroke([(0, 0.4), (0.03, 0.62), (0.2, 0.84)], 0.03), "#8a5a2a")]
        field = "#d9b13c"
    return out, paint, field


def window(w, name, seed):
    p = Pane(w["w"], w["h"], w["rise"], seed)
    if name == "tower":
        for j in range(-4, 24):                                      # small diamonds of plain old glass
            for i in range(-1, 8):
                x, y = i * 0.11 + (0.055 if j % 2 else 0), j * 0.085
                p.put(Polygon([(x, y - 0.085), (x + 0.055, y), (x, y + 0.085), (x - 0.055, y)]), p.rnd.choice(["#cfd8c8", "#c8d4cf", "#d8d8c2"]), 0.1)
        p.put(p.shape, "#cfd8c8")
        return p
    if name == "plain":
        p.lattice(3, ["#c7d0bd", "#bccac6", "#d2ceb4"], 1.0)
        return p
    big = w["kind"] == "transept"
    m = Point(p.w / 2, p.h * (0.56 if big else 0.55))
    r = {"nave": 0.47, "transept": 0.74, "choir": 0.33}[w["kind"]]
    tones = {"nave": [RED, BLUE, GOLD, BLUE], "transept": [BLUE, RED, GOLD, RED], "choir": [RED, GOLD, BLUE, GOLD]}[w["kind"]]
    # The round field: its picture, a ring of beads round it, a coloured ring.
    pieces, paint, field = subject(name)
    put = lambda g: affinity.translate(affinity.scale(g, r * 0.8, r * 0.8, origin=(0, 0)), m.x, m.y)
    disc = m.buffer(r * 0.8, 40)
    for g, c in pieces:
        p.put(put(g).intersection(disc), c, 0.08)
    p.paint += [(put(g).intersection(disc), 0.55) for g in paint]
    for k in range(8 if big else 6):                                 # its ground in wedges
        n = 8 if big else 6
        a, b = 2 * math.pi * k / n, 2 * math.pi * (k + 1) / n
        p.put(Polygon([m, (m.x + 2 * r * math.cos(a), m.y + 2 * r * math.sin(a)), (m.x + 2 * r * math.cos((a + b) / 2), m.y + 2 * r * math.sin((a + b) / 2)), (m.x + 2 * r * math.cos(b), m.y + 2 * r * math.sin(b))]).intersection(disc), field, 0.14)
    n = 28 if big else 20
    for k in range(n):
        a, b = 2 * math.pi * k / n, 2 * math.pi * (k + 1) / n
        wedge = Polygon([m, (m.x + 2 * r * math.cos(a), m.y + 2 * r * math.sin(a)), (m.x + 2 * r * math.cos(b), m.y + 2 * r * math.sin(b))])
        p.put(m.buffer(r * 0.92, 40).intersection(wedge), WHITE if k % 2 else GOLD, 0.08)
        if k % 2 == 0:
            wedge = Polygon([m, *[(m.x + 2 * r * math.cos(q), m.y + 2 * r * math.sin(q)) for q in np.linspace(a, b + (b - a), 4)]])
            p.put(m.buffer(r * 1.06, 40).intersection(wedge), RED if (k // 2) % 2 else "#23479f", 0.12)
    p.bold += [m.buffer(r * 1.06, 40), disc]
    p.border(0.105 if w["kind"] != "choir" else 0.085, tones, 0.15)
    # A smaller rosette over and under it.
    for y in ((p.h * 0.17, p.h * 0.895) if big else (p.h * 0.155, p.h * 0.9)):
        q, s = Point(p.w / 2, y), r * (0.3 if y > p.h / 2 else 0.4)
        p.put(q.buffer(s * 0.3), GOLD)
        for k in range(6):
            a = math.pi / 3 * k
            p.put(Point(q.x + s * 0.62 * math.cos(a), q.y + s * 0.62 * math.sin(a)).buffer(s * 0.34), [RED, BLUE][k % 2], 0.1)
        p.put(q.buffer(s), "#8fae6e", 0.1)
        p.bold.append(q.buffer(s))
    p.lattice({"nave": 3, "transept": 4, "choir": 2}[w["kind"]])
    return p


def draw(job):
    i, w, name = job
    im = window(w, name, 40 + i).picture(OVER)
    return i, im


def main():
    sheet = Image.new("RGB", (SIZE, SIZE), (0, 0, 0))
    done = set()
    jobs = [(i, w, SUBJECTS[i]) for i, w in enumerate(plan.WINDOWS)]
    from concurrent.futures import ProcessPoolExecutor
    jobs = [j for j in jobs if not (PLACES[j[0]][:2] in done or done.add(PLACES[j[0]][:2]))]
    with ProcessPoolExecutor(6) as pool:
        for i, im in pool.map(draw, jobs):
            x, y, w, h = PLACES[i]
            assert im.size == (w, h) and x + w <= SIZE - 4 and y + h <= SIZE - 4, (i, im.size, PLACES[i])
            a = np.pad(np.asarray(im), ((4, 4), (4, 4), (0, 0)), "edge")
            sheet.paste(Image.fromarray(a), (x - 4, y - 4))
    sheet.save(OUT / "church_glass.webp", quality=86, method=6)
    sheet.resize((SIZE // 2, SIZE // 2), Image.LANCZOS).save(OUT / "church_glass_low.webp", quality=84, method=6)
    for n in ("church_glass.webp", "church_glass_low.webp"):
        print(f"{n}: {(OUT / n).stat().st_size / 1e3:.0f} KB")
    if "--preview" in sys.argv:
        sheet.save(sys.argv[sys.argv.index("--preview") + 1])


if __name__ == "__main__":
    assert MultiPolygon is not None
    main()
