import assert from "node:assert/strict";
import test from "node:test";
import {
  DECKS,
  HEAT_LEVELS,
  MAX_HEAT,
  RunReplayError,
  chooseStarterMod,
  claimRoundReward,
  createPlayableRun,
  deckAfter,
  deckOf,
  discardCards,
  isDeckOpen,
  leaveShop,
  playHand,
  previewHand,
  startRound,
  targetFor,
  verifyFinishedRun,
  type DeckId,
  type GameCard,
  type RunState,
} from "../lib/game/index";
import { guideCue } from "../lib/ui/guide-cue";
import { ownedOf } from "../lib/ui/collection";
import { NEW_PROGRESS, mergeProgress, openHeat, progressAfter, readProgress } from "../lib/ui/progress";

const open = (deckId: DeckId, seed = "decks") => startRound(createPlayableRun("standard", seed, { deckId }));
const total = (run: RunState, cards: readonly GameCard[]) =>
  previewHand({ ...run, hand: cards }, cards.map(({ id }) => id)).total;

test("every deck deals forty unique cards under its own limits", () => {
  for (const deck of DECKS) {
    const run = open(deck.id);
    assert.equal(run.deck!.length, 40);
    assert.equal(new Set(run.deck!.map(({ id }) => id)).size, 40, deck.id);
    assert.equal(run.hand.length, deck.handSize);
    assert.equal(run.target, targetFor(run, 1, "small"));
    if (deck.id !== "collapse") assert.deepEqual([run.handsLeft, run.discardsLeft], [deck.hands, deck.discards]);
    assert.equal(deck.id === "core", deck.penalty === null);
  }
  assert.deepEqual(new Set(open("twin").deck!.map(({ color }) => color)), new Set(["red", "blue"]));
});

test("deck traits change scores and goals the way they say", () => {
  const pair: GameCard[] = [{ id: "a", rank: 5, color: "red" }, { id: "b", rank: 5, color: "blue" }];
  const base = total(open("core"), pair);
  assert.ok(Math.abs(total(open("glass"), pair) - base * 1.7) < 2);
  assert.ok(total(open("surge"), pair) > base);
  assert.ok(targetFor({ deckId: "collapse" }, 5, "boss") > targetFor({ deckId: "core" }, 5, "boss") * 2);
  assert.equal(targetFor({}, 3, "boss"), 9500, "runs from before decks keep the plain goals");
});

test("each win opens the next deck and progress survives odd stored values", () => {
  assert.ok(isDeckOpen("core", []));
  assert.ok(!isDeckOpen("coolant", []));
  assert.ok(isDeckOpen("coolant", ["core"]));
  assert.equal(deckAfter("collapse"), null);

  const run = open("core");
  const started = progressAfter(NEW_PROGRESS, run);
  assert.deepEqual([started.collected, started.cleared], [["catalyst:low-pulse"], []]);
  assert.equal(progressAfter(started, run), started);
  const won = progressAfter(NEW_PROGRESS, { ...run, phase: "won", ante: 5 });
  assert.deepEqual([won.cleared, won.unlockedBy], [["core"], run.runId]);
  assert.equal(progressAfter(won, { ...run, runId: "later", phase: "won", ante: 5 }), won, "a second win announces nothing");
  assert.deepEqual(progressAfter(NEW_PROGRESS, { ...run, mode: "endless", ante: 6 }).cleared, ["core"]);
  assert.deepEqual(readProgress(null), NEW_PROGRESS);
  assert.deepEqual(readProgress({ cleared: ["core", "nope"], lastDeck: 3, guideDone: "yes" }).cleared, ["core"]);

  const taught = progressAfter(NEW_PROGRESS, { ...run, guided: true, ante: 2 });
  assert.equal(taught.guideDone, true);
  const again = { ...taught, guideDone: false };
  assert.equal(progressAfter(again, { ...run, guided: true, ante: 2 }), again, "the same run cannot end a replayed guide");
});

test("each heat level adds one rule, and beating it opens the next", () => {
  const plain = deckOf({ deckId: "core" });
  const hot = deckOf({ deckId: "core", heat: MAX_HEAT });
  assert.deepEqual([hot.startingCoins, hot.discards, hot.priceFactor], [5, plain.discards - 1, 1.25]);
  assert.ok(targetFor({ deckId: "core", heat: 5 }, 5, "boss") > targetFor({ deckId: "core", heat: 4 }, 5, "boss"));
  assert.equal(HEAT_LEVELS.length, MAX_HEAT);

  assert.equal(openHeat(NEW_PROGRESS, "core"), 0);
  const run = startRound(createPlayableRun("standard", "heat", { deckId: "core", heat: 1 }));
  assert.equal(run.coins, 5);
  const first = progressAfter(NEW_PROGRESS, { ...run, heat: undefined, phase: "won", ante: 5 });
  assert.equal(openHeat(first, "core"), 1);
  const second = progressAfter(first, { ...run, runId: "hotter", phase: "won", ante: 5 });
  assert.deepEqual([openHeat(second, "core"), second.unlockedBy], [2, "hotter"]);
  assert.deepEqual(readProgress(JSON.parse(JSON.stringify(second))), second);
  assert.deepEqual(mergeProgress(NEW_PROGRESS, second).heat, { core: 1 });
  assert.deepEqual(readProgress({ heat: { core: 99, coolant: "x", nope: 2 } }).heat, { core: MAX_HEAT });
});

