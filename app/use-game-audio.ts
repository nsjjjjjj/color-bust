"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { BOSS_IDS } from "../lib/game/bosses";
import type { BossId } from "../lib/game/types";
import { getLocalSetting, setLocalSetting } from "../lib/offline";

/** Places with several tunes, which take turns from stage to stage. */
const STAGE_TUNES = {
  run: ["run", "run-2", "run-3"],
  /** The same pieces with cello and low piano under them, for the last round before the boss. */
  rise: ["run-rise", "run-2-rise", "run-3-rise"],
  shop: ["shop", "shop-2", "shop-3"],
} as const;

export type AudioScene =
  | "menu"
  | (typeof STAGE_TUNES)[keyof typeof STAGE_TUNES][number]
  | `boss-${BossId}`
  /** Fades to nothing. */
  | "silent"
  /** Winds the outgoing track down like a dying tape deck. */
  | "defeat";
export type AudioChannel = "music" | "effects";
export type SoundEffect =
  | "card-select"
  | "card-play"
  | "card-draw"
  | "card-mute"
  | "deck-setup"
  | "score"
  | "score-mult"
  | "score-xmult"
  | "score-slam"
  | "score-roll"
  | "coin-pour"
  | "round-clear"
  | "pattern"
  | "tag-gain"
  | "boss-intro"
  | "last-hand"
  | "reaction"
  | "reaction-toxic-blast"
  | "reaction-acid-current"
  | "reaction-overcharge"
  | "reaction-steam-burst"
  | "reaction-chain-bolt"
  | "reaction-crystallize"
  | "chain-burst"
  | "critical-sign"
  | "hover"
  | "fx-fire"
  | "fx-volt"
  | "fx-venom"
  | "fx-frost"
  | "fx-gold"
  | "fx-void"
  | "fx-prism"
  | "fx-circuit"
  | "fx-blade"
  | "fx-splash"
  | "fx-forge"
  | "fx-paper"
  | "buy"
  | "catalyst"
  | "pack-open"
  | "pack-reveal"
  | "win"
  | "lose";

type AudioAsset = {
  readonly src: string;
  readonly gain: number;
  /** How far the music drops under this sound: 0.4 leaves 40% of it. */
  readonly duck?: number;
  readonly playbackRate?: number;
  /** Other recordings of the same sound, so one heard all the time never repeats itself. */
  readonly takes?: readonly string[];
  /** The same sound going up the scale of the music, the first rung being `src`. */
  readonly rungs?: readonly string[];
};

type AudioSetting = "musicEnabled" | "effectsEnabled" | "musicVolume" | "effectsVolume";

export interface EffectPlaybackOptions {
  /** How far up the scale, from 0, for a sound that has one. */
  readonly rung?: number;
  /** Additional pitch in semitones. */
  readonly semitoneOffset?: number;
  /** Zero-based index used to raise repeated sounds such as score ticks. */
  readonly progressionStep?: number;
  /** Pitch distance between progression steps. */
  readonly semitonesPerStep?: number;
  /** Direct playback-rate override. Prefer semitone options for score ticks. */
  readonly playbackRate?: number;
  /** Per-call multiplier applied after the effect and channel gains. */
  readonly gain?: number;
  /** Maximum simultaneous voices for this effect (1-8). */
  readonly maxVoices?: number;
}

export interface ScoreTickOptions {
  /** How far up the scale, from 0. */
  readonly rung?: number;
  readonly semitonesPerStep?: number;
  readonly semitoneOffset?: number;
  readonly gain?: number;
  readonly maxVoices?: number;
}

export const BGM_CROSSFADE_MS = 1_400;
/** Every track is 32 bars; the file then plays its first bars again, so the next pass fades in over the same music. */
export const BGM_LOOP_SECONDS = 3_840_000 / 44_100;
const BGM_LOOP_FADE_MS = 700;
export const BGM_WIND_DOWN_MS = 1_500;
export const DEFAULT_EFFECT_VOICE_LIMIT = 4;
export const DEFAULT_SCORE_TICK_VOICE_LIMIT = 3;
export const DEFAULT_SCORE_TICK_SEMITONES = 1.25;
export const SCORE_EFFECT_START_OFFSET_SECONDS = 0;
/** Longer than a score beat (240ms): one card rings out under the next instead of being cut short. */
export const SCORE_EFFECT_MAX_DURATION_MS = 520;
export const SCORE_EFFECT_FADE_DURATION_MS = 160;

/** Filled in by the build from the sounds themselves (vite.config.ts); empty when run without it. */
declare const __AUDIO_VERSION__: string;
/** A new sound gets a new address, so no browser keeps playing the one it stored before. */
const VERSION = typeof __AUDIO_VERSION__ === "undefined" ? "" : `?v=${__AUDIO_VERSION__}`;
const at = (file: string) => `/audio/${file}${VERSION}`;

/** Every track has the same tempo and length, so scenes swap at the same bar. */
export const AUDIO_TRACKS = {
  menu: { src: at("bgm-menu.m4a"), gain: 0.85 },
  // From here the music sits under the sounds of play.
  run: { src: at("bgm-run.m4a"), gain: 0.46 },
  "run-2": { src: at("bgm-run-2.m4a"), gain: 0.46 },
  "run-3": { src: at("bgm-run-3.m4a"), gain: 0.46 },
  "run-rise": { src: at("bgm-run-rise.m4a"), gain: 0.48 },
  "run-2-rise": { src: at("bgm-run-2-rise.m4a"), gain: 0.48 },
  "run-3-rise": { src: at("bgm-run-3-rise.m4a"), gain: 0.48 },
  shop: { src: at("bgm-shop.m4a"), gain: 0.6 },
  "shop-2": { src: at("bgm-shop-2.m4a"), gain: 0.6 },
  "shop-3": { src: at("bgm-shop-3.m4a"), gain: 0.6 },
  ...Object.fromEntries(BOSS_IDS.map((id) => [`boss-${id}`, { src: at(`bgm-boss-${id}.m4a`), gain: 0.54 }])) as Record<`boss-${BossId}`, AudioAsset>,
  silent: null,
  defeat: null,
} satisfies Readonly<Record<AudioScene, AudioAsset | null>>;

