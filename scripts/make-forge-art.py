#!/usr/bin/env python3
"""Generate MELTDOWN Forge expansion pixel art:
- 18 new catalyst cards -> scripts/capsule-art/drawings/catalysts/<id>.png (80x120 -> 320x480 palette PNG)
- 15 new core cards     -> scripts/capsule-art/drawings/mods/<id>.png (80x120 -> 320x480 palette PNG)
- 1 coating stamp       -> public/art/coatings/lucky.png (16x16 -> 256x256 transparent palette PNG)

Reuses Layer primitives, RAMPS, backgrounds, frames, badges, draw_blank_coat_card,
and seal helpers from make-core-cards.py, make-traits-art.py, and make-link-art.py
via importlib. Never overwrites existing drawings outside this set.
"""

from __future__ import annotations

import argparse
import importlib.util
import math
from pathlib import Path
from typing import Callable

from PIL import Image, ImageDraw

_SCRIPTS_DIR = Path(__file__).resolve().parent


def _load_module(name: str, path: Path):
    spec = importlib.util.spec_from_file_location(name, path)
    assert spec and spec.loader
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


base = _load_module("make_core_cards", _SCRIPTS_DIR / "make-core-cards.py")
traits = _load_module("make_traits_art", _SCRIPTS_DIR / "make-traits-art.py")
link = _load_module("make_link_art", _SCRIPTS_DIR / "make-link-art.py")

W, H, SCALE = base.W, base.H, base.SCALE
REPO_ROOT = base.REPO_ROOT
DRAWINGS_CAT_DIR = REPO_ROOT / "scripts" / "capsule-art" / "drawings" / "catalysts"
DRAWINGS_MODS_DIR = REPO_ROOT / "scripts" / "capsule-art" / "drawings" / "mods"
COATINGS_DIR = REPO_ROOT / "public" / "art" / "coatings"

TRANSPARENT = base.TRANSPARENT
OUTLINE = base.OUTLINE
RAMPS = base.RAMPS
EXTRA_RAMPS = traits.EXTRA_RAMPS
Layer = base.Layer
rgba = base.rgba
save_palette_png = base.save_palette_png
save_stamp_png = traits.save_stamp_png
draw_blank_coat_card = traits.draw_blank_coat_card
draw_seal_base = traits.draw_seal_base
stamp_icon = traits.stamp_icon
draw_gear = link.draw_gear
draw_rivets = link.draw_rivets
render_link_card = link.render_link_card

bg_volcanic = base.bg_volcanic
bg_glacier = base.bg_glacier
bg_venom_cavern = base.bg_venom_cavern
bg_storm = base.bg_storm
bg_dungeon = base.bg_dungeon
bg_void = base.bg_void
bg_ocean = base.bg_ocean

# Extra ramps for forge expansion
FORGE_RAMPS: dict[str, list[tuple[int, int, int, int]]] = {
    "blueprint": [rgba("#081938"), rgba("#10326e"), rgba("#1c5bb8"), rgba("#5ca3ff"), rgba("#d6ebff")],
    "brass": [rgba("#8a4420"), rgba("#bf7624"), rgba("#e8a83a"), rgba("#fbd264"), rgba("#fff5b8")],
    "smoke": [rgba("#1a1e26"), rgba("#39414f"), rgba("#6c788c"), rgba("#a9b6c9"), rgba("#e8f0fa")],
}


def draw_mini_card(
    layer: Layer,
    cx: float,
    cy: float,
    w: float,
    h: float,
    angle_deg: float,
    body_ramp: list[tuple[int, int, int, int]],
    accent_col: tuple[int, int, int, int] | None = None,
) -> None:
    """Draw a tilted small card silhouette with recessed inner border."""
    rad = math.radians(angle_deg)
    ca, sa = math.cos(rad), math.sin(rad)

    def rot(lx: float, ly: float) -> tuple[float, float]:
        return (cx + lx * ca - ly * sa, cy + lx * sa + ly * ca)

    hw, hh = w / 2.0, h / 2.0
    outer = [rot(-hw, -hh), rot(hw, -hh), rot(hw, hh), rot(-hw, hh)]
    layer.shaded_poly(outer, body_ramp)
    if accent_col is not None:
        iw, ih = max(2.0, hw - 2.5), max(2.0, hh - 2.5)
        inner = [rot(-iw, -ih), rot(iw, -ih), rot(iw, ih), rot(-iw, ih)]
        layer.poly(inner, accent_col)


def draw_star_burst(
    layer: Layer,
    cx: float,
    cy: float,
    r_long: float,
    r_short: float,
    col_outer: tuple[int, int, int, int],
    col_inner: tuple[int, int, int, int],
) -> None:
    pts = [
        (cx, cy - r_long),
        (cx + r_short, cy - r_short),
        (cx + r_long, cy),
        (cx + r_short, cy + r_short),
        (cx, cy + r_long),
        (cx - r_short, cy + r_short),
        (cx - r_long, cy),
        (cx - r_short, cy - r_short),
    ]
    layer.poly(pts, col_outer)
    layer.disc(cx, cy, max(1.5, r_short * 0.85), col_inner)


# ═════════════════════════════════════════════════════════════════════════════
# 18 NEW CATALYSTS
# ═════════════════════════════════════════════════════════════════════════════

def draw_cat_furnace_door(c: Layer) -> None:
    """furnace-door: open iron furnace door, a card half swallowed by the fire; orange."""
    bg_volcanic(c, seed=801)
    c.radial_glow(44, 58, 40, [rgba("#fff08a"), rgba("#ff6e26"), rgba("#781422"), rgba("#21090f")])

    steel = RAMPS["steel"]
    fire = RAMPS["fire"]
    lava = RAMPS["lava"]
    brass = FORGE_RAMPS["brass"]
    bone = RAMPS["bone"]
    obs = RAMPS["obsidian"]

    subj = Layer()

    # Massive arched cast-iron furnace housing filling right/center (x=22..72, y=14..102)
    subj.shaded_ellipse(47, 42, 24, 24, steel[:4])
    subj.shaded_poly([(23, 42), (71, 42), (71, 100), (23, 100)], steel[:4])
    draw_rivets(subj, [(27, 46), (67, 46), (27, 72), (67, 72), (27, 94), (67, 94), (47, 21)], steel[4], obs[0])

    # Deep blazing arched furnace mouth!
    subj.shaded_ellipse(48, 48, 17, 17, obs[:2])
    subj.fill_rect(31, 48, 65, 92, obs[0])

    # Roaring orange-yellow furnace inferno inside mouth
    subj.shaded_ellipse(48, 66, 15, 22, lava[1:])
    subj.shaded_ellipse(48, 68, 12, 17, fire[2:])
    subj.shaded_ellipse(48, 72, 8, 11, fire[3:])
    # Flickering flames licking upward
    for fx, fy, tx, ty in ((38, 60, 41, 36), (48, 56, 50, 32), (57, 62, 55, 40)):
        subj.bezier_tapered((fx, fy), (fx - 2, (fy + ty) / 2), (tx, ty), 4.0, 0.8, fire[3])
        subj.bezier_tapered((fx, fy), (fx - 1, (fy + ty) / 2 + 2), (tx, ty + 4), 2.0, 0.4, fire[4])

    # Tilted glowing CARD half swallowed into the fiery furnace mouth!
    card_l = Layer()
    draw_mini_card(card_l, 44, 73, 22, 30, -18, bone[1:], fire[3])
    subj.blit(card_l.outline())
    # Charred burning top edge of the card being eaten by tongues of fire
    subj.bezier_tapered((33, 62), (42, 58), (54, 66), 3.6, 2.2, fire[2])
    subj.bezier_tapered((35, 63), (43, 60), (52, 67), 1.8, 1.0, fire[4])
    subj.bezier_tapered((46, 76), (52, 66), (57, 56), 3.2, 0.8, fire[3])

    # Heavy riveted iron FURNACE DOOR swung wide open on the left (x=8..31, y=34..96)
    subj.shaded_poly([(9, 32), (28, 40), (28, 92), (9, 100)], steel[1:])
    subj.line(11, 35, 26, 42, steel[4])
    # Brass hinge pins & glowing latch handle on the swung-open door
    subj.fill_rect(25, 46, 30, 52, brass[2])
    subj.fill_rect(25, 80, 30, 86, brass[2])
    subj.shaded_ellipse(16, 66, 3.2, 5.0, brass[1:])
    # Glowing orange fire-reflection strip on inner edge of open door
    subj.vline(27, 42, 90, fire[3])

    c.blit(subj.outline())
    c.sparkle(48, 42, fire[4], rgba("#ffffff"), 2)
    c.sparkle(36, 78, fire[4], rgba("#ffffff"), 1)
    c.sparkle(57, 56, fire[3], rgba("#ffffff"), 1)


def draw_cat_pressure_valve(c: Layer) -> None:
    """pressure-valve: big red valve wheel on a pipe with needle gauge swinging up, up-arrow of steam; red/brass."""
    bg_dungeon(c, tint="steel", seed=802)
    c.radial_glow(40, 62, 38, [rgba("#ff475c"), rgba("#bd8224"), rgba("#1a2230"), rgba("#0e131c")])

    crim = RAMPS["crimson"]
    brass = FORGE_RAMPS["brass"]
    cop = EXTRA_RAMPS["copper"]
    steel = RAMPS["steel"]
    ice = RAMPS["ice"]
    bone = RAMPS["bone"]
    obs = RAMPS["obsidian"]

    subj = Layer()

    # Horizontal heavy brass steam pipe across lower half (y=58..78)
    subj.shaded_poly([(6, 60), (74, 60), (74, 78), (6, 78)], brass[:4])
    subj.hline(7, 73, 63, brass[4])
    # Pipe flange collars on left & right
    subj.shaded_poly([(10, 55), (17, 55), (17, 83), (10, 83)], cop[1:])
    subj.shaded_poly([(63, 55), (70, 55), (70, 83), (63, 83)], cop[1:])

    # Vertical riser neck to round PRESSURE GAUGE at upper-left (x=28, y=30)
    subj.shaded_poly([(24, 42), (32, 42), (32, 61), (24, 61)], brass[1:])
    subj.shaded_ellipse(28, 30, 14, 14, brass[1:])
    subj.shaded_ellipse(28, 30, 10.5, 10.5, bone[3:])
    # Crisp dark dial tick marks around gauge perimeter
    for deg in range(-180, 30, 45):
        a = math.radians(deg)
        subj.set(int(28 + 8.5 * math.cos(a)), int(30 + 8.5 * math.sin(a)), obs[0])
    # Red danger zone arc on upper-right of gauge face
    for deg in range(-70, 10, 12):
        a = math.radians(deg)
        subj.disc(28 + 8 * math.cos(a), 30 + 8 * math.sin(a), 1.2, crim[3])
    # Crisp dark-backed red needle swinging sharply UP-RIGHT!
    subj.line(28, 31, 35, 22, obs[0], r=1)
    subj.line(28, 30, 35, 21, crim[3])
    subj.disc(28, 30, 2.2, obs[0])
    subj.set(28, 30, brass[4])

    # Crisp UP-ARROW OF STEAM venting upward on upper-right (x=54, y=10..56)!
    subj.shaded_poly([(50, 44), (58, 44), (58, 60), (50, 60)], cop[1:])
    # Arrow shaft of billowing white-cyan steam
    subj.shaded_poly([(51, 24), (59, 24), (59, 44), (51, 44)], ice[2:])
    # Bold steam up-arrowhead!
    subj.shaded_poly([(55, 9), (68, 26), (42, 26)], ice[2:])
    subj.line(55, 11, 55, 42, rgba("#ffffff"))
    subj.disc(46, 36, 3.0, ice[3])
    subj.disc(63, 34, 2.6, ice[3])

    # HUGE BRIGHT RED 4-SPOKE VALVE WHEEL centered in front of the pipe (cx=40, cy=74, r=25)!
    cx, cy = 40, 74
    # Outer ring (thick sculpted crimson torus)
    subj.shaded_ellipse(cx, cy, 24, 24, crim[1:])
    subj.disc(cx, cy, 16.5, obs[0])
    # Clear transparent holes between the 4 spokes so pipe shows through cleanly
    for ang in (0, 90, 180, 270):
        a = math.radians(ang)
        x2, y2 = cx + 19 * math.cos(a), cy + 19 * math.sin(a)
        subj.stroke_tapered([(cx, cy), (x2, y2)], 3.4, 3.0, crim[2], steps_per_seg=8)
        subj.stroke_tapered([(cx, cy), (x2, y2)], 1.4, 1.2, crim[4], steps_per_seg=8)
    # Brass central hub nut
    subj.shaded_ellipse(cx, cy, 6.2, 6.2, brass[1:])
    subj.disc(cx, cy, 2.5, brass[4])
    # Top highlight rim on red wheel
    subj.bezier_tapered((22, 62), (40, 49), (58, 62), 1.6, 1.2, crim[4])

    c.blit(subj.outline())
    c.sparkle(55, 13, ice[4], rgba("#ffffff"), 1)
    c.sparkle(35, 22, crim[4], rgba("#ffffff"), 1)


def draw_cat_mold_press(c: Layer) -> None:
    """mold-press: two identical glowing cards coming out of a hinged stamping mould; steel/amber."""
    bg_dungeon(c, tint="steel", seed=803)
    c.radial_glow(44, 58, 38, [rgba("#fff099"), rgba("#c46916"), rgba("#1a2230"), rgba("#0e131c")])

    steel = RAMPS["steel"]
    amb = EXTRA_RAMPS["amber"]
    gold = RAMPS["gold"]
    obs = RAMPS["obsidian"]

    subj = Layer()

    # Heavy hinged steel stamping mould open like a clamshell (hinge on LEFT x=12..20)
    # Lower steel mould bed (y=70..96)
    subj.shaded_poly([(12, 74), (68, 70), (72, 86), (18, 96)], steel[:4])
    # Glowing amber stamped recess in lower mould
    subj.shaded_poly([(24, 76), (62, 74), (60, 82), (24, 84)], amb[2:])

    # Upper hinged steel mould lid swung open upward at ~35 deg!
    subj.shaded_poly([(12, 54), (58, 16), (68, 28), (22, 66)], steel[1:])
    subj.line(14, 54, 58, 18, steel[4])
    # Recessed dark steel die plate on underside of upper lid
    subj.shaded_poly([(24, 52), (55, 27), (60, 33), (29, 58)], steel[:3])

    # Chunky brass-and-steel hinge knuckle on left (x=10..22, y=54..82)
    subj.shaded_poly([(9, 54), (21, 54), (21, 82), (9, 82)], steel[1:])
    subj.shaded_ellipse(15, 68, 5.5, 5.5, gold[1:])
    subj.disc(15, 68, 2.0, obs[0])
    draw_rivets(subj, [(13, 58), (13, 78), (64, 78), (58, 23)], steel[4], obs[0])

    # TWO IDENTICAL GLOWING AMBER CARDS emerging side-by-side from the open mould!
    # Back/left glowing card (with crisp dark outline separation)
    c1 = Layer()
    draw_mini_card(c1, 35, 59, 19, 27, -11, amb[2:], amb[4])
    c1.disc(35, 59, 3.5, rgba("#ffffff"))
    subj.blit(c1.outline())
    # Front/right identical glowing card (with crisp dark outline separation)
    c2 = Layer()
    draw_mini_card(c2, 57, 63, 19, 27, 11, amb[2:], amb[4])
    c2.disc(57, 63, 3.5, rgba("#ffffff"))
    subj.blit(c2.outline())

    c.blit(subj.outline())
    c.sparkle(38, 58, amb[4], rgba("#ffffff"), 2)
    c.sparkle(55, 62, amb[4], rgba("#ffffff"), 2)


