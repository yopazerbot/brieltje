"""The rooms of the café Sparrenhof put together: their floors, walls and ceilings, the woodwork, the lamps, and every piece
of furniture in its place. Numbers only (numpy, no Blender).

The rooms, walls, doors and windows are tools/sparrenhof_plan.py; the shapes tools/sparrenhof_kit.py; the furniture
tools/sparrenhof_things.py. tools/sparrenhof_inside.py lights what comes out of here (Blender) and
tools/sparrenhof_pack.py writes the game's files.

Two kinds of things come out, for two kinds of light:
- faces: floors, walls and ceilings, flat and large; their light goes on one picture (`charts` says where each lies on it);
- pieces: all else, with the light in their corners. A piece is built once and stands in one or more `places`.

Heights here are over the floor; tools/sparrenhof_plan.py's are over the ground at the model's origin (`FL` is between them).
"""
import json
import math

import numpy as np

import sparrenhof_plan as plan
import sparrenhof_things as things
from sparrenhof_kit import MATS, Kit, Palette, curve

FL = plan.FL
ROOMS = ["bar", "lounge", "restaurant", "hall", "passage", "toilets", "kitchen"]     # each its own meshes in the game
KEY = {"Bar": "bar", "Lounge": "lounge", "Restaurant": "restaurant", "Party hall": "hall", "Back passage": "passage", "Toilet": "toilets", "Café kitchen": "kitchen"}
# Where each room is seen from for what shines in it (u, over the floor, d), and the box its walls make (u, d, height).
SEEN = {
    "bar": ((3.3, 1.55, 4.2), (0.3, 6.24, 0.3, 9.0, 2.7)), "lounge": ((10.0, 1.6, 4.5), (6.54, 13.54, 1.91, 8.59, 2.6)),
    "restaurant": ((10.0, 1.55, 12.1), (6.54, 13.69, 8.89, 15.43, 2.3)), "hall": ((7.3, 1.7, 21.2), (-0.42, 14.9, 15.68, 26.7, 4.6)),
    "passage": ((-0.1, 1.55, 12.3), (-0.75, 0.55, 9.3, 15.43, 2.25)), "toilets": ((1.45, 1.55, 10.15), (0.67, 2.15, 9.3, 10.95, 2.25)),
    "kitchen": ((4.3, 1.6, 11.6), (0.67, 6.34, 9.3, 15.43, 2.25)),
}

# The rooms' own faces: colour (the light that bounces off takes it), pattern (web/src/world/sparrenhofLook.ts), roughness.
FACES = {
    "floor_cream": ("#cdbfa7", "tile_cream", 0.2, 0), "floor_marbled": ("#8b745a", "tile_marbled", 0.24, 0),
    "floor_quarry": ("#7b4636", "tile_quarry", 0.42, 0), "floor_boards": ("#9a7347", "boards", 0.36, 0),
    "panel_grey": ("#a9aca3", "paint", 0.45, 0), "plaster_cream": ("#e8dfcd", "plaster", 0.85, 0),
    "panel_dark": ("#41524a", "paint", 0.4, 0), "plaster_dark": ("#67766a", "plaster", 0.8, 0),  # (#232c29 and #3c463f were black by lamplight)
    "plaster_rough": ("#e9e3d7", "plaster_rough", 0.9, 0), "plaster_white": ("#e8e4da", "plaster", 0.85, 0),
    "brick_white": ("#e3dfd6", "brick_painted", 0.6, 0), "boards_white": ("#d9d5ca", "boards_wall", 0.5, 0),
    "dado_green": ("#6f7b6c", "paint", 0.4, 0), "tile_white": ("#dfe0dc", "tile_wall", 0.14, 0),
    "ceiling": ("#ece8df", "plaster", 0.9, 0), "ceiling_boards": ("#ddd3bf", "boards_ceiling", 0.6, 0),
}
MATS.update({k: v for k, v in FACES.items()})

# How each room is finished: its walls in bands from the floor up (to this height, of this), the woodwork's colour, the
# height of the skirting, whether the low band has raised panels.
LOOK = {
    "Bar": dict(bands=[(1.02, "panel_grey"), (9, "plaster_cream")], wood="panel_grey", skirt=0.16, panels=True, cornice=True, door="white_paint"),
    "Lounge": dict(bands=[(1.32, "panel_dark"), (9, "plaster_dark")], wood="panel_dark", skirt=0.18, panels=True, cornice=True, door="dark_paint"),
    "Restaurant": dict(bands=[(9, "plaster_rough")], wood="oak", skirt=0.1, panels=False, cornice=False, door="oak"),
    "Party hall": dict(bands=[(1.08, "boards_white"), (9, "plaster_white")], wood="white_paint", skirt=0.12, panels=False, cornice=False, door="white_paint"),
    "Back passage": dict(bands=[(1.15, "dado_green"), (9, "plaster_cream")], wood="dado_green", skirt=0.1, panels=False, cornice=False, door="white_paint"),
    "Toilet": dict(bands=[(1.5, "tile_white"), (9, "plaster_white")], wood=None, skirt=0, panels=False, cornice=False, door="white_paint"),
    "Café kitchen": dict(bands=[(9, "tile_white")], wood=None, skirt=0, panels=False, cornice=False, door="white_paint"),
}
FLOORS = {"cream": "floor_cream", "marbled": "floor_marbled", "quarry": "floor_quarry", "boards": "floor_boards"}
# The arch between the porch and the bar, seen from inside: the middle and the top of its uprights, its radius.
ARCH = (5.54, 1.95 - FL, 0.70)
GLASS_FAN = (5.54, 1.95 - FL, 0.80, 2.35 - FL)


def room_at(u, d):
    """The room's row (tools/sparrenhof_plan.py ROOMS) over this spot, or None."""
    for r in plan.ROOMS:
        u0, u1, d0, d1 = r["r"]
        if u0 <= u <= u1 and d0 <= d <= d1:
            return r
    return None


