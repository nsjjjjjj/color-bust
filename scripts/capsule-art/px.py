import math
import numpy as np
from PIL import Image

W, H = 80, 120


def hex2rgb(h):
    h = h.lstrip("#")
    return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16))


def rgb_ramp(*hexes):
    return [hex2rgb(x) for x in hexes]


# Shared Steampunk Reactor Palette (matched to now-play.png and card-a.png)
STEEL = rgb_ramp("#0a0d12", "#11151a", "#1b2128", "#324150", "#5a7085", "#9ab2c7")
BRASS = rgb_ramp("#2b180b", "#59421a", "#7d5c25", "#c79a4b", "#e8c678", "#fff0b3")
COPPER = rgb_ramp("#260e08", "#5e2412", "#a34624", "#db7544", "#ffbe94")
GLASS_BG = rgb_ramp("#070c11", "#0c141c", "#14202b")

CREAM_HI = hex2rgb("#fffdf0")
CREAM = hex2rgb("#fff2cf")
CREAM_SH = hex2rgb("#d9be82")
OUTLINE = hex2rgb("#0a0d12")

ELEMS = {
    "red": {
        "name": "blaze",
        "ramp": rgb_ramp("#3b0812", "#8c151b", "#d93b1c", "#ff8c24", "#fff08a"),
        "hot": hex2rgb("#ffffff"),
        "tint": hex2rgb("#260c10"),
        "glow": hex2rgb("#ff551a"),
        "icon_hi": hex2rgb("#fff08a"),
        "icon_mid": hex2rgb("#ff6a1a"),
        "icon_dark": hex2rgb("#b81d18"),
    },
    "yellow": {
        "name": "volt",
        "ramp": rgb_ramp("#211738", "#614210", "#c29214", "#f7d62a", "#ffffb8"),
        "hot": hex2rgb("#ffffff"),
        "tint": hex2rgb("#171526"),
        "glow": hex2rgb("#ffe042"),
        "icon_hi": hex2rgb("#ffffff"),
        "icon_mid": hex2rgb("#ffe042"),
        "icon_dark": hex2rgb("#b87d0e"),
    },
    "green": {
        "name": "venom",
        "ramp": rgb_ramp("#08241b", "#0f5433", "#239947", "#6ce048", "#d7ff8f"),
        "hot": hex2rgb("#f2ffd1"),
        "tint": hex2rgb("#091c15"),
        "glow": hex2rgb("#42d95c"),
        "icon_hi": hex2rgb("#d7ff8f"),
        "icon_mid": hex2rgb("#4fe050"),
        "icon_dark": hex2rgb("#126b32"),
    },
    "blue": {
        "name": "frost",
        "ramp": rgb_ramp("#0c1b3b", "#164380", "#2285c7", "#5ed2f7", "#d9fbff"),
        "hot": hex2rgb("#ffffff"),
        "tint": hex2rgb("#0b1829"),
        "glow": hex2rgb("#52d1ff"),
        "icon_hi": hex2rgb("#ffffff"),
        "icon_mid": hex2rgb("#5ed2f7"),
        "icon_dark": hex2rgb("#1b6cb5"),
    },
}

BAYER4 = np.array([
    [0, 8, 2, 10],
    [12, 4, 14, 6],
    [3, 11, 1, 9],
    [15, 7, 13, 5],
], dtype=np.int32)


