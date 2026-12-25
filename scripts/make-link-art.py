#!/usr/bin/env python3
"""Generate 17 new MELTDOWN link-mechanic pixel-art core cards.

Writes native 80x120 art scaled 4x NEAREST (320x480 palette PNG) to:
  scripts/capsule-art/drawings/mods/<id>.png

Reuses Layer primitives, RAMPS, backgrounds, frames, and contact-sheet helpers
from scripts/make-core-cards.py and scripts/make-traits-art.py via importlib.
"""

from __future__ import annotations

import argparse
import importlib.util
import math
import random
from pathlib import Path
from typing import Callable

from PIL import Image

# Load shared modules via importlib
_SCRIPTS_DIR = Path(__file__).resolve().parent


def _load_module(name: str, path: Path):
    spec = importlib.util.spec_from_file_location(name, path)
    assert spec and spec.loader
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


base = _load_module("make_core_cards", _SCRIPTS_DIR / "make-core-cards.py")
traits = _load_module("make_traits_art", _SCRIPTS_DIR / "make-traits-art.py")

W, H, SCALE = base.W, base.H, base.SCALE
REPO_ROOT = base.REPO_ROOT
DRAWINGS_MODS_DIR = REPO_ROOT / "scripts" / "capsule-art" / "drawings" / "mods"
PUBLIC_MODS_DIR = base.MODS_DIR
SHOTS_DIR = base.SHOTS_DIR

TRANSPARENT = base.TRANSPARENT
OUTLINE = base.OUTLINE
RAMPS = base.RAMPS
EXTRA_RAMPS = traits.EXTRA_RAMPS
Layer = base.Layer
rgba = base.rgba
FONT_4x6 = base.FONT_4x6
save_palette_png = base.save_palette_png
make_dual_contact_sheet = traits.make_dual_contact_sheet

bg_volcanic = base.bg_volcanic
bg_glacier = base.bg_glacier
bg_venom_cavern = base.bg_venom_cavern
bg_storm = base.bg_storm
bg_dungeon = base.bg_dungeon
bg_void = base.bg_void
bg_ocean = base.bg_ocean

# Circular-arrow glyph (6x6) for the "again" badge
AGAIN_GLYPH: list[str] = [
    "..##..",
    ".#..#.",
    "#..###",
    "#.....",
    ".#..#.",
    "..##..",
]


def draw_badge_with_again(canvas: Layer, text: str, kind: str) -> None:
    """Draw bottom effect badge, adding the brass/green 'again' kind."""
    if not text:
        return
    if kind != "again":
        base.draw_badge(canvas, text, kind)
        return

    # Brass-rimmed emerald-green plate with circular-arrow glyph + number
    p = {
        "bg": rgba("#156b48"),
        "hi": rgba("#2fb878"),
        "lo": rgba("#0a3b28"),
        "rim": rgba("#ffd242"),
        "brass_lo": rgba("#7d4c0e"),
        "fg": rgba("#fffce6"),
        "sh": rgba("#062418"),
        "glyph": rgba("#fff099"),
    }

    glyphs: list[tuple[list[str], tuple[int, int, int, int]]] = [(AGAIN_GLYPH, p["glyph"])]
    for ch in text:
        glyphs.append((FONT_4x6[ch], p["fg"]))

    # 2px gap between arrow icon and number, 1px between digits
    tw = sum(len(g[0][0]) for g in glyphs) + len(glyphs)  # +1 extra after icon
    pad_x = 5
    bw = max(26, tw + pad_x * 2)
    bh = 12
    x0 = (W - bw) // 2
    x1 = x0 + bw - 1
    y0 = 100
    y1 = y0 + bh - 1

    for y in range(y0 - 1, y1 + 2):
        for x in range(x0 - 1, x1 + 2):
            in_x = x0 <= x <= x1
            in_y = y0 <= y <= y1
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
                canvas.set(x, y, p["brass_lo"])
            elif x == x0 or x == x1:
                canvas.set(x, y, p["brass_lo"])
            else:
                canvas.set(x, y, p["bg"])

    cx = x0 + (bw - tw) // 2
    cy = y0 + 3
    for idx, (g, fg_col) in enumerate(glyphs):
        gw = len(g[0])
        for dy, row in enumerate(g):
            for dx, ch in enumerate(row):
                if ch == "#":
                    canvas.set(cx + dx, cy + dy + 1, p["sh"])
                    canvas.set(cx + dx + 1, cy + dy + 1, p["sh"])
        for dy, row in enumerate(g):
            for dx, ch in enumerate(row):
                if ch == "#":
                    canvas.set(cx + dx, cy + dy, fg_col)
        cx += gw + (2 if idx == 0 else 1)


def render_link_card(
    card_id: str,
    rarity: str,
    badge_text: str,
    badge_kind: str,
    draw_fn: Callable[[Layer], None],
) -> Image.Image:
    canvas = Layer(W, H)
    draw_fn(canvas)
    draw_badge_with_again(canvas, badge_text, badge_kind)
    base.draw_frame(canvas, rarity)
    return Image.fromarray(canvas.buf, mode="RGBA")


# ── Helpers ─────────────────────────────────────────────────────────────────

def draw_gear(
    layer: Layer,
    cx: float,
    cy: float,
    r_outer: float,
    r_inner: float,
    teeth: int,
    ramp: list[tuple[int, int, int, int]],
    hole_r: float = 0.0,
    hole_col: tuple[int, int, int, int] = OUTLINE,
    angle_off: float = 0.0,
) -> None:
    """Draw a shaded mechanical cogwheel with beveled teeth."""
    for i in range(teeth):
        a0 = math.radians(angle_off + i * (360.0 / teeth) - 180.0 / teeth * 0.42)
        a1 = math.radians(angle_off + i * (360.0 / teeth) + 180.0 / teeth * 0.42)
        pts = [
            (cx + r_inner * 0.85 * math.cos(a0), cy + r_inner * 0.85 * math.sin(a0)),
            (cx + r_outer * math.cos(a0), cy + r_outer * math.sin(a0)),
            (cx + r_outer * math.cos(a1), cy + r_outer * math.sin(a1)),
            (cx + r_inner * 0.85 * math.cos(a1), cy + r_inner * 0.85 * math.sin(a1)),
        ]
        layer.shaded_poly(pts, ramp)
    layer.shaded_ellipse(cx, cy, r_inner, r_inner, ramp)
    if hole_r > 0:
        layer.disc(cx, cy, hole_r, hole_col)


def draw_rivets(layer: Layer, pts: list[tuple[int, int]], hi: tuple[int, int, int, int], lo: tuple[int, int, int, int]) -> None:
    for rx, ry in pts:
        layer.set(rx, ry, hi)
        layer.set(rx + 1, ry + 1, lo)


# ── 17 NEW LINK CORE CARDS ──────────────────────────────────────────────────

def draw_echo_bell(c: Layer) -> None:
    """echo-bell [uncommon] again 2: grinning living brass bell swinging, sound rings, tongue clapper."""
    bg_dungeon(c, tint="purple", seed=701)
    c.radial_glow(40, 52, 34, [rgba("#ffd042"), rgba("#7733b8"), rgba("#1d1038"), rgba("#0e081c")])

    gold = RAMPS["gold"]
    cop = EXTRA_RAMPS["copper"]
    brown = RAMPS["brown"]
    steel = RAMPS["steel"]
    crim = RAMPS["crimson"]
    ice = RAMPS["ice"]
    obs = RAMPS["obsidian"]

    # Concentric pulsing sound wave rings around the swinging bell (drawn behind subject)
    waves = Layer()
    for rad, col, hi in ((23, ice[2], ice[4]), (30, gold[2], gold[4])):
        r_pts = []
        l_pts = []
        for deg in range(-44, 46, 6):
            a = math.radians(deg)
            rx, ry = 42 + rad * math.cos(a), 56 + rad * math.sin(a)
            lx, ly = 38 - rad * math.cos(a), 56 + rad * math.sin(a)
            if 7 <= rx <= 72 and 14 <= ry <= 94:
                r_pts.append((rx, ry))
            if 7 <= lx <= 72 and 14 <= ly <= 94:
                l_pts.append((lx, ly))
        if len(r_pts) >= 2:
            waves.stroke_tapered(r_pts, 1.1, 1.1, col, steps_per_seg=4)
            waves.stroke_tapered(r_pts[1:-1], 0.5, 0.5, hi, steps_per_seg=4)
        if len(l_pts) >= 2:
            waves.stroke_tapered(l_pts, 1.1, 1.1, col, steps_per_seg=4)
            waves.stroke_tapered(l_pts[1:-1], 0.5, 0.5, hi, steps_per_seg=4)
    c.blit(waves)

    subj = Layer()

    # Heavy iron-and-wood belfry yoke beam at top (tilted slightly with swing)
    subj.shaded_poly([(20, 14), (60, 14), (58, 22), (22, 22)], brown[:4])
    subj.shaded_poly([(32, 13), (48, 13), (48, 25), (32, 25)], steel[1:])
    draw_rivets(subj, [(24, 17), (55, 17), (35, 16), (44, 16)], steel[4], obs[0])

    # Bell crown loop & mounting bolt
    subj.shaded_ellipse(40, 26, 7, 5, gold[1:])

    # Swinging brass bell body (tilted ~14 deg so mouth swings right-down, tongue swings left)
    bell_pts = [
        (31, 27), (49, 27),
        (55, 44), (60, 62), (67, 74),
        (46, 80), (20, 76),
        (24, 60), (27, 42),
    ]
    subj.shaded_poly(bell_pts, gold)

    # Ornate copper/brass decorative waist bands & rivets
    subj.line(26, 44, 54, 42, cop[2], r=1)
    subj.line(23, 62, 60, 60, cop[1], r=1)
    subj.line(24, 60, 59, 58, gold[4])
    draw_rivets(subj, [(29, 60), (38, 60), (47, 59), (55, 59)], gold[4], cop[0])

    # Dark underside opening of the swinging bell
    subj.shaded_ellipse(43, 76, 22, 7.5, [obs[0], obs[1], cop[0]], angle_deg=-5)
    # Bright brass lip rim
    subj.bezier_tapered((20, 75), (43, 83), (67, 74), 2.2, 2.0, gold[3])
    subj.bezier_tapered((22, 74), (42, 81), (64, 73), 0.9, 0.7, gold[4])

    # Tongue-like brass-and-crimson clapper swinging playfully out the bottom-left!
    subj.bezier_tapered((43, 74), (36, 86), (26, 91), 4.0, 4.8, crim[2])
    subj.bezier_tapered((42, 74), (36, 85), (27, 89), 2.2, 2.8, crim[3])
    subj.shaded_ellipse(25, 90, 5.5, 4.8, crim[1:])
    subj.line(38, 78, 28, 88, crim[0])  # tongue crease
    # Brass clapper ball ring at base
    subj.disc(42, 74, 3.0, gold[2])

    # Mischievous living face embossed onto the bell!
    # Angled mischievous eyebrows & glowing eyes
    subj.poly([(29, 44), (39, 48), (37, 53), (28, 50)], obs[0])
    subj.poly([(53, 42), (43, 47), (45, 52), (54, 48)], obs[0])
    subj.disc(34, 49, 2.2, ice[3])
    subj.disc(48, 48, 2.2, ice[3])
    subj.set(33, 48, rgba("#ffffff"))
    subj.set(47, 47, rgba("#ffffff"))

    # Wide cheeky curved toothy grin across lower bell face
    subj.poly([(28, 56), (41, 58), (54, 55), (52, 66), (41, 69), (30, 67)], obs[0])
    for tx, ty in ((32, 57), (37, 58), (42, 58), (47, 57)):
        subj.fill_rect(tx, ty, tx + 2, ty + 3, gold[4])
        subj.fill_rect(tx, ty + 6, tx + 2, ty + 8, gold[3])

    c.blit(subj.outline())
    c.sparkle(14, 48, ice[4], rgba("#ffffff"), 1)
    c.sparkle(67, 46, gold[4], rgba("#ffffff"), 1)
    c.sparkle(25, 90, crim[4], rgba("#ffffff"), 1)


