"""The picture of loose locks of hair that the players' hair strips use (tools/hair_cards.py lays them, tools/crowd_maps.py packs it).

Drawn line by line, no photograph: cells side by side in four rows (tools/crowd_layout.py `lock_at`), the roots at the top.
  1. thick locks, thinner to the right: they come to a point, each strand at a length of its own;
  2. a few strands each, for the outermost, loose ones;
  3. short hairs scattered over the cell, dense to sparse, for a cropped head: a strip of them has no beginning and no end;
  4. combed hair: the strands begin one after the other, as along a hairline, and run on out of the cell.
Every strand is a tapering line with a darker rim, lighter or darker than its neighbours.
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

sys.path.insert(0, str(Path(__file__).resolve().parent))
from crowd_layout import LOCKS, SOLID  # noqa: E402

ACROSS, DOWN = LOCKS
# Strands in each cell, row by row
THICK = (54, 50, 46, 42, 36, 32, 28, 24)
LOOSE = (18, 16, 13, 11, 9, 7, 5, 3)
SHORT = (330, 290, 250, 210, 160, 110, 70, 40)
COMBED = (96, 90, 84, 72, 56, 40, 26, 14)
MIDDLE = 0.42  # the picture's own middle, as the other hair in the stack


def lock(rnd, count, spread_=1.0):
    """The strands of one lock: (light, x from root to tip, from, to, thick), x and y in its cell from 0 to 1."""
    # A lock is made of tufts, each lighter or darker as a whole: that is what one still sees from a few metres.
    tufts = max(1, min(8, round(count / 6)))
    edges = np.linspace(0.07, 0.93, tufts + 1) + np.r_[0, rnd.uniform(-0.25, 0.25, tufts - 1) * 0.86 / tufts, 0]
    tight, bend = rnd.uniform(0.55, 0.8), rnd.uniform(-0.05, 0.05)
    for k in range(tufts):
        shade = rnd.uniform(0.74, 1.26) if tufts > 1 else 1.0
        lo, hi = edges[k], edges[k + 1]
        to = (lo + hi) / 2 + rnd.uniform(-0.3, 0.3) * (hi - lo) + (0.5 - (lo + hi) / 2) * rnd.uniform(0.1, 0.4)
        end, each = min(0.98, rnd.normal(0.86, 0.08)), max(1, round(count / tufts))
        for m in range(each):
            a, e = lo + (hi - lo) * (m + rnd.uniform(0.1, 0.9)) / each, min(0.985, end * rnd.uniform(0.72, 1.06))
            wave, phase, turns = rnd.uniform(0.003, 0.012), rnd.uniform(0, 6.28), rnd.uniform(0.8, 1.8)
            x = lambda t, a=a, e=e, wave=wave, phase=phase, turns=turns, to=to: a + (to - a) * tight * (t / e) ** 1.7 + bend * np.sin(t * 2.2) + wave * np.sin(phase + t * 6.28 * turns)
            yield shade * rnd.uniform(0.8, 1.2), x, rnd.uniform(0, 0.13), e, rnd.uniform(0.75, 1.25)


def short(rnd, count):
    """Short hairs all over the cell, fewer toward its sides; they lean together where they stand together."""
    lean = lambda x, y: 0.10 * np.sin(3.1 * x + 7 * y + lean.at) + 0.06 * np.sin(11 * x - 5 * y + 2 * lean.at)
    lean.at = rnd.uniform(0, 6.28)
    made = 0
    while made < count:
        long = rnd.uniform(0.2, 0.36)
        a, s = rnd.uniform(0.03, 0.97), rnd.uniform(0.005, 0.985 - long)
        if rnd.random() > min(1, 3.2 * min(a, 1 - a)) * min(1, 0.12 + 4 * min(s, 0.985 - long - s)):
            continue
        made += 1
        w, c, e = lean(a, s) + rnd.normal(0, 0.07), rnd.normal(0, 0.05), s + long
        x = lambda t, a=a, s=s, w=w, c=c, long=long: a + (t - s) * w * 1.6 + c * ((t - s) / long) ** 2 * 0.5
        yield (0.92 + 0.16 * np.sin(5 * a + 4 * s + lean.at)) * rnd.uniform(0.76, 1.24), x, s, e, rnd.uniform(0.8, 1.2)


def combed(rnd, count):
    tufts = max(1, round(count / 9))
    shade = rnd.uniform(0.84, 1.16, tufts)
    for m in range(count):
        a = 0.03 + 0.94 * (m + rnd.uniform(0, 1)) / count
        side = min(a, 1 - a)  # the outer strands begin later: no straight side shows
        wave, phase, turns = rnd.uniform(0.002, 0.012), rnd.uniform(0, 6.28), rnd.uniform(0.4, 1.3)
        x = lambda t, a=a, wave=wave, phase=phase, turns=turns: a + wave * np.sin(phase + t * 6.28 * turns)
        yield shade[min(tufts - 1, int(a * tufts))] * rnd.uniform(0.82, 1.18), x, rnd.uniform(0, 0.12) + 0.5 * max(0, 0.16 - side) + (0.12 if rnd.random() < 0.15 else 0), 1.08, rnd.uniform(0.8, 1.2)


def picture(size, seed=11, over=4):
    """Its colour (linear, `MIDDLE` = the hair's own colour) and how much of each point is hair."""
    rnd = np.random.default_rng(seed)
    n = size * over
    tone, mask = Image.new("L", (n, n), 0), Image.new("L", (n, n), 0)
    w, h = n // ACROSS, n // DOWN
    for row, (counts, make, fat) in enumerate(((THICK, lock, 0.024), (LOOSE, lock, 0.018), (SHORT, short, 0.017), (COMBED, combed, 0.0175))):
        for col, count in enumerate(counts):
            strands = sorted(make(rnd, count), key=lambda s: s[0] + rnd.uniform(-0.2, 0.2))  # mostly the light ones on top
            cell, has = Image.new("L", (w, h), 0), Image.new("L", (w, h), 0)
            dt, dm = ImageDraw.Draw(cell), ImageDraw.Draw(has)
            for light, line, start, end, own in strands:
                t = np.linspace(start, end, 40)
                thick = w * fat * own * np.clip(1 - ((t - start) / (end - start)) ** 4 * 0.9 * (end < 1), 0.08, 1) * np.clip(0.3 + (t - start) * 9, 0, 1)
                pts = [(float(np.clip(q, 0.03, 0.97)) * w, (0.006 + s * 0.985) * h) for q, s in zip(line(t), t)]
                for rim in (True, False):
                    for (p, q), f, s in zip(zip(pts, pts[1:]), thick, t):
                        v = light * (0.86 + 0.2 * min(1, s / 0.45)) * (1.0 if not rim else 0.5 if row == 0 else 0.68) * 105
                        r = f * (0.62 if rim else 0.4)
                        dt.line([p, q], fill=int(np.clip(v, 1, 255)), width=max(1, int(round(r * 2))))
                        if rim:
                            dm.line([p, q], fill=255, width=max(1, int(round(r * 2 * 0.86))))
            # As light as the others: few strands have more dark rim to them.
            c, m = np.asarray(cell, np.float32), np.asarray(has) > 0
            tone.paste(Image.fromarray(np.clip(c * (88 / c[m].mean()), 0, 255).astype(np.uint8)), (col * w, row * h))
            mask.paste(has, (col * w, row * h))
    small = lambda im: np.asarray(im.resize((size, size), Image.BOX), np.float32) / 255
    a = small(mask)
    c = small(tone)
    c *= MIDDLE / c[a > 0.5].mean()
    x, y, r = (int(round(v * size)) for v in SOLID)  # hair without strands, for what lies under them all
    c[y - r:y + r, x - r:x + r], a[y - r:y + r, x - r:x + r] = MIDDLE, 1
    return c, a


def strips(obj):
    """The strips of a mesh of eyelashes or brows in its picture (0 to 1, y down): of each its two long sides, points in the
    same order, and where on the face it is (x, y up)."""
    at, vt, faces = [], [], []
    for line in open(obj, encoding="utf-8"):
        if line.startswith("v "):
            at.append([float(x) for x in line.split()[1:3]])
        elif line.startswith("vt "):
            u, v = line.split()[1:3]
            vt.append((float(u), 1 - float(v)))
        elif line.startswith("f "):
            faces.append([[int(x) - 1 for x in c.split("/")[:2]] for c in line.split()[1:]])
    vt, place = np.array(vt), {q: at[p] for f in faces for p, q in f}
    faces = [[q for _, q in f] for f in faces]
    edges = {}
    for f in faces:
        for a, b in zip(f, f[1:] + f[:1]):
            edges[tuple(sorted((a, b)))] = edges.get(tuple(sorted((a, b))), 0) + 1
    rim, uses = {}, {}
    for (a, b), n in edges.items():
        if n == 1:
            rim.setdefault(a, []).append(b)
            rim.setdefault(b, []).append(a)
    for f in faces:
        for v in f:
            uses[v] = uses.get(v, 0) + 1
    left = set(rim)
    while left:
        first = min(left)
        loop, v = [first], rim[first][0]
        while v != first:
            loop.append(v)
            v = next(w for w in rim[v] if w != loop[-2])
        left -= set(loop)
        corners = [i for i, v in enumerate(loop) if uses[v] == 1]
        if len(corners) != 4:  # a round end, as a brow has: from its one tip to the other
            x = vt[loop][:, 0]
            i, j = int(x.argmin()), int(x.argmax())
            yield vt[[loop[(i + k) % len(loop)] for k in range((j - i) % len(loop) + 1)]], vt[[loop[(i - k) % len(loop)] for k in range((i - j) % len(loop) + 1)]], np.mean([place[v] for v in loop], 0)
            continue
        sides = [[loop[(a + k) % len(loop)] for k in range((b - a) % len(loop) + 1)] for a, b in zip(corners, corners[1:] + corners[:1])]
        sides.sort(key=lambda s: -np.linalg.norm(np.diff(vt[s], axis=0), axis=1).sum())
        yield vt[sides[0]], vt[sides[1]][::-1], np.mean([place[v] for v in loop], 0)


def on(side, t):
    """The place at `t` (0 to 1, by its length) along a side."""
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(side, axis=0), axis=1))]
    return np.array([np.interp(t * s[-1], s, side[:, c]) for c in (0, 1)])


