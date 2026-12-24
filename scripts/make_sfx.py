"""Renders the impact sounds, tuned to D so rising hits stay in key with the music.

    python scripts/make_sfx.py OUT_DIR        (needs numpy, writes mono WAV)
"""
import sys
import wave

import numpy as np

from make_music import SR, TAU, bass, clap, crash, env, ep, hz, kick, mallet, noise, pluck, tom


def mix(*parts):
    """parts: (start seconds, signal, gain)"""
    n = max(int(s * SR) + len(x) for s, x, _ in parts)
    out = np.zeros(n)
    for s, x, g in parts:
        i = int(s * SR)
        out[i : i + len(x)] += x * g
    return out


def sweep(f0, f1, seconds, decay):
    t = np.arange(int(seconds * SR)) / SR
    f = f1 + (f0 - f1) * np.exp(-t / (seconds * .3))
    return np.sin(TAU * np.cumsum(f) / SR) * np.exp(-t / decay)


def rise(lo, hi, seconds):
    n = int(seconds * SR)
    return noise(n, lo, hi) * np.linspace(0, 1, n) ** 2


def short(x, seconds, fade=.03):
    n = int(seconds * SR)
    x = x[:n].copy()
    f = int(fade * SR)
    x[-f:] *= np.linspace(1, 0, f)
    return x


def click(gain=1.0):
    n = int(.012 * SR)
    return noise(n, 1800, 9000) * np.linspace(1, 0, n) ** 2 * gain


def arp(notes, step, voice):
    return [(i * step, voice(n), .8 + .05 * i) for i, n in enumerate(notes)]


def chord(notes, voice, at=0.0, gain=.5):
    return [(at, voice(n), gain) for n in notes]


SOUNDS = {
    # Card score: short and bright, replayed up the scale.
    "score-chip": lambda: short(mix((0, mallet(74, .3), 1), (0, pluck(74, .2, 3), .35), (0, click(), .35)), .26),
    "score-mult": lambda: short(mix((0, pluck(74, .3, 6), .9), (0, pluck(81, .3, 4), .45), (0, sweep(420, 120, .12, .05), .7), (0, click(), .5)), .34),
    "score-xmult": lambda: short(mix((0, kick(1.3), 1), *chord([62, 69, 74, 81], lambda n: pluck(n, .6, 8), 0, .5), (0, sweep(1400, 90, .3, .12), .4), (0, clap(), .5)), .62, .15),
    "score-slam": lambda: short(mix((0, kick(1.6), 1.2), (0, sweep(170, 38, .7, .24), 1.1), (0, crash(), .55), *chord([50, 57, 62, 65, 69], lambda n: pluck(n, .9, 6), .01, .32)), 1.1, .5),
    "score-roll": lambda: short(mix((0, mallet(86, .1), .6), (0, click(), .5)), .07),
    "round-clear": lambda: short(mix((0, kick(1), .8), *arp([62, 65, 69, 74, 77, 81], .07, lambda n: pluck(n, .5, 6)), *chord([62, 69, 74, 78, 81, 86], lambda n: ep(n, 1.4, 1.2), .44, .42), (.44, crash(), .45), (.44, kick(1), .8)), 1.7, .7),
    "pattern": lambda: short(mix((0, ep(74, .4, 1.4), .7), (.045, ep(81, .4, 1.4), .6)), .4, .15),
    "tag-gain": lambda: short(mix(*arp([74, 77, 81, 86, 89], .055, lambda n: mallet(n, .3)), (.22, ep(86, .8, 1.3), .5), (0, click(), .5)), .8, .3),
    "boss-intro": lambda: short(mix((0, rise(300, 5000, .42), .5), (.42, kick(1.7), 1.3), (.42, tom(33), 1), (.42, crash(), .5), *chord([38, 45, 50, 51, 57], lambda n: pluck(n, 1.6, 7), .42, .42), (.95, kick(1.5), .9), *chord([37, 44, 49, 56], lambda n: pluck(n, 1.6, 6), .95, .38)), 2.1, .8),
    # Reactions: "reaction" climbs a semitone per chain link, "chain-burst" lands the multiplier.
    "reaction": lambda: short(mix((0, click(), .6), (0, sweep(180, 620, .09, .06), .7), (.03, pluck(74, .35, 7), .8), (.03, pluck(81, .3, 5), .4), (.03, mallet(86, .25), .4)), .36, .12),
    "chain-burst": lambda: short(mix((0, kick(1.9), 1.3), (0, sweep(260, 32, .9, .28), 1.2), (0, crash(), .8), (0, clap(), .6), (0, noise(int(.5 * SR), 200, 3200) * np.exp(-np.arange(int(.5 * SR)) / SR / .12), .8), *chord([50, 57, 62, 66, 69, 74], lambda n: pluck(n, 1.0, 9), .01, .36)), 1.2, .5),
    "critical-sign": lambda: short(mix(*arp([62, 68, 74], .11, lambda n: ep(n, .5, 3)), (0, rise(400, 4000, .33), .3), (.33, mallet(86, .5), .6)), .85, .35),
    "last-hand": lambda: short(mix((0, tom(33), 1), (.19, tom(31), .75), (0, bass(38, .5, 1), .25)), .6, .2),
    "hover": lambda: short(mix((0, mallet(93, .1), .3), (0, click(), .5)), .035, .015),
}


