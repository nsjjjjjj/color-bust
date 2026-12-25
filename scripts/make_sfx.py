#!/usr/bin/env python3
"""Physical-modeling & modal foley synthesizer for MELTDOWN.

Generates all 43 mono 44.1 kHz 16-bit WAV sound effects as if recorded with a
microphone inside a real concrete reactor control room:
  - exciter -> inharmonic modal resonator banks (pipes, plates, glass, relays),
  - stick-slip friction scrapes, valve squeaks, Geiger pulses, arc-welder hum,
  - multi-event micro-choreography (contact, impact, friction, rattle, settle)
    with non-uniform timing,
  - concrete control-room early reflections + short diffuse room tail,
  - dynamic-mic coloration, gentle 3.5-5.5 kHz de-harshing, light preamp
    saturation, and a subtle room-tone noise floor that fades cleanly to zero.
"""

from __future__ import annotations

import hashlib
import math
import sys
import wave
from pathlib import Path

import numpy as np
from scipy import signal

SR = 44100
TARGET_PEAK_DBFS = -1.05

REPO_ROOT = Path(__file__).resolve().parent.parent
AUDIO_DIR = REPO_ROOT / "public" / "audio"

# Reference pitches (Hz) for struck pipes / physical horns in D minor
NOTES = {
    "D2": 73.42, "F2": 87.31, "G2": 98.00, "A2": 110.00, "C3": 130.81,
    "D3": 146.83, "F3": 174.61, "G3": 196.00, "A3": 220.00, "C4": 261.63,
    "D4": 293.66, "F4": 349.23, "G4": 392.00, "A4": 440.00, "C5": 523.25,
    "D5": 587.33, "F5": 698.46, "G5": 783.99, "A5": 880.00, "C6": 1046.50,
    "D6": 1174.66,
}

# Measured-style inharmonic mode ratio templates for physical objects
PIPE_MODES = (1.0, 2.71, 5.18, 8.32)             # hollow struck steel/brass pipe
BAR_MODES = (1.0, 2.756, 5.404, 8.933)           # free-free steel bar / relay pin
PLATE_MODES = (1.0, 1.59, 2.14, 2.30, 2.92, 3.60)  # steel hatch / blast door plate
GLASS_MODES = (1.0, 2.31, 4.18, 6.45, 9.12)      # hollow glass ampoule / sight tube
COIN_MODES = (1.0, 2.28, 3.84, 5.71)             # brass token / heavy coin
ANVIL_MODES = (1.0, 1.84, 2.79, 4.12, 5.88)      # forged steel anvil
HOUSING_MODES = (1.0, 1.73, 2.89, 4.41)          # Bakelite / aluminum switch box


# =============================================================================
# CORE PHYSICAL / ACOUSTIC DSP PRIMITIVES
# =============================================================================

def make_rng(name: str) -> np.random.Generator:
    digest = hashlib.sha256(f"meltdown-foley-v4:{name}".encode("utf-8")).digest()
    seed = int.from_bytes(digest[:8], "little")
    return np.random.default_rng(seed)


def time_axis(duration: float) -> np.ndarray:
    n = max(1, int(round(duration * SR)))
    return np.arange(n, dtype=np.float64) / SR


def place(buf: np.ndarray, seg: np.ndarray, start_s: float, gain: float = 1.0) -> None:
    idx = int(round(start_s * SR))
    if idx >= len(buf) or idx + len(seg) <= 0:
        return
    src_start = max(0, -idx)
    dst_start = max(0, idx)
    length = min(len(seg) - src_start, len(buf) - dst_start)
    if length > 0:
        buf[dst_start : dst_start + length] += seg[src_start : src_start + length] * gain


def lp_filter(x: np.ndarray, cutoff: float, order: int = 3) -> np.ndarray:
    c = float(np.clip(cutoff / (0.5 * SR), 1e-4, 0.985))
    sos = signal.butter(order, c, btype="low", output="sos")
    return signal.sosfilt(sos, x)


def hp_filter(x: np.ndarray, cutoff: float, order: int = 3) -> np.ndarray:
    c = float(np.clip(cutoff / (0.5 * SR), 1e-4, 0.985))
    sos = signal.butter(order, c, btype="high", output="sos")
    return signal.sosfilt(sos, x)


def bp_filter(x: np.ndarray, low: float, high: float, order: int = 2) -> np.ndarray:
    nyq = 0.5 * SR
    lo = float(np.clip(low / nyq, 1e-4, 0.97))
    hi = float(np.clip(high / nyq, lo + 1e-4, 0.985))
    sos = signal.butter(order, [lo, hi], btype="band", output="sos")
    return signal.sosfilt(sos, x)


def bell_eq(x: np.ndarray, freq: float, gain_db: float, q: float = 1.2) -> np.ndarray:
    if abs(gain_db) < 0.05 or len(x) < 8:
        return x
    w0 = 2.0 * math.pi * float(np.clip(freq, 20.0, 0.48 * SR)) / SR
    a_amp = 10.0 ** (gain_db / 40.0)
    alpha = math.sin(w0) / (2.0 * max(q, 0.1))
    cos_w0 = math.cos(w0)
    b0 = 1.0 + alpha * a_amp
    b1 = -2.0 * cos_w0
    b2 = 1.0 - alpha * a_amp
    a0 = 1.0 + alpha / a_amp
    a1 = -2.0 * cos_w0
    a2 = 1.0 - alpha / a_amp
    return signal.lfilter(
        np.array([b0 / a0, b1 / a0, b2 / a0], dtype=np.float64),
        np.array([1.0, a1 / a0, a2 / a0], dtype=np.float64),
        x,
    )


def pink_noise(rng: np.random.Generator, n: int) -> np.ndarray:
    white = rng.standard_normal(n)
    spec = np.fft.rfft(white)
    freqs = np.fft.rfftfreq(n, d=1.0 / SR)
    scale = 1.0 / np.maximum(freqs, 20.0) ** 0.5
    scale[0] = 0.0
    out = np.fft.irfft(spec * scale, n=n)
    return out / (np.max(np.abs(out)) + 1e-12)


def preamp_saturate(x: np.ndarray, drive: float = 1.5, asym: float = 0.08) -> np.ndarray:
    """Gentle mic-preamp / analog transformer saturation."""
    if drive <= 1.0:
        return x
    d = x * drive
    y = np.tanh(d + asym * (d * d) / (1.0 + np.abs(d)))
    return y / max(math.tanh(drive), 1e-6)


def modal_resonator(x: np.ndarray, freq: float, decay_s: float) -> np.ndarray:
    """2nd-order damped physical mode resonator excited by arbitrary signal x."""
    if freq <= 18.0 or freq >= 0.47 * SR or decay_s <= 1e-4:
        return np.zeros_like(x)
    r = math.exp(-1.0 / (decay_s * SR))
    w = 2.0 * math.pi * freq / SR
    b = np.array([1.0 - r, 0.0, -(1.0 - r)], dtype=np.float64)
    a = np.array([1.0, -2.0 * r * math.cos(w), r * r], dtype=np.float64)
    return signal.lfilter(b, a, x)


def impact_exciter(
    rng: np.random.Generator,
    n: int,
    *,
    hardness_ms: float = 1.8,
    hp_hz: float = 250.0,
    lp_hz: float = 6500.0,
) -> np.ndarray:
    """Physical contact impulse (mallet / metal-on-metal / Bakelite click)."""
    out = np.zeros(n, dtype=np.float64)
    m = min(n, max(12, int(round(hardness_ms * 4.5 * SR / 1000.0))))
    t = np.arange(m, dtype=np.float64) / SR
    # Asymmetric half-sine + micro-asperity noise burst
    raw = rng.standard_normal(m)
    raw[0] = 2.0 if raw[0] >= 0 else -2.0
    burst = bp_filter(raw, hp_hz, lp_hz, order=2) * np.exp(-t / (hardness_ms * 0.001))
    pulse = np.sin(np.pi * np.clip(t / (hardness_ms * 0.0012), 0.0, 1.0)) * np.exp(-t / (hardness_ms * 0.0018))
    exc = burst * 0.85 + pulse * 0.75
    out[:m] = exc / (np.max(np.abs(exc)) + 1e-12)
    return out


def modal_object(
    rng: np.random.Generator,
    duration: float,
    base_freq: float,
    modes: tuple[float, ...],
    *,
    decay_s: float = 0.14,
    hardness_ms: float = 1.6,
    detune_spread: float = 0.012,
    bright: float = 0.65,
    split_doublet: bool = True,
    exciter_mix: float = 0.35,
) -> np.ndarray:
    """Strike a physical object: short contact exciter drives inharmonic modal resonators."""
    n = max(16, int(round(duration * SR)))
    exc = impact_exciter(rng, n, hardness_ms=hardness_ms, hp_hz=220.0, lp_hz=min(9500.0, base_freq * 14.0))
    body = np.zeros(n, dtype=np.float64)
    for idx, ratio in enumerate(modes):
        jitter = 1.0 + rng.uniform(-detune_spread, detune_spread)
        f = base_freq * ratio * jitter
        if f >= 0.45 * SR:
            continue
        # Higher modes damp faster and have varied coupling amplitude
        mode_decay = decay_s / ((ratio ** 0.72) * rng.uniform(0.85, 1.20))
        amp = (bright ** idx) * rng.uniform(0.75, 1.15)
        m = modal_resonator(exc, f, mode_decay)
        m /= np.max(np.abs(m)) + 1e-12
        body += m * amp
        # Real metal/glass asymmetry creates split doublets that beat naturally
        if split_doublet and idx < 2:
            f_split = f * (1.0 + rng.uniform(0.0025, 0.0085))
            ms = modal_resonator(exc, f_split, mode_decay * 0.92)
            ms /= np.max(np.abs(ms)) + 1e-12
            body += ms * (amp * 0.38)
    body /= np.max(np.abs(body)) + 1e-12
    out = body + exc * exciter_mix
    return out / (np.max(np.abs(out)) + 1e-12)


def stick_slip_scrape(
    rng: np.random.Generator,
    duration: float,
    *,
    f_center: float = 1600.0,
    rate_hz: float = 140.0,
    roughness: float = 0.7,
    modes: tuple[float, ...] = HOUSING_MODES,
) -> np.ndarray:
    """Physical metal-on-metal or rail slide via irregular stick-slip micro-impulses."""
    n = max(32, int(round(duration * SR)))
    t = np.arange(n, dtype=np.float64) / SR
    # Non-uniform impulse train (stick-slip chatter)
    imp = np.zeros(n, dtype=np.float64)
    pos = 0.0
    while pos < duration:
        idx = int(round(pos * SR))
        if idx < n:
            imp[idx] += rng.uniform(0.35, 1.0) * (1.0 if rng.random() > 0.35 else -0.7)
        step = rng.exponential(1.0 / max(rate_hz, 20.0))
        pos += max(0.0005, step)
    # Mix continuous micro-asperity grit with stick-slip impulses
    grit = bp_filter(rng.standard_normal(n), f_center * 0.45, min(f_center * 3.2, 8500.0), order=2)
    exc = imp * roughness + grit * (1.0 - 0.55 * roughness) * 0.25
    # Filter through body housing modes
    out = bp_filter(exc, f_center * 0.4, min(f_center * 2.8, 7200.0), order=2) * 0.55
    for idx, r in enumerate(modes[:3]):
        f = f_center * 0.55 * r * rng.uniform(0.96, 1.04)
        out += modal_resonator(exc, f, 0.012 / (r ** 0.5)) * (0.45 / (idx + 1))
    # Natural friction envelope (quick catch, uneven sustain, release)
    mod = 0.65 + 0.35 * np.abs(lp_filter(rng.standard_normal(n), 28.0, order=2))
    mod /= np.max(mod) + 1e-12
    env = np.clip(t / 0.006, 0.0, 1.0) * np.clip((duration - t) / max(0.018, duration * 0.25), 0.0, 1.0)
    out *= env * mod
    return out / (np.max(np.abs(out)) + 1e-12)


