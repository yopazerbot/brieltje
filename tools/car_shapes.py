"""The bodies of the village's everyday cars as smooth shapes (tools/car_field.py), for tools/traffic_cars.py.

Generic, no make or model: the sizes are the usual ones of each class. u is metres from the front bumper, X metres from
the middle, z metres up. `body(k)` gives the whole body's field, `cabin(k)` the room inside it.
"""
import numpy as np

from car_field import Field, bell, curve, ramp, smax, smin, step


def C(soft=0.05, **kw):
    return {n: curve(p, soft) for n, p in kw.items()}


HATCH = dict(
    name="hatch", L=4.25, W=1.79, H=1.46, axles=(0.88, 3.51), wheel=0.315, track=1.54,
    # Half the width along the car; the bonnet's and the waist's height; the roof; the underside.
    **C(0.10, plan=[(0, 0.835), (0.5, 0.878), (1.2, 0.893), (2.4, 0.895), (3.4, 0.893), (3.9, 0.872), (4.25, 0.83)],
        deck=[(0, 0.765), (0.12, 0.800), (0.35, 0.845), (0.7, 0.888), (1.05, 0.920), (1.35, 0.940), (2.2, 0.962), (3.2, 0.990), (3.8, 1.010), (4.25, 1.015)],
        roof=[(0.9, 1.36), (1.6, 1.424), (2.1, 1.457), (2.6, 1.460), (3.2, 1.440), (3.7, 1.402), (4.1, 1.352), (4.4, 1.31)],
        bottom=[(0, 0.215), (0.3, 0.185), (0.7, 0.170), (3.5, 0.170), (3.95, 0.215), (4.25, 0.285)]),
    **C(0.03, # How far back the nose and how far forward the tail stands at each height.
        nose=[(0.15, 0.17), (0.22, 0.085), (0.30, 0.035), (0.42, 0.004), (0.52, 0.0), (0.62, 0.010), (0.70, 0.028), (0.77, 0.060), (0.84, 0.14)],
        tail=[(0.20, 0.13), (0.28, 0.055), (0.38, 0.012), (0.52, 0.0), (0.600, 0.006), (0.655, 0.048), (0.72, 0.062), (0.90, 0.066), (1.0, 0.085), (1.1, 0.12)]),
    crease=curve([(0, 0.70), (0.5, 0.765), (1.2, 0.805), (2.4, 0.835), (3.4, 0.865), (4.25, 0.895)], 0.2),
    lean=0.30, sill=0.045, scallop=0.013, flare=0.017, arch=0.052,
    nose_round=(0.085, 0.60, 0.95), tail_round=(0.055, 0.60, 0.75), hood_lines=0.011,
    # The glass house: the windscreen and the rear window as lines in the side view, and how round they are from above.
    screen=((1.06, 0.925), (1.93, 1.415)), screen_bow=0.22, back=((3.885, 1.385), (4.165, 1.000)), back_bow=0.10,
    tumble=(0.36, 0.30), house=curve([(1.0, 0.840), (1.8, 0.852), (2.6, 0.850), (3.3, 0.825), (4.2, 0.755)], 0.15),
    crown=0.040, join=0.030,
)

ESTATE = dict(
    name="estate", L=4.69, W=1.83, H=1.47, axles=(0.92, 3.61), wheel=0.32, track=1.56,
    **C(0.10, plan=[(0, 0.850), (0.5, 0.896), (1.2, 0.912), (2.6, 0.915), (3.6, 0.912), (4.2, 0.893), (4.69, 0.855)],
        deck=[(0, 0.750), (0.12, 0.790), (0.4, 0.845), (0.8, 0.892), (1.15, 0.926), (1.5, 0.945), (2.4, 0.962), (3.4, 0.982), (4.2, 0.997), (4.69, 1.000)],
        roof=[(1.0, 1.36), (1.7, 1.424), (2.2, 1.450), (2.8, 1.455), (3.6, 1.445), (4.2, 1.418), (4.6, 1.385), (4.8, 1.365)],
        bottom=[(0, 0.215), (0.3, 0.185), (0.7, 0.170), (3.7, 0.170), (4.25, 0.215), (4.69, 0.290)]),
    **C(0.03, nose=[(0.15, 0.17), (0.22, 0.080), (0.30, 0.030), (0.42, 0.004), (0.54, 0.0), (0.62, 0.008), (0.70, 0.030), (0.76, 0.065), (0.83, 0.15)],
        tail=[(0.20, 0.14), (0.28, 0.060), (0.38, 0.014), (0.52, 0.0), (0.585, 0.006), (0.640, 0.050), (0.72, 0.066), (0.90, 0.072), (1.0, 0.090), (1.1, 0.12)]),
    crease=curve([(0, 0.69), (0.5, 0.770), (1.3, 0.818), (2.6, 0.842), (3.7, 0.862), (4.69, 0.880)], 0.2),
    lean=0.27, sill=0.045, scallop=0.015, flare=0.015, arch=0.052,
    nose_round=(0.080, 0.62, 0.95), tail_round=(0.050, 0.64, 0.80), hood_lines=0.012,
    screen=((1.13, 0.935), (2.03, 1.420)), screen_bow=0.22, back=((4.395, 1.400), (4.600, 0.990)), back_bow=0.09,
    tumble=(0.36, 0.26), house=curve([(1.1, 0.858), (2.0, 0.870), (2.9, 0.868), (3.8, 0.850), (4.69, 0.795)], 0.15),
    crown=0.036, join=0.028,
)

