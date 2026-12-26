"""The turret of the Zombies game, part by part (tools/gear.py bakes and writes them). Our own design, no maker, mark or
text on it: a machine that folds, 0.85 m tall as it stands.

Three legs hang from a hub on a steel column. A collar slides up the column and pushes them out over flat braces, as an
umbrella's stretchers do; in each leg a shin slides out to the ground and ends in a tilting foot with claws. A battery
pack hangs on the hub's back. On the hub turns the cradle: two arms, the motors, a tray with the ammunition box and a
mast with the sensor head. Between the arms hangs the gun, and its barrel slides back in it with each shot.

Frame of every part, in Blender: the gun looks along +y, right is +x, up is +z, metres, the origin at the joint it moves
round (web/src/world/turret.ts puts them together with the same numbers):
  base      the hub's middle, where the legs hang         collar  its middle, on the column
  leg       its hinge; hangs down -z, swings out to +y    shin    its top; slides down out of the leg
  foot      the ball it tilts on                          brace   its end at the collar; runs up +z to the leg
  yoke      the middle of the turntable, on the base      box     the middle of its floor, on the tray
  gun       the trunnions, between the yoke's arms        barrel  the same; slides back along -y
  sensor    the ball on the mast                          eye     the same; the lamp on the sensor's head
  round     the middle of a cartridge with its link, along +y
"""
import math

import heavykit as K
from heavykit import band, block, box, dark, knurl, lathe, prism, rbox, ring, sweep, yprism, zprism
from look import surf

HUB_UP = 0.078      # the turntable over the hub's middle
TRUNNION = 0.135    # the gun's axis over the turntable
MAST = (-0.074, -0.018, 0.262)  # the sensor's ball, in the yoke's frame
TRAY = (0.128, 0.0, 0.022)      # the ammunition box's floor, in the yoke's frame
LEG_R, LEG_L = 0.056, 0.34      # the hinge from the column's axis; the leg's length
BRACE_ON, BRACE_L, COLLAR_R = 0.165, 0.165, 0.047  # where the brace holds the leg, its length, its joint at the collar
FEET = (90, 210, 330)           # degrees round the column (90: ahead)


def materials():
    return {
        "Paint": surf("Paint", "#59614a", 0.62, 0.0, under=("#7f8285", 0.34, 1.0), wear=0.75, chips=0.6, scratch=0.55, dust=0.35, grime=0.7, oil=0.35, vary=0.12),
        "PaintLight": surf("PaintLight", "#7f8a6c", 0.62, 0.0, under=("#8a8d90", 0.34, 1.0), wear=0.75, chips=0.6, scratch=0.55, dust=0.35, grime=0.7, oil=0.35, vary=0.12),
        "PaintDark": surf("PaintDark", "#343a33", 0.58, 0.0, under=("#85888b", 0.34, 1.0), wear=0.7, chips=0.5, scratch=0.5, dust=0.35, grime=0.6, oil=0.3),
        "Amber": surf("Amber", "#c98a1e", 0.55, 0.0, under=("#4b4a44", 0.5, 0.6), wear=0.9, chips=0.9, scratch=0.7, dust=0.3, grime=0.6),
        "Steel": surf("Steel", "#6d7073", 0.36, 1.0, under=("#a7abad", 0.22, 1.0), wear=0.5, chips=0.1, scratch=0.8, dust=0.2, grime=0.8, oil=0.6, vary=0.16),
        "Dark": surf("Dark", "#2c2e30", 0.5, 0.8, under=("#74787b", 0.3, 1.0), wear=0.6, chips=0.3, scratch=0.5, dust=0.2, grime=0.5, oil=0.5),
        "Barrel": surf("Barrel", "#383635", 0.42, 0.95, under=("#7d7a77", 0.28, 1.0), wear=0.5, chips=0.2, scratch=0.5, dust=0.05, grime=0.6, oil=0.4, vary=0.3),
        "Rubber": surf("Rubber", "#1d1d1d", 0.86, 0.0, under=("#3a3835", 0.75, 0.0), wear=0.5, chips=0.4, scratch=0.2, dust=0.7, grime=0.3),
        "Cable": surf("Cable", "#1a1b1c", 0.55, 0.0, under=("#2f3032", 0.5, 0.0), wear=0.3, chips=0.0, scratch=0.1, dust=0.5, grime=0.3),
        "Brass": surf("Brass", "#b1883c", 0.3, 1.0, under=("#d9b768", 0.2, 1.0), wear=0.5, chips=0.1, scratch=0.4, dust=0.0, grime=0.5, vary=0.2),
        "Copper": surf("Copper", "#9c5a36", 0.32, 1.0, under=("#c98a5e", 0.22, 1.0), wear=0.4, chips=0.1, scratch=0.3, dust=0.0, grime=0.4),
        "Glass": surf("Glass", "#0b1014", 0.06, 0.0, under=("#0b1014", 0.1, 0.0), wear=0.0, chips=0.0, scratch=0.15, dust=0.25, grime=0.0, vary=0.0, grain=(700.0, 0.0)),
        "Lamp": surf("Lamp", "#c9cdc4", 0.25, 0.0, under=("#c9cdc4", 0.25, 0.0), wear=0.0, chips=0.0, scratch=0.0, dust=0.0, grime=0.0, vary=0.0, grain=(700.0, 0.0)),
    }


