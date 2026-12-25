import { BOSSES_TO_WIN, activeBoss, isMutedBy } from "./bosses";
import {
  BLACK_MARKET_FALLBACK_COINS,
  BOSS_BOUNTY_COINS,
  CARD_COLORS,
  CASH_DROP_COINS,
  JOKER_CATALOG,
  JOKER_IDS,
  MAX_PLAY_CARDS,
  ROUND_REWARDS,
  RULESET_VERSION,
  pickStarterModChoices,
  roundAfter,
  skipTagForRound,
} from "./constants";
import { drawCards } from "./deck";
import { deckOf, startingCards, targetFor } from "./decks";
import {
  MINIMUM_RUN_DECK_SIZE,
  RESERVE_BONUS_STEP,
  UNUSED_HAND_BONUS_CAP,
} from "./garage-config";
import { PACK_DEFINITIONS, PackGenerator } from "./packs";
import { GUIDED_OPENS, guidedOrder } from "./guided";
import { overflowPairs } from "./reactions";
import { hashSeed, nextRandom, shuffle } from "./rng";
import { ODDS, luckOf } from "./luck";
import { calculateHandScore } from "./scoring";
import { generateShop, rerollCost } from "./shop";
import { TROPHY_SLOTS, countTrophies, trophyFromBoss } from "./trophies";
import {
  HAND_TYPES,
  GameRuleError,
  type CardColor,
  type CardEnhancement,
  type CardRank,
  type CreateRunOptions,
  type GameCard,
  type HandType,
  type JokerId,
  type JokerInstance,
  type CatalystId,
  type CoatingId,
  type CorePlating,
  type PlayHandResult,
  type PackChoice,
  type RunActionRecord,
  type RunActionType,
  type RunState,
  type ShopOffer,
  type ScoreBreakdown,
  type SkipTagId,
} from "./types";
import { BLUEPRINT_LEVELS, CATALYSTS, CATALYST_IDS, CATALYST_SLOTS, CRUCIBLE_CATALYSTS, HAND_OVERFLOW, PRESS_COINS, PURGE_CARDS, PURGE_COINS, VIAL_POISON, catalystBlock, catalystPrice } from "./catalysts";
import { BOUNTY_COINS, SALVAGE_COINS, wearCoating } from "./coatings";
import { linkWeight } from "./core-links";
import { SCRAP_MAX, grow } from "./jokers";
import { catalystRarity, coreRarity, drawByRarity } from "./packs";
import { WHOLESALE_FACTOR, rulesOf } from "./vouchers";

/** What the demolition hammer pays for a smashed card. */
const HAMMER_COINS = 2;
/** The chain a distiller needs. */
const DISTIL_CHAIN = 5;

export type BossRewardChoice = "trophy" | "none";

function initialHandLevels(): Readonly<Record<HandType, number>> {
  return Object.fromEntries(HAND_TYPES.map((type) => [type, 1])) as Record<
    HandType,
    number
  >;
}

function ensurePhase(state: RunState, expected: RunState["phase"]): void {
  if (state.phase !== expected) {
    throw new GameRuleError(
      "INVALID_PHASE",
      `이 행동은 ${expected} 단계에서만 가능합니다. 현재 단계: ${state.phase}`,
    );
  }
}

function addAction(
  state: RunState,
  type: RunActionType,
  payload: RunActionRecord["payload"],
): RunState {
  return {
    ...state,
    actionLog: [
      ...state.actionLog,
      { sequence: state.actionLog.length + 1, type, payload },
    ],
  };
}

/**
 * `deck` became authoritative after v1 shipped. Legacy saves are recovered from
 * the three round zones without changing their current round or RNG state.
 */
function persistentDeck(state: RunState): readonly GameCard[] {
  const source = state.deck?.length
    ? state.deck
    : [...state.hand, ...state.drawPile, ...state.discardPile];
  const unique = new Map<string, GameCard>();
  for (const card of source) unique.set(card.id, card);
  return [...unique.values()];
}

function updateCardEverywhere(
  state: RunState,
  cardId: string,
  update: (card: GameCard) => GameCard,
): Pick<RunState, "deck" | "hand" | "drawPile" | "discardPile"> {
  const apply = (cards: readonly GameCard[]) =>
    cards.map((card) => (card.id === cardId ? update(card) : card));
  return {
    deck: apply(persistentDeck(state)),
    hand: apply(state.hand),
    drawPile: apply(state.drawPile),
    discardPile: apply(state.discardPile),
  };
}

function removeCardEverywhere(
  state: RunState,
  cardId: string,
): Pick<RunState, "deck" | "hand" | "drawPile" | "discardPile"> {
  const without = (cards: readonly GameCard[]) =>
    cards.filter((card) => card.id !== cardId);
  return {
    deck: without(persistentDeck(state)),
    hand: without(state.hand),
    drawPile: without(state.drawPile),
    discardPile: without(state.discardPile),
  };
}

/** Takes cards out of the run for good, which some cores feed on. */
function destroyCards(state: RunState, cardIds: readonly string[]): RunState {
  const next = cardIds.reduce<RunState>((run, id) => ({ ...run, ...removeCardEverywhere(run, id) }), state);
  return { ...next, jokers: grow(state.jokers, "ash-collector", cardIds.length) };
}

/** Adds cards to the run for good, which some cores feed on. */
const addToDeck = (state: RunState, cards: readonly GameCard[]): RunState =>
  ({ ...state, deck: [...persistentDeck(state), ...cards], jokers: grow(state.jokers, "cell-vat", cards.length) });

const cloneOf = (state: RunState, card: GameCard): GameCard => ({ ...card, id: `clone-${state.runId}-${state.actionLog.length + 1}-${card.id}` });

const holds = (state: RunState, id: JokerId): boolean => state.jokers.some(({ jokerId }) => jokerId === id);

/** Fills empty catalyst slots with random ones, as far as they go. */
function giveCatalysts(state: RunState, count: number): RunState {
  const room = Math.min(count, CATALYST_SLOTS - state.catalysts.length);
  if (room <= 0) return state;
  const { drawn, rngState } = drawByRarity(CATALYST_IDS.filter((id) => !state.catalysts.includes(id)), room, catalystRarity, state.rngState);
  return { ...state, rngState, catalysts: [...state.catalysts, ...drawn.map(({ item }) => item)] };
}

/** Mounts a random core that is not held yet, or null without a free slot. */
function giveCore(state: RunState, from: string): RunState | null {
  const held = state.jokers.map(({ jokerId }) => jokerId);
  const pool = JOKER_IDS.filter((id) => !held.includes(id));
  if (held.length >= rulesOf(state).coreSlots || pool.length === 0) return null;
  const { drawn: [{ item: jokerId }], rngState } = drawByRarity(pool, 1, coreRarity, state.rngState, undefined, linkWeight(held));
  return {
    ...state,
    rngState,
    jokers: [...state.jokers, {
      instanceId: `joker-${state.runId}-${state.actionLog.length + 1}-${from}-${jokerId}`,
      jokerId,
      acquiredRound: state.roundNumber,
      ...(jokerId === "combo-compiler" ? { counter: 0 } : {}),
      ...(jokerId === "hot-swap" ? { selectedColor: "red" as const } : {}),
    }],
  };
}

const raiseHand = (state: RunState, handType: HandType, levels: number): RunState["handLevels"] =>
  ({ ...state.handLevels, [handType]: state.handLevels[handType] + levels });

const PLATING_ODDS: readonly (readonly [CorePlating, number])[] = [["brass", 0.5], ["redhot", 0.85], ["prism", 1]];

