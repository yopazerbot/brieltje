"""A car's body as one smooth shape given by a formula (a distance-like field, negative inside), for Blender 5.

tools/traffic_cars.py describes each body as a few simple surfaces (the sides, the bonnet, the nose, the roof, the
windscreen), each a smooth function, joined with soft edges. This module turns such a field into meshes:

- `Field.mesh(off)`: the body `off` metres under its surface (minus: over it), every point put exactly on it;
- `Field.normal(points)`: the true direction of the surface, for shading: however few triangles are left, the
  reflections run as smoothly over a door as on a real one;
- `prism` with `polygon` and `stroke`: an outline drawn from the side, the front, the back or the top, pushed through the
  body. With the field it makes every part follow the body: `pocket` (a recess: a lamp, the grille, a door gap),
  `sheet` (a pane of glass, a lens) and `slab` (a strip with a thickness: a number plate, a bumper insert).

Nothing here comes from a photo: the shapes are made from numbers in the script.
"""
import math

import bmesh
import bpy
import numpy as np
import openvdb


# ---- Numbers to curves and soft edges.

def curve(points, soft=0.05):
    """A smooth curve through (u, value) points: straight pieces rounded by a bell `soft` wide, so its slope and its
    bend both run on without a jump (a jump in the bend shows as a kink in the reflections)."""
    xs = np.array([p[0] for p in points], float)
    ys = np.array([p[1] for p in points], float)
    pad = 4 * soft + 0.02
    g = np.arange(xs[0] - pad, xs[-1] + pad, 0.002)
    # A monotone cubic first (no overshoot), then the bell.
    d = np.diff(ys) / np.diff(xs)
    m = np.zeros(len(xs))
    m[0], m[-1] = d[0], d[-1]
    for i in range(1, len(xs) - 1):
        m[i] = 0 if d[i - 1] * d[i] <= 0 else 2 * d[i - 1] * d[i] / (d[i - 1] + d[i])
    i = np.clip(np.searchsorted(xs, g) - 1, 0, len(xs) - 2)
    h = xs[i + 1] - xs[i]
    t = np.clip((g - xs[i]) / h, 0, 1)
    v = ((2 * t**3 - 3 * t**2 + 1) * ys[i] + (t**3 - 2 * t**2 + t) * h * m[i]
         + (-2 * t**3 + 3 * t**2) * ys[i + 1] + (t**3 - t**2) * h * m[i + 1])
    v = np.where(g < xs[0], ys[0] + (g - xs[0]) * m[0], np.where(g > xs[-1], ys[-1] + (g - xs[-1]) * m[-1], v))
    if soft > 0:
        k = np.exp(-0.5 * (np.arange(-3 * soft, 3 * soft + 0.001, 0.002) / soft) ** 2)
        k /= k.sum()
        n = len(k) // 2
        w = np.concatenate([v[0] + (v[1] - v[0]) * np.arange(-n, 0), v, v[-1] + (v[-1] - v[-2]) * np.arange(1, n + 1)])
        v = np.convolve(w, k, "valid")
    g = g[: len(v)]

    def f(u):
        u = np.asarray(u, float)
        out = np.interp(u, g, v)
        out = np.where(u < g[0], v[0] + (u - g[0]) * (v[1] - v[0]) / 0.002, out)
        return np.where(u > g[-1], v[-1] + (u - g[-1]) * (v[-1] - v[-2]) / 0.002, out)
    return f


def smax(a, b, r):
    """The larger of two, the corner between them rounded over `r` (its bend runs on too)."""
    h = np.maximum(r - np.abs(a - b), 0) / r
    return np.maximum(a, b) + h * h * h * r / 6


def smin(a, b, r):
    return -smax(-a, -b, r)


def step(a, b, v):
    """0 below a, 1 above b, an S between."""
    t = np.clip((v - a) / (b - a), 0, 1)
    return t * t * t * (t * (6 * t - 15) + 10)


def ramp(v, w):
    """max(v, 0) with its corner rounded over about `w`."""
    return 0.5 * (v + np.sqrt(v * v + w * w))


def bell(v, w):
    return np.exp(-0.5 * (v / w) ** 2)


# ---- Outlines, drawn on a plane.

