import { CATALYSTS } from "./catalysts";
import { linkWeight } from "./core-links";
import { CARD_COLORS, JOKER_CATALOG, JOKER_IDS, RARITIES, RARITY_INFO } from "./constants";
import { nextRandom, randomInt } from "./rng";
import {
  HAND_TYPES,
  type CardEnhancement,
  type CardPackKind,
  type CardRank,
  type CardRarity,
  type CatalystId,
  type GameCard,
  type HandType,
  type JokerId,
  type PackChoice,
} from "./types";

export interface PackDefinition {
  readonly revealCount: number;
  readonly pickCount: number;
  readonly contents: "card" | "modifier" | "upgrade" | "pattern" | "catalyst";
  readonly weights: Readonly<Record<CardRarity, number>>;
}

export const PACK_DEFINITIONS: Readonly<Record<CardPackKind, PackDefinition>> = {
  standard: {
    revealCount: 3,
    pickCount: 1,
    contents: "card",
    weights: { common: 70, uncommon: 25, rare: 5, legendary: 0 },
  },
  large: {
    revealCount: 5,
    pickCount: 2,
    contents: "card",
    weights: { common: 60, uncommon: 28, rare: 10, legendary: 2 },
  },
  premium: {
    revealCount: 5,
    pickCount: 2,
    contents: "card",
    weights: { common: 40, uncommon: 40, rare: 18, legendary: 2 },
  },
  modifier: {
    revealCount: 3,
    pickCount: 1,
    contents: "modifier",
    weights: { common: 46, uncommon: 35, rare: 16, legendary: 3 },
  },
  upgrade: {
    revealCount: 3,
    pickCount: 1,
    contents: "upgrade",
    weights: { common: 55, uncommon: 30, rare: 13, legendary: 2 },
  },
  pattern: {
    revealCount: 3,
    pickCount: 1,
    contents: "pattern",
    weights: { common: 45, uncommon: 35, rare: 16, legendary: 4 },
  },
  "pattern-large": {
    revealCount: 5,
    pickCount: 2,
    contents: "pattern",
    weights: { common: 45, uncommon: 35, rare: 16, legendary: 4 },
  },
  catalyst: {
    revealCount: 3,
    pickCount: 1,
    contents: "catalyst",
    weights: { common: 48, uncommon: 34, rare: 15, legendary: 3 },
  },
  supply: {
    revealCount: 3,
    pickCount: 1,
    contents: "card",
    weights: { common: 70, uncommon: 25, rare: 5, legendary: 0 },
  },
  glitch: {
    revealCount: 5,
    pickCount: 2,
    contents: "card",
    weights: { common: 40, uncommon: 40, rare: 18, legendary: 2 },
  },
};

const UPGRADE_RARITY: Readonly<Record<CardEnhancement, CardRarity>> = {
  minted: "common",
  charged: "uncommon",
  amplified: "rare",
  overclocked: "legendary",
};

export const PATTERN_RARITY: Readonly<Record<HandType, CardRarity>> = {
  "high-card": "common",
  pair: "common",
  "two-pair": "common",
  "three-of-a-kind": "uncommon",
  straight: "uncommon",
  flush: "uncommon",
  "full-house": "rare",
  "four-of-a-kind": "rare",
  "straight-flush": "legendary",
};

/** The odds every single offer uses, outside packs that promise better. */
const SHELF_WEIGHTS = Object.fromEntries(RARITIES.map((rarity) => [rarity, RARITY_INFO[rarity].weight])) as Record<CardRarity, number>;

export const coreRarity = (id: JokerId): CardRarity => JOKER_CATALOG[id].rarity;
export const catalystRarity = (id: CatalystId): CardRarity => CATALYSTS[id].rarity;

function availableWeightedRarity(
  weights: Readonly<Record<CardRarity, number>>,
  available: ReadonlySet<CardRarity>,
  rngState: number,
): { readonly rarity: CardRarity; readonly rngState: number } {
  const total = RARITIES.reduce(
    (sum, rarity) => sum + (available.has(rarity) ? weights[rarity] : 0),
    0,
  );
  if (total <= 0) {
    const fallback = RARITIES.find((rarity) => available.has(rarity));
    if (!fallback) throw new Error("팩에 남은 희귀도 풀이 없습니다.");
    return { rarity: fallback, rngState };
  }
  const roll = nextRandom(rngState);
  let cursor = roll.value * total;
  for (const rarity of RARITIES) {
    if (!available.has(rarity)) continue;
    cursor -= weights[rarity];
    if (cursor <= 0) return { rarity, rngState: roll.nextState };
  }
  return {
    rarity: RARITIES.findLast((rarity) => available.has(rarity))!,
    rngState: roll.nextState,
  };
}

function enhancementForRarity(
  rarity: CardRarity,
  rngState: number,
): { readonly enhancement?: CardEnhancement; readonly rngState: number } {
  if (rarity === "common") return { rngState };
  if (rarity === "uncommon") {
    const roll = randomInt(rngState, 0, 2);
    return {
      enhancement: roll.value === 0 ? "charged" : "minted",
      rngState: roll.nextState,
    };
  }
  if (rarity === "rare") return { enhancement: "amplified", rngState };
  return { enhancement: "overclocked", rngState };
}