function roundRewardFor(
  state: RunState,
  handsLeft: number,
  modIncome: number,
  finalBoss: boolean,
  overflow: readonly (readonly [string, string])[],
): NonNullable<RunState["pendingReward"]> {
  const baseCoins = ROUND_REWARDS[state.round];
  const handBonus = Math.min(UNUSED_HAND_BONUS_CAP, handsLeft);
  const reserveBonus = Math.min(
    rulesOf(state).reserveCap,
    Math.floor(state.coins / RESERVE_BONUS_STEP),
  );
  const bounties = state.round === "boss"
    ? (state.tags ?? []).filter((tag) => tag === "boss-bounty").length
    : 0;
  const tagBonus = bounties * BOSS_BOUNTY_COINS;
  const trophy = finalBoss ? null : trophyFromBoss(state);
  const { incomeFactor } = rulesOf(state);
  const earned = baseCoins + handBonus + reserveBonus + modIncome + tagBonus + overflow.length;
  const total = Math.ceil(earned * incomeFactor);
  return {
    baseCoins,
    handBonus,
    reserveBonus,
    modIncome,
    ...(tagBonus > 0 ? { tagBonus } : {}),
    ...(trophy ? { trophy } : {}),
    ...(overflow.length ? { overflow } : {}),
    ...(total < earned ? { incomeCut: earned - total } : {}),
    total,
    nextPhase: finalBoss ? "won" : "shop",
  };
}

function selectedCardsFromHand(
  state: RunState,
  cardIds: readonly string[],
  maximum = MAX_PLAY_CARDS,
): readonly GameCard[] {
  if (cardIds.length < 1 || cardIds.length > maximum) {
    throw new GameRuleError(
      "INVALID_CARD_COUNT",
      `카드는 1장부터 ${maximum}장까지 선택할 수 있습니다.`,
    );
  }
  if (new Set(cardIds).size !== cardIds.length) {
    throw new GameRuleError("DUPLICATE_CARD", "같은 카드를 두 번 선택했습니다.");
  }

  const byId = new Map(state.hand.map((card) => [card.id, card]));
  return cardIds.map((cardId) => {
    const card = byId.get(cardId);
    if (!card) {
      throw new GameRuleError(
        "CARD_NOT_IN_HAND",
        `${cardId} 카드는 현재 손패에 없습니다.`,
      );
    }
    return card;
  });
}

function replaceSelectedCards(
  state: RunState,
  selectedCards: readonly GameCard[],
  { extraDraws = 0, usedUp = [] }: { readonly extraDraws?: number; readonly usedUp?: readonly string[] } = {},
): Pick<RunState, "hand" | "drawPile" | "discardPile" | "rngState"> {
  const selectedIds = new Set(selectedCards.map((card) => card.id));
  const remainingHand = state.hand.filter((card) => !selectedIds.has(card.id));
  const { handSize } = rulesOf(state);
  // A catalyst may have burned cards out of the hand, so it fills up again rather than trading one for one.
  const refill = Math.max(0, handSize - remainingHand.length);
  const draw = drawCards(
    state.drawPile,
    [...state.discardPile, ...selectedCards.filter(({ id }) => !usedUp.includes(id))],
    // Cards held beyond the hand size are not replaced once played.
    Math.min(refill + extraDraws, handSize + HAND_OVERFLOW - remainingHand.length),
    state.rngState,
  );

  return {
    hand: [...remainingHand, ...draw.drawn],
    drawPile: draw.drawPile,
    discardPile: draw.discardPile,
    rngState: draw.rngState,
  };
}

export function createRun(options: CreateRunOptions = {}): RunState {
  const seed = String(options.seed ?? "color-bust");
  const initialRngState = hashSeed(seed);
  const deck = deckOf(options);
  const shuffled = shuffle(startingCards(deck), initialRngState);
  const firstDraw = drawCards(
    shuffled.values,
    [],
    deck.handSize,
    shuffled.nextState,
  );
  return {
    version: 1,
    rules: RULESET_VERSION,
    runId: `cb-${hashSeed(`${seed}:${options.mode ?? "standard"}`).toString(36)}`,
    seed,
    deckId: deck.id,
    ...(options.heat ? { heat: options.heat } : {}),
    ...(options.guided ? { guided: true } : {}),
    rngState: firstDraw.rngState,
    phase: options.openOnRoute ? "select" : "playing",
    mode: options.mode ?? "standard",
    ante: 1,
    round: "small",
    roundNumber: 1,
    hand: firstDraw.drawn,
    drawPile: firstDraw.drawPile,
    discardPile: firstDraw.discardPile,
    deck: shuffled.values,
    score: 0,
    target: targetFor(options, 1, "small"),
    handsLeft: deck.hands,
    discardsLeft: deck.discards,
    coins: Math.max(0, Math.floor(options.startingCoins ?? deck.startingCoins)),
    roundIncome: 0,
    jokers: [],
    starterModChoices: options.guided ? [] : pickStarterModChoices(seed),
    catalysts: options.catalysts ?? [],
    handLevels: initialHandLevels(),
    handHistory: [],
    shop: null,
    packOpening: null,
    pendingReward: null,
    stats: {
      handsPlayed: 0,
      cardsDiscarded: 0,
      roundsCleared: 0,
      highestHandScore: 0,
      totalScore: 0,
      catalystsUsed: 0,
      handTypeCounts: {},
      bestHand: null,
      bossScoreLost: 0,
      roundBossScoreLost: 0,
    },
    actionLog: [],
  };
}

/** Drawing cards shows at a glance what a catalyst is. */
const STARTER_CATALYST: CatalystId = "low-pulse";

/** The one way real runs begin. Replays rebuild a run from its seed through it. */
export function createPlayableRun(
  mode: RunState["mode"],
  seed: string,
  { deckId, heat, guided }: Pick<CreateRunOptions, "deckId" | "heat" | "guided"> = {},
): RunState {
  return createRun({
    seed,
    mode,
    deckId,
    heat,
    guided,
    openOnRoute: true,
    ...(guided ? {} : { catalysts: [STARTER_CATALYST] }),
  });
}

/** What a first run is handed as it reaches a round. */
function guidedArrivals(state: RunState): Partial<RunState> {
  if (!state.guided) return {};
  if (state.roundNumber === GUIDED_OPENS.starterCore) return { starterModChoices: pickStarterModChoices(state.seed) };
  if (state.roundNumber === GUIDED_OPENS.catalyst) return { catalysts: [STARTER_CATALYST] };
  return {};
}

/** Equips one of the 3 Stage-1 Starter core for free (or skips if jokerId is null). */
export function chooseStarterMod(
  state: RunState,
  jokerId: JokerId | null,
): RunState {
  if (state.phase !== "select") ensurePhase(state, "playing");
  const choices = state.starterModChoices ?? [];
  if (choices.length === 0) {
    throw new GameRuleError(
      "STARTER_DRAFT_CLOSED",
      "스타터 코어 선택이 이미 완료되었습니다.",
    );
  }
  if (jokerId === null) {
    return addAction(
      { ...state, starterModChoices: [] },
      "choose-starter-mod",
      { skipped: true },
    );
  }
  if (!choices.includes(jokerId)) {
    throw new GameRuleError(
      "STARTER_MOD_INVALID",
      "선택할 수 없는 스타터 코어입니다.",
    );
  }
  if (state.jokers.length >= rulesOf(state).coreSlots) {
    throw new GameRuleError(
      "JOKER_SLOTS_FULL",
      `코어 슬롯(${rulesOf(state).coreSlots}개)이 가득 찼습니다.`,
    );
  }

  const instance: JokerInstance = {
    instanceId: `starter-mod-${state.actionLog.length + 1}`,
    jokerId,
    acquiredRound: state.roundNumber,
    ...(jokerId === "combo-compiler" ? { counter: 0 } : {}),
    ...(jokerId === "hot-swap" ? { selectedColor: "red" } : {}),
  };

  return addAction(
    {
      ...state,
      jokers: [...state.jokers, instance],
      starterModChoices: [],
    },
    "choose-starter-mod",
    { jokerId },
  );
}