def valve_squeak(rng: np.random.Generator, duration: float, f0: float = 950.0, f1: float = 1480.0) -> np.ndarray:
    """Rusted iron valve-wheel squeak (narrow stick-slip bowed resonance)."""
    t = time_axis(duration)
    n = len(t)
    u = t / max(duration, 1e-5)
    # Irregular pitch wobble of metal-on-metal binding
    wob = 1.0 + 0.07 * np.sin(2.0 * np.pi * 17.0 * t) + 0.04 * lp_filter(rng.standard_normal(n), 22.0, order=2)
    freq = (f0 + (f1 - f0) * (u ** 0.7)) * wob
    phase = 2.0 * np.pi * np.cumsum(freq) / SR
    bow = (np.sin(phase) + 0.45 * np.sin(2.0 * phase + 0.4) + 0.25 * np.sin(3.0 * phase)) * 0.6
    grit = bp_filter(rng.standard_normal(n), f0 * 0.8, min(f1 * 2.4, 5200.0), order=2) * 0.35
    env = np.sin(np.pi * np.clip(u, 0.0, 1.0)) ** 0.7
    out = preamp_saturate((bow + grit) * env, drive=1.9)
    return out / (np.max(np.abs(out)) + 1e-12)


def relay_clack(rng: np.random.Generator, pitch_hz: float = 587.33, heavy: float = 0.0) -> np.ndarray:
    """Electromechanical relay / solenoid clack with housing knock + slight spring bounce."""
    dur = 0.055 + 0.035 * heavy
    buf = np.zeros(int(round(dur * SR)), dtype=np.float64)
    # Contact click + Bakelite/metal housing
    click = impact_exciter(rng, len(buf), hardness_ms=1.1 + 0.9 * heavy, hp_hz=700.0 - 300.0 * heavy, lp_hz=4600.0)
    house = modal_object(
        rng, dur, pitch_hz * (0.72 if heavy > 0.5 else 1.0), HOUSING_MODES,
        decay_s=0.018 + 0.018 * heavy, hardness_ms=1.3, bright=0.58, exciter_mix=0.45,
    )
    buf += click * 0.65 + house * 0.85
    # Tiny mechanical spring settle 11-19 ms later
    bounce_t = 0.011 + rng.uniform(0.002, 0.007)
    bounce = impact_exciter(rng, int(0.018 * SR), hardness_ms=1.0, hp_hz=1200.0, lp_hz=4200.0)
    place(buf, bounce, bounce_t, 0.28 + 0.10 * heavy)
    return buf / (np.max(np.abs(buf)) + 1e-12)


def bubble_pop(rng: np.random.Generator, f0: float, dur: float = 0.055) -> np.ndarray:
    """Physical Minnaert gas-bubble pop in boiling liquid (rapid rising resonant cavity)."""
    t = time_axis(dur)
    # Bubble radius shrinks/breaks -> pitch rises nonlinearly
    freqs = f0 * (1.0 + 1.45 * (t / max(dur, 1e-4)) ** 0.55)
    phase = 2.0 * np.pi * np.cumsum(freqs) / SR
    cav = np.sin(phase) * np.exp(-t / rng.uniform(0.010, 0.020)) * np.clip(t / 0.0015, 0.0, 1.0)
    splash = bp_filter(rng.standard_normal(len(t)), 1400.0, 4200.0, order=2) * np.exp(-t / 0.004) * 0.28
    return (cav + splash) / (np.max(np.abs(cav + splash)) + 1e-12)


def arc_welder(rng: np.random.Generator, duration: float, intensity: float = 1.0) -> np.ndarray:
    """Real 60/120 Hz buzzing plasma arc welder with erratic sputter dropouts."""
    t = time_axis(duration)
    n = len(t)
    # 120 Hz rectified mains buzz + ragged harmonics
    hum = (
        np.sin(2.0 * np.pi * 120.0 * t) * 0.55
        + np.sin(2.0 * np.pi * 240.0 * t + 0.7) * 0.42
        + np.sin(2.0 * np.pi * 360.0 * t + 1.3) * 0.30
        + np.sin(2.0 * np.pi * 600.0 * t + 0.2) * 0.22
    )
    # Erratic plasma sputter gate (arc breaking & re-striking)
    sputter = lp_filter(rng.standard_normal(n), 95.0, order=2)
    sputter = np.clip(0.35 + 1.15 * np.abs(sputter / (np.max(np.abs(sputter)) + 1e-12)), 0.0, 1.3)
    crackle = bp_filter(rng.standard_normal(n), 1500.0, 6200.0, order=2) * (rng.random(n) > 0.72)
    plasma = bp_filter(rng.standard_normal(n), 420.0, 3800.0, order=2) * sputter
    out = preamp_saturate((hum * sputter * 0.9 + plasma * 0.95 + crackle * 1.1) * intensity, drive=2.6)
    return out / (np.max(np.abs(out)) + 1e-12)


def distorted_pa_horn(rng: np.random.Generator, duration: float, freq: float, wobble_hz: float = 3.8) -> np.ndarray:
    """Gritty industrial PA / diaphragm klaxon horn (NOT a clean synth saw)."""
    t = time_axis(duration)
    n = len(t)
    f_inst = freq * (1.0 + 0.018 * np.sin(2.0 * np.pi * wobble_hz * t) + 0.008 * lp_filter(rng.standard_normal(n), 18.0, order=2))
    phase = 2.0 * np.pi * np.cumsum(f_inst) / SR
    # Asymmetric horn diaphragm waveform
    raw = (
        np.sin(phase) * 0.85
        + np.sin(2.0 * phase + 0.3) * 0.62
        + np.sin(3.0 * phase + 0.9) * 0.44
        + np.sin(4.0 * phase + 1.4) * 0.28
        + np.sin(5.0 * phase + 0.5) * 0.18
    )
    # Horn throat resonance + grit
    horn = bp_filter(preamp_saturate(raw, drive=2.8, asym=0.18), max(140.0, freq * 0.7), 2800.0, order=2)
    horn += modal_resonator(horn, 1180.0, 0.014) * 0.35
    horn += bp_filter(rng.standard_normal(n), 500.0, 2200.0, order=2) * 0.10
    return horn / (np.max(np.abs(horn)) + 1e-12)


def concrete_room(
    x: np.ndarray,
    rng: np.random.Generator,
    *,
    decay: float = 0.12,
    mix: float = 0.20,
    lp_cut: float = 3800.0,
) -> np.ndarray:
    """Short concrete reactor-room reflection model (irregular early taps + dark diffuse tail)."""
    ir_len = max(128, int(round(decay * 3.0 * SR)))
    t_ir = np.arange(ir_len, dtype=np.float64) / SR
    ir = rng.standard_normal(ir_len) * np.exp(-t_ir / max(decay, 1e-3)) * 0.45
    # Irregular specular early reflections (concrete walls, metal console, floor)
    early_taps = [
        (2.8, 0.72), (6.1, -0.58), (10.7, 0.50), (15.3, -0.42),
        (21.9, 0.36), (29.4, -0.28), (38.8, 0.22), (49.2, -0.16),
    ]
    for ms, amp in early_taps:
        idx = int(round((ms + rng.uniform(-0.4, 0.4)) * SR / 1000.0))
        if 1 <= idx < ir_len:
            ir[idx] += amp
    ir = hp_filter(lp_filter(ir, lp_cut, order=2), 130.0, order=2)
    ir[0] = 0.0
    ir /= np.sqrt(np.sum(ir ** 2)) + 1e-12
    wet = signal.fftconvolve(x, ir, mode="full")[: len(x)]
    return (1.0 - mix) * x + mix * wet


