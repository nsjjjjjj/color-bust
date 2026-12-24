import type { GameCard, RunState } from "./types";

/**
 * Cards a first run is dealt, hand first and then the draws in order. Each deal
 * leaves one obvious good move, so the systems show themselves in play:
 *
 * Round 1: the only pair is red and blue, so the first hand reacts by itself and
 *   leaves embers and ice. The draw then offers two pairs that react with them.
 * Round 2: nothing pairs up, but four blues wait and the next draw is a fifth.
 */
const DEALS: Readonly<Record<number, readonly string[]>> = {
  1: [
    "green-2", "red-7", "yellow-4", "green-9", "blue-7", "red-0", "blue-5", "yellow-3",
    "yellow-9", "green-4", "red-5", "blue-3", "red-3", "green-5", "yellow-0", "blue-2",
  ],
  2: [
    "blue-1", "red-2", "blue-6", "green-5", "blue-3", "yellow-9", "blue-8", "green-0",
    "blue-9", "red-5", "blue-4", "yellow-2", "green-9", "red-9", "yellow-5", "blue-5",
  ],
};

/** Round from which a first run sees each part of the shop and table. */
export const GUIDED_OPENS = { starterCore: 2, deckWorkAndPacks: 2, catalyst: 3, voucher: 4 } as const;

/** Moves the scripted cards to the front of the shuffled deck, where dealing starts. */
export function guidedOrder(run: Pick<RunState, "guided" | "roundNumber">, shuffled: readonly GameCard[]): readonly GameCard[] {
  const script = run.guided ? DEALS[run.roundNumber] : undefined;
  if (!script) return shuffled;
  const byId = new Map(shuffled.map((card) => [card.id, card]));
  const first = script.flatMap((id) => byId.get(id) ?? []);
  // Drawing pops from the end of the pile.
  return [...shuffled.filter((card) => !first.includes(card)), ...first.reverse()];
}
