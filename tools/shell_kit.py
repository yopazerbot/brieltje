"""The outside of a hand-made house, for every such house's own tool (tools/friends_house.py, tools/molenhoek_home.py): the
game's ground, the house's frame, walls with openings and one run of brick round them, boxes, rods, paving, the model file
with its materials by name, and the shell the page reads (world/walkIn.ts).

  frame = Frame(A, T, N, FT)                      # the house's frame: u along the front, v into the house, y over the floor
  class House(Home):
      def opening(self, wall, o, ...): ...         # how its windows and doors look
  h = House(MESHES, frame, feet=[(0, 0), ...])
  h.wall("front", (0, 0), (LEN, 0), (0, -1), TOP, openings)
  h.export("name", OUT, extras)
  shell_file(SHELL_OUT, "name", frame, h, ...)

A world point is A + u T + v N; the shell file uses world/walkIn.ts's frame: x = -u, z = v, turned by `a` round `o` = A.
Runs in Blender (bpy). The mesh names are those of world/villageHouses.ts (snow, wet ground and glass know them).
"""
import json
import math
import sys
from collections import defaultdict
from pathlib import Path

import bpy
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
from light_places import lay, light_places  # noqa: E402

VILLAGE = json.loads((ROOT / "web/src/data/village.json").read_text(encoding="utf-8"))
SIZES = json.loads((ROOT / "web/public/textures/sizes.json").read_text(encoding="utf-8"))
GROUND = json.loads((ROOT / "web/src/data/house_shell.json").read_text(encoding="utf-8"))["ground"]  # the game's flat ground (-0.1)

# Bricks standing on end lie this many tiles of the brick's picture along it, half ones twice as far (world/laidBrick.ts). A
# whole number of the phones' brick's repeats too (nb_brick), so there they stand on end as well.
ON_END = 66

# --- the ground: the same centimetre grid and triangle diagonal as shared/terrain.mjs --------------------------------
GRID = json.loads((ROOT / "web/shared/terrain.json").read_text(encoding="utf-8"))
_DIGITS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"
_H = []
_at = 0
for _j in range(GRID["nz"]):
    for _i in range(GRID["nx"]):
        if GRID["d"][_at] == "~":
            _r = sum(_DIGITS.index(GRID["d"][_at + k]) << (6 * (3 - k)) for k in (1, 2, 3)) - (1 << 17)
            _at += 4
        else:
            _r = _DIGITS.index(GRID["d"][_at]) - 32
            _at += 1
        _n, _nx = len(_H), GRID["nx"]
        _g = _H[_n - 1] + _H[_n - _nx] - _H[_n - _nx - 1] if _i and _j else _H[_n - 1] if _i else _H[_n - _nx] if _j else 0
        _H.append(_g + _r)


def terrain(x, z):
    gx = max(0, min((x - GRID["x0"]) / GRID["step"], GRID["nx"] - 1.000001))
    gz = max(0, min((z - GRID["z0"]) / GRID["step"], GRID["nz"] - 1.000001))
    i, j = int(gx), int(gz)
    u, v = gx - i, gz - j
    n, nx = j * GRID["nx"] + i, GRID["nx"]
    a, b = _H[n], _H[n + nx + 1]
    return (a + u * (_H[n + 1] - a) + v * (b - _H[n + 1]) if u >= v else a + v * (_H[n + nx] - a) + u * (b - _H[n + nx])) / 100


class Frame:
    """A house's own frame. A: the front's left end seen from the street; T along the front, N into the house (both of length
    one); floor: its ground floor in the relief's heights."""

    def __init__(self, A, T, N, floor):
        self.A, self.T, self.N, self.FT = Vector(A), Vector(T), Vector(N), floor
        self.F = floor + GROUND  # the same in the game's heights
        self.Z0 = floor - terrain(*self.A)  # the model's heights are over the ground at its origin A

    def world(self, u, v):
        return self.A + self.T * u + self.N * v

    def g(self, u, v):
        """The relief at (u, v), over the floor."""
        return terrain(*self.world(u, v)) - self.FT

    def wpt(self, u, v, nd=3):
        p = self.world(u, v)
        return [round(p.x, nd), round(p.y, nd)]