def draw_imp_stoker(c: Layer) -> None:
    """imp-stoker [uncommon] again 1: soot-black imp with shovel throwing coal into glowing furnace door."""
    bg_volcanic(c, seed=702)
    c.radial_glow(52, 58, 38, [rgba("#fff08a"), rgba("#ff6e26"), rgba("#781422"), rgba("#21090f")])
    # Subtle ember halo behind imp so soot silhouette pops cleanly at 60px
    c.radial_glow(27, 52, 24, [rgba("#9c1d24"), rgba("#57141c"), rgba("#21090f")])

    obs = RAMPS["obsidian"]
    ash = EXTRA_RAMPS["ash"]
    steel = RAMPS["steel"]
    fire = RAMPS["fire"]
    lava = RAMPS["lava"]
    gold = RAMPS["gold"]
    brown = RAMPS["brown"]

    subj = Layer()

    # Right side: riveted cast-iron boiler furnace wall + blazing arched furnace door!
    subj.shaded_poly([(46, 18), (71, 18), (71, 93), (46, 93)], steel[:4])
    # Brass pressure gauge & chimney pipe on top of furnace
    subj.shaded_poly([(54, 12), (64, 12), (64, 20), (54, 20)], steel[1:])
    subj.shaded_ellipse(58, 29, 5.5, 5.5, gold[1:])
    subj.disc(58, 29, 3.5, RAMPS["bone"][3])
    subj.line(58, 29, 61, 27, lava[2])
    draw_rivets(subj, [(49, 22), (68, 22), (49, 39), (68, 39), (49, 86), (68, 86)], steel[4], obs[0])

    # Blazing open arched furnace mouth (x=50..69, y=42..82)
    subj.shaded_ellipse(60, 54, 10, 12, obs[:2])
    subj.fill_rect(50, 54, 69, 82, obs[0])
    # White-hot / orange glowing coals & roaring flames inside!
    subj.shaded_ellipse(61, 68, 9, 13, fire[1:])
    subj.shaded_ellipse(62, 69, 6.5, 9.5, fire[2:])
    subj.shaded_ellipse(63, 71, 4.0, 5.5, fire[3:])
    subj.bezier_tapered((60, 62), (57, 52), (62, 46), 3.0, 0.8, fire[4])
    # Swung-open iron furnace hatch door with brass handle on left edge
    subj.shaded_poly([(43, 42), (50, 46), (50, 79), (43, 75)], steel[:3])
    subj.disc(46, 60, 1.5, gold[3])

    # Small soot-black IMP on left-center (x=10..44, y=30..92)
    imp_ramp = [obs[0], obs[1], obs[2], ash[2], ash[3]]
    # Curled spade-tipped imp tail behind
    subj.bezier_tapered((18, 76), (8, 66), (13, 50), 2.6, 1.2, obs[2])
    subj.poly([(9, 51), (17, 51), (13, 44)], obs[3])

    # Imp body & bent sturdy legs in dynamic shoveling stance
    subj.shaded_poly([(17, 74), (27, 74), (24, 92), (15, 92)], imp_ramp[:4])
    subj.shaded_poly([(29, 74), (38, 74), (41, 92), (32, 92)], imp_ramp[:4])
    subj.shaded_ellipse(27, 64, 12, 13, imp_ramp[:4])
    # Warm furnace rim-light along imp's right belly/shoulder!
    subj.bezier_tapered((37, 54), (39, 64), (36, 73), 1.8, 1.2, fire[3])

    # Big expressive imp head with curved soot-black horns & pointed ears
    subj.bezier_tapered((21, 35), (12, 23), (16, 14), 3.6, 0.8, imp_ramp[2])
    subj.bezier_tapered((34, 35), (41, 23), (38, 14), 3.6, 0.8, imp_ramp[2])
    subj.shaded_poly([(10, 41), (19, 37), (18, 47)], imp_ramp[1:4])  # left pointed ear
    subj.shaded_poly([(43, 39), (36, 37), (37, 47)], imp_ramp[1:4])  # right ear
    subj.shaded_ellipse(27, 43, 12, 11, imp_ramp[:4])
    # Bright glowing orange rim-light on right cheek facing furnace
    subj.bezier_tapered((36, 36), (39, 43), (35, 50), 1.5, 0.9, fire[3])
    # Mischievous glowing yellow-white eyes!
    subj.poly([(20, 39), (26, 42), (24, 45), (19, 43)], fire[3])
    subj.poly([(35, 39), (29, 42), (31, 45), (36, 43)], fire[3])
    subj.set(23, 42, rgba("#ffffff"))
    subj.set(32, 42, rgba("#ffffff"))
    # Cheeky jagged grin
    subj.poly([(21, 48), (34, 47), (32, 52), (23, 52)], fire[4])
    subj.hline(23, 32, 50, obs[0])

    # Long coal shovel held across body tossing glowing coals into the furnace!
    subj.line(13, 74, 44, 61, brown[2], r=1)
    subj.line(13, 73, 44, 60, brown[4])
    # Crisp iron shovel scoop angled toward furnace
    subj.shaded_poly([(40, 56), (55, 53), (53, 64), (41, 64)], steel[2:])
    subj.line(41, 56, 54, 53, steel[4])
    # Imp hands gripping handle
    subj.disc(19, 71, 3.2, imp_ramp[2])
    subj.disc(34, 65, 3.2, imp_ramp[2])

    # Flying glowing coal chunks & embers arcing from shovel into furnace!
    for cx, cy, r in ((48, 55, 2.8), (54, 50, 2.5), (59, 55, 2.6), (51, 46, 1.9)):
        subj.disc(cx, cy, r, obs[0])
        subj.disc(cx + 0.5, cy - 0.5, r * 0.7, fire[3])
        subj.set(cx, cy - 1, fire[4])

    c.blit(subj.outline())
    c.sparkle(56, 46, fire[4], rgba("#ffffff"), 1)
    c.sparkle(63, 66, fire[4], rgba("#ffffff"), 1)
    c.sparkle(47, 50, fire[3], fire[4], 1)


def draw_twin_piston(c: Layer) -> None:
    """twin-piston [rare] again 1: two-headed mechanical engine beast, pistons pumping alternately, sparks."""
    bg_dungeon(c, tint="steel", seed=703)
    c.radial_glow(40, 48, 34, [rgba("#ffe033"), rgba("#ff6e26"), rgba("#1a2230"), rgba("#0e131c")])

    steel = RAMPS["steel"]
    gold = RAMPS["gold"]
    cop = EXTRA_RAMPS["copper"]
    fire = RAMPS["fire"]
    volt = RAMPS["volt"]
    ice = RAMPS["ice"]
    obs = RAMPS["obsidian"]

    subj = Layer()

    # Heavy riveted engine-block beast body at bottom (y=60..93)
    subj.shaded_poly([(12, 64), (68, 64), (70, 88), (62, 93), (18, 93), (10, 88)], steel[:4])
    # Brass trim plates & glowing central boiler grille
    subj.shaded_poly([(26, 67), (54, 67), (52, 89), (28, 89)], cop[:4])
    subj.fill_rect(31, 71, 49, 85, obs[0])
    for gy in (73, 77, 81):
        subj.hline(32, 48, gy, fire[3])
        subj.hline(34, 46, gy + 1, fire[2])
    draw_rivets(subj, [(15, 68), (64, 68), (15, 86), (64, 86), (28, 69), (51, 69)], steel[4], obs[0])

    # LEFT PISTON NECK — PUMPED HIGH! (extended gleaming rod + brass cylinder)
    subj.shaded_poly([(15, 45), (30, 45), (30, 65), (15, 65)], cop[1:])
    subj.hline(15, 30, 47, gold[3])
    subj.shaded_poly([(19, 30), (26, 30), (26, 46), (19, 46)], steel[2:])
    subj.vline(21, 31, 45, rgba("#ffffff"))
    # Steam puff bursting around left cylinder collar
    subj.disc(14, 45, 3.0, ice[3])
    subj.disc(31, 45, 2.5, ice[3])

    # Left fierce mechanical beast head (HIGH: y=13..34, facing right-center!)
    subj.shaded_poly([(10, 17), (22, 13), (36, 19), (38, 26), (26, 28), (11, 26)], gold[1:])  # upper snout
    subj.shaded_poly([(12, 29), (35, 30), (32, 35), (14, 34)], cop[1:])  # lower jaw
    # Exhaust pipe horn on left head
    subj.shaded_poly([(14, 11), (20, 11), (21, 16), (13, 16)], steel[1:])
    # Snarling open jaws + sharp metallic teeth
    subj.poly([(14, 25), (35, 25), (33, 32), (16, 31)], obs[0])
    for tx in (20, 26, 31):
        subj.poly([(tx - 1, 25), (tx + 1, 25), (tx, 29)], steel[4])
        subj.poly([(tx - 1, 31), (tx + 1, 31), (tx, 28)], steel[3])
    # Fierce glowing red-orange eye
    subj.poly([(19, 18), (29, 20), (28, 24), (19, 23)], obs[0])
    subj.line(21, 20, 27, 21, fire[3], r=1)
    subj.set(25, 20, rgba("#ffffff"))

    # RIGHT PISTON NECK — COMPRESSED LOW! (short wide cylinder pushed down)
    subj.shaded_poly([(50, 52), (65, 52), (65, 65), (50, 65)], cop[1:])
    subj.hline(50, 65, 54, gold[3])
    subj.disc(49, 53, 2.8, ice[3])
    subj.disc(66, 53, 2.8, ice[3])

    # Right fierce mechanical beast head (LOW: y=33..54, facing left-center!)
    subj.shaded_poly([(70, 37), (58, 33), (44, 39), (42, 46), (54, 48), (69, 46)], gold[1:])  # upper snout
    subj.shaded_poly([(68, 49), (45, 50), (48, 55), (66, 54)], cop[1:])  # lower jaw
    # Exhaust horn on right head
    subj.shaded_poly([(60, 27), (66, 27), (67, 34), (59, 34)], steel[1:])
    # Snarling jaws + sharp steel teeth
    subj.poly([(66, 45), (45, 45), (47, 52), (64, 51)], obs[0])
    for tx in (49, 54, 60):
        subj.poly([(tx - 1, 45), (tx + 1, 45), (tx, 49)], steel[4])
        subj.poly([(tx - 1, 51), (tx + 1, 51), (tx, 48)], steel[3])
    # Fierce glowing cyan-electric eye
    subj.poly([(61, 38), (51, 40), (52, 44), (61, 43)], obs[0])
    subj.line(59, 40, 53, 41, ice[3], r=1)
    subj.set(55, 40, rgba("#ffffff"))

    # Up/Down motion speed streaks
    subj.vline(10, 32, 44, volt[3])
    subj.vline(70, 24, 34, ice[3])

    # Bold crackling electric spark arcs jumping across the center gap between the jaws!
    arc1 = [(35, 25), (42, 30), (37, 37), (44, 43)]
    subj.stroke_tapered(arc1, 2.0, 1.6, volt[3], steps_per_seg=8)
    subj.stroke_tapered(arc1, 0.9, 0.7, rgba("#ffffff"), steps_per_seg=8)

    arc2 = [(32, 34), (40, 40), (44, 48)]
    subj.stroke_tapered(arc2, 1.5, 1.1, ice[3], steps_per_seg=8)
    subj.stroke_tapered(arc2, 0.7, 0.4, rgba("#ffffff"), steps_per_seg=8)

    c.blit(subj.outline())
    c.sparkle(40, 34, volt[4], rgba("#ffffff"), 2)
    c.sparkle(17, 10, ice[4], rgba("#ffffff"), 1)
    c.sparkle(63, 25, fire[4], rgba("#ffffff"), 1)


