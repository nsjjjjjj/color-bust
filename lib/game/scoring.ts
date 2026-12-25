import { activeBoss, bossHandFactor, isMutedBy, type MuteTest } from "./bosses";
import { HAND_RULES } from "./constants";
import { CATALYSTS, HAND_OVERFLOW, boostEffects } from "./catalysts";
import { burnEffects, heldEffects } from "./coatings";
import { rulesOf } from "./vouchers";
import { luckOf } from "./luck";
import { evaluateHand } from "./hands";
import { applyJokers, heldTimes } from "./jokers";
import { aftermathOf, chainLength, reactionEffects, reactionsFor, residuesAfter, type ReactionTuning } from "./reactions";
import { trophyEffects } from "./trophies";
import type {
  AppliedEffect,
  CardColor,
  GameCard,
  JokerId,
  JokerInstance,
  ReactionId,
  Residue,
  RunState,
  ScoreBreakdown,
} from "./types";

export interface CalculatedHandScore {
  readonly breakdown: ScoreBreakdown;
  readonly updatedJokers: readonly JokerInstance[];
  readonly residues: readonly Residue[];
  readonly seenReactions: readonly ReactionId[];
  readonly acidSpent: boolean;
}

const sumOf = (effects: readonly AppliedEffect[], key: "chips" | "multiplier" | "coins") =>
  effects.reduce((sum, effect) => sum + (effect[key] ?? 0), 0);

/** How this run's cores and waiting catalysts lengthen its next chain. */
export function reactionTuning({ jokers, charged = [] }: Pick<RunState, "jokers" | "charged">): ReactionTuning {
  return {
    ...(jokers.some(({ jokerId }) => jokerId === "storm-eel") ? { boltLinks: 5 } : {}),
    extraLinks: charged.reduce((links, id) => links + (CATALYSTS[id].boost?.links ?? 0), 0),
  };
}

