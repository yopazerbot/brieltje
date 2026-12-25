"""A bare hand's picture and relief (used by tools/crowd_maps.py): nails, the folds over the finger joints, the tendons and veins
on its back, the lines of its palm.

One hand fills the picture, the other is its mirror (tools/crowd_layout.py `hand_place`); in MakeHuman's own picture both lay in a
corner of the skin's, each nail eight pixels wide. Everything is drawn over MakeHuman's base hand (tools/hand_form.py) by where
a point lies on it: how far along its finger, how far round it, how near to a nail. The big colours are those of MakeHuman's
young man.

    tools/.venv/Scripts/python.exe tools/hand_paint.py <folder>    # the two pictures as PNG, to look at

Lengths are metres. The hand is the left one with its fingers straight.
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))
from crowd_layout import HAND, HAND_MIDDLE, NAIL_AT  # noqa: E402
from hand_form import Hand, unit  # noqa: E402

def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def bump(x, w):
    return np.exp(-((x / w) ** 2))


def spots(h, n):
    """Where each pixel of the hand's picture lies on it: its place, its way out, whether it is on it, its place on a nail.
    The flat faces are rounded (Phong tessellation), or every drawn line had a kink at their edges."""
    pos, out, on, plate = np.zeros((n, n, 3)), np.zeros((n, n, 3)), np.zeros((n, n), bool), np.full((n, n, 2), -1.0)
    x0, y0, x1, y1 = HAND
    for f in h.faces:
        for k in range(1, len(f) - 1):
            t = [f[0], f[k], f[k + 1]]
            P, N = h.pts[[c[0] for c in t]], h.nor[[c[0] for c in t]]
            q = np.array([[(c[1][0] - x0) / (x1 - x0) * n, (1 - (c[1][1] - y0) / (y1 - y0)) * n] for c in t])
            lo, hi = np.maximum(0, np.floor(q.min(0) - 1).astype(int)), np.minimum(n, np.ceil(q.max(0) + 1).astype(int))
            (ax, ay), (bx, by), (cx, cy) = q
            d = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy)
            if (hi <= lo).any() or abs(d) < 1e-9:
                continue
            gx, gy = np.meshgrid(np.arange(lo[0], hi[0]) + 0.5, np.arange(lo[1], hi[1]) + 0.5)
            w0 = ((by - cy) * (gx - cx) + (cx - bx) * (gy - cy)) / d
            w1 = ((cy - ay) * (gx - cx) + (ax - cx) * (gy - cy)) / d
            w = np.dstack([w0, w1, 1 - w0 - w1])
            ok = (w > -0.02).all(-1)
            w = w[ok]
            p = w @ P
            bent = sum(w[:, i:i + 1] * (p - ((p - P[i]) @ N[i])[:, None] * N[i]) for i in range(3))
            j, i = gy[ok].astype(int), gx[ok].astype(int)
            pos[j, i], out[j, i], on[j, i] = 0.35 * p + 0.65 * bent, unit(w @ N), True
            if all(c[0] in h.nail for c in t):
                plate[j, i] = np.clip(w @ np.array([h.nail[c[0]] for c in t]), 0, 1)
    return pos, out, on, plate


def noise(p, size, seed):
    """Smooth noise of places in space, -1 to 1, its lumps `size` (one length or three) wide."""
    q = p / np.asarray(size) + 1000.0
    i = np.floor(q).astype(np.int64)
    f = q - i
    f = f * f * (3 - 2 * f)
    tot = 0
    for c in range(8):
        o = np.array([c & 1, c >> 1 & 1, c >> 2 & 1])
        k = i + o
        h = (k[..., 0] * 73856093 ^ k[..., 1] * 19349663 ^ k[..., 2] * 83492791 ^ seed * 2654435761) & 0xFFFFFFFF
        h = (h ^ h >> 13) * 1274126177 & 0xFFFFFFFF
        h = (h ^ h >> 16) & 0xFFFFFFFF
        w = np.prod(np.where(o, f, 1 - f), -1)
        tot = tot + w * (h / 0xFFFFFFFF * 2 - 1)
    return tot


def blurred(a, r):
    """A picture (height, width, channels), each point the mean of what lies round it, `r` pixels far (Gaussian)."""
    n = a.shape[0]
    f = np.exp(-2 * (np.pi * r * np.fft.fftfreq(n)) ** 2)
    return np.real(np.fft.ifft2(np.fft.fft2(a, axes=(0, 1)) * (f[:, None] * f[None])[..., None], axes=(0, 1)))


def to_line(p, line):
    """How far each place is from a line of points, and how far along that (0 to 1)."""
    line = np.asarray(line)
    a, b = line[:-1], line[1:]
    seg = np.linalg.norm(b - a, axis=1)
    run = np.concatenate([[0], np.cumsum(seg)])
    best, along = np.full(p.shape[:-1], np.inf), np.zeros(p.shape[:-1])
    for i in range(len(a)):
        t = np.clip(((p - a[i]) @ (b[i] - a[i])) / seg[i] ** 2, 0, 1)
        d = np.linalg.norm(a[i] + t[..., None] * (b[i] - a[i]) - p, axis=-1)
        near = d < best
        best, along = np.where(near, d, best), np.where(near, (run[i] + t * seg[i]) / run[-1], along)
    return best, along


def curve(points, n=24):
    """A smooth line through these points (Catmull-Rom)."""
    p = np.asarray(points, float)
    p = np.vstack([2 * p[0] - p[1], p, 2 * p[-1] - p[-2]])
    t = np.linspace(0, 1, n, endpoint=False)[:, None]
    out = [0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t**2 + (3 * b - a - 3 * c + d) * t**3) for a, b, c, d in zip(p, p[1:], p[2:], p[3:])]
    return np.vstack([*out, p[-2:-1]])


def nail(n_across, n_along):
    """One nail, seen flat: across, and from the cuticle (below) to its free edge. Colour (of the skin's own, 1 as it is), relief."""
    y, x = np.mgrid[0:n_along, 0:n_across].astype(np.float32) + 0.5
    x, y = x / n_across * 2 - 1, 1 - y / n_along
    col = np.ones((n_along, n_across, 3)) * np.array([1.07, 0.93, 0.93])
    moon = smooth(0.03, -0.03, np.hypot(x / 0.62, (y + 0.06) / 0.3) - 1)
    col = col + (np.array([1.16, 1.1, 1.1]) - col) * (0.75 * moon)[..., None]
    edge = 0.86 + 0.05 * (1 - x**2)  # where the nail leaves its bed
    col = col * (1 + 0.1 * bump(y - edge + 0.035, 0.03) * np.array([1, 0.55, 0.5])[:, None, None]).transpose(1, 2, 0)
    col = col + (np.array([1.24, 1.2, 1.1]) - col) * (0.9 * smooth(-0.012, 0.012, y - edge))[..., None]
    side = np.minimum(1 - np.abs(x), np.minimum(y * 1.4, 1))
    col *= (1 - 0.42 * bump(side, 0.075))[..., None]
    high = 0.00002 * np.sin(x * 23 + 1.3 * np.sin(x * 7)) * smooth(0.0, 0.2, y) - 0.00025 * bump(side, 0.06)
    return col, high


def slopes(high, across, up):
    """A height (metres) as a relief's normals, where a pixel is so many metres wide and high; u to the right, v up."""
    gx = (np.roll(high, -1, 1) - np.roll(high, 1, 1)) * 0.5 / across
    gy = (np.roll(high, 1, 0) - np.roll(high, -1, 0)) * 0.5 / up
    return unit(np.dstack([-gx, -gy, np.ones_like(high)]))


def paint(n, skin, path=None):
    """The picture (linear; half of how light it is beside the skin's own colour; alpha 1 its back, 0.85 the palm, 0.7 a nail)
    and the relief of a hand, `n` pixels square. `skin`: that place in MakeHuman's picture, over the face's own colour."""
    h = Hand(path)
    where, out, on, plate = spots(h, n)
    p, out, plate, J = where[on], out[on], plate[on], h.fingers
    wrist, mid = h.at["hand"], J[3][0][0]
    along = unit(mid - wrist)
    back = unit(np.cross(J[5][0][0] - J[2][0][0], along))
    back = back if back @ J[3][1] > 0 else -back
    side = np.cross(along, back)  # toward the thumb or away from it
    side = side if (J[2][0][0] - J[5][0][0]) @ side > 0 else -side
    long, wide = np.linalg.norm(mid - wrist), abs((J[2][0][0] - J[5][0][0]) @ side)
    a, b = (p - wrist) @ along / long, ((p - (J[2][0][0] + J[5][0][0]) / 2) @ side) / (wide / 2)  # 0 wrist to 1 knuckles; -1 little finger to 1 index
    palm = smooth(0.12, -0.12, out @ back)
    high, dark, red = np.zeros(len(p)), np.zeros(len(p)), np.zeros(len(p))
    far, which = np.full(len(p), np.inf), np.zeros(len(p), int)
    for k, (Q, _, _) in J.items():
        d, _ = to_line(p, Q)
        which, far = np.where(d < far, k, which), np.minimum(d, far)
    wob = noise(p, 0.004, 5) * 0.00045 + noise(p, 0.0015, 6) * 0.00016
    broken = np.clip(0.62 + 0.75 * noise(p, 0.0032, 7), 0.05, 1.3)
    groove = lambda d, w: 0.6 * bump(d, w) + 0.4 * bump(d, 3.2 * w)  # noqa: E731  a fold: its line in a hollow
    for k, (Q, up, nails) in J.items():
        ways = [unit(Q[i + 1] - Q[i]) for i in range(3)]
        lens = [np.linalg.norm(Q[i + 1] - Q[i]) for i in range(3)]
        for joint in (1, 2):  # the middle joint, the last one (the thumb: its knuckle, its only one)
            way = unit(ways[joint - 1] + ways[joint])
            u = unit(up - way * (up @ way))
            r = np.cross(way, u)
            d = p - Q[joint]
            s, x, y = d @ way, d @ r, d @ u
            turn = np.arctan2(x, y)  # 0 in the middle of its back, pi in the middle of its palm side
            here = (which == k) * smooth(0.014, 0.010, np.abs(s))
            last = joint == 2
            strong = 0.65 if k == 1 and not last else 1.0
            # On its back: folds round the joint like the rings in a plank, the outer ones bent away from it.
            for off, deep in ((-0.0008, 0.9), (0.0010, 1.0), (-0.0031, 0.7), (0.0029, 0.65)) if last else ((-0.0010, 1.0), (0.0012, 1.0), (-0.0034, 0.85), (0.0036, 0.8), (-0.0060, 0.6), (0.0060, 0.5), (0.0084, 0.3)):
                line = off * (0.42 + 0.58 * np.cos(np.clip(turn * 1.05, -1.5, 1.5)))
                e = groove(s - line - wob * 1.3, 0.00034) * smooth(1.35, 0.8, np.abs(turn)) * here * broken * deep * strong
                high -= e * (0.00019 if last else 0.00028)
                dark += e * 0.2
            fine = noise(np.dstack([s, x, y])[0], (0.0007, 0.004, 0.004), 20 + k)
            back_of = smooth(1.5, 0.9, np.abs(turn)) * here
            high += 0.00006 * np.abs(fine) * back_of * smooth(0.009, 0.004, np.abs(s))
            red += (0.5 if last else 0.8) * back_of * bump(s, 0.006)
            # Inside: where it folds.
            for off, deep in ((-0.0002, 1.0), (0.0021, 0.4)) if last else ((-0.0009, 1.0), (0.0011, 0.9)):
                e = groove(s - off - wob, 0.0004) * smooth(1.45, 2.2, np.abs(turn)) * here * deep * (0.45 + 0.6 * broken)
                high -= e * 0.0005
                dark += e * 0.3
        # Where the finger leaves the palm.
        if k > 1:
            d = p - (Q[0] + ways[0] * lens[0] * 0.5)
            s, turn = d @ ways[0], np.arctan2(d @ np.cross(ways[0], up), d @ up)
            for off, deep in ((0, 1.0), (0.0019, 0.45)):
                e = groove(s - off - wob * 1.3, 0.00042) * smooth(1.6, 2.4, np.abs(turn)) * (which == k) * smooth(0.02, 0.012, np.abs(s)) * deep * (0.45 + 0.6 * broken)
                high -= e * 0.0005
                dark += e * 0.28
        # The skin round the nail: a groove, then the fold that holds it; the tip has more blood.
        red += 0.55 * (which == k) * smooth(-0.012, 0.004, (p - Q[3]) @ ways[2]) * (0.5 + 0.5 * palm)
        if nails:
            edges = {}
            for f in nails:
                for i in range(len(f)):
                    e = tuple(sorted((f[i], f[(i + 1) % len(f)])))
                    edges[e] = edges.get(e, 0) + 1
            rim = np.array([h.pts[a_] + (h.pts[b_] - h.pts[a_]) * t for (a_, b_), c in edges.items() if c == 1 for t in np.linspace(0, 1, 6)])
            tip = (rim @ ways[2]).max()
            near = np.nonzero((which == k) & (np.linalg.norm(p - rim.mean(0), axis=1) < 0.016))[0]
            d = np.linalg.norm(p[near][:, None] - rim[None], axis=2).min(1)
            held = smooth(tip - 0.0006, tip - 0.0026, p[near] @ ways[2])  # not where it ends, free
            high[near] += held * (0.00026 * bump(d - 0.0011, 0.0007) - 0.00028 * bump(d, 0.00045))
            dark[near] += 0.75 * bump(d, 0.0004) * (0.45 + 0.55 * held)
            red[near] += 0.5 * held * bump(d - 0.0008, 0.0011)
    # Its back: a tendon to each knuckle, thin veins between them, fine wrinkles across the knuckles.
    flat = p - ((p - wrist) @ back)[:, None] * back
    lay = lambda q: q - ((q - wrist) @ back) * back  # noqa: E731
    start = wrist + along * long * 0.12
    behind = (1 - palm) * smooth(1.18, 1.02, a)
    for k, tall in ((2, 0.8), (3, 1.0), (4, 0.85), (5, 0.6)):
        q = J[k][0][0]
        line = curve([lay(start + side * ((q - start) @ side) * 0.25), lay(start + (q - start) * 0.5 + side * ((q - start) @ side) * -0.03), lay(q)])
        d, t = to_line(flat, line)
        high += 0.0007 * tall * bump(d, 0.0021) * smooth(0.05, 0.4, t) * smooth(1.0, 0.88, t) * behind
        d = np.linalg.norm(flat - lay(q), axis=1)
        red += 0.75 * bump(d, 0.0075) * behind
        high += 0.00007 * np.abs(noise(np.dstack([(p - q) @ along, (p - q) @ side, p @ back])[0], (0.0011, 0.006, 0.006), 40 + k)) * bump(d, 0.009) * behind
    place = lambda u, v: lay(wrist + along * long * u + (J[2][0][0] + J[5][0][0]) / 2 @ side * 0 + side * ((((J[2][0][0] + J[5][0][0]) / 2 - wrist) @ side) + v * wide / 2))  # noqa: E731
    blue = np.zeros(len(p))
    for pts, tall in ((((0.12, -0.35), (0.4, -0.62), (0.68, -0.55), (0.93, -0.68)), 1.0), (((0.4, -0.62), (0.58, -0.2), (0.76, -0.02), (0.95, -0.34)), 0.8), (((0.1, 0.55), (0.35, 0.62), (0.62, 0.35), (0.92, 0.33)), 0.9),
                      (((0.35, 0.62), (0.55, 0.86), (0.74, 1.12)), 0.7), (((0.62, 0.35), (0.72, 0.14), (0.76, -0.02)), 0.55)):
        d, t = to_line(flat, curve([place(*q) for q in pts]))
        e = bump(d + noise(p, 0.009, 9) * 0.0004, 0.0014) * tall * smooth(0, 0.12, t) * smooth(1, 0.85, t) * behind
        high += 0.00034 * e
        blue += e
    # The palm: its three great lines, a fourth, and small ones everywhere.
    inside = palm * smooth(1.35, 1.1, a)
    for pts, deep in ((((0.80, -1.12), (0.86, -0.55), (0.93, 0.05), (1.02, 0.42)), 1.0), (((0.80, 1.1), (0.76, 0.5), (0.66, -0.15), (0.55, -0.72)), 0.9), (((0.80, 1.12), (0.66, 0.62), (0.44, 0.22), (0.2, 0.08), (0.05, 0.12)), 1.0),
                      (((0.2, -0.12), (0.5, -0.08), (0.8, -0.05)), 0.35), (((0.72, -0.98), (0.75, -0.7), (0.76, -0.45)), 0.4), (((0.4, 0.62), (0.48, 0.9), (0.52, 1.2)), 0.35)):
        d, t = to_line(flat, curve([place(*q) for q in pts]))
        e = groove(d + wob * 1.2, 0.00042 + 0.0003 * broken) * deep * inside * smooth(0, 0.08, t) * smooth(1, 0.65, t) * (0.55 + 0.5 * broken)
        high -= 0.0006 * e
        dark += 0.3 * e
    high += 0.00005 * noise(p @ np.stack([along, side, back], 1), (0.004, 0.0014, 0.004), 60) * inside
    red += 0.35 * inside * (bump(b + 0.9, 0.35) * smooth(0.75, 0.3, a) + bump(b - 0.9, 0.5) * smooth(0.7, 0.35, a))

    # The picture: MakeHuman's big colours without its painted nails and lines, then ours.
    soft = [np.asarray(Image.fromarray(skin[..., i].astype(np.float32), "F").resize((n, n), Image.BICUBIC)) for i in range(3)]
    ground = np.dstack(soft)
    ok = on[..., None].astype(np.float32)
    ground = np.where(on[..., None], np.clip(ground, 0.4, 1.35), 0)
    ground = (blurred(ground * ok, n / 40) / np.maximum(1e-3, blurred(ok, n / 40)))[on]
    ground = ground / np.median(ground, 0) * np.array([1.0, 0.985, 0.98])
    ground = 1 + (ground - 1) * 0.6
    c = ground * (1 + 0.035 * noise(p, 0.006, 70) + 0.03 * noise(p, 0.0018, 71))[:, None]
    c *= 1 + np.clip(red, 0, 1.2)[:, None] * np.array([0.02, -0.13, -0.12])
    c *= 1 + np.clip(blue, 0, 1)[:, None] * np.array([-0.085, -0.02, -0.005])
    c *= 1 - np.clip(dark, 0, 1)[:, None] * np.array([0.4, 0.5, 0.52])
    c *= 1 + (palm * 0.05)[:, None]
    cuff = smooth(0.16, 0.02, a)[:, None]  # as plain as the arm where it meets that
    c = c * (1 - cuff) + 1.067 * cuff
    # Its nails in their places as well: a lighter copy of a figure has no faces of their own for them.
    nc, nh = nail(256, 256)
    is_nail = plate[:, 0] >= 0
    j, i = ((1 - plate[is_nail, 1]) * 255).round().astype(int), (plate[is_nail, 0] * 255).round().astype(int)
    c[is_nail] = nc[j, i]
    col, nor = np.full((n, n, 4), 0.48), np.zeros((n, n, 3))
    nor[..., 2] = 1
    tall = np.zeros((n, n))
    tall[on] = high
    # How big a pixel is there, each way: from the places of its neighbours.
    size = []
    for ax in (1, 0):
        d = np.linalg.norm(np.roll(where, -1, ax) - np.roll(where, 1, ax), axis=-1) * 0.5
        both = np.roll(on, -1, ax) & np.roll(on, 1, ax) & on
        size.append(np.where(both, np.clip(d, 0.00005, 0.002), 0.0003))
    inner = on & np.roll(on, 1, 0) & np.roll(on, -1, 0) & np.roll(on, 1, 1) & np.roll(on, -1, 1)
    nor[inner] = slopes(tall, *size)[inner]
    col[on, :3], col[on, 3] = c * 0.45, np.where(is_nail, 0.7, 1 - 0.15 * palm)
    # And one nail, large, for all ten.
    x0, y0, x1, y1 = (round(q * n) for q in NAIL_AT)
    nc, nh = nail(x1 - x0, y1 - y0)  # for the players' own, close by
    rows, cols = slice(n - y1, n - y0), slice(x0, x1)
    col[rows, cols, :3], col[rows, cols, 3] = nc * 0.45, 0.7
    nor[rows, cols] = slopes(nh, 0.012 / (x1 - x0), 0.012 / (y1 - y0))
    used = on.copy()
    used[rows, cols] = True
    return col, nor, used


def source(pack, size=2048):
    """That hand in MakeHuman's young man, over his face's colour (linear)."""
    from crowd_maps import SKIN_RECTS, SKINS, lin, load, only
    c = lin(load(only(Path(pack) / "skins" / SKINS["young_m"], "diffuse"), size))
    crop = lambda r: c[round((1 - r[3]) * size):round((1 - r[1]) * size), round(r[0] * size):round(r[2] * size)]  # noqa: E731
    head = crop(SKIN_RECTS["head"][0])
    h, w = head.shape[:2]
    return crop(HAND) / np.median(head[round(0.32 * h):round(0.68 * h), round(0.52 * w):round(0.8 * w)].reshape(-1, 3), 0)


if __name__ == "__main__":
    from crowd_maps import ROOT, srgb
    pack = sys.argv[2] if len(sys.argv) > 2 else ROOT / "tools/.bin/mpfb_pack/data"
    to = Path(sys.argv[1])
    to.mkdir(parents=True, exist_ok=True)
    col, nor, _ = paint(1024, source(pack))
    Image.fromarray((srgb(col[..., :3] * 1.1 * np.array([1.0, 0.72, 0.6])) * 255 + 0.5).astype(np.uint8)).save(to / "hand_colour.png")
    Image.fromarray((np.clip(nor * 0.5 + 0.5, 0, 1) * 255 + 0.5).astype(np.uint8)).save(to / "hand_normal.png")
    print("hand", HAND, "mirrored about", HAND_MIDDLE)
