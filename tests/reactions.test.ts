import assert from "node:assert/strict";
import test from "node:test";
import { bossForStage } from "../lib/game/bosses";
import { CATALYSTS, CATALYST_SLOTS, catalystBlock } from "../lib/game/catalysts";
import {
  CARD_COLORS,
  GameRuleError,
  JOKER_SLOT_LIMIT,
  REACTIONS,
  RunReplayError,
  VOUCHER_PRICE,
  buyShopOffer,
  chooseStarterMod,
  claimRoundReward,
  createPlayableRun,
  createRun,
  discardCards,
  leaveShop,
  nextRound,
  playHand,
  previewHand,
  reactionBetween,
  replayRun,
  rerollShop,
  sellJoker,
  skipRound,
  startRound,
  takePackChoices,
  spendCatalyst,
  verifyFinishedRun,
  type CardColor,
  type GameCard,
  type RunState,
  type ShopOffer,
} from "../lib/game";
import { bestChainLength, overflowPairs, reactionsFor, residuesAfter } from "../lib/game/reactions";
import { buildScoreEvents, isBlast } from "../lib/game/score-events";

const card = (id: string, rank: GameCard["rank"], color: CardColor): GameCard => ({ id, rank, color });
const ids = (cards: readonly GameCard[]) => new Set(cards.map(({ id }) => id));
const names = (cards: readonly GameCard[], extra = {}) =>
  reactionsFor({ playedCards: cards, scoringIds: ids(cards), ...extra }).map(({ reaction }) => reaction.id);

test("every pair of different suits has exactly one reaction", () => {
  for (const left of CARD_COLORS) {
    for (const right of CARD_COLORS) {
      assert.equal(Boolean(reactionBetween(left, right)), left !== right);
      assert.equal(reactionBetween(left, right), reactionBetween(right, left));
    }
  }
  assert.equal(REACTIONS.length, 6);
});

test("order decides which neighbours react, each kind once, and muted cards break the chain", () => {
  const [r, b, r2, y] = [card("r", 1, "red"), card("b", 1, "blue"), card("r2", 1, "red"), card("y", 1, "yellow")];
  assert.deepEqual(names([r, b, r2]), ["steam-burst"]);
  assert.deepEqual(names([r, b, y]), ["steam-burst", "chain-bolt"]);
  assert.deepEqual(names([b, r, y]), ["steam-burst", "overcharge"]);
  assert.deepEqual(names([r, b, y], { isMuted: (item: GameCard) => item.color === "blue" }), []);
  assert.deepEqual(reactionsFor({ playedCards: [r, b, y], scoringIds: new Set(["r", "y"]) }).map(({ reaction }) => reaction.id), ["overcharge"]);
});

test("the last scoring cards leave residues that react with the next card in that slot", () => {
  const first = [card("a", 3, "red"), card("b", 3, "red"), card("c", 3, "blue")];
  const residues = residuesAfter({ playedCards: first, scoringIds: ids(first) });
  assert.deepEqual(residues, [{ slot: 1, color: "red" }, { slot: 2, color: "blue" }]);

  const next = [card("d", 5, "green"), card("e", 5, "green"), card("f", 5, "green")];
  const triggered = reactionsFor({ playedCards: next, scoringIds: ids(next), residues });
  assert.deepEqual(triggered.map(({ reaction, slot }) => [reaction.id, slot]), [["toxic-blast", 1], ["crystallize", 2]]);

  const run: RunState = { ...createRun({ seed: "residue" }), hand: first, target: 1_000_000 };
  const played = playHand(run, ["a", "b", "c"]).state;
  assert.deepEqual(played.residues, residues);
});

test("a card burned past an empty place meets the residue of its own place", () => {
  const hand = [card("a", 3, "red"), card("b", 3, "green"), card("c", 8, "blue")];
  const run: RunState = { ...createRun({ seed: "gap" }), hand, target: 1_000_000, residues: [{ slot: 1, color: "blue", settled: true }, { slot: 4, color: "yellow", settled: true }] };
  const close = playHand(run, ["a", "b"]).breakdown.appliedReactions!.map(({ sourceId }) => sourceId);
  const apart = playHand(run, ["a", "b"], [0, 4]);
  assert.ok(close.includes("crystallize"));
  assert.ok(apart.breakdown.appliedReactions!.every(({ sourceId }) => sourceId !== "crystallize"), "place 2 was skipped");
  assert.ok(apart.breakdown.appliedReactions!.length > 1, "the gap parts no neighbours, and place 5 reacts too");
  assert.deepEqual(apart.state.residues!.map(({ slot }) => slot).sort(), [0, 1, 4], "the skipped residue stays");
  assert.deepEqual(playHand(run, ["a", "b"], [0, 1]).breakdown, playHand(run, ["a", "b"]).breakdown);
  for (const slots of [[0], [1, 0], [0, 0], [0, 5], [-1, 0], [0, 1.5]]) assert.throws(() => playHand(run, ["a", "b"], slots), GameRuleError);
});

