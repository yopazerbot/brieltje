"""Build the Brook Spirit, the beast in the wood by the brook: its models, its maps, and the light its lantern throws.

Run (Blender 5, no window), from the project root:
  blender -b --factory-startup -P tools/brook_spirit.py -- web/public/models/brook-spirit.glb [options]

  --size <n>        the maps' size (default 2048; a quick look: 1024)
  --samples <n>     rays per pixel of the light and occlusion bakes (default 96)
  --look <dir>      also render the finished body there, from four sides (Cycles)
  --cpu             bake on the processor instead of the graphics card
  --no-ktx2         skip the KTX2 copies (they need Node and tools/basisu.mjs)

What it is: tools/spirit_body.py (an old hollow pollard willow that pulled itself out of the bank), made of roots, ribs,
burrs and bark plates (tools/spirit_wood.py). Every piece is a grid with a strip of its own in the maps, so:
- the models are the same grids at three finenesses: near (Medium and up, close by), mid (Low close by, Medium and up from
  a few tens of metres, and what throws the shadow), far;
- the maps are worked out per texel from the same numbers (the bark's relief, its colours, how rough), with two things
  baked by Cycles on the near model: occlusion, and how much of the lantern's light reaches each spot (inside the hollow,
  through the gaps between the ribs, on the plates' inner sides).

Two sets of maps, `stem` (the stem, its back, the plates) and `limb` (the crown, the arms, the legs), in
web/public/models/brook-spirit/: ktx2/ (2048) and ktx2/half/ (1024: Low, phones), and one WebP of each at 1024 for where
KTX2 can't be transcoded:
  <set>_color   RGB colour (sRGB); A the lantern's light
  <set>_normal  tangent-space normals (OpenGL, as glTF)
  <set>_orm     R occlusion, G roughness, B how much rain and snow it holds (furrows drain, ledges keep)
Alpha is stored as 0.5 + 0.5 x the value: WebP throws away the colour under transparent pixels.

Two files, so that Low and phones never fetch what they don't draw: <out> (near) and <out>-low.glb (mid, far, hair, heart).
Both quantised (KHR_mesh_quantization), corners as: POSITION u16, NORMAL i8, TEXCOORD_0 u16, TEXCOORD_1 u16 = (first
bone x 256 + the second's share x 255, second bone). The bones' pivots go along as the scene's extras. `hair` is
everything thin that swings (rods, twigs, leaves, water weed, loose bark, fence wire): COLOR_0 = colour and how limp it
is, _ROOT = where it hangs from and its number (rods snap in that order as the beast loses health).
glTF axes: +y up, the front +z, feet on y = 0. The same files come out of every run.
"""
import hashlib
import json
import math
import os
import shutil
import struct
import subprocess
import sys
import tempfile
import time
import urllib.request

import bpy
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import spirit_body as body  # noqa: E402
from spirit_wood import Burr, Callus, fbm, mix, perlin, spline, step, unit  # noqa: E402

argv = sys.argv[sys.argv.index("--") + 1:]
OUT = os.path.abspath(argv[0])


def opt(name, default=None):
    return argv[argv.index(name) + 1] if name in argv else default


SIZE = int(opt("--size", "2048"))
SAMPLES = int(opt("--samples", "96"))
LOOK = opt("--look", "")
KTX2 = "--no-ktx2" not in argv
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MAPS = os.path.join(os.path.dirname(OUT), "brook-spirit")
PAD = 6 * SIZE // 2048  # texels round each strip
SETS = ("stem", "limb")
T0 = time.time()


def log(*a):
    print(f"[{time.time() - T0:6.1f}s]", *a, flush=True)


def to_gl(v):
    """Blender's axes to glTF's."""
    v = np.asarray(v)
    return np.stack([v[..., 0], v[..., 2], -v[..., 1]], -1)


def to_srgb(c):
    c = np.clip(c, 0, 1)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)


bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
PATCHES, CROWN = body.build()
log(len(PATCHES), "pieces of wood")


# ---------------------------------------------------------------------------------------------- the maps' layout
def pack(patches):
    """Each patch its strip, long side up, on shelves; as fine as fits. Sets patch.rect = (x, y, w, h) in texels."""
    def lay(k):
        rects = []
        for p in patches:
            h, w = p.size()
            rects.append((max(6, round(w * p.density * k)), max(8, round(h * p.density * k)), p))
        rects.sort(key=lambda r: (-r[1], -r[0], r[2].q))
        shelves, y = [], 0
        for w, h, p in rects:
            W, H = w + 2 * PAD, h + 2 * PAD
            for s in shelves:  # the first shelf with room left
                if s[2] + W <= SIZE and H <= s[1]:
                    p.rect = (s[2] + PAD, s[0] + PAD, w, h)
                    s[2] += W
                    break
            else:
                if y + H > SIZE or W > SIZE:
                    return False
                shelves.append([y, H, W])
                p.rect = (PAD, y + PAD, w, h)
                y += H
        return True
    lo, hi = 10.0, 600.0
    for _ in range(22):
        m = (lo + hi) / 2
        if lay(m):
            lo = m
        else:
            hi = m
    lay(lo)
    return lo


for s in SETS:
    ps = [p for p in PATCHES if p.set == s]
    k = pack(ps)
    full = sum(p.rect[2] * p.rect[3] for p in ps) / SIZE ** 2
    log(f"{s}: {len(ps)} strips, {k:.0f} texels a metre, {full:.0%} of the map")

# ---------------------------------------------------------------------------------------------- the models
# How fine each model is: m between corners round and along, the fewest and most sides.
FINE = {"near": (0.085, 0.115, 6, 18), "mid": (0.15, 0.26, 4, 9), "far": (0.30, 0.62, 3, 5)}


