"""Build the village police officer in Blender: a generic patrol officer, rigged and animated.

Run (Blender 5, no window):
  blender -b -P tools/police.py -- [out.glb] [preview_dir]

Generic and invented: nobody in particular and no real force's look. No emblem, no crest, no real livery or lettering
of any country's police; the only word on him is a plain "POLICE" on the back of his vest and small on its front, in Blender's built-in font
(Inter, SIL Open Font License 1.1: the letter shapes only, as geometry; docs/CREDITS.md).

Made as tools/villagers.py makes the villagers (this tool borrows its code, as tools/santa.py does): the same sculpted
public domain body (tools/assets/people/body_male.glb, Blender Studio's Human Base Meshes, CC0) with its eyes, brows and
cropped hair (Quaternius' Universal Base Characters, CC0), rigged on the villagers' skeleton (bones police_<Bone>), a
little broader than a villager, dressed here:
  - a navy jacket, and over it a fluorescent yellow-green high-visibility vest with two silver reflective bands round
    it and POLICE in navy across the back, between the shoulder blades, and small on the chest over the upper band;
  - shoulder epaulettes, a radio on the left of the chest with its short aerial, a plain metal badge shape on the right
    (no emblem);
  - a black duty belt with a buckle, pouches round it and a holster on the right hip;
  - navy trousers, black boots;
  - a navy peaked cap with a chequered band and a stiff black peak;
  - a moustache (group 8), laid on the sculpted face's own upper lip (the sculpt's beard has none there), which the game
    shows on one officer in three.
Colours by slot in the UVs as the villagers' (u: slot + 16 * group + 0.5, v: 1 - shade); the game paints them
(src/net/officer.ts) from a palette of 16 colours, with no texture at all.

Clips (police_<Clip>, 15 keys a second, in place), from recordings of people (tools/recorded.py; docs/CREDITS.md): Walk,
Jog, Run, Idle, and two looks round (Look, Look2). Made over a recorded stand: Spot (seen you: the left hand to the radio on
his chest, the right arm pointing ahead, 2 s, played once), Cuff (bent a little forward, the hands working low in front:
the arrest), Aim (both hands on a pistol held out) and Low (the pistol at the ready, down in front); the game lays the
arms of these two over the walk, the run or the stand. The armature's extras give each loop's metres (`clips`).

Output: one GLB (Y up, metres, facing +z, i.e. Blender -y): a node police holding the armature police_rig, the
skinned mesh police_body (about 6,250 triangles) and police_far (about 1,500, for further off), on the same bones.
With preview_dir it saves pictures (Eevee) of the front, the three-quarter view, the back, the chest, the face, the moustache
and the clips there.
"""
import json
import math
import os
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = argv[0] if argv else os.path.join(HERE, "..", "web", "public", "models", "police.glb")
PREVIEW = argv[1] if len(argv) > 1 else ""

# ======== The villagers' tool, borrowed: its definitions without its build (as tools/santa.py).
VIL = os.path.join(HERE, "villagers.py")
_src = open(VIL, encoding="utf-8").read()


def _part(a, b):
    i = _src.index(a)
    return _src[i:_src.index(b, i)]


V = {"__name__": "villagers_parts", "__file__": VIL}
_argv = sys.argv
sys.argv = [sys.argv[0], "--", OUT]  # villagers.py reads its own arguments when its definitions run
exec(compile(_src[:_src.index("# ======== Build everything.")], VIL, "exec"), V)
exec(compile(_part("def read_glb(", "size_raw = os.path.getsize(OUT)"), VIL, "exec"), V)
exec(compile(_part("def render(", "if PREVIEW:"), VIL, "exec"), V)
sys.argv = _argv
euler, smooth, SIDES, TAU, FPS, STEP = V["euler"], V["smooth"], V["SIDES"], V["TAU"], V["FPS"], V["STEP"]
Pose, kf = V["Pose"], V["kf"]
SKIN, HAIR, TOP, BOTTOM, SHOES, ACC, ACC2, LEGS, FRAME, WHITE, DARK, METAL, TYRE, LEATHER, LIPS, SOLE = range(16)
UMB, BAG, HAT, SCARF, SPECS, HAIR_A, HAIR_B, BEARD = 1, 2, 3, 4, 5, 6, 7, 8
# What each slot is on the officer (src/net/officer.ts paints them).
JACKET, TROUSERS, BOOTS, HIVIS, REFLECT, STRIPE, CHECK, BLACK, LETTERS = TOP, BOTTOM, SHOES, ACC, ACC2, LEGS, WHITE, DARK, FRAME

for o in list(bpy.data.objects):
    bpy.data.objects.remove(o)
scene = bpy.context.scene
scene.render.fps = FPS
bpy.context.preferences.edit.keyframe_new_interpolation_type = "LINEAR"
V["MAT"] = MAT = V["preview_material"]()


def link(o):
    scene.collection.objects.link(o)
    return o


# ======== The officer.
K = "police"
H = 1.82
V["OUTFIT"][K] = dict(jacket=0.016, quilt=0.0, hem=0.49, collar=0.022, legs=0.012, boots=0.13, shoe=0.018)
V["HAIRS"][K] = ("Hair_Buzzed", None, "Hair_Beard")
V["KINDS"][K] = dict(H=H, tris=3100, hair_tris=240, sh=0.215, hip=0.1, girth=1.08, chest=(0.18, 0.12), waist=(0.165, 0.11), head=1.0, sleeve="long",
                     clips="adult", walk=1.6, T=1.02, jog=3.6, hair="short", collar=True, base="male")
V["GAIT"][K] = dict(V["GAIT"]["man"])
BELT_W = 0.055  # the duty belt's width (m)
VEST = 0.013  # how far the vest stands out from the jacket (m)
BAND_W = 0.042  # a reflective band's width (m)
FRONT_W = 0.095  # the lettering on the chest: its width (m, before the height's scale)
FRONT_Z = 0.012  # and how far over the upper band it starts (m)
MOUSTACHE_OUT = 0.004  # how far the moustache stands out from the lip at its fullest (m)
MOUSTACHE_W = 0.062  # and its width, corner to corner (m, before the height's scale)

