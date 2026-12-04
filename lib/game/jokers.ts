import { JOKER_CATALOG, rankChipValue } from "./constants";
import { isFlushType, isStraightType } from "./hands";
import type {
  AppliedEffect,
  EvaluatedHand,
  GameCard,
  HandType,
  JokerInstance,
} from "./types";

export interface ApplyJokersInput {
  readonly jokers: readonly JokerInstance[];
  readonly selectedCards: readonly GameCard[];
  readonly scoringCards: readonly GameCard[];
  readonly evaluatedHand: EvaluatedHand;
  readonly handHistory: readonly HandType[];
  readonly handsLeftBeforePlay: number;
  readonly discardsLeft: number;
  readonly mutedColor?: GameCard["color"];
  readonly remainingHand?: readonly GameCard[];
  readonly coins?: number;
  readonly deck?: readonly GameCard[];
  readonly handTypeCounts?: Readonly<Partial<Record<HandType, number>>>;
  readonly cardsDiscarded?: number;
  readonly roundsCleared?: number;
}

export interface JokerScoreResult {
  readonly numericChips: number;
  readonly jokerChipBonus: number;
  readonly multiplierBonus: number;
  readonly xMultiplier: number;
  readonly coinGain: number;
  readonly appliedEffects: readonly AppliedEffect[];
  readonly updatedJokers: readonly JokerInstance[];
}

function applied(
  joker: JokerInstance,
  description: string,
  values: Partial<
    Pick<AppliedEffect, "chips" | "multiplier" | "xMultiplier" | "coins">
  >,
  sourceCardId?: string,
): AppliedEffect {
  return {
    sourceId: joker.jokerId,
    sourceName: JOKER_CATALOG[joker.jokerId].name,
    description,
    sourceKind: "mod",
    ...(sourceCardId ? { sourceCardId } : {}),
    ...values,
  };
}

function sumNumericChips(cards: readonly GameCard[], mutedColor?: GameCard["color"]): number {
  return cards.reduce(
    (total, card) => total + (mutedColor && card.color === mutedColor ? 0 : rankChipValue(card.rank)),
    0,
  );
}

