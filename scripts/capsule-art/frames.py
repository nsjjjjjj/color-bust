"""Rivets a steam-age metal frame around every core and catalyst drawing.

The drawings stay as they are in drawings/; only their edge is covered. The metal takes the colour of the card's
rarity, read from the game's own tables, so run this again after a rarity changes:

    PYTHONDONTWRITEBYTECODE=1 python scripts/capsule-art/frames.py      (needs Pillow and numpy)
"""
import json
import subprocess
from pathlib import Path

from PIL import Image

from px import BRASS, COPPER, Canvas, rgb_ramp

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[1]
INK = (38, 28, 74)
METAL = {
    "common": rgb_ramp("#38306c", "#4f538f", "#7686b8", "#a4badd", "#e2f0ff"),
    "uncommon": rgb_ramp("#1f3a80", "#1f58a8", "#2478c0", "#4fb8ff", "#c4ecff"),
    "rare": rgb_ramp("#3b2178", "#5a2ca6", "#7d43cf", "#b66dff", "#ead2ff"),
    "legendary": rgb_ramp("#6b3324", "#a35a18", "#c98a1c", "#ffd36b", "#fff6cf"),
}
RARITIES = """
import { JOKER_CATALOG } from "./lib/game/constants.ts";
import { CATALYSTS } from "./lib/game/catalysts.ts";
const pick = (table) => Object.fromEntries(Object.values(table).map((card) => [card.id, card.rarity]));
console.log(JSON.stringify({ mods: pick(JOKER_CATALOG), catalysts: pick(CATALYSTS) }));
"""


def bar(c, x0, x1, y0, y1, m, across):
    """A rounded metal bar lit from the upper left: the shades run across its thickness."""
    thick = (y1 - y0) if across else (x1 - x0)
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            t = (y - y0) if across else (x - x0)
            shade = 4 if t == 0 else 1 if t == thick else 3 if t <= thick * .4 else 2
            if across and 0 < t < thick and x > (x0 + x1) // 2:
                shade -= 1
            c.set(x, y, m[shade])


def bolt(c, x, y, m):
    c.rect(x - 1, y - 1, x + 1, y + 1, INK)
    c.set(x, y, m[4])


def core_frame(c, m):
    """Cores: vented cap, rods held by brass clamps, copper feet."""
    for x in (0, 74):
        c.rect(x, 2, x + 5, 117, INK)
        bar(c, x + 1, x + 4, 4, 115, m, False)
    c.rect(1, 1, 78, 9, INK)
    c.rect(1, 113, 78, 118, INK)
    bar(c, 2, 77, 2, 8, m, True)
    bar(c, 2, 77, 114, 117, m, True)
    for x in range(30, 50, 4):
        c.rect(x, 4, x + 1, 6, INK)
    for x in (6, 73):
        bolt(c, x, 5, m)
    for y in (34, 86):
        for x in (0, 73):
            c.rect(x, y - 3, x + 6, y + 3, INK)
            bar(c, max(x + 1, 1), x + 5, y - 2, y + 2, BRASS[1:], True)
    for x in (14, 58):
        c.rect(x, 118, x + 8, 119, COPPER[2])


def catalyst_frame(c, m):
    """Catalysts: a cartridge with copper caps, a ring and a pin in the colour of the rarity."""
    for x in (1, 75):
        c.rect(x, 6, x + 3, 113, INK)
        c.vline(x + 1, 8, 112, m[3])
        c.vline(x + 2, 8, 112, m[1])
    for y0, y1, ring in ((1, 9, 7), (111, 118, 113)):
        c.rect(3, y0, 76, y1, INK)
        bar(c, 4, 75, y0 + 1, y1 - 1, COPPER, True)
        c.rect(3, ring if ring < 9 else ring - 1, 76, ring + 1 if ring < 9 else ring, INK)
        c.hline(4, 75, ring, m[3])
    for x in (8, 71):
        bolt(c, x, 4, COPPER)
    c.rect(34, 0, 46, 2, INK)
    c.rect(35, 0, 45, 1, m[2])


def framed(drawing, kind, rarity):
    small = Image.open(drawing).convert("RGBA").resize((80, 120), Image.NEAREST)
    card = Image.new("RGBA", (80, 120))
    card.paste(small.crop((4, 4, 76, 116)), (4, 4))
    metal = Canvas()
    (core_frame if kind == "mods" else catalyst_frame)(metal, METAL[rarity])
    card.alpha_composite(metal.to_image())
    return card.resize((320, 480), Image.NEAREST)


def main():
    listed = subprocess.run(["npx", "tsx", "--input-type=module", "-e", RARITIES], cwd=REPO, check=True, capture_output=True, text=True)
    for kind, cards in json.loads(listed.stdout).items():
        for name, rarity in cards.items():
            card = framed(HERE / "drawings" / kind / f"{name}.png", kind, rarity)
            card.save(REPO / "public/art" / kind / f"{name}.png", optimize=True)
        print(kind, len(cards))


if __name__ == "__main__":
    main()
