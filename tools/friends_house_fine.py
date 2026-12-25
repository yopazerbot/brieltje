"""The friends' house, what only a computer draws of its outside (Medium and up; web/src/world/houseFine.ts): the garden
furniture with every edge worn, lamps, glass balustrades, plants in pots, the roof's panels, and lights in the weeks round Christmas.

  tools/.venv/Scripts/python.exe tools/friends_house_fine.py

Run it after tools/friends_house.py, whose data/friends_house.json says where the house stands and where its furniture,
beds and lamps are (that tool also makes the plain shapes these pieces take the place of, and the blocks one walks against).
It writes web/public/models/friends_house_fine.glb (tools/glb_out.py): a number a corner says what it is made of, a row of the
palette in the root's extras (colour, kind, roughness, metalness); wood, cloth, stone and leaves are drawn by the game.

The frame is that of tools/friends_house.py: u along the front, v into the house, y over the floor. Everything is made
here from plain shapes (tools/sparrenhof_kit.py); nothing personal, no names, numbers or brands.
"""
import json
import math
import random
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from glb_out import write  # noqa: E402
from sparrenhof_kit import Kit, Palette, unit  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "web/public/models/friends_house_fine.glb"
HOUSE = json.loads((ROOT / "data/friends_house.json").read_text(encoding="utf-8"))
SITE = HOUSE["site"]
AT = SITE["furniture"]
A, T, N = (np.array(HOUSE["frame"][k], float) for k in "ATN")
Z0 = HOUSE["floor"]["model"]  # the floor over the model's origin
PAVE, TER, DECK, TOP = HOUSE["paving"], HOUSE["terrace"], HOUSE["roof"]["deck"], HOUSE["roof"]["top"]
CAN0, CAN1 = HOUSE["canopy"]["under"], HOUSE["canopy"]["top"]
LEN, DEP = HOUSE["size"]

# --- the ground (the game's relief), over the floor
GRID = json.loads((ROOT / "web/shared/terrain.json").read_text(encoding="utf-8"))


def relief():
    digits = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"
    d, nx, nz, at, H = GRID["d"], GRID["nx"], GRID["nz"], 0, []
    for j in range(nz):
        for i in range(nx):
            if d[at] == "~":
                r = sum(digits.index(d[at + k]) << (6 * (3 - k)) for k in (1, 2, 3)) - (1 << 17)
                at += 4
            else:
                r = digits.index(d[at]) - 32
                at += 1
            n = len(H)
            H.append((H[n - 1] + H[n - nx] - H[n - nx - 1] if i and j else H[n - 1] if i else H[n - nx] if j else 0) + r)
    return H


_H = relief()


def g(u, v):
    x, z = A + T * u + N * v
    nx = GRID["nx"]
    gx, gz = (x - GRID["x0"]) / GRID["step"], (z - GRID["z0"]) / GRID["step"]
    i, j = int(gx), int(gz)
    a, b, n = gx - i, gz - j, j * nx + i
    p, q = _H[n], _H[n + nx + 1]
    return (p + a * (_H[n + 1] - p) + b * (q - _H[n + 1]) if a >= b else p + b * (_H[n + nx] - p) + a * (q - _H[n + nx])) / 100 - HOUSE["floor"]["relief"]


# --- what things are made of: colour, kind (web/src/world/houseFine.ts KINDS), roughness, metalness
KINDS = ["plain", "wood", "cloth", "stone", "rust", "leaf", "glow", "rings", "panel", "bark", "rope", "xmas", "fir"]
MATS = {
    "steel_black": ("#232628", "plain", .46, .0), "anthracite": ("#33373b", "plain", .5, .0), "steel": ("#a9adb0", "plain", .34, 1), "chrome": ("#c9cdd0", "plain", .15, 1),
    "teak": ("#a58a66", "wood", .72, 0), "teak_grey": ("#938672", "wood", .78, 0), "rope": ("#45484a", "rope", .92, 0), "rope_sand": ("#a1957f", "rope", .92, 0),
    "cushion": ("#a7a298", "cloth", .95, 0), "cushion_dark": ("#54595c", "cloth", .95, 0), "pillow_rust": ("#9a5636", "cloth", .95, 0), "pillow_sand": ("#c5b596", "cloth", .95, 0), "plaid": ("#6d7466", "cloth", .97, 0),
    "concrete": ("#8d8b86", "stone", .82, 0), "pot": ("#2f3133", "stone", .86, 0), "pot_pale": ("#8a857c", "stone", .88, 0), "corten": ("#7b4527", "rust", .92, 0), "ash": ("#4b4845", "stone", 1, 0), "coal": ("#1c1a19", "bark", .95, 0),
    "soil": ("#2c231b", "stone", 1, 0), "leaf_dead": ("#6b472b", "leaf", .85, 0), "leaf_dead_pale": ("#8a6b48", "leaf", .85, 0), "leaf_dead_dark": ("#432d1f", "leaf", .9, 0), "leaf_box": ("#3f5c2b", "leaf", .55, 0), "leaf_box_dark": ("#22361a", "leaf", .7, 0), "leaf_olive": ("#7f8f6b", "leaf", .6, 0), "leaf_olive_pale": ("#a3ad93", "leaf", .6, 0),
    "trunk": ("#6d5b48", "bark", .92, 0), "bark": ("#6b5742", "bark", .95, 0), "bark_birch": ("#b3a898", "bark", .9, 0), "log_end": ("#c8a679", "rings", .85, 0),
    "grill": ("#1b211f", "plain", .28, 0), "coir": ("#5f4c37", "cloth", 1, 0), "rubber": ("#1b1c1d", "plain", .8, 0), "plastic": ("#44484b", "plain", .55, 0), "plastic_green": ("#3d5a41", "plain", .55, 0),
    "pv": ("#0c1119", "panel", .16, 0), "pv_frame": ("#16181b", "plain", .4, 0), "white": ("#d9d8d3", "plain", .4, 0), "ceramic": ("#d6d1c6", "plain", .3, 0),
    "lens": ("#ffd6a0", "glow", .4, 0), "lens_low": ("#ffca8a", "glow", .4, 0), "candle": ("#ffb566", "glow", .4, 0), "wax": ("#e9dfc9", "plain", .5, 0),
    "xmas": ("#ffc27a", "xmas", .4, 0), "fir": ("#2c4a2b", "fir", .7, 0), "bow": ("#8a1d1b", "cloth", .85, 0), "bauble": ("#b8863c", "plain", .2, 1),
    "glass": ("#dfe9e8", "plain", .03, 0),
}
k = Kit(False, 11, Palette(MATS))
k.cut = 2.5  # the sun lights these pixel by pixel: no corners needed along a straight piece
rnd = random.Random(5)
TAU = math.tau