class Canvas:
    def __init__(self, w=W, h=H, bg=(0, 0, 0, 0)):
        self.w = w
        self.h = h
        self.px = np.zeros((h, w, 4), dtype=np.uint8)
        if len(bg) == 3:
            bg = (bg[0], bg[1], bg[2], 255)
        self.px[:, :] = bg

    def copy(self):
        c = Canvas(self.w, self.h)
        c.px = self.px.copy()
        return c

    def set(self, x, y, col):
        ix, iy = int(x), int(y)
        if 0 <= ix < self.w and 0 <= iy < self.h:
            if len(col) == 3:
                self.px[iy, ix] = (col[0], col[1], col[2], 255)
            else:
                self.px[iy, ix] = col

    def get(self, x, y):
        ix, iy = int(x), int(y)
        if 0 <= ix < self.w and 0 <= iy < self.h:
            return tuple(int(v) for v in self.px[iy, ix])
        return (0, 0, 0, 0)

    def rect(self, x0, y0, x1, y1, col):
        x0, y0 = max(0, int(x0)), max(0, int(y0))
        x1, y1 = min(self.w - 1, int(x1)), min(self.h - 1, int(y1))
        if x0 <= x1 and y0 <= y1:
            c = (col[0], col[1], col[2], 255) if len(col) == 3 else col
            self.px[y0:y1 + 1, x0:x1 + 1] = c

    def rect_outline(self, x0, y0, x1, y1, col):
        self.hline(x0, x1, y0, col)
        self.hline(x0, x1, y1, col)
        self.vline(x0, y0, y1, col)
        self.vline(x1, y0, y1, col)

    def hline(self, x0, x1, y, col):
        if y < 0 or y >= self.h:
            return
        a, b = max(0, int(min(x0, x1))), min(self.w - 1, int(max(x0, x1)))
        if a <= b:
            c = (col[0], col[1], col[2], 255) if len(col) == 3 else col
            self.px[int(y), a:b + 1] = c

    def vline(self, x, y0, y1, col):
        if x < 0 or x >= self.w:
            return
        a, b = max(0, int(min(y0, y1))), min(self.h - 1, int(max(y0, y1)))
        if a <= b:
            c = (col[0], col[1], col[2], 255) if len(col) == 3 else col
            self.px[a:b + 1, int(x)] = c

    def line(self, x0, y0, x1, y1, col, thickness=1):
        x0, y0, x1, y1 = int(round(x0)), int(round(y0)), int(round(x1)), int(round(y1))
        dx = abs(x1 - x0)
        dy = -abs(y1 - y0)
        sx = 1 if x0 < x1 else -1
        sy = 1 if y0 < y1 else -1
        err = dx + dy
        while True:
            if thickness == 1:
                self.set(x0, y0, col)
            else:
                r = thickness // 2
                self.circle(x0, y0, r, col)
            if x0 == x1 and y0 == y1:
                break
            e2 = 2 * err
            if e2 >= dy:
                err += dy
                x0 += sx
            if e2 <= dx:
                err += dx
                y0 += sy

    def circle(self, cx, cy, r, col):
        if r <= 0:
            self.set(cx, cy, col)
            return
        r2 = r * r + 0.25
        for y in range(int(cy - r) - 1, int(cy + r) + 2):
            for x in range(int(cx - r) - 1, int(cx + r) + 2):
                if (x - cx) ** 2 + (y - cy) ** 2 <= r2:
                    self.set(x, y, col)

    def circle_outline(self, cx, cy, r, col):
        for y in range(int(cy - r) - 1, int(cy + r) + 2):
            for x in range(int(cx - r) - 1, int(cx + r) + 2):
                d = math.hypot(x - cx, y - cy)
                if abs(d - r) <= 0.55:
                    self.set(x, y, col)

    def ellipse(self, cx, cy, rx, ry, col):
        if rx <= 0 or ry <= 0:
            return
        for y in range(int(cy - ry) - 1, int(cy + ry) + 2):
            for x in range(int(cx - rx) - 1, int(cx + rx) + 2):
                if ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1.0:
                    self.set(x, y, col)

    def poly(self, pts, col):
        if len(pts) < 3:
            return
        ys = [p[1] for p in pts]
        min_y = max(0, int(math.floor(min(ys))))
        max_y = min(self.h - 1, int(math.ceil(max(ys))))
        n = len(pts)
        for y in range(min_y, max_y + 1):
            inter = []
            for i in range(n):
                x1, y1 = pts[i]
                x2, y2 = pts[(i + 1) % n]
                if (y1 <= y < y2) or (y2 <= y < y1):
                    t = (y - y1) / (y2 - y1)
                    inter.append(x1 + t * (x2 - x1))
            inter.sort()
            for i in range(0, len(inter) - 1, 2):
                self.hline(int(round(inter[i])), int(round(inter[i + 1])), y, col)

    def dither_check(self, x, y, level):
        return (BAYER4[int(y) & 3, int(x) & 3] + 0.5) / 16.0 < level

    def blit_mask(self, mask, ox, oy, col):
        h, w = mask.shape
        for y in range(h):
            for x in range(w):
                if mask[y, x]:
                    self.set(ox + x, oy + y, col)

    def to_image(self):
        return Image.fromarray(self.px, mode="RGBA")

    def save_scaled(self, path, size=(320, 480)):
        img = self.to_image().resize(size, Image.Resampling.NEAREST)
        img.save(path)


