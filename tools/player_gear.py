"""How the gear of the players' figure is made (tools/player.py): raised pieces, straps, and what hangs on the trunk.

Invented gear, nobody's in particular: no maker's mark, no lettering. Every piece is made twice from the same shape:
`hi`, dense, with its seams, webbing, stitches and bevels, for the baked textures; and `lo`, the mesh the game draws. A
piece knows its colour slot and what it hangs on (its weights).
"""
import math

import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

from player_body import mesh_object
from player_clothes import arrays, smooth

# The palette's columns (web/src/net/swat.ts SLOT).
MAIN, DARK, SKIN, VISOR, HELMET, SLEEVE, ARM_BAND, VEST, HELMET_BAND, SOLE, WEB, HAIR = range(12)


def bvh(*objs):
    v, f = [], []
    for o in objs:
        k = len(v)
        v += [tuple(p) for p in arrays(o)]
        f += [tuple(k + i for i in p.vertices) for p in o.data.polygons]
    return BVHTree.FromPolygons(v, f)


class Piece:
    """`onto`: a dense piece with no mesh of its own, baked into that other piece's textures."""

    def __init__(self, name, slot, hang, hi, lo, rough=0.8, reach=0.012, onto=None):
        self.name, self.slot, self.hang, self.hi, self.lo, self.rough, self.reach, self.onto = name, slot, hang, hi, lo, rough, reach, onto


def shade(o, values):
    """How light each point of a dense mesh is (1: the palette's own colour): baked into the colour detail."""
    a = o.data.color_attributes.new("shade", "FLOAT_COLOR", "POINT")
    v = np.clip(np.broadcast_to(np.asarray(values, dtype=float), (len(o.data.vertices),)), 0, 2)
    a.data.foreach_set("color", np.stack([v, v, v, np.ones_like(v)], 1).ravel())


def steps(half, bevel, high, rows, bevels):
    """Positions across a raised patch and how high each stands: its wall, its rounded edge, its top."""
    xs, hs = [half, half], [-0.004, high - bevel]
    for k in range(1, bevels + 1):
        a = math.pi / 2 * k / bevels
        xs.append(half - bevel * (1 - math.cos(a)))
        hs.append(high - bevel * (1 - math.sin(a)))
    inner = half - bevel
    mid = [-inner + 2 * inner * k / rows for k in range(1, rows)]
    return [-x for x in xs] + mid + xs[::-1], hs + [high] * len(mid) + hs[::-1]


def patch(name, slot, hang, under, at, normal, w, h, high, up=(0, 0, 1), bevel=0.004, corner=0.012, rows=(3, 3), fine=0.003,
          detail=None, fit=0.0, rough=0.8, taper=0.0, tone=None, reach=0.012, sink=0.0):
    """A raised piece lying on `under`: a plate, a pouch, a pad. `fit` 0..1: how far its back is a plain curve instead of
    every fold under it. `detail(x, y)`: extra height (m) on the dense one, `tone(x, y)`: its shade; x, y from its middle."""
    N = Vector(normal).normalized()
    U = (Vector(up) - N * Vector(up).dot(N)).normalized()
    R = U.cross(N)
    at = Vector(at)

    def ground(x, y):
        p = at + R * x + U * y
        hit = under.ray_cast(p + N * 0.2, -N, 0.5)
        return (hit[0] - p).dot(N) if hit[0] else None

    A, b = [], []
    for s in np.linspace(-1, 1, 11):
        for t in np.linspace(-1, 1, 11):
            d = ground(s * w / 2, t * h / 2)
            if d is not None:
                A.append([1, s, t, s * s, t * t, s * t])
                b.append(d)
    if len(b) < 12:
        raise ValueError(f"{name}: nothing under it")
    A, b = np.array(A), np.array(b)
    # What falls far behind (past an edge) doesn't pull the curve with it.
    ok = b > np.percentile(b, 50) - 0.06
    c = np.linalg.lstsq(A[ok], b[ok], rcond=None)[0]
    c[0] += float(np.percentile((b - A @ c)[ok], 80)) * fit - sink

    def plain(x, y):
        s, t = 2 * x / w, 2 * y / h
        return float(np.dot(c, [1, s, t, s * s, t * t, s * t]))

    def make(nx, ny, bevels, dense):
        xs, hx = steps(w / 2, bevel, high, nx, bevels)
        ys, hy = steps(h / 2, bevel, high, ny, bevels)
        co, tones = [], []
        for j, y0 in enumerate(ys):
            for i, x0 in enumerate(xs):
                x, y = x0, y0
                cx, cy = w / 2 - corner, h / 2 - corner
                if abs(x) > cx and abs(y) > cy:
                    u, v = (abs(x) - cx) / corner, (abs(y) - cy) / corner
                    x = math.copysign(cx + corner * u * math.sqrt(1 - v * v / 2), x)
                    y = math.copysign(cy + corner * v * math.sqrt(1 - u * u / 2), y)
                z = min(hx[i], hy[j])
                top = z > high * 0.6
                d = detail(x, y) if dense and detail and top else 0.0
                light = tone(x, y) if tone and top else 1.0 + min(0, d) * 60 if top else 0.8
                x *= 1 - taper * (y / h + 0.5)
                q = ground(x, y)
                f = plain(x, y)
                q = f if q is None else max(q, f - 0.03)
                base = min(q, f) - 0.002 if z < 0 else q * (1 - fit) + f * fit
                co.append(at + R * x + U * y + N * (base + z + d))
                tones.append(light)
        n = len(xs)
        faces = [(j * n + i, j * n + i + 1, (j + 1) * n + i + 1, (j + 1) * n + i) for j in range(len(ys) - 1) for i in range(n - 1)]
        o = mesh_object(name + ("_hi" if dense else ""), co, faces)
        if dense:
            shade(o, tones)
        return o

    hi = make(max(4, int(w / fine)), max(4, int(h / fine)), 4, True)
    small = max(w, h) < 0.07  # a clip, a strap's end: its edge is a pixel wide
    lo = make(rows[0], rows[1], 1, False) if small else make(rows[0] * 2, rows[1] * 2, 2 if bevel > 0.003 else 1, False)
    return Piece(name, slot, hang, hi, lo, rough, reach)


