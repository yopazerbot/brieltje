"""The bodies of the game's two Teslas, the Model Y (2025) and the Model 3 (2024), as smooth shapes (tools/car_field.py),
for tools/tesla_cars.py.

Sizes: the maker's published figures (Model Y 4.79 x 1.92 x 1.624 m on a 2.89 m wheelbase, 255/45 R19; Model 3
4.72 x 1.85 x 1.44 m on 2.875 m, 235/40 R19). What isn't published (the lines in between) was set by eye. u is metres from
the front bumper, X metres from the middle, z metres up, as in tools/car_shapes.py.
"""
import numpy as np

from car_field import bell, curve, ramp, smax, step
from car_shapes import C, tail, uv


def lower(k, x, y, z):
    """The body up to the waist: full round sides with one soft line, wings standing a little over the bonnet, a smooth
    nose without a grille, broad shoulders over the rear wheels, the tail's edge kicked up into a lip."""
    u, X = uv(k, x, y)
    zc, low, plan = k["crease"](u), k["bottom"](u), k["plan"](u)
    a1, a2 = k["axles"]
    along = step(a1 + 0.35, a1 + 0.75, u) * (1 - step(a2 - 0.75, a2 - 0.35, u))
    side = plan - k["lean"] * ramp(z - zc, k["crease_soft"])
    side = side - k["scallop"] * bell(z - (zc + 0.26) / 2, 0.10) * along
    side = side + 0.012 * bell(z - (low + 0.17), 0.035) * along  # the sill's edge under the doors
    side = side - k["sill"] * step(0.20, 0.0, z - low) - 0.10 * ramp(low + 0.05 - z, 0.03)
    for ua in (a1, a2):
        d = np.sqrt((u - ua) ** 2 + (z - k["wheel"]) ** 2)
        side = side + k["flare"] * step(0.20, 0.0, d - (k["wheel"] + k["arch"])) * step(zc + 0.05, zc - 0.12, z)
    f = X - side
    front = 1 - step(k["screen"][0][0] - 0.35, k["screen"][0][0] + 0.12, u)
    w, h, at = k["wing"]
    deck = k["deck"](u) - k["dome"] * (X / plan) ** 2
    deck = deck + front * h * step(at - w, at + 0.2 * w, X) * step(0.05, 0.45, u)  # the wings' crests beside the bonnet
    f = smax(f, z - deck, k["shoulder"])
    a, x0, b = k["nose_round"]
    bow = 1 + (2 * a * X / x0**2 + 6 * b * ramp(X - x0, 0.06)) ** 2
    nose = k["nose"](z) + a * (X / x0) ** 2 + b * ramp(X - x0, 0.06) ** 2 * 3.0
    f = smax(f, (nose - u) / np.sqrt(bow), k["nose_edge"])
    f = smax(f, tail(k, u, X, z), 0.10 - (0.10 - k["lip_edge"]) * step(k["lip_z"] - 0.12, k["lip_z"], z))  # a sharp lip, round corners below
    return smax(f, (low - z) * 0.98, 0.09)


MODEL_Y = dict(
    name="model-y", L=4.79, W=1.92, H=1.624, axles=(0.889, 3.779), wheel=0.356, track=1.636, lower=lower,
    **C(0.10, plan=[(0, 0.880), (0.35, 0.925), (0.70, 0.943), (1.0, 0.947), (1.6, 0.942), (2.4, 0.936), (3.1, 0.938), (3.7, 0.944), (4.1, 0.932), (4.4, 0.908), (4.79, 0.875)],
        deck=[(0, 0.805), (0.15, 0.845), (0.40, 0.905), (0.60, 0.950), (0.85, 0.995), (1.05, 1.028), (1.25, 1.056), (1.7, 1.070), (2.6, 1.108), (3.4, 1.145), (3.9, 1.176), (4.3, 1.192), (4.55, 1.194), (4.79, 1.212)],
        roof=[(1.2, 1.42), (1.6, 1.512), (2.0, 1.580), (2.3, 1.612), (2.6, 1.624), (2.95, 1.620), (3.30, 1.598), (3.60, 1.560), (3.95, 1.482), (4.30, 1.360), (4.55, 1.244), (4.79, 1.11)],
        bottom=[(0, 0.225), (0.3, 0.190), (0.7, 0.170), (3.6, 0.170), (4.2, 0.195), (4.79, 0.260)]),
    **C(0.026, nose=[(0.15, 0.17), (0.21, 0.080), (0.29, 0.022), (0.40, 0.002), (0.52, 0.0), (0.62, 0.010), (0.69, 0.026), (0.75, 0.052), (0.81, 0.105), (0.87, 0.20)],
        tail=[(0.18, 0.15), (0.26, 0.070), (0.36, 0.022), (0.48, 0.002), (0.58, 0.0), (0.66, 0.016), (0.76, 0.040), (0.90, 0.066), (1.01, 0.088), (1.09, 0.094), (1.14, 0.070), (1.19, 0.048), (1.26, 0.04)]),
    crease=curve([(0, 0.70), (0.6, 0.77), (1.4, 0.80), (2.6, 0.83), (3.6, 0.87), (4.79, 0.92)], 0.2),
    crease_soft=0.085, lean=0.34, sill=0.050, scallop=0.012, flare=0.012, arch=0.040, shoulder=0.15, dome=0.075,
    wing=(0.10, 0.020, 0.64), nose_round=(0.055, 0.62, 0.62), nose_edge=0.13, tail_round=(0.050, 0.62, 0.50), lip_edge=0.045, lip_z=1.15,
    hood_lines=0,
    screen=((1.22, 1.062), (2.05, 1.512)), screen_bow=0.27, back=((4.69, 1.60), (4.69, 1.00)), back_bow=0.06,
    tumble=(0.30, 0.22), house=curve([(1.1, 0.845), (1.9, 0.868), (2.8, 0.862), (3.4, 0.832), (3.9, 0.780), (4.3, 0.725), (4.79, 0.66)], 0.15),
    crown=0.034, join=0.020, tris=(28000, 5200, 900), narrow=("Trim", "Gloss", "Red"), grid=(0.011, 0.020, 0.034),
)

