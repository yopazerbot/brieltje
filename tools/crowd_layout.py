"""Where everything lies in the crowd's pictures: shared by tools/crowd.py (the meshes) and tools/crowd_maps.py (the pictures).

One stack of square pictures (a texture array), the same place in every one of the villagers' figures: u to the right and
v up, 0 to 1. The first ten also have a normal map.
"""
import numpy as np

HAIR, TOP, BOTTOM, SHOES = 1, 2, 3, 4
FIXED = 31  # a colour of its own: the picture's, not the palette's
PLAIN = -1  # no picture


def _shirt(u, y, c):
    shoe = ((u < 0.31) & (y > 0.07) & (y < 0.305)) | ((u > 0.715) & (y > 0.12) & (y < 0.2))
    return np.where(shoe, -1, np.where((u > 0.36) & (u < 0.712), BOTTOM, TOP))


def _jumper(u, y, c):
    return np.where((y >= 0.41) & (u < np.where(y < 0.6, 0.785, 0.738)), BOTTOM, TOP)


def _stripes(u, y, c):
    return np.where(c[..., 2] > c[..., 0], BOTTOM, TOP)


def _jacket(u, y, c):
    shirt = ((u < 0.16) & (y > 0.12) & (y < 0.22)) | ((u > 0.585) & (u < 0.692) & (y < 0.305)) | ((u > 0.84) & (y > 0.25) & (y < 0.555)) | ((u > 0.61) & (u < 0.805) & (y > 0.555) & (y < 0.635))
    return np.where(shirt, FIXED, np.where((y > 0.555) & (u < 0.6), BOTTOM, TOP))


def _suit(u, y, c):
    white = c.mean(-1) > 0.3
    tie = ((u > 0.345) & (u < 0.425) & (y < 0.19)) | ((u > 0.42) & (u < 0.49) & (y < 0.125 - 0.7 * (u - 0.418)))
    return np.where(white | tie, FIXED, BOTTOM)


def _skirt(u, y, c):
    return np.where((y < 0.552) & (u < 0.785), BOTTOM, TOP)


def _work(u, y, c):
    return np.where((u > 0.32) & (u < 0.685) & (y < 0.335), TOP, BOTTOM)


