"""Takes the trees out of the village's and the ring's data that stand in a house, and puts those on a road beside it.

The trees come from the laser scan as the tops of the greenery (tools/geodata.py), so a branch over a roof, or a plant on
it, came out as a tree with its trunk indoors: a crown grew out of a flat roof, a trunk stood in a carport. And a tree that
leans over a road, or whose top is a bough over it, came out with its trunk on the road: a whole row of them stood on a
lane, others in the grass between the two ruts of a track. Such a tree goes to the nearest free ground beside the road (BESIDE), its crown with it; where there is none it goes
altogether. One in a swimming pool, or on its edge, goes too.

    python tools/clear_trees.py [--dry]

Changes web/src/data/village.json and house_shell.json in place (their trees, nothing else) and prints which ones went or
moved. Run it after the houses or the roads changed (tools/refit_roofs.py, tools/flat_lids.py); on tidy data it changes
nothing.
web/src/world/treesClear.test.mjs checks the result.
"""

import json
import math
import sys
from pathlib import Path

from shapely.geometry import Point, Polygon
from shapely.ops import unary_union
from shapely.strtree import STRtree

from molenhoek_survey import Relief

DATA = Path(__file__).resolve().parent.parent / "web" / "src" / "data"

# Trees in or against the houses we made by hand, whose walls these files don't hold (x, z in the model's metres), seen in
# the game: under a drawn roof, or out of one.
SEEN = [
    (434.58, -765.05), (592.8, -772.67), (620.69, -420.85), (731.59, -735.98), (1494.95, -391.47), (686.56, 657.61), (257.1, -264.08),
]


ROADS = ("road", "track")
RUTS = 0.9  # m, half of the widest strip of grass between a track's two ruts: they are one road
YARDS = ("pave_light", "pave_warm", "pave_grey", "gravel", "concrete", "pool_water")
# m between a road's edge and the middle of a trunk put beside it, and how far it goes at most: closer to the road (a narrow
# strip before a fence, a planting square in the pavement) before further from where the scan saw it.
BESIDE = ((0.7, 3.0), (0.35, 3.0), (0.35, 5.0))
APART = 1.5  # m between two trunks
POOLSIDE = 0.6  # m round a swimming pool where no trunk stands: its coping


def indoors(prisms):
    """The houses' wall blocks and lids: a test for a point in one."""
    rings = [Polygon(p["p"][0], p["p"][1:]) for p in prisms if p["m"].startswith("nb_") and p["m"] != "nb_hedge"]
    tree = STRtree(rings)
    return lambda q: any(rings[i].contains(q) for i in tree.query(q))


def clear(data):
    """The trees that stay, and the ones that go."""
    inside = indoors(data["prisms"])
    gone = [t for t in data["trees"] if inside(Point(t["x"], t["z"])) or any(abs(t["x"] - x) < 0.05 and abs(t["z"] - z) < 0.05 for x, z in SEEN)]
    pools = unary_union([Polygon(p["p"][0]) for p in data["prisms"] if p["m"] == "pool_water"]).buffer(POOLSIDE)
    gone += [t for t in data["trees"] if t not in gone and pools.contains(Point(t["x"], t["z"]))]
    ids = {id(t) for t in gone}
    data["trees"] = [t for t in data["trees"] if id(t) not in ids]
    return gone


class Ground:
    """What lies and stands on the ground, of both files together: a trunk's place beside a road is free or it isn't."""

    def __init__(self, sets):
        self.roads, self.taken, tracks = [], [], []
        for p in (p for d in sets for p in d["prisms"]):
            ring = Polygon(p["p"][0], [h for h in p["p"][1:] if len(h) > 2])
            ring = ring if ring.is_valid else ring.buffer(0)
            if p["m"] in ROADS:
                self.roads.append(ring)
                if p["m"] == "track":
                    tracks.append(ring)
            elif p["m"] in YARDS:
                self.taken.append(ring.buffer(0.2))
            elif p["y1"] - p["y0"] > 0.3 and p["m"] != "forest":
                self.taken.append(ring.buffer(0.9 if p["m"].startswith("nb_") and p["m"] != "nb_hedge" else 0.4))
        whole = unary_union(tracks).buffer(RUTS, join_style="mitre").buffer(-RUTS, join_style="mitre")
        self.roads += getattr(whole, "geoms", [whole])
        self.road, self.stands = STRtree(self.roads), STRtree(self.taken)

    def on_road(self, q):
        return len(self.road.query(q, predicate="intersects")) > 0

    def free(self, q, edge, trunks):
        near = self.road.query(q.buffer(edge), predicate="intersects")
        return not len(near) and not len(self.stands.query(q, predicate="intersects")) and all(math.hypot(q.x - x, q.y - z) >= APART for x, z in trunks)


def beside(data, ground, relief, trunks):
    """The trees on a road go beside it: what moved, and the ones that go for want of a place."""
    moved, gone = [], []
    for t in data["trees"]:
        q = Point(t["x"], t["z"])
        if not ground.on_road(q):
            continue
        others = [o for o in trunks if o != (t["x"], t["z"]) and math.hypot(o[0] - q.x, o[1] - q.y) < BESIDE[-1][1] + APART]
        ways = [(edge, k * 0.1, a * math.pi / 36) for edge, far in BESIDE for k in range(3, int(far * 10) + 1) for a in range(72)]
        spot = next((s for edge, d, a in ways if ground.free(s := Point(round(q.x + math.cos(a) * d, 2), round(q.y + math.sin(a) * d, 2)), edge, others)), None)
        trunks.discard((t["x"], t["z"]))
        if spot is None:
            gone.append(t)
            continue
        moved.append((t["x"], t["z"], round(math.hypot(spot.x - q.x, spot.y - q.y), 1)))
        t["y"] = round(t["y"] + relief.height(spot.x, spot.y) - relief.height(q.x, q.y), 2)
        t["x"], t["z"] = spot.x, spot.y
        trunks.add((t["x"], t["z"]))
    ids = {id(t) for t in gone}
    data["trees"] = [t for t in data["trees"] if id(t) not in ids]
    return moved, gone


def main():
    files = {name: json.loads((DATA / name).read_text(encoding="utf-8")) for name in ("village.json", "house_shell.json")}
    sets = {name: whole if name == "village.json" else whole["surroundings"] for name, whole in files.items()}
    ground, relief = Ground(sets.values()), Relief()
    trunks = {(t["x"], t["z"]) for d in sets.values() for t in d["trees"]}
    for name, whole in files.items():
        path, data = DATA / name, sets[name]
        gone = clear(data)
        moved, lost = beside(data, ground, relief, trunks)
        gone += lost
        print(f"{name}: {len(gone)} trees gone", [(t["x"], t["z"], t["h"]) for t in gone])
        print(f"{name}: {len(moved)} trees put beside the road (x, z, how far)", moved)
        if (gone or moved) and "--dry" not in sys.argv:
            path.write_text(json.dumps(whole, separators=(",", ":"), ensure_ascii=False), encoding="utf-8", newline="")


if __name__ == "__main__":
    main()
