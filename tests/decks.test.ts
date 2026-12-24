import assert from "node:assert/strict";
import test from "node:test";
import {
  DECKS,
  RunReplayError,
  chooseStarterMod,
  claimRoundReward,
  createPlayableRun,
  deckAfter,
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
import { NEW_PROGRESS, progressAfter, readProgress } from "../lib/ui/progress";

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
  assert.ok(Math.abs(total(open("glass"), pair) - base * 1.5) < 2);
  assert.ok(total(open("surge"), pair) > base);
  assert.ok(targetFor({ deckId: "collapse" }, 5, "boss") > targetFor({ deckId: "core" }, 5, "boss") * 5);
  assert.equal(targetFor({}, 3, "boss"), 6900, "runs from before decks keep the plain goals");
});

test("each win opens the next deck and progress survives odd stored values", () => {
  assert.ok(isDeckOpen("core", []));
  assert.ok(!isDeckOpen("coolant", []));
  assert.ok(isDeckOpen("coolant", ["core"]));
  assert.equal(deckAfter("collapse"), null);

  const run = open("core");
  assert.equal(progressAfter(NEW_PROGRESS, run), NEW_PROGRESS);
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

/** Follows only what the cues point at, as a new player would. */
test("a guided first stage teaches one thing per round and can be won by its cues", () => {
  let run = createPlayableRun("standard", "guide", { guided: true });
  assert.equal(run.starterModChoices?.length, 0);
  assert.equal(run.communityUno.length, 0);

  run = startRound(run);
  const first = guideCue(run, [], false);
  assert.deepEqual([...first.pick!].sort(), ["blue-7", "red-7"]);
  assert.equal(guideCue(run, first.pick!, false).button, "play");
  assert.equal(guideCue(run, ["green-2"], false).pick, undefined, "another choice silences the cue");
  const reacted = playHand(run, first.pick!);
  assert.equal(reacted.breakdown.appliedReactions?.length, 1);
  run = reacted.state;
  assert.ok(guideCue(run, [], false).line);
  const chained = playHand(run, ["yellow-9", "green-9", "yellow-4", "green-4"]);
  assert.ok(chained.breakdown.appliedReactions?.some(({ sourceId }) => sourceId === "chain-burst"));
  assert.equal(chained.state.phase, "reward");

  run = claimRoundReward(chained.state);
  assert.ok(run.shop!.offers.every(({ kind }) => kind === "joker" || kind === "hand-upgrade"));
  run = leaveShop(run);
  assert.equal(run.starterModChoices?.length, 3);
  run = startRound(chooseStarterMod(run, run.starterModChoices![0]));
  const junk = guideCue(run, [], false).drop!;
  assert.equal(guideCue(run, junk, false).button, "discard");
  run = discardCards(run, junk);
  const blues = guideCue(run, [], false).pick!;
  const flush = playHand(run, blues);
  assert.equal(flush.breakdown.handType, "flush");
  run = flush.state;
  assert.ok(run.score > run.target * 0.8);

  // The third round hands over the first catalyst.
  while (run.phase === "playing") run = playHand(run, [...run.hand.slice(0, 5).map(({ id }) => id)]).state;
  assert.equal(run.phase, "reward");
  run = leaveShop(claimRoundReward(run));
  run = startRound(run);
  assert.deepEqual([run.round, run.roundNumber, run.communityUno.length], ["big", 3, 1]);
  assert.equal(guideCue(run, [], false).button, "catalyst");
  assert.deepEqual(guideCue({ ...run, ante: 2 }, [], false), {});
});

test("replays need the deck and guide a run really used", () => {
  const lose = (deckId: DeckId, guided: boolean) => {
    let run = createPlayableRun("standard", "replay-deck", { deckId, guided });
    if (run.starterModChoices?.length) run = chooseStarterMod(run, null);
    run = startRound(run);
    while (run.phase === "playing") run = playHand(run, [run.hand[0].id]).state;
    return run;
  };
  for (const run of [...DECKS.map(({ id }) => lose(id, false)), lose("core", true)]) {
    assert.equal(run.phase, "lost");
    assert.equal(verifyFinishedRun(JSON.parse(JSON.stringify(run))).score, run.stats.totalScore);
  }
  const twin = lose("twin", false);
  assert.throws(() => verifyFinishedRun({ ...twin, deckId: "core" }), RunReplayError);
  assert.throws(() => verifyFinishedRun({ ...twin, deckId: "gift" }), RunReplayError);
  assert.throws(() => verifyFinishedRun({ ...twin, guided: true }), RunReplayError);
});
