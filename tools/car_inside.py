"""The cabins of the five cars as you see them from their seats (web/src/world/carInside.ts): the village's hatchback, estate
and van and the game's two Teslas.

Run (Blender 5, no window):
  blender -b -P tools/car_inside.py -- <out folder, or - for none> [preview_dir, or -] [hatch,estate,van,model-y,model-3]

The cars themselves (tools/traffic_cars.py, tools/tesla_cars.py) were made to be looked at from the street, with a few simple
shapes behind the glass. This tool makes the inside for the one car you sit in, in the same frame and to the same numbers:

- the lining, the pillars and the edges of the windows are cut out of the car's own body by the same outlines, 45 mm in;
- the door cards, the dashboard and the console are drawn as sections in metres (`Card`, `loft`) that end against that lining,
  so they fit whatever the body does there;
- the seats, the hood over the dials and the wheel's boss are soft shapes given by a formula (tools/car_field.py);
- the steering wheel is a part of its own, on its hub (web/src/world/carPeople.ts CABINS has the same numbers), and so are the
  door mirrors' glasses, the inside mirror's and the panes, whose second set of numbers are metres over the glass: the rain
  and the wipers in the game are laid out by them.

Generic shapes from numbers in this file: no make's dashboard, no logos, no lettering. The colour of each corner is not a colour:
red is the shade things here cast on each other, green how much of the sky it sees through the windows, blue how near the
screen it is (for its glow at night). The materials carry the names and numbers the game reads.
"""
import math
import os
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

sys.path.insert(0, os.environ.get("CAR_TOOLS") or os.path.dirname(os.path.abspath(__file__)))
import car_build  # noqa: E402
import car_details as details  # noqa: E402
import car_field as F  # noqa: E402
import car_parts as cp  # noqa: E402
import car_shapes as shapes  # noqa: E402
import car_tesla as tesla  # noqa: E402
import car_tesla_shapes as ts  # noqa: E402
import car_van  # noqa: E402
from car_build import MAT, Car, material, soft, srgb  # noqa: E402

argv = sys.argv[sys.argv.index("--") + 1:]
OUT = argv[0]
PREVIEW = os.path.abspath(argv[1]) if len(argv) > 1 and argv[1] != "-" else ""
KINDS = {k["name"]: k for k in (*shapes.KINDS, *ts.KINDS)}
ONLY = argv[2].split(",") if len(argv) > 2 else list(KINDS)
FAST = os.environ.get("FAST")  # coarser, for a look

# What the inside is made of: colour, roughness, metalness. The game lays each one's grain (web/src/world/carInside.ts GRAIN).
STUFF = {
    "Soft": (srgb("202124"), 0.80, 0.0),       # the dashboard's and the doors' soft tops
    "Plastic": (srgb("2a2b2e"), 0.62, 0.0),    # the hard parts below
    "Leather": (srgb("232325"), 0.55, 0.0),    # the wheel's rim, the armrests, the seats' sides
    "Cloth": (srgb("3b3d42"), 0.95, 0.0),      # the seats' middles, the doors' panels
    "Lining": (srgb("9c9a93"), 0.96, 0.0),     # the ceiling and the pillars
    "Carpet": (srgb("1d1d1f"), 1.0, 0.0),
    "Strip": (srgb("8b8f95"), 0.36, 0.85),     # the strip across the dashboard and the doors
    "Black": (srgb("08090a"), 0.12, 0.0),      # gloss
    "Bright": (srgb("c3c6ca"), 0.22, 1.0),     # handles, rings
    "Rubber": (srgb("111113"), 0.85, 0.0),
    "Mesh": (srgb("17181a"), 0.7, 0.2),        # the loudspeakers
    "Glow": (srgb("d9dde2"), 0.6, 0.0),        # small marks that light up at night
    "Belt": (srgb("2c2d30"), 0.7, 0.0),
}
SCREENS = ("Screen", "Cluster", "MirrorGlass", "Pane", "PaneDark")


def smooth(a, b, v):
    t = np.clip((np.asarray(v, float) - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def bump(v, a, b, e):
    """1 between a and b, 0 outside, `e` m to get there."""
    return smooth(a - e, a, v) * (1 - smooth(b, b + e, v))


class Shell(Car):
    """The car's body with its windows cut, for its inside alone (what tools/car_tesla.py also wants of a car)."""

    def __init__(self, k):
        super().__init__(dict(k, grid=(0.020 if FAST else 0.012,) * 3), 0)
        self.mat, self.lines, self.bar, self.door = MAT, [], [], None

    def cut(self, view, outline, depth, mat, t1=0.6, walls=None):
        if depth is None:  # only what goes right through: the windows
            super().cut(view, outline, depth, mat, t1, walls)

    def gap(self, *a, **kw):
        pass

    def slab(self, *a, **kw):
        return None

    def solid(self, *a, **kw):
        return None

    def sheet(self, view, outline, under, mat, tris=200, t1=0.6, t0=0.0):
        return super().sheet(view, outline, under, mat, tris * 3, t1, t0) if mat in ("Glass", "GlassDark") else None

    def box(self, *a, **kw):
        return None

    rod = ball = lamp = box


def shell_of(k):
    """The lining (with the windows' edges) and the panes."""
    c = Shell(k)
    room = shapes.cabin(k, 0.020 if FAST else 0.013)
    o = room.mesh(0, MAT["Interior"])
    room.forget()
    F.boolean(c.body, o, "DIFFERENCE")
    F.remove(o)
    keep = details.seats, details.dashboard, details.arches, tesla.cabin, tesla.wheel_arches
    nothing = lambda *a, **kw: None
    made = tesla.glass

    def seen(c, g):
        c.open = g
        made(c, g)
    tesla.glass = seen
    details.seats = details.dashboard = details.arches = details.mirrors = details.plate = car_van.seats = car_van.dashboard = car_van.mirrors = car_van.plate = nothing
    tesla.cabin = tesla.wheel_arches = tesla.mirrors = tesla.plate = tesla.handle = tesla.calipers = tesla.arch_lips = tesla.skirt = nothing
    (car_van.van if k["name"] == "van" else tesla.model_y if k is ts.MODEL_Y else tesla.model_3 if k is ts.MODEL_3 else details.passenger_car)(c)
    lining = car_build.split(c.body, ("Interior", "Liner", "Seal"))
    panes = [p for p in c.parts if p and p.data.materials and p.data.materials[0].name in ("Glass", "GlassDark")]
    return c, lining, panes


# ---- Meshes from sections.

def grid_mesh(name, P, mats, names, flip=False):
    """Points P[i][j] joined in quads; mats[i][j] the material (by its place in `names`) of the quad after point i, j."""
    P = np.asarray(P, float)
    n, m = P.shape[:2]
    faces, ids = [], []
    for i in range(n - 1):
        for j in range(m - 1):
            q = (i * m + j, (i + 1) * m + j, (i + 1) * m + j + 1, i * m + j + 1)
            faces.append(q[::-1] if flip else q)
            ids.append(mats[i][j])
    o = F.to_object(name, P.reshape(-1, 3), faces)
    for x in names:
        o.data.materials.append(MAT[x])
    o.data.polygons.foreach_set("material_index", ids)
    o.data.update()
    return o


def shade(o, angle=32):
    o["angle"] = angle
    for p in o.data.polygons:
        p.use_smooth = True
    o.data.set_sharp_from_angle(angle=math.radians(angle))
    cp.weighted_normals(o)
    return o


def by_field(o, f):
    """Each corner of a soft shape looks the way its formula says, where that is near its face's own way."""
    me = o.data
    fld = F.Field(f, ((0, 0, 0), (0, 0, 0)))
    n = fld.normal(np.array([v.co for v in me.vertices]))
    me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
    loops = []
    for p in me.polygons:
        g = np.array(p.normal)
        for i in p.vertices:
            loops.append(tuple(n[i]) if n[i] @ g > 0.55 else tuple(g))
    me.normals_split_custom_set(loops)
    return o


class Inside:
    def __init__(self, k, spec):
        self.k, self.s, self.L = k, spec, k["L"]
        self.f = shapes.body_f(k)
        self.parts = []   # what stands still
        self.wheel = []   # what turns with the steering wheel
        self.nodes = []   # (object, name, extras): the glasses and the screens

    # ---- Where the lining is.
    def side_x(self, u, z, t=0.045):
        """Half the cabin's width at u, z (arrays): `t` m inside the body's side."""
        u, z = np.broadcast_arrays(np.asarray(u, float), np.asarray(z, float))
        lo, hi = np.zeros(u.shape), np.full(u.shape, self.k["W"] / 2 + 0.05)
        y = self.L / 2 - u
        for _ in range(26):
            mid = (lo + hi) / 2
            inn = self.f(mid, y, z) + t < 0
            lo, hi = np.where(inn, mid, lo), np.where(inn, hi, mid)
        return lo

    def front_u(self, X, z, t=0.045, start=None):
        """Where the lining is ahead of X, z: the windscreen's or the bulkhead's inside."""
        X, z = np.broadcast_arrays(np.asarray(X, float), np.asarray(z, float))
        hi = np.full(X.shape, self.s["face"] - 0.05 if start is None else start)
        lo = hi - 1.0
        for _ in range(26):
            mid = (lo + hi) / 2
            inn = self.f(np.abs(X), self.L / 2 - mid, z) + t < 0
            hi, lo = np.where(inn, mid, hi), np.where(inn, lo, mid)
        return hi

    def at(self, X, u, z):
        return np.stack(np.broadcast_arrays(np.asarray(X, float), self.L / 2 - np.asarray(u, float), np.asarray(z, float)), -1)

    # ---- Simple parts.
    def add(self, o, wheel=False):
        (self.wheel if wheel else self.parts).append(o)
        return o

    def box(self, mat, size, at, rot=(0, 0, 0), bevel=0.004, seg=2, wheel=False):
        """`at`: X, u, z; `size`: across, along the car, up."""
        bpy.ops.mesh.primitive_cube_add(size=1, location=self.at(*at), rotation=rot)
        o = bpy.context.active_object
        o.scale = size
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        if bevel:
            mod = o.modifiers.new("b", "BEVEL")
            mod.width, mod.segments = min(bevel, min(size) * 0.45), seg
            mod.limit_method = "ANGLE"
            cp.apply_mod(o, mod)
        return self.add(shade(F.set_material(o, MAT[mat]), 40), wheel)

    def disc(self, mat, r, d, at, axis, n=28, bevel=0.0, wheel=False):
        """A round knob or ring: its middle at X, u, z, its axis a direction in Blender's frame."""
        bpy.ops.mesh.primitive_cylinder_add(vertices=n, radius=r, depth=d, location=self.at(*at), rotation=Vector(axis).to_track_quat("Z", "Y").to_euler())
        o = bpy.context.active_object
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        if bevel:
            mod = o.modifiers.new("b", "BEVEL")
            mod.width, mod.segments, mod.limit_method = bevel, 2, "ANGLE"
            cp.apply_mod(o, mod)
        return self.add(shade(F.set_material(o, MAT[mat]), 35), wheel)

    def tube(self, mat, line, r, n=8, wheel=False, closed=False):
        """A tube through points (Blender's frame), r a radius or one per point."""
        p = np.array(line, float)
        m = len(p)
        r = np.broadcast_to(np.asarray(r, float), (m,))
        t = np.roll(p, -1, 0) - np.roll(p, 1, 0) if closed else np.gradient(p, axis=0)
        t /= np.maximum(np.linalg.norm(t, axis=1), 1e-9)[:, None]
        ref = np.array((0.0, 0.0, 1.0)) if abs(t[:, 2]).max() < 0.95 else np.array((1.0, 0.0, 0.0))
        a = np.cross(t, ref)
        a /= np.linalg.norm(a, axis=1)[:, None]
        b = np.cross(t, a)
        rows = []
        for i in range(m + (1 if closed else 0)):
            q = i % m
            rows.append([p[q] + r[q] * (math.cos(w) * a[q] + math.sin(w) * b[q]) for w in np.linspace(0, 2 * math.pi, n + 1)])
        o = grid_mesh("tube", rows, [[0] * n for _ in range(len(rows) - 1)], [mat])
        weld(o)
        return self.add(shade(o, 60), wheel)

    def solid(self, mat, f, box, grid, tris, wheel=False, tidy=None):
        """A soft shape from a formula in X (both sides alike), u and z."""
        L = self.L
        g = lambda x, y, z: f(np.abs(x), L / 2 - y, z)
        (x0, u0, z0), (x1, u1, z1) = box
        fld = F.Field(g, ((x0, L / 2 - u1, z0), (x1, L / 2 - u0, z1)), grid * (1.8 if FAST else 1))
        o = fld.mesh(0, MAT[mat] if isinstance(mat, str) else MAT[mat[0]])
        fld.forget()
        cp_thin(o, tris)
        if tidy:
            tidy(o)
        by_field(o, g)
        return self.add(o, wheel)

    def loft(self, X, prof, names, ends=True, flip=False, angle=30):
        """A part whose section runs along the car: at each X (as a share of the cabin's half width there when it is over it)
        the points (u, z) of `prof(x)`; `names[j]`: what lies between its points j and j + 1."""
        mats = list(dict.fromkeys(names))
        P, M = [], []
        for x in X:
            pts = np.array(prof(x), float)
            half = self.side_x(pts[:, 0], pts[:, 1]) + 0.010
            P.append(self.at(np.clip(np.full(len(pts), x), -half, half), pts[:, 0], pts[:, 1]))
            M.append([mats.index(n) for n in names])
        o = grid_mesh("loft", P, M, mats, flip)
        return self.add(shade(clean(o), angle))


def weld(o, dist=1e-5):
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=dist)
    bm.to_mesh(o.data)
    bm.free()
    return o


def clean(o):
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.dissolve_degenerate(bm, edges=bm.edges, dist=1e-5)
    bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 3])
    bm.to_mesh(o.data)
    bm.free()
    return o


