#!/usr/bin/env python3
"""Generate pixel-art booster packs, core-equipment vouchers, pattern cards,
and deck-work cards for MELTDOWN.

Outputs:
  - public/art/packs/<id>.png      72x104 -> 4x NEAREST = 288x416
  - public/art/vouchers/<id>.png   64x88  -> 4x NEAREST = 256x352
  - public/art/patterns/<id>.png   80x120 -> 4x NEAREST = 320x480
  - public/art/works/<id>.png      80x120 -> 4x NEAREST = 320x480
"""

from __future__ import annotations

import math
import tempfile
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

REPO_ROOT = Path(__file__).resolve().parent.parent
PACKS_DIR = REPO_ROOT / "public" / "art" / "packs"
VOUCHERS_DIR = REPO_ROOT / "public" / "art" / "vouchers"
PATTERNS_DIR = REPO_ROOT / "public" / "art" / "patterns"
WORKS_DIR = REPO_ROOT / "public" / "art" / "works"
MODS_DIR = REPO_ROOT / "public" / "art" / "mods"
FONTS_DIR = REPO_ROOT / "public" / "fonts"
SHOTS_DIR = REPO_ROOT.parent / "shots"

SCALE = 4
TRANSPARENT = (0, 0, 0, 0)
OUTLINE = "#0b0e14"

# Core 4 elements (matching make-card-frames.py)
ELEM = {
    "red":    ("#520d16", "#9c1923", "#e6392e", "#ff8436", "#ffde66"),
    "blue":   ("#0c244a", "#1754a8", "#2d98eb", "#78d6ff", "#e0faff"),
    "green":  ("#09361a", "#167a3a", "#2ec45c", "#74f082", "#d4ffc2"),
    "yellow": ("#4d3006", "#a86e0c", "#ebae18", "#ffe448", "#fffcc2"),
    "violet": ("#1d0d38", "#471e80", "#8a3de6", "#cc78ff", "#f3d9ff"),
    "magenta":("#3b0a2b", "#8a165e", "#e62e9c", "#ff7acc", "#ffd6f0"),
    "cyan":   ("#072630", "#116173", "#20b2c9", "#6ef2ff", "#e0ffff"),
    "gold":   ("#4f3008", "#966010", "#d99b1e", "#ffd447", "#fff5b8"),
    "steel":  ("#161c24", "#2a3442", "#4b5b70", "#7c91ab", "#bdcfe0"),
}

_FONT_CACHE: dict[tuple[str, int], ImageFont.FreeTypeFont] = {}


def load_galmuri(bold: bool = True, size: int = 11) -> ImageFont.FreeTypeFont:
    key = ("bold" if bold else "reg", size)
    if key in _FONT_CACHE:
        return _FONT_CACHE[key]
    fname = "Galmuri11-Bold.woff2" if bold else "Galmuri11.woff2"
    cache_ttf = Path(tempfile.gettempdir()) / f"meltdown_{fname.replace('.woff2', '.ttf')}"
    if not cache_ttf.exists():
        from fontTools.ttLib import TTFont
        tt = TTFont(str(FONTS_DIR / fname))
        tt.flavor = None
        tt.save(str(cache_ttf))
    font = ImageFont.truetype(str(cache_ttf), size)
    _FONT_CACHE[key] = font
    return font


def hex_rgba(h: str, a: int = 255) -> tuple[int, int, int, int]:
    h = h.lstrip("#")
    return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16), a)


class PixelCanvas:
    def __init__(self, w: int, h: int) -> None:
        self.w = w
        self.h = h
        self.img = Image.new("RGBA", (w, h), TRANSPARENT)
        self.px = self.img.load()

    def set(self, x: int, y: int, color: str | tuple[int, int, int, int]) -> None:
        if 0 <= x < self.w and 0 <= y < self.h:
            self.px[x, y] = hex_rgba(color) if isinstance(color, str) else color

    def get(self, x: int, y: int) -> tuple[int, int, int, int]:
        if 0 <= x < self.w and 0 <= y < self.h:
            return self.px[x, y]
        return TRANSPARENT

    def rect(self, x0: int, y0: int, x1: int, y1: int, color: str | tuple[int, int, int, int], fill: bool = True) -> None:
        c = hex_rgba(color) if isinstance(color, str) else color
        if fill:
            for y in range(max(0, y0), min(self.h, y1 + 1)):
                for x in range(max(0, x0), min(self.w, x1 + 1)):
                    self.px[x, y] = c
        else:
            for x in range(x0, x1 + 1):
                self.set(x, y0, c)
                self.set(x, y1, c)
            for y in range(y0, y1 + 1):
                self.set(x0, y, c)
                self.set(x1, y, c)

    def dither_rect(self, x0: int, y0: int, x1: int, y1: int, c1: str, c2: str) -> None:
        col1, col2 = hex_rgba(c1), hex_rgba(c2)
        for y in range(max(0, y0), min(self.h, y1 + 1)):
            for x in range(max(0, x0), min(self.w, x1 + 1)):
                self.px[x, y] = col1 if (x + y) % 2 == 0 else col2

    def line(self, x0: int, y0: int, x1: int, y1: int, color: str, thickness: int = 1) -> None:
        c = hex_rgba(color)
        dx = abs(x1 - x0)
        dy = -abs(y1 - y0)
        sx = 1 if x0 < x1 else -1
        sy = 1 if y0 < y1 else -1
        err = dx + dy
        x, y = x0, y0
        r = thickness // 2
        while True:
            if thickness <= 1:
                self.set(x, y, c)
            else:
                for oy in range(-r, thickness - r):
                    for ox in range(-r, thickness - r):
                        self.set(x + ox, y + oy, c)
            if x == x1 and y == y1:
                break
            e2 = 2 * err
            if e2 >= dy:
                err += dy
                x += sx
            if e2 <= dx:
                err += dx
                y += sy

    def circle(self, cx: float, cy: float, r_out: float, color: str, r_in: float = -1.0) -> None:
        c = hex_rgba(color)
        ro2 = r_out * r_out
        ri2 = r_in * r_in if r_in >= 0 else -1.0
        for y in range(max(0, int(cy - r_out - 1)), min(self.h, int(cy + r_out + 2))):
            for x in range(max(0, int(cx - r_out - 1)), min(self.w, int(cx + r_out + 2))):
                d2 = (x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2
                if d2 <= ro2 and d2 >= ri2:
                    self.px[x, y] = c

    def ellipse(self, cx: float, cy: float, rx: float, ry: float, color: str, fill: bool = True, inner_ratio: float = 0.0) -> None:
        c = hex_rgba(color)
        for y in range(max(0, int(cy - ry - 1)), min(self.h, int(cy + ry + 2))):
            for x in range(max(0, int(cx - rx - 1)), min(self.w, int(cx + rx + 2))):
                nx = (x + 0.5 - cx) / max(0.5, rx)
                ny = (y + 0.5 - cy) / max(0.5, ry)
                d2 = nx * nx + ny * ny
                if fill:
                    if inner_ratio <= d2 <= 1.0:
                        self.px[x, y] = c
                else:
                    if 0.72 <= d2 <= 1.05:
                        self.px[x, y] = c

    def poly(self, pts: list[tuple[float, float]], color: str) -> None:
        c = hex_rgba(color)
        ys = [p[1] for p in pts]
        y_min = max(0, int(math.floor(min(ys))))
        y_max = min(self.h - 1, int(math.ceil(max(ys))))
        n = len(pts)
        for y in range(y_min, y_max + 1):
            yf = y + 0.5
            xs: list[float] = []
            for i in range(n):
                x0, y0 = pts[i]
                x1, y1 = pts[(i + 1) % n]
                if (y0 <= yf < y1) or (y1 <= yf < y0):
                    t = (yf - y0) / (y1 - y0)
                    xs.append(x0 + t * (x1 - x0))
            xs.sort()
            for k in range(0, len(xs) - 1, 2):
                for x in range(max(0, int(math.floor(xs[k]))), min(self.w, int(math.ceil(xs[k + 1])))):
                    self.px[x, y] = c

    def diamond(self, cx: int, cy: int, radius: int, color: str, fill: bool = True) -> None:
        c = hex_rgba(color)
        for y in range(cy - radius, cy + radius + 1):
            for x in range(cx - radius, cx + radius + 1):
                d = abs(x - cx) + abs(y - cy)
                if (fill and d <= radius) or (not fill and d == radius):
                    self.set(x, y, c)

    def star4(self, cx: int, cy: int, r: int, core: str, tip: str) -> None:
        self.set(cx, cy, core)
        for i in range(1, r + 1):
            col = core if i == 1 else tip
            self.set(cx + i, cy, col)
            self.set(cx - i, cy, col)
            self.set(cx, cy + i, col)
            self.set(cx, cy - i, col)

    def draw_text_kr(
        self,
        text: str,
        cx: int,
        y: int,
        color: str,
        shadow: str | None = OUTLINE,
        max_width: int = 60,
        space_w: int = 3,
    ) -> None:
        """Render crisp 1-bit non-antialiased Korean text using Galmuri11 regular (size 11)
        on ONE shared baseline (never cropping individual syllables vertically)."""
        font = load_galmuri(bold=False, size=11)

        def render_str_mask(s: str) -> tuple[Image.Image, int, int]:
            # Render onto a generous 1-bit canvas at fixed y=4 so baseline is identical for all strings
            tmp = Image.new("1", (max(16, len(s) * 14 + 8), 20), 0)
            d = ImageDraw.Draw(tmp)
            d.fontmode = "1"
            d.text((2, 4), s, font=font, fill=1)
            bb = tmp.getbbox()
            if bb is None:
                return tmp.crop((0, 4, 4, 16)), 0, 4
            # Keep fixed vertical slice y=4..16 (12px) so baseline never shifts!
            crop = tmp.crop((bb[0], 4, bb[2], 16))
            return crop, bb[0], crop.width

        full_mask, _, full_w = render_str_mask(text)
        if full_w <= max_width or " " not in text:
            parts = [full_mask]
            tot_w = full_w
        else:
            # Split only on spaces, keep each word as a single untouched string on the same baseline
            words = text.split(" ")
            parts = [render_str_mask(w)[0] for w in words]
            tot_w = sum(p.width for p in parts) + space_w * (len(parts) - 1)

        x_cur = cx - tot_w // 2
        c_rgba = hex_rgba(color)
        s_rgba = hex_rgba(shadow) if shadow else None

        for pass_idx in (0, 1):
            if pass_idx == 0 and s_rgba is None:
                continue
            xc = x_cur
            for idx, m in enumerate(parts):
                mpx = m.load()
                for gy in range(m.height):
                    for gx in range(m.width):
                        if mpx[gx, gy]:
                            if pass_idx == 0:
                                self.set(xc + gx, y + gy + 1, s_rgba)
                                self.set(xc + gx + 1, y + gy + 1, s_rgba)
                            else:
                                self.set(xc + gx, y + gy, c_rgba)
                xc += m.width
                if idx < len(parts) - 1:
                    xc += space_w

    def draw_pixel_badge(
        self,
        text: str,
        cx: int,
        cy: int,
        bg: str = "#9c1923",
        border: str = "#ffe054",
        fg: str = "#ffffff",
    ) -> None:
        """Draw a crisp MOD-card-style pixel pill badge with 5x7 pixel digits/symbols."""
        GLYPHS: dict[str, list[str]] = {
            "+": [".....", "..#..", "..#..", "#####", "..#..", "..#..", "....."],
            "-": [".....", ".....", ".....", "#####", ".....", ".....", "....."],
            "x": [".....", ".....", "#...#", ".#.#.", "..#..", ".#.#.", "#...#"],
            ".": [".....", ".....", ".....", ".....", ".....", ".##..", ".##.."],
            "%": ["##..#", "##.#.", "..#..", "..#..", ".#.##", "#..##", "....."],
            "0": [".###.", "#...#", "#..##", "#.#.#", "##..#", "#...#", ".###."],
            "1": ["..#..", ".##..", "..#..", "..#..", "..#..", "..#..", ".###."],
            "2": [".###.", "#...#", "....#", "..##.", ".#...", "#....", "#####"],
            "5": ["#####", "#....", "####.", "....#", "....#", "#...#", ".###."],
            "M": ["#...#", "##.##", "#.#.#", "#...#", "#...#", "#...#", "#...#"],
            "A": [".###.", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"],
            "X": ["#...#", "#...#", ".#.#.", "..#..", ".#.#.", "#...#", "#...#"],
        }
        # Trim empty columns for '.' so spacing is crisp
        glyph_imgs: list[list[str]] = []
        for ch in text:
            rows = GLYPHS[ch]
            if ch == ".":
                rows = [r[1:3] for r in rows]
            glyph_imgs.append(rows)
        text_w = sum(len(g[0]) for g in glyph_imgs) + max(0, len(glyph_imgs) - 1) * 1
        pill_w = max(24, text_w + 10)
        x0 = cx - pill_w // 2
        x1 = x0 + pill_w - 1
        y0 = cy - 6
        y1 = cy + 6

        # Rounded pill silhouette with 1px dark outline + bright border + recessed fill
        for py in range(y0, y1 + 1):
            for px in range(x0, x1 + 1):
                dx = min(px - x0, x1 - px)
                dy = min(py - y0, y1 - py)
                if dx + dy < 2:
                    continue
                if dx == 0 or dy == 0 or dx + dy == 2:
                    self.set(px, py, OUTLINE)
                elif dx == 1 or dy == 1 or dx + dy == 3:
                    self.set(px, py, border)
                else:
                    self.set(px, py, bg)

        # Draw pixel glyphs centered with 1px dark drop shadow
        gx0 = cx - text_w // 2
        gy0 = cy - 3
        for pass_idx in (0, 1):
            xc = gx0
            for rows in glyph_imgs:
                gw = len(rows[0])
                for r_i, row in enumerate(rows):
                    for c_i, ch in enumerate(row):
                        if ch == "#":
                            if pass_idx == 0:
                                self.set(xc + c_i + 1, gy0 + r_i + 1, OUTLINE)
                                self.set(xc + c_i, gy0 + r_i + 1, OUTLINE)
                            else:
                                self.set(xc + c_i, gy0 + r_i, fg)
                xc += gw + 1

    def outline_non_transparent(self, color: str = OUTLINE) -> None:
        """Add a 1px dark outline around all non-transparent pixels."""
        c = hex_rgba(color)
        to_set: list[tuple[int, int]] = []
        for y in range(self.h):
            for x in range(self.w):
                if self.px[x, y][3] == 0:
                    for nx, ny in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)):
                        if 0 <= nx < self.w and 0 <= ny < self.h and self.px[nx, ny][3] > 0:
                            to_set.append((x, y))
                            break
        for x, y in to_set:
            self.px[x, y] = c

    def save_scaled(self, out_path: Path, scale: int = SCALE) -> int:
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out = self.img.resize((self.w * scale, self.h * scale), Image.Resampling.NEAREST)
        out.save(out_path, format="PNG", optimize=True)
        return out_path.stat().st_size


