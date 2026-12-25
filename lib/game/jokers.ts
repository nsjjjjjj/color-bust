import type { MuteTest } from "./bosses";
import { reburn } from "./coatings";
import { JOKER_CATALOG, rankChipValue } from "./constants";
import { NO_LUCK, ODDS, type Luck } from "./luck";
import { isFlushType, isStraightType } from "./hands";
import type {
  AppliedEffect,
  CorePlating,
  EvaluatedHand,
  GameCard,
  HandType,
  JokerId,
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
  /** The card that completed each reaction, one entry per reaction. */
  readonly cardIds: readonly string[];
}

const NO_REACTIONS: ReactionContext = { kinds: [], chain: 0, onResidue: 0, settled: 0, seenKinds: 0, cardIds: [] };

/** They change rules instead of adding to a hand, so there is nothing to mirror. */
const PASSIVE: ReadonlySet<JokerId> = new Set(["splash-mode", "mint-press", "chromatic-lens", "shortcut-bridge", "plague-rat", "storm-eel",
  "medicine-rack", "distiller", "eternal-flask", "loaded-gear", "demolition-hammer", "cell-doubler", "pattern-professor",
]);

export const isMirror = ({ jokerId }: JokerInstance): boolean => jokerId === "mirror-cog" || jokerId === "twin-mirror";

/** The core whose effect a mirror repeats: the mirror cog looks to its right, the twin mirror at the leftmost. One mirror may look into the other. */
export function mirroredCore(jokers: readonly JokerInstance[], index: number): JokerInstance | null {
  let at = index;
  for (let looks = 0; looks < jokers.length && jokers[at] && isMirror(jokers[at]); looks += 1) at = jokers[at].jokerId === "twin-mirror" ? 0 : at + 1;
  const seen = jokers[at];
  return at !== index && seen && !isMirror(seen) && !PASSIVE.has(seen.jokerId) ? seen : null;
}

/** Every core as it acts in a hand: `core` is what works, `owner` the card it shows on. */
const actingCores = (jokers: readonly JokerInstance[]) =>
  jokers.map((owner, index) => ({ owner, core: mirroredCore(jokers, index) ?? owner }));

/** How often each effect of a card left in the hand counts. */
export const heldTimes = (jokers: readonly JokerInstance[]): number =>
  1 + actingCores(jokers).filter(({ core }) => core.jokerId === "night-owl").length;

/** One time a card burns in a hand; `nth` counts from 0. */
interface Burn {
  readonly card: GameCard;
  readonly nth: number;
}

export const LOW_RANK = 3;
export const PERPETUAL_CHAIN = 4;
/** Cores whose heat factor grows for the rest of the run: how much each time, and how many times at most. */
export const GROWING: Readonly<Partial<Record<JokerId, { readonly step: number; readonly most: number }>>> = {
  "perpetual-engine": { step: 0.1, most: 20 },
  "ash-collector": { step: 0.25, most: 12 },
  "cell-vat": { step: 0.1, most: 20 },
  "catalyst-scholar": { step: 0.1, most: 20 },
  "critical-break": { step: 0.25, most: 12 },
};
export const grownFactor = ({ jokerId, counter = 0 }: JokerInstance): number => Number((1 + counter * (GROWING[jokerId]?.step ?? 0)).toFixed(2));

/** Lets every core of one kind grow. */
export function grow(jokers: readonly JokerInstance[], id: JokerId, times: number): readonly JokerInstance[] {
  if (times <= 0) return jokers;
  return jokers.map((core) => (core.jokerId === id ? { ...core, counter: Math.min(GROWING[id]?.most ?? Infinity, (core.counter ?? 0) + times) } : core));
}