def boards(x0, x1, z0, z1, y, thick, wide, mat, gap=.006, along="x"):
    """A top of boards beside each other."""
    a0, a1 = (z0, z1) if along == "x" else (x0, x1)
    n = max(1, round((a1 - a0 + gap) / (wide + gap)))
    w = (a1 - a0 + gap) / n
    for i in range(n):
        p, q = a0 + i * w, a0 + (i + 1) * w - gap
        k.box(*((x0, x1, y, y + thick, p, q) if along == "x" else (p, q, y, y + thick, z0, z1)), mat, r=.003, grain=along)


def bend(points, r=.05, n=5):
    """A line with its corners rounded over r."""
    pts = [np.asarray(p, float) for p in points]
    out = [pts[0]]
    for a, b, c in zip(pts, pts[1:], pts[2:]):
        ua, uc = unit(a - b), unit(c - b)
        q = min(r, np.linalg.norm(a - b) * .49, np.linalg.norm(c - b) * .49)
        for i in range(n + 1):
            t = i / n
            out.append((1 - t) ** 2 * (b + ua * q) + 2 * t * (1 - t) * b + t * t * (b + uc * q))
    out.append(pts[-1])
    return np.array(out)


def tube(points, r, mat, sides=8, **kw):
    k.sweep(points, r, mat, sides=sides, **kw)


# ------------------------------------------------------------------------------------------------ garden furniture
def chair():
    """A garden table's chair: a black round frame, cord wound round its back and arms, a thin cushion."""
    r = .0105
    for s in (-1, 1):
        tube(bend([(s * .25, 0, -.235), (s * .262, .42, -.225), (s * .272, .655, -.2), (s * .27, .665, .06), (s * .245, .74, .235)], .06), r, "steel_black", 7)
        tube([(s * .235, 0, .25), (s * .24, .44, .205), (s * .262, .66, .1)], r, "steel_black", 7)
    tube([(-.262, .425, -.225), (.262, .425, -.225)], r, "steel_black", 7)
    tube([(-.24, .43, .205), (.24, .43, .205)], r, "steel_black", 7)
    top = [np.array([.27 * math.cos(a), .735 + .02 * math.sin(a) ** 2, .02 + .245 * math.sin(a)]) for a in np.linspace(-.25, math.pi + .25, 15)]
    foot = [np.array([.235 * math.cos(a), .445, .01 + .21 * math.sin(a)]) for a in np.linspace(-.12, math.pi + .12, 15)]
    tube(top, r, "steel_black", 7)
    tube(foot, .008, "steel_black", 6)
    for i in range(26):  # the cords, crossing a little
        t = i / 25
        def on(line, q):
            f = max(0, min(1, q)) * (len(line) - 1)
            a = min(int(f), len(line) - 2)
            return line[a] + (line[a + 1] - line[a]) * (f - a)
        p, q = on(top, t), on(foot, t + (.035 if i % 2 else -.035))
        m = (p + q) / 2 + np.array([0, 0, .012 if i % 2 else -.004])
        tube([p, m, q], .0052, "rope", 5, caps=False)
    k.cushion(-.225, .225, .435, .478, -.215, .19, "cushion_dark", r=.018, mid=2, puff=.008)


def table():
    boards(-1.2, 1.2, -.48, .48, .718, .03, .13, "teak")
    for x in (-.84, .84):  # two frames of flat steel
        for z in (-.36, .36):
            k.box(x - .035, x + .035, .008, .7, z - .012, z + .012, "steel_black", r=.002)
        k.box(x - .035, x + .035, .006, .02, -.37, .37, "steel_black", r=.002)
        k.box(x - .035, x + .035, .698, .712, -.42, .42, "steel_black", r=.002)
    k.box(-.84, .84, .66, .69, -.012, .012, "steel_black", r=.002)


