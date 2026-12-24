"""The open-data houses' roofs once more from the laser scan, wing by wing.

The first fit (tools/roofs.py) laid one roof over a footprint's whole rectangle when no single cut explained the heights
clearly better. An L-shaped house so got one big roof that hung over its own garden, with a ceiling of brick under it and
trees through it (some 120 houses), and some pitched houses got a flat roof. Here every house the scan saw is measured
again: how far its drawn roof lies from the laser's heights, and how much of it hangs over open ground. Where a new fit
is clearly better, its roofs, its walls' tops and its flat lids are replaced:

- the footprint is cut along its own wall directions, at its corners and every metre, into parts with one roof each
  (`split`): flat, a gable along or across, a hip or a lean-to, fitted to the heights with trees, chimneys and dormers
  left out. A part pays for itself, and a roof pays for every square metre it reaches past the walls;
- the parts' eaves that are nearly level are made level, and a wing's gable runs on into the slope of the part it meets
  (`valleys`), so the two roofs join in a valley;
- the walls stand from the ground up to their own part's eaves, a flat part gets its lid (as tools/flat_lids.py), and a
  window that would stand above its wall now, or inside another part, goes; a wall that became taller gets its upper
  row, a free gable end its window (as tools/facades.py lays them out).

Left alone: houses a model of ours stands in for, landmarks, private homes, and houses newer than the scan. It goes over
them until nothing changes any more (four times, some five minutes). Heights in the game are the laser's less ZERO.

Works on web/src/data/village.json and house_shell.json in place; needs the open geodata (BRIELTJE_GEO). Afterwards
tools/drive_cars.mjs (a car on a yard whose walls changed) and the counts in web/src/world/roofPlan.test.mjs:
    tools/.venv/Scripts/python.exe tools/refit_roofs.py [--dry] [--report out.json]
"""
import glob
import json
import math
import os
import struct
import sys
from concurrent.futures import ProcessPoolExecutor

import numpy as np
import shapely
from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import unary_union
from shapely.strtree import STRtree

from straighten_pavings import HOMES, RING, VILLAGE

ZERO = 24.09  # m: the laser's height of the game's zero (median over 156 plain houses; half of them within 4 cm)
NOT_WALLS = {"nb_roof", "nb_hedge", "nb_glass"}
OVER = 0.2  # m: a flat roof's lid stands out over its walls, and is as thick
FOOT = 2.3  # m: no eaves lower than this over the house's ground
CAP = 1.0  # m: a point further than this off a roof counts as this far (a tree, a chimney, a dormer)
PART = 7.0  # what a part costs, in squared metres of height over a square metre: 28 points half a metre off...
MORE = 0.012  # ...and this much more per m2 of the whole house: a big hall has no small corners
LOW = 1.6  # m over the house's ground: lower than this the scan saw no roof (a glass veranda, a wing built later)...
VERANDA = 2.9  # m: ...so it gets a low one, this high
PAST = 1.1  # what a square metre of roof past the walls costs
SMALL = 6.0  # m2: no part smaller than this
NARROW = 1.8  # m: nor narrower
FLAT, STEEP = 0.2, 1.75  # rise per metre of a pitched roof
RISE = 0.4  # m: a roof that rises less is a flat one (tools/flat_lids.py takes it for one too)
CROWN = 13.5  # m over the house's ground: higher up it is a tree
ROUGH = 0.9  # m: as rough as this about its own plane, the scan saw a tree (83% of the trees, 2.5% of the roofs)
DEPTH = 4  # cuts in a row
LEVEL = 0.45  # m: eaves this close are made level
RIDGES = 0.4  # m: ridges in one line this close are one ridge
HANGS = 3.0  # how much worse than a metre off the scan a square metre of roof over open ground is
SHARE = 0.72  # a new roof's error (the squared metres off the scan, the ground it hangs over) is at most this share of the old
BETTER = 0.12  # m: and it lies this much closer to the scan, or hangs over OPEN less
OPEN = 3.0  # m2


# ---------------------------------------------------------------- the fit, in a house's own frame (s, t)

class Fit:
    """One roof over the box (x0, y0, x1, y1): h = top - k * f(s, t), or flat."""
    __slots__ = ("box", "shape", "top", "k", "cost", "n", "poly")

    def __init__(self, box_, shape, top, k, cost, n, poly):
        self.box, self.shape, self.top, self.k, self.cost, self.n, self.poly = box_, shape, top, k, cost, n, poly


def ways(b, s, t):
    """How far each point lies from the ridge (gable, hip) or up the slope (lean-to), per shape."""
    x0, y0, x1, y1 = b
    cx, cy, a, c = (x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0) / 2, (y1 - y0) / 2
    ds, dt = np.abs(s - cx), np.abs(t - cy)
    out = {"gable_s": dt, "gable_t": ds}
    out["hip"] = np.maximum(dt, ds - (a - c)) if a >= c else np.maximum(ds, dt - (c - a))
    out["shed_s"], out["shed_t"] = s - x0, t - y0
    return out


def run_of(b, shape):
    """Metres from the ridge to the eaves (a lean-to: across its whole box)."""
    w, d = b[2] - b[0], b[3] - b[1]
    return {"gable_s": d / 2, "gable_t": w / 2, "hip": min(w, d) / 2, "shed_s": w, "shed_t": d}.get(shape, 1.0)


def solve(f, h):
    """top and k of h = top - k f by least squares, the points far off it left out twice."""
    keep = np.ones(len(h), bool)
    for _ in range(3):
        fk, hk = f[keep], h[keep]
        n = len(hk)
        if n < 6:
            return None
        mf, mh = fk.mean(), hk.mean()
        var = ((fk - mf) ** 2).sum()
        if var < 1e-6:
            return None
        k = -((fk - mf) * (hk - mh)).sum() / var
        top = mh + k * mf
        r = np.abs(h - (top - k * f))
        lim = max(0.55, 2.2 * float(np.median(r[keep])))
        new = r < lim
        if new.sum() < max(6, 0.35 * len(h)) or (new == keep).all():
            break
        keep = new
    return top, k