def rrect(w, h, c):
    """A rectangle's outline w by h round the middle, its corners cut by c."""
    return [(-w / 2 + c, -h / 2), (w / 2 - c, -h / 2), (w / 2, -h / 2 + c), (w / 2, h / 2 - c), (w / 2 - c, h / 2), (-w / 2 + c, h / 2), (-w / 2, h / 2 - c), (-w / 2, -h / 2 + c)]


def bolt(at, axis, s, r=0.0042, h=0.0034, mat=None):
    """A six-sided bolt head standing `h` proud on a face, on the side `s` of the axis."""
    p = [(0, 0), (0, r), (h * 0.75 * s, r), (h * s, r * 0.72), (h * s, 0)]
    return lathe("bolt", p if s > 0 else p[::-1], mat or K.M["Dark"], 6, at, axis)


def base():
    M = K.M
    o = [lathe("Column", [(-0.352, 0), (-0.352, 0.016), (-0.346, 0.0205), (0.03, 0.0205), (0.03, 0)], M["Steel"], 20, axis="z"),
         lathe("ColumnFoot", [(-0.362, 0), (-0.362, 0.014), (-0.356, 0.0235), (-0.345, 0.0235), (-0.342, 0.0205), (-0.342, 0)], M["Dark"], 16, axis="z")]
    for z in (-0.12, -0.17, -0.22, -0.27, -0.32):  # the stops the collar's catch falls into
        o.append(lathe("Notch", [(z - 0.003, 0.0204), (z - 0.002, 0.0216), (z + 0.002, 0.0216), (z + 0.003, 0.0204)], M["Dark"], 20, axis="z"))
    o.append(lathe("Hub", [(-0.036, 0.02), (-0.036, 0.034), (-0.028, 0.0425), (0.03, 0.0425), (0.036, 0.05), (0.05, 0.05), (0.05, 0)], M["Paint"], 28, axis="z"))
    o.append(lathe("HubBand", [(-0.026, 0.042), (-0.026, 0.0445), (-0.019, 0.0445), (-0.019, 0.042)], M["Dark"], 28, axis="z"))
    o.append(knurl("Gear", 0.05, 0.060, 0.0575, 0.0032, 36, M["Steel"], (0, 0, 0), "z"))
    o.append(ring("Bearing", 0.060, 0.078, 0.053, M["Dark"], (0, 0, 0), 28, "z", 0.002))
    for a in FEET:
        t = math.radians(a - 90)
        for s in (-1, 1):  # the two ears a leg hangs between
            e = prism("Ear", [(0.036, -0.024), (0.060, -0.017), (0.068, -0.006), (0.068, 0.006), (0.060, 0.016), (0.036, 0.026)], 0.0042, M["Paint"], 0.0012, 2, x=s * 0.0172)
            o.append(K.turned(e, t, "Z", (0, 0, 0)))
            o.append(K.turned(bolt((s * 0.0214, LEG_R, 0), "x", s, 0.0062, 0.004), t, "Z", (0, 0, 0)))
        o.append(K.turned(lathe("Pin", [(-0.0215, 0), (-0.0215, 0.0045), (0.0215, 0.0045), (0.0215, 0)], M["Steel"], 10, (0, LEG_R, 0), "x"), t, "Z", (0, 0, 0)))
    # The battery pack on the back, between two legs: a cast case with ribs, two sockets under it, a cable from each.
    pack = yprism("Pack", [(x, z - 0.058) for x, z in rrect(0.084, 0.150, 0.012)], -0.108, -0.044, M["PaintDark"], 0.003, 2,
                  [dark(block("slot", -0.05, 0.05, -0.12, -0.1045, z, z + 0.0065, M["Dark"], 0)) for z in (-0.105, -0.088, -0.071, -0.054, -0.037)])
    o += [pack, block("PackHolder", -0.022, 0.022, -0.05, -0.036, -0.03, 0.012, M["Dark"], 0.002, 2)]
    o.append(block("PackCap", -0.044, 0.044, -0.1105, -0.0425, 0.0, 0.019, M["Paint"], 0.004, 2))
    for s in (-1, 1):
        o.append(block("Catch", s * 0.0385 - 0.005, s * 0.0385 + 0.005, -0.088, -0.064, -0.016, 0.004, M["Steel"], 0.0012))
        o.append(lathe("Socket", [(-0.151, 0), (-0.151, 0.009), (-0.140, 0.011), (-0.132, 0.011), (-0.132, 0)], M["Dark"], 12, (s * 0.02, -0.076, 0), "z"))
    o.append(sweep("PackCableA", [(0.020, -0.076, -0.148), (0.022, -0.076, -0.168), (0.034, -0.060, -0.176), (0.046, -0.040, -0.150), (0.049, -0.034, -0.09), (0.046, -0.034, -0.03), (0.040, -0.034, 0.034)], [0.0045] * 7, M["Cable"], 8))
    o.append(sweep("PackCableB", [(-0.020, -0.076, -0.148), (-0.022, -0.074, -0.164), (-0.032, -0.056, -0.170), (-0.040, -0.036, -0.13), (-0.041, -0.030, -0.06), (-0.038, -0.030, -0.034)], [0.0036] * 6, M["Cable"], 8))
    return o


