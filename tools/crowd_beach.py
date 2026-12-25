"""The beach crew: the Zombies game's zombies as holidaymakers who never made it home, for the part of a game night that is for
16 and older. Off unless the host switches it on (web/src/world/beach.ts); the usual horde's files are not touched.

    blender -b -P tools/crowd_beach.py -- [--pack tools/.bin/mpfb_pack/data] [--only overall ...] [--out web/public/models]

Six looks, all adults, on the horde's own skeletons, recordings and hit boxes (web/public/models/zombies.glb): a woman in a bikini
and one in a swimsuit with a bathing cap and goggles; a man in swimming trunks with a rubber ring and one in a wetsuit with a
snorkel; one in a Hawaiian shirt and shorts, socks in the sandals, and one in a bathrobe and slippers with a sun hat. The big one
is a lifeguard. The runner, a teenager, is not in here: that one stays as it is, dressed (horde.glb). Made as tools/crowd.py makes
people: MPFB's bodies as they come, ordinary and of all ages, and its CC0 assets (of its clothes male_casualsuit01 and 06, cut to
shorts, a holiday shirt, a robe and a vest); the rest of what they wear is our own (tools/beach_form.py).

Two looks share a body and a mesh, so that all six are about at once without a draw call more: each face says which of the two
wears it (tools/beach_layout.py), the page hides the other's.

Never naked, in no file: swimwear is the body's own surface in the colour of cloth, ironed flat, from its edge on, and under what
hangs free there is nothing. web/src/world/beach.test.mjs looks that up in the files.
"""
import argparse
import copy
import json
import math
import os
import struct
import sys

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, "..")
sys.path.insert(0, HERE)
import beach_form as form  # noqa: E402
import cloth_net  # noqa: E402
import crowd  # noqa: E402
import hair_cuts  # noqa: E402
import hand_form  # noqa: E402
from beach_form import Skin, both_sides, ironed, outside, packed, rolled, shell, smooth, split, unit  # noqa: E402
from beach_layout import BIKINI, BOTH, CLOTH, FACE_M, FACE_W, FIRST, PRINT, SECOND, SKIN_M, SKIN_W, SUITED, TRUNKS, WET, body_place, picture  # noqa: E402
from crowd import ACC, ACC2, BOTTOM, DARK, FRAME, HAIR, LEATHER, LEGS, METAL, PLAIN, SHOES, SKIN, TOP, TYRE, WHITE, M, Mesh, W  # noqa: E402
from crowd_layout import FIXED, HANDS, KIT_AT, KNIT, SKIN_RECTS, hand_place, skin_place  # noqa: E402

# kind: MPFB's sliders, its own skin (for where a face's parts lie), the clothes of the pack that fit it, its pictures, and the
# first look's hair (a cut of tools/hair_cuts.py): the second wears a cap, a hood or a hat
PEOPLE = {
    "overall": (dict(W, age=0.68, weight=0.58, muscle=0.42), "mid_f", "kit", (SKIN_W, FACE_W), "bob"),
    "shirt": (dict(M, age=0.6, weight=0.36, muscle=0.4), "mid_m", "kit", (SKIN_M, FACE_M), "parted"),
    "farmer": (dict(M, age=0.8, weight=0.93, muscle=0.4), "mid_m", "shirt", (SKIN_M, FACE_M), "thin"),
    "big": (dict(M, age=0.6, weight=0.62, muscle=0.85), "mid_m", "kit", (SKIN_M, FACE_M), "crew"),
}
BONES = crowd.BONES
HATTED = -9  # a hat that is never taken off, until the hair is made
SORTS = {"body": 0, "head": 1, "left": 2, "right": 5}
ARMS = [b + s for b in ("UpperArm", "LowerArm", "Hand") for s in "LR"]
LEG = [b + s for b in ("UpperLeg", "LowerLeg", "Foot") for s in "LR"]


def usual():
    """The triangles of each zombie of the usual horde (horde.glb), its hair with them: the most that the one here in its place may have."""
    with open(os.path.join(ROOT, "web/public/models/horde.glb"), "rb") as f:
        j = json.loads(f.read(struct.unpack("<12xI4x", f.read(20))[0]))
    count = lambda n: j["accessors"][j["meshes"][n["mesh"]]["primitives"][0]["indices"]]["count"] // 3
    return {n["name"]: count(n) + 2 * (n["extras"]["locks"]["r"] - n["extras"]["locks"]["n"]) for n in j["nodes"] if "locks" in n.get("extras", {})}


def person(kind, base, pack):
    """The body of a kind on its skeleton, whole, with the eyes and what belongs to them."""
    sliders, skin, suit, _, _ = PEOPLE[kind]
    crowd.EVERY["beach"] = (kind, sliders, skin, suit, "sneaker", None)
    got, S, tips = crowd.person("beach", pack, whole=True)
    T = base["joints"]
    crowd.fit(got, S, tips, T, kind)
    for p in got.values():  # without toes, as the usual horde: its skeletons have none
        for w in p["w"]:
            for s in "LR":
                if "Toe" + s in w:
                    w["Foot" + s] = w.get("Foot" + s, 0) + w.pop("Toe" + s)
    return got, T


def on_head(uv):
    """Whether a face lies in the head's part of MakeHuman's skin picture."""
    a, b, c, d = SKIN_RECTS["head"][0]
    return all(a <= u <= c and b <= v <= d for u, v in uv)


def head_place(uv):
    """A face's corners from MakeHuman's skin picture into a head's."""
    (a, b, c, d), (x0, y0, x1, y1) = SKIN_RECTS["head"]
    return [(x0 + (u - a) / (c - a) * (x1 - x0), y0 + (v - b) / (d - b) * (y1 - y0)) for u, v in uv]


def thin(s, want, keep=None):
    """A surface with fewer triangles: `want` of each sort of its faces; `keep`: how much of that thinning each point takes."""
    keep = np.ones(len(s.co)) if keep is None else keep
    back = {v: k for k, v in SORTS.items()}
    for sort, many in want.items():
        sorts = s.marks.get("sort") or [sort] * len(s.faces)
        mine = sum(len(f) - 2 for f, m in zip(s.faces, sorts) if m == sort)
        if mine <= many:
            continue
        of, other = np.zeros(len(s.co), bool), np.zeros(len(s.co), bool)
        for f, m in zip(s.faces, sorts):
            (of if m == sort else other)[f] = True
        part = Mesh()
        part.add([Vector(p) for p in s.co], s.w, s.faces, s.uv, [SORTS[m] for m in sorts], 0)
        o, each = crowd.build("part", part), iter(np.where(of & ~other, keep, 0.0).tolist())
        F = crowd.taken(crowd.lighter(o, "thin", crowd.tris(o) - mine + many, keep=lambda *_: next(each)))
        new = Skin([p[:] for p in F.co], F.w, F.faces, F.uv, {"sort": [back[a] for a in F.slot]})
        if len(want) > 1:  # each point's share goes along
            tree = BVHTree.FromPolygons([tuple(p) for p in s.co], s.faces)
            near = [s.faces[tree.find_nearest(Vector(p))[2]] for p in new.co]
            keep = np.array([keep[min(f, key=lambda i: np.linalg.norm(s.co[i] - p))] for f, p in zip(near, new.co)])
        s = new
    return s