/** Elements, poison, and round limits all end with the round. */
const CLEAR_TABLE = { residues: [], poison: 0, acidSpent: false, distilled: false, seenReactions: [] } as const;

/** Counting coatings grow or run out on the cards that burned; an overcharge and some cores burn a card again. */
function wearCards(state: RunState, { scoringCardIds, mutedCardIds = [], appliedReactions = [], appliedJokers }: ScoreBreakdown): RunState {
  let next = state;
  for (const held of state.hand) {
    if (!scoringCardIds.includes(held.id) || mutedCardIds.includes(held.id)) continue;
    const burns = 1 + appliedReactions.filter(({ sourceId, sourceCardId }) => sourceId === "overcharge" && sourceCardId === held.id).length
      + appliedJokers.filter(({ again, sourceCardId }) => again && sourceCardId === held.id).length;
    const worn = wearCoating(held, burns);
    if (worn === held) continue;
    next = { ...next, ...(worn ? updateCardEverywhere(next, held.id, (card) => ({ ...card, coatingUses: worn.coatingUses })) : destroyCards(next, [held.id])) };
  }
  return next;
}

/** Cards with this coating that the boss does not silence. */
function coated(state: RunState, cards: readonly GameCard[], coating: CoatingId): number {
  const boss = activeBoss(state);
  return cards.filter((card) => card.coating === coating && !isMutedBy(boss, card)).length;
}

/** `slots` names the table place of each card, left to right, when some places stay empty. */
export function playHand(
  state: RunState,
  cardIds: readonly string[],
  slots?: readonly number[],
): PlayHandResult {
  ensurePhase(state, "playing");
  if (state.handsLeft <= 0) {
    throw new GameRuleError("NO_HANDS_LEFT", "남은 점화가 없습니다.");
  }

  const selectedCards = selectedCardsFromHand(state, cardIds);
  if (slots && (slots.length !== cardIds.length || !slots.every((slot, index) => Number.isInteger(slot) && slot > (slots[index - 1] ?? -1) && slot < MAX_PLAY_CARDS))) {
    throw new GameRuleError("INVALID_SLOTS", "카드를 놓은 자리가 올바르지 않습니다.");
  }
  const calculated = calculateHandScore(state, selectedCards, slots);
  const { aftermath } = calculated.breakdown;
  // Cores that answer to a round opened with a single card.
  const alone = state.handHistory.length === 0 && selectedCards.length === 1 ? selectedCards[0] : null;
  const clone = alone && holds(state, "cell-doubler") ? cloneOf(state, alone) : null;
  const smashed = alone && holds(state, "demolition-hammer") && persistentDeck(state).length > MINIMUM_RUN_DECK_SIZE;
  let worn = wearCards({ ...state, jokers: calculated.updatedJokers }, calculated.breakdown);
  if (clone) worn = addToDeck(worn, [clone]);
  if (smashed && worn.hand.some(({ id }) => id === alone.id)) worn = destroyCards(worn, [alone.id]);
  const kept = new Map(worn.hand.map((card) => [card.id, card]));
  const replacement = replaceSelectedCards(worn, selectedCards.map((card) => kept.get(card.id) ?? card), {
    extraDraws: aftermath?.draws,
    usedUp: cardIds.filter((id) => !kept.has(id)),
  });
  const newScore = state.score + calculated.breakdown.total;
  const handsLeft = state.handsLeft - 1;
  const roundCleared = newScore >= state.target;
  const isStandardFinalBoss =
    state.mode === "standard" && state.ante === BOSSES_TO_WIN && state.round === "boss";
  const mintPressBonus =
    state.jokers.filter((joker) => joker.jokerId === "mint-press").length * 3;
  const bounty = roundCleared ? coated(state, selectedCards, "bounty") * BOUNTY_COINS : 0;
  const scrapped = smashed ? HAMMER_COINS : 0;
  const roundIncome = (state.roundIncome ?? 0) + calculated.breakdown.coinGain + bounty + scrapped;
  const pendingReward = roundCleared
    ? roundRewardFor(
        state,
        handsLeft,
        roundIncome + mintPressBonus,
        isStandardFinalBoss,
        overflowPairs(state.hand.filter((card) => !cardIds.includes(card.id)), newScore, state.target),
      )
    : null;
  const roundReward = pendingReward?.total ?? 0;

  const prevCounts = state.stats.handTypeCounts ?? {};
  const handType = calculated.breakdown.handType;
  const handTypeCounts = {
    ...prevCounts,
    [handType]: (prevCounts[handType] ?? 0) + 1,
  };
  const previousBest = state.stats.bestHand ?? null;
  const bestHand =
    !previousBest || calculated.breakdown.total >= previousBest.total
      ? {
          handType,
          handName: calculated.breakdown.handName,
          total: calculated.breakdown.total,
          recipe: calculated.breakdown.comboRecipe ?? [calculated.breakdown.handName],
          ante: state.ante,
          round: state.round,
        }
      : previousBest;
  const lostThisHand = calculated.breakdown.bossScoreLost ?? 0;
  const bossScoreLost = (state.stats.bossScoreLost ?? 0) + lostThisHand;
  const roundBossScoreLost = (state.stats.roundBossScoreLost ?? 0) + lostThisHand;

  const luck = luckOf(state);
  const chain = calculated.breakdown.appliedReactions?.at(-1)?.chain ?? 0;
  const distils = !roundCleared && !state.distilled && chain >= DISTIL_CHAIN && holds(state, "distiller");
  const jokers = grow(worn.jokers, "critical-break", Number(roundCleared && state.handHistory.length === 0))
    .filter(({ jokerId, instanceId }) => jokerId !== "cracked-boiler" || !roundCleared || !luck(`boiler:${instanceId}`, ODDS.boiler));
  const taught = state.jokers.filter(({ jokerId, instanceId }) => jokerId === "pattern-professor" && luck(`professor:${instanceId}`, ODDS.professor)).length;

  let nextState: RunState = {
    ...state,
    deck: worn.deck,
    ...replacement,
    ...(clone && !roundCleared ? { hand: [...replacement.hand, clone] } : {}),
    ...(taught ? { handLevels: raiseHand(state, handType, taught) } : {}),
    phase: roundCleared
      ? "reward"
      : handsLeft === 0
        ? "lost"
        : "playing",
    score: newScore,
    handsLeft,
    coins: state.coins,
    roundIncome: roundCleared ? 0 : roundIncome,
    jokers,
    discardsLeft: state.discardsLeft + (roundCleared ? 0 : aftermath?.discards ?? 0),
    ...(roundCleared ? CLEAR_TABLE : {
      residues: calculated.residues,
      poison: (state.poison ?? 0) + (aftermath?.poison ?? 0),
      acidSpent: calculated.acidSpent,
      seenReactions: calculated.seenReactions,
      ...(distils ? { distilled: true } : {}),
    }),
    starterModChoices: [],
    charged: [],
    handHistory: [...state.handHistory, calculated.breakdown.handType],
    shop: null,
    packOpening: null,
    pendingReward,
    stats: {
      ...state.stats,
      handsPlayed: state.stats.handsPlayed + 1,
      roundsCleared: state.stats.roundsCleared + (roundCleared ? 1 : 0),
      highestHandScore: Math.max(
        state.stats.highestHandScore,
        calculated.breakdown.total,
      ),
      totalScore: state.stats.totalScore + calculated.breakdown.total,
      handTypeCounts,
      bestHand,
      bossScoreLost,
      roundBossScoreLost,
    },
  };

  if (distils) nextState = giveCatalysts(nextState, 1);
  nextState = addAction(nextState, "play-hand", {
    cardIds: [...cardIds],
    ...(slots?.some((slot, index) => slot !== index) ? { slots: [...slots] } : {}),
    score: calculated.breakdown.total,
    handType: calculated.breakdown.handType,
  });

  return {
    state: nextState,
    breakdown: { ...calculated.breakdown, roundReward },
    roundCleared,
    runEnded: nextState.phase === "won" || nextState.phase === "lost",
  };
}