function generateCardChoices(
  packKind: CardPackKind,
  idPrefix: string,
  initialRngState: number,
): { readonly choices: readonly PackChoice[]; readonly rngState: number } {
  const definition = PACK_DEFINITIONS[packKind];
  const basePool = CARD_COLORS.flatMap((color) =>
    Array.from({ length: 10 }, (_, rank) => ({ color, rank: rank as CardRank })),
  );
  let rngState = initialRngState;
  const choices: PackChoice[] = [];

  for (let index = 0; index < definition.revealCount; index += 1) {
    const rarityRoll = availableWeightedRarity(
      definition.weights,
      new Set(RARITIES),
      rngState,
    );
    rngState = rarityRoll.rngState;
    const baseRoll = randomInt(rngState, 0, basePool.length);
    rngState = baseRoll.nextState;
    const [base] = basePool.splice(baseRoll.value, 1);
    const enhancementRoll = enhancementForRarity(rarityRoll.rarity, rngState);
    rngState = enhancementRoll.rngState;
    const card: GameCard = {
      id: `${idPrefix}-card-${index}-${base.color}-${base.rank}`,
      color: base.color,
      rank: base.rank,
      rarity: rarityRoll.rarity,
      ...(enhancementRoll.enhancement
        ? { enhancement: enhancementRoll.enhancement }
        : {}),
    };
    choices.push({
      id: `${idPrefix}-choice-${index}`,
      kind: "card",
      rarity: rarityRoll.rarity,
      card,
    });
  }
  return { choices, rngState };
}

/** Draws distinct items, rarity first, so rare ones stay rare in any pool. `favour` weighs those of one rarity against each other. */
export function drawByRarity<Item>(
  items: readonly Item[],
  count: number,
  rarityOf: (item: Item) => CardRarity,
  initialRngState: number,
  weights: Readonly<Record<CardRarity, number>> = SHELF_WEIGHTS,
  favour: (item: Item) => number = () => 1,
): { readonly drawn: readonly { readonly item: Item; readonly rarity: CardRarity }[]; readonly rngState: number } {
  const pool = [...items];
  const drawn: { item: Item; rarity: CardRarity }[] = [];
  let rngState = initialRngState;
  while (drawn.length < count && pool.length > 0) {
    const roll = availableWeightedRarity(weights, new Set(pool.map(rarityOf)), rngState);
    const candidates = pool.filter((item) => rarityOf(item) === roll.rarity);
    const pick = nextRandom(roll.rngState);
    rngState = pick.nextState;
    let left = pick.value * candidates.reduce((sum, candidate) => sum + favour(candidate), 0);
    const item = candidates.find((candidate) => (left -= favour(candidate)) < 0) ?? candidates[candidates.length - 1];
    pool.splice(pool.indexOf(item), 1);
    drawn.push({ item, rarity: roll.rarity });
  }
  return { drawn, rngState };
}

/** What the run already holds never comes out of a pack again. */
export interface PackPool {
  readonly ownedCores: readonly JokerId[];
  readonly catalysts: readonly CatalystId[];
}

const EMPTY_POOL: PackPool = { ownedCores: [], catalysts: [] };

export const PackGenerator = {
  generate(
    packKind: CardPackKind,
    idPrefix: string,
    initialRngState: number,
    { ownedCores, catalysts }: PackPool = EMPTY_POOL,
  ): { readonly choices: readonly PackChoice[]; readonly rngState: number } {
    const definition = PACK_DEFINITIONS[packKind];
    const draw = <Item>(items: readonly Item[], rarityOf: (item: Item) => CardRarity, toChoice: (item: Item, rarity: CardRarity, id: string) => PackChoice, favour?: (item: Item) => number) => {
      const { drawn, rngState } = drawByRarity(items, definition.revealCount, rarityOf, initialRngState, definition.weights, favour);
      return { choices: drawn.map(({ item, rarity }, index) => toChoice(item, rarity, `${idPrefix}-choice-${index}`)), rngState };
    };
    switch (definition.contents) {
      case "modifier":
        return draw(JOKER_IDS.filter((id) => !ownedCores.includes(id)), coreRarity, (jokerId, rarity, id) => ({ id: `${id}-${jokerId}`, kind: "modifier", rarity, jokerId }), linkWeight(ownedCores));
      case "upgrade":
        return draw(Object.keys(UPGRADE_RARITY) as CardEnhancement[], (enhancement) => UPGRADE_RARITY[enhancement], (enhancement, rarity, id) => ({ id: `${id}-${enhancement}`, kind: "upgrade", rarity, enhancement }));
      case "pattern":
        return draw(HAND_TYPES, (handType) => PATTERN_RARITY[handType], (handType, rarity, id) => ({ id: `${id}-${handType}`, kind: "pattern", rarity, handType }));
      case "catalyst":
        return draw(catalysts, catalystRarity, (catalystId, rarity, id) => ({ id: `${id}-${catalystId}`, kind: "catalyst", rarity, catalystId }));
      case "card":
        return generateCardChoices(packKind, idPrefix, initialRngState);
    }
  },
} as const;
