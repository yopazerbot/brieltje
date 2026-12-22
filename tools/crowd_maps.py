"""The pictures of the villagers seen close by (tools/crowd.py makes their meshes), in web/public/models/crowd/.

    tools/.venv/Scripts/python.exe tools/crowd_maps.py [--pack tools/.bin/mpfb_pack/data] [--size 1024] [--keep <folder>]

From the MakeHuman system assets (CC0; `makehuman_system_assets_cc0.zip`, unpacked, not in the repository), laid out as
tools/crowd_layout.py says, as two texture arrays compressed for the graphics chip (KTX2, Basis Universal):
`colour.ktx2` (20 pictures) and `normal.ktx2` (the first 10).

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
from crowd_layout import CLOTH, DEAD, DIRT, FACE_AT, FIXED, HAIR_AT, KIT_AT, KNIT, LAYERS, NORMALS, PATCH, SHOE_AT, SKIN_LAYER, SKIN_RECTS, SKINS, TOP  # noqa: E402
from ktx2 import RUNNER, fetch_encoder  # noqa: E402

EYES_AT = ((0.837, 0.5225), (0.837, 0.453))  # the eyes in MakeHuman's skin picture (u, v)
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
    eye = lin(load(pack / "eyes/materials/bluegreen_eye.png", 512))
    brow = load(only(pack / "eyebrows/eyebrow001", ".png"), 512, "RGBA")
    for name, asset in SKINS.items():
        layer = SKIN_LAYER[name]
        c = lin(load(only(pack / "skins" / asset, "diffuse"), 2048))

        def crop(r):
            return c[round((1 - r[3]) * 2048):round((1 - r[1]) * 2048), round(r[0] * 2048):round(r[2] * 2048)]

        # MakeHuman's web address, in a corner no face uses: plain skin over it.
        c[round(0.735 * 2048):, round(0.968 * 2048):] = c[round(0.4 * 2048), round(0.8 * 2048)]
        head = crop(SKIN_RECTS["head"][0])
        h, w = L.shape
        ref = np.median(head[round(0.32 * h):round(0.68 * h), round(0.52 * w):round(0.8 * w)].reshape(-1, 3), 0)  # the face's own colour: the palette's skin
        for src, to in SKIN_RECTS.values():
            put(col[layer, ..., :3], np.clip(crop(src) / ref, 0, 2) * 0.45, to[0], to[1], to[2] - to[0], to[3] - to[1])
        n = N
        col[layer, round((1 - PATCH[3]) * n):round((1 - PATCH[1]) * n), round(PATCH[0] * n):round(PATCH[2] * n), :3] = 0.48
        x, y, s = FACE_AT["eye"]
        put(col[layer, ..., :3], eye, x, y, s, s)
        for key, pic in (("brow", brow), ("lash", lash)):
            x, y, s = FACE_AT[key]
            put(col[layer], np.dstack([np.full(pic.shape[:2] + (3,), 0.4, np.float32), pic[..., 3]]), x, y, s, s)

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