def draw_last_train(c: Layer) -> None:
    """last-train [rare] again 1: skeleton engine driver leaning out of night steam locomotive, headlight."""
    bg_void(c, seed=704)
    # Bright glowing headlight beam cone shining toward bottom-left!
    beam = Layer()
    beam.poly([(24, 62), (4, 46), (4, 96), (24, 72)], rgba("#4d4420"))
    beam.poly([(24, 64), (6, 56), (6, 86), (24, 70)], rgba("#8c7a2e"))
    c.blit(beam)
    c.radial_glow(24, 66, 26, [rgba("#fff6b3"), rgba("#ffd042"), rgba("#1f1142"), rgba("#0c071c")])

    steel = RAMPS["steel"]
    obs = RAMPS["obsidian"]
    gold = RAMPS["gold"]
    bone = RAMPS["bone"]
    crim = RAMPS["crimson"]
    ice = RAMPS["ice"]
    volt = RAMPS["volt"]

    subj = Layer()

    # Billowing pale moonlit steam plume streaming back from smokestack
    for sx, sy, rx, ry in ((28, 22, 10, 7), (40, 17, 11, 7), (53, 15, 9, 6), (22, 32, 7, 5)):
        subj.shaded_ellipse(sx, sy, rx, ry, steel[2:])

    # Night steam locomotive cab (right) & dark cylindrical boiler (left)
    # Cab box
    subj.shaded_poly([(40, 26), (70, 26), (70, 88), (40, 88)], obs[1:])
    # Cab roof overhang with brass trim
    subj.shaded_poly([(37, 24), (71, 24), (71, 29), (37, 29)], steel[1:])
    subj.hline(38, 70, 29, gold[2])
    # Cab window opening (warm dimly lit interior)
    subj.fill_rect(44, 33, 66, 58, rgba("#1a1026"))
    subj.hline(43, 67, 59, gold[2])  # window sill

    # Boiler cylinder extending left-front
    subj.shaded_ellipse(24, 66, 15, 16, obs[1:])
    subj.shaded_poly([(24, 50), (46, 50), (46, 82), (24, 82)], obs[1:])
    # Brass boiler bands
    subj.vline(34, 50, 82, gold[2])
    subj.vline(35, 50, 82, gold[3])
    # Smokestack at front of boiler
    subj.shaded_poly([(18, 34), (28, 34), (26, 52), (20, 52)], steel[:4])
    subj.shaded_poly([(16, 32), (30, 32), (28, 36), (18, 36)], gold[1:])

    # Heavy iron cowcatcher grille & front wheels at bottom
    subj.shaded_poly([(10, 82), (38, 82), (34, 94), (12, 94)], steel[:4])
    for gx in (15, 21, 27, 33):
        subj.vline(gx, 83, 93, obs[0])
    # Locomotive iron wheel on right
    subj.shaded_ellipse(56, 86, 9, 9, steel[:4])
    subj.disc(56, 86, 4.5, obs[0])
    subj.disc(56, 86, 2.2, gold[3])

    # HUGE blazing golden headlight lamp mounted on boiler front!
    subj.shaded_ellipse(23, 66, 8.5, 8.5, gold[1:])
    subj.shaded_ellipse(22, 66, 6.0, 6.0, volt[3:])
    subj.disc(21, 65, 3.0, rgba("#ffffff"))

    # SKELETON ENGINE DRIVER leaning out of the cab window (x=42..66, y=28..58)!
    # Dark coat shoulders & red bandana scarf
    subj.shaded_poly([(43, 49), (66, 49), (66, 59), (43, 59)], steel[:3])
    subj.shaded_poly([(48, 48), (61, 48), (58, 55), (50, 55)], crim[1:])
    # Expressive skull leaning slightly left
    subj.shaded_ellipse(54, 39, 8.5, 8.5, bone[1:])
    subj.shaded_poly([(49, 44), (59, 44), (58, 50), (50, 50)], bone[1:])
    # Peaked conductor's cap with brass emblem
    subj.shaded_poly([(45, 30), (63, 30), (61, 35), (47, 35)], obs[1:4])
    subj.hline(43, 62, 35, steel[2])  # cap visor
    subj.fill_rect(52, 31, 55, 33, gold[3])
    # Hollow eye sockets with eerie glowing cyan pinpricks!
    subj.disc(50, 40, 2.3, obs[0])
    subj.disc(57, 40, 2.3, obs[0])
    subj.set(50, 40, ice[4])
    subj.set(57, 40, ice[4])
    # Nasal cavity & grinning skeletal teeth
    subj.set(53, 43, obs[0])
    for tx in (50, 52, 54, 56):
        subj.vline(tx, 46, 48, obs[0])
    # Bony hand gripping outside cab rail
    subj.shaded_ellipse(42, 54, 3.5, 3.0, bone[2:])

    c.blit(subj.outline())
    c.sparkle(21, 65, volt[4], rgba("#ffffff"), 2)
    c.sparkle(50, 40, ice[3], rgba("#ffffff"), 1)


def draw_gilt_parrot(c: Layer) -> None:
    """gilt-parrot [uncommon] again 1: clockwork parrot with gold-plated feathers, open beak."""
    bg_dungeon(c, tint="blue", seed=705)
    c.radial_glow(42, 46, 34, [rgba("#ffd042"), rgba("#278294"), rgba("#101f3d"), rgba("#081021")])

    gold = RAMPS["gold"]
    amb = EXTRA_RAMPS["amber"]
    cop = EXTRA_RAMPS["copper"]
    steel = RAMPS["steel"]
    teal = RAMPS["teal"]
    obs = RAMPS["obsidian"]

    subj = Layer()

    # Horizontal riveted brass steam-pipe perch at bottom (y=80..88)
    subj.shaded_poly([(8, 82), (71, 82), (71, 88), (8, 88)], steel[:4])
    subj.fill_rect(12, 81, 16, 89, cop[2])
    subj.fill_rect(63, 81, 67, 89, cop[2])

    # Long scalloped gold-plated tail feathers hanging down below perch
    subj.shaded_poly([(46, 72), (56, 72), (62, 95), (52, 95)], cop[1:])
    subj.shaded_poly([(40, 74), (50, 74), (53, 96), (43, 96)], gold[1:])

    # Sculpted clockwork parrot body (facing left-front, puffed proud chest)
    subj.shaded_ellipse(42, 58, 17, 21, gold)
    # Layered copper/gold wing plates on right side with rivets
    subj.shaded_poly([(40, 46), (62, 48), (64, 72), (48, 76), (38, 62)], amb[1:])
    # Overlapping gilded feather scallops on wing
    for fy in (54, 61, 68):
        subj.line(42, fy, 61, fy - 2, cop[1])
        subj.line(43, fy + 1, 60, fy - 1, gold[4])
    # Exposed clockwork brass-and-teal cogwheel window in chest/wing joint!
    subj.disc(40, 58, 7.5, obs[0])
    draw_gear(subj, 40, 58, 6.8, 4.8, 7, teal[1:], hole_r=2.2, hole_col=gold[3])

    # Ornate mechanical parrot head + sweeping gilded crest feathers!
    for p0, p1, p2 in (
        ((38, 22), (45, 11), (56, 13)),
        ((42, 24), (52, 15), (62, 20)),
        ((35, 24), (37, 13), (46, 11)),
    ):
        subj.bezier_tapered(p0, p1, p2, 3.2, 0.8, gold[2])
        subj.bezier_tapered(p0, p1, p2, 1.5, 0.4, gold[4])

    subj.shaded_ellipse(36, 32, 13, 12, gold[1:])
    # Bright mechanical emerald-teal lens eye in riveted brass ring!
    subj.shaded_ellipse(34, 30, 5.2, 5.2, cop[1:])
    subj.shaded_ellipse(34, 30, 3.2, 3.2, teal[2:])
    subj.disc(33, 29, 1.2, rgba("#ffffff"))

    # Wide OPEN curved gold-and-steel mechanical beak squawking left!
    # Sharp hooked upper mandible
    subj.shaded_poly([(26, 25), (14, 27), (9, 36), (14, 38), (27, 34)], cop[2:])
    subj.line(14, 27, 25, 25, gold[4])
    # Dark mouth interior with glowing teal reed/speaker!
    subj.poly([(14, 35), (27, 33), (28, 43), (16, 43)], obs[0])
    subj.disc(22, 38, 2.4, teal[3])
    subj.set(21, 37, rgba("#ffffff"))
    # Lower hooked mandible angled open
    subj.shaded_poly([(15, 42), (28, 40), (29, 46), (18, 47)], cop[1:])
    subj.line(16, 42, 27, 40, gold[3])

    # Mechanical brass talons gripping the pipe perch
    for tx in (32, 46):
        subj.shaded_poly([(tx - 4, 78), (tx + 4, 78), (tx + 3, 86), (tx - 3, 86)], cop[1:])
        subj.vline(tx, 79, 85, obs[0])

    # Rivets along gilded collar
    draw_rivets(subj, [(30, 44), (36, 46), (43, 46), (50, 44)], gold[4], cop[0])

    c.blit(subj.outline())
    c.sparkle(13, 34, teal[4], rgba("#ffffff"), 1)
    c.sparkle(56, 13, gold[4], rgba("#ffffff"), 1)
    c.sparkle(40, 58, teal[4], rgba("#ffffff"), 1)


