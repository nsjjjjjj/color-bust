import { CATALYST_IDS, catalystPrice } from "./catalysts";
import {
  HAND_TYPES,
  type CardPackKind,
  type DeckWorkKind,
  type HandType,
  type RunState,
  type ShopOffer,
  type ShopState,
} from "./types";
import {
  CARD_COLORS,
  JOKER_CATALOG,
  JOKER_IDS,
} from "./constants";
import {
  CARD_PACK_CONFIG,
  DECK_WORK_CONFIG,
  GARAGE_OFFER_COUNTS,
} from "./garage-config";
import { linkWeight } from "./core-links";
import { GUIDED_OPENS } from "./guided";
import { catalystRarity, coreRarity, drawByRarity } from "./packs";
import { nextRandom, randomInt } from "./rng";
import { VOUCHER_PRICE, rulesOf, spareVouchers, voucherOffer, type TableRules } from "./vouchers";

/** How often the special cell holds a catalyst instead of deck work. */
const CATALYST_SHARE = 0.65;

/** How often a reroll fills the empty place for core equipment. */
export const VOUCHER_REROLL_CHANCE = 0.25;

const PACK_KIND_WEIGHTS: readonly {
  readonly kind: Exclude<CardPackKind, "supply" | "glitch">;
  readonly weight: number;
}[] = [
  { kind: "standard", weight: 22 },
  { kind: "large", weight: 12 },
  { kind: "premium", weight: 9 },
  { kind: "modifier", weight: 14 },
  { kind: "upgrade", weight: 11 },
  { kind: "pattern", weight: 18 },
  { kind: "pattern-large", weight: 8 },
  { kind: "catalyst", weight: 22 },
];

function choosePackKind(
  candidates: typeof PACK_KIND_WEIGHTS,
  rngState: number,
): { readonly kind: Exclude<CardPackKind, "supply" | "glitch">; readonly rngState: number } {
  const total = candidates.reduce((sum, candidate) => sum + candidate.weight, 0);
  const roll = nextRandom(rngState);
  let cursor = roll.value * total;
  for (const candidate of candidates) {
    cursor -= candidate.weight;
    if (cursor <= 0) return { kind: candidate.kind, rngState: roll.nextState };
  }
  return { kind: candidates[candidates.length - 1].kind, rngState: roll.nextState };
}

/**
 * Stocks the shop. A reroll brings a new rack and new packs. Core equipment
 * that was not bought stays; an empty place for it is filled now and then.
 */
