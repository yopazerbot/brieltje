"""The yards and drives without the marks of the aerial photo they were traced from: pave_light, pave_warm and the yards of
gravel in web/src/data/village.json and, for the ring round home, web/src/data/house_shell.json.

tools/straighten_pavings.py laid their sides along the walls. What it left, and nobody lays:

- Steps: it took every side for one along a wall or square to it, so a side that really runs aslant or in a bend became a
  staircase of blocks of 2 to 5 m. Such a run becomes one straight side, or two at a bend, with as much ground as before
  (tools/yard_sides.py). A jog of less than about 1.5 m goes too; an L or a U with real legs stays. No new ground on a
  wall, the street, other paving, a field or a tree, or past a hedge or a fence; and what lay against a wall, the street
  or other paving still does.
- Corners: two parts of a yard that touch at a corner only. A metre of paving joins them.
- Points: paving that runs out into a lawn in a needle, or in a tail a hand wide. Such an end is cut square where it gets
  too narrow to walk on (END). A point at a wall, at the street or at other paving stays: there it is the way to a door,
  the edge of a terrace or the mouth of a drive. Nothing goes from before a door or a garage, or from under a parked car.

    tools/.venv/Scripts/python.exe tools/tidy_yards.py [--dry]
then, as after every change to the yards: tools/road_detail.py, tools/pasture_fences.mjs, tools/tidy_fences.mjs,
tools/drive_cars.mjs, tools/farmland.py and tools/ring_beside.mjs.

It changes outlines only: every block keeps its place in the list, its kind and its height. Run again, it finds nothing
more to do. web/src/world/yardShapes.test.mjs checks the result.
"""
import json
import math
import sys
from pathlib import Path

from shapely import STRtree
from shapely.affinity import rotate
from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import unary_union

from straighten_pavings import DATA, HOMES, KEEP, KINDS, RING, VILLAGE, Y1, angle, parts, poly
from yard_sides import clean, cm, straighter, turning

CARS = DATA.parents[1] / "shared" / "car.json"
POINT = 60  # degrees: a corner sharper than this is a point
THIN = 0.45  # m: and so is an end narrower than this
END, DEEP = 0.8, 6.0  # m: how wide it is where it is cut, and how far in at most
MOST = (3.0, 0.35)  # m2, and a share of the yard: a cut takes no more
WALL, KERB, BESIDE = 1.2, 0.5, 0.35  # m: this near a wall, the street or other paving a point stays
FRONT = {"d": 1.6, "g": 5.5}  # m kept before a door and a garage, and FRONT_SIDE beside it
FRONT_SIDE = 0.3
TOUCH = 0.3  # m: a side this near a wall, the street or other paving lies against it
DEPTH = 2.0  # m: no piece that comes or goes sticks out further. A path may be thin, and still lead somewhere
PAST = 0.25  # m: how far new ground may reach past the middle line of a hedge or a fence, as tools/tidy_fences.mjs has it
JOIN = 0.5  # m: half the size of the square that joins two parts of a yard
SOFT = ("field_soil", "field_dark", "field_crop", "forest", "track", "pool_water")


class Ground:
    """All that lies and stands about, to look up what is near a place."""

    def __init__(self, village, near):
        sets = (village["prisms"], near["prisms"])
        read = lambda f: json.loads(f.read_text(encoding="utf-8"))  # noqa: E731
        every = lambda ok: [q for s in sets for p in s if ok(p) for q in parts(poly(p["p"]))]  # noqa: E731
        doors = [d for m in read(DATA / "modelDoors.json")["models"].values() for one in m["doors"] for d in one]
        doors += [[*o["a"], *o["b"], *o["n"], o["k"]] for s in (village, near) for o in s["openings"] if o["k"] in FRONT and o["y"][0] < 3]
        parked = [c[:3] for c in read(DATA / "roads.json")["parked"]] + [[c["park"][k] for k in ("x", "z", "yaw")] for c in read(CARS)["cars"].values()]
        self.of = {
            "walls": every(lambda p: p["m"].startswith("nb_") and p["m"] not in ("nb_hedge", "nb_roof") and p["y1"] - p["y0"] >= 1.5),
            "street": every(lambda p: p["m"] == "road") + [q for r in read(DATA / "roadDetail.json")["runs"] for q in strips(r)],
            "fronts": [front(d) for d in doors],
            "cars": [car(*c) for c in parked],
            "soft": every(lambda p: p["m"] in SOFT) + [Polygon(d["rim"]).buffer(0) for d in village.get("dips", []) if d.get("water")],
            "bars": [middle(g) for g in every(lambda p: p["m"] in ("nb_hedge", "hedge", "fence"))],
            "trees": [Point(t["x"], t["z"]) for t in village["trees"] + near["trees"]],
        }
        self.trees = {k: STRtree(v) for k, v in self.of.items()}

    def near(self, what, g, within=0.0):
        """What of `what` comes within that many metres of g."""
        return [self.of[what][i] for i in self.trees[what].query(g, predicate="dwithin", distance=within)]


