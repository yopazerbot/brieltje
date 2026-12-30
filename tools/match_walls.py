"""Gives the blocks you walk into the walls you see, at every house a model of ours stands for.

A hand-made house is drawn from its model (web/public/models), but a body, a car, the zombies' grid and the server's look
at a shot met the map data's old block of that house (`prisms` in web/src/data/village.json, and in house_shell.json for
the first street). Where the model's walls stand elsewhere than that block there was a wall nobody saw, or a drawn wall
you walked through into a hollow house.

The old block stays as it is: the page lays gardens, windows and roofs out by its outline (`p`), what breaks is counted by
its place in the list (shared/smash.mjs), and the models' own scripts start from it. It gets a second outline, `solid`:
{ p, and y0 where its foot goes lower }, and everything that asks what is solid takes that one (shared/solidBlocks.mjs:
the page's world, the server, the zombies' grid, the cars' tool). What the models draw where the data has no block at all
goes in a list of its own beside `prisms`: `walls`, each with its model's name (`lm`).

Every model that stands on the map is cut at a few heights over the ground. What those lines close off under a roof is
the house as drawn; a gap under half a metre (a body's width) counts as closed, and a wider one where a house's walls, as
drawn, stop short of a neighbour's. Then, for every block a model stands for (by the page's own rules: world/
withoutLandmarks.ts, world/streetModel.ts, world/homeStreet.ts):

- CUT: what of it lies in the open by more than SLACK goes, with the lid and the eaves over it. A walled yard without a
  roof stays as solid as it was: whoever landed in it could not get out;
- FILLED: a room beside it that no block fills joins the block it touches most, unless the roof there is much lower;
- SLIVER: a block with nothing drawn at all becomes 5 cm square, inside a wall that is drawn. The list says which.
- PLINTH: the data's plinth, a ring 2.5 cm thick round a house's old outline, becomes such a sliver too where the house's
  own block, on the same foot, no longer reaches it: it would stay behind as a kerb nobody sees.

In `walls`: a room or a deck under a lower roof, and the loose things models draw: a hedge or topiary by a house, a
garden wall, a pillar, a planter, a shelter's glass. Not a flower bed, nor what would stand before a front door. The bus
shelters too (no `lm`: the page draws them itself).

The homes and cafés with an inside, the church and the cart shed (open along its side) are left alone: LEAVE, and every
`outline` in the shells. OPENED (GATES): a fence that would close the last way past a filled corner stands open there,
the one thing drawn otherwise. Every run starts from the old outlines: a second one changes nothing.

Run it after a model changed its walls and after any tool that writes the blocks of houses:
    tools/.venv/Scripts/python.exe tools/match_walls.py            (writes; about half a minute)
    ... --look                                                     (says what it would do, writes nothing)
    ... --to <folder>                                              (writes the files there instead)
then tidy_fences.mjs and drive_cars.mjs, in that order. The zombies' grid needs nothing: it is made from the same blocks
when a game starts. The tool also writes web/src/world/drawnWalls.json, the drawn outlines the test
web/src/world/drawnWalls.test.mjs holds the blocks against (never loaded by the game).
"""
import json
import math
import re
import struct
import sys
import time
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor  # shapely lets go of the interpreter: four threads, a quarter of the time
from pathlib import Path

import numpy as np
import shapely
from shapely import STRtree
from shapely.geometry import Polygon

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "web/src/data"
VILLAGE = DATA / "village.json"
SHELL = DATA / "house_shell.json"
MODELS = ROOT / "web/public/models"
SHARED = ROOT / "web/shared"
OUTLINES = ROOT / "web/src/world/drawnWalls.json"

HEIGHTS = {"high": (0.7, 1.1, 1.5), "low": (0.35, 0.7), "loose": (0.55, 0.9, 1.3)}  # m over the ground: what a body meets, a low block's own, a garden's things
GAP = 0.25  # m: half the widest gap that still counts as closed (a body is half a metre across)
BACK = 0.02  # m: a block's new wall stands this far outside the drawn line
SLACK = 0.12  # m: half the widest strip a block may stand out (or stay short of the wall) as it was
SMALL = 0.12  # m2: a smaller corner that stands out stays
LOW = 0.75  # m over the ground: a block lower than this is a step or a terrace, held against what is drawn that low
STEP, HEAD = 0.5, 1.78  # m over the ground: what stops a walker reaches higher than the first and lower than the second
WALL = 1.4  # m over the ground: a block reaching this high fills the room it stands in
ROOM = 0.25  # m2: a smaller closed bit that no block fills is a pillar or a wall's end
WIDER = (0.25, 0.5, 0.8)  # m: the gaps tried (half) for a house whose walls, as drawn, leave a way in (a wall left out at a neighbour's)
LEAK = 4.0  # m2: a roofed part of a block as big as this, with drawn walls nearly all round, is no open place but such a house
COURT = 1.0  # m2: a closed place at least this big without a roof is a yard, not a house
LOWER = 0.8  # m: a roof this much lower than a block's top is another roof: that room gets a block of its own
SLIVER = 0.05  # m
SOFT = re.compile(r"hedge|shrub|flower|bloom|ivy|grass|beech|leaves|foliage|streak|wire|(^|_)net$|ballnet|lamp|light|curtain|detail")
GREEN = re.compile(r"hedge|topiary|beech")
RAILS = re.compile(r"steel|alu|metal|iron|rail|fence|chrome")
PANES = re.compile(r"glass|clear")
# Drawn blocks that make no house: a room is not closed off by a hedge or a parked thing.
GARDEN = re.compile(r"hedge|fence|pole|oak|alu|steel|wood|car|glass|bluestone")
LEAVE = {"church", "sparrenhof", "tree_huts", "corner_cafe", "friends_house", "kapellenhoek_home", "molenhoek_home", "cemetery", "school", "lan_hall"}
LOOSE = {"school"}  # a model of things in the open (racks, shelters, fences): its lines close nothing off
FLOWERS = [(519, -757, 6.5)]  # x, z, m round it: a bed along the town's square whose flowers are drawn in the trim's material
# Where a house's drawn corner takes the room a walker had into the gardens behind it (a zombie needs a metre), the fence
# beside it stands open: x, z, m round it.
GATES = [(558.3, -795.0, 0.65)]
CUT_ONLY = {"football"}  # brings blocks of its own for all it draws besides its buildings: only what stands out goes


def read(path):
    return json.loads(path.read_text(encoding="utf-8"))


class Terrain:
    """The relief: the same surface as shared/terrain.mjs, for arrays."""

    def __init__(self):
        d = read(SHARED / "terrain.json")
        value = {c: i for i, c in enumerate("ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/")}
        self.x0, self.z0, self.step, self.nx, self.nz = d["x0"], d["z0"], d["step"], d["nx"], d["nz"]
        rest, text, k = np.empty(self.nx * self.nz, np.int64), d["d"], 0
        for i in range(len(rest)):
            if text[k] == "~":
                rest[i] = ((value[text[k + 1]] << 12) | (value[text[k + 2]] << 6) | value[text[k + 3]]) - (1 << 17)
                k += 4
            else:
                rest[i] = value[text[k]] - 32
                k += 1
        self.h = np.cumsum(np.cumsum(rest.reshape(self.nz, self.nx), 0), 1) / 100.0

    def __call__(self, x, z):
        fx = np.clip((np.asarray(x, float) - self.x0) / self.step, 0, self.nx - 1.000001)
        fz = np.clip((np.asarray(z, float) - self.z0) / self.step, 0, self.nz - 1.000001)
        i, j = np.floor(fx).astype(int), np.floor(fz).astype(int)
        u, v, h = fx - i, fz - j, self.h
        a, b, c, d = h[j, i], h[j + 1, i + 1], h[j, i + 1], h[j + 1, i]
        return np.where(u >= v, a + u * (c - a) + v * (b - c), a + v * (d - a) + u * (b - d))