def grid(p, level):
    """Patch p's corners at a fineness: positions, normals, uv, bones; and its triangles."""
    across, along, least, most = FINE[level]
    L, W = p.size()
    eye = p.name in ("eye", "brow", "knob", "plate") and level == "near"
    k = 0.72 if eye else 1.0
    m = int(np.clip(round(W / (across * k)), least, most * (2 if p.name in ("knob", "club", "shoulder") and level != "far" else 1)))
    n = int(np.clip(round(L / (along * k)), 3 if isinstance(p, (Burr, Callus)) else 2, 40))
    if p.flat is not None:
        m = {"near": 14, "mid": 10, "far": 6}[level]
    if isinstance(p, Callus):
        m, n = (18, 7) if level == "near" else (10, 4) if level == "mid" else (6, 2)
    t = np.linspace(0, 1, n + 1)
    if p.cap:  # rings at the break's rim and inside it, not just wherever they fall
        t = np.r_[np.linspace(0, 1 - p.cap, n), (1 - p.cap * (0.62 if p.end == "torn" else 0.93)), 1.0]
        n = len(t) - 1
    a = np.linspace(0, 1, m + 1)
    Tt, A = np.meshgrid(t, a, indexing="ij")
    P = p.corners(Tt, A)
    # Normals from the grid itself, closed round the seam.
    da = np.roll(P[:, :-1], -1, 1) - np.roll(P[:, :-1], 1, 1)
    da = np.concatenate([da, da[:, :1]], 1)
    dt = np.gradient(P, axis=0)
    N = unit(np.cross(da, dt))
    mid = P[:, :-1].mean(1, keepdims=True)
    out = ((P - mid) * N).sum(-1)
    if isinstance(p, Callus):
        flip = (N[0] @ p.d).mean() < 0 and (N[1] @ p.d).mean() < 0
    elif isinstance(p, Burr):
        flip = ((P - p.c) * N).sum() < 0
    else:
        flip = out[1:-1].sum() < 0 if n > 2 else out.sum() < 0
    if flip:
        N = -N
    if p.cap:
        N[-1] = unit(p.T[-1])
    x, y, w, h = p.rect
    uv = np.stack([(x + A * w) / SIZE, (y + Tt * h) / SIZE], -1)
    I = np.arange((n + 1) * (m + 1)).reshape(n + 1, m + 1)
    q = np.stack([I[:-1, :-1], I[:-1, 1:], I[1:, 1:], I[1:, :-1]], -1).reshape(-1, 4)
    F = np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]])
    # Round so that the outside is the front.
    v = P.reshape(-1, 3)
    fn = np.cross(v[F[:, 1]] - v[F[:, 0]], v[F[:, 2]] - v[F[:, 0]])
    if (fn * N.reshape(-1, 3)[F[:, 0]]).sum() < 0:
        F = F[:, ::-1]
        fn = -fn
    F = F[np.linalg.norm(fn, axis=1) > 1e-9]
    b0, b1, bw = p.bones(P, Tt)
    return dict(P=v, N=N.reshape(-1, 3), uv=uv.reshape(-1, 2), b0=b0.reshape(-1), b1=b1.reshape(-1), w=bw.reshape(-1), F=F, handed=-1.0 if flip else 1.0)


def model(level, set_name, patches=None):
    out, n = [], 0
    for p in patches or [p for p in PATCHES if p.set == set_name and p.upto >= ("near", "mid", "far").index(level)]:
        g = grid(p, level)
        p.handed = g["handed"]
        g["F"] = g["F"] + n
        n += len(g["P"])
        out.append(g)
    return {k: np.concatenate([g[k] for g in out]) for k in ("P", "N", "uv", "b0", "b1", "w", "F")}


MODELS = {(lv, s): model(lv, s) for lv in FINE for s in SETS}
for lv in FINE:
    log(lv, "model:", sum(len(MODELS[lv, s]["F"]) for s in SETS), "triangles,", sum(len(MODELS[lv, s]["P"]) for s in SETS), "corners")


# ---------------------------------------------------------------------------------------------- baked light
def mesh(name, M, uv=True):
    me = bpy.data.meshes.new(name)
    me.vertices.add(len(M["P"]))
    me.vertices.foreach_set("co", M["P"].astype(np.float32).ravel())
    F = M["F"]
    me.loops.add(F.size)
    me.loops.foreach_set("vertex_index", F.astype(np.int32).ravel())
    me.polygons.add(len(F))
    me.polygons.foreach_set("loop_start", np.arange(0, F.size, 3, dtype=np.int32))
    me.update(calc_edges=True)
    me.polygons.foreach_set("use_smooth", np.ones(len(F), bool))
    if uv:
        l = me.uv_layers.new(name="UVMap")
        q = M["uv"][F.ravel()].copy()
        q[:, 1] = 1 - q[:, 1]  # Blender's v runs up, glTF's down
        l.data.foreach_set("uv", q.astype(np.float32).ravel())
    me.normals_split_custom_set_from_vertices(M["N"].astype(np.float32))
    o = bpy.data.objects.new(name, me)
    scene.collection.objects.link(o)
    return o


scene.render.engine = "CYCLES"
scene.cycles.seed = 7
scene.cycles.use_denoising = False
if "--cpu" not in argv:
    prefs = bpy.context.preferences.addons["cycles"].preferences
    for kind in ("OPTIX", "CUDA"):
        try:
            prefs.compute_device_type = kind
            prefs.get_devices()
            if any(d.type == kind for d in prefs.devices):
                for d in prefs.devices:
                    d.use = d.type == kind
                scene.cycles.device = "GPU"
                log("baking with", kind)
                break
        except TypeError as e:
            log("no", kind, e)


def principled(name, colour, img=None, emit=0.0):
    m = bpy.data.materials.new(name)
    nt = m.node_tree
    b = nt.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*colour, 1)
    b.inputs["Roughness"].default_value = 1
    if emit:
        b.inputs["Emission Color"].default_value = (1, 1, 1, 1)
        b.inputs["Emission Strength"].default_value = emit
    if img:
        n = nt.nodes.new("ShaderNodeTexImage")
        n.image = img
        nt.nodes.active = n
    return m


def baked(objs, kind, fill, **k):
    """Bake every object onto one picture each set of maps has; rows top first."""
    out = {}
    for s in SETS:
        img = bpy.data.images.new(f"{s}_{kind}", SIZE, SIZE, float_buffer=True)
        img.colorspace_settings.name = "Non-Color"
        img.pixels.foreach_set(np.full(SIZE * SIZE * 4, fill, np.float32))
        for o in objs:
            if not o.name.startswith(s):
                continue
            o.data.materials.clear()
            o.data.materials.append(principled(f"bake_{o.name}_{kind}", (0.62, 0.55, 0.45), img))
            bpy.ops.object.select_all(action="DESELECT")
            o.select_set(True)
            bpy.context.view_layer.objects.active = o
            bpy.ops.object.bake(type=kind, margin=PAD, margin_type="EXTEND", use_clear=False, target="IMAGE_TEXTURES", **k)
        a = np.empty(SIZE * SIZE * 4, np.float32)
        img.pixels.foreach_get(a)
        out[s] = np.flipud(a.reshape(SIZE, SIZE, 4))[..., 0].astype(np.float32)
        log(s, kind, "baked")
    return out


