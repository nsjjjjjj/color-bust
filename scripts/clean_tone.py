"""The look every card shares: flat tones, coloured shadows, no black and no grey.

Each drawing script writes its colours as hex. They all pass through `clean`, so a grey or a near-black in any
drawing comes out as indigo (cool) or plum (warm), and a dark shade keeps its own hue instead of going to mud.
"""
from __future__ import annotations

import colorsys

INK = (38, 28, 74)
COOL = [(0.0, INK), (0.16, (56, 47, 108)), (0.32, (84, 88, 160)), (0.52, (122, 146, 208)),
        (0.72, (176, 204, 240)), (0.88, (226, 240, 255)), (1.0, (255, 255, 255))]
WARM = [(0.0, INK), (0.16, (84, 42, 84)), (0.32, (134, 78, 104)), (0.52, (196, 140, 130)),
        (0.72, (240, 204, 168)), (0.88, (255, 240, 214)), (1.0, (255, 255, 255))]


def along(ramp, light: float) -> tuple[int, int, int]:
    for (a, low), (b, high) in zip(ramp, ramp[1:]):
        if light <= b:
            t = (light - a) / (b - a)
            return tuple(round(p + (q - p) * t) for p, q in zip(low, high))
    return ramp[-1][1]


def clean(red: int, green: int, blue: int) -> tuple[int, int, int]:
    light = (0.299 * red + 0.587 * green + 0.114 * blue) / 255
    hue, sat, value = colorsys.rgb_to_hsv(red / 255, green / 255, blue / 255)
    chroma = sat * value
    if value < 0.13 or (red, green, blue) == INK:
        return INK
    cool = 0.5 < hue < 0.75
    if chroma < 0.17 or (cool and sat < 0.45):
        # Metal and stone: a touch lighter than drawn, so they stand clear of the ink outline.
        return along(COOL if 0.17 <= hue <= 0.88 else WARM, min(1.0, light * 0.94 + 0.08))
    # A dark shade: lift it, and lean it towards violet the way coloured light falls off.
    if value < 0.62:
        value = 0.36 + value * 0.45
        sat = min(1.0, sat * 0.92)
        target = 0.72 if 0.3 < hue <= 0.95 else (0.92 if hue > 0.02 and hue < 0.17 else hue)
        lean = 0.10 if 0.3 < hue <= 0.95 else 0.0
        hue += (target - hue) * lean
        if 0.02 < hue < 0.17:
            hue -= 0.018
    return tuple(round(channel * 255) for channel in colorsys.hsv_to_rgb(hue % 1, sat, value))