class Look:
    """A kind being dressed: its body as a surface, and the mesh that grows. `fine`: 1 near by, 0 further off."""

    def __init__(self, kind, got, T, fine, pack):
        self.kind, self.T, self.got, self.fine, self.pack = kind, {k: np.array(v[:]) for k, v in T.items()}, got, fine, pack
        self.k = self.T["Head"][2] / 1.55
        b = got["body"]
        left, right, _ = hand_form.both()
        faces, uv, sort = [], [], []
        of_body = lambda u: body_place(u) and not on_head(u)
        there = {v: q for f, u in zip(b["faces"], b["uv"]) if of_body(u) for v, q in zip(f, u)}
        for f, u in zip(b["faces"], b["uv"]):
            low = not of_body(u) and all(abs(b["co"][v].x) < 0.05 and T["LowerLegL"].z < b["co"][v].z < T["Spine"].z for v in f)
            if low:  # the patch between the legs lies apart in the skin's picture, among the head's: it is the body's, as all round it
                u = [next((there[v] for v in f if v in there), (0.5, 0.5))] * len(f)
            if skin_place(u) is None and (body_place(u) is None or any(b["w"][v].get("Head", 0) + b["w"][v].get("Neck", 0) > 0.3 for v in f)):
                continue  # inside the mouth or an eye's socket
            ids = [b["was"][v] for v in f]
            faces.append(f)
            uv.append(u)
            sort.append("body" if low else "left" if all(v in left for v in ids) else "right" if all(v in right for v in ids) else "head" if on_head(u) or not body_place(u) else "body")
        self.s = self.whole = Skin([p[:] for p in b["co"]], b["w"], faces, uv, {"sort": sort})
        self.eyes = np.array([p[:] for p in got["eyes"]["co"]])
        self.head = form.Head(self.s, self.eyes, uv)
        self.F = Mesh()

    def low(self):
        """How high it is between the legs."""
        x, _, z = self.whole.co.T
        return z[(np.abs(x) < 0.004) & (z > self.T["LowerLegL"][2]) & (z < self.T["Spine"][2])].min()

    def lighten(self, body, head, hand, lines=()):
        """Its skin thinned; along `lines` (each says how far a point is from an edge to come) and round the eyes less."""
        s = self.s
        keep = np.full(len(s.co), 0.9)
        keep = np.where(s.weight("Head") > 0.5, 0.8, keep)
        keep = np.where(s.weight("FootL", "FootR") > 0.6, 0.6, keep)
        for line in lines:
            keep = np.minimum(keep, 0.45 + 0.45 * smooth(0.012, 0.03, np.abs(line(s))))
        for e in (1, -1):
            keep = np.where(np.linalg.norm(s.co - self.head.eye * [e, 1, 1], axis=1) < 0.026 * self.k, 0.0 if self.fine else 0.35, keep)
        self.s = thin(s, {"body": body, "head": head, "left": hand, "right": hand}, keep)

    def skin(self, give):
        """Its skin into the figure: `give` says of a face its colour, its picture and who wears it, or None for one left out."""
        s = self.s
        faces, uv, slot, layer = [], [], [], []
        self.slot, self.who = [None] * len(s.faces), [None] * len(s.faces)
        for n, (f, u, sort) in enumerate(zip(s.faces, s.uv, s.marks["sort"])):
            got = give(n, sort)
            if got is None:
                continue
            a, k, who = got
            self.slot[n], self.who[n] = a, who
            faces.append(f)
            uv.append(hand_place(u, sort == "right") if sort in ("left", "right") else head_place(u) if sort == "head" else body_place(u) or [(1.5, 0.5)] * len(f))
            slot.append(a + 16 * who)
            layer.append(k)
        self.F.add([Vector(p) for p in s.co], s.w, faces, uv, slot, layer)

    def add(self, shape, slot, who=BOTH, like=PLAIN, uv=None, bone=None):
        """A thing: points and faces, and the points' weights or the bone it hangs on."""
        if isinstance(shape, Skin):
            shape, uv = (shape.co, shape.w, shape.faces), uv or shape.uv
        co, faces, *w = (shape[0], shape[-1], *shape[1:-1])
        w = w[0] if w else [dict(bone) if isinstance(bone, dict) else {bone: 1.0} for _ in co]
        slot = [a + 16 * who for a in slot] if isinstance(slot, list) else slot + 16 * who
        self.F.add([Vector(p) for p in co], w, faces, uv or [[(0.5, 0.5)] * len(f) for f in faces], slot, like)

    # ---- What several of them wear.
    def down(self, P, a="UpperLeg", z="LowerLeg"):
        """How far down a thigh (or, from the knee, a shin) points are: 0 at its upper joint, 1 at its lower."""
        T = self.T
        return (T[a + "L"][2] - P[:, 2]) / (T[a + "L"][2] - T[z + "L"][2])

    def foot(self, side):
        """A foot with its shin, as a surface."""
        s = self.whole
        w = s.weight("LowerLeg" + side, "Foot" + side)
        return packed(s.of(n for n, f in enumerate(s.faces) if min(w[i] for i in f) > 0.5 and s.co[f][:, 2].max() < self.T["LowerLegL"][2]))

    def arms(self, s, line, held=0.5):
        """A line across both arms: `line` of how far down them a point is (`along`), and well inside for all that is no arm."""
        return np.maximum(*(np.where(s.weight("UpperArm" + g, "LowerArm" + g, "Hand" + g) > held, line(self.along(s.co, g)), -0.2) for g in "LR"))

    def on(self, tree, from_, way, far=2.0):
        """Where one meets a surface from a point, and the way it looks there."""
        hit = tree.ray_cast(Vector(from_), Vector(unit(way)), far)
        n = np.array(hit[1][:])
        return np.array(hit[0][:]), n if n @ np.asarray(way, float) < 0 else -n

    def strand(self, tree, c, u, v, turns, wide, who, seed, bone=None, reach=0.3, down=0.0, leaves=5):
        """Seaweed that hangs over something: round `c` from `u` towards `v` by these turns; `down`: how much of it hangs free."""
        c, u, v, reach = np.asarray(c, float), unit(u), unit(v), reach * self.k
        P, N = [], []
        for a in np.linspace(*turns, 9 if self.fine else 5):
            d = unit(u * math.cos(a) + v * math.sin(a))
            hit = tree.ray_cast(Vector(c + d * reach), Vector(-d), reach)
            if hit[0] is not None:
                P.append(np.array(hit[0][:]) + d * 0.002)
                N.append(d)
        self.laid(P, N, wide, who, seed, bone, down, leaves)

    def laid(self, P, N, wide, who, seed, bone=None, down=0.0, leaves=5):
        """A strand of seaweed along a line, and from its end so far down in the air."""
        P, N = list(P), list(N)
        for q in (0.35, 0.7, 1.0) if down else ():
            P.append(P[-1] + np.array([0, 0, -down * 0.34]) + N[-1] * 0.006 * math.sin(q * 5))
            N.append(unit(N[-1] * [1, 1, 0.2]))
        co, faces = form.weed(P, N, wide, seed, leaves if self.fine else 0)
        self.add((co, faces) if bone else Skin(co, form.of_nearest(self.whole, co, self.whole.tree()), faces, [[(0.5, 0.5)] * len(f) for f in faces]), TYRE, who, bone=bone)

    def crab(self, at, way, ahead, size, who, bone):
        """A crab that sits there."""
        body, claws, eyes = form.crab(at, way, ahead, size, self.fine)
        self.add(body, LEATHER, who, bone=bone)
        self.add(claws, LEATHER, who, bone=bone)
        if eyes:
            self.add(eyes, DARK, who, bone=bone)

    @staticmethod
    def kit(u):
        """Where the pack's T-shirt and trousers have their picture in the villagers' stack."""
        _, x, y, size, _ = KIT_AT
        return [(x + size * min(1, max(0, a)), y + size * min(1, max(0, v))) for a, v in u]

    @staticmethod
    def none(s):
        """No places in a picture: one plain colour."""
        return [[(0.5, 0.5)] * len(f) for f in s.faces]

    def shorts(self, faces, top, hem, wide, want, uv, slot, like, who, thick=0.011, soft=0, band=0.0):
        """The pack's trousers cut to shorts that hang wider, with hems; `band`: how high the white elastic at the waist is."""
        T, c = self.T, self.got["cloth"]
        co = np.array([p[:] for p in c["co"]])
        if soft:  # light cloth: no fly and no pockets
            s = Skin(co, c["w"], [c["faces"][n] for n in faces], [c["uv"][n] for n in faces])
            rim = s.rim()
            ironed(s, np.where([i in rim for i in range(len(co))], 0.0, 0.9), soft, True)
            co = s.co
        g = np.where(co[:, 0] > 0, 1.0, -1.0)
        t = self.down(co)
        mid = np.stack([g * T["UpperLegL"][0], np.full(len(co), T["UpperLegL"][1]), co[:, 2]], 1) + np.stack([g * (T["LowerLegL"][0] - T["UpperLegL"][0]), np.full(len(co), T["LowerLegL"][1] - T["UpperLegL"][1]), 0 * g], 1) * np.clip(t, -0.3, 1.2)[:, None]
        k = smooth(-0.2, hem, t)
        d = co - mid
        out = d[:, 0] * g > 0
        co[:, 0] += d[:, 0] * k * np.where(out, wide[0], wide[1])
        co[:, 1] += d[:, 1] * k * wide[2]
        s = Skin(co, c["w"], [c["faces"][n] for n in faces], [uv(c["uv"][n]) for n in faces])
        s = packed(s.of(n for n, f in enumerate(s.faces) if s.co[f][:, 2].min() < top(s.co[f]).max() + 0.02 and self.down(s.co[f]).min() < hem + 0.04))
        s = thin(s, {"body": want}, 0.3 + 0.7 * smooth(0.004, 0.03, np.minimum(np.abs(s.co[:, 2] - top(s.co)), np.abs(self.down(s.co) - hem) * 0.4)))
        s = split(s, s.co[:, 2] - top(s.co), "top")
        s = split(s, self.down(s.co) - hem, "hem")
        s = packed(s.of(n for n, (a, b) in enumerate(zip(s.marks["top"], s.marks["hem"])) if a and b))
        lies = self.whole.tree()  # tight at the waist
        for i, near in enumerate(smooth(0.045, 0.004, top(s.co) - s.co[:, 2])):
            if near > 0:
                at, n, _, _ = lies.find_nearest(Vector(s.co[i]))
                at, n = np.array(at[:]), np.array(n[:])
                far = (s.co[i] - at) @ n
                s.co[i] -= n * max(0.0, far - 0.0025) * near
                goes = form.of_nearest(self.whole, s.co[i:i + 1], lies)[0]
                s.w[i] = {b: s.w[i].get(b, 0) * (1 - near) + goes.get(b, 0) * near for b in {*s.w[i], *goes}}
        if band and self.fine:
            under = top(s.co) - s.co[:, 2]  # (the pack's cloth may end a little lower than asked)
            s = split(s, under - under.min() - band, "band")
            a = np.arctan2(s.co[:, 0], T["Hips"][1] - s.co[:, 1]) * 0.15 * 16
            for n, f in enumerate(s.faces):
                if s.marks["band"][n]:
                    s.uv[n] = [(float(a[i] + (4.8 * math.pi if a[i] < a[f].max() - 2.4 * math.pi else 0)), float(s.co[i][2] * 16)) for i in f]
            on = s.marks["band"]
            self.add(s, [WHITE if m else slot for m in on], who, [KNIT if m else like for m in on])
        else:
            self.add(s, slot, who, like)
        rim = [(a, b) for (a, b), of in s.edges().items() if len(of) == 1]
        low = [e for e in rim if min(self.down(s.co[list(e)])) > hem - 0.06]
        at = {i: n for n, i in enumerate(sorted({i for e in low for i in e}))}
        if self.fine and at:
            ids = list(at)
            g = np.where(s.co[ids][:, 0] > 0, 1.0, -1.0)
            mid = np.stack([g * (T["UpperLegL"][0] + (T["LowerLegL"][0] - T["UpperLegL"][0]) * hem), np.full(len(ids), T["UpperLegL"][1] + (T["LowerLegL"][1] - T["UpperLegL"][1]) * hem)], 1)
            way = unit(s.co[ids][:, :2] - mid)
            up = s.co[ids] + np.column_stack([-way * thick, np.full(len(ids), 0.03)])
            n = len(ids)
            self.add((np.concatenate([s.co[ids], up]), [s.w[i] for i in ids] * 2, [[at[a], at[b], n + at[b], n + at[a]] for a, b in low]), slot, who)
        return s

    def upper(self, faces, uv, out=0.0, sleeve=None, wide=0.0):
        """The pack's shirt, or some of it, as a surface: `out` metres further out; the sleeves (from `sleeve`, how far down the arm,
        1 at the elbow and 2 at the wrist) hang wider."""
        T, c = self.T, self.got["cloth"]
        s = Skin([p[:] for p in c["co"]], c["w"], [c["faces"][n] for n in faces], [uv(c["uv"][n]) for n in faces])
        s = packed(s)
        s.co = s.co + s.normals() * out * self.outer(s)
        if wide:
            for g in "LR":
                a, b, c_ = (T[q + g] for q in ("UpperArm", "LowerArm", "Hand"))
                arm = s.weight("UpperArm" + g, "LowerArm" + g, "Hand" + g)
                t = self.along(s.co, g)
                mid = np.where((t < 1)[:, None], a + (b - a) * t[:, None], b + (c_ - b) * (t - 1)[:, None])
                k = smooth(*sleeve, t) * smooth(0.4, 0.8, arm) * wide
                s.co += (s.co - mid) * k[:, None]
        return s

    def outer(self, s):
        """1 if the surface's faces look out, -1 if in."""
        P, N = s.co, s.normals()
        c = np.array([0, P[:, 1].mean(), 0])
        chest = s.weight("Chest", "Spine") > 0.8
        return 1.0 if ((P - c)[chest][:, :2] * N[chest][:, :2]).sum(1).mean() > 0 else -1.0

    def along(self, P, g):
        """How far down an arm points are: 0 at the shoulder, 1 at the elbow, 2 at the wrist."""
        a, b, c = (self.T[q + g] for q in ("UpperArm", "LowerArm", "Hand"))
        one, two = ((P - p) @ (q - p) / ((q - p) @ (q - p)) for p, q in ((a, b), (b, c)))
        far = lambda p, q, t: np.linalg.norm(P - p - np.clip(t, 0, 1)[:, None] * (q - p), axis=1)
        return np.where(far(a, b, one) <= far(b, c, two), np.minimum(one, 1), 1 + np.maximum(two, 0))

    def hung(self, s, shins=1.0):
        """How a garment's lower part goes with the legs: each half with its own, from the hips down; `shins`: how much with these."""
        hip = self.T["UpperLegL"][2]
        knee = self.T["LowerLegL"][2]
        for p, w in zip(s.co, s.w):
            if p[2] > hip + 0.08 or sum(w.get(b, 0) for b in ARMS) > 0.01:
                continue
            k = smooth(hip + 0.06, hip - 0.16, p[2])
            left = smooth(-0.055, 0.055, p[0])
            shin = shins * smooth(knee + 0.06, knee - 0.12, p[2]) * (0.35 + 0.55 * smooth(-0.04, 0.06, p[1] - self.T["LowerLegL"][1]))
            rest = {b: x for b, x in w.items() if b not in LEG and x > 0} or {"Hips": 1.0}
            whole = sum(rest.values())
            w.clear()
            w.update({b: float(x / whole * (1 - k)) for b, x in rest.items()})
            for g, h in (("L", left), ("R", 1 - left)):
                w["UpperLeg" + g] = float(k * h * (1 - shin))
                w["LowerLeg" + g] = float(k * h * shin)


