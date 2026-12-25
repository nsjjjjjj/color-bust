#!/usr/bin/env python3
"""Deterministic sound-effect synthesizer for MELTDOWN.

Generates all 42 mono 44.1 kHz 16-bit WAV sound effects from scratch using
layered synthesis (transient + body + tail, filtered noise, FM, waveshaping,
subtle 16-bit grit, short room reverb, and sub-bass drops).

Tonal material is tuned to D minor pentatonic (D, F, G, A, C) to match the
88.2 BPM soundtrack.
"""

from __future__ import annotations

import hashlib
import math
import os
import struct
import sys
import wave
from pathlib import Path

import numpy as np

try:
    from scipy import signal
except ImportError:
    class _NumpySignalFallback:
        """Pure-NumPy fallback for the subset of scipy.signal used in make_sfx.py."""

        @staticmethod
        def _analog_butter_poles(order: int) -> np.ndarray:
            k = np.arange(order, dtype=np.float64)
            angles = np.pi * (2.0 * k + order + 1.0) / (2.0 * order)
            return np.exp(1j * angles)

        @staticmethod
        def _zpk_to_sos(zeros: np.ndarray, poles: np.ndarray, gain: float) -> np.ndarray:
            # Pair conjugate poles and zeros into real biquad sections
            poles = list(poles)
            zeros = list(zeros)
            p_pairs: list[list[complex]] = []
            used = [False] * len(poles)
            for i, p in enumerate(poles):
                if used[i]:
                    continue
                used[i] = True
                if abs(p.imag) < 1e-10:
                    p_pairs.append([p])
                else:
                    best = min(
                        (j for j in range(i + 1, len(poles)) if not used[j]),
                        key=lambda j: abs(poles[j] - np.conj(p)),
                    )
                    used[best] = True
                    p_pairs.append([p, poles[best]])
            # Combine any two real poles into one biquad
            reals = [grp[0] for grp in p_pairs if len(grp) == 1]
            p_biquads = [grp for grp in p_pairs if len(grp) == 2]
            while len(reals) >= 2:
                p_biquads.append([reals.pop(0), reals.pop(0)])
            if reals:
                p_biquads.append([reals.pop(0)])

            z_pairs: list[list[complex]] = []
            z_used = [False] * len(zeros)
            for i, z in enumerate(zeros):
                if z_used[i]:
                    continue
                z_used[i] = True
                if abs(z.imag) < 1e-10:
                    z_pairs.append([z])
                else:
                    best = min(
                        (j for j in range(i + 1, len(zeros)) if not z_used[j]),
                        key=lambda j: abs(zeros[j] - np.conj(z)),
                    )
                    z_used[best] = True
                    z_pairs.append([z, zeros[best]])
            z_reals = [grp[0] for grp in z_pairs if len(grp) == 1]
            z_biquads = [grp for grp in z_pairs if len(grp) == 2]
            while len(z_reals) >= 2:
                z_biquads.append([z_reals.pop(0), z_reals.pop(0)])
            if z_reals:
                z_biquads.append([z_reals.pop(0)])

            n_sec = max(len(p_biquads), len(z_biquads))
            sos = np.zeros((n_sec, 6), dtype=np.float64)
            for idx in range(n_sec):
                ps = p_biquads[idx] if idx < len(p_biquads) else []
                zs = z_biquads[idx] if idx < len(z_biquads) else []
                a = np.real(np.poly(ps)) if ps else np.array([1.0])
                b = np.real(np.poly(zs)) if zs else np.array([1.0])
                a_pad = np.pad(a, (0, 3 - len(a)))
                b_pad = np.pad(b, (0, 3 - len(b)))
                sos[idx, :3] = b_pad
                sos[idx, 3:] = a_pad
            sos[0, :3] *= gain
            return sos

        @classmethod
        def butter(cls, order: int, wn, btype: str = "low", output: str = "sos") -> np.ndarray:
            p_lp = cls._analog_butter_poles(order)
            if btype == "low":
                wc = 2.0 * math.tan(math.pi * float(wn) / 2.0)
                p_a = p_lp * wc
                z_a = np.array([], dtype=np.complex128)
                k_a = wc ** order
            elif btype == "high":
                wc = 2.0 * math.tan(math.pi * float(wn) / 2.0)
                p_a = wc / p_lp
                z_a = np.zeros(order, dtype=np.complex128)
                k_a = 1.0
            elif btype == "band":
                w1 = 2.0 * math.tan(math.pi * float(wn[0]) / 2.0)
                w2 = 2.0 * math.tan(math.pi * float(wn[1]) / 2.0)
                bw = w2 - w1
                w0_sq = w1 * w2
                p_list = []
                for p in p_lp:
                    half = 0.5 * bw * p
                    disc = np.sqrt(half * half - w0_sq)
                    p_list.append(half + disc)
                    p_list.append(half - disc)
                p_a = np.asarray(p_list, dtype=np.complex128)
                z_a = np.zeros(order, dtype=np.complex128)
                k_a = bw ** order
            else:
                raise ValueError(f"Unsupported btype: {btype}")

            # Bilinear transform: s = 2*(1 - z^-1)/(1 + z^-1)
            z_d = (2.0 + z_a) / (2.0 - z_a)
            p_d = (2.0 + p_a) / (2.0 - p_a)
            # Excess zeros at z = -1
            n_inf = len(p_a) - len(z_a)
            if n_inf > 0:
                z_d = np.concatenate([z_d, -np.ones(n_inf, dtype=np.complex128)])
            k_d = float(np.real(k_a * np.prod(2.0 - z_a) / np.prod(2.0 - p_a)))
            return cls._zpk_to_sos(z_d, p_d, k_d)

        @staticmethod
        def sosfilt(sos: np.ndarray, x: np.ndarray) -> np.ndarray:
            n = len(x)
            if n == 0:
                return x.copy()
            pad = 32768 if n > 4096 else 16384
            n_fft = 1 << (n + pad - 1).bit_length()
            w = 2.0 * np.pi * np.fft.rfftfreq(n_fft)
            z1 = np.exp(-1j * w)
            z2 = z1 * z1
            H = np.ones_like(z1, dtype=np.complex128)
            for b0, b1, b2, a0, a1, a2 in sos:
                H *= (b0 + b1 * z1 + b2 * z2) / (a0 + a1 * z1 + a2 * z2)
            return np.fft.irfft(np.fft.rfft(x, n=n_fft) * H, n=n_fft)[:n]

        @staticmethod
        def iirpeak(w0: float, q: float) -> tuple[np.ndarray, np.ndarray]:
            w = math.pi * float(w0)
            bw = w / float(q)
            gb = 1.0 / math.sqrt(2.0)
            beta = math.sqrt(max(1.0 - gb * gb, 1e-12)) / gb * math.tan(bw / 2.0)
            gain = 1.0 / (1.0 + beta)
            b = np.array([1.0 - gain, 0.0, -(1.0 - gain)], dtype=np.float64)
            a = np.array([1.0, -2.0 * gain * math.cos(w), 2.0 * gain - 1.0], dtype=np.float64)
            return b, a

        @staticmethod
        def lfilter(b: np.ndarray, a: np.ndarray, x: np.ndarray) -> np.ndarray:
            sos = np.array([[b[0], b[1], b[2], a[0], a[1], a[2]]], dtype=np.float64)
            return _NumpySignalFallback.sosfilt(sos, x)

        @staticmethod
        def fftconvolve(x: np.ndarray, y: np.ndarray, mode: str = "full") -> np.ndarray:
            n_out = len(x) + len(y) - 1
            n_fft = 1 << (n_out - 1).bit_length()
            out = np.fft.irfft(np.fft.rfft(x, n=n_fft) * np.fft.rfft(y, n=n_fft), n=n_fft)[:n_out]
            return out

    signal = _NumpySignalFallback()

SR = 44100
TARGET_PEAK_DBFS = -1.0
TARGET_PEAK = 10.0 ** (TARGET_PEAK_DBFS / 20.0)  # ~0.89125

REPO_ROOT = Path(__file__).resolve().parent.parent
AUDIO_DIR = REPO_ROOT / "public" / "audio"

# D minor pentatonic frequencies (Hz)
NOTES = {
    "D1": 36.71, "F1": 43.65, "G1": 49.00, "A1": 55.00, "C2": 65.41,
    "D2": 73.42, "F2": 87.31, "G2": 98.00, "A2": 110.00, "C3": 130.81,
    "D3": 146.83, "F3": 174.61, "G3": 196.00, "A3": 220.00, "C4": 261.63,
    "D4": 293.66, "F4": 349.23, "G4": 392.00, "A4": 440.00, "C5": 523.25,
    "D5": 587.33, "F5": 698.46, "G5": 783.99, "A5": 880.00, "C6": 1046.50,
    "D6": 1174.66, "F6": 1396.91, "G6": 1567.98, "A6": 1760.00, "C7": 2093.00,
    "D7": 2349.32,
}


def make_rng(name: str) -> np.random.Generator:
    digest = hashlib.sha256(f"meltdown-sfx-v2:{name}".encode("utf-8")).digest()
    seed = int.from_bytes(digest[:8], "little")
    return np.random.default_rng(seed)


def time_axis(duration: float) -> np.ndarray:
    n = max(1, int(round(duration * SR)))
    return np.arange(n, dtype=np.float64) / SR


def env_exp(t: np.ndarray, attack: float, decay: float) -> np.ndarray:
    env = np.exp(-t / max(decay, 1e-5))
    if attack > 0:
        a = np.clip(t / attack, 0.0, 1.0)
        env = env * a
    return env


def env_ar(t: np.ndarray, attack: float, hold: float, release: float) -> np.ndarray:
    env = np.ones_like(t)
    if attack > 0:
        env = np.where(t < attack, t / attack, env)
    rel_start = attack + hold
    if release > 0:
        rel = np.clip((t - rel_start) / release, 0.0, 1.0)
        env = np.where(t >= rel_start, (1.0 - rel) ** 2.0, env)
    else:
        env = np.where(t >= rel_start, 0.0, env)
    return np.clip(env, 0.0, 1.0)


def sine_sweep(t: np.ndarray, f0: float, f1: float, curve: float = 1.0) -> np.ndarray:
    """Instantaneous-frequency sweep from f0 to f1 over t."""
    dur = max(float(t[-1]), 1e-6)
    u = np.clip(t / dur, 0.0, 1.0)
    if curve == 0.0:
        # exponential
        ratio = max(f1, 1e-3) / max(f0, 1e-3)
        freqs = f0 * (ratio ** u)
    else:
        freqs = f0 + (f1 - f0) * (u ** curve)
    phase = 2.0 * np.pi * np.cumsum(freqs) / SR
    return np.sin(phase)


def fm_tone(
    t: np.ndarray,
    carrier: float | np.ndarray,
    mod_ratio: float,
    index: float | np.ndarray,
    detune: float = 0.0,
) -> np.ndarray:
    c_arr = np.broadcast_to(np.asarray(carrier, dtype=np.float64), t.shape)
    idx_arr = np.broadcast_to(np.asarray(index, dtype=np.float64), t.shape)
    c_phase = 2.0 * np.pi * np.cumsum(c_arr) / SR
    m_phase = 2.0 * np.pi * np.cumsum(c_arr * mod_ratio + detune) / SR
    return np.sin(c_phase + idx_arr * np.sin(m_phase))


def poly_tri(phase: np.ndarray) -> np.ndarray:
    return (2.0 / np.pi) * np.arcsin(np.sin(phase))