def outline_mask_8(mask, radius=1):
    h, w = mask.shape
    out = np.zeros_like(mask, dtype=bool)
    for dy in range(-radius, radius + 1):
        for dx in range(-radius, radius + 1):
            if dx == 0 and dy == 0:
                continue
            y0_s = max(0, -dy)
            y1_s = h - max(0, dy)
            x0_s = max(0, -dx)
            x1_s = w - max(0, dx)
            y0_d = max(0, dy)
            y1_d = h - max(0, -dy)
            x0_d = max(0, dx)
            x1_d = w - max(0, -dx)
            out[y0_d:y1_d, x0_d:x1_d] |= mask[y0_s:y1_s, x0_s:x1_s]
    out &= ~mask
    return out


# Hand-crafted 8x12 bold pixel digits (0-9) for large center numbers.
# Scaled 4x -> 32x48 logical px with chamfered pixel smoothing so they look native at 80x120!
DIGITS_BIG = {
    "0": [
        ".######.",
        "########",
        "##....##",
        "##....##",
        "##....##",
        "##....##",
        "##....##",
        "##....##",
        "##....##",
        "##....##",
        "########",
        ".######.",
    ],
    "1": [
        "...###..",
        "..####..",
        ".#####..",
        "###.##..",
        "....##..",
        "....##..",
        "....##..",
        "....##..",
        "....##..",
        "....##..",
        ".#######",
        ".#######",
    ],
    "2": [
        ".######.",
        "########",
        "##....##",
        "......##",
        ".....###",
        "...####.",
        ".####...",
        "###.....",
        "##......",
        "##......",
        "########",
        "########",
    ],
    "3": [
        ".######.",
        "########",
        "##....##",
        "......##",
        "......##",
        "..#####.",
        "..#####.",
        "......##",
        "......##",
        "##....##",
        "########",
        ".######.",
    ],
    "4": [
        "....###.",
        "...####.",
        "..#####.",
        ".###.##.",
        "###..##.",
        "##...##.",
        "########",
        "########",
        ".....##.",
        ".....##.",
        ".....##.",
        ".....##.",
    ],
    "5": [
        "########",
        "########",
        "##......",
        "##......",
        "#######.",
        "########",
        "......##",
        "......##",
        "......##",
        "##....##",
        "########",
        ".######.",
    ],
    "6": [
        ".######.",
        "########",
        "##....##",
        "##......",
        "#######.",
        "########",
        "##....##",
        "##....##",
        "##....##",
        "##....##",
        "########",
        ".######.",
    ],
    "7": [
        "########",
        "########",
        "##....##",
        ".....##.",
        "....##..",
        "...##...",
        "...##...",
        "..##....",
        "..##....",
        "..##....",
        "..##....",
        "..##....",
    ],
    "8": [
        ".######.",
        "########",
        "##....##",
        "##....##",
        ".######.",
        ".######.",
        "##....##",
        "##....##",
        "##....##",
        "##....##",
        "########",
        ".######.",
    ],
    "9": [
        ".######.",
        "########",
        "##....##",
        "##....##",
        "##....##",
        "########",
        ".#######",
        "......##",
        "......##",
        "##....##",
        "########",
        ".######.",
    ],
}




