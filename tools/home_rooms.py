"""The rooms of a home that opens with a code, with their light worked out beforehand: what a home's own tool (in the private
companion repository) puts them together with. No home's data is in here.

Such a tool makes a `Home`, tells it where the home lies, its walls and its rooms, builds the furniture with the shapes of
tools/sparrenhof_kit.py and calls `save(work)`. Then, for every home the same:

  blender -b --python-exit-code 1 -P tools/home_light.py -- <work>        the light (and with --seen what shines in it)
  tools/.venv python tools/home_pack.py <work> web/.private/<id>_rooms.bin the one file the game reads

The game draws it with web/src/world/homeRooms.ts, on Medium and up, in place of the home's plain inside; Low and phones keep
the plain one. The file is private: it is sealed as the home's inside is (tools/private_data.mjs) and only a player with the
right gets it (GET /api/home/:id/rooms, web/server/homes.mjs).

Axes: u along the front, y up from the ground floor's finish, d from the front into the house, in metres. Seen from above u, d
and the game's x, z lie as in a mirror: `u` x `d` turns the other way than x, z do (checked).

Two kinds of things, for two kinds of light:
- faces: floors, walls and ceilings, worked out from the walls (solid blocks in plan, each with a foot and a head) and the
  rooms (areas in plan that meet in the middle of the walls); their light goes on one picture;
- pieces: all else, built of triangles, with the light in their corners. A piece is built once and stands in one or more
  places. A piece that players can move (`loose`) is not in here at all: the home draws it itself and asks the rooms for the
  light round it (homeRooms.ts lightAt).
"""
import copy
import json
import math
from pathlib import Path

import numpy as np
import shapely
from shapely import affinity  # noqa: F401  (for the homes' tools)
from shapely.geometry import LineString, MultiPolygon, Point, Polygon, box
from shapely.geometry.polygon import orient
from shapely.ops import unary_union

from sparrenhof_kit import MATS as CAFE_MATS
from sparrenhof_kit import Kit, Palette, srgb

EPS = 1e-4
# What a thing can be made of: the café's (web/src/world/cafeRoomsLook.ts), then a home's own (homeLook.ts). The order is
# the file's; new ones at the end.
KINDS = ["plain", "wood", "paint", "metal_paint", "metal", "gloss", "leather", "cloth", "wax", "marble", "mirror", "wicker", "leaves", "needles", "shade", "glow", "glow_soft",
         "fire", "flame", "glass", "picture", "tile_cream", "tile_marbled", "tile_quarry", "tile_wall", "boards", "boards_wall", "boards_ceiling", "plaster", "plaster_rough", "brick_painted",
         "oak", "matt", "quartz", "linen", "boucle", "rug", "sheer", "pages", "concrete", "tile_big", "tile_stone", "tile_stick", "planks", "limewash", "water",
         "planks_d", "knit", "tile_slab", "terrazzo", "oak_up", "veneer",
         "travertine", "tile_cloudy", "tile_plank", "washed", "suede", "marble_warm"]                      # tools/home_country.py's (web/src/world/homeLookCountry.ts)
GLOWS = {"glow", "glow_soft", "fire", "flame", "shade"}      # what shines itself: no light falls on it, and it stops none
KINDS += ["edge",      # a frame's paint with the joint beside its leaf drawn in it
          "clock"]     # dark glass with the time behind it

# name: (colour, kind, roughness, metalness): more than the café's.
MATS = {
    **CAFE_MATS,
    # the rooms' own faces
    "plaster_white": ("#ece9e2", "plaster", 0.88, 0), "plaster_warm": ("#e2dbcd", "plaster", 0.88, 0), "ceiling": ("#f0eee9", "plaster", 0.92, 0),
    "limewash_green": ("#6f7a6c", "limewash", 0.92, 0), "limewash_blue": ("#66737c", "limewash", 0.92, 0), "limewash_clay": ("#b0998a", "limewash", 0.92, 0), "limewash_sand": ("#cbbda6", "limewash", 0.92, 0),
    "tile_grey": ("#b9b7b1", "tile_big", 0.3, 0), "tile_bath": ("#c3bdb2", "tile_stone", 0.42, 0), "tile_dark": ("#53534f", "tile_stone", 0.4, 0), "tile_stick": ("#d8d3c6", "tile_stick", 0.16, 0),
    "planks": ("#b8936a", "planks", 0.5, 0), "planks_d": ("#b8936a", "planks_d", 0.5, 0),
    # joinery
    "oak_light": ("#b58f64", "oak", 0.5, 0), "oak_smoked": ("#6d5239", "oak", 0.5, 0), "oak_table": ("#a47c50", "oak", 0.46, 0), "walnut": ("#6a4a32", "oak", 0.45, 0),
    "graphite": ("#2c2e30", "matt", 0.5, 0), "slate": ("#43474a", "matt", 0.46, 0), "matt_white": ("#e6e4de", "matt", 0.42, 0), "matt_sand": ("#c9bfae", "matt", 0.5, 0), "matt_sage": ("#8b9484", "matt", 0.5, 0), "gap": ("#0d0e0f", "matt", 0.9, 0), "seal": ("#b4b1aa", "matt", 0.7, 0),
    "door_white": ("#e9e7e1", "matt", 0.4, 0), "quartz": ("#dedbd4", "quartz", 0.22, 0), "quartz_grey": ("#8f8d88", "quartz", 0.3, 0), "concrete": ("#8d8b86", "concrete", 0.7, 0),
    "black_glass": ("#0b0c0e", "gloss", 0.05, 0), "anthracite": ("#26282b", "metal_paint", 0.45, 0), "gunmetal": ("#3a3c3f", "metal", 0.34, 1), "door_edge": ("#e9e7e1", "edge", 0.4, 0),
    "clock_glass": ("#0b0c0e", "clock", 0.05, 0),
    # cloth
    "linen_natural": ("#cfc6b4", "linen", 0.95, 0), "linen_white2": ("#e4e0d6", "linen", 0.95, 0), "linen_grey": ("#8f9094", "linen", 0.95, 0), "linen_sage": ("#8d9583", "linen", 0.95, 0), "linen_rust": ("#a05a3c", "linen", 0.95, 0),
    "linen_navy": ("#36424f", "linen", 0.95, 0), "linen_ochre": ("#b98a45", "linen", 0.95, 0), "sheer": ("#ece8df", "sheer", 0.95, 0),
    "boucle": ("#d9d2c4", "boucle", 0.98, 0), "boucle_blue": ("#667480", "boucle", 0.98, 0), "boucle_grey": ("#8b8984", "boucle", 0.98, 0),
    "rug_sand": ("#c7bba6", "rug", 1.0, 0), "rug_grey": ("#85868a", "rug", 1.0, 0), "rug_ink": ("#4b545d", "rug", 1.0, 0), "towel": ("#d8d2c6", "boucle", 1.0, 0), "towel_grey": ("#74777a", "boucle", 1.0, 0),
    "knit_cream": ("#dcd4c4", "knit", 1.0, 0), "knit_grey": ("#7d8084", "knit", 1.0, 0), "knit_rust": ("#a2603f", "knit", 1.0, 0), "knit_sage": ("#87907c", "knit", 1.0, 0),
    # small things
    "paper": ("#e7e2d6", "pages", 0.9, 0), "water": ("#c8dadb", "water", 0.04, 0), "ceramic_sand": ("#c6b59c", "gloss", 0.5, 0), "ceramic_black": ("#242424", "gloss", 0.45, 0), "clay": ("#a9836a", "concrete", 0.9, 0),
    "mirror": ("#f1f4f3", "mirror", 0.02, 1),
    "bulb_warm": ("#ffd7a2", "glow", 0.4, 0), "strip_warm": ("#ffdcae", "glow", 0.4, 0), "shade_linen": ("#f0dfc2", "shade", 0.8, 0), "opal": ("#fbe8cc", "shade", 0.3, 0),
}


