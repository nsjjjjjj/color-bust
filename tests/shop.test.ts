import assert from "node:assert/strict";
import test from "node:test";
import { CATALYST_IDS, CATALYST_SLOTS } from "../lib/game/catalysts";
import { DECKS, deckOf } from "../lib/game/decks";
import {
  buyCardPack,
  buyJoker,
  buyVoucher,
  chooseStarterMod,
  claimRoundReward,
  createRun,
  leaveShop,
  playHand,
  rerollShop,
  sellJoker,
  sellCatalyst,
  startRound,
  takePackChoices,
} from "../lib/game/engine";
import type { CardPackKind, RunState, VoucherId } from "../lib/game/types";
import { VOUCHER_IDS, rulesOf, voucherForStage } from "../lib/game/vouchers";

const clear = (state: RunState) => claimRoundReward(playHand({ ...state, target: 1 }, [state.hand[0].id]).state);
const inShop = (seed = "shop", coins = 60): RunState => ({
  ...clear(startRound(chooseStarterMod(createRun({ seed, openOnRoute: true }), null))),
  coins,
});
const withOffer = (state: RunState, offer: RunState["shop"] extends infer S ? S extends { offers: readonly (infer O)[] } ? O : never : never): RunState => ({
  ...state,
  shop: { ...state.shop!, offers: [...state.shop!.offers, offer] },
});
const openPack = (state: RunState, packKind: CardPackKind) =>
  buyCardPack(withOffer(state, { id: "test-pack", kind: "card-pack", price: 1, packKind }), "test-pack");
const install = (state: RunState, voucherId: VoucherId) =>
  buyVoucher(withOffer(state, { id: `test-${voucherId}`, kind: "voucher", price: 1, voucherId }), `test-${voucherId}`);

test("the counter always holds a five-card rack, one voucher, and two packs", () => {
  for (let index = 0; index < 40; index += 1) {
    const kinds = inShop(`stock-${index}`).shop!.offers.map(({ kind }) => kind);
    assert.deepEqual(kinds.slice(0, 4), ["joker", "joker", "hand-upgrade", "hand-upgrade"]);
    assert.ok(["catalyst", "deck-work"].includes(kinds[4]));
    assert.deepEqual(kinds.slice(5), ["voucher", "card-pack", "card-pack"]);
  }
});

test("a reroll brings a new rack and new packs, and equipment nobody bought stays", () => {
  const shop = inShop();
  const pack = shop.shop!.offers.find(({ kind }) => kind === "card-pack")!;
  const opened = takePackChoices(buyCardPack(shop, pack.id), []);
  const rerolled = rerollShop(opened);
  const of = (run: RunState, wanted: string) => run.shop!.offers.filter(({ kind }) => kind === wanted);
  assert.deepEqual(of(rerolled, "voucher"), of(opened, "voucher"));
  assert.equal(of(rerolled, "card-pack").length, 2);
  assert.ok(of(rerolled, "card-pack").every(({ id }) => !of(opened, "card-pack").some((old) => old.id === id)));
  assert.deepEqual(rerolled.shop!.soldOfferIds, []);
  assert.notDeepEqual(rerolled.shop!.offers.slice(0, 5), opened.shop!.offers.slice(0, 5));
});

test("a reroll sometimes fills the empty equipment place, never with what a later stage delivers", () => {
  let arrived = 0;
  const runs = 400;
  for (let index = 0; index < runs; index += 1) {
    const shop = inShop(`spare-${index}`, 99);
    const bought = buyVoucher(shop, shop.shop!.offers.find(({ kind }) => kind === "voucher")!.id);
    const offer = rerollShop(bought).shop!.offers.find(({ kind }) => kind === "voucher");
    if (offer?.kind !== "voucher") continue;
    arrived += 1;
    assert.ok(!bought.vouchers!.includes(offer.voucherId));
    for (const ante of [2, 3, 4, 5]) assert.notEqual(voucherForStage({ ...shop, ante }), offer.voucherId);
  }
  assert.ok(arrived > runs * 0.17 && arrived < runs * 0.33, `${arrived} of ${runs}`);
  const full = { ...inShop("spare-none", 99), vouchers: VOUCHER_IDS };
  assert.ok(!rerollShop({ ...full, shop: { ...full.shop!, offers: [] } }).shop!.offers.some(({ kind }) => kind === "voucher"));
});

test("one voucher waits per stage and a bought one is gone until the next", () => {
  const shop = inShop();
  const offer = shop.shop!.offers.find(({ kind }) => kind === "voucher")!;
  const bought = buyVoucher(shop, offer.id);
  assert.equal(bought.coins, shop.coins - 10);
  assert.throws(() => buyVoucher(bought, offer.id));
  const nextShop = clear(startRound(leaveShop(bought)));
  assert.equal(nextShop.ante, 1);
  assert.ok(!nextShop.shop!.offers.some(({ kind }) => kind === "voucher"));
  assert.ok(voucherForStage({ ...bought, ante: 2 }));
  for (const { id, coreSlots } of DECKS) {
    const seen = VOUCHER_IDS.map((_, index) => voucherForStage({ seed: "s", deckId: id, ante: index + 1 }));
    assert.equal(seen.includes("core-socket"), coreSlots < 5, id);
  }
});

