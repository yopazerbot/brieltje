"""The players' figure: a person in combat clothes and gear, sculpted, dressed and baked by this script alone.

    blender -b -P tools/player.py -- [--work <folder>] [--size 2048] [--samples 24] [--keep]

What it does, in this order:
1. The body (tools/player_body.py): the CC0 sculpt in tools/assets/people, its joints, and Blender's bone heat on it.
2. The clothes (tools/player_clothes.py), hung on it as cloth, and the gear (tools/player_gear.py, player_limbs.py).
3. The light meshes the game draws: every piece's `lo`, its weights, its place in one texture, and a lighter copy for far
   off and for phones.
4. The baked pictures of the dense pieces on the light ones: the normals, and one picture of three numbers: the shade
   the figure casts on itself (R), how rough it is (G) and how light the cloth is (B: folds, seams, wear; 0.5 is the
   palette's own colour).
5. tools/player_rig.py writes web/public/models/player.glb (both meshes on one skeleton, with its movements) from that.

The colours are not in the pictures: they are each player's own (web/src/net/swat.ts: the palette).
"""
import argparse
import math
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bmesh  # noqa: E402
import bpy  # noqa: E402
import numpy as np  # noqa: E402
from mathutils import Vector  # noqa: E402
from mathutils.bvhtree import BVHTree  # noqa: E402
from mathutils.kdtree import KDTree  # noqa: E402

import player_body as B  # noqa: E402
import player_clothes as C  # noqa: E402
import player_gear as G  # noqa: E402
import player_limbs as L  # noqa: E402
from player_clothes import apply, arrays, blurred, normals, put, smooth  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
SIDES = (("L", 1), ("R", -1))
# Which bones may move a piece, by what it hangs on; the nearest skin says how much each.
HANG = dict(
    torso=("Chest", "Torso", "Abdomen"), hips=("Body", "Hips", "Abdomen"), neck=("Neck", "Chest", "Head"), head=("Head",),
    thighL=("UpperLegL",), thighR=("UpperLegR",), kneeL=("UpperLegL", "LowerLegL"), kneeR=("UpperLegR", "LowerLegR"),
    bootL=("LowerLegL", "FootL", "ToeL"), bootR=("LowerLegR", "FootR", "ToeR"), any=("",),
    **{f"hand{s}": ("LowerArm" + s, "Wrist" + s, *(f + str(n) + s for f in ("Thumb", "Index", "Middle", "Ring", "Pinky") for n in (1, 2, 3))) for s in "LR"},
)
# How much sharper (or coarser) than the rest a piece is in the texture.
FINER = dict(face=1.7, helmet=1.15, pack=1.15, pack_pocket=1.15, plate_back=1.0, soleL=0.6, soleR=0.6, gloveL=1.2, gloveR=1.2, lens=0.7)
# Too small to see far off.
NEAR_ONLY = ("strap", "handle", "aerial", "buckle", "admin", "rail", "shroud", "band_clip", "chin", "mic_end", "knuckle", "thigh", "kneeband", "kneecap", "lens", "mag0", "mag1", "mag2", "small", "pack_pocket")
# What hangs on the back: drawn last, so that the game can leave it off in a seat.
BEHIND = ("pack", "strap", "handle", "aerial", "dump", "util")


def tris(o):
    return sum(len(p.vertices) - 2 for p in o.data.polygons)


def seam_planes(o, planes):
    """Cut the mesh along planes (point, normal, where) and mark the cut as a seam."""
    bm = bmesh.new()
    bm.from_mesh(o.data)
    for p, n, near in planes:
        geom = [f for f in bm.faces if near(f.calc_center_median())]
        geom += list({e for f in geom for e in f.edges}) + list({v for f in geom for v in f.verts})
        bmesh.ops.bisect_plane(bm, geom=geom, plane_co=p, plane_no=n, dist=0.0012)
    for e in bm.edges:
        m = (e.verts[0].co + e.verts[1].co) / 2
        for p, n, near in planes:
            nn = Vector(n).normalized()
            if near(m) and all(abs((v.co - Vector(p)).dot(nn)) < 0.0014 for v in e.verts):
                e.seam = True
    bm.to_mesh(o.data)
    bm.free()
    o.data.update()


def seam_edges(o, test):
    for e in o.data.edges:
        e.use_seam = bool(test(*e.vertices))


def unwrap(o, how):
    bpy.ops.object.select_all(action="DESELECT")
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    while o.data.uv_layers:
        o.data.uv_layers.remove(o.data.uv_layers[0])
    o.data.uv_layers.new(name="UVMap")
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    if how == "smart":
        bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.002)
    else:
        bpy.ops.uv.unwrap(method="ANGLE_BASED", margin=0.002)
        bpy.ops.uv.average_islands_scale()
    bpy.ops.object.mode_set(mode="OBJECT")


def uv_of(o):
    uv = np.empty(len(o.data.loops) * 2)
    o.data.uv_layers[0].data.foreach_get("uv", uv)
    return uv.reshape(-1, 2)


