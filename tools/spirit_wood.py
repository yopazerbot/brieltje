"""Grown wood, for tools/brook_spirit.py: roots, ribs, burrs and bark plates as patches of one kind.

A patch is a closed tube round a path (or a lump round a point), given by numbers only. Two functions describe it:
- `place(t, a)`: where the surface is, t along it (0 to 1), a round it (0 to 1): the game model's corners, coarse.
- `skin(t, a)`: the fine relief on top of that (m), and what the wood is there: bark, bare wood, a break, mud, paint.
The game model samples `place` on a grid, coarser for the lighter models; the maps sample `skin` once per texel. So the
relief lies exactly on the model, the bark runs along the grain, and nothing has to be unwrapped or reduced.

Axes as in Blender: z up, the front -y. Metres. numpy only.
"""
import math

import numpy as np

_rs = np.random.RandomState(7)
_perm = _rs.permutation(256)
_P = np.concatenate([_perm, _perm]).astype(np.int32)
_G = np.array([[1, 1, 0], [-1, 1, 0], [1, -1, 0], [-1, -1, 0], [1, 0, 1], [-1, 0, 1], [1, 0, -1], [-1, 0, -1],
               [0, 1, 1], [0, -1, 1], [0, 1, -1], [0, -1, -1], [1, 1, 0], [-1, 1, 0], [0, -1, 1], [0, -1, -1]], np.float32)


def perlin(x, y, z):
    """Gradient noise, about -0.8 to 0.8."""
    x, y, z = np.broadcast_arrays(*(np.asarray(v, np.float32) for v in (x, y, z)))
    p = np.stack([x, y, z], -1)
    i = np.floor(p).astype(np.int32)
    f = p - i
    i &= 255
    u = f * f * f * (f * (f * 6 - 15) + 10)
    out = np.zeros(x.shape, np.float32)
    for dx in (0, 1):
        wx = u[..., 0] if dx else 1 - u[..., 0]
        hx = _P[(i[..., 0] + dx) & 255]
        for dy in (0, 1):
            wy = wx * (u[..., 1] if dy else 1 - u[..., 1])
            hy = _P[(hx + i[..., 1] + dy) & 255]
            for dz in (0, 1):
                g = _G[_P[(hy + i[..., 2] + dz) & 255] & 15]
                d = g[..., 0] * (f[..., 0] - dx) + g[..., 1] * (f[..., 1] - dy) + g[..., 2] * (f[..., 2] - dz)
                out += wy * (u[..., 2] if dz else 1 - u[..., 2]) * d
    return out


def fbm(x, y, z, octaves=3, gain=0.5):
    a, s, n = 1.0, 0.0, 0.0
    for k in range(octaves):
        q = 2.03 ** k
        s = s + a * perlin(x * q + 11.3 * k, y * q + 5.1 * k, z * q + 7.7 * k)
        n += a
        a *= gain
    return s / n


def step(a, b, x):
    t = np.clip((np.asarray(x, np.float32) - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def unit(v):
    v = np.asarray(v, float)
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)


def mix(a, b, k):
    k = np.asarray(k)[..., None]
    return a * (1 - k) + b * k


def spline(points, n):
    """Catmull-Rom through rows (x, y, z, r), n of them evenly along its length, and the length."""
    P = np.asarray(points, float)
    if len(P) == 2:
        P = np.stack([P[0], (P[0] + P[1]) / 2, P[1]])
    Q = np.vstack([2 * P[0] - P[1], P, 2 * P[-1] - P[-2]])
    out = []
    for k in range(len(P) - 1):
        a, b, c, d = Q[k:k + 4]
        t = np.linspace(0, 1, 24, endpoint=False)[:, None]
        out.append(0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (-a + 3 * b - 3 * c + d) * t ** 3))
    C = np.vstack(out + [P[-1:]])
    L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(C[:, :3], axis=0), axis=1))]
    s = np.linspace(0, L[-1], n)
    R = np.stack([np.interp(s, L, C[:, j]) for j in range(C.shape[1])], 1)
    R[:, 3] = np.maximum(R[:, 3], 0.004)
    return R, L[-1]


def frames(C, up=None):
    """Along a path: its way, and two ways across it that don't twist."""
    T = unit(np.gradient(C, axis=0))
    N = np.zeros_like(T)
    a = np.asarray(up, float) if up is not None else np.array([0, 0, 1.0]) if abs(T[0, 2]) < 0.8 else np.array([0, 1.0, 0])
    N[0] = unit(a - T[0] * a.dot(T[0]))
    for i in range(1, len(T)):
        if up is not None:
            N[i] = unit(a - T[i] * a.dot(T[i]))
        else:
            N[i] = unit(N[i - 1] - T[i] * N[i - 1].dot(T[i]))
    return T, N, np.cross(T, N)


