#!/usr/bin/env python3
"""Generate the MELTDOWN deck card backs beside core.png in public/art/backs/*.png.

Each card back is drawn on a 64x96 pixel-art grid and upscaled 8x with NEAREST
to 512x768 RGBA PNG, matching the outline, border weight, opacity, and pixel
scale of public/art/backs/core.png, which is drawn by hand.
"""

from __future__ import annotations

import math
from pathlib import Path
from PIL import Image

REPO_ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = REPO_ROOT / "public" / "art" / "backs"

GW, GH = 64, 96
SCALE = 8


def hex_rgba(h: str, a: int = 255) -> tuple[int, int, int, int]:
    h = h.lstrip("#")
    return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16), a)


class PixelCanvas:
    def __init__(self, w: int = GW, h: int = GH, bg: str = "#0f1216") -> None:
        self.w = w
        self.h = h
        self.img = Image.new("RGBA", (w, h), hex_rgba(bg))
        self.px = self.img.load()

    def set(self, x: int, y: int, color: str | tuple[int, int, int, int]) -> None:
        if 0 <= x < self.w and 0 <= y < self.h:
            self.px[x, y] = hex_rgba(color) if isinstance(color, str) else color

    def get(self, x: int, y: int) -> tuple[int, int, int, int]:
        return self.px[x, y]

    def set_sym4(self, x: int, y: int, color: str) -> None:
        c = hex_rgba(color)
        for sx in (x, self.w - 1 - x):
            for sy in (y, self.h - 1 - y):
                self.set(sx, sy, c)

    def rect(self, x0: int, y0: int, x1: int, y1: int, color: str, fill: bool = True) -> None:
        c = hex_rgba(color)
        if fill:
            for y in range(y0, y1 + 1):
                for x in range(x0, x1 + 1):
                    self.set(x, y, c)
        else:
            for x in range(x0, x1 + 1):
                self.set(x, y0, c)
                self.set(x, y1, c)
            for y in range(y0, y1 + 1):
                self.set(x0, y, c)
                self.set(x1, y, c)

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

    def circle(
        self,
        cx: float,
        cy: float,
        r_outer: float,
        color: str,
        r_inner: float = -1.0,
    ) -> None:
        c = hex_rgba(color)
        r_out2 = r_outer * r_outer
        r_in2 = r_inner * r_inner if r_inner >= 0 else -1.0
        for y in range(max(0, int(cy - r_outer - 1)), min(self.h, int(cy + r_outer + 2))):
            for x in range(max(0, int(cx - r_outer - 1)), min(self.w, int(cx + r_outer + 2))):
                d2 = (x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2
                if d2 <= r_out2 and d2 >= r_in2:
                    self.set(x, y, c)

    def diamond(self, cx: int, cy: int, radius: int, color: str, fill: bool = True) -> None:
        c = hex_rgba(color)
        for y in range(cy - radius, cy + radius + 1):
            for x in range(cx - radius, cx + radius + 1):
                d = abs(x - cx) + abs(y - cy)
                if (fill and d <= radius) or (not fill and d == radius):
                    self.set(x, y, c)

    def plus_sym4(self, x: int, y: int, color: str) -> None:
        for dx, dy in ((0, 0), (-1, 0), (1, 0), (0, -1), (0, 1)):
            self.set_sym4(x + dx, y + dy, color)

    def draw_corner_bracket(
        self,
        outer: str,
        mid: str,
        bright: str,
        dark: str,
    ) -> None:
        """Draw 4-way symmetric corner brackets matching core.png's 1px margin & weight."""
        # Outer L-bar (starts at x=1, y=1 to leave 1px dark outer margin)
        for i in range(1, 14):
            self.set_sym4(i, 1, outer)
            self.set_sym4(1, i, outer)
        # Inner bright L-accent
        for i in range(3, 11):
            self.set_sym4(i, 3, mid)
            self.set_sym4(3, i, mid)
        for i in range(3, 8):
            self.set_sym4(i, 3, bright)
            self.set_sym4(3, i, bright)
        self.set_sym4(3, 3, bright)
        # Inner corner hook & dot
        for i in range(5, 8):
            self.set_sym4(i, 5, outer)
            self.set_sym4(5, i, outer)
        self.set_sym4(7, 7, bright)
        self.set_sym4(6, 7, mid)
        self.set_sym4(7, 6, mid)
        # Secondary step notches along border
        self.set_sym4(11, 4, outer)
        self.set_sym4(4, 11, outer)
        self.set_sym4(12, 3, dark)
        self.set_sym4(3, 12, dark)

    def draw_outer_margin(self, color: str = "#0f1216") -> None:
        self.rect(0, 0, self.w - 1, self.h - 1, color, fill=False)

    def save_scaled(self, out_path: Path) -> int:
        out = self.img.resize((self.w * SCALE, self.h * SCALE), Image.Resampling.NEAREST)
        out.save(out_path, format="PNG", optimize=True)
        return out_path.stat().st_size


# ── 1. coolant.png: teal-black, coolant coil / water drop ────────────────────
def make_coolant() -> PixelCanvas:
    c = PixelCanvas(bg="#071317")
    dark = "#071317"
    bg2 = "#0d2229"
    pipe_d = "#153b47"
    pipe_m = "#206475"
    teal = "#28b8c9"
    cyan = "#68f0ff"
    white = "#e6ffff"

    # Subtle inner panel & cooling-fin ribs on left/right edges
    c.rect(4, 4, 59, 91, bg2, fill=True)
    c.rect(2, 16, 61, 79, pipe_d, fill=False)
    for y in range(18, 78, 4):
        for x in (3, 4, 5, 6):
            c.set_sym4(x, y, pipe_m)
            c.set_sym4(x, y + 1, pipe_d)

    # Vertical conduit rails
    for y in range(12, 84):
        c.set_sym4(9, y, pipe_d)
        c.set_sym4(10, y, dark)
    for x in range(16, 48):
        c.set_sym4(x, 6, pipe_d)
        c.set_sym4(x, 9, pipe_m if x % 4 < 2 else pipe_d)

    # Corner brackets
    c.draw_corner_bracket(outer=pipe_m, mid=teal, bright=cyan, dark=pipe_d)
    c.plus_sym4(14, 14, teal)
    c.plus_sym4(32, 14, cyan)
    c.set_sym4(22, 6, cyan)
    c.set_sym4(28, 6, teal)

    # Back half of coolant coil rings (behind the drop)
    cx, cy = 32.0, 48.0
    for dy_coil in (-14, 0, 14):
        for x in range(13, 51):
            # Elliptical horizontal coil curve going behind
            nx = (x - cx) / 18.0
            if abs(nx) <= 1.0:
                y_back = int(round(cy + dy_coil - 3.5 * math.sqrt(max(0.0, 1.0 - nx * nx))))
                for t in (-1, 0, 1):
                    c.set(x, y_back + t, pipe_d if t != 0 else pipe_m)

    # Outer dark halo around central emblem for crisp 40px readability
    for y in range(22, 74):
        for x in range(16, 48):
            # Teardrop shape: pointed top at y=24, round belly centered at (32, 54) r=14
            if y < 52:
                frac = (y - 24) / 28.0
                if frac >= 0:
                    half_w = 14.5 * (frac ** 0.85)
                    if abs(x + 0.5 - cx) <= half_w + 2.5:
                        c.set(x, y, dark)
            else:
                if (x + 0.5 - cx) ** 2 + (y + 0.5 - 52.0) ** 2 <= 16.5 ** 2:
                    c.set(x, y, dark)

    # Central glowing coolant water drop
    for y in range(25, 70):
        for x in range(17, 47):
            inside = False
            dist_edge = 99.0
            if y < 52:
                frac = (y - 25) / 27.0
                if frac >= 0:
                    half_w = 13.0 * (frac ** 0.88)
                    dx = abs(x + 0.5 - cx)
                    if dx <= half_w:
                        inside = True
                        dist_edge = half_w - dx
            else:
                d = math.hypot(x + 0.5 - cx, y + 0.5 - 52.0)
                if d <= 13.2:
                    inside = True
                    dist_edge = 13.2 - d
            if inside:
                if dist_edge < 1.6:
                    c.set(x, y, pipe_m)
                elif dist_edge < 3.4:
                    c.set(x, y, teal)
                else:
                    c.set(x, y, cyan)

    # Inner dark-teal shading on bottom-right & bright specular crescent on top-left
    for y in range(36, 63):
        for x in range(21, 43):
            d = math.hypot(x + 0.5 - 32.0, y + 0.5 - 52.0)
            if 5.5 <= d <= 9.5 and x < 31 and y < 55:
                c.set(x, y, white)
            elif d <= 7.5 and x > 31 and y > 51:
                c.set(x, y, teal)
    c.rect(28, 33, 29, 38, white)
    c.set(30, 31, white)

    # Front half of helical coolant coils wrapping across the drop
    for dy_coil in (-6, 8):
        for x in range(12, 52):
            nx = (x - cx) / 19.0
            if abs(nx) <= 1.0:
                y_front = int(round(cy + dy_coil + 4.5 * math.sqrt(max(0.0, 1.0 - nx * nx))))
                c.set(x, y_front - 2, dark)
                c.set(x, y_front - 1, cyan if abs(nx) < 0.65 else teal)
                c.set(x, y_front, teal if abs(nx) < 0.75 else pipe_m)
                c.set(x, y_front + 1, pipe_d)
                c.set(x, y_front + 2, dark)

    # Top & bottom diamond pips
    c.diamond(32, 16, 3, teal, fill=True)
    c.diamond(32, 16, 1, white, fill=True)
    c.diamond(32, 80, 3, teal, fill=True)
    c.diamond(32, 80, 1, white, fill=True)

    c.draw_outer_margin("#071317")
    return c


# ── 2. surge.png: black and hot magenta-violet, a lightning ring ─────────────
def make_surge() -> PixelCanvas:
    c = PixelCanvas(bg="#0b0612")
    dark = "#0b0612"
    bg2 = "#150a24"
    vio_d = "#3a1561"
    vio_m = "#7c26c9"
    mag = "#e635f2"
    hot = "#ff6ef2"
    white = "#fff0ff"

    c.rect(4, 4, 59, 91, bg2, fill=True)

    # Subtle electric grid diamonds in background
    for y in (20, 76):
        c.diamond(32, y, 8, vio_d, fill=False)
        c.diamond(32, y, 5, vio_m, fill=False)
    for x in (11, 52):
        c.diamond(x, 48, 6, vio_d, fill=False)
        c.diamond(x, 48, 2, mag, fill=True)

    # Side rail bolts
    for y in range(16, 80):
        c.set_sym4(5, y, vio_d)
        if y % 6 == 0:
            c.set_sym4(5, y, mag)
            c.set_sym4(6, y, vio_m)

    # Corner brackets
    c.draw_corner_bracket(outer=vio_m, mid=mag, bright=hot, dark=vio_d)
    c.plus_sym4(13, 13, hot)
    c.plus_sym4(24, 6, mag)
    c.set_sym4(18, 6, white)

    # Central Lightning Ring
    cx, cy = 32.0, 48.0
    # Dark separation halo
    c.circle(cx, cy, 22.5, dark, r_inner=12.0)
    # Outer violet glow
    c.circle(cx, cy, 20.5, vio_d, r_inner=13.5)
    # Main magenta-violet ring
    c.circle(cx, cy, 19.0, vio_m, r_inner=14.8)
    c.circle(cx, cy, 18.2, mag, r_inner=15.6)
    c.circle(cx, cy, 17.4, hot, r_inner=16.3)

    # Electric jagged arcs crackling off the ring (8 directions)
    sparks = [
        [(32, 28), (30, 23), (34, 19), (32, 14)],
        [(32, 68), (34, 73), (30, 77), (32, 82)],
        [(13, 48), (9, 45), (7, 49)],
        [(51, 48), (55, 51), (57, 47)],
        [(19, 34), (14, 30), (16, 26)],
        [(45, 34), (50, 30), (48, 26)],
        [(19, 62), (14, 66), (16, 70)],
        [(45, 62), (50, 66), (48, 70)],
    ]
    for pts in sparks:
        for i in range(len(pts) - 1):
            c.line(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], mag, thickness=2)
            c.line(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], white, thickness=1)

    # Dark interior disc for crisp bolt contrast
    c.circle(cx, cy, 13.5, dark)
    c.circle(cx, cy, 11.0, bg2)

    # Bold high-contrast lightning bolt cutting through the ring center
    bolt = [
        (36, 31),
        (25, 48),
        (32, 48),
        (28, 65),
        (39, 46),
        (32, 46),
    ]
    # Fill polygon via scanline
    for y in range(30, 67):
        xs = []
        for i in range(len(bolt)):
            x0, y0 = bolt[i]
            x1, y1 = bolt[(i + 1) % len(bolt)]
            if (y0 <= y < y1) or (y1 <= y < y0):
                t = (y - y0) / (y1 - y0)
                xs.append(x0 + t * (x1 - x0))
        xs.sort()
        for k in range(0, len(xs) - 1, 2):
            for x in range(int(math.floor(xs[k])), int(math.ceil(xs[k + 1])) + 1):
                c.set(x, y, hot)
    # Bright white core down the bolt spine
    c.line(35, 34, 28, 46, white, thickness=2)
    c.line(29, 47, 36, 47, white, thickness=1)
    c.line(35, 48, 29, 61, white, thickness=2)

    c.draw_outer_margin("#0b0612")
    return c