def ceiling(r, d):
    """How high the room's ceiling is over its floor."""
    c = r["ceil"]
    return plan.veranda_ceiling(d) - FL if c == "veranda" else under_roof(d) if c == "roof" else c - FL


def under_roof(d):
    """The boards under the hall's tiles, over the floor."""
    return plan.hall_roof(d) - 0.1 - FL


class Side:
    """A stretch of a wall's face that looks into a room. It runs along `axis` from a0 to a1, at `at` across it, and looks
    along `sign` across it. `holes`: (from, to, bottom, top) in it."""

    def __init__(self, wall, room, axis, at, sign, a0, a1):
        self.wall, self.room, self.axis, self.at, self.sign, self.a0, self.a1 = wall, room, axis, at, sign, a0, a1
        self.holes = [(max(h[0], a0), min(h[1], a1), h[2] - FL, h[3] - FL) for h in (wall.holes if wall.along == axis else []) if h[1] > a0 and h[0] < a1]
        self.arch = wall.name == "a_porch_back" and sign > 0
        if self.arch:
            self.holes = []
        # Turned so the room is before it (-z), the wall at z 0: tools/sparrenhof_kit.py.
        self.turn = {("u", -1): 0, ("u", 1): 180, ("d", 1): 90, ("d", -1): -90}[(axis, sign)]
        self.flip = -1 if self.turn in (180, -90) else 1        # its own x runs against `axis`

    def place(self, k, a=0.0, y=0.0):
        u, d = (a, self.at) if self.axis == "u" else (self.at, a)
        return k.at(u, y, d, self.turn)

    def point(self, a, y):
        return (a, y, self.at) if self.axis == "u" else (self.at, y, a)

    def top(self, a):
        return ceiling(self.room, self.at if self.axis == "u" else a)

    def free(self, y0, y1, door=0.0, window=0.0):
        """The stretches of it without a hole between two heights, kept `door` / `window` metres off a hole's side."""
        cuts = []
        for a, b, lo, hi in self.holes:
            if lo < y1 and hi > y0:
                m = door if lo < 0.05 else window
                cuts.append((a - m, b + m))
        if self.arch:
            cuts.append((ARCH[0] - ARCH[2] - door, ARCH[0] + ARCH[2] + door))
        out, at = [], self.a0
        for a, b in sorted(cuts):
            if a - at > 0.03:
                out.append((at, a))
            at = max(at, b)
        if self.a1 - at > 0.03:
            out.append((at, self.a1))
        return out

    def span(self, a, b):
        """A stretch in its own x, from the lesser to the greater."""
        return (a, b) if self.flip > 0 else (-b, -a)


def sides():
    out = []
    for w in plan.WALLS:
        u0, u1, d0, d1 = w.box
        for axis, at, sign, a0, a1 in (("u", d0, -1, u0, u1), ("u", d1, 1, u0, u1), ("d", u0, -1, d0, d1), ("d", u1, 1, d0, d1)):
            i = 0 if axis == "u" else 2
            cuts = sorted({a0, a1, *[c for r in plan.ROOMS for c in r["r"][i:i + 2] if a0 < c < a1]})
            segs = []
            for p, q in zip(cuts, cuts[1:]):
                m = (p + q) / 2
                r = room_at(*((m, at + sign * 0.01) if axis == "u" else (at + sign * 0.01, m)))
                if r is None or q - p < 0.004:
                    continue
                if segs and segs[-1][0]["n"] == r["n"] and segs[-1][0]["ceil"] == r["ceil"] and abs(segs[-1][2] - p) < 1e-6:
                    segs[-1][2] = q
                else:
                    segs.append([r, p, q])
            out += [Side(w, r, axis, at, sign, p, q) for r, p, q in segs]
    return out


