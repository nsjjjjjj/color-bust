#!/usr/bin/env python3
"""Generate all 44 MELTDOWN core (36) and catalyst (8) pixel-art cards.

Native grid: 80x120 pixels, upscaled 4x with NEAREST to 320x480 palette PNGs
with transparent rounded pixel corners.
"""

from __future__ import annotations

import argparse
import math
import random
from pathlib import Path
from typing import Callable, Iterable

import numpy as np
from PIL import Image, ImageDraw, ImageFont

W, H = 80, 120
SCALE = 4
REPO_ROOT = Path(__file__).resolve().parent.parent
MODS_DIR = REPO_ROOT / "public" / "art" / "mods"
CATALYSTS_DIR = REPO_ROOT / "public" / "art" / "catalysts"
SHOTS_DIR = REPO_ROOT.parent / "shots"

TRANSPARENT = (0, 0, 0, 0)
OUTLINE = (11, 13, 20, 255)


def rgba(h: str, a: int = 255) -> tuple[int, int, int, int]:
    h = h.lstrip("#")
    return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16), a)


# Hue-shifted 5-step ramps: [darkest, dark, mid, bright, highlight]
RAMPS: dict[str, list[tuple[int, int, int, int]]] = {
    "fire": [rgba("#45101b"), rgba("#9c1d24"), rgba("#e84225"), rgba("#ff912b"), rgba("#fff08a")],
    "lava": [rgba("#2b0b14"), rgba("#781422"), rgba("#c92a2a"), rgba("#ff6e26"), rgba("#ffe066")],
    "ice": [rgba("#0c2142"), rgba("#174e87"), rgba("#2d93d6"), rgba("#75dbff"), rgba("#ebfcff")],
    "venom": [rgba("#0a291a"), rgba("#165c30"), rgba("#2da843"), rgba("#7ce846"), rgba("#e0ff9c")],
    "volt": [rgba("#402109"), rgba("#94550d"), rgba("#e09b14"), rgba("#ffe033"), rgba("#ffffd1")],
    "gold": [rgba("#3b2009"), rgba("#854f12"), rgba("#cf8e1d"), rgba("#ffd042"), rgba("#fff6b3")],
    "steel": [rgba("#161c26"), rgba("#2d394a"), rgba("#536780"), rgba("#8fa6bf"), rgba("#d7e6f5")],
    "teal": [rgba("#0b242c"), rgba("#164c59"), rgba("#278294"), rgba("#59c7d4"), rgba("#c4fbff")],
    "purple": [rgba("#1b0c2e"), rgba("#411b6b"), rgba("#7733b8"), rgba("#b96bff"), rgba("#f0d4ff")],
    "magenta": [rgba("#330a24"), rgba("#78154e"), rgba("#cc2978"), rgba("#ff66ad"), rgba("#ffd6eb")],
    "crimson": [rgba("#290710"), rgba("#6b1024"), rgba("#b81d38"), rgba("#ff475c"), rgba("#ffb8c2")],
    "bone": [rgba("#3b3036"), rgba("#706064"), rgba("#ab9c98"), rgba("#dfd6cc"), rgba("#fffaf0")],
    "brown": [rgba("#24120b"), rgba("#522a16"), rgba("#8c4e27"), rgba("#c98144"), rgba("#f5c689")],
    "obsidian": [rgba("#0d0b14"), rgba("#1d192b"), rgba("#332d4a"), rgba("#574f78"), rgba("#8d86b0")],
    "emerald": [rgba("#09261e"), rgba("#125944"), rgba("#209e70"), rgba("#5ce09e"), rgba("#ccffe4")],
    "orange": [rgba("#3d140a"), rgba("#8f3112"), rgba("#db5e1a"), rgba("#ffa02e"), rgba("#ffeb99")],
}

BAYER2 = ((0, 2), (3, 1))


class Layer:
    """80x120 RGBA pixel art canvas with crisp nearest-neighbour primitives."""

    def __init__(self, w: int = W, h: int = H, bg: tuple[int, int, int, int] = TRANSPARENT) -> None:
        self.w = w
        self.h = h
        self.buf = np.zeros((h, w, 4), dtype=np.uint8)
        if bg[3] > 0:
            self.buf[:, :] = bg

    def set(self, x: int, y: int, col: tuple[int, int, int, int]) -> None:
        if 0 <= x < self.w and 0 <= y < self.h:
            self.buf[y, x] = col

    def get(self, x: int, y: int) -> tuple[int, int, int, int]:
        if 0 <= x < self.w and 0 <= y < self.h:
            c = self.buf[y, x]
            return (int(c[0]), int(c[1]), int(c[2]), int(c[3]))
        return TRANSPARENT

    def fill_rect(self, x0: int, y0: int, x1: int, y1: int, col: tuple[int, int, int, int]) -> None:
        xa, xb = max(0, min(x0, x1)), min(self.w - 1, max(x0, x1))
        ya, yb = max(0, min(y0, y1)), min(self.h - 1, max(y0, y1))
        if xa <= xb and ya <= yb:
            self.buf[ya : yb + 1, xa : xb + 1] = col

    def hline(self, x0: int, x1: int, y: int, col: tuple[int, int, int, int]) -> None:
        self.fill_rect(x0, y, x1, y, col)

    def vline(self, x: int, y0: int, y1: int, col: tuple[int, int, int, int]) -> None:
        self.fill_rect(x, y0, x, y1, col)

    def line(self, x0: int, y0: int, x1: int, y1: int, col: tuple[int, int, int, int], r: int = 0) -> None:
        dx = abs(x1 - x0)
        dy = -abs(y1 - y0)
        sx = 1 if x0 < x1 else -1
        sy = 1 if y0 < y1 else -1
        err = dx + dy
        x, y = x0, y0
        while True:
            if r <= 0:
                self.set(x, y, col)
            else:
                self.disc(x, y, r, col)
            if x == x1 and y == y1:
                break
            e2 = 2 * err
            if e2 >= dy:
                err += dy
                x += sx
            if e2 <= dx:
                err += dx
                y += sy

    def disc(self, cx: float, cy: float, r: float, col: tuple[int, int, int, int]) -> None:
        x0 = max(0, int(math.floor(cx - r)))
        x1 = min(self.w - 1, int(math.ceil(cx + r)))
        y0 = max(0, int(math.floor(cy - r)))
        y1 = min(self.h - 1, int(math.ceil(cy + r)))
        r2 = r * r
        for y in range(y0, y1 + 1):
            dy = y - cy
            for x in range(x0, x1 + 1):
                dx = x - cx
                if dx * dx + dy * dy <= r2:
                    self.buf[y, x] = col

    def ellipse(
        self,
        cx: float,
        cy: float,
        rx: float,
        ry: float,
        col: tuple[int, int, int, int],
        angle_deg: float = 0.0,
    ) -> None:
        rad = math.radians(angle_deg)
        ca, sa = math.cos(rad), math.sin(rad)
        rmax = max(rx, ry) + 1
        x0 = max(0, int(math.floor(cx - rmax)))
        x1 = min(self.w - 1, int(math.ceil(cx + rmax)))
        y0 = max(0, int(math.floor(cy - rmax)))
        y1 = min(self.h - 1, int(math.ceil(cy + rmax)))
        for y in range(y0, y1 + 1):
            for x in range(x0, x1 + 1):
                dx, dy = x - cx, y - cy
                u = dx * ca + dy * sa
                v = -dx * sa + dy * ca
                if (u / max(rx, 0.1)) ** 2 + (v / max(ry, 0.1)) ** 2 <= 1.0:
                    self.buf[y, x] = col

    def shaded_ellipse(
        self,
        cx: float,
        cy: float,
        rx: float,
        ry: float,
        ramp: list[tuple[int, int, int, int]],
        angle_deg: float = 0.0,
        dither: bool = True,
    ) -> None:
        """Top-left lit 5-step shaded ellipse."""
        rad = math.radians(angle_deg)
        ca, sa = math.cos(rad), math.sin(rad)
        rmax = max(rx, ry) + 1
        x0 = max(0, int(math.floor(cx - rmax)))
        x1 = min(self.w - 1, int(math.ceil(cx + rmax)))
        y0 = max(0, int(math.floor(cy - rmax)))
        y1 = min(self.h - 1, int(math.ceil(cy + rmax)))
        n = len(ramp) - 1
        for y in range(y0, y1 + 1):
            for x in range(x0, x1 + 1):
                dx, dy = x - cx, y - cy
                u = (dx * ca + dy * sa) / max(rx, 0.1)
                v = (-dx * sa + dy * ca) / max(ry, 0.1)
                d2 = u * u + v * v
                if d2 <= 1.0:
                    # Sphere normal lighting from top-left (-0.55, -0.65, 0.52)
                    nz = math.sqrt(max(0.0, 1.0 - d2))
                    light = (-0.55 * u - 0.65 * v + 0.65 * nz) * 0.5 + 0.48
                    light = max(0.0, min(0.999, light))
                    pos = light * n
                    idx = int(pos)
                    if dither and idx < n:
                        frac = pos - idx
                        if frac > (BAYER2[y & 1][x & 1] + 0.5) / 4.0:
                            idx += 1
                    self.buf[y, x] = ramp[min(n, max(0, idx))]

    def poly(self, pts: list[tuple[float, float]], col: tuple[int, int, int, int]) -> None:
        if len(pts) < 3:
            return
        xs = [p[0] for p in pts]
        ys = [p[1] for p in pts]
        y0 = max(0, int(math.floor(min(ys))))
        y1 = min(self.h - 1, int(math.ceil(max(ys))))
        n = len(pts)
        for y in range(y0, y1 + 1):
            py = y + 0.5
            nodes: list[float] = []
            j = n - 1
            for i in range(n):
                yi, yj = pts[i][1], pts[j][1]
                xi, xj = pts[i][0], pts[j][0]
                if (yi < py <= yj) or (yj < py <= yi):
                    nodes.append(xi + (py - yi) / (yj - yi) * (xj - xi))
                j = i
            nodes.sort()
            for k in range(0, len(nodes) - 1, 2):
                xa = max(0, int(math.ceil(nodes[k] - 0.5)))
                xb = min(self.w - 1, int(math.floor(nodes[k + 1] - 0.5)))
                if xa <= xb:
                    self.buf[y, xa : xb + 1] = col

    def shaded_poly(
        self,
        pts: list[tuple[float, float]],
        ramp: list[tuple[int, int, int, int]],
        light_dir: tuple[float, float] = (-0.6, -0.8),
        dither: bool = True,
    ) -> None:
        """Fill polygon with directional top-left ramp shading."""
        mask = Layer(self.w, self.h)
        mask.poly(pts, (255, 255, 255, 255))
        ys, xs = np.where(mask.buf[:, :, 3] > 0)
        if len(xs) == 0:
            return
        proj = xs * light_dir[0] + ys * light_dir[1]
        pmin, pmax = float(proj.min()), float(proj.max())
        span = max(1.0, pmax - pmin)
        n = len(ramp) - 1
        for x, y, pr in zip(xs, ys, proj):
            t = (pr - pmin) / span
            pos = t * n
            idx = int(pos)
            if dither and idx < n:
                if (pos - idx) > (BAYER2[int(y) & 1][int(x) & 1] + 0.5) / 4.0:
                    idx += 1
            self.buf[int(y), int(x)] = ramp[min(n, max(0, idx))]

    def stroke_tapered(
        self,
        pts: list[tuple[float, float]],
        r_start: float,
        r_end: float,
        col: tuple[int, int, int, int],
        steps_per_seg: int = 16,
    ) -> None:
        """Draw a tapered stroke along a polyline."""
        if len(pts) < 2:
            return
        total = (len(pts) - 1) * steps_per_seg
        idx = 0
        for i in range(len(pts) - 1):
            x0, y0 = pts[i]
            x1, y1 = pts[i + 1]
            for s in range(steps_per_seg + 1):
                t_seg = s / steps_per_seg
                t_all = idx / max(1, total)
                cx = x0 + (x1 - x0) * t_seg
                cy = y0 + (y1 - y0) * t_seg
                r = r_start + (r_end - r_start) * t_all
                self.disc(cx, cy, r, col)
                if s < steps_per_seg:
                    idx += 1

    def bezier_tapered(
        self,
        p0: tuple[float, float],
        p1: tuple[float, float],
        p2: tuple[float, float],
        r0: float,
        r1: float,
        col: tuple[int, int, int, int],
        steps: int = 36,
    ) -> None:
        for i in range(steps + 1):
            t = i / steps
            mt = 1.0 - t
            cx = mt * mt * p0[0] + 2 * mt * t * p1[0] + t * t * p2[0]
            cy = mt * mt * p0[1] + 2 * mt * t * p1[1] + t * t * p2[1]
            r = r0 + (r1 - r0) * t
            self.disc(cx, cy, r, col)

    def stamp(self, x0: int, y0: int, rows: list[str], pal: dict[str, tuple[int, int, int, int]]) -> None:
        for dy, row in enumerate(rows):
            for dx, ch in enumerate(row):
                col = pal.get(ch)
                if col is not None:
                    self.set(x0 + dx, y0 + dy, col)

    def gradient_v(
        self,
        y0: int,
        y1: int,
        colors: list[tuple[int, int, int, int]],
        x0: int = 0,
        x1: int = W - 1,
        dither: bool = True,
    ) -> None:
        n = len(colors) - 1
        span = max(1, y1 - y0)
        for y in range(max(0, y0), min(self.h, y1 + 1)):
            t = (y - y0) / span
            pos = t * n
            idx = int(pos)
            frac = pos - idx
            for x in range(max(0, x0), min(self.w, x1 + 1)):
                cidx = idx
                if dither and idx < n and frac > (BAYER2[y & 1][x & 1] + 0.5) / 4.0:
                    cidx += 1
                self.buf[y, x] = colors[min(n, max(0, cidx))]

    def radial_glow(
        self,
        cx: float,
        cy: float,
        radius: float,
        colors: list[tuple[int, int, int, int]],
        dither: bool = True,
    ) -> None:
        """Radial dithered glow (colors[0]=center bright, colors[-1]=outer dark)."""
        n = len(colors) - 1
        x0 = max(0, int(cx - radius))
        x1 = min(self.w - 1, int(cx + radius))
        y0 = max(0, int(cy - radius))
        y1 = min(self.h - 1, int(cy + radius))
        for y in range(y0, y1 + 1):
            for x in range(x0, x1 + 1):
                d = math.hypot(x - cx, y - cy) / max(1.0, radius)
                if d <= 1.0:
                    pos = d * n
                    idx = int(pos)
                    if dither and idx < n and (pos - idx) > (BAYER2[y & 1][x & 1] + 0.5) / 4.0:
                        idx += 1
                    self.buf[y, x] = colors[min(n, max(0, idx))]

    def outline(self, col: tuple[int, int, int, int] = OUTLINE, corners: bool = False) -> Layer:
        """Return a new layer with a crisp 1px outline around non-transparent pixels."""
        out = Layer(self.w, self.h)
        alpha = self.buf[:, :, 3] > 0
        dil = np.zeros_like(alpha)
        # 4-connected neighbors (clean pixel-art outline)
        dil[1:, :] |= alpha[:-1, :]
        dil[:-1, :] |= alpha[1:, :]
        dil[:, 1:] |= alpha[:, :-1]
        dil[:, :-1] |= alpha[:, 1:]
        if corners:
            dil[1:, 1:] |= alpha[:-1, :-1]
            dil[1:, :-1] |= alpha[:-1, 1:]
            dil[:-1, 1:] |= alpha[1:, :-1]
            dil[:-1, :-1] |= alpha[1:, 1:]
        ring = dil & (~alpha)
        out.buf[ring] = col
        out.buf[alpha] = self.buf[alpha]
        return out

    def blit(self, other: Layer, ox: int = 0, oy: int = 0) -> None:
        x0 = max(0, ox)
        y0 = max(0, oy)
        x1 = min(self.w, ox + other.w)
        y1 = min(self.h, oy + other.h)
        if x0 >= x1 or y0 >= y1:
            return
        src = other.buf[y0 - oy : y1 - oy, x0 - ox : x1 - ox]
        dst = self.buf[y0:y1, x0:x1]
        mask = src[:, :, 3] > 0
        dst[mask] = src[mask]

    def sparkle(self, x: int, y: int, col: tuple[int, int, int, int], core: tuple[int, int, int, int] | None = None, size: int = 2) -> None:
        for d in range(-size, size + 1):
            self.set(x + d, y, col)
            self.set(x, y + d, col)
        if core is not None:
            self.set(x, y, core)


# ── Pixel Font (4x6 crisp digits + '+', 'x', '.') ──────────────────────────

FONT_4x6: dict[str, list[str]] = {
    "0": [
        ".##.",
        "#..#",
        "#.##",
        "##.#",
        "#..#",
        ".##.",
    ],
    "1": [
        "..#.",
        ".##.",
        "..#.",
        "..#.",
        "..#.",
        ".###",
    ],
    "2": [
        ".##.",
        "#..#",
        "...#",
        ".##.",
        "#...",
        "####",
    ],
    "3": [
        "###.",
        "...#",
        ".##.",
        "...#",
        "#..#",
        ".##.",
    ],
    "4": [
        "#..#",
        "#..#",
        "####",
        "...#",
        "...#",
        "...#",
    ],
    "5": [
        "####",
        "#...",
        "###.",
        "...#",
        "#..#",
        ".##.",
    ],
    "6": [
        ".##.",
        "#...",
        "###.",
        "#..#",
        "#..#",
        ".##.",
    ],
    "7": [
        "####",
        "...#",
        "..#.",
        ".#..",
        ".#..",
        ".#..",
    ],
    "8": [
        ".##.",
        "#..#",
        ".##.",
        "#..#",
        "#..#",
        ".##.",
    ],
    "9": [
        ".##.",
        "#..#",
        ".###",
        "...#",
        "..#.",
        ".##.",
    ],
    "+": [
        "....",
        "..#.",
        ".###",
        "..#.",
        "....",
        "....",
    ],
    "x": [
        "....",
        "#..#",
        ".##.",
        ".##.",
        "#..#",
        "....",
    ],
    ".": [
        "..",
        "..",
        "..",
        "..",
        "##",
        "##",
    ],
}


def draw_badge(canvas: Layer, text: str, kind: str) -> None:
    """Draw bottom effect badge: blue=POWER, red=HEAT, gold=coins, mult=white-hot orange."""
    if not text:
        return

    palettes = {
        "blue": {
            "bg": rgba("#144c8f"),
            "hi": rgba("#4ab5ff"),
            "lo": rgba("#0b2954"),
            "rim": rgba("#7be0ff"),
            "fg": rgba("#f2fbff"),
            "sh": rgba("#071a38"),
        },
        "red": {
            "bg": rgba("#a81e2c"),
            "hi": rgba("#ff594d"),
            "lo": rgba("#5c0d19"),
            "rim": rgba("#ff9c75"),
            "fg": rgba("#fff5eb"),
            "sh": rgba("#38060d"),
        },
        "gold": {
            "bg": rgba("#b57612"),
            "hi": rgba("#ffd242"),
            "lo": rgba("#633b08"),
            "rim": rgba("#fff2a1"),
            "fg": rgba("#fffce6"),
            "sh": rgba("#3d2104"),
        },
        "mult": {
            "bg": rgba("#d94b14"),
            "hi": rgba("#ff9c2b"),
            "lo": rgba("#7d1f0a"),
            "rim": rgba("#fff09e"),
            "fg": rgba("#ffffff"),
            "sh": rgba("#4a0e04"),
        },
    }
    p = palettes[kind]

    # Measure text width
    glyphs = [FONT_4x6[ch] for ch in text]
    tw = sum(len(g[0]) for g in glyphs) + max(0, len(glyphs) - 1)
    pad_x = 5
    bw = max(24, tw + pad_x * 2)
    bh = 12
    x0 = (W - bw) // 2
    x1 = x0 + bw - 1
    y0 = 100
    y1 = y0 + bh - 1

    # Rounded pill plate with 1px dark outline
    for y in range(y0 - 1, y1 + 2):
        for x in range(x0 - 1, x1 + 2):
            in_x = x0 <= x <= x1
            in_y = y0 <= y <= y1
            # Cut 1px outer corners of pill
            if (x in (x0 - 1, x1 + 1)) and (y in (y0 - 1, y1 + 1)):
                continue
            if (x in (x0, x1)) and (y in (y0, y1)):
                canvas.set(x, y, OUTLINE)
                continue
            if not (in_x and in_y):
                canvas.set(x, y, OUTLINE)
                continue
            if y == y0:
                canvas.set(x, y, p["rim"])
            elif y == y0 + 1:
                canvas.set(x, y, p["hi"])
            elif y == y1:
                canvas.set(x, y, p["lo"])
            elif x == x0 or x == x1:
                canvas.set(x, y, p["lo"])
            else:
                canvas.set(x, y, p["bg"])

    # Draw pixel text with 1px drop shadow
    cx = x0 + (bw - tw) // 2
    cy = y0 + 3
    for g in glyphs:
        gw = len(g[0])
        for dy, row in enumerate(g):
            for dx, ch in enumerate(row):
                if ch == "#":
                    canvas.set(cx + dx, cy + dy + 1, p["sh"])
                    canvas.set(cx + dx + 1, cy + dy + 1, p["sh"])
        for dy, row in enumerate(g):
            for dx, ch in enumerate(row):
                if ch == "#":
                    canvas.set(cx + dx, cy + dy, p["fg"])
        cx += gw + 1


# ── Thin 4px Card Frames (common / uncommon / rare / catalyst) ──────────────

def in_card_mask(x: int, y: int) -> bool:
    dx = min(x, W - 1 - x)
    dy = min(y, H - 1 - y)
    return (dx + dy) >= 2


