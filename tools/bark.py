"""The trees' bark on Medium and up (web/src/world/leafCards.ts barkMaterial): one picture of its colour and one of its relief.

Left half: furrowed bark, from Poly Haven's scan `bark_willow_02` (2.15 m across: once round a big trunk). Right half: a
birch's, white with dark marks and black cracked patches, painted here over the fine cross lines of the scan
`sakura_bark`, its patches' relief the furrowed bark's. Both scans are CC0 (docs/CREDITS.md).

Each half is 1 wide and 2 high, tiles up the trunk, and carries on a little past its sides (GUTTER), so that round the
trunk it closes without a seam however small it is drawn. The scan is laid twice above itself, the second time turned
half round, so a tall trunk doesn't repeat every two metres.

Writes web/public/textures/bark/: colour.ktx2 and normal.ktx2 (2048 x 2048), and colour.webp and normal.webp
(1024 x 1024) for where those can't be used. The scans are fetched once into tools/.bin/bark/ (not in git).

Run from the project root: tools/.venv/Scripts/python.exe tools/bark.py [--keep <folder for PNGs to look at>]
"""
import argparse
import hashlib
import subprocess
import sys
import tempfile
import urllib.request
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

sys.path.insert(0, str(Path(__file__).resolve().parent))
from ktx2 import RUNNER, fetch_encoder  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "web/public/textures/bark"
BIN = ROOT / "tools/.bin/bark"
SCANS = {
    "bark_willow_02_diff_2k.jpg": "c6bc363160c1e91d7af4b579dd0345f4",
    "bark_willow_02_nor_gl_2k.jpg": "1a1a98d8cf2654326a3f8f45e7508f53",
    "bark_willow_02_ao_2k.jpg": "92f9a0e5bcbd46154bd24afde955431c",
    "sakura_bark_diff_2k.jpg": "9d5efe4663977d5612c88069644e57a6",
    "sakura_bark_nor_gl_2k.jpg": "722a3b26d2727373df34f84977187c17",
}
HALF, H, GUTTER = 1024, 2048, 32  # a half's width with its gutters, its height, a gutter (world/cardTrees.ts BARK_U)
W = HALF - 2 * GUTTER
MEAN = np.array([0.245, 0.225, 0.195])  # the furrowed bark's mean (linear): the trees' own colours go over it (BARK)


def fetch(name):
    path = BIN / name
    if not path.exists():
        BIN.mkdir(parents=True, exist_ok=True)
        asset = name.rsplit("_diff_", 1)[0].rsplit("_nor_gl_", 1)[0].rsplit("_ao_", 1)[0]
        req = urllib.request.Request(f"https://dl.polyhaven.org/file/ph-assets/Textures/jpg/2k/{asset}/{name}", headers={"User-Agent": "texture-fetch/1.0"})
        with urllib.request.urlopen(req) as r:
            path.write_bytes(r.read())
    if hashlib.md5(path.read_bytes()).hexdigest() != SCANS[name]:
        sys.exit(f"{path}: not the file expected; delete it to fetch it again")
    return path


def load(name, w, h):
    return np.asarray(Image.open(fetch(name)).convert("RGB").resize((w, h), Image.LANCZOS), np.float32) / 255


lin = lambda c: np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
srgb = lambda c: np.where(c <= 0.0031308, c * 12.92, 1.055 * np.clip(c, 0, 1) ** (1 / 2.4) - 0.055)
lum = lambda c: c @ np.array([0.3, 0.59, 0.11], np.float32)
smooth = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))


def blur(a, r):
    """A wide blur that wraps at the edges (a 2D array)."""
    h, w = a.shape
    fy, fx = np.fft.fftfreq(h)[:, None], np.fft.rfftfreq(w)[None]
    return np.fft.irfft2(np.fft.rfft2(a) * np.exp(-2 * (np.pi * r) ** 2 * (fx**2 + fy**2)), (h, w)).astype(np.float32)


def noise(w, h, r, seed):
    """Soft noise 0 to 1 that wraps, its blobs about `r` across."""
    a = blur(np.random.default_rng(seed).random((h, w)).astype(np.float32), r)
    return np.clip((a - a.mean()) / (a.std() * 4) + 0.5, 0, 1)