def size_uv(o, k):
    """The piece's place in the texture as large as the piece itself (m), times `k`."""
    uv = uv_of(o)
    o.data.calc_loop_triangles()
    t = np.array([x.loops for x in o.data.loop_triangles])
    a, b, c = uv[t[:, 0]], uv[t[:, 1]], uv[t[:, 2]]
    area = np.abs((b[:, 0] - a[:, 0]) * (c[:, 1] - a[:, 1]) - (b[:, 1] - a[:, 1]) * (c[:, 0] - a[:, 0])).sum() / 2
    real = sum(x.area for x in o.data.loop_triangles)
    uv *= k * math.sqrt(real / max(area, 1e-12))
    o.data.uv_layers[0].data.foreach_set("uv", uv.ravel())


def pack(objs):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.select_all(action="SELECT")
    bpy.ops.uv.pack_islands(rotate=True, scale=True, margin_method="FRACTION", margin=0.0022, shape_method="CONCAVE")
    bpy.ops.object.mode_set(mode="OBJECT")


def sew(o, J, kind):
    """The clothes' seams on a dense garment: along the sides, round the cuffs and hems, a yoke, a fly, pocket mouths."""
    apply(o, "SUBSURF", levels=1, render_levels=1)
    p, n = arrays(o), normals(o)
    x, y, z = np.abs(p[:, 0]), p[:, 1], p[:, 2]
    d = np.zeros(len(p))

    def groove(dist, where, deep=0.0016, half=0.0026):
        # A flat-felled seam: a groove with a raised edge beside it.
        nonlocal d
        d += np.where(where, -deep * (1 - smooth(np.abs(dist) / half)) + deep * 0.7 * (1 - smooth(np.abs(np.abs(dist) - half * 2) / half)), 0)

    if kind == "trousers":
        groove(y - (-0.01 + 0.05 * (0.9 - z) * 0), (np.abs(n[:, 0]) > 0.6) & (z > 0.24) & (z < 0.96))
        groove(p[:, 0], (np.abs(n[:, 0]) < 0.8) & (z > 0.80) & (z < 0.97))
        groove(z - 0.965, np.ones(len(p), bool))
        groove((z - 0.93) + 0.9 * (x - 0.115), (y < 0) & (x > 0.08) & (x < 0.16) & (z > 0.85), 0.0024, 0.003)
    else:
        el, sh, wr = (np.array(J[k + "L"]) for k in ("LowerArm", "UpperArm", "Wrist"))
        q = np.stack([x, y, z], 1)
        fore = (q - el) @ (wr - el) / ((wr - el) @ (wr - el))
        up = (q - sh) @ (el - sh) / ((el - sh) @ (el - sh))
        groove((fore - 0.72) * 0.25, x > 0.3)
        groove((up + 0.02) * 0.33, (x > 0.14) & (z > 1.2))
        groove(z - 1.02, x < 0.22)
        groove(z - 1.40 - 0.1 * (x - 0.1), (x < 0.17) & (y > 0))
    weave = 0.00012 * np.sin(x * 2600) * np.sin(z * 2600)
    put(o, p + n * (d + weave)[:, None])
    # Cloth is worn lighter on the ridges of its folds and darker down in them.
    tall = p - blurred(o, 6)
    k = (tall * n).sum(1)
    G.shade(o, 1 + np.clip(k * 45, -0.16, 0.13) + np.minimum(d, 0) * 70)


def garment_pieces(tr, sh, J):
    """The light shirt and trousers, cut where their colours and their seams are."""
    out = []
    lo = L.thin(L.copy_of(tr, "trousers_lo"), 5500)
    slope = (J["AnkleL"].y - J["UpperLegL"].y) / (J["AnkleL"].z - J["UpperLegL"].z)
    seam_planes(lo, [((0, J["UpperLegL"].y, J["UpperLegL"].z), (0, 1, -slope), lambda p: True)])
    sew(tr, J, "trousers")
    out.append(G.Piece("trousers", G.MAIN, "any", tr, lo, 0.92, 0.02))

    # The shirt's light mesh is thinned and cut with the arms held out, as it was hung (POSED).
    lo, ref = thin_out(sh, "shirt_lo", 8500, J)
    out_ = {k: Vector(v) for k, v in zip(("LowerArmL", "WristL", "LowerArmR", "WristR"), C.arms_out(np.array([J[k] for k in ("LowerArmL", "WristL", "LowerArmR", "WristR")]), np.ones(4), J))}
    planes, cuts = [], []
    for s, g in SIDES:
        a, b, w = J["UpperArm" + s], out_["LowerArm" + s], out_["Wrist" + s]
        d = (w - a).normalized()
        n = d.cross(Vector((0, 1, 0))).cross(d).normalized()  # holds the arm's line, faces forwards
        planes.append((tuple(a), tuple(n), lambda p, g=g: p.x * g > -1e-4))
        for t in (0.0, 0.44, 0.60, 0.93):
            cuts.append((tuple(a.lerp(b, t)), tuple((b - a).normalized()), lambda p, g=g: p.x * g > 0.15 and p.z > 1.08))
    seam_planes(lo, planes)
    seams = len(lo.data.edges)
    bm = bmesh.new()
    bm.from_mesh(lo.data)
    for p, n, near in cuts:
        geom = [f for f in bm.faces if near(f.calc_center_median())]
        geom += list({e for f in geom for e in f.edges}) + list({v for f in geom for v in f.verts})
        bmesh.ops.bisect_plane(bm, geom=geom, plane_co=p, plane_no=n, dist=0.0012)
    bm.to_mesh(lo.data)
    bm.free()
    lo.data.update()
    back_to_rest(lo, ref, J)
    sew(sh, J, "shirt")
    piece = G.Piece("shirt", G.MAIN, "any", sh, lo, 0.92, 0.02)
    a, b = np.array(J["UpperArmL"]), np.array(out_["LowerArmL"])  # the colours are laid out with the arms out (flat)

    def slot(c):
        q = np.array([abs(c[0]), c[1], c[2]])
        t = (q - a) @ (b - a) / ((b - a) @ (b - a))
        if q[0] < 0.15 or q[2] < 1.08 or not 0 < t < 0.93:
            return G.MAIN
        return G.ARM_BAND if 0.44 < t < 0.60 else G.SLEEVE
    piece.slot_of = slot
    out.append(piece)
    print("shirt", tris(lo), "seam edges", seams)
    return out