def leg():
    M = K.M
    L = LEG_L
    slots = []
    for z in (-0.085, -0.225, -0.283):
        slots.append(dark(block("slot", -0.0052, 0.0052, -0.02, 0.02, z - 0.021, z + 0.021, M["Dark"], 0)))
    o = [zprism("Tube", rrect(0.0225, 0.019, 0.003), -L, -0.012, M["Paint"], 0.0012, 2, slots),
         lathe("Eye", [(-0.0125, 0), (-0.0125, 0.0105), (-0.0105, 0.0125), (0.0105, 0.0125), (0.0125, 0.0105), (0.0125, 0)], M["Steel"], 16, (0, 0, 0), "x"),
         zprism("Neck", rrect(0.019, 0.016, 0.003), -0.02, -0.004, M["Steel"], 0.001)]
    # The brace's pin, and the clamp that holds the shin.
    o.append(zprism("BraceBand", rrect(0.0268, 0.0234, 0.003), -BRACE_ON - 0.011, -BRACE_ON + 0.011, M["Dark"], 0.0012))
    o.append(lathe("BracePin", [(-0.0205, 0), (-0.0205, 0.0036), (-0.0186, 0.0052), (0.0186, 0.0052), (0.0205, 0.0036), (0.0205, 0)], M["Steel"], 10, (0, 0, -BRACE_ON), "x"))
    o.append(zprism("Clamp", rrect(0.030, 0.0265, 0.005), -L - 0.004, -L + 0.026, M["Dark"], 0.0018, 2))
    o.append(prism("Lever", [(0.013, -L + 0.018), (0.019, -L + 0.022), (0.0215, -L + 0.012), (0.020, -L - 0.022), (0.0165, -L - 0.026), (0.0145, -L - 0.018)], 0.006, M["Amber"], 0.0012, 2))
    o.append(bolt((0.015, 0, -L + 0.011), "x", 1, 0.005, 0.004))
    return o


def shin():
    M = K.M
    prof = [(-0.335, 0), (-0.335, 0.006), (-0.330, 0.0082)]
    for z in (-0.27, -0.21, -0.15):
        prof += [(z - 0.004, 0.0082), (z - 0.003, 0.0072), (z + 0.003, 0.0072), (z + 0.004, 0.0082)]
    prof += [(0.0, 0.0082), (0.0, 0)]
    return [lathe("Rod", prof, M["Steel"], 12, axis="z"),
            lathe("Ball", [(-0.351, 0), (-0.349, 0.0055), (-0.342, 0.0092), (-0.335, 0.0095), (-0.327, 0.0062), (-0.324, 0)], M["Steel"], 12, axis="z")]


def foot():
    M = K.M
    o = [lathe("Cup", [(-0.013, 0), (-0.013, 0.021), (-0.007, 0.018), (0.002, 0.0138), (0.006, 0.0132), (0.006, 0.0098), (0.0, 0.0098), (0.0, 0)], M["Dark"], 16, axis="z"),
         lathe("Plate", [(-0.0165, 0), (-0.0165, 0.037), (-0.0145, 0.0388), (-0.0125, 0.037), (-0.0115, 0.020), (-0.0115, 0)], M["Paint"], 20, axis="z"),
         lathe("Sole", [(-0.026, 0), (-0.026, 0.0345), (-0.0235, 0.0395), (-0.0165, 0.0395), (-0.0165, 0)], M["Rubber"], 20, axis="z")]
    for a in (35, 90, 145):  # the claws that bite in earth
        c = prism("Claw", [(0.034, -0.011), (0.050, -0.0125), (0.0585, -0.030), (0.052, -0.022), (0.046, -0.019), (0.034, -0.0185)], 0.0048, M["Steel"], 0.0008)
        o.append(K.turned(c, math.radians(a - 90), "Z", (0, 0, 0)))
    return o


def brace():
    M = K.M
    L = BRACE_L
    o = []
    for s in (-1, 1):
        o.append(zprism("Bar", [(s * 0.0165 + x, y) for x, y in rrect(0.003, 0.011, 0.0008)], 0.0, L, M["Steel"], 0.0006))
        for z in (0.0, L):
            o.append(lathe("End", [(s * 0.0165 - 0.0019, 0), (s * 0.0165 - 0.0019, 0.0078), (s * 0.0165 + 0.0019, 0.0078), (s * 0.0165 + 0.0019, 0)], M["Steel"], 12, (0, 0, z), "x"))
    o.append(block("Tie", -0.0165, 0.0165, -0.003, 0.003, L * 0.42, L * 0.42 + 0.010, M["Dark"], 0.0008))
    return o


def collar():
    M = K.M
    o = [lathe("Collar", [(-0.015, 0.020), (-0.015, 0.029), (-0.012, 0.0315), (0.012, 0.0315), (0.015, 0.029), (0.015, 0.020)], M["Paint"], 24, axis="z")]
    for a in FEET:
        t = math.radians(a - 90)
        o.append(K.turned(prism("Lug", [(0.026, -0.010), (0.044, -0.008), (0.054, -0.003), (0.054, 0.004), (0.046, 0.009), (0.026, 0.011)], 0.0125, M["PaintDark"], 0.0014, 2), t, "Z", (0, 0, 0)))
        o.append(K.turned(lathe("LugPin", [(-0.0205, 0), (-0.0205, 0.004), (0.0205, 0.004), (0.0205, 0)], M["Dark"], 8, (0, COLLAR_R, 0), "x"), t, "Z", (0, 0, 0)))
    o.append(knurl("Knob", 0.030, 0.045, 0.0105, 0.0012, 12, M["Amber"], (0, 0, 0), "x"))
    return o