# ---- The two women: a bikini, and a swimsuit with a bathing cap and goggles.
def women(L):
    s, T, fine = L.s, L.T, L.fine
    x, y, z = s.co.T
    trunk = 1 - s.weight(*ARMS, "Head")
    low = L.low()
    front = (trunk > 0.7) & (z > T["Spine"][2]) & (z < T["UpperArmL"][2])
    bust = z[front][y[front].argmin()]
    side = T["UpperArmL"][2] - 0.105  # under the arm
    over = T["UpperArmL"][2] + 0.09  # beyond the shoulder
    waist = T["UpperLegL"][2] + 0.16
    leg = lambda a, b, c: [(0, low - 0.024), (a, low - 0.024), (a + 0.035, low - 0.006), (b, low + c * 0.42), (0.205, low + c * 0.8), (0.26, low + c)]
    leg_front, leg_back = leg(0.07, 0.155, 0.105), leg(0.085, 0.165, 0.105)
    suit = (leg_front + [(0.26, side - 0.03), (0.168, side), (0.150, side + 0.012), (0.128, side + 0.032), (0.112, side + 0.062), (0.103, side + 0.1), (0.1, over), (0.06, over), (0.058, side + 0.115),
                         (0.047, side + 0.068), (0.025, side + 0.046), (0, side + 0.04)],
            leg_back + [(0.26, side - 0.03), (0.168, side), (0.14, side - 0.004), (0.118, side + 0.016), (0.105, side + 0.055), (0.1, over), (0.06, over), (0.057, side + 0.05),
                        (0.049, side - 0.01), (0.03, side - 0.047), (0, side - 0.06)])
    band, up = bust - 0.078, 0.052
    bra = ([(0, band), (0.26, band), (0.26, band + up), (0.162, band + up + 0.004), (0.150, band + up + 0.034), (0.136, band + up + 0.072), (0.117, band + up + 0.108), (0.1045, side + 0.075), (0.1, over),
            (0.06, over), (0.0585, side + 0.105), (0.049, side + 0.052), (0.028, side + 0.018), (0, side + 0.004)],
           [(0, band), (0.26, band), (0.26, band + up), (0.1, band + up), (0.1, over), (0.06, over), (0.06, band + up), (0, band + up)])

    def zone(two):
        """How far a point lies outside a garment cut from a front and a back."""
        def ask(s):
            flat = s.co[:, [0, 2]]
            back = smooth(-0.045, -0.005, s.co[:, 1])
            d = outside(flat, both_sides(two[0])) * (1 - back) + outside(flat, both_sides(two[1])) * back
            return np.maximum(d, (s.weight(*ARMS) - 0.5) * 0.12)
        return ask
    whole, top = zone(suit), zone(bra)
    pants = lambda s: np.maximum(whole(s), s.co[:, 2] - (waist + 0.012 * smooth(-0.05, 0.05, s.co[:, 1])))
    # Ironed first: a suit lies over what is under it, it doesn't follow it.
    ironed(s, smooth(0.0, 0.03, -top(s)) * smooth(0.0, -0.05, y), 130)
    form.levelled(s, (trunk > 0.7) & (y < 0.0) & (z > band - 0.05) & (z < side + 0.12), smooth(0.0, 0.03, -top(s)) * smooth(0.0, -0.05, y), 0.021)
    ironed(s, smooth(0.0, 0.012, -whole(s)) * (1 - smooth(0.05, 0.1, np.abs(x))) * (1 - smooth(low + 0.15, low + 0.22, z)), 60)
    L.lighten(4150 if fine else 1300, 2900 if fine else 620, 540 if fine else 110, (whole, top, pants))
    s = split(L.s, whole(L.s), "suit")
    s = split(s, np.minimum(top(s), pants(s)), "bikini")
    suit_, bikini = s.marks["suit"], [a and b for a, b in zip(s.marks["bikini"], s.marks["suit"])]
    L.s, head = s, L.head
    L.cover = lambda s: np.minimum(top(s), pants(s)), whole  # how far outside the bikini a point lies, and the swimsuit
    cap, cap_faces, over = form.cap(head, 26 if fine else 14, 9 if fine else 5)
    worn = BVHTree.FromPolygons([tuple(p) for p in cap], cap_faces)
    far = form.beyond(head.c, worn, s.co)  # what would stick out of it, behind the ears
    flat = {}

    def give(n, sort):
        if sort in ("left", "right"):
            return SKIN, HANDS, BOTH
        if sort == "head":
            f = s.faces[n]
            hid = form.Head.is_ear(s.uv[n]) or all(over(s.co[i]) > 0.06 for i in f)
            if not hid and far[f].max() > -0.0015:
                flat[n] = [s.co[i] - unit(s.co[i] - head.c) * max(0.0, far[i] + 0.002) * (far[i] > -0.5) for i in f]
            return SKIN, picture(FACE_W), FIRST if hid or n in flat else BOTH
        return (TOP, picture(BIKINI, CLOTH), SUITED) if bikini[n] else (SKIN, picture(SKIN_W), SUITED if suit_[n] else BOTH)
    L.skin(give)
    if flat:  # those lie flat under the cap
        ids = [i for n in flat for i in s.faces[n]]
        at = np.cumsum([0] + [len(s.faces[n]) for n in flat])
        L.add(Skin([p for n in flat for p in flat[n]], [s.w[i] for i in ids], [list(range(a, b)) for a, b in zip(at, at[1:])], [head_place(s.uv[n]) for n in flat]), SKIN, SECOND, picture(FACE_W))
    if fine:
        L.add(rolled(s, bikini, rows=2), ACC, FIRST)
        L.add(rolled(s, suit_, rows=2), ACC, SECOND)
    # The cap with its flowers, and the goggles.
    L.add((cap, cap_faces), ACC2, SECOND, bone="Head")
    e = head.eye
    for g in (1, -1):
        co, cup, glass = form.lens(head, g, across=14 if fine else 8)
        L.add((co, cup), DARK, SECOND, bone="Head")
        L.add((co, glass), METAL, SECOND, bone="Head")
    a = math.atan2(e[0] + 0.02, head.c[1] - (e[1] + 0.012))
    P, N = form.round_the_head(head, (head.bald, worn), lambda t: e[2] + 0.002 + 0.022 * math.sin(math.pi * t), a, 2 * math.pi - a, 22 if fine else 10)
    L.add(form.strap(P, N, 0.013), DARK, SECOND, bone="Head")
    if fine:
        bridge = np.array([[g * 0.009, e[1] - 0.012 - 0.004 * (1 - abs(g)), e[2] + 0.004] for g in (1, 0, -1)])
        L.add(form.tube(bridge, 0.0024, 5), DARK, SECOND, bone="Head")
    # What the sea has left on them.
    skin = L.whole.tree()
    arm = T["UpperArmL"] + (T["LowerArmL"] - T["UpperArmL"]) * 0.42
    at, way = L.on(skin, arm + [0.3, -0.04, 0.02], (-1, 0.12, 0))
    if fine:
        L.add(form.starfish(at, way, 0.034, 0.5), LEATHER, FIRST, bone="UpperArmL")
    a, b = T["LowerArmR"], T["HandR"]
    along = unit(b - a)
    u = unit(np.cross(along, (0, 0, 1.0)))
    L.strand(skin, a + (b - a) * 0.62, u, unit(np.cross(along, u) + along * 0.3), (0.0, 4.9), 0.018, FIRST, 3, reach=0.12)
    L.strand(worn, head.c, (-0.1, 0.12, 1), (1, 0.3, 0), (-0.75, 1.5), 0.026, SECOND, 8, bone="Head", down=0.075)
    a = T["LowerLegR"] + (T["FootR"] - T["LowerLegR"]) * 0.68
    L.strand(skin, a, (0, 1, 0), (-1, 0, 0.22), (-0.6, 4.4), 0.022, SECOND, 6, reach=0.12)


