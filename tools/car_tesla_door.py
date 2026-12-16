"""The Teslas' driver's door, cut out of the finished body (tools/tesla_cars.py): every triangle over the door's outline in
the side view is split along it, and what lies within, near the skin, goes with the door: the panel, the window, the
mirror and the cabin's wall behind. A dark strip closes the cut on both sides. The game swings it round its hinge
("Door_L", web/src/world/car.ts), as it does the everyday cars' (web/src/world/streetCar.ts, the same idea)."""
import bpy
import numpy as np

DEEP = 0.11  # m: how far under the skin still belongs to the door
JAMB = 0.085  # m the dark strip goes in


def within(p, ring):
    a, b = ring, np.roll(ring, -1, 0)
    up = (a[:, 1] > p[1]) != (b[:, 1] > p[1])
    with np.errstate(divide="ignore", invalid="ignore"):
        at = (b[:, 0] - a[:, 0]) * (p[1] - a[:, 1]) / (b[:, 1] - a[:, 1]) + a[:, 0]
    return np.count_nonzero(up & (p[0] < at)) % 2 == 1


def cut(poly, a, b):
    """A polygon (corners: u, z, then the rest) split along the line a..b where that stretch of it crosses it."""
    d = b - a
    n2 = d @ d
    s = ((poly[:, 0] - a[0]) * d[1] - (poly[:, 1] - a[1]) * d[0]) / np.sqrt(n2)
    s = np.where(np.abs(s) < 2e-4, 0, s)
    if (s >= 0).all() or (s <= 0).all():
        return [poly]
    on, plus, minus = [], [], []
    for i in range(len(poly)):
        j = (i + 1) % len(poly)
        if s[i] >= 0:
            plus.append(poly[i])
        if s[i] <= 0:
            minus.append(poly[i])
        if s[i] == 0:
            on.append(poly[i])
        elif s[i] * s[j] < 0:
            m = poly[i] + (poly[j] - poly[i]) * (s[i] / (s[i] - s[j]))
            plus.append(m)
            minus.append(m)
            on.append(m)
    t = [((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1]) / n2 for p in on]
    if max(t) < -1e-4 or min(t) > 1 + 1e-4:
        return [poly]
    return [np.array(plus), np.array(minus)]


def mesh(name, faces, materials):
    """A mesh of faces (material, corners as u, z, x, normal, shade), the shades and the normals as they were."""
    ids, verts, shade, polys, normals = {}, [], [], [], []
    for m, c in faces:
        row = []
        for p in c:
            key = tuple(np.round(p[:3], 5)) + (round(float(p[6]), 2), m)
            if key not in ids:
                ids[key] = len(verts)
                verts.append(p[:3])
                shade.append(p[6])
            row.append(ids[key])
        polys.append(row)
    keep = [i for i, r in enumerate(polys) if len(set(r)) == len(r)]
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in verts], [], [polys[i] for i in keep])
    for m in materials:
        me.materials.append(m)
    me.polygons.foreach_set("material_index", [faces[i][0] for i in keep])
    me.polygons.foreach_set("use_smooth", [True] * len(keep))
    for i in keep:
        normals += [tuple(p[3:6] / max(np.linalg.norm(p[3:6]), 1e-9)) for p in faces[i][1]]
    me.normals_split_custom_set(normals)
    at = me.color_attributes.new("AO", "BYTE_COLOR", "POINT")
    for i, v in enumerate(shade):
        at.data[i].color = (v, v, v, 1)
    me.color_attributes.active_color = at
    me.color_attributes.render_color_index = me.color_attributes.active_color_index
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    return o


def take_out(car, body):
    """`body` in two: (the body without it, the door), both in the car's own frame."""
    half, ring = car.L / 2, np.asarray(car.door["ring"], float)
    f = car.field.f
    lo, hi = ring.min(0), ring.max(0)
    skin = {}

    def skin_at(u, z):
        """How far out the body reaches on the left there."""
        key = (round(u, 2), round(z, 2))
        if key not in skin:
            xs = np.arange(1.02, 0.30, -0.004)
            v = f(-xs, np.full_like(xs, half - key[0]), np.full_like(xs, key[1]))
            i = np.argmax(v < 0)
            skin[key] = xs[i] if v[i] < 0 else 0.0
        return skin[key]
    me = body.data
    me.calc_loop_triangles()
    co = np.array([v.co for v in me.vertices])
    nrm = np.array([c.vector for c in me.corner_normals])
    ao = np.array([c.color[0] for c in me.color_attributes.active_color.data])
    out = f(co[:, 0], co[:, 1], co[:, 2])
    stay, go = [], []
    mu, mz = car.door["mirror"]
    for t in me.loop_triangles:
        vs = list(t.vertices)
        c = np.hstack([co[vs], nrm[list(t.loops)], ao[vs][:, None]])
        u, z = half - co[vs, 1], co[vs, 2]
        mid = (u.mean(), z.mean())
        if co[vs, 0].max() < 0 and out[vs].min() > 0.0025 and abs(mid[0] - mu) < 0.22 and mid[1] > mz:
            go.append((t.material_index, c))
            continue
        if co[vs, 0].min() > -0.35 or u.max() < lo[0] or u.min() > hi[0] or z.max() < lo[1] or z.min() > hi[1]:
            stay.append((t.material_index, c))
            continue
        parts = [np.hstack([u[:, None], z[:, None], c])]
        for i in range(len(ring)):
            parts = [q for p in parts for q in cut(p, ring[i], ring[(i + 1) % len(ring)])]
        side = []
        for p in parts:
            m = p.mean(0)
            side.append(within(m[:2], ring) and m[2] < -(skin_at(m[0], m[1]) - DEEP))
        if not any(side):
            stay.append((t.material_index, c))
            continue
        for p, s in zip(parts, side):
            (go if s else stay).append((t.material_index, p[:, 2:]))
    # The cut's edge, along the outline from the skin in.
    names = [m.name for m in me.materials]
    dark = names.index("Seal")
    pts = []
    for a, b in zip(ring, np.roll(ring, -1, 0)):
        n = max(1, round(float(np.linalg.norm(b - a)) / 0.10))
        pts += [a + (b - a) * k / n for k in range(n)]
    mid = np.mean(pts, 0)
    xs = [skin_at(*(p + (mid - p) * 0.015)) - 0.005 for p in pts]
    edge = []
    for i in range(len(pts)):
        j = (i + 1) % len(pts)
        d = (pts[j] - pts[i]) / max(np.linalg.norm(pts[j] - pts[i]), 1e-9)
        for s in (1, -1):
            n = (0.0, s * d[1], s * d[0])  # across the edge, in the car's frame (y = half - u)
            q = [np.array([-(xs[k] - deep), half - pts[k][0], pts[k][1], *n, 0.45 + 0.02 * s]) for k, deep in ((i, 0), (j, 0), (j, JAMB), (i, JAMB))]
            face = np.cross(q[1][:3] - q[0][:3], q[2][:3] - q[0][:3])
            edge.append((dark, np.array(q if face @ np.array(n) > 0 else q[::-1])))
    name = body.name
    old = body.data
    body.name = old.name = "whole"
    mats = list(old.materials)
    made = mesh(name, stay + edge, mats), mesh(name + "_door", go + edge, mats)
    bpy.data.objects.remove(body)
    print(f"tesla_cars: door {sum(len(p) - 2 for _, p in go)} triangles")
    return made
