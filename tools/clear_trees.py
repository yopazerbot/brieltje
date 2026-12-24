"""Takes the trees out of the village's and the ring's data that stand in a house.

The trees come from the laser scan as the tops of the greenery (tools/geodata.py), so a branch over a roof, or a plant on
it, came out as a tree with its trunk indoors: a crown grew out of a flat roof, a trunk stood in a carport.

    python tools/clear_trees.py [--dry]

Changes web/src/data/village.json and house_shell.json in place (their trees, nothing else) and prints which ones went.
Run it after the houses changed (tools/refit_roofs.py, tools/flat_lids.py); on tidy data it changes nothing.
web/src/world/treesClear.test.mjs checks the result.
"""

import json
import sys
from pathlib import Path

from shapely.geometry import Point, Polygon
from shapely.strtree import STRtree

DATA = Path(__file__).resolve().parent.parent / "web" / "src" / "data"

# Trees in or against the houses we made by hand, whose walls these files don't hold (x, z in the model's metres), seen in
# the game: under a drawn roof, or out of one.
SEEN = [
    (434.58, -765.05), (592.8, -772.67), (620.69, -420.85), (731.59, -735.98), (1494.95, -391.47), (686.56, 657.61), (257.1, -264.08),
]


def indoors(prisms):
    """The houses' wall blocks and lids: a test for a point in one."""
    rings = [Polygon(p["p"][0], p["p"][1:]) for p in prisms if p["m"].startswith("nb_") and p["m"] != "nb_hedge"]
    tree = STRtree(rings)
    return lambda q: any(rings[i].contains(q) for i in tree.query(q))


def clear(data):
    """The trees that stay, and the ones that go."""
    inside = indoors(data["prisms"])
    gone = [t for t in data["trees"] if inside(Point(t["x"], t["z"])) or any(abs(t["x"] - x) < 0.05 and abs(t["z"] - z) < 0.05 for x, z in SEEN)]
    ids = {id(t) for t in gone}
    data["trees"] = [t for t in data["trees"] if id(t) not in ids]
    return gone


def main():
    for name in ("village.json", "house_shell.json"):
        path = DATA / name
        whole = json.loads(path.read_text(encoding="utf-8"))
        gone = clear(whole if name == "village.json" else whole["surroundings"])
        print(f"{name}: {len(gone)} trees gone", [(t["x"], t["z"], t["h"]) for t in gone])
        if gone and "--dry" not in sys.argv:
            path.write_text(json.dumps(whole, separators=(",", ":"), ensure_ascii=False), encoding="utf-8", newline="")


if __name__ == "__main__":
    main()
