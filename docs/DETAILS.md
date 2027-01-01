# Details

The game in depth: every feature, the controls, hosting, how to rebuild the data from the sources, and the folder layout. The short version is in the [README](../README.md).

_Originally the project README:_

A browser-based, first-person walkthrough of our new house in Briel, built with Three.js. Phase 1 is a grey box: untextured walls, floors, stairs and windows at real scale.

## Run It

You need Node.js (installed) and Chrome or Edge.

```
cd web
npm install
npm run dev
```

Open **http://localhost:5173** in Chrome or Edge. Pick a nickname and choose **Keyboard + mouse** or **Controller**.

| Action | DualSense | Keyboard and mouse |
|---|---|---|
| Move | Left stick | W A S D (Z Q S D on AZERTY) |
| Look | Right stick | Mouse |
| Sprint | L3 (click the left stick) | Hold Shift |
| Jump | ✕ | Space |
| Fly up / down | Hold ✕ / ○ | Hold Space / Ctrl |
| Stop flying | Double-tap ✕ | Double-tap Space |
| Open or close a door | R2 or △ (△ in Action mode) | Click or E (E in Action mode) |
| Shoot / aim / reload (Action mode) | R2 / L2 / □ | Left click / right click / R |
| Switch weapon | D-pad up / down, L1 | 1 to 4, mouse wheel, Q (A on AZERTY) for the last one |
| Throw a grenade (Action mode) | R1 | G |
| Place a claymore (Zombies, once you carry one) | Hold R1 | Hold G |
| Plant a row of stakes (Zombies, blocks players on foot until it breaks) | Hold □ | Hold R |
| Set up a turret (Zombies, once you carry one; nothing else to use near you) | Hold △ | Hold E |
| Help a teammate up (Zombies) | Hold △ for 3 s next to them | Hold E for 3 s next to them |
| Crouch | Hold ○ | Hold Ctrl (C also works) |
| FPS counter (also in Settings) | Create | F |
| Map (the menu's first tab; again to play on) | Press the touchpad | M (or click the minimap; on a phone, tap it) |
| Minimap on / off | Settings | N, or Settings |
| Scoreboard (multiplayer) | Hold the touchpad | Hold Tab |
| Sound on / off | 🔊 in the menu | Shift+M, or 🔊 in the menu |
| Chat (alone: commands only) | Keyboard only | T or Enter |
| Portal: pick a place (on its pad) | D-pad up / down, △ | 1 to 7, or the mouse wheel and E |
| Menu (open and close) | Options (○ closes it too) | Esc |
| Menu tabs | L1 / R1 | ↑ / ↓ on the tab rail |

**Portals:** thirteen rings round the map (`web/shared/portals.mjs`): among them the main house, the church, the school, the Sparrenhof, the football ground, the jumping course and the track in the woods. Step onto a portal's glowing pad (or stop the car on it) and the list of places opens: its number on the number keys (a 1 waits a moment for a second digit: `web/src/ui/typedNumber.ts`), the wheel or D-pad and E or △, or a tap on a phone. You come out in front of the other portal, looking at the place; in the car the car comes along, with its passenger. The place you came from is marked "back". The minimap points to the nearest portal. In the chat, alone too, `/location` and a name takes you to a portal or a street: `/location church`, `/location Kapellenhoek` (also `/locatie`, `/tp`, `/ga naar`, and the short `/church`, `/kerk`, `/huis`). Capitals, accents, spaces and hyphens don't matter. The start of a name is enough when only one place starts that way. `/location` alone lists every place. Each of the 26 streets has a spot near the middle of its longest stretch, on the pavement or the road's edge (`tools/places.py`, `web/shared/places.json`); a car you drive comes along to its lane. Without a keyboard, the menu's Play tab lists the same places (a tap, or the D-pad and △). In multiplayer the admin can turn the portals and the chat travel off in the settings (Admin: house rules), and the admin can always travel from the chat.

At the start you choose **Explore** (just walking around), **Paintball** (paint guns, for everyone; the paint sticks where it lands) or **Action** (hands and guns: everyone starts with the pistol, the rifle, the shotgun and the sniper rifle; in Zombies with the pistol only). In multiplayer the admin can make Action child-friendly with a house rule. Walking speed is a slider on the start screen and in the menu (D-pad left/right on the controller).

The DualSense works over Bluetooth once it is paired with Windows. Chrome only reports a controller after you press one of its buttons while the page is open.

In team games, V calls teammates; it is listed in the keyboard Controls tab without a permanent HUD button. Touch players have a Come here button. It marks the sender's current game position for eight seconds, once every three seconds. Teammate markers show direction and distance. Holding a Zombies equipment action for 0.8 seconds places it, with a preview while held. Multiplayer previews use the server's placement rules, including inventory and the available space.

During a wave break, the top bar prompts reloading and preparation, counts rewards and highlights the final three seconds. Rewards within 45 metres have distance labels. Outdoors, runners approach from alternate sides while they have a clear route. Big zombies pause to pound planted pike rails.

Moving with a rifle adds 10 percent to its spread. Aiming a shotgun tightens its pellet spread by 25 percent. A scoped sniper is accurate while stationary and gains spread while moving.

**On foot.** Seen from behind, your figure takes 0.5 s to a jog and 0.6 s to a sprint, and stops from a sprint in 0.5 s (`ownStep` in `web/src/footMove.ts`; `OWN` has the numbers). Aiming or shooting, from your own eyes, on roofs, ropes and ladders and near a drop it is quicker: 0.2 s to a walk, 0.4 s to a sprint. A full sprint needs you to run within 45° of ahead, sideways and backwards go at 70 %; in the air you steer with a quarter of the control (`web/src/footMove.ts`). The view moves a little with steps, landings, turns and a crouch (`web/src/viewMotion.ts`); the setting "Camera movement" is Off, Subtle or Full, and Off also stills the shake of a blast.

**Aiming.** The crosshair's four ticks stand as far out as the next shot can land. They open when you move, jump or hold the trigger. Held rifle fire climbs for eight shots and then weaves left and right in a fixed pattern. Half of the climb comes back when you let go. Through a scope the reticle drifts with your breath and the shot follows it. Hold Shift (L3 on a controller) to hold your breath for about four seconds. The rifle has a red-dot sight. The sniper rifle's bullet flies at 380 m/s and falls: aim a little high far off, and ahead of someone running. Rifle and sniper bullets go through one hedge, wooden door or wire fence. A sniper's scope glints when it points at you. `tools/dev/scope.mjs` checks the aiming headless and saves pictures; `tools/dev/aim_mp.mjs` checks with two players what the others see.

**Gun surfaces.** `tools/weapons.py` bakes each gun's seams and hard edges into `weapons.glb`. `web/src/world/gunSurface.ts` turns that into darker seams, worn edges and a fine grain.

## Hosting (Railway)

The Railway project has two services: `briel-GTA` (builds from the `web` folder of `main` and runs `web/server.mjs`) and `Postgres` (accounts and the login log). Anyone with the URL can play as a guest, alone or with the others; opening a Zombies room needs an account. Search engines are asked not to index the site.

| Variable on `briel-GTA` | Value |
|---|---|
| `ADMIN_PASSWORD` | Your admin password (set it yourself in Railway). Username: `admin` |
| `PRIVATE_DATA_KEY` | 32 random bytes, base64; set by the merger with the Railway command line, never shown |
| `DATABASE_URL` | `${{Postgres.DATABASE_URL}}` (already set) |
| `RESEND_API_KEY` | The Resend key for the game night's and the accounts' mails (without it no mail goes, and nothing else changes) |
| `MAIL_FROM_ACCOUNT` | Optional: the sender of the account mails, default `Brieltje <account@brieltje.be>` (on the domain verified in Resend); `MAIL_FROM` is the game night's |
| `TRUST_CLOUDFLARE` | `1` (already set): log the real visitor IP behind Cloudflare, and only answer requests that came through Cloudflare (Railway also answers for the domain when someone connects to it directly) |

**Loading:** the build leaves a brotli copy next to the big files that compress well (the sky photo, the models, the scripts), and the server sends those to browsers that accept brotli. Only these static files are compressed: the API answers carry `no-transform` so Cloudflare leaves them alone too, and the WebSocket has compression off. Every file has an ETag, so a revisit only downloads what changed. The baked lighting is only downloaded once it is switched on. **Before play begins** (`web/src/startWarm.ts`, `loaded()` in `main.ts`): at every start the village, the villagers, the gardens' and the countryside's life, the leaf cards, the shot index and the map's village are in, and frames are drawn unseen behind the start screen (the landing spot four ways, then the drop's views) so no shader or texture is first used in play. The extra wait ends after 20 s (on a phone 60 s after the click) and the rest then goes on at 2 ms a frame; a start at a village place always waits for the village. Nothing of the world is heard before play (`sound.setWorld`). Measure a start with `node tools/dev/loadtime.mjs <url> [<url>] --spawn church|house --after 16 --slow 24` (production builds, alternated): it prints the click to play in its parts (the world, the rest, the warm-up) and every long frame of the first seconds.

**Logins:** the admin password counts wrong tries against the address (10 in 15 minutes; a whole IPv6 /64 counts as one address) and in all (20 in an hour). Players' accounts (`web/server/accounts.mjs`) count 20 wrong passwords per address and 10 per account in 15 minutes. A browser that logged in to that account before keeps a signed device cookie and can still log in while someone else is guessing. At most two password checks run at a time and 16 wait; more are answered "busy". The login log keeps 90 days and at most 20,000 entries, because it holds IP addresses. On the live site the cookies carry the `__Host-` prefix, so no other subdomain can set them.

