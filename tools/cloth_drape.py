"""How a garment hangs on somebody who stands: `tools/cloth_drape.npz`, for tools/crowd.py and everyday.py (its shape) and
tools/crowd_maps.py (its folds and the shade in them).

MakeHuman's clothes are smooth hulls round a body. Here such a garment is cloth: cut a little larger than its hull, drawn in where
it has a cord or a rib, put on the body it was made for with its arms hanging, and let go in Blender's own cloth simulation until
it is at rest. What of it a figure's few faces can follow, moves their points; the rest, the folds between them, goes into the
garment's relief, with how much light gets into them and under a collar or a pocket's flap. All of it by the garment's own picture
(`PLACES` in tools/crowd_layout.py), so it goes on everybody who wears that garment.

    blender -b --python-exit-code 1 -P tools/cloth_drape.py -- --pack tools/.bin/mpfb_pack/data [--only jacket ...] [--raw <folder>] [--out <file>]

--raw leaves the cloth's points there and takes them from there if they are there already. A garment takes two to six minutes;
several at once is fine (each with --only and an --out of its own; --join puts such files together). Lengths are metres.
"""
import argparse
import math
import os
import sys
import time

import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import crowd  # noqa: E402
import cloth_net  # noqa: E402
import everyday  # noqa: E402, F401  (its two people)
from crowd_layout import BOTTOM, CLOTH, FIXED, JEANS, PLACES, TOP  # noqa: E402

SIZE = 256  # pixels each way of what is kept
FINE = 1024  # and of what it is measured in
LEAN = 1.5  # the steepest slope that is kept
FAR = 0.04  # the furthest a point moves
LOWER = 28.0  # degrees the arms come down from how MakeHuman's people hold them: clear of a jacket's hem
HAND = ("Hand", "Thumb", "Index", "Middle", "Ring", "Pinky", "Little")
ARM = ("UpperArm", "LowerArm") + HAND
DEEP = 0.006  # how much further in the body is than its skin: flesh gives way, and the cloth starts clear of it

# `on`: who wears it here. `slot`: which of the outfit's faces are the garment. `ease`: how much more cloth there is than its hull:
# round the trunk and down its back, round a sleeve and along it; `front`: round and down its front, if that is less; `straight`: how far it is
# cut to fall straight from where it is widest, 1 for all the way. `belts`: (how high, half how wide, how much tighter, how firmly it stays
# there), by the body's height between hip (0) and neck (1). `cuffs`: how much tighter. `bend`: how stiff it is; `mass`: kilos a
# square metre. `levels`: how often each face is halved.
GARMENTS = {
    "jacket": dict(on="man", suit="jacket", slot=TOP, ease=(0.03, 0.035, 0.03, 0.07), belts=((0.30, 0.018, 0.08, 0.05),), cuffs=0.08, bend=18, mass=0.38, levels=2),
    "jumper": dict(on="woman", suit="jumper", slot=TOP, ease=(0.06, 0.07, 0.03, 0.11), front=(0.025, 0.0), straight=0.8, belts=((-0.15, 0.045, 0.06, 0.2),), cuffs=0.16, bend=8, mass=0.30, levels=2),
}


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def unit(v):
    return v / np.maximum(1e-12, np.linalg.norm(v, axis=-1, keepdims=True))


# ---- The garment, taken apart ------------------------------------------------------------------------------------------
def garment(g, pack):
    """Everything it needs of who wears it: the body without its clothes' holes, what is under the garment, and the garment."""
    got, S, _ = crowd.person(g["on"], pack, whole=True)
    _, asset, rule = CLOTH[g["suit"]]
    p = got["cloth"]
    pic = crowd.picture(pack, asset)
    n = pic.shape[0]
    at = np.array([np.mean(u, 0) for u in p["uv"]])
    col = np.array([np.mean([pic[min(n - 1, max(0, int(v * n))), min(n - 1, max(0, int(u * n)))] for u, v in list(f) + [m]], 0) for f, m in zip(p["uv"], at)])
    slot = rule(at[:, 0], 1 - at[:, 1], col)
    net = cloth_net.Net(pack, asset)
    new, layer = cloth_net.placed(net, p["uv"])
    mine = [i for i, s in enumerate(slot) if s == g["slot"]]
    under = [i for i, s in enumerate(slot) if s in (BOTTOM, FIXED) and s != g["slot"]]
    co = np.array([v[:] for v in p["co"]])
    faces, uv, legs = [p["faces"][i] for i in mine], [new[i] for i in mine], [p["faces"][i] for i in under]
    out = outward(co, faces)
    faces, uv, legs = [f[::k] for f, k in zip(faces, out)], [u[::k] for u, k in zip(uv, out)], [f[::k] for f, k in zip(legs, outward(co, legs))]
    return got, S, dict(was=np.array(p["was"]), tall=S["neck_01"].z, co=co, w=p["w"], faces=faces, uv=uv, layer=layer[mine[0]], under=legs)


