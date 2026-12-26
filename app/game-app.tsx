"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import {
  buyDeckWork,
  buyShopOffer,
  chooseStarterMod,
  claimRoundReward,
  createPlayableRun,
  discardCards,
  leaveShop,
  playHand,
  rerollShop,
  moveCore,
  sellJoker,
  sellCatalyst,
  goEndless,
  isEndless,
  setHotSwapColor,
  skipRound,
  startRound,
  takePackChoices,
  spendCatalyst,
  type BossRewardChoice,
} from "../lib/game/engine";
import { HEAT_LEVELS, MAX_HEAT, deckAfter, deckOf } from "../lib/game/decks";
import { CATALYSTS, CATALYST_IDS, catalystBlock, catalystReach } from "../lib/game/catalysts";
import { COATING_IDS, COATINGS } from "../lib/game/coatings";
import { evaluateHand } from "../lib/game/hands";
import { bestTable, planReactions, reactionHints } from "../lib/game/plan";
import { activeBoss, bossForStage, isMutedBy } from "../lib/game/bosses";
import {
  CARD_COLORS,
  HAND_RULES,
  JOKER_CATALOG,
  ROUND_INFO,
  RULESET_VERSION,
  SKIP_TAG_CATALOG,
  JOKER_IDS,
  skipTagForRound,
} from "../lib/game/constants";
import { PLATINGS } from "../lib/game/jokers";
import { BLAST_CHAIN, REACTIONS } from "../lib/game/reactions";
import { buildScoreEvents, isBlast, type ScoreEvent } from "../lib/game/score-events";
import { HAND_TYPES } from "../lib/game/types";
import { upgradeRun } from "../lib/game/upgrade-run";
import { rulesOf, VOUCHER_IDS } from "../lib/game/vouchers";
import type {
  CardColor,
  CatalystId,
  DeckId,
  DeckWorkShopOffer,
  GameCard,
  JokerId,
  HandType,
  RunState,
  ScoreBreakdown,
  ShopOffer,
} from "../lib/game/types";
import type { SubmitLeaderboardResponse, UserProfile } from "../lib/server/contracts";
import { loadAccount, logOut, playerHeader, type Account } from "../lib/ui/account";
import { CloudConflict, CloudRuns, SignedOut, continues, isOver, reconcile, stateKey } from "../lib/ui/cloud-run";
import {
  flushSyncQueue,
  getLocalSetting,
  listLocalRuns,
  saveLocalRun,
  setLocalSetting,
  subscribeConnectivity,
} from "../lib/offline";
import {
  readHandSort,
  sortHand,
  type HandSort,
} from "../lib/ui/hand-order";
import { DIAL_BURST, blowTier, dialHeat, overrunTime } from "../lib/ui/dial";
import { guideCue } from "../lib/ui/guide-cue";
import { NEW_PROGRESS, mergeProgress, progressAfter, readProgress, type Progress } from "../lib/ui/progress";
import { useFullscreen } from "../lib/ui/use-fullscreen";
import { AccountModal } from "./components/account-modal";
import { EffectText } from "./components/card-info";
import { CollectionView } from "./components/collection-view";
import { DeckSelect, deckBackPath } from "./components/deck-select";
import { DeckInspector, HandGuide, ShortcutGuide } from "./components/game-reference";
import { ShopView } from "./components/shop-view";
import type { RunFramePhase } from "./components/game-side-panels";
import { HandView, PlayedCardsView, SUBMIT_FLIGHT_MS, SUBMIT_STEP_MS } from "./components/hand-view";
import { Lobby, type RunSummary } from "./components/lobby";
import { Modal } from "./components/modal";
import { RunFrame } from "./components/run-frame";
import { capsulePath, catalystArtPath, coatingArtPath, digitPath, modArtPath, packArtPath, patternArtPath, voucherArtPath } from "./components/pixel-art";
import { DISCARD_FLIGHT_MS, DISCARD_STEP_MS, ReactionSum, ReactionTable } from "./components/reaction-table";
import { NO_PICKS, type Picks } from "./components/card-drag";
import { CardPicker } from "./components/card-picker";
import { RouteView } from "./components/route-view";
import { RoundRewardView } from "./components/round-reward-view";
import { LeaderboardView } from "./components/social-views";
import { DEFAULT_SPEED, isScoreSpeed, SCORE_SPEEDS, SettingsModal, type ScoreSpeed } from "./components/settings-modal";
import { StarterDraftModal } from "./components/starter-draft-modal";
import { BossIntro } from "./components/boss-intro";
import { BossPortrait } from "./components/route-art";
import { boxOf, burnAway, flyCopy, flyPicture, flyToken, jolt, leaveFrom, offscreen, punch, stamp, stretch, type ScoreTone } from "./fx/flights";
import { COLLIDE_MS, FxStage, fx } from "./fx/stage";
import { FINISH_FX, CATALYST_FX, FX_THEMES, MOD_FX, SUIT_FX, leadingTheme, type ArenaScene } from "./fx/themes";
import {
  tuneForStage,
  climbRate,
  useGameAudio,
  type AudioScene,
  type EffectPlaybackOptions,
  type SoundEffect,
} from "./use-game-audio";

type View = "lobby" | "decks" | "game" | "leaderboard" | "collection";
type StartChoice = { readonly mode: RunState["mode"]; readonly deckId: DeckId; readonly heat?: number };
type UtilityModal = "hands" | "deck" | "shortcuts" | null;
type ScorePlayback = {
  readonly key: number;
  readonly breakdown: ScoreBreakdown;
  readonly cards: readonly GameCard[];
  /** The place of each card on the table. */
  readonly slots: readonly number[];
  readonly handBefore: readonly GameCard[];
  /** The rack as it was when the hand was played. */
  readonly heldBefore: Pick<RunState, "jokers" | "catalysts" | "handLevels">;
  readonly drawPileBefore: readonly GameCard[];
  readonly discardPileBefore: readonly GameCard[];
  readonly events: readonly ScoreEvent[];
  readonly roundScoreBefore: number;
  readonly eventIndex: number;
  readonly phase: "moving" | "scoring" | "transferring" | "discarding";
};
type DiscardPlayback = {
  readonly key: number;
  readonly sourceRunId: string;
  readonly sourceActionCount: number;
  readonly cardIds: readonly string[];
  readonly discardedCount: number;
  readonly nextState: RunState;
};

type AftermathFeedback = {
  readonly key: number;
  readonly draws: number;
  readonly discards: number;
  readonly poison: number;
  readonly settled: readonly number[];
  readonly volatileBroken: number;
};

const BASE_HAND_LEVELS = Object.fromEntries(
  Object.keys(HAND_RULES).map((handType) => [handType, 1]),
) as RunState["handLevels"];

const ROUND_LABEL: Record<RunState["round"], string> = {
  small: ROUND_INFO.small.name,
  surge: ROUND_INFO.surge.name,
  big: ROUND_INFO.big.name,
  boss: ROUND_INFO.boss.name,
};

function isRunState(value: unknown): value is RunState {
  if (!value || typeof value !== "object") return false;
  const run = value as Partial<RunState>;
  return run.version === 1 && typeof run.runId === "string" && Array.isArray(run.hand) && typeof run.phase === "string";
}

/** Notes the state this device and the account last agreed on. */
function rememberShared(playerId: string, run: RunState): void {
  setLocalSetting("cloudRun", `${playerId}:${stateKey(run)}`).catch(() => undefined);
}

function isTypingTarget(target: EventTarget | null): boolean {
  return target instanceof HTMLInputElement
    || target instanceof HTMLTextAreaElement
    || target instanceof HTMLSelectElement
    || (target instanceof HTMLElement && target.isContentEditable);
}

function formatScoreEventValue(event: ScoreEvent | null): string {
  if (!event) return "";
  if (event.type === "final-score") return event.currentTotal.toLocaleString();
  if (event.multiplierMode === "base") {
    return `연료 ${event.value?.toLocaleString() ?? 0} × 온도 ${event.multiplier ?? 0}`;
  }

  const parts: string[] = [];
  if (event.value !== undefined) {
    const unit = event.operation === "set-score" ? "출력" : "연료";
    parts.push(`${unit} ${event.value >= 0 ? "+" : ""}${event.value.toLocaleString()}`);
  }
  if (event.multiplierMode === "additive" && event.multiplier !== undefined) {
    parts.push(`온도 ${event.multiplier >= 0 ? "+" : ""}${event.multiplier}`);
  } else if (event.multiplierMode === "multiplicative" && event.multiplier !== undefined) {
    parts.push(`온도 ×${event.multiplier.toFixed(2).replace(/0+$/, "").replace(/\.$/, "")}`);
  }
  if (event.reward !== undefined) {
    parts.push(`${event.reward >= 0 ? "+" : ""}${event.reward}¢`);
  }
  return parts.join(" · ") || "확인";
}

function isMultiplierSpikeEvent(event: ScoreEvent | null | undefined): boolean {
  if (!event) return false;
  if (event.operation === "multiply-score" && (event.multiplier ?? 1) > 1) return true;
  if (event.multiplierMode === "additive" && (event.multiplier ?? 0) >= 4) return true;
  return false;
}

/** The beat everything holds before a chain bonus lands. */
const HIT_STOP_MS = 80;
/** How long a strong card holds the field at normal speed. */
const FIELD_MS = 1050;
/** Gap between two crystal collisions when a cleared round overflows. */
const OVERFLOW_STEP_MS = 230;
/** Cards move about 50ms apart; one sound for every third runs on as a single sweep instead of a stutter. */
const CARDS_PER_SOUND = 3;
/** While a sum runs into the output, the numbers are wrung this often. */
const POUR_BEAT_MS = 115;
/** From this step on a hand is as wild as its steps alone can make it. */
const CHAIN_PEAK = 12;
/** Every step of a hand comes a little sooner than the one before, down to a share of the first. */
const TEMPO = { step: 0.925, least: 0.27, shortest: 95 };
const tempoAt = (step: number) => Math.max(TEMPO.least, TEMPO.step ** Math.max(0, step));

function shellQuery(selector: string): Element | null {
  return document.querySelector(`.deck-game-shell ${selector}`);
}

/** A picked card lies on the table; the hand only keeps its empty place. */
function handCardElement(cardId: string): HTMLElement | null {
  const id = CSS.escape(cardId);
  return document.querySelector<HTMLElement>(`.deck-game-shell .rp-pick[data-pick-id="${id}"]`)
    ?? document.querySelector<HTMLElement>(`.deck-game-shell .deck-hand-card[data-card-id="${id}"]`);
}

function playedCardElement(cardId: string): Element | null {
  return shellQuery(`.deck-played-card[data-card-id="${CSS.escape(cardId)}"]`);
}

/** The chain bonus: everything freezes, then the whole table takes the blow. */
function showChainBurst(event: ScoreEvent, playEffect: (name: SoundEffect, options?: EffectPlaybackOptions) => void): void {
  const chain = event.chain ?? BLAST_CHAIN;
  fx.hitStop(HIT_STOP_MS, () => {
    playEffect("chain-burst", { playbackRate: Math.max(0.82, 1.06 - chain * 0.03), maxVoices: 1 });
    const table = shellQuery(".deck-played-layout");
    fx.hit({ shake: Math.min(1, 0.6 + chain * 0.08), surge: 1, theme: "forge", from: table, power: 2 });
    fx.hit({ shake: 0, surge: 1, color: "#ffd36b", theme: "fire", from: table, power: 1.6 });
  });
}

/** Two elements meet between their cards: a few sparks and a murmur, or, at the end of the longest chains, an explosion. */
function showReaction(event: ScoreEvent, card: GameCard | undefined, blast: boolean, playEffect: (name: SoundEffect, options?: EffectPlaybackOptions) => void): void {
  const reaction = REACTIONS.find(({ id }) => id === event.sourceEffectId);
  if (!reaction || !card) return;
  const link = (event.chain ?? 1) - 1;
  const source = playedCardElement(card.id);
  const partner = event.partnerCardId ? playedCardElement(event.partnerCardId) : null;
  const met = reaction.colors.find((color) => color !== card.color) ?? card.color;
  if (!blast) {
    if (partner) {
      fx.send(source, partner, SUIT_FX[card.color], 6);
      fx.send(partner, source, SUIT_FX[met], 6);
      punch(partner.querySelector(".number-card"), 0.5);
    } else {
      // What was left on the table lies under the card.
      fx.hit({ shake: 0, surge: 0.1, theme: SUIT_FX[met], from: source, power: 0.7 });
    }
    playEffect(`reaction-${reaction.id}`, { gain: 0.3, maxVoices: 2 });
    return;
  }
  fx.detonate({
    reaction: reaction.id,
    card: source,
    partner,
    others: [...document.querySelectorAll(".deck-game-shell .deck-played-card")].filter((element) => element !== source && element !== partner),
    themes: [SUIT_FX[card.color], SUIT_FX[met]],
    power: 1 + link * 0.6,
  }, () => playEffect(`reaction-${reaction.id}`, { semitoneOffset: link, gain: Math.min(1.35, 0.8 + link * 0.1), maxVoices: 3 }));
}

const CURRENT_CORE = ".modifier-rail-slot-current:not(.rp-trophy-card)";

/** The thing on the table that a scoring step comes from. A core answers for itself, even when a card set it off; a card sent back gives its own once more. */
function scoreSource(event: ScoreEvent): Element | null {
  return (event.sourceKind === "mod" && !event.again && shellQuery(CURRENT_CORE))
    || (event.sourceCardId && (playedCardElement(event.sourceCardId) ?? handCardElement(event.sourceCardId)))
    || (event.sourceKind === "trophy" && shellQuery(".rp-trophy-card"))
    || (event.sourceKind === "table" && shellQuery(".rp-table-poison"))
    || shellQuery(".deck-played-layout");
}