def unit2(v):
    n = math.hypot(*v)
    return (v[0] / n, v[1] / n)


def polygons(g, least=1e-5):
    """The polygons in a shape, without crumbs."""
    if g.is_empty:
        return []
    return [p for p in getattr(g, "geoms", [g]) if p.geom_type == "Polygon" and p.area > least]


def lines(g, least=1e-3):
    if g.is_empty:
        return []
    return [p for p in getattr(g, "geoms", [g]) if p.geom_type == "LineString" and p.length > least]


def tidy(g):
    """On a grid of a tenth of a millimetre, without points on straight edges."""
    return shapely.set_precision(g, 1e-4).simplify(5e-5)


class Room:
    def __init__(self, key, area, y0, y1, floor, ceiling, walls, eye, box_, sill, skirt):
        self.key, self.area, self.y0, self.y1 = key, tidy(area), y0, y1
        self.floor, self.ceiling, self.sill, self.skirt = floor, ceiling, sill, skirt
        self.paint = []                 # (what part of a wall, what it is made of), the first that fits
        self.walls = walls
        u0, d0, u1, d1 = self.area.bounds
        self.box = box_ or (u0, u1, d0, d1)
        if eye is None:
            p = self.area.representative_point()
            eye = (p.x, y0 + 1.5, p.y)
        self.eye = eye
        self.recess = []                # what belongs to it in the thickness of the outer walls: the windows' and doors' reveals