def yoke():
    M = K.M
    T = TRUNNION
    o = [lathe("Table", [(0.0, 0), (0.0, 0.056), (0.003, 0.0605), (0.0115, 0.0605), (0.0145, 0.057), (0.0145, 0)], M["PaintDark"], 32, axis="z")]
    for i in range(8):
        a = math.radians(i * 45 + 22.5)
        o.append(bolt((0.049 * math.cos(a), 0.049 * math.sin(a), 0.0143), "z", 1, 0.0036, 0.003))
    o.append(zprism("Floor", [(-0.070, -0.052), (-0.054, -0.070), (0.054, -0.070), (0.072, -0.052), (0.072, 0.040), (0.054, 0.058), (-0.054, 0.058), (-0.070, 0.040)], 0.0145, 0.022, M["Paint"], 0.0018, 2))
    side = [(-0.058, 0.020), (0.048, 0.020), (0.050, 0.034), (0.024, T - 0.018), (0.021, T + 0.006), (0.012, T + 0.018), (-0.010, T + 0.020), (-0.021, T + 0.010), (-0.026, T - 0.014), (-0.060, 0.042)]
    for s in (-1, 1):
        hole = prism("hole", [(-0.040, 0.036), (0.030, 0.036), (0.012, 0.092), (-0.022, 0.092)], 0.02, M["Dark"], 0, x=s * 0.0585)
        o.append(prism("Arm", side, 0.0050, M["Paint"], 0.0016, 2, x=s * 0.0585, cuts=[hole]))
        o.append(block("Foot", s * 0.0585 - 0.011, s * 0.0585 + 0.011, -0.056, 0.046, 0.0205, 0.0265, M["Dark"], 0.0012))
        boss = [(0.0, 0), (0.0, 0.0175), (0.0075, 0.0175), (0.0105, 0.0145), (0.0105, 0)]
        o.append(lathe("Boss", [(s * (0.0632 + t), r) for t, r in boss][::s], M["Steel"], 20, (0, 0, T), "x"))
        o.append(bolt((s * 0.0735, 0, T), "x", s, 0.0075, 0.005))
        o.append(sweep("Rib", [(s * 0.052, -0.050, 0.026), (s * 0.052, -0.040, 0.070), (s * 0.052, -0.020, T - 0.012)], [0.0042, 0.0036, 0.003], M["Paint"], 6))
    # The motor that lifts the gun, outside the left arm, its belt under a cover.
    o.append(lathe("PitchMotor", [(-0.113, 0), (-0.113, 0.019), (-0.109, 0.0225), (-0.098, 0.0225), (-0.098, 0.0205), (-0.094, 0.0205), (-0.094, 0.0225), (-0.088, 0.0225), (-0.088, 0.0205), (-0.084, 0.0205), (-0.084, 0.0225), (-0.0635, 0.0225), (-0.0635, 0)],
                   M["PaintDark"], 24, (0, -0.016, 0.062), "x"))
    o.append(prism("BeltCover", [(-0.034, 0.048), (-0.016, 0.036), (0.004, 0.048), (0.014, T - 0.008), (0.012, T + 0.012), (-0.002, T + 0.018), (-0.014, T + 0.010), (-0.036, 0.070)], 0.0048, M["PaintDark"], 0.0022, 2, x=-0.0685))
    o.append(bolt((-0.0733, -0.012, 0.094), "x", -1, 0.0038, 0.003))
    # The motor that turns it, standing on the floor behind, and what controls them.
    o.append(lathe("YawMotor", [(0.022, 0), (0.022, 0.0215), (0.030, 0.0215), (0.030, 0.0195), (0.066, 0.0195), (0.070, 0.016), (0.070, 0)], M["Dark"], 20, (0.030, -0.050, 0), "z"))
    o.append(block("Brain", -0.040, 0.004, -0.078, -0.044, 0.022, 0.066, M["PaintDark"], 0.003, 2,
                   [dark(block("slot", -0.036, 0.0, -0.09, -0.0765, z, z + 0.004, M["Dark"], 0)) for z in (0.032, 0.041, 0.050)]))
    # The tray for the ammunition box: a floor, a lip, two straps' eyes, a strut under it.
    o.append(block("Tray", 0.064, 0.190, -0.093, 0.093, 0.0165, 0.0218, M["Dark"], 0.0014))
    o.append(block("LipA", 0.186, 0.190, -0.093, 0.093, 0.0205, 0.034, M["Dark"], 0.0012))
    o.append(block("LipB", 0.066, 0.190, -0.095, -0.091, 0.0205, 0.040, M["Dark"], 0.0012))
    o.append(sweep("Strut", [(0.172, 0.0, 0.018), (0.100, 0.0, 0.004), (0.050, 0.0, 0.006)], [0.005] * 3, M["Steel"], 8))
    # The mast for the sensor on the left arm, and the cables.
    x, y, z = MAST
    o.append(sweep("Mast", [(x + 0.010, -0.018, T - 0.03), (x + 0.004, -0.018, T + 0.028), (x, y, T + 0.05), (x, y, z - 0.004)], [0.0062] * 4, M["Steel"], 10))
    o.append(block("MastClamp", x - 0.004, x + 0.018, -0.028, -0.008, T - 0.030, T - 0.012, M["Dark"], 0.0016))
    o.append(lathe("MastTop", [(z - 0.018, 0), (z - 0.018, 0.0095), (z - 0.012, 0.0108), (z - 0.004, 0.0085), (z - 0.002, 0)], M["Dark"], 12, (x, y, 0), "z"))
    o.append(sweep("CableA", [(-0.030, -0.076, 0.058), (-0.042, -0.092, 0.066), (-0.062, -0.082, 0.088), (-0.080, -0.052, 0.120), (-0.083, -0.036, 0.165), (-0.079, -0.032, 0.215), (-0.074, -0.030, 0.246)], [0.0034] * 7, M["Cable"], 8))
    o.append(sweep("CableB", [(-0.012, -0.076, 0.058), (-0.006, -0.098, 0.066), (0.010, -0.104, 0.092), (0.016, -0.098, 0.116)], [0.0046] * 4, M["Cable"], 8))
    o.append(sweep("CableC", [(-0.036, -0.062, 0.030), (-0.060, -0.066, 0.034), (-0.084, -0.048, 0.044), (-0.092, -0.030, 0.050)], [0.0034] * 4, M["Cable"], 8))
    return o


