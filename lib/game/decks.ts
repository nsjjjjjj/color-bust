import { CARD_COLORS, targetForRound } from "./constants";
import { createNumberDeck } from "./deck";
import type { CardColor, DeckId, GameCard, RoundType, RunState } from "./types";

export interface DeckDefinition {
  readonly id: DeckId;
  readonly name: string;
  /** One line each: what the deck gives, and what it costs. */
  readonly perk: string | null;
  readonly penalty: string | null;
  readonly targetFactor: number;
  /** Compounds once per stage, so a snowballing build is still tested late. */
  readonly targetGrowth: number;
  readonly handSize: number;
  readonly hands: number;
  readonly discards: number;
  readonly coreSlots: number;
  /** Multiplies what each reaction and residue adds. */
  readonly reactionPower: number;
  readonly scoreFactor: number;
  readonly priceFactor: number;
  readonly startingCoins: number;
  /** Only these suits, printed often enough to fill forty cards. */
  readonly suits: readonly CardColor[];
}

const BASE = {
  perk: null,
  penalty: null,
  targetFactor: 1,
  targetGrowth: 1,
  handSize: 8,
  hands: 4,
  discards: 3,
  coreSlots: 4,
  reactionPower: 1,
  scoreFactor: 1,
  priceFactor: 1,
  startingCoins: 10,
  suits: CARD_COLORS,
} as const;

/** Stage 1 of a first run asks for just what its set hands teach. */
const GUIDED_TARGETS: Readonly<Record<RoundType, number>> = { small: 180, surge: 380, big: 420, boss: 600 };

/** Decks in unlock order: beating five bosses with one opens the next. */
export const DECKS: readonly DeckDefinition[] = [
  { ...BASE, id: "core", name: "표준 노심" },
  { ...BASE, id: "coolant", name: "냉각 노심", perk: "배출 +1", penalty: "목표 출력 +25%", discards: 4, targetFactor: 1.25 },
  { ...BASE, id: "surge", name: "고압 노심", perk: "원소 반응 위력 2배", penalty: "점화 -1 · 스테이지마다 목표 +15%", reactionPower: 2, hands: 3, targetGrowth: 1.15 },
  { ...BASE, id: "scrap", name: "고철 노심", perk: "코어 슬롯 +1", penalty: "보급소 +50% · 스테이지마다 목표 +10%", coreSlots: 5, priceFactor: 1.5, targetGrowth: 1.1 },
  { ...BASE, id: "glass", name: "유리 노심", perk: "모든 출력 ×1.5", penalty: "손패 -2장 · 스테이지마다 목표 +20%", scoreFactor: 1.5, handSize: 6, targetGrowth: 1.2 },
  { ...BASE, id: "twin", name: "쌍극 노심", perk: "블레이즈와 프로스트만 20장씩", penalty: "목표 출력 2배 · 스테이지마다 +15%", suits: ["red", "blue"], targetFactor: 2, targetGrowth: 1.15 },
  { ...BASE, id: "collapse", name: "붕괴 노심", perk: "배출 +1", penalty: "모든 라운드에 보스 능력 · 스테이지마다 목표 +50%", discards: 4, targetGrowth: 1.5 },
];

export const DECK_IDS = DECKS.map(({ id }) => id);

export function deckOf(run: { readonly deckId?: DeckId }): DeckDefinition {
  return DECKS.find(({ id }) => id === run.deckId) ?? DECKS[0];
}

/** The score a round asks for with this run's deck. */
export function targetFor(run: Pick<RunState, "deckId" | "guided">, ante: number, round: RoundType): number {
  const guided = run.guided && ante === 1 ? GUIDED_TARGETS[round] : null;
  const { targetFactor, targetGrowth } = deckOf(run);
  return guided ?? Math.round((targetForRound(ante, round) * targetFactor * targetGrowth ** (ante - 1)) / 10) * 10;
}

/** The deck a win with this one opens, or null at the end of the ladder. */
export function deckAfter(id: DeckId): DeckDefinition | null {
  return DECKS[DECK_IDS.indexOf(id) + 1] ?? null;
}

/** The first deck is always open; every other needs a win with the one before. */
export function isDeckOpen(id: DeckId, cleared: readonly DeckId[]): boolean {
  const index = DECK_IDS.indexOf(id);
  return index === 0 || cleared.includes(id) || cleared.includes(DECK_IDS[index - 1]);
}

export function startingCards(deck: DeckDefinition): readonly GameCard[] {
  const cards = createNumberDeck();
  if (deck.suits.length === CARD_COLORS.length) return cards;
  const copies = CARD_COLORS.length / deck.suits.length;
  return Array.from({ length: copies }, (_, copy) => cards
    .filter(({ color }) => deck.suits.includes(color))
    .map((card) => (copy ? { ...card, id: `${card.id}-${copy + 1}` } : card))).flat();
}