def lantern(h=.34, w=.17, lit=True):
    """A lantern of black steel and glass with a candle in it."""
    q = w / 2
    k.box(-q, q, 0, .012, -q, q, "steel_black", r=.002)
    k.box(-q, q, h * .82, h * .82 + .012, -q, q, "steel_black", r=.002)
    for x in (-q + .006, q - .006):
        for z in (-q + .006, q - .006):
            k.box(x - .005, x + .005, .01, h * .82, z - .005, z + .005, "steel_black", r=.001)
    k.lathe([(q * .95, h * .83), (q * .45, h * .95), (.014, h * .97), (.014, h)], "steel_black", 4)
    tube([(.03 * math.cos(a), h + .025 + .03 * math.sin(a), 0) for a in np.linspace(0, TAU, 13)], .003, "steel_black", 5, caps=False)
    k.lathe([(0, .012), (.032, .012), (.032, h * .42), (.028, h * .43), (0, h * .425)], "wax", 12)
    if lit:
        k.lathe([(0, h * .43), (.006, h * .45), (.0045, h * .49), (0, h * .53)], "candle", 6)
    with k.into("glass"):
        for a in range(4):
            with k.at(turn=a * 90):
                k.quad((-q + .01, .012, -q + .004), (w - .02, 0, 0), (0, h * .8, 0), (0, 0, -1), "glass")


def sofa():
    """The corner sofa of tools/friends_house.py: a low teak platform, thick cushions, its back to -z and to +x."""
    for x0, x1, z0, z1 in ((-1.5, 1.7, -1.2, -.18), (.72, 1.7, -.18, 1.2)):
        boards(x0, x1, z0, z1, .16, .03, .09, "teak_grey", along="x" if x1 - x0 > z1 - z0 else "z")
        for x in (x0 + .08, x1 - .08):
            for z in (z0 + .08, z1 - .08):
                k.box(x - .03, x + .03, 0, .16, z - .03, z + .03, "steel_black", r=.003)
    seats = [(-1.48, -.42), (-.4, .66), (.7, 1.52)]
    for i, (a, b) in enumerate(seats):
        k.cushion(a, b, .19, .37, -1.0, -.2 if i < 2 else -.2, "cushion", r=.045, mid=3, puff=.018)
    k.cushion(.7, 1.52, .19, .37, -.18, 1.18, "cushion", r=.045, mid=3, puff=.02)
    for a, b in seats[:2] + [(.7, 1.42)]:
        with k.at((a + b) / 2, .56, -1.06, tilt=-9):
            k.cushion(-(b - a) / 2 + .015, (b - a) / 2 - .015, -.2, .2, -.08, .08, "cushion", r=.06, mid=2)
    for z0, z1 in ((-.98, .06), (.08, 1.14)):
        with k.at(1.6, .56, (z0 + z1) / 2, turn=-90, tilt=-9):
            k.cushion(-(z1 - z0) / 2 + .01, (z1 - z0) / 2 - .01, -.2, .2, -.08, .08, "cushion", r=.06, mid=2)
    k.box(-1.5, 1.7, .19, .5, -1.2, -1.16, "teak_grey", r=.004)
    k.box(1.66, 1.7, .19, .5, -1.16, 1.2, "teak_grey", r=.004)
    for x, z, turn, roll, mat in ((-1.2, -.84, 8, 4, "pillow_rust"), (-.86, -.8, -12, -6, "pillow_sand"), (1.32, -.66, -48, 3, "plaid"), (1.36, .86, -78, 5, "pillow_rust")):
        with k.at(x, .56, z, turn=turn, tilt=-16, roll=roll):
            k.cushion(-.2, .2, -.18, .18, -.055, .055, mat, r=.052, mid=2)
    # A plaid over the long end, its fold hanging down the front.
    def fold(u, v):
        x = .74 + .74 * u
        s = v * 1.05
        wave = .008 * math.sin(u * 19 + 1) + .006 * math.sin(u * 41)
        return (x + .012 * math.sin(v * 9 + u * 3), .39 + wave * .5 if s < .62 else .39 - (s - .62), (.58 + s if s < .62 else 1.2 + .012 + wave))
    k.sheet(fold, 22, 14, "plaid", out=(1.1, 0, .6), both=True)


def low_table():
    boards(-.5, .5, -.375, .375, .3, .026, .12, "teak_grey")
    for x in (-.42, .42):
        tube(bend([(x, .3, -.32), (x, .008, -.32), (x, .008, .32), (x, .3, .32)], .03), .011, "steel_black", 7)


def lounge_chair():
    """A low round chair of thick cord on a black frame, a deep cushion in it."""
    ring = lambda r, y, a0, a1, n, squash=1.0: [np.array([r * math.cos(a), y, r * squash * math.sin(a)]) for a in np.linspace(a0, a1, n)]
    seat = ring(.34, .3, 0, TAU, 25)[:-1]
    k.sweep(seat, .012, "steel_black", sides=7, closed=True)
    for a in (.7, 2.44, 3.85, 5.57):
        p = np.array([.33 * math.cos(a), .3, .33 * math.sin(a)])
        tube([p, p * [1.12, 0, 1.12]], .011, "steel_black", 7)
    top = [np.array([.42 * math.cos(a), .5 + .22 * max(0, math.sin(a)) ** 1.3, .42 * math.sin(a) + .03]) for a in np.linspace(-.5, math.pi + .5, 27)]
    tube(top, .013, "steel_black", 7)
    for i in range(38):
        f = i / 37 * (len(top) - 1)
        a = min(int(f), len(top) - 2)
        p = top[a] + (top[a + 1] - top[a]) * (f - a)
        w = -.36 + i / 37 * (math.pi + .72)
        q = np.array([.34 * math.cos(w), .3, .34 * math.sin(w)])
        tube([p, (p + q) / 2 * [1.04, 1, 1.04], q], .0075, "rope_sand", 5, caps=False)
    k.lathe([(0, .3), (.29, .3), (.325, .335), (.325, .385), (.28, .425), (0, .435)], "cushion", 28, hard=1.2)
    with k.at(0, .58, .2, tilt=-14):
        k.cushion(-.24, .24, -.16, .16, -.06, .06, "cushion", r=.055, mid=2)


