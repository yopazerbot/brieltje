"""Puts the poles that stand on a street beside it: the concrete ones, the lanterns and the lamp posts of the village's and the
ring's data.

The poles come from open data and pictures (tools/geodata.py, tools/street.py), the streets as they are drawn from
tools/road_detail.py: a carriageway, its gutter and kerb, and where there is no kerb the strip in the road's own asphalt or
concrete beside it. A pole over that line stood in the asphalt, some in the way of a car. It goes to the nearest free ground
beside the street, its block and its height with it: rather a verge or a pavement than somebody's drive, and never before a
door or a garage. One in the strip beside the carriageway goes no further than NEAR, and otherwise stays: such a strip is as
wide as a forecourt in places, and a pole may well stand in it.

    python tools/clear_poles.py [--dry]

Changes web/src/data/village.json and house_shell.json in place (the poles and their blocks, nothing else) and prints which
ones moved. The cables hang from the poles by number, so they follow. Run it after tools/road_detail.py; on tidy data it
changes nothing. Molenhoek's rebuilt stretch is left alone: its poles become lamp posts behind the new pavement when the game
starts (web/src/world/streetModel.ts).
web/src/world/polesClear.test.mjs checks the result.
"""

import json
import math
import struct
import sys
from pathlib import Path

from shapely.geometry import LineString, Point, Polygon
from shapely.ops import unary_union
from shapely.strtree import STRtree

from clear_trees import YARDS
from molenhoek_survey import Relief

ROOT = Path(__file__).resolve().parent.parent / "web"
DATA = ROOT / "src" / "data"

# Streets whose strip beside the carriageway, where there is no kerb, is the road's own surface (world/roadDetail.ts PROFILES).
OWN_APRON = ("asphalt", "kh", "kh_dash", "kw", "briel", "lane", "lane_asphalt", "lane_loose")
SETTS = {"kerkhof": 0.45}  # m: the row of setts just outside the carriageway there
KERB = 0.12  # m
OFF = 0.25  # m between the street and the middle of a pole
FAR, NEAR = 2.0, 1.0  # m: how far one goes at most, from the carriageway and from the strip beside it
DOOR = 1.5  # m kept before a door or a garage


def ring(flat):
    return [(flat[i], flat[i + 1]) for i in range(0, len(flat), 2)]


def valid(p):
    return p if p.is_valid else p.buffer(0)


def surface(run, strip):
    """A street's carriageway with its kerbs, from station to station, as one shape; `strip`: with what lies beside it in the same surface."""
    pts, n = ring(run["p"]), len(run["p"]) // 2
    sides = []
    for k in range(n):
        (ax, az), (bx, bz) = pts[max(0, k - 2)], pts[min(n - 1, k + 2)]
        d = math.hypot(bx - ax, bz - az) or 1.0
        nx, nz = -(bz - az) / d, (bx - ax) / d
        at = []
        for side in (0, 1):
            wide = run["w"][2 * k + side]
            if run["k"][k] & (1 << side):
                wide += KERB
            else:
                wide += max(SETTS.get(run["pf"], 0.0), run["q"][2 * k + side] if strip and run["pf"] in OWN_APRON else 0.0)
            at.append((pts[k][0] + nx * wide * (1 - 2 * side), pts[k][1] + nz * wide * (1 - 2 * side)))
        sides.append(at)
    quads = [Polygon([a[0], b[0], b[1], a[1]]) for a, b in zip(sides, sides[1:])]
    return unary_union([valid(q) for q in quads if q.area > 1e-4])


def rebuilt():
    """The stretch of Molenhoek whose poles the game replaces: a test for a point on it."""
    raw = (ROOT / "public" / "models" / "molenhoek.glb").read_bytes()
    nodes = json.loads(raw[20:20 + struct.unpack("<I", raw[12:16])[0]])["nodes"]
    poles = next(q["extras"]["poles"] for q in nodes if "poles" in q.get("extras", {}))
    line, reach = LineString(poles["line"]), poles["reach"]
    return lambda q: line.distance(q) <= reach


