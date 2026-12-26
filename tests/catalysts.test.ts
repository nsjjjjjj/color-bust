import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import test from "node:test";
import { CATALYSTS, CATALYST_DRAW, CATALYST_IDS, CATALYST_SLOTS, HAND_OVERFLOW, catalystBlock, catalystReach } from "../lib/game/catalysts";
import { claimRoundReward, createRun, discardCards, playHand, previewHand, spendCatalyst } from "../lib/game/index";
import { upgradeRun } from "../lib/game/upgrade-run";
import { rulesOf } from "../lib/game/vouchers";
import type { CatalystId, JokerId, JokerInstance, RunState } from "../lib/game/types";

const holding = (...catalysts: CatalystId[]): RunState => ({ ...createRun({ seed: "catalysts" }), target: 1e6, catalysts });
const ids = (run: RunState, count: number) => run.hand.slice(0, count).map(({ id }) => id);
const everyCard = ({ hand, drawPile, discardPile }: RunState) => [...hand, ...drawPile, ...discardPile].map(({ id }) => id).sort();

test("every catalyst has art, a name and one effect, and is gone once used", () => {
  assert.equal(CATALYST_IDS.length, 38);
  for (const id of CATALYST_IDS) {
    assert.ok(existsSync(new URL(`../public/art/catalysts/${id}.png`, import.meta.url)), id);
    const run: RunState = { ...holding(id), jokers: [{ instanceId: "a", jokerId: "redline", acquiredRound: 1 }], lastCatalyst: "low-pulse", handsLeft: CATALYSTS[id].lastHandOnly ? 1 : 4 };
    const used = spendCatalyst(run, id, ids(run, CATALYSTS[id].targets?.min ?? 0));
    assert.ok(!used.catalysts.includes(id));
    assert.equal(used.stats.catalystsUsed, 1);
    assert.throws(() => spendCatalyst(used, id, ids(run, 2)), /가지고 있지 않은/);
  }
});

test("drawing more fills the hand past its size once, and refills never exceed the size", () => {
  const run = holding("low-pulse", "prism-surge");
  const size = rulesOf(run).handSize;
  const more = spendCatalyst(run, "low-pulse");
  assert.equal(more.hand.length, size + CATALYST_DRAW);
  assert.deepEqual(everyCard(more), everyCard(run));
  assert.equal(playHand(more, ids(more, 2)).state.hand.length, size + 1);
  assert.equal(discardCards(more, ids(more, 5)).hand.length, size);

  const fresh = spendCatalyst(more, "prism-surge");
  assert.equal(fresh.hand.length, more.hand.length);
  assert.ok(fresh.hand.every(({ id }) => !ids(more, 99).includes(id)));
  assert.deepEqual(everyCard(fresh), everyCard(run));
});

test("a full hand blocks catalysts that add cards", () => {
  const run = spendCatalyst(holding("low-pulse", "echo-chamber"), "low-pulse");
  assert.equal(run.hand.length, rulesOf(run).handSize + HAND_OVERFLOW);
  assert.match(catalystBlock(run, "echo-chamber", 1)!, /가득/);
  assert.throws(() => spendCatalyst(run, "echo-chamber", ids(run, 1)), /가득/);
});

test("score catalysts wait for the next hand only", () => {
  const run = holding("precision-glass", "crimson-focus");
  const charged = spendCatalyst(spendCatalyst(run, "crimson-focus"), "precision-glass");
  const [plain, boosted] = [run, charged].map((state) => previewHand(state, ids(state, 1)));
  assert.equal(boosted.chips, plain.chips + 60);
  assert.equal(boosted.total, (plain.chips + 60) * plain.multiplier * 2);
  assert.equal(boosted.appliedCatalysts?.length, 2);

  assert.deepEqual(discardCards(charged, ids(charged, 1)).charged, charged.charged, "discarding keeps the boost");
  const next = playHand(charged, ids(charged, 1)).state;
  assert.equal(next.charged?.length ?? 0, 0);
  assert.equal(previewHand(next, ids(next, 1)).appliedCatalysts?.length ?? 0, 0);
});