def fire_bowl():
    k.lathe([(0, .0), (.26, .0), (.27, .02), (.27, .1), (.22, .12), (.24, .16), (.37, .24), (.42, .33), (.425, .345), (.405, .345), (.355, .26), (.24, .2), (0, .19)], "corten", 40, hard=.7)
    k.lathe([(0, .235), (.2, .225), (.31, .235)], "ash", 20, hard=2)
    for i in range(5):
        a = i * 1.26 + .3
        with k.at(.09 * math.cos(a), .27 + .03 * (i % 2), .09 * math.sin(a), turn=math.degrees(a) + 70, roll=14 - 9 * (i % 3)):
            log(.17 + .03 * (i % 2), .032 + .006 * (i % 3), "coal", "coal")


def log(half, r, bark="bark", end="log_end", sides=8, both=True):
    """A split or round log along x."""
    n = sides
    bump = [1 + .1 * (rnd.random() - .5) for _ in range(n)]
    cut = rnd.random() < .55  # split: a flat side
    a0 = rnd.random() * TAU
    way = [(math.cos(a0 + i * TAU / n), math.sin(a0 + i * TAU / n)) for i in range(n)]
    ring = [(max(c, -.2) if cut else c, s) for c, s in way]
    P, Nn, Tt, F = [], [], [], []
    for x in (-half, half):
        for i in range(n + 1):
            c, s = ring[i % n]
            P.append((x, r * s * bump[i % n], r * c * bump[i % n]))
            Nn.append((0, way[i % n][1], way[i % n][0]))
            Tt.append((x, i * TAU * r / n))
    for i in range(n):
        F += [(i, i + 1, n + 2 + i), (i, n + 2 + i, n + 1 + i)]
    k.add(P, Nn, Tt, F, bark)
    for x, s in ((-half, -1), (half, 1))[:2 if both else 1]:
        cap = [(x, r * w[1] * bump[i], r * w[0] * bump[i]) for i, w in enumerate(ring)]
        k.add([(x, 0, 0), *cap], [(s, 0, 0)] * (n + 1), [(0, 0), *[(p[1], p[2]) for p in cap]], [(0, i + 1, (i + 1) % n + 1) for i in range(n)], end, raw=True)


def log_rack():
    """A black steel frame of logs against the wall; their ends look to -z."""
    w, h, d = 1.1, 1.9, .34
    for x in (-w / 2, w / 2):
        for z in (-d / 2 + .015, d / 2 - .015):
            k.box(x - .015, x + .015, 0, h, z - .015, z + .015, "steel_black", r=.002)
    for y in (.06, h - .015):
        for z in (-d / 2 + .015, d / 2 - .015):
            k.box(-w / 2, w / 2, y - .015, y + .015, z - .015, z + .015, "steel_black", r=.002)
        for x in (-w / 2, w / 2):
            k.box(x - .015, x + .015, y - .015, y + .015, -d / 2, d / 2, "steel_black", r=.002)
    y = .08
    row = 0
    while y < h - .32:
        x = -w / 2 + .02 + .03 * (row % 2)
        top = 0
        while x < w / 2 - .07:
            r = .042 + .026 * rnd.random()
            if x + 2 * r > w / 2 - .015:
                break
            with k.at(x + r, y + r + .008 * rnd.random(), -.01 + .03 * rnd.random(), turn=90):
                log(.145 + .012 * rnd.random(), r, "bark_birch" if rnd.random() < .3 else "bark", both=False, sides=7)
            x += 2 * r - .004
            top = max(top, r)
        y += .098
        row += 1


def grill():
    """The counter against the brick pier: steel cupboards, a concrete top, a round ceramic grill set in it. Its front to -z."""
    for i in range(3):
        a = -.74 + i * .494
        k.box(a + .003, a + .491, .09, .855, -.3, -.28, "anthracite", r=.003)
        k.box(a + .16, a + .334, .795, .807, -.318, -.306, "steel", r=.002)
        for x in (a + .17, a + .324):
            k.box(x - .004, x + .004, .797, .805, -.308, -.298, "steel", r=.001)
    k.box(-.745, .745, .085, .86, -.285, .3, "steel_black", r=.003)
    k.box(-.72, .72, 0, .085, -.24, .28, "rubber", r=.002)
    k.box(-.765, .765, .86, .905, -.325, .31, "concrete", r=.004)
    with k.at(.32, .9, -.01):  # the grill: an egg of dark ceramic, its band and hinge, a wooden handle
        k.lathe([(0, 0), (.15, 0), (.19, .06), (.215, .16), (.22, .22), (.215, .235)], "grill", 28, hard=1.3)
        k.lathe([(.222, .205), (.228, .21), (.228, .262), (.222, .267)], "steel", 28)
        k.lathe([(.217, .24), (.21, .33), (.17, .41), (.1, .46), (.05, .472), (.05, .5), (.062, .505), (.062, .53), (.03, .545), (0, .547)], "grill", 28, hard=.9)
        tube(bend([(-.1, .3, -.2), (-.1, .32, -.262), (.1, .32, -.262), (.1, .3, -.2)], .02), .006, "steel", 6)
        tube([(-.085, .32, -.262), (.085, .32, -.262)], .014, "teak", 8)
    with k.at(-.36, .906, -.03, turn=12):
        k.box(-.2, .2, 0, .022, -.13, .13, "teak", r=.005)
    with k.at(-.62, .906, .12):
        k.lathe([(0, 0), (.045, 0), (.05, .02), (.046, .11), (.043, .11), (.043, .012), (0, .01)], "ceramic", 16)
        for i in range(4):
            tube([(.012 * i - .018, .02, .01 * (i % 2)), (.03 * i - .045, .27, .03 * (i % 2) - .02)], .005, "teak" if i % 2 else "steel", 6)


