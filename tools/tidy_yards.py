"""The yards and drives without the marks of the aerial photo they were traced from: pave_light, pave_warm and the yards of
gravel in web/src/data/village.json and, for the ring round home, web/src/data/house_shell.json.

tools/straighten_pavings.py laid their sides along the walls. What it left, and nobody lays:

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
from shapely.geometry import Point, Polygon
from shapely.ops import unary_union

from straighten_pavings import DATA, HOMES, KEEP, KINDS, RING, VILLAGE, Y1, parts, poly

CARS = DATA.parents[1] / "shared" / "car.json"
POINT = 60  # degrees: a corner sharper than this is a point
THIN = 0.45  # m: and so is an end narrower than this
END, DEEP = 0.8, 6.0  # m: how wide it is where it is cut, and how far in at most
MOST = (3.0, 0.35)  # m2, and a share of the yard: a cut takes no more
WALL, KERB, BESIDE = 1.2, 0.5, 0.35  # m: this near a wall, the street or other paving a point stays
FRONT = {"d": 1.6, "g": 5.5}  # m kept before a door and a garage, and FRONT_SIDE beside it
FRONT_SIDE = 0.3


def turning(r):
    """Twice the area, with a sign: which way round the outline goes."""
    return sum(x * r[(i + 1) % len(r)][1] - z * r[(i + 1) % len(r)][0] for i, (x, z) in enumerate(r))


def cm(p):
    return [round(p[0], 2), round(p[1], 2)]


class Ground:
    """All that lies and stands about, to look up what is near a place."""

    def __init__(self, sets, runs, doors, cars):
        self.walls = [q for s in sets for p in s if p["m"].startswith("nb_") and p["m"] not in ("nb_hedge", "nb_roof") and p["y1"] - p["y0"] >= 1.5 for q in parts(poly(p["p"]))]
        self.street = [q for s in sets for p in s if p["m"] == "road" for q in parts(poly(p["p"]))] + [q for r in runs for q in strips(r)]
        self.fronts = [front(d) for d in doors]
        self.cars = cars
        self.trees = {k: STRtree(v) for k, v in (("walls", self.walls), ("street", self.street), ("fronts", self.fronts), ("cars", self.cars))}

    def near(self, what, g, within):
        """What of `what` comes within that many metres of g."""
        of = getattr(self, what)
        return [of[i] for i in self.trees[what].query(g, predicate="dwithin", distance=within)]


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
    """The outline without its points and thin tails: each ends square, END m wide. `stays(x, z)`: a point there is left
    as it is; `lost(piece)`: whether that piece may not go."""
    out = ring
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
                if math.dist(l, r) < END:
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


def main():
    village, shell = (json.loads(f.read_text(encoding="utf-8")) for f in (VILLAGE, RING))
    near = shell["surroundings"]
    sets = (village["prisms"], near["prisms"])
    detail = json.loads((DATA / "roadDetail.json").read_text(encoding="utf-8"))
    models = json.loads((DATA / "modelDoors.json").read_text(encoding="utf-8"))["models"]
    doors = [d for m in models.values() for one in m["doors"] for d in one]
    doors += [[*o["a"], *o["b"], *o["n"], o["k"]] for s in (village, near) for o in s["openings"] if o["k"] in FRONT and o["y"][0] < 3]
    parked = [c[:3] for c in json.loads((DATA / "roads.json").read_text(encoding="utf-8"))["parked"]] + [[c["park"][k] for k in ("x", "z", "yaw")] for c in json.loads(CARS.read_text(encoding="utf-8"))["cars"].values()]
    cars = [Polygon([(x - math.sin(a) * f * 2.5 + math.cos(a) * s, z - math.cos(a) * f * 2.5 - math.sin(a) * s) for f, s in ((1, 1), (1, -1), (-1, -1), (-1, 1))]) for x, z, a in parked]
    clear = [Polygon(r).buffer(0.35) for c in json.loads(HOMES.read_text(encoding="utf-8"))["clusters"].values() for r in c["clear"]]
    ground = Ground(sets, detail["runs"], doors, cars)
    # The yards, and whatever else is hard underfoot: a point that touches it stays.
    flat = [p for s in sets for p in s if p.get("d") == 8 and p["y1"] <= 0 and p["m"] in (*KINDS, "road", "pave_grey", "pave_walk", "concrete")]
    shapes = [poly(p["p"]) for p in flat]
    beside = STRtree(shapes)
    yards = [i for i, p in enumerate(flat) if p["m"] in KINDS and p["y1"] == Y1 and "lm" not in p
             and not any(abs(q[0] - x) < 0.02 and abs(q[1] - z) < 0.02 for q in p["p"][0] for x, z in KEEP) and not any(c.contains(shapes[i]) for c in clear)]
    cut, off = 0, 0.0
    for i in yards:
        ring = flat[i]["p"][0]
        others = [shapes[j] for j in beside.query(shapes[i].buffer(1)) if j != i]

        def stays(x, z):
            at = Point(x, z)
            return any(q.distance(at) < BESIDE for q in others) or ground.near("walls", at, WALL) or ground.near("street", at, KERB)

        new = blunt(ring, stays, lambda piece: any(q.intersection(piece).area > 0.03 for q in ground.near("fronts", piece, 0) + ground.near("cars", piece, 0)))
        if new is not ring:
            cut += 1
            off += (abs(turning(ring)) - abs(turning(new))) / 2
            flat[i]["p"][0] = new
            shapes[i] = poly(flat[i]["p"])
    print(f"{len(yards)} yards: {cut} ended in a point, {off:.0f} m2 off")
    if "--dry" not in sys.argv:
        for file, data in ((VILLAGE, village), (RING, shell)):
            file.write_text(json.dumps(data, separators=(",", ":"), ensure_ascii=False), encoding="utf-8", newline="")


if __name__ == "__main__":
    main()
