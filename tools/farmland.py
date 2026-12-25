"""The farmers' plots round the village that the map's later strips left out.

The first part of the map got every field its farmers declare (tools/street.py `fields`, crops from tools/crops.py). The
strips added later followed streets and houses only, so the land between and behind them was one even lawn, from a back
garden, the parachute or the helicopter. This writes the declared plots that are still missing, as far as the relief
goes (web/shared/terrain.json):

    tools/.venv/Scripts/python.exe tools/farmland.py        (needs source/geo, see tools/geodata.py and tools/crops.py)

web/src/data/farmland.json:
- `fields`: as the village's own field blocks (tools/street.py): `m` the soil under it, `c` the crop, `r` the way its
  rows run and a number of its own, `p` the outline. Cut along the game's 200 m tiles (web/src/world/tiles.ts).
- `meadows`: declared grassland and fallow (`k`), whole.

Land no farmer declares goes by its own plots (GRB): what the aerial photo shows as bare soil or a mixed crop is a field,
as tools/street.py has it, the rest a meadow of its own, so the open land isn't one lawn. Not a plot with a building,
nor one with much paving, nor the football ground.

- `trees`: the crowns the laser scan saw on that land (x, z and height in whole metres, one after the other), outside the
  village's data, which has its own. `near`: those a player can come close to, inside the edge of the game
  (web/shared/bounds.json) or within CLOSE metres of it: real trees. The rest are pictures (web/src/world/farLand.ts).
- `woods`: the floors of the woods those trees make, and the floor between the parcels of the woods the village's data has:
  they lie two metres apart there, and the lawn stood between them in ruler-straight strips, four kilometres of them.
- `land`: the outline of what all this covers; past it the painted far land goes on.

Clear of everything the village's data has on the ground: buildings, gardens' paving, streets, tracks, water, woods and
the fields it has already. Only where a plot lies and what grows on it is used; nothing about who farms it. No plot of
the game's own homes: not the ground of the houses that are walked into (web/src/data/*_shell.json `plot`), nor the
drives and gardens the hand-made models lay (`clear` in web/public/models/*.glb), whether such a house stands in for one
of the data or on open ground. Computers only: a phone doesn't fetch it. Run it again after a change to village.json, or
after a house is put on open ground.
"""
import json
import math
import struct
from pathlib import Path

import numpy as np
from shapely import contains_xy
from shapely.affinity import affine_transform
from shapely.geometry import Point, Polygon, box
from shapely.ops import unary_union
from shapely.strtree import STRtree

import crops
import neighbours
import street
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "web" / "src" / "data"
TILE, CX, CZ = 200, 4.45, -3.0  # web/src/world/tiles.ts
EDGE = 6.0  # m inside the relief's end
JOIN = 1.3  # m: parcels of a wood within twice this of each other are one wood, but for where something lies between them
CLOSE = 40.0  # m outside the edge of the game: as far as this the trees are real ones
PARKED = [(800, 574), (793, 573), (789, 573)]  # web/shared/assaultFields.mjs: the attackers' cars by the Sparrenhof
STANDING = ("nb_hedge", "fence", "pole", "hedge", "steel", "alu")  # not ground: a field runs up to them


def shape(p):
    return Polygon(p[0], p[1:]).buffer(0)


def taken():
    """What lies on the ground already, with the room a farmer leaves along it."""
    out = []
    village = json.loads((DATA / "village.json").read_text(encoding="utf-8"))
    ring = json.loads((DATA / "house_shell.json").read_text(encoding="utf-8"))["surroundings"]
    for data in (village, ring):
        for p in data["prisms"]:
            m = p["m"]
            if m in STANDING or not p.get("p"):
                continue
            field = m.startswith("field")
            building = m.startswith("nb_") or p["y1"] > 1.5
            out.append(shape(p["p"]).buffer(0.05 if field else 3.0 if building else 0.8, join_style="mitre"))
    return out, village, ring


