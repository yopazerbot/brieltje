"""What stands on the screens of the LAN party in the hall beside the school (web/src/world/lanScreens.ts): fifteen of our own
pictures of the game in one picture, four across and four down, and in the last place what lies over a game's picture while it is
played (a small map, a bar, a dot in the middle), see-through around it. No text, no homes, nothing of part 2.

    python tools/lan_hall_screens.py

Reads web/public/things and web/public/start, writes web/public/models/lan_hall_screens.webp and lan_hall_screens_low.webp.
"""
from pathlib import Path

from PIL import Image, ImageDraw, ImageEnhance

ROOT = Path(__file__).resolve().parent.parent
PUBLIC = ROOT / "web/public"
W, H = 480, 300                                # one of them; a screen shows four fifths of it, moving about in it
PICTURES = [
    "things/race", "start/horse-1280", "things/zombies", "start/parachute-1280", "things/heli",
    "things/paintball", "start/market-night-1280", "start/party-1280", "start/sparrenhof-dusk-1280", "things/playground",
    "things/roofs", "things/gnome", "start/town-1280", "things/pool", "start/street-rain-1280",
]


def cell(path):
    im = Image.open(PUBLIC / f"{path}.webp").convert("RGB")
    k = max(W / im.width, H / im.height)
    im = im.resize((round(im.width * k), round(im.height * k)), Image.LANCZOS)
    x, y = (im.width - W) // 2, (im.height - H) // 2
    return ImageEnhance.Color(im.crop((x, y, x + W, y + H))).enhance(1.12)


def over():
    """The small map with an arrow in it, a bar with what is left of you, a dot in the middle: drawn four times as big."""
    k = 4
    im = Image.new("RGBA", (W * k, H * k), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    x, y, r = 52 * k, 246 * k, 38 * k
    d.ellipse((x - r, y - r, x + r, y + r), fill=(38, 51, 90, 235), outline=(242, 179, 61, 255), width=3 * k)
    d.line((x - r * 0.8, y + r * 0.3, x - r * 0.1, y - r * 0.05, x + r * 0.75, y - r * 0.5), fill=(102, 113, 156, 255), width=7 * k)
    d.line((x - r * 0.1, y - r * 0.05, x + r * 0.15, y + r * 0.8), fill=(102, 113, 156, 255), width=6 * k)
    d.polygon([(x, y - 8 * k), (x + 6 * k, y + 7 * k), (x, y + 3 * k), (x - 6 * k, y + 7 * k)], fill=(255, 246, 230, 255))
    d.rounded_rectangle((102 * k, 268 * k, 192 * k, 278 * k), 5 * k, fill=(16, 22, 50, 190))
    d.rounded_rectangle((104 * k, 270 * k, 170 * k, 276 * k), 3 * k, fill=(120, 200, 120, 255))
    d.rounded_rectangle((404 * k, 256 * k, 462 * k, 280 * k), 6 * k, fill=(16, 22, 50, 170))
    for i in range(3):
        d.rounded_rectangle(((412 + i * 16) * k, 263 * k, (423 + i * 16) * k, 273 * k), 2 * k, fill=(242, 179, 61, 255) if i == 0 else (180, 188, 214, 255))
    d.ellipse((W * k / 2 - 3 * k, H * k / 2 - 3 * k, W * k / 2 + 3 * k, H * k / 2 + 3 * k), fill=(255, 255, 255, 230))
    return im.resize((W, H), Image.LANCZOS)


sheet = Image.new("RGBA", (W * 4, H * 4), (0, 0, 0, 255))
for i, path in enumerate(PICTURES):
    sheet.paste(cell(path), (i % 4 * W, i // 4 * H))
sheet.paste(over(), (3 * W, 3 * H))
out = PUBLIC / "models"
for name, size, quality in (("lan_hall_screens", sheet.size, 74), ("lan_hall_screens_low", (W * 2, H * 2), 70)):
    im = sheet if size == sheet.size else sheet.resize(size, Image.LANCZOS)
    im.save(out / f"{name}.webp", quality=quality, method=6, alpha_quality=80)
    print(name, im.size, round((out / f"{name}.webp").stat().st_size / 1024), "kB")