def gun():
    M = K.M
    body = yprism("Receiver", [(-0.030, -0.040), (0.030, -0.040), (0.0375, -0.030), (0.0375, 0.030), (0.031, 0.0395), (-0.031, 0.0395), (-0.0375, 0.030), (-0.0375, -0.030)], -0.150, 0.132, M["PaintLight"], 0.0018, 2,
                  [dark(block("port", -0.05, -0.0325, -0.052, 0.040, -0.020, 0.006, M["Dark"], 0)),       # the ejection port
                   dark(block("track", -0.05, -0.0345, -0.105, 0.012, 0.0155, 0.0215, M["Dark"], 0)),     # the bolt handle's slot
                   dark(block("feed", 0.0325, 0.05, -0.034, 0.040, 0.004, 0.032, M["Dark"], 0)),          # where the belt goes in
                   dark(block("seam", -0.05, 0.05, 0.0700, 0.0716, -0.05, 0.05, M["Dark"], 0)),
                   dark(block("seam2", -0.05, 0.05, -0.1120, -0.1104, -0.05, 0.05, M["Dark"], 0))])
    o = [body]
    ribs = [dark(block("rib", -0.022, 0.022, y, y + 0.006, 0.0555, 0.07, M["Dark"], 0)) for y in (-0.088, -0.074, -0.060, -0.046, -0.032, -0.018)]
    o.append(yprism("Cover", [(-0.031, 0.040), (0.031, 0.040), (0.029, 0.052), (0.022, 0.058), (-0.022, 0.058), (-0.029, 0.052)], -0.106, 0.078, M["PaintDark"], 0.0018, 2, ribs))
    o.append(lathe("CoverHinge", [(-0.032, 0), (-0.032, 0.0055), (0.032, 0.0055), (0.032, 0)], M["Steel"], 10, (0, 0.082, 0.046), "x"))
    o.append(prism("CoverCatch", [(-0.106, 0.047), (-0.118, 0.050), (-0.122, 0.058), (-0.112, 0.062), (-0.100, 0.0585)], 0.011, M["Amber"], 0.0014, 2))
    # The chute the belt slides into.
    o.append(block("ChuteTop", 0.036, 0.060, -0.040, 0.046, 0.0325, 0.0365, M["Dark"], 0.0010))
    o.append(block("ChuteFloor", 0.036, 0.060, -0.040, 0.046, 0.0, 0.0035, M["Dark"], 0.0010))
    for y in (-0.041, 0.043):
        o.append(block("ChuteSide", 0.036, 0.058, y, y + 0.0035, 0.002, 0.034, M["Dark"], 0.0008))
    # A plate that throws the cases down, under the port.
    o.append(prism("Deflector", [(-0.054, -0.018), (-0.050, -0.012), (0.034, -0.012), (0.040, -0.020), (0.040, -0.030), (-0.054, -0.030)], 0.0018, M["Dark"], 0.0006, 1, x=-0.0405))
    # Trunnions, the buffer under the body, the radiator behind it, the cable's socket.
    o.append(lathe("Trunnion", [(-0.054, 0), (-0.054, 0.013), (-0.040, 0.0165), (-0.036, 0.0165), (0.036, 0.0165), (0.040, 0.0165), (0.054, 0.013), (0.054, 0)], M["Steel"], 20, (0, 0, 0), "x"))
    o.append(yprism("Buffer", [(-0.019, -0.062), (0.019, -0.062), (0.024, -0.055), (0.024, -0.039), (-0.024, -0.039), (-0.024, -0.055)], -0.096, 0.104, M["Dark"], 0.0016, 2))
    for s in (-1, 1):
        o.append(lathe("BufferRod", [(0.104, 0), (0.104, 0.0048), (0.142, 0.0048), (0.142, 0)], M["Steel"], 10, (s * 0.011, 0, -0.050), "y"))
    for i in range(6):
        y = -0.158 - i * 0.0088
        o.append(yprism("Fin", rrect(0.066 - 0.004 * (i > 3), 0.066 - 0.004 * (i > 3), 0.008), y - 0.0036, y, M["Dark"], 0.0008))
    o.append(yprism("Core", rrect(0.050, 0.050, 0.008), -0.206, -0.148, M["Steel"], 0.001))
    o.append(lathe("Socket", [(-0.022, 0), (-0.022, 0.0085), (-0.010, 0.010), (0.0, 0.010), (0.0, 0)], M["Dark"], 12, (0.016, -0.126, -0.036), "z"))
    # The jacket round the barrel: a tube with rows of slots, a ring at each end, the gas tube under it.
    y0, y1 = 0.132, 0.342
    holes = []
    for i in range(5):
        for k in range(6):
            holes.append(rbox(0, 0.026, 0.0105, 0.02, y0 + 0.022 + i * 0.037, y0 + 0.046 + i * 0.037, 0))
            holes[-1].data.transform(K.Matrix.Rotation(math.radians(60 * k + 30), 4, "Y"))
    o.append(lathe("Jacket", [(y0, 0.0215), (y0, 0.0262), (y1, 0.0262), (y1, 0.0215)], M["PaintLight"], 24, loop=True))
    K.cut(o[-1], holes)
    K.bevel(o[-1], 0.0007, 1)
    o.append(band("JacketRoot", y0 - 0.002, y0 + 0.016, 0.018, 0.0325, M["Dark"], (0, 0, 0), 24, 0.002))
    o.append(band("JacketEnd", y1 - 0.012, y1 + 0.004, 0.0195, 0.0292, M["Dark"], (0, 0, 0), 24, 0.002))
    for k in range(6):
        a = math.radians(60 * k)
        o.append(bolt((0.0275 * math.cos(a), y0 + 0.0155, 0.0275 * math.sin(a)), "y", 1, 0.003, 0.0026))
    o.append(sweep("Handle", [(0, -0.094, 0.054), (0, -0.088, 0.078), (0, -0.074, 0.088), (0, 0.030, 0.088), (0, 0.044, 0.078), (0, 0.050, 0.054)], [0.0046, 0.0046, 0.0052, 0.0052, 0.0046, 0.0046], M["Dark"], 8))
    for y in (-0.130, 0.098, 0.120):
        for s in (-1, 1):
            o.append(bolt((s * 0.0372, y, -0.012), "x", s, 0.0036, 0.0028))
    return o


