"""Build the seats and the table on the main house's terraces, in Blender (geometry only, no render).

Run (Blender 5, no window):
  blender -b -P tools/terrace_set.py -- web/public/models/terrace.glb [preview.png]

Our own models at the usual sizes of such things, no brands. One GLB with one object per thing, standing on its own origin,
its front towards +z in the GLB (Blender -Y); every point carries its colour with the shade that falls into its folds and
under it (rays against the thing itself and the ground), so the game needs no texture. Three materials: `soft` (weave, cloth,
wood), `steel` and `joint` (what shows between the table's boards, which the game lets go with the distance). The game places
them (web/src/world/terraceSet.ts), not on a phone.

- Lounge: a round basket seat for two, woven of flat strands over upright stakes, with a pad and two loose cushions.
- Table: an oval table of oiled wood on a black steel column.
- Chair: a thin steel frame with arms, a padded seat and back.
"""
import math
import os
import random
import sys

import bmesh
import bpy
from mathutils import Vector, noise
from mathutils.bvhtree import BVHTree

argv = sys.argv[sys.argv.index("--") + 1:]
OUT = argv[0]
PREVIEW = argv[1] if len(argv) > 1 else ""
rnd = random.Random(4)
for o in list(bpy.data.objects):
    bpy.data.objects.remove(o)


def linear(h):
    c = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in c)


def material(name, rough, metal):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Roughness"].default_value, b.inputs["Metallic"].default_value = rough, metal
    return m


SOFT, STEEL, JOINT = material("soft", 0.85, 0.0), material("steel", 0.45, 0.6), material("joint", 0.9, 0.0)