def parts(faces, n):
    """Which faces hang together."""
    up = list(range(n))

    def root(i):
        while up[i] != i:
            up[i] = up[up[i]]
            i = up[i]
        return i

    for f in faces:
        for v in f[1:]:
            up[root(v)] = root(f[0])
    return np.array([root(f[0]) for f in faces])


def outward(co, faces):
    """1 for each face that looks away from what it goes round, -1 for one that looks inward, as some of MakeHuman's clothes do: by
    the room that what hangs together holds."""
    if not faces:
        return []
    which = parts(faces, len(co))
    out = np.ones(len(faces), int)
    for k in np.unique(which):
        mine = np.nonzero(which == k)[0]
        mid = co[sorted({v for i in mine for v in faces[i]})].mean(0)
        room = sum((co[f[0]] - mid) @ np.cross(co[f[j]] - mid, co[f[j + 1]] - mid) for f in (faces[i] for i in mine) for j in range(1, len(f) - 1))
        out[mine] = 1 if room > 0 else -1
    return out.tolist()


def beneath(o, co, faces, deep=0.0):
    """Who wears it, under the garment everywhere: a body comes through its clothes here and there, where MakeHuman leaves it away,
    and cloth that starts inside it is pushed further in."""
    tree = BVHTree.FromPolygons([tuple(p) for p in co], faces)
    o.data.update()
    out, most = [], 0.0
    for v in o.data.vertices:
        p, n, by = v.co, v.normal, deep
        for start in (0.045, 0.02, 0.008):
            at, m, _, far = tree.ray_cast(p + n * start, -n, start + 0.03)
            if at is not None and m.dot(n) > 0.25:
                by = max(by, 0.0075 + far - start)
                break
        most = max(most, by)
        out.append(p - n * by)
    o.data.vertices.foreach_set("co", np.array(out).ravel())
    print(f"  {o.name}: {1000 * most:.0f} mm in at most")


class Trunk:
    """A trunk seen from its own middle: `out`, how far out it comes, a row for each height and a column for each way round."""

    def __init__(self, co, mine, low, top, ways=48, step=0.015):
        z = self.z = np.arange(low, top + step, step)
        self.ways, self.step = ways, step
        near = [mine & (np.abs(co[:, 2] - k) < 1.5 * step) for k in z]
        mid = np.array([(co[n, 1].min() + co[n, 1].max()) / 2 for n in near])
        mid = np.convolve(np.pad(mid, 3, "edge"), np.ones(7) / 7, "valid")
        self.x, self.y = co[:, 0], co[:, 1] - np.interp(co[:, 2], z, mid)
        way, self.far = np.arctan2(self.y, self.x), np.hypot(self.x, self.y)
        self.s, self.t = np.clip((co[:, 2] - low) / step, 0, len(z) - 1.001), (way + math.pi) / (2 * math.pi) * ways - 0.5
        self.out = np.zeros((len(z), ways))
        for i, n in enumerate(near):
            for j in range(ways):
                d = np.abs((way[n] - (j + 0.5) / ways * 2 * math.pi + 2 * math.pi) % (2 * math.pi) - math.pi)
                w = np.exp(-(d / 0.09) ** 2 - ((co[n, 2] - z[i]) / step) ** 2)
                self.out[i, j] = (w * self.far[n]).sum() / w.sum() if w.sum() > 0.05 else np.nan
            has = np.nonzero(~np.isnan(self.out[i]))[0]  # an arm's hole: as it is beside it
            self.out[i] = np.interp(np.arange(ways), has, self.out[i, has], period=ways)

    def at(self, table):
        """What such a table says at each point."""
        i, j = self.s.astype(int), np.floor(self.t).astype(int)
        s, t, n = self.s - i, self.t - j, self.ways
        return (1 - s) * ((1 - t) * table[i, j % n] + t * table[i, (j + 1) % n]) + s * ((1 - t) * table[i + 1, j % n] + t * table[i + 1, (j + 1) % n])