# ---- The thin man: swimming trunks with a rubber ring, and a wetsuit with a hood, a mask and a snorkel.
def men(L):
    s, T, k, fine, head = L.s, L.T, L.k, L.fine, L.head
    hip = T["UpperLegL"][2]
    band = lambda P: hip + 0.095 * k + 0.012 * smooth(-0.08, 0.08, P[:, 1])  # the trunks' waist
    HEM = 0.5
    neck, way = T["Neck"] + np.array([0, -0.004, 0.03]) * k, unit(T["Head"] - T["Neck"] + np.array([0, 0.03, 0.02]))
    collar = lambda s: np.where(s.weight("Head", "Neck", "Chest", "ClavicleL", "ClavicleR") > 0.5, (s.co - neck) @ way, -0.2)
    ankle = lambda s: np.where(s.weight("LowerLegL", "LowerLegR", "FootL", "FootR") > 0.5, 0.125 * k - s.co[:, 2], -0.2)
    wrist = lambda s: L.arms(s, lambda t: (t - 1.86) * 0.22 * k)
    legs = lambda s: np.where(s.weight(*ARMS) > 0.3, 0.2, np.maximum(s.co[:, 2] - (band(s.co) - 0.028 * k), (L.down(s.co) - HEM + 0.13) * 0.36 * k))
    x, y, z = s.co.T
    low = L.low()
    ironed(s, (1 - smooth(0.05, 0.1, np.abs(x))) * smooth(low - 0.03, low + 0.01, z) * (1 - smooth(low + 0.12, low + 0.2, z)) * (s.weight(*ARMS) < 0.1), 60)
    L.lighten(3650 if fine else 830, 2850 if fine else 590, 540 if fine else 110, (collar, ankle, wrist, legs))
    s = L.s
    L.under = lambda s: np.where(s.weight(*ARMS) > 0.3, 0.2, [s.co[:, 2] - (band(s.co) - 0.028 * k), (L.down(s.co) - HEM + 0.13) * 0.36 * k])
    for name, line in (("collar", collar), ("ankle", ankle), ("wrist", wrist), ("legs", legs)):
        s = split(s, line(s), name)
    L.s = s
    # The hood: the head's and the neck's own shape, ears flat, open round the face.
    w, e = L.whole, head.eye
    ear = w.co[[i for n in head.ear for i in w.faces[n]]]
    of = w.weight("Head", "Neck", "Chest", "ClavicleL", "ClavicleR")
    hood = packed(w.of(n for n, f in enumerate(w.faces) if of[f].min() > 0.6 and w.co[f][:, 2].min() > neck[2] - 0.12 * k and w.co[f][:, 1].min() > head.front + 0.004))
    hood.marks = {}
    chin = e[2] - 0.103 * k
    face = both_sides([(0, chin), (0.03, chin + 0.004), (0.052, chin + 0.03), (0.064, e[2] - 0.03), (0.067, e[2] + 0.01), (0.058, e[2] + 0.04), (0.035, e[2] + 0.056), (0, e[2] + 0.06)])
    near = np.array([np.linalg.norm(ear - p, axis=1).min() for p in hood.co])
    rim = hood.rim()

    def open_(t):
        d = -outside(t.co[:, [0, 2]], face)
        d = np.where(t.co[:, 1] < head.c[1] + 0.01, d, -0.05)
        return np.maximum(d, (neck - np.array([0, 0, 0.045]) * k - t.co) @ way)
    hood = packed(shell(hood, 0.006 + 0.005 * (1 - smooth(0.0, 0.03, near)), np.where([i in rim for i in range(len(hood.co))], 0, 1 - smooth(0.004, 0.02, near)), 160, lambda t: np.full(len(t.co), -1.0)))
    crown, crown_faces, above = form.cap(head, 24 if fine else 12, 6 if fine else 4, 0.0078, crown=True)
    hood = packed(hood.of(n for n, f in enumerate(hood.faces) if not all(above(hood.co[i]) > 0.12 for i in f)))
    hood = form.roughly(hood, open_)
    hood = thin(hood, {"body": 470 if fine else 150}, 0.5 + 0.5 * smooth(0.004, 0.02, np.abs(open_(hood))))
    hood = split(hood, open_(hood), "in")
    hood = form.largest(packed(hood.of(n for n, a in enumerate(hood.marks["in"]) if a)))
    for i, p in enumerate(hood.co):  # its upper edge ends well under the crown
        hood.co[i] = p - unit(p - head.c) * 0.0055 * float(smooth(0.0, 0.07, above(p)))
    lies = form.trees(hood, Skin(crown, [{}] * len(crown), crown_faces, [[]] * len(crown_faces)))

    def give(n, sort):
        if sort in ("left", "right"):
            return SKIN, HANDS, BOTH
        if sort == "head":
            m = s.co[s.faces[n]].mean(0)
            hid = form.Head.is_ear(s.uv[n]) or open_(Skin(s.co[s.faces[n]], [{}] * 3, [], [])).max() < -0.012
            return SKIN, picture(FACE_M), FIRST if hid else BOTH
        c, a, w_, g = (s.marks[m][n] for m in ("collar", "ankle", "wrist", "legs"))
        if g:
            return TOP, picture(WET, CLOTH), SECOND  # under the trunks there is a wetsuit or nothing
        if not a:
            return SKIN, picture(SKIN_M), FIRST
        return SKIN, picture(SKIN_M), SUITED if c and w_ else BOTH
    L.skin(give)
    L.add(hood, TOP, SECOND, uv=L.none(hood))
    L.add((crown, crown_faces), TOP, SECOND, bone="Head")
    if fine:
        L.add(rolled(hood, None, 0.006, 0.0022, rows=2, where=[above(p) < -0.05 for p in hood.co]), ACC2, SECOND)
        L.add(rolled(s, s.marks["wrist"], 0.012, 0.0026, rows=2, where=s.weight("LowerArmL", "LowerArmR", "HandL", "HandR") > 0.5), ACC2, SECOND)
    for g in "LR":
        boot = form.round_a_foot(L.foot(g), T, g, 0.165 * k, 0.0062, 14 if fine else 7, fine)
        L.add(boot, [DARK if boot.co[f][:, 2].mean() < 0.016 else TOP for f in boot.faces], SECOND, uv=L.none(boot))
        if fine:
            L.add(rolled(boot, None, 0.014, 0.003, rows=2), ACC2, SECOND)
    # The mask and the snorkel.
    (co, skirt), (_, frame), hinge = form.mask(head, 22 if fine else 12)
    L.add((co, skirt), DARK, SECOND, bone="Head")
    L.add((co, frame), ACC, SECOND, bone="Head")
    a = math.atan2(hinge[0], head.c[1] - hinge[1])
    P, N = form.round_the_head(head, (head.bald, lies), lambda t: hinge[2] + 0.03 * math.sin(math.pi * t), a, 2 * math.pi - a, 20 if fine else 9)
    L.add(form.strap(P, N, 0.02), DARK, SECOND, bone="Head")
    wide = head.wide + 0.022
    pipe = [(0.022, head.front - 0.012, e[2] - 0.072), (0.05, head.front + 0.002, e[2] - 0.078), (wide - 0.012, head.front + 0.035, e[2] - 0.06), (wide, head.front + 0.06, e[2] - 0.01), (wide + 0.004, head.front + 0.075, e[2] + 0.08),
            (wide + 0.002, head.front + 0.095, e[2] + 0.2), (wide - 0.004, head.front + 0.112, e[2] + 0.285)]
    L.add(form.tube(pipe, 0.0105, 8 if fine else 5), ACC, SECOND, bone="Head")
    L.add(form.tube([pipe[-1], np.array(pipe[-1]) + (-0.001, 0.004, 0.03)], 0.0125, 8 if fine else 5), FRAME, SECOND, bone="Head")
    if fine:
        L.add(form.ball(pipe[0], (0.014, 0.008, 0.009), 7, 4), DARK, SECOND, bone="Head")
    # The trunks with their cord, and the ring with the duck.
    c = L.got["cloth"]
    t = L.shorts([n for n, u in enumerate(c["uv"]) if sum(v for _, v in u) / len(u) <= 0.58], band, HEM, (0.42, 0.12, 0.36), 900 if fine else 260, L.kit, BOTTOM, picture(TRUNKS, CLOTH), FIRST, soft=30, band=0.027 * k)
    if fine:
        L.add(rolled(t, None, 0.008 * k, 0.0028, rows=2, where=t.co[:, 2] > hip), WHITE, FIRST)
        fr = t.co[(np.abs(t.co[:, 0]) < 0.03) & (t.co[:, 1] < 0)]
        y0, z0 = fr[:, 1].min() - 0.004, band(np.array([[0, -0.1, 0]]))[0] - 0.012
        for g in (1, -1):
            L.add(form.tube([(0.003 * g, y0, z0), (0.022 * g, y0 - 0.006, z0 + 0.006), (0.03 * g, y0 - 0.003, z0 - 0.008), (0.004 * g, y0 - 0.004, z0 - 0.002)], 0.0026, 5), WHITE, FIRST, bone="Hips")
            L.add(form.tube([(0.003 * g, y0 - 0.002, z0), (0.012 * g, y0 - 0.005, z0 - 0.03), (0.017 * g, y0 - 0.002, z0 - 0.062)], 0.0026, 5), WHITE, FIRST, bone="Hips")
    waist = w.co[(np.abs(w.co[:, 2] - (hip + 0.19 * k)) < 0.03) & (w.weight(*ARMS) < 0.1)]
    mid = (waist[:, 1].min() + waist[:, 1].max()) / 2
    ring, faces, at = form.rubber_ring((0, mid - 0.01, hip + 0.185 * k), 0.235 * k, 0.083 * k, 28 if fine else 14, 11 if fine else 7, tip=0.12)
    hangs = {"Hips": 0.5, "Spine": 0.5}
    L.add((ring, faces), [ACC if int(a / (2 * math.pi) * 8 + 0.5) % 2 == 0 else FRAME for a in at], FIRST, bone=hangs)
    q = 2.15  # over its left side, towards the back
    o = np.array([math.sin(q), -math.cos(q), 0.0])
    L.strand(BVHTree.FromPolygons([tuple(p) for p in ring], faces), np.array([0, mid - 0.01, hip + 0.185 * k]) + o * 0.235 * k + [0, 0, 0.235 * k * math.cos(q) * math.sin(0.12)], (0, 0, 1), o, (-1.1, 1.75), 0.034, FIRST, 4, bone=hangs, reach=0.2, down=0.11)
    L.strand(w.tree(), (-0.115 * k, 0.0, T["Chest"][2] + 0.07 * k), (0, 0, 1), (0.12, -1, 0), (-0.95, 1.15), 0.03, SECOND, 2)
    p = np.array(pipe[5])
    L.laid([p + np.array([0.013 - 0.004 * n, 0.004 * math.sin(n * 1.3), 0.012 - 0.03 * n]) for n in range(6 if fine else 4)], [(1, 0.2, 0.1)] * (6 if fine else 4), 0.022, SECOND, 9, "Head", leaves=4)
    neck_, beak, eyes = form.duck((0, mid - 0.01 - 0.235 * k - 0.03, hip + 0.185 * k + 0.04), 1.18 * k, fine)
    L.add(neck_, ACC, FIRST, bone=hangs)
    L.add(beak, LEATHER, FIRST, bone=hangs)
    L.add(eyes, DARK, FIRST, bone=hangs)


