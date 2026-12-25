"""Draws the fuel capsules of MELTDOWN: number cards, their digits, enhancement caps, and deck backs.

    python scripts/capsule-art/make.py      (needs Pillow and numpy)

Everything is drawn on 80x120 logical pixels and saved at that size; the page scales it up.
"""
import math
import random
from pathlib import Path
from PIL import Image
from px import (
    Canvas, W, H, STEEL, BRASS, COPPER, GLASS_BG, ELEMS, OUTLINE, CREAM_HI,
    hex2rgb, rgb_ramp, draw_rivet, draw_small_rivet, draw_brass_plate,
    draw_fuel_rod_silhouette, draw_glass_overlay, draw_big_digit,
)

ART = Path(__file__).resolve().parents[2] / "public" / "art"


def fill_height(num):
    """Map card number to tube fill height (tube interior is y=22..100, height=78px).
    1 -> 12px (low), 5 -> 40px (half), 9 -> 68px (near top), 0 -> 78px (full to brim!).
    """
    if num == 0:
        return 78
    return int(round(12 + (num - 1) * (56.0 / 8.0)))


# ---------------------------------------------------------------------------
# 1. ELEMENT FILLERS (distinct shapes + dramatic 1 -> 5 -> 9 -> 0 progression)
# ---------------------------------------------------------------------------

def fill_red(c, num):
    """Blaze / Fire: layered dancing flame tongues, rising embers, white-hot core at high numbers."""
    rng = random.Random(101 + num * 37)
    ramp = ELEMS["red"]["ramp"]
    hot = ELEMS["red"]["hot"]
    y_bot, y_top = 100, 22
    fh = fill_height(num)
    surf_y = y_bot - fh
    is_zero = (num == 0)

    # Warm heat haze above flames
    haze_top = max(y_top, surf_y - (18 if not is_zero else 0))
    for y in range(haze_top, y_bot + 1):
        for x in range(14, 66):
            if y < surf_y:
                lvl = (1.0 - (surf_y - y) / 18.0) * (0.28 + 0.03 * num)
                if c.dither_check(x, y, lvl):
                    c.set(x, y, ELEMS["red"]["tint"])

    # Flame tongues: number of peaks and amplitude grow with num
    freq1 = 0.22 + (num % 3) * 0.04
    freq2 = 0.48 + (num % 4) * 0.05
    phase1 = num * 1.13
    phase2 = num * 2.41
    amp = 2.0 + (num if num > 0 else 6) * 0.65

    for x in range(14, 66):
        nx = (x - 40.0) / 26.0
        if is_zero:
            flame_top = y_top
        else:
            arch = 1.0 - (0.36 if num <= 3 else (0.22 if num <= 6 else 0.10)) * (nx * nx)
            wave = math.sin(x * freq1 + phase1) * amp + math.cos(x * freq2 + phase2) * (amp * 0.45)
            flame_top = max(y_top, min(y_bot - 3, int(y_bot - fh * arch - wave)))

        span = max(1, y_bot - flame_top)
        for y in range(flame_top, y_bot + 1):
            h_norm = (y - flame_top) / span  # 0 at tip, 1 at bottom
            core_bias = 1.0 - (0.28 if is_zero else 0.42) * abs(nx)
            swirl = 0.09 * math.sin(x * 0.30 + y * 0.22 + phase1)
            val = h_norm * core_bias + swirl
            if is_zero:
                val += 0.22 * (1.0 - abs(nx))
            if val > 0.80 and (num >= 5 or is_zero):
                col = hot
            elif val > 0.60:
                col = ramp[4]
            elif val > 0.40:
                col = ramp[3]
            elif val > 0.22:
                col = ramp[2]
            elif val > 0.08:
                col = ramp[1]
            else:
                col = ramp[0]
            c.set(x, y, col)

    # Embers & sparks
    n_embers = 24 if is_zero else (2 + num * 2)
    for _ in range(n_embers):
        ex = rng.randint(16, 63)
        ey = rng.randint(y_top + 2, max(y_top + 4, surf_y + 6))
        c.set(ex, ey, hot if rng.random() > 0.45 else ramp[4])
        if is_zero and rng.random() > 0.5:
            c.set(ex, ey - 1, ramp[3])

    # Bottom glowing furnace bed
    c.hline(16, 63, y_bot, ramp[2])
    c.hline(22, 57, y_bot - 1, ramp[4] if (num >= 5 or is_zero) else ramp[3])