def homes():
    """The ground of the game's own houses (see above): no field, no nursery's rows and no meadow on it."""
    rings = []
    for f in sorted(DATA.glob("*_shell.json")):
        rings.append(json.loads(f.read_text(encoding="utf-8")).get("plot") or [])
    for f in sorted((ROOT / "web" / "public" / "models").glob("*.glb")):
        b = f.read_bytes()
        nodes = json.loads(b[20:20 + struct.unpack_from("<I", b, 12)[0]]).get("nodes", [])
        rings += [r for n in nodes for r in n.get("extras", {}).get("clear") or []]
    return unary_union([Polygon(r).buffer(0) for r in rings if len(r) > 2]).buffer(0.3, join_style="mitre")


class Photo:
    """The aerial photo at a metre a pixel, asked for a plot's colours (model coordinates)."""

    def __init__(self, to_model):
        a, b, d, e, self.xo, self.zo = to_model
        self.inv = np.linalg.inv(np.array([[a, b], [d, e]]))
        img, meta = neighbours.ortho_image()
        k = round(meta["px"] / (meta["x1"] - meta["x0"]))
        self.rgb = np.asarray(img.reduce(k)).astype(np.int16)
        self.x0, self.y1 = meta["x0"], meta["y1"]

    def green(self, plot):
        """How much of the plot is green (0 to 1) and how bright it is; None where there is no photo."""
        a, b, c, d = plot.bounds
        X, Z = np.meshgrid(np.arange(a + 0.5, c, 1.0), np.arange(b + 0.5, d, 1.0))
        inside = contains_xy(plot, X, Z)
        dx, dz = X[inside] - self.xo, Z[inside] - self.zo
        col = (self.inv[0, 0] * dx + self.inv[0, 1] * dz - self.x0).astype(int)
        row = (self.y1 - self.inv[1, 0] * dx - self.inv[1, 1] * dz).astype(int)
        ok = (col >= 0) & (row >= 0) & (col < self.rgb.shape[1]) & (row < self.rgb.shape[0])
        if ok.mean() < 0.95 or ok.sum() < 200:
            return None
        R, G, B = self.rgb[row[ok], col[ok]].T
        V = (R + G + B) / 3
        if ((V < 4) | (V > 250)).mean() > 0.2:
            return None
        return float(((G - R > 0) & (V < 150)).mean()), float(V.mean())