class Rooms:
    def __init__(self, low=False):
        self.low = low
        self.palette = Palette()
        self.faces, self.charts = [], []
        self.pieces, self.places = {}, []
        self.sides = sides()
        self.shell()
        self.woodwork()
        self.openings()
        self.roof_timber()
        self.doors()
        self.furniture()
        self.fittings()
        self.pieces = {n: k for n, k in self.pieces.items() if k.groups}         # (a room without skirtings has an empty one)
        self.places = [p for p in self.places if p["piece"] in self.pieces]

    # ------------------------------------------------------------ floors, walls, ceilings
    def chart(self, room, w, h, fine=1.0):
        self.charts.append(dict(room=room, w=w, h=h, fine=fine))
        return len(self.charts) - 1

    def face(self, room, mat, pts, n, uv, chart, at):
        self.faces.append(dict(room=room, mat=self.palette(mat), P=np.array(pts, float), N=np.array(n, float), uv=np.array(uv, float), chart=chart, at=np.array(at, float)))

    def shell(self):
        for r in plan.ROOMS:
            key, (u0, u1, d0, d1) = KEY[r["n"]], r["r"]
            c = self.chart(key, u1 - u0, d1 - d0)
            ring = [(u0, d0), (u1, d0), (u1, d1), (u0, d1)]
            self.face(key, FLOORS[r["floor"]], [(u, 0, d) for u, d in ring], (0, 1, 0), ring, c, [(u - u0, d - d0) for u, d in ring])
            for a, b in ([(d0, plan.F_RD), (plan.F_RD, d1)] if r["ceil"] == "roof" else [(d0, d1)]):
                ya, yb = ceiling(r, a), ceiling(r, b)
                long = math.hypot(b - a, yb - ya)
                c = self.chart(key, u1 - u0, long, 0.5)
                self.face(key, "ceiling_boards" if r["ceil"] == "roof" else "ceiling", [(u0, ya, a), (u1, ya, a), (u1, yb, b), (u0, yb, b)], (0, -(b - a), yb - ya),
                          [(u0, 0), (u1, 0), (u1, long), (u0, long)], c, [(0, 0), (u1 - u0, 0), (u1 - u0, long), (0, long)])
        for s in self.sides:
            self.wall(s)
        # The floor runs on in the wide openings between the bar, the lounge and the restaurant.
        for name, key in (("a_c", "bar"), ("c_e", "lounge")):
            w = plan.BY_NAME[name]
            a, b = w.holes[0][:2]
            u0, u1, d0, d1 = (*w.box[:2], a, b) if w.along == "d" else (a, b, *w.box[2:4])
            c = self.chart(key, u1 - u0, d1 - d0)
            ring = [(u0, d0), (u1, d0), (u1, d1), (u0, d1)]
            self.face(key, "floor_cream", [(u, 0, d) for u, d in ring], (0, 1, 0), ring, c, [(u - u0, d - d0) for u, d in ring])

    def wall(self, s):
        key, look = KEY[s.room["n"]], LOOK[s.room["n"]]
        bands = [(9, "brick_white")] if s.wall.name == "f_front" and s.sign > 0 else look["bands"]
        cuts = {s.a0, s.a1, *[c for h in s.holes for c in h[:2]]}
        if s.room["ceil"] == "roof" and s.axis == "d":
            cuts.add(plan.F_RD)
        arc = {}
        if s.arch:
            for i in range(17):
                t = math.pi * i / 16
                a = ARCH[0] - ARCH[2] * math.cos(t)
                arc[round(a, 6)] = ARCH[1] + ARCH[2] * math.sin(t)
            cuts |= set(arc)
        cuts = sorted(c for c in {round(c, 6) for c in cuts} if s.a0 - 1e-6 <= c <= s.a1 + 1e-6)
        c = self.chart(key, s.a1 - s.a0, max(s.top(a) for a in cuts))
        n = (0, 0, s.sign) if s.axis == "u" else (s.sign, 0, 0)

        def poly(ring, mat):
            self.face(key, mat, [s.point(a, y) for a, y in ring], n, ring, c, [(a - s.a0, y) for a, y in ring])
        for p, q in zip(cuts, cuts[1:]):
            tp, tq, mid = s.top(p), s.top(q), (p + q) / 2
            if arc and p in arc and q in arc:
                poly([(p, arc[p]), (q, arc[q]), (q, tq), (p, tp)], bands[-1][1])
                continue
            y, spans = 0.0, []
            for h in sorted((h for h in s.holes if h[0] < mid < h[1]), key=lambda h: h[2]):
                if h[2] > y + 1e-6:
                    spans.append((y, h[2]))
                y = max(y, h[3])
            spans.append((y, None))
            for lo, hi in spans:
                foot = lo
                for upto, mat in bands:
                    if hi is not None:
                        a = min(hi, upto)
                        if a > foot + 1e-6:
                            poly([(p, foot), (q, foot), (q, a), (p, a)], mat)
                            foot = a
                    elif upto < min(tp, tq):
                        if upto > foot + 1e-6:
                            poly([(p, foot), (q, foot), (q, upto), (p, upto)], mat)
                            foot = upto
                    elif max(tp, tq) > foot + 1e-6:
                        poly([(p, foot), (q, foot), (q, tq), (p, tp)], mat)
                        foot = 99

    # ------------------------------------------------------------ pieces and where they stand
    def kit(self, name, seed=7):
        k = Kit(self.low, seed, self.palette)
        self.pieces[name] = k
        return k

    def own(self, name, room, season=None):
        """A piece of a room alone, built where it stands."""
        k = self.kit(f"{name}:{room}")
        self.places.append(dict(piece=f"{name}:{room}", room=room, u=0.0, d=0.0, y=0.0, turn=0.0, season=season))
        return k

    def put(self, kind, u, d, turn=0.0, y=0.0, room=None, season=None, **more):
        """A piece of furniture in its place; the same piece is built once."""
        name = kind + (json.dumps(more, sort_keys=True) if more else "")
        if name not in self.pieces:
            k = self.kit(name, seed=len(self.pieces) + 11)
            if kind in MIRRORED:
                k.m = np.diag([-1.0, 1, 1, 1])
            things.DRAW[kind](k, more)
        if room is None:
            a = math.radians(turn)
            r = room_at(u + 0.12 * math.sin(a), d - 0.12 * math.cos(a)) or room_at(u, d)
            room = KEY[r["n"]]
        self.places.append(dict(piece=name, room=room, u=u, d=d, y=y, turn=turn, season=season))

    def woodwork(self):
        """Skirtings, panelling, rails and cornices along the walls."""
        kits = {}
        for s in self.sides:
            key, look = KEY[s.room["n"]], LOOK[s.room["n"]]
            k = kits.get(key) or kits.setdefault(key, self.own("woodwork", key))
            wood, h = look["wood"], look["bands"][0][0]
            with s.place(k):
                if wood:
                    for a, b in s.free(0, look["skirt"], 0.085, 0.0):
                        x0, x1 = s.span(a, b)
                        k.box(x0, x1, 0, look["skirt"], -0.018, 0, wood, r=0.006, skip="+z -y")
                if h < 3 and wood and not (s.wall.name == "f_front" and s.sign > 0):          # the rail on top of the low band
                    for a, b in s.free(h - 0.03, h + 0.03, 0.085, 0.03):
                        x0, x1 = s.span(a, b)
                        k.box(x0, x1, h - 0.035, h + 0.012, -0.024, 0, wood, r=0.007, skip="+z")
                        k.box(x0, x1, h + 0.008, h + 0.026, -0.036, 0, wood, r=0.006, skip="+z")
                if look["panels"]:
                    lo, hi = look["skirt"] + 0.075, h - 0.115
                    for a, b in s.free(0, h, 0.085, 0.03):
                        x0, x1 = s.span(a, b)
                        n = max(1, round((x1 - x0) / 0.66))
                        if x1 - x0 < 0.3:
                            continue
                        for i in range(n):
                            p, q = x0 + (x1 - x0) * i / n + 0.05, x0 + (x1 - x0) * (i + 1) / n - 0.05
                            w = 0.022
                            for box in ((p, q, lo, lo + w), (p, q, hi - w, hi), (p, p + w, lo + w, hi - w), (q - w, q, lo + w, hi - w)):
                                k.box(*box, -0.013, 0, wood, r=0.006, skip="+z")
                if look["cornice"]:
                    t = s.top(s.a0)
                    x0, x1 = s.span(s.a0, s.a1)
                    k.box(x0, x1, t - 0.05, t, -0.05, 0, "white_paint", r=0.012, skip="+z +y")
                    k.box(x0, x1, t - 0.085, t - 0.048, -0.022, 0, "white_paint", r=0.006, skip="+z")

    def openings(self):
        """The doors' and windows' inner frames, reveals and sills. (The outside model draws the outer frames.)"""
        kits = {}
        for s in self.sides:
            key, look, w = KEY[s.room["n"]], LOOK[s.room["n"]], s.wall
            k = kits.get(key) or kits.setdefault(key, self.own("frames", key))
            thick = (w.box[3] - w.box[2]) if s.axis == "u" else (w.box[1] - w.box[0])
            with s.place(k):
                for a, b, lo, hi in s.holes:
                    x0, x1 = s.span(a, b)
                    door = lo < 0.05
                    wide = x1 - x0 > 2.4 and door                            # an opening without a door
                    wood = "oak_dark" if wide else look["door"]
                    if w.outer:
                        deep = thick - 0.17                                  # from the frame outside to the room
                        if deep > 0.02:
                            paint = "white_paint" if look["door"] != "oak" else "plaster_white"
                            k.quad((x0, lo, 0), (0, 0, deep), (0, hi - lo, 0), (1, 0, 0), paint)
                            k.quad((x1, lo, 0), (0, 0, deep), (0, hi - lo, 0), (-1, 0, 0), paint)
                            k.quad((x0, hi, 0), (x1 - x0, 0, 0), (0, 0, deep), (0, -1, 0), paint)
                            if door:
                                k.box(x0, x1, -0.03, -0.004, -0.0, deep, "slate", r=0)
                            else:
                                k.box(x0 - 0.03, x1 + 0.03, lo - 0.028, lo + 0.004, -0.035, deep, "oak" if look["door"] == "oak" else "white_paint", r=0.006)
                    if door:                                                 # the architrave round it, on this side
                        f = 0.095 if wide else 0.08
                        for box in ((x0 - f, x0 + 0.004, 0, hi + f), (x1 - 0.004, x1 + f, 0, hi + f), (x0, x1, hi - 0.004, hi + f)):
                            k.box(*box, -0.02, 0, wood, r=0.006, skip="+z")
                            if not self.low:
                                x, X, y, Y = box
                                k.box(x if x < x0 else x if x == x0 else X - 0.02, x + 0.02 if x < x0 else X, y if x != x0 else Y - 0.02, Y, -0.03, -0.018, wood, r=0.005)
                    if not w.outer and door:                                 # half the lining through the wall, and half the sill under the leaf
                        t, half = 0.012, thick / 2                           # (the other half is the other room's: either may be drawn alone)
                        k.box(x0, x0 + t, 0, hi, 0, half, wood, r=0)
                        k.box(x1 - t, x1, 0, hi, 0, half, wood, r=0)
                        k.box(x0, x1, hi - t, hi, 0, half, wood, r=0)
                        if not wide:
                            k.box(x0, x1, -0.03, 0.004, 0, half, "oak_dark" if w.name in ("f_front",) else "slate", r=0)
                            for z0, z1 in self.stop(s, a, b):                # what the leaf shuts against
                                for box in ((x0 + t, x0 + 0.034, 0.004, hi - t), (x1 - 0.034, x1 - t, 0.004, hi - t), (x0 + 0.034, x1 - 0.034, hi - 0.034, hi - t)):
                                    k.box(*box, z0, z1, wood, r=0)
                    if not w.outer and s.sign > 0 and not door:              # the hall's window into the restaurant: small white panes
                        z0, z1, m = thick / 2 - 0.045, thick / 2 + 0.045, "white_paint"
                        for q0, q1, y0, y1 in ((x0, x0 + 0.05, lo, hi), (x1 - 0.05, x1, lo, hi), (x0 + 0.05, x1 - 0.05, hi - 0.05, hi), (x0 + 0.05, x1 - 0.05, lo, lo + 0.05)):
                            k.box(q0, q1, y0, y1, z0, z1, m, r=0.004)
                        for i in range(1, 4):
                            x = x0 + (x1 - x0) * i / 4
                            k.box(x - 0.012, x + 0.012, lo + 0.05, hi - 0.05, z0 + 0.02, z1 - 0.02, m, r=0.003)
                        for i in range(1, 4):
                            y = lo + (hi - lo) * i / 4
                            k.box(x0 + 0.05, x1 - 0.05, y - 0.012, y + 0.012, z0 + 0.021, z1 - 0.021, m, r=0.003)
                        for near, z in ((-0.03, 0.0), (thick - 0.0, thick + 0.03)):
                            k.box(x0 - 0.04, x1 + 0.04, lo - 0.03, lo + 0.002, near, thick / 2 if near < 0 else z, m, r=0.004)
                        for x, nx in ((x0, 1), (x1, -1)):
                            k.quad((x, lo, 0), (0, 0, thick), (0, hi - lo, 0), (nx, 0, 0), m)
                        k.quad((x0, hi, 0), (x1 - x0, 0, 0), (0, 0, thick), (0, -1, 0), m)
        self.arch()
        # The wide opening between the lounge and the restaurant: a timber post, and the beam it carries.
        k = kits["lounge"]
        k.box(10.3, 10.5, 0, 2.45 - FL - 0.012, 8.61, 8.87, "timber", r=0.012)

    @staticmethod
    def stop(side, a, b):
        """The strip a door shuts against, as depths in the wall from this side's face: on the side it doesn't open to, drawn by
        both rooms (a hair thinner by the one it opens into). None for a door that swings both ways."""
        i = 1 if side.axis == "u" else 0
        for d in plan.DOORS:
            l = d["leaves"][0]
            if d["wall"] != side.wall.name or d.get("both") or not a - 0.05 < l["a"][1 - i] < b + 0.05:
                continue
            e = [q - p for p, q in zip(l["a"], l["b"])]
            opens = (-e[1], e[0])[i] * l["swing"] > 0                        # towards more u or d
            z = abs(side.at - l["a"][i])
            if opens == (side.sign > 0):
                return [(z + 0.028, z + 0.056)]
            return [(z - 0.057, z - 0.027)]
        return []

    def doors(self):
        """The doors' leaves, each where it stands at the start of a game (the game swings them: `door` says which one it is)."""
        for d in plan.DOORS:
            h = d["y"][1] - d["y"][0]
            for i, l in enumerate(d["leaves"]):
                (au, ad), (bu, bd) = l["a"], l["b"]
                w = math.hypot(bu - au, bd - ad)
                eu, ed = (bu - au) / w, (bd - ad) / w
                turn = math.degrees(math.atan2(ed, eu)) + (math.degrees(1.6 * l["swing"]) if d.get("open") else 0)
                outer = plan.OUT.get(d["wall"])
                # What is on its two sides: -z of the piece is (ed, -eu) in the plan, as the leaf stands shut.
                faces, out, rooms = [], 0, []
                for s in (-1, 1):
                    way = (-ed * s, eu * s)
                    if outer and way[0] * outer[0] + way[1] * outer[1] > 0:
                        out = s
                        faces.append(None)
                        continue
                    r = next(r for r in (room_at((au + bu) / 2 + way[0] * q, (ad + bd) / 2 + way[1] * q) for q in (0.15, 0.3, 0.6)) if r)
                    rooms.append(KEY[r["n"]])
                    faces.append([LOOK[r["n"]]["door"], None])
                style = "glazed" if l["glass"] and outer else "grid" if l["glass"] else "steel" if d["id"] == "spar-back" else "flush" if d.get("both") else "panel"
                if outer:
                    mine = ["black_metal", l["color"]] if l["glass"] else ["metal_paint_door", l["color"]]
                    theirs = ["black_metal", l["color_out"] or l["color"]] if l["glass"] else ["metal_paint_door", l["color_out"] or l["color"]]
                    faces = [theirs if f is None else mine for f in faces]
                more = dict(w=round(w, 3), h=round(h, 3), style=style, near=faces[0], far=faces[1], out=out)
                if not outer:
                    more["inner"] = True
                if len(d["leaves"]) > 1:
                    more["double"] = True
                if not l["handle"] or (style == "grid" and i):
                    more["handle"] = False
                self.put("door_leaf", au, ad, turn, 0.0, rooms[0], **more)
                self.places[-1]["door"] = [d["id"], i]

    def arch(self):
        """The arched way in, from inside: its splayed side, a moulding round it, the glass over the door."""
        k = self.own("arch", "bar")
        u, y, r = ARCH
        t = np.linspace(0, math.pi, 7 if self.low else 17)
        face, back = 1.32, 1.185

        def splay(s, v):
            """From one foot over the top to the other (s), from the room's face to the screen (v)."""
            rr = r + (0.8 - r) * v
            d = face + (back - face) * v
            q = s * 3
            if q < 1:
                return u - rr, y * q, d
            if q > 2:
                return u + rr, y * (3 - q), d
            a = math.pi * (q - 1)
            return u - rr * math.cos(a), y + rr * math.sin(a), d
        k.sheet(splay, 60, 1, "plaster_cream", out=None)
        # its normals look to the middle of the arch
        g = k.groups["things"]
        P, N = g["P"][-1], g["N"][-1]
        if ((np.array([u, y, face]) - P) * N).sum() < 0:
            g["N"][-1] = -N
            g["F"][-1] = g["F"][-1][:, ::-1]
        line = [(u - r - 0.03, 0, face), (u - r - 0.03, y, face), *[(u - (r + 0.03) * math.cos(a), y + (r + 0.03) * math.sin(a), face) for a in t[1:-1] if u - (r + 0.03) * math.cos(a) < 6.22]]
        k.sweep(np.array(line) + np.array([0, 0, 0.008]), (0.014, 0.03), "white_paint", "rect", up=(0, 0, 1), worn=0.006)
        k.box(u - 0.8, 6.24, -0.03, -0.004, 1.14, 1.325, "slate", r=0)
        with k.into("things:glass"):
            cu, cy, cr, foot = GLASS_FAN
            a0 = math.asin((foot - cy) / cr)
            ring = [(cu + cr * math.cos(a), cy + cr * math.sin(a)) for a in np.linspace(a0, math.pi - a0, 13)]
            k.add([(p, q, 1.15) for p, q in ring], [(0, 0, 1)] * 13, ring, [(0, i, i + 1) for i in range(1, 12)], "glass")

    def roof_timber(self):
        """Beams: under the bar's ceiling, along the restaurant, and the hall's open roof."""
        k = self.own("beams", "bar")
        for d in (3.55, 5.62):
            k.box(0.3, 6.24, 2.70 - 0.13, 2.70, d - 0.07, d + 0.07, "oak_dark", r=0.01, skip="+y")
        k = self.own("beams", "restaurant")
        r = next(r for r in plan.ROOMS if r["n"] == "Restaurant")
        d0, d1 = r["r"][2], r["r"][3]
        line = [(10.4, ceiling(r, d) - 0.085, d) for d in np.linspace(d0, d1, 15)]
        k.sweep(line, (0.09, 0.11), "timber", "rect", worn=0.012)
        for d, s in ((d1 - 0.075, -1),):
            k.box(10.4 - 0.075, 10.4 + 0.075, 0, ceiling(r, d) - 0.17, d - 0.075, d + 0.075, "timber", r=0.01)
            k.sweep([(10.4, ceiling(r, d) - 0.72, d + s * 0.05), (10.4, ceiling(r, d) - 0.17, d + s * 0.58)], (0.045, 0.045), "timber", "rect", worn=0.008)
        things.hops(k, [(10.4 + 0.13 * math.sin(i * 1.7), ceiling(r, d) - 0.2 - 0.05 * abs(math.sin(i * 1.05)), d) for i, d in enumerate(np.linspace(d0 + 0.3, d1 - 0.75, 22))])
        k = self.own("beams", "hall")
        roof = under_roof
        u0, u1, d0, d1 = next(r["r"] for r in plan.ROOMS if r["n"] == "Party hall")
        for u in TRUSSES:
            for a, b in ((d0, plan.F_RD), (plan.F_RD, d1)):                       # the rafters under the boards
                k.sweep([(u, roof(a) - 0.08, a), (u, roof(b) - 0.08, b)], (0.08, 0.06), "timber", "rect", worn=0.01)
            k.sweep([(u, TIE, self.eaves(TIE)[0]), (u, TIE, self.eaves(TIE)[1])], (0.09, 0.065), "timber", "rect", worn=0.01)
            k.sweep([(u, TIE + 0.08, plan.F_RD), (u, roof(plan.F_RD) - 0.1, plan.F_RD)], (0.06, 0.06), "timber", "rect", up=(1, 0, 0), worn=0.008)
            for s in (-1, 1):
                d = plan.F_RD + s * 1.75
                k.sweep([(u, TIE + 0.28, plan.F_RD + s * 0.05), (u, roof(d) - 0.14, d)], (0.05, 0.045), "timber", "rect", worn=0.008)
            if not self.low:
                k.box(u - 0.075, u + 0.075, TIE - 0.13, TIE + 0.3, plan.F_RD - 0.05, plan.F_RD + 0.05, "black_metal", r=0.004)     # its iron strap
        for d in (*np.linspace(d0 + 1.3, plan.F_RD - 1.5, 2), *np.linspace(plan.F_RD + 1.6, d1 - 1.4, 3)):                # the purlins
            k.sweep([(u0, roof(d) - 0.055, d), (u1, roof(d) - 0.055, d)], (0.055, 0.04), "timber", "rect", worn=0.008)
        k.sweep([(u0, roof(plan.F_RD) - 0.07, plan.F_RD), (u1, roof(plan.F_RD) - 0.07, plan.F_RD)], (0.08, 0.05), "timber", "rect", worn=0.01)

    @staticmethod
    def eaves(y):
        """Where the hall's roof comes down to this height over the floor: its two d."""
        return plan.F[2] + (y + 0.1 + FL - plan.F_EAVE0) / plan.F_K0, plan.F_RD + (plan.F_RIDGE - y - 0.1 - FL) / plan.F_K1

    def furniture(self):
        for t in plan.THINGS:
            more = {k: v for k, v in t.items() if k not in ("kind", "u", "d", "turn", "y", "solid", "out", "season")}
            u, d = t["u"], t["d"]
            if t["kind"] == "floor_vase":
                more["dry"] = u > 5
            if "out" in t:                                                       # a chair round a table's middle, looking to it
                a = math.radians(t["turn"])
                u, d = u + t["out"] * math.sin(a), d - t["out"] * math.cos(a)
                self.put(t["kind"], u, d, t["turn"] + 180, t["y"], **more)
                continue
            room = {"counter": "bar", "stage": "hall"}.get(t["kind"])
            self.put(t["kind"], u, d, t["turn"], t["y"], room, t.get("season"), **more)
        self.put("glass_rack", 0, 0, room="bar")
        self.put("pot_plant", 13.85, 25.75, season="!christmas")

    def fittings(self):
        """Lamps, pictures, radiators, mats: what hangs and lies about. Nothing of it stands in anyone's way."""
        put, bar, lounge, back = self.put, 2.70, 2.60, 2.25
        rest = next(r for r in plan.ROOMS if r["n"] == "Restaurant")
        # the bar
        for u in (1.55, 3.4):
            put("pendant", u, 1.12, y=1.62, r=0.17, up=round(bar - 1.62, 3), mat="brass")
        put("pendant", 2.0, 4.35, y=1.88, r=0.24, up=round(bar - 1.88, 3), mat="black_metal")
        for u, d in ((5.54, 2.35), (3.75, 2.55), (5.1, 4.55), (3.6, 4.55), (0.95, 2.35), (2.4, 6.35), (3.5, 6.35), (4.6, 6.35), (5.7, 6.35), (2.7, 8.25), (3.8, 8.25), (4.9, 8.25), (5.75, 8.25), (0.95, 8.3), (-0.2, 5.0), (-0.2, 8.45)):
            put("spot", u, d, y=bar)
        put("radiator", 2.475, 0.3, 180, long=1.9)
        put("sill_things", 2.475, 0.225, 180, 0.815, long=2.2, seed=3)
        put("door_mat", 5.54, 1.86, w=1.25, h=0.8)
        put("door_mat", 0.78, 3.0, 90, w=0.85, h=0.6)
        for u, d, turn, w, h, y, pic in ((0.3, 1.3, 90, 0.5, 0.62, 1.62, 3), (0.3, 1.98, 90, 0.42, 0.42, 1.7, 7), (0.3, 3.86, 90, 0.36, 0.46, 1.64, 9), (-0.7, 8.4, 90, 0.5, 0.62, 1.62, 5),
                                         (6.24, 2.32, -90, 0.72, 0.9, 1.68, 0), (4.54, 0.8, -90, 0.42, 0.54, 1.66, 11)):
            self.picture(u, d, turn, y, w, h, pic, "black_wood")
        put("chalkboard", 1.25, 9.0, 0, 1.68)
        # the lounge
        for u in (7.7, 9.6, 11.5):
            put("pendant", u, 2.92, y=1.55, r=0.15, up=round(lounge - 1.55, 3), mat="brass")
        for u in (9.1, 9.7):
            put("pendant", u, 5.55, y=1.86, r=0.14, up=round(lounge - 1.86, 3), mat="black_metal")
        put("pendant", 12.0, 5.7, y=1.92, r=0.25, up=round(lounge - 1.92, 3), mat="black_metal")
        for u, d in ((7.5, 4.6), (7.5, 6.5), (9.7, 7.55), (11.9, 7.6), (13.0, 3.1), (11.6, 4.1), (9.6, 4.1)):
            put("spot", u, d, y=lounge)
        for u, d, turn, w, h, y, pic in ((10.05, 1.91, 180, 0.62, 0.46, 1.78, 1), (10.95, 1.91, 180, 0.42, 0.54, 1.76, 8), (11.95, 1.91, 180, 0.74, 0.54, 1.78, 4), (12.95, 1.91, 180, 0.46, 0.6, 1.76, 12),
                                         (6.54, 2.55, 90, 0.52, 0.66, 1.76, 6), (7.55, 8.59, 0, 0.95, 0.68, 1.76, 2), (13.54, 7.75, -90, 0.5, 0.64, 1.76, 10)):
            self.picture(u, d, turn, y, w, h, pic, "brass" if pic in (2, 4) else "oak_dark")
        put("radiator", 13.54, 6.21, -90, long=1.1)
        # the restaurant
        for u, d in ((8.45, 9.75), (8.0, 12.2), (8.9, 12.2), (8.0, 14.36), (8.9, 14.36), (11.25, 10.6), (11.25, 13.5), (12.55, 9.4), (12.0, 12.05), (12.55, 14.85)):
            put("spot", u, d, y=round(ceiling(rest, d) - 0.002, 4), w=1.7)
        for u, d, turn in ((7.25, 8.89, 180), (12.95, 8.89, 180), (6.54, 9.95, 90), (6.54, 12.45, 90), (6.54, 15.05, 90), (7.25, 15.43, 0), (13.2, 15.43, 0)):
            put("cage_lamp", u, d, turn, 1.72)
        self.picture(6.54, 13.9, 90, 1.5, 1.05, 0.7, 13, "oak")
        put("door_mat", 13.25, 10.59, 90, w=1.7, h=0.55)
        put("door_mat", 13.25, 13.49, 90, w=1.7, h=0.55)
        # the hall
        roof = under_roof
        for u in (3.9, 7.0, 10.1, 13.2):
            put("pendant", u, plan.F_RD, y=2.72, r=0.32, up=round(roof(plan.F_RD) - 0.15 - 2.72, 3), mat="black_metal", w=2.4)
        for u, d, turn in ((6.9, 15.68, 180), (13.4, 15.68, 180), (2.3, 15.68, 180), (14.9, 16.7, -90), (14.9, 19.78, -90), (14.9, 22.08, -90), (14.9, 24.68, -90), (2.3, 26.7, 0), (5.2, 26.7, 0), (11.3, 26.7, 0)):
            put("wall_lamp", u, d, turn, 1.62)
        for u, d, turn, long in ((8.6, 15.68, 180, 1.1), (12.0, 15.68, 180, 1.1), (14.9, 20.93, -90, 1.3), (14.9, 25.53, -90, 0.9)):
            put("radiator", u, d, turn, long=long)
        for d, tilt, colour in ((18.9, 17, (1.0, 0.56, 0.3)), (20.5, 27, (1.0, 0.72, 0.5)), (22.1, 27, (1.0, 0.72, 0.5)), (23.7, 17, (1.0, 0.56, 0.3))):  # the curtain, and the band
            put("par", TRUSSES[0] + 0.12, d, -90, TIE - 0.16, tilt=tilt, colour=colour)
        k = self.own("stage_bar", "hall")
        k.sweep([(TRUSSES[0] + 0.12, TIE - 0.16, 18.2), (TRUSSES[0] + 0.12, TIE - 0.16, 24.3)], 0.024, "black_metal", sides=9)
        put("mirror_ball", TRUSSES[2], 21.9, y=2.36, r=0.2, up=round(TIE - 0.09 - 2.36, 3))
        k = self.own("strings", "hall")
        ends = [*TRUSSES, 14.86]
        for i in range(len(ends) - 1):
            for j, (da, db) in enumerate(((17.2, 24.6), (24.6, 17.2))):
                things.string_lights(k, (ends[i], TIE - 0.1, da), (ends[i + 1], TIE - 0.1 if i < 3 else min(TIE - 0.1, roof(db) - 0.12), db), 0.32, 6 if self.low else 12, i * 2 + j)
        put("extinguisher", 9.75, 26.7, 0, 0.55)
        put("door_mat", 14.4, 18.43, 90, w=1.5, h=0.6)
        put("door_mat", 14.4, 23.43, 90, w=1.5, h=0.6)
        # the passage, the toilets, the kitchen
        for d in (10.2, 12.4, 14.5):
            put("globe", -0.1, d, y=back)
        for d in (10.1, 11.9):
            put("globe", 1.4, d, y=back)
        for d, w, h, pic in ((12.62, 0.4, 0.5, 14), (13.5, 0.5, 0.4, 1), (14.4, 0.4, 0.5, 8)):
            self.picture(0.55, d, -90, 1.6, w, h, pic, "oak_dark")
        put("door_mat", -0.38, 14.35, 90, w=0.8, h=0.55)
        put("extinguisher", -0.75, 10.4, 90, 0.55)
        for u, d, turn in ((3.35, 11.0, 90), (3.35, 13.9, 90), (5.3, 10.8, 90), (5.3, 13.6, 90), (1.45, 14.1, 0)):
            put("light_panel", u, d, turn, back)
        # Christmas: spruce green with lights over the mantelpiece, along the display window and the hall's beams
        k = self.own("green", "bar", "christmas")
        with k.at(-0.7, 0, 7.05, 90):
            things.garland(k, curve([(-0.75, 0.86, -0.3), (-0.74, 1.12, -0.29), (-0.38, 1.03, -0.31), (0.0, 1.11, -0.3), (0.38, 1.03, -0.31), (0.74, 1.12, -0.29), (0.75, 0.84, -0.3)], 5), 0.065)
        things.garland(k, [(u, 2.47 - 0.13 * abs(math.sin((u - 1.22) / 2.5 * 3 * math.pi)), 0.34) for u in np.linspace(1.22, 3.72, 25)], 0.06, seed=12)
        k = self.own("green", "lounge", "christmas")
        things.garland(k, [(6.6, 2.24 - 0.12 * abs(math.sin((d - 3.12) / 2.86 * 3 * math.pi)), d) for d in np.linspace(3.12, 5.98, 25)], 0.055, seed=13)
        k = self.own("green", "hall", "christmas")
        for i, u in enumerate(TRUSSES):
            things.garland(k, [(u, TIE - 0.1 - 0.2 * abs(math.sin((d - 16.9) / 7.9 * 4 * math.pi)), d) for d in np.linspace(16.9, 24.8, 41)], 0.06, seed=20 + i)

    def picture(self, u, d, turn, y, w, h, pic, frame):
        self.put("picture", u, d, turn, y, w=w, h=h, mat=frame, pic=pic)

    # ------------------------------------------------------------ what the next tool takes
    def pack(self, size=2048, pad=2):
        """Where each chart lies on the light's picture: (x, y) in texels, and the texels a metre."""
        def fit(dens):
            boxes = sorted(((math.ceil(c["h"] * c["fine"] * dens) + 2 * pad, math.ceil(c["w"] * c["fine"] * dens) + 2 * pad, i) for i, c in enumerate(self.charts)), reverse=True)
            boxes = [(max(h, w), min(h, w), i, w > h) for h, w, i in boxes]          # laid on their long side
            boxes.sort(key=lambda b: (-b[1], -b[0]))
            shelves, out, y = [], {}, 0
            for long, short, i, along in boxes:
                for s in shelves:
                    if s[2] + long <= size and short <= s[1]:
                        break
                else:
                    if y + short > size or long > size:
                        return None
                    s = [y, short, 0]
                    shelves.append(s)
                    y += short
                out[i] = (s[2], s[0], along)
                s[2] += long
            return out
        lo, hi = 10.0, 120.0
        for _ in range(30):
            mid = (lo + hi) / 2
            if fit(mid):
                lo = mid
            else:
                hi = mid
        return fit(lo), lo, pad