**Multiplayer:** there is no fixed number of players. A fresh server has no limit (`maxPlayers` 0), and a saved 4, 16 or 32 from the old defaults is cleared once (`loadRules` in `web/server/game.mjs`). The admin can set a limit in the settings (Admin: players at once) or on the host screen, kept across restarts. Newcomers wait only when the server is near its limit or past 200 (`web/server/capacity.mjs`). On the start screen you choose **Alone** or **Together**. A guest joins Together with a name and the "I'm 13 or older" tick, chats, and can enter an open Zombies room and start its game; opening a room takes an account (since 22 Dec 2026; `create` in `web/server/rooms.mjs` refuses a guest). A host's mute also holds for a guest's browser, whatever name they come back with (`mutedBrowsers` in `web/server/host.mjs`, in memory only). Log in or make an account from the card that opens on "Log in" or "Make an account": a unique name, an email address and a password. **Account mails** (`web/server/accountMail.mjs`, through Resend): a welcome with a link to confirm the address, a link for a new password ("Forgot your password?" on the login card, by name or address; 1 hour, once), a word when the password or address changed, a goodbye on delete and a warning 30 days before an unused account goes. The links are `#reset=` and `#confirm=` in the address's fragment. Accounts' sessions last 30 days. A name that belongs to an account (the admin's too) can't be taken, nor a name another player joined with today (it stays theirs for 12 hours, or until they log out). Kicking a guest also keeps their browser and new browsers at their address out for the 10 minutes. The admin lists the accounts on brieltje.be/admin (Accounts: a new password shown once, off, on, delete); players change their password or delete their account in the menu's Together tab. **Zombies rooms** (`web/server/rooms.mjs`): an account or the admin opens one at a Zombies place, anyone joins it from the Together tab, and it runs as a game of its own: the open world never sees it. At most 4 rooms of 8. The board of best Zombies runs (accounts only) is in the Together tab's Scores. The admin can kick players (they are kept out for 10 minutes) and see the login log with IP addresses and Belgian time. **The admin panel** is a console with a sidebar of sections, status cards, a dialog before every destructive action and a toast for each result. The overview takes presets (today, 7, 14 and 30 days, this and last month or quarter, this year, all time) or a range of your own (`web/server/statsRange.mjs`). Daily numbers are kept forever. The different players of a day are an anonymous estimate beyond the login log's 90 days (`web/server/sketch.mjs`). The host page and the hall screen accept the panel's login. **Passkeys** (`web/server/adminPasskeys.mjs`): brieltje.be/admin, Security, Passkeys, adds one; the login card then offers "Log in with a passkey". Turning two-step login on removes passkeys added before it. **Two-step login** for the admin (`web/server/adminMfa.mjs`): brieltje.be/admin, Security, scan the QR code with an authenticator app and type one code; 8 recovery codes are shown once; then every admin login asks for the code after the password. Lost the phone and the codes: change `ADMIN_PASSWORD` in Railway, and the next start turns it off. **On a console:** "Log in with your phone" shows a QR code, a short code and a 2-digit number; the phone opens brieltje.be/pair, logs in to its account, types the number and says yes (`web/server/pairing.mjs`). "yoshi" and "admin" are reserved for the admin password. The admin page's tables sort by a click on a heading. Chat with T or Enter. Each page sends its position 20 times a second while it moves, and a few times a second standing still. The server sends every page what moved, 20 times a second, and the page draws the others about a tenth of a second in the past, between two positions (`web/shared/wire.mjs`, `web/src/net/track.ts`). They move at an even pace, stop where they stopped and jump through a portal instead of sliding across the map. The FPS line (F) shows the ping to the server; `?diag` also shows how far behind the others are drawn and the bytes a second. The admin page lists each player's ping.

**Phones and tablets:** the start screen advises a laptop or desktop, and offers **Touch screen**: a stick appears where your left thumb touches, drag on the right to look (also while holding Fire). The buttons follow what you do. Walking: Jump in the corner, Use (doors, the Tesla, the horses) above it, Down beside it, Run on the left. In Action mode: Fire in the corner with Aim, Jump, Use, Reload, Nade, next weapon (⇄) and Down round it. In a car: Brake and Use. ☰ (the menu) and full screen are icons top left; the sound is in the menu's header. In the Tesla the stick drives, brakes and steers. Hold the device sideways; the game asks for full screen where the browser allows it. An iPad with a trackpad counts as a tablet (`web/src/device.ts`). A phone on Low starts about 58 MB lighter than before 12 Dec, a PC about 150 MB: the grass, the nursery, the ambient occlusion and the edge smoothing load only when a preset shows them, and texture levels are freed after the upload.

**Menu (Esc, or Options):** opens and closes with the same key, on the tab you left it on. A header with your name and how you play, the sound (and full screen on a phone or tablet) and Resume. On the left a rail of tabs: Map, Play (the mode, walking speed, switching controls, and the house tools), Together (joining with the PIN, or who is online, your team, the scores and Leave), Settings (picture and sound, looking around, language and keyboard, a folded Advanced part), Controls (cards grouped by what you do, for the way you play) and Admin for the admin. The arrow keys move along the rail, L1 and R1 on the controller; on a phone the rail shows icons only. Under the page: the terms, privacy, credits, GitHub and the meetup sign-up. M opens the menu on the Map tab and M again goes back to the game. After closing it with Esc, click once to capture the mouse again (browsers want a click for that).

**Map (the menu's first tab):** the whole area, north up: drag, W A S D (Z Q S D) or the left stick to move it, the wheel, + and −, a pinch or R2/L2 to zoom, buttons for where you are and the whole map. A click (or tap) on a place gives its card with Directions; anywhere else sets a waypoint. With the controller ✕ sets one at the cross in the middle. The way along the roads shows on the minimap once you play on. No travelling from the map: the portals are for that. The world isn't drawn while the map shows.

**Settings (pause menu):** graphics, volume, the minimap (N) and the FPS counter (F), mouse sensitivity, controller look speed, field of view, invert look, controller vibration, the text size, the crosshair's colour and size, sprinting and aiming by pressing once instead of holding, language, keyboard layout and your own keys, remembered in the browser. Own keys (`web/src/ownKeys.ts`) always swap two keys, so every action keeps one; the tables here give the standard keys. The baked-lighting test is under Advanced.

**Sound:** other players' shots and footsteps come from where they are (3D sound, quieter with distance). Footsteps sound different on wood, tiles, stone, grass and metal. **Music** (`web/src/music.ts`, made in code, fetched at the first click): a theme on the start screen that fades when play begins, and music that follows a Zombies game for a player in the fight; none in a hidden tab, with Sound off, on the watch page or in the split screen's seats 2 to 4. Its own gain follows the master volume past the room's echo; the Music slider (0 is off) is in the settings. `node tools/dev/music.mjs [--out <folder>]` renders both offline, prints peak, loudness and silences, and writes WAVs to listen to.

**Goals alone (`web/src/world/goals.ts`, `routes.ts`, rules and places in `web/shared/goals.mjs`, `routes.json`):** timed routes; best times in the browser only (`briel.routes`), nothing to the server (playing together the server times them itself, `web/server/goals.mjs`); hidden during every game. `node tools/dev/goals.mjs --url http://localhost:<port>/` checks every spot and route in the real game (`--ride` also rides and drives). **The Zombies stall (`web/shared/stall.mjs`, `web/src/world/stall.ts`, `stallAim.ts`, `web/src/ui/stall.ts`, the server's `buy` in `web/server/zombies.mjs`):** coins per zombie and per wave, six things with prices that rise per purchase, a stall at each of the seven places, bought with Use within 2.5 m (the server allows 3.5 m from the position it holds for the player); tests in `web/shared/stall.test.mjs`, `web/server/zombie-stall.test.mjs`, `web/src/world/stallAim.test.mjs`. **The guns everyone holds (`web/shared/loadout.mjs`, the server's own rule in `web/server/game.mjs`):** all four outside Zombies, the pistol only in Zombies plus what the server recorded as found or given; a hit with a gun the server does not know the player to hold does not count. The reward kinds and their weights, the assault rifle among them, are in `web/shared/loot.mjs`. **The generated houses' parts (`web/src/world/houseStyle.ts`, `houseTrim.ts`, `housePlan.ts`, `houseIndex.ts`, `houseKeys.ts`):** chosen per house from its model coordinates, merged into the tiles' existing meshes; the shares are constants at the top of `houseStyle.ts`. Roofs fitted in pieces are joined, closed or turned by `roofPlan.ts` (rules and thresholds at its top, tests over the data and over the page's own sets: `node tools/dev/houseSets.mjs` dumps those), and `plots.ts` with `villagePlots.ts` lays front paths and drives as drawn-only ground covers. Frame time on a shared graphics chip: `node tools/dev/gpubench.mjs` (GPU timer queries). What fills a long frame at the start: `node tools/dev/loadtime.mjs <url> --trace <file>` and `node tools/dev/traceframes.mjs <file>`.

**Weapons (Action mode):** you start with the pistol. A rifle (automatic) lies in the carport and on the garden terrace, a sniper rifle on the 1st floor terrace. Walk over one to take it; it comes back after 20 seconds. You lose them when you die. Crouching steadies your aim; running and jumping make it worse. The sniper rifle is only accurate through the scope. Shots leave a hole that matches the surface (chipped brick, splintered wood, dented metal, cracked tiles), with dust, sparks or chips; spent casings fly out and tinkle on the floor. The gun lags a little when you turn, tilts when you step sideways, dips when you land and is carried low while you sprint.

**Other players** are animated SWAT characters (by Quaternius, CC0), each in their own colours, holding the gun they picked up with both hands (rifles in the shoulder). Their helmet is in their player colour, so you know who is who from afar. Their feet keep step with how fast they move. They look up and down with their aim. Standing, they turn their upper body first and then step round. They crouch, tuck their legs in a jump and sit in the saddle on a horse. A soft shadow lies under each. Two players on one spot are drawn a little apart, but nobody blocks a door. They flinch when your shot hits them.

**Old bungalow down the lane** (the private tools): built from private source files, at its real place about 190 m from the plot; walk-in with its code.

**Doors and glass:** the glass in doors (the sliding doors, the glass doors, the back door) breaks when shot, like the windows; "Repair windows" puts it back.

**Fittings:** the coffee machine, soundbar, toilet and the office chair are our own Blender models (`tools/coffee_machine.py`, `tools/soundbar.py`, `tools/toilet.py`, `tools/aeron.py`), made from published sizes and photos, so they need no licence.

**Bazooka (5):** the admin's weapon in multiplayer (anyone's when playing alone). The server decides the blast damage.

**Grenades (G, or R1):** everyone carries two; a thrown one is back after 15 seconds. A grenade bounces off walls, floors and doors, rolls to a stop and goes off after 3 seconds; a hard throw breaks a window. Walls and floors shield you from the blast. The thrower is spared, as with the bazooka. Sizes, fuse and damage are in `web/shared/grenade.json` (the server reads the same file).

**The Tesla (E, or Triangle):** a black Model Y on the driveway. Walk up to it and press E (Triangle) to get in; the camera moves behind the car. W/S or R2/L2 to drive, brake and reverse; A/D or the left stick to steer; Space or Cross for the handbrake (the rear slides); the mouse or right stick looks around and the view swings back behind the car as you drive. E (Triangle) again to get out by the driver's door. It stops against the house, hedges, fences, neighbours' walls, tree trunks and other players, and can't hurt anyone. In multiplayer one player drives it at a time, everyone sees it move (with the driver's name above it) and it stays where it was left; it is back on the driveway after a restart. The driver can't be shot, and can't shoot. Sizes and speeds are in `web/shared/car.json` (the server reads the same file). The model is built in Blender from the Model Y's published sizes and photos of it (`blender -b -P tools/model_y.py -- web/public/models/model-y.glb`), so it needs no licence. A second pass (30 Oct) added panel gaps, flush handles, proper mirrors, ten-spoke wheels with brake discs and calipers, and a cabin you can see through the tinted glass. At speed a blur disc fades over the wheels, so the spokes don't seem to stand still or turn backwards.

**The village's everyday cars:** every parked hatchback, estate and van can be got into (E, or Triangle) and driven, as the Teslas. One driving by too: step in front of it or catch it up to 25 km/h and press E. It brakes, you pull its driver out and get in, filmed from beside the car; the driver runs off unhurt. Only the village's own drivers, never a player. At most 24 are out at once, and one left alone goes back when nobody is near. Not in Zombies, Steal the flag, Attack and defend or a room of its own. The rules and sizes are in `web/shared/streetCars.mjs`, the server's part in `web/server/streetCars.mjs`, the scene in `web/src/world/carJack.ts`.

**From behind, on foot:** V (P in the team games), R3 or the phone's View button shows your own figure from over its right shoulder. The camera comes in for walls and when you aim (`web/src/footView.ts`, `web/src/world/footCam.ts`).

Both Tesla models, including spawned cars, now reach about **200 km/h**. They keep the same initial
acceleration, gain speed progressively and keep their braking and reverse limits. All four wheels roll
correctly; only the two front axles steer. The compact km/h display stays visible while driving or riding,
bottom right on desktop and below the map on touch. It shows reverse speed as a positive number and hides
on foot or in menus. The arrival announcement moves clear of it. The server reads the same top-speed
settings and applies its car allowance only to players actually seated in one.

Run `node web/src/world/car.test.mjs` for model and physics regressions. With a dev server running, use
`node tools/dev/car.mjs --url http://localhost:5295/ --port 9441 --swiftshader` for the real-model and HUD
check; add `--phone` for touch or `--out view.png` for a screenshot. The browser check uses Low, WebP and
disabled light bakes; its fixed speed readout is a UI fixture, separate from the driving tests.

**Admin switches (settings, multiplayer):** allow flying, whether players can spawn things with /name (off at first; the admin always can), and names above players (they show through walls). They are kept on the server across restarts.

**Windows and outside doors** of the three locked homes are described in the private tools' inputs (the private companion repository), not here.

**Baked light and wear on the building models:** the models of our own in `tools/bake/buildings.json` (church, school, town, Molenhoek, Kapellenhoek, the houses at home, the dormer house, the Sparrenhof, the hall "Veerleheem") draw light baked in Blender with the whole village round them, plus wear (`web/src/world/bakedLight.ts`; `?nobake` in the dev build leaves it out). After a model's own tool has run again, its bake no longer matches (the layout id) and it keeps real-time light until it is baked again:

1. `tools/.venv/Scripts/python.exe tools/bake/lightmap_uv.py` (the light layouts; `--dry` only prints the sizes).
2. On the dev server, opened with `?day=2027-04-13` (the bakes' sun stands at 48 degrees and the game's follows the date), once the village is in, run `tools/bake/export_scene.js` in the page: it downloads `bake_scene.glb` and `bake_info.json`.
3. `blender -b --python-exit-code 1 -P tools/bake/bake_buildings.py -- <folder with the two files> <work folder> 512` (about 4 minutes on the RTX 5070).
4. `tools/.venv/Scripts/python.exe tools/bake/encode_buildings.py <work folder> web/public/baked` (WebP and KTX2, full size and `half/` for phones).

**Compressed textures (KTX2):** every surface texture also exists as KTX2 (Basis Universal), which stays compressed on the graphics chip: `web/public/textures/ktx2/` for desktops, `ktx2/half/` for phones and tablets (`web/src/world/textureFiles.ts`; `?webp` forces the WebP files). After a texture tool has changed a texture: `tools/.venv/Scripts/python.exe tools/ktx2.py` and `tools/ktx2.py --half`. The encoder (basisu, built for WASI) is fetched into `tools/.bin/` on first use; the transcoder the page uses is in `web/public/basis/` (changed to run without eval, see the top of its script).

**Spawning things (/name in the chat):** type a thing's name to have it appear in front of you: furniture at real sizes (beds, wardrobes, sofas, tables, chairs, desks, bookcase, TV unit, rugs, washing machine, lamp, plants, children's furniture, garden sofa, Zwift bike, weight bench), a Tesla in one of five colours (it drives), a clown or a strongman. English or Dutch: /sofa or /zetel, /tesla red or /tesla rood, /bed 160, /krachtpatser. /spawn lists everything; /remove (or /weg) takes away what you look at. Alone you can always spawn, and it is kept in your browser. Together the admin can always; the others only when the admin turns it on in the settings (it is off at first). The server then checks every spawn: within 8 m of where it has you, inside the game's edge, at most 20 pieces, 2 Teslas and 2 characters each; each player takes away only their own, the admin anything. The furniture is kept in the database (at most 300 pieces; the admin can remove all or put the starting layout back). Furniture shows on the minimap. (The furniture planner, with its pick-up and turn, was taken out on 2 November 2026.)