# ---- The round one: a holiday shirt, shorts, and socks in the sandals; a bathrobe, slippers and a sun hat.
def fathers(L):
    s, T, k, fine, head = L.s, L.T, L.k, L.fine, L.head
    c = L.got["cloth"]
    hip = T["UpperLegL"][2]
    net = cloth_net.Net(L.pack, "male_casualsuit01")
    piece = np.array(cloth_net.pieces(net, c["uv"]))
    places, _ = cloth_net.placed(net, c["uv"])
    of = {id(u): p for u, p in zip(c["uv"], places)}
    uv = lambda u: of[id(u)]
    HEM, SHORT, CUFF = 0.86, 0.66, 1.72  # how far down a thigh the shorts come, down an arm the shirt's sleeves and the robe's
    sock = {"L": 0.262 * k, "R": 0.165 * k}  # one has slid down
    robe = 0.27 * k
    leg = lambda s, line: np.where(s.weight(*LEG) > 0.02, line, -0.2)
    # (Of a robe with few points a calf would come through: there the legs begin just above its hem, and it is shut inside lower down.)
    lines = {"robe": lambda s: leg(s, s.co[:, 2] - (robe + (0.08 if fine else 0.035) * k)), "shorts": lambda s: leg(s, (HEM - 0.16 - L.down(s.co)) * 0.36 * k),
             "sock": lambda s: leg(s, np.where(s.co[:, 0] > 0, sock["L"], sock["R"]) - 0.03 * k - s.co[:, 2]), "short": lambda s: L.arms(s, lambda t: (SHORT - 0.22 - t) * 0.25 * k),
             "cuff": lambda s: L.arms(s, lambda t: (CUFF - t) * 0.22 * k)}
    # Skin: the head, the neck and what a collar leaves of the chest; the hands; the arms below the short sleeves; the legs.
    L.lighten(2050 if fine else 560, 2550 if fine else 560, 520 if fine else 110)
    s = L.s
    for name, line in lines.items():
        s = split(s, line(s), name)
    L.s = s
    legs, arms, neck = s.weight(*LEG), s.weight(*ARMS), T["Neck"][2]

    def give(n, sort):
        f, on = s.faces[n], {a: s.marks[a][n] for a in lines}
        m = s.co[f].mean(0)
        if sort in ("left", "right"):
            return SKIN, HANDS, BOTH
        if sort == "head":
            return SKIN, picture(FACE_M), BOTH
        if min(legs[f]) > 0.5:
            one, two = on["shorts"] and on["sock"], on["robe"]
        elif min(arms[f]) > 0.5:
            one, two = on["short"], on["cuff"]
        else:  # the chest's part is what a robe leaves bare
            one = two = m[2] > neck - 0.03 * k
            two = two or m[1] < T["Neck"][1] and m[2] > closed(T, k) - 0.03 * k and abs(m[0]) < opening(T, k, m[2]) + 0.035 * k
            one = one or m[1] < T["Neck"][1] and m[2] > neck - 0.09 * k and abs(m[0]) < 0.05 * k
        return (SKIN, picture(SKIN_M), BOTH if one and two else FIRST if one else SECOND) if one or two else None
    L.skin(give)
    # The shirt, open at the neck, with short wide sleeves; from the belly on it hangs straight down over the shorts.
    one = L.upper(np.flatnonzero(np.isin(piece, (0, 1, 4, 5))), uv, 0.004, (0.0, SHORT), 0.3)
    trunk = np.zeros(len(one.co), bool)
    for f, p in zip(one.faces, piece[np.isin(piece, (0, 1, 4, 5))]):
        trunk[f] |= p == 1
    hang(one, hip - 0.045 * k, trunk, (0, T["Hips"][1]))
    cut = lambda s: L.arms(s, lambda t: (t - SHORT) * 0.25 * k, 0.35)
    one = form.roughly(one, cut)
    one = thin(one, {"body": 1800 if fine else 400}, 0.35 + 0.65 * smooth(0.0, 0.03, np.abs(cut(one))) * np.where(one.co[:, 2] < neck - 0.05 * k, 1, 0.25))
    one = split(one, cut(one), "in")
    one = packed(one.of(n for n, a in enumerate(one.marks["in"]) if a))
    L.add(one, TOP, FIRST, picture(PRINT, 0))
    if fine:
        L.add(rolled(one, None, 0.012, 0.0014, rows=2, where=one.co[:, 2] < neck - 0.08 * k), TOP, FIRST)
    L.shorts(np.flatnonzero(np.isin(piece, (2, 3))), lambda P: hip + 0.06 * k + 0 * P[:, 0], HEM, (0.36, 0.12, 0.3), 640 if fine else 200, uv, BOTTOM, 0, FIRST)
    # Socks in sandals.
    for g in "LR":
        x = 1 if g == "L" else -1
        soc = form.round_a_foot(L.foot(g), T, g, sock[g], 0.0045, 14 if fine else 7, fine)
        at = [sock[g] - z * k for z in (0.02, 0.032, 0.042, 0.054)]
        for z in at if fine else ():
            soc = split(soc, soc.co[:, 2] - z, f"at{z}", 0.1)
        striped = lambda z: at[1] < z < at[0] or at[3] < z < at[2]
        L.add(soc, [ACC2 if fine and striped(soc.co[f][:, 2].mean()) else LEGS for f in soc.faces], FIRST, KNIT, [[(a / 0.033, b / 0.033 / 1.125) for a, b in q] for q in soc.uv])
        if fine:
            L.add(rolled(soc, None, 0.009, 0.0035, rows=2), LEGS, FIRST)
        L.add(form.sole(soc.co[soc.co[:, 2] < 0.04], 0.006, 0.0, 0.016, 18 if fine else 10), SHOES, FIRST, bone="Foot" + g)
        tree, toe = soc.tree(), T["Toe" + g]
        for y, wide, lean in ((toe[1] + 0.004, 0.036, 0.15), (toe[1] + 0.055, 0.034, 0.5)):
            L.add(form.over_the_foot(tree, y, 0.2, wide, 0.0034, lean, 10 if fine else 6, x0=toe[0] - x * 0.006, twist=-0.01 * x), LEATHER, FIRST, bone="Foot" + g)
            hit = tree.ray_cast(Vector((toe[0] + x * 0.12, y - 0.004, 0.045)), Vector((-x, 0, 0)), 0.2)
            if fine and hit[0] is not None:
                L.add(form.ball(np.array(hit[0][:]) + (x * 0.005, 0, 0.002), (0.003, 0.009, 0.008), 6, 4), METAL, FIRST, bone="Foot" + g)
    bathrobe(L, piece, uv, robe)
    # Its slippers and the hat.
    for g in "LR":
        slip = form.round_a_foot(L.foot(g), T, g, 0, 0.0095, 14 if fine else 7, fine, front=0.015 * k)
        L.add(slip, SHOES, SECOND, uv=L.none(slip))
        if fine:
            L.add(rolled(slip, None, 0.016, 0.0065, where=slip.co[:, 2] > 0.008), WHITE, SECOND)
        foot = L.foot(g)
        L.add(form.sole(np.concatenate([slip.co[slip.co[:, 2] < 0.04], foot.co[foot.co[:, 2] < 0.03]]), 0.003, 0.0, 0.014, 18 if fine else 10), WHITE, SECOND, bone="Foot" + g)
    (co, faces), ribbon = form.hat(head, 30 if fine else 14, tilt=-0.24, fine=fine)
    L.add((co, faces), FRAME, SECOND, bone="Head", like=KNIT, uv=woven(co, faces, head.c))
    L.add(ribbon, ACC, SECOND, bone="Head")
    # A strand of seaweed on either, and a crab on the hat.
    L.strand(one.tree(), (-0.125 * k, 0.0, T["Chest"][2] + 0.02 * k), (0, 0, 1), (0.1, -1, 0), (-0.8, 1.3), 0.034, FIRST, 7)
    brim, above = BVHTree.FromPolygons([tuple(p) for p in co], faces), head.top + 0.3
    q = np.array([-0.86, -0.5, 0])
    P = [L.on(brim, (q[0] * r, head.c[1] + q[1] * r, above), (0, 0, -1)) for r in np.linspace(0.125, 0.2, 5 if fine else 3)]
    L.laid([p + n * 0.003 for p, n in P] + [P[-1][0] + q * 0.018], [n for _, n in P] + [unit(q + [0, 0, 0.5])], 0.03, SECOND, 12, "Head", 0.1)
    at, up = L.on(brim, (0.135, head.c[1] - 0.095, above), (0, 0, -1))
    L.crab(at, up, (0.75, -1, 0), 0.05, SECOND, "Head")


def closed(T, k):
    """How high up the robe is crossed over."""
    return T["Spine"][2] + 0.125 * k


def opening(T, k, z):
    """How far from the middle the robe's edges lie at a height."""
    return 0.078 * k * smooth(closed(T, k), T["Neck"][2] + 0.035 * k, z) ** 0.8


def woven(co, faces, c):
    """The places of a straw hat's stitches: round the crown's side, and in rings on its brim and its top."""
    out = []
    for f in faces:
        P = co[f] - c
        side = abs(unit(np.cross(P[1] - P[0], P[2] - P[0]))[2]) < 0.6
        a = np.arctan2(P[:, 0], -P[:, 1])
        a = np.where(a < a.max() - math.pi, a + 2 * math.pi, a)
        r = np.hypot(P[:, 0], P[:, 1])
        r = np.where(r < 1e-4, r.max(), r) if side else r
        out.append([(float(q * 0.11 * 16), float(z * 16)) for q, z in zip(a, P[:, 2] if side else r)])
    return out


def hang(s, to, which, c):
    """A garment's lower part hangs straight down from where the body is widest, to the height `to`."""
    P = s.co
    a = np.arctan2(P[:, 0] - c[0], -(P[:, 1] - c[1]))
    r = np.hypot(P[:, 0] - c[0], P[:, 1] - c[1])
    z = P[:, 2]
    low = z[which].min()
    wide = np.zeros(48)
    n = ((a / (2 * math.pi)) * 48).astype(int) % 48
    for i in np.flatnonzero(which):
        wide[n[i]] = max(wide[n[i]], r[i])
    top = max(z[i] for i in np.flatnonzero(which) if r[i] > 0.985 * wide[n[i]])
    wide = (np.roll(wide, 1) + 2 * wide + np.roll(wide, -1)) / 4
    belly = {b: np.mean([z[i] for i in np.flatnonzero(which & (n == b)) if r[i] > 0.985 * wide[b]] or [top]) for b in range(48)}
    for i in np.flatnonzero(which):
        t = smooth(belly[n[i]], belly[n[i]] - 0.05, z[i])
        q = r[i] + (max(r[i], wide[n[i]] * 0.985) - r[i]) * t
        P[i, :2] = c + (P[i, :2] - c) * q / max(1e-6, r[i])
        P[i, 2] = z[i] - (low - to) * float(smooth(belly[n[i]], low, z[i])) ** 1.2