class Ground:
    """The streets, and what else stands or lies where a pole could go."""

    def __init__(self, sets, detail):
        junctions = [valid(Polygon(ring(f["r"][0]), [ring(h) for h in f["r"][1:] if len(h) > 5])) for f in detail["fills"] if f["m"] == "road" or f["m"].startswith("pf:")]
        self.lane = STRtree([surface(r, False) for r in detail["runs"]])
        self.street = STRtree([surface(r, True) for r in detail["runs"]] + junctions)
        self.stands, self.yards = [], []
        for p in (p for d in sets for p in d["prisms"]):
            shape = valid(Polygon(p["p"][0], [h for h in p["p"][1:] if len(h) > 2]))
            if p["m"] in YARDS:
                self.yards.append(shape)
            elif p["m"] != "pole" and p["m"] != "forest" and p["y1"] - p["y0"] > 0.3:
                self.stands.append(shape.buffer(0.5 if p["m"].startswith("nb_") and p["m"] != "nb_hedge" else 0.2))
        doors = [LineString([o["a"], o["b"]]) for d in sets for o in d.get("openings", []) if o["k"] in ("d", "g") and o["y"][0] < 3]
        self.stands += [d.buffer(DOOR) for d in doors]
        self.stand, self.yard = STRtree(self.stands), STRtree(self.yards)

    @staticmethod
    def hit(tree, q):
        return len(tree.query(q, predicate="intersects")) > 0

    def beside(self, q, others):
        """The nearest free spot beside the street: on open ground, else on somebody's paving, else, for a pole in the carriageway, in the strip beside it."""
        lane = self.hit(self.lane, q)
        for street, yards in ((self.street, False), (self.street, True)) + (((self.lane, True),) if lane else ()):
            for k in range(1, round((FAR if lane else NEAR) * 20) + 1):
                for a in range(72):
                    s = Point(round(q.x + math.cos(a * math.pi / 36) * k * 0.05, 2), round(q.y + math.sin(a * math.pi / 36) * k * 0.05, 2))
                    if self.hit(street, s.buffer(OFF)) or self.hit(self.stand, s) or (not yards and self.hit(self.yard, s)):
                        continue
                    if all(math.hypot(s.x - x, s.y - z) > 0.7 for x, z in others):
                        return s
        return None


def main():
    files = {name: json.loads((DATA / name).read_text(encoding="utf-8")) for name in ("village.json", "house_shell.json")}
    sets = {name: whole if name == "village.json" else whole["surroundings"] for name, whole in files.items()}
    detail = json.loads((DATA / "roadDetail.json").read_text(encoding="utf-8"))
    ground, relief, on_stretch = Ground(sets.values(), detail), Relief(), rebuilt()
    trunks = [(t["x"], t["z"]) for d in sets.values() for t in d["trees"]] + [(p["x"], p["z"]) for d in sets.values() for p in d["poles"]]
    for name, whole in files.items():
        data, moved, left = sets[name], [], []
        for p in data["poles"]:
            q = Point(p["x"], p["z"])
            if not ground.hit(ground.street, q) or on_stretch(q):
                continue
            s = ground.beside(q, [t for t in trunks if t != (p["x"], p["z"]) and math.hypot(t[0] - q.x, t[1] - q.y) < FAR + 1])
            if s is None:
                left.append((p["x"], p["z"], "carriageway" if ground.hit(ground.lane, q) else "beside it"))
                continue
            dx, dz, up = s.x - q.x, s.y - q.y, relief.height(s.x, s.y) - relief.height(q.x, q.y)
            for b in data["prisms"]:
                (x0, z0), (x1, z1) = b["p"][0][0], b["p"][0][2] if len(b["p"][0]) > 2 else b["p"][0][0]
                if b["m"] == "pole" and math.hypot((x0 + x1) / 2 - q.x, (z0 + z1) / 2 - q.y) < 0.2:
                    b["p"] = [[[round(x + dx, 2), round(z + dz, 2)] for x, z in r] for r in b["p"]]
                    b["y0"], b["y1"] = round(b["y0"] + up, 2), round(b["y1"] + up, 2)
            p["x"], p["z"] = s.x, s.y
            if "y" in p:
                p["y"] = round(p["y"] + up, 2)
            moved.append((q.x, q.y, round(math.hypot(dx, dz), 2)))
        print(f"{name}: {len(moved)} poles put beside the street (x, z, how far)", moved)
        if left:
            print(f"{name}: {len(left)} stay", left)
        if moved and "--dry" not in sys.argv:
            (DATA / name).write_text(json.dumps(whole, separators=(",", ":"), ensure_ascii=False), encoding="utf-8", newline="")


if __name__ == "__main__":
    main()
