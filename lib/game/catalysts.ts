import { rulesOf } from "./vouchers";
import { RARITY_INFO } from "./constants";
import { COATINGS, COATING_IDS, COATING_MOMENTS } from "./coatings";
import { MINIMUM_RUN_DECK_SIZE } from "./garage-config";
import type { AppliedEffect, CardEnhancement, CardRarity, CatalystId, CoatingId, RunState } from "./types";

export const CATALYST_SLOTS = 3;
/** Cards a hand may hold beyond its normal size until the next refill. */
export const HAND_OVERFLOW = 3;
export const CATALYST_DRAW = 3;
export const FUSE_LINKS = 3;
/** POWER per stage a vial adds to every hand left in the round. */
export const VIAL_POISON = 12;
/** POWER per stage that condensed rage adds to the next hand. */
const RAGE_FUEL = 60;
export const PURGE_CARDS = 4;
export const PURGE_COINS = 10;
export const PRESS_COINS = 10;
export const CRUCIBLE_CATALYSTS = 2;
export const BLUEPRINT_LEVELS = 2;

export interface CatalystDefinition {
  readonly id: CatalystId;
  readonly name: string;
  readonly description: string;
  readonly rarity: CardRarity;
  /** Hand cards the player picks for it. */
  readonly targets?: { readonly min: number; readonly max: number };
  /** Waits on the table and joins the next hand. */
  readonly boost?: { readonly chipsPerStage?: number; readonly xMultiplier?: number; readonly links?: number };
  /** Painted onto the chosen card for the rest of the run, over any coating it had. */
  readonly coating?: CoatingId;
  /** Worked into the chosen cards for the rest of the run, over any they had. */
  readonly enhancement?: CardEnhancement;
  /** Needs no hand, so the shop and the route screen allow it too. */
  readonly anywhere?: boolean;
  /** Cards of the hand it takes out of the deck for good, when that is not the number picked. */
  readonly destroys?: number;
  /** Needs an empty core slot. */
  readonly givesCore?: boolean;
  /** Works only on the last hand of a round. */
  readonly lastHandOnly?: boolean;
  /** Cards it adds to the hand. */
  readonly adds?: number;
}

/** Plain coatings cover two cards; the ones that carry a build cover one. */
const WIDE_COATS: ReadonlySet<CoatingId> = new Set(["heatsink", "conductive", "growth", "settling", "salvage", "lucky"]);

const coats = Object.fromEntries(COATING_IDS.map((coating): [CatalystId, CatalystDefinition] => {
  const { name, description, moment, rarity } = COATINGS[coating];
  const id = `coat-${coating}` as const;
  const max = WIDE_COATS.has(coating) ? 2 : 1;
  return [id, { id, name: `${name} 코팅`, description: `고른 카드 ${max === 1 ? "1장" : "1~2장"}에 바릅니다. ${COATING_MOMENTS[moment]}: ${description}`, rarity, targets: { min: 1, max }, coating }];
})) as Record<`coat-${CoatingId}`, CatalystDefinition>;