/**
 * Pays a saved reward receipt exactly once, then opens the Garage or win view.
 * A boss receipt also hands over its trophy, unless the player leaves it.
 * On a full shelf the new trophy takes the place of the one at `dropTrophy`.
 */
export function claimRoundReward(state: RunState, bossChoice: BossRewardChoice = "trophy", dropTrophy = 0): RunState {
  ensurePhase(state, "reward");
  const reward = state.pendingReward;
  if (!reward) {
    throw new GameRuleError("REWARD_NOT_FOUND", "수령할 라운드 보상이 없습니다.");
  }

  const trophy = bossChoice === "trophy" ? reward.trophy : undefined;
  const held = state.trophies ?? [];
  const drops = Boolean(trophy) && held.length >= TROPHY_SLOTS;
  if (drops && !held[dropTrophy]) {
    throw new GameRuleError("TROPHY_NOT_FOUND", "버릴 전리품을 찾을 수 없습니다.");
  }

  const nextState = addAction(
    {
      ...state,
      phase: reward.nextPhase,
      coins: state.coins + reward.total,
      ...(trophy ? { trophies: [...held.filter((_, index) => !drops || index !== dropTrophy), trophy] } : {}),
      roundIncome: 0,
      pendingReward: null,
      packOpening: null,
      shop: null,
      tags: reward.tagBonus
        ? (state.tags ?? []).filter((tag) => tag !== "boss-bounty")
        : state.tags,
    },
    "claim-reward",
    {
      baseCoins: reward.baseCoins,
      handBonus: reward.handBonus,
      reserveBonus: reward.reserveBonus,
      modIncome: reward.modIncome,
      total: reward.total,
      ...(reward.trophy ? { bossChoice: trophy ? "trophy" : "none" } : {}),
      ...(drops ? { dropTrophy } : {}),
    },
  );

  return nextState.phase === "shop" ? stockShop(nextState) : nextState;
}

function stockShop(state: RunState): RunState {
  const coupon = (state.tags ?? []).indexOf("half-price");
  const { rngState, shop } = generateShop(state, 0, coupon >= 0 ? 0.5 : 1);
  return { ...state, tags: state.tags?.filter((_, index) => index !== coupon), rngState, shop };
}

export const isEndless = (run: Pick<RunState, "mode" | "wentEndless">): boolean => run.mode === "endless" || Boolean(run.wentEndless);

/** After the last boss of a standard run: on to the shop and stage 6, with everything held. */
export function goEndless(state: RunState): RunState {
  ensurePhase(state, "won");
  return stockShop(addAction({ ...state, phase: "shop", wentEndless: true }, "go-endless", {}));
}

/**
 * Calculates the exact result the play would produce without changing RunState,
 * consuming RNG, or using up a charged catalyst.
 */
export function previewHand(
  state: RunState,
  cardIds: readonly string[],
): ScoreBreakdown {
  ensurePhase(state, "playing");
  const selectedCards = selectedCardsFromHand(state, cardIds);
  return calculateHandScore(state, selectedCards).breakdown;
}

export function discardCards(
  state: RunState,
  cardIds: readonly string[],
): RunState {
  ensurePhase(state, "playing");
  if (state.discardsLeft <= 0) {
    throw new GameRuleError("NO_DISCARDS_LEFT", "남은 배출이 없습니다.");
  }

  const selectedCards = selectedCardsFromHand(state, cardIds);
  const replacement = replaceSelectedCards(state, selectedCards);
  const salvaged = coated(state, selectedCards, "salvage") * SALVAGE_COINS;
  return addAction(
    {
      ...state,
      ...replacement,
      starterModChoices: [],
      discardsLeft: state.discardsLeft - 1,
      ...(salvaged ? { roundIncome: (state.roundIncome ?? 0) + salvaged } : {}),
      stats: {
        ...state.stats,
        cardsDiscarded: state.stats.cardsDiscarded + selectedCards.length,
      },
    },
    "discard",
    { cardIds: [...cardIds] },
  );
}

function findOffer(state: RunState, offerId: string): ShopOffer {
  ensurePhase(state, "shop");
  if (state.packOpening) {
    throw new GameRuleError(
      "PACK_CHOICE_REQUIRED",
      "열린 카드 팩에서 먼저 카드 1장을 선택해야 합니다.",
    );
  }
  const offer = state.shop?.offers.find((candidate) => candidate.id === offerId);
  if (!offer) {
    throw new GameRuleError("OFFER_NOT_FOUND", "상점 상품을 찾을 수 없습니다.");
  }
  if (state.shop?.soldOfferIds?.includes(offerId)) {
    throw new GameRuleError("OFFER_SOLD", "이미 판매된 상품입니다.");
  }
  return offer;
}

function payAndMarkSold(
  state: RunState,
  offer: ShopOffer,
): Pick<RunState, "coins" | "shop"> {
  if (state.coins < offer.price) {
    throw new GameRuleError("NOT_ENOUGH_COINS", "코인이 부족합니다.");
  }
  return {
    coins: state.coins - offer.price,
    shop: state.shop
      ? {
          ...state.shop,
          soldOfferIds: [...(state.shop.soldOfferIds ?? []), offer.id],
        }
      : null,
  };
}

export function buyJoker(state: RunState, offerId: string): RunState {
  const offer = findOffer(state, offerId);
  if (offer.kind !== "joker") {
    throw new GameRuleError("NOT_A_JOKER", "이 상품은 코어가 아닙니다.");
  }
  if (state.jokers.length >= rulesOf(state).coreSlots) {
    throw new GameRuleError("JOKER_SLOTS_FULL", "코어 슬롯이 가득 찼습니다.");
  }
  if (state.jokers.some((joker) => joker.jokerId === offer.jokerId)) {
    throw new GameRuleError("JOKER_ALREADY_OWNED", "이미 보유한 코어입니다.");
  }

  const purchase = payAndMarkSold(state, offer);
  const instance: JokerInstance = {
    instanceId: `joker-${state.runId}-${state.actionLog.length + 1}-${offer.jokerId}`,
    jokerId: offer.jokerId,
    acquiredRound: state.roundNumber,
    paid: offer.price,
    ...(offer.jokerId === "combo-compiler" ? { counter: 0 } : {}),
  };
  return addAction(
    {
      ...state,
      ...purchase,
      jokers: [...state.jokers, instance],
    },
    "buy-joker",
    { offerId, jokerId: offer.jokerId, price: offer.price },
  );
}

export function buyCatalyst(state: RunState, offerId: string): RunState {
  const offer = findOffer(state, offerId);
  if (offer.kind !== "catalyst") {
    throw new GameRuleError("NOT_A_CATALYST", "이 상품은 촉매가 아닙니다.");
  }
  const { catalystId } = offer;
  return addAction(
    { ...state, ...payAndMarkSold(state, offer), catalysts: withCatalysts(state, [catalystId]) },
    "buy-catalyst",
    { offerId, catalystId, price: offer.price },
  );
}