class Home:
    def __init__(self, key, origin, corner, u, d, ground, seed=11):
        """`origin`: (x, z) in the world the rooms are placed from (the home's model's); `corner`: where u = d = 0 lies from
        there; `u`, `d`: their ways in the world (x, z); `ground`: the height of the ground floor's finish in the world."""
        self.key, self.origin, self.corner, self.uvec, self.dvec, self.ground = key, tuple(origin), tuple(corner), unit2(u), unit2(d), ground
        assert self.uvec[0] * self.dvec[1] - self.uvec[1] * self.dvec[0] < -0.999, "u and d lie as in a mirror: u along the front as you stand before it, d away from you"
        self.palette = Palette(MATS)
        self.solids, self.rooms, self.windows, self.doors = [], [], [], []
        self.faces, self.charts, self.blocks, self.tops = [], [], [], []
        self.pieces, self.places = {}, []
        self.covered, self.leaves = [], []
        self.seed = seed
        # What stands round it while it is lit: models of the repository, dict(glb=, lift= (its floor's height in the model, turned
        # round), drop= (meshes left out), grey= (how pale)), boxes, dict(box=[u0, u1, y0, y1, d0, d1], grey=), open ground, dict(ground= (its height), grey=).
        self.outside = []
        self.bright = 1.0               # how far the eye keeps open for the daylight in there: less in a pale house full of glass
        self.watts = 1.0                # how strong all its lamps are, next to the ones tools/home_light.py knows
        self.by_day = {}                # how far a room's lamps are on by day (0 to 1), where the daylight it gets shouldn't decide (home_pack.py)
        self.sky = {}                   # how many times more of the sky's light a room gets than comes in, where home_pack.py shouldn't decide: a number, or [(y, times) ...] up a stairwell
        self.air = {}

    # ------------------------------------------------------------ the frame
    def world(self, P):
        """(u, y, d) in the home's own frame: the game's x, y, z from `origin` and the floor."""
        P = np.asarray(P, float)
        x = self.corner[0] + self.uvec[0] * P[..., 0] + self.dvec[0] * P[..., 2]
        z = self.corner[1] + self.uvec[1] * P[..., 0] + self.dvec[1] * P[..., 2]
        return np.stack([x, P[..., 1], z], -1)

    def world_way(self, N):
        N = np.asarray(N, float)
        return np.stack([self.uvec[0] * N[..., 0] + self.dvec[0] * N[..., 2], N[..., 1], self.uvec[1] * N[..., 0] + self.dvec[1] * N[..., 2]], -1)

    # ------------------------------------------------------------ what the home's tool says
    def solid(self, area, y0, y1):
        """A wall, a floor between two storeys, a lintel: what is not air, in plan, from y0 to y1."""
        if not area.is_empty:
            self.solids.append((tidy(area), round(y0, 4), round(y1, 4)))

    def room(self, key, area, y0, y1, floor, ceiling="ceiling", walls="plaster_white", eye=None, box=None, sill="quartz", skirt=0.07):
        """A room: its area in plan, to the middle of its walls (or to where it meets the next); from its floor to its ceiling;
        what its floor, ceiling and walls are made of. `eye`: where it is seen from for its reflections; `box`: the walls they
        are thrown on (u, u, d, d), when the area's own bounds are not it. `skirt`: how high its skirting is (0: none)."""
        r = Room(key, area, round(y0, 4), round(y1, 4), floor, ceiling, walls, eye, box, sill, skirt)
        self.rooms.append(r)
        return r

    def by(self, key):
        return next(r for r in self.rooms if r.key == key)

    def paint(self, key, mat, u=None, d=None, y=None, way=None):
        """A part of a room's walls made of something else: between two u, d or y, or the wall that looks `way` (u, d)."""
        self.by(key).paint.append((dict(u=u, d=d, y=y, way=way), mat))

    def block(self, key, area, y0, y1, side, top=None, under="gap", fronts=(), skirt=False):
        """Something built in, as solid as the walls and lit as they are: a run of cupboards, an island, a boxed-in pipe. `area`
        in plan (its sides along u and d for `fronts`); `side`, `top`, `under`: what it is made of. `fronts`: (way, [(from, to,
        y0, y1, material) ...]): doors and drawers on the side that looks `way` (u, d), from and to along that side in u or d.
        A sixth, True: a door by itself, the joint round it drawn as a line of its true width (web/src/world/homeLook.ts), its
        grain running on in the one above it.
        `skirt`: whether the skirting goes round it."""
        area = tidy(area)
        self.solid(area, y0, y1)
        self.blocks.append(dict(room=key, area=area, y0=round(y0, 4), y1=round(y1, 4), side=side, top=top or side, under=under, fronts=list(fronts), skirt=skirt))

    def top(self, key, outline, y, mat, grain="u", fine=1.0, up=1):
        """A flat face of its own (u, d) at height y, lit as the floors are: a table's top, a rug. The piece under it leaves its own out."""
        self.tops.append((key, outline if hasattr(outline, "exterior") else Polygon(outline), round(y, 5), mat, grain, fine, up))

    def slab(self, name, key, outline, y0, y1, mat, r=0.004, u=0.0, d=0.0, turn=0.0, grain="u", edge=None, under=True, season=None):
        """A top with a worn edge: worktop, table, shelf. `outline` (u, d) round (0, 0), moved to (u, d) and turned; its face is
        lit as the floors are (`top`), its edge is a piece. `edge`: its section from the foot up, (in, height) pairs, for one
        that isn't cut straight."""
        a = math.radians(turn)
        c, s = math.cos(a), math.sin(a)
        ring = [(u + c * x - s * z, d + s * x + c * z) for x, z in outline]
        k = self.own(name, key, season)
        if edge is None:
            edge = [(0.0, y0), (0.0, y1 - r), (r * 0.3, y1 - r * 0.3), (r, y1)]
        if edge[-1][1] == y1:                                          # a hair over its top: in one plane with it these corners got half the light, a dark line round every worktop
            edge = [*edge[:-1], (edge[-1][0], y1 + 0.0003)]
        inner = rim(k, ring, edge, mat)
        if under:
            k.slab(list(Polygon(ring).buffer(-0.001 - edge[0][0], join_style="mitre").exterior.coords)[:-1], y0, y0 + 0.0005, mat, r=0, under=True)
        self.top(key, inner, y1, mat, grain)
        return k

    def window(self, a, b, y0, y1, recess, door="", glass=True, satin=False):
        """An opening in an outer wall from a to b (u, d, on the outside), y0 to y1; `recess`: the area between its frame and the
        wall's inner face (belongs to the room behind it). `door`: the id of the door in it; `glass`: seen through when shut;
        `satin`: satin glass, which lets light through and nothing to see, and throws the room back softly: how far in from the
        outside its inner face lies (m); True in a door's leaf."""
        self.windows.append(dict(a=a, b=b, y0=y0, y1=y1, recess=recess, door=door, glass=glass and not satin, satin=satin))

    def door(self, key, a, b, y0, y1, glass=False):
        """A door inside, from its hinge a to b (u, d)."""
        self.doors.append(dict(id=key, a=a, b=b, y0=y0, y1=y1, glass=glass))

    def room_at(self, u, d, y=1.0):
        p = Point(u, d)
        for r in self.rooms:
            if r.y0 - 0.2 <= y < r.y1 and r.area.buffer(1e-3).contains(p):
                return r
        return None

    # ------------------------------------------------------------ floors, walls, ceilings
    def shell(self):
        """The rooms' faces, worked out from what is solid and what is air: every place where the one meets the other."""
        for w in self.windows:
            mid = w["recess"].centroid
            near = [r for r in self.rooms if r.y0 - 0.1 <= (w["y0"] + w["y1"]) / 2 <= r.y1 and r.area.distance(mid) < 0.6]
            assert near, f"an opening without a room behind it: {w['a']}"
            r = min(near, key=lambda q: q.area.distance(w["recess"]) * 1000 - q.area.buffer(0.3).intersection(w["recess"].buffer(0.3)).area)
            r.recess.append((tidy(w["recess"]), round(w["y0"], 4), round(w["y1"], 4)))
            w["room"] = r.key
        ys = sorted({y for _, a, b in self.solids for y in (a, b)} | {y for r in self.rooms for y in (r.y0, r.y1)} | {y for r in self.rooms for _, a, b in r.recess for y in (max(a, r.y0), min(b, r.y1))})
        bands = [(a, b) for a, b in zip(ys, ys[1:]) if b - a > EPS]
        full = [tidy(unary_union([p for p, a, b in self.solids if a <= lo + EPS and b >= hi - EPS] or [Polygon()])) for lo, hi in bands]
        # Under, over and beside a shut leaf no light came, and round the open doorway that stood as a black line.
        self.leaves = self.shut_on(0.018)
        beside = lambda y, end: unary_union([q for q, *ends in self.leaves if abs(ends[end] - y) < 0.06] or [Polygon()])
        for r in self.rooms:
            mine = [i for i, (lo, hi) in enumerate(bands) if lo >= r.y0 - EPS and hi <= r.y1 + EPS]
            air = []
            for i in mine:
                lo, hi = bands[i]
                reach = [q for q, a, b in r.recess if a <= lo + EPS and b >= hi - EPS]
                air.append(tidy(unary_union([r.area, *reach]).difference(full[i])))
            self.air[r.key] = (mine, air)
            self._walls(r, [bands[i] for i in mine], air, [full[i] for i in mine])
            # The floor runs a little under the walls and the ceiling over them: no light through a seam.
            tuck = lambda a, s: unary_union([a, a.buffer(0.005, join_style="mitre").intersection(s)])
            self._flat(r, tuck(air[0], full[mine[0]]), r.y0, 1, r.floor, 1.0, full[mine[0]].buffer(0.016 if r.skirt else 0.004, join_style="mitre").union(beside(r.y0, 0)))
            self._flat(r, tuck(air[-1], full[mine[-1]]), r.y1, -1, r.ceiling, 0.5, full[mine[-1]].buffer(0.004, join_style="mitre").union(beside(r.y1, 1)))
            built = [b for b in self.blocks if b["room"] == r.key]
            for k in range(len(mine) - 1):                      # what juts out or is cut in: sills, lintels, ledges
                y = bands[mine[k]][1]
                for up, left, end, face, rest in ((1, air[k + 1].difference(air[k].buffer(2e-4)), "y1", "top", r.sill or r.walls), (-1, air[k].difference(air[k + 1].buffer(2e-4)), "y0", "under", r.walls)):
                    for b in built:
                        if abs(b[end] - y) < 2e-4 and left.intersects(b["area"]):
                            self._flat(r, left.intersection(b["area"].buffer(1e-3, join_style="mitre")), y, up, b[face], 1.0)
                            left = left.difference(b["area"].buffer(1.5e-3, join_style="mitre"))
                    self._flat(r, left, y, up, rest, 1.0)
        for key, area, y, mat, grain, fine, up in self.tops:
            u0, d0, u1, d1 = area.bounds
            c = self._chart(key, u1 - u0, d1 - d0, fine)
            metres = (lambda a, b: (a, b)) if grain == "u" else (lambda a, b: (b, a))
            self._polygon(key, mat, area, c, (u0, d0), lambda a, b, y=y: (a, y, b), (0, up, 0), metres)
        self.bands, self.full = bands, full

    def _chart(self, room, w, h, fine, seen=None, lo=(0, 0)):
        """A place on the light's picture. `seen`: the part of it that is in sight; the rest (under the skirting, in the seams)
        gets the light of what lies beside it, or its darkness would show along every edge."""
        rings = [[round(float(v), 3) for q in list(ring.coords)[:-1] for v in (q[0] - lo[0], q[1] - lo[1])] for p in polygons(seen, 1e-3) for ring in (p.exterior, *p.interiors)] if seen is not None else []
        self.charts.append(dict(room=room, w=float(w), h=float(h), fine=fine, seen=rings))
        return len(self.charts) - 1

    def _polygon(self, room, mat, poly, chart, lo, point, n, metres, joint=None):
        """A flat face of any outline, its holes too, as triangles; `point`: from its plane's two numbers to (u, y, d). `joint`:
        the outline (from, to, y0, y1) of the door it is. It runs on a hair past its edges: where a long edge met two short ones,
        what lies behind them shone through as a row of dots."""
        for p in polygons(poly if joint else poly.buffer(0.0004, join_style="mitre")):
            tri = [t for t in shapely.constrained_delaunay_triangles(p).geoms]
            pts, at, F = [], {}, []
            for t in tri:
                f = []
                for c in list(t.exterior.coords)[:3]:
                    k = (round(c[0], 5), round(c[1], 5))
                    if k not in at:
                        at[k] = len(pts)
                        pts.append(c)
                    f.append(at[k])
                if len(set(f)) == 3:
                    F.append(f)
            q = np.array(pts)[:, :2]
            self.faces.append(dict(room=room, mat=self.palette(mat), P=np.array([point(*c) for c in q]), N=np.array(n, float), uv=np.array([metres(*c) for c in q]), chart=chart, at=q - np.array(lo), F=np.array(F)))
            j = joint or (0, 1, 0, 1)
            self.faces[-1]["joint"] = np.zeros((len(q), 2), int) if not joint else np.round(np.clip((q - [j[0], j[2]]) / [j[1] - j[0], j[3] - j[2]], 0, 1) * 255).astype(int)

    def behind(self, room, a, b, outline):
        """A part of a wall that lies out of sight behind a piece (under a flight of stairs): it takes the light of what lies
        beside it. The wall runs from a towards b (u, d); `outline`: metres along it from a, and heights."""
        L = math.dist(a, b)
        self.covered.append((room, a, ((b[0] - a[0]) / L, (b[1] - a[1]) / L), outline))

    def _in_sight(self, r, n, off, t, p, low):
        """The part of a wall's face p that is in sight, None when all of it is."""
        left = p.difference(low) if low is not None else p
        for room, a, way, outline in self.covered:
            along = way[0] * t[0] + way[1] * t[1]
            if room != r.key or abs(along) < 0.999 or abs(n[0] * a[0] + n[1] * a[1] - off) > 0.012:
                continue
            s = t[0] * a[0] + t[1] * a[1]
            left = left.difference(Polygon([(s + math.copysign(q, along * q), y) for q, y in outline]).buffer(0))
        s0, y0, s1, y1 = p.bounds
        by = LineString([(n[0] * (off + 0.004) + t[0] * s, n[1] * (off + 0.004) + t[1] * s) for s in (s0, s1)]) if s1 > s0 else None
        for leaf, foot, head in self.leaves if by else ():
            if foot < y1 and head > y0 and by.intersects(leaf):
                e = [t[0] * x + t[1] * y for x, y in by.intersection(leaf).coords]
                left = left.difference(box(min(e), foot, max(e), head))
        return None if left.area > p.area - 1e-6 else left

    def _flat(self, r, area, y, up, mat, fine, hidden=None):
        for p in polygons(tidy(area), 2e-4):
            u0, d0, u1, d1 = p.bounds
            c = self._chart(r.key, u1 - u0, d1 - d0, fine, None if hidden is None else p.difference(hidden), (u0, d0))
            self._polygon(r.key, mat, p, c, (u0, d0), lambda a, b: (a, y, b), (0, up, 0), lambda a, b: (a, b))

    def _rules(self, r):
        """What the sides of what is built in are made of, before the room's own paint."""
        out = []
        for b in self.blocks:
            if b["room"] != r.key:
                continue
            u0, d0, u1, d1 = b["area"].bounds
            for way, cells in b["fronts"]:
                at = (u1 if way[0] > 0 else u0) if way[0] else (d1 if way[1] > 0 else d0)
                for a0, a1, y0, y1, mat, *door in cells:
                    out.append((dict(u=(at, at) if way[0] else (a0, a1), d=(a0, a1) if way[0] else (at, at), y=(y0, y1), way=way, door=bool(door)), mat))
            for way in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                at = (u1 if way[0] > 0 else u0) if way[0] else (d1 if way[1] > 0 else d0)
                out.append((dict(u=(at, at) if way[0] else (u0, u1), d=(d0, d1) if way[0] else (at, at), y=(b["y0"], b["y1"]), way=way), b["side"]))
        return out + r.paint

    def _walls(self, r, bands, air, full):
        planes, exact, rules = {}, {}, self._rules(r)
        for (lo, hi), a, s in zip(bands, air, full):
            near = s.buffer(0.001)
            for p in polygons(a):
                p = orient(p, 1.0)
                for ring in (p.exterior, *p.interiors):
                    c = list(ring.coords)
                    for (ax, ay), (bx, by) in zip(c, c[1:]):
                        L = math.hypot(bx - ax, by - ay)
                        if L < 1e-3:
                            continue
                        n = (-(by - ay) / L, (bx - ax) / L)                     # into the air: it lies left of the ring
                        key = (round(n[0], 3), round(n[1], 3), round(n[0] * ax + n[1] * ay, 3))
                        # A slanting wall by its own numbers: with three decimals it stood 2 mm along itself, its end before the wall beside it.
                        n, off = exact.setdefault(key, (n, n[0] * ax + n[1] * ay) if min(map(abs, n)) > 1e-3 else (key[:2], key[2]))
                        t = (n[1], -n[0])
                        for q in lines(LineString([(ax, ay), (bx, by)]).intersection(near)):
                            m = q.interpolate(0.5, normalized=True)
                            if not near.contains(Point(m.x - n[0] * 0.002, m.y - n[1] * 0.002)):
                                continue                                        # it only touches there
                            e = sorted(t[0] * x + t[1] * y for x, y in (q.coords[0], q.coords[-1]))
                            planes.setdefault(key, []).append(box(round(e[0], 4), lo, round(e[1], 4), hi))
        for key, boxes in sorted(planes.items()):
            n, off = exact[key]
            t = (n[1], -n[0])
            for p in polygons(tidy(unary_union(boxes)), 2e-4):
                s0, y0, s1, y1 = p.bounds
                low = box(s0 - 1, r.y0 - 1, s1 + 1, r.y0 + r.skirt + 0.012)
                c = self._chart(r.key, s1 - s0, y1 - y0, 1.0, self._in_sight(r, n, off, t, p, low if r.skirt and y0 < r.y0 + 0.01 and y1 > r.y0 + r.skirt + 0.1 else None), (s0, y0))
                point = lambda s, y: (n[0] * off + t[0] * s, y, n[1] * off + t[1] * s)
                left = p
                parts = []
                for rule, mat in rules:
                    if rule["way"] and (rule["way"][0] * n[0] + rule["way"][1] * n[1]) < 0.99:
                        continue
                    a, b = s0 - 1, s1 + 1
                    for axis, span in ((0, rule["u"]), (1, rule["d"])):
                        if not span:
                            continue
                        if abs(t[axis]) < 0.5:                                  # the wall stands across it: all of it, or none
                            if not span[0] - 1e-3 <= n[axis] * off <= span[1] + 1e-3:
                                a, b = 1, 0
                        else:
                            e = sorted((v - n[axis] * off) / t[axis] for v in span)
                            a, b = max(a, e[0]), min(b, e[1])
                    if b <= a:
                        continue
                    y = rule["y"] or (y0 - 1, y1 + 1)
                    cut = left.intersection(box(a, y[0], b, y[1]))
                    if polygons(cut, 1e-4):
                        parts.append((cut, mat, (a, b, *y) if rule.get("door") else None))
                        left = left.difference(box(a, y[0], b, y[1]))
                parts.append((left, r.walls, None))
                # Neighbours in one plane share every point along their seams, or a line of sky shows between them.
                pts = [q for g, *_ in parts for v in polygons(g, 1e-6) for ring in (v.exterior, *v.interiors) for q in ring.coords]
                for g, mat, joint in parts:
                    # Each row of doors is cut from another spot of the wood.
                    by = (0.0, 0.0) if not joint else (joint[0] * 7.77 % 1.0 * 5, joint[1] * 3.33 % 1.0 * 5)
                    self._polygon(r.key, mat, seamed(g, pts), c, (s0, y0), point, (n[0], 0, n[1]), lambda s, y, by=by: (s - s0 + by[0], y - r.y0 + by[1]), joint)

    # ------------------------------------------------------------ along the walls
    def skirting(self, mat="matt_white", thick=0.012):
        """Skirting boards along every wall that comes down to the floor, but in rooms without one."""
        for r in self.rooms:
            if not r.skirt:
                continue
            mine, air = self.air[r.key]
            walls = self.full[mine[0]]
            strip = walls.buffer(thick, join_style="mitre").intersection(air[0])
            recess = unary_union([q for q, _, _ in r.recess] or [Polygon()])
            strip = strip.difference(recess.buffer(0.002)).difference(unary_union([b["area"].buffer(thick + 0.001, join_style="mitre") for b in self.blocks if b["room"] == r.key and not b["skirt"]] or [Polygon()]))
            k = self.own("skirting", r.key)
            for p in polygons(tidy(strip), 1e-4):
                for q in pieces_of(p):
                    if q.length > 0.12:
                        k.slab(list(q.exterior.coords)[:-1], r.y0 + 0.0005, r.y0 + r.skirt, mat, r=0, under=False)  # a worn edge would run along the wall too, as a dark groove

    # ------------------------------------------------------------ pieces and where they stand
    def kit(self, name):
        k = Kit(False, self.seed + len(self.pieces), self.palette)
        self.pieces[name] = k
        return k

    def own(self, name, room, season=None):
        """A piece of a room alone, built where it stands (u, y, d)."""
        key = f"{name}:{room}"
        if key in self.pieces:
            return self.pieces[key]
        k = self.kit(key)
        self.places.append(dict(piece=key, room=room, u=0.0, d=0.0, y=0.0, turn=0.0, season=season))
        return k

    def put(self, draw, u, d, /, turn=0.0, y=0.0, room=None, season=None, **more):
        """A piece in its place: `draw(kit, **more)` builds it, once for the same `more`. `turn`: 0 looks to -d (the road), 90 to +u."""
        name = draw.__name__ + (json.dumps(more, sort_keys=True) if more else "")
        if name not in self.pieces:
            draw(self.kit(name), **more)
        if room is None:
            a = math.radians(turn)
            r = self.room_at(u + 0.12 * math.sin(a), d - 0.12 * math.cos(a), y + 0.2) or self.room_at(u, d, y + 0.2)
            assert r, f"{name} stands in no room: {u}, {d}, {y}"
            room = r.key
        self.places.append(dict(piece=name, room=room, u=u, d=d, y=y, turn=turn, season=season))
        return self.places[-1]

    def leaf(self, draw, key, panel, a, b, y0, room, **more):
        """A door's drawn leaf, lit where it stands shut: built from its hinge along +x, up, its thickness about z 0."""
        turn = math.degrees(math.atan2(b[1] - a[1], b[0] - a[0]))
        p = self.put(draw, a[0], a[1], turn, y0, room, **more)
        p["door"] = [key, panel]
        p["shut"] = self.body(p["piece"])
        return p

    def body(self, name):
        """The leaf itself among a door's parts (not its handle or its lock): from and to along it, its foot, its head, half its
        thickness."""
        groups = self.pieces[name].groups.values()
        P, N = (np.concatenate([v for g in groups for v in g[c]]) for c in "PN")
        flat, most, best = np.abs(N[:, 2]) > 0.9, 0.0, None
        for z in np.unique(np.round(np.abs(P[flat, 2]), 3)):
            q = P[flat & (np.abs(np.abs(P[:, 2]) - z) < 1e-3)]
            (x0, y0), (x1, y1) = q[:, :2].min(axis=0), q[:, :2].max(axis=0)
            if (x1 - x0) * (y1 - y0) > 0.98 * most:
                most, best = (x1 - x0) * (y1 - y0), [x0, x1, y0, y1, z]
        return [round(float(v), 4) for v in best]

    def shut_on(self, grown=0.0):
        """Every door's leaf as it stands shut, and is lit: its outline on the plan (`grown` wider), its foot and its head."""
        out = []
        for p in self.places:
            if "shut" in p:
                x0, x1, y0, y1, half = p["shut"]
                a, o = math.radians(p["turn"]), np.array([p["u"], p["d"]])
                t, n = np.array([math.cos(a), math.sin(a)]), np.array([-math.sin(a), math.cos(a)])
                x0, x1, half = x0 - grown, x1 + grown, half + grown
                out.append((Polygon([o + t * x + n * z for x, z in ((x0, -half), (x1, -half), (x1, half), (x0, half))]), p["y"] + y0, p["y"] + y1))
        return out

    # ------------------------------------------------------------ what is seen from where
    def through(self):
        """The openings one sees through from room to room or outside (-1): the two rooms, its ends (u, d), its foot and its head,
        the door in it, and whether it is seen through when shut."""
        names = [r.key for r in self.rooms]
        out = []
        for i, a in enumerate(self.rooms):
            for j in range(i + 1, len(self.rooms)):
                b = self.rooms[j]
                lo, hi = max(a.y0, b.y0), min(a.y1, b.y1)
                if hi - lo < 0.3:
                    continue
                shared = a.area.boundary.intersection(b.area.buffer(0.004))
                for s in lines(shapely.line_merge(shared) if shared.geom_type == "MultiLineString" else shared, 0.05):
                    c = list(s.coords)
                    for p, q in zip(c, c[1:]):
                        whole = LineString([p, q])
                        if whole.length < 0.05:
                            continue
                        free = {}
                        for (y0, y1), full in zip(self.bands, self.full):
                            if y0 < lo - EPS or y1 > hi + EPS:
                                continue
                            for f in lines(whole.difference(full.buffer(0.002)), 0.05):
                                e = sorted(whole.project(Point(v)) for v in (f.coords[0], f.coords[-1]))
                                hit = next((k for k in free if e[0] < k[1] - 0.02 and e[1] > k[0] + 0.02), None)
                                if hit:
                                    v = free.pop(hit)
                                    free[(min(e[0], hit[0]), max(e[1], hit[1]))] = (min(v[0], y0), max(v[1], y1))
                                else:
                                    free[tuple(e)] = (y0, y1)
                        for (e0, e1), (y0, y1) in free.items():
                            if y1 - y0 < 0.2:
                                continue
                            f, g = whole.interpolate(e0), whole.interpolate(e1)
                            m = ((f.x + g.x) / 2, (f.y + g.y) / 2)
                            door = next((v for v in self.doors if v["y0"] < y1 and v["y1"] > y0 and LineString([v["a"], v["b"]]).distance(Point(m)) < 0.2), None)
                            out.append([i, j, *[round(float(v), 3) for v in (f.x, f.y, g.x, g.y)], round(y0, 3), round(y1, 3), door["id"] if door else "", int(door["glass"]) if door else 1])
        for w in self.windows:
            for room, a, b in self.rooms_behind(w):
                out.append([names.index(room), -1, *[round(float(v), 3) for v in (*a, *b)], round(w["y0"], 3), round(w["y1"], 3), w["door"], int(w["glass"]), *([round(float(w["satin"]), 4)] if w["satin"] else [])])
        return out

    def rooms_behind(self, w):
        """An outer opening's stretches from its end a to b, each with the room behind it: glass that runs on past a wall between
        two rooms is looked through from both."""
        line, y = LineString([w["a"], w["b"]]), (w["y0"] + w["y1"]) / 2
        near, got = line.buffer(0.6, cap_style="flat"), []
        for r in self.rooms:
            part = r.area.intersection(near) if r.y0 - 0.1 <= y <= r.y1 else None
            if part is not None and part.area > 0.01:
                s = [line.project(Point(p)) for p in shapely.get_coordinates(part)]
                if max(s) - min(s) > 0.15:
                    got.append((min(s), max(s), r.key))
        got.sort()
        if len(got) < 2 or any(q[0] < p[1] - 0.02 for p, q in zip(got, got[1:])):
            return [(w["room"], w["a"], w["b"])]
        ends = [w["a"], *(line.interpolate((p[1] + q[0]) / 2).coords[0] for p, q in zip(got, got[1:])), w["b"]]
        return [(g[2], a, b) for g, a, b in zip(got, ends, ends[1:])]

    # ------------------------------------------------------------ the light's picture
    def layout(self, size=2048, pad=2):
        """Where each chart lies on the light's picture: (x, y, whether it lies along) in texels, and the texels a metre."""
        def fit(dens):
            boxes = [(math.ceil(c["h"] * c["fine"] * dens) + 2 * pad, math.ceil(c["w"] * c["fine"] * dens) + 2 * pad, i) for i, c in enumerate(self.charts)]
            boxes = [(max(h, w), min(h, w), i, w > h) for h, w, i in boxes]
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
        lo, hi = 5.0, 160.0
        for _ in range(30):
            mid = (lo + hi) / 2
            if fit(mid):
                lo = mid
            else:
                hi = mid
        at = fit(lo)
        assert at, "too many faces for the light's picture"
        return [at[i] for i in range(len(self.charts))], lo, pad

    def probes(self, step=0.75):
        """Points all through the house where the light on something that moves is worked out: a grid (u, height, d) a storey."""
        floors = sorted({r.y0 for r in self.rooms})
        every = unary_union([r.area for r in self.rooms])
        u0, d0, u1, d1 = every.bounds
        nu, nd = math.ceil((u1 - u0) / step), math.ceil((d1 - d0) / step)
        us, ds = u0 + (np.arange(nu) + 0.5) * (u1 - u0) / nu, d0 + (np.arange(nd) + 0.5) * (d1 - d0) / nd
        ys = [y + h for y in floors for h in (0.25, 1.15, 2.05)]
        P = np.array([(u, y, d) for y in ys for d in ds for u in us])
        return dict(size=[nu, len(ys), nd], lo=[round(float(us[0]), 4), round(float(ds[0]), 4)], step=[round(float(us[1] - us[0]), 5), round(float(ds[1] - ds[0]), 5)], ys=[round(y, 3) for y in ys]), P

    # ------------------------------------------------------------ for the next tools
    def corners(self, glass=False):
        """Every piece in its place, in order: (place, group name, group, points, normals) in the home's own frame."""
        for p in self.places:
            a = math.radians(p["turn"])
            ry = np.array([[math.cos(a), 0, -math.sin(a)], [0, 1, 0], [math.sin(a), 0, math.cos(a)]])
            for name, g in self.pieces[p["piece"]].groups.items():
                if name.endswith(":glass") != glass:
                    continue
                P = np.concatenate(g["P"]) @ ry.T + np.array([p["u"], p["y"], p["d"]])
                yield p, name, g, self.world(P), self.world_way(np.concatenate(g["N"]) @ ry.T)

    def part(self):
        """What reaches into a second room (a window's frame past the wall between two rooms, a curtain's rail) is cut in two:
        what stands in a room is drawn with that room only. Its lamps stay with the first."""
        out = []
        for p in self.places:
            k, a = self.pieces[p["piece"]], math.radians(p["turn"])
            ry = np.array([[math.cos(a), 0, -math.sin(a)], [0, 1, 0], [math.sin(a), 0, math.cos(a)]])
            owner = {}
            for name, g in {} if "door" in p else k.groups.items():
                at = (np.concatenate(g["P"]) @ ry.T + np.array([p["u"], p["y"], p["d"]]))[np.concatenate(g["F"])].mean(axis=1)
                spots = shapely.points(at[:, 0], at[:, 2])
                far = np.stack([np.where((at[:, 1] > r.y0 - 0.3) & (at[:, 1] < r.y1 + 0.3), shapely.distance(r.area, spots), 1e3) - (0.1 if r.key == p["room"] else 0) for r in self.rooms])
                owner[name] = far.argmin(axis=0)
            own = [r.key for r in self.rooms].index(p["room"])
            rooms = sorted({int(i) for o in owner.values() for i in np.unique(o)} | {own}) if owner else [own]
            if len(rooms) == 1:
                out.append(p)
                continue
            for i in rooms:
                some = copy.copy(k)
                some.groups, some.lamps = {}, k.lamps if i == own else []
                for name, g in k.groups.items():
                    F = np.concatenate(g["F"])[owner[name] == i]
                    if len(F):
                        used, at = np.unique(F, return_inverse=True)
                        some.groups[name] = dict({c: [np.concatenate(g[c])[used]] for c in "PNTM"}, F=[at.reshape(-1, 3)], n=len(used))
                if some.groups:
                    name = f"{p['piece']} in {self.rooms[i].key} {p['u']:.2f} {p['d']:.2f} {p['y']:.2f}"
                    self.pieces[name] = some
                    out.append(dict(p, piece=name, room=self.rooms[i].key))
            print(f"  {p['piece'][:40]} of {p['room']} is cut: {', '.join(self.rooms[i].key for i in rooms)}")
        self.places = out

    def save(self, work, size=2048):
        """Everything the light tool and the packer need, as plain numbers: rooms.json and rooms.npz in `work`."""
        work = Path(work)
        work.mkdir(parents=True, exist_ok=True)
        self.pieces = {n: k for n, k in self.pieces.items() if k.groups}
        self.places = [p for p in self.places if p["piece"] in self.pieces]
        self.part()
        self.pieces = {n: k for n, k in self.pieces.items() if any(p["piece"] == n for p in self.places)}
        at, dens, pad = self.layout(size)
        lin = lambda hexa: [v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in srgb(hexa)]
        rows = self.palette.rows
        glow = np.array([r["kind"] in GLOWS for r in rows])
        arrays = {}
        # the faces
        P, N, T, L, M, F, A, S, R, J, n = [], [], [], [], [], [], [], [], [], [], 0
        names = [r.key for r in self.rooms]
        order = sorted(range(len(self.faces)), key=lambda i: names.index(self.faces[i]["room"]))
        starts = []
        for i in order:
            f = self.faces[i]
            x0, y0, along = at[f["chart"]]
            k = dens * self.charts[f["chart"]]["fine"]
            q = f["at"] * k + pad
            ring = self.world(f["P"])
            way = self.world_way(f["N"])
            m = len(ring)
            tri = f["F"]
            turn = np.cross(ring[tri[:, 1]] - ring[tri[:, 0]], ring[tri[:, 2]] - ring[tri[:, 0]]) @ way < 0
            tri = np.where(turn[:, None], tri[:, ::-1], tri)
            P.append(ring), N.append(np.tile(way, (m, 1))), T.append(f["uv"]), L.append(((q if along else q[:, ::-1]) + np.array([x0, y0])) / size)
            M.append(np.full(m, f["mat"])), F.append(tri + n), A.append(np.full(m, int(along))), S.append(np.full(m, f["chart"])), R.append(np.full(m, names.index(f["room"]))), J.append(f["joint"])
            starts.append((names.index(f["room"]), n, m, len(tri)))
            n += m
        for key, v in dict(P=P, N=N, T=T, L=L, M=M, F=F, A=A, S=S, R=R, J=J).items():
            arrays[f"shell_{key}"] = np.concatenate(v)
        # the pieces, each corner in its place, in the order the packer writes them
        P, N, T, M, F, C, n = [], [], [], [], [], [], 0
        for p, name, g, pts, nor in self.corners():
            m, f = np.concatenate(g["M"]).astype(int), np.concatenate(g["F"])
            what = np.where(glow[m[f[:, 0]]], 2, 1 if name.endswith(":cut") else 0) + (4 if p["season"] == "christmas" else 8 if p["season"] == "!christmas" else 0)
            P.append(pts), N.append(nor), T.append(np.concatenate(g["T"])), M.append(m), F.append(f[:, ::-1] + n), C.append(what)
            n += len(pts)
        for key, v in dict(P=P, N=N, T=T, M=M, F=F, C=C).items():
            arrays[f"things_{key}"] = np.concatenate(v)
        P, N, M, F, n = [], [], [], [], 0                      # glass: only for the pictures
        for p, name, g, pts, nor in self.corners(True):
            P.append(pts), N.append(nor), M.append(np.concatenate(g["M"]).astype(int)), F.append(np.concatenate(g["F"])[:, ::-1] + n)
            n += len(pts)
        if n:
            for key, v in dict(P=P, N=N, M=M, F=F).items():
                arrays[f"glass_{key}"] = np.concatenate(v)
        grid, probes = self.probes()
        arrays["probes"] = self.world(probes)
        lamps = []
        for p in self.places:
            a = math.radians(p["turn"])
            ry = np.array([[math.cos(a), 0, -math.sin(a)], [0, 1, 0], [math.sin(a), 0, math.cos(a)]])
            for l in self.pieces[p["piece"]].lamps:
                more = {k: v for k, v in l.items() if k not in ("at", "way")}
                lamps.append(dict(more, at=self.world(ry @ np.array(l["at"]) + np.array([p["u"], p["y"], p["d"]])).tolist(), way=self.world_way(ry @ np.array(l["way"])).tolist(),
                                  along=self.world_way(ry @ np.array([1.0, 0, 0])).tolist(), room=p["room"], season=p["season"]))
        np.savez(work / "rooms.npz", **arrays)
        pieces, blobs = [], []
        for name, k in self.pieces.items():
            groups = []
            for gname, g in k.groups.items():
                kind = 1 if gname.endswith(":cut") else 2 if gname.endswith(":glass") else 0
                blobs.append((np.concatenate(g["P"]), np.concatenate(g["N"]), np.concatenate(g["T"]), np.concatenate(g["M"]), np.concatenate(g["F"])))
                groups.append(kind)
            pieces.append(dict(name=name, groups=groups, big=bool(getattr(k, "big", True)), slim=bool(getattr(k, "slim", False))))
        np.savez(work / "pieces.npz", **{f"{i}_{c}": v for i, b in enumerate(blobs) for c, v in zip("PNTMF", b)})
        head = dict(
            key=self.key, size=size, dens=dens, pad=pad, at=[[int(x), int(y), int(a)] for x, y, a in at], charts=[dict(w=round(c["w"], 5), h=round(c["h"], 5), fine=c["fine"], room=c["room"], seen=c["seen"]) for c in self.charts],
            palette=[dict(r, linear=lin(r["color"])) for r in rows], kinds=KINDS, origin=self.origin, corner=self.corner, u=self.uvec, d=self.dvec, ground=self.ground, faces=starts,
            rooms=[dict(key=r.key, y0=r.y0, y1=r.y1, eye=[float(v) for v in r.eye], at=self.world(np.array(r.eye)).tolist(), box=[float(v) for v in r.box],
                        area=[[round(float(v), 3) for q in list(p.exterior.coords)[:-1] for v in q] for p in polygons(r.area, 0.05)]) for r in self.rooms],
            through=self.through(), lamps=lamps, pieces=pieces, probes=grid, outside=self.outside, bright=self.bright, watts=self.watts, by_day=self.by_day, sky=self.sky,
            places=[dict(p, piece=list(self.pieces).index(p["piece"])) for p in self.places],
        )
        (work / "rooms.json").write_text(json.dumps(head), encoding="utf-8", newline="")
        tri = sum(len(f) for k in self.pieces.values() for g in k.groups.values() for f in g["F"])
        area = sum(c["w"] * c["h"] for c in self.charts)
        print(f"{self.key}: {len(self.rooms)} rooms, {len(self.faces)} faces on {len(self.charts)} charts ({area:.0f} m2, {dens:.1f} texels a metre), {len(self.pieces)} pieces in {len(self.places)} places, "
              f"{tri} triangles built, {len(arrays['things_F'])} shown, {len(arrays['things_P'])} lit corners, {len(rows)} colours, {len(lamps)} lamps, {len(probes)} probes, {len(head['through'])} openings")
        return head


