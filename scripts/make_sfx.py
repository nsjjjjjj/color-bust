#!/usr/bin/env python3
"""Render MELTDOWN foley with NumPy and SciPy. Optional arguments are WAV names.

All event times and amplitude decay constants are milliseconds. Each asset has
its own random stream, so rendering a single file is identical to a full run.
"""
import sys
import wave
from pathlib import Path
from zlib import crc32

import numpy as np
from scipy import signal, ndimage

SR = 44100
OUT = Path(__file__).resolve().parents[1] / "public/audio"
# File length (including room release), target whole-file RMS in dBFS.
MIX = {
    "boss-intro": (2050, -13),
    "buy": (440, -16),
    "card-draw": (350, -16),
    "card-mute": (420, -16),
    "card-play": (210, -16),
    "card-select": (60, -22),
    "catalyst": (680, -13),
    "chain-burst": (880, -13),
    "critical-sign": (820, -13),
    "deck-setup": (850, -15),
    "fx-blade": (420, -18),
    "fx-circuit": (300, -13),
    "fx-fire": (500, -17),
    "fx-forge": (600, -18),
    "fx-frost": (560, -15),
    "fx-gold": (540, -14),
    "fx-paper": (320, -19),
    "fx-prism": (660, -13),
    "fx-splash": (480, -17),
    "fx-venom": (520, -16),
    "fx-void": (700, -13),
    "fx-volt": (380, -16),
    "hover": (30, -19),
    "last-hand": (580, -13),
    "lose": (1950, -13),
    "pack-open": (660, -13),
    "pack-reveal": (580, -13),
    "pattern": (380, -13),
    "reaction-acid-current": (1060, -14),
    "reaction-chain-bolt": (1140, -13),
    "reaction-crystallize": (1120, -15),
    "reaction-overcharge": (1040, -15),
    "reaction-steam-burst": (1180, -15),
    "reaction-toxic-blast": (1120, -13),
    "reaction": (340, -15),
    "round-clear": (1650, -14),
    "score-chip": (185, -15),
    "score-mult": (255, -13),
    "score-roll": (62, -16),
    "score-slam": (820, -13),
    "score-xmult": (560, -13),
    "tag-gain": (760, -13),
    "win": (2450, -13),
}
PAPER = {"card-select", "card-draw", "card-play", "card-mute", "deck-setup", "hover"}
TICKS = {"score-chip", "score-roll", "score-mult"}
D, F, G, A, C, HIGH = 587.33, 698.46, 783.99, 880., 1046.50, 1174.66

# Frequencies and relative strengths of bending and edge modes.
MATERIAL = {
    "ice": [(1, 1), (1.019, .31), (1.84, .5), (2.73, .31), (4.92, .28), (6.34, .2)],
    "brass": [(1, 1), (1.007, .47), (1.51, .42), (2.39, .42), (3.88, .27), (5.2, .24)],
    "tile": [(1, 1), (1.012, .26), (1.98, .28), (2.62, .18), (5.57, .15)],
    "steel": [(1, .8), (1.034, .48), (1.46, .7), (2.09, .6), (3.31, .41), (6.14, .26)],
}


def frames(ms):
    return round(ms * SR / 1000)


def band(x, lo, hi, order=2):
    return signal.sosfilt(signal.butter(order, [lo, hi], 'bandpass', fs=SR, output='sos'), x)


