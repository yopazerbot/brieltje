"""Closes the walls a hand-made village house left open (web/public/models/vh_*.glb): after building one, run

  blender -b -P tools/close_walls.py [-- vh_name ...]      (all when none; --look only says what it would do)
  blender -b -P tools/close_walls.py -- --tops             (only the second part, below: safe on every house)

Run the first part only on a house where a hole was seen, and look at it before and after: on a house without one it can
take a deep porch for a hole. NOT and KEEP below hold the places where the eye decided otherwise than the rules.

A house of several blocks leaves out the walls between them ("a party wall drawn elsewhere"). Where the other block is
lower, shorter or stands a little further, nothing was drawn there at all: from the garden, or from the air, you looked
through the house at what lies behind it (Yoshi, 24 Dec 2026, with a picture of one).

Along every edge of the outlines the model stands in for (its root's `replaces`) this looks from outside, from ten
heights and sides, as a player could. Where the first thing seen is the back of a wall or of a roof (drawn from its
front only: so really what is behind it is seen), a wall is missing: it is added there, up to the roof over it and down
to the ground or to the roof under it, in the brick of the wall whose back showed. A house without such places is left
as it is, so a second run changes next to nothing. Open porches and carports stay open: there one sees the front of things.

The second part, the tops: a stepped gable that stands free above its roof (BACKS) gets its back, where only its cap
stones were seen from behind; a chimney whose foot hangs over the roof's slope goes down into it.
"""
import json
import math
import struct
import sys
from collections import Counter
from pathlib import Path

import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

ROOT = Path(__file__).resolve().parents[1]
MODELS = ROOT / "web/public/models"
args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
LOOK = "--look" in args
TOPS = "--tops" in args
# Looked at in the game (the wall's middle, x and z): walls that are none, and short ones that belong there.
NOT = [(682.8, 526.9), (421.9, -774.3), (409.8, -778.9)]
KEEP = [(616.4, 112.0), (-189.2, -1074.8)]
# Houses whose brick stands free above the roof, with only its cap stones seen from behind. The low rims of flat roofs
# are left: 60 houses, 1.4 MB, and nobody sees it.
BACKS = ["vh_stepped_red"]
POST = 1.4  # metres: a wall shorter than this has to meet something at both ends
ONLY = [a for a in args if not a.startswith("--")]
STEP = .25        # metres between two places looked at, along the wall and up it
INSET = .012      # the added wall stands this far behind the outline: a wall drawn there after all stays in front
OUT = .16         # looked from this far before the outline (a house's walls keep within 0.15 m of it)
VIEWS = [(math.radians(e), math.radians(a)) for e, az in ((2, (-60, -30, 0, 30, 60)), (20, (-45, 0, 45)), (45, (-35, 35))) for a in az]
UP = Vector((0, 1, 0))
SIZE = {5121: 1, 5123: 2, 5125: 4, 5126: 4}
KIND = {5121: np.uint8, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
WIDTH = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}


class Glb:
    def __init__(self, path):
        raw = path.read_bytes()
        n = struct.unpack("<I", raw[12:16])[0]
        self.path, self.doc, self.bin = path, json.loads(raw[20:20 + n]), raw[28 + n:]
        self.new = {}  # accessor index: its new rows

    def read(self, i):
        a = self.doc["accessors"][i]
        v = self.doc["bufferViews"][a["bufferView"]]
        assert "byteStride" not in v
        w = WIDTH[a["type"]]
        at = v.get("byteOffset", 0) + a.get("byteOffset", 0)
        return np.frombuffer(self.bin, KIND[a["componentType"]], a["count"] * w, at).reshape(-1, w)

    def append(self, i, rows):
        self.new[i] = np.concatenate([self.new.get(i, self.read(i)), np.asarray(rows, KIND[self.doc["accessors"][i]["componentType"]]).reshape(-1, WIDTH[self.doc["accessors"][i]["type"]])])

    def change(self, i, row, value):
        if i not in self.new:
            self.new[i] = self.read(i).copy()
        self.new[i][row] = value

    def count(self, i):
        return len(self.new[i]) if i in self.new else self.doc["accessors"][i]["count"]

    def save(self):
        out = bytearray()
        by_view = {a["bufferView"]: i for i, a in enumerate(self.doc["accessors"])}
        assert len(by_view) == len(self.doc["accessors"])
        for k, v in enumerate(self.doc["bufferViews"]):
            i = by_view.get(k)
            if i in self.new:
                data = self.new[i].tobytes()
                a = self.doc["accessors"][i]
                a["count"] = len(self.new[i])
                if "min" in a:
                    a["min"], a["max"] = [float(x) for x in self.new[i].min(0)], [float(x) for x in self.new[i].max(0)]
            else:
                at = v.get("byteOffset", 0)
                data = self.bin[at:at + v["byteLength"]]
            v["byteOffset"], v["byteLength"] = len(out), len(data)
            out += data + b"\0" * (-len(data) % 4)
        self.doc["buffers"][0]["byteLength"] = len(out)
        text = json.dumps(self.doc, separators=(",", ":"), ensure_ascii=False).encode()
        text += b" " * (-len(text) % 4)
        self.path.write_bytes(struct.pack("<4sII", b"glTF", 2, 28 + len(text) + len(out)) + struct.pack("<I4s", len(text), b"JSON") + text
                              + struct.pack("<I4s", len(out), b"BIN\0") + bytes(out))