def shell_pt(u, v, nd=3):
    """walkIn.ts's frame: x = -u, z = v."""
    return [round(-u + 0.0, nd), round(v + 0.0, nd)]


# --- geometry helpers ------------------------------------------------------------------------------------------------
def linear(hexcolor):
    h = hexcolor.lstrip("#")
    out = []
    for k in (0, 2, 4):
        c = int(h[k:k + 2], 16) / 255
        out.append(c / 12.92 if c <= .04045 else ((c + .055) / 1.055) ** 2.4)
    return tuple(out)


def newell(pts):
    n = [0.0, 0.0, 0.0]
    for i, a in enumerate(pts):
        b = pts[(i + 1) % len(pts)]
        n[0] += (a[1] - b[1]) * (a[2] + b[2])
        n[1] += (a[2] - b[2]) * (a[0] + b[0])
        n[2] += (a[0] - b[0]) * (a[1] + b[1])
    return n


def clip_half(poly, f):
    """The part of a polygon (2D points) where f(p) >= 0, f linear."""
    out = []
    for i, a in enumerate(poly):
        b = poly[(i + 1) % len(poly)]
        fa, fb = f(a), f(b)
        if fa >= 0:
            out.append(a)
        if (fa >= 0) != (fb >= 0):
            t = fa / (fa - fb)
            out.append((a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t))
    return out


def area(poly):
    return sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(poly, poly[1:] + poly[:1])) / 2


def profile(points):
    """A piecewise linear function of s through (s, y) points (constant beyond the ends)."""
    if isinstance(points, (int, float)):
        return lambda s: points, []
    pts = sorted(points)

    def f(s):
        if s <= pts[0][0]:
            return pts[0][1]
        for (s0, y0), (s1, y1) in zip(pts, pts[1:]):
            if s <= s1:
                return y0 if s1 - s0 < 1e-9 else y0 + (y1 - y0) * (s - s0) / (s1 - s0)
        return pts[-1][1]
    return f, [s for s, _ in pts]


def offset(ring, d):
    """A ring's corners moved d to the right of each edge (inwards for a ring clockwise in (u, v)), mitred."""
    out = []
    for i, p in enumerate(ring):
        a, b = Vector(ring[i - 1]), Vector(ring[(i + 1) % len(ring)])
        t0, t1 = (Vector(p) - a).normalized(), (b - Vector(p)).normalized()
        n0, n1 = Vector((t0.y, -t0.x)), Vector((t1.y, -t1.x))
        q = Vector(p) + (n0 + n1) * (d / (1 + n0.dot(n1)))
        out.append((q.x, q.y))
    return out