def across(out):
    """The shortest line round each height, as cloth spans it, for a trunk's front."""
    a = (np.arange(out.shape[1]) + 0.5) / out.shape[1] * 2 * math.pi - math.pi
    turn = np.cos(a[:, None] - a[None])
    with np.errstate(divide="ignore", invalid="ignore"):
        over = np.stack([np.where(turn > 0.05, (row[None] * turn).max(1)[:, None] / turn, np.inf).min(0) for row in out])
    return out + np.maximum(0, over - out) * smooth(-0.2, 0.35, -np.sin(a))


def straight(co, trunk, top):
    """What brings a garment's trunk, below `top`, to where it falls straight from its widest places: across its front, and every
    way round the shortest line over the outside of its hull from there to its hem."""
    mine = trunk > 0.98
    T = Trunk(co, mine, co[mine, 2].min(), top)
    z, line = T.z, across(T.out)
    for j in range(T.ways):  # the hull over each line's points, from its hem up
        hull, here = [], line[:, j].copy()
        for i in range(len(z)):
            while len(hull) > 1 and (here[hull[-1]] - here[hull[-2]]) * (z[i] - z[hull[-2]]) <= (here[i] - here[hull[-2]]) * (z[hull[-1]] - z[hull[-2]]):
                hull.pop()
            hull.append(i)
        line[:, j] = np.interp(z, z[hull], here[hull])
    more = np.maximum(0, line / T.out - 1)
    for _ in range(3):
        more = (np.roll(more, 1, 1) + 2 * more + np.roll(more, -1, 1)) / 4
    k = T.at(more * (1 - smooth(top - 0.06, top, z))[:, None]) * trunk
    print(f"  falls straight: {1000 * (k * T.far).max():.0f} mm off its hull at most")
    return k[:, None] * np.c_[T.x, T.y, np.zeros(len(co))]


def dummy(o, low, high):
    """The trunk between two heights as a dressmaker's dummy has it: one round form, without the small ones."""
    me = o.data
    co = np.array([v.co for v in me.vertices])
    names = {g.index: g.name for g in o.vertex_groups}
    arm = np.array([sum(x.weight for x in v.groups if names[x.group].startswith(ARM)) / max(1e-6, sum(x.weight for x in v.groups)) for v in me.vertices])
    trunk = Trunk(co, arm < 0.15, low - 0.03, high + 0.06)
    k = smooth(low - 0.03, low + 0.05, co[:, 2]) * (1 - smooth(high - 0.03, high + 0.06, co[:, 2])) * (1 - smooth(0, 0.4, arm))
    k *= trunk.at(across(trunk.out)) / np.maximum(0.03, trunk.far) - 1
    print(f"  as a dummy: {1000 * (k * trunk.far).min():.0f} to {1000 * (k * trunk.far).max():.0f} mm further out")
    me.vertices.foreach_set("co", (co + k[:, None] * np.c_[trunk.x, trunk.y, np.zeros(len(co))]).ravel())


def mesh(name, co, faces, uv=None, w=None):
    """An object of some faces of a mesh, with only the points it uses, and those points' numbers."""
    ids = sorted({v for f in faces for v in f})
    new = {v: i for i, v in enumerate(ids)}
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(co[v]) for v in ids], [], [[new[v] for v in f] for f in faces])
    if uv is not None:
        lay = me.uv_layers.new(name="uv")
        for p in me.polygons:
            for li, c in zip(p.loop_indices, uv[p.index]):
                lay.data[li].uv = c
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    if w is not None:
        groups = {}
        for i, v in enumerate(ids):
            for b, x in w[v].items():
                if b not in groups:
                    groups[b] = o.vertex_groups.new(name=b)
                groups[b].add([i], x, "REPLACE")
    return o, np.array(ids)


def skeleton(S):
    """Straight bones at MPFB's joints, the arms hanging."""
    arm = bpy.data.armatures.new("rig")
    rig = bpy.data.objects.new("rig", arm)
    bpy.context.scene.collection.objects.link(rig)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode="EDIT")
    here = {b: next(k for k, to in crowd.TO.items() if to.get(b, 0) >= 0.5) for b in crowd.BONES if b != "Root"}
    here.update(Hips="pelvis", Spine="spine_01", Chest="spine_03")
    for b, k in here.items():
        e = arm.edit_bones.new(b)
        e.head = S[k]
        e.tail = S[k] + Vector((0, 0, 0.1))
        e.roll = 0
    for s in "LR":
        for a, b in (("UpperArm", "LowerArm"), ("LowerArm", "Hand")):
            arm.edit_bones[b + s].parent = arm.edit_bones[a + s]
    bpy.ops.object.mode_set(mode="POSE")
    for s, sg in (("L", 1), ("R", -1)):
        for b, axis, deg in (("UpperArm" + s, "Y", sg * LOWER), ("LowerArm" + s, "X", 12.0)):
            pb = rig.pose.bones[b]
            rest = pb.bone.matrix_local.to_3x3()
            pb.rotation_mode = "QUATERNION"
            pb.rotation_quaternion = (rest.inverted() @ Matrix.Rotation(math.radians(deg), 3, axis) @ rest).to_quaternion()
    bpy.ops.object.mode_set(mode="OBJECT")
    return rig


