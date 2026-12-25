"""The yards and drives as they are laid: pave_light, pave_warm and the yards of gravel in web/src/data/village.json and, for the
ring round home, web/src/data/house_shell.json.

The village data traces them from the light patches of the aerial photo (tools/street.py `pavings`), so a yard had the
outline of torn paper: notches where a car or a shrub stood, points, a strip of grass along the wall. And the photo's
tiles cut one yard in two. Real ones are laid along the house: straight sides, square corners, up to the wall and the road.

Each yard: its pieces joined, the gaps to walls and roads closed, small holes filled (a tree keeps a square of ground).
Then its outline is drawn again with straight lines only: every longer stretch of it gives one line, turned to the
nearest wall's own direction when it runs nearly along it, lines close together taken as one. Of the areas between
those lines the yard gets the ones it covers for the greater part. It never crosses a hedge or a fence it didn't cross.
A small one of which that leaves too little becomes a rectangle as large as it was.

    tools/.venv/Scripts/python.exe tools/straighten_pavings.py [--dry]
then tools/tidy_yards.py (the steps and the points this leaves), tools/road_detail.py (the streets in detail hide the
footpaths' gravel by its first corner; its test fails until it has run), tools/pasture_fences.mjs, tools/tidy_fences.mjs,
tools/drive_cars.mjs, tools/farmland.py and tools/ring_beside.mjs. The key `laid` in a file says it is done: run again, it
leaves that file (a yard drawn from its own drawing would drift).
"""
import json
import math
import sys
from pathlib import Path

from shapely import STRtree
from shapely.affinity import rotate
from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import polygonize, unary_union

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "web" / "src" / "data"
VILLAGE = DATA / "village.json"
RING = DATA / "house_shell.json"  # its `surroundings`: the first 500 m round home
HOMES = DATA / "homestreet.json"  # a paving inside an outline of `clear` makes way for our own model: it stays findable
KINDS = ("pave_light", "pave_warm", "gravel")
Y1 = -0.075  # the yards' own height: the footpaths of gravel lie lower and stay
KEEP = [(394.8, -541.86)]  # a piece another tool finds by its corner (tools/cemetery.py CORNER)
GAP = 0.9  # m: a strip of grass this narrow between a yard and a wall or a road is paved
HOLE = 7.0  # m2: a smaller hole is filled
CRUMB = 1.5  # m2: a smaller piece, left where the photo's tiles met, goes
# m: half the width of a notch that is filled and of a point that goes; how straight the outline is made first; a stretch
# of it that gives a line. The second for a small yard, of which the first leaves too little.
FIT = ((1.3, 0.55, 1.0, 1.6), (0.8, 0.3, 0.6, 1.0))
TURN, SLANT = 14, 8.0  # degrees, m: a side longer than this stays slanted if it runs further than this from the wall's way
MORE = 9.0  # m2: an area between the lines may take in this much lawn
SAME = 1.0  # m: two parallel lines this close are one
REACH = (14.0, 45.0)  # m: how far a line runs on past its stretch; the second when the first joins too much
MITRE = dict(join_style="mitre", mitre_limit=2.0)


def parts(g):
    if g.is_empty:
        return []
    return [q for q in getattr(g, "geoms", [g]) if q.geom_type == "Polygon" and q.area > 0.01]


def poly(rings):
    p = Polygon(rings[0], [h for h in rings[1:] if len(h) > 2])
    return p if p.is_valid else unary_union(parts(p.buffer(0)))


def angle(a, b):
    """Degrees of a line's direction, 0 to 90: a wall and the one square to it are the same."""
    return math.degrees(math.atan2(b[1] - a[1], b[0] - a[0])) % 90


def off(a, b):
    """The turn (degrees, -45 to 45) from direction a to b, both 0 to 90."""
    return (b - a + 45) % 90 - 45


class Walls:
    def __init__(self, prisms):
        self.lines, self.angles, self.solid = [], [], []
        for p in prisms:
            if not p["m"].startswith("nb_") or p["m"] in ("nb_hedge", "nb_roof") or p["y1"] - p["y0"] < 1.5:
                continue
            g = poly(p["p"])
            self.solid += parts(g)
            r = p["p"][0]
            for a, b in zip(r, r[1:] + r[:1]):
                if math.dist(a, b) > 2.5:
                    self.lines.append(LineString([a, b]))
                    self.angles.append(angle(a, b))
        self.tree = STRtree(self.lines)
        self.blocks = STRtree(self.solid)

    def along(self, x, z):
        """The direction of the nearest wall, or None far from any."""
        i = self.tree.query_nearest(Point(x, z), max_distance=22)
        return self.angles[max(i, key=lambda k: self.lines[k].length)] if len(i) else None


