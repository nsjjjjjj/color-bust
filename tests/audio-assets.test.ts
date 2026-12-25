import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  AUDIO_EFFECTS,
  AUDIO_TRACKS,
  BGM_CROSSFADE_MS,
  BGM_LOOP_SECONDS,
  BGM_WIND_DOWN_MS,
  BgmManager,
  DEFAULT_SCORE_TICK_VOICE_LIMIT,
  SCORE_EFFECT_FADE_DURATION_MS,
  SCORE_EFFECT_MAX_DURATION_MS,
  SCORE_EFFECT_START_OFFSET_SECONDS,
  ScoreEffectPool,
  WebAudioEffectEngine,
  SCORE_RUNGS,
  scoreRung,
  scoreTickPlaybackRate,
  tuneForStage,
} from "../app/use-game-audio";

import { BOSS_IDS } from "../lib/game/bosses";

const root = new URL("../", import.meta.url);

const expectedTracks = {
  menu: "/audio/bgm-menu.m4a",
  "run": "/audio/bgm-run.m4a",
  "run-rise": "/audio/bgm-run-rise.m4a",
  "run-2-rise": "/audio/bgm-run-2-rise.m4a",
  "run-3-rise": "/audio/bgm-run-3-rise.m4a",
  shop: "/audio/bgm-shop.m4a",
  "run-2": "/audio/bgm-run-2.m4a",
  "run-3": "/audio/bgm-run-3.m4a",
  "shop-2": "/audio/bgm-shop-2.m4a",
  "shop-3": "/audio/bgm-shop-3.m4a",
  ...Object.fromEntries(BOSS_IDS.map((id) => [`boss-${id}`, `/audio/bgm-boss-${id}.m4a`])),
  silent: null,
  defeat: null,
} as const;

const expectedEffects = {
  "card-select": "/audio/card-select.wav",
  "card-play": "/audio/card-play.wav",
  "card-draw": "/audio/card-draw.wav",
  "card-mute": "/audio/card-mute.wav",
  "deck-setup": "/audio/deck-setup.wav",
  score: "/audio/score-note-1.wav",
  "score-mult": "/audio/score-mult.wav",
  "score-xmult": "/audio/score-xmult.wav",
  "score-slam": "/audio/score-slam.wav",
  "score-roll": "/audio/score-roll.wav",
  "coin-pour": "/audio/coin-pour.wav",
  "round-clear": "/audio/round-clear.wav",
  pattern: "/audio/pattern.wav",
  "tag-gain": "/audio/tag-gain.wav",
  "boss-intro": "/audio/boss-intro.wav",
  "last-hand": "/audio/last-hand.wav",
  reaction: "/audio/reaction.wav",
  "reaction-toxic-blast": "/audio/reaction-toxic-blast.wav",
  "reaction-acid-current": "/audio/reaction-acid-current.wav",
  "reaction-overcharge": "/audio/reaction-overcharge.wav",
  "reaction-steam-burst": "/audio/reaction-steam-burst.wav",
  "reaction-chain-bolt": "/audio/reaction-chain-bolt.wav",
  "reaction-crystallize": "/audio/reaction-crystallize.wav",
  "chain-burst": "/audio/chain-burst.wav",
  "critical-sign": "/audio/critical-sign.wav",
  hover: "/audio/hover.wav",
  "fx-fire": "/audio/fx-fire.wav",
  "fx-volt": "/audio/fx-volt.wav",
  "fx-venom": "/audio/fx-venom.wav",
  "fx-frost": "/audio/fx-frost.wav",
  "fx-gold": "/audio/fx-gold.wav",
  "fx-void": "/audio/fx-void.wav",
  "fx-prism": "/audio/fx-prism.wav",
  "fx-circuit": "/audio/fx-circuit.wav",
  "fx-blade": "/audio/fx-blade.wav",
  "fx-splash": "/audio/fx-splash.wav",
  "fx-forge": "/audio/fx-forge.wav",
  "fx-paper": "/audio/fx-paper.wav",
  buy: "/audio/buy.wav",
  catalyst: "/audio/catalyst.wav",
  "pack-open": "/audio/pack-open.wav",
  "pack-reveal": "/audio/pack-reveal.wav",
  win: "/audio/win.wav",
  lose: "/audio/lose.wav",
} as const;

const expectedAudioPaths: string[] = [
  ...Object.values(expectedTracks),
  ...Object.values(expectedEffects),
  ...Object.values(AUDIO_EFFECTS).flatMap((effect) => "takes" in effect ? effect.takes : []),
  ...AUDIO_EFFECTS.score.rungs,
].filter((path): path is NonNullable<typeof path> => path !== null).sort();

function sources(definitions: Record<string, { readonly src: string } | null>) {
  return Object.fromEntries(
    Object.entries(definitions).map(([name, definition]) => [name, definition?.src ?? null]),
  );
}