def polygon(points, r=0.02, n=5):
    """A closed outline with its corners rounded: points (a, b) or (a, b, radius)."""
    pts = [(p[0], p[1], p[2] if len(p) > 2 else r) for p in points]
    out = []
    for i, (x, y, rad) in enumerate(pts):
        p = np.array((x, y))
        a = np.array(pts[i - 1][:2]) - p
        b = np.array(pts[(i + 1) % len(pts)][:2]) - p
        la, lb = np.linalg.norm(a), np.linalg.norm(b)
        a, b = a / la, b / lb
        ang = math.acos(float(np.clip(a @ b, -1, 1)))
        if rad <= 0 or ang > math.pi - 0.05:
            out.append(p)
            continue
        t = min(rad / math.tan(ang / 2), 0.49 * la, 0.49 * lb)
        for k in range(n + 1):
            s = k / n
            out.append((1 - s) ** 2 * (p + a * t) + 2 * s * (1 - s) * p + s * s * (p + b * t))
    return np.array(out)


def spline(points, per=8):
    """A smooth open line through the points (Catmull-Rom)."""
    p = np.array(points, float)
    q = np.vstack([2 * p[0] - p[1], p, 2 * p[-1] - p[-2]])
    out = []
    for i in range(1, len(q) - 2):
        for k in range(per):
            t = k / per
            out.append(0.5 * (2 * q[i] + (q[i + 1] - q[i - 1]) * t + (2 * q[i - 1] - 5 * q[i] + 4 * q[i + 1] - q[i + 2]) * t * t
                              + (3 * q[i] - q[i - 1] - 3 * q[i + 1] + q[i + 2]) * t**3))
    return np.array(out + [p[-1]])


def stroke(line, w, closed=False):
    """A line drawn `w` wide (mitred corners), as its two sides [a, b]. Closed: a ring, as (outer, inner)."""
    p = np.array(line, float)
    n = len(p)
    if closed:
        t = np.roll(p, -1, 0) - p
        t /= np.linalg.norm(t, axis=1)[:, None]
        t0 = np.roll(t, 1, 0)
    else:
        e = np.diff(p, axis=0)
        e /= np.linalg.norm(e, axis=1)[:, None]
        t, t0 = np.vstack([e, e[-1]]), np.vstack([e[0], e])
    m = t + t0
    m /= np.maximum(np.linalg.norm(m, axis=1), 1e-6)[:, None]
    nrm = np.stack([-m[:, 1], m[:, 0]], 1) / np.maximum((m * t).sum(1), 0.35)[:, None]
    a, b = p + nrm * w / 2, p - nrm * w / 2
    if closed:
        area = lambda q: 0.5 * np.sum(q[:, 0] * np.roll(q[:, 1], -1) - np.roll(q[:, 0], -1) * q[:, 1])
        return (a, b) if abs(area(a)) > abs(area(b)) else (b, a)
    return [a, b]


def grow(poly, w):
    """The outline moved out by `w` (in: minus)."""
    a, b = stroke(poly, 2 * abs(w), closed=True)
    return a if w > 0 else b


# ---- Meshes.

def to_object(name, verts, faces, mat=0):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in verts], [], [tuple(int(i) for i in f) for f in faces])
    me.update()
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    return o


def set_material(o, mat):
    o.data.materials.clear()
    o.data.materials.append(mat)
    return o


def copy(o):
    c = o.copy()
    c.data = o.data.copy()
    bpy.context.scene.collection.objects.link(c)
    return c


def remove(*objs):
    for o in objs:
        me = o.data
        bpy.data.objects.remove(o)
        if me.users == 0:
            bpy.data.meshes.remove(me)


def boolean(a, b, op, solver="MANIFOLD"):
    """a = a op b, each face keeping its own material."""
    mod = a.modifiers.new("b", "BOOLEAN")
    mod.operation = op
    mod.solver = solver
    mod.object = b
    if hasattr(mod, "material_mode"):
        mod.material_mode = "TRANSFER"
    bpy.context.view_layer.objects.active = a
    bpy.ops.object.modifier_apply(modifier=mod.name)
    return a


def join(objs, name):
    objs = [o for o in objs if o]
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1:
        bpy.ops.object.join()
    objs[0].name = objs[0].data.name = name
    return objs[0]


class View:
    """A direction to draw outlines from. `place(a, b, t)`: the point at (a, b) on the drawing, t metres along it."""

    def __init__(self, right, up, into, origin=(0, 0, 0)):
        self.r, self.u, self.d, self.o = (np.array(v, float) for v in (right, up, into, origin))

    def place(self, ab, t):
        ab = np.asarray(ab, float)
        return self.o + ab[:, :1] * self.r + ab[:, 1:2] * self.u + self.d * t


