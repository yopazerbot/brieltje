"""Flat roofs on the open-data houses that had none: brick lay open to the sky.

The laser fit (tools/roofs.py) wrote some flat roofs down as pitched ones without a rise. The game drew them as roof
tiles exactly on the walls' tops, so brick and tiles flickered through each other; and where a house has more corners
than its fitted rectangle, the rest had no roof at all. Each block whose top lies open gets a flat roof's lid as the
village's other flat roofs have (`nb_roof`: the game draws its gravel or bitumen and its edge, world/surroundings.ts),
and the level roofs over it go. Private homes stay as they are. A second run finds nothing.

Works on web/src/data/village.json and house_shell.json in place, the lids at the end of the list (what breaks is
counted by its place in it, shared/smash.mjs):
    tools/.venv/Scripts/python.exe tools/flat_lids.py [--dry]
"""
import json
import sys

from shapely.geometry import Polygon
from shapely.ops import unary_union
from shapely.strtree import STRtree

from straighten_pavings import HOMES, RING, VILLAGE

LEVEL = 0.35  # m: a roof that rises less is flat
OPEN = 6.0  # m2: a smaller open spot is a ledge between two blocks
OVER = 0.2  # m: a lid stands out over its walls, and is as thick
NOT_WALLS = {"nb_roof", "nb_hedge", "nb_glass"}


def shape(p):
    q = Polygon(p["p"][0], p["p"][1:])
    return q if q.is_valid else q.buffer(0)


def pieces(q):
    return [g for g in getattr(q, "geoms", [q]) if g.geom_type == "Polygon" and not g.is_empty]


def lids(data, clear):
    """The lids to add and the level roofs that go."""
    walls = [p for p in data["prisms"] if p["m"].startswith("nb_") and p["m"] not in NOT_WALLS and p["y1"] - p["y0"] > 1.2 and not p.get("lm")]
    old = [p for p in data["prisms"] if p["m"] == "nb_roof"]
    roofs = data["roofs"]
    W, L, R = [shape(p) for p in walls], [shape(p) for p in old], [Polygon(r["p"]).buffer(0) for r in roofs]
    tw, tl, tr = STRtree(W), STRtree(L), STRtree(R)
    level = lambda r: r["ridge"] - r["y"] <= LEVEL and not r.get("ceiling") and not r.get("lm")
    new, gone = [], set()
    for i, p in enumerate(walls):
        g, top = W[i], p["y1"]
        higher = [W[k] for k in tw.query(g) if k != i and walls[k]["y1"] > top + 0.02 and walls[k]["y0"] < top + 0.6]
        # Blocks on one height side by side overlap a little: the first of them has the roof there.
        same = [W[k] for k in tw.query(g) if k < i and abs(walls[k]["y1"] - top) <= 0.02]
        over = [L[k] for k in tl.query(g) if old[k]["y0"] > top - 0.6]
        over += [R[k] for k in tr.query(g) if roofs[k]["y"] > top - 0.6 and not level(roofs[k])]
        bare = g.difference(unary_union(higher + same + over).buffer(0.02)) if higher or same or over else g
        for q in pieces(bare.buffer(-0.15).buffer(0.15, join_style=2)):
            if q.area < OPEN or q.intersects(clear):
                continue
            lid = q.buffer(OVER, join_style=2)
            if higher:
                lid = lid.difference(unary_union(higher).buffer(-0.05))
            if over:  # up to the roof beside it, not through its slope
                lid = lid.difference(unary_union(over).buffer(-0.05))
            lid = max(pieces(lid), key=lambda a: a.area).simplify(0.03)
            rings = [[[round(x, 2), round(z, 2)] for x, z in r.coords[:-1]] for r in (lid.exterior, *lid.interiors) if Polygon(r).area > 0.5]
            new.append({"m": "nb_roof", "y0": top, "y1": round(top + OVER, 3), "p": rings})
            gone |= {k for k in tr.query(q) if level(roofs[k]) and abs(roofs[k]["y"] - top) < 0.6 and R[k].intersection(q).area > 0.3 * R[k].area}
    return new, gone


def main():
    clear = unary_union([Polygon(r).buffer(0.35) for c in json.loads(HOMES.read_text(encoding="utf-8"))["clusters"].values() for r in c["clear"]])
    for file in (VILLAGE, RING):
        data = json.loads(file.read_text(encoding="utf-8"))
        holds = data if file is VILLAGE else data["surroundings"]
        new, gone = lids(holds, clear)
        print(f"{file.name}: {len(new)} flat roofs laid ({sum(Polygon(p['p'][0]).area for p in new):.0f} m2), {len(gone)} level pitched ones gone")
        for p in new:
            c = Polygon(p["p"][0]).representative_point()
            print(f"   ({c.x:.1f}, {c.y:.1f}) {Polygon(p['p'][0]).area:.0f} m2, {len(p['p'][0])} corners")
        holds["prisms"] += new
        holds["roofs"] = [r for k, r in enumerate(holds["roofs"]) if k not in gone]
        if new and "--dry" not in sys.argv:
            file.write_text(json.dumps(data, separators=(",", ":"), ensure_ascii=False), encoding="utf-8", newline="")


if __name__ == "__main__":
    main()