/** One-use cards: each does one thing at once, to the next hand, or to a card for good, and is gone. */
export const CATALYSTS: Readonly<Record<CatalystId, CatalystDefinition>> = {
  "low-pulse": { id: "low-pulse", name: "심해의 맥동", rarity: "common", description: `카드 ${CATALYST_DRAW}장을 더 뽑습니다`, adds: CATALYST_DRAW },
  "precision-glass": { id: "precision-glass", name: "유리 단검", rarity: "rare", description: "다음 점화의 온도 ×2", boost: { xMultiplier: 2 } },
  "first-signal": { id: "first-signal", name: "점화의 불씨", rarity: "uncommon", description: "이번 라운드 점화 +1" },
  "crimson-focus": { id: "crimson-focus", name: "응축된 분노", rarity: "common", description: `다음 점화에 연료 추가 (스테이지당 +${RAGE_FUEL})`, boost: { chipsPerStage: RAGE_FUEL } },
  "prism-surge": { id: "prism-surge", name: "무지개 폭풍", rarity: "common", description: "손패를 모두 새 카드로 바꿉니다" },
  "color-overdrive": { id: "color-overdrive", name: "폭주하는 원소", rarity: "common", description: "고른 카드 2~4장을 처음 고른 카드의 원소로 영구히 바꿉니다", targets: { min: 2, max: 4 } },
  "echo-chamber": { id: "echo-chamber", name: "메아리 종", rarity: "rare", description: "고른 카드 1장을 복제해 손패와 덱에 영구히 더합니다", targets: { min: 1, max: 1 }, adds: 1 },
  "final-spark": { id: "final-spark", name: "최후의 섬광", rarity: "legendary", description: "마지막 점화의 온도 ×3", boost: { xMultiplier: 3 }, lastHandOnly: true },
  "chain-fuse": { id: "chain-fuse", name: "연쇄 도화선", rarity: "uncommon", description: `다음 점화의 연쇄 +${FUSE_LINKS}`, boost: { links: FUSE_LINKS } },
  "venom-vial": { id: "venom-vial", name: "맹독 병", rarity: "common", description: `이번 라운드의 남은 점화마다 연료 추가 (스테이지당 +${VIAL_POISON})` },
  "furnace-door": { id: "furnace-door", name: "소각로", rarity: "common", description: "고른 카드 1~2장을 덱에서 영구히 없앱니다", targets: { min: 1, max: 2 } },
  "pressure-valve": { id: "pressure-valve", name: "승압 밸브", rarity: "common", description: "고른 카드 1~2장의 숫자를 영구히 +1 (9는 0이 됩니다)", targets: { min: 1, max: 2 } },
  "mold-press": { id: "mold-press", name: "거푸집", rarity: "rare", description: "카드 2장을 고르면, 나중에 고른 카드가 처음 고른 카드와 똑같아집니다", targets: { min: 2, max: 2 } },
  "fuel-spray": { id: "fuel-spray", name: "연료 분사기", rarity: "common", description: "고른 카드 1~2장을 영구히 충전: 연소할 때 연료 +25", targets: { min: 1, max: 2 }, enhancement: "charged" },
  "heat-spray": { id: "heat-spray", name: "과열 분사기", rarity: "uncommon", description: "고른 카드 1~2장을 영구히 과열: 연소할 때 온도 +4", targets: { min: 1, max: 2 }, enhancement: "amplified" },
  "mint-spray": { id: "mint-spray", name: "결정 씨앗", rarity: "uncommon", description: "고른 카드 1장을 영구히 결정화: 연소할 때 +1¢", targets: { min: 1, max: 1 }, enhancement: "minted" },
  "critical-spray": { id: "critical-spray", name: "임계 주사", rarity: "rare", description: "고른 카드 1장을 영구히 임계 상태로: 연소할 때 연료 +35, 온도 +5", targets: { min: 1, max: 1 }, enhancement: "overclocked" },
  "element-bath": { id: "element-bath", name: "원소 욕조", rarity: "rare", description: "손패 전부를 고른 카드의 원소로 영구히 바꾸고, 가진 돈을 모두 잃습니다", targets: { min: 1, max: 1 } },
  "purge-bomb": { id: "purge-bomb", name: "노심 방출", rarity: "rare", description: `손패에서 무작위 ${PURGE_CARDS}장을 덱에서 영구히 태워 없애고 +${PURGE_COINS}¢`, destroys: PURGE_CARDS },
  "twin-crucible": { id: "twin-crucible", name: "쌍둥이 도가니", rarity: "uncommon", description: `무작위 촉매 ${CRUCIBLE_CATALYSTS}개를 얻습니다 (빈 슬롯만큼)`, anywhere: true },
  "echo-flask": { id: "echo-flask", name: "되감기 병", rarity: "uncommon", description: "마지막에 쓴 촉매를 다시 얻습니다", anywhere: true },
  "core-seed": { id: "core-seed", name: "코어 씨앗", rarity: "rare", description: "무작위 코어 1개를 얻습니다 (빈 슬롯 필요)", anywhere: true, givesCore: true },
  "gold-press": { id: "gold-press", name: "금화 압축기", rarity: "uncommon", description: `가진 돈을 2배로 늘립니다 (최대 +${PRESS_COINS}¢)`, anywhere: true },
  "pattern-blueprint": { id: "pattern-blueprint", name: "패턴 설계도", rarity: "uncommon", description: `이번 런에 가장 많이 낸 패턴의 레벨 +${BLUEPRINT_LEVELS}`, anywhere: true },
  "black-sun": { id: "black-sun", name: "검은 태양", rarity: "legendary", description: "모든 패턴의 레벨 +1", anywhere: true },
  "plating-forge": { id: "plating-forge", name: "도금로", rarity: "rare", description: "무작위 코어 1개에 금속을 입힙니다: 황동 연료 +50 · 적열 온도 +10 · 프리즘 온도 ×1.5", anywhere: true },
  "core-mold": { id: "core-mold", name: "코어 주형", rarity: "legendary", description: "맨 왼쪽 코어를 복제합니다 (빈 슬롯 필요)", anywhere: true, givesCore: true },
  ...coats,
};