def upright(verts, t):
    a, b, c = (Vector(verts[k]) for k in t)
    n = (b - a).cross(c - a)
    return n.length > 1e-9 and abs(n.y) < .3 * n.length


def roof_edges(verts, tris, solid):
    """The lines under a roof's edges where a wall may be missing: [(a, b, outward)] on the plan. A roof: what faces up
    in one piece of 3 m2 and more, over 1.8 m. Its outer edges, those in one line joined (a gable's two slopes), and
    each moved in to where the walls round it stand (the overhang), by the corners of the walls near it."""
    key = lambda p: (round(p[0], 2), round(p[1], 2), round(p[2], 2))
    faces, edges = [], {}
    for t in tris:
        a, b, c = (Vector(verts[k]) for k in t)
        n = (b - a).cross(c - a)
        if n.length < 1e-6 or n.y < .2 * n.length or min(a.y, b.y, c.y) < 1.8:
            continue
        faces.append((a, b, c, n.length / 2))
        for p, q in ((a, b), (b, c), (c, a)):
            edges.setdefault(frozenset((key(p), key(q))), []).append(len(faces) - 1)
    root = list(range(len(faces)))

    def find(i):
        while root[i] != i:
            root[i] = root[root[i]]
            i = root[i]
        return i
    for fs in edges.values():
        for f in fs[1:]:
            root[find(f)] = find(fs[0])
    size = Counter()
    for i, f in enumerate(faces):
        size[find(i)] += f[3]
    lines = []
    for e, fs in edges.items():
        if len(fs) != 1 or len(e) != 2 or size[find(fs[0])] < 3:
            continue
        p, q = (Vector((k[0], 0, k[2])) for k in e)
        if (q - p).length < .3:
            continue
        a, b, c, _ = faces[fs[0]]
        t = (q - p).normalized()
        n = Vector((t.z, 0, -t.x))
        mid = (a + b + c) / 3
        if (Vector((mid.x, 0, mid.z)) - p).dot(n) > 0:
            n = -n
        for l in lines:  # joined with a line it lies along
            if l[2].dot(n) > .999 and abs((p - l[0]).dot(n)) < .05:
                t = (l[1] - l[0]).normalized()
                s = sorted((0, (l[1] - l[0]).length, (p - l[0]).dot(t), (q - l[0]).dot(t)))
                if s[-1] - s[0] < (l[1] - l[0]).length + (q - p).length + .3:
                    l[0], l[1] = l[0] + t * s[0], l[0] + t * s[-1]
                    break
        else:
            lines.append([p, q, n])
    corners = {(round(verts[k][0], 2), round(verts[k][2], 2)) for t, w in zip(tris, solid) if w for k in t}
    out = []
    for a, b, n in lines:
        t = (b - a).normalized()
        L = (b - a).length
        deep, sides = Counter(), []
        for x, z in corners:
            d = Vector((x, 0, z)) - a
            if -.1 < d.dot(t) < L + .1 and -.02 < -d.dot(n) < .8:
                deep[round(-d.dot(n), 1)] += 1
                sides.append((-d.dot(n), d.dot(t)))
        if not deep:
            continue
        inset = min(deep, key=lambda k: (-deep[k], k))
        near = [d for d, _ in sides if abs(d - inset) < .08]
        inset = sum(near) / len(near)
        along = [s for d, s in sides if abs(d - inset) < .08]
        lo = min([s for s in along if s < .8], default=0 if inset < .05 else min(inset, .3))
        hi = max([s for s in along if s > L - .8], default=L if inset < .05 else L - min(inset, .3))
        if hi - lo > .3:
            out.append((a + t * lo - n * inset, a + t * hi - n * inset, n))
    return out