# --------------------------------------------------------------------------------------------------- the models

KIND = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
FULL = {5120: 127.0, 5121: 255.0, 5122: 32767.0, 5123: 65535.0}
WIDTH = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}
KINDS = ["concrete", "nb_hedge", "glass", "fence"]  # what a drawn line is of: the material a block of its own gets


def turn(q):
    x, y, z, w = q
    return np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
                     [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                     [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])


def read_glb(path):
    """[(extras, [(node, material, triangles n x 3 x 3 in the frame the game sets in place)])], one per root with an
    `origin` (the first street has two). Nothing for a file that stands nowhere of itself (a car, a figure)."""
    with open(path, "rb") as f:
        head = f.read(20)
        size = struct.unpack("<I", head[12:16])[0]
        doc = json.loads(f.read(size))
        roots = [i for i, m in enumerate(doc.get("nodes", [])) if (m.get("extras") or {}).get("origin")]
        if not roots and path.stem != "church":
            return []
        data = f.read()[8:]
    nodes = doc["nodes"]

    def accessor(i):
        a = doc["accessors"][i]
        v = doc["bufferViews"][a["bufferView"]]
        w, k = WIDTH[a["type"]], KIND[a["componentType"]]
        at, item = v.get("byteOffset", 0) + a.get("byteOffset", 0), np.dtype(k).itemsize
        stride = v.get("byteStride") or item * w
        if stride == item * w:
            d = np.frombuffer(data, k, a["count"] * w, at).reshape(-1, w)
        else:
            d = np.ndarray((a["count"], w), k, data, at, (stride, item)).copy()
        return np.maximum(d / FULL[a["componentType"]], -1.0) if a.get("normalized") else d

    def walk(i, m, t, out):
        n = nodes[i]
        if "matrix" in n:
            q = np.array(n["matrix"], float).reshape(4, 4).T
            a, b = q[:3, :3], q[:3, 3]
        else:
            a = (turn(n["rotation"]) if "rotation" in n else np.eye(3)) * np.array(n.get("scale", [1, 1, 1]), float)
            b = np.array(n.get("translation", [0, 0, 0]), float)
        t, m = m @ b + t, m @ a
        if "mesh" in n:
            for p in doc["meshes"][n["mesh"]]["primitives"]:
                if p.get("mode", 4) != 4:
                    continue
                material = doc["materials"][p["material"]].get("name", "") if "material" in p else ""
                pos = accessor(p["attributes"]["POSITION"]).astype(float) @ m.T + t
                idx = accessor(p["indices"]).ravel().astype(int) if "indices" in p else np.arange(len(pos))
                out.append((n.get("name", ""), material, pos[idx].reshape(-1, 3, 3)))
        for c in n.get("children", []):
            walk(c, m, t, out)

    kids = {c for n in nodes for c in n.get("children", [])}
    found = []
    for top in roots or [[i for i in range(len(nodes)) if i not in kids]]:
        parts = []
        for i in top if isinstance(top, list) else [top]:
            walk(i, np.eye(3), np.zeros(3), parts)
        extras = {}
        for n in ([nodes[top]] if not isinstance(top, list) else []) + ([] if len(roots) > 1 else nodes + doc.get("scenes", [])):
            extras.update({k: v for k, v in (n.get("extras") or {}).items() if k not in extras})
        for k in ("replaces", "solids", "blocks", "outlines"):
            if isinstance(extras.get(k), str):
                extras[k] = json.loads(extras[k])
        found.append((extras, parts))
    return found


def cut(tris, over, h):
    """The lines (m x 4: ax, az, bx, bz) where triangles cross `h` m over the ground (`over`: each corner's height)."""
    up = over >= h
    k = up.sum(1)
    sel = np.nonzero((k == 1) | (k == 2))[0]
    t, o, u = tris[sel], over[sel], up[sel]
    pts, got = np.zeros((len(sel), 2, 2)), np.zeros(len(sel), int)
    for a, b in ((0, 1), (1, 2), (2, 0)):
        c = np.nonzero(u[:, a] != u[:, b])[0]
        f = (h - o[c, a]) / (o[c, b] - o[c, a])
        pts[c, got[c]] = t[c, a][:, [0, 2]] + f[:, None] * (t[c, b][:, [0, 2]] - t[c, a][:, [0, 2]])
        got[c] += 1
    return pts.reshape(-1, 4)


class Model:
    """A model in its place: its name on the page, its root's extras, the lines of its walls per height with what each is
    of (KINDS), the triangles of its roofs, of its low flat tops (a raised terrace, a low annex) and of its greenery."""

    def __init__(self, file, extras, parts, terrain, church):
        self.file, self.extras = file, extras
        self.name = extras.get("landmark") or (f"homestreet:{extras.get('cluster')}" if file == "homestreet" else file)
        self.at = extras.get("origin") or church["origin"]
        yaw = church["yaw"] if file == "church" else 0
        foot = float(terrain(*self.at))
        walls, kinds, roofs, decks, leaves, sides = defaultdict(list), defaultdict(list), [], [], [], []
        for node, material, t in parts:
            soft = SOFT.search(material) or SOFT.search(node)
            if node.startswith("far_") or soft and not GREEN.search(material + node):
                continue
            if yaw:
                c, s = math.cos(yaw), math.sin(yaw)
                t = np.stack([c * t[..., 0] + s * t[..., 2], t[..., 1], -s * t[..., 0] + c * t[..., 2]], -1)
            t = t + np.array([self.at[0], foot, self.at[1]])
            over = t[..., 1] - terrain(t[..., 0], t[..., 2])
            what = material + " " + node
            kind = "nb_hedge" if soft else "glass" if PANES.search(what) else "fence" if RAILS.search(what) else "concrete"
            n = np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0])
            size = np.linalg.norm(n, axis=1) + 1e-12
            level = np.abs(n[:, 1]) / size
            if soft:
                leaves.append(t[(level > 0.2) & (size > 0.01) & (over.mean(1) > 0.3)])
                level[:] = 0  # leaves lie every way: all of them count as its side
            roofs.append(t[(level > 0.2) & (size > 0.05) & (over.mean(1) > 1.5) & (over.max(1) > 1.8)])
            decks.append(t[(level > 0.7) & (size > 0.05) & (over.mean(1) > STEP) & (over.mean(1) <= 1.8)])
            steep = level < 0.5  # a wall, or slates hung on one: steeper than 60 degrees
            near = steep & (over.min(1) < 1.6) & (over.max(1) > 0.3)
            for h in {h for hs in HEIGHTS.values() for h in hs}:
                lines = cut(t[near], over[near], h)
                walls[h].append(lines)
                kinds[h].append(np.full(len(lines), KINDS.index(kind)))
            plan, y, row = t[near][:, :, [0, 2]], t[near][..., 1], np.arange(near.sum())
            long = np.argmax([np.hypot(*(plan[:, a] - plan[:, (a + 1) % 3]).T) for a in range(3)], 0)
            sides.append(np.column_stack([plan.mean(1), y.min(1), y.max(1), np.full(len(y), KINDS.index(kind)), plan[row, long], plan[row, (long + 1) % 3]]))
        stack = lambda rows, shape: np.concatenate(rows) if rows else np.zeros(shape)
        self.walls = {h: stack(rows, (0, 4)) for h, rows in walls.items()}
        self.kinds = {h: stack(rows, 0).astype(int) for h, rows in kinds.items()}
        self.roofs, self.decks, self.leaves = stack(roofs, (0, 3, 3)), stack(decks, (0, 3, 3)), stack(leaves, (0, 3, 3))
        self.sides = stack(sides, (0, 9))  # each: its middle, its foot and top, of what kind, the ends of its longest side on the plan


