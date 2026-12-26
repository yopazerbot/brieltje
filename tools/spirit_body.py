"""The body of the spirit of the brook, for tools/brook_spirit.py: an old hollow pollard willow that pulled itself out of
the bank. Its own design, from the pollards along a Flemish brook. Every piece of wood is a patch (tools/spirit_wood.py).

It stands on its knuckles: a hollow stem split open down the front with the lantern deep inside, a low knotty crown with
two eyes grown out of its burrs and a crack for a mouth, a club for a left arm (the root ball it stood on), a long forked
root for a right one, two short legs of wound roots, and roots that drag behind. Six plates of bark close the split. On
its back two sawn limbs, a plank of a rowing boat grown in, a knothole, and round it old fence wire (`hair`: with the
rods, the water weed, the loose bark and the last leaves, everything thin that swings).

Blender's axes: z up, the front -y; it stands with its feet on z = 0. Metres.
"""
import math

import numpy as np

from spirit_wood import Burr, Callus, Strand, frames, spline, step, unit

# ---------------------------------------------------------------------------------------------- the bones
# Each a pivot; no bone hangs from another here: the game works out where each is (world/spiritPose.ts).
BONES = [
    ('hips', (0.0, 0.70, 1.35)), ('spine', (0.0, 0.42, 2.20)), ('chest', (0.0, 0.0, 3.00)), ('head', (0.03, -0.38, 3.72)),
    ('plate0', None), ('plate1', None), ('plate2', None), ('plate3', None), ('plate4', None), ('plate5', None),
    ('upperL', (-1.18, -0.15, 3.38)), ('foreL', (-2.36, -0.50, 2.08)), ('handL', (-2.24, -1.30, 0.86)),
    ('upperR', (1.12, -0.12, 3.34)), ('foreR', (2.52, -0.32, 2.22)), ('handR', (2.22, -1.48, 0.66)), ('gripR', (2.12, -1.78, 0.34)),
    ('thighL', (-0.55, 0.72, 1.40)), ('shinL', (-0.92, 0.66, 0.86)), ('footL', (-0.95, 0.52, 0.30)),
    ('thighR', (0.55, 0.78, 1.40)), ('shinR', (0.96, 0.90, 0.88)), ('footR', (0.92, 0.72, 0.30)),
    ('dragL', (-0.35, 1.05, 1.10)), ('dragR', (0.35, 1.08, 1.10)),
]
B = {name: i for i, (name, _) in enumerate(BONES)}
PIVOT = {name: np.array(p, float) for name, p in BONES if p}


def one(name):
    """Carried by one bone."""
    b = B[name]
    return lambda p, t: (np.full(p.shape[:-1], b), np.full(p.shape[:-1], b), np.zeros(p.shape[:-1]))


def stem_bones(p, t):
    z = p[..., 2]
    low = z < 2.25
    return (np.where(low, B['hips'], B['spine']), np.where(low, B['spine'], B['chest']), np.where(low, step(1.35, 2.0, z), step(2.45, 3.1, z)))


class Limb:
    """An arm or a leg: its middle line, and which bone carries it from where. Corners take the nearest spot on it."""

    def __init__(self, points, bones, joints, width):
        R, self.L = spline(points, 96)
        self.P, self.bones, self.width = np.asarray(points, float), [B[b] for b in bones], width
        self.C = R[:, :3]
        self.at = [self.near(PIVOT[j]) for j in joints]

    def near(self, p):
        return float(np.argmin(np.linalg.norm(self.C - p, axis=1))) / 95

    def __call__(self, p, t):
        q = p.reshape(-1, 3)
        u = np.empty(len(q))
        for i in range(0, len(q), 20000):
            u[i:i + 20000] = np.argmin(((q[i:i + 20000, None] - self.C[None]) ** 2).sum(-1), axis=1) / 95
        a, b, w = np.full(len(q), self.bones[0]), np.full(len(q), self.bones[0]), np.zeros(len(q))
        for k, j in enumerate(self.at):
            hit = u > j - self.width
            a[hit], b[hit], w[hit] = self.bones[k], self.bones[k + 1], step(j - self.width, j + self.width, u[hit])
        s = p.shape[:-1]
        return a.reshape(s), b.reshape(s), w.reshape(s)


ARM_L = Limb([(-1.05, -0.10, 3.42, .5), (-1.18, -0.15, 3.38, .5), (-1.84, -0.20, 2.92, .4), (-2.36, -0.50, 2.08, .4), (-2.42, -0.95, 1.38, .4), (-2.24, -1.30, 0.86, .4), (-2.16, -1.50, 0.42, .5), (-2.14, -1.56, 0.1, .5)],
             ('upperL', 'foreL', 'handL'), ('foreL', 'handL'), 0.07)