class Thing:
    """Points, faces, a colour per point and a material per face; smooth but for its hard edges."""

    def __init__(self, name):
        self.name, self.v, self.c, self.f, self.m = name, [], [], [], []

    def grid(self, rows, colour, mat=0, closed=False, flip=False):
        """Quads between rows of points; `colour`: one, or a function of the point's row, place and position."""
        base, n = len(self.v), len(rows[0])
        for i, row in enumerate(rows):
            for j, p in enumerate(row):
                self.v.append(Vector(p))
                self.c.append(colour(i, j, Vector(p)) if callable(colour) else colour)
        for i in range(len(rows) - 1):
            for j in range(n if closed else n - 1):
                k = (j + 1) % n
                q = [base + i * n + j, base + i * n + k, base + (i + 1) * n + k, base + (i + 1) * n + j]
                self.f.append(q[::-1] if flip else q)
                self.m.append(mat)
        return base

    def fan(self, ring, colour, mat=0, flip=False):
        base = len(self.v)
        self.v += [Vector(p) for p in ring]
        self.c += [colour] * len(ring)
        q = list(range(base, base + len(ring)))
        self.f.append(q[::-1] if flip else q)
        self.m.append(mat)

    def tube(self, points, r, colour, mat=1, n=8, cap=True):
        pts = [Vector(p) for p in points]
        rows, side = [], None
        for i, p in enumerate(pts):
            d = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
            side = (side - d * side.dot(d)).normalized() if side else d.cross(Vector((0, 0, 1)) if abs(d.z) < 0.9 else Vector((1, 0, 0))).normalized()
            up = side.cross(d)
            rows.append([p + r * (math.cos(2 * math.pi * j / n) * side - math.sin(2 * math.pi * j / n) * up) for j in range(n)])
        self.grid(rows, colour, mat, closed=True)
        if cap:
            self.fan(rows[0], colour, mat, True)
            self.fan(rows[-1], colour, mat)

    def cushion(self, w, d, h, place, colour, n=13, pinch=0.05, wrinkle=0.006, seam=True):
        """A stuffed cushion, w by d and h thick at its middle, its seam round the edge; `place` puts its own point in the world."""
        rows = {1: [], -1: []}
        edge = []
        for side in (1, -1):
            for i in range(n + 1):
                row = []
                for j in range(n + 1):
                    # Points closer together towards the edges, where it curves.
                    u, v = math.sin((i / n - 0.5) * math.pi), math.sin((j / n - 0.5) * math.pi)
                    full = max(0.0, (1 - abs(u) ** 3.2) * (1 - abs(v) ** 3.2)) ** 0.42
                    x = u * w / 2 * (1 - pinch * (1 - v * v))
                    y = v * d / 2 * (1 - pinch * (1 - u * u))
                    z = side * h / 2 * full
                    q = Vector((x * 9 + 3 * side, y * 9, w * 7))
                    z += wrinkle * noise.noise(q) * min(1, full * 2) + side * wrinkle * 0.6 * noise.noise(q * 2.7) * full
                    row.append(place(Vector((x, y, z))))
                rows[side].append(row)
            self.grid(rows[side], lambda i, j, p: tuple(k * (0.94 + 0.12 * noise.noise(p * 60)) for k in colour), 0, flip=side < 0)
        if seam:
            r = rows[1]
            edge = r[0] + [q[-1] for q in r[1:]] + r[-1][-2::-1] + [q[0] for q in r[-2:0:-1]]
            self.tube(edge + [edge[0]], 0.0045, tuple(k * 0.8 for k in colour), 0, 5, False)

    def done(self, reach=0.55, ground=True):
        """The object, its colours times the light that reaches each point: rays over the half sphere its face looks at."""
        me = bpy.data.meshes.new(self.name)
        me.from_pydata([tuple(p) for p in self.v], [], self.f)
        for m in (SOFT, STEEL, JOINT):
            me.materials.append(m)
        for poly, m in zip(me.polygons, self.m):
            poly.material_index, poly.use_smooth = m, True
        me.update()
        tree = BVHTree.FromPolygons(self.v, self.f)
        rays = []
        for i in range(48):
            z = 1 - (i + 0.5) / 48
            a = i * 2.39996
            rays.append(Vector((math.sqrt(1 - z * z) * math.cos(a), math.sqrt(1 - z * z) * math.sin(a), z)))
        colours = me.color_attributes.new("Color", "FLOAT_COLOR", "POINT")
        for i, vert in enumerate(me.vertices):
            n = vert.normal.copy()
            t = n.cross(Vector((0, 0, 1)) if abs(n.z) < 0.9 else Vector((1, 0, 0))).normalized()
            b = n.cross(t)
            lit = total = 0.0
            for r in rays:
                d = t * r.x + b * r.y + n * r.z
                w = r.z + 0.15
                total += w
                hit = tree.ray_cast(vert.co + n * 0.004 + d * 0.002, d, reach)
                gone = 1 - hit[3] / reach if hit[0] is not None else 0
                if ground and d.z < -0.01:
                    far = vert.co.z / -d.z
                    gone = max(gone, 0.75 * (1 - far / reach) if far < reach else 0)
                lit += w * (1 - gone)
            shade = 0.12 + 0.88 * (lit / total) ** 1.25
            c = self.c[i]
            colours.data[i].color = (c[0] * shade, c[1] * shade, c[2] * shade, 1)
        me.color_attributes.active_color = colours
        me.set_sharp_from_angle(angle=math.radians(42))
        obj = bpy.data.objects.new(self.name, me)
        bpy.context.scene.collection.objects.link(obj)
        me.calc_loop_triangles()
        print(f"{self.name}: {len(me.loop_triangles)} triangles")
        return obj


