import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import test from "node:test";
import { activeBoss, isMutedBy } from "../lib/game/bosses";
import { CATALYSTS, FUSE_LINKS, VIAL_POISON } from "../lib/game/catalysts";
import { BOUNTY_COINS, COATING_IDS, SALVAGE_COINS, VOLATILE_USES } from "../lib/game/coatings";
import { JOKER_IDS, claimRoundReward, createRun, discardCards, playHand, previewHand, spendCatalyst } from "../lib/game/index";
import { POISON_PER_STAGE } from "../lib/game/reactions";
import { buildScoreEvents } from "../lib/game/score-events";
import type { CardColor, CoatingId, GameCard, JokerId, Residue, RunState } from "../lib/game/types";

const card = (id: string, rank: GameCard["rank"], color: CardColor, coating?: CoatingId): GameCard => ({ id, rank, color, ...(coating ? { coating } : {}) });

/** A table whose hand and deck hold just these cards plus a plain draw pile. */
function table(cards: readonly GameCard[], extra: Partial<RunState> = {}): RunState {
  const base = createRun({ seed: "traits" });
  const drawPile = base.drawPile.filter(({ id }) => !cards.some((item) => item.id === id));
  return { ...base, target: 1e9, hand: cards, drawPile, deck: [...cards, ...drawPile], ...extra };
}
const core = (jokerId: JokerId) => ({ instanceId: jokerId, jokerId, acquiredRound: 1 });
const pair = (left: CardColor, right: CardColor, coating?: CoatingId) => [card("a", 5, left), card("b", 5, right, coating)];
const play = (run: RunState, ids: readonly string[] = ["a", "b"]) => playHand(run, ids);
const filler = [card("f1", 0, "red"), card("f2", 1, "red"), card("f3", 2, "red"), card("f4", 3, "red"), card("f5", 4, "red"), card("f6", 8, "red")];

test("overcharge burns its second card again with everything on it", () => {
  const plain = previewHand(table(pair("red", "red")), ["a", "b"]);
  const run = table([card("a", 5, "red"), { ...card("b", 5, "yellow", "growth"), enhancement: "charged" }]);
  const hot = previewHand(run, ["a", "b"]);
  // Number 5, enhancement 25, and growth 6; the second burn has grown once more.
  assert.equal(hot.chips, plain.chips + 25 + 6 + (5 + 25 + 12));
});

test("steam draws one card more, and never past the hand's limit", () => {
  const run = table([...pair("red", "blue"), ...filler]);
  const { state, breakdown } = play(run);
  assert.equal(breakdown.aftermath?.draws, 1);
  assert.equal(state.hand.length, 9);
  // The extra card is not replaced once it is played.
  assert.equal(playHand({ ...state, residues: [] }, state.hand.filter(({ color }) => color === "red").slice(0, 2).map(({ id }) => id)).state.hand.length, 8);
  const genie = play({ ...run, jokers: [core("kettle-genie")] });
  assert.equal(genie.state.hand.length, 10);
  const full = previewHand({ ...run, hand: [...run.hand, ...["x", "y", "z"].map((id) => card(id, 8, "green"))], jokers: [core("kettle-genie")] }, ["a", "b"]);
  assert.equal(full.aftermath?.draws, 2, "the preview promises only what fits");
});

test("acid gives a discard back once a round, and the snail lifts the limit", () => {
  const cards = [...pair("yellow", "green"), card("c", 7, "yellow"), card("d", 7, "green"), ...filler];
  const run = table(cards);
  const first = play(run).state;
  assert.equal(first.discardsLeft, run.discardsLeft + 1);
  const quiet = { ...first, residues: [] };
  assert.equal(play(quiet, ["c", "d"]).state.discardsLeft, first.discardsLeft);
  assert.equal(play({ ...quiet, jokers: [core("acid-snail")] }, ["c", "d"]).state.discardsLeft, first.discardsLeft + 1);
});