# What is worn: (its picture, the MakeHuman asset, which colour slot is where: from u, y (down) and the picture's own colour)
CLOTH = {
    "shirt": (0, "male_casualsuit01", _shirt), "jumper": (1, "male_casualsuit02", _jumper), "stripes": (2, "male_casualsuit03", _stripes),
    "jacket": (3, "male_casualsuit05", _jacket), "suit": (4, "male_elegantsuit01", _suit), "skirt": (5, "female_elegantsuit01", _skirt), "work": (6, "male_worksuit01", _work),
}
# The kinds of shoes (tools/shoe_form.py, drawn by tools/shoe_paint.py), each as wide as a picture and half as high: (its picture, x, y (up))
SHOE_AT = {"boot": (7, 0, 0), "sneaker": (7, 0, 0.5), "derby": (8, 0, 0)}
# A football kit's shirt and shorts, in what the shoes leave free (picture, x, y (up), size, the asset): a white T-shirt and trousers
KIT_AT = (8, 0, 0.5, 0.5, "male_casualsuit06")
KNIT = -2  # none either, but knitted: the page has the stitches (web/src/net/figureFine.ts), 8 across and 12 up to each step of u and v,
KNIT_TALL = 1.125  # which is so much higher than wide
# MakeHuman's pictures hold a whole outfit each. These garments have one of their own, laid out afresh (tools/cloth_pack.py found
# the places, tools/cloth_net.py uses them): how many metres it is wide, and by a piece's number in the old net the middle of
# where it lies (x, y up) and how far it is turned, in degrees. The outfit that isn't here keeps MakeHuman's.
JEANS = 9  # the trousers of three outfits are one pair of jeans: its two legs, by their numbers in each
JEANS_OF = {"male_casualsuit02": (0, 1), "male_casualsuit03": (9, 10), "male_casualsuit05": (19, 20)}
SHIRT_OF = {"male_casualsuit05": (15, 16, 17, 18)}  # what is worn under it
SAME = {"male_elegantsuit01": {**{k: 11 for k in range(12, 17)}, 22: 21}}  # pieces that lie on another one: buttons
MIRROR = {"male_casualsuit05": {1: 0, 10: 4, 11: 5, 13: 7, 14: 8}}  # and those that are another's mirror and use its place: a lapel, the pockets
KNITTED = ("jumper",)
PLACES = {
    "shirt": (1.7279, {0: (0.3694, 0.0513, 86.5), 1: (0.4339, 0.2082, 93.4), 2: (0.5438, 0.6917, 203.9), 3: (0.2268, 0.7038, 23.2), 4: (0.852, 0.4965, -15.4), 5: (0.8985, 0.8349, 21.7)}),
    "jumper": (1.2370, {2: (0.2316, 0.2808, 0.0), 3: (0.7888, 0.7291, 0.0), 4: (0.4245, 0.7652, -2.6), 5: (0.6298, 0.2287, -1.7)}),
    "stripes": (1.2944, {0: (0.5992, 0.9403, 86.5), 1: (0.6124, 0.6882, 88.4), 2: (0.1883, 0.2444, 180.1), 3: (0.8605, 0.2536, 4.7), 4: (0.1408, 0.747, 185.2),
        5: (0.6591, 0.3724, -95.3), 6: (0.9202, 0.6909, 10.2), 7: (0.3915, 0.7126, 102.9), 8: (0.4909, 0.2933, 89.0)}),
    "jacket": (1.3872, {0: (0.7895, 0.2481, -7.0), 2: (0.1854, 0.2617, 3.0), 3: (0.5072, 0.7243, -12.4), 4: (0.3927, 0.448, -90.4), 5: (0.6732, 0.026, 178.3),
        6: (0.5346, 0.2088, 153.2), 7: (0.3622, 0.954, -1.5), 8: (0.6213, 0.9279, 181.8), 9: (0.8546, 0.7306, 2.4), 12: (0.1453, 0.7784, 59.0), 15: (0.686, 0.8351, 3.2),
        16: (0.1596, 0.5394, 359.3), 17: (0.6822, 0.607, -11.9), 18: (0.8981, 0.2327, 10.9)}),
    "suit": (1.7113, {0: (0.571, 0.3072, 2.6), 1: (0.2115, 0.3075, 180.5), 2: (0.8905, 0.2102, -17.0), 3: (0.8642, 0.4549, 22.5), 4: (0.3232, 0.7809, 188.6),
        5: (0.8397, 0.7677, 186.3), 6: (0.3918, 0.0317, 104.8), 7: (0.4725, 0.7419, 13.7), 8: (0.5947, 0.7226, 172.4), 9: (0.0794, 0.8447, 94.2), 10: (0.1806, 0.7437, 166.6),
        11: (0.0112, 0.0856, 172.8), 17: (0.0173, 0.7546, 5.6), 18: (0.3901, 0.0941, 350.1), 19: (0.02, 0.0396, 173.6), 20: (0.0231, 0.533, 9.5), 21: (0.0524, 0.0131, -43.2)}),
    "skirt": (1.2375, {0: (0.4116, 0.2057, 3.0), 1: (0.1402, 0.4441, 86.6), 2: (0.846, 0.0217, -90.9), 3: (0.1576, 0.7898, 5.2), 4: (0.8833, 0.3737, 186.1),
        5: (0.3798, 0.5627, 10.0), 6: (0.7265, 0.7959, -90.5), 7: (0.6221, 0.5659, 174.7), 8: (0.8893, 0.8055, 282.8), 9: (0.5451, 0.7778, -80.6)}),
    "jeans": (1.1508, {0: (0.7048, 0.5651, -1.1), 1: (0.271, 0.4377, 181.8)}),
}
SKINS = {
    "young_m": "young_caucasian_male", "young_f": "young_caucasian_female", "mid_m": "middleage_caucasian_male", "mid_f": "middleage_caucasian_female",
    "old_m": "old_caucasian_male", "old_f": "old_caucasian_female",
}
SKIN_LAYER = {k: 10 + i for i, k in enumerate(SKINS)}
SKIN_LAYER["dead"] = 18
HAIR_AT = {"short01": (16, 0, 0, 0.5), "short02": (16, 0.5, 0, 0.5), "short03": (16, 0, 0.5, 0.5), "short04": (16, 0.5, 0.5, 0.5),
           "ponytail01": (17, 0, 0, 0.5), "long01": (17, 0.5, 0, 0.5), "bob02": (17, 0, 0.5, 0.5), "bob01": (17, 0.5, 0.5, 0.5)}