def draw_ember_fox(c: Layer) -> None:
    """ember-fox [rare] x1.15 mult: red fox whose tails are flames."""
    bg_volcanic(c, seed=706)
    c.radial_glow(46, 44, 36, [rgba("#fff08a"), rgba("#e84225"), rgba("#45101b"), rgba("#14070d")])

    fire = RAMPS["fire"]
    crim = RAMPS["crimson"]
    bone = RAMPS["bone"]
    obs = RAMPS["obsidian"]
    volt = RAMPS["volt"]

    subj = Layer()

    # THREE huge sweeping BLAZING FLAME TAILS arching high behind & over the fox!
    tails = [
        ((42, 68), (68, 60), (66, 20), 9.0, 1.2),
        ((40, 64), (62, 40), (50, 12), 8.0, 1.0),
        ((44, 72), (71, 74), (69, 44), 7.5, 1.0),
    ]
    for p0, p1, p2, r0, r1 in tails:
        subj.bezier_tapered(p0, p1, p2, r0, r1, fire[1])
        subj.bezier_tapered(p0, p1, p2, r0 * 0.72, r1 * 0.7, fire[2])
        subj.bezier_tapered(p0, p1, p2, r0 * 0.45, r1 * 0.4, fire[3])
        subj.bezier_tapered(p0, p1, p2, r0 * 0.22, 0.4, fire[4])

    # Agile fox legs (dark charcoal-red socks) & sleek crimson body facing left
    subj.shaded_poly([(38, 68), (47, 68), (49, 91), (41, 91)], obs[1:4])
    subj.shaded_poly([(18, 68), (27, 68), (23, 91), (15, 91)], obs[1:4])
    subj.shaded_poly([(27, 70), (35, 70), (33, 91), (26, 91)], obs[:3])

    # Fox torso & fluffy cream-white chest ruff
    subj.shaded_ellipse(34, 64, 15, 11, crim[1:])
    subj.shaded_poly([(18, 56), (34, 56), (31, 74), (20, 72)], bone[2:])

    # Tall pointed fox ears with dark tips & bright inner tufts
    subj.shaded_poly([(17, 36), (13, 15), (27, 29)], crim[1:])
    subj.shaded_poly([(16, 24), (13, 15), (21, 22)], obs[1:3])  # dark tip
    subj.poly([(19, 32), (17, 23), (24, 30)], fire[3])

    subj.shaded_poly([(28, 32), (35, 14), (39, 34)], crim[1:])
    subj.shaded_poly([(32, 22), (35, 14), (37, 23)], obs[1:3])
    subj.poly([(31, 31), (34, 22), (36, 31)], fire[3])

    # Expressive sleek fox head & pointed snout on left
    subj.shaded_ellipse(27, 42, 12, 11, crim[1:])
    # White fox cheek fluff & slender snout
    subj.shaded_poly([(10, 44), (25, 38), (26, 48), (11, 49)], crim[2:])
    subj.shaded_poly([(14, 47), (28, 45), (34, 51), (20, 52)], bone[2:])
    # Shiny dark fox nose tip
    subj.disc(10, 45, 2.0, obs[0])
    subj.set(10, 44, rgba("#ffffff"))
    # Clever narrowed glowing golden eyes!
    subj.poly([(19, 39), (27, 41), (25, 44), (19, 43)], obs[0])
    subj.line(21, 41, 25, 42, volt[3], r=1)
    subj.set(22, 41, rgba("#ffffff"))

    c.blit(subj.outline())
    # Rising sparks & embers around flame tails
    for sx, sy in ((50, 14), (66, 22), (68, 44), (44, 24), (62, 78)):
        c.sparkle(sx, sy, fire[4], rgba("#ffffff"), 1)


def draw_tide_drummer(c: Layer) -> None:
    """tide-drummer [common] +1 red: crab beating a big drum with water splashing up in rising waves."""
    # Deep twilight sea backdrop (without competing top-left moon behind wave crest)
    c.gradient_v(4, 115, [rgba("#061021"), rgba("#0b2140"), rgba("#123963"), rgba("#081930")])
    c.radial_glow(40, 56, 34, [rgba("#75dbff"), rgba("#174e87"), rgba("#0b2140"), rgba("#061021")])

    crim = RAMPS["crimson"]
    ice = RAMPS["ice"]
    brown = RAMPS["brown"]
    bone = RAMPS["bone"]
    gold = RAMPS["gold"]
    obs = RAMPS["obsidian"]

    # Rising curling ocean waves splashing UP on both sides behind/around drum!
    waves = Layer()
    waves.bezier_tapered((16, 86), (6, 56), (14, 22), 7.5, 2.2, ice[2])
    waves.bezier_tapered((16, 84), (9, 56), (15, 24), 4.2, 1.1, ice[3])
    waves.bezier_tapered((64, 86), (74, 56), (66, 22), 7.5, 2.2, ice[2])
    waves.bezier_tapered((64, 84), (71, 56), (65, 24), 4.2, 1.1, ice[3])
    # White seafoam crests & flying spray droplets
    for fx, fy, fr in ((14, 22, 3.8), (10, 32, 2.6), (66, 22, 3.8), (70, 32, 2.6), (21, 16, 2.1), (59, 16, 2.1)):
        waves.disc(fx, fy, fr, ice[4])
    c.blit(waves.outline())

    subj = Layer()

    # Chunky steampunk CRAB drummer behind the drum (y=24..64)
    subj.shaded_ellipse(40, 46, 19, 13, crim[1:])
    subj.hline(26, 54, 48, gold[2])
    # Expressive eyestalks popping up!
    subj.stroke_tapered([(33, 36), (30, 22)], 2.2, 1.8, crim[2], steps_per_seg=6)
    subj.stroke_tapered([(47, 36), (50, 22)], 2.2, 1.8, crim[2], steps_per_seg=6)
    subj.shaded_ellipse(30, 21, 4.4, 4.4, bone[2:])
    subj.shaded_ellipse(50, 21, 4.4, 4.4, bone[2:])
    subj.disc(31, 21, 1.9, obs[0])
    subj.disc(49, 21, 1.9, obs[0])
    subj.set(30, 20, rgba("#ffffff"))
    subj.set(48, 20, rgba("#ffffff"))
    # Determined happy crab grin
    subj.poly([(33, 49), (47, 49), (45, 54), (35, 54)], obs[0])
    subj.hline(35, 45, 50, bone[4])

    # Crab legs splayed out on left/right sides
    for side in (-1, 1):
        subj.stroke_tapered([(40 + side * 16, 50), (40 + side * 26, 56), (40 + side * 28, 70)], 2.6, 1.4, crim[1], steps_per_seg=6)

    # HUGE round ship's war drum in front-bottom (x=17..63, y=56..93)
    subj.shaded_poly([(18, 64), (62, 64), (60, 90), (20, 90)], brown[:4])
    subj.shaded_ellipse(40, 89, 20, 5.5, brown[:3])
    subj.hline(19, 61, 68, gold[2])
    subj.hline(20, 60, 86, gold[2])
    for lx in (24, 34, 44, 54):
        subj.line(lx, 69, lx + 4, 85, bone[3])
        subj.line(lx + 4, 69, lx, 85, bone[2])
    # Stretched pale drumhead ellipse on top!
    subj.shaded_ellipse(40, 64, 22, 8.5, gold[1:])
    subj.shaded_ellipse(40, 64, 19, 6.5, bone[2:])
    subj.ellipse(34, 64, 5, 2.2, ice[3])
    subj.ellipse(46, 63, 4.5, 2.0, ice[3])

    # Two big crimson crab PINCER claws raised & slamming drumsticks onto the drum!
    subj.bezier_tapered((24, 44), (14, 36), (17, 45), 3.2, 4.5, crim[2])
    subj.shaded_ellipse(17, 45, 8.0, 6.2, crim[1:], angle_deg=-20)
    subj.poly([(19, 44), (25, 41), (24, 47)], obs[0])  # pincer notch
    subj.line(21, 47, 34, 63, brown[3], r=1)
    subj.disc(34, 63, 2.5, bone[4])

    subj.bezier_tapered((56, 44), (66, 36), (63, 45), 3.2, 4.5, crim[2])
    subj.shaded_ellipse(63, 45, 8.0, 6.2, crim[1:], angle_deg=20)
    subj.poly([(61, 44), (55, 41), (56, 47)], obs[0])  # pincer notch
    subj.line(59, 47, 46, 62, brown[3], r=1)
    subj.disc(46, 62, 2.5, bone[4])

    c.blit(subj.outline())
    c.sparkle(34, 63, ice[4], rgba("#ffffff"), 1)
    c.sparkle(46, 62, ice[4], rgba("#ffffff"), 1)
    c.sparkle(14, 22, ice[4], rgba("#ffffff"), 1)
    c.sparkle(66, 22, ice[4], rgba("#ffffff"), 1)


def draw_moss_giant(c: Layer) -> None:
    """moss-giant [common] +2 red: mossy stone giant with green glowing eyes and mushrooms."""
    bg_venom_cavern(c, seed=708)
    c.radial_glow(40, 46, 34, [rgba("#7ce846"), rgba("#125944"), rgba("#0c291b"), rgba("#06140e")])

    stone = EXTRA_RAMPS["stone"]
    ash = EXTRA_RAMPS["ash"]
    emer = RAMPS["emerald"]
    venom = RAMPS["venom"]
    crim = RAMPS["crimson"]
    bone = RAMPS["bone"]
    obs = RAMPS["obsidian"]

    subj = Layer()

    # Massive craggy stone giant shoulders, arms & torso filling x=10..70, y=22..94
    torso = [
        (14, 94), (10, 54), (20, 34), (60, 34), (70, 54), (66, 94),
    ]
    subj.shaded_poly(torso, stone[:4])
    # Heavy stone forearm/fist blocks
    subj.shaded_poly([(9, 64), (23, 60), (24, 92), (10, 92)], stone[1:])
    subj.shaded_poly([(57, 60), (71, 64), (70, 92), (56, 92)], stone[:4])

    # Deep craggy stone head set into shoulders
    head = [(26, 24), (54, 24), (57, 48), (48, 56), (32, 56), (23, 48)]
    subj.shaded_poly(head, stone[1:])
    # Stone cracks across chest & brow
    subj.line(30, 62, 42, 74, obs[0])
    subj.line(42, 74, 38, 86, obs[0])
    subj.line(42, 74, 52, 70, obs[0])
    # Faint glowing green moss/rune energy inside chest crack
    subj.line(34, 66, 42, 74, venom[3])
    subj.disc(42, 74, 2.5, venom[4])

    # Thick lush MOSS blankets draped over crown, shoulders, and chest!
    moss_blobs = [
        (40, 25, 15, 5.5),
        (21, 38, 12, 7.0),
        (59, 39, 12, 7.0),
        (28, 60, 9, 4.5),
        (53, 66, 8, 4.5),
    ]
    for mx, my, rx, ry in moss_blobs:
        subj.shaded_ellipse(mx, my, rx, ry, emer[1:])
    # Hanging moss tendrils
    for tx, ty0, ty1 in ((15, 42, 56), (24, 42, 52), (56, 44, 54), (65, 42, 58)):
        subj.stroke_tapered([(tx, ty0), (tx, ty1)], 2.0, 0.7, venom[2], steps_per_seg=6)

    # Recessed dark eye sockets + BIGGER intense GLOWING NEON-GREEN EYES!
    subj.poly([(26, 35), (38, 38), (37, 45), (27, 44)], obs[0])
    subj.poly([(54, 35), (42, 38), (43, 45), (53, 44)], obs[0])
    subj.shaded_ellipse(32, 41, 4.0, 3.0, venom[2:])
    subj.shaded_ellipse(48, 41, 4.0, 3.0, venom[2:])
    subj.disc(32, 40, 1.6, rgba("#ffffff"))
    subj.disc(48, 40, 1.6, rgba("#ffffff"))
    # Craggy stone bevel crevices on arms & chest
    subj.line(22, 60, 23, 91, obs[0])
    subj.line(58, 60, 57, 91, obs[0])
    subj.line(24, 61, 24, 86, stone[4])
    # Carved stoic stone jaw line
    subj.hline(34, 46, 51, obs[0])

    # Cluster of colorful red-capped spotted MUSHROOMS sprouting on shoulders & head!
    mushrooms = [
        (19, 28, 7.5, 4.5, 36),  # big mushroom on left shoulder
        (58, 28, 6.0, 3.8, 36),  # medium mushroom on right shoulder
        (46, 17, 5.0, 3.2, 24),  # small crown mushroom
    ]
    for mx, my, rx, ry, stem_y1 in mushrooms:
        subj.shaded_poly([(mx - 2, my + 2), (mx + 2, my + 2), (mx + 2.5, stem_y1), (mx - 2.5, stem_y1)], bone[1:])
        subj.shaded_ellipse(mx, my, rx, ry, crim[1:])
        # Cute white spots on mushroom cap
        subj.disc(mx - rx * 0.4, my - 0.5, 1.1, bone[4])
        subj.disc(mx + rx * 0.35, my - 1.0, 1.0, bone[4])
        subj.set(int(mx), int(my - ry * 0.4), bone[4])

    c.blit(subj.outline())
    c.sparkle(32, 40, venom[4], rgba("#ffffff"), 1)
    c.sparkle(46, 40, venom[4], rgba("#ffffff"), 1)
    c.sparkle(42, 74, venom[4], rgba("#ffffff"), 1)


