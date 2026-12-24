"""The pictures of the villagers seen close by (tools/crowd.py makes their meshes), in web/public/models/crowd/.

    tools/.venv/Scripts/python.exe tools/crowd_maps.py [--pack tools/.bin/mpfb_pack/data] [--size 1024] [--keep <folder>]

From the MakeHuman system assets (CC0; `makehuman_system_assets_cc0.zip`, unpacked, not in the repository), laid out as
tools/crowd_layout.py says, as two texture arrays compressed for the graphics chip (KTX2, Basis Universal):
`colour.ktx2` (21 pictures) and `normal.ktx2` (the first 10).

A villager's colours are its own (the palette), so a picture holds how much lighter or darker, and for skin how much
redder, each point is than its garment's (or the skin's) own middle: half of that, so that twice as light still fits.
What keeps its own colour (eyes, a tie) is there as it is. Alpha: the hair's, the brows' and the lashes' edges.
MakeHuman's emblem and stripes on the jumper are taken out, and it is knitted.
"""
import argparse
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

sys.path.insert(0, str(Path(__file__).resolve().parent))
from crowd_layout import CLOTH, DEAD, DIRT, FACE_AT, FIXED, HAIR_AT, KIT_AT, KNIT, LAYERS, NORMALS, PATCH, SHOE_AT, SKIN_LAYER, SKIN_RECTS, SKINS, STRANDS, TOP  # noqa: E402
import hair_strands  # noqa: E402
from ktx2 import RUNNER, fetch_encoder  # noqa: E402

EYES_AT = ((0.837, 0.5225), (0.837, 0.453))  # the eyes in MakeHuman's skin picture (u, v)
# Its left brow's middle line there, from the nose out (the right one is its mirror about MIDDLE_V), and the hairline from the
# forehead's middle round an ear to the nape (v from that middle, u), where tools/hair_cards.py has it.
EYE_MIDDLES = ((0.293, 0.297), (0.706, 0.7))  # the pupils in MakeHuman's picture of the eyes
MIDDLE_V = 0.4832
BROW_AT = ((0.8285, 0.4961), (0.8268, 0.5034), (0.8247, 0.5097), (0.8242, 0.5165), (0.8248, 0.5233), (0.8274, 0.5354), (0.8312, 0.5480))
SCALP_AT = ((0.0, 0.767), (0.04, 0.773), (0.06, 0.78), (0.08, 0.798), (0.10, 0.83), (0.12, 0.838), (0.16, 0.839), (0.18, 0.855), (0.20, 0.876), (0.22, 0.892), (0.36, 0.888))
# Makers' marks on MakeHuman's shoes: where (left, top, right, bottom of the picture) and how dark to how light they are.
MARKS = {
    "shoes05": ((0.205, 0.545, 0.392, 0.72, 0, 0.42), (0.585, 0.545, 0.79, 0.70, 0, 0.42), (0.265, 0.155, 0.325, 0.215, 0, 1)),
    "shoes06": ((0.462, 0.798, 0.52, 0.824, 0.0, 1), (0.45, 0.385, 0.565, 0.455, 0, 1)),
}
ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "web/public/models/crowd"


def lin(c):
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def srgb(c):
    c = np.clip(c, 0, 1)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)


def lum(c):
    return c[..., 0] * 0.2126 + c[..., 1] * 0.7152 + c[..., 2] * 0.0722


def load(path, size, mode="RGB"):
    im = Image.open(path)
    if mode == "RGB" and im.mode == "RGBA":
        im = im.convert("RGBA").split()
        im = Image.merge("RGB", im[:3])
    return np.asarray(im.convert(mode).resize((size, size), Image.LANCZOS), np.float32) / 255


def only(folder, word):
    got = sorted(p for p in folder.glob("*.png") if word in p.name)
    return got[0] if got else None


def used(obj, size):
    """Which pixels of its picture an asset uses (its faces drawn in it)."""
    vt, im = [], Image.new("L", (size, size))
    d = ImageDraw.Draw(im)
    for line in open(obj, encoding="utf-8"):
        if line.startswith("vt "):
            u, v = line.split()[1:3]
            vt.append((float(u) * size, (1 - float(v)) * size))
        elif line.startswith("f "):
            d.polygon([vt[int(c.split("/")[1]) - 1] for c in line.split()[1:]], fill=255, outline=255)
    return np.asarray(im) > 0