def draw_cat_fuel_spray(c: Layer) -> None:
    """fuel-spray: brass spray gun misting bright blue fuel onto a card; blue."""
    bg_dungeon(c, tint="blue", seed=804)
    c.radial_glow(52, 74, 38, [rgba("#75dbff"), rgba("#2d93d6"), rgba("#101f3d"), rgba("#081021")])

    brass = FORGE_RAMPS["brass"]
    ice = RAMPS["ice"]
    teal = RAMPS["teal"]
    bone = RAMPS["bone"]
    steel = RAMPS["steel"]
    obs = RAMPS["obsidian"]

    # Wide glowing cone of bright BLUE fuel mist shooting from nozzle (43, 41) to card (52, 82)!
    mist = Layer()
    mist.poly([(42, 40), (72, 56), (56, 98), (26, 76)], rgba("#174e87"))
    mist.poly([(42, 40), (67, 62), (54, 92), (32, 74)], rgba("#2d93d6"))
    mist.poly([(42, 40), (60, 68), (52, 84), (40, 72)], rgba("#75dbff"))
    c.blit(mist)

    subj = Layer()

    # Tilted crisp bone-white card in lower-right getting coated in bright glowing blue fuel!
    cl = Layer()
    draw_mini_card(cl, 52, 82, 24, 32, -20, bone[2:], ice[3])
    cl.shaded_ellipse(51, 80, 8, 9, ice[2:])
    cl.disc(50, 78, 3.8, ice[4])
    subj.blit(cl.outline())

    # Sleek BRASS SPRAY GUN in upper-left pointing down-right! (x=7..46, y=14..60)
    # Grip handle on far left
    subj.shaded_poly([(9, 32), (20, 30), (24, 54), (12, 56)], brass[:4])
    # Trigger guard + trigger
    subj.line(21, 39, 27, 43, brass[3], r=1)
    # Horizontal/slightly tilted brass spray barrel
    subj.shaded_poly([(11, 18), (43, 31), (39, 43), (8, 31)], brass[1:])
    subj.line(13, 19, 41, 31, brass[4])
    # Precision nozzle tip
    subj.shaded_poly([(41, 33), (48, 38), (45, 44), (38, 39)], steel[2:])
    # Round glass fuel canister hanging underneath barrel, filled with glowing blue fuel!
    subj.shaded_poly([(24, 39), (37, 43), (34, 61), (20, 57)], steel[1:])
    subj.shaded_poly([(24, 45), (35, 48), (33, 59), (22, 56)], ice[2:])
    subj.line(24, 47, 23, 55, rgba("#ffffff"))

    # Sparkling blue mist droplets in the spray cone
    for dx, dy, dr in ((49, 48, 2.2), (56, 56, 2.6), (44, 58, 1.8), (62, 66, 2.0), (40, 68, 2.0)):
        subj.disc(dx, dy, dr, ice[4])

    c.blit(subj.outline())
    c.sparkle(46, 42, ice[4], rgba("#ffffff"), 1)
    c.sparkle(52, 79, ice[4], rgba("#ffffff"), 2)


def draw_cat_heat_spray(c: Layer) -> None:
    """heat-spray: spray gun with flame nozzle painting a card red hot (different tool shape & angle from fuel-spray); red."""
    bg_volcanic(c, seed=805)
    c.radial_glow(28, 76, 38, [rgba("#fff08a"), rgba("#e84225"), rgba("#45101b"), rgba("#14070d")])

    cop = EXTRA_RAMPS["copper"]
    fire = RAMPS["fire"]
    lava = RAMPS["lava"]
    crim = RAMPS["crimson"]
    steel = RAMPS["steel"]
    bone = RAMPS["bone"]
    obs = RAMPS["obsidian"]

    subj = Layer()

    # Tilted crisp bone-rimmed card in LOWER-LEFT being painted RED-HOT! (opposite side from fuel-spray)
    cl = Layer()
    draw_mini_card(cl, 25, 84, 24, 32, 22, bone[2:], crim[3])
    cl.shaded_ellipse(25, 81, 8, 9, fire[2:])
    cl.disc(25, 80, 3.8, fire[4])
    subj.blit(cl.outline())

    # Roaring curved FLAME CONE blasting down-left from nozzle (45, 47) onto the card!
    subj.bezier_tapered((46, 46), (36, 56), (29, 72), 4.0, 9.5, lava[2])
    subj.bezier_tapered((46, 46), (37, 56), (30, 71), 2.4, 5.8, fire[3])
    subj.bezier_tapered((46, 46), (38, 56), (31, 70), 1.2, 2.6, fire[4])

    # Heavy industrial COPPER BLOWTORCH / FLAMETHROWER angled from UPPER-RIGHT to center-left!
    # Big upright pressurized crimson-copper fuel tank on upper-right (x=52..72, y=16..52)
    subj.shaded_ellipse(63, 20, 9, 5, cop[1:])
    subj.shaded_poly([(54, 20), (72, 20), (72, 52), (54, 52)], crim[1:])
    subj.shaded_ellipse(63, 52, 9, 5, crim[:4])
    subj.hline(55, 71, 30, cop[3])
    subj.hline(55, 71, 42, cop[3])
    # Top brass valve knob on tank
    subj.shaded_poly([(59, 11), (67, 11), (67, 17), (59, 17)], cop[2:])
    # Long angled steel flame-lance barrel reaching down-left from tank top!
    subj.shaded_poly([(58, 22), (42, 42), (48, 47), (64, 28)], steel[1:])
    # Wide flared iron FLAME NOZZLE bell with vent holes
    subj.shaded_poly([(43, 38), (52, 46), (45, 54), (36, 46)], cop[1:])
    subj.disc(44, 46, 3.0, fire[4])
    # Pilot flame lick at nozzle lip
    subj.bezier_tapered((38, 44), (30, 38), (33, 30), 2.2, 0.5, fire[3])

    c.blit(subj.outline())
    c.sparkle(26, 80, fire[4], rgba("#ffffff"), 2)
    c.sparkle(42, 48, fire[4], rgba("#ffffff"), 1)


def draw_cat_mint_spray(c: Layer) -> None:
    """mint-spray: a gold crystal sprouting out of a coin-shaped seed; gold/green."""
    bg_venom_cavern(c, seed=806)
    c.radial_glow(40, 48, 38, [rgba("#fff6b3"), rgba("#ffd042"), rgba("#125944"), rgba("#06140e")])

    gold = RAMPS["gold"]
    emer = RAMPS["emerald"]
    venom = RAMPS["venom"]
    brass = FORGE_RAMPS["brass"]
    obs = RAMPS["obsidian"]

    subj = Layer()

    # Big chunky MINTED GOLD COIN-SEED resting at bottom-center (x=17..63, y=70..103), cracked open at top!
    subj.shaded_ellipse(40, 88, 23, 15, gold[:3])
    subj.shaded_ellipse(40, 85, 22, 14, gold[1:])
    subj.shaded_ellipse(40, 85, 17, 10, gold[:4])
    subj.hline(25, 55, 92, gold[4])  # embossed coin rim gleam
    # Dark jagged crack splitting the top of the coin-seed open
    subj.poly([(27, 77), (40, 84), (53, 77), (47, 72), (33, 72)], obs[0])
    subj.shaded_ellipse(40, 77, 10, 4.0, venom[3:])

    # Lush emerald-green crystalline leaves curling out from the crack on left & right!
    subj.shaded_poly([(35, 76), (11, 60), (14, 48), (32, 58)], emer[1:])
    subj.line(33, 73, 15, 55, venom[4])
    subj.shaded_poly([(45, 76), (69, 60), (66, 48), (48, 58)], emer[1:])
    subj.line(47, 73, 65, 55, venom[4])

    # HUGE TOWERING FACETED GOLD CRYSTAL CLUSTER sprouting dramatically out of the coin seed!
    # Left secondary gold crystal spire
    c_l = Layer()
    c_l.shaded_poly([(32, 74), (16, 28), (25, 20), (38, 66)], gold[1:])
    c_l.line(25, 20, 32, 72, gold[4])
    subj.blit(c_l.outline())
    # Right secondary gold crystal spire
    c_r = Layer()
    c_r.shaded_poly([(48, 74), (64, 30), (55, 22), (42, 66)], gold[1:])
    c_r.line(55, 22, 48, 72, gold[4])
    subj.blit(c_r.outline())
    # Central tallest blazing gold crystal prism!
    c_m = Layer()
    c_m.shaded_poly([(32, 76), (31, 24), (40, 10), (49, 24), (48, 76)], gold[1:])
    c_m.poly([(32, 74), (31, 24), (40, 10), (40, 74)], gold[3])
    c_m.line(40, 11, 40, 74, gold[4])
    c_m.line(31, 24, 40, 10, rgba("#ffffff"))
    subj.blit(c_m.outline())

    c.blit(subj.outline())
    c.sparkle(40, 13, gold[4], rgba("#ffffff"), 2)
    c.sparkle(25, 24, gold[4], rgba("#ffffff"), 1)
    c.sparkle(55, 26, venom[4], rgba("#ffffff"), 1)


def draw_cat_critical_spray(c: Layer) -> None:
    """critical-spray: large syringe with glowing magenta-white serum, sparks; magenta."""
    bg_void(c, seed=807)
    c.radial_glow(38, 58, 38, [rgba("#ffd6eb"), rgba("#cc2978"), rgba("#330a24"), rgba("#0c071c")])

    mag = RAMPS["magenta"]
    brass = FORGE_RAMPS["brass"]
    steel = RAMPS["steel"]
    obs = RAMPS["obsidian"]

    subj = Layer()

    # Large diagonal BRASS-AND-GLASS SYRINGE spanning top-right (66,18) down to needle tip (14,96)!
    # Plunger thumb-plate & rod at top-right
    subj.shaded_poly([(54, 10), (70, 22), (67, 26), (51, 14)], brass[1:])
    subj.stroke_tapered([(60, 18), (49, 32)], 3.8, 3.8, steel[2], steps_per_seg=8)
    subj.stroke_tapered([(59, 17), (48, 31)], 1.4, 1.4, steel[4], steps_per_seg=8)

    # Brass finger-flange collar at upper barrel
    subj.shaded_poly([(40, 24), (62, 40), (59, 45), (37, 29)], brass[1:])

    # Thick glass syringe barrel filled with blazing MAGENTA-WHITE SERUM!
    barrel = [(41, 32), (55, 42), (36, 72), (22, 62)]
    subj.shaded_poly(barrel, steel[1:])
    # Glowing serum inside barrel
    serum = [(41, 37), (51, 44), (35, 69), (25, 62)]
    subj.shaded_poly(serum, mag[1:])
    # White-hot luminous core streak down the serum
    subj.stroke_tapered([(45, 42), (31, 64)], 3.2, 2.8, mag[4], steps_per_seg=10)
    subj.stroke_tapered([(45, 42), (31, 64)], 1.3, 1.1, rgba("#ffffff"), steps_per_seg=10)
    # Measurement tick marks along glass side
    for t in (0.25, 0.45, 0.65, 0.85):
        tx = int(41 + (22 - 41) * t)
        ty = int(32 + (62 - 32) * t)
        subj.line(tx + 2, ty + 1, tx + 6, ty + 4, obs[0])

    # Brass nozzle hub at lower-left of barrel
    subj.shaded_poly([(24, 62), (35, 70), (30, 77), (19, 69)], brass[1:])
    # Long gleaming steel needle pointing to bottom-left!
    subj.stroke_tapered([(24, 73), (12, 95)], 2.2, 0.7, steel[3], steps_per_seg=10)
    subj.stroke_tapered([(24, 73), (12, 95)], 0.9, 0.3, rgba("#ffffff"), steps_per_seg=10)

    # Explosive crackling MAGENTA-WHITE SPARKS & serum drop bursting from needle tip!
    subj.disc(13, 95, 4.0, mag[3])
    subj.disc(13, 95, 2.0, rgba("#ffffff"))
    for arc in (
        [(13, 95), (24, 92), (34, 100)],
        [(13, 95), (12, 80), (20, 72)],
        [(13, 95), (28, 84), (42, 86)],
        [(36, 56), (52, 62), (62, 54)],
    ):
        subj.stroke_tapered(arc, 1.8, 0.8, mag[3], steps_per_seg=6)
        subj.stroke_tapered(arc, 0.8, 0.3, rgba("#ffffff"), steps_per_seg=6)

    c.blit(subj.outline())
    c.sparkle(13, 95, mag[4], rgba("#ffffff"), 2)
    c.sparkle(56, 58, mag[4], rgba("#ffffff"), 1)
    c.sparkle(28, 34, mag[4], rgba("#ffffff"), 1)


def draw_cat_element_bath(c: Layer) -> None:
    """element-bath: a tub of swirling four-colour liquid with a fan of cards dipped in it; multicolour turning to one colour."""
    bg_dungeon(c, tint="purple", seed=808)
    c.radial_glow(40, 56, 38, [rgba("#fff08a"), rgba("#7733b8"), rgba("#1d1038"), rgba("#0e081c")])

    cop = EXTRA_RAMPS["copper"]
    brass = FORGE_RAMPS["brass"]
    fire = RAMPS["fire"]
    ice = RAMPS["ice"]
    venom = RAMPS["venom"]
    volt = RAMPS["volt"]
    bone = RAMPS["bone"]
    obs = RAMPS["obsidian"]

    subj = Layer()

    # Fan of 3 cards dipped upright into the tub (upper half y=14..68), glowing unified bright gold at bottom!
    draw_mini_card(subj, 24, 42, 18, 28, -24, bone[1:], fire[3])
    draw_mini_card(subj, 56, 42, 18, 28, 24, bone[1:], ice[3])
    draw_mini_card(subj, 40, 34, 20, 30, 0, bone[1:], volt[3])
    # Unified radiant white-gold sheen rising up the dipped lower half of all 3 cards!
    subj.shaded_ellipse(40, 54, 18, 9, volt[3:])

    # Heavy riveted COPPER BATH TUB in lower half (x=8..72, y=54..102)
    subj.shaded_poly([(10, 62), (70, 62), (64, 96), (16, 96)], cop[:4])
    subj.shaded_ellipse(40, 95, 24, 6, cop[:3])
    # Brass rim bands & side handles
    subj.hline(12, 68, 76, brass[2])
    subj.hline(13, 67, 77, brass[3])
    subj.shaded_ellipse(40, 62, 31, 13, brass[1:])

    # SWIRLING 4-COLOUR LIQUID inside the tub rim, spiralling into ONE bright unified gold center!
    subj.ellipse(40, 62, 27, 10.5, obs[0])
    # 4 swirling spiral ribbons wrapping cleanly around the oval tub (no eye-like dots!)
    subj.bezier_tapered((14, 62), (24, 53), (44, 56), 3.2, 2.2, fire[3])     # Red/fire top-left
    subj.bezier_tapered((66, 62), (56, 71), (36, 68), 3.2, 2.2, ice[3])      # Blue/ice bottom-right
    subj.bezier_tapered((18, 67), (32, 71), (52, 64), 2.8, 2.0, venom[3])    # Green/venom bottom-left
    subj.bezier_tapered((62, 57), (48, 53), (28, 60), 2.8, 2.0, volt[3])     # Yellow/volt top-right
    # Unified radiant white-gold vortex sheen in center where the 4 colours fuse!
    subj.shaded_ellipse(40, 62, 11, 4.2, volt[3:])
    subj.hline(34, 46, 62, rgba("#ffffff"))

    # Little colourful droplets splashing up
    subj.disc(14, 48, 2.2, fire[3])
    subj.disc(66, 48, 2.2, ice[3])
    subj.disc(28, 18, 2.0, venom[3])
    subj.disc(52, 18, 2.0, volt[3])

    c.blit(subj.outline())
    c.sparkle(40, 62, volt[4], rgba("#ffffff"), 2)
    c.sparkle(40, 28, volt[4], rgba("#ffffff"), 1)