def placed_models(terrain):
    church = read(SHARED / "church.json")
    files = [p for p in sorted(MODELS.glob("*.glb")) if not any(p.stem.startswith(f"{k}_") for k in LEAVE)]  # friends_house_fine: comes with its home
    return [Model(path.stem, extras, parts, terrain, church) for path in files for extras, parts in read_glb(path)]


# --------------------------------------------------------------------------------------- which block a model stands for

def polygon(ring, holes=()):
    q = Polygon(ring, [h for h in holes if len(h) > 2])
    return q if q.is_valid else q.buffer(0)


def pieces(g):
    return [q for q in getattr(g, "geoms", [g]) if q.geom_type == "Polygon" and not q.is_empty]


def union(shapes):
    return shapely.union_all(np.array(list(shapes), object)) if len(shapes) else Polygon()


def opened(g, by):
    """`g` without its parts thinner than twice `by`."""
    return g.buffer(-by, join_style="mitre").buffer(by, join_style="mitre")


def joined(pairs, n):
    """For `n` things and the pairs of them that hang together: the number of each one's bunch."""
    up = list(range(n))

    def find(i):
        while up[i] != i:
            up[i] = up[up[i]]
            i = up[i]
        return i

    for a, b in pairs:
        up[find(a)] = find(b)
    return np.array([find(i) for i in range(n)], int)


def posts(q):
    """Which lines belong to a post: a bunch of lines, end to end, under half a metre across. It closes nothing off."""
    ends, k = np.unique(np.round(q.reshape(-1, 2) * 100).astype(int), axis=0, return_inverse=True)
    k = k.reshape(-1, 2)
    bunch = joined(k.tolist(), len(ends))
    size = np.zeros((len(ends), 2))
    low, high = np.full((len(ends), 2), np.inf), np.full((len(ends), 2), -np.inf)
    np.minimum.at(low, bunch, ends)
    np.maximum.at(high, bunch, ends)
    size = (high - low).max(1)
    return size[bunch[k[:, 0]]] < 50


class Near:
    """Outlines asked for many points at once: is each point in one of them, or within `slack` of it?"""

    def __init__(self, rings):
        self.shapes = np.array([polygon(r) for r in rings if len(r) > 2], object)
        self.tree = STRtree(self.shapes)

    def has(self, points, slack):
        hit = np.zeros(len(points), bool)
        if len(self.shapes) and len(points):
            hit[self.tree.query(shapely.points(points), "dwithin", slack)[0]] = True
        return hit


def inner_points(ring):
    """Points inside a block's own outline, as main.ts `inners`: middles of its short diagonals."""
    q, n = Polygon(ring), len(ring)
    found = [((ring[i][0] + ring[(i + k) % n][0]) / 2, (ring[i][1] + ring[(i + k) % n][1]) / 2) for i in range(n) for k in (2, 3)]
    q = q if q.is_valid else q.buffer(0)
    inside = [p for p in found if q.contains(shapely.Point(p))]
    return inside or [(sum(p[0] for p in ring) / n, sum(p[1] for p in ring) / n)]


class Stands:
    """Which model stands for a block of the village or the first street, by the page's rules."""

    def __init__(self, models):
        self.names = {m.name for m in models}
        self.streets = [(m.name, Near(m.extras["outlines"])) for m in models if m.extras.get("outlines")]
        rings = [(m.name, r) for m in models for r in m.extras.get("replaces") or [] if len(r) > 2]
        self.owners, self.houses = [name for name, _ in rings], Near([r for _, r in rings])
        self.clusters = {k: Near(c["replace"]) for k, c in read(DATA / "homestreet.json")["clusters"].items()}

    def village(self, p):
        if p.get("lm"):
            return p["lm"] if p["lm"] in self.names else None
        if "d" in p:
            return None
        ring = p["p"][0]
        middle = [(sum(q[0] for q in ring) / len(ring), sum(q[1] for q in ring) / len(ring))]
        for name, street in self.streets:
            if street.has(middle, 0.5)[0] or street.has(ring, 0.35).sum() >= 0.8 * len(ring):
                return name
        if not self.houses.has(ring, 0.4).all():
            return None
        inside = shapely.points(inner_points(ring))
        k = self.houses.tree.query(inside, "within")[1]
        return self.owners[k[0]] if len(k) else None

    def ring(self, p):
        if p["m"] == "nb_hedge" or not (p["m"].startswith("nb_") or p["m"] == "concrete"):
            return None
        return next((f"homestreet:{k}" for k, near in self.clusters.items() if near.has(p["p"][0], 0.35).all()), None)


# ------------------------------------------------------------------------------------------------- the map, drawn and solid