def rim(k, ring, edge, mat, color=None):
    """The edge of a slab all round `ring` (u, d): `edge` its section from the foot up, (how far in, height) pairs. Back comes the
    outline its top begins at."""
    p = orient(Polygon(ring), 1.0)
    pts = np.array(p.exterior.coords[:-1])
    out = []                                                      # long sides cut up, for the light
    for a, b in zip(pts, np.roll(pts, -1, axis=0)):
        n = max(1, math.ceil(float(np.linalg.norm(b - a)) / k.cut))
        out += [a + (b - a) * i / n for i in range(n)]
    pts = np.array(out)
    n = len(pts)
    to, back = np.roll(pts, -1, axis=0) - pts, pts - np.roll(pts, 1, axis=0)
    to, back = to / np.linalg.norm(to, axis=1, keepdims=True), back / np.linalg.norm(back, axis=1, keepdims=True)
    na, nb = np.stack([back[:, 1], -back[:, 0]], 1), np.stack([to[:, 1], -to[:, 0]], 1)        # out of a ring that turns left
    mitre = (na + nb) / np.maximum(0.3, 1 + (na * nb).sum(axis=1, keepdims=True))
    sharp = (na * nb).sum(axis=1) < 0.8
    run = np.concatenate([[0], np.cumsum(np.linalg.norm(np.roll(pts, -1, axis=0) - pts, axis=1))])
    e = np.array(edge, float)
    step = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(e, axis=0), axis=1))])
    seg = np.diff(e, axis=0)
    sn = np.stack([seg[:, 1], seg[:, 0]], 1)
    sn = sn / np.linalg.norm(sn, axis=1, keepdims=True)           # (out, up) of each stretch of the section
    P, N, T, F = [], [], [], []
    for i in range(n):
        j = (i + 1) % n
        for q in range(len(seg)):
            base = len(P)
            for c, m in ((i, nb[i] if sharp[i] else None), (j, na[j] if sharp[j] else None)):
                way = m if m is not None else (na[c] + nb[c]) / np.linalg.norm(na[c] + nb[c])
                for h in (q, q + 1):
                    near = [sn[v] for v in (h - 1, h) if 0 <= v < len(sn)]
                    s = near[0] + near[1] if len(near) == 2 and near[0] @ near[1] > 0.55 else sn[q]
                    at = pts[c] - mitre[c] * e[h][0]
                    P.append((at[0], e[h][1], at[1]))
                    N.append((way[0] * s[0], s[1], way[1] * s[0]))
                    T.append((run[i + 1] if c == j else run[i], step[h]))
            F += [(base, base + 1, base + 3), (base, base + 3, base + 2)]
    k.add(P, N, T, F, mat, color)
    return Polygon(pts - mitre * e[-1][0])