def cp_thin(o, tris):
    n = cp.triangles([o])
    if n > tris:
        mod = o.modifiers.new("thin", "DECIMATE")
        mod.ratio = tris / n
        mod.use_collapse_triangulate = True
        cp.apply_mod(o, mod)
    return o


def rounded(w, h, r, n=5):
    """A rectangle with round corners, its middle at 0."""
    out = []
    for cx, cy, a0 in ((w / 2 - r, h / 2 - r, 0), (-w / 2 + r, h / 2 - r, 90), (-w / 2 + r, -h / 2 + r, 180), (w / 2 - r, -h / 2 + r, 270)):
        for i in range(n + 1):
            a = math.radians(a0 + 90 * i / n)
            out.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    return out


def frame(I, mat, at, right, up, w, h, r, rim, deep, out=0.003, back="Rubber", wheel=False):
    """A rounded frame standing `out` m from a face (its middle `at`: X, u, z), a hollow `deep` m in it with a floor of `back`."""
    right, up = Vector(right).normalized(), Vector(up).normalized()
    nrm = right.cross(up)
    c = Vector(I.at(*at))
    ring = lambda ww, hh, rr, o: [tuple(c + right * a + up * b + nrm * o) for a, b in rounded(ww, hh, max(rr, 0.001))]
    rows = [ring(w, h, r, -0.004), ring(w, h, r, out - 0.001), ring(w - 0.002, h - 0.002, r - 0.001, out), ring(w - 2 * rim, h - 2 * rim, r - rim, out),
            ring(w - 2 * rim - 0.002, h - 2 * rim - 0.002, r - rim - 0.001, out - 0.0015), ring(w - 2 * rim - 0.004, h - 2 * rim - 0.004, r - rim - 0.002, -deep)]
    rows = [q + q[:1] for q in rows]
    o = grid_mesh("frame", rows, [[0] * (len(rows[0]) - 1)] * 4 + [[1] * (len(rows[0]) - 1)], [mat, back], True)
    weld(o)
    I.add(shade(o, 40), wheel)
    floor = ring(w - 2 * rim - 0.002, h - 2 * rim - 0.002, r - rim - 0.001, -deep + 0.0005)
    f = F.to_object("floor", floor, [tuple(range(len(floor)))])
    f.data.materials.append(MAT[back])
    I.add(shade(clean(f), 40), wheel)
    return c, right, up, nrm


# ---- The parts of a cabin.

def door_card(I, s, u0, u1, front):
    """A door's inside: a soft sill under the window, a strip, a panel of cloth, the armrest, the hard part with its pocket."""
    k = I.k
    belt = lambda u: I.s["belt"](u) - 0.004
    n = (56 if front else 30) if not FAST else 24
    U = np.concatenate([[u0, u0 + 0.004], np.linspace(u0 + 0.012, u1 - 0.012, n), [u1 - 0.004, u1]])
    # Rows by how far under the window (m): close together where the section turns.
    D = np.concatenate([[0, 0.0015, 0.004, 0.008, 0.013, 0.020, 0.030, 0.044, 0.056, 0.066, 0.074, 0.080, 0.0835, 0.0845, 0.097, 0.0985, 0.1005],
                        np.linspace(0.112, 0.205, 6), [0.217, 0.2195, 0.222], [0.226, 0.2275, 0.230, 0.234, 0.244, 0.256, 0.270, 0.285, 0.300, 0.314, 0.328, 0.342],
                        np.linspace(0.37, 1.0, 14)])
    low = I.s["sill"]
    a0, a1 = u0 + (0.20 if front else 0.10), u1 - (0.10 if front else 0.06)
    P, M = [], []
    mats = ["Soft", "Strip", "Cloth", "Leather", "Plastic"]
    for u in U:
        b = float(belt(u))
        h = b - low
        d = np.where(D <= 0.342, D, 0.342 + (D - 0.342) / (1 - 0.342) * (h - 0.342))
        z = b - d
        X = I.side_x(np.full(len(d), u), z)
        roll = np.sqrt(np.clip(1 - (1 - np.clip(d / 0.022, 0, 1)) ** 2, 0, 1))
        rel = 0.018 + 0.026 * roll * (1 - smooth(0.056, 0.0835, d)) - 0.018 * (1 - roll)
        rel = rel - 0.0035 * bump(d, 0.0845, 0.097, 0.0014) - 0.004 * bump(d, 0.1005, 0.217, 0.003)
        along = float(bump(u, a0, a1, 0.05))
        rel = rel + 0.062 * along * smooth(0.2195, 0.2275, d) * (1 - smooth(0.262, 0.342, d) ** 1.0)
        low_part = (d - 0.342) / max(h - 0.342, 0.01)
        rel = rel + 0.034 * bump(low_part, 0.42, 0.80, 0.10) * float(bump(u, u0 + 0.10, u1 - 0.12, 0.05))
        end = float(bump(u, u0 + 0.010, u1 - 0.010, 0.009))
        rel = rel * (0.25 + 0.75 * end) - 0.010 * (1 - end)
        rel = np.where(low_part > 0.985, -0.01, rel)
        P.append(I.at(s * (X - rel), u, z))
        mid = np.append((d[1:] + d[:-1]) / 2, 0)
        M.append([0 if v < 0.0835 else 1 if v < 0.0985 else 2 if v < 0.2195 else 3 if v < 0.314 and a0 - 0.03 < u < a1 + 0.03 else 2 if v < 0.300 else 4 for v in mid])
    I.add(shade(clean(grid_mesh("door", P, M, mats, s < 0)), 34))

    def on(u, d, out=0.0):
        """A place on the card, d m under the window: X, u, z."""
        z = float(belt(u)) - d
        return (s * (float(I.side_x(u, z)) - out), u, z)

    inn, back = (-s, 0, 0), (0, -s, 0)  # `back` and up make a frame that faces into the cabin
    # The handle in its cup.
    uh = u0 + (0.40 if front else 0.22)
    x, u, z = on(uh, 0.158, 0.0135)
    frame(I, "Strip", (x, u, z), back, (0, 0, 1), 0.150, 0.062, 0.022, 0.0035, 0.016, 0.004, "Plastic")
    y0 = I.L / 2 - u
    line = [(x - s * o, y0 + dy, z + dz) for dy, dz, o in ((0.060, 0.004, -0.008), (0.050, 0.004, 0.006), (0.025, 0.003, 0.011), (0.0, 0.001, 0.012), (-0.022, -0.001, 0.011), (-0.034, -0.002, 0.008))]
    I.tube("Bright", line, [0.0075, 0.0085, 0.009, 0.009, 0.0085, 0.005], 10)
    # The switches for the windows, on the armrest.
    ua = a0 + 0.115
    x, u, z = on(ua, 0.2275, 0.047)
    I.box("Black", (0.050, 0.150 if s < 0 and front else 0.075, 0.006), (x, u, z + 0.001), bevel=0.004)
    for i, j in ((0, 0), (0, 1), (1, 0), (1, 1)) if s < 0 and front else ((0, 0),):
        X, Y = (x + (-0.012 + 0.024 * i), u - 0.028 + 0.040 * j) if s < 0 and front else (x, u)
        I.box("Plastic", (0.018, 0.028, 0.007), (X, Y, z + 0.006), (math.radians(-9), 0, 0), 0.003)
        I.box("Glow", (0.007, 0.0014, 0.0006), (X, Y - 0.006, z + 0.0101), (math.radians(-9), 0, 0), 0)
    # The loudspeaker, low at the front.
    us, ds = u0 + (0.155 if front else 0.14), 0.42 if front else 0.40
    x, u, z = on(us, ds, 0.022)
    r = 0.078 if front else 0.062
    I.disc("Plastic", r + 0.007, 0.010, (x, u, z), inn, 40, 0.003)
    I.disc("Mesh", r, 0.013, (x, u, z), inn, 40, 0.004)
    # A thin line of light along the strip, dim at night.
    line = [on(v, 0.1000, 0.0195) for v in np.linspace(u0 + 0.05, u1 - 0.05, 24)]
    I.tube("Glow", [tuple(I.at(*p)) for p in line], 0.0011, 5)


