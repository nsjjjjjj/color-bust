import assert from "node:assert/strict";
import test from "node:test";

import type { GameCard } from "../lib/game/types";
import { readHandSort, sortHand } from "../lib/ui/hand-order";

const cards = [
  { id: "blue-7", color: "blue", rank: 7 },
  { id: "red-2", color: "red", rank: 2 },
  { id: "green-4", color: "green", rank: 4 },
  { id: "yellow-1", color: "yellow", rank: 1 },
] satisfies readonly GameCard[];
const ids = (hand: readonly GameCard[]) => hand.map(({ id }) => id);

test("a hand without a sort keeps its deal order", () => {
  assert.deepEqual(ids(sortHand(cards, null)), ids(cards));
});

test("cards drawn later take their place in the chosen sort", () => {
  assert.deepEqual(ids(sortHand(cards, "rank")), ["yellow-1", "red-2", "green-4", "blue-7"]);
  const drawn = { id: "red-3", color: "red", rank: 3 } satisfies GameCard;
  const next = [cards[0], cards[2], cards[3], drawn];
  assert.deepEqual(ids(sortHand(next, "rank")), ["yellow-1", "red-3", "green-4", "blue-7"]);
  assert.deepEqual(ids(sortHand(next, "color")), ["red-3", "blue-7", "green-4", "yellow-1"]);
});

test("a stored sort of any other shape counts as none", () => {
  assert.deepEqual(["rank", "color", "size", null, 3].map(readHandSort), ["rank", "color", null, null, null]);
});