/** Stamps what a step gave onto its source and hits the box that counts it in the same instant. */
function punchScore(event: ScoreEvent, step: number, pace: number, growth = 0, blast = false): void {
  // The board on the left answers to what the step is worth against the goal, not to how many steps ran.
  const weight = Math.min(1.2, Math.sqrt(Math.max(0, growth)));
  const chips = shellQuery(".rg-fuel");
  const heat = shellQuery(".rg-heat");
  const build = Math.min(1, step / CHAIN_PEAK);
  const from = scoreSource(event);
  const values: (readonly [string, ScoreTone])[] = [];
  const multiplied = event.multiplierMode === "multiplicative";
  if (event.value && event.operation !== "set-score") {
    values.push([`+${event.value.toLocaleString()}`, "chips"]);
    punch(chips, 0.45 + build * 0.35 + weight * 0.5);
    if (weight > 0.25) jolt(chips, weight, "#58b7ff");
  }
  if (event.multiplier) {
    values.push(multiplied ? [`×${Number(event.multiplier.toFixed(2))}`, "xmult"] : [`+${event.multiplier}`, "mult"]);
    if (multiplied) stretch(heat, 0.55 + weight * 0.5);
    else punch(heat, 0.5 + build * 0.35 + weight * 0.4);
    if (weight > 0.25 || multiplied) jolt(heat, Math.max(weight, multiplied ? 0.5 : 0), "#ff5a2a");
  }
  // The sum beside them takes the step in at once, and is wrung the harder the more it gained.
  if (event.value || event.multiplier) stretch(shellQuery(".rg-total b"), 0.2 + build * 0.35 + weight * 0.8);
  // A long run shakes the panel harder and harder, however little each step is worth.
  if (build > 0.4 && weight <= 0.45) jolt(shellQuery(".rg-mix"), (build - 0.3) * 0.6);
  if (weight > 0.45) {
    jolt(shellQuery(".rg-mix"), weight * 0.7);
    // A single step worth a third of the goal is felt by the whole screen.
    fx.hit({ shake: growth >= 0.33 ? 0.5 + weight * 0.15 : 0.1, surge: weight * 0.6, color: "#ffb03a" });
    fx.flare(shellQuery(".rg-mix"), "fire", weight);
  }
  if (event.reward) values.push([`+${event.reward}¢`, "coins"]);
  if (event.operation === "set-base" || !from) return;
  const core = event.sourceKind === "mod" && !event.again;
  if (event.again) {
    // The core throws the card back into the fire.
    const sender = shellQuery(CURRENT_CORE);
    stretch(sender?.querySelector(".modifier-rail-slot-sprite"), 0.7);
    fx.send(sender, from, MOD_FX[event.sourceEffectId as JokerId]?.[0] ?? "forge", 7);
    stretch(from.querySelector(".number-card"), 0.7 + build * 0.3);
  }
  if (core) {
    stretch(from.querySelector(".modifier-rail-slot-sprite") ?? from, 0.55 + weight * 0.6);
    fx.send(from, event.multiplier ? heat : event.value ? chips : null, MOD_FX[event.sourceEffectId as JokerId]?.[0] ?? "circuit", 5 + Math.round(weight * 14));
  }
  // Strong catalysts and coatings act on the whole field; a strong core still shows its number on itself.
  const field = event.sourceKind === "mod" ? 0 : fieldStrength(event);
  // An explosion is loud, so what it gave is stamped larger and stays until the smoke thins.
  stamp(field ? shellQuery(".deck-played-layout") ?? from : from, values, { duration: Math.max(320, (field || blast || core ? 980 : 680) * pace), big: field > 0 || (blast && event.sourceEffectId === "chain-burst"), size: (blast || core ? 1.35 : event.again ? 1.15 : 1) * (1 + build * 0.2) });
  if (!core && !event.again) punch(from.querySelector(".number-card") ?? from, multiplied ? 1.1 : 0.6 + build * 0.3);
  if (field === 1) document.querySelectorAll(".deck-game-shell .deck-played-card .number-card").forEach((card, index) => window.setTimeout(() => punch(card, 0.5), 90 + index * 45));
  const wallet = shellQuery(".rg-wallet");
  if (event.reward && wallet) flyToken(`+${event.reward}¢`, from, wallet, { duration: 420, arc: 60 });
}

/** How long a sum stands before it runs into the output. */
const STAND_MS = [260, 320, 420, 480, 620, 800];
const verdictTime = (tier: number) => (tier >= 2 ? HIT_STOP_MS * (tier - 1) : 0) + STAND_MS[tier];

/** The sum is complete: how hard that hits depends on how much of the goal it covers. */
function showVerdict(scoring: readonly GameCard[], tier: number, playEffect: (name: SoundEffect, options?: EffectPlaybackOptions) => void): () => void {
  const sum = shellQuery(".rg-total b");
  const board = shellQuery(".rg-mix");
  const theme = leadingTheme(scoring);
  let live = true;
  const blow = () => {
    if (!live) return;
    stretch(sum, 0.4 + tier * 0.2);
    if (tier > 0) fx.flare(board, tier < 3 ? theme : "fire", 0.5 + tier * 0.4);
    if (tier === 2) fx.hit({ shake: 0.6, surge: 0.8, color: "#ffe9a8", theme, from: board, power: 1.6 });
    if (tier < 3) return;
    // The whole goal at once: the pressure has to go somewhere. How the reactor takes it shows when the sum runs in.
    fx.hit({ shake: 0.4 + tier * 0.1, surge: 1, theme: "forge", from: board, power: 0.8 + tier * 0.4 });
    fx.steam(board, tier - 2);
    playEffect("chain-burst", { gain: 0.8, playbackRate: 1.06 - (tier - 3) * 0.08, maxVoices: 1 });
    jolt(board, 1 + (tier - 3) * 0.2, "#ff6a1f");
    // Every core on the rack answers, one after the other.
    document.querySelectorAll(".deck-game-shell .modifier-rail-slot-sprite").forEach((core, index) => window.setTimeout(() => stretch(core, 0.5 + (tier - 3) * 0.2), 120 + index * 70));
  };
  if (tier >= 2) fx.hitStop(HIT_STOP_MS * (tier - 1), blow);
  else blow();
  return () => { live = false; };
}

/** How hot a hand runs while it still adds up, 0 to 5. An ordinary one never heats up at all. */
const rageOf = (total: number, target: number) => Math.max(0, blowTier(total, target) - 1) + (total >= target * 15 ? 1 : 0);

/** The step that carries the round over its goal: a beat of silence, then the board catches fire. */
function showIgnition(playEffect: (name: SoundEffect, options?: EffectPlaybackOptions) => void): void {
  fx.hitStop(HIT_STOP_MS, () => {
    const board = shellQuery(".rg-mix");
    playEffect("critical-sign", { maxVoices: 1 });
    fx.hit({ shake: 0.6, surge: 1, theme: "forge", from: board, power: 1.8 });
    fx.flare(board, "fire", 1.6);
    jolt(board, 1.1, "#ff6a1f");
  });
}

/** Strong cards act on the whole field instead of on themselves; 0 leaves the field alone. */
function fieldStrength({ sourceKind, sourceEffectId }: ScoreEvent): number {
  const rarity = sourceKind === "mod"
    ? JOKER_CATALOG[sourceEffectId as JokerId]?.rarity
    : sourceKind === "catalyst"
      ? CATALYSTS[sourceEffectId as CatalystId]?.rarity
      : sourceEffectId === "coating-volatile" ? COATINGS.volatile.rarity : null;
  return rarity === "legendary" ? 1 : rarity === "rare" ? 0.6 : 0;
}

/** Plays the visual side of one scoring step: particles, backdrop, and shake. */
function showScoreImpact(event: ScoreEvent, card: GameCard | undefined, step: number, pace: number): void {
  const build = Math.min(1, step / CHAIN_PEAK);
  const heldSource = event.sourceCardId
    ? shellQuery(`.deck-hand-card[data-card-id="${CSS.escape(event.sourceCardId)}"] .number-card`)
    : null;
  const source = shellQuery(".deck-played-card.is-source .number-card") ?? heldSource;
  const multiplied = event.operation === "multiply-score";
  const weight = multiplied ? 0.25 : event.operation === "add-multiplier" ? 0.24 : 0.13;
  const shake = weight + build * 0.12;
  if (event.sourceKind === "table") {
    const origin = shellQuery(".rp-table-poison") ?? shellQuery(".deck-played-layout");
    fx.hit({ shake: shake + 0.08, theme: "venom", from: origin, power: 1.4 });
    return;
  }
  const field = fieldStrength(event);
  if (event.sourceKind === "mod" && !event.again) {
    const [theme] = MOD_FX[event.sourceEffectId as JokerId] ?? ["circuit"];
    // Of the cores only a legendary one that multiplies is felt by the whole screen.
    fx.hit({ shake: multiplied && field === 1 ? 0.55 : shake + 0.06, theme, from: scoreSource(event), power: multiplied || field ? 2 : 1.4 });
    return;
  }
  if (event.sourceKind === "trophy") {
    fx.hit({ shake: shake + 0.06, theme: "gold", from: source ?? shellQuery(".deck-played-layout"), power: 1.2 });
    return;
  }
  if (event.sourceKind === "catalyst") {
    const theme = CATALYST_FX[event.sourceEffectId as CatalystId] ?? "prism";
    if (field === 1) fx.cast(theme, FIELD_MS * pace, 0.7);
    else fx.hit({ shake: shake + 0.12, theme, from: shellQuery(".deck-played-layout"), power: 1.6 });
    return;
  }
  if (card) {
    const theme = FINISH_FX[event.sourceEffectId ?? ""]?.[0] ?? SUIT_FX[card.color];
    fx.hit({ shake, theme, from: source, power: 0.75 + build * 0.7 + (event.type === "card-effect" ? 0.4 : 0) });
    return;
  }
  fx.hit({ shake, color: "#ffffff" });
}

/** A card the boss switched off: it belongs to the pattern but brings nothing. */
const isMutedStep = (event: ScoreEvent) => event.type === "card-score" && event.value === 0;

const coreSlot = (instanceId: string) => shellQuery(`[data-core-id="${CSS.escape(instanceId)}"]`);

/** Everything a catalyst changed for good answers where it stands: cards, cores, levels, money. */
function showForged(before: RunState, after: RunState): void {
  after.hand.forEach((card, index) => {
    const was = before.hand.find(({ id }) => id === card.id);
    if (!was || (was.rank === card.rank && was.color === card.color && was.enhancement === card.enhancement && was.coating === card.coating)) return;
    window.setTimeout(() => {
      const element = handCardElement(card.id);
      stretch(element?.querySelector(".number-card") ?? element, 0.9);
      fx.hit({ shake: 0, surge: 0.1, theme: SUIT_FX[card.color], from: element, power: 0.9 });
    }, index * 55);
  });
  for (const core of after.jokers) {
    const was = before.jokers.find(({ instanceId }) => instanceId === core.instanceId);
    if (was && was.plating === core.plating && (was.counter ?? 0) >= (core.counter ?? 0)) continue;
    const slot = coreSlot(core.instanceId);
    const plated = was?.plating !== core.plating;
    stretch(slot?.querySelector(".modifier-rail-slot-sprite"), plated || !was ? 1.1 : 0.6);
    fx.hit({ shake: 0, surge: 0.2, theme: core.plating === "redhot" ? "fire" : core.plating === "brass" || !was ? "gold" : MOD_FX[core.jokerId][0], from: slot, power: plated || !was ? 2 : 0.8 });
    if (was && plated) {
      const { chips, multiplier, xMultiplier } = PLATINGS[core.plating!];
      if (slot) stamp(slot, [chips ? [`+${chips}`, "chips"] : multiplier ? [`+${multiplier}`, "mult"] : [`×${xMultiplier}`, "xmult"]], { duration: 1200, size: 1.4 });
    }
  }
  const raised = HAND_TYPES.filter((type) => after.handLevels[type] > before.handLevels[type]);
  const board = shellQuery(".rg-mix");
  if (raised.length && board) {
    const gain = after.handLevels[raised[0]] - before.handLevels[raised[0]];
    stamp(board, [[raised.length > 1 ? `모든 패턴 Lv+${gain}` : `${HAND_RULES[raised[0]].name} Lv+${gain}`, "coins"]], { duration: 1300, size: 0.72 });
    fx.flare(board, "gold", raised.length > 1 ? 1.4 : 0.8);
  }
}

/** A core hands something over: sparks run from it to what it gave. */
function showGift(run: RunState, giver: JokerId, catalyst: CatalystId | undefined): void {
  const core = run.jokers.find(({ jokerId }) => jokerId === giver);
  const slot = core && coreSlot(core.instanceId);
  if (!slot || !catalyst) return;
  const gift = shellQuery(`[data-catalyst="${catalyst}"]`);
  stretch(slot.querySelector(".modifier-rail-slot-sprite"), 0.9);
  fx.send(slot, gift, MOD_FX[giver][0], 14);
  stretch(gift?.querySelector(".modifier-rail-slot-sprite"), 0.8);
}

/** What a hand did to the run itself, shown once its score has settled. */
function showHandAfter(before: ScorePlayback["heldBefore"], after: RunState, playEffect: (name: SoundEffect, options?: EffectPlaybackOptions) => void): void {
  if (before.jokers.some(({ jokerId, instanceId }) => jokerId === "cracked-boiler" && !after.jokers.some((core) => core.instanceId === instanceId))) {
    const from = shellQuery(".modifier-rail-section");
    playEffect("chain-burst", { gain: 0.8, maxVoices: 1 });
    fx.hit({ shake: 0.6, surge: 1, theme: "fire", from, power: 2.4 });
  }
  // The rail has to show the new cards before anything can point at them.
  requestAnimationFrame(() => {
    showForged({ ...after, ...before }, after);
    showGift(after, "distiller", after.catalysts.find((id) => !before.catalysts.includes(id)));
  });
}

/** How long a scoring step stays before the next one, at normal speed. */
function scoreEventHold(events: readonly ScoreEvent[], index: number, target: number): number {
  const event = events[index];
  if (!event) return 200;
  if (isMutedStep(event)) return 560;
  // The pattern and its base are not part of the run.
  const step = Math.max(0, index - 2);
  const tempo = tempoAt(step);
  // After a long run one breath of silence, then the sum lands.
  const breath = events[index + 1]?.type === "final-score" ? 120 + Math.min(1, step / CHAIN_PEAK) * 200 : 0;
  // An explosion needs room to go off; any other reaction is a step like the rest.
  if (isBlast(events, index)) return event.sourceEffectId === "chain-burst" ? HIT_STOP_MS + 800 : 640;
  if (event.type === "final-score") return verdictTime(blowTier(event.value ?? 0, target));
  const field = fieldStrength(event);
  if (field && event.sourceKind !== "mod") return FIELD_MS * (0.55 + field * 0.3) * Math.max(0.5, tempo) + breath;
  if (event.type === "hand-detected" || event.type === "base-score") return 400;
  const hold = event.operation === "multiply-score" ? 520 : isMultiplierSpikeEvent(event) ? 440 : 380;
  return Math.max(TEMPO.shortest, hold * tempo) + breath;
}

/** `share` is what the round's output comes to against the goal. */
function scoreTransferDuration(total: number, share: number): number {
  const magnitude = Math.abs(total);
  const base = magnitude <= 250 ? 520 : magnitude <= 1_500 ? 680 : magnitude <= 8_000 ? 820 : 940;
  return base + overrunTime(share);
}