def curve(d, p, m, q, wide, n, fill, taper=0.75):
    pts = [tuple((p * (1 - s) ** 2 + 2 * s * (1 - s) * m + q * s * s) * n) for s in np.linspace(0, 1, 14)]
    for i, (x, y) in enumerate(zip(pts, pts[1:])):
        d.line([x, y], fill=fill, width=max(1, int(round(n * wide * (1 - taper * i / 13)))))


def lashes(obj, theirs, size, seed=5, over=6):
    """How much of each point is eyelash, for the strips of an eyelash mesh (`obj`, MakeHuman's; `theirs`: its own picture's
    alpha, which tells a strip's root from its tips). Fine ones, evenly set, the lower lid's short and thin: MakeHuman's stand
    in thick bunches, as if made up."""
    rnd, n = np.random.default_rng(seed), size * over
    im = Image.new("L", (n, n), 0)
    d = ImageDraw.Draw(im)
    dark = lambda p: theirs[min(len(theirs) - 1, max(0, int(p[1] * len(theirs)))), min(len(theirs) - 1, max(0, int(p[0] * len(theirs))))]
    got = list(strips(obj))
    for a, b, (x, y) in got:
        upper = y > np.mean([o[2][1] for o in got if o[2][0] * x > 0])
        mean = lambda s, o: np.mean([dark(on(s, t) * 0.75 + on(o, t) * 0.25) for t in np.linspace(0.05, 0.95, 24)])
        if mean(b, a) > mean(a, b):
            a, b = b, a
        many = 84 if upper else 40
        for k in range(many):
            t = (k + rnd.uniform(0.1, 0.9)) / many
            p, q = on(a, t), on(b, min(1, max(0, t + rnd.normal(0, 0.02))))
            q = p + (q - p) * (rnd.uniform(0.5, 0.86) if upper else rnd.uniform(0.26, 0.46)) * (0.7 + 0.3 * np.sin(np.pi * t))
            side = np.array([-(q - p)[1], (q - p)[0]]) * rnd.normal(0, 0.06)
            curve(d, p, (p + q) / 2 + side, q, 0.0038 if upper else 0.0027, n, 255)
    return np.asarray(im.resize((size, size), Image.BOX), np.float32) / 255