plates = [p for p in PATCHES if p.name == "plate"]
rest = {s: [p for p in PATCHES if p.set == s and p.name != "plate"] for s in SETS}
whole = [mesh(f"{s}_whole", model("near", s, rest[s])) for s in SETS]
shut = mesh("stem_plates", model("near", "stem", plates))
bpy.ops.mesh.primitive_plane_add(size=30, location=(0, 0, 0))
floor = bpy.context.object
floor.data.materials.append(principled("floor", (0.1, 0.08, 0.06)))
world = bpy.data.worlds.new("w")
scene.world = world
world.light_settings.distance = 1.6  # what is further off than this shades nothing
scene.cycles.samples = SAMPLES
# Occlusion: the body by itself with the plates away, then the plates lying on it.
shut.hide_render = True
occ = baked(whole, "AO", 1.0)
shut.hide_render = False
o2 = baked([shut], "AO", 1.0)
occ["stem"] = np.minimum(occ["stem"], o2["stem"])
# The lantern's light: a glowing body where it hangs, no other light; plates away for the body, then on for their inner sides.
bpy.ops.mesh.primitive_uv_sphere_add(segments=32, ring_count=16, radius=0.24, location=body.HEART)
lantern = bpy.context.object
lantern.scale = (0.8, 0.8, 1.5)
lantern.data.materials.append(principled("lantern", (0, 0, 0), emit=30.0))
world.node_tree.nodes["Background"].inputs[0].default_value = (0, 0, 0, 1)
floor.hide_render = True
scene.cycles.samples = SAMPLES * 3
scene.cycles.max_bounces = 5
shut.hide_render = True
lit = baked(whole, "DIFFUSE", 0.0, pass_filter={"DIRECT", "INDIRECT"})
shut.hide_render = False
l2 = baked([shut], "DIFFUSE", 0.0, pass_filter={"DIRECT", "INDIRECT"})
lit["stem"] = np.maximum(lit["stem"], l2["stem"])
for s in SETS:
    v = lit[s]
    b = v.copy()  # rays few, grain fine: a soft blur
    for _ in range(3):
        b = (b + np.roll(b, 1, 0) + np.roll(b, -1, 0) + np.roll(b, 1, 1) + np.roll(b, -1, 1)) / 5
    lit[s] = np.clip(1 - np.exp(-b * 0.55), 0, 1)
    log(s, "light: mean %.3f, most %.2f" % (lit[s].mean(), v.max()))
for o in (*whole, shut, floor, lantern):
    bpy.data.objects.remove(o)


# ---------------------------------------------------------------------------------------------- the maps
def lin(*c):
    return np.array(c, np.float32)


RIDGE_A, RIDGE_B, VALLEY, LICHEN = lin(.120, .098, .076), lin(.265, .225, .178), lin(.020, .015, .011), lin(.255, .262, .225)
BARE, GREY, TORN, SAWN, MUD = lin(.400, .295, .185), lin(.300, .265, .215), lin(.470, .310, .165), lin(.340, .275, .195), lin(.062, .046, .032)


def paint(p, S, P, up):
    """Colour and roughness of patch p's texels: S from its skin, P where they are, `up` how much they face the sky."""
    fine, fur = S["fine"], S["fur"]
    x, y, z = P[..., 0], P[..., 1], P[..., 2]
    big = fbm(x * 0.9 + 3, y * 0.9, z * 0.9, 3)
    c = mix(RIDGE_A, RIDGE_B, step(-0.35, 0.45, fine + big * 0.6))
    c = mix(c, LICHEN, 0.65 * step(0.08, 0.30, fbm(x * 2.2 + 40, y * 2.2, z * 2.2, 4)) * (1 - fur))
    c = mix(c, VALLEY, np.clip(fur * 0.92 + S["crk"] * 0.5, 0, 1))
    rough = 0.86 + 0.08 * fine
    # Whole stretches differ: red-brown young bark, black where it stays wet, ash-grey where the wind dries it.
    kind = fbm(x * 0.7 + 21, y * 0.7, z * 0.45 + p.q, 2)
    c = c * mix(lin(1.18, 0.98, 0.80), lin(0.92, 1.0, 1.06), step(-0.25, 0.25, kind)) * (0.72 + 0.62 * step(-0.45, 0.45, fbm(x * 1.3, y * 1.3 + 17, z * 0.8, 2)))[..., None]
    # Bare wood: pale where it is fresh, grey where it has stood in the weather.
    old = step(-0.15, 0.2, fbm(x * 1.7 + 11, y * 1.7, z * 1.2, 3))
    w = mix(BARE, GREY, old) * (0.86 + 0.5 * S["grain"][..., None] * 0.5)
    w = mix(w, VALLEY * 2.2, S["chk"] * 0.8)
    c, rough = mix(c, w, S["off"]), rough * (1 - S["off"]) + (0.62 + 0.1 * fine) * S["off"]
    if p.cap:
        e = mix(TORN, BARE, step(-0.2, 0.3, fine)) if p.end == "torn" else mix(SAWN, GREY, old)
        e = e * (0.72 + 0.55 * step(-0.2, 0.2, S["grain"]))[..., None]
        if p.end == "sawn":
            e = mix(e * 0.55, e, step(-0.6, 0.4, S["h"] / 0.0006))
        c, rough = mix(c, e, S["cut"]), rough * (1 - S["cut"]) + 0.7 * S["cut"]
    if p.kind == "callus":
        c = mix(RIDGE_A * 1.1, RIDGE_B * 1.05, step(-0.4, 0.4, fine)) * (1 - 0.45 * fur[..., None])
        c = mix(c, VALLEY * 0.8, S["hole"])
    elif p.kind == "stone":
        c = mix(lin(.085, .085, .08), lin(.21, .205, .19), step(-0.4, 0.5, fine + big))
        rough = 0.55 + 0.15 * fine
    elif p.kind == "clod":  # earth of the bank, with threads of root in it
        c = mix(MUD, lin(.15, .115, .08), step(-0.3, 0.5, fine))
        c = mix(c, RIDGE_B * 0.8, 0.8 * (1 - step(0.02, 0.09, np.abs(perlin(x * 7, y * 7 + 3, z * 7)))))
        rough = 0.93 + 0 * fine
    elif p.kind == "plank":  # an old rowing boat's: blue-grey paint gone from most of it
        worn = step(-0.10, 0.10, fbm(x * 3.2 + 7, y * 3.2, z * 1.1, 4) + 0.25 * S["grain"])
        c = mix(lin(.055, .125, .165), GREY * 0.75, worn) * (0.8 + 0.35 * step(-0.3, 0.3, S["grain"]))[..., None]
        c = mix(c, VALLEY, S["chk"] * 0.7)
        rough = 0.5 + 0.35 * worn
    # Water runs down it in dark, shining streaks; its feet stand in the mud of the bank.
    a = np.arctan2(x - np.where(np.abs(x) > 1.5, np.sign(x) * 2.3, 0), y - 0.2)
    wet = step(0.02, 0.22, fbm(a * 3.4, z * 0.42, x * 0.3 + 9, 3) + 0.12 * big) * (0.55 + 0.45 * fur)
    c, rough = c * (1 - 0.66 * wet)[..., None], rough * (1 - 0.60 * wet)
    mud = step(0.75, 0.12, z + 0.35 * big + 0.12 * fine)
    c, rough = mix(c, MUD * (0.7 + 0.6 * step(-0.4, 0.4, fine))[..., None], mud * 0.85), rough * (1 - 0.35 * mud)
    # The rain has run through it for years: darker below its ledges than on them.
    c = c * (0.80 + 0.26 * step(-0.5, 0.9, up))[..., None]
    return c, np.clip(rough, 0.2, 1)