def middle(block):
    """The middle line of a hedge or a fence."""
    r = list(block.minimum_rotated_rectangle.exterior.coords)
    if math.dist(r[0], r[1]) < math.dist(r[1], r[2]):
        r = r[1:]
    return LineString([((r[0][k] + r[3][k]) / 2 for k in (0, 1)), ((r[1][k] + r[2][k]) / 2 for k in (0, 1))])


def car(x, z, yaw):
    """The ground under a parked car."""
    c, s = math.cos(yaw), math.sin(yaw)
    return Polygon([(x - s * f * 2.5 + c * r, z - c * f * 2.5 - s * r) for f, r in ((1, 1), (1, -1), (-1, -1), (-1, 1))])


def strips(run):
    """A street's hard ground (web/src/data/roadDetail.json), carriageway and pavement, from station to station, as
    web/src/world/plots.ts `Streets` has it."""
    p = list(zip(run["p"][::2], run["p"][1::2]))
    n = len(p)

    def normal(k):
        a, b = p[max(0, k - 2)], p[min(n - 1, k + 2)]
        d = math.dist(a, b) or 1
        return -(b[1] - a[1]) / d, (b[0] - a[0]) / d

    def edge(k, side):
        w = (run["w"][2 * k + side] + (run["q"][2 * k + side] or 0)) * (1 - 2 * side)
        return p[k][0] + normal(k)[0] * w, p[k][1] + normal(k)[1] * w

    out = [Polygon([p[k], p[k + 1], edge(k + 1, side), edge(k, side)]) for k in range(n - 1) for side in (0, 1) if math.dist(p[k], p[k + 1]) > 1e-6]
    return [q for g in out for q in parts(g.buffer(0))]


def front(door):
    """The ground before a door or a garage that keeps its paving."""
    ax, az, bx, bz, nx, nz, k = door
    d = math.hypot(bx - ax, bz - az) or 1
    sx, sz, out = (bx - ax) / d * FRONT_SIDE, (bz - az) / d * FRONT_SIDE, FRONT[k]
    return Polygon([(ax - sx, az - sz), (bx + sx, bz + sz), (bx + sx + nx * out, bz + sz + nz * out), (ax - sx + nx * out, az - sz + nz * out)])