FRAMES = 64


class Patch:
    """One piece of wood. `bones(p, t)`: which bones carry a corner: (first, second, the second's share)."""

    def __init__(self, set_name, bones, seed, density=1.0, name=""):
        self.set, self.bones, self.q, self.density, self.name = set_name, bones, seed * 13.71 % 97 + 0.37, density, name
        self.kind = 'bark'
        self.upto = 2  # the last model it is in: 0 only the near one, 1 the middle one too, 2 the far one too
        self.carves = []

    # How big its strip in the maps is (m): along, round.
    def size(self):
        raise NotImplementedError

    def corners(self, t, a):
        p = self.place(t, a)
        for c, r, depth, d in self.carves:
            c, d = np.asarray(c, float), unit(d)
            q = p - c
            ax = q @ d
            lat = np.linalg.norm(q - ax[..., None] * d, axis=-1)
            p = p - d * ((1 - step(r * 0.45, r, lat)) * depth * (np.abs(ax) < r * 2 + depth))[..., None]
        return p


class Strand(Patch):
    """A tapering strand along rows (x, y, z, r). `end`: 'taper', 'torn' (a splintered break) or 'sawn' (a clean cut).

    `flat` (w, d, sharp): not round but a board, w times as wide and d times as deep as r. `up`: which way its first
    side faces, for boards. `lump`: how uneven it is along its length; `bare`: how much of the bark is off (0 to 1).
    """

    def __init__(self, set_name, bones, points, seed, lump=0.16, bare=0.0, bark=1.0, end='taper', flat=None, up=None, density=1.0, name="", knots=0):
        super().__init__(set_name, bones, seed, density, name)
        R, self.L = spline(points, FRAMES)
        self.C, self.r = R[:, :3], R[:, 3]
        self.T, self.N, self.B = frames(self.C, up)
        self.lump, self.bare, self.bark, self.end, self.flat = lump, bare, bark, end, flat
        self.rmax, self.rmean = self.r.max(), self.r.mean()
        self.cap = 0.0 if end == 'taper' else min(0.3, self.r[-1] * (1.0 if end == 'sawn' else 1.3) / self.L)  # the last part of t is the break
        rs = np.random.RandomState(int(seed * 7) % 100003)
        self.knots = [(rs.uniform(0.12, 0.85), rs.rand(), rs.uniform(0.5, 1.0)) for _ in range(knots)]

    def size(self):
        w = 1.0 if self.flat is None else 0.65 * (self.flat[0] + self.flat[1])
        return self.L * (1 + self.cap), 2 * math.pi * (0.35 * self.rmax + 0.65 * self.rmean) * w

    def _along(self, t):
        f = np.clip(np.asarray(t, float), 0, 1) * (FRAMES - 1)
        i = np.minimum(f.astype(int), FRAMES - 2)
        k = (f - i)
        get = lambda X: X[i] * (1 - (k[..., None] if X.ndim > 1 else k)) + X[i + 1] * (k[..., None] if X.ndim > 1 else k)
        return get

    def _body(self, t):
        """t of the body, and how far into the break (0 at its rim, 1 in its middle)."""
        if not self.cap:
            return t, np.zeros_like(t)
        return np.minimum(t / (1 - self.cap), 1), np.clip((t - (1 - self.cap)) / self.cap, 0, 1)

    def _shape(self, tb, A):
        s = tb * self.L
        c, d = np.cos(A), np.sin(A)
        k = 1.6 / (0.3 + self.rmax * 1.4)
        v = 1 + self.lump * 2.2 * fbm(c * 0.9 + self.q, d * 0.9, s * k + self.q, 3)
        for at, round_, big in self.knots:  # a swelling where a branch once stood
            da = np.angle(np.exp(1j * (A - round_ * 2 * math.pi)))
            v = v + 0.34 * big * np.exp(-((s - at * self.L) / (self.rmean * 0.8)) ** 2) * np.exp(-(da / 0.75) ** 2)
        return v

    def place(self, t, a):
        t, a = np.broadcast_arrays(np.asarray(t, float), np.asarray(a, float))
        A = a * 2 * math.pi
        tb, brk = self._body(t)
        get = self._along(tb)
        C, N, B, T, r = get(self.C), get(self.N), get(self.B), get(self.T), get(self.r)
        rad = r * self._shape(tb, A)
        c, d = np.cos(A), np.sin(A)
        if self.flat is not None:
            w, dp, sharp = self.flat
            c, d = np.sign(c) * np.abs(c) ** sharp * dp, np.sign(d) * np.abs(d) ** sharp * w
        if self.cap:
            rad = rad * (1 - brk) ** 0.8
            jag = 0.0 if self.end == 'sawn' else 1.0
            out = r * jag * (0.55 * np.maximum(0, perlin(np.cos(A) * 1.6 + self.q, np.sin(A) * 1.6, brk * 2)) * 2.2 + 0.25) * step(0, 0.35, brk) * (1 - 0.8 * step(0.5, 1, brk))
            C = C + T * out[..., None]
        return C + N * (c * rad)[..., None] + B * (d * rad)[..., None]

    def skin(self, t, a):
        A = a * 2 * math.pi
        tb, brk = self._body(t)
        s = tb * self.L
        r = np.interp(tb, np.linspace(0, 1, FRAMES), self.r).astype(np.float32)
        return bark(self, np.cos(A), np.sin(A), s, r, brk, A)