def soft_saw(t: np.ndarray, freq: float | np.ndarray, harmonics: int = 8) -> np.ndarray:
    f_arr = np.broadcast_to(np.asarray(freq, dtype=np.float64), t.shape)
    phase = 2.0 * np.pi * np.cumsum(f_arr) / SR
    out = np.zeros_like(t)
    for k in range(1, harmonics + 1):
        out += ((-1.0) ** (k + 1)) * np.sin(k * phase) / k
    return out * 0.6


def soft_square(t: np.ndarray, freq: float | np.ndarray, harmonics: int = 7) -> np.ndarray:
    f_arr = np.broadcast_to(np.asarray(freq, dtype=np.float64), t.shape)
    phase = 2.0 * np.pi * np.cumsum(f_arr) / SR
    out = np.zeros_like(t)
    for k in range(1, harmonics * 2, 2):
        out += np.sin(k * phase) / k
    return out * 0.8


def lp_filter(x: np.ndarray, cutoff: float, order: int = 4) -> np.ndarray:
    nyq = 0.5 * SR
    c = np.clip(cutoff / nyq, 1e-4, 0.99)
    sos = signal.butter(order, c, btype="low", output="sos")
    return signal.sosfilt(sos, x)


def hp_filter(x: np.ndarray, cutoff: float, order: int = 4) -> np.ndarray:
    nyq = 0.5 * SR
    c = np.clip(cutoff / nyq, 1e-4, 0.99)
    sos = signal.butter(order, c, btype="high", output="sos")
    return signal.sosfilt(sos, x)


def bp_filter(x: np.ndarray, low: float, high: float, order: int = 3) -> np.ndarray:
    nyq = 0.5 * SR
    lo = np.clip(low / nyq, 1e-4, 0.98)
    hi = np.clip(high / nyq, lo + 1e-4, 0.99)
    sos = signal.butter(order, [lo, hi], btype="band", output="sos")
    return signal.sosfilt(sos, x)


def resonant_bp(x: np.ndarray, freq: float, q: float = 4.0) -> np.ndarray:
    w0 = np.clip(freq / (0.5 * SR), 1e-4, 0.98)
    b, a = signal.iirpeak(w0, q)
    return signal.lfilter(b, a, x)


def dynamic_lp(x: np.ndarray, f_start: float, f_end: float, curve: float = 0.5) -> np.ndarray:
    """Time-varying one-pole lowpass filter sweep."""
    n = len(x)
    u = np.linspace(0.0, 1.0, n) ** curve
    freqs = f_start * ((max(f_end, 20.0) / max(f_start, 20.0)) ** u)
    alphas = np.clip(2.0 * np.pi * freqs / SR, 1e-4, 0.99)
    y = np.empty_like(x)
    prev = 0.0
    for i in range(n):
        prev += alphas[i] * (x[i] - prev)
        y[i] = prev
    return y


def pink_noise(rng: np.random.Generator, n: int) -> np.ndarray:
    white = rng.standard_normal(n)
    # Voss-McCartney / simple -3dB/oct spectral shaping in FFT
    spec = np.fft.rfft(white)
    freqs = np.fft.rfftfreq(n, d=1.0 / SR)
    scale = 1.0 / np.maximum(freqs, 20.0) ** 0.5
    scale[0] = 0.0
    out = np.fft.irfft(spec * scale, n=n)
    mx = np.max(np.abs(out)) + 1e-12
    return out / mx


def brown_noise(rng: np.random.Generator, n: int) -> np.ndarray:
    white = rng.standard_normal(n)
    spec = np.fft.rfft(white)
    freqs = np.fft.rfftfreq(n, d=1.0 / SR)
    scale = 1.0 / np.maximum(freqs, 20.0)
    scale[0] = 0.0
    out = np.fft.irfft(spec * scale, n=n)
    mx = np.max(np.abs(out)) + 1e-12
    return out / mx