export const AUDIO_EFFECTS = {
  "card-select": { src: at("card-select.wav"), takes: [at("card-select-2.wav"), at("card-select-3.wav")], gain: 0.75 },
  "card-play": { src: at("card-play.wav"), takes: [at("card-play-2.wav"), at("card-play-3.wav")], gain: 0.95, duck: 0.7 },
  "card-draw": { src: at("card-draw.wav"), takes: [at("card-draw-2.wav"), at("card-draw-3.wav")], gain: 0.8 },
  "card-mute": { src: at("card-mute.wav"), gain: 0.7 },
  "deck-setup": { src: at("deck-setup.wav"), gain: 0.74 },
  score: { src: at("score-note-1.wav"), rungs: Array.from({ length: 10 }, (_, index) => at(`score-note-${index + 2}.wav`)), gain: 0.85, duck: 0.55 },
  "score-mult": { src: at("score-mult.wav"), gain: 0.6, duck: 0.5 },
  "score-xmult": { src: at("score-xmult.wav"), gain: 0.8, duck: 0.3 },
  "score-slam": { src: at("score-slam.wav"), gain: 1, duck: 0.22 },
  "score-roll": { src: at("score-roll.wav"), gain: 0.4, duck: 0.45 },
  "coin-pour": { src: at("coin-pour.wav"), gain: 0.42 },
  "round-clear": { src: at("round-clear.wav"), gain: 0.8, duck: 0.35 },
  pattern: { src: at("pattern.wav"), gain: 0.75 },
  "tag-gain": { src: at("tag-gain.wav"), gain: 0.7 },
  "boss-intro": { src: at("boss-intro.wav"), gain: 0.95, duck: 0.4 },
  "last-hand": { src: at("last-hand.wav"), gain: 0.82, duck: 0.45 },
  reaction: { src: at("reaction.wav"), gain: 0.72, duck: 0.4 },
  "reaction-toxic-blast": { src: at("reaction-toxic-blast.wav"), gain: 0.94, duck: 0.32 },
  "reaction-acid-current": { src: at("reaction-acid-current.wav"), gain: 0.94, duck: 0.32 },
  "reaction-overcharge": { src: at("reaction-overcharge.wav"), gain: 0.92, duck: 0.32 },
  "reaction-steam-burst": { src: at("reaction-steam-burst.wav"), gain: 0.94, duck: 0.32 },
  "reaction-chain-bolt": { src: at("reaction-chain-bolt.wav"), gain: 0.94, duck: 0.32 },
  "reaction-crystallize": { src: at("reaction-crystallize.wav"), gain: 0.94, duck: 0.32 },
  "chain-burst": { src: at("chain-burst.wav"), gain: 1, duck: 0.25 },
  "critical-sign": { src: at("critical-sign.wav"), gain: 0.62 },
  hover: { src: at("hover.wav"), gain: 0.32 },
  "fx-fire": { src: at("fx-fire.wav"), gain: 0.66 },
  "fx-volt": { src: at("fx-volt.wav"), gain: 0.8 },
  "fx-venom": { src: at("fx-venom.wav"), gain: 0.64 },
  "fx-frost": { src: at("fx-frost.wav"), gain: 0.6 },
  "fx-gold": { src: at("fx-gold.wav"), gain: 0.6 },
  "fx-void": { src: at("fx-void.wav"), gain: 0.5 },
  "fx-prism": { src: at("fx-prism.wav"), gain: 0.62 },
  "fx-circuit": { src: at("fx-circuit.wav"), gain: 0.52 },
  "fx-blade": { src: at("fx-blade.wav"), gain: 0.64 },
  "fx-splash": { src: at("fx-splash.wav"), gain: 0.64 },
  "fx-forge": { src: at("fx-forge.wav"), gain: 0.66 },
  "fx-paper": { src: at("fx-paper.wav"), gain: 0.62 },
  buy: { src: at("buy.wav"), gain: 0.7 },
  catalyst: { src: at("catalyst.wav"), gain: 0.68 },
  "pack-open": { src: at("pack-open.wav"), gain: 0.76 },
  "pack-reveal": { src: at("pack-reveal.wav"), gain: 0.66 },
  win: { src: at("win.wav"), gain: 0.82, duck: 0.3 },
  lose: { src: at("lose.wav"), gain: 0.74, duck: 0.3 },
} as const satisfies Readonly<Record<SoundEffect, AudioAsset | null>>;

const takesOf = ({ src, takes = [], rungs = [] }: AudioAsset): readonly string[] => [src, ...takes, ...rungs];

/** Notes the score can climb: an octave and a half. */
export const SCORE_RUNGS = 1 + AUDIO_EFFECTS.score.rungs.length;

/** The rung for one of `count` steps: one up each time, and a hand of more steps than rungs reaches the top with its last. */
export function scoreRung(step: number, count: number): number {
  const top = SCORE_RUNGS - 1;
  return Math.max(0, Math.min(top, count > SCORE_RUNGS ? Math.round((step / (count - 1)) * top) : step));
}
const EFFECT_SOURCES = Object.values(AUDIO_EFFECTS).flatMap(takesOf);

/** One of the recordings at random, never the same one twice in a row. */
const lastTake = new Map<string, string>();
function nextTake(definition: AudioAsset, rung = 0): string {
  if (definition.rungs) return [definition.src, ...definition.rungs][rung] ?? definition.src;
  const takes = takesOf(definition);
  if (takes.length === 1) return definition.src;
  const others = takes.filter((take) => take !== lastTake.get(definition.src));
  const take = others[Math.floor(Math.random() * others.length)];
  lastTake.set(definition.src, take);
  return take;
}

export function tuneForStage(place: keyof typeof STAGE_TUNES, stage: number): AudioScene {
  const tunes = STAGE_TUNES[place];
  return tunes[(Math.max(1, stage) - 1) % tunes.length];
}

/** The recordings stay recognisable within about six semitones; past that they turn into chirps and pops. */
const PITCH_SHARE = 0.6;
const PITCH_LIMIT_SEMITONES = 6;

export function scoreTickPlaybackRate(
  progressionStep: number,
  semitonesPerStep = DEFAULT_SCORE_TICK_SEMITONES,
  semitoneOffset = 0,
): number {
  const safeStep = Number.isFinite(progressionStep) ? Math.max(0, progressionStep) : 0;
  const safeStepSize = Number.isFinite(semitonesPerStep) ? semitonesPerStep : DEFAULT_SCORE_TICK_SEMITONES;
  const safeOffset = Number.isFinite(semitoneOffset) ? semitoneOffset : 0;
  const semitones = (safeOffset + safeStep * safeStepSize) * PITCH_SHARE;
  return 2 ** (Math.max(-PITCH_LIMIT_SEMITONES, Math.min(PITCH_LIMIT_SEMITONES, semitones)) / 12);
}

