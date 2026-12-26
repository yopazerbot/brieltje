"""The two who lead the dancing when the church has its party (web/src/world/churchParty.ts): the priest at the decks, and Jesus.

    blender -b -P tools/church_party.py -- [--pack tools/.bin/mpfb_pack/data] [--only priest] [--out web/public/models/church_party.glb]

Made as the villagers near the eye are (tools/crowd.py, whose person, fit, build and write it borrows): two people of MPFB with
photographed skins and eyes (MakeHuman system assets, CC0) and the players' haircuts (tools/hair_cuts.py), nobody's likeness,
on the skeleton of the villagers' man, so the recorded dances of tools/dances.py fit them. What they wear is made here:
- the priest: a black cassock with its row of buttons and a sash, a white collar, round spectacles, black shoes, and
  headphones with one cup on his ear and the other pushed back behind it;
- Jesus: a cream robe with wide sleeves and a cord, a brick red cloth over one shoulder, sandals, hair to the shoulders and a short beard.
Both robes hang from the waist on twelve strings of three bones each (`Robe<string>_<joint>`), and the wide sleeves on one bone
each: the page lets them swing (web/src/world/robe.ts). Two meshes each, near and further off (`_mid`), with the villagers'
pictures; and in <out>_low.glb a plain one of few triangles without pictures, for Low and phones.
"""
import argparse
import math
import os
import random
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import crowd  # noqa: E402
import hair_cuts  # noqa: E402
import shod  # noqa: E402
from crowd import SIDES, Mesh, smooth, tube  # noqa: E402
from face_life import MAW  # noqa: E402
from crowd_layout import CLOTH, FIXED, HAIR_AT, HANDS, PLAIN, SHOE_AT, SKIN_LAYER, hand_place, skin_place  # noqa: E402

# The colour slots of web/src/world/churchParty.ts (2, 5 and 6 are cloth to the crowd's shader, 2 with folds at the elbows).
SKIN, HAIR, TOP, LEGS, LEATHER, SKIRT, OVER, CUSHION, RIM, WHITE, DARK, METAL, CORD, PLASTIC, _, SOLE = range(16)
crowd.EVERY["priest"] = ("man", dict(crowd.M, age=0.74, muscle=0.42, weight=0.68, proportions=0.45), "mid_m", "jumper", "derby", "parted")
crowd.EVERY["jesus"] = ("man", dict(crowd.M, age=0.5, muscle=0.5, weight=0.42, proportions=0.7), "young_m", "jumper", "derby", "shoulder")
STRINGS, JOINTS = 12, 3  # of a robe: round it, and down each
AT = (0.10, 0.40, 0.70)  # where a string's joints are, of the way down from the waist to the hem
BONES = crowd.BONES + [f"Robe{k}_{j}" for k in range(STRINGS) for j in range(JOINTS)] + ["SleeveL", "SleeveR"]
NEAR, MID, FEW = 21000, 5200, 2600
MOST = 62000, 12000
# How far they laugh in the file already, of MakeHuman's own widest: the corners of the mouth, how open it is, and the brows of both.
GRIN = dict(priest=0.66, jesus=0.95)
OPEN = dict(priest=0.36, jesus=0.95)
GLAD = 0.5
rnd = random.Random(24)


class Shoulder(hair_cuts.Wavy):
    """Down to the shoulders in waves, parted in the middle, off the face: it lies on them and doesn't get into the cloth as he dances."""

    part, gathered, many, ragged, wave = 0.003, 0.55, 330, 0.03, (0.0075, 0.115)

    def front(self, s):
        return s[:, 2] + 0.008 * self.noise(s + 4, 0.03) > 0.092

    def end(self, p):
        # Just off the shoulders beside the neck, where a head that leans over would push it into them.
        side = hair_cuts.step(0.045, 0.095, abs(p[:, 0]))
        return p[:, 1] - (1.468 + 0.026 * side + 0.016 * self.noise(p * [1, 0, 1] + 5, 0.03))

    def clear(self, q, s, depth, live):
        super().clear(q, s, depth + 0.8, live)

    def lay(self, lines, depth, wide, cells, *a, tip=0.0, end=1.0, **k):
        # Each runs out in points. (The combed ones' picture goes on to its edge: they ended as if cut with one snip.)
        cells = np.where(cells >= hair_cuts.COMBED, hair_cuts.THICK + cells % 6, cells)
        super().lay(lines, depth, wide, cells, *a, tip=max(tip, 0.40), end=0.7, **k)


hair_cuts.CUTS["shoulder"] = Shoulder


def tree_of(*parts):
    co, faces = [], []
    for p in parts:
        n = len(co)
        co += [v[:] for v in p["co"]]
        faces += [[n + i for i in f] for f in p["faces"]]
    return BVHTree.FromPolygons(co, faces)


def quads(rows, m, closed=True):
    return [[i * m + s, (i + 1) * m + s, (i + 1) * m + (s + 1) % m, i * m + (s + 1) % m] for i in range(rows - 1) for s in range(m if closed else m - 1)]


