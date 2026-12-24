"""Download the CC0 textures and sky, generate the facade brick, and write
web-sized versions for the walkthrough.

- Poly Haven textures (CC0) go to source/textures/<id>/ at 2k (not in git); the lawn is ambientCG's
  (CC0), from source/textures/<id>/ at 1k
- The facade brick is generated to match the real brick: "gevelsteen lichtbeige
  genuanceerd" (light beige, blended) per the reference key, long format of about
  29 x 5 cm with thin recessed joints (size from the reference images)
- The neighbours' brick (standard 21 x 5 cm format) and roof tiles are generated
  too, in neutral light tones: the game tints them per house; home 4's mixed brick in its own colours
- The floor tiles (grey stone-look, 60 x 120 cm), the
  wood cladding (vertical slats), the terracotta wall tiles and micro-cement are generated too
- Web copies (WebP) go to web/public/textures/, the sky to web/public/env/, and
  half-size copies for phones and tablets to web/public/textures/half/

Run from the project root:
    tools/.venv/Scripts/python.exe tools/textures.py
Only the generated textures and the colour corrections (no downloads):
    tools/.venv/Scripts/python.exe tools/textures.py --generated
Only the half-size copies:
    tools/.venv/Scripts/python.exe tools/textures.py --halves
One generated surface (and the half-size copies):
    tools/.venv/Scripts/python.exe tools/textures.py --only floor_tile
The long brick, with its grey-jointed colour maps:
    tools/.venv/Scripts/python.exe tools/textures.py --only brick
Only the lawn (and its half-size copies), from the pictures tools/lawn.py rendered into a folder:
    tools/.venv/Scripts/python.exe tools/textures.py --lawn <folder>
The same for the woods' fallen leaves (tools/litter.py): --litter <folder>.
The lawn as it was until 24 Dec 2026, a photo of short mown grass (ambientCG):
    tools/.venv/Scripts/python.exe tools/textures.py --grass
"""
import io
import json
import sys
import urllib.request
import zipfile
from pathlib import Path

import numpy as np
from PIL import Image, ImageEnhance

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "source/textures"
WEB = ROOT / "web/public/textures"
ENV = ROOT / "web/public/env"
HDRI = "kloofendal_48d_partly_cloudy_puresky"

# Colour corrections so the textures match the house: (saturation, brightness). The target
# walls are white paint (about 80 % reflectance), the paving light concrete, the wood floors greige.
GRADE = {"terrace": (0.35, 1.6), "plaster": (0.0, 1.75), "stair": (0.75, 1.3), "floor_wood": (0.55, 1.1),
         "road": (0.3, 1.25), "pavers": (0.25, 1.35), "gravel": (0.6, 1.2), "field": (0.8, 1.1)}

# material name in the app -> (Poly Haven id, web size in pixels)
TEXTURES = {
    "plaster": ("plastered_wall_04", 1024),
    "floor_wood": ("laminate_floor_02", 1024),
    "floor_bath": ("long_white_tiles", 1024),
    "terrace": ("concrete_pavement", 1024),
    "road": ("concrete_floor_02", 1024),  # Briel is a pale concrete road (orthophoto)
    "pavers": ("patterned_concrete_pavers", 1024),  # the forecourts and drives
    "gravel": ("gravel_floor", 512),  # gravel yards, field tracks, footpaths
    "field": ("dry_mud_field_001", 1024),  # ploughed fields, crops, the floor of the woods
    "concrete": ("concrete_wall_008", 1024),
    "stair": ("oak_veneer_01", 1024),
    "hedge": ("forest_leaves_02", 512),
}
MAPS = {"color": ["Diffuse"], "normal": ["nor_gl"], "rough": ["Rough", "arm"]}
# From ambientCG (CC0) instead: material name -> (asset id, web size in pixels, real size of a tile in metres). The
# lawn: short mown grass, green with a little yellow, as the lawns and meadows are at the end of October (the
# blades are 2 to 3 cm long at 1.2 m a tile). It took over from Poly Haven's leafy_grass, half dead leaves.
AMBIENTCG = {"grass": ("Grass004", 1024, 1.2)}


def fetch(url, dest):
    if dest.exists():  # already downloaded
        return dest
    dest.parent.mkdir(parents=True, exist_ok=True)
    req = urllib.request.Request(url, headers={"User-Agent": "briel-walkthrough/0.1"})
    with urllib.request.urlopen(req, timeout=120) as r, open(dest, "wb") as f:
        f.write(r.read())
    return dest


def api(path):
    req = urllib.request.Request(f"https://api.polyhaven.com/{path}", headers={"User-Agent": "briel-walkthrough/0.1"})
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.load(r)


def save_webp(img, path, size, quality=86):
    path.parent.mkdir(parents=True, exist_ok=True)
    if img.size != (size, size):
        img = img.resize((size, size), Image.LANCZOS)
    img.save(path, "WEBP", quality=quality, method=6)


def poly_haven(meta):
    """Download 2k maps for each texture and write web versions. Returns real-world sizes in metres."""
    sizes = {}
    for name, (asset, size) in TEXTURES.items():
        files = api(f"files/{asset}")
        for kind, keys in MAPS.items():
            key = next(k for k in keys if k in files)
            url = files[key]["2k"]["jpg"]["url"]
            src = fetch(url, SRC / asset / Path(url).name)
            img = Image.open(src)
            if key == "arm":  # packed AO/roughness/metal: roughness is green
                img = img.split()[1]
            img = img.convert("L" if kind == "rough" else "RGB")
            if kind == "color" and name in GRADE:
                sat, bright = GRADE[name]
                img = ImageEnhance.Brightness(ImageEnhance.Color(img).enhance(sat)).enhance(bright)
            save_webp(img, WEB / f"{name}_{kind}.webp", size)
        dims = meta[asset].get("dimensions") or [2000, 2000]
        sizes[name] = round(dims[0] / 1000, 3)
        print(f"{name:11s} <- {asset} ({sizes[name]} m)")
    return sizes


