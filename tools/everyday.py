"""The players in everyday clothes: people made as the near villagers are (tools/crowd.py), on the players' skeleton.

    blender -b -P tools/everyday.py -- [--pack tools/.bin/mpfb_pack/data] [--only man ...] [--out web/public/models]

net/everyday.ts draws them on Medium and up for a player who wears everyday clothes (shared/look.mjs OUTFITS); Low, phones
and the distance keep the figure of tools/player.py, whose skeleton and movements (player.glb, player_woman.glb) these use.
One file a body: everyday_man.glb, everyday_woman.glb, each with a near mesh and a lighter one.

MPFB gives the body, the skin, the hair and the clothes, and the shoes are ours (as in tools/crowd.py). What is different here:
  - The hair: many more locks. The man's is a cut of the villagers' (tools/hair_cuts.py); the woman's lies over MPFB's smooth
    cap (tools/hair_cards.py).
  - The base pose: the players' skeleton has its arms straight out to the sides, MPFB's people have them half down, and so
    are they nearly always in the game. So these are laid on the skeleton with its arms lowered by ARMS_DOWN about the
    shoulder; the page works out the bones' own places for that pose (the angle is in the file).
  - The fingers have bones, they close round a gun; so they are laid on them straight, not half bent as the villagers' are
    (with that bend under it every grip closed them twice, until 23 Dec 2026).
"""
import argparse
import copy
import math
import os
import sys

import bpy
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, "..")
sys.path.insert(0, HERE)
import crowd  # noqa: E402
import cloth_form  # noqa: E402
import hair_cards  # noqa: E402
import hair_cuts  # noqa: E402
from crowd import M, SIDES, W  # noqa: E402

LOOKS = {
    "man": ("player", dict(M, age=0.44, muscle=0.6, weight=0.48), "young_m", "jacket", "boot", "cropped"),
    "woman": ("player", dict(W, age=0.42, muscle=0.5, weight=0.45), "young_f", "jumper", "sneaker", "ponytail01"),
}
crowd.EVERY.update(LOOKS)
SKELETON = {"man": "player.glb", "woman": "player_woman.glb"}
MID_TRIS, MID_HAIR = 6000, 9300  # the lighter mesh, and with a cut of tools/hair_cuts.py on it
MORE = {"man": 4900, "woman": 3900}  # triangles for the near one's clothes, on top of MakeHuman's own
ARMS_DOWN = 48.0  # degrees
FINGERS = ("Thumb", "Index", "Middle", "Ring", "Pinky")
# Our bones' names on the players' skeleton
NAMES = {"Root": "Root", "Hips": "Body", "Spine": "Abdomen", "Chest": "Chest", "Neck": "Neck", "Head": "Head"}
for _s in "LR":
    NAMES.update({b + _s: n + _s for b, n in (("Clavicle", "Shoulder"), ("UpperArm", "UpperArm"), ("LowerArm", "LowerArm"), ("Hand", "Wrist"), ("UpperLeg", "UpperLeg"),
                                             ("LowerLeg", "LowerLeg"), ("Foot", "Foot"), ("Toe", "Toe"))})
    NAMES.update({f"{f}{n}{_s}": f"{f}{n}{_s}" for f in FINGERS for n in (1, 2, 3)})
    for _f in FINGERS:
        for _n in (1, 2, 3):
            crowd.TO[f"{_f.lower()}_0{_n}_{_s.lower()}"] = {f"{_f}{_n}{_s}": 1}


def skeleton(file):
    """The joints by our bones' names (Blender axes), the arms lowered."""
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(ROOT, "web/public/models", file))
    new = [o for o in bpy.data.objects if o not in before]
    bpy.context.view_layer.update()
    rig = next(o for o in new if o.type == "ARMATURE")
    at = {b.name: rig.matrix_world @ b.head_local for b in rig.data.bones}
    for o in new:
        bpy.data.objects.remove(o, do_unlink=True)
    T = {ours: at[name].copy() for ours, name in NAMES.items()}
    for s, _, sg in SIDES:
        mid, turn = T["UpperArm" + s].copy(), Matrix.Rotation(math.radians(sg * ARMS_DOWN), 3, "Y")
        for b in ["LowerArm" + s, "Hand" + s] + [f"{f}{n}{s}" for f in FINGERS for n in (1, 2, 3)]:
            T[b] = mid + turn @ (T[b] - mid)
    return T


def frame(a, mid, first, last):
    """A hand's own axes: along it, across the knuckles, out of its back."""
    x = (mid - a).normalized()
    z = x.cross(first - last).normalized()
    return Matrix((x, z.cross(x), z)).transposed()


