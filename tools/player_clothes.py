"""The clothes of the players' figure (tools/player.py): a combat shirt and trousers, hung on the body by Blender's cloth.

Each garment starts as the body's own surface, smoothed and stood out, cut at its hems. The cloth is then a little larger
than what it hangs on and falls over the body for a second or two, held at the waist, the cuffs and the boots: so the
folds lie where cloth bunches (behind the knee, in the elbow, over the boot), not where somebody drew them.
"""
import math

import bmesh
import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree

from player_body import mesh_object


def smooth(x):
    x = np.clip(x, 0.0, 1.0)
    return x * x * (3 - 2 * x)


def arrays(o):
    me = o.data
    co = np.empty(len(me.vertices) * 3)
    me.vertices.foreach_get("co", co)
    return co.reshape(-1, 3)


def put(o, co):
    o.data.vertices.foreach_set("co", np.asarray(co, dtype=float).ravel())
    o.data.update()


def normals(o):
    n = np.empty(len(o.data.vertices) * 3)
    o.data.vertices.foreach_get("normal", n)
    return n.reshape(-1, 3)


def apply(o, kind, **kw):
    """Put a modifier on and apply it."""
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.select_all(action="DESELECT")
    o.select_set(True)
    m = o.modifiers.new("m", kind)
    for k, v in kw.items():
        setattr(m, k, v)
    bpy.ops.object.modifier_apply(modifier=m.name)


def relax(o, which, n, factor=0.5):
    """Laplacian smoothing of the points `which` (a mask)."""
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bm.verts.ensure_lookup_table()
    vs = [bm.verts[i] for i in np.nonzero(which)[0]]
    for _ in range(n):
        bmesh.ops.smooth_vert(bm, verts=vs, factor=factor, use_axis_x=True, use_axis_y=True, use_axis_z=True)
    bm.to_mesh(o.data)
    bm.free()
    o.data.update()


def cut(o, planes):
    """Keep the side of each plane (point, normal) its normal points to."""
    bm = bmesh.new()
    bm.from_mesh(o.data)
    for p, n, near in planes:
        geom = [e for e in list(bm.verts) + list(bm.edges) + list(bm.faces) if near(e.co if isinstance(e, bmesh.types.BMVert) else sum((v.co for v in e.verts), Vector()) / len(e.verts))]
        bmesh.ops.bisect_plane(bm, geom=geom, plane_co=Vector(p), plane_no=Vector(n), clear_inner=True, dist=1e-5)
    bm.to_mesh(o.data)
    bm.free()
    o.data.update()


def largest(o):
    """Only the largest piece stays."""
    bm = bmesh.new()
    bm.from_mesh(o.data)
    seen, best = set(), []
    for v in bm.verts:
        if v in seen:
            continue
        comp, stack = [], [v]
        seen.add(v)
        while stack:
            a = stack.pop()
            comp.append(a)
            for e in a.link_edges:
                b = e.other_vert(a)
                if b not in seen:
                    seen.add(b)
                    stack.append(b)
        if len(comp) > len(best):
            best = comp
    keep = set(best)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if v not in keep], context="VERTS")
    bm.to_mesh(o.data)
    bm.free()
    o.data.update()


def drape(o, body, pinned, grow, frames=45, stiff=6.0, bend=0.4, gravity=0.6, thick=0.004):
    """Let cloth `o` fall over `body`; `pinned`: each point's hold (0..1); `grow`: how much larger the cloth is than cut."""
    g = o.vertex_groups.new(name="pin")
    for lv in np.unique(np.round(pinned, 2)):
        if lv > 0:
            g.add([int(i) for i in np.nonzero(np.abs(pinned - lv) < 0.006)[0]], float(lv), "REPLACE")
    if not body.modifiers.get("hit"):
        body.modifiers.new("hit", "COLLISION")
        body.collision.thickness_outer = 0.002
        body.collision.cloth_friction = 12
    m = o.modifiers.new("cloth", "CLOTH")
    s = m.settings
    s.quality = 8
    s.mass = 0.25
    s.tension_stiffness = s.compression_stiffness = s.shear_stiffness = stiff
    s.bending_stiffness = bend
    s.tension_damping = s.compression_damping = s.shear_damping = 8
    s.bending_damping = 0.6
    s.air_damping = 3
    s.vertex_group_mass = "pin"
    s.shrink_min = -grow
    s.effector_weights.gravity = gravity
    m.collision_settings.distance_min = thick
    m.collision_settings.collision_quality = 3
    m.collision_settings.use_self_collision = True
    m.collision_settings.self_distance_min = 0.003
    m.point_cache.frame_start, m.point_cache.frame_end = 1, frames
    sc = bpy.context.scene
    sc.frame_start, sc.frame_end = 1, frames
    for f in range(1, frames + 1):
        sc.frame_set(f)
    dg = bpy.context.evaluated_depsgraph_get()
    ev = o.evaluated_get(dg)
    co = arrays(ev).copy()
    o.modifiers.remove(m)
    sc.frame_set(1)
    put(o, co)