MODEL_3 = dict(
    name="model-3", L=4.72, W=1.85, H=1.441, axles=(0.868, 3.743), wheel=0.3353, track=1.584, lower=lower,
    **C(0.08, plan=[(0, 0.860), (0.4, 0.900), (0.8, 0.916), (1.2, 0.914), (1.8, 0.905), (2.8, 0.905), (3.4, 0.911), (3.8, 0.917), (4.1, 0.905), (4.4, 0.875), (4.72, 0.83)],
        deck=[(0, 0.628), (0.10, 0.664), (0.20, 0.710), (0.40, 0.790), (0.60, 0.847), (0.80, 0.888), (1.0, 0.917), (1.25, 0.945), (1.6, 0.965), (2.2, 0.978), (3.0, 0.994), (3.6, 1.014), (4.0, 1.032), (4.4, 1.042), (4.72, 1.056)],
        roof=[(1.1, 1.20), (1.5, 1.300), (1.9, 1.372), (2.2, 1.408), (2.5, 1.432), (2.85, 1.441), (3.1, 1.430), (3.4, 1.390), (3.7, 1.327), (4.0, 1.240), (4.2, 1.165), (4.4, 1.075), (4.6, 0.97)],
        bottom=[(0, 0.205), (0.3, 0.180), (0.7, 0.162), (3.5, 0.155), (4.1, 0.170), (4.72, 0.230)]),
    **C(0.022, nose=[(0.14, 0.13), (0.19, 0.055), (0.25, 0.012), (0.33, 0.0), (0.44, 0.010), (0.55, 0.030), (0.61, 0.046), (0.66, 0.085), (0.72, 0.17)],
        tail=[(0.16, 0.13), (0.23, 0.055), (0.32, 0.018), (0.45, 0.004), (0.56, 0.0), (0.64, 0.010), (0.74, 0.028), (0.86, 0.044), (0.95, 0.052), (1.00, 0.042), (1.04, 0.028), (1.10, 0.02)]),
    crease=curve([(0, 0.62), (0.6, 0.69), (1.4, 0.735), (2.6, 0.775), (3.6, 0.82), (4.72, 0.88)], 0.2),
    crease_soft=0.045, lean=0.34, sill=0.052, scallop=0.014, flare=0.012, arch=0.037, shoulder=0.125, dome=0.065,
    wing=(0.09, 0.024, 0.64), nose_round=(0.060, 0.50, 0.62), nose_edge=0.085, tail_round=(0.055, 0.50, 0.52), lip_edge=0.040, lip_z=1.00,
    hood_lines=0,
    screen=((1.235, 0.950), (2.00, 1.322)), screen_bow=0.27, back=((4.60, 1.60), (4.60, 0.90)), back_bow=0.06,
    tumble=(0.34, 0.25), house=curve([(1.1, 0.820), (1.9, 0.835), (2.8, 0.830), (3.4, 0.800), (3.9, 0.742), (4.3, 0.68), (4.72, 0.62)], 0.15),
    crown=0.036, join=0.020, tris=(28000, 5200, 900), narrow=("Trim", "Gloss", "Red"), grid=(0.011, 0.020, 0.034),
)

KINDS = (MODEL_Y, MODEL_3)
