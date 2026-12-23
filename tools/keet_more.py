"""What makes the café at the church (code id `keet`) look lived in, on Medium and up only: glasses of beer, candles, hop
garlands along the beams, wall lamps, more pictures, plants, a chalkboard. Small things on the furniture, the walls and
the beams of tools/keet_fittings.py; nothing here stands on the floor in the way, so nothing here is walked into.

  tools/.venv/Scripts/python.exe tools/keet_more.py [out.json]

Writes web/src/data/keet_more.json: `dressing`, the part shapes of world/walkIn.ts in the same frame (u along the front from
the west corner, v into the building, metres over the floor), and `pictures`: [tile, u, y, v, width, height, wall], the
tiles painted by world/cafeArt.ts, the wall they hang on named by the way they face ('+u', '-u', '+v', '-v').
Run tools/keet_light.py after it. No lettering anywhere, as in the rest of the café.
"""
import json
import math
import random
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "web/src/data/keet_more.json"
WOOD, DARK, BRASS, IRON, OPAL, BULB, NICKEL = "#4a2e1c", "#3a2416", "#b08d3c", "#26262a", "#efe6cf", "#ffd9a0", "#a8a8a0"
GLASS, PORCELAIN = "#b9c6c4", "#ecebe6"
BEER, BROWN_BEER, FOAM = "#c8821e", "#4a1c0c", "#f3ead2"
HOP, HOP_LEAF, STEM, LEAF, POT = "#8a9150", "#5f6c36", "#6b5a35", "#3f6a34", "#8a4a30"
IRON_PAINT, TOWEL, CORNICE = "#c9c3b4", "#8f2f2a", "#cdbb8c"
SPIRITS = ("#6a3c14", "#8a1f1c", "#2c5a3a", "#c9a24a", "#d8d2c0", "#30405e")
UE, WI, BACK = 5.43, .30, 17.14  # the inside faces of the lane's side, the west side and the back wall
parts, pictures = [], []
rnd = random.Random(1843)


def r3(x):
    return round(x, 3)


def box(u, y, v, w, h, d, c, yaw=0.0, surface=None):
    parts.append(["b", r3(u), r3(y), r3(v), r3(w), r3(h), r3(d), r3(yaw), c] + ([surface] if surface else []))


def rod(a, b, r, c, sides=6):
    parts.append(["r", *map(r3, a), *map(r3, b), r3(r), c, sides])


def lathe(u, y, v, profile, c, segments=12):
    parts.append(["l", r3(u), r3(y), r3(v), [[r3(a), r3(b)] for a, b in profile], c, segments])


def beer(u, y, v, brown=False, left=1.0):
    """A glass of beer on y: a flute or, for a brown one, a goblet; `left` how full it still is."""
    if brown:
        lathe(u, y, v, [(0, .003), (.034, .002), (.007, .012), (.007, .055), (.03, .07), (.046, .1), (.043, .15)], GLASS, 14)
        if left > .2:
            top = .085 + .045 * left
            lathe(u, y, v, [(0, .07), (.028, .073), (.043, .1), (.0425, top)], BROWN_BEER, 14)
            lathe(u, y, v, [(.0425, top), (.042, top + .014), (0, top + .017)], FOAM, 14)
        return
    lathe(u, y, v, [(0, .003), (.028, .002), (.026, .012), (.034, .15), (.034, .17)], GLASS, 14)
    if left > .1:
        top = .02 + .115 * left
        lathe(u, y, v, [(0, .014), (.025, .015), (.0325, top)], BEER, 14)
        lathe(u, y, v, [(.0325, top), (.0325, top + .016), (0, top + .02)], FOAM, 14)
    else:
        lathe(u, y, v, [(0, .014), (.025, .015), (.025, .018), (0, .02)], FOAM, 10)


def cup(u, y, v):
    lathe(u, y, v, [(0, .002), (.045, .002), (.068, .012), (.066, .014), (0, .008)], PORCELAIN, 14)
    lathe(u, y, v, [(.022, .01), (.036, .04), (.039, .062), (.036, .062), (.034, .05), (0, .05)], PORCELAIN, 12)
    lathe(u, y, v, [(.035, .052), (0, .052)], "#2a150a", 12)
    rod((u + .038, y + .045, v), (u + .056, y + .03, v), .004, PORCELAIN, 5)


def candle(u, y, v):
    """A tea light in a glass."""
    lathe(u, y, v, [(0, .003), (.032, .002), (.036, .02), (.034, .07)], "#a8542c", 10)
    lathe(u, y + .03, v, [(0, 0), (.005, .006), (0, .022)], BULB, 5)