def seamed(g, pts):
    """The shape with every one of `pts` that lies on its edges as a corner of it."""
    out = []
    for p in polygons(g, 1e-6):
        rings = []
        for ring in (p.exterior, *p.interiors):
            c, new = list(ring.coords), []
            for a, b in zip(c, c[1:]):
                a, b = np.array(a[:2]), np.array(b[:2])
                L = float(np.linalg.norm(b - a))
                new.append(tuple(a))
                if L < 1e-6:
                    continue
                t = (b - a) / L
                on = set()
                for q in pts:
                    v = np.array(q[:2]) - a
                    s = float(v @ t)
                    if 1e-4 < s < L - 1e-4 and abs(v[0] * t[1] - v[1] * t[0]) < 1e-5:
                        on.add(round(s, 5))
                new += [tuple(a + t * s) for s in sorted(on)]
            rings.append(new)
        out.append(Polygon(rings[0], rings[1:]))
    return MultiPolygon(out) if len(out) != 1 else out[0]


def pieces_of(p, longest=12.0):
    """A strip along the walls cut into stretches without holes, each short enough to go round it once (metres)."""
    out = []
    for q in unholed(p):
        if q.length <= longest:
            out.append(q)
            continue
        u0, d0, u1, d1 = q.bounds
        c = (u0 + u1) / 2 if u1 - u0 > d1 - d0 else (d0 + d1) / 2
        halves = (box(u0 - 1, d0 - 1, c, d1 + 1), box(c, d0 - 1, u1 + 1, d1 + 1)) if u1 - u0 > d1 - d0 else (box(u0 - 1, d0 - 1, u1 + 1, c), box(u0 - 1, c, u1 + 1, d1 + 1))
        out += [r for half in halves for v in polygons(q.intersection(half), 1e-6) for r in pieces_of(v, longest)]
    return out


def unholed(p):
    """A polygon cut into ones without holes."""
    if not p.interiors:
        return [p]
    x = p.interiors[0].centroid.x
    u0, d0, u1, d1 = p.bounds
    return [r for half in (box(u0 - 1, d0 - 1, x, d1 + 1), box(x, d0 - 1, u1 + 1, d1 + 1)) for q in polygons(p.intersection(half)) for r in unholed(q)]