def close(path):
    g = Glb(path)
    root = next(n for n in g.doc["nodes"] if n.get("extras", {}).get("replaces"))
    ox, oz = root["extras"]["origin"]
    verts, tris, owner, solid = [], [], [], []
    for node in g.doc["nodes"]:
        if "mesh" not in node or "streaks" in node["name"]:
            continue
        assert not any(k in node for k in ("translation", "rotation", "scale", "matrix")), node["name"]
        for pi, p in enumerate(g.doc["meshes"][node["mesh"]]["primitives"]):
            at = len(verts)
            m = g.doc["materials"][p["material"]]
            # Only the backs of walls and roofs count (drawn from their front only: textured), not a door's or a frame's.
            big = bool(m.get("extras", {}).get("texture"))
            verts += [tuple(map(float, q)) for q in g.read(p["attributes"]["POSITION"])]
            for t in g.read(p["indices"]).reshape(-1, 3):
                tris.append(tuple(int(k) + at for k in t))
                owner.append((node["mesh"], pi, tuple(int(k) for k in t)))
                solid.append(big and upright(verts, tris[-1]))
    foot = min(v[1] for v in verts)
    high = max(v[1] for v in verts)

    def look(tree, o, d, far=80):
        """The first thing hit: (metres, its triangle, seen from behind), or None."""
        bvh, kept = tree
        at, n, i, dist = bvh.ray_cast(o, d, far)
        return None if at is None else (dist, kept[i], n.dot(d) > 1e-6 and solid[kept[i]])

    def bvh(skip=()):
        kept = [i for i in range(len(tris)) if not any(walls[w][6] <= i < walls[w][6] + 2 * len(walls[w][3]) for w in skip)]
        return BVHTree.FromPolygons(verts, [tris[i] for i in kept], epsilon=1e-6), kept

    def gaps(tree, a, t, n, L):
        """Where one sees a back through the upright plane over an outline's edge: {column: its heights}, and which backs."""
        cols = max(1, math.ceil(L / STEP))
        open_, backs = {}, Counter()
        for c in range(cols):
            ys = []
            line = a + t * ((c + .5) * L / cols)
            roof = look(tree, line - n * .08 + UP * (high + 1), -UP, high + 1 - foot)
            if not roof:
                continue
            for r in range(max(1, math.ceil((high - foot) / STEP))):
                q = line + UP * (foot + (r + .5) * STEP) + n * OUT
                if q.y < .1 or q.y > high + 1 - roof[0] - .1:
                    continue  # under the ground, about, or over the roof here
                hits = 0
                for e, z in VIEWS:
                    eye = (n * math.cos(z) + t * math.sin(z)) * math.cos(e) + UP * math.sin(e)
                    there = look(tree, q, -eye)
                    if there and there[2] and look(tree, q, eye) is None:
                        hits += 1
                        backs[there[1]] += 1
                if hits >= 2:
                    ys.append(q.y)
            if ys:
                open_[c] = ys
        return cols, open_, backs

    def meets(tree, p, q):
        """Whether the upright end at p (heights of the quad q) stands against something: over half of it."""
        ys = np.linspace(max(q[2], q[3]) + .15, min(q[4], q[5]) - .15, 9)
        return sum(tree[0].find_nearest(p + UP * float(y), .16)[0] is not None for y in ys) >= 5

    def slit(tree, a, t, n, L, q, end, quads):
        """What is left open between a new wall's end and the wall next to it (beside a window, say), in strips of 4 cm:
        only where nothing at all stands in the opening, so never before a window. Past the edge's own end only when a
        wall does follow there."""
        out, way, shut = [], 1 if end else -1, False
        by = [o for o in quads if abs(o[end] - q[end]) < .8]
        b, top = min(o[2 + end] for o in by), q[4 + end]
        for k in range(math.ceil(STEP / .04) + 1):
            s = q[end] + way * (k + .5) * .04
            if top - b < .2:
                break
            ys = [b + (r + .5) * (top - b) / math.ceil((top - b) / .08) for r in range(math.ceil((top - b) / .08))]
            half = (top - b) / len(ys) / 2
            free = [tree[0].ray_cast(a + t * s + n * .4 + UP * y, -n, .75)[0] is None
                    and not any(o[0] < s < o[1] and min(o[2:4]) - .05 < y < max(o[4:]) + .05 for o in quads) for y in ys]
            runs, r = [], 0
            while r < len(ys):
                if free[r]:
                    r0 = r
                    while r + 1 < len(ys) and free[r + 1]:
                        r += 1
                    if r - r0 >= 2:
                        runs.append((ys[r0] - half, ys[r] + half))
                r += 1
            if not runs:
                shut = True
                break
            for y0, y1 in runs:
                s0, s1 = sorted((s - way * .02, s + way * .02))
                same = next((o for o in out if abs(o[1 - (1 - end)] - (s0 if end else s1)) < 1e-6 and abs(o[2] - y0) < .1 and abs(o[4] - y1) < .1), None)
                if same:
                    same[end] = s1 if end else s0
                else:
                    out.append([s0, s1, y0, y0, y1, y1])
        return out if shut else [o for o in out if o[0] > -.03 and o[1] < L + .03]

    walls = []
    tree = bvh()
    seen = set()
    lines = []
    for ring in root["extras"]["replaces"]:
        pts = [Vector((x - ox, 0, z - oz)) for x, z in ring]
        turn = sum(a.x * b.z - b.x * a.z for a, b in zip(pts, pts[1:] + pts[:1]))
        for a, b in zip(pts, pts[1:] + pts[:1]):
            t = (b - a).normalized()
            lines.append((a, b, Vector((t.z, 0, -t.x)) * (1 if turn > 0 else -1)))  # outward: away from the block
    lines += roof_edges(verts, tris, solid)
    for a, b, n in lines:
        L = (b - a).length
        key = tuple(round(v, 2) for v in (a.x, a.z, b.x, b.z, n.x, n.z))
        if L < .3 or key in seen:
            continue
        seen.add(key)
        t = (b - a) / L
        cols, open_, backs = gaps(tree, a, t, n, L)
        if len(open_) * L / cols < .3:
            continue

        def span(s, ys):
            """From the roof below (or the ground) to the roof above, just inside the outline at s."""
            p = a + t * min(max(s, .02), L - .02) - n * .05
            up = look(tree, p + UP * max(ys), UP)
            down = look(tree, p + UP * min(ys), -UP)
            return (min(ys) - down[0] - .02 if down else foot), (max(ys) + up[0] - .02 if up else max(ys) + STEP / 2)
        # The columns side by side, each a quad with a sloping top and foot; those in one line joined.
        quads = []
        for c, ys in sorted(open_.items()):
            s0, s1 = c * L / cols, (c + 1) * L / cols
            (b0, t0), (b1, t1) = span(s0 + .01, ys), span(s1 - .01, ys)
            last = quads[-1] if quads else None
            if last and abs(last[1] - s0) < 1e-6 and abs(last[3] - b0) < .06 and abs(last[5] - t0) < .06:
                k = (s1 - last[0]) / (s0 - last[0])
                if abs(last[2] + (last[3] - last[2]) * k - b1) < .04 and abs(last[4] + (last[5] - last[4]) * k - t1) < .04:
                    last[1], last[3], last[5] = s1, b1, t1
                    continue
            quads.append([s0, s1, b0, b1, t0, t1])
        quads = [q for q in quads if (q[4] + q[5] - q[2] - q[3]) / 2 * (q[1] - q[0]) > .04]
        quads += [q for i, q0 in enumerate(quads) for e in (0, 1) if not any(abs(o[1 - e] - q0[e]) < 1e-6 and o[3 - e] < q0[2 + e] + .3 and o[5 - e] > q0[4 + e] - .3 for j, o in enumerate(quads) if j != i)
                  for q in slit(tree, a, t, n, L, q0, e, quads)]
        if sum((q[4] + q[5] - q[2] - q[3]) / 2 * (q[1] - q[0]) for q in quads) < .15:
            continue
        walls.append((a, t, n, quads, backs, L, len(tris)))
        # From here on this wall is there: the next edges are looked at with it.
        for s0, s1, b0, b1, t0, t1 in quads:
            at = len(verts)
            corners = [a + t * s + UP * y - n * INSET for s, y in ((s0, b0), (s1, b1), (s1, t1), (s0, t0))]
            if (corners[1] - corners[0]).cross(corners[2] - corners[0]).dot(n) < 0:
                corners = corners[::-1]
            verts += [tuple(p) for p in corners]
            tris += [(at, at + 1, at + 2), (at, at + 2, at + 3)]
            owner += [None, None]
            solid += [True, True]
        tree = bvh()
    # A wall that a later one hides was not needed after all: taken out again, the smallest first.
    def named(k, places):
        a, t, _, quads, *_ = walls[k]
        m = a + t * (min(q[0] for q in quads) + max(q[1] for q in quads)) / 2
        return any(math.hypot(m.x + ox - x, m.z + oz - z) < .35 for x, z in places)

    gone = {k for k in range(len(walls)) if named(k, NOT)}
    # First the short ones that meet nothing at one of their ends: no wall but a post under the eaves. Two at a corner
    # hold each other; one that loses its neighbour goes too.
    more = True
    while more:
        more = False
        for k, (a, t, n, quads, _, _, _) in enumerate(walls):
            lo, hi = min(quads, key=lambda q: q[0]), max(quads, key=lambda q: q[1])
            if k in gone or hi[1] - lo[0] >= POST or named(k, KEEP):
                continue
            with_ = bvh(gone | {k} | {j for j, w in enumerate(walls) if w[2].dot(n) < -.99})  # not its own back
            if not all(meets(with_, a + t * s - n * INSET, q) for s, q in ((lo[0], lo), (hi[1], hi))):
                gone.add(k)
                more = True
    for k in sorted(set(range(len(walls))) - gone, key=lambda k: sum((q[4] + q[5] - q[2] - q[3]) * (q[1] - q[0]) for q in walls[k][3])):
        a, t, n, _, _, L, _ = walls[k]
        cols, open_, _ = gaps(bvh(gone | {k}), a, t, n, L)
        if sum(len(ys) for ys in open_.values()) * STEP * L / cols < .15:
            gone.add(k)
    walls = [w for k, w in enumerate(walls) if k not in gone]
    area = 0
    for a, t, n, quads, backs, _, _ in walls:
        # The wall whose back showed most lends its brick; a roof or a frame never does.
        mats = g.doc["materials"]

        def prim(o):
            return g.doc["meshes"][o[0]]["primitives"][o[1]]

        def is_wall(o):
            m = mats[prim(o)["material"]]
            return m.get("extras", {}).get("texture") not in (None, "roof_tiles") and "roof" not in m["name"]
        votes = Counter()
        for i, k in backs.items():
            if owner[i] and is_wall(owner[i]):
                votes[owner[i][:2]] += k
        if not votes:  # only a roof's underside showed: the house's main wall
            for o in owner:
                if o and is_wall(o):
                    votes[o[:2]] += 1
        who = votes.most_common(1)[0][0]
        like = next((owner[i] for i, _ in backs.most_common() if owner[i] and owner[i][:2] == who), None) or next(o for o in owner if o and o[:2] == who)
        p = prim(like)
        at = p["attributes"]
        pos, uv = g.read(at["POSITION"]), g.read(at["TEXCOORD_0"]) if "TEXCOORD_0" in at else None
        colour = g.read(at["COLOR_0"])[like[2][0]] if "COLOR_0" in at else None
        scale = (1, 1)
        if uv is not None:  # how large this wall draws its brick: along and up
            i, j, k = like[2]
            d1, d2 = [Vector(map(float, pos[q] - pos[i])) for q in (j, k)]
            face = d1.cross(d2).normalized()
            if abs(face.y) < .5:
                along = UP.cross(face).normalized()
                m = np.array([[d1.dot(along), d1.y], [d2.dot(along), d2.y]])
                if abs(np.linalg.det(m)) > 1e-6:
                    su, sv = np.linalg.solve(m, np.array([uv[j] - uv[i], uv[k] - uv[i]], float)).T
                    scale = (float(np.hypot(*su)), float(np.hypot(*sv)))
        side = UP.cross(n).normalized()
        for s0, s1, b0, b1, t0, t1 in quads:
            area += (t0 + t1 - b0 - b1) / 2 * (s1 - s0)
            corners = [a + t * s + UP * y - n * INSET for s, y in ((s0, b0), (s1, b1), (s1, t1), (s0, t0))]
            if (corners[1] - corners[0]).cross(corners[2] - corners[0]).dot(n) < 0:
                corners = corners[::-1]
            first = g.count(at["POSITION"])
            g.append(at["POSITION"], corners)
            g.append(at["NORMAL"], [tuple(n)] * 4)
            if uv is not None:
                g.append(at["TEXCOORD_0"], [(q.dot(side) * scale[0], 1 - q.y * scale[1]) for q in corners])
            if colour is not None:
                g.append(at["COLOR_0"], [colour] * 4)
            assert set(at) <= {"POSITION", "NORMAL", "TEXCOORD_0", "COLOR_0"}
            g.append(p["indices"], [first, first + 1, first + 2, first, first + 2, first + 3])
    if walls:
        print(f"{path.stem}: {len(walls)} walls closed, {area:.1f} m2, {sum(len(w[3]) for w in walls) * 2} triangles"
              + "".join(f"\n    middle x {a.x + t.x * (q[0][0] + q[-1][1]) / 2 + ox:.1f} z {a.z + t.z * (q[0][0] + q[-1][1]) / 2 + oz:.1f}, facing {n.x:.2f} {n.z:.2f}, "
                        f"{max(k[1] for k in q) - min(k[0] for k in q):.1f} m long, {min(k[2] for k in q):.1f} to {max(max(k[4:]) for k in q):.1f} m up" for a, t, n, q, *_ in walls))
        if not LOOK:
            g.save()
    return len(walls)