class Scene:
    def __init__(self, name):
        self.rng = np.random.default_rng(crc32(name.encode()))
        self.x = np.zeros(frames(MIX[name][0]))

    def event(self, at, length):
        slot = self.x[frames(at):frames(at) + frames(length)]
        return slot, np.arange(len(slot)) / (SR / 1000)

    def air(self, at, gain, decay, lo=850, hi=8500, rise=.35):
        """Friction or escaping gas, with irregular pressure during long jets."""
        x, t = self.event(at, rise * 3 + decay * 6)
        if not len(x):
            return
        noise = band(self.rng.normal(size=len(x)), lo, hi)
        pressure = np.interp(t, np.arange(0, t[-1]+9, 9),
                             self.rng.uniform(.62, 1.22, int(np.ceil(t[-1]/9))+1))
        env = -np.expm1(-(t+.025)/rise) * np.exp(-t/decay)
        x += gain * pressure * noise * env / (env.max() * np.std(noise) + 1e-8)

    def strike(self, at, pitch, gain, decay, kind="ice"):
        """Doublets beat as the object settles. Upper modes shed energy first."""
        x, t = self.event(at, decay * 6)
        for i, (ratio, strength) in enumerate(MATERIAL[kind]):
            hz = pitch * ratio * (self.rng.uniform(.994, 1.006) if i else 1)
            if hz > 12500:
                continue
            life = decay * self.rng.uniform(.85, 1.15) / ratio**.87
            phase = hz * (t + .065 * (1 - np.exp(-t/3))) * .002*np.pi
            x += gain * strength * np.sin(phase + self.rng.uniform(-1, 1)) * (
                1 - np.exp(-t/.62)) * np.exp(-t/life)
        self.air(at, gain*.29, 4, 1050, 9600)

    def scatter(self, at, span, count, gain, kind):
        """Shrinking bubbles, paper fibres, sparks or bouncing fragments."""
        for _ in range(count):
            u, size = self.rng.random(2)
            pos = at + span*u**1.4
            level = gain * (1-.68*u) * self.rng.uniform(.4, 1.1)
            if kind == "water":
                x, t = self.event(pos, 74)
                freq = 730 + 2020*size**2
                phase = .002*np.pi*freq*(t+.006*t*t)
                x += level*np.sin(phase)*np.exp(-t/(16-10*size))*(1-np.exp(-t/.35))
                self.air(pos, level*.35, 2, 2300, 10500)
            elif kind == "glass":
                self.strike(pos, self.rng.choice([G,A,C,HIGH,F*2,A*2]), level, 16+44*size)
            else:
                self.air(pos, level, .5+3*size, 900+size*1500,
                         7400 if kind == "paper" else 13200, .14)

    def flick(self, at, level, width):
        # Flex of laminated stock, then a second contact along the loose edge.
        self.air(at, level, width, 780, 2350, .62)
        self.air(at, level*.57, width*.7, 2400, 7700, .82)
        self.air(at+width*.78, level*.55, width*.51, 1200, 4900, .4)
        self.scatter(at, width*2, 7, level*.31, "paper")

    def arc(self, at, gain, span):
        self.air(at, gain, 4, 1100, 14200, .1)
        self.air(at, gain*.45, span*.45, 780, 2300)
        # Intermittent re-strikes as the gap opens.
        for k in range(9):
            self.air(at+span*(k/9)**1.65, gain*(.7-.062*k), 1.8, 2600, 12900, .09)

    def punch(self, at, gain):
        x, t = self.event(at, 230)
        x += gain*np.sin(.002*np.pi*(73.42*t+72*13*(1-np.exp(-t/13))))*np.exp(-t/43)
        self.air(at, .44*gain, 22, 620, 1650)

    def flourish(self, at, spacing, notes, gain, decay, kind="brass"):
        for i, pitch in enumerate(notes):
            pos = at + spacing*i + (self.rng.uniform(-4, 4) if i else 0)
            self.strike(pos, pitch, gain*(.78+.22*(i == len(notes)-1)), decay, kind)
            self.scatter(pos, spacing, 6, gain*.24, "spark")


