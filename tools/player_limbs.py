"""The boots, the gloves and the head of the players' figure (tools/player.py): the helmet, the goggles, the headset and
his face under them. Made as the rest of the gear (tools/player_gear.py): each piece dense for the baked textures and
light for the game. Invented, nobody's in particular; no maker's mark, no lettering."""
import math

import bpy
import numpy as np
from mathutils import Vector

import os

from player_body import BODY, EXTRA, FIT, MPFB, mesh_object
from player_clothes import apply, arrays, cut, largest, normals, put, relax, smooth
from player_gear import DARK, HAIR, HELMET, HELMET_BAND, SKIN, SOLE, VISOR, WEB, Piece, around, bvh, patch, shade, strap

SIDES = (("L", 1), ("R", -1))
EVERYWHERE = lambda p: True  # noqa: E731


def copy_of(o, name):
    return mesh_object(name, arrays(o), [tuple(p.vertices) for p in o.data.polygons])


def thin(o, tris, **kw):
    apply(o, "DECIMATE", ratio=min(1.0, tris / max(1, sum(len(p.vertices) - 2 for p in o.data.polygons))), **kw)
    return o


def boots(parts, J):
    """Boots to the calf: the foot's own shape with the toes smoothed away, a welted sole, laces."""
    co, faces = parts["Body"]
    z = co[:, 2]
    out = []
    for s, g in SIDES:
        hi = mesh_object(f"boot{s}_hi", co, faces)
        relax(hi, (z < 0.34) & (co[:, 0] * g > 0) & (z > 0.012), 22)
        put(hi, arrays(hi) + normals(hi) * (0.011 + 0.006 * smooth((0.09 - z) / 0.05))[:, None])
        apply(hi, "REMESH", mode="VOXEL", voxel_size=0.0055, use_smooth_shade=True)
        cut(hi, [((0, 0, 0.024), (0, 0, 1), EVERYWHERE), ((0, 0, 0.262), (0, 0, -1), EVERYWHERE), ((0, 0, 0), (g, 0, 0), EVERYWHERE)])
        largest(hi)
        relax(hi, arrays(hi)[:, 2] > 0.03, 5)
        lo = thin(copy_of(hi, f"boot{s}"), 430)
        a, b = np.array(J["Ankle" + s]), np.array(J["Ball" + s])
        way = np.array([b[0] - a[0], b[1] - a[1], 0])
        way /= np.linalg.norm(way)
        side = np.array([-way[1], way[0], 0])
        apply(hi, "SUBSURF", levels=1, render_levels=1)
        p, n = arrays(hi), normals(hi)
        u, v, zz = (p - a) @ way, (p - a) @ side, p[:, 2]
        # The seams (the toe's cap, the heel's, the facing beside the laces), the padded collar, creases over the toes' joint.
        d = np.zeros(len(p))
        facing = np.abs(np.abs(v) - 0.034 - 0.02 * smooth((zz - 0.1) / 0.1)) + 9 * (u < 0.015) + 9 * (zz < 0.075)
        for seam in (np.abs(u - 0.135 + 18 * v * v), np.abs(u + 0.028 + 0.25 * (zz - 0.06)), facing):
            d -= 0.0018 * (1 - smooth(seam / 0.0024))
        d += 0.004 * smooth((zz - 0.215) / 0.012) * (0.6 + 0.4 * np.abs(np.sin(zz / 0.016 * math.pi)))
        d += 0.0008 * np.sin(u * 160 + 3 * np.sin(v * 90)) * smooth((zz - 0.06) / 0.03) * smooth((0.14 - zz) / 0.04) * (u > 0.03)
        put(hi, p + n * d[:, None])
        shade(hi, 1.0 + 70 * np.minimum(d, 0) - 0.2 * smooth((0.06 - zz) / 0.03))
        out.append(Piece(f"boot{s}", DARK, "boot" + s, hi, lo, 0.55, 0.014))
        out.append(sole(s, p[zz < 0.04], a, way, side))
        on = bvh(hi)
        W, S = Vector(way), Vector(side)
        for k in range(7):  # the laces, crossing up the front: only in the boot's baked picture
            t = k / 6
            base = Vector(a) + W * (0.085 - 0.06 * t) + Vector((0, 0, 0.145 * t))
            look = (W * (0.45 + 0.5 * t) + Vector((0, 0, 1 - 0.85 * t))).normalized()
            for e in (1, -1):
                pts = []
                for m in range(7):
                    q = base + S * ((m / 6 - 0.5) * 0.06 * e) + look * 0.08 + Vector((0, 0, 0.018 * (m / 6 - 0.5)))
                    hit = on.ray_cast(q, -look, 0.2)
                    pts.append(hit[0] if hit[0] else q - look * 0.08)
                lace = strap(f"lace{s}{k}{e}", DARK, "boot" + s, pts, [look] * 7, 0.006, 0.0045, seg=(16, 3), round_=True, only_hi=True)
                lace.onto = f"boot{s}"
                out.append(lace)
    return out