def barrel():
    M = K.M
    o = [lathe("Barrel", [(0.10, 0), (0.10, 0.0155), (0.150, 0.0155), (0.156, 0.0132), (0.345, 0.0125), (0.350, 0.0110), (0.470, 0.0102), (0.470, 0)], M["Barrel"], 16),
         lathe("Brake", [(0.456, 0.0100), (0.456, 0.0150), (0.460, 0.0178), (0.520, 0.0178), (0.5245, 0.0150), (0.5245, 0.0078), (0.500, 0.0068), (0.500, 0)], M["Barrel"], 16)]
    K.cut(o[-1], [dark(block("vent", s * 0.0195 - 0.0075, s * 0.0195 + 0.0075, y, y + 0.0075, -0.0095, 0.0095, M["Dark"], 0)) for y in (0.468, 0.482, 0.496) for s in (-1, 1)])
    # The bolt's handle, which goes back with it through the slot on the left, and the bolt itself behind the port.
    o.append(lathe("HandleRod", [(-0.066, 0), (-0.066, 0.0036), (-0.030, 0.0036), (-0.030, 0)], M["Steel"], 8, (0, 0.002, 0.0185), "x"))
    o.append(lathe("HandleKnob", [(-0.072, 0), (-0.072, 0.005), (-0.069, 0.0072), (-0.060, 0.0072), (-0.057, 0.005), (-0.057, 0)], M["Rubber"], 10, (0, 0.002, 0.0185), "x"))
    o.append(block("Bolt", -0.0335, -0.012, -0.052, 0.030, -0.018, 0.004, M["Steel"], 0.001))
    return o