def cards(s, name):
    if name == "hover":
        s.air(0, .7, 6, 830, 2760, .8)
    elif name == "card-select":
        s.flick(0, 1, 4)
    elif name == "card-draw":
        s.flick(0, .69, 9)
        s.air(0, .39, 42, 980, 5100, 21)
        s.scatter(4, 109, 26, .28, "paper")
        s.flick(68, .54, 11)
    elif name == "card-play":
        s.flick(0, 1, 17)
        s.flick(14, .67, 9)
        s.air(3, .44, 34, 680, 1590, 4)
    elif name == "card-mute":
        s.flick(0, .82, 14)
        s.air(0, .64, 76, 570, 1150, 6)
        s.air(65, .42, 25, 760, 1780)
        s.flick(127, .57, 7)
    else:
        for i in range(37):
            s.flick(560*(i/37)**1.24, s.rng.uniform(.38,.85), s.rng.uniform(4,10))
        s.flick(632, 1, 19)
        s.flick(663, .53, 15)


def element(s, name):
    if name == "fire":
        s.air(0, .91, 7, 950, 6400)
        s.air(0, .85, 83, 650, 2400, 14)
        s.air(0, .49, 96, 2100, 10300, 3)
        s.scatter(0, 390, 61, .81, "spark")
    elif name == "volt":
        s.arc(0, 1, 78)
        s.arc(92, .61, 48)
        s.air(0, .24, 68, 4900, 14700)
    elif name in ("venom", "splash"):
        fizz = name == "venom"
        s.air(0, .68, 6, 760, 3200)
        s.air(0, .38 if fizz else .87, 91, 1600, 10500, 1 if fizz else 8)
        s.scatter(0, 375, 76 if fizz else 32, 1, "water")
        s.scatter(0, 328, 66, .35, "spark")
        if not fizz:
            s.air(0, .73, 47, 720, 1800)
    elif name == "frost":
        s.strike(0, HIGH, 1, 93)
        s.scatter(0, 325, 18, .53, "glass")
        s.air(0, .36, 72, 4400, 11600)
    elif name == "gold":
        for at, level in [(0,1), (63,.74), (109,.49), (141,.32)]:
            s.strike(at, HIGH, level, 88, "brass")
            s.air(at, level*.65, 24, 4600, 10600)
    elif name == "void":
        s.strike(0, D, .86, 105, "steel")
        s.air(0, .37, 133, 720, 1900)
        s.air(0, .34, 105, 2400, 9300, 72)
        s.x[:] = s.x[::-1].copy()
        s.x[-frames(122):] *= np.linspace(1, 0, frames(122))
        s.air(0, .48, 54, 800, 3500)
        s.strike(572, D, .73, 25, "steel")
    elif name == "prism":
        s.flourish(0, 59, [G,C,HIGH,A*2], .9, 99, "ice")
        s.air(0, .29, 117, 4200, 11200, 26)
    elif name == "circuit":
        for at, pitch in [(0,G), (33,D), (102,A), (119,C)]:
            s.strike(at, pitch, 1, 18, "steel")
            s.arc(at, .53, 18)
    elif name == "blade":
        s.air(0, .74, 64, 3200, 12400, 12)
        s.strike(0, HIGH, 1, 82, "steel")
        s.scatter(25, 120, 26, .64, "spark")
    elif name == "forge":
        s.strike(0, D, 1, 134, "steel")
        s.arc(0, .78, 61)
        s.strike(153, A, .45, 67, "steel")
        s.scatter(0, 418, 41, .52, "spark")
    elif name == "paper":
        s.air(0, .76, 48, 1900, 10300)
        s.scatter(0, 198, 39, .68, "paper")
        s.flick(39, .6, 17)
    else:
        raise ValueError(name)