class Home:
    """The outside of a house as lists of faces, a mesh a material. meshes: name to {texture, tint, normalScale, phone, shades,
    matte, tiles, laid, worn, rough, metal, alpha, turn, shut}; feet: (u, v) points at its walls (they go into the ground there); joint: the
    height a course of brick starts at; bond: its brick's (web/src/data/moulded_bond.json), where some stand on end. A house's
    own tool says in `opening` how its windows and doors look."""

    def __init__(self, meshes, frame, feet, joint=0.0, bond=None):
        self.meshes, self.frame, self.joint, self.bond = meshes, frame, joint, bond
        self.faces = defaultdict(list)
        self.blocks = []
        self.walls = []
        self.openings = []
        self.run = 0.0  # metres of wall so far
        self.panes = []
        self.doors = []
        self.foot = min(frame.g(u, v) for u, v in feet) - .35

    def vertex(self, p):
        w = self.frame.T * p[0] + self.frame.N * p[1]
        return (w.x, -w.y, p[2] + self.frame.Z0)

    def way(self, n):
        w = self.frame.T * n[0] + self.frame.N * n[1]
        return Vector((w.x, -w.y, n[2])).normalized()

    # --- faces -----------------------------------------------------------------------------------------------------
    def poly(self, mesh, pts, facing=None, color=None, uv=None, normals=None):
        """A flat face. `uv`: its texture places in metres (else from the face's own axes); `normals`: a corner each, where it is part of a round shape."""
        if len(pts) < 3:
            return
        n = newell(pts)
        if n[0] ** 2 + n[1] ** 2 + n[2] ** 2 < 1e-10:
            return
        if facing is not None and n[0] * facing[0] + n[1] * facing[1] + n[2] * facing[2] < 0:
            pts = pts[::-1]
            uv, normals = uv and uv[::-1], normals and normals[::-1]
        self.faces[mesh].append(([tuple(p) for p in pts], color, uv, normals))

    def box(self, mesh, u0, u1, d0, d1, y0, y1, color=None, bottom=False):
        self.prism(mesh, [(u0, d0), (u1, d0), (u1, d1), (u0, d1)], y0, y1, color, bottom=bottom)

    def prism(self, mesh, ring, y0, y1, color=None, top=True, bottom=False):
        ring = list(ring)
        if area(ring) < 0:
            ring.reverse()
        for i, a in enumerate(ring):
            b = ring[(i + 1) % len(ring)]
            self.poly(mesh, [(a[0], a[1], y0), (b[0], b[1], y0), (b[0], b[1], y1), (a[0], a[1], y1)], (b[1] - a[1], -(b[0] - a[0]), 0), color)
        if top:
            self.poly(mesh, [(u, d, y1) for u, d in ring], (0, 0, 1), color)
        if bottom:
            self.poly(mesh, [(u, d, y0) for u, d in ring], (0, 0, -1), color)

    def seg(self, mesh, a, b, width, y0, y1, color=None):
        t = Vector((b[0] - a[0], b[1] - a[1])).normalized()
        n = Vector((t.y, -t.x)) * (width / 2)
        self.prism(mesh, [(a[0] + n.x, a[1] + n.y), (b[0] + n.x, b[1] + n.y), (b[0] - n.x, b[1] - n.y), (a[0] - n.x, a[1] - n.y)], y0, y1, color)

    def rod(self, mesh, a, b, r, sides=6, color=None, caps=True):
        a, b = Vector(a), Vector(b)
        axis = (b - a).normalized()
        u = axis.cross(Vector((0, 0, 1)))
        if u.length < .01:
            u = axis.cross(Vector((1, 0, 0)))
        u.normalize()
        v = axis.cross(u)
        ring = lambda c: [c + r * (math.cos(i * math.tau / sides) * u + math.sin(i * math.tau / sides) * v) for i in range(sides)]
        ra, rb = ring(a), ring(b)
        for i in range(sides):
            j = (i + 1) % sides
            self.poly(mesh, [ra[i], ra[j], rb[j], rb[i]], (ra[i] + ra[j]) / 2 - a, color)
        if caps:
            self.poly(mesh, ra, -axis, color)
            self.poly(mesh, rb, axis, color)

    def tube(self, mesh, u, v, r, y0, y1, sides=20, color=None):
        """An upright round column with smooth sides (no ends)."""
        way = [(math.cos(i * math.tau / sides), math.sin(i * math.tau / sides)) for i in range(sides + 1)]
        for a, b in zip(way, way[1:]):
            self.poly(mesh, [(u + r * a[0], v + r * a[1], y0), (u + r * b[0], v + r * b[1], y0), (u + r * b[0], v + r * b[1], y1), (u + r * a[0], v + r * a[1], y1)],
                      (a[0] + b[0], a[1] + b[1], 0), color, normals=[(*a, 0), (*b, 0), (*b, 0), (*a, 0)])

    # --- walls -----------------------------------------------------------------------------------------------------
    def on_end(self, along, up, bricks=1):
        """The texture place in a row of bricks standing on end: `along` it in metres, `up` it from 0 to 1; bricks: 1 whole ones, 2 half ones."""
        tile = self.bond["tile"]
        return (ON_END * bricks * tile + up * 2 * tile / self.bond["slots"] / bricks, along)

    def wall(self, name, a, b, out, top, openings=(), bottom=None, mesh="vh_brick", color=None, run=None, rows=()):
        """The outer face of a wall on the plan line a to b, facing `out`, cut round its openings. `top`, `bottom`:
        metres over the floor, or (s, y) points along it (s from a). run: where the length of its brick starts and which way it
        goes (1 or -1), so that it runs on from the wall round the corner (else on from the last wall). rows: bricks standing on end,
        flush in the wall, as (s0, s1, y0, y1, 1 for whole ones or 2 for half ones)."""
        a, b = Vector(a), Vector(b)
        L = (b - a).length
        t = (b - a) / L
        n = Vector((t.y, -t.x))
        if n.dot(Vector(out)) < 0:
            n = -n
        N3, T3 = (n.x, n.y, 0), (t.x, t.y, 0)
        W = lambda s, y, dep=0.0: (a.x + t.x * s - n.x * dep, a.y + t.y * s - n.y * dep, y)
        # The brick runs on round the house's corners and into its reveals: one length along all walls, counted against
        # the way they go (from outside that is to the right), the courses from one height.
        if run is None:
            run0 = self.run
            self.run += L
            along = lambda s: -(run0 + s)
        else:
            along = lambda s: run[0] + run[1] * s
        U = lambda s, y: (along(s), y - self.joint)
        topf, tops = profile(top)
        botf, bots = profile(self.foot if bottom is None else bottom)
        holes = [(o.s - o.w / 2, o.s + o.w / 2, o.y, o.y + o.h + getattr(o, "arch", 0) + getattr(o, "over", 0)) for o in openings] + [r[:4] for r in rows]
        xs = sorted({0.0, L, *[s for s in tops + bots if 0 < s < L], *[x for h in holes for x in h[:2] if 0 < x < L]})
        ys = sorted({y for h in holes for y in h[2:]})
        for x0, x1 in zip(xs, xs[1:]):
            if x1 - x0 < 1e-6:
                continue
            xm = (x0 + x1) / 2
            lo, hi = botf(xm), topf(xm)
            if hi <= lo + 1e-6:
                continue
            cuts = [lo] + [y for y in ys if lo < y < hi] + [hi]
            for y0, y1 in zip(cuts, cuts[1:]):
                ym = (y0 + y1) / 2
                if any(h[0] <= xm <= h[1] and h[2] <= ym <= h[3] for h in holes):
                    continue
                first, last = y0 == cuts[0], y1 == cuts[-1]
                rect = [(x0, y0 if not first else min(y0, botf(x0), botf(x1)) - 1), (x1, y0 if not first else min(y0, botf(x0), botf(x1)) - 1),
                        (x1, y1 if not last else max(y1, topf(x0), topf(x1)) + 1), (x0, y1 if not last else max(y1, topf(x0), topf(x1)) + 1)]
                if first:
                    ya, yb = botf(x0), botf(x1)
                    rect = clip_half(rect, lambda p: p[1] - (ya + (yb - ya) * (p[0] - x0) / (x1 - x0)))
                if last:
                    ya, yb = topf(x0), topf(x1)
                    rect = clip_half(rect, lambda p: (ya + (yb - ya) * (p[0] - x0) / (x1 - x0)) - p[1])
                if not first:
                    rect = clip_half(rect, lambda p: p[1] - y0)
                if not last:
                    rect = clip_half(rect, lambda p: y1 - p[1])
                if len(rect) >= 3 and abs(area(rect)) > 1e-5:
                    self.poly(mesh, [W(x, y) for x, y in rect], N3, color, uv=[U(x, y) for x, y in rect])
        for s0, s1, y0, y1, bricks in rows:  # cut where the wall round them is
            at = [s0, *[x for x in xs if s0 + 1e-6 < x < s1 - 1e-6], s1]
            for p, q in zip(at, at[1:]):
                self.poly(mesh, [W(p, y0), W(q, y0), W(q, y1), W(p, y1)], N3, color,
                          uv=[self.on_end(along(p), 0, bricks), self.on_end(along(q), 0, bricks), self.on_end(along(q), 1, bricks), self.on_end(along(p), 1, bricks)])
        self.walls.append({"name": name, "a": [round(a.x, 3), round(a.y, 3)], "b": [round(b.x, 3), round(b.y, 3)], "out": [round(n.x, 3), round(n.y, 3)]})
        for o in openings:
            self.opening(name, o, a, t, n, W, N3, T3, mesh, color, U)

    def wbox(self, W, N3, T3, mesh, s0, s1, y0, y1, d0, d1, color=None, back=False, butts=""):
        """A box in a wall's own measures: s along it, y up, d into it (negative: in front of it). butts: where its ends run into
        something and are not drawn: "s" along the wall, "y" up and down."""
        inn = (-N3[0], -N3[1], 0)
        self.poly(mesh, [W(s0, y0, d0), W(s1, y0, d0), W(s1, y1, d0), W(s0, y1, d0)], N3, color)
        if back:
            self.poly(mesh, [W(s0, y0, d1), W(s1, y0, d1), W(s1, y1, d1), W(s0, y1, d1)], inn, color)
        if "y" not in butts:
            self.poly(mesh, [W(s0, y1, d0), W(s1, y1, d0), W(s1, y1, d1), W(s0, y1, d1)], (0, 0, 1), color)
            self.poly(mesh, [W(s0, y0, d0), W(s1, y0, d0), W(s1, y0, d1), W(s0, y0, d1)], (0, 0, -1), color)
        if "s" not in butts:
            self.poly(mesh, [W(s0, y0, d0), W(s0, y1, d0), W(s0, y1, d1), W(s0, y0, d1)], (-T3[0], -T3[1], 0), color)
            self.poly(mesh, [W(s1, y0, d0), W(s1, y1, d0), W(s1, y1, d1), W(s1, y0, d1)], T3, color)

    def opening(self, wall, o, a, t, n, W, N3, T3, mesh, color, U):
        """What fills an opening `o` of the wall: a house's own. W(s, y, d): a point s along the wall, y up, d into it; N3, T3: the
        way out and along it; U(s, y): its place in the brick's texture."""
        raise NotImplementedError

    # --- the plot --------------------------------------------------------------------------------------------------
    def surface(self, mesh, ring, height, cell=.5, color=None, place=None):
        """A surface over a plan ring at height(u, v), in cells (clipped to the ring). place(u, v): its texture place (else along the house)."""
        us, vs = [p[0] for p in ring], [p[1] for p in ring]
        u0, v0 = math.floor(min(us) / cell) * cell, math.floor(min(vs) / cell) * cell
        for i in range(int(math.ceil((max(us) - u0) / cell)) + 1):
            for j in range(int(math.ceil((max(vs) - v0) / cell)) + 1):
                a, b = u0 + i * cell, v0 + j * cell
                poly = list(ring)
                for f in (lambda p: p[0] - a, lambda p: a + cell - p[0], lambda p: p[1] - b, lambda p: b + cell - p[1]):
                    poly = clip_half(poly, f) if poly else poly
                if len(poly) >= 3 and abs(area(poly)) > 1e-4:
                    self.poly(mesh, [(u, v, height(u, v)) for u, v in poly], (0, 0, 1), color, uv=place and [place(u, v) for u, v in poly])

    def edge_faces(self, mesh, a, b, height, out, color=None, step=.5):
        """A face down from height(u, v) to below the ground along a to b, where the surface stands over the ground."""
        a, b = Vector(a), Vector(b)
        L = (b - a).length
        k = max(1, math.ceil(L / step))
        for i in range(k):
            p, q = a + (b - a) * (i / k), a + (b - a) * ((i + 1) / k)
            hp, hq = height(*p), height(*q)
            gp, gq = self.frame.g(*p) - .12, self.frame.g(*q) - .12
            if hp - gp < .13 and hq - gq < .13:
                continue
            self.poly(mesh, [(p.x, p.y, hp), (q.x, q.y, hq), (q.x, q.y, min(gq, hq - .05)), (p.x, p.y, min(gp, hp - .05))], (out[0], out[1], 0), color)

    def block(self, m, ring, y0, y1):
        """Something drawn here that stops a player, heights over the floor: in the model's `blocks` (over its origin's ground)."""
        self.blocks.append({"m": m, "p": [[self.frame.wpt(u, v) for u, v in ring]], "y0": round(y0 + self.frame.Z0, 3), "y1": round(y1 + self.frame.Z0, 3)})

    # --- out -------------------------------------------------------------------------------------------------------
    def export(self, name, out, extras, lit=None, size=(1024, 512), ground=("vh_paving", "vh_soil", "vh_gravel", "vh_slabs"), unlit=None):
        """Writes the model `out`. lit: the meshes with a place in the evening light's picture, to the metres a texel (tools/light_places.py)."""
        A, T = self.frame.A, self.frame.T
        places = light_places(self.faces, lit, size, ground, unlit) if lit else {}
        bpy.ops.wm.read_factory_settings(use_empty=True)
        root = bpy.data.objects.new(name, None)
        bpy.context.collection.objects.link(root)
        root["origin"] = [round(A.x, 4), round(A.y, 4)]
        for k, v in extras.items():
            root[k] = v
        triangles = 0
        report = []
        for part in sorted(self.faces):
            polygons = self.faces[part]
            spec = self.meshes[part]
            texture, tint = spec.get("texture"), spec.get("tint", "#ffffff")
            mat = bpy.data.materials.new(part)
            rgb = linear(tint)
            mat.diffuse_color = (*rgb, 1)
            mat.use_nodes = True
            shader = mat.node_tree.nodes.get("Principled BSDF")
            shader.inputs["Base Color"].default_value = (*rgb, 1)
            shader.inputs["Roughness"].default_value = spec.get("rough", .88)
            shader.inputs["Metallic"].default_value = spec.get("metal", 0)
            if "alpha" in spec:  # see-through glass
                shader.inputs["Alpha"].default_value = spec["alpha"]
                mat.diffuse_color = (*rgb, spec["alpha"])
                mat.surface_render_method = "BLENDED"
            if spec.get("shut"):
                mat["shut"] = 1  # world/walkIn.ts shows it only from afar
            if texture:
                mat["texture"], mat["tint"] = texture, tint
                for key in ("normalScale", "phone", "shades", "matte", "tiles", "laid"):
                    if key in spec:
                        mat[key] = spec[key]
                if "worn" in spec:  # places and lines, as text (world/wornGravel.ts)
                    mat["worn"] = json.dumps(spec["worn"], separators=(",", ":"))
            mesh = bpy.data.meshes.new(part)
            verts, idx = [], []
            for pts, *_ in polygons:
                idx.append(list(range(len(verts), len(verts) + len(pts))))
                verts.extend(self.vertex(p) for p in pts)
            mesh.from_pydata(verts, [], idx)
            mesh.update()
            mesh.materials.append(mat)
            if texture:
                uv = mesh.uv_layers.new(name="UVMap")
                assert texture in SIZES
                for poly, (_, _, own, _) in zip(mesh.polygons, polygons):
                    if own:
                        for k, q in zip(poly.loop_indices, own):
                            uv.data[k].uv = (round(q[0], 4), round(q[1], 4))
                        continue
                    nrm = poly.normal
                    u = Vector((T.x, -T.y, 0)) if abs(nrm.z) > .97 else Vector((0, 0, 1)).cross(nrm).normalized()  # lying faces along the house
                    v = nrm.cross(u)
                    for k in poly.loop_indices:
                        p = mesh.vertices[mesh.loops[k].vertex_index].co
                        uv.data[k].uv = (round(p.dot(v), 4), round(p.dot(u), 4)) if spec.get("turn") else (round(p.dot(u), 4), round(p.dot(v), 4))
            if part in places:  # a second layer: where each corner lies in the evening light's picture
                lay(mesh, places[part])
            if (not texture or spec.get("shades")) and any(c for _, c, *_ in polygons):
                colors = mesh.color_attributes.new(name="Color", type="FLOAT_COLOR", domain="CORNER")
                node = mat.node_tree.nodes.new("ShaderNodeVertexColor")
                node.layer_name = "Color"
                mat.node_tree.links.new(node.outputs["Color"], shader.inputs["Base Color"])
                for poly, (_, c, *_) in zip(mesh.polygons, polygons):
                    col = (*linear(c or ("#ffffff" if texture else tint)), 1)
                    for k in poly.loop_indices:
                        colors.data[k].color = col
            if any(q[3] for q in polygons):  # round shapes: their corners' own normals, the flat faces' elsewhere
                own = []
                for poly, (*_, ns) in zip(mesh.polygons, polygons):
                    for i in range(len(poly.loop_indices)):
                        own.append(tuple(self.way(ns[i])) if ns else tuple(poly.normal))
                mesh.normals_split_custom_set(own)
            obj = bpy.data.objects.new(part, mesh)
            bpy.context.collection.objects.link(obj)
            obj.parent = root
            mesh.calc_loop_triangles()
            triangles += len(mesh.loop_triangles)
            report.append(f"{part} {len(mesh.loop_triangles)}")
        out.parent.mkdir(parents=True, exist_ok=True)
        bpy.ops.export_scene.gltf(filepath=str(out), export_format="GLB", export_extras=True, export_yup=True,
                                  export_vertex_color="MATERIAL", export_cameras=False, export_lights=False)
        print(f"{name}: {triangles} triangles, {len(self.faces)} meshes, {out.stat().st_size} bytes; " + ", ".join(report))


