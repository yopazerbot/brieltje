# Parachute arrival

A steerable parachute for arriving on the map by air: on the first arrival and on eligible respawns.
This folder holds the assets, their animation and an isolated preview, and since the gameplay work
(see [In the game](#in-the-game)) how the game uses them.

![Beauty render](beauty.jpg)

## What is in it

| File | What it is |
|---|---|
| `web/public/models/parachute.glb` | The runtime asset: canopy, lines, risers, toggles, harness and pack, rigged, six clips, LOD0 and LOD1 |
| `tools/parachute/parachute.py` | The Blender generator: builds, rigs, animates, checks, exports, writes the manifest |
| `tools/parachute/renders.py` | The review renders (imported by the generator) |
| `docs/parachute/manifest.json` | Generated: exported node names and transforms, materials, clips, bounds, budgets |
| `web/parachute-preview.html`, `web/src/dev/parachutePreview.ts` | The separate preview page (dev server only) |
| `web/src/world/parachutePilot.ts` | Pose adapter: the game's figure on the parachute's guides (the game and the preview) |
| `docs/parachute/*.jpg`, `turntable.mp4` | Review images |

`web/public/` is copied into the build, so the GLB ships with the game but nothing loads it yet
(0.13 MB over the wire if something does). The figure is not in the GLB. The preview uses the game's own player figure
(`player.glb`); the renders use `tools/assets/swat.glb` (Quaternius, CC0, in `docs/CREDITS.md`). Everything else is our own work, made for Brieltje, with no brand
marks, so no new credits are needed.

## Design

A soft rectangular ram-air canopy of nine inflated cells, cream with every other cell in the player's
colour. Cascaded suspension lines, two risers per side, steering toggles in the player's colour, a
harness fitted to the players' figure, and a slate pack with a flap in the player's colour.

| Measure | Value |
|---|---|
| Span, flat / seen from below | 6.00 m / 5.70 m |
| Tips lower than the centre | 0.81 m |
| Chord, centre / tip | 2.45 m / 0.77 m |
| Thickness | 0.42 m, 17 % of the chord |
| Canopy pivot over the foot origin | 5.50 m |
| Riser length | 0.48 m |
| Trim | 7° nose down |

Three colourings were rendered from below and from above (`variants.jpg`): A, a centre band with slate
tips; B, alternate cells; C, coloured tips with a slate centre. B was chosen. Its five coloured cells
include both tips, so the player's colour reads from the ground, from above and from behind at any
bank angle, and it needs no third fabric colour.

![Variants](variants.jpg)

## Reproduce

Blender 5.2.3 LTS, from the repository root. The generator needs only Blender's own Python and numpy.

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

`--out`, `--manifest` and `--avatar` change the paths, and `--variant A|B|C` the colouring (B).
The editable `.blend` is not committed: the command above makes the same file.

Renders: Cycles on the GPU (Metal here), ACES 1.3 view like the game, 96 samples for the beauty shot,
32 for the views, 24 for the contact sheet and the LODs, 16 for the turntable, OpenImageDenoise on.
Tiles are put together with ffmpeg. All renders with the turntable take about 4 minutes on an Apple M5 Pro.

## Conventions

- Metres. glTF Y up. **Forward is -Z**, right is +X: the same as the game's figures (`Body` in
  `net/swat.ts`), so the parachute goes on the same spot as `Body.root` without a turn.
- `ParachuteRoot` is the pilot's **foot origin**: where the feet stand. The game puts it at the
  player's feet. In flight the legs are bent, so the feet hang 0.2 to 0.4 m above it.
- Unit scale everywhere. `ParachuteRoot` and `Parachute_Rig` are identity transforms. The exporter
  turns the `Root` joint -90° about X; joint transforms below it are in Blender's axes. Use world
  positions (`getWorldPosition`) rather than reading joint transforms by hand.
- three.js keeps underscores in names, so `getObjectByName('Grip_L')` works. It drops dots, which is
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
| `Pilot` | 0, 0.858, -0.026 | The pelvis: attachment for the pilot and the harness. The figure's pelvis follows it. |
| `Grip_L` / `Grip_R` | -0.285 (L) or 0.285 (R), 1.485, -0.240 | Where the palms go: on the toggles while steering |
| `Toggle_L` / `Toggle_R` | as the grips at rest | The steering toggles |
| `Canopy` | 0, 5.50, 0.15 | The canopy's pivot |
| `RiserFront_X`, `RiserRear_X` | -0.135 (L) or 0.135 (R), 1.36, -0.167 | The connector links on the harness |
| `Thigh_X`, `Shin_X`, `Foot_X` | the figure's hip, knee and foot | Pose guides for the legs; the leg loops ride on the thighs |
| `Elbow_X` | out, back and down from the shoulder | Where the elbows point |
| `Pack`, `Cell_0..8`, `Brake_L`, `Brake_R` | | Inside the rig: the pack, the cells left to right, the trailing edges |

## Materials

Three opaque glTF PBR materials, single-sided, vertex colours, no textures. Roughness 0.82, metallic 0.

| Material | What | Emissive |
|---|---|---|
| `Parachute_Canopy` | The canopy's cream cells | cream × 0.28 |
| `Parachute_Accent` | Coloured cells, toggles, pack flap | **the player's colour × 0.28** |
| `Parachute_Gear` | Lines, risers, harness, pack, cell mouths | none |

**The player's colour:** clone `Parachute_Accent` once per colour, set `color` to the player's colour
and `emissive` to the same colour times 0.28. Its vertex colours are white, so nothing else tints it.

The faint emissive stands in for light coming through the fabric. Without it the underside, which the
pilot sees when looking up, is lit only by the hemisphere light's ground colour and looks muddy.
It is a constant (no textures, no extra pass) and far below the half-float limit.

## Clips

All six are whole poses (not additive), in place: `Root` never moves, and travel and descent belong to
the game. Keys at 15 a second.

| Clip | Length | Loop | Starts from | Ends in |
|---|---|---|---|---|
| `Deploy` | 1.8 s | once, clamp | packed (everything in the pack, arms out) | exactly `Glide_Idle` at 0 s |
| `Glide_Idle` | 3.0 s | repeat | | the same pose (seam 0 mm) |
| `Glide_Left` | 3.0 s | repeat | | the same pose (seam 0 mm) |
| `Glide_Right` | 3.0 s | repeat | | the same pose (seam 0 mm) |
| `Flare` | 0.8 s | once, clamp | `Glide_Idle` at 0 s | both toggles down, canopy pitched up, legs ready |
| `Land_Collapse` | 2.4 s | once, clamp | `Flare`'s end | standing, all stowed (`Deploy` at 0 s, arms down) |

- **Deploy:** the pack opens, the bag goes out behind and up (0.4 s), the lines stretch and the canopy
  spreads (0.75 s), it inflates with a surge (1.05 s) and settles. The hands take the toggles at about
  1 s.
- **Steering:** play the three glide clips together at one time, weighted by the steering input
  s from -1 (left) to 1 (right): `Glide_Idle` 1 - |s|, `Glide_Left` max(0, -s), `Glide_Right`
  max(0, s). They move in step, so any blend is a clean pose. Full left: the left toggle 0.38 m
  down, the left trailing edge 38° down, the canopy banked 19° and the pilot leaning in.
- **Transitions:** Deploy's end is Glide_Idle's start; cross-fade over 0.2 s anyway. Glide to Flare:
  0.2 s. Flare to Land_Collapse: 0.12 s, on touchdown.
- **Land_Collapse:** the legs reach the ground with a short knee dip, the canopy falls forward onto the
  ground about 3 m in front of the pilot, then it is stowed over the head into the pack (a quick,
  stylised stow). Its lowest point stays 3 cm above the foot origin's ground.

![Deployment to landing](contact_sheet.jpg)

## The pilot

The game's figure keeps its own mesh and skeleton. The parachute carries **pose guides**, and a small
adapter poses the figure on them after the parachute's mixer has run. The preview's adapter is
`web/src/world/parachutePilot.ts`; the renders do the same in Blender (`renders.py`).

| Figure bone (three.js name) | Follows |
|---|---|
| `Body` (pelvis) | `Pilot`'s change from rest; the spine stays at rest above it |
| `UpperLegX`, `LowerLegX` | two-bone IK: the end of the lower leg reaches `Foot_X`, the knee bends towards `Shin_X` |
| `FootX` | `Foot_X`'s change from rest |
| `UpperArmX`, `LowerArmX` | two-bone IK: the wrist reaches 5 cm short of `Grip_X`, the elbow bends towards `Elbow_X` |
| fingers 1 to 3, thumb 1 to 2 | curled round the toggle |
| `Head` | shrunk to nothing for a first-person camera |

The adapter starts from the figure's bind pose (`skeleton.pose()`), not the pose its nodes load in.
It checks that the guides sit on the figure's joints at rest: the preview logs 0.0 mm.

No pilot clips for the figure's skeleton are included. They would only work for `swat.glb`'s bone
names, and the guides keep the parachute independent of the figure. Drop-in compatibility with another
skeleton is not claimed.

One finding while fitting: `net/swat.ts` scales the figure to 1.8 m measured in the pose the file's
nodes load in (1.820 m), not the bind pose (1.852 m), so in the bind pose a figure is 1.83 m tall and
its pelvis is at 0.858 m. The generator computes that scale the same way (0.98922) so the harness fits
the figure as the game draws it.

Hit boxes and collision are not part of this. The parachute is decoration: it has no hit boxes, and the
figure's own hit boxes are not touched by the adapter.

## Bounds and clearance

Everything the clips reach, in `ParachuteRoot`'s space (glTF axes), from every keyed frame of LOD0:

| Clip | min x, y, z | max x, y, z |
|---|---|---|
| `Deploy` | -3.05, 0.76, -1.66 | 2.95, 5.76, 1.57 |
| `Glide_Idle` | -2.95, 0.77, -1.15 | 2.95, 5.76, 1.47 |
| `Glide_Left` | -3.75, 0.77, -1.13 | 1.84, 5.84, 1.64 |
| `Glide_Right` | -1.84, 0.77, -1.12 | 3.74, 5.86, 1.64 |
| `Flare` | -2.86, 0.76, -1.08 | 2.95, 5.75, 2.38 |
| `Land_Collapse` | -2.86, 0.04, -3.99 | 2.95, 5.65, 2.33 |
| All | -3.75, 0.04, -3.99 | 3.74, 5.86, 2.38 |

The figure adds its own 1.8 m below and around `Pilot`. For later checks:

- **Overhead:** keep 6 m clear above the foot origin while gliding (5.86 m plus a margin).
- **Width:** 3.8 m to either side while turning; 3.0 m flying straight.
- **Landing:** the canopy comes down up to 4 m in front of the feet and 0.9 m to the sides of its
  glide footprint. A landing spot needs that patch free of walls, or the canopy goes through them.
- **Lines and the body:** the generator measures the lines against the head (a 14 cm sphere) and the
  chest (17 cm) in every frame once the risers are out. The closest any line comes is 10 cm from the
  head and 10 cm from the chest. Lines are tied to what they hang from, so they never come apart.

## Budgets, measured

| | Target | Measured |
|---|---|---|
| LOD0 triangles | about 6,000 | 5,658 |
| LOD1 triangles | about 1,500 | 1,064 |
| Draw calls per parachute | 2 to 4 | 3 (one per material), plus 3 for its shadow |
| GLB size | below 1.5 MB | 0.60 MB (597,460 bytes), 0.13 MB sent with brotli |
| Textures | at most 1024 px | none |
| Bones | | 31 |

The pilot figure is extra: one draw and one shadow draw, as in the game.

## Tests run

On an Apple M5 Pro (64 GB), macOS, in Chrome for Testing (Playwright's copy, headless, ANGLE on Metal),
against the Vite dev server. No render jobs ran during the timings.
Emulation is not a real phone or iPad: those were not tried.

- `npm run build` in `web/` passes (tsc, then Vite). The preview is not in the build.
- The GLB loads in three.js r186 with all six clips, both LODs and every guide node, and the adapter's
  rest check gives 0.0 mm.
- Loop seams of the three glide clips: 0 mm (measured on the skinned mesh in Blender).
- Touch emulation, 844 × 390 with five touch points, Low: holding Right steers (0.99), releasing goes
  back (0.03), tapping Flare flares, and the parachute lands and stows.
- Low (pixel ratio 0.55, 1024 shadow map) and High, one and sixteen parachutes, alternating in one
  session after a 4 s warm-up:

| View | Preset | 1 parachute | 16 parachutes |
|---|---|---|---|
| Third person, live (most of the 16 out of view) | Low | 0.3 ms CPU, 15 draws | 1.6 to 1.9 ms CPU, 19 draws |
| Ground camera, all 16 in view, frozen pose, no frame cap | Low | 1.27 ms a frame, 15 draws, 23k triangles | 1.69 to 1.72 ms, 89 draws, 175k triangles |
| Same | High | 1.28 to 1.31 ms | 1.69 to 1.78 ms |

  Sixteen parachutes with their figures cost about 0.1 ms of CPU each (mixer and the pilot's IK),
  and about 0.45 ms of frame time in view on this chip. A phone will be several times slower.
- SwiftShader (`--use-angle=swiftshader`), which turns half-float overflow into infinity as Apple's
  chips do: the preview renders normally, nothing turns black.

## The preview

```
cd web
npx vite --port 5274 --strictPort
```

Open `http://localhost:5274/parachute-preview.html`. Left and Right (hold), Flare, Reset; cameras
first person, third person and ground; x16 for sixteen parachutes; LOD auto, 0 or 1; Low or High.
Keys: A or Q and D or the arrows steer, Space flares, R resets, 1 to 3 pick a camera. Drag to look
round. URL options: `?cam=fp|tp|ground`, `?n=16`, `?q=low|high`, `?lod=auto|0|1`,
`?clip=<name>&t=<seconds>` (freeze every parachute), `?pitch=<radians>`, `?hud=0`.

The falling, gliding and steering there are a **visual prototype** for showing the animations: 70 m
start, 0.6 s packed, 8.5 m/s forward, 4.2 m/s down, a flare of its own at 3.2 m, flat ground. They are
not proposed flight rules.

| | |
|---|---|
| ![First person](browser_first_person.jpg) | ![Third person, turning left](browser_third_person_left.jpg) |
| ![Sixteen from the ground](browser_ground_16.jpg) | ![Phone, Low, touch](browser_phone_low.jpg) |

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
- **Your camera** (`web/src/world/dropView.ts`): the drop is filmed from behind and a little above your
  own figure, the map below. It leaves your eyes over 0.9 s at the start and comes back into them over
  0.6 s on landing. In the free fall it is 3.6 m behind your hips; as the canopy opens it backs off to
  7.5 m behind a point 3 m over your feet, so the canopy shows; near the ground it comes a little closer.
  It sits 17 % of its distance above the line it looks along, so your figure is a little below the
  middle, and stays 0.8 m over the ground under it. It turns with you; looking up and down swings it round
  you. Until you look yourself it eases down at the ground in the free fall and ahead under the canopy.
  The crosshair goes and the hints go low on the screen, clear of your figure. The knees give on touchdown
  (0.3 m, 0.45 s). One extra skinned figure: nothing else on the graphics chip.
- **Your figure** is the one the others see, in your colour, posed by the parachute as theirs are: made
  at your first drop (`Avatars.figure`), with no hit boxes, and hidden whenever the camera is in your eyes.
  The harness, grips and toggles hide then too.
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
  on the figure in the player's colour (`web/src/world/parachutes.ts`), posed by the adapter. In the free
  fall the figure lies face down in the box position (hands out level with the head, knees bent, feet
  up), leans into how it moves (head lower and arms back tracking, head first and arms in diving, banked
  sliding sideways: worked out from where it is drawn), and swings upright as the canopy pulls. The
  canopy opens when the flag comes. Under the canopy it swings a little round the canopy: out of a turn
  and back, and through once after the opening's surge. Every change of clip is an eased cross-fade
  (Deploy to the glides 0.45 s, Flare 0.35 s, Land_Collapse 0.3 s), Land_Collapse plays at 0.8 of its
  speed, the figure is handed back to its own animation over 0.7 s after landing, and the pack and harness
  shrink away in the last 0.3 s. Someone first seen with the canopy out is drawn under it at once. The
  figure doesn't blink while protected in a drop.
- **The model** is fetched after the world is in (0.13 MB), before anyone drops.
- **The admin's rule** "Players arrive by parachute" (on by default) turns it all off together.

| | |
|---|---|
| ![The free fall, filmed from behind](game_free_fall.jpg) | ![Under the canopy, filmed from behind](game_canopy.jpg) |
| ![Another player under a parachute, seen from the street](game_other_player.jpg) | |

How the assets were meant to map to an arrival, as handed over before the gameplay work:

- **First arrival:** place `ParachuteRoot` at the player's feet in the air, play `Deploy` at once (its
  first frame is the packed state) or hold that frame for a short free fall first.
- **Descent:** the game moves and turns `ParachuteRoot`; the glide clips blend by steering input.
- **Steering:** the same input that turns the player drives the three glide weights. The toggle that
  is pulled is the side the player turns to.
- **Landing:** start `Flare` a little before touchdown (the preview uses 3.2 m), then `Land_Collapse`
  on touchdown. Its end is the stowed state, so the parachute can be hidden then.
- **First-person view:** hide the figure's head as the adapter does, and let the player look up: the
  risers and the canopy's underside are above, the centre of the view stays clear.
- **LOD:** LOD1 from about 35 m on Medium and up, and from about 15 m on Low, where LOD0's thin lines
  break up on its coarse pixels.

Respawns that could use it:

- **Multiplayer, after a death:** the server picks the spot (`respawn()` in `web/server/game.mjs`),
  with 2 s of protection. A parachute arrival could start above that spot.
- **Zombies, a teammate's revive:** the player gets up where they fell (`up()` in
  `web/server/zombies.mjs`). That is not an arrival: no parachute.
- **Zombies, between waves:** players who were down come back at the house's outside spots when a
  wave is cleared (`revive()` and `gather()`). That is the eligible Zombies return: they could float
  down onto those spots during the break.
- **Zombies, joining late:** `join()` gathers a player who is outside the edge; also eligible.

## Decisions left for the gameplay work

As listed before the gameplay work; [In the game](#in-the-game) says what was chosen. Still open:
sounds (the wind in the free fall, the canopy opening), and whether roofs and trees should stay landing
places (the game's ground includes them, so a freely steered drop lands on one where you steer to). The
list as it was:

- Server-authoritative descent: who moves a falling player, the speeds the server accepts (today it
  caps vertical speed at 16 m/s and height at 120 m over the ground), and what the other players see.
- Where drops start and land, within the map edge, the party edge and the Zombies arena edges.
- Safe landing spots: roofs, trees, water and the canopy's 4 m landing patch.
- Spawn protection while in the air, and when it ends.
- Combat while airborne: whether a player under a canopy can shoot or be hit, and their hit boxes.
- Which respawns use it in Zombies (the between-wave return above), and that revives stay on the ground.
- Whether the first arrival replaces the portal arrival or adds to it, alone and together.
- Sounds, a key or button to open early, and what happens in a car, on a horse or while flying.

## Licence

The parachute, its generator and the preview code are our own work under the project's licence
(CC BY-NC 4.0). The renders use `tools/assets/swat.glb` by Quaternius (CC0), already credited.