def spread(a, mask, n=14):
    """The colours at an island's edge carried outward, so that a smaller copy of the picture doesn't mix in the ground."""
    a, m = a.copy(), mask.copy()
    for _ in range(n):
        tot, cnt = np.zeros_like(a), np.zeros(m.shape, np.float32)
        for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)):
            s = np.roll(m, (dy, dx), (0, 1))
            tot += np.roll(a, (dy, dx), (0, 1)) * s[..., None]
            cnt += s
        new = ~m & (cnt > 0)
        a[new] = tot[new] / cnt[new][:, None]
        m |= new
    rest = a[mask].mean(0) if mask.any() else 0
    a[~m] = rest
    return a


def to_normal(h, k):
    """A height (in pixels) as a normal map, u to the right and v up."""
    gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * 0.5 * k
    gy = (np.roll(h, 1, 0) - np.roll(h, -1, 0)) * 0.5 * k  # up the picture
    n = np.dstack([-gx, -gy, np.ones_like(h)])
    return n / np.linalg.norm(n, axis=-1, keepdims=True)


def knitting(size, across, up):
    """Stocking stitch: columns of V's. Its height, 0 to 1."""
    y, x = np.mgrid[0:size, 0:size].astype(np.float32) + 0.5
    u, v = x / size * across, y / size * up
    f = u % 1
    left = f < 0.5
    s = np.where(left, f * 2, 2 - f * 2)  # 0 at a column's side, 1 in its middle
    w = (v + 0.75 * s) % 1  # the strands lean down to the middle
    strand = np.sqrt(np.clip(1 - ((w - 0.5) / 0.52) ** 2, 0, 1)) * np.sqrt(np.clip(1 - ((s - 0.5) / 0.56) ** 2, 0, 1))
    twist = 0.06 * np.sin((w * 3 + s * 2) * 2 * np.pi)
    return np.clip(strand + twist * strand, 0, 1)


def cloud(size, cells, octaves, seed=7):
    """Repeating smooth noise, 0 to 1."""
    rnd = np.random.default_rng(seed + cells)
    out, amp, tot = np.zeros((size, size), np.float32), 1.0, 0.0
    for o in range(octaves):
        n = cells * 2**o
        g = rnd.random((n, n), np.float32)
        p = np.arange(size) / size * n
        i, f = np.floor(p).astype(int), (p % 1).astype(np.float32)
        f = f * f * (3 - 2 * f)
        a = g[np.ix_(i, i)] * (1 - f)[None] + g[np.ix_(i, (i + 1) % n)] * f[None]
        b = g[np.ix_((i + 1) % n, i)] * (1 - f)[None] + g[np.ix_((i + 1) % n, (i + 1) % n)] * f[None]
        out += amp * (a * (1 - f)[:, None] + b * f[:, None])
        tot += amp
        amp *= 0.55
    out /= tot
    lo, hi = np.percentile(out, (1, 99))
    return np.clip((out - lo) / (hi - lo), 0, 1)