def dash(I):
    """The dashboard: a soft top that runs in under the windscreen, the strip with the air vents, the part over the knees."""
    s = I.s
    uf, zt, xw = s["face"], s["top"], s["x"]
    tes = s["kind"] == "tesla"
    N = 25 if FAST else 65
    wide = 1.2 * I.k["W"] / 2
    share = np.linspace(-1, 1, N)
    X = [float(np.clip(v * wide, -10, 10)) for v in share]
    X = [x for x in X if abs(x) < 0.80 * I.k["W"] / 2]
    half = float(I.side_x(uf - 0.15, zt - 0.05))
    X = np.concatenate([[-half - 0.03], np.linspace(-half + 0.004, half - 0.004, N), [half + 0.03]])
    names = ["Soft"] * 9 + ["Soft", "Strip", "Strip", "Strip", "Soft"] + ["Plastic"] * 7
    if tes:
        names = ["Soft"] * 9 + ["Rubber", "Rubber", "Strip", "Strip", "Strip"] + ["Soft"] * 3 + ["Plastic"] * 4

    def prof(x):
        bow = 0.030 * (x / 0.7) ** 2                       # the face runs back a little towards the doors
        f = uf + 0.012 - bow
        arch = 0.012 * (1 - (x / 0.75) ** 2)               # the top is a little higher in the middle
        z = zt + arch
        g = float(I.front_u(x, z - 0.012, 0.018, uf - 0.02))    # under the glass
        g = min(g, f - 0.10)
        t = np.linspace(0, 1, 6)
        top = [(g + (f - 0.050 - g) * v, z - 0.014 * (1 - v) ** 2 + 0.004 * math.sin(math.pi * v)) for v in t]
        if not tes:
            face = [(f - 0.022, z - 0.0025), (f - 0.007, z - 0.010), (f, z - 0.024), (f - 0.001, z - 0.042), (f - 0.010, z - 0.050),
                    (f - 0.011, z - 0.053), (f - 0.011, z - 0.097), (f - 0.009, z - 0.100), (f + 0.001, z - 0.106), (f + 0.005, z - 0.120),
                    (f + 0.002, z - 0.175), (f - 0.012, z - 0.235), (f - 0.050, z - 0.305), (f - 0.075, z - 0.325), (f - 0.110, z - 0.332), (f - 0.330, z - 0.300)]
        else:  # a slot for the air the whole way across, the strip under it
            face = [(f - 0.022, z - 0.0025), (f - 0.007, z - 0.009), (f, z - 0.021), (f - 0.003, z - 0.034), (f - 0.024, z - 0.038),
                    (f - 0.030, z - 0.052), (f - 0.010, z - 0.0545), (f - 0.004, z - 0.057), (f - 0.003, z - 0.098), (f + 0.002, z - 0.103), (f + 0.006, z - 0.118),
                    (f + 0.001, z - 0.170), (f - 0.030, z - 0.255), (f - 0.060, z - 0.285), (f - 0.100, z - 0.292), (f - 0.330, z - 0.270)]
        return top + face
    I.loft(X, prof, names, angle=28)
    f0 = lambda x: uf + 0.012 - 0.030 * (x / 0.7) ** 2
    zc = lambda x: zt + 0.012 * (1 - (x / 0.75) ** 2)
    I.face, I.crown = f0, zc
    lean = math.radians(2)
    if not tes:
        # Vents in the strip: at both ends and two in the middle.
        for x, w in ((-half + 0.115, 0.150), (half - 0.115, 0.150), (-0.088, 0.150), (0.088, 0.150)):
            vent(I, x, f0(x) - 0.010, zc(x) - 0.0755, w, 0.050, -0.09 * x)
        # The glovebox: its edge a groove, a catch.
        for x0, x1 in ((0.16, half - 0.10),):
            for zz in (zc(0.4) - 0.136,):
                I.tube("Rubber", [tuple(I.at(x, f0(x) + 0.0035, zz)) for x in np.linspace(x0, x1, 12)], 0.0022, 6)
            for xx in (x0, x1):
                I.tube("Rubber", [tuple(I.at(xx, f0(xx) + d, zc(xx) - e)) for d, e in ((0.0040, 0.136), (0.0022, 0.175), (-0.0115, 0.235), (-0.049, 0.305))], 0.0022, 6)
        I.box("Black", (0.085, 0.010, 0.020), ((0.16 + half - 0.10) / 2, f0(0.38) + 0.0035, zc(0.38) - 0.160), (0, 0, 0), 0.004)
        middle(I)
        hood(I)
    else:
        I.tube("Glow", [tuple(I.at(x, f0(x) + 0.0006, zc(x) - 0.1008)) for x in np.linspace(-half + 0.03, half - 0.03, 64)], 0.0014, 6)
    if not tes:
        I.tube("Glow", [tuple(I.at(x, f0(x) - 0.0052, zc(x) - 0.1030)) for x in np.linspace(0.19, half - 0.21, 16)], 0.0011, 5)
    screen(I)


def vent(I, x, u, z, w, h, yaw=0.0):
    """An air vent: a frame round a dark hollow with slats, a tab to turn them by."""
    r, up = (math.cos(yaw), -math.sin(yaw), 0), (0, 0, 1)
    frame(I, "Black", (x, u, z), r, up, w, h, 0.012, 0.0035, 0.030, 0.007)
    n = 4
    for i in range(n):
        dz = (i - (n - 1) / 2) * (h - 0.012) / n
        I.box("Plastic", (w - 0.009, 0.020, 0.0020), (x, u - 0.007, z + dz), (math.radians(14), 0, yaw), 0.0008, 1)
    for dx in (-0.32, 0, 0.32):
        I.box("Plastic", (0.0016, 0.012, h - 0.010), (x + dx * w, u - 0.017, z), (0, 0, yaw), 0)
    I.box("Bright", (0.009, 0.006, 0.013), (x, u + 0.004, z), (0, 0, yaw), 0.002)


def middle(I):
    """Under the middle vents: a panel with two knobs, a small display between them and a row of switches."""
    s = I.s
    z, u = I.crown(0) - 0.162, I.face(0) + 0.0055
    lean = math.radians(-3)
    I.box("Black", (0.262, 0.012, 0.080), (0, u - 0.002, z), (lean, 0, 0), 0.006, 3)
    axis = (0, -math.cos(lean), -math.sin(lean))
    for x in (-0.095, 0.095):
        I.disc("Bright", 0.0250, 0.012, (x, u + 0.009, z + 0.006), axis, 40, 0.0015)
        I.disc("Plastic", 0.0222, 0.026, (x, u + 0.014, z + 0.006), axis, 40, 0.003)
        I.box("Glow", (0.0016, 0.0008, 0.009), (x, u + 0.0275, z + 0.019), (0, 0, 0), 0)
        for a in np.linspace(-130, 130, 9):
            a = math.radians(a)
            I.box("Glow", (0.0022, 0.0006, 0.0022), (x + 0.032 * math.sin(a), u + 0.0044, z + 0.006 + 0.032 * math.cos(a)), (0, a, 0), 0)
    for i in range(6):
        x = (i - 2.5) * 0.0205
        I.box("Plastic", (0.0185, 0.007, 0.015), (x, u + 0.006, z - 0.022), (lean, 0, 0), 0.0025)
        I.box("Glow", (0.0060, 0.0006, 0.0014), (x, u + 0.0099, z - 0.020), (lean, 0, 0), 0)
    I.nodes.append((rect(I, "Climate", (0, u + 0.0046, z + 0.011), (1, 0, 0), (0, 0, 1), 0.088, 0.030), "Climate", {}))


def rect(I, name, at, right, up, w, h):
    """A flat picture for the game to draw on: its corners from 0, 0 (low left as you look at it) to 1, 1."""
    c, r, u = Vector(I.at(*at)), Vector(right).normalized(), Vector(up).normalized()
    o = F.to_object(name, [tuple(c + r * (a - .5) * w + u * (b - .5) * h) for a, b in ((0, 0), (1, 0), (1, 1), (0, 1))], [(0, 1, 2, 3)])
    uv = o.data.uv_layers.new(name="UVMap")
    for lp, q in zip(uv.data, ((0, 0), (1, 0), (1, 1), (0, 1))):
        lp.uv = q
    o.data.materials.append(MAT["Screen"])
    return o


def screen(I):
    """The screen: on the dashboard's top in the middle, or standing free in front of it."""
    s = I.s
    u, z, w, h, lean = s["screen"]
    t = math.radians(lean)
    up = (0, math.sin(t), math.cos(t))
    n = (0, -math.cos(t), math.sin(t))  # towards the seats
    d = lambda v: (0, u - n[1] * v, z + n[2] * v)
    b = 0.0075
    I.box("Black", (w + 2 * b, 0.011, h + 2 * b), d(-0.0062), (-t, 0, 0), 0.0045, 3)
    I.box("Soft", (w - 0.03, 0.016, h - 0.03), d(-0.018), (-t, 0, 0), 0.007, 3)
    foot = I.crown(0) - 0.01
    zz = z - (h / 2 - 0.05)
    I.box("Plastic", (0.090, 0.030, max(0.03, zz - foot + 0.05)), (0, u - 0.030 - (0.02 if s["kind"] != "tesla" else 0), (zz + foot) / 2), (-t * 0.5, 0, 0), 0.008, 3)
    I.nodes.append((rect(I, "Screen", d(0.0003), (1, 0, 0), up, w, h), "Screen", {"w": w, "h": h}))


def hood(I):
    """The hood over the dials behind the wheel, open to you, the dials' face in it."""
    s = I.s
    x0, uf, zt = -s["x"], I.face(s["x"]), I.crown(s["x"])
    W, H = 0.168, 0.066
    zc, uc = zt + 0.012, uf - 0.055
    lean = math.radians(s.get("dials", 24))

    def f(X, u, z):
        a = np.abs(X) - s["x"]  # both sides alike: the other one's is taken off below
        q = np.sqrt((a / W) ** 2 + ((z - zc) / H) ** 2 + 1e-9)
        body = (q - 1) * H * 0.8
        body = F.smax(body, (u - (uf + 0.020 + 0.35 * (z - zc))) * 0.95, 0.012)
        body = F.smax(body, (uc - 0.085) - u, 0.03)
        q2 = np.sqrt((a / (W - 0.017)) ** 2 + ((z - zc) / (H - 0.014)) ** 2 + 1e-9)
        hole = F.smax((q2 - 1) * H * 0.8, (uc - 0.045 + 0.30 * (z - zc)) - u, 0.004)
        return F.smax(body, -hole, 0.006)

    def left(o):
        bm = bmesh.new()
        bm.from_mesh(o.data)
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.x > 0], context="VERTS")
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.z < zt - 0.050], context="VERTS")
        bm.to_mesh(o.data)
        bm.free()
    I.solid("Soft", f, ((-s["x"] - W - .02, uc - 0.12, zc - H - .02), (s["x"] + W + .02, uf + 0.08, zc + H + .02)), 0.0062, 12000, tidy=left)
    # Their face is as round as the hood.
    w, h = 2 * (W - 0.016), 2 * (H - 0.012)
    up = Vector((0, math.sin(lean) * 0.75, math.cos(lean))).normalized()
    c = Vector(I.at(x0, uc - 0.026, zc + 0.002))
    ring = [(math.cos(t), math.sin(t)) for t in np.linspace(0, 2 * math.pi, 49)[:-1]]
    o = F.to_object("Cluster", [tuple(c + Vector((1, 0, 0)) * (a * w / 2) + up * (b * h / 2)) for a, b in ring], [tuple(range(48))])
    uv = o.data.uv_layers.new(name="UVMap")
    for lp, l in zip(uv.data, o.data.loops):
        a, b = ring[l.vertex_index]
        lp.uv = (0.5 + a / 2, 0.5 + b / 2)
    o.data.materials.append(MAT["Screen"])
    I.nodes.append((o, "Cluster", {"w": w, "h": h}))