def grit(lo, hi, seconds, decay, attack=.002):
    n = int(seconds * SR)
    t = np.arange(n) / SR
    return noise(n, lo, hi) * np.minimum(1, t / attack) * np.exp(-t / decay)


def buzz(freq, seconds, rate, decay):
    t = np.arange(int(seconds * SR)) / SR
    return np.sign(np.sin(TAU * freq * t + 4 * np.sin(TAU * rate * t))) * (np.sin(TAU * rate * 1.7 * t) > -.2) * np.exp(-t / decay)


def bubbles(notes, step):
    return [(i * step, sweep(hz(n), hz(n + 9), .09, .05), .7) for i, n in enumerate(notes)]


# One signature per effect theme (app/fx/themes.ts). Each sits on D or A so the
# pitch offsets there keep every MOD in the key of the soundtrack.
THEMES = {
    "fx-fire": lambda: short(mix((0, grit(250, 2600, .55, .16, .03), 1), (.02, grit(1800, 7000, .4, .09), .35), (0, sweep(240, 70, .35, .12), .7), (.03, pluck(62, .4, 3), .35)), .52, .2),
    "fx-volt": lambda: short(mix((0, buzz(587, .3, 47, .09), .5), (0, grit(3000, 11000, .2, .035), .8), (.07, buzz(880, .2, 63, .06), .35), (.07, grit(4000, 12000, .12, .02), .6)), .34, .12),
    "fx-venom": lambda: short(mix(*bubbles([62, 69, 65, 74], .06), (0, sweep(330, 110, .4, .16), .6), (.05, grit(500, 1800, .3, .1), .25)), .48, .15),
    "fx-frost": lambda: short(mix((0, grit(5000, 13000, .25, .04), .5), *[(i * .03, mallet(n, .3), .55) for i, n in enumerate([86, 93, 89, 98])], (0, ep(74, .6, 1.8), .4)), .6, .25),
    "fx-gold": lambda: short(mix(*[(i * .05, mallet(n, .3), .7) for i, n in enumerate([81, 86, 93])], (.1, ep(86, .6, 2.2), .45), (0, grit(6000, 13000, .1, .015), .5)), .5, .2),
    "fx-void": lambda: short(mix((0, rise(150, 1400, .22), .8), (.2, sweep(120, 30, .55, .2), 1.2), (.2, kick(1.2), .8), (.2, pluck(50, .6, 2.5), .5), (.2, pluck(56, .5, 2.5), .25)), .8, .3),
    "fx-prism": lambda: short(mix(*[(i * .045, ep(n, .6, 1.5), .5) for i, n in enumerate([62, 69, 74, 78, 81, 86])], (0, grit(5000, 12000, .5, .15, .1), .18)), .85, .35),
    "fx-circuit": lambda: short(mix(*[(i * .04, buzz(hz(n), .05, 1, .03), .4) for i, n in enumerate([74, 81, 86, 81, 93])], (0, click(), .6)), .27, .06),
    "fx-blade": lambda: short(mix((0, grit(2500, 11000, .2, .05, .03), .9), (.05, ep(93, .5, 3.0), .35), (.05, ep(98, .5, 3.0), .2), (.05, sweep(1800, 500, .1, .04), .3)), .5, .25),
    "fx-splash": lambda: short(mix((0, grit(500, 5200, .45, .13, .01), .9), *bubbles([69, 74, 81], .05), (0, sweep(420, 90, .25, .09), .6)), .5, .2),
    "fx-forge": lambda: short(mix((0, kick(1.4), .9), (0, ep(74, .5, 4.5), .5), (0, ep(80, .4, 4.5), .3), (0, grit(3000, 10000, .25, .06), .5)), .6, .25),
    "fx-paper": lambda: short(mix(*[(i * .035, grit(1800, 7500, .05, .014), .8) for i in range(5)], (.16, mallet(74, .3), .5)), .34, .1),
}


def main():
    out = sys.argv[1]
    for name, build in {**SOUNDS, **THEMES}.items():
        x = build()
        x = np.tanh(1.3 * x / np.abs(x).max()) * .9
        with wave.open(f"{out}/{name}.wav", "wb") as f:
            f.setnchannels(1)
            f.setsampwidth(2)
            f.setframerate(SR)
            f.writeframes((x * 32767).astype("<i2").tobytes())
        print(name, f"{len(x) / SR:.2f}s")


if __name__ == "__main__":
    main()