def fill_yellow(c, num):
    """Volt / Lightning: glowing golden Tesla discharge field + bottom brass coil + forked bolts."""
    rng = random.Random(202 + num * 41)
    ramp = ELEMS["yellow"]["ramp"]
    hot = ELEMS["yellow"]["hot"]
    y_bot, y_top = 100, 22
    fh = fill_height(num)
    surf_y = y_bot - fh
    is_zero = (num == 0)

    # Rich amber-gold ionized plasma column up to surf_y so yellow reads vividly at 63x95 px!
    # Above surf_y stays dark glass so 1 vs 5 vs 9 vs 0 fill height is unmistakable at a glance.
    for y in range(max(y_top, surf_y - 6), y_bot + 1):
        for x in range(14, 66):
            nx = abs((x - 40.0) / 26.0)
            if y < surf_y:
                lvl = (1.0 - (surf_y - y) / 6.0) * (1.0 - nx * 0.6) * 0.35
                if c.dither_check(x, y, lvl):
                    c.set(x, y, ramp[1])
            else:
                # Inside active charge zone: warm gold plasma core, deeper amber at edges
                h_norm = (y - surf_y) / max(1.0, float(y_bot - surf_y))
                intensity = (1.0 - nx * 0.72) * (0.55 + 0.45 * h_norm)
                if is_zero:
                    intensity += 0.25
                if intensity > 0.72:
                    c.set(x, y, ramp[3] if c.dither_check(x, y, 0.75) else ramp[2])
                elif intensity > 0.42:
                    c.set(x, y, ramp[2] if c.dither_check(x, y, 0.80) else ramp[1])
                elif intensity > 0.16:
                    c.set(x, y, ramp[1] if c.dither_check(x, y, 0.75) else ramp[0])
                else:
                    c.set(x, y, ramp[0])

    # Bottom Tesla emitter coil
    c.rect(31, y_bot - 5, 49, y_bot, BRASS[1])
    c.hline(32, 48, y_bot - 5, BRASS[4])
    c.hline(34, 46, y_bot - 3, COPPER[3])
    c.circle(40, y_bot - 9, 5, ramp[2])
    c.circle(40, y_bot - 9, 3, ramp[3])
    c.circle(39, y_bot - 10, 2, hot)

    # Top discharge terminal for 0 (overcharged!)
    if is_zero:
        c.rect(32, y_top, 48, y_top + 4, BRASS[1])
        c.hline(33, 47, y_top + 4, BRASS[4])
        c.circle(40, y_top + 8, 5, ramp[3])
        c.circle(40, y_top + 8, 3, hot)

    # Side brass electrodes proportional to height
    n_pairs = 1 if num <= 2 else (2 if num <= 5 else (3 if num <= 8 else 4))
    if is_zero:
        n_pairs = 4
    elec_ys = []
    for i in range(n_pairs):
        t = (i + 1) / (n_pairs + 0.25)
        ey = int(y_bot - 8 - t * max(8, fh - 10))
        ey = max(y_top + 6, min(y_bot - 9, ey))
        elec_ys.append(ey)
        c.rect(14, ey - 2, 17, ey + 2, BRASS[2])
        c.set(17, ey, hot)
        c.rect(62, ey - 2, 65, ey + 2, BRASS[2])
        c.set(62, ey, hot)

    def bolt(x0, y0, x1, y1, jagged=5, thick=True, steps=6):
        pts = [(x0, y0)]
        for i in range(1, steps):
            t = i / float(steps)
            px = max(16, min(63, x0 + (x1 - x0) * t + rng.randint(-jagged, jagged)))
            py = max(max(y_top + 2, surf_y), min(y_bot - 7, y0 + (y1 - y0) * t + rng.randint(-3, 3)))
            pts.append((px, py))
        pts.append((x1, y1))
        for a, b in zip(pts, pts[1:]):
            if thick:
                c.line(a[0], a[1], b[0], b[1], ramp[2], thickness=4)
                c.line(a[0], a[1], b[0], b[1], ramp[3], thickness=2)
            else:
                c.line(a[0], a[1], b[0], b[1], ramp[3], thickness=2)
            c.line(a[0], a[1], b[0], b[1], hot, thickness=1)

    if num == 1:
        # Bright localized arc bridge right above the bottom coil
        bolt(40, y_bot - 10, 17, elec_ys[0], jagged=3, thick=True, steps=4)
        bolt(40, y_bot - 10, 62, elec_ys[0], jagged=3, thick=True, steps=4)
    elif is_zero:
        # Massive central vertical plasma arc + furious side discharges
        bolt(40, y_bot - 10, 40, y_top + 8, jagged=7, thick=True, steps=9)
        bolt(40, y_bot - 10, 26, y_top + 8, jagged=8, thick=True, steps=8)
        bolt(40, y_bot - 10, 54, y_top + 8, jagged=8, thick=True, steps=8)
        for i, ey in enumerate(elec_ys):
            bolt(40, y_bot - 10 if i < 2 else y_top + 8, 17, ey, jagged=5, thick=(i % 2 == 0), steps=5)
            bolt(40, y_bot - 10 if i < 2 else y_top + 8, 62, ey, jagged=5, thick=(i % 2 == 1), steps=5)
        bolt(17, elec_ys[0], 62, elec_ys[-1], jagged=6, thick=False, steps=7)
        bolt(62, elec_ys[0], 17, elec_ys[-1], jagged=6, thick=False, steps=7)
    else:
        # Bold side-reaching lightning cage so bolts stay visible around the central digit!
        bolt(40, y_bot - 10, 17, elec_ys[-1], jagged=5, thick=True, steps=6)
        bolt(40, y_bot - 10, 62, elec_ys[-1], jagged=5, thick=True, steps=6)
        bolt(17, elec_ys[0], 62, elec_ys[-1], jagged=5, thick=(num >= 4), steps=6)
        if num >= 3:
            bolt(40, y_bot - 10, 22 + rng.randint(-3, 3), surf_y + 2, jagged=4, thick=(num >= 5), steps=5)
            bolt(40, y_bot - 10, 58 + rng.randint(-3, 3), surf_y + 2, jagged=4, thick=(num >= 5), steps=5)
        if num >= 6 and len(elec_ys) >= 2:
            bolt(62, elec_ys[0], 17, elec_ys[-1], jagged=5, thick=True, steps=6)
            bolt(17, elec_ys[-1], 62, elec_ys[-1], jagged=4, thick=False, steps=5)
        if num >= 8:
            bolt(17, elec_ys[1], 62, elec_ys[1], jagged=4, thick=True, steps=5)
            bolt(20, y_bot - 8, 22, surf_y + 2, jagged=4, thick=False, steps=6)
            bolt(60, y_bot - 8, 58, surf_y + 2, jagged=4, thick=False, steps=6)

    # Electric sparks
    n_sparks = 32 if is_zero else (5 + num * 2)
    for _ in range(n_sparks):
        sx = rng.randint(16, 63)
        sy = rng.randint(max(y_top + 2, surf_y - 4), y_bot - 6)
        c.set(sx, sy, hot if rng.random() > 0.35 else ramp[4])


