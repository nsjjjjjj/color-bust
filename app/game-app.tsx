"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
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
  sellJoker,
  sellValue,
  setHotSwapColor,
  skipRound,
  startRound,
  takePackChoices,
  spendCatalyst,
  type BossRewardChoice,
} from "../lib/game/engine";
import { HEAT_LEVELS, MAX_HEAT, deckAfter, deckOf } from "../lib/game/decks";
import { CATALYSTS, CATALYST_IDS } from "../lib/game/catalysts";
import { COATING_IDS } from "../lib/game/coatings";
import { evaluateHand } from "../lib/game/hands";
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
import { REACTIONS, bestChainLength } from "../lib/game/reactions";
import { buildScoreEvents, scoreShares, type ScoreEvent } from "../lib/game/score-events";
import { reactionTuning } from "../lib/game/scoring";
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
import { guideCue } from "../lib/ui/guide-cue";
import { NEW_PROGRESS, mergeProgress, progressAfter, readProgress, type Progress } from "../lib/ui/progress";
import { useFullscreen, type FullscreenState } from "../lib/ui/use-fullscreen";
import { AccountModal } from "./components/account-modal";
import { EffectText } from "./components/card-info";
import { CollectionView } from "./components/collection-view";
import { DeckSelect, deckBackPath } from "./components/deck-select";
import { DeckInspector, HandGuide, ShortcutGuide } from "./components/game-reference";
import { ShopView } from "./components/shop-view";
import type { RunFramePhase } from "./components/game-side-panels";
import { DISCARD_FLIGHT_MS, DISCARD_STEP_MS, HandView, PlayedCardsView, SUBMIT_FLIGHT_MS, SUBMIT_STEP_MS } from "./components/hand-view";
import { Lobby, type RunSummary } from "./components/lobby";
import { Modal } from "./components/modal";
import { RunFrame } from "./components/run-frame";
import { cardFramePath, catalystArtPath, coatingArtPath, modArtPath, packArtPath, patternArtPath, voucherArtPath } from "./components/pixel-art";
import { ReactionTable, reactiveCardIdsForNextSlot } from "./components/reaction-table";
import { RouteView } from "./components/route-view";
import { RoundRewardView } from "./components/round-reward-view";
import { LeaderboardView } from "./components/social-views";
import { StarterDraftModal } from "./components/starter-draft-modal";
import { BossIntro } from "./components/boss-intro";
import { BossPortrait } from "./components/route-art";
import { boxOf, burnAway, flyCopy, flyPicture, flyToken, leaveFrom, offscreen } from "./fx/flights";
import { COLLIDE_MS, FxStage, fx } from "./fx/stage";
import { FX_THEMES, MOD_FX, SUIT_FX, type ArenaScene } from "./fx/themes";
import {
  audioSceneForBossAnte,
  scoreScaleSemitones,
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
  readonly handBefore: readonly GameCard[];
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
/** Gap between two crystal collisions when a cleared round overflows. */
const OVERFLOW_STEP_MS = 230;
/** A draw that can reach this chain gets announced. */
const CRITICAL_CHAIN = 6;

/** Highest chain step used for pitch and tempo; later hits hold the peak. */
const CHAIN_PEAK = 12;
const ROLL_TICKS = 10;

function shellQuery(selector: string): Element | null {
  return document.querySelector(`.deck-game-shell ${selector}`);
}

function handCardElement(cardId: string): HTMLElement | null {
  return document.querySelector(`.deck-game-shell .deck-hand-card[data-card-id="${CSS.escape(cardId)}"]`);
}

function playedCardElement(cardId: string): Element | null {
  return shellQuery(`.deck-played-card[data-card-id="${CSS.escape(cardId)}"]`);
}

/** The chain bonus: everything freezes, then the multiplier slams down. */
function showChainBurst(event: ScoreEvent, playEffect: (name: SoundEffect, options?: EffectPlaybackOptions) => void): void {
  const chain = event.chain ?? 3;
  fx.hitStop(HIT_STOP_MS, () => {
    fx.slam(event.label, `온도 ×${event.multiplier ?? 1}`);
    playEffect("chain-burst", { playbackRate: Math.max(0.82, 1.06 - chain * 0.03), maxVoices: 1 });
    const table = shellQuery(".deck-played-layout");
    fx.hit({ shake: Math.min(1, 0.6 + chain * 0.08), surge: 1, theme: "forge", from: table, power: 2 });
    fx.hit({ shake: 0, surge: 1, color: "#ffd36b", theme: "prism", from: table, power: 1.6 });
  });
}

/** Blows the two elements up between their cards, louder and higher along a chain. */
function showReaction(event: ScoreEvent, card: GameCard | undefined, playEffect: (name: SoundEffect, options?: EffectPlaybackOptions) => void): void {
  const reaction = REACTIONS.find(({ id }) => id === event.sourceEffectId);
  if (!reaction || !card) return;
  const link = (event.chain ?? 1) - 1;
  const source = playedCardElement(card.id);
  const partner = event.partnerCardId ? playedCardElement(event.partnerCardId) : null;
  const met = reaction.colors.find((color) => color !== card.color) ?? card.color;
  fx.detonate({
    reaction: reaction.id,
    name: reaction.name,
    card: source,
    partner,
    others: [...document.querySelectorAll(".deck-game-shell .deck-played-card")].filter((element) => element !== source && element !== partner),
    themes: [SUIT_FX[card.color], SUIT_FX[met]],
    power: 1 + link * 0.6,
  }, () => playEffect(`reaction-${reaction.id}`, { semitoneOffset: link, gain: 0.85 + link * 0.05, maxVoices: 3 }));
}

const TOKEN_MS = 190;

/** Carries what a step gave from the thing that gave it to the box that counts it. */
function sendScoreTokens(event: ScoreEvent): void {
  const table = shellQuery(".deck-played-layout");
  const chips = shellQuery(".mobile-run-rail-chips strong");
  const heat = shellQuery(".mobile-run-rail-mult strong");
  if (!table || !chips || !heat) return;
  if (event.type === "final-score") {
    const total = shellQuery(".mobile-run-rail-preview-total strong");
    if (!total) return;
    flyToken(chips.textContent ?? "", "chips", chips, total, { arc: 0, duration: 150 });
    flyToken(heat.textContent ?? "", "mult", heat, total, { arc: 0, duration: 150 });
    return;
  }
  const from = (event.sourceCardId && (playedCardElement(event.sourceCardId) ?? handCardElement(event.sourceCardId)))
    || (event.sourceKind === "mod" && shellQuery(".modifier-rail-slot-current"))
    || (event.sourceKind === "trophy" && shellQuery(".rp-trophy-card"))
    || (event.sourceKind === "table" && shellQuery(".rp-table-poison"))
    || table;
  const sign = event.operation === "set-base" ? "" : "+";
  if (event.value && event.operation !== "set-score") flyToken(`${sign}${event.value}`, "chips", from, chips, { duration: TOKEN_MS });
  if (event.multiplier && event.multiplierMode === "multiplicative") {
    flyToken(`×${Number(event.multiplier.toFixed(2))}`, "xmult", from, heat, { duration: TOKEN_MS, arc: 44 });
  } else if (event.multiplier) {
    flyToken(`${sign}${event.multiplier}`, "mult", from, heat, { duration: TOKEN_MS });
  }
  const wallet = shellQuery(".mobile-run-rail-wallet");
  if (event.reward && wallet) flyToken(`+${event.reward}¢`, "coins", from, wallet, { duration: TOKEN_MS * 2, arc: 60 });
}

/** Plays the visual side of one scoring step: particles, backdrop, and shake. */
function showScoreImpact(event: ScoreEvent, card: GameCard | undefined, step: number, ratio: number): void {
  const build = Math.min(1, step / CHAIN_PEAK);
  const heldSource = event.sourceCardId
    ? shellQuery(`.deck-hand-card[data-card-id="${CSS.escape(event.sourceCardId)}"] .number-card`)
    : null;
  const source = shellQuery(".deck-played-card.is-source .number-card") ?? heldSource;
  if (event.type === "final-score") {
    fx.hit({ shake: Math.min(0.95, 0.4 + ratio * 0.45), surge: Math.min(1, 0.4 + ratio * 0.5), color: "#ffe9a8" });
    return;
  }
  const multiplied = event.operation === "multiply-score";
  const weight = multiplied ? 0.5 : event.operation === "add-multiplier" ? 0.24 : 0.13;
  const shake = weight + build * 0.12;
  if (event.sourceKind === "table") {
    const origin = shellQuery(".rp-table-poison") ?? shellQuery(".deck-played-layout");
    fx.hit({ shake: shake + 0.08, theme: "venom", from: origin, power: 1.4 });
    return;
  }
  if (event.sourceKind === "mod") {
    const jokerId = event.sourceEffectId as JokerId;
    const [theme] = MOD_FX[jokerId] ?? ["circuit"];
    const slot = shellQuery(".modifier-rail-slot-current");
    fx.hit({ shake, theme, from: slot ?? source, power: multiplied ? 1.8 : 1.1, art: modArtPath(jokerId) });
    if (source) fx.hit({ shake: 0, theme, from: source, power: multiplied ? 1.4 : 0.7 });
    return;
  }
  if (event.sourceKind === "trophy") {
    fx.hit({ shake: shake + 0.06, theme: "gold", from: source ?? shellQuery(".deck-played-layout"), power: 1.2 });
    return;
  }
  if (event.sourceKind === "catalyst") {
    fx.hit({ shake: shake + 0.12, theme: "prism", from: shellQuery(".deck-played-layout"), power: 1.6, art: catalystArtPath(event.sourceEffectId as CatalystId) });
    return;
  }
  if (card) {
    const theme = event.sourceEffectId === "coating-gilt"
      ? "gold"
      : event.sourceEffectId === "coating-heatsink"
        ? "fire"
        : SUIT_FX[card.color];
    fx.hit({ shake, theme, from: source, power: 0.75 + build * 0.7 + (event.type === "card-effect" ? 0.4 : 0) });
    return;
  }
  fx.hit({ shake, color: "#ffffff" });
}

function scoreCountUpDuration(event: ScoreEvent, scoreDelta: number): number {
  const magnitude = Math.abs(scoreDelta);
  const byMagnitude = magnitude <= 75
    ? 95
    : magnitude <= 350
      ? 145
      : magnitude <= 1_500
        ? 200
        : magnitude <= 6_000
          ? 260
          : 320;
  if (event.emphasis === "final") return Math.max(240, byMagnitude);
  if (event.emphasis === "strong") return Math.max(200, byMagnitude);
  return byMagnitude;
}

function scoreEventPlaybackDelay(
  event: ScoreEvent | undefined,
  previousTotal: number,
  reducedMotion: boolean,
  step: number,
): number {
  if (reducedMotion) return 60;
  if (!event) return 180;
  // Long chains speed up, then the final slam lands at full length.
  const tempo = event.type === "final-score" ? 1 : 1.12 - 0.045 * Math.min(CHAIN_PEAK, step);
  const baseHold = event.emphasis === "final"
    ? 440
    : event.emphasis === "strong"
      ? 310
      : event.emphasis === "subtle"
        ? 115
        : 195;
  // Crisp rhythmic beat on multiplier / catalyst surges without feeling frozen
  const chain = event.chain ?? 0;
  if (event.sourceEffectId === "chain-burst") return HIT_STOP_MS + 620;
  // An explosion needs room to go off; a long chain still speeds up.
  if (chain > 0) return Math.max(330, 560 - chain * 40);
  const impactBeat = event.operation === "multiply-score"
    ? 120
    : isMultiplierSpikeEvent(event)
      ? 70
      : 0;
  return tempo * Math.max(
    baseHold + impactBeat,
    scoreCountUpDuration(event, event.currentTotal - previousTotal) + 40 + impactBeat,
  );
}

function scoreTransferDuration(total: number): number {
  const magnitude = Math.abs(total);
  if (magnitude <= 250) return 440;
  if (magnitude <= 1_500) return 560;
  if (magnitude <= 8_000) return 680;
  return 780;
}

export function GameApp() {
  const [view, setView] = useState<View>("lobby");
  const [run, setRun] = useState<RunState | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [lastBreakdown, setLastBreakdown] = useState<ScoreBreakdown | null>(null);
  const [online, setOnline] = useState(true);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [utilityModal, setUtilityModal] = useState<UtilityModal>(null);
  const [handSort, setHandSort] = useState<HandSort | null>(null);
  const [highContrast, setHighContrast] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [autoLandscape, setAutoLandscape] = useState(true);
  const [pendingSellId, setPendingSellId] = useState<string | null>(null);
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

  // Warm browser image cache immediately so cards, core, and packs render instantaneously.
  useEffect(() => {
    const urls = [
      ...CARD_COLORS.map((color) => cardFramePath(color)),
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
    setSelectedIds([]);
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
    if (progressLoaded) setLocalSetting("progress", progress).catch(() => undefined);
  }, [progress, progressLoaded]);

  const battleScene: AudioScene = !run
    ? "menu"
    : run.round === "boss"
      ? audioSceneForBossAnte(run.ante)
      : run.round === "big" ? "breakpoint" : "run";
  const audioScene: AudioScene = view !== "game" || !run
    ? "menu"
    : scorePlayback
      ? battleScene
      : run.phase === "shop"
        ? "shop"
        : run.phase === "select"
          ? "route"
          : run.phase === "lost"
            ? "defeat"
            : run.phase === "won" ? "menu" : battleScene;
  const stageBossId = run ? bossForStage(run, run.ante).bossId : null;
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

    const duration = scoreTransferDuration(scorePlayback?.breakdown.total ?? 0);
    let startedAt: number | null = null;
    const animate = (now: number) => {
      startedAt ??= now;
      const progress = Math.min(1, (now - startedAt) / duration);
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
      }
    };
    scoreCountUpFrameRef.current = window.requestAnimationFrame(animate);

    return () => {
      if (scoreCountUpFrameRef.current !== null) {
        window.cancelAnimationFrame(scoreCountUpFrameRef.current);
        scoreCountUpFrameRef.current = null;
      }
    };
  }, [reducedMotion, scoreAnimationActive, scoreAnimationTarget, scorePlayback?.breakdown.total]);

  // The rolling total climbs one scale step per tick, so every payout ends on a peak.
  const rollTotal = scorePlayback?.breakdown.total ?? 0;
  const rollStep = scoreAnimationActive && rollTotal > 0
    ? Math.max(0, Math.min(ROLL_TICKS, Math.floor(ROLL_TICKS * (1 - (scoreAnimationTarget - displayRoundScore) / rollTotal))))
    : -1;
  useEffect(() => {
    if (rollStep < 0) return;
    playEffect("score-roll", { semitoneOffset: scoreScaleSemitones(rollStep), maxVoices: 2 });
  }, [playEffect, rollStep]);

  const clearedPlaybackKey = scorePlayback?.phase === "discarding" && scorePlayback.breakdown.roundReward > 0
    ? scorePlayback.key
    : null;
  useEffect(() => {
    if (clearedPlaybackKey === null) return;
    playEffect("round-clear", { maxVoices: 1 });
    fx.confetti();
    fx.hit({ shake: 0.55, surge: 1, color: "#ffe9a8" });
    // The cards still in hand crash into each other and spill their crystals.
    const cardInHand = (id: string) => shellQuery(`.deck-hand-card[data-card-id="${CSS.escape(id)}"]`);
    const timers = (latestRunRef.current?.pendingReward?.overflow ?? []).flatMap(([left, right], index) => [
      window.setTimeout(() => fx.collide(cardInHand(left), cardInHand(right), 1.2 + index * 0.4), index * OVERFLOW_STEP_MS),
      window.setTimeout(() => {
        playEffect("fx-gold", { semitoneOffset: index * 2, maxVoices: 3 });
        playEffect("reaction", { semitoneOffset: index, maxVoices: 2 });
      }, index * OVERFLOW_STEP_MS + COLLIDE_MS),
    ]);
    return () => timers.forEach((timer) => window.clearTimeout(timer));
  }, [clearedPlaybackKey, playEffect]);

  // After a scoring hand, a draw that can chain into the residues is announced
  // like a slot machine's last reel, without saying which cards do it.
  const drawKey = view === "game" && run && !scorePlayback && run.phase === "playing" && run.residues?.length
    ? `${run.runId}:${run.actionLog.length}`
    : null;
  useEffect(() => {
    if (!drawKey) return;
    const timer = window.setTimeout(() => {
      const current = latestRunRef.current;
      if (!current) return;
      const hasMod = (id: JokerId) => current.jokers.some((joker) => joker.jokerId === id);
      const boss = activeBoss(current);
      if (boss?.blocksReactions) return;
      const handOptions = { allowShortcut: hasMod("shortcut-bridge"), mergeColorPairs: hasMod("chromatic-lens") };
      const chain = bestChainLength(
        current.hand,
        (cards) => new Set(evaluateHand(cards, handOptions).scoringCardIds),
        current.residues,
        (card) => isMutedBy(boss, card),
        reactionTuning(current),
      );
      if (chain < CRITICAL_CHAIN) return;
      playEffect("critical-sign", { semitoneOffset: chain - CRITICAL_CHAIN, maxVoices: 1 });
      fx.hit({ shake: 0.12, surge: 0.8, color: "#ff6a1f" });
      fx.slam("임계 징후", `${chain}연쇄 가능`);
      setNotice(`임계 징후! 이 손패로 ${chain}연쇄가 가능합니다.`);
    }, 320);
    return () => window.clearTimeout(timer);
  }, [drawKey, playEffect]);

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
      const vw = Math.round(window.visualViewport?.width ?? window.innerWidth);
      const vh = Math.round(window.visualViewport?.height ?? window.innerHeight);
      root.style.setProperty("--app-vw", `${vw}px`);
      root.style.setProperty("--app-vh", `${vh}px`);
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
        stageWidth > stageHeight && stageHeight <= 600 && stageWidth <= 1000,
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
      const [localRuns, savedContrast, savedMotion, savedAutoLandscape, savedProgress, savedSort] = await Promise.all([
        listLocalRuns<RunState>().catch(() => []),
        getLocalSetting<boolean>("highContrast", false).catch(() => false),
        getLocalSetting<boolean>("reducedMotion", false).catch(() => false),
        getLocalSetting<boolean>("autoLandscape", true).catch(() => true),
        getLocalSetting<unknown>("progress", null).catch(() => null),
        getLocalSetting<unknown>("handSort", null).catch(() => null),
      ]);
      if (cancelled) return;
      setHighContrast(savedContrast);
      setHandSort(readHandSort(savedSort));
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

  const skipScorePlayback = useCallback(() => {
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
  }, [playEffect]);

  const runDeck = run?.deck;
  const overflowPairCount = run?.pendingReward?.overflow?.length ?? 0;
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
        reducedMotion ? 80 : scoreTransferDuration(scorePlayback.breakdown.total) + 80,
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
          setNotice(scorePlayback.breakdown.roundReward > 0
            ? `목표 달성 · ${scorePlayback.breakdown.roundReward}¢ 정산 준비`
            : `${scorePlayback.breakdown.handName} · 출력 ${scorePlayback.breakdown.total.toLocaleString()}`);
          setScorePlayback(null);
        },
        reducedMotion ? 80 : overflowPairCount > 0 ? COLLIDE_MS + overflowPairCount * OVERFLOW_STEP_MS + 480 : 380,
      );
      return () => window.clearTimeout(discardTimer);
    }

    const event = scorePlayback.events[scorePlayback.eventIndex];
    const previousTotal = scorePlayback.eventIndex > 0
      ? scorePlayback.events[scorePlayback.eventIndex - 1]?.currentTotal ?? 0
      : 0;
    const delay = scoreEventPlaybackDelay(event, previousTotal, reducedMotion, scorePlayback.eventIndex);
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
  }, [overflowPairCount, playEffect, reducedMotion, run?.phase, runDeck, scorePlayback]);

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
      setSelectedIds([]);
      setNotice(`${discardPlayback.discardedCount}장 배출 · 이번 라운드에는 다시 나오지 않습니다.`);
      setDiscardPlayback(null);
    }, reducedMotion ? 70 : DISCARD_FLIGHT_MS + (discardPlayback.cardIds.length - 1) * DISCARD_STEP_MS);
    return () => window.clearTimeout(timer);
  }, [discardPlayback, reducedMotion]);

  useEffect(() => {
    if (!scorePlayback || !currentScoreSoundEvent) {
      lastScoreSoundEventRef.current = null;
      fx.setChain(0);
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
    if (currentScoreSoundEvent.type === "base-score") sendScoreTokens(currentScoreSoundEvent);
    if (!audibleTypes.has(currentScoreSoundEvent.type)) return;

    const audibleEvents = scorePlayback.events.filter((event) => audibleTypes.has(event.type));
    const eventStep = audibleEvents.findIndex((event) => event.id === currentScoreSoundEvent.id);
    if (eventStep < 0) return;

    const event = currentScoreSoundEvent;
    sendScoreTokens(event);
    const ratio = Math.min(1.4, Math.max(0, event.currentTotal / Math.max(1, run?.target ?? 300)));
    const card = scorePlayback.cards.find((candidate) => candidate.id === event.sourceCardId)
      ?? scorePlayback.handBefore.find((candidate) => candidate.id === event.sourceCardId);
    const semitoneOffset = scoreScaleSemitones(eventStep);
    fx.setChain(event.chain ?? 0);
    if (event.sourceEffectId === "chain-burst") {
      showChainBurst(event, playEffect);
      return;
    }
    if (event.type === "reaction-effect") {
      showReaction(event, card, playEffect);
      return;
    }
    showScoreImpact(event, card, eventStep, ratio);

    if (event.type === "final-score") {
      playEffect("score-slam", { gain: 0.55 + ratio * 0.35, playbackRate: 1.12 - ratio * 0.16, maxVoices: 1 });
      return;
    }
    if (event.operation === "multiply-score") {
      playEffect("score-xmult", { semitoneOffset: semitoneOffset / 2, maxVoices: 2 });
    } else if (event.operation === "add-multiplier") {
      playEffect("score-mult", { semitoneOffset, maxVoices: 3 });
    } else {
      playScoreEvent(soundEventKey, 0, { semitoneOffset, gain: 0.95 + eventStep * 0.03 });
    }
    if (event.sourceKind === "table") {
      playEffect("fx-venom", { semitoneOffset: Math.min(7, eventStep), maxVoices: 2 });
    } else if (event.sourceKind === "mod") {
      const [theme, semitones] = MOD_FX[event.sourceEffectId as JokerId] ?? ["circuit", 0];
      playEffect(FX_THEMES[theme].sound, { semitoneOffset: semitones, maxVoices: 2 });
    } else if (event.sourceKind === "catalyst") {
      playEffect("fx-prism", { maxVoices: 1 });
    } else if (card) {
      const sound = event.sourceEffectId === "coating-gilt"
        ? "fx-gold"
        : event.sourceEffectId === "coating-heatsink"
          ? "fx-fire"
          : FX_THEMES[SUIT_FX[card.color]].sound;
      playEffect(sound, {
        gain: event.type === "card-effect" ? 0.7 : 0.34,
        semitoneOffset: Math.min(7, eventStep),
        maxVoices: 2,
      });
    }
  }, [currentScoreSoundEvent, playEffect, playScoreEvent, run?.target, scorePlayback]);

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

  function handleToggleCard(id: string) {
    if (selectedIds.includes(id)) {
      setSelectedIds(selectedIds.filter((value) => value !== id));
      audio.playEffect("card-select", { semitoneOffset: scoreScaleSemitones(selectedIds.length + 2), gain: 0.7 });
      return;
    }
    if (selectedIds.length >= 5) {
      setNotice("한 번에 최대 5장까지 선택할 수 있습니다.");
      return;
    }
    const nextIds = [...selectedIds, id];
    setSelectedIds(nextIds);
    setNotice("");
    audio.playEffect("card-select", { semitoneOffset: scoreScaleSemitones(nextIds.length + 4) });
    if (run) {
      // A better pattern than before gets its own chime, higher for rarer hands.
      const rankOf = (ids: readonly string[]) => {
        const cards = run.hand.filter((card) => ids.includes(card.id));
        return cards.length > 0 ? HAND_TYPES.indexOf(evaluateHand(cards).type) : 0;
      };
      const rank = rankOf(nextIds);
      if (rank > rankOf(selectedIds)) {
        audio.playEffect("pattern", { semitoneOffset: scoreScaleSemitones(rank + 2), maxVoices: 1 });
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
    audio.playEffect("card-draw", {
      playbackRate: chosen === "rank" ? 1.18 : 1.04,
      gain: 0.72,
      maxVoices: 2,
    });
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
    playEffect("card-draw", { semitoneOffset: Math.min(step, 9), gain: 0.8, maxVoices: 5 });
  }, [playEffect]);

  function handlePlay() {
    if (!run || selectedIds.length === 0 || scorePlayback || discardPlayback) return;
    prepareScoreSequence();
    try {
      const playedCards = selectedIds
        .map((id) => run.hand.find((card) => card.id === id))
        .filter((card): card is GameCard => Boolean(card));
      const result = playHand(run, selectedIds);
      const scoreEvents = buildScoreEvents(result.breakdown, playedCards);
      for (const id of selectedIds) leaveFrom(id, handCardElement(id));
      setRun(result.state);
      setLastBreakdown(result.breakdown);
      setScorePlayback({
        key: Date.now(),
        breakdown: result.breakdown,
        cards: playedCards,
        handBefore: run.hand,
        drawPileBefore: run.drawPile,
        discardPileBefore: run.discardPile,
        events: scoreEvents,
        roundScoreBefore: run.score,
        eventIndex: 0,
        phase: "moving",
      });
      setSelectedIds([]);
      playedCards.forEach((_, step) => window.setTimeout(
        () => audio.playEffect("card-play", { semitoneOffset: step, gain: 0.7 + step * 0.05, maxVoices: 5 }),
        reducedMotion ? 0 : SUBMIT_FLIGHT_MS - 40 + step * SUBMIT_STEP_MS,
      ));
      setNotice("점화했습니다. 출력을 계산합니다.");
    } catch (cause) {
      setNotice(cause instanceof Error ? cause.message : "점화할 수 없습니다.");
    }
  }

  /** The card leaves its slot, burns up over the table or the card it was meant for, and only its effect stays. */
  function handleUseCatalyst(id: CatalystId) {
    if (!run || scorePlayback || discardPlayback) return;
    const catalyst = CATALYSTS[id];
    let next: RunState;
    try {
      next = spendCatalyst(run, id, catalyst.targets ? selectedIds : []);
    } catch (cause) {
      setNotice(cause instanceof Error ? cause.message : "행동을 처리할 수 없습니다.");
      return;
    }
    const source = document.querySelector<HTMLElement>(`.deck-game-shell [data-catalyst="${id}"]`);
    const target = catalyst.targets ? handCardElement(selectedIds[0]) : null;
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
          burnAway(over, catalystArtPath(id));
          fx.hit({ shake: 0.2, theme: "fire", from: target ?? shellQuery(".deck-resolve-zone"), power: 1.4 });
          audio.playEffect("fx-fire", { gain: 0.9, maxVoices: 1 });
        },
      });
    }
    if (id === "prism-surge") {
      // The storm sweeps the whole hand away; every other catalyst keeps the picked cards.
      run.hand.forEach((card, step) => {
        const element = handCardElement(card.id);
        if (element) flyCopy(element, offscreen(boxOf(element)), { delay: step * 25, spin: 160, arc: 60 });
      });
      setSelectedIds([]);
    } else if (id === "echo-chamber") {
      for (const card of next.hand) if (!run.hand.some((held) => held.id === card.id)) leaveFrom(card.id, target);
    }
    audio.playEffect("catalyst", { maxVoices: 1 });
    setRun(next);
    setNotice(`${catalyst.name}: ${catalyst.description}`);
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
    selectedIds.forEach((_, step) => window.setTimeout(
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
      if (isTypingTarget(event.target) || settingsOpen || utilityModal || pendingSellId || pendingStart || accountOpen || syncConflict) return;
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
          setSelectedIds([]);
        }
      }
    }
    window.addEventListener("keydown", handleShortcut);
    return () => window.removeEventListener("keydown", handleShortcut);
  }, [discardPlayback, handSort, pendingSellId, pendingStart, run, scorePlayback, selectedIds.length, settingsOpen, skipScorePlayback, accountOpen, syncConflict, utilityModal, view]);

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
      const response = await fetch("/api/leaderboard", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", ...playerHeader(account.id) },
        body: JSON.stringify({ snapshot: run }),
      });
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
    mode: run.mode,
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
          onDealCard={dealSound}
          onUseCatalyst={handleUseCatalyst}
          onSellCore={setPendingSellId}
          onSort={changeSort}
          onClear={() => {
            if (selectedIds.length > 0) {
              audio.playEffect("card-select", { playbackRate: 0.88, gain: 0.58 });
            }
            setSelectedIds([]);
          }}
          onSkipPlayback={skipScorePlayback}
          onOpenGuide={() => setUtilityModal("hands")}
          onOpenDeck={() => setUtilityModal("deck")}
          onOpenShortcuts={() => setUtilityModal("shortcuts")}
          onOpenLobby={() => setView("lobby")}
          onOpenSettings={() => setSettingsOpen(true)}
          onPlay={handlePlay}
          onDiscard={handleDiscard}
          onHotSwap={(color) => {
            if (scorePlayback || discardPlayback) return;
            updateRun(() => setHotSwapColor(run, color));
          }}
          onStartRound={() => {
            if (!updateRun(() => startRound(run))) return;
            setLastBreakdown(null);
            setSelectedIds([]);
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
          onClaimReward={(choice) => {
            if (!updateRun(() => claimRoundReward(run, choice))) return;
            audio.playEffect("buy");
            audio.playEffect("fx-gold", { gain: 0.8 });
          }}
          onBuyOffer={(offer) => {
            if (!updateRun(() => buyShopOffer(run, offer.id))) return;
            audio.playEffect("buy");
            if (offer.kind === "joker") {
              const [theme, semitones] = MOD_FX[offer.jokerId];
              audio.playEffect(FX_THEMES[theme].sound, { semitoneOffset: semitones });
              fx.hit({ shake: 0.22, surge: 0.6, theme, art: modArtPath(offer.jokerId) });
            } else if (offer.kind === "voucher") {
              audio.playEffect("tag-gain");
              fx.hit({ shake: 0.24, surge: 0.7, theme: "circuit", art: voucherArtPath(offer.voucherId) });
            } else if (offer.kind === "hand-upgrade") {
              audio.playEffect("pattern", { gain: 0.9 });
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
          onReceiptTick={(step) => audio.playEffect("score", { semitoneOffset: Math.min(step * 0.5, 12), gain: 0.5, maxVoices: 4 })}
          onRareLanding={(rarity) => {
            if (rarity === "legendary") audio.playEffect("critical-sign", { gain: 0.75, maxVoices: 1 });
            audio.playEffect(rarity === "legendary" ? "fx-gold" : "fx-prism", { gain: 0.8, maxVoices: 2 });
          }}
          onLeaveShop={() => {
            if (updateRun(() => leaveShop(run))) audio.playEffect("card-select");
            setLastBreakdown(null);
            setSelectedIds([]);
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
          onNextDeck={(deckId) => openDecks("standard", deckId)}
          onLobby={() => setView("lobby")}
        />
      )}

      <nav className="mobile-nav" aria-label="모바일 메뉴">{navItems.map((item) => <button type="button" key={item.id} className={view === item.id ? "active" : ""} onClick={() => item.id !== "game" || run ? setView(item.id) : openDecks("standard")}><b>{item.icon}</b>{item.label}</button>)}</nav>
      {notice && view !== "game" && <div className="global-notice" role="status">{notice}</div>}
      {loadingSave && <div className="loading-save" role="status">저장된 런 확인 중…</div>}
      {settingsOpen && <SettingsModal user={account} onAccount={() => { setSettingsOpen(false); setAccountOpen(true); }} online={online} audio={audio} fullscreen={fullscreen} highContrast={highContrast} reducedMotion={reducedMotion} autoLandscape={autoLandscape} onHighContrast={(value) => { setHighContrast(value); setLocalSetting("highContrast", value).catch(() => undefined); }} onReducedMotion={(value) => { setReducedMotion(value); setLocalSetting("reducedMotion", value).catch(() => undefined); }} guideDone={progress.guideDone} onReplayGuide={() => { setProgress((current) => ({ ...current, guideDone: false })); setNotice("다음 표준 노심 새 게임부터 첫 판 안내가 다시 나옵니다."); }} onAutoLandscape={(value) => { setAutoLandscape(value); setLocalSetting("autoLandscape", value).catch(() => undefined); }} onClose={() => setSettingsOpen(false)} />}
      {fullscreen.hintOpen && <Modal title="전체화면 안내" onClose={fullscreen.closeHint}><div className="confirm-body"><p>공유 버튼 → 홈 화면에 추가로 설치하면 주소창 없이 전체화면으로 할 수 있어요.</p><div className="confirm-actions"><button type="button" className="primary-button" onClick={fullscreen.closeHint}>확인</button></div></div></Modal>}
      {utilityModal === "hands" && <HandGuide handLevels={run?.handLevels ?? BASE_HAND_LEVELS} stage={run?.ante ?? 1} reactionPower={run ? deckOf(run).reactionPower : 1} onClose={() => setUtilityModal(null)} />}
      {utilityModal === "deck" && run && <DeckInspector drawPile={run.phase !== "playing" && run.deck ? run.deck : run.drawPile} discardPile={run.phase !== "playing" ? [] : run.discardPile} hand={run.phase !== "playing" ? [] : run.hand} onClose={() => setUtilityModal(null)} />}
      {utilityModal === "shortcuts" && <ShortcutGuide onClose={() => setUtilityModal(null)} />}
      {pendingSellId && run && (() => {
        const owned = run.jokers.find((joker) => joker.instanceId === pendingSellId);
        if (!owned) return null;
        const definition = JOKER_CATALOG[owned.jokerId];
        const refund = sellValue(owned);
        return <Modal title="코어 판매" onClose={() => setPendingSellId(null)}><div className="confirm-body"><div className="confirm-joker"><span><img src={modArtPath(owned.jokerId)} alt="" className="confirm-joker-sprite" /></span><div><b>{definition.name}</b><small>{definition.description}</small></div></div><p>이 코어를 판매하고 <strong>{refund}¢</strong>를 받을까요?</p><div className="confirm-actions"><button type="button" className="secondary-button" onClick={() => setPendingSellId(null)}>취소</button><button type="button" className="primary-button" onClick={() => { if (updateRun(() => sellJoker(run, pendingSellId))) audio.playEffect("buy"); setPendingSellId(null); }}>판매 +{refund}¢</button></div></div></Modal>;
      })()}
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
  onDealCard,
  onUseCatalyst,
  onSellCore,
  onSort,
  onClear,
  onSkipPlayback,
  onOpenGuide,
  onOpenDeck,
  onOpenShortcuts,
  onOpenLobby,
  onOpenSettings,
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
  onDealCard: (step: number) => void;
  onUseCatalyst: (id: CatalystId) => void;
  onSellCore: (instanceId: string) => void;
  onSort: (sort: HandSort) => void;
  onClear: () => void;
  onSkipPlayback: () => void;
  onOpenGuide: () => void;
  onOpenDeck: () => void;
  onOpenShortcuts: () => void;
  onOpenLobby: () => void;
  onOpenSettings: () => void;
  onPlay: () => void;
  onDiscard: () => void;
  onHotSwap: (color: CardColor) => void;
  onStartRound: () => void;
  onSkipRound: () => void;
  onClaimReward: (choice: BossRewardChoice) => void;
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
  const multiplierSpike = isMultiplierSpikeEvent(currentScoreEvent);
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
  const hotSwap = run.jokers.find((joker) => joker.jokerId === "hot-swap");
  const displayHand = useMemo(() => sortHand(
    scorePlayback
      ? scorePlayback.handBefore.filter((card) => !scorePlayback.cards.some((played) => played.id === card.id))
      : run.hand,
    handSort,
  ), [handSort, run.hand, scorePlayback]);
  const cue = inputLocked ? {} : guideCue(run, selectedIds);
  const reactiveCardIds = useMemo(
    () => reactiveCardIdsForNextSlot(run, displayHand, selectedIds, inputLocked),
    [run, displayHand, selectedIds, inputLocked],
  );
  const scorePhase = scorePlayback?.phase
    ?? (discardPlayback ? "direct-discard" : selectedHandName ? "selecting" : "idle");
  const displayedDrawPile = scorePlayback?.drawPileBefore ?? run.drawPile;
  const displayedDiscardPile = scorePlayback?.discardPileBefore ?? run.discardPile;
  const referenceHand = scorePlayback?.handBefore ?? run.hand;
  const deckReferenceCards = useMemo(
    () => [...displayedDrawPile, ...displayedDiscardPile, ...referenceHand],
    [displayedDiscardPile, displayedDrawPile, referenceHand],
  );
  const railScoreEvent = useLate(currentScoreEvent, TOKEN_MS - 30);
  const showShares = Boolean(scorePlayback && (currentScoreEvent?.type === "final-score" || scorePlayback.phase === "transferring"));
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
  const showBigScoreCelebration = Boolean(
    scorePlayback
    && scoreTier !== "normal"
    && (currentScoreEvent?.type === "final-score" || scorePlayback.phase === "transferring"),
  );
  const bigScoreBannerText = scoreTier === "overkill"
    ? "목표 용해!"
    : scoreTier === "mega"
      ? "대폭발!"
      : "고열 반응!";

  return (
    <RunFrame
      run={run}
      phase={framePhase}
      notice={notice}
      selectedCount={selectedIds.length}
      breakdown={shown}
      scoreEvent={railScoreEvent}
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
      hotSwapControl={hotSwap && run.handHistory.length === 0 ? <ColorPicker value={hotSwap.selectedColor ?? "red"} disabled={inputLocked} onChange={onHotSwap} /> : null}
      onUseCatalyst={onUseCatalyst}
      onSellCore={onSellCore}
      onOpenGuide={onOpenGuide}
      onOpenDeck={onOpenDeck}
      onOpenShortcuts={onOpenShortcuts}
      onOpenLobby={onOpenLobby}
      onOpenSettings={onOpenSettings}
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
            <section
              className={`deck-resolve-zone${scorePlayback ? " has-played-cards" : ""}${scorePlayback?.phase === "discarding" ? " is-discarding" : ""}${multiplierSpike ? " is-multiplier-spike" : ""}${scoreTier !== "normal" ? ` is-tier-${scoreTier}` : ""}`}
              aria-label="제출 카드와 출력 계산 영역"
              data-score-phase={scorePhase}
              data-score-event={currentScoreEvent?.type}
              data-score-tier={scoreTier}
              data-multiplier-spike={multiplierSpike || undefined}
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
                  <button
                    type="button"
                    className="deck-skip-playback"
                    onClick={onSkipPlayback}
                    aria-label="출력 계산 연출 빠르게 넘기기"
                  >
                    <span>빠르게 넘기기</span>
                    <kbd>Space</kbd>
                  </button>
                  {showBigScoreCelebration && (
                    <div className={`dm-bigscore-celebration is-${scoreTier}`} key={`big-${scorePlayback.key}-${scoreTier}`} aria-hidden="true">
                      <div className="dm-bigscore-ring" />
                      <div className="dm-bigscore-ring is-secondary" />
                      <div className="dm-bigscore-banner">
                        <span>{bigScoreBannerText}</span>
                        <b>+{scorePlayback.breakdown.total.toLocaleString()}</b>
                      </div>
                      <div className="dm-bigscore-sparks">
                        {Array.from({ length: 18 }, (_, index) => (
                          <i key={index} style={{ "--spark-i": index } as CSSProperties} />
                        ))}
                      </div>
                    </div>
                  )}
                  <PlayedCardsView
                    cards={scorePlayback.cards}
                    breakdown={scorePlayback.breakdown}
                    scoreEvents={scorePlayback.events}
                    scoreEvent={currentScoreEvent}
                    scoreEventIndex={scorePlayback.eventIndex}
                    playbackPhase={scorePlayback.phase}
                  />
                  {currentScoreEvent && (
                    <output className={`deck-score-event deck-score-event-${currentScoreEvent.emphasis}${multiplierSpike ? " is-spike" : ""}`} key={currentScoreEvent.id}>
                      <span>{currentScoreEvent.type === "hand-detected" ? "패턴 확정" : currentScoreEvent.label}</span>
                      <strong>{formatScoreEventValue(currentScoreEvent)}</strong>
                      <small>{currentScoreEvent.description}</small>
                      <i>{currentScoreEvent.currentTotal.toLocaleString()}</i>
                    </output>
                  )}
                  {showShares && <ScoreShares events={scorePlayback.events} total={scorePlayback.breakdown.total} />}
                  <div className={`deck-score-particles deck-score-particles-${currentScoreEvent?.emphasis ?? "subtle"}`} aria-hidden="true">
                    {Array.from({ length: 8 }, (_, index) => <i key={index} />)}
                  </div>
                </>
              ) : (
                <ReactionTable
                  run={run}
                  selectedIds={selectedIds}
                  selectedCards={selectedCards}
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
                  <button type="button" disabled={inputLocked || selectedIds.length === 0} onClick={onClear}><kbd>ESC</kbd><span>해제</span></button>
                  <output>{selectedIds.length}/5</output>
                </div>
              </div>
              <HandView cards={displayHand} selectedIds={selectedIds} reactiveIds={reactiveCardIds} discardingIds={discardPlayback?.cardIds} resolving={inputLocked} scoreEvent={scorePlayback?.phase === "scoring" ? currentScoreEvent : null} isMuted={(card) => isMutedBy(activeBoss(run), card)} cue={cue} onToggleCard={onToggleCard} onDeal={onDealCard} />
              <div className="table-action-dock">
                <button id="play-hand-button" type="button" className={`table-action play-action${cue.button === "play" ? " is-cue" : ""}`} disabled={inputLocked || !selectedIds.length} onClick={onPlay}><kbd>↵</kbd><span>{resolvingScore ? "출력 계산" : "점화"}</span></button>
                <SortControl value={handSort} disabled={inputLocked} onChange={onSort} />
                <button id="discard-button" type="button" className={`table-action discard-action${cue.button === "discard" ? " is-cue" : ""}`} disabled={inputLocked || !selectedIds.length || run.discardsLeft < 1} onClick={onDiscard}><kbd>D</kbd><span>{discardPlayback ? "배출 중" : "배출"}</span></button>
              </div>
            </section>
          </div>
        );
      }}
    />
  );
}

/** Reads a total back to what was done: each source with what it added. */
function ScoreShares({ events, total }: { events: readonly ScoreEvent[]; total: number }) {
  const shares = scoreShares(events);
  return (
    <div className="deck-combo-summary score-shares" role="status">
      {shares.map(({ label, chips, multiplier, xMultiplier }, index) => {
        const sign = index ? "+" : "";
        return (
          <span className="score-share" style={{ "--share-i": index } as CSSProperties} key={label}>
            <small>{label}</small>
            {chips !== 0 && <b className="is-chips">{chips > 0 ? sign : ""}{chips.toLocaleString()}</b>}
            {multiplier !== 0 && <b className="is-mult">{index ? (multiplier > 0 ? "+" : "") : chips !== 0 ? "× " : ""}{multiplier}</b>}
            {xMultiplier !== 1 && <b className="is-xmult">×{Number(xMultiplier.toFixed(2))}</b>}
          </span>
        );
      })}
      <em style={{ "--share-i": shares.length } as CSSProperties}>{total.toLocaleString()}</em>
    </div>
  );
}

/** The value a little later, so a box counts up when the token reaches it. */
function useLate<Value>(value: Value, delay: number): Value {
  const [late, setLate] = useState(value);
  const timersRef = useRef(new Set<number>());
  useEffect(() => {
    // A faster step must not cancel the one before it.
    const timer = window.setTimeout(() => {
      timersRef.current.delete(timer);
      setLate(value);
    }, delay);
    timersRef.current.add(timer);
  }, [delay, value]);
  useEffect(() => {
    const timers = timersRef.current;
    return () => timers.forEach((timer) => window.clearTimeout(timer));
  }, []);
  return value === null ? value : late;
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

function ColorPicker({ value, disabled = false, onChange }: { value: CardColor; disabled?: boolean; onChange: (color: CardColor) => void }) {
  const labels: Record<CardColor, { name: string; short: string }> = {
    red: { name: "빨강", short: "빨강" },
    blue: { name: "파랑", short: "파랑" },
    green: { name: "초록", short: "초록" },
    yellow: { name: "노랑", short: "노랑" },
  };
  return (
    <div className="color-call" role="group" aria-label="호출할 색">
      {CARD_COLORS.map((color) => (
        <button
          type="button"
          key={color}
          disabled={disabled}
          className={`${color}${value === color ? " active" : ""}`}
          aria-label={`${labels[color].name} 선택`}
          aria-pressed={value === color}
          onClick={() => onChange(color)}
        >
          <i className="color-call__dot" aria-hidden="true" />
          <span>{labels[color].short}</span>
        </button>
      ))}
    </div>
  );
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
      <b>{run.mode === "endless" ? "무한 · " : ""}STAGE {run.ante} · {ROUND_LABEL[run.round]}</b>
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
  onNextDeck,
  onLobby,
}: {
  run: RunState;
  notice: string;
  signedIn: boolean;
  onRank: () => void;
  firstClear: boolean;
  onRestart: (heat: number) => void;
  onNextDeck: (deckId: DeckId) => void;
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
          <button type="button" className="primary-button" onClick={nextDeck ? () => onNextDeck(nextDeck.id) : () => onRestart(nextHeat ?? heat)}>{nextDeck ? "다음 덱 도전" : nextHeat ? `위험 ${nextHeat} 도전` : "다시 도전"}</button>
          <button type="button" className="secondary-button" onClick={onRank}>{signedIn ? "랭킹에 기록 올리기" : "로그인하고 기록 올리기"}</button>
        </div>
      </section>
    </main>
  );
}

function SettingsModal({ user, onAccount, online, audio, fullscreen, highContrast, reducedMotion, autoLandscape, guideDone, onReplayGuide, onHighContrast, onReducedMotion, onAutoLandscape, onClose }: { user: UserProfile | null; onAccount: () => void; online: boolean; audio: ReturnType<typeof useGameAudio>; fullscreen: FullscreenState; highContrast: boolean; reducedMotion: boolean; autoLandscape: boolean; guideDone: boolean; onReplayGuide: () => void; onHighContrast: (value: boolean) => void; onReducedMotion: (value: boolean) => void; onAutoLandscape: (value: boolean) => void; onClose: () => void }) {
  return <Modal title="설정과 계정" onClose={onClose}><div className="settings-body"><section><span className="kicker">계정</span><div className="account-card"><i>{user?.displayName.slice(0,1) ?? "게"}</i><div><b>{user?.displayName ?? "게스트 플레이어"}</b><small>{user ? "진행이 계정에 저장됩니다." : "진행이 이 기기에만 저장됩니다."}</small></div><button type="button" onClick={onAccount}>{user ? "계정" : "로그인"}</button></div><p className="settings-help">{user ? "다른 기기에서 같은 계정으로 로그인하면 이어서 할 수 있습니다." : "로그인하면 다른 기기에서 이어 하고, 랭킹에 참여할 수 있습니다."}</p></section><section><span className="kicker">접근성 · 화면</span>{fullscreen.available && <div className="setting-row"><span><b>전체화면</b><small>{fullscreen.active ? "전체화면 모드를 종료합니다." : "주소창을 숨기고 전체화면으로 플레이합니다."}</small></span><button type="button" className="secondary-button" onClick={fullscreen.toggle}>{fullscreen.active ? "전체화면 끄기" : "전체화면"}</button></div>}<div className="setting-row"><span><b>모바일 자동 가로 화면</b><small>세로로 들고 있어도 회전 잠금을 풀지 않고 가로 모드로 표시합니다.</small></span><button type="button" role="switch" aria-checked={autoLandscape} aria-label="모바일 자동 가로 화면" className={`toggle${autoLandscape ? " on" : ""}`} onClick={() => onAutoLandscape(!autoLandscape)}><i /></button></div><div className="setting-row"><span><b>고대비 모드</b><small>패널과 텍스트의 대비를 높입니다.</small></span><button type="button" role="switch" aria-checked={highContrast} aria-label="고대비 모드" className={`toggle${highContrast ? " on" : ""}`} onClick={() => onHighContrast(!highContrast)}><i /></button></div><div className="setting-row"><span><b>모션 줄이기</b><small>출력 팝업과 카드 이동 애니메이션을 줄입니다.</small></span><button type="button" role="switch" aria-checked={reducedMotion} aria-label="모션 줄이기" className={`toggle${reducedMotion ? " on" : ""}`} onClick={() => onReducedMotion(!reducedMotion)}><i /></button></div><div className="setting-row"><span><b>첫 판 안내</b><small>{guideDone ? "표준 노심 첫 스테이지의 안내를 다시 켭니다." : "다음 표준 노심 새 게임에서 나옵니다."}</small></span><button type="button" className="secondary-button" disabled={!guideDone} onClick={onReplayGuide}>다시 보기</button></div></section><section><span className="kicker">오디오</span><div className="setting-row"><span><b>배경 음악</b><small>런과 보스 장면별 배경음</small></span><button type="button" role="switch" aria-checked={audio.musicEnabled} aria-label="배경 음악" className={`toggle${audio.musicEnabled ? " on" : ""}`} onClick={audio.toggleMusic}><i /></button></div><label className="range-label" htmlFor="music-volume">배경 음악 볼륨</label><input id="music-volume" type="range" min="0" max="1" step="0.05" value={audio.musicVolume} onChange={(event) => audio.setMusicVolume(Number(event.target.value))} /><div className="setting-row"><span><b>효과음</b><small>카드, 출력, 상점 효과</small></span><button type="button" role="switch" aria-checked={audio.effectsEnabled} aria-label="효과음" className={`toggle${audio.effectsEnabled ? " on" : ""}`} onClick={audio.toggleEffects}><i /></button></div><label className="range-label" htmlFor="effects-volume">효과음 볼륨</label><input id="effects-volume" type="range" min="0" max="1" step="0.05" value={audio.effectsVolume} onChange={(event) => audio.setEffectsVolume(Number(event.target.value))} /></section><section><span className="kicker">동기화</span><div className="setting-row"><span><b>{online ? "온라인 연결됨" : "오프라인 플레이 중"}</b><small>{online ? "대기 중인 작업을 자동으로 전송합니다." : "진행 기록을 기기에 안전하게 보관합니다."}</small></span><i className={online ? "sync-light on" : "sync-light"} /></div></section></div></Modal>;
}