def draw_cat_purge_bomb(c: Layer) -> None:
    """purge-bomb: riveted round reactor bomb with vent slits, burning cards flying off; dark/orange."""
    bg_volcanic(c, seed=809)
    c.radial_glow(40, 58, 40, [rgba("#ff912b"), rgba("#9c1d24"), rgba("#21090f"), rgba("#0d0b14")])

    obs = RAMPS["obsidian"]
    steel = RAMPS["steel"]
    fire = RAMPS["fire"]
    lava = RAMPS["lava"]
    brass = FORGE_RAMPS["brass"]
    bone = RAMPS["bone"]

    subj = Layer()

    # 3 BURNING CARDS blasting outward radially from the bomb!
    # Top-left flying burning card
    draw_mini_card(subj, 17, 26, 13, 18, -38, bone[1:], fire[2])
    subj.bezier_tapered((22, 34), (16, 28), (11, 18), 2.8, 0.7, fire[3])
    # Top-right flying burning card
    draw_mini_card(subj, 63, 28, 13, 18, 35, bone[1:], fire[2])
    subj.bezier_tapered((58, 36), (64, 28), (69, 20), 2.8, 0.7, fire[3])
    # Bottom-right flying burning card
    draw_mini_card(subj, 62, 90, 13, 18, 52, bone[1:], fire[2])
    subj.bezier_tapered((56, 84), (63, 90), (70, 96), 2.5, 0.7, fire[3])

    # HUGE RIVETED ROUND DARK-IRON REACTOR BOMB centered at (40, 62), r=22!
    # Fuse neck + sparking fuse on top
    subj.shaded_poly([(34, 32), (46, 32), (48, 42), (32, 42)], brass[1:])
    subj.bezier_tapered((40, 32), (36, 20), (45, 13), 2.8, 1.8, RAMPS["brown"][2])
    draw_star_burst(subj, 46, 13, 9, 3.2, fire[3], rgba("#ffffff"))

    # Heavy spherical dark iron casing
    subj.shaded_ellipse(40, 63, 22, 22, [obs[0], obs[1], steel[1], steel[2], steel[3]])
    # Equator brass band + rivets
    subj.hline(19, 61, 63, brass[1])
    subj.hline(19, 61, 64, brass[2])
    draw_rivets(subj, [(25, 48), (54, 48), (23, 62), (56, 62), (27, 77), (52, 77)], steel[4], obs[0])

    # 3 blazing orange vertical REACTOR VENT SLITS glowing from inside the bomb!
    for vx, vh in ((31, 9), (40, 12), (49, 9)):
        subj.fill_rect(vx - 2, 63 - vh, vx + 2, 63 + vh, lava[2])
        subj.fill_rect(vx - 1, 63 - vh + 2, vx + 1, 63 + vh - 2, fire[3])
        subj.vline(vx, 63 - vh + 3, 63 + vh - 3, fire[4])

    c.blit(subj.outline())
    c.sparkle(46, 13, fire[4], rgba("#ffffff"), 2)
    c.sparkle(40, 63, fire[4], rgba("#ffffff"), 1)


def draw_cat_twin_crucible(c: Layer) -> None:
    """twin-crucible: two tilted crucibles pouring into two small vials; violet."""
    bg_void(c, seed=810)
    c.radial_glow(40, 56, 38, [rgba("#f0d4ff"), rgba("#7733b8"), rgba("#1b0c2e"), rgba("#0c071c")])

    purp = RAMPS["purple"]
    mag = RAMPS["magenta"]
    steel = RAMPS["steel"]
    brass = FORGE_RAMPS["brass"]
    obs = RAMPS["obsidian"]

    subj = Layer()

    # LEFT tilted iron-and-brass crucible (dramatically angled inward ~40 deg, with side handle & spout!)
    subj.bezier_tapered((10, 24), (5, 32), (12, 38), 2.4, 2.0, brass[2])  # outer handle
    subj.shaded_poly([(8, 24), (26, 14), (37, 30), (19, 44)], steel[:4])
    subj.shaded_poly([(24, 15), (36, 27), (32, 32), (20, 20)], brass[2:])
    subj.shaded_ellipse(30, 24, 8, 4.0, purp[3:], angle_deg=42)
    # RIGHT tilted iron-and-brass crucible (mirrored!)
    subj.bezier_tapered((70, 24), (75, 32), (68, 38), 2.4, 2.0, brass[2])  # outer handle
    subj.shaded_poly([(72, 24), (54, 14), (43, 30), (61, 44)], steel[:4])
    subj.shaded_poly([(56, 15), (44, 27), (48, 32), (60, 20)], brass[2:])
    subj.shaded_ellipse(50, 24, 8, 4.0, purp[3:], angle_deg=-42)

    # TWIN GLOWING VIOLET LIQUID STREAMS curving cleanly down into two small vials!
    subj.bezier_tapered((33, 28), (32, 46), (25, 70), 3.0, 2.0, purp[2])
    subj.bezier_tapered((33, 28), (32, 46), (25, 70), 1.3, 0.8, purp[4])

    subj.bezier_tapered((47, 28), (48, 46), (55, 70), 3.0, 2.0, purp[2])
    subj.bezier_tapered((47, 28), (48, 46), (55, 70), 1.3, 0.8, purp[4])

    # TWO SMALL GLASS VIALS at bottom-left (26, 86) and bottom-right (54, 86) filling with glowing violet!
    for vx in (25, 55):
        # Vial neck
        subj.shaded_poly([(vx - 5, 65), (vx + 5, 65), (vx + 6, 74), (vx - 6, 74)], steel[2:])
        subj.hline(vx - 6, vx + 6, 65, steel[4])
        # Vial round glass bulb
        subj.shaded_ellipse(vx, 86, 12.5, 13.5, steel[1:])
        subj.ellipse(vx, 86, 9.5, 10.5, obs[0])
        # Glowing violet potion inside lower 2/3 of vial
        subj.shaded_ellipse(vx, 89, 9.0, 7.5, purp[2:])
        subj.shaded_ellipse(vx, 86, 7.5, 3.0, mag[3:])
        # Crisp glass specular arc
        subj.line(vx - 7, 80, vx - 7, 88, rgba("#ffffff"))

    c.blit(subj.outline())
    c.sparkle(25, 78, purp[4], rgba("#ffffff"), 1)
    c.sparkle(55, 78, purp[4], rgba("#ffffff"), 1)
    c.sparkle(40, 48, mag[4], rgba("#ffffff"), 1)


def draw_cat_echo_flask(c: Layer) -> None:
    """echo-flask: a round flask with liquid spiralling backwards round a clock hand; teal."""
    bg_dungeon(c, tint="blue", seed=811)
    c.radial_glow(40, 66, 38, [rgba("#c4fbff"), rgba("#278294"), rgba("#0b242c"), rgba("#061018")])

    teal = RAMPS["teal"]
    ice = RAMPS["ice"]
    brass = FORGE_RAMPS["brass"]
    steel = RAMPS["steel"]
    obs = RAMPS["obsidian"]

    subj = Layer()

    # Brass stopper & narrow flask neck at top (y=12..36)
    subj.shaded_poly([(34, 12), (46, 12), (45, 22), (35, 22)], brass[1:])
    subj.shaded_poly([(31, 22), (49, 22), (49, 26), (31, 26)], steel[2:])
    subj.shaded_poly([(33, 26), (47, 26), (49, 40), (31, 40)], steel[1:])

    # HUGE ROUND TEAL GLASS FLASK filling x=11..69, y=38..98!
    cx, cy = 40, 68
    subj.shaded_ellipse(cx, cy, 28, 28, steel[1:])
    subj.shaded_ellipse(cx, cy, 24, 24, [obs[0], teal[0], teal[1]])

    # COUNTER-CLOCKWISE SPIRALLING TEAL LIQUID inside the round flask!
    spiral_pts = []
    for i in range(42):
        t = i / 41.0
        ang = math.radians(30 - t * 500)  # backwards / counter-clockwise!
        rad = 4.0 + t * 18.0
        spiral_pts.append((cx + rad * math.cos(ang), cy + rad * math.sin(ang)))
    subj.stroke_tapered(spiral_pts, 1.5, 4.2, teal[2], steps_per_seg=2)
    subj.stroke_tapered(spiral_pts[8:], 1.0, 2.2, teal[4], steps_per_seg=2)
    # Counter-clockwise arrowhead at outer tail of spiral (upper-left)
    subj.shaded_poly([(20, 52), (28, 45), (30, 56)], ice[3:])

    # Crisp BRASS CLOCK HANDS & tick marks mounted in the center of the flask!
    for deg in range(0, 360, 30):
        a = math.radians(deg)
        subj.disc(cx + 21 * math.cos(a), cy + 21 * math.sin(a), 1.1, brass[3])
    # Minute hand pointing up-left (11 o'clock) & hour hand pointing left (9 o'clock)
    subj.stroke_tapered([(cx, cy), (cx - 12, cy - 14)], 2.4, 1.0, brass[3], steps_per_seg=8)
    subj.stroke_tapered([(cx, cy), (cx - 15, cy + 4)], 2.8, 1.2, brass[2], steps_per_seg=8)
    subj.shaded_ellipse(cx, cy, 3.8, 3.8, brass[2:])
    subj.set(cx - 1, cy - 1, rgba("#ffffff"))

    # Glass specular highlight curve on upper-right rim
    subj.bezier_tapered((56, 48), (63, 58), (62, 72), 1.6, 0.7, rgba("#ffffff"))

    c.blit(subj.outline())
    c.sparkle(cx, cy, brass[4], rgba("#ffffff"), 1)
    c.sparkle(22, 50, teal[4], rgba("#ffffff"), 1)


def draw_cat_core_seed(c: Layer) -> None:
    """core-seed: a mechanical seed cracking open with a tiny glowing reactor core inside and brass sprout; green/gold."""
    bg_venom_cavern(c, seed=812)
    c.radial_glow(40, 62, 38, [rgba("#e0ff9c"), rgba("#2da843"), rgba("#0a291a"), rgba("#06140e")])

    brass = FORGE_RAMPS["brass"]
    cop = EXTRA_RAMPS["copper"]
    emer = RAMPS["emerald"]
    venom = RAMPS["venom"]
    gold = RAMPS["gold"]
    obs = RAMPS["obsidian"]

    subj = Layer()

    # Curled mechanical BRASS-AND-GOLD SPROUT unfurling upward from the cracked seed (distinct from coat-growth)!
    subj.bezier_tapered((40, 52), (37, 34), (40, 15), 3.6, 2.0, brass[2])
    subj.bezier_tapered((40, 51), (38, 34), (40, 16), 1.5, 0.8, brass[4])
    # Curled clockwork brass leaf-tendrils with bright emerald jewel inlays
    subj.bezier_tapered((38, 36), (18, 34), (20, 18), 4.0, 1.5, brass[2])
    subj.bezier_tapered((37, 35), (20, 33), (21, 20), 1.8, 0.6, gold[4])
    subj.disc(22, 23, 3.2, venom[3])
    subj.bezier_tapered((42, 32), (62, 30), (60, 14), 4.0, 1.5, brass[2])
    subj.bezier_tapered((43, 31), (60, 29), (59, 16), 1.8, 0.6, gold[4])
    subj.disc(58, 19, 3.2, venom[3])
    # Glowing emerald-gold mechanical bud at crown
    subj.shaded_ellipse(40, 14, 4.5, 5.0, gold[2:])
    subj.disc(40, 14, 2.2, venom[4])

    # LARGE MECHANICAL BRASS-AND-COPPER SEED POD cracking open in lower half (x=14..66, y=46..102)!
    # Glowing dark-green interior cavity
    subj.shaded_ellipse(40, 72, 22, 24, [obs[0], emer[0], emer[1]])
    # Left cracked brass shell half (tilted open to left)
    subj.shaded_poly([(15, 56), (34, 48), (30, 68), (38, 96), (22, 92), (12, 74)], brass[:4])
    draw_rivets(subj, [(18, 64), (20, 78), (28, 88)], brass[4], obs[0])
    # Right cracked brass shell half (tilted open to right)
    subj.shaded_poly([(65, 56), (46, 48), (50, 68), (42, 96), (58, 92), (68, 74)], cop[:4])
    draw_rivets(subj, [(62, 64), (60, 78), (52, 88)], gold[4], obs[0])

    # TINY RADIANT REACTOR CORE glowing inside the open seed cavity (cx=40, cy=72)!
    subj.disc(40, 72, 11.5, venom[2])
    subj.disc(40, 72, 8.5, venom[3])
    subj.disc(40, 72, 5.2, gold[4])
    subj.disc(40, 72, 2.5, rgba("#ffffff"))
    # Mini brass containment ring around the core
    for deg in range(0, 360, 45):
        a = math.radians(deg)
        subj.disc(40 + 10 * math.cos(a), 72 + 10 * math.sin(a), 1.6, brass[3])

    c.blit(subj.outline())
    c.sparkle(40, 72, venom[4], rgba("#ffffff"), 2)
    c.sparkle(42, 14, gold[4], rgba("#ffffff"), 1)


def draw_cat_gold_press(c: Layer) -> None:
    """gold-press: heavy screw press squeezing a coin stack which gleams; gold."""
    bg_dungeon(c, tint="purple", seed=813)
    c.radial_glow(40, 72, 38, [rgba("#fff6b3"), rgba("#ffd042"), rgba("#2d1854"), rgba("#0e081c")])

    steel = RAMPS["steel"]
    gold = RAMPS["gold"]
    brass = FORGE_RAMPS["brass"]
    obs = RAMPS["obsidian"]

    subj = Layer()

    # Heavy cast-iron SCREW PRESS FRAME (tall twin pillars + arch + base bed)
    # Solid anvil base at bottom (y=88..100)
    subj.shaded_poly([(10, 88), (70, 88), (72, 100), (8, 100)], steel[:4])
    # Left & right vertical press pillars
    subj.shaded_poly([(12, 34), (21, 34), (21, 90), (12, 90)], steel[:4])
    subj.shaded_poly([(59, 34), (68, 34), (68, 90), (59, 90)], steel[:4])
    # Top crosshead beam
    subj.shaded_poly([(10, 28), (70, 28), (70, 38), (10, 38)], steel[1:])
    draw_rivets(subj, [(16, 33), (64, 33), (16, 94), (64, 94)], steel[4], obs[0])

    # HUGE HORIZONTAL T-BAR CRANK WHEEL at top (y=12..20) with brass counterweight balls!
    subj.shaded_poly([(14, 14), (66, 14), (66, 20), (14, 20)], brass[1:])
    subj.shaded_ellipse(13, 17, 5.0, 5.0, brass[2:])
    subj.shaded_ellipse(67, 17, 5.0, 5.0, brass[2:])
    # Central threaded iron SCREW SHAFT driving straight down!
    subj.shaded_poly([(35, 18), (45, 18), (45, 56), (35, 56)], steel[1:])
    for ty in range(22, 54, 4):
        subj.line(35, ty, 45, ty + 2, obs[0])
        subj.line(36, ty - 1, 44, ty + 1, steel[4])

    # Heavy press platen squeezing down onto the coin stack (y=54..62)
    subj.shaded_poly([(23, 54), (57, 54), (57, 62), (23, 62)], steel[1:])
    subj.hline(24, 56, 55, steel[4])

    # GLEAMING STACK OF GOLD COINS being compressed between platen & base (y=62..88)!
    for cy in (84, 78, 72, 66):
        subj.shaded_ellipse(40, cy, 15, 5.0, gold[1:])
        subj.hline(27, 53, cy - 1, gold[4])
        subj.hline(28, 52, cy + 2, gold[0])

    # Dramatic golden gleam rays bursting horizontally from the squeezed coin stack!
    draw_star_burst(subj, 40, 74, 18, 3.5, gold[3], rgba("#ffffff"))

    c.blit(subj.outline())
    c.sparkle(40, 74, gold[4], rgba("#ffffff"), 2)
    c.sparkle(25, 72, gold[4], rgba("#ffffff"), 1)
    c.sparkle(55, 72, gold[4], rgba("#ffffff"), 1)