def draw_storm_cat(c: Layer) -> None:
    """storm-cat [uncommon] +4 blue: yellow cat with raised electric fur, lightning tail."""
    bg_storm(c, seed=709)
    c.radial_glow(40, 50, 34, [rgba("#ffe033"), rgba("#7733b8"), rgba("#191e42"), rgba("#0d0f24")])

    volt = RAMPS["volt"]
    gold = RAMPS["gold"]
    ice = RAMPS["ice"]
    cop = EXTRA_RAMPS["copper"]
    obs = RAMPS["obsidian"]

    subj = Layer()

    # Tall S-curved jagged LIGHTNING TAIL rising high on the right!
    tail = [(48, 72), (65, 62), (57, 48), (69, 34), (60, 16)]
    subj.stroke_tapered(tail, 4.2, 1.0, volt[2], steps_per_seg=10)
    subj.stroke_tapered(tail, 2.2, 0.5, volt[4], steps_per_seg=10)

    # Front-facing crouched/arched feline body (distinct from spark-hound's side profile!)
    subj.shaded_ellipse(37, 68, 16, 15, volt)
    # Bristling static-charged spiky fur tufts radiating from shoulders & back!
    tufts = [
        [(22, 62), (10, 56), (22, 70)],
        [(20, 50), (11, 44), (24, 56)],
        [(50, 56), (60, 50), (52, 66)],
        [(30, 52), (38, 42), (46, 52)],
    ]
    for sp in tufts:
        subj.shaded_poly(sp, volt[1:])
        subj.line(int(sp[0][0]), int(sp[0][1]), int(sp[1][0]), int(sp[1][1]), volt[4])

    # Front paws planted together at bottom
    subj.shaded_poly([(24, 72), (34, 72), (33, 91), (24, 91)], volt[1:])
    subj.shaded_poly([(40, 72), (50, 72), (50, 91), (41, 91)], volt[1:])
    subj.shaded_ellipse(28, 90, 5.2, 3.5, volt[2:])
    subj.shaded_ellipse(45, 90, 5.2, 3.5, volt[2:])

    # Copper collar & tiny lightning bell tag
    subj.hline(26, 48, 56, cop[2])
    subj.hline(26, 48, 57, cop[3])
    subj.disc(37, 59, 2.8, ice[3])
    subj.set(36, 58, rgba("#ffffff"))

    # Big expressive round CAT HEAD facing forward (x=20..54, y=24..56)
    # Pointed cat ears with dark tips
    subj.shaded_poly([(20, 34), (16, 15), (32, 26)], volt[1:])
    subj.shaded_poly([(18, 22), (16, 15), (23, 20)], obs[1:3])
    subj.shaded_poly([(54, 34), (58, 15), (42, 26)], volt[1:])
    subj.shaded_poly([(56, 22), (58, 15), (51, 20)], obs[1:3])

    subj.shaded_ellipse(37, 40, 15, 13, volt[1:])
    # Cheek fur spikes
    subj.shaded_poly([(22, 40), (13, 39), (23, 47)], volt[2:])
    subj.shaded_poly([(52, 40), (61, 39), (51, 47)], volt[2:])

    # Big glowing cyan cat eyes with vertical dark slit pupils!
    subj.shaded_ellipse(30, 39, 4.5, 4.0, ice[2:])
    subj.shaded_ellipse(44, 39, 4.5, 4.0, ice[2:])
    subj.vline(30, 37, 41, obs[0])
    subj.vline(44, 37, 41, obs[0])
    subj.set(28, 37, rgba("#ffffff"))
    subj.set(42, 37, rgba("#ffffff"))

    # Cute triangular cat nose & 'w' mouth
    subj.poly([(35, 44), (39, 44), (37, 46)], cop[2])
    subj.line(37, 46, 34, 48, obs[0])
    subj.line(37, 46, 40, 48, obs[0])

    # Crackling jagged electric whiskers!
    subj.line(22, 44, 11, 46, ice[4])
    subj.line(23, 47, 13, 52, ice[3])
    subj.line(52, 44, 63, 46, ice[4])
    subj.line(51, 47, 61, 52, ice[3])

    c.blit(subj.outline())
    for sx, sy in ((15, 28), (62, 18), (68, 42), (14, 74), (58, 82)):
        c.sparkle(sx, sy, ice[4], rgba("#ffffff"), 1)


def draw_lucky_seven(c: Layer) -> None:
    """lucky-seven [uncommon] +7 red: brass one-armed slot machine creature with face, sevens on reels."""
    bg_dungeon(c, tint="crimson", seed=710)
    c.radial_glow(40, 50, 34, [rgba("#ffd042"), rgba("#b81d38"), rgba("#2e0f1a"), rgba("#17080e")])

    gold = RAMPS["gold"]
    cop = EXTRA_RAMPS["copper"]
    crim = RAMPS["crimson"]
    steel = RAMPS["steel"]
    bone = RAMPS["bone"]
    volt = RAMPS["volt"]
    obs = RAMPS["obsidian"]

    subj = Layer()

    # Stubby brass feet at bottom
    subj.shaded_ellipse(24, 91, 6, 3.5, cop[1:])
    subj.shaded_ellipse(54, 91, 6, 3.5, cop[1:])

    # Main brass slot machine chassis (x=14..62, y=24..90)
    subj.shaded_poly([(16, 26), (60, 26), (62, 88), (14, 88)], gold)
    # Rounded brass dome crown + glowing red jackpot siren bulb on top!
    subj.shaded_ellipse(38, 26, 20, 7, gold[1:])
    subj.shaded_ellipse(38, 17, 6.5, 6.5, crim[2:])
    subj.disc(36, 15, 2.0, rgba("#ffffff"))
    draw_rivets(subj, [(18, 30), (57, 30), (17, 84), (58, 84)], gold[4], cop[0])

    # Mischievous brass-rimmed creature EYES above the reels!
    subj.shaded_ellipse(28, 34, 5.0, 4.2, bone[2:])
    subj.shaded_ellipse(48, 34, 5.0, 4.2, bone[2:])
    subj.disc(29, 34, 2.0, obs[0])
    subj.disc(47, 34, 2.0, obs[0])
    subj.set(27, 33, rgba("#ffffff"))
    subj.set(46, 33, rgba("#ffffff"))
    # Cheeky slanted brass eyebrows
    subj.line(23, 29, 33, 31, cop[0], r=1)
    subj.line(53, 29, 43, 31, cop[0], r=1)

    # Wide 3-REEL WINDOW (x=18..58, y=42..64) showing 7 - 7 - 7!
    subj.fill_rect(17, 41, 59, 65, obs[0])
    for rx0 in (19, 33, 47):
        # Cream backlit reel drum
        subj.fill_rect(rx0, 43, rx0 + 10, 63, bone[4])
        subj.hline(rx0, rx0 + 10, 43, bone[2])
        subj.hline(rx0, rx0 + 10, 63, bone[2])
        # Crisp bold crimson '7' on each reel!
        subj.fill_rect(rx0 + 2, 46, rx0 + 8, 48, crim[2])
        subj.line(rx0 + 8, 48, rx0 + 4, 60, crim[2], r=1)
        subj.line(rx0 + 7, 47, rx0 + 3, 59, crim[3])

    # Grinning coin-tray MOUTH below reels overflowing with gold coins!
    subj.shaded_poly([(20, 70), (56, 70), (54, 83), (22, 83)], obs[:2])
    # Mechanical grin teeth along top of mouth
    for tx in (24, 30, 36, 42, 48):
        subj.fill_rect(tx, 70, tx + 3, 73, bone[4])
    # Overflowing coins in bottom tray
    for cx, cy in ((28, 81), (36, 80), (44, 81), (50, 82), (32, 84), (41, 84)):
        subj.shaded_ellipse(cx, cy, 4.2, 2.4, volt[2:])
        subj.hline(cx - 2, cx + 1, cy - 1, volt[4])

    # Classic ONE-ARMED LEVER on right side (x=61..71, y=32..66)
    subj.shaded_poly([(61, 58), (66, 58), (66, 67), (61, 67)], cop[1:])
    subj.line(65, 62, 68, 38, steel[3], r=1)
    subj.line(64, 62, 67, 38, steel[4])
    subj.shaded_ellipse(68, 34, 4.8, 4.8, crim[2:])
    subj.set(66, 32, rgba("#ffffff"))

    c.blit(subj.outline())
    c.sparkle(38, 17, crim[4], rgba("#ffffff"), 1)
    c.sparkle(68, 34, crim[4], rgba("#ffffff"), 1)
    c.sparkle(38, 80, volt[4], rgba("#ffffff"), 1)