def wheel(I):
    """The steering wheel on its hub, made in its own plane (a to the right, b up along it, c towards you)."""
    s = I.s
    R, t = s["rim"], math.radians(s["tilt"])
    hub = I.at(-s["x"], s["hub"][0], s["hub"][1])
    A, B, C = np.array((1.0, 0, 0)), np.array((0, math.sin(t), math.cos(t))), np.array((0, -math.cos(t), math.sin(t)))
    to = lambda p: hub + p[..., :1] * A + p[..., 1:2] * B + p[..., 2:3] * C
    P = lambda *p: tuple(to(np.array(p, float)))
    I.wheel_axis = (hub, A, B, C)
    # The rim: a little flat at the foot, thicker where the thumbs rest.
    n, m = (48, 10) if FAST else (112, 16)
    rows, mats = [], []
    for th in np.linspace(0, 2 * math.pi, n + 1):  # from the right, up
        foot = math.exp(-((th - 1.5 * math.pi) / 0.42) ** 2)
        r = R * (1 - 0.050 * foot)
        thumb = sum(math.exp(-((abs(math.remainder(th - q, 2 * math.pi))) / 0.20) ** 2) for q in (0.42, math.pi - 0.42))
        ra, rc = 0.0142 + 0.0022 * thumb, 0.0165 + 0.0020 * thumb
        row = []
        for w in np.linspace(0, 2 * math.pi, m + 1):
            q = r + ra * math.cos(w)
            row.append(to(np.array((q * math.cos(th), q * math.sin(th), rc * math.sin(w)))))
        rows.append(row)
        smoothpart = abs(math.remainder(th - math.pi / 2, 2 * math.pi)) < 0.62 or abs(math.remainder(th - 1.5 * math.pi, 2 * math.pi)) < 0.5
        mats.append([1 if smoothpart else 0] * m)
    o = grid_mesh("rim", rows, mats, ["Leather", "Soft"], True)
    weld(o)
    I.add(shade(o, 60), True)
    # Its seam, inside.
    I.tube("Rubber", [P((R - 0.0140) * math.cos(a) * (1 - 0.05 * math.exp(-((a % (2 * math.pi) - 1.5 * math.pi) / 0.42) ** 2)),
                       (R - 0.0140) * math.sin(a) * (1 - 0.05 * math.exp(-((a % (2 * math.pi) - 1.5 * math.pi) / 0.42) ** 2)), 0.0035) for a in np.linspace(0, 2 * math.pi, 72, endpoint=False)], 0.0011, 5, True, True)
    # The boss: a soft pad, wider above than below, a fine groove round it.
    boss_w, boss_h = s.get("boss", (0.060, 0.050))

    def boss(a, b, c):
        w = boss_w - 0.16 * np.clip(-b, 0, 1) + 0.05 * np.clip(b, 0, 1)
        d = [np.abs(a) - w + 0.026, np.abs(b) - boss_h + 0.026]
        q = np.sqrt(np.maximum(d[0], 0) ** 2 + np.maximum(d[1], 0) ** 2 + 1e-9) + np.minimum(np.maximum(d[0], d[1]), 0) - 0.026
        top = c - (0.018 - 1.3 * a * a - 1.6 * b * b)
        return F.smax(F.smax(q, top, 0.018), -0.030 - c, 0.012)
    fld = F.Field(lambda x, y, z: boss(x, y, z), ((-.09, -.08, -.04), (.09, .08, .03)), 0.0045 * (1.8 if FAST else 1))
    b = fld.mesh(0, MAT["Soft"])
    fld.forget()
    cp_thin(b, 3000)
    by_field(b, boss)
    place(b, hub, A, B, C)
    I.add(b, True)
    I.disc("Strip", 0.0165, 0.004, (0, 0, 0), (0, 0, 1), 36, 0.001, True)
    place(I.wheel[-1], np.array(P(0, 0.002, 0.0175)), A, B, C, np.array(I.at(0, 0, 0)))
    I.disc("Black", 0.0145, 0.0052, (0, 0, 0), (0, 0, 1), 36, 0.001, True)
    place(I.wheel[-1], np.array(P(0, 0.002, 0.0175)), A, B, C, np.array(I.at(0, 0, 0)))
    # The spokes: one to each side, a double one down.
    def spoke(p, q, w0, w1, mat, thick=0.011, c0=0.002, c1=-0.002, sag=0.0):
        p, q = np.array(p, float), np.array(q, float)
        d = (q - p) / np.linalg.norm(q - p)
        nn = np.array((-d[1], d[0]))
        rows = []
        for v in np.linspace(0, 1, 14):
            w = (w0 + (w1 - w0) * v) * (1 - 0.18 * math.sin(math.pi * v)) / 2
            mid = p + (q - p) * v
            c = c0 + (c1 - c0) * v - sag * math.sin(math.pi * v)
            e = 0.0032
            sec = [(-w, -thick / 2), (-w, thick / 2 - e), (-w + e, thick / 2), (-w * 0.4, thick / 2 + 0.0012), (w * 0.4, thick / 2 + 0.0012), (w - e, thick / 2), (w, thick / 2 - e), (w, -thick / 2), (-w, -thick / 2)]
            rows.append([to(np.array((*(mid + nn * a), c + h))) for a, h in sec])
        o = grid_mesh("spoke", rows, [[0] * 8] * 13, [mat], True)
        return I.add(shade(o, 35), True)
    for q in (1, -1):
        spoke((q * 0.045, 0.002), (q * (R - 0.004), 0.010), 0.066, 0.046, "Strip")
        # The keys on it.
        x = q * (boss_w + 0.5 * (R - 0.014 - boss_w))
        kb = 0.0055
        I.disc("Black", 0.0225, 0.0075, (0, 0, 0), (0, 0, 1), 36, 0.0015, True)
        place(I.wheel[-1], np.array(P(x, 0.006, kb + 0.001)), A, B, C, np.array(I.at(0, 0, 0)))
        I.disc("Plastic", 0.0085, 0.0095, (0, 0, 0), (0, 0, 1), 28, 0.002, True)
        place(I.wheel[-1], np.array(P(x, 0.006, kb + 0.0014)), A, B, C, np.array(I.at(0, 0, 0)))
        for a, bb in ((0, 0.0155), (0, -0.0155), (0.0155, 0), (-0.0155, 0)):
            I.disc("Glow", 0.0016, 0.0010, (0, 0, 0), (0, 0, 1), 10, 0, True)
            place(I.wheel[-1], np.array(P(x + a, 0.006 + bb, kb + 0.0048)), A, B, C, np.array(I.at(0, 0, 0)))
        spoke((q * 0.012, -0.036), (q * 0.030, -(R - 0.013)), 0.022, 0.018, "Strip", 0.010, -0.002, -0.001)
    # The column in its shroud, the stalks: these stand still.
    col = lambda a, b, c: tuple(to(np.array((a, b, c), float)))
    o = []
    rows = []
    for c, w, h in ((-0.026, 0.030, 0.030), (-0.030, 0.038, 0.036), (-0.045, 0.043, 0.041), (-0.095, 0.046, 0.046), (-0.170, 0.050, 0.052)):
        rows.append([to(np.array((w * math.cos(a), -0.006 + h * math.sin(a), c))) for a in np.linspace(0, 2 * math.pi, 25)])
    o = grid_mesh("column", rows, [[0] * 24] * 4, ["Plastic"], False)
    weld(o)
    I.add(shade(o, 50))
    for q in s.get("stalks", (1, -1)):
        line = [col(q * a, b, c) for a, b, c in ((0.030, 0.004, -0.050), (0.070, 0.006, -0.050), (0.110, 0.010, -0.047), (0.128, 0.012, -0.045), (0.134, 0.0125, -0.0445), (0.165, 0.016, -0.041), (0.170, 0.0165, -0.0405))]
        I.tube("Plastic", line, [0.0085, 0.0070, 0.0068, 0.0072, 0.0098, 0.0100, 0.0060], 12)
        end = np.array(line[-1]) + (np.array(line[-1]) - np.array(line[-2])) * 0.10
        I.tube("Strip", [line[-1], tuple(end)], [0.0062, 0.0050], 12)


def place(o, at, A, B, C, off=(0, 0, 0)):
    """A mesh made round 0 in the wheel's plane, put on the wheel."""
    M = np.stack([A, B, C], 1)
    me = o.data
    loops = [np.array(l.normal) for l in me.corner_normals] if False else [np.array(n.vector) for n in me.corner_normals]
    for v in me.vertices:
        v.co = tuple(np.asarray(at) + M @ (np.array(v.co) - np.asarray(off)))
    me.update()
    me.normals_split_custom_set([tuple(M @ n) for n in loops])


def by_place(o, pick):
    """Other materials by where a face lies: pick(centre) a name or None."""
    names = [m.name for m in o.data.materials]
    for p in o.data.polygons:
        n = pick(p.center, p.normal)
        if n and names[p.material_index] != n:
            if n not in names:
                o.data.materials.append(MAT[n])
                names.append(n)
            p.material_index = names.index(n)