_sculpt = V["sculpt"]
_thin_piece = V["thin_piece"]


def thin_piece(v, f, tris):
    """The beard keeps more of its sculpt (as tools/santa.py's): only its moustache is kept, and that needs the detail."""
    return _thin_piece(v, f, 1400 if tris == 200 else tris)


V["thin_piece"] = thin_piece


def vertex_normals(co, faces):
    bm = bmesh.new()
    for p in co:
        bm.verts.new(p)
    bm.verts.ensure_lookup_table()
    for f in faces:
        try:
            bm.faces.new([bm.verts[i] for i in f])
        except ValueError:
            pass
    bm.normal_update()
    out = [v.normal.copy() for v in bm.verts]
    bm.free()
    return out


def cut_seams(S, cuts, body_slots):
    """Cut S's clothes along planes (point, normal, which faces: f(middle, arm weight)), as tools/santa.py does."""
    co, faces, look, group, wts = S["co"], S["faces"], S["look"], S["group"], S["weights"]
    names = sorted({b for w in wts for b in w})
    bidx = {b: i for i, b in enumerate(names)}
    bm = bmesh.new()
    dl = bm.verts.layers.deform.verify()
    slot_l = bm.faces.layers.int.new("slot")
    shade_l = bm.faces.layers.float.new("shade")
    grp_l = bm.faces.layers.int.new("grp")
    for p, w in zip(co, wts):
        v = bm.verts.new(p)
        for b, x in w.items():
            v[dl][bidx[b]] = x
    bm.verts.ensure_lookup_table()
    for f, (sl, sh), g in zip(faces, look, group):
        try:
            nf = bm.faces.new([bm.verts[i] for i in f])
        except ValueError:
            continue
        nf[slot_l], nf[shade_l], nf[grp_l] = sl, sh, g
    ARMI = [bidx[b] for b in ("UpperArmL", "UpperArmR", "LowerArmL", "LowerArmR", "HandL", "HandR") if b in bidx]

    def aw(v):
        return sum(x for gi, x in v[dl].items() if gi in ARMI)

    for point, normal, which in cuts:
        fs = [f for f in bm.faces if f[grp_l] == 0 and f[slot_l] in body_slots and which(f.calc_center_median(), sum(aw(v) for v in f.verts) / len(f.verts))]
        vs = {v for f in fs for v in f.verts}
        es = {e for f in fs for e in f.edges}
        bmesh.ops.bisect_plane(bm, geom=list(vs) + list(es) + fs, plane_co=Vector(point), plane_no=Vector(normal), dist=1e-5)
    bm.verts.index_update()
    bm.verts.ensure_lookup_table()
    S["co"] = [v.co.copy() for v in bm.verts]
    S["weights"] = []
    for v in bm.verts:
        w = {names[gi]: x for gi, x in v[dl].items() if x > 1e-3}
        tot = sum(w.values()) or 1.0
        S["weights"].append({b: x / tot for b, x in w.items()})
    S["faces"] = [tuple(v.index for v in f.verts) for f in bm.faces]
    S["look"] = [(f[slot_l], f[shade_l]) for f in bm.faces]
    S["group"] = [f[grp_l] for f in bm.faces]
    bm.free()


LEVELS = {}  # the heights the dressing settled on, for the gear and the lettering