function withCatalysts(state: RunState, added: readonly CatalystId[]): readonly CatalystId[] {
  if (state.catalysts.length + added.length > CATALYST_SLOTS) {
    throw new GameRuleError("CATALYST_SLOTS_FULL", "촉매 슬롯이 가득 찼습니다.");
  }
  if (added.some((id) => state.catalysts.includes(id))) {
    throw new GameRuleError("CATALYST_ALREADY_OWNED", "이미 가지고 있는 촉매입니다.");
  }
  return [...state.catalysts, ...added];
}

/** Uses a catalyst up. The selected cards matter only to catalysts that name targets. */
export function spendCatalyst(state: RunState, catalystId: CatalystId, cardIds: readonly string[] = []): RunState {
  if (!state.catalysts.includes(catalystId)) {
    throw new GameRuleError("CATALYST_NOT_OWNED", "가지고 있지 않은 촉매입니다.");
  }
  const { targets, boost, coating, enhancement, adds = 0 } = CATALYSTS[catalystId];
  const blocked = catalystBlock(state, catalystId, cardIds.length);
  if (blocked) throw new GameRuleError("CATALYST_BLOCKED", blocked);
  const cards = targets ? selectedCardsFromHand(state, cardIds) : [];

  const kept = holds(state, "eternal-flask") && luckOf(state)("flask", ODDS.flask);
  // What it brings needs the slot it leaves.
  const spent: RunState = kept ? state : { ...state, catalysts: state.catalysts.filter((id) => id !== catalystId) };
  const change = (ids: readonly string[], update: (card: GameCard) => GameCard): RunState =>
    ids.reduce<RunState>((run, id) => ({ ...run, ...updateCardEverywhere(run, id, update) }), spent);

  const draw = (hand: readonly GameCard[], discardPile: readonly GameCard[], count: number) => {
    const { drawn, ...piles } = drawCards(state.drawPile, discardPile, count, state.rngState);
    return { ...spent, hand: [...hand, ...drawn], ...piles };
  };
  const effect = (): RunState => {
    if (boost) return { ...spent, charged: [...(state.charged ?? []), catalystId] };
    if (coating) return change(cardIds, (card) => ({ ...card, coating, coatingUses: 0 }));
    if (enhancement) return change(cardIds, (card) => ({ ...card, enhancement }));
    switch (catalystId) {
      case "first-signal":
        return { ...spent, handsLeft: state.handsLeft + 1 };
      case "venom-vial":
        return { ...spent, poison: (state.poison ?? 0) + VIAL_POISON * state.ante };
      case "low-pulse":
        return draw(state.hand, state.discardPile, adds);
      case "prism-surge":
        return draw([], [...state.discardPile, ...state.hand], state.hand.length);
      case "echo-chamber": {
        const copy = cloneOf(state, cards[0]);
        return { ...addToDeck(spent, [copy]), hand: [...state.hand, copy] };
      }
      case "color-overdrive":
        return change(cardIds, (card) => ({ ...card, color: cards[0].color }));
      case "element-bath":
        return { ...change(state.hand.map(({ id }) => id), (card) => ({ ...card, color: cards[0].color })), coins: 0 };
      case "furnace-door":
        return destroyCards(spent, cardIds);
      case "pressure-valve":
        return change(cardIds, (card) => ({ ...card, rank: ((card.rank + 1) % 10) as CardRank }));
      case "mold-press":
        return change([cardIds[1]], ({ id }) => ({ ...cards[0], id }));
      case "purge-bomb": {
        const { values, nextState: rngState } = shuffle(state.hand, state.rngState);
        return { ...destroyCards(spent, values.slice(0, PURGE_CARDS).map(({ id }) => id)), rngState, coins: state.coins + PURGE_COINS };
      }
      case "twin-crucible":
        return giveCatalysts(spent, CRUCIBLE_CATALYSTS);
      case "echo-flask":
        return { ...spent, catalysts: spent.catalysts.length < CATALYST_SLOTS ? [...spent.catalysts, state.lastCatalyst!] : spent.catalysts };
      case "core-seed":
        return giveCore(spent, "seed") ?? spent;
      case "gold-press":
        return { ...spent, coins: state.coins + Math.min(PRESS_COINS, state.coins) };
      case "pattern-blueprint":
        return { ...spent, handLevels: raiseHand(state, mostPlayedHand(state), BLUEPRINT_LEVELS) };
      case "black-sun":
        return { ...spent, handLevels: HAND_TYPES.reduce((levels, type) => ({ ...levels, [type]: levels[type] + 1 }), state.handLevels) };
      case "plating-forge": {
        const { values: [target], nextState } = shuffle(state.jokers.filter(({ plating }) => !plating), state.rngState);
        const metal = nextRandom(nextState);
        const [plating] = PLATING_ODDS.find(([, upTo]) => metal.value < upTo)!;
        return { ...spent, rngState: metal.nextState, jokers: state.jokers.map((core) => (core === target ? { ...core, plating } : core)) };
      }
      case "core-mold":
        return { ...spent, jokers: [...state.jokers, { ...state.jokers[0], instanceId: `joker-${state.runId}-${state.actionLog.length + 1}-mold`, paid: 0 }] };
      default:
        throw new GameRuleError("CATALYST_BLOCKED", "쓸 수 없는 촉매입니다.");
    }
  };
  const after = effect();
  return addAction(
    {
      ...after,
      jokers: grow(after.jokers, "catalyst-scholar", 1),
      // A flask that brings another one back would never end.
      ...(catalystId === "echo-flask" ? {} : { lastCatalyst: catalystId }),
      stats: { ...state.stats, catalystsUsed: state.stats.catalystsUsed + 1 },
    },
    "use-catalyst",
    { catalystId, cardIds: targets ? [...cardIds] : [] },
  );
}

export function buyHandUpgrade(state: RunState, offerId: string): RunState {
  const offer = findOffer(state, offerId);
  if (offer.kind !== "hand-upgrade") {
    throw new GameRuleError(
      "NOT_A_HAND_UPGRADE",
      "이 상품은 패턴 강화가 아닙니다.",
    );
  }

  const purchase = payAndMarkSold(state, offer);
  return addAction(
    {
      ...state,
      ...purchase,
      handLevels: {
        ...state.handLevels,
        [offer.handType]: state.handLevels[offer.handType] + 1,
      },
    },
    "upgrade-hand",
    { offerId, handType: offer.handType, price: offer.price },
  );
}

function deckCardOrThrow(state: RunState, cardId: string): GameCard {
  const card = persistentDeck(state).find((candidate) => candidate.id === cardId);
  if (!card) {
    throw new GameRuleError("DECK_CARD_NOT_FOUND", "런 덱에서 대상 카드를 찾을 수 없습니다.");
  }
  return card;
}