class OffsetCanvas:
    """Thin proxy over PixelCanvas that shifts all drawing coordinates by (ox, oy)."""
    def __init__(self, base: PixelCanvas, ox: int, oy: int) -> None:
        self.base = base
        self.ox = ox
        self.oy = oy
        self.w = base.w
        self.h = base.h

    def set(self, x: int, y: int, color: str | tuple[int, int, int, int]) -> None:
        self.base.set(x + self.ox, y + self.oy, color)

    def rect(self, x0: int, y0: int, x1: int, y1: int, color: str | tuple[int, int, int, int], fill: bool = True) -> None:
        self.base.rect(x0 + self.ox, y0 + self.oy, x1 + self.ox, y1 + self.oy, color, fill=fill)

    def line(self, x0: int, y0: int, x1: int, y1: int, color: str, thickness: int = 1) -> None:
        self.base.line(x0 + self.ox, y0 + self.oy, x1 + self.ox, y1 + self.oy, color, thickness=thickness)

    def circle(self, cx: float, cy: float, r_out: float, color: str, r_in: float = -1.0) -> None:
        self.base.circle(cx + self.ox, cy + self.oy, r_out, color, r_in=r_in)

    def ellipse(self, cx: float, cy: float, rx: float, ry: float, color: str, fill: bool = True, inner_ratio: float = 0.0) -> None:
        self.base.ellipse(cx + self.ox, cy + self.oy, rx, ry, color, fill=fill, inner_ratio=inner_ratio)

    def poly(self, pts: list[tuple[float, float]], color: str) -> None:
        self.base.poly([(px + self.ox, py + self.oy) for px, py in pts], color)

    def diamond(self, cx: int, cy: int, radius: int, color: str, fill: bool = True) -> None:
        self.base.diamond(cx + self.ox, cy + self.oy, radius, color, fill=fill)

    def star4(self, cx: int, cy: int, r: int, core: str, tip: str) -> None:
        self.base.star4(cx + self.ox, cy + self.oy, r, core, tip)


# ══════════════════════════════════════════════════════════════════════════════
# BOOSTER PACKS (80 x 120 native -> 320 x 480, exact 2:3 ratio)
# ══════════════════════════════════════════════════════════════════════════════

PW, PH = 80, 120


def draw_mini_card(
    c: PixelCanvas,
    cx: float,
    cy: float,
    w: int,
    h: int,
    angle_deg: float,
    ramp: tuple[str, str, str, str, str],
    pip_color: str | None = None,
) -> None:
    """Draw a crisp rotated miniature pixel card with 1px dark outline."""
    rad = math.radians(angle_deg)
    ca, sa = math.cos(rad), math.sin(rad)
    hw, hh = w / 2.0, h / 2.0
    bound = int(math.hypot(hw, hh)) + 3

    # First pass: dark outline (+1px)
    for py in range(int(cy - bound), int(cy + bound + 1)):
        for px in range(int(cx - bound), int(cx + bound + 1)):
            dx, dy = px - cx, py - cy
            lx = dx * ca + dy * sa
            ly = -dx * sa + dy * ca
            if abs(lx) <= hw + 1.05 and abs(ly) <= hh + 1.05:
                if abs(lx) > hw - 0.1 or abs(ly) > hh - 0.1:
                    if abs(lx) + abs(ly) <= hw + hh + 1.2:
                        c.set(px, py, OUTLINE)

    # Second pass: card body & highlight
    for py in range(int(cy - bound), int(cy + bound + 1)):
        for px in range(int(cx - bound), int(cx + bound + 1)):
            dx, dy = px - cx, py - cy
            lx = dx * ca + dy * sa
            ly = -dx * sa + dy * ca
            if abs(lx) <= hw and abs(ly) <= hh:
                if lx < -hw + 1.3 or ly < -hh + 1.3:
                    col = ramp[3]
                elif lx > hw - 1.3 or ly > hh - 1.3:
                    col = ramp[0]
                elif abs(lx) <= hw * 0.42 and abs(ly) <= hh * 0.42:
                    col = pip_color if pip_color else ramp[4]
                else:
                    col = ramp[2] if (lx + ly) < 0 else ramp[1]
                c.set(px, py, col)