def strap(name, slot, hang, path, outward, width, thick, seg=(40, 10), closed=False, rough=0.85, round_=False, only_hi=False):
    """A band along `path` (points), lying with its back to `-outward` (a vector a point)."""
    path = [Vector(p) for p in path]
    outward = [Vector(n).normalized() for n in outward]
    n0 = len(path)
    length = sum((path[(i + 1) % n0] - path[i]).length for i in range(n0 if closed else n0 - 1))

    def at(t):
        if closed:
            u = (t % 1) * n0
            i = int(math.floor(u)) % n0
            f = u - math.floor(u)
            return path[i].lerp(path[(i + 1) % n0], f), outward[i].lerp(outward[(i + 1) % n0], f).normalized()
        u = min(max(t, 0), 1) * (n0 - 1)
        i = min(int(math.floor(u)), n0 - 2)
        f = u - i
        return path[i].lerp(path[i + 1], f), outward[i].lerp(outward[i + 1], f).normalized()

    def make(n, dense):
        if round_:
            k = 10 if dense else 7
            prof = [(math.cos(math.tau * q / k) * width / 2, math.sin(math.tau * q / k) * thick / 2 + thick / 2) for q in range(k)]
        else:
            b = min(thick * 0.45, 0.002)
            m = 14 if dense else 1
            prof = [(-width / 2, -0.002), (-width / 2, thick - b), (-width / 2 + b, thick)]
            prof += [(-width / 2 + b + (width - 2 * b) * q / m, thick) for q in range(1, m)]
            prof += [(width / 2 - b, thick), (width / 2, thick - b), (width / 2, -0.002)]
        co, tones, faces = [], [], []
        rings = n if closed else n + 1
        e = 0.5 / n
        for r in range(rings):
            t = r / n
            p, N = at(t)
            T = (at(t + e)[0] - at(t - e)[0]).normalized()
            N = (N - T * N.dot(T)).normalized()
            S = T.cross(N)
            for x, z in prof:
                d = 0.0
                if dense and not round_ and z >= thick - 1e-9:
                    d = (-0.0007 if abs(abs(x) - width * 0.38) < 0.0013 else 0) + 0.00025 * math.sin(t * length / 0.0011)
                co.append(p + S * x + N * (z + d))
                tones.append(0.9 if d < -0.0004 else 1.0)
        k = len(prof)
        for r in range(n):
            for q in range(k if round_ else k - 1):
                faces.append((r * k + q, r * k + (q + 1) % k, ((r + 1) % rings) * k + (q + 1) % k, ((r + 1) % rings) * k + q))
        o = mesh_object(name + ("_hi" if dense else ""), co, faces)
        if dense:
            shade(o, tones)
        return o

    return Piece(name, slot, hang, make(max(seg[0], int(length / 0.003)), True), None if only_hi else make(seg[1] * 2, False), rough, 0.006)