def blunt(ring, stays, lost):
    """The outline without its points and thin tails: each ends square, END m wide (a strip narrower than that all along, its
    own width). `stays(x, z)`: a point there is left as it is; `lost(piece)`: whether that piece may not go."""
    out = ring
    box = list(Polygon(ring).minimum_rotated_rectangle.exterior.coords)
    wide = min(END, 0.95 * math.dist(box[0], box[1]), 0.95 * math.dist(box[1], box[2]))
    for _ in range(12):
        way, n, done = math.copysign(1, turning(out)), len(out), True

        def bend(a, b, c):
            """The cosine of the angle inside at b (1: a needle); -1 where the outline bends inwards."""
            u, v = (a[0] - b[0], a[1] - b[1]), (c[0] - b[0], c[1] - b[1])
            if (v[0] * u[1] - v[1] * u[0]) * way <= 0:
                return -1
            return (u[0] * v[0] + u[1] * v[1]) / (math.hypot(*u) * math.hypot(*v) or 1)

        for i in range(n):
            at = lambda k: out[(i + k) % n]  # noqa: E731
            tail = math.dist(at(0), at(1)) < THIN and bend(at(-1), at(0), at(1)) > -0.5 and bend(at(0), at(1), at(2)) > -0.5
            if n < 4 + tail and not (n == 3 and not tail):
                continue
            tip = [(at(0)[0] + at(1)[0]) / 2, (at(0)[1] + at(1)[1]) / 2] if tail else at(0)
            if bend(at(-1), tip, at(1 + tail)) < math.cos(math.radians(POINT)) or stays(*tip):
                continue
            rest = [at(k) for k in range(1 + tail, n)]

            def along(path, m):
                """m metres along it: the place, and how many of its corners after the first lie before that."""
                for k in range(1, len(path)):
                    d = math.dist(path[k - 1], path[k])
                    if d >= m or k == len(path) - 1:
                        t = min(1, m / (d or 1))
                        return (path[k - 1][0] + (path[k][0] - path[k - 1][0]) * t, path[k - 1][1] + (path[k][1] - path[k - 1][1]) * t), k - 1
                    m -= d

            for step in range(round(DEEP / 0.05) + 1):
                (r, by), (l, back) = along([at(int(tail)), *rest], step * 0.05), along([at(0), *rest[::-1]], step * 0.05)
                if by + back > len(rest) - 2:
                    break
                if math.dist(l, r) < wide:
                    continue
                new = [cm(r), *rest[by : len(rest) - back], cm(l)]
                new = [p for k, p in enumerate(new) if math.dist(p, new[(k + 1) % len(new)]) > 0.02]
                piece = Polygon([cm(l), *rest[len(rest) - back :], *([at(0), at(1)] if tail else [at(0)]), *rest[:by], cm(r)]).buffer(0)
                if 0 < piece.area < min(MOST[0], abs(turning(out)) / 2 * MOST[1]) and not lost(piece):
                    out, done = new, False
                break
            if not done:
                break
        if done:
            break
    return out


def joined(rings, solid):
    """A yard whose outline touches itself, with a metre of paving at that corner: its parts are one piece."""
    if Polygon(rings[0]).is_valid:
        return rings
    whole = poly(rings)
    pieces = parts(whole)
    if len(pieces) > 1:
        r = rings[0]
        k = max(range(len(r)), key=lambda i: math.dist(r[i - 1], r[i]))
        tile = rotate(box(-JOIN, -JOIN, JOIN, JOIN), angle(r[k - 1], r[k]), origin=(0, 0))
        spots = [a.intersection(b) for i, a in enumerate(pieces) for b in pieces[i + 1 :] if a.distance(b) < 0.02]
        for p in spots:
            c = p.centroid if not p.is_empty else None
            if c:
                whole = unary_union([whole, Polygon([(c.x + x, c.y + z) for x, z in tile.exterior.coords]).difference(solid)])
        pieces = parts(whole.buffer(0.02, join_style="mitre").buffer(-0.02, join_style="mitre"))
    if len(pieces) != 1:
        return rings
    return [clean(list(q.coords)[:-1]) for q in (pieces[0].exterior, *(h for h in pieces[0].interiors if Polygon(h).area > 0.3))]


def refused(old, new, around):
    """The pieces of ground that may not come or go when a yard is drawn again."""
    more, less = new.difference(old), old.difference(new)
    out = [q for a, b in ((less, new), (more, old)) for q in parts(a.difference(b.buffer(DEPTH))) if q.area > 0.05]
    out += [q for q in parts(more.intersection(around["solid"])) if q.area > 0.05]
    out += [q for g in around["soft"] for q in parts(more.intersection(g)) if q.area > 0.15]
    out += [t.buffer(0.45) for t in around["trees"] if more.distance(t) < 0.45]
    # What lay against a wall, the street or other paving still does: the way on, and a terrace's edge. That may end a
    # metre sooner.
    still = new.intersection(around["edge"])
    out += [q for q in parts(less.intersection(around["edge"])) if q.area > (0.6 if still.distance(q) < 0.05 else 0.35)]
    out += [q for g in around["keep"] for q in parts(less.intersection(g)) if q.area > 0.04]
    # A hedge or a fence may stand on the edge of a yard, not in it (tools/tidy_fences.mjs would cut a way through).
    deep = new.buffer(-PAST).difference(old.buffer(-PAST))
    out += [g.intersection(deep).buffer(0.3) for g in around["bars"] if g.intersection(deep).length > 0.2]
    # Nowhere too narrow to walk where it wasn't.
    wide = [[p for p in parts(g.buffer(-0.45)) if p.area > 0.5] for g in (old, new)]
    if len(wide[1]) > len(wide[0]):
        out.append(new.difference(unary_union(wide[1]).buffer(0.5)))
    return out