export function GameApp() {
  const [view, setView] = useState<View>("lobby");
  const [run, setRun] = useState<RunState | null>(null);
  /** The card picked for each of the five places; a place may stay empty between two cards. */
  const [picks, setPicks] = useState<Picks>(NO_PICKS);
  const selectedIds = useMemo(() => picks.filter((id): id is string => id !== null), [picks]);
  const [orderHint, setOrderHint] = useState(false);
  const [lastBreakdown, setLastBreakdown] = useState<ScoreBreakdown | null>(null);
  const [online, setOnline] = useState(true);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [utilityModal, setUtilityModal] = useState<UtilityModal>(null);
  const [scoreSpeed, setScoreSpeed] = useState<ScoreSpeed>(DEFAULT_SPEED);
  const { pace } = SCORE_SPEEDS[scoreSpeed];
  const [handSort, setHandSort] = useState<HandSort | null>(null);
  const [highContrast, setHighContrast] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [autoLandscape, setAutoLandscape] = useState(true);
  const [pendingStart, setPendingStart] = useState<StartChoice | null>(null);
  const [startMode, setStartMode] = useState<RunState["mode"]>("standard");
  const [progress, setProgress] = useState<Progress>(NEW_PROGRESS);
  const [bossIntroKey, setBossIntroKey] = useState<string | null>(null);
  const [account, setAccount] = useState<UserProfile | null>(null);
  const [rankingMode, setRankingMode] = useState<RunState["mode"]>("standard");
  const [accountOpen, setAccountOpen] = useState(false);
  /** False until the runs on this device and in the account were compared. */
  const [cloudReady, setCloudReady] = useState(false);
  const [cloudRetry, setCloudRetry] = useState(0);
  const [syncConflict, setSyncConflict] = useState<CloudConflict | null>(null);
  const [scorePlayback, setScorePlayback] = useState<ScorePlayback | null>(null);
  const [discardPlayback, setDiscardPlayback] = useState<DiscardPlayback | null>(null);
  const [aftermathFeedback, setAftermathFeedback] = useState<AftermathFeedback | null>(null);
  const [displayRoundScore, setDisplayRoundScore] = useState(0);
  const [notice, setNotice] = useState("");
  const [loadingSave, setLoadingSave] = useState(true);
  const [progressLoaded, setProgressLoaded] = useState(false);
  const cloudRef = useRef<CloudRuns | null>(null);
  /** The run state last written to this device. */
  const storedRef = useRef<RunState | null>(null);
  const latestRunRef = useRef<RunState | null>(null);
  const lastScoreSoundEventRef = useRef<string | null>(null);
  const lastResultSoundRef = useRef<string | null>(null);
  const scoreCountUpFrameRef = useRef<number | null>(null);
  const displayRoundScoreRef = useRef(0);
  const cancelTallyRef = useRef<(() => void) | null>(null);

  // Warm browser image cache immediately so cards, core, and packs render instantaneously.
  useEffect(() => {
    const urls = [
      ...Array.from({ length: 10 }, (_, rank) => [digitPath(rank), ...CARD_COLORS.map((color) => capsulePath(color, rank))]).flat(),
      ...CATALYST_IDS.map(catalystArtPath),
      ...COATING_IDS.map(coatingArtPath),
      ...JOKER_IDS.map(modArtPath),
      ...HAND_TYPES.map(patternArtPath),
      ...VOUCHER_IDS.map(voucherArtPath),
      ...(["standard", "large", "premium", "modifier", "upgrade", "pattern", "pattern-large", "catalyst"] as const).map(packArtPath),
    ];
    const imgs = urls.map((src) => {
      const img = new window.Image();
      img.decoding = "async";
      img.src = src;
      return img;
    });
    return () => {
      imgs.length = 0;
    };
  }, []);

  const replaceRun = useCallback((saved: RunState) => {
    const state = upgradeRun(saved);
    setRun(state);
    setPicks(NO_PICKS);
    setLastBreakdown(null);
    setScorePlayback(null);
    setDiscardPlayback(null);
    displayRoundScoreRef.current = state.score;
    setDisplayRoundScore(state.score);
  }, []);

  // Unlocks follow from the run itself, so they are taken while rendering.
  const earned = run && progressLoaded ? progressAfter(progress, run) : progress;
  if (earned !== progress) setProgress(earned);
  useEffect(() => {
    getLocalSetting("slotOrderHintDone", false).then((done) => setOrderHint(!done)).catch(() => undefined);
  }, []);

  useEffect(() => {
    if (progressLoaded) setLocalSetting("progress", progress).catch(() => undefined);
  }, [progress, progressLoaded]);

  const stageBossId = run ? bossForStage(run, run.ante).bossId : null;
  const battleScene: AudioScene = !run
    ? "menu"
    : run.round === "boss"
      ? `boss-${stageBossId!}`
      : tuneForStage(run.round === "big" ? "rise" : "run", run.ante);
  const audioScene: AudioScene = view !== "game" || !run
    ? "menu"
    : scorePlayback
      ? battleScene
      : run.phase === "shop"
        ? tuneForStage("shop", run.ante)
        : run.phase === "select"
          ? tuneForStage("run", run.ante)
          : run.phase === "lost"
            ? "defeat"
            : run.phase === "won" ? "menu" : battleScene;
  const arenaScene: ArenaScene = view !== "game" || !run
    ? "menu"
    : scorePlayback || run.phase === "playing"
      ? run.round === "boss" && stageBossId ? stageBossId : run.round === "big" ? "breakpoint" : "run"
      : run.phase === "shop"
        ? "shop"
        : run.phase === "select"
          ? run.round === "boss" && stageBossId ? stageBossId : "route"
          : run.phase === "lost" ? "defeat" : "reward";
  const audio = useGameAudio(audioScene);
  const fullscreen = useFullscreen();
  const playEffect = audio.playEffect;
  const playScoreEvent = audio.playScoreEvent;
  const prepareScoreSequence = audio.prepareScoreSequence;
  const signedIn = account !== null;
  const currentScoreSoundEvent = scorePlayback?.phase === "scoring"
    ? scorePlayback.events[scorePlayback.eventIndex]
    : null;
  const scoreAnimationTarget = scorePlayback
    ? scorePlayback.roundScoreBefore + (
      scorePlayback.phase === "transferring" || scorePlayback.phase === "discarding"
        ? scorePlayback.breakdown.total
        : 0
    )
    : run?.score ?? 0;
  const scoreAnimationActive = scorePlayback?.phase === "transferring";
  const roundTarget = run?.target ?? 0;
  const shareAfter = scorePlayback && roundTarget > 0 ? (scorePlayback.roundScoreBefore + scorePlayback.breakdown.total) / roundTarget : 0;
  const transferRemainingScore = scorePlayback?.phase === "transferring"
    ? Math.max(0, scorePlayback.roundScoreBefore + scorePlayback.breakdown.total - displayRoundScore)
    : undefined;

  useEffect(() => {
    if (!run || scorePlayback || (run.phase !== "won" && run.phase !== "lost")) return;
    const resultKey = `${run.runId}:${run.phase}`;
    if (lastResultSoundRef.current === resultKey) return;
    lastResultSoundRef.current = resultKey;
    playEffect(run.phase === "won" ? "win" : "lose", { maxVoices: 1 });
  }, [playEffect, run, scorePlayback]);

  useLayoutEffect(() => {
    if (scoreCountUpFrameRef.current !== null) {
      window.cancelAnimationFrame(scoreCountUpFrameRef.current);
      scoreCountUpFrameRef.current = null;
    }

    const startScore = displayRoundScoreRef.current;
    if (!scoreAnimationActive || reducedMotion || startScore === scoreAnimationTarget) {
      displayRoundScoreRef.current = scoreAnimationTarget;
      setDisplayRoundScore(scoreAnimationTarget);
      return;
    }

    const duration = scoreTransferDuration(scorePlayback?.breakdown.total ?? 0, shareAfter) * pace;
    const gained = scoreAnimationTarget - startScore;
    const tier = blowTier(gained, roundTarget);
    const [sum, output, board] = [".rg-total b", ".rg-readout strong", ".rg-output"].map(shellQuery);
    let startedAt: number | null = null;
    let beatAt = 0;
    const animate = (now: number) => {
      startedAt ??= now;
      const progress = Math.min(1, (now - startedAt) / duration);
      // While the sum pours over, both numbers are wrung in turn, and more so for a great one.
      if (progress < 0.82 && now - beatAt >= POUR_BEAT_MS) {
        beatAt = now;
        stretch(output, 0.16 + tier * 0.15, 230);
        stretch(sum, 0.1 + tier * 0.08, 200);
        fx.send(sum, output, tier >= 2 ? "fire" : "forge", 1 + tier * 2);
      }
      const easedProgress = 1 - (1 - progress) ** 3;
      const nextScore = progress === 1
        ? scoreAnimationTarget
        : Math.round(startScore + (scoreAnimationTarget - startScore) * easedProgress);
      if (displayRoundScoreRef.current !== nextScore) {
        displayRoundScoreRef.current = nextScore;
        setDisplayRoundScore(nextScore);
      }
      if (progress < 1) {
        scoreCountUpFrameRef.current = window.requestAnimationFrame(animate);
      } else {
        scoreCountUpFrameRef.current = null;
        // All of it is in: the output takes the last blow.
        stretch(output, 0.4 + tier * 0.2);
        playEffect("score-slam", { gain: 0.5 + Math.min(3, tier) * 0.16, playbackRate: 1.12 - tier * 0.06, maxVoices: 2 });
        if (tier > 0) jolt(board, 0.45 + tier * 0.2);
        fx.hit({ shake: tier >= 2 ? 0.45 + tier * 0.08 : 0.1, surge: 0.2 + tier * 0.15, color: "#ffb03a" });
        if (tier >= 2) fx.flare(board, "fire", 0.5 + tier * 0.4);
      }
    };
    scoreCountUpFrameRef.current = window.requestAnimationFrame(animate);

    return () => {
      if (scoreCountUpFrameRef.current !== null) {
        window.cancelAnimationFrame(scoreCountUpFrameRef.current);
        scoreCountUpFrameRef.current = null;
      }
    };
  }, [pace, playEffect, reducedMotion, roundTarget, scoreAnimationActive, scoreAnimationTarget, scorePlayback?.breakdown.total, shareAfter]);

  // Past the goal the reactor lets off steam, more with every step, until it goes up.
  const heat = scoreAnimationActive && roundTarget > 0 ? dialHeat(displayRoundScore / roundTarget) : 0;
  const meltedRef = useRef(false);
  const lastHeat = dialHeat(shareAfter);
  useEffect(() => {
    if (heat < DIAL_BURST) meltedRef.current = false;
    if (heat < 1) return;
    const dial = shellQuery(".rg-dial");
    const board = shellQuery(".rg-output");
    if (heat < DIAL_BURST) {
      fx.steam(board, heat);
      if (heat < 2) return;
      playEffect("fx-fire", { gain: 0.6, semitoneOffset: heat * 2, maxVoices: 1 });
      jolt(board, 0.2 * heat, "#ff7a2c");
      fx.flare(board, "fire", 0.4 * heat);
      return;
    }
    jolt(board, 1 + (heat - DIAL_BURST) * 0.25, "#ff5a2a");
    if (meltedRef.current) return;
    meltedRef.current = true;
    fx.meltdown(dial, [shellQuery(".rg-readout"), shellQuery(".rg-mix")], lastHeat - DIAL_BURST + 1, () => {
      playEffect("reaction-steam-burst", { gain: 1, playbackRate: 0.94, maxVoices: 1 });
      playEffect("chain-burst", { gain: 0.95, playbackRate: 0.92, maxVoices: 1 });
      fx.flare(board, "fire", 1.6);
    }, (index) => playEffect("score-slam", { gain: 0.7, playbackRate: 0.96 - index * 0.04, maxVoices: 3 }));
  }, [heat, lastHeat, playEffect]);

  // The total runs into the gauge on one long breath of steam.
  const rolling = scoreAnimationActive && (scorePlayback?.breakdown.total ?? 0) > 0;
  useEffect(() => {
    if (rolling) playEffect("score-roll", { maxVoices: 1 });
  }, [playEffect, rolling]);

  const clearedPlaybackKey = scorePlayback?.phase === "discarding" && scorePlayback.breakdown.roundReward > 0
    ? scorePlayback.key
    : null;
  useEffect(() => {
    if (clearedPlaybackKey === null) return;
    playEffect("round-clear", { maxVoices: 1 });
    const beaten = latestRunRef.current?.round === "boss";
    if (beaten) fx.confetti();
    fx.hit({ shake: beaten ? 0.7 : 0.3, surge: 1, color: "#ffe9a8" });
    // The cards still in hand crash into each other and spill their crystals.
    const cardInHand = (id: string) => shellQuery(`.deck-hand-card[data-card-id="${CSS.escape(id)}"]`);
    const timers = (latestRunRef.current?.pendingReward?.overflow ?? []).flatMap(([left, right], index) => [
      window.setTimeout(() => fx.collide(cardInHand(left), cardInHand(right), 1.2 + index * 0.4), index * OVERFLOW_STEP_MS),
      window.setTimeout(() => {
        playEffect("fx-gold", { semitoneOffset: index * 2, maxVoices: 3 });
      }, index * OVERFLOW_STEP_MS + COLLIDE_MS),
    ]);
    return () => timers.forEach((timer) => window.clearTimeout(timer));
  }, [clearedPlaybackKey, playEffect]);

  const lastHandKey = view === "game" && run && !scorePlayback && run.phase === "playing" && run.handsLeft === 1 && run.stats.handsPlayed > 0
    ? `${run.runId}:${run.roundNumber}`
    : null;
  useEffect(() => {
    if (!lastHandKey) return;
    playEffect("last-hand", { maxVoices: 1 });
    fx.hit({ shake: 0.2, surge: 0.5, color: "#ff3b4e" });
  }, [lastHandKey, playEffect]);

  useEffect(() => {
    latestRunRef.current = run;
  }, [run]);

  useEffect(() => {
    const root = document.documentElement;
    const syncOrientation = () => {
      const vw = Math.floor(window.visualViewport?.width ?? window.innerWidth);
      const vh = Math.floor(window.visualViewport?.height ?? window.innerHeight);
      root.style.setProperty("--app-vw", `${vw}px`);
      root.style.setProperty("--app-vh", `${vh}px`);
      // Computer screens: 1 on a 1600x800 window, and everything grows or shrinks with it.
      root.style.setProperty("--ui-scale", Math.min(4, Math.max(0.8, Math.min(vw / 1600, vh / 800))).toFixed(3));
      const isTouchPhone =
        (typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse)").matches)
        || navigator.maxTouchPoints > 0;
      const isPortrait = vh > vw;
      const shouldForce = autoLandscape && isTouchPhone && isPortrait && vw <= 900;
      root.classList.toggle("is-forced-landscape", shouldForce);
      // Media queries see the physical viewport, so a rotated portrait phone
      // needs an explicit flag to receive the same compact landscape layout.
      const stageWidth = shouldForce ? vh : vw;
      const stageHeight = shouldForce ? vw : vh;
      root.classList.toggle(
        "is-compact-landscape",
        // Everything the computer layout (min-width 1001px, min-height 600px) does not take.
        shouldForce || (stageWidth > stageHeight && (stageHeight < 600 || stageWidth <= 1000)),
      );
    };
    syncOrientation();
    if (autoLandscape) {
      const orientation = screen.orientation as (ScreenOrientation & { lock?: (mode: string) => Promise<void> }) | undefined;
      orientation?.lock?.("landscape")?.catch(() => undefined);
    }
    window.addEventListener("resize", syncOrientation);
    window.addEventListener("orientationchange", syncOrientation);
    window.visualViewport?.addEventListener("resize", syncOrientation);
    return () => {
      window.removeEventListener("resize", syncOrientation);
      window.removeEventListener("orientationchange", syncOrientation);
      window.visualViewport?.removeEventListener("resize", syncOrientation);
      root.classList.remove("is-forced-landscape", "is-compact-landscape");
    };
  }, [autoLandscape]);

  useEffect(() => {
    let cancelled = false;
    async function restore() {
      const [localRuns, savedContrast, savedMotion, savedAutoLandscape, savedProgress, savedSort, savedSpeed] = await Promise.all([
        listLocalRuns<RunState>().catch(() => []),
        getLocalSetting<boolean>("highContrast", false).catch(() => false),
        getLocalSetting<boolean>("reducedMotion", false).catch(() => false),
        getLocalSetting<boolean>("autoLandscape", true).catch(() => true),
        getLocalSetting<unknown>("progress", null).catch(() => null),
        getLocalSetting<unknown>("handSort", null).catch(() => null),
        getLocalSetting<unknown>("scoreSpeed", DEFAULT_SPEED).catch(() => DEFAULT_SPEED),
      ]);
      if (cancelled) return;
      setHighContrast(savedContrast);
      setHandSort(readHandSort(savedSort));
      if (isScoreSpeed(savedSpeed)) setScoreSpeed(savedSpeed);
      setReducedMotion(savedMotion);
      setAutoLandscape(typeof savedAutoLandscape === "boolean" ? savedAutoLandscape : true);
      // Wins from before decks existed still count for the first one.
      setProgress(localRuns.reduce(
        (known, { data }) => (isRunState(data) && !data.guided ? progressAfter(known, data) : known),
        readProgress(savedProgress),
      ));
      setProgressLoaded(true);
      const local = localRuns.find((record) => isRunState(record.data) && !isOver(record.data));
      if (local) {
        replaceRun(local.data);
        storedRef.current = local.data;
      }
      setLoadingSave(false);
    }
    restore();
    return () => { cancelled = true; };
  }, [replaceRun]);

  const leaveAccount = useCallback((message: string) => {
    cloudRef.current = null;
    setCloudReady(false);
    setSyncConflict(null);
    setAccount(null);
    setNotice(message);
  }, []);

  /** Connects a signed-in player: unlocks, the run to go on with, and reviews written offline. */
  const enterAccount = useCallback(async ({ user, progress: stored }: Account) => {
    const cloud = new CloudRuns(user.id, isRunState);
    cloudRef.current = cloud;
    setAccount(user);
    setProgress((current) => mergeProgress(current, readProgress(stored)));
    flushSyncQueue(user.id).catch(() => undefined);
    try {
      const [remote, shared] = await Promise.all([
        cloud.latest(),
        getLocalSetting<string>("cloudRun", "").catch(() => ""),
      ]);
      if (cloudRef.current !== cloud) return;
      const local = latestRunRef.current;
      const choice = reconcile(local, remote, shared.startsWith(`${user.id}:`) ? shared.slice(user.id.length + 1) : null);
      if (choice === "ask") {
        setSyncConflict(new CloudConflict(local!, remote!));
        return;
      }
      if (choice === "take-remote") {
        replaceRun(remote!.run);
        cloud.adopt(remote!.run);
        rememberShared(user.id, remote!.run);
        setNotice("이어하던 런을 불러왔습니다.");
      } else if (local && remote && isOver(local) && !continues(local, remote.run)) {
        cloud.skip(local);
      }
      setCloudReady(true);
    } catch {
      if (cloudRef.current !== cloud) return;
      cloudRef.current = null;
      setNotice("클라우드에서 진행을 불러오지 못했습니다. 잠시 뒤 다시 시도합니다.");
      window.setTimeout(() => setCloudRetry((count) => count + 1), 20_000);
    }
  }, [replaceRun]);

  const saveToCloud = useCallback(async (state: RunState, replacing?: string) => {
    const cloud = cloudRef.current;
    if (!cloud || !account || !navigator.onLine) return;
    try {
      await cloud.save(state, replacing);
      rememberShared(account.id, state);
    } catch (cause) {
      if (cloudRef.current !== cloud) return;
      if (cause instanceof CloudConflict) {
        setCloudReady(false);
        setSyncConflict(cause);
      } else if (cause instanceof SignedOut) leaveAccount(cause.message);
      else setNotice("기기에 저장됨 · 연결되면 다시 동기화합니다");
    }
  }, [account, leaveAccount]);

  useEffect(() => {
    if (!run || storedRef.current === run) return;
    const timer = window.setTimeout(() => {
      storedRef.current = run;
      saveLocalRun({ id: run.runId, revision: run.actionLog.length, updatedAt: Date.now(), data: run }).catch(() => undefined);
    }, 450);
    return () => window.clearTimeout(timer);
  }, [run]);

  useEffect(() => {
    if (!run || !cloudReady) return;
    const timer = window.setTimeout(() => saveToCloud(run), 1_500);
    const saveBeforeLeaving = () => {
      if (document.visibilityState === "hidden") saveToCloud(run);
    };
    document.addEventListener("visibilitychange", saveBeforeLeaving);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", saveBeforeLeaving);
    };
  }, [run, cloudReady, saveToCloud]);

  useEffect(() => {
    if (!account || !progressLoaded) return;
    const timer = window.setTimeout(() => {
      fetch("/api/progress", {
        method: "PUT",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", ...playerHeader(account.id) },
        body: JSON.stringify({ progress }),
      }).catch(() => undefined);
    }, 1_000);
    return () => window.clearTimeout(timer);
  }, [account, progress, progressLoaded]);

  // Picks up an earlier sign-in, at the start and whenever the connection returns.
  useEffect(() => {
    if (loadingSave) return;
    return subscribeConnectivity((connected) => {
      setOnline(connected);
      if (!connected) return;
      if (cloudRef.current) {
        if (account) flushSyncQueue(account.id).catch(() => undefined);
        if (latestRunRef.current && cloudReady) saveToCloud(latestRunRef.current);
        return;
      }
      loadAccount().then((found) => {
        if (found && !cloudRef.current) return enterAccount(found);
      }).catch(() => undefined);
    });
  }, [loadingSave, account, cloudReady, cloudRetry, enterAccount, saveToCloud]);

  // The verdict belongs to its playback: it goes when that ends, is skipped, or the table closes.
  const cancelTally = useCallback(() => {
    cancelTallyRef.current?.();
    cancelTallyRef.current = null;
  }, []);
  // Nobody watches a hand from the lobby: leaving the table ends its show at once. The run already holds the result.
  if (scorePlayback && view !== "game") setScorePlayback(null);
  const scorePlaying = scorePlayback !== null;
  useEffect(() => scorePlaying ? cancelTally : undefined, [cancelTally, scorePlaying]);

  const skipScorePlayback = useCallback(() => {
    cancelTally();
    setScorePlayback((current) => {
      if (!current) return null;
      if (current.phase === "moving" || current.phase === "scoring") {
        return {
          ...current,
          eventIndex: Math.max(0, current.events.length - 1),
          phase: "transferring",
        };
      }
      if (current.phase === "transferring" || current.phase === "discarding") {
        const finalScore = latestRunRef.current?.score ?? current.roundScoreBefore + current.breakdown.total;
        displayRoundScoreRef.current = finalScore;
        setDisplayRoundScore(finalScore);
        if (latestRunRef.current?.phase === "playing") playEffect("card-draw");
        setNotice(current.breakdown.roundReward > 0
          ? `목표 달성 · ${current.breakdown.roundReward}¢ 정산 준비`
          : `${current.breakdown.handName} · 출력 ${current.breakdown.total.toLocaleString()}`);
        return null;
      }
      return current;
    });
  }, [cancelTally, playEffect]);

  const runDeck = run?.deck;
  const overflowPairCount = run?.pendingReward?.overflow?.length ?? 0;
  // The table waits for the fire to clear.
  const burstTime = lastHeat >= DIAL_BURST ? 1000 : 0;
  useEffect(() => {
    if (!scorePlayback) return;
    if (scorePlayback.phase === "moving") {
      const movementTimer = window.setTimeout(
        () => {
          setScorePlayback((current) => {
            if (!current || current.key !== scorePlayback.key || current.phase !== "moving") {
              return current;
            }
            return { ...current, phase: "scoring" };
          });
        },
        reducedMotion ? 60 : SUBMIT_FLIGHT_MS + scorePlayback.cards.length * SUBMIT_STEP_MS + 60,
      );
      return () => window.clearTimeout(movementTimer);
    }
    if (scorePlayback.phase === "transferring") {
      const transferTimer = window.setTimeout(
        () => {
          setScorePlayback((current) => {
            if (!current || current.key !== scorePlayback.key || current.phase !== "transferring") {
              return current;
            }
            return { ...current, phase: "discarding" };
          });
        },
        reducedMotion ? 80 : scoreTransferDuration(scorePlayback.breakdown.total, shareAfter) * pace + 80,
      );
      return () => window.clearTimeout(transferTimer);
    }
    if (scorePlayback.phase === "discarding") {
      const discardTimer = window.setTimeout(
        () => {
          const after = scorePlayback.breakdown.aftermath;
          const volatileBroken = scorePlayback.cards.filter(({ id, coating }) => coating === "volatile" && !runDeck?.some((card) => card.id === id)).length;
          if (run?.phase === "playing") {
            if (after && (after.draws > 0 || after.discards > 0 || after.poison > 0 || after.settled.length > 0 || volatileBroken > 0)) {
              setAftermathFeedback({
                key: scorePlayback.key,
                draws: after.draws,
                discards: after.discards,
                poison: after.poison,
                settled: after.settled,
                volatileBroken,
              });
              if (volatileBroken > 0) {
                playEffect("fx-blade", { gain: 0.65, maxVoices: 1 });
                fx.hit({ shake: 0.16, theme: "forge", from: shellQuery(".deck-resolve-zone"), power: 1.2 });
              }
              if (after.poison > 0) {
                fx.hit({ shake: 0.08, theme: "venom", from: shellQuery(".rp-table-poison") ?? shellQuery(".deck-resolve-zone"), power: 1 });
              }
              if (after.settled.length > 0) {
                fx.hit({ shake: 0.08, theme: "frost", from: shellQuery(".deck-resolve-zone"), power: 0.9 });
              }
            }
          }
          if (latestRunRef.current) showHandAfter(scorePlayback.heldBefore, latestRunRef.current, playEffect);
          setNotice(scorePlayback.breakdown.roundReward > 0
            ? `목표 달성 · ${scorePlayback.breakdown.roundReward}¢ 정산 준비`
            : `${scorePlayback.breakdown.handName} · 출력 ${scorePlayback.breakdown.total.toLocaleString()}`);
          setScorePlayback(null);
        },
        reducedMotion ? 80 : overflowPairCount > 0 ? COLLIDE_MS + overflowPairCount * OVERFLOW_STEP_MS + 480 + burstTime : 380 + burstTime,
      );
      return () => window.clearTimeout(discardTimer);
    }

    const delay = reducedMotion ? 60 * pace : scoreEventHold(scorePlayback.events, scorePlayback.eventIndex, roundTarget) * pace;
    const timer = window.setTimeout(() => {
      setScorePlayback((current) => {
        if (!current || current.key !== scorePlayback.key) return current;
        if (current.eventIndex < current.events.length - 1) {
          return { ...current, eventIndex: current.eventIndex + 1 };
        }
        return { ...current, phase: "transferring" };
      });
    }, delay);
    return () => window.clearTimeout(timer);
  }, [burstTime, overflowPairCount, pace, playEffect, reducedMotion, run?.phase, runDeck, scorePlayback, shareAfter, roundTarget]);

  useEffect(() => {
    if (!aftermathFeedback) return;
    const timer = window.setTimeout(() => setAftermathFeedback(null), reducedMotion ? 120 : 380);
    return () => window.clearTimeout(timer);
  }, [aftermathFeedback, reducedMotion]);

  useEffect(() => {
    if (!discardPlayback) return;
    const timer = window.setTimeout(() => {
      const activeRun = latestRunRef.current;
      if (!activeRun
        || activeRun.runId !== discardPlayback.sourceRunId
        || activeRun.actionLog.length !== discardPlayback.sourceActionCount) {
        setDiscardPlayback(null);
        return;
      }
      setRun(discardPlayback.nextState);
      setPicks(NO_PICKS);
      setNotice(`${discardPlayback.discardedCount}장 배출 · 이번 라운드에는 다시 나오지 않습니다.`);
      setDiscardPlayback(null);
    }, reducedMotion ? 70 : DISCARD_FLIGHT_MS + (discardPlayback.cardIds.length - 1) * DISCARD_STEP_MS);
    return () => window.clearTimeout(timer);
  }, [discardPlayback, reducedMotion]);

  useEffect(() => {
    if (!scorePlayback || !currentScoreSoundEvent) {
      lastScoreSoundEventRef.current = null;
      // A hot hand stays hot until its sum has run out.
      if (scorePlayback?.phase !== "transferring") {
        fx.setRun(0);
        fx.setRage(0);
      }
      return;
    }
    const soundEventKey = `${scorePlayback.key}:${currentScoreSoundEvent.id}`;
    if (lastScoreSoundEventRef.current === soundEventKey) return;
    lastScoreSoundEventRef.current = soundEventKey;

    const audibleTypes = new Set([
      "card-score",
      "card-effect",
      "joker-effect",
      "trophy-effect",
      "reaction-effect",
      "catalyst-effect",
      "table-effect",
      "final-score",
    ]);
    if (currentScoreSoundEvent.type === "base-score") punchScore(currentScoreSoundEvent, 0, pace);
    if (!audibleTypes.has(currentScoreSoundEvent.type)) return;

    const audibleEvents = scorePlayback.events.filter((event) => audibleTypes.has(event.type));
    const eventStep = audibleEvents.findIndex((event) => event.id === currentScoreSoundEvent.id);
    if (eventStep < 0) return;

    const event = currentScoreSoundEvent;
    const card = scorePlayback.cards.find((candidate) => candidate.id === event.sourceCardId)
      ?? scorePlayback.handBefore.find((candidate) => candidate.id === event.sourceCardId);
    // Every step of a hand sounds a little higher and louder than the one before.
    const climb = Math.min(1, eventStep / CHAIN_PEAK);
    const swell = 0.8 + climb * 0.38;
    fx.setRun(Math.max(0, climb - 0.25) / 0.75);
    const scoring = scorePlayback.cards.filter(({ id }) => scorePlayback.breakdown.scoringCardIds.includes(id));
    const rage = rageOf(event.currentTotal, roundTarget);
    fx.setRage(rage, document.querySelectorAll(".deck-game-shell .deck-played-card"), shellQuery(".rg-mix"));
    if (event.type === "final-score") {
      cancelTallyRef.current = showVerdict(scoring, blowTier(event.value ?? 0, roundTarget), playEffect);
      return;
    }
    if (isMutedStep(event)) {
      // A dull knock and a shake of the head, then on to the next card.
      playEffect("card-mute", { maxVoices: 1 });
      const muted = playedCardElement(event.sourceCardId ?? "");
      if (!reducedMotion) muted?.animate([0, -9, 8, -6, 4, 0].map((x) => ({ translate: `${x}px 0` })), { duration: 300, delay: 90 });
      return;
    }
    const place = scorePlayback.events.indexOf(event);
    const before = scorePlayback.events[place - 1]?.currentTotal ?? 0;
    const blast = isBlast(scorePlayback.events, place);
    punchScore(event, eventStep, pace, (event.currentTotal - before) / Math.max(1, roundTarget), blast);
    const already = scorePlayback.roundScoreBefore;
    if (already < roundTarget && already + before < roundTarget && already + event.currentTotal >= roundTarget) showIgnition(playEffect);
    if (blast && event.sourceEffectId === "chain-burst") {
      showChainBurst(event, playEffect);
      return;
    }
    if (event.type === "reaction-effect" && event.sourceEffectId !== "chain-burst") {
      showReaction(event, card, blast, playEffect);
      if (blast) return;
    } else {
      showScoreImpact(event, card, eventStep, pace);
    }
    // The same sound for every step, only pitched higher, is what makes a hand climb. Under it, more quietly, what the step gave:
    // steam for heat, a lock for a multiple, a coin for money. What a card's own finish adds has a sound of its own. All of them rise together.
    const playbackRate = climbRate(eventStep, audibleEvents.length - 1);
    playScoreEvent(soundEventKey, 0, { playbackRate, gain: swell, maxVoices: 4 });
    const finish = event.sourceKind === "card" ? FINISH_FX[event.sourceEffectId ?? ""] : undefined;
    if (finish) playEffect(finish[1], { playbackRate: Math.sqrt(playbackRate), gain: 0.9, maxVoices: 2 });
    else if (event.operation === "multiply-score") playEffect("score-xmult", { playbackRate, gain: 0.55 + climb * 0.35, maxVoices: 2 });
    else if (event.operation === "add-multiplier") playEffect("score-mult", { playbackRate, gain: 0.5, maxVoices: 2 });
    else if (event.reward && !event.value) playEffect("fx-gold", { maxVoices: 2 });
  }, [currentScoreSoundEvent, pace, playEffect, playScoreEvent, reducedMotion, roundTarget, scorePlayback]);

  function updateRun(action: () => RunState): boolean {
    try {
      setRun(action());
      setNotice("");
      return true;
    } catch (cause) {
      setNotice(cause instanceof Error ? cause.message : "행동을 처리할 수 없습니다.");
      return false;
    }
  }

  /** Remembers where the shown cards lie, so each one slides from there to its new place. */
  function movePicks(next: Picks) {
    for (const id of new Set([...picks, ...next])) if (id && picks.indexOf(id) !== next.indexOf(id)) leaveFrom(id, handCardElement(id));
    setPicks(next);
  }

  /** Lays a card on a place. A card already there trades places with it, or goes back to the hand. */
  function handlePlaceCard(id: string, slot: number) {
    const from = picks.indexOf(id);
    if (from === slot || !run?.hand.some((card) => card.id === id)) return;
    const next = [...picks];
    if (from >= 0) next[from] = picks[slot];
    next[slot] = id;
    movePicks(next);
    if (orderHint && from >= 0) {
      setOrderHint(false);
      setLocalSetting("slotOrderHintDone", true).catch(() => undefined);
    }
    audio.playEffect("card-select");
  }

  /** Back to the hand; dropped on a hand card, that one takes the place over. */
  function handleReturnCard(id: string, instead: string | null = null) {
    movePicks(picks.map((picked) => (picked === id ? instead : picked)));
    audio.playEffect("card-select", { gain: 0.7 });
  }

  /** Lays the picked cards where they score the most. */
  function handleArrange() {
    if (!run) return;
    const table = picks.map((id) => run.hand.find((card) => card.id === id) ?? null);
    const best = bestTable(run, table);
    if (best === table) return setNotice("패턴과 원소 반응은 이미 가장 좋은 순서입니다.");
    movePicks(best.map((card) => card?.id ?? null));
    audio.playEffect("card-select");
  }

  function handleToggleCard(id: string) {
    if (picks.includes(id)) return handleReturnCard(id);
    if (selectedIds.length >= 5) {
      setNotice("한 번에 최대 5장까지 선택할 수 있습니다.");
      return;
    }
    const free = picks.indexOf(null);
    const next = picks.map((picked, slot) => (slot === free ? id : picked));
    const nextIds = [...selectedIds, id];
    movePicks(next);
    setNotice("");
    audio.playEffect("card-select");
    if (run) {
      // A better pattern than before gives the table a silent nudge, stronger for rarer hands.
      const rankOf = (ids: readonly string[]) => {
        const cards = run.hand.filter((card) => ids.includes(card.id));
        return cards.length > 0 ? HAND_TYPES.indexOf(evaluateHand(cards).type) : 0;
      };
      const rank = rankOf(nextIds);
      if (rank > rankOf(selectedIds)) {
        fx.hit({ shake: rank >= 4 ? 0.22 : 0, surge: 0.12 + rank * 0.05, color: "#ffe9a8" });
      }
    }
  }

  /** One key steps through number, colour, and deal order. */
  const cycleSort = () => changeSort(handSort === "rank" ? "color" : handSort ?? "rank");

  /** Choosing the sort in force again goes back to deal order. */
  function changeSort(chosen: HandSort) {
    if (!run || run.phase !== "playing" || scorePlayback || discardPlayback) return;
    const next = chosen === handSort ? null : chosen;
    setHandSort(next);
    setLocalSetting("handSort", next).catch(() => undefined);
    audio.playEffect("card-select", { playbackRate: chosen === "rank" ? 1.12 : 1, gain: 0.35, maxVoices: 1 });
  }


  function startRun({ mode, deckId, heat = 0 }: StartChoice) {
    const guided = mode === "standard" && deckId === "core" && heat === 0 && !progress.guideDone;
    const created = createPlayableRun(mode, crypto.randomUUID(), { deckId, heat, guided });
    setProgress((current) => ({ ...current, lastDeck: deckId }));
    replaceRun(created);
    setView("game");
    audio.playEffect("deck-setup");
    setNotice("");
  }

  /** Every new run goes through the deck screen. */
  function openDecks(mode: RunState["mode"], deckId?: DeckId) {
    setStartMode(mode);
    if (deckId) setProgress((current) => ({ ...current, lastDeck: deckId }));
    setNotice("");
    setView("decks");
  }

  function requestStartRun(choice: StartChoice) {
    if (run && run.phase !== "won" && run.phase !== "lost") {
      setPendingStart(choice);
      return;
    }
    startRun(choice);
  }

  const dealSound = useCallback((step: number) => {
    if (step % CARDS_PER_SOUND === 0) playEffect("card-draw", { semitoneOffset: Math.min(step, 9), gain: 0.9, maxVoices: 3 });
  }, [playEffect]);

  /** One pour of coins for the whole spin, however many there are. */
  const pouredRef = useRef(0);
  const coinTick = useCallback((progress: number, last: boolean) => {
    if (pouredRef.current === 0 || progress < pouredRef.current) playEffect(last ? "fx-gold" : "coin-pour", { maxVoices: 1 });
    pouredRef.current = last ? 0 : progress;
    if (last) punch(shellQuery(".rg-wallet strong"), 0.9, 360);
  }, [playEffect]);

  function handlePlay() {
    if (!run || selectedIds.length === 0 || scorePlayback || discardPlayback) return;
    prepareScoreSequence();
    try {
      const playedCards = selectedIds
        .map((id) => run.hand.find((card) => card.id === id))
        .filter((card): card is GameCard => Boolean(card));
      const slots = picks.flatMap((id, slot) => (id === null ? [] : [slot]));
      const result = playHand(run, selectedIds, slots);
      const scoreEvents = buildScoreEvents(result.breakdown, playedCards);
      for (const id of selectedIds) leaveFrom(id, handCardElement(id));
      setRun(result.state);
      setLastBreakdown(result.breakdown);
      setScorePlayback({
        key: Date.now(),
        breakdown: result.breakdown,
        cards: playedCards,
        slots,
        handBefore: run.hand,
        drawPileBefore: run.drawPile,
        heldBefore: { jokers: run.jokers, catalysts: run.catalysts, handLevels: run.handLevels },
        discardPileBefore: run.discardPile,
        events: scoreEvents,
        roundScoreBefore: run.score,
        eventIndex: 0,
        phase: "moving",
      });
      setPicks(NO_PICKS);
      // They land almost together: one strike, weightier the more cards there are.
      window.setTimeout(
        () => audio.playEffect("card-play", { gain: 0.75 + playedCards.length * 0.06, maxVoices: 1 }),
        reducedMotion ? 0 : SUBMIT_FLIGHT_MS - 40,
      );
      setNotice("점화했습니다. 출력을 계산합니다.");
    } catch (cause) {
      setNotice(cause instanceof Error ? cause.message : "점화할 수 없습니다.");
    }
  }

  /** The card leaves its slot, burns up over the table or the card it was meant for, and only its effect stays. */
  function handleUseCatalyst(id: CatalystId, cardIds: readonly string[]) {
    if (!run || scorePlayback || discardPlayback) return;
    const catalyst = CATALYSTS[id];
    let next: RunState;
    try {
      next = spendCatalyst(run, id, cardIds);
    } catch (cause) {
      setNotice(cause instanceof Error ? cause.message : "행동을 처리할 수 없습니다.");
      return;
    }
    const theme = CATALYST_FX[id];
    const source = document.querySelector<HTMLElement>(`.deck-game-shell [data-catalyst="${id}"]`);
    const target = cardIds.length > 0 ? handCardElement(cardIds[0]) : null;
    if (source) {
      const card = boxOf(source.querySelector(".modifier-rail-slot-sprite") ?? source);
      const goal = boxOf(target ?? shellQuery(".deck-resolve-zone") ?? source);
      const over = {
        ...card,
        x: goal.x + (goal.width - card.width) / 2,
        y: target ? goal.y - card.height * 0.8 : goal.y + (goal.height - card.height) / 2,
      };
      flyPicture(catalystArtPath(id), card, over, {
        duration: 240,
        easing: "cubic-bezier(.2, .8, .3, 1)",
        onLand: () => {
          burnAway(over, catalystArtPath(id), FX_THEMES[theme].colors);
          if (catalyst.rarity === "legendary") fx.cast(theme, FIELD_MS, 0.8);
          else fx.hit({ shake: 0.2, theme, from: target ?? shellQuery(".deck-resolve-zone") ?? source, power: 1.4 });
          audio.playEffect(FX_THEMES[theme].sound, { gain: 0.9, maxVoices: 1 });
        },
      });
    }
    if (id === "prism-surge") {
      // The storm sweeps the whole hand away; every other catalyst keeps the picked cards.
      run.hand.forEach((card, step) => {
        const element = handCardElement(card.id);
        if (element) flyCopy(element, offscreen(boxOf(element)), { delay: step * 25, spin: 160, arc: 60 });
      });
      setPicks(NO_PICKS);
    } else {
      const lost = run.hand.filter((card) => !next.hand.some((held) => held.id === card.id));
      lost.forEach((card, step) => {
        const element = handCardElement(card.id);
        if (element) burnAway(element, capsulePath(card.color, card.rank), FX_THEMES.fire.colors, { duration: 620 + step * 110 });
      });
      if (lost.length) setPicks(picks.map((picked) => (lost.some((card) => card.id === picked) ? null : picked)));
      if (id === "echo-chamber") for (const card of next.hand) if (!run.hand.some((held) => held.id === card.id)) leaveFrom(card.id, target);
    }
    audio.playEffect("catalyst", { maxVoices: 1 });
    setRun(next);
    setNotice(`${catalyst.name}: ${catalyst.description}`);
    window.setTimeout(() => showForged(run, next), reducedMotion ? 0 : 260);
    if (next.catalysts.includes(id)) window.setTimeout(() => showGift(next, "eternal-flask", id), reducedMotion ? 0 : 520);
  }

  function handleDiscard() {
    if (!run || selectedIds.length === 0 || scorePlayback || discardPlayback) return;
    const discardedCount = selectedIds.length;
    try {
      const nextState = discardCards(run, selectedIds);
      setDiscardPlayback({
        key: Date.now(),
        sourceRunId: run.runId,
        sourceActionCount: run.actionLog.length,
        cardIds: [...selectedIds],
        discardedCount,
        nextState,
      });
      setNotice("선택한 카드를 배출 중입니다.");
    } catch (cause) {
      setNotice(cause instanceof Error ? cause.message : "카드를 버릴 수 없습니다.");
      return;
    }
    selectedIds.forEach((_, step) => step % CARDS_PER_SOUND === 0 && window.setTimeout(
      () => audio.playEffect("fx-paper", { semitoneOffset: step * 1.5, gain: 0.8, maxVoices: 5 }),
      reducedMotion ? 0 : step * DISCARD_STEP_MS,
    ));
  }

  const shortcutHandlersRef = useRef({
    toggleCard: handleToggleCard,
    play: handlePlay,
    discard: handleDiscard,
    sort: cycleSort,
  });
  useLayoutEffect(() => {
    shortcutHandlersRef.current = {
      toggleCard: handleToggleCard,
      play: handlePlay,
      discard: handleDiscard,
      sort: cycleSort,
    };
  });

  useEffect(() => {
    function handleShortcut(event: KeyboardEvent) {
      if (isTypingTarget(event.target) || settingsOpen || utilityModal || pendingStart || accountOpen || syncConflict) return;
      if (event.key === "?") {
        event.preventDefault();
        setUtilityModal("shortcuts");
        return;
      }
      if (view === "game" && scorePlayback && (event.key === " " || event.key === "Enter")) {
        event.preventDefault();
        skipScorePlayback();
        return;
      }
      if (view !== "game" || !run) return;
      const lowerKey = event.key.toLowerCase();
      if (lowerKey === "h") {
        event.preventDefault();
        setUtilityModal("hands");
        return;
      }
      if (lowerKey === "k") {
        event.preventDefault();
        setUtilityModal("deck");
        return;
      }
      if (run.phase !== "playing" || scorePlayback || discardPlayback) return;
      if ((run.starterModChoices?.length ?? 0) > 0) return;
      const displayHand = sortHand(run.hand, handSort);
      if (/^[0-9]$/.test(event.key)) {
        const shortcutIndex = event.key === "0" ? 9 : Number(event.key) - 1;
        const card = displayHand[shortcutIndex];
        if (!card) return;
        event.preventDefault();
        shortcutHandlersRef.current.toggleCard(card.id);
        return;
      }
      if (event.key === "Enter") {
        event.preventDefault();
        shortcutHandlersRef.current.play();
      } else if (lowerKey === "d") {
        event.preventDefault();
        shortcutHandlersRef.current.discard();
      } else if (lowerKey === "s") {
        event.preventDefault();
        shortcutHandlersRef.current.sort();
      } else if (event.key === "Escape") {
        if (selectedIds.length > 0) {
          setPicks(NO_PICKS);
        }
      }
    }
    window.addEventListener("keydown", handleShortcut);
    return () => window.removeEventListener("keydown", handleShortcut);
  }, [discardPlayback, handSort, pendingStart, run, scorePlayback, selectedIds.length, settingsOpen, skipScorePlayback, accountOpen, syncConflict, utilityModal, view]);

  async function submitRank() {
    if (!run) return;
    if (!account) {
      setAccountOpen(true);
      return;
    }
    if (!navigator.onLine) {
      setNotice("인터넷에 연결되면 기록을 올릴 수 있습니다.");
      return;
    }
    if (run.rules !== RULESET_VERSION) {
      setNotice("이전 규칙으로 시작한 런이라 랭킹에 올릴 수 없습니다. 새 런부터 기록됩니다.");
      return;
    }
    try {
      const response = await postRank(run, account.id);
      if (response.status === 401) {
        leaveAccount("로그인이 만료되었습니다. 다시 로그인해 주세요.");
        return;
      }
      if (response.status === 422) throw new Error("플레이 기록과 출력 기록이 맞지 않아 랭킹에 올리지 못했습니다.");
      if (!response.ok) throw new Error("기록 제출에 실패했습니다. 잠시 뒤 다시 시도하세요.");
      const { mode, rank, improved } = (await response.json()) as SubmitLeaderboardResponse;
      setNotice(improved ? `랭킹 ${rank}위에 올랐습니다!` : `내 최고 기록은 ${rank}위로 그대로입니다.`);
      setRankingMode(mode);
      setView("leaderboard");
    } catch (cause) {
      setNotice(cause instanceof Error ? cause.message : "기록 제출에 실패했습니다.");
    }
  }

  const summary: RunSummary | null = run && run.phase !== "won" && run.phase !== "lost" ? {
    ante: run.ante,
    roundLabel: ROUND_LABEL[run.round],
    score: run.score,
    target: run.target,
    mode: isEndless(run) ? "endless" : "standard",
  } : null;

  const navItems: Array<{ id: View; label: string; icon: string }> = [
    { id: "lobby", label: "홈", icon: "⌂" },
    { id: "game", label: "플레이", icon: "◇" },
    { id: "leaderboard", label: "랭킹", icon: "#" },
    { id: "collection", label: "컬렉션", icon: "▦" },
  ];
  const immersiveView = view === "lobby" || view === "decks" || view === "game";
  const deckBack = { "--deck-back": `url("${deckBackPath(run ? deckOf(run).id : "core")}")` } as CSSProperties;

  return (
    <div className={`app-shell${immersiveView ? " is-immersive" : ""}${highContrast ? " high-contrast" : ""}${reducedMotion ? " reduced-motion" : ""}`} style={deckBack}>
      <FxStage scene={arenaScene} calm={reducedMotion} />
      <header className="topbar">
        <button type="button" className="brand" onClick={() => setView("lobby")} aria-label="MELTDOWN 홈">
          <span className="brand-mark" aria-hidden="true"><i /><i /><i /><i /></span><b>MELT<span>DOWN</span></b>
        </button>
        <nav className="topnav" aria-label="주 메뉴">
          {navItems.map((item) => <button type="button" key={item.id} className={`nav-button${view === item.id ? " active" : ""}`} onClick={() => item.id !== "game" || run ? setView(item.id) : openDecks("standard")}>{item.label}</button>)}
        </nav>
        <div className="top-actions">
          <span className={`online-pill${online ? "" : " offline"}`}><i />{online ? "온라인" : "오프라인"}</span>
          <button
            type="button"
            className={`icon-button${audio.musicBlocked ? " is-music-waiting" : ""}`}
            aria-label={audio.musicBlocked ? "배경 음악 재생" : audio.musicEnabled ? "음악 끄기" : "음악 켜기"}
            title={audio.musicBlocked ? "클릭하여 배경 음악 시작" : audio.musicEnabled ? "배경 음악 끄기" : "배경 음악 켜기"}
            onClick={audio.toggleMusic}
          >
            {audio.musicEnabled ? "♪" : "♩"}
          </button>
          <button type="button" className="icon-button" aria-label="키보드 단축키" onClick={() => setUtilityModal("shortcuts")}>?</button>
          <button type="button" className="icon-button profile-button" onClick={() => setSettingsOpen(true)}><i>{account?.displayName.slice(0, 1) ?? "게"}</i><span>{account?.displayName ?? "게스트"}</span></button>
        </div>
      </header>

      {view === "lobby" && <Lobby savedRun={summary} accountName={account?.displayName ?? null} onOpenAccount={() => setAccountOpen(true)} fullscreen={fullscreen} onContinue={() => setView("game")} onStart={openDecks} onOpenGuide={() => setUtilityModal("hands")} onOpenSettings={() => setSettingsOpen(true)} onOpenLeaderboard={() => setView("leaderboard")} onOpenCollection={() => setView("collection")} />}
      {view === "decks" && !loadingSave && (
        <DeckSelect
          cleared={progress.cleared}
          heat={progress.heat}
          initialDeck={progress.lastDeck}
          initialMode={startMode}
          onStart={(deckId, mode, heat) => requestStartRun({ deckId, mode, heat })}
          onClose={() => setView("lobby")}
        />
      )}
      {view === "leaderboard" && <LeaderboardView initialMode={rankingMode} />}
      {view === "collection" && <CollectionView collected={progress.collected} />}
      {view === "game" && !run && <Lobby savedRun={null} accountName={account?.displayName ?? null} onOpenAccount={() => setAccountOpen(true)} fullscreen={fullscreen} onContinue={() => openDecks("standard")} onStart={openDecks} onOpenGuide={() => setUtilityModal("hands")} onOpenSettings={() => setSettingsOpen(true)} onOpenLeaderboard={() => setView("leaderboard")} onOpenCollection={() => setView("collection")} />}
      {view === "game" && run && (scorePlayback || run.phase === "select" || run.phase === "playing" || run.phase === "reward" || run.phase === "shop") && (
        <GameTable
          run={run}
          framePhase={scorePlayback ? "playing" : (run.phase as RunFramePhase)}
          picks={picks}
          selectedIds={selectedIds}
          lastBreakdown={lastBreakdown}
          scorePlayback={scorePlayback}
          discardPlayback={discardPlayback}
          aftermathFeedback={aftermathFeedback}
          displayRoundScore={displayRoundScore}
          transferRemainingScore={transferRemainingScore}
          notice={notice}
          handSort={handSort}
          onToggleCard={handleToggleCard}
          onPlaceCard={handlePlaceCard}
          onReturnCard={handleReturnCard}
          onArrange={handleArrange}
          orderHint={orderHint && selectedIds.length >= 1}
          onDealCard={dealSound}
          onUseCatalyst={handleUseCatalyst}
          onSellCore={(instanceId) => {
            if (updateRun(() => sellJoker(run, instanceId))) audio.playEffect("buy");
          }}
          onMoveCore={(instanceId, step) => {
            if (updateRun(() => moveCore(run, instanceId, step))) audio.playEffect("card-select");
          }}
          onSellCatalyst={(id) => {
            if (updateRun(() => sellCatalyst(run, id))) audio.playEffect("buy");
          }}
          onSort={changeSort}
          onClear={() => {
            if (selectedIds.length > 0) {
              audio.playEffect("card-select", { playbackRate: 0.88, gain: 0.58 });
            }
            movePicks(NO_PICKS);
          }}
          onOpenGuide={() => setUtilityModal("hands")}
          onOpenDeck={() => setUtilityModal("deck")}
          onOpenSettings={() => setSettingsOpen(true)}
          onCoinTick={coinTick}
          onPlay={handlePlay}
          onDiscard={handleDiscard}
          onHotSwap={(color) => {
            if (scorePlayback || discardPlayback) return;
            updateRun(() => setHotSwapColor(run, color));
          }}
          onStartRound={() => {
            if (!updateRun(() => startRound(run))) return;
            setLastBreakdown(null);
            setPicks(NO_PICKS);
            if (run.round === "boss") {
              setBossIntroKey(`${run.runId}:${run.roundNumber}`);
              audio.playEffect("boss-intro", { maxVoices: 1 });
              window.setTimeout(() => fx.hit({ shake: 0.8, surge: 1, color: "#ff3b4e" }), 420);
            } else {
              audio.playEffect("deck-setup");
              fx.hit({ shake: 0.18, surge: 0.5 });
            }
          }}
          onSkipRound={() => {
            const tag = skipTagForRound(run.ante, run.round, run.seed);
            if (!tag || !updateRun(() => skipRound(run))) return;
            audio.playEffect("tag-gain");
            fx.hit({ shake: 0.25, surge: 0.7, color: "#ffd447" });
            setNotice(`${SKIP_TAG_CATALOG[tag].name} 획득! ${SKIP_TAG_CATALOG[tag].description}`);
          }}
          onClaimReward={(choice, dropTrophy) => {
            if (!updateRun(() => claimRoundReward(run, choice, dropTrophy))) return;
            audio.playEffect("tag-gain");
          }}
          onBuyOffer={(offer) => {
            if (!updateRun(() => buyShopOffer(run, offer.id))) return;
            audio.playEffect(offer.kind === "hand-upgrade" ? "pattern" : "buy");
            if (offer.kind === "joker") {
              const [theme] = MOD_FX[offer.jokerId];
              const { rarity } = JOKER_CATALOG[offer.jokerId];
              if (rarity === "legendary") fx.cast(theme, FIELD_MS, 0.7);
              else fx.hit({ shake: 0.22, surge: 0.6, theme });
            } else if (offer.kind === "voucher") {
              fx.hit({ shake: 0.24, surge: 0.7, theme: "circuit" });
            } else if (offer.kind === "hand-upgrade") {
              fx.hit({ shake: 0.14, surge: 0.4, color: "#5fd4ff" });
            } else {
              fx.hit({ shake: 0.12, surge: 0.35, color: "#ffd447" });
            }
          }}
          onRerollShop={() => {
            if (updateRun(() => rerollShop(run))) audio.playEffect("card-draw");
          }}
          onSelectDeckTarget={(offer, card) => {
            if (updateRun(() => buyDeckWork(run, offer.id, card.id))) audio.playEffect("buy");
          }}
          onTakePack={(choiceIds, targetCardId) => {
            if (updateRun(() => takePackChoices(run, choiceIds, targetCardId))) audio.playEffect(choiceIds.length > 0 ? "card-draw" : "card-select");
          }}
          onPackOpen={() => audio.playEffect("pack-open", { maxVoices: 1 })}
          onPackReveal={(index) => audio.playEffect("pack-reveal", { progressionStep: index, semitonesPerStep: 0.6, maxVoices: 2 })}
          onReceiptTick={(step) => audio.playEffect("score", { playbackRate: climbRate(step, 0), gain: 0.5, maxVoices: 4 })}
          onRareLanding={(rarity) => {
            audio.playEffect(rarity === "legendary" ? "fx-gold" : "fx-prism", { gain: 0.8, maxVoices: 2 });
          }}
          onLeaveShop={() => {
            if (updateRun(() => leaveShop(run))) audio.playEffect("card-select");
            setLastBreakdown(null);
            setPicks(NO_PICKS);
          }}
        />
      )}
      {view === "game" && run?.phase === "playing" && bossIntroKey === `${run.runId}:${run.roundNumber}` && (
        <BossIntro run={run} onDone={() => setBossIntroKey(null)} />
      )}
      {view === "game"
        && run
        && (run.phase === "select" || run.phase === "playing")
        && !scorePlayback
        && (run.starterModChoices?.length ?? 0) > 0 && (
          <StarterDraftModal
            run={run}
            onPick={(jokerId) => {
              if (updateRun(() => chooseStarterMod(run, jokerId))) {
                audio.playEffect("buy");
                setNotice(`${JOKER_CATALOG[jokerId].name} 장착 완료! 이번 판 빌드를 키워보세요.`);
              }
            }}
            onSkip={() => {
              if (updateRun(() => chooseStarterMod(run, null))) {
                audio.playEffect("card-select");
                setNotice("코어 없이 시작합니다.");
              }
            }}
          />
        )}
      {view === "game" && run && !scorePlayback && (run.phase === "won" || run.phase === "lost") && (
        <ResultView
          run={run}
          notice={notice}
          signedIn={signedIn}
          onRank={submitRank}
          onRestart={(heat) => startRun({ mode: run.mode, deckId: deckOf(run).id, heat })}
          firstClear={progress.unlockedBy === run.runId}
          onEndless={() => {
            // The five-stage record is this state's; from here on the run ranks as endless.
            if (account && navigator.onLine && run.rules === RULESET_VERSION) postRank(run, account.id).catch(() => undefined);
            updateRun(() => goEndless(run));
          }}
          onLobby={() => setView("lobby")}
        />
      )}

      <nav className="mobile-nav" aria-label="모바일 메뉴">{navItems.map((item) => <button type="button" key={item.id} className={view === item.id ? "active" : ""} onClick={() => item.id !== "game" || run ? setView(item.id) : openDecks("standard")}><b>{item.icon}</b>{item.label}</button>)}</nav>
      {notice && view !== "game" && <div className="global-notice" role="status">{notice}</div>}
      {loadingSave && <div className="loading-save" role="status">저장된 런 확인 중…</div>}
      {settingsOpen && (
        <SettingsModal
          user={account}
          online={online}
          audio={audio}
          fullscreen={fullscreen}
          highContrast={highContrast}
          reducedMotion={reducedMotion}
          autoLandscape={autoLandscape}
          scoreSpeed={scoreSpeed}
          guideDone={progress.guideDone}
          onAccount={() => { setSettingsOpen(false); setAccountOpen(true); }}
          onLobby={view === "game" ? () => { setSettingsOpen(false); setView("lobby"); } : undefined}
          onControls={() => { setSettingsOpen(false); setUtilityModal("shortcuts"); }}
          onHighContrast={(value) => { setHighContrast(value); setLocalSetting("highContrast", value).catch(() => undefined); }}
          onReducedMotion={(value) => { setReducedMotion(value); setLocalSetting("reducedMotion", value).catch(() => undefined); }}
          onAutoLandscape={(value) => { setAutoLandscape(value); setLocalSetting("autoLandscape", value).catch(() => undefined); }}
          onScoreSpeed={(value) => { setScoreSpeed(value); setLocalSetting("scoreSpeed", value).catch(() => undefined); }}
          onReplayGuide={() => { setProgress((current) => ({ ...current, guideDone: false })); setNotice("다음 표준 노심 새 게임부터 첫 판 안내가 다시 나옵니다."); }}
          onClose={() => setSettingsOpen(false)}
        />
      )}
      {fullscreen.hintOpen && <Modal title="전체화면 안내" onClose={fullscreen.closeHint}><div className="confirm-body"><p>공유 버튼 → 홈 화면에 추가로 설치하면 주소창 없이 전체화면으로 할 수 있어요.</p><div className="confirm-actions"><button type="button" className="primary-button" onClick={fullscreen.closeHint}>확인</button></div></div></Modal>}
      {utilityModal === "hands" && <HandGuide handLevels={run?.handLevels ?? BASE_HAND_LEVELS} stage={run?.ante ?? 1} reactionPower={run ? deckOf(run).reactionPower : 1} onClose={() => setUtilityModal(null)} />}
      {utilityModal === "deck" && run && <DeckInspector drawPile={run.phase !== "playing" && run.deck ? run.deck : run.drawPile} discardPile={run.phase !== "playing" ? [] : run.discardPile} hand={run.phase !== "playing" ? [] : run.hand} vouchers={run.vouchers} onClose={() => setUtilityModal(null)} />}
      {utilityModal === "shortcuts" && <ShortcutGuide onClose={() => setUtilityModal(null)} />}
      {pendingStart && run && <Modal title="새 런 시작" onClose={() => setPendingStart(null)}><div className="confirm-body"><p>진행 중인 <strong>{deckOf(run).name}</strong> 런을 끝내고 새로 시작할까요?</p><div className="conflict-card"><span>현재 진행</span><b>STAGE {run.ante} · {ROUND_LABEL[run.round]}</b><small>{run.score.toLocaleString()} / {run.target.toLocaleString()}</small></div><div className="confirm-actions"><button type="button" className="secondary-button" onClick={() => setPendingStart(null)}>현재 런 계속</button><button type="button" className="primary-button" onClick={() => { const choice = pendingStart; setPendingStart(null); startRun(choice); }}>새 런 시작</button></div></div></Modal>}
      {accountOpen && (
        <AccountModal
          user={account}
          onEntered={(entered) => {
            setAccountOpen(false);
            setNotice(`${entered.user.displayName} 님, 어서 오세요!`);
            enterAccount(entered);
          }}
          onSignOut={async () => {
            if (run && cloudReady) await saveToCloud(run);
            await logOut();
            setAccountOpen(false);
            leaveAccount("로그아웃했습니다. 진행은 이 기기에 저장됩니다.");
          }}
          onClose={() => setAccountOpen(false)}
        />
      )}
      {syncConflict && (
        <ConflictModal
          conflict={syncConflict}
          onTakeRemote={() => {
            const { run: remote } = syncConflict.remote;
            replaceRun(remote);
            cloudRef.current?.adopt(remote);
            if (account) rememberShared(account.id, remote);
            setSyncConflict(null);
            setCloudReady(true);
            setNotice("계정에 저장된 런을 불러왔습니다.");
          }}
          onKeepLocal={() => {
            setSyncConflict(null);
            setCloudReady(true);
            saveToCloud(run ?? syncConflict.local, syncConflict.remote.run.runId);
          }}
          onLater={() => {
            setSyncConflict(null);
            setNotice("고를 때까지 진행은 이 기기에만 저장됩니다.");
          }}
        />
      )}
    </div>
  );
}