export function calculateHandScore(
  state: RunState,
  selectedCards: readonly GameCard[],
  slots?: readonly number[],
): CalculatedHandScore {
  const allowShortcut = state.jokers.some((joker) => joker.jokerId === "shortcut-bridge");
  const mergeColorPairs = state.jokers.some((joker) => joker.jokerId === "chromatic-lens");
  const evaluated = evaluateHand(selectedCards, { allowShortcut, mergeColorPairs });
  const scoringIds = new Set(evaluated.scoringCardIds);
  const scoringCards = selectedCards.filter((card) => scoringIds.has(card.id));
  const selectedIdSet = new Set(selectedCards.map((card) => card.id));
  const remainingHand = state.hand.filter((card) => !selectedIdSet.has(card.id));
  const fullDeck = state.deck?.length
    ? state.deck
    : [...state.hand, ...state.drawPile, ...state.discardPile];
  const bossDebuff = activeBoss(state);
  const deck = rulesOf(state);
  const isMuted = (card: Pick<GameCard, "color" | "rank">) => isMutedBy(bossDebuff, card);
  const mutedCardIds = scoringCards.filter(isMuted).map(({ id }) => id);
  const handRule = HAND_RULES[evaluated.type];
  const handLevel = state.handLevels[evaluated.type];
  const baseChips =
    handRule.baseChips + handRule.chipsPerLevel * Math.max(0, handLevel - 1);
  const rawBaseMultiplier =
    handRule.baseMultiplier +
    handRule.multiplierPerLevel * Math.max(0, handLevel - 1);
  const baseMultiplier = bossDebuff?.halveBaseHype
    ? Math.max(1, Math.ceil(rawBaseMultiplier / 2))
    : rawBaseMultiplier;

  const { handSize } = rulesOf(state);
  const has = (id: JokerId) => state.jokers.some((joker) => joker.jokerId === id);
  const tuning = reactionTuning(state);
  const residues = state.residues ?? [];
  const appliedCatalysts = boostEffects(state.charged, state.ante);
  const luck = luckOf(state);
  const appliedTable: readonly AppliedEffect[] = state.poison
    ? [{ sourceId: "poison", sourceName: "맹독", description: "이번 라운드에 쌓인 독", chips: state.poison, sourceKind: "table" }]
    : [];

  /** The whole hand, with the boss silencing cards or as it would have been without it. */
  const score = (muted?: MuteTest, reacts = true) => {
    const reactionInput = { playedCards: selectedCards, slots, scoringIds, residues, isMuted: muted };
    const triggered = reacts ? reactionsFor(reactionInput) : [];
    const chain = reacts ? chainLength(triggered, tuning) : 0;
    const kinds = triggered.map(({ reaction }) => reaction.id);
    const seenReactions = [...new Set([...(state.seenReactions ?? []), ...kinds])];
    const extraBurns = new Map<string, number>();
    const burnAgain = (id: string) => extraBurns.set(id, (extraBurns.get(id) ?? 0) + 1);
    for (const { reaction, cardId } of triggered) if (reaction.id === "overcharge") burnAgain(cardId);
    for (const { id, coating } of scoringCards) if (coating === "rekindle") burnAgain(id);
    const jokers = applyJokers({
      extraBurns,
      poison: state.poison,
      luck,
      jokers: state.jokers,
      selectedCards,
      scoringCards,
      evaluatedHand: evaluated,
      handHistory: state.handHistory,
      handsLeftBeforePlay: state.handsLeft,
      discardsLeft: state.discardsLeft,
      remainingHand,
      coins: state.coins,
      deck: fullDeck,
      handTypeCounts: state.stats.handTypeCounts,
      cardsDiscarded: state.stats.cardsDiscarded,
      roundsCleared: state.stats.roundsCleared,
      catalystsUsed: state.stats.catalystsUsed,
      isMuted: muted,
      reactions: {
        kinds,
        cardIds: triggered.map(({ cardId }) => cardId),
        chain,
        onResidue: triggered.filter(({ slot }) => slot !== undefined).length,
        settled: residues.filter(({ settled }) => settled).length,
        seenKinds: seenReactions.length,
      },
    });
    const audible = (cards: readonly GameCard[]) => cards.filter((card) => !muted?.(card));
    const cardEffects = [...burnEffects(audible(scoringCards), luck), ...Array.from({ length: heldTimes(state.jokers) }, () => heldEffects(audible(remainingHand))).flat()];
    const reactionList = reacts ? reactionEffects(triggered, selectedCards, state.ante, deck.reactionPower, tuning, luck) : [];
    const trophies = trophyEffects(state.trophies ?? [], {
      scoringCards,
      handType: evaluated.type,
      handHistory: state.handHistory,
      handsLeft: state.handsLeft,
      reacted: triggered.length > 0,
    });
    const extras = [...cardEffects, ...reactionList, ...trophies, ...appliedCatalysts, ...appliedTable];
    return {
      reactionInput, triggered, seenReactions, jokers, cardEffects, reactionList, trophies,
      chips: baseChips + jokers.numericChips + jokers.jokerChipBonus + sumOf(extras, "chips"),
      heat: jokers.multiplierBonus + sumOf(extras, "multiplier"),
      boost: jokers.xMultiplier * extras.reduce((factor, effect) => factor * (effect.xMultiplier ?? 1), 1) * deck.scoreFactor,
      coins: jokers.coinGain + sumOf(extras, "coins"),
    };
  };

  const canReact = !bossDebuff?.blocksReactions;
  const played = score(isMuted, canReact);
  const { jokers: jokerResult, cardEffects: appliedCardEffects, reactionList: appliedReactions, trophies: appliedTrophies, chips } = played;
  const multiplier = baseMultiplier + played.heat;
  const effectiveXMultiplier = played.boost * bossHandFactor(bossDebuff, evaluated.type, state.handHistory, scoringCards.length);
  const total = Math.max(1, Math.floor(chips * multiplier * effectiveXMultiplier));

  // Compute exact score lost due to the active Boss Blind debuff (if any).
  let bossScoreLost = 0;
  if (bossDebuff) {
    const free = score();
    bossScoreLost = Math.max(0, Math.floor(free.chips * (rawBaseMultiplier + free.heat) * free.boost) - total);
  }

  const residuesLeft = canReact ? residuesAfter(played.reactionInput, played.triggered) : [];
  const aftermath = aftermathOf(played.triggered, residuesLeft, residues, {
    stage: state.ante,
    power: deck.reactionPower,
    acidSpent: state.acidSpent ?? false,
    freeAcid: has("acid-snail"),
    poisonFactor: has("plague-rat") ? 3 : 1,
    extraDraws: has("kettle-genie") ? 1 : 0,
    drawRoom: handSize + HAND_OVERFLOW - Math.max(handSize, remainingHand.length),
  });

  // Build concise combo recipe explaining WHY the score popped.
  const colorLabelMap: Readonly<Record<CardColor, string>> = {
    red: "빨강 카드",
    blue: "파랑 카드",
    green: "초록 카드",
    yellow: "노랑 카드",
  };
  const colorCounts = new Map<CardColor, number>();
  for (const card of scoringCards) {
    colorCounts.set(card.color, (colorCounts.get(card.color) ?? 0) + 1);
  }
  const topColorEntry = [...colorCounts.entries()].sort((a, b) => b[1] - a[1])[0];
  const recipe: string[] = [];
  if (topColorEntry && topColorEntry[1] >= 2 && colorCounts.size <= 2) {
    recipe.push(`${colorLabelMap[topColorEntry[0]]}(${handRule.name})`);
  } else {
    recipe.push(handRule.name);
  }
  if (appliedCardEffects.length > 0) {
    recipe.push(`강화·코팅 ×${appliedCardEffects.length}`);
  }
  const seenModNames = new Set<string>();
  for (const effect of jokerResult.appliedEffects) {
    if (seenModNames.has(effect.sourceName)) continue;
    seenModNames.add(effect.sourceName);
    recipe.push(effect.sourceName);
    if (seenModNames.size >= 3) break;
  }
  // A chain is named once instead of listing every link.
  const chainBurst = appliedReactions.find(({ sourceId }) => sourceId === "chain-burst");
  for (const { sourceName } of chainBurst ? [chainBurst] : appliedReactions) recipe.push(sourceName);
  for (const { sourceName } of appliedCatalysts) recipe.push(sourceName);

  return {
    breakdown: {
      handType: evaluated.type,
      handName: handRule.name,
      handLevel,
      selectedCardIds: evaluated.selectedCardIds,
      scoringCardIds: evaluated.scoringCardIds,
      ...(mutedCardIds.length ? { mutedCardIds } : {}),
      baseChips,
      numericChips: jokerResult.numericChips,
      jokerChipBonus: jokerResult.jokerChipBonus,
      baseMultiplier,
      jokerMultiplierBonus: jokerResult.multiplierBonus,
      jokerXMultiplier: effectiveXMultiplier,
      chips,
      multiplier,
      total,
      coinGain: played.coins,
      roundReward: 0,
      appliedJokers: jokerResult.appliedEffects,
      appliedCardEffects,
      ...(appliedReactions.length ? { appliedReactions } : {}),
      ...(appliedTrophies.length ? { appliedTrophies } : {}),
      ...(appliedCatalysts.length ? { appliedCatalysts } : {}),
      ...(appliedTable.length ? { appliedTable } : {}),
      aftermath,
      ...(bossScoreLost > 0 ? { bossScoreLost } : {}),
      comboRecipe: recipe,
    },
    updatedJokers: jokerResult.updatedJokers,
    residues: residuesLeft,
    seenReactions: played.seenReactions,
    acidSpent: state.acidSpent || played.triggered.some(({ reaction }) => reaction.id === "acid-current"),
  };
}
