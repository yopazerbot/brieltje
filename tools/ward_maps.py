"""The night shift's own pictures (tools/crowd_ward.py makes their shapes): web/public/models/crowd/ward.ktx2. And the colours of the
light figures that Low draws, point by point, in web/public/models/crowd_ward_low.glb.

    tools/.venv/Scripts/python.exe tools/ward_maps.py [--pack tools/.bin/mpfb_pack/data] [--models web/public/models] [--keep <folder>]

Run it after tools/crowd_ward.py, each time: it reads that one's files, so that every place in a picture knows where on the body it
lies, and whether that is bare at all. What a photographed skin of the MakeHuman system assets (CC0) gives is its pores and creases; the
pallor, the dark round the eyes, the cloths, their prints and the stains are painted here (tools/beach_maps.py has the brushes).

There is skin in the pictures only where a face, a neck or an arm is bare; the rest of a body has a flat blue grey there. And there is
no red in them: where the stains are is a picture of how much, and the page gives them the colour of mud and slime, or of blood.
"""
import argparse
import json
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))
from beach_layout import BARE_NOT, BODY  # noqa: E402
from beach_maps import N, ROOT, Sheet, areas, byte, crop, dead, drawn, face, grown, light_figure, looked_up, meshes, noise, oval, rough_noise, skin, smooth, soft, write_light  # noqa: E402
from crowd_maps import lin, lum, spread, srgb  # noqa: E402
from ktx2 import RUNNER, fetch_encoder  # noqa: E402
from ward_layout import ARMS_M, ARMS_W, COTTON, FACE_M, FACE_W, FIRST, GAUZE, GLOVED, GOWN, OWN, SECOND, STAINS, STRIPES  # noqa: E402

WOMAN, MAN = "middleage_caucasian_female", "old_caucasian_male"


def cloudy(r, seed):
    """Soft clouds that go on over the picture's edges, 0 to 1 about its middle, `r` pixels large."""
    a = soft(np.random.default_rng(seed).random((N, N), np.float32), r)
    return np.clip(0.5 + (a - a.mean()) / (4.5 * a.std()), 0, 1)


def veins(P, seed):
    """Thin dark lines that wander under the skin, and not everywhere."""
    a, b = rough_noise(P, 0.05, seed, 2), rough_noise(P, 0.09, seed + 5, 2)
    return np.exp(-(((a - 0.5) / 0.012) ** 2)) * smooth(0.46, 0.62, b)


def bare(pack, asset, sheets, seed):
    """The skin of those arms and necks; where a body is dressed, and where there is none, there is no skin."""
    c, _ = skin(pack, asset, False)
    c = crop(c, BODY)
    P, on = sheets[0].p.copy(), sheets[0].on.copy()
    for s in sheets[1:]:
        P[s.on & ~on] = s.p[s.on & ~on]
        on |= s.on
    P = spread(P.astype(np.float32), on, 12)
    c = dead(c, P, seed) * (1 - 0.3 * veins(P, seed + 20)[..., None] * np.array([1.0, 0.7, 0.45]))
    out = np.dstack([spread(np.where(on[..., None], c, 0).astype(np.float32), on, 10), np.ones((N, N))])
    out[~grown(on, 8), :3] = BARE_NOT
    return np.minimum(0.95, out)


def weave(threads, seed):
    """A plain cloth: its threads, some thicker than others, and what the wash has left of its creases."""
    rnd = np.random.default_rng(seed)
    y, x = np.mgrid[0:N, 0:N] / N * threads
    thick = lambda q, g: 0.6 + 0.8 * g[np.floor(q).astype(int) % threads]
    a = np.abs(np.sin(np.pi * x)) * thick(x, rnd.random(threads)) + np.abs(np.sin(np.pi * y)) * thick(y, rnd.random(threads))
    crease = 1 - np.minimum(1, np.abs(cloudy(38, seed + 1) - cloudy(30, seed + 2)) / 0.035)
    return 0.5 * (0.955 + 0.045 * a) * (0.93 + 0.14 * cloudy(60, seed + 3)) * (1 - 0.07 * soft(crease, 2.0))