def ammo_box():
    M = K.M
    W, D, H = 0.118, 0.178, 0.146
    ribs = [dark(block("press", -W / 2 - 0.01, W / 2 + 0.01, y - 0.0012, y + 0.0012, 0.018, H - 0.02, M["Dark"], 0)) for y in ()]
    o = [zprism("Can", rrect(W, D, 0.008), 0.0, H, M["PaintLight"], 0.0022, 2, ribs)]
    for s in (-1, 1):  # pressed ribs on its sides, the amber band round it
        for y in (-0.054, -0.018, 0.018, 0.054):
            o.append(block("Press", s * W / 2 - 0.0022, s * W / 2 + 0.0022, y - 0.010, y + 0.010, 0.020, H - 0.038, M["PaintLight"], 0.0016, 2))
    o.append(zprism("Band", rrect(W + 0.0016, D + 0.0016, 0.0085), H - 0.030, H - 0.016, M["Amber"], 0.0006))
    o.append(zprism("Foot", rrect(W + 0.004, D + 0.004, 0.009), 0.0, 0.010, M["PaintDark"], 0.0014))
    lid = zprism("Lid", rrect(W + 0.006, D + 0.006, 0.009), H - 0.002, H + 0.012, M["PaintDark"], 0.003, 2,
                 [dark(block("mouth", -W / 2 - 0.02, -W / 2 + 0.030, -0.036, 0.040, H - 0.01, H + 0.03, M["Dark"], 0))])
    o.append(lid)
    o.append(lathe("LidHinge", [(-0.030, 0), (-0.030, 0.0042), (0.030, 0.0042), (0.030, 0)], M["Steel"], 8, (0, -D / 2 - 0.004, H + 0.002), "x"))
    o.append(prism("Latch", [(D / 2 + 0.002, H + 0.006), (D / 2 + 0.007, H + 0.004), (D / 2 + 0.0075, H - 0.040), (D / 2 + 0.004, H - 0.046), (D / 2, H - 0.040)], 0.010, M["Steel"], 0.001))
    # The rollers the belt runs over as it leaves.
    for x in (-W / 2 + 0.004, -W / 2 + 0.028):
        o.append(lathe("Roller", [(-0.036, 0), (-0.036, 0.0038), (0.040, 0.0038), (0.040, 0)], M["Steel"], 10, (x, 0, H + 0.004), "y"))
    # Its handle, folded down on the outside.
    o.append(sweep("Handle", [(W / 2 + 0.002, -0.034, H - 0.012), (W / 2 + 0.007, -0.034, H - 0.036), (W / 2 + 0.007, 0.034, H - 0.036), (W / 2 + 0.002, 0.034, H - 0.012)], [0.0028] * 4, M["Steel"], 8))
    return o


def sensor():
    M = K.M
    o = [yprism("Head", [(x, z + 0.030) for x, z in rrect(0.088, 0.054, 0.012)], -0.036, 0.034, M["PaintLight"], 0.0026, 2,
                [dark(block("seam", -0.06, 0.06, -0.012, -0.0106, -0.01, 0.07, M["Dark"], 0))]),
         block("Face", -0.038, 0.038, 0.032, 0.0375, 0.0085, 0.0515, M["Dark"], 0.002, 2),
         lathe("Neck", [(-0.004, 0), (-0.004, 0.0115), (0.004, 0.0125), (0.006, 0.0105), (0.006, 0)], M["Steel"], 14, axis="z")]
    # The big eye with its rim, a small one beside it, a bank of three dots under a hood.
    for x, z, r in ((0.0155, 0.030, 0.0172), (-0.0215, 0.0355, 0.0092)):
        o.append(lathe("Rim", [(0.034, r + 0.003), (0.044, r + 0.003), (0.0455, r + 0.0015), (0.0455, r), (0.040, r - 0.0005)], M["Steel"], 24, (x, 0, z)))
        o.append(lathe("Lens", [(0.040, r), (0.0418, r * 0.66), (0.0424, 0)], M["Glass"], 20, (x, 0, z)))
    for i in range(3):
        o.append(lathe("Dot", [(0.0365, 0.0034), (0.0385, 0.0028), (0.039, 0)], M["Glass"], 10, (-0.030 + i * 0.0085, 0, 0.0175)))
    o.append(yprism("Hood", [(-0.047, 0.046), (-0.044, 0.058), (-0.036, 0.0615), (0.036, 0.0615), (0.044, 0.058), (0.047, 0.046), (0.0445, 0.046), (0.0415, 0.0560), (0.035, 0.0585), (-0.035, 0.0585), (-0.0415, 0.0560), (-0.0445, 0.046)], -0.020, 0.056, M["PaintDark"], 0.0008))
    o.append(sweep("Aerial", [(-0.034, -0.030, 0.050), (-0.036, -0.032, 0.090), (-0.040, -0.040, 0.150)], [0.0022, 0.0014, 0.0010], M["Cable"], 6))
    o.append(lathe("AerialRoot", [(0.052, 0), (0.052, 0.0045), (0.068, 0.003), (0.068, 0)], M["Rubber"], 10, (-0.034, -0.030, 0), "z"))
    return o


def eye():
    """The lamp: a dome on the sensor's head and a bar over its lenses, so it shows from every side."""
    M = K.M
    return [lathe("Dome", [(0.0585, 0), (0.0585, 0.0125), (0.066, 0.0118), (0.072, 0.0085), (0.0748, 0.0045), (0.0755, 0)], M["Lamp"], 14, (0.018, -0.022, 0), "z"),
            block("Bar", -0.032, 0.032, 0.0370, 0.0392, 0.0500, 0.0535, M["Lamp"], 0.0006)]