**Surroundings:** the plot, the lane, the neighbouring houses (each part of a house with its own roof shape fitted to the laser scan: flat, gable either way, hip or lean-to, at its own eaves and ridge height; roofs in the colours of the aerial photo; houses built after the scan from the land registry and the photo; buildings under trees, where the scan saw only the crowns, at usual heights with a gable), the plot lines between gardens (open where a road, a field track, a footpath or a drive crosses them), the canopies and the trees come from Flemish open data (GRB, DHM Vlaanderen II and the most recent orthophoto, source: Digitaal Vlaanderen). To refresh them, see `tools/neighbours.py`. The data has no bricks, windows or hedges, so `tools/facades.py` makes those up in the style of the street, the same every run: brick colours per house, windows, doors and garage doors (the wall facing the road gets the front door), gable windows under high roofs, and a hedge, a green wire fence on concrete posts or nothing between gardens. The road has a concrete edge strip. Shadows of every house, hedge and tree on the ground are worked out once when the game loads; far away everything fades into the haze, with tree lines on the horizon.

**Cats:** four cats wander around the garden, the front lawn and the side path, meowing now and then. A cat that is hit runs off (no points) and is back after 15 seconds.

**Leaderboard:** the menu's Together tab shows all-time kills, deaths, headshots and round wins per account. Logins survive a redeploy.

**Fighting (multiplayer, Action mode):** everyone starts with 100 health. Three body hits or one headshot kill. You respawn after 3 seconds at a spawn point away from the others, protected for 2 seconds (until you shoot). A kill is worth 100 points, a headshot kill 150. The first to 10 kills wins the round; 8 seconds later the scores go back to zero. The admin can start a new round from the menu. Players in Explore mode can't be hurt. The server keeps the score and checks each reported hit (both players fighting and alive, fire rate, range).

**Zombies (party game):** everyone who fights (Action or Paintball) is one team round the main house and the bungalow. Alone, start it from the menu's Play tab; together, the admin starts it for everyone (Admin: party games). Both pick where (the last pick is kept): at home round the main house and the bungalow (starting at the bungalow is the same game from its side), or by a portal in Smetlede: the church square, Molenhoek, the middle of Molenhoek or its end. In Smetlede the game's edge is a circle of about 48 m round the place, kept inside the map, and the village's walls, hedges and fences are the zombies' walls. The church tower and roof walk stay open to zombies; the other village buildings stay shut. Not at the school, where nobody shoots. Everyone is gathered by the portal, facing it, and comes back there after a wave. The best wave is kept per place. The first wave comes after 8 seconds; the break after a beaten wave is 15 seconds plus a second for each wave beaten, 25 at most (`breakAfter` in `web/shared/zombies.mjs`), to restock at the stall. Alone the game follows the weather's own cycle; it no longer turns dark through its waves. Each wave is bigger, a little faster and a little tougher, and they never end; alone, your best wave is kept in the browser. The zombies come from every side, always out of sight, most of them 15 to 28 m away. A wave comes in pulses (`Horde.plan` in `web/shared/zombies.mjs`): a pulse brings 3 zombies and 0.7 more a player, from one to three sides a quarter turn apart; two or three pulses make a peak, then a rest until few are left standing; the big ones come after a rest with an escort. A zombie more than 12 m along the way from every player and in nobody's sight walks at least 1.8 m/s, so a group arrives together (`ZOMBIE.hurry`). `tools/dev/horde_sim.mjs` plays a horde with scripted players, faster than real time, and compares two versions of the rules. Past eight players each player adds as much horde as each of the first eight did (`ZOMBIE.crowd*`: the wave, the pulses, the most up at once, 45 at most; a big one's health). The laser rifle is not a starting gun here: a rare drop from wave 6 (`LOOT.laserFrom`) or the stall's seventh item. They go for the nearest player who fights, round walls, fences, hedges and parked cars, and swipe when they are next to you (a wind-up you can step away from), never through a wall or a floor. There are five, our own Blender models (`tools/zombies.py`): a thin one in a torn shirt, a teen in a red hoodie, an old mechanic in overalls, a farmer in wellies, and a big one in a white vest. From wave 3 some of them run: always the hoodie, nearly as fast as you, with half the health. Every fifth wave brings big ones, slow and tough, who pound the ground round them. Together the houses are open: the zombies follow you in, up the stairs and the outside stair onto the roof terrace, shove a shut door open after a moment, and climb through a pane that was shot out. Alone the houses stay shut. Whoever stands where no zombie can reach for 2 seconds is warned, and out of the wave 10 seconds later. Who is down waits for the end of the wave, unless a teammate holds Use next to them for 3 seconds: they get up with half their health. When every fighter is down at once, the game is over. A beaten zombie sometimes leaves a reward, which glows where it fell for 45 seconds: a bigger ammo pack (magazines half as big again for the rest of the game), a scope for the rifle and the pistol, or a claymore (carry two; hold the grenade key to place one in front of you; it goes off when a zombie walks into its arc and never hurts a player). A big one also leaves a bundle of wooden stakes: four rows, eight carried at most. Hold reload to plant a row across where you look, a long step ahead. It is up to 1.8 m wide, as far as the floor goes on (a doorway takes fewer stakes). A zombie in a row wades through at about a third of its pace, a big one at 60%. Every zombie that comes into a row wears it: its stakes tip over one by one, and after ten zombies (a big one counts as four) it bursts in splinters. The zombies don't walk round a row, so it works best in a gate, a doorway or on a stair. A big one leaves a turret as well: carry one, hold Use where there is nothing else to use, and it goes up a step in front of you (one up per player, eight in all). After a second it turns to the nearest zombie it can see within 16 m and shoots it, 12 health every 0.3 s, about a sixth of a rifle. Its hits don't make a zombie flinch, so it never holds one still. It keeps to its zombie unless another comes much nearer. Its eye goes from green to amber to blinking red as its 100 rounds run out, and then it is gone. It never hurts a player. A sniper bullet goes on through the first zombie to a second one behind it ("Double!" in the kill feed). The zombies groan more often and louder the closer they are, from where they stand. In multiplayer the server runs the horde (`web/server/zombies.mjs`, `web/shared/zombies.mjs`): a grid of the ground and the houses' floors, a distance field from the players that the zombies walk down, and every hit, swipe, pickup and help decided there.

**Admin: choose a Zombies wave:** during an active multiplayer Zombies game, open Admin → Party games. Enter a wave from 1 to 9999 and choose **Switch now** (or press Enter). It immediately replaces the current zombies and queued spawns at the selected difficulty, higher or lower, without the usual break. Choosing the same number restarts that wave. Downed teammates come back through the usual revive flow; living players keep their health, and everyone keeps equipment and earned kills. The game continues to the next wave normally once it is beaten. The bar marks the run as custom: it does not replace the normal best-wave record. Start a new Zombies game to play for records again. The picker is available only to the connected admin while the game is active.

**The police** (`web/shared/police.mjs`, `web/server/police.mjs`, `web/src/world/police.ts`, `web/src/ui/wanted.ts`): misdeeds in free play add heat, three levels, and a quiet spell clears it. WANTED shows beside the stars on the minimap, with a flash and a sound when a level rises, and a red and blue ring round the minimap while an officer sees you. Officers are server-run entries in the players' list (6 in the whole game). Their vest says POLICE on the front and the back, and one officer in three has a moustache. An arrested player puts both hands up in the cuffs. The stars go when the connection drops.

**A claimed hit** (`web/server/hitCheck.mjs`, `web/server/sightWorld.mjs`): the server weighs a `hit` against the walls, the aim, the gun's reach and its rate of fire, rewound over the shooter's lag. Hits on cars and helicopters get the rate limit only, with no wall check yet. A pane of glass breaks only for an armed player nearby, or by a blast the server set off.

**Seats and a dropped connection:** two players who press Use at one car at once both end up in it, and a refused seat is answered to the asker at once (`web/src/carSeat.ts`). A player more than 2.5 m under the ground is put back on top. While the connection is down, nothing the server decides happens on the page (`web/src/net/linkMode.ts`: alone, live or down).

**Endless Zombies and reconnecting:** there is no wave limit, including at wave 16. The game continues while at least one fighter is standing. If both connections drop, the server keeps the game for 15 seconds so the players can reconnect. If the connected teammate is down while a live fighter is reconnecting, the bar says it is waiting for that teammate rather than ending the game immediately. The grace is tied to the existing sign-in, includes the first armed-state message after reconnecting, and does not revive a downed player. Abandoned empty games are cleaned up after the grace. The match lives in server memory; restarting or redeploying the server still resets it.

**The game night's games** are started from the host page's programme: Steal the flag (compact or village field), the Zombies duel (warm-up or final), each with a look (paint, real, or the house rule). In Steal the flag each team has a helicopter and a bazooka rack at its base; teams are set on the host page only (players cannot switch), "Swap sides" there trades the bases mid-game, and "Guards for Steal the flag" puts 0 to 6 test guards at each base for one game. `/admin` opens with the game night control panel: buttons to every page of the night. The hall screen is `/admin/watch/` (H shows its keys). To see whether the server holds the evening: `node tools/dev/night_load.mjs --players 30 --minutes 3 --port 8611` after `npm run build` in `web/`; it starts its own throwaway server and plays the programme with simulated players. A restart of the server loses a running duel, so do not deploy during the night.

**After a team game** (Steal the flag, Attack and defend, the team deathmatch) there are 20 s of results before free play. The server chooses up to four awards from its own counts (`web/server/awards.mjs`: one a player, none for a count of zero, level counts to the losing side first, the last place to a side without one) and sends them with every player's own line in the final `mode` message (`results`). The game's page shows a compact panel (`web/src/ui/results.ts`); the watch page and the scoreboard show the hall's moment and play its stings (`web/public/admin/hall.js`, `hall.css`; the host's first click or key switches the sound on, S toggles it). Tonight's awards are kept in memory with the evening's board and shown on the scoreboard's Tonight view. In Steal the flag sudden death runs only while a flag is away; level with both flags home, the team that got the other flag furthest wins. A flag away 45 s puts a beacon over its carrier (`web/src/world/flags.ts`). In a team game every figure wears its team's look (`web/src/net/swat.ts`, `avatars.ts`). The host page lists players with a bad connection (`web/server/hostLink.mjs`, `GET /api/host?links=1`).