test("the last-hand catalyst works only on the last hand", () => {
  const run = holding("final-spark");
  assert.throws(() => spendCatalyst(run, "final-spark"), /1번 남았을 때/);
  const last = { ...run, handsLeft: 1 };
  const used = spendCatalyst(last, "final-spark");
  assert.equal(previewHand(used, ids(used, 1)).total, previewHand(last, ids(last, 1)).total * 3);
  assert.equal(spendCatalyst(holding("first-signal"), "first-signal").handsLeft, run.handsLeft + 1);
});

test("element and copy catalysts change the deck for good", () => {
  const run = { ...holding("color-overdrive", "echo-chamber"), target: 1 };
  assert.match(catalystBlock(run, "color-overdrive", 1)!, /2~4장/);
  assert.throws(() => spendCatalyst(run, "color-overdrive", ids(run, 5)), /2~4장/);
  // The first pick decides the element, wherever it sits in the hand.
  const picked = ids(run, 3).reverse();
  const recolored = spendCatalyst(run, "color-overdrive", picked);
  const color = run.hand[2].color;
  assert.ok(recolored.hand.slice(0, 3).every((card) => card.color === color));

  const copied = spendCatalyst(recolored, "echo-chamber", ids(recolored, 1));
  const copy = copied.hand.at(-1)!;
  assert.deepEqual({ ...copy, id: "" }, { ...copied.hand[0], id: "" });
  const cleared = claimRoundReward(playHand(copied, [copy.id]).state);
  assert.equal(cleared.deck!.length, 41);
  assert.ok(picked.every((id) => cleared.deck!.find((card) => card.id === id)!.color === color));
});

const core = (jokerId: JokerId, more: Partial<JokerInstance> = {}): JokerInstance => ({ instanceId: jokerId, jokerId, acquiredRound: 1, ...more });

test("tools reshape cards in the hand and in the deck alike", () => {
  const run = holding("pressure-valve", "mold-press", "fuel-spray");
  const [first, second] = run.hand;
  const raised = spendCatalyst(run, "pressure-valve", [first.id, second.id]);
  assert.equal(raised.hand[0].rank, (first.rank + 1) % 10);
  assert.deepEqual(raised.deck!.find(({ id }) => id === first.id), raised.hand[0]);
  const charged = spendCatalyst(raised, "fuel-spray", [first.id]);
  assert.equal(charged.hand[0].enhancement, "charged");
  const pressed = spendCatalyst(charged, "mold-press", [first.id, second.id]);
  assert.deepEqual({ ...pressed.hand[1], id: "" }, { ...pressed.hand[0], id: "" });
  const bathed = spendCatalyst({ ...holding("element-bath"), coins: 9 }, "element-bath", [first.id]);
  assert.ok(bathed.hand.every(({ color }) => color === first.color));
  assert.equal(bathed.coins, 0);
});

test("burned cards are gone, feed the ash collector, and never empty the deck", () => {
  const run = { ...holding("furnace-door", "purge-bomb"), jokers: [core("ash-collector")], coins: 3 };
  const thinned = spendCatalyst(run, "furnace-door", ids(run, 2));
  assert.equal(thinned.deck!.length, 38);
  assert.equal(thinned.jokers[0].counter, 2);
  const purged = spendCatalyst(thinned, "purge-bomb");
  assert.deepEqual([purged.deck!.length, purged.hand.length, purged.coins, purged.jokers[0].counter], [34, 2, 13, 6]);
  assert.equal(previewHand(purged, ids(purged, 1)).jokerXMultiplier, 2.5);
  assert.equal(discardCards(purged, ids(purged, 1)).hand.length, rulesOf(run).handSize, "the hand fills up again");
  assert.match(catalystBlock({ ...run, deck: run.deck!.slice(0, 21) }, "furnace-door", 2)!, /20장/);
  // The card picker offers only as many as the deck can spare.
  assert.deepEqual([22, 21, 20].map((size) => catalystReach({ ...run, deck: run.deck!.slice(0, size) }, "furnace-door")), [2, 1, 0]);
  assert.match(catalystBlock({ ...run, hand: run.hand.slice(0, 1) }, "color-overdrive", 1)!, /부족/);
});

