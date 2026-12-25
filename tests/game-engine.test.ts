import assert from "node:assert/strict";
import test from "node:test";
import {
  BOSS_IDS,
  deckOf,
  HANDS_PER_ROUND,
  JOKER_IDS,
  activeBoss,
  bossForStage,
  buyCardPack,
  buyDeckWork,
  buyHandUpgrade,
  choosePackCard,
  claimRoundReward,
  createRun,
  drawCards,
  evaluateHand,
  nextRound,
  playHand,
  previewHand,
  rerollShop,
  setHotSwapColor,
  goEndless,
  isEndless,
  sellJoker,
  startRound,
  chooseStarterMod,
  createPlayableRun,
  replayRun,
  verifyFinishedRun,
  takePackChoices,
  PackGenerator,
  PACK_DEFINITIONS,
  type BossId,
  type GameCard,
  type RunState,
} from "../lib/game/index";

function card(id: string, rank: GameCard["rank"], color: GameCard["color"]): GameCard {
  return { id, rank, color };
}

test("creates the deterministic 40-card deck without duplicates", () => {
  const first = createRun({ seed: "same-seed" });
  const second = createRun({ seed: "same-seed" });
  assert.deepEqual(first.hand, second.hand);
  const cards = [...first.hand, ...first.drawPile, ...first.discardPile];
  assert.equal(cards.length, 40);
  assert.equal(new Set(cards.map((item) => item.id)).size, 40);
});

test("detects straight, flush, full house and straight flush", () => {
  assert.equal(evaluateHand([0,1,2,3,4].map((rank) => card(`s${rank}`, rank as GameCard["rank"], "red"))).type, "straight-flush");
  assert.equal(evaluateHand([card("a",2,"red"),card("b",2,"blue"),card("c",2,"green"),card("d",7,"red"),card("e",7,"yellow")]).type, "full-house");
  assert.equal(evaluateHand([card("a",1,"blue"),card("b",3,"blue"),card("c",5,"blue"),card("d",7,"blue"),card("e",9,"blue")]).type, "flush");
  assert.equal(evaluateHand([1,2,3,4,5].map((rank, index) => card(`m${rank}`, rank as GameCard["rank"], ["red","blue","green","yellow","red"][index] as GameCard["color"]))).type, "straight");
});

test("scores zero as 10 chips and does not mutate previews", () => {
  let original = createRun({ seed: "zero-preview-0" });
  for (let attempt = 1; !original.hand.some((item) => item.rank === 0) && attempt < 50; attempt += 1) {
    original = createRun({ seed: `zero-preview-${attempt}` });
  }
  const zero = original.hand.find((item) => item.rank === 0);
  assert.ok(zero);
  const before = JSON.stringify(original);
  const preview = previewHand(original, [zero.id]);
  assert.equal(preview.numericChips, 10);
  assert.equal(preview.total, 15);
  assert.equal(JSON.stringify(original), before);
});

test("ships 70 cores", () => {
  assert.equal(JOKER_IDS.length, 70);
});

test("finishes standard after 20 cleared rounds and continues endless to ante 6", () => {
  function clearOne(state: RunState): RunState {
    const easy = { ...state, target: 1 };
    return playHand(easy, [easy.hand[0].id]).state;
  }
  let standard = createRun({ seed: "standard-20", mode: "standard" });
  for (let index = 0; index < 20; index += 1) {
    standard = clearOne(standard);
    assert.equal(standard.phase, "reward");
    standard = claimRoundReward(standard);
    if (standard.phase === "shop") standard = nextRound(standard);
  }
  assert.equal(standard.phase, "won");
  assert.equal(standard.ante, 5);

  let endless = createRun({ seed: "endless-20", mode: "endless" });
  for (let index = 0; index < 20; index += 1) {
    endless = clearOne(endless);
    assert.equal(endless.phase, "reward");
    endless = claimRoundReward(endless);
    assert.equal(endless.phase, "shop");
    endless = nextRound(endless);
  }
  assert.equal(endless.phase, "playing");
  assert.equal(endless.ante, 6);
  assert.equal(endless.round, "small");
});

test("used cards come back only when the draw pile runs dry", () => {
  const top = card("top", 3, "red");
  const used = card("used", 8, "blue");
  const one = drawCards([top], [used], 1, 123);
  assert.deepEqual([one.drawn, one.drawPile, one.discardPile], [[top], [], [used]]);
  const two = drawCards([top], [used], 2, 123);
  assert.deepEqual([two.drawn, two.drawPile, two.discardPile], [[top, used], [], []]);
  assert.equal(drawCards([], [], 2, 123).drawn.length, 0);
});

