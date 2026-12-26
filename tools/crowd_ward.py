"""The night shift: the Zombies game's zombies as the staff and the patients of a hospital, for some waves of the
Zombies game (web/shared/crews.mjs, drawn by web/src/world/ward.ts); the usual horde's files are not touched.

    blender -b -P tools/crowd_ward.py -- [--pack tools/.bin/mpfb_pack/data] [--only overall ...] [--out web/public/models]

Seven looks, all adults, on the horde's own skeletons, recordings and hit boxes (web/public/models/zombies.glb): a nurse with wild
dark curls, a mask and a torn hem, and one with blue hair and a syringe far too big; a surgeon with an apron, a head lamp and a cleaver,
and a male nurse in green scrubs, who is also the one that throws cobblestones; a patient in a gown with the drip still on, and one in
pyjamas with a leg and an arm in plaster. The big one is the doctor. The runner, a teenager, is not in here: that one stays as it is.
Made as tools/crowd_beach.py makes the beach crew, and with its helpers: MPFB's bodies as they come, ordinary and of all ages, and its
CC0 assets (male_casualsuit01 and 06 and male_elegantsuit01, cut to pyjamas, scrubs and a white coat); the rest is our own.

Dressed, all of them: dresses and gowns to the knee, shut at the neck, white tights or stockings of thick cotton under them. Those are
the body's own surface in the colour of cloth, and what lies under other clothes isn't there at all (web/src/world/ward.test.mjs looks
that up in the files). No wounds. The syringe and the cleaver are for show: hits, reach and hit boxes are the usual zombies'. No sign
of a real service on anything, a heartbeat line instead.
"""
import argparse
import copy
import math
import os
import sys

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import beach_form as form  # noqa: E402
import cloth_net  # noqa: E402
import crowd  # noqa: E402
import hair_cards  # noqa: E402
import hair_cuts  # noqa: E402
import hand_form  # noqa: E402
import ward_form as own  # noqa: E402
from beach_form import Skin, ironed, packed, rolled, smooth, split, unit  # noqa: E402
from beach_layout import body_place  # noqa: E402
from crowd import ACC, ACC2, BOTTOM, DARK, FRAME, HAIR, LEATHER, LEGS, METAL, PLAIN, SHOES, SKIN, TOP, TYRE, WHITE, M, W  # noqa: E402
from crowd_beach import ARMS, BONES, LEG, ROOT, Look, hang, shade, thin, usual  # noqa: E402
from crowd_layout import FIXED, HANDS, KNIT, SKIN_LAYER, SKIN_RECTS, skin_place  # noqa: E402
from ward_layout import ARMS_M, ARMS_W, BOTH, CLOTH, COTTON, FACE_M, FACE_W, FIRST, GAUZE, GLOVED, GOWN, SECOND, STRIPES, WIDE, picture  # noqa: E402

# kind: MPFB's sliders, its own skin (for where a face's parts lie), the clothes of the pack that fit it, its pictures (arms, face)
PEOPLE = {
    "overall": (dict(M, age=0.62, weight=0.52, muscle=0.5), "mid_m", "kit", (ARMS_M, FACE_M)),
    "shirt": (dict(W, age=0.62, weight=0.55, muscle=0.42), "mid_f", "kit", (ARMS_W, FACE_W)),
    "farmer": (dict(M, age=0.86, weight=0.9, muscle=0.36), "mid_m", "shirt", (ARMS_M, FACE_M)),
    "big": (dict(M, age=0.84, weight=0.66, muscle=0.72), "mid_m", "suit", (ARMS_M, FACE_M)),
}
# Whose hair: the cuts (tools/hair_cuts.py, and one of our own below) with the look that has it. The other look wears a cap over none.
CUTS = {"overall": (("cropped", SECOND),), "shirt": (("wild", FIRST), ("matted", SECOND)), "farmer": (("thin", BOTH),), "big": (("swept", BOTH),)}
# The right hand of who holds something: the look, and how far each finger's joints are bent round it.
HOLDS = {
    "overall": (FIRST, (("index", (52, 74, 44)), ("middle", (56, 78, 46)), ("ring", (58, 78, 46)), ("pinky", (60, 76, 44)), ("thumb", (14, 34, 40)))),
    "shirt": (SECOND, (("index", (36, 52, 34)), ("middle", (40, 54, 34)), ("ring", (42, 54, 34)), ("pinky", (44, 52, 32)), ("thumb", (8, 20, 24)))),
}


def person(kind, base, pack):
    """The body of a kind on its skeleton, whole, with the eyes and what belongs to them; and where its right hand's points are when it
    holds something."""
    sliders, skin, suit, _ = PEOPLE[kind]
    crowd.EVERY["ward"] = (kind, sliders, skin, suit, "derby", None)
    T, usual_ = base["joints"], crowd.HANG

    def made():
        got, S, tips = crowd.person("ward", pack, whole=suit != "suit")
        crowd.fit(got, S, tips, T, kind)
        return got
    got = made()
    if kind in HOLDS:
        crowd.HANG = HOLDS[kind][1]
        got["grip"] = made()["body"]
        crowd.HANG = usual_
    if suit != "suit":  # without toes, as the usual horde: its skeletons have none (the doctor's shoes still ask for them)
        for p in got.values():
            toeless(p["w"])
    return got, T


def toeless(weights):
    for w in weights:
        for s in "LR":
            if "Toe" + s in w:
                w["Foot" + s] = w.get("Foot" + s, 0) + w.pop("Toe" + s)