test("some catalysts bring others, cores, money, or levels, and work in the shop", () => {
  const shop = (id: CatalystId, more: Partial<RunState> = {}): RunState => spendCatalyst({ ...holding(id), phase: "shop", jokers: [core("redline")], ...more }, id);
  assert.equal(shop("twin-crucible").catalysts.length, 2);
  assert.deepEqual(shop("echo-flask", { lastCatalyst: "black-sun" }).catalysts, ["black-sun"]);
  assert.throws(() => shop("echo-flask"), /아직 쓴/);
  assert.equal(shop("core-seed").jokers.length, 2);
  assert.throws(() => shop("core-seed", { jokers: ["redline", "zero-day", "maestro", "night-owl"].map((id) => core(id as JokerId)) }), /가득/);
  assert.equal(shop("gold-press", { coins: 6 }).coins, 12);
  assert.equal(shop("gold-press", { coins: 60 }).coins, 70);
  assert.ok(Object.values(shop("black-sun").handLevels).every((level) => level === 2));
  assert.equal(shop("pattern-blueprint").handLevels.pair, 3);
  const [original, copy] = shop("core-mold", { jokers: [core("reaction-glutton", { counter: 40 })] }).jokers;
  assert.deepEqual([copy.jokerId, copy.counter, copy.instanceId === original.instanceId], ["reaction-glutton", 40, false]);
  assert.ok(shop("plating-forge").jokers[0].plating);
  assert.throws(() => shop("furnace-door"), /라운드 중/);
});

test("a plated core adds its metal to every hand", () => {
  const plain = { ...holding(), jokers: [core("mint-press")] };
  const [bare, brass, redhot, prism] = [undefined, "brass", "redhot", "prism"].map((plating) =>
    previewHand({ ...plain, jokers: [core("mint-press", { plating: plating as JokerInstance["plating"] })] }, ids(plain, 1)));
  assert.equal(brass.chips, bare.chips + 50);
  assert.equal(redhot.multiplier, bare.multiplier + 10);
  assert.equal(prism.jokerXMultiplier, 1.5);
});

test("saves from before one-use catalysts keep their cards", () => {
  const current = createRun({ seed: "old-save" });
  const old = {
    ...current,
    catalysts: undefined,
    communityUno: [{ id: "community-low-pulse" }, { id: "community-final-spark" }, { id: "gone" }],
    shop: { rerollCost: 3, offers: [
      { id: "a", kind: "community-uno", price: 4, card: { id: "community-prism-surge" } },
      { id: "b", kind: "community-uno", price: 4, card: { id: "gone" } },
    ] },
  } as unknown as RunState;
  const run = upgradeRun(old);
  assert.deepEqual(run.catalysts, ["low-pulse", "final-spark"]);
  assert.deepEqual(run.shop!.offers, [{ id: "a", kind: "catalyst", price: 4, catalystId: "prism-surge" }]);
  assert.ok(run.catalysts.length <= CATALYST_SLOTS);
  assert.deepEqual(upgradeRun(run), run);
});

test("a round never runs out of cards, however many are drawn", () => {
  let run: RunState = { ...holding("low-pulse", "prism-surge", "first-signal"), discardsLeft: 5 };
  for (const id of run.catalysts) run = spendCatalyst(run, id);
  while (run.discardsLeft > 0) run = discardCards(run, ids(run, 5));
  while (run.phase === "playing") {
    assert.ok(run.hand.length >= 5);
    assert.equal(new Set(everyCard(run)).size, 40);
    run = playHand(run, ids(run, 5)).state;
  }
  assert.equal(run.phase, "lost");
});