# ------------------------------------------------------------------------------------------------ plants in pots
def leaf_ball(r, n, size, mats, x=0, y=0, z=0, squash=1.0, dense=1.0):
    """A clipped ball: small leaves all over it, and dark ones inside."""
    k.ball(r * .9, "leaf_box_dark", x, y, z, 14, 9, squash=squash)
    for i in range(n):
        t = i + .5
        phi, th = math.acos(1 - 2 * t / n), math.pi * (1 + 5 ** .5) * t
        w = np.array([math.cos(th) * math.sin(phi), math.cos(phi) * squash, math.sin(th) * math.sin(phi)])
        side = unit(np.cross(w, (rnd.random() - .5, rnd.random() - .5, rnd.random() - .5)))
        way = unit(w * (.45 + .5 * rnd.random()) + side)
        k.leaf(np.array([x, y, z]) + w * r * (.9 + .09 * rnd.random()), way, size * (.8 + .5 * rnd.random()), mats[i % len(mats)], droop=.2, wide=.34)


def pot(profile, mat, r_in, soil, sides=32):
    k.lathe(profile, mat, sides, hard=.5)
    k.lathe([(0, soil + .012), (r_in, soil)], "soil", 20, hard=2)


def laurel():
    """A tall dark pot with a clipped laurel on a stem."""
    pot([(0, 0), (.155, 0), (.165, .01), (.235, .53), (.24, .55), (.22, .55), (.215, .5), (.21, .48)], "pot", .212, .49)
    tube([(0, .48, 0), (.006, .8, .004), (-.004, 1.06, 0)], .015, "trunk", 8)
    leaf_ball(.27, 620, .062, ("leaf_box", "leaf_box", "leaf_box_dark"), y=1.28)


def olive(tall=1.5, r_pot=.3, h_pot=.62, mat="pot", seed=3):
    """An olive tree in a wide pot: a knotty stem, a few boughs, grey-green leaves."""
    q = random.Random(seed)
    pot([(0, 0), (r_pot * .78, 0), (r_pot * .82, .012), (r_pot, h_pot - .03), (r_pot, h_pot), (r_pot - .03, h_pot), (r_pot - .035, h_pot - .06)], mat, r_pot - .033, h_pot - .055)
    foot = np.array([0, h_pot - .06, 0])
    stem = [foot + np.array([.05 * math.sin(t * 2.6 + seed), t * tall * .5, .04 * math.sin(t * 3.7)]) for t in np.linspace(0, 1, 7)]
    k.sweep(stem, .034, "trunk", sides=9, scale=[1.35, 1.05, .95, .98, .85, .8, .7])
    for b in range(9):
        a = b * 2.4 + q.random()
        start = stem[-1] if b % 3 else stem[-2]
        reach = tall * (.3 + .16 * q.random())
        up = .55 + .5 * q.random()
        end = start + np.array([math.cos(a) * reach * .75, reach * up, math.sin(a) * reach * .75])
        mid = (start + end) / 2 + np.array([0, .05, 0])
        path = [start, mid, end]
        k.sweep(path, .012, "trunk", sides=6, scale=[1.1, .7, .3])
        for s in range(8):
            t = .3 + .7 * s / 7
            p = (1 - t) ** 2 * start + 2 * t * (1 - t) * mid + t * t * end
            way = unit(np.array([math.cos(a + (q.random() - .5) * 3.4), .3 + .9 * q.random() - .4, math.sin(a + (q.random() - .5) * 3.4)]))
            twig = [p, p + way * .1 + (0, .01, 0), p + way * .21 - (0, .02, 0)]
            tube(twig, .0028, "trunk", 4, caps=False)
            for m in range(11):
                f = (m + 1) / 11
                c = twig[0] + (twig[2] - twig[0]) * f
                out = unit(np.cross(way, (0, 1, 0)) * (1 if m % 2 else -1) + way * .55 + np.array([0, (q.random() - .35) * .7, 0]))
                k.leaf(c, out, .062 + .026 * q.random(), "leaf_olive_pale" if q.random() < .3 else "leaf_olive", droop=.25, wide=.17)


# ------------------------------------------------------------------------------------------------ lamps and steel
def soffit_spot():
    """A round spot flush in the canopy's boards, looking down (y 0 the boards)."""
    k.lathe([(.034, .03), (.034, -.002), (.046, -.004), (.048, 0)], "steel_black", 20)
    k.lathe([(0, .012), (.034, .012)], "lens", 16)


def wall_light():
    """A short black tube on the wall that shines up and down along the brick; the wall at z 0, the lamp before it (-z)."""
    k.box(-.035, .035, -.05, .05, -.02, 0, "steel_black", r=.003)
    k.lathe([(.034, -.108), (.039, -.11), (.039, .11), (.034, .108)], "steel_black", 20, z=-.062)
    for y in (-.096, .096):
        k.lathe([(0, y), (.034, y)], "lens", 16, z=-.062)
        k.lathe([(.0, y), (.034, y)], "lens", 16, z=-.062)


