#!/usr/bin/env python3
"""Generate chunky pixel-art number card frames for DECK MAYHEM.

Draws each of the 4 suit frames on an 80x120 pixel grid with a limited palette
(<= 14 colors per card, zero anti-aliasing, transparent notched corners) and
upscales x4 with NEAREST to 320x480.
"""

from __future__ import annotations

import math
from pathlib import Path
from PIL import Image

W, H = 80, 120
SCALE = 4
ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = ROOT / "public" / "art"

TRANSPARENT = (0, 0, 0, 0)
OUTLINE = (11, 14, 20, 255)

# Shared steel frame palette (matches MOD cards: redline, blue-buffer, green-loop)
STEEL_HI = (176, 196, 210, 255)
STEEL_MID = (102, 122, 138, 255)
STEEL_DARK = (52, 65, 78, 255)

# Each suit uses at most 7 suit colors + 4 shared (outline + 3 steel) + transparent = 12 colors <= 14.
SUITS = {
    "red": {
        "plate": (48, 10, 16, 255),
        "deep": (122, 18, 28, 255),
        "mid": (184, 30, 36, 255),
        "bright": (235, 62, 46, 255),
        "accent": (255, 132, 54, 255),
        "hi": (255, 218, 92, 255),
        "border_a": (255, 118, 92, 255),
        "border_b": (204, 34, 40, 255),
    },
    "yellow": {
        "plate": (54, 34, 6, 255),
        "deep": (132, 86, 10, 255),
        "mid": (196, 136, 16, 255),
        "bright": (242, 190, 28, 255),
        "accent": (255, 228, 72, 255),
        "hi": (255, 250, 186, 255),
        "border_a": (255, 238, 120, 255),
        "border_b": (212, 148, 16, 255),
    },
    "green": {
        "plate": (9, 40, 20, 255),
        "deep": (16, 86, 42, 255),
        "mid": (28, 138, 66, 255),
        "bright": (48, 196, 94, 255),
        "accent": (110, 238, 124, 255),
        "hi": (200, 255, 178, 255),
        "border_a": (124, 246, 146, 255),
        "border_b": (26, 152, 74, 255),
    },
    "blue": {
        "plate": (11, 30, 58, 255),
        "deep": (18, 62, 124, 255),
        "mid": (28, 106, 192, 255),
        "bright": (52, 158, 238, 255),
        "accent": (122, 214, 255, 255),
        "hi": (218, 248, 255, 255),
        "border_a": (136, 224, 255, 255),
        "border_b": (32, 124, 216, 255),
    },
}


def set_px(px, x: int, y: int, color: tuple[int, int, int, int]) -> None:
    if 0 <= x < W and 0 <= y < H:
        px[x, y] = color


def fill_rect(px, x0: int, y0: int, x1: int, y1: int, color: tuple[int, int, int, int]) -> None:
    for y in range(max(0, y0), min(H, y1 + 1)):
        for x in range(max(0, x0), min(W, x1 + 1)):
            px[x, y] = color


def in_outer_card(x: int, y: int) -> bool:
    """Notched pixel card silhouette (2px corner cut)."""
    dx = min(x, W - 1 - x)
    dy = min(y, H - 1 - y)
    return (dx + dy) >= 2