def fit(poly, whole, pts, h, low):
    """The best roof over a part `poly` of the footprint `whole`; `low`: the lowest its eaves may be."""
    each = PART + MORE * whole.area
    b = tuple(round(v, 3) for v in tidy(poly).bounds)
    w, d = b[2] - b[0], b[3] - b[1]
    past = max(0.0, w * d - box(*b).intersection(whole).area - 0.03 * w * d)
    inside = max(0.0, w * d - poly.area) - past  # over another part: cheaper, but not free
    base = each + PAST * past + 0.25 * max(0.0, inside)
    if min(w, d) < NARROW:
        base += 6
    if len(pts):
        m = shapely.contains_xy(poly, pts[:, 0], pts[:, 1])
        s, t, hh = pts[m, 0], pts[m, 1], h[m]
    else:
        s = t = hh = np.zeros(0)
    n = len(hh)
    if n < 4:
        # Too small for the laser's cells, or under a tree: level, as high as what is there (`unseen` gives it its height
        # if nothing is).
        top = float(np.median(hh)) if n else low
        return Fit(b, "flat", max(low, top), 0.0, base + 0.15 * poly.area, n, poly)
    rho = lambda r: float(np.minimum(r * r, CAP * CAP).sum())
    med = float(np.median(hh))
    near = hh[np.abs(hh - med) < 0.8]
    level = float(np.percentile(near, 60)) if len(near) else med
    best = Fit(b, "flat", max(low, level), 0.0, base + rho(hh - max(low, level)), n, poly)
    if n >= 8:
        for shape, f in ways(b, s, t).items():
            got = solve(f, hh)
            if got is None:
                continue
            top, k = got
            run = run_of(b, shape)
            if shape.startswith("shed"):
                if not FLAT * 0.6 <= abs(k) <= STEEP or abs(k) > 0.6 and w * d > 4 * run * run:
                    continue  # (a long narrow strip that steep is a row of trees over it)
                if min(top, top - k * run) < low:  # its low side lifted: the slope turns about its high side
                    hi = max(top, top - k * run)
                    if hi - low < FLAT * 0.6 * run:
                        continue
                    k = (hi - low) / run * (1 if k > 0 else -1)
                    top = hi if k > 0 else low
                extra = 2.0
            else:
                if not FLAT <= k <= STEEP:
                    continue
                if top - k * run < low:
                    if top - low < FLAT * run:
                        continue
                    k = (top - low) / run
                extra = 0.5 if shape.startswith("gable") else 1.5
            if abs(k) * run < RISE:
                continue
            c = base + extra + rho(hh - (top - k * f))
            if c < best.cost:
                best = Fit(b, shape, top, k, c, n, poly)
    return best


def pieces(g):
    return [q for q in getattr(g, "geoms", [g]) if q.geom_type == "Polygon" and not q.is_empty]


def lines(poly):
    """Where a part may be cut: at its corners, and every metre across a bigger one."""
    poly = tidy(poly)
    x0, y0, x1, y1 = poly.bounds
    cs = np.array(poly.exterior.coords[:-1])
    out = set()
    for axis, lo, hi in ((0, x0, x1), (1, y0, y1)):
        at = sorted({round(float(v), 2) for v in cs[:, axis] if lo + 1.2 < v < hi - 1.2})
        kept = []
        for v in at:
            if not kept or v - kept[-1] > 0.3:
                kept.append(v)
        if hi - lo > 2 * NARROW + 0.6:
            step = 1.0 if hi - lo < 40 else 2.0
            kept += [v for v in np.arange(lo + NARROW + 0.2, hi - NARROW, step) if all(abs(v - q) > 0.45 for q in kept)]
        out |= {(axis, round(float(v), 2)) for v in kept}
    return sorted(out)


def cut(poly, axis, at):
    x0, y0, x1, y1 = poly.bounds
    a = box(x0 - 1, y0 - 1, at, y1 + 1) if axis == 0 else box(x0 - 1, y0 - 1, x1 + 1, at)
    out = []
    for half in (poly.intersection(a), poly.difference(a)):
        for q in pieces(half.buffer(-0.3, join_style=2).buffer(0.3, join_style=2)):  # no slivers along a crooked wall
            if q.area < SMALL:
                return None
            out.append(q)
    return out if len(out) > 1 else None


def tidy(poly):
    """The outline without its little steps, for a roof's box and the places to cut."""
    q = poly.simplify(0.25)
    return q if q.is_valid and q.geom_type == "Polygon" and abs(q.area - poly.area) < 0.04 * poly.area else poly


def share(parts, whole):
    """The parts' outlines made to fill the whole footprint exactly: what the cuts left over goes to the part it lies
    along."""
    exact = lambda op, a, b: shapely.MultiPolygon(pieces(op(a, b, grid_size=0.001)))  # (no loose lines)
    done = Polygon()
    for f in parts:
        f.poly = max(pieces(exact(shapely.difference, exact(shapely.intersection, f.poly, whole), done)), key=lambda q: q.area)
        done = exact(shapely.union, done, f.poly)
    for q in sorted(pieces(exact(shapely.difference, whole, done)), key=lambda q: -q.area):
        f = max(parts, key=lambda f: q.buffer(0.02, join_style=2).intersection(f.poly).area)
        f.poly = max(pieces(exact(shapely.union, f.poly, q)), key=lambda q: q.area)


def grown(parts, whole, pts, h, low):
    """A part that got a strip of wall along it (`share`): its roof again, over that too."""
    for i, f in enumerate(parts):
        if f.n and f.shape != "flat" and f.poly.difference(box(*f.box).buffer(0.12, join_style=2)).area > 1.0:
            g = fit(f.poly, whole, pts, h, low)
            if g.shape == f.shape and g.cost < f.cost + PART / 2:
                parts[i] = g


def split(poly, whole, pts, h, low, depth, memo):
    key = (tuple(round(v, 1) for v in poly.bounds), round(poly.area, 1), depth)
    if key in memo:
        return memo[key]
    one = fit(poly, whole, pts, h, low)
    best = ([one], one.cost)
    if depth and one.cost > 2 * PART and poly.area > 2 * SMALL:
        tries = []
        for axis, at in lines(poly):
            parts = cut(poly, axis, at)
            if parts:
                tries.append((sum(fit(q, whole, pts, h, low).cost for q in parts), axis, at, parts))
        tries.sort(key=lambda a: a[0])
        for cost, _, _, parts in tries[: 7 if depth >= DEPTH - 1 else 4]:
            if cost > 1.6 * best[1] and depth < DEPTH - 1:
                continue
            got = [split(q, whole, pts, h, low, depth - 1, memo) for q in parts]
            total = sum(c for _, c in got)
            if total < best[1]:
                best = ([f for fs, _ in got for f in fs], total)
    memo[key] = best
    return best