class Map:
    """Every wall drawn by a model and every block of the data."""

    def __init__(self, models=None):
        self.terrain = Terrain()
        shell, self.village = read(SHELL), read(VILLAGE)
        self.shell, self.ground = shell, shell["ground"]
        self.village.pop("walls", None)  # an earlier run's: made anew
        for p in self.village["prisms"] + shell["surroundings"]["prisms"]:
            p.pop("solid", None)
        self.models = models or placed_models(self.terrain)
        self.stands = Stands(self.models)
        self.blocks = [("village", i, p) for i, p in enumerate(self.village["prisms"])]
        self.blocks += [("ring", i, p) for i, p in enumerate(shell["surroundings"]["prisms"])]
        self.blocks += [("house", i, p) for i, p in enumerate(shell["prisms"])]
        self.blocks += [("street", i, p) for c in read(DATA / "homestreet.json")["clusters"].values() for i, p in enumerate(c["blocks"])]
        self.blocks = [b for b in self.blocks if len(b[2]["p"][0]) > 2]
        self.shape = np.array([polygon(p["p"][0], p["p"][1:]) for _, _, p in self.blocks], object)
        self.who = [{"village": self.stands.village, "ring": self.stands.ring}.get(s, lambda _: None)(p) for s, _, p in self.blocks]
        spots = np.array([(q.representative_point().x, q.representative_point().y) if not q.is_empty else (0, 0) for q in self.shape])
        bare = self.terrain(spots[:, 0], spots[:, 1])
        lift = np.array(["d" in p for _, _, p in self.blocks])
        self.foot = np.array([p["y0"] for _, _, p in self.blocks]) - self.ground - np.where(lift, 0, bare)
        self.top = np.array([p["y1"] for _, _, p in self.blocks]) - self.ground - np.where(lift, 0, bare)
        self.tree = STRtree(self.shape)
        self.house = np.array([w is None and p.get("n") != "trunk" and s != "street" and not GARDEN.search(p["m"]) for (s, _, p), w in zip(self.blocks, self.who)])
        self.house &= (self.top > WALL) & (self.foot < STEP)
        self.lines, self.line_tree, self.every = {}, {}, {}
        for tag, heights in HEIGHTS.items():
            mine = [(k, m, h) for k, m in enumerate(self.models) for h in heights if h in m.walls]
            fine = 0.01 if tag == "loose" else 0.05  # a slat's short lines would turn; for the houses fewer lines will do
            q = np.round(np.concatenate([m.walls[h] for _, m, h in mine]) / fine) * fine
            kind = np.concatenate([m.kinds[h] for _, m, h in mine])
            of = np.concatenate([np.full(len(m.walls[h]), k) for k, m, h in mine])
            back = (q[:, 0] > q[:, 2]) | ((q[:, 0] == q[:, 2]) & (q[:, 1] > q[:, 3]))
            q[back] = q[back][:, [2, 3, 0, 1]]
            q, first = np.unique(np.round(q, 2), axis=0, return_index=True)
            ok = np.hypot(q[:, 2] - q[:, 0], q[:, 3] - q[:, 1]) > 0.01
            self.every[tag] = q[ok], kind[first][ok], of[first][ok]
            # A hedge closes no house off, nor does a model of things in the open.
            ok &= (kind[first] != 1) & ~np.isin(of[first], [k for k, m in enumerate(self.models) if m.name in LOOSE])
            q = q[ok]
            q = q[~posts(q)]
            self.lines[tag], self.line_tree[tag] = q, STRtree(shapely.linestrings(q.reshape(-1, 2, 2)))
        self.flat = {}
        for tag in ("roofs", "decks", "leaves"):
            tris = np.concatenate([getattr(m, tag) for m in self.models])
            plan = shapely.polygons(tris[:, :, [0, 2]])
            ok = shapely.is_valid(plan) & (shapely.area(plan) > 1e-4)
            self.flat[tag] = tris[ok], STRtree(plan[ok])
        self.sides = np.concatenate([m.sides for m in self.models])
        self.side_of = np.repeat(np.arange(len(self.models)), [len(m.sides) for m in self.models])
        self.side_tree = STRtree(shapely.points(self.sides[:, :2]))
        # The homes and cafés one walks into bring their own walls: nothing changes in their outlines, nor round what
        # stands in a café's `yard`, which has blocks of its own (shared/corner_cafe.json).
        rings = [read(f)["outline"] for f in sorted(DATA.glob("*_shell.json")) if "outline" in read(f)]
        for f in sorted(SHARED.glob("*.json")):
            j = read(f)
            here = isinstance(j, dict) and isinstance(j.get("outlines"), list) and isinstance(j["outlines"][0][0], list)  # rings of points: the church's are boxes along its own axes
            rings += [*j["outlines"], *j.get("yard", [])] if here else []
        self.kept = union([polygon(r) for r in rings])

    def over_ground(self, q, y):
        c = q.representative_point()
        return y - self.ground - float(self.terrain(c.x, c.y))

    def roof_heights(self, q, step=0.6, tag="roofs"):
        """The roof's height (as the blocks' y) over points spread in `q`; nan where there is none."""
        x0, z0, x1, z1 = q.bounds
        n = max(3, min(14, int(max(x1 - x0, z1 - z0) / step)))
        x, z = np.meshgrid(np.linspace(x0, x1, n + 2)[1:-1], np.linspace(z0, z1, n + 2)[1:-1])
        p = np.column_stack([x.ravel(), z.ravel()])
        p = p[shapely.contains_xy(q, p[:, 0], p[:, 1])]
        if not len(p):
            p = np.array([q.representative_point().coords[0]])
        high, (tris, tree) = np.full(len(p), np.nan), self.flat[tag]
        for a, k in zip(*tree.query(shapely.points(p), "intersects")):
            (ax, ay, az), (bx, by, bz), (cx, cy, cz) = tris[k]
            d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz)
            u = ((bz - cz) * (p[a, 0] - cx) + (cx - bx) * (p[a, 1] - cz)) / d
            v = ((cz - az) * (p[a, 0] - cx) + (ax - cx) * (p[a, 1] - cz)) / d
            high[a] = np.nanmax([high[a], u * ay + v * by + (1 - u - v) * cy])
        return high + self.ground

    def height(self, q, k, hedge):
        """The top (as the blocks' y) of the thing `q` the model `k` draws, None when it draws none there. Nine in ten of its
        sides end below it; and a wall is as high as most of its edge, followed up from the ground: not as the pillar at its
        end or the house behind it. Of a hedge only the leaves count."""
        s = self.side_tree.query(q.buffer(0.1), "intersects")
        s = self.sides[s[(self.side_of[s] == k) & ((self.sides[s, 4] == KINDS.index("nb_hedge")) == hedge)]]
        if not len(s):
            return None
        top = float(np.percentile(s[:, 3], 90))
        if not hedge:
            edge = shapely.line_interpolate_point(q.exterior, np.arange(0, q.exterior.length, 0.15))
            ground = self.terrain(shapely.get_x(edge), shapely.get_y(edge))
            reach = np.full(len(edge), STEP)
            spot, side = STRtree(shapely.linestrings(s[:, 5:].reshape(-1, 2, 2))).query(edge, "dwithin", 0.13)
            for a, b in sorted(zip(spot, side), key=lambda c: s[c[1], 2]):
                if s[b, 2] - ground[a] < reach[a] + 0.15:
                    reach[a] = max(reach[a], s[b, 3] - ground[a])
            up = reach > STEP + 0.05
            if up.mean() > 0.5:
                top = min(top, float(np.median((reach + ground)[up])))
        return top + self.ground

    def walled(self, q, tag):
        """The share of an outline that has a drawn wall by it."""
        ring = q.exterior
        spots = shapely.line_interpolate_point(ring, np.arange(0.1, ring.length, 0.2))
        return len(np.unique(self.line_tree[tag].query(spots, "dwithin", 0.35)[0])) / max(1, len(spots))

    def to_street(self, q, own, tag):
        """Whether the open side of `q`, a part of the block `own`, looks out on open ground, not on another block."""
        spots = shapely.line_interpolate_point(q.exterior, np.arange(0.1, q.exterior.length, 0.2))
        walls = np.zeros(len(spots), bool)
        walls[self.line_tree[tag].query(spots, "dwithin", 0.35)[0]] = True
        spots = spots[~walls & (shapely.distance(spots, own.exterior) < 0.2)]
        near = [k for k in self.tree.query(q.buffer(1), "intersects") if self.top[k] > WALL and self.foot[k] < STEP and self.shape[k].intersection(own).area < 0.5 * self.shape[k].area]
        others = union(self.shape[near])
        return len(spots) > 0 and float((shapely.distance(spots, others) > 0.5).mean() if len(near) else 1) > 0.8

    def drawn(self, box, tag, gap=GAP):
        """What the drawn walls make of the window `box`: (the houses, their walls included; the closed yards open to the
        sky; [(a low deck between walls of its own, the height of its top)])."""
        tree = self.line_tree[tag]
        near = self.tree.query(box, "intersects")
        near = near[self.house[near]]
        fat = union([*shapely.buffer(tree.geometries[tree.query(box, "intersects")], gap, quad_segs=3), *shapely.buffer(self.shape[near], gap, quad_segs=3)])
        edge, openly, yards, decks = box.exterior, [], [], []
        for p in pieces(box.difference(fat)):
            if p.distance(edge) < 1e-6:
                openly.append(p)
            elif p.area > COURT and np.isfinite(self.roof_heights(p)).mean() < 0.4:
                deck = self.roof_heights(p, tag="decks")
                if np.isfinite(deck).mean() > 0.6:
                    decks.append((p, float(np.nanmedian(deck))))
                else:
                    yards.append(p)
        wide = lambda list_: union(shapely.buffer(np.array(list_, object), gap - BACK, join_style="mitre", mitre_limit=2)) if list_ else Polygon()
        yard = wide(yards)
        decks = [(wide([p]), top) for p, top in decks]
        return box.difference(union([wide(openly), yard, *(p for p, _ in decks)])), yard, decks


