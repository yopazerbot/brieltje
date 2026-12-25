"""One roof, one colour: the open-data houses' roofs without the light of the aerial photo their colours were read from.

  BRIELTJE_GEO=<open geodata> tools/.venv python tools/roof_colours.py [--look | --out <folder>]

tools/neighbours.py takes each roof part's colour from the open aerial photo as it is. There the sun stands in the south: a
slope turned to it is pale and warm, the one turned away nearly black. Where a part is a single slope, that light became the
colour of its tiles: 130 houses had one side more than twice as bright as the other, some nearly white, and in the game's own
sun those glared.

What a slope shows is its colour times the light it gets, and the light depends only on how the slope is turned:

  seen = colour * (sun * max(0, slope . sun's way) + sky * (1 + slope's height) / 2) + haze

The sun's way, its share against the sky's and the haze are the same for the whole photo. They are found from the two sides
of the gables, which have the same tiles. Then every slope gives its colour, and parts of a house that agree get one.
Solar panels (dark and blue on the sunny side) lose from the other side.

Last, the colours are held to what tiles have: on the line from slate over brown to terracotta, and the paler, the greyer
(sheets and roofs the photo's glare lies over). Their level on the whole is a set one, so a second run changes nothing.

The flat roofs (`nb_roof` blocks) are read the same way, by the light of a level face: dark bitumen, gravel, pale sheets.
Until 25 Dec 2026 a house's number drew one of three.

Writes a roof's `tiles` and a flat roof's `tint` in web/src/data/village.json and house_shell.json in place (--look: only
says what it would do; --out: writes both into that folder). Run it after tools/refit_roofs.py and tools/flat_lids.py.
"""
import json
import math
import sys
from pathlib import Path

import numpy as np
import shapely
from PIL import Image, ImageDraw
from shapely.geometry import Polygon
from shapely.strtree import STRtree

sys.path.insert(0, str(Path(__file__).resolve().parent))
import neighbours as N  # noqa: E402  the photo, and the way between the map's metres and the game's
from straighten_pavings import RING, VILLAGE  # noqa: E402

LOOK = "--look" in sys.argv
OUT = Path(sys.argv[sys.argv.index("--out") + 1]) if "--out" in sys.argv else None
EDGE = 0.55            # m: this far from a slope's edges the photo is read (gutters, ridge tiles, the neighbour's roof)
LEAST = 24             # pixels (of 25 cm) a slope needs
SAME = 0.55            # parts of one house whose colours differ less than this (natural logarithm of the brightness) get one
HUE = 0.30             # and whose red against blue differs less than this
DARKEST, LIGHTEST = 0.022, 0.34  # the tint's brightness, linear
LEVEL = 0.07           # the middle one's: a little over the hand-made houses' (0.05), whose slates and tiles were matched by eye
GREY = 0.66            # this share of the roofs, the least red ones, is grey (one clear hump in their hues; the red ones lie apart)
SLATE = (0.0, -0.05)   # that grey: ln(red / green), ln(green / blue); a trace of blue
CLAY = (1.05, 0.60)    # terracotta
PURE = 1.5             # the photo's colours are paler than the tiles by its haze
STRAY = 0.25           # this much is kept of how far a colour lies off the line between the two
AS_GRAVEL = 0.554 / 0.398  # a flat roof is drawn with the gravel's picture, darker by this than the tiles'
RED = np.array([0.2126, 0.7152, 0.0722])


def linear(c):
    c = np.asarray(c, float) / 255
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def hexed(c):
    c = np.clip(np.asarray(c, float), 0, 1)
    s = np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)
    return "#%02x%02x%02x" % tuple(int(round(v * 255)) for v in s)


def of_hex(h):
    return linear([int(h[i:i + 2], 16) for i in (1, 3, 5)])


def ramp(v, a, b):
    return min(1.0, max(0.0, (v - a) / (b - a)))


