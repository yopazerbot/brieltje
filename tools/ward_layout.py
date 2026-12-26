"""Where everything lies in the night shift's pictures: shared by tools/crowd_ward.py (the meshes) and tools/ward_maps.py (the pictures).

One stack of square pictures of their own (web/public/models/crowd/ward.ktx2), numbered as the beach crew's are
(tools/beach_layout.py `picture`): `like + 64 * (own + 1)`, `like` the picture of the villagers' stack whose rules hold for it.
"""
from beach_layout import BOTH, CLOTH, DEAD, FIRST, SECOND, picture  # noqa: F401

# Two faces, laid out as in the villagers' stack; the skin of a woman's and of a man's arms, laid out as MakeHuman's (`body_place`
# in tools/beach_layout.py) with nothing but a flat grey where a body is: what clothes cover has no picture. Then cloths that
# repeat: plain cotton, the gown's print, the pyjamas' stripes, a plaster's gauze. And where the stains are, front and back.
FACE_W, FACE_M, ARMS_W, ARMS_M, COTTON, GOWN, STRIPES, GAUZE, STAINS = range(9)
OWN = 9
WIDE = {COTTON: 0.30, GOWN: 0.36, STRIPES: 0.24, GAUZE: 0.12}  # metres a repeat of a cloth is wide

# Which of a kind's two looks wears a face: both, the first or the second alone; or both, and on the first it is a rubber glove.
GLOVED = 3