maps = {s: dict(color=np.zeros((SIZE, SIZE, 4), np.float32), normal=np.tile(np.array([.5, .5, 1], np.float32), (SIZE, SIZE, 1)), orm=np.ones((SIZE, SIZE, 3), np.float32)) for s in SETS}
for s in SETS:
    maps[s]["color"][..., :3] = RIDGE_A
for p in PATCHES:
    X, Y, w, h = p.rect
    e = PAD // 2 + 1
    u = (np.arange(-e, w + e) + 0.5) / w
    v = (np.arange(-e, h + e) + 0.5) / h
    Tt, A = np.meshgrid(np.clip(v, 0, 1), u % 1.0, indexing="ij")
    S = p.skin(Tt, A)
    # Where each texel is: from a coarse grid of the surface.
    gt, ga = np.linspace(0, 1, 40), np.linspace(0, 1, 25)
    G = p.place(*np.meshgrid(gt, ga, indexing="ij"))
    ft, fa = Tt * 39, A * 24
    i, j = np.minimum(ft.astype(int), 38), np.minimum(fa.astype(int), 23)
    kt, ka = (ft - i)[..., None], (fa - j)[..., None]
    P = G[i, j] * (1 - kt) * (1 - ka) + G[i + 1, j] * kt * (1 - ka) + G[i, j + 1] * (1 - kt) * ka + G[i + 1, j + 1] * kt * ka
    da = np.gradient(G, axis=1)
    N = unit(np.cross(da, np.gradient(G, axis=0))) * p.handed
    up = N[np.minimum((ft + 0.5).astype(int), 39), np.minimum((fa + 0.5).astype(int), 24), 2]
    colour, rough = paint(p, S, P, up)
    H = S["h"]
    L, W = p.size()
    # The relief as a normal: how it rises along u (round) and v (along), in the strip's own metres.
    gx = np.gradient(H, axis=1) / (W / w)
    gy = np.gradient(H, axis=0) / (L / h)
    n = unit(np.stack([-gx * 1.15, gy * 1.15, np.ones_like(gx)], -1))
    # Small hollows shade themselves.
    blur = H.copy()
    for r in (1, 2, 3):
        blur = (blur * 2 + np.roll(blur, r, 0) + np.roll(blur, -r, 0) + np.roll(blur, r, 1) + np.roll(blur, -r, 1)) / 6
    cav = np.clip(1 + (H - blur) * 42, 0.35, 1.1)
    ys, xs = slice(Y - e, Y + h + e), slice(X - e, X + w + e)
    m = maps[p.set]
    m["color"][ys, xs, :3] = colour * (0.55 + 0.45 * cav)[..., None]
    m["normal"][ys, xs] = n * 0.5 + 0.5
    m["orm"][ys, xs] = np.stack([np.clip(cav, 0, 1), rough, np.clip(0.25 + 0.75 * step(-0.004, 0.012, H - blur + 0.003) * (1 - S["fur"]), 0, 1)], -1)
for s in SETS:
    maps[s]["orm"][..., 0] *= np.clip(occ[s] * 1.05, 0, 1)
    maps[s]["color"][..., 3] = 0.5 + 0.5 * lit[s]
log("maps painted")


# ---------------------------------------------------------------------------------------------- everything thin that swings
class Hair:
    """Rods, twigs, leaves, weed, loose bark and wire: corners with a colour, how limp, where they hang from, a number."""

    def __init__(self):
        self.k = {n: [] for n in ("P", "N", "uv", "col", "root", "b0", "F")}
        self.n = 0

    def add(self, P, N, t, F, colour, limp, root, number, bone, rank=0.0):
        P = np.asarray(P, float)
        m = len(P)
        one = np.ones(m)
        F, N = np.asarray(F), np.asarray(N, float)
        fn = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]])
        turned = (fn * N[F[:, 0]]).sum(-1) < 0
        F = np.where(turned[:, None], F[:, ::-1], F)
        self.k["P"].append(P)
        self.k["N"].append(unit(N))
        self.k["uv"].append(np.stack([np.broadcast_to(t, m), rank * one], -1))
        c = np.broadcast_to(np.asarray(colour, float), (m, 3))
        self.k["col"].append(np.concatenate([to_srgb(c), np.broadcast_to(limp, m)[:, None]], -1))
        self.k["root"].append(np.concatenate([np.broadcast_to(root, (m, 3)), number * one[:, None]], -1))
        self.k["b0"].append(np.full(m, body.B[bone]))
        self.k["F"].append(np.asarray(F) + self.n)
        self.n += m

    def tube(self, pts, colour, limp, number, bone, sides=3, tip=None, root=None):
        """A thin round thing along rows (x, y, z, r)."""
        R = np.asarray(pts, float)
        from spirit_wood import frames
        _, N, Bn = frames(R[:, :3])
        a = np.arange(sides) * 2 * math.pi / sides
        O = N[:, None] * np.cos(a)[None, :, None] + Bn[:, None] * np.sin(a)[None, :, None]
        P = R[:, None, :3] + O * R[:, 3][:, None, None]
        t = np.repeat(np.linspace(0, 1, len(R)), sides)
        I = np.arange(len(R) * sides).reshape(len(R), sides)
        J = np.roll(I, -1, 1)
        F = np.concatenate([np.stack([I[:-1], J[:-1], J[1:]], -1).reshape(-1, 3), np.stack([I[:-1], J[1:], I[1:]], -1).reshape(-1, 3)])
        c = np.asarray(colour, float) if tip is None else mix(np.asarray(colour, float), np.asarray(tip, float), t)
        self.add(P.reshape(-1, 3), O.reshape(-1, 3), t, F, c, limp, R[0, :3] if root is None else root, number, bone)

    def ribbon(self, pts, across, colour, limp, number, bone, tip=None):
        """A flat strip along rows (x, y, z, half its width)."""
        R = np.asarray(pts, float)
        d = unit(across)
        P = np.stack([R[:, :3] - d * R[:, 3:4], R[:, :3] + d * R[:, 3:4]], 1)
        T = unit(np.gradient(R[:, :3], axis=0))
        N = np.repeat(unit(np.cross(T, d)), 2, axis=0)
        t = np.repeat(np.linspace(0, 1, len(R)), 2)
        F = []
        for i in range(len(R) - 1):
            F += [(2 * i, 2 * i + 1, 2 * i + 3), (2 * i, 2 * i + 3, 2 * i + 2)]
        c = np.asarray(colour, float) if tip is None else mix(np.asarray(colour, float), np.asarray(tip, float), t)
        self.add(P.reshape(-1, 3), N, t, F, c, limp, R[0, :3], number, bone)

    def done(self):
        return {k: np.concatenate(v) for k, v in self.k.items()}


