#!/usr/bin/env python3
"""Generate MELTDOWN reaction-traits pixel art:
- 17 new core cards -> public/art/mods/<id>.png (80x120 -> 320x480 palette PNG)
- 12 new catalyst cards -> public/art/catalysts/<id>.png (80x120 -> 320x480 palette PNG)
- 10 coating stamps -> public/art/coatings/<id>.png (16x16 -> 64x64 transparent palette PNG)

Shares all primitives, ramps, frames, and badges with scripts/make-core-cards.py
without touching any of the 44 existing PNGs.
"""

from __future__ import annotations

import argparse
import importlib.util
import math
import random
from pathlib import Path
from typing import Callable

import numpy as np
from PIL import Image, ImageDraw

# Load shared primitives from scripts/make-core-cards.py
_CORE_SCRIPT = Path(__file__).resolve().parent / "make-core-cards.py"
_spec = importlib.util.spec_from_file_location("make_core_cards", _CORE_SCRIPT)
assert _spec and _spec.loader
base = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(base)

W, H, SCALE = base.W, base.H, base.SCALE
REPO_ROOT = base.REPO_ROOT
MODS_DIR = base.MODS_DIR
CATALYSTS_DIR = base.CATALYSTS_DIR
COATINGS_DIR = REPO_ROOT / "public" / "art" / "coatings"
SHOTS_DIR = base.SHOTS_DIR

TRANSPARENT = base.TRANSPARENT
OUTLINE = base.OUTLINE
RAMPS = base.RAMPS
Layer = base.Layer
rgba = base.rgba
render_card = base.render_card
save_palette_png = base.save_palette_png
bg_volcanic = base.bg_volcanic
bg_glacier = base.bg_glacier
bg_venom_cavern = base.bg_venom_cavern
bg_storm = base.bg_storm
bg_dungeon = base.bg_dungeon
bg_void = base.bg_void
bg_ocean = base.bg_ocean

# Extra ramps for new cards (5-step hue-shifted)
EXTRA_RAMPS: dict[str, list[tuple[int, int, int, int]]] = {
    "copper": [rgba("#2e120b"), rgba("#6e2e19"), rgba("#b8572a"), rgba("#eb924b"), rgba("#ffe09e")],
    "ash": [rgba("#17161c"), rgba("#32303b"), rgba("#595666"), rgba("#8a8699"), rgba("#c4c0d1")],
    "stone": [rgba("#1a1e24"), rgba("#373f4a"), rgba("#616c7a"), rgba("#96a3b3"), rgba("#d2dce6")],
    "amber": [rgba("#361706"), rgba("#78370c"), rgba("#c46916"), rgba("#ffb02e"), rgba("#fff099")],
    "pink": [rgba("#2e0c26"), rgba("#6e1f5c"), rgba("#bd429e"), rgba("#ff85db"), rgba("#ffe0f7")],
    "wax": [rgba("#360912"), rgba("#7a1529"), rgba("#c92a42"), rgba("#ff6174"), rgba("#ffc7cf")],
}


def save_stamp_png(img_native: Image.Image, out_path: Path, scale: int = 4) -> int:
    """Upscale 16x16 nearest-neighbour to 64x64 compact palette PNG with transparency."""
    w, h = img_native.size
    up = img_native.resize((w * scale, h * scale), Image.Resampling.NEAREST)
    arr = np.array(up)
    alpha = arr[:, :, 3]
    opaque_mask = alpha > 0
    rgb_opaque = arr[opaque_mask][:, :3]
    packed = (
        (rgb_opaque[:, 0].astype(np.uint32) << 16)
        | (rgb_opaque[:, 1].astype(np.uint32) << 8)
        | rgb_opaque[:, 2].astype(np.uint32)
    )
    uniq = np.unique(packed)
    palette = [0, 0, 0]
    for pval in uniq:
        palette.extend([int((pval >> 16) & 255), int((pval >> 8) & 255), int(pval & 255)])
    palette.extend([0] * (768 - len(palette)))
    idx_arr = np.zeros((up.size[1], up.size[0]), dtype=np.uint8)
    full_packed = (
        (arr[:, :, 0].astype(np.uint32) << 16)
        | (arr[:, :, 1].astype(np.uint32) << 8)
        | arr[:, :, 2].astype(np.uint32)
    )
    pos = np.searchsorted(uniq, full_packed[opaque_mask]) + 1
    idx_arr[opaque_mask] = pos.astype(np.uint8)
    pal_img = Image.fromarray(idx_arr, mode="P")
    pal_img.putpalette(palette)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    pal_img.save(out_path, format="PNG", transparency=0, optimize=True)
    return out_path.stat().st_size


# ── CORE BATCH 1 (1..6) ─────────────────────────────────────────────────────