def axis_of(poly):
    """The direction of the footprint's walls (radians): the one most of their length lies along or across."""
    c = np.array(poly.exterior.coords)
    d = np.diff(c, axis=0)
    ln = np.hypot(d[:, 0], d[:, 1])
    a = np.arctan2(d[:, 1], d[:, 0])
    best, at = -1.0, 0.0
    for k in np.argsort(-ln)[:8]:
        off = np.abs((a - a[k] + math.pi / 4) % (math.pi / 2) - math.pi / 4)
        score = float((ln * np.exp(-((off / 0.03) ** 2))).sum())
        if score > best + 1e-6:
            w = ln * (off < 0.05)
            turn = (a - a[k] + math.pi / 4) % (math.pi / 2) - math.pi / 4
            best, at = score, float(a[k] + (turn * w).sum() / w.sum())
    return at


# ---------------------------------------------------------------- joining the parts

def eaves_of(f):
    if f.shape == "flat":
        return f.top
    if f.shape.startswith("shed"):
        return min(f.top, f.top - f.k * run_of(f.box, f.shape))
    return f.top - f.k * run_of(f.box, f.shape)


def ridge_of(f):
    if f.shape.startswith("shed"):
        return max(f.top, f.top - f.k * run_of(f.box, f.shape))
    return f.top


def height(f, s, t, b=None):
    """The roof of `f` at points, its slopes run on past its box."""
    if f.shape == "flat":
        return np.full(np.shape(s), f.top, float)
    return f.top - f.k * ways(b or f.box, np.asarray(s, float), np.asarray(t, float))[f.shape]


def valleys(parts):
    """Per part the box its roof is drawn over: a gable's or hip's end that meets another part's slope runs on into it
    until that slope is higher than its ridge."""
    out = []
    for f in parts:
        b = list(f.box)
        if f.shape.startswith(("gable", "hip")):
            x0, y0, x1, y1 = f.box
            along_s = f.shape == "gable_s" or (f.shape.startswith("hip") and x1 - x0 >= y1 - y0)
            for end in (0, 1):
                line = (x0, x1)[end] if along_s else (y0, y1)[end]
                out_ = -1 if end == 0 else 1
                for g in parts:
                    if g is f or g.shape == "flat" or g.shape.startswith("shed"):
                        continue
                    gx0, gy0, gx1, gy1 = g.box
                    # It lies against this end, over most of its width.
                    lo, hi = (max(y0, gy0), min(y1, gy1)) if along_s else (max(x0, gx0), min(x1, gx1))
                    width = (y1 - y0) if along_s else (x1 - x0)
                    edge = (gx1, gx0)[end] if along_s else (gy1, gy0)[end]
                    if hi - lo < 0.6 * width or abs(edge - line) > 0.4:
                        continue
                    mid = (y0 + y1) / 2 if along_s else (x0 + x1) / 2
                    deep = ((gx1 - gx0) if along_s else (gy1 - gy0)) / 2
                    steps = np.arange(0.0, deep + 0.01, 0.1)
                    at = line + out_ * steps
                    hs = height(g, at, np.full(len(at), mid)) if along_s else height(g, np.full(len(at), mid), at)
                    over = np.nonzero(hs >= ridge_of(f) - 0.02)[0]
                    if not len(over) or hs[-1] - hs[0] < 0.3:
                        continue  # it never gets as high (this part's gable stands over it), or its slope does not face here
                    more = float(steps[over[0]]) + 0.15
                    if f.shape == "hip":
                        more += run_of(f.box, "hip")  # its sloping end inside the other part
                    if along_s:
                        b[0 if end == 0 else 2] += out_ * more
                    else:
                        b[1 if end == 0 else 3] += out_ * more
                    break
        out.append(tuple(b))
    return out


def touching(f, g):
    return box(*f.box).buffer(0.3).intersection(box(*g.box)).area > 0.3


def unseen(parts, pts, h, rough, low):
    """A part no laser cell fell on, or one with a crown over it (rough, and high over a part it touches): the pitched
    roof beside it goes on over it where it is as wide, or else it gets the lowest eaves of the parts it touches."""
    for f in list(parts):
        by = [g for g in parts if g is not f and g.n and touching(f, g)]
        if not by:
            continue
        lowest = min(eaves_of(g) for g in by)
        if f.n:
            m = shapely.contains_xy(f.poly, pts[:, 0], pts[:, 1])
            crown = m.any() and np.mean(rough[m] > 0.55) >= 0.6 and eaves_of(f) >= max(lowest + 1.0, low + 1.5)
            spike = f.poly.area < 45 and ridge_of(f) > max(ridge_of(g) for g in by) + 2.5 and np.mean(rough[m] > 0.4) > 0.3
            if not crown and not spike:
                continue
        x0, y0, x1, y1 = f.box
        on = [g for g in by if g.shape.startswith(("gable", "shed")) and (
            abs(g.box[1] - y0) + abs(g.box[3] - y1) < 0.8 and g.shape in ("gable_s", "shed_t")
            or abs(g.box[0] - x0) + abs(g.box[2] - x1) < 0.8 and g.shape in ("gable_t", "shed_s"))]
        if on:
            g = max(on, key=lambda q: q.poly.area)
            g.box = (min(x0, g.box[0]), min(y0, g.box[1]), max(x1, g.box[2]), max(y1, g.box[3]))
            g.poly = max(pieces(g.poly.buffer(0.05, join_style=2).union(f.poly.buffer(0.05, join_style=2)).buffer(-0.05, join_style=2)), key=lambda q: q.area)
            parts.remove(f)
        else:
            f.shape, f.k, f.top = "flat", 0.0, max(low, lowest)


def one_ridge(parts):
    """Gables in one line, their ridges and slopes nearly the same: one roof, cut by what stands against it."""
    for f in parts:
        for g in parts:
            if g is f or f.shape != g.shape or not f.shape.startswith("gable") or not touching(f, g):
                continue
            i = 1 if f.shape == "gable_s" else 0
            if abs((f.box[i] + f.box[i + 2]) - (g.box[i] + g.box[i + 2])) > 1.2 or abs(f.top - g.top) > RIDGES:
                continue
            top = (f.top * f.n + g.top * g.n) / max(1, f.n + g.n)
            for q in (f, g):
                run, eaves = run_of(q.box, q.shape), eaves_of(q)
                if FLAT * 0.8 <= (top - eaves) / run <= STEEP * 1.1:
                    q.top, q.k = top, (top - eaves) / run