class Burr(Patch):
    """A lump: a burr, a burl, a stone (`kind`). Its pole points along `pole`."""

    def __init__(self, set_name, bones, c, r, seed, squash=(1, 1, 1), amp=0.24, bare=0.0, bark=1.0, pole=(0, 0, 1), density=1.0, name=""):
        super().__init__(set_name, bones, seed, density, name)
        self.c, self.r, self.squash, self.amp, self.bare, self.bark = np.asarray(c, float), r, np.asarray(squash, float), amp, bare, bark
        self.cap, self.end, self.flat, self.rmean, self.rmax = 0.0, 'taper', None, r, r
        z = unit(pole)
        x = unit(np.cross([0.31, 1.0, 0.17], z))
        self.X = np.stack([x, np.cross(z, x), z])
        self.L = math.pi * r

    def size(self):
        m = self.r * float(np.mean(self.squash))
        return math.pi * m, 2 * math.pi * m * 0.8

    def place(self, t, a):
        t, a = np.broadcast_arrays(np.asarray(t, float), np.asarray(a, float))
        th, A = (0.004 + 0.992 * t) * math.pi, a * 2 * math.pi
        D = np.stack([np.sin(th) * np.cos(A), np.sin(th) * np.sin(A), np.cos(th)], -1) @ self.X
        q = self.q
        big = fbm(D[..., 0] * 1.5 + q, D[..., 1] * 1.5, D[..., 2] * 1.5, 3)
        kn = 1 - np.abs(fbm(D[..., 0] * 2.6 + q + 5, D[..., 1] * 2.6, D[..., 2] * 2.6, 2)) * 3
        return self.c + D * (self.r * (1 + self.amp * 1.8 * big + self.amp * 0.35 * kn))[..., None] * self.squash

    def skin(self, t, a):
        th, A = (0.004 + 0.992 * t) * math.pi, a * 2 * math.pi
        k = np.sin(th)
        return bark(self, np.cos(A) * k, np.sin(A) * k, (1 - np.cos(th)) * self.r * 1.4, np.full(np.shape(t), self.r, np.float32), np.zeros_like(t), A)