def around(under, centre, axis, radius, n, start=(0, -1, 0), off=0.0, most=1.6):
    """Points round a limb or the waist on `under`: rays from outside towards the axis; with the ways out."""
    C = Vector(centre)
    A = Vector(axis).normalized()
    X = (Vector(start) - A * Vector(start).dot(A)).normalized()
    Y = A.cross(X)
    outs = [X * math.cos(math.tau * k / n) + Y * math.sin(math.tau * k / n) for k in range(n)]
    r = []
    for d in outs:
        hit = under.ray_cast(C + d * radius, -d, radius)
        r.append((hit[0] - C).dot(d) if hit[0] else np.nan)
    r = np.array(r)
    r = np.where(np.isnan(r), np.nanmedian(r), r)
    r = np.minimum(r, np.median(r) * most)
    for _ in range(4):  # taut: no band dips into a fold
        r = np.maximum(r, (np.roll(r, 1) + np.roll(r, -1)) / 2)
    for _ in range(3):
        r = (np.roll(r, 1) + np.roll(r, -1) + 2 * r) / 4
    return [C + d * (x + off) for d, x in zip(outs, r)], outs


# ---- What the dense pieces show.
def webbing(rows, width=0.025, bar=0.038, w=1.0):
    """Rows of webbing sewn down every few centimetres."""
    def f(x, y):
        if abs(x) > w / 2 - 0.008:
            return 0.0
        for y0 in rows:
            d = abs(y - y0)
            if d < width / 2:
                tack = abs(((x / bar) % 1) - 0.5) * bar
                return float(smooth((width / 2 - d) / 0.0015)) * (0.0026 if tack > 0.0028 else 0.0008) + 0.0002 * math.sin(x / 0.0011)
        return 0.0
    return f


def stitched(w, h, inset=0.006, extra=None):
    """A seam a little inside the edge, with its stitches."""
    def f(x, y):
        dx, dy = w / 2 - abs(x), h / 2 - abs(y)
        z = 0.0
        if abs(min(dx, dy) - inset) < 0.0018:
            z -= 0.0012 * (1.0 if ((y if dx < dy else x) / 0.004) % 1 < 0.7 else 0.35)
        return z + (extra(x, y) if extra else 0.0)
    return f


def line(at, half, deep):
    """A groove (or with `deep` under 0 a ridge) across at height `at`."""
    return lambda x, y: -deep if abs(y - at) < half else 0.0