/** Installs a permanent upgrade. Price upgrades apply to this shop at once. */
export function buyVoucher(state: RunState, offerId: string): RunState {
  const offer = findOffer(state, offerId);
  if (offer.kind !== "voucher") {
    throw new GameRuleError("NOT_A_VOUCHER", "이 상품은 노심 설비가 아닙니다.");
  }
  if (state.vouchers?.includes(offer.voucherId)) {
    throw new GameRuleError("VOUCHER_ALREADY_OWNED", "이미 설치한 설비입니다.");
  }
  const { coins, shop } = payAndMarkSold(state, offer);
  const next: RunState = { ...state, coins, shop, vouchers: [...(state.vouchers ?? []), offer.voucherId] };
  const { priceFactor } = rulesOf(next);
  const repriced = (item: ShopOffer): ShopOffer => offer.voucherId !== "wholesale" ? item : {
    ...item,
    price: Math.max(1, Math.round(item.fullPrice === undefined
      ? item.price * WHOLESALE_FACTOR
      : item.fullPrice * (shop?.priceFactor ?? 1) * priceFactor)),
  };
  return addAction(
    {
      ...next,
      shop: shop && {
        ...shop,
        offers: shop.offers.map(repriced),
        rerollCost: rerollCost(shop.rerolls, rulesOf(next)),
      },
    },
    "buy-voucher",
    { offerId, voucherId: offer.voucherId, price: offer.price },
  );
}

export function buyDeckWork(
  state: RunState,
  offerId: string,
  targetCardId: string,
): RunState {
  const offer = findOffer(state, offerId);
  if (offer.kind !== "deck-work") {
    throw new GameRuleError("NOT_DECK_WORK", "이 상품은 덱 개조가 아닙니다.");
  }
  const target = deckCardOrThrow(state, targetCardId);
  const deck = persistentDeck(state);
  let changes: Partial<RunState>;

  switch (offer.work) {
    case "remove":
      if (deck.length <= MINIMUM_RUN_DECK_SIZE) {
        throw new GameRuleError(
          "DECK_MINIMUM_REACHED",
          `런 덱은 최소 ${MINIMUM_RUN_DECK_SIZE}장을 유지해야 합니다.`,
        );
      }
      changes = destroyCards(state, [target.id]);
      break;
    case "clone":
      changes = addToDeck(state, [cloneOf(state, target)]);
      break;
    case "recolor":
      if (!offer.targetColor) {
        throw new GameRuleError("RECOLOR_TARGET_MISSING", "변경할 색이 지정되지 않았습니다.");
      }
      if (target.color === offer.targetColor) {
        throw new GameRuleError("COLOR_UNCHANGED", "이미 같은 색인 카드입니다.");
      }
      changes = updateCardEverywhere(state, target.id, (card) => ({
        ...card,
        color: offer.targetColor!,
      }));
      break;
    case "shift-up":
      if (target.rank >= 9) {
        throw new GameRuleError("RANK_AT_MAXIMUM", "9 카드는 더 높일 수 없습니다.");
      }
      changes = updateCardEverywhere(state, target.id, (card) => ({
        ...card,
        rank: (card.rank + 1) as CardRank,
      }));
      break;
    case "shift-down":
      if (target.rank <= 0) {
        throw new GameRuleError("RANK_AT_MINIMUM", "0 카드는 더 낮출 수 없습니다.");
      }
      changes = updateCardEverywhere(state, target.id, (card) => ({
        ...card,
        rank: (card.rank - 1) as CardRank,
      }));
      break;
    case "charge":
    case "amplify": {
      if (target.enhancement) {
        throw new GameRuleError("CARD_ALREADY_ENHANCED", "이미 개조 효과가 있는 카드입니다.");
      }
      const enhancement = offer.work === "charge" ? "charged" : "amplified";
      changes = updateCardEverywhere(state, target.id, (card) => ({
        ...card,
        enhancement,
      }));
      break;
    }
  }

  const purchase = payAndMarkSold(state, offer);
  return addAction(
    { ...state, ...changes, ...purchase },
    "buy-deck-work",
    {
      offerId,
      work: offer.work,
      targetCardId,
      price: offer.price,
      ...(offer.targetColor ? { targetColor: offer.targetColor } : {}),
    },
  );
}

export function buyCardPack(state: RunState, offerId: string): RunState {
  const offer = findOffer(state, offerId);
  if (offer.kind !== "card-pack") {
    throw new GameRuleError("NOT_A_CARD_PACK", "이 상품은 카드 팩이 아닙니다.");
  }
  const definition = PACK_DEFINITIONS[offer.packKind];
  if (
    definition.contents === "modifier" &&
    state.jokers.length + definition.pickCount > rulesOf(state).coreSlots
  ) {
    throw new GameRuleError("JOKER_SLOTS_FULL", "코어 팩을 받을 빈 슬롯이 부족합니다.");
  }
  if (
    definition.contents === "upgrade" &&
    !persistentDeck(state).some((card) => !card.enhancement)
  ) {
    throw new GameRuleError("NO_UPGRADE_TARGET", "강화할 수 있는 기본 카드가 없습니다.");
  }
  const catalysts = CATALYST_IDS.filter((id) => !state.catalysts.includes(id));
  if (definition.contents === "catalyst" && state.catalysts.length >= CATALYST_SLOTS) {
    throw new GameRuleError("CATALYST_SLOTS_FULL", "촉매 슬롯이 가득 찼습니다.");
  }
  const generated = PackGenerator.generate(
    offer.packKind,
    `pack-${state.runId}-${state.actionLog.length + 1}-${offer.packKind}`,
    state.rngState,
    { ownedCores: state.jokers.map(({ jokerId }) => jokerId), catalysts },
  );
  const purchase = payAndMarkSold(state, offer);
  return addAction(
    {
      ...state,
      ...purchase,
      rngState: generated.rngState,
      packOpening: {
        offerId,
        packKind: offer.packKind,
        choices: generated.choices,
        pickCount: definition.pickCount,
      },
    },
    "buy-card-pack",
    { offerId, packKind: offer.packKind, price: offer.price },
  );
}

function selectedPackChoices(
  opening: NonNullable<RunState["packOpening"]>,
  choiceIds: readonly string[],
): readonly PackChoice[] {
  const pickCount = opening.pickCount ?? 1;
  if (choiceIds.length !== pickCount) {
    throw new GameRuleError(
      "PACK_SELECTION_COUNT",
      `이 팩에서는 정확히 ${pickCount}개를 선택해야 합니다.`,
    );
  }
  if (new Set(choiceIds).size !== choiceIds.length) {
    throw new GameRuleError("PACK_DUPLICATE_SELECTION", "같은 선택지를 두 번 고를 수 없습니다.");
  }
  return choiceIds.map((choiceId) => {
    const rawChoice = opening.choices.find((candidate) => {
      const legacyCard = candidate as unknown as GameCard;
      return candidate.id === choiceId || legacyCard.id === choiceId;
    });
    if (!rawChoice) {
      throw new GameRuleError("PACK_CHOICE_NOT_FOUND", "팩에서 선택한 항목을 찾을 수 없습니다.");
    }
    if ("kind" in rawChoice) return rawChoice;
    const legacyCard = rawChoice as unknown as GameCard;
    return {
      id: legacyCard.id,
      kind: "card",
      rarity: legacyCard.rarity ?? (legacyCard.enhancement ? "uncommon" : "common"),
      card: legacyCard,
    };
  });
}