# ── 3. scrap.png: rusty brown-grey, riveted plates and a cog ─────────────────
def make_scrap() -> PixelCanvas:
    c = PixelCanvas(bg="#14100e")
    dark = "#14100e"
    plate_d = "#29211d"
    plate_m = "#453933"
    plate_l = "#695a52"
    steel = "#94877e"
    rust_d = "#6e3418"
    rust_m = "#a85223"
    rust_l = "#d9823b"
    hi = "#cfc4b8"

    # Bolted armor plate background with seams
    c.rect(2, 2, 61, 93, plate_d, fill=True)
    c.rect(4, 4, 59, 91, plate_m, fill=False)

    # Horizontal & vertical welded plate seams
    for y in (22, 73):
        c.line(3, y, 60, y, dark)
        c.line(3, y + 1, 60, y + 1, plate_l)
    for x in (14, 49):
        c.line(x, 3, x, 21, dark)
        c.line(x + 1, 3, x + 1, 21, plate_l)
        c.line(x, 74, x, 92, dark)
        c.line(x + 1, 74, x + 1, 92, plate_l)

    # Rust patches near plate seams
    rust_patches = [
        (5, 18, 12, 21),
        (51, 18, 58, 21),
        (5, 74, 12, 77),
        (51, 74, 58, 77),
        (16, 4, 24, 7),
        (39, 88, 47, 91),
    ]
    for x0, y0, x1, y1 in rust_patches:
        for y in range(y0, y1 + 1):
            for x in range(x0, x1 + 1):
                if (x * 7 + y * 13) % 3 != 0:
                    c.set(x, y, rust_d if (x + y) % 2 == 0 else rust_m)

    # Heavy riveted corner plates
    for y in range(2, 13):
        for x in range(2, 13):
            if x + y <= 18:
                col = plate_l if (x == 2 or y == 2) else plate_m
                c.set_sym4(x, y, col)
            elif x + y == 19:
                c.set_sym4(x, y, dark)
    # Corner rivets
    for rx, ry in ((5, 5), (10, 5), (5, 10), (19, 10), (19, 18), (8, 30), (8, 48)):
        c.set_sym4(rx, ry, dark)
        c.set_sym4(rx - 1, ry - 1, hi)
        c.set_sym4(rx, ry - 1, steel)
        c.set_sym4(rx - 1, ry, plate_l)

    # Central dark recessed housing for the cog
    cx, cy = 32.0, 48.0
    c.circle(cx, cy, 22.0, dark)
    c.circle(cx, cy, 20.5, "#1b1512")

    # 8-toothed industrial cog
    for y in range(24, 72):
        for x in range(8, 56):
            dx = x + 0.5 - cx
            dy = y + 0.5 - cy
            r = math.hypot(dx, dy)
            ang = math.atan2(dy, dx)
            # 8 teeth
            tooth = math.cos(8 * ang) > 0.15
            outer_r = 20.0 if tooth else 15.8
            if 6.0 <= r <= outer_r:
                # Top-left lighting + rust shading
                light = (-dx * 0.6 - dy * 0.8) / max(1.0, r)
                if r > outer_r - 1.5:
                    col = hi if light > 0.35 else (rust_l if light > -0.1 else rust_d)
                elif 10.0 <= r <= 12.2:
                    col = plate_d
                elif light > 0.3:
                    col = steel if (x + y) % 4 != 0 else rust_l
                elif light > -0.2:
                    col = rust_m if (x * 3 + y * 5) % 5 < 3 else plate_l
                else:
                    col = rust_d
                c.set(x, y, col)
            elif outer_r < r <= outer_r + 1.4:
                c.set(x, y, dark)

    # Inner dark axle + 4 spoke cutouts + bright center bolt
    c.circle(cx, cy, 6.2, dark)
    c.circle(cx, cy, 4.5, rust_m)
    c.circle(cx, cy, 3.0, rust_l)
    c.circle(cx, cy, 1.8, dark)
    # 4 rivet dots on cog rim
    for a in range(4):
        ang = a * math.pi / 2 + math.pi / 4
        rx = int(round(cx + 13.2 * math.cos(ang)))
        ry = int(round(cy + 13.2 * math.sin(ang)))
        c.set(rx, ry, dark)
        c.set(rx - 1, ry - 1, hi)

    # Top & bottom hazard-bar plates
    c.rect(22, 8, 41, 13, dark, fill=True)
    c.rect(23, 9, 40, 12, rust_d, fill=True)
    c.rect(24, 10, 39, 11, rust_l, fill=True)
    c.rect(22, 82, 41, 87, dark, fill=True)
    c.rect(23, 83, 40, 86, rust_d, fill=True)
    c.rect(24, 84, 39, 85, rust_l, fill=True)

    c.draw_outer_margin("#14100e")
    return c


