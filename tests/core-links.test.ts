import assert from "node:assert/strict";
import test from "node:test";
import { coresLink, createPlayableRun, linkedCores, moveCore, playHand, sellJoker, startRound, JOKER_IDS, type CardColor, type GameCard, type JokerId, type RunState } from "../lib/game";
import { luckOf } from "../lib/game/luck";
import { calculateHandScore } from "../lib/game/scoring";
import { buildScoreEvents } from "../lib/game/score-events";

const card = (color: CardColor, rank: number, more: Partial<GameCard> = {}): GameCard => ({ id: `${color}-${rank}-${JSON.stringify(more)}`, color, rank: rank as GameCard["rank"], ...more });
const base = startRound(createPlayableRun("standard", "links", { deckId: "core" }));
const holding = (ids: readonly JokerId[], cards: readonly GameCard[], more: Partial<RunState> = {}): RunState => ({
  ...base,
  hand: [...cards, card("green", 9)],
  jokers: ids.map((jokerId, index) => ({ instanceId: `c${index}`, jokerId, acquiredRound: 1 })),
  ...more,
});
const score = (ids: readonly JokerId[], cards: readonly GameCard[], more?: Partial<RunState>) => calculateHandScore(holding(ids, cards, more), cards).breakdown;
const from = (ids: readonly JokerId[], cards: readonly GameCard[], id: JokerId, more?: Partial<RunState>) => score(ids, cards, more).appliedJokers.filter(({ sourceId }) => sourceId === id);

const reds = [card("red", 2), card("red", 2, { enhancement: undefined, coating: "gilt" })];

test("a card sent back burns again with everything it sets off", () => {
  assert.equal(from(["redline"], reds, "redline").length, 2);
  const pair = ["redline", "imp-stoker"] as const;
  assert.equal(from(pair, reds, "imp-stoker").length, 2);
  assert.equal(from(pair, reds, "redline").length, 4, "the heart answers to every burn");
  assert.deepEqual(from(["echo-bell"], reds, "echo-bell").map(({ sourceCardId }) => sourceCardId), [reds[0].id, reds[0].id]);
  assert.equal(from(["last-train"], reds, "last-train", { handsLeft: 3 }).length, 0);
  assert.equal(from(["last-train"], reds, "last-train", { handsLeft: 1 }).length, 2);
  assert.equal(from(["gilt-parrot"], reds, "gilt-parrot").length, 1);
});

test("reactions send cards to the cores as well", () => {
  const mixed = [card("red", 4), card("yellow", 4)];
  // An overcharge burns its second card again, and the piston does so once more.
  assert.equal(from(["storm-cat"], mixed, "storm-cat").length, 2);
  assert.equal(from(["storm-cat", "twin-piston"], mixed, "storm-cat").length, 3);
});

test("the steps shown add up to the score, card by card", () => {
  const cards = [card("red", 1), card("yellow", 1, { enhancement: "charged" }), card("blue", 1)];
  const ids = ["mirror-cog", "ember-fox", "imp-stoker", "maestro", "ringleader"] as const;
  const breakdown = score(ids, cards);
  const events = buildScoreEvents(breakdown, cards);
  assert.equal(events.filter(({ type }) => type === "aggregate-adjustment").length, 0);
  assert.equal(events.at(-1)!.total, breakdown.total);
  const again = events.findIndex((event) => event.again && event.sourceCardId === cards[1].id);
  const reaction = events.findIndex(({ type, sourceCardId }) => type === "reaction-effect" && sourceCardId === cards[1].id);
  assert.ok(reaction > 0 && again > reaction, "a card burns again after its reaction");
});

test("the mirror cog repeats the core to its right, wherever that moves", () => {
  assert.equal(from(["mirror-cog", "redline"], reds, "mirror-cog").length, 2);
  assert.equal(from(["redline", "mirror-cog"], reds, "mirror-cog").length, 0);
  assert.equal(from(["mirror-cog", "splash-mode"], reds, "mirror-cog").length, 0);
  const run = holding(["redline", "mirror-cog"], reds);
  const moved = moveCore(run, "c1", -1);
  assert.deepEqual(moved.jokers.map(({ jokerId }) => jokerId), ["mirror-cog", "redline"]);
  assert.throws(() => moveCore(moved, "c1", -1));
  // Dragged past several, it goes in between and the rest keep their order.
  const three = holding(["redline", "splash-mode", "mirror-cog"], reds);
  assert.deepEqual(moveCore(three, "c2", -2).jokers.map(({ instanceId }) => instanceId), ["c2", "c0", "c1"]);
  assert.deepEqual(moveCore(three, "c0", 2).jokers.map(({ instanceId }) => instanceId), ["c1", "c2", "c0"]);
  assert.throws(() => moveCore(three, "c0", 0));
  // What it copies keeps its own count.
  const engine = holding(["mirror-cog", "scrap-shark"], reds, { jokers: [{ instanceId: "a", jokerId: "mirror-cog", acquiredRound: 1 }, { instanceId: "b", jokerId: "scrap-shark", acquiredRound: 1, counter: 2 }] });
  const played = playHand(engine, reds.map(({ id }) => id));
  assert.deepEqual(played.breakdown.appliedJokers.map(({ multiplier }) => multiplier), [6, 6]);
  assert.deepEqual(played.state.jokers.map(({ counter }) => counter), [undefined, 2]);
});