export function takePackChoices(
  state: RunState,
  choiceIds: readonly string[],
  targetCardId?: string,
): RunState {
  ensurePhase(state, "shop");
  const opening = state.packOpening;
  if (!opening) {
    throw new GameRuleError("PACK_NOT_OPEN", "선택할 카드 팩이 없습니다.");
  }
  // Taking nothing is always allowed: a lean deck may not want any of it.
  const choices = choiceIds.length === 0 ? [] : selectedPackChoices(opening, choiceIds);
  const deck = persistentDeck(state);
  let nextDeck = deck;
  let nextHand = state.hand;
  let nextDrawPile = state.drawPile;
  let nextDiscardPile = state.discardPile;
  let nextJokers = state.jokers;
  let handLevels = state.handLevels;
  let catalysts = state.catalysts;

  if (choices.length === 0) {
    // The pack is closed unused.
  } else if (choices.every((choice) => choice.kind === "pattern")) {
    for (const { handType } of choices) handLevels = { ...handLevels, [handType]: handLevels[handType] + 1 };
  } else if (choices.every((choice) => choice.kind === "catalyst")) {
    catalysts = withCatalysts(state, choices.map(({ catalystId }) => catalystId));
  } else if (choices.every((choice) => choice.kind === "card")) {
    const cards = choices.map((choice) => choice.card);
    const existingIds = new Set(deck.map((card) => card.id));
    if (cards.some((card) => existingIds.has(card.id))) {
      throw new GameRuleError("DUPLICATE_CARD_ID", "이미 런 덱에 있는 카드입니다.");
    }
    nextDeck = [...deck, ...cards];
    nextJokers = grow(state.jokers, "cell-vat", cards.length);
  } else if (choices.every((choice) => choice.kind === "modifier")) {
    if (state.jokers.length + choices.length > rulesOf(state).coreSlots) {
      throw new GameRuleError("JOKER_SLOTS_FULL", "코어 슬롯이 부족합니다.");
    }
    const newJokers: JokerInstance[] = choices.map((choice, index) => ({
      instanceId: `joker-${state.runId}-${state.actionLog.length + 1}-pack-${index}-${choice.jokerId}`,
      jokerId: choice.jokerId,
      acquiredRound: state.roundNumber,
      ...(choice.jokerId === "combo-compiler" ? { counter: 0 } : {}),
    }));
    nextJokers = [...state.jokers, ...newJokers];
  } else if (choices.every((choice) => choice.kind === "upgrade")) {
    if (!targetCardId) {
      throw new GameRuleError("UPGRADE_TARGET_REQUIRED", "강화할 덱 카드를 선택해야 합니다.");
    }
    const target = deckCardOrThrow(state, targetCardId);
    if (target.enhancement) {
      throw new GameRuleError("CARD_ALREADY_ENHANCED", "이미 개조 효과가 있는 카드입니다.");
    }
    const change = updateCardEverywhere(state, targetCardId, (card) => ({
      ...card,
      enhancement: choices[0].enhancement,
      rarity: choices[0].rarity,
    }));
    nextDeck = change.deck ?? deck;
    nextHand = change.hand;
    nextDrawPile = change.drawPile;
    nextDiscardPile = change.discardPile;
  } else {
    throw new GameRuleError("MIXED_PACK_CONTENT", "팩 선택지 종류가 올바르지 않습니다.");
  }

  return addAction(
    {
      ...state,
      deck: nextDeck,
      hand: nextHand,
      drawPile: nextDrawPile,
      discardPile: nextDiscardPile,
      jokers: nextJokers,
      handLevels,
      catalysts,
      packOpening: null,
    },
    "take-pack-choices",
    {
      choiceIds: [...choiceIds],
      packKind: opening.packKind,
      ...(targetCardId ? { targetCardId } : {}),
    },
  );
}

/** Backward-compatible one-card helper used by old saved UI clients. */
export function choosePackCard(state: RunState, cardId: string): RunState {
  const opening = state.packOpening;
  if (!opening) {
    throw new GameRuleError("PACK_NOT_OPEN", "선택할 카드 팩이 없습니다.");
  }
  const choice = opening.choices.find(
    (candidate) => candidate.id === cardId || ("kind" in candidate && candidate.kind === "card" && candidate.card.id === cardId),
  );
  if (!choice) {
    throw new GameRuleError("PACK_CARD_NOT_FOUND", "팩에서 선택한 카드를 찾을 수 없습니다.");
  }
  return takePackChoices(state, [choice.id]);
}

export function buyShopOffer(
  state: RunState,
  offerId: string,
  targetCardId?: string,
): RunState {
  const offer = findOffer(state, offerId);
  switch (offer.kind) {
    case "joker":
      return buyJoker(state, offerId);
    case "catalyst":
      return buyCatalyst(state, offerId);
    case "hand-upgrade":
      return buyHandUpgrade(state, offerId);
    case "deck-work":
      if (!targetCardId) {
        throw new GameRuleError("DECK_TARGET_REQUIRED", "개조할 덱 카드를 선택해야 합니다.");
      }
      return buyDeckWork(state, offerId, targetCardId);
    case "card-pack":
      return buyCardPack(state, offerId);
    case "voucher":
      return buyVoucher(state, offerId);
  }
}

/** Half the list price, but never more than the core cost. */
export function sellValue({ jokerId, paid = Infinity }: JokerInstance): number {
  return Math.min(paid, Math.max(1, Math.floor(JOKER_CATALOG[jokerId].price / 2)));
}

function assertRunGoesOn(state: RunState): void {
  if (state.phase === "won" || state.phase === "lost") {
    throw new GameRuleError("RUN_OVER", "끝난 런에서는 판매할 수 없습니다.");
  }
}

export function sellJoker(state: RunState, instanceId: string): RunState {
  assertRunGoesOn(state);
  const joker = state.jokers.find(
    (candidate) => candidate.instanceId === instanceId,
  );
  if (!joker) {
    throw new GameRuleError("JOKER_NOT_FOUND", "판매할 코어를 찾을 수 없습니다.");
  }

  const refund = sellValue(joker);
  return addAction(
    {
      ...state,
      coins: state.coins + refund,
      jokers: state.jokers
        .filter((candidate) => candidate.instanceId !== instanceId)
        .map((other) => (other.jokerId === "scrap-shark" ? { ...other, counter: Math.min(SCRAP_MAX, (other.counter ?? 0) + 1) } : other)),
    },
    "sell-joker",
    { instanceId, jokerId: joker.jokerId, refund },
  );
}

/** Moves a core that many places to the left (below zero) or right, past the ones between; the mirror cog cares who stands where. */
export function moveCore(state: RunState, instanceId: string, step: number): RunState {
  assertRunGoesOn(state);
  const from = state.jokers.findIndex((core) => core.instanceId === instanceId);
  const to = from + step;
  if (from < 0 || to === from || !state.jokers[to]) {
    throw new GameRuleError("JOKER_NOT_FOUND", "코어를 그쪽으로 옮길 수 없습니다.");
  }
  const jokers = [...state.jokers];
  jokers.splice(to, 0, ...jokers.splice(from, 1));
  return addAction({ ...state, jokers }, "move-core", { instanceId, step });
}

export const catalystSellValue = (catalystId: CatalystId): number => Math.floor(catalystPrice(catalystId) / 2);

export function sellCatalyst(state: RunState, catalystId: CatalystId): RunState {
  assertRunGoesOn(state);
  if (!state.catalysts.includes(catalystId)) {
    throw new GameRuleError("CATALYST_NOT_FOUND", "판매할 촉매를 찾을 수 없습니다.");
  }
  const refund = catalystSellValue(catalystId);
  return addAction(
    {
      ...state,
      coins: state.coins + refund,
      catalysts: state.catalysts.filter((id) => id !== catalystId),
    },
    "sell-catalyst",
    { catalystId, refund },
  );
}

export function rerollShop(state: RunState): RunState {
  ensurePhase(state, "shop");
  if (state.packOpening) {
    throw new GameRuleError(
      "PACK_CHOICE_REQUIRED",
      "열린 카드 팩에서 먼저 카드 1장을 선택해야 합니다.",
    );
  }
  if (!state.shop) {
    throw new GameRuleError("SHOP_NOT_FOUND", "상점 정보가 없습니다.");
  }
  if (state.coins < state.shop.rerollCost) {
    throw new GameRuleError("NOT_ENOUGH_COINS", "재보급할 코인이 부족합니다.");
  }

  const cost = state.shop.rerollCost;
  const rerolls = state.shop.rerolls + 1;
  const paidState = { ...state, coins: state.coins - cost };
  const generated = generateShop(paidState, rerolls, state.shop.priceFactor ?? 1);
  return addAction(
    {
      ...paidState,
      rngState: generated.rngState,
      shop: generated.shop,
    },
    "reroll-shop",
    { cost, rerolls },
  );
}