# ── 4. twin.png: split diagonally ember / ice, two facing half circles ───────
def make_twin() -> PixelCanvas:
    c = PixelCanvas(bg="#0c0c12")
    dark = "#0c0c12"
    # Ember palette (top-left)
    e_bg = "#1c0b09"
    e_d = "#541a10"
    e_m = "#b83c16"
    e_b = "#ff7726"
    e_hi = "#ffd66b"
    # Ice palette (bottom-right)
    i_bg = "#091421"
    i_d = "#133a5e"
    i_m = "#247ab8"
    i_b = "#59d3ff"
    i_hi = "#dffaff"

    # Diagonal split: line from (63, 0) to (0, 95) => x/63 + y/95 = 1
    def side(x: int, y: int) -> float:
        return (x + 0.5) / 64.0 + (y + 0.5) / 96.0 - 1.0

    for y in range(1, GH - 1):
        for x in range(1, GW - 1):
            s = side(x, y)
            if abs(s) < 0.022:
                c.set(x, y, dark)
            elif s < 0:
                c.set(x, y, e_bg)
            else:
                c.set(x, y, i_bg)

    # Diagonal subtle border frame colored by side
    for x in range(3, GW - 3):
        for y in (3, 4, GH - 5, GH - 4):
            s = side(x, y)
            if abs(s) >= 0.03:
                c.set(x, y, (e_m if y in (3, GH - 4) else e_d) if s < 0 else (i_m if y in (3, GH - 4) else i_d))
    for y in range(3, GH - 3):
        for x in (3, 4, GW - 5, GW - 4):
            s = side(x, y)
            if abs(s) >= 0.03:
                c.set(x, y, (e_m if x in (3, GW - 4) else e_d) if s < 0 else (i_m if x in (3, GW - 4) else i_d))

    # Corner brackets & rich twin-side corner filigree
    for i in range(1, 14):
        c.set(i, 1, e_b if i < 9 else e_m)
        c.set(1, i, e_b if i < 9 else e_m)
        c.set(GW - 1 - i, GH - 2, i_b if i < 9 else i_m)
        c.set(GW - 2, GH - 1 - i, i_b if i < 9 else i_m)
    for i in range(3, 10):
        c.set(i, 3, e_hi if i < 7 else e_b)
        c.set(3, i, e_hi if i < 7 else e_b)
        c.set(GW - 1 - i, GH - 4, i_hi if i < 7 else i_b)
        c.set(GW - 4, GH - 1 - i, i_hi if i < 7 else i_b)
    c.rect(6, 6, 8, 8, e_hi)
    c.rect(55, 87, 57, 89, i_hi)
    # Small diamond pips in top-left (ember) and bottom-right (ice)
    c.diamond(15, 20, 4, e_d, fill=False)
    c.diamond(15, 20, 2, e_b, fill=True)
    c.set(15, 20, e_hi)
    c.diamond(48, 75, 4, i_d, fill=False)
    c.diamond(48, 75, 2, i_b, fill=True)
    c.set(48, 75, i_hi)
    c.diamond(32, 13, 2, e_m, fill=True)
    c.diamond(32, 82, 2, i_m, fill=True)

    # Central emblem: two facing half-circles separated by the diagonal chasm
    cx, cy = 32.0, 48.0
    # Dark outer ring halo
    c.circle(cx, cy, 21.5, dark)

    for y in range(25, 71):
        for x in range(10, 54):
            s = side(x, y)
            # Offset each half-circle slightly apart along the normal so the facing gap is bold
            if s < -0.035:
                d = math.hypot(x + 0.5 - (cx - 1.2), y + 0.5 - (cy - 1.8))
                if d <= 18.2:
                    if d > 16.0:
                        c.set(x, y, e_d)
                    elif d > 13.0:
                        c.set(x, y, e_m)
                    elif d > 7.5:
                        c.set(x, y, e_b)
                    else:
                        c.set(x, y, e_hi)
            elif s > 0.035:
                d = math.hypot(x + 0.5 - (cx + 1.2), y + 0.5 - (cy + 1.8))
                if d <= 18.2:
                    if d > 16.0:
                        c.set(x, y, i_d)
                    elif d > 13.0:
                        c.set(x, y, i_m)
                    elif d > 7.5:
                        c.set(x, y, i_b)
                    else:
                        c.set(x, y, i_hi)

    # Small contrasting eye/core dots inside each half-circle
    c.circle(25.0, 40.5, 3.2, dark)
    c.circle(25.0, 40.5, 1.8, e_hi)
    c.circle(39.0, 55.5, 3.2, dark)
    c.circle(39.0, 55.5, 1.8, i_hi)

    # Bright diagonal accent ticks flanking the split
    c.line(5, 86, 17, 68, e_m)
    c.line(46, 27, 58, 9, i_m)

    c.draw_outer_margin("#0c0c12")
    return c