def tile(c):
    """The tile's colour nearest to `c`: on the line from slate to terracotta, or a little off it; the paler, the greyer."""
    y = float(c @ RED)
    v, a, d = np.array([math.log(c[0] / c[1]), math.log(c[1] / c[2])]), np.array(SLATE), np.array(CLAY) - np.array(SLATE)
    t = float((v - a) @ d / (d @ d))
    off = v - a - t * d
    t = min(1.0, max(-0.04, t * PURE))
    t *= 1 - 0.75 * ramp(y, 0.10, 0.20) * (1 - ramp(t, 0.4, 0.7))  # a pale sheet, but not an orange tile
    t *= 1 - 0.75 * ramp(y, 0.20, 0.28)
    red, blue = a + t * d + off * STRAY * min(1.0, 0.15 / max(1e-6, float(np.hypot(*off))))
    c = np.array([math.exp(red), 1.0, math.exp(-blue)])
    return c * y / (c @ RED)


def covering(c):
    """A flat roof's colour: a grey, hardly warmer or cooler."""
    y = min(max(float(c @ RED), DARKEST), LIGHTEST)
    a, b = (min(0.12, max(-0.06, 0.5 * math.log(v))) for v in (c[0] / c[1], c[1] / c[2]))
    c = np.array([math.exp(a), 1.0, math.exp(-b)])
    return c * y / (c @ RED)


def slopes(r):
    """A roof part's slopes: (their outline from above, the way each faces as a unit vector with y up). Its corners go
    round from the ridge's side: RoofSpec in web/src/world/houseData.ts."""
    p = [np.array(q, float) for q in r["p"]]
    if len(p) != 4:
        return []
    along, across = np.linalg.norm(p[1] - p[0]), np.linalg.norm(p[3] - p[0])
    if not r.get("fixed") and along < across:  # the ridge runs the long way
        p = p[1:] + p[:1]
        along, across = across, along
    rise = r["ridge"] - r["y"]
    if across < 0.5 or rise < 0.25:
        return []
    v = (p[3] - p[0]) / np.linalg.norm(p[3] - p[0])
    facing = lambda k, way: np.array([-way[0] * k, 1, -way[1] * k]) / math.sqrt(1 + k * k)
    if r.get("shape") == "shed":
        return [(Polygon(p), facing(rise / across, v))]
    m0, m1 = (p[0] + p[3]) / 2, (p[1] + p[2]) / 2
    k = rise / (across / 2)
    one, two = [p[0], p[1], m1, m0], [m0, m1, p[2], p[3]]
    if r.get("shape") == "hip":  # its ends slope the other way: the middle only
        u, cut = (p[1] - p[0]) / along, min(across / 2, along * 0.4)
        one, two = [p[0] + u * cut, p[1] - u * cut, m1 - u * cut, m0 + u * cut], [m0 + u * cut, m1 - u * cut, p[2] - u * cut, p[3] + u * cut]
    return [(Polygon(one), facing(k, v)), (Polygon(two), facing(k, -v))]


class Photo:
    def __init__(self):
        self.o = N.Ortho()
        _, _, way = N.model_frame()
        self.inv = np.linalg.inv(np.array([[way[0], way[1]], [way[2], way[3]]]))
        self.off = np.array([way[4], way[5]])

    def seen(self, poly):
        """The middle colour of a polygon of the game in the photo, linear; and how many pixels."""
        poly = poly.buffer(-EDGE)
        if poly.is_empty or poly.geom_type != "Polygon":
            return None, 0
        q = shapely.transform(poly, lambda a: (a - self.off) @ self.inv.T)
        o, (x0, y0, x1, y1) = self.o, q.bounds
        c0, r0 = int((x0 - o.x0) * o.k), int((o.y1 - y1) * o.k)
        c1, r1 = int((x1 - o.x0) * o.k) + 2, int((o.y1 - y0) * o.k) + 2
        if c0 < 0 or r0 < 0 or c1 > o.rgb.shape[1] or r1 > o.rgb.shape[0]:
            return None, 0
        mask = Image.new("L", (c1 - c0, r1 - r0), 0)
        ImageDraw.Draw(mask).polygon([((x - o.x0) * o.k - c0, (o.y1 - y) * o.k - r0) for x, y in q.exterior.coords], fill=255)
        px = o.rgb[r0:r1, c0:c1][np.asarray(mask) > 0].astype(float)
        green = (px[:, 1] > px[:, 0] + 6) & (px[:, 1] > px[:, 2] + 6)  # a tree over it
        px = px[~green]
        return (linear(np.median(px, axis=0)), len(px)) if len(px) >= LEAST else (None, 0)