ARM_R = Limb([(1.0, -0.08, 3.38, .4), (1.12, -0.12, 3.34, .4), (1.86, 0.0, 3.02, .3), (2.52, -0.32, 2.22, .3), (2.54, -0.92, 1.44, .3), (2.22, -1.48, 0.66, .2), (2.12, -1.78, 0.34, .2), (2.05, -2.7, 0.06, .1)],
             ('upperR', 'foreR', 'handR', 'gripR'), ('foreR', 'handR', 'gripR'), 0.06)
LEG_L = Limb([(-0.45, 0.76, 1.55, .5), (-0.55, 0.72, 1.40, .5), (-0.92, 0.66, 0.86, .4), (-0.95, 0.52, 0.30, .4), (-0.95, 0.45, 0.05, .4)], ('thighL', 'shinL', 'footL'), ('shinL', 'footL'), 0.10)
LEG_R = Limb([(0.45, 0.80, 1.55, .5), (0.55, 0.78, 1.40, .5), (0.96, 0.90, 0.88, .4), (0.92, 0.72, 0.30, .4), (0.92, 0.66, 0.05, .4)], ('thighR', 'shinR', 'footR'), ('shinR', 'footR'), 0.10)

HEART = np.array([0.02, -0.02, 2.46])
EYES = [(np.array([-0.30, -1.15, 3.96]), 0.118, 0.050), (np.array([0.29, -1.13, 3.99]), 0.090, 0.042)]  # where, the hole's ring, its lip


def split_at(z):
    """The split down its front at height z: where its middle is, and half its width."""
    mid = 0.07 * np.sin(2.6 * (z - 2.1)) + 0.03 * np.sin(6.1 * z)
    wide = np.interp(z, [1.25, 1.55, 1.85, 2.15, 2.45, 2.70, 2.95, 3.25, 3.55, 3.95], [0.0, 0.05, 0.16, 0.25, 0.31, 0.27, 0.20, 0.17, 0.10, 0.085])
    return mid, wide


def stem_at(z):
    """The hollow stem at height z: its middle (x, y) and its half widths."""
    zs = [1.05, 1.6, 2.2, 2.8, 3.35, 3.85]
    f = lambda v: np.interp(z, zs, v)
    return f([0.02, 0, -0.03, -0.02, 0.03, 0.04]), f([0.76, 0.62, 0.40, 0.12, -0.16, -0.40]), f([0.60, 0.78, 0.95, 1.05, 1.02, 0.66]), f([0.56, 0.72, 0.84, 0.88, 0.80, 0.58])


