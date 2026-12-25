"""The village church's blocks for walking into: its hollow walls and roofs, the floors and furniture inside, the stairs in
its tower, the roof walk and the helicopters' deck. Run: tools/.venv/bin/python tools/church_access.py.

Local coordinates are the Blender church's: x along the nave, y north, z up. The numbers of the inside come from
tools/church_plan.py. `visible` is drawn by tools/church.py (the approach, the roof walk, the deck), `inside` by
tools/church_rooms.py; `body` is the building, drawn as its brick and slates; all three are what the player, the server's
checks and the zombies' grid walk into. The stairs, the roof walk and the deck are made up, not the real church's.
"""
import json
import math
import sys
from pathlib import Path

from shapely.affinity import scale
from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import unary_union

sys.path.insert(0, str(Path(__file__).resolve().parent))
import church_plan as plan  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "web/shared/church.json"
GR = -1.2                                 # how far down the walls and floors reach
ROOF = plan.CHAMBER                       # the roof walk's floor
# The landing deck at the roof walk's end: x from the walk's end to short of the choir's cross, half its width in y;
# the nets along its long sides reach out to NET_Y, NET_DROP under the deck.
PAD_X0, PAD_X1, PAD_HW = 8.0, 14.0, 5.0
NET_Y, NET_DROP = 6.5, 0.30
# The outside (tools/church.py): each roof's ridge and eaves over its half width.
RIDGE = 12.45
NAVE_X0, NAVE_HW, NAVE_E = -16.15, 5.42, 7.2
TR_HALF, TR_HW, TR_E = 4.05, 8.49, 8.3
CH_X1, CH_HW, CH_E = 14.62, 3.67, 8.75
CX = plan.CROSS
TOWER_OPEN = 5.5                          # under the tower's lowest window (tools/church_plan.py)


def rect(r):
    return box(r[0], r[2], r[1], r[3])


def both(r):
    """A plan rectangle north of the axis and its mirror image south of it."""
    return unary_union([box(r[0], r[2], r[1], r[3]), box(r[0], -r[3], r[1], -r[2])])


def openings():
    """The hollows in the building: (shape on the plan, from, to). The floors fill their lower ends."""
    p = plan
    tw = p.TW
    out = [
        (rect(tw), GR, 15.40),                                                       # the tower
        (box(-18.65, -p.FRONT["n"], -17.90, p.FRONT["n"]), GR, p.FRONT["top"]),      # the west door
        (box(-14.15, -p.ROOF_EXIT["n"], -13.35, p.ROOF_EXIT["n"]), 12.56, p.ROOF_EXIT["top"]),
        (box(-13.95, -p.PORTAL["n"], -13.60, p.PORTAL["n"]), GR, p.PORTAL["top"]),
        (box(-13.95, p.TOWER_DOOR["n0"], -13.60, p.TOWER_DOOR["n1"]), GR, p.TOWER_DOOR["top"]),
        (both((p.NICHE["u0"], -13.60, p.NICHE["n0"], p.NICHE["n1"])), GR, p.NICHE["spring"] + 0.45),
        (rect(p.NAVE), GR, NAVE_E + 9), (rect((p.NAVE[1] - 0.01, p.TRANSEPT[1], p.TRANSEPT[2], p.TRANSEPT[3])), GR, TR_E + 9),
        (rect(p.CHOIR_R), GR, CH_E + 9),
        (both(p.SAC), GR, p.SAC_TOP),
        (both((p.SAC_DOOR["u0"], p.SAC_DOOR["u1"], p.CHOIR_R[3] - 0.05, p.SAC[2] + 0.05)), GR, p.SAC_DOOR["top"]),
    ]
    # The two arches in steps: a shot or a camera meets them, nobody walks up there.
    for arch, x0, x1, bottom, parts in ((p.LOFT_ARCH, -13.95, -13.60, p.LOFT - 0.05, 4), (p.ARCH, 7.75, 8.55, GR, 6)):
        s, t, h = arch["spring"], arch["top"], arch["half"]
        out.append((box(x0, -h, x1, h), bottom, s))
        for k in range(parts):
            a, b = s + (t - s) * k / parts, s + (t - s) * (k + 1) / parts
            w = p.arc((h, s, t), 0) and h * math.sqrt(max(0.0, 1 - (((a + b) / 2 - s) / (t - s)) ** 2))
            out.append((box(x0, -w, x1, w), a, b))
    return out