def police_dress(S):
    """The officer on the sculpted body: broader in the chest and shoulders; the vest, its bands, the duty belt
    and the boots cut and coloured; the vest stood out from the jacket. Changes S in place."""
    co, faces, look, group, wts = S["co"], S["faces"], S["look"], S["group"], S["weights"]
    J = S["joints"]
    s9 = H / 1.79
    body_slots = {SKIN, TOP, BOTTOM, SHOES, SOLE, LIPS, LEGS}
    body_v = sorted({i for f, (sl, _), g in zip(faces, look, group) if sl in body_slots and g == 0 for i in f})
    w = lambda i, *bs: sum(wts[i].get(b, 0.0) for b in bs)
    # ---- Broader: the chest and the shoulders a little out, a little deeper (the vest and what is under it).
    cz = J["Chest"].z
    for i in body_v:
        p = co[i]
        t = w(i, "Chest", "Spine", "ClavicleL", "ClavicleR")
        if t < 0.3:
            continue
        f = math.exp(-((p.z - cz) / (0.2 * s9)) ** 2) * min(1.0, t)
        p.x *= 1 + 0.06 * f
        p.y *= 1 + 0.05 * f
    belt_z = J["Spine"].z - 0.025 * s9
    neck = J["Neck"].z
    vest_top = neck - 0.055 * s9
    band_a = belt_z + 0.085 * s9
    band_b = belt_z + 0.2 * s9
    boot_top = V["OUTFIT"][K]["boots"] * H
    LEVELS.update(belt=belt_z, band_a=band_a, band_b=band_b, vest_top=vest_top, boot=boot_top)
    zc = Vector((0, 0, 1))
    torso = lambda c, aw: aw < 0.5
    cuts = [((0, 0, belt_z - BELT_W / 2), zc, torso), ((0, 0, belt_z + BELT_W / 2), zc, torso), ((0, 0, vest_top), zc, torso),
            ((0, 0, band_a - BAND_W / 2), zc, torso), ((0, 0, band_a + BAND_W / 2), zc, torso),
            ((0, 0, band_b - BAND_W / 2), zc, torso), ((0, 0, band_b + BAND_W / 2), zc, torso)]
    cut_seams(S, cuts, body_slots)
    co, faces, look, group, wts = S["co"], S["faces"], S["look"], S["group"], S["weights"]
    ARM = ("UpperArmL", "UpperArmR", "LowerArmL", "LowerArmR", "HandL", "HandR")
    vest_v, belt_v = set(), set()
    for fi, f in enumerate(faces):
        sl, shade = look[fi]
        if group[fi] != 0 or sl not in (TOP, BOTTOM):
            continue
        c = sum((co[i] for i in f), Vector()) / len(f)
        aw = sum(w(i, *ARM) for i in f) / len(f)
        new = None
        if aw < 0.5 and abs(c.z - belt_z) < BELT_W / 2:
            new = (METAL, 1.0) if (abs(c.x) < 0.028 * s9 and c.y < 0) else (BLACK, 0.9)
            belt_v.update(f)
        elif sl == TOP and aw < 0.5 and belt_z + BELT_W / 2 <= c.z < vest_top:
            if abs(c.z - band_a) < BAND_W / 2 or abs(c.z - band_b) < BAND_W / 2:
                new = (REFLECT, 1.0)
            else:
                new = (HIVIS, 1.0)
            vest_v.update(f)
        if new:
            look[fi] = new
    skin_faces = [f for f, (sl, _), g in zip(faces, look, group) if g == 0]
    nrm = vertex_normals(co, skin_faces)
    for i in vest_v:
        co[i] = co[i] + nrm[i] * VEST
    for i in belt_v - vest_v:
        co[i] = co[i] + nrm[i] * 0.011
    # ---- Boots, not feet: the toes and the arch filled in, to the hull round each foot.
    for s, sg in SIDES:
        ankle = J[f"Foot{s}"]
        ids = sorted({i for f, (sl, _), g in zip(faces, look, group) if g == 0 and sl in (SHOES, SOLE) for i in f if co[i].x * sg > 0 and co[i].z < ankle.z * 0.95})
        bm = bmesh.new()
        for i in ids:
            bm.verts.new(co[i])
        hull = bmesh.ops.convex_hull(bm, input=bm.verts[:])
        tree = BVHTree.FromPolygons([v.co[:] for v in bm.verts], [[v.index for v in f.verts] for f in bm.faces]) if not bm.verts.index_update() else None
        bm.free()
        y0, y1 = min(co[i].y for i in ids), max(co[i].y for i in ids)
        xm = sum(co[i].x for i in ids) / len(ids)
        for i in ids:
            p = co[i]
            mid = Vector((xm, min(y1 - 0.05, max(y0 + 0.05, p.y)), ankle.z * 0.4))
            d = p - mid
            hit = tree.ray_cast(mid, d.normalized(), 0.4) if d.length > 1e-4 else (None,)
            if hit[0] is not None:
                k = smooth((ankle.z * 0.95 - p.z) / (ankle.z * 0.3))
                co[i] = p.lerp(hit[0] + d.normalized() * 0.004, k)
    # ---- The moustache. The sculpt's beard has none over the lip (only two strands by the corners of the mouth, under
    # the skin, that showed as dark nicks): it goes, and a moustache is laid on the sculpted face's own upper lip, a
    # little grid cast onto it, thickest in the middle, thinner and a little lower towards the corners.
    eye_z = S["eye"][2]
    mouth = eye_z - 0.075 * s9
    keep = [fi for fi in range(len(faces)) if group[fi] != BEARD]
    S["faces"] = faces = [faces[i] for i in keep]
    S["look"] = look = [look[i] for i in keep]
    S["group"] = group = [group[i] for i in keep]
    skin = BVHTree.FromPolygons([c[:] for c in co], [f for f, (sl, _), g in zip(faces, look, group) if g == 0 and sl in (SKIN, LIPS)])
    NU, NV = 14, 4
    half = MOUSTACHE_W / 2 * s9
    top, low = [], []  # its outer surface, and the same points on the skin (for its rim)
    for a in range(NU + 1):
        u = 2 * a / NU - 1
        hi = mouth + (0.025 - 0.017 * u * u) * s9  # up to the nose, coming down to the corners
        lo = mouth + (0.0095 - 0.012 * u ** 4) * s9  # clear of the lip in the middle, the ends drooping past the corners
        for b in range(NV + 1):
            v = b / NV
            z = lo + (hi - lo) * v
            loc, nn = None, None
            hit = skin.ray_cast(Vector((u * half, J["Head"].y - 0.5, z)), Vector((0, 1, 0)), 1.0)
            if hit[0] is None:
                raise RuntimeError("police: the moustache found no lip")
            loc, nn = hit[0], hit[1]
            if nn.y > 0:
                nn = -nn
            bulge = (1 - 0.55 * u * u) * (1 - 0.6 * (2 * v - 1) ** 2) * (1 - 0.35 * math.exp(-((u * 9) ** 2)))  # rounded, parted in the middle
            top.append(loc + nn * (0.0008 + MOUSTACHE_OUT * bulge))
            low.append(loc + nn * 0.0004)
    base = len(co)
    co.extend(top + low)
    S["weights"].extend({"Head": 1.0} for _ in range(len(top) * 2))
    idx = lambda a, b: base + a * (NV + 1) + b
    m = len(top)
    new = []
    for a in range(NU):
        for b in range(NV):
            q = (idx(a, b), idx(a + 1, b), idx(a + 1, b + 1), idx(a, b + 1))
            new.append(q)
    # The rim, round its outline down to the skin.
    ring = [(a, 0) for a in range(NU)] + [(NU, b) for b in range(NV)] + [(a, NV) for a in range(NU, 0, -1)] + [(0, b) for b in range(NV, 0, -1)]
    for k_, (a, b) in enumerate(ring):
        a2, b2 = ring[(k_ + 1) % len(ring)]
        i, j = idx(a, b), idx(a2, b2)
        new.append((i, j, j + m, i + m))
    # Turned to face out (-y, forwards): the outer surface's faces and the rim's.
    for q in new:
        p0, p1, p2 = co[q[0]], co[q[1]], co[q[2]]
        nrm = (p1 - p0).cross(p2 - p0)
        c = sum((co[i] for i in q), Vector()) / 4
        out = c - Vector((0, J["Head"].y, mouth))  # from inside the head
        out.y = min(out.y, -0.05)
        faces.append(list(q) if nrm.dot(out) > 0 else list(q[::-1]))
        look.append((HAIR, 0.85))
        group.append(BEARD)
    LEVELS.update(mouth=mouth)
    return S


def sculpt(k, P):
    S = _sculpt(k, P)
    return police_dress(S) if k == K else S


V["sculpt"] = sculpt