def big_digit_mask(digit_str, scale=4):
    """Build 32x48 boolean mask with 1px chamfered outer corners for crisp native pixel-art look."""
    rows = DIGITS_BIG[str(digit_str)]
    rh, rw = len(rows), len(rows[0])
    m = np.zeros((rh * scale, rw * scale), dtype=bool)
    for r, row in enumerate(rows):
        for c, ch in enumerate(row):
            if ch == "#":
                m[r * scale:(r + 1) * scale, c * scale:(c + 1) * scale] = True
    # Chamfer convex corners of the scaled grid so curves read smoothly
    if scale >= 3:
        H_m, W_m = m.shape
        out = m.copy()
        for r in range(rh):
            for c in range(rw):
                if rows[r][c] != "#":
                    continue
                up = (r > 0 and rows[r - 1][c] == "#")
                dn = (r < rh - 1 and rows[r + 1][c] == "#")
                lt = (c > 0 and rows[r][c - 1] == "#")
                rt = (c < rw - 1 and rows[r][c + 1] == "#")
                y0, y1 = r * scale, (r + 1) * scale - 1
                x0, x1 = c * scale, (c + 1) * scale - 1
                if not up and not lt:
                    out[y0, x0] = False
                if not up and not rt:
                    out[y0, x1] = False
                if not dn and not lt:
                    out[y1, x0] = False
                if not dn and not rt:
                    out[y1, x1] = False
        m = out
    return m


def draw_rivet(c, x, y, ramp=STEEL):
    c.rect(x - 1, y - 1, x + 1, y + 1, ramp[0])
    c.set(x, y, ramp[4])
    c.set(x - 1, y - 1, ramp[5] if len(ramp) > 5 else ramp[4])
    c.set(x + 1, y + 1, ramp[1])


def draw_small_rivet(c, x, y, ramp=BRASS):
    c.set(x, y, ramp[4])
    c.set(x + 1, y, ramp[2])
    c.set(x, y + 1, ramp[2])
    c.set(x + 1, y + 1, ramp[0])


def draw_brass_plate(c, x0, y0, x1, y1, horizontal=True):
    """Shaded warm brass plate with light from upper-left."""
    w = max(1, x1 - x0)
    h = max(1, y1 - y0)
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            t = (x - x0) / w if horizontal else (y - y0) / h
            d = abs(t - 0.26)
            ci = 4 if d < 0.09 else (3 if d < 0.28 else (2 if d < 0.55 else 1))
            if y == y0 or x == x0:
                ci = min(5, ci + 1) if (y == y0 and x < x1) else ci
            if y == y1 or x == x1:
                ci = max(0, ci - 2)
            c.set(x, y, BRASS[ci])