def sight():
    """What can't be looked past, as plain walls: [x0, x1, y0, y1, top], each closed from the ground to its top, the doorways left
    out. The windows count as wall (their coloured glass shows nothing of what is behind it), but the tower's walls end under
    its first opening: from its stairs and its bells one does look out, and from the street one sees the bells."""
    p, out = plan, []
    ce, cw, tx, te, d = p.CHOIR_R[1], p.CHOIR_R[0], CX - TR_HALF, CX + TR_HALF, p.SAC_DOOR
    for s in (-1, 1):
        for x0, x1, y0, y1, top in (
            (NAVE_X0, p.NICHE["u0"], 2.25, NAVE_HW, NAVE_E), (NAVE_X0, tx, p.NAVE[3], NAVE_HW, NAVE_E),                  # the nave
            (tx, p.TRANSEPT[0], p.NAVE[3], TR_HW, TR_E), (tx, te, p.TRANSEPT[3], TR_HW, TR_E), (p.TRANSEPT[1], te, p.ARCH["half"], TR_HW, TR_E),
            (cw, d["u0"], p.CHOIR_R[3], CH_HW, CH_E), (d["u1"], CH_X1, p.CHOIR_R[3], CH_HW, CH_E),                       # the choir
            (8.38, 14.15, p.SAC[3], 8, 5.95), (p.SAC[1], 14.15, p.SAC[2], 8, 5.95),                                      # the sacristies
            (-18.18, p.TW[0], p.FRONT["n"], 2.25, TOWER_OPEN), (-18.18, p.WEST, p.TW[3], 2.25, TOWER_OPEN),
        ):
            out.append([x0, x1, *((y0, y1) if s > 0 else (-y1, -y0)), top])
    out += [[ce, CH_X1, -CH_HW, CH_HW, CH_E], [-18.18, -16.05, -NAVE_HW, -2.25, 3.3]]
    return [[round(v, 3) for v in w] for w in out]