def brows(obj, size, seed=9, over=6):
    """The brows' picture for the strips of a brow mesh: their tone and how much of each point is hair. Drawn hair by hair: at
    the nose they stand up and apart, further out they lie along the brow, from below up and from above down to its ridge."""
    rnd, n = np.random.default_rng(seed), size * over
    im, tone = Image.new("L", (n, n), 0), Image.new("L", (n, n), 102)
    d, dt = ImageDraw.Draw(im), ImageDraw.Draw(tone)
    for a, b, _ in strips(obj):
        if on(a, 0.5)[1] < on(b, 0.5)[1]:
            a, b = b, a  # the lower side first
        if np.linalg.norm(on(a, 0.12) - on(b, 0.12)) < np.linalg.norm(on(a, 0.88) - on(b, 0.88)):
            a, b = a[::-1], b[::-1]  # from the nose, where it is broad
        long = np.linalg.norm(np.diff(a, axis=0), axis=1).sum()
        made = 0
        thick = max(np.linalg.norm(on(a, t) - on(b, t)) for t in (0.1, 0.2, 0.3))
        while made < 170:
            t, s = rnd.uniform(0.02, 0.97), rnd.uniform(0.06, 0.9)
            core = np.exp(-(((s - 0.42) / 0.3) ** 2))
            high = max(1e-4, np.linalg.norm(on(a, t) - on(b, t)))
            if rnd.random() > (0.3 + 0.7 * core) * min(1, 0.35 + t * 5) * min(1, 0.15 + 0.85 * high / thick):
                continue
            made += 1
            up = np.interp(t, (0, 0.12, 0.3, 0.6, 1), (78, 56, 34, 22, 10)) + rnd.normal(0, 7)
            up = np.radians(up * np.interp(s, (0, 0.45, 0.7, 1), (1, 0.75, -0.1, -0.7)) if t > 0.12 else up)
            far = long * np.interp(t, (0, 0.2, 1), (0.10, 0.135, 0.10)) * rnd.uniform(0.7, 1.15)
            t1, s1 = min(1, t + far * np.cos(up) / long), np.clip(s + far * np.sin(up) / high, 0.03, 0.97)
            at = lambda t, s: on(a, t) * (1 - s) + on(b, t) * s
            p, q = at(t, s), at(t1, s1)
            m = at((t + t1) / 2, np.clip((s + s1) / 2 + 0.06 * (1 if up > 0 else -1), 0.02, 0.98))
            wide = 0.0046 * rnd.uniform(0.75, 1.15)
            curve(d, p, m, q, wide, n, 255)
            curve(dt, p, m, q, wide * 1.5, n, int(102 * rnd.uniform(0.72, 1.3)))
    small = lambda x: np.asarray(x.resize((size, size), Image.BOX), np.float32) / 255
    return small(tone), small(im)


if __name__ == "__main__":
    c, a = picture(int(sys.argv[2]) if len(sys.argv) > 2 else 1024)
    rgb = np.clip(c[..., None] ** (1 / 2.2), 0, 1) * a[..., None] + (1 - a[..., None]) * np.array([0.75, 0.3, 0.75])
    Image.fromarray((rgb * 255).astype(np.uint8)).save(sys.argv[1], quality=92)