def draw_fuel_rod_silhouette(c, accent_glow=None, closed_back=False):
    """
    Distinctive steampunk reactor fuel rod cartridge silhouette (80x120):
    - Top U-shaped blued-steel lifting handle (y=1..9, x=24..55)
    - Stepped beveled brass upper cap (y=9..22, x=7..72)
    - Main glass cylinder & side steel armor rails (y=22..101, x=5..74) with locking notches
    - Stepped brass lower cap (y=101..111, x=7..72)
    - Twin copper reactor plug contacts protruding at bottom (y=111..118)
    """
    # 1. Top lifting handle bail (hollow U-loop)
    c.rect(24, 1, 55, 5, STEEL[0])
    c.rect(25, 2, 54, 4, STEEL[3])
    c.hline(25, 54, 2, STEEL[5])
    c.rect(24, 4, 29, 9, STEEL[0])
    c.rect(25, 4, 28, 9, STEEL[4])
    c.rect(50, 4, 55, 9, STEEL[0])
    c.rect(51, 4, 54, 9, STEEL[3])

    # 2. Bottom twin copper reactor plug contacts
    for px0, px1 in [(20, 31), (48, 59)]:
        c.rect(px0, 111, px1, 118, COPPER[0])
        c.rect(px0 + 1, 111, px1 - 1, 117, COPPER[2])
        c.vline(px0 + 2, 111, 117, COPPER[4])
        c.vline(px0 + 3, 111, 117, COPPER[3])
        c.hline(px0 + 1, px1 - 1, 117, COPPER[1])
        c.hline(px0 + 1, px1 - 1, 114, COPPER[0])

    # 3. Main body dark silhouette
    c.rect(7, 9, 72, 111, STEEL[0])
    c.rect(5, 21, 74, 102, STEEL[0])

    # 4. Side steel armor rails (cylindrically shaded, light from upper-left)
    for x in range(6, 14):
        idx = [2, 3, 5, 4, 3, 2, 1, 0][x - 6]
        c.vline(x, 22, 100, STEEL[idx])
        c.vline(W - 1 - x, 22, 100, STEEL[max(0, idx - 1)])

    # Side locking notches carved into outer rails
    for ny in (42, 75):
        c.rect(5, ny, 7, ny + 7, (0, 0, 0, 0))
        c.vline(8, ny, ny + 7, STEEL[0])
        c.rect(W - 8, ny, W - 6, ny + 7, (0, 0, 0, 0))
        c.vline(W - 9, ny, ny + 7, STEEL[0])

    # 5. Stepped brass end-caps (top y=10..21, bottom y=101..110)
    for y0, y1 in [(10, 21), (101, 110)]:
        for y in range(y0, y1 + 1):
            for x in range(8, 72):
                t = (x - 8) / 63.0
                d = abs(t - 0.27)
                ci = 4 if d < 0.09 else (3 if d < 0.26 else (2 if d < 0.52 else 1))
                if y == y0:
                    ci = max(1, ci - 1)
                elif y == y0 + 1:
                    ci = min(5, ci + 1)
                elif y == y1:
                    ci = max(0, ci - 2)
                c.set(x, y, BRASS[ci])
        # Cooling vent slots in center-right / center
        vy = y0 + 4 if y0 == 10 else y0 + 3
        for vx in range(29, 58, 6):
            c.rect(vx, vy, vx + 2, vy + 2, BRASS[0])
            c.hline(vx, vx + 2, vy + 3, BRASS[4])
        draw_rivet(c, 12, y0 + 5 if y0 == 10 else y0 + 4, STEEL)
        draw_rivet(c, 67, y0 + 5 if y0 == 10 else y0 + 4, STEEL)

    # 6. Side clamp collars around glass
    for cy in (35, 86):
        c.rect(4, cy - 2, 14, cy + 2, STEEL[2])
        c.hline(5, 13, cy - 2, STEEL[5])
        c.hline(5, 13, cy + 2, STEEL[0])
        draw_rivet(c, 8, cy, BRASS)

        c.rect(W - 15, cy - 2, W - 5, cy + 2, STEEL[2])
        c.hline(W - 14, W - 6, cy - 2, STEEL[4])
        c.hline(W - 14, W - 6, cy + 2, STEEL[0])
        draw_rivet(c, W - 9, cy, BRASS)

    # 7. Interior bay (x=14..65, y=22..100)
    c.rect(13, 21, 66, 101, STEEL[0])
    if not closed_back:
        for x in range(14, 66):
            t = (x - 14) / 51.0
            bg = GLASS_BG[0] if (t < 0.14 or t > 0.86) else (GLASS_BG[2] if 0.22 < t < 0.44 else GLASS_BG[1])
            c.vline(x, 22, 100, bg)

    # Status lamp on upper-right brass collar (and upper-left when plain/back)
    if accent_glow:
        # Upper-right glowing status lamp
        c.rect(59, 13, 63, 17, STEEL[0])
        c.rect(60, 14, 62, 16, accent_glow)
        c.set(60, 14, (255, 255, 255))
        # Upper-left matching lamp (will be covered by corner badge on numbered cards)
        c.rect(16, 13, 20, 17, STEEL[0])
        c.rect(17, 14, 19, 16, accent_glow)
        c.set(17, 14, (255, 255, 255))


