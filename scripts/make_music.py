"""Renders the DECK MAYHEM soundtrack.

Every track shares one tempo, one length, and one theme, so the game can cross
fade between scenes at the same bar. All processing wraps around the loop point.

    python scripts/make_music.py OUT_DIR [track ...]     (needs numpy, writes WAV)
"""
import sys
import wave
from functools import lru_cache

import numpy as np

SR = 44100
BEAT = 30000  # samples, 88.2 BPM
BARS = 32
N = BEAT * 4 * BARS
TAU = 2 * np.pi
rng = np.random.default_rng(7)


def hz(midi):
    return 440 * 2 ** ((midi - 69) / 12)


# ── Harmony: (rootless voicing, bass note) per bar ──────────────────────────
DM, GM = [53, 57, 60, 64], [53, 57, 58, 62]
BB, FM = [50, 53, 57, 60], [52, 55, 57, 60]
AALT, A7B9 = [55, 61, 65, 72], [55, 58, 61, 64]
A = [(DM, 38), (DM, 36), (BB, 34), ([55, 61, 65], 33), (DM, 38), (GM, 31), ([55, 58, 62, 64], 40), (AALT, 33)]
B = [(FM, 41), ([55, 60, 62, 64], 40), (GM, 43), ([53, 55, 58, 61], 34), (FM, 33), ([53, 56, 59, 62], 32), (GM, 31), (A7B9, 33)]
C = [(BB, 34), ([52, 55, 57, 62], 36), ([52, 55, 60, 64], 33), (DM, 38), (GM, 31), ([52, 57, 58, 62], 36), (FM, 41), (AALT, 33)]
RUN = A + B + A + C
D7, C13 = [54, 60, 63, 57], [52, 57, 58, 62]
S1 = [(FM, 41), (D7, 38), (GM, 43), (C13, 36), ([55, 60, 64, 67], 33), (D7, 38), (GM, 43), (C13, 36)]
S2 = [(BB, 34), ([53, 55, 58, 61], 34), ([52, 55, 60, 64], 33), (DM, 38), (GM, 43), (C13, 36), (FM, 41), ([53, 58, 60, 62], 36)]
SHOP = S1 + S2 + S1 + S2
EB = [51, 55, 58, 62]
X = [([50, 57, 62, 65], 38), ([50, 57, 62, 65], 38), (EB, 39), ([50, 57, 62, 65], 38), ([50, 53, 58, 65], 34), ([50, 55, 58, 65], 31), (EB, 39), ([49, 55, 57, 64], 33)]
BOSS = X * 4