def sole(s, ring, a, way, side):
    """The boot's outline a little wider, with a lugged tread, a welt and a turned-up toe."""
    ru, rv = (ring - a) @ way, (ring - a) @ side
    c = ((ru.max() + ru.min()) / 2, (rv.max() + rv.min()) / 2)

    def outline(k, grow):  # from how far the foot reaches each way (its support function) to the outline's points
        an = np.arange(k) * math.tau / k
        r = np.array([np.max((ru - c[0]) * math.cos(x) + (rv - c[1]) * math.sin(x)) for x in an])
        dr = (np.roll(r, -1) - np.roll(r, 1)) / (2 * math.tau / k)
        return np.stack([c[0] + (r + grow) * np.cos(an) - dr * np.sin(an), c[1] + (r + grow) * np.sin(an) + dr * np.cos(an)], 1)

    def make(k, dense):
        levels = [(0.0, -0.006), (0.0, 0.003), (0.011, 0.004), (0.013, 0.0015), (0.016, 0.0015), (0.018, 0.005), (0.027, 0.005), (0.031, 0.001), (0.034, -0.012)]
        if not dense:
            levels = [(0.0, 0.002), (0.018, 0.005), (0.029, 0.004), (0.034, -0.012)]
        vs = []
        for zl, grow in levels:
            for q, (u, v) in enumerate(outline(k, grow)):
                lug = 0.06 if dense and 0.0 <= zl < 0.012 and (q // 2) % 2 else 0.0
                up = 0.012 * float(smooth((u - 0.11) / 0.07)) * (1 - zl / 0.06)
                vs.append(np.array([a[0], a[1], 0]) + way * u + side * (v * (1 - lug)) + [0, 0, zl + up])
        fs = [(m * k + q, m * k + (q + 1) % k, (m + 1) * k + (q + 1) % k, (m + 1) * k + q) for m in range(len(levels) - 1) for q in range(k)]
        fs.append(tuple(reversed(range(k))))
        return mesh_object(f"sole{s}" + ("_hi" if dense else ""), vs, fs)

    hi = make(96, True)
    shade(hi, 1.0)
    return Piece(f"sole{s}", SOLE, "boot" + s, hi, make(16, False), 0.8, 0.012)


def gloves(parts, J):
    """Gloves: the hand's own shape a size larger, a strap at the wrist, padded knuckles."""
    co, faces = parts["Body"]
    out = []
    for s, g in SIDES:
        wr = np.array(J["Wrist" + s])
        d = wr - np.array(J["LowerArm" + s])
        d /= np.linalg.norm(d)
        hi = mesh_object(f"glove{s}_hi", co, faces)
        t = (co - wr) @ d
        relax(hi, (co[:, 0] * g > 0.3) & (t > -0.07), 1, 0.4)
        put(hi, arrays(hi) + normals(hi) * (0.0016 + 0.0025 * smooth(-t / 0.03))[:, None])
        cut(hi, [(wr - d * 0.045, d, EVERYWHERE), ((0.3 * g, 0, 0), (g, 0, 0), EVERYWHERE)])
        largest(hi)
        lo = thin(copy_of(hi, f"glove{s}"), 640)
        apply(hi, "SUBSURF", levels=2, render_levels=2)
        p = arrays(hi)
        t = (p - wr) @ d
        e = -0.0014 * (1 - smooth(np.abs(t + 0.012) / 0.002)) - 0.0014 * (1 - smooth(np.abs(t + 0.037) / 0.002))
        put(hi, p + normals(hi) * e[:, None])
        shade(hi, 1 + e * 90)
        out.append(Piece(f"glove{s}", DARK, "hand" + s, hi, lo, 0.75, 0.006))
        first, last = J["Index1" + s], J["Pinky1" + s]
        along = (J["Middle1" + s] - J["Wrist" + s]).normalized()
        back = (first - last).cross(along).normalized()
        if back.x * g < 0:
            back = -back
        out.append(patch(f"knuckle{s}", WEB, "hand" + s, bvh(hi), (first + last) / 2 - along * 0.012 + back * 0.02, back, 0.074, 0.034, 0.005, up=along, bevel=0.0025, corner=0.008, rows=(3, 1), fit=0.3, rough=0.5, fine=0.0015,
                         detail=lambda x, y: -0.002 if abs(((x / 0.019) % 1) - 0.5) < 0.09 else 0))
    return out


# ---- The helmet: an egg round the skull, its rim high over the brow, lower over the ears' tops and the nape.
HELM = Vector((0, -0.044, 1.688))
RX, RY, RZ = 0.110, 0.131, 0.121


def off_front(a):
    return abs((a + math.pi) % math.tau - math.pi)


def egg(a, e):
    """The helmet's surface from its middle: `a` round it (0 ahead), `e` 0 at the rim .. 1 at the crown."""
    k = off_front(a)
    rim = 0.018 - 0.028 * float(smooth((k - 0.75) / 0.4)) - 0.032 * float(smooth((k - 1.9) / 0.5))
    low = math.asin(rim / RZ)
    lat = low + (math.pi / 2 - low) * e
    q = abs(math.cos(lat)) ** 0.92
    flare = 0.006 * max(0.0, 1 - e / 0.16) ** 2
    return Vector((math.sin(a) * (RX * q + flare), -math.cos(a) * (RY * q + flare), RZ * math.sin(lat)))


def out_of(p):
    return Vector((p.x / RX ** 2, p.y / RY ** 2, p.z / RZ ** 2)).normalized()


SCREWS = [(a, e, 0.006, 0.0014) for a, e in ((0.62, 0.2), (-0.62, 0.2), (2.5, 0.22), (-2.5, 0.22))]
VENTS = [(a, 0.62, 0.009, -0.003) for a in (1.2, -1.2, 2.1, -2.1)]


def helmet():
    def make(n, rows, dense):
        vs, tones = [], []
        inner = [(0.026, 0.026), (0.010, -0.004), (0.001, -0.003)]
        for sunk, drop in inner:  # its inside, then the rim's lip
            for k in range(n):
                p = egg(math.tau * k / n, 0.0)
                vs.append(HELM + p - Vector((p.x, p.y, 0)).normalized() * sunk + Vector((0, 0, drop)))
                tones.append(0.6)
        marks = [(egg(a, e), r, h) for a, e, r, h in SCREWS + VENTS]
        for r in range(rows + 1):
            e = r / rows * 0.985
            for k in range(n):
                p = egg(math.tau * k / n, e)
                h = 0.0018 if dense and e < 0.03 else 0.0  # the rubber edge
                if dense:
                    for q, rad, deep in marks:
                        away = (q - p).length
                        if away < rad * 2:
                            h += deep * float(smooth((rad - away) / 0.0015 + 0.5))
                vs.append(HELM + p + out_of(p) * h)
                tones.append(1.0 if h >= 0 else 0.55)
        vs.append(HELM + Vector((0, 0, RZ)))
        tones.append(1.0)
        rings = len(inner) + rows + 1
        fs = [(r * n + k, r * n + (k + 1) % n, (r + 1) * n + (k + 1) % n, (r + 1) * n + k) for r in range(rings - 1) for k in range(n)]
        fs += [((rings - 1) * n + k, (rings - 1) * n + (k + 1) % n, len(vs) - 1) for k in range(n)]
        o = mesh_object("helmet" + ("_hi" if dense else ""), vs, fs)
        if dense:
            shade(o, tones)
        return o
    return Piece("helmet", HELMET, "head", make(220, 90, True), make(28, 8, False), 0.5, 0.012)


def gaiter(under):
    """A tube of cloth bunched round the neck, up to the chin."""
    def make(n, rows, dense):
        vs, tones = [], []
        for r in range(rows + 1):
            t = r / rows
            pts, outs = around(under, (0, 0.022 - 0.022 * t, 1.475 + 0.098 * t), (0, -0.28, 1), 0.16, n, most=1.12)
            for k, (q, d) in enumerate(zip(pts, outs)):
                a = math.tau * k / n
                fold = 0.0035 * math.sin(t * 13 + 1.6 * math.sin(a * 2 + 0.7) + 0.6 * math.sin(a * 5)) if dense else 0
                puff = 0.007 + 0.006 * math.sin(math.pi * min(1, t * 1.08)) + 0.006 * (1 - t) ** 2 - (0.008 if r == rows else 0)
                vs.append(q + d * (puff + fold))
                tones.append(1 + fold * 40)
        fs = [(r * n + k, r * n + (k + 1) % n, (r + 1) * n + (k + 1) % n, (r + 1) * n + k) for r in range(rows) for k in range(n)]
        o = mesh_object("gaiter" + ("_hi" if dense else ""), vs, fs)
        if dense:
            shade(o, tones)
        return o
    return Piece("gaiter", DARK, "neck", make(120, 36, True), make(20, 5, False), 0.9, 0.012)


def tail(skin):
    """The woman's hair, tied: a tail from under the helmet's rim at the back, down over the nape to the collar."""
    def back(z):  # the back of the head at this height
        hit = skin.ray_cast(Vector((0, 0.4, z)), Vector((0, -1, 0)), 0.6)
        return hit[0].y if hit[0] else 0.06
    y = back(1.64)
    knots = [Vector((0, y - 0.012, 1.652)), Vector((0, y + 0.03, 1.638)), Vector((0, y + 0.052, 1.598)), Vector((0, y + 0.05, 1.548)), Vector((0, y + 0.04, 1.502)), Vector((0, y + 0.034, 1.472))]
    radii = [0.017, 0.019, 0.024, 0.021, 0.014, 0.004]

    def along(t):  # a smooth line through the knots (Catmull-Rom), and how thick the tail is there
        x = t * (len(knots) - 1)
        i = min(len(knots) - 2, int(x))
        u = x - i
        p = [knots[max(0, min(len(knots) - 1, i + k))] for k in (-1, 0, 1, 2)]
        q = 0.5 * ((2 * p[1]) + (p[2] - p[0]) * u + (2 * p[0] - 5 * p[1] + 4 * p[2] - p[3]) * u * u + (3 * p[1] - p[0] - 3 * p[2] + p[3]) * u ** 3)
        return q, radii[i] + (radii[i + 1] - radii[i]) * float(smooth(u))

    def make(n, rows, dense):
        vs, tones = [], []
        for r in range(rows + 1):
            t = r / rows
            q, rad = along(t)
            d = (along(min(1, t + 0.01))[0] - along(max(0, t - 0.01))[0]).normalized()
            side = Vector((1, 0, 0))
            up = d.cross(side).normalized()
            for k in range(n):
                a = math.tau * k / n
                strand = math.sin(a * 11 + 5 * t + 1.3 * math.sin(a * 3 + 7 * t)) if dense else 0
                tie = float(smooth(1 - abs(t - 0.2) / 0.035)) if dense else 0  # the band round it
                rr = rad * (1 + 0.05 * strand - 0.16 * tie)
                vs.append(q + (side * math.cos(a) * 1.25 + up * math.sin(a) * 0.85) * rr)
                tones.append(1 + 0.22 * strand - 0.45 * tie)
        vs += [along(0)[0], along(1)[0]]
        tones += [1, 1]
        fs = [(r * n + k, r * n + (k + 1) % n, (r + 1) * n + (k + 1) % n, (r + 1) * n + k) for r in range(rows) for k in range(n)]
        fs += [(len(vs) - 2, (k + 1) % n, k) for k in range(n)] + [(len(vs) - 1, rows * n + k, rows * n + (k + 1) % n) for k in range(n)]
        o = mesh_object("tail" + ("_hi" if dense else ""), vs, fs)
        if dense:
            shade(o, tones)
        return o
    return Piece("tail", HAIR, "neck", make(72, 80, True), make(10, 9, False), 0.6, 0.012)


def crop(skin):
    """Short hair on the back and the sides of the head, from under the helmet's rim down to the nape (19 Dec 2026: from
    behind the head was bare skin under the helmet). A thin shell on the skin, sunk into it along its lower and side edges;
    its front edges end under the headset's cups."""
    wide = 1.85  # rad from the back of the head to each side

    def make(n, rows, dense):
        vs, tones = [], []
        for r in range(rows + 1):
            v = r / rows
            for k in range(n + 1):
                u = k / n * 2 - 1
                a = u * wide
                low = 1.560 + 0.022 * u * u  # the hairline: lowest in the nape
                z = low + (1.725 - low) * v
                d = Vector((math.sin(a), math.cos(a), 0))
                c = Vector((0, -0.02, z))
                hit = skin.ray_cast(c + d * 0.25, -d, 0.25)
                q = hit[0] if hit[0] else c + d * 0.09
                edge = min(1.0, v / 0.14, (1 - abs(u)) / 0.1)
                strand = math.sin(a * 85 + 2.2 * math.sin(z * 190)) * math.sin(z * 260 + a * 9) if dense else 0
                vs.append(q + d * (-0.002 + 0.0058 * float(smooth(edge)) + 0.0005 * strand))
                tones.append(1 + 0.2 * strand)
        w = n + 1
        fs = [(r * w + k, r * w + k + 1, (r + 1) * w + k + 1, (r + 1) * w + k) for r in range(rows) for k in range(n)]
        i, j, m = fs[(rows // 2) * n + n // 2][:3]
        if (vs[j] - vs[i]).cross(vs[m] - vs[i]).y < 0:  # the middle of it faces the back
            fs = [f[::-1] for f in fs]
        o = mesh_object("crop" + ("_hi" if dense else ""), vs, fs)
        if dense:
            shade(o, tones)
        return o
    return Piece("crop", HAIR, "head", make(150, 60, True), make(14, 5, False), 0.75, 0.008)


def head(parts):
    """The face (his own skin), a neck gaiter, goggles, the headset, the helmet and its strap."""
    out = []
    co, faces = parts["Body"]
    if FIT:  # another head than the one all this was made round: made round this one laid where that one was, then moved over
        co = (co - np.array(FIT["at"])) / FIT["k"] + np.array(FIT["ref"])
    hi = mesh_object("face_hi", co, faces)
    if FIT:  # each corner's place in the photographed skin, kept through the cuts: baked as the skin's own colours
        hi.data.uv_layers.new(name="skin").data.foreach_set("uv", EXTRA["Body"]["uv"].ravel())
    cut(hi, [((0, 0.0, 1.505), (0, 0, 1), EVERYWHERE)])
    # Only the neck goes down to the cut: the tops of the shoulders beside and behind it are the shirt's (Yoshi, 19 Dec
    # 2026: "some neck visible on the left side"; a strip of skin lay over the collar out to the shoulder).
    low = lambda q: q.z < 1.58  # noqa: E731
    cut(hi, [((0.065, 0, 1.505), (-0.6, 0, 0.8), low), ((-0.065, 0, 1.505), (0.6, 0, 0.8), low), ((0, 0.075, 1.505), (0, -0.6, 0.8), low)])
    largest(hi)
    skin = bvh(hi)
    lo = copy_of(hi, "face")
    cut(lo, [((0, 0, 1.742), (0, -0.25, -1), EVERYWHERE)])  # the skull under the helmet isn't drawn
    g = lo.vertex_groups.new(name="keep")
    for i, q in enumerate(arrays(lo)):
        g.add([i], 0.12 if q[1] < -0.06 and q[2] < 1.69 else 1.0, "REPLACE")
    thin(lo, 900, vertex_group="keep", vertex_group_factor=1.0)
    apply(hi, "SUBSURF", levels=1, render_levels=1)
    p = arrays(hi)
    # A day's beard, the lips a little darker.
    jaw = smooth((1.60 - p[:, 2]) / 0.03) * smooth((-0.02 - p[:, 1]) / 0.03) * smooth((p[:, 2] - 1.515) / 0.02)
    mouth = (np.abs(p[:, 0]) < 0.027) & (np.abs(p[:, 2] - 1.5915) < 0.008) & (p[:, 1] < -0.12)
    shade(hi, 1.0 if FIT else 1 - 0.2 * jaw * (0.92 + 0.16 * np.random.default_rng(4).random(len(p))) - 0.16 * mouth)  # a photographed skin has its own
    out.append(Piece("face", SKIN, "head", hi, lo, 0.55, 0.008))
    if FIT:
        out[-1].skin = MPFB[:-4] + "_skin.jpg"
    whole = mesh_object("neck_under", co, faces)
    out.append(gaiter(bvh(whole)))
    bpy.data.objects.remove(whole, do_unlink=True)
    out.append(crop(skin))
    if BODY == "woman":
        out.append(tail(skin))
    out.append(helmet())
    hm = bvh(out[-1].lo)
    for s in (1, -1):
        # A rail each side, and the headset's cup under the rim, over the ear.
        out.append(patch(f"rail{s}", DARK, "head", hm, HELM + Vector((0.1 * s, 0.012, 0.022)), (s, 0.04, 0.12), 0.115, 0.022, 0.007, up=(0, 0.12, 1), bevel=0.002, corner=0.006, rows=(4, 1), fit=0.5, rough=0.5, fine=0.0015,
                         detail=lambda x, y: -0.003 if abs(((x / 0.016) % 1) - 0.5) < 0.22 and abs(y) < 0.005 else 0))
        out.append(patch(f"cup{s}", DARK, "head", skin, (0.08 * s, -0.028, 1.655), (s, 0.1, 0), 0.064, 0.086, 0.034, bevel=0.012, corner=0.027, rows=(3, 3), fit=1, rough=0.55,
                         detail=lambda x, y: -0.0016 if abs(math.hypot(x / 0.02, y / 0.029) - 1) < 0.06 else 0, reach=0.02))
    out.append(patch("shroud", DARK, "head", hm, HELM + Vector((0, -0.14, 0.055)), (0, -1, 0.42), 0.042, 0.048, 0.007, bevel=0.002, corner=0.006, rows=(1, 1), fit=0.8, rough=0.4, fine=0.0012,
                     detail=lambda x, y: -0.0035 if abs(x) < 0.01 and y < 0.012 else 0))
    pts, outs = [], []
    for k in range(40):
        a = math.tau * k / 40
        q = egg(a, 0.14 + 0.10 * float(smooth((off_front(a) - 1.2) / 1.2)))
        pts.append(HELM + q)
        outs.append(out_of(q))
    out.append(strap("helmet_band", HELMET_BAND, "head", pts, outs, 0.03, 0.0035, seg=(200, 28), closed=True))
    out.append(patch("band_clip", DARK, "head", bvh(out[-1].lo), HELM + Vector((0, 0.15, 0.0)), (0, 1, 0.1), 0.05, 0.036, 0.006, bevel=0.002, corner=0.006, rows=(1, 1), fit=0.7, rough=0.45))
    # Goggles over the eyes: the frame, the lens.
    eyes = Vector((0, -0.15, 1.673))
    out.append(patch("goggle_frame", DARK, "head", skin, eyes, (0, -1, 0.04), 0.163, 0.074, 0.016, bevel=0.005, corner=0.03, rows=(8, 2), fit=1, rough=0.6, reach=0.03, sink=0.009))
    out.append(patch("lens", VISOR, "head", bvh(out[-1].lo), eyes + Vector((0, -0.02, 0.001)), (0, -1, 0.04), 0.142, 0.054, 0.004, bevel=0.003, corner=0.025, rows=(8, 2), fit=1, rough=0.08))
    # The chin strap, from the helmet's sides under the jaw.
    for s in (1, -1):
        path, outs = [], []
        knots = [Vector((0.09 * s, -0.075, 1.675)), Vector((0.075 * s, -0.08, 1.60)), Vector((0.045 * s, -0.098, 1.553)), Vector((0.0, -0.118, 1.537))]
        for k in range(13):
            t = k / 4
            i = min(2, int(t))
            q = knots[i].lerp(knots[i + 1], t - i)
            d = Vector((q.x, q.y + 0.03, (q.z - 1.62) * 0.7)).normalized()
            hit = skin.ray_cast(q + d * 0.08, -d, 0.14)
            path.append((hit[0] if hit[0] else q) + d * 0.001)
            outs.append(d)
        out.append(strap(f"chin{s}", WEB, "head", path, outs, 0.016, 0.003, seg=(70, 8)))
    # The headset's microphone, on his left.
    out.append(strap("mic", DARK, "head", [(0.098, -0.05, 1.64), (0.09, -0.075, 1.605), (0.07, -0.1, 1.588), (0.04, -0.137, 1.585)], [(1, 0, 0.1), (1, -0.3, 0), (0.8, -0.7, 0), (0.3, -1, 0)],
                     0.006, 0.006, seg=(30, 6), round_=True, rough=0.5))
    out.append(patch("mic_end", DARK, "head", skin, (0.036, -0.15, 1.585), (0.15, -1, 0), 0.026, 0.016, 0.014, bevel=0.005, corner=0.007, rows=(1, 1), fit=1, rough=0.9))
    if FIT:
        for p in out:
            for o in {p.hi, p.lo} - {None}:
                put(o, (arrays(o) - np.array(FIT["ref"])) * FIT["k"] + np.array(FIT["at"]))
    return out