def light(way, k):
    """What a slope facing `way` gets of the photo's light, per colour. k: the sun's azimuth and height, and its share per colour."""
    sun = np.array([math.cos(k[1]) * math.cos(k[0]), math.sin(k[1]), math.cos(k[1]) * math.sin(k[0])])
    return np.exp(k[2:5]) * max(0.0, float(way @ sun)) + (1 + way[1]) / 2


def fit(pairs):
    """The photo's sun and haze, from pairs of slopes with the same tiles: ((seen, way), (seen, way))."""
    A, Wa, B, Wb = (np.array(v) for v in zip(*[(a, wa, b, wb) for (a, wa), (b, wb) in pairs]))

    def off(k):
        sun = np.array([math.cos(k[1]) * math.cos(k[0]), math.sin(k[1]), math.cos(k[1]) * math.sin(k[0])])
        la, lb = (np.exp(k[2:5]) * np.maximum(0, W @ sun)[:, None] + (1 + W[:, 1:2]) / 2 for W in (Wa, Wb))
        haze = np.exp(k[5:8])
        ra, rb = np.log(np.maximum(A - haze, 1e-3) / la), np.log(np.maximum(B - haze, 1e-3) / lb)
        d = np.abs(ra - rb)
        return float(np.mean(d / (1 + d)))  # one pair with solar panels doesn't pull

    best = None
    for az in np.linspace(-math.pi, math.pi, 25)[:-1]:
        for up in (0.5, 0.8):
            k = np.array([az, up, 1.2, 1.0, 0.6, math.log(0.02), math.log(0.02), math.log(0.025)])
            v = off(k)
            if best is None or v < best[0]:
                best = (v, k)
    v, k = best
    step = np.array([0.2, 0.15, 0.3, 0.3, 0.3, 0.4, 0.4, 0.4])
    while step.max() > 0.004:  # each number in turn, ever finer
        better = False
        for i in range(len(k)):
            for s in (step[i], -step[i]):
                t = k.copy()
                t[i] += s
                if i > 4 and t[i] > math.log(0.06):
                    continue
                w = off(t)
                if w < v - 1e-9:
                    v, k, better = w, t, True
        if not better:
            step *= 0.6
    return k, v


def houses(roofs):
    """The roof parts of each house: they touch, and stand on the same ground."""
    P = [Polygon(r["p"]).buffer(0.05) for r in roofs]
    tree, mine = STRtree(P), [-1] * len(P)
    out = []
    for i in range(len(P)):
        if mine[i] >= 0:
            continue
        group, todo = [i], [i]
        mine[i] = len(out)
        while todo:
            a = todo.pop()
            for b in map(int, tree.query(P[a])):
                if mine[b] < 0 and roofs[b].get("wall") == roofs[a].get("wall") and abs(roofs[a].get("base", 0) - roofs[b].get("base", 0)) < 0.05 and P[a].intersection(P[b]).area > 0.05:
                    mine[b] = len(out)
                    group.append(b)
                    todo.append(b)
        out.append(group)
    return out