def bollard():
    k.lathe([(0, 0), (.06, 0), (.06, .008), (.042, .01), (.042, .43)], "steel_black", 20)
    k.lathe([(.03, .43), (.03, .468)], "lens_low", 16)
    k.lathe([(.03, .468), (.044, .468), (.044, .505), (.04, .51), (0, .51)], "steel_black", 20)
    for a in range(3):
        c, s = math.cos(a * TAU / 3), math.sin(a * TAU / 3)
        k.box(.036 * c - .004, .036 * c + .004, .43, .468, .036 * s - .004, .036 * s + .004, "steel_black", r=.0)


def tree_spot():
    k.lathe([(0, -.1), (.012, -.1), (.012, .04)], "steel_black", 8)
    with k.at(0, .06, 0, tilt=-28):
        k.lathe([(0, -.05), (.034, -.045), (.038, -.02), (.038, .05), (.033, .05), (.033, .035)], "steel_black", 16)
        k.lathe([(0, .034), (.033, .034)], "lens_low", 14)


def charger():
    """A box to charge a car, its cable hung in loops. The wall at z 0."""
    k.cushion(-.1, .1, -.15, .15, -.085, 0, "white", r=.03, mid=1)
    k.box(-.075, .075, .05, .056, -.0875, -.085, "lens_low", r=0)
    k.lathe([(.055, -.03), (.055, 0)], "steel_black", 16, y=-.28)
    for i in range(4):
        r = .15 + .008 * i
        k.sweep([(r * math.sin(a), -.42 - .015 * i + r * 1.25 * math.cos(a) * (1 if math.cos(a) < 0 else 1.0), -.045 - .012 * i) for a in np.linspace(0, TAU, 25)[:-1]], .0085, "rubber", sides=6, closed=True)
    tube([(.0, -.15, -.045), (-.02, -.2, -.06), (-.09, -.26, -.05), (-.14, -.36, -.05)], .0085, "rubber", 6)


def bin_(lid):
    """A wheeled bin, plain grey; its front to -z."""
    P = []
    for y, wx, wz, dz in ((.06, .205, .22, .03), (.92, .24, .27, 0)):
        P += [(-wx, y, dz - wz), (wx, y, dz - wz), (wx, y, dz + wz), (-wx, y, dz + wz)]
    P = np.array(P)
    for a, b in ((0, 1), (1, 2), (2, 3), (3, 0)):
        q = P[[a, b, b + 4, a + 4]]
        n = unit(np.cross(q[1] - q[0], q[3] - q[0]))
        n = n if np.dot(n, q.mean(0) - [0, .5, .02]) > 0 else -n
        k.add(q, [n] * 4, [(0, 0), (.45, 0), (.45, .9), (0, .9)], [(0, 1, 2), (0, 2, 3)], "plastic")
    k.box(-.25, .25, .9, .935, -.285, .285, "plastic", r=.008)
    k.cushion(-.25, .25, .935, .99, -.3, .27, lid, r=.025, mid=2, puff=.02)
    k.box(-.2, .2, .95, .975, .3, .325, "plastic", r=.01)
    for x in (-.21, .21):
        k.box(x - .02, x + .02, .92, .97, .26, .325, "plastic", r=.004)
        with k.at(x, .1, .23, roll=90):
            k.lathe([(0, -.025), (.095, -.025), (.1, -.018), (.1, .018), (.095, .025), (0, .025)], "rubber", 18)


def rail_glass(w, h=1.0):
    """A sheet of clear glass before a window to the floor, held by a slim profile at each side. In the wall's plane (z 0), before it is -z."""
    for s in (-1, 1):
        k.box(s * w / 2 - .02 * (s > 0), s * w / 2 + .02 * (s < 0), .02, h, .015, .055, "anthracite", r=.002)
    with k.into("glass"):
        for z, n in ((.03, -1), (.042, 1)):
            k.quad((-w / 2 + .012, .05, z), (w - .024, 0, 0), (0, h - .055, 0), (0, 0, n), "glass")
        k.quad((-w / 2 + .012, h - .005, .03), (w - .024, 0, 0), (0, 0, .012), (0, 1, 0), "white")


def solar(w=1.72, d=1.13):
    """A panel lying at a slant, its low side to +z (the south), on a black tray of ballast."""
    a = math.radians(12)
    with k.at(0, .1, 0, tilt=math.degrees(a)):
        k.box(-w / 2, w / 2, 0, .035, -d / 2, d / 2, "pv_frame", r=.002)
        k.quad((-w / 2 + .012, .0362, -d / 2 + .012), (w - .024, 0, 0), (0, 0, d - .024), (0, 1, 0), "pv")
    for x in (-w / 2 + .2, w / 2 - .2):
        k.box(x - .03, x + .03, 0, .04, -d / 2 - .06, d / 2 + .06, "steel", r=0)
        k.box(x - .025, x + .025, .02, .3, -d / 2 + .02, -d / 2 + .05, "steel", r=0)
    k.quad((-w / 2, .02, -d / 2 - .03), (w, 0, 0), (0, .3, .05), (0, .1, -1), "pv_frame")


# ------------------------------------------------------------------------------------------------ everything in its place
def put(draw, u, v, y=TER, turn=0.0, **kw):
    with k.at(u, y, v, turn=turn):
        draw(**kw)


CU, CV = AT["table"]
put(table, CU, CV)
for du in (-.78, 0, .78):
    put(chair, CU + du + .02 * math.sin(du * 9), CV - .7, turn=180 + 4 * math.sin(du * 5))
    put(chair, CU + du - .015, CV + .7 + .04 * (du > .5), turn=-5 * du)