def lounge():
    """A basket seat for two: 1.62 m wide, 1.02 m deep, its rim 0.80 m high behind and 0.40 m in front."""
    t = Thing("Lounge")
    A, B = 0.81, 0.51
    weave, dark, pad, green = linear("#5b4232"), linear("#241a14"), linear("#39403a"), linear("#3f4f3d")

    def rim(a):  # a: 0 at the right hand, turning over the back (+y)
        s = 0.5 + 0.5 * math.sin(a)
        return 0.40 + 0.40 * s ** 1.3

    def shell(a, k, out=0.0):
        """The basket's skin at angle a, k from the foot (0) to the rim (1)."""
        z = 0.035 + (rim(a) - 0.035) * k
        swell = 0.80 + 0.20 * math.sin(min(1, z / 0.42) * math.pi / 2) - 0.10 * max(0, k - 0.62) ** 2 / 0.144
        c, s = math.cos(a), math.sin(a)
        e = 2 / 2.5  # a superellipse: rounder than a box, fuller than an ellipse
        x, y = math.copysign(abs(c) ** e, c) * A * swell, math.copysign(abs(s) ** e, s) * B * swell
        n = Vector((c / A, s / B, 0)).normalized()
        return Vector((x, y, z)) + n * out

    N, STRANDS = 120, 21
    # Flat strands going round, over and under the stakes in turn; behind them the dark inside.
    for i in range(STRANDS):
        k0, k1 = (i + 0.09) / STRANDS, (i + 0.91) / STRANDS
        tone = rnd.uniform(0.82, 1.18)
        def colour(r, j, p, tone=tone):
            over = 0.5 + 0.5 * math.cos(math.pi * j)
            return tuple(c * tone * (0.62 + 0.38 * over) * (1.0 if r in (1, 2) else 0.55) * (0.92 + 0.16 * noise.noise(p * 25)) for c in weave)
        rows = []
        for k, lift in ((k0, 0.0), (k0 * 0.7 + k1 * 0.3, 0.0045), (k0 * 0.3 + k1 * 0.7, 0.0045), (k1, 0.0)):
            rows.append([shell(2 * math.pi * j / N, k, lift + 0.0045 * math.cos(math.pi * (j + i))) for j in range(N)])
        t.grid(rows, colour, 0, closed=True)
    t.grid([[shell(2 * math.pi * j / 44, k / 6, -0.008) for j in range(44)] for k in range(7)], dark, 0, closed=True)
    # Inside: the same weave seen from the seat, plainer.
    inner = 13
    for i in range(inner):
        k0, k1 = 0.36 + 0.64 * (i + 0.06) / inner, 0.36 + 0.64 * (i + 0.94) / inner
        tone = rnd.uniform(0.75, 1.05)
        rows = [[shell(2 * math.pi * j / 66, k, -0.040 - 0.004 * math.cos(math.pi * (j + i))) for j in range(66)] for k in (k0, k1)]
        t.grid(rows, lambda r, j, p, tone=tone: tuple(c * tone * (0.7 + 0.3 * (j % 2)) for c in weave), 0, closed=True, flip=True)
    # The rim, a thick bound roll.
    t.tube([shell(2 * math.pi * j / 72, 1, -0.018) + Vector((0, 0, 0.004)) for j in range(73)], 0.027, lambda i, j, p: tuple(c * (0.75 + 0.35 * ((i + (j > 4)) % 2)) for c in weave), 0, 9, False)
    t.fan([shell(2 * math.pi * j / 44, 0, -0.01) for j in range(44)], dark, 0, True)
    for a in (0.6, 2.54, 3.74, 5.68):
        p = shell(a, 0, -0.07)
        t.tube([(p.x, p.y, 0), (p.x, p.y, 0.05)], 0.022, dark, 1, 8)
    # The pad, cut to the basket, a welt round its edge; it gives under the cushions.
    ring = lambda s, z: [Vector((q.x * s, q.y * s, z)) for q in (shell(2 * math.pi * j / 60, 0.62) for j in range(60))]
    dip = lambda p: 0.012 * noise.noise(p * 5) - 0.016 * math.exp(-((abs(p.x) - 0.33) ** 2 + (p.y + 0.02) ** 2) / 0.04)
    rows = [ring(0.90, 0.25), ring(0.925, 0.29), ring(0.93, 0.335), ring(0.915, 0.372), ring(0.88, 0.395), ring(0.8, 0.41), ring(0.62, 0.417), ring(0.4, 0.42), ring(0.15, 0.42)]
    rows = [[p + Vector((0, 0, dip(p) if i > 4 else 0)) for p in r] for i, r in enumerate(rows)]
    cloth = lambda i, j, p: tuple(c * (0.93 + 0.14 * noise.noise(p * 70)) for c in pad)
    t.grid(rows, cloth, 0, closed=True)
    t.fan(rows[-1], pad)
    t.tube([p + Vector((0, 0, 0.004)) for p in rows[3]] + [rows[3][0] + Vector((0, 0, 0.004))], 0.006, tuple(c * 0.75 for c in pad), 0, 5, False)
    # Two loose cushions leaning against the back, and a smaller one lying across.
    for x, turn, tilt, w, c in ((-0.36, 0.22, 1.18, 0.52, green), (0.31, -0.2, 1.12, 0.52, green), (0.02, 0.06, 0.95, 0.42, linear("#7d8a6d"))):
        ct, st, cl, sl = math.cos(turn), math.sin(turn), math.cos(tilt), math.sin(tilt)
        at = Vector((x, 0.20 - 0.16 * (w < 0.5), 0.42 + w / 2 * sl * 0.93))
        def place(p, ct=ct, st=st, cl=cl, sl=sl, at=at):
            q = Vector((p.x, p.y * cl - p.z * sl, p.y * sl + p.z * cl))
            return Vector((q.x * ct - q.y * st, q.x * st + q.y * ct, q.z)) + at
        t.cushion(w, w, 0.17, place, c)
    return t.done()