def mats(u, y, v):
    """A stack of beer mats in its holder."""
    box(u, y, v, .1, .035, .1, "#e3d6b4", .2)
    box(u, y + .035, v, .1, .008, .1, "#8a3a32", .35)


def plant(u, y, v, size=1.0, pot=POT, n=16):
    lathe(u, y, v, [(0, 0), (.045 * size, 0), (.06 * size, .1 * size), (.066 * size, .1 * size), (.064 * size, .115 * size), (.05 * size, .1 * size), (0, .095 * size)], pot, 12)
    for k in range(n):
        t = k * 2.4 + rnd.random() * .5
        out, up = (.05 + .1 * rnd.random()) * size, (.1 + .17 * rnd.random()) * size
        a = (u, y + .09 * size, v)
        b = (u + out * .6 * math.cos(t), y + .09 * size + up, v + out * .6 * math.sin(t))
        c = (u + out * 1.5 * math.cos(t), y + .09 * size + up * .82, v + out * 1.5 * math.sin(t))
        w = (.018 + .014 * rnd.random()) * size
        parts.append(["k", *map(r3, a), *map(r3, b), r3(w * .7), .003, LEAF])
        parts.append(["k", *map(r3, b), *map(r3, c), r3(w), .003, LEAF])


def sconce(axis, at, sign, c, y=1.86):
    """A wall lamp: a brass plate and arm, a small opal shade."""
    def p(out, up):
        return (at + sign * out, y + up, c) if axis == "u" else (c, y + up, at + sign * out)
    if axis == "u":
        box(at + sign * .008, y - .09, c, .016, .18, .08, BRASS)
    else:
        box(c, y - .09, at + sign * .008, .08, .18, .016, BRASS)
    rod(p(.01, -.03), p(.1, -.05), .007, BRASS, 6)
    rod(p(.1, -.05), p(.125, .01), .007, BRASS, 6)
    u, yy, v = p(.125, .01)
    lathe(u, yy, v, [(0, 0), (.03, 0), (.036, .012), (.03, .02)], BRASS, 10)
    lathe(u, yy + .015, v, [(0, 0), (.032, .005), (.055, .06), (.06, .1), (.05, .13)], OPAL, 12)


def ceiling_lamp(u, v):
    """A flat opal bowl against the ceiling, between two beams: over a head's height."""
    lathe(u, 2.71, v, [(.09, 0), (.1, .02), (.1, .04)], BRASS, 18)
    lathe(u, 2.6, v, [(0, 0), (.07, .012), (.12, .045), (.14, .11), (.0, .112)], OPAL, 20)


def framed(tile, axis, at, sign, c, y, w, h, frame=DARK, border=.035):
    """A painted picture in a frame of four mitred-looking rails, a gilt line inside it."""
    def rail(dc, dy, ww, hh, deep, col):
        if axis == "u":
            box(at + sign * deep / 2, y + dy - hh / 2, c + dc, deep, hh, ww, col, 0, "oak" if col in (WOOD, DARK) else None)
        else:
            box(c + dc, y + dy - hh / 2, at + sign * deep / 2, ww, hh, deep, col, 0, "oak" if col in (WOOD, DARK) else None)
    for s in (-1, 1):
        rail(0, s * (h / 2 + border / 2), w + 2 * border, border, .046, frame)
        rail(s * (w / 2 + border / 2), 0, border, h, .046, frame)
        rail(0, s * (h / 2 - .005), w, .01, .04, BRASS)
        rail(s * (w / 2 - .005), 0, .01, h - .02, .04, BRASS)
    out = at + sign * .034  # before the plain pictures of tools/keet_fittings.py that Low keeps
    pictures.append([tile, *map(r3, (out, y, c) if axis == "u" else (c, y, out)), w, h, ("+" if sign > 0 else "-") + axis])


def garland(u0, u1, v, y):
    """Dried hops along a beam's side, sagging between its nails: a stem, cones and leaves."""
    n = 5
    span = (u1 - u0) / n
    last = None
    for k in range(int((u1 - u0) / .05) + 1):
        u = u0 + k * .05
        x = ((u - u0) / span) % 1
        here = (u, y - .055 * 4 * x * (1 - x), v)
        if last:
            rod(last, here, .004, STEM, 4)
        last = here
        for _ in range(2):
            a, b = rnd.random() * .05 - .025, rnd.random() * .05 - .05
            s = .7 + .6 * rnd.random()
            lathe(here[0] + a, here[1] + b - .02, here[2] + (rnd.random() - .5) * .05, [(0, 0), (.013 * s, .012 * s), (.011 * s, .027 * s), (0, .038 * s)], HOP, 5)
        if k % 3 == 0:
            t = rnd.random() * 6.28
            parts.append(["k", *map(r3, here), r3(here[0] + .045 * math.cos(t)), r3(here[1] - .02), r3(here[2] + .03 * math.sin(t)), .035, .002, HOP_LEAF])