def rod_list():
    rs = np.random.RandomState(77)
    rods = []
    mid = np.array([0.03, -0.60, 3.75])
    for i, (c, r) in enumerate(CROWN):
        for j in range(4 + (i % 3 == 0)):
            d = unit(unit(c - mid) * np.array([0.75, 0.75, 1.1]) + np.array([0, 0.18, 0.62]) + rs.uniform(-0.24, 0.24, 3))
            rods.append((c + d * r * 0.8, d, rs.uniform(1.15, 2.45), rs.uniform(0.014, 0.024), "head"))
    for c, r, bone, n in (((-1.10, -0.02, 3.80), 0.2, "chest", 9), ((1.05, 0.02, 3.70), 0.15, "chest", 6), ((-0.45, 0.70, 3.45), 0.15, "chest", 4), ((-1.95, -0.05, 3.05), 0.1, "upperL", 3), ((2.95, 0.10, 2.80), 0.05, "foreR", 2)):
        for j in range(n):
            d = unit(np.array([math.copysign(0.35, c[0]), 0.15, 1.0]) + rs.uniform(-0.45, 0.45, 3))
            rods.append((np.array(c) + d * r, d, rs.uniform(0.5, 1.35), rs.uniform(0.009, 0.015), bone))
    return rods


def make_hair():
    """Two layers: what every model shows, then what only Medium and up adds."""
    rs = np.random.RandomState(78)
    layers = [Hair(), Hair()]
    rods = rod_list()
    order = rs.permutation(len(rods))
    leaf_c = (lin(.44, .33, .055), lin(.36, .22, .05), lin(.30, .30, .07), lin(.20, .13, .06))
    for i, (c, d, L, r, bone) in enumerate(rods):
        number = 0.05 + 0.9 * order[i] / len(rods)
        h = layers[0 if i % 2 == 0 else 1]
        pts, p, e = [], np.array(c), np.array(d)
        bow, red = rs.uniform(-0.10, 0.10, 3) + np.array([0, 0, 0.05]), rs.rand()
        for k in range(6):
            pts.append((*p, r * (1 - 0.80 * k / 5)))
            e = unit(e + bow + rs.uniform(-0.05, 0.05, 3))
            p = p + e * L / 5
        h.tube(pts, mix(lin(.15, .115, .06), lin(.13, .075, .045), red), 0.35, number, bone, tip=mix(lin(.30, .21, .065), lin(.22, .085, .04), red))
        for j in range(int(L * 4.2)):  # long narrow willow leaves; the first few of the whole head hang on all winter
            t = rs.uniform(0.35, 0.99)
            q = np.array([np.interp(t, np.linspace(0, 1, 6), [a[m] for a in pts]) for m in range(3)])
            o = unit(np.array([rs.uniform(-1, 1), rs.uniform(-1, 1), rs.uniform(-0.9, 0.3)]))
            s, b = rs.uniform(0.055, 0.10), unit(np.cross(o, rs.uniform(-1, 1, 3)))
            P = [q, q + o * s * 0.45 + b * s * 0.12, q + o * s, q + o * s * 0.45 - b * s * 0.12]
            layers[1 if j % 3 else 0].add(P, np.repeat(unit(np.cross(o, b))[None], 4, 0), np.array([t, t, t, t]), [(0, 1, 2), (0, 2, 3)], leaf_c[rs.randint(4)] * rs.uniform(0.75, 1.15), 0.35, c, number, bone, rank=0.02 + 0.98 * rs.rand())
    # Water weed and mud-coloured threads, hung where the brook left them.
    spots = [((-1.75, -0.35, 2.70), .25, "upperL", 9), ((-2.45, -0.75, 1.75), .22, "foreL", 8), ((-2.2, -1.5, 0.75), .4, "handL", 8), ((1.75, -0.12, 2.85), .25, "upperR", 8), ((2.55, -0.70, 1.75), .2, "foreR", 8),
             ((0.0, -0.45, 3.52), .5, "chest", 8), ((-0.5, 0.55, 2.3), .4, "spine", 6), ((0.55, 0.7, 2.2), .4, "spine", 6), ((0.0, 0.8, 1.35), .5, "hips", 9), ((0.05, -0.75, 3.78), .55, "head", 7)]
    for (x, y, z), sp, bone, n in spots:
        for k in range(n):
            p = np.array([x, y, z]) + rs.uniform(-sp, sp, 3) * np.array([1, 1, 0.5])
            L, w = rs.uniform(0.35, 1.05), rs.uniform(0.004, 0.012)
            a = rs.uniform(0, math.pi)
            pts = [(p[0] + 0.03 * math.sin(i * 1.3 + k), p[1] + 0.03 * math.cos(i * 1.1 + k), p[2] - L * i / 5, w * (1 - 0.6 * i / 5)) for i in range(6)]
            layers[k % 2].ribbon(pts, (math.cos(a), math.sin(a), 0), lin(.060, .075, .030) * rs.uniform(0.6, 1.4), 1.0, 1.0, bone, tip=lin(.115, .110, .050))
    # Bark hanging loose off the arms and the stem.
    for (x, y, z), sp, bone, n in (((-1.7, -0.45, 2.75), .3, "upperL", 5), ((-2.45, -1.0, 1.5), .25, "foreL", 5), ((1.9, -0.25, 2.75), .3, "upperR", 5), ((2.6, -0.75, 1.75), .22, "foreR", 6), ((-0.75, -0.55, 2.6), .3, "spine", 3), ((0.8, 0.5, 2.4), .3, "spine", 4)):
        for k in range(n):
            p = np.array([x, y, z]) + rs.uniform(-sp, sp, 3) * np.array([1, 1, 0.8])
            L, w = rs.uniform(0.22, 0.62), rs.uniform(0.02, 0.05)
            a, c = rs.uniform(0, 2 * math.pi), rs.uniform(-0.3, 0.3)
            pts = [(p[0] + 0.10 * (i / 4) ** 2 * math.cos(a), p[1] + 0.10 * (i / 4) ** 2 * math.sin(a), p[2] - L * i / 4, w * (1 - 0.35 * i / 4)) for i in range(5)]
            layers[k % 2].ribbon(pts, (math.sin(a) + c, -math.cos(a), 0.1), lin(.135, .105, .075) * rs.uniform(0.6, 1.2), 0.6, 1.0, bone, tip=lin(.20, .145, .09))
    # The fence it once stood in: three rusty turns of wire grown into it, a loose end, half a post still on it.
    turns = []
    for i in range(3 * 22 + 1):
        a = 2 * math.pi * i / 22 + 0.6
        z = 2.02 + 0.20 * i / 22 + 0.05 * math.sin(a * 1.7)
        cx, cy, ax, by = body.stem_at(z)
        mid, wide = body.split_at(z)
        out = 0.275 + 0.03 * math.sin(a * 5)
        turns.append((cx + (ax + out) * math.sin(a), cy - (by + out) * math.cos(a), z, 0.009))
    turns = np.array(turns)
    front = np.abs(np.arctan2(turns[:, 0], -(turns[:, 1] - 0.3))) < 0.75  # snapped where the split tore open
    run = []
    for i in range(len(turns) + 1):
        if i < len(turns) and not front[i]:
            run.append(turns[i])
            continue
        if len(run) > 2:
            layers[0].tube(run, lin(.17, .075, .035), 0.0, 1.0, "spine", root=run[0][:3])
            for q in run[2:-1:3]:
                for s in (-1, 1):
                    layers[1].tube([(q[0], q[1], q[2], 0.004), (q[0] + 0.02 * s, q[1] + 0.012, q[2] + 0.035 * s, 0.002)], lin(.20, .09, .04), 0.0, 1.0, "spine", root=q[:3])
        run = []
    e = np.array([-0.66, 1.40, 2.42])
    layers[0].tube([(*e, .0065), (e[0] - .05, e[1] + .08, e[2] - .22, .0065), (e[0] - .02, e[1] + .10, e[2] - .48, .0065)], lin(.17, .075, .035), 0.5, 1.0, "spine")
    layers[0].tube([(e[0] - .05, e[1] + .09, e[2] - .36, .050), (e[0] - .01, e[1] + .11, e[2] - .62, .056), (e[0] + .03, e[1] + .10, e[2] - .90, .052), (e[0] + .03, e[1] + .11, e[2] - .99, .018)], lin(.21, .185, .15), 0.5, 1.0, "spine", sides=6, root=e)
    A, C = (l.done() for l in layers)
    light = len(A["F"])
    out = {k: np.concatenate([A[k], C[k] + (len(A["P"]) if k == "F" else 0)]) for k in A}
    return out, light