def lines_of(rings, walls, reach, long):
    """One line for each longer stretch of the outline: [middle, direction in degrees (0 to 180), half length]."""
    out = []
    for r in rings:
        for a, b in zip(r, r[1:]):
            n = math.dist(a, b)
            if n < long:
                continue
            m = ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)
            t = math.degrees(math.atan2(b[1] - a[1], b[0] - a[0])) % 180
            w = walls.along(*m)
            if w is not None and (n < SLANT or abs(off(t % 90, w)) <= TURN):
                t = (t + off(t % 90, w)) % 180
            out.append([m, t, n / 2])
    # The longest first; a shorter one beside it, the same way, is the same line.
    out.sort(key=lambda q: -q[2])
    kept = []
    for m, t, h in out:
        for k in kept:
            d = abs((t - k[1] + 90) % 180 - 90)
            if d > 8:
                continue
            c, s = math.cos(math.radians(k[1])), math.sin(math.radians(k[1]))
            u, v = (m[0] - k[0][0]) * c + (m[1] - k[0][1]) * s, -(m[0] - k[0][0]) * s + (m[1] - k[0][1]) * c
            if abs(v) < SAME and abs(u) < k[2] + h + 9:
                k[3] = min(k[3], u - h)
                k[4] = max(k[4], u + h)
                break
        else:
            kept.append([m, t, h, -h, h])
    res = []
    for m, t, _, u0, u1 in kept:
        c, s = math.cos(math.radians(t)), math.sin(math.radians(t))
        res.append(LineString([(m[0] + c * (u0 - reach), m[1] + s * (u0 - reach)), (m[0] + c * (u1 + reach), m[1] + s * (u1 + reach))]))
    return res


def lay(yard, walls, near_walls, road, barrier, trunks, fit):
    """The yard drawn again with straight sides; None: it stays as it was."""
    notch, spike, even, long = fit
    solid = unary_union([near_walls, road])
    full = yard
    if not solid.is_empty:
        full = unary_union([yard, yard.buffer(GAP, **MITRE).intersection(solid.buffer(GAP, **MITRE))])
        full = full.buffer(0.02, **MITRE).buffer(-0.02, **MITRE)
    full = unary_union([full, solid.intersection(yard.buffer(3))])  # under the wall and the road: no edge there
    full = full.buffer(notch, **MITRE).buffer(-notch - spike, **MITRE).buffer(spike, **MITRE)
    full = unary_union([Polygon(q.exterior, [h for h in q.interiors if Polygon(h).area > HOLE]) for q in parts(full)])
    if full.is_empty:
        return None
    s = full.simplify(even)
    rings = [list(r.coords) for q in parts(s) for r in (q.exterior, *q.interiors)]
    edge = box(*full.buffer(1.5).bounds).exterior
    for reach in REACH:
        lines = lines_of(rings, walls, reach, long)
        if len(lines) < 3:
            return None
        mine = []
        most = 0
        for f in polygonize(unary_union([*lines, edge])):
            got = f.intersection(full).area
            if got <= 0.5 * f.area:
                continue
            if f.area - got > MORE:  # it would spread over the lawn: here the yard keeps its own edge
                most = max(most, f.area - got)
                mine += parts(f.intersection(s.buffer(0)))
            else:
                mine.append(f)
        if mine and not most:
            break
    if not mine:
        return None
    new = unary_union([f.buffer(0.01, **MITRE) for f in mine]).buffer(-0.01, **MITRE)
    new = new.buffer(-spike, **MITRE).buffer(2 * spike, **MITRE).buffer(-spike, **MITRE)
    new = new.difference(solid)
    # What is new lies on this side of the hedges and fences.
    more = [q for q in parts(new.difference(yard.buffer(0.05)).difference(barrier)) if q.distance(yard) < 0.12]
    new = unary_union([new.intersection(yard.buffer(0.06)), *[q.buffer(0.03, **MITRE) for q in more]]).difference(solid)
    new = new.buffer(0.05, **MITRE).buffer(-0.05, **MITRE)
    # A tree that stood in a hole or a notch keeps its square of ground.
    for x, z in trunks:
        at = Point(x, z)
        if new.buffer(0.3).contains(at) and not yard.contains(at):
            w = math.radians(walls.along(x, z) or 0)
            c, s_ = math.cos(w) * 0.75, math.sin(w) * 0.75
            new = new.difference(Polygon([(x + c - s_, z + s_ + c), (x - c - s_, z - s_ + c), (x - c + s_, z - s_ - c), (x + c + s_, z + s_ - c)]))
    out = []
    for q in parts(new):
        q = Polygon(q.exterior, [h for h in q.interiors if Polygon(h).area > 1.5]).simplify(0.06)
        if q.area > 2.5 and not q.buffer(-0.4).is_empty:
            out.append(q)
    if not out:
        return None
    both = unary_union(out)
    if both.intersection(yard).area < 0.72 * yard.area or both.area > 1.45 * yard.area + 12:
        return None
    return out