test("poison stacks for later hands of the round only", () => {
  const run = table([...pair("red", "green"), card("c", 7, "red"), card("d", 7, "green"), ...filler]);
  const first = play(run);
  assert.equal(first.breakdown.appliedTable, undefined);
  assert.equal(first.state.poison, POISON_PER_STAGE);
  const second = playHand({ ...first.state, residues: [] }, ["c", "d"]);
  assert.equal(second.breakdown.appliedTable?.[0].chips, POISON_PER_STAGE);
  assert.equal(second.state.poison, POISON_PER_STAGE * 2);
  assert.equal(play({ ...run, target: 1 }).state.poison, 0);
  assert.equal(play({ ...run, jokers: [core("plague-rat")] }).state.poison, POISON_PER_STAGE * 3);
});

test("a chain bolt counts twice and fuses lengthen any chain", () => {
  const bolt = previewHand(table(pair("yellow", "blue")), ["a", "b"]);
  assert.equal(bolt.appliedReactions?.at(-1)?.chain, 2);
  const eel = previewHand(table(pair("yellow", "blue"), { jokers: [core("storm-eel")] }), ["a", "b"]);
  assert.equal(eel.appliedReactions?.at(-1)?.sourceId, "chain-burst");
  const fused = spendCatalyst(table(pair("red", "red"), { catalysts: ["chain-fuse"] }), "chain-fuse");
  assert.equal(previewHand(fused, ["a", "b"]).appliedReactions?.at(-1)?.chain, FUSE_LINKS);
});

test("crystals and settling coats stay in their slot until the round ends", () => {
  const run = table([...pair("green", "blue"), card("c", 2, "red"), card("d", 2, "red"), ...filler]);
  const { state, breakdown } = play(run);
  assert.deepEqual(breakdown.aftermath?.settled, [1]);
  const settled = (residues: readonly Residue[] = []) => residues.filter((item) => item.settled).map(({ slot, color }) => [slot, color]);
  assert.deepEqual(settled(state.residues), [[1, "blue"]]);
  const next = play(state, ["c", "d"]).state;
  assert.deepEqual(settled(next.residues), [[1, "blue"]], "a later card does not wash it away");
  assert.deepEqual(settled(play({ ...state, residues: [{ slot: 0, color: "red", settled: true }] }, ["c", "d"]).state.residues)[0], [0, "red"]);
  const kept = play(table([...pair("red", "blue", "settling"), ...filler], { residues: [{ slot: 1, color: "green", settled: true }] })).state;
  assert.deepEqual(settled(kept.residues), [[1, "green"]], "a hard slot takes no other colour");
  assert.deepEqual(play({ ...run, target: 1 }).state.residues, []);
  assert.deepEqual(settled(play(table([...pair("red", "red", "settling")])).state.residues), [[1, "red"]]);
});

test("each coating pays at its own moment", () => {
  const plain = table([...pair("red", "red"), ...filler]);
  const total = (run: RunState) => previewHand(run, ["a", "b"]).total;
  const coat = (id: string, coating: CoatingId): RunState => {
    const paint = `coat-${coating}` as const;
    return spendCatalyst({ ...plain, catalysts: [paint] }, paint, [id]);
  };
  const base = previewHand(plain, ["a", "b"]);
  assert.equal(previewHand(coat("f1", "gilt"), ["a", "b"]).coinGain, 1);
  assert.equal(previewHand(coat("a", "gilt"), ["a", "b"]).coinGain, 0);
  assert.equal(total(coat("f1", "heatsink")), Math.floor(base.total * 1.2));
  assert.equal(total(coat("a", "volatile")), Math.floor(base.total * 1.5));
  assert.equal(previewHand(coat("a", "rekindle"), ["a", "b"]).chips, base.chips + 5);

  const bounty = { ...coat("a", "bounty"), target: 1 };
  assert.equal(play(bounty).state.pendingReward!.modIncome, play({ ...plain, target: 1 }).state.pendingReward!.modIncome + BOUNTY_COINS);
  assert.equal(discardCards(coat("a", "salvage"), ["a"]).roundIncome, SALVAGE_COINS);

  // Only scoring cards react; a conductive one makes its reactions count for one more link.
  const kicker = table([card("a", 9, "red"), card("k", 1, "blue", "conductive")]);
  assert.equal(previewHand(kicker, ["a", "k"]).appliedReactions?.length ?? 0, 0);
  const wired = previewHand(table(pair("red", "green", "conductive")), ["a", "b"]);
  assert.equal(wired.appliedReactions?.[0].chain, 2);

  const triggered = previewHand(table(pair("red", "green", "trigger")), ["a", "b"]);
  assert.equal(triggered.appliedReactions?.[0].chips, 9);
});