test("a run with skipped places replays to the same score", () => {
  let run = createPlayableRun("standard", "gaps", { deckId: "core" });
  if (run.phase === "select") run = startRound(run);
  while (run.phase === "playing") run = playHand(run, run.hand.slice(0, 2).map(({ id }) => id), [1, 4]).state;
  assert.deepEqual(run.actionLog.filter(({ type }) => type === "play-hand").at(0)?.payload.slots, [1, 4]);
  const again = replayRun(JSON.parse(JSON.stringify(run)));
  assert.deepEqual([again.score, again.phase, again.residues], [run.score, run.phase, run.residues]);
});

test("three linked reactions add a chain bonus to the score", () => {
  const cards = [card("a", 5, "red"), card("b", 5, "blue"), card("c", 5, "green"), card("d", 5, "yellow")];
  const run: RunState = { ...createRun({ seed: "chain" }), hand: cards };
  const applied = previewHand(run, cards.map(({ id }) => id)).appliedReactions!;
  assert.deepEqual(applied.map(({ chain }) => chain), [1, 2, 3, 3]);
  assert.equal(applied[3].sourceId, "chain-burst");
  const plain = previewHand({ ...run, hand: cards.map((c) => ({ ...c, color: "red" as const })) }, cards.map(({ id }) => id));
  assert.ok(previewHand(run, cards.map(({ id }) => id)).total > plain.total * 1.1);
});

test("overflow pairs only reacting cards and is capped", () => {
  const left = [card("a", 1, "red"), card("b", 1, "red"), card("c", 1, "blue"), card("d", 1, "green"), card("e", 1, "yellow"), card("f", 1, "blue"), card("g", 1, "red"), card("h", 1, "blue")];
  assert.equal(overflowPairs(left, 149, 100).length, 0);
  assert.equal(overflowPairs(left, 150, 100).length, 1);
  assert.equal(overflowPairs(left, 10_000, 100).length, 1);
  assert.equal(overflowPairs(left.slice(0, 2), 10_000, 100).length, 0);
  const used = overflowPairs(left, 10_000, 100).flat();
  assert.equal(new Set(used).size, used.length);
});

test("overflow finds its pair whatever order the hand is in", () => {
  const colors: readonly CardColor[] = ["blue", "blue", "blue", "blue", "green"];
  assert.equal(overflowPairs(colors.map((color, index) => card(`c${index}`, 1, color)), 1000, 100).length, 1);
});

test("five cards of one rank score as four of a kind, all five of them", () => {
  const cards = (["red", "red", "blue", "green", "yellow"] as const).map((color, index) => card(`c${index}`, 6, color));
  const played = previewHand({ ...createRun({ seed: "five" }), hand: cards }, cards.map(({ id }) => id));
  assert.equal(played.handType, "four-of-a-kind");
  assert.equal(played.scoringCardIds.length, 5);
});

test("a card the boss silenced counts as zero in the scoring steps", () => {
  const seed = Array.from({ length: 200 }, (_, index) => `mute-${index}`)
    .find((candidate) => bossForStage(createRun({ seed: candidate }), 1).bossId === "mute-queen");
  assert.ok(seed);
  const start = createRun({ seed });
  const boss = bossForStage(start, 1);
  const muted = card("m", 9, boss.mutedColor!);
  const run: RunState = { ...start, round: "boss", hand: [muted] };
  const steps = buildScoreEvents(previewHand(run, ["m"]), [muted]);
  assert.equal(steps.find(({ type }) => type === "card-score")?.value, 0);
  assert.equal(steps.some(({ type }) => type === "aggregate-adjustment"), false);
});

test("only the end of one of the longest chains explodes", () => {
  const colors: readonly CardColor[] = ["red", "blue", "yellow", "red", "green"];
  const hand = colors.map((color, index) => card(`c${index}`, 7, color));
  const blasts = (residues: RunState["residues"]) => {
    const steps = buildScoreEvents(previewHand({ ...createRun({ seed: "blast" }), hand, residues }, hand.map(({ id }) => id)), hand);
    const loud = steps.filter((_, index) => isBlast(steps, index));
    return { chain: steps.findLast((step) => step.chain)?.chain ?? 0, loud: loud.map(({ sourceEffectId }) => sourceEffectId) };
  };
  const short = blasts([]);
  assert.ok(short.chain >= 3 && short.chain < 7, `${short.chain}`);
  assert.deepEqual(short.loud, []);
  const long = blasts([{ slot: 0, color: "blue" }, { slot: 1, color: "red" }, { slot: 2, color: "green" }]);
  assert.ok(long.chain >= 7, `${long.chain}`);
  assert.equal(long.loud.length, 2);
  assert.equal(long.loud[1], "chain-burst");
});