def draw_steel_frame(px, pal: dict[str, tuple[int, int, int, int]]) -> None:
    """Draw chunky MOD-style steel frame, corner rivets, side pips, and dotted suit border."""
    # 1. Outer silhouette + steel bevel
    for y in range(H):
        for x in range(W):
            if not in_outer_card(x, y):
                px[x, y] = TRANSPARENT
                continue

            dx = min(x, W - 1 - x)
            dy = min(y, H - 1 - y)

            # Outer 1px dark outline
            if dx == 0 or dy == 0 or (dx + dy == 2):
                px[x, y] = OUTLINE
                continue

            # Steel frame body (thickness 3px: indices 1..3)
            if x <= 3 or x >= W - 4 or y <= 3 or y >= H - 4:
                # Top & left lighter bevel, bottom & right darker bevel
                if x == 1 or y == 1:
                    px[x, y] = STEEL_HI if (x < W - 4 and y < H - 4) else STEEL_MID
                elif x == W - 2 or y == H - 2:
                    px[x, y] = STEEL_DARK
                elif x == 2 or y == 2:
                    px[x, y] = STEEL_MID
                else:
                    px[x, y] = STEEL_DARK if (x >= W - 4 or y >= H - 4) else STEEL_MID
                continue

            # Inner separator outline at index 4
            if x == 4 or x == W - 5 or y == 4 or y == H - 5:
                px[x, y] = OUTLINE
                continue

            # Dotted suit-colored inner border at index 5
            if x == 5 or x == W - 6 or y == 5 or y == H - 6:
                if (x in (5, W - 6)) and (y in (5, H - 6)):
                    px[x, y] = OUTLINE
                else:
                    dash = ((x + y) // 2) % 2 == 0
                    px[x, y] = pal["border_a"] if dash else pal["border_b"]
                continue

            # 1px dark outline inside dotted border at index 6
            if x == 6 or x == W - 7 or y == 6 or y == H - 7:
                px[x, y] = OUTLINE
                continue

    # Corner steel brackets & rivets (matches MOD cards)
    for cx, cy in ((2, 2), (W - 3, 2), (2, H - 3), (W - 3, H - 3)):
        set_px(px, cx, cy, OUTLINE)
        # Bright highlight pixel on inner corner of bracket
        hx = cx + (1 if cx < W // 2 else -1)
        hy = cy + (1 if cy < H // 2 else -1)
        set_px(px, hx, hy, STEEL_HI)

    # Top & bottom center notch accents on steel frame
    for ny in (1, 2, H - 3, H - 2):
        set_px(px, W // 2 - 1, ny, STEEL_HI)
        set_px(px, W // 2, ny, STEEL_HI)
    set_px(px, W // 2 - 2, 1, OUTLINE)
    set_px(px, W // 2 + 1, 1, OUTLINE)
    set_px(px, W // 2 - 2, H - 2, OUTLINE)
    set_px(px, W // 2 + 1, H - 2, OUTLINE)

    # Side notches (like MOD cards)
    for sy in (36, 60, 84):
        for sx in (1, 2):
            set_px(px, sx, sy, STEEL_HI)
            set_px(px, sx, sy + 1, OUTLINE)
        for sx in (W - 3, W - 2):
            set_px(px, sx, sy, STEEL_HI)
            set_px(px, sx, sy + 1, OUTLINE)


def draw_field_base(px, pal: dict[str, tuple[int, int, int, int]]) -> None:
    """Saturated suit field with subtle pixel dithering near edges."""
    for y in range(7, H - 7):
        for x in range(7, W - 7):
            # Bright saturated middle, slightly deeper top/bottom via 2x2 Bayer dither
            dist_v = abs(y - H // 2) / (H / 2)
            bayer = ((x & 1) * 2 + (y & 1)) / 4.0
            if dist_v > 0.72 + bayer * 0.16:
                px[x, y] = pal["deep"]
            elif dist_v < 0.34 - bayer * 0.12:
                px[x, y] = pal["bright"]
            else:
                px[x, y] = pal["mid"]


def draw_pattern_blaze(px, pal: dict[str, tuple[int, int, int, int]]) -> None:
    """Red BLAZE: rising flame tongues from the bottom + floating embers."""
    x0, x1 = 7, W - 8
    y0, y1 = 7, H - 8

    # Rising flame tongues from bottom with continuous dark outline
    tops: list[int] = []
    inners: list[int] = []
    cores: list[int] = []
    for x in range(x0, x1 + 1):
        nx = (x - x0) / (x1 - x0)
        edge_boost = 14 * (2 * abs(nx - 0.5)) ** 1.5
        w1 = math.sin(nx * math.pi * 5.0 + 0.5) * 9.5
        w2 = math.sin(nx * math.pi * 9.0 - 0.9) * 4.0
        flame_h = int(28 + edge_boost + w1 + w2)
        inner_h = int(18 + edge_boost * 0.6 + w1 * 0.72 + w2 * 0.45)
        core_h = int(10 + edge_boost * 0.35 + w1 * 0.4)
        tops.append(max(y0, y1 - flame_h))
        inners.append(max(y0, y1 - inner_h))
        cores.append(max(y0, y1 - core_h))

    for i, x in enumerate(range(x0, x1 + 1)):
        top_outer = tops[i]
        top_inner = inners[i]
        top_core = cores[i]
        prev_top = tops[i - 1] if i > 0 else top_outer
        next_top = tops[i + 1] if i + 1 < len(tops) else top_outer
        outline_end = max(top_outer, prev_top - 1, next_top - 1)

        for y in range(top_outer, y1 + 1):
            if y <= outline_end:
                px[x, y] = OUTLINE
            elif y >= top_core:
                px[x, y] = pal["hi"] if (y > top_core + 2 or (x + y) % 2 == 0) else pal["accent"]
            elif y >= top_inner:
                px[x, y] = pal["accent"]
            else:
                px[x, y] = pal["bright"]

    # Floating pixel embers in upper field & sides
    embers = [
        (36, 15, False), (48, 17, True), (62, 22, True), (28, 22, False),
        (13, 34, True), (65, 34, False), (11, 50, True), (67, 48, True),
        (13, 64, False), (65, 62, False),
    ]
    for ex, ey, big in embers:
        if big:
            set_px(px, ex, ey, pal["hi"])
            set_px(px, ex + 1, ey, pal["accent"])
            set_px(px, ex, ey + 1, pal["accent"])
            set_px(px, ex + 1, ey + 1, pal["bright"])
        else:
            set_px(px, ex, ey, pal["hi"])
            set_px(px, ex, ey + 1, pal["accent"])


def draw_bolt(px, points: list[tuple[int, int]], pal: dict[str, tuple[int, int, int, int]], thick: int = 2) -> None:
    """Draw a chunky pixel lightning polyline with dark shadow and bright core."""
    pts: list[tuple[int, int]] = []
    for (x0, y0), (x1, y1) in zip(points, points[1:]):
        steps = max(abs(x1 - x0), abs(y1 - y0), 1)
        for i in range(steps + 1):
            t = i / steps
            pts.append((round(x0 + (x1 - x0) * t), round(y0 + (y1 - y0) * t)))

    def in_field(x: int, y: int) -> bool:
        return 7 <= x <= W - 8 and 7 <= y <= H - 8

    # Shadow pass
    for x, y in pts:
        for oy in range(-thick, thick + 2):
            for ox in range(-thick, thick + 2):
                if abs(ox) + abs(oy) <= thick + 1 and in_field(x + ox, y + oy):
                    px[x + ox, y + oy] = pal["deep"]
    # Accent pass
    for x, y in pts:
        for oy in range(-thick + 1, thick):
            for ox in range(-thick + 1, thick):
                if in_field(x + ox, y + oy):
                    px[x + ox, y + oy] = pal["accent"]
    # Core highlight pass
    for x, y in pts:
        if in_field(x, y):
            px[x, y] = pal["hi"]
        if thick >= 2 and in_field(x + 1, y):
            px[x + 1, y] = pal["hi"]


def draw_pattern_volt(px, pal: dict[str, tuple[int, int, int, int]]) -> None:
    """Yellow VOLT: diagonal lightning zigzags across the field."""
    # Diagonal subtle stripes for extra non-color texture
    for y in range(7, H - 7):
        for x in range(7, W - 7):
            if ((x + y) // 8) % 2 == 0 and px[x, y] == pal["mid"]:
                px[x, y] = pal["bright"]

    # Main diagonal lightning bolts (top-right -> left, and right -> bottom-left)
    draw_bolt(px, [(70, 10), (54, 24), (60, 28), (38, 46), (44, 50), (12, 74)], pal, thick=2)
    draw_bolt(px, [(68, 48), (48, 66), (54, 70), (28, 92), (34, 96), (10, 111)], pal, thick=2)
    # Secondary corner fork bolts
    draw_bolt(px, [(24, 9), (16, 20), (22, 24), (10, 38)], pal, thick=1)
    draw_bolt(px, [(71, 82), (60, 94), (65, 98), (52, 111)], pal, thick=1)

    # Crisp electric sparks
    for sx, sy in ((30, 16), (64, 38), (14, 56), (66, 70), (20, 88), (46, 106)):
        set_px(px, sx, sy, pal["hi"])
        set_px(px, sx - 1, sy, pal["accent"])
        set_px(px, sx + 1, sy, pal["accent"])
        set_px(px, sx, sy - 1, pal["accent"])
        set_px(px, sx, sy + 1, pal["accent"])


def draw_bubble(px, cx: int, cy: int, r: int, pal: dict[str, tuple[int, int, int, int]]) -> None:
    """Draw a chunky pixel toxic bubble."""
    for y in range(cy - r - 1, cy + r + 2):
        for x in range(cx - r - 1, cx + r + 2):
            if not (7 <= x <= W - 8 and 7 <= y <= H - 8):
                continue
            d2 = (x - cx) ** 2 + (y - cy) ** 2
            if (r - 0.5) ** 2 <= d2 <= (r + 0.6) ** 2:
                px[x, y] = pal["accent"]
            elif d2 < (r - 0.5) ** 2:
                px[x, y] = pal["deep"]
    # Specular gleam top-left
    if 7 <= cx - max(1, r - 2) <= W - 8 and 7 <= cy - max(1, r - 2) <= H - 8:
        px[cx - max(1, r - 2), cy - max(1, r - 2)] = pal["hi"]


def draw_pattern_venom(px, pal: dict[str, tuple[int, int, int, int]]) -> None:
    """Green VENOM: organic bubbling toxic drips from the top + floating bubbles."""
    x0, x1 = 7, W - 8
    y0, y1 = 7, H - 8

    # Organic scalloped ooze curtain dripping from the top
    # Shorter on top-left (for corner rank clarity), deeper organic lobes across top/right
    lobes = [
        (13, 12, 4.5), (26, 22, 4.2), (38, 17, 4.0),
        (51, 24, 4.4), (65, 29, 4.6),
    ]
    bottoms: list[int] = []
    for x in range(x0, x1 + 1):
        depth = 7.0
        for lx, lh, lw in lobes:
            dist = abs(x - lx) / lw
            if dist < 1.35:
                # Smooth droplet curve
                depth = max(depth, 7.0 + lh * math.cos(min(dist, 1.0) * math.pi * 0.5) ** 1.4)
        bottoms.append(min(y1, y0 + int(round(depth))))

    for i, x in enumerate(range(x0, x1 + 1)):
        bot = bottoms[i]
        prev_b = bottoms[i - 1] if i > 0 else bot
        next_b = bottoms[i + 1] if i + 1 < len(bottoms) else bot
        outline_start = min(bot, prev_b + 1, next_b + 1)
        for y in range(y0, bot + 1):
            if y >= outline_start:
                px[x, y] = OUTLINE
            elif y >= bot - 2:
                px[x, y] = pal["bright"]
            else:
                px[x, y] = pal["accent"]

    # Specular slime highlights on the drip bulbs
    for lx, lh, _ in lobes:
        hy = y0 + int(lh) + 2
        if y0 + 2 <= hy <= y1 - 2:
            set_px(px, lx - 1, hy - 2, pal["hi"])
            set_px(px, lx - 1, hy - 1, pal["hi"])
            set_px(px, lx - 2, hy - 1, pal["hi"])

    # Detached falling toxic droplets below two lobes
    for dx, dy in ((26, 35), (65, 42)):
        for oy in (-2, -1, 0, 1, 2):
            for ox in (-2, -1, 0, 1, 2):
                d2 = ox * ox + oy * oy
                if d2 <= 2:
                    set_px(px, dx + ox, dy + oy, pal["accent"])
                elif d2 <= 5:
                    set_px(px, dx + ox, dy + oy, OUTLINE)
        set_px(px, dx - 1, dy, pal["hi"])

    # Bubbling toxic pool at bottom with continuous outline
    pool_tops: list[int] = []
    for x in range(x0, x1 + 1):
        pool_h = int(12 + 3 * math.sin(x * 0.35 + 1.0))
        pool_tops.append(y1 - pool_h)
    for i, x in enumerate(range(x0, x1 + 1)):
        pt = pool_tops[i]
        prev_pt = pool_tops[i - 1] if i > 0 else pt
        next_pt = pool_tops[i + 1] if i + 1 < len(pool_tops) else pt
        out_end = max(pt, prev_pt - 1, next_pt - 1)
        for y in range(pt, y1 + 1):
            if y <= out_end:
                px[x, y] = OUTLINE
            elif y <= pt + 2:
                px[x, y] = pal["accent"]
            else:
                px[x, y] = pal["bright"]

    # Floating bubbles around sides & bottom
    bubbles = [
        (13, 46, 3), (66, 56, 3), (12, 68, 4), (67, 74, 4),
        (14, 90, 3), (65, 92, 3), (11, 80, 2), (68, 46, 2),
    ]
    for bx, by, br in bubbles:
        draw_bubble(px, bx, by, br, pal)


def draw_shard(px, x0: int, y0: int, vx: float, vy: float, length: int, width: int, pal: dict[str, tuple[int, int, int, int]]) -> None:
    """Draw an angular faceted pixel ice shard from (x0, y0) along (vx, vy)."""
    norm = math.hypot(vx, vy) or 1.0
    ux, uy = vx / norm, vy / norm
    px_n, py_n = -uy, ux

    for step in range(length + 1):
        t = step / max(length, 1)
        half_w = width * (1.0 - t)
        cx = x0 + ux * step
        cy = y0 + uy * step
        span = int(math.ceil(half_w)) + 1
        for w in range(-span, span + 1):
            xx = round(cx + px_n * w)
            yy = round(cy + py_n * w)
            if not (7 <= xx <= W - 8 and 7 <= yy <= H - 8):
                continue
            aw = abs(w)
            if aw > half_w + 0.7:
                continue
            if aw > half_w - 0.3 or step == length:
                px[xx, yy] = OUTLINE
            elif w < 0:
                px[xx, yy] = pal["hi"] if aw <= max(1, half_w * 0.45) else pal["accent"]
            else:
                px[xx, yy] = pal["bright"]


def draw_pattern_frost(px, pal: dict[str, tuple[int, int, int, int]]) -> None:
    """Blue FROST: ice-crystal shards jutting from all 4 corners + frost glints."""
    # Subtle crystalline diamond lattice in background
    for y in range(7, H - 7):
        for x in range(7, W - 7):
            if ((x + y) % 10 == 0 or (x - y) % 10 == 0) and px[x, y] == pal["mid"]:
                px[x, y] = pal["bright"]

    # Corner ice-crystal shard clusters
    # Top-left
    draw_shard(px, 7, 7, 1.0, 1.1, 24, 5, pal)
    draw_shard(px, 7, 16, 1.0, 0.45, 16, 3, pal)
    draw_shard(px, 16, 7, 0.45, 1.0, 16, 3, pal)
    # Top-right
    draw_shard(px, W - 8, 7, -1.0, 1.1, 24, 5, pal)
    draw_shard(px, W - 8, 16, -1.0, 0.45, 16, 3, pal)
    draw_shard(px, W - 17, 7, -0.45, 1.0, 16, 3, pal)
    # Bottom-left
    draw_shard(px, 7, H - 8, 1.0, -1.35, 22, 5, pal)
    draw_shard(px, 7, H - 17, 1.0, -0.5, 14, 3, pal)
    # Bottom-right
    draw_shard(px, W - 8, H - 8, -1.0, -1.35, 22, 5, pal)
    draw_shard(px, W - 8, H - 17, -1.0, -0.5, 14, 3, pal)

    # Mid-side small icicle spikes
    draw_shard(px, 7, 58, 1.0, 0.0, 10, 3, pal)
    draw_shard(px, W - 8, 58, -1.0, 0.0, 10, 3, pal)

    # Crisp pixel frost glints (3x3 pluses)
    for fx, fy in ((40, 14), (28, 22), (52, 22), (13, 44), (66, 44), (13, 74), (66, 74), (40, 106)):
        set_px(px, fx, fy, pal["hi"])
        set_px(px, fx - 1, fy, pal["accent"])
        set_px(px, fx + 1, fy, pal["accent"])
        set_px(px, fx, fy - 1, pal["accent"])
        set_px(px, fx, fy + 1, pal["accent"])


def draw_center_plate(px, pal: dict[str, tuple[int, int, int, int]]) -> None:
    """Calm darker rounded pixel plate in the centre for strong number contrast."""
    x0, y0, x1, y1 = 17, 29, 62, 81
    notch = 4
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            dx = min(x - x0, x1 - x)
            dy = min(y - y0, y1 - y)
            if dx + dy < notch:
                continue
            # 1px dark outer border
            if dx == 0 or dy == 0 or dx + dy == notch:
                px[x, y] = OUTLINE
            # 1px subtle suit-colored inner rim
            elif dx == 1 or dy == 1 or dx + dy == notch + 1:
                px[x, y] = pal["bright"] if (y < (y0 + y1) // 2 and x < x1 - 1) else pal["deep"]
            # 1px inner dark recess
            elif dx == 2 or dy == 2 or dx + dy == notch + 2:
                px[x, y] = OUTLINE
            else:
                px[x, y] = pal["plate"]


def draw_bottom_name_plate(px, pal: dict[str, tuple[int, int, int, int]]) -> None:
    """Compact recessed pixel bar at the bottom for the suit name strip."""
    x0, y0, x1, y1 = 14, 96, 65, 109
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            dx = min(x - x0, x1 - x)
            dy = min(y - y0, y1 - y)
            if dx + dy < 2:
                continue
            if dx == 0 or dy == 0 or dx + dy == 2:
                px[x, y] = OUTLINE
            elif dy == 1:
                px[x, y] = pal["deep"] if y == y0 + 1 else pal["plate"]
            else:
                px[x, y] = pal["plate"]


def build_card(suit: str) -> Image.Image:
    pal = SUITS[suit]
    img = Image.new("RGBA", (W, H), TRANSPARENT)
    px = img.load()

    draw_field_base(px, pal)

    if suit == "red":
        draw_pattern_blaze(px, pal)
    elif suit == "yellow":
        draw_pattern_volt(px, pal)
    elif suit == "green":
        draw_pattern_venom(px, pal)
    elif suit == "blue":
        draw_pattern_frost(px, pal)

    draw_center_plate(px, pal)
    draw_bottom_name_plate(px, pal)
    draw_steel_frame(px, pal)

    # Verify palette budget
    colors = set(img.get_flattened_data())
    assert len(colors) <= 14, f"{suit} has {len(colors)} colors (max 14)"

    return img.resize((W * SCALE, H * SCALE), Image.Resampling.NEAREST)


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    for suit in ("red", "yellow", "green", "blue"):
        out = build_card(suit)
        out_path = OUT_DIR / f"card-frame-{suit}.png"
        out.save(out_path)
        unique_colors = len(set(out.get_flattened_data()))
        print(f"wrote {out_path} ({out.size[0]}x{out.size[1]}, {unique_colors} colors)")
        if suit == "red":
            v1_path = OUT_DIR / "deck-mayhem-card-frame-v1.png"
            out.save(v1_path)
            print(f"wrote {v1_path}")


if __name__ == "__main__":
    main()