test("shows a receipt and pays a cleared-round reward exactly once", () => {
  const run = createRun({ seed: "reward-receipt", startingCoins: 10 });
  const cleared = playHand({ ...run, target: 1 }, [run.hand[0].id]).state;
  assert.equal(cleared.phase, "reward");
  assert.equal(cleared.coins, 10);
  assert.ok(cleared.pendingReward);

  const paid = claimRoundReward(cleared);
  assert.equal(paid.phase, "shop");
  assert.equal(paid.coins, 10 + cleared.pendingReward.total);
  assert.equal(paid.pendingReward, null);
  assert.throws(() => claimRoundReward(paid), /reward 단계/);
});

test("persists deck surgery and enhanced pack cards across rounds", () => {
  const initial = createRun({ seed: "persistent-deck", startingCoins: 99 });
  const reward = playHand({ ...initial, target: 1 }, [initial.hand[0].id]).state;
  let shop = claimRoundReward(reward);
  const target = shop.deck?.[0];
  assert.ok(target);

  shop = {
    ...shop,
    shop: {
      id: "test-garage",
      rerollCost: 2,
      rerolls: 0,
      offers: [
        { id: "charge-offer", kind: "deck-work", work: "charge", price: 0 },
      ],
    },
  };
  shop = buyDeckWork(shop, "charge-offer", target.id);
  assert.equal(shop.deck?.find((item) => item.id === target.id)?.enhancement, "charged");
  assert.ok(shop.shop?.soldOfferIds?.includes("charge-offer"));
  assert.ok(shop.shop?.offers.some((offer) => offer.id === "charge-offer"));
  assert.throws(() => buyDeckWork(shop, "charge-offer", target.id), /판매된/);

  shop = {
    ...shop,
    shop: {
      id: "test-pack-rack",
      rerollCost: 2,
      rerolls: 0,
      offers: [
        { id: "standard-pack", kind: "card-pack", packKind: "standard", price: 0 },
      ],
    },
  };
  const beforePackSize = shop.deck?.length ?? 0;
  shop = buyCardPack(shop, "standard-pack");
  assert.equal(shop.packOpening?.choices.length, 3);
  const chosen = shop.packOpening?.choices[0];
  assert.equal(chosen?.kind, "card");
  assert.ok(chosen && chosen.kind === "card");
  shop = choosePackCard(shop, chosen.card.id);
  assert.equal(shop.deck?.length, beforePackSize + 1);

  const next = nextRound(shop);
  assert.equal(next.deck?.length, beforePackSize + 1);
  assert.equal(next.deck?.find((item) => item.id === target.id)?.enhancement, "charged");
  assert.ok(next.deck?.some((item) => item.id === chosen.card.id));
});

test("generates weighted pack candidates without duplicates and enforces pick counts", () => {
  const kinds = ["standard", "large", "premium", "modifier", "upgrade"] as const;
  for (const kind of kinds) {
    const generated = PackGenerator.generate(kind, `test-${kind}`, 90210);
    assert.equal(generated.choices.length, PACK_DEFINITIONS[kind].revealCount);
    assert.equal(new Set(generated.choices.map((choice) => choice.id)).size, generated.choices.length);
    assert.ok(generated.choices.every((choice) => choice.kind === PACK_DEFINITIONS[kind].contents));
  }

  const initial = createRun({ seed: "large-pack-count", startingCoins: 99 });
  const reward = playHand({ ...initial, target: 1 }, [initial.hand[0].id]).state;
  let shop = claimRoundReward(reward);
  shop = {
    ...shop,
    shop: {
      id: "large-pack-shop",
      rerollCost: 2,
      rerolls: 0,
      soldOfferIds: [],
      offers: [{ id: "large-pack", kind: "card-pack", packKind: "large", price: 0 }],
    },
  };
  shop = buyCardPack(shop, "large-pack");
  assert.equal(shop.packOpening?.pickCount, 2);
  assert.throws(() => takePackChoices(shop, [shop.packOpening!.choices[0].id]), /정확히 2개/);
  const picked = shop.packOpening!.choices.slice(0, 2);
  const before = shop.deck!.length;
  shop = takePackChoices(shop, picked.map((choice) => choice.id));
  assert.equal(shop.deck!.length, before + 2);
});