def patch(yard, walls):
    """A small yard as a rectangle along the nearest wall, as large as it was; None: it isn't like one."""
    c = yard.centroid
    w = walls.along(c.x, c.y)
    if w is None or yard.area > 60:
        return None
    turned = rotate(yard, -w, origin=c)
    x0, z0, x1, z1 = turned.bounds
    full = turned.area / ((x1 - x0) * (z1 - z0))
    if full < 0.45:
        return None
    k = math.sqrt(full)
    g = turned.centroid
    a, b = (x1 - x0) * k / 2, (z1 - z0) * k / 2
    return rotate(box(g.x - a, g.y - b, g.x + a, g.y + b), w, origin=c)


def ring(coords):
    pts = []
    for x, z in list(coords)[:-1]:
        q = [round(x, 2), round(z, 2)]
        if not pts or q != pts[-1]:
            pts.append(q)
    return pts


def lay_all(prisms, around, clear):
    """The list with its yards laid; `around`: the walls, roads, hedges and trees that count."""
    walls, roads, road_at, bars, bar_at, trunks, trunk_at = around
    mine, rest, where = {k: [] for k in KINDS}, [], []
    for i, p in enumerate(prisms):
        yard = p["m"] in KINDS and p["y1"] == Y1 and p.get("d") == 8 and "lm" not in p
        if yard and not any(abs(q[0] - x) < 0.02 and abs(q[1] - z) < 0.02 for q in p["p"][0] for x, z in KEEP) and not any(c.contains(poly(p["p"])) for c in clear):
            mine[p["m"]].append(p)
            where.append(i)
        else:
            rest.append(p)
    done = kept = before = after = 0
    out = []
    for kind, pieces in mine.items():
        whole = unary_union([poly(p["p"]).buffer(0.06, **MITRE) for p in pieces]).buffer(-0.06, **MITRE)
        before += sum(len(r) for p in pieces for r in p["p"])
        for yard in parts(whole):
            if yard.area < CRUMB:
                continue
            area = yard.buffer(4)
            by = [unary_union([walls.solid[k] for k in walls.blocks.query(area)]), unary_union([roads[k] for k in road_at.query(area)]).intersection(box(*area.bounds)),
                  unary_union([bars[k].buffer(0.12) for k in bar_at.query(area)]), [trunks[k] for k in trunk_at.query(area)]]
            got = next((g for g in (lay(yard, walls, *by, fit) for fit in FIT) if g), None)
            if not got and (r := patch(yard, walls)):
                r = parts(r.difference(unary_union(by[:3])))
                got = [max(r, key=lambda q: q.area)] if r else None
            done, kept = done + (got is not None), kept + (got is None)
            for q in got or [yard]:
                rings = [r for r in (ring(q.exterior.coords), *[ring(h.coords) for h in q.interiors]) if len(r) > 2]
                after += sum(map(len, rings))
                out.append({"m": kind, "y0": -0.15, "y1": Y1, "p": rings, "d": 8})
    print(f"yards: {done} laid, {kept} kept as they were; {len(where)} pieces are {len(out)}, {before} corners are {after}")
    return rest[: where[0]] + out + rest[where[0] :]


def main():
    village, shell = (json.loads(f.read_text(encoding="utf-8")) for f in (VILLAGE, RING))
    near = shell["surroundings"]
    prisms = village["prisms"] + near["prisms"]
    clear = [Polygon(r).buffer(0.35) for c in json.loads(HOMES.read_text(encoding="utf-8"))["clusters"].values() for r in c["clear"]]
    roads = [q for p in prisms if p["m"] == "road" for q in parts(poly(p["p"]))]
    bars = [q for p in prisms if p["m"] in ("nb_hedge", "hedge", "fence") for q in parts(poly(p["p"]))]
    trunks = [(t["x"], t["z"]) for t in village["trees"] + near["trees"]]
    around = (Walls(prisms), roads, STRtree(roads), bars, STRtree(bars), trunks, STRtree([Point(t) for t in trunks]))
    for file, data, holds in ((VILLAGE, village, village), (RING, shell, near)):
        if holds.get("laid"):
            print(f"{file.name}: laid already")
            continue
        holds["prisms"] = lay_all(holds["prisms"], around, clear)
        holds["laid"] = 1
        if "--dry" not in sys.argv:
            file.write_text(json.dumps(data, separators=(",", ":"), ensure_ascii=False), encoding="utf-8", newline="")


if __name__ == "__main__":
    main()