# --- on the tables and the counter ------------------------------------------------------------------------------------
T = .74  # the tables' tops
for k, tu in enumerate((1.40, 3.30)):  # under the front window
    candle(tu - .02, T, .5)
    mats(tu - .2, T, .47)
    if k:
        cup(tu + .1, T, .82)
        cup(tu - .13, T, .8)
    else:
        beer(tu + .1, T, .73, left=.75)
for k, tv in enumerate((11.30, 13.85)):  # along the lane's side
    tu = (4.63 + UE - .02) / 2
    candle(tu + .16, T, tv)
    mats(tu + .25, T, tv + .14)
    beer(tu - .15, T, tv - .3, brown=bool(k), left=.8)
    beer(tu + .1, T, tv + .35, brown=not k, left=.45)
    beer(tu - .22, T, tv + .3, left=.05)
candle(3.95 + .16, .75, 16.05 + .1)  # the regulars' round table
for t, brown, left in ((.4, False, .9), (1.7, True, .7), (2.9, False, .35), (5.2, True, .95)):
    beer(3.95 + .33 * math.cos(t), .75, 16.05 + .33 * math.sin(t), brown, left)
for k in range(5):  # a hand of cards, laid down
    box(3.8 + k * .025, .7505 + k * .0006, 16.22 + k * .008, .058, .0006, .088, "#f0ede4", .5 - k * .16)
C = 1.14  # the counter's top
for k, (v, brown, left) in enumerate(((8.0, False, .85), (8.55, True, .6), (9.55, False, .3), (10.0, False, 1))):
    beer(2.71, C + .003, v, brown, left)