# ── Melodies: per bar, (beat, midi, length) ─────────────────────────────────
MEL_A = [
    [(.5, 69, .5), (1, 74, .5), (1.5, 77, 1), (2.75, 76, .25), (3, 74, 1)],
    [(.5, 72, .5), (1, 74, 1.5), (3, 69, .75)],
    [(.5, 65, .5), (1, 69, .5), (1.5, 74, 1), (2.75, 72, .25), (3, 70, 1)],
    [(0, 69, 1.5), (2, 73, .5), (2.5, 76, 1.25)],
    [(.5, 69, .5), (1, 74, .5), (1.5, 77, 1), (2.75, 79, .25), (3, 81, 1)],
    [(.5, 79, .5), (1, 77, .75), (2, 74, 1), (3.25, 70, .5)],
    [(0, 76, 1), (1.5, 74, .5), (2, 70, 1), (3, 67, .75)],
    [(0, 69, 1), (1.5, 73, .5), (2, 76, .5), (2.5, 77, .5), (3, 76, .75)],
]
MEL_B = [
    [(0, 72, 1.5), (1.5, 76, .5), (2, 79, 1.5)],
    [(0, 79, .5), (.5, 76, .5), (1, 72, 1.5), (3, 74, .75)],
    [(0, 77, 1.5), (1.5, 74, .5), (2, 70, 1), (3, 69, .75)],
    [(0, 70, 1), (1, 73, 1), (2, 77, 1.5)],
    [(0, 76, 1.5), (1.5, 72, .5), (2, 81, 1.5)],
    [(0, 80, 1), (1, 77, .5), (1.5, 74, .5), (2, 71, 1.5)],
    [(0, 70, .5), (.5, 74, .5), (1, 77, 1), (2, 81, .5), (2.5, 79, 1)],
    [(0, 76, 1.5), (2, 73, 1), (3, 69, .75)],
]
MEL_C = [
    [(0, 74, .75), (.75, 77, .25), (1, 81, 1.5), (3, 77, .75)],
    [(0, 79, .75), (.75, 76, .25), (1, 74, 1.5), (3, 72, .75)],
    [(0, 76, .75), (.75, 72, .25), (1, 79, 1.5), (3, 76, .75)],
    [(0, 77, 1), (1, 76, .5), (1.5, 74, 2)],
    [(0, 70, .5), (.5, 74, .5), (1, 77, .5), (1.5, 82, 1), (3, 81, .75)],
    [(0, 79, 1), (1, 76, .5), (1.5, 74, .5), (2, 70, 1.5)],
    [(0, 69, .5), (.5, 72, .5), (1, 76, .5), (1.5, 81, 1.5)],
    [(0, 81, .5), (.5, 79, .5), (1, 76, .5), (1.5, 73, .5), (2, 70, .5), (2.5, 67, .5), (3, 69, .75)],
]
MEL_S1 = [
    [(0, 81, .5), (.5, 79, .5), (1.5, 76, .5), (2, 72, 1), (3.5, 74, .5)],
    [(0, 75, .5), (.5, 74, .5), (1.5, 72, .5), (2, 69, 1), (3.5, 66, .5)],
    [(0, 67, .5), (.5, 70, .5), (1, 74, .5), (1.5, 77, 1), (3, 76, .5), (3.5, 74, .5)],
    [(0, 76, 1), (1.5, 74, .5), (2, 70, 1), (3.5, 67, .5)],
    [(0, 72, .5), (.5, 76, .5), (1.5, 79, .5), (2, 76, 1), (3.5, 74, .5)],
    [(0, 78, 1), (1.5, 75, .5), (2, 72, 1), (3.5, 69, .5)],
    [(0, 70, .5), (.5, 74, .5), (1, 77, .5), (1.5, 81, 1), (3, 79, .5), (3.5, 77, .5)],
    [(0, 76, .5), (.5, 74, .5), (1, 72, .5), (1.5, 70, .5), (2, 67, 1.5)],
]
MEL_S2 = [
    [(0, 77, 1.5), (1.5, 74, .5), (2, 81, 1.5)],
    [(0, 79, .5), (.5, 77, .5), (1, 73, 1.5), (3, 70, .75)],
    [(0, 72, 1.5), (1.5, 76, .5), (2, 79, 1.5)],
    [(0, 77, .5), (.5, 76, .5), (1, 74, 1.5), (3, 69, .75)],
    [(0, 70, .5), (.5, 74, .5), (1, 77, 1), (2, 82, .5), (2.5, 81, 1)],
    [(0, 79, 1), (1.5, 76, .5), (2, 74, 1), (3.5, 70, .5)],
    [(0, 72, .5), (.5, 76, .5), (1, 79, .5), (1.5, 81, 2)],
    [(0, 79, .5), (.5, 77, .5), (1, 74, .5), (1.5, 72, 1.5)],
]
MEL_X = [
    [(0, 74, .75), (.75, 77, .25), (1, 81, 1), (2.5, 80, .5), (3, 77, .75)],
    [(0, 74, 1.5), (2, 69, .5), (2.5, 72, .5), (3, 74, .75)],
    [(0, 75, .75), (.75, 79, .25), (1, 82, 1), (2.5, 81, .5), (3, 79, .75)],
    [(0, 77, 1.5), (2, 74, 1.5)],
    [(0, 77, .75), (.75, 74, .25), (1, 82, 1.5), (3, 81, .75)],
    [(0, 79, 1), (1, 77, .5), (1.5, 74, .5), (2, 70, 1.5)],
    [(0, 75, 1), (1, 79, 1), (2, 82, 1.5)],
    [(0, 81, 1), (1, 79, .5), (1.5, 76, .5), (2, 73, 1), (3, 69, .75)],
]