def carrier(shirt):
    """The plate carrier and what it carries."""
    out = []
    body = bvh(shirt)
    hang = "torso"
    out.append(patch("plate_front", VEST, hang, body, (0, -0.12, 1.275), (0, -1, 0.1), 0.285, 0.335, 0.026, bevel=0.009, corner=0.055, rows=(5, 6), fit=0.85,
                     detail=stitched(0.285, 0.335, 0.011, webbing([0.125, 0.087], w=0.24)), taper=0.16, reach=0.02))
    out.append(patch("plate_back", VEST, hang, body, (0, 0.12, 1.285), (0, 1, 0.06), 0.295, 0.365, 0.028, bevel=0.009, corner=0.055, rows=(5, 6), fit=0.85,
                     detail=stitched(0.295, 0.365, 0.011, webbing([-0.155], w=0.25)), taper=0.16, reach=0.02))
    for s, g in (("L", 1), ("R", -1)):
        # A wide band under each arm, webbing on it; and over the shoulders, padded.
        out.append(patch(f"side{s}", VEST, hang, body, (0.17 * g, 0.005, 1.19), (g, 0, 0.02), 0.235, 0.15, 0.011, rows=(5, 2), fit=0.7,
                         detail=webbing([0.05, 0.0, -0.05], w=0.23), reach=0.015))
        path, outs = [], []
        for k in range(13):
            a = math.radians(-12 + 204 * k / 12)
            d = Vector((0, -math.cos(a), math.sin(a)))
            c = Vector((0.094 * g, 0.005, 1.37))
            hit = body.ray_cast(c + d * 0.4, -d, 0.5)
            path.append((hit[0] or c + d * 0.12) + d * 0.002)
            outs.append(d)
        out.append(strap(f"shoulder{s}", VEST, hang, path, outs, 0.062, 0.014, seg=(60, 8)))
    front = bvh(shirt, *[p.lo for p in out])
    # Three magazine pouches across the front, the magazines standing out of them.
    for k, x in enumerate((-0.085, 0.0, 0.085)):
        out.append(patch(f"mag{k}", DARK, hang, front, (x, -0.16, 1.275), (0, -1, 0.1), 0.06, 0.13, 0.03, bevel=0.007, corner=0.008, rows=(2, 2), fit=1, rough=0.42,
                         detail=lambda x, y: 0.0012 if abs(((x / 0.012) % 1) - 0.5) < 0.2 else 0, reach=0.015))
        out.append(patch(f"magpouch{k}", VEST, hang, front, (x, -0.16, 1.222), (0, -1, 0.1), 0.076, 0.125, 0.039, bevel=0.008, corner=0.01, rows=(2, 2), fit=1,
                         detail=stitched(0.076, 0.125, 0.007, webbing([0.0], w=0.07, bar=0.03)), reach=0.015))
    out.append(patch("admin", VEST, hang, front, (0.045, -0.16, 1.385), (0, -1, 0.12), 0.11, 0.062, 0.014, corner=0.008, rows=(2, 1), fit=1,
                     detail=stitched(0.11, 0.062, 0.005, line(0.016, 0.0015, 0.0015))))

    # A flat pack on the back: its zip, its webbing, a pocket, a handle.
    def pack(x, y):
        u = max(abs(x) / 0.092, abs(y) / 0.128)
        z = -0.0028 if abs(u - 1) < 0.02 else 0.0
        if abs(u - 1) < 0.007:
            z += 0.0018
        return z + webbing([0.0, -0.045, -0.085], w=0.165)(x, y)
    out.append(patch("pack", VEST, hang, front, (0, 0.17, 1.275), (0, 1, 0.06), 0.215, 0.285, 0.05, bevel=0.017, corner=0.035, rows=(4, 4), fit=1, detail=pack, taper=0.08, reach=0.02))
    on = bvh(shirt, *[p.lo for p in out])
    out.append(patch("pack_pocket", VEST, hang, on, (0, 0.24, 1.345), (0, 1, 0.06), 0.15, 0.085, 0.016, bevel=0.007, corner=0.015, rows=(3, 2), fit=1,
                     detail=stitched(0.15, 0.085, 0.006, line(0.022, 0.002, 0.002))))
    h0 = Vector((0, 0.158, 1.412))
    loop = [h0 + Vector(p) for p in ((-0.035, 0, 0), (-0.03, 0.02, 0.018), (0, 0.028, 0.026), (0.03, 0.02, 0.018), (0.035, 0, 0))]
    out.append(strap("handle", WEB, hang, loop, [(0, 0.3, 1)] * 5, 0.024, 0.005, seg=(30, 4)))
    for g in (1, -1):
        for z in (1.21, 1.33):
            out.append(patch(f"strap{g}{z}", WEB, hang, on, (0.125 * g, 0.18, z), (0.35 * g, 1, 0.03), 0.05, 0.018, 0.004, bevel=0.0015, corner=0.003, rows=(2, 1), fit=0.6))
    # The radio on his left with its short aerial, a pouch on his right.
    out.append(patch("radio", DARK, hang, on, (0.2, 0.06, 1.215), (1, 0.55, 0.02), 0.062, 0.125, 0.036, bevel=0.007, corner=0.009, rows=(2, 2), fit=1, rough=0.5, detail=stitched(0.062, 0.125, 0.006)))
    a0 = Vector((0.088, 0.165, 1.36))  # the aerial stands at the pack's left corner, its wire inside
    out.append(strap("aerial", DARK, hang, [a0, a0 + Vector((0.004, 0.004, 0.08)), a0 + Vector((0.008, 0.012, 0.17))], [(1, 0, 0)] * 3, 0.009, 0.009, seg=(10, 3), round_=True, rough=0.5))
    out.append(patch("med", DARK, hang, on, (-0.2, 0.05, 1.185), (-1, 0.5, 0.02), 0.095, 0.12, 0.042, bevel=0.011, corner=0.015, rows=(2, 2), fit=1,
                     detail=stitched(0.095, 0.12, 0.008, line(0.02, 0.0015, 0.0018))))
    return out


