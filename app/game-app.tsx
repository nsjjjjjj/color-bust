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
  setHotSwapColor,
  skipRound,
  startRound,
  takePackChoices,
} from "../lib/game/engine";
import { deckAfter, deckOf } from "../lib/game/decks";
import { evaluateHand } from "../lib/game/hands";
import { activeBoss, bossForStage, isMutedBy } from "../lib/game/bosses";
import {
  CARD_COLORS,
  DEFAULT_COMMUNITY_UNO_CARDS,
  HAND_RULES,
  JOKER_CATALOG,
  ROUND_INFO,
  RULESET_VERSION,
  SKIP_TAG_CATALOG,
  JOKER_IDS,
  UNO_MODULE_CATALOG,
  skipTagForRound,
} from "../lib/game/constants";
import { REACTIONS, bestChainLength } from "../lib/game/reactions";
import { buildScoreEvents, type ScoreEvent } from "../lib/game/score-events";
import {
  pickOptimalMayhemColor,
  previewMayhemActivation,
} from "../lib/game/uno";
import { HAND_TYPES } from "../lib/game/types";
import { rulesOf, VOUCHER_IDS } from "../lib/game/vouchers";
import type {
  CardColor,
  DeckId,
  GameCard,
  JokerId,
  HandType,
  MayhemMoment,
  RunState,
  ScoreBreakdown,
} from "../lib/game/types";
import type {
  CloudRun,
  UpsertRunResponse,
  UserProfile,
} from "../lib/server/contracts";
import {
  flushSyncQueue,
  getLocalSetting,
  listLocalRuns,
  saveLocalRun,
  setLocalSetting,
  subscribeConnectivity,
} from "../lib/offline";
import {
  orderHand,
  sortHandOnce,
  type HandSort,
} from "../lib/ui/hand-order";
import { guideCue } from "../lib/ui/guide-cue";
import { NEW_PROGRESS, progressAfter, readProgress, type Progress } from "../lib/ui/progress";
import { DeckSelect, deckBackPath } from "./components/deck-select";
import { DeckInspector, HandGuide, ShortcutGuide, type PileView } from "./components/game-reference";
import { ShopView } from "./components/shop-view";
import { GameLeftRail } from "./components/game-side-panels";
import { HandView, PlayedCardsView } from "./components/hand-view";
import { Lobby, type RunSummary } from "./components/lobby";
import { Modal } from "./components/modal";
import { ModifierRail } from "./components/modifier-rail";
import { PileInspector } from "./components/pile-inspector";
import { cardFramePath, catalystArtPath, modArtPath, packArtPath, patternArtPath, voucherArtPath } from "./components/pixel-art";
import { ReactionTable, reactiveCardIdsForNextSlot } from "./components/reaction-table";
import { RouteView } from "./components/route-view";
import { RoundRewardView } from "./components/round-reward-view";
import { GuestbookView, LeaderboardView } from "./components/social-views";
import { StarterDraftModal } from "./components/starter-draft-modal";
import { BossIntro } from "./components/boss-intro";
import { BossPortrait } from "./components/route-art";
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

type View = "lobby" | "decks" | "game" | "leaderboard" | "guestbook";
type StartChoice = { readonly mode: RunState["mode"]; readonly deckId: DeckId };
type UtilityModal = "hands" | PileView | "shortcuts" | null;
type InitialUser = Pick<UserProfile, "displayName" | "email"> & { userId?: string };
type SyncConflict = {
  local: RunState;
  remote: RunState;
  remoteRevision: number;
  remoteUpdatedAt: string;
};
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