def seats(I):
    """The front seats and the bench behind: cushions with raised sides, seams, headrests on two posts, the belts."""
    s = I.s
    x0, us, zs = s["seat"]
    w = s.get("seat_w", 0.25)
    t = math.radians(16)
    sew = lambda v, at, e=0.0065: np.exp(-(((v - at) / e) ** 2))

    def blob(c, h, r, tilt=0.0):
        g = shapes.blob(c, h, r, tilt)
        return lambda a, u, z: g(a, -u, z)

    def group(x0, us, zs, w, inner, posts, rear=False):
        cush = blob((0, -(us - 0.24), zs), (w, 0.255, 0.072), 0.055)
        back = blob((0, -(us + 0.06), zs + 0.35), (w - 0.012, 0.062, 0.335), 0.055, t)
        head = blob((0, -(us + 0.165), zs + 0.755), (0.128, 0.046, 0.088), 0.042, t)
        cs, sn = math.cos(t), math.sin(t)

        def f(X, u, z):
            a = np.abs(X) - x0 if x0 else X
            b = np.abs(a)
            # The sides stand up: of the cushion beside the thighs, of the back beside the ribs.
            y = -(u - (us + 0.06))
            Z = z - (zs + 0.35)
            along, out = -y * sn + Z * cs, y * cs + Z * sn   # up the back; ahead of its middle
            side = smooth(inner - 0.02, w - 0.03, b) * (1 - smooth(w - 0.03, w + 0.02, b) * 0.4)
            f1 = cush(a, u, z - 0.034 * side * smooth(us + 0.05, us - 0.10, u) * (0 if rear else 1))
            f1 = f1 + 0.006 * sew(b, inner) + 0.004 * (sew(u, us - 0.13) + sew(u, us - 0.30)) * (b < inner) - 0.010 * np.exp(-((b - inner * 0.5) / (inner * 0.45)) ** 2) * 0.4
            f2 = back(a, u - 0.0 + 0.040 * side * (1 - smooth(0.18, 0.30, np.abs(along))) * (0 if rear else 1), z)
            f2 = f2 + 0.006 * sew(b, inner) + 0.004 * (sew(along, -0.10) + sew(along, 0.09)) * (b < inner)
            f3 = head(a, u, z) + 0.004 * sew(b, 0.090)
            return np.minimum(F.smin(f1, f2, 0.03), f3)
        return f

    def cut_at(o, lines):
        bm = bmesh.new()
        bm.from_mesh(o.data)
        for x in lines:
            bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(x, 0, 0), plane_no=(1, 0, 0), dist=1e-5)
        bm.to_mesh(o.data)
        bm.free()
    inner = w - 0.092
    f = group(x0, us, zs, w, inner, True)
    L = I.L

    def tidy(o):
        cut_at(o, [q * (x0 + e * inner) for q in (1, -1) for e in (1, -1)])
        def pick(c, n):
            b, u = abs(abs(c.x) - x0), L / 2 - c.y
            front = n.y > 0.05 or n.z > 0.55
            return "Cloth" if b < inner and front and c.z < zs + 0.66 else "Leather"
        by_place(o, pick)
    I.solid("Leather", f, ((-x0 - w - .02, us - 0.52, zs - 0.12), (x0 + w + .02, us + 0.36, zs + 0.90)), 0.0105, 22000, tidy=tidy)
    for q in (1, -1):
        for e in (0.055, -0.055):
            I.tube("Bright", [tuple(I.at(q * x0 + e, us + 0.118 + dv * 0.29, zs + 0.64 + dv)) for dv in (0.0, 0.05, 0.10)], 0.006, 10)
        # The base under the cushion, the adjusting lever.
        I.box("Plastic", (2 * w - 0.05, 0.46, 0.10), (q * x0, us - 0.22, zs - 0.105), bevel=0.02)
        # The belt: from the pillar over the shoulder's height down beside the seat, and its buckle by the console.
        pu, pz = s["pillar"], s["top"] + (0.36 if s["kind"] != "van" else 0.62)
        px = float(I.side_x(pu, pz)) - 0.012
        ribbon(I, q, [(px, pu, pz), (px - 0.004, pu + 0.01, pz - 0.18), (px - 0.006, pu + 0.03, pz - 0.40), (min(px, x0 + w + 0.05), pu + 0.03, zs - 0.02)])
        I.box("Plastic", (0.020, 0.050, 0.085), (q * (px - 0.004), pu, pz + 0.004), bevel=0.006)
        I.box("Rubber", (0.024, 0.034, 0.090), (q * (x0 - w + 0.004), us + 0.03, zs + 0.075), (0.25, 0, 0), 0.006)
        I.box("Glow", (0.014, 0.018, 0.004), (q * (x0 - w + 0.004), us + 0.045, zs + 0.121), (0.25, 0, 0), 0.001)
    if s.get("rear"):
        ur, zr = s["rear"]
        f2 = group(0, ur, zr, 0.62, 0.50, False, True)
        c1 = shapes.blob((0.38, 0, zr + 0.70), (0.120, 0.042, 0.065), 0.038, t)

        def g(X, u, z):
            heads = c1(X, -(u - (ur + 0.155)), z)
            body = f2(X, u, z)
            return np.minimum(np.where(z > zr + 0.655, 0.2, body), heads)
        I.solid("Leather", g, ((-0.66, ur - 0.52, zr - 0.12), (0.66, ur + 0.36, zr + 0.82)), 0.014, 8000,
                tidy=lambda o: (cut_at(o, (0.50, -0.50)), by_place(o, lambda c, n: "Cloth" if abs(c.x) < 0.50 and (n.y > 0.05 or n.z > 0.55) and c.z < zr + 0.62 else "Leather")))
        for x in (0.38, -0.38):
            for e in (0.05, -0.05):
                I.tube("Bright", [tuple(I.at(x + e, ur + 0.118 + dv * 0.29, zr + 0.60 + dv)) for dv in (0.0, 0.05)], 0.0055, 8)
        # The shelf or the boot's cover behind it.
        zz = zr + 0.36
        end = s["shelf"]
        I.loft(np.linspace(-0.62, 0.62, 9), lambda x: [(ur + 0.16, zz), (ur + 0.17, zz + 0.006), (end, zz + 0.012), (end + 0.02, zz - 0.02)], ["Carpet"] * 3)


def ribbon(I, q, pts):
    p = F.spline(np.array(pts), 8)
    w = 0.023
    rows = [[tuple(I.at(q * a, b - w, c)), tuple(I.at(q * a, b + w, c))] for a, b, c in p]
    o = grid_mesh("belt", rows, [[0]] * (len(rows) - 1), ["Belt"], q > 0)
    I.add(shade(o, 60))


def console(I):
    """Between the seats: from under the dashboard to the armrest, with the lever or two trays, two holes for a cup."""
    s = I.s
    if s["kind"] == "van":
        return
    tes = s["kind"] == "tesla"
    u0, u1, top = I.face(0) - 0.12, s["seat"][1] + 0.22, s["console"]
    W = 0.108
    ua = u1 - 0.36   # the armrest's front
    nose = I.face(0) + (0.02 if tes else 0.0)
    if tes:
        crest = lambda u: top + 0.030 * float(smooth(nose + 0.20, nose - 0.02, u))
    else:
        crest = lambda u: top + (I.crown(0) - 0.27 - top) * float(smooth(nose + 0.24, nose - 0.01, u))
    U = np.concatenate([np.linspace(u0, ua, 26), [ua + 0.001, ua + 0.004, ua + 0.012], np.linspace(ua + 0.025, u1 - 0.03, 8), [u1 - 0.012, u1 - 0.003, u1]])
    names = ["Plastic", "Plastic", "Plastic", "Plastic", "Black", "Black", "Black", "Plastic", "Plastic", "Plastic", "Plastic"]
    P, M = [], []
    mats = ["Plastic", "Black", "Leather"]
    for u in U:
        arm = u > ua + 0.0005
        z = crest(u)
        if arm:
            e = min(1.0, (u - ua) / 0.012, max((u1 - u) / 0.03, 0.0) + 0.0)
            z = z + 0.052 * math.sqrt(max(0.0, 1 - (1 - min(e, 1)) ** 2))
        w = W + 0.010 * float(smooth(nose + 0.1, nose - 0.05, u))
        fl = s["floor"] - 0.02
        sec = [(-w - 0.012, fl), (-w - 0.004, z - 0.10), (-w, z - 0.020), (-w + 0.005, z - 0.006), (-w + 0.014, z), (-0.05, z + (0.004 if arm else 0)), (0.05, z + (0.004 if arm else 0)), (w - 0.014, z), (w - 0.005, z - 0.006), (w, z - 0.020), (w + 0.004, z - 0.10), (w + 0.012, fl)]
        P.append([tuple(I.at(a, u, b)) for a, b in sec])
        M.append([0, 0 if not arm else 0, 2 if arm else 0, 2 if arm else 0, 2 if arm else 1, 2 if arm else 1, 2 if arm else 1, 2 if arm else 0, 2 if arm else 0, 0, 0])
    I.add(shade(clean(grid_mesh("console", P, M, mats)), 34))
    zt = lambda u: crest(u)
    up = lambda u: (0, -1, (crest(u - 0.02) - crest(u + 0.02)) / 0.04)
    cups = (ua - 0.115,) if not tes else (ua - 0.080,)
    for uc in cups:
        for q in (1, -1):
            frame(I, "Strip", (q * 0.046, uc, zt(uc) + 0.0005), (1, 0, 0), (0, 1, 0), 0.080, 0.080, 0.0399, 0.004, 0.058, 0.0025)
    if tes:
        # Two trays side by side for the telephones, ahead of the cups.
        uc = nose + 0.155
        for q in (1, -1):
            n = up(uc)
            I.box("Leather", (0.082, 0.170, 0.006), (q * 0.047, uc, zt(uc) + 0.004), (math.atan(n[2]), 0, 0), 0.003, 3)
    else:
        # The lever in its sleeve, the plate round it; behind it the handbrake's switch.
        ug = nose + 0.205
        z = zt(ug)
        n = up(ug)
        rot = (math.atan(n[2]), 0, 0)
        I.box("Black", (0.090, 0.130, 0.005), (0, ug, z + 0.002), rot, 0.003, 3)
        rows = []
        for h, r, sq in ((0.004, 0.036, 0.5), (0.012, 0.034, 0.55), (0.028, 0.026, 0.7), (0.046, 0.017, 0.9), (0.058, 0.0115, 1), (0.070, 0.0100, 1)):
            rows.append([tuple(I.at(r * math.copysign(abs(math.cos(a)) ** sq, math.cos(a)) * (1 + 0.04 * math.sin(6 * a) * (r > .02)), ug + 0.005 - 0.25 * h + r * 1.15 * math.copysign(abs(math.sin(a)) ** sq, math.sin(a)), z + h)) for a in np.linspace(0, 2 * math.pi, 33)])
        o = grid_mesh("sleeve", rows, [[0] * 32] * 5, ["Leather"], False)
        weld(o)
        I.add(shade(o, 50))
        k = lambda X, u, zz: np.sqrt((X / 0.0225) ** 2 + ((u - (ug - 0.020)) / 0.027) ** 2 + ((zz - (z + 0.093)) / 0.0290) ** 2 + 1e-9) * 0.0225 - 0.0225
        I.solid("Leather", k, ((-.03, ug - .06, z + .05), (.03, ug + .02, z + .13)), 0.004, 900)
        I.disc("Strip", 0.0125, 0.006, (0, ug - 0.017, z + 0.069), (0, 0.25, 1), 24, 0.001)
        I.box("Glow", (0.010, 0.0012, 0.0006), (0, ug - 0.006, z + 0.1195), (0.3, 0, 0), 0)
        I.box("Plastic", (0.026, 0.036, 0.008), (-0.028, ug + 0.095, zt(ug + 0.095) + 0.004), (0, 0, 0), 0.003)
        I.box("Glow", (0.008, 0.0014, 0.0006), (-0.028, ug + 0.095, zt(ug + 0.095) + 0.0082), (0, 0, 0), 0)
        I.box("Plastic", (0.026, 0.036, 0.008), (0.028, ug + 0.095, zt(ug + 0.095) + 0.004), (0, 0, 0), 0.003)


def roof_z(I, X, u, t=0.045):
    X, u = np.broadcast_arrays(np.asarray(X, float), np.asarray(u, float))
    lo, hi = np.full(X.shape, I.s["top"] + 0.10), np.full(X.shape, I.k["H"] + 0.05)
    for _ in range(26):
        mid = (lo + hi) / 2
        inn = I.f(np.abs(X), I.L / 2 - u, mid) + t < 0
        lo, hi = np.where(inn, mid, lo), np.where(inn, hi, mid)
    return lo


def on_roof(I, mat, X, u, w, l, r, thick, off=0.0):
    """A flat pad against the ceiling, its corners round."""
    rows = []
    ring = rounded(w, l, r, 6)
    ring = ring + ring[:1]
    for k, d in ((1.0, -0.004), (1.0, thick * 0.6), (1 - 0.004 / max(w, l) * 4, thick * 0.92), (1 - 0.02 / max(w, l) * 4, thick), (0.55, thick), (0.0, thick)):
        a = np.array(ring) * k
        z = roof_z(I, X + a[:, 0], u + a[:, 1]) - off - d
        rows.append(I.at(X + a[:, 0], u + a[:, 1], z))
    o = grid_mesh("pad", rows, [[0] * (len(ring) - 1)] * 5, [mat], False)
    weld(o)
    return I.add(shade(o, 45))