**A LAN night** (`lan/`): `lan\shortcut.cmd` puts the icon "Brieltje game server" on the desktop, and a double-click does the rest. It starts Docker Desktop when needed, brings a copy of the game of its own (`%LOCALAPPDATA%\brieltje-lan\game`) to the newest version on `main`, builds that version once, starts it with the dashboards and opens the host page. M in the first seconds shows the choices: stay on this version, one version back, the kept password. The launcher asks before it runs changed scripts from `lan/` (`lan/launch.ps1`). `lan/Start local game server.pdf` is the cheat sheet, `lan/test.ps1` the scripts' own test. The image stands on Node 24 on Alpine, pinned by digest: before a game night take the newest digest, as `lan/Dockerfile` says.

Without the icon: double-click `lan.cmd` (Docker Desktop must run). Players type **https://lan.brieltje.be**. It asks for tonight's admin password, builds and starts the game in Docker (`lan/compose.yaml`, `lan/Dockerfile`, data in the volume `brieltje-lan-data`), and starts Caddy on Windows in front of it (`lan/Caddyfile`). Caddy gets a Let's Encrypt certificate by the DNS challenge at Cloudflare and keeps it for 90 days in `%LOCALAPPDATA%\brieltje-lan\caddy`, so the venue needs no internet once it has one. The first start builds Caddy with its Cloudflare add-on in Docker (pinned versions in `lan/start.ps1`) and asks for a Cloudflare API token (My Profile > API Tokens > "Edit zone DNS", plus Zone / Zone / Read, only the brieltje.be zone), kept encrypted for that Windows account (DPAPI). Each start points the public `lan.brieltje.be` record at the laptop's address (DNS only, TTL 60), so devices that skip the local DNS still find it; the local DNS should answer that one name with the same address (a single record, not a whole zone; allow it past the router's rebinding protection). Caddy runs on Windows, not in Docker, because Docker Desktop shows the game one address for every player; the game's own port (18080) is open to the laptop only and it believes Caddy's X-Forwarded-For (`TRUST_PROXY=1`). Options: `-Address <ip>` (instead of the network it picks), `-Domain <name>`, `-NewToken`, `-Staging` (Let's Encrypt's test service), `-Http [-Port 8090]` (plain http on the laptop's address, still through Caddy), `-StopAfter <minutes>` (a test run). On any network (`lan/network.ps1`): it picks the players' network (a real adapter with a router, cable before Wi-Fi; Enter to accept when there are several), offers to fix the firewall (removes a rule that blocks Caddy, adds one that lets this Caddy in on private networks only) and, asked apart with a typed yes, to make a Public network Private, in one Windows prompt; refuses a port another program holds; uses the certificate it has without internet; offers plain http when it has none or Cloudflare refuses the token, only on a typed yes since passwords then cross the network unencrypted (without a person at the keyboard it stops), and checks what the local and the public DNS answer. While it runs it watches every 15 s: a new address moves the public record along, Caddy is started again if it stops. Without Docker: `npm run lan` in `web/` (`web/lan.mjs`). The host logs in on `/admin/`, then runs the evening from `/admin/host/` (`web/server/host.mjs`); the TV shows `/admin/scores/` with its Tonight view, or `/admin/watch/`: one player or up to four side by side, behind them or through their eyes (`web/src/watch.ts`, `web/src/ui/watchView.ts`; the server's watchers in `web/server/game.mjs`). No fixed number of players. Checks against a built server: `ADMIN_PASSWORD=... node tools/dev/host_ws_check.mjs --api http://localhost:<port>`, `ADMIN_PASSWORD=... node tools/dev/watch_ws_check.mjs --api http://localhost:<port>` and `node tools/dev/crowd.mjs --api http://localhost:<port> --n 31 --pid <server pid>` (an `https://localhost:<port>` address speaks wss; `NODE_EXTRA_CA_CERTS` for a test certificate). With `lan.cmd -Monitor` Prometheus and Grafana run beside the game (`lan/monitor/`): the dashboards are on `http://localhost:3030` on this computer only, with tonight's admin password (`/d/brieltje-game-night?kiosk` for a second monitor); the game's numbers (`web/server/metrics.mjs`) and Prometheus are reachable inside Docker's network only. This PC's own processor, memory and network come from `lan/pc.ps1`, through Caddy on 127.0.0.1:9182 (`lan/monitor/pc.caddy`), with nothing installed for it. On the host page: "Players at once" is any whole number from 2 up (32 until changed; tested comfortable to 60 on one PC), "Show addresses" lists each connected player's network address (off when the page opens), and the team deathmatch's entry has "Blue starts at" and "Red starts at" with a "Where I stand" button each. `lan.cmd` also starts from a PowerShell 7 window.

**Run the server locally:** `cd web`, `npm run build`, then start it with `ADMIN_PASSWORD` set and run `npm start`. Without `DATABASE_URL` it keeps users in `web/.data/` (not in git). During `npm run dev`, the login and multiplayer calls are forwarded to that server on port 8080.

## Rebuild the House Data

The square's grey paving follows the terrain grid and its diagonals in `world/houseMeshes.ts`. This keeps the thin layer of clinkers above the underlying lawn.

The village building models also carry their collision geometry. After changing a residential street footprint, rebuild it with `blender -b -P tools/molenhoek.py -- web/public/models/<street>.glb <street>`, using the same street identifier for both arguments.

For the school frontage, run `blender -b -P tools/school.py -- web/public/models/school.glb`. Its fences come from `data/smetlede.json`; after a change there run `tools/school_garden.py` first, which moves the blocks one walks into and the ground of the garden along. The bus shelter belongs to the square and rebuilds with `blender -b -P tools/town/town.py -- web/public/models/town.glb`. If the town builder reports a footprint mismatch after a village-data update, match the old polygon to its exact current outline before updating its index.

The village dormer house is a separate exterior. From the repository root, run `blender -b -P tools/dormer_house.py -- web/public/models/dormer_house.glb`. An optional second output path saves an editable Blender file.

The 3D blocks of the three locked homes are built by tools in the private companion repository (`yopazerbot/brieltje-private`, checked out at `private-src/`, git-ignored here). They write the public shell (`web/src/data/house_shell.json`, `molenhoek_end_shell.json`) and the private insides (`web/.private/`, sealed into `web/private/` by `tools/private_data.mjs`). To regenerate them:

```
tools/.venv/Scripts/python private-src/tools/<the private tool for the main house>.py   # see private-src/README.md
tools/.venv/Scripts/python private-src/tools/build_house.py
tools/.venv/Scripts/python private-src/tools/molenhoek_end_inside.py
node private-src/tools/private_extras.mjs
node tools/private_data.mjs seal
```

The page and the server run on the shell. A home's inside reaches a page only with the home's code (`POST /api/home/unlock`, then `GET /api/home/:id/inside`), see `web/src/world/insides.ts` and `web/server/insides.mjs`.

First time only, create the Python environment:

```
python -m venv tools/.venv
tools/.venv\Scripts\pip install -r tools/requirements.txt
```