def blast(s, name):
    s.punch(0, 2.1)
    s.air(0, .84, 37, 1550, 11500)
    s.scatter(6, 690, 46, .42, "glass")
    if name == "toxic-blast":
        s.air(0, .83, 125, 670, 2200, 21)
        s.scatter(0, 779, 145, 1.12, "water")
        s.scatter(63, 450, 79, .88, "spark")
    elif name == "acid-current":
        s.scatter(0, 810, 95, .92, "water")
        for at in (0, 56, 141, 285, 329, 477):
            s.arc(at, 1.06-at/960, 73)
        s.air(0, .42, 217, 4000, 11800)
    elif name == "overcharge":
        for i in range(12):
            s.arc(364*(1-(1-i/12)**2), .52+i*.038, 35)
        s.punch(368, 2.3)
        s.strike(368, A, 1.25, 135, "steel")
        s.air(368, .87, 100, 1300, 13900)
    elif name == "steam-burst":
        s.strike(0, D, 1.2, 73, "steel")
        s.air(0, .83, 198, 850, 3900, 32)
        s.air(18, .62, 211, 3900, 12300, 72)
        s.scatter(220, 716, 57, .75, "water")
    elif name == "chain-bolt":
        for at, level, pitch in [(0,1,D), (138,.83,G), (253,.78,A), (461,1.1,HIGH)]:
            s.arc(at, level*1.36, 115)
            s.strike(at, pitch, level, 91, "steel")
            s.punch(at+12, level*1.4)
            s.scatter(at, 227, 23, level*.63, "spark")
    elif name == "crystallize":
        s.flourish(0, 78, [D,A,C,HIGH,F*2,A*2], 1.1, 161, "ice")
        s.scatter(82, 767, 78, .68, "glass")
        s.air(0, .56, 220, 4800, 12000)
    elif name == "chain-burst":
        s.arc(0, 1.4, 126)
        s.punch(92, 2.6)
        s.air(60, 1, 130, 610, 2900, 17)
        s.scatter(90, 576, 100, .88, "glass")
        s.scatter(0, 714, 133, .95, "spark")
        s.strike(95, D, 1.4, 142, "steel")
    else:
        raise ValueError(name)


def design(s, name):
    if name in PAPER:
        cards(s, name)
    elif name.startswith("fx-"):
        element(s, name[3:])
    elif name.startswith("reaction-") or name == "chain-burst":
        blast(s, name.removeprefix("reaction-"))
    elif name in TICKS:
        pitch, life, tap = {
            "score-roll": (D, 14, .44),
            "score-chip": (F, 37, .34),
            "score-mult": (A, 43, .58),
        }[name]
        s.strike(0, pitch, 1, life, "tile")
        s.air(0, tap, life*.39, 1900, 7850, .85)
        s.air(4, tap*.76, life*.42, 680, 1280)
        if name == "score-mult":
            s.strike(24, A, .54, 24, "brass")
    elif name == "score-slam":
        s.punch(0, 2.7)
        s.strike(0, D, 1.25, 103, "steel")
        s.arc(0, .93, 66)
        s.strike(48, HIGH, .81, 124, "brass")
        s.scatter(12, 535, 53, .66, "glass")
    elif name in ("boss-intro", "lose", "last-hand"):
        # Interlocking steel gates and a fading pressure leak.
        events = {
            "last-hand": [(0, A), (172, D)],
            "lose": [(0, C), (211, A), (475, F), (853, D)],
            "boss-intro": [(0, D), (296, D), (631, A), (754, D), (1203, D)],
        }[name]
        for at, pitch in events:
            if name != "last-hand":
                s.punch(at, 2.4)
            s.strike(at, pitch, 1, 87 if name == "last-hand" else 181, "steel")
            s.air(at, .57, 113, 590, 1280)
            s.arc(at, .68, 37)
        if name == "lose":
            s.air(780, .43, 216, 1100, 7200, 66)
        elif name == "boss-intro":
            s.scatter(610, 1100, 73, .55, "spark")
    elif name == "buy":
        s.flick(0, .51, 10)
        s.strike(0, C, 1, 43, "brass")
        s.strike(68, HIGH, .69, 52, "tile")
        s.air(0, .42, 22, 3400, 8100)
        s.air(66, .38, 31, 3400, 8000)
    elif name == "pack-open":
        s.flick(0, .8, 17)
        s.air(0, .63, 176, 2900, 11300, 27)
        s.scatter(0, 436, 115, 1, "spark")
        s.flick(286, 1, 21)
        s.scatter(295, 320, 17, .42, "glass")
    elif name == "reaction":
        s.strike(0, G, 1, 71)
        s.scatter(0, 176, 11, .49, "glass")
    elif name == "catalyst":
        s.arc(0, .8, 68)
        s.scatter(0, 460, 52, .86, "water")
        s.flourish(0, 97, [D,F,A], 1, 96, "steel")
    else:
        spacing, notes, life, kind = {
            "pattern": (54, [F,A,HIGH], 65, "ice"),
            "score-xmult": (43, [D,A,HIGH], 91, "steel"),
            "pack-reveal": (79, [A,C], 96, "ice"),
            "tag-gain": (91, [G,A,F*2], 101, "brass"),
            "critical-sign": (64, [D,D,G,A,HIGH], 109, "steel"),
            "round-clear": (164, [D,F,A,C,HIGH], 198, "brass"),
            "win": (194, [D,A,C,HIGH,G,A,HIGH,A*2], 232, "brass"),
        }[name]
        s.flourish(0, spacing, notes, 1, life, kind)
        s.flick(0, .64, 13)
        end = spacing*(len(notes)-1)
        s.air(0, .31, life, 2700, 10300, 18)
        s.scatter(end, life*3, 24, .42, "glass")
        if name in ("critical-sign", "round-clear", "win", "score-xmult"):
            s.arc(0, .72, 59)
            s.strike(end, D, 1, life, "steel")
            s.air(end, .52, life*.72, 750, 2100)
            s.scatter(0, end+life*2, 55, .48, "spark")