test("the collection keeps everything ever held, from every device", () => {
  const run = open("core");
  const held = { ...run, jokers: [{ instanceId: "a", jokerId: "chain-dragon" as const, acquiredRound: 1 }], catalysts: ["coat-gilt" as const], vouchers: ["interest" as const], trophies: [{ bossId: "fog-widow" as const }] };
  const known = progressAfter(NEW_PROGRESS, held);
  assert.deepEqual(ownedOf(known.collected, "core"), ["chain-dragon"]);
  assert.deepEqual(ownedOf(known.collected, "coating"), ["coat-gilt"]);
  assert.equal(known.collected.length, 4);
  assert.equal(progressAfter(known, run).collected.length, 5, "a sold core stays known");
  assert.equal(mergeProgress(known, progressAfter(NEW_PROGRESS, run)).collected.length, 5);
  assert.deepEqual(readProgress({ collected: ["core:chain-dragon", "core:nope", 4] }).collected, ["core:chain-dragon"]);
});

test("the half-pay deck keeps back half of every receipt", () => {
  const pay = (deckId: DeckId) => {
    const run = { ...open(deckId), target: 1 };
    return playHand(run, [run.hand[0].id]).state.pendingReward!;
  };
  const [full, half] = [pay("core"), pay("scrap")];
  assert.equal(full.incomeCut, undefined);
  assert.equal(half.total, Math.ceil((half.total + half.incomeCut!) / 2));
});

/** Follows only what the cues point at, as a new player would. */
test("a guided first stage teaches one thing per round and can be won by its cues", () => {
  let run = createPlayableRun("standard", "guide", { guided: true });
  assert.equal(run.starterModChoices?.length, 0);
  assert.equal(run.catalysts.length, 0);

  run = startRound(run);
  const first = guideCue(run, []);
  assert.deepEqual([...first.pick!].sort(), ["blue-7", "red-7"]);
  assert.equal(guideCue(run, first.pick!).button, "play");
  assert.equal(guideCue(run, ["green-2"]).pick, undefined, "another choice silences the cue");
  const reacted = playHand(run, first.pick!);
  assert.equal(reacted.breakdown.appliedReactions?.length, 1);
  run = reacted.state;
  assert.ok(guideCue(run, []).line);
  const chained = playHand(run, ["yellow-9", "green-9", "yellow-4", "green-4"]);
  assert.ok(chained.breakdown.appliedReactions?.some(({ sourceId }) => sourceId === "chain-burst"));
  assert.equal(chained.state.phase, "reward");

  run = claimRoundReward(chained.state);
  assert.ok(run.shop!.offers.every(({ kind }) => kind === "joker" || kind === "hand-upgrade"));
  run = leaveShop(run);
  assert.equal(run.starterModChoices?.length, 3);
  run = startRound(chooseStarterMod(run, run.starterModChoices![0]));
  const junk = guideCue(run, []).drop!;
  assert.equal(guideCue(run, junk).button, "discard");
  run = discardCards(run, junk);
  const blues = guideCue(run, []).pick!;
  const flush = playHand(run, blues);
  assert.equal(flush.breakdown.handType, "flush");
  run = flush.state;
  assert.ok(run.score > run.target * 0.8);

  // The third round hands over the first catalyst.
  while (run.phase === "playing") run = playHand(run, [...run.hand.slice(0, 5).map(({ id }) => id)]).state;
  assert.equal(run.phase, "reward");
  run = leaveShop(claimRoundReward(run));
  run = startRound(run);
  assert.deepEqual([run.round, run.roundNumber, run.catalysts.length], ["big", 3, 1]);
  assert.equal(guideCue(run, []).button, "catalyst");
  assert.deepEqual(guideCue({ ...run, ante: 2 }, []), {});
});

test("replays need the deck and guide a run really used", () => {
  const lose = (deckId: DeckId, guided: boolean) => {
    let run = createPlayableRun("standard", "replay-deck", { deckId, guided });
    if (run.starterModChoices?.length) run = chooseStarterMod(run, null);
    run = startRound(run);
    while (run.phase === "playing") run = playHand(run, [run.hand[0].id]).state;
    return run;
  };
  const heated = startRound(chooseStarterMod(createPlayableRun("standard", "hot", { deckId: "core", heat: 3 }), null));
  assert.throws(() => verifyFinishedRun({ ...heated, heat: 9 }), /Unknown heat/);
  for (const run of [...DECKS.map(({ id }) => lose(id, false)), lose("core", true)]) {
    assert.equal(run.phase, "lost");
    assert.equal(verifyFinishedRun(JSON.parse(JSON.stringify(run))).score, run.stats.totalScore);
  }
  const twin = lose("twin", false);
  assert.throws(() => verifyFinishedRun({ ...twin, deckId: "core" }), RunReplayError);
  assert.throws(() => verifyFinishedRun({ ...twin, deckId: "gift" }), RunReplayError);
  assert.throws(() => verifyFinishedRun({ ...twin, guided: true }), RunReplayError);
});

test("a save from before catalysts, or with a retired one, still opens", () => {
  const old = { ...open("core"), catalysts: undefined, vouchers: undefined, trophies: undefined } as unknown as RunState;
  assert.doesNotThrow(() => progressAfter(NEW_PROGRESS, old));
  const retired = { ...open("core"), catalysts: ["no-such-card"] } as unknown as RunState;
  assert.deepEqual(progressAfter(NEW_PROGRESS, retired).collected, []);
});
