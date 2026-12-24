"""The friends' house's facing brick (tools/friends_house.py): a slim whitish brick of 21 x 5 cm, laid without a pattern
(whole bricks with now and then a half or a three-quarter one) and left with deep, open, dark joints of 12 mm.

  tools/.venv/Scripts/python.exe tools/slim_brick.py
  tools/.venv/Scripts/python.exe tools/ktx2.py --only slim_brick_color slim_brick_normal slim_brick_rough
  tools/.venv/Scripts/python.exe tools/ktx2.py --half --only slim_brick_color slim_brick_normal slim_brick_rough

It writes the colour, normal and roughness maps (and their half-size copies) into web/public/textures/, the tile's size
into sizes.json there, and web/src/data/slim_brick.json: which brick lies where, for the joints the game cuts into the
wall close by (web/src/world/slimBrick.ts). One tile is 2.00 m each way: 32 courses of 62.5 mm, each of 144 cells of
13.9 mm; a brick is 16 cells long (a half 8, a three-quarter 12), its joint the last 12 mm of them.
"""
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))
from textures import WEB, halves, normal_map, save_webp, stones, value_noise  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
TILE, COURSES, CELLS = 2.0, 32, 144
JOINT = .012
SEED = 2025


def courses(rng):
    """Each course's bricks as (first cell, cells), laid so that no upright joint stands over one of the course below
    (nor nearer than 4 cm to it), and rarely over one of the course before that."""
    rows = []
    for c in range(COURSES):
        best = None
        for _ in range(4000):
            kinds = [16] * 9
            r = rng.random()
            if r < .62:  # one whole brick as two halves, in two places
                kinds = [16] * 8 + [8, 8]
            elif r < .86:  # three whole ones as four three-quarter ones
                kinds = [16] * 6 + [12] * 4
            rng.shuffle(kinds)
            if any(a < 16 and b < 16 for a, b in zip(kinds, kinds[1:] + kinds[:1])):
                continue  # never two cut bricks side by side
            at = int(rng.integers(0, CELLS))
            row, x = [], at
            for k in kinds:
                row.append((x % CELLS, k))
                x += k
            heads = {a for a, _ in row}
            gap = lambda other: min(min((a - b) % CELLS, (b - a) % CELLS) for a in heads for b in other)
            under = [gap({a for a, _ in rows[c - 1]})] if c else []
            if c == COURSES - 1:
                under.append(gap({a for a, _ in rows[0]}))
            if under and min(under) < 3:
                continue
            twice = sum(1 for a in heads if c > 1 and any(min((a - b) % CELLS, (b - a) % CELLS) < 2 for b, _ in rows[c - 2]))
            score = twice - .3 * min(under, default=3)
            if best is None or score < best[0]:
                best = (score, sorted(row))
            if best[0] < .8:
                break
        rows.append(best[1])
    return rows