def draw_mirror_cog(c: Layer) -> None:
    """mirror-cog [legendary] x2 mult: ornate gold cog whose centre is a mirror, masked face reflected, light beams."""
    bg_void(c, seed=711)
    # Bold radiant golden light beams radiating from behind the cog!
    beams = Layer()
    for p1, p2 in (
        ((6, 10), (26, 10)),
        ((54, 10), (74, 10)),
        ((74, 30), (74, 52)),
        ((6, 48), (6, 70)),
        ((16, 94), (34, 94)),
        ((48, 94), (66, 94)),
    ):
        beams.poly([(40, 52), p1, p2], rgba("#5c4618"))
    c.blit(beams)
    c.radial_glow(40, 52, 36, [rgba("#fff6b3"), rgba("#cf8e1d"), rgba("#2a1654"), rgba("#0c071c")])

    gold = RAMPS["gold"]
    amb = EXTRA_RAMPS["amber"]
    ice = RAMPS["ice"]
    steel = RAMPS["steel"]
    bone = RAMPS["bone"]
    purp = RAMPS["purple"]
    obs = RAMPS["obsidian"]

    subj = Layer()

    # Large ornate 8-tooth gilded gold COG filling x=9..71, y=19..85
    draw_gear(subj, 40, 52, 31.5, 24.0, 8, gold, angle_off=22.5)
    # Recessed filigree ring & bright jewel rivets around mirror bezel
    subj.shaded_ellipse(40, 52, 21.5, 21.5, amb[:4])
    for deg in range(0, 360, 45):
        a = math.radians(deg)
        rx = int(40 + 20.5 * math.cos(a))
        ry = int(52 + 20.5 * math.sin(a))
        subj.disc(rx, ry, 1.5, gold[4])

    # Deep dark-rimmed polished silver-cyan MIRROR center (radius 17.5)
    subj.disc(40, 52, 18.0, obs[0])
    subj.shaded_ellipse(40, 52, 17.0, 17.0, [ice[0], ice[1], ice[2], ice[3], ice[4]])
    # Diagonal bright mirror sheen behind mask
    subj.line(26, 46, 46, 35, ice[4])
    subj.line(28, 50, 50, 38, rgba("#ffffff"))

    # High-contrast enigmatic MASKED FACE reflected inside the mirror!
    # Dark shadow backing behind mask so it pops cleanly at 60px
    subj.ellipse(40, 53, 12.0, 14.5, obs[0])
    mask_pts = [
        (30, 44), (40, 39), (50, 44),
        (51, 56), (45, 65), (40, 67), (35, 65), (29, 56),
    ]
    subj.shaded_poly(mask_pts, bone[2:])
    # Ornate deep-purple & gold masquerade brow crest
    subj.shaded_poly([(30, 45), (40, 40), (50, 45), (46, 51), (40, 47), (34, 51)], purp[1:])
    subj.disc(40, 43, 2.2, gold[4])
    # Piercing dark eye slits with glowing golden pupils!
    subj.poly([(31, 49), (38, 52), (37, 56), (31, 54)], obs[0])
    subj.poly([(49, 49), (42, 52), (43, 56), (49, 54)], obs[0])
    subj.disc(35, 52, 1.4, gold[4])
    subj.disc(45, 52, 1.4, gold[4])
    subj.set(34, 51, rgba("#ffffff"))
    subj.set(44, 51, rgba("#ffffff"))
    # Crisp enigmatic mask smile
    subj.line(36, 61, 44, 61, obs[0])

    c.blit(subj.outline())
    c.sparkle(28, 38, rgba("#ffffff"), rgba("#ffffff"), 2)
    c.sparkle(56, 28, gold[4], rgba("#ffffff"), 1)
    c.sparkle(15, 62, gold[4], rgba("#ffffff"), 1)
    c.sparkle(60, 74, ice[4], rgba("#ffffff"), 1)


def draw_maestro(c: Layer) -> None:
    """maestro [rare] +1 red: conductor in tailcoat with steam-organ-pipe crown, baton raised, steam notes."""
    bg_dungeon(c, tint="crimson", seed=712)
    c.radial_glow(40, 44, 34, [rgba("#75dbff"), rgba("#b81d38"), rgba("#2e0f1a"), rgba("#17080e")])

    obs = RAMPS["obsidian"]
    crim = RAMPS["crimson"]
    gold = RAMPS["gold"]
    cop = EXTRA_RAMPS["copper"]
    bone = RAMPS["bone"]
    ice = RAMPS["ice"]
    steel = RAMPS["steel"]

    subj = Layer()

    # Dramatic dark conductor TAILCOAT torso & velvet crimson lapels (y=52..94)
    subj.shaded_poly([(18, 94), (22, 56), (58, 56), (62, 94)], obs[1:])
    # White dress shirt V & crisp crimson bow tie
    subj.shaded_poly([(32, 56), (48, 56), (40, 76)], bone[2:])
    subj.poly([(34, 57), (40, 60), (34, 63)], crim[2])
    subj.poly([(46, 57), (40, 60), (46, 63)], crim[2])
    subj.disc(40, 60, 1.5, gold[3])
    # Velvet lapels & gold brass buttons
    subj.shaded_poly([(24, 56), (32, 56), (37, 74), (26, 70)], crim[1:])
    subj.shaded_poly([(56, 56), (48, 56), (43, 74), (54, 70)], crim[1:])
    for by in (76, 83):
        subj.disc(34, by, 1.4, gold[3])
        subj.disc(46, by, 1.4, gold[3])

    # Raised right arm holding gleaming conductor's BATON (left side of card, x=10..26, y=26..64)
    subj.shaded_poly([(14, 56), (25, 56), (22, 68), (12, 66)], obs[1:])
    subj.shaded_ellipse(16, 52, 4.0, 3.8, bone[2:])  # white-gloved hand
    subj.line(16, 50, 11, 24, bone[4], r=0)
    subj.line(17, 50, 12, 24, gold[3], r=0)

    # Left hand poised dramatically on right side
    subj.shaded_poly([(55, 58), (66, 54), (68, 64), (56, 68)], obs[1:])
    subj.shaded_ellipse(65, 56, 4.0, 3.5, bone[2:])

    # Expressive theatrical conductor head
    subj.shaded_ellipse(40, 44, 10, 11, bone[1:])
    # Sharp expressive eyebrows & bright eyes
    subj.line(33, 39, 38, 41, obs[0])
    subj.line(47, 39, 42, 41, obs[0])
    subj.fill_rect(34, 42, 37, 44, obs[0])
    subj.fill_rect(43, 42, 46, 44, obs[0])
    subj.set(35, 42, rgba("#ffffff"))
    subj.set(44, 42, rgba("#ffffff"))
    # Handlebar conductor mustache!
    subj.bezier_tapered((40, 48), (34, 50), (30, 47), 1.8, 0.8, obs[1])
    subj.bezier_tapered((40, 48), (46, 50), (50, 47), 1.8, 0.8, obs[1])

    # Magnificent STEAM-ORGAN-PIPE CROWN atop his head (5 graduated brass pipes)!
    subj.shaded_poly([(28, 32), (52, 32), (51, 36), (29, 36)], cop[1:])  # crown base band
    pipes = [
        (30, 20, 33, 33),
        (34, 15, 37, 33),
        (38, 12, 42, 33),
        (43, 15, 46, 33),
        (47, 20, 50, 33),
    ]
    for px0, py0, px1, py1 in pipes:
        subj.shaded_poly([(px0, py0), (px1, py0), (px1, py1), (px0, py1)], gold[1:])
        subj.hline(px0, px1, py0, gold[4])
        # Tiny steam puff from pipe top!
        subj.disc((px0 + px1) / 2, py0 - 2, 1.8, ice[3])

    # Floating glowing STEAM MUSICAL NOTES swirling around baton & crown!
    # Left eighth note near baton
    subj.disc(19, 34, 2.5, ice[3])
    subj.vline(21, 24, 34, ice[4])
    subj.line(21, 24, 26, 26, ice[4])
    # Right beamed pair of notes
    subj.disc(58, 34, 2.3, ice[3])
    subj.disc(66, 31, 2.3, ice[3])
    subj.vline(60, 24, 34, ice[4])
    subj.vline(68, 21, 31, ice[4])
    subj.line(60, 24, 68, 21, ice[4], r=1)

    c.blit(subj.outline())
    c.sparkle(11, 23, gold[4], rgba("#ffffff"), 2)
    c.sparkle(60, 24, ice[4], rgba("#ffffff"), 1)


def draw_ringleader(c: Layer) -> None:
    """ringleader [rare] x1.25 mult: burly bulldog gang boss with flat cap, small gears/minions behind."""
    bg_dungeon(c, tint="steel", seed=713)
    c.radial_glow(40, 48, 34, [rgba("#ffa02e"), rgba("#536780"), rgba("#1a2230"), rgba("#0e131c")])

    brown = RAMPS["brown"]
    bone = RAMPS["bone"]
    ash = EXTRA_RAMPS["ash"]
    steel = RAMPS["steel"]
    gold = RAMPS["gold"]
    cop = EXTRA_RAMPS["copper"]
    obs = RAMPS["obsidian"]
    fire = RAMPS["fire"]

    # Two small grumpy clockwork gear-minion lackeys peeking from behind both shoulders!
    minions = Layer()
    for mx, my in ((17, 58), (63, 58)):
        draw_gear(minions, mx, my, 10.0, 7.2, 8, gold[1:])
        minions.shaded_poly([(mx - 6, my - 7), (mx + 6, my - 7), (mx + 5, my - 3), (mx - 5, my - 3)], ash[1:4])
        minions.fill_rect(mx - 4, my - 2, mx - 1, my + 1, obs[0])
        minions.fill_rect(mx + 1, my - 2, mx + 4, my + 1, obs[0])
        minions.set(mx - 2, my - 1, fire[4])
        minions.set(mx + 2, my - 1, fire[4])
        minions.hline(mx - 3, mx + 3, my + 3, obs[0])
    c.blit(minions.outline())

    subj = Layer()

    # Burly broad-shouldered bulldog boss in leather gang vest + brass pocket chain
    subj.shaded_poly([(15, 93), (18, 60), (62, 60), (65, 93)], obs[1:])
    # White undershirt V & heavy spiked brass dog collar
    subj.shaded_poly([(32, 64), (48, 64), (44, 80), (36, 80)], bone[2:])
    subj.shaded_poly([(24, 58), (56, 58), (54, 65), (26, 65)], cop[1:])
    for sx in (28, 36, 44, 52):
        subj.disc(sx, 61, 1.8, gold[4])
    # Brass pocket watch chain across vest
    subj.bezier_tapered((24, 76), (34, 84), (44, 78), 1.2, 1.2, gold[3])

    # Massive chunky bulldog head & heavy drooping jowls (x=20..60, y=22..60)
    subj.shaded_ellipse(40, 42, 18, 16, brown[1:])
    # Folded bulldog ears
    subj.shaded_poly([(20, 32), (16, 42), (24, 44)], brown[:3])
    subj.shaded_poly([(60, 32), (64, 42), (56, 44)], brown[:3])
    # Big pale tan muzzle & drooping jowls
    subj.shaded_ellipse(31, 51, 9, 7, bone[1:4])
    subj.shaded_ellipse(49, 51, 9, 7, bone[1:4])
    subj.shaded_ellipse(40, 48, 12, 8, bone[1:])
    # Broad dark snub nose
    subj.shaded_ellipse(40, 44, 5.0, 3.2, obs[:3])
    subj.set(38, 43, steel[3])

    # Scowling tough-guy eyes under heavy brow
    subj.poly([(26, 34), (36, 37), (35, 41), (26, 39)], obs[0])
    subj.poly([(54, 34), (44, 37), (45, 41), (54, 39)], obs[0])
    subj.disc(31, 38, 1.8, fire[3])
    subj.disc(49, 38, 1.8, fire[3])
    subj.set(30, 37, rgba("#ffffff"))
    subj.set(48, 37, rgba("#ffffff"))

    # Underbite scowl with two stubby white lower fangs sticking UP!
    subj.hline(30, 50, 53, obs[0])
    subj.poly([(31, 53), (35, 53), (33, 47)], bone[4])
    subj.poly([(45, 53), (49, 53), (47, 47)], bone[4])

    # Iconic tilted tweed FLAT CAP pulled low over brow!
    subj.shaded_poly([(18, 28), (34, 16), (56, 18), (62, 29), (42, 32), (18, 30)], ash[1:])
    subj.shaded_poly([(16, 29), (46, 29), (44, 34), (17, 33)], steel[:3])  # dark cap peak
    subj.disc(40, 17, 2.0, gold[3])  # brass cap button

    c.blit(subj.outline())
    c.sparkle(36, 61, gold[4], rgba("#ffffff"), 1)
    c.sparkle(15, 57, fire[4], rgba("#ffffff"), 1)
    c.sparkle(65, 57, fire[4], rgba("#ffffff"), 1)