Private source files are not in the repo; the tools that read them expect them in `source\` (git-ignored). Everything the game needs is already built into `web/src/data/` and `web/public/`.

### Rebuilding the eastward extension

The map follows roads, houses and alleys up to about 400 m geographically east of the original
ring and village. The game's axes are rotated: east is decreasing model x and z. The extension
keeps 55 m beside streets, 25 m beside footpaths and earth tracks, and gardens round their houses.
Only areas joined to the original map are built. It adds no crop fields; the existing field
detail stays in the original area. Relief supports the streets and buildings as elsewhere.

Install `tools/requirements.txt`, then run from the repository root (on Windows,
use `tools/.venv/Scripts/python` instead of `tools/.venv/bin/python`):

```
tools/.venv/bin/python tools/geodata.py           # first time only: the original open data
tools/.venv/bin/python tools/geodata.py --strip w # first time only: keep Molenhoek's western end
tools/.venv/bin/python tools/geodata.py --strip e # the additional 400 m by 2 km source strip
tools/.venv/bin/python tools/crops.py
tools/.venv/bin/python tools/neighbours.py
tools/.venv/bin/python tools/terrain.py
tools/.venv/bin/python tools/street.py
tools/.venv/bin/python private-src/tools/build_house.py
tools/.venv/bin/python tools/streets.py
tools/.venv/bin/python tools/roads.py
tools/.venv/bin/python tools/road_detail.py
tools/.venv/bin/python tools/bounds.py
tools/.venv/bin/python tools/places.py
```

The source downloads stay in the ignored `source/geo/` folder; commit the generated JSON
with the code so a fresh checkout can play the extension. The existing extracted house
data is enough: rebuilding the map does not need the private source files or Blender.

Then put right what the open data and the first fit get wrong. Each tool changes `web/src/data/village.json` and
`house_shell.json` in place and changes nothing when it is run again; most take `--dry` or `--look`. Leave one out and its fault is back
on the map: trees through roofs, open roofs, walls you walk through, torn terraces, fences before doors. In this order:

```
tools/.venv/bin/python tools/straighten_pavings.py  # the yards' sides along the walls
tools/.venv/bin/python tools/refit_roofs.py         # the roofs once more from the laser scan, wing by wing
tools/.venv/bin/python tools/flat_lids.py           # a lid on every flat roof
tools/.venv/bin/python tools/roof_colours.py        # one roof, one colour (needs BRIELTJE_GEO)
tools/.venv/bin/python tools/clear_trees.py         # no tree in a house, a swimming pool or on a road
node tools/trail_trees.mjs                          # no tree through the big ramp in the woods; also after trail_line.mjs
tools/.venv/bin/python tools/clear_poles.py         # no pole on a street; after road_detail.py
tools/.venv/bin/python tools/match_walls.py         # what stops you is the wall you see
tools/.venv/bin/python tools/tidy_yards.py          # the steps and points that straighten_pavings leaves
node tools/pasture_fences.mjs                       # the fences round the herds
node tools/tidy_fences.mjs                          # fences and hedges clear of doors, drives and swimming pools
node tools/drive_cars.mjs                           # the parked cars
node tools/ring_beside.mjs                          # last: the ring's copy of what changed
```

`npm test` in `web/` holds the result against each of them.

Only complete strips are stitched into the height rasters and orthophoto, by their geographic
position, with north at the top. Existing features win when a building or road crosses a download edge.
The eastern fields and tree budget are generated separately from the original area and
Molenhoek's band. `bounds.py` checks that every building, portal and spawn fits inside the
playable boundary; `places.py` chooses safe destinations on the expanded road network.

Run the strip and geographic direction checks with:

```
tools/.venv/bin/python -m unittest discover -s tools -p 'test_*.py'
```

### Southern homes and detailed house

The southern extension follows connecting streets and lanes to Oordegemkouter, with 80 additional
buildings and measured terrain. The pale-brick house's exterior and clipped front garden are a separate
Blender model, with shared garden collision for the browser and server. The house stays closed; unseen
side and rear details are interpretations. Use `/location Oordegemkouter` to reach the street.

The complete download and regeneration order is in [kouter-extension.md](kouter-extension.md). It adds
`geodata.py --strip w2` and `--strip s`. After `terrain.py` and before `build_house.py`, build the house:

```
blender -b -P tools/kouter_house.py -- web/public/models/kouter_house.glb data/kouter_house.json
```

The southern row activates only when all supporting strips are complete. Existing terrain heights stay
unchanged; no extra crop fields are generated. Check the Low preset and touch controls after rebuilding.

### Church roof access

The church's front doors open into the tower. An 84-step spiral stair hidden inside it reaches
the roof walk, 12.7 m above the church ground. The walk has three wider firing bays, low solid
cover and open upper rails. A steel rail follows the stair's exposed edge and guards the wider
upper landing. The belfry louvres on the exit face are removed so the doorway is clear. You can
walk up and back down without jumping or flying. It stays
open in solo play, multiplayer and Zombies at the church. Regular and big zombies use the same
stairs; standing above the route where they cannot reach still triggers the existing penalty.
This is a fictional maintenance route for the game, not a surveyed church interior.

`web/shared/church.json` holds the shared steps, rails, floor, cover and wall geometry. The browser,
server and zombie navigation use `web/shared/church.mjs` to place it on the church's ground.
The tower void cuts both brick and the visible slate roof, keeping the nave roof out of the stairs.
The church tests check the exported roof triangles as well as navigation.
The round zombie arena also clips its indoor grid, keeping its corners inside the boundary.
Rebuild the data and visible model from the repository root:

```
tools/.venv/bin/python tools/church_access.py
blender -b -P tools/church.py -- web/public/models/church.glb
```

Run the route, attack and zombie checks from `web/`:

```
node --test --test-isolation=none shared/church.test.mjs
```

## Street-house ground levels and outdoor finishes

`tools/building_ground.py` places ordinary house floors 5 cm above entrance terrain, rather than at the underground foot of a collision block. Explicit raised floors remain unchanged; shared-row threshold rules still run afterwards. Foundations sample the terrain along each wall. Regenerate with:

```
tools/.venv/Scripts/python.exe tools/molenhoek_survey.py
tools/.venv/Scripts/python.exe tools/molenhoek_end_survey.py
tools/.venv/Scripts/python.exe tools/kapellenhoek_survey.py
tools/.venv/Scripts/python.exe private-src/tools/molenhoek_end_inside.py
blender -b -t 2 -P tools/molenhoek.py -- web/public/models/molenhoek.glb molenhoek
blender -b -t 2 -P tools/molenhoek.py -- web/public/models/molenhoek_end1.glb molenhoek_end1
blender -b -t 2 -P tools/molenhoek.py -- web/public/models/molenhoek_end2.glb molenhoek_end2
blender -b -t 2 -P tools/molenhoek.py -- web/public/models/molenhoek_end3.glb molenhoek_end3
blender -b -t 2 -P tools/molenhoek.py -- web/public/models/kapellenhoek.glb kapellenhoek
```

Run `tools/.venv/Scripts/python.exe -m unittest discover -s tools -p 'test_*.py'` to check entrance levels and the terrain tools. Shared texture bump defaults live in `web/src/world/surfaceFinish.ts`; explicit material strengths override them. Road and paving margins reuse the path channel of the ground-shading bake at reduced strength, so no extra texture reads are added during play.

## Security regression checks

`server/constant-time-text.mjs` compares padded UTF-8 buffers using `timingSafeEqual`, then checks their original byte lengths. It replaces temporary SHA-256 text-comparison digests; the stored scrypt startup fingerprint and cookie formats are unchanged. `server/auth-security.test.mjs` checks login, tampered device signatures, restored sessions and rate limits with a random in-memory credential and store.

`src/world/network-state.test.mjs` exercises the actual state-update methods with prototype names and malformed indices, followed by normal valid updates. From `web/`, run:

```
node --test server/auth-security.test.mjs src/world/network-state.test.mjs
```

## Weather moods

The moods live in `web/shared/moods.mjs` (the list and the cycle, shared with the server), `web/src/world/weather.ts` (the look per mood and the blends), `rain.ts`, `streetLights.ts` and `mood.ts` (the state other modules read: `mood.night`, `mood.wet`, `mood.overcast`, 0 to 1, updated every frame). The overcast and night skies are fetched only when needed (`web/public/env/`). The server keeps the admin's choice and the cycle's seed and clock in memory (`mood`, `moodskip` and `moodspeed` messages, admin only, fixed values, rate limited; `node --test server/mood.test.mjs`). In the dev build, `briel.weatherAhead(seconds)` moves the cycle on and `briel.weatherState()` shows it. `tools/dev/shot.mjs --mood night` takes a picture in a mood.

The open-data houses' variety (`web/src/world/facadeLook.ts`) is a stable hash of each house's position. The rooms behind their windows are drawn in the glass shader (`windows.ts`): `setWindowDetail` follows the graphics preset (Low and phones get a flat back wall), `setWindowNight` follows `mood.night`.

The horizon is `web/src/world/horizon.ts`, the yards' weathering `yards.ts`, the woods' undergrowth `undergrowth.ts` (only near the eye).

The woods' undergrowth is our own Blender models (`tools/undergrowth.py` writes `web/public/models/undergrowth.glb`), near and far, laid out in stands and clearings by a density map per kind. The ponds' and ditches' shape is `web/src/world/bankShape.ts` (no three.js, so the walked floor, the water and the tests share it), drawn by `banks.ts`; the plants along them are `bankPlants.ts` and `bankPlantsPlan.ts` (`tools/bank_plants.py`). The game's edge is `web/shared/bounds.json`, made by `tools/bounds.py --fresh` from the area the world is built in.

The Brook Spirit, an old pollard willow that gets up: its place and every number are in `web/shared/brookSpirit.json`, the fight in `web/shared/brookSpirit.mjs` (the server steps it together, the page alone), and `web/server/brookSpirit.mjs` decides who fights it and checks every hit. On the page `web/src/world/brookSpirit.ts` ties it together: `spiritFight.ts` and `spiritFray.ts` run the fight, `spiritPose.ts` and `spiritLimbs.ts` move the body, `spiritModel.ts`, `spiritPaint.ts` and `spiritSkin.ts` draw it, `spiritFx.ts` and `spiritSign.ts` show its warnings in the ground, `spiritSound.ts` is its voice. The model: `tools/brook_spirit.py` with `spirit_body.py` and `spirit_wood.py`. Checks: `node tools/dev/spirit_shots.mjs --show`, `node tools/dev/spirit_mp.mjs --two` and the two socket checks `spirit_ws_check.mjs` and `spirit_launcher_ws_check.mjs`.

What a car breaks: one numbered list of garden hedges, light fences and young trees from the game's own data (`web/shared/smash.mjs`), the same on the page and the server. The driver's page opens the gap and sends `smash`; `web/server/carSmash.mjs` checks it (the driver, a known piece, the server's own car near it and fast enough, a rate limit), tells every page, gives a newcomer the list and mends pieces after 5 minutes with nobody near, 15 at most; `web/src/world/breakage.ts` draws the gap. A parked car's dent is found by the server in the driver's own states.

The laser rifle's pace is the server's (`web/server/laserGate.mjs`): it plays the gun's delay, heat, vent, cell and reload on its own clock, and a laser shot or hit that an honest page could not have sent is dropped.

Light in the air, High and Ultra on a computer (`web/src/volumeLight.ts`): low mist from the depth (an exponential height fog in one pass) and sun shafts at a quarter of the resolution, before the glow (`web/src/bloom.ts`). Its code is a chunk of its own: `web/src/volumeLightPass.ts` holds its place in the composer and imports it the first time High or Ultra asks, so Low and phones never fetch it. In the dev build `briel.three.volumeLight.enabled` switches it, for A/B runs with `tools/dev/abbench.mjs`.

A start's memory: a phone or tablet (a coarse pointer) on Auto starts on Low and never tries a higher preset (`autoTop` in `web/src/main.ts`); the village's tile sets merge one material at a time and free their pieces (`Tiles.addSetSoon` in `web/src/world/tiles.ts`); on phones the tiles' colours and the sky photos' copies leave the processor once uploaded. An iPhone's browser ends a page that holds too much, so measure a phone start after a feature that adds geometry, textures or targets. `node tools/dev/startmem.mjs --url http://localhost:<port>/ --phone --quality low --start church --json <file>` measures what a start holds (one warm-up run first; the weather is pinned to sunny), and `--compare <a.json> <b.json>` fails when the total grew by more than 40 MB.