test("a coating stays on the card for the run, and counting ones wear", () => {
  const run = spendCatalyst(table([...pair("red", "red"), ...filler], { catalysts: ["coat-volatile"] }), "coat-volatile", ["a"]);
  assert.equal(run.deck?.find(({ id }) => id === "a")?.coating, "volatile");
  const worn = play(run).state;
  assert.equal(worn.deck!.find(({ id }) => id === "a")!.coatingUses, 1);
  assert.equal(worn.discardPile.find(({ id }) => id === "a")!.coatingUses, 1);

  const last = { ...run, hand: run.hand.map((item) => (item.id === "a" ? { ...item, coatingUses: VOLATILE_USES - 1 } : item)) };
  const broken = play(last).state;
  const left = [...broken.hand, ...broken.drawPile, ...broken.discardPile];
  assert.ok(![...left, ...broken.deck!].some(({ id }) => id === "a"));
  assert.equal(left.length, run.deck!.length - 1);
  assert.equal(broken.hand.length, 8, "the hand still fills up");

  const grown = play(table([...pair("red", "red", "growth"), ...filler])).state;
  assert.equal(grown.deck!.find(({ id }) => id === "b")!.coatingUses, 1);
  const cleared = claimRoundReward(play(table([...pair("red", "red", "growth")], { target: 1 })).state);
  assert.equal(cleared.deck!.find(({ id }) => id === "b")!.coating, "growth");
});

test("an overcharge wears its card as often as it burns it", () => {
  const cards = (coating: CoatingId, coatingUses = 0) => [card("a", 5, "red"), { ...card("b", 5, "yellow", coating), coatingUses }, ...filler];
  const grown = play(table(cards("growth")));
  assert.equal(grown.state.deck!.find(({ id }) => id === "b")!.coatingUses, 2);
  const fresh = previewHand(table(cards("volatile")), ["a", "b"]).total;
  assert.ok(previewHand(table(cards("volatile", VOLATILE_USES - 1)), ["a", "b"]).total < fresh, "the last use cannot pay twice");
  assert.ok(!play(table(cards("volatile", VOLATILE_USES - 2))).state.deck!.some(({ id }) => id === "b"));
});

test("a coat wearing keeps the deck card's own colour", () => {
  const run = table([...pair("red", "red", "growth"), ...filler]);
  const dyed = { ...run, hand: run.hand.map((item) => (item.id === "b" ? { ...item, color: "blue" as const } : item)) };
  const after = play(dyed).state.deck!.find(({ id }) => id === "b")!;
  assert.equal(after.color, "red");
  assert.equal(after.coatingUses, 1);
});

test("a silenced card's coating pays nothing", () => {
  const seed = Array.from({ length: 200 }, (_, index) => `mute-${index}`).find((item) => activeBoss({ seed: item, ante: 1, round: "boss" })?.bossId === "mute-queen")!;
  const run = table([...pair("red", "red"), ...filler], { seed, ante: 1, round: "boss" });
  const color = activeBoss(run)!.mutedColor!;
  const salvage = card("s", 0, color, "salvage");
  const bounty = card("s", 0, color, "bounty");
  assert.ok(isMutedBy(activeBoss(run), salvage));
  assert.equal(discardCards({ ...run, hand: [salvage, ...filler] }, ["s"]).roundIncome ?? 0, run.roundIncome ?? 0);
  const won = (item: GameCard) => play({ ...run, target: 1, hand: [item, ...filler] }, ["s", "f6"]).state.pendingReward!.modIncome;
  assert.equal(won(bounty), won({ ...bounty, coating: undefined }));
});