def draw_pack_sachet(
    c: PixelCanvas,
    foil: tuple[str, str, str, str, str],      # dark, mid_dark, mid, bright, hi
    crimp: tuple[str, str, str, str, str],     # crimp ramp
    banner_bg: str,
    banner_border: str,
    banner_hi: str,
    bulge: bool = False,
    holo: bool = False,
    hazard_crimp: bool = False,
) -> None:
    """Draw a rich metallic foil booster sachet (80x120, exact 2:3, <=2px transparent margin)
    with zig-zag crimps, tear notch, cylindrical side shading, diagonal foil sheen, and lower-third banner."""

    # Body x bounds along y (fills canvas width with at most 2px transparent margin)
    def body_bounds(y: int) -> tuple[int, int]:
        if y <= 13 or y >= 106:
            return (4, 75) if not bulge else (3, 76)
        t = (y - 14) / 91.0  # 0..1
        puff = math.sin(t * math.pi)
        extra = int(round(puff * (2.2 if bulge else 1.2)))
        x0 = (3 if not bulge else 2) - extra
        x1 = (76 if not bulge else 77) + extra
        return max(1, x0), min(PW - 2, x1)

    # 1. Top zig-zag teeth (y=1..4) and bottom zig-zag teeth (y=115..118)
    tx0, tx1 = body_bounds(7)
    for x in range(tx0, tx1 + 1):
        phase = (x - tx0) % 4
        th = (0, 1, 2, 1)[phase]
        top_y = 3 - th
        c.set(x, top_y - 1, OUTLINE)
        for yy in range(top_y, 5):
            col = crimp[4] if phase == 1 else (crimp[3] if phase == 2 else crimp[1])
            c.set(x, yy, col)
        bot_y = 116 + th
        c.set(x, bot_y + 1, OUTLINE)
        for yy in range(115, bot_y + 1):
            col = crimp[2] if phase == 1 else (crimp[1] if phase == 2 else crimp[0])
            c.set(x, yy, col)

    # 2. Top & bottom ribbed crimp bands (y=5..12 and y=107..114)
    for y in range(5, 13):
        for x in range(tx0, tx1 + 1):
            # Tear notch on upper-right crimp
            if x >= tx1 - 3 and y in (8, 9) and (x - (tx1 - 3)) >= (1 if y == 8 else 2):
                continue
            if hazard_crimp and ((x + y) // 4) % 2 == 0:
                col = "#161820" if y > 6 else "#2c303e"
            else:
                rib = (x - tx0) % 3
                if y == 5:
                    col = crimp[4] if rib == 0 else crimp[3]
                elif y == 12:
                    col = crimp[0]
                else:
                    col = crimp[3] if rib == 0 else (crimp[2] if rib == 1 else crimp[1])
            c.set(x, y, col)
        c.set(tx0 - 1, y, OUTLINE)
        if not (y in (8, 9)):
            c.set(tx1 + 1, y, OUTLINE)
        else:
            notch_x = tx1 - 2 if y == 8 else tx1 - 1
            c.set(notch_x, y, OUTLINE)

    for y in range(107, 115):
        for x in range(tx0, tx1 + 1):
            if hazard_crimp and ((x + y) // 4) % 2 == 0:
                col = "#14161d"
            else:
                rib = (x - tx0) % 3
                if y == 107:
                    col = crimp[3] if rib == 0 else crimp[2]
                elif y == 114:
                    col = crimp[0]
                else:
                    col = crimp[2] if rib == 0 else (crimp[1] if rib == 1 else crimp[0])
            c.set(x, y, col)
        c.set(tx0 - 1, y, OUTLINE)
        c.set(tx1 + 1, y, OUTLINE)

    # 3. Main foil pouch body (y=13..106)
    holo_cols = ("#59f0ff", "#ff6ee0", "#ffe45c", "#72ff9d")
    for y in range(13, 107):
        x0, x1 = body_bounds(y)
        w = x1 - x0 + 1
        c.set(x0 - 1, y, OUTLINE)
        c.set(x1 + 1, y, OUTLINE)
        for x in range(x0, x1 + 1):
            u = (x - x0) / max(1, w - 1)
            if y == 13 or y == 106:
                c.set(x, y, OUTLINE)
                continue
            if y == 14:
                c.set(x, y, foil[4] if u < 0.65 else foil[2])
                continue
            if y == 15:
                c.set(x, y, foil[3] if u < 0.5 else foil[1])
                continue
            if y == 105:
                c.set(x, y, foil[0])
                continue

            diag = (x + y) % 38
            is_sheen_main = (10 <= diag <= 14)
            is_sheen_thin = (17 <= diag <= 18)

            if x <= x0 + 1:
                col = foil[2]
            elif x <= x0 + 3:
                col = foil[4] if y < 70 else foil[3]
            elif x == x0 + 4:
                col = foil[3]
            elif x >= x1 - 1:
                col = foil[0]
            elif x >= x1 - 3:
                col = foil[1] if (y % 2 == 0 or x == x1 - 3) else foil[0]
            elif x == x1 - 4:
                col = foil[2] if y < 65 else foil[1]
            else:
                if holo and (is_sheen_main or is_sheen_thin):
                    band_idx = ((x + y) // 18) % len(holo_cols)
                    col = holo_cols[band_idx] if (is_sheen_main and (x + y) % 2 == 0) else foil[3]
                elif is_sheen_main:
                    col = foil[3] if (x + y) % 2 == 0 else foil[2]
                elif is_sheen_thin:
                    col = foil[3]
                else:
                    if u < 0.35 and y < 56:
                        col = foil[2]
                    elif u > 0.72 or y > 82:
                        col = foil[0] if (x + y) % 3 == 0 else foil[1]
                    else:
                        col = foil[1]
            c.set(x, y, col)

    if bulge:
        for yy in range(30, 80):
            x0, x1 = body_bounds(yy)
            if yy % 2 == 0:
                c.set(x0 + 5, yy, foil[4])
                c.set(x1 - 5, yy, foil[0])

    # 4. Subtle foil corner brackets (matching MELTDOWN backs/core.png language)
    for ox, oy, sx, sy in ((11, 19, 1, 1), (68, 19, -1, 1), (11, 80, 1, -1), (68, 80, -1, -1)):
        for i in range(6):
            c.set(ox + sx * i, oy, foil[3])
            c.set(ox, oy + sy * i, foil[3])
        c.set(ox + sx * 2, oy + sy * 2, foil[4])

    # 5. Lower-third Name Banner (y=84..102, spanning x=2..77 -> inner fill x=4..75 = 72px wide!)
    bx0, bx1 = 2, 77
    by0, by1 = 84, 102
    c.rect(bx0, by0, bx1, by1, OUTLINE, fill=True)
    c.rect(bx0 + 1, by0 + 1, bx1 - 1, by1 - 1, banner_border, fill=True)
    c.line(bx0 + 1, by0 + 1, bx1 - 1, by0 + 1, banner_hi)
    c.line(bx0 + 1, by0 + 1, bx0 + 1, by1 - 1, banner_hi)
    c.rect(bx0 + 2, by0 + 2, bx1 - 2, by1 - 2, banner_bg, fill=True)


def make_pack_standard() -> PixelCanvas:
    """기본 연료팩: fuel canister with the 4 elements glowing in its window. steel blue/orange."""
    base = PixelCanvas(PW, PH)
    foil = ("#122030", "#1e3752", "#2f5780", "#5a8ec0", "#a8d4f5")
    crimp = ("#5c260a", "#a34312", "#e66820", "#ff9947", "#ffd48a")
    draw_pack_sachet(base, foil, crimp, banner_bg="#101a26", banner_border="#cc5a18", banner_hi="#ffad5c")
    c = OffsetCanvas(base, 4, 8)

    # Subtle dark backing shadow behind canister
    c.ellipse(36, 44, 21, 23, "#0d1621", fill=True)

    # Top handle & pressure gauge
    c.rect(28, 16, 43, 22, OUTLINE, fill=True)
    c.rect(29, 17, 42, 21, "#4b5b70", fill=True)
    c.rect(31, 19, 40, 21, "#0d1621", fill=True)
    c.line(29, 17, 42, 17, "#bdcfe0")
    # Small pressure gauge dial on upper-left shoulder
    c.circle(21, 24, 4.0, OUTLINE)
    c.circle(21, 24, 2.8, "#bdcfe0")
    c.circle(21, 24, 1.8, "#101a26")
    c.line(21, 24, 22, 22, "#ff6836")

    # Curved domed orange shoulder collar
    c.poly([(24, 22), (47, 22), (51, 26), (51, 28), (20, 28), (20, 26)], OUTLINE)
    c.poly([(25, 23), (46, 23), (50, 26), (50, 27), (21, 27), (21, 26)], "#e66820")
    c.line(25, 23, 46, 23, "#ffd48a")
    c.line(22, 25, 36, 25, "#ff9947")

    # Main cylindrical steel canister body
    c.rect(20, 28, 51, 61, OUTLINE, fill=True)
    for y in range(29, 61):
        for x in range(21, 51):
            if x <= 23:
                col = "#7c91ab"
            elif x <= 26:
                col = "#bdcfe0"
            elif x >= 48:
                col = "#1a222e"
            elif x >= 44:
                col = "#2a3547"
            else:
                col = "#4b5b70"
            c.set(x, y, col)

    # Orange lower bumper band + base feet
    c.rect(20, 56, 51, 61, OUTLINE, fill=True)
    c.rect(21, 57, 50, 60, "#e66820", fill=True)
    c.line(21, 57, 50, 57, "#ffad5c")
    c.line(21, 60, 50, 60, "#7a2c0a")
    c.rect(23, 61, 48, 65, OUTLINE, fill=True)
    c.rect(24, 62, 47, 64, "#2f3b4d", fill=True)
    c.line(24, 62, 34, 62, "#7c91ab")

    # Recessed glass window housing the 4 glowing element cells (2x2)
    c.rect(24, 31, 47, 54, OUTLINE, fill=True)
    c.rect(25, 32, 46, 53, "#0b1017", fill=True)
    cells = [
        (27, 34, ELEM["red"]),
        (37, 34, ELEM["yellow"]),
        (27, 44, ELEM["blue"]),
        (37, 44, ELEM["green"]),
    ]
    for cx0, cy0, ramp in cells:
        c.rect(cx0, cy0, cx0 + 7, cy0 + 7, ramp[1], fill=True)
        c.rect(cx0 + 1, cy0 + 1, cx0 + 6, cy0 + 6, ramp[2], fill=True)
        c.rect(cx0 + 1, cy0 + 1, cx0 + 5, cy0 + 5, ramp[3], fill=True)
        c.rect(cx0 + 2, cy0 + 2, cx0 + 4, cy0 + 4, ramp[4], fill=True)
        c.set(cx0 + 2, cy0 + 2, "#ffffff")
    # Crossbar & crisp glass diagonal glare
    c.line(35, 32, 35, 53, "#4b5b70")
    c.line(36, 32, 36, 53, OUTLINE)
    c.line(25, 42, 46, 42, "#4b5b70")
    c.line(25, 43, 46, 43, OUTLINE)
    c.line(26, 33, 30, 33, "#ffffff")
    c.set(26, 34, "#ffffff")

    # Side clamp bolts
    for by in (34, 49):
        c.rect(17, by, 20, by + 3, OUTLINE, fill=True)
        c.rect(18, by + 1, 19, by + 2, "#ff9947", fill=True)
        c.rect(51, by, 54, by + 3, OUTLINE, fill=True)
        c.rect(52, by + 1, 53, by + 2, "#a34312", fill=True)

    base.draw_text_kr("기본 연료팩", PW // 2, 87, "#fff6e5", shadow=OUTLINE, max_width=68, space_w=3)
    return base


def make_pack_large() -> PixelCanvas:
    """대형 연료팩: bulging pack, a fan of number cards bursting out of a drum. orange/red."""
    base = PixelCanvas(PW, PH)
    foil = ("#3b0e0c", "#6e1c12", "#b83618", "#f06e24", "#ffc259")
    crimp = ("#47150a", "#8f2a10", "#d94f18", "#ff8e33", "#ffde7a")
    draw_pack_sachet(base, foil, crimp, banner_bg="#240a09", banner_border="#f06e24", banner_hi="#ffe07d", bulge=True, hazard_crimp=True)
    c = OffsetCanvas(base, 4, 8)

    # Bursting energy rays behind fan
    cx, cy = 36, 46
    for ang_deg in (-68, -40, -15, 15, 40, 68):
        rad = math.radians(ang_deg - 90)
        x1 = int(round(cx + 25 * math.cos(rad)))
        y1 = int(round(cy + 25 * math.sin(rad)))
        c.line(cx, cy, x1, y1, "#ffd966", thickness=1)

    # Larger, bolder fan of 5 elemental number cards bursting upward out of the drum
    fan = [
        (19, 39, -32, ELEM["blue"]),
        (27, 32, -16, ELEM["green"]),
        (36, 29, 0,   ELEM["yellow"]),
        (45, 32, 16,  ELEM["red"]),
        (53, 39, 32,  ELEM["blue"]),
    ]
    for fx, fy, ang, ramp in fan:
        draw_mini_card(c, fx, fy, 12, 18, ang, ramp, pip_color="#ffffff")

    # Heavy industrial fuel drum at the bottom (y=46..66)
    c.ellipse(36, 48, 18, 5, OUTLINE, fill=True)
    c.rect(18, 48, 54, 65, OUTLINE, fill=True)
    for y in range(49, 65):
        for x in range(19, 53):
            if x <= 22:
                col = "#ff9c42"
            elif x <= 26:
                col = "#ffd670"
            elif x >= 48:
                col = "#59150e"
            elif x >= 43:
                col = "#8c2314"
            else:
                col = "#cc4218"
            c.set(x, y, col)
    # Steel reinforcing ribs on drum
    for ry in (53, 60):
        c.line(18, ry, 54, ry, OUTLINE)
        c.line(19, ry + 1, 53, ry + 1, "#bdcfe0")
        c.line(19, ry + 2, 53, ry + 2, "#4b5b70")
    # Open dark rim of drum
    c.ellipse(36, 48, 17, 4, "#4b5b70", fill=True)
    c.ellipse(36, 48, 14, 2.5, "#1a0808", fill=True)
    # Hazard diamond emblem on drum front
    c.diamond(36, 57, 3, "#ffe448", fill=True)
    c.set(36, 57, "#141010")

    # Flying sparks
    for sx, sy in ((14, 24), (58, 23), (23, 19), (50, 20), (13, 44), (59, 43)):
        c.star4(sx, sy, 1, "#ffffff", "#ffe448")

    base.draw_text_kr("대형 연료팩", PW // 2, 87, "#fff6d6", shadow=OUTLINE, max_width=68, space_w=3)
    return base


def make_pack_premium() -> PixelCanvas:
    """농축 연료팩: glowing enriched crystal/fuel rod with radiation glow, holo rainbow foil. purple/gold."""
    base = PixelCanvas(PW, PH)
    foil = ("#160b2b", "#2d1454", "#4f228c", "#8342cc", "#c794ff")
    crimp = ("#593608", "#9e6610", "#e6a820", "#ffe054", "#fff9c4")
    draw_pack_sachet(base, foil, crimp, banner_bg="#140926", banner_border="#e6a820", banner_hi="#fff5a8", holo=True)
    c = OffsetCanvas(base, 4, 8)

    cx, cy = 36, 43
    # Deep dark-violet contrast aura behind the crystal so facets pop at 100px
    c.circle(cx, cy, 23, "#140826")
    c.circle(cx, cy, 19, "#2d1157")
    # Radiant golden radiation burst rays
    for ang_deg in range(0, 360, 45):
        rad = math.radians(ang_deg)
        length = 23 if ang_deg % 90 == 0 else 17
        c.line(cx, cy, int(round(cx + length * math.cos(rad))), int(round(cy + length * math.sin(rad))), "#e6a820", thickness=2)
        c.line(cx, cy, int(round(cx + (length - 2) * math.cos(rad))), int(round(cy + (length - 2) * math.sin(rad))), "#fff49c", thickness=1)

    # Tilted golden containment ring (back half)
    c.ellipse(cx, cy, 20, 8, OUTLINE, fill=False)
    c.ellipse(cx, cy, 19, 7, "#ffe054", fill=False)

    # Sharp faceted enriched crystal / fuel rod
    rod_out = [(36, 16), (47, 29), (47, 55), (36, 67), (25, 55), (25, 29)]
    c.poly(rod_out, OUTLINE)
    # Upper-left facet (bright cyan-white holo)
    c.poly([(36, 18), (26, 30), (26, 43), (36, 42)], "#78f5ff")
    c.poly([(36, 18), (28, 30), (36, 36)], "#ffffff")
    # Lower-left facet (electric teal-blue)
    c.poly([(26, 43), (26, 54), (36, 65), (36, 42)], "#20a4bd")
    # Upper-right facet (radiant gold)
    c.poly([(36, 18), (46, 30), (46, 43), (36, 42)], "#ffd447")
    c.poly([(36, 18), (44, 30), (36, 36)], "#fff5b8")
    # Lower-right facet (deep royal magenta)
    c.poly([(46, 43), (46, 54), (36, 65), (36, 42)], "#cc24b8")
    c.poly([(42, 46), (46, 54), (36, 65)], "#75148a")

    # Crisp dark facet ridge lines + bright core spine
    c.line(36, 18, 36, 65, "#ffffff")
    c.line(26, 42, 46, 42, "#fff5b8")
    c.diamond(36, 42, 4, "#ffffff", fill=True)

    # Golden containment clamps at top & bottom of crystal
    for ry in (27, 55):
        c.rect(24, ry, 48, ry + 3, OUTLINE, fill=True)
        c.rect(25, ry + 1, 47, ry + 2, "#ffd447", fill=True)
        c.line(25, ry + 1, 36, ry + 1, "#fff9c4")

    # Orbiting holo sparkle motes
    for sx, sy, col in ((15, 23, "#6ef2ff"), (57, 24, "#ff7acc"), (14, 59, "#ffe448"), (58, 57, "#72ff9d")):
        c.star4(sx, sy, 2, "#ffffff", col)

    base.draw_text_kr("농축 연료팩", PW // 2, 87, "#fff6b8", shadow=OUTLINE, max_width=68, space_w=3)
    return base


def make_pack_modifier() -> PixelCanvas:
    """코어 팩: a reactor core machine-heart with circuitry. violet/cyan."""
    base = PixelCanvas(PW, PH)
    foil = ("#120b24", "#221547", "#3a2378", "#6542b8", "#a885f0")
    crimp = ("#092d38", "#125c70", "#20a4bd", "#64e8ff", "#d4fcff")
    draw_pack_sachet(base, foil, crimp, banner_bg="#0e081f", banner_border="#20a4bd", banner_hi="#80f4ff")
    c = OffsetCanvas(base, 4, 8)

    cx, cy = 36, 44
    # Circuitry arteries branching from the machine-heart
    traces = [
        [(36, 44), (19, 44), (13, 38), (13, 22)],
        [(36, 44), (53, 44), (59, 38), (59, 22)],
        [(36, 44), (21, 53), (13, 53), (13, 64)],
        [(36, 44), (51, 53), (59, 53), (59, 64)],
        [(31, 25), (31, 18), (21, 18)],
        [(41, 25), (41, 18), (51, 18)],
        [(36, 60), (36, 66)],
    ]
    for tr in traces:
        for i in range(len(tr) - 1):
            c.line(tr[i][0], tr[i][1], tr[i + 1][0], tr[i + 1][1], "#176e85", thickness=2)
            c.line(tr[i][0], tr[i][1], tr[i + 1][0], tr[i + 1][1], "#5ef2ff", thickness=1)
        ex, ey = tr[-1]
        c.rect(ex - 1, ey - 1, ex + 1, ey + 1, "#ffe054", fill=True)

    # Upper valve pipes coming out of heart top (asymmetric reactor aorta pipes)
    c.rect(26, 20, 31, 28, OUTLINE, fill=True)
    c.rect(27, 21, 30, 27, "#7c91ab", fill=True)
    c.line(27, 21, 27, 27, "#e0faff")
    c.rect(40, 18, 45, 28, OUTLINE, fill=True)
    c.rect(41, 19, 44, 27, "#7c91ab", fill=True)
    c.line(41, 19, 41, 27, "#e0faff")
    c.rect(39, 21, 46, 23, "#e66820", fill=True)

    # Larger armored machine-heart silhouette
    heart_out = [
        (36, 64), (19, 48), (17, 36), (23, 26), (32, 26), (36, 31),
        (40, 26), (49, 26), (55, 36), (53, 48),
    ]
    c.poly(heart_out, OUTLINE)
    heart_body = [
        (36, 62), (21, 47), (19, 36), (24, 28), (32, 28), (36, 33),
        (40, 28), (48, 28), (53, 36), (51, 47),
    ]
    c.poly(heart_body, "#3b2c66")
    # Top-left metallic lobe highlight
    c.poly([(24, 28), (32, 28), (35, 33), (23, 42), (19, 36)], "#6e56ad")
    c.line(24, 28, 31, 28, "#d4c4ff")
    c.line(41, 28, 48, 28, "#9a82e0")

    # Gold pin contacts along left/right of heart
    for py in (34, 38, 42):
        c.rect(16, py, 19, py + 1, "#ffd447", fill=True)
        c.rect(53, py, 56, py + 1, "#d99b1e", fill=True)

    # Pulsing neon-cyan reactor core iris inside the heart
    c.diamond(cx, cy + 1, 11, OUTLINE, fill=True)
    c.diamond(cx, cy + 1, 9, "#147a94", fill=True)
    c.diamond(cx, cy + 1, 7, "#28c8e6", fill=True)
    c.diamond(cx, cy + 1, 5, "#85f7ff", fill=True)
    c.diamond(cx, cy + 1, 2, "#ffffff", fill=True)
    # Tiny dark iris notches
    for dx, dy in ((-4, 0), (4, 0), (0, -4), (0, 4)):
        c.set(cx + dx, cy + 1 + dy, "#147a94")

    base.draw_text_kr("코어 팩", PW // 2, 87, "#c8fcff", shadow=OUTLINE, max_width=68, space_w=3)
    return base


def make_pack_upgrade() -> PixelCanvas:
    """강화 팩: robotic arm / welding torch upgrading a card with sparks. teal/yellow."""
    base = PixelCanvas(PW, PH)
    foil = ("#092126", "#113d45", "#1c6773", "#36a6b5", "#8ce8f0")
    crimp = ("#523806", "#996c0c", "#e0a918", "#ffe042", "#fff9b0")
    draw_pack_sachet(base, foil, crimp, banner_bg="#091c21", banner_border="#e0a918", banner_hi="#fff078", hazard_crimp=True)
    c = OffsetCanvas(base, 4, 8)

    # Tilted bright gold-upgraded card in lower-right (pops strongly against teal)
    draw_mini_card(c, 44, 52, 18, 24, 12, ELEM["gold"], pip_color="#ffffff")
    # Glowing molten upgrade seam across the card
    c.line(37, 45, 50, 52, "#ff6e24", thickness=3)
    c.line(38, 45, 49, 51, "#fff8b8", thickness=1)

    # Chunky articulated robotic welding arm from top-left
    # Shoulder joint (top-left)
    c.circle(18, 24, 7.0, OUTLINE)
    c.circle(18, 24, 5.5, "#4b5b70")
    c.circle(18, 24, 3.2, "#ffe042")
    c.set(17, 23, "#ffffff")

    # Upper arm segment
    c.line(18, 24, 35, 24, OUTLINE, thickness=7)
    c.line(18, 24, 35, 24, "#4b5b70", thickness=5)
    c.line(19, 22, 34, 22, "#bdcfe0", thickness=1)

    # Elbow joint
    c.circle(36, 25, 5.5, OUTLINE)
    c.circle(36, 25, 4.0, "#7c91ab")
    c.circle(36, 25, 2.0, "#ffe042")

    # Forearm / welding torch angled down toward the card
    c.line(36, 25, 40, 39, OUTLINE, thickness=7)
    c.line(36, 25, 40, 39, "#e6a820", thickness=5)
    c.line(35, 26, 39, 38, "#fff078", thickness=1)
    # Torch nozzle tip
    c.poly([(36, 38), (43, 38), (42, 44), (38, 44)], OUTLINE)
    c.poly([(37, 39), (42, 39), (41, 43), (39, 43)], "#7c91ab")

    # Intense white-yellow welding arc & showering sparks
    c.circle(41, 45, 5.5, "#ff7724")
    c.circle(41, 45, 3.6, "#ffe448")
    c.circle(41, 45, 2.0, "#ffffff")

    spark_rays = [
        (41, 45, 25, 39), (41, 45, 27, 54), (41, 45, 20, 48),
        (41, 45, 56, 35), (41, 45, 59, 46), (41, 45, 50, 30),
    ]
    for x0, y0, x1, y1 in spark_rays:
        c.line(x0, y0, x1, y1, "#ffe448", thickness=1)
        c.set(x1, y1, "#ffffff")
    for sx, sy in ((21, 40), (24, 57), (56, 33), (59, 48), (52, 25)):
        c.star4(sx, sy, 1, "#ffffff", "#ffe448")

    # Bold '+' upgrade glint at top-right
    c.rect(52, 19, 55, 28, OUTLINE, fill=True)
    c.rect(49, 22, 58, 25, OUTLINE, fill=True)
    c.rect(53, 20, 54, 27, "#ffe448", fill=True)
    c.rect(50, 23, 57, 24, "#ffe448", fill=True)
    c.set(53, 23, "#ffffff")

    base.draw_text_kr("강화 팩", PW // 2, 87, "#fff6b0", shadow=OUTLINE, max_width=68, space_w=3)
    return base


def make_pack_pattern() -> PixelCanvas:
    """패턴 팩: orrery / constellation made of 5 linked cards with an up arrow. deep navy/cyan."""
    base = PixelCanvas(PW, PH)
    foil = ("#081021", "#102142", "#1b3a70", "#3368ab", "#7ab8f5")
    crimp = ("#0b2c40", "#16577a", "#2696c4", "#64dcff", "#d4f9ff")
    draw_pack_sachet(base, foil, crimp, banner_bg="#081224", banner_border="#28a8d4", banner_hi="#80ecff")
    c = OffsetCanvas(base, 4, 8)

    cx, cy = 36, 43
    # Brass-and-cyan star-chart orbital rings
    c.circle(cx, cy, 22.5, "#966010", r_in=21.2)
    c.circle(cx, cy, 21.6, "#d99b1e", r_in=21.0)
    c.circle(cx, cy, 14.0, "#245c91", r_in=13.0)
    # Tiny background stars
    for sx, sy in ((15, 20), (57, 19), (14, 62), (58, 61), (22, 65), (50, 64)):
        c.set(sx, sy, "#78d6ff")

    # 5 linked cards arranged in a constellation pentagon
    nodes = [
        (36, 23, ELEM["yellow"]),
        (54, 36, ELEM["red"]),
        (48, 57, ELEM["blue"]),
        (24, 57, ELEM["green"]),
        (18, 36, ELEM["cyan"]),
    ]
    for i in range(len(nodes)):
        x0, y0, _ = nodes[i]
        x1, y1, _ = nodes[(i + 1) % len(nodes)]
        c.line(x0, y0, x1, y1, "#20b2c9", thickness=2)
        c.line(x0, y0, x1, y1, "#a8f8ff", thickness=1)

    for nx, ny, ramp in nodes:
        draw_mini_card(c, nx, ny, 8, 11, 0, ramp, pip_color="#ffffff")

    # Bold glowing cyan UP arrow rising through the center of the orrery
    arrow_out = [(36, 28), (47, 40), (41, 40), (41, 57), (31, 57), (31, 40), (25, 40)]
    c.poly(arrow_out, OUTLINE)
    arrow_in = [(36, 30), (45, 39), (40, 39), (40, 56), (32, 56), (32, 39), (27, 39)]
    c.poly(arrow_in, "#28c8e6")
    arrow_hi = [(36, 32), (42, 39), (38, 39), (38, 54), (34, 54), (34, 39), (30, 39)]
    c.poly(arrow_hi, "#a8fbff")
    c.line(36, 33, 36, 52, "#ffffff")

    base.draw_text_kr("패턴 팩", PW // 2, 87, "#ccf8ff", shadow=OUTLINE, max_width=68, space_w=3)
    return base


def make_pack_pattern_large() -> PixelCanvas:
    """대형 패턴 팩: full galaxy ring of cards with double up arrow. navy/magenta."""
    base = PixelCanvas(PW, PH)
    foil = ("#0d0924", "#1d124a", "#371e7d", "#6735b8", "#b37aff")
    crimp = ("#470b36", "#8c1866", "#d92ea0", "#ff75d1", "#ffd6f2")
    draw_pack_sachet(base, foil, crimp, banner_bg="#120826", banner_border="#d92ea0", banner_hi="#ff8ce0", bulge=True)
    c = OffsetCanvas(base, 4, 8)

    cx, cy = 36, 43
    # Swirling galaxy nebula ellipse behind ring
    c.ellipse(cx, cy, 25, 16, "#26104d", fill=True)
    c.ellipse(cx, cy, 23, 14, "#8a1c8c", fill=False)
    c.ellipse(cx, cy, 17, 10, "#28a8d4", fill=False)

    # Galaxy ring of 8 tiny cards orbiting around the center (tilted wider so center is super clean)
    ring_ramps = [ELEM["red"], ELEM["yellow"], ELEM["cyan"], ELEM["magenta"],
                  ELEM["green"], ELEM["blue"], ELEM["yellow"], ELEM["magenta"]]
    for i in range(8):
        ang = math.radians(i * 45 + 22)
        rx = cx + 22.0 * math.cos(ang)
        ry = cy + 15.5 * math.sin(ang)
        if math.sin(ang) < 0:
            draw_mini_card(c, rx, ry, 7, 10, math.degrees(ang) * 0.15, ring_ramps[i])

    # Crisp stacked DOUBLE UP arrows (▲▲) surging cleanly through the galaxy core
    for top_y, col_m, col_hi in ((39, "#e62e9c", "#ffa8e6"), (25, "#ffd447", "#ffffff")):
        a_out = [(36, top_y), (46, top_y + 10), (41, top_y + 10), (41, top_y + 16),
                 (31, top_y + 16), (31, top_y + 10), (26, top_y + 10)]
        c.poly(a_out, OUTLINE)
        a_in = [(36, top_y + 2), (44, top_y + 9), (39, top_y + 9), (39, top_y + 14),
                (33, top_y + 14), (33, top_y + 9), (28, top_y + 9)]
        c.poly(a_in, col_m)
        c.line(36, top_y + 3, 36, top_y + 13, col_hi)
        c.line(35, top_y + 5, 37, top_y + 5, col_hi)

    # Front half of galaxy ring of cards
    for i in range(8):
        ang = math.radians(i * 45 + 22)
        rx = cx + 22.0 * math.cos(ang)
        ry = cy + 15.5 * math.sin(ang)
        if math.sin(ang) >= 0:
            draw_mini_card(c, rx, ry, 7, 10, math.degrees(ang) * 0.15, ring_ramps[i])

    # Starry glints
    for sx, sy in ((13, 20), (59, 21), (12, 62), (60, 60)):
        c.star4(sx, sy, 2, "#ffffff", "#ff75d1")

    base.draw_text_kr("대형 패턴 팩", PW // 2, 87, "#ffe6fa", shadow=OUTLINE, max_width=68, space_w=3)
    return base


def make_pack_catalyst() -> PixelCanvas:
    """촉매 팩: bubbling flask with an M mark and lightning cap. black/magenta/yellow."""
    base = PixelCanvas(PW, PH)
    foil = ("#101016", "#1d1b26", "#2f2c3d", "#4b4561", "#7e769c")
    crimp = ("#4d3606", "#9c6d0c", "#e6ac19", "#ffe042", "#fff9b0")
    draw_pack_sachet(base, foil, crimp, banner_bg="#140b1a", banner_border="#e62e9c", banner_hi="#ff80d4", hazard_crimp=True)
    c = OffsetCanvas(base, 4, 8)

    cx, cy = 36, 48
    # Magenta glow aura behind flask
    c.circle(cx, cy, 19.0, "#3b0a2b")
    c.circle(cx, cy, 16.5, "#6e124c")

    # Flask glass body (round bottom + neck)
    c.circle(cx, cy, 15.5, OUTLINE)
    c.rect(30, 26, 42, 36, OUTLINE, fill=True)
    c.rect(28, 25, 44, 28, OUTLINE, fill=True)
    c.circle(cx, cy, 14.0, "#191524")
    c.rect(31, 27, 41, 36, "#262036", fill=True)
    c.rect(29, 26, 43, 27, "#bdcfe0", fill=True)

    # Bubbling hot-magenta catalyst liquid in lower 65% of flask
    for y in range(44, 62):
        for x in range(21, 51):
            d = math.hypot(x + 0.5 - cx, y + 0.5 - cy)
            if d <= 13.5:
                if y <= 46:
                    col = "#ffa8e6"
                elif d > 11.0 and x > cx:
                    col = "#8a165e"
                elif x < cx - 3:
                    col = "#ff66c4"
                else:
                    col = "#e62e9c"
                c.set(x, y, col)

    # Glass specular reflection
    c.line(25, 41, 25, 51, "#e0f4ff")
    c.line(26, 39, 26, 44, "#ffffff")
    c.line(32, 29, 32, 35, "#a8c4db")

    # Rising bubbles inside neck & bubbling froth
    for bx, by, br in ((32, 41, 2.2), (40, 39, 1.8), (36, 33, 2.0), (28, 27, 1.6), (44, 28, 1.4)):
        c.circle(bx, by, br, "#ff80d4")
        c.set(int(bx - 1), int(by - 1), "#ffffff")

    # Razor-sharp pixel-art 'M' mark embossed on the flask belly
    m_px = [
        (30, 47), (30, 48), (30, 49), (30, 50), (30, 51), (30, 52), (30, 53), (30, 54), (30, 55), (30, 56),
        (31, 47), (31, 48), (31, 49), (31, 50), (31, 51), (31, 52), (31, 53), (31, 54), (31, 55), (31, 56),
        (41, 47), (41, 48), (41, 49), (41, 50), (41, 51), (41, 52), (41, 53), (41, 54), (41, 55), (41, 56),
        (42, 47), (42, 48), (42, 49), (42, 50), (42, 51), (42, 52), (42, 53), (42, 54), (42, 55), (42, 56),
        (32, 48), (32, 49), (33, 49), (33, 50), (34, 50), (34, 51), (35, 51), (35, 52), (36, 52), (36, 53),
        (37, 51), (37, 52), (38, 50), (38, 51), (39, 49), (39, 50), (40, 48), (40, 49),
    ]
    for mx, my in m_px:
        for ox, oy in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            c.set(mx + ox, my + oy, OUTLINE)
    for mx, my in m_px:
        c.set(mx, my, "#fff5a8" if my <= 50 else "#ffe042")

    # Bigger crackling yellow lightning-bolt cap/stopper on top of flask
    bolt_out = [(40, 13), (30, 22), (36, 22), (32, 31), (44, 21), (38, 21)]
    for ox, oy in ((-1, 0), (1, 0), (0, -1), (0, 1)):
        c.poly([(x + ox, y + oy) for x, y in bolt_out], OUTLINE)
    c.poly(bolt_out, "#ffe448")
    c.line(39, 15, 33, 21, "#ffffff")
    c.line(40, 22, 34, 28, "#ffffff")

    # Electric arcs around cap
    c.line(22, 20, 27, 23, "#ffe448")
    c.line(50, 19, 45, 23, "#ff7acc")
    c.set(21, 19, "#ffffff")
    c.set(51, 18, "#ffffff")

    base.draw_text_kr("촉매 팩", PW // 2, 87, "#ffe978", shadow=OUTLINE, max_width=68, space_w=3)
    return base


# ══════════════════════════════════════════════════════════════════════════════
# VOUCHERS / CORE EQUIPMENT PLATES (80 x 120 native -> 320 x 480, exact 2:3)
# ══════════════════════════════════════════════════════════════════════════════

VW, VH = 80, 120


def draw_voucher_plate(c: PixelCanvas, bay_tint: str = "#121720") -> None:
    """Draw the common gold-on-dark-steel notched equipment plate / ticket (80x120, <=2px margin)."""
    def in_plate(x: int, y: int) -> bool:
        if x < 2 or x > VW - 3 or y < 2 or y > VH - 3:
            return False
        dx = min(x - 2, (VW - 3) - x)
        dy = min(y - 2, (VH - 3) - y)
        if dx + dy < 4:
            return False
        # Left & right semi-circular ticket notches at y=60, r=5.0
        if math.hypot(x - 2, y - 60.0) < 5.2:
            return False
        if math.hypot(x - (VW - 3), y - 60.0) < 5.2:
            return False
        return True

    # 1. Fill dark steel plate body with top-left bevel lighting
    for y in range(VH):
        for x in range(VW):
            if not in_plate(x, y):
                continue
            near_tl = (not in_plate(x - 1, y)) or (not in_plate(x, y - 1))
            near_br = (not in_plate(x + 1, y)) or (not in_plate(x, y + 1))
            if near_tl:
                col = "#7c8fa3"
            elif near_br:
                col = "#1a2029"
            else:
                col = "#2b3442" if (y % 5 != 0) else "#344052"
            c.set(x, y, col)

    # 2. Outer 1px dark outline (at x=1 and x=78 => only 1px transparent margin!)
    c.outline_non_transparent(OUTLINE)

    # 3. Inner machined gold trim border hugging the notched plate
    for y in range(4, VH - 4):
        for x in range(4, VW - 4):
            if not in_plate(x, y):
                continue
            in2 = (in_plate(x - 2, y) and in_plate(x + 2, y) and in_plate(x, y - 2) and in_plate(x, y + 2))
            in4 = (in_plate(x - 4, y) and in_plate(x + 4, y) and in_plate(x, y - 4) and in_plate(x, y + 4))
            if in2 and not in4:
                is_tl = (x < VW // 2 and y < VH // 2)
                if not in_plate(x - 3, y) or not in_plate(x, y - 3):
                    col = "#ffe466" if is_tl else "#d99b1e"
                elif not in_plate(x + 3, y) or not in_plate(x, y + 3):
                    col = "#8c570c"
                else:
                    col = "#f2be1c" if (x + y) % 3 != 0 else "#d99b1e"
                c.set(x, y, col)

    # Top mounting slot (industrial tag detail)
    c.rect(31, 4, 48, 7, OUTLINE, fill=True)
    c.rect(32, 5, 47, 6, "#0d1117", fill=True)

    # 4. Expanded recessed dark icon bay (x=10..69, y=12..87 -> 60x76)
    c.rect(10, 12, 69, 87, OUTLINE, fill=True)
    c.rect(11, 13, 68, 86, bay_tint, fill=True)
    c.line(11, 13, 68, 13, "#0b0e14")
    c.line(11, 13, 11, 86, "#0b0e14")
    c.line(11, 86, 68, 86, "#3a4659")
    c.line(68, 13, 68, 86, "#3a4659")
    # Subtle workshop reticle dots + corner brackets inside bay
    for gy in range(20, 82, 10):
        for gx in range(16, 65, 10):
            c.set(gx, gy, "#222b38")
    for ox, oy, sx, sy in ((13, 15, 1, 1), (66, 15, -1, 1), (13, 84, 1, -1), (66, 84, -1, -1)):
        for i in range(4):
            c.set(ox + sx * i, oy, "#4b5b70")
            c.set(ox, oy + sy * i, "#4b5b70")

    # 5. Four chunky corner rivets
    for rx, ry in ((8, 8), (VW - 9, 8), (8, VH - 9), (VW - 9, VH - 9)):
        c.rect(rx - 1, ry - 1, rx + 1, ry + 1, OUTLINE, fill=True)
        c.set(rx, ry, "#9eb2c7")
        c.set(rx - 1, ry - 1, "#ffffff")


def make_voucher_spare_hand() -> PixelCanvas:
    """보조 점화기: igniter with a hand of cards. Badge: +1."""
    base = PixelCanvas(VW, VH)
    draw_voucher_plate(base, bay_tint="#1a1210")
    c = OffsetCanvas(base, 8, 13)

    # Larger fanned hand of 3 glowing cards rising from the igniter
    draw_mini_card(c, 21, 27, 11, 17, -24, ELEM["blue"], pip_color="#ffffff")
    draw_mini_card(c, 32, 23, 11, 17, 0,   ELEM["red"], pip_color="#ffffff")
    draw_mini_card(c, 43, 27, 11, 17, 24,  ELEM["yellow"], pip_color="#ffffff")

    # Spark igniter device at the base (y=40..59)
    c.rect(28, 37, 35, 42, OUTLINE, fill=True)
    c.rect(29, 38, 34, 41, "#ffd447", fill=True)
    c.rect(18, 41, 45, 58, OUTLINE, fill=True)
    c.rect(19, 42, 44, 57, "#4b5b70", fill=True)
    c.line(19, 42, 44, 42, "#bdcfe0")
    c.rect(21, 44, 42, 55, "#a82418", fill=True)
    c.rect(22, 45, 41, 50, "#ff7830", fill=True)
    c.rect(27, 48, 36, 53, OUTLINE, fill=True)
    c.rect(28, 49, 35, 52, "#ffe448", fill=True)
    c.set(29, 49, "#ffffff")
    for sx, sy in ((17, 37), (47, 37), (32, 35)):
        c.star4(sx, sy, 2, "#ffffff", "#ff8436")

    base.draw_pixel_badge("+1", VW // 2, 101, bg="#a82418", border="#ffe054", fg="#ffffff")
    return base


def make_voucher_spare_discard() -> PixelCanvas:
    """배출 펌프: pump with outflow arrow. Badge: +1."""
    base = PixelCanvas(VW, VH)
    draw_voucher_plate(base, bay_tint="#0e1821")
    c = OffsetCanvas(base, 8, 13)

    # Larger industrial exhaust pump cylinder on left-center
    c.rect(13, 25, 34, 57, OUTLINE, fill=True)
    for y in range(26, 57):
        for x in range(14, 34):
            col = "#7c91ab" if x < 18 else ("#bdcfe0" if x < 21 else ("#2a3442" if x > 29 else "#4b5b70"))
            c.set(x, y, col)
    # Pump plunger handle on top
    c.rect(20, 15, 27, 25, OUTLINE, fill=True)
    c.rect(21, 16, 26, 24, "#d99b1e", fill=True)
    c.rect(15, 14, 32, 18, OUTLINE, fill=True)
    c.rect(16, 15, 31, 17, "#e6392e", fill=True)
    c.line(16, 15, 31, 15, "#ff9978")
    # Coolant pressure window on pump
    c.rect(17, 32, 30, 48, OUTLINE, fill=True)
    c.rect(18, 33, 29, 47, "#144966", fill=True)
    c.rect(19, 39, 28, 46, "#34c8eb", fill=True)
    c.line(19, 39, 28, 39, "#c8fcff")

    # Side exhaust nozzle + bold glowing cyan outflow arrow
    c.rect(34, 35, 40, 46, OUTLINE, fill=True)
    c.rect(35, 36, 39, 45, "#4b5b70", fill=True)
    arr = [(38, 37), (44, 37), (44, 30), (53, 40), (44, 50), (44, 43), (38, 43)]
    for ox, oy in ((-1, 0), (1, 0), (0, -1), (0, 1)):
        c.poly([(x + ox, y + oy) for x, y in arr], OUTLINE)
    c.poly(arr, "#28c8e6")
    c.line(39, 39, 50, 39, "#ffffff")
    c.line(39, 40, 51, 40, "#85f7ff")
    c.set(50, 29, "#85f7ff")
    c.set(51, 51, "#ff9947")

    base.draw_pixel_badge("+1", VW // 2, 101, bg="#145c7a", border="#78e8ff", fg="#ffffff")
    return base


def make_voucher_wide_hand() -> PixelCanvas:
    """확장 거치대: rack holding an extra card. Badge: +1."""
    base = PixelCanvas(VW, VH)
    draw_voucher_plate(base, bay_tint="#0e1c16")
    c = OffsetCanvas(base, 8, 13)

    # Heavy steel bottom rail / rack
    c.rect(11, 49, 52, 58, OUTLINE, fill=True)
    c.rect(12, 50, 51, 57, "#4b5b70", fill=True)
    c.line(12, 50, 51, 50, "#bdcfe0")
    c.rect(11, 35, 15, 58, OUTLINE, fill=True)
    c.rect(12, 36, 14, 57, "#d99b1e", fill=True)
    c.rect(48, 35, 52, 58, OUTLINE, fill=True)
    c.rect(49, 36, 51, 57, "#d99b1e", fill=True)

    # Two standard slots + 1 bright glowing green extra card slotted in
    draw_mini_card(c, 21, 39, 10, 16, 0, ELEM["steel"])
    draw_mini_card(c, 32, 39, 10, 16, 0, ELEM["steel"])
    draw_mini_card(c, 43, 36, 11, 18, 5, ELEM["green"], pip_color="#ffffff")
    c.star4(48, 25, 2, "#ffffff", "#74f082")

    # Outward green expansion arrows at top (◀── + ──▶)
    c.line(15, 19, 27, 19, "#2ec45c", thickness=2)
    c.poly([(13, 19), (19, 15), (19, 23)], "#74f082")
    c.line(37, 19, 49, 19, "#2ec45c", thickness=2)
    c.poly([(51, 19), (45, 15), (45, 23)], "#74f082")
    c.line(32, 16, 32, 22, "#d4ffc2")
    c.line(29, 19, 35, 19, "#d4ffc2")

    base.draw_pixel_badge("+1", VW // 2, 101, bg="#167a3a", border="#74f082", fg="#ffffff")
    return base


def make_voucher_core_socket() -> PixelCanvas:
    """보조 소켓: empty glowing core socket with plus. Badge: +1."""
    base = PixelCanvas(VW, VH)
    draw_voucher_plate(base, bay_tint="#140f24")
    c = OffsetCanvas(base, 8, 13)

    cx, cy = 32, 37
    # Gold contact pins radiating from all 4 sides of socket
    for off in (-9, -3, 3, 9):
        c.rect(cx + off - 1, 15, cx + off + 1, 21, "#ffd447", fill=True)
        c.rect(cx + off - 1, 53, cx + off + 1, 59, "#d99b1e", fill=True)
        c.rect(12, cy + off - 1, 17, cy + off + 1, "#ffd447", fill=True)
        c.rect(47, cy + off - 1, 52, cy + off + 1, "#d99b1e", fill=True)

    # Larger octagonal armored socket frame
    c.rect(17, 22, 47, 52, OUTLINE, fill=True)
    c.rect(18, 23, 46, 51, "#4b5b70", fill=True)
    c.line(18, 23, 46, 23, "#bdcfe0")
    c.line(18, 23, 18, 51, "#bdcfe0")
    # Recessed glowing empty bay with violet-cyan inner glow
    c.rect(21, 26, 43, 48, OUTLINE, fill=True)
    c.rect(22, 27, 42, 47, "#24154a", fill=True)
    c.rect(23, 28, 41, 46, "#5ef2ff", fill=False)
    c.rect(24, 29, 40, 45, "#3d227a", fill=False)

    # Bold glowing cyan-white '+' inside the empty socket
    c.rect(30, 30, 34, 44, OUTLINE, fill=True)
    c.rect(25, 35, 39, 39, OUTLINE, fill=True)
    c.rect(31, 31, 33, 43, "#64e8ff", fill=True)
    c.rect(26, 36, 38, 38, "#64e8ff", fill=True)
    c.line(32, 32, 32, 42, "#ffffff")
    c.line(27, 37, 37, 37, "#ffffff")

    base.draw_pixel_badge("+1", VW // 2, 101, bg="#471e80", border="#85f7ff", fg="#ffffff")
    return base


def make_voucher_wholesale() -> PixelCanvas:
    """도매 계약: contract with price tag and percent mark. Badge: -25%."""
    base = PixelCanvas(VW, VH)
    draw_voucher_plate(base, bay_tint="#1c1412")
    c = OffsetCanvas(base, 8, 13)

    # Larger contract document sheet on left-center
    c.rect(13, 15, 41, 55, OUTLINE, fill=True)
    c.rect(14, 16, 40, 54, "#e8dcc4", fill=True)
    c.line(14, 16, 40, 16, "#fffaf0")
    c.line(40, 16, 40, 54, "#b8a688")
    c.rect(17, 19, 36, 22, "#9c1923", fill=True)
    for ly in (26, 30, 34, 38, 42):
        c.line(17, ly, 34 if ly != 42 else 28, ly, "#736552")
    c.circle(21, 49, 3.8, "#d99b1e")
    c.circle(21, 49, 2.2, "#ffe448")

    # Gold string tying price tag to contract
    c.line(35, 22, 42, 31, "#ffe448")

    # Crimson-gold price tag hanging on the right
    tag = [(32, 27), (48, 27), (52, 32), (52, 57), (32, 57)]
    for ox, oy in ((-1, 0), (1, 0), (0, -1), (0, 1)):
        c.poly([(x + ox, y + oy) for x, y in tag], OUTLINE)
    c.poly(tag, "#d92b2b")
    c.line(33, 28, 47, 28, "#ff8c78")
    c.circle(42, 32, 2.0, OUTLINE)
    c.set(41, 31, "#ffe448")

    # Crisp '%' mark on the price tag
    c.line(36, 51, 47, 39, "#fff6b0", thickness=2)
    c.rect(36, 39, 39, 42, "#ffe448", fill=True)
    c.set(37, 40, "#ffffff")
    c.rect(44, 48, 47, 51, "#ffe448", fill=True)
    c.set(45, 49, "#ffffff")

    base.draw_pixel_badge("-25%", VW // 2, 101, bg="#9c1923", border="#ffe054", fg="#ffffff")
    return base


def make_voucher_reroll_valve() -> PixelCanvas:
    """재가동 밸브: red valve wheel with circular arrows. Badge: -2."""
    base = PixelCanvas(VW, VH)
    draw_voucher_plate(base, bay_tint="#14141d")
    c = OffsetCanvas(base, 8, 13)

    cx, cy = 32, 37
    # Two bright cyan circular refresh arcs around the valve
    for deg in range(20, 150, 3):
        rad = math.radians(deg)
        c.set(int(round(cx + 19 * math.cos(rad))), int(round(cy + 19 * math.sin(rad))), "#85f7ff")
        c.set(int(round(cx + 18 * math.cos(rad))), int(round(cy + 18 * math.sin(rad))), "#28c8e6")
    for deg in range(200, 330, 3):
        rad = math.radians(deg)
        c.set(int(round(cx + 19 * math.cos(rad))), int(round(cy + 19 * math.sin(rad))), "#85f7ff")
        c.set(int(round(cx + 18 * math.cos(rad))), int(round(cy + 18 * math.sin(rad))), "#28c8e6")
    c.poly([(14, 42), (10, 50), (20, 49)], "#ffffff")
    c.poly([(50, 32), (54, 24), (44, 25)], "#ffffff")

    # Bold larger red industrial handwheel valve
    c.circle(cx, cy, 14.5, OUTLINE, r_in=8.5)
    c.circle(cx, cy, 13.2, "#b81e24", r_in=9.8)
    c.circle(cx, cy, 12.2, "#e6392e", r_in=10.4)
    for deg in range(195, 285, 5):
        rad = math.radians(deg)
        c.set(int(round(cx + 11.8 * math.cos(rad))), int(round(cy + 11.8 * math.sin(rad))), "#ff9978")

    # 4 spokes
    c.rect(cx - 11, cy - 2, cx + 11, cy + 2, OUTLINE, fill=True)
    c.rect(cx - 2, cy - 11, cx + 2, cy + 11, OUTLINE, fill=True)
    c.rect(cx - 10, cy - 1, cx + 10, cy + 1, "#e6392e", fill=True)
    c.rect(cx - 1, cy - 10, cx + 1, cy + 10, "#e6392e", fill=True)
    c.line(cx - 9, cy - 1, cx + 9, cy - 1, "#ff8436")

    # Center steel hub nut
    c.circle(cx, cy, 4.8, OUTLINE)
    c.circle(cx, cy, 3.4, "#7c91ab")
    c.circle(cx, cy, 1.8, "#ffe448")
    c.set(cx - 1, cy - 1, "#ffffff")

    base.draw_pixel_badge("-2", VW // 2, 101, bg="#b81e24", border="#85f7ff", fg="#ffffff")
    return base


def make_voucher_interest() -> PixelCanvas:
    """예비금 회로: coin inside a circuit. Badge: +10."""
    base = PixelCanvas(VW, VH)
    draw_voucher_plate(base, bay_tint="#0c1c14")
    c = OffsetCanvas(base, 8, 13)

    cx, cy = 32, 37
    traces = [
        [(32, 37), (16, 21), (13, 21)],
        [(32, 37), (48, 21), (51, 21)],
        [(32, 37), (16, 53), (13, 53)],
        [(32, 37), (48, 53), (51, 53)],
        [(32, 37), (13, 37)],
        [(32, 37), (51, 37)],
        [(32, 37), (32, 16)],
        [(32, 37), (32, 58)],
    ]
    for tr in traces:
        for i in range(len(tr) - 1):
            c.line(tr[i][0], tr[i][1], tr[i + 1][0], tr[i + 1][1], "#167a3a", thickness=2)
            c.line(tr[i][0], tr[i][1], tr[i + 1][0], tr[i + 1][1], "#4ee87c", thickness=1)
        ex, ey = tr[-1]
        c.rect(ex - 1, ey - 1, ex + 1, ey + 1, "#ffe448", fill=True)

    # Larger shining gold coin at center
    c.circle(cx, cy, 14.0, OUTLINE)
    c.circle(cx, cy, 12.8, "#966010")
    c.circle(cx, cy, 11.4, "#ebae18")
    c.circle(cx, cy, 9.8, "#ffe042")
    c.circle(cx, cy, 8.2, "#c48810", r_in=7.2)
    c.line(25, 29, 29, 26, "#ffffff", thickness=2)
    # Crisp '$' emblem inside coin
    c.rect(31, 30, 33, 44, "#966010", fill=True)
    c.rect(28, 32, 36, 33, "#966010", fill=True)
    c.rect(28, 36, 36, 38, "#966010", fill=True)
    c.rect(28, 41, 36, 42, "#966010", fill=True)
    c.rect(28, 32, 30, 37, "#966010", fill=True)
    c.rect(34, 37, 36, 42, "#966010", fill=True)
    c.line(32, 30, 32, 44, "#fff9c4")

    base.draw_pixel_badge("+10", VW // 2, 101, bg="#167a3a", border="#ffe054", fg="#ffffff")
    return base


def make_voucher_reactor_amp() -> PixelCanvas:
    """반응 증폭기: two elements colliding inside an amplifier coil. Badge: x1.5."""
    base = PixelCanvas(VW, VH)
    draw_voucher_plate(base, bay_tint="#14111f")
    c = OffsetCanvas(base, 8, 13)

    cx, cy = 32, 37
    # Helical copper/gold electromagnetic amplifier coil arches
    for dy in (-15, -11, 11, 15):
        c.line(14, cy + dy, 50, cy + dy, OUTLINE, thickness=3)
        c.line(15, cy + dy, 49, cy + dy, "#d99b1e", thickness=1)
        c.line(15, cy + dy - 1, 35, cy + dy - 1, "#ffe466", thickness=1)
    # Side steel coil stanchions
    c.rect(12, 19, 16, 55, OUTLINE, fill=True)
    c.rect(13, 20, 15, 54, "#4b5b70", fill=True)
    c.line(13, 20, 13, 54, "#bdcfe0")
    c.rect(48, 19, 52, 55, OUTLINE, fill=True)
    c.rect(49, 20, 51, 54, "#4b5b70", fill=True)

    # Larger fire-red element orb colliding from left
    c.circle(23, cy, 9.2, OUTLINE)
    c.circle(23, cy, 7.8, "#b81e24")
    c.circle(22, cy - 1, 5.6, "#ff5c2e")
    c.circle(21, cy - 2, 3.0, "#ffde66")

    # Larger ice-blue element orb colliding from right
    c.circle(41, cy, 9.2, OUTLINE)
    c.circle(41, cy, 7.8, "#1754a8")
    c.circle(42, cy - 1, 5.6, "#34b8ff")
    c.circle(43, cy - 2, 3.0, "#e0faff")

    # White-hot collision shockwave spark in the center
    c.diamond(cx, cy, 6, "#ffe448", fill=True)
    c.diamond(cx, cy, 4, "#ffffff", fill=True)
    c.line(cx, cy - 12, cx, cy + 12, "#ffffff", thickness=1)
    c.line(cx - 6, cy - 6, cx + 6, cy + 6, "#ffe448", thickness=1)
    c.line(cx - 6, cy + 6, cx + 6, cy - 6, "#78d6ff", thickness=1)

    base.draw_pixel_badge("x1.5", VW // 2, 101, bg="#8a165e", border="#ffe054", fg="#ffffff")
    return base


# ══════════════════════════════════════════════════════════════════════════════
# PATTERN CARDS (80 x 120 native -> 320 x 480, deep navy star-chart, brass-cyan)
# ══════════════════════════════════════════════════════════════════════════════

CW, CH = 80, 120


def draw_pattern_card_base(c: PixelCanvas, cosmic_accent: str = "#1a3c73", double_arrow: bool = False) -> None:
    """Shared Pattern Card frame: transparent rounded corners, brass-cyan frame,
    deep navy star-chart field, and bottom level-up arrow glow."""
    def in_card(x: int, y: int) -> bool:
        dx = min(x, CW - 1 - x)
        dy = min(y, CH - 1 - y)
        return (dx + dy) >= 3

    for y in range(CH):
        for x in range(CW):
            if not in_card(x, y):
                continue
            dx = min(x, CW - 1 - x)
            dy = min(y, CH - 1 - y)
            # Outer 1px dark outline
            if dx == 0 or dy == 0 or (dx + dy == 3):
                c.set(x, y, OUTLINE)
            # Outer brass-gold metallic bevel (thickness 3px)
            elif dx <= 3 or dy <= 3:
                is_tl = (x < CW // 2 and y < CH // 2) or x == 1 or y == 1
                if dx == 1 or dy == 1:
                    c.set(x, y, "#ffe466" if (x < CW - 4 and y < CH - 4) else "#d99b1e")
                elif dx == 3 or dy == 3:
                    c.set(x, y, "#6e4209")
                else:
                    c.set(x, y, "#d99b1e" if is_tl else "#9e6610")
            # Inner dark separation + glowing cyan pinstripe
            elif dx == 4 or dy == 4:
                c.set(x, y, OUTLINE)
            elif dx == 5 or dy == 5:
                c.set(x, y, "#64e8ff" if ((x + y) % 6 < 4) else "#1b7a99")
            elif dx == 6 or dy == 6:
                c.set(x, y, OUTLINE)
            else:
                # Deep navy star-chart interior with subtle radial nebula glow
                dist = math.hypot((x - 40) / 30.0, (y - 52) / 42.0)
                if dist < 0.65:
                    col = cosmic_accent if (x + y) % 2 == 0 else "#102447"
                elif dist < 1.05:
                    col = "#0d1b38"
                else:
                    col = "#070f21"
                c.set(x, y, col)

    # Compass-star brass-cyan corner ornaments
    for cx0, cy0 in ((6, 6), (CW - 7, 6), (6, CH - 7), (CW - 7, CH - 7)):
        c.rect(cx0 - 1, cy0 - 1, cx0 + 1, cy0 + 1, "#ffe466", fill=True)
        c.set(cx0, cy0, "#ffffff")

    # Subtle celestial chart rings & star dots
    c.circle(40, 52, 27.0, "#163463", r_in=26.2)
    c.circle(40, 52, 17.5, "#132c54", r_in=16.8)
    for sx, sy in ((14, 16), (65, 18), (15, 84), (64, 82), (26, 14), (54, 15), (12, 52), (67, 50)):
        c.set(sx, sy, "#78d6ff")
    for sx, sy in ((20, 26), (60, 29), (19, 74), (61, 72)):
        c.set(sx, sy, "#ffe466")

    # Bottom level-up arrow glow (y=88..111)
    c.ellipse(40, 102, 22, 7, "#113d66", fill=True)
    c.ellipse(40, 102, 16, 4, "#1e6fa3", fill=True)
    if double_arrow:
        for ay in (98, 90):
            pts = [(40, ay), (51, ay + 8), (45, ay + 8), (45, ay + 12), (35, ay + 12), (35, ay + 8), (29, ay + 8)]
            for ox, oy in ((-1, 0), (1, 0), (0, -1), (0, 1)):
                c.poly([(px + ox, py + oy) for px, py in pts], OUTLINE)
            c.poly(pts, "#64e8ff" if ay == 98 else "#ffe448")
            c.line(40, ay + 2, 40, ay + 10, "#ffffff")
    else:
        pts = [(40, 91), (52, 101), (45, 101), (45, 109), (35, 109), (35, 101), (28, 101)]
        for ox, oy in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            c.poly([(px + ox, py + oy) for px, py in pts], OUTLINE)
        c.poly(pts, "#28c8e6")
        inner = [(40, 93), (49, 101), (43, 101), (43, 107), (37, 107), (37, 101), (31, 101)]
        c.poly(inner, "#85f7ff")
        c.line(40, 94, 40, 106, "#ffffff")


def draw_constellation_link(c: PixelCanvas, x0: int, y0: int, x1: int, y1: int, glow: str = "#28c8e6", core: str = "#c8fcff") -> None:
    c.line(x0, y0, x1, y1, glow, thickness=3)
    c.line(x0, y0, x1, y1, core, thickness=1)


def make_pattern_high_card() -> PixelCanvas:
    """high-card: 1 blazing hero card at center of astrolabe ring + 4 dim satellite stars."""
    c = PixelCanvas(CW, CH)
    draw_pattern_card_base(c)
    # Astrolabe crosshair rays
    c.line(40, 20, 40, 82, "#245c91")
    c.line(14, 51, 66, 51, "#245c91")
    c.circle(40, 51, 21.0, "#d99b1e", r_in=20.0)
    # 4 dim satellite stars (showing the 4 un-paired cards)
    for sx, sy in ((21, 34), (59, 34), (21, 68), (59, 68)):
        c.star4(sx, sy, 2, "#689bc4", "#245c91")
    # 1 dominant radiant gold-red hero card in center
    c.circle(40, 53, 15.0, "#4f2a10")
    draw_mini_card(c, 40, 53, 18, 26, 0, ELEM["gold"], pip_color="#ffffff")
    # Crisp pixel crown above the hero card
    crown = [(32, 37), (31, 30), (36, 33), (40, 28), (44, 33), (49, 30), (48, 37)]
    for ox, oy in ((-1, 0), (1, 0), (0, -1), (0, 1)):
        c.poly([(px + ox, py + oy) for px, py in crown], OUTLINE)
    c.poly(crown, "#ffe448")
    c.line(33, 36, 47, 36, "#d99b1e")
    c.set(40, 30, "#ffffff")
    return c


def make_pattern_pair() -> PixelCanvas:
    """pair: 2 bright matching cards linked by resonance beam."""
    c = PixelCanvas(CW, CH)
    draw_pattern_card_base(c)
    c.ellipse(40, 51, 25, 16, "#245c91", fill=False)
    # Dim satellite stars
    for sx, sy in ((40, 26), (25, 73), (55, 73)):
        c.star4(sx, sy, 2, "#689bc4", "#245c91")
    # Strong resonance beam linking the pair
    draw_constellation_link(c, 26, 51, 54, 51, "#e6a820", "#fff9c4")
    c.star4(40, 51, 4, "#ffffff", "#64e8ff")
    # 2 matching twin cards
    draw_mini_card(c, 25, 51, 15, 22, -6, ELEM["gold"], pip_color="#ffffff")
    draw_mini_card(c, 55, 51, 15, 22, 6,  ELEM["gold"], pip_color="#ffffff")
    return c


def make_pattern_two_pair() -> PixelCanvas:
    """two-pair: 2+2 matching pairs (top-left red pair + bottom-right blue pair)."""
    c = PixelCanvas(CW, CH)
    draw_pattern_card_base(c)
    # Diagonal celestial bridge between the two pairs
    c.line(29, 35, 51, 67, "#245c91", thickness=2)
    # Top-left pair (fire red)
    draw_constellation_link(c, 21, 34, 41, 34, "#e6392e", "#ffde66")
    draw_mini_card(c, 21, 34, 13, 19, -5, ELEM["red"], pip_color="#ffffff")
    draw_mini_card(c, 41, 34, 13, 19, 5,  ELEM["red"], pip_color="#ffffff")
    # Bottom-right pair (ice blue)
    draw_constellation_link(c, 39, 67, 59, 67, "#2d98eb", "#e0faff")
    draw_mini_card(c, 39, 67, 13, 19, -5, ELEM["blue"], pip_color="#ffffff")
    draw_mini_card(c, 59, 67, 13, 19, 5,  ELEM["blue"], pip_color="#ffffff")
    c.star4(40, 51, 3, "#ffffff", "#85f7ff")
    return c


def make_pattern_three_of_a_kind() -> PixelCanvas:
    """three-of-a-kind: 3 matching gold cards in an equilateral constellation triangle."""
    c = PixelCanvas(CW, CH)
    draw_pattern_card_base(c)
    pts = [(40, 28), (22, 66), (58, 66)]
    for i in range(3):
        x0, y0 = pts[i]
        x1, y1 = pts[(i + 1) % 3]
        draw_constellation_link(c, x0, y0, x1, y1, "#e6a820", "#fff9c4")
    c.star4(40, 52, 5, "#ffffff", "#64e8ff")
    for px, py, ang in ((40, 28, 0), (22, 66, -8), (58, 66, 8)):
        draw_mini_card(c, px, py, 14, 20, ang, ELEM["gold"], pip_color="#ffffff")
    return c


def make_pattern_straight() -> PixelCanvas:
    """straight: 5 cards climbing in 5 distinct rising diagonal steps (mixed elements)."""
    c = PixelCanvas(CW, CH)
    draw_pattern_card_base(c)
    steps = [
        (17, 72, ELEM["blue"]),
        (28, 61, ELEM["green"]),
        (40, 50, ELEM["yellow"]),
        (52, 39, ELEM["red"]),
        (63, 28, ELEM["blue"]),
    ]
    # Sweeping rising trajectory beam
    draw_constellation_link(c, 15, 74, 65, 26, "#28c8e6", "#ffffff")
    for sx, sy, ramp in steps:
        draw_mini_card(c, sx, sy, 11, 16, 0, ramp, pip_color="#ffffff")
    # Small rising step chevrons
    c.star4(63, 17, 2, "#ffffff", "#ffe448")
    return c


def make_pattern_flush() -> PixelCanvas:
    """flush: 5 cards ALL of one vivid matching element (brilliant cyan-blue) in a halo ring."""
    c = PixelCanvas(CW, CH)
    draw_pattern_card_base(c, cosmic_accent="#144b7a")
    c.circle(40, 51, 24.0, "#12426e")
    c.circle(40, 51, 22.0, "#28c8e6", r_in=20.8)
    nodes = [
        (40, 27), (61, 43), (53, 68), (27, 68), (19, 43),
    ]
    for i in range(5):
        x0, y0 = nodes[i]
        x1, y1 = nodes[(i + 1) % 5]
        draw_constellation_link(c, x0, y0, x1, y1, "#2d98eb", "#e0faff")
    for nx, ny in nodes:
        draw_mini_card(c, nx, ny, 11, 16, 0, ELEM["blue"], pip_color="#e0faff")
    # Central unified element diamond
    c.diamond(40, 51, 7, OUTLINE, fill=True)
    c.diamond(40, 51, 5, "#34b8ff", fill=True)
    c.diamond(40, 51, 3, "#e0faff", fill=True)
    c.set(40, 51, "#ffffff")
    return c


def make_pattern_full_house() -> PixelCanvas:
    """full-house: 3+2 structure — upper triangle of 3 red-gold cards + lower pair of 2 cyan cards."""
    c = PixelCanvas(CW, CH)
    draw_pattern_card_base(c)
    # Upper 3-of-a-kind triangle
    tri = [(40, 24), (22, 43), (58, 43)]
    for i in range(3):
        draw_constellation_link(c, tri[i][0], tri[i][1], tri[(i + 1) % 3][0], tri[(i + 1) % 3][1], "#e66820", "#ffe466")
    # Lower pair
    pair = [(28, 70), (52, 70)]
    draw_constellation_link(c, pair[0][0], pair[0][1], pair[1][0], pair[1][1], "#28c8e6", "#e0faff")
    # Vertical harmonic link
    c.line(22, 43, 28, 70, "#245c91")
    c.line(58, 43, 52, 70, "#245c91")
    for tx, ty in tri:
        draw_mini_card(c, tx, ty, 11, 16, 0, ELEM["red"], pip_color="#ffde66")
    for px, py in pair:
        draw_mini_card(c, px, py, 11, 16, 0, ELEM["cyan"], pip_color="#ffffff")
    return c


def make_pattern_four_of_a_kind() -> PixelCanvas:
    """four-of-a-kind: 4 matching radiant gold cards locked in a bold square/diamond quartet."""
    c = PixelCanvas(CW, CH)
    draw_pattern_card_base(c, cosmic_accent="#2b1b59")
    quad = [(23, 33), (57, 33), (57, 69), (23, 69)]
    for i in range(4):
        draw_constellation_link(c, quad[i][0], quad[i][1], quad[(i + 1) % 4][0], quad[(i + 1) % 4][1], "#e6a820", "#fff9c4")
    # Cross-beams through center
    draw_constellation_link(c, 23, 33, 57, 69, "#d92ea0", "#ffd6f2")
    draw_constellation_link(c, 57, 33, 23, 69, "#d92ea0", "#ffd6f2")
    c.star4(40, 51, 6, "#ffffff", "#ffe448")
    for qx, qy, ang in ((23, 33, -6), (57, 33, 6), (57, 69, -6), (23, 69, 6)):
        draw_mini_card(c, qx, qy, 13, 19, ang, ELEM["gold"], pip_color="#ffffff")
    return c


def make_pattern_straight_flush() -> PixelCanvas:
    """straight-flush: 5 rising diagonal staircase cards ALL in blazing matching cyan-gold inside a galaxy ring."""
    c = PixelCanvas(CW, CH)
    draw_pattern_card_base(c, cosmic_accent="#241454", double_arrow=True)
    # Swirling cosmic ring
    c.ellipse(40, 50, 29, 18, "#6b1b78", fill=False)
    c.ellipse(40, 50, 26, 15, "#28c8e6", fill=False)
    steps = [(17, 71), (28, 60), (40, 49), (52, 38), (63, 27)]
    draw_constellation_link(c, 15, 73, 65, 25, "#ffe448", "#ffffff")
    for sx, sy in steps:
        draw_mini_card(c, sx, sy, 11, 16, 0, ELEM["cyan"], pip_color="#ffe448")
    for sx, sy in ((18, 25), (62, 68), (40, 18)):
        c.star4(sx, sy, 3, "#ffffff", "#ffe448")
    return c


# ══════════════════════════════════════════════════════════════════════════════
# DECK-WORK CARDS (80 x 120 native -> 320 x 480, workshop steel, orange hazard)
# ══════════════════════════════════════════════════════════════════════════════


def draw_work_card_base(c: PixelCanvas, bay_bg: str = "#161b24") -> None:
    """Shared Deck-Work Card frame: workshop steel card, orange hazard frame, transparent rounded corners."""
    def in_card(x: int, y: int) -> bool:
        dx = min(x, CW - 1 - x)
        dy = min(y, CH - 1 - y)
        return (dx + dy) >= 3

    for y in range(CH):
        for x in range(CW):
            if not in_card(x, y):
                continue
            dx = min(x, CW - 1 - x)
            dy = min(y, CH - 1 - y)
            if dx == 0 or dy == 0 or (dx + dy == 3):
                c.set(x, y, OUTLINE)
            elif dx <= 3 or dy <= 3:
                # Orange hazard frame with top-left warm highlight
                if dx == 1 or dy == 1:
                    c.set(x, y, "#ffc259" if (x < CW - 4 and y < CH - 4) else "#e66820")
                elif dx == 3 or dy == 3:
                    c.set(x, y, "#7a2c0a")
                else:
                    c.set(x, y, "#f06e24")
            elif dx == 4 or dy == 4:
                c.set(x, y, OUTLINE)
            elif dy <= 9:
                # Top & bottom diagonal black-and-orange caution hazard rails
                stripe = ((x + y) // 4) % 2 == 0
                c.set(x, y, "#e66820" if stripe else "#1a1e26")
            elif dy == 10:
                c.set(x, y, OUTLINE)
            elif dx <= 6:
                # Brushed steel side rails
                c.set(x, y, "#4b5b70" if dx == 5 else "#2a3442")
            else:
                # Dark workshop steel interior with subtle grid
                col = "#1d2430" if (x % 10 == 0 or y % 10 == 0) else bay_bg
                c.set(x, y, col)

    # 4 heavy steel corner bolts
    for bx, by in ((6, 6), (CW - 7, 6), (6, CH - 7), (CW - 7, CH - 7)):
        c.rect(bx - 1, by - 1, bx + 1, by + 1, OUTLINE, fill=True)
        c.set(bx, by, "#9eb2c7")
        c.set(bx - 1, by - 1, "#ffffff")


def make_work_remove() -> PixelCanvas:
    """remove: incinerator eating a card."""
    c = PixelCanvas(CW, CH)
    draw_work_card_base(c, bay_bg="#1a1212")

    # Card tilting downward into the fiery incinerator maw
    draw_mini_card(c, 40, 44, 24, 34, -10, ELEM["steel"], pip_color="#ff8436")
    # Glowing burned/charred bottom edge of card
    c.line(28, 56, 52, 60, "#ff4824", thickness=3)
    c.line(29, 57, 51, 61, "#ffe448", thickness=1)

    # Heavy steel incinerator furnace jaws at bottom (y=60..102)
    c.rect(14, 62, 65, 102, OUTLINE, fill=True)
    c.rect(15, 63, 64, 101, "#3b4757", fill=True)
    c.line(15, 63, 64, 63, "#9eb2c7")
    # Fiery furnace interior
    c.rect(19, 67, 60, 96, OUTLINE, fill=True)
    c.rect(20, 68, 59, 95, "#7a121c", fill=True)
    c.rect(22, 72, 57, 94, "#d93b14", fill=True)
    c.rect(25, 78, 54, 93, "#ff8436", fill=True)
    c.rect(30, 84, 49, 92, "#ffe448", fill=True)
    # Jagged incinerator shredder teeth biting across the top rim
    for tx in range(21, 58, 7):
        c.poly([(tx, 63), (tx + 5, 63), (tx + 2.5, 71)], OUTLINE)
        c.poly([(tx + 1, 64), (tx + 4, 64), (tx + 2.5, 69)], "#bdcfe0")
    # Roaring flames licking up around the card
    for fx, fy, fh in ((24, 66, 16), (34, 66, 20), (46, 66, 18), (55, 66, 14)):
        c.poly([(fx - 4, fy), (fx + 4, fy), (fx, fy - fh)], "#ff6e24")
        c.poly([(fx - 2, fy), (fx + 2, fy), (fx, fy - fh + 6)], "#ffe448")
    # Rising ash embers
    for ex, ey in ((22, 24), (56, 22), (30, 18), (50, 28), (18, 38), (61, 36)):
        c.set(ex, ey, "#ff9947")
        c.set(ex, ey - 1, "#ffe448")
    return c


def make_work_clone() -> PixelCanvas:
    """clone: one card splitting into two with holographic duplicator beam."""
    c = PixelCanvas(CW, CH)
    draw_work_card_base(c, bay_bg="#101c21")

    # Vertical glowing holographic laser-splitter beam down the center
    c.rect(37, 16, 43, 102, "#145c7a", fill=True)
    c.rect(39, 16, 41, 102, "#64e8ff", fill=True)
    c.line(40, 16, 40, 102, "#ffffff")

    # Two identical twin cards (same cyan color!) splitting apart to left and right
    draw_mini_card(c, 26, 60, 22, 34, -8, ELEM["cyan"], pip_color="#ffffff")
    draw_mini_card(c, 54, 60, 22, 34, 8,  ELEM["cyan"], pip_color="#ffffff")

    # Outward split arrows (◀  ▶)
    c.poly([(13, 32), (22, 26), (22, 38)], "#85f7ff")
    c.poly([(67, 32), (58, 26), (58, 38)], "#85f7ff")
    # Horizontal holographic scanline sparks between the two cards
    for sy in (46, 54, 62, 70):
        c.line(35, sy, 45, sy, "#ffffff")
    for sx, sy in ((40, 24), (40, 94), (24, 88), (56, 88)):
        c.star4(sx, sy, 2, "#ffffff", "#85f7ff")
    return c


def make_work_shift_up() -> PixelCanvas:
    """shift-up: card heated by flame, bold up arrow."""
    c = PixelCanvas(CW, CH)
    draw_work_card_base(c, bay_bg="#1f110e")

    # Roaring furnace flames rising from bottom
    for fx, fy, fh in ((22, 104, 34), (34, 104, 44), (46, 104, 42), (58, 104, 32)):
        c.poly([(fx - 9, fy), (fx + 9, fy), (fx, fy - fh)], "#d93b14")
        c.poly([(fx - 5, fy), (fx + 5, fy), (fx, fy - fh + 10)], "#ff8436")
        c.poly([(fx - 2, fy), (fx + 2, fy), (fx, fy - fh + 20)], "#ffe448")

    # Superheated card in center-lower area
    draw_mini_card(c, 40, 68, 24, 34, 0, ELEM["red"], pip_color="#ffde66")

    # Bold glowing orange-gold UP arrow surging above the card
    arr = [(40, 16), (56, 33), (47, 33), (47, 48), (33, 48), (33, 33), (24, 33)]
    for ox, oy in ((-1, 0), (1, 0), (0, -1), (0, 1)):
        c.poly([(px + ox, py + oy) for px, py in arr], OUTLINE)
    c.poly(arr, "#ff8436")
    arr_hi = [(40, 19), (52, 32), (44, 32), (44, 46), (36, 46), (36, 32), (28, 32)]
    c.poly(arr_hi, "#ffe448")
    c.line(40, 21, 40, 44, "#ffffff")
    return c


def make_work_shift_down() -> PixelCanvas:
    """shift-down: card cooled by frost, bold down arrow."""
    c = PixelCanvas(CW, CH)
    draw_work_card_base(c, bay_bg="#0c1724")

    # Sharp ice crystals / frost spikes radiating from top
    for fx, fy, fh in ((20, 16, 26), (34, 16, 34), (48, 16, 32), (60, 16, 24)):
        c.poly([(fx - 6, fy), (fx + 6, fy), (fx, fy + fh)], "#1c6ac0")
        c.poly([(fx - 3, fy), (fx + 3, fy), (fx, fy + fh - 6)], "#78d6ff")
        c.line(fx, fy, fx, fy + fh - 10, "#e0faff")

    # Frost-chilled card in upper-center
    draw_mini_card(c, 40, 49, 24, 34, 0, ELEM["blue"], pip_color="#e0faff")

    # Bold glowing ice-cyan DOWN arrow pressing downward below the card
    arr = [(40, 104), (56, 87), (47, 87), (47, 72), (33, 72), (33, 87), (24, 87)]
    for ox, oy in ((-1, 0), (1, 0), (0, -1), (0, 1)):
        c.poly([(px + ox, py + oy) for px, py in arr], OUTLINE)
    c.poly(arr, "#2d98eb")
    arr_hi = [(40, 101), (52, 88), (44, 88), (44, 74), (36, 74), (36, 88), (28, 88)]
    c.poly(arr_hi, "#85f7ff")
    c.line(40, 76, 40, 99, "#ffffff")

    # Crisp snowflakes
    for sx, sy in ((16, 52), (64, 48), (18, 86), (62, 84)):
        c.star4(sx, sy, 2, "#ffffff", "#78d6ff")
    return c


def make_work_charge() -> PixelCanvas:
    """charge: syringe / fuel nozzle pumping blue energy into a card."""
    c = PixelCanvas(CW, CH)
    draw_work_card_base(c, bay_bg="#0c1724")

    # Glowing charged card at lower-right
    c.circle(47, 77, 20.0, "#103561")
    draw_mini_card(c, 47, 77, 24, 34, 8, ELEM["blue"], pip_color="#85f7ff")
    # Crisp glowing '+' charge pip inside the card
    c.line(47, 73, 47, 81, "#ffffff", thickness=1)
    c.line(43, 77, 51, 77, "#ffffff", thickness=1)

    # Chunky glass-and-steel fuel syringe angled from top-left toward the card
    # Plunger handle (top-left)
    c.line(15, 22, 24, 31, OUTLINE, thickness=6)
    c.line(15, 22, 24, 31, "#bdcfe0", thickness=3)
    c.line(12, 26, 20, 18, OUTLINE, thickness=5)
    c.line(12, 26, 20, 18, "#ffe448", thickness=3)

    # Glass barrel filled with electric blue energy
    c.line(23, 30, 41, 48, OUTLINE, thickness=12)
    c.line(23, 30, 41, 48, "#2a3442", thickness=10)
    c.line(25, 32, 40, 47, "#28c8e6", thickness=7)
    c.line(24, 31, 39, 46, "#a8fbff", thickness=2)

    # Steel injector needle plunging into card
    c.line(41, 48, 49, 60, OUTLINE, thickness=4)
    c.line(41, 48, 49, 60, "#e0faff", thickness=2)

    # Blazing blue plasma burst where energy enters the card
    c.circle(49, 61, 6.5, "#28c8e6")
    c.circle(49, 61, 4.0, "#a8fbff")
    c.circle(49, 61, 2.0, "#ffffff")
    for sx, sy in ((35, 65), (62, 55), (64, 72), (32, 86)):
        c.star4(sx, sy, 2, "#ffffff", "#64e8ff")
    return c


def make_work_amplify() -> PixelCanvas:
    """amplify: card dipped in glowing molten coating."""
    c = PixelCanvas(CW, CH)
    draw_work_card_base(c, bay_bg="#1c140e")

    # Steel mechanical tongs holding the card from the top
    c.line(40, 14, 40, 26, OUTLINE, thickness=5)
    c.line(40, 14, 40, 26, "#7c91ab", thickness=3)
    c.line(31, 28, 40, 22, OUTLINE, thickness=4)
    c.line(49, 28, 40, 22, OUTLINE, thickness=4)
    c.line(31, 28, 40, 22, "#bdcfe0", thickness=2)
    c.line(49, 28, 40, 22, "#bdcfe0", thickness=2)

    # Card suspended vertically: top half steel, bottom half coated in radiant molten gold!
    draw_mini_card(c, 40, 52, 26, 38, 0, ELEM["steel"], pip_color="#ffe448")
    # Molten coating covering lower half of the card + dripping edge
    c.rect(28, 53, 52, 70, "#ff8436", fill=True)
    c.rect(29, 55, 51, 69, "#ffe448", fill=True)
    c.line(29, 55, 51, 55, "#ffffff")
    # Molten drips hanging off the card
    for dx, dh in ((32, 7), (40, 10), (48, 6)):
        c.rect(dx - 1, 70, dx + 1, 70 + dh, "#ff8436", fill=True)
        c.line(dx, 70, dx, 70 + dh - 1, "#fff9c4")

    # Heavy steel crucible / vat of bubbling molten gold at the bottom (y=75..104)
    c.ellipse(40, 82, 26, 7, OUTLINE, fill=True)
    c.rect(14, 82, 66, 102, OUTLINE, fill=True)
    c.rect(15, 83, 65, 101, "#3b4757", fill=True)
    c.line(15, 83, 28, 83, "#9eb2c7")
    # Glowing molten surface inside crucible
    c.ellipse(40, 82, 23, 5, "#ff6e24", fill=True)
    c.ellipse(40, 82, 18, 3.5, "#ffe448", fill=True)
    c.ellipse(40, 82, 10, 2, "#ffffff", fill=True)
    # Floating radiant sparks
    for sx, sy in ((20, 48), (60, 46), (22, 68), (58, 66)):
        c.star4(sx, sy, 2, "#ffffff", "#ffe448")
    return c


def make_work_recolor(elem_key: str) -> PixelCanvas:
    """recolor-<elem>: paint of that element pouring over a card."""
    c = PixelCanvas(CW, CH)
    ramp = ELEM[elem_key]
    bg_map = {"red": "#1c0e10", "blue": "#0c1624", "green": "#0c1c12", "yellow": "#1c180c"}
    draw_work_card_base(c, bay_bg=bg_map[elem_key])

    # Neutral steel card in lower-right being painted over
    draw_mini_card(c, 45, 72, 26, 38, 6, ELEM["steel"], pip_color="#9eb2c7")

    # Tilted steel paint bucket at top-left pouring thick glowing paint
    # Wire bucket handle arching behind
    c.line(13, 27, 13, 35, "#9eb2c7")
    c.line(13, 35, 22, 39, "#9eb2c7")
    can = [(14, 24), (30, 15), (41, 30), (25, 39)]
    for ox, oy in ((-1, 0), (1, 0), (0, -1), (0, 1)):
        c.poly([(px + ox, py + oy) for px, py in can], OUTLINE)
    c.poly(can, "#4b5b70")
    c.line(15, 24, 30, 16, "#bdcfe0", thickness=2)
    # Colored paint band around the can
    c.line(21, 21, 31, 34, ramp[2], thickness=5)
    c.line(21, 21, 31, 34, ramp[3], thickness=2)

    # Thick pouring paint stream cascading from can lip onto the card
    stream = [(36, 30), (42, 33), (50, 56), (37, 56)]
    for ox, oy in ((-1, 0), (1, 0), (0, -1), (0, 1)):
        c.poly([(px + ox, py + oy) for px, py in stream], OUTLINE)
    c.poly(stream, ramp[2])
    c.line(38, 32, 43, 55, ramp[4], thickness=2)

    # Thick paint splash coating the upper 60% of the card with organic drips!
    c.poly([(30, 54), (58, 52), (59, 73), (32, 76)], ramp[2])
    c.poly([(32, 55), (56, 53), (56, 66), (33, 68)], ramp[3])
    c.line(34, 56, 52, 55, ramp[4], thickness=2)
    # Paint drips running down the card face
    for dx, dy0, dh in ((35, 73, 14), (43, 72, 18), (52, 71, 11)):
        c.rect(dx - 2, dy0, dx + 2, dy0 + dh, ramp[1], fill=True)
        c.rect(dx - 1, dy0, dx + 1, dy0 + dh - 1, ramp[3], fill=True)
        c.set(dx, dy0 + dh - 2, ramp[4])

    # Paint splash droplets flying off
    for sx, sy, sr in ((26, 58, 2.2), (62, 48, 2.0), (24, 72, 1.6), (63, 66, 1.8)):
        c.circle(sx, sy, sr, ramp[3])
        c.set(int(sx - 1), int(sy - 1), ramp[4])
    return c


def make_work_minted() -> PixelCanvas:
    """minted: coin press motif stamping a gleaming gold coin onto a card, badge '+2'."""
    c = PixelCanvas(CW, CH)
    draw_work_card_base(c, bay_bg="#1a170e")

    # Heavy hydraulic steel press piston & side guide rails
    for rx in (19, 60):
        c.rect(rx, 36, rx + 2, 74, OUTLINE, fill=True)
        c.line(rx + 1, 37, rx + 1, 73, "#4b5b70")
    c.rect(33, 12, 47, 29, OUTLINE, fill=True)
    c.rect(34, 13, 46, 28, "#7c91ab", fill=True)
    c.line(35, 13, 35, 28, "#e0f4ff")
    c.rect(20, 27, 60, 38, OUTLINE, fill=True)
    c.rect(21, 28, 59, 37, "#4b5b70", fill=True)
    c.line(21, 28, 59, 28, "#bdcfe0")
    c.rect(24, 31, 56, 34, "#d99b1e", fill=True)
    c.line(24, 31, 56, 31, "#ffe466")

    # Stamped glowing gold card on steel anvil below press
    c.rect(14, 73, 66, 84, OUTLINE, fill=True)
    c.rect(15, 74, 65, 83, "#3b4757", fill=True)
    c.line(15, 74, 65, 74, "#9eb2c7")
    draw_mini_card(c, 40, 58, 28, 34, 0, ELEM["gold"], pip_color="#fff9c4")

    # Gleaming gold coin freshly minted on center of card
    c.circle(40, 58, 10.5, OUTLINE)
    c.circle(40, 58, 9.2, "#c48810")
    c.circle(40, 58, 7.6, "#ffe448")
    c.circle(40, 58, 5.5, "#fff5b8")
    c.rect(39, 53, 41, 63, "#966010", fill=True)
    c.line(40, 53, 40, 63, "#ffffff")

    # Gold minting sparks bursting sideways from press impact
    for sx, sy in ((18, 44), (62, 44), (16, 62), (64, 62)):
        c.star4(sx, sy, 2, "#ffffff", "#ffe448")

    c.draw_pixel_badge("+2", CW // 2, 99, bg="#966010", border="#ffe466", fg="#ffffff")
    return c


def make_work_overclocked() -> PixelCanvas:
    """overclocked: white-hot cracked core motif bursting with overload energy, badge 'MAX'."""
    c = PixelCanvas(CW, CH)
    draw_work_card_base(c, bay_bg="#1a0d1c")

    cx, cy = 40, 53
    # Subtle dark armored card frame behind the white-hot overloaded core
    draw_mini_card(c, 40, 53, 36, 52, 0, ELEM["steel"], pip_color="#1a0d1c")

    # Blazing magenta-orange overload shockwave halo
    c.circle(cx, cy, 24.0, "#3b0a2b")
    c.circle(cx, cy, 19.5, "#7a1438")
    c.circle(cx, cy, 15.5, "#d93b14")

    # Crackling lightning arcs radiating outward
    arcs = [
        [(40, 35), (36, 24), (42, 16)],
        [(23, 53), (15, 48), (11, 56)],
        [(57, 53), (65, 47), (69, 55)],
        [(27, 40), (18, 30), (14, 24)],
        [(53, 40), (62, 30), (66, 24)],
        [(27, 66), (18, 76)],
        [(53, 66), (62, 76)],
    ]
    for pts in arcs:
        for i in range(len(pts) - 1):
            c.line(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], "#ff6ef2", thickness=2)
            c.line(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], "#ffffff", thickness=1)

    # White-hot unstable cracked reactor core sphere
    c.circle(cx, cy, 15.0, OUTLINE)
    c.circle(cx, cy, 13.6, "#ff6e24")
    c.circle(cx, cy, 11.4, "#ffe042")
    c.circle(cx, cy, 8.8, "#fff8c4")
    c.circle(cx, cy, 6.0, "#ffffff")

    # Dark jagged containment shell fragments cracking apart around the white-hot core
    c.line(31, 43, 38, 50, OUTLINE, thickness=2)
    c.line(49, 43, 43, 51, OUTLINE, thickness=2)
    c.line(40, 54, 34, 64, OUTLINE, thickness=2)
    c.line(41, 54, 48, 63, OUTLINE, thickness=2)
    # Bright white fissures blazing through the cracks
    c.line(32, 44, 39, 51, "#ffffff", thickness=1)
    c.line(48, 44, 42, 51, "#ffffff", thickness=1)
    c.line(40, 54, 35, 63, "#fff5a8", thickness=1)

    c.draw_pixel_badge("MAX", CW // 2, 99, bg="#9c1923", border="#ffe448", fg="#ffffff")
    return c


# ══════════════════════════════════════════════════════════════════════════════
# CONTACT SHEETS & MAIN
# ══════════════════════════════════════════════════════════════════════════════

PACK_GENERATORS = [
    ("standard", make_pack_standard),
    ("large", make_pack_large),
    ("premium", make_pack_premium),
    ("modifier", make_pack_modifier),
    ("upgrade", make_pack_upgrade),
    ("pattern", make_pack_pattern),
    ("pattern-large", make_pack_pattern_large),
    ("catalyst", make_pack_catalyst),
]

VOUCHER_GENERATORS = [
    ("spare-hand", make_voucher_spare_hand),
    ("spare-discard", make_voucher_spare_discard),
    ("wide-hand", make_voucher_wide_hand),
    ("core-socket", make_voucher_core_socket),
    ("wholesale", make_voucher_wholesale),
    ("reroll-valve", make_voucher_reroll_valve),
    ("interest", make_voucher_interest),
    ("reactor-amp", make_voucher_reactor_amp),
]

PATTERN_GENERATORS = [
    ("high-card", make_pattern_high_card),
    ("pair", make_pattern_pair),
    ("two-pair", make_pattern_two_pair),
    ("three-of-a-kind", make_pattern_three_of_a_kind),
    ("straight", make_pattern_straight),
    ("flush", make_pattern_flush),
    ("full-house", make_pattern_full_house),
    ("four-of-a-kind", make_pattern_four_of_a_kind),
    ("straight-flush", make_pattern_straight_flush),
]

WORK_GENERATORS = [
    ("remove", make_work_remove),
    ("clone", make_work_clone),
    ("shift-up", make_work_shift_up),
    ("shift-down", make_work_shift_down),
    ("charge", make_work_charge),
    ("amplify", make_work_amplify),
    ("recolor-red", lambda: make_work_recolor("red")),
    ("recolor-blue", lambda: make_work_recolor("blue")),
    ("recolor-green", lambda: make_work_recolor("green")),
    ("recolor-yellow", lambda: make_work_recolor("yellow")),
    ("minted", make_work_minted),
    ("overclocked", make_work_overclocked),
]


def build_patterns_contact_sheet(
    patterns: list[tuple[str, Image.Image]],
    works: list[tuple[str, Image.Image]],
    out_path: Path,
) -> None:
    """Build contact sheet of the 21 pattern & deck-work cards at 3x AND real shop size (90px wide) on #101318."""
    bg = (16, 19, 24, 255)
    pad = 16
    gap = 12
    c3_w, c3_h = CW * 3, CH * 3
    cs_w, cs_h = 90, int(round(90 * CH / CW))  # 90x135

    cols = max(len(patterns), len(works))
    sheet_w = pad * 2 + cols * c3_w + (cols - 1) * gap
    sheet_h = pad * 2 + c3_h + 22 + c3_h + 28 + cs_h + 18 + cs_h + 16
    sheet = Image.new("RGBA", (sheet_w, sheet_h), bg)

    y = pad
    for i, (_, img) in enumerate(patterns):
        sheet.alpha_composite(img.resize((c3_w, c3_h), Image.Resampling.NEAREST), (pad + i * (c3_w + gap), y))
    y += c3_h + 22

    for i, (_, img) in enumerate(works):
        sheet.alpha_composite(img.resize((c3_w, c3_h), Image.Resampling.NEAREST), (pad + i * (c3_w + gap), y))
    y += c3_h + 28

    for i, (_, img) in enumerate(patterns):
        sheet.alpha_composite(img.resize((cs_w, cs_h), Image.Resampling.LANCZOS), (pad + i * (cs_w + gap), y))
    y += cs_h + 18

    for i, (_, img) in enumerate(works):
        sheet.alpha_composite(img.resize((cs_w, cs_h), Image.Resampling.LANCZOS), (pad + i * (cs_w + gap), y))

    out_path.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(out_path, format="PNG", optimize=True)


def build_packs_contact_sheet(
    packs: list[tuple[str, Image.Image]],
    vouchers: list[tuple[str, Image.Image]],
    out_path: Path,
) -> None:
    """Build contact sheet at 3x AND at real shop size (packs 100px, vouchers 90px) on #101318,
    plus 3 reference core cards from public/art/mods for side-by-side quality comparison."""
    bg = (16, 19, 24, 255)  # #101318
    pad = 18
    gap = 14

    # Row 1: 8 packs at 3x (216x312)
    p3_w, p3_h = PW * 3, PH * 3
    # Row 2: 8 vouchers at 3x (192x264)
    v3_w, v3_h = VW * 3, VH * 3
    # Row 3: real shop size — 8 packs at 100px wide (100x144) + 3 reference mods at 100px wide
    ps_w, ps_h = 100, int(round(100 * PH / PW))
    # Row 4: real shop size — 8 vouchers at 90px wide (90x124)
    vs_w, vs_h = 90, int(round(90 * VH / VW))

    sheet_w = pad * 2 + 8 * p3_w + 7 * gap
    sheet_h = pad * 2 + p3_h + 24 + v3_h + 32 + ps_h + 24 + vs_h + 20

    sheet = Image.new("RGBA", (sheet_w, sheet_h), bg)

    # Row 1: packs 3x
    y = pad
    for i, (_, img) in enumerate(packs):
        im3 = img.resize((p3_w, p3_h), Image.Resampling.NEAREST)
        sheet.alpha_composite(im3, (pad + i * (p3_w + gap), y))
    y += p3_h + 24

    # Row 2: vouchers 3x
    for i, (_, img) in enumerate(vouchers):
        im3 = img.resize((v3_w, v3_h), Image.Resampling.NEAREST)
        sheet.alpha_composite(im3, (pad + i * (v3_w + gap), y))
    y += v3_h + 32

    # Row 3: packs at real shop size (100px wide) + 3 reference mods from public/art/mods
    for i, (_, img) in enumerate(packs):
        ims = img.resize((ps_w, ps_h), Image.Resampling.LANCZOS)
        sheet.alpha_composite(ims, (pad + i * (ps_w + gap), y))
    ref_x = pad + 8 * (ps_w + gap) + 30
    for j, mod_name in enumerate(("cmyk-core.png", "overload-forge.png", "straight-reactor.png")):
        mp = MODS_DIR / mod_name
        if mp.exists():
            mimg = Image.open(mp).convert("RGBA")
            mh = int(round(100 * mimg.height / mimg.width))
            sheet.alpha_composite(mimg.resize((100, mh), Image.Resampling.LANCZOS), (ref_x + j * (100 + gap), y))
    y += ps_h + 24

    # Row 4: vouchers at real shop size (90px wide)
    for i, (_, img) in enumerate(vouchers):
        ims = img.resize((vs_w, vs_h), Image.Resampling.LANCZOS)
        sheet.alpha_composite(ims, (pad + i * (vs_w + gap), y))

    out_path.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(out_path, format="PNG", optimize=True)


def main() -> None:
    total_bytes = 0
    packs_imgs: list[tuple[str, Image.Image]] = []
    for pid, fn in PACK_GENERATORS:
        canvas = fn()
        sz = canvas.save_scaled(PACKS_DIR / f"{pid}.png")
        total_bytes += sz
        packs_imgs.append((pid, canvas.img))
        print(f"  pack/{pid}.png: {sz:,} B")

    vouchers_imgs: list[tuple[str, Image.Image]] = []
    for vid, fn in VOUCHER_GENERATORS:
        canvas = fn()
        sz = canvas.save_scaled(VOUCHERS_DIR / f"{vid}.png")
        total_bytes += sz
        vouchers_imgs.append((vid, canvas.img))
        print(f"  voucher/{vid}.png: {sz:,} B")

    build_packs_contact_sheet(packs_imgs, vouchers_imgs, SHOTS_DIR / "r6-packs.png")
    print(f"Total packs+vouchers PNG size: {total_bytes:,} B ({total_bytes / 1024:.1f} KB)")

    pw_bytes = 0
    pattern_imgs: list[tuple[str, Image.Image]] = []
    for pid, fn in PATTERN_GENERATORS:
        canvas = fn()
        sz = canvas.save_scaled(PATTERNS_DIR / f"{pid}.png")
        pw_bytes += sz
        pattern_imgs.append((pid, canvas.img))
        print(f"  pattern/{pid}.png: {sz:,} B")

    work_imgs: list[tuple[str, Image.Image]] = []
    for wid, fn in WORK_GENERATORS:
        canvas = fn()
        sz = canvas.save_scaled(WORKS_DIR / f"{wid}.png")
        pw_bytes += sz
        work_imgs.append((wid, canvas.img))
        print(f"  work/{wid}.png: {sz:,} B")

    build_patterns_contact_sheet(pattern_imgs, work_imgs, SHOTS_DIR / "r6-patterns.png")
    all_bytes = total_bytes + pw_bytes
    print(f"Total patterns+works PNG size: {pw_bytes:,} B ({pw_bytes / 1024:.1f} KB)")
    print(f"Grand total (all {len(packs_imgs) + len(vouchers_imgs) + len(pattern_imgs) + len(work_imgs)} PNGs): {all_bytes:,} B ({all_bytes / 1024:.1f} KB)")


if __name__ == "__main__":
    main()