def faces_back(tree, q, n):
    """Whether anything within 40 cm of q, before or behind, faces the other way than n."""
    at = -.4
    while at < .4:
        hit = tree.ray_cast(q + n * at, n, .4 - at)
        if hit[0] is None:
            return False
        if hit[1].dot(n) < -.5:
            return True
        at += hit[3] + .002
    return False


def tops(path):
    """The backs of walls standing free above the roof, and the feet of hanging chimneys. How many of both."""
    g = Glb(path)
    meshes, verts, tris, owner = [], [], [], []
    for node in g.doc["nodes"]:
        if "mesh" not in node:
            continue
        assert not {"translation", "rotation", "scale", "matrix"} & set(node)
        for p in g.doc["meshes"][node["mesh"]]["primitives"]:
            m = g.doc["materials"][p["material"]]
            at = len(verts)
            verts += [tuple(map(float, q)) for q in g.read(p["attributes"]["POSITION"])]
            wall = m.get("extras", {}).get("texture") not in (None, "roof_tiles") and "roof" not in m["name"]
            idx = g.read(p["indices"]).reshape(-1, 3)
            for t in idx:
                tris.append(tuple(int(k) + at for k in t))
                owner.append((p, tuple(int(k) for k in t)) if wall else None)
            if wall:
                meshes.append((p, at, idx))
    tree = BVHTree.FromPolygons(verts, tris, epsilon=1e-6)
    feet = 0
    for p, at, idx in meshes:
        pos, uv = g.read(p["attributes"]["POSITION"]), g.read(p["attributes"]["TEXCOORD_0"]) if "TEXCOORD_0" in p["attributes"] else None
        root = {}

        def find(k):
            while root.setdefault(k, k) != k:
                root[k] = root[root[k]]
                k = root[k]
            return k
        spot = [tuple(round(float(c), 3) for c in q) for q in pos]
        for t in idx:
            for k in t[1:]:
                root[find(spot[k])] = find(spot[t[0]])
        parts = {}
        for ti, t in enumerate(idx):
            parts.setdefault(find(spot[t[0]]), []).append(t)
        for part in parts.values():
            rows = sorted({int(k) for t in part for k in t})
            box = pos[rows]
            lo, hi = box.min(0), box.max(0)
            if lo[1] < 2 or not .3 < hi[1] - lo[1] < 5 or max(hi[0] - lo[0], hi[2] - lo[2]) > 1.9 or min(hi[0] - lo[0], hi[2] - lo[2]) < .25:
                continue
            mid = (lo + hi) / 2
            low = [k for k in rows if pos[k][1] < lo[1] + .02]
            gap = 0
            for k in low:
                q = Vector((float(pos[k][0] * .97 + mid[0] * .03), float(lo[1]) + .01, float(pos[k][2] * .97 + mid[2] * .03)))
                over = tree.ray_cast(q, UP, .9 * float(hi[1] - lo[1]))
                under = tree.ray_cast(q, -UP, 2.5)
                if over[0] is None and under[0] is not None and under[1].y > .1:
                    gap = max(gap, under[3])
            if gap < .04:
                continue
            feet += 1
            print(f"    {path.stem}: a chimney hangs {gap:.2f} m, at {mid[0]:.1f} {lo[1]:.1f} {mid[2]:.1f}")
            for k in low:
                if uv is not None:  # its brick goes on at the same size
                    same = [j for j in rows if j != k and abs(pos[j][0] - pos[k][0]) < .01 and abs(pos[j][2] - pos[k][2]) < .01 and pos[j][1] > pos[k][1] + .05
                            and any(k in t and j in t for t in part)]
                    if same:
                        j = same[0]
                        g.change(p["attributes"]["TEXCOORD_0"], k, uv[k] - (uv[j] - uv[k]) / (pos[j][1] - pos[k][1]) * (gap + .12))
                g.change(p["attributes"]["POSITION"], k, pos[k] - np.array([0, gap + .12, 0], np.float32))
    backs = 0

    def free(q, n):
        """In the open behind at q: no roof over the place 45 cm behind it, and nothing faces the other way right here."""
        return (q.y > 1.5 and tree.ray_cast(q - n * .03, -n, .42)[0] is None and tree.ray_cast(q - n * .45, UP, 60)[0] is None
                and not faces_back(tree, q, n))

    for i, t in enumerate(tris):
        if path.stem not in BACKS or not owner[i] or not upright(verts, t):
            continue
        a, b, c = (Vector(verts[k]) for k in t)
        n = (b - a).cross(c - a).normalized()
        whole, todo = [], [((1, 0, 0), (0, 1, 0), (0, 0, 1))]
        while todo:  # the part above the roof only: a triangle partly free is cut in four, down to 20 cm
            w = todo.pop()
            pts = [a * u + b * v + c * x for u, v, x in w]
            mid = (pts[0] + pts[1] + pts[2]) / 3
            seen = [free(q * .92 + mid * .08, n) for q in pts] + [free(mid, n)]
            if all(seen):
                whole.append(w)
            elif max((pts[k] - pts[k - 1]).length for k in range(3)) > (.2 if any(seen) else 1.2):
                h = [tuple((x + y) / 2 for x, y in zip(w[k], w[(k + 1) % 3])) for k in range(3)]
                todo += [(w[0], h[0], h[2]), (h[0], w[1], h[1]), (h[2], h[1], w[2]), (h[0], h[1], h[2])]
        p, rows = owner[i]
        at = p["attributes"]
        for w in whole:
            backs += 1
            first = g.count(at["POSITION"])
            for name, k in at.items():
                old = np.array(w, np.float64) @ g.read(k)[list(rows)].astype(np.float64)
                g.append(k, -old if name == "NORMAL" else old - np.array(n) * .004 if name == "POSITION" else old)
            g.append(p["indices"], [first, first + 2, first + 1])
    if backs:
        print(f"    {path.stem}: {backs} triangles got their back")
    if (backs or feet) and not LOOK:
        g.save()
    return backs + feet


if TOPS:
    n = [tops(p) for p in sorted(MODELS.glob("vh_*.glb")) if not ONLY or p.stem in ONLY]
    print(f"{sum(1 for k in n if k)} of {len(n)} houses finished at the top")
    sys.exit()
done = [close(p) for p in sorted(MODELS.glob("vh_*.glb")) if not ONLY or p.stem in ONLY]
print(f"{sum(done)} walls in {sum(1 for d in done if d)} of {len(done)} houses{' (only looked)' if LOOK else ''}")