def level(parts):
    """Parts that touch, their eaves nearly level: level, a pitched one's ridge as it is."""
    tops = [eaves_of(f) for f in parts]
    group = list(range(len(parts)))
    for i, f in enumerate(parts):
        for j in range(i):
            g = parts[j]
            if (f.shape == "flat") != (g.shape == "flat") or abs(tops[i] - tops[j]) > (0.3 if f.shape == "flat" else LEVEL):
                continue
            if touching(f, g):
                a, b = group[i], group[j]
                group = [b if q == a else q for q in group]
    for k in set(group):
        own = [i for i in range(len(parts)) if group[i] == k]
        if len(own) < 2:
            continue
        w = [math.sqrt(parts[i].poly.area) for i in own]
        y = sum(tops[i] * v for i, v in zip(own, w)) / sum(w)
        for i in own:
            f = parts[i]
            run = run_of(f.box, f.shape)
            if f.shape == "flat":
                f.top = y
            elif f.shape.startswith("shed"):
                hi = ridge_of(f)
                k_ = (hi - y) / run
                f.k = k_ if f.k > 0 else -k_
                f.top = hi if f.k > 0 else y
            elif FLAT * 0.8 <= (f.top - y) / run <= STEEP * 1.1:
                f.k = (f.top - y) / run


# ---------------------------------------------------------------- one house

def refit(job):
    """A house's new roofs, or None: {parts: [{poly, shape, eaves, ridge, ring}], error, was}."""
    ring, holes, pts, h, rough, low, old = job
    roof = h - (low - FOOT) > LOW
    seen_h, h = h, np.where(roof, h, low - FOOT + VERANDA)
    whole = Polygon(ring, holes)
    if not whole.is_valid:
        whole = whole.buffer(0)
        whole = max(pieces(whole), key=lambda q: q.area)
    turn = axis_of(whole)
    o = np.array(whole.exterior.coords[0])
    u = np.array([math.cos(turn), math.sin(turn)])
    v = np.array([-u[1], u[0]])
    to = lambda a: np.stack([(np.asarray(a, float) - o) @ u, (np.asarray(a, float) - o) @ v], -1)
    back = lambda a: o + np.asarray(a, float)[..., :1] * u + np.asarray(a, float)[..., 1:2] * v
    turned = lambda q: Polygon(to(np.array(q.exterior.coords)), [to(np.array(r.coords)) for r in q.interiors])
    local = shapely.set_precision(turned(whole), 0.001)
    local = max(pieces(local), key=lambda q: q.area)
    lp = to(pts)
    parts, cost = split(local, local, lp, h, low, DEPTH, {})
    unseen(parts, lp, h, rough, low)
    share(parts, local)
    grown(parts, local, lp, h, low)
    one_ridge(parts)
    level(parts)
    boxes = valleys(parts)
    past = unary_union([box(*b) for f, b in zip(parts, boxes) if f.shape != "flat"]).buffer(-0.35).difference(local.buffer(0.05))
    now = np.full(len(h), -1e9)
    for f in parts:
        m = shapely.contains_xy(f.poly.buffer(0.05), lp[:, 0], lp[:, 1])
        now[m] = np.maximum(now[m], height(f, lp[m, 0], lp[m, 1]))
    seen = (now > -1e8) & roof
    h = seen_h
    err = lambda a: float(np.sqrt(np.mean(np.minimum(np.abs(a), 3.0) ** 2))) if len(a) else 0.0
    res = {"new": err((now - h)[seen]), "was": err((old - h)[(old > -1e8) & roof]), "cost": cost, "n": int(seen.sum()), "hang": past.buffer(-0.7).buffer(0.7).area, "parts": []}
    for f, b in zip(parts, boxes):
        x0, y0, x1, y1 = b
        ey, ry = eaves_of(f), ridge_of(f)
        if f.shape == "flat":
            ey -= OVER  # the lid's top is what the laser saw
        part = {"poly": [back(np.array(r.coords)).tolist() for r in (f.poly.exterior, *f.poly.interiors)], "eaves": round(ey, 2), "ridge": round(ry, 2)}
        if f.shape != "flat":
            c = {"gable_s": [(x0, y0), (x1, y0), (x1, y1), (x0, y1)], "gable_t": [(x0, y1), (x0, y0), (x1, y0), (x1, y1)]}
            if f.shape == "hip":
                corners = c["gable_s"] if f.box[2] - f.box[0] >= f.box[3] - f.box[1] else c["gable_t"]
            elif f.shape == "shed_t":
                corners = c["gable_s"] if f.k < 0 else [(x1, y1), (x0, y1), (x0, y0), (x1, y0)]
            elif f.shape == "shed_s":
                corners = c["gable_t"] if f.k < 0 else [(x1, y0), (x1, y1), (x0, y1), (x0, y0)]
            else:
                corners = c[f.shape]
            part["ring"] = [[round(float(q[0]), 2), round(float(q[1]), 2)] for q in back(np.array(corners))]
            part["shape"] = f.shape.split("_")[0]
        else:
            part["shape"] = "flat"
        res["parts"].append(part)
    return res


# ---------------------------------------------------------------- the data

def shape(p):
    q = Polygon(p["p"][0], p["p"][1:])
    return q if q.is_valid else q.buffer(0)


def surface(r, pts):
    """The data's roof `r` at points, NaN outside its rectangle."""
    p = np.array(r["p"], float)
    al, ac = p[1] - p[0], p[3] - p[0]
    ln, w = np.linalg.norm(al), np.linalg.norm(ac)
    q = pts - p[0]
    a, b = q @ al / ln, q @ ac / w
    inside = (a > -1e-6) & (a < ln + 1e-6) & (b > -1e-6) & (b < w + 1e-6)
    lo, hi = r["y"], r["ridge"]
    kind = r.get("shape") or "gable"
    if kind == "shed":
        f = np.clip(b / w, 0, 1)
    elif kind == "hip":
        f = np.clip(np.minimum(np.minimum(b, w - b), np.minimum(a, ln - a)) / (min(ln, w) / 2), 0, 1)
    else:
        f = 1 - np.abs(b - w / 2) / (w / 2)
    return np.where(inside, lo + (hi - lo) * f, np.nan)