# ── Voices ──────────────────────────────────────────────────────────────────
def env(n, attack, release, decay=None):
    t = np.arange(n) / SR
    e = np.minimum(1, t / max(attack, 1e-4))
    if decay:
        e *= np.exp(-t / decay)
    r = max(1, int(release * SR))
    tail = np.ones(n)
    tail[-r:] = np.linspace(1, 0, min(r, n))[-min(r, n):] ** 1.5
    return e * tail


@lru_cache(None)
def ep(midi, beats, bright):
    """Soft FM electric piano."""
    n = int(beats * BEAT + .25 * SR)
    t = np.arange(n) / SR
    w = TAU * hz(midi) * t
    body = np.sin(w + bright * np.exp(-t / .35) * np.sin(w) + .15 * np.sin(2 * w))
    tine = .12 * bright * np.exp(-t / .07) * np.sin(7 * w)
    return (body + tine) * env(n, .004, .22, 1.5)


@lru_cache(None)
def bell(midi, beats):
    n = int(beats * BEAT + 1.2 * SR)
    t = np.arange(n) / SR
    w = TAU * hz(midi) * t
    return (np.sin(w + 1.1 * np.exp(-t / .25) * np.sin(3.5 * w)) + .3 * np.sin(2 * w) * np.exp(-t / .3)) * env(n, .003, .5, .7)


@lru_cache(None)
def mallet(midi, beats):
    n = int(.7 * SR)
    t = np.arange(n) / SR
    w = TAU * hz(midi) * t
    return np.sin(w) * env(n, .002, .1, .22) + .35 * np.sin(4 * w) * env(n, .001, .1, .06) + .12 * np.sin(9.2 * w) * env(n, .001, .1, .02)


@lru_cache(None)
def pluck(midi, beats, bright):
    """Saw whose upper harmonics die first, like a closing filter."""
    n = int(beats * BEAT + .15 * SR)
    t = np.arange(n) / SR
    f = hz(midi)
    out = np.zeros(n)
    for h in range(1, min(28, int(9000 / f)) + 1):
        out += np.sin(TAU * f * h * t) / h * np.exp(-t * (1.2 + h * h * .5 / bright))
    return out * env(n, .003, .1)


@lru_cache(None)
def bass(midi, beats, drive):
    n = int(beats * BEAT * .96)
    t = np.arange(n) / SR
    f = hz(midi)
    out = 1.0 * np.sin(TAU * f * t)
    for h in range(2, 14):
        out += (.75 / h) * np.sin(TAU * f * h * t) * np.exp(-t * h * (1.4 / drive))
    return np.tanh(out * (1 + drive * .6)) * env(n, .004, .05, 1.8)


@lru_cache(None)
def pad(midi, beats, cutoff):
    """Three detuned saws per side, band limited by a gentle roll off."""
    n = int(beats * BEAT + .6 * SR)
    t = np.arange(n) / SR
    out = np.zeros((2, n))
    for side in (0, 1):
        for d in (-.09, .02, .1):
            f = hz(midi + d * (1 if side else -1.15))
            ph = rng.random() * TAU
            for h in range(1, int(5000 / f) + 1):
                out[side] += np.sin(TAU * f * h * t + ph * h) / h / (1 + (f * h / cutoff) ** 2)
    return out * env(n, .35, .6) / 3