def draw_cat_pattern_blueprint(c: Layer) -> None:
    """pattern-blueprint: unrolled blueprint sheet with five card outlines linked by lines, compass on top; blueprint blue."""
    bg_dungeon(c, tint="blue", seed=814)
    c.radial_glow(40, 58, 40, [rgba("#5ca3ff"), rgba("#10326e"), rgba("#081938")])

    bp = FORGE_RAMPS["blueprint"]
    brass = FORGE_RAMPS["brass"]
    ice = RAMPS["ice"]
    obs = RAMPS["obsidian"]

    subj = Layer()

    # Large UNROLLED BLUEPRINT SHEET filling x=10..70, y=14..104!
    subj.shaded_poly([(12, 20), (68, 20), (68, 96), (12, 96)], bp[:4])
    # Subtle drafting grid lines on the blueprint
    for gx in range(18, 66, 8):
        subj.vline(gx, 22, 94, bp[1])
    for gy in range(28, 92, 8):
        subj.hline(14, 66, gy, bp[1])
    # Curled paper scroll cylinders at top & bottom of blueprint
    subj.shaded_poly([(8, 14), (72, 14), (72, 23), (8, 23)], bp[2:])
    subj.hline(10, 70, 16, bp[4])
    subj.shaded_poly([(8, 94), (72, 94), (72, 103), (8, 103)], bp[1:])
    subj.hline(10, 70, 96, bp[3])

    # FIVE CRISP WHITE CARD OUTLINES arranged in a pentagon/V-constellation & linked by glowing lines!
    nodes = [(23, 44), (57, 44), (40, 58), (25, 80), (55, 80)]
    edges = [(0, 1), (0, 2), (1, 2), (2, 3), (2, 4), (3, 4)]
    for i, j in edges:
        subj.line(nodes[i][0], nodes[i][1], nodes[j][0], nodes[j][1], ice[3], r=1)
        subj.line(nodes[i][0], nodes[i][1], nodes[j][0], nodes[j][1], rgba("#ffffff"))
    for nx, ny in nodes:
        subj.fill_rect(nx - 6, ny - 8, nx + 6, ny + 8, bp[2])
        # Crisp white card outline rectangle
        subj.hline(nx - 6, nx + 6, ny - 8, rgba("#ffffff"))
        subj.hline(nx - 6, nx + 6, ny + 8, rgba("#ffffff"))
        subj.vline(nx - 6, ny - 8, ny + 8, rgba("#ffffff"))
        subj.vline(nx + 6, ny - 8, ny + 8, rgba("#ffffff"))
        subj.disc(nx, ny, 2.0, ice[4])

    # Gleaming BRASS DRAFTING COMPASS resting diagonally across the top of the blueprint!
    # Compass hinge head at (46, 22)
    subj.stroke_tapered([(46, 22), (28, 48)], 2.6, 1.0, brass[2], steps_per_seg=8)
    subj.stroke_tapered([(46, 22), (62, 46)], 2.6, 1.0, brass[3], steps_per_seg=8)
    subj.line(35, 36, 55, 36, brass[4])  # crossbar
    subj.shaded_ellipse(46, 21, 5.0, 5.0, brass[2:])
    subj.shaded_poly([(44, 10), (48, 10), (48, 17), (44, 17)], brass[2:])

    c.blit(subj.outline())
    c.sparkle(40, 58, ice[4], rgba("#ffffff"), 1)
    c.sparkle(46, 20, brass[4], rgba("#ffffff"), 1)


def draw_cat_black_sun(c: Layer) -> None:
    """black-sun: black sun disc with blazing corona and thin brass orrery rings; black/gold (legendary, most spectacular)."""
    bg_void(c, seed=815)
    c.radial_glow(40, 58, 42, [rgba("#fff6b3"), rgba("#ffd042"), rgba("#854f12"), rgba("#0d0b14")])

    gold = RAMPS["gold"]
    fire = RAMPS["fire"]
    brass = FORGE_RAMPS["brass"]
    obs = RAMPS["obsidian"]

    # Back halves of 3 thin tilted brass orrery rings
    back_rings = Layer()
    cx, cy = 40, 58
    for rx, ry, ang in ((34, 12, -26), (34, 12, 26), (14, 38, 6)):
        rad = math.radians(ang)
        ca, sa = math.cos(rad), math.sin(rad)
        for deg in range(180, 360, 4):
            a = math.radians(deg)
            lx, ly = rx * math.cos(a), ry * math.sin(a)
            x, y = cx + lx * ca - ly * sa, cy + lx * sa + ly * ca
            back_rings.disc(x, y, 1.1, brass[2])
    c.blit(back_rings)

    subj = Layer()

    # SPECTACULAR BLAZING CORONA FLARES erupting radially around the black sun!
    for i in range(16):
        a = math.radians(i * 22.5)
        r_tip = 33 if i % 2 == 0 else 25
        x0, y0 = cx + 14 * math.cos(a), cy + 14 * math.sin(a)
        xt, yt = cx + r_tip * math.cos(a), cy + r_tip * math.sin(a)
        a_l, a_r = a - 0.16, a + 0.16
        xl, yl = cx + 16 * math.cos(a_l), cy + 16 * math.sin(a_l)
        xr, yr = cx + 16 * math.cos(a_r), cy + 16 * math.sin(a_r)
        subj.poly([(xl, yl), (xt, yt), (xr, yr)], fire[3] if i % 2 == 0 else gold[2])
        subj.line(int(x0), int(y0), int(xt), int(yt), gold[4])

    # Blazing white-gold inner eclipse halo ring
    subj.disc(cx, cy, 19.5, gold[3])
    subj.disc(cx, cy, 17.5, gold[4])
    subj.disc(cx, cy, 16.0, rgba("#ffffff"))

    # PITCH-BLACK SUN DISC in dead center!
    subj.disc(cx, cy, 14.0, rgba("#050408"))
    # Subtle dark violet eclipse sheen crescent on inner edge
    for deg in range(120, 230, 8):
        a = math.radians(deg)
        subj.set(int(cx + 12.5 * math.cos(a)), int(cy + 12.5 * math.sin(a)), obs[3])

    # Front halves of the 3 thin gleaming brass orrery rings + tiny planetary beads!
    for idx, (rx, ry, ang) in enumerate(((34, 12, -26), (34, 12, 26), (14, 38, 6))):
        rad = math.radians(ang)
        ca, sa = math.cos(rad), math.sin(rad)
        for deg in range(0, 182, 3):
            a = math.radians(deg)
            lx, ly = rx * math.cos(a), ry * math.sin(a)
            x, y = cx + lx * ca - ly * sa, cy + lx * sa + ly * ca
            subj.disc(x, y, 1.15, gold[3] if deg % 2 == 0 else gold[4])
        # Tiny brass orrery planet bead on each ring
        ba = math.radians(40 + idx * 55)
        bx, by = rx * math.cos(ba), ry * math.sin(ba)
        px, py = cx + bx * ca - by * sa, cy + bx * sa + by * ca
        subj.shaded_ellipse(px, py, 3.0, 3.0, gold[2:])
        subj.set(int(px - 1), int(py - 1), rgba("#ffffff"))

    c.blit(subj.outline())
    for sx, sy in ((40, 24), (40, 92), (12, 46), (68, 70)):
        c.sparkle(sx, sy, gold[4], rgba("#ffffff"), 2)


def draw_cat_plating_forge(c: Layer) -> None:
    """plating-forge: a gear-shaped core dipped by tongs in molten rainbow metal; prismatic."""
    bg_void(c, seed=816)
    c.radial_glow(40, 74, 40, [rgba("#ff85db"), rgba("#59c7d4"), rgba("#ffd042"), rgba("#1b0c2e")])

    steel = RAMPS["steel"]
    mag = RAMPS["magenta"]
    ice = RAMPS["ice"]
    gold = RAMPS["gold"]
    emer = RAMPS["emerald"]
    fire = RAMPS["fire"]
    obs = RAMPS["obsidian"]

    subj = Layer()

    # Heavy crucible VAT in lower half filled with MOLTEN PRISMATIC RAINBOW METAL (y=66..104)!
    subj.shaded_poly([(10, 72), (70, 72), (65, 102), (15, 102)], steel[:4])
    subj.shaded_ellipse(40, 72, 30, 11, steel[1:])
    # Molten prismatic rainbow surface bands!
    subj.ellipse(40, 72, 26, 8.5, mag[3])
    subj.ellipse(40, 72, 21, 6.8, gold[3])
    subj.ellipse(40, 72, 15, 5.0, emer[3])
    subj.ellipse(40, 72, 9, 3.2, ice[4])
    subj.ellipse(40, 72, 4, 1.8, rgba("#ffffff"))

    # HEAVY BLACKSMITH TONGS reaching down from upper-left gripping the gear core!
    subj.stroke_tapered([(9, 10), (34, 34), (27, 50)], 3.8, 2.4, steel[2], steps_per_seg=8)
    subj.stroke_tapered([(22, 9), (34, 34), (50, 48)], 3.8, 2.4, steel[1], steps_per_seg=8)
    subj.disc(34, 34, 3.4, gold[3])  # brass tongs pivot rivet

    # GEAR-SHAPED REACTOR CORE with crisp dark outline being dipped halfway into molten rainbow bath!
    gl = Layer()
    draw_gear(gl, 40, 55, 19, 14, 8, steel[:4], hole_r=6.0, hole_col=ice[4], angle_off=22)
    # Iridescent rainbow molten coating dripping off the dipped lower teeth of the gear!
    gl.shaded_poly([(24, 60), (56, 60), (52, 71), (28, 71)], mag[3:])
    gl.hline(27, 53, 64, gold[4])
    gl.hline(30, 50, 68, ice[4])
    subj.blit(gl.outline())
    # Prismatic splashes flying up around the dipping point
    for px, py, col in ((18, 58, mag[4]), (62, 56, ice[4]), (23, 50, gold[4]), (57, 48, emer[4])):
        subj.disc(px, py, 2.4, col)

    c.blit(subj.outline())
    c.sparkle(40, 58, ice[4], rgba("#ffffff"), 2)
    c.sparkle(22, 64, mag[4], rgba("#ffffff"), 1)
    c.sparkle(58, 64, gold[4], rgba("#ffffff"), 1)


def draw_cat_core_mold(c: Layer) -> None:
    """core-mold: two mirrored halves of a mould with a legendary core glowing between them; crimson/gold (legendary)."""
    bg_volcanic(c, seed=817)
    c.radial_glow(40, 58, 42, [rgba("#fff6b3"), rgba("#ff475c"), rgba("#6b1024"), rgba("#14070d")])

    crim = RAMPS["crimson"]
    gold = RAMPS["gold"]
    fire = RAMPS["fire"]
    obs = RAMPS["obsidian"]

    # Vertical radiant energy beams shooting up and down from the gap between mould halves!
    beams = Layer()
    beams.poly([(35, 8), (45, 8), (48, 110), (32, 110)], rgba("#6b1024"))
    beams.poly([(37, 10), (43, 10), (45, 108), (35, 108)], rgba("#ff912b"))
    beams.poly([(39, 12), (41, 12), (42, 106), (38, 106)], rgba("#fff6b3"))
    c.blit(beams)

    subj = Layer()

    # LEFT ORNATE MIRRORED MOULD HALF (x=8..31, y=22..96)
    subj.shaded_poly([(10, 26), (30, 20), (30, 98), (10, 92)], crim[:4])
    # Gold ornate border & corner filigree on left mould
    subj.hline(11, 29, 24, gold[3])
    subj.hline(11, 29, 94, gold[2])
    subj.vline(29, 22, 96, gold[4])
    # Recessed semicircular mould cavity facing center
    subj.shaded_ellipse(30, 59, 9, 16, [obs[0], crim[1], gold[3]])
    draw_rivets(subj, [(15, 32), (15, 59), (15, 86)], gold[4], obs[0])

    # RIGHT ORNATE MIRRORED MOULD HALF (x=49..72, y=22..96)
    subj.shaded_poly([(70, 26), (50, 20), (50, 98), (70, 92)], crim[:4])
    subj.hline(51, 69, 24, gold[3])
    subj.hline(51, 69, 94, gold[2])
    subj.vline(51, 22, 96, gold[4])
    subj.shaded_ellipse(50, 59, 9, 16, [obs[0], crim[1], gold[3]])
    draw_rivets(subj, [(65, 32), (65, 59), (65, 86)], gold[4], obs[0])

    # BLINDINGLY RADIANT LEGENDARY REACTOR CORE floating between the two halves!
    core_l = Layer()
    draw_gear(core_l, 40, 59, 15, 11.2, 8, gold[1:], hole_r=6.2, hole_col=crim[3], angle_off=22)
    core_l.disc(40, 59, 6.2, fire[3])
    core_l.disc(40, 59, 3.8, gold[4])
    core_l.disc(40, 59, 2.0, rgba("#ffffff"))
    subj.blit(core_l.outline())

    c.blit(subj.outline())
    c.sparkle(40, 59, gold[4], rgba("#ffffff"), 3)
    c.sparkle(40, 20, fire[4], rgba("#ffffff"), 1)
    c.sparkle(40, 98, fire[4], rgba("#ffffff"), 1)


def draw_cat_coat_lucky(c: Layer) -> None:
    """coat-lucky: coat family (use draw_blank_coat_card), four-leaf clover glow and sparkles; green."""
    bg_venom_cavern(c, seed=818)
    c.radial_glow(40, 44, 38, [rgba("#ccffe4"), rgba("#209e70"), rgba("#09261e"), rgba("#06140e")])

    emer = RAMPS["emerald"]
    venom = RAMPS["venom"]
    gold = RAMPS["gold"]

    subj = Layer()
    draw_blank_coat_card(subj, emer)

    # Radiant lucky aura spilling down onto the blank card
    subj.shaded_ellipse(40, 78, 16, 8, venom[2:])
    subj.disc(40, 78, 6.0, emer[4])

    # BIG LUSH FOUR-LEAF CLOVER hovering & glowing above the card (cx=40, cy=40)!
    cx, cy = 40, 40
    # Curved stem trailing down toward the card
    subj.bezier_tapered((cx, cy + 4), (cx + 2, cy + 20), (cx - 6, cy + 32), 3.0, 1.5, emer[2])
    subj.bezier_tapered((cx, cy + 4), (cx + 1, cy + 19), (cx - 5, cy + 30), 1.2, 0.6, venom[4])

    # 4 crisp heart-shaped clover leaves arranged diagonally (NE, SE, SW, NW) with clean dark separation!
    for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
        ll = Layer()
        lx, ly = cx + sx * 12, cy + sy * 12
        ll.shaded_ellipse(lx + sx * 2, ly - sy * 2, 7.2, 7.2, venom[1:])
        ll.shaded_ellipse(lx - sx * 2, ly + sy * 2, 7.2, 7.2, emer[1:])
        ll.shaded_poly([(cx, cy), (lx + sx * 3, ly - sy * 3), (lx + sx * 4, ly + sy * 4), (lx - sx * 3, ly + sy * 3)], venom[2:])
        ll.line(cx, cy, lx, ly, venom[4])
        subj.blit(ll.outline())

    # Brass-and-gold filigree lucky hub at center of the 4 leaves
    subj.shaded_ellipse(cx, cy, 4.5, 4.5, gold[2:])
    subj.disc(cx, cy, 2.0, rgba("#ffffff"))

    c.blit(subj.outline())
    # Abundant lucky golden-green sparkles!
    c.sparkle(16, 20, gold[4], rgba("#ffffff"), 2)
    c.sparkle(64, 22, venom[4], rgba("#ffffff"), 2)
    c.sparkle(14, 56, emer[4], rgba("#ffffff"), 1)
    c.sparkle(65, 58, gold[4], rgba("#ffffff"), 1)
    c.sparkle(40, 78, venom[4], rgba("#ffffff"), 2)