def finalize(
    x: np.ndarray,
    rng: np.random.Generator,
    *,
    fade_in_ms: float = 0.35,
    fade_out_ms: float = 22.0,
    de_harsh_db: float = -3.2,
    de_harsh_hz: float = 4300.0,
    preamp_drive: float = 1.25,
    room_floor_db: float = -46.0,
    peak_dbfs: float = TARGET_PEAK_DBFS,
) -> np.ndarray:
    """Microphone & preamp finishing: dynamic-mic EQ, subtle room noise floor, zero-click fades."""
    y = np.asarray(x, dtype=np.float64).copy()
    n = len(y)
    if n > 64:
        y = hp_filter(y, 24.0, order=2)
        # Dynamic-mic natural top rolloff + proximity warmth
        y = lp_filter(y, 11500.0, order=2)
        y = bell_eq(y, 195.0, 1.4, q=0.9)
    if de_harsh_db < -0.05:
        y = bell_eq(y, de_harsh_hz, de_harsh_db, q=1.15)
    y -= np.mean(y)
    if preamp_drive > 1.0:
        peak_pre = np.max(np.abs(y)) + 1e-12
        y = preamp_saturate(y / peak_pre, drive=preamp_drive, asym=0.06)

    # Subtle reactor-room mic noise floor (room air + faint 60 Hz hum) that fades out
    if room_floor_db > -80.0 and n > 64:
        t = np.arange(n, dtype=np.float64) / SR
        floor_env = np.clip(t / 0.008, 0.0, 1.0) * (1.0 - 0.85 * (t / max(t[-1], 1e-4)) ** 1.4)
        air = bp_filter(pink_noise(rng, n), 90.0, 2600.0, order=2)
        hum60 = np.sin(2.0 * np.pi * 60.0 * t + rng.uniform(0.0, 6.28)) * 0.25
        floor = (air * 0.85 + hum60 * 0.15) * floor_env
        floor /= np.max(np.abs(floor)) + 1e-12
        cur_pk = np.max(np.abs(y)) + 1e-12
        y += floor * cur_pk * (10.0 ** (room_floor_db / 20.0))

    # Zero-click fade-in
    fi_n = min(n // 6, max(2, int(round(fade_in_ms * SR / 1000.0))))
    if fi_n > 1:
        y[:fi_n] *= 0.5 * (1.0 - np.cos(np.pi * np.linspace(0.0, 1.0, fi_n)))
    y[0] = 0.0
    # Zero-click fade-out
    fo_n = min(n // 3, max(16, int(round(fade_out_ms * SR / 1000.0))))
    if fo_n > 1:
        y[-fo_n:] *= 0.5 * (1.0 + np.cos(np.pi * np.linspace(0.0, 1.0, fo_n)))
    y[-1] = 0.0

    peak_target = 10.0 ** (min(peak_dbfs, -1.02) / 20.0)
    peak = np.max(np.abs(y))
    if peak > 1e-12:
        y *= peak_target / peak
    return np.clip(y, -0.9999, 0.9999)


def write_wav(path: Path, samples: np.ndarray) -> None:
    pcm = np.round(samples * 32767.0).astype(np.int16)
    with wave.open(str(path), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(SR)
        wf.writeframes(pcm.tobytes())


# =============================================================================
# 1. SCORING CHAIN (counter-wheel, relay clacks, struck pipes, blast-door SCRAM)
# =============================================================================

def sfx_score_chip() -> np.ndarray:
    """Counter-wheel pawl click + struck small D5 steel relay pin (rises cleanly 0.5x-2.0x)."""
    rng = make_rng("score-chip")
    dur = 0.185
    buf = np.zeros(int(round(dur * SR)), dtype=np.float64)
    # 1. Mechanical counter-wheel pawl click at t=0
    pawl = relay_clack(rng, pitch_hz=NOTES["D5"], heavy=0.1)
    # 2. Struck small steel pipe/pin tuned to D5 (+ D4 housing undertone for 0.5x weight)
    pipe = modal_object(
        rng, dur, NOTES["D5"], PIPE_MODES, decay_s=0.088, hardness_ms=1.4,
        detune_spread=0.008, bright=0.42, exciter_mix=0.28,
    )
    under = modal_object(
        rng, dur, NOTES["D4"], HOUSING_MODES, decay_s=0.055, hardness_ms=2.2,
        detune_spread=0.010, bright=0.35, split_doublet=False, exciter_mix=0.15,
    )
    # 3. Tiny spring rattle settle at 21 ms
    rattle = impact_exciter(rng, int(0.020 * SR), hardness_ms=0.9, hp_hz=1100.0, lp_hz=3400.0)
    buf += pipe * 0.92 + under * 0.48
    place(buf, pawl, 0.0, 0.72)
    place(buf, rattle, 0.021, 0.24)
    buf = lp_filter(buf, 3900.0, order=3)
    buf = concrete_room(buf, rng, decay=0.045, mix=0.14, lp_cut=3200.0)
    return finalize(buf, rng, fade_out_ms=22.0, de_harsh_db=-2.8, preamp_drive=1.85)


def sfx_score_mult() -> np.ndarray:
    """Heavier solenoid relay clack + struck D4 brass conduit pipe + latch settle."""
    rng = make_rng("score-mult")
    dur = 0.255
    buf = np.zeros(int(round(dur * SR)), dtype=np.float64)
    # 1. Solenoid armature clack at t=0
    sol = relay_clack(rng, pitch_hz=NOTES["D4"], heavy=0.65)
    # 2. Struck thick D4 brass conduit pipe + resonant A4/D5 upper pipe coupling
    pipe1 = modal_object(
        rng, dur, NOTES["D4"], PIPE_MODES, decay_s=0.115, hardness_ms=1.9,
        detune_spread=0.010, bright=0.48, exciter_mix=0.30,
    )
    pipe2 = modal_object(
        rng, dur, NOTES["A4"], BAR_MODES, decay_s=0.085, hardness_ms=1.5,
        detune_spread=0.010, bright=0.38, exciter_mix=0.22,
    )
    # 3. Secondary mechanical latch lock + D5 pin strike at 23 ms
    latch = modal_object(
        rng, 0.20, NOTES["D5"], PIPE_MODES, decay_s=0.095, hardness_ms=1.3,
        detune_spread=0.009, bright=0.40, exciter_mix=0.35,
    )
    # 4. Loose washer rattle at 54 ms
    rattle = impact_exciter(rng, int(0.018 * SR), hardness_ms=1.0, hp_hz=900.0, lp_hz=3200.0)
    buf += pipe1 * 0.95 + pipe2 * 0.48
    place(buf, sol, 0.0, 0.90)
    place(buf, latch, 0.023, 0.68)
    place(buf, rattle, 0.054, 0.22)
    buf = lp_filter(buf, 4100.0, order=3)
    buf = concrete_room(buf, rng, decay=0.068, mix=0.18, lp_cut=3500.0)
    return finalize(buf, rng, fade_out_ms=28.0, de_harsh_db=-3.0, preamp_drive=2.55)


def sfx_score_xmult() -> np.ndarray:
    """Heavy industrial breaker lever thrown into lock: detent clack -> steel THUNK -> spring rattle."""
    rng = make_rng("score-xmult")
    dur = 0.56
    buf = np.zeros(int(round(dur * SR)), dtype=np.float64)
    # 1. Lever detent release & brief rail scrape at t=0
    detent = relay_clack(rng, pitch_hz=NOTES["A4"], heavy=0.55)
    scrape = stick_slip_scrape(rng, 0.036, f_center=1500.0, rate_hz=180.0, roughness=0.8)
    place(buf, detent, 0.0, 1.05)
    place(buf, scrape, 0.004, 0.55)

    # 2. Heavy breaker arm slamming into steel busbar lock at 33 ms
    st = 0.033
    rem = dur - st
    pipe_lo = modal_object(
        rng, rem, NOTES["D3"], PIPE_MODES, decay_s=0.19, hardness_ms=2.8,
        detune_spread=0.012, bright=0.58, exciter_mix=0.35,
    )
    pipe_mid = modal_object(
        rng, rem, NOTES["D4"], PIPE_MODES, decay_s=0.16, hardness_ms=2.0,
        detune_spread=0.011, bright=0.50, exciter_mix=0.30,
    )
    plate = modal_object(
        rng, rem, 118.0, PLATE_MODES, decay_s=0.14, hardness_ms=3.4,
        detune_spread=0.018, bright=0.48, exciter_mix=0.45,
    )
    place(buf, pipe_lo * 0.92 + pipe_mid * 0.72 + plate * 0.85, st, 1.05)

    # 3. Secondary contact spring bounce & housing rattle at 79 ms & 126 ms
    place(buf, relay_clack(rng, pitch_hz=NOTES["D5"], heavy=0.35), 0.079, 0.46)
    place(buf, impact_exciter(rng, int(0.025 * SR), hardness_ms=1.3, hp_hz=600.0, lp_hz=3000.0), 0.126, 0.25)

    buf = lp_filter(buf, 4300.0, order=3)
    buf = concrete_room(buf, rng, decay=0.12, mix=0.22, lp_cut=3600.0)
    return finalize(buf, rng, fade_out_ms=42.0, de_harsh_db=-3.2, preamp_drive=2.25)


def sfx_score_slam() -> np.ndarray:
    """Blast door / Reactor SCRAM slam: hydraulic release -> massive iron door into concrete -> bolt rattle."""
    rng = make_rng("score-slam")
    dur = 0.82
    buf = np.zeros(int(round(dur * SR)), dtype=np.float64)

    # 1. Immediate violent iron-on-concrete blast-door impact at t=0
    t = time_axis(dur)
    # Concrete floor / wall structural shock
    concrete_thud = modal_object(
        rng, dur, 58.0, (1.0, 1.48, 2.09, 2.84), decay_s=0.22, hardness_ms=4.5,
        detune_spread=0.020, bright=0.55, exciter_mix=0.50,
    )
    # Massive iron blast door plate shudder
    door_plate = modal_object(
        rng, dur, NOTES["D3"], PLATE_MODES, decay_s=0.26, hardness_ms=2.6,
        detune_spread=0.018, bright=0.62, exciter_mix=0.42,
    )
    # Heavy steel frame clang
    frame = modal_object(
        rng, dur, NOTES["A3"], ANVIL_MODES, decay_s=0.20, hardness_ms=1.8,
        detune_spread=0.015, bright=0.52, exciter_mix=0.38,
    )
    # Air compression burst from door sealing shut
    air_slam = bp_filter(pink_noise(rng, len(t)), 90.0, 2600.0, order=2) * np.exp(-t / 0.085) * 0.95

    buf += concrete_thud * 1.15 + door_plate * 0.95 + frame * 0.72 + air_slam * 0.75

    # 2. Secondary heavy locking bolt slams & chain/latch rattle (non-uniform timing)
    place(buf, relay_clack(rng, pitch_hz=NOTES["D4"], heavy=0.95), 0.092, 0.58)
    place(buf, modal_object(rng, 0.25, 310.0, BAR_MODES, decay_s=0.08, hardness_ms=1.6, bright=0.45), 0.148, 0.34)
    place(buf, impact_exciter(rng, int(0.03 * SR), hardness_ms=1.4, hp_hz=450.0, lp_hz=2800.0), 0.214, 0.22)

    buf = lp_filter(buf, 4600.0, order=3)
    buf = concrete_room(buf, rng, decay=0.20, mix=0.26, lp_cut=3600.0)
    return finalize(buf, rng, fade_out_ms=65.0, de_harsh_db=-3.5, preamp_drive=2.35)


def sfx_score_roll() -> np.ndarray:
    """Mechanical drum-counter wheel pawl tick + struck D5 brass tooth."""
    rng = make_rng("score-roll")
    dur = 0.062
    buf = np.zeros(int(round(dur * SR)), dtype=np.float64)
    tooth = modal_object(
        rng, dur, NOTES["D5"], BAR_MODES, decay_s=0.019, hardness_ms=1.0,
        detune_spread=0.008, bright=0.46, split_doublet=False, exciter_mix=0.48,
    )
    pawl = impact_exciter(rng, int(0.014 * SR), hardness_ms=0.9, hp_hz=1200.0, lp_hz=3800.0)
    buf += tooth * 0.90
    place(buf, pawl, 0.0, 0.65)
    # Tiny ratchet rebound at 18 ms
    place(buf, impact_exciter(rng, int(0.010 * SR), hardness_ms=0.8, hp_hz=1400.0, lp_hz=3600.0), 0.018, 0.32)
    buf = lp_filter(buf, 4200.0, order=3)
    return finalize(buf, rng, fade_out_ms=10.0, de_harsh_db=-2.8, preamp_drive=1.45, room_floor_db=-52.0)


def sfx_pattern() -> np.ndarray:
    """3-relay control-bank cascade firing struck steel pipes (D4, F4, A4/D5) — no synth arpeggio."""
    rng = make_rng("pattern")
    dur = 0.38
    buf = np.zeros(int(round(dur * SR)), dtype=np.float64)
    # Non-uniform physical relay timings
    strikes = [(0.000, "D4", 0.85), (0.043, "F4", 0.90), (0.097, "A4", 0.96), (0.141, "D5", 1.05)]
    for st, note, amp in strikes:
        rem = dur - st
        pipe = modal_object(
            rng, rem, NOTES[note], PIPE_MODES, decay_s=0.11, hardness_ms=1.4,
            detune_spread=0.010, bright=0.44, exciter_mix=0.32,
        )
        clack = relay_clack(rng, pitch_hz=NOTES[note], heavy=0.25)
        place(buf, pipe, st, amp)
        place(buf, clack, st, amp * 0.45)
    buf = lp_filter(buf, 4400.0, order=3)
    buf = concrete_room(buf, rng, decay=0.095, mix=0.20, lp_cut=3600.0)
    return finalize(buf, rng, fade_out_ms=30.0, de_harsh_db=-3.0, preamp_drive=1.70)


def sfx_hover() -> np.ndarray:
    """Fingertip brushing a Bakelite toggle switch cap."""
    rng = make_rng("hover")
    dur = 0.030
    buf = modal_object(
        rng, dur, 480.0, HOUSING_MODES, decay_s=0.0065, hardness_ms=1.1,
        detune_spread=0.015, bright=0.42, split_doublet=False, exciter_mix=0.55,
    )
    return finalize(buf, rng, fade_in_ms=0.5, fade_out_ms=7.0, de_harsh_db=-2.5, preamp_drive=1.12, room_floor_db=-54.0)


# =============================================================================
# 2. REACTOR CONTROL-ROOM FOLEY (switches, fuel rods, stamps, chutes, canisters)
# =============================================================================

def sfx_card_select() -> np.ndarray:
    """Crisp Bakelite toggle switch detent click (ultra-short, tactile)."""
    rng = make_rng("card-select")
    dur = 0.060
    buf = np.zeros(int(round(dur * SR)), dtype=np.float64)
    snap = impact_exciter(rng, int(0.012 * SR), hardness_ms=0.75, hp_hz=1300.0, lp_hz=4100.0)
    box = modal_object(
        rng, 0.030, 620.0, HOUSING_MODES, decay_s=0.0055, hardness_ms=0.9,
        detune_spread=0.018, bright=0.50, split_doublet=False, exciter_mix=0.45,
    )
    place(buf, snap, 0.0, 1.00)
    place(buf, box, 0.0, 0.65)
    # Tiny spring settle 9 ms later
    place(buf, impact_exciter(rng, int(0.008 * SR), hardness_ms=0.6, hp_hz=1700.0, lp_hz=3800.0), 0.009, 0.20)
    buf = lp_filter(buf, 4500.0, order=3)
    return finalize(buf, rng, fade_in_ms=0.25, fade_out_ms=10.0, de_harsh_db=-2.8, preamp_drive=1.08, room_floor_db=-54.0)


def sfx_card_play() -> np.ndarray:
    """Fuel rod sliding into a reactor port and locking: rail slide -> docking clunk -> lock pin."""
    rng = make_rng("card-play")
    dur = 0.21
    buf = np.zeros(int(round(dur * SR)), dtype=np.float64)
    # 1. Immediate guide-rail contact & brief metallic slide (0..26 ms)
    contact = impact_exciter(rng, int(0.016 * SR), hardness_ms=1.2, hp_hz=800.0, lp_hz=3800.0)
    slide = stick_slip_scrape(rng, 0.034, f_center=1450.0, rate_hz=210.0, roughness=0.72, modes=PIPE_MODES)
    place(buf, contact, 0.0, 0.85)
    place(buf, slide, 0.002, 0.72)
    # 2. Solid steel docking clunk into reactor socket at 22 ms
    dock = modal_object(
        rng, 0.17, 195.0, PLATE_MODES, decay_s=0.055, hardness_ms=2.4,
        detune_spread=0.018, bright=0.52, exciter_mix=0.45,
    )
    pipe = modal_object(
        rng, 0.17, 520.0, PIPE_MODES, decay_s=0.048, hardness_ms=1.6,
        detune_spread=0.014, bright=0.42, exciter_mix=0.30,
    )
    place(buf, dock * 0.95 + pipe * 0.55, 0.022, 1.15)
    # 3. Spring-loaded locking pin snap at 56 ms + micro rattle at 88 ms
    place(buf, relay_clack(rng, pitch_hz=820.0, heavy=0.35), 0.056, 0.62)
    place(buf, impact_exciter(rng, int(0.015 * SR), hardness_ms=0.9, hp_hz=1200.0, lp_hz=3600.0), 0.088, 0.22)
    buf = lp_filter(buf, 4600.0, order=3)
    buf = concrete_room(buf, rng, decay=0.050, mix=0.14, lp_cut=3600.0)
    return finalize(buf, rng, fade_out_ms=22.0, de_harsh_db=-3.0, preamp_drive=1.75)


def sfx_card_draw() -> np.ndarray:
    """Fuel rod / steel cassette sliding out of a rack slot: latch release -> rail scrape -> end stop."""
    rng = make_rng("card-draw")
    dur = 0.35
    buf = np.zeros(int(round(dur * SR)), dtype=np.float64)
    # 1. Latch release tick at t=0
    place(buf, relay_clack(rng, pitch_hz=920.0, heavy=0.18), 0.0, 0.92)
    # 2. Metallic rail friction scrape (10..175 ms)
    scrape = stick_slip_scrape(rng, 0.165, f_center=1950.0, rate_hz=165.0, roughness=0.68, modes=PIPE_MODES)
    place(buf, scrape, 0.008, 0.78)
    # 3. End-stop pin tap at 132 ms + light rattle at 168 ms
    stop = modal_object(
        rng, 0.14, 680.0, HOUSING_MODES, decay_s=0.028, hardness_ms=1.1,
        detune_spread=0.015, bright=0.48, split_doublet=False, exciter_mix=0.45,
    )
    place(buf, stop, 0.132, 0.56)
    place(buf, impact_exciter(rng, int(0.015 * SR), hardness_ms=0.9, hp_hz=1100.0, lp_hz=3800.0), 0.168, 0.22)
    buf = lp_filter(buf, 4800.0, order=3)
    buf = concrete_room(buf, rng, decay=0.055, mix=0.14, lp_cut=3800.0)
    return finalize(buf, rng, fade_out_ms=25.0, de_harsh_db=-3.5, preamp_drive=1.22)


def sfx_deck_setup() -> np.ndarray:
    """Rack of fuel rods / control relays loading & ratcheting into place + iron lock slam."""
    rng = make_rng("deck-setup")
    dur = 0.85
    buf = np.zeros(int(round(dur * SR)), dtype=np.float64)
    # Immediate first slot click at t=0
    place(buf, relay_clack(rng, pitch_hz=740.0, heavy=0.25), 0.0, 1.00)
    # 14 non-uniform metallic rack clicks & brief rail scrapes
    pos = 0.028
    for i in range(14):
        pitch = 520.0 + rng.uniform(-110.0, 290.0)
        amp = 0.45 + 0.35 * math.sin(math.pi * i / 14.0)
        if i % 4 == 2:
            seg = stick_slip_scrape(rng, 0.048, f_center=1600.0 + rng.uniform(-250, 350), rate_hz=190.0)
            place(buf, seg, pos, amp * 0.72)
        else:
            place(buf, relay_clack(rng, pitch_hz=pitch, heavy=rng.uniform(0.15, 0.45)), pos, amp)
        pos += rng.uniform(0.024, 0.046)
    # Heavy steel rack-lock slam at 0.56 s + bolt settle at 0.64 s
    slam = modal_object(
        rng, 0.26, 138.0, PLATE_MODES, decay_s=0.085, hardness_ms=2.8,
        detune_spread=0.018, bright=0.48, exciter_mix=0.45,
    )
    place(buf, slam, 0.56, 0.95)
    place(buf, relay_clack(rng, pitch_hz=440.0, heavy=0.60), 0.638, 0.42)
    buf = lp_filter(buf, 4500.0, order=3)
    buf = concrete_room(buf, rng, decay=0.080, mix=0.18, lp_cut=3600.0)
    return finalize(buf, rng, fade_out_ms=35.0, de_harsh_db=-3.2, preamp_drive=1.22, peak_dbfs=-1.2)


def sfx_card_mute() -> np.ndarray:
    """Heavy rubber stamp / iron shutter slam + power-down solenoid slump (0.42s)."""
    rng = make_rng("card-mute")
    dur = 0.42
    t = time_axis(dur)
    buf = np.zeros_like(t)
    # 1. Heavy dull rubber-stamp / iron-shutter thump at t=0
    thud = modal_object(
        rng, 0.22, 96.0, PLATE_MODES, decay_s=0.055, hardness_ms=4.2,
        detune_spread=0.022, bright=0.30, exciter_mix=0.45,
    )
    rubber = bp_filter(pink_noise(rng, len(t)), 85.0, 720.0, order=2) * np.exp(-t / 0.028) * 0.95
    # 2. Decelerating solenoid / transformer power-down slump (165 Hz -> 42 Hz)
    f_slump = 165.0 * np.exp(-t / 0.14) + 42.0
    ph = 2.0 * np.pi * np.cumsum(f_slump) / SR
    hum = (np.sin(ph) + 0.52 * np.sin(2.0 * ph + 0.4) + 0.30 * np.sin(3.0 * ph + 0.9))
    hum = lp_filter(preamp_saturate(hum, drive=2.0), 950.0, order=2) * np.clip(t / 0.008, 0.0, 1.0) * np.exp(-t / 0.17)
    # 3. Dead relay dropout click at 228 ms
    place(buf, thud, 0.0, 1.15)
    buf += rubber * 0.70 + hum * 0.72
    place(buf, relay_clack(rng, pitch_hz=310.0, heavy=0.70), 0.228, 0.44)
    buf = lp_filter(buf, 2200.0, order=3)
    buf = concrete_room(buf, rng, decay=0.080, mix=0.16, lp_cut=1800.0)
    return finalize(buf, rng, fade_out_ms=35.0, de_harsh_db=-2.0, preamp_drive=1.65)


def sfx_buy() -> np.ndarray:
    """Heavy brass token dropping down a metal chute & bouncing on a steel tray."""
    rng = make_rng("buy")
    dur = 0.44
    buf = np.zeros(int(round(dur * SR)), dtype=np.float64)
    # 1. Slot scrape + initial impact on steel chute at t=0
    place(buf, impact_exciter(rng, int(0.018 * SR), hardness_ms=1.0, hp_hz=1200.0, lp_hz=4800.0), 0.0, 0.90)
    coin1 = modal_object(
        rng, 0.34, NOTES["A5"], COIN_MODES, decay_s=0.14, hardness_ms=0.9,
        detune_spread=0.012, bright=0.58, exciter_mix=0.25,
    )
    place(buf, coin1, 0.005, 0.88)
    # 2. Second heavier tray landing at 74 ms + micro-bounces at 142 ms & 189 ms
    coin2 = modal_object(
        rng, 0.34, NOTES["D6"], COIN_MODES, decay_s=0.17, hardness_ms=0.85,
        detune_spread=0.012, bright=0.55, exciter_mix=0.28,
    )
    place(buf, coin2, 0.074, 1.00)
    place(buf, modal_object(rng, 0.14, NOTES["D6"] * 1.01, COIN_MODES, decay_s=0.06, hardness_ms=0.8, bright=0.45), 0.142, 0.34)
    place(buf, impact_exciter(rng, int(0.014 * SR), hardness_ms=0.8, hp_hz=1600.0, lp_hz=4800.0), 0.189, 0.22)
    buf = concrete_room(buf, rng, decay=0.095, mix=0.18, lp_cut=5600.0)
    return finalize(buf, rng, fade_out_ms=36.0, de_harsh_db=-3.8, preamp_drive=1.40)


def sfx_catalyst() -> np.ndarray:
    """High-voltage knife switch + rising turbine/transformer prime + heavy solenoid lock."""
    rng = make_rng("catalyst")
    dur = 0.68
    t = time_axis(dur)
    buf = np.zeros_like(t)
    # 1. Knife switch clack at t=0
    place(buf, relay_clack(rng, pitch_hz=NOTES["D4"], heavy=0.75), 0.0, 1.05)
    # 2. Rising electric motor / transformer coil prime (110 Hz -> 330 Hz) + steam bleed
    f_mot = 110.0 * (2.0 ** (1.58 * (t / dur) ** 1.12))
    ph = 2.0 * np.pi * np.cumsum(f_mot) / SR
    motor = (np.sin(ph) + 0.55 * np.sin(2.0 * ph + 0.4) + 0.35 * np.sin(3.0 * ph) + 0.22 * np.sin(5.0 * ph))
    motor = lp_filter(preamp_saturate(motor, drive=2.2), 2600.0, order=2)
    motor *= np.clip(t / 0.012, 0.0, 1.0) * np.clip((dur - t) / 0.18, 0.0, 1.0)
    bleed = bp_filter(pink_noise(rng, len(t)), 900.0, 3800.0, order=2) * np.clip(t / 0.04, 0.0, 1.0) * np.exp(-np.maximum(0.0, t - 0.35) / 0.08) * 0.32
    buf += motor * 0.85 + bleed
    # 3. Heavy solenoid lock-in clunk + D5 pipe resonance at 0.36 s
    lock = modal_object(
        rng, 0.31, NOTES["D5"], PIPE_MODES, decay_s=0.14, hardness_ms=1.6,
        detune_spread=0.010, bright=0.48, exciter_mix=0.35,
    )
    place(buf, lock, 0.355, 0.95)
    place(buf, relay_clack(rng, pitch_hz=NOTES["A4"], heavy=0.80), 0.355, 0.85)
    buf = concrete_room(buf, rng, decay=0.12, mix=0.20, lp_cut=4400.0)
    return finalize(buf, rng, fade_out_ms=40.0, de_harsh_db=-3.2, preamp_drive=1.65)


def sfx_pack_open() -> np.ndarray:
    """Pressurized sample canister seal cracking open: latch snap -> lead-foil tear & hiss -> lid pop."""
    rng = make_rng("pack-open")
    dur = 0.66
    t = time_axis(dur)
    buf = np.zeros_like(t)
    # 1. Seal latch snap at t=0
    place(buf, relay_clack(rng, pitch_hz=1150.0, heavy=0.35), 0.0, 1.00)
    # 2. Irregular lead-foil crinkle & pressurized canister hiss (0.01..0.38s)
    crinkle_mod = 0.35 + 0.65 * np.abs(lp_filter(rng.standard_normal(len(t)), 34.0, order=2))
    crinkle_mod /= np.max(crinkle_mod) + 1e-12
    foil = bp_filter(rng.standard_normal(len(t)), 1400.0, 6200.0, order=2) * crinkle_mod * np.clip(t / 0.008, 0.0, 1.0) * np.exp(-np.maximum(0.0, t - 0.24) / 0.12)
    hiss = bp_filter(pink_noise(rng, len(t)), 700.0, 3600.0, order=2) * np.clip(t / 0.015, 0.0, 1.0) * np.exp(-np.maximum(0.0, t - 0.22) / 0.14) * 0.58
    buf += foil * 0.82 + hiss
    # 3. Canister metal lid pop & settle rattle at 0.27 s & 0.35 s
    lid = modal_object(rng, 0.36, 460.0, PLATE_MODES, decay_s=0.11, hardness_ms=1.8, bright=0.45, exciter_mix=0.40)
    place(buf, lid, 0.27, 0.78)
    place(buf, impact_exciter(rng, int(0.02 * SR), hardness_ms=1.1, hp_hz=1000.0, lp_hz=4000.0), 0.355, 0.32)
    buf = concrete_room(buf, rng, decay=0.095, mix=0.18, lp_cut=5400.0)
    return finalize(buf, rng, fade_out_ms=40.0, de_harsh_db=-4.2, preamp_drive=1.35)


def sfx_pack_reveal() -> np.ndarray:
    """Heavy steel specimen shutter sliding open + 3 struck glass/steel harmonic pings."""
    rng = make_rng("pack-reveal")
    dur = 0.58
    buf = np.zeros(int(round(dur * SR)), dtype=np.float64)
    # 1. Mechanical shutter latch & brief steel slide
    place(buf, relay_clack(rng, pitch_hz=520.0, heavy=0.55), 0.0, 0.90)
    place(buf, stick_slip_scrape(rng, 0.12, f_center=1350.0, rate_hz=175.0, roughness=0.65), 0.008, 0.60)
    # 2. Three non-uniform glass-ampoule / pipe pings as specimen tray seats (no synth arpeggio)
    for st, note, amp in [(0.055, "D4", 0.78), (0.138, "A4", 0.84), (0.212, "D5", 0.96)]:
        rem = dur - st
        glass = modal_object(
            rng, rem, NOTES[note], GLASS_MODES, decay_s=0.19, hardness_ms=1.2,
            detune_spread=0.010, bright=0.48, exciter_mix=0.25,
        )
        place(buf, glass, st, amp)
    buf = concrete_room(buf, rng, decay=0.16, mix=0.24, lp_cut=5200.0)
    return finalize(buf, rng, fade_in_ms=0.5, fade_out_ms=45.0, de_harsh_db=-3.4, preamp_drive=1.35)


# =============================================================================
# 3. MOMENTS, DREAD & ALARM (struck steel pipes, PA horns, tape stop, Geiger)
# =============================================================================

def sfx_round_clear() -> np.ndarray:
    """4 wrench-struck steel reactor pipes (D4, F4, A4, D5) + final steam-valve release sigh."""
    rng = make_rng("round-clear")
    dur = 1.65
    buf = np.zeros(int(round(dur * SR)), dtype=np.float64)
    # 4 physical mallet/wrench strikes with natural human timing imperfection
    hits = [
        (0.000, "D4", 0.85, 0.28),
        (0.145, "F4", 0.88, 0.28),
        (0.282, "A4", 0.94, 0.34),
        (0.455, "D5", 1.10, 0.65),
    ]
    for st, note, amp, dec in hits:
        rem = dur - st
        pipe = modal_object(
            rng, rem, NOTES[note], PIPE_MODES, decay_s=dec, hardness_ms=1.5,
            detune_spread=0.009, bright=0.44, exciter_mix=0.28,
        )
        place(buf, pipe, st, amp)
        place(buf, impact_exciter(rng, int(0.018 * SR), hardness_ms=1.1, hp_hz=900.0, lp_hz=4200.0), st, amp * 0.35)
    # Warm low D3 structural pipe + steam-valve release sigh on the resolve
    low_pipe = modal_object(rng, 1.18, NOTES["D3"], PIPE_MODES, decay_s=0.58, hardness_ms=2.8, bright=0.38, exciter_mix=0.22)
    place(buf, low_pipe, 0.455, 0.82)
    st_t = time_axis(0.65)
    steam = bp_filter(pink_noise(rng, len(st_t)), 650.0, 3400.0, order=2) * np.clip(st_t / 0.04, 0.0, 1.0) * np.exp(-st_t / 0.22)
    place(buf, steam, 0.52, 0.30)
    buf = concrete_room(buf, rng, decay=0.26, mix=0.26, lp_cut=4600.0)
    return finalize(buf, rng, fade_in_ms=0.5, fade_out_ms=85.0, de_harsh_db=-3.2, preamp_drive=1.45)


def sfx_tag_gain() -> np.ndarray:
    """Heavy steel stamp punch + 3 struck brass pipes (D4, A4, D5) with metallic rattle."""
    rng = make_rng("tag-gain")
    dur = 0.76
    buf = np.zeros(int(round(dur * SR)), dtype=np.float64)
    # Steel stamp punch at t=0
    stamp = modal_object(rng, 0.18, 128.0, PLATE_MODES, decay_s=0.06, hardness_ms=3.0, bright=0.42, exciter_mix=0.50)
    place(buf, stamp, 0.0, 0.95)
    # 3 physical struck brass pipes (non-uniform timing)
    for st, note, amp in [(0.022, "D4", 0.78), (0.098, "A4", 0.86), (0.184, "D5", 1.00)]:
        rem = dur - st
        pipe = modal_object(
            rng, rem, NOTES[note], PIPE_MODES, decay_s=0.22, hardness_ms=1.4,
            detune_spread=0.010, bright=0.46, exciter_mix=0.26,
        )
        place(buf, pipe, st, amp)
    place(buf, impact_exciter(rng, int(0.016 * SR), hardness_ms=1.0, hp_hz=1100.0, lp_hz=3600.0), 0.245, 0.22)
    buf = concrete_room(buf, rng, decay=0.18, mix=0.24, lp_cut=4800.0)
    return finalize(buf, rng, fade_in_ms=0.5, fade_out_ms=50.0, de_harsh_db=-3.2, preamp_drive=1.42)


def sfx_boss_intro() -> np.ndarray:
    """Containment door slam + two distorted industrial PA klaxon blasts + steam vent & chain."""
    rng = make_rng("boss-intro")
    dur = 2.05
    t = time_axis(dur)
    buf = np.zeros_like(t)
    # 1. Heavy containment bulkhead slam at t=0
    slam = modal_object(rng, 0.65, 62.0, PLATE_MODES, decay_s=0.26, hardness_ms=4.2, bright=0.45, exciter_mix=0.55)
    place(buf, slam, 0.0, 1.25)
    # Heavy chain clank at 0.11 s
    for ct in [0.095, 0.132, 0.168]:
        link = modal_object(rng, 0.12, 680.0 + rng.uniform(-90, 180), BAR_MODES, decay_s=0.035, hardness_ms=1.1, bright=0.55)
        place(buf, link, ct, 0.35)
    # 2. Two gritty distorted PA klaxon horn blasts (D3 + harsh overblown harmonics)
    for st in [0.04, 0.72]:
        ht = 0.58
        horn = distorted_pa_horn(rng, ht, NOTES["D3"], wobble_hz=4.2) * 0.85 + distorted_pa_horn(rng, ht, NOTES["F3"] * 0.99, wobble_hz=3.5) * 0.42
        ht_axis = time_axis(ht)
        env = np.clip(ht_axis / 0.025, 0.0, 1.0) * np.clip((ht - ht_axis) / 0.14, 0.0, 1.0)
        place(buf, horn * env, st, 1.05)
    # 3. Third sagging PA warning drone + pressurized steam vent
    dt = 0.72
    drone = distorted_pa_horn(rng, dt, NOTES["D2"] * 2.0, wobble_hz=2.8)
    dt_axis = time_axis(dt)
    place(buf, drone * np.clip(dt_axis / 0.03, 0.0, 1.0) * np.exp(-dt_axis / 0.35), 1.28, 0.82)
    vent = bp_filter(pink_noise(rng, len(t)), 140.0, 1100.0, order=2) * np.clip(t / 0.05, 0.0, 1.0) * np.clip((dur - t) / 0.45, 0.0, 1.0) * 0.42
    buf += vent
    buf = concrete_room(buf, rng, decay=0.34, mix=0.28, lp_cut=3400.0)
    return finalize(buf, rng, fade_in_ms=0.8, fade_out_ms=95.0, de_harsh_db=-3.2, preamp_drive=1.75)


def sfx_last_hand() -> np.ndarray:
    """Visceral double coolant-pump cavitation / heavy solenoid thump + warning relay chatter."""
    rng = make_rng("last-hand")
    dur = 0.58
    buf = np.zeros(int(round(dur * SR)), dtype=np.float64)
    # Double physical chest-thump (pump hammer / solenoid slam)
    for st, f0, amp in [(0.000, 66.0, 1.15), (0.192, 74.0, 0.98)]:
        thump = modal_object(
            rng, 0.24, f0, (1.0, 1.54, 2.21, 3.05), decay_s=0.075, hardness_ms=4.0,
            detune_spread=0.020, bright=0.36, exciter_mix=0.45,
        )
        pipe_knock = modal_object(rng, 0.16, 210.0, PIPE_MODES, decay_s=0.045, hardness_ms=2.2, bright=0.32)
        place(buf, thump, st, amp * 0.95)
        place(buf, pipe_knock, st, amp * 0.42)
    # Dry warning relay chatter in the background
    for rt in [0.055, 0.118, 0.258, 0.334, 0.418]:
        place(buf, relay_clack(rng, pitch_hz=680.0, heavy=0.15), rt, 0.26)
    buf = lp_filter(buf, 2800.0, order=3)
    buf = concrete_room(buf, rng, decay=0.13, mix=0.20, lp_cut=2400.0)
    return finalize(buf, rng, fade_out_ms=45.0, de_harsh_db=-2.5, preamp_drive=1.75)


def sfx_win() -> np.ndarray:
    """5-note industrial triumph on heavy struck steel pipes + distorted PA horn swell (no arpeggio)."""
    rng = make_rng("win")
    dur = 2.45
    buf = np.zeros(int(round(dur * SR)), dtype=np.float64)
    # 5 bold physical wrench strikes on hung reactor pipes: D4, F4, A4, C5, D5
    notes = [
        (0.000, "D4", 0.88, 0.34),
        (0.215, "F4", 0.92, 0.34),
        (0.435, "A4", 0.98, 0.40),
        (0.710, "C5", 1.02, 0.36),
        (0.960, "D5", 1.18, 0.95),
    ]
    for st, note, amp, dec in notes:
        rem = dur - st
        pipe = modal_object(
            rng, rem, NOTES[note], PIPE_MODES, decay_s=dec, hardness_ms=1.6,
            detune_spread=0.009, bright=0.48, exciter_mix=0.28,
        )
        place(buf, pipe, st, amp)
        place(buf, impact_exciter(rng, int(0.020 * SR), hardness_ms=1.2, hp_hz=700.0, lp_hz=4200.0), st, amp * 0.35)
    # Bowed/blown industrial PA horn backing the climax (D3 + A3)
    ht = 1.42
    ht_axis = time_axis(ht)
    horn_env = np.clip(ht_axis / 0.06, 0.0, 1.0) * np.exp(-ht_axis / 0.72)
    horn = (
        distorted_pa_horn(rng, ht, NOTES["D3"], wobble_hz=3.1) * 0.65
        + distorted_pa_horn(rng, ht, NOTES["A3"], wobble_hz=2.6) * 0.45
    ) * horn_env
    place(buf, horn, 0.95, 0.78)
    # Heavy metallic damper clank on the final note
    place(buf, modal_object(rng, 0.9, NOTES["D3"], PLATE_MODES, decay_s=0.35, hardness_ms=3.2, bright=0.38), 0.96, 0.68)
    buf = concrete_room(buf, rng, decay=0.34, mix=0.28, lp_cut=4800.0)
    return finalize(buf, rng, fade_in_ms=0.8, fade_out_ms=110.0, de_harsh_db=-3.2, preamp_drive=1.45)


def sfx_lose() -> np.ndarray:
    """Tape machine / turbine motor power-down stop: breaker trip -> sagging motor/horn -> dying relays."""
    rng = make_rng("lose")
    dur = 1.95
    t = time_axis(dur)
    buf = np.zeros_like(t)
    # 1. Heavy breaker trip at t=0
    place(buf, relay_clack(rng, pitch_hz=NOTES["D4"], heavy=0.95), 0.0, 1.15)
    # 2. Decelerating tape-machine / turbine motor (sagging pitch curve with flutter)
    flutter = 1.0 + 0.015 * np.sin(2.0 * np.pi * 11.0 * t)
    f_spin = (NOTES["D4"] * np.exp(-t * 1.18) + 28.0) * flutter
    ph = 2.0 * np.pi * np.cumsum(f_spin) / SR
    motor = (
        np.sin(ph) * 0.75
        + np.sin(2.0 * ph + 0.4) * 0.55
        + np.sin(3.0 * ph + 1.1) * 0.35
        + np.sin(0.5 * ph) * 0.50
    )
    motor = lp_filter(preamp_saturate(motor, drive=2.1, asym=0.14), 1800.0, order=2)
    motor *= np.clip(t / 0.012, 0.0, 1.0) * np.clip((dur - t) / 0.45, 0.0, 1.0)
    # Belt/capstan bearing friction whine fading down
    whine = bp_filter(pink_noise(rng, len(t)), 200.0, 1400.0, order=2) * np.exp(-t / 0.75) * 0.38
    buf += motor * 0.92 + whine
    # 3. Irregular dying relay clicks + final mechanical stop clunk
    for st, amp in [(0.24, 0.48), (0.53, 0.40), (0.89, 0.32), (1.29, 0.26), (1.58, 0.45)]:
        place(buf, relay_clack(rng, pitch_hz=380.0 - st * 120.0, heavy=0.55), st, amp)
    buf = concrete_room(buf, rng, decay=0.26, mix=0.24, lp_cut=2600.0)
    return finalize(buf, rng, fade_in_ms=0.6, fade_out_ms=100.0, de_harsh_db=-2.8, preamp_drive=1.55)


def sfx_critical_sign() -> np.ndarray:
    """Real Geiger-Müller tube clicks + faint 120 Hz transformer hum & warning relay buzz."""
    rng = make_rng("critical-sign")
    dur = 0.82
    t = time_axis(dur)
    buf = np.zeros_like(t)
    # Irregular Poisson-like Geiger clicks (accelerating burst then sparse)
    pos = 0.0
    for i in range(18):
        if pos >= dur - 0.03:
            break
        tick = impact_exciter(rng, int(0.012 * SR), hardness_ms=0.55, hp_hz=1500.0, lp_hz=5800.0)
        place(buf, tick, pos, rng.uniform(0.55, 1.05) * (1.0 - 0.35 * (pos / dur)))
        pos += rng.exponential(0.026 + 0.025 * (pos / dur))
    # Subtle warning relay chatter & 120 Hz transformer coil buzz
    buzz = (
        np.sin(2.0 * np.pi * 120.0 * t) * 0.32
        + np.sin(2.0 * np.pi * 240.0 * t + 0.5) * 0.22
        + np.sin(2.0 * np.pi * NOTES["D5"] * t) * 0.25 * (0.4 + 0.6 * (np.sin(2.0 * np.pi * 11.0 * t) > 0).astype(np.float64))
    ) * np.clip(t / 0.015, 0.0, 1.0) * np.clip((dur - t) / 0.25, 0.0, 1.0)
    buf += lp_filter(preamp_saturate(buzz, drive=2.0), 2600.0, order=2) * 0.65
    buf = concrete_room(buf, rng, decay=0.14, mix=0.20, lp_cut=4800.0)
    return finalize(buf, rng, fade_out_ms=50.0, de_harsh_db=-3.8, preamp_drive=1.85)


# =============================================================================
# 4. ELEMENT & CORE THEMES (12 real microphone-recorded reactor objects)
# =============================================================================

def sfx_fx_fire() -> np.ndarray:
    """Gas burner / blowtorch ignition: piezo click -> turbulent gas whump -> hot metal ticks."""
    rng = make_rng("fx-fire")
    dur = 0.50
    t = time_axis(dur)
    buf = np.zeros_like(t)
    # 1. Piezo igniter snap at t=0
    place(buf, impact_exciter(rng, int(0.014 * SR), hardness_ms=0.7, hp_hz=1400.0, lp_hz=4600.0), 0.0, 0.55)
    # 2. Sudden gas ignition whump + turbulent burner combustion roar
    turb = 0.55 + 0.45 * lp_filter(rng.standard_normal(len(t)), 28.0, order=2)
    whump = bp_filter(pink_noise(rng, len(t)), 65.0, 420.0, order=2) * np.exp(-t / 0.095) * 1.45
    roar = bp_filter(pink_noise(rng, len(t)), 220.0, 2600.0, order=2) * turb * np.clip(t / 0.008, 0.0, 1.0) * np.exp(-t / 0.16) * 1.25
    buf += whump + roar
    # 3. Hot sheet-metal thermal expansion ticks & ember pops
    for st in rng.uniform(0.018, 0.42, size=14):
        tick = impact_exciter(rng, int(0.012 * SR), hardness_ms=0.65, hp_hz=1600.0, lp_hz=5200.0)
        place(buf, tick, float(st), float(rng.uniform(0.24, 0.55)))
    buf = concrete_room(buf, rng, decay=0.095, mix=0.16, lp_cut=3600.0)
    return finalize(buf, rng, fade_out_ms=40.0, de_harsh_db=-3.5, preamp_drive=1.95)


def sfx_fx_volt() -> np.ndarray:
    """Arc welder strike: electrode scratch -> violent 120 Hz plasma arc -> weld-spatter snaps."""
    rng = make_rng("fx-volt")
    dur = 0.38
    t = time_axis(dur)
    buf = np.zeros_like(t)
    # Electrode strike contact at t=0
    place(buf, impact_exciter(rng, int(0.016 * SR), hardness_ms=0.8, hp_hz=1200.0, lp_hz=5600.0), 0.0, 1.10)
    arc = arc_welder(rng, dur, intensity=1.0) * np.exp(-t / 0.115)
    buf += arc * 0.85
    # Irregular weld-spatter snaps
    for st in rng.uniform(0.02, 0.30, size=12):
        place(buf, impact_exciter(rng, int(0.010 * SR), hardness_ms=0.5, hp_hz=2000.0, lp_hz=6400.0), float(st), float(rng.uniform(0.32, 0.72)))
    buf = concrete_room(buf, rng, decay=0.070, mix=0.14, lp_cut=5200.0)
    return finalize(buf, rng, fade_out_ms=30.0, de_harsh_db=-4.2, preamp_drive=1.35)


def sfx_fx_venom() -> np.ndarray:
    """Boiling chemical flask: glass tap -> thick irregular boiling bubbles -> wet corrosive hiss."""
    rng = make_rng("fx-venom")
    dur = 0.52
    t = time_axis(dur)
    buf = np.zeros_like(t)
    # Initial wet glug / glass knock
    place(buf, modal_object(rng, 0.12, 420.0, GLASS_MODES, decay_s=0.035, hardness_ms=1.6, bright=0.38), 0.0, 0.65)
    # Corrosive wet hiss on hot metal
    hiss = bp_filter(rng.standard_normal(len(t)), 1600.0, 5200.0, order=2) * np.clip(t / 0.010, 0.0, 1.0) * np.exp(-t / 0.19) * 0.52
    buf += hiss
    # 9 irregular boiling liquid bubble pops
    pos = 0.006
    for i in range(9):
        if pos >= dur - 0.05:
            break
        f0 = 210.0 + rng.uniform(0.0, 290.0)
        place(buf, bubble_pop(rng, f0, dur=0.058), pos, rng.uniform(0.65, 1.0) * (1.0 - 0.45 * (pos / dur)))
        pos += rng.uniform(0.032, 0.068)
    buf = concrete_room(buf, rng, decay=0.10, mix=0.16, lp_cut=4600.0)
    return finalize(buf, rng, fade_out_ms=40.0, de_harsh_db=-3.8, preamp_drive=1.30)


def sfx_fx_frost() -> np.ndarray:
    """Cracking ice block / liquid-nitrogen pipe: thermal stress cracks -> ice fractures -> shards."""
    rng = make_rng("fx-frost")
    dur = 0.56
    buf = np.zeros(int(round(dur * SR)), dtype=np.float64)
    # 1. Sharp primary ice fracture crack at t=0
    crack1 = modal_object(
        rng, 0.24, 920.0, GLASS_MODES, decay_s=0.075, hardness_ms=0.75,
        detune_spread=0.025, bright=0.62, exciter_mix=0.58,
    )
    place(buf, crack1, 0.0, 1.05)
    # 2. Propagating stress-crack snaps & brittle shards (non-uniform)
    for st in [0.021, 0.049, 0.088, 0.137, 0.198, 0.268, 0.345]:
        f_ice = rng.uniform(780.0, 2100.0)
        shard = modal_object(
            rng, 0.18, f_ice, GLASS_MODES, decay_s=rng.uniform(0.035, 0.095),
            hardness_ms=0.7, detune_spread=0.028, bright=0.52, exciter_mix=0.45,
        )
        place(buf, shard, st, rng.uniform(0.42, 0.82) * (1.0 - st / 0.65))
    buf = concrete_room(buf, rng, decay=0.16, mix=0.22, lp_cut=6200.0)
    return finalize(buf, rng, fade_out_ms=45.0, de_harsh_db=-4.2, preamp_drive=1.25)


def sfx_fx_gold() -> np.ndarray:
    """Heavy brass/gold ingot or coin dropped on steel: clink -> irregular bounces -> brass ring."""
    rng = make_rng("fx-gold")
    dur = 0.54
    buf = np.zeros(int(round(dur * SR)), dtype=np.float64)
    bounces = [(0.000, NOTES["A5"], 0.95, 0.18), (0.052, NOTES["D6"], 1.00, 0.20), (0.096, NOTES["D6"] * 1.006, 0.48, 0.12), (0.128, NOTES["A5"] * 1.01, 0.26, 0.08)]
    for st, freq, amp, dec in bounces:
        rem = dur - st
        coin = modal_object(
            rng, rem, freq, COIN_MODES, decay_s=dec, hardness_ms=0.85,
            detune_spread=0.010, bright=0.56, exciter_mix=0.30,
        )
        place(buf, coin, st, amp)
    buf = concrete_room(buf, rng, decay=0.15, mix=0.20, lp_cut=6200.0)
    return finalize(buf, rng, fade_out_ms=45.0, de_harsh_db=-3.8, preamp_drive=1.30)


def sfx_fx_void() -> np.ndarray:
    """Massive transformer hum + vacuum chamber seal: solenoid pull -> vibrating iron core -> air suction."""
    rng = make_rng("fx-void")
    dur = 0.70
    t = time_axis(dur)
    buf = np.zeros_like(t)
    # Heavy solenoid pull at t=0
    place(buf, relay_clack(rng, pitch_hz=180.0, heavy=0.95), 0.0, 0.85)
    # Vibrating 50/100/150 Hz transformer iron core with slow magnetostriction beat
    beat = 1.0 + 0.16 * np.sin(2.0 * np.pi * 5.2 * t)
    core = (
        np.sin(2.0 * np.pi * 55.0 * t) * 0.75
        + np.sin(2.0 * np.pi * 110.0 * t + 0.4) * 0.62 * beat
        + np.sin(2.0 * np.pi * 165.0 * t + 1.1) * 0.40
        + np.sin(2.0 * np.pi * 220.0 * t + 0.2) * 0.28
    )
    core = lp_filter(preamp_saturate(core, drive=2.2), 1200.0, order=2) * np.clip(t / 0.015, 0.0, 1.0) * np.clip((dur - t) / 0.35, 0.0, 1.0)
    # Hollow vacuum suction through pipe
    suction = bp_filter(pink_noise(rng, len(t)), 180.0, 680.0, order=2) * np.clip(t / 0.03, 0.0, 1.0) * np.exp(-t / 0.26) * 0.68
    buf += core * 0.90 + suction
    buf = concrete_room(buf, rng, decay=0.24, mix=0.28, lp_cut=2600.0)
    return finalize(buf, rng, fade_out_ms=60.0, de_harsh_db=-2.2, preamp_drive=1.40)


def sfx_fx_prism() -> np.ndarray:
    """Glass ampoules / quartz vials clinking together (irregular cluster, no synth arpeggio)."""
    rng = make_rng("fx-prism")
    dur = 0.66
    buf = np.zeros(int(round(dur * SR)), dtype=np.float64)
    # 5 irregular glass-on-glass knocks with natural glass cylinder modes
    knocks = [
        (0.000, NOTES["D5"], 0.92),
        (0.038, NOTES["F5"] * 1.01, 0.82),
        (0.089, NOTES["A5"] * 0.99, 0.90),
        (0.152, NOTES["D6"] * 1.015, 0.85),
        (0.236, NOTES["A5"] * 1.02, 0.52),
    ]
    for st, freq, amp in knocks:
        rem = dur - st
        vial = modal_object(
            rng, rem, freq, GLASS_MODES, decay_s=0.18, hardness_ms=0.85,
            detune_spread=0.016, bright=0.52, exciter_mix=0.30,
        )
        place(buf, vial, st, amp)
    buf = concrete_room(buf, rng, decay=0.20, mix=0.24, lp_cut=6200.0)
    return finalize(buf, rng, fade_out_ms=55.0, de_harsh_db=-3.8, preamp_drive=1.25)


def sfx_fx_circuit() -> np.ndarray:
    """Electromechanical telephone/reactor relay bank switching (4 rapid non-uniform clacks)."""
    rng = make_rng("fx-circuit")
    dur = 0.30
    buf = np.zeros(int(round(dur * SR)), dtype=np.float64)
    for st, note, heavy in [(0.000, "D5", 0.45), (0.039, "A5", 0.40), (0.083, "G5", 0.50), (0.132, "D6", 0.55)]:
        place(buf, relay_clack(rng, pitch_hz=NOTES[note], heavy=heavy), st, 0.95)
    buf = lp_filter(buf, 4800.0, order=3)
    buf = concrete_room(buf, rng, decay=0.065, mix=0.16, lp_cut=4200.0)
    return finalize(buf, rng, fade_out_ms=22.0, de_harsh_db=-3.4, preamp_drive=2.35)


def sfx_fx_blade() -> np.ndarray:
    """Heavy steel guillotine / sheet-metal shear: blade bite -> metal scrape/ring -> stop clack."""
    rng = make_rng("fx-blade")
    dur = 0.42
    buf = np.zeros(int(round(dur * SR)), dtype=np.float64)
    # 1. Sharp blade contact bite at t=0
    place(buf, impact_exciter(rng, int(0.016 * SR), hardness_ms=0.75, hp_hz=1400.0, lp_hz=5600.0), 0.0, 1.00)
    # 2. Metal-on-metal shear scrape + stressed steel plate ring
    scrape = stick_slip_scrape(rng, 0.11, f_center=2200.0, rate_hz=260.0, roughness=0.78, modes=BAR_MODES)
    ring = modal_object(
        rng, dur, 1180.0, BAR_MODES, decay_s=0.14, hardness_ms=0.9,
        detune_spread=0.018, bright=0.52, exciter_mix=0.25,
    )
    place(buf, scrape, 0.004, 0.85)
    buf += ring * 0.78
    # 3. Mechanical stop-block clack at 92 ms
    place(buf, relay_clack(rng, pitch_hz=540.0, heavy=0.65), 0.092, 0.55)
    buf = concrete_room(buf, rng, decay=0.11, mix=0.18, lp_cut=5600.0)
    return finalize(buf, rng, fade_out_ms=35.0, de_harsh_db=-4.5, preamp_drive=1.35)


def sfx_fx_splash() -> np.ndarray:
    """Coolant pipe burst / heavy water slap on concrete + irregular dripping droplets."""
    rng = make_rng("fx-splash")
    dur = 0.48
    t = time_axis(dur)
    buf = np.zeros_like(t)
    # Pipe knock + liquid slap
    place(buf, modal_object(rng, 0.14, 185.0, PIPE_MODES, decay_s=0.04, hardness_ms=2.4, bright=0.35), 0.0, 0.72)
    slap = bp_filter(rng.standard_normal(len(t)), 350.0, 4600.0, order=2) * np.exp(-t / 0.085) * 0.95
    buf += slap
    # Irregular water droplets splashing on concrete
    for st in [0.036, 0.079, 0.128, 0.189, 0.254, 0.332]:
        place(buf, bubble_pop(rng, 420.0 + rng.uniform(0.0, 480.0), dur=0.048), st, rng.uniform(0.45, 0.72))
    buf = concrete_room(buf, rng, decay=0.12, mix=0.18, lp_cut=4800.0)
    return finalize(buf, rng, fade_out_ms=40.0, de_harsh_db=-3.6, preamp_drive=1.22)


def sfx_fx_forge() -> np.ndarray:
    """Sledgehammer striking cold steel anvil + slight hammer rebound tap."""
    rng = make_rng("fx-forge")
    dur = 0.60
    buf = np.zeros(int(round(dur * SR)), dtype=np.float64)
    anvil = modal_object(
        rng, dur, 580.0, ANVIL_MODES, decay_s=0.26, hardness_ms=1.2,
        detune_spread=0.012, bright=0.58, exciter_mix=0.45,
    )
    body = modal_object(
        rng, 0.24, 145.0, PLATE_MODES, decay_s=0.075, hardness_ms=3.0,
        detune_spread=0.015, bright=0.35, exciter_mix=0.40,
    )
    buf += anvil * 0.92
    place(buf, body, 0.0, 0.68)
    # Small hammer rebound tap at 112 ms
    place(buf, impact_exciter(rng, int(0.016 * SR), hardness_ms=1.1, hp_hz=800.0, lp_hz=3800.0), 0.112, 0.24)
    buf = concrete_room(buf, rng, decay=0.18, mix=0.22, lp_cut=5400.0)
    return finalize(buf, rng, fade_out_ms=45.0, de_harsh_db=-3.6, preamp_drive=1.22, peak_dbfs=-1.15)


def sfx_fx_paper() -> np.ndarray:
    """Stiff reactor blueprint / heavy clipboard paper snap & uneven rustle."""
    rng = make_rng("fx-paper")
    dur = 0.32
    t = time_axis(dur)
    buf = np.zeros_like(t)
    snap = impact_exciter(rng, int(0.020 * SR), hardness_ms=1.1, hp_hz=1100.0, lp_hz=4400.0)
    place(buf, snap, 0.0, 1.00)
    crinkle = 0.35 + 0.65 * np.abs(lp_filter(rng.standard_normal(len(t)), 34.0, order=2))
    crinkle /= np.max(crinkle) + 1e-12
    rustle = bp_filter(rng.standard_normal(len(t)), 1200.0, 4600.0, order=2) * crinkle * np.exp(-t / 0.10) * 0.85
    buf += rustle
    place(buf, impact_exciter(rng, int(0.016 * SR), hardness_ms=1.0, hp_hz=1200.0, lp_hz=4200.0), 0.074, 0.52)
    buf = concrete_room(buf, rng, decay=0.050, mix=0.12, lp_cut=4400.0)
    return finalize(buf, rng, fade_out_ms=25.0, de_harsh_db=-4.0, preamp_drive=1.18)


# =============================================================================
# 5. ELEMENTAL REACTIONS & MELTDOWN (FULL-SCALE INDUSTRIAL ACCIDENTS)
# =============================================================================

def sfx_reaction_generic() -> np.ndarray:
    """Glass ampoule knock + heavy steel relay latch."""
    rng = make_rng("reaction")
    dur = 0.34
    buf = np.zeros(int(round(dur * SR)), dtype=np.float64)
    glass = modal_object(rng, dur, NOTES["D5"], GLASS_MODES, decay_s=0.16, hardness_ms=1.0, bright=0.52, exciter_mix=0.25)
    latch = relay_clack(rng, pitch_hz=NOTES["D4"], heavy=0.72)
    buf += glass * 0.95
    place(buf, latch, 0.0, 0.85)
    place(buf, impact_exciter(rng, int(0.016 * SR), hardness_ms=0.9, hp_hz=1300.0, lp_hz=4200.0), 0.044, 0.28)
    buf = concrete_room(buf, rng, decay=0.11, mix=0.20, lp_cut=5400.0)
    return finalize(buf, rng, fade_out_ms=30.0, de_harsh_db=-3.5, preamp_drive=2.10)


def sfx_reaction_toxic_blast() -> np.ndarray:
    """Fire + Venom: pressurized chemical drum rupture -> fireball roar -> violent boiling spill."""
    rng = make_rng("reaction-toxic-blast")
    dur = 1.12
    t = time_axis(dur)
    buf = np.zeros_like(t)
    # 1. Steel drum split + concrete-room concussion
    drum = modal_object(rng, 0.55, 68.0, PLATE_MODES, decay_s=0.24, hardness_ms=3.8, bright=0.52, exciter_mix=0.55)
    fire = bp_filter(pink_noise(rng, len(t)), 110.0, 2200.0, order=2) * np.exp(-t / 0.28) * 1.20
    # 2. Corrosive wet gas hiss
    hiss = bp_filter(rng.standard_normal(len(t)), 1400.0, 4800.0, order=2) * np.clip(t / 0.04, 0.0, 1.0) * np.exp(-t / 0.44) * 0.72
    buf += fire + hiss
    place(buf, drum, 0.0, 1.15)
    # 3. Violent boiling chemical cauldron pops (11 irregular bubbles)
    pos = 0.095
    for i in range(11):
        if pos >= dur - 0.08:
            break
        place(buf, bubble_pop(rng, 195.0 + rng.uniform(0.0, 310.0), dur=0.072), pos, rng.uniform(0.65, 0.95) * (1.0 - 0.5 * (pos / dur)))
        pos += rng.uniform(0.045, 0.095)
    buf = concrete_room(buf, rng, decay=0.22, mix=0.24, lp_cut=4400.0)
    return finalize(buf, rng, fade_out_ms=70.0, de_harsh_db=-3.6, preamp_drive=1.80)


def sfx_reaction_acid_current() -> np.ndarray:
    """Volt + Venom: arc-welder shorting into acid tank -> boom -> sizzling splatter & boiling."""
    rng = make_rng("reaction-acid-current")
    dur = 1.06
    t = time_axis(dur)
    buf = np.zeros_like(t)
    # 1. Tank thud + violent electrical arc pop
    tank = modal_object(rng, 0.50, 74.0, PLATE_MODES, decay_s=0.22, hardness_ms=3.2, bright=0.50, exciter_mix=0.52)
    arc = arc_welder(rng, dur, intensity=1.0) * np.exp(-t / 0.20) * 0.95
    # 2. Corrosive sizzling splatter tail
    sput = 0.4 + 0.6 * np.abs(lp_filter(rng.standard_normal(len(t)), 48.0, order=2))
    sput /= np.max(sput) + 1e-12
    sizzle = bp_filter(rng.standard_normal(len(t)), 2000.0, 6200.0, order=2) * sput * np.clip(t / 0.03, 0.0, 1.0) * np.exp(-t / 0.42) * 0.75
    buf += arc + sizzle
    place(buf, tank, 0.0, 1.10)
    # 3. Boiling splatter bubbles & micro-zaps
    for st in rng.uniform(0.08, 0.86, size=20):
        st_f = float(st)
        if rng.random() < 0.55:
            place(buf, bubble_pop(rng, 280.0 + rng.uniform(0.0, 380.0), dur=0.052), st_f, rng.uniform(0.45, 0.80) * (1.0 - st_f / 1.1))
        else:
            place(buf, impact_exciter(rng, int(0.012 * SR), hardness_ms=0.6, hp_hz=1800.0, lp_hz=6200.0), st_f, rng.uniform(0.40, 0.75) * (1.0 - st_f / 1.1))
    buf = concrete_room(buf, rng, decay=0.19, mix=0.20, lp_cut=5600.0)
    return finalize(buf, rng, fade_out_ms=65.0, de_harsh_db=-4.2, preamp_drive=1.80)


def sfx_reaction_overcharge() -> np.ndarray:
    """Fire + Volt: high-voltage transformer/capacitor bank blowout -> fuse crack -> spark shower."""
    rng = make_rng("reaction-overcharge")
    dur = 1.04
    t = time_axis(dur)
    buf = np.zeros_like(t)
    # 1. Ceramic fuse detonation + heavy iron transformer boom
    fuse = impact_exciter(rng, int(0.025 * SR), hardness_ms=0.9, hp_hz=1000.0, lp_hz=6800.0)
    boom = modal_object(rng, 0.55, 76.0, PLATE_MODES, decay_s=0.22, hardness_ms=3.2, bright=0.58, exciter_mix=0.55)
    arc = arc_welder(rng, dur, intensity=1.1) * np.exp(-t / 0.22) * 1.10
    ring = modal_object(rng, 0.65, 880.0, ANVIL_MODES, decay_s=0.18, hardness_ms=1.1, bright=0.55, exciter_mix=0.25)
    buf += arc
    place(buf, boom, 0.0, 1.15)
    place(buf, ring, 0.0, 0.65)
    place(buf, fuse, 0.0, 1.25)
    # 2. Shower of hot metallic sparks & crackling porcelain
    for st in rng.uniform(0.025, 0.88, size=32):
        st_f = float(st)
        sp = impact_exciter(rng, int(0.014 * SR), hardness_ms=0.55, hp_hz=1800.0, lp_hz=6800.0)
        place(buf, sp, st_f, float(rng.uniform(0.42, 0.90)) * (1.0 - st_f / 1.1))
    buf = concrete_room(buf, rng, decay=0.19, mix=0.22, lp_cut=6400.0)
    return finalize(buf, rng, fade_out_ms=60.0, de_harsh_db=-4.5, preamp_drive=1.95)


def sfx_reaction_steam_burst() -> np.ndarray:
    """Fire + Frost: main steam valve blowout -> valve squeak/snap -> pipe clank -> massive steam roar."""
    rng = make_rng("reaction-steam-burst")
    dur = 1.18
    t = time_axis(dur)
    buf = np.zeros_like(t)
    # 1. Heavy pipe flange rupture clank + concrete boom at t=0
    flange = modal_object(rng, 0.55, 66.0, PLATE_MODES, decay_s=0.24, hardness_ms=3.6, bright=0.50, exciter_mix=0.55)
    pipe = modal_object(rng, 0.45, 490.0, PIPE_MODES, decay_s=0.11, hardness_ms=1.5, bright=0.50, exciter_mix=0.35)
    # Brief iron valve squeak right on rupture
    sq = valve_squeak(rng, 0.085, f0=1120.0, f1=1680.0)
    place(buf, flange, 0.0, 1.15)
    place(buf, pipe, 0.0, 0.72)
    place(buf, sq, 0.008, 0.52)
    # 2. Massive turbulent pressurized steam jet echoing in concrete room
    turb = 0.65 + 0.35 * lp_filter(rng.standard_normal(len(t)), 22.0, order=2)
    steam_hi = bp_filter(rng.standard_normal(len(t)), 900.0, 5200.0, order=2) * turb * np.clip(t / 0.008, 0.0, 1.0) * np.exp(-t / 0.48) * 1.05
    steam_lo = bp_filter(pink_noise(rng, len(t)), 200.0, 1100.0, order=2) * np.clip(t / 0.006, 0.0, 1.0) * np.exp(-t / 0.40) * 0.85
    buf += steam_hi + steam_lo
    buf = concrete_room(buf, rng, decay=0.25, mix=0.24, lp_cut=5600.0)
    return finalize(buf, rng, fade_out_ms=75.0, de_harsh_db=-4.2, preamp_drive=1.75)


def sfx_reaction_chain_bolt() -> np.ndarray:
    """Volt + Frost: breaker-room arc flash -> irregular staccato arc jumps -> frozen insulator pings."""
    rng = make_rng("reaction-chain-bolt")
    dur = 1.14
    t = time_axis(dur)
    buf = np.zeros_like(t)
    # 1. Thunderous breaker-room flash & sub concussion
    boom = modal_object(rng, 0.65, 64.0, PLATE_MODES, decay_s=0.30, hardness_ms=3.6, bright=0.52, exciter_mix=0.58)
    rumble = bp_filter(pink_noise(rng, len(t)), 70.0, 420.0, order=2) * np.exp(-t / 0.38) * 0.90
    buf += rumble
    place(buf, boom, 0.0, 1.15)
    # 2. 6 irregular staccato electrical arc jumps across busbars
    for i, st in enumerate([0.028, 0.114, 0.189, 0.292, 0.415, 0.562]):
        zt = 0.075
        zap = arc_welder(rng, zt, intensity=1.0) * np.exp(-time_axis(zt) / 0.025)
        place(buf, zap, st, 0.95 * (1.0 - i * 0.09))
    # 3. Shattering frozen ceramic/ice insulator pings
    for i, st in enumerate([0.068, 0.156, 0.244, 0.362, 0.488, 0.635]):
        f_ins = rng.uniform(1100.0, 2400.0)
        ping = modal_object(rng, 0.22, f_ins, GLASS_MODES, decay_s=0.085, hardness_ms=0.75, bright=0.52, exciter_mix=0.35)
        place(buf, ping, st, 0.58 * (1.0 - i * 0.08))
    buf = concrete_room(buf, rng, decay=0.25, mix=0.24, lp_cut=6200.0)
    return finalize(buf, rng, fade_out_ms=70.0, de_harsh_db=-4.2, preamp_drive=1.80)


def sfx_reaction_crystallize() -> np.ndarray:
    """Venom + Frost: flash-freezing pressure tank -> thermal ice-cracking -> shattering glass shards."""
    rng = make_rng("reaction-crystallize")
    dur = 1.12
    buf = np.zeros(int(round(dur * SR)), dtype=np.float64)
    # 1. Deep heavy tank freeze-thud at t=0
    tank = modal_object(rng, 0.58, 60.0, PLATE_MODES, decay_s=0.26, hardness_ms=4.0, bright=0.45, exciter_mix=0.55)
    place(buf, tank, 0.0, 1.15)
    # 2. Rapid outward thermal stress-cracking snaps (0..130 ms)
    for i, st in enumerate([0.004, 0.024, 0.051, 0.084, 0.122]):
        crack = modal_object(rng, 0.26, 860.0 + i * 320.0, GLASS_MODES, decay_s=0.11, hardness_ms=0.75, detune_spread=0.022, bright=0.58, exciter_mix=0.45)
        place(buf, crack, st, 0.85)
    # 3. Cascading shattered glass sight-tube shards hitting concrete floor (0.14..0.92 s)
    for st in rng.uniform(0.14, 0.90, size=28):
        st_f = float(st)
        shard = modal_object(
            rng, 0.12, rng.uniform(1350.0, 3600.0), GLASS_MODES,
            decay_s=rng.uniform(0.022, 0.065), hardness_ms=0.6, detune_spread=0.030, bright=0.50, exciter_mix=0.48,
        )
        place(buf, shard, st_f, float(rng.uniform(0.35, 0.78)) * (1.0 - st_f / 1.12))
    buf = concrete_room(buf, rng, decay=0.24, mix=0.25, lp_cut=6500.0)
    return finalize(buf, rng, fade_out_ms=70.0, de_harsh_db=-4.5, preamp_drive=1.75)


def sfx_chain_burst() -> np.ndarray:
    """FULL REACTOR CORE SCRAM / CONTAINMENT BLOWOUT — the biggest physical sound in the game."""
    rng = make_rng("chain-burst")
    dur = 0.88
    t = time_axis(dur)
    buf = np.zeros_like(t)
    # 1. Violent blast-door / pressure-vessel crack + concrete concussion at t=0
    concussion = modal_object(rng, dur, 56.0, PLATE_MODES, decay_s=0.28, hardness_ms=4.2, bright=0.58, exciter_mix=0.60)
    frame = modal_object(rng, dur, NOTES["D3"], ANVIL_MODES, decay_s=0.24, hardness_ms=2.2, bright=0.55, exciter_mix=0.45)
    # 2. Colossal transformer/arc-welder blowout + steam blast
    arc = arc_welder(rng, dur, intensity=1.15) * np.exp(-t / 0.21) * 1.05
    blast = bp_filter(pink_noise(rng, len(t)), 120.0, 3800.0, order=2) * np.exp(-t / 0.22) * 1.25
    buf += concussion * 1.25 + frame * 0.85 + arc + blast
    # 3. Heavy steel chain whip & raining metal bolts/debris (non-uniform)
    for st in rng.uniform(0.045, 0.72, size=18):
        st_f = float(st)
        bolt = modal_object(
            rng, 0.14, rng.uniform(420.0, 1900.0), BAR_MODES,
            decay_s=rng.uniform(0.025, 0.075), hardness_ms=0.9, detune_spread=0.025, bright=0.52, exciter_mix=0.45,
        )
        place(buf, bolt, st_f, float(rng.uniform(0.32, 0.72)) * (1.0 - st_f / 0.90))
    buf = lp_filter(buf, 5000.0, order=3)
    buf = concrete_room(buf, rng, decay=0.22, mix=0.24, lp_cut=4200.0)
    return finalize(buf, rng, fade_out_ms=68.0, de_harsh_db=-3.6, preamp_drive=2.35)


# Registry: filename -> generator (43 total)
GENERATORS = {
    # Scoring
    "score-chip.wav": sfx_score_chip,
    "score-mult.wav": sfx_score_mult,
    "score-xmult.wav": sfx_score_xmult,
    "score-slam.wav": sfx_score_slam,
    "score-roll.wav": sfx_score_roll,
    "pattern.wav": sfx_pattern,
    "hover.wav": sfx_hover,
    # Reactor control-room foley
    "card-select.wav": sfx_card_select,
    "card-play.wav": sfx_card_play,
    "card-draw.wav": sfx_card_draw,
    "deck-setup.wav": sfx_deck_setup,
    "card-mute.wav": sfx_card_mute,
    "buy.wav": sfx_buy,
    "catalyst.wav": sfx_catalyst,
    "pack-open.wav": sfx_pack_open,
    "pack-reveal.wav": sfx_pack_reveal,
    # Moments, dread & alarm
    "round-clear.wav": sfx_round_clear,
    "tag-gain.wav": sfx_tag_gain,
    "boss-intro.wav": sfx_boss_intro,
    "last-hand.wav": sfx_last_hand,
    "win.wav": sfx_win,
    "lose.wav": sfx_lose,
    "critical-sign.wav": sfx_critical_sign,
    # Element & core themes
    "fx-fire.wav": sfx_fx_fire,
    "fx-volt.wav": sfx_fx_volt,
    "fx-venom.wav": sfx_fx_venom,
    "fx-frost.wav": sfx_fx_frost,
    "fx-gold.wav": sfx_fx_gold,
    "fx-void.wav": sfx_fx_void,
    "fx-prism.wav": sfx_fx_prism,
    "fx-circuit.wav": sfx_fx_circuit,
    "fx-blade.wav": sfx_fx_blade,
    "fx-splash.wav": sfx_fx_splash,
    "fx-forge.wav": sfx_fx_forge,
    "fx-paper.wav": sfx_fx_paper,
    # Elemental reactions & meltdown
    "reaction.wav": sfx_reaction_generic,
    "reaction-toxic-blast.wav": sfx_reaction_toxic_blast,
    "reaction-acid-current.wav": sfx_reaction_acid_current,
    "reaction-overcharge.wav": sfx_reaction_overcharge,
    "reaction-steam-burst.wav": sfx_reaction_steam_burst,
    "reaction-chain-bolt.wav": sfx_reaction_chain_bolt,
    "reaction-crystallize.wav": sfx_reaction_crystallize,
    "chain-burst.wav": sfx_chain_burst,
}


def main() -> None:
    AUDIO_DIR.mkdir(parents=True, exist_ok=True)
    requested = sys.argv[1:]
    if requested:
        unknown = [name for name in requested if name not in GENERATORS]
        if unknown:
            raise SystemExit(f"Unknown SFX target(s): {', '.join(unknown)}")
        items = [(name, GENERATORS[name]) for name in requested]
    else:
        items = list(GENERATORS.items())
    for filename, fn in items:
        samples = fn()
        out_path = AUDIO_DIR / filename
        write_wav(out_path, samples)
        dur = len(samples) / SR
        peak_db = 20.0 * math.log10(max(float(np.max(np.abs(samples))), 1e-12))
        print(f"wrote {filename:28s}  {dur:5.2f}s  peak={peak_db:+5.2f} dBFS")


if __name__ == "__main__":
    main()