def overhead(I):
    """The sun visors, the lamp between them, the grips over the doors, the inside mirror."""
    s = I.s
    u = s["visor"]
    for q in (1, -1):
        on_roof(I, "Lining", q * (s["x"] - 0.02), u, 0.40, 0.150, 0.022, 0.017, 0.006)
        I.tube("Plastic", [tuple(I.at(q * (s["x"] + 0.18 - v), u - 0.071, float(roof_z(I, q * (s["x"] + 0.18 - v), u - 0.071)) - 0.018)) for v in (0, 0.02, 0.36, 0.38)], [0.004, 0.0055, 0.0055, 0.004], 8)
    if s["kind"] != "tesla":
        on_roof(I, "Plastic", 0, u + 0.09, 0.15, 0.10, 0.02, 0.014)
        for q in (1, -1):
            on_roof(I, "Glow", q * 0.036, u + 0.10, 0.05, 0.05, 0.012, 0.0195)
            # The grips over the doors.
        x = float(I.side_x(s["pillar"] - 0.30, s["grip"])) - 0.004
        for q in (1,) if s["kind"] != "van" else (1,):
            line = [(x + 0.01, s["pillar"] - 0.42, s["grip"]), (x - 0.028, s["pillar"] - 0.405, s["grip"] - 0.012), (x - 0.036, s["pillar"] - 0.36, s["grip"] - 0.016), (x - 0.036, s["pillar"] - 0.27, s["grip"] - 0.016), (x - 0.028, s["pillar"] - 0.225, s["grip"] - 0.012), (x + 0.01, s["pillar"] - 0.21, s["grip"])]
            I.tube("Lining", [tuple(I.at(q * a, b, c)) for a, b, c in F.spline(np.array(line), 5)], 0.0085, 10)


def rails(I, g):
    """A car with a glass roof: its pillars and the rails over the doors lined in cloth, the bars across between the panes."""
    s, k, L = I.s, I.k, I.L
    xs, us = [p[0] for p in g["top"]], [p[1] for p in g["top"]]
    deck, roof = k["deck"], k["roof"]
    u0, u1 = 1.43, 2.17 if k is ts.MODEL_Y else 2.12
    a0, a1 = float(deck(u0)) + 0.012, float(roof(u1)) - 0.095

    def low(u):
        if u < u0:
            return float(deck(u)) - 0.01
        return (a0 + (a1 - a0) * (u - u0) / (u1 - u0) if u < u1 else float(roof(u)) - 0.095) + 0.012
    depth = np.array([0.006, 0.026, 0.040, 0.046, 0.048, 0.048, 0.046, 0.040, 0.026, 0.006])
    m = len(depth)
    for q in (1, -1):
        rows = []
        for u in np.concatenate([np.linspace(u0 - 0.06, 2.3, 32), np.linspace(2.36, 4.30, 40)]):
            xa = float(np.interp(u, us[1:], xs[1:])) - 0.022
            za = float(roof_z(I, xa, u, 0.006))
            zb = min(low(u), za - 0.03)
            xb = float(I.side_x(u, zb, 0.006))
            cx, cz = 0.30, zb - 0.12
            th = np.linspace(math.atan2(za - cz, xa - cx), math.atan2(zb - cz, xb - cx), m)
            def out(depth):
                lo, hi = np.zeros(m), np.full(m, 1.2)
                for _ in range(28):
                    r = (lo + hi) / 2
                    inn = I.f(np.abs(cx + r * np.cos(th)), np.full(m, L / 2 - u), cz + r * np.sin(th)) + depth < 0
                    lo, hi = np.where(inn, r, lo), np.where(inn, hi, r)
                return lo
            lo = np.maximum(out(depth), out(0.006) - depth * 1.5)
            rows.append(I.at(q * (cx + lo * np.cos(th)), np.full(m, u), cz + lo * np.sin(th)))
        o = grid_mesh("rail", rows, [[0] * (m - 1)] * (len(rows) - 1), ["Lining"], q < 0)
        I.add(shade(o, 50))
        for (p0, z0), (p1, z1), w in g["pillars"]:
            rows = []
            top = low((p0 + p1) / 2) + 0.03
            belt = float(s["belt"]((p0 + p1) / 2))
            Z = np.unique(np.concatenate([np.linspace(s["floor"] + 0.02, belt - 0.05, 8), np.linspace(belt - 0.05, belt + 0.01, 7), np.linspace(belt + 0.01, top, 12)]))
            gap = (s["door"][1], s["door2"][0])
            for z in Z:
                # Under the windows a hard post that fills the gap between the two doors' cards.
                post = float(smooth(belt + 0.01, belt - 0.05, z))
                c = p0 + (p1 - p0) * max(0.0, z - z0) / (z1 - z0)
                uu = (c + np.linspace(-0.5, 0.5, 8) * (w + 0.036)) * (1 - post) + np.linspace(gap[0] - 0.012, gap[1] + 0.012, 8) * post
                t = np.array([0.006, 0.030, 0.044, 0.048, 0.048, 0.044, 0.030, 0.006]) * (1 - post) + (0.045 + np.array([-0.004, 0.022, 0.034, 0.038, 0.038, 0.034, 0.022, -0.004])) * post
                rows.append(I.at(q * np.array([float(I.side_x(a, z, b)) for a, b in zip(uu, t)]), uu, np.full(8, z)))
            I.add(shade(grid_mesh("pillar", rows, [[1 if (a + b) / 2 < belt else 0] * 7 for a, b in zip(Z[:-1], Z[1:])], ["Lining", "Plastic"], q < 0), 50))
    for ub, w, bow in g["bars"]:
        x = float(np.interp(ub, us, xs)) - 0.03
        rows = []
        for t in np.linspace(-1, 1, 21):
            uu = ub + bow * t * t + np.linspace(-0.5, 0.5, 8) * (w + 0.05)
            d = np.array([0.006, 0.024, 0.036, 0.040, 0.040, 0.036, 0.024, 0.006])
            rows.append(I.at(np.full(8, x * t), uu, np.array([float(roof_z(I, x * t, a, b)) for a, b in zip(uu, d)])))
        I.add(shade(grid_mesh("bar", rows, [[0] * 7] * 20, ["Lining"], False), 50))


def pedals(I):
    s = I.s
    x, (u, z) = -s["x"], s["pedals"]
    I.box("Rubber", (0.052, 0.016, 0.130), (x + 0.105, u - 0.005, z - 0.01), (-0.55, 0, 0.0), 0.005)
    I.box("Rubber", (0.080, 0.016, 0.062), (x - 0.010, u + 0.010, z + 0.015), (-0.55, 0, 0), 0.005)
    for i in range(4):
        I.box("Bright", (0.066, 0.004, 0.005), (x - 0.010, u + 0.0165 - 0.006 * i + 0.009, z + 0.036 - 0.013 * i), (-0.55, 0, 0), 0.001, 1)
        I.box("Bright", (0.040, 0.004, 0.005), (x + 0.105, u + 0.022 - 0.0150 * i, z + 0.030 - 0.025 * i), (-0.55, 0, 0), 0.001, 1)
    I.box("Plastic", (0.075, 0.020, 0.170), (x - 0.185, u + 0.03, z - 0.05), (-0.75, 0, 0), 0.006)
    # Mats on the floor.
    for q in (1, -1):
        rows = []
        ring = rounded(0.42, 0.50, 0.05, 5)
        ring = ring + ring[:1]
        for k, d in ((1, 0.0), (1, 0.008), (0.985, 0.011), (0.96, 0.009), (0.02, 0.009)):
            rows.append([tuple(I.at(q * s["x"] + a * k, u + 0.36 + b * k, s["floor"] + d)) for a, b in ring])
        o = grid_mesh("mat", rows, [[1] * (len(ring) - 1), [1] * (len(ring) - 1), [1] * (len(ring) - 1), [0] * (len(ring) - 1)], ["Carpet", "Rubber"], True)
        weld(o)
        I.add(shade(o, 45))


# ---- Glass.