def cargo(tr, J):
    """A pocket on the outside of his left thigh (the holster hangs on the right), and one on each upper sleeve."""
    hp, kn = J["UpperLegL"], J["LowerLegL"]
    ax = (hp - kn).normalized()
    return [G.patch("cargo", G.MAIN, "thighL", G.bvh(tr), hp.lerp(kn, 0.52) + Vector((0.09, 0.01, 0)), (1, 0.05, 0), 0.155, 0.185, 0.013, up=ax, bevel=0.006, corner=0.012, rows=(3, 3), fit=0.35, rough=0.92,
                    detail=G.stitched(0.155, 0.185, 0.006, lambda x, y: (0.003 if y > 0.048 else -0.0015 if y > 0.044 else 0) - (0.0022 if abs(x) < 0.0022 and y < 0.044 else 0)), reach=0.016)]


def seams_of(p, J):
    """Where a piece opens to lie flat, and how."""
    o, n = p.lo, p.name
    if n in ("trousers", "shirt"):
        return "seams"
    if n.startswith("boot"):
        s = n[-1]
        a, b = J["Ankle" + s], J["Ball" + s]
        way = Vector((b.x - a.x, b.y - a.y, 0)).normalized()
        seam_planes(o, [(tuple(a), (-way.y, way.x, 0), lambda q: True)])
        return "seams"
    if n.startswith("glove"):
        s = n[-1]
        along = (J["Middle1" + s] - J["Wrist" + s]).normalized()
        back = (J["Index1" + s] - J["Pinky1" + s]).cross(along).normalized()
        mid = (J["Index1" + s] + J["Pinky1" + s]) / 2
        seam_planes(o, [(tuple(mid), tuple(back), lambda q: True)])
        return "seams"
    if n == "face":
        seam_planes(o, [((0, 0, 1.6), (1, 0, 0), lambda q: q.y > -0.02)])
        return "seams"
    if n == "gaiter":
        seam_edges(o, lambda a, b: a % L.GAITER == 0 and b % L.GAITER == 0)
        return "seams"
    if n == "helmet":  # closed by its lining: that comes off as a piece of its own
        seam_edges(o, lambda a, b: a < L.HELMET_N and b < L.HELMET_N)
        return "seams"
    if n == "tail":  # closed all round: opened along its first line of points
        seam_edges(o, lambda a, b: a % L.TAIL == 0 and b % L.TAIL == 0)
        return "seams"
    if n in ("belt", "helmet_band", "thigh0", "thigh1") or n.startswith("kneeband"):
        seam_edges(o, lambda a, b: a < 6 and b < 6)
        return "seams"
    if n.startswith("sole") or n in ("aerial", "mic"):
        return "smart"
    return "disc"


ARM = C.ARM
# The shirt's light meshes with the arms held out, as it was hung (player_clothes.ARMS_OUT), by object name: their points
# there and how much each follows its arm. Their weights, their colours and their bake are made in that pose.
POSED = {}


def share(o):
    """The shirt's "arm" (player_clothes.garments): how much each point follows its arm."""
    a = np.empty(len(o.data.vertices))
    o.data.attributes["arm"].data.foreach_get("value", a)
    return a


def thin_out(src, name, tris_, J, posed=None):
    """A light copy of the shirt `src` (its points `posed` with the arms out, else from its "arm"), thinned and cut with
    the arms held out, then back in the rest pose; POSED keeps it as it was."""
    if posed is None:
        posed = (C.arms_out(arrays(src), share(src), J), share(src))
    o = L.copy_of(src, name)
    if src.data.uv_layers:
        o.data.uv_layers.new(name="UVMap").data.foreach_set("uv", uv_of(src).ravel())
    put(o, posed[0])
    L.thin(o, tris_)
    return o, posed


def back_to_rest(o, ref, J):
    """`o`, made with the arms out from points `ref` (POSED's pair): its own share of the arm, and back in the rest pose."""
    p = arrays(o)
    a = C.share_of(p, ref[0], ref[1], k=3)
    put(o, C.arms_out(p, a, J, back=True))
    POSED[o.name] = (p, a)


HARD = ("radio", "med", "mag")