function clampVolume(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

function clampVoiceLimit(value: number | undefined, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.max(1, Math.min(8, Math.floor(value ?? fallback)));
}

function releaseAudio(audio: HTMLAudioElement): void {
  audio.pause();
  audio.removeAttribute("src");
  audio.load();
}

/** Pushes the sound effects past plain full scale; the limiter behind it keeps the peaks whole. */
const EFFECTS_DRIVE = 1.5;
const VOICE_RELEASE_SECONDS = 0.06;
const DUCK_HOLD_SECONDS = 0.32;
const DUCK_ATTACK_SECONDS = 0.012;
const DUCK_RELEASE_SECONDS = 0.26;

type ScorePoolVoice = {
  readonly audio: HTMLAudioElement;
  readonly timers: Set<ReturnType<typeof setTimeout>>;
  callGain: number;
};

export interface ScoreEffectPoolOptions {
  readonly src: string;
  readonly gain: number;
  readonly voiceLimit?: number;
  readonly startOffsetSeconds?: number;
  readonly maxDurationMs?: number;
  readonly fadeDurationMs?: number;
}

/**
 * A small, eagerly loaded voice pool for score hits. Reusing decoded media
 * elements avoids the per-card construction/decode latency of `new Audio()`.
 * Event tokens make playback idempotent across React re-renders.
 */
export class ScoreEffectPool {
  private readonly voices: ScorePoolVoice[] = [];
  private readonly playedTokens = new Set<string>();
  private readonly tokenOrder: string[] = [];
  private cursor = 0;
  private enabled = false;
  private masterVolume = 0.65;

  constructor(private readonly options: ScoreEffectPoolOptions) {}

  get preparedVoiceCount(): number {
    return this.voices.length;
  }

  prepare(): void {
    if (this.voices.length > 0 || typeof Audio === "undefined") return;
    const voiceLimit = clampVoiceLimit(
      this.options.voiceLimit,
      DEFAULT_SCORE_TICK_VOICE_LIMIT,
    );
    for (let index = 0; index < voiceLimit; index += 1) {
      const audio = new Audio(this.options.src);
      audio.preload = "auto";
      audio.volume = 0;
      audio.load();
      this.voices.push({ audio, timers: new Set(), callGain: 1 });
    }
  }

  configure(enabled: boolean, masterVolume: number): void {
    this.enabled = enabled;
    this.masterVolume = clampVolume(masterVolume);
    if (!enabled) {
      this.stop();
      return;
    }
    this.prepare();
    for (const voice of this.voices) {
      if (!voice.audio.paused && !voice.audio.ended) {
        voice.audio.volume = this.voiceVolume(voice);
      }
    }
  }

  play(
    eventToken: string,
    options: { readonly playbackRate: number; readonly gain?: number },
  ): boolean {
    if (this.playedTokens.has(eventToken)) return false;
    this.rememberToken(eventToken);
    if (!this.enabled) return false;
    this.prepare();
    if (this.voices.length === 0) return false;

    const idleIndex = this.voices.findIndex(
      ({ audio }) => audio.paused || audio.ended,
    );
    const voiceIndex = idleIndex >= 0 ? idleIndex : this.cursor % this.voices.length;
    this.cursor = (voiceIndex + 1) % this.voices.length;
    const voice = this.voices[voiceIndex];
    this.clearVoiceTimers(voice);
    voice.audio.pause();
    voice.callGain = Number.isFinite(options.gain)
      ? Math.max(0, options.gain ?? 1)
      : 1;
    voice.audio.playbackRate = Math.max(0.5, Math.min(2, options.playbackRate));
    voice.audio.volume = this.voiceVolume(voice);
    try {
      voice.audio.currentTime = this.options.startOffsetSeconds
        ?? SCORE_EFFECT_START_OFFSET_SECONDS;
    } catch {
      // Safari can reject a seek before metadata is ready. The preloaded pool
      // still removes allocation/decode latency, so starting at zero is safe.
    }
    voice.audio.play().catch(() => this.stopVoice(voice));
    this.scheduleTailRelease(voice);
    return true;
  }

  stop(): void {
    for (const voice of this.voices) this.stopVoice(voice);
  }

  dispose(): void {
    this.stop();
    for (const voice of this.voices) releaseAudio(voice.audio);
    this.voices.length = 0;
    this.playedTokens.clear();
    this.tokenOrder.length = 0;
  }

  private rememberToken(token: string): void {
    this.playedTokens.add(token);
    this.tokenOrder.push(token);
    while (this.tokenOrder.length > 512) {
      const oldest = this.tokenOrder.shift();
      if (oldest !== undefined) this.playedTokens.delete(oldest);
    }
  }

  private voiceVolume(voice: ScorePoolVoice): number {
    return clampVolume(this.masterVolume * this.options.gain * voice.callGain);
  }

  private scheduleTailRelease(voice: ScorePoolVoice): void {
    const maxDuration = Math.max(
      40,
      this.options.maxDurationMs ?? SCORE_EFFECT_MAX_DURATION_MS,
    );
    const fadeDuration = Math.min(
      maxDuration,
      Math.max(0, this.options.fadeDurationMs ?? SCORE_EFFECT_FADE_DURATION_MS),
    );
    const fadeStart = Math.max(0, maxDuration - fadeDuration);
    const addTimer = (delay: number, action: () => void) => {
      const timer = setTimeout(() => {
        voice.timers.delete(timer);
        action();
      }, delay);
      voice.timers.add(timer);
    };

    if (fadeDuration > 0) {
      addTimer(fadeStart, () => {
        voice.audio.volume = this.voiceVolume(voice) * 0.58;
      });
      addTimer(fadeStart + fadeDuration * 0.55, () => {
        voice.audio.volume = this.voiceVolume(voice) * 0.2;
      });
    }
    addTimer(maxDuration, () => this.stopVoice(voice));
  }

  private clearVoiceTimers(voice: ScorePoolVoice): void {
    for (const timer of voice.timers) clearTimeout(timer);
    voice.timers.clear();
  }

  private stopVoice(voice: ScorePoolVoice): void {
    this.clearVoiceTimers(voice);
    voice.audio.pause();
    voice.audio.volume = 0;
  }
}

export interface WebAudioPlayOptions {
  readonly groupKey: string;
  readonly gain: number;
  readonly playbackRate: number;
  readonly voiceLimit: number;
  readonly duck?: number;
  readonly startOffsetSeconds?: number;
  readonly maxDurationMs?: number;
  readonly fadeDurationMs?: number;
}

type ActiveWebAudioVoice = {
  readonly source: AudioBufferSourceNode;
  readonly gainNode: GainNode;
};

type AudioContextConstructor = new (options?: AudioContextOptions) => AudioContext;

function resolveAudioContextConstructor(): AudioContextConstructor | null {
  if (typeof globalThis === "undefined") return null;
  const host = globalThis as typeof globalThis & {
    AudioContext?: AudioContextConstructor;
    webkitAudioContext?: AudioContextConstructor;
  };
  return host.AudioContext ?? host.webkitAudioContext ?? null;
}

function decodeAudioBufferCompat(ctx: AudioContext, bytes: ArrayBuffer): Promise<AudioBuffer> {
  return new Promise<AudioBuffer>((resolve, reject) => {
    let settled = false;
    const onSuccess = (buffer: AudioBuffer) => {
      if (settled) return;
      settled = true;
      resolve(buffer);
    };
    const onError = (error: unknown) => {
      if (settled) return;
      settled = true;
      reject(error);
    };
    try {
      const maybePromise = ctx.decodeAudioData(bytes, onSuccess, onError);
      if (maybePromise && typeof maybePromise.then === "function") {
        maybePromise.then(onSuccess, onError);
      }
    } catch (error) {
      onError(error);
    }
  });
}

/**
 * Zero-latency Web Audio API SFX engine.
 * On iOS Safari, HTML5 `<audio>` incurs 120–350ms AVFoundation decode/buffer
 * latency per play and locks `.volume` read-only. Pre-decoding all short SFX
 * into `AudioBuffer`s delivers <10ms playback, real volume control, exact
 * pitch shifting via `playbackRate`, and clean polyphony.
 */
export class WebAudioEffectEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private duckDepth = 1;
  private duckUntil = 0;
  private readonly rawBytes = new Map<string, ArrayBuffer>();
  private readonly fetchInFlight = new Map<string, Promise<ArrayBuffer | null>>();
  private readonly decoded = new Map<string, AudioBuffer>();
  private readonly decodeInFlight = new Map<string, Promise<AudioBuffer | null>>();
  private readonly activeVoices = new Map<string, Set<ActiveWebAudioVoice>>();
  private enabled = true;
  private masterVolume = 0.65;
  private unlocked = false;

  get isSupported(): boolean {
    return resolveAudioContextConstructor() !== null;
  }

  get decodedCount(): number {
    return this.decoded.size;
  }

  private ensureContext(): AudioContext | null {
    if (this.ctx) return this.ctx;
    const Ctor = resolveAudioContextConstructor();
    if (!Ctor) return null;
    try {
      this.ctx = new Ctor({ latencyHint: "interactive" });
    } catch {
      try {
        this.ctx = new Ctor();
      } catch {
        return null;
      }
    }
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.setValueAtTime(
      this.enabled ? this.masterVolume * EFFECTS_DRIVE : 0,
      this.ctx.currentTime,
    );
    const limiter = this.ctx.createDynamicsCompressor();
    limiter.threshold.value = -9;
    limiter.knee.value = 8;
    limiter.ratio.value = 8;
    // Slow enough to let the front of a hit through.
    limiter.attack.value = 0.004;
    limiter.release.value = 0.14;
    this.masterGain.connect(limiter);
    limiter.connect(this.ctx.destination);
    this.musicBus = this.ctx.createGain();
    this.musicBus.connect(this.ctx.destination);
    return this.ctx;
  }

  get running(): boolean {
    return this.ctx?.state === "running";
  }

  /**
   * Plays a music element through this engine and returns its volume. iPhones
   * ignore `audio.volume`, so this is the only way to turn music down there.
   */
  attachMusic(audio: HTMLAudioElement, onStateChange: () => void): GainNode | null {
    const ctx = this.ensureContext();
    if (!ctx || !this.musicBus) return null;
    try {
      const gain = ctx.createGain();
      gain.gain.value = 0;
      ctx.createMediaElementSource(audio).connect(gain);
      gain.connect(this.musicBus);
      ctx.onstatechange = onStateChange;
      return gain;
    } catch {
      return null;
    }
  }

  /** Drops the music under a hit and lets it swell back once the hits stop. */
  private duckMusic(depth: number): void {
    if (!this.ctx || !this.musicBus) return;
    const now = this.ctx.currentTime;
    this.duckDepth = now < this.duckUntil ? Math.min(this.duckDepth, depth) : depth;
    this.duckUntil = now + DUCK_HOLD_SECONDS;
    const { gain } = this.musicBus;
    gain.cancelScheduledValues(now);
    gain.setTargetAtTime(this.duckDepth, now, DUCK_ATTACK_SECONDS);
    gain.setTargetAtTime(1, this.duckUntil, DUCK_RELEASE_SECONDS);
  }

  configure(enabled: boolean, masterVolume: number): void {
    this.enabled = enabled;
    this.masterVolume = clampVolume(masterVolume);
    if (this.ctx && this.masterGain) {
      this.masterGain.gain.setValueAtTime(
        enabled ? this.masterVolume * EFFECTS_DRIVE : 0,
        this.ctx.currentTime,
      );
    }
    if (!enabled) {
      this.stopAll();
    }
  }

  /** Safari also reports "interrupted" after a call or a locked screen. */
  private wake(ctx: AudioContext): void {
    if (ctx.state !== "running" && ctx.state !== "closed") ctx.resume().catch(() => undefined);
  }

  unlock(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.wake(ctx);
    if (!this.unlocked) {
      this.unlocked = true;
      try {
        // Play a 1-sample silent buffer to wake iOS Safari's WebAudio output immediately.
        const silent = ctx.createBuffer(1, 1, 22050);
        const source = ctx.createBufferSource();
        source.buffer = silent;
        source.connect(ctx.destination);
        source.start(0);
      } catch {
        // Ignore if context refuses pre-resume start; resume() above still unlocks it.
      }
    }
    for (const src of this.rawBytes.keys()) {
      if (!this.decoded.has(src)) {
        void this.decodeSource(src);
      }
    }
  }

  preload(sources: readonly string[]): void {
    if (!this.isSupported || typeof fetch !== "function") return;
    for (const src of sources) {
      if (!src) continue;
      if (this.decoded.has(src)) continue;
      if (this.rawBytes.has(src)) {
        void this.decodeSource(src);
        continue;
      }
      if (this.fetchInFlight.has(src)) continue;
      const task = fetch(src)
        .then((response) => (response.ok ? response.arrayBuffer() : null))
        .then((bytes) => {
          this.fetchInFlight.delete(src);
          if (!bytes) return null;
          this.rawBytes.set(src, bytes);
          void this.decodeSource(src);
          return bytes;
        })
        .catch(() => {
          this.fetchInFlight.delete(src);
          return null;
        });
      this.fetchInFlight.set(src, task);
    }
  }

  private decodeSource(src: string): Promise<AudioBuffer | null> {
    const existing = this.decoded.get(src);
    if (existing) return Promise.resolve(existing);
    const pending = this.decodeInFlight.get(src);
    if (pending) return pending;
    const bytes = this.rawBytes.get(src);
    if (!bytes) return Promise.resolve(null);
    const ctx = this.ensureContext();
    if (!ctx) return Promise.resolve(null);

    const task = decodeAudioBufferCompat(ctx, bytes.slice(0))
      .then((buffer) => {
        this.decodeInFlight.delete(src);
        this.decoded.set(src, buffer);
        return buffer;
      })
      .catch(() => {
        this.decodeInFlight.delete(src);
        return null;
      });
    this.decodeInFlight.set(src, task);
    return task;
  }

  play(src: string, options: WebAudioPlayOptions): boolean {
    if (!this.enabled) return false;
    const buffer = this.decoded.get(src);
    if (!buffer) {
      this.preload([src]);
      return false;
    }
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return false;
    this.wake(ctx);

    const voiceLimit = clampVoiceLimit(options.voiceLimit, DEFAULT_EFFECT_VOICE_LIMIT);
    let voices = this.activeVoices.get(options.groupKey);
    if (!voices) {
      voices = new Set<ActiveWebAudioVoice>();
      this.activeVoices.set(options.groupKey, voices);
    }
    while (voices.size >= voiceLimit) {
      const oldest = voices.values().next().value;
      if (!oldest) break;
      voices.delete(oldest);
      this.stopSingleVoice(oldest);
    }

    if (options.duck !== undefined) this.duckMusic(options.duck);

    const source = ctx.createBufferSource();
    const gainNode = ctx.createGain();
    source.buffer = buffer;
    source.playbackRate.value = Math.max(0.5, Math.min(2, options.playbackRate));

    const now = ctx.currentTime;
    const targetGain = clampVolume(options.gain);
    gainNode.gain.setValueAtTime(targetGain, now);
    source.connect(gainNode);
    gainNode.connect(this.masterGain);

    const voice: ActiveWebAudioVoice = { source, gainNode };
    voices.add(voice);
    source.onended = () => {
      voices?.delete(voice);
      if (voices?.size === 0 && this.activeVoices.get(options.groupKey) === voices) {
        this.activeVoices.delete(options.groupKey);
      }
      try {
        source.disconnect();
        gainNode.disconnect();
      } catch {
        // Ignore already-disconnected nodes.
      }
    };

    const safeOffset = Math.max(
      0,
      Math.min(Math.max(0, buffer.duration - 0.01), options.startOffsetSeconds ?? 0),
    );
    try {
      if (options.maxDurationMs !== undefined) {
        const maxDurSec = Math.max(0.04, options.maxDurationMs / 1000);
        const fadeDurSec = Math.min(
          maxDurSec,
          Math.max(0, (options.fadeDurationMs ?? 0) / 1000),
        );
        if (fadeDurSec > 0) {
          gainNode.gain.setValueAtTime(targetGain, now + Math.max(0, maxDurSec - fadeDurSec));
          gainNode.gain.linearRampToValueAtTime(0.0001, now + maxDurSec);
        }
        source.start(now, safeOffset);
        source.stop(now + maxDurSec + 0.008);
      } else {
        source.start(now, safeOffset);
      }
    } catch {
      voices.delete(voice);
      this.stopSingleVoice(voice);
      return false;
    }
    return true;
  }

  stopAll(): void {
    for (const voices of this.activeVoices.values()) {
      for (const voice of voices) {
        this.stopSingleVoice(voice);
      }
    }
    this.activeVoices.clear();
  }

  private stopSingleVoice(voice: ActiveWebAudioVoice): void {
    const { gain } = voice.gainNode;
    const now = this.ctx?.currentTime ?? 0;
    try {
      // Cutting a sound off mid-wave is heard as a click, so it fades; onended disconnects it.
      gain.cancelScheduledValues(now);
      gain.setValueAtTime(gain.value, now);
      gain.linearRampToValueAtTime(0.0001, now + VOICE_RELEASE_SECONDS);
      voice.source.stop(now + VOICE_RELEASE_SECONDS);
    } catch {
      // Ignore already-stopped nodes.
    }
  }
}

