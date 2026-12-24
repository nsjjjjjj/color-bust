import { activeBoss, bossHandFactor, isMutedBy } from "./bosses";
import { HAND_RULES } from "./constants";
import { rulesOf } from "./vouchers";
import { CARD_ENHANCEMENT_CONFIG } from "./garage-config";
import { evaluateHand } from "./hands";
import { applyJokers } from "./jokers";
import { reactionEffects, reactionsFor, residuesAfter } from "./reactions";
import { trophyEffects } from "./trophies";
import type {
  AppliedEffect,
  CardColor,
  GameCard,
  JokerInstance,
  PlayHandOptions,
  Residue,
  RunState,
  ScoreBreakdown,
} from "./types";
import { GameRuleError } from "./types";
import { applyCommunityUno, pickOptimalMayhemColor } from "./uno";

export interface CalculatedHandScore {
  readonly breakdown: ScoreBreakdown;
  readonly updatedJokers: readonly JokerInstance[];
  readonly usedUnoCardId?: string;
  readonly residues: readonly Residue[];
}

const sumChips = (effects: readonly AppliedEffect[]) => effects.reduce((sum, effect) => sum + (effect.chips ?? 0), 0);
const sumHype = (effects: readonly AppliedEffect[]) => effects.reduce((sum, effect) => sum + (effect.multiplier ?? 0), 0);
const boostOf = (effects: readonly AppliedEffect[]) => effects.reduce((factor, effect) => factor * (effect.xMultiplier ?? 1), 1);

function findUnoCard(state: RunState, cardId: string) {
  const card = state.communityUno.find((candidate) => candidate.id === cardId);
  if (!card) {
    throw new GameRuleError(
      "UNO_NOT_OWNED",
      "보유하고 있지 않은 촉매 카드입니다.",
    );
  }
  return card;
}