class Skin:
    """The sculpt's skin with its weights: as a whole, without the arms, and with the arms held out; how wide the ribs are."""

    def __init__(self, co, W, J):
        self.W, self.vest = W, None
        own = np.array([sum(x for b, x in w.items() if b.startswith(ARM)) for w in W])
        self.all, self.trunk = self.tree(co, range(len(co))), self.tree(co, np.flatnonzero(own < 0.15))
        self.out = self.tree(C.arms_out(co, own, J), range(len(co)))  # the arms held out, as the shirt was hung
        ribs = co[own < 0.3]
        self.z = np.arange(0.96, 1.40, 0.02)
        self.half = np.array([np.abs(ribs[np.abs(ribs[:, 2] - z) < 0.015][:, 0]).max() for z in self.z])
        self.half = np.minimum(self.half, 0.165)

    @staticmethod
    def tree(co, which):
        t = KDTree(len(which))
        for i in which:
            t.insert(co[i], int(i))
        t.balance()
        return t

    def near(self, tree, q, allow):
        t = {}
        for _, i, dist in tree.find_n(q, 6):
            for b, x in self.W[i].items():
                if allow == ("",) or b in allow:
                    t[b] = t.get(b, 0) + x / (dist + 0.004)
        s = sum(t.values())
        return {b: x / s for b, x in t.items()} if s else {}


def tuck(cloth, skin, over=0.006, arm=None):
    """The shirt close to the ribs, where the vest lies on it. `arm`: how much each point follows its arm (the shirt's
    "arm"): that much of it stays. Without it everything is pressed in, the sleeves too (what the vest is laid on)."""
    p = arrays(cloth)
    for i, q in enumerate(p):
        wide = float(np.clip(np.interp(q[2], skin.z, skin.half), 0.15, 0.16)) + over
        out = abs(q[0]) - wide + 0.008
        if out > 0 and q[2] > 1.04:
            k = float(smooth((q[2] - 1.04) / 0.06)) * (1 - (arm[i] if arm is not None else 0))
            p[i, 0] -= np.sign(q[0]) * k * (out - 0.008 * (1 - np.exp(-out / 0.008)))
    put(cloth, p)


def even(o, res, rounds):
    """The weights smoothed over the cloth: each point's halfway to its neighbours', `rounds` times."""
    e = np.array([tuple(x.vertices) for x in o.data.edges])
    names = sorted({b for t in res for b in t})
    w = np.array([[t.get(b, 0) for b in names] for t in res])
    w /= w.sum(1, keepdims=True)
    for _ in range(rounds):
        s, k = np.zeros_like(w), np.zeros((len(w), 1))
        for a, b in ((0, 1), (1, 0)):
            np.add.at(s, e[:, a], w[e[:, b]])
            np.add.at(k, e[:, a], 1)
        w = (w + s / np.maximum(k, 1)) / 2
    return [{b: x for b, x in zip(names, row) if x > 0.004} for row in w]


def weights(p, o, skin):
    """Each point's weights: those of the nearest skin, of the bones its piece may follow."""
    allow = HANG[p.hang]
    if p.name == "face":
        allow = ("Head", "Neck", "Chest")
    res = []
    posed = POSED.get(o.name)
    for i, q in enumerate(arrays(o)):
        t = skin.near(skin.trunk if p.hang == "torso" else skin.all, q, allow)  # the hanging arm is no part of the vest
        if posed is not None:  # the shirt: from the body with its arms out, as it was hung, where a sleeve and a side are apart
            t = skin.near(skin.out, posed[0][i], allow)
            if skin.vest and q[2] > 1.06:  # and under the plates and the straps over the shoulders it goes with those
                k = float(smooth((skin.vest.find_nearest(Vector(q))[3] - 0.015) / 0.04))
                k = max(k, float(smooth((posed[1][i] - 0.55) / 0.3)))  # but not the sleeve under the arm
                still = skin.near(skin.trunk, q, HANG["torso"]) or t
                t = {b: t.get(b, 0) * k + still.get(b, 0) * (1 - k) for b in {**t, **still}}
        res.append(t or {allow[0]: 1.0})
    if p.name == "shirt":  # no point jumps ahead of its neighbours: no ragged edge where the sleeve leaves the ribs
        res = even(o, res, 5)
    for i, t in enumerate(res):
        best = sorted(t.items(), key=lambda e: -e[1])[:4]
        s = sum(x for _, x in best)
        kept = {b: x for b, x in best if x / s > 0.01}
        res[i] = {b: x / sum(kept.values()) for b, x in kept.items()}  # whole again without the dropped ones
    if p.name.startswith(HARD):  # full of hard things: it doesn't bend
        t = {}
        for w in res:
            for b, x in w.items():
                t[b] = t.get(b, 0) + x / len(res)
        best = sorted(t.items(), key=lambda e: -e[1])[:4]
        res = [{b: x / sum(x for _, x in best) for b, x in best}] * len(res)
    return res