def prism(view, outline, t0, t1, name="prism"):
    """An outline, a ring (outer, inner) or a line [its two sides] pushed through space from t0 to t1 along the view."""
    bm = bmesh.new()
    ring = isinstance(outline, tuple)
    line = isinstance(outline, list)
    if line:
        outline = np.vstack([outline[0], outline[1][::-1]])
    loops = [np.asarray(o) for o in (outline if ring else (outline,))]
    rows = [[[bm.verts.new(tuple(p)) for p in view.place(l, t)] for t in (t0, t1)] for l in loops]
    for near, far in rows:
        n = len(near)
        for i in range(n):
            bm.faces.new((near[i], near[(i + 1) % n], far[(i + 1) % n], far[i]))
    if ring:
        for k in (0, 1):
            a, b = rows[0][k], rows[1][k]
            for i in range(len(a)):
                j = (i + 1) % len(a)
                bm.faces.new((a[i], a[j], b[j], b[i]))
    elif line:  # across in quads: one long thin many-cornered face doesn't fill well
        for k in (0, 1):
            a = rows[0][k]
            n = len(a)
            for i in range(n // 2 - 1):
                bm.faces.new((a[i], a[i + 1], a[n - 2 - i], a[n - 1 - i]))
    else:
        for k in (0, 1):
            bm.faces.new(rows[0][k])
        bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    return o


class Field:
    """f(x, y, z) with arrays in, negative inside; `box`: ((x0, y0, z0), (x1, y1, z1)) round the body."""

    def __init__(self, f, box, grid=0.014):
        self.f, self.box, self.grid = f, box, grid
        self.cache = {}

    def grad(self, p, e=0.0015):
        x, y, z = p[:, 0], p[:, 1], p[:, 2]
        f = self.f
        return np.stack([f(x + e, y, z) - f(x - e, y, z), f(x, y + e, z) - f(x, y - e, z), f(x, y, z + e) - f(x, y, z - e)], 1) / (2 * e)

    def normal(self, p):
        g = self.grad(p)
        return g / np.maximum(np.linalg.norm(g, axis=1), 1e-9)[:, None]

    def points(self, off, grid=None):
        """The surface `off` metres in, as points and quads."""
        g = grid or self.grid
        lo, hi = np.array(self.box[0], float) - 0.12, np.array(self.box[1], float) + 0.12
        nx = int(math.ceil(hi[0] / g))
        xs = np.arange(-nx, nx + 1) * g  # the same left and right
        ys = np.arange(lo[1], hi[1], g)
        zs = np.arange(lo[2], hi[2], g)
        vol = np.empty((len(xs), len(ys), len(zs)), np.float32)
        Y, Z = np.meshgrid(ys, zs, indexing="ij")
        half = []
        for i in range(nx + 1):
            half.append(self.f(np.full_like(Y, i * g), Y, Z).astype(np.float32))
        for i in range(nx + 1):
            vol[nx + i] = vol[nx - i] = half[i]
        vol = np.clip(vol + off, -0.3, 0.3)
        vdb = openvdb.FloatGrid(0.3)
        vdb.copyFromArray(vol)
        pts, quads = vdb.convertToQuads(0.0)
        p = np.stack([xs[0] + pts[:, 0] * g, ys[0] + pts[:, 1] * g, zs[0] + pts[:, 2] * g], 1).astype(float)
        for _ in range(5):
            v = self.f(p[:, 0], p[:, 1], p[:, 2])
            gr = self.grad(p)
            n2 = np.maximum((gr * gr).sum(1), 0.05)
            # `off` is measured in metres, the field only roughly so: scaled by its slope.
            d = (v + off * np.sqrt(n2)) / n2
            s = np.clip(d, -0.01, 0.01)[:, None] * gr
            p -= s * 0.9
        return p, np.asarray(quads)

    def mesh(self, off=0.0, mat=None, grid=None):
        key = (round(off, 5), grid)
        if key not in self.cache:
            p, q = self.points(off, grid)
            o = to_object(f"hull{off:+.3f}", p, q)
            bm = bmesh.new()
            bm.from_mesh(o.data)
            bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
            bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
            bm.to_mesh(o.data)
            bm.free()
            o.hide_render = True
            self.cache[key] = o
        c = copy(self.cache[key])
        c.hide_render = False
        if mat:
            set_material(c, mat)
        return c

    def forget(self):
        for o in self.cache.values():
            remove(o)
        self.cache = {}
