"""Draws the fuel capsules of MELTDOWN: number cards, their digits, enhancement caps, and deck backs.

    python scripts/capsule-art/make.py      (needs Pillow and numpy)

Everything is drawn on 80x120 logical pixels and saved four times as large: the page scales it down smoothly, so
no row of pixels is dropped or doubled at odd sizes.
"""
import math
import sys
from pathlib import Path
from PIL import Image
from px import (
    Canvas, W, H, STEEL, BRASS, COPPER, GLASS_BG, ELEMS, OUTLINE, CREAM_HI,
    hex2rgb, rgb_ramp, draw_rivet, draw_small_rivet, draw_brass_plate,
    draw_fuel_rod_silhouette, draw_glass_overlay, draw_big_digit,
)

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from clean_tone import clean  # noqa: E402


def soft(h):
    return clean(*hex2rgb(h))


GLOW = {name: [clean(*shade) for shade in element["ramp"]] for name, element in ELEMS.items()}


def soft_ramp(*hexes):
    return [soft(h) for h in hexes]


ART = Path(__file__).resolve().parents[2] / "public" / "art"


def fill_height(num):
    """Map card number to tube fill height (tube interior is y=22..100, height=78px).
    1 -> 12px (low), 5 -> 40px (half), 9 -> 68px (near top), 0 -> 78px (full to brim!).
    """
    if num == 0:
        return 78
    return int(round(12 + (num - 1) * (56.0 / 8.0)))


# ---------------------------------------------------------------------------
# 1. ELEMENT FILLERS: two or three flat shapes each, higher in the glass the higher the number
# ---------------------------------------------------------------------------

LEFT, RIGHT, TOP, BOTTOM = 14, 65, 22, 100

# [empty glass, its light side, fuel in the back, fuel, bright foot, light]
FUEL = {
    "red": rgb_ramp("#74223f", "#8c2d48", "#b83440", "#dc4a34", "#f88a38", "#ffd668"),
    "yellow": rgb_ramp("#74481f", "#8c5a26", "#b47420", "#d89422", "#f8bc36", "#ffec8a"),
    "green": rgb_ramp("#1c5a58", "#256e64", "#26885c", "#34a85a", "#6cce5a", "#d0f58c"),
    "blue": rgb_ramp("#28478e", "#3257a4", "#2f70c0", "#3c92da", "#68c4f2", "#d0f4ff"),
}


def wave(c, top, col):
    """Fills the glass from the foot up to the height `top(x)` gives."""
    for x in range(LEFT, RIGHT + 1):
        c.vline(x, max(TOP, min(BOTTOM, int(round(top(x))))), BOTTOM, col)


def tongues(peaks, foot):
    """The outline of a fire: each peak is (x, height, half width)."""
    def top(x):
        return BOTTOM - max([foot] + [height * (1 - abs(x - at) / half) ** 1.35 for at, height, half in peaks if abs(x - at) < half])
    return top


def fill_red(c, num):
    _, _, back, body, bright, light = FUEL["red"]
    height = fill_height(num)
    lean = 1 if num % 2 else -1
    if num == 0:
        c.rect(LEFT, TOP, RIGHT, BOTTOM, back)
    else:
        wave(c, tongues([(22, height * .8, 13), (40 + 3 * lean, height * 1.06, 18), (58, height * .72, 13)], height * .34), back)
    wave(c, tongues([(26, height * .56, 12), (41 - 2 * lean, height * .78, 14), (55, height * .5, 11)], height * .22), body)
    wave(c, tongues([(31, height * .32, 10), (45, height * .42, 11)], height * .12), bright)
    wave(c, tongues([(40, height * .18, 15)], 2), light)


