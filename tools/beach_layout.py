"""Where everything lies in the beach crew's pictures: shared by tools/crowd_beach.py (the meshes) and tools/beach_maps.py (the pictures).

One stack of square pictures of their own (web/public/models/crowd/beach.ktx2), beside the villagers' (tools/crowd_layout.py): u to the
right and v up, 0 to 1. The page takes a corner's picture from its number: `like + 64 * (own + 1)`. `own` is the picture here; `like`
is the picture of the villagers' stack whose rules hold for it (web/src/world/crowd.ts asks which pictures are skin, cloth or hair).
"""
# A body lies in its pictures as in MakeHuman's skin picture: trunk, arms, legs and feet, this part of it (u0, v0, u1, v1). Its u
# is one more than that: the same place, for the picture repeats, and the page's rules for a face (u under 0.55) leave it alone.
BODY = (0.005, 0.006, 0.757, 0.98)
ASIDE = 1.0
# The women's body: its skin; the bikini; the swimsuit. The men's: its skin; the wetsuit. Then two faces, laid out as in the
# villagers' stack (SKIN_RECTS and FACE_AT there), and two printed cloths that repeat: the shirt's and the trunks'.
# In a skin's picture there is no skin where the swimwear covers it: BARE_NOT is there instead.
SKIN_W, BIKINI, SUIT, SKIN_M, WET, FACE_W, FACE_M, PRINT, TRUNKS = range(9)
OWN = 9
BARE_NOT = (0.16, 0.19, 0.25)  # a flat blue grey, as light as cloth in the shade (linear): no skin is ever bluer than it is red
DEAD = 18  # what a skin here is like
CLOTH = 8  # and what a cloth is like (the football kit's)
PRINT_WIDE = 0.62  # metres a repeat of the shirt's cloth is wide
TRUNKS_WIDE = 0.40

# Which of a kind's two looks wears a face: both, the first or the second alone; or both, and on the second it is that one's suit.
BOTH, FIRST, SECOND, SUITED = range(4)


def picture(own, like=DEAD):
    return like + 64 * (own + 1)


def body_place(uv):
    """A face's corners from MakeHuman's skin picture into a body's; None for one that lies outside it (a head's)."""
    u0, v0, u1, v1 = BODY
    if not all(u0 <= u <= u1 and v0 <= v <= v1 for u, v in uv):
        return None
    return [(ASIDE + (u - u0) / (u1 - u0), (v - v0) / (v1 - v0)) for u, v in uv]