The guns: each has a model file of its own (`web/public/models/gun-<gun>.glb`, the laser rifle `lasergun.glb`), built by its own Blender script (`tools/guns/<gun>.py`, `tools/lasergun.py`) with a light copy for other players' figures and pickups past 7 m (`tools/guns/farcopy.py`). `GUN_FILES` in `web/src/weapon.ts` names them; `weapons.glb` is the fallback only. `HIP` and `AIM` there place each gun from the hip and when aiming; the line of sight stays on the crosshair for any values.

The team games' start places: `web/server/teamStarts.mjs` spreads a team round a start on checked ground (free, reached without crossing a wall, clear of homes and water, facing out); the team deathmatch (`modes.mjs`, the host's choice of starts), Steal the flag (`flags.mjs`) and Attack and defend (`assault.mjs`) all use it. Checks with scripted players, each on a fresh local server: `tools/dev/gamenight_ws_check.mjs --players 12` (the evening, 78 checks) and `tools/dev/teams_ws_check.mjs` (72 checks).

## Vegetation and recent geometry repairs

Clipped roadside hedges have softer, tapering ends and a slightly uneven crown on Medium and up (from Codex). Phones keep the simple blocks and skip loading the desktop shape. The server's `ws` package is at 8.23.2, past a memory exhaustion flaw in its automatic pong replies.

Brieltje's public contact address is `yoshi@brieltje.be`, including both game translations and public-page mail links. The privacy regulator's complaint address is a separate third-party contact.

Shared tree shapes live in `web/src/world/vegetation.ts`: a connected canopy in full and simplified forms, and a tapered forked trunk. The existing instance batches, leaf texture, wind and seasonal shader are used. Near canopies have 980 triangles, far canopies 180 and the shared bark mesh 54. The separate lower-crown batch is gone. `surroundings.ts` places the trees and the smaller hedge clumps. Run `node --test src/world/vegetation.test.mjs` from `web/` to check seams, lighting normals and geometry budgets.

The detailed brick house's corrected plot is set by `CUBE_F`, `CUBE_T` and `CUBE_N` in `tools/molenhoek_end_survey.py`; its site work is confined to that plot. The misplaced model and its clearing overrides are removed. Regenerate the branch survey and `molenhoek_end2` and `molenhoek_end3` with the commands above.

The walk-in house's corner posts are generated by `corner_frame_parts()` in `private-src/tools/molenhoek_end_inside.py`, joining both adjacent frame end caps. Rerun that tool after changing the openings. `tools/test_house_location.py` checks the plot and restored old-site metadata.

## Feel: cars, ragdolls, guns and sound

- **Cars:** the body's springs are `web/src/world/carBody.ts`, the skid marks `skidMarks.ts`, the sounds `carSound.ts`; all computed on each page from the car's own movement, nothing on the wire. `node --test src/world/car.test.mjs` covers the springs.
- **From the driver's seat (V):** the cabin of the one car you sit in is a file of its own (`web/public/models/cabins/`), fetched as you get in, on a phone never. `blender -b -P tools/car_inside.py -- web/public/models/cabins - [hatch,estate,van,model-y,model-3]` makes them (about a minute each; a folder in place of `-` gets pictures from the seat). `web/src/world/carCockpit.ts` puts it in the car, `carInside.ts` draws it, `carScreens.ts` its dials and map, `carMirrors.ts` the pictures in its mirrors and `carRain.ts` the rain on its glass and the wipers. `node --test src/world/carInside.test.mjs` checks the files against the hands and the mirrors against the eye; `node tools/dev/carseat.mjs` takes the pictures.
- **Riding from your own eyes (V):** `web/src/world/riderEyes.ts` holds where the eyes are on the bikes, the quad and the horse, how calm the view is and how the bars tremble under it. The rider's figure sits back with longer arms for this view only (`Pose.arms` in `web/src/net/swat.ts`). `web/src/world/bikeLamp.ts` lays your own bike's light on the ground with the cars' own lights. The bars are made by `tools/bike.py` and `tools/quad.py`.
- **From the helicopter's seats:** a second model file, `web/public/models/helicopter_cabin.glb` (Medium and up), made by `tools/helicopter.py --cabin` (`docs/helicopter/README.md`). `web/src/world/heliCockpit.ts` hangs it in the machine you sit in, `heliScreens.ts` draws its screens and dials, `heliReadings.ts` works out what they say. `node tools/dev/helipeople.mjs` checks who sits in it, on a running dev server.
- **Ragdolls:** `web/src/world/ragdoll.ts` (no imports) with `node --test src/world/ragdoll.test.mjs`; `zombies.ts` starts one when a zombie is beaten (at most 8, 5 on phones and Low).
- **Guns and hands:** our own models from `blender -b -P tools/weapons.py -- web/public/models/weapons.glb` (a second argument writes small previews to a folder); `weapon.ts` moves the slide, pump, bolt and magazines.
- **Sound:** `web/src/world/acoustics.ts` picks the echo (outdoors, room, church, tower) from where the listener is; sounds that belong outside go through `sound.outside()` so they are muffled indoors. `daylight.ts` dims smoke, dust, butterflies and the parachute's glow with the mood's light.
- **Settings page:** `web/src/ui/settingsPage.ts`; a new setting is a row in the right `section.set-group` of `#page-settings` in `index.html` plus its key in `DEFAULTS` and `BOXES` in `src/settings.ts`.

## Life: bikes, football, villagers and water