DEAD, DIRT = 18, 19  # the zombies' skin (an old skin gone grey and blotchy) and a repeating picture of dirt
STRANDS = 20  # loose locks (tools/hair_strands.py), for the players' own hair (tools/hair_cards.py)
LOCKS = (8, 4)  # so many of them across and down that picture; the rows are in tools/hair_strands.py
SOLID = (0.988, 0.988, 0.008)  # and a bit of hair without strands (x, y down, half its size), for what lies under them
# A bare hand has a picture of its own (tools/hand_paint.py): the left one's square of MakeHuman's skin picture (u0, v0, u1, v1)
# fills it, and the right one's lies there as its mirror, about that u.
HANDS, HAND, HAND_MIDDLE = 21, (0.5689, 0.006, 0.7644, 0.2015), 0.5622
HANDS_RELIEF = 10  # its normal map, behind the clothes'
NAIL_AT = (0.03, 0.7, 0.31, 0.98)  # and in a free corner one nail for all ten (u0, v0, u1, v1)
LAYERS, NORMALS = 22, 11
# The parts of MakeHuman's skin picture that show (u0, v0, u1, v1) and where they go; the eyes', brows' and lashes' own pictures beside them.
SKIN_RECTS = {
    "head": ((0.638, 0.146, 0.997, 0.821), (0.002, 0.002, 0.535, 0.998)),
    "hands": ((0.358, 0.008, 0.766, 0.2), (0.542, 0.004, 0.998, 0.218)),
    "neck": ((0.234, 0.806, 0.527, 0.977), (0.542, 0.224, 0.998, 0.49)),
}
FACE_AT = {"eye": (0.545, 0.5, 0.225), "brow": (0.775, 0.5, 0.22), "lash": (0.545, 0.74, 0.225)}
PATCH = (0.8, 0.77, 0.97, 0.97)  # plain skin, for the rest (a wrist, a leg)
# Not to be seen: the inside of the mouth and of the eyes' sockets.
INSIDE = ((0.0, 0.54, 0.155, 0.64), (0.768, 0.0, 0.93, 0.14))


def hand_place(uv, right=False):
    """A hand's face's corners from MakeHuman's picture into the hands' own."""
    u0, v0, u1, v1 = HAND
    return [(((2 * HAND_MIDDLE - u if right else u) - u0) / (u1 - u0), (v - v0) / (v1 - v0)) for u, v in uv]


def lock_at(i):
    """Where loose lock `i` lies in its picture: (u0, v0, u1, v1), v down from its root to its tip, a little inside its cell."""
    x, y = i % LOCKS[0], i // LOCKS[0]
    pad = 0.004
    return x / LOCKS[0] + pad, y / LOCKS[1] + pad, (x + 1) / LOCKS[0] - pad, (y + 1) / LOCKS[1] - pad


def skin_place(uv, own=None):
    """A face's corners from MakeHuman's picture into ours; None for a face that nobody sees."""
    if own:
        x, y, s = FACE_AT[own]
        return [(x + s * u, y + s * v) for u, v in uv]
    cu, cv = sum(u for u, _ in uv) / len(uv), sum(v for _, v in uv) / len(uv)
    for a in INSIDE:
        if a[0] <= cu <= a[2] and a[1] <= cv <= a[3]:
            return None
    for src, to in SKIN_RECTS.values():
        if all(src[0] <= u <= src[2] and src[1] <= v <= src[3] for u, v in uv):
            return [(to[0] + (u - src[0]) / (src[2] - src[0]) * (to[2] - to[0]), to[1] + (v - src[1]) / (src[3] - src[1]) * (to[3] - to[1])) for u, v in uv]
    x0, y0, x1, y1 = PATCH
    return [(x0 + (u % 1) * (x1 - x0), y0 + (v % 1) * (y1 - y0)) for u, v in uv]