export const CATALYST_IDS = Object.keys(CATALYSTS) as CatalystId[];

export const catalystPrice = (id: CatalystId): number => RARITY_INFO[CATALYSTS[id].rarity].catalystPrice;

/** Why the catalyst cannot be used right now, or null when it can. */
export function catalystBlock(run: RunState, id: CatalystId, selectedCount: number): string | null {
  const { targets, adds = 0, lastHandOnly, anywhere, destroys, givesCore } = CATALYSTS[id];
  if (run.phase !== "playing" && !(anywhere && (run.phase === "shop" || run.phase === "select") && !run.packOpening)) return "라운드 중에 쓸 수 있습니다";
  if (givesCore && run.jokers.length >= rulesOf(run).coreSlots) return "코어 슬롯이 가득 찼습니다";
  if (id === "core-mold" && run.jokers.length === 0) return "복제할 코어가 없습니다";
  if (id === "plating-forge" && run.jokers.every(({ plating }) => plating)) return "금속을 입힐 코어가 없습니다";
  if (id === "gold-press" && run.coins < 1) return "가진 돈이 없습니다";
  if (id === "echo-flask") {
    if (!run.lastCatalyst) return "아직 쓴 촉매가 없습니다";
    if (run.catalysts.includes(run.lastCatalyst)) return "이미 가지고 있는 촉매입니다";
  }
  if (run.hand.length < Math.max(destroys ?? 0, targets?.min ?? 0)) return "손패가 부족합니다";
  const deckSize = run.deck?.length ?? Infinity;
  if (deckSize - (destroys ?? (id === "furnace-door" ? selectedCount : 0)) < MINIMUM_RUN_DECK_SIZE) return `덱은 ${MINIMUM_RUN_DECK_SIZE}장 밑으로 줄지 않습니다`;
  if (lastHandOnly && run.handsLeft !== 1) return "점화가 1번 남았을 때 쓸 수 있습니다";
  if (run.hand.length + adds > rulesOf(run).handSize + HAND_OVERFLOW) return "손패가 가득 찼습니다";
  if (targets && (selectedCount < targets.min || selectedCount > targets.max)) {
    return targets.min === targets.max ? `카드 ${targets.min}장을 고르세요` : `카드 ${targets.min}~${targets.max}장을 고르세요`;
  }
  return null;
}

/** The most cards it may be used on right now, or 0 when it cannot be used at all; a small deck spares fewer. */
export function catalystReach(run: RunState, id: CatalystId): number {
  const { min, max } = CATALYSTS[id].targets ?? { min: 0, max: 0 };
  let reach = 0;
  for (let count = min; count <= max; count += 1) if (!catalystBlock(run, id, count)) reach = count;
  return reach;
}

/** What the used boosts add to the next hand. */
export function boostEffects(charged: readonly CatalystId[] = [], stage = 1): readonly AppliedEffect[] {
  return charged.map((id) => {
    const { name, description, boost: { chipsPerStage, xMultiplier } = {} } = CATALYSTS[id];
    return { sourceId: id, sourceName: name, description, sourceKind: "catalyst", ...(chipsPerStage ? { chips: chipsPerStage * stage } : {}), ...(xMultiplier ? { xMultiplier } : {}) };
  });
}
