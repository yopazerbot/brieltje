"""What every home's rooms are fitted out with, whatever home it is: runs of cupboards, worktops with a sink, door frames in two
halves, spots in the ceiling, rugs. A home's own tool (in the private companion repository) makes its house from `Fitted`
(tools/home_rooms.py `Home`) and puts its own furniture in with tools/home_things.py and tools/home_country.py. No home's data is
in here.

Axes as in tools/home_rooms.py: u along the front, y up, d from the front into the house.
"""
import math

import home_things as th
from home_rooms import MATS, Home, rim
from shapely.geometry import Point, box

MATS["oak_door"] = ("#b58f64", "oak_up", 0.5, 0)  # a tall cupboard's veneer: its grain stands upright
# The light of rooms one works in, next to the warm one everywhere else (4000 kelvin, as home_light.py counts colours).
WORK = (1.0, 0.9, 0.78)
# And of a landing, where no window helps (3000 kelvin).
CLEAR = (1.0, 0.86, 0.68)
# Where a piece looks: its `turn`.
ROAD, RIGHT, GARDEN, LEFT = 0, 90, 180, -90
# A wall in a colour, in plain matt paint.
MATS.update({"wall_green": ("#78866f", "plaster", 0.9, 0), "wall_blue": ("#8596a3", "plaster", 0.9, 0), "wall_clay": ("#b99f8d", "plaster", 0.9, 0), "wall_sand": ("#dccfb9", "plaster", 0.9, 0)})
TO_ROAD, TO_RIGHT, TO_GARDEN, TO_LEFT = (0, -1), (1, 0), (0, 1), (-1, 0)


def around(area, hole):
    """`area` without `hole` (a box), in pieces that have no hole themselves."""
    u0, d0, u1, d1 = hole.bounds
    far = 99.0
    cut = [area.intersection(q) for q in (box(-far, -far, u0, far), box(u1, -far, far, far), box(u0, -far, u1, d0), box(u0, d1, u1, far))]
    return [p for p in cut if p.geom_type == "Polygon" and p.area > 1e-6]


def run(a, b, y0, y1, n, mat, foot=0.09, rows=(), grip=None):
    """A run of cupboards from a to b: `n` doors side by side, cut across at `rows`, over a dark foot; `grip`: a groove at this
    height to put one's fingers in."""
    cells = [(a, b, y0, y0 + foot, "gap")] if foot else []
    top = y1
    if grip:
        cells.append((a, b, grip - 0.011, grip + 0.011, "gap"))
        top = grip - 0.011
    ups = [y0 + foot, *sorted(rows), top]
    return cells + [(a + (b - a) * i / n, a + (b - a) * (i + 1) / n, lo, hi, mat, True) for lo, hi in zip(ups, ups[1:]) for i in range(n)]


def bars(k, w, h, mat="anthracite", foot=0.02, face=0.058, deep=0.07, out=0.03):
    """The room's side of a door's frame: from x 0 to w, up from y 0, the wall's glass line at z 0, to -z. `out`: how far its
    threshold runs on under the leaf."""
    k.slim = True
    k.box(0, face, 0, h, -deep, 0.004, mat, r=0.0018)
    k.box(w - face, w, 0, h, -deep, 0.004, mat, r=0.0018)
    k.box(face, w - face, h - face, h, -deep, 0.004, mat, r=0.0018)
    k.box(face, w - face, -0.004, foot * 0.4, -deep, out, mat, r=0.001)


def twigs(k, up=0.2, **more):
    """Stems in a vase, from `up` over its foot."""
    th.stems(k, y=up, **more)


def shelf(k, w, d=0.24, t=0.032, mat="oak_light"):
    k.box(-w / 2, w / 2, 0, t, -d, 0, mat, r=0.003)