# ═════════════════════════════════════════════════════════════════════════════
# 15 NEW CORES
# ═════════════════════════════════════════════════════════════════════════════

def draw_core_ash_collector(c: Layer) -> None:
    """ash-collector [rare] +x0.25 mult: hooded golem scooping glowing ashes of burnt cards into an urn."""
    bg_volcanic(c, seed=821)
    c.radial_glow(40, 68, 36, [rgba("#ff912b"), rgba("#781422"), rgba("#17161c"), rgba("#0d0b14")])

    ash = EXTRA_RAMPS["ash"]
    obs = RAMPS["obsidian"]
    brass = FORGE_RAMPS["brass"]
    fire = RAMPS["fire"]
    lava = RAMPS["lava"]

    subj = Layer()

    # Massive hunched HOODED GOLEM shoulders & tattered cloak (x=10..70, y=14..88)
    subj.shaded_poly([(12, 88), (10, 44), (24, 26), (56, 26), (70, 44), (68, 88)], ash[:4])
    # Pointed dark iron-cloth hood crowning top-center
    subj.shaded_poly([(20, 42), (24, 18), (40, 10), (56, 18), (60, 42)], obs[1:])
    # Deep pitch-black hood opening + two blazing orange-amber golem eyes!
    subj.shaded_ellipse(40, 32, 12, 11, obs[:2])
    subj.disc(35, 32, 2.6, fire[3])
    subj.disc(45, 32, 2.6, fire[3])
    subj.set(35, 32, fire[4])
    subj.set(45, 32, fire[4])

    # Broad heavy stone/iron golem forearms scooping inward from left & right!
    subj.shaded_poly([(10, 50), (28, 54), (32, 68), (14, 68)], ash[1:])
    subj.shaded_poly([(70, 50), (52, 54), (48, 68), (66, 68)], ash[1:])

    # Glowing orange-white ASHES & charred burnt card fragment falling from hands into the urn!
    bc = Layer()
    draw_mini_card(bc, 40, 56, 13, 17, 16, RAMPS["bone"][1:], fire[3])
    subj.blit(bc.outline())
    subj.shaded_poly([(24, 54), (35, 52), (39, 61), (28, 62)], fire[2:])
    subj.shaded_poly([(56, 54), (45, 52), (41, 61), (52, 62)], fire[2:])
    for ax, ay in ((36, 62), (44, 62), (40, 59), (38, 66), (42, 66)):
        subj.disc(ax, ay, 2.2, fire[4])

    # Chunky ornate BRASS ASH URN centered in lower half (x=24..56, y=64..96)!
    subj.shaded_ellipse(40, 82, 15, 13, brass[:4])
    subj.shaded_poly([(31, 65), (49, 65), (52, 74), (28, 74)], brass[1:])
    subj.shaded_ellipse(40, 66, 11, 3.8, brass[2:])
    # Glowing ember ash mound brimming at the urn's mouth!
    subj.shaded_ellipse(40, 66, 8.5, 3.0, fire[3:])
    subj.disc(40, 65, 3.0, fire[4])
    # Decorative urn band
    subj.hline(27, 53, 82, lava[2])
    subj.hline(28, 52, 83, brass[4])

    c.blit(subj.outline())
    c.sparkle(40, 64, fire[4], rgba("#ffffff"), 2)
    c.sparkle(35, 32, fire[4], rgba("#ffffff"), 1)


def draw_core_cell_vat(c: Layer) -> None:
    """cell-vat [uncommon] +x0.1 mult: glass growth tank with a curled card-creature inside, bubbles."""
    bg_venom_cavern(c, seed=822)
    c.radial_glow(40, 54, 36, [rgba("#5ce09e"), rgba("#278294"), rgba("#09261e"), rgba("#06140e")])

    brass = FORGE_RAMPS["brass"]
    steel = RAMPS["steel"]
    teal = RAMPS["teal"]
    emer = RAMPS["emerald"]
    venom = RAMPS["venom"]
    bone = RAMPS["bone"]
    obs = RAMPS["obsidian"]

    subj = Layer()

    # Tall cylindrical BRASS-CAPPED GLASS GROWTH TANK (x=15..65, y=14..94)!
    # Glass cylinder body filled with luminous emerald-teal nutrient fluid
    subj.shaded_poly([(18, 22), (62, 22), (62, 86), (18, 86)], teal[:4])
    subj.fill_rect(22, 25, 58, 83, teal[1])
    subj.fill_rect(26, 26, 54, 82, emer[2])

    # Curled-up cute glowing CARD-CREATURE sleeping inside the tank (cx=40, cy=56) with crisp outline!
    cr = Layer()
    cr.bezier_tapered((30, 44), (54, 46), (48, 70), 8.2, 6.8, bone[2])
    cr.bezier_tapered((31, 44), (52, 46), (47, 68), 5.2, 4.2, bone[4])
    cr.shaded_ellipse(34, 52, 10, 9, bone[2:])
    cr.shaded_ellipse(30, 53, 2.6, 2.6, obs[0])
    cr.shaded_ellipse(38, 53, 2.6, 2.6, obs[0])
    cr.set(30, 52, venom[4])
    cr.set(38, 52, venom[4])
    cr.disc(48, 56, 3.8, venom[3])
    cr.set(48, 55, rgba("#ffffff"))
    subj.blit(cr.outline())

    # Rising translucent bubbles around the creature
    for bx, by, br in ((27, 36, 3.0), (52, 34, 3.6), (28, 74, 2.6), (51, 76, 2.2), (42, 30, 2.0)):
        subj.disc(bx, by, br, emer[4])
        subj.disc(bx + 0.5, by + 0.5, max(0.8, br - 1.1), teal[2])
        subj.set(int(bx - 1), int(by - 1), rgba("#ffffff"))

    # Crisp vertical glass reflections
    subj.vline(21, 26, 82, rgba("#c4fbff"))
    subj.vline(22, 28, 78, rgba("#ffffff"))

    # Heavy riveted BRASS TOP & BOTTOM VAT CAPS + side pressure tubes
    subj.shaded_poly([(13, 14), (67, 14), (65, 25), (15, 25)], brass[1:])
    subj.shaded_poly([(13, 83), (67, 83), (69, 94), (11, 94)], brass[:4])
    subj.shaded_poly([(32, 10), (48, 10), (48, 15), (32, 15)], steel[2:])
    draw_rivets(subj, [(18, 19), (40, 19), (61, 19), (18, 88), (40, 88), (61, 88)], brass[4], obs[0])

    c.blit(subj.outline())
    c.sparkle(22, 32, rgba("#c4fbff"), rgba("#ffffff"), 1)
    c.sparkle(48, 56, venom[4], rgba("#ffffff"), 1)


def draw_core_medicine_rack(c: Layer) -> None:
    """medicine-rack [uncommon] no badge: grinning apothecary cabinet with many little vial drawers, one open and glowing."""
    bg_dungeon(c, tint="purple", seed=823)
    c.radial_glow(40, 58, 38, [rgba("#59c7d4"), rgba("#8c4e27"), rgba("#1b0c2e"), rgba("#0e081c")])

    brown = RAMPS["brown"]
    brass = FORGE_RAMPS["brass"]
    teal = RAMPS["teal"]
    fire = RAMPS["fire"]
    mag = RAMPS["magenta"]
    venom = RAMPS["venom"]
    obs = RAMPS["obsidian"]

    subj = Layer()

    # Tall chunky wooden-and-brass APOTHECARY CABINET filling x=12..68, y=14..104!
    # Ornate arched cornice crown at top
    subj.shaded_poly([(10, 16), (40, 10), (70, 16), (68, 24), (12, 24)], brown[1:])
    subj.hline(12, 68, 22, brass[3])
    # Main cabinet body + stubby carved feet
    subj.shaded_poly([(13, 24), (67, 24), (67, 98), (13, 98)], brown[:4])
    subj.shaded_poly([(15, 98), (24, 98), (22, 106), (16, 106)], brown[1:])
    subj.shaded_poly([(56, 98), (65, 98), (64, 106), (58, 106)], brown[1:])

    # LIVING CABINET FACE!
    # Two mischievous glowing amber lens-eyes under brass eyebrows in upper cabinet panel!
    subj.shaded_poly([(19, 28), (37, 32), (35, 39), (19, 37)], obs[0])
    subj.shaded_poly([(61, 28), (43, 32), (45, 39), (61, 37)], obs[0])
    subj.disc(28, 34, 3.2, fire[3])
    subj.disc(52, 34, 3.2, fire[3])
    subj.set(27, 33, rgba("#ffffff"))
    subj.set(51, 33, rgba("#ffffff"))

    # Grid of many little apothecary VIAL DRAWERS (3 columns x 3 rows below eyes)!
    drawer_cols = [18, 34, 50]
    drawer_rows = [44, 62, 80]
    for r_idx, dy in enumerate(drawer_rows):
        for c_idx, dx in enumerate(drawer_cols):
            if r_idx == 1 and c_idx == 1:
                continue  # middle drawer is pulled WIDE OPEN & glowing!
            subj.shaded_poly([(dx, dy), (dx + 12, dy), (dx + 12, dy + 13), (dx, dy + 13)], brown[1:])
            subj.hline(dx + 1, dx + 11, dy + 1, brown[3])
            # Little brass drawer pull knob
            subj.fill_rect(dx + 5, dy + 6, dx + 7, dy + 8, brass[3])

    # WIDE CHEEKY GRIN formed by the middle-row drawer slot + pulled-out GLOWING VIAL DRAWER!
    # Dark grinning mouth recess behind the open drawer
    subj.fill_rect(26, 56, 54, 72, obs[0])
    # Cheeky white-brass teeth along upper lip of grin
    for tx in (30, 36, 42, 48):
        subj.fill_rect(tx, 57, tx + 3, 60, RAMPS["bone"][4])
    # Pulled-out middle drawer projecting forward, overflowing with glowing cyan/magenta/green vials!
    subj.shaded_poly([(28, 64), (52, 64), (56, 77), (24, 77)], brown[2:])
    subj.fill_rect(37, 70, 43, 73, brass[3])  # brass handle
    # 3 tiny glowing potion vials standing inside the open drawer!
    for vx, ramp in ((33, teal), (40, venom), (47, mag)):
        subj.shaded_poly([(vx - 2, 57), (vx + 2, 57), (vx + 3, 66), (vx - 3, 66)], ramp[2:])
        subj.set(vx - 1, 59, rgba("#ffffff"))

    c.blit(subj.outline())
    c.sparkle(40, 56, teal[4], rgba("#ffffff"), 2)
    c.sparkle(33, 58, venom[4], rgba("#ffffff"), 1)
    c.sparkle(47, 58, mag[4], rgba("#ffffff"), 1)


def draw_core_distiller(c: Layer) -> None:
    """distiller [uncommon] no badge: alembic still with a face, lightning going in and a drop coming out into a vial."""
    bg_storm(c, seed=824)
    c.radial_glow(36, 60, 38, [rgba("#ffe033"), rgba("#b8572a"), rgba("#191e42"), rgba("#0d0f24")])

    cop = EXTRA_RAMPS["copper"]
    brass = FORGE_RAMPS["brass"]
    volt = RAMPS["volt"]
    ice = RAMPS["ice"]
    steel = RAMPS["steel"]
    obs = RAMPS["obsidian"]

    subj = Layer()

    # Jagged YELLOW LIGHTNING BOLT striking straight down into top of alembic dome!
    bolt = [(24, 8), (34, 18), (28, 22), (36, 33)]
    subj.stroke_tapered(bolt, 3.5, 1.8, volt[2], steps_per_seg=6)
    subj.stroke_tapered(bolt, 1.8, 0.8, volt[4], steps_per_seg=6)

    # Round COPPER ALEMBIC STILL boiler body on left-center (cx=34, cy=66, r=21)!
    # Domed alembic cap + curved swan-neck condenser pipe arching right!
    subj.shaded_ellipse(34, 44, 12, 10, cop[1:])
    subj.bezier_tapered((38, 36), (62, 28), (62, 58), 4.5, 2.2, brass[2])
    subj.bezier_tapered((38, 35), (61, 27), (61, 57), 1.8, 0.8, brass[4])

    # Main round copper belly + iron tripod stand
    subj.shaded_poly([(18, 84), (24, 84), (20, 104), (14, 104)], steel[:4])
    subj.shaded_poly([(44, 84), (50, 84), (54, 104), (48, 104)], steel[:4])
    subj.shaded_ellipse(34, 68, 21, 21, cop)
    subj.hline(14, 54, 54, brass[2])
    draw_rivets(subj, [(18, 54), (26, 54), (42, 54), (50, 54)], brass[4], obs[0])

    # CHEEKY FACE on the copper boiler belly!
    # Big round goggle-lens eyes
    subj.shaded_ellipse(26, 64, 5.5, 5.5, brass[1:])
    subj.shaded_ellipse(42, 64, 5.5, 5.5, brass[1:])
    subj.disc(26, 64, 3.2, volt[3])
    subj.disc(42, 64, 3.2, volt[3])
    subj.set(25, 63, rgba("#ffffff"))
    subj.set(41, 63, rgba("#ffffff"))
    # Grinning riveted mouth
    subj.poly([(24, 74), (44, 74), (41, 81), (27, 81)], obs[0])
    subj.hline(26, 42, 76, brass[4])

    # Brilliant GLOWING DROP falling from swan-neck tip (62, 60) into a tiny glass vial at bottom-right!
    subj.shaded_poly([(62, 64), (66, 72), (62, 75), (58, 72)], ice[2:])
    subj.set(61, 70, rgba("#ffffff"))

    # Small glass collection vial at bottom-right (62, 92)
    subj.shaded_poly([(58, 79), (66, 79), (66, 85), (58, 85)], steel[2:])
    subj.shaded_ellipse(62, 94, 9.5, 10.0, steel[1:])
    subj.shaded_ellipse(62, 96, 7.0, 6.5, ice[2:])
    subj.line(56, 90, 56, 96, rgba("#ffffff"))

    c.blit(subj.outline())
    c.sparkle(36, 33, volt[4], rgba("#ffffff"), 2)
    c.sparkle(62, 71, ice[4], rgba("#ffffff"), 1)


