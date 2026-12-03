"""Straighter drives and yards in web/src/data/village.json: the paving the village data traces from the orthophoto
(tools/street.py `pavings`: pave_light, pave_warm, gravel) follows the photo's pixels, so a concrete drive or a yard of
pavers comes out with ragged, rounded edges, like spilled paint from the street and the air. Real ones are laid in
straight strips with square corners.

Each paving piece that is nearly a rectangle (its area 82 % or more of the smallest rectangle round it, at any angle)
becomes that rectangle; the others keep their shape with their edges straightened (simplified to 0.5 m, their corners
squared). A piece with holes keeps its holes and is only straightened. Run after the village data is made again
(it rewrites village.json in place; running it twice changes nothing more):
    tools/.venv/Scripts/python.exe tools/straighten_pavings.py
then tools/road_detail.py: the streets in detail hide the footpaths' gravel blocks by their first corner, which this moves
(web/src/world/roadDetail.test.mjs fails until it has run).
"""
import json
from pathlib import Path

from shapely.geometry import Polygon

ROOT = Path(__file__).resolve().parents[1]
VILLAGE = ROOT / "web" / "src" / "data" / "village.json"
KINDS = ("pave_light", "pave_warm", "gravel")
FULL = 0.82


def ring(coords):
    pts = [[round(x, 2), round(z, 2)] for x, z in list(coords)[:-1]]
    return pts


def main():
    text = VILLAGE.read_text(encoding="utf-8")
    v = json.loads(text)
    rect = straight = kept = 0
    for p in v["prisms"]:
        if p["m"] not in KINDS:
            continue
        outer, holes = p["p"][0], p["p"][1:]
        poly = Polygon(outer, holes).buffer(0)
        if poly.is_empty or poly.geom_type != "Polygon" or poly.area < 1:
            kept += 1
            continue
        box = poly.minimum_rotated_rectangle
        if not holes and box.area > 0 and poly.area / box.area >= FULL:
            p["p"] = [ring(box.exterior.coords)]
            rect += 1
            continue
        s = poly.simplify(0.5).buffer(0.4, join_style="mitre").buffer(-0.4, join_style="mitre")
        if s.is_empty or s.geom_type != "Polygon" or abs(s.area - poly.area) > 0.15 * poly.area:
            kept += 1
            continue
        p["p"] = [ring(s.exterior.coords)] + [ring(h.coords) for h in s.interiors]
        straight += 1
    VILLAGE.write_text(json.dumps(v, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
    print(f"pavings: {rect} made rectangles, {straight} straightened, {kept} kept")


if __name__ == "__main__":
    main()
