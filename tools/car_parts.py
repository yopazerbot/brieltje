"""Steps the Blender scripts for the cars and the helicopter share (tools/car_build.py, tools/tesla_cars.py,
tools/traffic_cars.py, tools/helicopter.py), for Blender 5.

- Cut grooves, slots and recesses into a body with one boolean (`Cuts`), their walls flat-shaded, so
  a panel gap is a real groove and not a strip laid on the paint.
- Shading: weighted normals (`weighted_normals`) and the shade a thing casts on itself and the
  ground under it, baked into a colour on each corner (`bake_ao`).
"""
import math

import bmesh
import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree


def clamp01(v):
    return max(0.0, min(1.0, v))


def smooth(v):
    """0 below 0, 1 above 1, an S-curve between."""
    v = clamp01(v)
    return v * v * (3 - 2 * v)


def apply_mod(obj, mod):
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    bpy.ops.object.modifier_apply(modifier=mod.name)
    obj.select_set(False)


# ---- Boolean cuts: grooves, slots, recesses.

def bar(samples, width, depth, out=0.04, extend=0.0):
    """A closed bar along a line on the surface, for a cut: `samples` are (point, outward normal) along the
    line; the bar is `width` across it (a number, or a function of 0..1 along it), from `out` over the
    surface to `depth` under it. `extend` lengthens it at both ends (m). Returns (verts, faces)."""
    samples = [s for s in samples if s]
    n = len(samples)
    if n < 2:
        return [], []
    # The hits' normals are their facets': smooth them along the line, or the bar twists from facet to facet.
    normals = [sum((samples[j][1] for j in range(max(0, i - 3), min(n, i + 4))), Vector()).normalized() for i in range(n)]
    samples = [(p, nn) for (p, _), nn in zip(samples, normals)]
    rows = []
    for i, (p, nrm) in enumerate(samples):
        a = samples[max(0, i - 1)][0]
        b = samples[min(n - 1, i + 1)][0]
        t = (b - a).normalized()
        s = nrm.cross(t).normalized()
        nn = t.cross(s).normalized()
        if nn.dot(nrm) < 0:
            nn = -nn
        if i == 0:
            p = p - t * extend
        elif i == n - 1:
            p = p + t * extend
        w = width(i / (n - 1)) if callable(width) else width
        rows.append([p + s * w / 2 + nn * out, p - s * w / 2 + nn * out, p - s * w / 2 - nn * depth, p + s * w / 2 - nn * depth])
    verts = [v for r in rows for v in r]
    faces = []
    for i in range(n - 1):
        for k in range(4):
            faces.append((4 * i + k, 4 * i + (k + 1) % 4, 4 * (i + 1) + (k + 1) % 4, 4 * (i + 1) + k))
    faces.append((3, 2, 1, 0))
    faces.append(tuple(4 * (n - 1) + k for k in range(4)))
    return verts, faces


class Cuts:
    """Bars to cut out of the body in one boolean. Each cut's walls get a material (by name) and are
    flat-shaded: their edges are marked sharp, so the paint round them keeps its smooth shading."""

    def __init__(self):
        self.parts = []  # (verts, faces, material name)

    def add(self, verts_faces, mat):
        verts, faces = verts_faces
        if faces:
            self.parts.append((verts, faces, mat))

    def apply(self, body, MAT, order):
        if not self.parts:
            return
        names = sorted({m for _, _, m in self.parts})
        bm = bmesh.new()
        for verts, faces, m in self.parts:
            vs = [bm.verts.new(v) for v in verts]
            for f in faces:
                face = bm.faces.new([vs[i] for i in f])
                face.material_index = names.index(m)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        me = bpy.data.meshes.new("cuts")
        bm.to_mesh(me)
        bm.free()
        temp = []
        for m in names:
            t = bpy.data.materials.new("Cut:" + m)
            temp.append(t)
            me.materials.append(t)
        cutter = bpy.data.objects.new("cuts", me)
        bpy.context.scene.collection.objects.link(cutter)
        mod = body.modifiers.new("cuts", "BOOLEAN")
        mod.operation = "DIFFERENCE"
        mod.solver = "EXACT"
        mod.object = cutter
        mod.use_self = True
        mod.material_mode = "TRANSFER"
        apply_mod(body, mod)
        bpy.data.objects.remove(cutter)
        # The cut's faces: their own material, flat-shaded; the slots past the body's own go.
        me = body.data
        bm = bmesh.new()
        bm.from_mesh(me)
        slot_names = [m.name if m else "" for m in me.materials]
        for f in bm.faces:
            name = slot_names[f.material_index]
            if name.startswith("Cut:"):
                for e in f.edges:
                    e.smooth = False
                f.material_index = order.index(name[4:])
            elif name not in order:
                f.material_index = order.index(name.split(".")[0]) if name.split(".")[0] in order else 0
            else:
                f.material_index = order.index(name)
        bm.to_mesh(me)
        bm.free()
        while len(me.materials) > len(order):
            me.materials.pop()
        for i, m in enumerate(order):
            me.materials[i] = MAT[m]
        for t in temp:
            bpy.data.materials.remove(t)
        self.parts = []