# The arms held out while the shirt is hung (rad, from hanging): its sleeves and its sides are then cloth of their own. In
# the rest pose the arms hang against the ribs, and a shirt hung there is one bulge of both, which stretches into a web
# under the arm as soon as the arm comes up. Games model their figures in such an "A pose" for the same reason.
ARMS_OUT = math.radians(40)
ARM = ("UpperArm", "LowerArm", "Wrist", "Thumb", "Index", "Middle", "Ring", "Pinky")


def arm_share(W):
    """How much each point of the body follows its arm (0..1)."""
    return np.array([sum(x for b, x in w.items() if b.startswith(ARM)) for w in W])


def arms_out(p, arm, J, back=False):
    """Points `p`, each following its arm by `arm` (0..1), with the arms held out by ARMS_OUT about the shoulder joint
    (blended as skinning blends: (1 - arm) of the rest and `arm` of the turned point); `back`: from there to the rest."""
    p = np.asarray(p, float)
    q = p.copy()
    for s, g in (("L", 1), ("R", -1)):
        j = np.array(J["UpperArm" + s])
        c, n = math.cos(ARMS_OUT), math.sin(ARMS_OUT) * g
        turn = np.array([[c, 0, -n], [0, 1, 0], [n, 0, c]])  # about the front-back axis: the hand out to its side
        side = (p[:, 0] * g > 0) & (arm > 1e-4)
        a = np.asarray(arm)[side][:, None, None]
        m = (1 - a) * np.eye(3) + a * turn
        d = p[side] - j
        d = np.linalg.solve(m, d[..., None])[..., 0] if back else np.einsum("nij,nj->ni", m, d)
        q[side] = d + j
    return q


def share_of(p, co, arm, k=6):
    """The arm share of points `p` from the nearest of the body's points `co` (in the same pose)."""
    t = KDTree(len(co))
    for i, q in enumerate(co):
        t.insert(q, i)
    t.balance()
    out = np.empty(len(p))
    for n, q in enumerate(p):
        near = t.find_n(q, k)
        w = np.array([1 / (d + 0.004) for _, _, d in near])
        out[n] = (w * arm[[i for _, i, _ in near]]).sum() / w.sum()
    return out


def shell(co, faces, region, out, name, voxel=0.0075, soften=10):
    """The body's surface smoothed and stood out by `out` (per point, m) as an even mesh of small squares."""
    o = mesh_object(name, co, faces)
    relax(o, region, soften)
    p = arrays(o)
    put(o, p + normals(o) * out[:, None])
    apply(o, "REMESH", mode="VOXEL", voxel_size=voxel, use_smooth_shade=True)
    relax(o, np.ones(len(o.data.vertices), bool), 3)
    return o


