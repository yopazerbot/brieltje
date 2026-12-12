# Brieltje

Smetlede and Briel in 3D: a walkable model of the village of Smetlede (Lede, Belgium) and the hamlet of Briel, from the church square and the school to Molenhoek, the fields and our own house. It runs in the browser: explore it alone, or with friends in multiplayer. It is a work in progress, and more of the village is added all the time.

**Play it at [brieltje.be](https://brieltje.be).** Fancy playing together in person, or having your own house in the game? [Let us know](https://brieltje.be/interested). Best on a laptop or desktop with a keyboard and mouse or a PS5 DualSense. Phones and tablets get touch controls. brieltje.be is open to visitors in Belgium only. To play from elsewhere, email yoshi@brieltje.be, or run it yourself (below).

![Smetlede, its church and school, rendered in Blender from the game](web/public/start/town-2560.webp)

For in-person play, [express interest](https://brieltje.be/interested/) or [check game night registration](https://brieltje.be/inschrijven/).

During play, open the menu’s Controls tab for a quick guide or to switch between a connected controller and the keyboard.

At a portal, use 1–8 on the number row or numpad to pick a destination.

The village square's paving follows the ground under it.

In team games, press V to mark your position for teammates for eight seconds; the shortcut is listed in Controls without a permanent HUD hint. Touch players tap **Come here**. Markers show their distance and direction. While holding an equipment action in Zombies, a green preview shows where it fits. The break between waves highlights rewards nearby and gives you time to reload and prepare.

![The house, rendered in Blender from the game](web/public/start/house-2560.webp)

The whole project was made with AI. Yoshi Parlevliet, a cybersecurity consultant rather than a game developer, directed development and used both [OpenAI Codex](https://openai.com/codex/) and [Claude Code](https://claude.com/claude-code) to build the game, the data tools and the Blender scripts. Every choice and the reason for it is in [DECISIONS.md](DECISIONS.md).

What changed lately is in the [changelog](CHANGELOG.md).

## What's in it

| | |
|---|---|
| **Smetlede** | The village centre as our own Blender models: the Sint-Pharaïldis church, the café beside its tower, the primary school with the chip shop by it, and the houses round the church square. Molenhoek from the church square to its end at Oordegemkouter, on the street as it was rebuilt in 2026, and Kapellenhoek to past Briel: more than 180 houses of our own. At Molenhoek's end you can walk into the end house of the new terrace. The village also includes a custom brick dormer house, up Oud-Smetlede the café Sparrenhof at the edge of the wood, with its forecourt and terrace, and east of the village FC Smetlede's football ground. You start on the church square, or at another portal of your choice. |
| **Briel** | The hamlet between the fields: the houses along Briel, the bungalow, and the farms and meadows round them. |
| **Everything else** | Built from Flemish open data (GRB, the DHM laser scan, the orthophoto): some 1,400 buildings with their roofs, roads, fields, hedges, trees, poles and ponds, on the real relief. The roads, houses and alleys continue up to about 400 m farther east, along Oud-Smetlede through the wood to the Sparrenhof, and south to the homes on Oordegemkouter. Facades follow a Street View survey (used as a reference only). |
| **Our house** | Real scale, seen from outside. Its inside opens only with a code. Spawn more with a name in the chat: /sofa, /tesla red, /clown (together when the admin allows it). |
| **Life** | Birds that fly off when you come near, a robot mower doing its rounds, cows and sheep in the meadows, trees in the wind, cars on the roads, and church bells striking the hours. |
| **Getting around** | Walk, sprint, fly, drive a Tesla (with a passenger) or ride a horse. Eight portals jump between our house, the bungalow, the church, the school, three places along Molenhoek and the Sparrenhof. `/location` in the chat, or the menu's Play tab, takes you to any portal or to 36 streets. You arrive by skydive, and `/parachute` jumps again. The map (M, the menu's first tab) gives directions along the roads. |
| **Ways to play** | Explore (just walking around), Paintball (paint guns, for everyone) or Action (a pistol, then a rifle, a shotgun, a sniper rifle and grenades, against each other, giant strongmen and clowns; no shooting on the school grounds). |
| **Together** | Up to 16 players, as a guest with just a name or with an account of your own. Chat, party games (hide and seek, tag, a treasure hunt, Zombies), and house against bungalow. Zombies rooms: a player with an account opens one, anyone joins, and the open world plays on. A board of the best Zombies runs (accounts only), a leaderboard, and a scoreboard to project at a meetup. |
| **Anywhere** | Graphics presets with auto-detection, keyboard and mouse, controller, or touch. In English or Dutch (Nederlands), chosen on the start screen or in the settings. Key hints follow an AZERTY or QWERTY keyboard. |

## Private homes

Three homes in the game are locked on the inside: our house, the bungalow and the end house at Molenhoek. You can walk round all of them. To go in, you type the home's access code at the door.

- **The outside is public.** It is in this repository and in the game for everyone.
- **The inside is not.** The game files hold only the outside. The inside is stored encrypted (X25519 and AES-256-GCM) in `web/private/*.enc`. Only the production server holds the key, as a Railway variable. This repository can't open those files.
- **A code belongs to one home.** The admin makes it on the Homes tab and sees it once. The server keeps only a scrypt hash of it, plus counters of right and wrong tries, without names or IP addresses. A right code lets your session in for 8 hours. The admin can revoke a code or make a new one at any time.
- **The server decides.** It sends a home's inside, its furniture, its door states and its broken panes only to players who typed the right code (and to the admin).
- **New homes are private by default.** A neighbour who wants their home in the game gets the same lock. The inside is public only if the owner explicitly chooses that on the interest page. The owner can change the choice at any time through their own link.

More in the [privacy policy](web/public/legal/privacy.html) and under "Private data" in [docs/DETAILS.md](docs/DETAILS.md).

## Screenshots

| | |
|---|---|
| ![The front of the house from the lane](docs/screenshots/house.webp) | ![The back garden with the robot mower](docs/screenshots/garden.webp) |
| The house from the lane | The back garden, with the robot mower doing its rounds |
| ![The café beside the church tower](docs/screenshots/cafe.webp) | ![The church of Smetlede](docs/screenshots/church.webp) |
| The café beside the church tower | The church of Smetlede from its square |
| ![The school playground](docs/screenshots/school.webp) | ![Cows in a meadow](docs/screenshots/meadow.webp) |
| The primary school's playground, with covered bike stands by the gate | Cows in the meadows round the house |
| ![A portal in front of the church](docs/screenshots/portal.webp) | ![The map in the menu](docs/screenshots/map.webp) |
| A portal on the church square | The map, the menu's first tab: Smetlede round the church |
| ![Molenhoek with its houses and new cycle lanes](docs/screenshots/street.webp) | |
| Molenhoek, rebuilt in 2026 | |
| ![Touch controls on a phone](docs/screenshots/phone.webp) | |
| On a phone, at a portal | |

## Controls

| Action | DualSense | Keyboard and mouse |
|---|---|---|
| Move, look | Left stick, right stick | W A S D (Z Q S D on AZERTY), mouse |
| Sprint, jump | L3, ✕ | Shift, Space |
| Fly up / down | Hold ✕ / ○ | Hold Space / Ctrl |
| Use (doors, cars, horses, portals) | △ | E |
| Map (the menu's first tab) | Press the touchpad | M |
| Shoot, aim (Action, Paintball) | R2, L2 | Left click, right click |
| Throw a grenade; hold to place a claymore (Zombies) | R1 | G |
| Reload; hold to plant a row of stakes (Zombies) | □ | R |
| Set up a turret (Zombies) | Hold △ | Hold E |
| Help a teammate up (Zombies) | Hold △ for 3 s | Hold E for 3 s |
| Free fall: steer, dive | Left stick, hold ○ | W A S D (Z Q S D), hold Ctrl |
| Open your parachute | ✕ | Space |
| Drive: gas, brake, steer; handbrake | R2, L2, left stick; ✕ | W, S, A D; Space |
| Menu | Options | Esc |

Every control is listed in the game's menu (Controls), and in [docs/DETAILS.md](docs/DETAILS.md).

## Run it yourself

You need Node.js 22 or newer.

```
cd web
npm install
npm run dev
```

Open http://localhost:5173. That's solo play. For multiplayer, build and start the server with an admin password of your own:

```
npm run build
ADMIN_PASSWORD=choose-one npm start
```

It listens on http://localhost:8080. Without `DATABASE_URL` (Postgres) it keeps its players in `web/.data/`.

Pick Together on the start screen: play as a guest with a name, or make an account. The **Admin** link logs you in with your admin password. The players' accounts are on http://localhost:8080/admin.

## How it's made

- **The game:** Three.js (WebGL) in TypeScript, built with Vite. A small Node server with WebSockets runs multiplayer, and the server checks every move, shot and trip. In Zombies it also runs the horde: a grid of the ground and the houses' floors, a distance field the zombies walk down, and every hit and swipe.
- **The world's data:** Python and Blender scripts in [`tools/`](tools) turn the open data and our own measurements into `web/src/data/*.json` and `web/public/models/*.glb`. Private source files are not in this repository; what the game needs is already built.
- **Performance:** on Low on a phone the graphics chip is the limit, so most things are instanced, animated in shaders and hidden beyond a draw distance. Medium, High and Ultra may ask for a strong PC and put the look first; their extra effects load only when those presets ask for them. On the development PC (RTX 5070) High and Ultra take about 4 ms of the graphics chip a frame at 1080p.
- **Light and textures:** the building models of our own carry light baked in Blender's Cycles with the whole village round them, and wear (dirt, streaks, green). Textures are GPU-compressed (KTX2, Basis Universal), half size on phones.
- **Security:** scrypt password hashes, `__Host-` cookies, same-origin checks, rate limits, and the server deciding every hit and trip. Cloudflare sits in front.
- **More:** [docs/DETAILS.md](docs/DETAILS.md) (features in depth, hosting, rebuilding the data, the folders), [DECISIONS.md](DECISIONS.md) (every decision and why) and [PROGRESS.md](PROGRESS.md).

## Contributing

Contributions are welcome. Bug reports, fixes, performance work, accessibility, translations and new details of the villages all help. Open an issue first for anything big. Only Yoshi merges, after a review. `main` goes live on brieltje.be.

Read [CONTRIBUTING.md](CONTRIBUTING.md) before you start. It has the setup, the checks and the rules on privacy, assets and security.

## Licence

© 2026 Yoshi Parlevliet. This project is licensed under [Creative Commons Attribution-NonCommercial 4.0](LICENSE) (CC BY-NC 4.0).

- **You may** use, copy, share and adapt it, for any non-commercial purpose.
- **You must** credit Yoshi Parlevliet, with a link to this repository, and say if you changed it.
- **Commercial use** needs written permission.

Playing on brieltje.be is subject to the [terms of use](https://brieltje.be/legal/terms.html) and the [privacy policy](https://brieltje.be/legal/privacy.html) of Yoshi Parlevliet CommV (contact: yoshi@brieltje.be).

Third-party assets keep their own licences: the textures, sky and characters are CC0, and the map data is © Digitaal Vlaanderen under its free reuse licence. See [docs/CREDITS.md](docs/CREDITS.md).
