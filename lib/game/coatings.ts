import { rankChipValue } from "./constants";
import { CARD_ENHANCEMENT_CONFIG } from "./garage-config";
import { NO_LUCK, ODDS, type Luck } from "./luck";
import type { CardRarity, AppliedEffect, CoatingId, GameCard } from "./types";

const GILT_COINS = 1;
export const BOUNTY_COINS = 3;
export const SALVAGE_COINS = 1;
const HEATSINK_BOOST = 1.2;
const GROWTH_POWER = 6;
const VOLATILE_BOOST = 1.5;
export const VOLATILE_USES = 3;
export const TRIGGER_FACTOR = 3;
const LUCKY_HEAT = 15;

/** When a coating acts. */
export type CoatingMoment = "burn" | "play" | "hold" | "discard";

export interface CoatingDefinition {
  readonly id: CoatingId;
  readonly name: string;
  readonly description: string;
  readonly rarity: CardRarity;
  readonly moment: CoatingMoment;
}

export const COATING_MOMENTS: Readonly<Record<CoatingMoment, string>> = {
  burn: "연소할 때",
  play: "낼 때",
  hold: "들고 있을 때",
  discard: "배출할 때",
};

/** Painted onto one card by a catalyst. The card keeps it for the rest of the run. */
export const COATINGS: Readonly<Record<CoatingId, CoatingDefinition>> = {
  gilt: { id: "gilt", name: "금박", rarity: "uncommon", moment: "hold", description: `점화할 때 손에 들고 있으면 +${GILT_COINS}¢` },
  heatsink: { id: "heatsink", name: "축열", rarity: "uncommon", moment: "hold", description: `점화할 때 손에 들고 있으면 온도 ×${HEATSINK_BOOST}` },
  bounty: { id: "bounty", name: "현상금", rarity: "common", moment: "play", description: `이 카드를 내서 라운드를 끝내면 +${BOUNTY_COINS}¢` },
  conductive: { id: "conductive", name: "전도", rarity: "uncommon", moment: "burn", description: "이 카드가 낀 반응은 연쇄를 1번 더 셈" },
  rekindle: { id: "rekindle", name: "재점화", rarity: "rare", moment: "burn", description: "연소하면 숫자와 강화를 한 번 더 계산" },
  growth: { id: "growth", name: "성장", rarity: "uncommon", moment: "burn", description: `연소할 때마다 이 카드의 연료가 ${GROWTH_POWER}씩 계속 커짐` },
  volatile: { id: "volatile", name: "휘발", rarity: "legendary", moment: "burn", description: `연소하면 온도 ×${VOLATILE_BOOST}, ${VOLATILE_USES}번 연소하면 카드가 사라짐` },
  trigger: { id: "trigger", name: "촉발", rarity: "rare", moment: "burn", description: `이 카드가 낀 반응의 위력 ${TRIGGER_FACTOR}배` },
  settling: { id: "settling", name: "응고", rarity: "common", moment: "burn", description: "연소하면 원소가 그 자리에 굳어 라운드 끝까지 남음" },
  salvage: { id: "salvage", name: "회수", rarity: "common", moment: "discard", description: `배출하면 +${SALVAGE_COINS}¢` },
  lucky: { id: "lucky", name: "행운", rarity: "uncommon", moment: "burn", description: `연소할 때마다 1/${ODDS.luckyCoat} 확률로 온도 +${LUCKY_HEAT}` },
};

export const COATING_IDS = Object.keys(COATINGS) as CoatingId[];

type Values = Pick<AppliedEffect, "chips" | "multiplier" | "xMultiplier" | "coins">;

function enhancementValues({ enhancement }: GameCard): Values {
  const { power, hype, coins } = enhancement ? CARD_ENHANCEMENT_CONFIG[enhancement] : {};
  return { ...(power ? { chips: power } : {}), ...(hype ? { multiplier: hype } : {}), ...(coins ? { coins } : {}) };
}

/** What the coating itself adds the `nth` time the card burns in a hand. */
function coatingValues({ id, coating, coatingUses = 0 }: GameCard, luck: Luck, nth = 0): Values {
  if (coating === "lucky" && luck(`lucky:${id}:${nth}`, ODDS.luckyCoat)) return { multiplier: LUCKY_HEAT };
  if (coating === "growth") return { chips: GROWTH_POWER * (coatingUses + 1) };
  if (coating === "volatile" && coatingUses < VOLATILE_USES) return { xMultiplier: VOLATILE_BOOST };
  return {};
}

/** What one more burn of this card is worth, after `burned` earlier ones in the same hand. */
export function reburn(held: GameCard, burned = 0, luck: Luck = NO_LUCK): Values {
  const card = { ...held, coatingUses: (held.coatingUses ?? 0) + burned };
  const enhanced = enhancementValues(card);
  const coated = coatingValues(card, luck, burned);
  const multiplier = (enhanced.multiplier ?? 0) + (coated.multiplier ?? 0);
  return { ...enhanced, ...coated, ...(multiplier ? { multiplier } : {}), chips: rankChipValue(card.rank) + (enhanced.chips ?? 0) + (coated.chips ?? 0) };
}

const hasValue = (values: Values) => Object.keys(values).length > 0;

/** Effects of the enhancements and coatings on the cards that burn. */
export function burnEffects(cards: readonly GameCard[], luck: Luck = NO_LUCK): readonly AppliedEffect[] {
  return cards.flatMap((card) => {
    const effects: AppliedEffect[] = [];
    if (card.enhancement) {
      const { name, description } = CARD_ENHANCEMENT_CONFIG[card.enhancement];
      effects.push({ sourceId: `enhancement-${card.enhancement}`, sourceName: name, description, ...enhancementValues(card), sourceCardId: card.id, sourceKind: "card" });
    }
    if (card.coating) {
      const values = card.coating === "rekindle" ? reburn(card) : coatingValues(card, luck);
      if (hasValue(values)) effects.push(coatingEffect(card, card.coating, values));
    }
    return effects;
  });
}

/** Effects of coated cards that stay in the hand while others are played. */
export function heldEffects(cards: readonly GameCard[]): readonly AppliedEffect[] {
  return cards.flatMap((card) => {
    if (card.coating === "gilt") return [coatingEffect(card, "gilt", { coins: GILT_COINS })];
    if (card.coating === "heatsink") return [coatingEffect(card, "heatsink", { xMultiplier: HEATSINK_BOOST })];
    return [];
  });
}

function coatingEffect(card: GameCard, id: CoatingId, values: Values): AppliedEffect {
  return { sourceId: `coating-${id}`, sourceName: `${COATINGS[id].name} 코팅`, description: COATINGS[id].description, ...values, sourceCardId: card.id, sourceKind: "card" };
}

/** The card after burning so many times in a hand, or null once its coating has used it up. */
export function wearCoating(card: GameCard, burns: number): GameCard | null {
  if (card.coating !== "growth" && card.coating !== "volatile") return card;
  const coatingUses = (card.coatingUses ?? 0) + burns;
  return card.coating === "volatile" && coatingUses >= VOLATILE_USES ? null : { ...card, coatingUses };
}