def draw_core_eternal_flask(c: Layer) -> None:
    """eternal-flask [legendary] no badge: ornate ouroboros snake coiled round an ever-full golden flask."""
    bg_void(c, seed=825)
    c.radial_glow(40, 58, 42, [rgba("#fff6b3"), rgba("#ffd042"), rgba("#125944"), rgba("#0c071c")])

    gold = RAMPS["gold"]
    emer = RAMPS["emerald"]
    venom = RAMPS["venom"]
    brass = FORGE_RAMPS["brass"]
    obs = RAMPS["obsidian"]

    subj = Layer()

    # EVER-FULL GOLDEN ALCHEMY FLASK in dead center (cx=40, cy=60)!
    # Flask neck & flared golden lip overflowing with radiant liquid gold
    subj.shaded_poly([(33, 30), (47, 30), (49, 44), (31, 44)], gold[1:])
    subj.shaded_ellipse(40, 30, 10, 3.8, gold[2:])
    subj.shaded_ellipse(40, 29, 7, 2.5, rgba("#ffffff"))
    # Round gleaming golden flask body
    subj.shaded_ellipse(40, 60, 17, 18, gold)
    subj.shaded_ellipse(40, 60, 12, 13, gold[2:])
    subj.disc(37, 56, 5.0, gold[4])
    subj.disc(36, 55, 2.2, rgba("#ffffff"))
    # Overflowing golden liquid ribbon dripping down flask neck
    subj.bezier_tapered((46, 31), (50, 40), (46, 50), 2.5, 1.2, gold[4])

    # ORNATE EMERALD-AND-GOLD OUROBOROS SERPENT coiled in a full circle around the flask (r=27)!
    cx, cy = 40, 58
    ring_pts = []
    for deg in range(-70, 285, 12):
        a = math.radians(deg)
        ring_pts.append((cx + 26 * math.cos(a), cy + 31 * math.sin(a)))
    subj.stroke_tapered(ring_pts, 5.5, 2.6, emer[1], steps_per_seg=4)
    subj.stroke_tapered(ring_pts, 3.2, 1.4, venom[3], steps_per_seg=4)

    # Golden scale ridges & brass belly bands along the ouroboros coil
    for deg in range(0, 360, 30):
        a = math.radians(deg)
        sx, sy = cx + 26 * math.cos(a), cy + 31 * math.sin(a)
        subj.disc(sx, sy, 2.0, gold[3])

    # Fierce ornate SERPENT HEAD at top-center (36, 20) biting its own golden tail tip!
    subj.shaded_ellipse(36, 20, 9.5, 7.5, emer[1:])
    # Golden crest horns on serpent head
    subj.shaded_poly([(28, 16), (20, 10), (32, 13)], gold[2:])
    subj.shaded_poly([(32, 22), (24, 24), (32, 25)], gold[2:])
    # Glowing golden-white serpent eye
    subj.disc(36, 18, 2.5, gold[4])
    subj.set(36, 18, obs[0])
    # Open jaws biting the tail tip on right (46, 20)
    subj.shaded_poly([(42, 16), (52, 18), (50, 25), (42, 24)], emer[2:])
    subj.disc(48, 20, 2.2, gold[4])

    c.blit(subj.outline())
    c.sparkle(40, 28, gold[4], rgba("#ffffff"), 2)
    c.sparkle(36, 55, gold[4], rgba("#ffffff"), 2)
    c.sparkle(14, 58, venom[4], rgba("#ffffff"), 1)
    c.sparkle(66, 58, venom[4], rgba("#ffffff"), 1)


def draw_core_catalyst_scholar(c: Layer) -> None:
    """catalyst-scholar [rare] +x0.1 mult: goggled owl-free scholar (raccoon) stirring vials, notes flying."""
    bg_dungeon(c, tint="purple", seed=826)
    c.radial_glow(42, 58, 36, [rgba("#59c7d4"), rgba("#b96bff"), rgba("#1b0c2e"), rgba("#0e081c")])

    ash = EXTRA_RAMPS["ash"]
    obs = RAMPS["obsidian"]
    bone = RAMPS["bone"]
    brass = FORGE_RAMPS["brass"]
    teal = RAMPS["teal"]
    purp = RAMPS["purple"]
    brown = RAMPS["brown"]

    subj = Layer()

    # Floating FLYING NOTES / parchment sheets fluttering in upper corners!
    draw_mini_card(subj, 15, 22, 12, 15, -24, bone[2:], brown[2])
    draw_mini_card(subj, 64, 20, 12, 15, 22, bone[2:], brown[2])
    draw_mini_card(subj, 66, 46, 10, 13, 38, bone[2:], brown[2])

    # Scholar's coat & shoulders (dark scholarly vest)
    subj.shaded_poly([(16, 92), (20, 56), (56, 56), (62, 92)], brown[:4])
    subj.shaded_poly([(30, 56), (48, 56), (44, 72), (34, 72)], bone[2:])  # collar/shirt

    # RACCOON SCHOLAR HEAD (distinct angular raccoon ears, bold dark bandit eye-mask, pointed nose — zero owl!)
    subj.shaded_poly([(18, 30), (19, 14), (31, 23)], obs[1:4])
    subj.poly([(21, 27), (21, 18), (28, 24)], bone[3])
    subj.shaded_poly([(58, 30), (57, 14), (45, 23)], obs[1:4])
    subj.poly([(55, 27), (55, 18), (48, 24)], bone[3])
    # Plump furry raccoon cheeks
    subj.shaded_ellipse(38, 38, 17, 13, ash[1:])
    # Classic bold dark raccoon bandit mask sweeping across eyes!
    subj.shaded_poly([(21, 33), (36, 34), (34, 43), (20, 41)], obs[:2])
    subj.shaded_poly([(55, 33), (40, 34), (42, 43), (56, 41)], obs[:2])
    # Pale raccoon muzzle & shiny black button nose
    subj.shaded_ellipse(38, 45, 7, 5, bone[3:])
    subj.disc(38, 43, 2.5, obs[0])
    subj.set(37, 42, rgba("#ffffff"))

    # BIG BRASS SCHOLAR GOGGLES over the raccoon mask with glowing teal lenses!
    subj.shaded_ellipse(29, 36, 6.5, 6.5, brass[1:])
    subj.shaded_ellipse(47, 36, 6.5, 6.5, brass[1:])
    subj.shaded_ellipse(29, 36, 4.2, 4.2, teal[2:])
    subj.shaded_ellipse(47, 36, 4.2, 4.2, teal[2:])
    subj.set(27, 34, rgba("#ffffff"))
    subj.set(45, 34, rgba("#ffffff"))
    subj.hline(35, 41, 36, brass[3])

    # Bubbling glowing alchemy FLASK in front-center being stirred with a glass rod!
    fl = Layer()
    fl.shaded_ellipse(42, 78, 14, 13, RAMPS["steel"][1:])
    fl.shaded_ellipse(42, 80, 11, 9, purp[2:])
    fl.shaded_ellipse(42, 74, 8, 3.5, teal[3:])
    fl.disc(38, 79, 2.4, teal[4])
    fl.disc(46, 81, 2.0, purp[4])
    subj.blit(fl.outline())
    # Stirring rod held by raccoon paw
    subj.stroke_tapered([(54, 52), (40, 80)], 1.8, 1.2, teal[4], steps_per_seg=8)
    subj.shaded_ellipse(54, 58, 5.5, 4.5, ash[2:])
    subj.shaded_ellipse(24, 72, 5.5, 4.5, ash[2:])

    c.blit(subj.outline())
    c.sparkle(42, 70, teal[4], rgba("#ffffff"), 2)
    c.sparkle(15, 20, bone[4], rgba("#ffffff"), 1)


def draw_core_frost_emperor(c: Layer) -> None:
    """frost-emperor [rare] x1.2 mult: majestic ice emperor bust with a frozen crown and blue eyes."""
    bg_glacier(c, seed=827)
    c.radial_glow(40, 44, 38, [rgba("#ebfcff"), rgba("#2d93d6"), rgba("#0c2142")])

    ice = RAMPS["ice"]
    steel = RAMPS["steel"]
    teal = RAMPS["teal"]
    obs = RAMPS["obsidian"]

    subj = Layer()

    # Majestic broad armored FROST EMPEROR SHOULDERS & high royal ice collar (x=8..72, y=56..94)
    subj.shaded_poly([(8, 94), (12, 62), (26, 54), (54, 54), (68, 62), (72, 94)], steel[:4])
    # High spiked royal ice mantle collar rising behind head
    subj.shaded_poly([(12, 64), (10, 34), (24, 48), (24, 68)], ice[1:])
    subj.shaded_poly([(68, 64), (70, 34), (56, 48), (56, 68)], ice[1:])
    # Glowing crystal chest medallion
    subj.shaded_poly([(40, 64), (48, 74), (40, 86), (32, 74)], ice[2:])
    subj.disc(40, 74, 3.0, rgba("#ffffff"))

    # Sculpted noble ICE EMPEROR HEAD & angular frozen beard!
    subj.shaded_poly([(26, 32), (54, 32), (55, 52), (40, 66), (25, 52)], ice[1:])
    # Angular faceted icicle beard
    subj.shaded_poly([(26, 48), (40, 72), (54, 48), (40, 56)], ice[2:])
    subj.line(40, 54, 40, 71, ice[4])

    # Deep shadowed brow & PIERCING GLOWING BLUE EYES!
    subj.fill_rect(27, 38, 53, 45, obs[0])
    subj.line(30, 41, 36, 42, ice[3], r=1)
    subj.line(50, 41, 44, 42, ice[3], r=1)
    subj.set(33, 41, rgba("#ffffff"))
    subj.set(47, 41, rgba("#ffffff"))

    # TOWERING JAGGED FROZEN CRYSTAL CROWN (y=8..34)!
    crown_spikes = [
        [(24, 34), (19, 14), (32, 28)],
        [(30, 32), (40, 7), (50, 32)],
        [(48, 28), (61, 14), (56, 34)],
    ]
    for sp in crown_spikes:
        subj.shaded_poly(sp, ice[2:])
        subj.line(sp[0][0], sp[0][1], sp[1][0], sp[1][1], rgba("#ffffff"))
    # Crown circlet band
    subj.shaded_poly([(23, 28), (57, 28), (56, 35), (24, 35)], steel[2:])
    subj.disc(40, 31, 3.2, ice[4])

    c.blit(subj.outline())
    c.sparkle(40, 9, ice[4], rgba("#ffffff"), 2)
    c.sparkle(33, 41, ice[4], rgba("#ffffff"), 1)
    c.sparkle(47, 41, ice[4], rgba("#ffffff"), 1)


def draw_core_jackpot_gauge(c: Layer) -> None:
    """jackpot-gauge [uncommon] x1.5 mult: three-reel gauge machine bursting with yellow lightning."""
    bg_storm(c, seed=828)
    c.radial_glow(40, 48, 38, [rgba("#ffffd1"), rgba("#ffe033"), rgba("#191e42"), rgba("#0d0f24")])

    crim = RAMPS["crimson"]
    brass = FORGE_RAMPS["brass"]
    volt = RAMPS["volt"]
    bone = RAMPS["bone"]
    steel = RAMPS["steel"]
    obs = RAMPS["obsidian"]

    subj = Layer()

    # Explosive YELLOW LIGHTNING BOLTS bursting out the top and sides of the machine!
    for bolt in (
        [(40, 26), (34, 16), (42, 10)],
        [(24, 28), (14, 18), (18, 10)],
        [(56, 28), (66, 18), (62, 10)],
        [(14, 52), (6, 46), (10, 36)],
    ):
        subj.stroke_tapered(bolt, 3.0, 1.0, volt[2], steps_per_seg=6)
        subj.stroke_tapered(bolt, 1.4, 0.5, rgba("#ffffff"), steps_per_seg=6)

    # Chunky brass-and-crimson 3-REEL GAUGE MACHINE casing (x=12..64, y=26..92)!
    subj.shaded_poly([(12, 32), (20, 24), (56, 24), (64, 32), (64, 90), (12, 90)], crim[:4])
    # Top brass alarm bell / dome light blazing yellow!
    subj.shaded_ellipse(38, 23, 9, 7, volt[2:])
    subj.disc(38, 22, 3.5, rgba("#ffffff"))
    # Brass frame rim around the 3 gauge reels
    subj.shaded_poly([(15, 36), (61, 36), (61, 66), (15, 66)], brass[1:])

    # THREE BRIGHT GLOWING DIAL/REEL WINDOWS side by side!
    for rx in (23, 38, 53):
        subj.fill_rect(rx - 6, 40, rx + 6, 62, bone[3])
        subj.hline(rx - 6, rx + 6, 40, obs[0])
        subj.hline(rx - 6, rx + 6, 62, obs[0])
        # Little dial arc + red needle pegged UP in jackpot alignment!
        subj.disc(rx, 51, 4.5, volt[3])
        subj.line(rx, 55, rx + 2, 44, crim[2], r=1)
        subj.disc(rx, 55, 1.8, obs[0])

    # Lower brass coin chute & gleaming coins spilling out
    subj.shaded_poly([(20, 72), (56, 72), (54, 86), (22, 86)], obs[:3])
    for cx in (28, 38, 48):
        subj.shaded_ellipse(cx, 84, 5.5, 3.2, volt[2:])

    # Side brass PULL-LEVER with red knob on the right (x=64..74)!
    subj.shaded_poly([(64, 52), (71, 52), (71, 62), (64, 62)], steel[2:])
    subj.stroke_tapered([(68, 54), (71, 32)], 2.6, 2.2, steel[3], steps_per_seg=6)
    subj.shaded_ellipse(71, 28, 5.2, 5.2, crim[2:])
    subj.set(69, 26, rgba("#ffffff"))

    c.blit(subj.outline())
    c.sparkle(38, 20, volt[4], rgba("#ffffff"), 2)
    c.sparkle(38, 51, volt[4], rgba("#ffffff"), 1)


def draw_core_loaded_gear(c: Layer) -> None:
    """loaded-gear [uncommon] x2 mult: a tilted weighted gear shaped like a die with pips, off-balance on a scale."""
    bg_dungeon(c, tint="steel", seed=829)
    c.radial_glow(32, 46, 36, [rgba("#ffd042"), rgba("#b8572a"), rgba("#1a2230"), rgba("#0e131c")])

    brass = FORGE_RAMPS["brass"]
    gold = RAMPS["gold"]
    steel = RAMPS["steel"]
    fire = RAMPS["fire"]
    obs = RAMPS["obsidian"]

    subj = Layer()

    # Brass BALANCE SCALE stand at bottom-center (x=34..46, y=56..94)
    subj.shaded_poly([(22, 88), (58, 88), (62, 94), (18, 94)], brass[:4])
    subj.shaded_poly([(37, 52), (43, 52), (45, 90), (35, 90)], brass[1:])
    subj.shaded_ellipse(40, 52, 4.5, 4.5, gold[2:])

    # Heavily TILTED SCALE BEAM (left side weighed WAY DOWN, right side flung HIGH UP)!
    subj.stroke_tapered([(12, 66), (68, 38)], 3.4, 3.4, brass[2], steps_per_seg=10)
    subj.stroke_tapered([(12, 65), (68, 37)], 1.3, 1.3, brass[4], steps_per_seg=10)

    # Right lightweight empty pan flung high up!
    subj.line(66, 39, 59, 54, steel[3])
    subj.line(66, 39, 73, 54, steel[3])
    subj.shaded_poly([(57, 54), (74, 54), (70, 60), (61, 60)], brass[1:])

    # Left pan pushed down low under the heavy gear-die!
    subj.shaded_poly([(8, 68), (44, 68), (40, 75), (12, 75)], brass[1:])

    # HUGE TILTED WEIGHTED GEAR SHAPED LIKE A DIE WITH CRISP HIGH-CONTRAST PIPS (cx=29, cy=44)!
    draw_gear(subj, 29, 44, 21, 16, 8, steel[1:], hole_r=0, angle_off=22)
    # Tilted square cream-gold die face inset inside the gear!
    dl = Layer()
    draw_mini_card(dl, 29, 44, 22, 22, -18, RAMPS["bone"][2:], gold[3])
    # 5 crisp dark-outlined die pips arranged in classic 5-die pattern (super readable at 44px!)
    rad = math.radians(-18)
    ca, sa = math.cos(rad), math.sin(rad)
    for lx, ly in ((-5.5, -5.5), (5.5, -5.5), (0, 0), (-5.5, 5.5), (5.5, 5.5)):
        px = 29 + lx * ca - ly * sa
        py = 44 + lx * sa + ly * ca
        dl.disc(px, py, 2.4, obs[0])
        dl.set(int(px), int(py), fire[3])
    subj.blit(dl.outline())

    c.blit(subj.outline())
    c.sparkle(29, 44, gold[4], rgba("#ffffff"), 1)
    c.sparkle(66, 38, brass[4], rgba("#ffffff"), 1)