class Ward(Look):
    """A kind being dressed for the night shift."""

    def __init__(self, kind, got, T, fine, pack):
        super().__init__(kind, {n: p for n, p in got.items() if n != "grip"}, T, fine, pack)
        self.joints, self.grip_ = T, got.get("grip")
        self.c = np.array([0, self.T["Hips"][1] - 0.01])
        self.picture = PEOPLE[kind][3]
        self.held_ = self.whole.weight(*ARMS)

    def upper(self, faces, uv, out=0.0, sleeve=None, wide=0.0):
        """As the beach crew's, but a sleeve that hangs: close to the shoulder and to the arm's upper side, and all its room under the
        arm. (Theirs stands off all round. An arm that is held out, as a zombie's is, has its back below.)"""
        s = super().upper(faces, uv, out, sleeve, 0.0)
        for g in "LR" if wide else "":
            a, b, c_ = (self.T[q + g] for q in ("UpperArm", "LowerArm", "Hand"))
            t, arm = self.along(s.co, g), s.weight("UpperArm" + g, "LowerArm" + g, "Hand" + g)
            axis = np.where((t < 1)[:, None], unit(b - a), unit(c_ - b))
            mid = np.where((t < 1)[:, None], a + (b - a) * t[:, None], b + (c_ - b) * (t - 1)[:, None])
            d = s.co - mid
            d -= axis * (d * axis).sum(1)[:, None]
            r = np.maximum(1e-4, np.linalg.norm(d, axis=1))
            under = np.clip((d[:, 1] * 0.94 - d[:, 0] * (1 if g == "L" else -1) * 0.34) / r, -1, 1)
            room = (1.35 * wide * smooth(-0.2, 1.0, under) + 0.12) * smooth(sleeve[0], sleeve[1], t)
            s.co += d * (room * smooth(0.35, 0.8, arm))[:, None]
        return s

    # ---- Cloth that hangs.
    def girth(self, P, way, more):
        """How far out a cloth round these points hangs, in each of the ways, with so much room: their hull."""
        turn = np.arange(120) * 2 * math.pi / 120
        dirs = np.stack([np.sin(turn), -np.cos(turn)], 1)
        far = ((P[:, :2] - self.c) @ dirs.T).max(0) + more
        return np.min(np.where(way @ dirs.T > 0.05, far[None] / np.maximum(0.05, way @ dirs.T), 9), 1)

    def round(self, many):
        a = np.arange(many) * 2 * math.pi / many
        return a, np.stack([np.sin(a), -np.cos(a)], 1)

    def woven(self, s, per):
        """The places of a cloth that repeats every `per` metres: round the body, and round each sleeve or leg; a whole number of repeats,
        so that it closes behind."""
        T, k, P, arm = self.T, self.k, s.co, s.weight(*ARMS)

        def about(far, along, r):
            many = max(1, round(r * 2 * math.pi / per))
            return np.stack([np.arctan2(far[0], far[1]) / (2 * math.pi) * many, along / per], 1), many
        at = {"": about((P[:, 0] - self.c[0], self.c[1] - P[:, 1]), P[:, 2], 0.2 * k)}
        for g in "LR":
            a, b = T["UpperArm" + g], T["Hand" + g]
            axis = unit(b - a)
            u = unit(np.cross(axis, (0, 1.0, 0)))
            at[g] = about(((P - a) @ np.cross(axis, u), (P - a) @ u), (P - a) @ axis, 0.075 * k)
        out = []
        for f in s.faces:
            q, many = at[("L" if P[f][:, 0].mean() > 0 else "R") if arm[f].mean() > 0.6 else ""]
            q = q[f].copy()
            q[:, 0] += np.where(q[:, 0] < q[:, 0].max() - many / 2, many, 0)
            out.append([tuple(map(float, x)) for x in q])
        return out

    def cloth(self, s, slot, who, sort):
        """A garment of a cloth of our own."""
        self.add(s, slot, who, picture(sort, PLAIN), self.woven(s, WIDE[sort]))

    def skirt(self, top, hem, room, many, rows, waves=(0.03, 7, 0.02), round_=None):
        """A skirt from `top` to `hem`: rings round what is in it, with folds that open downward. `round_`: what else it hangs over."""
        k, hip = self.k, self.T["UpperLegL"][2]
        a, way = self.round(many)
        body = self.whole.co[self.held_ < 0.1]
        body = body if round_ is None else np.concatenate([body, round_])
        rings, wide = [], None
        for n, z in enumerate(np.linspace(top, hem, rows)):
            t = n / (rows - 1)
            r = self.girth(body[np.abs(body[:, 2] - z) < 0.03 * k], way, (room[0] + (room[1] - room[0]) * t) * k)
            wide = r if wide is None else np.maximum(r, wide * (0.985 if z > hip else 1.0))
            rings.append(np.column_stack([self.c + way * (wide * (1 + waves[0] * t * np.sin(a * waves[1] + 0.7) + waves[2] * t * np.sin(a * 3)))[:, None], np.full(many, z)]))
        return rings

    def sheet(self, rings, loop=True, shins=0.95):
        """Rings (or rows) of points as cloth that goes with the hips and the legs."""
        co, many, hip = np.concatenate(rings), len(rings[0]), self.T["UpperLegL"][2]
        faces = form.outward(co, form.grid(len(rings), many, loop), lambda p: np.array([*self.c, p[2]]))
        s = Skin(co, [self.trunk(p[2]) if p[2] > hip + 0.08 else {"Hips": 1.0} for p in co], faces, [[(0, 0)] * 4 for _ in faces])
        self.hung(s, shins)
        return s

    def trunk(self, z):
        """What a cloth that hangs round the trunk goes with at a height: the hips and the back, higher up more and more the chest."""
        q = float(smooth(self.T["Spine"][2] + 0.06 * self.k, self.T["Chest"][2] - 0.02 * self.k, z))
        return {b: x for b, x in (("Hips", 0.6 * (1 - q)), ("Spine", 0.4 * (1 - q)), ("Chest", q)) if x > 0}

    def shut(self, ring, who, slot, deep=(0.05, 0.09)):
        """A skirt shut inside, a little above its hem: nothing to see from below."""
        k, many = self.k, len(ring)
        deep = deep if self.fine else (0.015, 0.04)
        mid = np.array([*self.c, 0])
        s = self.sheet([ring, (ring - mid) * [0.93, 0.93, 1] + mid + [0, 0, deep[0] * k], (ring - mid) * [0.001, 0.001, 1] + mid + [0, 0, deep[1] * k]])
        w = s.w[:many]
        whole = {b: sum(x.get(b, 0) for x in w) / many for b in sorted({b for x in w for b in x})}
        s.w[2 * many:] = [dict(whole) for _ in range(many)]
        self.add((s.co, s.w, form.grid(3, many, True)), [slot if n < many else DARK for n in range(2 * many)], who)

    def drawn_in(self, s, ring, z, over=0.12):
        """An upper part drawn in (or let out) towards its lower end at `z`, so that it meets the skirt's first ring."""
        k, c = self.k, self.c
        a, _ = self.round(len(ring))
        d = s.co[:, :2] - c
        r, at = np.linalg.norm(d, axis=1), np.arctan2(d[:, 0], -d[:, 1])
        girth = np.interp(at, np.concatenate([a - 2 * math.pi, a, a + 2 * math.pi]), np.tile(np.linalg.norm(ring[:, :2] - c, axis=1), 3))
        draw = (1 - smooth(z + 0.02 * k, z + over * k, s.co[:, 2])) * (s.weight(*ARMS) < 0.3)
        s.co[:, :2] = c + d * (1 + draw * (girth / np.maximum(1e-6, r) - 1))[:, None]

    def belt(self, ring, z, wide, slot, who, thick=0.005, off=0.006):
        c = self.c
        a, way = self.round(len(ring))
        r = np.linalg.norm(ring[:, :2] - c, axis=1)
        for _ in range(4):  # drawn tight: no corner in it
            r = np.maximum(r, 0.5 * r + 0.25 * (np.roll(r, 1) + np.roll(r, -1)))
        P, N = np.column_stack([c + way * (r + off)[:, None], np.full(len(a), z)]), np.column_stack([way, 0 * a])
        self.add(form.strap(np.concatenate([P, P[:1]]), np.concatenate([N, N[:1]]), wide, thick), slot, who, bone={"Hips": 0.4, "Spine": 0.6})

    def cut(self, s, want, *fields):
        """What of a surface lies inside all these lines (each below 0 there), thinned to `want` triangles."""
        s = form.roughly(s, *fields)
        s = thin(s, {"body": want}, 0.4 + 0.55 * smooth(0.0, 0.03, np.min([np.abs(q(s)) for q in fields], 0)))
        for n, q in enumerate(fields):
            s = split(s, q(s), f"cut{n}")
        return packed(s.of(n for n, on in enumerate(zip(*(s.marks[f"cut{m}"] for m in range(len(fields))))) if all(on)))

    def sleeves(self, short):
        """The line where the sleeves end."""
        return lambda s: self.arms(s, lambda t: (t - short) * 0.25 * self.k, 0.35)

    def above(self, z):
        """The line across the trunk at a height, the arms not counted."""
        return lambda s: np.where(s.weight(*ARMS) < 0.3, z - s.co[:, 2], -0.2)

    def eased(self, s, how=0.8, rounds=25):
        rim = s.rim()
        ironed(s, np.where([i in rim for i in range(len(s.co))], 0.0, how), rounds)
        return s

    def legs_in(self, faces, uv, wide, cut, want, slot, like, who, low=None):
        """Trousers of the pack, hanging wider (`wide`: outward, inward, front and back), what of them lies inside `cut`."""
        T, c = self.T, self.got["cloth"]
        co = np.array([p[:] for p in c["co"]])
        g = np.where(co[:, 0] > 0, 1.0, -1.0)
        t = np.clip(self.down(co), -0.3, 1.0) + np.clip(self.down(co, "LowerLeg", "Foot"), 0, 1)
        hip, knee, foot = (T[b + "L"] for b in ("UpperLeg", "LowerLeg", "Foot"))
        mid = np.where((t < 1)[:, None], hip + (knee - hip) * t[:, None], knee + (foot - knee) * (t - 1)[:, None])
        mid[:, 0] *= g
        k = smooth(-0.2, 0.8, t)
        d = co - mid
        out = d[:, 0] * g > 0
        co[:, 0] += d[:, 0] * k * np.where(out, wide[0], wide[1])
        co[:, 1] += d[:, 1] * k * wide[2]
        s = Skin(co, c["w"], [c["faces"][n] for n in faces], [uv(c["uv"][n]) for n in faces])
        s = self.cut(packed(s), want, cut)
        if low is not None:  # it falls on the shoes
            s.co[:, 2] = np.maximum(s.co[:, 2], low)
        self.add(s, slot, who, like, None if like >= 0 and like < 64 else self.woven(s, WIDE[STRIPES]))
        return s

    # ---- Skin.
    def dress_skin(self, legs=None, sleeve=None, glove=None, neck=0.0, other=None, tights=LEGS):
        """The figure's own surface: head, neck and hands; the arms from the sleeves on; from `legs` down the legs, as tights: cloth, no skin.
        `glove`: from how far down the arm the first look has rubber gloves on; `other(face's points)`: who else shows a bit of an arm."""
        s, T, k = self.s, self.T, self.k
        lines = {}
        if legs is not None:
            lines["legs"] = lambda s: np.where(s.weight(*LEG) > 0.02, s.co[:, 2] - legs, -0.2)
        if sleeve is not None:
            lines["sleeve"] = lambda s: self.arms(s, lambda t: (sleeve - t) * 0.25 * k)
        if glove is not None:
            lines["glove"] = lambda s: self.arms(s, lambda t: (glove - t) * 0.22 * k)
        for name, line in lines.items():
            s = split(s, line(s), name)
        self.s = s
        leg, arm = s.weight(*LEG), s.weight(*ARMS)
        holds = HOLDS.get(self.kind)
        shoes = getattr(self, "in_shoe", lambda P: False)

        def give(n, sort):
            f = s.faces[n]
            on = {a: s.marks[a][n] for a in lines}
            worn = glove is not None and on["glove"]
            if sort in ("left", "right"):
                who = {FIRST: SECOND, SECOND: FIRST}[holds[0]] if holds and sort == "right" else GLOVED if glove is not None else BOTH
                return SKIN, HANDS, who
            if sort == "head":
                return SKIN, picture(self.picture[1]), BOTH
            if min(leg[f]) > 0.5:
                return (tights, picture(COTTON, PLAIN), BOTH) if legs is not None and on["legs"] and not shoes(s.co[f]) else None
            if min(arm[f]) > 0.5:
                return (SKIN, picture(self.picture[0]), GLOVED if worn else BOTH if other is None or worn else other(s.co[f])) if sleeve is not None and on["sleeve"] and self.along(s.co[f], "L" if s.co[f][:, 0].mean() > 0 else "R").mean() > sleeve else None
            c = s.co[f].mean(0) - T["Neck"]
            return (SKIN, picture(self.picture[0]), BOTH) if c[2] > -(0.03 + neck) * k and np.hypot(c[0], c[1]) < 0.088 * k + max(0.0, c[2]) else None  # (not the shoulders' tops)
        if sleeve is not None:  # inside a sleeve the arm keeps off it
            for g in "LR":
                a, b = T["UpperArm" + g], T["LowerArm" + g]
                t, axis = self.along(s.co, g), unit(b - a)
                d = s.co - a
                d -= axis * (d @ axis)[:, None]
                s.co -= d * (0.17 * (1 - smooth(sleeve + 0.13, sleeve + 0.22, t)) * (s.weight("UpperArm" + g) > 0.5))[:, None]
        self.skin(give)

    def closed_hand(self, many):
        """The right hand of who holds something, closed round it."""
        who = HOLDS[self.kind][0]
        w = self.whole
        s = packed(Skin([p[:] for p in self.grip_["co"]], w.w, w.faces, w.uv, w.marks).of(n for n, a in enumerate(w.marks["sort"]) if a == "right"))
        rim = s.rim()
        s = thin(s, {"right": many}, np.array([0.0 if i in rim else 0.9 for i in range(len(s.co))]))
        glove = who == FIRST and self.kind == "overall"
        self.add(s, ACC2 if glove else SKIN, who, PLAIN if glove else HANDS, [crowd.hand_place(u, True) for u in s.uv])

    def grip(self):
        """Where what the closed hand holds goes: the middle, its way out past the thumb, the way the hand points, and how thick it may be."""
        h, b = hand_form.Hand(), self.grip_
        at = {v: i for i, v in enumerate(b["was"])}
        ids = np.array(sorted(h.points))
        P = np.array([p[:] for p in b["co"]])

        def joint(p):
            near = ids[np.argsort(np.linalg.norm(h.pts[ids] - p, axis=1))[:8]] + hand_form.MIRROR
            return P[[at[v] for v in near if v in at]].mean(0)
        J = np.array([[joint(p) for p in h.fingers[f][0]] for f in (2, 3, 4, 5)])
        axis = unit(J[0].mean(0) - J[3].mean(0))
        ahead = unit(J[:, 0].mean(0) - self.T["HandR"])
        u = unit(ahead - axis * (ahead @ axis))
        v = np.cross(axis, u)
        Q = J.reshape(-1, 3)
        m = Q.mean(0)
        x, y = (Q - m) @ u, (Q - m) @ v
        a, c_, d = np.linalg.lstsq(np.column_stack([2 * x, 2 * y, np.ones(len(x))]), x * x + y * y, rcond=None)[0]
        r = math.sqrt(max(0, d + a * a + c_ * c_))
        return m + u * a + v * c_, axis, u, r - 0.0095 * self.k

    # ---- What several of them wear.
    def front(self, tree, x, z, way=1):
        """The clothes' front there (`way` -1: their back), and the way it looks."""
        hit = tree.ray_cast(Vector((x, -2.0 * way, z)), Vector((0, way, 0)), 4)
        if hit[0] is None:
            return np.array([x, -0.15 * way, z]), np.array([0, -1.0 * way, 0])
        n = np.array(hit[1][:])
        return np.array(hit[0][:]), n * (-1 if n[1] * way > 0 else 1)

    def badge(self, tree, x, z, who, bone="Chest", size=1.0):
        """A plain card with a heartbeat line on it, on a clip."""
        k = self.k * size
        p, n = self.front(tree, x, z)
        n = unit(n + [0, -0.6, 0.0])
        u = unit(np.cross((0, 0, 1.0), -n))
        v = np.cross(u, n) * -1
        v = v if v[2] > 0 else -v
        R = np.stack([u, -n, v], 1)
        put = lambda q, off=0.0: np.asarray(q, float) * k @ R.T + p + n * (0.007 + off) * k
        co, faces = own.slab([[(a, 0, b) for a in (-0.026, 0.026)] for b in (0.018, -0.018)], 0.003)
        self.add((put(co), faces), FRAME, who, bone=bone)
        if self.fine:
            self.add(own.beat(lambda a, b: (put((a, 0, b), 0.0006), n), 0.042 * k, 0.012 * k, 0.0032 * k, 0.0006), ACC, who, bone=bone)
            self.add(form.ball(put((0, 0, 0.022)), 0.005 * k, 6, 4), METAL, who, bone=bone)

    def clogs(self, who, slot=SHOES):
        """Clogs with a thick sole and a strap behind the heel."""
        T, k, fine = self.T, self.k, self.fine
        for g in "LR":
            x = 1 if g == "L" else -1
            foot = self.foot(g)
            shoe = form.round_a_foot(foot, T, g, 0, 0.0095 * k, 14 if fine else 7, fine, front=0.008 * k)
            shoe.co[:, 2] = np.maximum(shoe.co[:, 2], 0.012)
            self.add(shoe, slot, who, uv=self.none(shoe))
            if fine:
                self.add(rolled(shoe, None, 0.010, 0.004, rows=2, where=shoe.co[:, 2] > 0.02), slot, who)
            low = np.concatenate([shoe.co[shoe.co[:, 2] < 0.05], foot.co[foot.co[:, 2] < 0.03]])
            self.add(form.sole(low, 0.004, 0.0, 0.024, 18 if fine else 10), slot, who, bone="Foot" + g)
            if fine:
                a, tree = T["Foot" + g], foot.tree()
                P, N = [], []
                for q in np.linspace(-1.9, 1.9, 11):  # round the heel, from one side of the shoe to the other
                    d = np.array([math.sin(q), math.cos(q), 0.0])
                    o = np.array([a[0], a[1] + 0.004, 0.052 * k + 0.012 * (1 - math.cos(q)) * k * -0.5])
                    hit = tree.ray_cast(Vector(o + d * 0.16), Vector(-d), 0.16)
                    P.append((np.array(hit[0][:]) if hit[0] is not None else o + d * 0.035) + d * 0.004)
                    N.append(d)
                self.add(form.strap(P, N, 0.014 * k, 0.0035), slot, who, bone="Foot" + g)
                self.add(form.joined(*(form.ball(P[i] + N[i] * 0.004, 0.005 * k, 6, 4) for i in (0, -1))), METAL, who, bone="Foot" + g)
            del x

    def nurse_shoes(self, who):
        """Flat white shoes, open over the instep."""
        T, k, fine = self.T, self.k, self.fine
        for g in "LR":
            foot = self.foot(g)
            shoe = form.round_a_foot(foot, T, g, 0.15 * k, 0.0068 * k, 16 if fine else 8, fine)
            f = unit((T["Toe" + g] - T["Foot" + g]) * [1, 1, 0])
            low = shoe.co[shoe.co[:, 2] < 0.05 * k] @ f
            along = lambda P, lo=low.min(), hi=low.max(): (P @ f - lo) / (hi - lo)
            shoe = own.flat_shoe(shoe, along, [(0.0, 0.066 * k), (0.25, 0.056 * k), (0.52, 0.045 * k), (0.60, 0.07 * k), (0.66, 0.2 * k), (1.0, 0.2 * k)])
            self.add(shoe, SHOES, who, uv=self.none(shoe))
            if fine:
                self.add(rolled(shoe, None, 0.006, 0.0026, rows=2, where=shoe.co[:, 2] > 0.03), SHOES, who)
            self.add(form.sole(shoe.co[shoe.co[:, 2] < 0.03], 0.003, 0.0, 0.015, 18 if fine else 10), DARK if False else WHITE, who, bone="Foot" + g)

    def round_neck(self, s, wide, slot, who, thick=0.005, up=0.8, many=(22, 11)):
        """A band along the opening at the neck: a low collar that closes it. `up`: how much it stands."""
        T, k = self.T, self.k
        ids = form.traced(s, T["Neck"] + np.array([0, 0, 0.02 * k]))
        line = form.spaced(s.co[ids], many[0] if self.fine else many[1], True)
        mid = np.append(line[:-1, :2].mean(0), 0)
        out = unit((line - mid) * [1, 1, 0])
        tree = self.whole.tree()
        P = []
        for p, n in zip(line, out):
            q = p + [0, 0, wide * 0.32 * up]
            hit = tree.find_nearest(Vector(q))
            m = np.array(hit[0][:])
            P.append(q + n * max(0.0, 0.004 * k - (q - m) @ n))  # never in the neck
        self.add(Skin(*(lambda q: (q[0], form.of_nearest(s, q[0], s.tree()), q[1], [[(0, 0)] * 4] * len(q[1])))(form.strap(P, unit(out + [0, 0, 0.35 * (1 - up)]), wide, thick))), slot, who)
        return line