HAIR, HAIR_LIGHT = make_hair()
log("hair:", len(HAIR["F"]), "triangles, the light half", HAIR_LIGHT)


def make_heart():
    """The lantern: no lamp but a hanging, uneven thing, longer than wide, pinched where its roots hold it."""
    m, n = 20, 16
    t, a = np.meshgrid(np.linspace(0.01, 0.99, n + 1), np.linspace(0, 1, m + 1), indexing="ij")
    th, A = t * math.pi, a * 2 * math.pi
    D = np.stack([np.sin(th) * np.cos(A), np.sin(th) * np.sin(A), np.cos(th)], -1)
    r = 1 + 0.55 * fbm(D[..., 0] * 1.6 + 5, D[..., 1] * 1.6, D[..., 2] * 1.1, 2) + 0.07 * np.cos(A * 5 + D[..., 2] * 3)
    P = D * r[..., None] * np.array([0.205, 0.195, 0.40]) * (1 - 0.22 * D[..., 2:3])
    N = unit(np.cross(np.gradient(P, axis=1), np.gradient(P, axis=0)))
    if (N * D).sum() < 0:
        N = -N
    I = np.arange((n + 1) * (m + 1)).reshape(n + 1, m + 1)
    q = np.stack([I[:-1, :-1], I[1:, :-1], I[1:, 1:], I[:-1, 1:]], -1).reshape(-1, 4)
    F = np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]])
    v = P.reshape(-1, 3)
    fn = np.cross(v[F[:, 1]] - v[F[:, 0]], v[F[:, 2]] - v[F[:, 0]])
    if (fn * D.reshape(-1, 3)[F[:, 0]]).sum() < 0:
        F = F[:, ::-1]
    return dict(P=v, N=N.reshape(-1, 3), uv=np.stack([a, t], -1).reshape(-1, 2), F=F)


HEART = make_heart()


# ---------------------------------------------------------------------------------------------- write: the maps
def half(img):
    return (img[0::2, 0::2] + img[1::2, 0::2] + img[0::2, 1::2] + img[1::2, 1::2]) / 4


def write(path, rgba, colour, fmt):
    """An image file of `rgba` (rows top first; linear values, sRGB-encoded here if `colour`)."""
    h, w, c = rgba.shape
    data = np.ones((h, w, 4))
    data[..., :c] = rgba
    if colour:
        data[..., :3] = to_srgb(data[..., :3])
    img = bpy.data.images.new(os.path.basename(path), w, h, alpha=c == 4)
    img.colorspace_settings.name = "sRGB" if colour else "Non-Color"
    img.pixels.foreach_set(np.flipud(np.clip(data, 0, 1)).astype(np.float32).reshape(-1))
    img.file_format = fmt
    img.filepath_raw = path
    if fmt == "WEBP":
        img.save(quality=90)
    else:
        img.save()
    bpy.data.images.remove(img)


def encoder():
    """basisu (WASI), as tools/ktx2.py fetches it: tools/.bin/basisu/, checked against its SHA-256."""
    path = os.path.join(ROOT, "tools", ".bin", "basisu", "basisu_st.wasm")
    sha = "7b8837e020e48239ab3085697a16334649c07ef121f5a6556d8b17919938a143"
    if not os.path.exists(path):
        os.makedirs(os.path.dirname(path), exist_ok=True)
        url = "https://raw.githubusercontent.com/BinomialLLC/basis_universal/v2_1_0r/bin/basisu_st.wasm"
        log("fetching", url)
        with urllib.request.urlopen(url) as r:
            data = r.read()
        if hashlib.sha256(data).hexdigest() != sha:
            sys.exit("basisu_st.wasm: unexpected SHA-256, not using it")
        with open(path, "wb") as f:
            f.write(data)
    with open(path, "rb") as f:
        if hashlib.sha256(f.read()).hexdigest() != sha:
            sys.exit(f"{path}: unexpected SHA-256; delete it to fetch it again")
    return path