test("a vial poisons every hand left in the round", () => {
  const run = spendCatalyst(table(pair("red", "red"), { catalysts: ["venom-vial"], ante: 3 }), "venom-vial");
  assert.equal(previewHand(run, ["a", "b"]).appliedTable?.[0].chips, VIAL_POISON * 3);
});

test("reaction cores answer the reactions they name", () => {
  const with_ = (id: JokerId, cards: readonly GameCard[], extra: Partial<RunState> = {}) => {
    const run = table(cards, extra);
    const ids = cards.slice(0, 2).map((item) => item.id);
    return [previewHand(run, ids), previewHand({ ...run, jokers: [core(id)] }, ids)] as const;
  };
  const ratio = ([without, held]: readonly [{ total: number }, { total: number }]) => held.total / without.total;
  const near = (value: number, expected: number, id: string) => assert.ok(Math.abs(value - expected) < 0.02, `${id}: ${value}`);
  near(ratio(with_("thunder-bull", pair("red", "yellow"))), 1.5, "thunder-bull");
  near(ratio(with_("thunder-bull", pair("red", "blue"))), 1, "thunder-bull without overcharge");
  near(ratio(with_("still-monk", pair("red", "red"))), 1.5, "still-monk");
  near(ratio(with_("still-monk", pair("red", "blue"))), 1, "still-monk after a reaction");
  near(ratio(with_("prism-moth", pair("red", "blue"), { seenReactions: ["overcharge"] })), 1.4, "prism-moth");
  near(ratio(with_("ash-golem", pair("red", "red"), { residues: [{ slot: 0, color: "blue" }, { slot: 1, color: "green" }] })), 1.25 ** 2, "ash-golem");
  near(ratio(with_("wax-fairy", pair("red", "red", "bounty"))), 1.25, "wax-fairy");
  const [without, hound] = with_("spark-hound", pair("red", "blue"));
  assert.equal(hound.chips, without.chips + 15);
  const [cold, settled] = with_("crystal-hedgehog", pair("red", "red"), { residues: [{ slot: 4, color: "blue", settled: true }] });
  assert.equal(settled.multiplier, cold.multiplier + 4);
  const glutton = play(table(pair("red", "blue"), { jokers: [core("reaction-glutton")] })).state;
  assert.equal(glutton.jokers[0].counter, 2);
});

test("the shown steps of every coating and core add up to the engine's score", () => {
  const coatings: (CoatingId | undefined)[] = [undefined, ...COATING_IDS];
  for (const jokerId of JOKER_IDS) {
    for (const [index, coating] of coatings.entries()) {
      const cards = [card("a", 6, "red", coating), card("b", 6, "yellow", coatings[(index + 3) % coatings.length]), card("c", 6, "green", "conductive"), card("d", 6, "blue"), card("h", 2, "blue", "heatsink")];
      const run = table(cards, { jokers: [core(jokerId)], poison: 8, residues: [{ slot: 0, color: "blue", settled: true }] });
      const breakdown = previewHand(run, ["a", "b", "c", "d"]);
      const steps = buildScoreEvents(breakdown, cards.slice(0, 4));
      assert.equal(steps.at(-1)!.total, breakdown.total);
      const fixes = steps.filter(({ type, sourceEffectId }) => type === "aggregate-adjustment" && sourceEffectId !== "score-total");
      assert.deepEqual(fixes, [], `${jokerId} with ${coating}`);
    }
  }
});

test("every core and coating catalyst has art", () => {
  const missing = [
    ...JOKER_IDS.map((id) => `mods/${id}`),
    ...Object.keys(CATALYSTS).map((id) => `catalysts/${id}`),
    ...COATING_IDS.map((id) => `coatings/${id}`),
  ].filter((name) => !existsSync(new URL(`../public/art/${name}.png`, import.meta.url)));
  assert.deepEqual(missing, []);
});