def sheet(I, name, A, B, point, normal_out):
    """A pane as an even net over the opening and past it (the lining hides its edges): its numbers are metres across (as seen from inside, to the right) and up."""
    P = np.array([[point(a, b) for b in B] for a in A], float)
    n, m = len(A), len(B)
    o = grid_mesh(name, P, [[0] * (m - 1)] * (n - 1), ["Pane"])
    d = np.array(o.data.polygons[(n // 2) * (m - 1) + m // 2].normal)
    if d @ np.array(normal_out) > 0:  # its face to the inside
        o.data.flip_normals()
    uv = o.data.uv_layers.new(name="UVMap")
    for lp, l in zip(uv.data, o.data.loops):
        i, j = divmod(l.vertex_index, m)
        lp.uv = (A[i], B[j])
    for p in o.data.polygons:
        p.use_smooth = True
    return o


def panes(I):
    s, k, L = I.s, I.k, I.L
    t = 0.006
    (u0, z0), (u1, z1) = k["screen"]
    slope = math.hypot(u1 - u0, z1 - z0)
    up = (z1 - z0) / slope
    b1 = slope * 1.02
    w = s["glass"]
    def front(a, b):
        z = z0 + b * up
        u = float(I.front_u(a, z, t, s["face"] + 0.75 if z > s["top"] + 0.02 else u0 + 0.35 + 0.3 * (a / 0.7) ** 2))
        return I.at(a, u, z)
    A, B = np.linspace(-w, w, 33), np.linspace(-0.02, b1, 21)
    o = sheet(I, "Windscreen", A, B, front, (0, 1, 0.5))
    I.nodes.append((o, "Windscreen", {"wipers": s["wipers"], "size": [round(w, 3), round(b1, 3)]}))
    belt = s["belt"]
    top = lambda u: float(roof_z(I, 0.5, u, 0.02))
    for q, n in ((-1, "SideL"), (1, "SideR")):
        for (a, b, nm) in ((*s["side"], n), *(((*s["side2"], n + "2"),) if "side2" in s else ())):
            us = np.linspace(a, b, 17)
            hs = np.linspace(-0.03, s["high"], 9)
            z = lambda u, h: float(belt(u)) + h * (min(top(u) - 0.01, k["H"]) - float(belt(u))) / s["high"]
            def side(v, h):
                u = v * q if False else (v if q > 0 else -v)
                zz = z(u, h)
                return I.at(q * float(I.side_x(u, zz, t)), u, zz)
            o = sheet(I, nm, us if q > 0 else -us[::-1], hs, side, (q, 0, 0))
            I.nodes.append((o, nm, {}))
    if k["name"] != "van":
        (ub, zb), (uc, zc) = k["back"] if k["back"][0][1] > k["back"][1][1] else k["back"][::-1]
        ub = s.get("back", (k["back"][0], k["back"][1]))
        (ut, zt), (ul, zl) = ub
        def back(a, h):
            zz = zl + (zt - zl) * h / s["backh"]
            lo, hi = ut - 0.6, L
            for _ in range(26):
                mid = (lo + hi) / 2
                if float(I.f(np.array(abs(a)), np.array(L / 2 - mid), np.array(zz))) + t < 0:
                    lo = mid
                else:
                    hi = mid
            return I.at(-a, lo, zz)
        o = sheet(I, "Rear", np.linspace(-0.66, 0.66, 15), np.linspace(0, s["backh"], 9), back, (0, -1, 0.4))
        I.nodes.append((o, "Rear", {}))
    if s["kind"] == "tesla":
        a, b = s["sky"]
        o = sheet(I, "Roof", np.linspace(-0.62, 0.62, 13), np.linspace(a, b, 25), lambda x, u: I.at(x, u, float(roof_z(I, x, u, t))), (0, 0, 1))
        I.nodes.append((o, "Roof", {}))


def mirrors(I):
    """The door mirrors: a smooth shell in the car's paint with the glass set in it; the inside mirror by the top of the windscreen."""
    s, L = I.s, I.L
    u, z, (a, b, h), out, foot_z = s["mirror"]
    X0 = float(I.side_x(u, foot_z, 0.0))
    cx = X0 + out + a
    r = min(b, h) * 0.85
    shell = shapes.blob((cx, 0, z), (a, b, h), r)
    lean = lambda X, uu: (u - uu) + 0.16 * (np.abs(X) - cx) + b * 0.45
    body = lambda X, uu, zz: shell(np.abs(X), u - uu, zz)
    solid = lambda X, uu, zz: F.smax(body(X, uu, zz), -lean(X, uu), 0.010)
    box = ((-cx - a - .01, u - b - .01, z - h - .01), (cx + a + .01, u + b + .01, z + h + .01))
    mat = "Soft" if s["kind"] == "van" else "Paint"
    I.solid(mat, solid, box, 0.006, 5000)
    foot = shapes.blob(((X0 + cx) / 2 - 0.02, 0, (foot_z + z - h) / 2 + 0.012), ((cx - X0) / 2 + 0.02, 0.028, 0.016 + abs(z - h - foot_z) / 2), 0.014)
    I.solid("Black", lambda X, uu, zz: foot(np.abs(X), u - uu, zz), ((-cx, u - .1, foot_z - .08), (cx, u + .1, z)), 0.008, 900)
    # The glass: a flat plate a little inside the edge.
    d = 1 / math.sqrt(1 + 0.16 ** 2)
    for q, name in ((-1, "MirrorL"), (1, "MirrorR")):
        nrm = np.array((-q * 0.16 * d, -d, 0.0))    # backwards, a little towards the car
        right = np.array((-nrm[1], nrm[0], 0.0))
        right = right if right[0] > 0 else -right      # to the right as you look at it
        c = I.at(q * cx, u + b * 0.45, z)
        W, H = 2 * a / d - 0.019, 2 * h - 0.017
        R = min(r * 0.80, H * 0.46)
        up = np.array((0, 0, 1.0))
        rows = []
        for e, o in ((0.004, -0.004), (0.004, 0.0012), (0.0, 0.0030), (-0.0055, 0.0030), (-0.0068, 0.0016), (-0.0072, -0.003)):
            ring = rounded(W + 2 * e, H + 2 * e, R + e, 8)
            rows.append([tuple(c + right * p + up * v + nrm * o) for p, v in ring + ring[:1]])
        o = grid_mesh("bezel", rows, [[0] * (len(rows[0]) - 1)] * 5, ["Rubber"], True)
        weld(o)
        I.add(shade(o, 40))
        W, H = W - 0.013, H - 0.013
        I.nodes.append((glass(name, c + nrm * 0.0008, right, up, W, H, R - 0.0065), name, {"w": W, "h": H, "at": [*c], "n": [*nrm]}))
    I.old_mirrors = [round(X0 + out - 0.035, 3), round(u - b - 0.03, 3), round(foot_z - 0.045, 3), round(u + b + 0.03, 3)]
    if "inside" in s:
        z, uu = s["inside"]
        eye = np.array(I.at(-s["x"], *s["eye"]))
        c = np.array(I.at(0, uu, z))
        far = np.array(I.at(0, *s["look"]))
        n = (eye - c) / np.linalg.norm(eye - c) + (far - c) / np.linalg.norm(far - c)
        n /= np.linalg.norm(n)
        right = np.cross(n, (0, 0, 1.0))
        right /= np.linalg.norm(right)
        right = right if right[0] > 0 else -right
        upv = np.cross(right, -n)
        upv = upv if upv[2] > 0 else -upv
        W, H = 0.232, 0.062
        rows = []
        for k, o in ((0.30, -0.030), (0.72, -0.027), (0.93, -0.019), (1.0, -0.008), (1.0, -0.001), (0.985, 0.0012), (0.965, 0.0004)):
            e = (1 - k) * min(W, H) * 0.9
            ring = rounded(W - e, H - e, max(0.018 - e * 0.3, 0.006), 6)
            ring = ring + ring[:1]
            rows.append([tuple(c + right * p + upv * v + n * o) for p, v in ring])
        o = grid_mesh("inside mirror", rows, [[0] * (len(rows[0]) - 1)] * 6, ["Black"], True)
        weld(o)
        I.add(shade(o, 40))
        I.nodes.append((glass("MirrorM", c + n * 0.0007, right, upv, W - 0.004, H - 0.004, 0.015), "MirrorM", {"w": W - 0.004, "h": H - 0.004, "at": [*c], "n": [*n]}))
        tip = c - n * 0.026
        uw = float(I.front_u(0, z + 0.022, 0.010, uu + 0.1))
        foot = np.array(I.at(0, uw, z + 0.022))
        I.tube("Black", [tuple(tip), tuple(tip * 0.7 + foot * 0.3 + np.array((0, 0.004, 0))), tuple(foot)], [0.009, 0.0075, 0.009], 12)
        I.box("Black", (0.040, 0.018, 0.044), (0, uw + 0.006, z + 0.022), (math.radians(-60), 0, 0), 0.008, 3)


def glass(name, c, right, up, w, h, r):
    ring = rounded(w, h, r, 8)
    pts = [tuple(c + right * a + up * b) for a, b in ring]
    o = F.to_object(name, pts, [tuple(range(len(pts)))])
    uv = o.data.uv_layers.new(name="UVMap")
    for lp, l in zip(uv.data, o.data.loops):
        a, b = ring[l.vertex_index]
        lp.uv = (a / w + 0.5, b / h + 0.5)
    o.data.materials.append(MAT["MirrorGlass"])
    return o


# ---- Each car's numbers (m; u from the front bumper, z up from the ground), as its own tool has them.
def common(k, kind, **kw):
    dk = k["deck"]
    return dict(dict(kind=kind, belt=lambda u: dk(u) + (0.012 if kind != "tesla" else 0.015), sill=0.36, x=0.37, high=0.42), **kw)


SPECS = {
    "hatch": common(KINDS["hatch"], "street", face=1.665, top=0.945, hub=(1.80, 0.92), rim=0.182, tilt=24, seat=(0.36, 2.42, 0.50), rear=(3.30, 0.50), shelf=3.86,
                    pillar=2.60, floor=0.345, pedals=(1.42, 0.45), console=0.60, visor=2.05, grip=1.372, eye=(2.28, 1.13), look=(4.00, 1.17), inside=(1.300, 1.850),
                    screen=(1.668, 1.008, 0.246, 0.128, 12), side=(1.38, 2.68), side2=(2.52, 3.68), glass=0.80, back=((3.885, 1.385), (4.165, 1.000)), backh=0.46,
                    door=(1.40, 2.555), door2=(2.63, 3.24), mirror=(1.60, 1.025, (0.100, 0.085, 0.066), 0.045, 0.975),
                    wipers=[[-0.60, 0.015, 0.60, 4, 88], [0.00, 0.005, 0.52, 3, 90]]),
    "estate": common(KINDS["estate"], "street", face=1.735, top=0.945, hub=(1.87, 0.92), rim=0.182, tilt=24, seat=(0.36, 2.48, 0.50), rear=(3.42, 0.50), shelf=4.30,
                     pillar=2.67, floor=0.345, pedals=(1.49, 0.45), console=0.60, visor=2.16, grip=1.376, eye=(2.35, 1.13), look=(4.50, 1.18), inside=(1.300, 1.930),
                     screen=(1.738, 1.008, 0.246, 0.128, 12), side=(1.46, 2.76), side2=(2.60, 4.40), glass=0.82, back=((4.395, 1.400), (4.600, 0.990)), backh=0.46,
                     door=(1.47, 2.625), door2=(2.70, 3.44), mirror=(1.68, 1.025, (0.100, 0.085, 0.066), 0.045, 0.975),
                     wipers=[[-0.61, 0.015, 0.61, 4, 88], [0.00, 0.005, 0.53, 3, 90]]),
    "van": common(KINDS["van"], "van", face=1.425, top=1.240, hub=(1.56, 1.22), rim=0.182, tilt=48, x=0.47, seat=(0.47, 2.08, 0.86), seat_w=0.26,
                  pillar=2.30, floor=0.525, pedals=(1.14, 0.70), console=0.8, visor=1.80, grip=1.90, high=0.90, sill=0.55, eye=(1.95, 1.60), look=(2.4, 1.7),
                  screen=(1.420, 1.305, 0.246, 0.128, 16), side=(1.02, 2.36), glass=0.90, dials=34,
                  door=(1.22, 2.285), mirror=(1.42, 1.395, (0.105, 0.075, 0.150), 0.060, 1.265),
                  wipers=[[-0.68, 0.02, 0.70, 4, 86], [0.02, 0.01, 0.62, 3, 88]]),
    "model-y": common(ts.MODEL_Y, "tesla", face=1.885, top=0.992, hub=(2.02, 0.905), rim=0.185, tilt=24, seat=(0.37, 2.80, 0.62), rear=(3.66, 0.62), shelf=4.30,
                      pillar=2.66, floor=0.345, pedals=(1.70, 0.47), console=0.655, visor=2.30, grip=1.45, eye=(2.405, 1.26), look=(4.30, 1.30), inside=(1.430, 2.010), boss=(0.054, 0.040), stalks=(-1,),
                      screen=(1.893, 1.0725, 0.345, 0.208, 12), side=(1.38, 2.72), side2=(2.55, 4.02), glass=0.88, back=((3.95, 1.482), (4.55, 1.244)), backh=0.46, sky=(2.00, 4.10),
                      door=(1.50, 2.560), door2=(2.64, 3.56), mirror=(1.735, 1.140, (0.106, 0.088, 0.062), -0.022, 1.076),
                      wipers=[[-0.66, 0.03, 0.66, 4, 86], [0.02, 0.02, 0.50, 3, 88]]),
    "model-3": common(ts.MODEL_3, "tesla", face=1.905, top=0.920, hub=(2.10, 0.860), rim=0.180, tilt=24, seat=(0.37, 2.86, 0.50), rear=(3.62, 0.50), shelf=4.20,
                      pillar=2.74, floor=0.320, pedals=(1.76, 0.43), console=0.545, visor=2.30, grip=1.28, eye=(2.578, 1.087), look=(4.05, 1.13), inside=(1.265, 2.060), boss=(0.054, 0.040), stalks=(),
                      screen=(1.963, 1.0025, 0.345, 0.208, 12), side=(1.44, 2.80), side2=(2.64, 4.06), glass=0.86, back=((3.70, 1.327), (4.4, 1.075)), backh=0.40, sky=(2.02, 4.10),
                      door=(1.54, 2.630), door2=(2.71, 3.50), mirror=(1.860, 1.038, (0.104, 0.086, 0.057), -0.020, 0.982),
                      wipers=[[-0.63, 0.03, 0.62, 4, 86], [0.02, 0.02, 0.49, 3, 88]]),
}


def lining(I, o):
    """What the cabin's own walls are made of: cloth over the ceiling and the pillars, hard below the windows, carpet on the floor."""
    s, L = I.s, I.L
    van = s["kind"] == "van"
    names = [m.name for m in o.data.materials]

    def pick(c, n):
        u = L / 2 - c.y
        old = names[o_poly[0]]
        if old == "Seal":
            # The windows' frames: cloth on what looks into the cabin, rubber round the glass.
            to = Vector((0, L / 2 - s["pillar"] + 0.25, s["top"] + 0.05)) - c
            return "Lining" if n.dot(to.normalized()) > 0.3 and c.z > s["top"] + 0.07 and s["kind"] == "street" else "Rubber"
        if n.z > 0.6 and c.z < s["floor"] + 0.12:
            return "Carpet"
        if u < s["face"] + 0.02 and c.z < s["top"] - 0.02:
            return "Carpet"
        if c.z > float(s["belt"](u)) + (0.05 if abs(n.z) > 0.5 or abs(c.x) > 0.6 and s["face"] < u < s["pillar"] - 0.1 else 0.02):
            return "Lining" if not (van and n.y > 0.7) else "Plastic"
        return "Plastic"
    o_poly = [0]
    new = {}
    ids = []
    for p in o.data.polygons:
        o_poly[0] = p.material_index
        n = pick(p.center, p.normal)
        ids.append(new.setdefault(n, len(new)))
    o.data.materials.clear()
    for n in new:
        o.data.materials.append(MAT[n])
    o.data.polygons.foreach_set("material_index", ids)
    return o


def bake(I, objs, blockers):
    """Red: the shade of what is close. Green: how much of the sky each corner sees through the glass. Blue: the screen's light on it."""
    rays = 24 if FAST else 56
    verts, polys = [], []
    for o in blockers:
        base = len(verts)
        verts += [v.co.copy() for v in o.data.vertices]
        polys += [[base + i for i in p.vertices] for p in o.data.polygons]
    tree = BVHTree.FromPolygons(verts, polys)
    dirs = cp._hemisphere(rays)
    lamp = Vector(I.at(0, I.s["screen"][0] + 0.10, I.s["screen"][1]))
    near = 0.40
    for o in objs:
        me = o.data
        acc = [Vector() for _ in me.vertices]
        for n, l in zip(me.corner_normals, me.loops):
            acc[l.vertex_index] += Vector(n.vector)
        R, G, B = [], [], []
        for v in me.vertices:
            n = acc[v.index]
            n = n.normalized() if n.length > 1e-9 else v.normal
            p = v.co + n * 0.0025
            t = Vector((1, 0, 0)) if abs(n.x) < 0.9 else Vector((0, 1, 0))
            a = n.cross(t).normalized()
            b = n.cross(a)
            hit = sky = 0.0
            for d in dirs:
                w = a * d.x + b * d.y + n * d.z
                loc, _, _, dist = tree.ray_cast(p, w, 6.0)
                if loc is None:
                    sky += 1 if w.z > -0.05 else 0.35      # the ground outside is darker than the sky
                elif dist < near:
                    hit += (1 - dist / near) ** 0.8
            R.append(1 - hit / rays)
            G.append(sky / rays)
            to = lamp - v.co
            q = to.length
            B.append(max(0.0, 0.25 + 0.75 * n.dot(to / max(q, 1e-6))) / (1 + (q / 0.30) ** 2))
        nb = [[] for _ in me.vertices]
        for e in me.edges:
            i, j = e.vertices
            nb[i].append(j)
            nb[j].append(i)
        for _ in range(2):
            R = [0.5 * v + 0.5 * sum(R[j] for j in q) / len(q) if q else v for v, q in zip(R, nb)]
            G = [0.5 * v + 0.5 * sum(G[j] for j in q) / len(q) if q else v for v, q in zip(G, nb)]
        at = me.color_attributes.new("Light", "FLOAT_COLOR", "POINT")
        for i in range(len(me.vertices)):
            at.data[i].color = (R[i], min(1.0, G[i]), min(1.0, B[i]), 1.0)
        me.color_attributes.active_color = at
        me.color_attributes.render_color_index = me.color_attributes.active_color_index


def drop_uv(o):
    while o.data.uv_layers:
        o.data.uv_layers.remove(o.data.uv_layers[0])


def outward(I):
    """The game draws the front of a face only. Rays from the four heads: a part they meet from behind is turned round."""
    s = I.s
    parts = I.parts + I.wheel
    eu, ez = s["eye"]
    heads = [(-s["x"], eu, ez), (s["x"], eu, ez), (-s["x"], eu, ez - 0.25)] + ([(q * 0.36, s["rear"][0] - 0.12, ez) for q in (-1, 1)] if "rear" in s else [])
    dirs = [Vector(d) for d in cp._hemisphere(1200 if FAST else 5000)]
    for turn in (True, False):
        verts, polys, whose = [], [], []
        for k, o in enumerate(parts):
            base = len(verts)
            verts += [v.co.copy() for v in o.data.vertices]
            for p in o.data.polygons:
                polys.append([base + i for i in p.vertices])
                whose.append(k)
        tree = BVHTree.FromPolygons(verts, polys)
        good, bad = [0] * len(parts), [0] * len(parts)
        for h in heads:
            e = Vector(I.at(*h))
            for d in dirs:
                for w in (d, -d):
                    _, n, i, _ = tree.ray_cast(e, w, 8.0)
                    if i is not None:
                        (good if n.dot(w) < 0 else bad)[whose[i]] += 1
        for k, o in enumerate(parts):
            if bad[k] > good[k] and turn:
                print(f"car_inside: {o.name} ({o.data.materials[0].name}) was inside out: {bad[k]} of {bad[k] + good[k]} rays")
                o.data.flip_normals()
                shade(o, o.get("angle", 40))
            elif bad[k] > 3 and not turn:
                print(f"car_inside: {o.name} ({o.data.materials[0].name}) is seen from behind by {bad[k]} of {bad[k] + good[k]} rays")


def make(name):
    k = KINDS[name]
    I = Inside(k, SPECS[name])
    c, walls, _ = shell_of(k)
    print("car_inside:", name, "lining", cp.triangles([walls]))
    cp_thin(walls, 5000 if FAST else 16000)
    c.shade(walls)
    lining(I, walls)
    I.add(walls)
    c.field.forget()
    for p in c.parts:
        F.remove(p)
    F.remove(c.body)
    s = I.s
    dash(I)
    for q in (-1, 1):
        door_card(I, q, *s["door"], True)
        if "door2" in s:
            door_card(I, q, *s["door2"], False)
    wheel(I)
    seats(I)
    console(I)
    overhead(I)
    if s["kind"] == "tesla":
        rails(I, c.open)
    pedals(I)
    panes(I)
    mirrors(I)
    outward(I)
    for o in I.parts + I.wheel:
        drop_uv(o)
    room = F.join(I.parts, "Room")
    turn = F.join(I.wheel, "Wheel")
    bake(I, [room, turn], [room, turn])
    report(name, room)
    report(name, turn)
    return I, room, turn


def report(name, o):
    per = {}
    for p in o.data.polygons:
        m = o.data.materials[p.material_index].name
        per[m] = per.get(m, 0) + len(p.vertices) - 2
    print(f"car_inside: {name} {o.name} {cp.triangles([o])} triangles ({', '.join(f'{m} {n}' for m, n in sorted(per.items(), key=lambda t: -t[1]))})")


def look(I, folder, name):
    """Cycles pictures from the driver's eyes, for looking at the models."""
    import car_studio
    if not bpy.context.scene.camera:
        car_studio.setup()
        bpy.ops.object.camera_add()
        bpy.context.scene.camera = bpy.context.active_object
    sc = bpy.context.scene
    cam = sc.camera
    cam.data.sensor_fit = "VERTICAL"
    cam.data.angle = math.radians(72)
    cam.data.clip_start = 0.02
    s = I.s
    sc.view_settings.exposure = float(os.environ.get("EXPOSURE", 1.6))
    for o, n, _ in I.nodes:
        o.hide_render = n in ("Windscreen", "Rear", "Roof") or n.startswith("Side")
    e = np.array(I.at(-s["x"], *s["eye"]))
    views = {"ahead": (0, -4), "down": (0, -32), "left": (66, -8), "right": (-43, -12), "back": (-150, -10), "up": (-20, 20), "lap": (-30, -45)}
    for v in (os.environ.get("VIEWS") or "ahead,down,left,right").split(","):
        yaw, pitch = views[v]
        cam.location = tuple(e)
        cam.rotation_euler = (math.radians(90 + pitch), 0, math.radians(yaw))
        sc.render.filepath = os.path.join(folder, f"{name}_{v}.png")
        bpy.ops.render.render(write_still=True)


car_build.start()
for n, v in STUFF.items():
    MAT[n] = material("in " + n, *v)
    MAT[n].name = n
MAT["Screen"] = MAT.get("Screen") or material("Screen", srgb("0a0c10"), 0.1)
MAT["MirrorGlass"] = material("MirrorGlass", (0.8, 0.8, 0.8), 0.02, 1.0)
MAT["Pane"] = material("Pane", (0.02, 0.02, 0.02), 0.02, 0.0, 0.05)
for n in ("Red", "Caliper"):
    MAT.setdefault(n, material(n, (0.5, 0.5, 0.5)))
for name in ONLY:
    I, room, turn = make(name)
    if PREVIEW:
        os.makedirs(PREVIEW, exist_ok=True)
        look(I, PREVIEW, name)
    objs = [room, turn] + [o for o, _, _ in I.nodes]
    if OUT != "-":
        hub = Vector(I.wheel_axis[0])
        for v in turn.data.vertices:
            v.co -= hub
        turn.location = hub
        for o, n, extra in I.nodes:
            o.name = o.data.name = n
            for a, b in extra.items():
                o[a] = b if isinstance(b, (int, float, str)) else __import__("json").dumps(b)
        room["old_mirrors"] = __import__("json").dumps(I.old_mirrors)
        room["half"] = I.L / 2
        bpy.ops.object.select_all(action="DESELECT")
        for o in objs:
            o.select_set(True)
        os.makedirs(OUT, exist_ok=True)
        path = os.path.join(OUT, name + ".glb")
        bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, export_apply=True, export_yup=True, export_texcoords=True,
                                  export_cameras=False, export_lights=False, export_extras=True, export_vertex_color="ACTIVE", export_all_vertex_colors=False,
                                  export_meshopt_compression_enable=True)
        print(f"car_inside: {os.path.basename(path)} {os.path.getsize(path)} bytes")
    for o in objs:
        F.remove(o)