# ---- The two nurses: wild curls, a mask and a torn hem; blue hair and the syringe.
def nurses(L):
    T, k, fine, head = L.T, L.k, L.fine, L.head
    c = L.got["cloth"]
    high = np.array([sum(v for _, v in u) / len(u) > 0.58 for u in c["uv"]])
    waist, knee, SHORT = T["Spine"][2] + 0.035 * k, T["LowerLegL"][2], 0.66
    hem, torn = knee - 0.035 * k, knee + 0.045 * k  # the whole dress' lower edge, and where the torn one's begins
    many = 32 if fine else 14
    # The skirt first: the rest is drawn in to it.
    rings = L.skirt(waist + 0.02, hem, (0.016, 0.055), many, 9 if fine else 5)
    at = [r for r in rings if r[0][2] > torn + 0.02]
    a, way = L.round(many)
    edge = at[-1] + (rings[-1] - at[-1]) * ((at[-1][0][2] - torn) / (at[-1][0][2] - hem))
    skirt = L.sheet(at + [edge])
    L.cloth(skirt, TOP, BOTH, COTTON)
    L.shut(edge, BOTH, TOP)
    L.cloth(L.sheet([edge, rings[-1]]), TOP, SECOND, COTTON)
    if fine:
        L.cloth(L.sheet([rings[-1] + [0, 0, 0.014], rings[-1] + np.column_stack([way * 0.0025, 0 * a + 0.013]), rings[-1] + np.column_stack([way * 0.0025, 0 * a - 0.002])]), TOP, SECOND, COTTON)
    # The torn one: rags of all lengths, some gone altogether.
    rnd = np.random.default_rng(5)
    two = 3 if fine else 1
    b = np.arange(many * two) / two
    turn = lambda ring: np.stack([np.interp(b, np.arange(many + 1), np.append(ring[:, i], ring[0, i])) for i in range(3)], 1)
    top_, low_ = turn(edge), turn(rings[-1])
    long = np.interp(b, np.arange(many + 1), (lambda q: np.append(q, q[0]))(rnd.uniform(0.35, 1.25, many))) * np.where(np.arange(len(b)) % 2, 1.0, rnd.uniform(0.35, 0.9, len(b)))
    long[(np.abs(b / many - 0.09) < 0.035) | (np.abs(b / many - 0.62) < 0.03)] *= 0.12  # torn up to the skirt
    rag = top_ + (low_ - top_) * long[:, None]
    rag[:, :2] += unit(rag[:, :2] - L.c) * (rnd.uniform(-0.008, 0.012, len(b)) * k)[:, None]
    L.cloth(L.sheet([top_, rag]), TOP, FIRST, COTTON)
    # The dress' upper part: closed up to the neck, short sleeves with a cuff.
    top = L.eased(L.upper(np.flatnonzero(high), L.kit, 0.008 * k, (0.1, SHORT), 0.30), 0.8, 30)
    L.drawn_in(top, rings[0], waist)
    top = L.cut(top, 1250 if fine else 330, L.sleeves(SHORT), L.above(waist))
    L.add(top, TOP, BOTH, CLOTH)
    arm = top.weight("UpperArmL", "UpperArmR", "LowerArmL", "LowerArmR") > 0.5
    if fine:
        L.add(rolled(top, None, 0.022 * k, 0.004, where=arm), WHITE, BOTH)
    L.belt(rings[0], waist + 0.004, 0.036 * k, ACC2, BOTH)
    line = L.round_neck(top, 0.026 * k, WHITE, BOTH)
    # The zip from the neck to the hem, with its puller.
    worn = form.trees(top, skirt)
    zs = np.linspace(line[:, 2][line[:, 1] < line[:, 1].mean()].min() + 0.004, torn + 0.01, 16 if fine else 7)
    P, N = zip(*(L.front(worn, 0.0, z) for z in zs))
    P, N = form.laid_on(np.array(P), np.array(N), worn, 0.013 * k, 0.001)
    P[np.abs(zs - waist) < 0.03 * k, 1] -= 0.010
    band = form.strap(P, N, 0.013 * k, 0.0022)
    goes = [b_ if z > waist else a_ for z, a_, b_ in zip(P[:, 2], form.of_nearest(skirt, P, skirt.tree()), form.of_nearest(top, P, top.tree()))]
    L.add(Skin(band[0], [dict(w) for w in goes] * 4, band[1], [[(0, 0)] * 4] * len(band[1])), ACC, BOTH)
    if fine:
        p, n = P[1], N[1]
        L.add(form.joined(form.tube([p + n * 0.004, p + n * 0.007 - [0, 0, 0.026 * k]], 0.0028 * k, 5), form.ball(p + n * 0.007 - [0, 0, 0.03 * k], (0.005 * k, 0.003 * k, 0.007 * k), 6, 4)), METAL, BOTH, bone="Chest")
    L.badge(worn, 0.082 * k, T["Chest"][2] + 0.075 * k, BOTH)
    # Tights to where the skirt is shut, and flat shoes.
    f = {g: unit((T["Toe" + g] - T["Foot" + g]) * [1, 1, 0]) for g in "LR"}
    L.in_shoe = lambda P: P[:, 2].max() < 0.03 * k
    L.lighten(2300 if fine else 640, 2850 if fine else 600, 520 if fine else 110)
    L.dress_skin(torn + 0.07 * k, SHORT - 0.2)
    del f
    L.closed_hand(520 if fine else 110)
    L.nurse_shoes(BOTH)
    # Caps on their hair, the mask of one, the syringe of the other.
    cap, edge_, at_ = own.nurse_cap(head, 20 if fine else 10, lift=0.016 * k, wide=0.074 * k, high=0.060 * k, fine=fine)
    L.add(cap, WHITE, BOTH, HATTED, bone="Head")
    if fine:
        L.add(edge_, ACC, BOTH, bone="Head")
    L.add(own.beat(at_, 0.085 * k, 0.017 * k, 0.0046 * k, 0.001), ACC, BOTH, bone="Head")
    cloth, loops = own.face_mask(head, 13 if fine else 7, 7 if fine else 4)
    L.add(cloth, BOTTOM, FIRST, bone="Head")
    if fine:
        L.add(loops, WHITE, FIRST, bone="Head")
    o, axis, ahead, r = L.grip()
    print(f"    the syringe's barrel is {r * 100:.1f} cm thick (half)")
    put = own.held(1.0, o, axis, ahead)
    for shape, slot in zip(own.syringe(min(r, 0.030 * k), fine), (FRAME, TYRE, WHITE, DARK, METAL)):
        L.add((put(shape[0]), shape[1]), slot, SECOND, bone="HandR")