def facing(co, faces, middle):
    """The faces turned so that they look away from `middle` (of a point)."""
    a, b, c = (co[i] for i in faces[len(faces) // 2][:3])
    return faces if (b - a).cross(c - a).dot(a - middle(a)) > 0 else [f[::-1] for f in faces]


class Figure:
    def __init__(self, look, pack, joints):
        self.look, self.pack, self.T, self.jesus = look, pack, joints, look == "jesus"
        self.F = Mesh()
        self.over = []  # what a belt goes over
        T = self.T
        self.got, S, tips = crowd.person(look, pack, whole=self.jesus)
        self.size = crowd.fit(self.got, S, tips, T, "man")
        self.hip = (T["UpperLegL"] + T["UpperLegR"]) / 2
        self.waist = T["Spine"].z + 0.055
        self.hem = 0.112 if self.jesus else 0.104  # over the instep: a toe comes out under it, not through it
        self.face()
        self.alive = crowd.face_of(look, self.got, pack, self.size, "man")
        self.glad()
        self.where = dict(marks=crowd.marks(self.got["body"]), woman=False, joints=[(T[b].x, T[b].z, -T[b].y) for b in ("Neck", "Head")])
        self.top()
        self.skin()
        self.skirt()
        (self.dressed_jesus if self.jesus else self.dressed_priest)()
        self.mouth()

    def add(self, co, w, faces, slot):
        self.F.add(co, w if isinstance(w, list) else [w] * len(co), faces, [[(0.5, 0.5)] * len(f) for f in faces], slot, PLAIN)

    def face(self):
        """Where the parts of the face are, and a kinder look than MakeHuman's default: the corners of the mouth up, fuller cheeks."""
        body, eyes = self.got["body"], [p for p in self.got["eyes"]["co"] if p.x > 0]
        head = [i for i, w in enumerate(body["w"]) if w.get("Head", 0) > 0.9]
        co = body["co"]
        self.ex, self.ez, self.ey = sum(p.x for p in eyes) / len(eyes), sum(p.z for p in eyes) / len(eyes), min(p.y for p in eyes)
        self.crown = max(co[i].z for i in head)
        k = self.k = (self.crown - self.ez) / 0.115
        self.cy = cy = (min(co[i].y for i in head) + max(co[i].y for i in head)) / 2
        front = [co[i] for i in head if abs(co[i].x) < 0.012 * k]
        self.nose = min((p for p in front if self.ez - 0.07 * k < p.z < self.ez), key=lambda p: p.y).copy()
        self.chin = min((p for p in front if p.y < cy - 0.03 * k), key=lambda p: p.z).copy()
        self.mz = mz = self.nose.z + (self.chin.z - self.nose.z) * 0.42
        for part in ("body", "brows"):
            for i, p in enumerate(self.got[part]["co"]):
                if self.got[part]["w"][i].get("Head", 0) < 0.5 or p.y > cy:
                    continue
                for s in (1, -1):
                    near = lambda x, z, r: math.exp(-(((p.x - s * x * k) / (r * k)) ** 2 + ((p.z - z) / (r * k)) ** 2))
                    if part == "body":
                        g = near(0.028, mz, 0.0115)  # the corners of the mouth up, out and back
                        p.z += 0.0062 * k * g
                        p.x += s * 0.0026 * k * g
                        p.y += 0.0015 * k * g
                        p.z -= 0.0012 * k * math.exp(-((p.x / (0.014 * k)) ** 2 + ((p.z - mz) / (0.010 * k)) ** 2)) / 2
                        g = near(0.040, self.ez - 0.034 * k, 0.017)  # the cheeks full and high, as they go up with a smile
                        p.y -= (0.0045 if self.jesus else 0.006) * k * g
                        p.z += 0.003 * k * g
                        p.z += 0.0013 * k * near(0.031, self.ez - 0.0085 * k, 0.008)  # and the lower lids with them
                    p.z += ((0.0068 if self.jesus else 0.0056) * near(0.012, self.ez + 0.022 * k, 0.013) + 0.0015 * near(0.034, self.ez + 0.026 * k, 0.014)) * k
        self.head = head

    def glad(self):
        """A party: he laughs, his mouth a little open, the brows up. The page goes on from there with the beat (`ways`: tools/face_life.py)."""
        self.still = [p.copy() for p in self.got["body"]["co"]]
        self.laugh = lambda way: GRIN[self.look] * way["smile"] + OPEN[self.look] * way["jaw"]
        for part, way in (("body", self.laugh(self.alive.ways) + GLAD * self.alive.ways["brow"]), ("brows", GLAD * self.alive.worn["brows"][1]["brow"])):
            for p, (x, y, z) in zip(self.got[part]["co"], way):
                p += Vector((x, -z, y))
        if not self.jesus:
            self.ease()

    def ease(self):
        """The folds from his nose down past his mouth softer than MakeHuman's laugh has them: hard ones read as a grimace."""
        b, k, near = self.got["body"], self.k, {}
        for i, p in enumerate(b["co"]):
            if b["w"][i].get("Head", 0) > 0.5 and p.y < self.cy:
                g = math.exp(-(((abs(p.x) - 0.034 * k) / (0.013 * k)) ** 2 + ((p.z - self.mz - 0.008 * k) / (0.024 * k)) ** 2))
                if g > 0.08:
                    near[i] = min(1.0, 1.3 * g)
        by = {i: set() for i in near}
        for f in b["faces"]:
            for i in f:
                if i in by:
                    by[i].update(j for j in f if j != i)
        for _ in range(4):
            to = {i: b["co"][i].lerp(sum((b["co"][j] for j in by[i]), Vector()) / len(by[i]), 0.6 * near[i]) for i in near}
            for i, p in to.items():
                b["co"][i] = p

    def mouth(self):
        """What shows between his lips: made between shut ones, and gone along with them."""
        co, faces, places = self.alive.inside()
        at, ways = self.alive.mouth
        way = self.laugh(dict(jaw=ways[:, :3], smile=ways[:, 3:]))
        self.alive.mouth = at + way, ways
        self.F.add([Vector(p) + Vector((x, -z, y)) for p, (x, y, z) in zip(co, way)], [{"Head": 1} for _ in co], faces, [[(0.5, v)] * 4 for v in places], MAW, PLAIN)

    def top(self):
        """What covers the trunk and the arms: MakeHuman's jumper let out to a robe's width, without its picture, down to the waist."""
        T, c = self.T, self.got["cloth"]
        uv = np.array([np.mean(u, 0) for u in c["uv"]])
        rule = CLOTH["jumper"][2](uv[:, 0], 1 - uv[:, 1], None)
        faces = [f for f, r in zip(c["faces"], rule) if r == crowd.TOP]
        self.trousers = [f for f, r in zip(c["faces"], rule) if r == crowd.BOTTOM]
        _, out = crowd.sides(c["co"], faces)
        ease = 0.014 if self.jesus else 0.004
        pts, ws = [p.copy() for p in c["co"]], [dict(w) for w in c["w"]]
        if self.jesus:  # his sleeves open wide: with points enough to be round
            faces, _ = crowd.refined(pts, ws, faces, [0] * len(faces), 0.024)
            _, out = crowd.sides(pts, faces)
        co = []
        for p, n, w in zip(pts, out, ws):
            arm = min(1, sum(x for b, x in w.items() if "Arm" in b))
            low = smooth((self.waist + 0.16 - p.z) / 0.16) * (1 - arm)
            q = p + n * (ease * (0.3 + 0.7 * smooth((T["UpperArmL"].z + 0.02 - p.z) / 0.16)) * smooth((T["Neck"].z + 0.01 - p.z) / 0.05) + (0.012 if self.jesus else 0.0) * low)
            if arm > 0:  # MakeHuman's sleeves are a jumper's: a narrower one, most of all over the shoulder
                s = "L" if p.x > 0 else "R"
                a, b = (T["UpperArm" + s], T["LowerArm" + s]) if w.get("UpperArm" + s, 0) >= w.get("LowerArm" + s, 0) else (T["LowerArm" + s], T["Hand" + s])
                axis = (b - a).normalized()
                on = a + axis * max(0.0, (q - a).dot(axis))
                cap = 1 - smooth((on - T["UpperArm" + s]).length / 0.16)
                q = q.lerp(on, arm * ((0.10 if self.jesus else 0.16) + 0.20 * cap))
                # It hangs from the bone's end: no round cap over it.
                most = abs(T["UpperArm" + s].x) + 0.040 + 0.10 * smooth((T["UpperArm" + s].z - 0.02 - q.z) / 0.22)
                q.x = max(-most, min(most, q.x))
            if low > 0 and not self.jesus:  # a cassock is cut to the waist, over whatever is in it
                q = p + n * 0.006
            co.append(q)
        if self.jesus:
            self.wide_sleeves(co, ws, faces)
        self.arms = [sum(x for b, x in w.items() if "Arm" in b or "Hand" in b or "Sleeve" in b) for w in ws]
        self.cloth = dict(co=co, w=ws, faces=faces)
        arm = [a > 0.3 for a in self.arms]
        trunk = dict(co=co, faces=[f for f in faces if not any(arm[i] for i in f)])
        legs = dict(co=c["co"], faces=[f for f in self.trousers])
        body = self.got["body"]
        away = [sum(x for b, x in w.items() if "Arm" in b or "Hand" in b) > 0.3 for w in body["w"]]
        self.trunk = tree_of(trunk, legs, dict(co=body["co"], faces=[f for f in body["faces"] if not any(away[i] for i in f)]))
        field = [self.waist - 0.025 - p.z if a < 0.3 else -1 for p, a in zip(co, self.arms)]
        uvs = [[(0.5, 0.5)] * len(f) for f in faces]
        co, w, faces, uvs, _ = crowd.cut(co, ws, faces, uvs, field, 0)
        if self.jesus:  # a wide round neck without the jumper's collar, going down in a V in front; and the sleeves end over the hand
            nk = T["Neck"]
            field = []
            for p in co:
                vee = p.z - (nk.z - 0.105 + 1.75 * abs(p.x)) - 3 * max(0.0, p.y - (nk.y - 0.03))
                hole = 0.080 - math.hypot(p.x, (p.y - nk.y - 0.004) * 0.94)
                field.append(max(vee, hole) if p.z > nk.z - 0.2 and abs(p.x) < 0.13 else -1)
            co, w, faces, uvs, edge = crowd.cut(co, w, faces, uvs, field, 0)
            self.neck_hem(co, w, edge)
            field = []
            for p, x in zip(co, w):
                s = "L" if p.x > 0 else "R"
                a, b = T["LowerArm" + s], T["Hand" + s]
                on = sum(x.get(n + s, 0) for n in ("LowerArm", "Hand", "Sleeve")) > 0.3
                field.append((p - a).dot((b - a).normalized()) - 0.90 * (b - a).length if on else -1)
            co, w, faces, uvs, edge = crowd.cut(co, w, faces, uvs, field, 0)
            for s in "LR":
                a, b = T["LowerArm" + s], T["Hand" + s]
                axis = (b - a).normalized()
                mine = [e for e in edge if (co[e[0]].x > 0) == (s == "L")]
                hem, hw, hf = crowd.turned_in(co, w, mine, lambda p: a + axis * (p - a).dot(axis), 0.016, 0.012)  # (it opens wide: straight up would come out through it)
                self.add(hem, hw, hf, SKIRT)
        self.F.add(co, w, faces, uvs, TOP, PLAIN)
        self.worn = BVHTree.FromPolygons([p[:] for p in co], faces)

    def wide_sleeves(self, co, w, faces):
        """The sleeves let out in one line from the shoulder, where they are as they were, to a bell over the hand, with folds
        that begin as nothing; from the elbow on they hang on a bone of their own."""
        T = self.T
        near = {}
        for f in faces:
            for a, b in zip(f, f[1:] + f[:1]):
                near.setdefault(a, set()).add(b)
                near.setdefault(b, set()).add(a)
        for s, _, sg in SIDES:
            A, B, C = T["UpperArm" + s], T["LowerArm" + s], T["Hand" + s]
            l1, l2 = (B - A).length, (C - B).length
            longer = 1.16  # a jumper's cuff is a hand's breadth higher than his sleeve ends, and is cut off
            d1, d2 = (B - A) / l1, (C - B) / l2
            back = Vector((0, 1, 0))  # an arm that is lifted ahead has its underside there
            at = {}
            for i, x in enumerate(w):
                arm = sum(x.get(n + s, 0) for n in ("UpperArm", "LowerArm", "Hand"))
                if arm < 0.02:
                    continue
                p = co[i]
                down = (p - B).dot(d2)
                on, u, d = (B + d2 * down * longer, l1 + down * longer, d2) if down > 0 else (A + d1 * min(l1, (p - A).dot(d1)), min(l1, (p - A).dot(d1)), d1)
                at[i] = (arm, u / (l1 + l2), on, p - (B + d2 * down if down > 0 else on), d)
            bins = {}
            for arm, u, _, r, _ in at.values():
                if arm > 0.6:
                    bins.setdefault(round(u * 16), []).append(r.length)
            mean = lambda u: (lambda a, b, t: a * (1 - t) + b * t)(*(float(np.mean(bins.get(min(bins, key=lambda q: abs(q - n)))) ) for n in (math.floor(u * 16), math.floor(u * 16) + 1)), u * 16 - math.floor(u * 16))
            for i, (arm, u, on, r, d) in at.items():
                side = back - d * back.dot(d)
                side.normalize()
                v = d.cross(side)
                a = math.atan2(r.dot(v), r.dot(side))
                k = arm * smooth((u - 0.10) / 0.30)
                wide = 0.060 + 0.058 * smooth(u) ** 1.35
                long = wide * k + r.length * (1 - k) + 0.12 * (r.length - mean(u)) * k  # its own creases are a jumper's: out
                long *= 1 + k * 0.10 * smooth((u - 0.3) / 0.5) * math.sin(6 * a + 1.1 * sg + 1.8 * u)
                long += k * 0.055 * smooth((u - 0.45) / 0.55) ** 1.4 * max(0.0, math.cos(a))
                co[i] = on + r.normalized() * long
                t = smooth((u - 0.52) / 0.24)
                low = w[i].pop("LowerArm" + s, 0) + w[i].pop("Hand" + s, 0)
                if low:
                    w[i]["LowerArm" + s], w[i]["Sleeve" + s] = low * (1 - t), low * t
            for _ in range(10):  # the jumper's last lumps out; the folds are wide enough to stay
                new = {i: co[i].lerp(sum((co[j] for j in near[i]), Vector()) / len(near[i]), 0.5 * arm * smooth((u - 0.2) / 0.3)) for i, (arm, u, *_) in at.items() if len(near.get(i, ())) > 2}
                for i, p in new.items():
                    co[i] = p

    def neck_hem(self, co, w, edge):
        """A narrow band round the neck's opening, all the way, on a line made even."""
        near = {}
        for a, b in edge:
            near.setdefault(a, []).append(b)
            near.setdefault(b, []).append(a)
        loops = []
        while near:
            at, line = next(iter(near)), []
            while at is not None:
                line.append(at)
                on = near.pop(at)
                at = next((n for n in on if n in near), None)
            loops.append(line)
        line = max(loops, key=len)
        P = np.array([co[i][:] for i in line])
        for _ in range(4):
            P = (np.roll(P, 1, 0) + 2 * P + np.roll(P, -1, 0)) / 4
        thin, on = [Vector(P[0])], [line[0]]
        for p, i in zip(P[1:], line[1:]):
            if (Vector(p) - thin[-1]).length > 0.009:
                thin.append(Vector(p))
                on.append(i)
        c2, f2 = tube(thin, 0.0055, 7, closed=True)
        self.add(c2, [dict(w[on[j // 7]]) for j in range(len(c2))], f2, SKIRT)

    def skin(self):
        """The skin that shows."""
        T, b, F, skin = self.T, self.got["body"], self.F, crowd.EVERY[self.look][2]
        left, right, _ = crowd.hand_form.both()
        neck = T["Neck"].z
        faces, uv, layer = [], [], []
        for f, u in zip(b["faces"], b["uv"]):
            at, own, ids = skin_place(u), SKIN_LAYER[skin], [b["was"][v] for v in f]
            w = b["w"][f[0]]
            of = lambda *names: sum(x for n, x in w.items() if n.startswith(names))
            p = b["co"][f[0]]
            show = of("Head", "Neck") > 0.3 or of("Hand") > 0.05
            if self.jesus:
                show = show or of("LowerArm") > 0.2 or (of("LowerLeg", "Foot", "Toe") > 0.3 and p.z < 0.37) or (p.z > neck - 0.17 and abs(p.x) < 0.13 and p.y < T["Neck"].y + 0.10)
            else:
                show = show and p.z > neck - 0.06 or of("Hand") > 0.05
            if at is None or not show:
                continue
            for side in (left, right):
                if all(v in side for v in ids):
                    at, own = hand_place(u, side is right), HANDS
            faces.append(f)
            uv.append(at)
            layer.append(own)
        F.add(b["co"], b["w"], faces, uv, SKIN, layer)
        for part, s, place in (("eyes", FIXED, "eye"), ("brows", HAIR, "brow"), ("lashes", DARK, "lash")):
            p = self.got[part]
            F.add(p["co"], p["w"], p["faces"], [skin_place(u, place) for u in p["uv"]], s, SKIN_LAYER[skin])

    # ---- The skirt.
    def out_at(self, c, d, far=0.6, least=0.0):
        hit = self.trunk.ray_cast(c + d * far, -d, far)
        return max(least, far - hit[3]) if hit[0] else least

    def hung(self, p):
        """How the robe carries a point of it: its strings and joints, by where it is round it and how far down."""
        t = (self.waist - p.z) / (self.waist - self.hem)
        a = math.atan2(p.y - self.hip.y, p.x) / (2 * math.pi) * STRINGS
        k, f = int(math.floor(a)) % STRINGS, a - math.floor(a)
        f = smooth(f)
        # Above the first joint it is the hips'; round a joint it bends over a hand's breadth.
        ways = {}
        edges = [smooth((t - q) / 0.12 + 0.5) for q in AT] + [0.0]
        on = 1 - edges[0]
        for j in range(JOINTS):
            ways[j] = edges[j] - edges[j + 1] if j + 1 < JOINTS else edges[j]
        w = {"Hips": on * (1 - 0.5 * smooth((0.02 - t) / 0.05)), "Spine": on * 0.5 * smooth((0.02 - t) / 0.05)}
        for j, x in ways.items():
            for kk, y in ((k, 1 - f), ((k + 1) % STRINGS, f)):
                w[f"Robe{kk}_{j}"] = x * y
        return {b: x for b, x in w.items() if x > 1e-3}

    def skirt(self):
        T, hip = self.T, self.hip
        seg, rows = (108, 24) if self.jesus else (96, 24)
        many = 15 if self.jesus else 12  # folds at the hem
        flare = 0.075 if self.jesus else 0.09
        ds = np.zeros((rows, seg))
        zs = [self.waist + 0.012 + (self.hem - self.waist - 0.012) * (r / (rows - 1)) for r in range(rows)]
        dirs = [Vector((math.cos(2 * math.pi * s / seg), math.sin(2 * math.pi * s / seg), 0)) for s in range(seg)]
        for r, z in enumerate(zs):
            o = Vector((0, hip.y, z))
            if z > 0.13:  # (below it are the feet, which it hangs behind and before)
                ds[r] = [self.out_at(o, d, 0.6, 0.08) + 0.012 + 0.016 * smooth((hip.z - 0.1 - z) / 0.3) for d in dirs]
        for r in range(1, rows):
            ds[r] = np.maximum(ds[r], ds[r - 1] + flare * (zs[r - 1] - zs[r]) * smooth((self.waist - zs[r]) / 0.2))
        for _ in range(6):
            ds = np.maximum(ds, (np.roll(ds, 2, 1) + np.roll(ds, -2, 1)) / 2)
        for _ in range(2):
            ds = (np.roll(ds, 1, 1) + 2 * ds + np.roll(ds, -1, 1)) / 4
        self.bell = zs, ds
        first = len(self.F.co)
        co = []
        for r, z in enumerate(zs):
            t = r / (rows - 1)
            for s, d in enumerate(dirs):
                an = 2 * math.pi * s / seg
                # Folds: a pleat's round back and its narrow valley, small and many under the belt, fewer and deeper at the hem.
                wander = 0.6 * math.sin(an * 2 + 1.3) + 0.35 * math.sin(an * 5 + 0.4) + 0.5 * t * math.sin(an * 3 + 2)
                x = math.sin(an * many + wander * 1.6)
                pleat = 1 - 2 * abs(0.5 + 0.5 * x) ** 0.7
                fine = math.sin(an * many * 2 + 3 * wander)
                deep = (0.004 + 0.030 * smooth(t * 1.1)) * (1.0 if self.jesus else 0.72)
                fold = deep * pleat + 0.004 * (1 - t) * fine * smooth(t * 12)
                p = d * (ds[r, s] + fold) + Vector((0, hip.y, z + (0.006 * math.sin(an * 4 + 1) if r == rows - 1 else 0)))
                co.append(p)
        faces = facing(co, quads(rows, seg), lambda a: Vector((0, hip.y, a.z)))
        w = [self.hung(p) for p in co]
        self.add(co, w, faces, SKIRT)
        # The hem has a thickness: a finger's breadth turned in.
        edge = co[-seg:]
        inn = [p + (Vector((0, hip.y, p.z)) - p).normalized() * 0.006 + Vector((0, 0, 0.002)) for p in edge]
        up = [p + Vector((0, 0, 0.022)) for p in inn]
        ring = edge + inn + up
        f = quads(3, seg)
        a, b, c = (ring[i] for i in f[0][:3])
        f = f if (b - a).cross(c - a).z < 0 else [x[::-1] for x in f]
        self.add(ring, w[-seg:] * 3, f, SKIRT)
        self.skirt_ids = range(first, len(self.F.co))
        self.skirt_co, self.skirt_tree = co, BVHTree.FromPolygons([p[:] for p in co], faces)

    def around(self, z, n, off, tilt=0.0, turn=0.0):
        """A ring round the waist over all that is worn there."""
        ds, pts = [], []
        for s in range(n):
            an = 2 * math.pi * s / n
            d, o = Vector((math.cos(an), math.sin(an), 0)), Vector((0, self.hip.y, z + tilt * math.sin(an + turn)))
            hits = [0.09]
            for tree in (self.worn, self.skirt_tree, *self.over):
                h = tree.ray_cast(o + d * 0.24, -d, 0.24)
                if h[0]:
                    hits.append(0.24 - h[3])
            ds.append(max(hits) + off)
            pts.append((o, d))
        for _ in range(5):
            ds = [max(x, (ds[i - 1] + ds[(i + 1) % n]) / 2) for i, x in enumerate(ds)]
        ds = [(ds[i - 1] + 2 * x + ds[(i + 1) % n]) / 4 for i, x in enumerate(ds)]
        return [o + d * x for (o, d), x in zip(pts, ds)]

    def on_skirt(self, x, z, off):
        """The front of the robe at (x, z)."""
        h = self.skirt_tree.ray_cast(Vector((x, -1.2, z)), Vector((0, 1, 0)), 2)
        return Vector((x, (h[0].y if h[0] else self.hip.y - 0.14) - off, z))

    def limb_ring(self, tree, c, axis, n, off, least, most=0.16):
        u = Vector((1, 0, 0)) - axis * axis.x
        u.normalize()
        v = axis.cross(u)
        ds, pts = [], []
        for s in range(n):
            d = u * math.cos(2 * math.pi * s / n) + v * math.sin(2 * math.pi * s / n)
            h = tree.ray_cast(c + d * most, -d, most)
            ds.append(max(least, most - h[3] if h[0] else 0.0) + off)
            pts.append(d)
        for _ in range(3):
            ds = [0.5 * x + 0.25 * (ds[i - 1] + ds[(i + 1) % n]) for i, x in enumerate(ds)]
        return [c + d * x for d, x in zip(pts, ds)]

    # ---- Jesus.
    def dressed_jesus(self):
        T, k = self.T, self.k
        body = tree_of(dict(co=self.got["body"]["co"], faces=self.got["body"]["faces"]))
        # The cloth over his left shoulder, across the chest to the right hip and up the back: five soft pleats side by side.
        self.over_shoulder()
        self.tail()
        # A cord, twice round and over that cloth, a knot at the left and its two ends down the front.
        for z, off in ((self.waist + 0.006, 0.004), (self.waist - 0.010, 0.005)):
            co, f = tube(self.around(z, 72, off, 0.004), 0.0062, 7, closed=True)
            self.add(co, {"Hips": 0.5, "Spine": 0.5}, f, CORD)
        x = 0.075
        for i, (dx, long) in enumerate(((0.0, 0.40), (0.022, 0.33))):
            line = [self.on_skirt(x + dx + 0.012 * t, self.waist - 0.004 - long * t, 0.009 + 0.004 * i) for t in np.linspace(0, 1, 13)]
            co, f = tube(line, 0.0052, 7)
            self.add(co, [self.hung(p) for p in co], f, CORD)
            tip = [line[-1] + Vector((0, 0, -d)) for d in (-0.012, 0.0, 0.03, 0.052)]
            co, f = tube(tip, 0.0085, 8)
            self.add(co, [self.hung(p) for p in co], f, CORD)
        p = self.on_skirt(x + 0.008, self.waist - 0.002, 0.012)
        ring = [p + Vector((0.013 * math.cos(q), -0.004 * math.sin(2 * q), 0.012 * math.sin(q))) for q in np.linspace(0, 2 * math.pi, 12, endpoint=False)]
        co, f = tube(ring, 0.0062, 7, closed=True)
        self.add(co, {"Hips": 0.5, "Spine": 0.5}, f, CORD)
        self.sandals(body)
        self.beard()

    def over_shoulder(self):
        T = self.T
        F = self.F
        arm = [sum(x for b, x in w.items() if b.startswith(("UpperArm", "LowerArm", "Sleeve"))) > 0.45 for w in F.w]
        solid = [i for i, s in enumerate(F.slot) if s in (TOP, SKIRT) and not any(arm[v] for v in F.faces[i])]
        tree = BVHTree.FromPolygons([p[:] for p in F.co], [F.faces[i] for i in solid])
        keep = [F.w[F.faces[i][0]] for i in solid]
        # A flat ring that leans: up at the left shoulder, down at the right hip; the cloth lies where rays from its middle leave the body.
        sh, hp = T["UpperArmL"].copy(), T["UpperLegR"].copy()
        up = Vector((T["Neck"].x + 0.095, T["Neck"].y, T["Neck"].z + 0.02))
        low = Vector((-0.17, T["Spine"].y, self.waist + 0.012))
        c = (up + low) / 2
        d = (up - low).normalized()
        n = Vector((0, 1, 0)).cross(d).normalized()  # across the ring's plane: the cloth's width
        seg, across = 64, 17
        half = 0.085
        co, w = [], []
        for s in range(seg):
            an = 2 * math.pi * s / seg
            ray = d * math.cos(an) + Vector((0, 1, 0)) * math.sin(an)
            for i in range(across):
                u = i / (across - 1) * 2 - 1
                narrow = 1 - 0.38 * max(0, math.cos(an)) ** 3 - 0.25 * max(0, -math.cos(an)) ** 3  # gathered on the shoulder and at the hip
                o = c + n * (u * half * narrow)
                hit = tree.ray_cast(o + ray * 0.55, -ray, 0.55)
                far = 0.55 - hit[3] if hit[0] else 0.12
                pleat = 0.0055 * (0.5 + 0.5 * math.sin(u * 13 + 0.8 * math.sin(an * 2)))
                co.append(o + ray * (far + 0.0085 + pleat * (1 - 0.5 * abs(u))))
                w.append(dict(keep[hit[2]]) if hit[0] else {"Chest": 1.0})
        P = np.array([p[:] for p in co]).reshape(seg, across, 3)
        for _ in range(5):  # cloth spans hollows
            P = np.where((np.linalg.norm(P - np.array(c), axis=2) < np.linalg.norm((np.roll(P, 1, 0) + np.roll(P, -1, 0)) / 2 - np.array(c), axis=2))[..., None], (np.roll(P, 1, 0) + np.roll(P, -1, 0)) / 2, P)
        co = [Vector(p) for p in P.reshape(-1, 3)]
        # The arm it lies on moves under it: only a little of that arm's own turn.
        soft = []
        for x in w:
            y = {}
            for b, q in x.items():
                to = "ClavicleL" if b in ("UpperArmL", "ClavicleL") else "Chest" if b.startswith(("UpperArm", "LowerArm", "Clavicle")) else b
                y[to] = y.get(to, 0) + q
            soft.append(y)
        names = sorted({b for x in soft for b in x})
        W = np.array([[x.get(b, 0) for b in names] for x in soft]).reshape(seg, across, -1)
        for _ in range(6):
            W = (np.roll(W, 1, 0) + np.roll(W, -1, 0) + 2 * W) / 4
            W[:, 1:-1] = (W[:, :-2] + W[:, 2:] + 2 * W[:, 1:-1]) / 4
        w = [{b: float(q) for b, q in zip(names, x) if q > 0.01} for x in W.reshape(-1, len(names))]
        f = [[s * across + i, ((s + 1) % seg) * across + i, ((s + 1) % seg) * across + i + 1, s * across + i + 1] for s in range(seg) for i in range(across - 1)]
        f = facing(co, f, lambda a: c)
        self.add(co, w, f, OVER)
        self.over.append(BVHTree.FromPolygons([p[:] for p in co], f))
        # Its two edges have a thickness.
        for i, side in ((0, -1), (across - 1, 1)):
            line = [co[s * across + i] for s in range(seg)]
            c2, f2 = tube(line, 0.0034, 6, closed=True)
            self.add(c2, [w[(j // 6) * across + i] for j in range(len(c2))], f2, OVER)

    def tail(self):
        """Its end: tucked under the cord at the right hip, it hangs from there over the robe in pleats, and behind the hip too."""
        rows, across = 15, 21
        for a0, a1, long, off in ((-226, -158, 0.29, 0.007), (-170, -118, 0.33, 0.009), (-150, -106, 0.25, 0.013)):
            co = []
            for r in range(rows):
                t = r / (rows - 1)
                for i in range(across):
                    u = i / (across - 1)
                    an = math.radians(a0 + (a1 - a0) * (0.5 + (u - 0.5) * (0.72 + 0.34 * t)))
                    d = Vector((math.cos(an), math.sin(an), 0))
                    z = self.waist + 0.004 - (long + 0.05 * (1 - u) + 0.008 * math.sin(u * 19)) * t
                    h = self.skirt_tree.ray_cast(Vector((0, self.hip.y, z)), d, 0.6)
                    pleat = 0.0065 * (0.5 + 0.5 * math.sin(u * 21 + 0.8 * t)) * (0.5 + t)
                    co.append((h[0] if h[0] else Vector((0, self.hip.y, z)) + d * 0.2) + d * (off + pleat + 0.004 * t))
            f = facing(co, quads(rows, across, False), lambda p: Vector((0, self.hip.y, p.z)))
            w = [self.hung(p) for p in co]
            self.add(co, w, f, OVER)
            if off < 0.008:
                self.over.append(BVHTree.FromPolygons([p[:] for p in co], f))
            for pick in ([r * across for r in range(rows)], [r * across + across - 1 for r in range(rows)], [(rows - 1) * across + i for i in range(across)]):
                c2, f2 = tube([co[i] for i in pick], 0.003, 6)
                self.add(c2, [w[pick[j // 6]] for j in range(len(c2))], f2, OVER)

    def sandals(self, body):
        T, b = self.T, self.got["body"]
        for S_, _, sg in SIDES:
            pts = [p for p, w in zip(b["co"], b["w"]) if w.get("Foot" + S_, 0) + w.get("Toe" + S_, 0) > 0.6 and p.z < 0.06]
            low = min(p.z for p in pts)
            foot, toe = T["Foot" + S_], T["Toe" + S_]
            d = Vector((toe.x - foot.x, toe.y - foot.y, 0)).normalized()
            n = Vector((-d.y, d.x, 0))
            a = np.array([[(p - foot).dot(d), (p - foot).dot(n)] for p in pts])
            lo, hi = a[:, 0].min() - 0.008, a[:, 0].max() + 0.010
            m = 26
            left, right = [], []
            for i in range(m):
                x = lo + (hi - lo) * (0.5 - 0.5 * math.cos(math.pi * i / (m - 1)))
                here = a[np.abs(a[:, 0] - x) < 0.014][:, 1]
                if not len(here):
                    here = a[np.argsort(np.abs(a[:, 0] - x))[:6]][:, 1]
                end = math.sqrt(max(0.0, 1 - max(0, 1 - (x - lo) / 0.03) ** 2)) * math.sqrt(max(0.0, 1 - max(0, 1 - (hi - x) / 0.035) ** 2))
                mid = (here.min() + here.max()) / 2
                left.append((x, mid + ((here.max() - mid) + 0.006) * end))
                right.append((x, mid + ((here.min() - mid) - 0.006) * end))
            for side in (left, right):
                for _ in range(2):
                    side[1:-1] = [(q[0], (p[1] + 2 * q[1] + r[1]) / 4) for p, q, r in zip(side, side[1:], side[2:])]
            loop = left + right[::-1][1:-1]
            k = len(loop)
            top = max(low + 0.004, 0.012)
            co = []
            for z, less in ((0.0, 0.003), (0.003, 0.0), (top - 0.002, 0.0), (top, 0.002)):
                for x, y in loop:
                    cy = np.mean([q[1] for q in loop])
                    co.append(Vector((foot.x, foot.y, 0)) + d * (x + (less if x < 0.05 else -less)) + n * (y + (less if y < cy else -less)) + Vector((0, 0, z)))
            f = quads(4, k)
            f = facing(co, f, lambda p: Vector((foot.x, foot.y, p.z)) + d * 0.08)
            w = [{"Foot" + S_: 1 - (q := smooth(((p - toe).dot(d) + 0.02) / 0.04)), "Toe" + S_: q} for p in co]
            f += [[i, i + 1, 2 * m - 2 - i - 1, (2 * m - 2 - i) % k] for i in range(1, m - 2)] + [[3 * k + (2 * m - 2 - i) % k, 3 * k + 2 * m - 3 - i, 3 * k + i + 1, 3 * k + i] for i in range(1, m - 2)]
            self.add(co, w, f, SOLE)
            # Straps: over the toes' roots, over the instep, and one round behind the heel.
            def strap(x0, lift, wide, x1=None):
                line = []
                for q in np.linspace(0, math.pi, 17):
                    o = Vector((foot.x, foot.y, low + 0.012)) + d * (x0 + ((x1 or x0) - x0) * math.sin(q)) + n * float(np.mean(a[np.abs(a[:, 0] - x0) < 0.02][:, 1]))
                    ray = (n * math.cos(q) + Vector((0, 0, 1)) * math.sin(q) + d * lift * math.sin(q)).normalized()
                    h = body.ray_cast(o + ray * 0.2, -ray, 0.2)
                    far = 0.2 - h[3] if h[0] else 0.03
                    line.append((o + ray * (far + 0.0022), ray))
                co, w = [], []
                for p, ray in line:
                    for u, up in ((-1, 0), (-0.8, 0.0014), (0.8, 0.0014), (1, 0)):
                        co.append(p + d * (u * wide / 2) + ray * up)
                        q = smooth(((p - toe).dot(d) + 0.02) / 0.04)
                        w.append({"Foot" + S_: 1 - q, "Toe" + S_: q})
                self.add(co, w, facing(co, quads(len(line), 4, False), lambda p: Vector((foot.x, foot.y, 0.02)) + d * x0), LEATHER)
            ball = (toe - foot).dot(d)
            strap(ball + 0.012, 0.15, 0.017)
            strap(ball - 0.055, 0.3, 0.017)
            strap(0.055, 0.25, 0.015)
            ring = self.limb_ring(body, foot + Vector((0, 0, 0.012)) - d * 0.006, Vector((0, 0, 1)), 26, 0.002, 0.02, 0.09)
            co = [p + Vector((0, 0, z)) + (p - foot).normalized() * o for z, o in ((-0.007, 0), (-0.005, 0.0014), (0.005, 0.0014), (0.007, 0)) for p in ring]
            self.add(co, {"Foot" + S_: 0.6, "LowerLeg" + S_: 0.4}, facing(co, quads(4, 26), lambda p: Vector((foot.x, foot.y, p.z))), LEATHER)

    def beard(self):
        """Short and full: locks growing out of the jaw, the cheeks and the lip (as tools/santa_person.py does his long one)."""
        F, b, k, cy, ez, mz, nose, chin = self.F, self.got["body"], self.k, self.cy, self.ez, self.mz, self.nose, self.chin
        layer, x0, y0, size = HAIR_AT["bob02"]
        LOCKS = [(0.744, 0.776, 0.545, 0.785), (0.634, 0.665, 0.545, 0.77), (0.686, 0.716, 0.545, 0.768), (0.842, 0.866, 0.54, 0.772), (0.884, 0.911, 0.045, 0.285), (0.932, 0.968, 0.05, 0.285)]
        BROAD = [(0.1 + 0.07 * i, 0.19 + 0.07 * i, 0.44, 0.71) for i in range(5)]
        spots = []
        for fa in b["faces"]:
            pts = [self.still[i] for i in fa]  # (where it grows goes by the face at rest)
            if min(b["w"][i].get("Head", 0) for i in fa) < 0.35:
                continue
            m = sum(pts, Vector()) / len(pts)
            nr = (pts[1] - pts[0]).cross(pts[2] - pts[0])
            ar = nr.length
            if ar < 1e-12 or m.y > cy + 0.012 * k:
                continue
            nr.normalize()
            if nr.dot(Vector((m.x, m.y - cy, 0))) < 0:
                nr = -nr
            if nr.z > 0.55 or (abs(m.x) < 0.03 * k and m.z > mz and nr.y > -0.45):
                continue
            x, dz = abs(m.x) / k, (m.z - ez) / k
            mouth = abs(m.z - mz) < 0.0115 * k and x < 0.031
            edge = -0.061 - 0.027 * math.exp(-((x / 0.036) ** 2)) + 0.030 * smooth((x - 0.045) / 0.02)
            if dz < edge and not mouth and m.z < mz - 0.008 * k + 0.05 * k * smooth((x - 0.028) / 0.012):
                spots.append(([b["co"][i] for i in fa], nr, ar, "beard", tuple(fa)))
            elif mz + 0.0085 * k < m.z < nose.z - 0.005 * k and x < 0.031:
                spots.append(([b["co"][i] for i in fa], nr, ar, "lip", tuple(fa)))
        full = self.full = {}
        # Under the locks a ground of the same hair, close on the skin, so that none of it shows between them.
        ids, faces = {}, []
        for f in b["faces"]:
            m = sum((b["co"][i] for i in f), Vector()) / len(f)
            if any(s[4] == tuple(f) for s in spots):
                faces.append([ids.setdefault(i, len(ids)) for i in f])
        _, out = crowd.sides(b["co"], [f for f in b["faces"]])
        co = [None] * len(ids)
        for i, n in ids.items():
            co[n] = b["co"][i] + (out[i] if out[i].dot(b["co"][i] - Vector((0, cy, b["co"][i].z))) > 0 else -out[i]) * 0.0012 * k
        base = len(F.co)
        self.add(co, [{"Head": 1.0}] * len(co), faces, HAIR)
        self.ground = range(base, base + len(co))

        def card(root, n, length, wide, out, mass, side=0.0, segs=3):
            pts, p = [], root - n * 0.002
            d = (n * out + Vector((side, 0, -0.6))).normalized()
            for i in range(segs + 1):
                pts.append(p.copy())
                t = i / segs
                d = (d + Vector((-p.x * 2.6 * t, -0.04, -0.5)) * 0.5).normalized()
                p = p + d * (length / segs)
            u0, u1, v0, v1 = rnd.choice(BROAD if mass else LOCKS)
            if rnd.random() < 0.5:
                u0, u1 = u1, u0
            twist = rnd.uniform(-0.5, 0.5)
            cc, uv, nn = [], [], []
            for i, q in enumerate(pts):
                t = i / segs
                dd = (pts[min(segs, i + 1)] - pts[max(0, i - 1)]).normalized()
                o = Vector((q.x, q.y - cy - 0.01, 0.25 * (chin.z - q.z))).normalized()
                s = dd.cross(o).normalized()
                s = (s * math.cos(twist) + o * math.sin(twist)).normalized()
                hw = wide / 2 * ((0.8 + 0.4 * math.sin(math.pi * t)) * (1 - 0.7 * t ** 3) if not mass else 1.0)
                cc += [q - s * hw, q + s * hw]
                uv.append([(x0 + size * u, y0 + size * (1 - (v0 + (v1 - v0) * t))) for u in (u0, u1)])
                nn += [(o - s * 0.35).normalized(), (o + s * 0.35).normalized()]
            base = len(F.co)
            faces = [[2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2] for i in range(segs)]
            F.add(cc, [{"Head": 1.0}] * len(cc), faces, [[uv[i][0], uv[i][1], uv[i + 1][1], uv[i + 1][0]] for i in range(segs)], HAIR, layer)
            for i, x in enumerate(nn):
                full[base + i] = x

        def pick(kind):
            some = [s for s in spots if s[3] == kind]
            pts, nr, *_ = rnd.choices(some, [s[2] for s in some])[0]
            u, v = rnd.random(), rnd.random()
            if u + v > 1:
                u, v = 1 - u, 1 - v
            return pts[0] + (pts[1] - pts[0]) * u + (pts[2] - pts[0]) * v, nr

        for i in range(980):
            mass = i < 260
            p, nr = pick("beard")
            x = abs(p.x) / k
            L = (0.031 - 0.017 * smooth((x - 0.02) / 0.03)) * k * rnd.uniform(0.7, 1.1)
            card(p, nr, L, (0.015 if mass else 0.0065) * k * rnd.uniform(0.75, 1.25), 0.28 if mass else rnd.uniform(0.3, 0.6), mass)
        for i in range(170):
            p, nr = pick("lip")
            sg = 1 if p.x > 0 else -1
            card(p, nr, rnd.uniform(0.008, 0.013) * k, 0.0048 * k * rnd.uniform(0.8, 1.2), 0.3, False, side=sg * rnd.uniform(1.1, 2.2), segs=2)  # (off the lips: they laugh)

    # ---- The priest.
    def dressed_priest(self):
        T, k, F = self.T, self.k, self.F
        nk = T["Neck"]
        # The sash: a hand wide round the waist, its two ends down at the left.
        n = 72
        SLANT = 0.020  # lower in front, as it slides down on a belly
        rows = [(-0.050, -0.003), (-0.050, 0.0022), (-0.036, 0.0036), (-0.020, 0.0026), (-0.004, 0.0038), (0.012, 0.0028), (0.028, 0.0038), (0.044, 0.0022), (0.044, -0.003)]
        rings = [self.around(self.waist + 0.010 + dz, n, off, SLANT) for dz, off in rows]
        far = np.array([[math.hypot(p.x, p.y - self.hip.y) for p in r] for r in rings])
        for _ in range(3):  # each height as wide as he is there, evened out over a finger's breadth
            far[1:-1] = (far[:-2] + 2 * far[1:-1] + far[2:]) / 4
        bare = [self.around(self.waist + 0.010 + dz, n, 0.0, SLANT) for dz, _ in rows]
        for r, long, b, (_, off) in zip(rings, far, bare, rows):
            for i, p in enumerate(r):
                d = Vector((p.x, p.y - self.hip.y, 0)).normalized()
                crease = 0.0016 * math.sin(p.z * 330 + 2.5 * math.sin(2 * 2 * math.pi * i / n)) if off > 0 else 0
                least = math.hypot(b[i].x, b[i].y - self.hip.y) + (0.0024 if off > 0 else -0.003)
                p[:] = (Vector((0, self.hip.y, p.z)) + d * (max(long[i] + crease, least) if off > 0 else least))[:]
        co = [p for r in rings for p in r]
        self.add(co, {"Hips": 0.45, "Spine": 0.55}, facing(co, quads(len(rings), n), lambda p: Vector((0, self.hip.y, p.z))), OVER)
        for dx, long in ((0.075, 0.56), (0.118, 0.50)):
            co, rows = [], 16
            for i in range(rows):
                z = self.waist - 0.045 - long * i / (rows - 1)
                for u in (-0.043, -0.041, -0.015, 0.015, 0.041, 0.043):
                    p = self.on_skirt(dx + u, z, 0.006 + (0.003 if abs(u) < 0.042 else 0) + 0.002 * math.sin(u * 90 + i * 0.5) + (0.004 if dx > 0.1 else 0))
                    co.append(p)
            f = quads(rows, 6, False)
            self.add(co, [self.hung(p) for p in co], facing(co, f, lambda p: p + Vector((0, 0.1, 0))), OVER)
            fringe = []
            for i in range(26):  # its fringe
                x = dx - 0.04 + 0.08 * i / 25
                q = self.on_skirt(x, self.waist - 0.045 - long, 0.009 + (0.004 if dx > 0.1 else 0))
                co, f = tube([q, q + Vector((rnd.uniform(-0.002, 0.002), 0, -0.045))], 0.0017, 4)
                self.add(co, [self.hung(p) for p in co], f, OVER)
        # The collar: a black stand round the neck, and the white one a finger's breadth above it.
        skin = tree_of(dict(co=self.got["body"]["co"], faces=self.got["body"]["faces"]))
        both = tree_of(dict(co=self.got["body"]["co"], faces=self.got["body"]["faces"]), dict(co=self.cloth["co"], faces=self.cloth["faces"]))
        seg = 40

        def band(z0, z1, off, slot, w, rows=4, tilt=0.030):
            rings = []
            for r in range(rows):
                z = z0 + (z1 - z0) * r / (rows - 1)
                ds = []
                for s in range(seg):
                    an = 2 * math.pi * s / seg
                    d = Vector((math.cos(an), math.sin(an), 0))
                    o = Vector((nk.x, nk.y - 0.012, z + tilt * math.sin(an)))
                    h = skin.ray_cast(o + d * 0.14, -d, 0.14)
                    ds.append((0.14 - h[3] if h[0] else 0.06) if r else 0)
                rings.append(ds)
            rings[0] = [x + 0.002 for x in rings[1]]
            lim = float(np.median(rings[-1])) * 1.18
            D = np.minimum(np.array(rings), lim)
            D = np.maximum(D, D[-1:] * 0.99)
            for _ in range(4):
                D = np.maximum(D, (np.roll(D, 1, 1) + np.roll(D, -1, 1)) / 2)
            co = []
            for r, extra in [(0, 0)] + [(r, 0) for r in range(1, rows)] + [(rows - 1, -0.0035)]:
                z = z0 + (z1 - z0) * r / (rows - 1)
                for s in range(seg):
                    an = 2 * math.pi * s / seg
                    co.append(Vector((nk.x + math.cos(an) * (D[r, s] + off + extra), nk.y - 0.012 + math.sin(an) * (D[r, s] + off + extra), z + tilt * math.sin(an))))
            self.add(co, w, facing(co, quads(rows + 1, seg), lambda p: Vector((nk.x, nk.y, p.z))), slot)

        band(nk.z - 0.016, nk.z + 0.030, 0.007, TOP, {"Neck": 0.55, "Chest": 0.45})
        band(nk.z + 0.012, nk.z + 0.044, 0.0035, WHITE, {"Neck": 0.7, "Chest": 0.3})
        # Buttons from the collar to the hem.
        z, top = nk.z - 0.045, tree_of(self.cloth)
        while z > self.hem + 0.10:
            if abs(z - self.waist - 0.012) > 0.066:
                if z > self.waist:
                    h = top.ray_cast(Vector((0, -1.2, z)), Vector((0, 1, 0)), 2)
                    p = Vector((0, h[0].y, z)) if h[0] else None
                    w = {"Chest": smooth((z - T["Spine"].z) / (T["Chest"].z - T["Spine"].z))}
                    w["Spine"] = 1 - w["Chest"]
                else:
                    p = self.on_skirt(0, z, 0)
                    w = self.hung(p)
                if p:
                    co, f, nr, ns = [], [], 4, 9
                    for i in range(nr):
                        th = math.pi / 2 * i / (nr - 1)
                        co += [p + Vector((math.cos(q) * math.sin(th) * 0.0058, -0.004 * math.cos(th) - 0.0008, math.sin(q) * math.sin(th) * 0.0058)) for q in np.linspace(0, 2 * math.pi, ns, endpoint=False)]
                    self.add(co, w, facing(co, quads(nr, ns), lambda q: p + Vector((0, 0.01, 0))), CUSHION)
            z -= 0.036
        # Turned back cuffs.
        for S_, _, sg in SIDES:
            a, b = T["LowerArm" + S_], T["Hand" + S_]
            axis = (b - a).normalized()
            rings = []
            for t, off in ((0.74, 0.001), (0.74, 0.006), (0.86, 0.0065), (0.965, 0.006), (0.965, 0.002)):
                rings += self.limb_ring(self.worn, a.lerp(b, min(t, 0.9)), axis, 26, off, 0.034, 0.09)
                rings[-26:] = [p + (b - a) * (t - min(t, 0.9)) for p in rings[-26:]]
            self.add(rings, {"LowerArm" + S_: 1.0}, facing(rings, quads(5, 26), lambda p: a + axis * (p - a).dot(axis)), TOP)
        # The legs of his trousers under it, and black shoes.
        shoes = shod.pair(self.got, T, "derby")
        shod.hems(self.got, T, shoes)
        low = [f for f in self.trousers if max(self.got["cloth"]["co"][i].z for i in f) < 0.37]  # (higher up they could only come through the robe)
        self.F.add(self.got["cloth"]["co"], self.got["cloth"]["w"], low, [[(0.5, 0.5)] * len(f) for f in low], LEGS, PLAIN)
        shod.add(F, shoes, 1, SHOE_AT["derby"], LEATHER, FIXED)
        self.spectacles()
        self.headphones()

    def spectacles(self):
        k, ex, ey, ez = self.k, self.ex, self.ey, self.ez
        body, r = self.got["body"], 0.0205 * k
        gz, gy, W = ez - 0.004 * k, ey - 0.013 * k, {"Head": 1.0}
        for sg in (1, -1):
            ring = [Vector((sg * ex + math.cos(t) * r, gy + 0.003 * abs(math.cos(t)), gz + math.sin(t) * r)) for t in np.linspace(0, 2 * math.pi, 28, endpoint=False)]
            co, f = tube(ring, 0.0014 * k, 6, closed=True)
            self.add(co, W, f, RIM)
            side = max(abs(body["co"][i].x) for i in self.head if abs(body["co"][i].z - ez) < 0.01 * k and body["co"][i].y < self.cy)
            co, f = tube([Vector((sg * (ex + r), gy + 0.004, gz + 0.004)), Vector((sg * (side + 0.002), ey + 0.02 * k, ez + 0.004 * k)), Vector((sg * (side + 0.003), self.cy, ez + 0.005 * k))], 0.0013 * k, 6)
            self.add(co, W, f, RIM)
        co, f = tube([Vector((-(ex - r), gy, gz + 0.004)), Vector((0, min(gy - 0.004, self.nose.y + 0.012 * k), gz + 0.008)), Vector((ex - r, gy, gz + 0.004))], 0.0013 * k, 6)
        self.add(co, W, f, RIM)

    def headphones(self):
        """Over the head from ear to ear, turned: the left cup on its ear, the right one behind the other, which hears the hall."""
        k, W, body = self.k, {"Head": 1.0}, self.got["body"]
        skull = tree_of(dict(co=body["co"], faces=body["faces"]))
        ear = max((body["co"][i] for i in self.head if self.ez - 0.05 * k < body["co"][i].z < self.ez + 0.01 * k and body["co"][i].y > self.cy - 0.03 * k), key=lambda p: p.x)
        mid = Vector((0, ear.y + 0.004 * k, self.ez - 0.012 * k))
        turn = math.radians(17)
        out = {1: Vector((math.cos(turn), -math.sin(turn) * 0 + 0.0, 0)), -1: Vector((-math.cos(turn), math.sin(turn) * 1.25, 0)).normalized()}
        out[1] = Vector((1, 0.02, 0)).normalized()
        cups = {}
        for sg in (1, -1):
            d = out[sg]
            o = mid + Vector((0, 0, 0.004 * k if sg > 0 else 0.012 * k))
            h = skull.ray_cast(o + d * 0.2, -d, 0.2)
            far = 0.2 - h[3] if h[0] else 0.08 * k
            c = cups[sg] = o + d * (far + 0.004 * k)
            u = Vector((0, 0, 1))
            v = d.cross(u).normalized()
            r = 0.037 * k
            disc = lambda x, q, n=26: [c + d * x + (u * math.cos(t) * 1.12 + v * math.sin(t)) * q for t in np.linspace(0, 2 * math.pi, n, endpoint=False)]
            # The cushion, the cup, a metal ring and its cap.
            soft = disc(0.0, r * 0.62) + disc(-0.002, r * 0.8) + disc(0.003, r) + disc(0.012, r * 1.02) + disc(0.017, r * 0.94)
            self.add(soft, W, facing(soft, quads(5, 26), lambda p: c + d * 0.009), CUSHION)
            shell = disc(0.016, r * 0.90) + disc(0.018, r * 0.97) + disc(0.028, r * 0.95) + disc(0.036, r * 0.78) + disc(0.037, r * 0.5)
            self.add(shell, W, facing(shell, quads(5, 26), lambda p: c + d * 0.02), PLASTIC)
            ring = disc(0.0372, r * 0.5) + disc(0.0385, r * 0.46) + disc(0.0385, 0.0005)
            self.add(ring, W, facing(ring, quads(3, 26), lambda p: c), METAL)
        # The band, over the hair.
        a, b = cups[1] + out[1] * 0.024, cups[-1] + out[-1] * 0.024
        path = []
        top = self.crown + 0.017 * k
        for t in np.linspace(0, 1, 33):
            q = math.pi * t
            base = a.lerp(b, 0.5 - 0.5 * math.cos(q))
            over = Vector((0, 0, (top - a.z) * math.sin(q) ** 0.8))
            side = (a - b).normalized() * 0.010 * k * math.sin(2 * q)
            path.append(base + over + side)
        co = []
        fwd = (a - b).normalized().cross(Vector((0, 0, 1))).normalized()
        for i, p in enumerate(path):
            tan = (path[min(32, i + 1)] - path[max(0, i - 1)]).normalized()
            nrm = fwd.cross(tan).normalized()
            if nrm.dot(p - mid) < 0:
                nrm = -nrm
            wide = 0.012 * k * (0.65 + 0.35 * math.sin(math.pi * i / 32))
            co += [p - fwd * wide, p - fwd * wide * 0.9 + nrm * 0.003, p + fwd * wide * 0.9 + nrm * 0.003, p + fwd * wide, p + fwd * wide * 0.9 - nrm * 0.005, p - fwd * wide * 0.9 - nrm * 0.005]
        self.add(co, W, facing(co, quads(len(path), 6), lambda p: min(path, key=lambda q: (q - p).length)), PLASTIC)
        for sg, p in ((1, a), (-1, b)):
            line = [p + Vector((0, 0, 0.045 * k)), p + Vector((0, 0, 0.02 * k)), p]
            co, f = tube(line, 0.0045 * k, 8)
            self.add(co, W, f, METAL)

    # ---- To meshes.
    def meshes(self):
        T, F = self.T, self.F
        o = crowd.build(self.look, F)
        me = o.data
        me.update()
        full = getattr(self, "full", {})
        me.normals_split_custom_set_from_vertices([full[i].normalized()[:] if i in full else me.vertices[i].normal[:] for i in range(len(me.vertices))])
        print(f"{self.look}: {crowd.tris(o)} triangles")
        ao = crowd.shade(o, set())
        for i in full:
            ao[i] = 0.55 + 0.45 * ao[i]
        for fa, sl in zip(F.faces, F.slot):
            for i in fa:
                if sl == SKIN and sum(x for b, x in F.w[i].items() if "Hand" in b) > 0.5:
                    ao[i] = 0.5 + 0.5 * ao[i]
                elif sl in (SKIRT, OVER, TOP):
                    ao[i] = 0.25 + 0.75 * ao[i]  # it swings away from what hides it here
        strings = [[self.string(k, t) for t in (*AT, 1.0)] for k in range(STRINGS)]
        page = lambda p: [round(c, 4) for c in (p.x, p.z, -p.y)]
        rest = {b: page(T[b]) for b in crowd.BONES if b in T}
        extras = dict(kind=self.look, bones=BONES, joints=crowd.limbs(T), rest=rest, robe=[[page(p) for p in s] for s in strings],
                      face=self.alive, eyes=[round(self.ez, 4), round(-self.ey, 4)], tall=round(self.crown, 3))
        near = (self.look, extras, crowd.arrays(o, ao, BONES))
        keep = lambda p, w, s: 0.35 if w.get("Head", 0) > 0.5 else 0.8
        lo = crowd.lighter(o, self.look + "_mid", MID, keep=keep)
        lo.data.update()
        more = {n: v for n, v in extras.items() if n != "face"}
        mid = (self.look + "_mid", more, crowd.arrays(lo, crowd.shade(lo, set()), BONES))
        cut = crowd.EVERY[self.look][5]
        few = crowd.lighter(self.plain(), self.look + "_low", FEW, keep=lambda p, w, s: 0.3 if w.get("Head", 0) > 0.5 else 0.55 if any("Hand" in b for b in w) else 0.0 if s == SKIRT and any(b.startswith("Robe") for b in w) else 0.9)
        few.data.update()
        low = (self.look + "_low", more, crowd.arrays(few, crowd.shade(few, set()), BONES))
        return hair_cuts.cut(cut, [near, mid], dict(self.where), MOST), low

    def plain(self):
        """For Low and phones: few triangles, no pictures, the hair and the beard one piece each."""
        F, G, b, k = self.F, Mesh(), self.got["body"], self.k
        # The robe is a plain bell with twelve even folds: a thinned one crumples.
        zs, ds = self.bell
        n, picks = 24, [0, 3, 8, 14, len(zs) - 1]
        pts = []
        for r in picks:
            t = r / (len(zs) - 1)
            for s in range(n):
                an = 2 * math.pi * s / n
                own = [ds[r][(round(s * ds.shape[1] / n) + q) % ds.shape[1]] for q in (-2, 0, 2)]
                far = max(own) + (0.004 + 0.022 * smooth(t * 1.1)) * (1 if s % 2 else -1)
                pts.append(Vector((math.cos(an) * far, self.hip.y + math.sin(an) * far, zs[r])))
        f = facing(pts, quads(len(picks), n), lambda p: Vector((0, self.hip.y, p.z)))
        G.add(pts, [self.hung(p) for p in pts], f, [[(0.5, 0.5)] * 4 for _ in f], SKIRT, PLAIN)
        for i, f in enumerate(F.faces):
            if F.slot[i] in (HAIR, RIM, DARK, CORD) or F.slot[i] == 14 or f[0] in self.skirt_ids:
                continue
            slot = F.slot[i]
            if slot == FIXED and F.co[f[0]].z > self.ez - 0.1:  # an eye
                slot = DARK
            if slot == SKIN and max(sum(x for q, x in F.w[v].items() if q.startswith(("Head", "Neck", "Hand", "LowerArm", "Foot", "Toe", "LowerLeg"))) for v in f) < 0.4:
                continue  # under the cloth, which lies less close on it with fewer triangles
            lift = Vector((0, -1 if F.co[f[0]].y < 0.02 else 1, 0)) * (0.009 if slot == OVER else 0)
            G.add([F.co[v] + lift for v in f], [F.w[v] for v in f], [list(range(len(f)))], [F.uv[i]], LEATHER if slot == FIXED else slot, PLAIN)
        co, nose, cy = b["co"], self.nose, self.cy
        if self.jesus:
            pts, f = tube(self.around(self.waist, 16, 0.008), 0.011, 5, closed=True)
            G.add(pts, [{"Hips": 0.5, "Spine": 0.5}] * len(pts), f, [[(0.5, 0.5)] * len(q) for q in f], CORD, PLAIN)

        def grown(takes, off):
            """The head's own faces where `takes`, lifted off it."""
            faces = [f for f in b["faces"] if all(b["w"][i].get("Head", 0) + b["w"][i].get("Neck", 0) > 0.5 and takes(co[i]) for i in f)]
            _, out = crowd.sides(co, faces)
            at = {}
            for f in faces:
                for i in f:
                    at.setdefault(i, len(at))
            pts = [None] * len(at)
            for i, n in at.items():
                pts[n] = co[i] + out[i] * off(co[i])
            G.add(pts, [{"Head": 1.0}] * len(pts), [[at[i] for i in f] for f in faces], [[(0.5, 0.5)] * len(f) for f in faces], HAIR, PLAIN)

        line = self.ez + (0.052 if self.jesus else 0.058) * k  # where it begins over the brow
        grown(lambda p: p.z > line - 0.075 * k * smooth((p.y - (nose.y + 0.05 * k)) / (0.05 * k)) - (0.09 * k if p.y > cy + 0.02 * k else 0), lambda p: 0.012 * k)
        if self.jesus:
            grown(lambda p: p.y < cy + 0.005 * k and p.z < self.ez - (0.066 - 0.03 * smooth((abs(p.x) / k - 0.045) / 0.02)) * k and not (abs(p.z - self.mz) < 0.010 * k and abs(p.x) < 0.028 * k) and p.z > self.chin.z - 0.004 * k,
                  lambda p: 0.009 * k + 0.012 * k * math.exp(-((p.x / (0.03 * k)) ** 2)))
            # The long hair: a curtain round the back of the head, on the shoulders.
            rows, n = 7, 19
            pts, w = [], []
            for r in range(rows):
                t = r / (rows - 1)
                z = self.ez + 0.045 * k - 0.19 * k * t
                for s in range(n):
                    a = math.radians(-22 + 224 * s / (n - 1))
                    wide = (0.088 + 0.012 * math.sin(math.pi * t)) * k
                    pts.append(Vector((math.cos(a) * wide, cy + 0.004 * k + math.sin(a) * wide * 1.12 + 0.012 * t, z)))
                    w.append({"Head": 1 - 0.35 * t, "Neck": 0.35 * t})
            f = facing(pts, quads(rows, n, False), lambda p: Vector((0, cy, p.z)))
            G.add(pts, w, f, [[(0.5, 0.5)] * 4 for _ in f], HAIR, PLAIN)
        o = crowd.build(self.look + "_whole", G)
        m = bmesh.new()
        m.from_mesh(o.data)
        bmesh.ops.remove_doubles(m, verts=m.verts, dist=1e-5)
        m.to_mesh(o.data)
        m.free()
        return o

    def string(self, k, t):
        """Where string `k` of the robe is, `t` of the way down."""
        an, z = 2 * math.pi * k / STRINGS, self.waist + (self.hem - self.waist) * t
        d, o = Vector((math.cos(an), math.sin(an), 0)), Vector((0, self.hip.y, z + 1e-4))
        h = self.skirt_tree.ray_cast(o, d, 1.0)
        return h[0] if h[0] else o + d * 0.25


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--pack", default=os.path.join(HERE, ".bin", "mpfb_pack", "data"))
    ap.add_argument("--out", default=os.path.join(HERE, "..", "web/public/models", "church_party.glb"))
    ap.add_argument("--only", nargs="*")
    ap.add_argument("--blend", default="", help="also keep the scene, to look at")
    a = ap.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])
    pack = os.path.abspath(a.pack)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    try:
        bpy.ops.preferences.addon_enable(module="bl_ext.blender_org.mpfb")
    except Exception as e:  # already on
        print("mpfb:", e)
    joints = crowd.villagers()["man"]["joints"]
    out, low = [], []
    for look in a.only or ("priest", "jesus"):
        two, few = Figure(look, pack, dict(joints)).meshes()
        out += two
        low.append(few)
        for n, _, m, *locks in (*two, few):
            print(f"  {n}: {len(m[7]) // 3} triangles and {locks[0]['n'] if locks else 0} locks, {len(m[0])} points")
    if a.blend:
        bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(a.blend))
    for path, meshes in ((a.out, out), (a.out.replace(".glb", "_low.glb"), low)):
        crowd.write(path, meshes)
        print("WROTE %s %.0f KB" % (path, os.path.getsize(path) / 1024))


if __name__ == "__main__":
    main()