test("keeps SOLD slots until reroll and raises the reroll price", () => {
  const initial = createRun({ seed: "sold-reroll", startingCoins: 99 });
  const reward = playHand({ ...initial, target: 1 }, [initial.hand[0].id]).state;
  let shop = claimRoundReward(reward);
  const offer = shop.shop!.offers.find((candidate) => candidate.kind === "hand-upgrade");
  assert.ok(offer);
  shop = buyHandUpgrade(shop, offer.id);
  assert.ok(shop.shop!.soldOfferIds?.includes(offer.id));
  assert.ok(shop.shop!.offers.some((candidate) => candidate.id === offer.id));
  const coinsBefore = shop.coins;
  shop = rerollShop(shop);
  assert.equal(shop.coins, coinsBefore - 2);
  assert.equal(shop.shop!.rerollCost, 3);
  assert.deepEqual(shop.shop!.soldOfferIds, []);
});

test("takes modifier and upgrade pack rewards through their own acquisition paths", () => {
  const initial = createRun({ seed: "special-pack-paths", startingCoins: 99 });
  const reward = playHand({ ...initial, target: 1 }, [initial.hand[0].id]).state;
  let shop = claimRoundReward(reward);
  shop = {
    ...shop,
    shop: {
      id: "modifier-shop",
      rerollCost: 2,
      rerolls: 0,
      soldOfferIds: [],
      offers: [{ id: "modifier-pack", kind: "card-pack", packKind: "modifier", price: 0 }],
    },
  };
  shop = buyCardPack(shop, "modifier-pack");
  const modifier = shop.packOpening!.choices[0];
  assert.equal(modifier.kind, "modifier");
  const modCount = shop.jokers.length;
  shop = takePackChoices(shop, [modifier.id]);
  assert.equal(shop.jokers.length, modCount + 1);

  shop = {
    ...shop,
    shop: {
      id: "upgrade-shop",
      rerollCost: 2,
      rerolls: 0,
      soldOfferIds: [],
      offers: [{ id: "upgrade-pack", kind: "card-pack", packKind: "upgrade", price: 0 }],
    },
  };
  shop = buyCardPack(shop, "upgrade-pack");
  const upgrade = shop.packOpening!.choices[0];
  assert.equal(upgrade.kind, "upgrade");
  const target = shop.deck!.find((card) => !card.enhancement);
  assert.ok(target);
  shop = takePackChoices(shop, [upgrade.id], target.id);
  assert.ok(shop.deck!.find((card) => card.id === target.id)?.enhancement);
});

/** A run whose stage 1 boss is the wanted one, standing in that boss round. */
function bossRound(bossId: BossId, ante = 1): RunState {
  for (let index = 0; index < 2_000; index += 1) {
    const seed = `boss-${index}`;
    if (bossForStage({ seed }, ante).bossId === bossId) {
      return { ...createRun({ seed }), ante, round: "boss" };
    }
  }
  throw new Error(`no seed puts ${bossId} at stage ${ante}`);
}

test("draws five different bosses at random and keeps harsh ones out of early stages", () => {
  const seen = new Set<BossId>();
  const orders = new Set<string>();
  for (let index = 0; index < 300; index += 1) {
    const run = { seed: `order-${index}` };
    const order = Array.from({ length: 10 }, (_, stage) => bossForStage(run, stage + 1).bossId);
    assert.equal(new Set(order).size, 10, "ten stages meet ten different bosses");
    order.slice(0, 5).forEach((id) => seen.add(id));
    orders.add(order.slice(0, 5).join());
    assert.ok(!["drain-lord", "mayhem-king", "hour-reaper", "gravity-titan"].includes(order[0]));
    assert.notEqual(order[1], "mayhem-king");
    assert.deepEqual(bossForStage(run, 3), bossForStage(run, 3));
  }
  assert.equal(seen.size, BOSS_IDS.length);
  assert.ok(orders.size > 250);
  assert.equal(activeBoss({ ...createRun({ seed: "calm" }), round: "big" }), null);
});