def unbranded(c, name):
    """A shoe's picture without its maker's marks (no brands in the game): the marks filled in from what lies round them."""
    n = c.shape[0]
    yy, xx = (np.mgrid[0:n, 0:n] + 0.5) / n
    L, mark = c.mean(-1), np.zeros((n, n), bool)
    for x0, y0, x1, y1, lo, hi in MARKS.get(name, ()):
        mark |= (xx > x0) & (xx < x1) & (yy > y0) & (yy < y1) & (L >= lo) & (L <= hi)
    if not mark.any():
        return c
    mark = np.asarray(Image.fromarray((mark * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(7))) > 0
    a = spread(c, ~mark, n // 8)
    soft = np.dstack([np.asarray(Image.fromarray((a[..., i] * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(n / 170)), np.float32) / 255 for i in range(3)])
    grain = np.random.default_rng(5).normal(0, 0.02, (n, n, 1))
    return np.where(mark[..., None], np.clip(soft + grain, 0, 1), c)


def put(a, part, x, y, w, h):
    """`part` into the square picture `a` at (x, y up) with its size, as fractions."""
    n = a.shape[0]
    x0, x1, y0, y1 = round(x * n), round((x + w) * n), round((1 - y - h) * n), round((1 - y) * n)
    chans = [np.asarray(Image.fromarray(part[..., i].astype(np.float32), "F").resize((x1 - x0, y1 - y0), Image.LANCZOS)) for i in range(part.shape[2])]
    a[y0:y1, x0:x1] = np.dstack(chans)


def hairiness(c, ref, n):
    """Where hair grows on MakeHuman's skin (its picture `c`, `n` across, linear): the shaved scalp's stubble, and a shade under
    the brows. That skin without it, and how much of each point is hair, 0 to 1: the page gives it the hair's own colour."""
    yy, xx = np.mgrid[0:n, 0:n].astype(np.float32)
    u, v = (xx + 0.5) / n, 1 - (yy + 0.5) / n
    off = np.abs(v - MIDDLE_V)
    edge = np.interp(off, *zip(*SCALP_AT))
    scalp = np.clip((edge + 0.004 - u) / 0.018, 0, 1) * (u > 0.63) * (off < 0.345)
    scalp = scalp * scalp * (3 - 2 * scalp)
    dark = np.clip((1.0 - lum(c) / lum(ref)) * 1.7, 0, 1)
    hair = scalp * np.clip(0.5 + dark, 0, 1)
    bare = ref * np.array([1.0, 0.97, 0.94]) * (0.96 + 0.1 * np.clip(lum(c) / lum(ref) - 0.6, 0, 0.6))[..., None]
    line = np.array(BROW_AT)
    a, b = line[:-1], line[1:]
    p = np.dstack([u, MIDDLE_V + off])[..., None, :]
    t = np.clip(((p - a) * (b - a)).sum(-1) / ((b - a) ** 2).sum(-1), 0, 1)
    d = np.linalg.norm(a + (b - a) * t[..., None] - p, axis=-1)
    along = (np.take_along_axis(t, d.argmin(-1)[..., None], -1)[..., 0] + d.argmin(-1)) / len(a)
    wide = np.interp(along, (0, 0.3, 1), (0.0036, 0.0032, 0.0017))
    brow = 0.5 * np.exp(-((d.min(-1) / wide) ** 2)) * np.interp(along, (0, 0.18, 0.8, 1), (0.35, 1, 0.9, 0.5)) * (u > 0.63)
    return c + (bare - c) * scalp[..., None], np.clip(np.maximum(hair, brow), 0, 1)


def eyes(c):
    """MakeHuman's picture of two eyeballs (linear). The irises a little smaller and with their dark ring, as in life. In the
    alpha how much light the lids and the lashes let through to each point, 0.6 for none to 1 for all of it: without that
    shade the white of an eye glowed in a dim room."""
    n = c.shape[0]
    yy, xx = np.mgrid[0:n, 0:n].astype(np.float32)
    u, v, seen = (xx + 0.5) / n, 1 - (yy + 0.5) / n, np.ones((n, n), np.float32)
    for cu, cv in EYE_MIDDLES:
        x, y = u - cu, v - cv  # outward, up
        r = np.hypot(x, y)
        ball = r < 0.285
        k = np.interp(r, (0, 0.094, 0.15, 1), (0.111 / 0.094, 0.111 / 0.094, 1, 1))  # from where in the old picture
        sx, sy = (cu + x * k) * n - 0.5, (1 - (cv + y * k)) * n - 0.5
        i, j = np.clip(np.floor(sx).astype(int), 0, n - 2), np.clip(np.floor(sy).astype(int), 0, n - 2)
        f, g = (sx - i)[..., None], (sy - j)[..., None]
        moved = (c[j, i] * (1 - f) + c[j, i + 1] * f) * (1 - g) + (c[j + 1, i] * (1 - f) + c[j + 1, i + 1] * f) * g
        moved = moved * (1 - 0.6 * np.exp(-(((r - 0.092) / 0.009) ** 2)))[..., None]
        c = np.where((r < 0.2)[..., None], moved, c)
        up = np.clip((0.085 - y) / 0.115, 0, 1)
        side = np.clip((0.215 - np.abs(x)) / 0.12, 0, 1)
        low = np.clip((y + 0.15) / 0.07, 0, 1)
        s = (0.16 + 0.84 * up * up * (3 - 2 * up)) * (0.35 + 0.65 * side * side * (3 - 2 * side)) * (0.6 + 0.4 * low)
        seen = np.where(ball, s, seen)
    return np.dstack([c, 0.6 + 0.4 * seen])


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--pack", default=str(ROOT / "tools/.bin/mpfb_pack/data"))
    ap.add_argument("--size", type=int, default=1024)
    ap.add_argument("--keep", default="", help="leave the pictures here as PNG")
    ap.add_argument("--only", choices=("colour", "normal"), help="write one of the two (they can be made side by side)")
    a = ap.parse_args()
    N, pack = a.size, Path(a.pack)
    col = np.full((LAYERS, N, N, 4), 0.5, np.float32)  # linear; alpha
    col[..., 3] = 1
    nor = np.zeros((NORMALS, N, N, 3), np.float32)
    nor[..., 2] = 1
    yy, xx = (np.mgrid[0:N, 0:N].astype(np.float32) + 0.5) / N
    stitch = knitting(N, 12, 16)
    fine = knitting(N, 150, 190)

    for name, (layer, asset, rule) in CLOTH.items():
        d = pack / "clothes" / asset
        c = load(only(d, "diffuse"), N)
        if name == "jumper":
            # The emblem on the front: the back's cloth in its place. The orange stripes: the cloth beside them.
            back = np.roll(c, round(0.392 * N), 1)
            r = np.hypot(xx - 0.558, yy - 0.168)
            k = np.clip((0.082 - r) / 0.012, 0, 1)[..., None]
            c = c * (1 - k) + back * k
            for _ in range(12):
                odd = (c[..., 0] > c[..., 2] * 0.62) & (rule(xx, yy, c) == TOP)
                odd = np.asarray(Image.fromarray((odd * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(5))) > 0
                c = np.where(odd[..., None], np.roll(c, 9, 1), c)
        soft = np.dstack([np.asarray(Image.fromarray((c[..., i] * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(N / 100)), np.float32) / 255 for i in range(3)])
        slot = rule(xx, yy, c if name == "suit" else soft)
        mask = used(d / f"{asset}.obj", N)
        ao = only(d, "_ao")
        light = lin(c) * (0.35 + 0.65 * load(ao, N, "L")[..., None] if ao else 1)
        L = lum(light)
        out = light.copy()
        for s in np.unique(slot):
            m = (slot == s) & mask
            if s == -1 or not m.any() or (s == FIXED and name != "jacket"):
                continue
            rel = np.clip(L[slot == s] / L[m].mean(), 0, 4)
            if s == FIXED:  # the shirt under the jacket: off-white with soft grey stripes, whatever the jacket's colour
                out[slot == s] = (0.36 * rel[:, None] ** 0.4) * np.array([1.0, 0.97, 0.9])
                continue
            # The two-tone shirts' stripes are softened: any colour of the palette goes with them then.
            out[slot == s] = (rel ** (0.35 if name in ("stripes", "skirt") and s == TOP else 0.8) * 0.5)[:, None]
        nm = only(d, "normal")
        n = load(nm, N) * 2 - 1 if nm else to_normal(L / max(1e-4, L[mask].mean()), 0.5)
        if name == "jumper":
            wool = (slot == TOP) & mask
            out[wool] *= (0.74 + 0.4 * fine[wool])[:, None]
            f = to_normal(fine, 1.6)
            n = np.where(wool[..., None], np.dstack([n[..., 0] + f[..., 0], n[..., 1] + f[..., 1], n[..., 2]]), n)
        col[layer, ..., :3] = spread(out, mask)
        n = spread(n, mask)
        nor[layer] = n / np.maximum(1e-4, np.linalg.norm(n, axis=-1, keepdims=True))
        print(name, "used %.0f %%" % (100 * mask.mean()), {int(s): round(float(((slot == s) & mask).mean()), 3) for s in np.unique(slot)})

    for name, (layer, x, y, s) in SHOE_AT.items():
        d = pack / "clothes" / name
        c = lin(unbranded(load(only(d, "diffuse"), N), name))
        mask = used(d / f"{name}.obj", N)
        L = lum(c)
        out = spread(np.repeat((np.clip(L / L[mask].mean(), 0, 4) ** 0.8 * 0.5)[..., None], 3, 2), mask)
        nm = only(d, "normal")
        n = spread(load(nm, N) * 2 - 1 if nm else to_normal(np.clip(L / L[mask].mean(), 0, 3), 0.8), mask)
        put(col[layer, ..., :3], out, x, y, s, s)
        put(nor[layer], n / np.maximum(1e-4, np.linalg.norm(n, axis=-1, keepdims=True)), x, y, s, s)

    # The kit: a plain cloth's folds and shadows only (no emblem, no denim), in a fine mesh weave; the shorts' folds are drawn.
    layer, x, y, s, asset = KIT_AT
    d = pack / "clothes" / asset
    mask, legs = used(d / f"{asset}.obj", N), yy > 0.43
    light = 0.35 + 0.65 * load(only(d, "_ao"), N, "L")
    folds = cloud(N, 6, 3, 11)
    light = np.where(legs, light * (0.9 + 0.16 * folds), light)
    for part in (legs, ~legs):
        light = np.where(part, light / light[part & mask].mean(), light)
    weave = 0.5 + 0.5 * np.sin(xx * 2 * np.pi * 170) * np.sin(yy * 2 * np.pi * 170)
    out = np.repeat((np.clip(light, 0, 2) ** 0.8 * 0.5 * (0.97 + 0.05 * weave))[..., None], 3, 2)
    n = np.where(legs[..., None], to_normal(folds, N / 60), load(only(d, "normal"), N) * 2 - 1)
    n = spread(n, mask)
    put(col[layer, ..., :3], spread(out, mask), x, y, s, s)
    put(nor[layer], n / np.maximum(1e-4, np.linalg.norm(n, axis=-1, keepdims=True)), x, y, s, s)

    col[KNIT, ..., :3] = ((0.55 + 0.62 * stitch) * 0.5)[..., None]
    nor[KNIT] = to_normal(stitch, 14)

    lash = load(only(pack / "eyelashes/eyelashes01", ".png"), 512, "RGBA")
    lash[..., 3] = np.clip(hair_strands.lashes(pack / "eyelashes/eyelashes01/eyelashes01.obj", lash[..., 3], 512) * 1.25, 0, 1)
    eye = eyes(lin(load(pack / "eyes/materials/bluegreen_eye.png", 512)))
    brow = hair_strands.brows(pack / "eyebrows/eyebrow001/eyebrow001.obj", 512)  # tools/crowd.py BROW
    for name, asset in SKINS.items():
        layer = SKIN_LAYER[name]
        c = lin(load(only(pack / "skins" / asset, "diffuse"), 2048))

        def crop(r):
            return c[round((1 - r[3]) * 2048):round((1 - r[1]) * 2048), round(r[0] * 2048):round(r[2] * 2048)]

        # MakeHuman's web address, in a corner no face uses: plain skin over it.
        c[round(0.735 * 2048):, round(0.968 * 2048):] = c[round(0.4 * 2048), round(0.8 * 2048)]
        head = crop(SKIN_RECTS["head"][0])
        h, w = head.shape[:2]
        ref = np.median(head[round(0.32 * h):round(0.68 * h), round(0.52 * w):round(0.8 * w)].reshape(-1, 3), 0)  # the face's own colour: the palette's skin
        c, hair = hairiness(c, ref, 2048)
        c = np.dstack([c / ref * 0.45, 1 - 0.4 * hair])  # in the alpha, 1 for none to 0.6: over the 0.42 where the page cuts
        for src, to in SKIN_RECTS.values():
            put(col[layer], np.clip(crop(src), 0, 1), to[0], to[1], to[2] - to[0], to[3] - to[1])
        n = N
        col[layer, round((1 - PATCH[3]) * n):round((1 - PATCH[1]) * n), round(PATCH[0] * n):round(PATCH[2] * n), :3] = 0.48
        x, y, s = FACE_AT["eye"]
        put(col[layer], eye, x, y, s, s)
        for key, light, has in (("brow", *brow), ("lash", np.full((512, 512), 0.4, np.float32), lash[..., 3])):
            x, y, s = FACE_AT[key]
            put(col[layer], np.dstack([light, light, light, has]), x, y, s, s)

    # The zombies' skin: the old man's, nearly without its red, blotchy, dark round the eyes; its irises pale. No wounds.
    blot, fine_ = cloud(N, 5, 3), cloud(N, 23, 4)
    d = col[SKIN_LAYER["old_m"]].copy()
    grey = lum(d[..., :3])[..., None]
    skin = (d[..., :3] * 0.35 + grey * 0.65) * (0.72 + 0.5 * blot[..., None]) * (0.86 + 0.28 * fine_[..., None])
    (sx0, sy0, sx1, sy1), (tx0, ty0, tx1, ty1) = SKIN_RECTS["head"]
    for u, v in EYES_AT:
        x, y = tx0 + (u - sx0) / (sx1 - sx0) * (tx1 - tx0), ty0 + (v - sy0) / (sy1 - sy0) * (ty1 - ty0)
        r2 = ((xx - x) / 0.034) ** 2 + ((1 - yy - y) / 0.05) ** 2
        skin *= 1 - 0.62 * np.exp(-r2)[..., None]
    x, y, s = FACE_AT["eye"]
    box = (xx > x) & (xx < x + s) & (1 - yy > y) & (1 - yy < y + s)
    pale = grey[..., 0] ** 0.75
    skin[box] = (pale[..., None] * np.array([0.98, 0.95, 0.78]))[box]
    for key in ("brow", "lash"):
        x, y, s = FACE_AT[key]
        box = (xx > x) & (xx < x + s) & (1 - yy > y) & (1 - yy < y + s)
        skin[box] = d[box][:, :3]
    col[DEAD, ..., :3], col[DEAD, ..., 3] = skin, d[..., 3]
    col[DIRT, ..., :3] = np.clip(0.55 * cloud(N, 4, 5) + 0.45 * cloud(N, 11, 4), 0, 1)[..., None]

    for name, (layer, x, y, s) in HAIR_AT.items():
        d = pack / "hair" / name
        p = load(only(d, "diffuse"), N, "RGBA")
        near = Image.fromarray((used(d / f"{name}.obj", N) * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(9))
        p[..., 3] *= np.asarray(near) > 0  # only what the hair uses: the maker's web address goes
        L, m = lum(lin(p[..., :3])), p[..., 3] > 0.5
        v = spread(np.repeat((np.clip(L / L[m].mean(), 0, 6) ** 0.95 * 0.42)[..., None], 3, 2), m, 20)
        put(col[layer], np.dstack([v, p[..., 3]]), x, y, s, s)
    c, alpha = hair_strands.picture(N)
    col[STRANDS] = np.dstack([spread(np.repeat(c[..., None], 3, 2), alpha > 0.5, 20), alpha])

    OUT.mkdir(parents=True, exist_ok=True)
    wasm = fetch_encoder()
    how = {
        "colour": ["-etc1s", "-quality", "170"],
        "normal": ["-uastc", "-uastc_level", "2", "-uastc_rdo_l", "6", "-normal_map", "-mip_renorm", "-ktx2_zstandard_level", "18"],
    }
    with tempfile.TemporaryDirectory(prefix="crowd-") as t:
        for what, flags in how.items():
            if a.only not in (None, what):
                continue
            files = []
            for i in range(LAYERS if what == "colour" else NORMALS):
                if what == "colour":
                    im = Image.fromarray(np.round(np.dstack([srgb(col[i, ..., :3]), np.clip(col[i, ..., 3], 0, 1)]) * 255).astype(np.uint8), "RGBA")
                else:
                    im = Image.fromarray(np.round((nor[i] * 0.5 + 0.5).clip(0, 1) * 255).astype(np.uint8), "RGB")
                im.save(Path(t) / f"{what}{i:02d}.png", compress_level=1)
                if a.keep:
                    Path(a.keep).mkdir(parents=True, exist_ok=True)
                    im.save(Path(a.keep) / f"{what}{i:02d}.png")
                files += ["-file", f"{what}{i:02d}.png"]
            run = subprocess.run(["node", "--no-warnings", str(RUNNER), str(wasm), t, *flags, "-ktx2", "-mipmap", "-tex_type", "2darray", *files, "-output_file", f"{what}.ktx2"], capture_output=True, text=True,
                                 stdin=subprocess.DEVNULL)
            if run.returncode or not (Path(t) / f"{what}.ktx2").exists():
                sys.exit(f"{what}: basisu failed\n{run.stdout[-2500:]}\n{run.stderr[-1500:]}")
            (OUT / f"{what}.ktx2").write_bytes((Path(t) / f"{what}.ktx2").read_bytes())
            print(f"{what}.ktx2 {(OUT / f'{what}.ktx2').stat().st_size / 1024:.0f} KB")


if __name__ == "__main__":
    main()
