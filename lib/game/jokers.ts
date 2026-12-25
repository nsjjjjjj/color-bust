import type { MuteTest } from "./bosses";
import { JOKER_CATALOG, rankChipValue } from "./constants";
import { isFlushType, isStraightType } from "./hands";
import type {
  AppliedEffect,
  EvaluatedHand,
  GameCard,
  HandType,
  JokerInstance,
  ReactionId,
} from "./types";

/** What the elements did in this hand. */
export interface ReactionContext {
  readonly kinds: readonly ReactionId[];
  readonly chain: number;
  readonly onResidue: number;
  /** Hardened elements on the table before this hand. */
  readonly settled: number;
  /** Kinds seen this round, this hand included. */
  readonly seenKinds: number;
}

const NO_REACTIONS: ReactionContext = { kinds: [], chain: 0, onResidue: 0, settled: 0, seenKinds: 0 };

export interface ApplyJokersInput {
  readonly jokers: readonly JokerInstance[];
  readonly selectedCards: readonly GameCard[];
  readonly scoringCards: readonly GameCard[];
  readonly evaluatedHand: EvaluatedHand;
  readonly handHistory: readonly HandType[];
  readonly handsLeftBeforePlay: number;
  readonly discardsLeft: number;
  readonly isMuted?: MuteTest;
  readonly remainingHand?: readonly GameCard[];
  readonly coins?: number;
  readonly deck?: readonly GameCard[];
  readonly handTypeCounts?: Readonly<Partial<Record<HandType, number>>>;
  readonly cardsDiscarded?: number;
  readonly roundsCleared?: number;
  readonly catalystsUsed?: number;
  readonly reactions?: ReactionContext;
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

function sumNumericChips(cards: readonly GameCard[], isMuted?: MuteTest): number {
  return cards.reduce(
    (total, card) => total + (isMuted?.(card) ? 0 : rankChipValue(card.rank)),
    0,
  );
}

export function applyJokers(input: ApplyJokersInput): JokerScoreResult {
  const reactions = input.reactions ?? NO_REACTIONS;
  const splashActive = input.jokers.some(
    (joker) => joker.jokerId === "splash-mode",
  );
  const numericCards = splashActive ? input.selectedCards : input.scoringCards;
  const normalNumericChips = sumNumericChips(input.scoringCards, input.isMuted);
  const numericChips = sumNumericChips(numericCards, input.isMuted);
  const appliedEffects: AppliedEffect[] = [];

  if (splashActive && numericChips > normalNumericChips) {
    const joker = input.jokers.find(
      (candidate) => candidate.jokerId === "splash-mode",
    )!;
    const scoringIds = new Set(input.scoringCards.map((card) => card.id));
    for (const card of input.selectedCards) {
      if (scoringIds.has(card.id)) continue;
      if (input.isMuted?.(card)) continue;
      const chips = rankChipValue(card.rank);
      appliedEffects.push(
        applied(joker, "연소하지 않은 카드도 숫자 연료 계산", { chips }, card.id),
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

  const power = (joker: JokerInstance, description: string, chips: number) => {
    if (chips <= 0) return;
    jokerChipBonus += chips;
    appliedEffects.push(applied(joker, description, { chips }));
  };
  const heat = (joker: JokerInstance, description: string, multiplier: number) => {
    if (multiplier <= 0) return;
    multiplierBonus += multiplier;
    appliedEffects.push(applied(joker, description, { multiplier }));
  };
  const boost = (joker: JokerInstance, description: string, factor: number, cardId?: string) => {
    xMultiplier *= factor;
    appliedEffects.push(applied(joker, description, { xMultiplier: factor }, cardId));
  };

  const updatedJokers = input.jokers.map((joker): JokerInstance => {
    switch (joker.jokerId) {
      case "zero-day":
        {
          const zero = input.scoringCards.find((card) => card.rank === 0);
          if (!zero) break;
          multiplierBonus += 5;
          appliedEffects.push(applied(joker, "0 반응 증폭", { multiplier: 5 }, zero.id));
        }
        break;
      case "redline": {
        for (const card of input.scoringCards.filter(({ color }) => color === "red")) {
          jokerChipBonus += 12;
          appliedEffects.push(applied(joker, "블레이즈 과열", { chips: 12 }, card.id));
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
            applied(joker, "첫 점화 노랑 티켓", { coins: 3 }, yellow.id),
          );
        }
        break;
      case "odd-signal": {
        for (const card of input.scoringCards.filter(({ rank }) => rank % 2 === 1)) {
          jokerChipBonus += 12;
          appliedEffects.push(applied(joker, "외눈 파수꾼", { chips: 12 }, card.id));
        }
        break;
      }
      case "even-signal": {
        for (const card of input.scoringCards.filter(({ rank }) => rank % 2 === 0)) {
          jokerChipBonus += 12;
          appliedEffects.push(applied(joker, "쌍눈 파수꾼", { chips: 12 }, card.id));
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
          jokerChipBonus += 80;
          multiplierBonus += 8;
          appliedEffects.push(
            applied(joker, "단색 패턴 감지", { chips: 80, multiplier: 8 }),
          );
        }
        break;
      case "sequence-accelerator":
        if (isStraightType(input.evaluatedHand.type)) {
          multiplierBonus += 9;
          appliedEffects.push(applied(joker, "연쇄 가속", { multiplier: 9 }));
        }
        break;
      case "full-stack":
        if (input.evaluatedHand.type === "full-house") {
          jokerChipBonus += 150;
          multiplierBonus += 8;
          appliedEffects.push(applied(joker, "철벽 요새 완성", { chips: 150, multiplier: 8 }));
        }
        break;
      case "spare-battery": {
        const chips = Math.min(90, input.discardsLeft * 30);
        jokerChipBonus += chips;
        if (chips) appliedEffects.push(applied(joker, "남은 배출 충전", { chips }));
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
          applied(joker, `서로 다른 패턴 ${counter}연속`, { xMultiplier: factor }),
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
              applied(joker, `${joker.selectedColor} 연료 2회 재계산`, { chips }, card.id),
            );
          }
          if (matchingCards.length >= 2) {
            multiplierBonus += 4;
            appliedEffects.push(
              applied(joker, "같은 원소 2장 연결", { multiplier: 4 }, matchingCards[1].id),
            );
          }
        }
        break;
      case "null-pointer":
        if (input.scoringCards.filter((card) => card.rank === 0).length >= 2) {
          xMultiplier *= 2.5;
          appliedEffects.push(applied(joker, "0 두 장 이상 연소", { xMultiplier: 2.5 }));
        }
        break;
      case "pattern-archive": {
        const uses = (input.handTypeCounts?.[input.evaluatedHand.type] ?? 0) + 1;
        const mult = Math.min(18, uses * 2);
        multiplierBonus += mult;
        appliedEffects.push(
          applied(joker, `패턴 누적 ${uses}회 기록`, { multiplier: mult }),
        );
        break;
      }
      case "discard-furnace": {
        const mult = Math.min(15, Math.floor((input.cardsDiscarded ?? 0) / 2));
        if (mult > 0) {
          multiplierBonus += mult;
          appliedEffects.push(
            applied(joker, `누적 배출 연소 (온도 +${mult})`, { multiplier: mult }),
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
        const chips = clears * 12;
        jokerChipBonus += chips;
        appliedEffects.push(
          applied(joker, `복리 성장 (${clears}단계)`, { chips }),
        );
        break;
      }
      case "gold-bullion": {
        const chips = Math.max(0, (input.coins ?? 0) * 4);
        if (chips > 0) {
          jokerChipBonus += chips;
          appliedEffects.push(
            applied(joker, `보유 자금 ${input.coins ?? 0}¢ 비례 연료`, { chips }),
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
            applied(joker, "동색/직렬 배당금", { coins: 3 }),
          );
        }
        break;
      case "high-roller": {
        const bank = input.coins ?? 0;
        if (bank >= 40) {
          xMultiplier *= 2.1;
          appliedEffects.push(applied(joker, "악마 도박사 40¢+ 잭팟", { xMultiplier: 2.1 }));
        } else if (bank >= 20) {
          xMultiplier *= 1.65;
          appliedEffects.push(applied(joker, "악마 도박사 20¢+ 배율", { xMultiplier: 1.65 }));
        }
        break;
      }
      case "crimson-prism":
        if (isFlushType(input.evaluatedHand.type)) {
          xMultiplier *= 2;
          appliedEffects.push(applied(joker, "동색 프리즘 증폭", { xMultiplier: 2 }));
        }
        break;
      case "straight-reactor":
        if (isStraightType(input.evaluatedHand.type)) {
          xMultiplier *= 1.95;
          appliedEffects.push(applied(joker, "꿰뚫는 창 관통", { xMultiplier: 1.95 }));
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
          (card) => card.rank >= 7 && card.rank <= 9 && !input.isMuted?.(card),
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
          (card) => card.rank === 0 && !input.isMuted?.(card),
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
      case "spark-hound":
        power(joker, `원소 반응 ${reactions.kinds.length}번`, reactions.kinds.length * 15);
        break;
      case "coin-chemist":
        if (reactions.chain >= 3) {
          coinGain += 2;
          appliedEffects.push(applied(joker, `${reactions.chain}연쇄 거래`, { coins: 2 }));
        }
        break;
      case "acid-snail":
        if (reactions.kinds.includes("acid-current")) heat(joker, "산성 전류", 6);
        break;
      case "chain-spider":
        heat(joker, `${reactions.chain}연쇄`, Math.min(16, reactions.chain * 2));
        break;
      case "thunder-bull":
        if (reactions.kinds.includes("overcharge")) boost(joker, "과부하 돌진", 1.5);
        break;
      case "kettle-genie": {
        const held = input.remainingHand?.length ?? 0;
        power(joker, `손에 남은 카드 ${held}장`, held * 10);
        break;
      }
      case "crystal-hedgehog":
        heat(joker, `굳은 원소 ${reactions.settled}개`, reactions.settled * 3);
        break;
      case "reaction-glutton": {
        const counter = Math.min(160, (joker.counter ?? 0) + reactions.kinds.length * 2);
        power(joker, "먹어 치운 반응", counter);
        return { ...joker, counter };
      }
      case "coat-smith": {
        const coated = (input.deck ?? []).filter(({ coating }) => coating).length;
        power(joker, `코팅 카드 ${coated}장`, Math.min(160, coated * 20));
        break;
      }
      case "catalyst-ghost": {
        const used = input.catalystsUsed ?? 0;
        heat(joker, `쓴 촉매 ${used}개`, Math.min(16, used * 2));
        break;
      }
      case "still-monk":
        if (reactions.kinds.length === 0) boost(joker, "고요한 점화", 1.5);
        break;
      case "ash-golem":
        if (reactions.onResidue > 0) boost(joker, `남은 원소와 반응 ${reactions.onResidue}번`, 1.25 ** Math.min(3, reactions.onResidue));
        break;
      case "chain-dragon":
        if (reactions.chain >= 5) boost(joker, `${reactions.chain}연쇄`, 2);
        break;
      case "prism-moth":
        if (reactions.seenKinds > 0) boost(joker, `반응 ${reactions.seenKinds}종`, 1 + reactions.seenKinds * 0.2);
        break;
      case "wax-fairy":
        for (const card of input.scoringCards.filter((item) => item.coating && !input.isMuted?.(item)).slice(0, 3)) {
          boost(joker, "코팅 연소", 1.25, card.id);
        }
        break;
      // Their effects live in the reactions themselves.
      case "plague-rat":
      case "storm-eel":
        break;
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