def simulate(g, got, S, G):
    """The cloth of the garment's one large piece at rest, laid back on the body as MakeHuman holds it: its points before and
    after, its faces with their places in the picture, and which points are the garment's own."""
    scene = bpy.context.scene
    scene.render.fps, scene.gravity = 25, (0, 0, -9.81)
    down, last = 16, g.get("last", 50)
    scene.frame_start, scene.frame_end = 1, last
    rig = skeleton(S)
    b = got["body"]
    hand = [max(w, key=w.get).startswith(HAND) for w in b["w"]]  # they would push into the cloth beside them
    solid = [(mesh("body", [v[:] for v in b["co"]], [f for f in b["faces"] if not all(hand[v] for v in f)], None, b["w"])[0], DEEP, 0.003)]
    if G["under"]:
        solid.append((mesh("under", G["co"], G["under"], None, G["w"])[0], DEEP / 2, 0.002))
    dummy(solid[0][0], S["pelvis"].z, S["neck_01"].z - 0.09)
    for o, deep, _ in solid[::-1]:
        beneath(o, G["co"], G["faces"], deep)
    if G["under"]:
        legs = solid[1][0].data
        beneath(solid[0][0], [v.co for v in legs.vertices], [p.vertices[:] for p in legs.polygons])
    for o, _, thick in solid:
        m = o.modifiers.new("rig", "ARMATURE")
        m.object = rig
        o.modifiers.new("solid", "COLLISION")
        o.collision.thickness_outer, o.collision.thickness_inner = thick, 0.012
        o.collision.cloth_friction, o.collision.damping = 1, 0.6

    which = parts(G["faces"], len(G["co"]))
    names, many = np.unique(which, return_counts=True)
    big = names[many.argmax()]
    main_ = [i for i, k in enumerate(which) if k == big]
    print(f"  parts: {sorted(many.tolist(), reverse=True)[:14]}, the cloth {len(main_)} faces")
    cloth, ids = mesh("cloth", G["co"], [G["faces"][i] for i in main_], [G["uv"][i] for i in main_], G["w"])
    bpy.context.view_layer.objects.active = cloth
    sub = cloth.modifiers.new("fine", "SUBSURF")
    sub.levels = sub.render_levels = g["levels"]
    sub.uv_smooth, sub.boundary_smooth, sub.use_limit_surface = "NONE", "PRESERVE_CORNERS", False
    bpy.ops.object.select_all(action="DESELECT")
    cloth.select_set(True)
    bpy.ops.object.modifier_apply(modifier=sub.name)
    me = cloth.data
    co = np.array([v.co for v in me.vertices])
    print(f"  cloth: {len(co)} points, its own moved by {1000 * np.abs(co[:len(ids)] - G['co'][ids]).max():.1f} mm at most")

    # Where it is held: round the neck, at the cuffs, a little along its open front.
    hip, neck, neck_at = S["pelvis"].z, S["neck_01"].z, np.array(S["neck_01"][:])
    tall = (co[:, 2] - hip) / (neck - hip)
    names = {v.index: v.name for v in cloth.vertex_groups}
    arm, sleeve = ({s: np.zeros(len(co)) for s in "LR"} for _ in range(2))
    for v in me.vertices:
        for x in v.groups:
            for s in "LR":
                if names[x.group] in ("LowerArm" + s, "Hand" + s):
                    arm[s][v.index] += x.weight
                if names[x.group] in ("UpperArm" + s, "LowerArm" + s, "Hand" + s):
                    sleeve[s][v.index] += x.weight
    pin = 1 - smooth(0.105, 0.15, np.hypot(co[:, 0], co[:, 1] - neck_at[1]) + 2 * np.maximum(0, neck_at[2] - 0.05 - co[:, 2]))
    drawn, more = np.zeros_like(co), np.zeros_like(co)
    around, along, round_, long_ = g["ease"]
    wider = lambda p: (p - [0, neck_at[1], neck]) * [around, around, along]
    trunk = 1 - np.minimum(1, sleeve["L"] + sleeve["R"])
    more += trunk[:, None] * wider(co)
    if "front" in g:
        at = trunk * smooth(-0.03, 0.05, neck_at[1] - co[:, 1])
        more += at[:, None] * (co - [0, neck_at[1], neck]) * (np.array([g["front"][0], g["front"][0], g["front"][1]]) - [around, around, along])
    falls = straight(co, trunk, neck - 0.17) * g["straight"] if g.get("straight") else np.zeros_like(co)
    more += falls
    for s in "LR":
        a0, e, h = (np.array(S[k + s.lower()][:]) for k in ("upperarm_", "lowerarm_", "hand_"))
        a = unit(h - e)
        far = (co - e) @ a
        end = far[arm[s] > 0.6].max()
        k = smooth(end - 0.03, end - 0.012, far) * (arm[s] > 0.6)
        pin = np.maximum(pin, k)
        drawn -= (co - e - far[:, None] * a) * g["cuffs"] * k[:, None]
        a = unit(h - a0)
        far = np.maximum(0, (co - a0) @ a)
        more += sleeve[s][:, None] * (wider(a0) + far[:, None] * a * long_ + (co - a0 - far[:, None] * a) * round_)
    edges = {}
    for p in me.polygons:
        for e in p.edge_keys:
            edges[e] = edges.get(e, 0) + 1
    rim = np.zeros(len(co))
    rim[list({v for e, n in edges.items() if n == 1 for v in e})] = 1
    front = rim * (co[:, 1] < neck_at[1]) * (np.abs(co[:, 0]) < 0.1) * (tall > -0.35)
    pin = np.maximum(pin, 0.35 * front)
    hold = cloth.vertex_groups.new(name="hold")
    tight = cloth.vertex_groups.new(name="tight")
    most = max(k for _, _, k, _ in g["belts"]) + around
    draw = np.zeros(len(co))
    for z, half, k, firm in g["belts"]:
        ring = (1 - smooth(half, half * 1.8, np.abs(tall - z) * (neck - hip))) * (trunk > 0.98)
        draw = np.maximum(draw, ring * (k + around) / most)
        pin = np.maximum(pin, ring * firm)
    for i in range(len(co)):
        if pin[i] > 0.001:
            hold.add([i], float(pin[i]), "REPLACE")
        tight.add([i], float(draw[i]), "REPLACE")
    # Nothing is made quite even.
    rnd = np.random.default_rng(g.get("seed", 3))
    uneven = np.zeros(len(co))
    for _ in range(7):
        uneven += np.sin(co @ (rnd.normal(size=3) * [22, 22, 16]) + rnd.uniform(0, 6.3))
    nrm = np.array([v.normal for v in me.vertices])
    start = co + falls + nrm * (0.0015 + 0.0007 * uneven)[:, None]
    me.vertices.foreach_set("co", start.ravel())
    cloth.shape_key_add(name="Basis")
    key = cloth.shape_key_add(name="cuffs")
    key.data.foreach_set("co", (start + drawn).ravel())
    for f, v in ((1, 0.0), (down, 1.0)):
        key.value = v
        key.keyframe_insert("value", frame=f)
    cut = cloth.shape_key_add(name="cut")
    cut.data.foreach_set("co", (start - falls + more).ravel())
    cut.value = 0
    m = cloth.modifiers.new("rig", "ARMATURE")
    m.object = rig
    c = cloth.modifiers.new("cloth", "CLOTH")
    s, k = c.settings, c.collision_settings
    area = sum(p.area for p in me.polygons)
    s.quality = 16  # with less of it, or a wider berth for cloth from cloth, a hem's two layers push each other up
    s.mass = g["mass"] * area / len(co) * 10
    s.air_damping = 2
    s.bending_model = "ANGULAR"
    s.tension_stiffness, s.compression_stiffness, s.shear_stiffness, s.bending_stiffness = 14, 6, 6, g["bend"]
    s.tension_damping = s.compression_damping = 10
    s.shear_damping, s.bending_damping = 8, 0.8
    s.vertex_group_mass, s.pin_stiffness = "hold", 1
    s.rest_shape_key = cut  # as it is with the arms half up: hanging, there is too much of it under them
    s.vertex_group_shrink, s.shrink_min, s.shrink_max = "tight", 0, most
    k.collision_quality, k.distance_min = 5, 0.002
    k.use_self_collision, k.self_distance_min, k.self_friction = True, 0.0007, 5
    c.point_cache.frame_start, c.point_cache.frame_end = 1, last

    shots = []
    for f in range(1, last + 1):
        scene.frame_set(f)
        if f > last - 4:
            ev = cloth.evaluated_get(bpy.context.evaluated_depsgraph_get()).data
            p = np.zeros(len(ev.vertices) * 3, np.float32)
            ev.vertices.foreach_get("co", p)
            shots.append(p.reshape(-1, 3).astype(float))
    print(f"  still moves {1000 * np.linalg.norm(shots[-1] - shots[0], axis=1).mean():.2f} mm in the last {len(shots) - 1} frames")
    end = np.mean(shots, 0)
    a, b = np.array(list(edges)).T
    for _ in range(3):  # the net's own unrest
        near, many = np.zeros_like(end), np.zeros(len(end))
        for x, y in ((a, b), (b, a)):
            np.add.at(near, x, end[y])
            np.add.at(many, x, 1)
        end += 0.35 * (near / many[:, None] - end)
    # Back to how MakeHuman holds the arms: each point by its own bones, turned round.
    M = {b.name: np.array(b.matrix @ b.bone.matrix_local.inverted()) for b in rig.pose.bones}
    full, total = np.zeros((len(co), 4, 4)), np.zeros(len(co))
    for v in me.vertices:
        for x in v.groups:
            if names.get(x.group) in M:
                full[v.index] += x.weight * M[names[x.group]]
                total[v.index] += x.weight
    full[total < 1e-6] = np.eye(4)
    full /= np.where(total < 1e-6, 1, total)[:, None, None]
    after = np.linalg.solve(full, np.c_[end, np.ones(len(end))][..., None])[:, :3, 0]
    lay = me.uv_layers["uv"].data
    faces = np.array([list(p.vertices) for p in me.polygons])
    uv = np.array([[tuple(lay[i].uv) for i in p.loop_indices] for p in me.polygons])
    return dict(before=co, after=after, faces=faces, uv=uv, ids=ids, main=np.array(main_), hangs=end)


