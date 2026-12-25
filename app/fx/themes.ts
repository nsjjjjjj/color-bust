import type { SoundEffect } from "../use-game-audio";
import type { BossId } from "../../lib/game/types";
import type { CardColor, CatalystId, JokerId } from "../../lib/game/types";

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

/** What a card's special finish looks and sounds like when it adds its bonus, so the ear tells it from a plain card. */
export const FINISH_FX: Readonly<Record<string, readonly [theme: FxThemeId, sound: SoundEffect]>> = {
  "enhancement-charged": ["volt", "fx-volt"],
  "enhancement-amplified": ["fire", "fx-fire"],
  "enhancement-minted": ["gold", "fx-gold"],
  "enhancement-overclocked": ["forge", "fx-forge"],
  "coating-rekindle": ["fire", "fx-prism"],
  "coating-growth": ["venom", "fx-venom"],
  "coating-volatile": ["void", "fx-void"],
  "coating-heatsink": ["frost", "fx-frost"],
  "coating-gilt": ["gold", "fx-gold"],
};

/** Theme plus a pitch offset in the soundtrack's scale, so no two core sound alike. */
export const MOD_FX: Readonly<Record<JokerId, readonly [theme: FxThemeId, semitones: number]>> = {
  "zero-day": ["fire", 3],
  redline: ["fire", 0],
  "blue-buffer": ["frost", 0],
  "green-loop": ["venom", 0],
  "yellow-ticket": ["gold", 0],
  "odd-signal": ["volt", 0],
  "even-signal": ["circuit", 0],
  "cache-hit": ["void", 3],
  "splash-mode": ["splash", 0],
  "spectrum-analyzer": ["prism", 0],
  "monochrome-monitor": ["blade", 3],
  "sequence-accelerator": ["volt", 5],
  "full-stack": ["forge", 3],
  "spare-battery": ["volt", -5],
  "last-commit": ["fire", 7],
  "version-control": ["prism", 3],
  "cmyk-core": ["prism", -5],
  "combo-compiler": ["forge", 7],
  "hot-swap": ["prism", 7],
  "null-pointer": ["void", -5],
  "pattern-archive": ["paper", 5],
  "discard-furnace": ["forge", 0],
  "deck-sculptor": ["blade", 5],
  "growth-ledger": ["frost", 3],
  "gold-bullion": ["gold", -5],
  "mint-press": ["gold", 3],
  "flush-dividend": ["gold", 7],
  "high-roller": ["gold", 10],
  "crimson-prism": ["fire", -5],
  "straight-reactor": ["blade", 0],
  "overload-forge": ["forge", -5],
  "minimalist-blade": ["blade", -5],
  "chromatic-lens": ["prism", 5],
  "shortcut-bridge": ["void", 7],
  "pocket-baron": ["void", 5],
  "ace-of-zeros": ["void", -9],
  "spark-hound": ["volt", 3],
  "chain-spider": ["circuit", 7],
  "thunder-bull": ["volt", -9],
  "plague-rat": ["venom", 5],
  "kettle-genie": ["splash", -5],
  "storm-eel": ["volt", 7],
  "acid-snail": ["venom", -5],
  "crystal-hedgehog": ["frost", 5],
  "ash-golem": ["fire", -9],
  "chain-dragon": ["fire", 10],
  "prism-moth": ["prism", 10],
  "reaction-glutton": ["forge", 10],
  "coin-chemist": ["gold", -9],
  "coat-smith": ["forge", -9],
  "wax-fairy": ["fire", 5],
  "catalyst-ghost": ["void", 10],
  "still-monk": ["paper", 10],
  "echo-bell": ["gold", 5],
  "imp-stoker": ["fire", 3],
  "twin-piston": ["forge", 5],
  "last-train": ["forge", -7],
  "gilt-parrot": ["gold", 0],
  "ember-fox": ["fire", 7],
  "tide-drummer": ["splash", 3],
  "moss-giant": ["venom", -3],
  "storm-cat": ["volt", 10],
  "lucky-seven": ["gold", 10],
  "mirror-cog": ["prism", 3],
  maestro: ["prism", 0],
  ringleader: ["blade", 3],
  "scrap-shark": ["blade", -3],
  "perpetual-engine": ["circuit", 5],
  "venom-brewer": ["venom", 7],
  "night-owl": ["void", 3],
  "ash-collector": ["fire", -7],
  "cell-vat": ["venom", 3],
  "medicine-rack": ["paper", 3],
  distiller: ["volt", -3],
  "eternal-flask": ["gold", -7],
  "catalyst-scholar": ["paper", -3],
  "frost-emperor": ["frost", -5],
  "jackpot-gauge": ["volt", 9],
  "loaded-gear": ["forge", -3],
  "demolition-hammer": ["forge", 9],
  "cell-doubler": ["venom", 10],
  "twin-mirror": ["prism", -3],
  "critical-break": ["blade", 7],
  "cracked-boiler": ["fire", 9],
  "pattern-professor": ["paper", 0],
};