def fill_green(c, num):
    """Venom / Bubbling Toxin: viscous green mutagen liquid, curved meniscus, rising bubbles & froth."""
    rng = random.Random(303 + num * 43)
    ramp = ELEMS["green"]["ramp"]
    hot = ELEMS["green"]["hot"]
    y_bot, y_top = 100, 22
    fh = fill_height(num)
    surf_y = y_bot - fh
    is_zero = (num == 0)

    # Toxic mist above liquid
    if not is_zero:
        for y in range(max(y_top, surf_y - 20), surf_y):
            for x in range(14, 66):
                dist = (surf_y - y) / 20.0
                if c.dither_check(x, y, max(0.0, (1.0 - dist) * (0.28 + 0.02 * num))):
                    c.set(x, y, ELEMS["green"]["tint"])

    # Liquid body with curved surface meniscus
    phase = num * 0.9
    wave_amp = 1.0 if num <= 2 else (1.8 if num <= 6 else 2.5)
    for x in range(14, 66):
        nx = (x - 40.0) / 26.0
        if is_zero:
            sy = y_top
        else:
            sy = int(surf_y + math.sin(x * 0.24 + phase) * wave_amp - 1.8 * (nx ** 4))
            sy = max(y_top, min(y_bot - 4, sy))
        span = max(1, y_bot - sy)
        for y in range(sy, y_bot + 1):
            depth = (y - sy) / span
            val = 1.0 - depth * 0.54 - abs(nx) * 0.42
            if is_zero:
                val += 0.14 * math.sin(x * 0.2 + y * 0.15)
            if not is_zero and y == sy and abs(nx + 0.28) < 0.36:
                col = hot
            elif not is_zero and y == sy:
                col = ramp[4]
            elif y <= sy + 2 or val > 0.56:
                col = ramp[3]
            elif val > 0.28:
                col = ramp[2]
            elif val > 0.08:
                col = ramp[1]
            else:
                col = ramp[0]
            c.set(x, y, col)

    # Pressurized foam froth at top for 9 and 0
    if num >= 8 or is_zero:
        for fx in range(17, 63, 5):
            fr = rng.randint(2, 4)
            fy = y_top + 2 if is_zero else max(y_top + 3, surf_y + rng.randint(-1, 2))
            c.circle(fx, fy, fr, ramp[4])
            c.circle(fx, fy, max(1, fr - 1), hot if rng.random() > 0.4 else ramp[3])

    # Submerged & rising bubbles (count and size scale with num)
    n_sub = 12 if is_zero else max(2, num + 1)
    for _ in range(n_sub):
        br = rng.randint(2, 4 if num <= 4 else 6)
        bx = rng.randint(18 + br, 61 - br)
        by_min = min(y_bot - br - 1, surf_y + br + 2)
        by_max = y_bot - br - 1
        if by_min <= by_max:
            by = rng.randint(by_min, by_max)
            c.circle(bx, by, br, ramp[1])
            c.circle_outline(bx, by, br, ramp[4] if is_zero else ramp[3])
            c.set(bx - max(1, br // 2), by - max(1, br // 2), hot)

    # Floating droplets / bursting bubbles above surface
    if not is_zero:
        n_float = 1 if num <= 2 else (2 + num // 2)
        for _ in range(n_float):
            br = rng.randint(1, 3)
            bx = rng.randint(18, 61)
            by = rng.randint(max(y_top + 4, surf_y - 14), max(y_top + 5, surf_y - 3))
            c.circle(bx, by, br, ramp[2])
            c.circle_outline(bx, by, br, ramp[4])
            c.set(bx - 1, by - 1, hot)


def fill_blue(c, num):
    """Frost / Ice Crystals: faceted angular crystal spires growing upward + frost stars."""
    rng = random.Random(404 + num * 47)
    ramp = ELEMS["blue"]["ramp"]
    hot = ELEMS["blue"]["hot"]
    y_bot, y_top = 100, 22
    fh = fill_height(num)
    surf_y = y_bot - fh
    is_zero = (num == 0)

    # Cold frost mist behind crystals
    for y in range(max(y_top, surf_y - 16), y_bot + 1):
        for x in range(14, 66):
            if y >= surf_y + 12 or is_zero:
                c.set(x, y, ramp[0])
            elif c.dither_check(x, y, max(0.0, (1.0 - (surf_y + 12 - y) / 28.0) * 0.45)):
                c.set(x, y, ELEMS["blue"]["tint"])

    # Build crystal spires proportional to num
    if num == 1:
        spires = [
            (28, y_bot, 24, y_bot - 11, 5),
            (41, y_bot, 40, y_bot - 15, 6),
            (53, y_bot, 56, y_bot - 10, 5),
        ]
    elif is_zero:
        # Solid packed cryo-cathedral reaching the very top brass cap!
        spires = [
            (22, y_bot, 15, y_top + 2, 7),
            (58, y_bot, 64, y_top + 2, 7),
            (32, y_bot, 27, y_top, 9),
            (48, y_bot, 53, y_top, 9),
            (40, y_bot, 40, y_top, 11),
            (29, y_bot, 22, y_top + 22, 8),
            (51, y_bot, 58, y_top + 24, 8),
            (40, y_bot, 42, y_top + 18, 9),
        ]
    else:
        # Dynamic multi-spire cluster scaling from 2..9
        n_spires = 4 if num <= 3 else (6 if num <= 6 else 8)
        spires = []
        # Outer flank spires
        spires.append((26, y_bot, 18 + rng.randint(-2, 2), surf_y + 8 + rng.randint(-2, 3), 6))
        spires.append((54, y_bot, 61 + rng.randint(-2, 2), surf_y + 9 + rng.randint(-2, 3), 6))
        # Tall central hero spire
        spires.append((40, y_bot, 40 + rng.randint(-4, 4), max(y_top + 2, surf_y - 3), 8 if num <= 5 else 9))
        # Mid flanking spires
        spires.append((33, y_bot, 28 + rng.randint(-3, 3), surf_y + 12 + rng.randint(-2, 3), 7))
        if n_spires >= 6:
            spires.append((47, y_bot, 52 + rng.randint(-3, 3), surf_y + 11 + rng.randint(-2, 3), 7))
            spires.append((40, y_bot, 43 + rng.randint(-3, 3), surf_y + 18, 8))
        if n_spires >= 8:
            spires.append((21, y_bot, 16, surf_y + 20, 5))
            spires.append((59, y_bot, 64, surf_y + 20, 5))

    for bx, by, tx, ty, hw in spires:
        ty = max(y_top, min(y_bot - 6, ty))
        dx, dy = tx - bx, ty - by
        length = max(1.0, math.hypot(dx, dy))
        px, py = -dy / length, dx / length
        sx, sy = tx - dx * 0.26, ty - dy * 0.26
        p_l = (sx + px * hw, sy + py * hw)
        p_r = (sx - px * hw, sy - py * hw)
        b_l = (bx + px * hw * 0.78, by)
        b_r = (bx - px * hw * 0.78, by)
        c.poly([(tx, ty), p_l, b_l, b_r, p_r], ramp[0])
        c.poly([(tx, ty), (bx, by), b_r, p_r], ramp[1])
        c.poly([(tx, ty), p_l, b_l, (bx, by)], ramp[3])
        c.line(tx, ty, bx, by, ramp[4])
        c.line(tx, ty, p_l[0], p_l[1], hot)
        c.set(tx, ty, hot)

    # Frozen rim-frost at bottom
    c.hline(16, 63, y_bot, ramp[2])
    c.hline(20, 58, y_bot - 1, ramp[3])
    c.hline(32, 48, y_bot - 1, ramp[4])

    # Frost crystal star glints in upper tube
    n_stars = 7 if is_zero else (2 + num // 2)
    for _ in range(n_stars):
        sx = rng.randint(19, 60)
        sy = rng.randint(y_top + 4, max(y_top + 6, surf_y + 6))
        c.set(sx, sy, hot)
        c.set(sx - 1, sy, ramp[3])
        c.set(sx + 1, sy, ramp[3])
        c.set(sx, sy - 1, ramp[3])
        c.set(sx, sy + 1, ramp[3])


FILLERS = {
    "red": fill_red,
    "yellow": fill_yellow,
    "green": fill_green,
    "blue": fill_blue,
}


# Stained glass: a nearly empty capsule must still show its element at a glance.
TINTED = {
    "red": rgb_ramp("#3a0a10", "#5a1218", "#7a1c1e"),
    "yellow": rgb_ramp("#3a2a06", "#5a420a", "#7a5a10"),
    "green": rgb_ramp("#06291a", "#0b4128", "#115a36"),
    "blue": rgb_ramp("#0a1f45", "#103264", "#184684"),
}


def tint_glass(c, color):
    dark, mid, light = TINTED[color]
    for x in range(14, 66):
        t = (x - 14) / 51.0
        c.vline(x, 22, 100, dark if (t < 0.14 or t > 0.86) else (light if 0.22 < t < 0.44 else mid))
    glow = ELEMS[color]["icon_mid"]
    c.hline(14, 65, 22, glow)
    c.vline(14, 22, 100, glow)
    c.vline(65, 22, 100, glow)


def make_number_card(color, num):
    """The capsule without its digit: that lies above coatings, on a layer of its own."""
    c = Canvas()
    draw_fuel_rod_silhouette(c, accent_glow=ELEMS[color]["glow"], closed_back=False)
    tint_glass(c, color)
    FILLERS[color](c, num)
    draw_glass_overlay(c, num=num, stress_cracks=(num == 0))
    return c


# What the glass sinks to behind the digit, and how far up the foot the fuel still glows.
MURK = {"red": (150, 30, 24), "yellow": (150, 104, 6), "green": (20, 116, 58), "blue": (24, 78, 170)}


def dim_glass(image, color):
    """The cream digit has to stand out at a glance, so what burns behind it goes dark and only the foot glows."""
    px = image.load()
    for y in range(22, 101):
        keep = 0.30 + 0.5 * min(1, max(0, (y - 84) / 14))
        for x in range(14, 66):
            r, g, b, a = px[x, y]
            px[x, y] = tuple(min(255, int(v * keep + m * 0.18)) for v, m in zip((r, g, b), MURK[color])) + (a,)
    return image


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
    cyan = ELEMS["blue"]["ramp"]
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
    c.circle(cx, cy, 2, ELEMS["red"]["ramp"][3])
    c.set(cx - 1, cy - 1, (255, 255, 255))
    return c


def make_back_coolant():
    """냉각 노심: Frosted blue-steel manifold with cooling fins & glowing cyan coolant droplet."""
    c = Canvas()
    frost = ELEMS["blue"]["ramp"]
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
    volt = ELEMS["yellow"]["ramp"]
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
    rust = rgb_ramp("#21120b", "#4f2614", "#8a4420", "#c26c34", "#f0a663")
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
    ice = rgb_ramp("#142230", "#29445c", "#507896", "#8dbbd4", "#e3f7ff")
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
    fire = ELEMS["red"]["ramp"]
    ice = ELEMS["blue"]["ramp"]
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
    fire = ELEMS["red"]["ramp"]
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
    image.save(path, optimize=True)


def main():
    for color in FILLERS:
        for num in range(10):
            save(dim_glass(with_shadow(make_number_card(color, num).to_image()), color), f"cards/{color}-{num}.png")
    for num in range(10):
        save(make_digit(num).to_image(), f"cards/digit-{num}.png")
    for name in ENHANCEMENTS:
        save(make_enhancement(name).to_image(), f"finish/enh-{name}.png")
    for name, build in BACK_BUILDERS.items():
        save(with_shadow(build().to_image()), f"backs/{name}.png")


if __name__ == "__main__":
    main()