# ---- Its own shape, its folds, and the light in them --------------------------------------------------------------------
def spread(co, faces, uv):
    """Triangles with their corners' places."""
    T = [(f[0], f[k], f[k + 1]) for f in faces for k in range(1, len(f) - 1)]
    U = [(u[0], u[k], u[k + 1]) for u in uv for k in range(1, len(u) - 1)]
    return np.array(T), np.array(U, float)


def normals(P, T):
    n = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])
    out = np.zeros_like(P)
    for k in range(3):
        np.add.at(out, T[:, k], n)
    return unit(out)


def laid(T, U, size, *values):
    """A picture of numbers a corner has (a list of arrays, a triangle and its corners first), the row from below; and where it has any."""
    out = [np.zeros((size, size, v.shape[-1])) for v in values]
    has = np.zeros((size, size), bool)
    q = U * size - 0.5
    for i in range(len(T)):
        a, b, c = q[i]
        x0, y0 = np.maximum(0, np.floor(np.minimum(np.minimum(a, b), c)).astype(int))
        x1, y1 = np.minimum(size - 1, np.ceil(np.maximum(np.maximum(a, b), c)).astype(int))
        if x1 < x0 or y1 < y0:
            continue
        d = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
        if abs(d) < 1e-12:
            continue
        yy, xx = np.mgrid[y0:y1 + 1, x0:x1 + 1]
        s = ((xx - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (yy - a[1])) / d
        t = ((b[0] - a[0]) * (yy - a[1]) - (xx - a[0]) * (b[1] - a[1])) / d
        m = (s >= -0.02) & (t >= -0.02) & (s + t <= 1.02)
        if not m.any():
            continue
        k = np.stack([1 - s[m] - t[m], s[m], t[m]], 1)
        y, x = yy[m], xx[m]
        has[y, x] = True
        for o, v in zip(out, values):
            o[y, x] = k @ v[i]
    return out, has


def filled(a, has, rounds):
    """What lies round the pieces, from beside them."""
    a, has = a.copy(), has.copy()
    for _ in range(rounds):
        sums, many = np.zeros_like(a), np.zeros(has.shape)
        for ax, by in ((0, 1), (0, -1), (1, 1), (1, -1)):
            h = np.roll(has, by, ax)
            sums += np.roll(a, by, ax) * h[..., None]
            many += h
        new = ~has & (many > 0)
        a[new] = sums[new] / many[new][:, None]
        has |= new
    return a


def halved(a, has, by):
    """`by` pixels to one, of those that hold something."""
    n = a.shape[0] // by
    w = has[..., None].astype(float)
    s = (a * w).reshape(n, by, n, by, -1).sum((1, 3))
    m = w.reshape(n, by, n, by, 1).sum((1, 3))
    return s / np.maximum(m, 1e-9), m[..., 0] > 0


def baked(G, R, got):
    """What is kept of it: how far its points moved, how steep the folds are beside a figure's own faces so moved, and the light."""
    co = G["co"].copy()
    d = R["after"][:len(R["ids"])] - G["co"][R["ids"]]
    d *= np.minimum(1, FAR / np.maximum(1e-9, np.linalg.norm(d, axis=1)))[:, None]
    co[R["ids"]] += d
    # Pockets, flaps and a collar go along with the cloth they lie on.
    mine, rest = set(R["ids"].tolist()), sorted({v for f in G["faces"] for v in f} - set(R["ids"].tolist()))
    was = BVHTree.FromPolygons([tuple(p) for p in R["before"]], R["faces"].tolist())
    for v in rest:
        at, _, f, _ = was.find_nearest(Vector(G["co"][v]))
        k = R["faces"][f]
        far = 1 / np.maximum(1e-5, np.linalg.norm(R["before"][k] - np.array(at), axis=1))
        co[v] += (far / far.sum()) @ (R["after"][k] - R["before"][k])
    print(f"  moved: {1000 * np.linalg.norm(d, axis=1).mean():.1f} mm on average, {1000 * np.linalg.norm(d, axis=1).max():.1f} at most; {len(rest)} points of other parts with it")
    T, U = spread(co, G["faces"], G["uv"])
    N = normals(co, T)
    e1, e2 = co[T[:, 1]] - co[T[:, 0]], co[T[:, 2]] - co[T[:, 0]]
    a, b = U[:, 1] - U[:, 0], U[:, 2] - U[:, 0]
    det = a[:, 0] * b[:, 1] - a[:, 1] * b[:, 0]
    right = unit((e1 * b[:, 1:] - e2 * a[:, 1:]) * np.sign(det)[:, None])
    above = unit((e2 * a[:, :1] - e1 * b[:, :1]) * np.sign(det)[:, None])
    # The cloth's own faces, and the other parts' as they are.
    other = [i for i in range(len(G["faces"])) if i not in set(R["main"].tolist())]
    T2, U2 = spread(R["after"], R["faces"], R["uv"])
    N2, P2, cloth = normals(R["after"], T2), R["after"], len(T2)
    if other:
        T3, U3 = spread(co, [G["faces"][i] for i in other], [G["uv"][i] for i in other])
        T2, U2 = np.concatenate([T2, T3 + len(P2)]), np.concatenate([U2, U3])
        N2, P2 = np.concatenate([N2, N]), np.concatenate([P2, co])
    three = lambda v: np.repeat(v[:, None], 3, 1)
    (n, r, u), has = laid(T, U, FINE, N[T], three(right), three(above))
    (n2, p2, on), has2 = laid(T2, U2, FINE, N2[T2], P2[T2], np.repeat((np.arange(len(T2)) < cloth) * 1.0, 3).reshape(-1, 3, 1))
    n, both = unit(n), has & has2
    r = unit(r - n * (r * n).sum(-1, keepdims=True))
    u = unit(u - n * (u * n).sum(-1, keepdims=True))
    n2 = unit(n2)
    n2 = unit(n2 + n * np.maximum(0, 0.35 - (n2 * n).sum(-1, keepdims=True)))
    up = (n2 * n).sum(-1, keepdims=True)
    slope = np.concatenate([-(n2 * r).sum(-1, keepdims=True) / up, -(n2 * u).sum(-1, keepdims=True) / up], -1)
    slope[~both] = 0

    # The light: how many ways out are free, a hand's breadth round, for the garment on its body.
    by = FINE // SIZE // 2
    p, has4 = halved(p2, has2, by)
    q, _ = halved(n2, has2, by)
    q = unit(q)
    on = halved(on, has2, by)[0][..., 0] > 0.5
    skin, bare = np.array([v[:] for v in got["body"]["co"]]), got["body"]["faces"]
    skin -= normals(skin, np.array([(f[0], f[k], f[k + 1]) for f in bare for k in range(1, len(f) - 1)])) * (DEEP + 0.006)  # as the cloth pressed it in
    bodies = [(P2, T2.tolist()), (skin, bare)]
    V, F = [], []
    for P, f in bodies:
        F += [[i + len(V) for i in x] for x in f]
        V += [tuple(x) for x in P]
    tree = BVHTree.FromPolygons(V, F)
    dice = np.random.default_rng(5)
    s, t = (np.arange(40) + 0.5) / 40, np.arange(40) * 0.618034 % 1
    ways = np.stack([np.sqrt(s) * np.cos(2 * math.pi * t), np.sqrt(s) * np.sin(2 * math.pi * t), np.sqrt(1 - s)], -1)
    light = np.ones(has4.shape)
    for y, x in zip(*np.nonzero(has4)):
        nn = q[y, x]
        i = unit(np.cross(nn, [0.3, 0.5, 0.81]))
        spin = dice.uniform(0, 2 * math.pi)
        j = np.cross(nn, i)
        i, j = i * math.cos(spin) + j * math.sin(spin), j * math.cos(spin) - i * math.sin(spin)
        o = Vector(p[y, x] + nn * 0.0012)
        shut = 0.0
        for w in ways @ np.stack([i, j, nn]):
            hit = tree.ray_cast(o, Vector(w), 0.07)
            if hit[0] is not None:
                shut += 1 - hit[3] / 0.07
        light[y, x] = 1 - shut / len(ways)
    if other:  # beside a collar's edge, which stands off more than its hull does
        sides = {}
        for i in other:
            f = G["faces"][i]
            for a, b in zip(f, f[1:] + f[:1]):
                sides[min(a, b), max(a, b)] = sides.get((min(a, b), max(a, b)), 0) + 1
        rim = np.array([[co[a], co[b]] for (a, b), k in sides.items() if k == 1])
        for y, x in zip(*np.nonzero(has4 & on & (light > 0.5))):
            s = rim[:, 1] - rim[:, 0]
            t = np.clip(((p[y, x] - rim[:, 0]) * s).sum(1) / np.maximum(1e-12, (s * s).sum(1)), 0, 1)
            d = np.linalg.norm(rim[:, 0] + t[:, None] * s - p[y, x], axis=1).min()
            light[y, x] *= 1 - 0.45 * math.exp(-(d / 0.009) ** 2)
    # A ray that began within a fold's own faces saw nothing: such a spot is as its neighbours are.
    near = np.stack([np.roll(np.where(has4, light, np.nan), (j, i), (0, 1)) for j in (-2, -1, 0, 1, 2) for i in (-2, -1, 0, 1, 2)])
    with np.errstate(all="ignore"):
        mid = np.nanmedian(near, 0)
    light = np.where(has4 & (light < mid - 0.25), mid, light)
    out = {}
    s1, h1 = halved(slope, both, FINE // SIZE)
    out["slope"] = np.round(np.clip(filled(s1, h1, 6) / LEAN, -1, 1) * 127).astype(np.int8)
    # The points by MakeHuman's own numbers: on another body the same ones move, by as much as it is tall.
    ids = sorted({v for f in G["faces"] for v in f})
    out["points"] = G["was"][ids].astype(np.int32)
    out["move"] = np.round((co - G["co"])[ids] / G["tall"] * 50000).astype(np.int16)
    out["light"] = np.round(np.clip(filled(light[..., None], has4, 8)[..., 0], 0, 1) * 255).astype(np.uint8)
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--pack", default=os.path.join(HERE, ".bin", "mpfb_pack", "data"))
    ap.add_argument("--only", nargs="*")
    ap.add_argument("--raw")
    ap.add_argument("--join", nargs="*")
    ap.add_argument("--out", default=os.path.join(HERE, "cloth_drape.npz"))
    a = ap.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])
    out = {}
    for f in a.join or ():
        with np.load(f) as z:
            out.update({k: z[k] for k in z.files})
    for name in () if a.join else a.only or GARMENTS:
        t0 = time.time()
        bpy.ops.wm.read_factory_settings(use_empty=True)
        g = GARMENTS[name]
        got, S, G = garment(g, os.path.abspath(a.pack))
        raw = os.path.join(a.raw, name + ".npz") if a.raw else None
        if raw and os.path.exists(raw):
            with np.load(raw) as z:
                R = {k: z[k] for k in z.files}
        else:
            R = simulate(g, got, S, G)
            if raw:
                np.savez(raw, **R)
        print(f"  {name}: hangs after {time.time() - t0:.0f} s", flush=True)
        for k, v in baked(G, R, got).items():
            out[f"{name}_{k}"] = v
        print(f"DRAPE {name}: {time.time() - t0:.0f} s", flush=True)
    np.savez_compressed(a.out, **out)
    print("WROTE %s %.0f KB" % (a.out, os.path.getsize(a.out) / 1024))


if __name__ == "__main__":
    main()
