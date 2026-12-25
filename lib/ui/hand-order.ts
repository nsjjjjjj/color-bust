import type { CardColor, GameCard } from "../game/types";

export type HandSort = "rank" | "color";

const COLOR_ORDER: Readonly<Record<CardColor, number>> = {
  red: 0,
  blue: 1,
  green: 2,
  yellow: 3,
};

export function readHandSort(stored: unknown): HandSort | null {
  return stored === "rank" || stored === "color" ? stored : null;
}

/** The hand as shown: in deal order, or by the chosen sort, new cards included. */
export function sortHand(hand: readonly GameCard[], sort: HandSort | null): readonly GameCard[] {
  if (!sort) return hand;
  const byRank = (left: GameCard, right: GameCard) => left.rank - right.rank;
  const byColor = (left: GameCard, right: GameCard) => COLOR_ORDER[left.color] - COLOR_ORDER[right.color];
  const [first, second] = sort === "rank" ? [byRank, byColor] : [byColor, byRank];
  return [...hand].sort((left, right) => first(left, right) || second(left, right));
}