# ---- The bake.
def bake_material(p):
    m = bpy.data.materials.new("bake")
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    em = nt.nodes.new("ShaderNodeEmission")
    at = nt.nodes.new("ShaderNodeAttribute")
    at.attribute_name = "shade"
    geo = nt.nodes.new("ShaderNodeNewGeometry")
    cloth = p.slot in (G.MAIN, G.SLEEVE)

    def noise(scale, lo, hi, detail=3.0):
        n = nt.nodes.new("ShaderNodeTexNoise")
        n.inputs["Scale"].default_value = scale
        n.inputs["Detail"].default_value = detail
        nt.links.new(geo.outputs["Position"], n.inputs["Vector"])
        r = nt.nodes.new("ShaderNodeMapRange")
        r.inputs["From Min"].default_value, r.inputs["From Max"].default_value = (0.47, 0.53) if cloth and scale < 20 else (0.3, 0.7)
        r.inputs["To Min"].default_value, r.inputs["To Max"].default_value = lo, hi
        nt.links.new(n.outputs["Fac" if "Fac" in n.outputs else 0], r.inputs["Value"])
        return r.outputs[0]

    def times(a, b):
        n = nt.nodes.new("ShaderNodeMath")
        n.operation = "MULTIPLY"
        nt.links.new(a, n.inputs[0])
        nt.links.new(b, n.inputs[1])
        return n.outputs[0]

    skin = p.slot in (G.SKIN, G.VISOR)
    photo = getattr(p, "skin", None)
    v = at.outputs["Fac"]
    if cloth:  # two soft layers of a woodland print, close to the cloth's own colour, and wear
        v = times(v, noise(9, 0.80, 1.08, 2.5))
        v = times(v, noise(17, 0.86, 1.05, 2.0))
        v = times(v, noise(420, 0.93, 1.07, 1.0))
    elif not skin:
        v = times(v, noise(22, 0.92, 1.07))
        v = times(v, noise(480, 0.94, 1.06, 1.0))
    elif not photo:
        v = times(v, noise(60, 0.96, 1.04))
    half = nt.nodes.new("ShaderNodeMath")
    half.operation = "MULTIPLY"
    half.inputs[1].default_value = 0.5
    nt.links.new(v, half.inputs[0])
    nt.links.new(half.outputs[0], em.inputs["Color"])
    if photo:  # the photographed skin by its own mean colour: what the palette's skin tone is multiplied by, each colour apart
        img = bpy.data.images.load(photo)
        w, h = img.size
        px = np.empty(w * h * 4, np.float32)
        img.pixels.foreach_get(px)
        px = px.reshape(h, w, 4)[..., :3]
        px = np.where(px <= 0.04045, px / 12.92, ((px + 0.055) / 1.055) ** 2.4)  # as light, not as the file's numbers
        uv = np.empty(len(p.hi.data.loops) * 2, np.float32)
        p.hi.data.uv_layers["skin"].data.foreach_get("uv", uv)
        uv = uv.reshape(-1, 2)
        # By the surface each corner stands for: the mouth's inside and the eyes' rims are many small faces, and counted
        # by corner they made the mean red and dark (the face baked cyan).
        polys = p.hi.data.polygons
        area, total = np.empty(len(polys), np.float32), np.empty(len(polys), np.int32)
        polys.foreach_get("area", area)
        polys.foreach_get("loop_total", total)
        # Only the front of the head counts (the face is what is seen; the scalp and the nape are redder).
        at = np.empty(len(p.hi.data.vertices) * 3, np.float32)
        p.hi.data.vertices.foreach_get("co", at)
        of = np.empty(len(p.hi.data.loops), np.int32)
        p.hi.data.loops.foreach_get("vertex_index", of)
        y = at.reshape(-1, 3)[:, 1]
        front = y[of] < np.median(y)
        # The middle value, not the mean: the mouth's inside is a large red surface nobody sees.
        got_px = px[np.clip((uv[:, 1] * h).astype(int), 0, h - 1), np.clip((uv[:, 0] * w).astype(int), 0, w - 1)]
        wt = np.repeat(area / total, total) * front
        mean = np.empty(3)
        for c in range(3):
            order = np.argsort(got_px[:, c])
            mean[c] = got_px[order, c][np.searchsorted(np.cumsum(wt[order]), wt.sum() / 2)]
        print("skin mean", mean)
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = img
        um = nt.nodes.new("ShaderNodeUVMap")
        um.uv_map = "skin"
        nt.links.new(um.outputs[0], tex.inputs["Vector"])
        by = nt.nodes.new("ShaderNodeVectorMath")
        by.operation = "MULTIPLY"
        by.inputs[1].default_value = tuple(1 / mean)
        nt.links.new(tex.outputs["Color"], by.inputs[0])
        sc = nt.nodes.new("ShaderNodeVectorMath")
        sc.operation = "SCALE"
        nt.links.new(by.outputs[0], sc.inputs[0])
        nt.links.new(half.outputs[0], sc.inputs["Scale"])
        nt.links.new(sc.outputs[0], em.inputs["Color"])
    nt.links.new(em.outputs[0], out.inputs["Surface"])
    return m


def picture(name, size, fill):
    img = bpy.data.images.new(name, size, size, alpha=True, float_buffer=True, is_data=True)
    img.colorspace_settings.name = "Non-Color"
    img.pixels.foreach_set(np.tile(np.array(fill, dtype=np.float32), size * size))
    return img