put(chair, CU - 1.48, CV + .02, turn=90)
put(chair, CU + 1.46, CV - .03, turn=-86)
put(lantern, CU - .32, CV + .05, TER + .748, 14, h=.36, w=.17)
put(lantern, CU - .08, CV - .04, TER + .748, -9, h=.25, w=.13)
with k.at(CU + .42, TER + .748, CV):
    k.lathe([(0, .0), (.07, .0), (.17, .05), (.2, .085), (.192, .085), (.165, .058), (.07, .012), (0, .01)], "ceramic", 28, hard=.8)
SU, SV = AT["sofa"]
put(sofa, SU, SV)
put(low_table, SU - .45, SV + .62)
put(lantern, SU - .68, SV + .58, TER + .326, 22, h=.3, w=.15)
with k.at(SU - .3, TER + .326, SV + .7, turn=-18):
    k.box(-.16, .16, 0, .012, -.11, .11, "teak", r=.003)
    k.lathe([(0, .012), (.034, .012), (.038, .02), (.038, .1), (.035, .1), (.034, .02), (0, .018)], "ceramic", 16, x=-.05)
    k.lathe([(0, .012), (.034, .012), (.038, .02), (.038, .1), (.035, .1), (.034, .02), (0, .018)], "ceramic", 16, x=.07, z=.03)
BU, BV = AT["fire"]
put(fire_bowl, BU, BV)
for du, dv, turn in ((-1.15, -.35, -72), (.95, -.75, 48)):
    put(lounge_chair, BU + du, BV + dv, turn=turn)
KU, KV = AT["grill"]
put(grill, KU, KV, turn=180)
put(laurel, *AT["pot_door"], PAVE)
put(olive, *AT["pot_corner"], seed=3)
put(olive, *AT["pot_end"], tall=1.25, r_pot=.32, h_pot=.5, mat="pot_pale", seed=8)
put(log_rack, *AT["logs"], PAVE)
if "bins" in AT:
    bu, bv = AT["bins"]
    put(bin_, bu - .3, bv, PAVE, 2, lid="plastic")
    put(bin_, bu + .3, bv, PAVE, -3, lid="plastic_green")
put(charger, 5.75, 5.0, 1.3)
with k.at(10.85, PAVE, .82):  # the mat before the front door
    k.box(-.5, .5, 0, .014, -.3, .3, "coir", r=.004)
    k.box(-.515, .515, 0, .008, -.315, .315, "steel_black", r=.002)
for lamp in HOUSE["light"]["lamps"]:
    u, v, y = lamp["at"]
    if lamp["kind"] == "spot":
        put(soffit_spot, u, v, y)
    elif lamp["kind"] == "wall" and abs(y - 1.95) < .01:
        put(wall_light, u, v, y, 0 if lamp["way"][1] < 0 else 180)
    elif lamp["kind"] == "post":
        put(bollard, u, v, g(u, v))
for u, v, tall, r in SITE["trees"]:
    put(tree_spot, u + .05, v - .42, g(u + .05, v - .42) + .07, 180)
# What the low hedge by the road lost: its own dead leaves in the grass at its foot, thick against it and gone within a step.
u0, u1, v0, v1 = SITE["low_hedge"]
q = random.Random(31)
for a, b, out in (((u0, v0), (u1, v0), (0, -1)), ((u0, v1), (u1, v1), (0, 1)), ((u0, v0), (u0, v1), (-1, 0)), ((u1, v0), (u1, v1), (1, 0))):
    L = math.dist(a, b)
    for i in range(round(L * 24)):
        t, off = q.random(), min(.42, .02 + q.expovariate(1 / .085))
        if math.sin(t * L * 1.9 + a[1] * 3) + 1.5 * q.random() < .1:  # in drifts, with thinner places between them
            continue
        u, v = a[0] + (b[0] - a[0]) * t + out[0] * off, a[1] + (b[1] - a[1]) * t + out[1] * off
        turn, tip = q.random() * TAU, (q.random() - .5) * .5
        k.leaf(np.array([u, g(u, v) + .012 + .02 * q.random(), v]), (math.cos(turn), tip, math.sin(turn)), .05 + .025 * q.random(),
               q.choice(("leaf_dead", "leaf_dead", "leaf_dead_pale", "leaf_dead_dark")), droop=.3 * q.random(), wide=.33)
for u, v, r in SITE["posts"]:  # a foot and a head plate on the canopy's columns
    with k.at(u, PAVE, v):
        k.lathe([(r, .0), (r + .045, .0), (r + .045, .01), (r + .002, .014)], "anthracite", 24)
    with k.at(u, CAN0, v):
        k.lathe([(r + .002, -.012), (r + .03, -.01), (r + .03, 0)], "anthracite", 24)
for o in HOUSE["openings"]:  # glass before the windows that start at the first floor
    if o["kind"] == "window" and abs(o["y0"] - HOUSE["storeys"]["first"]) < .01:
        a, b = np.array(o["a"]), np.array(o["b"])
        m, w = (a + b) / 2, float(np.linalg.norm(b - a))
        front = abs(a[1] - b[1]) < .01
        put(rail_glass, m[0], m[1], o["y0"], 0 if front else -90, w=w)
for u in (3.9, 6.8, 9.7):  # the joints of the canopy's steel edge
    k.box(u - .002, u + .002, HOUSE["canopy"]["under"] - .05, CAN1 + .012, -.0012, .01, "rubber", r=0)
for y in (3.1, 4.2, 5.3):  # the downpipe's brackets
    k.box(2.4 - .115, 2.4, y - .012, y + .012, 5.5 - .046, 5.5 + .046, "anthracite", r=.003)