function isMp3(buffer: Buffer): boolean {
  const hasId3Tag = buffer.subarray(0, 3).toString("ascii") === "ID3";
  const hasMpegFrameSync = buffer[0] === 0xff && (buffer[1] & 0xe0) === 0xe0;
  return hasId3Tag || hasMpegFrameSync;
}

function isM4a(buffer: Buffer): boolean {
  return buffer.subarray(4, 8).toString("ascii") === "ftyp";
}

test("audio hook maps every supplied track and effect to the intended scene", () => {
  assert.deepEqual(sources(AUDIO_TRACKS), expectedTracks);
  assert.deepEqual(sources(AUDIO_EFFECTS), expectedEffects);
});

test("ships every non-empty audio files with valid container signatures", async () => {
  for (const pathname of expectedAudioPaths) {
    const bytes = await readFile(new URL(`public${pathname}`, root));
    assert.ok(bytes.byteLength > 1_000, `${pathname} is unexpectedly small`);
    if (pathname.endsWith(".m4a")) {
      assert.ok(isM4a(bytes), `${pathname} is not an ISO BMFF/M4A file`);
    } else if (pathname.endsWith(".wav")) {
      assert.equal(bytes.subarray(0, 4).toString("ascii"), "RIFF", `${pathname} is not a WAV file`);
    } else {
      assert.ok(isMp3(bytes), `${pathname} is not an MP3 file`);
    }
  }
});

test("the tunes of a place take turns from stage to stage", () => {
  assert.deepEqual([1, 2, 3, 4].map((stage) => tuneForStage("shop", stage)), ["shop", "shop-2", "shop-3", "shop"]);
  assert.deepEqual([1, 2, 3].map((stage) => tuneForStage("rise", stage)), ["run-rise", "run-2-rise", "run-3-rise"]);
});

test("score ticks rise in pitch and stay inside a safe playback-rate range", () => {
  const rates = [0, 1, 2, 3, 4].map((step) => scoreTickPlaybackRate(step));
  assert.deepEqual(rates, [...rates].sort((left, right) => left - right));
  assert.ok(rates[4] > rates[0]);
  // Recordings sped up past this turn into chirps and pops.
  assert.ok(scoreTickPlaybackRate(10_000) < 1.42);
  assert.ok(scoreTickPlaybackRate(0, 1.25, -100) > 0.7);
  assert.equal(DEFAULT_SCORE_TICK_VOICE_LIMIT, 3);
});

test("a hand climbs a note with every step, and a long one reaches the top with its last", () => {
  assert.deepEqual([0, 1, 2, 3].map((step) => scoreRung(step, 4)), [0, 1, 2, 3]);
  const long = Array.from({ length: 30 }, (_, step) => scoreRung(step, 30));
  assert.deepEqual(long, [...long].sort((a, b) => a - b));
  assert.deepEqual([long[0], long[28] < SCORE_RUNGS, long[29]], [0, true, SCORE_RUNGS - 1]);
});

test("score effect pool preloads voices, deduplicates event tokens, and trims each hit", () => {
  const originalAudio = globalThis.Audio;

  class FakeScoreAudio {
    static readonly instances: FakeScoreAudio[] = [];
    readonly src: string;
    preload = "";
    volume = 1;
    playbackRate = 1;
    currentTime = 0;
    paused = true;
    ended = false;
    playCalls = 0;
    pauseCalls = 0;
    loadCalls = 0;
    released = false;

    constructor(src: string) {
      this.src = src;
      FakeScoreAudio.instances.push(this);
    }

    play(): Promise<void> {
      this.paused = false;
      this.ended = false;
      this.playCalls += 1;
      return Promise.resolve();
    }

    pause(): void {
      this.paused = true;
      this.pauseCalls += 1;
    }

    load(): void {
      this.loadCalls += 1;
    }

    removeAttribute(name: string): void {
      if (name === "src") this.released = true;
    }
  }

  globalThis.Audio = FakeScoreAudio as unknown as typeof Audio;
  const pool = new ScoreEffectPool({
    src: "/audio/score-note-1.wav",
    gain: 0.58,
    voiceLimit: 3,
  });

  try {
    pool.configure(true, 0.65);
    assert.equal(pool.preparedVoiceCount, 3);
    assert.equal(FakeScoreAudio.instances.length, 3);
    assert.ok(FakeScoreAudio.instances.every(({ loadCalls }) => loadCalls === 1));

    assert.equal(pool.play("hand-1:card-1", { playbackRate: 1, gain: 1 }), true);
    assert.equal(pool.play("hand-1:card-1", { playbackRate: 1.2, gain: 1 }), false);
    assert.equal(pool.play("hand-1:card-2", { playbackRate: 1.2, gain: 0.9 }), true);
    assert.equal(FakeScoreAudio.instances.length, 3, "score playback must reuse the pool");
    assert.equal(FakeScoreAudio.instances[0].playCalls, 1);
    assert.equal(FakeScoreAudio.instances[0].currentTime, SCORE_EFFECT_START_OFFSET_SECONDS);
    assert.equal(FakeScoreAudio.instances[1].playCalls, 1);
    assert.equal(FakeScoreAudio.instances[1].playbackRate, 1.2);
    assert.ok(SCORE_EFFECT_FADE_DURATION_MS > 0);
  } finally {
    pool.dispose();
    globalThis.Audio = originalAudio;
  }
});

