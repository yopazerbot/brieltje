"""The nets of MakeHuman's clothes, for our pictures of them (tools/crowd_layout.py PLACES).

An outfit's picture there holds everything that is worn: the jacket small beside the jeans, its pieces turned any way. Ours hold
one garment each, its pieces as large as they fit and with the threads running down the picture, so that one weave can be laid
over all of it (web/src/net/figureFine.ts). This says which piece of the old net a face belongs to and where that lies in the
new picture. Pieces go by number, in the order in which the asset's file names them.
"""
import math
import os

import numpy as np

from crowd_layout import CLOTH, JEANS, JEANS_OF, MIRROR, PLACES, SAME


class Net:
    """One outfit's net: per piece its faces, the middle of where it lies in the old picture, and how many metres that is wide."""

    def __init__(self, pack, asset):
        self.asset = asset
        v, vt, faces = [], [], []
        with open(os.path.join(pack, "clothes", asset, asset + ".obj"), encoding="utf-8") as f:
            for line in f:
                if line.startswith("v "):
                    v.append([float(x) / 10 for x in line.split()[1:4]])  # MakeHuman's own unit is a decimetre
                elif line.startswith("vt "):
                    vt.append([float(x) for x in line.split()[1:3]])
                elif line.startswith("f "):
                    faces.append([tuple(int(x) - 1 for x in c.split("/")[:2]) for c in line.split()[1:]])
        self.v, self.vt = np.array(v), np.array(vt)
        up = list(range(len(vt)))

        def root(i):
            while up[i] != i:
                up[i] = up[up[i]]
                i = up[i]
            return i

        for c in faces:
            for a in c[1:]:
                up[root(a[1])] = root(c[0][1])
        found = {}
        for n, c in enumerate(faces):
            found.setdefault(root(c[0][1]), []).append(n)
        number = {r: k for k, r in enumerate(found)}
        self.of = np.array([number[root(i)] if root(i) in number else -1 for i in range(len(vt))])  # each corner's piece
        self.pieces = [[faces[n] for n in ns] for ns in found.values()]
        self.mid, self.wide, self.size = [], [], []  # `size`: how much cloth it is, in square metres
        for piece in self.pieces:
            uv = self.vt[[a[1] for c in piece for a in c]]
            self.mid.append((uv.min(0) + uv.max(0)) / 2)
            real = flat = 0.0
            for c in piece:
                p, t = self.v[[a[0] for a in c]], self.vt[[a[1] for a in c]]
                for i in range(1, len(c) - 1):
                    real += np.linalg.norm(np.cross(p[i] - p[0], p[i + 1] - p[0]))
                    a, b = t[i] - t[0], t[i + 1] - t[0]
                    flat += abs(a[0] * b[1] - a[1] * b[0])
            self.wide.append(math.sqrt(real / max(flat, 1e-12)))
            self.size.append(real / 2)

    def piece(self, uv):
        """The pieces that corners at these places belong to."""
        uv = np.asarray(uv, float)
        return self.of[np.concatenate([((uv[i:i + 256, None] - self.vt[None]) ** 2).sum(-1).argmin(1) for i in range(0, len(uv), 256)])]


def mirror(net, piece, other):
    """A piece's places in the old net from those of its mirror on the body's other side: a matrix and a move, other = m @ piece + b."""
    a, b = (sorted({c for f in net.pieces[k] for c in f}) for k in (piece, other))
    p, q = net.v[[i for i, _ in a]] * [-1, 1, 1], net.v[[i for i, _ in b]]
    near = ((p[:, None] - q[None]) ** 2).sum(-1).argmin(1)
    fit = np.linalg.lstsq(np.c_[net.vt[[t for _, t in a]], np.ones(len(a))], net.vt[[b[n][1] for n in near]], rcond=None)[0]
    return fit[:2].T, fit[2]


def place(net, piece):
    """Where a piece lies in our pictures: (the picture's name, a turn and stretch as a matrix, a move): new = matrix @ old + move.
    None for an outfit whose picture is still MakeHuman's own."""
    name = next(k for k, c in CLOTH.items() if c[1] == net.asset)
    if name not in PLACES:
        return None
    if piece in MIRROR.get(net.asset, {}):
        m, b = mirror(net, piece, MIRROR[net.asset][piece])
        name, turn, move = place(net, MIRROR[net.asset][piece])
        return name, turn @ m, turn @ b + move
    jeans = JEANS_OF.get(net.asset, ())
    if piece in jeans:
        name, key = "jeans", jeans.index(piece)
    else:
        key = piece = SAME.get(net.asset, {}).get(piece, piece)
    metres, places = PLACES[name]
    x, y, deg = places[key]
    a, k = math.radians(deg), net.wide[piece] / metres
    turn = np.array([[math.cos(a), -math.sin(a)], [math.sin(a), math.cos(a)]]) * k
    return name, turn, np.array([x, y]) - turn @ net.mid[piece]


def pieces(net, uvs):
    """Which piece each of a garment's faces belongs to."""
    near = iter(net.piece([c for u in uvs for c in u]))
    out = []
    for u in uvs:
        ks = [int(next(near)) for _ in u]
        out.append(max(ks, key=ks.count))
    return out


def placed(net, uvs):
    """The faces of a figure's garment (a list of corners' places each) in our pictures: their new places, and each one's picture
    number."""
    layer = {**{k: c[0] for k, c in CLOTH.items()}, "jeans": JEANS}
    own = next(c[0] for c in CLOTH.values() if c[1] == net.asset)
    where = {k: place(net, k) for k in range(len(net.pieces))}
    out, layers = [], []
    for u, k in zip(uvs, pieces(net, uvs)):
        to = where[k]
        out.append([tuple(to[1] @ np.array(c) + to[2]) for c in u] if to else u)
        layers.append(layer[to[0]] if to else own)
    return out, layers