def bathrobe(L, piece, uv, hem):
    """The robe: the shirt's shoulders and sleeves, wider and softer, a skirt of its own from the waist down, a shawl collar, the belt."""
    T, k, fine = L.T, L.k, L.fine
    hip, neck = T["UpperLegL"][2], T["Neck"]
    waist = T["Spine"][2] - 0.035 * k
    c = np.array([0, T["Hips"][1] - 0.01])
    many, rows = (32, 9) if fine else (14, 5)
    a = np.arange(many) * 2 * math.pi / many
    way = np.stack([np.sin(a), -np.cos(a)], 1)
    body = L.whole.co[L.whole.weight(*ARMS) < 0.1]

    def round_(P, more):
        """How far out a cloth round these points hangs, in each of the ways, with so much room."""
        turn = np.arange(120) * 2 * math.pi / 120
        dirs = np.stack([np.sin(turn), -np.cos(turn)], 1)
        far = ((P[:, :2] - c) @ dirs.T).max(0) + more
        return np.min(np.where(way @ dirs.T > 0.05, far[None] / np.maximum(0.05, way @ dirs.T), 9), 1)
    # The skirt: rings round what is in it, from under the belt to the hem, with folds that open downward.
    rings, wide = [], None
    for n, z in enumerate(np.linspace(waist + 0.02, hem, rows)):
        t = n / (rows - 1)
        r = round_(body[np.abs(body[:, 2] - z) < 0.03], (0.02 + 0.04 * t) * k)
        wide = r if wide is None else np.maximum(r, wide * (0.985 if z > hip else 1.0))
        rings.append(np.column_stack([c + way * (wide * (1 + 0.03 * t * np.sin(a * 7 + 0.7) + 0.02 * t * np.sin(a * 3)))[:, None], np.full(many, z)]))
    co = np.concatenate(rings)
    faces = form.outward(co, form.grid(rows, many, True), lambda p: np.array([*c, p[2]]))

    def knit(s):
        """The terry's loops: round the body, and round each sleeve; a whole number of repeats, so that it closes behind."""
        def round_(P, far, along, many):
            return np.stack([np.arctan2(far[0], far[1]) / (2 * math.pi) * many, along * 16], 1), many
        P, arm = s.co, s.weight(*ARMS)
        of = {"": round_(P, (P[:, 0] - c[0], c[1] - P[:, 1]), P[:, 2], round(0.21 * k * 2 * math.pi * 16))}
        for g in "LR":
            a_, b_ = T["UpperArm" + g], T["Hand" + g]
            axis = unit(b_ - a_)
            u = unit(np.cross(axis, (0, 1.0, 0)))
            of[g] = round_(P, ((P - a_) @ np.cross(axis, u), (P - a_) @ u), (P - a_) @ axis, round(0.085 * k * 2 * math.pi * 16))
        out = []
        for f in s.faces:
            at, many = of[("L" if P[f][:, 0].mean() > 0 else "R") if arm[f].mean() > 0.6 else ""]
            q = at[f].copy()
            q[:, 0] += np.where(q[:, 0] < q[:, 0].max() - many / 2, many, 0)
            out.append([tuple(map(float, x)) for x in q])
        return out
    skirt = Skin(co, [{"Hips": 0.6, "Spine": 0.4} if p[2] > hip + 0.08 else {"Hips": 1.0} for p in co], faces, [[(0, 0)] * 4 for _ in faces])
    L.hung(skirt, 0.95)
    L.add(skirt, BOTTOM, SECOND, KNIT, knit(skirt))
    mid = np.array([*c, 0])
    in_, shut = (0.05 * k, 0.09 * k) if fine else (0.015 * k, 0.04 * k)
    inner = np.concatenate([co[-many:], (co[-many:] - mid) * [0.93, 0.93, 1] + mid + [0, 0, in_], (co[-many:] - mid) * [0.001, 0.001, 1] + mid + [0, 0, shut]])
    whole = {b: sum(w.get(b, 0) for w in skirt.w[-many:]) / many for b in {b for w in skirt.w[-many:] for b in w}}
    L.add((inner, [dict(w) for w in skirt.w[-many:]] * 2 + [dict(whole) for _ in range(many)], form.grid(3, many, True)), [BOTTOM if n < many else DARK for n in range(2 * many)], SECOND)  # shut inside: nothing to see from below
    # The rest, open in front down to where it is crossed over and all round the neck.
    low = closed(T, k)

    def vee(s):
        P = s.co
        front = np.where((P[:, 1] < neck[1] - 0.012 * k) & (P[:, 2] > low - 0.05 * k), opening(T, k, P[:, 2]) - np.abs(P[:, 0]) - 0.0004, -0.2)
        ring = (1 - np.hypot(P[:, 0] / (0.088 * k), (P[:, 1] - neck[1] - 0.004 * k) / (0.088 * k))) * 0.088 * k
        return np.where(s.weight(*ARMS) < 0.3, np.maximum(front, np.where(P[:, 2] > neck[2] - 0.13 * k, ring, -0.2)), -0.2)
    cuff = lambda s: L.arms(s, lambda t: (t - 1.93) * 0.22 * k, 0.35)
    belt_ = lambda s: np.where(s.weight(*ARMS) < 0.3, waist - s.co[:, 2], -0.2)
    top = L.upper(np.flatnonzero(np.isin(piece, (1, 4, 5))), uv, 0.013, (0.3, 2.0), 0.42)
    rim = top.rim()
    ironed(top, np.where([i in rim for i in range(len(top.co))], 0.0, 0.8), 25)
    d = top.co[:, :2] - c
    r, at = np.linalg.norm(d, axis=1), np.arctan2(d[:, 0], -d[:, 1])
    girth = np.interp(at, np.concatenate([a - 2 * math.pi, a, a + 2 * math.pi]), np.tile(np.linalg.norm(rings[0][:, :2] - c, axis=1), 3))
    draw = (1 - smooth(waist + 0.03 * k, waist + 0.12 * k, top.co[:, 2])) * (top.weight(*ARMS) < 0.3)  # drawn in by the belt
    top.co[:, :2] = c + d * (1 + draw * (girth / np.maximum(1e-6, r) - 1))[:, None]
    top = form.roughly(top, vee, cuff, belt_)
    top = thin(top, {"body": 1200 if fine else 300}, 0.4 + 0.5 * smooth(0.0, 0.03, np.min([np.abs(q(top)) for q in (vee, cuff, belt_)], 0)))
    for q, name in ((vee, "vee"), (cuff, "cuff"), (belt_, "belt")):
        top = split(top, q(top), name)
    top = packed(top.of(n for n, on in enumerate(zip(*(top.marks[q] for q in ("vee", "cuff", "belt")))) if all(on)))
    L.add(top, BOTTOM, SECOND, KNIT, knit(top))
    if fine:
        L.add(rolled(top, None, 0.045 * k, 0.006, where=top.weight("LowerArmL", "LowerArmR", "HandL", "HandR") > 0.5), WHITE, SECOND)
    robe = BVHTree.FromPolygons([tuple(p) for p in np.concatenate([top.co, co])], top.faces + [[len(top.co) + i for i in f] for f in faces])

    def before(x, z):
        """The robe's front there, and the way it looks."""
        hit = robe.ray_cast(Vector((x, -1, z)), Vector((0, 1, 0)), 1.4)
        n_ = np.array(hit[1][:]) if hit[0] is not None else np.array([0, -1.0, 0])
        return (np.array(hit[0][:]) if hit[0] is not None else np.array([x, -0.2, z])), n_ * (-1 if n_[1] > 0 else 1)
    if fine:  # its left edge lies over the right one
        edge = [before(0.02 - 0.012 * t, waist + (hem - waist) * t + 0.003) for t in np.linspace(0.06, 1, 9)]
        band = form.strap([p for p, _ in edge], [n for _, n in edge], 0.035 * k, 0.005)
        part = Skin(band[0], [{"Hips": 1.0} for _ in band[0]], band[1], [[(0, 0)] * 4] * len(band[1]))
        L.hung(part, 0.95)
        L.add(part, BOTTOM, SECOND, KNIT, knit(part))
    # The shawl collar: a wide band along the opening's edge, round the neck and down to the belt, the left side over the right.
    WIDE = 0.064 * k
    ids = form.traced(top, neck + np.array([0, 0.092 * k, 0]))
    line = form.spaced(top.co[ids], 27 if fine else 13, True)
    if line[1][0] < 0:
        line = line[::-1]  # up along its left (x above 0) first
    tree, trunk = top.tree(), top.co[top.weight(*ARMS) < 0.3]
    P, N = [], []
    for n, p in enumerate(line[1:-1]):
        n += 1
        along = unit(line[n + 1] - line[n - 1])
        at_, m, _, _ = tree.find_nearest(Vector(p))
        m = np.array(m[:])
        m = m if m @ (p - np.array([0, neck[1] + 0.02, neck[2] - 0.12 * k])) > 0 else -m
        away = unit(np.cross(along, m))
        away = away if away @ ((p - np.array([0, neck[1], p[2]])) * [1, 1 if p[2] > neck[2] - 0.06 * k else 0, 1]) > 0 else -away
        q = p + away * WIDE * 0.4
        hit = tree.find_nearest(Vector(q))
        up = smooth(neck[2] - 0.06 * k, neck[2] + 0.02 * k, p[2]) * smooth(-0.05 * k, 0.03 * k, p[1] - neck[1])  # behind the neck it stands up a little
        P.append(np.array(hit[0][:]) + m * 0.003 + np.array([0, 0, 0.011 * k]) * up)
        N.append(unit(m + unit((p - [0, neck[1], p[2]]) * [1, 1, 0]) * 0.8 * up))
    P, N = np.array(P), np.array(N)
    for _ in range(2):
        P[1:-1] = (P[:-2] + 2 * P[1:-1] + P[2:]) / 4
        N[1:-1] = unit(N[:-2] + 2 * N[1:-1] + N[2:])
    down = [before(x * k, waist + (low - waist) * t) for x, t in ((-0.034, 0.0), (-0.014, 0.45))]
    under = before(-0.012 * k, low - 0.02 * k)
    P = np.concatenate([[p + n_ * 0.009 for p, n_ in down], P, [under[0] + under[1] * 0.002]])
    N = np.concatenate([[n_ for _, n_ in down], N, [under[1]]])
    P[2:5] += N[2:5] * 0.004
    P[2:-1], N[2:-1] = form.laid_on(P[2:-1], N[2:-1], tree, WIDE, 0.001)
    coll = form.strap(P, N, WIDE, 0.011)
    coll = Skin(coll[0], form.of_nearest(top, coll[0], tree), coll[1], [[(0, 0)] * 4] * len(coll[1]))
    L.add(coll, WHITE, SECOND, KNIT, knit(coll))
    # The belt, its knot and its two ends.
    r = np.linalg.norm(rings[0][:, :2] - c, axis=1)
    for _ in range(4):  # drawn tight: no corner in it
        r = np.maximum(r, 0.5 * r + 0.25 * (np.roll(r, 1) + np.roll(r, -1)))
    ring = np.column_stack([c + way * (r + 0.011)[:, None], np.full(many, waist + 0.004)])
    out = np.column_stack([way, 0 * a])
    belt = {"Hips": 0.4, "Spine": 0.6}
    L.add(form.strap(np.concatenate([ring, ring[:1]]), np.concatenate([out, out[:1]]), 0.046 * k, 0.007), WHITE, SECOND, bone=belt)
    if fine:
        at = ring[0] + np.array([0.02, -0.014, 0])
        L.add(form.ball(at, np.array((0.026, 0.017, 0.022)) * k, 8, 5), WHITE, SECOND, bone=belt)
        for g, far in ((1, 0.21), (-1, 0.27)):
            pts = [at + (0.008 * g, -0.004, -0.01)]
            for q in (0.35, 0.7, 1.0):
                p, _ = before(at[0] + 0.036 * g * q, waist - far * q * k)
                pts.append(p + (0, -0.008, 0))
            end = form.strap(pts, [(0, -1, 0.1)] * 4, 0.034 * k, 0.006)
            part = Skin(end[0], [{"Hips": 1.0} for _ in end[0]], end[1], [[(0, 0)] * 4] * len(end[1]))
            L.hung(part, 0.55)
            L.add(part, WHITE, SECOND)