def keep_groups(F, keep):
    """Only the faces of group 0 and the groups kept; the cropped hair (group 6) becomes everyone's (0)."""
    idx = [i for i, g in enumerate(F.group) if g == 0 or g in keep]
    used = sorted({v for i in idx for v in F.faces[i]})
    remap = {o: n for n, o in enumerate(used)}
    F.co = [F.co[o] for o in used]
    F.allow = [F.allow[o] for o in used]
    F.given = {remap[o]: w for o, w in F.given.items() if o in remap}
    F.sculpted = sum(1 for i in idx if i < F.sculpted)
    F.faces = [tuple(remap[v] for v in F.faces[i]) for i in idx]
    F.slot = [F.slot[i] for i in idx]
    F.shade = [F.shade[i] for i in idx]
    F.group = [0 if F.group[i] == HAIR_A else F.group[i] for i in idx]


# ======== The gear: pieces on the body's surface, found by casting at it.
class Surface:
    def __init__(self, F):
        faces = [f for f, g in zip(F.faces, F.group) if g == 0]
        self.bvh = BVHTree.FromPolygons([c[:] for c in F.co], faces)

    def hit(self, origin, d):
        loc, n, _, _ = self.bvh.ray_cast(Vector(origin), Vector(d).normalized(), 2.0)
        if loc is None:
            raise RuntimeError(f"police: nothing hit from {tuple(origin)} towards {tuple(d)}")
        return loc, n


def frame_on(n, up=Vector((0, 0, 1))):
    """A turn whose y is the surface's normal (out), z up along it, x across."""
    y = n.normalized()
    z = (up - y * up.dot(y)).normalized()
    x = y.cross(z)
    return Matrix((x, y, z)).transposed()


def cap(F, B):
    """The peaked cap: a band round the head (chequered), a crown that flares a little and rises at the front, a flat top,
    and a stiff black peak over the eyes."""
    S = B.S
    cr = S["cran"]
    ez = S["eye"][2]
    s9 = H / 1.79
    hz = cr["top"] - ez
    c = Vector((0, (cr["front"] + cr["back"]) / 2 + 0.006 * s9, ez + 0.36 * hz))
    rx, ry = cr["half"] * 1.13, (cr["back"] - cr["front"]) / 2 * 1.1
    tilt = Matrix.Rotation(math.radians(6), 3, "X")  # its front a little lower
    seg = 28
    bh = 0.042 * s9  # the band's height
    rings = []
    for dz, k, dy in ((0.0, 1.0, 0.0), (bh / 2, 1.0, 0.0), (bh, 1.0, 0.0), (bh + 0.022 * s9, 1.07, -0.008), (bh + 0.05 * s9, 1.2, -0.016),
                      (bh + 0.062 * s9, 1.2, -0.016)):
        ring = V["ring"](Vector((0, dy * s9, dz)), Vector((1, 0, 0)), Vector((0, 1, 0)), rx * k, ry * k, seg, 2.2, phase=math.pi / seg)
        rings.append([c + tilt @ p for p in ring])
    # The front of the crown higher: its upper rings lifted where they face forward.
    for r in rings[3:]:
        for i, p in enumerate(r):
            fwd = max(0.0, -(p.y - c.y) / (ry * 1.2))
            r[i] = p + Vector((0, 0, 0.022 * s9 * fwd ** 1.5))
    hb = (B.n("Head"),)
    base = len(F.faces)
    F.add(V["loft"](rings), JACKET, hb, 0.95)
    # The band: its two rows in a chequer of navy and white; the crown navy; its top a shade lighter.
    for row in range(2):
        for i in range(seg):
            F.slot[base + row * seg + i] = CHECK if (i + row) % 2 == 0 else JACKET
            F.shade[base + row * seg + i] = 1.0
    F.shade[-1] = 1.0  # the top
    # The peak: from the band's lower edge at the front, out and down, stiff, a little curved.
    r0 = rings[0]
    front = [p for p in r0 if p.y < c.y - ry * 0.15]
    front.sort(key=lambda p: p.x)
    th = 0.006 * s9
    verts, faces_ = [], []
    for p in front:
        out = (p - c)
        out.z = 0
        f = max(0.0, -out.normalized().y)  # 1 straight ahead, 0 at the sides
        o = p + out.normalized() * (0.01 + 0.052 * f) * s9 + Vector((0, 0, -0.018 * f * s9))
        verts += [p, o, p + Vector((0, 0, -th)), o + Vector((0, 0, -th))]
    n = len(front)
    for i in range(n - 1):
        a, b = 4 * i, 4 * (i + 1)
        faces_ += [(a, a + 1, b + 1, b), (a + 2, b + 2, b + 3, a + 3), (a + 1, a + 3, b + 3, b + 1), (a, b, b + 2, a + 2)]
    faces_ += [(0, 2, 3, 1), (4 * (n - 1), 4 * (n - 1) + 1, 4 * (n - 1) + 3, 4 * (n - 1) + 2)]
    F.add((verts, faces_), BLACK, hb, 0.55)
    # A small badge shape on the front of the band (plain, no emblem).
    p = min(rings[1], key=lambda q: q.y)
    F.add(V["box"](p + Vector((0, -0.004, 0.012 * s9)), (0.013 * s9, 0.003, 0.014 * s9), bevel=0.006), METAL, hb, 1.0)


