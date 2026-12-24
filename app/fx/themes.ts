import type { SoundEffect } from "../use-game-audio";
import type { BossId } from "../../lib/game/types";
import type { ReactionId } from "../../lib/game/reactions";
import type { CardColor, JokerId } from "../../lib/game/types";

/** How a burst moves. Each motion has its own emitter in particles.ts. */
export type FxMotion =
  | "flame" | "zap" | "drip" | "shard" | "coin" | "implode"
  | "rainbow" | "circuit" | "slash" | "wave" | "sparks" | "sheets";

export type FxThemeId =
  | "fire" | "volt" | "venom" | "frost" | "gold" | "void"
  | "prism" | "circuit" | "blade" | "splash" | "forge" | "paper";

export interface FxTheme {
  readonly motion: FxMotion;
  readonly colors: readonly string[];
  readonly sound: SoundEffect;
}

export const FX_THEMES: Readonly<Record<FxThemeId, FxTheme>> = {
  fire: { motion: "flame", colors: ["#fff1a8", "#ffb03a", "#ff5a2c", "#b91c2e"], sound: "fx-fire" },
  volt: { motion: "zap", colors: ["#ffffff", "#fff27a", "#ffc928"], sound: "fx-volt" },
  venom: { motion: "drip", colors: ["#e4ff8a", "#7dea4a", "#25a65a", "#a24be0"], sound: "fx-venom" },
  frost: { motion: "shard", colors: ["#ffffff", "#bdf3ff", "#5cc6ff", "#2f78e8"], sound: "fx-frost" },
  gold: { motion: "coin", colors: ["#fff6c4", "#ffd447", "#e08f1c"], sound: "fx-gold" },
  void: { motion: "implode", colors: ["#f1d5ff", "#b06bff", "#5a2bd6", "#1a0b3d"], sound: "fx-void" },
  prism: { motion: "rainbow", colors: ["#ff4f3a", "#ffd447", "#3fd27b", "#4388ff"], sound: "fx-prism" },
  circuit: { motion: "circuit", colors: ["#d9fff6", "#4ff0d0", "#1b9e9a"], sound: "fx-circuit" },
  blade: { motion: "slash", colors: ["#ffffff", "#ffd9e0", "#ff5470"], sound: "fx-blade" },
  splash: { motion: "wave", colors: ["#ffffff", "#8fe9ff", "#3aa0ff"], sound: "fx-splash" },
  forge: { motion: "sparks", colors: ["#ffffff", "#ffd98a", "#ff8a2a", "#c23a1a"], sound: "fx-forge" },
  paper: { motion: "sheets", colors: ["#fff8e4", "#f0d9a8", "#c79a5a"], sound: "fx-paper" },
};

export const SUIT_FX: Readonly<Record<CardColor, FxThemeId>> = {
  red: "fire",
  yellow: "volt",
  green: "venom",
  blue: "frost",
};

/** What bursts when two elements meet: at the card that completes it, then its partner. */
export const REACTION_FX: Readonly<Record<ReactionId, readonly [FxThemeId, FxThemeId]>> = {
  "toxic-blast": ["venom", "fire"],
  "acid-current": ["venom", "volt"],
  overcharge: ["forge", "volt"],
  "chain-bolt": ["volt", "frost"],
  "steam-burst": ["splash", "fire"],
  crystallize: ["frost", "venom"],
};

/** Theme plus a pitch offset in the soundtrack's scale, so no two core sound alike. */
export const MOD_FX: Readonly<Record<JokerId, readonly [theme: FxThemeId, semitones: number]>> = {
  "zero-day": ["void", 0],
  redline: ["fire", 0],
  "blue-buffer": ["frost", 0],
  "green-loop": ["venom", 0],
  "yellow-ticket": ["gold", 0],
  "odd-signal": ["volt", 0],
  "even-signal": ["circuit", 0],
  "cache-hit": ["paper", 0],
  "splash-mode": ["splash", 0],
  "spectrum-analyzer": ["prism", 0],
  "monochrome-monitor": ["circuit", 5],
  "sequence-accelerator": ["volt", 5],
  "full-stack": ["paper", -5],
  "spare-battery": ["volt", -5],
  "last-commit": ["blade", 0],
  "version-control": ["circuit", -5],
  "cmyk-core": ["prism", -5],
  "combo-compiler": ["circuit", 10],
  "hot-swap": ["fire", 5],
  "null-pointer": ["void", -5],
  "pattern-archive": ["paper", 5],
  "discard-furnace": ["forge", 0],
  "deck-sculptor": ["blade", 5],
  "growth-ledger": ["gold", 3],
  "gold-bullion": ["gold", -5],
  "mint-press": ["forge", 5],
  "flush-dividend": ["gold", 7],
  "high-roller": ["gold", 10],
  "crimson-prism": ["fire", -5],
  "straight-reactor": ["volt", 10],
  "overload-forge": ["forge", -5],
  "minimalist-blade": ["blade", -5],
  "chromatic-lens": ["prism", 5],
  "shortcut-bridge": ["splash", 5],
  "pocket-baron": ["void", 5],
  "ace-of-zeros": ["void", -9],
};

/** Backdrop colours: deep, main, accent. */
export type ArenaPalette = readonly [deep: string, main: string, accent: string];

export const ARENA_PALETTES = {
  menu: ["#0b0d10", "#7a2408", "#ff7a1f"],
  route: ["#0a0e11", "#263840", "#4fd0e0"],
  run: ["#0a0e11", "#234048", "#c9641f"],
  breakpoint: ["#120b08", "#6b2a10", "#f2b61c"],
  shop: ["#120d08", "#5c3a14", "#d9a24a"],
  reward: ["#0c0f0d", "#5a4312", "#ffd36b"],
  defeat: ["#08090b", "#23272b", "#5a1f14"],
  "mute-queen": ["#0b0d12", "#3a3f52", "#b9c4d8"],
  "loop-crusher": ["#140a05", "#8a3410", "#ffb03a"],
  "freeze-warden": ["#06121a", "#1c5a78", "#a6ecff"],
  "drain-lord": ["#0a0d08", "#3d1518", "#5fd06a"],
  "mayhem-king": ["#160604", "#b02c0c", "#ffe08a"],
  "null-knight": ["#0a0b10", "#2b3348", "#7d8cff"],
  "hour-reaper": ["#0c0a06", "#4a3a1c", "#ffd98a"],
  "gravity-titan": ["#0b0714", "#3b1f63", "#c08cff"],
  "fog-widow": ["#0b1011", "#3d4c4f", "#d6e6df"],
  "pack-hydra": ["#07120b", "#1f5a34", "#b6f24a"],
} as const satisfies Readonly<Record<string, ArenaPalette>> & Readonly<Record<BossId, ArenaPalette>>;

export type ArenaScene = keyof typeof ARENA_PALETTES;