@lru_cache(None)
def choir(midi, beats):
    n = int(beats * BEAT + .5 * SR)
    t = np.arange(n) / SR
    out = np.zeros((2, n))
    for side in (0, 1):
        for d in (-.12, .07):
            f = hz(midi + d * (1 if side else -1))
            w = TAU * f * t + .12 * np.sin(TAU * (4.6 + side * .5) * t)
            for h in range(1, int(4200 / f) + 1):
                q = f * h
                formant = np.exp(-((q - 650) / 260) ** 2) + .6 * np.exp(-((q - 1080) / 240) ** 2) + .16 * np.exp(-((q - 2700) / 500) ** 2) + .1
                out[side] += np.sin(w * h) * formant / h ** .6
    return out * env(n, .18, .45) / 2


def lead(notes, wave_kind, vibrato=.18):
    """One monophonic line with glide and delayed vibrato, on the loop ring."""
    out = np.zeros(N)
    prev = None
    for start, midi, length in notes:
        n = int(length * BEAT + .12 * SR)
        t = np.arange(n) / SR
        glide = 0 if prev is None else (prev - midi) * np.exp(-t / .022)
        vib = vibrato * np.minimum(1, np.maximum(0, t - .16) / .25) * np.sin(TAU * 5.4 * t)
        f = hz(midi + glide + vib)
        ph = TAU * np.cumsum(f) / SR
        top = min(22, int(7500 / hz(midi)))
        sig = np.zeros(n)
        for h in range(1, top + 1):
            if wave_kind == "square" and h % 2 == 0:
                continue
            amp = {"tri": 1 / h ** 2.2, "square": .7 / h ** 1.35, "saw": .62 / h ** 1.15}[wave_kind]
            sig += amp * np.sin(ph * h) * (1 + .5 * np.exp(-t / .08) * (h > 3))
        place(out, start, sig * env(n, .012, .11, 2.6))
        prev = midi
    return out


# ── Drums ───────────────────────────────────────────────────────────────────
def noise(n, lo, hi):
    spec = np.fft.rfft(rng.standard_normal(n))
    q = np.fft.rfftfreq(n, 1 / SR)
    spec *= 1 / (1 + (lo / np.maximum(q, 1)) ** 4) / (1 + (q / hi) ** 4)
    x = np.fft.irfft(spec, n)
    return x / np.abs(x).max()


def kick(hard=1.0):
    n = int(.42 * SR)
    t = np.arange(n) / SR
    f = 55 + 95 * np.exp(-t / .028) + 60 * hard * np.exp(-t / .006)
    x = np.sin(TAU * np.cumsum(f) / SR) * env(n, .001, .08, .16)
    return np.tanh(x * (1.2 + hard)) + .15 * hard * noise(n, 1500, 7000) * np.exp(-t / .005)


def snare(hard=1.0):
    n = int(.32 * SR)
    t = np.arange(n) / SR
    tone = np.sin(TAU * 186 * t + 3 * np.exp(-t / .01)) * np.exp(-t / .06)
    return .55 * tone + (.5 + .25 * hard) * noise(n, 900, 7500) * np.exp(-t / (.07 + .04 * hard))


def rim():
    n = int(.09 * SR)
    t = np.arange(n) / SR
    return (np.sin(TAU * 1720 * t) + .6 * np.sin(TAU * 820 * t)) * np.exp(-t / .012) * .6


def hat(length):
    n = int((length * 4 + .02) * SR)
    t = np.arange(n) / SR
    return noise(n, 6500, 13000) * np.exp(-t / length) * 1.9


def clap():
    n = int(.3 * SR)
    t = np.arange(n) / SR
    e = sum(np.exp(-np.maximum(0, t - d) / .008) * (t >= d) for d in (0, .011, .023)) * .5 + np.exp(-np.maximum(0, t - .03) / .07) * (t >= .03)
    return noise(n, 900, 5200) * e * .6