def groups(w):
    """The blocks a model stands for that a body meets, in groups that stand within a metre of each other."""
    mine = [i for i, (s, _, p) in enumerate(w.blocks) if w.who[i] and "d" not in p and p["m"] not in ("nb_roof", "nb_hedge", "hedge", "fence")
            and w.who[i] not in LEAVE and w.top[i] > STEP and w.foot[i] < HEAD and w.shape[i].area > 0.01
            and not w.kept.contains(shapely.Point(np.mean(p["p"][0], 0))) and not (w.who[i] == "vh_cart_shed")]
    g = w.shape[mine]
    out = defaultdict(list)
    for i, bunch in zip(mine, joined(zip(*(k.tolist() for k in STRtree(g).query(g, "dwithin", 1.0))), len(mine))):
        out[bunch].append(i)
    return sorted(out.values(), key=len, reverse=True)


def tidy(q, fine=0.05):
    """An outline without hairs and window sills, corners to the centimetre."""
    q = opened(q, fine).buffer(0.04, join_style="mitre").buffer(-0.04, join_style="mitre").simplify(fine + 0.02)
    q = shapely.set_precision(q, 0.01)
    return max(pieces(q), key=lambda a: a.area) if pieces(q) else Polygon()


def plain(q):
    """A loose thing's outline in few corners: the box round it where it fills most of that, or its hull, or itself."""
    box, hull = q.minimum_rotated_rectangle, q.convex_hull
    if q.area > 0.72 * box.area and box.area - q.area < 0.5:
        return shapely.set_precision(box, 0.01)
    if q.area > 0.8 * hull.area and hull.area - q.area < 0.5:
        return shapely.set_precision(hull.simplify(0.06), 0.01)
    return tidy(q, 0.09)


def strips(q):
    """Thin things (a pane, slats, a railing) as straight strips: lines of one way in one row, no gap over a body's half
    width, a metre and more in all: [outline]."""
    d = q[:, 2:] - q[:, :2]
    long = np.hypot(d[:, 0], d[:, 1])
    way = np.degrees(np.arctan2(d[:, 1], d[:, 0])) % 180
    free, out = np.ones(len(q), bool), []
    for i in np.argsort(-long):
        if not free[i] or long[i] < 0.04:
            continue
        u = d[i] / long[i]
        turned = np.abs(way - way[i])
        off = np.abs((q[:, [0, 2]] - q[i, 0]) * -u[1] + (q[:, [1, 3]] - q[i, 1]) * u[0])
        row = np.nonzero(free & (np.minimum(turned, 180 - turned) < 8) & (off.max(1) < 0.14))[0]
        at = np.sort((q[row][:, [0, 2]] - q[i, 0]) * u[0] + (q[row][:, [1, 3]] - q[i, 1]) * u[1], 1)
        low, high, grown = 0.0, long[i], True
        while grown:
            near = (at[:, 1] > low - 0.35) & (at[:, 0] < high + 0.35)
            a, b = min(low, at[near, 0].min()), max(high, at[near, 1].max())
            grown = a < low or b > high
            low, high = a, b
        mine = row[near]
        free[mine] = False
        if high - low < 1 or long[mine].sum() < 0.5 * (high - low):
            continue
        side = (q[mine][:, [0, 2]] - q[i, 0]) * -u[1] + (q[mine][:, [1, 3]] - q[i, 1]) * u[0]
        s0, s1 = min(side.min(), -0.03) - 0.01, max(side.max(), 0.03) + 0.01
        n = np.array([-u[1], u[0]])
        out.append(shapely.set_precision(Polygon([q[i, :2] + u * a + n * s for a, s in ((low, s0), (high, s0), (high, s1), (low, s1))]), 0.01))
    return out


def sticking_out(w, shape, drawn, tag):
    """What of a block lies in the open, and whether that is really a house with a way in between its walls: roofed, with
    walls nearly all round. A smaller part that opens to free ground, not to a neighbour's block (where its wall may be
    left out), is a carport or a porch, as drawn."""
    out = [q for q in pieces(opened(shape.difference(drawn), SLACK)) if q.area > SMALL]
    leak = any(q.area > LEAK and w.walled(q, tag) > 0.8 and np.isfinite(w.roof_heights(q)).mean() > 0.7
               and not (q.area < 0.4 * shape.area and w.to_street(q, shape, tag)) for q in out)
    return out, leak