def gear(F, B):
    """Epaulettes, the radio and the badge, the belt's pouches and the holster, the lettering on the back and the chest."""
    J = B.j
    s9 = H / 1.79
    n = B.n
    srf = Surface(F)
    chest = (n("Chest"),)
    # Epaulettes: a strap along the top of each shoulder, from near the collar to the shoulder's point, a button at its end.
    for s, sg in SIDES:
        ua = J[f"UpperArm{s}"]
        for _ in (0,):
            x0 = sg * 0.095 * s9
            x1 = ua.x - sg * 0.01 * s9
            # From just over the shoulder (higher would hit the jaw or the cap).
            pa, na = srf.hit((x0, ua.y, ua.z + 0.07 * s9), (0, 0, -1))
            pb, nb = srf.hit((x1, ua.y, ua.z + 0.07 * s9), (0, 0, -1))
            mid = (pa + pb) / 2 + (na + nb).normalized() * 0.008
            along = (pb - pa)
            L = along.length
            x = along.normalized()
            up = (na + nb).normalized()
            y = up.cross(x).normalized()
            m = Matrix((x, y, x.cross(y))).transposed()
            F.add(V["box"](mid, (L / 2, 0.026 * s9, 0.005), m), JACKET, (n("Chest"), n(f"Clavicle{s}")), 0.8)
            F.add(V["box"](pb - x * 0.012 + up * 0.014, (0.006, 0.006, 0.004), m), METAL, (n(f"Clavicle{s}"),), 1.0)
    # The radio on his left (+x), on the vest over the chest; a short aerial.
    pr, nr = srf.hit((0.085 * s9, -1.0, J["Chest"].z + 0.07 * s9), (0, 1, 0))
    m = frame_on(nr)
    rc = pr + nr * 0.02
    F.add(V["box"](rc, (0.026 * s9, 0.018, 0.048 * s9), Matrix.Rotation(math.radians(-8), 3, "Y") @ m if False else m, bevel=0.008), BLACK, chest, 0.7)
    F.add(V["box"](rc + Vector((0.012 * s9, 0, 0.065 * s9)), (0.004, 0.004, 0.022 * s9), m), BLACK, chest, 0.6)
    F.add(V["box"](rc + nr * 0.019 + Vector((0, 0, 0.018 * s9)), (0.016 * s9, 0.002, 0.012 * s9), m), METAL, chest, 0.75)  # its grille
    LEVELS["radio"] = rc
    # The badge on his right (-x): a plain shield shape in metal.
    pb_, nb_ = srf.hit((-0.085 * s9, -1.0, J["Chest"].z + 0.085 * s9), (0, 1, 0))
    m = frame_on(nb_)
    sh = [Vector((x, 0, z)) for x, z in ((-0.02, 0.022), (0.02, 0.022), (0.02, -0.006), (0.0, -0.026), (-0.02, -0.006))]
    sh = [p * s9 for p in sh]
    rings = [[pb_ + m @ (p + Vector((0, d, 0))) for p in sh] for d in (0.002, 0.007)]
    F.add(V["loft"](rings), METAL, chest, 1.0)
    # The duty belt's pouches and the holster: on the belt, round the waist.
    bz = LEVELS["belt"]
    hips = (n("Hips"),)
    for ang, half, slot, shade in ((35, (0.026, 0.02, 0.032), BLACK, 0.75), (75, (0.03, 0.022, 0.036), BLACK, 0.7), (150, (0.034, 0.018, 0.03), BLACK, 0.75),
                                   (205, (0.034, 0.018, 0.03), BLACK, 0.75), (-40, (0.024, 0.018, 0.03), BLACK, 0.75)):
        a = math.radians(ang)
        d = Vector((math.sin(a), -math.cos(a), 0))  # 0 is straight ahead (-y), + to his left (+x)
        p, nn = srf.hit(Vector((0, 0, bz)) + d * 0.6, -d)
        nn = d
        m = frame_on(nn)
        F.add(V["box"](p + nn * (half[1] + 0.008), (half[0] * s9, half[1], half[2] * s9), m, bevel=0.008), slot, hips, shade)
    # The holster on his right hip (-x), hanging below the belt, the pistol's grip out of it.
    a = math.radians(-82)  # on the side of the hip (further back it hung like a tail)
    d = Vector((math.sin(a), -math.cos(a), 0))
    p, _ = srf.hit(Vector((0, 0, bz)) + d * 0.6, -d)
    m = frame_on(d)
    hc = p + d * 0.03 + Vector((0, 0, -0.04 * s9))
    F.add(V["box"](hc, (0.03 * s9, 0.022, 0.06 * s9), m, bevel=0.01), LEATHER, (n("Hips"), n("UpperLegR")), 0.55)
    F.add(V["box"](hc + Vector((0, 0, 0.075 * s9)) + d * 0.004, (0.016 * s9, 0.018, 0.03 * s9), m @ Matrix.Rotation(math.radians(-15), 3, "Y")), BLACK, hips, 0.5)
    lettering(F, B, srf, front=False)
    lettering(F, B, srf, front=True)


def lettering(F, B, srf, front):
    """POLICE across the back of the vest, between the upper reflective band and the shoulders, and small on the chest
    over the upper band, between the radio and the badge (as a patrol vest has it): Blender's own font, a little
    thickness, laid onto the vest's curve."""
    s9 = H / 1.79
    out = -1.0 if front else 1.0  # the way out from the vest along y: his front is -y
    cu = bpy.data.curves.new("police_text", "FONT")
    cu.body = "POLICE"
    cu.align_x = "CENTER"
    cu.align_y = "CENTER"
    cu.size = 1.0
    cu.extrude = 0.0
    cu.resolution_u = 3
    ob = link(bpy.data.objects.new("police_text", cu))
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-4)  # one point where the outline meets itself: a closed shell
    bmesh.ops.triangulate(bm, faces=bm.faces[:], quad_method='BEAUTY', ngon_method='EAR_CLIP')
    # Long thin triangles would cut under the vest where it bends (a letter's stem went missing): smaller ones follow it.
    bmesh.ops.subdivide_edges(bm, edges=[e for e in bm.edges if e.calc_length() > 0.3], cuts=1, use_grid_fill=True)
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    bm.verts.index_update()
    xs = [v.co.x for v in bm.verts]
    ys = [v.co.y for v in bm.verts]
    w0, h0 = max(xs) - min(xs), max(ys) - min(ys)
    if front:
        width = FRONT_W * s9  # small: between the radio and the badge, over the upper band
        k = width / w0
        zc = LEVELS["band_b"] + BAND_W / 2 + FRONT_Z * s9 + h0 * k / 2
    else:
        width = 0.175 * s9  # the vest narrows towards the shoulders: wider, a letter went under its edge
        k = width / w0
        zc = (LEVELS["band_b"] + LEVELS["vest_top"]) / 2 - 0.006 * s9
    pts, faces = [], []
    th = 0.0022
    for v in bm.verts:
        # Seen from behind the text's +x is his -x; from the front, his +x.
        x = -out * (v.co.x - (max(xs) + min(xs)) / 2) * k
        z = zc + (v.co.y - (max(ys) + min(ys)) / 2) * k
        p, nn = srf.hit((x, out, z), (0, -out, 0))
        pts.append(p + nn * 0.0035)
    nv = len(pts)
    for v in bm.verts:
        pts.append(pts[v.index] + Vector((0, out * th, 0)))
    nfaces = len(bm.faces)
    for f in bm.faces:
        ids = [v.index for v in f.verts]
        faces.append(tuple(ids))
        faces.append(tuple(i + nv for i in ids[::-1]))
    # Its sides: every edge on a letter's outline.
    for e in bm.edges:
        if len(e.link_faces) == 1:
            a, b = e.verts[0].index, e.verts[1].index
            faces.append((a, b, b + nv, a + nv))
    bm.free()
    bpy.data.meshes.remove(me)
    bpy.data.objects.remove(ob)
    bpy.data.curves.remove(cu)
    # Where its faces start, how many glyph faces, the way out; each glyph triangle as face, then underside.
    LEVELS.setdefault("letters", []).append((len(F.faces), nfaces, out))
    F.add((pts, faces), LETTERS, (B.n("Chest"), B.n("Spine")), 1.0)
    print(f"police: lettering ({'front' if front else 'back'}) {width * 100:.1f} cm wide, {(h0 * k) * 100:.1f} cm high, {len(faces)} faces")