def tom(midi):
    n = int(.45 * SR)
    t = np.arange(n) / SR
    f = hz(midi) * (1 + .6 * np.exp(-t / .03))
    return np.sin(TAU * np.cumsum(f) / SR) * env(n, .001, .1, .16) + .08 * noise(n, 400, 4000) * np.exp(-t / .02)


def crash():
    n = int(2.4 * SR)
    t = np.arange(n) / SR
    return noise(n, 3200, 12000) * np.exp(-t / .6) * .8


KIT = {
    "k": kick(.5), "K": kick(1.2), "s": snare(.3), "S": snare(1.2), "r": rim(), "h": hat(.018), "o": hat(.09),
    "x": hat(.035), "c": clap(), "C": crash(), "t": tom(45), "T": tom(38), "u": tom(50),
}


# ── Ring buffer mixing ──────────────────────────────────────────────────────
def place(buf, beat, sig, gain=1.0):
    start = int(round(beat * BEAT)) % N
    end = start + len(sig)
    if end <= N:
        buf[start:end] += sig * gain
    else:
        cut = N - start
        buf[start:] += sig[:cut] * gain
        buf[: end - N] += sig[cut:] * gain


class Mix:
    def __init__(self):
        self.dry = np.zeros((2, N))
        self.wet = np.zeros((2, N))
        self.kicks = []

    def add(self, sig, gain, pan=0.0, send=0.0):
        """Adds a full-length mono or stereo stem."""
        if sig.ndim == 1:
            angle = (pan + 1) * np.pi / 4
            sig = np.stack([sig * np.cos(angle), sig * np.sin(angle)]) * 1.2
        self.dry += sig * gain
        self.wet += sig * gain * send

    def chords(self, prog, voice, hits, gain, pan=0.0, send=.2, spread=.012, bars=range(BARS), shift=0):
        """hits: (beat, length, velocity) inside each bar."""
        stereo = np.zeros((2, N))
        for bar in bars:
            notes, _ = prog[bar]
            for beat, length, vel in hits:
                for i, note in enumerate(notes):
                    sig = voice(note + shift, length)
                    at = bar * 4 + swing(beat) + i * spread
                    if sig.ndim == 1:
                        side = pan + (i - 1.5) * .16
                        angle = (np.clip(side, -1, 1) + 1) * np.pi / 4
                        place(stereo[0], at, sig, vel * np.cos(angle))
                        place(stereo[1], at, sig, vel * np.sin(angle))
                    else:
                        place(stereo[0], at, sig[0], vel)
                        place(stereo[1], at, sig[1], vel)
        self.add(stereo, gain, send=send)

    def bassline(self, prog, pattern, gain, drive, bars=range(BARS)):
        """pattern: (beat, length, semitone offset, velocity); offset 'n' leads into the next root."""
        buf = np.zeros(N)
        for bar in bars:
            root = prog[bar][1]
            nxt = prog[(bar + 1) % BARS][1]
            for beat, length, off, vel in pattern:
                note = nxt + (1 if nxt <= root else -1) if off == "n" else root + off
                place(buf, bar * 4 + swing(beat), bass(note, length, drive), vel)
        self.add(buf, gain)

    def drums(self, patterns, gain, bars=range(BARS), send=.05):
        """patterns: kit letter -> 16-step string, digits are velocity 1-9."""
        pans = {"h": .28, "x": .35, "o": .28, "r": -.25, "u": -.35, "t": 0, "T": .35, "C": -.2}
        for key, steps in patterns.items():
            buf = np.zeros(N)
            for bar in bars:
                row = steps[(bar - bars[0]) % len(steps)] if isinstance(steps, list) else steps
                for i, ch in enumerate(row):
                    if ch in ".-":
                        continue
                    vel = int(ch) / 9 * (1 + rng.uniform(-.07, .07))
                    at = bar * 4 + swing(i / 4) + rng.uniform(-.004, .004)
                    place(buf, at, KIT[key], vel)
                    if key in "kK":
                        self.kicks.append(at)
            self.add(buf, gain, pans.get(key, 0), send * (3 if key in "sScrC" else 1))

    def render(self, warmth, room, duck, level):
        # Echo and reverb are circular so the tail of bar 32 lands on bar 1.
        wet = self.wet
        echo = sum(np.roll(wet[::-1] if k % 2 else wet, int(BEAT * .75 * k), axis=1) * .42 ** k for k in (1, 2, 3))
        n = int(room * 3 * SR)
        t = np.arange(n) / SR
        ir = np.stack([noise(n, 180, 4200) * np.exp(-t / (room * .45)) * np.minimum(1, t / .012) for _ in range(2)])
        ir /= np.sqrt((ir ** 2).sum(1, keepdims=True))
        size = np.zeros((2, N))
        size[:, :n] = ir
        verb = np.fft.irfft(np.fft.rfft(wet + .4 * echo) * np.fft.rfft(size), N)
        x = self.dry
        if self.kicks and duck:
            g = np.zeros(N)
            shape = np.exp(-np.arange(int(.3 * SR)) / SR / .09)
            for at in self.kicks:
                place(g, at, shape)
            x = x * (1 - duck * np.minimum(1, g))
        x = x + .5 * echo + .55 * verb
        spec = np.fft.rfft(x)
        q = np.fft.rfftfreq(N, 1 / SR)
        spec *= 1 / np.sqrt(1 + (q / warmth) ** 4) * (q ** 2 / (q ** 2 + 28 ** 2))
        x = np.fft.irfft(spec, N)
        x *= level / np.sqrt((x ** 2).mean())
        return np.tanh(x * 1.15) / 1.15