def draw_core_demolition_hammer(c: Layer) -> None:
    """demolition-hammer [uncommon] no badge: steam-powered hammer-headed brute smashing one card."""
    bg_volcanic(c, seed=830)
    c.radial_glow(40, 84, 38, [rgba("#fff08a"), rgba("#ff6e26"), rgba("#2d394a"), rgba("#0e131c")])

    steel = RAMPS["steel"]
    cop = EXTRA_RAMPS["copper"]
    brass = FORGE_RAMPS["brass"]
    fire = RAMPS["fire"]
    bone = RAMPS["bone"]
    ice = RAMPS["ice"]
    obs = RAMPS["obsidian"]

    subj = Layer()

    # Twin steam exhaust pipes puffing white steam behind shoulders!
    subj.shaded_poly([(18, 22), (25, 22), (26, 40), (19, 40)], cop[1:])
    subj.shaded_poly([(55, 22), (62, 22), (61, 40), (54, 40)], cop[1:])
    subj.disc(19, 16, 4.5, ice[3])
    subj.disc(61, 16, 4.5, ice[3])

    # Hulking riveted steam-brute torso & thick armored legs
    subj.shaded_poly([(16, 42), (64, 42), (60, 76), (20, 76)], steel[:4])
    subj.shaded_poly([(20, 72), (33, 72), (30, 96), (16, 96)], steel[:3])
    subj.shaded_poly([(47, 72), (60, 72), (64, 96), (50, 96)], steel[:3])
    # Glowing furnace chest grate
    subj.fill_rect(31, 50, 49, 64, obs[0])
    for gy in (53, 57, 61):
        subj.hline(33, 47, gy, fire[3])

    # MASSIVE HORIZONTAL RIVETED IRON SLEDGEHAMMER HEAD (x=10..70, y=20..44)!
    subj.shaded_poly([(10, 22), (70, 22), (72, 33), (70, 44), (10, 44), (8, 33)], steel[1:])
    subj.hline(12, 68, 24, steel[4])
    subj.vline(20, 23, 43, brass[2])
    subj.vline(60, 23, 43, brass[2])
    # Glowing angry furnace eyes inset on the hammer-head face!
    subj.poly([(27, 29), (37, 32), (35, 37), (26, 35)], obs[0])
    subj.poly([(53, 29), (43, 32), (45, 37), (54, 35)], obs[0])
    subj.disc(32, 33, 2.0, fire[4])
    subj.disc(48, 33, 2.0, fire[4])

    # Huge piston arm slamming straight DOWN onto ONE CARD at bottom-center!
    subj.shaded_poly([(52, 46), (68, 52), (56, 86), (40, 82)], steel[1:])
    subj.shaded_poly([(30, 74), (54, 74), (56, 90), (28, 90)], brass[1:])  # giant iron fist/ram

    # ONE CARD on the floor getting SMASHED into glowing cracks & flying sparks!
    sc = Layer()
    draw_mini_card(sc, 40, 96, 30, 15, 0, bone[3:], fire[3])
    sc.stroke_tapered([(36, 90), (41, 96), (38, 102)], 1.4, 1.0, obs[0], steps_per_seg=4)
    subj.blit(sc.outline())
    # Impact shockwave & sparks bursting out left and right!
    for arc in ([(28, 92), (14, 84), (8, 90)], [(52, 92), (66, 84), (72, 90)]):
        subj.stroke_tapered(arc, 2.4, 0.8, fire[3], steps_per_seg=6)
        subj.stroke_tapered(arc, 1.0, 0.4, fire[4], steps_per_seg=6)

    c.blit(subj.outline())
    c.sparkle(40, 91, fire[4], rgba("#ffffff"), 2)
    c.sparkle(16, 84, fire[4], rgba("#ffffff"), 1)
    c.sparkle(64, 84, fire[4], rgba("#ffffff"), 1)


def draw_core_cell_doubler(c: Layer) -> None:
    """cell-doubler [rare] no badge: a glowing amoeba cell splitting into two, a card in each half."""
    bg_void(c, seed=831)
    c.radial_glow(40, 56, 40, [rgba("#75dbff"), rgba("#cc2978"), rgba("#1b0c2e"), rgba("#0c071c")])

    teal = RAMPS["teal"]
    ice = RAMPS["ice"]
    mag = RAMPS["magenta"]
    bone = RAMPS["bone"]
    obs = RAMPS["obsidian"]

    subj = Layer()

    # GIANT GLOWING AMOEBA CELL pinching sharply in the middle (diagonal mitosis: upper-left & lower-right lobes)!
    # Outer glowing membrane lobes
    subj.shaded_ellipse(27, 40, 20, 22, teal[1:])
    subj.shaded_ellipse(53, 72, 20, 22, mag[1:])
    # Stretching mitotic bridge connecting the two splitting halves!
    subj.bezier_tapered((33, 48), (40, 56), (47, 64), 9.0, 9.0, ice[2])
    subj.bezier_tapered((34, 49), (40, 56), (46, 63), 4.5, 4.5, rgba("#ffffff"))

    # Inner translucent cytoplasm glow in each lobe
    subj.shaded_ellipse(27, 40, 15, 17, ice[2:])
    subj.shaded_ellipse(53, 72, 15, 17, mag[2:])

    # A GLOWING CARD SUSPENDED INSIDE EACH HALF (with crisp dark outline so both pop at 44px)!
    c_a = Layer()
    draw_mini_card(c_a, 27, 40, 14, 20, -14, bone[3:], ice[3])
    subj.blit(c_a.outline())
    c_b = Layer()
    draw_mini_card(c_b, 53, 72, 14, 20, 14, bone[3:], mag[3])
    subj.blit(c_b.outline())

    # Cute little glowing nucleus organelles / membrane specular highlights
    subj.bezier_tapered((14, 32), (16, 22), (26, 21), 1.6, 0.8, rgba("#ffffff"))
    subj.bezier_tapered((66, 80), (64, 90), (54, 91), 1.6, 0.8, rgba("#ffffff"))
    for ox, oy, col in ((14, 56, ice[3]), (66, 54, mag[3]), (46, 30, ice[4]), (34, 84, mag[4])):
        subj.disc(ox, oy, 2.4, col)

    c.blit(subj.outline())
    c.sparkle(40, 56, ice[4], rgba("#ffffff"), 2)
    c.sparkle(27, 40, ice[4], rgba("#ffffff"), 1)
    c.sparkle(53, 72, mag[4], rgba("#ffffff"), 1)


def draw_core_twin_mirror(c: Layer) -> None:
    """twin-mirror [legendary] x2 mult: ornate double-sided standing mirror with two crowned reflections, brass wings."""
    bg_void(c, seed=832)
    c.radial_glow(40, 50, 40, [rgba("#fff6b3"), rgba("#75dbff"), rgba("#411b6b"), rgba("#0c071c")])

    gold = RAMPS["gold"]
    brass = FORGE_RAMPS["brass"]
    ice = RAMPS["ice"]
    fire = RAMPS["fire"]
    obs = RAMPS["obsidian"]

    subj = Layer()

    # SWEEPING MECHANICAL BRASS WINGS unfurling left and right behind the standing mirror!
    for side in (-1, 1):
        subj.shaded_poly([
            (40 + side * 14, 42),
            (40 + side * 34, 20),
            (40 + side * 33, 38),
            (40 + side * 26, 52),
            (40 + side * 14, 58),
        ], brass[1:])
        subj.line(40 + side * 18, 42, 40 + side * 32, 24, gold[4])
        subj.line(40 + side * 18, 48, 40 + side * 30, 38, gold[3])

    # Ornate standing mirror pedestal base at bottom (y=80..94)
    subj.shaded_poly([(24, 88), (56, 88), (60, 94), (20, 94)], gold[:4])
    subj.shaded_poly([(36, 78), (44, 78), (46, 90), (34, 90)], gold[1:])

    # Tall ORNATE OVAL/ARCHED DOUBLE-SIDED MIRROR FRAME (x=18..62, y=14..82)
    subj.shaded_ellipse(40, 48, 22, 32, gold[1:])
    # Left mirror glass (warm golden reflection) & Right mirror glass (cool cyan reflection)
    subj.shaded_ellipse(40, 48, 17, 26, ice[:3])
    for y in range(22, 74):
        for x in range(23, 40):
            dx = (x - 40) / 17.0
            dy = (y - 48) / 26.0
            if dx * dx + dy * dy <= 1.0:
                subj.set(x, y, fire[1] if y > 48 else gold[1])

    # TWO SYMMETRICAL CROWNED REFLECTIONS facing outward in each half!
    # Left golden crowned silhouette
    subj.shaded_ellipse(32, 50, 5.5, 6.5, gold[3:])
    subj.shaded_poly([(26, 58), (38, 58), (38, 70), (26, 70)], gold[2:])
    subj.shaded_poly([(27, 43), (28, 35), (32, 40), (35, 34), (37, 43)], gold[4:])  # crown
    # Right cyan crowned silhouette
    subj.shaded_ellipse(48, 50, 5.5, 6.5, ice[3:])
    subj.shaded_poly([(42, 58), (54, 58), (54, 70), (42, 70)], ice[2:])
    subj.shaded_poly([(43, 43), (45, 34), (48, 40), (52, 35), (53, 43)], ice[4:])  # crown

    # Crisp brass central dividing mullion down the mirror center + finial crown on top
    subj.vline(40, 18, 78, gold[4])
    subj.vline(39, 18, 78, brass[1])
    subj.shaded_poly([(35, 15), (40, 7), (45, 15)], gold[2:])

    c.blit(subj.outline())
    c.sparkle(40, 9, gold[4], rgba("#ffffff"), 2)
    c.sparkle(32, 36, gold[4], rgba("#ffffff"), 1)
    c.sparkle(48, 36, ice[4], rgba("#ffffff"), 1)


def draw_core_critical_break(c: Layer) -> None:
    """critical-break [rare] +x0.25 mult: a fist-shaped piston punching through a red-line gauge, glass shattering."""
    bg_volcanic(c, seed=833)
    c.radial_glow(44, 50, 38, [rgba("#fff08a"), rgba("#ff475c"), rgba("#6b1024"), rgba("#14070d")])

    steel = RAMPS["steel"]
    brass = FORGE_RAMPS["brass"]
    crim = RAMPS["crimson"]
    fire = RAMPS["fire"]
    bone = RAMPS["bone"]
    ice = RAMPS["ice"]
    obs = RAMPS["obsidian"]

    subj = Layer()

    # GIANT RED-LINE CIRCULAR PRESSURE GAUGE in background/center (cx=40, cy=48, r=28)!
    subj.shaded_ellipse(40, 48, 28, 28, brass[:4])
    subj.shaded_ellipse(40, 48, 23, 23, bone[2:])
    # Bold crimson RED-LINE danger arc across upper-right half of gauge
    for deg in range(-90, 35, 8):
        a = math.radians(deg)
        subj.disc(40 + 18 * math.cos(a), 48 + 18 * math.sin(a), 2.4, crim[3])
    # Bent red gauge needle snapped off
    subj.line(40, 48, 56, 30, crim[2], r=1)
    # Dark shattered hole blasted through the center of the gauge!
    subj.shaded_ellipse(42, 50, 14, 14, obs[:2])

    # MASSIVE ARTICULATED BRASS-AND-STEEL PISTON FIST punching explosively from lower-left up-right!
    # Piston rod extending from bottom-left
    subj.shaded_poly([(8, 78), (28, 60), (36, 70), (16, 88)], steel[1:])
    subj.line(10, 78, 28, 62, steel[4])
    # Heavy riveted brass cuff
    subj.shaded_poly([(22, 58), (34, 48), (44, 60), (32, 70)], brass[1:])
    # Huge clenched iron-and-brass FIST smashing forward!
    subj.shaded_ellipse(44, 49, 13, 12, steel[1:])
    # 4 armored brass knuckle plates across front of fist
    for kx, ky in ((42, 41), (48, 43), (52, 48), (50, 54)):
        subj.shaded_ellipse(kx, ky, 3.6, 3.6, brass[2:])

    # SHATTERING GLASS SHARDS & fiery impact sparks flying outward!
    shards = [
        [(54, 34), (66, 22), (62, 36)],
        [(56, 56), (72, 62), (62, 68)],
        [(26, 26), (14, 16), (22, 32)],
        [(46, 24), (50, 12), (56, 24)],
        [(36, 70), (42, 84), (30, 80)],
    ]
    for sh in shards:
        subj.shaded_poly(sh, ice[2:])
        subj.line(sh[0][0], sh[0][1], sh[1][0], sh[1][1], rgba("#ffffff"))

    c.blit(subj.outline())
    c.sparkle(52, 44, fire[4], rgba("#ffffff"), 2)
    c.sparkle(65, 24, ice[4], rgba("#ffffff"), 1)


def draw_core_cracked_boiler(c: Layer) -> None:
    """cracked-boiler [uncommon] x2.5 mult: grinning boiler with glowing cracks, steam shooting out, rivets popping."""
    bg_volcanic(c, seed=834)
    c.radial_glow(40, 54, 38, [rgba("#fff08a"), rgba("#ff6e26"), rgba("#781422"), rgba("#21090f")])

    steel = RAMPS["steel"]
    brass = FORGE_RAMPS["brass"]
    fire = RAMPS["fire"]
    lava = RAMPS["lava"]
    ice = RAMPS["ice"]
    obs = RAMPS["obsidian"]

    subj = Layer()

    # High-pressure WHITE STEAM JETS shooting out left, right, and top!
    subj.bezier_tapered((18, 48), (10, 42), (6, 32), 4.0, 1.5, ice[3])
    subj.bezier_tapered((62, 46), (70, 38), (74, 28), 4.0, 1.5, ice[3])
    subj.bezier_tapered((40, 22), (38, 12), (44, 7), 4.5, 1.5, ice[4])

    # Top smokestack cap blowing slightly askew
    subj.shaded_poly([(32, 16), (48, 16), (46, 28), (34, 28)], steel[1:])

    # Bulging round riveted CAST-IRON BOILER CREATURE body (cx=40, cy=58, rx=24, ry=27)!
    subj.shaded_ellipse(40, 58, 24, 27, steel[:4])
    subj.shaded_poly([(18, 80), (26, 80), (24, 92), (16, 92)], steel[:3])
    subj.shaded_poly([(54, 80), (62, 80), (64, 92), (56, 92)], steel[:3])
    # Brass belly bands
    subj.hline(17, 63, 44, brass[2])
    subj.hline(17, 63, 74, brass[2])

    # BLAZING ORANGE-WHITE PRESSURE CRACKS spiderwebbing across the boiler!
    cracks = [
        [(20, 48), (30, 52), (26, 62), (34, 72)],
        [(60, 46), (50, 52), (55, 64), (48, 76)],
        [(40, 31), (42, 42), (36, 48)],
    ]
    for cr in cracks:
        subj.stroke_tapered(cr, 2.6, 1.6, lava[2], steps_per_seg=6)
        subj.stroke_tapered(cr, 1.2, 0.7, fire[4], steps_per_seg=6)

    # WILD MANIC GRINNING BOILER FACE!
    # Uneven manic glowing yellow-orange eyes
    subj.shaded_ellipse(30, 48, 5.2, 5.2, obs[:2])
    subj.shaded_ellipse(50, 46, 6.2, 6.2, obs[:2])
    subj.disc(30, 48, 3.2, fire[3])
    subj.disc(50, 46, 4.0, fire[3])
    subj.set(30, 48, rgba("#ffffff"))
    subj.set(50, 46, rgba("#ffffff"))
    # Huge blazing toothy furnace grin!
    subj.poly([(24, 59), (56, 59), (52, 71), (28, 71)], obs[0])
    subj.poly([(26, 62), (54, 62), (50, 69), (30, 69)], fire[3])
    for tx in (29, 36, 43, 50):
        subj.fill_rect(tx, 59, tx + 2, 63, steel[4])
        subj.fill_rect(tx, 67, tx + 2, 70, steel[3])

    # Brass RIVETS POPPING OFF into the air with tiny motion streaks!
    for rx, ry, ox, oy in ((11, 24, 18, 36), (69, 22, 62, 34), (10, 72, 18, 68), (70, 70, 62, 66)):
        subj.line(ox, oy, rx, ry, fire[3])
        subj.shaded_ellipse(rx, ry, 2.5, 2.5, brass[2:])

    c.blit(subj.outline())
    c.sparkle(30, 52, fire[4], rgba("#ffffff"), 1)
    c.sparkle(50, 52, fire[4], rgba("#ffffff"), 1)
    c.sparkle(40, 12, ice[4], rgba("#ffffff"), 1)