def fit(w, group, box=None):
    """One group: {block: (what was done, its new outline)}, [(block, the part cut off)], the rooms that want a block of
    their own [(outline, height of its top, the block beside it or None)], and the houses as drawn."""
    whole = union(w.shape[group])
    window = lambda shapes: shapely.box(*union(shapes).bounds).buffer(4, join_style="mitre")
    box = box or window([whole])
    shape, done, gone, rooms = {i: w.shape[i] for i in group}, {}, [], []
    high = [i for i in group if w.top[i] >= LOW]
    house, decks = Polygon(), []
    for tag, mine in (("high", high), ("low", [i for i in group if w.top[i] < LOW])):
        if not mine:
            continue
        out, todo = {}, mine
        for gap in WIDER:
            closed, yards, lows = w.drawn(box, tag, gap)
            for i in todo:
                cover = union([closed, yards, w.kept, *(p for p, top in lows if top > w.blocks[i][2]["y1"] - LOWER)])
                out[i] = sticking_out(w, shape[i], cover, tag)
            if tag == "high" and gap == GAP:
                house, decks = closed, lows
            todo = [i for i in todo if out[i][1]]
            if not todo:
                break
        for i in todo:
            print(f"  a way in between the walls of {w.who[i]}, {w.blocks[i][0]} {w.blocks[i][1]}: left as it was")
        for i in mine:
            if not out[i][0] or out[i][1]:
                continue
            off = union(out[i][0]).buffer(0.01, join_style="mitre")
            left = tidy(shape[i].difference(off))
            nothing = left.area < max(0.2, 0.03 * shape[i].area)
            shape[i], done[i] = (Polygon(), "sliver") if nothing else (left, "cut")
            gone.append((i, off))
    for _ in range(8 if high and not {w.who[i] for i in group} <= CUT_ONLY else 0):  # a filled room's tidied corners leave bits
        rooms, before = [], dict(shape)
        near = w.tree.query(box, "intersects")
        near = [i for i in near if w.top[i] > WALL and w.foot[i] < STEP and "hedge" not in w.blocks[i][2]["m"]]
        solid = union([shape.get(i, w.shape[i]) for i in near])
        # Where a body can stand between the blocks: a hollow place it can't get into needs nothing.
        stop = union(shapely.buffer(np.array([shape.get(i, w.shape[i]) for i in near], object), GAP - 0.01, join_style="mitre")) if near else Polygon()
        ways = union([p for p in pieces(box.difference(stop)) if p.distance(box.exterior) < 1e-6])
        hollow = house.difference(w.kept.buffer(0.3))
        bare = opened(hollow.difference(solid), SLACK)
        for room in sorted(pieces(bare), key=lambda q: -q.area):
            if room.area < ROOM or room.intersection(ways).area < 0.02 or w.walled(room, "high") < 0.3:
                continue
            roof = w.roof_heights(room)
            if np.isfinite(roof).mean() < 0.3:
                continue  # a pillar, a planter: Result.loose
            top = float(np.nanmedian(roof))
            beside = [(shape[i].buffer(0.15).intersection(room.boundary).length, i) for i in high
                      if shape[i].area > 1 and not GARDEN.search(w.blocks[i][2]["m"]) and shape[i].distance(room) < 0.15]
            beside.sort(reverse=True)
            for length, i in beside:
                if length < 0.4 or top < w.blocks[i][2]["y1"] - LOWER:
                    continue
                both = union([shape[i], room]).buffer(0.12, join_style="mitre").buffer(-0.12, join_style="mitre")
                both = tidy(both.intersection(house.union(shape[i])))
                if both.area > shape[i].area + 0.6 * room.area:
                    shape[i] = both
                    done[i] = "filled" if done.get(i) in (None, "filled") else "cut and filled"
                    break
            else:
                rooms.append((room, top, beside[0][1] if beside else None))
        rooms += [(p, top, None) for p, top in decks if w.over_ground(p, top) > STEP]
        if all(shape[i] is before[i] for i in shape):
            break
    wide = window([box.buffer(-4, join_style="mitre"), *shape.values(), *(r[0] for r in rooms)])
    if wide.area > box.area + 1:
        return fit(w, group, wide)  # it goes on past the window it was looked at through
    return {i: (what, shape[i]) for i, what in done.items()}, gone, rooms, house


# ------------------------------------------------------------------------------------------------ all of it together