export function setHotSwapColor(
  state: RunState,
  color: CardColor,
  instanceId?: string,
): RunState {
  ensurePhase(state, "playing");
  if (!CARD_COLORS.includes(color)) {
    throw new GameRuleError("INVALID_COLOR", "유효하지 않은 색입니다.");
  }

  const target = state.jokers.find(
    (joker) =>
      joker.jokerId === "hot-swap" &&
      (instanceId === undefined || joker.instanceId === instanceId),
  );
  if (!target) {
    throw new GameRuleError("HOT_SWAP_NOT_FOUND", "원소 카멜레온 코어가 없습니다.");
  }

  return addAction(
    {
      ...state,
      jokers: state.jokers.map((joker) =>
        joker.instanceId === target.instanceId
          ? { ...joker, selectedColor: color }
          : joker,
      ),
    },
    "set-hot-swap",
    { instanceId: target.instanceId, color },
  );
}

function assertShopCanClose(state: RunState): void {
  ensurePhase(state, "shop");
  if (state.packOpening) {
    throw new GameRuleError(
      "PACK_CHOICE_REQUIRED",
      "열린 카드 팩에서 먼저 카드 1장을 선택해야 합니다.",
    );
  }
}

function advanceRoute(state: RunState): RunState {
  const { round, newStage } = roundAfter(state.round);
  const ante = state.ante + Number(newStage);
  const { hands, discards } = rulesOf(state);
  const roundNumber = state.roundNumber + 1;
  return {
    ...state,
    ...guidedArrivals({ ...state, roundNumber }),
    phase: "select",
    ante,
    round,
    roundNumber,
    score: 0,
    target: targetFor(state, ante, round),
    handsLeft: hands,
    discardsLeft: discards,
    roundIncome: 0,
    handHistory: [],
    ...CLEAR_TABLE,
    shop: null,
    packOpening: null,
    pendingReward: null,
  };
}

function dealRound(state: RunState): RunState {
  const { ante, round, roundNumber } = state;
  const deck = persistentDeck(state);
  const rules = rulesOf(state);
  const shuffled = shuffle(deck, state.rngState);
  const draw = drawCards(
    guidedOrder(state, shuffled.values),
    [],
    rules.handSize,
    shuffled.nextState,
  );
  const defaultHotSwapColor = CARD_COLORS[(roundNumber - 1) % CARD_COLORS.length];
  const bossDebuff = activeBoss(state);
  const tags = state.tags ?? [];
  const extraHands = tags.filter((tag) => tag === "extra-hand").length;
  const extraDiscards = tags.filter((tag) => tag === "extra-discard").length * 2;

  const dealt: RunState = {
    ...state,
    rngState: draw.rngState,
    phase: "playing",
    hand: draw.drawn,
    drawPile: draw.drawPile,
    discardPile: draw.discardPile,
    deck,
    score: 0,
    target: targetFor(state, ante, round),
    handsLeft: Math.max(1, rules.hands + (bossDebuff?.handDelta ?? 0) + extraHands),
    discardsLeft: Math.max(
      1,
      rules.discards + (bossDebuff?.discardDelta ?? 0) + extraDiscards + countTrophies(state, "freeze-warden"),
    ),
    tags: tags.filter((tag) => tag !== "extra-hand" && tag !== "extra-discard"),
    jokers: state.jokers.map((joker) => ({
      ...joker,
      ...(joker.jokerId === "combo-compiler" ? { counter: 0 } : {}),
      ...(joker.jokerId === "hot-swap"
        ? { selectedColor: defaultHotSwapColor }
        : {}),
    })),
    // catalyst cards recharge every single round so players can actively weave them into every fight!
    stats: {
      ...state.stats,
      roundBossScoreLost: 0,
    },
  };
  return holds(state, "medicine-rack") ? giveCatalysts(dealt, 1) : dealt;
}

/** Closes the shop and opens the route screen for the upcoming round. */
export function leaveShop(state: RunState): RunState {
  assertShopCanClose(state);
  const next = advanceRoute(state);
  return addAction(next, "leave-shop", {
    ante: next.ante,
    round: next.round,
    roundNumber: next.roundNumber,
  });
}

/** Deals the round currently shown as next on the route screen. */
export function startRound(state: RunState): RunState {
  ensurePhase(state, "select");
  return addAction(dealRound(state), "start-round", {
    ante: state.ante,
    round: state.round,
    roundNumber: state.roundNumber,
  });
}

function mostPlayedHand(state: RunState): HandType {
  const counts = state.stats.handTypeCounts ?? {};
  return HAND_TYPES.reduce<HandType>(
    (best, type) => ((counts[type] ?? 0) > (counts[best] ?? 0) ? type : best),
    "pair",
  );
}

/** Applies instant rewards and stores the ones that wait for a trigger. */
function grantSkipTag(state: RunState, tag: SkipTagId): RunState {
  switch (tag) {
    case "cash-drop":
      return { ...state, coins: state.coins + CASH_DROP_COINS };
    case "overload": {
      const handType = mostPlayedHand(state);
      return {
        ...state,
        handLevels: { ...state.handLevels, [handType]: state.handLevels[handType] + 2 },
      };
    }
    case "black-market":
      return giveCore(state, "skip") ?? { ...state, coins: state.coins + BLACK_MARKET_FALLBACK_COINS };
    case "deck-surge": {
      const kinds: readonly CardEnhancement[] = ["charged", "amplified", "minted"];
      const deck = persistentDeck(state);
      const picked = shuffle(deck.filter((card) => !card.enhancement), state.rngState);
      const upgrades = new Map(
        picked.values.slice(0, kinds.length).map((card, index) => [card.id, kinds[index]]),
      );
      return {
        ...state,
        rngState: picked.nextState,
        deck: deck.map((card) => {
          const enhancement = upgrades.get(card.id);
          return enhancement ? { ...card, enhancement } : card;
        }),
      };
    }
    case "extra-hand":
    case "extra-discard":
    case "half-price":
    case "boss-bounty":
      return { ...state, tags: [...(state.tags ?? []), tag] };
  }
}

/** Gives up a non-boss round, its payout, and its shop in exchange for a tag. */
export function skipRound(state: RunState): RunState {
  ensurePhase(state, "select");
  const tag = skipTagForRound(state.ante, state.round, state.seed);
  if (!tag) {
    throw new GameRuleError("BOSS_NOT_SKIPPABLE", "보스전은 건너뛸 수 없습니다.");
  }
  const rewarded = grantSkipTag(state, tag);
  return addAction(
    advanceRoute({
      ...rewarded,
      stats: {
        ...rewarded.stats,
        roundsSkipped: (rewarded.stats.roundsSkipped ?? 0) + 1,
      },
    }),
    "skip-round",
    { ante: state.ante, round: state.round, tag },
  );
}

/** Leaves the shop and deals immediately, for simulations and old clients. */
export function nextRound(state: RunState): RunState {
  assertShopCanClose(state);
  const next = dealRound(advanceRoute(state));
  return addAction(next, "next-round", {
    ante: next.ante,
    round: next.round,
    roundNumber: next.roundNumber,
  });
}