/** What each catalyst turns into as it is used up. */
export const CATALYST_FX: Readonly<Record<CatalystId, FxThemeId>> = {
  "low-pulse": "splash",
  "precision-glass": "blade",
  "first-signal": "fire",
  "crimson-focus": "fire",
  "prism-surge": "prism",
  "color-overdrive": "prism",
  "echo-chamber": "gold",
  "final-spark": "volt",
  "chain-fuse": "forge",
  "venom-vial": "venom",
  "furnace-door": "fire",
  "pressure-valve": "forge",
  "mold-press": "gold",
  "fuel-spray": "splash",
  "heat-spray": "fire",
  "mint-spray": "gold",
  "critical-spray": "volt",
  "element-bath": "prism",
  "purge-bomb": "forge",
  "twin-crucible": "void",
  "echo-flask": "void",
  "core-seed": "circuit",
  "gold-press": "gold",
  "pattern-blueprint": "paper",
  "black-sun": "fire",
  "plating-forge": "prism",
  "core-mold": "forge",
  "coat-gilt": "gold",
  "coat-heatsink": "fire",
  "coat-bounty": "gold",
  "coat-conductive": "volt",
  "coat-rekindle": "fire",
  "coat-growth": "circuit",
  "coat-volatile": "void",
  "coat-trigger": "forge",
  "coat-settling": "frost",
  "coat-salvage": "paper",
  "coat-lucky": "venom",
};

/** The suit most of the scoring cards share, or all four together when none leads. */
export function leadingTheme(cards: readonly { readonly color: CardColor }[]): FxThemeId {
  const counts = new Map<CardColor, number>();
  for (const { color } of cards) counts.set(color, (counts.get(color) ?? 0) + 1);
  const [first, second] = [...counts].sort((a, b) => b[1] - a[1]);
  return first && first[1] > (second?.[1] ?? 0) ? SUIT_FX[first[0]] : "prism";
}

/** Backdrop colours: deep, main, accent. */
export type ArenaPalette = readonly [deep: string, main: string, accent: string];

export const ARENA_PALETTES = {
  menu: ["#26130c", "#7a2408", "#ff7a1f"],
  route: ["#142228", "#263840", "#4fd0e0"],
  run: ["#132329", "#234048", "#c9641f"],
  breakpoint: ["#29160d", "#6b2a10", "#f2b61c"],
  shop: ["#261b10", "#5c3a14", "#d9a24a"],
  reward: ["#241e0f", "#5a4312", "#ffd36b"],
  defeat: ["#16181c", "#23272b", "#5a1f14"],
  "mute-queen": ["#1a1d29", "#3a3f52", "#b9c4d8"],
  "loop-crusher": ["#2b160b", "#8a3410", "#ffb03a"],
  "freeze-warden": ["#0f2433", "#1c5a78", "#a6ecff"],
  "drain-lord": ["#182114", "#3d1518", "#5fd06a"],
  "mayhem-king": ["#2e100b", "#b02c0c", "#ffe08a"],
  "null-knight": ["#161926", "#2b3348", "#7d8cff"],
  "hour-reaper": ["#241e12", "#4a3a1c", "#ffd98a"],
  "gravity-titan": ["#1c122e", "#3b1f63", "#c08cff"],
  "fog-widow": ["#1a2426", "#3d4c4f", "#d6e6df"],
  "pack-hydra": ["#112618", "#1f5a34", "#b6f24a"],
} as const satisfies Readonly<Record<string, ArenaPalette>> & Readonly<Record<BossId, ArenaPalette>>;

export type ArenaScene = keyof typeof ARENA_PALETTES;

function parseHex(hex: string): readonly [number, number, number] {
  const n = Number.parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function toHex(r: number, g: number, b: number): string {
  const byte = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0");
  return `#${byte(r)}${byte(g)}${byte(b)}`;
}

/** Mid-tone tint per scene for browser chrome, safe-area fills, and theme-color. */
export function sceneEdgeColor(scene: ArenaScene): string {
  const [deep, main] = ARENA_PALETTES[scene];
  const [dr, dg, db] = parseHex(deep);
  const [mr, mg, mb] = parseHex(main);
  const t = 0.45;
  return toHex(dr + (mr - dr) * t, dg + (mg - dg) * t, db + (mb - db) * t);
}

export const MENU_EDGE_COLOR = sceneEdgeColor("menu");