let centralWebAudioEngine: WebAudioEffectEngine | null = null;

function getWebAudioEffectEngine(): WebAudioEffectEngine | null {
  if (typeof window === "undefined") return null;
  centralWebAudioEngine ??= new WebAudioEffectEngine();
  return centralWebAudioEngine.isSupported ? centralWebAudioEngine : null;
}

type ManagedBgmTrack = {
  definition: AudioAsset;
  readonly audio: HTMLAudioElement;
  /** The track's volume inside the audio engine, or null where only `audio.volume` exists. */
  readonly gain: GainNode | null;
  level: number;
  /** It has been heard; until then the track before it keeps playing. */
  started: boolean;
};

/** Share of a fade done by its progress. Two different tracks keep one loudness together; two copies of the same bars add up evenly. */
const FADE_CURVES = {
  even: (progress: number, rising: boolean) => (rising ? Math.sin((progress * Math.PI) / 2) : 1 - Math.cos((progress * Math.PI) / 2)),
  same: (progress: number) => progress,
  "wind-down": (progress: number) => progress ** 2,
} satisfies Record<string, (progress: number, rising: boolean) => number>;
type FadeCurve = keyof typeof FADE_CURVES;

/**
 * The module owns exactly one BGM manager. Scene changes briefly keep one
 * outgoing voice for the crossfade, then release it. Re-rendering or remounting
 * with the same source reuses the current element and its playback position.
 */