def diamonds(shape, big, rnd):
    """The gown's print: small diamonds in rows, a dot between them."""
    many = 12
    for i in range(many):
        for j in range(many):
            c = np.array(((i + 0.5 * (j % 2) + 0.25) / many, (j + 0.5) / many)) * big
            r = big / many
            shape([c + (0, -0.24 * r), c + (0.15 * r, 0), c + (0, 0.24 * r), c + (-0.15 * r, 0)], 0.5, 1)
            shape([c + (0, -0.12 * r), c + (0.075 * r, 0), c + (0, 0.12 * r), c + (-0.075 * r, 0)], 0.5, 0)
            shape(oval(c + (0.5 * r - 0.045 * r, 0), 0.09 * r, 0.09 * r, 0, 10), 0.5, 1)


def splashed(shape, big, rnd):
    """What has got on them: patches with a torn edge, the drops that flew from them, what ran down, and where a hand was wiped off."""
    def patch(c, r, long=1.0, rough=0.34):
        t = np.linspace(0, 2 * np.pi, 46, endpoint=False)
        edge = 1 + rough * sum(rnd.normal() * np.sin(k * t + rnd.random() * 6.28) / k**0.8 for k in range(2, 8)) / 1.6
        shape(np.stack([c[0] + np.cos(t) * r * edge, c[1] + np.sin(t) * r * long * edge], 1), None, 1)

    def runs(c, long, wide):
        n = 14
        x = c[0] + np.cumsum(rnd.normal(0, wide * 0.12, n))
        w = wide * np.linspace(0.75, 0.45, n)
        y = c[1] + np.linspace(0, long, n)
        shape(np.concatenate([np.stack([x - w / 2, y], 1), np.stack([x + w / 2, y], 1)[::-1]]), None, 1)
        patch((x[-1], y[-1]), wide * 0.55, 1.5, 0.1)
    spots = [(0.13, 0.12), (0.46, 0.07), (0.78, 0.2), (0.3, 0.36), (0.62, 0.43), (0.93, 0.52), (0.12, 0.62), (0.44, 0.72), (0.76, 0.78), (0.2, 0.9)]
    for x, y in spots:
        c, r = (np.array((x, y)) + rnd.normal(0, 0.02, 2)) * big, big * rnd.choice((0.016, 0.026, 0.044), p=(0.35, 0.4, 0.25))
        patch(c, r)
        way = rnd.random() * 6.28
        for _ in range(int(rnd.integers(14, 34))):
            far, a = r * (1 + rnd.exponential(1.1)), way + rnd.normal(0, 0.9)
            patch(c + np.array((np.cos(a), np.sin(a))) * far, max(big * 0.0011, r * rnd.exponential(0.09)), rnd.uniform(0.8, 1.3), 0.12)
        if r > big * 0.02:
            for _ in range(int(rnd.integers(1, 4))):
                runs(c + (rnd.uniform(-0.7, 0.7) * r, 0.5 * r), r * rnd.uniform(1.2, 3.6), big * rnd.uniform(0.0035, 0.007))
    for _ in range(3):  # wiped off: four fingers beside each other
        c, turn = rnd.random(2) * big, rnd.uniform(0.9, 2.2)
        for k in range(4):
            a = c + np.array((np.cos(turn + 1.57), np.sin(turn + 1.57))) * big * 0.0135 * k + np.array((np.cos(turn), np.sin(turn))) * big * rnd.uniform(-0.008, 0.008)
            shape(oval(a, big * rnd.uniform(0.05, 0.085), big * 0.0115, turn + rnd.normal(0, 0.03), 16, 0.6), None, 0.72)


def stains(seed):
    """How much of it is where: as `splashed` draws it, thinner here and there and darker along the edge, as it dries."""
    _, m = drawn(0, seed, splashed)
    inside = soft(m, 6)
    return np.clip(m * (0.62 + 0.38 * cloudy(5, seed + 1)) * (1.12 - 0.3 * smooth(0.7, 1.0, inside)) * (1 - 0.5 * smooth(0.55, 0.8, cloudy(16, seed + 2)) * smooth(0.5, 1, inside)) + 0.16 * smooth(0.02, 0.4, soft(m, 14)) * cloudy(9, seed + 3), 0, 1)