test("each voucher changes exactly the rule it names", () => {
  const shop = inShop();
  const base = rulesOf(shop);
  const after = (id: VoucherId) => rulesOf(install(shop, id));
  assert.equal(after("spare-hand").hands, base.hands + 1);
  assert.equal(after("spare-discard").discards, base.discards + 1);
  assert.equal(after("wide-hand").handSize, base.handSize + 1);
  assert.equal(after("core-socket").coreSlots, base.coreSlots + 1);
  assert.equal(after("interest").reserveCap, base.reserveCap * 2);
  assert.equal(after("reactor-amp").reactionPower, base.reactionPower * 1.5);

  const next = startRound(leaveShop(install(install(install(shop, "spare-hand"), "spare-discard"), "wide-hand")));
  assert.deepEqual([next.handsLeft, next.discardsLeft, next.hand.length], [base.hands + 1, base.discards + 1, base.handSize + 1]);

  assert.equal(install(shop, "reroll-valve").shop!.rerollCost, shop.shop!.rerollCost - 2);
  const cheap = install(shop, "wholesale").shop!.offers;
  shop.shop!.offers.forEach((offer, index) => assert.ok(cheap[index].price < offer.price || offer.price === 1, offer.id));
  assert.equal(deckOf(shop).hands, base.hands, "the deck itself is untouched");
});

test("pattern packs raise the chosen patterns and catalyst packs fill a slot", () => {
  const shop = inShop();
  const large = openPack(shop, "pattern-large");
  const picks = large.packOpening!.choices.slice(0, 2);
  assert.equal(new Set(large.packOpening!.choices.map((choice) => choice.kind === "pattern" && choice.handType)).size, 5);
  const raised = takePackChoices(large, picks.map(({ id }) => id));
  for (const pick of picks) {
    assert.ok(pick.kind === "pattern");
    assert.equal(raised.handLevels[pick.handType], shop.handLevels[pick.handType] + 1);
  }

  const bare = { ...shop, catalysts: [] };
  const opened = openPack(bare, "catalyst");
  const got = takePackChoices(opened, [opened.packOpening!.choices[0].id]);
  assert.equal(got.catalysts.length, 1);
  assert.throws(() => openPack({ ...shop, catalysts: CATALYST_IDS.slice(0, CATALYST_SLOTS) }, "catalyst"));
});

test("a pack can be closed without taking anything", () => {
  const shop = inShop();
  for (const kind of ["standard", "large", "premium", "modifier", "upgrade", "pattern", "catalyst"] as const) {
    const opened = openPack({ ...shop, catalysts: [] }, kind);
    const closed = takePackChoices(opened, []);
    assert.ok(!closed.packOpening);
    assert.deepEqual([closed.deck, closed.jokers, closed.handLevels, closed.catalysts], [opened.deck, opened.jokers, opened.handLevels, opened.catalysts]);
  }
  assert.throws(() => takePackChoices(openPack(shop, "large"), ["nope"]));
});

test("stacked discounts round once and a discounted core never sells for a profit", () => {
  const stocked = withOffer(inShop(), { id: "cheap", kind: "joker", jokerId: "crimson-prism", price: 4, fullPrice: 8 });
  const half: RunState = { ...stocked, shop: { ...stocked.shop!, priceFactor: 0.5 } };
  const cheap = buyVoucher(withOffer(withOffer(half, { id: "w", kind: "voucher", voucherId: "wholesale", price: 1 }), { id: "three", kind: "hand-upgrade", handType: "pair", price: 2, fullPrice: 3 }), "w");
  assert.equal(cheap.shop!.offers.find(({ id }) => id === "three")!.price, 1);
  const owned = buyJoker(cheap, "cheap");
  assert.equal(owned.coins, cheap.coins - 3);
  assert.equal(sellJoker(owned, owned.jokers.at(-1)!.instanceId).coins, cheap.coins);
});

test("cores and catalysts can be sold in any phase until the run ends", () => {
  const base = { ...createRun({ seed: "sell-anywhere" }), coins: 5, catalysts: ["low-pulse", "final-spark"] as const, jokers: [{ instanceId: "c1", jokerId: "hot-swap" as const, acquiredRound: 0 }] };
  for (const phase of ["select", "playing", "reward", "shop"] as const) {
    const soldCore = sellJoker({ ...base, phase }, "c1");
    assert.deepEqual([soldCore.jokers.length, soldCore.coins], [0, 9]);
    const soldCatalyst = sellCatalyst(soldCore, "final-spark");
    assert.deepEqual([[...soldCatalyst.catalysts], soldCatalyst.coins], [["low-pulse"], 13]);
    assert.throws(() => sellCatalyst(soldCatalyst, "final-spark"));
  }
  assert.throws(() => sellJoker({ ...base, phase: "lost" }, "c1"));
  assert.throws(() => sellCatalyst({ ...base, phase: "won" }, "low-pulse"));
});