function runStatus(run: RunState): "active" | "won" | "lost" {
  if (run.phase === "won") return "won";
  if (run.phase === "lost") return "lost";
  return "active";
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
  if (event.type === "uno-result" && (event.value ?? 0) > 0) return true;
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

/** Plays the visual side of one scoring step: particles, backdrop, and shake. */
function showScoreImpact(event: ScoreEvent, card: GameCard | undefined, step: number, ratio: number, catalystId = ""): void {
  const build = Math.min(1, step / CHAIN_PEAK);
  const source = shellQuery(".deck-played-card.is-source .number-card");
  if (event.type === "final-score") {
    fx.hit({ shake: Math.min(0.95, 0.4 + ratio * 0.45), surge: Math.min(1, 0.4 + ratio * 0.5), color: "#ffe9a8" });
    return;
  }
  const multiplied = event.operation === "multiply-score";
  const weight = multiplied ? 0.5 : event.operation === "add-multiplier" ? 0.24 : 0.13;
  const shake = weight + build * 0.12;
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
  if (event.sourceKind === "mayhem" || event.type === "uno-effect" || event.type === "uno-result") {
    fx.hit({ shake: shake + 0.12, theme: "prism", from: shellQuery(".deck-played-layout"), power: 1.6, art: catalystArtPath(catalystId) });
    return;
  }
  if (card) {
    fx.hit({ shake, theme: SUIT_FX[card.color], from: source, power: 0.75 + build * 0.7 + (event.type === "card-effect" ? 0.4 : 0) });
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
  const impactBeat = event.operation === "multiply-score" || event.type === "uno-result"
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

export function GameApp({ initialUser }: { initialUser: InitialUser | null }) {
  const [view, setView] = useState<View>("lobby");
  const [run, setRun] = useState<RunState | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [selectedUnoId, setSelectedUnoId] = useState<string | null>(null);
  const [manualMayhemColor, setManualMayhemColor] = useState<CardColor | null>(null);
  const [lastBreakdown, setLastBreakdown] = useState<ScoreBreakdown | null>(null);
  const [mayhemSpotlight, setMayhemSpotlight] = useState<MayhemMoment | null>(null);
  const [online, setOnline] = useState(true);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [utilityModal, setUtilityModal] = useState<UtilityModal>(null);
  const [handOrder, setHandOrder] = useState<{ scope: string; ids: readonly string[] }>({ scope: "", ids: [] });
  const [highContrast, setHighContrast] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [autoLandscape, setAutoLandscape] = useState(true);
  const [pendingSellId, setPendingSellId] = useState<string | null>(null);
  const [pendingStart, setPendingStart] = useState<StartChoice | null>(null);
  const [startMode, setStartMode] = useState<RunState["mode"]>("standard");
  const [progress, setProgress] = useState<Progress>(NEW_PROGRESS);
  const [bossIntroKey, setBossIntroKey] = useState<string | null>(null);
  const [syncConflict, setSyncConflict] = useState<SyncConflict | null>(null);
  const [scorePlayback, setScorePlayback] = useState<ScorePlayback | null>(null);
  const [discardPlayback, setDiscardPlayback] = useState<DiscardPlayback | null>(null);
  const [displayRoundScore, setDisplayRoundScore] = useState(0);
  const [notice, setNotice] = useState("");
  const [loadingSave, setLoadingSave] = useState(true);
  const [progressLoaded, setProgressLoaded] = useState(false);
  const cloudRevision = useRef<Record<"standard" | "endless", number>>({ standard: 0, endless: 0 });
  const latestRunRef = useRef<RunState | null>(null);
  const lastScoreSoundEventRef = useRef<string | null>(null);
  const lastResultSoundRef = useRef<string | null>(null);
  const scoreCountUpFrameRef = useRef<number | null>(null);
  const displayRoundScoreRef = useRef(0);
  const nextShortcutSortRef = useRef<HandSort>("rank");

  // Warm browser image cache immediately so cards, core, and packs render instantaneously.
  useEffect(() => {
    const urls = [
      ...CARD_COLORS.map((color) => cardFramePath(color)),
      ...DEFAULT_COMMUNITY_UNO_CARDS.map(({ id }) => catalystArtPath(id)),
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

  const replaceRun = useCallback((state: RunState) => {
    setRun(state);
    setSelectedIds([]);
    setSelectedUnoId(null);
    setManualMayhemColor(null);
    setLastBreakdown(null);
    setScorePlayback(null);
    setDiscardPlayback(null);
    setMayhemSpotlight(null);
    setHandOrder({
      scope: `${state.runId}:${state.roundNumber}`,
      ids: state.hand.map((card) => card.id),
    });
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
  const playEffect = audio.playEffect;
  const playScoreEvent = audio.playScoreEvent;
  const prepareScoreSequence = audio.prepareScoreSequence;
  const signedIn = Boolean(initialUser);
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
      const [localRuns, savedContrast, savedMotion, savedAutoLandscape, savedProgress] = await Promise.all([
        listLocalRuns<RunState>().catch(() => []),
        getLocalSetting<boolean>("highContrast", false).catch(() => false),
        getLocalSetting<boolean>("reducedMotion", false).catch(() => false),
        getLocalSetting<boolean>("autoLandscape", true).catch(() => true),
        getLocalSetting<unknown>("progress", null).catch(() => null),
      ]);
      if (cancelled) return;
      setHighContrast(savedContrast);
      setReducedMotion(savedMotion);
      setAutoLandscape(typeof savedAutoLandscape === "boolean" ? savedAutoLandscape : true);
      // Wins from before decks existed still count for the first one.
      setProgress(localRuns.reduce(
        (known, { data }) => (isRunState(data) && !data.guided ? progressAfter(known, data) : known),
        readProgress(savedProgress),
      ));
      setProgressLoaded(true);
      const local = localRuns.find((record) => isRunState(record.data) && record.data.phase !== "won" && record.data.phase !== "lost");
      if (local) replaceRun(local.data);

      if (signedIn && navigator.onLine) {
        const remoteRuns = await Promise.all(["standard", "endless"].map(async (mode) => {
          try {
            const response = await fetch(`/api/runs/${mode}`, { credentials: "include" });
            if (!response.ok) return null;
            const data = (await response.json()) as { run: CloudRun | null };
            if (data.run) cloudRevision.current[data.run.mode] = data.run.revision;
            return data.run;
          } catch {
            return null;
          }
        }));
        const latestRemote = remoteRuns.filter(Boolean).sort((a, b) => Date.parse(b!.updatedAt) - Date.parse(a!.updatedAt))[0];
        const localUpdated = local?.updatedAt ?? 0;
        if (latestRemote && Date.parse(latestRemote.updatedAt) > localUpdated && isRunState(latestRemote.snapshot)) {
          replaceRun(latestRemote.snapshot);
          setNotice("다른 기기의 최신 진행을 불러왔습니다.");
        }
      }
      setLoadingSave(false);
    }
    restore();
    return () => { cancelled = true; };
  }, [replaceRun, signedIn]);

  const syncCloudRun = useCallback(async (state: RunState): Promise<number> => {
    if (!signedIn || !navigator.onLine) return cloudRevision.current[state.mode];
    const send = async (expectedRevision: number) => fetch(`/api/runs/${state.mode}`, {
      method: "PUT",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        expectedRevision,
        operationId: crypto.randomUUID(),
        snapshot: state,
        score: state.stats.totalScore,
        ante: state.ante,
        status: runStatus(state),
        rulesetVersion: state.rules ?? state.version,
      }),
    });

    const response = await send(cloudRevision.current[state.mode]);
    if (response.status === 409) {
      const latest = await fetch(`/api/runs/${state.mode}`, { credentials: "include" }).then((value) => value.json()).catch(() => null) as { run?: CloudRun } | null;
      if (latest?.run && isRunState(latest.run.snapshot)) {
        cloudRevision.current[state.mode] = latest.run.revision;
        setSyncConflict({
          local: state,
          remote: latest.run.snapshot,
          remoteRevision: latest.run.revision,
          remoteUpdatedAt: latest.run.updatedAt,
        });
        throw new Error("다른 기기의 최신 진행과 충돌했습니다.");
      }
    }
    if (!response.ok) throw new Error("클라우드 저장에 실패했습니다.");
    const data = (await response.json()) as UpsertRunResponse;
    cloudRevision.current[state.mode] = data.run.revision;
    return data.run.revision;
  }, [signedIn]);

  useEffect(() => {
    if (!run) return;
    const timer = window.setTimeout(() => {
      saveLocalRun({ id: run.runId, revision: run.actionLog.length, updatedAt: Date.now(), data: run }).catch(() => undefined);
      if (signedIn && navigator.onLine) {
        syncCloudRun(run).then(() => setNotice("클라우드에 저장됨")).catch(() => setNotice("기기에 저장됨 · 연결되면 다시 동기화합니다"));
      }
    }, 450);
    return () => window.clearTimeout(timer);
  }, [run, signedIn, syncCloudRun]);

  useEffect(() => subscribeConnectivity((connected) => {
    setOnline(connected);
    if (connected) {
      flushSyncQueue().catch(() => undefined);
      if (latestRunRef.current && signedIn) syncCloudRun(latestRunRef.current).catch(() => undefined);
    }
  }), [signedIn, syncCloudRun]);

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
        reducedMotion ? 60 : 240,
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
          if (run?.phase === "playing") playEffect("card-draw");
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
  }, [overflowPairCount, playEffect, reducedMotion, run?.phase, scorePlayback]);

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
      playEffect("card-draw");
    }, reducedMotion ? 70 : 240);
    return () => window.clearTimeout(timer);
  }, [discardPlayback, playEffect, reducedMotion]);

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
      "uno-effect",
      "final-score",
    ]);
    if (!audibleTypes.has(currentScoreSoundEvent.type)) return;

    const audibleEvents = scorePlayback.events.filter((event) => audibleTypes.has(event.type));
    const eventStep = audibleEvents.findIndex((event) => event.id === currentScoreSoundEvent.id);
    if (eventStep < 0) return;

    const event = currentScoreSoundEvent;
    const ratio = Math.min(1.4, Math.max(0, event.currentTotal / Math.max(1, run?.target ?? 300)));
    const card = scorePlayback.cards.find((candidate) => candidate.id === event.sourceCardId);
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
    showScoreImpact(event, card, eventStep, ratio, scorePlayback.breakdown.uno?.cardId);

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
    if (event.sourceKind === "mod") {
      const [theme, semitones] = MOD_FX[event.sourceEffectId as JokerId] ?? ["circuit", 0];
      playEffect(FX_THEMES[theme].sound, { semitoneOffset: semitones, maxVoices: 2 });
    } else if (event.sourceKind === "mayhem" || event.type === "uno-effect") {
      playEffect("fx-prism", { maxVoices: 1 });
    } else if (card) {
      playEffect(FX_THEMES[SUIT_FX[card.color]].sound, {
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

  function changeSort(nextSort: HandSort) {
    if (!run || run.phase !== "playing" || scorePlayback || discardPlayback) return;
    const scope = `${run.runId}:${run.roundNumber}`;
    setHandOrder((current) => ({
      scope,
      ids: sortHandOnce(run.hand, current.scope === scope ? current.ids : [], nextSort),
    }));
    nextShortcutSortRef.current = nextSort === "rank" ? "color" : "rank";
    audio.playEffect("card-draw", {
      playbackRate: nextSort === "rank" ? 1.18 : 1.04,
      gain: 0.72,
      maxVoices: 2,
    });
  }


  function startRun({ mode, deckId }: StartChoice) {
    const guided = mode === "standard" && deckId === "core" && !progress.guideDone;
    const created = createPlayableRun(mode, crypto.randomUUID(), { deckId, guided });
    setProgress((current) => ({ ...current, lastDeck: deckId }));
    cloudRevision.current[mode] = cloudRevision.current[mode] ?? 0;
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

  function handlePlay() {
    if (!run || selectedIds.length === 0 || scorePlayback || discardPlayback) return;
    prepareScoreSequence();
    try {
      const playedCards = selectedIds
        .map((id) => run.hand.find((card) => card.id === id))
        .filter((card): card is GameCard => Boolean(card));
      const resolvedMayhemColor = manualMayhemColor ?? pickOptimalMayhemColor(playedCards);
      const result = playHand(
        run,
        selectedIds,
        selectedUnoId ? { unoCardId: selectedUnoId, calledColor: resolvedMayhemColor } : {},
      );
      const scoreEvents = buildScoreEvents(result.breakdown, playedCards);
      setRun(result.state);
      setLastBreakdown(result.breakdown);
      const latestMoments = result.state.stats.mayhemMoments ?? [];
      if (selectedUnoId && latestMoments.length > (run.stats.mayhemMoments?.length ?? 0)) {
        setMayhemSpotlight(latestMoments[latestMoments.length - 1]);
      } else {
        setMayhemSpotlight(null);
      }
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
      if (selectedUnoId) audio.playEffect("uno", { maxVoices: 1 });
      audio.playEffect("card-play");
      setSelectedUnoId(null);
      setManualMayhemColor(null);
      setNotice("점화했습니다. 출력을 계산합니다.");
    } catch (cause) {
      setNotice(cause instanceof Error ? cause.message : "점화할 수 없습니다.");
    }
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
    audio.playEffect("card-play", { playbackRate: 1.12, gain: 0.86 });
  }

  const shortcutHandlersRef = useRef({
    toggleCard: handleToggleCard,
    play: handlePlay,
    discard: handleDiscard,
  });
  useLayoutEffect(() => {
    shortcutHandlersRef.current = {
      toggleCard: handleToggleCard,
      play: handlePlay,
      discard: handleDiscard,
    };
  });

  useEffect(() => {
    function handleShortcut(event: KeyboardEvent) {
      if (isTypingTarget(event.target) || settingsOpen || utilityModal || pendingSellId || pendingStart || syncConflict) return;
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
      if (view !== "game" || !run || run.phase !== "playing" || scorePlayback || discardPlayback) return;
      if ((run.starterModChoices?.length ?? 0) > 0) return;
      const activeHandOrder = handOrder.scope === `${run.runId}:${run.roundNumber}`
        ? handOrder.ids
        : [];
      const displayHand = orderHand(run.hand, activeHandOrder);
      if (/^[0-9]$/.test(event.key)) {
        const shortcutIndex = event.key === "0" ? 9 : Number(event.key) - 1;
        const card = displayHand[shortcutIndex];
        if (!card) return;
        event.preventDefault();
        shortcutHandlersRef.current.toggleCard(card.id);
        return;
      }
      const key = event.key.toLowerCase();
      if (event.key === "Enter") {
        event.preventDefault();
        shortcutHandlersRef.current.play();
      } else if (key === "d") {
        event.preventDefault();
        shortcutHandlersRef.current.discard();
      } else if (key === "s") {
        event.preventDefault();
        const next = nextShortcutSortRef.current;
        const scope = `${run.runId}:${run.roundNumber}`;
        setHandOrder((current) => ({
          scope,
          ids: sortHandOnce(run.hand, current.scope === scope ? current.ids : [], next),
        }));
        nextShortcutSortRef.current = next === "rank" ? "color" : "rank";
      } else if (key === "u" && !run.unoUsedThisAnte && run.communityUno.length > 0) {
        event.preventDefault();
        setSelectedUnoId((current) => {
          const next = current ? null : run.communityUno[0].id;
          if (!next) setManualMayhemColor(null);
          return next;
        });
      } else if (key === "h") {
        event.preventDefault();
        setUtilityModal("hands");
      } else if (key === "k") {
        event.preventDefault();
        setUtilityModal("draw");
      } else if (event.key === "Escape") {
        if (selectedIds.length > 0) {
          setSelectedIds([]);
        } else if (selectedUnoId) {
          setSelectedUnoId(null);
          setManualMayhemColor(null);
        }
      }
    }
    window.addEventListener("keydown", handleShortcut);
    return () => window.removeEventListener("keydown", handleShortcut);
  }, [discardPlayback, handOrder, pendingSellId, pendingStart, run, scorePlayback, selectedIds.length, selectedUnoId, settingsOpen, skipScorePlayback, syncConflict, utilityModal, view]);

  async function submitRank() {
    if (!run || !signedIn || !navigator.onLine) {
      setNotice("공식 기록 제출은 로그인과 온라인 연결이 필요합니다.");
      return;
    }
    if (run.rules !== RULESET_VERSION) {
      setNotice("이전 규칙으로 시작한 런이라 랭킹에 올릴 수 없습니다. 새 런부터 기록됩니다.");
      return;
    }
    try {
      const revision = await syncCloudRun(run);
      const response = await fetch("/api/leaderboard", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: run.mode, score: run.stats.totalScore, ante: run.ante, runRevision: revision }),
      });
      if (response.status === 422) throw new Error("플레이 기록과 출력 기록이 맞지 않아 랭킹에 올리지 못했습니다.");
      if (!response.ok) throw new Error("기록 제출에 실패했습니다. 잠시 뒤 다시 시도하세요.");
      setNotice("공식 랭킹에 기록을 제출했습니다.");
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
    { id: "guestbook", label: "평가", icon: "★" },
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
          <button type="button" className="icon-button profile-button" onClick={() => setSettingsOpen(true)}><i>{initialUser?.displayName.slice(0, 1) ?? "게"}</i><span>{initialUser?.displayName ?? "게스트"}</span></button>
        </div>
      </header>

      {view === "lobby" && <Lobby savedRun={summary} signedIn={signedIn} onContinue={() => setView("game")} onStart={openDecks} onOpenGuide={() => setUtilityModal("hands")} onOpenSettings={() => setSettingsOpen(true)} onOpenLeaderboard={() => setView("leaderboard")} onOpenGuestbook={() => setView("guestbook")} />}
      {view === "decks" && !loadingSave && (
        <DeckSelect
          cleared={progress.cleared}
          initialDeck={progress.lastDeck}
          initialMode={startMode}
          onStart={(deckId, mode) => requestStartRun({ deckId, mode })}
          onClose={() => setView("lobby")}
        />
      )}
      {view === "leaderboard" && <LeaderboardView />}
      {view === "guestbook" && <GuestbookView signedIn={signedIn} />}
      {view === "game" && !run && <Lobby savedRun={null} signedIn={signedIn} onContinue={() => openDecks("standard")} onStart={openDecks} onOpenGuide={() => setUtilityModal("hands")} onOpenSettings={() => setSettingsOpen(true)} onOpenLeaderboard={() => setView("leaderboard")} onOpenGuestbook={() => setView("guestbook")} />}
      {view === "game" && run && (run.phase === "playing" || scorePlayback) && (
        <>
          <GameTable
            run={run}
            selectedIds={selectedIds}
            selectedUnoId={selectedUnoId}
            manualMayhemColor={manualMayhemColor}
            lastBreakdown={lastBreakdown}
            scorePlayback={scorePlayback}
            discardPlayback={discardPlayback}
            displayRoundScore={displayRoundScore}
            transferRemainingScore={transferRemainingScore}
            notice={notice}
            handOrderIds={handOrder.scope === `${run.runId}:${run.roundNumber}` ? handOrder.ids : []}
            mayhemSpotlight={!scorePlayback ? mayhemSpotlight : null}
            onToggleCard={handleToggleCard}
            onSelectUno={(id) => {
              setSelectedUnoId(id);
              setManualMayhemColor(null);
              audio.playEffect("card-select");
              if (id) {
                const picked = run.communityUno.find((c) => c.id === id);
                if (picked) setNotice(`촉매 "${picked.name}" 장전 완료 · 최적 색상이 자동 연결됩니다!`);
              }
            }}
            onManualMayhemColor={(color) => {
              setManualMayhemColor(color);
              audio.playEffect("card-select", { playbackRate: 1.15 });
              if (color === null) {
                setNotice("촉매 색상 연결: 자동 최적화 모드");
              } else {
                const colorName = ({ red: "빨강", blue: "파랑", green: "초록", yellow: "노랑" } as const)[color];
                setNotice(`촉매 색상 연결: ${colorName} 고정`);
              }
            }}
            onSort={changeSort}
            onClear={() => {
              if (selectedIds.length > 0) {
                audio.playEffect("card-select", { playbackRate: 0.88, gain: 0.58 });
              }
              setSelectedIds([]);
            }}
            onSkipPlayback={skipScorePlayback}
            onDismissMayhemSpotlight={() => setMayhemSpotlight(null)}
            onOpenGuide={() => setUtilityModal("hands")}
            onOpenDeck={() => setUtilityModal("draw")}
            onOpenDiscard={() => setUtilityModal("discard")}
            onOpenShortcuts={() => setUtilityModal("shortcuts")}
            onOpenLobby={() => setView("lobby")}
            onOpenSettings={() => setSettingsOpen(true)}
            onPlay={handlePlay}
            onDiscard={handleDiscard}
            onHotSwap={(color) => {
              if (scorePlayback || discardPlayback) return;
              updateRun(() => setHotSwapColor(run, color));
            }}
          />
        </>
      )}
      {view === "game" && run?.phase === "playing" && bossIntroKey === `${run.runId}:${run.roundNumber}` && (
        <BossIntro run={run} onDone={() => setBossIntroKey(null)} />
      )}
      {view === "game" && run?.phase === "select" && !scorePlayback && (
        <RouteView
          run={run}
          notice={notice}
          onStart={() => {
            if (!updateRun(() => startRound(run))) return;
            setLastBreakdown(null);
            setMayhemSpotlight(null);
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
          onSkip={() => {
            const tag = skipTagForRound(run.ante, run.round, run.seed);
            if (!tag || !updateRun(() => skipRound(run))) return;
            audio.playEffect("tag-gain");
            fx.hit({ shake: 0.25, surge: 0.7, color: "#ffd447" });
            setNotice(`${SKIP_TAG_CATALOG[tag].name} 획득! ${SKIP_TAG_CATALOG[tag].description}`);
          }}
          onOpenDeck={() => setUtilityModal("draw")}
          onOpenGuide={() => setUtilityModal("hands")}
          onOpenSettings={() => setSettingsOpen(true)}
          onOpenLobby={() => setView("lobby")}
        />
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
      {view === "game" && run?.phase === "reward" && !scorePlayback && (
        <RoundRewardView
          key={`${run.runId}:${run.roundNumber}`}
          run={run}
          notice={notice}
          onClaim={(choice) => {
            if (!updateRun(() => claimRoundReward(run, choice))) return;
            audio.playEffect("buy");
            audio.playEffect("fx-gold", { gain: 0.8 });
          }}
        />
      )}
      {view === "game" && run?.phase === "shop" && !scorePlayback && (
        <ShopView
          run={run}
          notice={notice}
          onBuy={(offer) => {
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
          onReroll={() => {
            if (updateRun(() => rerollShop(run))) audio.playEffect("card-draw");
          }}
          onSell={setPendingSellId}
          onSelectDeckTarget={(offer, card) => {
            if (updateRun(() => buyDeckWork(run, offer.id, card.id))) audio.playEffect("buy");
          }}
          onTakePack={(choiceIds, targetCardId) => {
            if (updateRun(() => takePackChoices(run, choiceIds, targetCardId))) audio.playEffect(choiceIds.length > 0 ? "card-draw" : "card-select");
          }}
          onPackOpen={() => audio.playEffect("pack-open", { maxVoices: 1 })}
          onPackReveal={(index) => audio.playEffect("pack-reveal", { progressionStep: index, semitonesPerStep: 0.6, maxVoices: 2 })}
          onOpenHands={() => setUtilityModal("hands")}
          onOpenDeck={() => setUtilityModal("draw")}
          onNext={() => {
            if (updateRun(() => leaveShop(run))) audio.playEffect("card-select");
            setLastBreakdown(null);
            setMayhemSpotlight(null);
            setSelectedIds([]);
          }}
        />
      )}
      {view === "game" && run && !scorePlayback && (run.phase === "won" || run.phase === "lost") && (
        <ResultView
          run={run}
          notice={notice}
          signedIn={signedIn}
          onRank={submitRank}
          onRestart={() => startRun({ mode: run.mode, deckId: deckOf(run).id })}
          firstClear={progress.unlockedBy === run.runId}
          onNextDeck={(deckId) => openDecks("standard", deckId)}
          onLobby={() => setView("lobby")}
        />
      )}

      <nav className="mobile-nav" aria-label="모바일 메뉴">{navItems.map((item) => <button type="button" key={item.id} className={view === item.id ? "active" : ""} onClick={() => item.id !== "game" || run ? setView(item.id) : openDecks("standard")}><b>{item.icon}</b>{item.label}</button>)}</nav>
      {notice && view !== "game" && <div className="global-notice" role="status">{notice}</div>}
      {loadingSave && <div className="loading-save" role="status">저장된 런 확인 중…</div>}
      {settingsOpen && <SettingsModal user={initialUser} online={online} audio={audio} highContrast={highContrast} reducedMotion={reducedMotion} autoLandscape={autoLandscape} onHighContrast={(value) => { setHighContrast(value); setLocalSetting("highContrast", value).catch(() => undefined); }} onReducedMotion={(value) => { setReducedMotion(value); setLocalSetting("reducedMotion", value).catch(() => undefined); }} guideDone={progress.guideDone} onReplayGuide={() => { setProgress((current) => ({ ...current, guideDone: false })); setNotice("다음 표준 노심 새 게임부터 첫 판 안내가 다시 나옵니다."); }} onAutoLandscape={(value) => { setAutoLandscape(value); setLocalSetting("autoLandscape", value).catch(() => undefined); }} onClose={() => setSettingsOpen(false)} />}
      {utilityModal === "hands" && <HandGuide handLevels={run?.handLevels ?? BASE_HAND_LEVELS} stage={run?.ante ?? 1} reactionPower={run ? deckOf(run).reactionPower : 1} onClose={() => setUtilityModal(null)} />}
      {(utilityModal === "draw" || utilityModal === "discard") && run && <DeckInspector view={utilityModal} onView={setUtilityModal} drawPile={run.phase === "shop" && run.deck ? run.deck : run.drawPile} discardPile={run.phase === "shop" ? [] : run.discardPile} hand={run.phase === "shop" ? [] : run.hand} onClose={() => setUtilityModal(null)} />}
      {utilityModal === "shortcuts" && <ShortcutGuide onClose={() => setUtilityModal(null)} />}
      {pendingSellId && run && (() => {
        const owned = run.jokers.find((joker) => joker.instanceId === pendingSellId);
        if (!owned) return null;
        const definition = JOKER_CATALOG[owned.jokerId];
        const refund = Math.max(1, Math.floor(definition.price / 2));
        return <Modal title="코어 판매" onClose={() => setPendingSellId(null)}><div className="confirm-body"><div className="confirm-joker"><span><img src={modArtPath(owned.jokerId)} alt="" className="confirm-joker-sprite" /></span><div><b>{definition.name}</b><small>{definition.description}</small></div></div><p>이 코어를 판매하고 <strong>{refund}¢</strong>를 받을까요?</p><div className="confirm-actions"><button type="button" className="secondary-button" onClick={() => setPendingSellId(null)}>취소</button><button type="button" className="primary-button" onClick={() => { if (updateRun(() => sellJoker(run, pendingSellId))) audio.playEffect("buy"); setPendingSellId(null); }}>판매 +{refund}¢</button></div></div></Modal>;
      })()}
      {pendingStart && run && <Modal title="새 런 시작" onClose={() => setPendingStart(null)}><div className="confirm-body"><p>진행 중인 <strong>{deckOf(run).name}</strong> 런을 끝내고 새로 시작할까요?</p><div className="conflict-card"><span>현재 진행</span><b>STAGE {run.ante} · {ROUND_LABEL[run.round]}</b><small>{run.score.toLocaleString()} / {run.target.toLocaleString()}</small></div><div className="confirm-actions"><button type="button" className="secondary-button" onClick={() => setPendingStart(null)}>현재 런 계속</button><button type="button" className="primary-button" onClick={() => { const choice = pendingStart; setPendingStart(null); startRun(choice); }}>새 런 시작</button></div></div></Modal>}
      {syncConflict && <Modal title="진행 상황 충돌" onClose={() => setSyncConflict(null)} wide><div className="confirm-body"><p>다른 기기에서 같은 모드의 런이 업데이트되었습니다. 자동으로 덮어쓰지 않고 선택을 기다립니다.</p><div className="conflict-grid"><div className="conflict-card"><span>이 기기</span><b>STAGE {syncConflict.local.ante} · {ROUND_LABEL[syncConflict.local.round]}</b><small>{syncConflict.local.stats.totalScore.toLocaleString()} 누적점</small></div><div className="conflict-card remote"><span>클라우드 · {new Date(syncConflict.remoteUpdatedAt).toLocaleString("ko-KR")}</span><b>STAGE {syncConflict.remote.ante} · {ROUND_LABEL[syncConflict.remote.round]}</b><small>{syncConflict.remote.stats.totalScore.toLocaleString()} 누적점</small></div></div><div className="confirm-actions"><button type="button" className="secondary-button" onClick={() => { const conflict = syncConflict; cloudRevision.current[conflict.remote.mode] = conflict.remoteRevision; replaceRun(conflict.remote); setSyncConflict(null); setNotice("클라우드 진행을 불러왔습니다."); }}>클라우드 불러오기</button><button type="button" className="primary-button" onClick={() => { const conflict = syncConflict; cloudRevision.current[conflict.local.mode] = conflict.remoteRevision; setSyncConflict(null); syncCloudRun(conflict.local).then(() => setNotice("이 기기의 진행으로 클라우드를 갱신했습니다.")).catch((cause) => setNotice(cause instanceof Error ? cause.message : "동기화에 실패했습니다.")); }}>이 기기 진행 유지</button></div></div></Modal>}
    </div>
  );
}

function GameTable({
  run,
  selectedIds,
  selectedUnoId,
  manualMayhemColor,
  lastBreakdown,
  scorePlayback,
  discardPlayback,
  displayRoundScore,
  transferRemainingScore,
  notice,
  handOrderIds,
  mayhemSpotlight,
  onToggleCard,
  onSelectUno,
  onManualMayhemColor,
  onSort,
  onClear,
  onSkipPlayback,
  onDismissMayhemSpotlight,
  onOpenGuide,
  onOpenDeck,
  onOpenDiscard,
  onOpenShortcuts,
  onOpenLobby,
  onOpenSettings,
  onPlay,
  onDiscard,
  onHotSwap,
}: {
  run: RunState;
  selectedIds: string[];
  selectedUnoId: string | null;
  manualMayhemColor: CardColor | null;
  lastBreakdown: ScoreBreakdown | null;
  scorePlayback: ScorePlayback | null;
  discardPlayback: DiscardPlayback | null;
  displayRoundScore: number;
  transferRemainingScore?: number;
  notice: string;
  handOrderIds: readonly string[];
  mayhemSpotlight: MayhemMoment | null;
  onToggleCard: (id: string) => void;
  onSelectUno: (id: string | null) => void;
  onManualMayhemColor: (color: CardColor | null) => void;
  onSort: (sort: HandSort) => void;
  onClear: () => void;
  onSkipPlayback: () => void;
  onDismissMayhemSpotlight: () => void;
  onOpenGuide: () => void;
  onOpenDeck: () => void;
  onOpenDiscard: () => void;
  onOpenShortcuts: () => void;
  onOpenLobby: () => void;
  onOpenSettings: () => void;
  onPlay: () => void;
  onDiscard: () => void;
  onHotSwap: (color: CardColor) => void;
}) {
  const currentScoreEvent = scorePlayback && scorePlayback.phase !== "moving"
    ? scorePlayback.events[scorePlayback.eventIndex] ?? null
    : null;
  const multiplierSpike = isMultiplierSpikeEvent(currentScoreEvent);
  const selectedCards = selectedIds
    .map((id) => run.hand.find((card) => card.id === id))
    .filter((card): card is GameCard => Boolean(card));
  const activeMayhemCard = selectedUnoId
    ? run.communityUno.find((card) => card.id === selectedUnoId) ?? null
    : null;
  const mayhemPreview = activeMayhemCard
    ? previewMayhemActivation(activeMayhemCard, selectedCards, run.handsLeft, manualMayhemColor)
    : null;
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
  const cardsLeftInHand = scorePlayback
    ? scorePlayback.handBefore.filter((card) => !scorePlayback.cards.some((played) => played.id === card.id))
    : run.hand;
  const displayHand = orderHand(cardsLeftInHand, handOrderIds);
  const cue = inputLocked ? {} : guideCue(run, selectedIds, Boolean(selectedUnoId));
  const reactiveCardIds = useMemo(
    () => reactiveCardIdsForNextSlot(run, displayHand, selectedIds, inputLocked),
    [run, displayHand, selectedIds, inputLocked],
  );
  const reactionPreviewOptions = useMemo(
    () => (activeMayhemCard
      ? { unoCardId: activeMayhemCard.id, calledColor: mayhemPreview?.color ?? manualMayhemColor ?? undefined }
      : undefined),
    [activeMayhemCard, mayhemPreview?.color, manualMayhemColor],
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
  const showComboSummary = Boolean(
    scorePlayback
    && (currentScoreEvent?.type === "final-score" || scorePlayback.phase === "transferring")
    && scorePlayback.breakdown.comboRecipe
    && scorePlayback.breakdown.comboRecipe.length > 1,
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
    <main
      className={`game-view play-screen deck-game-view${resolvingScore ? " is-resolving-score" : ""}${discardPlayback ? " is-discarding-hand" : ""}`}
      data-score-phase={scorePhase}
      data-score-tier={scoreTier}
      data-last-hand={(!scorePlayback && run.handsLeft === 1) || undefined}
      aria-busy={inputLocked}
    >
      <div className="rotate-hint" role="note"><span aria-hidden="true">↻</span> 가로 화면에서 카드 테이블을 더 넓게 볼 수 있어요.</div>
      <div
        className="mobile-game-shell deck-game-shell"
        data-lesson={run.guided && run.ante === 1 ? run.roundNumber : undefined}
      >
        <GameLeftRail
          run={run}
          breakdown={shown}
          scoreEvent={currentScoreEvent}
          scoreTier={scoreTier}
          displayRoundScore={displayRoundScore}
          transferRemainingScore={transferRemainingScore}
          isResolving={resolvingScore}
          isTransferring={scorePlayback?.phase === "transferring"}
          scorePhase={scorePhase}
          previewHandName={selectedHandName}
          showingLastHand={!scorePlayback && !selectedHandName && Boolean(lastBreakdown)}
          onOpenHandGuide={onOpenGuide}
          onOpenDeckInspector={onOpenDeck}
          onOpenShortcutGuide={onOpenShortcuts}
          onOpenLobby={onOpenLobby}
          onOpenSettings={onOpenSettings}
        >
          {hotSwap && run.handHistory.length === 0 ? <ColorPicker value={hotSwap.selectedColor ?? "red"} disabled={inputLocked} onChange={onHotSwap} /> : null}
        </GameLeftRail>

        <section
          className={`felt-table play-felt deck-play-table${scoreTier !== "normal" ? ` is-tier-${scoreTier}` : ""}`}
          data-score-tier={scoreTier}
          aria-label="카드 플레이 테이블"
        >
          <header className="deck-stage-header">
            <div><span>플레이 공간</span><strong>MELTDOWN</strong></div>
            <p role="status" aria-live="polite">{notice || (selectedIds.length ? `${selectedIds.length}/5 카드 선택됨` : "")}</p>
          </header>

          <ModifierRail run={run} breakdown={shown} scoreEvent={currentScoreEvent} className="deck-modifier-rail" />

          <section
            className={`deck-resolve-zone${scorePlayback ? " has-played-cards" : ""}${scorePlayback?.phase === "discarding" ? " is-discarding" : ""}${multiplierSpike ? " is-multiplier-spike" : ""}${scoreTier !== "normal" ? ` is-tier-${scoreTier}` : ""}`}
            aria-label="제출 카드와 출력 계산 영역"
            data-score-phase={scorePhase}
            data-score-event={currentScoreEvent?.type}
            data-score-tier={scoreTier}
            data-multiplier-spike={multiplierSpike || undefined}
          >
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
                {showComboSummary && scorePlayback.breakdown.comboRecipe && (
                  <div className="deck-combo-summary" role="status">
                    <span>폭발 원인</span>
                    <strong>{scorePlayback.breakdown.comboRecipe.join(" × ")}</strong>
                    <em>→ {scorePlayback.breakdown.total.toLocaleString()}</em>
                  </div>
                )}
                <div className={`deck-score-particles deck-score-particles-${currentScoreEvent?.emphasis ?? "subtle"}`} aria-hidden="true">
                  {Array.from({ length: 8 }, (_, index) => <i key={index} />)}
                </div>
              </>
            ) : mayhemSpotlight ? (
              <div className="deck-mayhem-spotlight" role="status">
                <img src={catalystArtPath(mayhemSpotlight.cardId)} alt="" className="deck-mayhem-spotlight__art" />
                <div className="deck-mayhem-spotlight__copy">
                  <span>촉매 발동 기록</span>
                  <strong>
                    “{mayhemSpotlight.cardName}”
                    {mayhemSpotlight.scoreGain > 0
                      ? ` · +${mayhemSpotlight.scoreGain.toLocaleString()} 출력 증폭!`
                      : ` · ${mayhemSpotlight.scoreAfter.toLocaleString()} 출력 확정`}
                  </strong>
                  <small>{mayhemSpotlight.handName}에서 촉매 효과가 발동했습니다.</small>
                </div>
                <div className="deck-mayhem-spotlight__actions">
                  <button type="button" className="deck-mayhem-spotlight__close" onClick={onDismissMayhemSpotlight} aria-label="닫기">×</button>
                </div>
              </div>
            ) : (
              <ReactionTable
                run={run}
                selectedIds={selectedIds}
                selectedCards={selectedCards}
                previewOptions={reactionPreviewOptions}
                hint={cue.line}
              />
            )}
          </section>

          <aside className="deck-pile-dock" aria-label="뽑기 더미와 배출 더미">
            <PileInspector variant="draw" cards={displayedDrawPile} referenceCards={deckReferenceCards} totalCards={deckReferenceCards.length} onOpenDetails={onOpenDeck} disabled={inputLocked} />
            <PileInspector variant="discard" cards={displayedDiscardPile} totalCards={deckReferenceCards.length} onOpenDetails={onOpenDiscard} disabled={inputLocked} />
          </aside>

          {activeMayhemCard && mayhemPreview && !inputLocked && (
            <section className="mayhem-live-hud" aria-label="장전된 촉매 카드 실시간 효과">
              <div className="mayhem-live-hud__head">
                <div className="mayhem-live-hud__title">
                  <b>{activeMayhemCard.name}</b>
                  <em className={`mayhem-live-hud__status${mayhemPreview.readyLabel.includes("최적") ? " is-optimal" : ""}`}>
                    {mayhemPreview.readyLabel}
                  </em>
                </div>
                <div className="mayhem-live-hud__colors" role="group" aria-label="연결 색상 빠른 변경">
                  <button
                    type="button"
                    className={`mayhem-color-auto${mayhemPreview.isAutoColor ? " is-active" : ""}`}
                    onClick={() => onManualMayhemColor(null)}
                    title="선택한 카드에 맞춰 가장 유리한 색을 자동 연결"
                  >
                    자동
                  </button>
                  {CARD_COLORS.map((c) => {
                    const label = ({ red: "빨강", blue: "파랑", green: "초록", yellow: "노랑" } as const)[c];
                    const isCurrent = mayhemPreview.color === c;
                    return (
                      <button
                        key={c}
                        type="button"
                        className={`mayhem-color-dot is-${c}${isCurrent ? " is-current" : ""}${!mayhemPreview.isAutoColor && isCurrent ? " is-locked" : ""}`}
                        aria-label={`${label} 색상 연결`}
                        aria-pressed={isCurrent}
                        title={`${label} 연결`}
                        onClick={() => onManualMayhemColor(c)}
                      >
                        <i aria-hidden="true" />
                        <span>{label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="mayhem-live-hud__body">
                <div className="mayhem-live-hud__chips">
                  {mayhemPreview.positiveStatuses.map((mod) => (
                    <span
                      key={mod.id}
                      className={`mayhem-mod-chip is-pos${mod.triggered ? " is-lit" : ""}`}
                      title={mod.description}
                    >
                      {mod.triggered ? "✓" : "○"} {mod.name}
                    </span>
                  ))}
                  {mayhemPreview.negativeStatuses.map((mod) => (
                    <span
                      key={mod.id}
                      className={`mayhem-mod-chip is-neg${mod.triggered ? " is-lit" : ""}`}
                      title={mod.description}
                    >
                      △ {mod.name}
                    </span>
                  ))}
                </div>
                <div className="mayhem-live-hud__estimate" aria-live="polite">
                  {selectedCards.length > 0 ? (
                    <>
                      {mayhemPreview.estimatedPowerDelta !== 0 && (
                        <b className="is-power">
                          {mayhemPreview.estimatedPowerDelta > 0 ? "+" : ""}{mayhemPreview.estimatedPowerDelta}P
                        </b>
                      )}
                      {mayhemPreview.estimatedHypeDelta !== 0 && (
                        <b className="is-hype">
                          {mayhemPreview.estimatedHypeDelta > 0 ? "+" : ""}{mayhemPreview.estimatedHypeDelta}H
                        </b>
                      )}
                      {mayhemPreview.estimatedXMultiplier !== 1 && (
                        <b className="is-xmult">×{mayhemPreview.estimatedXMultiplier}</b>
                      )}
                      {mayhemPreview.estimatedPowerDelta === 0 && mayhemPreview.estimatedHypeDelta === 0 && mayhemPreview.estimatedXMultiplier === 1 && (
                        <small>기본 안전 보장</small>
                      )}
                    </>
                  ) : (
                    <small>손패 선택 시 예상치 표시</small>
                  )}
                </div>
              </div>
            </section>
          )}

          <section className="table-hand-stage deck-hand-stage" aria-label="손패와 행동">
            <div className="deck-hand-meta">
              <section className={`deck-effect-quickbar${run.unoUsedThisAnte ? " is-used" : ""}${selectedUnoId ? " has-active-mayhem" : ""}${cue.button === "catalyst" ? " is-cue" : ""}`} aria-label="사용할 촉매 카드 선택">
                <header>
                  <span>촉매 카드</span>
                  <b>{run.unoUsedThisAnte ? "이번 라운드 사용함" : selectedUnoId ? "발동 대기 · 1클릭 해제" : "라운드당 1회 · 1클릭 장전"}</b>
                </header>
                <div>
                  {run.communityUno.length ? run.communityUno.map((card) => {
                    const modules = [...card.positiveModules, ...card.negativeModules].map((id) => UNO_MODULE_CATALOG[id].name).join(" · ");
                    const isActive = selectedUnoId === card.id;
                    const resolvedColor = isActive && mayhemPreview
                      ? mayhemPreview.color
                      : pickOptimalMayhemColor(selectedCards, "red");
                    const colorName = ({ red: "빨강", blue: "파랑", green: "초록", yellow: "노랑" } as const)[resolvedColor];
                    return (
                      <div className={`quickbar-mayhem-group${isActive ? " is-active" : ""}`} key={card.id} data-called-color={isActive ? resolvedColor : undefined}>
                        <button
                          type="button"
                          disabled={run.unoUsedThisAnte || inputLocked}
                          className={isActive ? "active" : ""}
                          data-called-color={isActive ? resolvedColor : undefined}
                          aria-label={`${card.name}, ${modules}`}
                          aria-pressed={isActive}
                          onClick={() => onSelectUno(isActive ? null : card.id)}
                        >
                          <span className="quickbar-mayhem-icon" aria-hidden="true"><img src={catalystArtPath(card.id)} alt="" /></span>
                          <b>{card.name}</b>
                          {isActive ? (
                            <span className={`quickbar-color-pill is-${resolvedColor}`}>
                              <i aria-hidden="true" />
                              {colorName}{mayhemPreview?.isAutoColor ? " 자동" : " 고정"}
                            </span>
                          ) : (
                            <small>장전</small>
                          )}
                        </button>
                      </div>
                    );
                  }) : <span className="deck-effect-empty">빈 슬롯</span>}
                </div>
              </section>
              <div className="table-hand-tools selection-tools">
                <button type="button" disabled={inputLocked || selectedIds.length === 0} onClick={onClear}><kbd>ESC</kbd><span>해제</span></button>
                <output>{selectedIds.length}/5</output>
              </div>
            </div>
            <HandView cards={displayHand} selectedIds={selectedIds} reactiveIds={reactiveCardIds} discardingIds={discardPlayback?.cardIds ?? []} resolving={inputLocked} isMuted={(card) => isMutedBy(activeBoss(run), card)} cue={cue} onToggleCard={onToggleCard} />
            <div className="table-action-dock">
              <button id="play-hand-button" type="button" className={`table-action play-action${cue.button === "play" ? " is-cue" : ""}`} disabled={inputLocked || !selectedIds.length} onClick={onPlay}><kbd>↵</kbd><span>{resolvingScore ? "출력 계산" : "점화"}</span></button>
              <SortControl disabled={inputLocked} onChange={onSort} />
              <button id="discard-button" type="button" className={`table-action discard-action${cue.button === "discard" ? " is-cue" : ""}`} disabled={inputLocked || !selectedIds.length || run.discardsLeft < 1} onClick={onDiscard}><kbd>D</kbd><span>{discardPlayback ? "배출 중" : "배출"}</span></button>
            </div>
          </section>
        </section>
      </div>
    </main>
  );
}

function SortControl({ disabled, onChange }: { disabled: boolean; onChange: (sort: HandSort) => void }) {
  return (
    <div className="deck-sort-control deck-sort-control-two-way" role="group" aria-label="손패 정렬">
      <span>손패 정렬</span>
      <button type="button" disabled={disabled} aria-label="현재 손패를 숫자순으로 한 번 정렬" onClick={() => onChange("rank")}>숫자</button>
      <button type="button" disabled={disabled} aria-label="현재 손패를 색상순으로 한 번 정렬" onClick={() => onChange("color")}>색상</button>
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
  onRestart: () => void;
  onNextDeck: (deckId: DeckId) => void;
  onLobby: () => void;
}) {
  const won = run.phase === "won";
  const deck = deckOf(run);
  const { coreSlots } = rulesOf(run);
  const nextDeck = won ? deckAfter(deck.id) : null;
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

  // Best catalyst moment of the run
  const moments = run.stats.mayhemMoments ?? [];
  const topMoment = moments.length > 0
    ? [...moments].sort((a, b) => (Number(b.wasBoss && b.clearedRound) - Number(a.wasBoss && a.clearedRound)) || (b.scoreGain - a.scoreGain))[0]
    : null;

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
      tips.push(`${HAND_RULES[topPatternEntry[0]].name} 비중이 높았습니다. 배출(3회)로 동색·직렬을 만들거나 패턴 강화로 주력 패턴 레벨을 올려보세요.`);
    }
    if (run.stats.unoUses === 0 && tips.length < 3) {
      tips.push("라운드마다 1회 무료인 촉매 카드를 아직 사용하지 않았습니다. 클릭 한 번으로 최적 색이 자동 연결되니 승부수로 적극 활용해 보세요.");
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
                ? `${deck.name}으로 보스 다섯을 모두 쓰러뜨렸습니다`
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

        {topMoment && (
          <section className="result-mayhem-recap" aria-label="이번 런의 촉매 카드 활약">
            <img src={catalystArtPath(topMoment.cardId)} alt="" />
            <div className="result-mayhem-recap__copy">
              <span>최고의 촉매</span>
              <strong>
                “{topMoment.cardName}”
                {topMoment.wasBoss && topMoment.clearedRound
                  ? " — 이 카드 덕분에 보스 클리어!"
                  : topMoment.clearedRound
                    ? " — 이 카드로 라운드 돌파!"
                    : ` — ${topMoment.handName}에서 출력 +${Math.max(0, topMoment.scoreGain).toLocaleString()}`}
              </strong>
              <small>STAGE {topMoment.ante} · {ROUND_LABEL[topMoment.round]}</small>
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
          <button type="button" className="primary-button" onClick={nextDeck ? () => onNextDeck(nextDeck.id) : onRestart}>{nextDeck ? "다음 덱 도전" : "다시 도전"}</button>
          <button type="button" className="secondary-button" disabled={!signedIn} onClick={onRank}>{signedIn ? "공식 기록 제출" : "로그인 후 기록 제출"}</button>
        </div>
      </section>
    </main>
  );
}

function SettingsModal({ user, online, audio, highContrast, reducedMotion, autoLandscape, guideDone, onReplayGuide, onHighContrast, onReducedMotion, onAutoLandscape, onClose }: { user: InitialUser | null; online: boolean; audio: ReturnType<typeof useGameAudio>; highContrast: boolean; reducedMotion: boolean; autoLandscape: boolean; guideDone: boolean; onReplayGuide: () => void; onHighContrast: (value: boolean) => void; onReducedMotion: (value: boolean) => void; onAutoLandscape: (value: boolean) => void; onClose: () => void }) {
  return <Modal title="설정과 계정" onClose={onClose}><div className="settings-body"><section><span className="kicker">계정</span><div className="account-card"><i>{user?.displayName.slice(0,1) ?? "게"}</i><div><b>{user?.displayName ?? "게스트 플레이어"}</b><small>{user?.email ?? "기기 안에만 진행 상황을 저장합니다."}</small></div><a href={user ? "/signout-with-chatgpt?return_to=%2F" : "/signin-with-chatgpt?return_to=%2F"}>{user ? "로그아웃" : "로그인"}</a></div><p className="settings-help">{user ? "클라우드 저장이 활성화되어 다른 기기에서 로그인해 이어할 수 있습니다." : "로그인하면 런, 방명록과 랭킹 기록을 계정에 연결합니다."}</p></section><section><span className="kicker">접근성 · 화면</span><div className="setting-row"><span><b>모바일 자동 가로 화면</b><small>세로로 들고 있어도 회전 잠금을 풀지 않고 가로 모드로 표시합니다.</small></span><button type="button" role="switch" aria-checked={autoLandscape} aria-label="모바일 자동 가로 화면" className={`toggle${autoLandscape ? " on" : ""}`} onClick={() => onAutoLandscape(!autoLandscape)}><i /></button></div><div className="setting-row"><span><b>고대비 모드</b><small>패널과 텍스트의 대비를 높입니다.</small></span><button type="button" role="switch" aria-checked={highContrast} aria-label="고대비 모드" className={`toggle${highContrast ? " on" : ""}`} onClick={() => onHighContrast(!highContrast)}><i /></button></div><div className="setting-row"><span><b>모션 줄이기</b><small>출력 팝업과 카드 이동 애니메이션을 줄입니다.</small></span><button type="button" role="switch" aria-checked={reducedMotion} aria-label="모션 줄이기" className={`toggle${reducedMotion ? " on" : ""}`} onClick={() => onReducedMotion(!reducedMotion)}><i /></button></div><div className="setting-row"><span><b>첫 판 안내</b><small>{guideDone ? "표준 노심 첫 스테이지의 안내를 다시 켭니다." : "다음 표준 노심 새 게임에서 나옵니다."}</small></span><button type="button" className="secondary-button" disabled={!guideDone} onClick={onReplayGuide}>다시 보기</button></div></section><section><span className="kicker">오디오</span><div className="setting-row"><span><b>배경 음악</b><small>런과 보스 장면별 배경음</small></span><button type="button" role="switch" aria-checked={audio.musicEnabled} aria-label="배경 음악" className={`toggle${audio.musicEnabled ? " on" : ""}`} onClick={audio.toggleMusic}><i /></button></div><label className="range-label" htmlFor="music-volume">배경 음악 볼륨</label><input id="music-volume" type="range" min="0" max="1" step="0.05" value={audio.musicVolume} onChange={(event) => audio.setMusicVolume(Number(event.target.value))} /><div className="setting-row"><span><b>효과음</b><small>카드, 출력, 상점 효과</small></span><button type="button" role="switch" aria-checked={audio.effectsEnabled} aria-label="효과음" className={`toggle${audio.effectsEnabled ? " on" : ""}`} onClick={audio.toggleEffects}><i /></button></div><label className="range-label" htmlFor="effects-volume">효과음 볼륨</label><input id="effects-volume" type="range" min="0" max="1" step="0.05" value={audio.effectsVolume} onChange={(event) => audio.setEffectsVolume(Number(event.target.value))} /></section><section><span className="kicker">동기화</span><div className="setting-row"><span><b>{online ? "온라인 연결됨" : "오프라인 플레이 중"}</b><small>{online ? "대기 중인 작업을 자동으로 전송합니다." : "진행 기록을 기기에 안전하게 보관합니다."}</small></span><i className={online ? "sync-light on" : "sync-light"} /></div></section></div></Modal>;
}