def ambient_cg(sizes):
    """The ambientCG textures: their 1k download (a zip, kept in source/textures/<id>/), its colour, normal (OpenGL)
    and roughness maps as web versions. Adds their real sizes in metres to `sizes`."""
    for name, (asset, size, metres) in AMBIENTCG.items():
        src = fetch(f"https://ambientcg.com/get?file={asset}_1K-JPG.zip", SRC / asset / f"{asset}_1K-JPG.zip")
        with zipfile.ZipFile(src) as z:
            for kind, part in (("color", "Color"), ("normal", "NormalGL"), ("rough", "Roughness")):
                img = Image.open(io.BytesIO(z.read(f"{asset}_1K-JPG_{part}.jpg"))).convert("L" if kind == "rough" else "RGB")
                if kind == "rough":
                    # Its roughness (about 0.26) is glossy for grass: the sun made a white patch on every lawn. Its
                    # variation kept, between 0.72 and 0.96, as matte as the leafy grass before it. It hardly varies:
                    # a quarter of the size does (a seventh of the download).
                    r = np.asarray(img, np.float32) / 255
                    lo, hi = np.percentile(r, [2, 98])
                    img = Image.fromarray((np.clip(0.72 + 0.24 * (r - lo) / (hi - lo), 0, 1) * 255).astype(np.uint8))
                save_webp(img, WEB / f"{name}_{kind}.webp", size // 4 if kind == "rough" else size)
        sizes[name] = metres
        print(f"{name:11s} <- ambientCG {asset} ({metres} m)")


# The lawn's mean colour (linear), the same as the photo's before it: the light, the tints and the blades of grass
# (web/src/world/grassTufts.ts) are tuned on it.
LAWN_MEAN = (0.1263, 0.1611, 0.0346)
LAWN_SIDE = 1.6  # metres a tile, as tools/lawn.py makes it


def wrap_blur(field, radius):
    """A Gaussian blur that wraps round the edges (radius in pixels), one field or a colour picture."""
    fy = np.fft.fftfreq(field.shape[0])[:, None]
    fx = np.fft.fftfreq(field.shape[1])[None, :]
    g = np.exp(-2 * (np.pi * radius) ** 2 * (fx ** 2 + fy ** 2))
    if field.ndim == 3:
        return np.stack([np.fft.ifft2(np.fft.fft2(field[..., k]) * g).real for k in range(field.shape[2])], -1)
    return np.fft.ifft2(np.fft.fft2(field) * g).real


# The woods' floor: leaf litter's mean colour (linear), a dull brown, and its square (web/src/world/forestFloor.ts).
LITTER_MEAN = (0.118, 0.077, 0.045)
LITTER_SIDE = 1.6  # metres a tile, as tools/litter.py makes it


def rendered(folder, name, side, mean, even=0.05, size=1024):
    """A ground modelled in Blender and seen from above: the lawn's blades (tools/lawn.py), the woods' fallen leaves
    (tools/litter.py). Its colour and the way it faces. What is lighter or darker over more than `even` metres is
    evened out, or a big lawn shows the same dots every 1.6 m; the clumps, dry patches and drifts come from the game's
    own maps (web/src/world/lawnClumps.ts, forestFloor.ts)."""
    folder = Path(folder)
    colour, normal = (np.load(folder / f"{k}.npy").astype(np.float64) for k in ("colour", "normal"))
    n = colour.shape[0] // size
    small = lambda a: a.reshape(size, n, size, n, -1).mean((1, 3))
    colour, normal = small(colour), small(normal * 2 - 1)
    wide = wrap_blur(colour, even * size / side)
    colour *= (colour.mean((0, 1)) / wide) ** 0.8
    # Deep between the blades or leaves it is nearly black from straight above; the eye never looks straight down.
    colour = colour + 0.12 * colour.mean((0, 1))
    colour *= np.array(mean) / colour.mean((0, 1))
    save_webp(Image.fromarray((np.where(colour <= 0.0031308, colour * 12.92, 1.055 * np.clip(colour, 0, 1) ** (1 / 2.4) - 0.055) * 255 + 0.5).clip(0, 255).astype(np.uint8)),
              WEB / f"{name}_color.webp", size, 84)
    slope = normal[..., :2] / np.maximum(normal[..., 2:], 0.25)
    slope *= 0.42 / np.sqrt((slope ** 2).sum(-1).mean())  # as steep on the whole as the photo of a lawn before it
    flat = np.concatenate([slope, np.ones_like(slope[..., :1])], -1)
    flat /= np.linalg.norm(flat, axis=-1, keepdims=True)
    save_webp(Image.fromarray(((flat * 0.5 + 0.5) * 255 + 0.5).astype(np.uint8)), WEB / f"{name}_normal.webp", size, 84)
    print(f"{name:<11} <- {folder} ({side} m)")
    return side


def value_noise(shape, cell, rng):
    """Smooth random noise, tileable, values 0..1."""
    h, w = shape
    gh, gw = max(1, h // cell), max(1, w // cell)
    grid = rng.random((gh, gw))
    ys = np.arange(h) / cell
    xs = np.arange(w) / cell
    y0 = np.floor(ys).astype(int) % gh
    x0 = np.floor(xs).astype(int) % gw
    ty = (ys - np.floor(ys))[:, None]
    tx = (xs - np.floor(xs))[None, :]
    ty, tx = ty * ty * (3 - 2 * ty), tx * tx * (3 - 2 * tx)
    a = grid[y0][:, x0]
    b = grid[y0][:, (x0 + 1) % gw]
    c = grid[(y0 + 1) % gh][:, x0]
    d = grid[(y0 + 1) % gh][:, (x0 + 1) % gw]
    return (a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty


# The joints' colour: sandy ochre, and a mid grey (brick_grey).
MORTAR_SAND = (0.73, 0.64, 0.47)
MORTAR_GREY = (0.52, 0.51, 0.49)


def brick(size=2048, seed=7, mortar=MORTAR_SAND):
    """Light grey long brick in running bond. Tile = 1.80 m x 1.80 m:
    6 bricks of 29 cm + 1 cm joint across, 30 courses of 5 cm + 1 cm joint up. `mortar`: the joints' colour (the
    rest is the same for any mortar: the same seed, the same draws)."""
    rng = np.random.default_rng(seed)
    px = size / 1.80  # pixels per metre
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
    course_h, brick_w, joint = 0.06 * px, 0.30 * px, 0.01 * px
    course = np.floor(yy / course_h).astype(int)
    shift = rng.random(31)[course] * brick_w  # wild bond: every course starts elsewhere
    col = np.floor(((xx + shift) % size) / brick_w).astype(int)
    in_y = (yy % course_h) < (course_h - joint)
    in_x = ((xx + shift) % brick_w) < (brick_w - joint)
    is_brick = in_y & in_x

    # Per-brick colour: light beige, blended ("genuanceerd"): most bricks pale sand
    # to cream (paler and less yellow), some warmer, some paler,
    # a few with a greyish cast.
    ids = course * 64 + col
    uniq = rng.random(30 * 64 + 64)
    tone = uniq[ids]
    base = np.stack([0.83 + 0.07 * tone, 0.79 + 0.07 * tone, 0.72 + 0.07 * tone], -1)
    pick = rng.random(uniq.shape)[ids][..., None]
    base = np.where(pick < 0.15, base * np.array([1.0, 0.95, 0.88]), base)          # warmer sand
    base = np.where((pick >= 0.15) & (pick < 0.30), base * np.array([1.04, 1.04, 1.07]), base)  # pale cream
    base = np.where((pick >= 0.30) & (pick < 0.38), base * np.array([0.95, 0.95, 0.97]), base)  # greyish beige

    # Hand-made surface: mottling plus dark specks, as on the reference images.
    mottle = 0.6 * value_noise((size, size), 24, rng) + 0.4 * value_noise((size, size), 6, rng)
    specks = (value_noise((size, size), 3, rng) > 0.88).astype(np.float32) * 0.25
    shade = 1 - 0.12 * mottle[..., None] - specks[..., None]
    color = base * shade
    mortar = np.array(mortar) * (0.9 + 0.2 * value_noise((size, size), 4, rng))[..., None]
    color = np.where(is_brick[..., None], color, mortar)
    albedo = Image.fromarray((np.clip(color, 0, 1) * 255).astype(np.uint8))

    # Height: brick faces stand 8 mm proud of the joints, with rough bumps.
    height = is_brick.astype(np.float32) * 1.0 + 0.15 * mottle
    gy, gx = np.gradient(height)
    strength = 3.0
    n = np.stack([-gx * strength, gy * strength, np.ones_like(gx)], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    normal = Image.fromarray(((n * 0.5 + 0.5) * 255).astype(np.uint8))
    rough = Image.fromarray((np.where(is_brick, 0.86 + 0.1 * mottle, 0.97) * 255).astype(np.uint8))

    # Claustra: open brickwork. Every other brick in every other course is left out.
    open_cell = (course % 2 == 1) & (col % 2 == 0)
    alpha = np.where(open_cell, 0, 255).astype(np.uint8)
    claustra = albedo.copy()
    claustra.putalpha(Image.fromarray(alpha))
    return albedo, normal, rough, claustra


def fbm(size, cell, octaves, rng, gain=0.5):
    """Fractal noise from `cell` pixels down in halves, tileable, about 0..1 with its middle at 0.5."""
    out, weight, total = np.zeros((size, size), np.float32), 1.0, 0.0
    for _ in range(octaves):
        out += weight * value_noise((size, size), max(2, int(cell)), rng).astype(np.float32)
        total, weight, cell = total + weight, weight * gain, cell / 2
    return out / total


def large_tile(size=4096, seed=11):
    """Stone tiles of 60 x 120 cm in mixed warm greys with 3 mm joints in a light grey (inside and on the roof terrace):
    weathered stone, each tile cut from another place of one big slab, so no two are alike: clouds pulled along by an older
    movement of the stone, pale chalky patches with a ragged edge, on some a thin vein, a fine grain, a few open pits. Every
    tile has a shade of its own, from nearly white to a mid grey, some a touch warmer; each row starts at a random point.
    Tile = 4.80 m (4 tiles across, 8 rows up), large enough that the mix doesn't visibly repeat across a room."""
    rng = np.random.default_rng(seed)
    px = size / 4.80
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
    row = np.floor(yy / (0.6 * px)).astype(int)
    shift = (rng.random(8) * 1.2 * px)[row]
    ax = (xx + shift) % size
    col = np.floor(ax / (1.2 * px)).astype(int)
    ids = row * 4 + col
    # Metres to the nearest edge of the tile: the joint is half of 3 mm on either side, then a hair of worn edge.
    lx, ly = ax % (1.2 * px), yy % (0.6 * px)
    edge = np.minimum(np.minimum(lx, 1.2 * px - lx), np.minimum(ly, 0.6 * px - ly)) / px
    is_tile = np.clip((edge - 0.0012) / 0.0008, 0, 1)
    worn = np.clip(1 - (edge - 0.0015) / 0.006, 0, 1) * is_tile

    # The slab: every tile reads it from an offset of its own, half of them turned round.
    ox, oy = rng.integers(0, size, 32)[ids], rng.integers(0, size, 32)[ids]
    turned = (rng.random(32) < 0.5)[ids]
    sx, sy = np.where(turned, -xx, xx).astype(int) + ox, np.where(turned, -yy, yy).astype(int) + oy
    warp_x, warp_y = fbm(size, 512, 4, rng) - 0.5, fbm(size, 512, 4, rng) - 0.5
    def slab(field, pull=0.0, stretch=1.0):
        u, v = sx % size, sy % size
        if pull:
            u, v = (sx + pull * size * warp_x[v, u]).astype(int) % size, (sy + pull * size * warp_y[v, u]).astype(int) % size
        return field[v, (u * stretch).astype(int) % size if stretch != 1.0 else u]
    cloud = slab(fbm(size, 512, 7, rng, 0.6), 0.07)
    streak = slab(np.repeat(fbm(size, 256, 6, rng, 0.6)[:, ::2], 2, axis=1), 0.1)
    chalk = np.clip((slab(fbm(size, 256, 8, rng, 0.7), 0.07) - 0.515) / 0.10, 0, 1)
    vein_field = np.abs(slab(fbm(size, 1024, 7, rng, 0.5), 0.04) - 0.5)
    vein = np.clip(1 - vein_field / 0.0022, 0, 1) * np.clip((streak - 0.47) * 9, 0, 1)
    grain = fbm(size, 8, 3, rng, 0.8) - 0.5
    flecks = np.clip((value_noise((size, size), 5, rng) - 0.86) * 9, 0, 1) * np.clip((streak - 0.44) * 7, 0, 1)
    pits = np.clip((value_noise((size, size), 7, rng) - 0.93) * 18, 0, 1) * np.clip((0.55 - cloud) * 8, 0, 1)

    each = lambda lo, hi: (lo + (hi - lo) * rng.random(32))[ids]
    tone = np.array([0.70, 0.75, 0.79, 0.82])[rng.permutation(np.arange(32) % 4)][ids] + each(-0.02, 0.02)
    shade = tone * (1 + each(0.16, 0.34) * (cloud - 0.5) + each(0.05, 0.16) * (streak - 0.5) + 0.10 * grain)
    shade = shade + each(0.02, 0.085) * chalk + (rng.random(32) < 0.3)[ids] * 0.05 * vein - 0.10 * flecks - 0.17 * pits - 0.02 * worn
    warm = each(-0.1, 1.0)[..., None] * np.array([0.010, 0.001, -0.018]) - chalk[..., None] * np.array([0.0, 0.001, 0.004])
    color = shade[..., None] * np.array([1.0, 0.992, 0.974]) + warm
    mortar = (0.70 + 0.05 * (fbm(size, 6, 2, rng) - 0.5))[..., None] * np.array([1.0, 0.985, 0.955])
    color = color * is_tile[..., None] + mortar * (1 - is_tile[..., None])
    height = is_tile * 1.0 - 0.35 * worn**2 + 0.10 * (cloud - 0.5) + 0.05 * chalk - 0.25 * pits + 0.05 * grain
    rough = np.where(is_tile > 0.5, 0.47 + 0.20 * (cloud - 0.5) + 0.10 * chalk + 0.2 * pits, 0.88)
    return (Image.fromarray((np.clip(color, 0, 1) * 255 + 0.5).astype(np.uint8)), normal_map(height, 2.4),
            Image.fromarray((np.clip(rough, 0, 1) * 255).astype(np.uint8)))


def slats(size=1024, seed=13):
    """Vertical wood slats for the cladding: 3.5 cm slats on a 4.5 cm pitch over dark gaps, each
    slat a little lighter or darker, with a fine grain along it. Tile = 1.80 m (40 slats)."""
    rng = np.random.default_rng(seed)
    px = size / 1.80
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
    pitch = 0.045 * px
    k = np.floor(xx / pitch).astype(int)
    is_slat = (xx % pitch) < 0.035 * px
    tone = (0.92 + 0.16 * rng.random(41))[k][..., None]
    grain = value_noise((size, size), 3, rng)
    fine = (value_noise((size // 32, size), 1, rng) * 255).astype(np.uint8)  # long streaks along the slats
    streaks = np.asarray(Image.fromarray(fine).resize((size, size), Image.BILINEAR), np.float32) / 255
    wood = np.array([0.66, 0.50, 0.37]) * tone * (0.9 + 0.1 * grain[..., None] + 0.08 * streaks[..., None])
    color = np.where(is_slat[..., None], wood, np.array([0.17, 0.12, 0.09]))
    height = is_slat.astype(np.float32) + 0.05 * grain
    rough = np.where(is_slat, 0.62 + 0.1 * grain, 0.95)
    return (Image.fromarray((np.clip(color, 0, 1) * 255).astype(np.uint8)), normal_map(height, 2.0),
            Image.fromarray((rough * 255).astype(np.uint8)))


def regrade():
    """Colour corrections (GRADE) again from the downloaded originals, without asking Poly Haven."""
    for name, (asset, size) in TEXTURES.items():
        src = next((SRC / asset).glob("*_diff_2k.jpg"), None)
        if name not in GRADE or not src:
            continue
        sat, bright = GRADE[name]
        img = ImageEnhance.Brightness(ImageEnhance.Color(Image.open(src).convert("RGB")).enhance(sat)).enhance(bright)
        save_webp(img, WEB / f"{name}_color.webp", size)


def terrazzo(size=1024, seed=3):
    """Light terrazzo with small chips in terracotta, grey, black and white. Tile = 1 m."""
    rng = np.random.default_rng(seed)
    base = np.ones((size, size, 3)) * np.array([0.86, 0.84, 0.80])
    base *= (0.97 + 0.06 * value_noise((size, size), 32, rng))[..., None]
    colors = np.array([[0.70, 0.40, 0.30], [0.55, 0.55, 0.55], [0.15, 0.15, 0.15], [0.97, 0.96, 0.94], [0.80, 0.62, 0.50]])
    yy, xx = np.mgrid[0:size, 0:size]
    for _ in range(2600):
        cx, cy = rng.integers(0, size, 2)
        r = rng.uniform(1.5, 7.0)
        c = colors[rng.integers(0, len(colors))]
        x0, x1, y0, y1 = int(cx - r - 1), int(cx + r + 2), int(cy - r - 1), int(cy + r + 2)
        sub = (slice(max(0, y0), min(size, y1)), slice(max(0, x0), min(size, x1)))
        d = (xx[sub] - cx) ** 2 / (r * rng.uniform(0.6, 1.4)) ** 2 + (yy[sub] - cy) ** 2 / r ** 2
        base[sub][d < 1] = c
    return Image.fromarray((np.clip(base, 0, 1) * 255).astype(np.uint8))


def rust_tile(size=1024, seed=5):
    """Terracotta wall tiles of 7.5 x 30 cm standing upright, stacked in straight rows, with 2 mm joints. Every
    tile its own shade of rust red; a paler, pinkish glaze washes up from its foot, strong on some rows and faint
    on others, so light bands run across the wall. A glossy glaze over a fine mottle. Tile = 1.20 m (16 tiles
    across, 4 rows up)."""
    rng = np.random.default_rng(seed)
    px = size / 1.20
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
    tw, th = 0.075 * px, 0.30 * px
    col = np.floor(xx / tw).astype(int)
    row = np.floor(yy / th).astype(int)
    ids = row * 16 + col
    joint = 0.002 * px + 0.5
    fx, fy = xx % tw, yy % th
    is_tile = (fx > joint) & (fy > joint)
    # Image rows run down the wall: fy is how far below the tile's top edge, so the foot is at fy = th.
    down = fy / th
    tone = rng.random(64)[ids][..., None]
    red = np.array([0.64, 0.41, 0.33]) * (0.86 + 0.22 * tone) + (rng.random(64)[ids][..., None] - 0.5) * np.array([0.05, 0.02, 0.0])
    wash_row = np.array([0.15, 0.85, 0.3, 0.7])[row % 4] * (0.6 + 0.8 * rng.random(64)[ids])
    cloud = 0.55 * value_noise((size, size), 32, rng) + 0.45 * value_noise((size, size), 8, rng)
    wash = np.clip(wash_row * (np.clip((down - 0.15) / 0.85, 0, 1) ** 1.2) * (0.3 + 1.1 * cloud) * 0.85, 0, 1)[..., None]
    pale = np.array([0.86, 0.75, 0.70])
    mottle = (0.94 + 0.10 * value_noise((size, size), 4, rng))[..., None]
    color = (red * (1 - wash) + pale * wash) * mottle
    # The glaze is thinner along the tile's edges: a touch darker there.
    edge = np.minimum(np.minimum(fx, tw - fx), np.minimum(fy, th - fy)) / px
    color *= (0.9 + 0.1 * np.clip(edge / 0.004, 0, 1))[..., None]
    color = np.where(is_tile[..., None], color, np.array([0.50, 0.42, 0.37]))
    height = np.where(is_tile, 1.0 - 0.15 * (1 - np.clip(edge / 0.003, 0, 1)) + 0.03 * cloud, 0.0)
    rough = np.where(is_tile, 0.22 + 0.12 * cloud, 0.85)
    return (Image.fromarray((np.clip(color, 0, 1) * 255).astype(np.uint8)), normal_map(height, 1.6),
            Image.fromarray((np.clip(rough, 0, 1) * 255).astype(np.uint8)))


def microcement(size=1024, seed=19):
    """Micro-cement on walls and floors: a warm grey, softly clouded where the trowel went over it, with a fine
    sandy grain; matt, a little smoother where it was pressed harder. Tile = 2.0 m."""
    rng = np.random.default_rng(seed)
    noise = lambda *cells: sum(w * value_noise((size, size), c, rng) for c, w in cells)
    cloud = noise((256, 0.4), (128, 0.3), (64, 0.2), (32, 0.1))
    sweep = noise((48, 0.6), (16, 0.4))
    grain = noise((2, 0.6), (1, 0.4))
    base = np.array([0.75, 0.725, 0.69])
    shade = 1 + 0.16 * (cloud - 0.5) + 0.07 * (sweep - 0.5) + 0.05 * (grain - 0.5)
    color = base * shade[..., None]
    height = 0.6 * cloud + 0.3 * sweep + 0.1 * grain
    rough = 0.62 + 0.12 * (sweep - 0.5) - 0.08 * (cloud - 0.5)
    return (Image.fromarray((np.clip(color, 0, 1) * 255).astype(np.uint8)), normal_map(height, 3.0),
            Image.fromarray((np.clip(rough, 0, 1) * 255).astype(np.uint8)))


def normal_map(height, strength):
    gy, gx = np.gradient(height)
    n = np.stack([-gx * strength, gy * strength, np.ones_like(gx)], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    return Image.fromarray(((n * 0.5 + 0.5) * 255).astype(np.uint8))


def standard_brick(size=2048, seed=17):
    """Neighbours' facades: standard bricks (21 x 5.3 cm, 1 cm joints) in running bond, light and
    fairly neutral so one texture can be tinted red, brown, yellow, white or grey.
    Tile = 1.76 m: 8 bricks of 22 cm across, 28 courses of 6.3 cm up (an even count, so the bond runs on over the
    tile's edge). Each brick its own shade, sandy, pitted and worn at the edges, the sand mortar set back a little; on
    computers the game gives the mortar its own colour and each brick a shade that never repeats (world/brickSurface.ts)."""
    rng = np.random.default_rng(seed)
    cols, courses = 8, 28
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
    course_h, brick_w = size / courses, size / cols
    joint = 0.01 * size / 1.76
    noise = lambda cell: value_noise((size, size), cell, rng)
    # Hand-pressed edges: the outline wanders by a millimetre or two.
    wob = joint * 0.14
    wx, wy = xx + wob * (2 * noise(32) - 1), yy + wob * (2 * noise(64) - 1)
    course = np.floor(yy / course_h).astype(int) % courses
    shift = (course % 2) * (brick_w / 2)
    col = np.floor(((xx + shift) % size) / brick_w).astype(int) % cols
    k = course * cols + col
    inx, iny = (wx + shift) % brick_w, wy % course_h
    edge = np.minimum(np.minimum(inx, brick_w - joint - inx), np.minimum(iny, course_h - joint - iny))  # pixels inside
    face = np.clip(edge / 2.5 + 0.5, 0, 1)
    round_ = np.clip(edge / 7, 0, 1) ** 0.5
    n = courses * cols
    tone = 0.86 + 0.2 * rng.random(n)
    warm = 0.035 * (rng.random(n) - 0.5)
    lean = rng.random((n, 2)) - 0.5  # bricks sit a hair tilted
    cloud, mottle, grain = noise(64), noise(16), rng.random((size, size))
    fine = 0.5 * noise(4) + 0.5 * grain
    # Pits and drag marks of the clay, and dark grains of sand burnt on.
    own, f1, _ = stones(size, 16, rng)
    wide = 0.06 + 0.2 * rng.random((size // 16) ** 2)  # no two the same size, their outline broken up by the grain
    pit = np.clip((wide[own] - f1 + 0.16 * (noise(4) - 0.5)) * 8, 0, 1) * (rng.random((size // 16) ** 2) < 0.1)[own]
    crease = np.clip((0.035 - np.abs(noise(32) - 0.5)) * 30, 0, 1) * (noise(64) > 0.6)
    shade = tone[k] * (0.89 + 0.13 * cloud + 0.1 * (mottle - 0.5) + 0.12 * (fine - 0.5)) * (1 - 0.24 * pit) * (1 - 0.1 * crease)
    shade *= 0.9 + 0.1 * round_
    hue = np.stack([1 + warm[k], np.full_like(shade, 0.975), 0.95 - warm[k]], -1)
    sand = 0.82 + 0.1 * noise(32) + 0.16 * (fine - 0.5)
    sand *= 0.86 + 0.14 * np.clip(-edge / 3, 0, 1)  # a thin shadow where it meets the brick
    color = 0.87 * shade[..., None] * hue * face[..., None] + (sand[..., None] * np.array([0.97, 0.95, 0.91])) * (1 - face[..., None])
    albedo = Image.fromarray((np.clip(color, 0, 1) * 255).astype(np.uint8))
    tilt = lean[k, 0] * (inx / brick_w - 0.5) + lean[k, 1] * (iny / course_h - 0.5)
    height = face * (1.6 + 1.4 * round_ + 0.5 * tilt + 0.5 * mottle + 0.35 * (fine - 0.5) - 0.9 * pit - 0.35 * crease) + (1 - face) * 0.5 * fine
    normal = normal_map(height, 1.5)
    rough = Image.fromarray((np.clip(np.where(face > 0.5, 0.86 + 0.09 * mottle + 0.05 * pit, 0.97), 0, 1) * 255).astype(np.uint8))
    return albedo, normal, rough


def mixed_brick(size=1024, seed=71):
    """Home 4's rustic brick (tools/kapellenhoek_home.py), in its own colours, untinted: muted red, red-brown and
    pinkish bricks, about a fifth washed near white with lime and a quarter washed in patches, wide pale joints.
    21 x 5 cm bricks with 1.3 cm joints in running bond, 16 across and 56 courses up a tile of 3.52 m, so the
    random mix repeats only every 3.5 m; the noise cells divide the tile, so it has no seam."""
    rng = np.random.default_rng(seed)
    cols, courses = 16, 56
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
    course_h, brick_w = size / courses, size / cols
    joint = 0.013 * size / 3.52
    course = np.floor(yy / course_h).astype(int)
    shift = (course % 2) * (brick_w / 2)
    col = np.floor(((xx + shift) % size) / brick_w).astype(int) % cols
    is_brick = ((yy % course_h) < (course_h - joint)) & (((xx + shift) % brick_w) < (brick_w - joint))
    reds = np.array([[160, 96, 82], [150, 88, 76], [170, 108, 92], [140, 86, 74], [156, 104, 90], [134, 84, 74], [166, 100, 84]]) / 255
    washed = np.array([[218, 206, 196], [206, 195, 186], [226, 216, 206]]) / 255
    n = courses * cols
    pick = rng.random(n)  # per brick: red (< .55), washed in patches (< .8) or washed
    red = reds[rng.integers(0, len(reds), n)] * (0.95 + 0.1 * rng.random(n))[:, None]
    white = washed[rng.integers(0, len(washed), n)] * (0.96 + 0.05 * rng.random(n))[:, None]
    cover = np.where(pick < .55, 0.0, np.where(pick < .8, .45 + .3 * rng.random(n), 1.0))  # how much of it is washed
    k = course * cols + col
    mottle = 0.6 * value_noise((size, size), 32, rng) + 0.4 * value_noise((size, size), 8, rng)
    smear = 0.65 * value_noise((size, size), 16, rng) + 0.35 * value_noise((size, size), 4, rng)
    # The lime lies in patches: where the smear noise is under the brick's cover; a washed brick keeps a little red.
    lime = np.clip((cover[k] * 1.25 - smear) * 4, 0, 1) * np.where(cover[k] >= 1, .9, 1)
    color = red[k] * (1 - lime[..., None]) + white[k] * lime[..., None]
    color = color * (1 - 0.08 * mottle[..., None])
    mortar = np.array([0.84, 0.82, 0.78]) * (0.94 + 0.08 * value_noise((size, size), 4, rng))[..., None]
    color = np.where(is_brick[..., None], color, mortar)
    albedo = Image.fromarray((np.clip(color, 0, 1) * 255).astype(np.uint8))
    normal = normal_map(is_brick.astype(np.float32) + 0.15 * mottle, 2.5)
    rough = Image.fromarray((np.where(is_brick, 0.85 + 0.1 * mottle, 0.97) * 255).astype(np.uint8))
    return albedo, normal, rough


def roof_tiles(size=1024, seed=29):
    """Interlocking roof tiles with a rounded roll (as on most Flemish roofs), light grey so the
    game can tint them clay red, anthracite or brown. Tile = 2.4 m: 8 tiles of 30 cm across,
    8 rows of 30 cm down the slope (at 4 the few light and dark ones made a check over a whole roof); each row overlaps the one below and casts a dark lip."""
    rng = np.random.default_rng(seed)
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
    cell = size / 8
    u = (xx % cell) / cell  # across one tile, 0..1
    v = (yy % cell) / cell  # down one tile, 0..1 (the row's lower edge at 1)
    row = np.floor(yy / cell).astype(int)
    colm = np.floor(xx / cell).astype(int)
    roll = np.sin(np.pi * np.clip((u - 0.55) / 0.45, 0, 1)) * 0.6 + np.sin(np.pi * u) * 0.25
    height = roll + v * 0.5
    tone = 0.5 + 0.55 * (rng.random(64)[(row % 8) * 8 + colm % 8] - 0.5)
    shade = 0.68 + 0.12 * tone + 0.3 * roll
    lip = np.clip((v - 0.9) / 0.1, 0, 1)  # the overlap: the row below lies in its shadow
    shade = shade * (1 - 0.45 * lip) * (1 - 0.1 * value_noise((size, size), 16, rng))
    albedo = Image.fromarray((np.clip(np.stack([shade] * 3, -1) * np.array([1.0, 0.98, 0.96]), 0, 1) * 255).astype(np.uint8))
    normal = normal_map(height * 6, 0.75)
    rough = Image.fromarray(((0.7 + 0.2 * value_noise((size, size), 8, rng)) * 255).astype(np.uint8))
    return albedo, normal, rough


def stones(size, cell, rng, jitter=0.9):
    """Crushed stone packed in a tile that repeats, one stone to a cell of `cell` pixels (a Voronoi pattern of jittered
    points): each pixel's stone (its number), the distance to that stone's middle and to the gap beside it, in cells."""
    n = size // cell
    px, py = 0.5 + jitter * (rng.random((n, n)) - 0.5), 0.5 + jitter * (rng.random((n, n)) - 0.5)
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32) / cell
    cx, cy = np.floor(xx).astype(int), np.floor(yy).astype(int)
    f1 = np.full((size, size), 9.0, np.float32)
    f2 = f1.copy()
    own = np.zeros((size, size), int)
    for dy in (-1, 0, 1):
        for dx in (-1, 0, 1):
            gx, gy = (cx + dx) % n, (cy + dy) % n
            d = np.hypot(cx + dx + px[gy, gx] - xx, cy + dy + py[gy, gx] - yy).astype(np.float32)
            near = d < f1
            f2 = np.where(near, f1, np.minimum(f2, d))
            own = np.where(near, gy * n + gx, own)
            f1 = np.where(near, d, f1)
    return own, f1, (f2 - f1) / 2


# What crushed stone in a Belgian road looks like once the binder has worn off it: grey porphyry, brown sandstone, pale
# quartz, dark basalt (colours next to the surface's own middle tone).
STONES = np.array([[1.0, 1.0, 1.0], [1.12, 1.08, 1.0], [1.06, 1.0, 0.9], [0.86, 0.87, 0.89], [1.16, 1.14, 1.09], [0.95, 0.9, 0.84]])


def aggregate(size, cells, rng):
    """Stones of several sizes pressed into each other (`cells`: pixels and the share of stones that show), and what is
    between them: the colour next to 1, how far each pixel stands up (0 the binder, 1 a stone's face) and the gaps."""
    color = np.ones((size, size, 3))
    up = np.zeros((size, size))
    for cell, share in cells:
        own, f1, gap = stones(size, cell, rng)
        count = (size // cell) ** 2
        kind = rng.choice(len(STONES), count, p=[0.38, 0.14, 0.16, 0.22, 0.03, 0.07])
        tone = 0.84 + 0.24 * rng.random(count)
        tall = 0.6 + 0.4 * rng.random(count)
        shows = rng.random(count) < share
        face = np.clip(gap * 7 - 0.25, 0, 1) * np.clip((0.62 - f1) * 6, 0, 1) * shows[own]
        color = color * (1 - face[..., None]) + (STONES[kind] * tone[:, None])[own] * face[..., None]
        up = np.maximum(up, face * tall[own])
    return color, up


def asphalt(size=2048, seed=41):
    """Asphalt some years old (Molenhoek's carriageway and its red cycle lanes, the village's asphalt streets): crushed
    stone of 5 to 14 mm standing out of dark binder, the binder worn off the stones' faces. Light and neutral so the game
    can tint it grey or red. Tile = 2 m: a pixel a millimetre. The patches, stains and silt over metres come from the game
    (web/src/world/streetSurface.ts), so they don't repeat with the texture."""
    rng = np.random.default_rng(seed)
    color, up = aggregate(size, [(16, 0.55), (8, 0.75), (4, 0.6)], rng)
    grit = rng.random((size, size)) - 0.5
    worn = 0.5 * value_noise((size, size), 128, rng) + 0.5 * value_noise((size, size), 32, rng)
    binder = 0.47 + 0.07 * grit
    face = 0.69 + 0.06 * grit + 0.08 * (worn - 0.5)
    tone = binder + (face - binder) * np.clip(up * (0.75 + 0.5 * worn), 0, 1)
    albedo = tone[..., None] * color * np.array([1.0, 0.99, 0.975])
    albedo *= 0.694 / albedo.mean()  # as light as it was: the tints that use it keep their tone
    rough = 0.95 - 0.13 * up + 0.04 * grit
    return (Image.fromarray((np.clip(albedo, 0, 1) * 255).astype(np.uint8)), normal_map(up + 0.12 * grit, 1.1),
            Image.fromarray((np.clip(rough, 0, 1) * 255).astype(np.uint8)))


def road_concrete(size=2048, seed=53):
    """Concrete road slabs as Kapellenhoek, Kapelleweg and Briel have them: after decades of traffic the cement skin is
    gone in places and the gravel in it shows, brown, grey and pale, 4 to 16 mm, between sandy mortar with pores; brushed
    across. Light and neutral, for the game to tint. Tile = 2 m: a pixel a millimetre. The slabs, joints and cracks come
    from web/src/world/roadDetail.ts, the stains and bald patches over metres from web/src/world/streetSurface.ts."""
    rng = np.random.default_rng(seed)
    noise = lambda *cells: sum(w * value_noise((size, size), c, rng) for c, w in cells)
    color, up = aggregate(size, [(16, 0.5), (8, 0.55)], rng)
    worn = np.clip((noise((128, 0.45), (32, 0.35), (16, 0.2)) - 0.36) * 2.6, 0, 1)
    show = np.clip(up * worn * 1.25, 0, 1)
    sand = 0.5 * value_noise((size, size), 2, rng) + 0.5 * rng.random((size, size)) - 0.5
    streaks = np.asarray(Image.fromarray((value_noise((size, size // 64), 2, rng) * 255).astype(np.uint8)).resize((size, size), Image.BILINEAR), np.float32) / 255 - 0.5
    pores = np.clip((noise((4, 0.6), (8, 0.4)) - 0.8) * 9, 0, 1)
    mortar = 0.79 + 0.16 * sand + 0.05 * streaks - 0.07 * worn
    albedo = mortar[..., None] * np.array([1.0, 0.985, 0.95])
    albedo = albedo * (1 - show[..., None]) + 0.7 * (0.55 + 0.45 * color) * color * show[..., None]
    albedo *= (1 - 0.4 * pores)[..., None]
    albedo *= 0.753 / albedo.mean()
    height = 0.7 * show - 0.9 * pores + 0.12 * streaks + 0.16 * sand
    rough = 0.93 - 0.1 * show + 0.04 * pores
    return (Image.fromarray((np.clip(albedo, 0, 1) * 255).astype(np.uint8)), normal_map(height, 1.3),
            Image.fromarray((np.clip(rough, 0, 1) * 255).astype(np.uint8)))


def street_pavers(size=2048, seed=83):
    """The streets' pavements as most of the village has them: plain concrete pavers of 30 x 20 cm in stretcher bond, the
    courses across the pavement (along u), weathered: fine sand and dark grains in the face, corners worn round, chips,
    dirt creeping in from sunken joints of uneven width, every paver its own tone and lying a hair out of level. Neutral
    and light, for the game to tint. Tile = 2.4 m: 8 pavers along u, 12 courses along v. web/src/world/streetSurface.ts
    knows these courses: change both together."""
    rng = np.random.default_rng(seed)
    noise = lambda *cells: sum(w * value_noise((size, size), c, rng) for c, w in cells)
    cols, rows = 8, 12
    px = size / 2.4
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
    cw, ch = size / cols, size / rows
    row = np.minimum(np.floor(yy / ch).astype(int), rows - 1)
    u = (xx + (row % 2) * (cw / 2)) % size
    col = np.floor(u / cw).astype(int) % cols
    own = row * cols + col
    iu, iv = u % cw, yy - row * ch
    du, dv = np.minimum(iu, cw - iu), np.minimum(iv, ch - iv)
    # The edge: a rounded corner, chipped and uneven by a millimetre or two.
    r = 0.012 * px
    corner = r - np.hypot(np.clip(r - du, 0, None), np.clip(r - dv, 0, None))
    edge = np.where((du < r) & (dv < r), corner, np.minimum(du, dv)) / px * 1000  # mm
    edge = edge - 2.4 * noise((32, 0.5), (8, 0.5)) - 5 * np.clip(noise((64, 0.5), (16, 0.5)) - 0.68, 0, 1) * 4
    face = np.clip((edge - 0.9) / 4.0, 0, 1)
    tone = rng.random(cols * rows)[own]
    warm = (rng.random(cols * rows)[own] - 0.5)[..., None] * np.array([0.022, 0.0, -0.026])
    grains = 0.5 * value_noise((size, size), 2, rng) + 0.5 * rng.random((size, size))
    light, dark = np.clip((grains - 0.72) * 5, 0, 1), np.clip((0.27 - grains) * 5, 0, 1)
    patina = noise((128, 0.5), (32, 0.3), (16, 0.2))
    creep = np.exp(-np.clip(edge, 0, None) / 14) * (0.35 + 0.9 * patina)
    top = 0.73 + 0.13 * (tone - 0.5) - 0.16 * (patina - 0.5) + 0.1 * light - 0.14 * dark + 0.05 * (grains - 0.5)
    top = top[..., None] * (np.array([1.0, 0.985, 0.955]) + warm) * (1 - 0.3 * creep[..., None])
    sand = (0.3 + 0.12 * noise((4, 0.6), (2, 0.4)))[..., None] * np.array([1.0, 0.94, 0.82])
    albedo = sand * (1 - face[..., None]) + top * face[..., None]
    albedo *= 0.66 / albedo.mean()
    tilt = (rng.random(cols * rows)[own] - 0.5) * (iu / cw - 0.5) + (rng.random(cols * rows)[own] - 0.5) * (iv / ch - 0.5)
    height = 2.2 * face + 2.0 * tilt * face + 0.14 * light - 0.2 * dark + 0.2 * (patina - 0.5)
    rough = 0.97 - 0.1 * face + 0.05 * (patina - 0.5)
    return (Image.fromarray((np.clip(albedo, 0, 1) * 255).astype(np.uint8)), normal_map(height, 1.2),
            Image.fromarray((np.clip(rough, 0, 1) * 255).astype(np.uint8)))


def clinker(size=2048, seed=61):
    """Concrete clinker pavers as Smetlede's church square and main street have them: 22 x 11 cm in stretcher
    bond, the courses along u, grey with fine light and dark grains in the face, a small chamfer and sanded
    joints; each paver a little lighter or darker than the next, a faint patina over them. Neutral and light, for
    the game to tint (the square, its parking bays and their light edging). Tile = 2.2 m: 10 pavers along u and
    20 courses along v; made at 2048 pixels and saved at half that, so the grains are soft."""
    rng = np.random.default_rng(seed)
    px = size / 2.2
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
    ch, cw = 0.11 * px, 0.22 * px
    course = np.floor(yy / ch).astype(int)
    u = (xx + (course % 2) * (cw / 2)) % size
    col = np.floor(u / cw).astype(int) % 10
    # Distance (px) to the paver's nearest edge: the joint, then the chamfer.
    edge = np.minimum(np.minimum(u % cw, cw - (u % cw)), np.minimum(yy % ch, ch - (yy % ch)))
    joint = edge < 2.4
    bevel = np.clip((edge - 2.4) / 5.6, 0, 1)
    tone = rng.random(20 * 10)[(course % 20) * 10 + col]
    grains = 0.6 * value_noise((size, size), 2, rng) + 0.4 * rng.random((size, size))
    light = np.clip((grains - 0.7) * 6, 0, 1)
    dark = np.clip((0.3 - grains) * 6, 0, 1)
    fine = rng.random((size, size)) - 0.5
    patina = 0.6 * value_noise((size, size), 64, rng) + 0.4 * value_noise((size, size), 16, rng)
    face = 0.71 + 0.1 * (tone - 0.5) - 0.06 * (patina - 0.5) + 0.012 * fine + 0.12 * light - 0.16 * dark
    face = face * (0.86 + 0.14 * bevel)  # the chamfer catches less light
    sand = 0.34 + 0.06 * value_noise((size, size), 3, rng)
    color = np.where(joint, sand, face)[..., None] * np.array([1.0, 1.0, 0.985])
    height = bevel + 0.05 * light - 0.04 * dark + 0.02 * fine
    rough = np.where(joint, 0.98, 0.86 + 0.06 * (patina - 0.5) - 0.05 * light)
    return (Image.fromarray((np.clip(color, 0, 1) * 255).astype(np.uint8)), normal_map(height, 2.2),
            Image.fromarray((np.clip(rough, 0, 1) * 255).astype(np.uint8)))


def bricks(sizes):
    """The long brick: its colour, normal and roughness maps with sandy joints (the neighbours' and the old house's
    brick), and its colour map with grey joints (some of the village's houses); the normal and roughness maps are the
    same for both. The main house's own brick: tools/house_brick.py."""
    albedo, normal, rough, _ = brick()
    save_webp(albedo, WEB / "brick_color.webp", 2048, 88)
    save_webp(normal, WEB / "brick_normal.webp", 2048, 90)
    save_webp(rough, WEB / "brick_rough.webp", 1024)
    albedo, _, _, _ = brick(mortar=MORTAR_GREY)
    save_webp(albedo, WEB / "brick_grey_color.webp", 2048, 88)
    sizes["brick"] = sizes["brick_grey"] = 1.8


def generated(sizes):
    """The textures made here (no downloads); adds their real sizes in metres to `sizes`."""
    bricks(sizes)
    save_webp(terrazzo(), WEB / "terrazzo_color.webp", 1024)
    sizes["terrazzo"] = 1.0
    for name in SURFACES:
        surface(name, sizes)


# Generated surfaces with a colour, normal and roughness map: how they are made, the real size of
# one texture tile in metres and the colour map's size in pixels (the floor tiles' 4.8 m need 2048);
# a fourth number is the normal map's size where 1024 would only add download (the road's fine grit).
SURFACES = {"nb_brick": (standard_brick, 1.76, 2048), "roof_tiles": (roof_tiles, 2.4, 1024),
            "floor_tile": (large_tile, 4.8, 2048), "cladding": (slats, 1.8, 1024), "asphalt": (asphalt, 2.0, 2048),
            "road_concrete": (road_concrete, 2.0, 2048),
            "street_pavers": (street_pavers, 2.4, 2048), "clinker": (clinker, 2.2, 1024),
            "mixed_brick": (mixed_brick, 3.52, 1024, 512), "rust_tile": (rust_tile, 1.2, 1024),
            "microcement": (microcement, 2.0, 1024, 512)}


# The streets and the houses' brick, at a millimetre a pixel on a computer (halves).
FINE = {"asphalt", "road_concrete", "street_pavers", "nb_brick"}


def surface(name, sizes):
    make, tile, px, *normal_px = SURFACES[name]
    albedo, normal, rough = make()
    save_webp(albedo, WEB / f"{name}_color.webp", px, 86)
    save_webp(normal, WEB / f"{name}_normal.webp", normal_px[0] if normal_px else 1024, 88)
    save_webp(rough, WEB / f"{name}_rough.webp", 512)
    sizes[name] = tile


def sky():
    files = api(f"files/{HDRI}")
    url = files["hdri"]["2k"]["hdr"]["url"]
    src = fetch(url, SRC / "hdri" / Path(url).name)
    ENV.mkdir(parents=True, exist_ok=True)
    (ENV / "sky_2k.hdr").write_bytes(src.read_bytes())
    print("sky        <-", HDRI, f"({src.stat().st_size // 1024} KB)")


def halves(names=None):
    """Every web texture (or those of the surfaces `names`) again at half size in textures/half/, for phones and
    tablets: a quarter of the graphics memory and of the download. Made here rather than in the browser, where
    shrinking them through a canvas is the one step only phones took (and iPhones showed black walls)."""
    (WEB / "half").mkdir(exist_ok=True)
    for src in sorted(WEB.glob("*.webp")):
        if names and src.stem.rsplit("_", 1)[0] not in names:
            continue
        img = Image.open(src)
        img.load()
        # Their 2048 pixels are for a computer's screen: a phone keeps the 512 it had.
        part = 4 if img.width == 2048 and src.stem.rsplit("_", 1)[0] in FINE else 2
        half = img.resize((max(1, img.width // part), max(1, img.height // part)), Image.LANCZOS)
        half.save(WEB / "half" / src.name, "WEBP", quality=86, method=6, exact=True)
    total = sum(p.stat().st_size for p in (WEB / "half").glob("*.webp")) // 1024
    print(f"half-size textures: {total} KB")


def main():
    WEB.mkdir(parents=True, exist_ok=True)
    if "--halves" in sys.argv:  # only remake the half-size copies
        halves()
        return
    if "--only" in sys.argv:  # one generated surface, e.g. --only floor_tile (and its half-size copies alone)
        name = sys.argv[sys.argv.index("--only") + 1]
        sizes = json.loads((WEB / "sizes.json").read_text(encoding="utf-8"))
        bricks(sizes) if name == "brick" else surface(name, sizes)
        (WEB / "sizes.json").write_text(json.dumps(sizes, indent=1), encoding="utf-8")
        halves({"brick", "brick_grey"} if name == "brick" else {name})
        return
    for flag, name, *how in (("--lawn", "grass", LAWN_SIDE, LAWN_MEAN), ("--litter", "litter", LITTER_SIDE, LITTER_MEAN, 0.12)):
        if flag in sys.argv:  # only the lawn (rendered by tools/lawn.py) or only the woods' leaves (tools/litter.py)
            sizes = json.loads((WEB / "sizes.json").read_text(encoding="utf-8"))
            sizes[name] = rendered(sys.argv[sys.argv.index(flag) + 1], name, *how)
            (WEB / "sizes.json").write_text(json.dumps(sizes, indent=1), encoding="utf-8", newline="\n")
            halves({name})
            return
    if "--grass" in sys.argv:  # the lawn as it was, a photo (ambientCG)
        sizes = json.loads((WEB / "sizes.json").read_text(encoding="utf-8"))
        ambient_cg(sizes)
        (WEB / "sizes.json").write_text(json.dumps(sizes, indent=1), encoding="utf-8")
        halves(set(AMBIENTCG))
        return
    if "--generated" in sys.argv:
        sizes = json.loads((WEB / "sizes.json").read_text(encoding="utf-8"))
        regrade()
    else:
        meta = api("assets?t=textures")
        sizes = poly_haven(meta)
        ambient_cg(sizes)
    generated(sizes)
    if "--generated" not in sys.argv:
        sky()
    (WEB / "sizes.json").write_text(json.dumps(sizes, indent=1), encoding="utf-8")
    total = sum(p.stat().st_size for p in WEB.glob("*.webp")) // 1024
    print(f"web textures: {total} KB")
    halves()


if __name__ == "__main__":
    main()