def treetops(to_model, land, no_trees):
    """Every crown of 5 m and more the laser scan shows on `land` (model), outside `no_trees`: (x, z, height), the tallest first."""
    west, south, east, north = neighbours.source_frame(neighbours.SOURCES)
    tall = np.nan_to_num(neighbours.raster("DSM") - neighbours.raster("DTM"), nan=0.0, posinf=0.0, neginf=0.0)
    roofs = Image.new("L", (tall.shape[1], tall.shape[0]), 0)
    draw = ImageDraw.Draw(roofs)
    for layer in ("GBG", "GBA"):
        for f in neighbours.features(layer):
            for p in neighbours.polygons(f["geometry"]):
                draw.polygon([(x - west, north - y) for x, y in p.buffer(2.0).exterior.coords], fill=1)
    tall[np.asarray(roofs, dtype=bool)] = 0
    tall[(tall > 38) | (tall < 0)] = 0  # a mast, a bird, noise
    # A crown fills its surroundings; a pole, a cable or a mast doesn't.
    pad = np.pad(tall, 3)
    near = np.stack([pad[3 + j:3 + j + tall.shape[0], 3 + i:3 + i + tall.shape[1]] for j in range(-3, 4) for i in range(-3, 4) if i * i + j * j <= 10])
    peak = (tall >= 5) & (tall >= near.max(axis=0)) & ((near > tall * 0.45).mean(axis=0) > 0.3)
    row, col = np.nonzero(peak)
    a, b, d, e, xo, zo = to_model
    lx, ly = west + col + 0.5, north - row - 0.5
    x, z, h = a * lx + b * ly + xo, d * lx + e * ly + zo, tall[row, col]
    keep = contains_xy(land.difference(no_trees), x, z)
    x, z, h = x[keep], z[keep], h[keep]
    out, cells = [], {}
    for k in np.argsort(-h, kind="stable"):
        gap = min(8.0, max(4.0, 0.36 * h[k]))
        i, j = int(x[k] // 8), int(z[k] // 8)
        if any(math.hypot(x[k] - q[0], z[k] - q[1]) < gap for di in (-1, 0, 1) for dj in (-1, 0, 1) for q in cells.get((i + di, j + dj), ())):
            continue
        cells.setdefault((i, j), []).append((x[k], z[k]))
        out.append((round(float(x[k])), round(float(z[k])), round(float(h[k]))))
    return out


def main():
    _, _, to_model = neighbours.model_frame()
    declared = crops.parcels(lambda g: affine_transform(g, to_model))
    relief = json.loads((ROOT / "web" / "shared" / "terrain.json").read_text(encoding="utf-8"))
    x0, z0, s = relief["x0"], relief["z0"], relief["step"]
    land = box(x0 + EDGE, z0 + EDGE, x0 + s * (relief["nx"] - 1) - EDGE, z0 + s * (relief["nz"] - 1) - EDGE)
    # The game's own ring round the main house was made with every declared plot, by hand checked: nothing new there.
    ours = Polygon([(4.45 + 545 * math.cos(a / 32 * math.pi), -3 + 545 * math.sin(a / 32 * math.pi)) for a in range(64)])
    covers, village, ring = taken()
    own = homes()
    covers += street.parts_of(own, "Polygon")
    index = STRtree(covers)
    have = unary_union([shape(m["p"]) for d in (village, ring) for m in d.get("grass", {}).get("meadows", [])] + [own])
    fields, meadows = [], []

    def cut(soil, crop, row, piece):
        """A piece of it, as the game's tiles cut it."""
        a, b, c, d = piece.bounds
        for i in range(math.floor((a - CX) / TILE + 0.5), math.floor((c - CX) / TILE + 0.5) + 1):
            for j in range(math.floor((b - CZ) / TILE + 0.5), math.floor((d - CZ) / TILE + 0.5) + 1):
                x, z = CX + (i - 0.5) * TILE, CZ + (j - 0.5) * TILE
                for q in street.parts_of(piece.intersection(box(x, z, x + TILE, z + TILE)), "Polygon"):
                    if q.area >= 1:
                        fields.append({"m": soil, **({"c": crop} if crop else {}), "r": row, "p": street.rings(q)})

    def add(soil, crop, row, free):
        """A field, in the pieces the game's tiles cut it in."""
        for piece in street.parts_of(free, "Polygon"):
            if piece.area < 200:
                continue
            cut(soil, crop, row, piece.simplify(0.4))

    for poly, crop in declared:
        plot = poly.intersection(land).difference(ours)
        if plot.area < 300:
            continue
        near = [covers[k] for k in index.query(plot)]
        if crop in street.MEADOWS:
            for piece in street.parts_of(plot.difference(have.buffer(0.5)), "Polygon"):
                if piece.area >= 300:
                    meadows.append({"k": crop, "p": street.rings(piece.simplify(0.5))})
            continue
        free = plot.difference(unary_union(near)) if near else plot
        # No tongues narrower than 3 m between what lies there, and half a metre to the neighbour.
        free = free.buffer(-2.0, join_style="mitre").buffer(1.5, join_style="mitre")
        row = street.rows(poly)
        soil = "field_crop" if crop in street.GREEN_CROPS else "field_dark" if row[1] % 3 == 0 else "field_soil"
        add(soil, crop, row, free)
    # The plots nobody declares (see above).
    photo = Photo(to_model)
    known = unary_union([p for p, _ in declared] + [have])
    walls = [shape(p["p"]) for d in (village, ring) for p in d["prisms"] if p["m"].startswith("nb_") and p["m"] != "nb_hedge" and p.get("p")]
    walls += [Polygon(m["p"]) for m in village["landmarks"] if len(m["p"]) > 2]
    built = STRtree(walls)
    pitch = affine_transform(Point(neighbours.FOOTBALL), to_model).buffer(neighbours.AROUND_PITCH)
    for p in street.plots(lambda g: affine_transform(g, to_model), land):
        p = p.intersection(land).difference(ours)
        if p.area < 1000 or p.intersects(pitch) or any(walls[k].intersection(p).area > 4 for k in built.query(p)):
            continue
        near = unary_union([covers[k] for k in index.query(p)])
        rest = p.difference(known.buffer(1.0)).buffer(-1.5, join_style="mitre").buffer(1.5, join_style="mitre")
        if near.intersection(rest).area > 0.25 * rest.area:
            continue
        seen = photo.green(p)
        row = street.rows(p)
        for piece in street.parts_of(rest, "Polygon"):
            if piece.area < 800:
                continue
            # A mixed plot of an odd shape is a garden or a riding ring, no field.
            if seen and seen[0] < 0.65 and piece.area > 2500 and piece.area > 0.8 * piece.convex_hull.area:
                kind = "field_crop" if seen[0] >= 0.3 else "field_soil" if seen[1] > 140 else "field_dark"
                add(kind, None, row, piece.difference(near).buffer(-1.0, join_style="mitre"))
            else:
                meadows.append({"k": "grass", "p": street.rings(piece.simplify(0.5))})
    area = Polygon(village["area"])
    plots = [shape(r["p"]) for r in fields + meadows]
    outline = unary_union([area] + [p.buffer(12) for p in plots]).buffer(20).buffer(-24)
    outline = max(street.parts_of(outline, "Polygon"), key=lambda p: p.area).simplify(4)
    outline = Polygon(outline.exterior)
    grown = unary_union([shape(f["p"]).buffer(-3) for f in fields])  # felled since the scan, or a nursery's young trees
    # Clear of the streets, the paving and the walls, and of where a match puts its vehicles outside the village's data.
    clear = unary_union([c.buffer(1.0) for c in covers] + [w.buffer(2.5) for w in walls] + [Point(x, z).buffer(14) for x, z in PARKED])
    trees = treetops(to_model, land.intersection(outline), unary_union([area.buffer(3), grown, clear, pitch]))
    edge = Polygon(json.loads((ROOT / "web" / "shared" / "bounds.json").read_text(encoding="utf-8"))["map"]).buffer(CLOSE)
    near = [t for t in trees if edge.contains(Point(t[0], t[1]))]
    far = [t for t in trees if not edge.contains(Point(t[0], t[1]))]
    # A wood is where tall crowns meet: its floor lies under them all, a row of trees has none.
    floor = unary_union([Point(x, z).buffer(10) for x, z, h in trees if h >= 9]).buffer(-13).buffer(8)
    floor = floor.difference(unary_union([area, grown.buffer(4), clear, pitch]))
    for piece in street.parts_of(floor, "Polygon"):
        if piece.area > 1200:
            piece = Polygon(piece.exterior, [h for h in piece.interiors if Polygon(h).area > 150])
            add("forest", None, None, piece.simplify(1.0))
    parcels = unary_union([shape(p["p"]) for d in (village, ring) for p in d["prisms"] if p["m"] == "forest"])
    between = parcels.buffer(JOIN, join_style="mitre").buffer(-JOIN, join_style="mitre").difference(parcels)
    laid = [shape(p["p"]).buffer(0.4) for d in (village, ring) for p in d["prisms"] if p["m"] != "forest" and p.get("p")]
    # A finger under the parcels' own floor, so no slit is left, but never onto a house's own ground.
    between = between.difference(unary_union(laid)).buffer(0.05, join_style="mitre").difference(own.buffer(0.3))
    for piece in street.parts_of(between, "Polygon"):
        if piece.area > 2:
            cut("forest", None, None, piece)
    woods = [f["p"] for f in fields if f["m"] == "forest"]
    fields = [f for f in fields if f["m"] != "forest"]
    out = {"_source": "Landbouwgebruikspercelen (Dept. LV), GRB and DHM Vlaanderen II (Digitaal Vlaanderen), open data, via tools/farmland.py", "fields": fields, "meadows": meadows,
           "land": street.coords(outline.exterior, 0)[:-1], "woods": woods, "near": [v for t in near for v in t], "trees": [v for t in far for v in t]}
    with open(DATA / "farmland.json", "w", encoding="utf-8", newline="\n") as f:
        json.dump(out, f, separators=(",", ":"))
        f.write("\n")
    ha = lambda rows: sum(shape(r["p"]).area for r in rows) / 1e4  # noqa: E731
    print(f"{len(fields)} pieces of field, {ha(fields):.1f} ha; {len(meadows)} meadows, {ha(meadows):.1f} ha; {len(near)} trees near, {len(far)} far; {sum(shape(w).area for w in woods) / 1e4:.1f} ha of wood")


if __name__ == "__main__":
    main()