class Callus(Patch):
    """The ring of healed wood round a hole (`c`, looking along `d`): R to its middle, r thick; with `deep`, the hole's
    inner wall goes on that far into the wood, narrowing: an eye, a knothole."""

    def __init__(self, set_name, bones, c, d, R, r, seed, deep=0.0, density=1.6, name="", squash=1.0):
        super().__init__(set_name, bones, seed, density, name)
        self.c, self.d, self.R, self.r, self.deep, self.squash = np.asarray(c, float), unit(d), R, r, deep, squash
        x = unit(np.cross([0, 0, 1.0], self.d))
        self.x, self.z = x, np.cross(self.d, x)
        self.kind, self.bare, self.bark, self.cap, self.end, self.flat = 'callus', 0.0, 0.35, 0.0, 'taper', None
        self.rmean = self.rmax = r
        self.L = r * 3.4 + deep

    def size(self):
        return self.L, 2 * math.pi * self.R

    def place(self, t, a):
        t, a = np.broadcast_arrays(np.asarray(t, float), np.asarray(a, float))
        A = a * 2 * math.pi
        ring = self.r * 3.4 / self.L
        k = np.clip(t / ring, 0, 1)  # round the ring's outside, from its outer foot over its lip into the hole
        u = np.clip((t - ring) / max(1 - ring, 1e-6), 0, 1)
        wob = 1 + 0.35 * fbm(np.cos(A) * 1.4 + self.q, np.sin(A) * 1.4, k * 0, 2)
        ph = math.pi * (0.05 + 1.15 * k)
        rad = self.R * wob + self.r * np.cos(ph) * (0.85 + 0.3 * wob)
        out = self.r * np.sin(ph) * 1.1
        rad = np.where(u > 0, rad * (1 - 0.55 * u ** 1.2), rad)
        out = out - self.deep * u
        return self.c + self.x * (np.cos(A) * rad)[..., None] + self.z * (np.sin(A) * rad * self.squash)[..., None] + self.d * out[..., None]

    def skin(self, t, a):
        A = a * 2 * math.pi
        S = bark(self, np.cos(A), np.sin(A), t * self.L, np.full(np.shape(t), self.r, np.float32), np.zeros_like(t), A)
        ring = self.r * 3.4 / self.L
        S['hole'] = step(ring * 0.75, ring * 1.25, t)
        return S


def bark(p, c, d, s, r, brk, A):
    """The fine relief (m) and the kinds of wood at each texel of patch `p`: c, d round it, s along it (m), r its girth."""
    q = p.q
    rm = p.rmean
    cell = float(np.clip(0.035 + 0.11 * rm, 0.03, 0.085))
    x, y, z = c * rm / cell, d * rm / cell, s / (cell * 8.5)
    war = fbm(x * 0.4 + q, y * 0.4, z * 0.9, 2) * 1.5
    n1 = perlin(x * 0.9 + war + q, y * 0.9 + war, z)
    n2 = perlin(x * 1.7 + war + q + 31, y * 1.7 + war, z * 1.6)
    fur = np.maximum(1 - step(0, 0.2, np.abs(n1)), 0.6 * (1 - step(0, 0.16, np.abs(n2))))
    # Across the ridges: the bark's plates break crosswise too.
    crk = 1 - step(0, 0.1, np.abs(perlin(x * 1.1 + q + 9, y * 1.1, z * 4.2 + war)))
    fine = fbm(x * 3.1, y * 3.1 + q, z * 7, 3)
    dep = np.minimum(0.034, 0.17 * r) * p.bark
    h = -fur * dep + fine * dep * 0.4 - crk * dep * 0.3 * (1 - fur) + dep * 0.45
    # Where the bark is off: bare wood a step lower, with long fine checks along the grain.
    off = step(0.18 - p.bare, 0.215 - p.bare, fbm(c * 1.1 + q * 2, d * 1.1, s * 0.8 + q, 3)) if p.bark > 0 else np.zeros_like(h)
    lip = step(0.12 - p.bare, 0.18 - p.bare, fbm(c * 1.1 + q * 2, d * 1.1, s * 0.8 + q, 3)) * (1 - off) if p.bark > 0 else 0
    grain = perlin(x * 5 + q, y * 5, z * 0.8)
    chk = 1 - step(0, 0.09, np.abs(perlin(x * 2.6 + q, y * 2.6, z * 0.35)))
    h = h * (1 - off) + off * (-dep * 0.75 - chk * dep * 0.4 + grain * 0.0012) + lip * dep * 0.35
    if p.kind == 'callus':
        ring = np.sin(s / 0.011 + war * 2)
        h = 0.0022 * ring + 0.004 * fine - 0.006 * fur
        off = off * 0
    cut = np.zeros_like(h)
    if p.cap:
        cut = step(0.02, 0.10, brk)
        if p.end == 'sawn':  # a clean old cut: growth rings, a crack or two to its heart
            rings = np.sin(brk * r * 1.0 / 0.0035 + 2.5 * fbm(c * 1.2 + q, d * 1.2, brk, 2))
            crack = 1 - step(0, 0.05, np.abs(np.sin(A * 0.5 + q) + 0.12 * fine)) * 1.0
            hc = 0.0006 * rings - 0.01 * crack * (1 - brk)
        else:  # splinters
            hc = 0.012 * perlin(c * 9 + q, d * 9, brk * 1.2) + 0.006 * grain
        h = h * (1 - cut) + hc * cut
    return dict(h=h.astype(np.float32), fur=fur, crk=crk, off=off, chk=chk, fine=fine, grain=grain, cut=cut, hole=np.zeros_like(h), war=war)