VAN = dict(
    name="van", L=5.53, W=2.00, H=2.50, axles=(0.95, 4.25), wheel=0.35, track=1.72,
    **C(0.10, plan=[(0, 0.925), (0.4, 0.968), (1.0, 0.990), (1.8, 1.0), (5.0, 1.0), (5.53, 0.985)],
        deck=[(0, 0.955), (0.12, 1.005), (0.35, 1.075), (0.65, 1.150), (0.95, 1.205), (1.3, 1.230), (2.3, 1.240), (5.6, 1.240)],
        roof=[(1.0, 2.26), (1.5, 2.395), (1.9, 2.462), (2.4, 2.495), (3.2, 2.500), (5.0, 2.496), (5.6, 2.485)],
        bottom=[(0, 0.300), (0.4, 0.260), (0.8, 0.250), (4.6, 0.260), (5.2, 0.300), (5.53, 0.340)]),
    **C(0.03, nose=[(0.20, 0.15), (0.30, 0.050), (0.42, 0.006), (0.58, 0.0), (0.68, 0.018), (0.80, 0.045), (0.92, 0.080), (1.00, 0.135), (1.06, 0.22)],
        tail=[(0.20, 0.10), (0.32, 0.035), (0.45, 0.004), (0.60, 0.0), (0.66, 0.030), (0.72, 0.048), (1.4, 0.052), (2.2, 0.075), (2.5, 0.10)]),
    crease=curve([(0, 1.02), (0.6, 1.07), (1.4, 1.10), (2.4, 1.10), (5.6, 1.10)], 0.2),
    lean=0.035, sill=0.030, scallop=0.012, flare=0.016, arch=0.056,
    nose_round=(0.070, 0.66, 0.85), tail_round=(0.010, 0.84, 0.70), hood_lines=0.014,
    screen=((0.80, 1.185), (1.66, 2.260)), screen_bow=0.20, back=((5.49, 2.50), (5.49, 1.20)), back_bow=0.012,
    tumble=(0.055, 0.03), house=curve([(0.7, 0.930), (1.5, 0.972), (2.4, 0.980), (5.53, 0.972)], 0.2),
    crown=0.030, join=0.03,
)

KINDS = (HATCH, ESTATE, VAN)


def uv(k, x, y):
    return k["L"] / 2 - y, np.sqrt(x * x + 1e-8)


def tail(k, u, X, z):
    """How far past the car's back a point is."""
    a, x0, b = k["tail_round"]
    end = k["L"] - k["tail"](z) - a * (X / x0) ** 2 - b * ramp(X - x0, 0.05) ** 2 * 3.0
    return (u - end) / np.sqrt(1 + (2 * a * X / x0**2 + 6 * b * ramp(X - x0, 0.05)) ** 2)


def lower(k, x, y, z):
    """The body up to the waist: the sides with their crease, scallop and flared arches, the bonnet, nose and tail."""
    u, X = uv(k, x, y)
    van = k["name"] == "van"
    zc = k["crease"](u)
    low = k["bottom"](u)
    side = k["plan"](u)
    side = side - k["lean"] * ramp(z - zc, 0.012)  # over the crease the side leans in
    mid = (zc + 0.28) / 2
    along = step(k["axles"][0] + 0.35, k["axles"][0] + 0.75, u) * (1 - step(k["axles"][1] - 0.75, k["axles"][1] - 0.35, u))
    side = side - k["scallop"] * bell(z - mid, 0.10) * along  # the doors, hollowed under the crease
    side = side - k["sill"] * step(0.17, 0.0, z - low) - 0.10 * ramp(low + 0.05 - z, 0.03)
    side = side + 0.012 * bell(z - (low + 0.145), 0.030) * along  # the sill's edge under the doors
    for ua in k["axles"]:
        d = np.sqrt((u - ua) ** 2 + (z - k["wheel"]) ** 2)
        side = side + k["flare"] * step(0.17, 0.0, d - (k["wheel"] + k["arch"])) * step(zc + 0.03, zc - 0.10, z)
    f = (X - side)
    inboard = X / k["plan"](u)
    deck = k["deck"](u) - 0.055 * inboard**2 * (1.0 if not van else 0.8)
    front = 1 - step(k["screen"][0][0] - 0.50, k["screen"][0][0] + 0.10, u)
    line = 0.50 + 0.12 * u if not van else 0.56 + 0.14 * u  # the bonnet's two raised lines, running apart to the windscreen
    deck = deck - k["hood_lines"] * step(-0.035, 0.035, X - line) * front
    f = smax(f, z - deck, 0.14 if not van else 0.16)
    a, x0, b = k["nose_round"]
    nose = k["nose"](z) + a * (X / x0) ** 2 + b * ramp(X - x0, 0.06) ** 2 * 3.0
    f = smax(f, (nose - u) / np.sqrt(1 + (2 * a * X / x0**2 + 6 * b * ramp(X - x0, 0.06)) ** 2), 0.12)
    f = smax(f, tail(k, u, X, z), 0.10 if not van else 0.09)
    return smax(f, (low - z) * 0.98, 0.10)