export class BgmManager {
  private current: ManagedBgmTrack | null = null;
  private outgoing: ManagedBgmTrack | null = null;
  private enabled = false;
  private masterVolume = 0.48;
  private readonly fadeFrames = new Map<ManagedBgmTrack, number>();
  private readonly listeners = new Set<() => void>();

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify(): void {
    for (const listener of this.listeners) listener();
  }

  private attemptPlay(track: ManagedBgmTrack, targetVolume: number, fadeMs: number, curve: FadeCurve = "even"): void {
    track.audio.play().then(() => {
      if (this.current !== track || !this.enabled) return;
      track.started = true;
      this.fade(track, targetVolume, fadeMs, { curve });
      // The old track leaves only now, so a slow download never leaves a hole.
      if (this.outgoing) this.fadeOut(this.outgoing, fadeMs, curve);
      this.notify();
    }).catch(() => {
      if (this.current === track && this.outgoing) this.fadeOut(this.outgoing, fadeMs);
      this.cancelFade(track);
      this.setLevel(track, 0);
      this.notify();
    });
  }

  setScene(scene: AudioScene): void {
    const definition: AudioAsset | null = AUDIO_TRACKS[scene];
    if (definition && this.current?.definition.src === definition.src) {
      this.current.definition = definition;
      this.syncCurrentTrack();
      return;
    }

    let previous = this.current;
    if (this.outgoing) {
      if (previous && !previous.started) {
        // Two changes in a row: what is still heard stays until the last one is ready.
        this.stopTrack(previous);
        previous = this.outgoing;
        this.cancelFade(previous);
      } else this.stopTrack(this.outgoing);
      this.outgoing = null;
    }
    if (definition && previous?.definition.src === definition.src) {
      this.current = previous;
      previous.definition = definition;
      this.syncCurrentTrack();
      return;
    }

    this.current = definition ? this.createTrack(definition) : null;
    if (this.current && previous) this.alignPosition(this.current.audio, previous.audio);

    if (!this.enabled) {
      if (previous) this.stopTrack(previous);
      this.notify();
      return;
    }

    this.outgoing = previous;
    if (this.current) {
      this.attemptPlay(this.current, this.trackVolume(this.current), BGM_CROSSFADE_MS);
    } else {
      const windDown = scene === "defeat";
      if (previous) this.fadeOut(previous, windDown ? BGM_WIND_DOWN_MS : BGM_CROSSFADE_MS, windDown ? "wind-down" : "even");
      this.notify();
    }
  }

  private fadeOut(track: ManagedBgmTrack, durationMs: number, curve: FadeCurve = "even"): void {
    if (curve === "wind-down") track.audio.preservesPitch = false;
    this.fade(track, 0, durationMs, {
      curve,
      onDone: () => {
        if (this.outgoing === track) this.outgoing = null;
        this.stopTrack(track);
      },
    });
  }

  /** The browser's own loop leaves a short hole, so the next pass starts over the repeated bars at the end of the file. */
  private passOn(track: ManagedBgmTrack): void {
    const { audio, definition } = track;
    if (this.current !== track || !this.enabled || this.outgoing || !(audio.duration > BGM_LOOP_SECONDS + 1)) return;
    if (audio.currentTime < BGM_LOOP_SECONDS + 0.3) return;
    const next = this.createTrack(definition);
    this.alignPosition(next.audio, audio);
    this.current = next;
    this.outgoing = track;
    this.attemptPlay(next, this.trackVolume(next), BGM_LOOP_FADE_MS, "same");
  }

