"""Lays the pieces of a garment out in a picture of its own, as large as they fit: finds the numbers of PLACES in
tools/crowd_layout.py (paste them there; nothing else is written).

    tools/.venv/Scripts/python.exe tools/cloth_pack.py jacket [--pack tools/.bin/mpfb_pack/data] [--tries 200] [--seed 1]

Every piece lies with its threads down the picture (a knitted one exactly and never upside down, a woven one within a few
degrees or on its head), a few pixels from the next one. It goes on trying orders and corners, a little larger each time it
fits; with the same numbers it finds the same.
"""
import argparse
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

sys.path.insert(0, str(Path(__file__).resolve().parent))
from cloth_net import Net  # noqa: E402
from crowd_layout import CLOTH, JEANS_OF, KNITTED, MIRROR, SAME  # noqa: E402

N = 256  # as fine as places are tried; a picture is four times as fine


def way(net, k):
    """How far a piece's picture must be turned for its threads to run down: the body's down, a sleeve's own way."""
    piece = net.pieces[k]
    pts = net.v[sorted({a[0] for c in piece for a in c})]
    mid = pts.mean(0)
    down = np.array([0, -1.0, 0])
    if abs(mid[0]) > 0.22 and len(pts) > 30:
        long = np.linalg.eigh((pts - mid).T @ (pts - mid))[1][:, 2]
        down = long * np.sign(long[0] * mid[0])
    sum_ = np.zeros(2)
    for c in piece:
        p, t = net.v[[a[0] for a in c]], net.vt[[a[1] for a in c]]
        for i in range(1, len(c) - 1):
            e, d = np.array([p[i] - p[0], p[i + 1] - p[0]]), np.array([t[i] - t[0], t[i + 1] - t[0]])
            if abs(np.linalg.det(d)) > 1e-12:
                sum_ += np.linalg.inv(d) @ e @ down * np.linalg.norm(np.cross(*e))
    return -float(np.degrees(np.arctan2(sum_[0], -sum_[1])))


def mask(net, k, deg, metres):
    """A piece's outline with a margin of a pixel, and where its middle is in it."""
    a = np.radians(deg)
    turn = np.array([[np.cos(a), -np.sin(a)], [np.sin(a), np.cos(a)]]) * net.wide[k] / metres * N
    polys = [(net.vt[[a[1] for a in c]] - net.mid[k]) @ turn.T for c in net.pieces[k]]
    pts = np.concatenate(polys)
    lo, size = pts.min(0), np.ceil(np.ptp(pts, axis=0)).astype(int) + 3
    im = Image.new("L", (int(size[0]), int(size[1])))
    d = ImageDraw.Draw(im)
    for q in polys:
        d.polygon([tuple(x) for x in (q - lo + 1)], fill=255, outline=255)
    m = np.asarray(im) > 0
    return np.any([np.roll(m, (y, x), (0, 1)) for y in (-1, 0, 1) for x in (-1, 0, 1)], 0), 1 - lo


def seen(a):
    out = np.zeros((2 * N, 2 * N), np.float32)
    out[: a.shape[0], : a.shape[1]] = a
    return np.fft.rfft2(out)


def attempt(net, pieces, order, metres, rnd, knit):
    taken, places = np.zeros((N, N), bool), {}
    big = np.mean([net.size[k] for k in pieces])
    for k in order:
        full, best = seen(taken), None
        near = seen(sum(np.roll(taken.astype(np.float32), (y, x), (0, 1)) for y in (-3, 0, 3) for x in (-3, 0, 3)))
        turns = [0.0] if knit else [a + b for a in (0, 180) for b in ((0,) if net.size[k] < 0.4 * big else rnd.choice([-7, -5, -3, 0, 3, 5, 7], 3, replace=False))]
        for t in turns:
            m, mid = mask(net, k, way_of[k] + t, metres)
            h, w = m.shape
            if h > N or w > N:
                continue
            f = np.conj(seen(m))
            y, x = np.nonzero(np.fft.irfft2(full * f, s=(2 * N, 2 * N))[: N - h + 1, : N - w + 1] < 0.5)
            if not len(y):
                continue
            a, b, c = rnd.random(3)
            touch = np.fft.irfft2(near * f, s=(2 * N, 2 * N))[y, x] / 3 + 1.5 * ((x == 0) * h + (y == 0) * w + (x + w == N) * h + (y + h == N) * w)
            score = a * (y + h) + b * (x + w) - 0.25 * c * touch
            i = score.argmin()
            if best is None or score[i] < best[0]:
                best = score[i], t, x[i], y[i], m, mid
        if best is None:
            return None
        _, t, x, y, m, mid = best
        taken[y : y + m.shape[0], x : x + m.shape[1]] |= m
        places[k] = (round(float((x + mid[0]) / N), 4), round(float((y + mid[1]) / N), 4), round(float(way_of[k] + t), 1))
    return places


ap = argparse.ArgumentParser()
ap.add_argument("name")
ap.add_argument("--pack", default=str(Path(__file__).resolve().parent / ".bin/mpfb_pack/data"))
ap.add_argument("--tries", type=int, default=200)
ap.add_argument("--seed", type=int, default=1)
a = ap.parse_args()
asset = "male_casualsuit03" if a.name == "jeans" else CLOTH[a.name][1]
net = Net(a.pack, asset)
jeans = JEANS_OF.get(asset, ())
pieces = [k for k in range(len(net.pieces)) if k not in {**SAME.get(asset, {}), **MIRROR.get(asset, {})} and (k in jeans) == (a.name == "jeans")]
area = sum(net.size[k] for k in pieces)
way_of = {k: way(net, k) for k in pieces}
rnd, metres, best = np.random.default_rng(a.seed), float(np.sqrt(area / 0.5)), None
for n in range(a.tries):
    order = sorted(pieces, key=lambda k: -net.size[k])
    for _ in range(rnd.integers(0, 4)):
        i = rnd.integers(0, len(order))
        j = min(len(order) - 1, max(0, i + rnd.integers(-3, 4)))
        order[i], order[j] = order[j], order[i]
    got = attempt(net, pieces, order, metres, rnd, a.name in KNITTED)
    if got:
        best, metres = (metres, got), metres * 0.99
        print(f"  try {n}: {best[0]:.3f} m wide, {100 * area / best[0] ** 2:.0f} % full", flush=True)
places = {jeans.index(k) if a.name == "jeans" else k: v for k, v in sorted(best[1].items())}
print(f'    "{a.name}": ({best[0]:.4f}, {places}),')