def finish(s, name):
    # Small room, with sparse reflections before the diffuse part.
    soft = name in PAPER | TICKS | {"buy"}
    ir = np.zeros(frames(59 if soft else 154))
    ir[0] = 1
    for delay, level in [(3.7,.12), (8.3,-.09), (13.1,.06)]:
        ir[frames(delay)] = level
    tail = ir[frames(15):]
    tail[:] = s.rng.normal(size=len(tail))*np.exp(-np.arange(len(tail))*5/len(tail))
    tail *= (.066 if soft else .21)/np.linalg.norm(tail)
    x = signal.fftconvolve(s.x, ir)[:len(s.x)]
    big = name.startswith("reaction-") or name in {"boss-intro","lose","chain-burst","score-slam"}
    x = band(x, 44 if big else 540, 6600 if soft else 12800, 4)
    x -= (.62 if name in PAPER else .48)*band(x, 2480, 4520, 1)
    # Look ahead over adjacent contacts, keeping each individual attack intact.
    power = ndimage.uniform_filter1d(x*x, frames(34))
    x /= (np.maximum(power, 0) + .017*power.max())**.23
    x *= np.minimum(1, (np.arange(len(x))+1)/frames(.72 if soft else .22))
    fade = min(frames(46), len(x)//4)
    x[-fade:] *= np.cos(np.linspace(0, np.pi/2, fade))**2
    target = 10**(MIX[name][1]/20)
    x *= target/np.sqrt(np.mean(x*x))
    ceiling = .76 if soft or name == "score-xmult" else .86
    # Smooth knee only on the crest of short impacts.
    excess = np.maximum(abs(x) - .65*ceiling, 0)
    return x + np.sign(x)*(.35*ceiling*np.tanh(excess/(.35*ceiling))-excess)


def main():
    files = sys.argv[1:] or [name+".wav" for name in MIX]
    for filename in files:
        name = filename.removesuffix(".wav")
        if name not in MIX or filename != name+".wav":
            raise SystemExit(f"Unknown SFX target: {filename}")
        scene = Scene(name)
        design(scene, name)
        samples = np.rint(finish(scene, name)*32767).astype("<i2")
        with wave.open(str(OUT / filename), "wb") as out:
            out.setparams((1, 2, SR, 0, "NONE", "not compressed"))
            out.writeframes(samples.tobytes())


if __name__ == "__main__":
    main()
