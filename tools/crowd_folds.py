"""The folds a sleeve and a trouser leg get as the joint in them bends, and a top as the chest turns over the hips:
`web/public/models/crowd/folds.glb`, for everybody with real clothes on Medium and up (web/src/world/clothFolds.ts).

Big games blend such wrinkles in by how far a joint is bent. Here they are not drawn but come from cloth: a tube of it on an
arm, one on a leg and one on a trunk, let go in Blender's own cloth simulation while the joint slowly closes. At five angles
(the trunk: three) the cloth is laid beside the smooth tube the page bends, point by point, and the difference is kept: how
steep the folds are, how high, and how much of the light round them reaches into them. All of it by how far along the limb and
how far round it a point lies, so the same folds go on every garment and on every body.

    blender -b --python-exit-code 1 -P tools/crowd_folds.py -- [--out <file>] [--keep <folder>] [--raw <folder>]

--keep leaves the pictures there as PNG, --raw the cloth's own points (and takes them from there if they are there already).
It takes about five minutes. Lengths are metres.
"""
import json
import math
import struct
import sys
import time
import zlib
from pathlib import Path

import bpy
import numpy as np
from mathutils import Matrix, Quaternion, Vector
from mathutils.bvhtree import BVHTree

ROOT = Path(__file__).resolve().parent.parent
SIZE = 192  # pixels round the limb, and as many along it
LEAN = 1.4  # the steepest slope that is kept
HIGH = 0.04  # the highest fold, by the length of the upper part
STRETCH = 1.5  # how far the folds under a joint may be laid out longer than they are
LOW_LEFT = 0.3  # how much of the broad shape stays: the figure has its own

# By where it lies along the limb: -1 the shoulder or the hip, 0 the joint, 1 the wrist or the ankle.
LIMBS = {
    "arm": dict(
        long=(0.29, 0.25), angles=(12, 35, 60, 85, 102), mass=0.35, bend=30, stiff=12, press=4, slide=0.75, short=0.03, knob=(0.034, -0.012), twist=14, seed=3, net=(60, 88),
        flesh=((-1, 0.058), (-0.6, 0.049), (-0.25, 0.043), (0, 0.040), (0.25, 0.043), (0.6, 0.034), (1, 0.027)),
        wear=((-1, 0.070), (-0.6, 0.064), (0, 0.060), (0.4, 0.055), (0.8, 0.048), (1, 0.044))),
    "leg": dict(
        long=(0.42, 0.42), angles=(10, 35, 60, 85, 104), mass=0.45, bend=40, stiff=12, press=4, slide=0.8, short=0.025, knob=(0.050, -0.014), twist=8, seed=3, net=(64, 100),
        flesh=((-1, 0.088), (-0.6, 0.074), (-0.2, 0.060), (0, 0.055), (0.3, 0.056), (0.7, 0.040), (1, 0.034)),
        wear=((-1, 0.098), (-0.6, 0.086), (-0.2, 0.076), (0, 0.073), (0.4, 0.074), (1, 0.080))),
    # The trunk, from the armpits (-1) over the waist (0) to a jacket's hem (1): wider than it is deep (half of each), and it doesn't bend but
    # turns, the chest one way and the hips the other; a hem slides over the hips, so the cloth turns by half as much. The tube starts in front.
    "trunk": dict(
        long=(0.28, 0.21), angles=(0, 9, -9), mass=0.45, bend=40, stiff=12, press=4, slide=0, short=0.022, sag=0.02, twist=0, seed=4, net=(132, 72), turns=True,
        flesh=((-1, 0.160, 0.112), (-0.5, 0.152, 0.108), (0, 0.134, 0.090), (0.4, 0.160, 0.116), (1, 0.172, 0.122)),
        wear=((-1, 0.182, 0.132), (-0.5, 0.180, 0.132), (0, 0.178, 0.130), (0.4, 0.184, 0.138), (1, 0.194, 0.146))),
}


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def curve(pts):
    """How wide a limb is at `s`; two numbers for one that isn't round: to its side and to its front."""
    x, *y = np.array(pts, float).T
    return (lambda s: np.interp(s, x, y[0])) if len(y) == 1 else (lambda s: np.stack([np.interp(s, x, v) for v in y], -1))


def unit(v):
    return v / np.maximum(1e-9, np.linalg.norm(v, axis=-1, keepdims=True))