def bake(pieces, size, samples, ribs):
    """`ribs`: the shirt without sleeves; the vest's shade is made against that, not under the hanging arms."""
    vest = ("plate", "side", "shoulder", "mag", "admin", "radio", "med")
    shirt = next(p for p in pieces if p.name == "shirt")
    ribs.hide_render = True
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    sc.cycles.device = "CPU"
    sc.world = sc.world or bpy.data.worlds.new("w")
    sc.world.light_settings.distance = 0.22
    b = sc.render.bake
    b.use_selected_to_active, b.use_clear, b.margin, b.margin_type = True, False, 3, "EXTEND"
    imgs = {"NORMAL": picture("normal", size, (0.5, 0.5, 1, 0)), "EMIT": picture("shade", size, (0.5, 0.5, 0.5, 0)), "AO": picture("ao", size, (1, 1, 1, 0))}
    for p in pieces:
        p.hi.data.materials.clear()
        p.hi.data.materials.append(bake_material(p))
        p.hi.hide_render = False
        if p.lo:
            p.lo.hide_render = True
            m = bpy.data.materials.new("target")
            m.use_nodes = True
            n = m.node_tree.nodes.new("ShaderNodeTexImage")
            m.node_tree.nodes.active = n
            p.lo.data.materials.clear()
            p.lo.data.materials.append(m)
            p.target = n
    for p in pieces:
        if not p.lo:
            continue
        src = [p.hi] + [q.hi for q in pieces if q.onto == p.name]
        bpy.ops.object.select_all(action="DESELECT")
        for o in src:
            o.select_set(True)
        p.lo.hide_render = False
        p.lo.select_set(True)
        bpy.context.view_layer.objects.active = p.lo
        b.cage_extrusion, b.max_ray_distance = p.reach, p.reach * 2.5
        for kind, img in imgs.items():
            sc.cycles.samples = samples if kind == "AO" else 4
            p.target.image = img
            bare = kind == "AO" and p.name.startswith(vest)
            shirt.hi.hide_render, ribs.hide_render = bare, not bare
            # The short hair is shaded by the head and the helmet's rim alone: with the collar, the cups and the pack round
            # it as well it comes out dark all over, and hair times that reads as black whatever its colour.
            alone = [q.hi for q in pieces if kind == "AO" and p.name == "crop" and q.name not in ("crop", "face", "helmet") and not q.hi.hide_render]
            for o in alone:
                o.hide_render = True
            bpy.ops.object.bake(type=kind)
            for o in alone:
                o.hide_render = False
        p.lo.hide_render = True
    out = {}
    for k, img in imgs.items():
        a = np.empty(size * size * 4, dtype=np.float32)
        img.pixels.foreach_get(a)
        out[k] = a.reshape(size, size, 4)
    return out


def grow(a, filled, n):
    """Fill the empty pixels round the pieces from their neighbours, so the small mipmaps stay clean."""
    a, filled = a.copy(), filled.copy()
    for _ in range(n):
        s, k = np.zeros_like(a), np.zeros(filled.shape, dtype=np.float32)
        for d, ax in ((1, 0), (-1, 0), (1, 1), (-1, 1)):
            f = np.roll(filled, d, ax)
            s += np.roll(a, d, ax) * f[..., None]
            k += f
        new = ~filled & (k > 0)
        a[new] = s[new] / k[new][:, None]
        filled |= new
    return a


def save(path, a):
    """A picture (rows from the bottom, 0..1) as a PNG of 8 bits."""
    h, w, _ = a.shape
    img = bpy.data.images.new("out", w, h, alpha=False, is_data=True)
    img.colorspace_settings.name = "Non-Color"
    img.pixels.foreach_set(np.concatenate([np.clip(a, 0, 1), np.ones((h, w, 1))], 2).astype(np.float32).ravel())
    img.filepath_raw, img.file_format = path, "PNG"
    img.save()


# ---- What the game draws.
def flat(pieces, los, skin, normal=None):
    """The light pieces as one mesh: points shared only where their place in the texture, normal and colour are the same."""
    P, N, U, S, wts, idx = [], [], [], [], [], []
    front = None
    for k, (p, o) in enumerate(zip(pieces, los)):
        if front is None and p.name.startswith(BEHIND):
            front = (len(P), len(idx))
        me = o.data
        me.calc_loop_triangles()
        co, uv = arrays(o), uv_of(o)
        nn = normals(o) if normal is None else normal[k]
        w = weights(p, o, skin)
        slot_of = getattr(p, "slot_of", None)
        at = POSED[o.name][0] if o.name in POSED else co
        kept = {}
        for t in me.loop_triangles:
            c = co[list(t.vertices)]
            if np.linalg.norm(np.cross(c[1] - c[0], c[2] - c[0])) < 1e-10:
                continue
            s = slot_of(at[list(t.vertices)].mean(0)) if slot_of else p.slot
            for v, l in zip(t.vertices, t.loops):
                key = (v, s, round(uv[l][0] * 8192), round(uv[l][1] * 8192))
                if key not in kept:
                    kept[key] = len(P)
                    P.append(co[v])
                    N.append(nn[v])
                    U.append(uv[l])
                    S.append(s)
                    wts.append(w[v])
                idx.append(kept[key])
    return dict(P=np.array(P), N=np.array(N), U=np.array(U), S=np.array(S), I=np.array(idx), W=wts, F=np.array(front))