def hands(S, tips, T):
    """What `crowd.fit` leaves out: each hand turned as the skeleton's is, each finger's bones laid on its bones."""
    def more(X, size):
        for s, l, _ in SIDES:
            src = {f"{f}{n}": S[f"{f.lower()}_0{n}_{l}"] for f in FINGERS for n in (1, 2, 3)}
            s0, t0 = S["hand_" + l], T["Hand" + s]
            turn = frame(t0, T["Middle1" + s], T["Index1" + s], T["Pinky1" + s]) @ frame(s0, src["Middle1"], src["Index1"], src["Pinky1"]).transposed()
            # As long in the palm as the skeleton's hand is, which the guns are held with (at most an eighth more).
            big = size * min(1.125, max(1.0, (T["Middle1" + s] - t0).length / ((src["Middle1"] - s0).length * size)))
            hand = turn * big
            X["Hand" + s] = (hand, t0 - hand @ s0, turn)
            for f in FINGERS:
                q = turn
                at = None
                for n in (1, 2, 3):
                    a = src[f"{f}{n}"]
                    b = src[f"{f}{n + 1}"] if n < 3 else tips[f"{f.lower()}_03_{l}"]
                    if n < 3:
                        way = T[f"{f}{n + 1}{s}"] - T[f"{f}{n}{s}"]
                        q = (q @ (b - a)).rotation_difference(way).to_matrix() @ q
                    m = q * big
                    # The knuckle on its joint; the next bones where the one before ends, so a finger keeps a person's length.
                    to = T[f"{f}1{s}"].lerp(hand @ a + X["Hand" + s][1], 0.5) if n == 1 else at
                    X[f"{f}{n}{s}"] = (m, to - m @ a, q)
                    at = to + m @ (b - a)
    return more


def named(w):
    """Weights by the players' bones' names."""
    out = {}
    for b, x in w.items():
        out[NAMES[b]] = out.get(NAMES[b], 0) + x
    return out


def haired(hair, mesh, bones, where, share):
    """A mesh with that hair on it, as `crowd.write` takes them; `where`: its marks and joints (as `crowd.figures` has them)."""
    if hair not in hair_cuts.CUTS:
        return hair_cards.grow(hair, mesh, share)
    return hair_cuts.grow(hair, mesh, bones, where, share, MID_HAIR if share < 1 else None).packed()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--pack", default=os.path.join(HERE, ".bin", "mpfb_pack", "data"))
    ap.add_argument("--only", nargs="*")
    ap.add_argument("--out", default=os.path.join(ROOT, "web/public/models"))
    a = ap.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])
    pack = os.path.abspath(a.pack)
    bones = sorted(set(NAMES.values()))
    for look in a.only or LOOKS:
        bpy.ops.wm.read_factory_settings(use_empty=True)
        T = skeleton(SKELETON[look])
        got, S, tips = crowd.person(look, pack, bend=False)
        arm = S["lowerarm_l"] - S["upperarm_l"]
        print(f"  {look}: MPFB's arm {math.degrees(math.atan2(-arm.z, arm.x)):.0f} degrees down")
        print(f'  hand: {(T["Middle1L"] - T["HandL"]).length:.3f} m here, {(S["middle_01_l"] - S["hand_l"]).length:.3f} there')
        size = crowd.fit(got, S, tips, T, "player", hands(S, tips, T))
        alive = crowd.face_of(look, got, pack, size, "player")
        made = []
        for fine in (2, 0):  # near the eye; and for its lighter copy, whose shoes are simple from the start
            F = crowd.dress(look, copy.deepcopy(got), pack, T, fine, socks=fine == 2)
            if fine:
                alive.mouth_in(F)
                cloth_form.finish(F, T, crowd.sees(F), MORE[look])
                crowd.stays_under(F, T["Neck"].z)
            crowd.goes_along(F, T["Neck"].z)
            F.w = [named(w) for w in F.w]
            made.append(crowd.build(look, F))
        near, mid = made[0], crowd.lighter(made[1], look + "_mid", MID_TRIS)
        extras = dict(kind="player", bones=bones, armsDown=ARMS_DOWN, joints=crowd.limbs(T))
        where = dict(marks=crowd.marks(got["body"]), joints=[(T[b].x, T[b].z, -T[b].y) for b in ("Neck", "Head")])
        meshes = [(n, dict(extras, face=alive) if o is near else extras, *haired(LOOKS[look][5], crowd.arrays(o, crowd.shade(o, set()), bones), bones, where, share))
                  for o, n, share in ((near, look, 1.0), (mid, look + "_mid", 0.28))]
        path = os.path.join(a.out, f"everyday_{look}.glb")
        crowd.write(path, meshes)
        print(f"LOOK {look}: near {crowd.tris(near)}, mid {crowd.tris(mid)}, points {len(meshes[0][2][0])}, size {size:.3f}, tall {max(p.z for p in F.co):.3f}")
        print("WROTE %s %.0f KB" % (path, os.path.getsize(path) / 1024))


if __name__ == "__main__":
    main()