def straight(rings, around):
    """The yard with its outline, and those of the lawns in it, without steps."""
    out = list(rings)
    for k in range(len(out)):
        old = poly(out)

        def wrong(ring):
            new = Polygon(ring if k == 0 else out[0], [h for i, h in enumerate(out) if i not in (0, k) and len(h) > 2] + ([ring] if k else []))
            return refused(old, new, around) if new.is_valid else [new.boundary]

        out[k] = straighter(out[k], around["touch"], wrong)
    return out


def tidy(rings, others, ground):
    """One yard drawn again, with the paving beside it in `others`: its rings, and whether steps and points went."""
    about = poly(rings).buffer(5)
    solid = unary_union([*ground.near("walls", about), *ground.near("street", about), *others])
    fronts, cars = ground.near("fronts", about), ground.near("cars", about)
    around = {"solid": solid.buffer(-0.02), "touch": solid.buffer(TOUCH), "edge": solid.buffer(0.5), "keep": fronts + [c.buffer(0.15) for c in cars],
              **{k: ground.near(k, about) for k in ("soft", "bars", "trees")}}

    def stays(x, z):
        at = Point(x, z)
        return any(q.distance(at) < BESIDE for q in others) or ground.near("walls", at, WALL) or ground.near("street", at, KERB)

    def lost(piece):
        return any(q.intersection(piece).area > 0.03 for q in fronts + cars)

    out, steps, points = joined(rings, solid), False, False
    for _ in range(6):
        new = straight(out, around)
        end = blunt(new[0], stays, lost)
        steps, points = steps or new != out, points or end is not new[0]
        new = [end, *new[1:]]
        if new == out:
            break
        out = new
    return out, steps, points


def main():
    village, shell = (json.loads(f.read_text(encoding="utf-8")) for f in (VILLAGE, RING))
    near = shell["surroundings"]
    ground = Ground(village, near)
    clear = [Polygon(r).buffer(0.35) for c in json.loads(HOMES.read_text(encoding="utf-8"))["clusters"].values() for r in c["clear"]]
    # The yards, and whatever else is hard underfoot.
    flat = [p for s in (village["prisms"], near["prisms"]) for p in s if p.get("d") == 8 and p["y1"] <= 0 and p["m"] in (*KINDS, "road", "pave_grey", "pave_walk", "concrete")]
    shapes = [poly(p["p"]) for p in flat]
    beside = STRtree(shapes)
    yards = [i for i, p in enumerate(flat) if p["m"] in KINDS and p["y1"] == Y1 and "lm" not in p
             and not any(abs(q[0] - x) < 0.02 and abs(q[1] - z) < 0.02 for q in p["p"][0] for x, z in KEEP) and not any(c.contains(shapes[i]) for c in clear)]
    before = {i: (sum(map(len, flat[i]["p"])), shapes[i].area) for i in yards}
    steps, points, todo = set(), set(), yards
    for _ in range(6):
        again = set()
        for i in todo:
            by = [j for j in beside.query(shapes[i].buffer(8)) if j != i]
            new, stepped, pointed = tidy(flat[i]["p"], [shapes[j] for j in by], ground)
            if new != flat[i]["p"]:
                flat[i]["p"], shapes[i] = new, poly(new)
                again.update([i, *by])
                steps |= {i} if stepped else set()
                points |= {i} if pointed else set()
        todo = [i for i in yards if i in again]  # what lies beside a yard that changed may fit another way now
        if not todo:
            break
    corners, area = (sum(before[i][k] - (sum(map(len, flat[i]["p"])), shapes[i].area)[k] for i in yards) for k in (0, 1))
    print(f"{len(yards)} yards: {len(steps)} had steps, {len(points)} ended in a point; {corners} corners and {area:.0f} m2 fewer")
    if "--dry" not in sys.argv:
        for file, data in ((VILLAGE, village), (RING, shell)):
            file.write_text(json.dumps(data, separators=(",", ":"), ensure_ascii=False), encoding="utf-8", newline="")


if __name__ == "__main__":
    main()