SWING = 0.0


def swing(beat):
    """Delays every second 16th."""
    step = round(beat * 4)
    return beat + (SWING if abs(beat * 4 - step) < 1e-6 and step % 2 else 0)


def line(mels, bars, shift=0):
    return [(bar * 4 + swing(b), m + shift, d) for bar, mel in zip(bars, mels) for b, m, d in mel]


def arp(prog, voice, order, gain_curve, bars=range(BARS), shift=12, step=.25):
    buf = np.zeros(N)
    for bar in bars:
        notes = sorted(prog[bar][0])
        ladder = notes + [n + 12 for n in notes]
        for i in range(int(4 / step)):
            note = ladder[order[i % len(order)] % len(ladder)] + shift
            place(buf, bar * 4 + swing(i * step), voice(note), gain_curve(bar, i))
    return buf


# ── Tracks ──────────────────────────────────────────────────────────────────
def soft(m, b):
    return ep(m, b, .7)


def warm(m, b):
    return pad(m, b, 700)


def menu():
    m = Mix()
    m.chords(RUN, warm, [(0, 4, 1)], .05, send=.5)
    m.chords(RUN, soft, [(0, 1.75, .9), (2.5, 1.25, .55)], .085, send=.35, spread=.03)
    m.bassline(RUN, [(0, 2.4, 0, .9), (2.5, 1.2, 7, .5)], .2, .5)
    m.drums({"h": "3...2...3...2.1.", "r": "....4.......4..."}, .12, range(8, 32))
    m.drums({"k": "5.........4....."}, .3, range(8, 32))
    for bars, mel in ((range(0, 8), MEL_A), (range(8, 16), MEL_B), (range(24, 32), MEL_C)):
        buf = np.zeros(N)
        for at, note, d in line(mel, bars):
            place(buf, at, bell(note, d))
        m.add(buf, .1, .15, .6)
    m.add(lead(line(MEL_A, range(16, 24)), "tri"), .1, -.1, .5)
    return m.render(4200, 2.4, .1, .13)


