"""The baked pictures of the players' figure (tools/player.py) as the game loads them, in web/public/models/player/.

    python tools/player_maps.py [--work tools/.bin/player]

ktx2/ at 2048 pixels and ktx2/half/ at 512 (phones, tablets and a split screen of three or four), compressed for the graphics chip (Basis Universal, with
tools/basisu.mjs as tools/ktx2.py does); and one WebP of each at 1024 where that can't be transcoded. Laid out as glTF's
UVs (not flipped). The half pictures were 1024 pixels: 0.85 MB of a phone's download, against 0.25 MB at 512, and side by
side on a phone on Low the two can't be told apart. `normal`: the normals. `aos`: R the shade the figure casts on itself, G roughness, B how light the
cloth is (0.5: the palette's own colour).
"""
import argparse
import subprocess
import sys
import tempfile
from pathlib import Path

from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))
from ktx2 import RUNNER, fetch_encoder  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "web/public/models/player"
HOW = {
    "normal": ["-uastc", "-uastc_level", "2", "-uastc_rdo_l", "8", "-normal_map", "-mip_renorm", "-ktx2_zstandard_level", "18"],
    "aos": ["-etc1s", "-linear", "-quality", "100"],
    "tint": ["-etc1s", "-linear", "-quality", "160"],
}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--work", default=str(ROOT / "tools/.bin/player"))
    ap.add_argument("--out", default=str(OUT), help="the folder the game loads them from (the woman: web/public/models/player_woman)")
    a = ap.parse_args()
    out = Path(a.out)
    (out / "ktx2" / "half").mkdir(parents=True, exist_ok=True)
    wasm = fetch_encoder()
    total = phone = 0
    for name, how in HOW.items():
        im = Image.open(Path(a.work) / f"player_{name}.png").convert("RGB")
        for size, sub in ((im.width, "ktx2"), (im.width // 4, "ktx2/half")):
            with tempfile.TemporaryDirectory(prefix="player-") as t:
                im.resize((size, size), Image.LANCZOS).save(Path(t) / "in.png", compress_level=1)
                run = subprocess.run(["node", "--no-warnings", str(RUNNER), str(wasm), t, *how, "-ktx2", "-mipmap", "-file", "in.png", "-output_file", "out.ktx2"], capture_output=True, text=True, stdin=subprocess.DEVNULL)
                if run.returncode or not (Path(t) / "out.ktx2").exists():
                    sys.exit(f"{name}: basisu failed\n{run.stdout[-1500:]}\n{run.stderr[-1500:]}")
                to = out / sub / f"{name}.ktx2"
                to.parent.mkdir(parents=True, exist_ok=True)
                to.write_bytes((Path(t) / "out.ktx2").read_bytes())
                print(f"{sub}/{name}.ktx2 {to.stat().st_size / 1024:.0f} KB")
                total += to.stat().st_size if sub == "ktx2" else 0
                phone += to.stat().st_size if sub != "ktx2" else 0
        im.resize((1024, 1024), Image.LANCZOS).save(out / f"{name}.webp", quality=88 if name == "normal" else 82, method=6)
        print(f"{name}.webp {(out / f'{name}.webp').stat().st_size / 1024:.0f} KB")
    print(f"a computer fetches {total / 1e6:.2f} MB of these, a phone {phone / 1e6:.2f} MB")


if __name__ == "__main__":
    main()