# ── 5. glass.png: pale smoky glass with cracks radiating from the centre ─────
def make_glass() -> PixelCanvas:
    c = PixelCanvas(bg="#8a9aa6")
    outline = "#182026"
    crack_d = "#232e36"
    shard_d = "#63737f"
    shard_m = "#8a9aa6"
    shard_l = "#b4c3cd"
    sheen = "#d5e2ea"
    spec = "#f2f9fc"

    # Pale smoky glass base with subtle diagonal reflection sheen bands
    for y in range(1, GH - 1):
        for x in range(1, GW - 1):
            band = (x * 2 + y) % 34
            if band < 5:
                c.set(x, y, sheen)
            elif band < 12:
                c.set(x, y, shard_l)
            elif band < 24:
                c.set(x, y, shard_m)
            else:
                c.set(x, y, shard_d)

    # Slightly darker faceted glass frame around edges
    c.rect(2, 2, 61, 93, shard_d, fill=False)
    c.rect(3, 3, 60, 92, sheen, fill=False)
    c.rect(4, 4, 59, 91, shard_l, fill=False)

    # Beveled glass corner prisms
    c.draw_corner_bracket(outer=crack_d, mid=shard_d, bright=spec, dark=shard_l)

    # Shade radial shards differently around the impact center (32, 48)
    cx, cy = 32, 48
    for y in range(6, 90):
        for x in range(6, 58):
            ang = math.atan2(y - cy, x - cx)
            sector = int(((ang + math.pi) / (2 * math.pi)) * 8)
            dist = math.hypot(x - cx, y - cy)
            if dist < 24:
                if sector in (0, 3, 5):
                    c.set(x, y, sheen if dist < 14 else shard_l)
                elif sector in (1, 6):
                    c.set(x, y, shard_d)
                elif sector in (2, 7):
                    c.set(x, y, spec if dist < 10 else sheen)
                else:
                    c.set(x, y, shard_m)

    # Radiating jagged cracks from the center (dark crack + bright specular edge)
    crack_paths = [
        [(32, 48), (30, 36), (34, 24), (29, 11), (31, 4)],
        [(32, 48), (35, 60), (30, 73), (34, 85), (32, 92)],
        [(32, 48), (43, 41), (53, 33), (59, 25)],
        [(32, 48), (20, 54), (11, 63), (5, 72)],
        [(32, 48), (44, 55), (53, 66), (59, 77)],
        [(32, 48), (21, 39), (12, 29), (5, 19)],
        [(32, 48), (45, 48), (57, 46)],
        [(32, 48), (19, 47), (7, 49)],
    ]
    # Secondary spiderweb cross-cracks
    cross_cracks = [
        [(30, 36), (21, 39)],
        [(30, 36), (43, 41)],
        [(43, 41), (45, 48)],
        [(44, 55), (35, 60)],
        [(35, 60), (20, 54)],
        [(20, 54), (19, 47)],
        [(34, 24), (48, 30)],
        [(30, 73), (15, 66)],
    ]
    for path in crack_paths + cross_cracks:
        for i in range(len(path) - 1):
            x0, y0 = path[i]
            x1, y1 = path[i + 1]
            # Bright specular highlight offset by (-1, -1)
            c.line(x0 - 1, y0 - 1, x1 - 1, y1 - 1, spec, thickness=1)
            c.line(x0, y0, x1, y1, crack_d, thickness=1)

    # Shattered impact star core (crisp fractured glass rather than heavy dark blob)
    c.diamond(cx, cy, 6, spec, fill=False)
    c.diamond(cx, cy, 4, crack_d, fill=False)
    c.diamond(cx, cy, 3, sheen, fill=True)
    c.diamond(cx, cy, 2, spec, fill=True)
    c.set(cx, cy, outline)
    c.set(cx - 1, cy, crack_d)
    c.set(cx + 1, cy, crack_d)
    c.set(cx, cy - 1, crack_d)
    c.set(cx, cy + 1, crack_d)

    c.draw_outer_margin(outline)
    return c