def main():
    photo = Photo()
    files = [Path(VILLAGE), Path(RING)]
    data = [json.loads(f.read_text(encoding="utf-8")) for f in files]
    sets = [d["roofs"] if "roofs" in d else d["surroundings"]["roofs"] for d in data]
    read = []  # per file, per part: [(seen, way, pixels)]
    for roofs in sets:
        read.append([[(c, way, n) for poly, way in slopes(r) for c, n in [photo.seen(poly)] if c is not None] for r in roofs])
    pairs = [((s[0][0], s[0][1]), (s[1][0], s[1][1])) for parts in read for s in parts if len(s) == 2 and min(s[0][2], s[1][2]) > 60]
    k, err = fit(pairs)
    north = np.linalg.inv(photo.inv)[:, 1]
    sun = np.array([math.cos(k[0]), math.sin(k[0])])
    compass = math.degrees(math.atan2(sun[0] * north[1] - sun[1] * north[0], sun @ north))
    print(f"{len(pairs)} gables; the photo's sun: {(-compass) % 360:.0f} degrees from the north or its mirror {compass % 360:.0f}, {math.degrees(k[1]):.0f} up; "
          f"sun against sky {np.exp(k[2:5]).round(2)}, haze {np.exp(k[5:8]).round(3)}, the two sides differ {err:.3f}")
    haze = np.exp(k[5:8])

    def colour(sides):
        """The tiles' colour from a part's slopes: the two sides' middle, or the lighter-lit one's when the sunny side is darker (solar panels)."""
        got = []
        for c, way, n in sides:
            got.append((np.maximum(c - haze, 1.5e-3) / light(way, k), way, n))
        if len(got) == 2:
            (a, wa, na), (b, wb, nb) = got
            sunny = light(wa, k)[1] > light(wb, k)[1]
            hot, cold = (a, b) if sunny else (b, a)
            if hot @ RED < 0.62 * (cold @ RED) and hot[2] > hot[0]:
                return cold, nb if sunny else na
            return np.exp((np.log(a) * na + np.log(b) * nb) / (na + nb)), na + nb
        return (got[0][0], got[0][2]) if got else (None, 0)

    found = [[colour(s) for s in parts] for parts in read]
    # The photo's white: most roofs here are grey slates and grey concrete tiles, so the middle of the least red ones is grey.
    all_ = np.array([c for f in found for c, _ in f if c is not None])
    size = np.array([n for f in found for c, n in f if c is not None])
    warm = np.log(all_[:, 0] / all_[:, 2])
    grey = np.exp(np.median(np.log(all_[(size > 150) & (warm < np.quantile(warm[size > 150], GREY))]), axis=0))
    white = np.array([math.exp(SLATE[0]), 1.0, math.exp(-SLATE[1])]) / grey
    scale = LEVEL / float(np.median((all_ * white) @ RED))
    found = [[(None if c is None else c * white * scale, n) for c, n in f] for f in found]
    changed = 0
    log = []
    for roofs, f in zip(sets, found):
        for group in houses(roofs):
            left = sorted((i for i in group if f[i][0] is not None), key=lambda i: -f[i][1])
            while left:
                head = left[0]
                same = [i for i in left if abs(math.log((f[i][0] @ RED) / (f[head][0] @ RED))) < SAME
                        and abs(math.log(f[i][0][0] / f[i][0][2]) - math.log(f[head][0][0] / f[head][0][2])) < HUE]
                size = sum(f[i][1] for i in same)
                c = np.exp(sum(np.log(f[i][0]) * f[i][1] for i in same) / size)
                c = tile(c * (min(max(c @ RED, DARKEST), LIGHTEST) / (c @ RED)))
                for i in same:
                    new = hexed(c)
                    log.append((roofs[i], roofs[i].get("tiles"), new, f[i][1]))
                    changed += new != roofs[i].get("tiles")
                    roofs[i]["tiles"] = new
                left = [i for i in left if i not in same]
    L = lambda h: of_hex(h) @ RED
    ends = lambda v: [round(float(np.quantile(v, q)), 3) for q in (0.02, 0.1, 0.5, 0.9, 0.98)]
    print(f"{changed} of {sum(map(len, sets))} parts change; brightness (2, 10, 50, 90, 98 %): {ends([L(a) for _, a, _, _ in log if a])} -> {ends([L(b) for _, _, b, _ in log])}")
    two = lambda roofs, key: sum(1 for g in houses(roofs) if len(g) > 1 and (lambda v: (max(v) + 0.02) / (min(v) + 0.02) > 2)([L(key(roofs[i])) for i in g if key(roofs[i])] or [1]))
    print("houses with one part over twice as bright as another now:", sum(two(r, lambda q: q.get("tiles")) for r in sets))
    flat = []
    for d in data:
        for p in (d if "roofs" in d else d["surroundings"])["prisms"]:
            if p["m"] != "nb_roof" or p.get("lm"):
                continue
            p.pop("tint", None)
            c, _ = photo.seen(Polygon(p["p"][0]))
            if c is not None:
                p["tint"] = hexed(covering(np.maximum(c - haze, 1.5e-3) / light(np.array([0.0, 1.0, 0.0]), k) * white * scale * AS_GRAVEL))
            flat.append(p.get("tint"))
    print(f"{sum(1 for t in flat if t)} of {len(flat)} flat roofs read; brightness {ends([L(t) for t in flat if t])}")
    if not LOOK:
        for f, d in zip(files, data):
            (OUT / f.name if OUT else f).write_text(json.dumps(d, ensure_ascii=False, separators=(",", ":")), encoding="utf-8", newline="")


if __name__ == "__main__":
    main()
