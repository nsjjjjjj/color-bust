import assert from "node:assert/strict";
import test from "node:test";
import { createPlayableRun, type CardColor, type GameCard, type RunState } from "../lib/game";
import { bestTable, planReactions, reactionHints, type Table } from "../lib/game/plan";
import { calculateHandScore } from "../lib/game/scoring";

const card = (id: string, rank: GameCard["rank"], color: CardColor): GameCard => ({ id, rank, color });
const [r5, y5, b5, g3, y2] = [card("r5", 5, "red"), card("y5", 5, "yellow"), card("b5", 5, "blue"), card("g3", 3, "green"), card("y2", 2, "yellow")];
const run = (extra: Partial<RunState> = {}): RunState => ({ ...createPlayableRun("standard", "plan"), hand: [r5, y5, b5, g3, y2], ...extra });
const table = (...cards: (GameCard | null)[]): Table => Array.from({ length: 5 }, (_, slot) => cards[slot] ?? null);
const scoreOf = (state: RunState, laid: Table) =>
  calculateHandScore(state, laid.filter((item) => item !== null), laid.flatMap((item, slot) => (item ? [slot] : []))).breakdown;

test("the plan tells the reactions the hand will be scored with", () => {
  const state = run({ residues: [{ slot: 1, color: "blue" }] });
  const laid = table(r5, y5, b5);
  const plan = planReactions(state, laid);
  const scored = scoreOf(state, laid).appliedReactions!;
  assert.deepEqual(plan.reactions, scored.filter(({ sourceId }) => sourceId !== "chain-burst"));
  assert.equal(plan.chain, 5);
  assert.equal(plan.burst?.xMultiplier, 1.2);
  assert.deepEqual(planReactions(state, table()).reactions, []);
});

test("hand cards tell only what they add from the next empty place", () => {
  const hints = reactionHints(run(), table(r5));
  assert.deepEqual(hints.get("y5")?.map(({ sourceId }) => sourceId), ["overcharge"]);
  assert.equal(hints.has("y2"), false, "a card outside the pattern does not react");
  assert.equal(hints.has("r5"), false);
  assert.equal(reactionHints(run(), table(r5, y5, b5, g3, y2)).size, 0);
});

test("the best table keeps the cards and never scores less on pattern and reactions", () => {
  const state = run({ residues: [{ slot: 4, color: "blue" }] });
  const laid = table(r5, y5);
  const best = bestTable(state, laid);
  assert.deepEqual(best.filter(Boolean).map((item) => item!.id).sort(), ["r5", "y5"]);
  assert.ok(scoreOf(state, best).total > scoreOf(state, laid).total);
  assert.ok(best[4], "a card moves onto the residue");
  assert.equal(bestTable(state, best), best, "nothing moves twice");
});

test("the best table leaves cores, catalysts, trophies, and coatings to the player", () => {
  const plain = run({ residues: [{ slot: 4, color: "blue" }] });
  const laid = table(r5, y5, b5, g3);
  const expected = bestTable(plain, laid).map((item) => item?.id ?? null);
  const jokers = (["combo-compiler", "last-commit", "reaction-glutton", "redline"] as const).map((jokerId, index) => ({ instanceId: `j-${index}`, jokerId, acquiredRound: 1 }));
  const rich: RunState = { ...plain, jokers, charged: ["chain-fuse"] };
  assert.deepEqual(bestTable(rich, laid).map((item) => item?.id ?? null), expected);
  const coated = table({ ...r5, coating: "trigger" }, { ...y5, coating: "conductive" }, b5, g3);
  const best = bestTable(plain, coated);
  assert.deepEqual(best.map((item) => item?.id ?? null), expected);
  assert.equal(best.find((item) => item?.id === "r5")?.coating, "trigger", "the cards themselves stay as they are");
});