# As tools/ktx2.py: ETC1S for the colours and the packed map; the relief shows most, so UASTC with strong rate-distortion.
KTX2_MODES = {
    "color": ["-etc1s", "-quality", "90"],
    "orm": ["-etc1s", "-linear", "-quality", "70"],
    "normal": ["-uastc", "-uastc_level", "2", "-uastc_rdo_l", "12", "-normal_map", "-mip_renorm", "-ktx2_zstandard_level", "18"],
    "normal_half": ["-etc1s", "-quality", "150", "-normal_map", "-mip_renorm"],
}


def ktx2(wasm, png, dst, kind):
    folder = os.path.dirname(png)
    args = KTX2_MODES[kind] + ["-ktx2", "-mipmap", "-file", os.path.basename(png), "-output_file", "out.ktx2"]
    run = subprocess.run(["node", "--no-warnings", os.path.join(ROOT, "tools", "basisu.mjs"), wasm, folder, *args], capture_output=True, text=True)
    out = os.path.join(folder, "out.ktx2")
    if run.returncode != 0 or not os.path.exists(out):
        sys.exit(f"{png}: basisu failed\n{run.stdout[-2000:]}\n{run.stderr[-2000:]}")
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    shutil.move(out, dst)


wasm = encoder() if KTX2 else None
written = []
for folder in (MAPS, os.path.join(MAPS, "ktx2"), os.path.join(MAPS, "ktx2", "half")):  # what this tool wrote before
    for f in os.listdir(folder) if os.path.isdir(folder) else []:
        if f.split("_")[0] in ("body", "tendril", *SETS) and f.endswith((".webp", ".ktx2")):
            os.unlink(os.path.join(folder, f))
with tempfile.TemporaryDirectory(prefix="spirit-") as tmp:
    for s in SETS:
        for kind in ("color", "normal", "orm"):
            for sub, pic in (("", maps[s][kind]), ("half", half(maps[s][kind]))):
                if kind == "normal":
                    pic = unit(pic * 2 - 1) * 0.5 + 0.5
                name = f"{s}_{kind}"
                if sub:
                    webp = os.path.join(MAPS, name + ".webp")
                    os.makedirs(MAPS, exist_ok=True)
                    write(webp, pic, kind == "color", "WEBP")
                    written.append(webp)
                if KTX2:
                    png = os.path.join(tmp, name + ".png")
                    write(png, pic, kind == "color", "PNG")
                    dst = os.path.join(MAPS, "ktx2", sub, name + ".ktx2")
                    ktx2(wasm, png, dst, "normal_half" if sub and kind == "normal" else kind)
                    os.unlink(png)
                    written.append(dst)
            log("written", s, kind)


# ---------------------------------------------------------------------------------------------- write: the models
BOX = np.array([-4.0, -0.5, -4.0]), 8.0  # every corner lies in this cube (glTF axes)