def bitcrush_retro(x: np.ndarray, bits: float = 11.0, hold: int = 2, mix: float = 0.25) -> np.ndarray:
    """Subtle 16-bit/retro grit without destroying transient clarity."""
    if mix <= 0.0:
        return x
    y = x.copy()
    if hold > 1:
        idx = (np.arange(len(y)) // hold) * hold
        y = y[idx]
    levels = 2.0 ** bits
    y = np.round(y * levels) / levels
    return (1.0 - mix) * x + mix * y


def soft_saturate(x: np.ndarray, drive: float = 1.5) -> np.ndarray:
    return np.tanh(x * drive) / np.tanh(drive)


def short_reverb(x: np.ndarray, rng: np.random.Generator, decay: float = 0.14, mix: float = 0.18, lp_cut: float = 5500.0) -> np.ndarray:
    """Short metallic/room reverb via velvet-like sparse decaying IR."""
    ir_len = max(64, int(round(decay * 3.2 * SR)))
    t_ir = np.arange(ir_len, dtype=np.float64) / SR
    ir = rng.standard_normal(ir_len) * np.exp(-t_ir / max(decay, 1e-3))
    # Early reflections for spatial weight
    for ms, amp in [(6.5, 0.65), (13.2, 0.52), (21.8, 0.40), (31.4, 0.30)]:
        idx = int(round(ms * SR / 1000.0))
        if idx < ir_len:
            ir[idx] += amp * (1.0 if rng.random() > 0.5 else -1.0)
    ir = lp_filter(ir, lp_cut, order=2)
    ir[0] = 0.0
    ir /= (np.sqrt(np.sum(ir ** 2)) + 1e-12)
    wet = signal.fftconvolve(x, ir, mode="full")[: len(x)]
    return (1.0 - mix) * x + mix * wet


def place(buf: np.ndarray, seg: np.ndarray, start_s: float, gain: float = 1.0) -> None:
    idx = int(round(start_s * SR))
    if idx >= len(buf) or idx + len(seg) <= 0:
        return
    src_start = max(0, -idx)
    dst_start = max(0, idx)
    length = min(len(seg) - src_start, len(buf) - dst_start)
    if length > 0:
        buf[dst_start : dst_start + length] += seg[src_start : src_start + length] * gain


def sub_drop(t: np.ndarray, f_start: float, f_end: float, decay: float, drive: float = 1.6) -> np.ndarray:
    """Punchy sub-bass drop with slight harmonic warmth."""
    body = sine_sweep(t, f_start, f_end, curve=0.45)
    body2 = 0.22 * sine_sweep(t, f_start * 2.0, f_end * 2.0, curve=0.45)
    env = env_exp(t, 0.0015, decay)
    return soft_saturate((body + body2) * env, drive=drive)


def impact_transient(rng: np.random.Generator, dur: float = 0.035, hp: float = 400.0, lp: float = 9500.0) -> np.ndarray:
    t = time_axis(dur)
    n = rng.standard_normal(len(t))
    click = bp_filter(n, hp, lp, order=2) * np.exp(-t / 0.006)
    punch = sine_sweep(t, 260.0, 55.0, curve=0.35) * np.exp(-t / 0.012)
    return soft_saturate(click * 1.1 + punch * 0.9, drive=1.8)


def sharp_transient(
    rng: np.random.Generator,
    dur: float = 0.018,
    hp: float = 2000.0,
    lp: float = 4800.0,
    decay: float = 0.0035,
    tick_f0: float = 3400.0,
    tick_f1: float = 1600.0,
    tick_mix: float = 0.45,
) -> np.ndarray:
    """First-sample 3-8 ms click/snap/tick (2-5 kHz) with no narrow peak > 5 kHz."""
    t = time_axis(dur)
    n = rng.standard_normal(len(t))
    # Guarantee immediate non-zero impulse on sample 0
    n[0] = 2.2 if n[0] >= 0 else -2.2
    click = bp_filter(n, hp, lp, order=2)
    mx = np.max(np.abs(click)) + 1e-12
    click = (click / mx) * np.exp(-t / max(decay, 1e-4))
    # Cosine-phase fast downward chirp starts at peak on sample 0
    u = np.clip(t / max(dur, 1e-5), 0.0, 1.0)
    freqs = tick_f0 + (tick_f1 - tick_f0) * (u ** 0.35)
    phase = 2.0 * np.pi * np.cumsum(freqs) / SR
    tick = np.cos(phase) * np.exp(-t / max(decay * 0.85, 1e-4))
    out = soft_saturate(click * 1.15 + tick * tick_mix, drive=1.6)
    return out / (np.max(np.abs(out)) + 1e-12)


def finalize(
    x: np.ndarray,
    *,
    fade_out_ms: float = 18.0,
    dc_hp_hz: float = 18.0,
    limiter_drive: float = 1.15,
    peak_target: float = TARGET_PEAK,
) -> np.ndarray:
    """Remove DC, tame stray overs gently, fade tail to exact zero, normalize to -1 dBFS."""
    y = np.asarray(x, dtype=np.float64).copy()
    # Gentle DC-blocking highpass (keeps 28+ Hz sub intact)
    if len(y) > 64 and dc_hp_hz > 0:
        y = hp_filter(y, dc_hp_hz, order=2)
    # Remove residual mean
    y -= np.mean(y)
    # Soft limiting if requested
    if limiter_drive > 1.0:
        peak_pre = np.max(np.abs(y)) + 1e-12
        y = soft_saturate(y / peak_pre, drive=limiter_drive)
    # Tail fade-out to guarantee zero click and silent ending
    fade_n = min(len(y) // 3, max(16, int(round(fade_out_ms * SR / 1000.0))))
    if fade_n > 1:
        ramp = np.linspace(1.0, 0.0, fade_n) ** 1.5
        y[-fade_n:] *= ramp
    y[-1] = 0.0
    # Final DC trim (preserving zero end)
    y -= np.mean(y)
    if fade_n > 1:
        y[-fade_n:] *= np.linspace(1.0, 0.0, fade_n) ** 1.5
    y[-1] = 0.0
    peak = np.max(np.abs(y))
    if peak > 1e-12:
        y = y * (peak_target / peak)
    return np.clip(y, -0.9999, 0.9999)


def write_wav(path: Path, samples: np.ndarray) -> None:
    pcm = np.round(samples * 32767.0).astype(np.int16)
    with wave.open(str(path), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(SR)
        wf.writeframes(pcm.tobytes())


# =============================================================================
# 1. SCORING EFFECTS (punchy transient + clear mid body + phone-speaker ready)
# =============================================================================

def sfx_score_chip() -> np.ndarray:
    rng = make_rng("score-chip")
    t = time_axis(0.19)
    # Crisp poker-chip / relay tick with pitched D5 ping (meat in first 150 ms;
    # tuned to D5 = 587.33 Hz so playbackRate 0.5-2.0 climbs D minor pentatonic cleanly)
    f = NOTES["D5"]
    # 1. Sharp 4 ms ceramic/relay click right on sample 0 (2-4.6 kHz so 2x isn't harsh)
    click = sharp_transient(
        rng, dur=0.018, hp=2100.0, lp=4600.0, decay=0.0042, tick_f0=3300.0, tick_f1=1600.0, tick_mix=0.60
    )
    # 2. Clear D5 pitched body with strong overtones up to 3 kHz
    body = (
        fm_tone(t, f, 2.0, 2.0 * np.exp(-t / 0.016)) * env_exp(t, 0.0002, 0.048) * 0.90
        + np.sin(2.0 * np.pi * (f * 2.0) * t) * env_exp(t, 0.0002, 0.038) * 0.68
        + np.sin(2.0 * np.pi * (f * 3.0) * t) * env_exp(t, 0.0002, 0.026) * 0.54
        + np.sin(2.0 * np.pi * (f * 4.0) * t) * env_exp(t, 0.0002, 0.018) * 0.36
        + np.sin(2.0 * np.pi * NOTES["A5"] * t) * env_exp(t, 0.0003, 0.032) * 0.32
    )
    # 3. Short low thump layer (60-120 Hz) only as subtle tactile weight
    thump = sine_sweep(t, 118.0, 74.0, curve=0.4) * env_exp(t, 0.0005, 0.018) * 0.22
    x = body + thump
    place(x, click, 0.0, 1.75)
    x = soft_saturate(x, drive=1.70)
    x = lp_filter(x, 4900.0, order=3)
    x = short_reverb(x, rng, decay=0.028, mix=0.07, lp_cut=3900.0)
    return finalize(x, fade_out_ms=20.0, limiter_drive=1.30)


def sfx_score_mult() -> np.ndarray:
    rng = make_rng("score-mult")
    t = time_axis(0.26)
    # Harder, metallic multiplier hit — clearly distinct from score-chip
    # 1. Sharp metallic relay snap on sample 0
    snap1 = sharp_transient(
        rng, dur=0.018, hp=2200.0, lp=4900.0, decay=0.0045, tick_f0=3700.0, tick_f1=1850.0, tick_mix=0.60
    )
    # 2. Hard metallic D4/A4/D5 body + inharmonic steel clang overtones (1-3 kHz)
    n1 = (
        fm_tone(t, NOTES["D4"], 2.41, 2.4 * np.exp(-t / 0.024)) * 0.68
        + fm_tone(t, NOTES["A4"], 1.5, 2.0 * np.exp(-t / 0.025)) * 0.62
        + np.sin(2.0 * np.pi * (NOTES["D5"] * 2.41) * t) * env_exp(t, 0.0003, 0.046) * 0.58
        + np.sin(2.0 * np.pi * (NOTES["A5"] * 2.15) * t) * env_exp(t, 0.0003, 0.034) * 0.44
    ) * env_exp(t, 0.0003, 0.068)
    # Tight metallic lock-in fifth (A5 + D6) at 24 ms
    t2 = np.maximum(0.0, t - 0.024)
    mask2 = (t >= 0.024).astype(np.float64)
    n2 = mask2 * (
        fm_tone(t2, NOTES["A5"], 2.0, 1.8 * np.exp(-t2 / 0.024)) * 0.72
        + np.sin(2.0 * np.pi * NOTES["D6"] * t2) * 0.58
        + np.sin(2.0 * np.pi * (NOTES["D6"] * 1.93) * t2) * np.exp(-t2 / 0.030) * 0.46
    ) * env_exp(t2, 0.0003, 0.072)
    snap2 = sharp_transient(
        rng, dur=0.014, hp=2400.0, lp=4900.0, decay=0.0032, tick_f0=3800.0, tick_f1=2100.0, tick_mix=0.45
    )
    # 3. Short low thump layer (60-120 Hz)
    thump = sine_sweep(t, 120.0, 68.0, curve=0.4) * env_exp(t, 0.0005, 0.028) * 0.34
    x = n1 + n2 + thump
    place(x, snap1, 0.0, 1.75)
    place(x, snap2, 0.024, 0.85)
    x = soft_saturate(x, drive=2.05)
    x = lp_filter(x, 5100.0, order=3)
    x = bitcrush_retro(x, bits=11, hold=1, mix=0.14)
    x = short_reverb(x, rng, decay=0.055, mix=0.13, lp_cut=4500.0)
    return finalize(x, fade_out_ms=26.0, limiter_drive=1.40)


def sfx_score_xmult() -> np.ndarray:
    rng = make_rng("score-xmult")
    t = time_axis(0.58)
    buf = np.zeros_like(t)
    # Big "KA-CHUNK": breaker slam + bright metal ring + short tail (<= 650 ms)
    # 1. "KA-" immediate breaker switch latch at t=0
    ka_snap = sharp_transient(
        rng, dur=0.020, hp=2000.0, lp=5000.0, decay=0.0045, tick_f0=3700.0, tick_f1=1600.0, tick_mix=0.55
    )
    ka_t = time_axis(0.055)
    ka_body = (
        bp_filter(rng.standard_normal(len(ka_t)), 600.0, 3200.0, order=2) * np.exp(-ka_t / 0.010) * 0.85
        + sine_sweep(ka_t, 520.0, 220.0, curve=0.4) * env_exp(ka_t, 0.0004, 0.018) * 0.70
    )
    place(buf, ka_snap, 0.0, 1.35)
    place(buf, ka_body, 0.0, 0.85)

    # 2. "-CHUNK" heavy breaker slam at 0.036 s
    st = 0.036
    ct = time_axis(0.54)
    chunk_snap = sharp_transient(
        rng, dur=0.022, hp=1900.0, lp=5000.0, decay=0.0055, tick_f0=3400.0, tick_f1=1300.0, tick_mix=0.50
    )
    # Midrange power body (180-900 Hz + strong harmonics to 3 kHz)
    body = (
        soft_saw(ct, NOTES["D4"], harmonics=8) * 0.75
        + soft_saw(ct, NOTES["A4"], harmonics=7) * 0.65
        + fm_tone(ct, NOTES["D5"], 2.0, 2.4 * np.exp(-ct / 0.045)) * 0.65
    ) * env_exp(ct, 0.0005, 0.14)
    # Bright industrial metal breaker ring (900-3200 Hz)
    ring = (
        np.sin(2.0 * np.pi * 985.0 * ct) * env_exp(ct, 0.0004, 0.19) * 0.55
        + np.sin(2.0 * np.pi * 1568.0 * ct) * env_exp(ct, 0.0004, 0.17) * 0.50
        + np.sin(2.0 * np.pi * 2217.0 * ct) * env_exp(ct, 0.0004, 0.13) * 0.42
        + np.sin(2.0 * np.pi * 2960.0 * ct) * env_exp(ct, 0.0004, 0.09) * 0.30
    )
    slam_noise = bp_filter(rng.standard_normal(len(ct)), 450.0, 3800.0, order=2) * env_exp(ct, 0.0005, 0.048) * 0.90
    # Extra-layer low thump (60-120 Hz), controlled so phone HP keeps >= 45%
    sub = sub_drop(ct, 118.0, 56.0, decay=0.10, drive=1.8) * 0.52
    place(buf, body + ring + slam_noise + sub, st, 1.0)
    place(buf, chunk_snap, st, 1.45)

    buf = soft_saturate(buf, drive=2.2)
    buf = lp_filter(buf, 5100.0, order=3)
    buf = bitcrush_retro(buf, bits=11, hold=2, mix=0.12)
    buf = short_reverb(buf, rng, decay=0.10, mix=0.16, lp_cut=4600.0)
    return finalize(buf, fade_out_ms=45.0, limiter_drive=1.45)


def sfx_score_slam() -> np.ndarray:
    rng = make_rng("score-slam")
    t = time_axis(0.84)
    # Final total landing: heavy impact with noise crack in front + short sub tail (<= 900 ms)
    # 1. Explosive noise crack right on sample 0 (2-5 kHz)
    crack = sharp_transient(
        rng, dur=0.028, hp=1900.0, lp=5000.0, decay=0.0075, tick_f0=3500.0, tick_f1=1300.0, tick_mix=0.50
    )
    blast = bp_filter(rng.standard_normal(len(t)), 500.0, 4700.0, order=2) * env_exp(t, 0.0004, 0.12) * 1.75
    # 2. Heavy mid-range anvil/reactor chord (180-900 Hz + saturated overtones to 3 kHz)
    chord = (
        soft_saw(t, NOTES["D3"], harmonics=10) * 0.50
        + soft_saw(t, NOTES["A3"], harmonics=9) * 0.52
        + fm_tone(t, NOTES["D4"], 2.0, 3.2 * np.exp(-t / 0.065)) * 0.80
        + fm_tone(t, NOTES["A4"], 1.5, 2.5 * np.exp(-t / 0.075)) * 0.78
        + fm_tone(t, NOTES["D5"], 2.0, 2.0 * np.exp(-t / 0.075)) * 0.68
    ) * env_exp(t, 0.0005, 0.22)
    # Metallic impact clang partials (1-3 kHz) so phone speakers feel the full weight
    clang = (
        np.sin(2.0 * np.pi * 1174.66 * t) * env_exp(t, 0.0004, 0.19) * 0.58
        + np.sin(2.0 * np.pi * 1760.0 * t) * env_exp(t, 0.0004, 0.15) * 0.52
        + np.sin(2.0 * np.pi * 2489.0 * t) * env_exp(t, 0.0004, 0.11) * 0.40
    )
    # 3. Short sub tail (60-120 Hz -> 42 Hz) as heavy foundation without swallowing mids
    sub = sub_drop(t, 108.0, 42.0, decay=0.17, drive=1.9) * 0.56
    x = blast + chord + clang + sub
    place(x, crack, 0.0, 2.15)
    x = soft_saturate(x, drive=2.35)
    x = lp_filter(x, 5100.0, order=3)
    x = bitcrush_retro(x, bits=11, hold=2, mix=0.12)
    x = short_reverb(x, rng, decay=0.18, mix=0.20, lp_cut=4700.0)
    return finalize(x, fade_out_ms=65.0, limiter_drive=1.60)


def sfx_score_roll() -> np.ndarray:
    rng = make_rng("score-roll")
    t = time_axis(0.065)
    # Quick mechanical counter ratchet (65 ms), clearer ticks
    tick1 = sharp_transient(
        rng, dur=0.012, hp=2200.0, lp=4900.0, decay=0.0026, tick_f0=3800.0, tick_f1=1900.0, tick_mix=0.55
    )
    # Clear pitched ratchet body (D5/A5 + crisp 2nd/3rd harmonics in 1-3 kHz)
    body = (
        sine_sweep(t, NOTES["A5"] * 1.08, NOTES["D5"], curve=0.35) * 0.70
        + np.sin(2.0 * np.pi * NOTES["D6"] * t) * 0.55 * np.exp(-t / 0.008)
        + np.sin(2.0 * np.pi * NOTES["A6"] * t) * 0.38 * np.exp(-t / 0.006)
    ) * env_exp(t, 0.0002, 0.011)
    # Subtle low mechanical body thump
    thump = sine_sweep(t, 120.0, 78.0, curve=0.4) * env_exp(t, 0.0003, 0.007) * 0.16
    # Secondary ratchet pawl catch at 18 ms for unmistakable counter ratchet feel
    tick2 = sharp_transient(
        rng, dur=0.010, hp=2100.0, lp=4800.0, decay=0.0022, tick_f0=3500.0, tick_f1=1700.0, tick_mix=0.45
    )
    x = body + thump
    place(x, tick1, 0.0, 1.35)
    place(x, tick2, 0.018, 0.42)
    x = soft_saturate(x, drive=1.65)
    x = lp_filter(x, 5000.0, order=3)
    return finalize(x, fade_out_ms=10.0, limiter_drive=1.25)


def sfx_pattern() -> np.ndarray:
    rng = make_rng("pattern")
    t = time_axis(0.38)
    buf = np.zeros_like(t)
    # Quick rising D minor pentatonic triad (D4 -> F4 -> A4 -> D5)
    for i, note in enumerate(["D4", "F4", "A4", "D5"]):
        seg_t = time_axis(0.22)
        seg = (
            fm_tone(seg_t, NOTES[note], 2.0, 1.3 * np.exp(-seg_t / 0.025))
            + 0.3 * np.sin(2 * np.pi * NOTES[note] * 2.0 * seg_t)
        ) * env_exp(seg_t, 0.001, 0.065)
        place(buf, seg, i * 0.036, 0.65 + i * 0.08)
    buf = short_reverb(buf, rng, decay=0.09, mix=0.2, lp_cut=5500)
    return finalize(buf, fade_out_ms=30.0, limiter_drive=1.15)


def sfx_hover() -> np.ndarray:
    rng = make_rng("hover")
    t = time_axis(0.028)
    # Barely-there soft tactile brush
    n = bp_filter(rng.standard_normal(len(t)), 1800, 5200) * np.exp(-t / 0.004)
    pop = np.sin(2 * np.pi * NOTES["A4"] * t) * np.exp(-t / 0.005) * 0.4
    x = n * 0.6 + pop
    return finalize(x, fade_out_ms=6.0, limiter_drive=1.05)


# =============================================================================
# 2. CARDS & SHOP EFFECTS
# =============================================================================

def sfx_card_select() -> np.ndarray:
    rng = make_rng("card-select")
    t = time_axis(0.062)
    # Tiny dry tick (<= 80 ms), crisp and noticeably softer/lighter than the big hits
    tick = sharp_transient(
        rng, dur=0.010, hp=2200.0, lp=4700.0, decay=0.0022, tick_f0=3400.0, tick_f1=1800.0, tick_mix=0.35
    )
    body = (
        sine_sweep(t, 520.0, 260.0, curve=0.4) * env_exp(t, 0.0002, 0.0065) * 0.48
        + np.sin(2.0 * np.pi * 1380.0 * t) * env_exp(t, 0.0002, 0.0040) * 0.28
    )
    x = body
    place(x, tick, 0.0, 1.0)
    x = lp_filter(x, 5000.0, order=3)
    return finalize(x, fade_out_ms=10.0, limiter_drive=1.06)


def sfx_card_play() -> np.ndarray:
    rng = make_rng("card-play")
    t = time_axis(0.21)
    buf = np.zeros_like(t)
    # Card snapping hard on a felt table: immediate paper slap + resonant table thock (<= 250 ms)
    slap = sharp_transient(
        rng, dur=0.020, hp=1900.0, lp=4900.0, decay=0.0052, tick_f0=3600.0, tick_f1=1500.0, tick_mix=0.50
    )
    # Crisp paper slap body (900-4200 Hz)
    paper = bp_filter(rng.standard_normal(len(t)), 900.0, 4200.0, order=2) * env_exp(t, 0.0003, 0.018) * 1.30
    # Felt table woody thock (220-850 Hz + overtone)
    thock = (
        sine_sweep(t, 440.0, 200.0, curve=0.38) * env_exp(t, 0.0004, 0.025) * 0.80
        + np.sin(2.0 * np.pi * 640.0 * t) * env_exp(t, 0.0004, 0.018) * 0.46
        + np.sin(2.0 * np.pi * 1240.0 * t) * env_exp(t, 0.0004, 0.014) * 0.38
    )
    # Short low thump layer (60-120 Hz), modest so phone HP keeps >= 60%
    thump = sine_sweep(t, 115.0, 68.0, curve=0.4) * env_exp(t, 0.0005, 0.020) * 0.30
    buf = paper + thock + thump
    place(buf, slap, 0.0, 1.75)
    # Subtle secondary paper edge settle at 28 ms
    settle_t = time_axis(0.045)
    settle = bp_filter(rng.standard_normal(len(settle_t)), 1200.0, 4400.0, order=2) * np.exp(-settle_t / 0.008)
    place(buf, settle, 0.028, 0.35)
    buf = soft_saturate(buf, drive=1.80)
    buf = lp_filter(buf, 5000.0, order=3)
    buf = short_reverb(buf, rng, decay=0.035, mix=0.08, lp_cut=4200.0)
    return finalize(buf, fade_out_ms=22.0, limiter_drive=1.32)


def sfx_card_draw() -> np.ndarray:
    rng = make_rng("card-draw")
    t = time_axis(0.36)
    # Crisp friction slide out of deck + light flick at end
    n = rng.standard_normal(len(t))
    slide = dynamic_lp(hp_filter(n, 700), 1800, 5800, curve=0.7) * env_ar(t, 0.004, 0.04, 0.16)
    # Subtle micro-grain texture of paper sliding
    grain = (0.75 + 0.25 * np.sin(2 * np.pi * 65.0 * t))
    x = slide * grain * 0.85
    # Crisp tip snap at start and 0.11 s
    tip_t = time_axis(0.03)
    tip = bp_filter(rng.standard_normal(len(tip_t)), 1600, 7000) * np.exp(-tip_t / 0.005)
    place(x, tip, 0.0, 0.75)
    place(x, tip, 0.11, 0.55)
    x = short_reverb(x, rng, decay=0.045, mix=0.1, lp_cut=5000)
    return finalize(x, fade_out_ms=25.0, limiter_drive=1.15)


def sfx_deck_setup() -> np.ndarray:
    rng = make_rng("deck-setup")
    t = time_axis(0.86)
    buf = np.zeros_like(t)
    # Classic riffle shuffle: 18 rapid accelerating cardstock snaps + bridge thud
    n_cards = 18
    for i in range(n_cards):
        pos = 0.0 + (i ** 1.08) * 0.024
        seg_t = time_axis(0.045)
        fc = 1400 + rng.uniform(-250, 450)
        card = (
            bp_filter(rng.standard_normal(len(seg_t)), fc * 0.6, fc * 2.8) * np.exp(-seg_t / 0.005) * 0.8
            + sine_sweep(seg_t, 340 + rng.uniform(-40, 50), 120, curve=0.4) * np.exp(-seg_t / 0.009) * 0.55
        )
        amp = 0.55 + 0.45 * np.sin(np.pi * i / n_cards)
        place(buf, card, pos, amp)
    # Final deck square-up thud at 0.56 s
    thud_t = time_axis(0.22)
    thud = (
        sine_sweep(thud_t, 165.0, 58.0, curve=0.35) * env_exp(thud_t, 0.001, 0.045) * 0.9
        + bp_filter(rng.standard_normal(len(thud_t)), 400, 3200) * np.exp(-thud_t / 0.015) * 0.5
    )
    place(buf, thud, 0.56, 0.95)
    buf = short_reverb(buf, rng, decay=0.075, mix=0.15, lp_cut=4600)
    return finalize(buf, fade_out_ms=35.0, limiter_drive=1.25)


def sfx_buy() -> np.ndarray:
    rng = make_rng("buy")
    t = time_axis(0.44)
    buf = np.zeros_like(t)
    # Mechanical register clink + two bright metallic coin rings (A5 -> D6)
    clink_t = time_axis(0.06)
    clink = (
        bp_filter(rng.standard_normal(len(clink_t)), 2000, 7500) * np.exp(-clink_t / 0.005) * 0.75
        + sine_sweep(clink_t, 420, 180, curve=0.4) * np.exp(-clink_t / 0.012) * 0.5
    )
    place(buf, clink, 0.0, 0.85)
    for idx, (st, freq) in enumerate([(0.008, NOTES["A5"]), (0.075, NOTES["D6"])]):
        ct = time_axis(0.34)
        coin = (
            np.sin(2 * np.pi * freq * ct) * 0.65
            + np.sin(2 * np.pi * freq * 2.41 * ct) * 0.25 * np.exp(-ct / 0.04)
            + np.sin(2 * np.pi * freq * 3.87 * ct) * 0.14 * np.exp(-ct / 0.025)
        ) * env_exp(ct, 0.0008, 0.095 + idx * 0.03)
        place(buf, coin, st, 0.75 + idx * 0.15)
    buf = short_reverb(buf, rng, decay=0.10, mix=0.18, lp_cut=7500)
    return finalize(buf, fade_out_ms=35.0, limiter_drive=1.15)


def sfx_catalyst() -> np.ndarray:
    rng = make_rng("uno")
    t = time_axis(0.68)
    # Catalyst armed: immediate ignition click + rising FM energy charge + D5/A5 lock chime
    click = impact_transient(rng, 0.03, 900, 7000)
    charge = (
        fm_tone(t, NOTES["D3"] * (2.0 ** (1.5 * (t / 0.68) ** 1.1)), 2.0, 2.5 * (t / 0.68))
        * env_ar(t, 0.004, 0.34, 0.26)
    )
    whir = bp_filter(pink_noise(rng, len(t)), 800, 4800) * env_ar(t, 0.01, 0.30, 0.22) * 0.3
    buf = charge * 0.72 + whir
    place(buf, click, 0.0, 0.75)
    # Lock-in chime at 0.36 s
    lt = time_axis(0.30)
    lock = (
        fm_tone(lt, NOTES["D5"], 2.0, 1.5 * np.exp(-lt / 0.03)) * 0.7
        + np.sin(2 * np.pi * NOTES["A5"] * lt) * 0.55
    ) * env_exp(lt, 0.001, 0.09)
    place(buf, lock, 0.35, 0.9)
    buf = bitcrush_retro(buf, bits=11, hold=2, mix=0.15)
    buf = short_reverb(buf, rng, decay=0.12, mix=0.2, lp_cut=6200)
    return finalize(buf, fade_out_ms=40.0, limiter_drive=1.25)


def sfx_pack_open() -> np.ndarray:
    rng = make_rng("pack-open")
    t = time_axis(0.66)
    # Metallic foil tear: sharp initial puncture + jagged crinkly rip + pressurized puff
    puncture = impact_transient(rng, 0.035, 1200, 9500)
    raw = rng.standard_normal(len(t))
    # Crinkle AM modulation (irregular foil snap bursts)
    mod = 0.45 + 0.55 * np.abs(lp_filter(rng.standard_normal(len(t)), 42.0, order=2))
    mod /= (np.max(mod) + 1e-12)
    rip_hi = bp_filter(raw, 2800, 11500, order=3) * mod * env_ar(t, 0.003, 0.28, 0.26)
    rip_mid = bp_filter(raw, 900, 3200, order=2) * mod * env_ar(t, 0.005, 0.22, 0.24) * 0.6
    # Metallic foil resonances
    ring = (
        resonant_bp(raw, 4200, 12.0) * 0.35
        + resonant_bp(raw, 6700, 14.0) * 0.28
    ) * mod * env_ar(t, 0.003, 0.25, 0.25)
    puff = lp_filter(pink_noise(rng, len(t)), 1400) * np.exp(-np.maximum(0, t - 0.28) / 0.09) * (t >= 0.28) * 0.55
    buf = rip_hi * 0.85 + rip_mid + ring + puff
    place(buf, puncture, 0.0, 0.95)
    buf = short_reverb(buf, rng, decay=0.08, mix=0.14, lp_cut=8500)
    return finalize(buf, fade_out_ms=40.0, limiter_drive=1.25)


def sfx_pack_reveal() -> np.ndarray:
    rng = make_rng("pack-reveal")
    t = time_axis(0.58)
    buf = np.zeros_like(t)
    # Radiant D minor pentatonic shimmer arpeggio + soft sub bloom
    sub = sub_drop(t, 110.0, NOTES["D2"], decay=0.18, drive=1.3) * 0.55
    buf += sub
    notes = ["D4", "F4", "A4", "C5", "D5", "A5"]
    for i, n in enumerate(notes):
        st = i * 0.042
        nt = time_axis(0.38)
        tone = (
            fm_tone(nt, NOTES[n], 2.0, 1.4 * np.exp(-nt / 0.03))
            + 0.35 * np.sin(2 * np.pi * NOTES[n] * 2.0 * nt)
        ) * env_exp(nt, 0.0015, 0.12)
        place(buf, tone, st, 0.45 + i * 0.06)
    shimmer = hp_filter(pink_noise(rng, len(t)), 5000) * env_ar(t, 0.02, 0.15, 0.32) * 0.16
    buf += shimmer
    buf = short_reverb(buf, rng, decay=0.18, mix=0.26, lp_cut=7500)
    return finalize(buf, fade_out_ms=45.0, limiter_drive=1.2)


# =============================================================================
# 3. MOMENTS (round clear, tag gain, boss intro, last hand, win, lose, critical)
# =============================================================================

def sfx_round_clear() -> np.ndarray:
    rng = make_rng("round-clear")
    t = time_axis(1.65)
    buf = np.zeros_like(t)
    # Triumphant 5-note D minor pentatonic climb resolving on wide D5+A5 chord
    seq = [
        (0.00, "D4", 0.25, 0.70),
        (0.11, "F4", 0.25, 0.72),
        (0.22, "A4", 0.28, 0.78),
        (0.34, "C5", 0.30, 0.82),
        (0.46, "D5", 1.10, 0.95),
    ]
    for st, note, dur, amp in seq:
        nt = time_axis(dur)
        lead = (
            soft_saw(nt, NOTES[note], harmonics=6) * 0.5
            + fm_tone(nt, NOTES[note], 2.0, 1.5 * np.exp(-nt / 0.04)) * 0.6
        ) * env_exp(nt, 0.002, dur * 0.42)
        place(buf, lead, st, amp)
    # Big resolve chord + warm bass at 0.46 s
    ct = time_axis(1.15)
    chord = (
        soft_saw(ct, NOTES["D3"], harmonics=5) * 0.55
        + soft_saw(ct, NOTES["A3"], harmonics=5) * 0.42
        + fm_tone(ct, NOTES["A5"], 2.0, 1.0 * np.exp(-ct / 0.06)) * 0.35
        + sub_drop(ct, 110.0, NOTES["D2"], decay=0.45, drive=1.4) * 0.7
    ) * env_exp(ct, 0.004, 0.48)
    place(buf, chord, 0.46, 0.85)
    place(buf, impact_transient(rng, 0.035, 800, 6500), 0.0, 0.55)
    buf = bitcrush_retro(buf, bits=12, hold=1, mix=0.10)
    buf = short_reverb(buf, rng, decay=0.28, mix=0.26, lp_cut=6000)
    return finalize(buf, fade_out_ms=80.0, limiter_drive=1.25)


def sfx_tag_gain() -> np.ndarray:
    rng = make_rng("tag-gain")
    t = time_axis(0.76)
    buf = np.zeros_like(t)
    # Mechanical stamp lock + bright upward D4 -> A4 -> D5 chime
    stamp_sub = sub_drop(time_axis(0.14), 170.0, 62.0, decay=0.04, drive=1.5) * 0.8
    place(buf, stamp_sub, 0.0, 0.9)
    place(buf, impact_transient(rng, 0.03, 700, 6500), 0.0, 0.63)
    for i, note in enumerate(["D4", "A4", "D5"]):
        nt = time_axis(0.50)
        tone = fm_tone(nt, NOTES[note], 2.0, 1.8 * np.exp(-nt / 0.03)) * env_exp(nt, 0.001, 0.16)
        place(buf, tone, 0.02 + i * 0.055, 0.65 + i * 0.1)
    buf = short_reverb(buf, rng, decay=0.18, mix=0.24, lp_cut=6200)
    return finalize(buf, fade_out_ms=50.0, limiter_drive=1.2)


def sfx_boss_intro() -> np.ndarray:
    rng = make_rng("boss-intro")
    t = time_axis(2.05)
    buf = np.zeros_like(t)
    # Ominous reactor klaxon + deep sub horn + industrial steam/rumble
    sub = sub_drop(t, 78.0, 34.0, decay=0.85, drive=1.8) * 0.68
    # Heavy metallic impact at t=0
    place(buf, impact_transient(rng, 0.05, 300, 7500), 0.0, 1.05)
    buf += sub
    # Two pulsing ominous reactor alarm blasts (D3/A3/F4 klaxon)
    for st in [0.02, 0.68]:
        kt = time_axis(0.62)
        f_sweep = NOTES["D3"] * (1.0 + 0.06 * np.sin(2 * np.pi * 4.5 * kt))
        klaxon = (
            soft_saw(kt, f_sweep, harmonics=10) * 0.60
            + soft_saw(kt, f_sweep * 2.0, harmonics=8) * 0.55
            + fm_tone(kt, NOTES["F4"], 1.414, 2.4) * 0.45
        )
        klaxon = lp_filter(soft_saturate(klaxon, drive=2.2), 3200) * env_ar(kt, 0.015, 0.34, 0.22)
        place(buf, klaxon, st, 1.15)
    # Third sustained warning drone fading into dread
    dt = time_axis(0.75)
    drone = (
        soft_saw(dt, NOTES["D2"], harmonics=10) * 0.55
        + fm_tone(dt, NOTES["D3"], 1.5, 2.6 * np.exp(-dt / 0.4)) * 0.55
        + soft_saw(dt, NOTES["A3"], harmonics=6) * 0.40
    ) * env_ar(dt, 0.02, 0.25, 0.45)
    place(buf, lp_filter(drone, 2400), 1.25, 0.90)
    # Low reactor vent noise
    rumble = bp_filter(pink_noise(rng, len(t)), 120, 900) * env_ar(t, 0.01, 1.2, 0.7) * 0.38
    buf += rumble
    buf = bitcrush_retro(buf, bits=10, hold=2, mix=0.18)
    buf = short_reverb(buf, rng, decay=0.35, mix=0.28, lp_cut=4200)
    return finalize(buf, fade_out_ms=90.0, limiter_drive=1.45)


def sfx_last_hand() -> np.ndarray:
    rng = make_rng("last-hand")
    t = time_axis(0.58)
    buf = np.zeros_like(t)
    # Tense double-heartbeat (lub-dub) + low ominous reactor pulse
    for st, f0, f1, amp in [(0.0, 115.0, 42.0, 1.0), (0.19, 132.0, 46.0, 0.85)]:
        bt = time_axis(0.24)
        beat = sub_drop(bt, f0, f1, decay=0.065, drive=1.9) * 0.85
        chest = sine_sweep(bt, f0 * 1.8, f1 * 1.9, curve=0.4) * env_exp(bt, 0.001, 0.04) * 0.55
        thump = bp_filter(pink_noise(rng, len(bt)), 120, 750) * np.exp(-bt / 0.02) * 0.50
        place(buf, beat + chest + thump, st, amp)
    # Tense high metallic warning shimmer
    tension = fm_tone(t, NOTES["D4"], 2.0, 1.1) * env_ar(t, 0.01, 0.25, 0.28) * 0.38
    buf += tension
    buf = short_reverb(buf, rng, decay=0.14, mix=0.18, lp_cut=3200)
    return finalize(buf, fade_out_ms=45.0, limiter_drive=1.35)


def sfx_win() -> np.ndarray:
    rng = make_rng("win")
    t = time_axis(2.45)
    buf = np.zeros_like(t)
    # Heroic D minor pentatonic victory fanfare: D4-F4-A4-G4-A4-C5-D5 (big brassy synth + shimmer)
    melody = [
        (0.00, "D4", 0.22, 0.85),
        (0.14, "F4", 0.22, 0.88),
        (0.28, "A4", 0.28, 0.94),
        (0.46, "G4", 0.18, 0.85),
        (0.60, "A4", 0.26, 0.96),
        (0.80, "C5", 0.30, 1.00),
        (1.02, "D5", 1.35, 1.15),
    ]
    for st, note, dur, amp in melody:
        nt = time_axis(dur)
        voice = (
            soft_saw(nt, NOTES[note], harmonics=9) * 0.55
            + soft_saw(nt, NOTES[note] * 1.004, harmonics=9) * 0.38
            + fm_tone(nt, NOTES[note] * 2.0, 2.0, 1.3 * np.exp(-nt / 0.06)) * 0.38
        ) * env_ar(nt, 0.004, dur * 0.35, dur * 0.60)
        place(buf, lp_filter(voice, 6500), st, amp)
    # Bass progression: D2 -> C2 -> G2 -> D2 (balanced so melody shines)
    for st, note, dur in [(0.00, "D2", 0.45), (0.46, "C2", 0.32), (0.80, "G2", 0.22), (1.02, "D2", 1.35)]:
        bt = time_axis(dur)
        bass = (soft_saw(bt, NOTES[note], harmonics=5) * 0.55 + np.sin(2 * np.pi * NOTES[note] * bt) * 0.45)
        bass *= env_ar(bt, 0.005, dur * 0.4, dur * 0.55)
        place(buf, lp_filter(bass, 650), st, 0.42)
    # Final triumphant chord + sparkle burst at 1.02 s
    ft = time_axis(1.38)
    chord = (
        soft_saw(ft, NOTES["D4"], harmonics=7) * 0.50
        + soft_saw(ft, NOTES["A4"], harmonics=7) * 0.52
        + fm_tone(ft, NOTES["D6"], 2.0, 1.0 * np.exp(-ft / 0.08)) * 0.40
        + sub_drop(ft, 110.0, NOTES["D2"], decay=0.45, drive=1.3) * 0.38
    ) * env_exp(ft, 0.006, 0.65)
    place(buf, chord, 1.02, 0.95)
    place(buf, impact_transient(rng, 0.04, 800, 8000), 0.0, 0.55)
    place(buf, impact_transient(rng, 0.045, 700, 8500), 1.02, 0.75)
    buf = bitcrush_retro(buf, bits=12, hold=1, mix=0.10)
    buf = short_reverb(buf, rng, decay=0.36, mix=0.28, lp_cut=7200)
    return finalize(buf, fade_out_ms=110.0, limiter_drive=1.25)


def sfx_lose() -> np.ndarray:
    rng = make_rng("lose")
    t = time_axis(1.95)
    # Reactor power-down: falling turbine pitch + descending D4->C4->A3->D3 groan + sputtering relays
    trip = impact_transient(rng, 0.04, 400, 5000)
    turbine = (
        soft_saw(t, NOTES["D4"] * np.exp(-t * 1.15) + 32.0, harmonics=7) * 0.55
        + fm_tone(t, NOTES["A3"] * np.exp(-t * 1.05) + 28.0, 1.5, 2.2 * np.exp(-t / 0.8)) * 0.5
    ) * env_ar(t, 0.004, 0.75, 1.12)
    turbine = dynamic_lp(turbine, 3400, 180, curve=0.8)
    sub = sub_drop(t, 82.0, 26.0, decay=0.85, drive=1.7) * 0.85
    # Sputtering electrical relays along the wind-down
    buf = turbine + sub
    place(buf, trip, 0.0, 0.85)
    for st in [0.22, 0.48, 0.82, 1.18]:
        rt = time_axis(0.05)
        relay = bp_filter(rng.standard_normal(len(rt)), 900, 4500) * np.exp(-rt / 0.008) * 0.5
        place(buf, relay, st, 0.55 * (1.0 - st / 2.0))
    buf = bitcrush_retro(buf, bits=10, hold=2, mix=0.22)
    buf = short_reverb(buf, rng, decay=0.28, mix=0.24, lp_cut=2800)
    return finalize(buf, fade_out_ms=100.0, limiter_drive=1.35)


def sfx_critical_sign() -> np.ndarray:
    rng = make_rng("critical-sign")
    t = time_axis(0.82)
    buf = np.zeros_like(t)
    # Geiger counter rapid clicks + tense alarm shimmer (D5/A5/C6)
    click_times = [0.0, 0.025, 0.055, 0.08, 0.115, 0.145, 0.18, 0.225, 0.27, 0.33, 0.40, 0.49, 0.58]
    for i, ct in enumerate(click_times):
        gt = time_axis(0.018)
        geiger = bp_filter(rng.standard_normal(len(gt)), 2200, 9500) * np.exp(-gt / 0.0022)
        place(buf, geiger, ct, 0.75 * (1.0 - i * 0.035))
    # Tense shimmering harmonic swell
    shimmer = (
        fm_tone(t, NOTES["D5"], 2.0, 1.4 * np.sin(2 * np.pi * 9.0 * t)) * 0.45
        + np.sin(2 * np.pi * NOTES["A5"] * t) * (0.5 + 0.5 * np.sin(2 * np.pi * 12.0 * t)) * 0.35
        + np.sin(2 * np.pi * NOTES["C6"] * t) * 0.22
    ) * env_ar(t, 0.008, 0.35, 0.42)
    buf += shimmer * 0.75
    buf = short_reverb(buf, rng, decay=0.16, mix=0.22, lp_cut=7500)
    return finalize(buf, fade_out_ms=50.0, limiter_drive=1.2)


# =============================================================================
# 4. ELEMENT & CORE THEMES (12 distinct materials, 0.2–0.8 s)
# =============================================================================

def sfx_fx_fire() -> np.ndarray:
    rng = make_rng("fx-fire")
    t = time_axis(0.50)
    # Ignition whoosh + warm mid-range flame roar + crackling embers
    roar = dynamic_lp(bp_filter(pink_noise(rng, len(t)), 180, 4200), 3600, 520, curve=0.55) * env_ar(t, 0.003, 0.11, 0.35)
    sub = sub_drop(t, 125.0, 48.0, decay=0.11, drive=1.5) * 0.38
    # Crackle impulses
    crackle = np.zeros_like(t)
    for st in rng.uniform(0.01, 0.40, size=18):
        ct = time_axis(0.016)
        c = bp_filter(rng.standard_normal(len(ct)), 2200, 8800) * np.exp(-ct / 0.0028)
        place(crackle, c, float(st), float(rng.uniform(0.4, 0.95)))
    x = roar * 1.15 + sub + crackle * 0.72
    x = short_reverb(x, rng, decay=0.09, mix=0.14, lp_cut=4800)
    return finalize(x, fade_out_ms=40.0, limiter_drive=1.3)


def sfx_fx_volt() -> np.ndarray:
    rng = make_rng("fx-volt")
    t = time_axis(0.38)
    # Sharp electric arc snap + buzzing high-voltage saw/FM zap
    snap = impact_transient(rng, 0.025, 1600, 11000)
    zap_f = 1800.0 * np.exp(-t / 0.09) + 140.0 + 320.0 * np.sin(2 * np.pi * 62.0 * t)
    arc = soft_saturate(fm_tone(t, zap_f, 3.1, 4.0) * env_exp(t, 0.0008, 0.11), drive=2.4)
    crackle = hp_filter(rng.standard_normal(len(t)), 3500) * (rng.random(len(t)) > 0.72) * env_exp(t, 0.001, 0.14)
    buf = arc * 0.72 + crackle * 0.55
    place(buf, snap, 0.0, 0.95)
    buf = bitcrush_retro(buf, bits=9, hold=2, mix=0.28)
    buf = short_reverb(buf, rng, decay=0.07, mix=0.12, lp_cut=8500)
    return finalize(buf, fade_out_ms=30.0, limiter_drive=1.35)


def sfx_fx_venom() -> np.ndarray:
    rng = make_rng("fx-venom")
    t = time_axis(0.52)
    buf = np.zeros_like(t)
    # Acidic hiss + wet upward-chirping bubbles
    hiss = bp_filter(rng.standard_normal(len(t)), 2400, 9200) * env_ar(t, 0.004, 0.14, 0.32) * 0.62
    squelch = resonant_bp(pink_noise(rng, len(t)), 680, 5.0) * env_exp(t, 0.002, 0.15) * 0.6
    buf += hiss + squelch
    # 7 distinct liquid bubble pops (rapid upward sine chirps)
    for i, st in enumerate([0.005, 0.048, 0.095, 0.15, 0.21, 0.28, 0.35]):
        bt = time_axis(0.06)
        f0 = 260.0 + rng.uniform(0, 260.0)
        bub = sine_sweep(bt, f0, f0 * 2.4, curve=0.5) * env_exp(bt, 0.002, 0.018)
        place(buf, bub, st, 0.72 * (1.0 - i * 0.07))
    buf = short_reverb(buf, rng, decay=0.10, mix=0.16, lp_cut=6000)
    return finalize(buf, fade_out_ms=40.0, limiter_drive=1.2)


def sfx_fx_frost() -> np.ndarray:
    rng = make_rng("fx-frost")
    t = time_axis(0.56)
    buf = np.zeros_like(t)
    # Brittle crystalline ice chime + frosty high-frequency crackle
    # Inharmonic glassy partials anchored around D6 / A6
    for ratio, amp, dec in [(1.0, 0.65, 0.18), (1.5, 0.45, 0.15), (2.32, 0.35, 0.11), (3.41, 0.22, 0.08)]:
        buf += np.sin(2 * np.pi * NOTES["D6"] * ratio * t) * env_exp(t, 0.0008, dec) * amp
    # Crisp freezing crackles
    for st in [0.0, 0.022, 0.052, 0.095, 0.15, 0.22]:
        ct = time_axis(0.025)
        cr = bp_filter(rng.standard_normal(len(ct)), 4500, 12500) * np.exp(-ct / 0.004)
        place(buf, cr, st, 0.55)
    buf = short_reverb(buf, rng, decay=0.18, mix=0.25, lp_cut=10000)
    return finalize(buf, fade_out_ms=45.0, limiter_drive=1.15)


def sfx_fx_gold() -> np.ndarray:
    rng = make_rng("fx-gold")
    t = time_axis(0.54)
    buf = np.zeros_like(t)
    # Heavy metallic coin/ingot ring with warm golden overtones (A5, D6, F6)
    cl_t = time_axis(0.03)
    clink = bp_filter(rng.standard_normal(len(cl_t)), 2200, 8500) * np.exp(-cl_t / 0.0035)
    place(buf, clink, 0.0, 0.75)
    for st, base in [(0.0, NOTES["A5"]), (0.048, NOTES["D6"])]:
        gt = time_axis(0.46)
        ring = (
            np.sin(2 * np.pi * base * gt) * 0.7
            + np.sin(2 * np.pi * base * 1.5 * gt) * 0.32 * np.exp(-gt / 0.12)
            + np.sin(2 * np.pi * base * 2.76 * gt) * 0.22 * np.exp(-gt / 0.05)
        ) * env_exp(gt, 0.0008, 0.16)
        place(buf, ring, st, 0.75)
    buf = short_reverb(buf, rng, decay=0.16, mix=0.22, lp_cut=8500)
    return finalize(buf, fade_out_ms=45.0, limiter_drive=1.15)


def sfx_fx_void() -> np.ndarray:
    rng = make_rng("fx-void")
    t = time_axis(0.70)
    # Eerie dark sub-swell + detuned phase-warped FM mid-drone + hollow ghostly resonance
    sub = sub_drop(t, 88.0, 34.0, decay=0.32, drive=1.6) * 0.55
    wobble = 1.0 + 0.14 * np.sin(2 * np.pi * 6.5 * t)
    dark = (
        fm_tone(t, NOTES["D4"] * wobble, 0.5, 3.2 * env_ar(t, 0.01, 0.22, 0.42)) * 0.72
        + fm_tone(t, NOTES["A3"] * 0.99, 1.414, 2.4 * np.exp(-t / 0.30)) * 0.58
    ) * env_ar(t, 0.004, 0.22, 0.44)
    whoosh = resonant_bp(pink_noise(rng, len(t)), 540, 3.5) * env_ar(t, 0.01, 0.25, 0.40) * 0.65
    x = sub + lp_filter(dark, 2600) + whoosh
    x = short_reverb(x, rng, decay=0.26, mix=0.32, lp_cut=3200)
    return finalize(x, fade_out_ms=60.0, limiter_drive=1.3)


def sfx_fx_prism() -> np.ndarray:
    rng = make_rng("fx-prism")
    t = time_axis(0.66)
    buf = np.zeros_like(t)
    # Refracting crystalline rainbow arpeggio across D minor pentatonic
    for i, note in enumerate(["D5", "F5", "G5", "A5", "C6", "D6"]):
        nt = time_axis(0.36)
        tone = (
            np.sin(2 * np.pi * NOTES[note] * nt) * 0.7
            + np.sin(2 * np.pi * NOTES[note] * 2.0 * nt) * 0.25
        ) * env_exp(nt, 0.001, 0.12)
        place(buf, tone, i * 0.035, 0.55 + i * 0.05)
    air = hp_filter(pink_noise(rng, len(t)), 6000) * env_ar(t, 0.01, 0.20, 0.35) * 0.15
    buf += air
    buf = short_reverb(buf, rng, decay=0.22, mix=0.28, lp_cut=9500)
    return finalize(buf, fade_out_ms=55.0, limiter_drive=1.15)


def sfx_fx_circuit() -> np.ndarray:
    rng = make_rng("fx-circuit")
    t = time_axis(0.30)
    buf = np.zeros_like(t)
    # Crisp 16-bit data-bus chirp + relay click
    steps = ["D5", "A5", "G5", "D6"]
    for i, note in enumerate(steps):
        st = time_axis(0.055)
        sq = soft_square(st, NOTES[note], harmonics=5) * env_exp(st, 0.0005, 0.022)
        place(buf, sq, i * 0.036, 0.72)
    rl_t = time_axis(0.02)
    relay = bp_filter(rng.standard_normal(len(rl_t)), 1800, 7000) * np.exp(-rl_t / 0.0025)
    place(buf, relay, 0.0, 0.8)
    buf = bitcrush_retro(buf, bits=8, hold=3, mix=0.35)
    buf = short_reverb(buf, rng, decay=0.05, mix=0.10, lp_cut=5500)
    return finalize(buf, fade_out_ms=22.0, limiter_drive=1.2)


def sfx_fx_blade() -> np.ndarray:
    rng = make_rng("fx-blade")
    t = time_axis(0.42)
    # Steel slash: fast air-cut whoosh + sweeping high metallic zing
    air = dynamic_lp(hp_filter(rng.standard_normal(len(t)), 900), 9000, 1400, curve=0.5) * env_exp(t, 0.001, 0.075)
    ring_f = 2800.0 + 1600.0 * np.exp(-t / 0.04)
    steel = (
        fm_tone(t, ring_f, 1.414, 1.6 * np.exp(-t / 0.06)) * 0.55
        + np.sin(2 * np.pi * 4350.0 * t) * 0.30
    ) * env_exp(t, 0.001, 0.13)
    x = air * 0.85 + steel * 0.7
    x = short_reverb(x, rng, decay=0.11, mix=0.18, lp_cut=8500)
    return finalize(x, fade_out_ms=35.0, limiter_drive=1.25)


def sfx_fx_splash() -> np.ndarray:
    rng = make_rng("fx-splash")
    t = time_axis(0.48)
    buf = np.zeros_like(t)
    # Broadband liquid impact + cascading water droplets
    splash = dynamic_lp(bp_filter(rng.standard_normal(len(t)), 400, 7500), 6500, 1200, curve=0.6) * env_exp(t, 0.002, 0.11)
    thump = sine_sweep(t, 210.0, 75.0, curve=0.4) * env_exp(t, 0.001, 0.035) * 0.65
    buf += splash * 0.85 + thump
    for i, st in enumerate([0.04, 0.085, 0.13, 0.19, 0.25, 0.32]):
        dt = time_axis(0.055)
        f0 = 520.0 + rng.uniform(0, 480.0)
        drop = sine_sweep(dt, f0, f0 * 1.9, curve=0.6) * env_exp(dt, 0.001, 0.014)
        place(buf, drop, st, 0.55 * (1.0 - i * 0.1))
    buf = short_reverb(buf, rng, decay=0.12, mix=0.18, lp_cut=6000)
    return finalize(buf, fade_out_ms=40.0, limiter_drive=1.2)


def sfx_fx_forge() -> np.ndarray:
    rng = make_rng("fx-forge")
    t = time_axis(0.60)
    # Heavy anvil hammer strike: loud impact + bright inharmonic metallic clang
    hit = impact_transient(rng, 0.035, 500, 9500)
    sub = sub_drop(t, 160.0, 58.0, decay=0.09, drive=1.6) * 0.75
    partials = [(620, 0.75, 0.22), (1180, 0.55, 0.19), (1910, 0.48, 0.16), (2840, 0.36, 0.12), (4120, 0.22, 0.08)]
    clang = np.zeros_like(t)
    for f, amp, dec in partials:
        clang += np.sin(2 * np.pi * f * t) * env_exp(t, 0.0006, dec) * amp
    buf = sub + clang * 0.85
    place(buf, hit, 0.0, 0.95)
    buf = bitcrush_retro(buf, bits=11, hold=1, mix=0.14)
    buf = short_reverb(buf, rng, decay=0.18, mix=0.22, lp_cut=7500)
    return finalize(buf, fade_out_ms=45.0, limiter_drive=1.3)


def sfx_fx_paper() -> np.ndarray:
    rng = make_rng("fx-paper")
    t = time_axis(0.32)
    # Crisp parchment snap & rustle
    n = rng.standard_normal(len(t))
    rustle = bp_filter(n, 1400, 6800, order=2) * env_ar(t, 0.002, 0.05, 0.20)
    crinkle_env = 0.5 + 0.5 * np.abs(lp_filter(rng.standard_normal(len(t)), 35.0, order=2))
    crinkle_env /= (np.max(crinkle_env) + 1e-12)
    sn_t = time_axis(0.03)
    snap = bp_filter(rng.standard_normal(len(sn_t)), 1200, 5800) * np.exp(-sn_t / 0.005)
    buf = rustle * crinkle_env * 0.85
    place(buf, snap, 0.0, 0.95)
    place(buf, snap, 0.075, 0.55)
    buf = short_reverb(buf, rng, decay=0.05, mix=0.10, lp_cut=5500)
    return finalize(buf, fade_out_ms=25.0, limiter_drive=1.15)


# =============================================================================
# 5. ELEMENTAL REACTIONS & MELTDOWN (THE CENTERPIECE)
# =============================================================================
# Every reaction is a REAL EXPLOSION at t=0:
#   - Hard transient (first peak < 5 ms)
#   - Fat sub-bass boom (60 -> 30 Hz drop)
#   - Broadband blast wave
#   - Distinct elemental tail that immediately identifies the two elements!

def sfx_reaction_generic() -> np.ndarray:
    rng = make_rng("reaction")
    t = time_axis(0.34)
    # Small crystal collision used for coins / generic trigger
    click = impact_transient(rng, 0.025, 1400, 9500)
    crys = (
        fm_tone(t, NOTES["D5"], 2.0, 1.8 * np.exp(-t / 0.025)) * 0.65
        + np.sin(2 * np.pi * NOTES["A5"] * t) * 0.50
        + np.sin(2 * np.pi * NOTES["D6"] * 1.48 * t) * 0.28 * np.exp(-t / 0.04)
    ) * env_exp(t, 0.0008, 0.095)
    sub = sub_drop(t, 140.0, 62.0, decay=0.05, drive=1.4) * 0.55
    buf = crys + sub
    place(buf, click, 0.0, 0.85)
    buf = short_reverb(buf, rng, decay=0.10, mix=0.20, lp_cut=8500)
    return finalize(buf, fade_out_ms=30.0, limiter_drive=1.2)


def sfx_reaction_toxic_blast() -> np.ndarray:
    """fire + venom: fireball boom, then bubbling, hissing toxic gas."""
    rng = make_rng("reaction-toxic-blast")
    t = time_axis(1.12)
    buf = np.zeros_like(t)

    # 1. Hard transient + fat sub-bass boom (64 -> 29 Hz)
    sub = sub_drop(t, 64.0, 29.0, decay=0.32, drive=2.0) * 0.82
    snap = impact_transient(rng, 0.045, 350, 7500)
    # 2. Fireball broadband blast (warm, low-mid heavy whoomp)
    fire_blast = dynamic_lp(bp_filter(pink_noise(rng, len(t)), 160, 5200), 4800, 360, curve=0.45) * env_exp(t, 0.0015, 0.26) * 1.35
    fire_roar = bp_filter(pink_noise(rng, len(t)), 120, 750) * env_exp(t, 0.004, 0.34) * 0.95
    # 3. Toxic gas hiss tail (bandpassed corrosive sizzle)
    gas_hiss = bp_filter(rng.standard_normal(len(t)), 1800, 6200, order=3) * env_ar(t, 0.05, 0.32, 0.68) * 0.78
    # 4. Bubbling venom cauldron pops in the tail (0.12s .. 0.92s)
    bubbles = np.zeros_like(t)
    for i, st in enumerate([0.11, 0.17, 0.23, 0.29, 0.36, 0.43, 0.50, 0.58, 0.66, 0.75, 0.84]):
        bt = time_axis(0.075)
        f0 = 220.0 + rng.uniform(0, 320.0)
        bub = (
            sine_sweep(bt, f0, f0 * 2.5, curve=0.5) * 0.95
            + bp_filter(rng.standard_normal(len(bt)), 1200, 4200) * np.exp(-bt / 0.006) * 0.45
        ) * env_exp(bt, 0.002, 0.024)
        place(bubbles, bub, st, 0.82 * (1.0 - i * 0.05))

    buf = sub + fire_blast + fire_roar + gas_hiss + bubbles
    place(buf, snap, 0.0, 1.15)
    buf = bitcrush_retro(buf, bits=10, hold=2, mix=0.16)
    buf = short_reverb(buf, rng, decay=0.22, mix=0.22, lp_cut=5200)
    return finalize(buf, fade_out_ms=70.0, limiter_drive=1.65)


def sfx_reaction_acid_current() -> np.ndarray:
    """volt + venom: electric crack + sub boom, then sizzling acid splatter."""
    rng = make_rng("reaction-acid-current")
    t = time_axis(1.06)
    buf = np.zeros_like(t)

    # 1. Hard electric crack + fat sub-bass boom (62 -> 30 Hz)
    sub = sub_drop(t, 62.0, 30.0, decay=0.28, drive=2.0) * 0.78
    crack = impact_transient(rng, 0.038, 900, 11500)
    # 2. High-voltage discharge blast
    arc_f = 1600.0 * np.exp(-t / 0.07) + 120.0 + 280.0 * np.sin(2 * np.pi * 55.0 * t)
    arc = soft_saturate(fm_tone(t, arc_f, 2.7, 3.8 * np.exp(-t / 0.16)), drive=2.5) * env_exp(t, 0.0008, 0.16) * 1.05
    blast = bp_filter(pink_noise(rng, len(t)), 280, 6200) * env_exp(t, 0.001, 0.18) * 1.15
    # 3. Sizzling acid splatter tail (dense bright sizzle + erratic splatter droplets + electric buzz)
    sizzle = bp_filter(rng.standard_normal(len(t)), 3400, 10800, order=3) * env_ar(t, 0.04, 0.26, 0.68) * 0.92
    sputter = 0.45 + 0.55 * np.abs(lp_filter(rng.standard_normal(len(t)), 55.0, order=2))
    sputter /= (np.max(sputter) + 1e-12)
    sizzle *= sputter
    # Acid splatter pops & micro-zaps
    splatter = np.zeros_like(t)
    for st in rng.uniform(0.08, 0.86, size=26):
        st_f = float(st)
        dt = time_axis(0.045)
        if rng.random() < 0.55:
            f0 = 340.0 + rng.uniform(0, 440.0)
            seg = sine_sweep(dt, f0, f0 * 2.1, curve=0.55) * env_exp(dt, 0.001, 0.013)
        else:
            seg = bp_filter(rng.standard_normal(len(dt)), 4200, 12000) * np.exp(-dt / 0.003)
        place(splatter, seg, st_f, float(rng.uniform(0.45, 0.88)) * (1.0 - st_f / 1.15))

    buf = sub + arc + blast + sizzle + splatter
    place(buf, crack, 0.0, 1.25)
    buf = bitcrush_retro(buf, bits=9, hold=2, mix=0.22)
    buf = short_reverb(buf, rng, decay=0.18, mix=0.18, lp_cut=8800)
    return finalize(buf, fade_out_ms=65.0, limiter_drive=1.65)


def sfx_reaction_overcharge() -> np.ndarray:
    """fire + volt: the sharpest and brightest, capacitor bank exploding with crackling sparks."""
    rng = make_rng("reaction-overcharge")
    t = time_axis(1.04)
    buf = np.zeros_like(t)

    # 1. Razor-sharp transient + punchy sub-bass boom (68 -> 31 Hz)
    sub = sub_drop(t, 68.0, 31.0, decay=0.28, drive=2.2) * 0.92
    snap = impact_transient(rng, 0.032, 1600, 14500)
    # 2. Bright capacitor-bank blast (wideband bright noise + metallic discharge ring)
    cap_blast = bp_filter(rng.standard_normal(len(t)), 260, 4200) * env_exp(t, 0.0006, 0.24) * 2.3
    cap_ring = (
        fm_tone(t, 2800.0 * np.exp(-t / 0.14) + 1150.0, 1.618, 3.8 * np.exp(-t / 0.18))
        * env_exp(t, 0.0006, 0.22)
        * 1.35
    )
    # 3. Intense crackling high-voltage sparks shower (brightest spectral centroid of all 6)
    sparks = np.zeros_like(t)
    for st in rng.uniform(0.03, 0.90, size=42):
        st_f = float(st)
        kt = time_axis(0.026)
        sp = (
            bp_filter(rng.standard_normal(len(kt)), 3200, 9000) * np.exp(-kt / 0.0032) * 1.45
            + np.sin(2 * np.pi * rng.uniform(2600, 5600) * kt) * np.exp(-kt / 0.0035) * 0.72
        )
        place(sparks, sp, st_f, float(rng.uniform(0.65, 1.25)) * (1.0 - st_f / 1.15))
    hi_hiss = bp_filter(rng.standard_normal(len(t)), 3000, 8500) * env_exp(t, 0.002, 0.30) * 0.42

    buf = sub + cap_blast + cap_ring + sparks + hi_hiss
    place(buf, snap, 0.0, 1.20)
    buf = lp_filter(buf, 9500, order=2)
    buf = bitcrush_retro(buf, bits=9, hold=2, mix=0.22)
    buf = short_reverb(buf, rng, decay=0.18, mix=0.20, lp_cut=12500)
    return finalize(buf, fade_out_ms=60.0, limiter_drive=2.25)


def sfx_reaction_steam_burst() -> np.ndarray:
    """fire + frost: pressure vessel bursting, huge white steam release."""
    rng = make_rng("reaction-steam-burst")
    t = time_axis(1.18)
    buf = np.zeros_like(t)

    # 1. Pressure-vessel rupture clang + fat sub-bass boom (60 -> 28 Hz)
    sub = sub_drop(t, 60.0, 28.0, decay=0.30, drive=2.1) * 0.95
    rupture = impact_transient(rng, 0.042, 450, 9000)
    # Metallic vessel pop (brief resonant pipe ring)
    vessel = (
        np.sin(2 * np.pi * 490.0 * t) * 0.55
        + np.sin(2 * np.pi * 815.0 * t) * 0.40
        + np.sin(2 * np.pi * 1340.0 * t) * 0.25
    ) * env_exp(t, 0.0008, 0.065) * 0.80
    # 2. HUGE pressurized white steam release (broadband filtered noise sweeping open then tapering)
    raw_steam = rng.standard_normal(len(t))
    steam_wide = bp_filter(raw_steam, 1100, 9200, order=2) * env_ar(t, 0.008, 0.36, 0.76) * 1.05
    steam_jet = resonant_bp(raw_steam, 2600, 2.2) * env_ar(t, 0.015, 0.32, 0.74) * 0.62
    steam_low = bp_filter(pink_noise(rng, len(t)), 260, 1200, order=2) * env_ar(t, 0.004, 0.24, 0.65) * 0.70

    buf = sub + vessel + steam_wide + steam_jet + steam_low
    place(buf, rupture, 0.0, 1.15)
    buf = short_reverb(buf, rng, decay=0.24, mix=0.22, lp_cut=7800)
    return finalize(buf, fade_out_ms=75.0, limiter_drive=1.65)


def sfx_reaction_chain_bolt() -> np.ndarray:
    """volt + frost: thunder crack with rapid repeating zaps and ice glints."""
    rng = make_rng("reaction-chain-bolt")
    t = time_axis(1.14)
    buf = np.zeros_like(t)

    # 1. Thunder crack + rolling sub-bass boom (66 -> 28 Hz)
    sub = sub_drop(t, 66.0, 28.0, decay=0.38, drive=2.0) * 0.85
    thunder_rumble = bp_filter(pink_noise(rng, len(t)), 90, 480) * env_exp(t, 0.004, 0.44) * 0.85
    thunder_crack = impact_transient(rng, 0.04, 700, 11500)
    # 2. Rapid repeating chain-lightning zaps (7 distinct staccato arcs across 0.03..0.64s)
    zap_times = [0.03, 0.11, 0.19, 0.28, 0.38, 0.50, 0.64]
    zaps = np.zeros_like(t)
    for i, st in enumerate(zap_times):
        zt = time_axis(0.085)
        f_base = 1350.0 + (i % 3) * 480.0
        zap = (
            soft_saturate(fm_tone(zt, f_base * np.exp(-zt / 0.035) + 220.0, 2.5, 3.6), drive=2.3)
            + bp_filter(rng.standard_normal(len(zt)), 2800, 11000) * np.exp(-zt / 0.012) * 0.80
        ) * env_exp(zt, 0.0006, 0.028)
        place(zaps, zap, st, 1.15 * (1.0 - i * 0.08))
    # 3. Crystalline ice glints dancing in the upper register (D6, A6, D7)
    glints = np.zeros_like(t)
    glint_notes = ["D6", "F6", "A6", "D7", "A6", "C7"]
    for i, (st, note) in enumerate(zip([0.07, 0.16, 0.25, 0.36, 0.48, 0.62], glint_notes)):
        gt = time_axis(0.24)
        glint = (
            np.sin(2 * np.pi * NOTES[note] * gt) * 0.75
            + np.sin(2 * np.pi * NOTES[note] * 1.498 * gt) * 0.40 * np.exp(-gt / 0.04)
        ) * env_exp(gt, 0.0006, 0.08)
        place(glints, glint, st, 0.72 * (1.0 - i * 0.07))

    buf = sub + thunder_rumble + zaps + glints
    place(buf, thunder_crack, 0.0, 1.25)
    buf = bitcrush_retro(buf, bits=10, hold=2, mix=0.18)
    buf = short_reverb(buf, rng, decay=0.25, mix=0.24, lp_cut=10000)
    return finalize(buf, fade_out_ms=70.0, limiter_drive=1.70)


def sfx_reaction_crystallize() -> np.ndarray:
    """venom + frost: ice/crystal formation snapping outward, then glass shattering, deep thud under it."""
    rng = make_rng("reaction-crystallize")
    t = time_axis(1.12)
    buf = np.zeros_like(t)

    # 1. Deep heavy crystalline thud + sub-bass boom (58 -> 28 Hz)
    sub = sub_drop(t, 58.0, 28.0, decay=0.34, drive=2.0) * 0.85
    thud = bp_filter(pink_noise(rng, len(t)), 140, 950) * env_exp(t, 0.001, 0.15) * 0.95
    snap = impact_transient(rng, 0.032, 1200, 11500)
    # 2. Outward crystal formation snap (rapid ascending glassy chime cluster at 0.0..0.14s)
    form = np.zeros_like(t)
    for i, f in enumerate([1174.66, 1567.98, 2093.0, 2793.8, 3520.0]):
        ft = time_axis(0.28)
        c = (
            np.sin(2 * np.pi * f * ft) * 0.72
            + np.sin(2 * np.pi * f * 2.13 * ft) * 0.42 * np.exp(-ft / 0.03)
        ) * env_exp(ft, 0.0005, 0.09)
        place(form, c, i * 0.018, 0.88)
    # 3. Cascading glass/crystal shattering tail (0.12s .. 0.92s)
    shatter = np.zeros_like(t)
    for st in rng.uniform(0.12, 0.90, size=32):
        st_f = float(st)
        st_t = time_axis(0.13)
        f_shard = float(rng.uniform(2200.0, 7600.0))
        shard = (
            np.sin(2 * np.pi * f_shard * st_t) * 0.65
            + np.sin(2 * np.pi * f_shard * 1.37 * st_t) * 0.50
            + bp_filter(rng.standard_normal(len(st_t)), 4000, 12500) * np.exp(-st_t / 0.003) * 0.55
        ) * env_exp(st_t, 0.0004, float(rng.uniform(0.020, 0.060)))
        place(shatter, shard, st_f, float(rng.uniform(0.45, 0.90)) * (1.0 - st_f / 1.15))

    buf = sub + thud + form + shatter
    place(buf, snap, 0.0, 1.20)
    buf = short_reverb(buf, rng, decay=0.24, mix=0.25, lp_cut=11000)
    return finalize(buf, fade_out_ms=70.0, limiter_drive=1.65)


def sfx_chain_burst() -> np.ndarray:
    """Electric explosive reactor burst: crack first, rich mid/high discharge + tight sub (<= 900 ms)."""
    rng = make_rng("chain-burst")
    t = time_axis(0.86)
    buf = np.zeros_like(t)

    # 1. Sharp high-voltage electric crack right on sample 0
    crack = sharp_transient(
        rng, dur=0.022, hp=2000.0, lp=5100.0, decay=0.0055, tick_f0=3900.0, tick_f1=1500.0, tick_mix=0.55
    )
    # 2. High-voltage FM electric arc discharge (2200 -> 340 Hz with 60 Hz buzz)
    arc_f = 1900.0 * np.exp(-t / 0.075) + 320.0 + 240.0 * np.sin(2.0 * np.pi * 62.0 * t)
    arc = soft_saturate(fm_tone(t, arc_f, 2.7, 3.6 * np.exp(-t / 0.16)), drive=2.3) * env_exp(t, 0.0004, 0.17) * 0.95
    # 3. Explosive mid/high shockwave + reactor D3/A3/D4/A4 surge (180-3500 Hz)
    shockwave = bp_filter(rng.standard_normal(len(t)), 360.0, 4500.0, order=2) * env_exp(t, 0.0005, 0.24) * 1.45
    core = (
        soft_saw(t, NOTES["D3"], harmonics=10) * 0.58
        + soft_saw(t, NOTES["A3"], harmonics=9) * 0.55
        + fm_tone(t, NOTES["D4"], 2.0, 3.2 * np.exp(-t / 0.14)) * 0.72
        + fm_tone(t, NOTES["A4"], 1.5, 2.4 * np.exp(-t / 0.12)) * 0.55
    ) * env_exp(t, 0.0008, 0.28)
    # 4. Crackling electric spark bursts across the tail (1.8-4.7 kHz)
    sparks = np.zeros_like(t)
    for st in rng.uniform(0.025, 0.68, size=24):
        st_f = float(st)
        dt = time_axis(0.032)
        sp = (
            bp_filter(rng.standard_normal(len(dt)), 1800.0, 4700.0, order=2) * np.exp(-dt / 0.0045) * 0.95
            + np.sin(2.0 * np.pi * rng.uniform(1600.0, 3800.0) * dt) * np.exp(-dt / 0.006) * 0.42
        )
        place(sparks, sp, st_f, float(rng.uniform(0.45, 0.95)) * (1.0 - st_f / 0.88))
    # 5. Tight low sub-boom layer (60-120 Hz -> 42 Hz), controlled so phone HP keeps >= 45%
    sub = sub_drop(t, 112.0, 42.0, decay=0.20, drive=2.0) * 0.65

    buf = arc + shockwave + core + sparks + sub
    place(buf, crack, 0.0, 1.65)
    buf = soft_saturate(buf, drive=2.25)
    buf = lp_filter(buf, 5100.0, order=3)
    buf = bitcrush_retro(buf, bits=10, hold=2, mix=0.14)
    buf = short_reverb(buf, rng, decay=0.19, mix=0.18, lp_cut=4700.0)
    return finalize(buf, fade_out_ms=65.0, limiter_drive=1.60)


# Registry: filename -> generator
GENERATORS = {
    # Scoring
    "score-chip.wav": sfx_score_chip,
    "score-mult.wav": sfx_score_mult,
    "score-xmult.wav": sfx_score_xmult,
    "score-slam.wav": sfx_score_slam,
    "score-roll.wav": sfx_score_roll,
    "pattern.wav": sfx_pattern,
    "hover.wav": sfx_hover,
    # Cards
    "card-select.wav": sfx_card_select,
    "card-play.wav": sfx_card_play,
    "card-draw.wav": sfx_card_draw,
    "deck-setup.wav": sfx_deck_setup,
    "buy.wav": sfx_buy,
    "catalyst.wav": sfx_catalyst,
    "pack-open.wav": sfx_pack_open,
    "pack-reveal.wav": sfx_pack_reveal,
    # Moments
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