function GameTable({
  run,
  framePhase,
  picks,
  selectedIds,
  lastBreakdown,
  scorePlayback,
  discardPlayback,
  aftermathFeedback,
  displayRoundScore,
  transferRemainingScore,
  notice,
  handSort,
  onToggleCard,
  onPlaceCard,
  onReturnCard,
  onArrange,
  orderHint,
  onDealCard,
  onUseCatalyst,
  onSellCore,
  onMoveCore,
  onSellCatalyst,
  onSort,
  onClear,
  onOpenGuide,
  onOpenDeck,
  onOpenSettings,
  onCoinTick,
  onPlay,
  onDiscard,
  onHotSwap,
  onStartRound,
  onSkipRound,
  onClaimReward,
  onBuyOffer,
  onRerollShop,
  onSelectDeckTarget,
  onTakePack,
  onPackOpen,
  onPackReveal,
  onReceiptTick,
  onRareLanding,
  onLeaveShop,
}: {
  run: RunState;
  framePhase: RunFramePhase;
  picks: Picks;
  selectedIds: string[];
  lastBreakdown: ScoreBreakdown | null;
  scorePlayback: ScorePlayback | null;
  discardPlayback: DiscardPlayback | null;
  aftermathFeedback: AftermathFeedback | null;
  displayRoundScore: number;
  transferRemainingScore?: number;
  notice: string;
  handSort: HandSort | null;
  onToggleCard: (id: string) => void;
  onPlaceCard: (id: string, slot: number) => void;
  onReturnCard: (id: string, instead?: string | null) => void;
  onArrange: () => void;
  /** Until a card has been moved on the table once, the table says that it can be. */
  orderHint: boolean;
  onDealCard: (step: number) => void;
  onUseCatalyst: (id: CatalystId, cardIds: readonly string[]) => void;
  onSellCore: (instanceId: string) => void;
  onMoveCore: (instanceId: string, step: number) => void;
  onSellCatalyst: (id: CatalystId) => void;
  onSort: (sort: HandSort) => void;
  onClear: () => void;
  onOpenGuide: () => void;
  onOpenDeck: () => void;
  onOpenSettings: () => void;
  onCoinTick: (progress: number, last: boolean) => void;
  onPlay: () => void;
  onDiscard: () => void;
  onHotSwap: (color: CardColor) => void;
  onStartRound: () => void;
  onSkipRound: () => void;
  onClaimReward: (choice: BossRewardChoice, dropTrophy: number) => void;
  onBuyOffer: (offer: ShopOffer) => void;
  onRerollShop: () => void;
  onSelectDeckTarget: (offer: DeckWorkShopOffer, card: GameCard) => void;
  onTakePack: (choiceIds: readonly string[], targetCardId?: string) => void;
  onPackOpen: () => void;
  onPackReveal: (index: number) => void;
  onReceiptTick: (step: number) => void;
  onRareLanding: (rarity: "rare" | "legendary") => void;
  onLeaveShop: () => void;
}) {
  const [cachedReward, setCachedReward] = useState(run.pendingReward ?? null);
  const [cachedShop, setCachedShop] = useState(run.shop ?? null);
  if (run.pendingReward && run.pendingReward !== cachedReward) {
    setCachedReward(run.pendingReward);
  }
  if (run.shop && run.shop !== cachedShop) {
    setCachedShop(run.shop);
  }

  const currentScoreEvent = scorePlayback && scorePlayback.phase !== "moving"
    ? scorePlayback.events[scorePlayback.eventIndex] ?? null
    : null;
  const selectedCards = selectedIds
    .map((id) => run.hand.find((card) => card.id === id))
    .filter((card): card is GameCard => Boolean(card));
  const allowShortcut = run.jokers.some((joker) => joker.jokerId === "shortcut-bridge");
  const mergeColorPairs = run.jokers.some((joker) => joker.jokerId === "chromatic-lens");
  const selectedHandName = selectedCards.length > 0
    ? HAND_RULES[evaluateHand(selectedCards, { allowShortcut, mergeColorPairs }).type].name
    : null;
  const shown = selectedHandName
    ? null
    : scorePlayback
      ? currentScoreEvent ? scorePlayback.breakdown : null
      : lastBreakdown;
  const resolvingScore = Boolean(scorePlayback);
  const inputLocked = resolvingScore || Boolean(discardPlayback);
  const pickedCards = useMemo(
    () => picks.map((id) => run.hand.find((card) => card.id === id) ?? null),
    [picks, run.hand],
  );
  const reactionPlan = useMemo(() => planReactions(run, pickedCards), [run, pickedCards]);
  const handHints = useMemo(() => reactionHints(run, pickedCards), [run, pickedCards]);
  const displayHand = useMemo(() => sortHand(
    scorePlayback
      ? scorePlayback.handBefore.filter((card) => !scorePlayback.cards.some((played) => played.id === card.id))
      : run.hand,
    handSort,
  ), [handSort, run.hand, scorePlayback]);
  /** The catalyst waiting for its cards. */
  const [aiming, setAiming] = useState<CatalystId | null>(null);
  const cue = inputLocked ? {} : guideCue(run, selectedIds);
  const scorePhase = scorePlayback?.phase
    ?? (discardPlayback ? "direct-discard" : selectedHandName ? "selecting" : "idle");
  const displayedDrawPile = scorePlayback?.drawPileBefore ?? run.drawPile;
  const displayedDiscardPile = scorePlayback?.discardPileBefore ?? run.discardPile;
  const referenceHand = scorePlayback?.handBefore ?? run.hand;
  const deckReferenceCards = useMemo(
    () => [...displayedDrawPile, ...displayedDiscardPile, ...referenceHand],
    [displayedDiscardPile, displayedDrawPile, referenceHand],
  );
  const scoreTier: "normal" | "great" | "mega" | "overkill" = (() => {
    if (!scorePlayback || scorePlayback.phase === "moving" || scorePlayback.phase === "discarding") {
      return "normal";
    }
    const isPeakPhase =
      currentScoreEvent?.type === "final-score"
      || scorePlayback.phase === "transferring";
    const liveTotal = isPeakPhase
      ? scorePlayback.breakdown.total
      : (currentScoreEvent?.currentTotal ?? 0);
    const willClear = scorePlayback.roundScoreBefore + scorePlayback.breakdown.total >= run.target;
    if (
      (isPeakPhase && willClear && liveTotal >= run.target * 0.72)
      || liveTotal >= run.target
      || liveTotal >= 1200
    ) {
      return "overkill";
    }
    if (liveTotal >= run.target * 0.6 || liveTotal >= 550) return "mega";
    if (liveTotal >= run.target * 0.35 || liveTotal >= 200) return "great";
    return "normal";
  })();
  // Until its score has run out, a hand leaves the rack as it was played.
  const shownRun = useMemo(() => (scorePlayback ? { ...run, ...scorePlayback.heldBefore } : run), [run, scorePlayback]);
  return (
    <RunFrame
      run={shownRun}
      phase={framePhase}
      notice={notice}
      selectedCount={selectedIds.length}
      breakdown={shown}
      scoreEvent={currentScoreEvent}
      scoreTier={scoreTier}
      displayRoundScore={displayRoundScore}
      transferRemainingScore={transferRemainingScore}
      isResolving={resolvingScore}
      isTransferring={scorePlayback?.phase === "transferring"}
      isDiscarding={Boolean(discardPlayback)}
      scorePhase={scorePhase}
      previewHandName={selectedHandName}
      showingLastHand={!scorePlayback && !selectedHandName && Boolean(lastBreakdown)}
      discardsLeft={run.discardsLeft - (scorePlayback?.breakdown.aftermath?.discards ?? 0)}
      inputLocked={inputLocked}
      cueCatalyst={cue.button === "catalyst"}
      drawPile={displayedDrawPile}
      deckReferenceCards={deckReferenceCards}
      onCoreColor={run.phase === "playing" ? onHotSwap : undefined}
      onUseCatalyst={(id) => {
        if (CATALYSTS[id].targets) setAiming(id);
        else onUseCatalyst(id, []);
      }}
      onSellCore={onSellCore}
      onMoveCore={onMoveCore}
      onSellCatalyst={onSellCatalyst}
      onOpenGuide={onOpenGuide}
      onOpenDeck={onOpenDeck}
      onOpenSettings={onOpenSettings}
      onCoinTick={onCoinTick}
      renderStage={({ phase: stagePhase, transitioning, overlayHost }) => {
        if (stagePhase === "select") {
          return (
            <RouteView
              run={run}
              disabled={transitioning}
              onStart={onStartRound}
              onSkip={onSkipRound}
            />
          );
        }

        if (stagePhase === "reward") {
          return (
            <RoundRewardView
              key={`${run.runId}:${run.roundNumber}`}
              run={run}
              reward={run.pendingReward ?? cachedReward}
              claiming={transitioning}
              onClaim={onClaimReward}
              onTick={onReceiptTick}
            />
          );
        }

        if (stagePhase === "shop") {
          return (
            <ShopView
              run={run}
              shopOverride={cachedShop}
              disabled={transitioning}
              overlayHost={overlayHost}
              onBuy={onBuyOffer}
              onReroll={onRerollShop}
              onNext={onLeaveShop}
              onSelectDeckTarget={onSelectDeckTarget}
              onTakePack={onTakePack}
              onPackOpen={onPackOpen}
              onPackReveal={onPackReveal}
              onRareLanding={onRareLanding}
            />
          );
        }

        return (
          <div className="rf-play-stage">
            {aiming && overlayHost && !inputLocked && run.catalysts.includes(aiming) && createPortal(
              <CardPicker
                title={CATALYSTS[aiming].name}
                art={catalystArtPath(aiming)}
                effect={CATALYSTS[aiming].description}
                cards={displayHand}
                layout="hand"
                min={CATALYSTS[aiming].targets!.min}
                max={catalystReach(run, aiming)}
                ordered={aiming === "color-overdrive" || aiming === "mold-press"}
                preview={(cardIds) => (catalystBlock(run, aiming, cardIds.length) ? null : spendCatalyst(run, aiming, cardIds).hand)}
                confirmLabel="사용"
                onCancel={() => setAiming(null)}
                onConfirm={(cardIds) => {
                  setAiming(null);
                  onUseCatalyst(aiming, cardIds);
                }}
              />,
              overlayHost,
            )}
            <section
              className={`deck-resolve-zone${scorePlayback ? " has-played-cards" : ""}${scorePlayback?.phase === "discarding" ? " is-discarding" : ""}${scoreTier !== "normal" ? ` is-tier-${scoreTier}` : ""}`}
              aria-label="제출 카드와 출력 계산 영역"
              data-score-phase={scorePhase}
              data-score-event={currentScoreEvent?.type}
              data-score-tier={scoreTier}
            >
              {(scorePlayback ? Math.max(0, (run.poison ?? 0) - (scorePlayback.breakdown.aftermath?.poison ?? 0)) : (run.poison ?? 0)) > 0 && (() => {
                const displayedPoison = scorePlayback
                  ? Math.max(0, (run.poison ?? 0) - (scorePlayback.breakdown.aftermath?.poison ?? 0))
                  : (run.poison ?? 0);
                return (
                  <span
                    className={`rp-table-poison${currentScoreEvent?.sourceKind === "table" ? " is-firing" : ""}${aftermathFeedback?.poison ? " is-added" : ""}`}
                    title={`이번 라운드의 모든 점화에 연료 +${displayedPoison}`}
                  >
                    독 +{displayedPoison}
                  </span>
                );
              })()}
              {aftermathFeedback && (aftermathFeedback.draws > 0 || aftermathFeedback.poison > 0 || aftermathFeedback.settled.length > 0 || aftermathFeedback.volatileBroken > 0) && (
                <div className="rp-aftermath-pops" key={aftermathFeedback.key} aria-hidden="true">
                  {aftermathFeedback.draws > 0 && <span className="rp-aftermath-chip is-draw">카드 +{aftermathFeedback.draws}</span>}
                  {aftermathFeedback.poison > 0 && <span className="rp-aftermath-chip is-poison">독 +{aftermathFeedback.poison}</span>}
                  {aftermathFeedback.settled.length > 0 && <span className="rp-aftermath-chip is-settled">원소 굳음</span>}
                  {aftermathFeedback.volatileBroken > 0 && <span className="rp-aftermath-chip is-volatile">휘발 소멸</span>}
                </div>
              )}
              {scorePlayback ? (
                <>
                  <PlayedCardsView
                    cards={scorePlayback.cards}
                    slots={scorePlayback.slots}
                    breakdown={scorePlayback.breakdown}
                    scoreEvents={scorePlayback.events}
                    scoreEvent={currentScoreEvent}
                    scoreEventIndex={scorePlayback.eventIndex}
                    playbackPhase={scorePlayback.phase}
                  />
                  {/* On screen the stamps and the left rail say it; this is for screen readers. */}
                  {currentScoreEvent && <output className="dm-sr-only" key={currentScoreEvent.id}>{currentScoreEvent.label} {formatScoreEventValue(currentScoreEvent)}</output>}
                </>
              ) : (
                <ReactionTable
                  run={run}
                  plan={reactionPlan}
                  picked={pickedCards}
                  locked={inputLocked}
                  isMuted={(card) => isMutedBy(activeBoss(run), card)}
                  discardingIds={discardPlayback?.cardIds}
                  onPlace={onPlaceCard}
                  onReturn={onReturnCard}
                  hint={cue.line}
                  justSettledSlots={aftermathFeedback?.settled}
                />
              )}
            </section>

            <section className="table-hand-stage deck-hand-stage" aria-label="손패와 행동">
              <div className="deck-hand-meta">
                {run.charged?.map((id) => (
                  <p className="deck-charged" key={id}>
                    <img src={catalystArtPath(id)} alt="" />
                    <EffectText text={CATALYSTS[id].description} />
                  </p>
                ))}
                <div className="table-hand-tools selection-tools">
                  <button type="button" disabled={inputLocked || selectedIds.length === 0} onClick={onClear}><span>해제</span></button>
                  <output>{selectedIds.length}/5</output>
                  <button type="button" disabled={inputLocked || selectedIds.length === 0} onClick={onArrange} title="패턴과 원소 반응만 보고 순서를 맞춥니다"><span>자동 배치</span></button>
                  {!inputLocked && <ReactionSum plan={reactionPlan} />}
                  {orderHint && !reactionPlan.reactions.length && !cue.line && <small className="rp-order-hint">카드를 끌어 원하는 칸에 놓을 수 있습니다</small>}
                </div>
              </div>
              <HandView cards={displayHand} selectedIds={selectedIds} resolving={inputLocked} scoreEvent={scorePlayback?.phase === "scoring" ? currentScoreEvent : null} isMuted={(card) => isMutedBy(activeBoss(run), card)} hints={handHints} cue={cue} onToggleCard={onToggleCard} onPlaceCard={onPlaceCard} onDeal={onDealCard} />
              <div className="table-action-dock">
                <button id="play-hand-button" type="button" className={`table-action play-action${cue.button === "play" ? " is-cue" : ""}`} disabled={inputLocked || !selectedIds.length} onClick={onPlay}><span>{resolvingScore ? "출력 계산" : "점화"}</span></button>
                <SortControl value={handSort} disabled={inputLocked} onChange={onSort} />
                <button id="discard-button" type="button" className={`table-action discard-action${cue.button === "discard" ? " is-cue" : ""}`} disabled={inputLocked || !selectedIds.length || run.discardsLeft < 1} onClick={onDiscard}><span>{discardPlayback ? "배출 중" : "배출"}</span></button>
              </div>
            </section>
          </div>
        );
      }}
    />
  );
}