def sun(walls):
    """What keeps the sun out of the rooms, as plain boxes [x0, x1, y0, y1, from, to]: those `walls`, the wall over the
    doorways, a lid over every room (over people's heads, inside the real roof), and the rest of the tower with its real
    openings, so that the sun does fall on the stairs and the bells. A page draws these in the sun's shadow maps."""
    p, tw, d = plan, plan.TW, plan.SAC_DOOR
    w0, w1, e0, e1, n1 = -18.18, tw[0], tw[1], p.WEST, 2.25
    tx, te, s = CX - TR_HALF, CX + TR_HALF, p.SAC[2]
    out = [[*w[:4], -1.0, w[4]] for w in walls]
    out += [[w0, w1, -p.FRONT["n"], p.FRONT["n"], p.FRONT["top"], TOWER_OPEN],
            [d["u0"], d["u1"], p.CHOIR_R[3], CH_HW, d["top"], CH_E], [d["u0"], d["u1"], -CH_HW, p.CHOIR_R[2], d["top"], CH_E],
            [NAVE_X0, e1, n1, NAVE_HW, NAVE_E - .2, NAVE_E], [NAVE_X0, e1, -NAVE_HW, -n1, NAVE_E - .2, NAVE_E],
            [e1, tx, -NAVE_HW, NAVE_HW, NAVE_E - .2, NAVE_E], [tx, te, -TR_HW, TR_HW, TR_E - .2, TR_E], [te, CH_X1, -CH_HW, CH_HW, CH_E - .2, CH_E],
            [tx, p.TRANSEPT[0], -NAVE_HW, NAVE_HW, NAVE_E - .2, TR_E], [p.TRANSEPT[1], te, -CH_HW, CH_HW, TR_E - .2, CH_E],
            [te, 14.15, s, 8, p.SAC_TOP, 5.95], [te, 14.15, -8, -s, p.SAC_TOP, 5.95], [w0, e1, -n1, n1, 15.40, 16.0]]
    # The porch's partitions and its ceiling: what falls in by the front door doesn't reach the stairs beside it. Thin, and on the
    # porch's side: the map holds a box's far side, and just behind that it lets the sun by in shreds.
    ph, up = p.PORCH_N, p.LOFT - 0.35
    out += [[tw[0], tw[1], -ph - .01, -ph, -1.0, up], [tw[0], tw[1], ph, ph + .01, -1.0, up], [tw[0], tw[1], -ph, ph, up, up + 0.01]]

    def wall(at, lo, hi, holes):
        """One of the tower's four walls from TOWER_OPEN up: `at`(from, to) gives its rectangle on the plan, lo to hi along it."""
        cuts = sorted({lo, hi, *(v for h in holes for v in h[:2])})
        for a, b in zip(cuts, cuts[1:]):
            z = TOWER_OPEN
            for _, _, z0, z1 in sorted((h for h in holes if h[0] < b and h[1] > a), key=lambda h: h[2]):
                out.append([*at(a, b), z, z0])
                z = z1
            out.append([*at(a, b), z, 15.40])

    def holes(side):
        """The belfry's openings and the slit on that side: along the wall from, to; height from, to."""
        return [(o["at"] - o["w"] / 2, o["at"] + o["w"] / 2, o["z0"], o["z1"]) for o in (*p.BELFRY, *p.SLITS) if o["side"] == side]

    wall(lambda a, b: [w0, w1, a, b], -n1, n1, holes("w"))
    wall(lambda a, b: [e0, e1, a, b], -n1, n1, [(-p.ROOF_EXIT["n"], p.ROOF_EXIT["n"], TOWER_OPEN, 6.6), (-p.ROOF_EXIT["n"], p.ROOF_EXIT["n"], ROOF, p.ROOF_EXIT["top"])])
    wall(lambda a, b: [a, b, tw[3], n1], w0, e1, holes("n"))
    wall(lambda a, b: [a, b, -n1, tw[2]], w0, e1, holes("s"))
    return [[round(v, 3) for v in b] for b in out if b[5] - b[4] > .001]


