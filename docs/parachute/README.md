# Parachute arrival

A drop from the sky: how you arrive on the map, and come back in some games. This page is about the parachute's
model and its clips, the figure under it, and [how the game uses them](#in-the-game).

![Beauty render](beauty.jpg)

## What is in it

| File | What it is |
|---|---|
| `web/public/models/parachute.glb` | The model: canopy, lines, risers, hand loops and pilot chute, rigged, six clips, LOD0 and LOD1. No figure, no harness |
| `tools/parachute/parachute.py` | The Blender generator: builds, rigs, animates, checks, exports, writes the manifest |
| `tools/parachute/renders.py` | The review renders (imported by the generator) |
| `docs/parachute/manifest.json` | Generated: exported node names and transforms, materials, clips, bounds, budgets |
| `web/src/world/bodyPose.ts` | A pose as the angles of a figure's joints, what each joint allows, and laying one on a figure |
| `web/src/world/skydive.ts` | How the body moves, from the step out to the ground |
| `web/src/world/harness.ts` | The harness and pack, cut to the figure that wears them |
| `web/src/world/parachutes.ts` | Every drop you see, yours and the others': the figure, its harness and the model by it |
| `web/src/world/dropView.ts`, `dropFrame.ts` | The camera in your own drop |
| `web/shared/parachute.mjs` | The rules: speeds, heights and times, for the page and the server |
| `web/parachute-preview.html`, `web/src/dev/parachutePreview.ts` | The preview page (dev server only) |
| `tools/parachute/strips.mjs` | Film strips from the preview page |
| `docs/parachute/*.jpg`, `turntable.mp4` | Review images |

Everything is our own work, made for Brieltje, with no brand marks, so it needs no credits.

## Design

A soft rectangular ram-air canopy of nine inflated cells, cream with every other cell in the player's
colour. Cascaded suspension lines, two risers per side, a hand loop on each back riser in the player's
colour, and a small striped pilot chute. The harness and the pack are not in the model: they are cut to each
figure in the game ([The figure](#the-figure)).

| Measure | Value |
|---|---|
| Span, flat / seen from below | 6.00 m / 5.70 m |
| Tips lower than the centre | 0.81 m |
| Chord, centre / tip | 2.45 m / 0.77 m |
| Thickness | 0.42 m, 17 % of the chord |
| Canopy pivot over the foot origin | 5.50 m |
| Riser length | 0.50 m |
| Trim | 7° nose down |

Three colourings were rendered from below and from above (`variants.jpg`): A, a centre band with slate
tips; B, alternate cells; C, coloured tips with a slate centre. B was chosen. Its five coloured cells
include both tips, so the player's colour reads from the ground, from above and from behind at any
bank angle, and it needs no third fabric colour.

![Variants](variants.jpg)

## Reproduce

Blender 5.3, from the repository root. The generator needs only Blender's own Python and numpy.

```
blender -b -P tools/parachute/parachute.py --
```

That writes `web/public/models/parachute.glb` and `docs/parachute/manifest.json` (about 5 s).
Options:

```
blender -b -P tools/parachute/parachute.py -- --blend <file.blend>              # also an editable .blend (about 0.6 MB)
blender -b -P tools/parachute/parachute.py -- --renders <dir> --samples 96 --turntable
blender -b -P tools/parachute/parachute.py -- --variants <dir>                  # the three colourings only
```

`--out` and `--manifest` change the paths, and `--variant A|B|C` the colouring (B).
The editable `.blend` is not committed: the command above makes the same file.

Renders: Cycles on the graphics chip, ACES 1.3 view like the game, 96 samples for the beauty shot, 32 for the
views, 24 for the contact sheet and the LODs, 16 for the turntable, OpenImageDenoise on. Tiles are put together
with ffmpeg. They show the parachute alone; the figure under it is in the strips and in the game.

## Conventions

- Metres. glTF Y up. **Forward is -Z**, right is +X: the same as the game's figures (`Body` in
  `net/swat.ts`), so the parachute goes on the same spot as `Body.root` without a turn.
- `ParachuteRoot` is the **foot origin**: where the feet of whoever hangs under it would stand. The game hangs
  the model by the shoulders of the figure: it leans and tips round those.
- Unit scale everywhere. `ParachuteRoot` and `Parachute_Rig` are identity transforms. The exporter
  turns the `Root` joint -90° about X; joint transforms below it are in Blender's axes. Use world
  positions (`getWorldPosition`) rather than reading joint transforms by hand.
- three.js keeps underscores in names, so `getObjectByName('Toggle_L')` works. It drops dots, which is
  why no name here has one.
- Two skinned meshes share one skeleton: `Parachute_LOD0` and `Parachute_LOD1`. Show one of them.
  GLTFLoader loads each as a group of one skinned mesh per material.
- Clone with `SkeletonUtils.clone`, as the game does for figures: each copy gets its own bones and
  animation state, geometry and materials stay shared.
- A skinned mesh is culled by its rest pose unless told otherwise. Set its bounding sphere from the
  clips' reach (below), as `swat.ts` does for figures.

## Nodes

Rest positions in `ParachuteRoot`'s space (glTF axes, m). The manifest has every exported joint's own
translation, rotation and scale and its index.

| Node | Rest position | Use |
|---|---|---|
| `ParachuteRoot` | 0, 0, 0 | The foot origin. Place and turn this. |
| `Canopy` | 0, 5.50, 0.15 | The canopy's pivot |
| `RiserFront_X`, `RiserRear_X` | -0.112 (L) or 0.112 (R), 1.36, -0.16 | Where the risers leave the harness. The game moves them to the rings on its shoulders |
| `Toggle_L` / `Toggle_R` | -0.215 (L) or 0.215 (R), 1.62, -0.075 | The hand loops, stowed on the back risers. The game moves them into the hands |
| `Drogue` | 0, 5.66, 1.72 | The pilot chute, behind the canopy. The game has it in the right hand until it is thrown |
| `Cell_0..8`, `Brake_L`, `Brake_R` | | Inside the rig: the cells left to right, the trailing edges |

## Materials

Three opaque glTF PBR materials, single-sided, vertex colours, no textures. Roughness 0.82, metallic 0.

| Material | What | Emissive |
|---|---|---|
| `Parachute_Canopy` | The canopy's cream cells | cream × 0.28 |
| `Parachute_Accent` | Coloured cells, hand loops, and in the game the flaps of the pack | **the player's colour × 0.28** |
| `Parachute_Gear` | Lines, risers, cell mouths, and in the game the harness and the pack (a copy that the night darkens less) | none |

**The player's colour:** clone `Parachute_Accent` once per colour, set `color` to the player's colour
and `emissive` to the same colour times 0.28. Its vertex colours are white, so nothing else tints it.

The faint emissive stands in for light coming through the fabric. Without it the underside, which the
jumper sees when looking up, is lit only by the hemisphere light's ground colour and looks muddy.
It is a constant (no textures, no extra pass) and far below the half-float limit.

## Clips

All six are whole poses (not additive), in place: `Root` never moves, and travel and descent belong to
the game. Keys at 15 a second.

| Clip | Length | Loop | Starts from | Ends in |
|---|---|---|---|---|
| `Deploy` | 1.8 s | once, clamp | packed (everything at the pack's place) | exactly `Glide_Idle` at 0 s |
| `Glide_Idle` | 3.0 s | repeat | | the same pose (seam 0 mm) |
| `Glide_Left` | 3.0 s | repeat | | the same pose (seam 0 mm) |
| `Glide_Right` | 3.0 s | repeat | | the same pose (seam 0 mm) |
| `Flare` | 0.8 s | once, clamp | `Glide_Idle` at 0 s | both back corners pulled down, the canopy pitched up |
| `Land_Collapse` | 2.4 s | once, clamp | `Flare`'s end | the canopy flat on the ground, its lines slack |

- **Deploy:** the pilot chute goes out (0.2 s), the bag after it (0.35 s), the lines stretch (0.5 s), the canopy
  spreads (0.75 s), inflates with a surge (1.05 s) and settles; the pilot chute falls shut then, as one with a
  kill line does, and trails behind as a rag. The game plays its beginning more slowly, so the
  arm has time to reach the handle and to throw: `unpacked` in `skydive.ts`, level with the clip again at 1.05 s.
- **Steering:** play the three glide clips together at one time, weighted by the steering input
  s from -1 (left) to 1 (right): `Glide_Idle` 1 - |s|, `Glide_Left` max(0, -s), `Glide_Right`
  max(0, s). They move in step, so any blend is a clean pose. Full left: the left back corner down. The bank of
  the whole is the game's (`skydive.ts`: up to 22 degrees).
- **Transitions:** Deploy's end is Glide_Idle's start; the game crosses over in 0.45 s anyway. Glide to Flare:
  0.35 s. Flare to Land_Collapse: 0.3 s, at the touchdown.
- **Land_Collapse:** the canopy falls forward onto the ground, about 3 m in front of where the feet came down,
  and stays there. The game brings it down to a side, out of your way.

![Deployment to landing](contact_sheet.jpg)

## The figure

The figure is not hung on the parachute: it moves by itself, and the parachute goes by it (28 December 2026; before,
the model carried guides for the hands, knees and feet, and every figure took the same stiff poses).

- **A pose is the angles of the joints** (`bodyPose.ts`): 34 of them, as a doctor measures them. How far the arm is
  lifted and in which plane, the elbow, the turn of the forearm, the wrist, the hip's bend, spread and spin, the knee,
  the foot, the arch and twist of the back, the head. Each has the limits of a person's joint, and nothing goes past
  them. So one pose fits all four figures, tall or broad, in a sweater or in a combat vest.
- **The body moves on springs** (`skydive.ts`). What you ask for changes where each joint wants to be; the head goes
  first, then the shoulders, then the legs. The air pushes on all of them, with a gust now and then, and no two
  people move alike.

| Moment | The body |
|---|---|
| Out | Half turned, knees drawn up, tipping forward onto the wind in the first second |
| Hands off | The box: hips lowest, back arched, hands level with the head, knees bent, soles up |
| Forward | A track: arms back along the body, legs long, head low |
| Back | A slide back: arms ahead, legs drawn in |
| Left, right | The low shoulder's arm pressed down, the knee on that side too, the head already there |
| The view turned | The head looks there, the chest follows, the hips last |
| The dive key | Head down, arms along the body |
| Opening | The right hand to the handle at the bottom of the pack, the left arm ahead for balance, the throw. The lines pull the shoulders up, the legs swing through, a look up at the canopy, a hand in each loop |
| Canopy | Hanging from the shoulders, legs loose. The inside hand pulls down to turn, both to brake; the legs swing out of the turn |
| The last metres | Knees up a little, feet down, both hands to the hips at 3 m |
| Down | The knees take it, and the figure's own walk goes on from there |

- **The harness** (`harness.ts`) is cut to the figure that wears it, as a tailor would: its own clothes are measured
  once at rest, and the pack, the straps round shoulders, chest and thighs, the rings and the handle are laid a few
  millimetres off them, on the same bones. So the pack bends with the back. A fine one within 12 m on Medium and up
  (at most 9,000 triangles), a simple one further off and on Low (at most 1,600). Yours is cut behind the start
  screen; the others' one at a time, 120 ms apart.
- **The parachute by the figure** (`parachutes.ts`): the risers stand on the harness's rings, the loops are in the hands,
  the pilot chute leaves the hand that throws it and the canopy the pack that is worn. After the touchdown the canopy
  comes down beside you and the harness is shrugged off. Both lie there and sink away 3.7 to 4.6 s after the touchdown.

`skydive.test.mjs` flies whole drops on all four figures and measures the bones: no joint past its limits, no hand, foot
or head more than 20 cm on in a picture, the hands within 3 cm of their loops, the harness close to the cloth.

Hit boxes and collision are not part of this. The parachute is decoration: it has no hit boxes, and the
figure's own hit boxes stay where they were.

## Bounds and clearance

Everything the clips reach, in `ParachuteRoot`'s space (glTF axes), from every keyed frame of LOD0:

| Clip | min x, y, z | max x, y, z |
|---|---|---|
| `Deploy` | -2.94, 1.07, -1.66 | 3.04, 7.21, 2.07 |
| `Glide_Idle` | -2.95, 1.35, -1.15 | 2.95, 5.82, 1.96 |
| `Glide_Left` | -3.30, 1.35, -1.17 | 2.56, 5.80, 1.99 |
| `Glide_Right` | -2.55, 1.35, -1.16 | 3.30, 5.79, 1.99 |
| `Flare` | -2.86, 1.35, -1.08 | 2.95, 5.80, 2.76 |
| `Land_Collapse` | -2.86, 0.04, -4.10 | 2.95, 6.15, 2.71 |
| All | -3.30, 0.04, -4.10 | 3.30, 7.21, 2.76 |

The highest point is the pilot chute in the opening; the canopy itself stays under 5.78 m.

- **Overhead:** keep 6 m clear above the foot origin while gliding (5.82 m plus a margin).
- **Width:** 3.4 m to either side, and more with the game's own bank in a turn.
- **Landing:** the canopy comes down up to 4.1 m from the feet and lies 6 m wide. Near a wall it goes through it.
- **Lines and the head:** the generator measures the lines against a head (a 14 cm sphere) in every frame once the
  risers are out. The closest any line comes is 10 cm gliding straight and 7 cm in a full turn. Lines are tied to
  what they hang from, so they never come apart.

## Budgets, measured

| | Target | Measured |
|---|---|---|
| LOD0 triangles | about 6,000 | 4,366 |
| LOD1 triangles | about 1,500 | 642 |
| Draw calls per parachute | 2 to 4 | 3 (one per material), plus 3 for its shadow |
| GLB size | below 1.5 MB | 0.45 MB (449,812 bytes), 0.10 MB sent with brotli |
| Textures | at most 1024 px | none |
| Bones | | 20 |

The figure and its harness are extra: one draw for the figure, two for the harness (the gear, and what is in the
player's colour), each once more for a shadow.

What a drop draws of itself, measured in the game (28 December 2026, your own figure with everything it wears):

| | Low on a phone | Medium | High |
|---|---|---|---|
| Free fall | 3 draws, 16,226 triangles | 51 draws, 244,000 | 57 draws, 248,000 |
| Under the canopy | 6 draws, 10,058 triangles | 56 draws, 219,000 | 62 draws, 234,000 |

On Medium and up the figure itself is most of that: its near body is drawn again for the shadows and the other passes.

## The preview

```
cd web
npx vite --port 5274 --strictPort
```

Open `http://localhost:5274/parachute-preview.html`: a drop over some fields with the game's own figures, rules and
drop camera, without the rest of the game. WASD or the arrows steer, Space opens, C dives, a drag looks round, V
changes the camera, R starts again; buttons for the same, for sixteen at once and for the night. URL options:
`?look=<a look's code>`, `?n=16`, `?cam=drop|side|front|ground`, `?q=low|high`, `?up=<m>` (where it starts), `?hud=0`.

How it moves is judged from film strips, a picture every so many moments on an even clock:

```
node tools/parachute/strips.mjs --url=http://localhost:5274 --out=<folder> --scenes=neutral,open,land --who=woman,soldier --views=drop,side
```

The scenes, figures and sides are listed at the top of that file.

| | |
|---|---|
| ![From the opening to the toggles](strip_open.jpg) | ![The four figures in the same moments](strip_figures.jpg) |

More renders: `views.jpg` (front, side, rear and underside with a 1.8 m pole), `lods.jpg` (LOD0 and
LOD1 from 25 m), `turntable.mp4`.

## In the game

What the gameplay work built on these assets. The numbers are in `web/shared/parachute.mjs`, shared by
the page and the server.

A skydive you fly yourself (Yoshi, November 2026: "this is how I want the parachute thing to work", after
a battle-royale skydive): a free fall you steer, a canopy you open, a landing wherever you steer to, filmed
from behind. Our own version: no aircraft, the game's own figure and parachute.

| Moment | Alone | Together |
|---|---|---|
| First arrival at a start place (the church by default) | by parachute | by parachute: the server answers the start with a drop |
| Starting at the house (no start place) | by parachute, down the lane onto the house's start | by parachute: the page asks (`home`), the server decides |
| Respawn after a death (Action, Paintball) | by parachute (the outside places) | by parachute only onto a place outside; into a room on foot |
| `/parachute` in the chat | over where you stand | over where you stand, if the server agrees (below) |
| Zombies: the start, the return between waves, joining late | by parachute, inside the place's edge | by parachute, inside the place's edge |
| Zombies: a teammate's revive | on foot, where you fell | on foot, where you fell |
| Party games (hide and seek, tag, treasure, teams) | unchanged | unchanged |

- **The jump:** 170 m over the place's ground, no plane. Hands off, you fall straight down, the canopy
  opens by itself 45 m over the ground under you, and the glide takes you onto the place the server
  picked: the drop starts 39.2 m behind it (`DROP.reach`), facing it, or straight over it where that way in
  would leave the edge that holds (`dropFrom`: the game's, or a Zombies place's). 22 s hands off.
- **In a game of two teams** a return starts 90 m over the place and takes 14.4 s (`dropSize`, asked by the
  server and the page; the server's `respawn` says which with `low`). The fall under the open canopy is the
  same. Free play and `/parachute` keep the 170 m.
- **Zombies** (Yoshi: "Zombie starts/respawns also parachute!"): the start (everyone gathered into the
  place), the return between waves for those who were down, and a late join drop in too. Each drop starts
  over the place with its whole way in inside the place's edge (the ~48 m circle in Smetlede, kept inside
  the map; the party area at home), and the edge holds it however it is steered: the page's edge and the
  server's fence are that edge while the game runs (measured alone at the church, tracking straight out:
  never further than 47.7 m from the middle). The first wave comes 8 s after the start, so it can arrive
  while you are still in the air; nobody hurts you there. A teammate's revive stays on foot. `DROP.reach` and `DROP.time` are not typed in: `fly()`
  in `web/shared/parachute.mjs` flies the drop as the page does (`dropStep`) when the file loads, so the
  page, the server and the tests always agree.
- **The free fall:** lying flat you fall at 10.5 m/s, picking it up as a body does. Forward tracks: up to
  12 m/s ahead and 12 m/s down. Back brakes the track (2 m/s back at most). Left and right slide sideways
  at 6 m/s (diagonals no faster than 12). The mouse, the right stick or a drag turns you. The dive key
  (Ctrl or C, ○, the touch Dive button) puts your head down: 14.5 m/s down (the server allows 16).
  Speeds across follow the keys within about a second.
- **The canopy:** the jump key (Space, ✕, the touch Open button) opens it, from 1 s into the drop on;
  else it opens by itself at 45 m. It opens as the Deploy clip does (1.8 s), braking the fall from 0.55 s
  on, eased over 1.3 s: no jolt. Hands off it glides 5.5 m/s ahead and sinks 4.5 m/s. Forward: 7.5 ahead,
  5.8 down. Back brakes: 2.5 ahead, 3.2 down. Left and right turn at up to 1.2 rad/s, picked up and let go
  of gently. It flares by itself 3 m over the ground (1.5 ahead, 1.2 down).
- **How far:** tracking all the way reaches about 180 m (19 s); opening at once and gliding fast about
  215 m (30 s); sliding the whole free fall, about 80 m to the side. The slowest legal drop (opened at once,
  braked all the way) takes 52 s. You land wherever you steer to inside the game's edge; roofs and trees
  are ground, as on foot. No jumping, flying, crouching or shooting; the gun is put away.
- **Your camera** (`web/src/world/dropView.ts`, the sums in `dropFrame.ts`): the drop is filmed from behind and a
  little above your own figure, the map below. A drop that begins at once (a start, a respawn) is seen from outside
  from its first picture, from the side first and round behind you in 1.8 s; a jump leaves your eyes over 0.9 s. The
  camera looks at the point it turns round, so you stay in the middle: in the free fall your hips, 2.9 m away and up
  to 1.2 m more the faster you go; as the canopy opens it backs off to 5.15 m from a point 3.45 m over your feet, so the
  whole canopy shows (further on a narrow screen); near the ground it comes down and closer. It stays 0.9 m over the
  ground under it and in front of walls. It turns with you; looking up and down swings it round you. Until you look
  yourself it eases down at the ground in the free fall and ahead under the canopy. After the touchdown it goes back
  into your eyes in 0.6 s, or stays on the figure until it stands, if you play from behind.
  The crosshair goes and the hints go low on the screen, clear of your figure.
- **Your figure** is the one the others see, in your colour, moving as theirs do: made at your first drop
  (`Avatars.figure`), with no hit boxes, and hidden whenever the camera is in your eyes. The harness, risers and
  loops hide then too: your own view stays free.
- **Your torch** at night sits on the chest strap, out before your hands (`dropView.lamp`): high up it lights
  nothing, in the last twenty metres it finds the ground where you come down.
- **The hints** say what to do with the keys of the way you play (keyboard as printed, AZERTY or QWERTY,
  the controller, touch): in the free fall the move keys, the dive key and the opening key; under the
  canopy the move keys. On touch the free fall shows Open in the corner and Dive beside it; under the
  canopy the stick alone.
- **The house's start:** the drop lands on the house's own start in the lane (`HOME_DROP`) hands off,
  coming down the lane from the west, facing east (the house on your left).
- **The server decides.** It starts every drop (`startDrop` in `web/server/game.mjs`): a start place, the
  house's start, a respawn, `/parachute`. The page can't start, lengthen or fake one: the flags it sends
  (`pc` in a drop, `po` with the canopy out) count only while the server has it dropping. Only then does
  the movement budget allow a skydive: across up to 15.6 m/s (`DROP.across` 12 times 1.3, the margin
  running has), down up to 16 m/s as ever, up next to nothing (0.6 m, refilling at 0.5 m/s: a roof's
  edge) once the first 1.2 s are over (older messages from the ground can still come then), and the
  ceiling is the one the drop started under (it starts over the 120 m flying ceiling). Outside a drop
  nothing changes. A drop ends when the page says it landed (not in the first 1.2 s), when the server
  sees the player on the bare ground under them for a second, when they don't come down 1.5 m/s on
  average over a 4 s stretch (`DROP.hoverMin`, `DROP.hoverMs`: the braked canopy sinks 3.2, so nobody
  hovers; checked on every state and every tick, so a page gone quiet ends it too), or after 68.7 s
  (`DROP.maxMs`: the slowest legal drop onto ground 25 m below the place, and 5 s to spare). The house's
  start (`homeDrop`) is taken once, with the start places, in the first 90 s, alive, on foot, and only
  while the server still has the player within 30 m of it.
- **`/parachute`:** the rule on, alive, on foot, outdoors, not in a drop, no game of the menu going on,
  not within 10 s of a hit, once a minute (`manualDrop`). It starts 170 m over where you stand, behind
  you facing your way, and you fly it from there.
- **Combat:** in a drop a player is calm, as on the school grounds (`calm`): they can't shoot and nobody
  hurts them, zombies and strongmen included. Landing gives the usual 2 s of protection.
- **The others** see two flags in the tick (`FLAG.chute`, bit 8, in a drop; `FLAG.open`, bit 9, the canopy
  out; both above the teleport counter, so an older page reads the rest as before) and draw the parachute
  on the figure in the player's colour (`web/src/world/parachutes.ts`). Their keys aren't sent: what they ask for is
  worked out from how they move and pick up speed (ahead, back, aside, diving, turning), and moves their body as your
  keys move yours. The canopy opens when the flag comes. Every change of clip is an eased cross-fade (Deploy to the
  glides 0.45 s, Flare 0.35 s, Land_Collapse 0.3 s), and the figure is handed back to its own animation within
  0.42 s after the touchdown. Someone first seen with the canopy out is drawn under it at once. Until the
  harness is off their gun is put away, and the figure doesn't blink for being protected.
- **The model** is fetched after the world is in (0.10 MB), before anyone drops.
- **The admin's rule** "Players arrive by parachute" (on by default) turns it all off together.

| | |
|---|---|
| ![Two friends in the free fall](game_free_fall.jpg) | ![Under the canopy, filmed from behind](game_canopy.jpg) |
| ![Two friends over the football ground, each canopy in its player's colour](game_other_player.jpg) | |

## Licence

The parachute, its generator and the preview code are our own work under the project's licence
(CC BY-NC 4.0).