def build():
    P = []
    seed = [100]

    def new():
        seed[0] += 1
        return seed[0]

    def strand(set_name, bones, pts, **k):
        p = Strand(set_name, bones, pts, new(), **k)
        P.append(p)
        return p

    def burr(set_name, bones, c, r, **k):
        p = Burr(set_name, bones, c, r, new(), **k)
        P.append(p)
        return p

    def bundle(set_name, bones, pts, girths, twist, s, spread=0.60, wander=0.35, start=0.10, stop=(0.80, 1.0), ends='taper', knots=1, bare=0.0, lump=0.2, name=""):
        """A limb grown out of strands wound round each other; `girths`: each one's share of the limb's own."""
        rs = np.random.RandomState(s)
        R, _ = spline(pts, 48)
        C, r = R[:, :3], R[:, 3]
        T, N, Bn = frames(C)
        u = np.linspace(0, 1, 48)
        for k, g in enumerate(girths):
            a0 = 2 * math.pi * k / len(girths) + rs.uniform(-0.35, 0.35)
            t0, t1 = rs.uniform(0, start), rs.uniform(*stop)
            i = np.nonzero((u >= t0) & (u <= t1))[0]
            t = u[i]
            a = a0 + twist * rs.uniform(0.6, 1.4) * 2 * math.pi * t + wander * np.sin(t * rs.uniform(5, 9) + k)
            o = r[i] * spread * (1 + 0.22 * np.sin(t * 9 + k * 2.1)) * (1.15 - g * 0.35)
            q = C[i] + N[i] * (np.cos(a) * o)[:, None] + Bn[i] * (np.sin(a) * o)[:, None]
            f = (t - t0) / (t1 - t0)
            rad = r[i] * g * (1 - 0.4 * step(0.78, 1, f)) * (0.8 + 0.2 * step(0, 0.12, f))
            strand(set_name, bones, np.c_[q, rad][::3], lump=lump, knots=knots, bare=bare + rs.uniform(-0.12, 0.08), end=ends if k % 2 else 'torn', name=name)

    def roots(set_name, bones, at, d, L, r, n, s, spread=0.5, droop=0.3, upto=2, floor=0.02):
        rs = np.random.RandomState(s)
        for k in range(n):
            e, p, l, q = unit(unit(d) + rs.uniform(-spread, spread, 3)), np.array(at, float), L * rs.uniform(0.6, 1.1), r * rs.uniform(0.6, 1.1)
            pts = []
            for i in range(7):
                t = i / 6
                pts.append((*p, q * (1 - 0.92 * t)))
                e = unit(e + rs.uniform(-0.38, 0.38, 3) + np.array([0, 0, -droop * 0.4]))
                p = p + e * l / 6
                if p[2] < floor + q * (1 - t) * 0.4:
                    p[2] = floor + q * (1 - t) * 0.4
                    e[2] = abs(e[2]) * 0.1
            strand(set_name, bones, pts, lump=0.2, density=0.8).upto = upto

    def stub(set_name, bones, c, d, r, l, end='sawn', **k):
        """What is left of a limb that was sawn or torn off."""
        c, d = np.array(c, float), unit(d)
        return strand(set_name, bones, [(*(c - d * r * 0.6), r * 1.25), (*(c + d * l * 0.5), r), (*(c + d * l), r * 0.94)], end=end, lump=0.10, density=1.3, **k)

    # ------------------------------------------------------------------ the hollow stem
    rs = np.random.RandomState(40)
    zs = np.linspace(1.0, 3.86, 9)
    n = 16  # even: the split lies between two of them
    holes = [(0.62, 2.05, 0.26, 0.19), (-0.95, 2.95, 0.22, 0.13)]  # knotholes at the back: round it from its spine, height, half its height, half its width (m)
    for k in range(n):
        pts = []
        a0 = 2 * math.pi * (k + 0.5) / n - math.pi  # 0 is the front
        for z in zs:
            cx, cy, a, b = stem_at(z)
            mid, wide = split_at(z)
            g, s = wide / a, 1 if a0 >= 0 else -1
            t = s * (g + abs(a0) * (math.pi - g) / math.pi) + 0.09 * math.sin(z * 2.3 + k * 1.9) * step(0.2, 0.9, abs(a0)) + mid / a * (1 - abs(a0) / math.pi) ** 2
            for ha, hz, hh, hw in holes:
                d = np.angle(np.exp(1j * (t - (math.pi + ha))))
                t += np.sign(d) * hw / a * math.exp(-((z - hz) / hh) ** 2) * math.exp(-(d / 0.5) ** 2)
            j = 1 + 0.09 * math.sin(z * 3.1 + k * 2.7)
            pts.append((cx + a * j * math.sin(t), cy - b * j * math.cos(t), z, 0.255 * rs.uniform(0.78, 1.18) * (1 + 0.14 * math.sin(z * 4 + k))))
        strand('stem', stem_bones, pts, end='torn' if k % 3 == 0 else 'taper', bare={0: 0.16, n - 1: 0.10, 3: 0.20, 10: 0.26, 12: 0.12}.get(k, -0.05), knots=2, lump=0.2, density=0.8, name='rib')
    # The split's torn edges: pale splinters along them, and strands that still hold it together across.
    for k in range(16):
        z = rs.uniform(1.75, 3.35)
        mid, wide = split_at(z)
        s = 1 if k % 2 else -1
        cx, cy, a, b = stem_at(z)
        x = cx + mid + s * (wide + 0.05)
        y = cy - b - 0.02 + abs(x) * 0.12
        l = rs.uniform(0.25, 0.6)
        strand('stem', stem_bones, [(x, y, z, 0.035), (x - s * 0.03, y - 0.03, z + l * 0.5, 0.026), (x - s * rs.uniform(0.02, 0.12), y - rs.uniform(0.03, 0.10), z + l, 0.010)], bare=1.0, end='torn', lump=0.1, density=1.2).upto = 1
    for z0, z1, r in ((2.02, 2.34, 0.040), (2.83, 2.52, 0.034), (2.42, 2.98, 0.022), (3.12, 3.24, 0.046), (1.74, 1.86, 0.04)):
        (m0, w0), (m1, w1) = split_at(z0), split_at(z1)
        c0, c1 = stem_at(z0), stem_at(z1)
        pts = [(c0[0] + m0 - w0 - 0.16, c0[1] - c0[3] + 0.02, z0, r * 1.5), (c0[0] + m0 - w0 * 0.4, c0[1] - c0[3] + 0.05, z0 * 0.7 + z1 * 0.3 + 0.03, r),
               (c1[0] + m1 + w1 * 0.4, c1[1] - c1[3] + 0.07, z0 * 0.3 + z1 * 0.7 - 0.03, r * 0.9), (c1[0] + m1 + w1 + 0.16, c1[1] - c1[3] + 0.02, z1, r * 1.5)]
        strand('stem', stem_bones, pts, bare=0.1, density=1.2).upto = 1
    # What the lantern hangs in: thin roots down the hollow and round it.
    for k in range(6):
        a = 2 * math.pi * k / 6 + 0.4
        x, y = 0.34 * math.sin(a), 0.30 * math.cos(a)
        strand('stem', stem_bones, [(x * 1.3, y * 1.3 - 0.1, 3.45, 0.05), (x * 0.9, y * 0.9 - 0.05, 3.05, 0.035), (HEART[0] + x * 0.95, HEART[1] + y * 0.95, 2.62, 0.028), (HEART[0] + x * 0.8, HEART[1] + y * 0.8, 2.2, 0.022), (x * 1.5, y * 1.4 + 0.2, 1.55, 0.05)], density=0.7).upto = 1
    # Its foot: roots flow out of the stem.
    for k in range(15):
        a = 2 * math.pi * k / 15
        roots('stem', one('hips'), (0.50 * math.sin(a), 0.75 - 0.48 * math.cos(a), 1.32), (0.45 * math.sin(a), -0.35 * math.cos(a), -1), 1.05 * rs.uniform(0.7, 1.25), 0.16, 1, 830 + k, spread=0.2, droop=0.25, upto=1)
    # The knotholes' healed rims.
    for ha, hz, hh, hw in holes:
        cx, cy, a, b = stem_at(hz)
        t = math.pi + ha
        d = unit((math.sin(t) / a, -math.cos(t) / b, 0.05))
        P.append(Callus('stem', stem_bones, np.array([cx + a * math.sin(t), cy - b * math.cos(t), hz]) + d * 0.25, d, hw * 0.95, 0.06, new(), deep=0.0, squash=1.4, density=1.2))
    # The shoulders: old burrs with sawn knuckles; the left one far heavier.
    burr('stem', one('chest'), (-0.98, -0.12, 3.46), 0.50, squash=(1.1, 1.0, 0.86), amp=0.30, name='shoulder')
    burr('stem', one('chest'), (0.94, -0.06, 3.40), 0.40, squash=(1.05, 0.95, 0.95), amp=0.28, name='shoulder')
    burr('stem', one('chest'), (0.02, 0.34, 3.66), 0.50, squash=(1.5, 0.9, 0.62), amp=0.26)
    burr('stem', one('chest'), (-0.42, 0.62, 3.30), 0.30, amp=0.34)
    for c, d, r, l in (((-1.10, -0.02, 3.86), (-0.35, 0.1, 1), 0.085, 0.24), ((-1.36, -0.30, 3.62), (-1, -0.5, 0.75), 0.105, 0.26), ((-0.80, -0.42, 3.80), (0.1, -0.9, 0.9), 0.07, 0.17),
                       ((-1.02, 0.28, 3.72), (-0.3, 1, 0.6), 0.075, 0.2), ((1.12, 0.02, 3.72), (0.5, 0.2, 1), 0.075, 0.26), ((0.98, -0.36, 3.58), (0.4, -1, 0.5), 0.06, 0.15), ((-0.45, 0.82, 3.50), (-0.2, 0.8, 0.8), 0.09, 0.22)):
        stub('stem', one('chest'), c, d, r, l).upto = 1
    # Its back: two old limbs broken off, and the plank of a rowing boat the wood has grown round.
    strand('stem', one('chest'), [(0.50, 0.62, 3.40, 0.20), (0.66, 0.92, 3.86, 0.155), (0.78, 1.20, 4.28, 0.135), (0.80, 1.32, 4.62, 0.125)], end='torn', lump=0.2, knots=2, name='limb')
    strand('stem', one('chest'), [(-0.50, 0.80, 2.95, 0.19), (-0.68, 1.16, 3.26, 0.15), (-0.86, 1.46, 3.44, 0.14)], end='sawn', lump=0.2, knots=2, name='limb')
    plank = strand('stem', one('spine'), [(0.06, 1.66, 1.36, 0.1), (0.20, 1.58, 2.10, 0.1), (0.31, 1.37, 2.74, 0.1), (0.40, 1.08, 3.42, 0.1)], flat=(1.15, 0.20, 0.35), up=(0, 1, 0.35), lump=0.03, bark=0.0, end='torn', density=1.3, name='plank')
    plank.kind = 'plank'
    for pts in ([(0.52, 1.34, 1.55, 0.12), (0.38, 1.60, 1.80, 0.09), (0.06, 1.66, 1.92, 0.085), (-0.22, 1.42, 2.06, 0.13)], [(-0.06, 1.24, 2.62, 0.12), (0.22, 1.46, 2.78, 0.075), (0.54, 1.28, 2.88, 0.08), (0.80, 0.90, 2.82, 0.14)]):
        strand('stem', one('spine'), pts, lump=0.2, bare=-0.1)

    # ------------------------------------------------------------------ the crown: a pollard's knob
    H = one('head')
    knob = burr('limb', H, (0.03, -0.62, 3.99), 0.54, squash=(1.30, 1.0, 0.86), amp=0.20, density=1.4, name='knob')
    for (c, R, r), d in zip(EYES, ((-0.26, -1, -0.04), (0.26, -1, -0.02))):
        knob.carves.append((c, R * 1.15, 0.34, d))
        P.append(Callus('limb', H, c, d, R, r, new(), deep=0.30, density=2.2, name='eye', squash=0.74))
    for z in (3.80, 3.68, 3.56):
        knob.carves.append(((0.02 + 0.03 * math.sin(z * 20), -1.08, z), 0.13, 0.30, (0, -1, 0)))
    # The brow and the cheeks are burrs too: nothing here is a face until it looks at you.
    for c, r, sq in (((-0.42, -1.02, 4.27), 0.21, (1.3, 0.9, 0.8)), ((-0.02, -1.14, 4.22), 0.17, (1.2, 0.9, 0.9)), ((0.40, -1.00, 4.27), 0.18, (1.35, 0.9, 0.8)), ((0.0, -1.20, 4.00), 0.105, (0.8, 0.9, 1.5)),
                     ((-0.56, -0.98, 3.77), 0.17, (1, 1, 1)), ((-0.27, -1.08, 3.68), 0.12, (0.9, 0.9, 1.2)), ((0.27, -1.06, 3.70), 0.11, (0.9, 0.9, 1.2)), ((0.55, -0.95, 3.76), 0.15, (1, 1, 1)), ((0.74, -0.70, 3.98), 0.18, (0.9, 1, 1)), ((-0.76, -0.66, 4.00), 0.20, (0.9, 1, 1))):
        burr('limb', H, c, r, squash=sq, amp=0.32, density=1.5, name='brow')
    # Over the one eye a root healed across the crown, low on it; over the other a branch was sawn off and a burr hangs.
    strand('limb', H, [(-0.86, -0.62, 4.36, 0.09), (-0.66, -0.98, 4.27, 0.125), (-0.40, -1.24, 4.13, 0.135), (-0.14, -1.33, 4.03, 0.10), (0.10, -1.27, 3.86, 0.075), (0.20, -1.14, 3.70, 0.055)], lump=0.26, knots=2, density=1.5, name='brow')
    burr('limb', H, (0.35, -1.13, 4.17), 0.155, squash=(1.45, 0.9, 0.62), amp=0.36, density=1.6, name='brow')
    stub('limb', H, np.array([0.47, -1.13, 4.30]), unit(np.array([0.35, -1, 0.42])), 0.085, 0.20)
    burr('limb', H, (-0.40, -1.12, 3.80), 0.10, squash=(1.5, 0.9, 0.6), amp=0.34, density=1.5, name='brow')
    # The mouth: no more than the crack under the crown, where the collar of old wounds begins.
    for k, (x, y, z, r) in enumerate(((-0.74, -0.74, 3.50, 0.20), (-0.50, -0.98, 3.44, 0.17), (-0.24, -1.13, 3.50, 0.15), (0.04, -1.19, 3.43, 0.13), (0.28, -1.13, 3.47, 0.17), (0.56, -0.96, 3.42, 0.15), (0.76, -0.70, 3.47, 0.19))):
        burr('limb', one('chest'), (x, y, z), r, squash=(1.15, 0.9, 0.85), amp=0.36, density=1.3, name='collar')
    strand('limb', one('chest'), [(0.96, -0.52, 3.50, 0.10), (0.72, -0.98, 3.26, 0.10), (0.44, -1.20, 3.18, 0.085), (0.24, -1.28, 3.28, 0.055)], lump=0.24, knots=1, density=1.3, end='torn', name='collar')
    crown = []
    for k in range(15):
        a = 2 * math.pi * k / 15 + 0.2
        q = 0.62 if k % 2 else 0.38
        c = np.array([0.03 + 0.72 * q / 0.62 * math.sin(a), -0.60 - 0.50 * q / 0.62 * math.cos(a), 4.27 + (0.05 if k % 2 else 0.17) + rs.uniform(-0.03, 0.05)])
        r = rs.uniform(0.13, 0.23)
        burr('limb', H, c, r, amp=0.34, density=1.1, squash=(1, 1, 0.9)).upto = 1
        crown.append((c, r))
        for j in range(2 + k % 2):  # last winter's cuts
            d = unit((c - np.array([0.03, -0.6, 3.75])) * np.array([1, 1, 0.9]) + rs.uniform(-0.35, 0.35, 3))
            stub('limb', H, c + d * r * 0.86, d, rs.uniform(0.03, 0.055), rs.uniform(0.07, 0.17)).upto = 0

    # ------------------------------------------------------------------ six plates of bark over the split, shut as modelled
    for k, (z, s, w, l) in enumerate(((3.12, -1, 0.165, 0.86), (3.02, 1, 0.175, 0.80), (2.44, -1, 0.235, 0.80), (2.36, 1, 0.245, 0.84), (1.74, -1, 0.185, 0.72), (1.68, 1, 0.175, 0.66))):
        pts = []
        for u in np.linspace(-0.5, 0.5, 5):
            zz = z + u * l
            mid, wide = split_at(zz)
            cx, cy, a, b = stem_at(zz)
            x = cx + mid + s * (w * 0.93 + 0.03 * math.sin(zz * 9 + k * 2))
            y = cy - b - 0.27 + (x - cx) ** 2 * 0.5 - (0.03 if k % 2 else 0)
            pts.append((x, y, zz, 0.1 * (1 - 0.35 * abs(u * 2) ** 3)))
        name = f'plate{k}'
        PIVOT[name] = np.array([pts[2][0] + s * w * 1.02, pts[2][1] + 0.10, z])
        pl = strand('stem', one(name), pts, flat=(w / 0.1, 0.42, 0.55), up=(0, -1, 0), lump=0.12, end='torn', bare=-0.05, density=1.5, name='plate')
        pl.kind = 'plate'

    # ------------------------------------------------------------------ the left arm: a club
    A = ARM_L
    bundle('limb', A, [(-1.00, -0.08, 3.44, 0.46), (-1.50, -0.18, 3.20, 0.42), (-1.95, -0.26, 2.78, 0.33), (-2.30, -0.46, 2.22, 0.36)], (0.62, 0.55, 0.46, 0.34, 0.22), 0.32, 61, spread=0.55)
    burr('limb', A, (-2.38, -0.50, 2.06), 0.36, squash=(1, 1.05, 1.15), amp=0.34, name='elbow')
    for c, d, r, l in (((-2.68, -0.40, 2.20), (-1, 0.2, 0.35), 0.12, 0.26), ((-2.52, -0.22, 1.86), (-0.6, 1, -0.2), 0.085, 0.18), ((-2.30, -0.82, 2.26), (0.1, -1, 0.5), 0.07, 0.16), ((-1.98, -0.02, 3.02), (-0.5, 0.7, 0.9), 0.095, 0.24), ((-1.62, -0.52, 3.12), (-0.2, -1, 0.35), 0.075, 0.16)):
        stub('limb', A, c, d, r, l).upto = 1
    # The forearm: two heavy strands bowed apart round a hollow you look through, one split to its pale wood.
    strand('limb', A, [(-2.42, -0.42, 2.10, 0.19), (-2.66, -0.72, 1.70, 0.20), (-2.64, -1.02, 1.30, 0.17), (-2.38, -1.28, 0.90, 0.20), (-2.20, -1.42, 0.55, 0.18)], knots=2, lump=0.24, bare=0.02)
    strand('limb', A, [(-2.32, -0.62, 2.10, 0.17), (-2.26, -1.00, 1.76, 0.155), (-2.20, -1.24, 1.36, 0.15), (-2.20, -1.40, 0.95, 0.18), (-2.12, -1.52, 0.55, 0.17)], knots=2, lump=0.24, bare=0.24)
    strand('limb', A, [(-2.50, -0.66, 2.02, 0.085), (-2.44, -0.78, 1.72, 0.06), (-2.30, -0.98, 1.36, 0.05), (-2.34, -1.26, 0.98, 0.07)], bare=1.0, end='torn')
    strand('limb', A, [(-2.22, -0.40, 2.12, 0.12), (-2.30, -0.60, 1.62, 0.10), (-2.44, -0.96, 1.12, 0.10), (-2.30, -1.20, 0.72, 0.09)], knots=1)
    strand('limb', A, [(-2.66, -0.60, 1.98, 0.06), (-2.82, -0.98, 1.62, 0.05), (-2.80, -1.22, 1.36, 0.035), (-2.92, -1.42, 1.22, 0.015)], end='torn').upto = 1
    burr('limb', A, (-2.30, -1.30, 0.92), 0.27, amp=0.36, name='wrist')
    stub('limb', A, (-2.52, -1.26, 1.00), (-1, 0.1, 0.4), 0.085, 0.2).upto = 1
    club = burr('limb', one('handL'), (-2.16, -1.48, 0.48), 0.52, squash=(1.12, 1.12, 0.84), amp=0.34, bark=0.8, name='club')
    club.kind = 'clod'
    for c, r, sq in (((-1.78, -1.86, 0.42), 0.17, (1.2, 0.9, 0.8)), ((-2.56, -1.70, 0.30), 0.14, (1, 1.2, 0.8)), ((-2.42, -1.08, 0.52), 0.13, (1, 1, 0.8)), ((-2.02, -1.98, 0.70), 0.10, (1.2, 0.8, 0.9)), ((-1.70, -1.42, 0.62), 0.12, (0.9, 1.2, 0.8))):  # the brook's stones, still held in the roots
        st = burr('limb', one('handL'), c, r, squash=sq, amp=0.12, bark=0.12, name='stone')
        st.kind, st.upto = 'stone', 1
    for k in range(17):
        a = 2 * math.pi * k / 17 + 0.5 * math.sin(k * 5.1)
        e = 0.75 * math.sin(k * 2.4)
        d = np.array([math.cos(a), math.sin(a), e * 0.7])
        roots('limb', one('handL'), np.array([-2.16, -1.48, 0.46]) + d * np.array([0.42, 0.42, 0.30]), unit(d + np.array([-0.7 * math.sin(a), 0.7 * math.cos(a), 0.1])), (0.5, 1.15, 0.8, 0.4)[k % 4], (0.075, 0.10, 0.12, 0.09)[k % 4], 1, 300 + k, spread=0.35, droop=0.5, upto=0 if k % 2 else 1)
    for k in range(5):  # roots grown round the ball, holding it
        a = 2 * math.pi * k / 5
        pts = [(-2.16 + 0.60 * math.cos(a + 1.5 * u) * math.sin(0.5 + 2.1 * u), -1.48 + 0.60 * math.sin(a + 1.5 * u) * math.sin(0.5 + 2.1 * u), 0.50 + 0.47 * math.cos(0.5 + 2.1 * u), 0.085 * (1 - 0.6 * u)) for u in np.linspace(0, 1, 6)]
        strand('limb', one('handL'), pts, lump=0.2).upto = 1

    # ------------------------------------------------------------------ the right arm: long, lean, a forked root for a hand
    A = ARM_R
    bundle('limb', A, [(0.95, -0.06, 3.40, 0.36), (1.45, -0.06, 3.26, 0.29), (2.00, -0.06, 2.92, 0.22), (2.46, -0.28, 2.32, 0.25)], (0.66, 0.58, 0.40, 0.26), 0.75, 81, spread=0.52)
    burr('limb', A, (2.54, -0.32, 2.22), 0.25, squash=(1, 1, 1.2), amp=0.38, name='elbow')
    strand('limb', A, [(2.56, -0.26, 2.26, 0.13), (2.82, -0.02, 2.52, 0.10), (3.02, 0.12, 2.86, 0.075), (3.05, 0.20, 3.06, 0.055)], end='torn', knots=1, name='spike')
    for c, d, r, l in (((2.70, -0.46, 2.12), (1, -0.3, 0.1), 0.075, 0.18), ((2.06, 0.12, 3.02), (0.2, 0.8, 0.9), 0.075, 0.2), ((1.58, -0.30, 3.22), (0, -1, 0.5), 0.06, 0.13), ((2.66, -0.90, 1.52), (1, 0, 0.35), 0.07, 0.17), ((2.42, -1.24, 1.30), (-0.4, -1, 0.5), 0.05, 0.12)):
        stub('limb', A, c, d, r, l).upto = 1
    strand('limb', A, [(2.52, -0.22, 2.30, 0.15), (2.68, -0.56, 1.92, 0.145), (2.60, -0.98, 1.42, 0.115), (2.36, -1.36, 0.92, 0.13), (2.16, -1.70, 0.44, 0.12)], knots=3, lump=0.26)
    strand('limb', A, [(2.50, -0.42, 2.24, 0.13), (2.40, -0.74, 1.86, 0.105), (2.34, -1.10, 1.40, 0.095), (2.24, -1.44, 0.92, 0.12), (2.10, -1.74, 0.46, 0.11)], knots=2, lump=0.26, bare=0.22)
    strand('limb', A, [(2.60, -0.40, 2.10, 0.07), (2.66, -0.86, 1.62, 0.055), (2.46, -1.24, 1.12, 0.06), (2.26, -1.50, 0.70, 0.07)], bare=0.9, end='torn')
    strand('limb', A, [(2.36, -0.36, 2.16, 0.06), (2.50, -0.62, 1.76, 0.05), (2.62, -1.12, 1.22, 0.05), (2.34, -1.46, 0.66, 0.055)]).upto = 1
    burr('limb', A, (2.20, -1.54, 0.64), 0.19, amp=0.4, name='wrist')
    for k, (dx, dy, l) in enumerate(((-0.62, -0.95, 1.0), (-0.10, -1.05, 1.25), (0.42, -0.95, 1.1), (0.85, -0.35, 0.8), (-0.75, 0.05, 0.7))):
        a = np.array([2.13, -1.72, 0.42])
        pts = [(*(a + np.array([dx, dy, 0]) * l * u + np.array([0.05 * math.sin(u * 5 + k), 0, z])), r) for u, z, r in ((0, 0, 0.12), (0.25, 0.05, 0.10), (0.5, -0.06, 0.085), (0.78, -0.28, 0.06), (1.0, -0.38, 0.018))]
        strand('limb', A, pts, lump=0.26, knots=1, density=1.2, name='finger')
        strand('limb', A, [(p[0] + 0.04, p[1], p[2] + 0.05, p[3] * 0.55) for p in pts[:4]], lump=0.2).upto = 1

    # ------------------------------------------------------------------ the legs, and the roots it drags
    for A, foot, pts, s in ((LEG_L, 'footL', [(-0.42, 0.78, 1.62, 0.40), (-0.62, 0.72, 1.30, 0.40), (-0.92, 0.66, 0.86, 0.34), (-0.95, 0.54, 0.40, 0.33), (-0.95, 0.46, 0.10, 0.36)], 110),
                            (LEG_R, 'footR', [(0.42, 0.82, 1.62, 0.37), (0.64, 0.80, 1.30, 0.37), (0.98, 0.90, 0.88, 0.29), (0.94, 0.76, 0.42, 0.28), (0.92, 0.66, 0.10, 0.32)], 120)):
        bundle('limb', A, pts, (0.62, 0.52, 0.48, 0.36, 0.26), 0.35, s, start=0.06, stop=(0.92, 1.0))
        x, y = pts[-1][0], pts[-1][1]
        burr('limb', A, pts[2][:3], pts[2][3] * 0.92, amp=0.36, name='knee')
        stub('limb', A, np.array(pts[2][:3]) + np.array([math.copysign(0.27, x), -0.12, 0.05]), (math.copysign(1, x), -0.6, 0.4), 0.07, 0.17).upto = 1
        for k in range(9):
            a = 2 * math.pi * k / 9 + 0.3
            roots('limb', one(foot), (x + 0.22 * math.cos(a), y + 0.22 * math.sin(a), 0.17), (math.cos(a), math.sin(a), -0.1), 0.72, 0.11, 1, s * 10 + k, spread=0.3, upto=1 if k % 2 else 0)
    for k in range(11):
        a = -0.95 + 1.9 * k / 10
        roots('limb', one('dragL' if a < 0 else 'dragR'), (0.48 * math.sin(a), 1.12, 1.05 + 0.25 * math.sin(k * 2.2)), (math.sin(a) * 0.8, 1.0, -0.75), 2.3 if k % 3 else 1.6, 0.15 if k % 3 else 0.11, 1, 560 + k, spread=0.22, droop=0.25, upto=1 if k % 2 else 0)
    return P, crown