class Result:
    """The new outlines, the blocks added, and what to say of them."""

    def __init__(self, w, groups, results):
        self.groups = groups
        self.w, self.shape, self.what, self.own, self.said, self.green = w, w.shape.copy(), {}, [], [], defaultdict(list)
        self.drawn = [house for *_, house in results]
        for changed, *_ in results:
            for i, (what, q) in changed.items():
                self.shape[i], self.what[i] = q, what
        for _, gone, *_ in results:
            for i, off in gone:
                self.above(i, off)
        for i in self.what:  # to the centimetre from here on, as they are written
            if not self.shape[i].is_empty:
                rings = rounded(self.shape[i], w.blocks[i][2]["p"][0])
                self.shape[i] = polygon(rings[0], rings[1:])
        self.tree = STRtree(self.shape)
        for room, top, beside in sorted((r for _, _, rooms, _ in results for r in rooms), key=lambda r: -r[0].area):
            self.add(room, top, beside)
        # A step and more before every front door of a model (world/modelDoors.json: its two ends and the way out).
        ends = np.array([d[:6] for m in read(DATA / "modelDoors.json")["models"].values() for house in m["doors"] for d in house], float)
        out = (ends[:, 0:2] + ends[:, 2:4]) / 2
        self.loose(shapely.linestrings(np.stack([out + 0.5 * ends[:, 4:6], out + 1.2 * ends[:, 4:6]], 1)))
        self.shelters()
        for i, what in self.what.items():
            if what == "sliver":
                self.sliver(i)
        self.plinths()
        for x, z, r in GATES:
            spot = shapely.Point(x, z).buffer(r)
            for i in w.tree.query(spot, "intersects"):
                p, was = w.blocks[i][2], self.shape[i]
                if p["m"] in ("fence", "nb_hedge") and "d" in p and was.intersection(spot).area > 0.02 * was.area:
                    self.shape[i], self.what[i] = max(pieces(was.difference(spot)), key=lambda q: q.area).minimum_rotated_rectangle, "opened"

    def above(self, i, off):
        """A lid or an upper storey over what was cut off, with no roof drawn there either, goes with it, its eaves too."""
        w = self.w
        off = off.buffer(0.45, join_style="mitre").difference(self.shape[i].buffer(0.2, join_style="mitre"))
        for k in w.tree.query(off, "intersects"):
            if k == i or w.who[k] is None or w.who[k] in LEAVE or "d" in w.blocks[k][2] or w.foot[k] < STEP:
                continue
            bare = [q for q in pieces(opened(self.shape[k].intersection(off), 0.05)) if q.area > 0.5 and np.isfinite(w.roof_heights(q)).mean() < 0.4]
            if not bare:
                continue
            left = tidy(opened(self.shape[k].difference(union(bare).buffer(0.01, join_style="mitre")), 0.2))
            nothing = left.area < max(1.0, 0.1 * self.shape[k].area)
            self.shape[k], self.what[k] = (Polygon(), "sliver") if nothing else (left, "cut above")

    def add(self, room, top, beside):
        """A block of its own for a room, or a low deck."""
        w = self.w
        near = [self.shape[i] for i in self.tree.query(room, "intersects") if w.top[i] > WALL and w.foot[i] < STEP and "hedge" not in w.blocks[i][2]["m"]]
        rest = room.difference(union(near + [q for q, *_ in self.own if q.intersects(room)]))
        for q in pieces(opened(rest, SLACK)):
            q = tidy(q)
            if q.area >= ROOM:
                self.block(q, top, w.who[beside] if beside is not None else self.drawer(q), "concrete")

    def block(self, q, top, name, material, least=STEP - 0.05):
        ground = self.w.terrain(*np.array(q.exterior.coords).T) + self.w.ground
        tall = top - ground.max() > least
        if tall:
            self.own.append((q, round(float(ground.min()) - 0.3, 3), round(float(top), 3), name, material))
        return tall

    def loose(self, doors):
        """What the models draw clear of every block, big enough to feel: a hedge or a ball of box by a house, a garden
        wall, a gate's pillar, a planter, a shelter's glass. Nothing where it would stand before a front door."""
        w = self.w
        q, kind, of = w.every["loose"]
        # The first street brings blocks of its own for all that stands in its gardens (data/homestreet.json).
        ok = ~np.isin(of, [k for k, m in enumerate(w.models) if m.name in (LEAVE - LOOSE) | CUT_ONLY or m.name.startswith("homestreet:")])
        ok &= ~np.isin(of, [k for k, m in enumerate(w.models) if m.name in LOOSE]) | (kind == KINDS.index("glass"))  # the bicycle shelter's sides
        for x, z, r in FLOWERS:
            ok &= np.hypot(q[:, 0] - x, q[:, 1] - z) > r
        q, kind, of = q[ok], kind[ok], of[ok]
        stands = np.array([i for i in range(len(w.blocks)) if w.top[i] > STEP and w.foot[i] < WALL], int)
        solid = [*self.shape[stands], *(o[0] for o in self.own), w.kept.buffer(1.5)]  # who builds an inside sees to its front
        for by, thin in ((0.1, False), (0.35, True)):
            lines = shapely.linestrings(q.reshape(-1, 2, 2))
            free = np.ones(len(q), bool)
            free[STRtree(np.array(solid, object)).query(shapely.line_interpolate_point(lines, 0.5, normalized=True), "dwithin", 0.2)[0]] = False
            if not thin:  # a bush against a wall is whole; what of it a block fills already is looked at below
                free |= kind == KINDS.index("nb_hedge")
            q, kind, of, lines = q[free], kind[free], of[free], lines[free]
            a, b = STRtree(lines).query(lines, "dwithin", by)
            ok = (a < b) & (kind[a] == kind[b]) & (of[a] == of[b])
            things = defaultdict(list)
            for i, bunch in enumerate(joined(zip(a[ok].tolist(), b[ok].tolist()), len(q))):
                things[bunch].append(i)
            found = []
            for mine in things.values():
                material = KINDS[kind[mine[0]]]
                if not thin:
                    found += [(p, mine[0], material) for p in self.lumps(lines[mine], ("leaves",) if material == "nb_hedge" else ("roofs", "decks"))]
                elif material != "nb_hedge" and np.ptp(q[mine].reshape(-1, 2), axis=0).max() > 0.7:
                    found += [(p, mine[0], material) for p in strips(q[mine])]
            old, new = STRtree(np.array(solid, object)), []
            for p, k, material in sorted(found, key=lambda a: -a[0].area):
                name, top = w.models[of[k]].name, w.height(p, of[k], material == "nb_hedge")
                along = shapely.line_interpolate_point(p.exterior, np.arange(0, p.exterior.length, 0.1))
                if top is None or union([n for n in new if n.intersects(p)]).intersection(p).area > 0.5 * p.area:
                    continue
                stops = w.over_ground(p, top) > STEP + 0.05
                if thin and len(np.unique(old.query(along, "dwithin", 0.35)[0])) > 0.6 * len(along):
                    continue  # a sill or a gutter along a wall
                if material == "nb_hedge" and p.difference(union([solid[s] for s in old.query(p, "dwithin", 0.2)]).buffer(0.2)).area < 0.1:
                    self.green[name] += [p.intersection(union([solid[s] for s in old.query(p, "intersects")]))] * stops
                    continue  # a block has it already
                if p.area < 3 and shapely.dwithin(doors, p, 0.3).any():
                    self.said.append(f"  before a front door, no block: {name} {material} ({p.centroid.x:.1f}, {p.centroid.y:.1f}) {p.area:.1f} m2")
                    continue
                if self.block(p, top, name, material, 0.65 if thin else STEP - 0.05):
                    new.append(p)
                    self.green[name] += [p] * (stops and material == "nb_hedge")
            solid += new

    def shelters(self):
        """The bus shelters, which the page draws itself (world/roadside.ts `shelter`: these are its sizes, a pane made as
        thick as a body needs): the glass at the back and the sides, the bench, the roof. The front is open."""
        for *_, at in read(DATA / "roads.json")["stops"]:
            if not at:
                continue
            x, z, yaw = at
            c, s, ground = math.cos(yaw), math.sin(yaw), float(self.w.terrain(x, z)) + self.w.ground
            for material, x0, x1, z0, z1, y0, y1 in (("glass", -1.59, 1.59, -0.74, -0.66, -0.1, 2.2), ("glass", -1.59, -1.51, -0.74, 0.01, -0.1, 2.2), ("glass", 1.51, 1.59, -0.74, 0.01, -0.1, 2.2),
                                                     ("steel", -1.5, 1.5, -0.66, -0.3, -0.1, 0.5), ("alu", -1.7, 1.7, -0.85, 0.85, 2.3, 2.38)):
                q = Polygon([(x + c * a + s * b, z - s * a + c * b) for a, b in ((x0, z0), (x1, z0), (x1, z1), (x0, z1))])
                self.own.append((q, round(ground + y0, 3), round(ground + y1, 3), None, material))

    def lumps(self, lines, tops):
        """The outlines of things with a body of their own. A wall round a yard leaves the yard open: only what is
        narrow, small or has a top (one of the `tops`: a roof, a flat lid, a bush's own leaves) is filled."""
        for p in pieces(union(shapely.buffer(lines, 0.13, cap_style="square", join_style="mitre"))):
            holes = [h for h in map(Polygon, p.interiors) if h.area > 1 and opened(h, 0.3).area > 0.5
                     and max(np.isfinite(self.w.roof_heights(h, tag=tag)).mean() for tag in tops) < 0.4]
            p = opened(Polygon(p.exterior, [h.exterior for h in holes]).buffer(-0.11, join_style="mitre"), 0.03)
            yield from (o for o in map(plain, pieces(p)) if not o.is_empty and o.area >= 0.1)

    def drawer(self, q):
        """The model that draws the walls round `q`."""
        x0, z0, x1, z1 = q.bounds
        best, most = None, 0
        for m in self.w.models:
            a = m.walls.get(0.7, np.zeros((0, 4)))
            k = (np.maximum(a[:, 0], a[:, 2]) > x0) & (np.minimum(a[:, 0], a[:, 2]) < x1) & (np.maximum(a[:, 1], a[:, 3]) > z0) & (np.minimum(a[:, 1], a[:, 3]) < z1)
            long = float(np.hypot(a[k, 2] - a[k, 0], a[k, 3] - a[k, 1]).sum())
            if long > most:
                best, most = m.name, long
        return best

    def sliver(self, i):
        """Nothing of the block is drawn: 5 cm square, out of sight in the biggest block of the same model."""
        w = self.w
        homes = [k for k in range(len(w.blocks)) if w.who[k] == w.who[i] and k != i and w.blocks[k][0] == w.blocks[i][0] and "d" not in w.blocks[k][2]
                 and w.top[k] > WALL and w.foot[k] < STEP and self.shape[k].area > 4]
        if not homes:
            self.said.append(f"  no wall of {w.who[i]} to put {w.blocks[i][0]} {w.blocks[i][1]} in: left as it was")
            self.shape[i], self.what[i] = w.shape[i], "left"
            return
        k = self.inside(i, homes)
        self.said.append(f"  nothing drawn: {w.blocks[i][0]} {w.blocks[i][1]} {w.blocks[i][2]['m']} of {w.who[i]} is now 5 cm square inside {w.blocks[k][1]}")

    def inside(self, i, homes):
        """Puts a block, 5 cm square, inside the biggest of `homes`."""
        k = max(homes, key=lambda k: self.shape[k].area)
        c = self.shape[k].representative_point()
        self.shape[i] = shapely.box(round(c.x, 2), round(c.y, 2), round(c.x + SLIVER, 2), round(c.y + SLIVER, 2))
        return k

    def plinths(self):
        w = self.w
        for i, q in enumerate(w.shape):
            if w.who[i] is None or w.who[i] in LEAVE or i in self.what or q.is_empty or 2 * q.area > 0.03 * q.length or len(w.blocks[i][2]["p"]) < 2:
                continue
            within = union([Polygon(p.exterior) for p in pieces(q)])
            homes = [k for k in w.tree.query(within, "intersects") if k != i and w.who[k] == w.who[i] and w.top[k] > WALL and w.foot[k] < w.foot[i] + 0.1
                     and w.shape[k].area > 1 and w.shape[k].intersection(within).area > 0.5 * w.shape[k].area and self.shape[k].area > 0.5]
            if homes and q.difference(union(self.shape[homes]).buffer(0.1, join_style="mitre")).area > 0.01:
                self.inside(i, homes)
                self.what[i] = "plinth"