# About how many triangles the two lighter meshes have.
NEAR_TRIS, FAR_TRIS = 15600, 4700
# Kept finer than their share in the lighter meshes: what the eye goes to.
KEEP = dict(near=dict(face=2.0, helmet=1.5, crop=2.0, mic_end=2.0, gloveL=1.2, gloveR=1.2, shirt=0.85, trousers=0.85), far=dict(face=1.3))


def lighter(pieces, count, skin, J, name):
    """The pieces thinned to about `count` triangles together, their places in the texture kept. Their normals are those of the full
    piece at the nearest place: the baked normals were made for those, so the light falls on both alike."""
    keep = KEEP[name]
    k = count / sum(tris(p.lo) * keep.get(p.name, 1.0) for p in pieces)
    los = []
    normal = []
    for p in pieces:
        n = max(16, tris(p.lo) * k * keep.get(p.name, 1.0))
        if p.lo.name in POSED:
            o, ref = thin_out(p.lo, f"{p.lo.name}_{name}", n, J, POSED[p.lo.name])
            back_to_rest(o, ref, J)
        else:
            o = L.copy_of(p.lo, f"{p.lo.name}_{name}")
            o.data.uv_layers.new(name="UVMap").data.foreach_set("uv", uv_of(p.lo).ravel())
            kw = {}
            if p.lo.vertex_groups:  # the lips and the nose
                g = o.vertex_groups.new(name="keep")
                for v in p.lo.data.vertices:
                    g.add([v.index], v.groups[0].weight if v.groups else 1.0, "REPLACE")
                kw = dict(vertex_group="keep", vertex_group_factor=1.0)
            L.thin(o, n, **kw)
        los.append(o)
        normal.append(normals_from(p.lo, o))
    out = flat(pieces, los, skin, normal)
    for o in los:
        bpy.data.objects.remove(o, do_unlink=True)
    return out


