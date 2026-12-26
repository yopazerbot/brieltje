"""The beach crew's own pictures (tools/crowd_beach.py makes their shapes): web/public/models/crowd/beach.ktx2. And the colours of the
light figures that Low draws, point by point, in web/public/models/crowd_beach_low.glb.

    tools/.venv/Scripts/python.exe tools/beach_maps.py [--pack tools/.bin/mpfb_pack/data] [--models web/public/models] [--keep <folder>]

Run it after tools/crowd_beach.py, each time: it reads that one's files, so that every place in a picture knows where on the body it
lies, and whether swimwear covers it. What a photographed skin of the MakeHuman system assets (CC0) gives is its pores and creases; the
colours of the dead, the sunburn that peels, the tan lines, the salt and all patterns are painted here.

A skin's picture holds how much lighter, darker or redder a place is than the palette's skin, half of it (as tools/crowd_maps.py
says); a cloth's, how much lighter or darker than its colour, and in its alpha how much of the second colour is there. Where
swimwear covers a body the skin's picture has no skin at all, but a flat blue grey (tools/beach_layout.py BARE_NOT).
"""
import argparse
import json
import struct
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

sys.path.insert(0, str(Path(__file__).resolve().parent))
from beach_layout import ASIDE, BARE_NOT, BIKINI, BODY, FACE_M, FACE_W, OWN, PRINT, SKIN_M, SKIN_W, SUIT, TRUNKS, WET  # noqa: E402
from crowd_layout import FACE_AT, SKIN_RECTS  # noqa: E402
from crowd_maps import EYES_AT, cloud, eyes, hairiness, lin, load, lum, only, put, spread, srgb  # noqa: E402
from ktx2 import RUNNER, fetch_encoder  # noqa: E402
import hair_strands  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
N = 1024


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def meshes(path):
    """The shapes in the file, by name: points, places in the pictures, colour slots, whose they are, their own picture, corners."""
    raw = open(path, "rb").read()
    n = struct.unpack("<I", raw[12:16])[0]
    j, start = json.loads(raw[20:20 + n]), 28 + n

    def read(k):
        a = j["accessors"][k]
        v = j["bufferViews"][a["bufferView"]]
        kind = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}[a["componentType"]]
        wide = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}[a["type"]]
        step = v.get("byteStride", wide * np.dtype(kind).itemsize)
        b = np.frombuffer(raw, np.uint8, a["count"] * step, start + v["byteOffset"]).reshape(a["count"], step)
        return np.ascontiguousarray(b[:, :wide * np.dtype(kind).itemsize]).view(kind).reshape(a["count"], wide)

    out = {}
    for node in j["nodes"]:
        p = j["meshes"][node["mesh"]]["primitives"][0]
        at = p["attributes"]
        what = read(at["TEXCOORD_1"]).astype(int)
        slot = what[:, 0] % 16
        bones = node.get("extras", {}).get("bones", [])
        arms = np.isin(read(at["JOINTS_0"]), [i for i, b in enumerate(bones) if b[:-1] in ("UpperArm", "LowerArm", "Hand")])
        weights = read(at["WEIGHTS_0"]).astype(float)
        out[node["name"]] = dict(sky=read(at["COLOR_0"])[:, 0] / 255.0, joints=read(at["JOINTS_0"]), weights=read(at["WEIGHTS_0"]), arm=(arms * weights).sum(1) / np.maximum(1e-9, weights.sum(1)), pos=read(at["POSITION"]).astype(float), nor=read(at["NORMAL"])[:, :3] / 127.0, uv=read(at["TEXCOORD_0"]).astype(float), slot=slot, who=what[:, 0] // 16 - (slot == 15),
                                 own=(what[:, 1] + 2) // 64 - 1, faces=read(p["indices"]).reshape(-1, 3), extras=node.get("extras", {}))
    return out


class Sheet:
    """A body (or a face: `aside` 0) laid out in its picture: for every pixel where on it it is, which way that looks, whether it is
    an arm's, and what covers it."""

    def __init__(self, m, which, aside=ASIDE):
        f = m["faces"]
        f = f[np.isin(m["own"][f[:, 0]], which)]
        self.p, self.n = np.zeros((N, N, 3)), np.zeros((N, N, 3))
        self.arm = np.zeros((N, N))
        self.on, self.cloth, self.suit = (np.zeros((N, N), bool) for _ in range(3))
        at = np.stack([(m["uv"][:, 0] - aside) * N, m["uv"][:, 1] * N], 1)
        for t in f:
            a, b, c = at[t]
            x0, y0 = np.maximum(0, np.floor(np.minimum(np.minimum(a, b), c)).astype(int))
            x1, y1 = np.minimum(N, np.ceil(np.maximum(np.maximum(a, b), c)).astype(int) + 1)
            det = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
            if x1 <= x0 or y1 <= y0 or abs(det) < 1e-9:
                continue
            yy, xx = np.mgrid[y0:y1, x0:x1] + 0.5
            v = ((xx - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (yy - a[1])) / det
            w = ((b[0] - a[0]) * (yy - a[1]) - (xx - a[0]) * (b[1] - a[1])) / det
            k = (v >= -0.02) & (w >= -0.02) & (v + w <= 1.02)
            for to, of in ((self.p, m["pos"]), (self.n, m["nor"])):
                to[y0:y1, x0:x1][k] = (of[t[0]] + v[..., None] * (of[t[1]] - of[t[0]]) + w[..., None] * (of[t[2]] - of[t[0]]))[k]
            self.arm[y0:y1, x0:x1][k] = m["arm"][t].mean()
            self.on[y0:y1, x0:x1][k] = True
            self.cloth[y0:y1, x0:x1][k] = m["slot"][t[0]] != 0
            self.suit[y0:y1, x0:x1][k] = m["who"][t[0]] == 3
        both = spread(np.dstack([self.p, self.n, self.arm]).astype(np.float32), self.on, 12)
        self.p, self.n, self.arm = both[..., :3], both[..., 3:6], both[..., 6]


def grown(mask, by):
    """A mask, `by` pixels wider (below 0: narrower)."""
    im = Image.fromarray((mask * 255).astype(np.uint8))
    f = ImageFilter.MaxFilter if by > 0 else ImageFilter.MinFilter
    for _ in range(abs(by)):
        im = im.filter(f(3))
    return np.asarray(im) > 127


def soft(a, r):
    """A picture blurred, `r` pixels."""
    k = np.arange(-round(3 * r), round(3 * r) + 1)
    w = np.exp(-0.5 * (k / r) ** 2)
    for axis in (0, 1):
        a = sum(x * np.roll(a, i, axis) for i, x in zip(k, w / w.sum()))
    return a


def noise(P, per, seed):
    """Smooth noise in space, 0 to 1: the same on both sides of a seam of the picture."""
    g = np.random.default_rng(seed).random((32, 32, 32), np.float32)
    q = P / per
    i = np.floor(q).astype(int)
    f = q - i
    f = f * f * (3 - 2 * f)
    out = np.zeros(P.shape[:-1])
    for a in range(8):
        d = [(a >> k) & 1 for k in range(3)]
        w = np.prod([f[..., k] if d[k] else 1 - f[..., k] for k in range(3)], 0)
        out += w * g[(i[..., 0] + d[0]) % 32, (i[..., 1] + d[1]) % 32, (i[..., 2] + d[2]) % 32]
    return out


def rough_noise(P, per, seed, octaves=3):
    out, amp, tot = 0.0, 1.0, 0.0
    for o in range(octaves):
        out = out + amp * noise(P, per / 2**o, seed + o)
        tot += amp
        amp *= 0.55
    return out / tot


def dead(c, P, seed):
    """A living skin's picture gone grey, blotchy."""
    grey = lum(c)[..., None]
    return (c * 0.35 + grey * 0.65) * (0.74 + 0.46 * rough_noise(P, 0.09, seed))[..., None] * (0.88 + 0.24 * rough_noise(P, 0.018, seed + 9))[..., None]


def burnt(c, how, P, seed):
    """A sunburn that peels: `how` much sun a place had, 0 to 1. Pink on the dead's grey green, paler where the skin has come off,
    dry flakes along the edges of that."""
    a, b = rough_noise(P, 0.034, seed, 4), rough_noise(P, 0.012, seed + 5)
    how = np.clip(how * 1.25 - 0.45 * (1 - a), 0, 1)
    peel = 0.75 * a + 0.25 * b + 0.12 * (how - 0.6)
    off = smooth(0.56, 0.6, peel) * smooth(0.35, 0.6, how)
    rim = np.exp(-(((peel - 0.555) / 0.011) ** 2)) * smooth(0.35, 0.6, how)
    red, raw, dry = np.array([1.95, 0.88, 0.92]), np.array([1.62, 1.12, 1.1]), np.array([0.78, 0.74, 0.66])
    out = c * (1 + (red - 1) * how[..., None])
    out = out + (c * raw - out) * (off * 0.85)[..., None]
    return np.minimum(0.95, out + (dry - out) * (rim * 0.7)[..., None])


def skin(pack, asset, head):
    """MakeHuman's skin over its own colour (0.45 where it is that), linear, and how much of each place is hair."""
    c = lin(load(only(pack / "skins" / asset, "diffuse"), 2048))
    c[round(0.735 * 2048):, round(0.968 * 2048):] = c[round(0.4 * 2048), round(0.8 * 2048)]  # a web address in a corner no face uses
    r = SKIN_RECTS["head"][0]
    h = c[round((1 - r[3]) * 2048):round((1 - r[1]) * 2048), round(r[0] * 2048):round(r[2] * 2048)]
    y, x = h.shape[:2]
    ref = np.median(h[round(0.32 * y):round(0.68 * y), round(0.52 * x):round(0.8 * x)].reshape(-1, 3), 0)
    hair = np.zeros(c.shape[:2])
    if head:
        c, hair = hairiness(c, ref, 2048, asset.startswith("old_caucasian_male"))
    return c / ref * 0.45, hair


def crop(c, r, size=N):
    u0, v0, u1, v1 = r
    part = c[round((1 - v1) * 2048):round((1 - v0) * 2048), round(u0 * 2048):round(u1 * 2048)]
    return np.dstack([np.asarray(Image.fromarray(part[..., k].astype(np.float32), "F").resize((size, size), Image.LANCZOS)) for k in range(part.shape[2])])


def body(pack, asset, sheet, sun, seed):
    """A body's skin; under the swimwear there is none."""
    c, _ = skin(pack, asset, False)
    c = crop(c, BODY)
    under = sheet.cloth & ~grown(sheet.on & ~sheet.cloth, 5)
    P = sheet.p
    c = burnt(dead(c, P, seed), sun, P, seed + 40)
    out = np.dstack([spread(np.where(sheet.on[..., None], c, 0).astype(np.float32), sheet.on & ~under, 16), np.ones((N, N))])
    out[under | (~sheet.on & grown(sheet.cloth, 6)), :3] = BARE_NOT
    return out


def face(pack, asset, m, own, seed, own_eyes, neck, bald=0.0, nape=0.0, burn=1.0, ring=(1, 1, 1)):
    """A face as the villagers' stack has them (tools/crowd_maps.py): the head, the eyes, a brow and the lashes. `m`: a mesh with that
    face, for where on the head everything lies; `neck`: the mesh, the seed and the sun of the body it goes over into; `bald`: how much
    of the crown has no stubble but sunburn; `nape`: how much of that is shaved, for a bathing cap; `burn`: how much sun it had; `ring`:
    the colour round its eyes (tools/ward_maps.py)."""
    out = np.full((N, N, 4), 0.5, np.float32)
    out[..., 3] = 1
    c, hair = skin(pack, asset, True)
    c = np.dstack([c, 1 - 0.4 * hair])
    for key in ("head", "neck"):
        src, to = SKIN_RECTS[key]
        put(out, np.clip(crop(c, src), 0, 1), to[0], to[1], to[2] - to[0], to[3] - to[1])
    yy, xx = (np.mgrid[0:N, 0:N].astype(np.float32) + 0.5) / N
    sheet = Sheet(m, (own,), 0)
    (sx0, sy0, sx1, sy1), (tx0, ty0, tx1, ty1) = SKIN_RECTS["head"]
    skin_ = sheet.on & (xx > tx0) & (xx < tx1)
    eye = m["pos"][(m["own"] == own) & (m["slot"] == 15)]
    size = np.ptp(m["pos"][(m["own"] == own) & (m["slot"] == 0)][:, 1]) / 0.235
    P = (sheet.p - [0, eye[:, 1].mean(), eye[:, 2].max()]) / size  # from between the eyes, as large as life: x aside, y up, z ahead
    P = np.where(sheet.on[..., None], P, np.stack([xx, 1 - yy, 0 * xx], -1) * 0.42)
    n, x, y, z = sheet.n, np.abs(P[..., 0]), P[..., 1], P[..., 2]
    s = dead(out[..., :3], P, seed)
    near = lambda a, b, c, r: np.exp(-((x - a) ** 2 + (y - b) ** 2 + (z - c) ** 2) / (r * r))
    nose = z[skin_ & (x < 0.004)].max()
    sun = 1.05 * near(0, -0.032, nose, 0.024) + 0.9 * near(0.040, -0.028, -0.004, 0.024) + 0.75 * smooth(0.028, 0.05, y) * smooth(-0.1, -0.03, z) + 0.55 * near(0, -0.085, 0.0, 0.02)
    top = smooth(0.35, 0.8, n[..., 1]) * smooth(0.04, 0.07, y)
    sun = np.maximum(np.where(z < -0.05, 0.9 * smooth(0.2, 0.6, n[..., 1]) * (y < 0.05), sun), bald * top)  # the ears' tops too
    s = burnt(s, np.clip(sun, 0, 1) * burn * skin_, P, seed + 40) * np.where(skin_, 1.16, 1)[..., None]  # it hangs its head: that lies in the shade
    under, of, how = neck  # at its lower edge it is what the body is there
    under = sheet if under is m else Sheet(under, (own,), 0)
    high = under.p[..., 1]
    end = smooth(high[under.on & skin_].min() + 0.055, high[under.on & skin_].min() + 0.012, high) * skin_
    s += (burnt(dead(out[..., :3], under.p, of), how(under), under.p, of + 40) - s) * end[..., None]
    shaved = np.maximum(bald * top, nape * smooth(-0.025, -0.04, y) * smooth(-0.015, -0.04, z))
    out[..., 3] = np.where(skin_, 1 - (1 - out[..., 3]) * (1 - shaved), out[..., 3])
    for u, v in EYES_AT:
        x, y = tx0 + (u - sx0) / (sx1 - sx0) * (tx1 - tx0), ty0 + (v - sy0) / (sy1 - sy0) * (ty1 - ty0)
        s *= 1 - 0.5 * np.exp(-(((xx - x) / 0.034) ** 2 + ((1 - yy - y) / 0.05) ** 2))[..., None]
        s *= 1 - (1 - np.array(ring)) * np.exp(-(((xx - x - 0.006) / 0.040) ** 2 + ((1 - yy - y) / 0.058) ** 2) ** 2)[..., None]
    out[..., :3] = np.minimum(0.95, s)
    x, y, k = FACE_AT["eye"]
    e = eyes(lin(load(pack / "eyes/materials/bluegreen_eye.png", 512)))
    e[..., :3] = np.clip(lum(e[..., :3]), 0, None)[..., None] ** 0.75 * np.array(own_eyes)
    put(out, e, x, y, k, k)
    lash = load(only(pack / "eyelashes/eyelashes01", ".png"), 512, "RGBA")
    has = np.clip(hair_strands.lashes(pack / "eyelashes/eyelashes01/eyelashes01.obj", lash[..., 3], 512) * 1.25, 0, 1)
    brow = hair_strands.brows(pack / "eyebrows/eyebrow001/eyebrow001.obj", 512)
    for key, light, a in (("brow", *brow), ("lash", np.full((512, 512), 0.4, np.float32), has)):
        x, y, k = FACE_AT[key]
        put(out, np.dstack([light, light, light, a]), x, y, k, k)
    return out


def dotted(sheet, m, own, per, size, seed=2):
    """Round dots all over a cloth that lies on a body, evenly far apart whichever way it bends: 1 on a dot. They are set in space,
    each as far as can be from those already there, and then drawn to the middle of what lies nearest to it."""
    f = m["faces"][(m["own"][m["faces"][:, 0]] == own) & (m["slot"][m["faces"][:, 0]] != 0)]
    a, b, c = (m["pos"][f[:, i]] for i in range(3))
    area = np.linalg.norm(np.cross(b - a, c - a), axis=1) / 2
    rnd = np.random.default_rng(seed)
    t = rnd.choice(len(f), 40000, p=area / area.sum())
    u, v = rnd.random((2, len(t), 1))
    u, v = np.where(u + v > 1, 1 - u, u), np.where(u + v > 1, 1 - v, v)
    P = a[t] + (b[t] - a[t]) * u + (c[t] - a[t]) * v
    far = lambda A, B: (A * A).sum(1)[:, None] + (B * B).sum(1)[None] - 2 * A @ B.T
    at, near = [P[0]], ((P - P[0]) ** 2).sum(1)
    while near.max() > (per * 0.8) ** 2:
        at.append(P[near.argmax()])
        near = np.minimum(near, ((P - at[-1]) ** 2).sum(1))
    at = np.array(at)
    for _ in range(12):
        mine = far(P, at).argmin(1)
        many = np.bincount(mine, minlength=len(at))
        mean = np.stack([np.bincount(mine, P[:, k], len(at)) for k in range(3)], 1) / np.maximum(1, many)[:, None]
        at = P[far(mean, P).argmin(1)]
    out = np.zeros((N, N))
    on = np.argwhere(sheet.on & grown(sheet.cloth, 6))
    for q in range(0, len(on), 20000):
        i, j = on[q:q + 20000].T
        d = np.sqrt(np.maximum(0, far(sheet.p[i, j], at).min(1)))
        out[i, j] = 1 - smooth(size - 0.0008, size + 0.0008, d)
    return out


def down_an_arm(sheet, joints):
    """How far down its arm a place is: 0 at the shoulder, 1 at the elbow, 2 at the wrist; below 0 for what is no arm."""
    P, out = sheet.p, np.full((N, N), -1.0)
    for i in (0, 3):
        a, b, c = np.array(joints[i:i + 3])
        far = {}
        for p, q, at in ((a, b, 0), (b, c, 1)):
            t = ((P - p) @ (q - p)) / ((q - p) @ (q - p))
            far[at] = np.linalg.norm(P - p - np.clip(t, 0, 1)[..., None] * (q - p), axis=-1), at + (np.clip(t, 0, None) if at else np.clip(t, None, 1))
        t = np.where(far[0][0] <= far[1][0], far[0][1], far[1][1])
        out = np.where((np.sign(P[..., 0]) == np.sign(a[0])) & (sheet.arm > 0.5), t, out)
    return out


def areas(pic, per):
    """A picture's means over squares of `per` pixels; where a part of one is skin, only of that part."""
    w = np.where(np.abs(pic[..., :3] - np.array(BARE_NOT)).max(-1) < 0.02, 1e-4, 1.0)[..., None]
    mean = lambda a: a.reshape(N // per, per, N // per, per, -1).mean((1, 3))
    return mean(pic * w) / mean(w)


def looked_up(pic, uv):
    """What lies at those places of a small picture that repeats, between its squares."""
    n = len(pic)
    q = uv * n - 0.5
    i = np.floor(q).astype(int)
    f = (q - i)[:, :, None]
    at = lambda a, b: pic[(i[:, 1] + b) % n, (i[:, 0] + a) % n]
    return (at(0, 0) * (1 - f[:, 0]) + at(1, 0) * f[:, 0]) * (1 - f[:, 1]) + (at(0, 1) * (1 - f[:, 0]) + at(1, 1) * f[:, 0]) * f[:, 1]


def light_figures(path, col):
    """The colours of Low's figures, by the rules of the page (web/src/world/beach.ts, crowd.ts CROWD_COLOUR), in place of their places
    in the pictures: COLOR_0 the first look's, _SECOND the second's and behind it whose a point is (tools/beach_layout.py), 4 more if
    it is skin on the first look, 8 on the second."""
    sets = json.loads((ROOT / "web/src/world/beachSets.json").read_text(encoding="utf-8"))
    slots = sets["slots"]
    cells = {i: areas(col[i], 8 if i in (FACE_W, FACE_M) else 64 if i in (PRINT, TRUNKS) else 16) for i in range(OWN)}
    out = []
    for name, m in meshes(path).items():
        P, two, flag = m["pos"], [], m["who"].astype(int)
        for look, which in enumerate((0, 2)):
            own, slot = m["own"].copy(), m["slot"].copy()
            if look:
                suit = m["who"] == 3
                own[suit], slot[suit] = np.where(np.isin(own[suit], (SKIN_W, BIKINI)), SUIT, WET), 2
            pal = np.full((16, 3), 0.5)
            for i, key in enumerate(slots):
                c = lin(np.array([int({**sets["rest"], **sets["sets"][name.split("_")[1]][which]}[key][q:q + 2], 16) for q in (1, 3, 5)]) / 255.0)
                pal[i] = (c + (lum(c) - c) * (0.6 if i == 0 else 0.42 if i == 1 else 0.2)) * (0.92 if i == 0 else 0.72 if i == 1 else 0.84)
            skin = pal[0].copy()  # crowd.ts: what a real skin sends back
            how = max(lum(skin), 1e-3)
            skin[1] = max(skin[1], skin[0] * 0.545)
            skin[2] = max(skin[2], skin[1] * 0.64)
            skin *= 0.478 * how**0.6 / max(lum(skin), 1e-3)
            base = np.where((slot == 0)[:, None], skin, pal[slot])
            pic = np.full((len(P), 4), 0.5)
            for i in range(OWN):
                on = own == i
                pic[on] = looked_up(cells[i], m["uv"][on] * {PRINT: 2.787, TRUNKS: 9.15}.get(i, 1))
            print_ = np.where((own >= 0) & np.isin(slot, (2, 3)), pic[:, 3] * np.where(own == BIKINI, 0.2, 1), 0)[:, None]  # (dots too small to see here: the cloth's own colour, or it is pale)
            base = (base + (pal[6] - base) * print_) * pic[:, :3] * 2
            hairy = np.where((slot == 0) & np.isin(own, (FACE_W, FACE_M)), np.clip((1 - pic[:, 3]) * 2.5, 0, 1) * 0.9, 0)[:, None]
            base = base + (pal[1] * 0.7 - base) * hairy
            sand = (noise(P, 1 / 11, 7) - 0.5) * 0.95 - np.where(slot == 0, 0.3, np.where(slot == 1, 0.42, 0.38)) + 0.95 * (1 - smooth(0, 0.6, P[:, 1])) ** 2
            sand = (smooth(-0.29, 0.32, sand) * np.where((slot == 15) | (slot == 10) & (P[:, 1] > 0.2), 0, np.where(slot == 0, 0.8, 0.66)))[:, None]
            base = base + (np.array([0.46, 0.365, 0.25]) - base) * sand
            two.append(np.clip(base * (0.4 + 0.6 * m["sky"])[:, None], 0, 1))
            flag += np.where(slot == 0, 8 if look else 4, 0)
        out.append(light_figure(name, m, np.hstack([byte(two[0]), np.full((len(P), 1), 255, np.uint8)]), np.hstack([byte(two[1]), flag[:, None].astype(np.uint8)])))
    write_light(path, out, "tools/beach_maps.py")


def byte(a):
    return np.round(a * 255).astype(np.uint8)


def light_figure(name, m, first, second):
    """One of Low's figures with these colours on its points, ready for `write_light`."""
    P = m["pos"]
    nor = np.zeros((len(P), 4), np.int8)
    nor[:, :3] = np.round(m["nor"] * 127)
    parts = [("POSITION", 5126, "VEC3", P.astype("<f4")), ("NORMAL", 5120, "VEC4", nor), ("COLOR_0", 5121, "VEC4", first), ("_SECOND", 5121, "VEC4", second),
             ("JOINTS_0", 5121, "VEC4", m["joints"].astype(np.uint8)), ("WEIGHTS_0", 5121, "VEC4", m["weights"].astype(np.uint8))]
    raw = np.hstack([np.ascontiguousarray(a).view(np.uint8).reshape(len(P), -1) for *_, a in parts])
    _, one, to = np.unique(raw, axis=0, return_index=True, return_inverse=True)  # points that differed only in their places are one now
    idx = one[to.reshape(-1)][m["faces"].reshape(-1)]
    order = list(dict.fromkeys(idx.tolist()))
    now = np.zeros(len(P), int)
    now[order] = np.arange(len(order))
    return name, m["extras"], [(k, t, "VEC3" if k == "NORMAL" else w, a[order]) for k, t, w, a in parts], now[idx]


def write_light(path, out, tool):
    """The light figures' file."""
    j = dict(asset=dict(version="2.0", generator=tool), extensionsUsed=["KHR_mesh_quantization"], extensionsRequired=["KHR_mesh_quantization"], scene=0, scenes=[dict(nodes=list(range(len(out))))],
             nodes=[], meshes=[], accessors=[], bufferViews=[], buffers=[{}])
    buf = bytearray()

    def add(a, type_, wide, target, norm):
        buf.extend(b"\0" * (-len(buf) % 4))
        raw = np.ascontiguousarray(a).tobytes()
        j["bufferViews"].append(dict(buffer=0, byteOffset=len(buf), byteLength=len(raw), target=target, **(dict(byteStride=a.strides[0]) if target == 34962 else {})))
        buf.extend(raw)
        j["accessors"].append(dict(bufferView=len(j["bufferViews"]) - 1, componentType=type_, count=len(a), type=wide, **(dict(normalized=True) if norm else {}), **(dict(min=a.min(0).tolist(), max=a.max(0).tolist()) if type_ == 5126 else {})))
        return len(j["accessors"]) - 1
    for name, extras, parts, idx in out:
        at = {k: add(np.ascontiguousarray(a), t, w, 34962, k not in ("POSITION", "JOINTS_0")) for k, t, w, a in parts}
        j["meshes"].append(dict(name=name, primitives=[dict(attributes=at, indices=add(idx.astype("<u2").reshape(-1, 1), 5123, "SCALAR", 34963, False))]))
        j["nodes"].append(dict(name=name, mesh=len(j["meshes"]) - 1, extras=extras))
    buf.extend(b"\0" * (-len(buf) % 4))
    j["buffers"][0]["byteLength"] = len(buf)
    head = json.dumps(j, separators=(",", ":")).encode()
    head += b" " * (-len(head) % 4)
    path.write_bytes(struct.pack("<III", 0x46546C67, 2, 28 + len(head) + len(buf)) + struct.pack("<II", len(head), 0x4E4F534A) + head + struct.pack("<II", len(buf), 0x004E4942) + bytes(buf))
    print(f"{path.name} {path.stat().st_size / 1024:.0f} KB, " + ", ".join(f"{n} {len(i) // 3}" for n, _, _, i in out))


def drawn(per, seed, paint, n=N):
    """A cloth that repeats: `paint` draws on two sheets twice as fine (how light, and where the second colour is), all round at once."""
    big = 2 * n
    light, second = Image.new("F", (big, big), 0.5), Image.new("L", (big, big), 0)
    a, b = ImageDraw.Draw(light), ImageDraw.Draw(second)

    def shape(points, value=None, mask=None):
        q = np.asarray(points, float)
        for dx in (-big, 0, big):
            for dy in (-big, 0, big):
                r = [tuple(p) for p in q + (dx, dy)]
                if max(p[0] for p in r) < 0 or min(p[0] for p in r) > big or max(p[1] for p in r) < 0 or min(p[1] for p in r) > big:
                    continue
                if value is not None:
                    a.polygon(r, fill=float(value))
                if mask is not None:
                    b.polygon(r, fill=int(mask * 255))
    paint(shape, big, np.random.default_rng(seed))
    down = lambda im: np.asarray(im.convert("F").resize((n, n), Image.LANCZOS), np.float32)
    return np.clip(down(light), 0, 1), np.clip(down(second) / 255, 0, 1)


def oval(c, long, wide, turn, many=22, point=0.0):
    """A leaf or a petal: from its foot `c`, so long and wide, turned; `point`: how pointed its end is."""
    t = np.linspace(0, 1, many)
    w = np.sin(np.pi * t ** (1 - 0.35 * point)) ** (0.8 + 0.5 * point) * wide / 2
    x, y = np.concatenate([t * long, t[::-1] * long]), np.concatenate([w, -w[::-1]])
    a, b = np.cos(turn), np.sin(turn)
    return np.stack([c[0] + x * a - y * b, c[1] + x * b + y * a], 1)


def holiday(shape, big, rnd):
    """The holiday shirt's: palm leaves, lighter and darker than the ground, and hibiscus flowers in the second colour."""
    spots = [(0.17, 0.2), (0.62, 0.1), (0.4, 0.47), (0.86, 0.4), (0.12, 0.7), (0.6, 0.78), (0.9, 0.86)]
    for k in range(17):  # leaves: a rib with fingers on both sides
        c, turn, long = rnd.random(2) * big, rnd.random() * 6.28, big * rnd.uniform(0.17, 0.27)
        tone = rnd.choice((0.27, 0.34, 0.72))
        rib = np.array([c + np.array([np.cos(turn), np.sin(turn)]) * long * t + np.array([-np.sin(turn), np.cos(turn)]) * long * 0.12 * t * t for t in np.linspace(0, 1, 12)])
        for n, p in enumerate(rib[1:-1]):
            for g in (1, -1):
                shape(oval(p, long * (0.42 - 0.24 * n / 10), long * 0.055, turn + g * (1.0 - 0.055 * n), 9, 1), tone * rnd.uniform(0.94, 1.06), 0)
        shape(oval(c, long * 1.05, long * 0.03, turn + 0.05, 9), tone * 0.85, 0)
    for x, y in spots:
        c, turn, r = np.array((x, y)) * big, rnd.random() * 6.28, big * rnd.uniform(0.06, 0.078)
        for n in range(5):
            a = turn + n * 2 * np.pi / 5
            shape(oval(c, r * 1.25, r * 1.02, a), 0.3, 1)
            shape(oval(c, r * 1.2, r * 0.94, a), 0.53, 1)
            for q in (-0.28, 0, 0.28):
                shape(oval(c, r * 0.95, r * 0.07, a + q, 8), 0.42, 1)
        shape(oval(c - r * 0.18, r * 0.36, r * 0.36, 0.78), 0.2, 1)
        a = turn + 0.4
        shape(oval(c, r * 1.05, r * 0.09, a, 8), 0.62, 0.1)
        for n in range(5):
            shape(oval(c + np.array([np.cos(a), np.sin(a)]) * r * (0.7 + 0.08 * n) + rnd.normal(0, r * 0.05, 2), r * 0.1, r * 0.1, 0, 8), 0.8, 0.2)


def pineapples(shape, big, rnd):
    """The trunks': pineapples in rows, in the second colour, their crowns in a darker ground."""
    for i in range(4):
        for j in range(4):
            c = np.array(((i + 0.5 * (j % 2) + 0.28) / 4, (j + 0.55) / 4)) * big
            turn, s = rnd.uniform(-0.25, 0.25), big * 0.052
            to = lambda p: c + np.array([[np.cos(turn), -np.sin(turn)], [np.sin(turn), np.cos(turn)]]) @ np.asarray(p, float) * s
            for k in range(7):
                a = -np.pi / 2 + (k - 3) * 0.36
                shape(oval(to((0, -0.95)), s * (1.25 - 0.09 * abs(k - 3)), s * 0.3, a + turn, 9, 1), 0.24 if k % 2 else 0.33, 0)
            body = np.array([to((0.74 * np.cos(t), 1.04 * np.sin(t))) for t in np.linspace(0, 6.28, 26)])
            shape(body, 0.52, 1)
            for q in np.linspace(-1.2, 1.2, 6):  # its diamonds
                for g in (1, -1):
                    line = [np.array((q + g * t, t)) for t in np.linspace(-1.1, 1.1, 24)]
                    line = [p for p in line if (p[0] / 0.7) ** 2 + (p[1] / 1.0) ** 2 < 1]
                    if len(line) > 2:
                        a, b = np.array(line[0]), np.array(line[-1])
                        w = np.array([-(b - a)[1], (b - a)[0]])
                        w = w / np.linalg.norm(w) * 0.035
                        shape([to(a + w), to(b + w), to(b - w), to(a - w)], 0.33, 1)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--pack", default=str(ROOT / "tools/.bin/mpfb_pack/data"))
    ap.add_argument("--models", default=str(ROOT / "web/public/models"))
    ap.add_argument("--keep", default="", help="leave the pictures here as PNG")
    a = ap.parse_args()
    pack, models = Path(a.pack), Path(a.models)
    low = models / "crowd_beach_low.glb"
    if b"_SECOND" in low.read_bytes()[:200000]:
        sys.exit(f"{low} has its colours already: run tools/crowd_beach.py first")
    all_ = meshes(models / "crowd_beach.glb")
    col = np.full((OWN, N, N, 4), 0.5, np.float32)
    col[..., 3] = 1
    weave = lambda P, seed: 0.5 * (0.94 + 0.12 * rough_noise(P, 0.05, seed))
    if "zombie_overall" in all_:
        s = Sheet(all_["zombie_overall"], (SKIN_W, BIKINI))
        m = all_["zombie_overall"]
        sun = lambda s: np.clip(s.n[..., 1] * 0.6 + 0.35 * s.n[..., 2] + 0.35, 0, 1)
        col[SKIN_W] = body(pack, "middleage_caucasian_female", s, sun(s), 3)
        col[BIKINI] = np.dstack([weave(s.p, 21)] * 3 + [dotted(s, m, BIKINI, 0.027, 0.0066)])
        z = s.p[..., 1]
        side = smooth(0.082, 0.085, np.abs(s.p[..., 0]) + 0.05 * np.abs(z - 0.95) ** 1.5)
        col[SUIT] = np.dstack([weave(s.p, 21)] * 3 + [side])
        col[FACE_W] = face(pack, "middleage_caucasian_female", m, FACE_W, 5, (0.98, 0.95, 0.78), (m, 3, sun), nape=1.0)
    if "zombie_shirt" in all_:
        m = all_["zombie_shirt"]
        s = Sheet(m, (SKIN_M, WET))
        joints = m["extras"]["joints"]
        hip, knee, ankle, shoulder = (joints[i][1] for i in (6, 7, 8, 0))

        def tanned(s):
            """What a T-shirt, shorts and socks have kept white all summer, and what not."""
            x, y, t = np.abs(s.p[..., 0]), s.p[..., 1] + 0.012 * (rough_noise(s.p, 0.05, 60) - 0.5), down_an_arm(s, joints)
            sun = np.where(t > 0, smooth(0.52, 0.56, t), smooth(shoulder + 0.045, shoulder + 0.055, y + 0.25 * np.maximum(0, 0.06 - x)))
            sun = np.where((s.p[..., 1] < hip - 0.1) & (t < 0), smooth(knee + 0.05, knee + 0.035, y) * smooth(ankle + 0.12, ankle + 0.135, y) * 0.85, sun)
            return sun * (0.62 + 0.38 * np.clip(s.n[..., 1] + 0.5 * s.n[..., 2], 0, 1))
        col[SKIN_M] = body(pack, "middleage_caucasian_male", s, tanned(s), 31)
        P, x, y, t = s.p, np.abs(s.p[..., 0]), s.p[..., 1], down_an_arm(s, joints)
        leg = (y < hip - 0.1) & (t < 0)
        # The wetsuit: panels at the sides and along the arms and legs, seams, pads on the knees, the zip in the back.
        n = s.n
        arm = t > 0
        panel = np.where(arm, smooth(0.60, 0.64, np.abs(n[..., 0]) + 0.2 * n[..., 1]), np.where(leg, smooth(0.74, 0.77, np.abs(n[..., 0]) * np.sign(n[..., 0] * P[..., 0])), smooth(0.80, 0.83, np.abs(n[..., 0]))))
        panel = smooth(0.4, 0.6, soft(panel, 3))
        seam = np.clip(np.hypot(*np.gradient(soft(panel, 1.5))) * 9, 0, 1)
        pad = leg * smooth(0.085, 0.078, np.hypot(y - knee, (x - joints[7][0]) * 1.25)) * (n[..., 2] > 0.1)
        ribs = 0.5 + 0.5 * np.sin(y * 2 * np.pi / 0.012)
        shade_ = 0.5 * (0.96 + 0.08 * rough_noise(P, 0.02, 71)) * (1 - 0.35 * seam) * (1 - pad * (0.45 - 0.25 * ribs))
        zip_ = (np.abs(P[..., 0]) < 0.0045) & (P[..., 2] < 0) & (y > hip + 0.12) & ~arm
        shade_ = np.where(zip_, 0.5 * (1.1 + 0.6 * (np.sin(y * 2 * np.pi / 0.006) > 0)), shade_)
        col[WET] = np.dstack([shade_] * 3 + [np.where(zip_, 0.6, panel * (1 - pad))])
        col[FACE_M] = face(pack, "middleage_caucasian_male", all_.get("zombie_farmer", m), FACE_M, 35, (0.9, 0.93, 0.85), (m, 31, tanned), bald=0.9)
    for own, paint, seed in ((PRINT, holiday, 4), (TRUNKS, pineapples, 9)):
        light, second = drawn(0, seed, paint)
        col[own] = np.dstack([light] * 3 + [second])
    out = models / "crowd"
    out.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="beach-") as t:
        files = []
        for i in range(OWN):
            im = Image.fromarray(np.round(np.dstack([srgb(col[i, ..., :3]), np.clip(col[i, ..., 3], 0, 1)]) * 255).astype(np.uint8), "RGBA")
            im.save(Path(t) / f"beach{i:02d}.png", compress_level=1)
            if a.keep:
                Path(a.keep).mkdir(parents=True, exist_ok=True)
                im.save(Path(a.keep) / f"beach{i:02d}.png")
            files += ["-file", f"beach{i:02d}.png"]
        run = subprocess.run(["node", "--no-warnings", str(RUNNER), str(fetch_encoder()), t, "-etc1s", "-quality", "170", "-ktx2", "-mipmap", "-tex_type", "2darray", *files, "-output_file", "beach.ktx2"], capture_output=True, text=True, stdin=subprocess.DEVNULL)
        if run.returncode or not (Path(t) / "beach.ktx2").exists():
            sys.exit(f"basisu failed\n{run.stdout[-2500:]}\n{run.stderr[-1500:]}")
        (out / "beach.ktx2").write_bytes((Path(t) / "beach.ktx2").read_bytes())
    print(f"beach.ktx2 {(out / 'beach.ktx2').stat().st_size / 1024:.0f} KB")
    light_figures(low, col)


if __name__ == "__main__":
    main()