def draw_scrap_shark(c: Layer) -> None:
    """scrap-shark [uncommon] +3 red: shark built of riveted scrap plates chewing a gear."""
    # Deep industrial sea backdrop without competing top-left moon behind jaws
    c.gradient_v(4, 115, [rgba("#061224"), rgba("#0b2240"), rgba("#123961"), rgba("#08182e")])
    c.radial_glow(28, 62, 34, [rgba("#ff912b"), rgba("#164673"), rgba("#0b2240"), rgba("#061224")])
    # Subtle underwater bubbles in upper-right
    for bx, by in ((62, 16), (66, 23), (58, 20), (14, 22)):
        c.disc(bx, by, 1.3, rgba("#59c7d4"))
        c.set(bx - 1, by - 1, rgba("#ebfcff"))

    steel = RAMPS["steel"]
    ash = EXTRA_RAMPS["ash"]
    cop = EXTRA_RAMPS["copper"]
    gold = RAMPS["gold"]
    fire = RAMPS["fire"]
    obs = RAMPS["obsidian"]

    subj = Layer()

    # Sweeping metallic shark tail & dorsal fin arching from upper-right to bottom-left!
    # Tail fin (upper right)
    subj.shaded_poly([(56, 44), (71, 24), (66, 46), (71, 56), (54, 52)], steel[:4])
    # Tall riveted dorsal fin (top center)
    subj.shaded_poly([(34, 38), (44, 14), (54, 36)], steel[1:])
    subj.line(43, 18, 46, 34, obs[0])  # scrap seam on dorsal fin

    # Chunky curving riveted shark body
    body_pts = [
        (14, 48), (32, 32), (56, 36), (62, 52),
        (54, 72), (38, 82), (20, 76),
    ]
    subj.shaded_poly(body_pts, steel)
    # Welded scrap-copper & ash patch plates across hull!
    subj.shaded_poly([(38, 38), (54, 40), (52, 54), (36, 52)], cop[1:])
    subj.shaded_poly([(40, 56), (55, 58), (50, 70), (38, 66)], ash[1:])
    # Pectoral metal fin jutting out at bottom-right
    subj.shaded_poly([(44, 68), (64, 78), (54, 86), (38, 76)], steel[1:])

    # Glowing orange mechanical gill vents
    for gx in (37, 41, 45):
        subj.line(gx, 46, gx - 2, 54, fire[3])
        subj.set(gx, 48, fire[4])

    # Rivets along scrap plate seams
    draw_rivets(subj, [(38, 40), (51, 42), (38, 50), (50, 52), (46, 28), (28, 39)], steel[4], obs[0])

    # Fierce hinged metal shark snout & wide-open jaws on left!
    subj.shaded_poly([(10, 46), (32, 34), (36, 52), (12, 56)], steel[1:])
    # Lower jaw hinged wide open
    subj.shaded_poly([(13, 72), (36, 66), (38, 78), (18, 82)], steel[:4])
    # Dark interior maw
    subj.poly([(14, 54), (35, 52), (36, 68), (16, 72)], obs[0])

    # Glowing fierce red-orange sensor eye!
    subj.disc(25, 45, 3.2, obs[0])
    subj.disc(25, 45, 2.0, fire[3])
    subj.set(24, 44, rgba("#ffffff"))

    # Large gleaming BRASS GEAR being fiercely chewed between the shark's jaws!
    draw_gear(subj, 20, 64, 11.5, 8.2, 8, gold[1:], hole_r=3.2, hole_col=obs[0], angle_off=15)

    # Jagged triangular steel saw-teeth clamping down onto the brass gear!
    for tx in (14, 20, 26, 31):
        subj.poly([(tx - 2, 54), (tx + 2, 54), (tx, 60)], steel[4])
        subj.poly([(tx - 2, 71), (tx + 2, 71), (tx, 66)], steel[3])

    c.blit(subj.outline())
    # Crunch sparks flying off the chewed gear!
    c.sparkle(14, 60, fire[4], rgba("#ffffff"), 2)
    c.sparkle(27, 68, fire[3], rgba("#ffffff"), 1)
    c.sparkle(10, 72, gold[4], rgba("#ffffff"), 1)


def draw_perpetual_engine(c: Layer) -> None:
    """perpetual-engine [rare] +x0.1 mult: perpetual-motion wheel machine, glowing blue core, weights around rim."""
    bg_dungeon(c, tint="blue", seed=715)
    c.radial_glow(40, 48, 36, [rgba("#75dbff"), rgba("#2d93d6"), rgba("#101f3d"), rgba("#081021")])

    gold = RAMPS["gold"]
    cop = EXTRA_RAMPS["copper"]
    steel = RAMPS["steel"]
    ice = RAMPS["ice"]
    obs = RAMPS["obsidian"]

    subj = Layer()

    # Sturdy riveted iron A-frame machine stand at bottom (y=54..93)
    subj.shaded_poly([(18, 92), (34, 52), (46, 52), (62, 92), (52, 92), (40, 62), (28, 92)], steel[:4])
    subj.shaded_poly([(14, 88), (66, 88), (68, 94), (12, 94)], steel[1:])
    draw_rivets(subj, [(18, 90), (30, 90), (50, 90), (62, 90)], steel[4], obs[0])

    # Outer brass perpetual-motion wheel rim (center 40, 48, radius 24)
    cx, cy = 40, 48
    for y in range(20, 77):
        for x in range(12, 69):
            d = math.hypot(x - cx, y - cy)
            if 19.0 <= d <= 24.5:
                t = 0.55 - 0.35 * ((x - cx) / 24.5) - 0.35 * ((y - cy) / 24.5)
                idx = min(4, max(0, int(t * 5)))
                subj.set(x, y, gold[idx])

    # 6 curved brass spokes connecting hub to rim
    for i in range(6):
        a = math.radians(i * 60 + 15)
        x1 = cx + 20 * math.cos(a)
        y1 = cy + 20 * math.sin(a)
        subj.line(cx, cy, int(x1), int(y1), cop[2], r=1)
        subj.line(cx, cy, int(x1), int(y1), gold[3])

    # 6 articulated pendulum WEIGHTS swinging around the outer rim!
    for i in range(6):
        a = math.radians(i * 60 - 15)
        ax = cx + 23.5 * math.cos(a)
        ay = cy + 23.5 * math.sin(a)
        # Pivot hinge + swinging arm angled clockwise for motion!
        a_arm = a + math.radians(38)
        wx = ax + 7.0 * math.cos(a_arm)
        wy = ay + 7.0 * math.sin(a_arm)
        subj.line(int(ax), int(ay), int(wx), int(wy), steel[3], r=1)
        subj.shaded_ellipse(wx, wy, 4.2, 4.2, steel[1:])
        subj.disc(ax, ay, 1.8, gold[4])

    # Central brass containment ring + brilliant GLOWING BLUE-CYAN CORE!
    subj.shaded_ellipse(cx, cy, 12.5, 12.5, cop[1:])
    subj.shaded_ellipse(cx, cy, 9.5, 9.5, ice[1:])
    subj.shaded_ellipse(cx, cy, 6.2, 6.2, ice[2:])
    subj.disc(cx, cy, 3.2, rgba("#ffffff"))

    # Orbiting cyan motion-energy arcs around the wheel
    for deg_start in (20, 140, 260):
        pts = []
        for d in range(deg_start, deg_start + 45, 9):
            a = math.radians(d)
            pts.append((cx + 28.5 * math.cos(a), cy + 28.5 * math.sin(a)))
        subj.stroke_tapered(pts, 1.4, 0.5, ice[3], steps_per_seg=4)

    c.blit(subj.outline())
    c.sparkle(cx, cy, ice[4], rgba("#ffffff"), 2)
    c.sparkle(16, 30, ice[4], rgba("#ffffff"), 1)
    c.sparkle(64, 62, ice[4], rgba("#ffffff"), 1)