# ---- The big one: a lifeguard in shorts and a vest, with a cap, a whistle and the rescue can on its back.
def lifeguard(L):
    s, T, k, fine, head = L.s, L.T, L.k, L.fine, L.head
    hip, neck = T["UpperLegL"][2], T["Neck"]
    HEM = 0.62
    c = L.got["cloth"]
    high = np.array([sum(v for _, v in u) / len(u) > 0.58 for u in c["uv"]])
    vest = L.upper(np.flatnonzero(high), L.kit, 0.004 * k)
    # Its armholes: from the shoulder's middle down, round under the arm a hand below the armpit.
    up = T["UpperArmL"][2]
    line = ((0.32, -0.176), (0.235, -0.174), (0.206, -0.163), (0.184, -0.141), (0.167, -0.108), (0.154, -0.06), (0.147, 0.0), (0.148, 0.062), (0.148, 0.4), (0, 0.4))
    kept = both_sides([(0, up - 3), (3, up - 3), (3, up - 0.176 * k)] + [(x * k, up + z * k) for x, z in line])
    hole = lambda s: np.maximum(outside(s.co[:, [0, 2]], kept), (s.weight(*ARMS) - 0.5) * 0.2)
    trunk = vest.weight(*ARMS) < 0.4
    hang(vest, hip - 0.05 * k, trunk, (0, T["Hips"][1]))
    level = lambda s: np.where(s.weight(*ARMS) < 0.4, hip - 0.022 * k + 0.012 * k * np.sin(2.3 * np.arctan2(s.co[:, 0], -s.co[:, 1]) + 0.8) - s.co[:, 2], -0.2)
    vest = form.roughly(vest, hole, level)
    vest = thin(vest, {"body": 2500 if fine else 560}, 0.35 + 0.65 * smooth(0.0, 0.05, np.minimum(np.abs(hole(vest)), np.abs(level(vest)))))
    vest = split(vest, hole(vest), "in")
    vest = split(vest, level(vest), "over")
    vest = form.largest(packed(vest.of(n for n, (a_, b_) in enumerate(zip(vest.marks["in"], vest.marks["over"])) if a_ and b_)))
    # At the hips it stands off the shorts a little, and goes where they go.
    near = smooth(hip + 0.17 * k, hip + 0.03 * k, vest.co[:, 2]) * (vest.weight(*ARMS) < 0.4)
    goes = form.of_nearest(L.whole, vest.co, L.whole.tree())
    for i in np.flatnonzero(near > 0):
        q = float(near[i]) * 0.85
        vest.w[i] = {b: vest.w[i].get(b, 0) * (1 - q) + goes[i].get(b, 0) * q for b in {*vest.w[i], *goes[i]}}
    vest.co[:, :2] += unit(vest.co[:, :2] - [0, T["Hips"][1]]) * near[:, None] * 0.009 * k
    cloth = vest.tree()
    e = head.eye
    zinc = lambda s: np.where((s.co[:, 1] < head.front + 0.05 * k) & (s.weight("Head") > 0.6), np.hypot(s.co[:, 0] / 0.021, (s.co[:, 2] - e[2] + 0.034 * k) / (0.03 * k)) - 1, 1.0) * 0.02 * k
    L.lighten(5000 if fine else 1250, 3300 if fine else 640, 620 if fine else 120, (zinc,))
    s = split(L.s, np.where(L.s.weight(*LEG) > 0.02, (HEM - 0.13 - L.down(L.s.co)) * 0.46 * k, -0.2), "shorts")
    s = L.s = split(s, zinc(s), "zinc")
    legs, arms, n_ = s.weight(*LEG), s.weight(*ARMS), s.normals()

    def hid(f):
        m, d = s.co[f].mean(0), unit(n_[f].sum(0))
        return all(cloth.ray_cast(Vector(p - d * 0.004), Vector(d), 0.12 * k)[0] is not None for p in [m, *s.co[f]])
    gone = []
    for f, sort, below in zip(s.faces, s.marks["sort"], s.marks["shorts"]):
        leg = min(legs[f]) > 0.5
        gone.append(sort == "body" and (leg and not below or not leg and (max(arms[f]) < 0.3 and s.co[f][:, 2].max() < T["Spine"][2] or hid(f))))
    open_ = {i for f, g in zip(s.faces, gone) if not g for i in f}
    gone = [g and not (s.co[f][:, 2].min() > T["Spine"][2] and any(i in open_ for i in f)) for f, g in zip(s.faces, gone)]  # a row stays under the edges

    def give(n, sort):
        if gone[n]:
            return None
        if s.marks["zinc"][n]:
            return WHITE, PLAIN, BOTH
        return SKIN, HANDS if sort in ("left", "right") else picture(FACE_M if sort == "head" else SKIN_M), BOTH
    L.skin(give)
    L.add(vest, TOP, BOTH, CLOTH)
    if fine:
        L.add(rolled(vest, None, 0.016 * k, 0.004, rows=2, where=vest.co[:, 2] > T["Chest"][2] - 0.1), BOTTOM, BOTH)
    L.shorts(np.flatnonzero(~high), lambda P: hip + 0.07 * k + 0 * P[:, 0], HEM, (0.36, 0.12, 0.32), 1300 if fine else 320, L.kit, BOTTOM, CLOTH, BOTH, 0.016, soft=30)
    (co, f), peak, button = form.peaked_cap(head, 26 if fine else 14, 7 if fine else 5, fine)
    L.add((co, f), BOTTOM, BOTH, HATTED, bone="Head")
    L.add(peak, BOTTOM, BOTH, bone="Head")
    if fine:
        L.add(button, TOP, BOTH, bone="Head")
    # The whistle on its cord: round the neck, down to a point on the chest.
    held = L.whole.weight(*ARMS)
    trunk = L.whole.of(n for n, f in enumerate(L.whole.faces) if held[f].max() < 0.6)
    worn = form.trees(vest, trunk)
    low = np.array([0.012 * k, neck[2] - 0.235 * k])
    half = []
    for t in np.linspace(0, 1, 7 if fine else 4):
        x, z = low[0] + (0.068 * k - low[0]) * t ** 0.8, low[1] + (neck[2] + 0.02 * k - low[1]) * t
        hit = worn.ray_cast(Vector((x, -2, z)), Vector((0, 1, 0)), 4)
        half.append((np.array(hit[0][:]) + (0, -0.006 * k, 0)) if hit[0] is not None else np.array([x, neck[1] - 0.06 * k, z]))
    lean = (T["Head"] - neck) / (T["Head"][2] - neck[2])
    for q in np.linspace(1.5, math.pi, 5):
        z = neck[2] + (0.02 + 0.03 * smooth(1.2, math.pi, q)) * k
        o, d = neck + lean * (z - neck[2]), np.array([math.sin(q), -math.cos(q), 0.0])
        hit = worn.ray_cast(Vector(o + d * 0.2 * k), Vector(-d), 0.2 * k)
        half.append(np.array(hit[0][:]) + d * 0.006 * k if hit[0] is not None else o + d * 0.08 * k)
    if fine:
        cord = np.array(half + [p * [-1, 1, 1] for p in half[-2::-1]])
        cord[1:-1] = (cord[:-2] + 2 * cord[1:-1] + cord[2:]) / 4
        L.add(form.tube(cord, 0.0036 * k, 5, ends=False), DARK, BOTH, bone="Chest")
    L.add(form.ball(half[0] + np.array([-0.01, -0.01, -0.022]) * k, np.array((0.012, 0.02, 0.018)) * k, 8 if fine else 6, 5 if fine else 4), METAL, BOTH, bone="Chest")
    # The rescue can, slung across the back: its strap goes over one shoulder, across the chest and under the other arm.
    back = cloth.ray_cast(Vector((0.02, 1.5, T["Chest"][2])), Vector((0, -1, 0)), 3)[0].y
    can, turn = np.array([0.03 * k, back + 0.09 * k, T["Chest"][2] - 0.03 * k]), form.turned(y=0.62)
    body_, grips = form.buoy(can, 0.62 * k, 0.082 * k, turn, 12 if fine else 7, fine)
    L.add(body_, FRAME, BOTH, bone="Chest")
    for g in grips:
        L.add(g, WHITE, BOTH, bone="Chest")
    axis = turn @ np.array([0, 0, 1.0])
    o = np.array([0, (T["Chest"][1] + back) / 2 - 0.02 * k, T["Chest"][2] + 0.04 * k])
    turns = np.linspace(1.95, -1.5, 14 if fine else 8)
    D = np.sin(turns)[:, None] * unit(axis * [1, 0, 1]) + np.cos(turns)[:, None] * np.array([0, -1.0, 0])
    far = []
    for d in D:
        hit = worn.ray_cast(Vector(o + d * 0.6 * k), Vector(-d), 0.6 * k)
        far.append(0.6 * k - hit[3] if hit[0] is not None else 0.1 * k)
    line = o + D * (form.spanned(np.array(far), turns, 0.6 * k) + 0.005)[:, None]
    end, ways = can - axis * 0.2 * k + (0, -0.03 * k, 0), list(D)
    line = list(line)
    for t in np.arange(1, 10) / 10 if fine else (0.33, 0.66):  # level round the flank to the can's lower end
        q = turns[-1] - t * 1.0
        d, z = np.array([math.sin(q), -math.cos(q), 0.0]), line[len(D) - 1][2] * (1 - t) + end[2] * t
        c_ = np.array([0, o[1], z])
        hit = worn.ray_cast(Vector(c_ + d * 0.6 * k), Vector(-d), 0.6 * k)
        line.append((np.array(hit[0][:]) if hit[0] is not None else c_ + d * 0.15 * k) + d * 0.006)
        ways.append(d)
    line = np.concatenate([[can + axis * 0.27 * k + (0, -0.02 * k, 0)], line, [end]])
    ways = np.concatenate([[unit(D[0] + [0, 0.5, 0])], ways, [ways[-1]]])
    n = len(line) - 1  # its two ends hang from the can
    line[1:n], ways[1:n] = form.laid_on(line[1:n], ways[1:n], worn, 0.036 * k, 0.0035)
    co, faces = form.strap(line, ways, 0.036 * k, 0.004)
    goes = form.of_nearest(vest, line, cloth)  # with the vest it lies on
    goes[0] = goes[n] = {"Chest": 1.0}
    L.add(Skin(co, goes * 4, faces, [[(0.5, 0.5)] * 4] * len(faces)), WHITE, BOTH)
    # What the sea has left on it, and a crab that came along.
    if fine:  # a lifebuoy's sign on its breast
        o, r = np.array([-0.092 * k, 0, T["Chest"][2] + 0.11 * k]), 0.034 * k
        ring, around = [], 20
        for r_ in (r, r * 0.62):
            for q in np.arange(around) * 2 * math.pi / around:
                hit = cloth.ray_cast(Vector((o[0] + r_ * math.sin(q), -2, o[2] + r_ * math.cos(q))), Vector((0, 1, 0)), 4)
                ring.append(np.array(hit[0][:]) + (0, -0.0022 * k, 0))
        faces = form.outward(ring, form.grid(2, around, True), lambda p: p + np.array([0, 1.0, 0]))
        L.add((np.array(ring), faces), [BOTTOM if n % 5 == 0 else WHITE for n in range(around)], BOTH, bone="Chest")
        L.add(form.starfish(can + np.array([0.035, 0.078, -0.12]) * k, (0.4, 1.0, 0.1), 0.055 * k, 0.4), ACC, BOTH, bone="Chest")
    at, up = L.on(form.trees(vest, L.whole), (-0.172 * k, 0.01 * k, neck[2] + 0.4 * k), (0, 0, -1))
    L.crab(at, up, (-0.5, -1, 0), 0.075 * k, BOTH, "Chest")
    L.strand(worn, (0.15 * k, T["Chest"][1] + 0.0, T["Chest"][2] + 0.1 * k), (0, 0, 1), (0.1, -1, 0), (-0.9, 1.35), 0.034 * k, BOTH, 5, bone="Chest")


DRESS = {"overall": women, "shirt": men, "farmer": fathers, "big": lifeguard}