test("BGM manager reuses a matching track and crossfades scene changes", async () => {
  assert.ok(BGM_CROSSFADE_MS >= 300 && BGM_CROSSFADE_MS <= 2_000);

  const originalAudio = globalThis.Audio;
  const originalRequestAnimationFrame = globalThis.requestAnimationFrame;
  const originalCancelAnimationFrame = globalThis.cancelAnimationFrame;
  const frames = new Map<number, FrameRequestCallback>();
  let frameId = 0;

  class FakeAudio {
    static readonly instances: FakeAudio[] = [];
    readonly src: string;
    loop = false;
    preload = "";
    volume = 1;
    paused = true;
    playCalls = 0;
    released = false;
    readyState = 1;
    duration = BGM_LOOP_SECONDS + 5;
    readonly listeners: Record<string, () => void> = {};
    currentTime = 0;
    playbackRate = 1;
    preservesPitch = true;

    constructor(src: string) {
      this.src = src;
      FakeAudio.instances.push(this);
    }

    play(): Promise<void> {
      this.paused = false;
      this.playCalls += 1;
      return Promise.resolve();
    }

    pause(): void {
      this.paused = true;
    }

    addEventListener(name: string, listener: () => void): void {
      this.listeners[name] = listener;
    }

    removeAttribute(name: string): void {
      if (name === "src") this.released = true;
    }

    load(): void {}
  }

  globalThis.Audio = FakeAudio as unknown as typeof Audio;
  globalThis.requestAnimationFrame = ((callback: FrameRequestCallback) => {
    const id = ++frameId;
    frames.set(id, callback);
    return id;
  }) as typeof requestAnimationFrame;
  globalThis.cancelAnimationFrame = ((id: number) => {
    frames.delete(id);
  }) as typeof cancelAnimationFrame;

  try {
    const manager = new BgmManager();
    manager.setScene("run");
    manager.configure(true, 0.4);
    assert.equal(FakeAudio.instances.length, 1);

    manager.setScene("run");
    assert.equal(FakeAudio.instances.length, 1, "same source must not create or restart a track");
    assert.equal(FakeAudio.instances[0].playCalls, 1);

    FakeAudio.instances[0].currentTime = 31.5;
    await Promise.resolve();
    manager.setScene("shop");
    assert.equal(FakeAudio.instances.length, 2);
    assert.equal(FakeAudio.instances[1].currentTime, 31.5, "the next track joins at the same bar");
    assert.equal(FakeAudio.instances[0].released, false, "outgoing track stays alive until the next one plays");
    await Promise.resolve();

    const finishAt = performance.now() + BGM_CROSSFADE_MS + 1;
    for (const [id, callback] of [...frames]) {
      frames.delete(id);
      callback(finishAt);
    }
    await Promise.resolve();
    assert.equal(FakeAudio.instances[0].released, true, "outgoing track is released after the fade");
    assert.equal(FakeAudio.instances[1].released, false);

    // A change and back again before the next track has loaded goes on with the one still playing.
    manager.setScene("run");
    manager.setScene("shop");
    assert.equal(FakeAudio.instances[1].released, false);
    assert.equal(FakeAudio.instances[2].released, true);

    // Past the last bar the next pass takes over from the same place.
    FakeAudio.instances[1].currentTime = BGM_LOOP_SECONDS + 0.5;
    FakeAudio.instances[1].listeners.timeupdate();
    assert.equal(FakeAudio.instances.length, 4);
    assert.ok(Math.abs(FakeAudio.instances[3].currentTime - 0.5) < 0.001);
    assert.equal(FakeAudio.instances[1].released, false);
    await Promise.resolve();
    for (const [id, callback] of [...frames]) {
      frames.delete(id);
      callback(performance.now() + BGM_CROSSFADE_MS);
    }
    assert.equal(FakeAudio.instances[1].released, true);

    manager.setScene("defeat");
    const midway = performance.now() + BGM_WIND_DOWN_MS / 2;
    for (const [id, callback] of [...frames]) {
      frames.delete(id);
      callback(midway);
    }
    assert.ok(FakeAudio.instances[3].playbackRate < 0.8, "defeat winds the music down");
    assert.equal(FakeAudio.instances[3].preservesPitch, false);
  } finally {
    globalThis.Audio = originalAudio;
    globalThis.requestAnimationFrame = originalRequestAnimationFrame;
    globalThis.cancelAnimationFrame = originalCancelAnimationFrame;
  }
});