test("applies each boss rule to the score and the round", () => {
  const cards = (ranks: readonly number[], color: GameCard["color"] = "blue") =>
    ranks.map((rank, index) => ({ ...card(`c${index}-${rank}`, rank as GameCard["rank"], color) }));
  const against = (bossId: BossId, hand: readonly GameCard[], extra: Partial<RunState> = {}) => {
    const boss = { ...bossRound(bossId, 3), hand, ...extra };
    const ids = hand.map(({ id }) => id);
    return { boss: previewHand(boss, ids), calm: previewHand({ ...boss, round: "big" }, ids) };
  };

  const muted = bossRound("mute-queen");
  const mutedColor = activeBoss(muted)!.mutedColor!;
  const silenced = { ...card("m-9", 9, mutedColor), enhancement: "charged" as const };
  const mutedHand = previewHand({ ...muted, hand: [silenced] }, ["m-9"]);
  assert.equal(mutedHand.numericChips, 0);
  assert.equal(mutedHand.appliedCardEffects?.length, 0);

  const pair = [card("p1", 7, "red"), card("p2", 7, "red")];
  assert.equal(against("loop-crusher", pair, { handHistory: ["pair"] }).boss.jokerXMultiplier, 0.65);
  assert.equal(against("loop-crusher", pair).boss.jokerXMultiplier, 1);
  assert.equal(against("pack-hydra", pair).boss.jokerXMultiplier, 0.7);
  assert.equal(against("fog-widow", pair).boss.jokerXMultiplier, 0.5);
  assert.equal(against("fog-widow", pair, { handHistory: ["flush"] }).boss.jokerXMultiplier, 1);

  const flush = against("drain-lord", cards([1, 3, 5, 7, 9]));
  assert.deepEqual([flush.calm.baseMultiplier, flush.boss.baseMultiplier], [5, 3]);
  assert.equal(against("pack-hydra", cards([1, 3, 5, 7, 9])).boss.jokerXMultiplier, 1);
  // Filling the hand with loose cards does not count; all five must be in the pattern.
  const padded = [...pair, card("p3", 1, "blue"), card("p4", 3, "green"), card("p5", 9, "yellow")];
  assert.equal(against("pack-hydra", padded).boss.jokerXMultiplier, 0.7);
  assert.equal(against("gravity-titan", cards([1, 3, 5, 7, 9])).boss.numericChips, 1 + 3 + 5);

  const reacting = [card("r", 5, "red"), card("b", 5, "blue")];
  assert.equal(against("null-knight", reacting).boss.appliedReactions, undefined);
  assert.ok(against("null-knight", reacting).calm.appliedReactions?.length);

  const entered = (bossId: BossId) => nextRound({ ...bossRound(bossId, 2), round: "big", phase: "shop" });
  assert.equal(entered("freeze-warden").discardsLeft, deckOf({}).discards - 1);
  assert.equal(entered("hour-reaper").handsLeft, HANDS_PER_ROUND - 1);
});

test("drafts 3 orthogonal starter cores and records combo and post-mortem telemetry", async () => {
  const {
    chooseStarterMod,
    STARTER_MOD_META,
  } = await import("../lib/game/index");

  const fresh = createRun({ seed: "starter-draft-test" });
  assert.equal(fresh.starterModChoices?.length, 3);
  const archetypes = new Set(
    fresh.starterModChoices!.map((id) => STARTER_MOD_META[id]?.archetype),
  );
  assert.equal(archetypes.size, 3);

  const drafted = chooseStarterMod(fresh, fresh.starterModChoices![0]);
  assert.equal(drafted.jokers.length, 1);
  assert.equal(drafted.jokers[0].jokerId, fresh.starterModChoices![0]);
  assert.equal(drafted.starterModChoices?.length, 0);
  assert.throws(() => chooseStarterMod(drafted, fresh.starterModChoices![1]), /이미 완료/);

  // Boss hand tracks exact bossScoreLost, comboRecipe, bestHand, and handTypeCounts
  const mutedSeed = bossRound("mute-queen").seed;
  const mutedColor = bossForStage({ seed: mutedSeed }, 1).mutedColor!;
  const safeColor = mutedColor === "red" ? "blue" : "red";
  const bossRun: RunState = {
    ...drafted,
    seed: mutedSeed,
    ante: 1,
    round: "boss",
    target: 50,
    charged: ["precision-glass"],
    hand: [
      { id: "bm-1", rank: 8, color: mutedColor, enhancement: "charged" },
      { id: "bm-2", rank: 8, color: safeColor },
    ],
  };
  const played = playHand(bossRun, ["bm-1", "bm-2"]);
  assert.ok((played.breakdown.bossScoreLost ?? 0) > 0);
  assert.ok((played.breakdown.comboRecipe?.length ?? 0) >= 2);
  assert.equal(played.state.stats.handTypeCounts?.pair, 1);
  assert.equal(played.state.stats.bestHand?.handType, "pair");
  assert.ok((played.state.stats.bossScoreLost ?? 0) > 0);
});