MIRRORED = {"drums", "keyboard"}    # drawn as the audience's left and right: who plays them sits behind, looking at us
TRUSSES = (2.4, 5.5, 8.6, 11.7)     # the hall's trusses, along u
TIE = 2.85                          # their tie beams over the floor


def world(P, N=None):
    """Points (u, y over the floor, d) in the model's own frame, as the outside's: x and z of the game less the origin, y over
    its ground. The plan is a mirror image of the game's x and z, so triangles turn round."""
    P = np.asarray(P, float)
    x = plan.CORNER[0] - plan.ORIGIN[0] + plan.UVEC[0] * P[..., 0] + plan.DVEC[0] * P[..., 2]
    z = plan.CORNER[1] - plan.ORIGIN[1] + plan.UVEC[1] * P[..., 0] + plan.DVEC[1] * P[..., 2]
    return np.stack([x, P[..., 1] + FL, z], -1)


def world_way(N):
    N = np.asarray(N, float)
    return np.stack([plan.UVEC[0] * N[..., 0] + plan.DVEC[0] * N[..., 2], N[..., 1], plan.UVEC[1] * N[..., 0] + plan.DVEC[1] * N[..., 2]], -1)


def corners(rooms, glass=False):
    """Every piece in its place, in order: (place, its group, whether its outline is cut, points, normals), in the model's own
    frame. The light tool writes a number a corner in this order."""
    for p in rooms.places:
        a = math.radians(p["turn"])
        ry = np.array([[math.cos(a), 0, -math.sin(a)], [0, 1, 0], [math.sin(a), 0, math.cos(a)]])
        for name, g in rooms.pieces[p["piece"]].groups.items():
            if name.endswith(":glass") != glass:
                continue
            P = np.concatenate(g["P"]) @ ry.T + np.array([p["u"], p["y"], p["d"]])
            yield p, g, name.endswith(":cut"), world(P), world_way(np.concatenate(g["N"]) @ ry.T)


if __name__ == "__main__":
    for low in (False, True):
        r = Rooms(low)
        tri = {n: {g: sum(len(f) for f in v["F"]) for g, v in k.groups.items()} for n, k in r.pieces.items()}
        by = {}
        for p in r.places:
            by[p["room"]] = by.get(p["room"], 0) + sum(tri[p["piece"]].values())
        at, dens, _ = r.pack()
        area = sum(c["w"] * c["h"] for c in r.charts)
        print(f"{'light' if low else 'full'}: {len(r.faces)} faces on {len(r.charts)} charts ({area:.0f} m2, {dens:.1f} texels a metre), {len(r.pieces)} pieces in {len(r.places)} places, "
              f"{sum(sum(t.values()) for t in tri.values())} triangles built, {sum(by.values())} shown {by}, {len(r.palette.rows)} colours, "
              f"{sum(len(r.pieces[p['piece']].lamps) for p in r.places)} lamps")