def tall(a, mask):
    """A square tile laid twice above itself, the second one turned round the trunk, meeting along ragged edges."""
    b = np.roll(np.roll(a, round(a.shape[1] * 0.43), 1), a.shape[0] // 2, 0)
    a, b = np.concatenate([a, a]), np.concatenate([b, b])
    return a * mask[..., None] + b * (1 - mask[..., None])


def unit(n):
    return n / np.maximum(np.linalg.norm(n, axis=-1, keepdims=True), 1e-4)


def furrowed():
    side = H // 2
    col = lin(load("bark_willow_02_diff_2k.jpg", W, side)) * load("bark_willow_02_ao_2k.jpg", W, side)[..., :1] ** 0.7
    nor = load("bark_willow_02_nor_gl_2k.jpg", W, side) * 2 - 1
    col /= (blur(lum(col), 110)[..., None] / lum(col).mean()) ** 0.6  # its broad streaks half taken out: they would show the repeat
    y = np.arange(H)[:, None] / H
    edge = np.minimum(np.abs(y - 0.5), np.minimum(y, 1 - y)) * np.where(y < 0.5, 1, -1)  # + in the first tile, - in the second
    mask = np.clip((edge + (noise(W, H, 9, 3) - 0.5) * 0.09) * 60 + 0.5, 0, 1)
    col, nor = tall(col, mask), unit(tall(nor, mask))
    return np.clip(col * MEAN / col.mean((0, 1)), 0, 1), nor


def birch(rough, rough_n):
    rand = np.random.default_rng(2024)
    side = W  # the cherry's lines at their own shape
    s, sn = lin(load("sakura_bark_diff_2k.jpg", W, side)), load("sakura_bark_nor_gl_2k.jpg", W, side) * 2 - 1
    line = lum(s)
    line = np.clip(line / blur(line, 14), 0.4, 1.7)
    reps = H / side
    pick = (np.arange(H) * round(reps) / reps).astype(int) % side  # two whole tiles in the height
    line, sn = line[pick], sn[pick]
    white = 0.66 * (0.82 + 0.3 * noise(W, H, 60, 5)) * line ** 0.8
    col = white[..., None] * (np.array([1.0, 0.975, 0.93]) + (noise(W, H, 34, 6)[..., None] - 0.5) * np.array([0.10, -0.02, -0.14]))
    nor = sn * np.array([0.8, 0.8, 1])
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)

    def off(a, b, n):
        d = np.abs(a - b)
        return np.minimum(d, n - d)

    ragged = noise(W, H, 5, 7) - 0.5
    dark = np.zeros((H, W), np.float32)
    # The marks across it, thicker in the middle, their ends pointed.
    for _ in range(230):
        x, y, l, t = rand.random() * W, rand.random() * H, 10 + 85 * rand.random() ** 2.5, 1.5 + 4 * rand.random() ** 2
        k = off(xx, x, W) / l
        dark = np.maximum(dark, (0.55 + 0.4 * rand.random()) * np.clip(1.6 - off(yy, y, H) / (t * np.sqrt(np.clip(1 - k * k, 1e-4, 1))) + ragged, 0, 1) * (k < 1))
    # The black cracked patches where branches were, wide and pointed at their sides.
    patch = np.zeros((H, W), np.float32)
    for _ in range(9):
        x, y, r = rand.random() * W, rand.random() * H, 26 + 60 * rand.random()
        d = off(xx, x, W) / (r * 1.7) + off(yy, y, H) / r + ragged * 0.9
        patch = np.maximum(patch, 1 - smooth(0.72, 1.0, d))
    col *= 1 - 0.88 * dark[..., None]
    col = col * (1 - patch[..., None]) + (rough * np.array([0.42, 0.42, 0.44])) * patch[..., None]
    nor = unit(nor * (1 - patch[..., None]) + rough_n * patch[..., None])
    return np.clip(col, 0, 1), nor


def sheet(left, right):
    """The two halves beside each other, each carried on into its gutters."""
    return np.concatenate([np.pad(a, ((0, 0), (GUTTER, GUTTER), (0, 0)), mode="wrap") for a in (left, right)], 1)


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--keep", help="also write the pictures as PNG here")
    keep = ap.parse_args().keep
    fc, fn = furrowed()
    bc, bn = birch(fc, fn)
    pics = {"colour": srgb(sheet(fc, bc)), "normal": sheet(fn, bn) * 0.5 + 0.5}
    how = {
        "colour": ["-etc1s", "-quality", "150"],
        "normal": ["-uastc", "-uastc_level", "2", "-uastc_rdo_l", "6", "-normal_map", "-mip_renorm", "-ktx2_zstandard_level", "18"],
    }
    OUT.mkdir(parents=True, exist_ok=True)
    wasm = fetch_encoder()
    with tempfile.TemporaryDirectory(prefix="bark-") as t:
        for what, pic in pics.items():
            im = Image.fromarray(np.round(np.clip(pic, 0, 1) * 255).astype(np.uint8), "RGB")
            im.save(Path(t) / f"{what}.png", compress_level=1)
            if keep:
                Path(keep).mkdir(parents=True, exist_ok=True)
                im.save(Path(keep) / f"bark_{what}.png")
            im.resize((1024, 1024), Image.LANCZOS).save(OUT / f"{what}.webp", quality=80, method=6)
            run = subprocess.run(["node", "--no-warnings", str(RUNNER), str(wasm), t, *how[what], "-ktx2", "-mipmap", "-y_flip", "-file", f"{what}.png", "-output_file", f"{what}.ktx2"],
                                 capture_output=True, text=True, stdin=subprocess.DEVNULL)
            if run.returncode or not (Path(t) / f"{what}.ktx2").exists():
                sys.exit(f"{what}: basisu failed\n{run.stdout[-2500:]}\n{run.stderr[-1500:]}")
            (OUT / f"{what}.ktx2").write_bytes((Path(t) / f"{what}.ktx2").read_bytes())
            print(what, *(f"{e} {(OUT / f'{what}.{e}').stat().st_size / 1024:.0f} KB" for e in ("ktx2", "webp")))


if __name__ == "__main__":
    main()