def light_figures(path, col):
    """The colours of Low's figures by the page's rules (web/src/world/ward.ts), in place of their places in the pictures: COLOR_0 the
    first look's with how stained a point is, _SECOND the second's and behind it whose the point is (tools/ward_layout.py), 4 more if it
    is skin on the first look, 8 on the second, and 16 times how stained it is there, of 15."""
    sets = json.loads((ROOT / "web/src/world/wardSets.json").read_text(encoding="utf-8"))
    slots = sets["slots"]
    cells = {i: areas(col[i], 8 if i in (FACE_W, FACE_M) else 16) for i in range(STAINS)}
    spots = col[STAINS].reshape(N // 32, 32, N // 32, 32, 4).mean((1, 3))
    out = []
    for name, m in meshes(path).items():
        P, two, flag, how = m["pos"], [], m["who"].astype(int), []
        glow = sets["glow"].get(name.split("_")[1], 0)
        for look, which in enumerate((0, 2)):
            own, slot = m["own"].copy(), m["slot"].copy()
            if not look:
                glove = m["who"] == GLOVED
                own[glove], slot[glove] = -1, 6
            pal = np.full((16, 3), 0.5)
            for i, key in enumerate(slots):
                c = lin(np.array([int({**sets["rest"], **sets["sets"][name.split("_")[1]][which]}[key][q:q + 2], 16) for q in (1, 3, 5)]) / 255.0)
                pal[i] = (c + (lum(c) - c) * (0.55 if i == 0 else 0.12)) * (0.95 if i == 0 else 0.85 if i == 1 else 0.84)
            skin_ = pal[0].copy()  # crowd.ts: what a real skin sends back
            bright = max(lum(skin_), 1e-3)
            skin_[1] = max(skin_[1], skin_[0] * 0.545)
            skin_[2] = max(skin_[2], skin_[1] * 0.64)
            skin_ *= 0.478 * bright**0.6 / max(lum(skin_), 1e-3)
            base = np.where((slot == 0)[:, None], skin_, pal[slot])
            pic = np.full((len(P), 4), 0.5)
            for i in range(STAINS):
                on = own == i
                pic[on] = looked_up(cells[i], m["uv"][on])
            print_ = np.where(own >= COTTON, pic[:, 3], 0)[:, None]
            base = (base + (pal[6] - base) * print_) * pic[:, :3] * 2
            hairy = np.where((slot == 0) & np.isin(own, (FACE_W, FACE_M)), np.clip((1 - pic[:, 3]) * 2.5, 0, 1) * 0.9, 0)[:, None]
            base = base + (pal[1] * 0.7 - base) * hairy
            mud = smooth(0.34, 0.74, noise(P, 1 / 5, 7) + 0.35 * (1 - smooth(0.1, 0.9, P[:, 1]))) * np.where(slot == 15, 0, np.where(slot == 0, 0.42, 0.8))
            base = base + (base * 0.3 + np.array([0.030, 0.023, 0.014]) - base) * mud[:, None]
            base = np.where((slot == 12)[:, None], base * (1 + 3 * glow), base)
            two.append(np.clip(base * (0.4 + 0.6 * m["sky"])[:, None], 0, 1))
            flag += np.where(slot == 0, 8 if look else 4, 0)
            at = np.stack([P[:, 0] * 0.77 + 0.5 + which * 0.31, which * 0.43 - P[:, 1] * 0.77 + np.abs(P[:, 2]) * 0.5], 1)
            on = looked_up(spots, at)
            on = on[:, 3] + (on[:, 1] - on[:, 3]) * smooth(-0.02, 0.02, P[:, 2])
            how.append(np.clip(smooth(0.03, 0.42, on) * np.select([slot == 15, slot == 0, slot == 1, slot == 12], [0, 0.5, 0.3, 0.2], 0.85), 0, 1))
        flag += 16 * np.round(how[1] * 15).astype(int)
        out.append(light_figure(name, m, np.hstack([byte(two[0]), byte(how[0])[:, None]]), np.hstack([byte(two[1]), flag[:, None].astype(np.uint8)])))
    write_light(path, out, "tools/ward_maps.py")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--pack", default=str(ROOT / "tools/.bin/mpfb_pack/data"))
    ap.add_argument("--models", default=str(ROOT / "web/public/models"))
    ap.add_argument("--keep", default="", help="leave the pictures here as PNG")
    a = ap.parse_args()
    pack, models = Path(a.pack), Path(a.models)
    low = models / "crowd_ward_low.glb"
    if b"_SECOND" in low.read_bytes()[:200000]:
        sys.exit(f"{low} has its colours already: run tools/crowd_ward.py first")
    all_ = meshes(models / "crowd_ward.glb")
    col = np.full((OWN, N, N, 4), 0.5, np.float32)
    col[..., 3] = 1
    for asset, arms, head, kinds, seed, eyes in ((WOMAN, ARMS_W, FACE_W, ("shirt",), 3, (0.98, 0.95, 0.80)), (MAN, ARMS_M, FACE_M, ("overall", "farmer", "big"), 31, (0.93, 0.93, 0.82))):
        m = [all_[n + part] for part in ("", "_mid") for n in (f"zombie_{k}" for k in kinds) if n + part in all_]
        if m:
            col[arms] = bare(pack, asset, [Sheet(x, (arms,)) for x in m], seed)
            col[head] = face(pack, asset, m[0], head, seed + 2, eyes, (m[0], seed, lambda s: 0 * s.p[..., 1]), burn=0, ring=(0.70, 0.55, 0.62))
    cotton = weave(340, 50)
    col[COTTON] = np.dstack([cotton] * 3 + [0 * cotton])
    light, second = drawn(0, 4, diamonds)
    gown = weave(400, 55)
    col[GOWN] = np.dstack([light * 2 * gown] * 3 + [second * (0.7 + 0.3 * cloudy(3, 58))])
    x = np.arange(N) / N * 6 % 1
    stripe = np.where((x > 0.30) & (x < 0.52), 0.85, np.where((np.abs(x - 0.72) < 0.02) | (np.abs(x - 0.10) < 0.02), 0.7, 0))[None].repeat(N, 0)
    pyjama = weave(280, 60)
    col[STRIPES] = np.dstack([pyjama] * 3 + [soft(stripe, 0.8)])
    y, x = np.mgrid[0:N, 0:N] / N
    turn = (y * 2 + x + 0.05 * (cloudy(40, 71) - 0.5)) % 1  # a bandage wound on in turns, and plaster rubbed over it
    col[GAUZE] = np.dstack([0.5 * (0.9 + 0.2 * cloudy(2.2, 70)) * (0.94 + 0.12 * cloudy(24, 72)) * (1 - 0.26 * np.exp(-((turn / 0.035) ** 2)) + 0.05 * smooth(0.9, 1, turn))] * 3 + [np.zeros((N, N))])
    front, back = stains(80), stains(90)
    col[STAINS] = np.dstack([front] * 3 + [back])
    out = models / "crowd"
    out.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="ward-") as t:
        files = []
        for i in range(OWN):
            im = Image.fromarray(np.round(np.dstack([srgb(col[i, ..., :3]), np.clip(col[i, ..., 3], 0, 1)]) * 255).astype(np.uint8), "RGBA")
            im.save(Path(t) / f"ward{i:02d}.png", compress_level=1)
            if a.keep:
                Path(a.keep).mkdir(parents=True, exist_ok=True)
                im.save(Path(a.keep) / f"ward{i:02d}.png")
            files += ["-file", f"ward{i:02d}.png"]
        run = subprocess.run(["node", "--no-warnings", str(RUNNER), str(fetch_encoder()), t, "-etc1s", "-quality", "170", "-ktx2", "-mipmap", "-tex_type", "2darray", *files, "-output_file", "ward.ktx2"], capture_output=True, text=True)
        if run.returncode or not (Path(t) / "ward.ktx2").exists():
            sys.exit(f"basisu failed\n{run.stdout[-2500:]}\n{run.stderr[-1500:]}")
        (out / "ward.ktx2").write_bytes((Path(t) / "ward.ktx2").read_bytes())
    print(f"ward.ktx2 {(out / 'ward.ktx2').stat().st_size / 1024:.0f} KB")
    light_figures(low, col)


if __name__ == "__main__":
    main()