def shell_file(path, key, frame, home, centre, outline, first, plot, solids):
    """The public shell the page reads: the frame, the outside doors, the panes, the plot and the house as lumps."""
    # walkIn.ts's x axis is (cos a, -sin a), its z axis (sin a, cos a): x = -u along -T, z = v along N.
    a = math.atan2(frame.T.y, -frame.T.x)
    panes = [{"p": [[shell_pt(*q) for q in p["p"][0]]], "y0": p["y0"], "y1": p["y1"]} for p in home.panes]
    shell = {
        "key": key,
        "frame": {"o": [round(frame.A.x, 3), round(frame.A.y, 3)], "a": round(a, 6), "floor": round(frame.F, 3)},
        "centre": [round(centre.x, 3), round(centre.y, 3)],
        "outline": outline,
        "levels": [{"id": "gf", "name": "Ground floor", "floor": 0}, {"id": "f1", "name": "1st floor", "floor": first}],
        "doors": home.doors,
        "panes": panes,
        "groundCuts": {"cells": [], "tris": []},  # the house's own surfaces lie over the relief: nothing is cut out
        "plot": plot,
        "solids": solids,
    }
    # Check the frame: walkIn.ts's toWorld([x, z]) = o + x (cos a, -sin a) + z (sin a, cos a) must give world(u, v).
    ca, sa = math.cos(a), math.sin(a)
    for u, v in ((0, 0), (20, 0), (0, 10), (8, 5)):
        x, z = -u, v
        p = (frame.A.x + x * ca + z * sa, frame.A.y - x * sa + z * ca)
        assert (Vector(p) - frame.world(u, v)).length < 1e-3, "the shell's frame does not match"  # mathutils keeps 32-bit floats: a millimetre
    path.write_text(json.dumps(shell, separators=(",", ":")) + "\n", encoding="utf-8", newline="\n")
    print(f"shell: {len(home.doors)} doors, {len(panes)} panes, {len(solids)} solids")