# ======== The clips.
def arms_ik(B, p, s, target, pole):
    n = B.n
    p.ik[n(f"UpperArm{s}")] = (target, pole, n(f"LowerArm{s}"), n(f"Hand{s}"))


def over_stand(B, arms, stoop=0.0, after=None):
    """Someone standing (recorded), the arms made by `arms(p, t)`: (pose of a time, the recording's length). `after` changes the rest."""
    M = V["recorded_moves"]()
    clip = M.whole("m_idle_neutral_01")
    T = V["even"](clip.seconds)
    at = [0.0]
    f, _ = M.fit(B, clip, "m", Pose, stoop=stoop, arms=lambda p, u, D: arms(p, at[0]))

    def pose(t):
        at[0] = t
        p = f(t / T)
        if after:
            after(p, t)
        return p

    return pose, T


def turn(p, b, q):
    """A bone turned further from how the recording has it."""
    p.abs[b] = q @ p.abs[b]


def spot_clip(B):
    """Seen you: the left hand to the radio on his chest, the right arm out ahead, pointing; 2 s, played once."""
    n, J = B.n, B.j
    L = 2.0
    s9 = B.H / 1.79
    radio = LEVELS["radio"]

    def when(t):
        return (kf(t, L + 0.5, [(0.0, 0.0), (0.3, 1.0), (1.75, 1.0), (2.05, 0.0), (L + 0.49, 0.0)]),
                kf(t, L + 0.5, [(0.0, 0.0), (0.15, 0.0), (0.5, 1.0), (1.55, 1.0), (1.95, 0.0), (L + 0.49, 0.0)]))

    def arms(p, t):
        on, pt = when(t)
        rest = J["HandL"] + Vector((0.01, -0.02, 0.0))
        arms_ik(B, p, "L", rest.lerp(radio + Vector((0.015, -0.035, -0.055)), on), Vector((1.0, 0.6, -0.8)))
        p.rel[n("HandL")] = euler(pitch=-30 * on, yaw=20 * on)
        sh = J["UpperArmR"]
        restR = J["HandR"] + Vector((-0.01, -0.02, 0.0))
        # By way of a bent arm: a hand that goes straight from the hip to there swings up like a gate.
        aim = sh + Vector((-0.08, -0.6, 0.03)) * s9
        by = restR.lerp(aim, pt) + Vector((0, 0.12, 0.05)) * s9 * math.sin(math.pi * pt)
        arms_ik(B, p, "R", by, Vector((-0.6, 0.6, -1.0)))
        p.rel[n("HandR")] = euler(pitch=-6 * pt)

    def after(p, t):
        on, pt = when(t)
        turn(p, n("Head"), euler(pitch=5 * on, roll=-7 * on, yaw=6 * on))
        turn(p, n("Chest"), euler(yaw=-5 * pt))

    pose, _ = over_stand(B, arms, after=after)
    return pose, L


def cuff_clip(B):
    """The arrest: bent forward, both hands low in front, working the cuffs; a turn of the hands takes about 1.2 s."""
    n, J = B.n, B.j
    s9 = B.H / 1.79
    T = [1.0]

    def arms(p, t):
        ph = TAU * round(T[0] / 1.2) * t / T[0]
        hz = J["Hips"].z + 0.14 * s9
        wob = 0.015 * math.sin(ph * 2)
        arms_ik(B, p, "L", Vector((0.05 * s9 + wob, -0.4 * s9, hz + wob)), Vector((1.0, 0.4, -1.0)))
        arms_ik(B, p, "R", Vector((-0.05 * s9 + wob, -0.4 * s9, hz - wob)), Vector((-1.0, 0.4, -1.0)))
        p.rel[n("HandL")] = euler(pitch=-20, yaw=25 + 15 * math.sin(ph * 2))
        p.rel[n("HandR")] = euler(pitch=-20, yaw=-25 + 15 * math.sin(ph * 2))

    def after(p, t):
        turn(p, n("Head"), euler(pitch=16))

    pose, T[0] = over_stand(B, arms, stoop=20.0, after=after)
    return pose, T[0]