def glb(path, meshes, extras):
    """A GLB of quantised meshes, written by hand: the exporter writes whole floats, three times as much."""
    views, accs, nodes, ms, blob = [], [], [], [], bytearray()

    def acc(a, comp, kind, norm=False, target=34962, bounds=False):
        a = np.ascontiguousarray(a)
        row = a.dtype.itemsize * (a.shape[1] if a.ndim > 1 else 1)
        stride = (row + 3) // 4 * 4
        if target == 34962 and stride != row:
            a = np.concatenate([a, np.zeros((len(a), (stride - row) // a.dtype.itemsize), a.dtype)], 1)
        while len(blob) % 4:
            blob.append(0)
        v = dict(buffer=0, byteOffset=len(blob), byteLength=a.nbytes, target=target)
        if target == 34962:
            v["byteStride"] = stride
        blob.extend(a.tobytes())
        views.append(v)
        d = dict(bufferView=len(views) - 1, componentType=comp, count=len(a) if target == 34962 else a.size, type=kind)
        if norm:
            d["normalized"] = True
        if bounds:
            n = 3
            d["min"], d["max"] = [int(x) for x in a[:, :n].min(0)], [int(x) for x in a[:, :n].max(0)]
        accs.append(d)
        return len(accs) - 1

    q16 = lambda v: np.clip(np.round(v * 65535), 0, 65535).astype(np.uint16)
    for name, M in meshes:
        P = (to_gl(M["P"]) - BOX[0]) / BOX[1]
        assert P.min() >= 0 and P.max() <= 1, (name, P.min(0), P.max(0))
        at = dict(POSITION=acc(q16(P), 5123, "VEC3", True, bounds=True), NORMAL=acc(np.round(unit(to_gl(M["N"])) * 127).astype(np.int8), 5120, "VEC3", True), TEXCOORD_0=acc(q16(M["uv"]), 5123, "VEC2", True))
        if "w" in M:
            at["TEXCOORD_1"] = acc(np.stack([M["b0"] * 256 + np.round(M["w"] * 255), M["b1"]], -1).astype(np.uint16), 5123, "VEC2")
        elif "b0" in M:
            at["TEXCOORD_1"] = acc(np.stack([M["b0"] * 256, M["b0"]], -1).astype(np.uint16), 5123, "VEC2")
        if "col" in M:
            at["COLOR_0"] = acc(np.round(np.clip(M["col"], 0, 1) * 255).astype(np.uint8), 5121, "VEC4", True)
            root = np.concatenate([(to_gl(M["root"][:, :3]) - BOX[0]) / BOX[1], M["root"][:, 3:]], 1)
            at["_ROOT"] = acc(q16(root), 5123, "VEC4", True)
        F = M["F"]
        idx = acc(F.astype(np.uint16 if len(P) < 65536 else np.uint32).reshape(-1), 5123 if len(P) < 65536 else 5125, "SCALAR", target=34963)
        ms.append(dict(name=name, primitives=[dict(attributes=at, indices=idx)]))
        nodes.append(dict(name=name, mesh=len(ms) - 1, translation=[float(x) for x in BOX[0]], scale=[BOX[1]] * 3))
    while len(blob) % 4:
        blob.append(0)
    doc = dict(asset=dict(version="2.0", generator="tools/brook_spirit.py"), extensionsUsed=["KHR_mesh_quantization"], extensionsRequired=["KHR_mesh_quantization"],
               scene=0, scenes=[dict(nodes=list(range(len(nodes))), extras=extras)], nodes=nodes, meshes=ms, accessors=accs, bufferViews=views, buffers=[dict(byteLength=len(blob))])
    j = json.dumps(doc, separators=(",", ":")).encode()
    j += b" " * (-len(j) % 4)
    with open(path, "wb") as f:
        f.write(struct.pack("<4sII", b"glTF", 2, 12 + 8 + len(j) + 8 + len(blob)))
        f.write(struct.pack("<I4s", len(j), b"JSON") + j)
        f.write(struct.pack("<I4s", len(blob), b"BIN\0") + blob)
    written.append(path)


r3 = lambda v: [round(float(x), 4) for x in to_gl(np.asarray(v, float))]
extras = dict(bones=[dict(name=n, at=r3(body.PIVOT[n])) for n, _ in body.BONES], heart=r3(body.HEART), light=int(HAIR_LIGHT * 3),
              eyes=[dict(at=r3(c), r=round(R, 3), d=r3(unit(d))) for (c, R, _), d in zip(body.EYES, ((-0.26, -1, -0.04), (0.26, -1, -0.02)))])
heart = dict(HEART, P=HEART["P"] + body.HEART)
os.makedirs(os.path.dirname(OUT), exist_ok=True)
glb(OUT, [(f"{s}_near", MODELS["near", s]) for s in SETS], extras)
glb(OUT.replace(".glb", "-low.glb"), [(f"{s}_{lv}", MODELS[lv, s]) for lv in ("mid", "far") for s in SETS] + [("hair", HAIR), ("heart", heart)], extras)
for p in written:
    print(f"  {os.path.relpath(p, ROOT)}: {os.path.getsize(p) / 1024:.0f} KB")


# ---------------------------------------------------------------------------------------------- a look at it
def look(folder):
    os.makedirs(folder, exist_ok=True)

    def picture(name, a, colour):
        img = bpy.data.images.new(name, SIZE, SIZE, alpha=True, float_buffer=True)
        img.colorspace_settings.name = "Non-Color"
        d = np.ones((SIZE, SIZE, 4), np.float32)
        d[..., :a.shape[2]] = a
        img.pixels.foreach_set(np.flipud(d).ravel())
        return img

    for s in SETS:
        for level in ("near",):
            o = mesh(f"look_{s}", MODELS[level, s])
            m = principled(f"look_{s}", (1, 1, 1))
            nt = m.node_tree
            b = nt.nodes["Principled BSDF"]
            c, n, q = (nt.nodes.new("ShaderNodeTexImage") for _ in range(3))
            alb = maps[s]["color"].copy()
            alb[..., :3] *= (0.35 + 0.65 * maps[s]["orm"][..., :1])
            c.image, n.image, q.image = picture(f"c{s}", alb, True), picture(f"n{s}", maps[s]["normal"], False), picture(f"o{s}", maps[s]["orm"], False)
            nm, sp, mul = nt.nodes.new("ShaderNodeNormalMap"), nt.nodes.new("ShaderNodeSeparateColor"), nt.nodes.new("ShaderNodeMath")
            nt.links.new(c.outputs[0], b.inputs["Base Color"])
            nt.links.new(n.outputs[0], nm.inputs["Color"])
            nt.links.new(nm.outputs[0], b.inputs["Normal"])
            nt.links.new(q.outputs[0], sp.inputs[0])
            nt.links.new(sp.outputs[1], b.inputs["Roughness"])
            mul.operation = "MULTIPLY_ADD"
            mul.inputs[1].default_value, mul.inputs[2].default_value = 2.0, -1.0
            nt.links.new(c.outputs[1], mul.inputs[0])
            b.inputs["Emission Color"].default_value = (0.55, 1.0, 0.62, 1)
            nt.links.new(mul.outputs[0], b.inputs["Emission Strength"])
            o.data.materials.append(m)
    h = dict(HAIR)
    keep = (h["uv"][h["F"][:, 0], 1] < 0.14)
    h["F"] = h["F"][keep]
    o = mesh("look_hair", dict(h, uv=h["uv"]), uv=False)
    at = o.data.attributes.new("c", "FLOAT_COLOR", "POINT")
    c = h["col"].copy()
    c[:, :3] = np.where(c[:, :3] <= 0.04045, c[:, :3] / 12.92, ((c[:, :3] + 0.055) / 1.055) ** 2.4)
    at.data.foreach_set("color", c.astype(np.float32).ravel())
    m = principled("look_hair", (1, 1, 1))
    n = m.node_tree.nodes.new("ShaderNodeAttribute")
    n.attribute_name = "c"
    m.node_tree.links.new(n.outputs[0], m.node_tree.nodes["Principled BSDF"].inputs["Base Color"])
    o.data.materials.append(m)
    glow = principled("glow", (0, 0, 0), emit=9.0)
    glow.node_tree.nodes["Principled BSDF"].inputs["Emission Color"].default_value = (0.62, 1.0, 0.68, 1)
    o = mesh("look_heart", heart, uv=False)
    o.data.materials.append(glow)
    for (c, R, _), d in zip(body.EYES, ((-0.26, -1, -0.04), (0.26, -1, -0.02))):
        bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=8, radius=R * 0.36, location=c - unit(d) * 0.17)
        bpy.context.object.data.materials.append(glow)
    bpy.ops.mesh.primitive_plane_add(size=200)
    bpy.context.object.data.materials.append(principled("earth", (0.055, 0.038, 0.024)))
    bg = world.node_tree.nodes["Background"]
    bg.inputs[0].default_value, bg.inputs[1].default_value = (0.50, 0.58, 0.68, 1), 0.8
    su = bpy.data.lights.new("sun", "SUN")
    su.energy, su.angle, su.color = 3.2, 0.03, (1, 0.88, 0.72)
    so = bpy.data.objects.new("sun", su)
    so.rotation_euler = (math.radians(50), 0, math.radians(-42))
    scene.collection.objects.link(so)
    scene.view_settings.view_transform = "AgX"
    scene.cycles.samples, scene.cycles.use_denoising = 64, True
    from mathutils import Vector
    views = dict(front=((0, -10.5, 1.7), (0, 0, 2.95), 40), quarter=((-7.2, -7.4, 1.7), (0, 0, 2.8), 40), back=((4.6, 9.4, 1.8), (0, 0.2, 2.9), 40), right=((9.6, -3.4, 1.7), (0.3, -0.2, 2.8), 40), face=((-0.7, -4.4, 2.6), (0, -0.5, 3.5), 40), arm=((-5.2, -3.4, 1.7), (-2.1, -0.7, 1.9), 45))
    for name, (at, to, lens) in views.items():
        cd = bpy.data.cameras.new(name)
        cd.lens = lens
        co = bpy.data.objects.new(name, cd)
        co.location = at
        co.rotation_euler = (Vector(to) - Vector(at)).to_track_quat("-Z", "Y").to_euler()
        scene.collection.objects.link(co)
        scene.camera = co
        scene.render.resolution_x, scene.render.resolution_y = 900, 960
        scene.render.filepath = os.path.join(folder, name + ".png")
        bpy.ops.render.render(write_still=True)
        log("looked:", name)


if LOOK:
    look(LOOK)
log("brook spirit done")