def figure(kind, base, pack, cut=True):
    """A kind's two meshes: (name, what the file says of it, `crowd.arrays`); and the two that Low draws."""
    got, T = person(kind, base, pack)
    sliders, _, _, (_, face), hair = PEOPLE[kind]
    out = []
    for fine in (1, 0):
        L = Look(kind, copy.deepcopy(got), T, fine, pack)
        DRESS[kind](L)
        worn = copy.deepcopy(L.F)
        for part, s, place in (("eyes", FIXED, "eye"), ("brows", HAIR, "brow"), ("lashes", DARK, "lash")):
            p = got[part]
            if part != "lashes" or fine:
                L.F.add(p["co"], p["w"], p["faces"], [skin_place(u, place) for u in p["uv"]], s, picture(face))
        o = crowd.build(kind + ("" if fine else "_mid"), L.F)
        name = f"zombie_{kind}" + ("" if fine else "_mid")
        out.append((name, dict(kind=kind, bones=BONES, joints=crowd.limbs(T)), crowd.arrays(o, shade(o, L.F), BONES)))
        print(f"  {name}: {crowd.tris(o)} triangles without hair")
    where = dict(marks=crowd.marks(got["body"]), woman=sliders["gender"] < 0.5, joints=[(T[b].x, T[b].z, -T[b].y) for b in ("Neck", "Head")])
    for ob in list(bpy.data.objects):
        bpy.data.objects.remove(ob, do_unlink=True)
    strands = np.zeros((0, 3))
    if cut:
        out, strands = haired(hair, out, where, usual())
    e = got["eyes"]
    worn.add(e["co"], e["w"], e["faces"], [skin_place(u, "eye") for u in e["uv"]], FIXED, picture(face))
    low = light(kind, L, worn, strands, out[1][1])
    for _, _, mesh, *_ in out + low:
        mesh[3][mesh[3][:, 1] == HATTED, 1] = PLAIN
    return out, low


# How many triangles Low draws of each, near by and further off: no more than of the plain figures (web/public/models/zombies.glb).
LIGHT = {"overall": (3800, 1140), "shirt": (3790, 1160), "farmer": (3950, 1180), "big": (3950, 1150)}


def uncovered(F, inside):
    """No skin under the trunks once the body has large triangles: it is cut along their edges again, and what lies within is the suit's, which the man in
    the trunks hasn't on. `inside`: how far above the trunks' band a point lies and how far below their hems, in there both below 0. Some triangles go
    past both, so it is cut halfway first."""
    s = Skin(np.array([p[:] for p in F.co]), F.w, F.faces, F.uv, {"slot": F.slot, "layer": F.layer})
    for how, mark in ((lambda band, hems: band - hems, "half"), (np.maximum, "under")):
        body = {i for f, k in zip(s.faces, s.marks["layer"]) if (k + 2) // 64 - 1 in (SKIN_M, WET) for i in f}
        s = split(s, np.where([i in body for i in range(len(s.co))], how(*inside(s)), 1.0), mark)
    under = s.marks["under"]
    F.co, F.w, F.faces, F.uv = [Vector(p) for p in s.co], s.w, [list(f) for f in s.faces], s.uv
    F.slot = [TOP + 16 * SECOND if u else k for k, u in zip(s.marks["slot"], under)]
    F.layer = [picture(WET, CLOTH) if u else k for k, u in zip(s.marks["layer"], under)]


def light(kind, L, F, strands, extras):
    """What Low draws of a kind: the lighter shape without strands, brows and lashes, its hair one smooth piece; and one for far off."""
    if kind in CAPPED and len(strands):
        co, faces = form.hull(L.head, strands[:, [0, 2, 1]] * [1, -1, 1])
        F.add([Vector(p) for p in co], [{"Head": 1.0}] * len(co), faces, [[(0.5, 0.5)] * len(f) for f in faces], HAIR + 16 * FIRST, PLAIN)
    out, name = [], f"zombie_{kind}"
    for more, want in zip(("", "_mid"), LIGHT[kind]):
        o = crowd.build(kind + "_low" + more, F)
        if crowd.tris(o) > want:
            P = Skin([p[:] for p in F.co], F.w, [], [])
            keep = np.where(P.weight("Head") > 0.5, 0.75, 1.0)
            for line in getattr(L, "cover", ()):
                keep = np.minimum(keep, 0.4 + 0.6 * smooth(0.0, 0.03, np.abs(line(P))))
            few = want
            while True:
                each = iter(keep.tolist())
                thin = crowd.taken(crowd.lighter(o, "light", few, keep=lambda *_: next(each)))
                if hasattr(L, "under"):
                    uncovered(thin, L.under)
                over = sum(len(f) - 2 for f in thin.faces) - want
                if over <= 0:
                    break
                few -= over
            F = thin
            if hasattr(L, "cover"):  # its triangles are larger now: whose each is goes by where it lies
                P = Skin([p[:] for p in F.co], F.w, F.faces, F.uv)
                mid = Skin(P.middle(), [{b: sum(F.w[i].get(b, 0) for i in f) / len(f) for b in ARMS + ["Head"]} for f in F.faces], [], [])
                bikini, suit = (line(mid) for line in L.cover)
                for n in range(len(F.faces)):
                    if (F.layer[n] + 2) // 64 - 1 in (SKIN_W, BIKINI):
                        F.slot[n], F.layer[n] = (TOP + 16 * SUITED, picture(BIKINI, CLOTH)) if bikini[n] < 0 else (SKIN + 16 * (SUITED if suit[n] < 0 else BOTH), picture(SKIN_W))
            o = crowd.build(kind + "_light" + more, F)
        out.append((name + more, extras, crowd.arrays(o, shade(o, F), BONES)))
        print(f"  {name}{more} on Low: {crowd.tris(o)} triangles")
    for ob in list(bpy.data.objects):
        bpy.data.objects.remove(ob, do_unlink=True)
    return out


# The haircuts (tools/hair_cuts.py) know the villagers' pictures and what those wear over their hair. For them a face here says it
# in their words: skin is one of their skins, and of what isn't there while the hair is seen, a cap or a hood, they don't count the
# shade. (own picture, who): the skin; who: the group.
AS_SKIN = {(FACE_W, BOTH): 18, (FACE_M, BOTH): 18, (FACE_W, FIRST): 10, (FACE_M, FIRST): 10}
AS_GROUP = {BOTH: 0, FIRST: 10, SECOND: 4, SUITED: 11}


def haired(cut, two, where, most):
    """The two meshes with their hair, as `crowd.write` takes them, and where its strands run. What a hat covers of it that nobody ever takes off isn't there,
    and what comes out from under it lies flat; and where the second look has a cap over it all, that one has skin round the cap.
    `most`: the triangles a figure of this name may have; what its body leaves of them is hair."""
    ready, back, strands = [], {}, None
    for name, extras, mesh in two:
        kind = mesh[3].copy()
        for k in np.unique(kind, axis=0):
            fixed = k[0] in (FIXED, FIXED + 16)
            who, slot, own = (0, FIXED, 0) if fixed else (k[0] // 16, k[0] % 16, (k[1] + 2) // 64 - 1)
            to = (0, AS_SKIN[own, who]) if slot == SKIN and (own, who) in AS_SKIN else (slot + 16 * hair_cuts.HAT, PLAIN) if k[1] == HATTED else (slot if fixed else slot + 16 * AS_GROUP[who], k[1])
            back[to] = tuple(k)
            kind[(mesh[3] == k).all(1)] = to
        ready.append((name, extras, (*mesh[:3], kind, *mesh[4:])))
    out = []
    share = next(v for k, v in hair_cuts.SHARE.items() if k and issubclass(hair_cuts.CUTS[cut], k))
    for (name, extras, mesh), before, part in zip(ready, two, share):
        h = hair_cuts.grow(cut, mesh, extras["bones"], where, part, None, True)
        own = before[2]
        tri = own[7].reshape(-1, 3)
        lost = tri[h.drop & (own[3][tri[:, 0], 0] == SKIN)] if name.split("_")[1] in CAPPED else tri[:0]  # skin that has become hair
        body = int((~h.drop).sum()) + len(h.more["idx"]) // 3 + len(lost)
        flat = lambda r: (r[0] - hair_cuts.PRESS * max(0, r[6] - hair_cuts.GONE) * unit(r[0] - hair_cuts.MIDDLE), *r[1:6], 0)
        h.locks = [(*k, [flat(r) for r in rows]) for *k, rows in h.locks if any(r[6] != hair_cuts.GONE for r in rows)]
        if body + 2 * h.made > most[name]:
            raise SystemExit(f"{name}: {body} triangles without its hair and {h.made} locks: more than {most[name]}")
        print(f"  {name}: {body} triangles, {len(lost)} of them skin round a cap, and {h.slim(most[name] - body)} of hair")
        strands = h.frame.here(np.array([r[0] for *_, rows in h.locks for r in rows]).reshape(-1, 3))
        mesh, locks = h.packed()
        kind = np.array([back.get(tuple(k), tuple(k)) for k in mesh[3].astype(int)], np.int16)
        mesh = (*mesh[:3], kind, *mesh[4:])
        if len(lost):
            used, to = np.unique(lost, return_inverse=True)
            more = [a[used] for a in own[:7]]
            more[3] = more[3] + np.array([16 * SECOND, 0], more[3].dtype)
            mesh = (*(np.concatenate([a, b.astype(a.dtype)]) for a, b in zip(mesh[:7], more)), np.concatenate([mesh[7], (to.reshape(-1) + len(mesh[0])).astype(mesh[7].dtype)]))
        out.append((name, extras, mesh, locks))
    return out, strands  # the last one's


CAPPED = ("overall", "shirt")  # whose second look has a cap or a hood over all of its hair (web/src/world/beach.ts too)


def shade(o, F):
    """What of the sky each point sees past its own figure, once for each of the two looks: what both wear takes the lighter."""
    who = np.array([a // 16 - (a % 16 == 15) for a in F.slot])
    me = o.data
    both = [crowd.shade(o, {i for i, g in enumerate(who) if g == other}) for other in (SECOND, FIRST)]
    mine = np.zeros((len(me.vertices), 2), bool)
    for p in me.polygons:
        g = who[p.index]
        for v in p.vertices:
            mine[v] |= [g != SECOND, g != FIRST]
    a, b = both
    return np.where(mine.all(1), np.maximum(a, b), np.where(mine[:, 0], a, b))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--pack", default=os.path.join(HERE, ".bin", "mpfb_pack", "data"))
    ap.add_argument("--only", nargs="*")
    ap.add_argument("--bald", action="store_true", help="without the hair, to try something")
    ap.add_argument("--out", default=os.path.join(ROOT, "web/public/models"))
    a = ap.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])
    bpy.ops.wm.read_factory_settings(use_empty=True)
    kinds = crowd.horde()
    meshes = [figure(kind, kinds[kind], os.path.abspath(a.pack), not a.bald) for kind in a.only or PEOPLE]
    for n, name in enumerate(("crowd_beach.glb", "crowd_beach_low.glb")):
        path = os.path.join(a.out, name)
        crowd.write(path, [m for one in meshes for m in one[n]])
        print("WROTE %s %.0f KB" % (path, os.path.getsize(path) / 1024))


if __name__ == "__main__":
    main()