def oval(a, b, n, e=2.35):
    out = []
    for j in range(n):
        c, s = math.cos(2 * math.pi * j / n), math.sin(2 * math.pi * j / n)
        out.append((math.copysign(abs(c) ** (2 / e), c) * a, math.copysign(abs(s) ** (2 / e), s) * b))
    return out


def table():
    """Oval, 1.90 by 0.98 m and 0.745 m high: boards of oiled wood, their edge cut back below, on one steel column and a plate."""
    t = Thing("Table")
    oak, black = linear("#a07a54"), linear("#1b1c1e")
    top, n = 0.745, 56
    # The top in boards along it: a thin shallow joint between, each board its own tone.
    boards = 9
    a, b = 0.95, 0.49
    half = lambda y: a * max(0.0, 1 - abs(y / b) ** 2.35) ** (1 / 2.35)
    for k in range(boards):
        y0, y1 = -b + 2 * b * k / boards + 0.0009, -b + 2 * b * (k + 1) / boards - 0.0009
        tone = rnd.uniform(0.84, 1.14)
        rows = []
        for i in range(5):
            y = y0 + (y1 - y0) * i / 4
            x = max(0.02, half(y) - 0.004)
            rows.append([(x * (2 * j / 26 - 1), y, top) for j in range(27)])
        grain = lambda r, j, p, tone=tone, k=k: tuple(c * tone * (0.9 + 0.2 * noise.noise(Vector((p.x * 2.2, p.y * 60, k * 3.1)))) for c in oak)
        t.grid(rows, grain)
    line = oval(a, b, n)
    rim = [[(x * s, y * s, z) for x, y in line] for s, z in ((0.80, top - 0.034), (0.93, top - 0.030), (0.985, top - 0.018), (1.0, top - 0.008), (0.9965, top - 0.001))]
    t.grid(rim, tuple(c * 0.82 for c in oak), 0, closed=True)
    t.fan(rim[0], tuple(c * 0.5 for c in oak), 0, True)
    t.fan([(x * 0.99, y * 0.99, top - 0.0018) for x, y in line], tuple(c * 0.4 for c in oak), 2)  # what shows in the joints
    profile = [(0.31, 0.0), (0.31, 0.008), (0.302, 0.012), (0.075, 0.016), (0.05, 0.022), (0.045, 0.05), (0.045, 0.66), (0.052, 0.68), (0.17, 0.70), (0.17, top - 0.032)]
    t.grid([[(r * math.cos(2 * math.pi * j / 32) * (1.35 if r > 0.2 else 1), r * math.sin(2 * math.pi * j / 32), z) for j in range(32)] for r, z in profile], black, 1, closed=True)
    return t.done(0.5)