def roughness(grid):
    """How far (m, rms) each cell's 3 x 3 neighbours lie off their own best plane, the median of that round each cell:
    a tree's crown is rough all over, a roof only along its steps. Cells outside the house (NaN) don't count."""
    round_ = [(dy, dx) for dy in (-1, 0, 1) for dx in (-1, 0, 1)]
    around = lambda a: np.stack([np.pad(a, 1, constant_values=np.nan)[1 + dy:1 + dy + a.shape[0], 1 + dx:1 + dx + a.shape[1]] for dy, dx in round_], -1)
    h = around(grid)
    w = ~np.isnan(h)
    base = np.array([[1.0, dy, dx] for dy, dx in round_])
    m = np.einsum("...k,ki,kj->...ij", w.astype(float), base, base) + np.eye(3) * 1e-6
    v = np.einsum("...k,ki->...i", np.where(w, h, 0.0), base)
    off = np.where(w, h - np.linalg.solve(m, v[..., None])[..., 0] @ base.T, 0.0)
    n = w.sum(-1)
    r = np.where((n >= 5) & ~np.isnan(grid), np.sqrt((off ** 2).sum(-1) / np.maximum(n, 1)), np.nan)
    a = np.sort(around(r), -1)  # NaN last
    k = (~np.isnan(a)).sum(-1)
    mid = np.take_along_axis(a, np.maximum((k - 1) // 2, 0)[..., None], -1)[..., 0]
    return np.where(k > 0, mid, 0.0)


def modelled():
    """The outlines our models stand in for, and the landmarks' names."""
    rings, names = [], set()
    for path in glob.glob(str(VILLAGE.parents[2] / "public" / "models" / "*.glb")):
        with open(path, "rb") as f:
            head = f.read(20)
            tree = json.loads(f.read(struct.unpack("<I", head[12:16])[0]))
        for n in tree.get("nodes", []) + tree.get("scenes", []):
            e = n.get("extras") or {}
            if e.get("landmark"):
                names.add(e["landmark"])
            got = e.get("replaces") or []
            rings += json.loads(got) if isinstance(got, str) else got
    return [Polygon(r).buffer(0) for r in rings if len(r) > 2], names


def houses(data):
    """Each wall block that stands on the ground, with the blocks, roofs and lids over it."""
    P = data["prisms"]
    walls = [i for i, p in enumerate(P) if p["m"].startswith("nb_") and p["m"] not in NOT_WALLS]
    lids = [i for i, p in enumerate(P) if p["m"] == "nb_roof"]
    W, L = [shape(P[i]) for i in walls], [shape(P[i]) for i in lids]
    tw, tl = STRtree(W), STRtree(L)
    ground = []
    for k, i in enumerate(walls):
        p = P[i]
        if not any(j != k and P[walls[j]]["y0"] < p["y0"] - 0.05 and P[walls[j]]["y1"] > p["y0"] - 0.3
                   and W[j].intersection(W[k]).area > 0.5 * W[k].area for j in tw.query(W[k])):
            ground.append(k)
    low = set(ground)
    out = []
    for k in ground:
        G = W[k]
        if G.geom_type != "Polygon" or G.area < 1:
            continue
        up = [walls[j] for j in tw.query(G) if j not in low and W[j].intersection(G).area > 0.5 * W[j].area]
        out.append({"at": walls[k], "poly": G, "up": up, "roofs": [],
                    "lids": [lids[j] for j in tl.query(G) if L[j].intersection(G).area > 0.5 * L[j].area]})
    tg = STRtree([o["poly"] for o in out])
    for n, r in enumerate(data["roofs"]):
        q = Polygon(r["p"]).buffer(0)
        c = [(q.intersection(out[j]["poly"]).area, j) for j in tg.query(q)]
        if c and max(c)[0] > 0.5:
            out[max(c)[1]]["roofs"].append(n)
    return out


def hanging(data, house, walls):
    """m2 of its roofs over nothing: no wall block of any house reaches to a metre under their eaves."""
    total = 0.0
    tree, blocks = walls
    for n in house["roofs"]:
        r = data["roofs"][n]
        q = Polygon(r["p"]).buffer(0)
        own = [blocks[j][1] for j in tree.query(q) if blocks[j][0]["y1"] > r["y"] - 1.0]
        bare = q.buffer(-0.35).difference(unary_union(own).buffer(0.05)) if own else q.buffer(-0.35)
        total += bare.buffer(-0.7).buffer(0.7).area
    return total


def rounded(q, plainer=0.02):
    q = shapely.make_valid(q)
    q = max(pieces(q), key=lambda a: a.area)
    q = q.simplify(plainer) if plainer else q
    out = []
    for r in (q.exterior, *q.interiors):
        ring = [[round(x, 2), round(z, 2)] for x, z in r.coords[:-1]]
        ring = [a for a, b in zip(ring, ring[-1:] + ring[:-1]) if a != b]
        if len(ring) > 2 and Polygon(ring).area > 0.3:
            out.append(ring)
    return out


def plan(part):
    q = Polygon(part["poly"][0], part["poly"][1:])
    return q if q.is_valid else max(pieces(q.buffer(0)), key=lambda a: a.area)


def walls(parts):
    """The parts' wall blocks, one per height: (outline with holes, top, its parts). Blocks that touch share their corners:
    the game takes them for one house by those (web/src/world/houseKeys.ts)."""
    out = []
    for y in sorted({p["eaves"] for p in parts}):
        own = [k for k, p in enumerate(parts) if p["eaves"] == y]
        q = shapely.union_all([plan(parts[k]) for k in own], grid_size=0.001)
        out += [[rounded(a, 0), y, [k for k in own if a.buffer(0.01).contains(plan(parts[k]).representative_point())]] for a in pieces(q)]
    out = [b for b in out if b[0]]
    corners = [c for rings, _, _ in out for r in rings for c in r]
    for rings, _, _ in out:
        for n, r in enumerate(rings):
            full = []
            for a, b in zip(r, r[1:] + r[:1]):
                full.append(a)
                L = math.hypot(b[0] - a[0], b[1] - a[1])
                on = {}
                for c in corners:
                    t = ((c[0] - a[0]) * (b[0] - a[0]) + (c[1] - a[1]) * (b[1] - a[1])) / max(L, 1e-9)
                    if 0.03 < t < L - 0.03 and abs((c[0] - a[0]) * (b[1] - a[1]) - (c[1] - a[1]) * (b[0] - a[0])) / L < 0.012:
                        on[round(t, 2)] = c
                full += [on[t] for t in sorted(on)]
            rings[n] = full
    return out


def windows(openings, house, parts, base, others, blocks):
    """The house's openings that no longer have a wall behind them or stand inside another part, those that become lower
    (by number: their new top), and the new ones. `others`: a tree of all houses' outlines."""
    G = house["poly"]
    polys = [plan(p) for p in parts]

    def top(k, x, z):
        p = parts[k]
        if p["shape"] == "flat":
            return p["eaves"]
        at = surface({"p": p["ring"], "y": p["eaves"], "ridge": p["ridge"], "shape": p["shape"]}, np.array([[x, z]]))[0]
        return p["eaves"] if math.isnan(at) else max(p["eaves"], float(at))

    gone, lower, new, moved = set(), {}, [], {}
    solid = [Polygon(rings[0], rings[1:]).buffer(0.015) for rings, _, _ in blocks]

    def on_wall(o, s=0.0):
        """Its whole width on one block's wall, 20 cm from the wall's ends, moved `s` m along it."""
        a, b, n = np.array(o["a"], float), np.array(o["b"], float), np.array(o["n"], float)
        d = (b - a) / max(np.linalg.norm(b - a), 1e-6)
        line = LineString([a + d * (s - 0.2) - n * 0.12, b + d * (s + 0.2) - n * 0.12])
        return any(q.contains(line) for q in solid)

    def clear(o, s, rest):
        a, b, n = np.array(o["a"], float), np.array(o["b"], float), np.array(o["n"], float)
        L = np.linalg.norm(b - a)
        d = (b - a) / max(L, 1e-6)
        for q in rest:
            if q is o or np.dot(q["n"], n) < 0.9 or q["y"][1] < o["y"][0] - 0.1 or q["y"][0] > o["y"][1] + 0.1:
                continue
            t = sorted(float(np.dot(np.array(q[e]) - a, d)) for e in ("a", "b"))
            if abs(float(np.dot(np.array(q["a"]) - a, n))) < 0.4 and t[1] > s - 0.25 and t[0] < s + L + 0.25:
                return False
        return True
    near = G.buffer(0.35)
    kept = []
    for i, o in openings:
        m = ((o["a"][0] + o["b"][0]) / 2, (o["a"][1] + o["b"][1]) / 2)
        if not near.contains(Point(m)):
            continue
        n = o["n"]
        behind = Point(m[0] - n[0] * 0.35, m[1] - n[1] * 0.35)
        before = Point(m[0] + n[0] * 0.35, m[1] + n[1] * 0.35)
        own = next((k for k, q in enumerate(polys) if q.contains(behind)), None)
        if own is None:
            continue  # another house's
        if o["k"] == "w" and o["y"][0] > parts[own]["eaves"] - 0.2:
            gone.add(i)  # in the old roof's gable
            continue
        # Under its own roof over its whole width.
        limit = min(top(own, q[0] - n[0] * 0.1, q[1] - n[1] * 0.1) for q in (o["a"], o["b"], m))
        other = next((k for k, q in enumerate(polys) if k != own and q.contains(before)), None)
        if other is not None and o["y"][0] < top(other, before.x, before.y) + 0.1:
            gone.add(i)
        elif o["y"][1] > limit - 0.05:
            tall, left = o["y"][1] - o["y"][0], limit - 0.12 - o["y"][0]
            under = abs(top(own, *o["a"]) - top(own, *o["b"])) < 0.05  # the eaves over it, not a gable's slope
            if o["k"] in ("d", "g") and o["y"][0] < base + 0.6 and left > 1.85 or under and left > max(0.6, 0.62 * tall):
                lower[i] = round(limit - 0.12, 2)  # a door or a window under low eaves: a little lower
                kept.append((o, own))
            else:
                gone.add(i)
        else:
            kept.append((o, own))
    # Over the line between two wall blocks: moved along the wall until it stands on one, or gone.
    for i, o in openings:
        if i in gone or not any(q is o for q, _ in kept) or on_wall(o):
            continue
        step = next((s for k in range(1, 16) for s in (0.1 * k, -0.1 * k) if on_wall(o, s) and clear(o, s, [q for q, _ in kept])), None)
        if step is None:
            if any(on_wall({**o, "a": m, "b": m}) for m in [[(o["a"][k] + o["b"][k]) / 2 for k in (0, 1)]]):
                gone.add(i)  # (on no wall of ours at all: not ours to judge)
                kept = [q for q in kept if q[0] is not o]
            continue
        a, b = np.array(o["a"], float), np.array(o["b"], float)
        d = (b - a) / np.linalg.norm(b - a) * step
        moved[i] = {"a": [round(float(v), 2) for v in a + d], "b": [round(float(v), 2) for v in b + d]}
        kept = [({**q, **moved[i]}, k) if q is o else (q, k) for q, k in kept]
    # As tools/facades.py lays them out: a second row over the first where the walls are 4.8 m or more...
    for o, own in kept:
        h = parts[own]["eaves"] - base
        if o["y"][0] > base + 1.6 or o["k"] == "g" or h < 4.8 or G.area < 45:
            continue
        a, b = np.array(o["a"], float), np.array(o["b"], float)
        mid = (a + b) / 2
        if any(q["y"][1] > base + 3.4 and math.hypot((q["a"][0] + q["b"][0]) / 2 - mid[0], (q["a"][1] + q["b"][1]) / 2 - mid[1]) < 1.6 for q, _ in kept):
            continue
        wide = float(np.linalg.norm(b - a))
        d = (b - a) / max(wide, 1e-6)
        w = min(max(wide, 0.9), 1.6) if o["k"] == "w" else 1.2
        p0, p1 = mid - d * w / 2, mid + d * w / 2
        ahead = Point(mid[0] + o["n"][0] * 0.35, mid[1] + o["n"][1] * 0.35)
        if any(k != own and q.contains(ahead) and top(k, ahead.x, ahead.y) > base + 3.7 for k, q in enumerate(polys)):
            continue
        up = {"a": [round(float(v), 2) for v in p0], "b": [round(float(v), 2) for v in p1], "n": o["n"], "y": [round(base + 3.8, 2), round(base + min(5.0, h - 0.25), 2)], "k": "w", "f": o["f"]}
        if on_wall(up) and clear(up, 0.0, new):
            new.append(up)
    # ...and a window in each free end of a gable with a room under it.
    frame = next((o["f"] for o, _ in kept if o["k"] == "w"), None)
    for own, p in enumerate(parts):
        rise = p["ridge"] - p["eaves"]
        if p["shape"] != "gable" or rise < 3.0 or not frame or G.area < 45:
            continue
        pts = [np.array(q, float) for q in p["ring"]]
        for k in (1, 3):
            a, e = pts[k], pts[(k + 1) % 4]
            wide = float(np.linalg.norm(e - a))
            mid = (a + e) / 2
            d = (e - a) / max(wide, 1e-6)
            n = np.array([d[1], -d[0]])
            if Polygon(p["ring"]).contains(Point(*(mid + n * 0.2))):
                n = -n
            y0 = p["eaves"] + 0.7
            # A floor over a window under it, not right on top of that one.
            for q in [q for q, _ in kept] + new:
                t = sorted(float(np.dot(np.array(q[e]) - mid, d)) for e in ("a", "b"))
                if np.dot(q["n"], n) > 0.9 and abs(float(np.dot(np.array(q["a"]) - mid, n))) < 0.5 and t[1] > -0.8 and t[0] < 0.8:
                    y0 = max(y0, q["y"][0] + 2.4)
            ahead = Point(*(mid + n * 0.4))
            if wide < 3 or 1.5 > wide * (1 - (y0 + 1.1 - p["eaves"]) / rise) or not G.buffer(0.3).contains(Point(*mid)):
                continue
            if any(j != own and q.contains(ahead) and top(j, ahead.x, ahead.y) > y0 for j, q in enumerate(polys)) or others.query(ahead.buffer(0.6), predicate="intersects").size > 1:
                continue
            new.append({"a": [round(float(v), 2) for v in mid - d / 2], "b": [round(float(v), 2) for v in mid + d / 2], "n": [round(float(v), 3) for v in n], "y": [round(y0, 2), round(y0 + 1.1, 2)], "k": "w", "f": frame})
    return gone, lower, moved, new


def reseat(solar, G, old, parts):
    """The surveyed solar panels on a house, on its new slopes: None if one no longer lies on a single slope."""
    out = {}
    for i, s in enumerate(solar):
        q = np.array([[v[0], v[2]] for v in s["q"]], float)
        if not G.buffer(0.3).contains(Point(*q.mean(0))):
            continue
        was = [surface(r, q) for r in old]
        was = next((a for a in was if not np.isnan(a).any()), None)
        now = [surface({"p": p["ring"], "y": p["eaves"], "ridge": p["ridge"], "shape": p["shape"]}, q) for p in parts if p["shape"] != "flat"]
        now = next((a for a in now if not np.isnan(a).any()), None)
        if was is None or now is None:
            return None
        rise = lambda a: np.array([a[1] - a[0], a[3] - a[0]])
        if np.abs(rise(now) - rise(was)).max() > 0.35 or abs(now[0] + now[2] - now[1] - now[3]) > 0.05:
            return None
        out[i] = {**s, "q": [[v[0], round(float(v[1] + b - a), 3), v[2]] for v, a, b in zip(s["q"], was, now)]}
    return out


def turn(log, dry):
    """Once over all houses; what it changed is added to `log`."""
    import neighbours as N  # the laser rasters and the way between the map's metres and the game's

    _, _, way = N.model_frame()
    A = np.array([[way[0], way[1]], [way[2], way[3]]])
    off = np.array([way[4], way[5]])
    inv = np.linalg.inv(A)
    dsm = N.raster("DSM")
    photo = N.Ortho()

    def laser(poly):
        """The laser's points in a polygon of the game: (x, z) and heights."""
        x0, z0, x1, z1 = poly.bounds
        c = (np.array([[x0, z0], [x1, z0], [x1, z1], [x0, z1]]) - off) @ inv.T
        c0, c1 = max(0, int(c[:, 0].min() - N.TILE_X0)), min(N.TILE_W - 1, int(c[:, 0].max() - N.TILE_X0) + 1)
        r0, r1 = max(0, int(N.TILE_Y1 - c[:, 1].max())), min(N.TILE_H - 1, int(N.TILE_Y1 - c[:, 1].min()) + 1)
        if r1 < r0 or c1 < c0:
            return np.zeros((0, 2)), np.zeros(0), np.zeros(0)
        rr, cc = np.mgrid[r0:r1 + 1, c0:c1 + 1]
        at = np.stack([N.TILE_X0 + cc.ravel() + 0.5, N.TILE_Y1 - rr.ravel() - 0.5], 1) @ A.T + off
        hit = shapely.contains_xy(poly, at[:, 0], at[:, 1])
        grid = np.where(hit.reshape(rr.shape), dsm[rr, cc].astype(float) - ZERO, np.nan)
        return at[hit], grid.ravel()[hit], roughness(grid).ravel()[hit]

    clear = unary_union([Polygon(r).buffer(0.35) for c in json.loads(HOMES.read_text(encoding="utf-8"))["clusters"].values() for r in c["clear"]])
    models, _ = modelled()
    tm = STRtree(models)
    done = len(log)
    for file in (VILLAGE, RING):
        data = json.loads(file.read_text(encoding="utf-8"))
        holds = data if file is VILLAGE else data["surroundings"]
        P, roofs = holds["prisms"], holds["roofs"]
        blocks = [(p, shape(p)) for p in P if p["m"].startswith("nb_") and p["m"] not in NOT_WALLS]
        tree = (STRtree([q for _, q in blocks]), blocks)
        solar = holds.get("solar") or []
        all_houses = houses(holds)
        outlines = STRtree([o["poly"] for o in all_houses])
        marks = [Polygon(m["p"]).buffer(0.5) for m in holds.get("landmarks") or []]
        jobs, meta, late = [], [], []
        skipped = {"model": 0, "home": 0, "newer": 0, "small": 0}
        for house in all_houses:
            G, g = house["poly"], P[house["at"]]
            own = [roofs[n] for n in house["roofs"]]
            if not own and not house["lids"]:
                continue
            if g.get("lm") or any(r.get("lm") or r.get("ceiling") or r.get("panels") or r.get("windows") for r in own) or any(m.intersects(G) for m in marks):
                continue
            if G.intersects(clear):
                skipped["home"] += 1
                continue
            c = G.representative_point()
            if any(models[k].intersection(G).area > 1 for k in tm.query(G)) or any(tm.query(Polygon(r["p"]).centroid, predicate="within").size for r in own):
                skipped["model"] += 1
                continue
            base = own[0]["base"] if own else g["y0"] + 0.3
            hang = hanging(holds, house, tree)
            pts, h, rough = laser(G.buffer(-0.45))
            if len(h) < 12 or G.area < 24:
                pts, h, rough = laser(G.buffer(-0.05))
            ok = (h - base < CROWN) & ((rough < ROUGH) | (h - base < 2.5))
            if len(h) < 6 or ok.sum() < 0.3 * len(h) or np.mean(h[ok] - base < 1.7) > 0.45:
                skipped["newer" if len(h) >= 6 else "small"] += 1
                if hang < OPEN:
                    continue
                late.append([round(c.x, 1), round(c.y, 1), round(G.area), round(hang)])
                continue
            pts, h, rough = pts[ok], h[ok], rough[ok]
            old = np.full(len(h), -1e9)
            for r in own:
                s = surface(r, pts)
                old = np.maximum(old, np.where(np.isnan(s), -1e9, s))
            for i in house["lids"]:
                m = shapely.contains_xy(shape(P[i]), pts[:, 0], pts[:, 1])
                old[m] = np.maximum(old[m], P[i]["y1"])
            low = base + FOOT
            jobs.append((np.array(G.exterior.coords).tolist(), [np.array(r.coords).tolist() for r in G.interiors], pts, h, rough, low, old))
            meta.append((house, base, hang))
        with ProcessPoolExecutor(max_workers=max(2, (os.cpu_count() or 4) - 4)) as pool:
            got = list(pool.map(refit, jobs, chunksize=4))
        drop_roofs, drop_blocks, new_roofs, place, gone_openings, lowered, shifted, new_openings, panels = set(), set(), [], {}, set(), {}, {}, [], {}
        openings = list(enumerate(holds["openings"]))
        to = STRtree([Point((o["a"][0] + o["b"][0]) / 2, (o["a"][1] + o["b"][1]) / 2) for _, o in openings]) if openings else None
        for (house, base, hang), res in zip(meta, got):
            bad = lambda err, over: err * err * res["n"] + HANGS * over
            if bad(res["new"], res["hang"]) > SHARE * bad(res["was"], hang) or (res["new"] > res["was"] - BETTER and res["hang"] > hang - OPEN):
                continue
            G, g = house["poly"], P[house["at"]]
            parts = res["parts"]
            if G.area < 60 and res["new"] > 0.7 and min(p["eaves"] for p in parts) > base + 3.6:
                continue  # a shed under a tree
            seated = reseat(solar, G, [roofs[n] for n in house["roofs"]], parts)
            if seated is None:
                continue
            panels |= seated
            c = G.representative_point()
            log.append({"file": file.name, "at": [round(c.x, 1), round(c.y, 1)], "area": round(G.area, 1), "was": round(res["was"], 2), "new": round(res["new"], 2),
                        "hang": round(hang, 1), "past": round(res["hang"], 1), "parts": [[p["shape"], p["eaves"], p["ridge"]] for p in parts], "had": len(house["roofs"]), "lids": len(house["lids"])})
            # The walls: each height its own block from the ground up, the lids after them, all in the old one's place.
            blocks = walls(parts)
            place[house["at"]] = [{**g, "y1": y, "p": rings} for rings, y, _ in blocks]
            drop_blocks |= set(house["up"]) | set(house["lids"])
            drop_roofs |= set(house["roofs"])
            old_tiles = [(Polygon(roofs[n]["p"]).buffer(0), roofs[n].get("tiles")) for n in house["roofs"] if roofs[n].get("tiles")]
            polys = [plan(p) for p in parts]
            for rings, y, own in blocks:
                if parts[own[0]]["shape"] == "flat" if own else False:
                    taller = [polys[j] for j in range(len(parts)) if j not in own and parts[j]["eaves"] > y + 0.05]
                    lid = Polygon(rings[0], rings[1:]).buffer(0).buffer(OVER, join_style=2)
                    if taller:
                        lid = lid.difference(unary_union(taller).buffer(-0.02))
                    others = [q for j, q in enumerate(polys) if j not in own and parts[j]["eaves"] <= y + 0.05 and parts[j]["shape"] != "flat"]
                    if others:
                        lid = lid.difference(unary_union(others).buffer(-OVER))
                    place[house["at"]] += [{"m": "nb_roof", "y0": y, "y1": round(y + OVER, 3), "p": rounded(q)} for q in pieces(lid) if q.area > 1]
            for k, p in enumerate(parts):
                if p["shape"] == "flat":
                    continue
                ring = Polygon(p["ring"])
                tiles = max(((q.intersection(ring).area, t) for q, t in old_tiles), default=(0, None))
                tiles = tiles[1] if tiles[0] > 1 else photo.colour(shapely.transform(polys[k], lambda a: (a - off) @ inv.T))
                spec = {"p": p["ring"], "y": p["eaves"], "ridge": p["ridge"], "fixed": True}
                if tiles:
                    spec["tiles"] = tiles
                spec |= {"wall": g["m"], "base": round(base, 2)}
                if p["shape"] != "gable":
                    spec["shape"] = p["shape"]
                new_roofs.append(spec)
            if to is not None:
                near = [openings[k] for k in to.query(G.buffer(0.35))]
                gone, lower, moved, more = windows(near, house, parts, base, outlines, blocks)
                gone_openings |= gone
                lowered |= lower
                shifted |= moved
                new_openings += more
        for i, y in lowered.items():
            holds["openings"][i] = {**holds["openings"][i], "y": [holds["openings"][i]["y"][0], y]}
        for i, at in shifted.items():
            holds["openings"][i] = {**holds["openings"][i], **at}
        holds["prisms"] = [q for i, p in enumerate(P) if i not in drop_blocks for q in place.get(i, [p])]
        holds["roofs"] = [r for n, r in enumerate(roofs) if n not in drop_roofs] + new_roofs
        for i, s in panels.items():
            solar[i] = s
        holds["openings"] = [o for i, o in enumerate(holds["openings"]) if i not in gone_openings] + new_openings
        mine = [q for q in log[done:] if q["file"] == file.name]
        rms = lambda k: math.sqrt(sum(q[k] ** 2 * q["area"] for q in mine) / max(1, sum(q["area"] for q in mine)))
        print(f"{file.name}: {len(jobs)} houses measured ({', '.join(f'{v} {k}' for k, v in skipped.items())}), {len(mine)} with new roofs: "
              f"{rms('was'):.2f} m off before, {rms('new'):.2f} m now; {len(drop_roofs)} roofs out, {len(new_roofs)} in; "
              f"{sum(q['hang'] >= OPEN for q in mine)} hung over open ground; {len(gone_openings)} windows gone, {len(lowered)} lower, {len(shifted)} moved, {len(new_openings)} new; {len(panels)} solar panels reseated")
        if late:
            print(f"  not seen by the scan, a roof over open ground: {late}")
        if mine and not dry:
            file.write_text(json.dumps(data, separators=(",", ":"), ensure_ascii=False), encoding="utf-8", newline="")


def main():
    dry, log = "--dry" in sys.argv, []
    # A wing with walls of its own height is a house of its own the next time over: again until nothing changes.
    for _ in range(5):
        done = len(log)
        turn(log, dry)
        if dry or len(log) == done:
            break
    if "--report" in sys.argv:
        with open(sys.argv[sys.argv.index("--report") + 1], "w", encoding="utf-8") as f:
            json.dump(log, f)


if __name__ == "__main__":
    main()