def maps(rows, size=2048, rng=None):
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
    px = size / TILE  # pixels a metre
    cell, high, joint = size / CELLS, size / COURSES, JOINT * px
    noise = lambda c: value_noise((size, size), c, rng)
    # The clay's edge wanders by a millimetre: pressed in a mould, not cut.
    wob = 1.3
    wx, wy = xx + wob * (2 * noise(32) - 1), yy + wob * (2 * noise(64) - 1)
    # Rows are counted from the wall's foot up: the picture's first row of pixels is its top.
    up = size - 1e-3 - wy
    course = np.clip(np.floor((size - 1e-3 - yy) / high), 0, COURSES - 1).astype(int)
    start, length, number = (np.zeros((COURSES, CELLS), np.int32) for _ in range(3))
    n = 0
    for c, row in enumerate(rows):
        for a, k in row:
            for i in range(k):
                start[c, (a + i) % CELLS], length[c, (a + i) % CELLS], number[c, (a + i) % CELLS] = i, k, n
            n += 1
    col = np.floor(xx / cell).astype(int) % CELLS
    k = number[course, col]
    inx = wx - (np.floor(xx / cell) - start[course, col]) * cell
    long_ = length[course, col] * cell
    iny = up - course * high
    edge = np.minimum(np.minimum(inx, long_ - joint - inx), np.minimum(iny, high - joint - iny))  # pixels inside the brick
    # The corners a little rounded.
    cx, cy = np.minimum(inx, long_ - joint - inx), np.minimum(iny, high - joint - iny)
    r = 3.0 + 3.0 * noise(64)
    corner = r - np.hypot(np.clip(r - cx, 0, None), np.clip(r - cy, 0, None))
    edge = np.where((cx < r) & (cy < r), np.minimum(edge, corner), edge)
    face = np.clip(edge / 1.6 + .5, 0, 1)
    soft = np.clip(edge / 6, 0, 1) ** .5
    grain = rng.random((size, size))
    fine = .5 * noise(4) + .5 * grain
    cloud, mottle = noise(64), noise(16)
    # A brick's own shade: nearly all of one even whitish grey, some a little darker or creamier, the odd one greyer.
    tone = .828 + .05 * (rng.random(n) - .5)
    grey = rng.random(n)
    tone = np.where(grey < .10, tone - .055, np.where(grey > .93, tone + .03, tone))
    warm = .012 + .022 * (rng.random(n) - .35)
    own, f1, _ = stones(size, 16, rng)
    pits = rng.random((size // 16) ** 2)
    pit = np.clip((.05 + .17 * rng.random((size // 16) ** 2)[own] - f1 + .16 * (noise(4) - .5)) * 8, 0, 1) * (pits < .07)[own]
    crease = np.clip((.03 - np.abs(noise(32) - .5)) * 34, 0, 1) * (noise(64) > .62)
    bloom = np.clip((noise(128) - .52) * 3, 0, 1) * (.5 + .5 * mottle)  # lime left on the face
    shade = tone[k] * (.955 + .05 * cloud + .055 * (mottle - .5) + .075 * (fine - .5)) + .02 * bloom
    shade = shade * (1 - .26 * pit) * (1 - .09 * crease) * (.93 + .07 * soft)
    hue = np.stack([1 + warm[k], np.full_like(shade, 1.0), 1 - 1.5 * warm[k]], -1)
    sand = .35 + .05 * noise(32) + .07 * (fine - .5)
    color = shade[..., None] * hue * face[..., None] + sand[..., None] * np.array([1.0, .975, .94]) * (1 - face[..., None])
    albedo = Image.fromarray((np.clip(color, 0, 1) * 255).round().astype(np.uint8))
    lean = rng.random((n, 2)) - .5
    tilt = lean[k, 0] * (inx / long_ - .5) + lean[k, 1] * (iny / high - .5)
    height = face * (3.2 + 1.3 * soft + .7 * tilt + .45 * mottle + 1.5 * noise(32) + .34 * (fine - .5) - .9 * pit - .4 * crease) + (1 - face) * .5 * fine
    normal = normal_map(height, 1.35)
    rough = Image.fromarray((np.clip(np.where(face > .5, .87 + .07 * mottle + .05 * pit, .98), 0, 1) * 255).astype(np.uint8))
    return albedo, normal, rough


def main():
    rng = np.random.default_rng(SEED)
    rows = courses(rng)
    halves_, threes = sum(k == 8 for r in rows for _, k in r), sum(k == 12 for r in rows for _, k in r)
    print(f"{sum(map(len, rows))} bricks, {halves_} halves, {threes} three-quarter ones")
    albedo, normal, rough = maps(rows, rng=rng)
    save_webp(albedo, WEB / "slim_brick_color.webp", 2048, 86)
    save_webp(normal, WEB / "slim_brick_normal.webp", 1024, 88)
    save_webp(rough, WEB / "slim_brick_rough.webp", 512)
    sizes = json.loads((WEB / "sizes.json").read_text(encoding="utf-8"))
    sizes["slim_brick"] = TILE
    (WEB / "sizes.json").write_text(json.dumps(sizes, indent=1), encoding="utf-8", newline="\n")
    halves({"slim_brick"})
    # First cells and lengths, a course a string from the foot up: a letter a brick start ("a" whole, "b" three-quarter, "c" half).
    out = []
    for row in rows:
        s = ["."] * CELLS
        for a, k in row:
            s[a] = {16: "a", 12: "b", 8: "c"}[k]
        out.append("".join(s))
    (ROOT / "web/src/data/slim_brick.json").write_text(json.dumps({"tile": TILE, "cells": CELLS, "joint": JOINT, "courses": out}, indent=0) + "\n", encoding="utf-8", newline="\n")
    mean = np.asarray(albedo, float).mean((0, 1)) / 255
    print("mean colour", mean.round(3))


if __name__ == "__main__":
    main()