box(2.42, C, 9.42, .26, .012, .34, NICKEL)  # a tray of clean glasses
for k in range(6):
    lathe(2.36 + (k % 2) * .11, C + .012, 9.31 + (k // 2) * .11, [(.034, 0), (.034, .02), (.026, .158), (.028, .168)], GLASS, 12)
parts.append(["k", 2.62, r3(C + .004), 8.72, 2.62, r3(C + .004), 8.88, .3, .008, TOWEL])  # a bar towel over the edge
box(2.846, C - .17, 8.8, .006, .172, .16, TOWEL)
lathe(2.5, C, 8.2, [(0, 0), (.07, 0), (.09, .05), (.085, .05), (.066, .008), (0, .006)], WOOD, 14)  # a bowl of nuts
for k in range(26):
    t, r = k * 2.4, .012 * math.sqrt(k)
    lathe(2.5 + r * math.cos(t), C + .035 + .012 * (1 - r / .07), 8.2 + r * math.sin(t), [(0, 0), (.007, .006), (0, .013)], "#b98d5c", 5)
# Goblets hanging by their feet from a brass rack over the counter.
for u in (2.36, 2.64):
    rod((u, 2.36, 7.95), (u, 2.36, 9.0), .008, BRASS, 8)
    for v in (7.97, 8.98):
        rod((u, 2.36, v), (u, 2.75, v), .006, BRASS, 6)
for v in (8.0, 8.475, 8.95):
    rod((2.36, 2.36, v), (2.64, 2.36, v), .006, BRASS, 6)
for k in range(16):
    u, v = 2.43 + (k % 2) * .14, 8.07 + (k // 2) * .115
    lathe(u, 2.21, v, [(.036, 0), (.041, .03), (.03, .065), (.007, .08), (.007, .148), (.033, .156), (0, .158)], GLASS, 12)
# More bottles on the back bar, in the gaps, and spirits under a row of plain labels.
for k in range(9):
    v, c = 9.45 + k * .1, SPIRITS[k % 6]
    lathe(.42, .94, v - .9, [(0, 0), (.037, 0), (.037, .17), (.014, .22), (.014, .28), (0, .285)], c, 12)
    lathe(.42, .94, v - .9, [(.0378, .05), (.0378, .13)], "#e9dfc2", 12)
for k in range(3):  # a stack of cups by the sink, a coffee machine beside it
    lathe(.75, .94 + k * .035, 10.98, [(.022, 0), (.038, .05), (.035, .05), (0, .02)], PORCELAIN, 12)
box(.56, .94, 10.5, .4, .36, .56, NICKEL)
box(.72, .97, 10.5, .14, .2, .46, "#1d1d1f")
box(.56, 1.3, 10.5, .42, .03, .58, IRON)
for v in (10.38, 10.62):
    rod((.76, 1.15, v), (.76, 1.08, v), .022, NICKEL, 10)
    rod((.76, 1.12, v), (.9, 1.1, v), .012, DARK, 8)

# --- the walls ---------------------------------------------------------------------------------------------------------
for v in (2.05, 4.0):  # the lane's side of the front room, round its window
    sconce("u", UE, -1, v)
for v in (1.4, 3.3):
    sconce("u", WI, 1, v)
for v in (7.9, 9.75, 12.02, 13.15, 15.25, 16.75):
    sconce("u", UE, -1, v)
sconce("u", WI, 1, 6.95)
for u in (1.25, 4.25):
    ceiling_lamp(u, 6.6)
ceiling_lamp(1.5, 13.0)
sconce("v", BACK, -1, 3.1)
sconce("v", BACK, -1, 5.1)
framed(0, "u", WI, 1, 2.35, 1.86, .9, .6)
framed(1, "u", WI, 1, .78, 1.83, .34, .44)
framed(2, "u", UE, -1, 4.45, 1.8, .5, .4)  # over the plain bands that hung there
framed(3, "v", 7.55, -1, 1.68, 1.87, .5, .36)
framed(4, "u", UE, -1, 11.3, 1.8, .7, .5)
framed(5, "u", UE, -1, 12.58, 1.75, .4, .3)
framed(6, "u", 2.80, 1, 15.3, 1.68, .5, .3)
framed(7, "u", 2.80, 1, 16.4, 1.65, .4, .26)
framed(8, "u", UE, -1, 16.1, 1.86, .62, .8)
framed(9, "u", UE, -1, 10.45, 1.8, .34, .44)
framed(10, "v", BACK, -1, 4.1, 1.9, .8, .56)
framed(11, "v", 7.67, 1, 4.0, 1.66, .3, .3)
framed(12, "u", WI, 1, 5.75, 1.73, .34, .44, WOOD, .03)  # the slate by the dart board: today's soup, a glass, a sandwich, in chalk
# A plate rail along the dividing wall over the stove, with plates and a coffee mill.
box(2.3, 2.33, 7.48, 1.5, .025, .13, WOOD, 0, "oak")
for k, u in enumerate((1.72, 1.98, 2.62, 2.88)):
    for r, d, c in ((.095, 0, PORCELAIN), (.07, .004, "#4a6a8a" if k % 2 else "#8a4a40"), (.058, .006, PORCELAIN)):
        parts.append(["k", u, 2.455, r3(7.515 - d), u, 2.455, r3(7.51 - d), r3(r * 1.8), r3(r * 1.8), c])
# Cornice and picture rail: a run of moulding where the walls meet the ceiling.
for u0, v0, u1, v1 in ((WI, WI, UE, 7.55), (2.80, 7.67, UE, BACK)):
    for (a, b), size in (((((u0 + u1) / 2, v0 + .03)), (u1 - u0, .06)), ((((u0 + u1) / 2, v1 - .03)), (u1 - u0, .06)), (((u0 + .03, (v0 + v1) / 2)), (.06, v1 - v0)), (((u1 - .03, (v0 + v1) / 2)), (.06, v1 - v0))):
        if u0 == 2.80 and a < 3 and size[0] == .06:  # the bar's side is open as far as the partition
            b, size = (11.70 + v1) / 2, (.06, v1 - 11.70)
        box(a, 2.68, b, size[0], .07, size[1], CORNICE)
# Cast-iron radiators under the lane's windows, against the panelling: no room for a body behind them anyway.
for v in (3.1, 14.33):
    for k in range(11):
        box(UE - .075, .1, v - .4 + k * .08, .1, .6, .05, IRON_PAINT)
    for y in (.16, .6):
        rod((UE - .075, y, v - .43), (UE - .075, y, v + .43), .022, IRON_PAINT, 8)
# Plants and jars on the window sills, inside the net curtains' line.
for u, s in ((1.45, .9), (2.2, 1.15), (2.9, .85)):
    plant(u, .96, .235, s)
plant(UE + .03, .86, 8.35, .8, "#d8d2c4")
plant(UE + .03, .86, 9.1, .8)
plant(UE + .03, .86, 2.75, .85, "#d8d2c4")

# --- the beams: dried hops, as in many a Flemish café --------------------------------------------------------------------
for v in (1.65, 5.25):  # of the front room (every 0.9 m from 0.75 m in)
    garland(WI + .15, UE - .15, v - .075, 2.6)
for v in (8.12 + .9 * 2, 8.12 + .9 * 6, 8.12 + .9 * 8):
    garland(2.95, UE - .15, v - .075, 2.6)

OUT.write_text(json.dumps({"dressing": parts, "pictures": pictures}, separators=(",", ":")) + "\n", encoding="utf-8", newline="\n")
print(f"{len(parts)} parts, {len(pictures)} pictures, {OUT.stat().st_size / 1024:.0f} KB")