export function generateShop(
  state: RunState,
  rerolls = 0,
  priceFactor = 1,
): { readonly shop: ShopState; readonly rngState: number } {
  let rngState = state.rngState;
  const { catalyst, deckWorkAndPacks, voucher: vouchersOpen } = GUIDED_OPENS;
  const isOpen = (round: number) => !state.guided || state.roundNumber >= round;
  const rules = rulesOf(state);
  const priceScale = priceFactor * rules.priceFactor;
  const priced = (offer: ShopOffer): ShopOffer => ({ ...offer, fullPrice: offer.price, price: Math.max(1, Math.round(offer.price * priceScale)) });
  const idBase = `shop-${state.roundNumber}-${rerolls}`;
  const rack: ShopOffer[] = [];

  const cores = drawByRarity(
    JOKER_IDS.filter((id) => !state.jokers.some(({ jokerId }) => jokerId === id)),
    GARAGE_OFFER_COUNTS.mods,
    coreRarity,
    rngState,
    undefined,
    linkWeight(state.jokers.map(({ jokerId }) => jokerId)),
  );
  rngState = cores.rngState;
  rack.push(...cores.drawn.map(({ item: jokerId }, index): ShopOffer => (
    { id: `${idBase}-joker-${index}-${jokerId}`, kind: "joker", price: JOKER_CATALOG[jokerId].price, jokerId }
  )));

  const handCandidates: HandType[] = [...HAND_TYPES];
  for (let index = 0; index < GARAGE_OFFER_COUNTS.pattern; index += 1) {
    const selected = randomInt(rngState, 0, handCandidates.length);
    rngState = selected.nextState;
    const [handType] = handCandidates.splice(selected.value, 1);
    const price = 3 + Math.floor((state.handLevels[handType] - 1) / 3);
    rack.push({ id: `${idBase}-upgrade-${index}-${handType}`, kind: "hand-upgrade", price, handType });
  }

  const catalysts = isOpen(catalyst) ? CATALYST_IDS.filter((id) => !state.catalysts.includes(id)) : [];
  const works = isOpen(deckWorkAndPacks) ? Object.keys(DECK_WORK_CONFIG) as DeckWorkKind[] : [];
  for (let index = 0; index < GARAGE_OFFER_COUNTS.special; index += 1) {
    const coin = nextRandom(rngState);
    rngState = coin.nextState;
    if (catalysts.length > 0 && (coin.value < CATALYST_SHARE || works.length === 0)) {
      const { drawn: [{ item: catalystId }], rngState: next } = drawByRarity(catalysts, 1, catalystRarity, rngState);
      rngState = next;
      catalysts.splice(catalysts.indexOf(catalystId), 1);
      rack.push({ id: `${idBase}-catalyst-${index}-${catalystId}`, kind: "catalyst", price: catalystPrice(catalystId), catalystId });
    } else if (works.length > 0) {
      const selected = randomInt(rngState, 0, works.length);
      rngState = selected.nextState;
      const [work] = works.splice(selected.value, 1);
      let targetColor;
      if (work === "recolor") {
        const colorRoll = randomInt(rngState, 0, CARD_COLORS.length);
        rngState = colorRoll.nextState;
        targetColor = CARD_COLORS[colorRoll.value];
      }
      rack.push({
        id: `${idBase}-deck-${index}-${work}`,
        kind: "deck-work",
        price: DECK_WORK_CONFIG[work].price,
        work,
        ...(targetColor ? { targetColor } : {}),
      });
    }
  }

  const sold = state.shop?.soldOfferIds ?? [];
  const kept = rerolls > 0 ? state.shop?.offers.find(({ id, kind }) => kind === "voucher" && !sold.includes(id)) : undefined;
  const shelf: ShopOffer[] = [];
  if (!kept && isOpen(vouchersOpen)) {
    if (rerolls === 0) {
      const voucher = voucherOffer(state);
      if (voucher) shelf.push(voucher);
    } else {
      const spare = spareVouchers(state);
      const chance = nextRandom(rngState);
      rngState = chance.nextState;
      if (spare.length > 0 && chance.value < VOUCHER_REROLL_CHANCE) {
        const selected = randomInt(rngState, 0, spare.length);
        rngState = selected.nextState;
        const voucherId = spare[selected.value];
        shelf.push({ id: `${idBase}-voucher-${voucherId}`, kind: "voucher", price: VOUCHER_PRICE, voucherId });
      }
    }
  }
  const availablePacks = !isOpen(deckWorkAndPacks)
    ? []
    : PACK_KIND_WEIGHTS.filter(({ kind }) => kind !== "catalyst" || isOpen(catalyst));
  for (let index = 0; index < GARAGE_OFFER_COUNTS.packs && availablePacks.length > 0; index += 1) {
    const { kind, rngState: next } = choosePackKind(availablePacks, rngState);
    rngState = next;
    availablePacks.splice(availablePacks.findIndex((candidate) => candidate.kind === kind), 1);
    shelf.push({ id: `${idBase}-pack-${index}-${kind}`, kind: "card-pack", price: CARD_PACK_CONFIG[kind].price, packKind: kind });
  }

  return {
    shop: {
      id: `shop-${state.runId}-${state.roundNumber}-${rerolls}`,
      offers: [...rack.map(priced), ...(kept ? [kept] : []), ...shelf.map(priced)],
      soldOfferIds: [],
      rerollCost: rerollCost(rerolls, rules),
      rerolls,
      ...(priceFactor === 1 ? {} : { priceFactor }),
    },
    rngState,
  };
}

export function rerollCost(rerolls: number, { priceFactor, rerollDiscount }: Pick<TableRules, "priceFactor" | "rerollDiscount">): number {
  return Math.max(0, Math.ceil((2 + rerolls) * priceFactor) - rerollDiscount);
}