# ── 6. collapse.png: near-black, molten white-orange fissure + skull core ────
def make_collapse() -> PixelCanvas:
    c = PixelCanvas(bg="#08060a")
    dark = "#08060a"
    crust = "#151018"
    crust2 = "#261b26"
    lava_d = "#7a1912"
    lava_m = "#d93b14"
    orange = "#ff8524"
    gold = "#ffd24d"
    white = "#fffbe0"

    c.rect(3, 3, 60, 92, crust, fill=True)
    # Subtle fractured obsidian plates
    for y in range(10, 86, 12):
        c.line(4, y, 16, y + 4, crust2)
        c.line(59, y, 47, y + 4, crust2)

    # Corner obsidian brackets with ember glow
    c.draw_corner_bracket(outer=crust2, mid=lava_d, bright=orange, dark=dark)
    c.set_sym4(5, 5, gold)
    c.plus_sym4(11, 20, lava_d)
    c.set_sym4(11, 20, orange)

    # Molten vertical fissure tearing top-to-bottom
    fissure = [
        (34, 3),
        (30, 12),
        (35, 20),
        (31, 30),
        (32, 48),
        (34, 66),
        (29, 76),
        (33, 85),
        (30, 92),
    ]
    # Layered glow along the fissure
    for width, col in ((7, lava_d), (5, lava_m), (3, orange), (1, white)):
        for i in range(len(fissure) - 1):
            x0, y0 = fissure[i]
            x1, y1 = fissure[i + 1]
            c.line(x0, y0, x1, y1, col, thickness=width)

    # Branching magma cracks off the fissure
    branches = [
        [(30, 14), (21, 18), (15, 16)],
        [(35, 20), (44, 24), (50, 21)],
        [(29, 76), (19, 72), (13, 76)],
        [(34, 68), (44, 72), (51, 70)],
    ]
    for br in branches:
        for i in range(len(br) - 1):
            c.line(br[i][0], br[i][1], br[i + 1][0], br[i + 1][1], lava_m, thickness=2)
            c.line(br[i][0], br[i][1], br[i + 1][0], br[i + 1][1], orange, thickness=1)

    # Skull-like molten reactor core in the center
    cx, cy = 32.0, 46.0
    # Dark outer halo to separate cranium
    c.circle(cx, cy - 2, 16.5, dark)
    c.rect(22, 50, 41, 64, dark, fill=True)

    # Outer lava glow cranium
    c.circle(cx, cy - 2, 14.8, lava_d)
    c.circle(cx, cy - 2, 13.0, lava_m)
    c.circle(cx, cy - 2, 11.2, orange)
    c.circle(cx, cy - 2, 9.2, gold)
    c.circle(cx, cy - 3, 6.8, white)

    # Jawbone block beneath cranium
    c.rect(24, 53, 39, 62, lava_m, fill=True)
    c.rect(25, 53, 38, 60, orange, fill=True)
    c.rect(26, 53, 37, 58, gold, fill=True)

    # Hollow obsidian eye sockets (menacing angled skull eyes)
    for sx in (-5, 5):
        ex = int(cx + sx)
        c.rect(ex - 3, 42, ex + 2, 48, dark, fill=True)
        # Tiny fiery pinpoint inside socket
        c.set(ex - (1 if sx < 0 else 0), 45, orange)

    # Hollow nasal cavity
    c.rect(31, 49, 32, 52, dark, fill=True)
    c.set(31, 48, dark)
    c.set(32, 48, dark)

    # Jagged teeth slits in jaw
    for tx in (26, 29, 32, 35, 38):
        c.line(tx, 56, tx, 62, dark)

    c.draw_outer_margin("#08060a")
    return c


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)

    generators = {
        "coolant.png": make_coolant,
        "surge.png": make_surge,
        "scrap.png": make_scrap,
        "twin.png": make_twin,
        "glass.png": make_glass,
        "collapse.png": make_collapse,
    }

    for name, fn in generators.items():
        canvas = fn()
        out_path = OUT_DIR / name
        size = canvas.save_scaled(out_path)
        print(f"{name}: {GW*SCALE}x{GH*SCALE} RGBA ({size} bytes)")
        if size >= 60 * 1024:
            raise RuntimeError(f"{name} exceeded 60 KB ({size} bytes)")


if __name__ == "__main__":
    main()