def aim_clip(B):
    """A pistol held out in both hands, the left foot ahead, the knees giving, the weight forward (a shooter's stance)."""
    n, J = B.n, B.j
    s9 = B.H / 1.79
    lean = 7.0

    def arms(p, t):
        sh = J["UpperArmR"]
        zc = sh.z - 0.03 * s9
        # The arms well out: the gun reads in front of the dark uniform.
        arms_ik(B, p, "R", Vector((-0.04 * s9, -0.56 * s9, zc)), Vector((-1.0, 0.3, -1.0)))
        arms_ik(B, p, "L", Vector((-0.005 * s9, -0.53 * s9, zc - 0.03 * s9)), Vector((1.0, 0.3, -1.0)))
        p.rel[n("HandR")] = euler(pitch=8, yaw=-6)
        p.rel[n("HandL")] = euler(pitch=8, yaw=20, roll=-20)

    def after(p, t):
        p.off[n("Hips")] = p.off[n("Hips")] + Vector((0.01, -0.02, -0.055)) * s9
        for s, by, out in (("L", Vector((0.06, -0.17, 0)), 6), ("R", Vector((-0.07, 0.14, 0)), -28)):
            at, pole, low, foot = p.ik[n("UpperLeg" + s)]
            q = euler(yaw=out)
            p.ik[n("UpperLeg" + s)] = (at + by * s9, q @ Vector(pole), low, foot)
            for b in ("Foot", "Toe"):
                turn(p, n(b + s), q)
        for b, k in (("Spine", 0.5), ("Chest", 1.0), ("Neck", 0.6)):
            turn(p, n(b), euler(pitch=lean * k))

    return over_stand(B, arms, after=after)


def low_clip(B):
    """The pistol at the ready: in both hands before the belly, pointing at the ground ahead."""
    n, J = B.n, B.j
    s9 = B.H / 1.79

    def arms(p, t):
        z = J["Spine"].z + 0.09 * s9
        arms_ik(B, p, "R", Vector((-0.05 * s9, -0.33 * s9, z)), Vector((-1.0, 0.45, -0.6)))
        arms_ik(B, p, "L", Vector((-0.005 * s9, -0.32 * s9, z - 0.03 * s9)), Vector((1.0, 0.45, -0.6)))
        p.rel[n("HandR")] = euler(pitch=22, yaw=-10)
        p.rel[n("HandL")] = euler(pitch=18, yaw=24, roll=-20)

    def after(p, t):
        for b, k in (("Spine", 3), ("Chest", 6), ("Neck", 4)):
            turn(p, n(b), euler(pitch=k))

    return over_stand(B, arms, after=after)


def face_letters(o):
    """The lettering's faces turned the right way: its outer layer out from his back (+y), the one on the vest in. make_mesh turns
    each piece's faces outward, and a shell 2 mm thin can come out inside out (a letter went missing)."""
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bm.faces.ensure_lookup_table()
    bm.normal_update()
    flip = []
    for start, n, out in LEVELS["letters"]:
        for k in range(2 * n):
            f = bm.faces[start + k]
            want = -out if k % 2 == 0 else out  # the layer laid on the vest faces in; its copy 2 mm out faces out
            if f.normal.y * want < 0:
                flip.append(f)
    bmesh.ops.reverse_faces(bm, faces=flip, flip_multires=False)
    bm.to_mesh(o.data)
    bm.free()
    print(f"police: {len(flip)} of the lettering's faces turned round")


def clips_for(B):
    """name -> (frames, pose(t), the metres a round covers or 0): recordings of people (tools/recorded.py), the arms made where they have work."""
    M = V["recorded_moves"]()
    small = math.sqrt((B.thigh + B.shin) / 0.8)  # a longer leg swings slower
    out = {}

    def add(name, clip, T):
        T = V["even"](T)
        f, D = M.fit(B, clip, "m", Pose)
        out[name] = (round(T * FPS), lambda t, f=f, T=T: f(t / T), D)

    for name, clip in (("Walk", M.whole("m_walk_neutral_02")), ("Jog", M.whole("m_run_slow_01")), ("Run", M.mixed(M.whole("m_run_neutral"), M.whole("m_run_fast_01"), 0.45))):
        add(name, clip, clip.seconds * small)
    for name, src in (("Idle", "m_idle_neutral_02"), ("Look", "m_idle_look_around_01"), ("Look2", "m_idle_look_around_02")):
        clip = M.whole(src)
        add(name, clip, clip.seconds)
    for name, (f, L) in (("Spot", spot_clip(B)), ("Cuff", cuff_clip(B)), ("Aim", aim_clip(B)), ("Low", low_clip(B))):
        out[name] = (round(L * FPS), f, 0)
    return out


# ======== Build.
def build():
    B = V["Body"](K, V["KINDS"][K])
    V["set_rest_poles"](B)
    F = V["build_person"](B)
    keep_groups(F, {HAIR_A, BEARD})
    cap(F, B)
    gear(F, B)
    W = V["weights"](B, F)
    top = link(bpy.data.objects.new("police", None))
    rig = V["make_rig"](B, top)
    rig.name = rig.data.name = "police_rig"
    mesh = V["make_mesh"]("police_body", B, F, W, MAT, rig)
    face_letters(mesh)
    far = V["far_mesh"](mesh, F, 1500)
    far.name = far.data.name = "police_far"
    clips = clips_for(B)
    rest_q = {b: rig.data.bones[b].matrix_local.to_quaternion() for b in B.names}
    rig.animation_data_create()
    dist = {}
    for clip, (frames, posef, D) in clips.items():
        name = f"{K}_{clip}"
        act = bpy.data.actions.new(name)
        rig.animation_data.action = act
        prev = {}
        for f in range(0, frames + 1, STEP):
            p = posef(f / FPS)
            Q, G = V["solve"](B, p)
            for b in B.names:
                pb = rig.pose.bones[b]
                q = rest_q[b].inverted() @ Q[b] @ rest_q[b]
                if b in prev and prev[b].dot(q) < 0:
                    q.negate()
                prev[b] = q.copy()
                pb.rotation_quaternion = q
                pb.keyframe_insert("rotation_quaternion", frame=f, group=b)
                if b.endswith("_Hips"):
                    pb.location = rest_q[b].inverted() @ p.off.get(b, Vector())
                    pb.keyframe_insert("location", frame=f, group=b)
        track = rig.animation_data.nla_tracks.new()
        track.name = name
        track.strips.new(name, 0, act)
        rig.animation_data.action = None
        dist[clip] = round(D, 4)
    rig["clips"] = json.dumps(dist)
    print(f"police: {F.tris()} triangles, {len(F.co)} points; far {sum(len(p.vertices) - 2 for p in far.data.polygons)}; clips {dist}")
    return top, rig, mesh, far, F, B