test("a beaten boss leaves a trophy that may stay behind", () => {
  const seed = Array.from({ length: 99 }, (_, i) => `trophy-${i}`).find((s) => bossForStage({ seed: s }, 4).bossId === "drain-lord")!;
  const base: RunState = { ...createRun({ seed }), round: "boss", ante: 4, target: 1, hand: [card("a", 9, "red")] };
  const reward = playHand(base, ["a"]).state;
  assert.deepEqual(reward.pendingReward?.trophy, { bossId: "drain-lord" });
  const kept = claimRoundReward(reward);
  assert.deepEqual(kept.trophies, [{ bossId: "drain-lord" }]);
  const shelf = [{ bossId: "fog-widow" as const }, { bossId: "pack-hydra" as const }];
  assert.deepEqual(claimRoundReward({ ...reward, trophies: shelf }).trophies, [shelf[1], { bossId: "drain-lord" }], "a full shelf drops its oldest unless told otherwise");
  assert.deepEqual(claimRoundReward({ ...reward, trophies: shelf }, "trophy", 1).trophies, [shelf[0], { bossId: "drain-lord" }], "the player picks what goes");
  assert.deepEqual(claimRoundReward({ ...reward, trophies: shelf }, "none", 1).trophies, shelf);
  assert.throws(() => claimRoundReward({ ...reward, trophies: shelf }, "trophy", 2), /전리품/);
  const left = claimRoundReward(reward, "none");
  assert.equal(left.trophies?.length ?? 0, 0);
  assert.equal(left.coins, kept.coins, "leaving a trophy pays nothing");

  const later: RunState = { ...createRun({ seed: "trophy" }), hand: [card("a", 9, "red")] };
  assert.equal(
    previewHand({ ...later, trophies: kept.trophies }, ["a"]).multiplier,
    previewHand(later, ["a"]).multiplier + 2,
  );
});

/** Clicks through a run using every kind of action the screens offer. */
function playThrough(seed: string, packs = new Set<string>()): RunState {
  // With little money each run buys one kind of thing first, or the cheap ones would always crowd out the rest.
  const favourite = ["modifier", "voucher", "catalyst", "upgrade", "pattern"][Number(seed.match(/\d+$/)?.[0] ?? 0) % 5];
  let run = createPlayableRun("standard", seed);
  run = chooseStarterMod(run, run.starterModChoices![0]);
  let turn = 0;
  while (run.phase !== "won" && run.phase !== "lost") {
    turn += 1;
    if (run.phase === "select") {
      run = run.round !== "boss" && turn % 5 === 0 ? skipRound(run) : startRound(run);
    } else if (run.phase === "reward") {
      run = claimRoundReward(run, turn % 2 ? "none" : "trophy");
    } else if (run.phase === "shop" && favourite === "voucher" && !run.vouchers?.length && run.coins < VOUCHER_PRICE) {
      // Some runs save up, or no one could ever pay for an installation.
      run = leaveShop(run);
    } else if (run.phase === "shop") {
      const wanted = (offer: ShopOffer) => Number((offer.kind === "card-pack" ? offer.packKind : offer.kind) === favourite);
      for (const offer of [...run.shop!.offers].sort((a, b) => wanted(b) - wanted(a))) {
        if (offer.price > run.coins) continue;
        if ((offer.kind === "joker" || (offer.kind === "card-pack" && offer.packKind === "modifier")) && run.jokers.length >= JOKER_SLOT_LIMIT) run = sellJoker(run, run.jokers[0].instanceId);
        if (offer.kind === "catalyst" && run.catalysts.length >= CATALYST_SLOTS) continue;
        const recolor = offer.kind === "deck-work" ? run.deck!.find((c) => reactionBetween(c.color, "red") && reactionBetween(c.color, "blue") && !c.enhancement && c.rank > 1 && c.rank < 8) : undefined;
        try {
          run = buyShopOffer(run, offer.id, recolor?.id);
        } catch (error) {
          if (!(error instanceof GameRuleError)) throw error;
          continue;
        }
        if (run.packOpening) {
          const { choices, pickCount } = run.packOpening;
          packs.add(choices[0].kind);
          if (turn % 7 === 0) {
            run = takePackChoices(run, []);
            continue;
          }
          run = takePackChoices(run, choices.slice(0, pickCount).map(({ id }) => id), choices[0].kind === "upgrade" ? run.deck!.find((c) => !c.enhancement)!.id : undefined);
        }
      }
      if (run.coins > run.shop!.rerollCost) run = rerollShop(run);
      run = leaveShop(run);
    } else if (run.discardsLeft > 0 && turn % 3 === 0) {
      run = discardCards(run, run.hand.slice(0, 2).map(({ id }) => id));
    } else {
      const copies = (c: GameCard) => run.hand.filter(({ rank }) => rank === c.rank).length;
      const best = [...run.hand].sort((a, b) => copies(b) - copies(a) || b.rank - a.rank);
      for (const id of run.catalysts) {
        const targets = run.hand.slice(0, CATALYSTS[id].targets?.min ?? 0).map((card) => card.id);
        if (!catalystBlock(run, id, targets.length)) run = spendCatalyst(run, id, targets);
      }
      best.splice(0, best.length, ...[...run.hand].sort((a, b) => copies(b) - copies(a) || b.rank - a.rank));
      run = playHand(run, best.slice(0, 5).map(({ id }) => id)).state;
    }
  }
  return run;
}