function SortControl({ value, disabled, onChange }: { value: HandSort | null; disabled: boolean; onChange: (sort: HandSort) => void }) {
  return (
    <div className="deck-sort-control deck-sort-control-two-way" role="group" aria-label="손패 정렬">
      <span>손패 정렬</span>
      {([["rank", "숫자"], ["color", "색상"]] as const).map(([sort, label]) => (
        <button key={sort} type="button" className={value === sort ? "active" : undefined} disabled={disabled} aria-pressed={value === sort} aria-label={`손패를 항상 ${label}순으로 정렬`} onClick={() => onChange(sort)}>{label}</button>
      ))}
    </div>
  );
}

function postRank(run: RunState, playerId: string): Promise<Response> {
  return fetch("/api/leaderboard", {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json", ...playerHeader(playerId) },
    body: JSON.stringify({ snapshot: run }),
  });
}

function ConflictModal({ conflict, onTakeRemote, onKeepLocal, onLater }: {
  conflict: CloudConflict;
  onTakeRemote: () => void;
  onKeepLocal: () => void;
  onLater: () => void;
}) {
  const { local, remote } = conflict;
  const facts = (run: RunState) => (
    <>
      <b>{isEndless(run) ? "무한 · " : ""}STAGE {run.ante} · {ROUND_LABEL[run.round]}</b>
      <small>누적 출력 {run.stats.totalScore.toLocaleString()}</small>
    </>
  );
  return (
    <Modal title="어느 런을 이어 할까요?" onClose={onLater} wide>
      <div className="confirm-body">
        <p>이 기기와 계정에 서로 다른 런이 있습니다. 고른 쪽으로 이어집니다.</p>
        <div className="conflict-grid">
          <div className="conflict-card"><span>이 기기</span>{facts(local)}</div>
          <div className="conflict-card remote"><span>계정 · {new Date(remote.updatedAt).toLocaleString("ko-KR")}</span>{facts(remote.run)}</div>
        </div>
        <div className="confirm-actions">
          <button type="button" className="secondary-button" onClick={onTakeRemote}>계정의 런</button>
          <button type="button" className="primary-button" onClick={onKeepLocal}>이 기기의 런</button>
        </div>
      </div>
    </Modal>
  );
}