def short(v):
    """504, as the tools in JavaScript write it, not 504.0."""
    return int(v) if v == int(v) else v


def rounded(q, like):
    """A block's rings, to the centimetre (a fence's, 3 cm thick, to the millimetre), turning the way its old outline did."""
    way = lambda ring: sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(ring, ring[1:] + ring[:1])) > 0
    digits = 3 if q.area < 0.05 * q.length else 2
    ring = lambda r: [[short(round(x, digits)), short(round(z, digits))] for x, z in r.coords[:-1]]
    outer = ring(q.exterior)
    if way(outer) != way(like):
        outer.reverse()
    holes = [ring(h) for h in q.interiors]
    return [outer, *(h if way(h) != way(outer) else h[::-1] for h in holes)]


def put(w, r):
    """Writes the result into the data in memory; says what each change was."""
    tally = Counter()
    for i, what in sorted(r.what.items()):
        s, n, p = w.blocks[i]
        q, was = r.shape[i], w.shape[i]
        if what == "left":
            continue
        rings = rounded(q, p["p"][0])
        if what == "opened":
            p["p"] = rings
        else:
            low = float(w.terrain(*np.array(q.exterior.coords).T).min()) + w.ground
            p["solid"] = {"p": rings, **({"y0": short(round(low - 0.3, 3))} if p["y0"] > low - 0.05 and w.foot[i] < STEP else {})}
        tally[what] += 1
        c = was.representative_point()
        print(f"  {what:15} {s} {n} {p['m']} ({c.x:.1f}, {c.y:.1f}) {w.who[i]}: {was.area:.1f} -> {q.area:.1f} m2, {len(was.exterior.coords) - 1} -> {len(rings[0])} corners")
    walls = w.village["walls"] = []
    for q, y0, y1, name, material in r.own:
        c = q.representative_point()
        if name and name not in w.stands.names:
            r.said.append(f"  no wall for ({c.x:.1f}, {c.y:.1f}), {q.area:.1f} m2 of {name}: the first street has no list for it")
            continue
        walls.append({"m": material, "y0": short(y0), "y1": short(y1), "p": rounded(q, [[0, 0], [1, 0], [0, 1]]), **({"lm": name} if name else {})})
        tally["wall"] += 1
        print(f"  a wall          ({c.x:.1f}, {c.y:.1f}) {name or 'bus shelter'} {material}: {q.area:.1f} m2, {len(walls[-1]['p'][0])} corners, {w.over_ground(q, y1):.1f} m high")
    print(*r.said, sep="\n")
    return tally


def spots(p):
    """A point in every metre of `p` along its length, one at least."""
    a, b, c = (np.array(q) for q in p.minimum_rotated_rectangle.exterior.coords[:3])
    along, across = (b - a, c - b) if math.dist(a, b) > math.dist(b, c) else (c - b, a - b)
    start, n = a if math.dist(a, b) > math.dist(b, c) else b, max(1, round(float(np.hypot(*along))))
    bits = [p.intersection(Polygon([start + along * i / n, start + along * (i + 1) / n, start + along * (i + 1) / n + across, start + along * i / n + across])) for i in range(n)]
    return [[round(c.x, 2), round(c.y, 2)] for bit in bits for q in pieces(bit) if q.area > 0.03 for c in [q.representative_point()]]


def outlines(w, r):
    """The houses as drawn, per model, for the test: {name: [[outline, yard, ...], ...]}, to the decimetre; and points
    in every hedge and bush the models draw: {name: [[x, z], ...]}."""
    out = defaultdict(list)
    ring = lambda q: [[round(a, 1), round(b, 1)] for a, b in q.coords[:-1]]
    for house, group in zip(r.drawn, r.groups):
        near = w.tree.query(house, "intersects")
        house = opened(house.difference(union(w.shape[near[w.house[near]]])), 0.1)  # not the neighbours the page itself draws
        tree = STRtree(r.shape[group])
        for p in pieces(house):
            share = Counter()
            for k in tree.query(p, "intersects"):
                share[w.who[group[k]]] += r.shape[group[k]].intersection(p).area
            for q in pieces(p.buffer(-BACK).simplify(0.12)) if share and share.most_common(1)[0][1] > 1 else []:
                if q.area > 1:
                    out[share.most_common(1)[0][0]].append([ring(q.exterior), *(ring(h) for h in q.interiors if Polygon(h).area > COURT)])
    hedges = {k: sorted(s for q in v for p in pieces(q) if p.area > 0.05 for s in spots(p)) for k, v in sorted(r.green.items())}
    return {k: sorted(v) for k, v in sorted(out.items())}, hedges


def main():
    began = time.time()
    look = "--look" in sys.argv
    folder = Path(sys.argv[sys.argv.index("--to") + 1]) if "--to" in sys.argv else None
    w = Map()
    todo = groups(w)
    print(f"{len(w.models)} models, {sum(len(g) for g in todo)} blocks they stand for in {len(todo)} groups ({time.time() - began:.1f} s)")
    with ThreadPoolExecutor(4) as threads:
        results = list(threads.map(lambda g: fit(w, g), todo))
    print(f"fitted ({time.time() - began:.1f} s)")
    r = Result(w, todo, results)
    drawn = outlines(w, r)
    print(dict(put(w, r)), f"({time.time() - began:.1f} s)")
    if look:
        return
    at = folder / OUTLINES.name if folder else OUTLINES
    lines = [",\n".join(f'"{k}":{json.dumps(v, separators=(",", ":"))}' for k, v in part.items()) for part in drawn]
    with open(at, "w", encoding="utf-8", newline="") as f:
        f.write('{"houses":{\n' + lines[0] + '\n},"hedges":{\n' + lines[1] + "\n}}\n")
    for path, data in ((VILLAGE, w.village), (SHELL, w.shell)):
        with open(folder / path.name if folder else path, "w", encoding="utf-8", newline="") as f:
            json.dump(data, f, separators=(",", ":"), ensure_ascii=False)


if __name__ == "__main__":
    main()