  configure(enabled: boolean, masterVolume: number): void {
    const wasEnabled = this.enabled;
    this.enabled = enabled;
    this.masterVolume = clampVolume(masterVolume);

    // A fading track holds the old volume, so a new setting ends it at once.
    if (this.outgoing) {
      this.stopTrack(this.outgoing);
      this.outgoing = null;
    }

    if (!enabled) {
      if (this.current) {
        this.cancelFade(this.current);
        this.setLevel(this.current, 0);
        this.current.audio.pause();
      }
      this.notify();
      return;
    }

    if (!this.current) {
      this.notify();
      return;
    }
    const target = this.trackVolume(this.current);
    if (!wasEnabled) {
      this.setLevel(this.current, 0);
      this.attemptPlay(this.current, target, 350);
      return;
    }

    this.cancelFade(this.current);
    if (this.current.audio.paused) {
      this.setLevel(this.current, 0);
      this.attemptPlay(this.current, target, 300);
    } else {
      this.setLevel(this.current, target);
      this.notify();
    }
  }

  needsResume(): boolean {
    const track = this.current;
    return Boolean(this.enabled && track && (track.audio.paused || (track.gain && !getWebAudioEffectEngine()?.running)));
  }

  resume(): Promise<boolean> {
    const track = this.current;
    if (!this.enabled || !track) return Promise.resolve(true);
    const target = this.trackVolume(track);
    if (track.gain) getWebAudioEffectEngine()?.unlock();
    if (track.level <= 0.01) this.setLevel(track, Math.min(target, 0.08));
    return track.audio.play().then(() => {
      if (this.current === track && this.enabled) {
        this.fade(track, target, 300);
      }
      this.notify();
      return true;
    }).catch(() => {
      this.notify();
      return false;
    });
  }

  private createTrack(definition: AudioAsset): ManagedBgmTrack {
    const audio = new Audio(definition.src);
    audio.loop = true;
    audio.preload = "auto";
    const gain = getWebAudioEffectEngine()?.attachMusic(audio, () => this.notify()) ?? null;
    audio.volume = gain ? 1 : 0;
    const track: ManagedBgmTrack = { audio, definition, gain, level: 0, started: false };
    audio.addEventListener?.("timeupdate", () => this.passOn(track));
    return track;
  }

  private setLevel(track: ManagedBgmTrack, level: number): void {
    track.level = clampVolume(level);
    if (track.gain) track.gain.gain.value = track.level;
    else track.audio.volume = track.level;
  }

  private syncCurrentTrack(): void {
    const track = this.current;
    if (!track) return;
    if (!this.enabled) {
      this.setLevel(track, 0);
      this.notify();
      return;
    }
    const target = this.trackVolume(track);
    if (track.audio.paused) {
      this.attemptPlay(track, target, 300);
    } else {
      this.setLevel(track, target);
      this.notify();
    }
  }

  private trackVolume(track: ManagedBgmTrack): number {
    return clampVolume(this.masterVolume * track.definition.gain);
  }

  /** Tracks share one length and tempo, so the new one joins at the same bar. */
  private alignPosition(next: HTMLAudioElement, previous: HTMLAudioElement): void {
    const seek = () => {
      const position = previous.currentTime;
      if (!position || !Number.isFinite(next.duration)) return;
      next.currentTime = position % BGM_LOOP_SECONDS % next.duration;
    };
    if (next.readyState >= 1) seek();
    else next.addEventListener?.("loadedmetadata", seek, { once: true });
  }

  private fade(
    track: ManagedBgmTrack,
    targetVolume: number,
    durationMs: number,
    { curve = "even", onDone }: { readonly curve?: FadeCurve; readonly onDone?: () => void } = {},
  ): void {
    this.cancelFade(track);
    const initialVolume = track.level;
    const startedAt = performance.now();

    const tick = (now: number) => {
      const progress = Math.min(1, (now - startedAt) / durationMs);
      this.setLevel(track, initialVolume + (targetVolume - initialVolume) * FADE_CURVES[curve](progress, targetVolume > initialVolume));
      if (curve === "wind-down") track.audio.playbackRate = 1 - 0.62 * progress;
      if (progress < 1) {
        this.fadeFrames.set(track, requestAnimationFrame(tick));
        return;
      }
      this.fadeFrames.delete(track);
      onDone?.();
    };

    this.fadeFrames.set(track, requestAnimationFrame(tick));
  }

  private cancelFade(track: ManagedBgmTrack): void {
    const frame = this.fadeFrames.get(track);
    if (frame !== undefined) cancelAnimationFrame(frame);
    this.fadeFrames.delete(track);
  }

  private stopTrack(track: ManagedBgmTrack): void {
    this.cancelFade(track);
    track.gain?.disconnect();
    releaseAudio(track.audio);
  }
}

let centralBgmManager: BgmManager | null = null;

function getBgmManager(): BgmManager | null {
  if (typeof Audio === "undefined") return null;
  centralBgmManager ??= new BgmManager();
  return centralBgmManager;
}