function ResultView({
  run,
  notice,
  signedIn,
  onRank,
  firstClear,
  onRestart,
  onEndless,
  onLobby,
}: {
  run: RunState;
  notice: string;
  signedIn: boolean;
  onRank: () => void;
  firstClear: boolean;
  onRestart: (heat: number) => void;
  onEndless: () => void;
  onLobby: () => void;
}) {
  const won = run.phase === "won";
  const deck = deckOf(run);
  const { coreSlots } = rulesOf(run);
  const { heat = 0 } = run;
  // A deck opens on the first plain win; every hotter win opens the next heat.
  const nextDeck = won && !heat ? deckAfter(deck.id) : null;
  const nextHeat = won && heat < MAX_HEAT ? heat + 1 : null;
  const shortfall = Math.max(0, run.target - run.score);
  const achievedPct = run.target > 0 ? Math.min(100, Math.round((run.score / run.target) * 100)) : 0;
  const shortfallPct = won ? 0 : Math.max(1, 100 - achievedPct);
  const boss = activeBoss(run);
  // The boss that ended the run, or the one that fell to win it.
  const lastBoss = run.round === "boss" ? boss : null;
  const totalBossLost = run.stats.bossScoreLost ?? 0;
  const roundBossLost = run.stats.roundBossScoreLost ?? 0;

  // Most-used pattern from run telemetry
  const countEntries = Object.entries(run.stats.handTypeCounts ?? {}) as Array<[HandType, number]>;
  const topPatternEntry = countEntries.sort((a, b) => b[1] - a[1])[0];
  const topPatternLabel = topPatternEntry
    ? `${HAND_RULES[topPatternEntry[0]].name} (${topPatternEntry[1]}회)`
    : "기록 없음";

  // Highest-scoring combo
  const bestHand = run.stats.bestHand ?? null;
  const bestRecipeText = bestHand?.recipe?.length
    ? bestHand.recipe.join(" × ")
    : "단일 점화";

  // Synthesize actionable "What to change next run" hints on Game Over
  const tips: string[] = [];
  if (!won) {
    if (boss && roundBossLost > 0) {
      tips.push(`보스 디버프(${boss.title})로 이번 라운드에서 출력 ${roundBossLost.toLocaleString()}을 잃었습니다. ${boss.counterTip}`);
    } else if (boss) {
      tips.push(`STAGE ${run.ante} 보스(${boss.title}) 대비: ${boss.counterTip}`);
    }
    if (run.jokers.length < 3) {
      tips.push(`코어 슬롯이 비어 있었습니다(${run.jokers.length}/${coreSlots}). 초반 보급소에서 시너지 코어를 채워 연료와 온도를 함께 키워보세요.`);
    }
    if (run.coins >= 12) {
      tips.push(`지갑에 ${run.coins}¢가 남아 있었습니다. 보스전 직전 보급소에서 덱 개조나 연료팩에 과감히 투자해 보세요.`);
    }
    if (topPatternEntry && (topPatternEntry[0] === "high-card" || topPatternEntry[0] === "pair") && tips.length < 3) {
      tips.push(`${HAND_RULES[topPatternEntry[0]].name} 비중이 높았습니다. 배출로 동색·직렬을 만들거나 패턴 강화로 주력 패턴 레벨을 올려보세요.`);
    }
    if (run.catalysts.length > 0 && tips.length < 3) {
      tips.push(`쓰지 않은 촉매가 ${run.catalysts.length}장 남았습니다. 보스전에서 아끼지 말고 쓰세요.`);
    }
    if (tips.length === 0) {
      tips.push("초반 스타터 코어 방향에 맞춰 덱 개조(강화·색상 변경·제거)로 덱을 압축하면 중후반 폭발력이 크게 올라갑니다.");
    }
  }

  return (
    <main className="result-view">
      <section className={`result-card result-card--postmortem${won ? " is-won" : " is-lost"}`}>
        <div className="result-top">
          {lastBoss
            ? <BossPortrait bossId={lastBoss.bossId} className="result-boss" />
            : <div className="result-symbol">{won ? "✓" : "×"}</div>}
          <div>
            <span className="kicker">{won ? "노심 돌파 · VICTORY" : "런 종료 · 사고 보고서"}</span>
            <h1>{won ? "멜트다운 달성!" : boss ? `${boss.bossName}에게 패배` : `목표까지 ${shortfallPct}% 부족`}</h1>
            <p>
              {won
                ? `${deck.name}${heat ? ` 위험 ${heat}단계로` : "으로"} 보스 다섯을 모두 쓰러뜨렸습니다`
                : `STAGE ${run.ante} · ${ROUND_LABEL[run.round]}에서 출력 ${run.score.toLocaleString()} / ${run.target.toLocaleString()} (${shortfall.toLocaleString()} 남음)`}
            </p>
          </div>
        </div>

        {!won && (
          <div className="result-shortfall-bar" aria-label={`목표 달성률 ${achievedPct}%`}>
            <div className="result-shortfall-bar__track">
              <div className="result-shortfall-bar__fill" style={{ width: `${achievedPct}%` }} />
            </div>
            <div className="result-shortfall-bar__meta">
              <span>달성 {achievedPct}% ({run.score.toLocaleString()})</span>
              <strong>목표까지 -{shortfall.toLocaleString()} ({shortfallPct}% 부족)</strong>
            </div>
          </div>
        )}

        <div className="result-postmortem-grid">
          <article className="result-metric">
            <span>가장 많이 사용한 패턴</span>
            <b>{topPatternLabel}</b>
            <small>점화 {run.stats.handsPlayed}회 · {run.stats.roundsCleared}라운드 클리어</small>
          </article>
          <article className="result-metric is-highlight">
            <span>최대 출력 조합</span>
            <b>{(bestHand?.total ?? run.stats.highestHandScore).toLocaleString()}</b>
            <small>{bestRecipeText}</small>
          </article>
          <article className={`result-metric${totalBossLost > 0 ? " is-danger" : ""}`}>
            <span>{totalBossLost > 0 || boss ? "보스에게 잃은 출력" : "누적 출력"}</span>
            <b>
              {totalBossLost > 0 || boss
                ? `-${(roundBossLost > 0 ? roundBossLost : totalBossLost).toLocaleString()}`
                : `${run.stats.totalScore.toLocaleString()}`}
            </b>
            <small>
              {boss
                ? `${boss.title} · 누적 손실 -${totalBossLost.toLocaleString()}`
                : totalBossLost > 0
                  ? "런 전체 보스 디버프 누적 손실"
                  : `보유 코어 ${run.jokers.length}/${coreSlots} · 잔여 ${run.coins}¢`}
            </small>
          </article>
          <article className="result-metric">
            <span>보유 빌드 & 누적 출력</span>
            <b>{run.stats.totalScore.toLocaleString()}</b>
            <small>
              {run.jokers.length > 0
                ? run.jokers.map((j) => JOKER_CATALOG[j.jokerId].name).join(" · ")
                : "장착한 코어 없음"}
            </small>
          </article>
        </div>

        {firstClear && nextHeat && (
          <section className="result-unlock" aria-label="해금된 위험 단계">
            <img src={deckBackPath(deck.id)} alt="" />
            <div>
              <span>{deck.name}</span>
              <strong>위험 {nextHeat} 해금</strong>
              <small><i>{HEAT_LEVELS[nextHeat - 1].description}</i></small>
            </div>
          </section>
        )}
        {nextDeck && firstClear && (
          <section className="result-unlock" aria-label="해금된 덱">
            <img src={deckBackPath(nextDeck.id)} alt="" />
            <div>
              <span>새 덱 해금</span>
              <strong>{nextDeck.name}</strong>
              <small><b>{nextDeck.perk}</b><i>{nextDeck.penalty}</i></small>
            </div>
          </section>
        )}

        {!won && tips.length > 0 && (
          <section className="result-tips" aria-label="다음 런 전략 힌트">
            <h2>다음엔 이걸 바꿔보세요</h2>
            <ul>
              {tips.slice(0, 3).map((tip, index) => (
                <li key={index}>{tip}</li>
              ))}
            </ul>
          </section>
        )}

        {notice && <div className="status-strip">{notice}</div>}
        <div className="result-actions">
          <button type="button" className="secondary-button" onClick={onLobby}>로비로</button>
          <button type="button" className="primary-button" onClick={won ? onEndless : () => onRestart(heat)}>{won ? "무한 모드" : "다시 도전"}</button>
          <button type="button" className="secondary-button" onClick={onRank}>{signedIn ? "랭킹에 기록 올리기" : "로그인하고 기록 올리기"}</button>
        </div>
      </section>
    </main>
  );
}