# ---- Wheel arches.

# ---- Normals and shade.

def weighted_normals(obj):
    """Shade each corner by the faces round it weighted by their size; the sharp edges stay sharp."""
    mod =obj.modifiers.new("weighted", "WEIGHTED_NORMAL")
    mod.keep_sharp = True
    mod.mode = "FACE_AREA"
    mod.weight = 50
    apply_mod(obj, mod)


def _hemisphere(n):
    """n directions over the +z half sphere, cosine-weighted, the same every run."""
    out = []
    golden = math.pi * (3 - math.sqrt(5))
    for i in range(n):
        r = math.sqrt((i + 0.5) / n)
        a = golden * i
        out.append(Vector((r * math.cos(a), r * math.sin(a), math.sqrt(max(0.0, 1 - r * r)))))
    return out


def bake_ao(objs, blockers=(), ground=True, rays=64, reach=0.6, lo=0.3, skip=("Glass", "GlassDark"), blur=4):
    """The shade each corner of `objs` gets from the car itself (and the ground under it): `rays` rays over
    its half sphere, against everything within `reach`, blurred over the mesh `blur` times; an open corner
    gets 1, a deep recess `lo`. Glass lets light through (the cabin is lit through the windows). Stored
    as the mesh's colour, which the export writes and the game multiplies the material by."""
    verts, polys = [], []
    for o in list(objs) + list(blockers):
        me = o.data
        M = o.matrix_world
        base = len(verts)
        verts += [M @ v.co for v in me.vertices]
        names = [m.name if m else "" for m in me.materials]
        for p in me.polygons:
            if names and names[p.material_index] in skip:
                continue
            polys.append([base + i for i in p.vertices])
    if ground:
        base = len(verts)
        verts += [Vector((-20, -20, 0)), Vector((20, -20, 0)), Vector((20, 20, 0)), Vector((-20, 20, 0))]
        polys.append([base, base + 1, base + 2, base + 3])
    tree = BVHTree.FromPolygons(verts, polys)
    dirs = _hemisphere(rays)
    for o in objs:
        me = o.data
        M = o.matrix_world
        R = M.to_3x3().inverted().transposed()
        # Each corner looks out along its faces' normals weighted by their size: the narrow walls of a
        # groove don't tilt the paint's edge into it.
        acc = [Vector() for _ in me.vertices]
        for p in me.polygons:
            for i in p.vertices:
                acc[i] += p.normal * p.area
        vals = []
        for v in me.vertices:
            n = (R @ (acc[v.index] if acc[v.index].length > 1e-12 else v.normal)).normalized()
            p = M @ v.co + n * 0.003
            t = Vector((1, 0, 0)) if abs(n.x) < 0.9 else Vector((0, 1, 0))
            a = n.cross(t).normalized()
            b = n.cross(a)
            hit = 0.0
            for d in dirs:
                w = a * d.x + b * d.y + n * d.z
                loc, _, _, dist = tree.ray_cast(p, w, reach)
                if loc is not None:
                    hit += 1 - 0.5 * dist / reach
            vals.append(1 - hit / rays)
        # Blurred over the mesh (a few rounds of each corner with its neighbours), so the shade of the rays
        # doesn't show as blotches or stripes from one corner to the next; then only real recesses, the
        # underside and the wheel wells darken: an open panel stays at 1.
        nbrs = [[] for _ in me.vertices]
        for e in me.edges:
            a, b = e.vertices
            nbrs[a].append(b)
            nbrs[b].append(a)
        for _ in range(blur):
            vals = [0.5 * v + 0.5 * (sum(vals[j] for j in nb) / len(nb)) if nb else v for v, nb in zip(vals, nbrs)]
        vals = [lo + (1 - lo) * smooth((v - 0.25) / 0.6) for v in vals]
        attr = me.color_attributes.new("AO", "BYTE_COLOR", "POINT")
        for i, val in enumerate(vals):
            attr.data[i].color = (val, val, val, 1.0)
        me.color_attributes.active_color = attr
        me.color_attributes.render_color_index = me.color_attributes.active_color_index


# ---- Wheel.

# ---- Cabin.

# ---- Far version.

# ---- Preview renders and export.

def triangles(objs):
    return sum(len(p.vertices) - 2 for o in objs for p in o.data.polygons)
