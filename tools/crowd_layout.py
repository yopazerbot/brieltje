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
KNIT = 9  # a repeating picture of knitting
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