def chair():
    """0.56 m wide with its arms, the seat 0.45 m high: round steel legs and arms, a padded seat and a low curved back."""
    t = Thing("Chair")
    black, cloth = linear("#1c1d1f"), linear("#6c6f72")
    r = 0.0085
    for s in (-1, 1):
        # Front leg up into the arm, back over the back leg and round behind the back: one bent tube.
        t.tube([(s * 0.265, -0.235, 0), (s * 0.255, -0.215, 0.33), (s * 0.252, -0.208, 0.60), (s * 0.252, -0.195, 0.638), (s * 0.252, -0.16, 0.655), (s * 0.250, 0.05, 0.664), (s * 0.236, 0.165, 0.668), (s * 0.17, 0.228, 0.670), (0, 0.248, 0.671)], r, black)
        t.tube([(s * 0.275, 0.285, 0), (s * 0.245, 0.215, 0.43), (s * 0.232, 0.175, 0.667)], r, black)
        t.tube([(s * 0.2535, -0.212, 0.425), (s * 0.247, 0.0, 0.42), (s * 0.245, 0.214, 0.425)], r * 0.9, black)
    for y in (-0.205, 0.205):
        t.tube([(-0.25, y, 0.422), (0, y, 0.418), (0.25, y, 0.422)], r * 0.9, black)
    tilt = lambda p: Vector((p.x, p.y, p.z + 0.452 - 0.03 * (p.y / 0.23) * 0.5))
    t.cushion(0.485, 0.465, 0.058, tilt, cloth, 11, 0.015, 0.003)
    def back(p):  # bent round behind you, leaning a little
        a = p.x / 0.30
        d = 0.265 - p.z * 0.9
        lean = 0.10 * (p.y + 0.1)
        return Vector((math.sin(a) * (d + 0.02), math.cos(a) * d - 0.045 + lean, 0.735 + p.y))
    t.cushion(0.50, 0.215, 0.042, back, cloth, 11, 0.03, 0.002)
    return t.done(0.45)


things = [lounge(), table(), chair()]
bpy.ops.object.select_all(action="SELECT")
os.makedirs(os.path.dirname(os.path.abspath(OUT)), exist_ok=True)
bpy.ops.export_scene.gltf(filepath=os.path.abspath(OUT), export_format="GLB", use_selection=True, export_yup=True, export_vertex_color="ACTIVE", export_all_vertex_colors=False,
                          export_texcoords=False, export_animations=False, export_skins=False)
print("wrote", OUT, os.path.getsize(OUT) // 1024, "KB")

if PREVIEW:
    for k, o in enumerate(things):
        o.location.x = (-1.5, 0.3, 2.0)[k]
    scene = bpy.context.scene
    for m in (SOFT, STEEL, JOINT):
        nodes, links = m.node_tree.nodes, m.node_tree.links
        c = nodes.new("ShaderNodeVertexColor")
        c.layer_name = "Color"
        links.new(c.outputs["Color"], nodes["Principled BSDF"].inputs["Base Color"])
    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
    sun.data.energy, sun.data.angle, sun.rotation_euler = 3.2, 0.05, (0.75, 0.2, 0.5)
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    cam.data.lens = 40
    cam.location, target = Vector((0.6, -4.2, 2.0)), Vector((0.25, 0, 0.35))
    cam.rotation_euler = (target - cam.location).to_track_quat("-Z", "Y").to_euler()
    for o in (sun, cam):
        scene.collection.objects.link(o)
    world = bpy.data.worlds.new("w")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (0.55, 0.62, 0.7, 1)
    bpy.ops.mesh.primitive_plane_add(size=20)
    scene.world, scene.camera = world, cam
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x, scene.render.resolution_y = 1500, 700
    scene.render.filepath = os.path.abspath(PREVIEW)
    bpy.ops.render.render(write_still=True)
