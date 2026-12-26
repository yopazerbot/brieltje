"""Low's things lit as the full ones are (tools/sparrenhof_pack.py).

The light on a thing is worked out at its corners alone (tools/sparrenhof_inside.py). The full things have corners all over;
those few of Low's may lie just where it is dark: a card table's cloth under the rim round it, a baluster's two ends, a mirror
in its frame. The whole face was dark then. So Low's corners get the values that come nearest, all over their faces, to the
light on the full thing in the same spots (least squares over the surface, not only at the corners).
"""
import numpy as np

EVERY = 0.03            # metres between two spots looked at on a face
NEAR = 0.03             # and how far off the full thing's own surface may lie there
HOLD = 0.06             # how much a corner is held to the plain average round it: no ringing where faces are thin
ROUNDS = 40


def spots(faces, pts):
    """Spots spread evenly over the faces: which face each lies on, its shares of the three corners, the surface it stands for."""
    a, b, c = (pts[faces[:, i]] for i in range(3))
    area = np.linalg.norm(np.cross(b - a, c - a), axis=1) / 2
    long = np.max([np.linalg.norm(q, axis=1) for q in (b - a, c - b, a - c)], axis=0)
    n = np.clip(np.ceil(np.maximum(area / EVERY ** 2, long / EVERY / 2)), 1, 600).astype(int)
    face = np.repeat(np.arange(len(faces)), n)
    k = np.arange(len(face)) - np.repeat(np.cumsum(n) - n, n) + 1
    u, v = (k * 0.7548776662466927) % 1, (k * 0.5698402909980532) % 1
    over = u + v > 1
    u[over], v[over] = 1 - u[over], 1 - v[over]
    share = np.stack([1 - u - v, u, v], 1)
    share[n[face] == 1] = 1 / 3
    return face, share, np.maximum(area[face], 1e-9) / n[face]


def spread(values, faces, face, share):
    """What the corners' values come to at the spots."""
    return (values[faces[face]] * share[:, :, None]).sum(axis=1)


class Pair:
    """One piece in both versions: where on the full one each spot of Low's is, and Low's corners that count as one."""

    def __init__(self, low, full):
        (P, N, colour, F), (P2, N2, colour2, F2) = low, full
        self.faces, self.full = F, F2
        self.face, self.share, self.weight = spots(F, P)
        self.face2, self.share2, _ = spots(F2, P2)
        at, way = spread(P, F, self.face, self.share), spread(N, F, self.face, self.share)
        at2, way2 = spread(P2, F2, self.face2, self.share2), spread(N2, F2, self.face2, self.share2)
        mine, theirs = colour[F[self.face, 0]], colour2[F2[self.face2, 0]]
        self.nearest, self.found = np.zeros(len(at), np.int64), np.zeros(len(at), bool)
        for c in np.unique(mine):
            i, j = np.flatnonzero(mine == c), np.flatnonzero(theirs == c)
            if not len(j):
                j = np.arange(len(at2))                         # a colour of Low's own (boards painted in one go, a picture's average): whatever the full thing has there
            middle = at2[j].mean(axis=0)
            b, nb = (at2[j] - middle).astype(np.float32), way2[j].astype(np.float32)
            bb = (b * b).sum(axis=1)
            for part in np.array_split(i, len(i) * len(j) // 20_000_000 + 1):
                a = (at[part] - middle).astype(np.float32)
                d = (a * a).sum(axis=1)[:, None] + bb - 2 * a @ b.T
                d[way[part].astype(np.float32) @ nb.T < 0.5] = 9
                k = d.argmin(axis=1)
                self.nearest[part], self.found[part] = j[k], d[np.arange(len(part)), k] < NEAR ** 2
        # Corners in one spot that look the same way are one: no seam between two faces side by side.
        self.one = np.unique(np.concatenate([np.round(P / 1e-4), np.round(N * 8), colour[:, None]], axis=1).astype(np.int64), axis=0, return_inverse=True)[1].ravel()
        self.count = int(self.one.max()) + 1

    def light(self, own, full):
        """Low's light a corner, from its own (where the full thing has nothing there) and the full one's."""
        F, one, share, w = self.one[self.faces][self.face], self.one, self.share, self.weight[:, None]
        want = spread(own, self.faces, self.face, share)
        want[self.found] = spread(full, self.full, self.face2, self.share2)[self.nearest[self.found]]
        flat, each = F.ravel(), share[:, :, None]
        gather = lambda v: np.stack([np.bincount(flat, (each * v[:, None, c:c + 1]).ravel(), self.count) for c in range(v.shape[1])], 1)
        mass = gather(w)
        covered = mass[:, 0] > 0
        plain = gather(want * w) / np.maximum(mass, 1e-12)
        times = lambda x: gather((x[F] * each).sum(axis=1) * w) + HOLD * mass * x
        x, r = plain.copy(), gather(want * w) + HOLD * mass * plain - times(plain)
        p, rr = r.copy(), (r * r).sum(axis=0)
        for _ in range(ROUNDS):                                 # conjugate gradients, each light by itself
            q = times(p)
            a = rr / np.maximum((p * q).sum(axis=0), 1e-30)
            x += a * p
            r -= a * q
            was, rr = rr, (r * r).sum(axis=0)
            p = r + rr / np.maximum(was, 1e-30) * p
        # Never brighter or darker than what lies round it: a corner no spot is near is a guess.
        low, high = np.full_like(x, np.inf), np.full_like(x, -np.inf)
        for c in range(x.shape[1]):
            v = np.repeat(want[:, c], 3)
            np.minimum.at(low[:, c], flat, v)
            np.maximum.at(high[:, c], flat, v)
        x = np.clip(x, np.where(covered[:, None], low, 0), np.where(covered[:, None], high, 0))
        out = own.copy()
        seen = covered[one]
        out[seen] = x[one][seen]
        return out


def as_full(low, full):
    """`low`, `full`: every group of every place in order: (its key: which place it is and the group's name, what tells its
    geometry, points, normals, colours, faces, light). Back come Low's lights. Which colours are the same is told by their names."""
    theirs = {key: rest for key, *rest in full}
    pairs, out = {}, []
    for key, piece, P, N, colour, F, own in low:
        if key not in theirs:
            out.append(own)
            continue
        _, P2, N2, colour2, F2, light = theirs[key]
        if piece not in pairs:
            names = {c: i for i, c in enumerate(sorted({*colour, *colour2}))}
            number = lambda a: np.array([names[c] for c in a])
            pairs[piece] = Pair((P, N, number(colour), F), (P2, N2, number(colour2), F2))
        out.append(pairs[piece].light(own, light))
    return out