def house(k, x, y, z, side=0.0, roof=0.0):
    """The glass house: its sides lean in, the roof, the windscreen and the rear window."""
    u, X = uv(k, x, y)
    van = k["name"] == "van"
    waist = k["deck"](u) - 0.04
    h = ramp(z - waist, 0.03)
    t, t2 = k["tumble"]
    f = (X - (k["house"](u) - side - t * h - t2 * ramp(h, 0.05) ** 2)) / np.sqrt(1 + t * t)
    top = k["roof"](u) - roof - k["crown"] * (X / 0.6) ** 2
    f = smax(f, z - top, 0.17 if not van else 0.20)

    def wall(p, q, bow, sign):
        (u0, z0), (u1, z1) = p, q
        l = np.hypot(u1 - u0, z1 - z0)
        nu, nz = -(z1 - z0) / l, (u1 - u0) / l
        if sign * nu < 0:
            nu, nz = -nu, -nz
        uu = u - (-sign) * bow * (X / 0.7) ** 2
        return (uu - u0) * nu + (z - z0) * nz

    f = smax(f, wall(*k["screen"], k["screen_bow"], -1) + 0.0, 0.15 if not van else 0.17)
    f = smax(f, wall(*k["back"], k["back_bow"], 1), 0.11 if not van else 0.10)
    f = smax(f, tail(k, u, X, np.minimum(z, k["deck"](u))) + 0.004, 0.04)
    return smax(f, (k["deck"](u) - 0.16) - z, 0.02)


def spoiler(k, x, y, z):
    """The roof running on over the rear window."""
    u, X = uv(k, x, y)
    top = k["roof"](u) - k["crown"] * (X / 0.6) ** 2
    end = k["back"][0][0] + 0.135 - 0.10 * (X / 0.6) ** 2
    f = smax(z - top, top - 0.038 - z, 0.03)
    f = smax(f, u - end, 0.03)
    f = smax(f, (end - 0.30) - u, 0.02)
    return smax(f, X - (0.585 - 0.10 * step(end - 0.12, end, u)), 0.05)


def body_f(k):
    low = k.get("lower", lower)  # the Teslas have a lower body of their own (tools/car_tesla.py)

    def f(x, y, z):
        g = smin(low(k, x, y, z), house(k, x, y, z), k["join"] * 3)
        if k["name"] != "van" and low is lower:
            g = smin(g, spoiler(k, x, y, z), 0.03)
        return g
    return f


def body(k, grid=0.014):
    return Field(body_f(k), ((-k["W"] / 2, -k["L"] / 2, 0.1), (k["W"] / 2, k["L"] / 2, k["H"])), grid)


def cabin(k, grid=0.02):
    """The room inside: the body 45 mm in, from the bulkhead to the boot, over the floor and between the wheels."""
    b = body_f(k)
    van = k["name"] == "van"
    u0 = k["screen"][0][0] + 0.02
    u1 = 2.42 if van else k["back"][1][0] - 0.10

    def f(x, y, z):
        u, X = uv(k, x, y)
        g = b(x, y, z) + 0.045
        g = smax(g, (u0 + 0.22 * step(0.92, 0.70, z / (1.3 if van else 1.0))) - u, 0.03)
        g = smax(g, u - u1, 0.03)
        g = smax(g, (0.34 if not van else 0.52) - z, 0.03)
        for ua in k["axles"]:
            r = np.sqrt((u - ua) ** 2 + (z - k["wheel"]) ** 2)
            g = smax(g, np.minimum(X - 0.55, k["wheel"] + k["arch"] + 0.03 - r), 0.01)
        return g
    # (a point is out of the cabin where it is in a wheel's well: beside the floor and near the axle)
    return Field(f, ((-k["W"] / 2, -k["L"] / 2, 0.1), (k["W"] / 2, k["L"] / 2, k["H"])), grid)


def blob(c, h, r, tilt=0.0):
    """A cushion: a box of half sizes `h` round `c` with its edges rounded over `r`, leaning back by `tilt` (radians)."""
    cs, sn = np.cos(tilt), np.sin(tilt)

    def f(x, y, z):
        X, Y, Z = np.abs(x) - c[0], y - c[1], z - c[2]
        Y, Z = Y * cs + Z * sn, -Y * sn + Z * cs
        d = [np.abs(v) - s + r for v, s in zip((X, Y, Z), h)]
        out = np.sqrt(sum(np.maximum(v, 0) ** 2 for v in d) + 1e-12)
        return out + np.minimum(np.maximum(np.maximum(d[0], d[1]), d[2]), 0) - r
    return f