export const PLATINGS: Readonly<Record<CorePlating, { readonly name: string; readonly description: string; readonly chips?: number; readonly multiplier?: number; readonly xMultiplier?: number }>> = {
  brass: { name: "황동 도금", description: "연료 +50", chips: 50 },
  redhot: { name: "적열 도금", description: "온도 +10", multiplier: 10 },
  prism: { name: "프리즘 도금", description: "온도 ×1.5", xMultiplier: 1.5 },
};
export const SCRAP_HEAT = 3;
export const SCRAP_MAX = 10;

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
  /** Burns that reactions and coatings add to a card. */
  readonly extraBurns?: ReadonlyMap<string, number>;
  readonly poison?: number;
  readonly luck?: Luck;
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
  const luck = input.luck ?? NO_LUCK;
  const splashActive = input.jokers.some(
    (joker) => joker.jokerId === "splash-mode",
  );
  const numericCards = splashActive ? input.selectedCards : input.scoringCards;
  const normalNumericChips = sumNumericChips(input.scoringCards, input.isMuted);
  const numericChips = sumNumericChips(numericCards, input.isMuted);
  const appliedEffects: AppliedEffect[] = [];

  if (splashActive && numericChips > normalNumericChips) {
    const splash = input.jokers.find(({ jokerId }) => jokerId === "splash-mode")!;
    const scoringIds = new Set(input.scoringCards.map((card) => card.id));
    for (const card of input.selectedCards) {
      if (scoringIds.has(card.id)) continue;
      if (input.isMuted?.(card)) continue;
      const chips = rankChipValue(card.rank);
      appliedEffects.push(
        applied(splash, "연소하지 않은 카드도 숫자 연료 계산", { chips }, card.id),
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

  const acting = actingCores(input.jokers);
  let owner = input.jokers[0];
  const by = (description: string, values: Parameters<typeof applied>[2], cardId?: string, wave = 0): AppliedEffect =>
    ({ ...applied(owner, description, values, cardId), ...(wave ? { wave } : {}) });

  // A card burns once, again for its reactions and coating, and again for every core that sends it back.
  const firstBurned = input.scoringCards.find((card) => !input.isMuted?.(card));
  const lastHand = input.handsLeftBeforePlay === 1;
  const sentBack = (core: JokerInstance, card: GameCard): number => {
    switch (core.jokerId) {
      case "echo-bell": return card === firstBurned ? 2 : 0;
      case "imp-stoker": return Number(card.rank <= LOW_RANK);
      case "twin-piston": return Number(reactions.cardIds.includes(card.id));
      case "last-train": return Number(lastHand);
      case "gilt-parrot": return Number(Boolean(card.enhancement ?? card.coating));
      default: return 0;
    }
  };
  const burns: Burn[] = [];
  for (const card of input.scoringCards) {
    burns.push({ card, nth: 0 });
    if (input.isMuted?.(card)) continue;
    let nth = 0;
    for (let extra = input.extraBurns?.get(card.id) ?? 0; extra > 0; extra -= 1) burns.push({ card, nth: (nth += 1) });
    for (const { owner: sender, core } of acting) {
      for (let times = sentBack(core, card); times > 0; times -= 1) {
        const { chips = 0, multiplier = 0, xMultiplier: factor = 1, coins = 0 } = reburn(card, (nth += 1), luck);
        burns.push({ card, nth });
        jokerChipBonus += chips;
        multiplierBonus += multiplier;
        xMultiplier *= factor;
        coinGain += coins;
        owner = sender;
        appliedEffects.push({
          ...by("한 번 더 연소", { chips, ...(multiplier ? { multiplier } : {}), ...(factor === 1 ? {} : { xMultiplier: factor }), ...(coins ? { coins } : {}) }, card.id, nth),
          again: true,
        });
      }
    }
  }
  /** What a core gives each time a card it cares about burns. */
  const eachBurn = (cares: (card: GameCard) => boolean, description: string, values: (count: number, place: number) => Parameters<typeof applied>[2], most = Infinity) => {
    let count = 0;
    burns.forEach(({ card, nth }, place) => {
      if (count >= most || !cares(card)) return;
      const { chips = 0, multiplier = 0, xMultiplier: factor = 1 } = values((count += 1), place + 1);
      jokerChipBonus += chips;
      multiplierBonus += multiplier;
      xMultiplier *= factor;
      appliedEffects.push(by(description, values(count, place + 1), card.id, nth));
    });
  };
  const times = heldTimes(input.jokers);
  const held = (input.remainingHand ?? []).filter((card) => !input.isMuted?.(card));

  const power = (description: string, chips: number) => {
    if (chips <= 0) return;
    jokerChipBonus += chips;
    appliedEffects.push(by(description, { chips }));
  };
  const heat = (description: string, multiplier: number) => {
    if (multiplier <= 0) return;
    multiplierBonus += multiplier;
    appliedEffects.push(by(description, { multiplier }));
  };
  const boost = (description: string, factor: number, cardId?: string) => {
    xMultiplier *= factor;
    appliedEffects.push(by(description, { xMultiplier: factor }, cardId));
  };

  /** Plays one core and returns it as it is after the hand. */
  const act = (joker: JokerInstance): JokerInstance => {
    switch (joker.jokerId) {
      case "zero-day":
        eachBurn(({ rank }) => rank === 0, "0 반응 증폭", () => ({ multiplier: 5 }));
        break;
      case "redline":
        eachBurn(({ color }) => color === "red", "블레이즈 과열", () => ({ chips: 12 }));
        break;
      case "blue-buffer":
        {
          const blueCards = input.scoringCards.filter((card) => card.color === "blue");
          if (blueCards.length < 2) break;
          jokerChipBonus += 45;
          appliedEffects.push(
            by("파랑 버퍼 2장 연결", { chips: 45 }, blueCards[1].id),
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
            by("동일 숫자 루프", { chips: 40 }, duplicate.id),
          );
        }
        break;
      case "yellow-ticket":
        {
          const yellow = input.scoringCards.find((card) => card.color === "yellow");
          if (input.handHistory.length !== 0 || !yellow) break;
          coinGain += 2;
          appliedEffects.push(
            by("첫 점화 노랑 티켓", { coins: 2 }, yellow.id),
          );
        }
        break;
      case "odd-signal":
        eachBurn(({ rank }) => rank % 2 === 1, "외눈 파수꾼", () => ({ chips: 12 }));
        break;
      case "even-signal":
        eachBurn(({ rank }) => rank % 2 === 0, "쌍눈 파수꾼", () => ({ chips: 12 }));
        break;
      case "cache-hit":
        if (input.handHistory.includes(input.evaluatedHand.type)) {
          multiplierBonus += 5;
          appliedEffects.push(by("재사용 패턴 캐시", { multiplier: 5 }));
        }
        break;
      case "splash-mode":
        break;
      case "spectrum-analyzer":
        if (scoringColors.size === 4) {
          jokerChipBonus += 50;
          multiplierBonus += 5;
          appliedEffects.push(
            by("4색 스펙트럼 완성", { chips: 50, multiplier: 5 }),
          );
        }
        break;
      case "monochrome-monitor":
        if (isFlushType(input.evaluatedHand.type)) {
          jokerChipBonus += 80;
          multiplierBonus += 8;
          appliedEffects.push(
            by("단색 패턴 감지", { chips: 80, multiplier: 8 }),
          );
        }
        break;
      case "sequence-accelerator":
        if (isStraightType(input.evaluatedHand.type)) {
          multiplierBonus += 9;
          appliedEffects.push(by("연쇄 가속", { multiplier: 9 }));
        }
        break;
      case "full-stack":
        if (input.evaluatedHand.type === "full-house") {
          jokerChipBonus += 150;
          multiplierBonus += 8;
          appliedEffects.push(by("철벽 요새 완성", { chips: 150, multiplier: 8 }));
        }
        break;
      case "spare-battery": {
        const chips = Math.min(90, input.discardsLeft * 30);
        jokerChipBonus += chips;
        if (chips) appliedEffects.push(by("남은 배출 충전", { chips }));
        break;
      }
      case "last-commit":
        if (input.handsLeftBeforePlay === 1) {
          multiplierBonus += 12;
          appliedEffects.push(by("마지막 커밋", { multiplier: 12 }));
        }
        break;
      case "version-control":
        if (previousHand && previousHand !== input.evaluatedHand.type) {
          jokerChipBonus += 60;
          appliedEffects.push(by("직전과 다른 패턴", { chips: 60 }));
        }
        break;
      case "cmyk-core":
        if (scoringColors.size === 4) {
          xMultiplier *= 2.5;
          appliedEffects.push(by("4원소 완성", { xMultiplier: 2.5 }));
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
          by(`서로 다른 패턴 ${counter}연속`, { xMultiplier: factor }),
        );
        return { ...joker, counter };
      }
      case "hot-swap": {
        const { selectedColor } = joker;
        if (!selectedColor) break;
        const matching = input.scoringCards.filter(({ color }) => color === selectedColor);
        burns.forEach(({ card, nth }) => {
          if (card.color !== selectedColor) return;
          const chips = rankChipValue(card.rank) * 2;
          jokerChipBonus += chips;
          appliedEffects.push(by(`${selectedColor} 연료 2회 재계산`, { chips }, card.id, nth));
        });
        if (matching.length >= 2) {
          multiplierBonus += 4;
          appliedEffects.push(by("같은 원소 2장 연결", { multiplier: 4 }, matching[1].id));
        }
        break;
      }
      case "null-pointer":
        if (input.scoringCards.filter((card) => card.rank === 0).length >= 2) {
          xMultiplier *= 3;
          appliedEffects.push(by("0 두 장 이상 연소", { xMultiplier: 3 }));
        }
        break;
      case "pattern-archive": {
        const uses = (input.handTypeCounts?.[input.evaluatedHand.type] ?? 0) + 1;
        const mult = Math.min(14, uses * 2);
        multiplierBonus += mult;
        appliedEffects.push(
          by(`패턴 누적 ${uses}회 기록`, { multiplier: mult }),
        );
        break;
      }
      case "discard-furnace": {
        const mult = Math.min(12, Math.floor((input.cardsDiscarded ?? 0) / 3));
        if (mult > 0) {
          multiplierBonus += mult;
          appliedEffects.push(
            by(`누적 배출 연소 (온도 +${mult})`, { multiplier: mult }),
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
            by(`덱 ${trimmed}장 압축 증폭`, { xMultiplier: factor }),
          );
        }
        break;
      }
      case "growth-ledger": {
        const clears = Math.max(1, (input.roundsCleared ?? 0) + 1);
        const chips = clears * 12;
        jokerChipBonus += chips;
        appliedEffects.push(
          by(`복리 성장 (${clears}단계)`, { chips }),
        );
        break;
      }
      case "gold-bullion": {
        const chips = Math.max(0, (input.coins ?? 0) * 4);
        if (chips > 0) {
          jokerChipBonus += chips;
          appliedEffects.push(
            by(`보유 자금 ${input.coins ?? 0}¢ 비례 연료`, { chips }),
          );
        }
        break;
      }
      case "mint-press":
        break;
      case "flush-dividend":
        if (isFlushType(input.evaluatedHand.type) || isStraightType(input.evaluatedHand.type)) {
          coinGain += 2;
          appliedEffects.push(
            by("동색/직렬 배당금", { coins: 2 }),
          );
        }
        break;
      case "high-roller": {
        const bank = input.coins ?? 0;
        if (bank >= 30) {
          xMultiplier *= 2.5;
          appliedEffects.push(by("악마 도박사 30¢+ 잭팟", { xMultiplier: 2.5 }));
        } else if (bank >= 15) {
          xMultiplier *= 1.8;
          appliedEffects.push(by("악마 도박사 15¢+ 배율", { xMultiplier: 1.8 }));
        }
        break;
      }
      case "crimson-prism":
        if (isFlushType(input.evaluatedHand.type)) {
          xMultiplier *= 2;
          appliedEffects.push(by("동색 프리즘 증폭", { xMultiplier: 2 }));
        }
        break;
      case "straight-reactor":
        if (isStraightType(input.evaluatedHand.type)) {
          xMultiplier *= 1.95;
          appliedEffects.push(by("꿰뚫는 창 관통", { xMultiplier: 1.95 }));
        }
        break;
      case "overload-forge": {
        const enhancedCount = (input.deck ?? []).filter((card) => Boolean(card.enhancement)).length;
        if (enhancedCount > 0) {
          const factor = Number(Math.min(3, 1 + enhancedCount * 0.25).toFixed(2));
          xMultiplier *= factor;
          appliedEffects.push(
            by(`강화 카드 ${enhancedCount}장 공명`, { xMultiplier: factor }),
          );
        }
        break;
      }
      case "minimalist-blade":
        if (input.selectedCards.length <= 3) {
          xMultiplier *= 1.6;
          appliedEffects.push(by("3장 이하 정밀 타격", { xMultiplier: 1.6 }));
        }
        break;
      case "chromatic-lens":
        break;
      case "shortcut-bridge":
        break;
      case "pocket-baron":
        for (const card of held.filter(({ rank }) => rank >= 7)) {
          for (let time = 0; time < times; time += 1) {
            jokerChipBonus += 18;
            multiplierBonus += 3;
            appliedEffects.push(by(`손패 보유 ${card.rank}`, { chips: 18, multiplier: 3 }, card.id));
          }
        }
        break;
      case "ace-of-zeros":
        for (const card of held.filter(({ rank }) => rank === 0).slice(0, 2)) {
          for (let time = 0; time < times; time += 1) boost("손패 보유 0 카드 공명", 1.5, card.id);
        }
        break;
      case "spark-hound":
        for (const cardId of reactions.cardIds) {
          jokerChipBonus += 15;
          appliedEffects.push(by("원소 반응", { chips: 15 }, cardId, 1));
        }
        break;
      case "coin-chemist":
        if (reactions.chain >= 3) {
          coinGain += 2;
          appliedEffects.push(by(`${reactions.chain}연쇄 거래`, { coins: 2 }));
        }
        break;
      case "acid-snail":
        if (reactions.kinds.includes("acid-current")) heat("산성 전류", 4);
        break;
      case "chain-spider":
        heat(`${reactions.chain}연쇄`, Math.min(10, reactions.chain));
        break;
      case "thunder-bull":
        if (reactions.kinds.includes("overcharge")) boost("과부하 돌진", 1.5);
        break;
      case "kettle-genie": {
        const left = input.remainingHand?.length ?? 0;
        power(`손에 남은 카드 ${left}장`, left * 10 * times);
        break;
      }
      case "crystal-hedgehog":
        heat(`굳은 원소 ${reactions.settled}개`, reactions.settled * 4);
        break;
      case "reaction-glutton": {
        const counter = Math.min(160, (joker.counter ?? 0) + reactions.kinds.length * 2);
        power("먹어 치운 반응", counter);
        return { ...joker, counter };
      }
      case "coat-smith": {
        const coated = (input.deck ?? []).filter(({ coating }) => coating).length;
        power(`코팅 카드 ${coated}장`, Math.min(160, coated * 20));
        break;
      }
      case "catalyst-ghost": {
        const used = input.catalystsUsed ?? 0;
        heat(`쓴 촉매 ${used}개`, Math.min(16, used * 2));
        break;
      }
      case "still-monk":
        if (reactions.kinds.length === 0) boost("고요한 점화", 1.5);
        break;
      case "ash-golem":
        if (reactions.onResidue > 0) boost(`남은 원소와 반응 ${reactions.onResidue}번`, 1.25 ** Math.min(3, reactions.onResidue));
        break;
      case "chain-dragon":
        if (reactions.chain >= 5) boost(`${reactions.chain}연쇄`, 2.5);
        break;
      case "prism-moth":
        if (reactions.seenKinds > 0) boost(`반응 ${reactions.seenKinds}종`, 1 + reactions.seenKinds * 0.2);
        break;
      case "wax-fairy":
        eachBurn((card) => Boolean(card.coating) && !input.isMuted?.(card), "코팅 연소", () => ({ xMultiplier: 1.25 }), 3);
        break;
      case "ember-fox":
        eachBurn(({ color }) => color === "red", "꼬리 불꽃", () => ({ xMultiplier: 1.15 }));
        break;
      case "tide-drummer":
        eachBurn(({ color }) => color === "blue", "커지는 물결", (count) => ({ multiplier: Math.min(3, count) }));
        break;
      case "moss-giant":
        eachBurn(({ color }) => color === "green", "이끼 숨결", () => ({ multiplier: 2 }));
        break;
      case "storm-cat":
        eachBurn(({ color }) => color === "yellow", "모인 전기", (_, place) => ({ chips: place * 4 }));
        break;
      case "lucky-seven":
        eachBurn(({ rank }) => rank === 7, "잭팟", () => ({ multiplier: 7 }));
        break;
      case "ringleader":
        for (const { jokerId } of input.jokers) if (JOKER_CATALOG[jokerId].rarity === "common") boost(`부하 ${JOKER_CATALOG[jokerId].name}`, 1.25);
        break;
      case "scrap-shark":
        heat(`먹어 치운 코어 ${joker.counter ?? 0}개`, (joker.counter ?? 0) * SCRAP_HEAT);
        break;
      case "venom-brewer":
        heat(`쌓인 독 ${input.poison ?? 0}`, Math.min(16, Math.floor((input.poison ?? 0) / 10) * 2));
        break;
      case "perpetual-engine": {
        const counter = Math.min(GROWING["perpetual-engine"]!.most, (joker.counter ?? 0) + Number(reactions.chain >= PERPETUAL_CHAIN));
        const turned = { ...joker, counter };
        if (counter) boost(`회전 ${counter}번`, grownFactor(turned));
        return turned;
      }
      case "ash-collector":
      case "cell-vat":
      case "catalyst-scholar":
      case "critical-break":
        if (joker.counter) boost(`쌓인 힘 ${joker.counter}번`, grownFactor(joker));
        break;
      case "frost-emperor":
        for (const card of held.filter(({ color }) => color === "blue")) {
          for (let time = 0; time < times; time += 1) boost("손에 든 냉기", 1.2, card.id);
        }
        break;
      case "jackpot-gauge":
        for (const { card, nth } of burns) {
          if (card.color !== "yellow" || !luck(`jackpot:${owner.instanceId}:${card.id}:${nth}`, ODDS.jackpot)) continue;
          xMultiplier *= 1.5;
          appliedEffects.push(by("잭팟", { xMultiplier: 1.5 }, card.id, nth));
        }
        break;
      case "cracked-boiler":
        boost("새는 증기", 2.5);
        break;
      // The first ones send cards back above, the maestro counts all others below, and the rest bend a rule elsewhere.
      case "echo-bell":
      case "imp-stoker":
      case "twin-piston":
      case "last-train":
      case "gilt-parrot":
      case "maestro":
      case "mirror-cog":
      case "twin-mirror":
      case "medicine-rack":
      case "distiller":
      case "eternal-flask":
      case "loaded-gear":
      case "demolition-hammer":
      case "cell-doubler":
      case "pattern-professor":
      case "night-owl":
      case "plague-rat":
      case "storm-eel":
        break;
    }

    return joker;
  };

  const updatedJokers = acting.map(({ owner: next, core }) => {
    owner = next;
    const after = act(core);
    if (next.plating) {
      const { name, chips, multiplier, xMultiplier: factor } = PLATINGS[next.plating];
      if (chips) power(name, chips);
      if (multiplier) heat(name, multiplier);
      if (factor) boost(name, factor);
    }
    return core === next ? after : next;
  });
  const cues = appliedEffects.length;
  for (const { owner: next, core } of acting) {
    owner = next;
    if (core.jokerId === "maestro") heat(`코어 발동 ${cues}번`, Math.min(20, cues));
  }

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