def draw_spark_hound(c: Layer) -> None:
    """spark-hound [common] '+15': a hound made of lightning, bristling fur of sparks."""
    bg_storm(c, seed=601)
    c.radial_glow(40, 52, 34, [rgba("#ffe033"), rgba("#4a3a7a"), rgba("#191e42"), rgba("#0d0f24")])

    subj = Layer()
    volt = RAMPS["volt"]
    ice = RAMPS["ice"]
    obs = RAMPS["obsidian"]

    # Bristling jagged lightning tail arcing behind
    tail = [(54, 62), (66, 52), (60, 44), (72, 30)]
    subj.stroke_tapered(tail, 3.6, 1.0, volt[2], steps_per_seg=10)
    subj.stroke_tapered(tail, 2.0, 0.5, volt[4], steps_per_seg=10)

    # Back legs & chest stance (chunky wolf/hound silhouette facing left-front)
    subj.shaded_poly([(46, 62), (56, 62), (62, 86), (53, 86)], volt[:4])
    subj.shaded_poly([(24, 64), (35, 64), (29, 88), (20, 88)], volt[1:])
    subj.shaded_poly([(35, 66), (44, 66), (42, 88), (33, 88)], volt[:4])

    # Torso / arched muscular back
    subj.shaded_ellipse(42, 58, 17, 12, volt)
    # Bristling spiky spark mane along back and neck!
    spikes = [
        [(34, 48), (40, 32), (46, 48)],
        [(44, 50), (54, 37), (56, 52)],
        [(26, 44), (24, 28), (34, 40)],
        [(20, 56), (12, 58), (22, 64)],
    ]
    for sp in spikes:
        subj.shaded_poly(sp, volt[1:])
        subj.poly([sp[0], sp[1], ((sp[0][0] + sp[2][0]) // 2, (sp[0][1] + sp[2][1]) // 2)], volt[4])

    # Head & pointed ears (chunky canine head on upper left-center)
    subj.shaded_poly([(20, 34), (16, 15), (30, 26)], volt[1:])  # left ear
    subj.shaded_poly([(32, 28), (38, 12), (44, 28)], volt[1:])  # right ear
    subj.shaded_ellipse(29, 38, 13, 11, volt[1:])
    # Snout protruding left with crackling jaws
    subj.shaded_poly([(10, 39), (26, 33), (28, 46), (12, 46)], volt[1:])
    # Open snarling jaw + electric fangs
    subj.poly([(11, 44), (24, 43), (23, 49), (13, 48)], obs[0])
    subj.set(14, 45, ice[4])
    subj.set(18, 45, ice[4])
    subj.set(16, 47, ice[4])
    # Glowing cyan-white eyes!
    subj.poly([(22, 34), (29, 36), (27, 40), (21, 38)], OUTLINE)
    subj.line(23, 36, 27, 37, ice[3], r=1)
    subj.set(25, 36, rgba("#ffffff"))
    # Electric nose tip & bright blue-white core streaks on chest
    subj.disc(11, 40, 1.5, obs[0])
    subj.stroke_tapered([(28, 52), (38, 56), (48, 54)], 1.6, 0.8, ice[3], steps_per_seg=8)
    subj.stroke_tapered([(29, 52), (38, 56), (46, 54)], 0.7, 0.3, rgba("#ffffff"), steps_per_seg=8)

    # Paws with sparking claws
    for px in (22, 35, 55):
        subj.disc(px, 87, 3.2, volt[3])
        subj.set(px - 2, 88, ice[4])

    c.blit(subj.outline())
    # Crackling sparks around fur
    for sx, sy in ((15, 24), (48, 22), (66, 38), (14, 68), (64, 72)):
        c.sparkle(sx, sy, volt[3], rgba("#ffffff"), 1)


def draw_coin_chemist(c: Layer) -> None:
    """coin-chemist [common] '+2' (gold): merchant alchemist in goggles pouring gold from a flask."""
    bg_dungeon(c, tint="purple", seed=602)
    c.radial_glow(44, 56, 34, [rgba("#ffd042"), rgba("#854f12"), rgba("#2d1854"), rgba("#0e081c")])

    subj = Layer()
    gold = RAMPS["gold"]
    purp = RAMPS["purple"]
    brown = RAMPS["brown"]
    teal = RAMPS["teal"]
    bone = RAMPS["bone"]
    steel = RAMPS["steel"]

    # Merchant cloak / shoulders (chunky hooded alchemist silhouette)
    subj.shaded_poly([(14, 92), (18, 56), (34, 46), (52, 50), (62, 62), (60, 92)], purp[:4])
    # Gold trim collar & lapel
    subj.shaded_poly([(24, 50), (48, 50), (44, 62), (28, 62)], gold[1:])

    # Head + wide-brimmed alchemist/merchant hat or hood
    subj.shaded_ellipse(34, 36, 13, 13, bone[:4])
    # Dark merchant hat brim + pointed crown
    subj.shaded_poly([(12, 27), (56, 27), (52, 32), (16, 32)], purp[1:])
    subj.shaded_poly([(22, 27), (35, 10), (48, 27)], purp[1:])
    subj.hline(20, 48, 27, gold[3])  # gold hatband
    # Fluffy merchant beard/mustache
    subj.shaded_ellipse(34, 47, 10, 6, bone[1:])
    # Big chunky brass goggles with gleaming teal lenses!
    subj.shaded_ellipse(27, 36, 6.2, 6.2, gold[1:])
    subj.shaded_ellipse(41, 36, 6.2, 6.2, gold[1:])
    subj.shaded_ellipse(27, 36, 4.0, 4.0, teal[1:])
    subj.shaded_ellipse(41, 36, 4.0, 4.0, teal[1:])
    subj.set(25, 34, rgba("#ffffff"))
    subj.set(39, 34, rgba("#ffffff"))
    subj.hline(32, 36, 36, gold[2])  # nose bridge

    # Tilted glass alchemy flask held in right hand, pouring molten gold stream!
    subj.shaded_ellipse(58, 42, 10, 10, steel[1:])
    # Liquid gold inside bottom half of flask
    subj.shaded_ellipse(56, 44, 7.5, 6.5, gold[1:])
    # Flask neck tilted left-down toward pouring stream
    subj.shaded_poly([(46, 42), (53, 37), (56, 43), (49, 48)], steel[2:])
    # Specular glass shine
    subj.line(61, 35, 64, 39, rgba("#ffffff"))

    # Glowing stream of liquid gold pouring down into a pile of coins!
    stream = [(47, 46), (43, 56), (45, 70), (44, 84)]
    subj.stroke_tapered(stream, 3.0, 2.2, gold[2], steps_per_seg=10)
    subj.stroke_tapered(stream, 1.5, 1.0, gold[4], steps_per_seg=10)

    # Gloved hands holding flask & catching coins
    subj.shaded_ellipse(63, 50, 5, 4.5, brown[1:])
    subj.shaded_ellipse(26, 70, 5.5, 4.5, brown[1:])

    # Pile of shiny minted gold coins at bottom-right
    for cx, cy in ((34, 86), (42, 84), (50, 86), (38, 90), (47, 90), (55, 89)):
        subj.shaded_ellipse(cx, cy, 5.5, 3.2, gold[1:])
        subj.hline(cx - 2, cx + 2, cy - 1, gold[4])

    c.blit(subj.outline())
    c.sparkle(45, 58, gold[4], rgba("#ffffff"), 1)
    c.sparkle(52, 82, gold[4], rgba("#ffffff"), 1)
    c.sparkle(25, 34, teal[4], rgba("#ffffff"), 1)


def draw_acid_snail(c: Layer) -> None:
    """acid-snail [common] '+6' (red/heat): snail with a bubbling acid-filled glass shell."""
    bg_venom_cavern(c, seed=603)
    c.radial_glow(44, 50, 32, [rgba("#7ce846"), rgba("#165c30"), rgba("#0c291b")])

    subj = Layer()
    venom = RAMPS["venom"]
    teal = RAMPS["teal"]
    steel = RAMPS["steel"]
    purp = RAMPS["purple"]

    # Snail's soft chunky body (purple-slate slug body so neon green acid pops!)
    subj.shaded_poly([(10, 74), (24, 68), (64, 72), (68, 84), (58, 88), (12, 88), (8, 80)], purp[1:])
    # Slimy acid trail underneath
    subj.fill_rect(12, 86, 66, 90, venom[2])
    subj.hline(16, 62, 87, venom[3])

    # Head & expressive eyestalks on left
    subj.shaded_ellipse(18, 66, 9, 10, purp[1:])
    # Two eyestalks
    subj.stroke_tapered([(15, 58), (11, 44)], 2.2, 1.6, purp[2], steps_per_seg=8)
    subj.stroke_tapered([(21, 57), (22, 42)], 2.2, 1.6, purp[2], steps_per_seg=8)
    # Bright yellow-green snail eyes
    subj.shaded_ellipse(11, 43, 4.2, 4.2, venom[2:])
    subj.shaded_ellipse(22, 41, 4.2, 4.2, venom[2:])
    subj.disc(10, 43, 1.6, OUTLINE)
    subj.disc(21, 41, 1.6, OUTLINE)
    subj.set(12, 41, rgba("#ffffff"))
    subj.set(23, 39, rgba("#ffffff"))

    # Huge glass dome/spiral shell filled with bubbling glowing acid!
    subj.shaded_ellipse(45, 50, 23, 22, steel[1:])
    # Dark glass interior cavity
    subj.ellipse(45, 50, 19, 18, rgba("#0a2418"))
    # Bright bubbling acid filling lower 2/3 of glass shell
    for y in range(44, 69):
        for x in range(26, 65):
            dx = (x - 45) / 19.0
            dy = (y - 50) / 18.0
            wave = 44 + int(2.2 * math.sin(x * 0.35))
            if dx * dx + dy * dy <= 1.0 and y >= wave:
                if y <= wave + 2:
                    subj.set(x, y, venom[4])
                elif y <= wave + 7:
                    subj.set(x, y, venom[3])
                elif y <= wave + 14:
                    subj.set(x, y, venom[2])
                else:
                    subj.set(x, y, venom[1])
    # Glass spiral swirl ridge + bright glass specular highlight arc
    subj.bezier_tapered((33, 36), (46, 30), (58, 38), 2.0, 1.0, rgba("#d7f5ff"))
    subj.bezier_tapered((36, 40), (45, 36), (52, 42), 1.0, 0.5, rgba("#ffffff"))
    # Acid bubbles rising inside the glass shell
    for bx, by, br in ((38, 56, 3.2), (50, 53, 4.0), (44, 46, 2.5), (54, 43, 2.2), (35, 48, 2.0)):
        subj.disc(bx, by, br, venom[4])
        subj.disc(bx + 0.5, by + 0.5, max(0.8, br - 1.2), venom[2])
        subj.set(int(bx - 1), int(by - 1), rgba("#ffffff"))

    # Metal brass/steel collar rim where shell meets body
    subj.shaded_poly([(24, 68), (64, 68), (62, 74), (26, 74)], steel[:4])
    # Cork/valve vent at top of glass shell letting acid fumes bubble out
    subj.shaded_poly([(41, 24), (49, 24), (50, 30), (40, 30)], steel[1:])
    subj.disc(45, 20, 3.2, venom[3])
    subj.disc(49, 15, 2.2, venom[4])
    subj.disc(41, 14, 1.8, venom[3])

    c.blit(subj.outline())
    c.sparkle(48, 16, venom[4], rgba("#ffffff"), 1)
    c.sparkle(36, 36, rgba("#ebfcff"), rgba("#ffffff"), 1)


def draw_chain_spider(c: Layer) -> None:
    """chain-spider [uncommon] '+2' (red/heat): mechanical spider weaving a web of chain links."""
    bg_dungeon(c, tint="steel", seed=604)
    c.radial_glow(40, 50, 34, [rgba("#ff6e26"), rgba("#536780"), rgba("#1a2230"), rgba("#0e131c")])

    steel = RAMPS["steel"]
    fire = RAMPS["fire"]
    obs = RAMPS["obsidian"]
    gold = RAMPS["gold"]

    # Background chain-link web radiating from center (drawn before spider)
    web = Layer()
    spokes = [
        (4, 10), (40, 4), (75, 10),
        (4, 52), (75, 52),
        (6, 94), (74, 94),
    ]
    for sx, sy in spokes:
        # Dashed chain links along spoke
        steps = 10
        for i in range(1, steps):
            t = i / steps
            x = int(40 + (sx - 40) * t)
            y = int(50 + (sy - 50) * t)
            col = steel[2] if i % 2 == 0 else steel[1]
            web.disc(x, y, 1.4, col)
    # Concentric chain rings
    for rad in (22, 35):
        for deg in range(0, 360, 14):
            a = math.radians(deg)
            x = int(40 + rad * math.cos(a))
            y = int(50 + rad * 0.9 * math.sin(a))
            if 5 <= x <= 74 and 6 <= y <= 96:
                web.disc(x, y, 1.3, steel[2] if (deg // 14) % 2 == 0 else steel[3])
    c.blit(web)

    # Mechanical spider body & articulated legs
    subj = Layer()
    # 8 articulated steel-and-brass legs (4 left, 4 right)
    leg_paths = [
        [(30, 46), (14, 24), (8, 36)],
        [(28, 52), (10, 42), (7, 60)],
        [(28, 58), (11, 60), (10, 78)],
        [(31, 62), (18, 76), (20, 90)],
        [(50, 46), (66, 24), (72, 36)],
        [(52, 52), (70, 42), (73, 60)],
        [(52, 58), (69, 60), (70, 78)],
        [(49, 62), (62, 76), (60, 90)],
    ]
    for pts in leg_paths:
        subj.stroke_tapered(pts, 3.0, 1.3, steel[1], steps_per_seg=8)
        subj.stroke_tapered(pts[:2], 1.6, 1.2, steel[3], steps_per_seg=8)
        # Brass knee joint rivet
        subj.disc(pts[1][0], pts[1][1], 2.5, gold[2])
        subj.set(pts[1][0] - 1, pts[1][1] - 1, gold[4])

    # Large segmented mechanical abdomen (top-center) with glowing furnace grate
    subj.shaded_ellipse(40, 38, 15, 14, steel)
    # Armored rib bands on abdomen
    subj.hline(28, 52, 34, obs[1])
    subj.hline(27, 53, 42, obs[1])
    # Glowing red-hot hourglass furnace core on abdomen!
    subj.poly([(36, 30), (44, 30), (40, 38)], fire[3])
    subj.poly([(36, 46), (44, 46), (40, 38)], fire[3])
    subj.disc(40, 38, 2.5, fire[4])

    # Cephalothorax / head (lower-center)
    subj.shaded_ellipse(40, 58, 12, 10, steel[1:])
    # 6 glowing red-orange sensor eyes!
    for ex, ey, er in ((35, 60, 2.2), (45, 60, 2.2), (31, 56, 1.5), (49, 56, 1.5), (38, 56, 1.3), (42, 56, 1.3)):
        subj.disc(ex, ey, er, fire[2])
        subj.set(ex, ey, fire[4])
    # Sharp steel mandibles gripping a glowing chain link
    subj.shaded_poly([(33, 65), (36, 65), (38, 75), (32, 73)], steel[2:])
    subj.shaded_poly([(47, 65), (44, 65), (42, 75), (48, 73)], steel[2:])
    # Glowing heated chain link dangling from mandibles
    subj.ellipse(40, 79, 5, 7, fire[3])
    subj.ellipse(40, 79, 2.5, 4, obs[0])

    c.blit(subj.outline())
    c.sparkle(40, 79, fire[4], rgba("#ffffff"), 1)


def draw_thunder_bull(c: Layer) -> None:
    """thunder-bull [uncommon] 'x1.5': charging bull with electric horns, red and yellow."""
    bg_storm(c, seed=605)
    c.radial_glow(40, 50, 34, [rgba("#ff6e26"), rgba("#9c1d24"), rgba("#191e42"), rgba("#0d0f24")])

    subj = Layer()
    crim = RAMPS["crimson"]
    fire = RAMPS["fire"]
    volt = RAMPS["volt"]
    gold = RAMPS["gold"]
    obs = RAMPS["obsidian"]

    # Massive charging bull shoulders / hunched muscular back
    subj.shaded_ellipse(40, 56, 24, 20, crim)
    # Speed/charge aura streaks behind shoulders
    subj.shaded_poly([(12, 44), (24, 38), (22, 66), (10, 62)], fire[:4])
    subj.shaded_poly([(68, 44), (56, 38), (58, 66), (70, 62)], fire[:4])

    # Huge sweeping electric lightning horns! (bright yellow-white crackling)
    subj.bezier_tapered((25, 38), (10, 28), (14, 10), 5.5, 1.2, volt[2])
    subj.bezier_tapered((25, 38), (11, 28), (14, 11), 3.0, 0.6, volt[4])
    subj.bezier_tapered((55, 38), (70, 28), (66, 10), 5.5, 1.2, volt[2])
    subj.bezier_tapered((55, 38), (69, 28), (66, 11), 3.0, 0.6, volt[4])
    # Electric arc jumping between horn tips!
    arc = [(16, 14), (28, 19), (40, 12), (52, 19), (64, 14)]
    subj.stroke_tapered(arc, 1.6, 1.6, volt[3], steps_per_seg=8)
    subj.stroke_tapered(arc, 0.7, 0.7, rgba("#ffffff"), steps_per_seg=8)

    # Big chunky charging bull head (front-facing, lowered to ram)
    head_pts = [
        (24, 34), (56, 34), (60, 52), (52, 74), (40, 80), (28, 74), (20, 52),
    ]
    subj.shaded_poly(head_pts, crim[1:])
    # Heavy furrowed brow & crown tuft
    subj.shaded_poly([(26, 34), (40, 42), (54, 34), (40, 28)], fire[1:])
    # Blazing yellow-white furious eyes!
    subj.poly([(24, 46), (36, 51), (34, 56), (23, 52)], OUTLINE)
    subj.poly([(56, 46), (44, 51), (46, 56), (57, 52)], OUTLINE)
    subj.line(26, 49, 34, 52, volt[3], r=1)
    subj.line(54, 49, 46, 52, volt[3], r=1)
    subj.set(30, 50, rgba("#ffffff"))
    subj.set(50, 50, rgba("#ffffff"))

    # Broad snout + nostrils snorting electric steam
    subj.shaded_ellipse(40, 68, 14, 10, crim[:4])
    subj.disc(34, 67, 2.5, obs[0])
    subj.disc(46, 67, 2.5, obs[0])
    # Heavy golden nose ring!
    for deg in range(0, 360, 8):
        a = math.radians(deg)
        rx = int(40 + 7 * math.cos(a))
        ry = int(77 + 6.5 * math.sin(a))
        if deg > 210 or deg < 330:
            subj.disc(rx, ry, 1.8, gold[3] if deg < 180 else gold[2])
    subj.disc(36, 79, 1.2, gold[4])

    # Snort lightning puffs from nostrils
    subj.bezier_tapered((31, 69), (18, 72), (10, 64), 2.5, 0.8, volt[3])
    subj.bezier_tapered((49, 69), (62, 72), (70, 64), 2.5, 0.8, volt[3])

    c.blit(subj.outline())
    c.sparkle(14, 11, volt[4], rgba("#ffffff"), 2)
    c.sparkle(66, 11, volt[4], rgba("#ffffff"), 2)
    c.sparkle(40, 12, volt[4], rgba("#ffffff"), 1)


def draw_plague_rat(c: Layer) -> None:
    """plague-rat [uncommon] 'x3': hooded plague-doctor rat with a dripping green censer."""
    bg_venom_cavern(c, seed=606)
    c.radial_glow(52, 64, 30, [rgba("#7ce846"), rgba("#165c30"), rgba("#06140e")])

    subj = Layer()
    obs = RAMPS["obsidian"]
    purp = RAMPS["purple"]
    bone = RAMPS["bone"]
    venom = RAMPS["venom"]
    gold = RAMPS["gold"]
    brown = RAMPS["brown"]

    # Pointed dark hooded plague-doctor robe
    robe = [(14, 92), (18, 44), (34, 14), (48, 22), (56, 48), (52, 92)]
    subj.shaded_poly(robe, obs[1:])
    # Shoulder capelet
    subj.shaded_poly([(12, 54), (34, 42), (56, 52), (50, 64), (16, 64)], purp[:4])

    # Round rat ears poking out from the sides of the hood!
    subj.shaded_ellipse(20, 26, 7, 7, brown[1:])
    subj.shaded_ellipse(20, 26, 4, 4, EXTRA_RAMPS["pink"][1:4])
    subj.shaded_ellipse(46, 24, 6.5, 6.5, brown[1:])
    subj.shaded_ellipse(46, 24, 3.5, 3.5, EXTRA_RAMPS["pink"][1:4])

    # Hood opening shadow
    subj.shaded_ellipse(34, 36, 11, 11, obs[:2])
    # Iconic long ivory plague-doctor beak mask pointing right-down!
    beak = [(30, 32), (46, 36), (56, 46), (40, 46), (29, 42)]
    subj.shaded_poly(beak, bone[1:])
    # Glowing emerald-green goggle lens eye!
    subj.shaded_ellipse(34, 34, 4.5, 4.5, gold[1:])
    subj.disc(34, 34, 2.8, venom[3])
    subj.set(33, 33, rgba("#ffffff"))
    # Rat whiskers poking past beak
    subj.line(22, 42, 13, 40, bone[3])
    subj.line(22, 45, 14, 46, bone[3])

    # Outstretched sleeved arm holding brass chain + dripping green censer!
    subj.shaded_poly([(42, 52), (62, 46), (64, 54), (44, 60)], obs[1:])
    subj.disc(63, 50, 3.2, brown[2])  # paw holding chain
    # Hanging chain
    for cy in range(53, 66, 3):
        subj.disc(63, cy, 1.4, gold[2] if cy % 2 == 0 else gold[3])
    # Ornate brass censer swinging on right
    subj.shaded_ellipse(63, 73, 9.5, 9.5, gold[1:])
    # Glowing green venom vents in censer
    for vx in (58, 63, 68):
        subj.fill_rect(vx - 1, 70, vx + 1, 75, venom[3])
        subj.set(vx, 71, venom[4])
    # Dripping toxic green ooze & rising miasma wisps
    subj.stroke_tapered([(60, 82), (59, 91)], 2.0, 0.8, venom[3], steps_per_seg=6)
    subj.disc(66, 86, 2.2, venom[3])
    subj.disc(66, 91, 1.5, venom[4])
    subj.bezier_tapered((63, 64), (72, 52), (68, 34), 3.0, 0.8, venom[2])
    subj.bezier_tapered((63, 64), (71, 52), (68, 36), 1.4, 0.4, venom[4])

    # Curled rat tail peeking at bottom-left
    subj.bezier_tapered((16, 84), (8, 78), (11, 68), 2.5, 1.0, EXTRA_RAMPS["pink"][1])

    c.blit(subj.outline())
    c.sparkle(63, 72, venom[4], rgba("#ffffff"), 1)
    c.sparkle(68, 36, venom[3], venom[4], 1)


# ── CORE BATCH 2 (7..12) ────────────────────────────────────────────────────

def draw_kettle_genie(c: Layer) -> None:
    """kettle-genie [uncommon] '+10': smiling steam genie rising from a copper kettle."""
    bg_dungeon(c, tint="crimson", seed=607)
    c.radial_glow(40, 44, 34, [rgba("#75dbff"), rgba("#278294"), rgba("#2e0f1a"), rgba("#17080e")])

    subj = Layer()
    cop = EXTRA_RAMPS["copper"]
    ice = RAMPS["ice"]
    teal = RAMPS["teal"]
    gold = RAMPS["gold"]
    obs = RAMPS["obsidian"]

    # Chunky copper kettle at bottom (y=66..92)
    # Curved kettle handle on left
    subj.bezier_tapered((23, 72), (10, 72), (18, 86), 2.4, 2.0, cop[1])
    subj.bezier_tapered((23, 72), (12, 73), (18, 85), 1.0, 0.8, cop[3])
    # Kettle spout on right
    subj.shaded_poly([(54, 72), (68, 60), (70, 65), (56, 80)], cop[1:])
    # Round copper kettle belly
    subj.shaded_ellipse(39, 80, 18, 12, cop)
    # Kettle rim & brass lid slightly popped open
    subj.shaded_poly([(26, 68), (52, 68), (50, 72), (28, 72)], gold[1:])
    subj.shaded_ellipse(25, 65, 6, 2.5, cop[2:], angle_deg=-25)
    # Specular shine on copper belly
    subj.bezier_tapered((29, 76), (27, 81), (31, 86), 1.4, 0.7, cop[4])

    # Swirling steam tail rising from kettle neck into broad genie torso!
    subj.bezier_tapered((39, 70), (47, 60), (40, 50), 6.0, 11.0, teal[1])
    subj.bezier_tapered((39, 69), (45, 60), (40, 50), 4.0, 8.0, ice[2])
    # Broad muscular puff-cloud genie chest & crossed/raised arms!
    subj.shaded_ellipse(40, 44, 18, 14, ice[1:])
    # Puffing genie arms flexing on both sides with golden cuffs
    subj.shaded_ellipse(20, 44, 8, 7, ice[1:])
    subj.shaded_ellipse(60, 44, 8, 7, ice[1:])
    subj.fill_rect(14, 46, 22, 49, gold[2])
    subj.hline(15, 21, 46, gold[4])
    subj.fill_rect(58, 46, 66, 49, gold[2])
    subj.hline(59, 65, 46, gold[4])

    # Smiling genie head + wispy steam topknot
    subj.shaded_ellipse(40, 26, 12, 11, ice[1:])
    subj.bezier_tapered((40, 16), (37, 9), (45, 7), 4.0, 0.9, ice[3])
    subj.bezier_tapered((40, 15), (38, 10), (44, 8), 2.0, 0.4, ice[4])
    # Golden genie headband / jewel
    subj.hline(30, 50, 18, gold[2])
    subj.disc(40, 18, 2.4, RAMPS["crimson"][3])
    subj.set(39, 17, rgba("#ffffff"))
    # Happy arched smiling eyes & big beaming grin!
    subj.line(33, 24, 36, 22, obs[0], r=1)
    subj.line(36, 22, 38, 24, obs[0], r=1)
    subj.line(42, 24, 44, 22, obs[0], r=1)
    subj.line(44, 22, 47, 24, obs[0], r=1)
    # Big joyful grin
    subj.poly([(33, 29), (47, 29), (44, 34), (36, 34)], obs[0])
    subj.hline(35, 45, 30, rgba("#ffffff"))

    c.blit(subj.outline())
    c.sparkle(22, 24, ice[4], rgba("#ffffff"), 1)
    c.sparkle(58, 22, ice[4], rgba("#ffffff"), 1)
    c.sparkle(67, 56, ice[3], rgba("#ffffff"), 1)


def draw_storm_eel(c: Layer) -> None:
    """storm-eel [uncommon] '4': electric eel coiled in a storm cloud, blue and yellow."""
    bg_storm(c, seed=608)
    c.radial_glow(40, 52, 34, [rgba("#75dbff"), rgba("#174e87"), rgba("#191e42"), rgba("#0d0f24")])

    subj = Layer()
    ice = RAMPS["ice"]
    volt = RAMPS["volt"]
    steel = RAMPS["steel"]
    obs = RAMPS["obsidian"]

    # Dark churning thundercloud cushion behind & around the coiled eel
    cloud = Layer()
    for cx, cy, rx, ry in (
        (24, 62, 16, 12), (56, 62, 16, 12), (40, 68, 22, 13),
        (26, 42, 14, 10), (54, 42, 14, 10), (40, 36, 18, 10),
    ):
        cloud.shaded_ellipse(cx, cy, rx, ry, obs[:4])
    c.blit(cloud.outline())

    # Coiled serpentine electric eel weaving S-curve on top of the storm cloud!
    # Lower tail coil
    subj.bezier_tapered((56, 78), (38, 90), (20, 76), 5.5, 2.2, ice[1])
    subj.bezier_tapered((55, 77), (38, 88), (22, 76), 3.0, 1.0, ice[3])
    # Middle body coil arcing right-to-left
    subj.bezier_tapered((20, 76), (10, 56), (34, 52), 5.5, 6.5, ice[1])
    subj.bezier_tapered((21, 74), (13, 56), (34, 51), 3.0, 3.8, ice[3])
    subj.bezier_tapered((34, 52), (68, 52), (62, 34), 6.5, 5.5, ice[1])
    subj.bezier_tapered((34, 50), (65, 50), (60, 34), 3.6, 3.0, ice[3])
    # Upper neck arching left to fierce eel head
    subj.bezier_tapered((62, 34), (48, 18), (28, 28), 5.5, 6.5, ice[1])
    subj.bezier_tapered((60, 33), (48, 20), (29, 27), 3.0, 3.8, ice[3])

    # Glowing yellow dorsal electric fin crest along the coil!
    fin_pts = [(56, 26), (48, 15), (39, 17), (32, 22)]
    subj.stroke_tapered(fin_pts, 2.5, 1.5, volt[3], steps_per_seg=8)
    subj.stroke_tapered([(16, 62), (24, 50), (42, 48), (60, 44)], 2.2, 1.4, volt[3], steps_per_seg=8)
    # Bright yellow electric stripes on eel body
    for sx, sy in ((46, 24), (58, 42), (42, 52), (20, 66), (38, 82)):
        subj.disc(sx, sy, 2.2, volt[3])
        subj.set(sx, sy, volt[4])

    # Fierce electric eel head facing left-front with open crackling mouth
    subj.shaded_ellipse(27, 30, 10, 8, ice[1:])
    subj.poly([(14, 30), (26, 26), (26, 36), (15, 35)], ice[2])
    subj.poly([(15, 31), (25, 31), (24, 36), (16, 35)], obs[0])
    # Tiny needle fangs
    subj.set(17, 32, rgba("#ffffff"))
    subj.set(21, 32, rgba("#ffffff"))
    # Glowing yellow eye
    subj.disc(26, 27, 2.6, volt[3])
    subj.set(25, 26, rgba("#ffffff"))

    # Crackling lightning bolts arcing out of the cloud
    subj.stroke_tapered([(14, 42), (8, 52), (14, 62)], 1.5, 0.8, volt[3], steps_per_seg=6)
    subj.stroke_tapered([(66, 48), (72, 60), (65, 72)], 1.5, 0.8, volt[3], steps_per_seg=6)
    subj.stroke_tapered([(14, 42), (8, 52), (14, 62)], 0.6, 0.4, rgba("#ffffff"), steps_per_seg=6)

    c.blit(subj.outline())
    c.sparkle(12, 34, volt[4], rgba("#ffffff"), 1)
    c.sparkle(66, 30, volt[4], rgba("#ffffff"), 1)
    c.sparkle(40, 84, ice[4], rgba("#ffffff"), 1)


def draw_crystal_hedgehog(c: Layer) -> None:
    """crystal-hedgehog [uncommon] '+3' (red/heat): hedgehog whose spines are teal-green crystals."""
    bg_dungeon(c, tint="blue", seed=609)
    c.radial_glow(42, 48, 34, [rgba("#5ce09e"), rgba("#164c59"), rgba("#101f3d"), rgba("#081021")])

    subj = Layer()
    teal = RAMPS["teal"]
    emer = RAMPS["emerald"]
    brown = RAMPS["brown"]
    bone = RAMPS["bone"]
    obs = RAMPS["obsidian"]

    # Fan of chunky faceted teal-green crystal spines radiating from the hedgehog's back!
    crystals = [
        [(26, 44), (16, 18), (34, 34)],
        [(34, 38), (32, 10), (44, 32)],
        [(42, 38), (50, 11), (54, 36)],
        [(50, 44), (66, 20), (62, 46)],
        [(54, 54), (72, 38), (66, 62)],
        [(52, 64), (70, 58), (62, 76)],
    ]
    for idx, tri in enumerate(crystals):
        ramp = teal if idx % 2 == 0 else emer
        subj.shaded_poly(tri, ramp[1:])
        # Crisp bright crystal facet highlight edge on left side of each spike
        subj.line(int(tri[0][0]), int(tri[0][1]), int(tri[1][0]), int(tri[1][1]), ramp[4])

    # Chunky round hedgehog body & warm tan belly/face facing left!
    subj.shaded_ellipse(44, 64, 19, 16, teal[:4])
    # Second inner layer of smaller overlapping crystal quills on side
    for tri in (
        [(34, 52), (44, 36), (50, 54)],
        [(46, 56), (60, 44), (58, 66)],
    ):
        subj.shaded_poly(tri, emer[1:])
        subj.line(int(tri[0][0]), int(tri[0][1]), int(tri[1][0]), int(tri[1][1]), emer[4])

    # Cute warm brown/tan hedgehog face & pointed snout on left
    subj.shaded_ellipse(28, 66, 14, 12, brown[1:])
    subj.shaded_poly([(9, 68), (24, 58), (26, 76), (12, 74)], bone[1:])
    # Little round ear
    subj.shaded_ellipse(30, 54, 4.5, 4.5, brown[1:])
    subj.disc(30, 54, 2.2, bone[2])
    # Shiny button nose on tip of snout
    subj.disc(10, 70, 2.8, obs[0])
    subj.set(9, 69, rgba("#ffffff"))
    # Bright dark shiny eye with highlight
    subj.disc(22, 63, 3.2, obs[0])
    subj.set(21, 62, rgba("#ffffff"))
    # Cute little feet tucked underneath
    subj.shaded_ellipse(28, 82, 5, 3.5, brown[1:])
    subj.shaded_ellipse(48, 82, 5.5, 3.5, brown[1:])

    c.blit(subj.outline())
    c.sparkle(32, 13, teal[4], rgba("#ffffff"), 1)
    c.sparkle(50, 14, emer[4], rgba("#ffffff"), 1)
    c.sparkle(68, 39, teal[4], rgba("#ffffff"), 1)


def draw_reaction_glutton(c: Layer) -> None:
    """reaction-glutton [uncommon] '+2' (blue): round furnace blob with a huge mouth swallowing coloured element orbs."""
    bg_volcanic(c, seed=610)
    c.radial_glow(40, 54, 34, [rgba("#ff912b"), rgba("#781422"), rgba("#21090f")])

    subj = Layer()
    lava = RAMPS["lava"]
    fire = RAMPS["fire"]
    obs = RAMPS["obsidian"]
    steel = RAMPS["steel"]
    ice = RAMPS["ice"]
    venom = RAMPS["venom"]
    volt = RAMPS["volt"]

    # Round chubby cast-iron / furnace blob body!
    subj.shaded_ellipse(40, 60, 26, 25, obs[1:])
    # Glowing furnace belly vents & iron rivets
    subj.shaded_ellipse(40, 62, 22, 21, [obs[0], obs[1], lava[1], lava[2], lava[3]])
    # Stumpy little chimney horns / ears on top
    subj.shaded_poly([(22, 38), (18, 26), (27, 25), (30, 38)], steel[:4])
    subj.shaded_poly([(58, 38), (62, 26), (53, 25), (50, 38)], steel[:4])
    subj.disc(22, 25, 2.5, fire[3])
    subj.disc(58, 25, 2.5, fire[3])
    # Stumpy little feet
    subj.shaded_ellipse(26, 85, 7, 4.5, obs[1:])
    subj.shaded_ellipse(54, 85, 7, 4.5, obs[1:])

    # Expressive hungry glowing eyes above huge mouth
    subj.shaded_ellipse(28, 46, 5.2, 5.2, fire[2:])
    subj.shaded_ellipse(52, 46, 5.2, 5.2, fire[2:])
    subj.disc(29, 46, 2.0, OUTLINE)
    subj.disc(51, 46, 2.0, OUTLINE)
    subj.set(27, 44, rgba("#ffffff"))
    subj.set(50, 44, rgba("#ffffff"))

    # HUGE wide-open furnace maw swallowing 4 coloured element orbs!
    subj.shaded_ellipse(40, 66, 18, 13, obs[:2])
    # Glowing furnace throat deep inside
    subj.shaded_ellipse(40, 68, 13, 8, lava[1:4])
    # Chunky steel-tooth grate along top & bottom jaw
    for tx in (28, 36, 44, 52):
        subj.poly([(tx - 2, 54), (tx + 2, 54), (tx, 60)], steel[3])
        subj.poly([(tx - 2, 78), (tx + 2, 78), (tx, 73)], steel[2])

    # 4 bright coloured element orbs (fire red, ice blue, venom green, volt yellow) swirling into the mouth!
    orbs = [
        (16, 20, 5.0, fire, (25, 42)),
        (40, 14, 5.2, ice, (40, 48)),
        (64, 20, 5.0, venom, (55, 42)),
        (40, 64, 5.5, volt, None),  # orb right inside the chomping mouth!
    ]
    for ox, oy, r, ramp, target in orbs:
        if target is not None:
            subj.stroke_tapered([(ox, oy), target], 2.0, 0.8, ramp[3], steps_per_seg=8)
        subj.shaded_ellipse(ox, oy, r, r, ramp[1:])
        subj.set(int(ox - 1.5), int(oy - 1.5), rgba("#ffffff"))

    c.blit(subj.outline())
    c.sparkle(40, 64, volt[4], rgba("#ffffff"), 1)
    c.sparkle(40, 14, ice[4], rgba("#ffffff"), 1)


def draw_coat_smith(c: Layer) -> None:
    """coat-smith [uncommon] '+20' (blue): dwarf smith brushing glowing paint onto a card on an anvil."""
    bg_dungeon(c, tint="steel", seed=611)
    c.radial_glow(42, 62, 34, [rgba("#59c7d4"), rgba("#8f3112"), rgba("#1a2230"), rgba("#0e131c")])

    subj = Layer()
    steel = RAMPS["steel"]
    obs = RAMPS["obsidian"]
    brown = RAMPS["brown"]
    cop = EXTRA_RAMPS["copper"]
    gold = RAMPS["gold"]
    teal = RAMPS["teal"]
    bone = RAMPS["bone"]

    # Dwarf smith torso & thick leather smithing apron (upper center-left)
    subj.shaded_poly([(18, 66), (22, 40), (54, 40), (58, 66)], brown[:4])
    # Dwarf horned/welding helmet + huge braided red-copper beard!
    subj.shaded_ellipse(36, 30, 13, 12, bone[:4])
    # Heavy iron smith helm with brass brow band
    subj.shaded_poly([(22, 28), (24, 14), (48, 14), (50, 28)], steel[1:])
    subj.hline(23, 49, 25, gold[3])
    # Thick bushy copper beard cascading down chest
    subj.shaded_poly([(22, 34), (50, 34), (46, 54), (36, 58), (26, 54)], cop[1:])
    # Expressive eyes under helm brim
    subj.fill_rect(29, 29, 32, 32, obs[0])
    subj.fill_rect(40, 29, 43, 32, obs[0])
    subj.set(30, 30, rgba("#ffffff"))
    subj.set(41, 30, rgba("#ffffff"))
    # Round dwarf nose
    subj.disc(36, 33, 2.5, bone[3])

    # Chunky iron ANVIL across bottom (y=68..90)!
    subj.shaded_poly([(8, 72), (24, 68), (64, 68), (68, 76), (56, 78), (54, 88), (64, 92), (20, 92), (30, 88), (28, 78), (10, 76)], steel[:4])
    subj.hline(24, 63, 69, steel[4])  # anvil top gleam

    # Glowing blank CARD lying flat in perspective on top of the anvil!
    card_pts = [(26, 68), (54, 62), (62, 70), (34, 76)]
    subj.shaded_poly(card_pts, bone[1:])
    # Glowing cyan-gold paint streak being brushed across the card!
    subj.stroke_tapered([(34, 70), (44, 68), (52, 66)], 3.2, 2.4, teal[3], steps_per_seg=8)
    subj.stroke_tapered([(36, 70), (45, 68), (51, 66)], 1.4, 1.0, rgba("#ffffff"), steps_per_seg=8)

    # Dwarf's muscular right arm holding a chunky paint brush dripping glowing paint!
    subj.shaded_poly([(48, 44), (62, 46), (60, 56), (46, 54)], bone[1:])
    # Brush handle angled down onto card
    subj.stroke_tapered([(66, 34), (54, 52), (48, 62)], 2.6, 2.0, brown[2], steps_per_seg=8)
    # Glowing paint-soaked brush bristles touching the card!
    subj.shaded_poly([(44, 60), (52, 62), (48, 70), (41, 67)], teal[2:])
    subj.disc(46, 66, 2.2, gold[4])

    # Small glowing paint pot sitting on left edge of anvil
    subj.shaded_poly([(13, 58), (23, 58), (24, 68), (12, 68)], steel[1:])
    subj.ellipse(18, 58, 5, 2.2, teal[3])
    subj.set(17, 58, rgba("#ffffff"))

    c.blit(subj.outline())
    c.sparkle(46, 67, teal[4], rgba("#ffffff"), 2)
    c.sparkle(18, 55, gold[4], rgba("#ffffff"), 1)


def draw_catalyst_ghost(c: Layer) -> None:
    """catalyst-ghost [uncommon] '+2' (red/heat): ghost holding empty flasks, pink/purple."""
    bg_void(c, seed=612)
    c.radial_glow(40, 48, 34, [rgba("#ff85db"), rgba("#7733b8"), rgba("#1f1142"), rgba("#070512")])

    subj = Layer()
    pink = EXTRA_RAMPS["pink"]
    purp = RAMPS["purple"]
    ice = RAMPS["ice"]
    steel = RAMPS["steel"]
    obs = RAMPS["obsidian"]

    # Flowing translucent-looking pink/purple phantom body with wavy spectral hem!
    body_pts = [
        (22, 34), (30, 18), (40, 14), (50, 18), (58, 34),
        (60, 74), (54, 88), (47, 78), (40, 90), (33, 78), (26, 88), (20, 74),
    ]
    subj.shaded_poly(body_pts, [purp[1], purp[2], pink[2], pink[3], pink[4]])
    # Cute ghostly head rounding & hollow expressive eyes
    subj.shaded_ellipse(40, 34, 16, 15, [purp[2], pink[2], pink[3], pink[4], rgba("#ffffff")])
    # Big spooky-cute dark oval eyes with glowing pink pupils
    subj.shaded_ellipse(33, 34, 3.8, 5.2, obs[:2])
    subj.shaded_ellipse(47, 34, 3.8, 5.2, obs[:2])
    subj.disc(33, 33, 1.5, pink[4])
    subj.disc(47, 33, 1.5, pink[4])
    subj.set(32, 32, rgba("#ffffff"))
    subj.set(46, 32, rgba("#ffffff"))
    # Little "o" ghost mouth
    subj.ellipse(40, 43, 3.2, 4.0, obs[0])

    # Ghostly stubby arms extending left and right holding TWO empty glass flasks!
    subj.shaded_ellipse(19, 54, 7, 5, pink[2:])
    subj.shaded_ellipse(61, 54, 7, 5, pink[2:])

    # Left empty round-bottom glass flask (tilted slightly)
    subj.shaded_ellipse(15, 66, 9, 9, steel[1:])
    subj.ellipse(15, 66, 6.2, 6.2, rgba("#1b1230"))  # dark hollow empty interior!
    subj.shaded_poly([(12, 51), (18, 51), (18, 58), (12, 58)], steel[2:])
    subj.hline(11, 19, 51, ice[4])  # flask lip
    subj.line(11, 63, 13, 68, rgba("#ffffff"))  # glass shine

    # Right empty triangular Erlenmeyer glass flask
    subj.shaded_poly([(62, 52), (68, 52), (68, 58), (74, 74), (56, 74), (62, 58)], steel[1:])
    subj.poly([(63, 60), (67, 60), (70, 71), (60, 71)], rgba("#1b1230"))  # hollow empty interior!
    subj.hline(61, 69, 52, ice[4])
    subj.line(62, 62, 60, 69, rgba("#ffffff"))

    # Tiny lingering sparkle wisps rising from the empty flask mouths
    subj.bezier_tapered((15, 49), (12, 40), (17, 32), 1.6, 0.5, pink[3])
    subj.bezier_tapered((65, 50), (69, 41), (63, 33), 1.6, 0.5, purp[3])

    c.blit(subj.outline())
    c.sparkle(15, 44, pink[4], rgba("#ffffff"), 1)
    c.sparkle(65, 44, ice[4], rgba("#ffffff"), 1)
    c.sparkle(40, 12, pink[4], rgba("#ffffff"), 1)


# ── CORE BATCH 3 (13..17) ───────────────────────────────────────────────────

def draw_still_monk(c: Layer) -> None:
    """still-monk [uncommon] 'x1.5': serene stone monk meditating, no elements, calm greys with one warm light."""
    # Calm neutral dark-slate temple backdrop (no elemental fire/ice/venom/volt)
    c.gradient_v(4, 115, [rgba("#0c0e12"), rgba("#171b22"), rgba("#232933"), rgba("#14181f")])
    # Subtle calm stone arch behind monk
    for deg in range(180, 361, 4):
        a = math.radians(deg)
        ax = int(40 + 28 * math.cos(a))
        ay = int(56 + 34 * math.sin(a))
        c.disc(ax, ay, 1.5, rgba("#2c3442"))
    # One warm soft lantern/halo light right behind the monk's chest/hands
    c.radial_glow(40, 56, 28, [rgba("#ffe6a3"), rgba("#8a6838"), rgba("#232933"), rgba("#171b22")])

    subj = Layer()
    st = EXTRA_RAMPS["stone"]
    ash = EXTRA_RAMPS["ash"]
    gold = RAMPS["gold"]

    # Stone lotus pedestal at base
    subj.shaded_ellipse(40, 87, 26, 7, st[:4])
    subj.hline(18, 62, 85, st[3])

    # Cross-legged meditating stone monk silhouette (triangular calm pyramid!)
    # Crossed knees & draped robe base
    subj.shaded_ellipse(40, 77, 24, 11, st)
    # Robed torso
    subj.shaded_poly([(24, 74), (28, 44), (52, 44), (56, 74)], st)
    # Soft folded robe shoulder drape
    subj.shaded_poly([(22, 54), (32, 42), (48, 42), (58, 54), (50, 62), (30, 62)], st[1:])

    # Serene carved stone head & long peaceful earlobes
    subj.shaded_ellipse(40, 31, 12, 13, st[1:])
    # Little topknot bun
    subj.shaded_ellipse(40, 17, 5, 4, st[1:])
    # Calm stone ears
    subj.shaded_ellipse(27, 33, 2.5, 5, st[:4])
    subj.shaded_ellipse(53, 33, 2.5, 5, st[:4])
    # Closed serene meditating eyes (gentle downward arcs) & faint peaceful smile
    subj.line(33, 32, 37, 33, ash[0])
    subj.line(43, 33, 47, 32, ash[0])
    subj.line(38, 38, 42, 38, ash[1])

    # Resting hands cupped in lap holding ONE warm glowing light orb!
    subj.shaded_ellipse(31, 66, 6, 4.5, st[1:])
    subj.shaded_ellipse(49, 66, 6, 4.5, st[1:])
    # Single warm golden candle/spirit orb floating gently above cupped hands
    subj.shaded_ellipse(40, 61, 6.5, 6.5, gold[1:])
    subj.disc(40, 61, 4.0, gold[4])
    subj.disc(39, 60, 2.0, rgba("#ffffff"))

    c.blit(subj.outline())
    c.sparkle(40, 61, gold[4], rgba("#ffffff"), 2)


def draw_ash_golem(c: Layer) -> None:
    """ash-golem [rare] 'x1.25': golem of ash and embers with glowing cracks."""
    bg_volcanic(c, seed=614)
    c.radial_glow(40, 50, 34, [rgba("#ff6e26"), rgba("#781422"), rgba("#21090f")])

    subj = Layer()
    ash = EXTRA_RAMPS["ash"]
    lava = RAMPS["lava"]
    fire = RAMPS["fire"]
    obs = RAMPS["obsidian"]

    # Hulking broad jagged ash-rock shoulders & massive blocky torso!
    subj.shaded_poly([(10, 46), (22, 24), (58, 24), (70, 46), (60, 74), (20, 74)], ash[:4])
    # Heavy rocky fists / forearms flanking torso
    subj.shaded_poly([(6, 54), (20, 48), (22, 80), (10, 86), (6, 72)], ash[:4])
    subj.shaded_poly([(74, 54), (60, 48), (58, 80), (70, 86), (74, 72)], ash[:4])
    # Chunky pillar legs
    subj.shaded_poly([(22, 72), (36, 72), (35, 90), (20, 90)], ash[:3])
    subj.shaded_poly([(44, 72), (58, 72), (60, 90), (45, 90)], ash[:3])

    # Craggy sunken golem head crowning the shoulders
    subj.shaded_poly([(28, 28), (32, 13), (48, 13), (52, 28), (46, 36), (34, 36)], ash[1:])
    # Blazing ember eyes + jagged furnace mouth slit
    subj.fill_rect(32, 22, 37, 25, fire[3])
    subj.fill_rect(43, 22, 48, 25, fire[3])
    subj.set(34, 23, rgba("#ffffff"))
    subj.set(45, 23, rgba("#ffffff"))
    subj.hline(35, 45, 30, fire[2])
    subj.hline(37, 43, 30, fire[4])

    # Glowing molten ember cracks splitting across chest, shoulders, and fists!
    cracks = [
        [(40, 38), (36, 52), (42, 62), (38, 72)],
        [(36, 52), (24, 46), (16, 38)],
        [(36, 52), (52, 48), (62, 40)],
        [(42, 62), (54, 66)],
        [(13, 62), (17, 74)],
        [(67, 62), (63, 74)],
    ]
    for cr in cracks:
        subj.stroke_tapered(cr, 2.2, 1.0, lava[2], steps_per_seg=8)
        subj.stroke_tapered(cr, 1.0, 0.5, fire[4], steps_per_seg=8)

    # Bright incandescent ember core in chest fissure
    subj.disc(38, 52, 5.0, fire[3])
    subj.disc(38, 52, 2.6, fire[4])
    subj.set(38, 52, rgba("#ffffff"))

    c.blit(subj.outline())
    # Drifting ash flecks & sparks
    for sx, sy in ((18, 20), (62, 18), (12, 38), (68, 36)):
        c.sparkle(sx, sy, fire[3], fire[4], 1)


def draw_chain_dragon(c: Layer) -> None:
    """chain-dragon [rare] 'x2': serpentine dragon whose body is a burning chain."""
    bg_volcanic(c, seed=615)
    c.radial_glow(40, 52, 36, [rgba("#ff912b"), rgba("#9c1d24"), rgba("#2b0b14")])

    subj = Layer()
    fire = RAMPS["fire"]
    lava = RAMPS["lava"]
    steel = RAMPS["steel"]
    gold = RAMPS["gold"]
    obs = RAMPS["obsidian"]

    # Serpentine S-curve body made of interlocking glowing red-hot CHAIN LINKS!
    link_centers = [
        (20, 84, 25), (32, 86, -15), (45, 82, -35),
        (56, 72, -65), (58, 59, -90), (49, 50, -35),
        (36, 48, 0), (24, 44, 30), (19, 32, 75),
        (26, 21, 35), (38, 20, -10),
    ]
    for idx, (lx, ly, ang) in enumerate(link_centers):
        # Alternate flat-facing and edge-on chain links, glowing hot steel-to-fire!
        if idx % 2 == 0:
            subj.shaded_ellipse(lx, ly, 7.5, 5.2, [obs[1], lava[1], fire[2], fire[3], fire[4]], angle_deg=ang)
            subj.ellipse(lx, ly, 3.5, 2.0, rgba("#21090f"), angle_deg=ang)
        else:
            subj.shaded_ellipse(lx, ly, 6.2, 3.2, steel[1:], angle_deg=ang)
            subj.disc(lx, ly, 1.5, fire[3])

    # Fiery flaming dorsal mane & tail tip flame!
    subj.bezier_tapered((16, 84), (8, 76), (12, 64), 3.8, 0.8, fire[2])
    subj.bezier_tapered((15, 83), (10, 76), (12, 66), 1.8, 0.4, fire[4])
    for fx, fy in ((24, 15), (34, 13), (58, 46), (64, 62)):
        subj.poly([(fx - 3, fy + 4), (fx, fy - 5), (fx + 3, fy + 4)], fire[3])
        subj.set(fx, fy - 2, fire[4])

    # Fierce horned DRAGON HEAD on upper-right (x=42..68, y=14..38) breathing fire!
    # Curved golden-hot horns sweeping back
    subj.bezier_tapered((46, 18), (38, 8), (30, 10), 3.2, 0.8, gold[2])
    subj.bezier_tapered((52, 17), (48, 7), (42, 7), 3.0, 0.8, gold[3])
    # Armored dragon skull & upper jaw
    subj.shaded_poly([(38, 18), (58, 16), (68, 26), (62, 32), (42, 30)], lava[1:])
    # Lower jaw open roaring!
    subj.shaded_poly([(44, 30), (64, 36), (58, 41), (42, 35)], lava[:4])
    # Blazing fire inside roaring mouth + fangs
    subj.poly([(48, 29), (63, 30), (61, 36), (48, 33)], fire[3])
    subj.poly([(50, 30), (60, 31), (58, 34), (50, 32)], fire[4])
    subj.set(59, 30, rgba("#ffffff"))
    subj.set(55, 34, rgba("#ffffff"))
    # Fierce glowing yellow dragon eye
    subj.poly([(46, 21), (54, 23), (52, 26), (45, 24)], OUTLINE)
    subj.line(47, 23, 52, 24, fire[4], r=1)
    subj.set(49, 23, rgba("#ffffff"))

    c.blit(subj.outline())
    c.sparkle(65, 32, fire[4], rgba("#ffffff"), 1)
    c.sparkle(36, 48, fire[4], rgba("#ffffff"), 1)


def draw_prism_moth(c: Layer) -> None:
    """prism-moth [rare] '+x0.2': moth with four-colour kaleidoscope wings."""
    bg_void(c, seed=616)
    c.radial_glow(40, 50, 36, [rgba("#ffffff"), rgba("#7733b8"), rgba("#1f1142"), rgba("#070512")])

    subj = Layer()
    fire = RAMPS["fire"]
    ice = RAMPS["ice"]
    venom = RAMPS["venom"]
    volt = RAMPS["volt"]
    mag = RAMPS["magenta"]
    obs = RAMPS["obsidian"]
    bone = RAMPS["bone"]

    # Four huge dramatic kaleidoscope wings! Each quadrant a bold element colour with stained-glass prism facets:
    # Top-Left Wing: FIRE (red/orange)
    tl_wing = [(38, 46), (14, 18), (8, 32), (10, 52), (36, 56)]
    subj.shaded_poly(tl_wing, fire[1:])
    subj.poly([(14, 24), (28, 34), (18, 44)], mag[3])
    subj.disc(20, 34, 4.2, volt[3])
    subj.disc(20, 34, 2.0, rgba("#ffffff"))

    # Top-Right Wing: ICE (cyan/blue)
    tr_wing = [(42, 46), (66, 18), (72, 32), (70, 52), (44, 56)]
    subj.shaded_poly(tr_wing, ice[1:])
    subj.poly([(66, 24), (52, 34), (62, 44)], RAMPS["purple"][3])
    subj.disc(60, 34, 4.2, ice[4])
    subj.disc(60, 34, 2.0, rgba("#ffffff"))

    # Bottom-Left Wing: VENOM (bright green)
    bl_wing = [(37, 56), (14, 56), (12, 74), (26, 86), (37, 74)]
    subj.shaded_poly(bl_wing, venom[1:])
    subj.poly([(18, 62), (30, 64), (24, 78)], RAMPS["teal"][3])
    subj.disc(23, 69, 3.2, venom[4])

    # Bottom-Right Wing: VOLT (bright yellow/gold)
    br_wing = [(43, 56), (66, 56), (68, 74), (54, 86), (43, 74)]
    subj.shaded_poly(br_wing, volt[1:])
    subj.poly([(62, 62), (50, 64), (56, 78)], fire[3])
    subj.disc(57, 69, 3.2, volt[4])

    # Crisp dark stained-glass prism veins radiating from thorax across wings
    for wx, wy in ((14, 20), (10, 44), (16, 74), (66, 20), (70, 44), (64, 74)):
        subj.line(40, 52, wx, wy, obs[0])

    # Fluffy pale moth thorax, segmented abdomen & feathery golden antennae!
    subj.shaded_ellipse(40, 64, 6.5, 16, obs[1:])
    subj.shaded_ellipse(40, 44, 8.5, 9.5, bone[1:])
    # Feathery antennae curving up
    subj.bezier_tapered((36, 36), (28, 22), (26, 12), 2.0, 0.7, volt[3])
    subj.bezier_tapered((44, 36), (52, 22), (54, 12), 2.0, 0.7, ice[3])
    # Big jewel-like dark moth eyes
    subj.disc(36, 40, 2.8, obs[0])
    subj.disc(44, 40, 2.8, obs[0])
    subj.set(35, 39, rgba("#ffffff"))
    subj.set(43, 39, rgba("#ffffff"))

    c.blit(subj.outline())
    c.sparkle(20, 34, fire[4], rgba("#ffffff"), 1)
    c.sparkle(60, 34, ice[4], rgba("#ffffff"), 1)
    c.sparkle(40, 14, rgba("#ffffff"), rgba("#ffffff"), 1)


def draw_wax_fairy(c: Layer) -> None:
    """wax-fairy [rare] 'x1.25': fairy with candle-flame hair and a wax seal stamp."""
    bg_dungeon(c, tint="crimson", seed=617)
    c.radial_glow(40, 42, 34, [rgba("#fff08a"), rgba("#c92a42"), rgba("#2e0f1a"), rgba("#17080e")])

    subj = Layer()
    fire = RAMPS["fire"]
    wax = EXTRA_RAMPS["wax"]
    gold = RAMPS["gold"]
    bone = RAMPS["bone"]
    ice = RAMPS["ice"]
    obs = RAMPS["obsidian"]

    # Delicate translucent glowing fairy wings behind her shoulders!
    subj.shaded_ellipse(20, 44, 14, 9, ice[2:], angle_deg=-25)
    subj.shaded_ellipse(60, 44, 14, 9, ice[2:], angle_deg=25)
    subj.shaded_ellipse(23, 58, 10, 6, ice[1:4], angle_deg=20)
    subj.shaded_ellipse(57, 58, 10, 6, ice[1:4], angle_deg=-20)

    # Flowing crimson wax-drip dress!
    dress = [(26, 86), (32, 50), (48, 50), (54, 86), (48, 90), (44, 83), (40, 91), (36, 83), (32, 90)]
    subj.shaded_poly(dress, wax[1:])
    # Golden ribbon sash
    subj.hline(32, 48, 56, gold[3])

    # Fairy head & warm glowing face
    subj.shaded_ellipse(40, 40, 10, 10, bone[1:])
    # Blazing CANDLE-FLAME HAIR dancing upward from her head!
    subj.bezier_tapered((40, 32), (34, 18), (41, 7), 8.5, 1.0, fire[2])
    subj.bezier_tapered((40, 32), (37, 20), (41, 10), 5.2, 0.7, fire[3])
    subj.bezier_tapered((40, 32), (39, 23), (40, 14), 2.8, 0.5, fire[4])
    # Side flame locks framing face
    subj.bezier_tapered((31, 36), (26, 26), (30, 18), 3.5, 0.6, fire[2])
    subj.bezier_tapered((49, 36), (54, 26), (50, 18), 3.5, 0.6, fire[2])
    # Cute bright fairy eyes & warm smile
    subj.fill_rect(35, 39, 37, 42, obs[0])
    subj.fill_rect(43, 39, 45, 42, obs[0])
    subj.set(35, 39, rgba("#ffffff"))
    subj.set(43, 39, rgba("#ffffff"))
    subj.hline(38, 42, 45, wax[2])

    # Fairy holding a big gleaming brass-and-crimson WAX SEAL STAMP!
    # Brass handle held in front-right
    subj.shaded_ellipse(56, 56, 4.5, 6.5, gold[1:])
    subj.shaded_poly([(52, 61), (60, 61), (62, 69), (50, 69)], gold[1:])
    # Freshly stamped glowing crimson circular wax seal medallion in front-left/center!
    subj.shaded_ellipse(24, 70, 11, 11, wax[1:])
    subj.shaded_ellipse(24, 70, 7.5, 7.5, wax[:4])
    # Star/crown emblem embossed in the wax seal
    subj.sparkle(24, 70, wax[4], gold[4], 3)

    c.blit(subj.outline())
    c.sparkle(41, 10, fire[4], rgba("#ffffff"), 1)
    c.sparkle(24, 70, gold[4], rgba("#ffffff"), 1)
    c.sparkle(56, 54, gold[4], rgba("#ffffff"), 1)


# ── Registries ──────────────────────────────────────────────────────────────

NEW_CORES: list[tuple[str, str, str, str, Callable[[Layer], None]]] = [
    ("spark-hound", "common", "+15", "blue", draw_spark_hound),
    ("coin-chemist", "common", "+2", "gold", draw_coin_chemist),
    ("acid-snail", "common", "+4", "red", draw_acid_snail),
    ("chain-spider", "uncommon", "+1", "red", draw_chain_spider),
    ("thunder-bull", "uncommon", "x1.5", "mult", draw_thunder_bull),
    ("plague-rat", "uncommon", "x3", "mult", draw_plague_rat),
    ("kettle-genie", "uncommon", "+10", "blue", draw_kettle_genie),
    ("storm-eel", "uncommon", "5", "blue", draw_storm_eel),
    ("crystal-hedgehog", "uncommon", "+4", "red", draw_crystal_hedgehog),
    ("reaction-glutton", "uncommon", "+2", "blue", draw_reaction_glutton),
    ("coat-smith", "uncommon", "+20", "blue", draw_coat_smith),
    ("catalyst-ghost", "uncommon", "+2", "red", draw_catalyst_ghost),
    ("still-monk", "uncommon", "x1.5", "mult", draw_still_monk),
    ("ash-golem", "rare", "x1.25", "mult", draw_ash_golem),
    ("chain-dragon", "rare", "x2", "mult", draw_chain_dragon),
    ("prism-moth", "rare", "+x0.2", "mult", draw_prism_moth),
    ("wax-fairy", "rare", "x1.25", "mult", draw_wax_fairy),
]

# ── CATALYST BATCH 1 (1..6) ─────────────────────────────────────────────────

def draw_blank_coat_card(subj: Layer, tint_ramp: list[tuple[int, int, int, int]] | None = None) -> None:
    """Shared family anchor: angled chunky blank card in lower-center being coated."""
    bone = RAMPS["bone"]
    steel = RAMPS["steel"]
    # Slight isometric/tilted card silhouette (x=14..64, y=64..108)
    pts = [(14, 72), (50, 62), (66, 96), (30, 108)]
    subj.shaded_poly(pts, bone[1:])
    # Inner recessed frame line on blank card
    inner = [(20, 75), (47, 68), (60, 94), (33, 102)]
    subj.shaded_poly(inner, tint_ramp[1:] if tint_ramp else steel[2:])


def draw_cat_chain_fuse(c: Layer) -> None:
    """chain-fuse: a coiled burning fuse with chain links."""
    bg_volcanic(c, seed=701)
    c.radial_glow(52, 26, 36, [rgba("#fff08a"), rgba("#e84225"), rgba("#45101b"), rgba("#14070d")])

    subj = Layer()
    steel = RAMPS["steel"]
    fire = RAMPS["fire"]
    gold = RAMPS["gold"]
    obs = RAMPS["obsidian"]

    # Heavy coiled iron chain links stacked in a spiral at bottom-center (y=46..102)
    coil_links = [
        (24, 92, 15), (40, 96, 0), (56, 92, -15),
        (60, 78, -55), (48, 70, -15), (30, 72, 15),
        (19, 62, 55), (29, 51, 20), (46, 52, -15),
        (54, 41, -60),
    ]
    for idx, (lx, ly, ang) in enumerate(coil_links):
        if idx % 2 == 0:
            subj.shaded_ellipse(lx, ly, 9.5, 6.2, steel[1:], angle_deg=ang)
            subj.ellipse(lx, ly, 4.5, 2.4, obs[0], angle_deg=ang)
        else:
            subj.shaded_ellipse(lx, ly, 7.5, 3.8, steel, angle_deg=ang)

    # Braided burning fuse cord snaking out from the top link up to a blazing spark burst!
    fuse = [(52, 38), (44, 28), (52, 18)]
    subj.stroke_tapered(fuse, 3.2, 2.5, RAMPS["brown"][2], steps_per_seg=8)
    subj.stroke_tapered(fuse, 1.4, 1.0, gold[3], steps_per_seg=8)

    # Giant blazing fuse spark star erupting at top-right (52, 18)!
    for dx, dy in ((-16, -4), (16, -6), (-12, 12), (14, 10), (0, -14), (2, 14)):
        subj.stroke_tapered([(52, 18), (52 + dx, 18 + dy)], 3.0, 0.7, fire[2], steps_per_seg=6)
        subj.stroke_tapered([(52, 18), (52 + dx * 0.7, 18 + dy * 0.7)], 1.6, 0.4, fire[4], steps_per_seg=6)
    subj.disc(52, 18, 7.0, fire[3])
    subj.disc(52, 18, 4.0, fire[4])
    subj.disc(52, 18, 2.0, rgba("#ffffff"))

    # Glowing hot ember traveling down the chain coil!
    subj.disc(46, 52, 3.5, fire[3])
    subj.set(46, 52, fire[4])

    c.blit(subj.outline())
    c.sparkle(34, 14, fire[4], rgba("#ffffff"), 1)
    c.sparkle(66, 28, fire[4], rgba("#ffffff"), 1)


def draw_cat_venom_vial(c: Layer) -> None:
    """venom-vial: a skull-stoppered vial of glowing green poison."""
    bg_venom_cavern(c, seed=702)
    c.radial_glow(40, 68, 36, [rgba("#7ce846"), rgba("#165c30"), rgba("#06140e")])

    subj = Layer()
    venom = RAMPS["venom"]
    steel = RAMPS["steel"]
    bone = RAMPS["bone"]
    obs = RAMPS["obsidian"]

    # Chunky round alchemy glass bottle filling lower 2/3 (y=46..104)
    subj.shaded_ellipse(40, 76, 26, 26, steel[1:])
    # Glass bottle neck
    subj.shaded_poly([(32, 36), (48, 36), (50, 52), (30, 52)], steel[1:])
    subj.shaded_poly([(29, 34), (51, 34), (51, 39), (29, 39)], steel[2:])

    # Dark interior cavity + glowing bubbling green poison filling bottle!
    subj.ellipse(40, 76, 21.5, 21.5, rgba("#082014"))
    for y in range(62, 98):
        for x in range(18, 63):
            dx = (x - 40) / 21.5
            dy = (y - 76) / 21.5
            wave = 63 + int(2.0 * math.sin(x * 0.35))
            if dx * dx + dy * dy <= 1.0 and y >= wave:
                if y <= wave + 2:
                    subj.set(x, y, venom[4])
                elif y <= wave + 9:
                    subj.set(x, y, venom[3])
                elif y <= wave + 18:
                    subj.set(x, y, venom[2])
                else:
                    subj.set(x, y, venom[1])
    # Poison bubbles & glass specular gleam
    for bx, by, br in ((32, 76, 3.5), (46, 72, 4.2), (39, 86, 3.0), (49, 84, 2.2)):
        subj.disc(bx, by, br, venom[4])
        subj.disc(bx + 0.5, by + 0.5, max(1.0, br - 1.3), venom[2])
        subj.set(int(bx - 1), int(by - 1), rgba("#ffffff"))
    subj.bezier_tapered((24, 62), (21, 74), (25, 86), 1.8, 0.8, rgba("#ebfcff"))

    # Iconic chunky SKULL STOPPER corking the top of the vial (y=12..36)!
    subj.shaded_ellipse(40, 22, 13, 11, bone[1:])
    subj.shaded_poly([(33, 29), (47, 29), (45, 36), (35, 36)], bone[:4])
    # Hollow glowing-green skull eye sockets & nasal cavity
    subj.shaded_ellipse(35, 22, 3.2, 3.4, obs[:2])
    subj.shaded_ellipse(45, 22, 3.2, 3.4, obs[:2])
    subj.set(35, 22, venom[3])
    subj.set(45, 22, venom[3])
    subj.poly([(39, 26), (41, 26), (40, 29)], obs[0])
    # Teeth notches
    for tx in (36, 40, 44):
        subj.vline(tx, 31, 35, obs[0])

    # Dripping venom drop running down bottle neck
    subj.stroke_tapered([(49, 40), (54, 48)], 2.0, 1.0, venom[3], steps_per_seg=6)
    subj.disc(56, 54, 2.5, venom[3])
    subj.set(55, 53, venom[4])

    c.blit(subj.outline())
    c.sparkle(25, 62, rgba("#ebfcff"), rgba("#ffffff"), 1)
    c.sparkle(46, 70, venom[4], rgba("#ffffff"), 1)


def draw_cat_coat_gilt(c: Layer) -> None:
    """coat-gilt: gold leaf poured/brushed onto a blank card."""
    bg_dungeon(c, tint="purple", seed=703)
    c.radial_glow(40, 56, 36, [rgba("#fff6b3"), rgba("#cf8e1d"), rgba("#2d1854"), rgba("#0e081c")])

    subj = Layer()
    gold = RAMPS["gold"]
    brown = RAMPS["brown"]
    draw_blank_coat_card(subj, gold)

    # Gleaming gold leaf coating sheet & melted gold splashing over the card!
    subj.shaded_poly([(18, 66), (48, 58), (56, 82), (28, 92)], gold[1:])
    # Embossed golden star/diamond gleam on the gilded card
    subj.sparkle(38, 76, gold[4], rgba("#ffffff"), 4)

    # Tilted ornate gold-leaf pot pouring liquid gold from upper-right!
    subj.shaded_ellipse(54, 26, 13, 11, gold[:4], angle_deg=-30)
    subj.shaded_poly([(40, 26), (50, 18), (55, 25), (45, 34)], gold[1:])
    # Pouring stream of liquid gold leaf
    subj.bezier_tapered((43, 31), (36, 46), (38, 66), 4.5, 3.2, gold[2])
    subj.bezier_tapered((43, 31), (37, 46), (38, 66), 2.2, 1.5, gold[4])
    # Wide flat gilding brush on upper-left sweeping gold onto the card
    subj.stroke_tapered([(12, 18), (24, 42)], 2.8, 2.2, brown[2], steps_per_seg=8)
    subj.shaded_poly([(18, 42), (30, 38), (34, 54), (20, 58)], gold[2:])

    c.blit(subj.outline())
    c.sparkle(38, 76, gold[4], rgba("#ffffff"), 2)
    c.sparkle(56, 20, gold[4], rgba("#ffffff"), 1)
    c.sparkle(22, 54, gold[4], rgba("#ffffff"), 1)


def draw_cat_coat_heatsink(c: Layer) -> None:
    """coat-heatsink: glowing orange metal fins storing heat over a blank card."""
    bg_volcanic(c, seed=704)
    c.radial_glow(40, 50, 36, [rgba("#ffa02e"), rgba("#8f3112"), rgba("#21090f")])

    subj = Layer()
    org = RAMPS["orange"]
    fire = RAMPS["fire"]
    steel = RAMPS["steel"]
    obs = RAMPS["obsidian"]
    draw_blank_coat_card(subj, org)

    # Molten orange heat glow pouring into the card
    subj.shaded_ellipse(40, 74, 16, 10, org[1:])
    subj.shaded_ellipse(40, 72, 10, 6, org[3:])

    # Heavy industrial STEEL HEATSINK FIN BLOCK clamping down from above (huge distinct finned silhouette!)
    # Base plate
    subj.shaded_poly([(14, 54), (66, 54), (66, 66), (14, 66)], steel[:4])
    # 5 tall vertical metal radiator fins with glowing molten-orange heat stored between them!
    for fx in range(16, 62, 10):
        # Glowing orange heat chamber between fins
        if fx < 56:
            subj.fill_rect(fx + 5, 22, fx + 10, 54, org[2])
            subj.fill_rect(fx + 6, 26, fx + 9, 54, org[3])
            subj.vline(fx + 7, 30, 52, org[4])
        # Chunky dark steel fin blade
        subj.shaded_poly([(fx, 16), (fx + 5, 16), (fx + 5, 56), (fx, 56)], steel[1:])
        subj.vline(fx + 1, 17, 54, steel[4])

    # Rising heat-shimmer waves above the fins
    for wx in (22, 40, 58):
        subj.bezier_tapered((wx, 14), (wx - 3, 10), (wx + 2, 6), 1.4, 0.6, fire[3])

    c.blit(subj.outline())
    c.sparkle(40, 44, org[4], rgba("#ffffff"), 1)
    c.sparkle(28, 36, org[4], rgba("#ffffff"), 1)


def draw_cat_coat_bounty(c: Layer) -> None:
    """coat-bounty: wanted-poster stamp with a crosshair over a blank card."""
    bg_dungeon(c, tint="crimson", seed=705)
    c.radial_glow(40, 62, 34, [rgba("#ff475c"), rgba("#6b1024"), rgba("#17080e")])

    subj = Layer()
    crim = RAMPS["crimson"]
    brown = RAMPS["brown"]
    gold = RAMPS["gold"]
    bone = RAMPS["bone"]
    draw_blank_coat_card(subj, None)

    # Bold crimson WANTED CROSSHAIR stamped right onto the blank card!
    cx, cy = 40, 84
    for deg in range(0, 360, 6):
        a = math.radians(deg)
        subj.disc(cx + 12 * math.cos(a), cy + 11 * math.sin(a), 1.6, crim[2])
    subj.hline(cx - 16, cx + 16, cy, crim[3])
    subj.vline(cx, cy - 15, cy + 15, crim[3])
    subj.disc(cx, cy, 3.0, crim[4])

    # Chunky wooden-and-brass RUBBER STAMP hovering/pressing down above the card (huge distinct T-knob silhouette!)
    # Turned wooden stamp handle knob
    subj.shaded_ellipse(40, 20, 11, 10, brown[1:])
    subj.shaded_poly([(34, 28), (46, 28), (49, 44), (31, 44)], brown[1:])
    # Brass collar ring
    subj.shaded_poly([(28, 42), (52, 42), (52, 47), (28, 47)], gold[1:])
    # Wide rectangular stamp base block dripping red ink!
    subj.shaded_poly([(16, 47), (64, 47), (66, 58), (14, 58)], brown[:4])
    subj.fill_rect(16, 56, 64, 61, crim[2])
    subj.hline(18, 62, 57, crim[3])
    # Red ink droplets splashing from stamp edge
    subj.disc(18, 66, 2.4, crim[3])
    subj.disc(62, 65, 2.2, crim[3])

    c.blit(subj.outline())
    c.sparkle(40, 84, crim[4], rgba("#ffffff"), 1)
    c.sparkle(36, 16, brown[4], rgba("#ffffff"), 1)


def draw_cat_coat_conductive(c: Layer) -> None:
    """coat-conductive: copper wire/circuit traces poured onto a blank card."""
    bg_dungeon(c, tint="blue", seed=706)
    c.radial_glow(40, 56, 36, [rgba("#75dbff"), rgba("#b8572a"), rgba("#101f3d"), rgba("#081021")])

    subj = Layer()
    cop = EXTRA_RAMPS["copper"]
    ice = RAMPS["ice"]
    teal = RAMPS["teal"]
    steel = RAMPS["steel"]
    draw_blank_coat_card(subj, teal)

    # Crisp glowing copper-and-cyan PCB CIRCUIT TRACES etched across the card!
    traces = [
        [(24, 78), (34, 75), (38, 86), (52, 82)],
        [(34, 75), (44, 68), (54, 72)],
        [(30, 96), (42, 92), (48, 96)],
    ]
    for tr in traces:
        subj.stroke_tapered(tr, 2.0, 1.8, cop[2], steps_per_seg=6)
        subj.stroke_tapered(tr, 0.9, 0.8, ice[4], steps_per_seg=6)
    for nx, ny in ((24, 78), (52, 82), (54, 72), (30, 96)):
        subj.disc(nx, ny, 2.8, cop[3])
        subj.set(nx, ny, rgba("#ffffff"))

    # Big wound COPPER WIRE SPOOL / COIL hovering above-right, feeding glowing live wire onto the card!
    # Spool flanges
    subj.shaded_ellipse(44, 20, 18, 6, steel[1:])
    subj.shaded_ellipse(44, 44, 18, 6, steel[:4])
    # Thick gleaming horizontal copper wire windings between flanges
    for wy in range(24, 43, 4):
        subj.shaded_poly([(28, wy), (60, wy), (60, wy + 3), (28, wy + 3)], cop[1:])
    # Electric cyan spark arcing down the trailing copper wire onto the card!
    wire = [(29, 42), (18, 52), (28, 64), (38, 74)]
    subj.stroke_tapered(wire, 2.6, 2.0, cop[2], steps_per_seg=8)
    subj.stroke_tapered(wire, 1.2, 0.8, ice[4], steps_per_seg=8)

    c.blit(subj.outline())
    c.sparkle(38, 74, ice[4], rgba("#ffffff"), 2)
    c.sparkle(18, 52, ice[3], rgba("#ffffff"), 1)


# ── CATALYST BATCH 2 (7..12) ────────────────────────────────────────────────

def draw_cat_coat_rekindle(c: Layer) -> None:
    """coat-rekindle: double flame poured/igniting over a blank card."""
    bg_volcanic(c, seed=707)
    c.radial_glow(40, 44, 38, [rgba("#fff08a"), rgba("#e84225"), rgba("#45101b"), rgba("#14070d")])

    subj = Layer()
    fire = RAMPS["fire"]
    lava = RAMPS["lava"]
    draw_blank_coat_card(subj, fire)

    # Twin blazing DOUBLE FLAMES roaring up from the card (organic teardrop flames, one taller!)
    # Left flame teardrop
    subj.shaded_ellipse(28, 60, 12, 16, lava[1:])
    subj.bezier_tapered((28, 56), (17, 36), (25, 16), 9.5, 1.0, fire[2])
    subj.bezier_tapered((28, 58), (21, 38), (25, 22), 5.8, 0.7, fire[3])
    subj.bezier_tapered((28, 60), (24, 44), (26, 31), 3.0, 0.5, fire[4])

    # Right taller flame teardrop
    subj.shaded_ellipse(50, 56, 13, 18, lava[1:])
    subj.bezier_tapered((50, 52), (62, 32), (51, 10), 10.5, 1.0, fire[2])
    subj.bezier_tapered((50, 54), (58, 34), (51, 16), 6.5, 0.7, fire[3])
    subj.bezier_tapered((50, 56), (54, 40), (51, 25), 3.4, 0.5, fire[4])

    # Glowing molten base uniting the two flames on the card
    subj.shaded_ellipse(40, 74, 15, 7, fire[2:])
    subj.disc(40, 73, 4.5, fire[4])

    c.blit(subj.outline())
    c.sparkle(25, 16, fire[4], rgba("#ffffff"), 1)
    c.sparkle(51, 12, fire[4], rgba("#ffffff"), 1)


def draw_cat_coat_growth(c: Layer) -> None:
    """coat-growth: a sprouting plant from ember over a blank card."""
    bg_venom_cavern(c, seed=708)
    c.radial_glow(40, 50, 36, [rgba("#5ce09e"), rgba("#125944"), rgba("#06140e")])

    subj = Layer()
    emer = RAMPS["emerald"]
    venom = RAMPS["venom"]
    fire = RAMPS["fire"]
    brown = RAMPS["brown"]
    draw_blank_coat_card(subj, emer)

    # Glowing hot EMBER BED resting on the card where the sprout bursts forth!
    subj.shaded_ellipse(40, 78, 15, 7, fire[1:])
    subj.shaded_ellipse(40, 77, 9, 4.5, fire[3:])
    # Little dark charcoal chunks around the ember bed
    subj.disc(28, 79, 3.0, RAMPS["obsidian"][1])
    subj.disc(52, 77, 3.0, RAMPS["obsidian"][1])

    # Sturdy curving green stem rising high from the glowing ember!
    subj.bezier_tapered((40, 76), (36, 54), (41, 24), 3.8, 2.2, emer[1])
    subj.bezier_tapered((40, 75), (37, 54), (41, 25), 1.8, 1.0, venom[3])

    # Two big lush curved SPROUTING LEAVES fanning left and right + fresh top bud!
    # Left leaf
    subj.shaded_poly([(38, 46), (12, 30), (14, 18), (34, 24), (40, 40)], venom[1:])
    subj.line(38, 43, 18, 26, venom[4])  # leaf vein
    # Right leaf
    subj.shaded_poly([(42, 42), (68, 26), (66, 14), (46, 22), (40, 36)], emer[1:])
    subj.line(42, 39, 62, 22, emer[4])  # leaf vein
    # Smaller lower sprout leaf
    subj.shaded_poly([(38, 60), (20, 54), (24, 46), (38, 54)], emer[1:])
    # Glowing emerald dewdrop bud at crown
    subj.shaded_ellipse(41, 18, 4.5, 5.5, venom[2:])
    subj.set(40, 16, rgba("#ffffff"))

    c.blit(subj.outline())
    c.sparkle(41, 16, venom[4], rgba("#ffffff"), 1)
    c.sparkle(40, 77, fire[4], rgba("#ffffff"), 1)


def draw_cat_coat_volatile(c: Layer) -> None:
    """coat-volatile: cracked glass with fuming vapour over a blank card."""
    bg_void(c, seed=709)
    c.radial_glow(40, 48, 36, [rgba("#ff66ad"), rgba("#7733b8"), rgba("#1f1142"), rgba("#070512")])

    subj = Layer()
    mag = RAMPS["magenta"]
    purp = RAMPS["purple"]
    steel = RAMPS["steel"]
    obs = RAMPS["obsidian"]
    draw_blank_coat_card(subj, mag)

    # Billowing glowing magenta-purple FUMING VAPOUR cloud bursting out of the cracked glass!
    for cx, cy, rx, ry in (
        (22, 24, 13, 10), (40, 16, 15, 11), (58, 24, 13, 10),
        (20, 42, 11, 9), (60, 42, 11, 9),
    ):
        subj.shaded_ellipse(cx, cy, rx, ry, [purp[1], purp[2], mag[2], mag[3], mag[4]])

    # Shattered / CRACKED GLASS FLASK hovering over the card, leaking fuming purple acid!
    subj.shaded_ellipse(40, 48, 17, 16, steel[1:])
    subj.ellipse(40, 48, 13, 12, mag[2])
    subj.shaded_ellipse(40, 51, 11, 8, mag[3:])
    # Jagged black+white CRACKS splitting the glass sphere open!
    cr1 = [(28, 38), (37, 46), (33, 55), (44, 62)]
    cr2 = [(52, 38), (44, 48), (50, 56)]
    subj.stroke_tapered(cr1, 1.4, 1.0, obs[0], steps_per_seg=6)
    subj.stroke_tapered(cr2, 1.4, 1.0, obs[0], steps_per_seg=6)
    subj.stroke_tapered(cr1, 0.5, 0.4, rgba("#ffffff"), steps_per_seg=6)
    # Splashing volatile magenta liquid dripping from crack onto the card!
    subj.stroke_tapered([(40, 62), (38, 76)], 3.5, 2.2, mag[3], steps_per_seg=6)
    subj.shaded_ellipse(39, 80, 12, 6, mag[2:])
    # Flying glass shard
    subj.poly([(60, 54), (68, 50), (65, 60)], steel[3])

    c.blit(subj.outline())
    c.sparkle(40, 48, mag[4], rgba("#ffffff"), 1)
    c.sparkle(40, 16, mag[4], rgba("#ffffff"), 1)


def draw_cat_coat_trigger(c: Layer) -> None:
    """coat-trigger: a red trigger/detonator plunger over a blank card."""
    bg_dungeon(c, tint="crimson", seed=710)
    c.radial_glow(40, 44, 36, [rgba("#ff475c"), rgba("#6b1024"), rgba("#17080e")])

    subj = Layer()
    crim = RAMPS["crimson"]
    fire = RAMPS["fire"]
    steel = RAMPS["steel"]
    volt = RAMPS["volt"]
    obs = RAMPS["obsidian"]
    draw_blank_coat_card(subj, crim)

    # Chunky steel DETONATOR BOX sitting right on the card with warning stripes!
    subj.shaded_poly([(22, 48), (58, 48), (60, 74), (20, 74)], steel[:4])
    # Yellow/black hazard stripe band on front of detonator box
    subj.fill_rect(23, 64, 57, 70, volt[3])
    for hx in range(24, 56, 8):
        subj.poly([(hx, 64), (hx + 4, 64), (hx + 1, 70), (hx - 3, 70)], obs[0])
    # Glowing red armed indicator LED on box
    subj.disc(40, 56, 4.0, crim[3])
    subj.disc(39, 55, 1.8, rgba("#ffffff"))

    # Steel plunger shaft + HUGE BRIGHT RED T-HANDLE DETONATOR PLUNGER at top!
    subj.shaded_poly([(36, 22), (44, 22), (44, 48), (36, 48)], steel[1:])
    # Bold crimson T-bar plunger handle (super unmistakable silhouette at 60px!)
    subj.shaded_poly([(14, 14), (66, 14), (66, 25), (14, 25)], crim[1:])
    subj.hline(16, 64, 15, crim[4])

    # Coiled red detonator wire connecting box into the card with an ignition spark!
    subj.bezier_tapered((22, 62), (10, 74), (28, 86), 2.2, 1.8, crim[2])
    subj.disc(38, 84, 5.0, fire[3])
    subj.disc(38, 84, 2.5, fire[4])

    c.blit(subj.outline())
    c.sparkle(38, 84, fire[4], rgba("#ffffff"), 2)
    c.sparkle(40, 16, crim[4], rgba("#ffffff"), 1)


def draw_cat_coat_settling(c: Layer) -> None:
    """coat-settling: hardening amber/ice resin encasing a blank card."""
    bg_glacier(c, seed=711)
    c.radial_glow(40, 56, 36, [rgba("#75dbff"), rgba("#2d93d6"), rgba("#0e284d")])

    subj = Layer()
    ice = RAMPS["ice"]
    amb = EXTRA_RAMPS["amber"]
    teal = RAMPS["teal"]
    draw_blank_coat_card(subj, ice)

    # Thick translucent HARDENING ICE-CRYSTAL & AMBER RESIN encasing the card in sharp hexagonal facets!
    crystal_shell = [
        (16, 64), (40, 44), (64, 64), (62, 92), (40, 104), (18, 92),
    ]
    subj.shaded_poly(crystal_shell, ice[1:])
    # Inner golden-amber resin core trapped/hardening inside the crystal prism!
    subj.shaded_poly([(28, 70), (40, 58), (52, 70), (48, 88), (32, 88)], amb[1:])
    # Sharp crystalline highlight facets & frost icicle spikes crowning the top!
    subj.line(16, 64, 40, 44, ice[4])
    subj.line(40, 44, 64, 64, ice[3])
    subj.line(40, 44, 40, 104, ice[4])

    # Tilted crystal-resin decanter at upper-right pouring thick viscous amber-ice drops!
    subj.shaded_poly([(46, 12), (66, 18), (62, 34), (42, 28)], ice[1:])
    subj.shaded_ellipse(54, 24, 7, 5, amb[2:], angle_deg=18)
    # Slow-dripping hardening resin strand + icicle droplets
    subj.bezier_tapered((43, 27), (38, 38), (40, 50), 4.0, 2.5, amb[2])
    subj.bezier_tapered((43, 27), (39, 38), (40, 50), 1.8, 1.0, ice[4])
    # Sharp frost crystal shards poking upward from top-left
    subj.shaded_poly([(24, 52), (16, 26), (32, 46)], ice[2:])
    subj.shaded_poly([(54, 54), (68, 34), (60, 58)], ice[2:])

    c.blit(subj.outline())
    c.sparkle(40, 44, ice[4], rgba("#ffffff"), 2)
    c.sparkle(16, 26, ice[4], rgba("#ffffff"), 1)


def draw_cat_coat_salvage(c: Layer) -> None:
    """coat-salvage: recycling arrows with a coin over a blank card."""
    bg_dungeon(c, tint="blue", seed=712)
    c.radial_glow(40, 46, 36, [rgba("#5ce09e"), rgba("#209e70"), rgba("#101f3d"), rgba("#081021")])

    subj = Layer()
    emer = RAMPS["emerald"]
    teal = RAMPS["teal"]
    gold = RAMPS["gold"]
    draw_blank_coat_card(subj, emer)

    # Big gleaming GOLD COIN hovering in center-top (40, 42) surrounded by 3 chunky RECYCLING ARROWS!
    cx, cy = 40, 44
    # Three bold curved recycling arrow arcs forming a triangle/ring around the coin
    # Top-left to top-right arc
    subj.bezier_tapered((20, 32), (40, 12), (58, 28), 4.2, 4.2, emer[2])
    subj.bezier_tapered((21, 31), (40, 14), (56, 28), 2.0, 2.0, emer[4])
    # Arrowhead 1 (pointing down-right)
    subj.shaded_poly([(54, 18), (64, 32), (48, 32)], emer[2:])

    # Right to bottom arc
    subj.bezier_tapered((60, 42), (62, 66), (40, 72), 4.2, 4.2, teal[2])
    subj.bezier_tapered((59, 42), (60, 64), (41, 70), 2.0, 2.0, teal[4])
    # Arrowhead 2 (pointing left)
    subj.shaded_poly([(46, 64), (34, 72), (46, 80)], teal[2:])

    # Bottom-left to top-left arc
    subj.bezier_tapered((28, 66), (14, 54), (18, 38), 4.2, 4.2, emer[2])
    subj.bezier_tapered((28, 65), (16, 54), (19, 39), 2.0, 2.0, emer[4])
    # Arrowhead 3 (pointing up)
    subj.shaded_poly([(12, 42), (20, 28), (28, 42)], emer[2:])

    # Gleaming chunky GOLD COIN right in the heart of the recycling loop!
    subj.shaded_ellipse(cx, cy, 12, 12, gold[1:])
    subj.shaded_ellipse(cx, cy, 8.5, 8.5, gold[:4])
    subj.fill_rect(cx - 2, cy - 5, cx + 2, cy + 5, gold[4])
    subj.hline(cx - 4, cx + 4, cy, gold[4])

    c.blit(subj.outline())
    c.sparkle(cx - 4, cy - 5, gold[4], rgba("#ffffff"), 1)
    c.sparkle(40, 14, emer[4], rgba("#ffffff"), 1)


NEW_CATALYSTS: list[tuple[str, str, str, str, Callable[[Layer], None]]] = [
    ("chain-fuse", "catalyst", "", "", draw_cat_chain_fuse),
    ("venom-vial", "catalyst", "", "", draw_cat_venom_vial),
    ("coat-gilt", "catalyst", "", "", draw_cat_coat_gilt),
    ("coat-heatsink", "catalyst", "", "", draw_cat_coat_heatsink),
    ("coat-bounty", "catalyst", "", "", draw_cat_coat_bounty),
    ("coat-conductive", "catalyst", "", "", draw_cat_coat_conductive),
    ("coat-rekindle", "catalyst", "", "", draw_cat_coat_rekindle),
    ("coat-growth", "catalyst", "", "", draw_cat_coat_growth),
    ("coat-volatile", "catalyst", "", "", draw_cat_coat_volatile),
    ("coat-trigger", "catalyst", "", "", draw_cat_coat_trigger),
    ("coat-settling", "catalyst", "", "", draw_cat_coat_settling),
    ("coat-salvage", "catalyst", "", "", draw_cat_coat_salvage),
]

# ── COATING STAMPS (16x16 native -> 64x64 transparent palette PNG) ──────────

ROUND_SEAL_MASK = [
    ".....######.....",
    "...##########...",
    "..############..",
    ".##############.",
    ".##############.",
    "################",
    "################",
    "################",
    "################",
    "################",
    "################",
    ".##############.",
    ".##############.",
    "..############..",
    "...##########...",
    ".....######.....",
]

SHIELD_SEAL_MASK = [
    "..############..",
    ".##############.",
    ".##############.",
    ".##############.",
    ".##############.",
    ".##############.",
    ".##############.",
    ".##############.",
    ".##############.",
    "..############..",
    "..############..",
    "...##########...",
    "....########....",
    ".....######.....",
    "......####......",
    ".......##.......",
]


def draw_seal_base(c: Layer, ramp: list[tuple[int, int, int, int]], shape: str = "round") -> None:
    """Draw a crisp 16x16 round or shield seal with 1px dark outline and beveled shading."""
    mask = ROUND_SEAL_MASK if shape == "round" else SHIELD_SEAL_MASK
    # Determine interior vs edge
    def inside(x: int, y: int) -> bool:
        return 0 <= x < 16 and 0 <= y < 16 and mask[y][x] == "#"

    for y in range(16):
        for x in range(16):
            if not inside(x, y):
                continue
            # Border pixel -> OUTLINE
            if not (inside(x - 1, y) and inside(x + 1, y) and inside(x, y - 1) and inside(x, y + 1)):
                c.set(x, y, OUTLINE)
                continue
            # Inner bevel rim
            is_top_left = (not inside(x - 2, y)) or (not inside(x, y - 2))
            is_bot_right = (not inside(x + 2, y)) or (not inside(x, y + 2))
            if is_top_left:
                c.set(x, y, ramp[3])
            elif is_bot_right:
                c.set(x, y, ramp[1])
            else:
                # Subtle top-left to bottom-right body shade
                c.set(x, y, ramp[2] if (x + y) < 18 else ramp[1])


def stamp_icon(c: Layer, rows: list[str], pal: dict[str, tuple[int, int, int, int]]) -> None:
    for y, row in enumerate(rows):
        for x, ch in enumerate(row):
            col = pal.get(ch)
            if col is not None:
                c.set(x, y, col)


def draw_stamp_gilt(c: Layer) -> None:
    """gilt: gleaming gold round seal with bold 4-point star gleam."""
    gold = RAMPS["gold"]
    draw_seal_base(c, gold, "round")
    icon = [
        "................",
        "................",
        "................",
        ".......W........",
        ".......W........",
        "......YHY.......",
        ".....YWWWY......",
        "...WWYWWWYWW....",
        ".....YWWWY......",
        "......YHY.......",
        ".......W........",
        ".......W........",
        "................",
        "................",
        "................",
        "................",
    ]
    stamp_icon(c, icon, {"W": rgba("#ffffff"), "H": gold[4], "Y": gold[0]})


def draw_stamp_heatsink(c: Layer) -> None:
    """heatsink: glowing orange shield seal with 3 vertical steel cooling fins."""
    org = RAMPS["orange"]
    st = RAMPS["steel"]
    draw_seal_base(c, org, "shield")
    icon = [
        "................",
        "................",
        "................",
        "....S.S..S.S....",
        "....S.S..S.S....",
        "....S.H..H.S....",
        "....S.H..H.S....",
        "....S.H..H.S....",
        "....S.H..H.S....",
        "....SSSSSSSS....",
        ".....DDDDDD.....",
        "................",
        "................",
        "................",
        "................",
        "................",
    ]
    stamp_icon(c, icon, {"S": st[3], "D": st[0], "H": org[4]})


def draw_stamp_bounty(c: Layer) -> None:
    """bounty: dark crimson round seal with crisp white crosshair target."""
    crim = RAMPS["crimson"]
    draw_seal_base(c, [crim[0], crim[0], crim[1], crim[2], crim[3]], "round")
    icon = [
        "................",
        "................",
        ".......W........",
        ".......W........",
        ".....WWWWW......",
        "....W..W..W.....",
        "....W.....W.....",
        "..WWWWW.WWWWW...",
        "....W.....W.....",
        "....W..W..W.....",
        ".....WWWWW......",
        ".......W........",
        ".......W........",
        "................",
        "................",
        "................",
    ]
    stamp_icon(c, icon, {"W": rgba("#fff5eb")})
    c.set(7, 7, crim[4])


def draw_stamp_conductive(c: Layer) -> None:
    """conductive: rich copper round seal with electric cyan lightning-circuit bolt."""
    cop = EXTRA_RAMPS["copper"]
    ice = RAMPS["ice"]
    draw_seal_base(c, cop, "round")
    icon = [
        "................",
        "................",
        "................",
        "........CCC.....",
        ".......CWW......",
        "......CWW.......",
        ".....CWWWWC.....",
        ".....CCWWWC.....",
        "........WWC.....",
        ".......WWC......",
        "......WWC.......",
        ".....CCC........",
        "................",
        "................",
        "................",
        "................",
    ]
    stamp_icon(c, icon, {"W": rgba("#ffffff"), "C": ice[3]})


def draw_stamp_rekindle(c: Layer) -> None:
    """rekindle: hot red-orange round seal with bright yellow double flame."""
    fire = RAMPS["fire"]
    draw_seal_base(c, [fire[0], fire[1], fire[2], fire[3], fire[4]], "round")
    icon = [
        "................",
        "................",
        "................",
        ".....Y...Y......",
        "....YY..YY......",
        "....YW..YWY.....",
        "...YYW..YWWY....",
        "...YWWYYWWWY....",
        "...YWWWWWWWY....",
        "....YWWWWWY.....",
        ".....YYYYY......",
        "................",
        "................",
        "................",
        "................",
        "................",
    ]
    stamp_icon(c, icon, {"Y": fire[4], "W": rgba("#ffffff")})


def draw_stamp_growth(c: Layer) -> None:
    """growth: lush leaf-green round seal with bold bright lime sprout."""
    venom = RAMPS["venom"]
    draw_seal_base(c, venom, "round")
    icon = [
        "................",
        "................",
        "................",
        "...LLL....LLL...",
        "...LWWL..LWWL...",
        "....LWWLLWWL....",
        ".....LLWWLL.....",
        ".......WW.......",
        ".......WW.......",
        ".......WW.......",
        ".....OOWWOO.....",
        "......OOOO......",
        "................",
        "................",
        "................",
        "................",
    ]
    stamp_icon(c, icon, {"L": venom[4], "W": rgba("#ffffff"), "O": RAMPS["fire"][3]})


def draw_stamp_volatile(c: Layer) -> None:
    """volatile: neon magenta-purple round seal with jagged crack & danger spark."""
    mag = RAMPS["magenta"]
    draw_seal_base(c, mag, "round")
    icon = [
        "................",
        "................",
        "................",
        ".....W....W.....",
        "......W..W......",
        "......WDDW......",
        ".......DW.......",
        "......WDW.......",
        ".....WD.DW......",
        "....WD...DW.....",
        "....W.....W.....",
        "................",
        "................",
        "................",
        "................",
        "................",
    ]
    stamp_icon(c, icon, {"W": rgba("#ffffff"), "D": OUTLINE})


def draw_stamp_trigger(c: Layer) -> None:
    """trigger: bright scarlet shield seal with bold white/steel T-plunger."""
    crim = RAMPS["crimson"]
    st = RAMPS["steel"]
    draw_seal_base(c, [crim[0], crim[2], crim[3], crim[4], rgba("#ffffff")], "shield")
    icon = [
        "................",
        "................",
        "................",
        "...WWWWWWWWWW...",
        "...WDDDDDDDDW...",
        ".......DD.......",
        ".......DD.......",
        ".....DDDDDD.....",
        ".....DYYYYD.....",
        ".....DDDDDD.....",
        "................",
        "................",
        "................",
        "................",
        "................",
        "................",
    ]
    stamp_icon(c, icon, {"W": rgba("#ffffff"), "D": OUTLINE, "Y": RAMPS["volt"][3]})


def draw_stamp_settling(c: Layer) -> None:
    """settling: glacier-blue shield seal with icy-white crystal diamond & amber core."""
    ice = RAMPS["ice"]
    amb = EXTRA_RAMPS["amber"]
    draw_seal_base(c, ice, "shield")
    icon = [
        "................",
        "................",
        ".......WW.......",
        "......WWWW......",
        ".....WWAAWW.....",
        "....WWAAAAWW....",
        "....WWAAAAWW....",
        ".....WWAAWW.....",
        "......WWWW......",
        ".......WW.......",
        "................",
        "................",
        "................",
        "................",
        "................",
        "................",
    ]
    stamp_icon(c, icon, {"W": rgba("#ffffff"), "A": amb[3]})


def draw_stamp_salvage(c: Layer) -> None:
    """salvage: emerald-teal round seal with bright gold coin & white recycle arc."""
    emer = RAMPS["emerald"]
    gold = RAMPS["gold"]
    draw_seal_base(c, emer, "round")
    icon = [
        "................",
        "................",
        ".....WWWWWW.....",
        "....W......W....",
        "...W..GGGG..W...",
        ".....GGWWGG.....",
        ".....GGWWGG.....",
        ".....GGWWGG.....",
        "...W..GGGG..W...",
        "....W......W....",
        ".....WWWWWW.....",
        "................",
        "................",
        "................",
        "................",
        "................",
    ]
    stamp_icon(c, icon, {"W": rgba("#ffffff"), "G": gold[3]})


COATING_STAMPS: list[tuple[str, Callable[[Layer], None]]] = [
    ("gilt", draw_stamp_gilt),
    ("heatsink", draw_stamp_heatsink),
    ("bounty", draw_stamp_bounty),
    ("conductive", draw_stamp_conductive),
    ("rekindle", draw_stamp_rekindle),
    ("growth", draw_stamp_growth),
    ("volatile", draw_stamp_volatile),
    ("trigger", draw_stamp_trigger),
    ("settling", draw_stamp_settling),
    ("salvage", draw_stamp_salvage),
]


def make_coatings_contact_sheet(items: list[tuple[str, Path]], out_path: Path) -> None:
    """Show all 10 coating stamps at 64px (native 4x), 22px, and 16px on a card-corner mockup."""
    cols = 10
    pad = 12
    cell_w = 80
    sheet_w = cols * (cell_w + pad) + pad
    sheet_h = 260
    sheet = Image.new("RGBA", (sheet_w, sheet_h), rgba("#101318"))
    draw = ImageDraw.Draw(sheet)

    draw.text((pad, 6), "Coating stamps: 64px (4x PNG), 22px on card corner, 16px on card corner", fill=(210, 220, 235, 255))

    for idx, (cid, path) in enumerate(items):
        x = pad + idx * (cell_w + pad)
        im = Image.open(path).convert("RGBA")

        # Row 1: 64x64 native output
        sheet.alpha_composite(im, (x + (cell_w - 64) // 2, 28))
        draw.text((x + 4, 96), cid[:11], fill=(210, 220, 235, 255))

        # Row 2: 22x22 stamp on a mock number-card corner
        cx, cy = x + 12, 122
        draw.rounded_rectangle([cx, cy, cx + 56, cy + 56], radius=6, fill=(28, 34, 48, 255), outline=(90, 105, 130, 255))
        draw.text((cx + 22, cy + 20), "7", fill=(220, 230, 245, 255))
        im22 = im.resize((22, 22), Image.Resampling.NEAREST)
        sheet.alpha_composite(im22, (cx + 32, cy + 2))

        # Row 3: 16x16 stamp on a mock number-card corner
        cy2 = 192
        draw.rounded_rectangle([cx, cy2, cx + 56, cy2 + 56], radius=6, fill=(28, 34, 48, 255), outline=(90, 105, 130, 255))
        draw.text((cx + 22, cy2 + 20), "7", fill=(220, 230, 245, 255))
        im16 = im.resize((16, 16), Image.Resampling.NEAREST)
        sheet.alpha_composite(im16, (cx + 38, cy2 + 2))

    out_path.parent.mkdir(parents=True, exist_ok=True)
    sheet.convert("RGB").save(out_path, format="PNG", optimize=True)


def make_dual_contact_sheet(
    items: list[tuple[str, Path]],
    refs: list[tuple[str, Path]],
    out_path: Path,
    cols: int = 7,
) -> None:
    """Render contact sheet with 150px wide main grid + 60px wide thumbnail row underneath."""
    all_items = refs + items
    card_w, card_h = 150, 225
    sm_w, sm_h = 60, 90
    pad = 10
    label_h = 16

    rows = math.ceil(len(all_items) / cols)
    sm_cols = max(cols, min(len(all_items), 14))
    sm_rows = math.ceil(len(all_items) / sm_cols)

    sheet_w = max(cols * (card_w + pad) + pad, sm_cols * (sm_w + pad) + pad)
    top_h = rows * (card_h + label_h + pad) + pad
    bot_h = sm_rows * (sm_h + label_h + pad) + pad + 20
    sheet = Image.new("RGBA", (sheet_w, top_h + bot_h), rgba("#101318"))
    draw = ImageDraw.Draw(sheet)

    for idx, (cid, path) in enumerate(all_items):
        r, col = divmod(idx, cols)
        x = pad + col * (card_w + pad)
        y = pad + r * (card_h + label_h + pad)
        im = Image.open(path).convert("RGBA").resize((card_w, card_h), Image.Resampling.NEAREST)
        sheet.alpha_composite(im, (x, y))
        draw.text((x + 2, y + card_h + 2), cid[:20], fill=(210, 220, 235, 255))

    y0 = top_h + 4
    draw.text((pad, y0), "60px thumbnail readability check:", fill=(180, 195, 215, 255))
    y0 += 16
    for idx, (cid, path) in enumerate(all_items):
        r, col = divmod(idx, sm_cols)
        x = pad + col * (sm_w + pad)
        y = y0 + r * (sm_h + label_h + pad)
        im = Image.open(path).convert("RGBA").resize((sm_w, sm_h), Image.Resampling.NEAREST)
        sheet.alpha_composite(im, (x, y))
        draw.text((x, y + sm_h + 1), cid[:9], fill=(160, 175, 195, 255))

    out_path.parent.mkdir(parents=True, exist_ok=True)
    sheet.convert("RGB").save(out_path, format="PNG", optimize=True)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--kind", choices=["cores", "catalysts", "coatings", "all"], default="all")
    parser.add_argument("--only", type=str, default="", help="Comma-separated IDs")
    parser.add_argument("--sheet", type=str, default="", help="Contact sheet output path")
    args = parser.parse_args()

    wanted = {s.strip() for s in args.only.split(",") if s.strip()} if args.only else None

    if args.kind in ("cores", "all"):
        sel = [c for c in NEW_CORES if (wanted is None or c[0] in wanted)]
        items = []
        tot = 0
        for cid, rarity, btext, bkind, fn in sel:
            out_path = MODS_DIR / f"{cid}.png"
            tot += save_palette_png(render_card(cid, rarity, btext, bkind, fn), out_path)
            items.append((cid, out_path))
        print(f"Cores: {len(items)} cards ({tot / 1024:.1f} KB)")
        if args.sheet and args.kind == "cores":
            refs = [
                ("REF:redline", MODS_DIR / "redline.png"),
                ("REF:mint-press", MODS_DIR / "mint-press.png"),
                ("REF:ace-of-zeros", MODS_DIR / "ace-of-zeros.png"),
                ("REF:combo-comp", MODS_DIR / "combo-compiler.png"),
            ]
            make_dual_contact_sheet(items, refs, Path(args.sheet), cols=7)
            print(f"Sheet: {args.sheet}")

    if args.kind in ("catalysts", "all") and NEW_CATALYSTS:
        sel = [c for c in NEW_CATALYSTS if (wanted is None or c[0] in wanted)]
        items = []
        tot = 0
        for cid, rarity, btext, bkind, fn in sel:
            out_path = CATALYSTS_DIR / f"{cid}.png"
            tot += save_palette_png(render_card(cid, rarity, btext, bkind, fn), out_path)
            items.append((cid, out_path))
        print(f"Catalysts: {len(items)} cards ({tot / 1024:.1f} KB)")
        if args.sheet and args.kind == "catalysts":
            refs = [
                ("REF:final-spark", CATALYSTS_DIR / "final-spark.png"),
                ("REF:echo-chamber", CATALYSTS_DIR / "echo-chamber.png"),
            ]
            make_dual_contact_sheet(items, refs, Path(args.sheet), cols=7)
            print(f"Sheet: {args.sheet}")

    if args.kind in ("coatings", "all") and COATING_STAMPS:
        sel = [c for c in COATING_STAMPS if (wanted is None or c[0] in wanted)]
        items = []
        tot = 0
        for cid, fn in sel:
            canvas = Layer(16, 16)
            fn(canvas)
            out_path = COATINGS_DIR / f"{cid}.png"
            tot += save_stamp_png(Image.fromarray(canvas.buf, mode="RGBA"), out_path, scale=4)
            items.append((cid, out_path))
        print(f"Coatings: {len(items)} stamps ({tot / 1024:.1f} KB)")
        if args.sheet and args.kind == "coatings":
            make_coatings_contact_sheet(items, Path(args.sheet))
            print(f"Sheet: {args.sheet}")


if __name__ == "__main__":
    main()