def route():
    m = Mix()
    m.chords(RUN, warm, [(0, 4, 1)], .035, send=.4)
    m.bassline(RUN, [(0, .7, 0, 1), (1.5, .45, 0, .7), (2.75, .25, 7, .6), (3, .7, 12, .7)], .24, .8)
    m.drums({"k": "7.....5...4.....", "r": "....6.......6..4", "h": "4.2.4.2.4.2.4.22"}, .3)
    m.drums({"t": "..............56", "u": "............5..."}, .3, range(7, 32, 8))
    a = arp(RUN, lambda n: pluck(n, .22, 1.6), [0, 2, 4, 5, 3, 6, 4, 2], lambda b, i: .5 + .4 * (i % 4 == 0))
    m.add(a, .085, .3, .45)
    m.add(lead(line(MEL_B, range(8, 16)) + line(MEL_C, range(24, 32)), "tri"), .1, -.15, .45)
    return m.render(5200, 1.6, .2, .14)


GROOVE = ["7..3...5..6.....", "7..3...5..6...3."]


def run_mix(intense):
    m = Mix()
    m.chords(RUN, warm, [(0, 4, 1)], .035, send=.3)
    m.chords(RUN, soft, [(0, .7, .9), (.75, .5, .55), (2.5, .75, .75)], .085, send=.25)
    m.bassline(RUN, [(0, .7, 0, 1), (.75, .4, 0, .65), (1.75, .5, 7, .7), (2.5, .7, 0, .9), (3.25, .3, 12, .55), (3.5, .45, "n", .7)], .27, 1.3 if intense else .9)
    m.drums({"k": GROOVE, "s": "....7..2.1..7..2", "h": "5.3.5.35.35.5.34", "o": "..............3."}, .42)
    m.drums({"C": "4..............."}, .22, range(0, 32, 8))
    if intense:
        m.drums({"x": "3636363636363636", "c": "....6.......6..."}, .24)
        m.drums({"u": "........4.6.....", "t": "............6.7."}, .4, range(7, 32, 8))
        a = arp(RUN, lambda n: pluck(n, .2, 2.2), [0, 3, 5, 2, 4, 7, 5, 3], lambda b, i: .45 + .4 * (i % 3 == 0))
        m.add(a, .08, .35, .4)
        kind, shift = "square", 0
    else:
        kind, shift = "tri", 0
    m.add(lead(line(MEL_A, range(0, 8), shift) + line(MEL_B, range(8, 16), shift), kind), .115, .08, .4)
    m.add(lead(line(MEL_C, range(24, 32), shift), kind), .125, .08, .4)
    solo = np.zeros(N)
    for at, note, d in line(MEL_A, range(16, 24)):
        place(solo, at, bell(note + (12 if intense else 0), d))
        if intense:
            place(solo, at, pluck(note, max(.3, d), 2.5), .6)
    m.add(solo, .1, -.2, .5)
    return m.render(8200 if intense else 6800, 1.3, .28, .16 if intense else .15)


def shop():
    m = Mix()
    m.chords(SHOP, soft, [(0, .4, .8), (.75, .4, .7), (1.5, .6, .8), (2.5, .4, .65), (3.25, .5, .7)], .08, send=.2, shift=0)
    m.bassline(SHOP, [(0, .9, 0, 1), (1.5, .45, 7, .75), (2, .9, 7, .9), (3.5, .45, "n", .7)], .26, .5)
    m.drums({"k": "6.....4.6.....4.", "r": ["6..6..6...6..6..", "..6...6..6..6..."], "x": "4242424242424242"}, .28)
    m.drums({"C": "2..............."}, .2, range(0, 32, 16))
    buf = np.zeros(N)
    for at, note, d in line(MEL_S1 + MEL_S2 + MEL_S1, range(24)):
        place(buf, at, mallet(note, d))
        if at >= 64:
            place(buf, at, mallet(note + 12, d), .4)
    m.add(buf, .17, .18, .35)
    m.add(lead(line(MEL_S2, range(24, 32)), "tri"), .1, -.1, .4)
    m.chords(SHOP, warm, [(0, 4, 1)], .025, send=.3, bars=range(8, 32))
    return m.render(7000, 1.2, .12, .15)