class Fitted(Home):
    def two(self, draw, a, b, y0, way, **more):
        """A frame's two halves round an inside door's opening from a to b (u, d), each in the room on its side. `way`: to where
        the door opens; the other half has the strip it closes against."""
        L = math.dist(a, b)
        t = ((b[0] - a[0]) / L, (b[1] - a[1]) / L)
        a, b = (a[0] - t[0] * 0.01, a[1] - t[1] * 0.01), (b[0] + t[0] * 0.01, b[1] + t[1] * 0.01)
        turn = math.degrees(math.atan2(t[1], t[0]))
        ahead = t[1] * way[0] - t[0] * way[1] > 0
        self.put(draw, *a, turn, y0, w=round(L + 0.02, 3), stop=not ahead, **more)
        self.put(draw, *b, turn + 180, y0, w=round(L + 0.02, 3), stop=ahead, **more)

    def switch_beside(self, a, b, way, half, y0):
        """The light's switch beside an inside door from its hinge a to its latch b, on the side one comes from; none where a
        cupboard stands in front of it or no wall is behind it."""
        L = math.dist(a, b)
        t = ((b[0] - a[0]) / L, (b[1] - a[1]) / L)
        q = (b[0] + t[0] * 0.17 - way[0] * (half + 0.0005), b[1] + t[1] * 0.17 - way[1] * (half + 0.0005))
        r = self.room_at(q[0] - way[0] * 0.05, q[1] - way[1] * 0.05, y0 + 1)
        if r and not any(s[0].buffer(0.07).contains(Point(q[0] - way[0] * 0.1, q[1] - way[1] * 0.1)) for s in self.solids if s[1] <= y0 + 1.1 <= s[2]) and any(s[0].buffer(1e-3).contains(Point(q[0] + way[0] * 0.02, q[1] + way[1] * 0.02)) for s in self.solids if s[1] <= y0 + 1.1 <= s[2]):
            self.put(th.switch, *q, math.degrees(math.atan2(-way[0], way[1])), y0 + 1.1, r.key, n=1)

    def inside_leaf(self, draw, key, a, b, way, y0, h, **more):
        """An inside door's leaf from its hinge a to b, three millimetres clear of its frame, lit in the room it opens to."""
        L = math.dist(a, b)
        t = ((b[0] - a[0]) / L, (b[1] - a[1]) / L)
        p = (a[0] + t[0] * 0.006, a[1] + t[1] * 0.006)
        m = (a[0] + t[0] * L / 2 + way[0] * 0.35, a[1] + t[1] * L / 2 + way[1] * 0.35)
        side = 1 if -t[1] * way[0] + t[0] * way[1] > 0 else -1                     # its hinges are on the side it opens to
        return self.leaf(draw, key, 0, p, b, y0, self.room_at(*m, y0 + 1).key, w=round(L - 0.012, 3), h=round(h, 4), side=side, **more)

    def spots(self, room, y, on, off=(), beam=None, colour=None):
        """`beam`: narrow ones, brighter for it: pools on the floor and on the walls, with the shade between them."""
        for u, d, w in on:
            self.put(th.spot, u, d, 0, y, room, w=round(w * (1.6 if beam else 1), 3), beam=beam, colour=colour)
        for u, d in off:
            self.put(th.spot, u, d, 0, y, room, w=0)

    def rug(self, room, u, d, w, l, mat, y=0.0, turn=0):
        self.slab("rug", room, [(-w / 2, -l / 2), (w / 2, -l / 2), (w / 2, l / 2), (-w / 2, l / 2)], y, y + 0.012, mat, r=0.006, u=u, d=d, turn=turn, under=False)

    def worktop(self, name, room, area, y0, y1, mat, bowl=None, deep=0.18, steel="steel", grain="u"):
        """A worktop over `area` with, if `bowl` (another box), a sink let into it."""
        k = self.own(name, room)
        ring = list(area.exterior.coords)[:-1]
        r = 0.003
        inner = rim(k, ring, [(0.0, y0), (0.0, y1 - r), (r * 0.3, y1 - r * 0.3), (r, y1)], mat)
        # Its underside, open where the bowl hangs through it.
        foot = area.buffer(-0.001, join_style="mitre")
        for part in [foot] if bowl is None else around(foot, bowl.buffer(0.006, join_style="mitre")):
            k.slab(list(part.exterior.coords)[:-1], y0, y0 + 0.0005, mat, r=0, under=True)
        if bowl is not None:
            inner = inner.difference(bowl)
            u0, d0, u1, d1 = bowl.bounds
            for p, a, n in (((u0, d0), (u1 - u0, 0), (0, 1)), ((u0, d1), (u1 - u0, 0), (0, -1)), ((u0, d0), (0, d1 - d0), (1, 0)), ((u1, d0), (0, d1 - d0), (-1, 0))):
                k.quad((p[0], y0, p[1]), (a[0], 0, a[1]), (0, y1 - y0, 0), (n[0], 0, n[1]), mat)
            th.sink(k, u1 - u0 + 0.012, d1 - d0 + 0.012, y0, deep - (y1 - y0), steel, (u0 + u1) / 2, (d0 + d1) / 2)
        self.top(room, inner, y1, mat, grain)

    def cistern(self, room, area, y, mat, u, d, turn):
        """A toilet hung on the wall at (u, d): what carries it is boxed in to over its flush plate, a stone ledge on it."""
        self.block(room, area, y, y + 1.18, mat)
        self.worktop("ledge", room, area, y + 1.18, y + 1.2, "quartz")
        self.put(th.wc_wall, u, d, turn, y, room)

    def cupboard(self, room, area, y0, y1, way, n, mat="matt_white", foot=0.09, rows=(), grip=None, under=None, top=None):
        """Built-in cupboards over `area`, their doors on the side that looks `way`."""
        u0, d0, u1, d1 = area.bounds
        a, b = (d0, d1) if way[0] else (u0, u1)
        self.block(room, area, y0, y1, mat, top=top, under=under or mat, fronts=[(way, run(a, b, y0, y1, n, mat, foot, rows, grip))])