# ---- The theatre: a surgeon with an apron, a cap, a head lamp and a cleaver; a male nurse in green scrubs.
def theatre(L):
    T, k, fine, head = L.T, L.k, L.fine, L.head
    c = L.got["cloth"]
    high = np.array([sum(v for _, v in u) / len(u) > 0.58 for u in c["uv"]])
    hip, SHORT = T["UpperLegL"][2], 0.7
    low = hip - 0.055 * k
    # Trousers, and over them a tunic with wide short sleeves.
    trousers = L.legs_in(np.flatnonzero(~high), L.kit, (0.30, 0.10, 0.28), lambda s: np.maximum(s.co[:, 2] - (hip + 0.06 * k), 0.045 * k - s.co[:, 2]), 1500 if fine else 420, BOTTOM, CLOTH, BOTH)
    top = L.eased(L.upper(np.flatnonzero(high), L.kit, 0.012 * k, (0.1, SHORT), 0.42), 0.8, 25)
    trunk = top.weight(*ARMS) < 0.4
    hang(top, low - 0.02 * k, trunk, (0, T["Hips"][1]))
    level = lambda s: np.where(s.weight(*ARMS) < 0.4, low + 0.010 * k * np.sin(2.3 * np.arctan2(s.co[:, 0], -s.co[:, 1]) + 0.8) - s.co[:, 2], -0.2)
    top = L.cut(top, 1900 if fine else 470, L.sleeves(SHORT), level)
    near = smooth(hip + 0.15 * k, hip + 0.02 * k, top.co[:, 2]) * (top.weight(*ARMS) < 0.4)
    goes = form.of_nearest(L.whole, top.co, L.whole.tree())
    for i in np.flatnonzero(near > 0):  # at the hips it goes where the trousers go
        q = float(near[i]) * 0.85
        top.w[i] = {b: top.w[i].get(b, 0) * (1 - q) + goes[i].get(b, 0) * q for b in sorted({*top.w[i], *goes[i]})}
    top.co[:, :2] += unit(top.co[:, :2] - [0, T["Hips"][1]]) * near[:, None] * 0.012 * k
    L.add(top, TOP, BOTH, CLOTH)
    if fine:
        L.add(rolled(top, None, 0.016 * k, 0.003, rows=2, where=top.co[:, 2] < T["Neck"][2] - 0.06 * k), TOP, BOTH)
    worn = form.trees(top, trousers)
    # The V at the neck: its band, and the vest one sees in it.
    line = L.round_neck(top, 0.020 * k, WHITE, BOTH, up=0.3)
    tip, half = line[:, 2].min() - 0.085 * k, 0.062 * k
    start = line[:, 2].min() + 0.012 * k
    for g in (1, -1):
        P, N = zip(*(L.front(worn, g * half * (1 - t) + 0.002 * g, start + (tip - start) * t) for t in np.linspace(0, 1, 6 if fine else 3)))
        P, N = form.laid_on(np.array(P), np.array(N), worn, 0.017 * k, 0.0012)
        band = form.strap(P, N, 0.017 * k, 0.003)
        L.add(Skin(band[0], form.of_nearest(top, band[0], top.tree()), band[1], [[(0, 0)] * 4] * len(band[1])), ACC, BOTH)
    if fine:
        rows = [[L.front(worn, x * half * (1 - t), start - 0.004 + (tip - start) * t)[0] + (0, -0.0016, 0) for x in (-1, -0.5, 0, 0.5, 1)] for t in np.linspace(0, 0.96, 5)]
        co = np.concatenate(rows)
        L.add((co, form.of_nearest(top, co, top.tree()), form.outward(co, form.grid(5, 5, False), (0, 1.0, T["Chest"][2]))), WHITE, BOTH)
        # A pocket on the breast.
        rows = [[L.front(worn, 0.088 * k + x * 0.036 * k, T["Chest"][2] + z * k)[0] + (0, -0.0028, 0) for x in (-1, 0, 1)] for z in (0.055, 0.02, -0.02)]
        co = np.concatenate(rows)
        L.add((co, form.of_nearest(top, co, top.tree()), form.outward(co, form.grid(3, 3, False), (0, 1.0, T["Chest"][2]))), TOP, SECOND)
        L.add(form.joined(*(form.tube([L.front(worn, x * k, T["Chest"][2] + 0.052 * k)[0] + (0, -0.006, 0), L.front(worn, x * k, T["Chest"][2] + 0.078 * k)[0] + (0, -0.007, 0)], 0.0034 * k, 5) for x in (0.076, 0.088))), ACC2, SECOND, bone="Chest")
    L.badge(worn, -0.085 * k, T["Chest"][2] + 0.04 * k, SECOND)
    L.lighten(1500 if fine else 420, 2850 if fine else 600, 520 if fine else 110)
    L.in_shoe = lambda P: P[:, 2].max() < 0.02 * k
    L.dress_skin(0.075 * k, SHORT - 0.2, glove=1.45, tights=LEGS)
    L.closed_hand(520 if fine else 110)
    L.clogs(BOTH)
    if fine:  # the gloves' ends
        s = L.s
        L.add(rolled(s, s.marks["glove"], 0.012, 0.0024, rows=2, where=s.weight("LowerArmL", "LowerArmR") > 0.5), ACC2, FIRST)
    # The surgeon's apron: from the chest to under the knees, tied behind; the clothes of both hang in it.
    A = 11 if fine else 6
    cloth = np.concatenate([top.co[top.weight(*ARMS) < 0.3], trousers.co, L.whole.co[L.held_ < 0.1]])
    z_top, z_low = T["Chest"][2] + 0.075 * k, T["LowerLegL"][2] - 0.10 * k
    rows, wide = [], None
    for n, z in enumerate(np.linspace(z_top, z_low, 10 if fine else 5)):
        half = np.interp(z, (z_low, hip, T["Spine"][2], z_top), (1.15, 1.35, 1.25, 0.52))
        room = ((0.010 if fine else 0.027 + 0.018 * float(smooth(T["Spine"][2], T["Chest"][2], z))) + 0.010 * math.exp(-((z - hip) / (0.09 * k)) ** 2)) * k  # over the tunic's hem a little more
        q = np.linspace(-half, half, A)
        way = np.stack([np.sin(q), -np.cos(q)], 1)
        full = np.linspace(-1.35, 1.35, 31)
        now = L.girth(cloth[np.abs(cloth[:, 2] - z) < 0.035 * k], np.stack([np.sin(full), -np.cos(full)], 1), room)
        if wide is not None:
            now = np.maximum(now, wide * (0.95 if z > hip else 1.0))
        wide = now
        r = np.interp(q, full, now) * (1 + 0.02 * np.sin(q * 6 + 0.5) * smooth(hip, z_low, z))
        rows.append(np.column_stack([L.c + way * r[:, None], np.full(A, z)]))
    apron = L.sheet(rows, False)
    top_ = {"Chest": 1.0}
    for i, p in enumerate(apron.co):  # its bib goes with the chest
        q = float(smooth(T["Spine"][2] - 0.02, T["Chest"][2], p[2]))
        apron.w[i] = {b: x for b, x in {**{b: w * (1 - q) for b, w in apron.w[i].items()}, "Chest": q + apron.w[i].get("Chest", 0) * (1 - q)}.items() if x > 0}
    L.add(apron, FRAME, FIRST, uv=L.none(apron))
    # What of the tunic and of the trousers' top lies under it is there for the other one only: bent back, or a leg forward, it came through.
    F = L.F
    P = np.array([p[:] for p in F.co])
    far = np.abs(np.arctan2(P[:, 0] - L.c[0], L.c[1] - P[:, 1]))
    under = (far < np.interp(P[:, 2], (z_low, hip, T["Spine"][2], z_top), (1.15, 1.35, 1.25, 0.52)) - 0.05) & (P[:, 2] < z_top - 0.012 * k)
    thigh = under & (P[:, 2] > hip - (0.13 if fine else 0.27) * k)
    for n, f in enumerate(F.faces):
        for slot, there in ((TOP, under), (BOTTOM, thigh)):
            if F.slot[n] == slot + 16 * BOTH and there[list(f)].all():
                F.slot[n] = slot + 16 * SECOND
    if fine:
        L.add(rolled(apron, None, 0.011 * k, 0.003, rows=2), FRAME, FIRST)
    w, up = L.whole, L.whole.weight("Head")  # (without the head: a strap is laid on the outermost there is, and that was its chin)
    body = form.trees(top, packed(w.of(n for n, f in enumerate(w.faces) if up[f].max() < 0.3)))
    half_ = []
    for t in np.linspace(0, 1, 9 if fine else 5):  # its strap: from the bib's corner over the shoulder and round behind the neck
        x = np.interp(t, (0, 0.5, 0.75, 1), (rows[0][-1][0], 0.078 * k, 0.058 * k, 0.0))
        o = np.array([x, T["Neck"][1] + 0.012 * k, np.interp(t, (0, 0.5, 1), (rows[0][-1][2], T["Neck"][2] - 0.075 * k, T["Neck"][2] - 0.035 * k))])
        up_ = np.interp(t, (0, 0.5, 1), (0.0, 1.45, 2.75))
        d = np.array([0.0, -math.cos(up_), math.sin(up_)])
        hit = body.ray_cast(Vector(o + d * 0.3), Vector(-d), 0.3)
        half_.append((np.array(hit[0][:]) if hit[0] is not None else o + d * 0.1) + d * 0.004)
    cord = np.array(half_ + [p * [-1, 1, 1] for p in half_[-2::-1]])
    mids = np.array([0, T["Neck"][1] + 0.012 * k, T["Neck"][2] - 0.075 * k])
    P, N = form.laid_on(cord, unit(cord - mids), body, 0.015 * k, 0.001)
    L.add(form.strap(P, N, 0.015 * k, 0.0025), FRAME, FIRST, bone=top_)
    z = T["Spine"][2] + 0.01 * k
    q = np.linspace(1.2, 2 * math.pi - 1.2, 14 if fine else 7)
    way = np.stack([np.sin(q), -np.cos(q)], 1)
    r = L.girth(cloth[np.abs(cloth[:, 2] - z) < 0.03 * k], way, 0.006 * k)
    P = np.column_stack([L.c + way * r[:, None], np.full(len(q), z)])
    L.add(form.strap(P, np.column_stack([way, 0 * q]), 0.018 * k, 0.003), FRAME, FIRST, bone={"Hips": 0.3, "Spine": 0.7})
    if fine:
        knot = P[len(P) // 2] + (0, 0.008, 0)
        L.add(form.joined(form.ball(knot, (0.013 * k, 0.009 * k, 0.012 * k), 7, 4), *(form.strap([knot, knot + np.array([g * 0.03, 0.010, -0.045]) * k, knot + np.array([g * 0.036, 0.012, -0.13 - 0.02 * g]) * k], [(0, 1, 0.1)] * 3, 0.016 * k, 0.0025) for g in (1, -1)),
                          *(form.strap([knot, knot + np.array([g * 0.04, 0.012, 0.018]) * k, knot + np.array([g * 0.062, 0.010, -0.006]) * k, knot + np.array([g * 0.03, 0.012, -0.012]) * k], [(0, 1, 0.1)] * 4, 0.015 * k, 0.0025) for g in (1, -1))), FRAME, FIRST, bone={"Hips": 0.3, "Spine": 0.7})
    # Cap, mask and lamp; the other's mask hangs under the chin.
    (co, faces), ties = own.theatre_cap(head, 24 if fine else 12, 7 if fine else 5)
    L.add((co, faces), WHITE, FIRST, bone="Head")
    if fine:
        L.add(ties, WHITE, FIRST, bone="Head")
    cloth_, loops = own.face_mask(head, 13 if fine else 7, 7 if fine else 4)
    L.add(cloth_, LEATHER, FIRST, bone="Head")
    if fine:
        L.add(loops, WHITE, FIRST, bone="Head")
    for part, slot in zip(own.lamp(head, BVHTree.FromPolygons([tuple(p) for p in co], faces), fine=fine), (DARK, DARK, TYRE)):
        L.add(part, slot, FIRST, bone="Head")
    o, axis, ahead, r = L.grip()
    print(f"    the cleaver's handle is {r * 100:.1f} cm thick (half)")
    put = own.held(1.12 * k, o, axis, np.cross(ahead, axis))
    for shape, slot in zip(own.cleaver(min(0.017, max(0.013, r / 1.12 / k)), fine), (METAL, LEATHER, METAL, DARK)):
        if shape is not None:
            L.add((put(shape[0]), shape[1]), slot, FIRST, bone="HandR")


# ---- The patients: a gown shut at the back, with the drip still on; pyjamas with a leg and an arm in plaster.
def patients(L):
    T, k, fine, head = L.T, L.k, L.fine, L.head
    c = L.got["cloth"]
    hip, neck, knee = T["UpperLegL"][2], T["Neck"], T["LowerLegL"][2]
    net = cloth_net.Net(L.pack, "male_casualsuit01")
    piece = np.array(cloth_net.pieces(net, c["uv"]))
    raw = lambda u: u
    SHORT, LONG = 0.86, 1.84
    hem, yoke = knee - 0.045 * k, T["UpperArmL"][2] - 0.165 * k
    sock = 0.135 * k
    L.in_shoe = lambda P: P[:, 2].max() < 0.02 * k
    L.lighten(2100 if fine else 560, 2550 if fine else 560, 500 if fine else 110)
    # (Of the arms the one in pyjamas shows only the right wrist: the left is in plaster.)
    L.dress_skin(hem + 0.07 * k, SHORT - 0.22, neck=0.02, other=lambda P: BOTH if P[:, 0].mean() < 0 and L.along(P, "R").min() > 1.5 else FIRST)
    skin = L.whole.tree()
    # The gown: from under the arms on it hangs straight down, wide enough for the belly.
    many = 34 if fine else 15
    rings = L.skirt(yoke + 0.012, hem, (0.020, 0.060), many, 11 if fine else 6, (0.028, 9, 0.02))
    skirt = L.sheet(rings)
    L.cloth(skirt, TOP, FIRST, GOWN)
    L.shut(rings[-1], FIRST, TOP)
    gown = L.eased(L.upper(np.flatnonzero(np.isin(piece, (1, 4, 5))), raw, 0.012 * k, (0.1, SHORT), 0.55), 0.85, 40)
    L.drawn_in(gown, rings[0], yoke, 0.09)
    gown = L.cut(gown, 1000 if fine else 270, L.sleeves(SHORT), L.above(yoke))
    sleeve = gown.weight(*ARMS)
    for i, p in enumerate(gown.co):  # at its lower edge it goes where the skirt goes, arms up or down; its sleeves go with the arms
        q = float((1 - smooth(yoke + 0.01 * k, yoke + 0.12 * k, p[2])) * (1 - smooth(0.25, 0.6, sleeve[i])))
        if q > 0:
            to = L.trunk(p[2])
            gown.w[i] = {b: gown.w[i].get(b, 0) * (1 - q) + to.get(b, 0) * q for b in sorted({*gown.w[i], *to})}
    L.cloth(gown, TOP, FIRST, GOWN)
    # (What the shirt under it leaves open at the neck is shut by a yoke that lies on the shoulders.)
    w = L.whole
    of = w.weight("Chest", "ClavicleL", "ClavicleR", "Neck")
    bib = packed(w.of(n for n, f in enumerate(w.faces) if of[f].min() > 0.6 and w.co[f][:, 2].min() > neck[2] - 0.16 * k and w.co[f][:, 2].max() < neck[2] + 0.035 * k))
    ring = lambda s: 0.084 * k - np.hypot(s.co[:, 0], (s.co[:, 1] - neck[1] - 0.006 * k) * 1.02) - 0.35 * (s.co[:, 2] - neck[2])
    bib.co = bib.co + bib.normals() * 0.009 * k
    bib.marks = {}
    bib = L.cut(bib, 220 if fine else 70, ring)
    L.cloth(bib, TOP, FIRST, GOWN)
    L.add(rolled(bib, None, 0.012 * k, 0.003, rows=2, where=np.hypot(bib.co[:, 0], bib.co[:, 1] - neck[1]) < 0.1 * k), WHITE, FIRST)
    all_ = form.trees(gown, skirt, bib)
    if fine:  # shut behind, one side over the other, with ties
        P, N = zip(*(L.front(all_, 0.022 * k, z, -1) for z in np.linspace(neck[2] - 0.02 * k, hem + 0.004, 11)))
        P, N = form.laid_on(np.array(P), np.array(N), all_, 0.018 * k, 0.001)
        band = form.strap(P, N, 0.018 * k, 0.003)
        part = Skin(band[0], form.of_nearest(L.whole, P, skin) * 4, band[1], [[(0, 0)] * 4] * len(band[1]))
        L.hung(part, 0.95)
        L.add(part, TOP, FIRST)
        for z in (neck[2] - 0.035 * k, T["Chest"][2] - 0.02 * k, T["Spine"][2] - 0.03 * k):
            p, n = L.front(all_, 0.012 * k, z, -1)
            p = p + n * 0.006
            bow = [form.ball(p, (0.009 * k, 0.007 * k, 0.008 * k), 6, 4)]
            for g in (1, -1):
                bow.append(form.strap([p, p + np.array([g * 0.026, 0.006, 0.012]) * k, p + np.array([g * 0.040, 0.004, -0.004]) * k, p + np.array([g * 0.018, 0.006, -0.008]) * k], [n] * 4, 0.008 * k, 0.0016))
                bow.append(form.strap([p, p + np.array([g * 0.014, 0.007, -0.03]) * k, p + np.array([g * 0.020, 0.006, -0.062 - 0.012 * g]) * k], [n] * 3, 0.008 * k, 0.0016))
            L.add(form.joined(*bow), WHITE, FIRST, bone={"Chest": 1.0} if z > T["Spine"][2] else {"Spine": 0.7, "Hips": 0.3})
    # Its slippers.
    for g in "LR":
        slip = form.round_a_foot(L.foot(g), T, g, 0, 0.0095, 14 if fine else 7, fine, front=0.012 * k)
        L.add(slip, SHOES, FIRST, uv=L.none(slip))
        if fine:
            L.add(rolled(slip, None, 0.015, 0.0055, where=slip.co[:, 2] > 0.008), SHOES, FIRST)
        foot = L.foot(g)
        L.add(form.sole(np.concatenate([slip.co[slip.co[:, 2] < 0.04], foot.co[foot.co[:, 2] < 0.03]]), 0.003, 0.0, 0.014, 18 if fine else 10), DARK, FIRST, bone="Foot" + g)
    # The drip: what is left of its stand has got caught in the ties behind; the tube still goes to the arm.
    x = 0.150 * k
    back = L.front(all_, x * 0.55, T["Chest"][2], -1)[0][1]
    y = back + 0.022 * k
    top_z, low_z = head.top - 0.012 * k, T["Spine"][2] - 0.10 * k
    pole = [(0.045 * k, y + 0.004, low_z), (0.085 * k, y + 0.002, T["Chest"][2]), (x, y + 0.012, top_z)]
    if not fine:  # few corners: it stays off the gown all the way down, and ends above the waist, where that bends another way
        low_z = T["Spine"][2] - 0.01 * k
        off = max(L.front(all_, x_, z_, -1)[0][1] for x_, z_ in ((0.045 * k, low_z), (0.065 * k, (low_z + T["Chest"][2]) / 2), (0.085 * k, T["Chest"][2]))) + 0.03 * k
        pole = [(0.045 * k, off, low_z), (0.085 * k, off, T["Chest"][2]), (x, max(off, y + 0.012), top_z)]
    L.add(form.tube(pole, 0.0085 * k, 7 if fine else 4), METAL, FIRST, bone="Chest")
    hook = np.array(pole[-1])
    L.add(form.tube([hook + (-0.075 * k, 0, 0.0), hook, hook + (0.085 * k, -0.004, 0.0)], 0.0055 * k, 6 if fine else 4), METAL, FIRST, bone="Chest")
    if fine:
        p = np.array(pole[1])
        L.add(form.joined(*(form.strap([p + np.array([g * 0.05, -0.012, 0.012]) * k, p + np.array([g * 0.018, 0.010, 0.0]) * k, p + np.array([-g * 0.004, 0.012, -0.010]) * k], [(0, 1, 0)] * 3, 0.02 * k, 0.002) for g in (1, -1))), WHITE, FIRST, bone="Chest")
    bag_at = hook + np.array([0.078 * k, -0.006 * k, -0.125 * k])
    (P, faces, wet), ends = own.drip_bag((0, 0, 0), 0.058 * k, 0.092 * k, 0.017 * k, fine)
    R = form.turned(z=0.35)
    L.add((P @ R.T + bag_at, faces), [TYRE if q else FRAME for q in wet], FIRST, bone="Chest")
    L.add((ends[0] @ R.T + bag_at, ends[1]), WHITE, FIRST, bone="Chest")
    a, b = T["LowerArmL"], T["HandL"]
    end, way = L.on(skin, a + (b - a) * 0.72 + [0.02, -0.3, 0.12], (-0.02, 0.3, -0.12))
    from_ = bag_at + [0, 0, -0.12 * k]
    n = 10 if fine else 5
    ctrl = np.array([from_, from_ + [0.09 * k, -0.02, -0.16 * k], end + [0.11 * k, 0.05 * k, 0.05 * k], end + way * 0.006])
    t = np.linspace(0, 1, n)[:, None]
    line = (1 - t) ** 3 * ctrl[0] + 3 * t * (1 - t) ** 2 * ctrl[1] + 3 * t * t * (1 - t) * ctrl[2] + t ** 3 * ctrl[3]
    seg = 5 if fine else 3
    co, faces = form.tube(line, 0.0032 * k, seg, ends=False)
    q = smooth(0.12, 0.92, np.repeat(t[:, 0], seg))
    L.add((co, [{b_: x_ for b_, x_ in (("Chest", float(1 - v)), ("LowerArmL", float(v))) if x_ > 0} for v in q], faces), WHITE, FIRST)
    if fine:  # taped on
        for g in (0, 1):
            m = unit(b - a) * (0.022 * g - 0.006) * k
            u = unit(np.cross(unit(b - a), way))
            pts = [L.on(skin, end + m + u * s_ * 0.022 * k + way * 0.05, -way) for s_ in (-1, -0.4, 0.4, 1)]
            L.add(form.strap([p + n_ * 0.0036 for p, n_ in pts], [n_ for _, n_ in pts], 0.013 * k, 0.001), WHITE, FIRST, bone="LowerArmL")
    # The pyjamas: a jacket with a collar, one leg of the trousers rolled up over the plaster.
    trousers = np.flatnonzero(np.isin(piece, (2, 3)))
    roll = 0.94
    leg_l = lambda s: np.where(s.co[:, 0] > 0, (L.down(s.co) - roll) * 0.36 * k, 0.055 * k - s.co[:, 2])
    legs = L.legs_in(trousers, raw, (0.24, 0.08, 0.2), lambda s: np.maximum(s.co[:, 2] - (hip + 0.05 * k), leg_l(s)), 1150 if fine else 330, BOTTOM, picture(STRIPES, PLAIN), SECOND)
    if fine:
        L.add(rolled(legs, None, 0.030 * k, 0.010, where=(legs.co[:, 0] > 0.0) & (legs.co[:, 2] < hip - 0.1 * k)), BOTTOM, SECOND)
    one = L.upper(np.flatnonzero(np.isin(piece, (0, 1, 4, 5))), raw, 0.007 * k, (0.2, 2.0), 0.26)
    trunk = np.zeros(len(one.co), bool)
    for f, p in zip(one.faces, piece[np.isin(piece, (0, 1, 4, 5))]):
        trunk[f] |= p == 1
    hang(one, hip - 0.03 * k, trunk, (0, T["Hips"][1]))
    left = lambda s: np.where((s.weight(*ARMS) > 0.35) & (s.co[:, 0] > 0), (L.along(s.co, "L") - 1.02) * 0.25 * k, L.sleeves(LONG)(s))
    one = L.cut(one, 1500 if fine else 380, left)
    L.cloth(one, TOP, SECOND, STRIPES)
    pj = form.trees(one)
    arm = one.weight("LowerArmL", "LowerArmR", "HandL", "HandR", "UpperArmL", "UpperArmR") > 0.5
    if fine:
        L.add(rolled(one, None, 0.020 * k, 0.005, where=arm), ACC, SECOND)
        zs = np.linspace(neck[2] - 0.075 * k, hip + 0.03 * k, 5)
        for z in zs:
            p, n_ = L.front(pj, 0.004, z)
            L.add(own.disc(p + n_ * 0.001, n_, 0.0075 * k, 0.003, 8), WHITE, SECOND, bone={"Chest": 1.0} if z > T["Chest"][2] - 0.05 else {"Spine": 0.6, "Hips": 0.4})
        P, N = zip(*(L.front(pj, 0.018 * k, z) for z in np.linspace(neck[2] - 0.065 * k, hip - 0.02 * k, 10)))
        P, N = form.laid_on(np.array(P), np.array(N), pj, 0.005 * k, 0.0006)
        band = form.strap(P, N, 0.005 * k, 0.0016)
        L.add(Skin(band[0], form.of_nearest(one, band[0], one.tree()), band[1], [[(0, 0)] * 4] * len(band[1])), ACC, SECOND)
        rows = [[L.front(pj, 0.098 * k + a_ * 0.042 * k, T["Chest"][2] + z * k)[0] + (0, -0.003, 0) for a_ in (-1, 0, 1)] for z in (0.03, -0.015, -0.06)]
        co = np.concatenate(rows)
        L.add((co, form.of_nearest(one, co, one.tree()), form.outward(co, form.grid(3, 3, False), (0, 1.0, T["Chest"][2]))), TOP, SECOND)
        L.add(form.strap(np.array(rows[0]) + (0, -0.002, 0), [(0, -1, 0)] * 3, 0.010 * k, 0.002), ACC, SECOND, bone="Chest")
    # The plaster: a leg to under the knee with a heel to walk on, an arm from the elbow over the palm.
    foot = L.foot("L")
    cast = form.round_a_foot(foot, T, "L", knee - 0.055 * k, 0.017 * k, 16 if fine else 8, fine)
    cast.co[:, 2] = np.maximum(cast.co[:, 2], 0.012)
    L.add(cast, WHITE, SECOND, picture(GAUZE, PLAIN), [[(a_ / WIDE[GAUZE], b_ / WIDE[GAUZE]) for a_, b_ in u] for u in cast.uv])
    if fine:
        L.add(rolled(cast, None, 0.016, 0.006, where=cast.co[:, 2] > 0.1), WHITE, SECOND)
    L.add(form.sole(foot.co[(foot.co[:, 2] < 0.03) & (foot.co[:, 1] > T["FootL"][1] - 0.075 * k)], 0.004, 0.0, 0.022, 12 if fine else 8), DARK, SECOND, bone="FootL")
    shin = cast.tree()
    x0 = T["LowerLegL"][0] * 0.5 + T["FootL"][0] * 0.5
    z0 = (knee + T["FootL"][2]) / 2 + 0.03 * k
    L.add(own.beat(lambda x_, z_: (lambda h_: (h_[0] + h_[1] * 0.0006, h_[1]))(L.front(shin, x0 + x_, z0 + z_)), 0.092 * k, 0.034 * k, 0.0062 * k, 0.0008), ACC2, SECOND, bone="LowerLegL")
    slip = form.round_a_foot(L.foot("R"), T, "R", 0, 0.0095, 14 if fine else 7, fine, front=0.012 * k)
    L.add(slip, SHOES, SECOND, uv=L.none(slip))
    if fine:
        L.add(rolled(slip, None, 0.015, 0.0055, where=slip.co[:, 2] > 0.008), SHOES, SECOND)
    fr = L.foot("R")
    L.add(form.sole(np.concatenate([slip.co[slip.co[:, 2] < 0.04], fr.co[fr.co[:, 2] < 0.03]]), 0.003, 0.0, 0.014, 18 if fine else 10), DARK, SECOND, bone="FootR")
    b2 = b + unit(b - a) * 0.052 * k
    ts = (0.16, 0.22, 0.5, 0.8, 1.02, 1.12) if fine else (0.16, 0.6, 1.0)
    co, faces, _ = own.round_a_limb(skin, a, a + (b2 - a) * 1.0, np.linspace(0.14, 0.98, len(ts)), 14 if fine else 7, np.interp(np.linspace(0, 1, len(ts)), (0, 0.1, 0.6, 1), (0.014, 0.016, 0.015, 0.012)) * k)
    arm_cast = Skin(co, [{"LowerArmL": float(1 - q), "HandL": float(q)} if q > 0 else {"LowerArmL": 1.0} for q in smooth(0.85, 1.1, (co - a) @ (b - a) / ((b - a) @ (b - a)))], faces, [[(0, 0)] * 4] * len(faces))
    many_ = 14 if fine else 7
    uv = [[((i % many_ + (many_ if i % many_ == 0 and max(j % many_ for j in f) == many_ - 1 else 0)) / many_ * 2.0, i // many_ * 0.35) for i in f] for f in faces]
    L.add(arm_cast, WHITE, SECOND, picture(GAUZE, PLAIN), uv)
    if fine:
        L.add(rolled(arm_cast, None, 0.012, 0.005), WHITE, SECOND)
    # A bandage round the head, over one eye; a collar round the neck.
    e = head.eye
    trees = (head.bald,)
    for dip, up, wide in ((0.0, 0.066, 0.038), (0.075, 0.074, 0.040)) if fine else ((0.055, 0.070, 0.046),):
        z = lambda t: e[2] + up * k + 0.016 * k * math.sin(2 * math.pi * t + 1.2) - dip * k * math.exp(-((((t + 0.5) % 1 - 0.5 - 0.085) / 0.085) ** 2))
        P, N = form.round_the_head(head, trees, z, 0.0, 2 * math.pi, 28 if fine else 13, 0.004)
        L.add(form.strap(P, N, wide * k, 0.0035), WHITE, SECOND, bone="Head")
    nk = L.whole
    high, lean = nk.weight("Neck", "Head", "Chest"), unit(T["Head"] - neck)
    co, faces, _ = own.round_a_limb(BVHTree.FromPolygons([tuple(p) for p in nk.co], [f for f in nk.faces if high[f].min() > 0.5]), neck - lean * 0.012 * k, neck + lean * 0.062 * k, (0.0, 0.12, 0.5, 0.88, 1.0) if fine else (0.0, 0.5, 1.0), 16 if fine else 8,
                                    np.array((0.010, 0.021, 0.018, 0.021, 0.010) if fine else (0.014, 0.018, 0.014)) * k, 0.12 * k)
    L.add((co, faces), FRAME, SECOND, bone={"Neck": 0.7, "Chest": 0.3})
    del sock


# ---- The big one: the doctor, in a white coat to the knee.
def doctor(L):
    T, k, fine, head, J = L.T, L.k, L.fine, L.head, L.joints
    got = copy.deepcopy(L.got)
    kind, sliders, skin, *_ = crowd.EVERY["ward"]
    asset = "male_elegantsuit01"
    # A coat of cotton, no suit with padded shoulders: from the collar it slopes to the arm, and from the chest it hangs straight down.
    for p, w in zip(got["cloth"]["co"], got["cloth"]["w"]):
        far, arm = abs(p.x) / k, sum(w.get(b, 0) for b in ARMS)
        p.z -= 0.072 * k * float(smooth(0.055, 0.30, far) * smooth(T["Chest"][2] + 0.04 * k, T["UpperArmL"][2] + 0.03 * k, p.z))
        loose = (1 - arm) * float(smooth(T["Chest"][2] + 0.02 * k, T["Spine"][2] + 0.03 * k, p.z)) if p.z > T["UpperLegL"][2] + 0.1 * k else 0
        p.x *= 1 + 0.10 * loose
        p.y = L.c[1] + (p.y - L.c[1]) * (1 + 0.05 * loose)
    net = cloth_net.Net(L.pack, asset)
    c = got["cloth"]
    piece = np.array(cloth_net.pieces(net, c["uv"]))
    F = crowd.dress("ward", got, L.pack, J, fine)
    mine = SKIN_LAYER[skin]
    i0 = next(n for n, (s, q) in enumerate(zip(F.slot, F.layer)) if s == FIXED and q == mine)
    parts = sum(len(got[p]["faces"]) for p in ("eyes", "brows", "lashes"))
    F = crowd.some(F, [n for n in range(len(F.faces)) if not i0 <= n < i0 + parts])
    toeless(F.w)
    # Which part of the suit each face is of: the coat, the trousers, or the shirt and the tie, which keep the picture's own colours.
    tree = BVHTree.FromPolygons([p[:] for p in c["co"]], c["faces"])
    suit = cloth_net.CLOTH["suit"][0]
    for n, f in enumerate(F.faces):
        if F.slot[n] == BOTTOM and F.layer[n] == suit:
            p = piece[tree.find_nearest(sum((F.co[i] for i in f), Vector()) / len(f))[2]]
            F.slot[n] = BOTTOM if p in (0, 1) else TOP
    low = T["Spine"][2] - 0.075 * k  # where the coat's own skirt begins
    keep = [n for n, f in enumerate(F.faces) if not (F.slot[n] == TOP and F.layer[n] == suit and max(F.co[i].z for i in f) < low + 0.024 * k and sum(F.w[f[0]].get(b, 0) for b in ARMS) < 0.3)]
    F = crowd.some(F, keep)
    o = crowd.build("doctor", F)
    balls = [np.array([p for p in L.eyes if p[0] * g > 0]).mean(0) for g in (1, -1)]
    F = crowd.near_by(o, J, [Vector(b) for b in balls]) if fine else crowd.taken(crowd.lighter(o, "doctor_mid", 2700))
    # Its skin from the pack's picture into those of its own: the head, and the rest by where it lies in MakeHuman's.
    hx = SKIN_RECTS["head"][1]
    for n in range(len(F.faces)):
        if F.slot[n] != SKIN or F.layer[n] != mine:
            continue
        u = F.uv[n]
        if min(sum(F.w[i].get(b, 0) for b in LEG) for i in F.faces[n]) > 0.5:  # between the trousers and the shoes: socks
            F.slot[n], F.layer[n] = LEGS, picture(COTTON, PLAIN)
            continue
        if all(hx[0] - 1e-4 <= a <= hx[2] + 1e-4 for a, _ in u):
            F.layer[n] = picture(FACE_M)
            continue
        a0, b0, a1, b1 = SKIN_RECTS["neck"][0]
        x0, y0, x1, y1 = SKIN_RECTS["neck"][1]
        at = [(a0 + (a - x0) / (x1 - x0) * (a1 - a0), b0 + (b - y0) / (y1 - y0) * (b1 - b0)) for a, b in u]
        F.layer[n], F.uv[n] = picture(ARMS_M), body_place(at) or [(1.5, 0.5)] * len(u)
    L.F = F
    P = np.array([p[:] for p in F.co])
    # The trousers' top isn't there but in front, where the coat is open: a leg that swings back came through it.
    seat = (np.abs(np.arctan2(P[:, 0] - L.c[0], L.c[1] - P[:, 1])) > (0.85 if fine else np.where(P[:, 2] > low - 0.02 * k, 0.2, 0.5))) & (P[:, 2] > T["UpperLegL"][2] - (0.12 if fine else 0.22) * k)
    L.F = F = crowd.some(F, [n for n, f in enumerate(F.faces) if not (F.slot[n] == BOTTOM and seat[list(f)].all())])
    P = np.array([p[:] for p in F.co])
    coat = [f for f, s in zip(F.faces, F.slot) if s in (TOP, BOTTOM, FIXED)]
    whole = P[np.array([sum(w.get(b, 0) for b in ARMS) < 0.3 for w in F.w])]
    # The coat's skirt: open in front, wide enough to walk in, a slit behind.
    knee, hip = T["LowerLegL"][2], T["UpperLegL"][2]
    hem = knee - 0.045 * k
    A, R = (27, 9) if fine else (13, 5)
    rows, wide = [], None
    full = np.linspace(0, 2 * math.pi, 97)
    fw = np.stack([np.sin(full), -np.cos(full)], 1)
    for n, z in enumerate(np.linspace(low + (0.05 if fine else 0.10) * k, hem, R)):  # Low: further under the coat's edge, no gap as it bends
        t = n / (R - 1)
        near = whole[np.abs(whole[:, 2] - z) < (0.06 if not fine else 0.016 if n == 0 else 0.035) * k]
        now = L.girth(near, fw, (np.interp(t, (0, 0.1, 1), (0.004, 0.008, 0.048)) if fine else 0.016 + 0.032 * t) * k)
        wide = now if wide is None else np.maximum(now, wide * (0.985 if z > hip else 1.0))
        gap = np.interp(t, (0, 0.25, 1), (0.06, 0.24, 0.46))
        q = np.linspace(gap, 2 * math.pi - gap, A)
        r = np.interp(q, full, wide) * (1 + 0.022 * t * np.sin(q * 7 + 0.4))
        rows.append(np.column_stack([L.c + np.stack([np.sin(q), -np.cos(q)], 1) * r[:, None], np.full(A, z)]))
    skirt = L.sheet(rows, False, 0.8)
    L.cloth(skirt, TOP, BOTH, COTTON)
    if fine:  # a rolled edge below and in front; at the waist it goes on from the coat without one
        L.add(rolled(skirt, None, 0.014 * k, 0.004, rows=2, where=skirt.co[:, 2] < low + 0.04 * k), TOP, BOTH)
    worn = BVHTree.FromPolygons([tuple(p) for p in np.concatenate([P, skirt.co])], coat + [[len(P) + i for i in f] for f in skirt.faces])
    # Two big pockets, with their flaps' edge.
    for g in (1, -1) if fine else ():
        rows_ = []
        for z in (hip + 0.02 * k, hip - 0.05 * k, hip - 0.12 * k):
            row = []
            for q in (0.55, 0.78, 1.0):
                d = np.array([math.sin(q) * g, -math.cos(q), 0])
                hit = worn.ray_cast(Vector(np.array([*L.c, z]) + d), Vector(-d), 1.0)
                row.append(np.array(hit[0][:]) + d * 0.006 if hit[0] is not None else np.array([*L.c, z]) + d * 0.3)
            rows_.append(row)
        s = Skin(np.concatenate(rows_), [{"Hips": 1.0} for _ in range(9)], form.outward(np.concatenate(rows_), form.grid(3, 3, False), (*L.c, hip)), [[(0, 0)] * 4] * 4)
        L.hung(s, 0.8)
        L.cloth(s, TOP, BOTH, COTTON)
        band = form.strap(np.array(rows_[0]), [unit((p - [*L.c, p[2]])) for p in rows_[0]], 0.022 * k, 0.003)
        L.add(Skin(band[0], [dict(s.w[i]) for i in range(3)] * 4, band[1], [[(0, 0)] * 4] * len(band[1])), TOP, BOTH)
    # The stethoscope round the neck, its bell on the belly.
    half = []
    for t in np.linspace(0, 1, 8 if fine else 4):
        x, z = 0.052 * k + (0.082 * k - 0.052 * k) * math.sin(t * math.pi * 0.8), T["Chest"][2] - 0.05 * k + (T["Neck"][2] + 0.015 * k - T["Chest"][2] + 0.05 * k) * t
        half.append(L.front(worn, x, z)[0] + (0, -0.011 * k, 0))
    both = form.trees(L.whole, Skin(P, [{}] * len(P), coat, [[]] * len(coat)))
    for q in np.linspace(1.55, math.pi, 5):
        d = np.array([math.sin(q), -math.cos(q), 0.0])
        o_ = T["Neck"] + [0, 0, 0.02 * k]
        hit = both.ray_cast(Vector(o_ + d * 0.24 * k), Vector(-d), 0.24 * k)
        half.append((np.array(hit[0][:]) if hit[0] is not None else o_ + d * 0.09 * k) + d * 0.010 * k)
    cord = np.array(half + [p * [-1, 1, 1] for p in half[-2::-1]])
    for _ in range(2):
        cord[1:-1] = (cord[:-2] + 2 * cord[1:-1] + cord[2:]) / 4
    r = 0.0062 * k
    L.add(form.tube(cord, r, 6 if fine else 4, ends=False), DARK, BOTH, bone="Chest")
    left, right = cord[0], cord[-1]
    a_, na = L.front(worn, 0.066 * k, T["Chest"][2] - 0.17 * k)
    L.add(form.tube([left, (left + a_) / 2 + (0.004 * k, -0.012 * k, 0), a_ + na * 0.012 * k], r, 6 if fine else 4, ends=False), DARK, BOTH, bone={"Chest": 0.7, "Spine": 0.3})
    L.add(own.disc(a_ + na * 0.004 * k, na, 0.026 * k, 0.014 * k, 14 if fine else 7), METAL, BOTH, bone={"Chest": 0.7, "Spine": 0.3})
    if fine:
        for g in (1, -1):
            p = right + np.array([0.012 * g, -0.004, -0.045]) * k
            L.add(form.tube([right, right + np.array([0.006 * g, -0.002, -0.02]) * k, p], 0.004 * k, 5, ends=False), METAL, BOTH, bone="Chest")
            L.add(form.ball(p, 0.0075 * k, 6, 4), DARK, BOTH, bone="Chest")
    # Pens in the breast pocket, a badge, and the mirror on its brow.
    if fine:
        for x, slot in ((0.112, ACC), (0.124, ACC2), (0.136, METAL)):
            p, n_ = L.front(worn, x * k, T["Chest"][2] + 0.085 * k)
            L.add(form.tube([p + n_ * 0.006 * k - [0, 0, 0.03 * k], p + n_ * 0.008 * k + [0, 0, 0.012 * k]], 0.0046 * k, 5), slot, BOTH, bone="Chest")
        rows_ = [[L.front(worn, (0.122 + x_ * 0.042) * k, T["Chest"][2] + z * k)[0] + (0, -0.006 * k, 0) for x_ in (-1, 0, 1)] for z in (0.075, 0.03, -0.015)]
        co = np.concatenate(rows_)
        L.add((co, form.outward(co, form.grid(3, 3, False), (0, 1.0, T["Chest"][2]))), TOP, BOTH, bone="Chest")
    L.badge(worn, -0.125 * k, T["Chest"][2] + 0.04 * k, BOTH, size=1.05)
    band, glass, hole = own.head_mirror(head, (head.bald,), 0.064 * k, 0.034 * k, fine)
    L.add(band, DARK, BOTH, PLAIN, bone="Head")
    L.add(glass, METAL, BOTH, bone="Head")
    L.add(hole, DARK, BOTH, bone="Head")


HATTED = -9  # a hat that is never taken off, until the hair is made (tools/crowd_beach.py)
DRESS = {"overall": theatre, "shirt": nurses, "farmer": patients, "big": doctor}


# ---- Their hair.
class Wild(hair_cuts.Fall):
    """Wild curls that have seen no brush for a while: every lock a corkscrew of its own, off the head all round."""

    many = 330

    def way(self, s, n):
        return self.turned(s - np.array([0.0, 1.775, 0.03]), n, s, 0.7)

    def grow(self):
        h, rnd, share = self.h, self.rnd, self.h.share
        self.scalp.cap(lambda p, n: self.way(p[None], n[None])[0], 0.0025)
        s = self.roots(int(self.many * share), lambda p: 0.8 + 0.5 * hair_cuts.step(1.66, 1.74, p[:, 1]), 0.003)
        _, d, reach = self.hull.at(s)
        n = self.hull.out(d)
        go = self.way(s, n)
        for i in range(len(s)):
            brow = float(hair_cuts.step(0.085, 0.115, s[i, 2]))  # at the face shorter, and up and aside
            low = float(hair_cuts.step(1.70, 1.62, s[i, 1]))
            long, turns = rnd.uniform(0.085, 0.15) * (1 - 0.42 * brow) * (1 + 0.35 * low), rnd.uniform(1.3, 2.3)
            f = unit(n[i] * (0.95 - 0.35 * low) + go[i] * 0.75 + rnd.normal(0, 0.28, 3) + np.array([np.sign(s[i, 0]) * 0.5 * brow, 0.35 * brow, 0.0]))
            p, line, rows, phase, r = d[i] * (reach[i] - 0.001) + hair_cuts.MIDDLE, [], 9, rnd.uniform(0, 6.3), rnd.uniform(0.006, 0.011)
            for q in range(rows):
                t = q / (rows - 1)
                line.append(p.copy())
                f = unit(f + np.array([0.0, -0.22 - 0.2 * low, 0.0]))
                p = p + f * long / (rows - 1)
                far, d1, out = self.hull.at(p[None])
                p = p + d1[0] * max(0.0, out[0] + 0.004 + 0.012 * t - far[0])  # never into the head
            line = np.array(line)
            run = unit(np.gradient(line, axis=0))
            u = unit(np.cross(run, n[i] + 0.01))
            v = np.cross(run, u)
            t = np.linspace(0, 1, rows)[:, None]
            a = phase + t * turns * 2 * math.pi
            curl = line + (u * np.cos(a) + v * np.sin(a)) * r * hair_cuts.step(0.0, 0.35, t)
            across = unit(u * np.cos(a + 1.2) + v * np.sin(a + 1.2))
            depth = float(rnd.uniform(0.35, 1.0))
            h.lock([(curl[q], unit(n[i] + run[q] * 0.2), across[q]) for q in range(rows)], float(rnd.uniform(0.012, 0.019)) * h.wider, int(hair_cards.LOOSE + rnd.integers(0, 6)), [self.bones(y) for y in curl[:, 1]], depth, 0.6, 0.55, 0.3, tones=(50, 215))


class Matted(hair_cuts.Bob):
    """A bob that was neat once: it has come apart in strands, some of them short, and lies flat beside its parting."""

    part, turn, stray, gathered, ragged, wide, wave, many = 0.020, 0.05, 0.015, 0.42, 0.030, (0.009, 0.020), (0.012, 0.045), 285

    def full(self, d):
        return super().full(d) * (0.55 + 0.75 * hair_cuts.step(0.0, 0.05, abs(d[:, 0] - 0.16)))

    def end(self, p):
        return super().end(p) - 0.022 * self.noise(p * [1, 0, 1] + 9, 0.022) - 0.010


hair_cuts.CUTS["wild"], hair_cuts.CUTS["matted"] = Wild, Matted


def haired(kind, two, where, most):
    """The two meshes with their hair, as `crowd.write` takes them, and where its strands run, by whose it is. Two looks can each have a cut of
    their own: their strands say whose they are. `most`: the triangles a figure of this name may have; what its body leaves of them is hair."""
    out, strands = [], {}
    cuts = CUTS[kind]
    for part, (name, extras, mesh) in enumerate(two):
        grown, backs = [], []
        for cut, wearer in cuts:
            other = {FIRST: SECOND, SECOND: FIRST}.get(wearer)
            kinds, back = mesh[3].copy(), {}
            backs.append(back)
            for q in np.unique(mesh[3], axis=0):  # in the words of tools/hair_cuts.py (tools/crowd_beach.py AS_SKIN)
                fixed = q[0] in (FIXED, FIXED + 16)
                who, slot, mine = (0, FIXED, 0) if fixed else (q[0] // 16, q[0] % 16, (q[1] + 2) // 64 - 1)
                group = 4 if who == other else {BOTH: 0, FIRST: 10, SECOND: 12, GLOVED: 11}[who]
                to = (0, 18) if slot == SKIN and mine in (FACE_W, FACE_M) else (slot + 16 * hair_cuts.HAT, PLAIN) if q[1] == HATTED else (slot if fixed else slot + 16 * group, q[1])
                back[to] = tuple(q)
                kinds[(mesh[3] == q).all(1)] = to
            style = hair_cuts.CUTS[cut]
            share = next(v for q, v in hair_cuts.SHARE.items() if q and issubclass(style, q))[part]
            h = hair_cuts.grow(cut, (*mesh[:3], kinds, *mesh[4:]), extras["bones"], where, share, None, cut != "wild")
            flat = lambda r, who: (r[0] - hair_cuts.PRESS * max(0, r[6] - hair_cuts.GONE) * unit(r[0] - hair_cuts.MIDDLE), *r[1:6], who)
            h.locks = [(*k, [flat(r, wearer) for r in rows]) for *k, rows in h.locks if any(r[6] != hair_cuts.GONE for r in rows)]
            grown.append(h)
        h, back, wearer = grown[0], backs[0], cuts[0][1] if len(cuts) == 1 else BOTH
        tri = mesh[7].reshape(-1, 3)
        # Skin that has become hair: the other look, in its cap, has it still.
        lost = tri[h.drop & (mesh[3][tri[:, 0], 0] == SKIN)] if wearer != BOTH else tri[:0]
        body = int((~h.drop).sum()) + len(h.more["idx"]) // 3 + len(lost)
        for g in grown:
            room = (most[name] - body) // len(grown)
            if 2 * g.made > room:
                raise SystemExit(f"{name}: {body} triangles without its hair and {g.made} locks: more than {most[name]}")
            print(f"  {name}: {body} triangles, {len(lost)} of them skin under a cap, and {g.slim(room)} of hair")
        strands = {w: g.frame.here(np.array([r[0] for *_, rows in g.locks for r in rows]).reshape(-1, 3)) for (_, w), g in zip(cuts, grown)}
        h.locks = [lock for g in grown for lock in g.locks]
        bald, locks = h.packed()
        whose = np.array([(HAIR + 16 * wearer, q[1]) if tuple(q) == (HAIR, hair_cards.STRANDS) else back.get(tuple(q), tuple(q)) for q in bald[3].astype(int)], np.int16)
        bald = (*bald[:3], whose, *bald[4:])
        if len(lost):
            used, to = np.unique(lost, return_inverse=True)
            more = [a[used] for a in mesh[:7]]
            more[3] = more[3] + np.array([16 * (FIRST if wearer == SECOND else SECOND), 0], more[3].dtype)
            bald = (*(np.concatenate([a, b.astype(a.dtype)]) for a, b in zip(bald[:7], more)), np.concatenate([bald[7], (to.reshape(-1) + len(bald[0])).astype(bald[7].dtype)]))
        out.append((name, extras, bald, locks))
    return out, strands  # the last one's


def figure(kind, base, pack, cut=True):
    """A kind's two meshes: (name, what the file says of it, `crowd.arrays`); and the two that Low draws."""
    got, T = person(kind, base, pack)
    sliders, _, _, (_, face) = PEOPLE[kind]
    out = []
    for fine in (1, 0):
        L = Ward(kind, copy.deepcopy(got), T, fine, pack)
        DRESS[kind](L)
        toeless(L.F.w)
        worn = copy.deepcopy(L.F)
        for part, s, place in (("eyes", FIXED, "eye"), ("brows", HAIR, "brow"), ("lashes", DARK, "lash")):
            p = got[part]
            if part != "lashes" or fine:
                L.F.add(p["co"], p["w"], p["faces"], [skin_place(u, place) for u in p["uv"]], s, picture(face))
        o = crowd.build(kind + ("" if fine else "_mid"), L.F)
        name = f"zombie_{kind}" + ("" if fine else "_mid")
        out.append((name, dict(kind=kind, bones=BONES, joints=crowd.limbs(T)), crowd.arrays(o, shade(o, L.F), BONES)))
        by = {}
        for f, s in zip(L.F.faces, L.F.slot):
            by[s] = by.get(s, 0) + len(f) - 2
        print(f"  {name}: {crowd.tris(o)} triangles without hair", {f"{'SHTBOaALFWDMYE'[s % 16] if s != FIXED else 'X'}{s // 16 if s != FIXED else ''}": n for s, n in sorted(by.items())})
    where = dict(marks=crowd.marks(got["body"]), woman=sliders["gender"] < 0.5, joints=[(T[b].x, T[b].z, -T[b].y) for b in ("Neck", "Head")])
    for ob in list(bpy.data.objects):
        bpy.data.objects.remove(ob, do_unlink=True)
    strands = {}
    if cut:
        out, strands = haired(kind, out, where, usual())
    e = got["eyes"]
    worn.add(e["co"], e["w"], e["faces"], [skin_place(u, "eye") for u in e["uv"]], FIXED, picture(face))
    low = light(kind, L, worn, strands, out[1][1])
    for _, _, mesh, *_ in out + low:
        mesh[3][mesh[3][:, 1] == HATTED, 1] = PLAIN
    return out, low


# How many triangles Low draws of each, near by and further off: no more than of the plain figures (web/public/models/zombies.glb).
LIGHT = {"overall": (3880, 1150), "shirt": (3790, 1170), "farmer": (3970, 1190), "big": (4400, 1160)}


def light(kind, L, F, strands, extras):
    """What Low draws of a kind: the lighter shape without strands, brows and lashes, its hair one smooth piece; and one for far off."""
    for who, P in strands.items():
        if len(P) and kind != "farmer":
            co, faces = form.hull(L.head, P[:, [0, 2, 1]] * [1, -1, 1])
            F.add([Vector(p) for p in co], [{"Head": 1.0}] * len(co), faces, [[(0.5, 0.5)] * len(f) for f in faces], HAIR + 16 * who, PLAIN)
    out, name = [], f"zombie_{kind}"
    for more, want in zip(("", "_mid"), LIGHT[kind]):
        o = crowd.build(kind + "_low" + more, F)
        if crowd.tris(o) > want:
            P = Skin([p[:] for p in F.co], F.w, [], [])
            keep = iter(np.where(P.weight("Head") > 0.5, 0.75, 1.0).tolist())
            o = crowd.lighter(o, "light", want, keep=lambda *_: next(keep))
            F = crowd.taken(o)
        out.append((name + more, extras, crowd.arrays(o, shade(o, F), BONES)))
        print(f"  {name}{more} on Low: {crowd.tris(o)} triangles")
    for ob in list(bpy.data.objects):
        bpy.data.objects.remove(ob, do_unlink=True)
    return out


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
    for n, name in enumerate(("crowd_ward.glb", "crowd_ward_low.glb")):
        path = os.path.join(a.out, name)
        crowd.write(path, [m for one in meshes for m in one[n]])
        print("WROTE %s %.0f KB" % (path, os.path.getsize(path) / 1024))


if __name__ == "__main__":
    main()
