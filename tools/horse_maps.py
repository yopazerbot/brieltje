"""The riding horse's pictures, packed for the graphics chip (KTX2) with a WebP of each for a browser without them.

Reads what tools/horse_fine.py left in tools/.bin/horse/ (the skin finer than its points, the coat's strands and folds) and
draws the strands of mane and tail itself: line by line, no photograph. Writes web/public/models/horse/:
  normal   the skin's normal in the frame of the hair's way (two numbers in red and green)
  coat     the coat's light and dark strands; in its alpha the folds
  hair     locks of strands: eight cells across and two down (tools/horse_hair.py CELLS); how much is hair in its alpha

Run after tools/horse_fine.py:  tools/.venv/Scripts/python.exe tools/horse_maps.py
"""
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

sys.path.insert(0, str(Path(__file__).resolve().parent))
from hair_strands import lock  # noqa: E402
from ktx2 import ROOT, RUNNER, fetch_encoder  # noqa: E402

WORK, OUT = ROOT / "tools/.bin/horse", ROOT / "web/public/models/horse"
HOW = {
    "normal": ["-uastc", "-uastc_level", "2", "-uastc_rdo_l", "6", "-normal_map", "-mip_renorm", "-ktx2_zstandard_level", "18"],
    "coat": ["-etc1s", "-linear", "-quality", "128"],
    "hair": ["-etc1s", "-linear", "-quality", "160"],
}
SIZE = {"normal": (1024, 1024), "coat": (1024, 1024), "hair": (1024, 512)}
# Strands in each cell: eight of the mane, six of the tail, two of a few loose hairs
STRANDS = (64, 58, 50, 42, 34, 26, 18, 12, 76, 68, 58, 48, 38, 28, 13, 10)
MIDDLE = 0.42  # what the hair's own colour is in the picture


def fine(rnd, count):
    """A few hairs side by side, each to a point: lashes and whiskers."""
    for k in range(count):
        a, bend, e = 0.06 + 0.88 * (k + rnd.uniform(0.2, 0.8)) / count, rnd.normal(0, 0.05), rnd.uniform(0.72, 0.98)
        yield rnd.uniform(0.8, 1.2), (lambda t, a=a, bend=bend: a + bend * t * t), 0.0, e, rnd.uniform(0.7, 1.0)


def strands(size=SIZE["hair"], over=4, seed=23):
    rnd = np.random.default_rng(seed)
    W, H = size[0] * over, size[1] * over
    tone, mask = Image.new("L", (W, H), 0), Image.new("L", (W, H), 0)
    w, h = W // 8, H // 2
    for i, count in enumerate(STRANDS):
        few = i >= 14
        lines = sorted(fine(rnd, count) if few else lock(rnd, count), key=lambda s: s[0] + rnd.uniform(-0.2, 0.2))
        cell, has = Image.new("L", (w, h), 0), Image.new("L", (w, h), 0)
        dt, dm = ImageDraw.Draw(cell), ImageDraw.Draw(has)
        fat = 0.030 if few else 0.019
        for light, line, start, end, own in lines:
            t = np.linspace(start, end, 48)
            u = (t - start) / (end - start)
            thick = w * fat * own * np.clip(1 - u ** (1.5 if few else 5) * 0.92, 0.10, 1) * (1 if few else np.clip(0.35 + (t - start) * 9, 0, 1))
            pts = [(float(np.clip(q, 0.02, 0.98)) * w, (0.004 + s * 0.985) * h) for q, s in zip(line(t), t)]
            for rim in (True, False):
                for p, q, f, s in zip(pts, pts[1:], thick, t):
                    v = light * (0.88 + 0.18 * min(1, s / 0.5)) * (0.52 if rim else 1.0) * 105
                    r = f * (0.62 if rim else 0.4)
                    dt.line([p, q], fill=int(np.clip(v, 1, 255)), width=max(1, int(round(r * 2))))
                    if rim:
                        dm.line([p, q], fill=255, width=max(1, int(round(r * 2 * 0.86))))
        c, m = np.asarray(cell, np.float32), np.asarray(has) > 0
        tone.paste(Image.fromarray(np.clip(c * (88 / c[m].mean()), 0, 255).astype(np.uint8)), ((i % 8) * w, (i // 8) * h))
        mask.paste(has, ((i % 8) * w, (i // 8) * h))
    small = lambda im: np.asarray(im.resize(size, Image.BOX), np.float32) / 255
    a, c = small(mask), small(tone)
    c = np.where(a > 0.02, c / np.maximum(a, 0.02), 0)  # the hair's own tone, not mixed with what isn't hair
    c[a <= 0.02] = c[a > 0.5].mean()
    c *= MIDDLE / c[a > 0.5].mean()
    c, a = (np.clip(v * 255 + 0.5, 0, 255).astype(np.uint8) for v in (c, a))
    return Image.fromarray(np.dstack([c, c, c, a]), "RGBA")


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    wasm = fetch_encoder()
    total = 0
    for name, how in HOW.items():
        im = strands() if name == "hair" else Image.open(WORK / f"{name}.png")
        im = im.convert("RGB" if name == "normal" else "RGBA")
        if im.size != SIZE[name]:
            im = im.resize(SIZE[name], Image.LANCZOS)
        with tempfile.TemporaryDirectory(prefix="horse-") as t:
            im.save(Path(t) / "in.png", compress_level=1)
            run = subprocess.run(["node", "--no-warnings", str(RUNNER), str(wasm), t, *how, "-ktx2", "-mipmap", "-y_flip", "-file", "in.png", "-output_file", "out.ktx2"], capture_output=True, text=True, stdin=subprocess.DEVNULL)
            if run.returncode or not (Path(t) / "out.ktx2").exists():
                sys.exit(f"{name}: basisu failed\n{run.stdout[-1500:]}\n{run.stderr[-1500:]}")
            (OUT / f"{name}.ktx2").write_bytes((Path(t) / "out.ktx2").read_bytes())
        small = im if max(im.size) <= 1024 else im.resize((im.width // 2, im.height // 2), Image.LANCZOS)
        small.save(OUT / f"{name}.webp", quality=84, method=6, exact=True)
        k = (OUT / f"{name}.ktx2").stat().st_size
        total += k
        print(f"{name}.ktx2 {k / 1024:.0f} KB, {name}.webp {(OUT / f'{name}.webp').stat().st_size / 1024:.0f} KB")
    print(f"a computer fetches {total / 1024:.0f} KB of these")


if __name__ == "__main__":
    main()