export function calculateHandScore(
  state: RunState,
  selectedCards: readonly GameCard[],
  options: PlayHandOptions = {},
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

  const sharedJokerContext = {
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
  };

  const jokerResult = applyJokers({
    ...sharedJokerContext,
    isMuted,
  });

  let cardChipBonus = 0;
  let cardMultiplierBonus = 0;
  let cardCoinGain = 0;
  const appliedCardEffects = scoringCards.flatMap((card) => {
    if (!card.enhancement) return [];
    if (isMuted(card)) return [];
    const enhancement = CARD_ENHANCEMENT_CONFIG[card.enhancement];
    cardChipBonus += enhancement.power ?? 0;
    cardMultiplierBonus += enhancement.hype ?? 0;
    cardCoinGain += enhancement.coins ?? 0;
    return [{
      sourceId: `enhancement-${card.enhancement}`,
      sourceName: enhancement.name,
      description: enhancement.description,
      ...(enhancement.power ? { chips: enhancement.power } : {}),
      ...(enhancement.hype ? { multiplier: enhancement.hype } : {}),
      ...(enhancement.coins ? { coins: enhancement.coins } : {}),
      sourceCardId: card.id,
      sourceKind: "card" as const,
    }];
  });

  const reactionInput = { playedCards: selectedCards, scoringIds, residues: state.residues };
  const canReact = !bossDebuff?.blocksReactions;
  const appliedReactions = canReact
    ? reactionEffects(reactionsFor({ ...reactionInput, isMuted }), state.ante, deck.reactionPower)
    : [];
  const trophyContext = {
    scoringCards,
    cardCount: selectedCards.length,
    handType: evaluated.type,
    handHistory: state.handHistory,
    handsLeft: state.handsLeft,
  };
  const appliedTrophies = trophyEffects(state.trophies ?? [], { ...trophyContext, reacted: appliedReactions.length > 0 });
  const extraChips = sumChips(appliedReactions) + sumChips(appliedTrophies);
  const extraHype = sumHype(appliedTrophies);
  const extraBoost = boostOf(appliedReactions) * boostOf(appliedTrophies);

  const bossFactor = bossHandFactor(bossDebuff, evaluated.type, state.handHistory, selectedCards.length);
  const chipsBeforeUno =
    baseChips + jokerResult.numericChips + cardChipBonus + jokerResult.jokerChipBonus + extraChips;
  const multiplierBeforeUno =
    baseMultiplier + cardMultiplierBonus + jokerResult.multiplierBonus + extraHype;
  const effectiveXMultiplier = jokerResult.xMultiplier * extraBoost * deck.scoreFactor * bossFactor;
  const scoreBeforeUno = Math.max(
    1,
    Math.floor(chipsBeforeUno * multiplierBeforeUno * effectiveXMultiplier),
  );

  // Compute exact score lost due to the active Boss Blind debuff (if any).
  let bossScoreLost = 0;
  if (bossDebuff) {
    const unmutedJokerResult = applyJokers(sharedJokerContext);
    let unmutedCardChipBonus = 0;
    let unmutedCardMultiplierBonus = 0;
    for (const card of scoringCards) {
      if (!card.enhancement) continue;
      const enhancement = CARD_ENHANCEMENT_CONFIG[card.enhancement];
      unmutedCardChipBonus += enhancement.power ?? 0;
      unmutedCardMultiplierBonus += enhancement.hype ?? 0;
    }
    const unmutedReactions = reactionEffects(reactionsFor(reactionInput), state.ante, deck.reactionPower);
    const unmutedTrophies = trophyEffects(state.trophies ?? [], { ...trophyContext, reacted: unmutedReactions.length > 0 });
    const unmitigatedChips =
      baseChips +
      unmutedJokerResult.numericChips +
      unmutedCardChipBonus +
      unmutedJokerResult.jokerChipBonus +
      sumChips(unmutedReactions) +
      sumChips(unmutedTrophies);
    const unmitigatedMult =
      rawBaseMultiplier + unmutedCardMultiplierBonus + unmutedJokerResult.multiplierBonus + extraHype;
    const unmitigatedScore = Math.max(
      1,
      Math.floor(unmitigatedChips * unmitigatedMult * unmutedJokerResult.xMultiplier * deck.scoreFactor * boostOf(unmutedReactions) * boostOf(unmutedTrophies)),
    );
    bossScoreLost = Math.max(0, unmitigatedScore - scoreBeforeUno);
  }

  let uno;
  let total = scoreBeforeUno;
  let usedUnoCardId: string | undefined;

  if (options.unoCardId) {
    if (state.unoUsedThisAnte) {
      throw new GameRuleError(
        "UNO_ALREADY_USED",
        "촉매 카드는 라운드마다 한 번만 사용할 수 있습니다.",
      );
    }

    const card = findUnoCard(state, options.unoCardId);
    const resolvedColor =
      (options.calledColor as CardColor | undefined) ??
      pickOptimalMayhemColor(scoringCards);
    uno = applyCommunityUno({
      card,
      calledColor: resolvedColor,
      scoringCards,
      chipsBeforeUno,
      multiplierBeforeUno,
      jokerXMultiplier: effectiveXMultiplier,
      scoreBeforeUno,
      handsLeftBeforePlay: state.handsLeft,
    });
    total = Math.max(1, uno.scoreAfterUno);
    usedUnoCardId = card.id;
  } else if (options.calledColor) {
    throw new GameRuleError(
      "UNO_CARD_REQUIRED",
      "호출 색을 사용하려면 촉매 카드도 선택해야 합니다.",
    );
  }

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
    recipe.push(`강화 카드 ×${appliedCardEffects.length}`);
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
  if (uno) {
    recipe.push(uno.cardName);
  }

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
      chipsBeforeUno,
      multiplierBeforeUno,
      scoreBeforeUno,
      uno,
      total,
      coinGain: jokerResult.coinGain + cardCoinGain,
      roundReward: 0,
      appliedJokers: jokerResult.appliedEffects,
      appliedCardEffects,
      ...(appliedReactions.length ? { appliedReactions } : {}),
      ...(appliedTrophies.length ? { appliedTrophies } : {}),
      ...(bossScoreLost > 0 ? { bossScoreLost } : {}),
      comboRecipe: recipe,
    },
    updatedJokers: jokerResult.updatedJokers,
    residues: canReact ? residuesAfter({ ...reactionInput, isMuted }) : [],
    usedUnoCardId,
  };
}