RIFF = [(0, .22, 0, 1), (.5, .22, 0, .8), (.75, .22, 12, .8), (1.25, .22, 0, .9), (1.5, .22, 10, .7), (2, .22, 0, 1), (2.5, .22, 0, .8), (2.75, .22, 12, .8), (3.25, .22, 7, .8), (3.5, .22, 6, .8), (3.75, .22, 5, .7)]


def boss_mix(final):
    m = Mix()
    drive = 3.4 if final else 2.6
    m.bassline(BOSS, RIFF, .21, drive)
    stab = [(0, .3, 1), (1.75, .25, .8)] + ([(3, .3, .7)] if final else [])
    m.chords(BOSS, lambda n, b: pluck(n, b, 3), stab, .06, send=.35, spread=.002)
    m.chords(BOSS, choir, [(0, 4, 1)], .06 if final else .045, send=.5, bars=range(0 if final else 8, 32), shift=12)
    if final:
        m.drums({"K": ["8...6..38...6...", "8...6..38..66.6."], "S": "....8..3....8..5", "x": "7373737373737373"}, .42)
        m.drums({"C": "7..............."}, .32, range(0, 32, 4))
        a = arp(BOSS, lambda n: pluck(n, .16, 3), [0, 2, 4, 6, 7, 5, 3, 1], lambda b, i: .5 + .4 * (i % 4 == 0))
        m.add(a, .075, .4, .3)
    else:
        m.drums({"K": ["8.....5.8..5....", "8.....5.8..5..5."], "S": "....8.......8..3", "h": "6.4.6.4.6.4.6.44"}, .42)
        m.drums({"C": "6..............."}, .3, range(0, 32, 8))
    m.drums({"u": "6.6.............", "t": "....7.7.........", "T": "........8.8.8.88"}, .36, range(7, 32, 8))
    # The third section strips back to toms and the theme before the last push.
    m.drums({"T": "7..7..5.....7...", "t": "..........5..6.."}, .34, range(16, 24))
    m.add(lead(line(MEL_X, range(8, 16)), "saw"), .2, .06, .35)
    theme = line([MEL_A[0], MEL_A[1], MEL_X[2], MEL_X[3], MEL_X[4], MEL_A[5], MEL_X[6], MEL_X[7]], range(16, 24))
    m.add(lead(theme, "square"), .21, -.1, .5)
    m.add(lead(line(MEL_X, range(24, 32)), "saw"), .2, .06, .35)
    m.add(lead(line(MEL_X, range(24, 32), 12 if final else -12), "square"), .09, -.25, .35)
    if final:
        m.add(lead(line(MEL_X, range(0, 8)), "saw"), .17, .06, .35)
    return m.render(10000 if final else 9000, 1.5, .34, .175 if final else .165)


TRACKS = {
    "menu": (menu, .06),
    "route": (route, .05),
    "run": (lambda: run_mix(False), .055),
    "breakpoint": (lambda: run_mix(True), .045),
    "shop": (shop, .02),
    "boss": (lambda: boss_mix(False), .0),
    "final-boss": (lambda: boss_mix(True), .0),
}


def main():
    global SWING
    out, names = sys.argv[1], sys.argv[2:] or list(TRACKS)
    for name in names:
        build, SWING = TRACKS[name]
        x = build()
        pcm = (np.clip(x.T, -1, 1) * 32767).astype("<i2")
        with wave.open(f"{out}/bgm-{name}.wav", "wb") as f:
            f.setnchannels(2)
            f.setsampwidth(2)
            f.setframerate(SR)
            f.writeframes(pcm.tobytes())
        print(name, "peak", round(float(np.abs(x).max()), 2), flush=True)


if __name__ == "__main__":
    main()