test("WebAudioEffectEngine pre-decodes SFX buffers, plays with pitch/gain, and enforces voice limits", async () => {
  const host = globalThis as unknown as { AudioContext?: unknown };
  const originalAudioContext = host.AudioContext;
  const originalFetch = globalThis.fetch;

  type FakeSource = {
    buffer: unknown;
    playbackRate: { value: number };
    onended: (() => void) | null;
    startedWith: [number, number?] | null;
    stoppedAt: number | null;
    connect: () => void;
    disconnect: () => void;
    start: (when?: number, offset?: number) => void;
    stop: (when?: number) => void;
  };

  const createdSources: FakeSource[] = [];
  let resumeCalls = 0;

  class FakeAudioContext {
    state: AudioContextState = "suspended";
    currentTime = 1.5;
    destination = {};

    resume(): Promise<void> {
      resumeCalls += 1;
      this.state = "running";
      return Promise.resolve();
    }

    createGain() {
      return {
        gain: {
          setValueAtTime: () => undefined,
          linearRampToValueAtTime: () => undefined,
          cancelScheduledValues: () => undefined,
        },
        connect: () => undefined,
        disconnect: () => undefined,
      };
    }

    createDynamicsCompressor() {
      const param = () => ({ value: 0 });
      return { threshold: param(), knee: param(), ratio: param(), attack: param(), release: param(), connect: () => undefined };
    }

    createBuffer(_ch: number, len: number, sr: number) {
      return { duration: len / sr };
    }

    createBufferSource(): FakeSource {
      const src: FakeSource = {
        buffer: null,
        playbackRate: { value: 1 },
        onended: null,
        startedWith: null,
        stoppedAt: null,
        connect: () => undefined,
        disconnect: () => undefined,
        start(when = 0, offset?: number) {
          this.startedWith = [when, offset];
        },
        stop(when = 0) {
          this.stoppedAt = when;
        },
      };
      createdSources.push(src);
      return src;
    }

    decodeAudioData(bytes: ArrayBuffer): Promise<{ duration: number; byteLength: number }> {
      return Promise.resolve({ duration: 0.4, byteLength: bytes.byteLength });
    }
  }

  host.AudioContext = FakeAudioContext;
  globalThis.fetch = (async () =>
    new Response(new Uint8Array([1, 2, 3, 4]), { status: 200 })) as typeof fetch;

  try {
    const engine = new WebAudioEffectEngine();
    assert.equal(engine.isSupported, true);
    engine.configure(true, 0.7);
    engine.unlock();
    assert.ok(resumeCalls >= 1, "unlock should resume suspended AudioContext");
    engine.preload(["/audio/score.mp3"]);
    await new Promise((resolve) => setTimeout(resolve, 15));
    assert.equal(engine.decodedCount, 1);

    const beforeSources = createdSources.length;
    const played1 = engine.play("/audio/score.mp3", {
      groupKey: "score",
      gain: 0.58,
      playbackRate: 1.25,
      voiceLimit: 2,
      startOffsetSeconds: SCORE_EFFECT_START_OFFSET_SECONDS,
      maxDurationMs: SCORE_EFFECT_MAX_DURATION_MS,
      fadeDurationMs: SCORE_EFFECT_FADE_DURATION_MS,
    });
    const played2 = engine.play("/audio/score.mp3", {
      groupKey: "score",
      gain: 0.58,
      playbackRate: 1.4,
      voiceLimit: 2,
    });
    const played3 = engine.play("/audio/score.mp3", {
      groupKey: "score",
      gain: 0.58,
      playbackRate: 1.5,
      voiceLimit: 2,
    });

    assert.equal(played1, true);
    assert.equal(played2, true);
    assert.equal(played3, true);
    assert.equal(createdSources.length - beforeSources, 3);
    assert.equal(createdSources[beforeSources].playbackRate.value, 1.25);
    assert.equal(createdSources[beforeSources].startedWith?.[1], SCORE_EFFECT_START_OFFSET_SECONDS);
    assert.notEqual(createdSources[beforeSources].stoppedAt, null, "oldest voice should be stopped at voiceLimit");
    assert.ok((createdSources[beforeSources].stoppedAt ?? 0) > 1.5, "a voice fades out instead of being cut off");

    engine.stopAll();
    assert.notEqual(createdSources[beforeSources + 2].stoppedAt, null);
  } finally {
    host.AudioContext = originalAudioContext;
    globalThis.fetch = originalFetch;
  }
});