test("cores that watch other cores", () => {
  assert.deepEqual(from(["redline", "maestro"], reds, "maestro").map(({ multiplier }) => multiplier), [2]);
  assert.equal(from(["ringleader", "redline", "moss-giant"], reds, "ringleader").length, 2);
  const sold = sellJoker(holding(["scrap-shark", "redline"], reds), "c1");
  assert.equal(sold.jokers[0].counter, 1);
});

test("held cards count twice under the owl", () => {
  assert.equal(from(["pocket-baron"], reds, "pocket-baron").length, 1);
  assert.equal(from(["pocket-baron", "night-owl"], reds, "pocket-baron").length, 2);
});

test("a growing card that burns again grows for it", () => {
  const cards = [card("red", 2, { coating: "growth" })];
  const run = holding(["imp-stoker"], cards, { target: 1e9 });
  const { state } = playHand({ ...run, deck: [...run.hand] }, [cards[0].id]);
  assert.equal(state.deck!.find(({ id }) => id === cards[0].id)!.coatingUses, 2);
});

test("links run both ways and name real partners", () => {
  for (const a of JOKER_IDS) for (const b of JOKER_IDS) assert.equal(coresLink(a, b), coresLink(b, a), `${a} ${b}`);
  assert.deepEqual(linkedCores("imp-stoker", ["redline", "gold-bullion", "zero-day"]), ["redline", "zero-day"]);
});

test("a round opened with one card copies or smashes it", () => {
  const one = card("red", 5);
  const run = (ids: readonly JokerId[], more: Partial<RunState> = {}) => {
    const held = holding(ids, [one], { target: 1e6, ...more });
    return { ...held, deck: [...held.deck!, ...held.hand] };
  };
  const doubled = run(["cell-doubler", "cell-vat"]);
  const after = playHand(doubled, [one.id]).state;
  assert.equal(after.deck!.length, doubled.deck.length + 1);
  assert.ok(after.hand.some(({ id, color, rank }) => id !== one.id && color === "red" && rank === 5));
  assert.equal(after.jokers[1].counter, 1);
  const smash = run(["demolition-hammer", "ash-collector"]);
  const smashed = playHand(smash, [one.id]).state;
  assert.ok(!smashed.deck!.some(({ id }) => id === one.id));
  assert.equal(smashed.roundIncome, 2);
  assert.equal(smashed.jokers[1].counter, 1);
  assert.equal(playHand({ ...smash, handHistory: ["pair"] }, [one.id]).state.deck!.length, smash.deck.length, "only the first hand");
});

test("the twin mirror looks at the leftmost core, even through the mirror cog", () => {
  assert.equal(from(["redline", "maestro", "twin-mirror"], reds, "twin-mirror").length, 2);
  assert.equal(from(["twin-mirror", "redline"], reds, "twin-mirror").length, 0);
  assert.equal(from(["mirror-cog", "redline", "twin-mirror"], reds, "twin-mirror").length, 2);
  assert.equal(from(["redline", "mirror-cog", "twin-mirror"], reds, "mirror-cog").length, 2);
});

test("cold cards left in the hand multiply, twice with the owl", () => {
  const more = { hand: [...reds, card("blue", 1), card("blue", 2)] };
  assert.equal(from(["frost-emperor"], reds, "frost-emperor", more).length, 2);
  assert.equal(from(["frost-emperor", "night-owl"], reds, "frost-emperor", more).length, 4);
});

test("luck comes at the promised odds, twice as often with the loaded gear", () => {
  const share = (jokers: readonly JokerId[]) => Array.from({ length: 900 }, (_, index) =>
    Number(luckOf({ seed: `s${index}`, actionLog: [], jokers: holding(jokers, reds).jokers })("roll", 3))).reduce((a, b) => a + b) / 900;
  assert.ok(Math.abs(share([]) - 1 / 3) < 0.05);
  assert.ok(Math.abs(share(["loaded-gear"]) - 2 / 3) < 0.05);
});

test("cores that hand out catalysts, grow on a one-hand round, or burst", () => {
  const won = (seed: string, ids: readonly JokerId[]) => playHand({ ...holding(ids, reds, { target: 1 }), seed }, reds.map(({ id }) => id)).state;
  assert.equal(won("a", ["critical-break"]).jokers[0].counter, 1);
  const burst = Array.from({ length: 300 }, (_, index) => won(`b${index}`, ["cracked-boiler"]).jokers.length).filter((left) => left === 0).length;
  assert.ok(burst > 25 && burst < 80, `${burst}`);
  const select = { ...createPlayableRun("standard", "rack"), catalysts: [], starterModChoices: [], jokers: holding(["medicine-rack"], reds).jokers };
  assert.equal(startRound(select).catalysts.length, 1);
});