export function applyJokers(input: ApplyJokersInput): JokerScoreResult {
  const splashActive = input.jokers.some(
    (joker) => joker.jokerId === "splash-mode",
  );
  const numericCards = splashActive ? input.selectedCards : input.scoringCards;
  const normalNumericChips = sumNumericChips(input.scoringCards, input.mutedColor);
  const numericChips = sumNumericChips(numericCards, input.mutedColor);
  const appliedEffects: AppliedEffect[] = [];

  if (splashActive && numericChips > normalNumericChips) {
    const joker = input.jokers.find(
      (candidate) => candidate.jokerId === "splash-mode",
    )!;
    const scoringIds = new Set(input.scoringCards.map((card) => card.id));
    for (const card of input.selectedCards) {
      if (scoringIds.has(card.id)) continue;
      if (input.mutedColor && card.color === input.mutedColor) continue;
      const chips = rankChipValue(card.rank);
      appliedEffects.push(
        applied(joker, "비득점 제출 카드도 숫자 POWER 계산", { chips }, card.id),
      );
    }
  }

  const scoringColors = new Set(input.scoringCards.map((card) => card.color));
  const scoringRankCounts = new Map<number, number>();
  for (const card of input.scoringCards) {
    scoringRankCounts.set(card.rank, (scoringRankCounts.get(card.rank) ?? 0) + 1);
  }

  const previousHand = input.handHistory[input.handHistory.length - 1];
  let jokerChipBonus = 0;
  let multiplierBonus = 0;
  let xMultiplier = 1;
  let coinGain = 0;

  const updatedJokers = input.jokers.map((joker): JokerInstance => {
    switch (joker.jokerId) {
      case "zero-day":
        {
          const zero = input.scoringCards.find((card) => card.rank === 0);
          if (!zero) break;
          multiplierBonus += 5;
          appliedEffects.push(applied(joker, "0 신호 증폭", { multiplier: 5 }, zero.id));
        }
        break;
      case "redline": {
        for (const card of input.scoringCards.filter(({ color }) => color === "red")) {
          jokerChipBonus += 12;
          appliedEffects.push(applied(joker, "빨강 채널 과부하", { chips: 12 }, card.id));
        }
        break;
      }
      case "blue-buffer":
        {
          const blueCards = input.scoringCards.filter((card) => card.color === "blue");
          if (blueCards.length < 2) break;
          jokerChipBonus += 45;
          appliedEffects.push(
            applied(joker, "파랑 버퍼 2장 연결", { chips: 45 }, blueCards[1].id),
          );
        }
        break;
      case "green-loop":
        {
          const duplicate = input.scoringCards.find(
            (card) => (scoringRankCounts.get(card.rank) ?? 0) >= 2,
          );
          if (!duplicate) break;
          jokerChipBonus += 40;
          appliedEffects.push(
            applied(joker, "동일 숫자 루프", { chips: 40 }, duplicate.id),
          );
        }
        break;
      case "yellow-ticket":
        {
          const yellow = input.scoringCards.find((card) => card.color === "yellow");
          if (input.handHistory.length !== 0 || !yellow) break;
          coinGain += 3;
          appliedEffects.push(
            applied(joker, "첫 핸드 노랑 티켓", { coins: 3 }, yellow.id),
          );
        }
        break;
      case "odd-signal": {
        for (const card of input.scoringCards.filter(({ rank }) => rank % 2 === 1)) {
          jokerChipBonus += 12;
          appliedEffects.push(applied(joker, "홀수 신호", { chips: 12 }, card.id));
        }
        break;
      }
      case "even-signal": {
        for (const card of input.scoringCards.filter(({ rank }) => rank % 2 === 0)) {
          jokerChipBonus += 12;
          appliedEffects.push(applied(joker, "짝수 신호", { chips: 12 }, card.id));
        }
        break;
      }
      case "cache-hit":
        if (input.handHistory.includes(input.evaluatedHand.type)) {
          multiplierBonus += 5;
          appliedEffects.push(applied(joker, "재사용 패턴 캐시", { multiplier: 5 }));
        }
        break;
      case "splash-mode":
        break;
      case "spectrum-analyzer":
        if (scoringColors.size === 4) {
          jokerChipBonus += 50;
          multiplierBonus += 5;
          appliedEffects.push(
            applied(joker, "4색 스펙트럼 완성", { chips: 50, multiplier: 5 }),
          );
        }
        break;
      case "monochrome-monitor":
        if (isFlushType(input.evaluatedHand.type)) {
          jokerChipBonus += 60;
          multiplierBonus += 5;
          appliedEffects.push(
            applied(joker, "단색 패턴 감지", { chips: 60, multiplier: 5 }),
          );
        }
        break;
      case "sequence-accelerator":
        if (isStraightType(input.evaluatedHand.type)) {
          multiplierBonus += 9;
          appliedEffects.push(applied(joker, "연속 신호 가속", { multiplier: 9 }));
        }
        break;
      case "full-stack":
        if (input.evaluatedHand.type === "full-house") {
          jokerChipBonus += 120;
          multiplierBonus += 4;
          appliedEffects.push(applied(joker, "풀 스택 완성", { chips: 120, multiplier: 4 }));
        }
        break;
      case "spare-battery": {
        const chips = Math.min(90, input.discardsLeft * 30);
        jokerChipBonus += chips;
        if (chips) appliedEffects.push(applied(joker, "남은 버리기 충전", { chips }));
        break;
      }
      case "last-commit":
        if (input.handsLeftBeforePlay === 1) {
          multiplierBonus += 12;
          appliedEffects.push(applied(joker, "마지막 커밋", { multiplier: 12 }));
        }
        break;
      case "version-control":
        if (previousHand && previousHand !== input.evaluatedHand.type) {
          jokerChipBonus += 60;
          appliedEffects.push(applied(joker, "직전과 다른 패턴", { chips: 60 }));
        }
        break;
      case "cmyk-core":
        if (scoringColors.size === 4) {
          xMultiplier *= 2.0;
          appliedEffects.push(applied(joker, "CMYK 4색 완성", { xMultiplier: 2.0 }));
        }
        break;
      case "combo-compiler": {
        if (!previousHand) return { ...joker, counter: 0 };
        if (previousHand === input.evaluatedHand.type) {
          return { ...joker, counter: 0 };
        }

        const counter = Math.min(5, (joker.counter ?? 0) + 1);
        const factor = 1 + counter * 0.25;
        xMultiplier *= factor;
        appliedEffects.push(
          applied(joker, `서로 다른 족보 ${counter}연속`, { xMultiplier: factor }),
        );
        return { ...joker, counter };
      }
      case "hot-swap":
        if (joker.selectedColor) {
          const matchingCards = input.scoringCards.filter(
            (card) => card.color === joker.selectedColor,
          );
          for (const card of matchingCards) {
            const chips = rankChipValue(card.rank) * 2;
            jokerChipBonus += chips;
            appliedEffects.push(
              applied(joker, `${joker.selectedColor} POWER 2회 재계산`, { chips }, card.id),
            );
          }
          if (matchingCards.length >= 2) {
            multiplierBonus += 4;
            appliedEffects.push(
              applied(joker, "동일 채널 2장 연결", { multiplier: 4 }, matchingCards[1].id),
            );
          }
        }
        break;
      case "null-pointer":
        if (input.scoringCards.filter((card) => card.rank === 0).length >= 2) {
          xMultiplier *= 2.5;
          appliedEffects.push(applied(joker, "0 두 장 이상 득점", { xMultiplier: 2.5 }));
        }
        break;
      case "pattern-archive": {
        const uses = (input.handTypeCounts?.[input.evaluatedHand.type] ?? 0) + 1;
        const mult = uses * 3;
        multiplierBonus += mult;
        appliedEffects.push(
          applied(joker, `패턴 누적 ${uses}회 기록`, { multiplier: mult }),
        );
        break;
      }
      case "discard-furnace": {
        const mult = Math.min(24, Math.floor((input.cardsDiscarded ?? 0) / 2));
        if (mult > 0) {
          multiplierBonus += mult;
          appliedEffects.push(
            applied(joker, `누적 버리기 연소 (+${mult} HYPE)`, { multiplier: mult }),
          );
        }
        break;
      }
      case "deck-sculptor": {
        const deckSize = input.deck?.length ?? 40;
        const trimmed = Math.max(0, 40 - deckSize);
        if (trimmed > 0) {
          const factor = Number((1 + Math.min(12, trimmed) * 0.15).toFixed(2));
          xMultiplier *= factor;
          appliedEffects.push(
            applied(joker, `덱 ${trimmed}장 압축 증폭`, { xMultiplier: factor }),
          );
        }
        break;
      }
      case "growth-ledger": {
        const clears = Math.max(1, (input.roundsCleared ?? 0) + 1);
        const chips = clears * 22;
        const mult = clears * 2;
        jokerChipBonus += chips;
        multiplierBonus += mult;
        appliedEffects.push(
          applied(joker, `복리 성장 (${clears}단계)`, { chips, multiplier: mult }),
        );
        break;
      }
      case "gold-bullion": {
        const chips = Math.max(0, (input.coins ?? 0) * 4);
        if (chips > 0) {
          jokerChipBonus += chips;
          appliedEffects.push(
            applied(joker, `보유 자금 ${input.coins ?? 0}¢ 비례 POWER`, { chips }),
          );
        }
        break;
      }
      case "mint-press":
        break;
      case "flush-dividend":
        if (isFlushType(input.evaluatedHand.type) || isStraightType(input.evaluatedHand.type)) {
          coinGain += 3;
          appliedEffects.push(
            applied(joker, "플러시/스트레이트 배당금", { coins: 3 }),
          );
        }
        break;
      case "high-roller": {
        const bank = input.coins ?? 0;
        if (bank >= 40) {
          xMultiplier *= 2.1;
          appliedEffects.push(applied(joker, "하이 롤러 40¢+ 잭팟", { xMultiplier: 2.1 }));
        } else if (bank >= 20) {
          xMultiplier *= 1.65;
          appliedEffects.push(applied(joker, "하이 롤러 20¢+ 배율", { xMultiplier: 1.65 }));
        }
        break;
      }
      case "crimson-prism":
        if (isFlushType(input.evaluatedHand.type)) {
          xMultiplier *= 1.85;
          appliedEffects.push(applied(joker, "플러시 프리즘 증폭", { xMultiplier: 1.85 }));
        }
        break;
      case "straight-reactor":
        if (isStraightType(input.evaluatedHand.type)) {
          xMultiplier *= 1.95;
          appliedEffects.push(applied(joker, "스트레이트 리액터 폭주", { xMultiplier: 1.95 }));
        }
        break;
      case "overload-forge": {
        const enhancedCount = (input.deck ?? []).filter((card) => Boolean(card.enhancement)).length;
        if (enhancedCount > 0) {
          const factor = Number(Math.min(2.6, 1 + enhancedCount * 0.2).toFixed(2));
          xMultiplier *= factor;
          appliedEffects.push(
            applied(joker, `강화 카드 ${enhancedCount}장 공명`, { xMultiplier: factor }),
          );
        }
        break;
      }
      case "minimalist-blade":
        if (input.selectedCards.length <= 3) {
          xMultiplier *= 1.6;
          appliedEffects.push(applied(joker, "3장 이하 정밀 타격", { xMultiplier: 1.6 }));
        }
        break;
      case "chromatic-lens":
        break;
      case "shortcut-bridge":
        break;
      case "pocket-baron": {
        const heldHigh = (input.remainingHand ?? []).filter(
          (card) => card.rank >= 7 && card.rank <= 9 && !(input.mutedColor && card.color === input.mutedColor),
        );
        if (heldHigh.length > 0) {
          const chips = heldHigh.length * 18;
          const mult = heldHigh.length * 3;
          jokerChipBonus += chips;
          multiplierBonus += mult;
          appliedEffects.push(
            applied(joker, `손패 보유 7·8·9 (${heldHigh.length}장)`, { chips, multiplier: mult }),
          );
        }
        break;
      }
      case "ace-of-zeros": {
        const heldZeros = (input.remainingHand ?? []).filter(
          (card) => card.rank === 0 && !(input.mutedColor && card.color === input.mutedColor),
        );
        const triggers = Math.min(2, heldZeros.length);
        if (triggers > 0) {
          const factor = Number((1.35 ** triggers).toFixed(2));
          xMultiplier *= factor;
          appliedEffects.push(
            applied(joker, `손패 보유 0 카드 ${triggers}장 공명`, { xMultiplier: factor }),
          );
        }
        break;
      }
    }

    return joker;
  });

  return {
    numericChips,
    jokerChipBonus,
    multiplierBonus,
    xMultiplier,
    coinGain,
    appliedEffects,
    updatedJokers,
  };
}