def fill_yellow(c, num):
    _, _, back, body, bright, light = FUEL["yellow"]
    height = fill_height(num)
    top = BOTTOM - height
    c.rect(LEFT, top, RIGHT, BOTTOM, back)
    c.rect(LEFT, BOTTOM - height // 3, RIGHT, BOTTOM, body)
    c.hline(LEFT, RIGHT, top, bright)
    c.hline(LEFT, RIGHT, top + 1, bright)
    # Bolts climb from the coil to the surface; more of them the fuller the glass.
    for at, side in ((40, 1), (24, -1), (56, 1))[:1 if num in (1, 2, 3) else 3]:
        reach = height - 6
        steps = max(1, round(reach / 20))
        x, y = at, BOTTOM - 4
        for _ in range(steps):
            # A long stroke out, a short one back: the shape everybody reads as lightning.
            rise = reach / steps
            for dx, dy in ((5 * side, -rise * .62), (-6 * side, 0), (3 * side, -rise * .38)):
                c.line(int(x), int(y), int(x + dx), int(y + dy), light, thickness=2)
                x, y = x + dx, y + dy
            x = at
    c.rect(30, BOTTOM - 4, 50, BOTTOM, BRASS[1])
    c.rect(30, BOTTOM - 4, 50, BOTTOM - 3, BRASS[4])


def fill_green(c, num):
    _, _, back, body, bright, light = FUEL["green"]
    height = fill_height(num)
    top = BOTTOM - height
    swell = (lambda x: TOP) if num == 0 else (lambda x: top + 1.6 * math.sin(x * .24 + num))
    wave(c, swell, light)
    wave(c, lambda x: swell(x) + (0 if num == 0 else 2), body)
    wave(c, lambda x: BOTTOM - height * .36 + 2 * math.sin(x * .2 + num), back)
    bubbles = [(24, .22, 3), (53, .36, 4), (33, .5, 3), (50, .7, 3), (25, .78, 4), (42, .14, 2), (56, .9, 2)]
    for x, rise, r in bubbles[:2 + (10 if num == 0 else num) // 2]:
        y = int(BOTTOM - 3 - (height - 8) * rise)
        if y - r > top + 2:
            c.circle(x, y, r, bright)
            c.set(x - 1, y - 1, light)


def fill_blue(c, num):
    _, _, back, body, bright, light = FUEL["blue"]
    height = fill_height(num)
    if num == 0:
        c.rect(LEFT, TOP, RIGHT, BOTTOM, back)
    # Drawn from the back to the front; each keeps a line of cold shade around it, so they never melt into one lump.
    crystals = [(23, .74, 8), (57, .64, 8), (40, 1.06, 9)]
    shade = FUEL["blue"][0]
    for x, tall, half in crystals:
        tip = max(TOP, int(BOTTOM - height * tall))
        half = min(half, max(4, (BOTTOM - tip) // 2 + 1))
        for spread, sides in ((half + 1, (shade, shade)), (half, (body, back))):
            slope = 0
            for y in range(tip - (spread > half), BOTTOM + 1):
                wide = min(spread, slope // 2 + (spread > half))
                slope += 1
                c.hline(max(LEFT, x - wide), x, y, sides[0])
                if wide:
                    c.hline(x + 1, min(RIGHT, x + wide), y, sides[1])
        c.vline(x, tip, BOTTOM, bright)
        c.vline(x - 1, min(BOTTOM, tip + 2), BOTTOM, bright)
        c.vline(x, tip, tip + 2, light)
    c.rect(LEFT, BOTTOM - 1, RIGHT, BOTTOM, light)


FILLERS = {
    "red": fill_red,
    "yellow": fill_yellow,
    "green": fill_green,
    "blue": fill_blue,
}


def make_number_card(color, num):
    """The capsule without its digit: that lies above coatings, on a layer of its own."""
    c = Canvas()
    draw_fuel_rod_silhouette(c, accent_glow=ELEMS[color]["glow"], closed_back=False)
    glass, lit = FUEL[color][:2]
    c.rect(LEFT, TOP, RIGHT, BOTTOM, glass)
    c.rect(LEFT, TOP, 28, BOTTOM, lit)
    FILLERS[color](c, num)
    draw_glass_overlay(c, num=num)
    return c


def make_digit(num):
    c = Canvas()
    draw_big_digit(c, num)
    return c


# Enhanced cards wear caps of another metal, with the sign of the work on the foot.
ENHANCEMENTS = {
    "charged": (rgb_ramp("#06232e", "#0c5468", "#1594b0", "#3fd6ee", "#a6f7ff", "#ffffff"),
                ["...##..", "..##...", ".#####.", "...##..", "..##...", ".##....", "......."]),
    "amplified": (rgb_ramp("#32061f", "#70103f", "#b41f62", "#f0508e", "#ffa3c4", "#ffffff"),
                  ["...#...", "..###..", ".##.##.", "...#...", "..###..", ".##.##.", "......."]),
    "minted": (rgb_ramp("#3a2200", "#8a5600", "#d29200", "#ffd028", "#fff08a", "#ffffff"),
               ["..###..", ".##.##.", ".##....", ".##....", ".##.##.", "..###..", "......."]),
    "overclocked": (rgb_ramp("#1c0a3a", "#45188a", "#7a36d6", "#b27aff", "#dcc4ff", "#ffffff"),
                    ["#..#..#", "##.#.##", ".##.##.", "...#...", ".##.##.", "##.#.##", "#..#..#"]),
}


def make_enhancement(name):
    ramp, sign = ENHANCEMENTS[name]
    base, c = Canvas(), Canvas()
    draw_fuel_rod_silhouette(base, accent_glow=None, closed_back=False)
    swap = dict(zip(BRASS, ramp))
    for y in range(H):
        for x in range(W):
            if 13 <= x <= 66 and 21 <= y <= 101:
                continue
            r, g, b, a = base.get(x, y)
            if a and (r, g, b) in swap:
                c.set(x, y, swap[(r, g, b)])
    c.circle(40, 105, 8, OUTLINE)
    c.circle(40, 105, 7, ramp[3])
    c.circle(40, 105, 6, ramp[1])
    for y, row in enumerate(sign):
        for x, ch in enumerate(row):
            if ch == "#":
                c.set(37 + x, 102 + y, ramp[5])
    return c


# ---------------------------------------------------------------------------
# Coatings: a rim on the glass in the coating's own metal and one plain sign at its edge. The digit stays free.
# ---------------------------------------------------------------------------

def rim(c, light, body, dark, width=3):
    """A flat bevelled rim along the inside of the glass."""
    for i in range(width):
        shade = light if i == 0 else body
        c.hline(LEFT + i, RIGHT - i, TOP + i, shade)
        c.vline(LEFT + i, TOP + i, BOTTOM - i, shade)
        shade = dark if i == 0 else body
        c.hline(LEFT + i, RIGHT - i, BOTTOM - i, shade)
        c.vline(RIGHT - i, TOP + i, BOTTOM - i, shade)


def both(c, draw):
    """Draws once on the left and once mirrored on the right. `draw` gets a function that places a rectangle."""
    draw(lambda x0, y0, x1, y1, col: c.rect(LEFT + x0, y0, LEFT + x1, y1, col))
    draw(lambda x0, y0, x1, y1, col: c.rect(RIGHT - x1, y0, RIGHT - x0, y1, col))


def film(name):
    light, body, dark = rgb_ramp(*COATINGS[name])
    c = Canvas()
    rim(c, light, body, dark, 4 if name == "gilt" else 3)

    def sign(rect):
        if name in ("gilt", "bounty", "salvage"):
            # Corner plates: gold leaf, a bounty's brackets, riveted scrap.
            reach = {"gilt": 11, "bounty": 7, "salvage": 9}[name]
            for step in range(reach):
                rect(0, TOP + step, reach - step, TOP + step, light if step < 2 else body)
                rect(0, BOTTOM - step, reach - step, BOTTOM - step, body if step > 1 else dark)
            if name == "salvage":
                rect(2, TOP + 2, 3, TOP + 3, OUTLINE)
                rect(2, BOTTOM - 3, 3, BOTTOM - 2, OUTLINE)
        elif name == "heatsink":
            for y in range(TOP + 8, BOTTOM - 6, 9):
                rect(3, y, 8, y + 3, body)
                rect(3, y, 8, y, light)
        elif name == "conductive":
            for y in (TOP + 12, TOP + 38, TOP + 64):
                rect(3, y, 8, y + 1, body)
                rect(7, y - 1, 9, y + 2, light)
        elif name == "trigger":
            for y in (TOP + 18, TOP + 39, TOP + 60):
                for step in range(5):
                    rect(3 + step, y - 5 + step, 4 + step, y + 5 - step, body if step < 3 else light)
        elif name == "rekindle":
            for x, high in ((3, 12), (7, 18), (11, 8)):
                for step in range(high):
                    half = min(2, step // 3)
                    rect(max(0, x - half), BOTTOM - high + step, x + half, BOTTOM - high + step, light if step > high * .6 else body)
        elif name == "growth":
            rect(4, BOTTOM - 26, 5, BOTTOM - 3, dark)
            for y in (BOTTOM - 26, BOTTOM - 14):
                for step, wide in enumerate((3, 6, 7, 6, 3)):
                    rect(3, y + step, 3 + wide, y + step, light if step < 2 else body)
        elif name == "settling":
            for x, deep in ((3, 13), (7, 8), (11, 11), (15, 5)):
                rect(x, TOP + 3, x + 2, TOP + deep - 2, light)
                rect(x + 1, TOP + deep - 1, x + 1, TOP + deep, body)
        elif name == "volatile":
            for y, x in ((TOP + 3, 8), (TOP + 8, 5), (TOP + 13, 9), (TOP + 18, 4)):
                rect(x, y, x + 2, y + 5, light)
        elif name == "lucky":
            for x, y in ((4, TOP + 4), (9, TOP + 4), (4, TOP + 9), (9, TOP + 9)):
                rect(x, y, x + 3, y + 3, body)
                rect(x, y, x + 1, y + 1, light)

    both(c, sign)
    return c


COATINGS = {
    "gilt": ("#fff4c8", "#ffd23e", "#e0982a"),
    "heatsink": ("#ffd28a", "#ff8a34", "#c8522e"),
    "bounty": ("#fff0b0", "#f2b83a", "#b8742a"),
    "conductive": ("#a8f8ff", "#3cd0ee", "#2a86c0"),
    "rekindle": ("#ffe07a", "#ff6a32", "#c83a3a"),
    "growth": ("#d0ff9a", "#5ede62", "#2a9a5c"),
    "volatile": ("#ffd2fa", "#f268e4", "#a83cc8"),
    "trigger": ("#ffc0b8", "#ff5468", "#c02a58"),
    "settling": ("#f4fdff", "#a4e4fc", "#5ca4dc"),
    "salvage": ("#eaf2ff", "#a8bce0", "#6a7cb4"),
    "lucky": ("#e4ff9a", "#86d83c", "#3a9a4a"),
}


# ---------------------------------------------------------------------------
# 2. SEVEN DECK BACKS (closed fuel capsule silhouette, distinct steampunk emblems)
# ---------------------------------------------------------------------------

def draw_steel_backplate(c, base_ramp=STEEL, hazard=True):
    """Solid riveted steel rear panel covering x=14..65, y=22..100."""
    for x in range(14, 66):
        t = abs((x - 40.0) / 26.0)
        col = base_ramp[3] if t < 0.62 else base_ramp[2]
        if x == 14:
            col = base_ramp[4]
        elif x == 65:
            col = base_ramp[0]
        c.vline(x, 22, 100, col)
    c.hline(14, 65, 22, base_ramp[4])
    c.hline(14, 65, 100, base_ramp[0])

    if hazard:
        for sy in (25, 91):
            for y in range(sy, sy + 5):
                for x in range(16, 64):
                    c.set(x, y, BRASS[3] if ((x + y) // 5) % 2 == 0 else STEEL[0])
            c.hline(16, 63, sy, BRASS[4])
            c.hline(16, 63, sy + 5, STEEL[0])

    for rx in (17, 62):
        for ry in (34, 87):
            draw_rivet(c, rx, ry, base_ramp)


def make_back_core():
    """표준 노심: Classic brass vault seal with trefoil reactor emblem & hazard chevrons."""
    c = Canvas()
    cyan = GLOW["blue"]
    draw_fuel_rod_silhouette(c, accent_glow=BRASS[4], closed_back=True)
    draw_steel_backplate(c, STEEL, hazard=True)

    cx, cy = 40, 61
    c.circle(cx, cy, 19, STEEL[0])
    c.circle(cx, cy, 17, BRASS[2])
    c.circle_outline(cx, cy, 17, BRASS[4])
    c.circle(cx, cy, 13, STEEL[1])

    # Radiation / reactor tri-blade emblem
    for k in range(3):
        a0 = math.radians(k * 120 - 90 - 26)
        a1 = math.radians(k * 120 - 90 + 26)
        pts = [(cx, cy)] + [
            (cx + 10 * math.cos(a0 + (a1 - a0) * s / 6.0),
             cy + 10 * math.sin(a0 + (a1 - a0) * s / 6.0))
            for s in range(7)
        ]
        c.poly(pts, cyan[3])
    c.circle(cx, cy, 4, STEEL[0])
    c.circle(cx, cy, 2, GLOW["red"][3])
    c.set(cx - 1, cy - 1, (255, 255, 255))
    return c


def make_back_coolant():
    """냉각 노심: Frosted blue-steel manifold with cooling fins & glowing cyan coolant droplet."""
    c = Canvas()
    frost = GLOW["blue"]
    draw_fuel_rod_silhouette(c, accent_glow=frost[3], closed_back=True)
    draw_steel_backplate(c, STEEL, hazard=False)

    # Vertical heat-sink cooling fins on left & right of backplate
    for y in range(28, 95, 4):
        c.hline(16, 22, y, STEEL[4])
        c.hline(16, 22, y + 1, STEEL[1])
        c.hline(57, 63, y, STEEL[4])
        c.hline(57, 63, y + 1, STEEL[1])

    # Top/bottom coolant intake pipes
    c.rect(35, 22, 44, 100, STEEL[1])
    c.vline(37, 22, 100, frost[2])
    c.vline(38, 22, 100, frost[3])
    c.vline(42, 22, 100, STEEL[0])

    # Central brass valve sight-ring with coolant drop
    cx, cy = 40, 61
    c.circle(cx, cy, 19, STEEL[0])
    c.circle(cx, cy, 17, BRASS[3])
    c.circle_outline(cx, cy, 17, BRASS[5])
    c.circle(cx, cy, 14, frost[0])

    # Glowing teardrop inside
    c.circle(cx, cy + 4, 7, frost[2])
    c.poly([(cx, cy - 10), (cx - 7, cy + 4), (cx + 7, cy + 4)], frost[2])
    c.poly([(cx, cy - 9), (cx - 5, cy + 3), (cx, cy + 3)], frost[3])
    c.circle(cx - 2, cy + 3, 3, frost[4])
    c.set(cx - 2, cy - 1, (255, 255, 255))
    # Horizontal cryo clamp bands over droplet
    c.hline(cx - 12, cx + 12, cy + 1, BRASS[4])
    c.hline(cx - 12, cx + 12, cy + 2, BRASS[1])
    return c


def make_back_surge():
    """고압 노심: High-voltage copper busbar plate with bold jagged lightning emblem."""
    c = Canvas()
    volt = GLOW["yellow"]
    draw_fuel_rod_silhouette(c, accent_glow=volt[3], closed_back=True)
    draw_steel_backplate(c, STEEL, hazard=True)

    # Twin copper busbars running vertically
    for bx in (21, 56):
        c.rect(bx, 31, bx + 3, 90, COPPER[0])
        c.vline(bx + 1, 31, 90, COPPER[4])
        c.vline(bx + 2, 31, 90, COPPER[2])

    cx, cy = 40, 61
    c.circle(cx, cy, 19, STEEL[0])
    c.circle(cx, cy, 17, COPPER[2])
    c.circle_outline(cx, cy, 17, BRASS[4])
    c.circle(cx, cy, 14, volt[0])

    # Jagged high-voltage lightning bolt
    bolt_pts = [
        (cx + 3, cy - 12), (cx - 7, cy + 1), (cx - 1, cy + 1),
        (cx - 4, cy + 12), (cx + 8, cy - 2), (cx + 1, cy - 2),
    ]
    c.poly(bolt_pts, volt[3])
    c.line(cx + 2, cy - 10, cx - 5, cy, (255, 255, 255))
    c.line(cx - 2, cy + 9, cx + 5, cy - 1, volt[4])
    # Arc sparks around ring
    for sx, sy in [(cx - 15, cy - 11), (cx + 15, cy - 10), (cx - 14, cy + 12), (cx + 15, cy + 11)]:
        c.set(sx, sy, volt[4])
        c.set(sx + 1, sy, volt[3])
    return c


def make_back_scrap():
    """고철 노심: Welded patchwork iron & copper hull with heavy rusted gear emblem."""
    c = Canvas()
    rust = soft_ramp("#21120b", "#4f2614", "#8a4420", "#c26c34", "#f0a663")
    draw_fuel_rod_silhouette(c, accent_glow=rust[3], closed_back=True)
    draw_steel_backplate(c, STEEL, hazard=False)

    # Welded diagonal/offset scrap patch plates
    c.rect(15, 24, 42, 54, STEEL[2])
    c.hline(15, 42, 24, STEEL[4])
    c.vline(42, 24, 54, STEEL[0])
    c.hline(15, 42, 54, STEEL[0])

    c.rect(36, 62, 64, 98, rust[1])
    c.hline(36, 64, 62, rust[3])
    c.vline(36, 62, 98, rust[3])
    c.hline(36, 64, 98, rust[0])
    # Diagonal wear scratches & bolts on rust patch
    c.line(42, 86, 58, 78, rust[2])
    c.line(46, 92, 60, 86, rust[0])
    draw_rivet(c, 40, 94, STEEL)
    draw_rivet(c, 60, 94, STEEL)
    draw_rivet(c, 60, 66, STEEL)
    # Welded stitch marks
    for wy in range(28, 52, 5):
        c.hline(41, 44, wy, BRASS[3])
    for wx in range(39, 61, 5):
        c.vline(wx, 61, 64, BRASS[3])

    # Central heavy gear/cogwheel
    cx, cy = 40, 61
    c.circle(cx, cy, 18, STEEL[0])
    # 8 gear teeth
    for k in range(8):
        ang = math.radians(k * 45)
        tx = cx + 15 * math.cos(ang)
        ty = cy + 15 * math.sin(ang)
        c.circle(tx, ty, 3, BRASS[3] if k in (5, 6, 7, 0) else rust[2])
    c.circle(cx, cy, 13, rust[2])
    c.circle(cx, cy, 12, BRASS[3])
    # Diagonal rust patina across bottom-right half of gear
    for y in range(cy - 12, cy + 13):
        for x in range(cx - 12, cx + 13):
            if (x - cx) ** 2 + (y - cy) ** 2 <= 144 and (x - cx) + (y - cy) > 2:
                c.set(x, y, rust[2] if (x + y) % 3 else rust[1])
    c.circle(cx, cy, 6, STEEL[0])
    c.circle(cx, cy, 4, COPPER[3])
    c.circle(cx, cy, 2, STEEL[0])
    return c


def make_back_glass():
    """유리 노심: Armored faceted crystal glass backplate with dramatic radial stress cracks."""
    c = Canvas()
    ice = soft_ramp("#142230", "#29445c", "#507896", "#8dbbd4", "#e3f7ff")
    draw_fuel_rod_silhouette(c, accent_glow=ice[4], closed_back=True)

    # Faceted reflective glass plate instead of opaque steel
    for y in range(22, 101):
        for x in range(14, 66):
            diag = (x + y) % 24
            if diag < 5:
                col = ice[3]
            elif diag < 12:
                col = ice[2]
            elif diag < 19:
                col = ice[1]
            else:
                col = ice[2]
            c.set(x, y, col)
    c.rect_outline(14, 22, 65, 100, BRASS[2])
    c.rect_outline(15, 23, 64, 99, ice[4])

    # Central impact diamond + radial spiderweb cracks
    cx, cy = 40, 61
    cracks = [
        [(cx, cy), (26, 36), (15, 26)],
        [(cx, cy), (52, 40), (64, 28)],
        [(cx, cy), (22, 66), (15, 76)],
        [(cx, cy), (57, 68), (64, 82)],
        [(cx, cy), (34, 84), (24, 99)],
        [(cx, cy), (49, 86), (56, 99)],
        [(26, 36), (42, 34), (52, 40)],
        [(22, 66), (34, 84)],
    ]
    for seg in cracks:
        for a, b in zip(seg, seg[1:]):
            c.line(a[0], a[1] + 1, b[0], b[1] + 1, ice[4])
            c.line(a[0], a[1], b[0], b[1], STEEL[0])

    # Bright faceted crystal diamond at center
    c.poly([(cx, cy - 11), (cx + 9, cy), (cx, cy + 11), (cx - 9, cy)], STEEL[0])
    c.poly([(cx, cy - 9), (cx + 7, cy), (cx, cy + 9), (cx - 7, cy)], ice[3])
    c.poly([(cx, cy - 9), (cx - 7, cy), (cx, cy)], ice[4])
    c.poly([(cx, cy + 9), (cx + 7, cy), (cx, cy)], ice[1])
    c.set(cx - 1, cy - 2, (255, 255, 255))
    return c


def make_back_twin():
    """쌍극 노심: Diagonal split fire (Blaze) & ice (Frost) dual-pole casing."""
    c = Canvas()
    fire = GLOW["red"]
    ice = GLOW["blue"]
    draw_fuel_rod_silhouette(c, accent_glow=fire[3], closed_back=True)

    # Diagonal split backplate: top-left warm copper/red, bottom-right cold frost/steel
    for y in range(22, 101):
        for x in range(14, 66):
            # Diagonal line from (65, 22) to (14, 100)
            side = (x - 14) / 51.0 + (y - 22) / 78.0
            if abs(side - 1.0) < 0.045:
                col = BRASS[4] if side < 1.0 else BRASS[1]
            elif side < 1.0:
                col = fire[0] if (x > 16 and y > 24) else fire[1]
            else:
                col = ice[0] if (x < 63 and y < 98) else ice[1]
            c.set(x, y, col)

    # Corner element pips
    c.circle(23, 33, 3, fire[3])
    c.set(22, 32, fire[4])
    c.circle(56, 88, 3, ice[3])
    c.set(55, 87, ice[4])

    # Central dual-pole brass medallion
    cx, cy = 40, 61
    c.circle(cx, cy, 18, STEEL[0])
    c.circle(cx, cy, 16, BRASS[3])
    c.circle_outline(cx, cy, 16, BRASS[5])
    for y in range(cy - 13, cy + 14):
        for x in range(cx - 13, cx + 14):
            if (x - cx) ** 2 + (y - cy) ** 2 <= 169:
                if (x - cx) + (y - cy) < -1:
                    c.set(x, y, fire[3] if (x - cx) < -2 else fire[2])
                elif (x - cx) + (y - cy) > 1:
                    c.set(x, y, ice[3] if (x - cx) > 2 else ice[2])
                else:
                    c.set(x, y, BRASS[4])
    # Opposing core pips inside medallion
    c.circle(cx - 5, cy - 5, 2, fire[4])
    c.circle(cx + 5, cy + 5, 2, ice[4])
    return c


def make_back_collapse():
    """붕괴 노심: Scorched dark reactor casing cracked by a glowing molten fissure & skull emblem."""
    c = Canvas()
    fire = GLOW["red"]
    draw_fuel_rod_silhouette(c, accent_glow=fire[2], closed_back=True)
    draw_steel_backplate(c, STEEL, hazard=False)

    # Darken plate to scorched iron
    for y in range(23, 100):
        for x in range(15, 65):
            r, g, b, _ = c.get(x, y)
            c.set(x, y, (max(8, r - 18), max(8, g - 22), max(10, b - 24)))

    # Glowing molten vertical fissure running top to bottom
    fissure = [(40, 22), (37, 34), (42, 46), (39, 61), (43, 76), (38, 88), (41, 100)]
    for a, b in zip(fissure, fissure[1:]):
        c.line(a[0], a[1], b[0], b[1], fire[1], thickness=5)
        c.line(a[0], a[1], b[0], b[1], fire[2], thickness=3)
        c.line(a[0], a[1], b[0], b[1], fire[4], thickness=1)
    # Side branch cracks
    c.line(37, 34, 24, 39, fire[2], thickness=2)
    c.line(42, 46, 56, 43, fire[2], thickness=2)
    c.line(43, 76, 57, 81, fire[2], thickness=2)
    c.line(38, 88, 23, 85, fire[2], thickness=2)

    # Central brass-rimmed meltdown skull medallion
    cx, cy = 40, 61
    c.circle(cx, cy, 17, STEEL[0])
    c.circle_outline(cx, cy, 17, BRASS[2])
    c.circle(cx, cy, 14, fire[0])

    # Crisp pixel skull
    c.circle(cx, cy - 2, 9, fire[3])
    c.circle(cx, cy - 3, 7, fire[4])
    c.rect(cx - 5, cy + 4, cx + 5, cy + 10, fire[3])
    # Eye sockets & nose
    c.rect(cx - 5, cy - 3, cx - 2, cy, STEEL[0])
    c.rect(cx + 2, cy - 3, cx + 5, cy, STEEL[0])
    c.set(cx - 4, cy - 2, (255, 255, 255))
    c.set(cx + 3, cy - 2, (255, 255, 255))
    c.rect(cx - 1, cy + 1, cx + 1, cy + 3, STEEL[0])
    # Teeth slits
    for tx in (cx - 3, cx, cx + 3):
        c.vline(tx, cy + 6, cy + 10, STEEL[0])
    return c


BACK_BUILDERS = {
    "core": make_back_core,
    "coolant": make_back_coolant,
    "surge": make_back_surge,
    "scrap": make_back_scrap,
    "glass": make_back_glass,
    "twin": make_back_twin,
    "collapse": make_back_collapse,
}


def with_shadow(image, offset=3, alpha=150):
    """A hard shadow in the picture itself: the page would cast one from the box, not from the capsule."""
    under = Image.new("RGBA", image.size, (0, 0, 0, 0))
    dark = Image.new("RGBA", image.size, (4, 7, 11, alpha))
    under.paste(dark, (offset, offset), image.getchannel("A").point(lambda a: 255 if a > 127 else 0))
    under.alpha_composite(image)
    return under


def save(image, name):
    path = ART / name
    path.parent.mkdir(parents=True, exist_ok=True)
    image.resize((image.width * 4, image.height * 4), Image.NEAREST).save(path, optimize=True)


def main():
    for color in FILLERS:
        for num in range(10):
            save(with_shadow(make_number_card(color, num).to_image()), f"cards/{color}-{num}.png")
    for num in range(10):
        save(make_digit(num).to_image(), f"cards/digit-{num}.png")
    for name in ENHANCEMENTS:
        save(make_enhancement(name).to_image(), f"finish/enh-{name}.png")
    for name in COATINGS:
        save(film(name).to_image(), f"finish/coat-{name}.png")
    for name, build in BACK_BUILDERS.items():
        save(with_shadow(build().to_image()), f"backs/{name}.png")


if __name__ == "__main__":
    main()
