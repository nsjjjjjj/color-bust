import assert from "node:assert/strict";
import test from "node:test";
import {
  chooseStarterMod,
  claimRoundReward,
  createRun,
  leaveShop,
  nextRound,
  playHand,
  rerollShop,
  skipRound,
  startRound,
} from "../lib/game/engine";
import { SKIP_TAG_CATALOG, roundsUntilBoss, skipTagForRound } from "../lib/game/constants";
import type { RunState, SkipTagId } from "../lib/game/types";

const TAGS = Object.keys(SKIP_TAG_CATALOG) as SkipTagId[];

function routeRun(seed = "route"): RunState {
  return chooseStarterMod(createRun({ seed, openOnRoute: true }), null);
}

/** Finds a run whose first skip pays the requested reward. */
function runOffering(tag: SkipTagId): RunState {
  for (let index = 0; index < 500; index += 1) {
    const seed = `offer-${index}`;
    if (skipTagForRound(1, "small", seed) === tag) return routeRun(seed);
  }
  throw new Error(`no seed offers ${tag}`);
}

function clear(state: RunState): RunState {
  return playHand({ ...state, target: 1 }, [state.hand[0].id]).state;
}

test("route screen precedes each round and matches a direct next-round deal", () => {
  const route = routeRun();
  assert.equal(route.phase, "select");
  assert.throws(() => playHand(route, [route.hand[0].id]));
  const shop = claimRoundReward(clear(startRound(route)));
  const select = leaveShop(shop);
  assert.deepEqual([select.phase, select.round, select.roundNumber], ["select", "surge", 2]);
  const dealt = startRound(select);
  const direct = nextRound(shop);
  assert.deepEqual(dealt.hand, direct.hand);
  assert.equal(dealt.target, direct.target);
});

test("skipping walks to the boss, never past it, and keeps rewards distinct", () => {
  let state = routeRun();
  assert.equal(new Set((["small", "surge", "big"] as const).map((round) => skipTagForRound(1, round, state.seed))).size, 3);
  for (let left = 3; left > 0; left -= 1) {
    assert.equal(roundsUntilBoss(state.round), left);
    state = skipRound(state);
  }
  assert.equal(state.round, "boss");
  assert.equal(state.stats.roundsSkipped, 3);
  assert.equal(skipTagForRound(1, "boss", state.seed), null);
  assert.throws(() => skipRound(state), /건너뛸 수 없습니다/);
});

test("every skip reward is offered by some seed", () => {
  for (const tag of TAGS) assert.ok(runOffering(tag));
});

test("instant skip rewards apply once", () => {
  const cash = runOffering("cash-drop");
  assert.equal(skipRound(cash).coins, cash.coins + 10);
  const overload = runOffering("overload");
  assert.equal(skipRound(overload).handLevels.pair, 3);
  const market = runOffering("black-market");
  assert.equal(skipRound(market).jokers.length, 1);
  const surge = skipRound(runOffering("deck-surge"));
  assert.equal(surge.deck?.filter((card) => card.enhancement).length, 3);
  assert.equal(startRound(surge).deck?.filter((card) => card.enhancement).length, 3);
});

test("extra hand and discard tags are consumed by the next played round", () => {
  const hand = startRound(skipRound(runOffering("extra-hand")));
  assert.equal(hand.handsLeft, 5);
  assert.deepEqual(hand.tags, []);
  assert.equal(startRound(skipRound(runOffering("extra-discard"))).discardsLeft, 6);
});

test("half-price coupon discounts one shop including rerolls", () => {
  const skipped = { ...skipRound(runOffering("half-price")), coins: 90 };
  const shop = claimRoundReward(clear(startRound(skipped)));
  assert.equal(shop.shop?.priceFactor, 0.5);
  assert.ok(shop.shop!.offers.every((offer) => offer.price <= 5));
  assert.equal(rerollShop(shop).shop?.priceFactor, 0.5);
  assert.deepEqual(shop.tags, []);
});

test("boss bounty waits for the boss and pays once", () => {
  let state = skipRound(runOffering("boss-bounty"));
  while (state.round !== "boss") {
    const cleared = clear(startRound(state));
    assert.equal(cleared.pendingReward?.tagBonus, undefined);
    state = leaveShop(claimRoundReward(cleared));
  }
  const boss = clear(startRound(state));
  assert.equal(boss.pendingReward?.tagBonus, 15);
  const paid = claimRoundReward(boss);
  assert.equal(paid.coins, boss.coins + boss.pendingReward!.total);
  assert.ok(!paid.tags?.includes("boss-bounty"));
});