def garments(parts, J, W):
    """The trousers and the shirt, hung: two dense meshes; and the body as they lie on it."""
    co, faces = parts["Body"]
    arm = np.array([sum(x for b, x in w.items() if b.startswith(("UpperArm", "LowerArm", "Wrist", "Thumb", "Index", "Middle", "Ring", "Pinky"))) for w in W])
    z = co[:, 2]
    # What the cloth lies on: the body a little smoothed (no navel, no knee caps), the feet and hands left out of the way.
    clad = (z > 0.16) & (z < 1.50)
    col = mesh_object("under", co, faces)
    relax(col, clad, 6)

    # ---- The trousers: roomy in the seat and the thigh, held at the waist and tucked into the boots.
    hip, boot = 1.045, 0.235
    out = 0.011 + 0.010 * smooth((0.95 - z) / 0.2) - 0.004 * smooth((0.40 - z) / 0.1)
    tr = shell(co, faces, (arm < 0.5) & (z < 1.3), out, "trousers", voxel=0.0135)
    cut(tr, [((0, 0, boot), (0, 0, 1), lambda p: True), ((0, 0, hip), (0, 0, -1), lambda p: True)])
    largest(tr)
    p = arrays(tr)
    pin = np.maximum(smooth((p[:, 2] - hip + 0.05) / 0.04), smooth((boot + 0.03 - p[:, 2]) / 0.025))
    # Tucked in: at the boot the cloth goes in to the leg.
    for s in (1, -1):
        leg = p[:, 0] * s > 0
        c = np.array(J["AnkleL"].lerp(J["LowerLegL"], (boot - J["AnkleL"].z) / (J["LowerLegL"].z - J["AnkleL"].z)))
        c[0] *= s
        t = smooth((boot + 0.045 - p[:, 2]) / 0.045) * leg
        p[:, 0] += (c[0] - p[:, 0]) * 0.12 * t
        p[:, 1] += (c[1] - p[:, 1]) * 0.12 * t
    put(tr, p)
    drape(tr, col, pin, 0.11, bend=1.6, stiff=10)
    col.modifiers.remove(col.modifiers["hit"])

    # ---- The shirt: closer to the chest (the vest goes over it), full sleeves, cuffs at the wrist. Hung with the arms
    # held out (ARMS_OUT), then brought back to the rest pose; its points keep how much they follow the arm ("arm").
    co = arms_out(co, arm, J)
    col = mesh_object("under_out", co, faces)
    relax(col, clad, 6)
    hem = 0.985
    el, wr = arms_out(np.array([J["LowerArmL"], J["WristL"]]), np.ones(2), J)
    d = wr - el
    q = np.abs(co[:, 0])[:, None] * [1, 0, 0] + co * [0, 1, 1]
    t = np.where(arm > 0.5, (q - el) @ d / (d @ d), -1)
    out = 0.009 + 0.008 * smooth((arm - 0.2) / 0.5) - 0.013 * smooth((t - 0.72) / 0.2)
    sh = shell(co, faces, z > 0.9, out, "shirt", voxel=0.0125, soften=8)
    cuff = el + d * 0.95
    planes = [((0, 0, hem), (0, 0, 1), lambda p: abs(p.x) < 0.24), ((0, 0.01, 1.515), (0, 0.35, -1), lambda p: abs(p.x) < 0.12 and p.z > 1.4)]
    for s in (1, -1):
        planes.append(((cuff[0] * s, cuff[1], cuff[2]), (-d[0] * s, -d[1], -d[2]), lambda p, s=s: p.x * s > 0.27))
    cut(sh, planes)
    largest(sh)
    p = arrays(sh)
    q = p * [1, 1, 1]
    q[:, 0] = np.abs(q[:, 0])
    t = np.where(q[:, 0] > 0.28, (q - el) @ d / (d @ d), -1)
    torso = smooth((0.205 - q[:, 0]) / 0.03) * smooth((p[:, 2] - 1.1) / 0.1)  # under the vest it stays put
    pin = np.maximum.reduce([smooth((t - 0.86) / 0.05), smooth((hem + 0.04 - p[:, 2]) / 0.03) * (q[:, 0] < 0.25), smooth((p[:, 2] - 1.47) / 0.03), 0.95 * torso])
    drape(sh, col, pin, 0.085, bend=1.4, stiff=10)
    for o in (tr, sh):
        mend(o)
        finer(o)
        relax(o, np.ones(len(o.data.vertices), bool), 1, 0.4)
    p = arrays(sh)
    share = share_of(p, co, arm)
    put(sh, arms_out(p, share, J, back=True))
    sh.data.attributes.new("arm", "FLOAT", "POINT").data.foreach_set("value", share)
    print("shirt hung with the arms out; back in the rest pose, its points within", round(float(np.abs(arms_out(arrays(sh), share, J) - p).max()), 6), "of where they hung")
    return tr, sh, col