export function useGameAudio(scene: AudioScene) {
  const [musicEnabled, setMusicEnabled] = useState(true);
  const [effectsEnabled, setEffectsEnabled] = useState(true);
  const [musicVolume, setMusicVolume] = useState(0.48);
  const [effectsVolume, setEffectsVolume] = useState(0.65);
  const [settingsHydrated, setSettingsHydrated] = useState(false);
  const [musicBlocked, setMusicBlocked] = useState(false);
  const activeEffectsRef = useRef(new Map<SoundEffect, Set<HTMLAudioElement>>());
  const preloadedEffectsRef = useRef<HTMLAudioElement[]>([]);
  const effectGainsRef = useRef(new WeakMap<HTMLAudioElement, number>());
  const scorePoolRef = useRef<ScoreEffectPool | null>(null);
  const playedScoreTokensRef = useRef(new Set<string>());
  const playedScoreTokenOrderRef = useRef<string[]>([]);
  const legacyScoreTokenRef = useRef(0);
  const scoreSequenceRef = useRef({ lastPlayedAt: 0, step: -1 });
  const changesBeforeHydrationRef = useRef(new Set<AudioSetting>());

  const markChangedBeforeHydration = useCallback((setting: AudioSetting) => {
    if (!settingsHydrated) changesBeforeHydrationRef.current.add(setting);
  }, [settingsHydrated]);

  const getScorePool = useCallback((): ScoreEffectPool | null => {
    if (typeof Audio === "undefined") return null;
    const definition = AUDIO_EFFECTS.score;
    scorePoolRef.current ??= new ScoreEffectPool({
      src: definition.src,
      gain: definition.gain,
      voiceLimit: DEFAULT_SCORE_TICK_VOICE_LIMIT,
    });
    return scorePoolRef.current;
  }, []);

  const stopEffects = useCallback(() => {
    getWebAudioEffectEngine()?.stopAll();
    for (const voices of activeEffectsRef.current.values()) {
      for (const sound of voices) releaseAudio(sound);
    }
    activeEffectsRef.current.clear();
    effectGainsRef.current = new WeakMap<HTMLAudioElement, number>();
    scorePoolRef.current?.stop();
  }, []);

  useEffect(() => {
    const manager = getBgmManager();
    if (!manager) return;
    const sync = () => setMusicBlocked(manager.needsResume());
    sync();
    return manager.subscribe(sync);
  }, []);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      getLocalSetting("musicEnabled", true),
      getLocalSetting("effectsEnabled", true),
      getLocalSetting("musicVolume", 0.48),
      getLocalSetting("effectsVolume", 0.65),
    ]).then(([music, effects, musicLevel, effectsLevel]) => {
      if (cancelled) return;
      const changed = changesBeforeHydrationRef.current;
      if (!changed.has("musicEnabled")) {
        setMusicEnabled(typeof music === "boolean" ? music : true);
      }
      if (!changed.has("effectsEnabled")) {
        setEffectsEnabled(typeof effects === "boolean" ? effects : true);
      }
      if (!changed.has("musicVolume")) {
        setMusicVolume(Number.isFinite(musicLevel) ? clampVolume(musicLevel) : 0.48);
      }
      if (!changed.has("effectsVolume")) {
        setEffectsVolume(Number.isFinite(effectsLevel) ? clampVolume(effectsLevel) : 0.65);
      }
      setSettingsHydrated(true);
    }).catch(() => {
      if (!cancelled) setSettingsHydrated(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    getBgmManager()?.setScene(scene);
  }, [scene]);

  useEffect(() => {
    getBgmManager()?.configure(settingsHydrated && musicEnabled, musicVolume);
  }, [musicEnabled, musicVolume, settingsHydrated]);

  useEffect(() => {
    if (!settingsHydrated) return;
    setLocalSetting("musicEnabled", musicEnabled).catch(() => undefined);
  }, [musicEnabled, settingsHydrated]);

  useEffect(() => {
    if (!settingsHydrated) return;
    setLocalSetting("effectsEnabled", effectsEnabled).catch(() => undefined);
  }, [effectsEnabled, settingsHydrated]);

  useEffect(() => {
    if (!settingsHydrated) return;
    setLocalSetting("musicVolume", musicVolume).catch(() => undefined);
  }, [musicVolume, settingsHydrated]);

  useEffect(() => {
    if (!settingsHydrated) return;
    setLocalSetting("effectsVolume", effectsVolume).catch(() => undefined);
  }, [effectsVolume, settingsHydrated]);

  // Eagerly fetch & decode all short SFX into WebAudio AudioBuffers on mount
  // and unlock iOS Safari's AudioContext on the very first touch/click/key gesture.
  useEffect(() => {
    const engine = getWebAudioEffectEngine();
    if (!engine) return;
    engine.preload(EFFECT_SOURCES);

    const handleUnlock = () => {
      engine.unlock();
      engine.preload(EFFECT_SOURCES);
    };
    window.addEventListener("touchstart", handleUnlock, { capture: true, passive: true });
    window.addEventListener("pointerdown", handleUnlock, true);
    window.addEventListener("click", handleUnlock, true);
    window.addEventListener("keydown", handleUnlock, true);
    const handleReturn = () => {
      if (!document.hidden) engine.unlock();
    };
    document.addEventListener("visibilitychange", handleReturn);
    return () => {
      document.removeEventListener("visibilitychange", handleReturn);
      window.removeEventListener("touchstart", handleUnlock, true);
      window.removeEventListener("pointerdown", handleUnlock, true);
      window.removeEventListener("click", handleUnlock, true);
      window.removeEventListener("keydown", handleUnlock, true);
    };
  }, []);

  useEffect(() => {
    const active = settingsHydrated && effectsEnabled;
    getWebAudioEffectEngine()?.configure(active, effectsVolume);
    const scorePool = getScorePool();
    scorePool?.configure(active, effectsVolume);
    if (!effectsEnabled) {
      stopEffects();
      return;
    }
    for (const voices of activeEffectsRef.current.values()) {
      for (const sound of voices) {
        sound.volume = clampVolume(effectsVolume * (effectGainsRef.current.get(sound) ?? 1));
      }
    }
  }, [effectsEnabled, effectsVolume, getScorePool, settingsHydrated, stopEffects]);

  useEffect(() => {
    if (!settingsHydrated || !effectsEnabled || typeof Audio === "undefined") return;
    const engine = getWebAudioEffectEngine();
    if (engine) {
      engine.preload(EFFECT_SOURCES);
      return;
    }
    if (preloadedEffectsRef.current.length === 0) {
      const sources = new Set(
        Object.entries(AUDIO_EFFECTS)
          .filter(([name, definition]) => name !== "score" && definition !== null)
          .map(([, definition]) => definition!.src),
      );
      preloadedEffectsRef.current = [...sources].map((src) => {
        const audio = new Audio(src);
        audio.preload = "auto";
        audio.load();
        return audio;
      });
    }
    return () => {
      preloadedEffectsRef.current.forEach(releaseAudio);
      preloadedEffectsRef.current = [];
    };
  }, [effectsEnabled, settingsHydrated]);

  useEffect(() => {
    if (!musicEnabled || !settingsHydrated) return;

    let listening = true;
    const removeResumeListeners = () => {
      if (!listening) return;
      listening = false;
      window.removeEventListener("pointerdown", resumeMusic, true);
      window.removeEventListener("click", resumeMusic, true);
      window.removeEventListener("keydown", resumeMusic, true);
      window.removeEventListener("touchend", resumeMusic, true);
    };
    const resumeMusic = () => {
      const manager = getBgmManager();
      if (!manager?.needsResume()) {
        removeResumeListeners();
        return;
      }
      manager.resume().then((started) => {
        if (started && !manager.needsResume()) removeResumeListeners();
      });
    };

    window.addEventListener("pointerdown", resumeMusic, true);
    window.addEventListener("click", resumeMusic, true);
    window.addEventListener("keydown", resumeMusic, true);
    window.addEventListener("touchend", resumeMusic, { capture: true, passive: true });
    return removeResumeListeners;
  }, [musicBlocked, musicEnabled, scene, settingsHydrated]);

  const toggleMusic = useCallback(() => {
    const manager = getBgmManager();
    if (musicEnabled && manager?.needsResume()) {
      manager.resume().catch(() => undefined);
      return;
    }
    const next = !musicEnabled;
    markChangedBeforeHydration("musicEnabled");
    setMusicEnabled(next);
    // Keep the play request in the click stack for Safari's autoplay policy.
    manager?.configure(next, musicVolume);
  }, [markChangedBeforeHydration, musicEnabled, musicVolume]);

  const toggleEffects = useCallback(() => {
    markChangedBeforeHydration("effectsEnabled");
    setEffectsEnabled((enabled) => !enabled);
  }, [markChangedBeforeHydration]);

  const updateMusicVolume = useCallback((value: number) => {
    const next = clampVolume(value);
    markChangedBeforeHydration("musicVolume");
    setMusicVolume(next);
    getBgmManager()?.configure(musicEnabled, next);
  }, [markChangedBeforeHydration, musicEnabled]);

  const updateEffectsVolume = useCallback((value: number) => {
    markChangedBeforeHydration("effectsVolume");
    setEffectsVolume(clampVolume(value));
  }, [markChangedBeforeHydration]);

  const playPooledScore = useCallback((
    eventToken: string,
    progressionStep: number,
    options: ScoreTickOptions & Pick<EffectPlaybackOptions, "playbackRate"> = {},
  ): boolean => {
    if (playedScoreTokensRef.current.has(eventToken)) return false;
    playedScoreTokensRef.current.add(eventToken);
    playedScoreTokenOrderRef.current.push(eventToken);
    while (playedScoreTokenOrderRef.current.length > 512) {
      const oldest = playedScoreTokenOrderRef.current.shift();
      if (oldest !== undefined) playedScoreTokensRef.current.delete(oldest);
    }

    const active = settingsHydrated && effectsEnabled;
    if (!active) return false;

    const definition: AudioAsset = AUDIO_EFFECTS.score;
    const playbackRate = options.playbackRate ?? (
      (definition.playbackRate ?? 1)
      * scoreTickPlaybackRate(
        progressionStep,
        options.semitonesPerStep ?? DEFAULT_SCORE_TICK_SEMITONES,
        options.semitoneOffset,
      )
    );
    const callGain = Number.isFinite(options.gain) ? Math.max(0, options.gain ?? 1) : 1;

    const engine = getWebAudioEffectEngine();
    if (engine) {
      engine.configure(active, effectsVolume);
      engine.unlock();
      if (engine.play(nextTake(definition, options.rung), {
        groupKey: "score",
        gain: definition.gain * callGain,
        playbackRate,
        voiceLimit: clampVoiceLimit(options.maxVoices, DEFAULT_SCORE_TICK_VOICE_LIMIT),
        duck: definition.duck,
        startOffsetSeconds: SCORE_EFFECT_START_OFFSET_SECONDS,
        maxDurationMs: SCORE_EFFECT_MAX_DURATION_MS,
        fadeDurationMs: SCORE_EFFECT_FADE_DURATION_MS,
      })) {
        return true;
      }
    }

    const pool = getScorePool();
    if (!pool) return false;
    pool.configure(active, effectsVolume);
    return pool.play(eventToken, {
      playbackRate,
      gain: options.gain,
    });
  }, [effectsEnabled, effectsVolume, getScorePool, settingsHydrated]);

  const prepareScoreSequence = useCallback(() => {
    const active = settingsHydrated && effectsEnabled;
    const engine = getWebAudioEffectEngine();
    if (engine) {
      engine.configure(active, effectsVolume);
      engine.unlock();
      engine.preload(takesOf(AUDIO_EFFECTS.score));
    }
    const pool = getScorePool();
    pool?.configure(active, effectsVolume);
    pool?.prepare();
  }, [effectsEnabled, effectsVolume, getScorePool, settingsHydrated]);

  const playScoreEvent = useCallback((
    eventToken: string,
    progressionStep: number,
    options: ScoreTickOptions = {},
  ): boolean => playPooledScore(eventToken, progressionStep, options), [playPooledScore]);

  const playEffectNow = useCallback((name: SoundEffect, options: EffectPlaybackOptions = {}) => {
    if (!settingsHydrated || !effectsEnabled) return;
    const definition: AudioAsset | null = AUDIO_EFFECTS[name];
    if (!definition) return;

    let progressionStep = options.progressionStep;
    if (name === "score" && progressionStep === undefined) {
      const now = performance.now();
      const sequence = scoreSequenceRef.current;
      sequence.step = now - sequence.lastPlayedAt > 1_200 ? 0 : sequence.step + 1;
      sequence.lastPlayedAt = now;
      progressionStep = sequence.step;
    }

    if (name === "score") {
      legacyScoreTokenRef.current += 1;
      playPooledScore(
        `legacy-score-${legacyScoreTokenRef.current}`,
        progressionStep ?? 0,
        options,
      );
      return;
    }

    const voiceLimit = clampVoiceLimit(options.maxVoices, DEFAULT_EFFECT_VOICE_LIMIT);
    const callGain = Number.isFinite(options.gain) ? Math.max(0, options.gain ?? 1) : 1;
    const effectiveGain = definition.gain * callGain;
    const playbackRate = options.playbackRate ?? (
      (definition.playbackRate ?? 1)
      * scoreTickPlaybackRate(
        progressionStep ?? 0,
        options.semitonesPerStep ?? 0,
        options.semitoneOffset,
      )
    );

    const engine = getWebAudioEffectEngine();
    if (engine) {
      engine.configure(true, effectsVolume);
      engine.unlock();
      if (engine.play(nextTake(definition), {
        groupKey: name,
        gain: effectiveGain,
        playbackRate,
        voiceLimit,
        duck: definition.duck,
      })) {
        return;
      }
    }

    const voices = activeEffectsRef.current.get(name) ?? new Set<HTMLAudioElement>();
    activeEffectsRef.current.set(name, voices);
    while (voices.size >= voiceLimit) {
      const oldest = voices.values().next().value;
      if (!oldest) break;
      voices.delete(oldest);
      releaseAudio(oldest);
    }

    const sound = new Audio(nextTake(definition));
    sound.preload = "auto";
    effectGainsRef.current.set(sound, effectiveGain);
    sound.volume = clampVolume(effectsVolume * effectiveGain);
    sound.playbackRate = playbackRate;
    voices.add(sound);

    let released = false;
    const cleanup = () => {
      if (released) return;
      released = true;
      sound.removeEventListener("ended", cleanup);
      sound.removeEventListener("error", cleanup);
      voices.delete(sound);
      if (voices.size === 0) activeEffectsRef.current.delete(name);
      releaseAudio(sound);
    };
    sound.addEventListener("ended", cleanup, { once: true });
    sound.addEventListener("error", cleanup, { once: true });
    sound.play().catch(cleanup);
  }, [effectsEnabled, effectsVolume, playPooledScore, settingsHydrated]);

  // Callers keep one stable function, so moving a volume slider never replays their effects.
  const playEffectRef = useRef(playEffectNow);
  useLayoutEffect(() => {
    playEffectRef.current = playEffectNow;
  }, [playEffectNow]);
  const playEffect = useCallback((name: SoundEffect, options?: EffectPlaybackOptions) => {
    playEffectRef.current(name, options);
  }, []);

  const playScoreTick = useCallback((progressionStep: number, options: ScoreTickOptions = {}) => {
    legacyScoreTokenRef.current += 1;
    playPooledScore(
      `score-tick-${legacyScoreTokenRef.current}`,
      progressionStep,
      options,
    );
  }, [playPooledScore]);

  useEffect(() => () => {
    stopEffects();
    scorePoolRef.current?.dispose();
    scorePoolRef.current = null;
  }, [stopEffects]);

  return {
    musicEnabled,
    musicBlocked,
    effectsEnabled,
    musicVolume,
    effectsVolume,
    setMusicVolume: updateMusicVolume,
    setEffectsVolume: updateEffectsVolume,
    toggleMusic,
    toggleEffects,
    playEffect,
    playScoreTick,
    playScoreEvent,
    prepareScoreSequence,
    stopEffects,
  };
}