def draw_glass_overlay(c, num=5, stress_cracks=False):
    """Curved glass specular sheen + brass pressure gauge ticks + overpressure cracks."""
    # Curved left-side glass specular highlight
    for y0, y1 in [(25, 38), (48, 66), (76, 95)]:
        for y in range(y0, y1):
            r, g, b, a = c.get(17, y)
            if a > 0:
                c.set(17, y, (min(255, r + 75), min(255, g + 92), min(255, b + 102)))
            if y0 + 2 <= y <= y1 - 3:
                r2, g2, b2, a2 = c.get(18, y)
                if a2 > 0:
                    c.set(18, y, (min(255, r2 + 38), min(255, g2 + 50), min(255, b2 + 58)))

    # Right-side brass pressure gauge ticks (1..10; 0 means full 10!)
    level = 10 if num == 0 else num
    for i in range(1, 11):
        ty = int(99 - (i / 10.5) * 74)
        tick_len = 5 if i % 2 == 1 else 3
        col = BRASS[4] if i <= level else STEEL[3]
        c.hline(65 - tick_len, 65, ty, col)
        c.set(65 - tick_len, ty + 1, STEEL[0])

    if stress_cracks:
        crack_col = (242, 252, 255)
        crack_sh = (22, 14, 18)
        cracks = [
            [(14, 24), (24, 31), (19, 41), (25, 48)],
            [(24, 31), (32, 27)],
            [(65, 25), (55, 33), (61, 43), (54, 52)],
            [(55, 33), (47, 30)],
            [(14, 78), (22, 84), (17, 93)],
            [(65, 80), (57, 87), (62, 95)],
        ]
        for seg in cracks:
            for a, b in zip(seg, seg[1:]):
                c.line(a[0], a[1] + 1, b[0], b[1] + 1, crack_sh)
                c.line(a[0], a[1], b[0], b[1], crack_col)


def draw_big_digit(c, num):
    """Large bright cream (#fff2cf) digit with dark outline, ~48px tall."""
    m = big_digit_mask(str(num), scale=4)
    mh, mw = m.shape  # 48 x 32
    ox = (W - mw) // 2  # 24
    oy = 37  # Centered nicely in glass tube y=22..100 (37..84)

    # Thick 2px dark outline + crisp drop shadow
    out2 = outline_mask_8(m, radius=2)
    for y in range(mh):
        for x in range(mw):
            if m[y, x]:
                c.set(ox + x + 2, oy + y + 3, OUTLINE)
                c.set(ox + x + 3, oy + y + 2, OUTLINE)
                c.set(ox + x + 3, oy + y + 3, OUTLINE)
    c.blit_mask(out2, ox, oy, OUTLINE)

    # Bright cream fill with upper-left highlight and warm lower bevel
    for y in range(mh):
        for x in range(mw):
            if not m[y, x]:
                continue
            up = m[y - 1, x] if y > 0 else False
            left = m[y, x - 1] if x > 0 else False
            down = m[y + 1, x] if y < mh - 1 else False
            right = m[y, x + 1] if x < mw - 1 else False
            if not up or not left:
                col = CREAM_HI
            elif not down or not right:
                col = CREAM_SH
            else:
                col = CREAM
            c.set(ox + x, oy + y, col)