# On the roof: two rows of panels over the wing and one over the right part, two outlets, a pipe, a skylight.
for v in (8.75, 10.55):
    for i in range(6):
        put(solar, 1.55 + i * 1.75, v, DECK + .01)
for v in (3.2, 5.0):
    for i in range(3):
        put(solar, 13.4 + i * 1.75, v, DECK + .01)
with k.at(9.8, DECK, 5.6):
    k.box(-.55, .55, 0, .28, -.55, .55, "anthracite", r=.01)
    k.cushion(-.52, .52, .28, .42, -.52, .52, "white", r=.07, mid=2, puff=.05)
for u, v in ((8.4, 3.0), (15.2, 7.6)):
    with k.at(u, DECK, v):
        k.lathe([(0, 0), (.06, 0), (.06, .32), (.1, .33), (.1, .36), (.05, .43), (0, .44)], "steel", 16)

# ------------------------------------------------------------------------------------------------ the weeks round Christmas
with k.into("xmas"):
    def bulb(p, r=.011):
        x, y, z = p
        P = np.array([(r, 0, 0), (-r, 0, 0), (0, r * 1.5, 0), (0, -r * 1.5, 0), (0, 0, r), (0, 0, -r)]) + [x, y, z]
        F = [(a, b, c) for a in (0, 1) for b in (2, 3) for c in (4, 5)]
        k.add(P, P - [x, y, z], np.tile([[0.0, 0.0]], (6, 1)), F, "xmas", raw=True)

    def string(line, step=.16, drop=0.0):
        """A string of small warm lights along a line; `drop`: every second bulb hangs lower."""
        line = [np.asarray(p, float) for p in line]
        for a, b in zip(line, line[1:]):
            L = float(np.linalg.norm(b - a))
            n = max(1, round(L / step))
            sag = [a + (b - a) * i / n - np.array([0, .012 * (i % 2), 0]) for i in range(n + 1)]
            k.sweep(sag, .0028, "rubber", sides=4, caps=False)
            for i, p in enumerate(sag[:-1]):
                bulb(p - np.array([0, .02 + drop * ((i * 7) % 5) / 4, 0]))

    edge = CAN1 + .02
    string([(1.0, edge, -.03), (11.94, edge, -.03)], .15)
    string([(.97, edge, 0), (.97, edge, 7.3)], .15)
    q = random.Random(9)
    tu, tv, tall, rr = SITE["trees"][4]  # the tree on the front lawn
    base = g(tu, tv)
    line = []
    for i in range(150):
        f = i / 149
        a = f * TAU * 8.5
        w = rr * (.55 + .2 * q.random()) * math.sin(math.pi * min(1, .16 + .8 * f)) ** .8
        line.append((tu + w * math.cos(a), base + tall * (.3 + .56 * f) + .06 * (q.random() - .5), tv + w * math.sin(a)))
    for p in line:
        bulb(p, .013)
    # A wreath on the slats beside the front door (the door swings): fir twigs bound round a ring, a bow, small lights.
    with k.at(11.65, 1.6, 1.2 - .062):
        for i in range(80):
            a = i / 80 * TAU
            c = np.array([.165 * math.cos(a), .165 * math.sin(a), 0])
            for s in range(2):
                spread = (q.random() - .5) * 1.6
                way = unit(np.array([-math.sin(a + spread), math.cos(a + spread), -.35 - .5 * q.random()]))
                k.spray([c, c + way * .05, c + way * .1 + np.array([0, -.004, 0])], .02, "fir", np.cross(way, (0, 0, 1)))
        for i in range(12):
            a = i / 12 * TAU + .2
            bulb((.17 * math.cos(a), .17 * math.sin(a), -.05), .008)
        for s in (-1, 1):
            k.sheet(lambda u, v, s=s: (s * (.012 + .085 * u), -.165 + (.032 * math.sin(math.pi * min(1, u * 1.05)) + .006) * (2 * v - 1), -.06 - .02 * math.sin(math.pi * u)), 7, 3, "bow", both=True)
            k.sheet(lambda u, v, s=s: (s * (.006 + .04 * u) + .014 * (2 * v - 1), -.175 - .14 * u, -.058 - .008 * math.sin(u * 7)), 6, 2, "bow", both=True)
        k.ball(.016, "bow", 0, -.165, -.075, 8, 5)

# ------------------------------------------------------------------------------------------------ the file
T3, N3 = np.array([T[0], 0, T[1]]), np.array([N[0], 0, N[1]])
FRAME = np.stack([T3, [0, 1, 0], N3])  # rows: where u, y and v go
parts = []
for name, group in k.groups.items():
    P, Nn, Tt, M, F = (np.concatenate(group[q]) for q in "PNTMF")
    P = P @ FRAME + [0, Z0, 0]
    Nn = Nn @ FRAME
    F = F[:, ::-1]  # the frame is a mirror of the world
    face = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]])
    assert ((face * Nn[F].sum(1)).sum(1) >= -1e-9).mean() > .999, name
    if name.endswith(":cut"):
        name = name[:-4] + "_cut"
    parts.append(dict(name="hf_" + name, P=P, N=Nn, T=Tt, M=M, F=F, material={"alphaMode": "BLEND"} if name == "glass" else {}))
palette = [[row["color"], KINDS.index(row["kind"]), row["rough"], row["metal"]] for row in k.palette.rows]
count, size = write(OUT, parts, {"palette": palette, "kinds": KINDS, "origin": [float(A[0]), float(A[1])]})
print(f"{sum(count.values())} triangles {count}, {len(palette)} materials, {size / 1024:.0f} KB")