def cuffs(shirt, co, faces, J, off=0.0075, hem=0.0045):
    """The sleeves stand clear of the gloves (their last hand's breadth at least `off` m from the arm), and the cuffs and the
    collar get a hem: their edge turns in to `hem` m from the skin, so cloth has a thickness where it ends."""
    under = BVHTree.FromPolygons([tuple(p) for p in co], [tuple(f) for f in faces])
    el, wr = np.array(J["LowerArmL"]), np.array(J["WristL"])
    d = wr - el
    p = arrays(shirt).copy()
    q = p * [1, 1, 1]
    q[:, 0] = np.abs(q[:, 0])
    t = (q - el) @ d / (d @ d)
    near = np.flatnonzero((t > 0.66) & (t < 1.1) & (q[:, 0] > 0.2) & (share_values(shirt) > 0.9))
    for i in near:
        at, n, _, _ = under.find_nearest(Vector(p[i]))
        if at is None:
            continue
        away = (Vector(p[i]) - at).dot(n)
        k = float(smooth((t[i] - 0.66) / 0.18))
        if away < off:
            p[i] += np.array(n) * (off - away) * k
    put(shirt, p)
    bm = bmesh.new()
    bm.from_mesh(shirt.data)
    rim = [e for e in bm.edges if e.is_boundary and (e.verts[0].co.z > 1.40 or (abs(e.verts[0].co.x) > 0.25))]
    if rim:
        for deep, up in ((hem, 0.0), (hem - 0.0015, 0.010)):  # in to the arm, then back up inside the sleeve
            new = bmesh.ops.extrude_edge_only(bm, edges=rim)["geom"]
            for v in (v for v in new if isinstance(v, bmesh.types.BMVert)):
                at, n, _, _ = under.find_nearest(v.co)
                v.co = at + n * deep
                way = Vector((0, 0, -1)) if v.co.z > 1.40 else Vector((-d[0] * (1 if v.co.x > 0 else -1), -d[1], -d[2])).normalized()
                v.co += way * up
            rim = [e for e in new if isinstance(e, bmesh.types.BMEdge) and e.is_boundary]
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(shirt.data)
    bm.free()
    shirt.data.update()
    print("cuffs: points moved", len(near), "hem edges", len(rim))


def share_values(o):
    """The shirt's "arm": how much each point follows its arm."""
    a = np.empty(len(o.data.vertices))
    o.data.attributes["arm"].data.foreach_get("value", a)
    return a


def trunk_of(shirt, co, W):
    """The shirt without its sleeves: what the vest and the belt lie on."""
    arm = np.array([sum(x for b, x in w.items() if b.startswith(("UpperArm", "LowerArm", "Wrist"))) for w in W])
    tree = KDTree(len(co))
    for i, q in enumerate(co):
        tree.insert(q, i)
    tree.balance()
    p = arrays(shirt)
    sleeve = [arm[tree.find(q)[1]] > 0.6 for q in p]
    used, faces = {}, []
    for f in shirt.data.polygons:
        if not any(sleeve[i] for i in f.vertices):
            faces.append([used.setdefault(i, len(used)) for i in f.vertices])
    return mesh_object("trunk", p[list(used)], faces)


def blurred(o, n):
    """The points of a mesh after `n` rounds of smoothing (the mesh stays)."""
    p = arrays(o).copy()
    e = np.array([tuple(x.vertices) for x in o.data.edges])
    k = np.bincount(e.ravel(), minlength=len(p))[:, None]
    for _ in range(n):
        s = np.zeros_like(p)
        np.add.at(s, e[:, 0], p[e[:, 1]])
        np.add.at(s, e[:, 1], p[e[:, 0]])
        p = s / np.maximum(k, 1)
    return p


def mend(o):
    """Where the cloth folded into itself it is drawn smooth again: no pits."""
    for _ in range(3):
        p, q = arrays(o), blurred(o, 10)
        deep = -((p - q) * normals(o)).sum(1)
        k = smooth((deep - 0.007) / 0.005)
        e = np.array([tuple(x.vertices) for x in o.data.edges])
        for _ in range(3):  # and round it
            m = k.copy()
            np.maximum.at(m, e[:, 0], k[e[:, 1]] * 0.85)
            np.maximum.at(m, e[:, 1], k[e[:, 0]] * 0.85)
            k = m
        put(o, p + (q - p) * k[:, None])


def finer(o, levels=1):
    apply(o, "SUBSURF", levels=levels, render_levels=levels)