def cartridge():
    M = K.M
    o = [lathe("Case", [(-0.030, 0), (-0.030, 0.0056), (-0.0288, 0.0060), (-0.0275, 0.0060), (-0.0268, 0.0050), (-0.0255, 0.0050), (-0.0245, 0.0060), (0.008, 0.0057), (0.0125, 0.0040), (0.0170, 0.0040), (0.0170, 0)], M["Brass"], 10),
         lathe("Bullet", [(0.0165, 0.0037), (0.022, 0.0037), (0.029, 0.0025), (0.0335, 0.0008), (0.0340, 0)], M["Copper"], 10)]
    for y in (-0.016, 0.001):
        o.append(lathe("Link", [(y - 0.0034, 0.0059), (y - 0.0034, 0.0068), (y + 0.0034, 0.0068), (y + 0.0034, 0.0059)], M["Dark"], 10))
        o.append(block("Tab", 0.0045, 0.0100, y - 0.0030, y + 0.0030, -0.0068, -0.0056, M["Dark"], 0.0003))
    return o


PARTS = {"base": base, "leg": leg, "shin": shin, "foot": foot, "brace": brace, "collar": collar, "yoke": yoke, "gun": gun,
         "barrel": barrel, "box": ammo_box, "sensor": sensor, "eye": eye, "round": cartridge}
# How large each is on the atlas against the others (the near and the often seen a little larger), and the share of its
# triangles each lighter copy keeps.
WEIGHT = {"base": 0.8, "leg": 1.0, "shin": 0.7, "foot": 0.9, "brace": 0.8, "collar": 0.8, "yoke": 0.95, "gun": 1.25, "barrel": 1.0, "box": 1.1, "sensor": 1.5, "eye": 0.7, "round": 1.6}


def stance(R=0.42, up=0.46, open_=1.0):
    """The legs' angle from straight down and the shin's way out, for a foot R from the axis with the hub `up` over it."""
    drop = up - 0.026
    a = math.atan2(R - LEG_R, drop) * open_
    d = math.hypot(R - LEG_R, drop)
    return a, d - 0.342 - 0.0


def places(up=0.46, R=0.42, pitch=0.0, yaw=0.0):
    """Where each part stands in the open machine, its feet on z = 0 (Blender's frame): [(name, matrix)]."""
    from mathutils import Matrix, Vector
    T, Rm = Matrix.Translation, Matrix.Rotation
    hub = T((0, 0, up))
    out = [("base", hub)]
    a, slide = stance(R, up)
    p = Vector((0, LEG_R + BRACE_ON * math.sin(a), -BRACE_ON * math.cos(a)))
    dy = p.y - COLLAR_R
    zc = p.z - math.sqrt(max(1e-6, BRACE_L ** 2 - dy ** 2))
    out.append(("collar", hub @ T((0, 0, zc))))
    for deg in FEET:
        t = hub @ Rm(math.radians(deg - 90), 4, "Z")
        L = t @ T((0, LEG_R, 0)) @ Rm(a, 4, "X")
        out.append(("leg", L))
        out.append(("shin", L @ T((0, 0, -slide))))
        ball = (L @ T((0, 0, -slide - 0.342))).to_translation()
        out.append(("foot", T(ball) @ Rm(math.radians(deg - 90), 4, "Z")))
        out.append(("brace", t @ T((0, COLLAR_R, zc)) @ Rm(-math.atan2(dy, p.z - zc), 4, "X")))
    y = hub @ T((0, 0, HUB_UP)) @ Rm(yaw, 4, "Z")
    g = y @ T((0, 0, TRUNNION)) @ Rm(pitch, 4, "X")
    out += [("yoke", y), ("box", y @ T(TRAY)), ("gun", g), ("barrel", g), ("sensor", y @ T(MAST)), ("eye", y @ T(MAST))]
    for i in range(9):  # the belt's way from the box's mouth up and over into the gun
        out.append(("round", y @ belt(i / 8.0)))
    return out


def belt(u):
    """Where a round is on the belt between the box (u = 0) and the gun (u = 1), in the yoke's frame."""
    from mathutils import Matrix, Vector
    a, b, c, d = Vector((0.086, 0, 0.164)), Vector((0.082, 0, 0.230)), Vector((0.070, 0, 0.205)), Vector((0.040, 0, 0.153))
    v = 1 - u
    p = a * v ** 3 + b * 3 * u * v * v + c * 3 * u * u * v + d * u ** 3
    t = (b - a) * 3 * v * v + (c - b) * 6 * u * v + (d - c) * 3 * u * u
    return Matrix.Translation(p) @ Matrix.Rotation(-math.atan2(t.z, -t.x), 4, "Y") @ Matrix.Rotation(math.pi, 4, "Z") @ Matrix.Rotation(math.pi, 4, "Z")


def previews():
    from mathutils import Matrix
    return {
        "turret": {"stand": [(places(pitch=0.05, yaw=0.0), 0, (0, 0, 0))], "draft": 2,
                   "shots": [((1.15, 1.25, 0.95), (0, 0.02, 0.50), 42), ((-1.0, -0.85, 1.0), (0, 0.02, 0.52), 42), ((0.75, 0.10, 0.95), (0.04, 0.06, 0.66), 50), ((-0.30, 0.95, 0.90), (-0.02, 0.05, 0.68), 60),
                             ((0.45, 0.95, 0.28), (0.05, 0.20, 0.14), 45)]},
        "turret_far": {"stand": [(places(), 0, (-0.9, 0, 0)), (places(), 1, (0, 0, 0)), (places(), 2, (0.9, 0, 0))], "shots": [((0, 3.4, 1.2), (0, 0, 0.45), 50)]},
    }