def draw_core_pattern_professor(c: Layer) -> None:
    """pattern-professor [rare] no badge: professor automaton with a pointer in front of a glowing constellation of cards."""
    bg_void(c, seed=835)
    c.radial_glow(48, 34, 38, [rgba("#75dbff"), rgba("#1c5bb8"), rgba("#1b0c2e"), rgba("#0c071c")])

    brass = FORGE_RAMPS["brass"]
    gold = RAMPS["gold"]
    steel = RAMPS["steel"]
    ice = RAMPS["ice"]
    bone = RAMPS["bone"]
    crim = RAMPS["crimson"]
    obs = RAMPS["obsidian"]

    # Glowing CONSTELLATION OF 5 MINIATURE CARDS in upper-right sky!
    const = Layer()
    cnodes = [(28, 18), (52, 14), (66, 30), (46, 38), (64, 54)]
    cedges = [(0, 1), (1, 2), (1, 3), (2, 3), (3, 4), (2, 4)]
    for i, j in cedges:
        const.line(cnodes[i][0], cnodes[i][1], cnodes[j][0], cnodes[j][1], ice[3], r=1)
        const.line(cnodes[i][0], cnodes[i][1], cnodes[j][0], cnodes[j][1], rgba("#ffffff"))
    for nx, ny in cnodes:
        draw_mini_card(const, nx, ny, 9, 13, 0, ice[2:], rgba("#ffffff"))
    c.blit(const.outline())

    subj = Layer()

    # PROFESSOR AUTOMATON standing in lower-left (x=10..50, y=38..104)!
    # Scholarly brass-and-steel coat torso + crisp red bow-tie
    subj.shaded_poly([(12, 104), (14, 68), (46, 68), (48, 104)], steel[:4])
    subj.shaded_poly([(24, 68), (36, 68), (34, 84), (26, 84)], bone[2:])
    # Red bow-tie
    subj.shaded_poly([(23, 70), (30, 74), (23, 78)], crim[2:])
    subj.shaded_poly([(37, 70), (30, 74), (37, 78)], crim[2:])
    subj.disc(30, 74, 2.0, crim[4])

    # Brass-and-porcelain automaton head + professor MORTARBOARD hat!
    subj.shaded_ellipse(30, 54, 13, 13, brass[1:])
    subj.shaded_ellipse(30, 55, 10, 10, bone[2:])
    # Mortarboard square academic cap + golden tassel
    subj.shaded_poly([(12, 42), (30, 35), (48, 42), (30, 47)], obs[1:4])
    subj.stroke_tapered([(44, 42), (46, 52)], 1.4, 1.0, gold[3], steps_per_seg=4)
    # Glowing cyan mechanical eyes + brass monocle on right eye!
    subj.disc(25, 54, 2.6, obs[0])
    subj.set(25, 54, ice[4])
    subj.shaded_ellipse(35, 54, 4.5, 4.5, gold[2:])
    subj.disc(35, 54, 2.6, ice[3])
    subj.set(34, 53, rgba("#ffffff"))
    # Neat brass mustache / grille
    subj.shaded_poly([(22, 60), (30, 58), (38, 60), (35, 63), (25, 63)], brass[2:])

    # Articulated brass arm holding up a long POINTER STICK pointing right at the constellation!
    subj.shaded_poly([(40, 74), (54, 64), (57, 70), (43, 80)], steel[1:])
    subj.disc(55, 67, 3.2, brass[2])
    subj.stroke_tapered([(55, 66), (48, 41)], 2.0, 0.9, gold[3], steps_per_seg=8)
    subj.disc(48, 41, 2.4, rgba("#ffffff"))

    c.blit(subj.outline())
    c.sparkle(48, 41, ice[4], rgba("#ffffff"), 2)
    c.sparkle(52, 14, ice[4], rgba("#ffffff"), 1)
    c.sparkle(66, 30, ice[4], rgba("#ffffff"), 1)


# ═════════════════════════════════════════════════════════════════════════════
# COATING STAMP: lucky (16x16 -> 256x256 transparent palette PNG)
# ═════════════════════════════════════════════════════════════════════════════

def draw_stamp_lucky(c: Layer) -> None:
    """lucky: brass-rimmed emerald four-leaf clover seal with crisp 4-leaf X silhouette."""
    brass = FORGE_RAMPS["brass"]
    emer = RAMPS["emerald"]
    venom = RAMPS["venom"]
    # Brass round seal base with dark emerald interior + crisp diagonal 4-leaf clover!
    draw_seal_base(c, brass, "round")
    icon = [
        "................",
        "................",
        ".....DDDDDD.....",
        "...DDEEEEEEDD...",
        "...DLLDEELLDD...",
        "..DLLWDDEWLLD...",
        "..DLWWDDWWLLD...",
        "..DDDDGGDDDDD...",
        "..DLWWDDWWLLD...",
        "..DLLWDDEWLLD...",
        "...DLLDEELLDD...",
        "...DDEEGEEEDD...",
        ".....DDGGDD.....",
        "................",
        "................",
        "................",
    ]
    stamp_icon(
        c,
        icon,
        {
            "D": emer[0],
            "E": emer[1],
            "L": venom[3],
            "W": venom[4],
            "G": brass[4],
        },
    )
    c.set(7, 7, rgba("#ffffff"))


# ═════════════════════════════════════════════════════════════════════════════
# REGISTRIES & CONTACT SHEET
# ═════════════════════════════════════════════════════════════════════════════

FORGE_CATALYSTS: list[tuple[str, str, str, str, Callable[[Layer], None]]] = [
    ("furnace-door", "catalyst", "", "", draw_cat_furnace_door),
    ("pressure-valve", "catalyst", "", "", draw_cat_pressure_valve),
    ("mold-press", "catalyst", "", "", draw_cat_mold_press),
    ("fuel-spray", "catalyst", "", "", draw_cat_fuel_spray),
    ("heat-spray", "catalyst", "", "", draw_cat_heat_spray),
    ("mint-spray", "catalyst", "", "", draw_cat_mint_spray),
    ("critical-spray", "catalyst", "", "", draw_cat_critical_spray),
    ("element-bath", "catalyst", "", "", draw_cat_element_bath),
    ("purge-bomb", "catalyst", "", "", draw_cat_purge_bomb),
    ("twin-crucible", "catalyst", "", "", draw_cat_twin_crucible),
    ("echo-flask", "catalyst", "", "", draw_cat_echo_flask),
    ("core-seed", "catalyst", "", "", draw_cat_core_seed),
    ("gold-press", "catalyst", "", "", draw_cat_gold_press),
    ("pattern-blueprint", "catalyst", "", "", draw_cat_pattern_blueprint),
    ("black-sun", "catalyst", "", "", draw_cat_black_sun),
    ("plating-forge", "catalyst", "", "", draw_cat_plating_forge),
    ("core-mold", "catalyst", "", "", draw_cat_core_mold),
    ("coat-lucky", "catalyst", "", "", draw_cat_coat_lucky),
]

FORGE_CORES: list[tuple[str, str, str, str, Callable[[Layer], None]]] = [
    ("ash-collector", "rare", "+x0.25", "mult", draw_core_ash_collector),
    ("cell-vat", "uncommon", "+x0.1", "mult", draw_core_cell_vat),
    ("medicine-rack", "uncommon", "", "", draw_core_medicine_rack),
    ("distiller", "uncommon", "", "", draw_core_distiller),
    ("eternal-flask", "legendary", "", "", draw_core_eternal_flask),
    ("catalyst-scholar", "rare", "+x0.1", "mult", draw_core_catalyst_scholar),
    ("frost-emperor", "rare", "x1.2", "mult", draw_core_frost_emperor),
    ("jackpot-gauge", "uncommon", "x1.5", "mult", draw_core_jackpot_gauge),
    ("loaded-gear", "uncommon", "x2", "mult", draw_core_loaded_gear),
    ("demolition-hammer", "uncommon", "", "", draw_core_demolition_hammer),
    ("cell-doubler", "rare", "", "", draw_core_cell_doubler),
    ("twin-mirror", "legendary", "x2", "mult", draw_core_twin_mirror),
    ("critical-break", "rare", "+x0.25", "mult", draw_core_critical_break),
    ("cracked-boiler", "uncommon", "x2.5", "mult", draw_core_cracked_boiler),
    ("pattern-professor", "rare", "", "", draw_core_pattern_professor),
]


def make_forge_contact_sheet(
    items: list[tuple[str, Path]],
    refs: list[tuple[str, Path]],
    lucky_stamp_path: Path | None,
    out_path: Path,
    cols: int = 8,
) -> None:
    """Render contact sheet with all cards at 160px wide + 44px wide readability rows, plus lucky stamp."""
    all_items = refs + items
    card_w, card_h = 160, 240
    sm_w, sm_h = 44, 66
    pad = 10
    label_h = 16

    rows = math.ceil(len(all_items) / cols)
    sm_cols = min(len(all_items), 19)
    sm_rows = math.ceil(len(all_items) / sm_cols)

    sheet_w = max(cols * (card_w + pad) + pad, sm_cols * (sm_w + pad) + pad)
    top_h = rows * (card_h + label_h + pad) + pad
    bot_h = sm_rows * (sm_h + label_h + pad) + pad + 22
    stamp_h = 110 if (lucky_stamp_path and lucky_stamp_path.exists()) else 0

    sheet = Image.new("RGBA", (sheet_w, top_h + bot_h + stamp_h), rgba("#101318"))
    draw = ImageDraw.Draw(sheet)

    for idx, (cid, path) in enumerate(all_items):
        r, col = divmod(idx, cols)
        x = pad + col * (card_w + pad)
        y = pad + r * (card_h + label_h + pad)
        im = Image.open(path).convert("RGBA").resize((card_w, card_h), Image.Resampling.NEAREST)
        sheet.alpha_composite(im, (x, y))
        draw.text((x + 2, y + card_h + 2), cid[:22], fill=(210, 220, 235, 255))

    y0 = top_h + 4
    draw.text((pad, y0), "44px thumbnail readability check (all 33 + 5 refs):", fill=(180, 195, 215, 255))
    y0 += 18
    for idx, (cid, path) in enumerate(all_items):
        r, col = divmod(idx, sm_cols)
        x = pad + col * (sm_w + pad)
        y = y0 + r * (sm_h + label_h + pad)
        im = Image.open(path).convert("RGBA").resize((sm_w, sm_h), Image.Resampling.NEAREST)
        sheet.alpha_composite(im, (x, y))
        draw.text((x, y + sm_h + 1), cid[:7], fill=(160, 175, 195, 255))

    if stamp_h > 0 and lucky_stamp_path is not None:
        ys = top_h + bot_h + 6
        draw.text((pad, ys), "Coating stamp (lucky.png): 64px / 22px / 16px:", fill=(180, 195, 215, 255))
        im = Image.open(lucky_stamp_path).convert("RGBA")
        sheet.alpha_composite(im, (pad, ys + 22))
        # 22px & 16px on mock corners
        for i, sz in enumerate((22, 16)):
            cx = pad + 88 + i * 74
            cy = ys + 22
            draw.rounded_rectangle([cx, cy, cx + 56, cy + 56], radius=6, fill=(28, 34, 48, 255), outline=(90, 105, 130, 255))
            draw.text((cx + 22, cy + 20), "7", fill=(220, 230, 245, 255))
            sheet.alpha_composite(im.resize((sz, sz), Image.Resampling.NEAREST), (cx + 54 - sz, cy + 2))

    out_path.parent.mkdir(parents=True, exist_ok=True)
    sheet.convert("RGB").save(out_path, format="PNG", optimize=True)


def main() -> None:
    parser = argparse.ArgumentParser(description="Generate MELTDOWN Forge art (18 catalysts, 15 cores, 1 coating).")
    parser.add_argument("--kind", choices=["all", "catalysts", "cores", "coatings"], default="all")
    parser.add_argument("--only", type=str, default="", help="Comma-separated IDs to generate")
    parser.add_argument("--sheet", type=str, default="", help="Contact sheet output path")
    args = parser.parse_args()

    wanted = {s.strip() for s in args.only.split(",") if s.strip()} if args.only else None

    cat_items: list[tuple[str, Path]] = []
    if args.kind in ("all", "catalysts"):
        sel = [c for c in FORGE_CATALYSTS if (wanted is None or c[0] in wanted)]
        tot = 0
        for cid, rarity, btext, bkind, fn in sel:
            out_path = DRAWINGS_CAT_DIR / f"{cid}.png"
            tot += save_palette_png(render_link_card(cid, rarity, btext, bkind, fn), out_path)
            cat_items.append((cid, out_path))
        print(f"Forge catalysts: {len(cat_items)} cards ({tot / 1024:.1f} KB)")

    core_items: list[tuple[str, Path]] = []
    if args.kind in ("all", "cores"):
        sel = [c for c in FORGE_CORES if (wanted is None or c[0] in wanted)]
        tot = 0
        for cid, rarity, btext, bkind, fn in sel:
            out_path = DRAWINGS_MODS_DIR / f"{cid}.png"
            tot += save_palette_png(render_link_card(cid, rarity, btext, bkind, fn), out_path)
            core_items.append((cid, out_path))
        print(f"Forge cores: {len(core_items)} cards ({tot / 1024:.1f} KB)")

    lucky_path: Path | None = None
    if args.kind in ("all", "coatings") and (wanted is None or "lucky" in wanted):
        canvas = Layer(16, 16)
        draw_stamp_lucky(canvas)
        lucky_path = COATINGS_DIR / "lucky.png"
        sz = save_stamp_png(Image.fromarray(canvas.buf, mode="RGBA"), lucky_path, scale=16)
        print(f"Coating stamp: lucky.png ({sz} B)")

    if args.sheet:
        # Always include all 33 forge cards in sheet if they exist on disk
        all_sheet_items: list[tuple[str, Path]] = []
        for cid, *_ in FORGE_CATALYSTS:
            p = DRAWINGS_CAT_DIR / f"{cid}.png"
            if p.exists():
                all_sheet_items.append((cid, p))
        for cid, *_ in FORGE_CORES:
            p = DRAWINGS_MODS_DIR / f"{cid}.png"
            if p.exists():
                all_sheet_items.append((cid, p))

        refs = [
            ("REF:coat-growth", DRAWINGS_CAT_DIR / "coat-growth.png"),
            ("REF:venom-vial", DRAWINGS_CAT_DIR / "venom-vial.png"),
            ("REF:echo-bell", DRAWINGS_MODS_DIR / "echo-bell.png"),
            ("REF:imp-stoker", DRAWINGS_MODS_DIR / "imp-stoker.png"),
            ("REF:spark-hound", DRAWINGS_MODS_DIR / "spark-hound.png"),
        ]
        resolved_refs = [(lbl, p) for lbl, p in refs if p.exists()]
        lp = COATINGS_DIR / "lucky.png"
        make_forge_contact_sheet(all_sheet_items, resolved_refs, lp if lp.exists() else None, Path(args.sheet), cols=8)
        print(f"Sheet: {args.sheet}")


if __name__ == "__main__":
    main()