- **Bikes:** `web/src/world/bike.ts` and `bikeSound.ts`, the sprint and the rider's effort in `bikeRider.ts`, the spots, speeds and strength in `web/shared/bike.json`, the model from `blender -b -P tools/bike.py -- web/public/models/bike.glb`. The server keeps who rides each bike (`bike` and `bell` messages) and allows a bike's speed only while it has the player riding (`node --test server/bike.test.mjs`); the least times of the timed routes come from the same numbers (`web/server/floors.mjs`). Checks: `node tools/dev/bike.mjs` (one page) and `ADMIN_PASSWORD=... node tools/dev/bike_ws_check.mjs --api http://localhost:<port>` (two players against a built server).
- **How a bike rides:** `bike.ts` has the frame's order; the parts are modules without a page, each with its own test. `bikeLean.ts` leans it into the bend and lets the path follow (how fast it tips, the sharpest bend at a speed). `bikeGround.ts` is one table: what each ground and rain or snow does to rolling, holding, braking and the back wheel's slide. `bikeWheels.ts` puts a city bike's two wheels on the ground one by one (a mountain bike has its springs, `mtb.ts`). `bikeWalls.ts` slides it along what it meets. `bikeBody.ts` moves the rider: pedals, knees, back and head. `bikeVoices.ts` says how loud the skid, the brakes, the chain and the wind are, `bikeSound.ts` makes them. Someone else's bike goes through the same parts, from how it moves on this page. The tests ride the real `bike.ts` on a plain field or on the track (`bikeTestBed.mjs`). After a change to the numbers: `node --test` on `src/world/bike*.test.mjs`, then `tools/dev/trail_ride.mjs --with bike`, `ramp_ride.mjs`, and with two players `track_mp.mjs` (plain, `--only ramp`, `--only sprint`), `bike_knock_mp.mjs`, `carhits_mp.mjs`.
- **Football:** the simulation is shared by the page and the server (`web/shared/ball.mjs`, `node --test shared/ball.test.mjs`); together the server owns the balls (`web/server/football.mjs`, `kickball` messages checked against its own ball and players, `node --test server/football.test.mjs`); the page side is `web/src/world/football.ts`.
- **Villagers:** `web/src/world/villagers.ts` draws them; who is out and where each one is follows from the clock shared with the server (`web/shared/villagers.mjs`), in every mode but Zombies. The server decides a hit (`web/server/game.mjs` villagersHit). Checks: `node --test server/villagers.test.mjs` and `node tools/dev/villagers_hit.mjs` (alone, and `--together` on a local server). The model is `blender -b -P tools/villagers.py -- web/public/models/villagers.glb`; their paths come from `tools/.venv/Scripts/python.exe tools/villager_paths.py` (writes `web/src/data/villagers.json`).
- **Water:** wading and swimming in `player.ts` with the depths from `world/water.ts`; splashes and rings in `world/splashes.ts`. On Medium and up the nearest pond or ditch mirrors what stands round it while the streets are dry (`mirrorPlane`; the picture is the puddles' own, `WetMirror` in `world/wetGround.ts`). One indoor/outdoor test for the page and the server is in `web/shared/parking.mjs`.
- **Start pictures:** `node tools/still/export_view.mjs <view> <dir> --url http://localhost:<port>/ --port <cdp port>`, then `blender -b -P tools/still/render_still.py -- <dir> <out.png> 2560 384 <exposure>` and `tools/.venv/Scripts/python.exe tools/still/encode_still.py <out.png> web/public/start <view>`. The views are in `tools/still/views.json`; night, dusk and rain come from the export's weather.
- **Tests:** `npm test` in `web/` runs them all, about two minutes. `shared/publicClean.test.mjs` is the privacy scan, with the words of `shared/publicWords.mjs`. `node tools/dev/store_pg.mjs` asks the live database's code the same questions as the file's (`server/store.test.mjs`), on a throwaway Postgres in Docker. `node tools/dev/server_types.mjs` runs the type checker over the server (`web/tsconfig.server.json`); what it is known to say without a fault stands in `tools/dev/server_types.txt`. `node tools/dev/before_push.mjs` does all of that and reads every commit about to go public; with `--install` git runs it at each push.

## Seasons, the playground, controllers and split screen

- **Seasons:** `web/src/world/season.ts` (Brussels dates; dev build: `briel.season.fake('2026-12-01')`, `fake(null)` for today), `sintmaarten.ts`, `sinterklaas.ts`, `christmas.ts`. Models: `blender -b -P tools/sinterklaas.py -- web/public/models/sinterklaas.glb` and with `--maarten` for `sintmaarten.glb`; the lights' places from `node tools/christmas_lights.mjs`.
- **Dusk and snow:** in `web/shared/moods.mjs`; snow on Auto only from December to February by the Belgian date (the server's together). `tools/dev/shot.mjs --mood dusk|snow`, and `ADMIN_PASSWORD=... node tools/dev/mood_ws_check.mjs --api http://localhost:<port>`.
- **Shadows and glow:** `web/src/world/sunShadow.ts` (on High and Ultra a shadow is sharp near what casts it and softer further from it, `CONTACT`; the sun's map follows the eye on Medium and up; a second, far map reaches 60 m on Medium, 100 m on High and 120 m on Ultra), `web/src/world/figureShadows.ts` (soft shadows under figures) and `web/src/bloom.ts`. Beyond the maps, and on Low and phones, shadows are drawn from pictures made on the CPU: `world/duskShade.ts` (the far ground at dusk), `world/wallDusk.ts` (the modelled buildings' walls), `world/wallSun.ts` (the generated houses' walls, from the ground bakes' heights), `world/shelterMap.ts` (what a roof keeps dry). The ground's shaders use all 16 texture slots: a new picture there shares a spare channel.
- **The play tower:** its sizes in `web/shared/playground.json`, written by `blender -b -P tools/school.py -- <scratch>/school.glb` (keep the committed `school.glb`); `web/src/world/playground.ts`, `node --test src/world/playground.test.mjs`.
- **Controllers:** `web/src/controls/padFamily.ts` decides PlayStation, Xbox-style or Nintendo-style from the pad's name; Settings > Button names overrides it. `?diag` lists each pad's full name.
- **Split screen:** `/splitscreen` (`web/splitscreen/index.html`, `web/src/splitscreen/`), each quarter a frame of the game as a seat (`web/src/seat.ts`). Seat N has its own session cookie (`__Host-briel_seatN`), chosen by the `X-Briel-Seat` header or the WebSocket subprotocol `briel-seat-N`; only the game page may be framed, by this origin only. `node --test server/seats.test.mjs`.

## December 2026: where the newer parts live

- **Things to do in the cafés and the Sparrenhof:** darts, pool, table football, drums, keys and the party. Pages: `web/src/toys/` (`play.ts` knows every table and board, `darts.ts`, `pool.ts`, `kicker.ts`, `party.ts`, `dance.ts`). The server runs each game (`web/server/toyTables.mjs`) with rules both sides share (`web/shared/darts.mjs`, `poolGame.mjs`, `kicker.mjs`, `party.mjs`). Alone at a board, one of the café's guests plays against you (`web/shared/regular.mjs`; the server throws for them). Places come from `tools/toy_seats.py` and the guests from `tools/cafe_people.py`; run both again when a café's rooms change. Check: `node tools/dev/games_mp.mjs` against a dev server.
- **The cafés' insides:** the one by the church is modelled by `tools/keet.py` and its modules (`keet_plan.py`, `keet_rooms.py`, `keet_fittings.py`, `keet_things.py`), its light baked with `tools/sparrenhof_inside.py -- <work> --cafe keet` and packed with `tools/sparrenhof_pack.py <work> --cafe keet`. The page: `web/src/world/keetLook.ts`, `cafeRooms.ts`.
- **Falls and hearts:** what a fall costs is in `web/shared/falls.mjs`; the server works it out from the places a page sends (`web/server/falls.mjs`). Hearts lie at the places in `web/shared/hearts.json` (`web/server/hearts.mjs`, `web/src/hearts.ts`). The landing roll is `web/src/net/landRoll.ts`.
- **Roofs and ropes:** `web/src/roofs/`, the ways in `web/shared/roofways.json`. Where zombies climb: `web/shared/lofts.json` and `climbs.json`. No test sees that a drawn roof has moved. After a change to a house, a shed or a fence at a Zombies place, run `node tools/roofwalk.mjs --url <dev build> --arenas house,church` (or the places that changed), then `node --test server/roofHorde.test.mjs` in `web/`.
- **Zombies:** the rock thrower (`web/shared/stones.mjs`, `web/src/world/hurler.ts`), the beach and hospital crews (`web/shared/crews.mjs`, `web/src/world/beach.ts`, `ward.ts`), and from Medium up the turret, the stakes, the rewards and the stall in `web/src/world/gear/`. Models: `tools/gear.py`, `gear_pack.py`, `zombie_items.py`, `market_stall.py`.
- **A game night:** the host page's work is in `web/server/host.mjs`; an evening survives a restart (`hostKeep.mjs`). Even teams: `evenTeams.mjs`. Zombies in rooms and the duel: `nightRooms.mjs`, `duel.mjs`. Where teams start: `teamStarts.mjs`. The part for 16 and older is four ticks (`part2.mjs`, `web/shared/hardcore.mjs`, `dryAwards.mjs`, `web/src/world/horror.ts`). Play a night with simulated players: `cd web && node ../tools/dev/match_sim.mjs --mode teams --players 30 --seeds 12`. Load a server: `node tools/dev/night_load.mjs`.
- **Names over heads:** `web/src/net/nameSight.ts` (an opponent's name only while you can see them) and `web/src/ui/markerStack.ts` (at most seven in Zombies).
- **The picture's sharpness on a PC** follows the time the graphics chip has left: `web/src/sharpness.ts`, `frameTest.ts`.
- **What isn't worked out for every picture:** `web/src/world/lessWalk.ts`, `hidden.ts`, `behindWalls.ts`, and for the players `web/src/net/quickBones.ts`, `poseTurns.ts`, `heardSteps.ts`. Anything new that moves by itself (an `InstancedMesh`, bones of its own) has to be known there. `node tools/dev/hidden_check.mjs` on Medium finds what goes missing.
- **Shaders before play:** `node tools/dev/late_shaders.mjs` lists every shader that is first made during play. A new thing that appears in play needs a stand-in in the start's warm-up. Run it once more with one part alone (`--parts ride`): a shader an earlier part of the tour made is not told.
- **The page's own shaders:** `node tools/dev/late_page.mjs` goes through the screens and vehicles and lists every shader the browser made in play for the page's own parts (text, boxes, glows). A new kind of effect in the page gets a sample in `web/src/ui/firstPaint.ts`. `BRIEL_BROWSER=<path to msedge.exe>` runs this and every other check in Edge, with an empty profile.
- **The horse:** `web/src/world/horseFine.ts`, `horseGait.ts`, `horseCoat.ts`, `horseHair.ts`, `horseTack.ts`; built by `tools/horse_fine.py` and its modules. Low keeps `tools/horse.py`'s.
- **The jumping course:** the fences, their order and the marks stand in `web/shared/jumping.json`. The server jumps every round along with the rider and gives the result (`web/server/jumping.mjs`); the page only shows it (`web/src/world/jumping.ts`, `jumpRing.ts`, `jumpRide.ts`). The leap itself is `horseLeap.ts`. The course's own horses, their bays and their colours stand in `web/shared/horses.json` (those with a `yaw`) and `web/src/world/jumpPlace.ts`; the server sends one that was left somewhere back (`web/server/horseRide.mjs`, the rule in `web/shared/horseCall.mjs`). After a change to a fence: `node tools/dev/jumping.mjs` against a running `npm run dev`.
- **The track in the woods:** its line comes out of `tools/trail_line.mjs` into `web/shared/trailLine.mjs`; the ground on it is `web/shared/trail.mjs`, the same on both sides. The quad and the mountain bike: `tools/quad.py`, `tools/mtb.py`, `web/src/world/quad.ts`, `mtb.ts`. `node tools/dev/trail_ride.mjs` rides it round.
- **The big ramp on that track:** its whole shape, its solid blocks and how its rails lead a bike are `web/shared/bigRamp.mjs`, for page and server; its lines come out of `tools/trail_line.mjs` too. The landing is ground (`trail.mjs`), the wood is a floor of its own (`groundAt` in `web/src/world/collision.ts`). Drawn in `web/src/world/bigRamp.ts`. After any change run `node tools/dev/ramp_ride.mjs`: it goes up, off and home in every way a player may. `track_mp.mjs --only ramp` does it with two players.
- **The village hall with its LAN party:** the inside is `tools/lan_hall_plan.py`, `lan_hall.py`, `lan_hall_rooms.py`, `lan_hall_things.py` and `lan_hall_screens.py`; its light is baked and packed as the cafés' (`--cafe lan_hall`). The outside is `tools/lan_hall_outside.py`, from the same plan, with its light baked as the other building models'. The lane to it runs between the school's long block (`tools/school_block.py`) and the chip shop. The page: `web/src/world/lanHall.ts`, `lanParty.ts`, `lanCrowd.ts`, `lanScreens.ts`, and the small game in `lanGame.ts`. The date on the big screen is `web/shared/gameNight.mjs`.
- **Help for beginners in team games:** `web/server/beginnerHelp.mjs`; the host switches it off with one tick.
- **A locked home:** the card for its code is `web/src/ui/homeCode.ts`, what a door says of itself `web/src/world/homeLocks.ts`. The server decides (`web/server/homes.mjs`, `homeGate.mjs`). Test it as a guest: the admin sees every home open.
- **A quick second start:** a browser keeps about 6 MB of finished shaders. `web/leanThree.ts` changes a few lines of three.js in the build, so that a start asks for less than that. In a new shader, a number that differs belongs in a uniform, not in the text. `node tools/dev/second_visit.mjs` starts three times in one browser and says how many shaders were made again.
- **Snow on the ground:** `web/src/world/snowBlanket.ts`, `snowPaths.ts` (cleared ways), `snowPrints.ts` (feet), `snowTracks.ts` (wheels).
- **Plants that give way:** `web/src/world/treadField.ts` is the map of who trod where (plain numbers, with a test), `tread.ts` hands it to the shaders, `treaders.ts` lets everyone near write in it, `treadSheen.ts` draws the trail over a lawn. A new plant's shader calls `treadPlant` (`tread.ts`). A new thing that walks or rolls belongs in `treaders.ts`.
- **Fields up close:** `web/src/world/fields.ts` draws every field flat, by crop and date. Round the eye `fieldGround.ts` lets the earth stand up in ridges and clods (squares of 4 m in three finenesses, worked out a few a picture), and `fieldPlants.ts` plants the stubs, grain and leeks in the same rows. `fieldToday()` makes the same sums as the shader: change both, the test compares them.
- **Swimming pools:** one shape for eye and foot (`web/src/world/poolShape.ts`); the water and all you see through it (`poolWater.ts`); the hole in the lawn and the kerb round it (`poolGround.ts`). They come from the `pool_water` plates in the data.
- **Loose things:** how they move is in `web/src/world/rigid.ts` and `looseProps.ts`, who pushes them in `looseMovers.ts`. The ten kinds of Medium and up stand where `loosePlaces.ts` says; its test keeps them out of doorways, starts, routes and lanes.
- **Hair and gear that swing:** the springs are `web/src/net/gearSway.ts`; `looseGear.ts` finds what hangs loose on a figure and moves it in the vertex shader. A new outfit gets its shares from its own mesh.
- **The furniture anyone can put down**, as Medium and up draw it: `tools/fine_furniture.py` (its head says the four steps: build, light in Blender, pack, look) with `fine_desk.py`, `fine_wall.py`, `fine_soft.py` and `fine_young.py` makes `web/public/models/furniture.bin`, drawn by `web/src/world/fineFurniture.ts`. Low and phones keep the plain shapes of `furnishing.ts`. The pictures on the desk's screen and in the big frame come from `node tools/fine_screens.mjs`. Its head also says how the exercise bike's film is made (`tools/dev/film/ride.json`); `web/src/world/fineScreens.ts` plays it.
- **Pictures and films:** `node tools/dev/stills.mjs` makes the start's, the menus' and the README's pictures again from a build (`tools/dev/stills.json` lists them). The films are in `tools/dev/film/`.

## Blender models in place of the data's boxes

- **Hand-made houses:** one script per package, `blender -b -P tools/village_houses_b<N>.py -- web/public/models [names]`, on the toolkit `tools/village_houses_kit.py`. Each model names the generated house it stands in for (`replaces`: its wall block's outline and the data roofs over it) and brings its own blocks for walking into. List it in `web/src/world/villageHouses.ts` in the commit that adds its file, then `node --test src/world/villageHouses.test.mjs` in `web/`. Before modelling, check the house is not already in a street model (`grep -l "<corner>" web/public/models/*.glb`) and not blurred in Street View at its owners' request.
- **Farm buildings:** `blender -b -P tools/farm_buildings.py -- web/public/models [fb_...]`, listed in `villageHouses.ts` too.
- **Cemetery:** `blender -b -P tools/cemetery.py -- web/public/models` (stands in for no house: `alone`; `fencesGone` hides the data's fence posts).
- **Streets and brick walls:** their textures come from `tools/textures.py --only <name>`, one name a run (`asphalt`, `road_concrete`, `street_pavers`, `nb_brick`), then `tools/ktx2.py --only <file names>` and the same with `--half`. `web/src/world/streetSurface.ts` wears the streets, `brickSurface.ts` lays the mortar (its 8 bricks by 28 courses must match the texture) and sets the joints 9 mm deep close by, `brickTone.ts` calms the walls' colours. A dev server takes `?nostreet` and `?nobrick` to compare.
- **Tree bark:** `tools/bark.py` fetches two CC0 scans (Poly Haven, checked by MD5, kept in `tools/.bin/bark/`) and writes `web/public/textures/bark/` (KTX2, and WebP for a chip without it), drawn by `web/src/world/leafCards.ts` on Medium and up.
- **Far tree lines:** `blender -b -P tools/far_trees.py -- web/public/textures [--cpu] [--size 256]`, drawn by `web/src/world/farLand.ts`.
- **Zombies stall and things:** `blender -b -P tools/market_stall.py -- <out.glb> [preview_dir]` and `tools/zombie_items.py` likewise (`world/stall.ts`, `world/rewardModels.ts`). Shared helpers in `tools/blender_kit.py`.

## Weapon timing

`web/src/world/shotRaycast.ts` builds spatial trees for static map meshes during village loading, yielding between meshes. Searches keep Three.js's exact triangle intersections and original face IDs, including current tile draw ranges. Vertex attributes are shared; the tree adds CPU bounds and triangle indices without extra draw calls. Animated, instanced, multi-material and custom-raycast meshes retain their own implementations. Run `node --test src/world/shotRaycast.test.mjs` in `web/` to compare hits, normals, texture coordinates, transforms and changing ranges.

**The parachute drop:** `web/src/world/skydive.ts` moves the skydiver: what the keys ask changes where each joint wants to be, the head first, the legs last (`bodyPose.ts`: 34 joints, each within a person's limits). `parachutes.ts` opens the canopy and lands them, the parachute by the body, for the other players' figures too. `harness.ts` cuts the harness and the pack to whoever wears it. `dropView.ts` and `dropFrame.ts` film it. All of it: `docs/parachute/README.md`; film strips of it on an even clock: `tools/parachute/strips.mjs`.

The players' figure has three meshes on one skeleton and one set of pictures: `<body>_hero.glb` (about 45,000 triangles, Medium and up, within 8 m), and in `<body>.glb` the near one (15,500) and the far one (4,700). `web/src/net/figureLook.ts` adds skin, cloth and visor detail on Medium and up. Build order: `tools/player.py`, `tools/player_rig.py`, `tools/player_maps.py`.

**How the players move.** `tools/player_rig.py` writes the movements into `player.glb` and `player_woman.glb`: `CAPTURED` there says which recording each is made from. To make only the movements again: `tools/.venv/Scripts/python tools/player_rig.py --from web/public/models/player_woman.glb --out <a folder>/player_woman.glb` (some five seconds; "woman" in the new file's name chooses a woman's recordings). It needs the recordings in `tools/.bin/` (git-ignored, see docs/CREDITS.md); a pack that is missing gives the written strides instead, so look at what it prints. The rest is done in the page by `web/src/net/swat.ts`, on top of those: the lean of setting off, braking and turning (`LEAN`), the foot that pushes off (`PUSH`), the braking step (`HALT`), knees before a jump and after a landing (`COIL`, `LAND`), feet that stay where they stand (`LOCK`), feet and hips that go on from where they are drawn when a stop is cut short or they jump on a stair (`ONWARD`, `net/onward.ts`), stairs (`net/stairs.ts`), hands on what they hold (`net/grip.ts`), and the small things someone does who stands about (`net/fidget.ts`).

Turning round at a run, setting off into one and stopping from one are recordings too, from Medium up. `tools/.venv/Scripts/python tools/moves.py` makes `web/public/models/moves.bin` of them in some three seconds (`tools/moves.py fetch` gets two of the four, `tools/recorded.py` the others). `net/moves.ts` says which one plays, how fast it goes, and where its feet stand; `swat.ts` lays it over the strides. On Low, far off and near a stair `net/pivot.ts` turns them round. How long somebody brakes before they turn is `OWN.round` in `web/src/footMove.ts`, and `net/moves.ts` goes by it. `tools/dev/figure_lab.mjs` plays your own figure (`you`) and another player's (`another`) in Node, on a floor or a stair, and gives where every limb is in each picture. After a change run `net/moves*.test.mjs`, which play what people do and thousands of moments at which they change their mind.

`web/src/net/strides.test.mjs` measures the strides as a movement lab does (pelvis, hips, hands, the braking foot), at 30, 60 and 144 pictures a second. After a change there also run `node tools/dev/falls_mp.mjs` and look at it from behind: that is how it is played.

A player or villager who goes down is moved by the solver in `web/src/world/ragdoll.ts`, as the zombies are: `web/src/net/limp.ts` wraps a player's figure, `web/src/world/limpCrowd.ts` writes a villager's pose into free rows of the bone picture. Where the push comes from is `blowBy` in `main.ts`.

The villagers close by and the zombies on Medium and up are MakeHuman people on the plain figures' skeletons. `blender -b -P tools/crowd.py -- --pack <the unpacked makehuman_system_assets_cc0>` (Blender 5.3 with the MPFB extension, about 3 minutes) makes `crowd.glb`; with `--horde` it makes `horde.glb`, with `--kit` the young footballers (`crowd_kit.glb`). `tools/crowd_maps.py` makes their shared pictures (`models/crowd/*.ktx2`, about 2 minutes, or `--only colour` and `--only normal` side by side). Run them again after `tools/villagers.py` or `tools/zombies.py` changes a skeleton. A new look is a line in `LOOKS` or `HORDE`.

Third-person hand posing lives in `web/src/net/grip.ts`, called after body animation in `swat.ts`. Each weapon defines wrist anchors in metres. Fingers use a sampled closed-hand shooting pose, wrists align with the gun's aiming frame, and placement is kept within both arms' reach. The corrections are restored before the next animation update so they never accumulate.

The frame advances the firing cooldown before checking the trigger. Held automatic fire retains at most 30 percent of the weapon's interval as timing credit, with at most one shot per frame. Releasing the trigger discards that credit. Extra spread is stored per weapon and decays while holstered; respawning clears it.

## Private data

The insides of the three locked homes live in the public repository as sealed files (`web/private/*.enc`). Only the production server can open them: its key is the Railway variable `PRIVATE_DATA_KEY`, not the admin password (see the DECISIONS row of 6 November 2026 and `web/server/privateCrypto.mjs` for the file format). Sealing needs no secret.

- Put the plain file in `web/.private/` (git-ignored), then `node tools/private_data.mjs seal` writes `web/private/<name>.enc` and updates `web/private/manifest.json`. Commit both. Unchanged files are skipped.
- After `PRIVATE_DATA_KEY` changes (the admin's Homes tab says "the insides can't be opened"), and after the first deploy: `node tools/private_data.mjs reseal --from https://brieltje.be`. It fetches the public key, stores it in `web/shared/private-key.json` and seals every file again. All plain files must be in `web/.private/`.
- `node tools/private_data.mjs status` shows what is sealed and whether the live key matches.
- On the server, `privateData.get(name)` returns a file's Buffer or null.

### Locking a new home

Every home that is in the game is private by default. For a new one:

1. Register it in `web/shared/homes.mjs` (`BANDS`: one ring for each floor and height range; its doors are found by their id prefix, and the inside's doors are registered from its pack). The registry is code, not admin data. `web/shared/homes.test.mjs` checks the ids.
2. Build its outside as a public shell and its inside as a private pack with the tools in the private repository (`private-src/`). The inside is written to `web/.private/`.
3. Seal it: `node tools/private_data.mjs seal`. Commit `web/private/<name>.enc` and `manifest.json`. Never commit the plain file. `web/shared/publicClean.test.mjs` fails on an inside in a public file.
4. After the deploy, open the admin's Homes tab and make a code for the home. It is shown once. Give it to the owner. The server keeps a scrypt hash only. Revoke it or make a new one there at any time. Or, without a code: "Give access" there (or the home buttons on an account in Accounts) lets chosen accounts in until withdrawn; a new code leaves that access.

### A sign-up's inside choice

A sign-up on the interest page that wants a house in the game carries `inside: 'private' | 'public'`. Missing means private. The admin's Interest tab shows it on each card ("Inside: private (locked with a code)" or "Inside: public (their choice)") and counts the public ones at the top.

- Private (the default): do step 3 and 4 above. The owner gets the code.
- Public: only when the owner ticked the separate confirmation. Then the inside may go into the public data. If the owner switches back to private through their own link (the card then shows private), seal the inside, take it out of the public files and make a code. Old commits keep the public copy.
- The owner changes the choice with `PATCH /api/interest/:id` (`{ inside: 'private' }` or `{ inside: 'public', confirm: true }`) and their own token. The privacy page says the same in English and Dutch ("Your home in the game").

## Folder Layout

`web/public/menu-theme.css` holds the panel, focus and selection styles shared by the game menus, admin and event pages.

| Folder | Contents |
|---|---|
| `docs\` | Inventory of the source material and the original handover brief |
| `source\` | Private source files (not in git) |
| `tools\` | Python scripts that build the 3D data |
| `data\` | Survey data of the streets, the neighbours and the garden |
| `web\` | The Vite + Three.js app, its generated house shell (`src\data\house_shell.json`) and the production server |

See `DECISIONS.md` for what we chose and why, and `PROGRESS.md` for status.