def build():
    # What tools/church.py takes out of the brick and the slates (boxes [x0, y0, z0, x1, y1, z1]): the tower's hollow 4 cm
    # wider than the room in it, whose own faces are the inside's; the west door; the way out onto the roof walk.
    tw = plan.TW
    cuts = [
        {"box": [tw[0], tw[2] - .04, 0.15, tw[1] + .02, tw[3] + .04, 15.40]},
        {"box": [-18.65, -1.08, 0.15, -17.90, 1.08, 2.95]},
        {"box": [-14.15, -1.02, 12.56, -13.35, 1.02, 15.05]},
    ]
    body, visible, inside = [], [], []

    def add(out, shape, y0, y1, material, name, **more):
        for p in getattr(shape, "geoms", [shape]):
            if p.geom_type != "Polygon" or p.area < 0.0001:
                continue
            rings = [[[round(x, 5), round(y, 5)] for x, y in r.coords[:-1]] for r in [p.exterior, *p.interiors]]
            out.append({"m": material, "n": name, "y0": round(y0, 5), "y1": round(y1, 5), "p": rings, **more})

    HOLES = openings()

    def mass(shape, y0, y1):
        """A solid part of the building from y0 to y1, the hollows taken out: a block for every height at which they change."""
        holes = [(s, a, b) for s, a, b in HOLES if a < y1 and b > y0 and s.intersects(shape)]
        heights = sorted({y0, y1, *(z for _, a, b in holes for z in (a, b) if y0 < z < y1)})
        last = None
        for lo, hi in zip(heights, heights[1:]):
            cut = [s for s, a, b in holes if a < hi and b > lo]
            part = shape.difference(unary_union(cut)) if cut else shape
            if last and last[0].equals(part):
                last[2] = hi
                continue
            if last:
                add(body, *last, "brick", "church-wall")
            last = [part, lo, hi]
        if last:
            add(body, *last, "brick", "church-wall")

    # The walls, up to the eaves.
    mass(box(NAVE_X0, -NAVE_HW, CX, NAVE_HW), GR, NAVE_E)
    mass(box(CX - TR_HALF, -TR_HW, CX + TR_HALF, TR_HW), GR, TR_E)
    mass(box(CX, -CH_HW, CH_X1, CH_HW), GR, CH_E)
    for sign in (-1, 1):
        a, b = sorted((sign * 3.67, sign * 8))
        mass(box(8.38, a, 14.15, b), GR, 5.95)
    mass(box(-18.18, -2.25, -13.68, 2.25), GR, 16.0)
    mass(box(-18.18, -5.42, -16.05, -2.25), GR, 3.3)

    # The roofs in fine bands, their tops on the slates, their undersides on the vaults. Where two roofs meet, each has the
    # part where it is the higher one (the valleys run from the crossing's middle).
    kn, kt, kc = (RIDGE - NAVE_E) / NAVE_HW, (RIDGE - TR_E) / TR_HALF, (RIDGE - CH_E) / CH_HW
    west, east = TR_HALF * kt / kn, TR_HALF * kt / kc
    cross = Polygon([(CX, 0), (CX - TR_HALF, west), (CX - TR_HALF, TR_HW), (CX + TR_HALF, TR_HW), (CX + TR_HALF, east)])
    cross = unary_union([cross, scale(cross, 1, -1, origin=(0, 0))])
    nave_in, choir_in = rect(plan.NAVE), rect(plan.CHOIR_R)
    crossing = box(plan.NAVE[1], plan.NAVE[2], plan.TRANSEPT[1], plan.NAVE[3])
    arms = rect(plan.TRANSEPT).difference(crossing)
    arch_in = box(plan.TRANSEPT[1], -plan.ARCH["half"], plan.CHOIR_R[0], plan.ARCH["half"])

    def pitched(region, half, eaves, across, under):
        """`under`: (part of the plan, its vault's height at a distance from the roof's middle) a room below."""
        bands = math.ceil(half / 0.18)
        for i in range(bands):
            a, b = i * half / bands, (i + 1) * half / bands
            top = RIDGE - (a / half) * (RIDGE - eaves)
            for sign in (-1, 1):
                lo, hi = sorted((sign * a, sign * b))
                strip = (box(CX + lo, -20, CX + hi, 20) if across else box(-30, lo, 30, hi)).intersection(region)
                for room, vault in under:
                    part = strip.intersection(room)
                    if not part.is_empty:
                        low = min(9.70, top - .25) if vault is None else vault(a)
                        if low < top - .05:
                            mass_over(part, low, top)
                    strip = strip.difference(room)
                mass(strip, eaves, top)

    def mass_over(shape, y0, y1):
        """A roof's band over a room: the hollows below it are that room, only the tower's and its doorway's count."""
        for s, a, b in (HOLES[0], HOLES[2]):
            if a < y1 and b > y0:
                shape = shape.difference(s)
        add(body, shape, y0, y1, "brick", "church-wall")

    pitched(box(NAVE_X0, -NAVE_HW, CX, NAVE_HW).difference(cross), NAVE_HW, NAVE_E, False, [(nave_in, plan.nave_vault), (crossing, None)])
    pitched(cross, TR_HALF, TR_E, True, [(crossing, None), (arms, lambda t: plan.transept_vault(CX + t))])
    pitched(box(CX, -CH_HW, CH_X1, CH_HW).difference(cross), CH_HW, CH_E, False,
            [(crossing, None), (choir_in, plan.choir_vault), (arch_in, lambda t: plan.arc((plan.ARCH["half"], plan.ARCH["spring"], plan.ARCH["top"]), t))])

    # A short approach blends the tower's level floor into the sloping square.
    for x0, x1, h in ((-20.5, -19.4, 0.0), (-19.4, -18.7, 0.15), (-18.7, -18.0, plan.FL)):
        add(visible, box(x0, -1.08, x1, 1.08), -0.8, h, "concrete", "church-entry")
    # The sill of the way out onto the roof walk, over the wall between the bell chamber and the roof.
    add(visible, box(-13.92, -1.02, -13.65, 1.02), ROOF - .15, ROOF, "steel", "church-roof")
    deck = unary_union([box(-13.65, -1.10, 8.0, 1.10),
                        *(box(x, -1.60, x+3, 1.60) for x in (-8.5, -2.0, 4.5))])
    add(visible, deck, ROOF-.15, ROOF, "steel", "church-roof")
    # Low solid screens give partial cover. The top rails and posts leave an open view.
    coords = list(deck.exterior.coords)
    for a, b in zip(coords, coords[1:]):
        if max(a[0], b[0]) < -13.4:
            continue  # clear doorway back into the tower
        if min(a[0], b[0]) > PAD_X0 - .01:
            continue  # the walk's end opens onto the landing deck
        line = LineString([a, b])
        rail = line.buffer(.035, cap_style="square", join_style="mitre")
        add(visible, rail, ROOF, ROOF+.60, "steel", "church-cover")
        add(visible, rail, ROOF+1.0, ROOF+1.05, "steel", "church-rail")
        for k in range(math.ceil(line.length/2)+1):
            p = line.interpolate(min(line.length, k*2))
            add(visible, Point(p).buffer(.035, cap_style="square"), ROOF, ROOF+1.05, "steel", "church-rail")

    # The helicopters' landing deck at the walk's end (shared/heli.json's church pad): steel across the church's axis at
    # the walk's level, so the walk meets it as a T and the cross on the choir's gable stays clear. Along its long sides
    # a net a step lower with a low edge the tail passes over; along its ends two rails on posts, the walk arriving
    # through a gap in the west one. Its marking, lamps, windsock and frame are drawn only (tools/church.py, from "pad").
    add(visible, box(PAD_X0, -PAD_HW, PAD_X1, PAD_HW), ROOF-.15, ROOF, "steel", "church-pad")
    for sg in (-1, 1):
        a, b = sorted((sg * PAD_HW, sg * NET_Y))
        add(visible, box(PAD_X0, a, PAD_X1, b), ROOF-NET_DROP-.05, ROOF-NET_DROP, "steel", "church-pad-net")
        edge = LineString([(PAD_X0, sg*PAD_HW), (PAD_X0, sg*NET_Y), (PAD_X1, sg*NET_Y), (PAD_X1, sg*PAD_HW)])
        add(visible, edge.buffer(.035, cap_style="square", join_style="mitre"), ROOF-NET_DROP, ROOF+.25,
            "steel", "church-pad-net")
    for line in (LineString([(PAD_X1, -PAD_HW), (PAD_X1, PAD_HW)]),
                 LineString([(PAD_X0, -PAD_HW), (PAD_X0, -1.10)]), LineString([(PAD_X0, 1.10), (PAD_X0, PAD_HW)])):
        rail = line.buffer(.035, cap_style="square", join_style="mitre")
        for lo, hi in ((.45, .55), (1.0, 1.05)):
            add(visible, rail, ROOF+lo, ROOF+hi, "steel", "church-pad-rail")
        for k in range(math.ceil(line.length/2)+1):
            p = line.interpolate(min(line.length, k*2))
            add(visible, Point(p).buffer(.035, cap_style="square"), ROOF, ROOF+1.05, "steel", "church-pad-rail")
    cx = (PAD_X0 + PAD_X1) / 2
    lights = [(x, sg * (PAD_HW - .12)) for sg in (-1, 1) for x in (PAD_X0 + .12, cx - 1, cx + 1, PAD_X1 - .12)]
    lights += [(PAD_X1 - .12, y) for y in (-2.5, 0, 2.5)] + [(PAD_X0 + .12, y) for y in (-2.5, 2.5)]
    pad = {"centre": [cx, 0, ROOF], "size": [PAD_X1 - PAD_X0, 2 * PAD_HW], "circle": 2.5, "net": [NET_Y, NET_DROP],
           "lights": [[round(x, 3), round(y, 3)] for x, y in lights], "sock": [PAD_X0, NET_Y]}

    # ---------------------------------------------------------------- inside
    p = plan
    for name, r, floor, material in p.ROOMS:
        add(inside, rect(r), GR, floor, material, name)

    # The tower: the porch between two partitions of boards under the loft-high floor, the closed corner behind the north
    # one, the first flight solid under its treads, the rest open.
    under = p.LOFT - 0.35                                         # the porch's ceiling
    x0, x1, n0, n1 = tw
    add(inside, box(x0, -p.PORCH_N - p.PART, x1, -p.PORCH_N), GR, under + .02, "oak", "church-panel")
    add(inside, box(x0, p.PORCH_N, x1, n1), GR, under, "oak", "church-panel")
    for t in p.TREADS:
        low = t["ring"]
        shape = Polygon(low)
        if t["k"] <= 13:                                          # beside the partition, not through it
            shape = shape.difference(box(x0, -p.PORCH_N - p.PART, x1, 0))
        add(inside, shape, GR if t["k"] <= 16 else t["top"] - .16, t["top"], "stair", "church-stairs")
    add(inside, unary_union([Polygon(r) for r in p.LOFT_FLOOR]), under, p.LOFT, "floor_wood", "church-tower")
    add(inside, unary_union([Polygon(r) for r in p.CHAMBER_FLOOR]), p.CHAMBER - .15, p.CHAMBER, "floor_wood", "church-bells")
    # The low corner under the flight along the north wall is boarded up.
    add(inside, box(p.WELL[0], p.WELL[3], p.LOW_N, p.WELL[3] + .05), p.LOFT, 5.5, "oak", "church-panel")
    add(inside, box(p.LOW_N - .05, p.WELL[3], p.LOW_N, n1), p.LOFT, 5.5, "oak", "church-panel")
    for x, n in p.POSTS:
        add(inside, box(x - .06, n - .06, x + .06, n + .06), p.FL if n < 0 else under, p.CHAMBER + 1.12, "oak", "church-stair-rail")

    def bar(a, b, lo, hi):
        add(inside, LineString([a, b]).buffer(.03, cap_style="flat"), lo, hi, "oak", "church-stair-rail")

    # Along the well: two rails that climb with the treads, just outside them (over the well), and level ones round the floors.
    mid = ((p.WELL[0] + p.WELL[1]) / 2, (p.WELL[2] + p.WELL[3]) / 2)

    def out_of(a, b, by):
        """The line a-b moved `by` over the well (towards its middle)."""
        if abs(a[0] - b[0]) < 1e-6:
            s = by if mid[0] > a[0] else -by
            return (a[0] + s, a[1]), (b[0] + s, b[1])
        s = by if mid[1] > a[1] else -by
        return (a[0], a[1] + s), (b[0], b[1] + s)

    for a, b, k0, k1 in p.RAILS:
        a, b = out_of(a, b, .035)
        count = k1 - k0 + 1
        for i in range(count):
            q = [(a[0] + (b[0] - a[0]) * t / count, a[1] + (b[1] - a[1]) * t / count) for t in (i, i + 1)]
            h = p.tread_top(k0 + i)
            bar(*q, h + .50, h + .62)
            bar(*q, h + .93, h + 1.08)
    for a, b, h in p.LEVEL_RAILS:
        if min(abs(a[0] - tw[0]), abs(a[1] - n0), abs(b[1] - n0)) > .01:
            a, b = out_of(a, b, .035) if h == p.CHAMBER else out_of(a, b, .035)
        for lo, hi in ((.50, .62), (.98, 1.10)):
            bar(a, b, h + lo, h + hi)

    # The loft over the nave, its corners round, with its parapet; the organ stands on it.
    r = p.LOFT_ROUND
    loft = box(p.WEST, -p.LOFT_N, p.LOFT_U, p.LOFT_N).buffer(-r).buffer(r, quad_segs=3).union(box(p.WEST, -p.LOFT_N, p.LOFT_U - r, p.LOFT_N))
    add(inside, loft, p.LOFT_UNDER, p.LOFT, "floor_wood", "church-loft")
    add(inside, loft.difference(loft.buffer(-.07)).difference(box(p.WEST - 1, -9, p.WEST + .07, 9)), p.LOFT, p.LOFT + 1.05, "oak", "church-panel")

    # The furniture; what stands there at Christmas only carries its season.
    for ring, y0, y1, material, name, season in p.furniture() + p.pulpit_blocks():
        add(inside, Polygon(ring), y0, y1, material, name, **({"season": season} if season else {}))

    def local(q):
        return [round(q[0], 4), round(q[1], 4)]

    doors = [{"id": d["id"], "name": d["name"], "y0": d["y"][0], "y1": d["y"][1], "open": bool(d.get("open")),
              "panels": [{"a": local(l["a"]), "b": local(l["b"]), "offset": 0, "thickness": l["thick"], "glass": False, "color": l["color"],
                          "handle": l["handle"], "swing": round(p.swing(l), 4)} for l in d["leaves"]]} for d in p.DOORS]
    rooms = [{"n": name, "y": floor, "r": [round(q, 3) for q in r]} for name, r, floor, _ in p.ROOMS]
    stairs = [[round(t["at"][0], 5), round(t["at"][1], 5), round(t["top"], 5)] for t in p.TREADS]
    stand = next(t for t in p.THINGS if t["kind"] == "candle_stand")
    walls = sight()
    return {"_source": "tools/church_access.py: the church's blocks, with its inside (tools/church_plan.py) and a made-up way up its tower to the roof",
            "origin": [521.51, -744.15], "yaw": 2.525, "cuts": cuts, "body": body, "visible": visible, "inside": inside,
            "floors": rooms, "outlines": [[round(q, 3) for q in r] for r in p.INSIDE], "doors": doors, "sight": walls, "sun": sun(walls),
            "anchors": {"entry": [-19.8, 0, 0], "nave": [-11.6, 0, p.FL], "altar": [5.0, 0, p.FL], "stairs": stairs, "loft": [-12.9, 2.0, p.LOFT],
                        "bells": [-14.4, 0, p.CHAMBER], "roof": [-6.5, 0, ROOF], "pad": [cx, 0, ROOF],
                        # What hands reach for (shared/churchLife.mjs): the small candles on their stand, the rope in the porch.
                        "stand": [stand["u"], stand["n"], round(stand["y"] + 0.95, 3)], "rope": [*p.ROPE, round(p.FL + 1.25, 3)]},
            "pad": pad, "area": [-21.5, -9.5, 15.6, 9.5]}


def main():
    data = build()
    OUT.write_text(json.dumps(data, separators=(",", ":")) + "\n", encoding="utf-8", newline="\n")
    print(f"{OUT}: {len(data['body'])} wall/roof solids, {len(data['visible'])} drawn outside, {len(data['inside'])} inside, {OUT.stat().st_size // 1024} KB")


if __name__ == "__main__":
    main()