test("supports new scaling, economy, x-mult, and rule-breaker 코어 mechanics", () => {
  const base = createRun({ seed: "mod-expansion-36", startingCoins: 25 });

  // shortcut-bridge (1-rank gaps) + chromatic-lens (red/yellow merged) -> straight-flush!
  const ruleBreakerRun: RunState = {
    ...base,
    jokers: [
      { instanceId: "j-sb", jokerId: "shortcut-bridge", acquiredRound: 1 },
      { instanceId: "j-cl", jokerId: "chromatic-lens", acquiredRound: 1 },
    ],
    hand: [
      { id: "rb-1", rank: 1, color: "red" },
      { id: "rb-2", rank: 3, color: "yellow" },
      { id: "rb-3", rank: 4, color: "red" },
      { id: "rb-4", rank: 6, color: "yellow" },
      { id: "rb-5", rank: 7, color: "red" },
    ],
  };
  const rbPreview = previewHand(ruleBreakerRun, ["rb-1", "rb-2", "rb-3", "rb-4", "rb-5"]);
  assert.equal(rbPreview.handType, "straight-flush");

  // pocket-baron (remaining 7-9) + ace-of-zeros (remaining 0) + gold-bullion (coins*4) + mint-press (+3c on clear)
  const scalingRun: RunState = {
    ...base,
    coins: 25,
    target: 50,
    jokers: [
      { instanceId: "j-pb", jokerId: "pocket-baron", acquiredRound: 1 },
      { instanceId: "j-az", jokerId: "ace-of-zeros", acquiredRound: 1 },
      { instanceId: "j-gb", jokerId: "gold-bullion", acquiredRound: 1 },
      { instanceId: "j-mp", jokerId: "mint-press", acquiredRound: 1 },
    ],
    hand: [
      { id: "sc-play", rank: 5, color: "blue" },
      { id: "sc-hold-9", rank: 9, color: "red" },
      { id: "sc-hold-0", rank: 0, color: "green" },
    ],
  };
  const res = playHand(scalingRun, ["sc-play"]);
  assert.ok(res.breakdown.jokerChipBonus >= 118); // gold-bullion (100) + pocket-baron (18)
  assert.ok(res.breakdown.jokerMultiplierBonus >= 3); // pocket-baron (+3)
  assert.equal(res.breakdown.jokerXMultiplier, 1.5); // ace-of-zeros (1 held zero)
  assert.equal(res.roundCleared, true);
  assert.equal(res.state.pendingReward?.modIncome, 3); // mint-press +3c
});

test("the chameleon core takes a new colour at any time of the round", () => {
  let run = createRun({ seed: "chameleon" });
  run = { ...run, target: 999_999, jokers: [{ instanceId: "c1", jokerId: "hot-swap", acquiredRound: 0, selectedColor: "red" }] };
  run = setHotSwapColor(run, "blue");
  run = playHand(run, [run.hand[0].id]).state;
  run = setHotSwapColor(run, "green");
  assert.equal(run.jokers[0].selectedColor, "green");
  assert.equal(setHotSwapColor(run, "yellow").jokers[0].selectedColor, "yellow");
});

test("a won standard run can go on as an endless one", () => {
  let run = createRun({ seed: "go-on", mode: "standard" });
  const clearRound = (state: RunState) => {
    const cleared = claimRoundReward(playHand({ ...state, target: 1 }, [state.hand[0].id]).state);
    return cleared.phase === "shop" ? nextRound(cleared) : cleared;
  };
  assert.throws(() => goEndless(run));
  while (run.phase !== "won") run = clearRound(run);
  const { coins, trophies, runId } = run;
  run = goEndless(run);
  assert.deepEqual([run.phase, run.mode, run.wentEndless, run.coins, run.runId], ["shop", "standard", true, coins, runId]);
  assert.deepEqual(run.trophies, trophies);
  assert.ok(run.shop!.offers.length > 0);
  run = nextRound(run);
  assert.deepEqual([run.phase, run.ante, run.round], ["playing", 6, "small"]);
  for (let round = 0; round < 4; round += 1) run = clearRound(run);
  assert.deepEqual([run.phase, run.ante], ["playing", 7]);
});

test("a run that went on replays move by move and ranks as endless", () => {
  // Real plays only: the replay sees no edited target, so the bot must earn each stage or lose.
  let run = createPlayableRun("standard", "replay-sells", { deckId: "core" });
  run = startRound(chooseStarterMod(run, run.starterModChoices![0]));
  run = sellJoker(run, run.jokers[0].instanceId);
  while (run.phase === "playing") run = playHand(run, run.hand.slice(0, 5).map(({ id }) => id)).state;
  const replayed = replayRun(JSON.parse(JSON.stringify(run)));
  assert.deepEqual([replayed.phase, replayed.coins, replayed.jokers.length], [run.phase, run.coins, 0]);
  if (run.phase === "lost") assert.equal(verifyFinishedRun(run).mode, "standard");
  assert.equal(isEndless({ mode: "standard", wentEndless: true }), true);
});