def normals_from(src, o):
    """The normals of `src` at the points of `o`, where the two face the same way (else its own)."""
    src.data.calc_loop_triangles()
    p, n = arrays(src), normals(src)
    t = np.array([x.vertices[:] for x in src.data.loop_triangles])
    tree = BVHTree.FromPolygons([tuple(q) for q in p], [tuple(int(i) for i in x) for x in t])
    points = KDTree(len(p))
    for i, q in enumerate(p):
        points.insert(q, i)
    points.balance()
    own = normals(o).copy()
    for i, q in enumerate(arrays(o)):
        _, j, off = points.find(q)
        if off < 1e-6:  # a point of the full piece: its own (between the lips the nearest face may be the other lip's)
            own[i] = n[j]
            continue
        at, _, f, _ = tree.find_nearest(Vector(q))
        if at is None:
            continue
        a, b, c = p[t[f]]
        m = np.linalg.lstsq(np.stack([b - a, c - a], 1), np.array(at) - a, rcond=None)[0]
        got = n[t[f]].T @ np.array([1 - m.sum(), m[0], m[1]])
        size = np.linalg.norm(got)
        if size > 0.1 and got @ own[i] / size > 0.3:
            own[i] = got / size
    return own


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--work", default=os.path.join(HERE, ".bin", "player"))
    ap.add_argument("--size", type=int, default=2048)
    ap.add_argument("--samples", type=int, default=24)
    ap.add_argument("--clothes", help="a .blend with the hung clothes (trousers, shirt), to skip the cloth")
    ap.add_argument("--shape", action="store_true", help="only the meshes, without the bake (a look at the shape)")
    ap.add_argument("--body", default=B.BODY, help="written for the record: the body is the environment's BRIEL_BODY (man or woman), read by tools/player_body.py")
    a = ap.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])
    a.work = os.path.abspath(a.work)  # Blender saves a picture at a relative path somewhere else
    os.makedirs(a.work, exist_ok=True)
    t0 = time.time()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    hung = a.clothes or os.path.join(a.work, "clothes.blend")
    if a.clothes and os.path.exists(hung):
        bpy.ops.wm.open_mainfile(filepath=hung)
    parts = B.load()
    J = B.skeleton(parts)
    co, faces = parts["Body"]
    W = B.heat_weights(co, faces, J)
    if not a.clothes:
        C.garments(parts, J, W)
        bpy.ops.wm.save_as_mainfile(filepath=hung)
    tr, sh = bpy.data.objects["trousers"], bpy.data.objects["shirt"]
    for o in list(bpy.data.objects):
        if o not in (tr, sh):
            bpy.data.objects.remove(o, do_unlink=True)
    skin = Skin(co, W, J)
    C.cuffs(sh, co, faces, J)
    tuck(sh, skin, arm=share(sh))
    trunk = C.trunk_of(sh, co, W)
    ribs = L.copy_of(sh, "ribs")  # the sleeves pressed flat on it: no holes under the arms
    tuck(ribs, skin, 0.01)
    vest = G.carrier(ribs)
    skin.vest = G.bvh(*[p.lo for p in vest if p.name.startswith(("plate", "shoulder"))])
    print("side panel out to", round(max(np.abs(arrays(p.lo)[:, 0]).max() for p in vest if p.name.startswith("side")), 3))
    pieces = vest + G.waist(trunk, tr, J) + cargo(tr, J) + L.boots(parts, J) + L.gloves(parts, J) + L.head(parts, sh)
    bpy.data.objects.remove(trunk, do_unlink=True)
    pieces += garment_pieces(tr, sh, J)
    print(f"made {len(pieces)} pieces in {time.time() - t0:.0f} s")

    drawn = sorted((p for p in pieces if p.lo), key=lambda p: p.name.startswith(BEHIND))
    for p in drawn:
        unwrap(p.lo, seams_of(p, J))
        size_uv(p.lo, FINER.get(p.name, 1.0))
    pack([p.lo for p in drawn])
    # Three meshes on one skeleton and one set of pictures: `hero`, as made, for a strong computer near by (a file of its
    # own); `near`, for phones and Low, and further off; `far`. The lighter two are the first with its pieces thinned where
    # they stand in the texture.
    hero = flat(drawn, [p.lo for p in drawn], skin)
    near = lighter(drawn, NEAR_TRIS, skin, J, "near")
    far = lighter([p for p in drawn if not p.name.startswith(NEAR_ONLY)], FAR_TRIS, skin, J, "far")
    print("; ".join(f"{k}: {len(m['I']) // 3} triangles, {len(m['P'])} points" for k, m in (("hero", hero), ("near", near), ("far", far))))
    assert len(hero["P"]) < 65536, "more points than a 16-bit index reaches"

    names = [b for b in B.bones(J)]
    data = {"bones": np.array(names), "parents": np.array([B.parent_of(b) or "" for b in names]), "joints": np.array([tuple(J[b]) for b in names])}
    E = B.ends(J)
    data["ends"] = np.array([tuple(E[b]) for b in names])
    for k, m in (("hero", hero), ("near", near), ("far", far)):
        ji, jw = np.zeros((len(m["P"]), 4), np.uint8), np.zeros((len(m["P"]), 4), np.float32)
        for i, w in enumerate(m["W"]):
            for j, (b, x) in enumerate(w.items()):
                ji[i, j], jw[i, j] = names.index(b), x
        data.update({f"{k}_P": m["P"], f"{k}_N": m["N"], f"{k}_U": m["U"], f"{k}_S": m["S"], f"{k}_I": m["I"], f"{k}_J": ji, f"{k}_W": jw, f"{k}_F": m["F"]})
    assert all(np.allclose(data[k + "_W"].sum(1), 1, atol=0.02) for k in ("hero", "near", "far")), "a point without its weights"
    np.savez(os.path.join(a.work, "figure.npz"), **data)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(a.work, "figure.blend"))
    if a.shape:
        return

    t1 = time.time()
    # Baked with the shirt's arms held out, as it was hung: in the rest pose the sleeves lie in its sides.
    shirt = next(p for p in pieces if p.name == "shirt")
    put(shirt.hi, C.arms_out(arrays(shirt.hi), share(shirt.hi), J))
    put(shirt.lo, POSED[shirt.lo.name][0])
    got = bake(pieces, a.size, a.samples, ribs)
    filled = got["NORMAL"][..., 3] > 0.5
    rough = np.full(filled.shape, 0.85, np.float32)
    cloth = np.zeros(filled.shape, bool)
    # Each piece's roughness over its own place: its triangles drawn into the picture.
    for p in drawn:
        uv = uv_of(p.lo) * a.size
        for t in p.lo.data.loop_triangles:
            q = uv[list(t.loops)]
            x0, y0 = np.floor(q.min(0)).astype(int) - 1
            x1, y1 = np.ceil(q.max(0)).astype(int) + 1
            x0, y0 = max(x0, 0), max(y0, 0)
            gx, gy = np.meshgrid(np.arange(x0, min(x1, a.size)) + 0.5, np.arange(y0, min(y1, a.size)) + 0.5)
            e = [(q[(k + 1) % 3][0] - q[k][0]) * (gy - q[k][1]) - (q[(k + 1) % 3][1] - q[k][1]) * (gx - q[k][0]) for k in range(3)]
            s = 1 if (q[1][0] - q[0][0]) * (q[2][1] - q[0][1]) - (q[1][1] - q[0][1]) * (q[2][0] - q[0][0]) > 0 else -1
            m = np.all([s * v > -1.5 * a.size / 512 for v in e], 0)
            rough[y0:y0 + m.shape[0], x0:x0 + m.shape[1]][m] = p.rough
            cloth[y0:y0 + m.shape[0], x0:x0 + m.shape[1]][m] = p.name == "shirt"
    n = got["NORMAL"][..., :3]
    shade = 0.15 + 0.85 * got["AO"][..., 0]
    shade[cloth] = np.maximum(shade[cloth], 0.5)  # under the arms too: they come up
    aos = np.stack([shade, rough, got["EMIT"][..., 0]], 2)
    save(os.path.join(a.work, "player_normal.png"), grow(n, filled, 12))
    save(os.path.join(a.work, "player_aos.png"), grow(aos, filled, 12))
    # The colours' own detail: what the palette's colour is multiplied by, halved (0.5: as it is; the skin's photograph, the cloth's print and wear).
    save(os.path.join(a.work, "player_tint.png"), grow(np.ascontiguousarray(got["EMIT"][..., :3]), filled, 12))
    print(f"baked in {time.time() - t1:.0f} s; {filled.mean() * 100:.0f} % of the picture used; all in {time.time() - t0:.0f} s")


if __name__ == "__main__":
    main()