def waist(shirt, trousers, J):
    """The belt, its pouches, the holster and the knee pads."""
    out = []
    pts, outs = around(bvh(shirt, trousers), (0, 0.005, 1.005), (0, 0.03, 1), 0.4, 48, off=0.001)
    out.append(strap("belt", DARK, "hips", pts, outs, 0.05, 0.007, seg=(200, 22), closed=True, rough=0.7))
    out.append(patch("buckle", DARK, "hips", bvh(out[0].lo), (0, -0.2, 1.005), (0, -1, 0), 0.06, 0.046, 0.007, bevel=0.002, corner=0.006, rows=(1, 1), fit=1, rough=0.35))
    on = bvh(shirt, trousers, out[0].lo)
    for n, a, w, h, t in (("dump", 148, 0.12, 0.13, 0.04), ("util", 205, 0.085, 0.105, 0.045), ("small", 97, 0.07, 0.085, 0.03), ("pistolmags", 50, 0.075, 0.1, 0.03)):
        d = Vector((math.sin(math.radians(a)), -math.cos(math.radians(a)), 0))
        out.append(patch(n, DARK, "hips", on, Vector((0, 0.005, 0.975)) + d * 0.18, d, w, h, t, bevel=0.009, corner=0.012, rows=(2, 2), fit=1, taper=-0.08,
                         detail=stitched(w, h, 0.007, lambda x, y, h=h: 0.0022 if y > h * 0.12 else (-0.001 if y > h * 0.1 else 0)), reach=0.015))
    # The holster on his right thigh, with its two straps round the leg.
    leg = bvh(trousers)
    hp, kn = J["UpperLegR"], J["LowerLegR"]
    ax = (hp - kn).normalized()
    for k, t in enumerate((0.30, 0.43)):
        pts, outs = around(leg, hp.lerp(kn, t), ax, 0.16, 28, start=(-1, 0, 0), off=0.001)
        out.append(strap(f"thigh{k}", WEB, "thighR", pts, outs, 0.03, 0.004, seg=(120, 14), closed=True))
    on = bvh(trousers, out[-1].lo, out[-2].lo)
    c = hp.lerp(kn, 0.34) + Vector((-0.1, 0, 0))
    out.append(patch("holster_plate", DARK, "thighR", on, c, (-1, -0.12, 0.05), 0.105, 0.19, 0.012, up=ax, corner=0.025, rows=(2, 3), fit=0.9, rough=0.5))
    out.append(patch("holster", DARK, "thighR", bvh(out[-1].lo), c + Vector((-0.02, -0.005, 0.005)), (-1, -0.12, 0.05), 0.062, 0.2, 0.03, up=ax, bevel=0.01, corner=0.014, rows=(2, 3), fit=1, rough=0.45, taper=-0.25,
                     detail=lambda x, y: -0.0022 if abs(x) < 0.004 or abs(y - 0.055) < 0.002 else 0))

    def cap(x, y):
        r = math.hypot(x / 0.046, y / 0.062)
        groove = r < 1.05 and abs(((y + 0.006 * math.cos(x * 40)) / 0.024) % 1 - 0.5) < 0.07
        return 0.007 * (1 - float(smooth(r))) - (0.0022 if groove else 0)

    for s, g in (("L", 1), ("R", -1)):
        kn, hp, an = J["LowerLeg" + s], J["UpperLeg" + s], J["Ankle" + s]
        for k, (p, a) in enumerate(((kn.lerp(hp, 0.17), hp - kn), (kn.lerp(an, 0.2), kn - an))):
            pts, outs = around(leg, p, a, 0.13, 26, off=0.0005)
            out.append(strap(f"kneeband{k}{s}", WEB, "knee" + s, pts, outs, 0.026, 0.004, seg=(110, 12), closed=True))
        on = bvh(trousers, out[-1].lo, out[-2].lo)
        c = kn + Vector((0, -0.08, -0.005))
        out.append(patch("knee" + s, DARK, "knee" + s, on, c, (0.06 * g, -1, 0.03), 0.135, 0.205, 0.015, bevel=0.006, corner=0.04, rows=(4, 5), fit=0.75, detail=stitched(0.135, 0.205, 0.008), reach=0.02))
        out.append(patch("kneecap" + s, DARK, "knee" + s, bvh(out[-1].lo), c + Vector((0, -0.02, 0)), (0.06 * g, -1, 0.03), 0.098, 0.135, 0.009, bevel=0.005, corner=0.04, rows=(3, 4), fit=0.6, detail=cap, rough=0.42))
    return out