# ---- the cloth -----------------------------------------------------------------------------------------------------


def tube(name, t, rad, n, long, closed=False):
    """A tube round the limb hanging down along z, its joint at the origin; it bends towards +y, where the angle round it starts."""
    ph = np.arange(n) * 2 * math.pi / n
    z = np.where(t < 0, -t * long[0], -t * long[1])
    r = rad(t).reshape(len(t), -1)
    co = np.stack([r[:, :1] * np.sin(ph)[None], r[:, -1:] * np.cos(ph)[None], np.repeat(z[:, None], n, 1)], -1).reshape(-1, 3)
    faces = [(i * n + k, i * n + (k + 1) % n, (i + 1) * n + (k + 1) % n, (i + 1) * n + k) for i in range(len(t) - 1) for k in range(n)]
    if closed:
        faces += [tuple(range(n))[::-1], tuple((len(t) - 1) * n + k for k in range(n))]
    me = bpy.data.meshes.new(name)
    me.from_pydata(co.tolist(), [], faces)
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    return o


def simulate(limb):
    """The cloth's points at each angle, a ring after a ring from the shoulder down."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.fps = 25
    scene.gravity = (0, 0, -2)  # hardly any: the limb may lie any way
    long, (N, M) = limb["long"], limb["net"]
    flesh, wear, angles = curve(limb["flesh"]), curve(limb["wear"]), limb["angles"]
    turns = "turns" in limb
    soft = flesh if turns else lambda x: flesh(x) * (1 - 0.4 * np.exp(-((x / 0.22) ** 2)))  # flesh gives way in the crook; the joint's knob fills it out behind

    up, low = tube("up", np.linspace(-1.05, 0.0, 40), soft, 40, long, True), tube("low", np.linspace(0.0, 1.05, 40), soft, 40, long, True)
    solid = [(low, 1)]
    if not turns:
        bpy.ops.mesh.primitive_uv_sphere_add(segments=32, ring_count=16, radius=limb["knob"][0], location=(0, limb["knob"][1], 0))
        solid.append((bpy.context.object, 0.5))
    for o in (up, *(o for o, _ in solid)):
        o.modifiers.new("solid", "COLLISION")
        o.collision.thickness_outer, o.collision.thickness_inner = 0.002, 0.01
        o.collision.cloth_friction, o.collision.damping = 0, 0.5

    settle, last = 30, 43
    keys, marks = [(1, 0.0), (1 + settle, angles[0]), (last, angles[0])], [last]
    for a, b in zip(angles, angles[1:]):
        last += int(abs(b - a) * 1.1)
        keys.append((last, b))
        last += 14
        keys.append((last, b))
        marks.append(last)
    scene.frame_end = last
    for f, a in keys:
        for o, part in solid:
            o.rotation_euler = (0, 0, math.radians(a)) if turns else (math.radians(a) * part, 0, 0)
            o.keyframe_insert("rotation_euler", frame=f)

    # Held at its top and at its cuff; the cuff comes up the limb as the joint bends, as a real one does.
    t = np.linspace(-0.97, 0.94, M)
    cloth = tube("cloth", t, wear, N, long)
    co = np.array([v.co for v in cloth.data.vertices])
    rnd = np.random.default_rng(limb["seed"])
    uneven = np.zeros(len(co))
    for _ in range(6):  # nothing is made quite round
        d = rnd.normal(size=3) * [18, 18, 14]
        uneven += np.sin(co @ d + rnd.uniform(0, 6.3))
    out = co * [1, 1, 0]
    co += unit(out) * uneven[:, None] * 0.0007
    cloth.data.vertices.foreach_set("co", co.ravel())
    arm = bpy.data.armatures.new("rig")
    rig = bpy.data.objects.new("rig", arm)
    scene.collection.objects.link(rig)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode="EDIT")
    for name, a, b, parent in (("top", (0, 0, long[0]), (0, 0, 0), None), ("low", (0, 0, 0), (0, 0, -long[1]), None), ("cuff", (0, 0, -long[1] * 0.9), (0, 0, -long[1]), "low")):
        e = arm.edit_bones.new(name)
        e.head, e.tail, e.roll = a, b, 0
        if parent:
            e.parent = arm.edit_bones[parent]
    bpy.ops.object.mode_set(mode="POSE")
    for f, a in keys:
        b = rig.pose.bones["low"]
        b.rotation_mode = "QUATERNION"
        rest = b.bone.matrix_local.to_3x3()
        b.rotation_quaternion = (rest.inverted() @ Matrix.Rotation(math.radians(a), 3, "Z" if turns else "X") @ rest).to_quaternion()
        b.keyframe_insert("rotation_quaternion", frame=f)
        c = rig.pose.bones["cuff"]
        c.rotation_mode = "QUATERNION"
        c.location = (0, -(limb["short"] + limb["slide"] * math.radians(a) * float(np.mean(wear(0.0)))) * min(1, (f - 1) / settle), 0)
        c.rotation_quaternion = Quaternion((0, 1, 0), math.radians(limb["twist"] * a / 100))
        c.keyframe_insert("location", frame=f)
        c.keyframe_insert("rotation_quaternion", frame=f)
    bpy.ops.object.mode_set(mode="OBJECT")
    for name in ("top", "low", "cuff", "pin"):
        cloth.vertex_groups.new(name=name)
    w = smooth(-0.06, 0.06, np.where(t < 0, t * long[0], t * long[1]))
    for i in range(M):
        ids = list(range(i * N, (i + 1) * N))
        if i >= M - 4:
            cloth.vertex_groups["cuff"].add(ids, 1, "REPLACE")
        else:
            cloth.vertex_groups["top"].add(ids, 1 - w[i], "REPLACE")
            cloth.vertex_groups["low"].add(ids, w[i], "REPLACE")
        if i < 3 or i >= M - 4:
            cloth.vertex_groups["pin"].add(ids, 1, "REPLACE")
    if "sag" in limb:  # under the arms a sleeve's seam weighs on it: what is held there comes down a little
        ph = np.arange(N) * 2 * math.pi / N
        down = limb["sag"] * np.exp(-(((np.abs(np.sin(ph)) - 1) / 0.12) ** 2))
        cloth.shape_key_add(name="Basis")
        key = cloth.shape_key_add(name="sag")
        for i in range(3):
            for k in range(N):
                key.data[i * N + k].co.z -= down[k]
        for f, v in ((1, 0), (1 + settle, 1)):
            key.value = v
            key.keyframe_insert("value", frame=f)
    m = cloth.modifiers.new("rig", "ARMATURE")
    m.object = rig
    c = cloth.modifiers.new("cloth", "CLOTH")
    s, k = c.settings, c.collision_settings
    s.quality = 10
    s.mass = limb["mass"] * (2 * math.pi * 0.06 * 0.55) / (N * M) * 40
    s.air_damping = 2
    s.bending_model = "ANGULAR"
    s.tension_stiffness, s.compression_stiffness, s.shear_stiffness, s.bending_stiffness = limb["stiff"], limb["press"], 8, limb["bend"]
    s.tension_damping = s.compression_damping = 10
    s.shear_damping, s.bending_damping = 8, 0.8
    s.vertex_group_mass, s.pin_stiffness = "pin", 1
    k.collision_quality, k.distance_min = 4, 0.002
    k.use_self_collision, k.self_distance_min, k.self_friction = True, 0.0022, 5
    c.point_cache.frame_start, c.point_cache.frame_end = 1, last

    shots = []
    for f in range(1, last + 1):
        scene.frame_set(f)
        if f in marks:
            me = cloth.evaluated_get(bpy.context.evaluated_depsgraph_get()).data
            p = np.zeros(len(me.vertices) * 3, np.float32)
            me.vertices.foreach_get("co", p)
            shots.append(p.reshape(M, N, 3).astype(float))
    return t, np.stack(shots)


# ---- beside the smooth tube ----------------------------------------------------------------------------------------


def blurred(a, sy, sx):
    """Softened, `sy` and `sx` pixels wide; round the limb it goes on, along it it ends."""
    def line(s):
        r = max(1, int(3 * s))
        k = np.exp(-0.5 * (np.arange(-r, r + 1) / s) ** 2)
        return r, k / k.sum()
    a = np.asarray(a, float)
    if sx > 0:
        r, k = line(sx)
        a = sum(v * np.roll(a, i - r, 1) for i, v in enumerate(k))
    if sy > 0:
        r, k = line(sy)
        p = np.concatenate([np.repeat(a[:1], r, 0), a, np.repeat(a[-1:], r, 0)])
        a = sum(v * p[i:i + len(a)] for i, v in enumerate(k))
    return a


def sampled(P, i, k):
    """The cloth between its points (Catmull and Rom's curve): `i` rings down, `k` points round."""
    def cubic(x):
        return np.stack([-0.5 * x + x * x - 0.5 * x ** 3, 1 - 2.5 * x * x + 1.5 * x ** 3, 0.5 * x + 2 * x * x - 1.5 * x ** 3, -0.5 * x * x + 0.5 * x ** 3])
    M, N, _ = P.shape
    i0, k0 = np.floor(i).astype(int), np.floor(k).astype(int)
    a, b = cubic(i - i0), cubic(k - k0)
    return sum(a[p][..., None] * b[q][..., None] * P[np.clip(i0 + p - 1, 0, M - 1), (k0 + q - 1) % N] for p in range(4) for q in range(4))


def turn(v, a):
    """About x, by an angle a row."""
    c, s = np.cos(a), np.sin(a)
    return np.stack([v[..., 0], v[..., 1] * c - v[..., 2] * s, v[..., 1] * s + v[..., 2] * c], -1)


def folds(limb, t, P, deg):
    """One angle's picture: the slope round the limb, the slope along it, the height, and the light that gets in."""
    (L1, L2), a = limb["long"], math.radians(deg)
    M, N, _ = P.shape
    P = blurred(P, 0.75, 0.75)  # the net's own unrest
    ph = np.arange(N) * 2 * math.pi / N
    oval = "turns" in limb
    if oval:  # every ring turned back to where its front is: on the figure the chest and the hips each have their own
        c = P.mean(1, keepdims=True)
        wx, wy = curve(limb["wear"])(0.0)
        d = (P - c) / [wx, wy, 1]
        off = blurred(np.angle(np.exp(1j * (np.arctan2(d[..., 0], d[..., 1]) - ph)).mean(1))[:, None], 2, 0)
        for _ in range(3):  # an oval that is turned looks turned by less or more than it is
            x, y = P[..., 0] - c[..., 0], P[..., 1] - c[..., 1]
            x, y = x * np.cos(off) - y * np.sin(off), y * np.cos(off) + x * np.sin(off)
            off = off + blurred(np.angle(np.exp(1j * (np.arctan2(x / wx, y / wy) - ph)).mean(1))[:, None], 2, 0)
        P = np.stack([(P - c)[..., 0] * np.cos(off) - (P - c)[..., 1] * np.sin(off), (P - c)[..., 1] * np.cos(off) + (P - c)[..., 0] * np.sin(off), P[..., 2]], -1)
        a = 0.0

    def bent(t):  # how far of the way each place is turned, as skinning does it
        return smooth(-0.06, 0.06, np.where(t < 0, t * L1, t * L2))

    def middle(t):
        A = np.stack([0 * t, 0 * t, np.where(t < 0, -t * L1, -t * L2)], -1)
        w = bent(t)[:, None]
        return (1 - w) * A + w * turn(A, np.full(len(t), a))

    # Which place along the limb each ring has come to, and how far round it has turned there.
    fine = np.linspace(-1.1, 1.1, 1101)
    C = middle(fine)
    at = fine[np.argmin(((P.mean(1)[:, None] - C[None]) ** 2).sum(-1), 1)]
    at = blurred(at[:, None], 1.5, 0)[:, 0]
    at = np.maximum.accumulate(at + np.arange(M) * 1e-6)
    # The cuff has come up the limb, on a figure it stays where it is: the folds under the joint are laid out a little longer.
    end = min(0.96, STRETCH * at[-1])
    laid = np.where(at < 0, at, at + (end - at[-1]) * np.clip(at / at[-1], 0, 1) ** 1.5)
    c, w = middle(at), bent(at) * a
    inner, side = turn(np.tile([0.0, 1, 0], (M, 1)), w), np.array([1.0, 0, 0])
    d = P - c[:, None]
    off = np.angle(np.exp(1j * (np.arctan2(d @ side, (d * inner[:, None]).sum(-1)) - ph)).mean(1))
    off = blurred(off[:, None], 2, 0)[:, 0]
    wide = np.linalg.norm(d - (d * turn(np.tile([0.0, 0, -1], (M, 1)), w)[:, None]).sum(-1, keepdims=True) * turn(np.tile([0.0, 0, -1], (M, 1)), w)[:, None], axis=-1).mean(1)

    T, F = np.meshgrid((np.arange(SIZE) + 0.5) / SIZE * 2 - 1, (np.arange(SIZE) + 0.5) / SIZE * 2 * math.pi, indexing="ij")
    row = T[:, 0]
    real = np.interp(row, laid, at)
    # The smooth tube there: its place, and its ways round, along and out.
    r = blurred(np.interp(real, at, wide)[:, None], SIZE * 0.05, 0)
    turned = np.repeat((bent(real) * a)[:, None], SIZE, 1)
    e_in, e_side = turn(np.tile([0.0, 1, 0], (SIZE, SIZE, 1)), turned), np.tile([1.0, 0, 0], (SIZE, SIZE, 1))
    e_down = turn(np.tile([0.0, 0, -1], (SIZE, SIZE, 1)), turned)
    out = np.cos(F)[..., None] * e_in + np.sin(F)[..., None] * e_side
    rnd = -np.sin(F)[..., None] * e_in + np.cos(F)[..., None] * e_side
    S = middle(real)[:, None] + r[..., None] * out
    K = F - np.interp(real, at, off)[:, None]
    if oval:
        K = np.arctan2(np.sin(F) / wx, np.cos(F) / wy)
        rx, ry = (blurred(np.interp(real, at, 2 * (P[..., i] * f(ph)).mean(1))[:, None], SIZE * 0.05, 0) for i, f in ((0, np.sin), (1, np.cos)))
        S = middle(real)[:, None] + (rx * np.sin(K))[..., None] * e_side + (ry * np.cos(K))[..., None] * e_in
        out = unit((np.sin(K) / rx)[..., None] * e_side + (np.cos(K) / ry)[..., None] * e_in)
        rnd = np.cross(e_down, out)
    Q = sampled(P, np.repeat(np.interp(real, at, np.arange(M))[:, None], SIZE, 1), K / (2 * math.pi) * N)
    n = unit(np.cross(np.roll(Q, -1, 1) - np.roll(Q, 1, 1), np.gradient(Q, axis=0)))
    n = unit(n + out * np.maximum(0, 0.3 - (n * out).sum(-1, keepdims=True)))  # where a fold lies over itself: as steep as can be
    up = np.maximum((n * out).sum(-1), 0.3)
    sf, st, h = -(n * rnd).sum(-1) / up, -(n * e_down).sum(-1) / up, ((Q - S) * out).sum(-1)
    broad = (SIZE * 0.085, SIZE * 0.12)
    sf, st, h = (blurred(x - (1 - LOW_LEFT) * blurred(x, *broad), 0.6, 0.6) for x in (sf, st, h))

    # The light that gets in: how many ways out are free, a hand's breadth round.
    tree = BVHTree.FromPolygons([Vector(p) for p in P.reshape(-1, 3)], [(i * N + k, i * N + (k + 1) % N, (i + 1) * N + (k + 1) % N, (i + 1) * N + k) for i in range(M - 1) for k in range(N)])
    dice = np.random.default_rng(5)
    u, v = (np.arange(36) + 0.5) / 36, np.arange(36) * 0.618034 % 1
    ways = np.stack([np.sqrt(u) * np.cos(2 * math.pi * v), np.sqrt(u) * np.sin(2 * math.pi * v), np.sqrt(1 - u)], -1)
    open_ = np.zeros((SIZE // 2, SIZE // 2))
    q2, n2 = (x.reshape(SIZE // 2, 2, SIZE // 2, 2, 3).mean((1, 3)) for x in (Q, n))
    n2 = unit(n2)
    for i in range(SIZE // 2):
        for k in range(SIZE // 2):
            nn = n2[i, k]
            x = unit(np.cross(nn, [0.3, 0.5, 0.81]))
            spin = dice.uniform(0, 2 * math.pi)
            y = np.cross(nn, x)
            x, y = x * math.cos(spin) + y * math.sin(spin), y * math.cos(spin) - x * math.sin(spin)
            p = Vector(q2[i, k] + nn * 0.0015)
            shut = 0.0
            for g in ways @ np.stack([x, y, nn]):
                hit = tree.ray_cast(p, Vector(g), 0.09)
                if hit[0] is not None:
                    shut += 1 - hit[3] / 0.09
            open_[i, k] = 1 - shut / len(ways)
    open_ = blurred(open_, 0.9, 0.9)
    open_ = np.clip(open_ / np.percentile(open_, 80), 0, 1)
    open_ = blurred(np.repeat(np.repeat(open_, 2, 0), 2, 1), 0.8, 0.8)

    end = (smooth(-0.97, -0.72, row) * smooth(end, end - 0.22, row))[:, None]
    steep = np.maximum(1, np.hypot(sf, st) / LEAN)
    return np.stack([sf / steep * end / LEAN, st / steep * end / LEAN, np.clip(h * end / (HIGH * L1), -1, 1), (open_ - 1) * end * 2 + 1], -1) * 0.5 + 0.5


# ---- the file ------------------------------------------------------------------------------------------------------


def png(path, a):
    a = np.ascontiguousarray(a, np.uint8)
    raw = b"".join(b"\0" + r.tobytes() for r in a)
    part = lambda k, d: struct.pack(">I", len(d)) + k + d + struct.pack(">I", zlib.crc32(k + d))
    Path(path).write_bytes(b"\x89PNG\r\n\x1a\n" + part(b"IHDR", struct.pack(">IIBBBBB", a.shape[1], a.shape[0], 8, {1: 0, 3: 2, 4: 6}[a.shape[2]], 0, 0, 0)) + part(b"IDAT", zlib.compress(raw, 6)) + part(b"IEND", b""))


def packed(a):
    """Each number beside what its neighbours let expect (left + above - above left): small ones, that pack well."""
    a = a.astype(np.int16)
    p = np.zeros_like(a)
    p[:, 1:] += a[:, :-1]
    p[1:] += a[:-1]
    p[1:, 1:] -= a[:-1, :-1]
    return ((a - p) & 255).astype(np.uint8).tobytes()


def main():
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    opt = {args[i][2:]: args[i + 1] for i in range(0, len(args), 2)}
    out = Path(opt.get("out", ROOT / "web/public/models/crowd/folds.glb"))
    layers = []
    for name, limb in LIMBS.items():
        t0 = time.time()
        raw = Path(opt["raw"]) / f"{name}.npz" if "raw" in opt else None
        if raw and raw.exists():
            with np.load(raw) as z:
                t, shots = z["t"], z["shots"]
        else:
            t, shots = simulate(limb)
            if raw:
                np.savez(raw, t=t, shots=shots, angles=limb["angles"], L=limb["long"])
        for deg, P in sorted(zip(limb["angles"], shots), key=lambda x: x[0]):
            layers.append(np.round(np.clip(folds(limb, t, P, deg), 0, 1) * 255).astype(np.uint8))
        print(name, "done in", round(time.time() - t0), "s", flush=True)
    if "keep" in opt:
        for i, a in enumerate(layers):
            png(Path(opt["keep"]) / f"folds{i:02d}.png", np.concatenate([np.dstack([a[..., 0], a[..., 1], np.full_like(a[..., 0], 255)]), np.repeat(a[..., 2:3], 3, 2), np.repeat(a[..., 3:], 3, 2)], 1))
    # Its slopes for every pixel; the height and the light are soft, a quarter of them do.
    data = b"".join(packed(a[..., c]) for a in layers for c in (0, 1))
    data += b"".join(packed(np.round(a[..., c].reshape(SIZE // 2, 2, SIZE // 2, 2).mean((1, 3))).astype(np.uint8)) for a in layers for c in (2, 3))
    data += b"\0" * (-len(data) % 4)
    about = dict(size=SIZE, lean=LEAN, high=HIGH, **{name: sorted(limb["angles"]) for name, limb in LIMBS.items()})
    head = json.dumps(dict(asset=dict(version="2.0", generator="tools/crowd_folds.py"), extras=about, bufferViews=[dict(buffer=0, byteOffset=0, byteLength=len(data))], buffers=[dict(byteLength=len(data))]), separators=(",", ":")).encode()
    head += b" " * (-len(head) % 4)
    out.write_bytes(struct.pack("<III", 0x46546C67, 2, 28 + len(head) + len(data)) + struct.pack("<II", len(head), 0x4E4F534A) + head + struct.pack("<II", len(data), 0x004E4942) + data)
    print(out, len(layers), "pictures,", round(out.stat().st_size / 1024), "KB")


main()