top, rig, mesh, far, FIG, PB = build()
bpy.ops.object.select_all(action="DESELECT")
os.makedirs(os.path.dirname(os.path.abspath(OUT)), exist_ok=True)
bpy.ops.export_scene.gltf(
    filepath=OUT, export_format="GLB", use_selection=False, export_yup=True, export_apply=False,
    export_texcoords=True, export_normals=True, export_tangents=False, export_materials="NONE",
    export_vertex_color="NONE", export_attributes=False,
    export_cameras=False, export_lights=False, export_extras=True,
    export_skins=True, export_influence_nb=4, export_all_influences=False, export_def_bones=False,
    export_morph=False, export_animations=True, export_animation_mode="ACTIONS", export_nla_strips=True,
    export_force_sampling=True, export_frame_step=STEP, export_optimize_animation_size=True,
    export_optimize_animation_keep_anim_armature=True, export_anim_slide_to_zero=True,
    export_reset_pose_bones=True, export_rest_position_armature=True, export_anim_single_armature=False,
    export_merge_animation="ACTION", export_bake_animation=False, export_leaf_bone=False,
    export_armature_object_remove=False, export_hierarchy_flatten_bones=False)
size_raw = os.path.getsize(OUT)
j, bin_ = V["read_glb"](OUT)
j, bin_ = V["repack"](j, bin_)
V["write_glb"](OUT, j, bin_)
print(f"GLB {OUT}: {size_raw} bytes from Blender, {os.path.getsize(OUT)} repacked; clips {[a['name'] for a in j.get('animations', [])]}")
for m in j["meshes"]:
    for pr in m["primitives"]:
        print(f"  mesh {m['name']}: {j['accessors'][pr['indices']]['count'] // 3} triangles, {j['accessors'][pr['attributes']['POSITION']]['count']} points")

# ======== Previews: the game's colours (src/net/officer.ts), two officers side by side (one with the moustache).
if PREVIEW:
    os.makedirs(PREVIEW, exist_ok=True)
    pal = {SKIN: "#d9a383", HAIR: "#3a2a20", JACKET: "#1d2840", TROUSERS: "#1a2236", BOOTS: "#111111", HIVIS: "#c8f03a", REFLECT: "#c9ccd0",
           STRIPE: "#9fb3cf", LETTERS: "#1d2840", CHECK: "#e9ecef", BLACK: "#151515", METAL: "#b8bcc2", LEATHER: "#1c1a18", LIPS: "#b0645c", SOLE: "#1a1a1a"}

    def paint(o, beard):
        me = o.data
        uvl = me.uv_layers[0]
        ca = me.color_attributes["Col"]
        hide = []
        for p in me.polygons:
            u, v = uvl.data[p.loop_indices[0]].uv
            g = int(u // 16)
            if g and not (beard and g == BEARD):
                hide.append(p.index)
            col = V["rgb"](pal.get(int(u) % 16, "#ff00ff"))
            for li in p.loop_indices:
                ca.data[li].color_srgb = (col[0] * (1 - v), col[1] * (1 - v), col[2] * (1 - v), 1.0)
        bm = bmesh.new()
        bm.from_mesh(me)
        bm.faces.ensure_lookup_table()
        bmesh.ops.delete(bm, geom=[bm.faces[f] for f in hide], context="FACES")
        bm.to_mesh(me)
        bm.free()

    far.hide_render = True
    top2 = link(bpy.data.objects.new("police2", None))
    rig2 = link(rig.copy())
    rig2.parent = top2
    body2 = link(mesh.copy())
    body2.data = mesh.data.copy()
    body2.parent = rig2
    body2.modifiers["Armature"].object = rig2
    paint(mesh, False)
    paint(body2, True)
    top2.location = (1.2, 0, 0)
    for r in (rig, rig2):
        r.animation_data_create()
        for tr in r.animation_data.nla_tracks:
            tr.mute = True
        r.animation_data.action = bpy.data.actions.get("police_Idle")
    scene.frame_set(1)
    R = V["render"]
    fill = link(bpy.data.objects.new("pfill", bpy.data.lights.new("pfill", "SUN")))
    fill.data.energy = 1.6
    fill.rotation_euler = (math.radians(-55), 0, math.radians(200))  # from behind, for the back
    R(os.path.join(PREVIEW, "front.png"), (0.6, -4.2, 1.2), (0.6, 0, 0.95), 50, (900, 800))
    R(os.path.join(PREVIEW, "three_quarter.png"), (3.6, -3.0, 1.3), (0.6, 0, 0.95), 50, (900, 800))
    R(os.path.join(PREVIEW, "back.png"), (0.6, 4.2, 1.3), (0.6, 0, 1.0), 50, (900, 800))
    R(os.path.join(PREVIEW, "back_close.png"), (0.0, 1.3, 1.45), (0.0, 0, 1.3), 50, (700, 600))
    R(os.path.join(PREVIEW, "front_close.png"), (0.0, -1.3, 1.4), (0.0, 0, 1.25), 50, (700, 600))
    R(os.path.join(PREVIEW, "face.png"), (0.3, -0.95, 1.7), (0.0, 0, 1.62), 50, (600, 500))
    R(os.path.join(PREVIEW, "face2.png"), (1.5, -0.95, 1.7), (1.2, 0, 1.62), 50, (600, 500))
    R(os.path.join(PREVIEW, "moustache.png"), (1.2, -0.5, LEVELS["mouth"] + 0.02), (1.2, 0, LEVELS["mouth"]), 50, (500, 400))
    R(os.path.join(PREVIEW, "far.png"), (0.6, -18.0, 1.6), (0.6, 0, 0.95), 50, (500, 400))
    for clip, frame in (("Walk", 8), ("Jog", 6), ("Spot", 30), ("Cuff", 10), ("Aim", 10), ("Low", 10), ("Run", 6)):
        for r in (rig, rig2):
            r.animation_data.action = bpy.data.actions.get(f"police_{clip}")
        scene.frame_set(frame)
        R(os.path.join(PREVIEW, f"clip_{clip.lower()}.png"), (3.2, -3.0, 1.3), (0.6, 0, 0.95), 45, (800, 650))