def draw_frame(canvas: Layer, rarity: str) -> None:
    """Draw thin 4px pixel-art frame around interior (4..75, 4..115)."""
    if rarity == "catalyst":
        draw_catalyst_frame(canvas)
        return

    if rarity == "common":
        # Dark steel
        hi = rgba("#7d91ab")
        mid = rgba("#475569")
        dark = rgba("#262f3d")
        rivet = rgba("#a8bdd4")
        inner = rgba("#0d1017")
    elif rarity == "uncommon":
        # Teal alloy
        hi = rgba("#6ee0eb")
        mid = rgba("#288294")
        dark = rgba("#13424f")
        rivet = rgba("#c7fbff")
        inner = rgba("#081920")
    else:  # rare
        # Gleaming gold
        hi = rgba("#ffe26e")
        mid = rgba("#cc8b1d")
        dark = rgba("#6b400b")
        rivet = rgba("#fff8c7")
        inner = rgba("#1c1005")

    for y in range(H):
        for x in range(W):
            if not in_card_mask(x, y):
                canvas.buf[y, x] = TRANSPARENT
                continue
            dx = min(x, W - 1 - x)
            dy = min(y, H - 1 - y)
            if dx == 0 or dy == 0 or (dx + dy == 2):
                canvas.buf[y, x] = OUTLINE
                continue
            if x <= 2 or x >= W - 3 or y <= 2 or y >= H - 3:
                # 2px metallic bevel (indices 1..2)
                if x == 1 or y == 1:
                    canvas.buf[y, x] = hi if (x < W - 3 and y < H - 3) else mid
                elif x == W - 2 or y == H - 2:
                    canvas.buf[y, x] = dark
                else:
                    canvas.buf[y, x] = mid
                continue
            if x == 3 or x == W - 4 or y == 3 or y == H - 4:
                canvas.buf[y, x] = inner
                continue

    # Corner accents & rivets
    for cx, cy in ((2, 2), (W - 3, 2), (2, H - 3), (W - 3, H - 3)):
        canvas.set(cx, cy, rivet)
    # Corner inner notches (3px L-cut look)
    for cx, cy in ((4, 4), (W - 5, 4), (4, H - 5), (W - 5, H - 5)):
        canvas.set(cx, cy, OUTLINE)

    # Top & bottom center clasp
    for dx in (-2, -1, 0, 1):
        canvas.set(W // 2 + dx, 1, rivet if dx in (-1, 0) else mid)
        canvas.set(W // 2 + dx, 2, hi if dx in (-1, 0) else dark)
        canvas.set(W // 2 + dx, H - 2, mid if dx in (-1, 0) else dark)
    canvas.set(W // 2 - 3, 1, OUTLINE)
    canvas.set(W // 2 + 2, 1, OUTLINE)

    # Side metallic pips
    for sy in (36, 60, 84):
        canvas.set(1, sy, rivet)
        canvas.set(2, sy, hi)
        canvas.set(W - 2, sy, mid)
        canvas.set(W - 3, sy, hi)

    # Rare gets extra crown gem gleam at top center
    if rarity == "rare":
        canvas.set(W // 2 - 1, 2, rgba("#ff5964"))
        canvas.set(W // 2, 2, rgba("#ff9c75"))
        canvas.set(W // 2 - 1, 3, OUTLINE)
        canvas.set(W // 2, 3, OUTLINE)


def draw_catalyst_frame(canvas: Layer) -> None:
    """Black glass vial-like frame with magenta/orange glow conduits."""
    glass_hi = rgba("#4d3969")
    glass_mid = rgba("#261a38")
    glass_dark = rgba("#140d21")
    mag_hi = rgba("#ff7ac6")
    mag_mid = rgba("#d9268b")
    org_hi = rgba("#ffb84d")
    org_mid = rgba("#f25c19")

    for y in range(H):
        for x in range(W):
            if not in_card_mask(x, y):
                canvas.buf[y, x] = TRANSPARENT
                continue
            dx = min(x, W - 1 - x)
            dy = min(y, H - 1 - y)
            if dx == 0 or dy == 0 or (dx + dy == 2):
                canvas.buf[y, x] = OUTLINE
                continue
            if x <= 3 or x >= W - 4 or y <= 3 or y >= H - 4:
                if x == 3 or x == W - 4 or y == 3 or y == H - 4:
                    # Inner glowing energy rim: top/left magenta, bottom/right orange
                    if (x == 3 and y % 4 != 0) or (y == 3 and x % 4 != 0):
                        canvas.buf[y, x] = mag_mid if (x + y) % 2 == 0 else mag_hi
                    elif (x == W - 4 and y % 4 != 0) or (y == H - 4 and x % 4 != 0):
                        canvas.buf[y, x] = org_mid if (x + y) % 2 == 0 else org_hi
                    else:
                        canvas.buf[y, x] = OUTLINE
                elif x == 1 or y == 1:
                    canvas.buf[y, x] = glass_hi if (x < W - 3 and y < H - 3) else glass_mid
                elif x == W - 2 or y == H - 2:
                    canvas.buf[y, x] = glass_dark
                else:
                    canvas.buf[y, x] = glass_mid

    # Vial neck / stopper notch at top center & glowing corner bulbs
    for x in range(W // 2 - 7, W // 2 + 7):
        canvas.set(x, 1, rgba("#7a5ca3"))
        canvas.set(x, 2, glass_mid)
    for x in range(W // 2 - 4, W // 2 + 4):
        canvas.set(x, 2, mag_hi if x < W // 2 else org_hi)

    # Corner glowing orbs
    for cx, cy, col in (
        (2, 2, mag_hi),
        (W - 3, 2, org_hi),
        (2, H - 3, mag_hi),
        (W - 3, H - 3, org_hi),
    ):
        canvas.set(cx, cy, col)
    # Glass specular streaks on outer left rim
    for sy in range(14, 34):
        canvas.set(1, sy, rgba("#8f78b8"))
    for sy in range(44, 52):
        canvas.set(1, sy, rgba("#8f78b8"))


# ── Shared Scene Background Helpers ─────────────────────────────────────────

def bg_volcanic(c: Layer, seed: int = 1) -> None:
    rng = random.Random(seed)
    c.gradient_v(4, 115, [rgba("#14070d"), rgba("#2e0c16"), rgba("#57141c"), rgba("#87241e")])
    # Distant jagged caldera silhouettes
    for x in range(4, 76):
        h1 = 82 + int(8 * math.sin(x * 0.14) + 5 * math.cos(x * 0.31))
        for y in range(h1, 116):
            c.set(x, y, rgba("#21090f"))
    # Lava cracks in floor
    for x in range(8, 72, 11):
        c.line(x, 102, x + rng.randint(-4, 4), 115, rgba("#ff6e26"))
    # Rising embers
    for _ in range(18):
        ex, ey = rng.randint(6, 73), rng.randint(8, 92)
        c.set(ex, ey, rgba("#ff912b") if rng.random() < 0.7 else rgba("#fff08a"))


def bg_glacier(c: Layer, seed: int = 2) -> None:
    rng = random.Random(seed)
    c.gradient_v(4, 115, [rgba("#071326"), rgba("#0e284d"), rgba("#174475"), rgba("#216399")])
    # Jagged ice peaks
    peaks = [(4, 88), (18, 60), (32, 78), (52, 54), (66, 74), (76, 62), (76, 116), (4, 116)]
    c.poly(peaks, rgba("#0c2142"))
    # Highlight edges on peaks
    c.line(18, 60, 32, 78, rgba("#2d93d6"))
    c.line(52, 54, 66, 74, rgba("#2d93d6"))
    # Snowflakes
    for _ in range(20):
        sx, sy = rng.randint(6, 73), rng.randint(7, 86)
        c.set(sx, sy, rgba("#a6ebff") if rng.random() < 0.6 else rgba("#ebfcff"))


def bg_venom_cavern(c: Layer, seed: int = 3) -> None:
    rng = random.Random(seed)
    c.gradient_v(4, 115, [rgba("#06140e"), rgba("#0c291b"), rgba("#134227"), rgba("#1d6131")])
    # Dripping stalactites from top
    for sx in (10, 22, 58, 69):
        sh = rng.randint(14, 26)
        c.poly([(sx - 4, 4), (sx + 4, 4), (sx, 4 + sh)], rgba("#081c13"))
    # Bubbling acid pool at bottom
    c.fill_rect(4, 92, 75, 115, rgba("#165c30"))
    for bx in (12, 26, 44, 62, 70):
        by = rng.randint(94, 108)
        c.disc(bx, by, rng.randint(2, 4), rgba("#2da843"))
        c.set(bx - 1, by - 1, rgba("#9cf55b"))
    for _ in range(14):
        c.set(rng.randint(6, 73), rng.randint(10, 88), rgba("#5ce858"))


def bg_storm(c: Layer, seed: int = 4) -> None:
    rng = random.Random(seed)
    c.gradient_v(4, 115, [rgba("#0d0f24"), rgba("#191e42"), rgba("#2a2c59"), rgba("#3d335c")])
    # Storm clouds at top
    for cx, cy, rx, ry in ((16, 16, 16, 8), (42, 13, 20, 9), (66, 18, 15, 8)):
        c.ellipse(cx, cy, rx, ry, rgba("#12152e"))
    # Distant lightning forks
    lx = rng.randint(14, 24)
    c.line(lx, 18, lx + 4, 34, rgba("#ffe033"))
    c.line(lx + 4, 34, lx - 2, 50, rgba("#fff7b3"))
    for _ in range(14):
        c.set(rng.randint(6, 73), rng.randint(22, 95), rgba("#ffd242"))


def bg_dungeon(c: Layer, tint: str = "steel", seed: int = 5) -> None:
    rng = random.Random(seed)
    if tint == "blue":
        cols = [rgba("#081021"), rgba("#101f3d"), rgba("#172e54"), rgba("#0d1a33")]
        brick = rgba("#091326")
    elif tint == "crimson":
        cols = [rgba("#17080e"), rgba("#2e0f1a"), rgba("#451624"), rgba("#240b13")]
        brick = rgba("#12060a")
    elif tint == "purple":
        cols = [rgba("#0e081c"), rgba("#1d1038"), rgba("#2d1854"), rgba("#150b29")]
        brick = rgba("#090512")
    else:
        cols = [rgba("#0e131c"), rgba("#1a2230"), rgba("#263245"), rgba("#141b26")]
        brick = rgba("#0a0e14")
    c.gradient_v(4, 115, cols)
    # Stone archway / reactor ribs
    for y in range(12, 112, 12):
        c.hline(4, 75, y, brick)
        off = 8 if (y // 12) % 2 == 0 else 0
        for x in range(4 + off, 75, 16):
            c.vline(x, y, min(115, y + 12), brick)
    # Vignette shadow at corners
    for _ in range(12):
        c.set(rng.randint(8, 71), rng.randint(10, 92), cols[2])


def bg_void(c: Layer, seed: int = 6) -> None:
    rng = random.Random(seed)
    c.gradient_v(4, 115, [rgba("#070512"), rgba("#120b29"), rgba("#1f1142"), rgba("#0c071c")])
    # Stars & nebula dust
    for _ in range(30):
        sx, sy = rng.randint(6, 73), rng.randint(7, 108)
        col = rng.choice([rgba("#7733b8"), rgba("#b96bff"), rgba("#f0d4ff"), rgba("#59c7d4")])
        c.set(sx, sy, col)


def bg_ocean(c: Layer, seed: int = 7) -> None:
    rng = random.Random(seed)
    c.gradient_v(4, 115, [rgba("#071529"), rgba("#0e2b4d"), rgba("#164673"), rgba("#0b203b")])
    # Moon glow top-left
    c.radial_glow(18, 22, 18, [rgba("#d9f8ff"), rgba("#59c7d4"), rgba("#164673"), rgba("#0e2b4d")])
    c.disc(18, 22, 6, rgba("#ebfcff"))
    # Spray dots
    for _ in range(16):
        c.set(rng.randint(6, 73), rng.randint(12, 85), rgba("#75dbff"))


# ── BATCH 1 (Cores 1..9) ────────────────────────────────────────────────────

def draw_zero_day(c: Layer) -> None:
    """영점의 불씨: a burning ring shaped like a zero with a tiny flame spirit inside."""
    bg_volcanic(c, seed=101)
    # Hot radial glow behind the ring
    c.radial_glow(40, 52, 34, [rgba("#ff912b"), rgba("#9c1d24"), rgba("#45101b"), rgba("#1f080e")])

    subj = Layer()
    fire = RAMPS["fire"]
    # Outer burning zero ring (vertical oval ring: rx=23, ry=31, inner rx=12, ry=19)
    for y in range(14, 92):
        for x in range(10, 70):
            dx, dy = x - 40, y - 52
            do = (dx / 23.0) ** 2 + (dy / 31.0) ** 2
            di = (dx / 12.0) ** 2 + (dy / 19.0) ** 2
            if do <= 1.0 and di >= 1.0:
                # Top-left hotter, bottom-right deeper red
                t = 0.55 - 0.35 * (dx / 23.0) - 0.35 * (dy / 31.0)
                if do > 0.82:
                    t -= 0.25
                elif di < 1.25:
                    t += 0.28
                idx = min(4, max(0, int(t * 5)))
                subj.set(x, y, fire[idx])

    # Organic curved flame tongues licking upward around the ring
    tongues = [
        ((24, 30), (16, 16), (22, 10), 4.0, 0.7),
        ((39, 22), (37, 11), (43, 6), 4.5, 0.7),
        ((54, 30), (63, 18), (58, 10), 4.0, 0.7),
        ((17, 48), (10, 38), (14, 28), 3.2, 0.6),
        ((63, 48), (70, 38), (66, 28), 3.2, 0.6),
    ]
    for p0, p1, p2, r0, r1 in tongues:
        subj.bezier_tapered(p0, p1, p2, r0, r1, fire[2])
        subj.bezier_tapered(p0, p1, p2, r0 * 0.55, r1 * 0.5, fire[3])
        subj.bezier_tapered(p0, p1, p2, r0 * 0.25, 0.3, fire[4])

    # Tiny cute-fierce flame spirit hovering inside the zero hole
    spirit = Layer()
    # Teardrop flame body
    spirit.shaded_ellipse(40, 56, 7.5, 9.5, fire[1:])
    spirit.poly([(34, 52), (40, 37), (46, 52)], fire[3])
    spirit.poly([(36, 54), (40, 41), (44, 54)], fire[4])
    # Tiny glowing spirit eyes (dark sockets + white-hot pupils)
    spirit.fill_rect(36, 54, 38, 57, OUTLINE)
    spirit.fill_rect(42, 54, 44, 57, OUTLINE)
    spirit.set(37, 55, rgba("#ffffff"))
    spirit.set(43, 55, rgba("#ffffff"))
    # Little ember hands
    spirit.disc(31, 57, 2, fire[3])
    spirit.disc(49, 57, 2, fire[3])

    c.blit(subj.outline())
    c.blit(spirit.outline())
    # Extra sparks
    c.sparkle(20, 20, fire[3], fire[4], 1)
    c.sparkle(60, 22, fire[3], fire[4], 1)
    c.sparkle(40, 12, fire[4], rgba("#ffffff"), 1)


def draw_redline(c: Layer) -> None:
    """화염 심장: beating heart of lava."""
    bg_volcanic(c, seed=102)
    c.radial_glow(40, 52, 34, [rgba("#e84225"), rgba("#781422"), rgba("#2b0b14")])

    subj = Layer()
    lava = RAMPS["lava"]
    obs = RAMPS["obsidian"]

    # Aorta / magma pipes erupting from top of heart
    subj.shaded_poly([(32, 26), (30, 11), (38, 11), (39, 26)], obs)
    subj.shaded_poly([(43, 28), (47, 13), (54, 15), (49, 29)], obs)
    # Glowing magma spilling out of top vessels
    subj.disc(34, 12, 3.5, lava[3])
    subj.disc(34, 11, 2, lava[4])
    subj.disc(50, 14, 3, lava[3])
    subj.disc(50, 13, 1.5, lava[4])

    # Anatomical volcanic heart silhouette (two upper lobes + tapered lower apex)
    subj.shaded_ellipse(30, 42, 15, 16, lava)
    subj.shaded_ellipse(50, 42, 15, 16, lava)
    subj.shaded_poly([(16, 44), (64, 44), (56, 68), (40, 88), (24, 68)], lava)
    # Re-shade core bright molten center
    subj.shaded_ellipse(38, 48, 15, 18, lava[1:])

    # Cracked obsidian crust plates over the heart so lava glows through veins!
    crust_patches = [
        [(20, 38), (28, 34), (31, 45), (22, 48)],
        [(48, 33), (58, 37), (56, 48), (46, 44)],
        [(26, 56), (36, 58), (33, 72), (25, 65)],
        [(46, 54), (56, 56), (52, 70), (43, 66)],
        [(36, 73), (44, 73), (40, 85)],
    ]
    for patch in crust_patches:
        subj.shaded_poly(patch, obs[:4])

    # White-hot molten magma veins pulsing between crust plates
    veins = [
        [(33, 30), (38, 42), (34, 52), (41, 66), (40, 74)],
        [(38, 42), (48, 47), (54, 52)],
        [(34, 52), (24, 53), (20, 58)],
    ]
    for v in veins:
        subj.stroke_tapered(v, 2.0, 1.0, lava[3], steps_per_seg=10)
        subj.stroke_tapered(v, 1.0, 0.4, lava[4], steps_per_seg=10)

    # Central beating core glow
    subj.disc(39, 48, 4.5, lava[4])
    subj.disc(38, 47, 2.0, rgba("#ffffff"))

    c.blit(subj.outline())
    # Heat pulse arcs around heart
    for r_arc in (27, 32):
        for a in (-35, -20, -5, 10, 165, 180, 195, 210):
            ax = int(40 + r_arc * math.cos(math.radians(a)))
            ay = int(52 + r_arc * math.sin(math.radians(a)))
            c.set(ax, ay, lava[3])


def draw_blue_buffer(c: Layer) -> None:
    """빙하 거북: glacier tortoise with ice shell."""
    bg_glacier(c, seed=103)

    subj = Layer()
    ice = RAMPS["ice"]
    teal = RAMPS["teal"]
    steel = RAMPS["steel"]

    # Snowdrift base beneath tortoise
    subj.shaded_ellipse(40, 82, 30, 8, ice[1:])

    # Heavy sturdy glacier legs (back & front)
    subj.shaded_poly([(18, 68), (28, 68), (27, 84), (16, 84)], teal[:4])
    subj.shaded_poly([(48, 68), (58, 68), (60, 84), (49, 84)], teal[:4])
    # Ice claws
    for cx in (16, 19, 49, 52):
        subj.fill_rect(cx, 82, cx + 1, 84, ice[4])

    # Tortoise head extending left with fierce cyan eye & frosty beak
    subj.shaded_ellipse(18, 57, 10, 8, teal[1:])
    subj.shaded_poly([(8, 56), (16, 53), (15, 62), (9, 61)], teal[2:])
    # Brow ridge & glowing eye
    subj.fill_rect(12, 53, 18, 54, OUTLINE)
    subj.fill_rect(13, 55, 16, 57, OUTLINE)
    subj.fill_rect(14, 55, 15, 56, rgba("#fff08a"))
    subj.set(14, 55, rgba("#ffffff"))
    # Mouth line
    subj.hline(9, 15, 60, OUTLINE)

    # Massive domed glacier shell
    subj.shaded_ellipse(43, 56, 24, 18, ice)
    # Lower shell rim (plastron armor)
    subj.shaded_poly([(20, 67), (66, 67), (63, 73), (23, 73)], steel[1:])

    # Jagged crystalline ice mountain spires erupting from the shell!
    spires = [
        [(26, 48), (33, 24), (40, 46)],
        [(36, 44), (46, 15), (55, 46)],
        [(49, 48), (60, 26), (65, 52)],
        [(21, 54), (24, 36), (31, 52)],
    ]
    for sp in spires:
        subj.shaded_poly(sp, ice[1:])
        # Crisp bright left-face ridge highlight
        subj.line(int(sp[0][0]), int(sp[0][1]), int(sp[1][0]), int(sp[1][1]), ice[4])
        # Dark facet line down middle
        mid_x = int((sp[0][0] + sp[2][0]) / 2)
        mid_y = int((sp[0][1] + sp[2][1]) / 2)
        subj.line(int(sp[1][0]), int(sp[1][1]), mid_x, mid_y, ice[1])

    # Hexagonal shell plates along lower dome
    for px in (28, 39, 50, 60):
        subj.poly([(px - 4, 58), (px, 53), (px + 4, 58), (px, 64)], ice[2])
        subj.line(px - 4, 58, px, 53, ice[4])
        subj.line(px, 64, px + 4, 58, ice[0])

    c.blit(subj.outline())
    c.sparkle(46, 15, ice[3], rgba("#ffffff"), 2)
    c.sparkle(33, 24, ice[3], ice[4], 1)


def draw_green_loop(c: Layer) -> None:
    """쌍두 독사: two-headed venom snake."""
    bg_venom_cavern(c, seed=104)

    subj = Layer()
    ven = RAMPS["venom"]
    em = RAMPS["emerald"]
    fire = RAMPS["fire"]

    # Coiled infinity/figure-8 body looping through center
    loop_pts = []
    for i in range(45):
        t = i / 44.0 * math.pi * 2.0
        lx = 40 + 21 * math.sin(t)
        ly = 62 + 16 * math.sin(t) * math.cos(t) + 6 * math.cos(t)
        loop_pts.append((lx, ly))
    # Thick body shadow + body + bright dorsal ridge
    subj.stroke_tapered(loop_pts, 6.0, 5.5, ven[0], steps_per_seg=4)
    subj.stroke_tapered([(x - 0.5, y - 0.5) for x, y in loop_pts], 4.8, 4.4, ven[2], steps_per_seg=4)
    subj.stroke_tapered([(x - 1.2, y - 1.5) for x, y in loop_pts], 2.5, 2.2, ven[3], steps_per_seg=4)

    # Two necks rising symmetrically from the coil
    neck_l = [(28, 56), (19, 44), (22, 30)]
    neck_r = [(52, 56), (61, 44), (58, 30)]
    for neck in (neck_l, neck_r):
        subj.bezier_tapered(neck[0], neck[1], neck[2], 5.5, 4.2, ven[1])
        subj.bezier_tapered((neck[0][0] - 1, neck[0][1] - 1), (neck[1][0] - 1, neck[1][1] - 1), (neck[2][0] - 1, neck[2][1] - 1), 3.5, 2.8, ven[3])

    # Draw two fierce viper heads facing inward/outward with open fanged jaws
    def draw_viper_head(hx: int, hy: int, flip: int) -> None:
        # Hood / crest
        subj.shaded_ellipse(hx, hy, 10, 8, ven)
        # Upper snout
        subj.shaded_poly(
            [(hx, hy - 7), (hx + flip * 13, hy - 3), (hx + flip * 12, hy + 2), (hx, hy + 2)],
            ven[1:],
        )
        # Open mouth interior (dark magenta/red)
        subj.poly(
            [(hx + flip * 2, hy + 1), (hx + flip * 12, hy + 2), (hx + flip * 10, hy + 9), (hx + flip * 1, hy + 7)],
            rgba("#5c0d24"),
        )
        # Lower jaw
        subj.poly(
            [(hx, hy + 6), (hx + flip * 11, hy + 8), (hx + flip * 9, hy + 11), (hx - flip * 2, hy + 9)],
            ven[1],
        )
        # Sharp white fangs + dripping acid
        fx = hx + flip * 9
        subj.vline(fx, hy + 2, hy + 6, rgba("#ffffff"))
        subj.vline(fx - flip * 3, hy + 2, hy + 5, rgba("#ffffff"))
        subj.set(fx, hy + 8, ven[4])
        subj.set(fx, hy + 11, ven[3])
        # Glowing yellow-red slit eye
        ex = hx + flip * 3
        subj.fill_rect(ex - 1, hy - 4, ex + 2, hy - 1, OUTLINE)
        subj.fill_rect(ex, hy - 3, ex + 1, hy - 2, rgba("#ffe033"))
        subj.set(ex, hy - 3, rgba("#ffffff"))
        # Forked crimson tongue
        tx = hx + flip * 12
        subj.line(tx, hy + 5, tx + flip * 4, hy + 6, fire[2])
        subj.set(tx + flip * 5, hy + 5, fire[3])
        subj.set(tx + flip * 5, hy + 7, fire[3])

    draw_viper_head(23, 27, 1)
    draw_viper_head(57, 27, -1)

    # Scale diamond pattern along coil
    for sx, sy in ((24, 62), (34, 68), (46, 68), (56, 62), (40, 57)):
        subj.set(sx, sy, ven[4])
        subj.set(sx - 1, sy, em[2])
        subj.set(sx + 1, sy, em[2])

    c.blit(subj.outline())


def draw_yellow_ticket(c: Layer) -> None:
    """벼락부자: lucky imp struck by lightning, holding a sack of coins."""
    bg_storm(c, seed=105)
    c.radial_glow(36, 46, 30, [rgba("#94550d"), rgba("#2a2c59"), rgba("#12152e")])

    volt = RAMPS["volt"]
    gold = RAMPS["gold"]
    brown = RAMPS["brown"]
    imp_ramp = RAMPS["crimson"]  # vibrant crimson imp pops strongly off dark storm sky

    # Dramatic jagged lightning bolt crashing from top directly onto the imp's head!
    bolt = Layer()
    pts = [(48, 4), (35, 19), (44, 21), (32, 35), (40, 36), (34, 43)]
    bolt.stroke_tapered(pts, 4.2, 2.2, volt[2], steps_per_seg=8)
    bolt.stroke_tapered(pts, 2.4, 1.2, volt[3], steps_per_seg=8)
    bolt.stroke_tapered(pts, 1.0, 0.5, volt[4], steps_per_seg=8)
    c.blit(bolt.outline())

    subj = Layer()
    # Pointed devil-imp ears & spiky electrified horns
    subj.shaded_poly([(22, 44), (9, 36), (19, 52)], imp_ramp[1:])
    subj.shaded_poly([(46, 44), (58, 36), (48, 52)], imp_ramp[1:])
    subj.bezier_tapered((27, 39), (20, 27), (26, 23), 2.8, 0.8, volt[2])
    subj.bezier_tapered((41, 39), (48, 27), (43, 23), 2.8, 0.8, volt[2])

    # Imp torso, tail & stance
    subj.bezier_tapered((25, 76), (10, 74), (13, 60), 2.2, 1.0, imp_ramp[1])
    subj.poly([(10, 59), (14, 55), (16, 61)], imp_ramp[3])
    subj.shaded_poly([(22, 56), (44, 56), (42, 78), (24, 78)], imp_ramp[:4])
    subj.shaded_poly([(22, 76), (30, 76), (27, 91), (18, 91)], imp_ramp[:4])
    subj.shaded_poly([(35, 76), (43, 76), (46, 91), (37, 91)], imp_ramp[:4])

    # Expressive imp head
    subj.shaded_ellipse(34, 47, 13, 11, imp_ramp[1:])
    # Huge manic electric-shocked eyes (wide yellow irises, tiny pupils)
    subj.disc(28, 45, 4.2, OUTLINE)
    subj.disc(40, 45, 4.2, OUTLINE)
    subj.disc(28, 45, 3.0, volt[3])
    subj.disc(40, 45, 3.0, volt[3])
    subj.set(28, 45, OUTLINE)
    subj.set(40, 45, OUTLINE)
    subj.set(27, 44, rgba("#ffffff"))
    subj.set(39, 44, rgba("#ffffff"))
    # Cheeky curved fanged grin
    subj.poly([(25, 51), (43, 51), (39, 56), (29, 56)], OUTLINE)
    subj.hline(27, 41, 52, rgba("#ffffff"))
    subj.vline(28, 52, 54, rgba("#ffffff"))
    subj.vline(40, 52, 54, rgba("#ffffff"))

    # Creased cloth treasure sack slung over right side
    sack = Layer()
    sack.shaded_poly(
        [(44, 58), (58, 58), (68, 69), (67, 84), (56, 89), (42, 85), (40, 69)],
        brown,
    )
    # Cloth folds
    sack.line(48, 64, 45, 81, brown[0])
    sack.line(58, 64, 62, 81, brown[0])
    # Tied neck & gold rope
    sack.shaded_poly([(46, 54), (57, 54), (55, 60), (48, 60)], brown[1:])
    sack.hline(46, 56, 58, gold[3])
    sack.hline(46, 56, 59, gold[1])
    # Overflowing pile of shiny gold coins bursting out of top!
    for cx, cy, r in ((46, 51, 3.6), (53, 50, 3.8), (60, 53, 3.2), (50, 45, 3.0), (57, 46, 2.8)):
        sack.shaded_ellipse(cx, cy, r, r * 0.75, gold)
    # Imp arm clutching the sack
    sack.shaded_poly([(35, 63), (47, 68), (45, 74), (34, 70)], imp_ramp[2:])
    subj.blit(sack.outline())

    c.blit(subj.outline())
    # Electric arcs & flying coins
    for sx, sy in ((18, 25), (56, 26), (14, 50), (67, 55)):
        c.sparkle(sx, sy, volt[3], volt[4], 2)


def draw_odd_signal(c: Layer) -> None:
    """외눈 파수꾼: one-eyed sentinel (angular armored reactor cyclops)."""
    bg_dungeon(c, tint="blue", seed=106)
    c.radial_glow(40, 44, 32, [rgba("#2d93d6"), rgba("#10294d"), rgba("#081021")])

    subj = Layer()
    steel = RAMPS["steel"]
    ice = RAMPS["ice"]
    fire = RAMPS["fire"]

    # Angular armored pauldrons & cloak (boss-sibling silhouette)
    subj.shaded_poly([(9, 88), (12, 66), (28, 59), (52, 59), (68, 66), (71, 88)], steel[:4])
    # Beveled shoulder plates with crisp dark seams
    subj.shaded_poly([(10, 68), (24, 60), (28, 74), (11, 78)], steel[1:])
    subj.shaded_poly([(70, 68), (56, 60), (52, 74), (69, 78)], steel[:4])
    subj.line(24, 60, 28, 74, OUTLINE)
    subj.line(56, 60, 52, 74, OUTLINE)

    # Chest reactor plate with single vertical power slit (= ODD / 1)
    subj.fill_rect(32, 67, 48, 86, OUTLINE)
    subj.shaded_poly([(33, 68), (47, 68), (45, 85), (35, 85)], steel[:3])
    subj.fill_rect(38, 70, 42, 83, ice[2])
    subj.vline(40, 71, 82, ice[4])

    # Tall regal single-horned sentinel helm
    subj.shaded_poly([(36, 9), (44, 9), (47, 25), (33, 25)], ice[1:])
    subj.line(40, 10, 40, 24, ice[4])
    subj.shaded_poly([(23, 22), (57, 22), (63, 38), (58, 56), (48, 66), (32, 66), (22, 56), (17, 38)], steel)
    # Brow plate overhang
    subj.shaded_poly([(19, 32), (61, 32), (58, 37), (22, 37)], steel[2:])
    subj.hline(20, 60, 37, OUTLINE)

    # Deep visor recess + giant blazing cyclops eye!
    subj.poly([(22, 38), (58, 38), (54, 53), (26, 53)], OUTLINE)
    subj.shaded_ellipse(40, 45, 11.5, 6.5, fire[1:])
    subj.disc(40, 45, 4.5, rgba("#ffe033"))
    subj.vline(40, 40, 50, OUTLINE)
    subj.set(40, 45, rgba("#ffffff"))
    subj.set(37, 43, rgba("#ffffff"))

    # Jaw grille
    subj.shaded_poly([(29, 55), (51, 55), (47, 64), (33, 64)], steel[:3])
    for gx in (34, 38, 42, 46):
        subj.vline(gx, 56, 63, OUTLINE)

    c.blit(subj.outline())
    c.sparkle(40, 10, ice[3], rgba("#ffffff"), 2)


def draw_even_signal(c: Layer) -> None:
    """쌍눈 파수꾼: twin-eyed sentinel, sibling of the former."""
    bg_dungeon(c, tint="blue", seed=107)
    c.radial_glow(40, 44, 32, [rgba("#278294"), rgba("#10294d"), rgba("#081021")])

    subj = Layer()
    steel = RAMPS["steel"]
    teal = RAMPS["teal"]
    volt = RAMPS["volt"]

    # Matching sibling angular pauldrons with teal trim
    subj.shaded_poly([(9, 88), (12, 66), (28, 59), (52, 59), (68, 66), (71, 88)], steel[:4])
    subj.shaded_poly([(10, 68), (24, 60), (28, 74), (11, 78)], steel[1:])
    subj.shaded_poly([(70, 68), (56, 60), (52, 74), (69, 78)], steel[:4])
    subj.line(24, 60, 28, 74, OUTLINE)
    subj.line(56, 60, 52, 74, OUTLINE)

    # Chest reactor plate with TWIN vertical power slits (= EVEN / 2)
    subj.fill_rect(30, 67, 50, 86, OUTLINE)
    subj.shaded_poly([(31, 68), (49, 68), (47, 85), (33, 85)], steel[:3])
    subj.fill_rect(34, 70, 38, 83, teal[2])
    subj.fill_rect(42, 70, 46, 83, teal[2])
    subj.vline(36, 71, 82, teal[4])
    subj.vline(44, 71, 82, teal[4])

    # Sweeping twin V-crest horns
    subj.shaded_poly([(24, 25), (15, 9), (24, 13), (33, 25)], teal[1:])
    subj.shaded_poly([(56, 25), (65, 9), (56, 13), (47, 25)], teal[1:])

    # Sibling sentinel helmet with sharp central nasal keel
    subj.shaded_poly([(22, 23), (58, 23), (63, 38), (58, 56), (48, 66), (32, 66), (22, 56), (17, 38)], steel)
    subj.shaded_poly([(19, 32), (61, 32), (58, 37), (22, 37)], steel[2:])
    subj.hline(20, 60, 37, OUTLINE)

    # Split twin visor with piercing glowing twin eyes
    subj.poly([(22, 38), (58, 38), (54, 53), (26, 53)], OUTLINE)
    subj.shaded_poly([(38, 34), (42, 34), (43, 55), (37, 55)], steel[2:])
    for ex in (30, 50):
        subj.shaded_ellipse(ex, 45, 6.0, 4.8, teal[1:])
        subj.disc(ex, 45, 2.8, volt[3])
        subj.vline(ex, 42, 48, OUTLINE)
        subj.set(ex, 45, rgba("#ffffff"))
        subj.set(ex - 2, 44, rgba("#ffffff"))

    subj.shaded_poly([(29, 55), (51, 55), (47, 64), (33, 64)], steel[:3])
    for gx in (34, 38, 42, 46):
        subj.vline(gx, 56, 63, OUTLINE)

    c.blit(subj.outline())
    c.sparkle(17, 11, teal[3], rgba("#ffffff"), 1)
    c.sparkle(63, 11, teal[3], rgba("#ffffff"), 1)


def draw_cache_hit(c: Layer) -> None:
    """메아리 박쥐: bat with echo rings."""
    bg_dungeon(c, tint="purple", seed=108)

    # Expanding sonic echo rings radiating behind/below the bat
    mag = RAMPS["magenta"]
    purp = RAMPS["purple"]
    fire = RAMPS["fire"]
    for rad, col in ((34, purp[2]), (27, mag[2]), (20, mag[3]), (13, fire[3])):
        for a in range(0, 360, 2):
            rx = int(40 + rad * math.cos(math.radians(a)))
            ry = int(52 + rad * 0.85 * math.sin(math.radians(a)))
            if 5 <= rx <= 74 and 6 <= ry <= 98:
                c.set(rx, ry, col)

    subj = Layer()
    obs = RAMPS["obsidian"]

    # Sweeping dramatic bat wings spanning nearly the full width (x=7..73)
    wing_l = [(35, 46), (10, 24), (7, 48), (15, 46), (18, 60), (26, 54), (33, 62)]
    wing_r = [(45, 46), (70, 24), (73, 48), (65, 46), (62, 60), (54, 54), (47, 62)]
    subj.shaded_poly(wing_l, purp[:4])
    subj.shaded_poly(wing_r, purp[:4])
    # Wing bone ribs
    for wx, wy in ((10, 24), (7, 48), (18, 60)):
        subj.line(35, 46, wx, wy, obs[3])
    for wx, wy in ((70, 24), (73, 48), (62, 60)):
        subj.line(45, 46, wx, wy, obs[3])

    # Fuzzy bat torso & giant radar ears
    subj.shaded_poly([(29, 40), (22, 16), (37, 34)], obs[1:])
    subj.shaded_poly([(51, 40), (58, 16), (43, 34)], obs[1:])
    # Pink/magenta inner ear channels
    subj.poly([(29, 37), (25, 22), (34, 34)], mag[2])
    subj.poly([(51, 37), (55, 22), (46, 34)], mag[2])

    # Head & chest
    subj.shaded_ellipse(40, 56, 10, 14, obs[1:])
    subj.shaded_ellipse(40, 42, 11, 9, obs[1:])

    # Fierce glowing red-orange eyes
    subj.fill_rect(33, 39, 37, 42, OUTLINE)
    subj.fill_rect(43, 39, 47, 42, OUTLINE)
    subj.fill_rect(34, 40, 36, 41, fire[3])
    subj.fill_rect(44, 40, 46, 41, fire[3])
    subj.set(35, 40, rgba("#ffffff"))
    subj.set(45, 40, rgba("#ffffff"))

    # Screaming fanged mouth emitting sonic wave
    subj.fill_rect(35, 45, 45, 50, rgba("#5c0d24"))
    subj.vline(36, 45, 48, rgba("#ffffff"))
    subj.vline(44, 45, 48, rgba("#ffffff"))
    # Sonic rings right in front of mouth
    for r in (5, 9, 13):
        for a in range(30, 151, 6):
            sx = int(40 + r * math.cos(math.radians(a)))
            sy = int(48 + r * 0.7 * math.sin(math.radians(a)))
            subj.set(sx, sy, fire[4] if r == 5 else mag[3])

    c.blit(subj.outline())


def draw_splash_mode(c: Layer) -> None:
    """대해일: giant wave with a face of a leviathan (no badge — full height!)."""
    bg_ocean(c, seed=109)

    ice = RAMPS["ice"]
    teal = RAMPS["teal"]

    # Sweeping curling wave arch in background (Hokusai-style curved crest)
    wave = Layer()
    wave.bezier_tapered((8, 110), (4, 34), (44, 18), 16.0, 8.0, ice[1])
    wave.bezier_tapered((44, 18), (64, 16), (72, 38), 8.0, 2.5, ice[2])
    # Foam claw tendrils curling off the crest
    for p0, p1, p2 in (
        ((38, 17), (58, 12), (71, 25)),
        ((48, 22), (65, 24), (73, 40)),
        ((26, 24), (36, 15), (52, 14)),
    ):
        wave.bezier_tapered(p0, p1, p2, 3.2, 0.8, ice[4])
    # Deep water trough base
    wave.shaded_poly([(4, 78), (75, 84), (75, 115), (4, 115)], ice[:3])
    c.blit(wave.outline())

    # Fierce Leviathan sea-dragon head lunging out of the curling wave!
    lev = Layer()
    # Sweeping sea-foam fin-crests & horns
    lev.bezier_tapered((22, 46), (10, 28), (18, 18), 4.5, 0.8, teal[3])
    lev.bezier_tapered((56, 46), (66, 32), (62, 22), 4.0, 0.8, teal[2])
    # Sculpted dragon snout & armored brow
    lev.shaded_poly(
        [(16, 48), (30, 34), (50, 34), (62, 48), (58, 66), (40, 74), (20, 66)],
        teal[1:],
    )
    # Fierce angled brow ridges
    lev.shaded_poly([(18, 46), (36, 51), (34, 56), (17, 51)], ice[2:])
    lev.shaded_poly([(60, 46), (42, 51), (44, 56), (61, 51)], ice[2:])
    # Piercing glowing golden-cyan leviathan eyes
    lev.poly([(22, 52), (34, 55), (32, 60), (21, 57)], OUTLINE)
    lev.poly([(56, 52), (44, 55), (46, 60), (57, 57)], OUTLINE)
    lev.line(24, 55, 31, 57, rgba("#ffe033"), r=1)
    lev.line(54, 55, 47, 57, rgba("#ffe033"), r=1)
    lev.set(27, 55, rgba("#ffffff"))
    lev.set(51, 55, rgba("#ffffff"))

    # Roaring jaw wide open below with surging foam & sharp fangs!
    lev.poly([(18, 67), (39, 63), (60, 67), (56, 94), (39, 100), (22, 94)], rgba("#050f21"))
    # Lower jaw rim
    lev.bezier_tapered((20, 88), (39, 104), (58, 88), 3.8, 3.8, teal[2])
    # Sharp jagged fangs (upper & lower)
    for fx, fh in ((24, 9), (32, 7), (40, 8), (48, 7), (55, 9)):
        lev.poly([(fx - 2, 66), (fx + 2, 66), (fx, 66 + fh)], ice[4])
    for fx, fh in ((27, 7), (35, 6), (43, 6), (51, 7)):
        lev.poly([(fx - 2, 92), (fx + 2, 92), (fx, 92 - fh)], ice[3])

    # Crashing foam spray at the bottom
    for bx in (10, 22, 36, 50, 64, 72):
        lev.disc(bx, 107 + (bx % 3), 4.5, ice[3])
        lev.disc(bx - 1, 105 + (bx % 3), 2.5, ice[4])

    c.blit(lev.outline())


# ── BATCH 2 (Cores 10..18) ──────────────────────────────────────────────────

def draw_spectrum_analyzer(c: Layer) -> None:
    """사원소 정령: spirit made of the four elements."""
    bg_void(c, seed=201)
    c.radial_glow(22, 32, 24, [rgba("#9c1d24"), rgba("#2e0c16"), rgba("#120b29")])
    c.radial_glow(58, 32, 24, [rgba("#174e87"), rgba("#0c2142"), rgba("#120b29")])
    c.radial_glow(22, 70, 24, [rgba("#165c30"), rgba("#0a291a"), rgba("#120b29")])
    c.radial_glow(58, 70, 24, [rgba("#94550d"), rgba("#402109"), rgba("#120b29")])

    subj = Layer()
    fire, ice, ven, volt = RAMPS["fire"], RAMPS["ice"], RAMPS["venom"], RAMPS["volt"]

    # Swirling 4-element energy halo & mantle forming the spirit's broad silhouette
    # Top-left blazing fire shoulder & flame plume
    subj.bezier_tapered((36, 48), (16, 44), (12, 18), 9.0, 1.5, fire[1])
    subj.bezier_tapered((35, 48), (18, 42), (14, 21), 6.0, 1.0, fire[2])
    subj.bezier_tapered((34, 48), (20, 41), (16, 25), 3.0, 0.5, fire[4])
    # Top-right jagged frost crystal shoulder & spires
    subj.shaded_poly([(44, 48), (64, 16), (69, 32), (56, 52)], ice[1:])
    subj.shaded_poly([(48, 50), (70, 38), (66, 50), (50, 56)], ice[2:])
    subj.line(46, 46, 64, 18, ice[4])
    # Bottom-left coiling venom-emerald spirit robe tail
    subj.bezier_tapered((38, 60), (20, 66), (14, 86), 8.5, 2.0, ven[1])
    subj.bezier_tapered((38, 60), (22, 66), (16, 83), 5.0, 1.0, ven[3])
    # Bottom-right crackling volt lightning robe & fork
    subj.bezier_tapered((42, 60), (60, 66), (66, 86), 8.5, 2.0, volt[1])
    bolt = [(44, 60), (58, 66), (52, 74), (66, 84)]
    subj.stroke_tapered(bolt, 3.2, 1.0, volt[3], steps_per_seg=8)
    subj.stroke_tapered(bolt, 1.5, 0.5, volt[4], steps_per_seg=8)

    # Central ethereal spirit hood & cloak
    subj.shaded_poly([(40, 16), (54, 30), (52, 58), (40, 86), (28, 58), (26, 30)], RAMPS["obsidian"][1:])
    # Glowing elemental trim along hood
    subj.line(40, 17, 28, 30, fire[3])
    subj.line(40, 17, 52, 30, ice[3])
    # Floating luminous spirit mask & 4-element crown
    subj.shaded_poly([(40, 25), (49, 36), (46, 50), (40, 55), (34, 50), (31, 36)], RAMPS["bone"])
    subj.fill_rect(34, 38, 38, 42, OUTLINE)
    subj.fill_rect(42, 38, 46, 42, OUTLINE)
    subj.fill_rect(35, 39, 37, 41, fire[4])
    subj.fill_rect(43, 39, 45, 41, ice[4])
    # Glowing heart core
    subj.poly([(40, 58), (46, 66), (40, 74), (34, 66)], OUTLINE)
    subj.poly([(40, 60), (44, 66), (40, 72), (36, 66)], rgba("#ffffff"))

    c.blit(subj.outline())
    c.sparkle(13, 17, fire[3], fire[4], 2)
    c.sparkle(65, 16, ice[3], rgba("#ffffff"), 2)
    c.sparkle(14, 86, ven[3], ven[4], 2)
    c.sparkle(66, 84, volt[3], volt[4], 2)


def draw_monochrome_monitor(c: Layer) -> None:
    """순혈의 깃발: war banner of one single colour held by a knight's gauntlet."""
    bg_dungeon(c, tint="crimson", seed=202)
    c.radial_glow(44, 42, 34, [rgba("#6b1024"), rgba("#2e0f1a"), rgba("#14070d")])

    subj = Layer()
    crim = RAMPS["crimson"]
    steel = RAMPS["steel"]
    gold = RAMPS["gold"]

    # Diagonal spear pole rising from bottom-left to top-center-left
    subj.stroke_tapered([(18, 92), (24, 14)], 2.2, 2.0, steel[2], steps_per_seg=20)
    subj.stroke_tapered([(17, 92), (23, 14)], 0.9, 0.8, steel[4], steps_per_seg=20)
    # Golden spearhead finial at top
    subj.shaded_poly([(24, 7), (29, 16), (24, 20), (19, 16)], gold[1:])

    # Grand single-color pure crimson war banner billowing dramatically to the right!
    banner = [
        (25, 19), (44, 15), (68, 22), (62, 34), (71, 44),
        (58, 56), (66, 68), (44, 64), (22, 68),
    ]
    subj.shaded_poly(banner, crim[1:])
    # Billowing cloth folds (light & dark ribbons within the single crimson hue)
    subj.bezier_tapered((25, 28), (44, 24), (62, 32), 2.5, 1.5, crim[3])
    subj.bezier_tapered((24, 46), (42, 42), (60, 50), 2.5, 1.5, crim[3])
    subj.bezier_tapered((24, 37), (43, 34), (58, 41), 2.0, 1.2, crim[0])
    subj.bezier_tapered((23, 56), (41, 53), (56, 60), 2.0, 1.2, crim[0])
    # Bold pure-red heraldic flame emblem on the banner (monochrome lighter crimson)
    subj.poly([(43, 28), (49, 41), (43, 52), (37, 41)], crim[4])
    subj.poly([(43, 33), (46, 41), (43, 47), (40, 41)], crim[2])

    # Armored steel knight's gauntlet gripping the lower pole!
    gaunt = Layer()
    gaunt.shaded_poly([(8, 95), (14, 76), (28, 73), (32, 83), (24, 95)], steel)
    # Clenched armored fingers wrapping around pole
    for fy in (72, 76, 80, 84):
        gaunt.shaded_poly([(15, fy), (29, fy - 1), (30, fy + 3), (16, fy + 4)], steel[1:])
        gaunt.hline(16, 28, fy + 3, OUTLINE)
    # Thumb across front
    gaunt.shaded_poly([(12, 71), (22, 70), (23, 75), (13, 76)], steel[2:])
    subj.blit(gaunt.outline())

    c.blit(subj.outline())


def draw_sequence_accelerator(c: Layer) -> None:
    """질주하는 전차: flaming chariot at full speed."""
    bg_volcanic(c, seed=203)
    # Blazing speed lines streaming right-to-left
    for sy, sx0, sx1 in ((18, 6, 48), (28, 10, 62), (42, 6, 36), (78, 8, 70)):
        c.hline(sx0, sx1, sy, rgba("#9c1d24"))

    subj = Layer()
    fire = RAMPS["fire"]
    steel = RAMPS["steel"]
    gold = RAMPS["gold"]

    # Sweeping roaring flame plume trailing off the chariot's rear
    for p0, p1, p2, r0 in (
        ((32, 46), (18, 36), (6, 26), 6.5),
        ((30, 56), (15, 54), (5, 52), 8.0),
        ((32, 68), (16, 70), (6, 76), 6.5),
    ):
        subj.bezier_tapered(p0, p1, p2, r0, 1.0, fire[2])
        subj.bezier_tapered(p0, p1, p2, r0 * 0.55, 0.5, fire[4])

    # Horned flaming charioteer leaning forward gripping reins!
    subj.shaded_poly([(28, 30), (44, 30), (48, 46), (26, 46)], steel[:4])
    subj.shaded_ellipse(39, 25, 7, 7, steel[1:])
    # Swept-back flaming helmet plume
    subj.bezier_tapered((36, 21), (22, 16), (12, 22), 4.0, 0.8, fire[2])
    subj.bezier_tapered((36, 21), (24, 18), (16, 22), 2.0, 0.4, fire[4])
    subj.fill_rect(41, 24, 45, 26, fire[4])  # glowing visor slit

    # Sleek, low-slung aggressive war chariot hull with curved golden prow
    subj.shaded_poly([(24, 44), (56, 42), (73, 56), (66, 70), (26, 70)], steel)
    subj.shaded_poly([(48, 42), (74, 52), (68, 62), (50, 58)], gold[1:])
    # Forward blade ram
    subj.shaded_poly([(66, 54), (76, 58), (64, 64)], fire[3])
    subj.line(50, 44, 72, 52, gold[4])

    # Giant blazing spoked wheel spinning in foreground!
    wx, wy = 44, 70
    subj.shaded_ellipse(wx, wy, 17, 17, fire[1:])
    subj.disc(wx, wy, 13, steel[0])
    subj.disc(wx, wy, 11, rgba("#1a0a10"))
    for deg in range(0, 180, 30):
        rad = math.radians(deg)
        subj.line(
            int(wx - 11 * math.cos(rad)), int(wy - 11 * math.sin(rad)),
            int(wx + 11 * math.cos(rad)), int(wy + 11 * math.sin(rad)),
            gold[2],
        )
    subj.shaded_ellipse(wx, wy, 5, 5, gold[1:])
    subj.disc(wx, wy, 2, fire[4])

    # Scorched speed track
    subj.hline(6, 73, 88, fire[3])
    subj.hline(12, 66, 90, fire[2])

    c.blit(subj.outline())


def draw_full_stack(c: Layer) -> None:
    """철벽 요새: iron fortress with glowing gate."""
    bg_dungeon(c, tint="blue", seed=204)
    c.radial_glow(40, 68, 34, [rgba("#2d93d6"), rgba("#10294d"), rgba("#081021")])

    subj = Layer()
    steel = RAMPS["steel"]
    ice = RAMPS["ice"]
    teal = RAMPS["teal"]

    # High central keep rising in back
    subj.shaded_poly([(26, 18), (54, 18), (56, 52), (24, 52)], steel[:4])
    # Keep crenellations
    for cx in (26, 33, 40, 47, 51):
        subj.fill_rect(cx, 13, cx + 3, 18, steel[2])
        subj.hline(cx, cx + 3, 13, steel[4])

    # Twin heavy flanking iron towers
    for tx0, tx1 in ((9, 25), (55, 71)):
        subj.shaded_poly([(tx0, 28), (tx1, 28), (tx1 + 1, 90), (tx0 - 1, 90)], steel)
        # Battlements on each tower
        for bx in range(tx0, tx1 - 1, 5):
            subj.fill_rect(bx, 23, bx + 3, 28, steel[3])
        # Glowing arrow slits
        mx = (tx0 + tx1) // 2
        subj.fill_rect(mx - 1, 38, mx + 1, 47, OUTLINE)
        subj.vline(mx, 39, 46, ice[3])
        subj.fill_rect(mx - 1, 56, mx + 1, 65, OUTLINE)
        subj.vline(mx, 57, 64, ice[3])

    # Main fortress curtain wall
    subj.shaded_poly([(22, 44), (58, 44), (58, 90), (22, 90)], steel[:4])
    # Riveted horizontal iron bands
    for ry in (47, 86):
        subj.hline(10, 70, ry, steel[4])
        subj.hline(10, 70, ry + 1, OUTLINE)

    # Massive arched glowing reactor gate in center!
    subj.poly([(28, 90), (28, 62), (34, 54), (46, 54), (52, 62), (52, 90)], OUTLINE)
    # Blazing cyan-white energy inside the gate
    for y in range(56, 90):
        for x in range(30, 50):
            if (x - 40) ** 2 / 100.0 + min(0, y - 64) ** 2 / 64.0 <= 1.0:
                d = abs(x - 40) / 10.0
                col = ice[4] if d < 0.35 else (ice[3] if d < 0.7 else ice[2])
                subj.set(x, y, col)
    # Heavy iron portcullis bars across the glowing gate
    for gx in (34, 40, 46):
        subj.vline(gx, 56, 89, OUTLINE)
    for gy in (65, 74, 83):
        subj.hline(30, 50, gy, OUTLINE)

    c.blit(subj.outline())
    c.sparkle(40, 68, ice[4], rgba("#ffffff"), 2)


def draw_spare_battery(c: Layer) -> None:
    """비축 두더지: mole guarding glowing fuel jars."""
    bg_dungeon(c, tint="steel", seed=205)
    # Underground cavern arch & dirt floor
    c.fill_rect(4, 78, 75, 115, rgba("#1c110b"))
    c.radial_glow(52, 64, 28, [rgba("#278294"), rgba("#132e38"), rgba("#0e131c")])

    subj = Layer()
    brown = RAMPS["brown"]
    steel = RAMPS["steel"]
    teal = RAMPS["teal"]
    ice = RAMPS["ice"]
    gold = RAMPS["gold"]

    # Three glowing glass fuel jars stacked on the right
    def draw_jar(jx: int, jy: int, w: int, h: int) -> None:
        # Jar body outline & glowing plasma fill
        subj.fill_rect(jx - w // 2, jy, jx + w // 2, jy + h, OUTLINE)
        subj.fill_rect(jx - w // 2 + 1, jy + 2, jx + w // 2 - 1, jy + h - 1, teal[2])
        subj.fill_rect(jx - w // 2 + 2, jy + 4, jx + w // 2 - 2, jy + h - 2, teal[3])
        subj.vline(jx - w // 2 + 2, jy + 3, jy + h - 3, ice[4])  # glass highlight
        # Bubbles inside jar
        subj.set(jx + 1, jy + h - 5, rgba("#ffffff"))
        subj.set(jx - 1, jy + 6, rgba("#ffffff"))
        # Metal screw lid
        subj.fill_rect(jx - w // 2 + 1, jy - 3, jx + w // 2 - 1, jy, steel[3])
        subj.hline(jx - w // 2 + 1, jx + w // 2 - 1, jy - 3, steel[4])

    draw_jar(61, 50, 14, 34)
    draw_jar(48, 56, 14, 28)
    draw_jar(56, 30, 12, 19)

    # Tough cute armored mole crouched on left, fiercely guarding its jars!
    # Stout brown furry body
    subj.shaded_ellipse(27, 67, 16, 18, brown)
    # Miner's brass helmet with glowing headlamp!
    subj.shaded_ellipse(28, 39, 14, 10, gold[:4])
    subj.hline(14, 42, 43, gold[3])
    subj.disc(34, 38, 3.5, OUTLINE)
    subj.disc(34, 38, 2.2, rgba("#fff6b3"))
    subj.set(34, 38, rgba("#ffffff"))
    # Mole snout (pinkish-tan nose) & whiskers
    subj.shaded_ellipse(30, 50, 12, 9, brown[1:])
    subj.shaded_ellipse(38, 51, 5, 4, RAMPS["magenta"][2:])
    subj.set(39, 50, rgba("#ffffff"))
    # Brass miner goggles over eyes
    subj.disc(25, 47, 4.0, gold[2])
    subj.disc(25, 47, 2.5, ice[3])
    subj.set(24, 46, rgba("#ffffff"))
    # Big armored digging claws hugging the front jar!
    subj.shaded_ellipse(16, 70, 7, 5, brown[2:])
    subj.shaded_ellipse(39, 68, 7, 5, brown[2:])
    for cy in (66, 69, 72):
        subj.hline(43, 47, cy, RAMPS["bone"][4])
        subj.hline(9, 13, cy + 2, RAMPS["bone"][4])

    c.blit(subj.outline())


def draw_last_commit(c: Layer) -> None:
    """최후의 포효: roaring dragon head."""
    bg_volcanic(c, seed=206)
    c.radial_glow(54, 54, 34, [rgba("#ff912b"), rgba("#9c1d24"), rgba("#2b0b14")])

    subj = Layer()
    crim = RAMPS["crimson"]
    fire = RAMPS["fire"]
    obs = RAMPS["obsidian"]
    gold = RAMPS["gold"]

    # Massive curved obsidian horns sweeping back
    subj.bezier_tapered((30, 32), (16, 18), (8, 8), 5.2, 0.8, obs[2])
    subj.bezier_tapered((29, 31), (16, 17), (9, 9), 2.2, 0.4, obs[4])
    subj.bezier_tapered((40, 28), (32, 14), (26, 7), 4.2, 0.7, obs[2])

    # Curved muscular dragon neck with belly plates & dorsal spines
    subj.bezier_tapered((14, 92), (16, 66), (28, 44), 13.0, 10.5, crim[1])
    subj.bezier_tapered((13, 92), (15, 66), (27, 44), 9.0, 7.5, crim[2])
    for sy in (52, 64, 76, 86):
        subj.shaded_poly([(9, sy), (4, sy - 5), (14, sy - 8)], gold[1:])

    # Sleek, fierce angular dragon skull & upper snout (tilted upward in a roar!)
    subj.shaded_poly(
        [(18, 40), (34, 24), (50, 24), (66, 28), (69, 36), (56, 44), (36, 46), (20, 50)],
        crim[1:],
    )
    # Nasal horn tip
    subj.shaded_poly([(61, 27), (68, 21), (66, 30)], gold[2:])
    # Jawbone & chin spikes angled down-right
    subj.shaded_poly(
        [(24, 60), (42, 66), (62, 76), (56, 83), (34, 78), (20, 68)],
        crim[:4],
    )
    subj.shaded_poly([(44, 79), (48, 86), (52, 81)], gold[1:])

    # Massive flaring jet of white-hot dragon fire blasting out right!
    subj.poly([(30, 46), (68, 38), (76, 56), (64, 74), (30, 62)], fire[2])
    subj.poly([(34, 49), (70, 44), (75, 56), (64, 68), (34, 59)], fire[3])
    subj.poly([(40, 52), (71, 50), (74, 56), (64, 63), (40, 58)], fire[4])
    subj.poly([(48, 54), (70, 54), (66, 58), (48, 57)], rgba("#ffffff"))

    # Razor-sharp curved fangs
    for fx, fy, fh in ((44, 44, 7), (53, 42, 8), (62, 39, 9)):
        subj.poly([(fx - 2, fy), (fx + 2, fy), (fx + 1, fy + fh)], RAMPS["bone"][4])
    for fx, fy, fh in ((41, 67, 6), (50, 71, 7), (58, 74, 8)):
        subj.poly([(fx - 2, fy), (fx + 2, fy), (fx + 1, fy - fh)], RAMPS["bone"][3])

    # Fierce slitted dragon eye beneath heavy brow ridge
    subj.shaded_poly([(30, 29), (48, 31), (45, 35), (29, 34)], crim[3:])
    subj.poly([(34, 34), (45, 35), (43, 41), (33, 39)], OUTLINE)
    subj.fill_rect(36, 35, 42, 39, fire[4])
    subj.vline(39, 35, 39, OUTLINE)
    subj.set(37, 36, rgba("#ffffff"))

    c.blit(subj.outline())
    c.sparkle(72, 48, fire[4], rgba("#ffffff"), 2)
    c.sparkle(69, 64, fire[3], fire[4], 1)


def draw_version_control(c: Layer) -> None:
    """변덕쟁이 여우: fox changing masks."""
    bg_dungeon(c, tint="purple", seed=207)
    c.radial_glow(40, 48, 32, [rgba("#278294"), rgba("#1d1038"), rgba("#0e081c")])

    subj = Layer()
    orange = RAMPS["orange"]
    bone = RAMPS["bone"]
    teal = RAMPS["teal"]
    crim = RAMPS["crimson"]

    # Sweeping fluffy fox tail curling behind
    subj.bezier_tapered((24, 82), (6, 62), (16, 36), 9.0, 4.0, orange[1])
    subj.bezier_tapered((16, 36), (18, 28), (22, 24), 4.0, 1.2, bone[4])

    # Sleek mystic fox body & tall pointed ears
    subj.shaded_poly([(24, 88), (28, 54), (52, 54), (56, 88)], orange[:4])
    subj.shaded_poly([(33, 56), (47, 56), (44, 78), (36, 78)], bone[2:])  # white chest ruff
    # Fox ears
    subj.shaded_poly([(25, 34), (17, 11), (36, 26)], orange[1:])
    subj.shaded_poly([(55, 34), (63, 11), (44, 26)], orange[1:])
    subj.poly([(25, 30), (21, 17), (32, 26)], crim[2])
    subj.poly([(55, 30), (59, 17), (48, 26)], crim[2])

    # Fox face peeking behind
    subj.shaded_poly([(24, 30), (56, 30), (52, 50), (40, 58), (28, 50)], orange[1:])
    # Sly golden glowing eye on right side
    subj.fill_rect(44, 38, 51, 42, OUTLINE)
    subj.hline(45, 50, 40, RAMPS["volt"][3])
    subj.set(47, 40, rgba("#ffffff"))

    # TWO distinct masks being swapped!
    # Mask 1 (left-center, bright white kitsune mask with red markings)
    m1 = Layer()
    m1.shaded_poly([(14, 34), (36, 32), (38, 50), (26, 60), (13, 50)], bone[1:])
    m1.line(18, 42, 23, 44, OUTLINE)
    m1.line(33, 42, 28, 44, OUTLINE)
    m1.line(17, 47, 22, 52, crim[2])
    m1.line(34, 47, 29, 52, crim[2])
    m1.set(25, 37, crim[3])
    subj.blit(m1.outline())

    # Mask 2 (right-lower, dark teal demon mask held by fox paw)
    m2 = Layer()
    m2.shaded_poly([(44, 48), (66, 46), (68, 64), (56, 74), (43, 64)], teal[:4])
    m2.fill_rect(48, 55, 53, 58, OUTLINE)
    m2.fill_rect(59, 55, 64, 58, OUTLINE)
    m2.hline(49, 52, 56, teal[4])
    m2.hline(60, 63, 56, teal[4])
    m2.poly([(50, 65), (62, 65), (56, 69)], OUTLINE)
    subj.blit(m2.outline())

    c.blit(subj.outline())
    c.sparkle(39, 24, teal[4], rgba("#ffffff"), 1)


def draw_cmyk_core(c: Layer) -> None:
    """사원소 왕관: crown with four elemental jewels."""
    bg_void(c, seed=208)
    c.radial_glow(40, 52, 34, [rgba("#854f12"), rgba("#2d1854"), rgba("#0c071c")])

    subj = Layer()
    gold = RAMPS["gold"]
    fire, ice, ven, volt = RAMPS["fire"], RAMPS["ice"], RAMPS["venom"], RAMPS["volt"]

    # Velvet dark royal cushion/aura inside crown
    subj.shaded_ellipse(40, 52, 22, 16, RAMPS["crimson"][:3])

    # Grand golden 5-point sovereign crown filling the card!
    crown = [
        (14, 72), (10, 32), (23, 46), (29, 22), (40, 42),
        (51, 22), (57, 46), (70, 32), (66, 72), (58, 78), (22, 78),
    ]
    subj.shaded_poly(crown, gold)
    # Ornate lower crown band
    subj.shaded_poly([(15, 64), (65, 64), (63, 76), (17, 76)], gold[1:])
    subj.hline(16, 64, 64, OUTLINE)
    subj.hline(17, 63, 75, gold[0])
    # Golden orbs atop the crown spires
    for ox, oy in ((10, 30), (29, 20), (51, 20), (70, 30)):
        subj.shaded_ellipse(ox, oy, 3.2, 3.2, gold[1:])

    # FOUR large faceted elemental jewels set prominently across the crown!
    jewels = [
        (21, 69, fire),   # Blaze Red
        (34, 69, ice),    # Frost Blue
        (46, 69, ven),    # Venom Green
        (59, 69, volt),   # Volt Yellow
    ]
    for jx, jy, jramp in jewels:
        subj.poly([(jx, jy - 6), (jx + 5, jy), (jx, jy + 6), (jx - 5, jy)], OUTLINE)
        subj.poly([(jx, jy - 5), (jx + 4, jy), (jx, jy + 5), (jx - 4, jy)], jramp[2])
        subj.poly([(jx, jy - 4), (jx + 2, jy - 1), (jx, jy + 1), (jx - 3, jy - 1)], jramp[3])
        subj.set(jx - 1, jy - 2, jramp[4])
        subj.set(jx - 1, jy - 3, rgba("#ffffff"))

    # Central royal sunburst gem above band
    subj.poly([(40, 45), (45, 53), (40, 61), (35, 53)], OUTLINE)
    subj.poly([(40, 46), (44, 53), (40, 60), (36, 53)], rgba("#ffffff"))
    subj.set(40, 53, ice[3])

    c.blit(subj.outline())
    # Elemental sparkles floating above each spire
    c.sparkle(12, 22, fire[3], fire[4], 2)
    c.sparkle(29, 12, ice[3], rgba("#ffffff"), 2)
    c.sparkle(51, 12, ven[3], ven[4], 2)
    c.sparkle(68, 22, volt[3], volt[4], 2)


def draw_combo_compiler(c: Layer) -> None:
    """연쇄 톱니마왕: demon made of interlocking gears."""
    bg_volcanic(c, seed=209)
    c.radial_glow(40, 52, 34, [rgba("#c98536"), rgba("#57141c"), rgba("#14070d")])

    subj = Layer()
    gold = RAMPS["gold"]
    steel = RAMPS["steel"]
    fire = RAMPS["fire"]

    def draw_gear(cx: int, cy: int, r_out: float, r_in: float, teeth: int, ramp: list[tuple[int, int, int, int]], phase: float = 0.0) -> None:
        # Teeth
        for i in range(teeth):
            a = phase + i * (2 * math.pi / teeth)
            tx = cx + r_out * math.cos(a)
            ty = cy + r_out * math.sin(a)
            subj.disc(tx, ty, 3.0, ramp[2])
        subj.shaded_ellipse(cx, cy, r_out - 2.0, r_out - 2.0, ramp)
        if r_in > 0:
            subj.disc(cx, cy, r_in, OUTLINE)

    # Interlocking shoulder & torso gears!
    draw_gear(19, 64, 12, 4, 8, steel, 0.2)
    draw_gear(61, 64, 12, 4, 8, steel, 0.6)
    draw_gear(40, 74, 14, 5, 10, gold[:4], 0.1)
    subj.disc(40, 74, 4, fire[3])
    subj.disc(40, 74, 2, fire[4])

    # Curved brass demon horns
    subj.bezier_tapered((26, 32), (12, 22), (16, 10), 4.5, 1.0, gold[2])
    subj.bezier_tapered((54, 32), (68, 22), (64, 10), 4.5, 1.0, gold[2])

    # Giant central gear head!
    draw_gear(40, 44, 19, 0, 12, gold)
    # Inner dark furnace face plate
    subj.disc(40, 44, 13, rgba("#1a0c0a"))
    # Blazing furnace eyes
    subj.poly([(29, 39), (38, 42), (37, 46), (29, 44)], fire[3])
    subj.poly([(51, 39), (42, 42), (43, 46), (51, 44)], fire[3])
    subj.set(33, 42, rgba("#ffffff"))
    subj.set(47, 42, rgba("#ffffff"))
    # Interlocking jagged gear-tooth grin!
    subj.fill_rect(30, 49, 50, 55, fire[2])
    for tx in range(32, 50, 4):
        subj.fill_rect(tx, 49, tx + 1, 52, gold[4])
        subj.fill_rect(tx + 2, 52, tx + 3, 55, gold[3])

    c.blit(subj.outline())
    c.sparkle(28, 58, fire[4], rgba("#ffffff"), 1)
    c.sparkle(52, 58, fire[4], rgba("#ffffff"), 1)


# ── BATCH 3 (Cores 19..27) ──────────────────────────────────────────────────

def draw_hot_swap(c: Layer) -> None:
    """원소 카멜레온: chameleon, body split in four element colours."""
    bg_venom_cavern(c, seed=301)

    subj = Layer()
    fire, volt, ven, ice = RAMPS["fire"], RAMPS["volt"], RAMPS["venom"], RAMPS["ice"]
    brown = RAMPS["brown"]

    # Dark gnarled reactor branch across lower half
    subj.bezier_tapered((4, 82), (40, 72), (75, 80), 4.5, 3.8, brown[1])
    subj.bezier_tapered((4, 81), (40, 71), (75, 79), 2.0, 1.5, brown[3])

    # Chameleon silhouette split vividly into 4 elemental stripes!
    # 1. Curled frost-blue spiral tail (right side)
    tail_pts = []
    for i in range(28):
        t = i / 27.0
        ang = t * math.pi * 2.3 + 0.3
        rad = 12.0 * (1.0 - t * 0.72)
        tail_pts.append((58 + rad * math.cos(ang), 62 + rad * math.sin(ang)))
    subj.stroke_tapered(tail_pts, 4.8, 1.4, ice[1], steps_per_seg=2)
    subj.stroke_tapered([(x - 0.6, y - 0.8) for x, y in tail_pts], 3.0, 0.8, ice[3], steps_per_seg=2)

    # 2. Arched chameleon body segmented: venom green (rear), volt yellow (mid), blaze red (head)
    body_mask = Layer()
    body_mask.ellipse(40, 50, 22, 16, (255, 255, 255, 255))
    body_mask.poly([(14, 46), (26, 26), (40, 32), (34, 58), (16, 56)], (255, 255, 255, 255))
    # Legs gripping branch
    body_mask.poly([(24, 56), (30, 56), (28, 76), (22, 76)], (255, 255, 255, 255))
    body_mask.poly([(46, 56), (52, 56), (50, 74), (44, 74)], (255, 255, 255, 255))

    ys, xs = np.where(body_mask.buf[:, :, 3] > 0)
    for x, y in zip(xs, ys):
        xi, yi = int(x), int(y)
        # 4-element vertical/diagonal split across body
        band = xi + (yi - 50) * 0.25
        if band < 30:
            rmp = fire
        elif band < 42:
            rmp = volt
        elif band < 54:
            rmp = ven
        else:
            rmp = ice
        # Top-left lighting shade
        lt = 0.62 - (yi - 34) / 48.0 * 0.65 - (xi - 20) / 80.0 * 0.2
        idx = min(4, max(0, int(lt * 5)))
        subj.set(xi, yi, rmp[idx])

    # Dorsal crest ridges along back
    for cx, cy, rmp in ((28, 31, fire), (35, 33, volt), (43, 34, ven), (51, 37, ice)):
        subj.poly([(cx - 2, cy + 2), (cx, cy - 3), (cx + 2, cy + 2)], rmp[4])

    # Classic giant chameleon turret eye!
    subj.disc(25, 43, 6.2, OUTLINE)
    subj.shaded_ellipse(25, 43, 5.0, 5.0, volt[1:])
    subj.disc(24, 43, 2.2, OUTLINE)
    subj.set(23, 42, rgba("#ffffff"))

    # Snapping magenta-pink tongue darting left to catch a glowing spark!
    subj.bezier_tapered((16, 52), (10, 54), (6, 46), 1.6, 2.2, RAMPS["magenta"][3])
    c.blit(subj.outline())
    c.sparkle(6, 43, volt[3], rgba("#ffffff"), 1)


def draw_null_pointer(c: Layer) -> None:
    """공허의 눈: huge eye in the void."""
    bg_void(c, seed=302)
    c.radial_glow(40, 52, 36, [rgba("#b96bff"), rgba("#411b6b"), rgba("#0c071c")])

    subj = Layer()
    purp = RAMPS["purple"]
    mag = RAMPS["magenta"]
    gold = RAMPS["gold"]

    # Orbiting shattered void fragments around the giant eye
    shards = [
        [(10, 22), (18, 16), (15, 28)],
        [(62, 18), (70, 24), (61, 30)],
        [(8, 74), (16, 68), (14, 82)],
        [(64, 70), (72, 78), (62, 84)],
    ]
    for sh in shards:
        subj.shaded_poly(sh, purp[1:])

    # Eldritch outer eye contour (giant almond shape spanning x=7..73, y=24..80)
    eye_pts = []
    for i in range(40):
        t = i / 40.0 * math.pi * 2
        ex = 40 + 32 * math.cos(t)
        ey = 52 + 24 * math.sin(t) * (1.0 - 0.28 * (math.cos(t) ** 2))
        eye_pts.append((ex, ey))
    subj.shaded_poly(eye_pts, purp)

    # Inner glowing sclera (pale lavender-magenta)
    sclera_pts = []
    for i in range(40):
        t = i / 40.0 * math.pi * 2
        ex = 40 + 27 * math.cos(t)
        ey = 52 + 19 * math.sin(t) * (1.0 - 0.30 * (math.cos(t) ** 2))
        sclera_pts.append((ex, ey))
    subj.shaded_poly(sclera_pts, [purp[2], mag[2], mag[3], purp[4], rgba("#ffffff")])

    # Radiant cosmic iris ring
    subj.disc(40, 52, 15.5, OUTLINE)
    subj.shaded_ellipse(40, 52, 14.0, 14.0, mag[1:])
    subj.disc(40, 52, 11.0, purp[3])
    # Blazing golden event-horizon rim around black-hole pupil!
    subj.disc(40, 52, 9.2, gold[3])
    subj.disc(40, 52, 7.6, OUTLINE)
    # Vertical eldritch slit flare + starlight catchlights
    subj.vline(40, 42, 62, OUTLINE)
    subj.disc(34, 46, 2.2, rgba("#ffffff"))
    subj.set(45, 57, purp[4])

    # Upper & lower mystic lashes/rays
    for dx in (-18, -9, 0, 9, 18):
        subj.line(40 + dx, 28, 40 + int(dx * 1.25), 17 + abs(dx) // 3, purp[3])
        subj.line(40 + dx, 76, 40 + int(dx * 1.25), 87 - abs(dx) // 3, purp[2])

    c.blit(subj.outline())


def draw_pattern_archive(c: Layer) -> None:
    """고대 마도서: living spell book with teeth."""
    bg_dungeon(c, tint="crimson", seed=303)
    c.radial_glow(40, 52, 32, [rgba("#cc2978"), rgba("#451624"), rgba("#17080e")])

    subj = Layer()
    brown = RAMPS["brown"]
    gold = RAMPS["gold"]
    bone = RAMPS["bone"]
    crim = RAMPS["crimson"]
    fire = RAMPS["fire"]

    # Lower leather cover & spine (3/4 open snapping monster book!)
    subj.shaded_poly([(12, 64), (44, 54), (69, 68), (38, 86)], brown[:4])
    # Lower page block
    subj.shaded_poly([(16, 62), (44, 54), (65, 65), (38, 80)], bone[1:])
    # Dark snarling mouth cavity between pages
    subj.poly([(16, 44), (44, 38), (64, 58), (38, 72), (15, 60)], rgba("#290710"))

    # Upper hinged leather cover flung open
    subj.shaded_poly([(10, 40), (38, 16), (68, 32), (42, 54)], brown)
    # Ornate gold corner clasps & border trim on cover
    subj.line(12, 40, 38, 18, gold[3])
    subj.line(38, 18, 66, 32, gold[3])
    subj.line(66, 32, 42, 52, gold[2])
    subj.line(12, 40, 42, 52, gold[2])
    for gx, gy in ((14, 39), (38, 19), (64, 32), (42, 50)):
        subj.disc(gx, gy, 2.5, gold[3])

    # Giant glowing demonic eye embedded on the top cover!
    subj.shaded_ellipse(39, 34, 9.5, 6.5, gold[1:])
    subj.disc(39, 34, 5.2, fire[2])
    subj.disc(39, 34, 3.0, fire[4])
    subj.vline(39, 30, 38, OUTLINE)
    subj.set(37, 32, rgba("#ffffff"))

    # Razor-sharp white monster teeth lining upper & lower pages!
    for tx, ty in ((20, 48), (28, 51), (36, 54), (45, 51), (53, 45), (60, 39)):
        subj.poly([(tx - 2, ty), (tx + 2, ty), (tx, ty + 8)], bone[4])
    for tx, ty in ((22, 64), (30, 68), (39, 71), (48, 66), (56, 61)):
        subj.poly([(tx - 2, ty), (tx + 2, ty), (tx, ty - 7)], bone[3])

    # Curling crimson ribbon-tongue lolling out of the jaws!
    subj.bezier_tapered((34, 62), (48, 72), (56, 86), 3.2, 1.5, crim[2])
    subj.bezier_tapered((34, 61), (47, 71), (55, 84), 1.5, 0.7, crim[3])

    c.blit(subj.outline())
    # Floating arcane sparks
    c.sparkle(16, 20, fire[3], fire[4], 1)
    c.sparkle(64, 18, gold[3], gold[4], 1)


def draw_discard_furnace(c: Layer) -> None:
    """폐기물 포식자: furnace monster devouring cards."""
    bg_volcanic(c, seed=304)

    subj = Layer()
    steel = RAMPS["steel"]
    fire = RAMPS["fire"]
    bone = RAMPS["bone"]

    # Smokestack chimney crown belching sparks
    subj.shaded_poly([(31, 10), (49, 10), (52, 26), (28, 26)], steel[:4])
    subj.hline(29, 51, 12, steel[4])
    # Glowing ember plume from chimney
    subj.disc(38, 8, 3.5, fire[2])
    subj.disc(43, 7, 2.5, fire[3])

    # Hulking potbelly cast-iron furnace body!
    subj.shaded_ellipse(40, 56, 26, 30, steel[:4])
    # Riveted iron belly straps
    subj.hline(16, 64, 38, steel[3])
    subj.hline(16, 64, 39, OUTLINE)
    subj.hline(18, 62, 78, steel[3])
    subj.hline(18, 62, 79, OUTLINE)
    # Stubby iron claw feet
    subj.shaded_poly([(18, 80), (29, 80), (26, 90), (14, 90)], steel[:3])
    subj.shaded_poly([(51, 80), (62, 80), (66, 90), (54, 90)], steel[:3])

    # Fierce blazing furnace eyes on upper hood
    subj.poly([(22, 28), (35, 32), (34, 37), (22, 35)], OUTLINE)
    subj.poly([(58, 28), (45, 32), (46, 37), (58, 35)], OUTLINE)
    subj.fill_rect(24, 31, 33, 35, fire[3])
    subj.fill_rect(47, 31, 56, 35, fire[3])
    subj.set(28, 32, rgba("#ffffff"))
    subj.set(52, 32, rgba("#ffffff"))

    # Giant gaping furnace firebox mouth roaring with flames!
    subj.poly([(20, 46), (60, 46), (57, 74), (23, 74)], OUTLINE)
    subj.gradient_v(48, 72, [fire[1], fire[2], fire[3], fire[4]], x0=22, x1=58)
    # Iron grate teeth chomping down!
    for tx in (25, 33, 41, 49, 55):
        subj.poly([(tx - 2, 46), (tx + 2, 46), (tx, 53)], steel[3])
        subj.poly([(tx - 2, 74), (tx + 2, 74), (tx, 68)], steel[2])

    # Playing cards being sucked and devoured right into the blazing maw!
    c1 = Layer()
    c1.shaded_poly([(6, 48), (22, 42), (28, 57), (12, 63)], bone[2:])
    c1.disc(17, 52, 2.5, fire[2])
    subj.blit(c1.outline())

    c2 = Layer()
    c2.shaded_poly([(52, 46), (69, 40), (74, 55), (57, 61)], bone[2:])
    c2.disc(63, 50, 2.5, RAMPS["ice"][2])
    subj.blit(c2.outline())

    c.blit(subj.outline())


def draw_deck_sculptor(c: Layer) -> None:
    """솎아내는 낫: reaper's scythe cutting cards."""
    bg_void(c, seed=305)
    c.radial_glow(42, 46, 34, [rgba("#78154e"), rgba("#1d1038"), rgba("#070512")])

    subj = Layer()
    steel = RAMPS["steel"]
    bone = RAMPS["bone"]
    mag = RAMPS["magenta"]
    crim = RAMPS["crimson"]

    # Sweeping crescent slash energy trail cutting cleanly between the two card halves!
    slash = Layer()
    slash.bezier_tapered((8, 76), (42, 56), (73, 30), 4.5, 1.0, mag[2])
    slash.bezier_tapered((10, 75), (42, 56), (71, 31), 2.0, 0.5, rgba("#ffffff"))
    c.blit(slash)

    # Floating playing card cleanly sliced into two drifting halves right along the slash!
    top_half = Layer()
    top_half.shaded_poly([(32, 42), (52, 34), (56, 46), (36, 54)], bone[2:])
    top_half.disc(44, 44, 2.2, crim[3])
    subj.blit(top_half.outline())

    bot_half = Layer()
    bot_half.shaded_poly([(40, 64), (60, 56), (65, 70), (45, 78)], bone[1:])
    bot_half.disc(52, 67, 2.2, RAMPS["ice"][2])
    subj.blit(bot_half.outline())

    # Long curved dark bone/obsidian scythe shaft rising diagonally
    subj.bezier_tapered((20, 92), (24, 54), (18, 18), 3.0, 2.5, RAMPS["obsidian"][2])
    subj.bezier_tapered((19, 92), (23, 54), (17, 18), 1.2, 1.0, RAMPS["obsidian"][4])
    # Bone skull collar binding the blade
    subj.shaded_ellipse(20, 21, 5.5, 5.0, bone[1:])
    subj.set(18, 21, OUTLINE)
    subj.set(22, 21, OUTLINE)

    # Massive gleaming curved reaper crescent blade sweeping right & down!
    blade = [
        (20, 16), (44, 10), (68, 18), (74, 34), (64, 44),
        (60, 32), (44, 24), (22, 25),
    ]
    subj.shaded_poly(blade, steel)
    subj.bezier_tapered((22, 24), (48, 23), (65, 42), 1.6, 0.6, mag[3])
    subj.bezier_tapered((24, 24), (48, 24), (63, 41), 0.8, 0.3, rgba("#ffffff"))

    c.blit(subj.outline())
    c.sparkle(65, 42, mag[3], rgba("#ffffff"), 2)
    c.sparkle(46, 56, mag[4], rgba("#ffffff"), 2)


def draw_growth_ledger(c: Layer) -> None:
    """자라나는 수정: crystal growing from a cracked core."""
    bg_glacier(c, seed=306)
    c.radial_glow(40, 48, 34, [rgba("#209e70"), rgba("#164c59"), rgba("#071326")])

    subj = Layer()
    steel = RAMPS["steel"]
    em = RAMPS["emerald"]
    ice = RAMPS["ice"]

    # Chunky faceted hexagonal crystal spires bursting out from inside the shattered core!
    spires = [
        ([(33, 56), (35, 22), (40, 11), (46, 22), (48, 56)], em),
        ([(23, 60), (14, 30), (18, 22), (28, 32), (35, 56)], ice),
        ([(45, 56), (54, 30), (64, 21), (67, 31), (57, 62)], em),
        ([(18, 66), (8, 46), (13, 42), (25, 58)], ice),
        ([(55, 64), (68, 43), (72, 48), (61, 68)], em),
    ]
    for pts, rmp in spires:
        subj.shaded_poly(pts, rmp[1:])
        subj.line(int(pts[0][0]), int(pts[0][1]), int(pts[1][0]), int(pts[1][1]), rmp[4])
        subj.line(int(pts[1][0]), int(pts[1][1]), int(pts[2][0]), int(pts[2][1]), rmp[4])

    # Shattered dark-steel reactor core shell broken into jagged armor halves at bottom!
    left_shell = [(16, 62), (30, 56), (36, 70), (34, 88), (20, 84), (13, 72)]
    right_shell = [(64, 62), (50, 56), (44, 70), (46, 88), (60, 84), (67, 72)]
    subj.shaded_poly(left_shell, steel[:4])
    subj.shaded_poly(right_shell, steel[:4])
    # Blazing emerald-cyan reactor fissure glowing between the cracked halves!
    subj.poly([(30, 58), (50, 58), (47, 86), (33, 86)], em[2])
    subj.poly([(34, 60), (46, 60), (44, 82), (36, 82)], em[3])
    subj.disc(40, 70, 5.0, em[4])
    subj.disc(40, 70, 2.4, rgba("#ffffff"))
    # Fracture cracks branching across armor plates
    subj.line(30, 66, 18, 72, em[3])
    subj.line(50, 68, 62, 74, ice[3])

    c.blit(subj.outline())
    c.sparkle(40, 11, em[4], rgba("#ffffff"), 2)
    c.sparkle(18, 22, ice[4], rgba("#ffffff"), 1)
    c.sparkle(64, 21, em[4], rgba("#ffffff"), 1)


def draw_gold_bullion(c: Layer) -> None:
    """황금 골렘: golem of gold bars."""
    bg_dungeon(c, tint="steel", seed=307)
    c.radial_glow(40, 48, 34, [rgba("#854f12"), rgba("#263245"), rgba("#0e131c")])

    subj = Layer()
    gold = RAMPS["gold"]
    ice = RAMPS["ice"]

    def draw_ingot(x0: int, y0: int, x1: int, y1: int) -> None:
        # Trapezoidal beveled gold bullion bar
        pts = [(x0 + 2, y0), (x1 - 2, y0), (x1, y1), (x0, y1)]
        subj.shaded_poly(pts, gold)
        subj.hline(x0 + 3, x1 - 3, y0 + 1, gold[4])
        subj.hline(x0 + 1, x1 - 1, y1, gold[0])
        subj.line(x0 + 2, y0, x0, y1, OUTLINE)
        subj.line(x1 - 2, y0, x1, y1, OUTLINE)
        subj.hline(x0 + 2, x1 - 2, y0, OUTLINE)
        subj.hline(x0, x1, y1, OUTLINE)

    # Massive boxy gold-bar legs
    draw_ingot(20, 70, 36, 90)
    draw_ingot(44, 70, 60, 90)

    # Broad hulking chest made of stacked bullion bars
    draw_ingot(18, 36, 62, 56)
    draw_ingot(22, 54, 58, 72)
    # Glowing cyan rune core embedded in chest
    subj.poly([(40, 44), (45, 50), (40, 56), (35, 50)], OUTLINE)
    subj.poly([(40, 46), (43, 50), (40, 54), (37, 50)], ice[3])
    subj.set(40, 50, rgba("#ffffff"))

    # Giant heavy gold-ingot arms & fists!
    draw_ingot(6, 38, 20, 58)
    draw_ingot(5, 56, 21, 74)
    draw_ingot(60, 38, 74, 58)
    draw_ingot(59, 56, 75, 74)

    # Crowned trapezoidal bullion head!
    draw_ingot(27, 15, 53, 36)
    # Fierce glowing cyan-white golem eyes
    subj.fill_rect(31, 22, 37, 27, OUTLINE)
    subj.fill_rect(43, 22, 49, 27, OUTLINE)
    subj.fill_rect(32, 23, 36, 26, ice[3])
    subj.fill_rect(44, 23, 48, 26, ice[3])
    subj.set(33, 24, rgba("#ffffff"))
    subj.set(45, 24, rgba("#ffffff"))

    c.blit(subj.outline())
    c.sparkle(30, 16, gold[4], rgba("#ffffff"), 2)
    c.sparkle(66, 40, gold[4], rgba("#ffffff"), 1)


def draw_mint_press(c: Layer) -> None:
    """금화 두꺼비: toad with a coin in its mouth."""
    bg_venom_cavern(c, seed=308)
    c.radial_glow(40, 60, 32, [rgba("#854f12"), rgba("#134227"), rgba("#06140e")])

    subj = Layer()
    em = RAMPS["emerald"]
    ven = RAMPS["venom"]
    gold = RAMPS["gold"]

    # Plump regal fortune toad crouching on vault stones
    # Hind legs tucked at sides
    subj.shaded_ellipse(18, 74, 11, 12, em[:4])
    subj.shaded_ellipse(62, 74, 11, 12, em[:4])
    # Big round body
    subj.shaded_ellipse(40, 64, 24, 22, em)
    # Cream/golden ribbed belly
    subj.shaded_ellipse(40, 74, 15, 11, gold[2:])
    # Front webbed feet
    subj.shaded_poly([(22, 82), (32, 82), (30, 90), (18, 90)], em[1:])
    subj.shaded_poly([(48, 82), (58, 82), (62, 90), (50, 90)], em[1:])

    # Broad toad head & bulging eye sockets
    subj.shaded_ellipse(40, 44, 22, 15, em[1:])
    # Golden warts on back/head
    for wx, wy in ((22, 54), (58, 54), (26, 66), (54, 66), (40, 34)):
        subj.disc(wx, wy, 2.2, gold[2])
        subj.set(wx - 1, wy - 1, gold[4])

    # Big bulging golden fortune-toad eyes!
    for ex in (26, 54):
        subj.shaded_ellipse(ex, 33, 8.0, 8.0, em[1:])
        subj.disc(ex, 33, 5.5, OUTLINE)
        subj.shaded_ellipse(ex, 33, 4.5, 4.5, gold[2:])
        subj.fill_rect(ex - 2, 32, ex + 2, 34, OUTLINE)  # horizontal toad pupil
        subj.set(ex - 2, 31, rgba("#ffffff"))

    # Wide toad mouth gripping a HUGE gleaming embossed gold coin!
    subj.hline(20, 60, 51, OUTLINE)
    subj.hline(22, 58, 52, OUTLINE)

    coin = Layer()
    coin.shaded_ellipse(40, 56, 13.5, 11.5, gold)
    # Inner embossed rim & square fortune-coin center hole!
    coin.ellipse(40, 56, 10.0, 8.2, gold[1])
    coin.shaded_ellipse(40, 56, 9.0, 7.2, gold[2:])
    coin.fill_rect(37, 53, 43, 59, OUTLINE)
    coin.fill_rect(38, 54, 42, 58, rgba("#3b2009"))
    # Glint across coin
    coin.line(33, 49, 38, 54, rgba("#ffffff"))
    subj.blit(coin.outline())

    c.blit(subj.outline())
    c.sparkle(31, 48, gold[4], rgba("#ffffff"), 2)
    c.sparkle(50, 62, gold[4], rgba("#ffffff"), 1)


def draw_flush_dividend(c: Layer) -> None:
    """보석 까마귀: raven with a jewel."""
    bg_ocean(c, seed=309)

    subj = Layer()
    obs = RAMPS["obsidian"]
    steel = RAMPS["steel"]
    crim = RAMPS["crimson"]
    gold = RAMPS["gold"]

    # Gothic iron perch branch at bottom
    subj.bezier_tapered((6, 86), (40, 80), (74, 86), 3.0, 2.5, steel[1])
    subj.bezier_tapered((6, 85), (40, 79), (74, 85), 1.0, 0.8, steel[3])

    # Dramatic flared raven wings behind body
    wing_l = [(34, 48), (8, 30), (10, 48), (16, 46), (16, 58), (24, 56), (30, 64)]
    wing_r = [(46, 48), (72, 32), (68, 50), (62, 48), (62, 60), (54, 58), (48, 66)]
    subj.shaded_poly(wing_l, obs[1:])
    subj.shaded_poly(wing_r, obs[:4])

    # Sleek perched obsidian raven torso & tail feathers
    subj.shaded_ellipse(38, 58, 13, 18, obs[1:])
    subj.shaded_poly([(32, 74), (44, 74), (48, 92), (28, 92)], obs[:3])
    # Claws gripping perch
    for cx in (32, 35, 43, 46):
        subj.vline(cx, 78, 84, steel[3])

    # Proud raven head & ruffled neck feathers facing right
    subj.shaded_ellipse(36, 33, 11, 10, obs[1:])
    # Sharp gleaming golden eye
    subj.disc(40, 31, 3.2, OUTLINE)
    subj.disc(40, 31, 2.0, gold[3])
    subj.set(39, 30, rgba("#ffffff"))
    # Long curved steel-black beak
    subj.shaded_poly([(44, 28), (62, 34), (44, 37)], steel[1:])
    subj.shaded_poly([(44, 37), (59, 41), (44, 42)], steel[:3])

    # Dazzling huge faceted ruby-crimson jewel dangling from its beak!
    gem = Layer()
    gem.shaded_poly([(58, 37), (68, 47), (58, 63), (48, 47)], crim[1:])
    # Inner bright facets
    gem.poly([(58, 41), (64, 47), (58, 58), (52, 47)], crim[3])
    gem.poly([(58, 41), (60, 47), (55, 49), (53, 46)], crim[4])
    gem.set(56, 44, rgba("#ffffff"))
    subj.blit(gem.outline())

    c.blit(subj.outline())
    c.sparkle(58, 39, crim[4], rgba("#ffffff"), 2)
    c.sparkle(67, 48, gold[4], rgba("#ffffff"), 1)


# ── BATCH 4 (Cores 28..36) ──────────────────────────────────────────────────

def draw_high_roller(c: Layer) -> None:
    """악마 도박사: devil gambler with dice."""
    bg_dungeon(c, tint="crimson", seed=401)
    c.radial_glow(40, 44, 34, [rgba("#b81d38"), rgba("#330a24"), rgba("#12060a")])

    subj = Layer()
    crim = RAMPS["crimson"]
    obs = RAMPS["obsidian"]
    gold = RAMPS["gold"]
    bone = RAMPS["bone"]

    # High-collared dark tuxedo cloak
    subj.shaded_poly([(10, 92), (16, 58), (64, 58), (70, 92)], obs[:4])
    subj.shaded_poly([(28, 60), (40, 74), (52, 60)], bone[2:])  # white shirt V
    subj.shaded_poly([(37, 66), (43, 66), (41, 84), (39, 84)], crim[2:])  # crimson tie

    # Curved devil horns piercing out of a jaunty dark gambler top hat!
    subj.bezier_tapered((28, 28), (15, 22), (14, 10), 4.0, 0.8, crim[2])
    subj.bezier_tapered((52, 28), (65, 22), (66, 10), 4.0, 0.8, crim[2])
    # Top hat with gold band
    subj.shaded_poly([(25, 26), (27, 10), (53, 10), (55, 26)], obs[:4])
    subj.hline(25, 55, 24, gold[3])
    subj.hline(25, 55, 25, gold[2])
    subj.shaded_poly([(17, 26), (63, 26), (61, 30), (19, 30)], obs[1:])

    # Sharp crimson devil gambler face & wicked grin
    subj.shaded_poly([(26, 30), (54, 30), (52, 50), (40, 60), (28, 50)], crim[1:])
    # Sly golden glowing eyes
    subj.poly([(29, 37), (38, 40), (37, 44), (29, 42)], OUTLINE)
    subj.poly([(51, 37), (42, 40), (43, 44), (51, 42)], OUTLINE)
    subj.hline(31, 36, 41, gold[3])
    subj.hline(44, 49, 41, gold[3])
    subj.set(33, 40, rgba("#ffffff"))
    subj.set(47, 40, rgba("#ffffff"))
    # Wide toothy gambler smirk
    subj.poly([(31, 48), (49, 48), (46, 54), (34, 54)], OUTLINE)
    subj.hline(33, 47, 50, bone[4])
    subj.hline(35, 45, 52, bone[3])

    # Two chunky ivory-and-gold dice floating in front of his hands!
    def draw_die(dx: int, dy: int, pips: list[tuple[int, int]]) -> None:
        d = Layer()
        d.shaded_poly([(dx - 9, dy - 9), (dx + 9, dy - 9), (dx + 9, dy + 9), (dx - 9, dy + 9)], bone[1:])
        d.hline(dx - 8, dx + 8, dy - 8, bone[4])
        d.hline(dx - 8, dx + 8, dy + 8, bone[0])
        for px, py in pips:
            d.disc(dx + px, dy + py, 1.8, crim[2])
            d.set(dx + px - 1, dy + py - 1, crim[3])
        subj.blit(d.outline())

    draw_die(21, 74, [(-4, -4), (4, -4), (0, 0), (-4, 4), (4, 4)])  # 5
    draw_die(59, 70, [(-4, -4), (4, -4), (-4, 0), (4, 0), (-4, 4), (4, 4)])  # 6

    c.blit(subj.outline())
    c.sparkle(21, 61, gold[4], rgba("#ffffff"), 1)
    c.sparkle(59, 57, gold[4], rgba("#ffffff"), 1)


def draw_crimson_prism(c: Layer) -> None:
    """핏빛 프리즘: blood-red prism bleeding light."""
    bg_dungeon(c, tint="crimson", seed=402)
    c.radial_glow(40, 48, 36, [rgba("#ff475c"), rgba("#6b1024"), rgba("#12060a")])

    crim = RAMPS["crimson"]
    fire = RAMPS["fire"]

    # Incoming piercing white-hot light ray from top-left hitting the prism
    beam = Layer()
    beam.stroke_tapered([(4, 24), (33, 42)], 2.2, 2.2, rgba("#ffb8c2"), steps_per_seg=12)
    beam.stroke_tapered([(4, 24), (33, 42)], 1.0, 1.0, rgba("#ffffff"), steps_per_seg=12)
    # Refracted bleeding scarlet light fan erupting out the right side!
    beam.poly([(47, 42), (76, 26), (76, 40), (48, 48)], crim[3])
    beam.poly([(48, 48), (76, 42), (76, 58), (47, 56)], crim[2])
    beam.poly([(47, 56), (76, 60), (76, 76), (45, 62)], fire[2])
    c.blit(beam)

    subj = Layer()
    # Giant crystalline faceted crimson triangular prism hovering in center!
    # Left lit face
    subj.shaded_poly([(40, 14), (15, 72), (40, 64)], crim[2:])
    # Right darker ruby face
    subj.shaded_poly([(40, 14), (65, 72), (40, 64)], crim[:4])
    # Bottom beveled base facet
    subj.shaded_poly([(15, 72), (40, 64), (65, 72), (40, 82)], crim[:3])
    # Razor-bright crystal ridge lines
    subj.line(40, 14, 40, 64, crim[4])
    subj.line(40, 14, 15, 72, rgba("#ffffff"))
    subj.line(40, 64, 15, 72, crim[3])
    subj.line(40, 64, 65, 72, crim[1])
    # Blazing heart inside the prism
    subj.disc(40, 48, 6.0, fire[3])
    subj.disc(40, 48, 3.0, rgba("#ffffff"))

    # Glowing droplets of liquid crimson light bleeding down from the prism base!
    for dx, dy, r in ((26, 84, 2.5), (40, 89, 3.2), (53, 83, 2.2)):
        subj.disc(dx, dy, r, crim[3])
        subj.poly([(dx - 2, dy), (dx + 2, dy), (dx, dy - 6)], crim[2])
        subj.set(dx - 1, dy - 1, crim[4])

    c.blit(subj.outline())
    c.sparkle(40, 14, crim[4], rgba("#ffffff"), 2)


def draw_straight_reactor(c: Layer) -> None:
    """꿰뚫는 창: lance piercing five rings in a row."""
    bg_void(c, seed=403)
    c.radial_glow(42, 46, 36, [rgba("#2d93d6"), rgba("#1d1038"), rgba("#070512")])

    gold = RAMPS["gold"]
    ice = RAMPS["ice"]
    fire = RAMPS["fire"]
    ring_ramps = [fire, gold, RAMPS["venom"], ice, RAMPS["magenta"]]

    # Draw back halves of 5 aligned diagonal reactor rings
    centers = [(19, 73), (30, 62), (41, 51), (52, 40), (63, 29)]
    back = Layer()
    front = Layer()
    for (cx, cy), rmp in zip(centers, ring_ramps):
        for deg in range(0, 360, 4):
            rad = math.radians(deg)
            # Tilted ellipse perpendicular to diagonal lance
            u = 6.5 * math.cos(rad)
            v = 14.5 * math.sin(rad)
            ca, sa = math.cos(math.radians(-45)), math.sin(math.radians(-45))
            px = cx + u * ca - v * sa
            py = cy + u * sa + v * ca
            target = back if math.cos(rad) < 0 else front
            target.disc(px, py, 1.8, rmp[2])
            if math.sin(rad) < 0:
                target.set(int(px), int(py), rmp[4])

    c.blit(back.outline())

    # Massive blazing jousting lance thrusting diagonally from bottom-left to top-right!
    lance = Layer()
    # Shaft & ornate golden guard at bottom-left
    lance.stroke_tapered([(8, 84), (24, 68)], 3.0, 3.0, gold[1], steps_per_seg=10)
    lance.shaded_poly([(12, 66), (26, 80), (20, 84), (8, 72)], gold)
    # Tapered gleaming spiral lance head piercing all 5 rings!
    lance.shaded_poly([(20, 64), (72, 12), (74, 14), (28, 72)], ice[1:])
    lance.line(22, 66, 72, 13, rgba("#ffffff"))
    lance.line(24, 68, 73, 14, ice[4])
    c.blit(lance.outline())

    # Draw front halves of the 5 rings wrapping over the lance!
    c.blit(front.outline())
    c.sparkle(72, 13, ice[4], rgba("#ffffff"), 2)
    c.sparkle(41, 51, rgba("#ffffff"), rgba("#ffffff"), 1)


def draw_overload_forge(c: Layer) -> None:
    """거인의 대장간: giant's hammer on an anvil, sparks."""
    bg_volcanic(c, seed=404)
    c.radial_glow(42, 64, 34, [rgba("#ffe066"), rgba("#e84225"), rgba("#2b0b14")])

    subj = Layer()
    steel = RAMPS["steel"]
    fire = RAMPS["fire"]
    gold = RAMPS["gold"]
    brown = RAMPS["brown"]

    # Heavy iron forge anvil sitting solidly across bottom
    subj.shaded_poly([(10, 66), (68, 66), (72, 71), (56, 77), (58, 88), (64, 92), (16, 92), (22, 88), (24, 77), (8, 70)], steel[:4])
    subj.hline(12, 66, 66, steel[4])
    # Glowing white-hot ingot/metal being struck on top of the anvil!
    subj.shaded_poly([(28, 60), (54, 60), (56, 66), (26, 66)], fire[2:])
    subj.hline(30, 52, 62, rgba("#ffffff"))

    # Giant's colossal rune-etched warhammer slamming down from top-left!
    # Thick wooden-and-iron handle angled toward top-right
    subj.stroke_tapered([(42, 42), (68, 12)], 4.0, 3.2, brown[1], steps_per_seg=14)
    subj.stroke_tapered([(41, 41), (67, 11)], 1.8, 1.4, brown[3], steps_per_seg=14)
    # Colossal beveled steel hammerhead smashing right onto the glowing metal!
    head = [(16, 36), (48, 22), (60, 48), (28, 62)]
    subj.shaded_poly(head, steel)
    subj.line(17, 36, 48, 23, steel[4])
    # Glowing fiery rune inlaid on hammer face
    subj.poly([(38, 36), (44, 42), (38, 48), (32, 42)], fire[3])
    subj.disc(38, 42, 2.0, fire[4])

    c.blit(subj.outline())

    # Explosive radial burst of molten forge sparks shooting outward from impact!
    sparks = Layer()
    impact_rays = [
        (36, 60, 12, 44), (34, 62, 8, 58), (48, 60, 70, 42),
        (52, 62, 73, 56), (42, 58, 24, 18), (46, 58, 60, 26),
        (30, 64, 14, 78), (54, 64, 68, 78),
    ]
    for x0, y0, x1, y1 in impact_rays:
        sparks.line(x0, y0, x1, y1, fire[3])
        sparks.disc(x1, y1, 1.5, fire[4])
    sparks.disc(42, 61, 4.5, rgba("#ffffff"))
    c.blit(sparks)


def draw_minimalist_blade(c: Layer) -> None:
    """일섬의 검: katana slash of light."""
    bg_dungeon(c, tint="blue", seed=405)
    # Dramatic diagonal split-sky contrast (dark indigo vs deep crimson dusk)
    for y in range(4, 116):
        for x in range(4, 76):
            if x + y > 112:
                c.set(x, y, rgba("#1f0a16") if (x + y) % 2 == 0 else rgba("#290e1c"))

    ice = RAMPS["ice"]
    steel = RAMPS["steel"]
    gold = RAMPS["gold"]

    # Wide sweeping curved crescent iaijutsu moonlight slash arcing across the sky!
    slash = Layer()
    slash.bezier_tapered((8, 60), (34, 18), (72, 22), 2.5, 9.5, ice[2])
    slash.bezier_tapered((10, 58), (35, 20), (70, 22), 1.8, 5.5, ice[3])
    slash.bezier_tapered((12, 56), (36, 22), (68, 23), 1.0, 2.8, ice[4])
    slash.bezier_tapered((14, 54), (37, 23), (66, 24), 0.6, 1.4, rgba("#ffffff"))
    # Razor-thin horizontal flash-cut line slicing through the center
    slash.hline(5, 74, 48, ice[3])
    slash.hline(12, 68, 47, rgba("#ffffff"))
    c.blit(slash)

    # Sleek katana emerging dynamically from bottom-left!
    katana = Layer()
    katana.stroke_tapered([(9, 88), (24, 75)], 3.0, 2.8, RAMPS["obsidian"][2], steps_per_seg=10)
    for d in range(0, 12, 3):
        katana.set(11 + d, 86 - d, RAMPS["crimson"][3])
    katana.shaded_ellipse(25, 74, 6.0, 2.8, gold, angle_deg=42)
    katana.shaded_poly([(26, 71), (66, 36), (68, 38), (29, 74)], steel[2:])
    katana.line(27, 72, 67, 37, rgba("#ffffff"))
    c.blit(katana.outline())

    c.sparkle(42, 47, ice[4], rgba("#ffffff"), 4)
    for px, py in ((20, 32), (58, 66), (60, 52), (28, 58)):
        c.disc(px, py, 1.5, RAMPS["crimson"][3])
        c.set(px, py, rgba("#ffffff"))


def draw_chromatic_lens(c: Layer) -> None:
    """혼색 연금술사: hooded alchemist mixing two coloured liquids (no badge — full height!)."""
    bg_void(c, seed=406)
    c.radial_glow(40, 80, 34, [rgba("#cc2978"), rgba("#411b6b"), rgba("#0c071c")])

    subj = Layer()
    obs = RAMPS["obsidian"]
    purp = RAMPS["purple"]
    fire = RAMPS["fire"]
    ice = RAMPS["ice"]
    mag = RAMPS["magenta"]
    gold = RAMPS["gold"]

    # Pointed alchemist hood & flowing shoulders/sleeves!
    subj.shaded_poly([(40, 10), (60, 30), (66, 68), (14, 68), (20, 30)], purp[:4])
    subj.line(40, 11, 22, 32, gold[2])
    subj.line(40, 11, 58, 32, gold[2])
    # Shadowed face & glowing red/blue goggle eyes
    subj.shaded_ellipse(40, 36, 12, 12, obs[:2])
    subj.disc(34, 36, 4.0, gold[2])
    subj.disc(34, 36, 2.5, fire[3])
    subj.set(33, 35, rgba("#ffffff"))
    subj.disc(46, 36, 4.0, gold[2])
    subj.disc(46, 36, 2.5, ice[3])
    subj.set(45, 35, rgba("#ffffff"))

    # Sleeved arms reaching forward to hold tilted glass flasks
    subj.shaded_poly([(12, 48), (24, 52), (22, 64), (8, 60)], purp[:3])
    subj.shaded_poly([(68, 48), (56, 52), (58, 64), (72, 60)], purp[:3])

    # Left tilted Erlenmeyer glass flask filled with blazing RED liquid
    f1 = Layer()
    f1.shaded_poly([(8, 56), (17, 46), (25, 56), (18, 66)], fire[1:])
    f1.shaded_poly([(21, 53), (27, 56), (25, 60), (19, 57)], RAMPS["steel"][3:])  # glass neck
    f1.set(14, 53, rgba("#ffffff"))
    subj.blit(f1.outline())

    # Right tilted Erlenmeyer glass flask filled with glowing BLUE liquid
    f2 = Layer()
    f2.shaded_poly([(72, 56), (63, 46), (55, 56), (62, 66)], ice[1:])
    f2.shaded_poly([(59, 53), (53, 56), (55, 60), (61, 57)], RAMPS["steel"][3:])
    f2.set(65, 53, rgba("#ffffff"))
    subj.blit(f2.outline())

    # Pouring red & blue liquid streams converging into the cauldron!
    subj.bezier_tapered((26, 58), (33, 66), (37, 86), 2.5, 2.0, fire[3])
    subj.bezier_tapered((26, 58), (33, 66), (37, 86), 1.0, 0.7, fire[4])
    subj.bezier_tapered((54, 58), (47, 66), (43, 86), 2.5, 2.0, ice[3])
    subj.bezier_tapered((54, 58), (47, 66), (43, 86), 1.0, 0.7, ice[4])

    # Bubbling iron cauldron at bottom overflowing with dazzling MAGENTA-VIOLET swirl!
    subj.shaded_ellipse(40, 97, 23, 15, obs[:4])
    subj.shaded_ellipse(40, 86, 19, 6, mag[2:])
    for bx, by, r, col in (
        (36, 79, 3.5, mag[3]),
        (45, 77, 4.0, mag[4]),
        (40, 70, 3.0, purp[4]),
        (32, 84, 2.5, fire[4]),
        (49, 84, 2.5, ice[4]),
    ):
        subj.disc(bx, by, r, col)
        subj.set(int(bx - 1), int(by - 1), rgba("#ffffff"))

    c.blit(subj.outline())
    c.sparkle(40, 67, mag[4], rgba("#ffffff"), 2)


def draw_shortcut_bridge(c: Layer) -> None:
    """도깨비 다리: goblin on a bridge with a missing plank (no badge — full height!)."""
    bg_ocean(c, seed=407)
    # Glowing reactor chasm abyss below the bridge!
    c.radial_glow(40, 100, 32, [rgba("#278294"), rgba("#0e2b4d"), rgba("#071529")])

    subj = Layer()
    brown = RAMPS["brown"]
    ven = RAMPS["venom"]
    gold = RAMPS["gold"]
    fire = RAMPS["fire"]

    # Suspension bridge ropes stretching across the chasm (x=4..75)
    subj.bezier_tapered((4, 62), (40, 74), (75, 62), 1.5, 1.5, brown[2])
    subj.bezier_tapered((4, 80), (40, 88), (75, 80), 1.8, 1.8, brown[1])
    # Wooden bridge planks with a DRAMATIC MISSING GAP in the center (x=34..48)!
    for px in (6, 15, 24, 50, 59, 68):
        py = 80 + int(6 * math.sin(px / 75.0 * math.pi))
        subj.shaded_poly([(px, py), (px + 7, py), (px + 7, py + 7), (px, py + 7)], brown)
        subj.vline(px + 3, py - 12, py, brown[2])  # rope ties
    # Splintered broken plank falling into the abyss below the gap!
    subj.shaded_poly([(37, 96), (45, 93), (47, 99), (39, 102)], brown[:4])

    # Mischievous horned green dokkaebi/goblin leaping cheekily RIGHT OVER the missing plank!
    # Pointed goblin ears & two little oni horns
    subj.shaded_poly([(26, 38), (14, 33), (24, 46)], ven[1:])
    subj.shaded_poly([(52, 38), (64, 33), (54, 46)], ven[1:])
    subj.shaded_poly([(32, 32), (28, 20), (37, 29)], gold[1:])
    subj.shaded_poly([(46, 32), (50, 20), (41, 29)], gold[1:])

    # Dynamic mid-air leaping goblin body
    subj.shaded_ellipse(39, 54, 11, 12, ven[:4])
    # Loincloth / sash
    subj.shaded_poly([(29, 58), (49, 58), (47, 66), (31, 66)], RAMPS["crimson"][1:])
    # Legs kicking dynamically across the gap
    subj.shaded_poly([(28, 63), (36, 65), (27, 78), (20, 74)], ven[1:])
    subj.shaded_poly([(43, 63), (51, 63), (58, 75), (50, 78)], ven[1:])

    # Expressive grinning goblin head
    subj.shaded_ellipse(39, 40, 12, 10, ven[1:])
    subj.fill_rect(31, 37, 36, 41, OUTLINE)
    subj.fill_rect(42, 37, 47, 41, OUTLINE)
    subj.fill_rect(32, 38, 35, 40, gold[3])
    subj.fill_rect(43, 38, 46, 40, gold[3])
    subj.set(33, 39, OUTLINE)
    subj.set(44, 39, OUTLINE)
    # Mischievous toothy grin
    subj.poly([(31, 44), (47, 44), (44, 48), (34, 48)], OUTLINE)
    subj.hline(33, 45, 45, RAMPS["bone"][4])

    # Glowing fire-lantern dangled from goblin's raised left hand!
    subj.shaded_poly([(24, 48), (15, 44), (17, 51), (28, 54)], ven[2:])
    subj.shaded_ellipse(14, 56, 5.0, 6.5, fire[2:])
    subj.disc(14, 56, 2.5, fire[4])

    c.blit(subj.outline())
    c.sparkle(14, 56, fire[4], rgba("#ffffff"), 1)


def draw_pocket_baron(c: Layer) -> None:
    """그림자 귀족: shadow noble with a hidden hand of cards."""
    bg_dungeon(c, tint="purple", seed=408)
    c.radial_glow(40, 54, 34, [rgba("#2d93d6"), rgba("#1d1038"), rgba("#090512")])

    subj = Layer()
    obs = RAMPS["obsidian"]
    purp = RAMPS["purple"]
    gold = RAMPS["gold"]
    ice = RAMPS["ice"]
    bone = RAMPS["bone"]
    crim = RAMPS["crimson"]

    # Sweeping aristocratic high-collared shadow cloak
    subj.shaded_poly([(10, 92), (14, 42), (28, 34), (52, 34), (66, 42), (70, 92)], obs[:4])
    # Royal purple inner collar lining
    subj.shaded_poly([(18, 42), (28, 36), (52, 36), (62, 42), (50, 62), (30, 62)], purp[:3])
    # Ornate top hat silhouette
    subj.shaded_poly([(26, 28), (28, 10), (52, 10), (54, 28)], obs[:4])
    subj.hline(26, 54, 25, purp[3])
    subj.shaded_poly([(16, 28), (64, 28), (62, 32), (18, 32)], obs[1:])

    # Shadowy featureless noble face beneath hat brim + gleaming cyan eyes & golden monocle!
    subj.shaded_ellipse(40, 44, 12, 13, obs[:2])
    # Glowing phantom eyes
    subj.fill_rect(31, 41, 37, 44, ice[3])
    subj.fill_rect(43, 41, 49, 44, ice[3])
    subj.set(34, 42, rgba("#ffffff"))
    subj.set(46, 42, rgba("#ffffff"))
    # Golden monocle ring around right eye + dangling chain
    for deg in range(0, 360, 15):
        rad = math.radians(deg)
        subj.set(int(46 + 5 * math.cos(rad)), int(43 + 5 * math.sin(rad)), gold[3])
    subj.bezier_tapered((51, 46), (53, 55), (50, 64), 0.7, 0.7, gold[2])

    # Hidden fanned hand of 3 glowing playing cards revealed from beneath his cloak!
    card_specs = [
        ([(16, 64), (32, 58), (38, 79), (22, 85)], crim[2]),
        ([(31, 58), (49, 58), (49, 80), (31, 80)], ice[2]),
        ([(48, 58), (64, 64), (58, 85), (42, 79)], gold[2]),
    ]
    for pts, suit_col in card_specs:
        cd = Layer()
        cd.shaded_poly(pts, bone[1:])
        cx = int(sum(p[0] for p in pts) / 4)
        cy = int(sum(p[1] for p in pts) / 4)
        cd.poly([(cx, cy - 4), (cx + 3, cy), (cx, cy + 4), (cx - 3, cy)], suit_col)
        subj.blit(cd.outline())

    # White-gloved aristocratic fingers holding the secret fan
    subj.shaded_ellipse(40, 84, 10, 6, bone[2:])
    c.blit(subj.outline())
    c.sparkle(46, 38, gold[4], rgba("#ffffff"), 1)


def draw_ace_of_zeros(c: Layer) -> None:
    """잠든 특이점: sleeping black hole creature."""
    bg_void(c, seed=409)
    c.radial_glow(40, 52, 36, [rgba("#b96bff"), rgba("#411b6b"), rgba("#070512")])

    purp = RAMPS["purple"]
    gold = RAMPS["gold"]
    mag = RAMPS["magenta"]
    ice = RAMPS["ice"]

    # Back half of glowing golden-violet accretion ring orbiting the sleeping singularity!
    ring_back = Layer()
    ring_front = Layer()
    for deg in range(0, 360, 3):
        rad = math.radians(deg)
        u = 33.0 * math.cos(rad)
        v = 11.0 * math.sin(rad)
        ca, sa = math.cos(math.radians(-16)), math.sin(math.radians(-16))
        px = 40 + u * ca - v * sa
        py = 56 + u * sa + v * ca
        target = ring_back if math.sin(rad) < 0 else ring_front
        col = gold[3] if abs(math.cos(rad)) < 0.7 else purp[3]
        target.disc(px, py, 2.4, col)
        target.set(int(px), int(py), gold[4])
    c.blit(ring_back.outline())

    # Curled-up sleeping cosmic black-hole creature (like a cosmic curled cat/orb!)
    subj = Layer()
    # Glowing gravitational lensing halo rim around the pitch-black body
    subj.disc(40, 52, 22.5, purp[3])
    subj.disc(40, 52, 20.5, mag[3])
    # Pitch-black event horizon body with soft cat-like cosmic ears & curled nebula tail!
    subj.poly([(22, 38), (18, 22), (33, 33)], purp[3])
    subj.poly([(58, 38), (62, 22), (47, 33)], purp[3])
    subj.poly([(24, 38), (21, 26), (32, 34)], OUTLINE)
    subj.poly([(56, 38), (59, 26), (48, 34)], OUTLINE)
    subj.disc(40, 52, 18.8, OUTLINE)

    # Peaceful closed crescent sleeping eyes (luminous pale gold)
    for ex in (31, 49):
        subj.bezier_tapered((ex - 5, 50), (ex, 55), (ex + 5, 50), 1.3, 1.3, gold[4])
        subj.set(ex, 53, rgba("#ffffff"))
    # Tiny serene cosmic smile / whisker-sparks
    subj.bezier_tapered((37, 57), (40, 59), (43, 57), 0.9, 0.9, purp[4])

    # Orbiting dream-stars / tiny sleeping cosmic bubbles (no letters!)
    for sx, sy, r, col in ((56, 28, 2.5, ice[4]), (63, 21, 1.8, gold[4]), (20, 22, 1.5, mag[4])):
        subj.disc(sx, sy, r, col)

    c.blit(subj.outline())
    c.blit(ring_front.outline())
    c.sparkle(16, 62, gold[4], rgba("#ffffff"), 2)
    c.sparkle(64, 44, purp[4], rgba("#ffffff"), 2)


# ── BATCH 5 (8 Catalysts, no badge — full height!) ──────────────────────────

def draw_cat_first_signal(c: Layer) -> None:
    """점화의 불씨: spark igniting a fuse."""
    bg_volcanic(c, seed=501)
    c.radial_glow(48, 38, 36, [rgba("#fff08a"), rgba("#ff912b"), rgba("#78154e"), rgba("#14070d")])

    subj = Layer()
    brown = RAMPS["brown"]
    fire = RAMPS["fire"]
    volt = RAMPS["volt"]
    mag = RAMPS["magenta"]

    # Thick coiled braided fuse cord snaking from bottom-left up to the ignition tip!
    fuse_pts = [(10, 108), (28, 96), (18, 76), (40, 66), (34, 48), (48, 38)]
    subj.stroke_tapered(fuse_pts, 4.5, 3.5, brown[1], steps_per_seg=10)
    subj.stroke_tapered([(x - 1, y - 1) for x, y in fuse_pts], 2.5, 2.0, brown[3], steps_per_seg=10)
    # Braided rope ridges along the fuse
    for px, py in ((18, 102), (24, 86), (29, 71), (37, 57), (41, 43)):
        subj.line(px - 2, py - 2, px + 2, py + 2, brown[0])

    # Explosive starburst ignition spark erupting off the fuse tip!
    sx, sy = 48, 38
    rays = [
        (0, -26), (18, -20), (24, -4), (20, 16), (6, 22),
        (-14, 18), (-24, 4), (-20, -16),
    ]
    for dx, dy in rays:
        subj.stroke_tapered([(sx, sy), (sx + dx, sy + dy)], 4.5, 0.7, fire[2], steps_per_seg=8)
        subj.stroke_tapered([(sx, sy), (sx + int(dx * 0.75), sy + int(dy * 0.75))], 2.5, 0.5, volt[3], steps_per_seg=8)
    subj.disc(sx, sy, 10.0, fire[3])
    subj.disc(sx, sy, 7.0, volt[4])
    subj.disc(sx, sy, 4.0, rgba("#ffffff"))

    c.blit(subj.outline())
    # Shower of magenta & gold sparks flying outward
    for ex, ey, col in ((22, 18, volt[4]), (66, 20, mag[3]), (68, 56, fire[3]), (20, 56, volt[3]), (54, 72, mag[3])):
        c.sparkle(ex, ey, col, rgba("#ffffff"), 2)


def draw_cat_color_overdrive(c: Layer) -> None:
    """폭주하는 원소: overheating colour orb cracking."""
    bg_void(c, seed=502)
    c.radial_glow(40, 58, 38, [rgba("#ff912b"), rgba("#cc2978"), rgba("#1d1038"), rgba("#070512")])

    subj = Layer()
    fire, ice, ven, volt = RAMPS["fire"], RAMPS["ice"], RAMPS["venom"], RAMPS["volt"]
    obs = RAMPS["obsidian"]

    # Organic swirling energy plumes erupting unevenly from the fracturing orb
    subj.bezier_tapered((28, 42), (14, 30), (9, 13), 5.5, 0.9, fire[2])
    subj.bezier_tapered((28, 42), (16, 30), (11, 16), 2.5, 0.5, fire[4])
    subj.bezier_tapered((52, 42), (66, 32), (70, 15), 5.0, 0.9, ice[2])
    subj.bezier_tapered((52, 42), (64, 32), (68, 18), 2.2, 0.5, ice[4])
    subj.bezier_tapered((26, 72), (12, 82), (10, 102), 5.0, 0.9, ven[2])
    subj.bezier_tapered((54, 72), (68, 84), (69, 100), 5.0, 0.9, volt[2])

    # Giant overheated glowing sphere core
    cx, cy = 40, 58
    for y in range(cy - 26, cy + 27):
        for x in range(cx - 26, cx + 27):
            d = math.hypot(x - cx, y - cy)
            if d <= 25.5:
                ang = math.atan2(y - cy, x - cx)
                if ang < -1.57:
                    rmp = fire
                elif ang < 0.0:
                    rmp = ice
                elif ang < 1.57:
                    rmp = volt
                else:
                    rmp = ven
                t = 1.0 - (d / 25.5) * 0.55
                subj.set(x, y, rmp[min(4, max(1, int(t * 5)))])

    # Floating broken dark obsidian shell plates being blown outward by the pressure!
    plates = [
        [(20, 42), (35, 32), (36, 46), (22, 52)],
        [(45, 34), (60, 40), (58, 53), (44, 48)],
        [(18, 60), (34, 64), (32, 78), (20, 72)],
        [(46, 62), (62, 58), (58, 76), (45, 78)],
    ]
    for pl in plates:
        subj.shaded_poly(pl, obs[1:])

    # Jagged irregular white-hot pressure cracks splitting through the orb!
    cracks = [
        [(40, 58), (32, 48), (20, 34)],
        [(40, 58), (49, 46), (62, 34)],
        [(40, 58), (33, 68), (18, 80)],
        [(40, 58), (50, 68), (64, 78)],
        [(40, 58), (38, 36), (42, 26)],
        [(40, 58), (43, 76), (39, 88)],
    ]
    for cr in cracks:
        subj.stroke_tapered(cr, 2.0, 0.7, rgba("#ffffff"), steps_per_seg=8)
    subj.disc(cx, cy, 7.5, rgba("#ffffff"))

    c.blit(subj.outline())
    for sx, sy, rmp in ((10, 14, fire), (70, 16, ice), (10, 100, ven), (69, 98, volt)):
        c.sparkle(sx, sy, rmp[4], rgba("#ffffff"), 2)


def draw_cat_precision_glass(c: Layer) -> None:
    """유리 단검: glass dagger."""
    bg_dungeon(c, tint="purple", seed=503)
    c.radial_glow(40, 56, 36, [rgba("#75dbff"), rgba("#411b6b"), rgba("#0e081c")])

    subj = Layer()
    ice = RAMPS["ice"]
    mag = RAMPS["magenta"]
    gold = RAMPS["gold"]

    # Orbiting razor glass shards around the dagger
    for sh in (
        [(14, 24), (22, 18), (19, 32)],
        [(58, 72), (68, 66), (63, 82)],
        [(16, 70), (24, 66), (20, 78)],
    ):
        subj.shaded_poly(sh, ice[2:])

    # Sleek translucent crystal/glass dagger angled dramatically from bottom-left to top-right!
    # Ornate crystal-gold pommel & grip
    subj.shaded_ellipse(16, 98, 5.5, 5.5, mag[2:])
    subj.stroke_tapered([(18, 95), (30, 82)], 3.2, 3.0, gold[1], steps_per_seg=10)
    subj.stroke_tapered([(17, 94), (29, 81)], 1.4, 1.2, gold[3], steps_per_seg=10)
    # Winged crystalline crossguard
    subj.shaded_poly([(18, 70), (32, 76), (44, 90), (34, 86), (26, 78)], ice[1:])
    subj.disc(31, 80, 3.5, mag[3])
    subj.set(30, 79, rgba("#ffffff"))

    # Long faceted translucent glass blade piercing toward top-right!
    # Upper-left lit facet (bright cyan-white)
    subj.shaded_poly([(29, 74), (66, 14), (40, 68)], ice[2:])
    # Lower-right refracted magenta-blue facet
    subj.shaded_poly([(40, 68), (66, 14), (42, 81)], [ice[1], ice[2], mag[3], ice[4], rgba("#ffffff")])
    # Razor-bright central crystal spine & cutting edges
    subj.line(35, 74, 66, 14, rgba("#ffffff"))
    subj.line(29, 74, 66, 14, ice[4])

    c.blit(subj.outline())
    c.sparkle(66, 14, ice[4], rgba("#ffffff"), 3)
    c.sparkle(46, 48, mag[4], rgba("#ffffff"), 2)


def draw_cat_low_pulse(c: Layer) -> None:
    """심해의 맥동: jellyfish pulsing deep-blue."""
    bg_ocean(c, seed=504)
    # Deep abyssal pulse rings radiating behind the jellyfish!
    ice = RAMPS["ice"]
    teal = RAMPS["teal"]
    for rad, col in ((34, ice[1]), (25, ice[2]), (16, teal[3])):
        for deg in range(0, 360, 4):
            rx = int(40 + rad * math.cos(math.radians(deg)))
            ry = int(44 + rad * math.sin(math.radians(deg)))
            if 5 <= rx <= 74 and 6 <= ry <= 112:
                c.set(rx, ry, col)

    subj = Layer()
    # Long undulating bioluminescent tentacles drifting down to bottom!
    tentacles = [
        ((24, 56), (14, 78), (22, 108), 3.0),
        ((33, 58), (28, 82), (34, 110), 3.4),
        ((47, 58), (52, 82), (46, 110), 3.4),
        ((56, 56), (66, 78), (58, 108), 3.0),
        ((40, 60), (42, 86), (38, 112), 2.5),
    ]
    for p0, p1, p2, r0 in tentacles:
        subj.bezier_tapered(p0, p1, p2, r0, 0.8, ice[2])
        subj.bezier_tapered(p0, p1, p2, r0 * 0.45, 0.4, ice[4])

    # Translucent domed deep-sea jellyfish bell!
    subj.shaded_ellipse(40, 42, 24, 21, ice[1:])
    # Scalloped luminous bell skirt
    for sx in (20, 30, 40, 50, 60):
        subj.disc(sx, 56, 5.5, ice[2])
        subj.disc(sx, 55, 3.0, ice[3])
    # Glowing inner bioluminescent organs / pulse core
    subj.shaded_ellipse(40, 42, 13, 11, [ice[2], teal[3], ice[3], ice[4], rgba("#ffffff")])
    subj.disc(40, 42, 5.0, rgba("#ffffff"))
    # Glowing bell spots
    for bx, by in ((26, 34), (54, 34), (32, 28), (48, 28)):
        subj.disc(bx, by, 2.0, ice[4])

    c.blit(subj.outline())
    c.sparkle(40, 42, ice[4], rgba("#ffffff"), 2)


def draw_cat_prism_surge(c: Layer) -> None:
    """무지개 폭풍: rainbow tornado."""
    bg_storm(c, seed=505)

    subj = Layer()
    bands = [
        RAMPS["fire"],
        RAMPS["volt"],
        RAMPS["venom"],
        RAMPS["ice"],
        RAMPS["purple"],
        RAMPS["magenta"],
    ]
    obs = RAMPS["obsidian"]

    # Dark churning storm-cloud anvil crown at top!
    for cx, cy, rx, ry in ((20, 15, 16, 8), (40, 13, 22, 9), (60, 16, 16, 8)):
        subj.shaded_ellipse(cx, cy, rx, ry, obs[1:])

    # Ferocious S-curved swirling tornado funnel built from sweeping tilted wind-ribbons!
    for i in range(11):
        t = i / 10.0
        cy = 24 + t * 78
        cx = 40 + math.sin(t * 4.4) * (10.0 * (1.0 - t * 0.2))
        rx = 26.0 * ((1.0 - t) ** 1.15) + 3.0
        rmp = bands[i % len(bands)]
        # Angled swirling wind ribbon (not round puffy balls!)
        pts = [
            (cx - rx, cy - 3),
            (cx + rx * 0.85, cy - 6),
            (cx + rx, cy + 2),
            (cx - rx * 0.85, cy + 5),
        ]
        subj.shaded_poly(pts, rmp[1:])
        subj.line(int(cx - rx * 0.8), int(cy), int(cx + rx * 0.8), int(cy - 3), rmp[4])

    # Violent swirling ground dust & debris ring at bottom tip
    subj.shaded_ellipse(39, 105, 18, 4.5, RAMPS["steel"][1:])
    subj.hline(26, 52, 104, RAMPS["ice"][4])

    # Whipping wind-streaks & crackling lightning arcs tearing off the funnel!
    for pts in (
        [(10, 32), (24, 42), (14, 54)],
        [(70, 36), (54, 48), (64, 62)],
        [(20, 74), (34, 86), (22, 98)],
    ):
        subj.stroke_tapered(pts, 1.6, 0.6, rgba("#ffffff"), steps_per_seg=6)

    # Flying swirling debris chunks
    for dx, dy, col in ((12, 42, bands[0][3]), (68, 48, bands[3][3]), (16, 82, bands[2][3]), (62, 78, bands[5][3])):
        subj.poly([(dx - 2, dy), (dx + 2, dy - 2), (dx + 1, dy + 2)], col)

    c.blit(subj.outline())
    for sx, sy, rmp in ((12, 26, bands[0]), (68, 28, bands[3]), (18, 66, bands[2]), (60, 72, bands[5])):
        c.sparkle(sx, sy, rmp[4], rgba("#ffffff"), 1)


def draw_cat_final_spark(c: Layer) -> None:
    """최후의 섬광: dying star flash."""
    bg_void(c, seed=506)
    c.radial_glow(40, 58, 40, [rgba("#ffffff"), rgba("#ffe033"), rgba("#ff475c"), rgba("#411b6b"), rgba("#070512")])

    subj = Layer()
    fire = RAMPS["fire"]
    volt = RAMPS["volt"]
    mag = RAMPS["magenta"]
    ice = RAMPS["ice"]

    cx, cy = 40, 58
    # Expanding supernova shockwave ring
    for deg in range(0, 360, 3):
        rad = math.radians(deg)
        rx = cx + 28 * math.cos(rad)
        ry = cy + 28 * math.sin(rad)
        subj.disc(rx, ry, 2.0, mag[2] if deg % 12 < 6 else fire[2])

    # Diagonal secondary starlight spikes
    for dx, dy in ((-22, -22), (22, -22), (-22, 22), (22, 22)):
        subj.poly([(cx - 3, cy), (cx + 3, cy), (cx + dx, cy + dy)], mag[3])
        subj.line(cx, cy, cx + dx, cy + dy, volt[4])

    # Giant blinding 4-point supernova cross-flare spanning the entire card!
    subj.poly([(cx - 8, cy), (cx + 8, cy), (cx, 8)], fire[3])
    subj.poly([(cx - 8, cy), (cx + 8, cy), (cx, 108)], fire[3])
    subj.poly([(cx, cy - 8), (cx, cy + 8), (6, cy)], fire[3])
    subj.poly([(cx, cy - 8), (cx, cy + 8), (74, cy)], fire[3])

    subj.poly([(cx - 4, cy), (cx + 4, cy), (cx, 12)], volt[4])
    subj.poly([(cx - 4, cy), (cx + 4, cy), (cx, 104)], volt[4])
    subj.poly([(cx, cy - 4), (cx, cy + 4), (10, cy)], volt[4])
    subj.poly([(cx, cy - 4), (cx, cy + 4), (70, cy)], volt[4])

    # Blinding white-hot collapsing star core
    subj.disc(cx, cy, 13.0, volt[3])
    subj.disc(cx, cy, 9.5, volt[4])
    subj.disc(cx, cy, 6.5, rgba("#ffffff"))

    c.blit(subj.outline())
    for sx, sy in ((16, 20), (64, 22), (14, 94), (66, 92)):
        c.sparkle(sx, sy, ice[4], rgba("#ffffff"), 1)


def draw_cat_echo_chamber(c: Layer) -> None:
    """메아리 종: haunted bell."""
    bg_dungeon(c, tint="purple", seed=507)
    # Eerie ghostly sonic echo rings radiating outward from the bell!
    teal = RAMPS["teal"]
    purp = RAMPS["purple"]
    for rad, col in ((34, purp[2]), (26, teal[2]), (18, teal[3])):
        for deg in range(15, 166, 4):
            rx = int(40 + rad * math.cos(math.radians(deg)))
            ry = int(76 + rad * 0.65 * math.sin(math.radians(deg)))
            if 5 <= rx <= 74 and 6 <= ry <= 112:
                c.set(rx, ry, col)

    subj = Layer()
    gold = RAMPS["gold"]
    obs = RAMPS["obsidian"]
    ice = RAMPS["ice"]

    # Heavy iron hanging beam & chain at top
    subj.shaded_poly([(6, 10), (74, 10), (74, 17), (6, 17)], obs[1:])
    subj.shaded_poly([(35, 17), (45, 17), (43, 27), (37, 27)], gold[:4])

    # Ornate haunted bronze-and-obsidian shrine bell (tilted slightly mid-toll!)
    bell = [
        (28, 28), (52, 28), (58, 52), (68, 76), (64, 84),
        (16, 84), (12, 76), (22, 52),
    ]
    subj.shaded_poly(bell, [obs[1], gold[0], gold[1], gold[2], gold[3]])
    # Ornate rim bands
    subj.hline(23, 57, 46, gold[3])
    subj.hline(15, 65, 76, gold[3])
    # Jagged glowing spectral crack down the bell's face!
    crack = [(44, 34), (38, 48), (44, 58), (37, 74)]
    subj.stroke_tapered(crack, 2.0, 1.2, teal[3], steps_per_seg=8)
    subj.stroke_tapered(crack, 0.9, 0.5, ice[4], steps_per_seg=8)

    # Hollow dark bell mouth glowing with ghostly cyan-teal phantom fire & clapper!
    subj.shaded_ellipse(40, 84, 24, 7, obs[:2])
    subj.shaded_ellipse(40, 85, 16, 5, teal[2:])
    # Swinging spectral clapper orb
    subj.shaded_ellipse(40, 91, 6.5, 6.5, teal[1:])
    subj.disc(39, 90, 3.0, ice[4])
    subj.set(38, 89, rgba("#ffffff"))

    # Ghostly soul-wisps drifting out from under the bell
    subj.bezier_tapered((22, 84), (12, 72), (16, 54), 3.0, 0.6, teal[3])
    subj.bezier_tapered((58, 84), (68, 72), (64, 54), 3.0, 0.6, purp[3])

    c.blit(subj.outline())
    c.sparkle(40, 91, ice[4], rgba("#ffffff"), 2)


def draw_cat_crimson_focus(c: Layer) -> None:
    """응축된 분노: raging red mask."""
    bg_volcanic(c, seed=508)
    c.radial_glow(40, 56, 38, [rgba("#ff594d"), rgba("#9c1d24"), rgba("#290710")])

    subj = Layer()
    crim = RAMPS["crimson"]
    fire = RAMPS["fire"]
    gold = RAMPS["gold"]
    bone = RAMPS["bone"]

    # Blazing wrath flame aura erupting around the mask!
    for p0, p1, p2 in (
        ((18, 42), (6, 28), (12, 10)),
        ((62, 42), (74, 28), (68, 10)),
        ((40, 26), (36, 12), (42, 6)),
    ):
        subj.bezier_tapered(p0, p1, p2, 5.5, 0.8, fire[2])
        subj.bezier_tapered(p0, p1, p2, 2.8, 0.4, fire[4])

    # Fierce curved golden-ivory oni horns!
    subj.bezier_tapered((26, 34), (14, 20), (20, 9), 5.0, 0.9, gold[1])
    subj.bezier_tapered((25, 33), (15, 20), (20, 10), 2.5, 0.5, gold[4])
    subj.bezier_tapered((54, 34), (66, 20), (60, 9), 5.0, 0.9, gold[1])
    subj.bezier_tapered((55, 33), (65, 20), (60, 10), 2.5, 0.5, gold[4])

    # Sculpted raging crimson Oni / Wrath Mask filling the card!
    mask_pts = [
        (16, 40), (28, 24), (52, 24), (64, 40),
        (68, 66), (56, 94), (40, 104), (24, 94), (12, 66),
    ]
    subj.shaded_poly(mask_pts, crim[1:])
    # Deep furrowed wrath brow ridges
    subj.shaded_poly([(18, 42), (38, 52), (35, 58), (16, 49)], crim[3:])
    subj.shaded_poly([(62, 42), (42, 52), (45, 58), (64, 49)], crim[3:])
    # Blazing molten-gold furious eyes!
    subj.poly([(20, 50), (36, 56), (34, 63), (19, 58)], OUTLINE)
    subj.poly([(60, 50), (44, 56), (46, 63), (61, 58)], OUTLINE)
    subj.line(22, 54, 33, 59, fire[3], r=2)
    subj.line(58, 54, 47, 59, fire[3], r=2)
    subj.line(24, 55, 32, 58, fire[4], r=1)
    subj.line(56, 55, 48, 58, fire[4], r=1)
    subj.set(27, 56, rgba("#ffffff"))
    subj.set(53, 56, rgba("#ffffff"))

    # Flared nose bridge & snarling fanged jaw!
    subj.shaded_poly([(37, 54), (43, 54), (46, 68), (34, 68)], crim[2:])
    subj.poly([(20, 74), (40, 70), (60, 74), (56, 92), (40, 96), (24, 92)], OUTLINE)
    # Huge curved lower tusks & upper fangs!
    subj.poly([(22, 90), (28, 90), (24, 72)], bone[4])
    subj.poly([(58, 90), (52, 90), (56, 72)], bone[4])
    for fx in (32, 40, 48):
        subj.poly([(fx - 2, 72), (fx + 2, 72), (fx, 80)], bone[4])
        subj.poly([(fx - 2, 92), (fx + 2, 92), (fx, 85)], bone[3])

    c.blit(subj.outline())
    c.sparkle(20, 10, fire[4], rgba("#ffffff"), 1)
    c.sparkle(60, 10, fire[4], rgba("#ffffff"), 1)


# ── Card Registry ───────────────────────────────────────────────────────────

# (id, rarity, badge_text, badge_kind, draw_fn)
CARDS: list[tuple[str, str, str, str, Callable[[Layer], None]]] = [
    # Batch 1 (1..9)
    ("zero-day", "common", "+5", "red", draw_zero_day),
    ("redline", "common", "+12", "blue", draw_redline),
    ("blue-buffer", "common", "+45", "blue", draw_blue_buffer),
    ("green-loop", "common", "+40", "blue", draw_green_loop),
    ("yellow-ticket", "common", "+3", "gold", draw_yellow_ticket),
    ("odd-signal", "common", "+12", "blue", draw_odd_signal),
    ("even-signal", "common", "+12", "blue", draw_even_signal),
    ("cache-hit", "common", "+5", "red", draw_cache_hit),
    ("splash-mode", "uncommon", "", "", draw_splash_mode),
    # Batch 2 (10..18)
    ("spectrum-analyzer", "uncommon", "+50", "blue", draw_spectrum_analyzer),
    ("monochrome-monitor", "uncommon", "+80", "blue", draw_monochrome_monitor),
    ("sequence-accelerator", "uncommon", "+9", "red", draw_sequence_accelerator),
    ("full-stack", "uncommon", "+150", "blue", draw_full_stack),
    ("spare-battery", "uncommon", "+30", "blue", draw_spare_battery),
    ("last-commit", "uncommon", "+12", "red", draw_last_commit),
    ("version-control", "uncommon", "+60", "blue", draw_version_control),
    ("cmyk-core", "rare", "x2.0", "mult", draw_cmyk_core),
    ("combo-compiler", "rare", "+x0.25", "mult", draw_combo_compiler),
    # Batch 3 (19..27)
    ("hot-swap", "rare", "x2", "blue", draw_hot_swap),
    ("null-pointer", "rare", "x2.5", "mult", draw_null_pointer),
    ("pattern-archive", "uncommon", "+2", "red", draw_pattern_archive),
    ("discard-furnace", "uncommon", "+1", "red", draw_discard_furnace),
    ("deck-sculptor", "rare", "+x0.15", "mult", draw_deck_sculptor),
    ("growth-ledger", "uncommon", "+12", "blue", draw_growth_ledger),
    ("gold-bullion", "uncommon", "+4", "blue", draw_gold_bullion),
    ("mint-press", "common", "+4", "gold", draw_mint_press),
    ("flush-dividend", "uncommon", "+3", "gold", draw_flush_dividend),
    # Batch 4 (28..36)
    ("high-roller", "rare", "x2.1", "mult", draw_high_roller),
    ("crimson-prism", "rare", "x2.0", "mult", draw_crimson_prism),
    ("straight-reactor", "rare", "x1.95", "mult", draw_straight_reactor),
    ("overload-forge", "rare", "+x0.2", "mult", draw_overload_forge),
    ("minimalist-blade", "uncommon", "x1.6", "mult", draw_minimalist_blade),
    ("chromatic-lens", "rare", "", "", draw_chromatic_lens),
    ("shortcut-bridge", "rare", "", "", draw_shortcut_bridge),
    ("pocket-baron", "rare", "+18", "blue", draw_pocket_baron),
    ("ace-of-zeros", "rare", "x1.35", "mult", draw_ace_of_zeros),
    # Batch 5 (37..44: Catalysts)
    ("first-signal", "catalyst", "", "", draw_cat_first_signal),
    ("color-overdrive", "catalyst", "", "", draw_cat_color_overdrive),
    ("precision-glass", "catalyst", "", "", draw_cat_precision_glass),
    ("low-pulse", "catalyst", "", "", draw_cat_low_pulse),
    ("prism-surge", "catalyst", "", "", draw_cat_prism_surge),
    ("final-spark", "catalyst", "", "", draw_cat_final_spark),
    ("echo-chamber", "catalyst", "", "", draw_cat_echo_chamber),
    ("crimson-focus", "catalyst", "", "", draw_cat_crimson_focus),
]


def render_card(card_id: str, rarity: str, badge_text: str, badge_kind: str, draw_fn: Callable[[Layer], None]) -> Image.Image:
    canvas = Layer(W, H)
    draw_fn(canvas)
    draw_badge(canvas, badge_text, badge_kind)
    draw_frame(canvas, rarity)
    return Image.fromarray(canvas.buf, mode="RGBA")


def save_palette_png(img_native: Image.Image, out_path: Path) -> int:
    """Upscale 4x nearest-neighbour and save as compact palette PNG with transparency."""
    up = img_native.resize((W * SCALE, H * SCALE), Image.Resampling.NEAREST)
    # Build exact palette (<=256 colors) with index 0 = transparent
    arr = np.array(up)
    alpha = arr[:, :, 3]
    opaque_mask = alpha > 0
    rgb_opaque = arr[opaque_mask][:, :3]
    # Unique RGB tuples
    packed = (
        (rgb_opaque[:, 0].astype(np.uint32) << 16)
        | (rgb_opaque[:, 1].astype(np.uint32) << 8)
        | rgb_opaque[:, 2].astype(np.uint32)
    )
    uniq = np.unique(packed)
    if len(uniq) <= 255:
        pal_img = Image.new("P", up.size, 0)
        palette = [0, 0, 0]
        lookup: dict[int, int] = {}
        for idx, pval in enumerate(uniq, start=1):
            r = int((pval >> 16) & 255)
            g = int((pval >> 8) & 255)
            b = int(pval & 255)
            palette.extend([r, g, b])
            lookup[int(pval)] = idx
        palette.extend([0] * (768 - len(palette)))
        idx_arr = np.zeros((up.size[1], up.size[0]), dtype=np.uint8)
        full_packed = (
            (arr[:, :, 0].astype(np.uint32) << 16)
            | (arr[:, :, 1].astype(np.uint32) << 8)
            | arr[:, :, 2].astype(np.uint32)
        )
        # Vectorized mapping via searchsorted
        pos = np.searchsorted(uniq, full_packed[opaque_mask]) + 1
        idx_arr[opaque_mask] = pos.astype(np.uint8)
        pal_img = Image.fromarray(idx_arr, mode="P")
        pal_img.putpalette(palette)
        out_path.parent.mkdir(parents=True, exist_ok=True)
        pal_img.save(out_path, format="PNG", transparency=0, optimize=True)
    else:
        # Fallback quantize preserving transparency
        q = up.quantize(colors=255, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE)
        out_path.parent.mkdir(parents=True, exist_ok=True)
        q.save(out_path, format="PNG", optimize=True)
    return out_path.stat().st_size


def make_contact_sheet(
    items: list[tuple[str, Path]],
    out_path: Path,
    card_w: int = 160,
    cols: int = 9,
    include_refs: bool = False,
    show_small_row: bool = False,
) -> None:
    card_h = int(card_w * H / W)
    pad = 12
    label_h = 18
    ref_paths: list[tuple[str, Path]] = []
    if include_refs:
        ref_paths = [
            ("REF:frame-red", REPO_ROOT / "public" / "art" / "cards" / "red-5.png"),
            ("REF:collapse", REPO_ROOT / "public" / "art" / "backs" / "collapse.png"),
        ]
    all_items = ref_paths + items
    rows = math.ceil(len(all_items) / cols)
    sheet_w = cols * (card_w + pad) + pad
    sheet_h = rows * (card_h + label_h + pad) + pad

    small_w = 90
    small_h = int(small_w * H / W)
    if show_small_row:
        small_rows = math.ceil(len(all_items) / cols)
        sheet_h += small_rows * (small_h + pad) + pad

    sheet = Image.new("RGBA", (sheet_w, sheet_h), rgba("#101318"))
    draw = ImageDraw.Draw(sheet)

    for idx, (cid, path) in enumerate(all_items):
        r, col = divmod(idx, cols)
        x = pad + col * (card_w + pad)
        y = pad + r * (card_h + label_h + pad)
        im = Image.open(path).convert("RGBA").resize((card_w, card_h), Image.Resampling.NEAREST)
        sheet.alpha_composite(im, (x, y))
        draw.text((x + 2, y + card_h + 2), cid[:22], fill=(210, 220, 235, 255))

    if show_small_row:
        y_base = rows * (card_h + label_h + pad) + pad * 2
        for idx, (cid, path) in enumerate(all_items):
            r, col = divmod(idx, cols)
            x = pad + col * (card_w + pad) + (card_w - small_w) // 2
            y = y_base + r * (small_h + pad)
            im = Image.open(path).convert("RGBA").resize((small_w, small_h), Image.Resampling.NEAREST)
            sheet.alpha_composite(im, (x, y))

    out_path.parent.mkdir(parents=True, exist_ok=True)
    sheet.convert("RGB").save(out_path, format="PNG", optimize=True)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--batch", type=int, default=0, help="1..5, or 0 for all")
    parser.add_argument("--only", type=str, default="", help="Comma-separated card IDs to generate")
    parser.add_argument("--sheet", type=str, default="", help="Optional contact sheet output path")
    parser.add_argument("--card-w", type=int, default=160)
    parser.add_argument("--cols", type=int, default=9)
    parser.add_argument("--refs", action="store_true")
    parser.add_argument("--small-row", action="store_true")
    args = parser.parse_args()

    selected = CARDS
    if args.only:
        wanted = {s.strip() for s in args.only.split(",") if s.strip()}
        selected = [c for c in CARDS if c[0] in wanted]
    elif args.batch > 0:
        start = (args.batch - 1) * 9
        end = start + 9
        selected = CARDS[start:end]

    items: list[tuple[str, Path]] = []
    total_bytes = 0
    for cid, rarity, btext, bkind, fn in selected:
        out_dir = CATALYSTS_DIR if rarity == "catalyst" else MODS_DIR
        out_path = out_dir / f"{cid}.png"
        img = render_card(cid, rarity, btext, bkind, fn)
        sz = save_palette_png(img, out_path)
        total_bytes += sz
        items.append((cid, out_path))

    print(f"Generated {len(items)} cards, total {total_bytes / 1024:.1f} KB")
    if args.sheet:
        make_contact_sheet(
            items,
            Path(args.sheet),
            card_w=args.card_w,
            cols=args.cols,
            include_refs=args.refs,
            show_small_row=args.small_row,
        )
        print(f"Saved contact sheet: {args.sheet}")


if __name__ == "__main__":
    main()