def draw_venom_brewer(c: Layer) -> None:
    """venom-brewer [uncommon] +2 red: hooded lizard/newt brewer stirring a bubbling green cauldron."""
    bg_venom_cavern(c, seed=716)
    c.radial_glow(40, 60, 36, [rgba("#7ce846"), rgba("#2da843"), rgba("#0c291b"), rgba("#06140e")])

    purp = RAMPS["purple"]
    obs = RAMPS["obsidian"]
    steel = RAMPS["steel"]
    emer = RAMPS["emerald"]
    venom = RAMPS["venom"]
    volt = RAMPS["volt"]
    brown = RAMPS["brown"]

    subj = Layer()

    # Hooded lizard/newt alchemist behind cauldron (y=12..64)
    # Organic draped ragged dark-purple hood with curved drooping tip & cowl folds
    subj.shaded_poly([(17, 66), (19, 36), (29, 18), (44, 13), (54, 20), (61, 36), (63, 66)], purp[:4])
    subj.bezier_tapered((44, 15), (56, 14), (62, 24), 4.5, 1.2, purp[1])  # drooping hood tail
    subj.shaded_ellipse(40, 42, 15, 13, obs[:2])  # deep rounded hood opening

    # Expressive reptilian LIZARD/NEWT head & broad snout peeking out!
    subj.shaded_ellipse(40, 40, 12, 9.5, emer[1:])
    subj.shaded_poly([(30, 41), (50, 41), (47, 52), (33, 52)], emer[2:])
    # Scaly brow ridges & big glowing amber-yellow slit eyes!
    subj.shaded_ellipse(33, 38, 4.2, 3.6, volt[2:])
    subj.shaded_ellipse(47, 38, 4.2, 3.6, volt[2:])
    subj.vline(33, 36, 40, obs[0])
    subj.vline(47, 36, 40, obs[0])
    subj.set(32, 37, rgba("#ffffff"))
    subj.set(46, 37, rgba("#ffffff"))
    # Nostrils & wicked reptilian grin
    subj.set(37, 45, obs[0])
    subj.set(43, 45, obs[0])
    subj.line(34, 49, 46, 48, obs[0])

    # Chunky pot-bellied riveted cast-iron CAULDRON filling bottom (x=14..66, y=56..94)!
    subj.shaded_ellipse(40, 77, 25, 17, obs[1:])
    subj.shaded_ellipse(40, 61, 22, 7.2, steel[:4])
    subj.shaded_ellipse(40, 61, 18, 5.0, venom[2:])
    # Cauldron side ring handles & rivets
    subj.disc(14, 74, 3.5, steel[2])
    subj.disc(14, 74, 1.5, obs[0])
    subj.disc(66, 74, 3.5, steel[2])
    subj.disc(66, 74, 1.5, obs[0])
    draw_rivets(subj, [(24, 70), (34, 72), (46, 72), (56, 70)], steel[4], obs[0])
    # Stubby iron cauldron feet
    subj.shaded_poly([(20, 88), (27, 88), (25, 94), (19, 94)], obs[1:3])
    subj.shaded_poly([(53, 88), (60, 88), (61, 94), (55, 94)], obs[1:3])

    # Long crooked wooden stirring LADLE dipping right into the bubbling cauldron!
    subj.line(21, 46, 45, 62, brown[2], r=1)
    subj.line(21, 45, 45, 61, brown[4])
    subj.shaded_ellipse(23, 49, 4.5, 3.8, emer[2:])  # left clawed hand gripping ladle
    subj.shaded_ellipse(56, 56, 4.2, 3.5, emer[2:])  # right clawed hand hovering over brew

    # Frothing glowing neon-green brew & rising toxic bubbles!
    for bx, by, br in ((30, 58, 3.8), (42, 56, 4.6), (52, 59, 3.2), (36, 48, 2.5), (52, 46, 2.4), (58, 36, 1.8)):
        subj.disc(bx, by, br, venom[3])
        subj.disc(bx + 0.5, by + 0.5, max(0.8, br - 1.3), venom[2])
        subj.set(int(bx - 1), int(by - 1), rgba("#ffffff"))

    # Dripping green ooze over front rim of cauldron
    subj.stroke_tapered([(32, 65), (31, 75)], 2.0, 0.9, venom[3], steps_per_seg=6)
    subj.stroke_tapered([(49, 65), (50, 72)], 1.6, 0.7, venom[3], steps_per_seg=6)

    c.blit(subj.outline())
    c.sparkle(42, 56, venom[4], rgba("#ffffff"), 1)
    c.sparkle(52, 46, venom[4], rgba("#ffffff"), 1)
    c.sparkle(30, 58, venom[4], rgba("#ffffff"), 1)


def draw_night_owl(c: Layer) -> None:
    """night-owl [uncommon] again 1: big-eyed owl watchman with lantern and brass monocle."""
    bg_void(c, seed=717)
    # Warm golden lantern halo illuminating the right side of the owl!
    c.radial_glow(60, 58, 32, [rgba("#ffffd1"), rgba("#ffd042"), rgba("#411b6b"), rgba("#0c071c")])

    brown = RAMPS["brown"]
    bone = RAMPS["bone"]
    ash = EXTRA_RAMPS["ash"]
    gold = RAMPS["gold"]
    cop = EXTRA_RAMPS["copper"]
    volt = RAMPS["volt"]
    teal = RAMPS["teal"]
    obs = RAMPS["obsidian"]

    subj = Layer()

    # Perched owl watchman body (shifted slightly left so lantern shines on right!)
    # Wooden/iron watchtower perch rail at bottom
    subj.shaded_poly([(8, 86), (62, 86), (62, 92), (8, 92)], ash[:3])

    # Plump feathered owl torso + dark watchman's capelet with brass clasp
    subj.shaded_ellipse(33, 66, 19, 21, brown[:4])
    # Pale speckled owl belly feathers
    subj.shaded_ellipse(33, 72, 12, 13, bone[1:4])
    for fy in (64, 70, 76, 81):
        for fx in (26, 33, 40):
            subj.hline(fx - 1, fx + 1, fy, brown[2])
    # Dark watchman capelet draped across shoulders with gold clasp
    subj.shaded_poly([(13, 54), (33, 48), (52, 54), (48, 64), (16, 64)], obs[1:4])
    subj.disc(33, 56, 2.8, gold[3])
    subj.set(32, 55, gold[4])

    # Big round owl head + tufted ear-horns (x=14..52, y=14..52)
    subj.shaded_poly([(18, 28), (12, 13), (27, 22)], brown[1:])  # left ear tuft
    subj.shaded_poly([(48, 28), (54, 13), (39, 22)], brown[1:])  # right ear tuft
    subj.shaded_ellipse(33, 36, 17, 15, brown[1:])
    # Pale heart-shaped facial feather disc
    subj.shaded_ellipse(25, 36, 8.5, 8.5, bone[1:])
    subj.shaded_ellipse(41, 36, 8.5, 8.5, bone[1:])

    # HUGE luminous golden owl eyes!
    # Left eye (bare, wide & alert)
    subj.shaded_ellipse(25, 36, 6.0, 6.0, volt[2:])
    subj.disc(25, 36, 2.8, obs[0])
    subj.set(23, 34, rgba("#ffffff"))
    # Right eye (fitted with gleaming BRASS MONOCLE + cyan glass glint + brass chain!)
    subj.shaded_ellipse(41, 36, 7.2, 7.2, gold[1:])
    subj.shaded_ellipse(41, 36, 5.2, 5.2, teal[2:])
    subj.disc(41, 36, 2.4, obs[0])
    subj.line(38, 33, 40, 31, rgba("#ffffff"))
    subj.set(39, 34, rgba("#ffffff"))
    # Tiny brass monocle chain draping down cheek
    subj.bezier_tapered((47, 39), (50, 48), (44, 54), 0.9, 0.8, gold[3])

    # Sharp hooked golden-amber owl beak
    subj.shaded_poly([(30, 39), (36, 39), (33, 47)], cop[2:])

    # Owl talons gripping perch
    for tx in (25, 40):
        subj.shaded_poly([(tx - 3, 83), (tx + 3, 83), (tx + 2, 89), (tx - 2, 89)], gold[1:])

    # Outstretched right wing holding a glowing brass WATCHMAN'S LANTERN (x=50..71, y=44..78)!
    subj.shaded_poly([(46, 54), (62, 46), (62, 52), (48, 60)], brown[1:])
    # Lantern hook & brass cap
    subj.vline(61, 48, 53, gold[3])
    subj.shaded_poly([(54, 53), (68, 53), (65, 49), (57, 49)], cop[1:])
    # Glowing lantern glass cage
    subj.fill_rect(55, 53, 67, 71, volt[3])
    subj.shaded_ellipse(61, 62, 4.5, 6.0, volt[3:])
    subj.disc(61, 61, 2.5, rgba("#ffffff"))
    # Brass lantern vertical bars & base
    subj.vline(55, 53, 71, gold[2])
    subj.vline(61, 53, 71, cop[2])
    subj.vline(67, 53, 71, gold[2])
    subj.shaded_poly([(53, 71), (69, 71), (67, 76), (55, 76)], cop[1:])

    c.blit(subj.outline())
    c.sparkle(61, 61, volt[4], rgba("#ffffff"), 2)
    c.sparkle(41, 32, teal[4], rgba("#ffffff"), 1)


# ── Registry ────────────────────────────────────────────────────────────────

# (id, rarity, badge_text, badge_kind, draw_fn)
NEW_CORES: list[tuple[str, str, str, str, Callable[[Layer], None]]] = [
    ("echo-bell", "uncommon", "2", "again", draw_echo_bell),
    ("imp-stoker", "uncommon", "1", "again", draw_imp_stoker),
    ("twin-piston", "rare", "1", "again", draw_twin_piston),
    ("last-train", "rare", "1", "again", draw_last_train),
    ("gilt-parrot", "uncommon", "1", "again", draw_gilt_parrot),
    ("ember-fox", "rare", "x1.15", "mult", draw_ember_fox),
    ("tide-drummer", "common", "+1", "red", draw_tide_drummer),
    ("moss-giant", "common", "+2", "red", draw_moss_giant),
    ("storm-cat", "uncommon", "+4", "blue", draw_storm_cat),
    ("lucky-seven", "uncommon", "+7", "red", draw_lucky_seven),
    ("mirror-cog", "legendary", "x2", "mult", draw_mirror_cog),
    ("maestro", "rare", "+1", "red", draw_maestro),
    ("ringleader", "rare", "x1.25", "mult", draw_ringleader),
    ("scrap-shark", "uncommon", "+3", "red", draw_scrap_shark),
    ("perpetual-engine", "rare", "+x0.1", "mult", draw_perpetual_engine),
    ("venom-brewer", "uncommon", "+2", "red", draw_venom_brewer),
    ("night-owl", "uncommon", "1", "again", draw_night_owl),
]


def main() -> None:
    parser = argparse.ArgumentParser(description="Generate 17 MELTDOWN link-core cards.")
    parser.add_argument("--only", type=str, default="", help="Comma-separated IDs to generate")
    parser.add_argument("--sheet", type=str, default="", help="Contact sheet output path")
    args = parser.parse_args()

    wanted = {s.strip() for s in args.only.split(",") if s.strip()} if args.only else None
    sel = [c for c in NEW_CORES if (wanted is None or c[0] in wanted)]

    items: list[tuple[str, Path]] = []
    tot = 0
    for cid, rarity, btext, bkind, fn in sel:
        out_path = DRAWINGS_MODS_DIR / f"{cid}.png"
        tot += save_palette_png(render_link_card(cid, rarity, btext, bkind, fn), out_path)
        items.append((cid, out_path))

    print(f"Link cores: {len(items)} cards ({tot / 1024:.1f} KB)")

    if args.sheet:
        # Compare beside existing cards from drawings/mods (same unframed-capsule stage)
        refs = [
            ("REF:spark-hound", DRAWINGS_MODS_DIR / "spark-hound.png"),
            ("REF:chain-dragon", DRAWINGS_MODS_DIR / "chain-dragon.png"),
            ("REF:mint-press", DRAWINGS_MODS_DIR / "mint-press.png"),
            ("REF:kettle-genie", DRAWINGS_MODS_DIR / "kettle-genie.png"),
            ("REF:coin-chemist", DRAWINGS_MODS_DIR / "coin-chemist.png"),
        ]
        # Fallback to public/art/mods if any ref is missing in drawings/mods
        resolved_refs = [
            (label, p if p.exists() else PUBLIC_MODS_DIR / p.name)
            for label, p in refs
        ]
        make_dual_contact_sheet(items, resolved_refs, Path(args.sheet), cols=7)
        print(f"Sheet: {args.sheet}")


if __name__ == "__main__":
    main()