test("a replay of the saved actions rebuilds the same run", () => {
  const kinds = new Set<string>();
  const packs = new Set<string>();
  for (let i = 0; i < 60; i += 1) {
    const run = playThrough(`replay-${i}`, packs);
    run.actionLog.forEach(({ type }) => kinds.add(type));
    const saved = JSON.parse(JSON.stringify(run));
    assert.deepEqual(JSON.parse(JSON.stringify(replayRun(saved))), saved);
    assert.equal(verifyFinishedRun(saved).score, run.stats.totalScore);
  }
  for (const type of ["play-hand", "discard", "claim-reward", "leave-shop", "skip-round", "buy-joker", "sell-joker", "take-pack-choices", "reroll-shop", "buy-voucher"]) {
    assert.ok(kinds.has(type), `${type} was never replayed`);
  }
  assert.deepEqual([...packs].sort(), ["card", "catalyst", "modifier", "pattern", "upgrade"]);
});

test("edited saves cannot raise the verified score", () => {
  const run = JSON.parse(JSON.stringify(playThrough("replay-1")));
  const real = verifyFinishedRun(run);
  const edited = { ...run, ante: 5, coins: 999, target: 1, phase: "won", stats: { ...run.stats, totalScore: 9_999_999 } };
  assert.deepEqual(verifyFinishedRun(edited), real);

  assert.throws(() => replayRun({ ...run, rules: undefined }), RunReplayError);
  assert.throws(() => verifyFinishedRun({ ...run, actionLog: run.actionLog.slice(0, -1) }), RunReplayError);
  assert.throws(() => replayRun({ ...run, seed: "another seed" }), RunReplayError);
  assert.throws(() => replayRun({ ...run, actionLog: [{ type: "claim-reward", payload: {} }] }), RunReplayError);
  assert.throws(() => replayRun({ ...run, actionLog: [{ type: "set-score", payload: { score: 1e9 } }] }), RunReplayError);
  assert.throws(() => replayRun(null), RunReplayError);
});

test("the chain forecast counts plays that use a kicker to reach a residue", () => {
  const scoring = (cards: readonly GameCard[]) => new Set(previewHand(
    { ...createRun({ seed: "forecast" }), hand: cards }, cards.map(({ id }) => id),
  ).scoringCardIds);
  const hand = [card("k", 1, "red"), card("a", 6, "red"), card("b", 6, "blue"), card("c", 8, "green"), card("d", 8, "yellow")];
  const residues = [{ slot: 3, color: "red" }, { slot: 4, color: "blue" }] as const;
  // Five reactions, two of them chain bolts that count twice.
  assert.equal(bestChainLength(hand, scoring, residues), 7);
  assert.equal(bestChainLength(hand.slice(0, 1), scoring), 0);
});

test("a round started straight from the shop replays, and a flooded log is refused", () => {
  let run = createPlayableRun("standard", "direct");
  run = startRound(chooseStarterMod(run, null));
  while (run.phase === "playing") run = playHand({ ...run }, run.hand.slice(0, 5).map(({ id }) => id)).state;
  const flood = { ...run, actionLog: Array.from({ length: 3_001 }, () => run.actionLog[0]) };
  assert.throws(() => replayRun(flood), RunReplayError);

  for (let i = 0; i < 60; i += 1) {
    const base = playThrough(`replay-${i}`);
    const at = base.actionLog.findIndex(({ type }) => type === "leave-shop");
    if (at < 0) continue;
    const shop = replayRun({ ...base, actionLog: base.actionLog.slice(0, at) });
    const next = nextRound(shop);
    assert.deepEqual(replayRun(JSON.parse(JSON.stringify(next))).hand, next.hand);
    return;
  }
  assert.fail("no run reached the shop");
});
