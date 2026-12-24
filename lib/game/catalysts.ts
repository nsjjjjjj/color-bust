import { rulesOf } from "./vouchers";
import type { AppliedEffect, CatalystId, RunState } from "./types";

export const CATALYST_SLOTS = 3;
export const CATALYST_PRICE = 3;
/** Cards a hand may hold beyond its normal size until the next refill. */
export const HAND_OVERFLOW = 3;
export const CATALYST_DRAW = 3;

export interface CatalystDefinition {
  readonly id: CatalystId;
  readonly name: string;
  readonly description: string;
  /** Hand cards the player selects before using it. */
  readonly targets?: { readonly min: number; readonly max: number };
  /** Waits on the table and joins the next hand. */
  readonly boost?: { readonly chips?: number; readonly xMultiplier?: number };
  /** Works only on the last hand of a round. */
  readonly lastHandOnly?: boolean;
  /** Cards it adds to the hand. */
  readonly adds?: number;
}

/** One-use cards: each does one thing at once, or to the next hand, and is gone. */
export const CATALYSTS: Readonly<Record<CatalystId, CatalystDefinition>> = {
  "low-pulse": { id: "low-pulse", name: "심해의 맥동", description: `카드 ${CATALYST_DRAW}장을 더 뽑습니다`, adds: CATALYST_DRAW },
  "precision-glass": { id: "precision-glass", name: "유리 단검", description: "다음 점화의 온도 ×2", boost: { xMultiplier: 2 } },
  "first-signal": { id: "first-signal", name: "점화의 불씨", description: "이번 라운드 점화 +1" },
  "crimson-focus": { id: "crimson-focus", name: "응축된 분노", description: "다음 점화의 연료 +80", boost: { chips: 80 } },
  "prism-surge": { id: "prism-surge", name: "무지개 폭풍", description: "손패를 모두 새 카드로 바꿉니다" },
  "color-overdrive": { id: "color-overdrive", name: "폭주하는 원소", description: "고른 카드 2~4장을 처음 고른 카드의 원소로 바꿉니다", targets: { min: 2, max: 4 } },
  "echo-chamber": { id: "echo-chamber", name: "메아리 종", description: "고른 카드 1장을 복제해 손패에 넣습니다", targets: { min: 1, max: 1 }, adds: 1 },
  "final-spark": { id: "final-spark", name: "최후의 섬광", description: "마지막 점화의 온도 ×3", boost: { xMultiplier: 3 }, lastHandOnly: true },
};

export const CATALYST_IDS = Object.keys(CATALYSTS) as CatalystId[];

/** Why the catalyst cannot be used right now, or null when it can. */
export function catalystBlock(run: RunState, id: CatalystId, selectedCount: number): string | null {
  if (run.phase !== "playing") return "라운드 중에 쓸 수 있습니다";
  const { targets, adds = 0, lastHandOnly } = CATALYSTS[id];
  if (lastHandOnly && run.handsLeft !== 1) return "점화가 1번 남았을 때 쓸 수 있습니다";
  if (run.hand.length + adds > rulesOf(run).handSize + HAND_OVERFLOW) return "손패가 가득 찼습니다";
  if (targets && (selectedCount < targets.min || selectedCount > targets.max)) {
    return targets.min === targets.max ? `카드 ${targets.min}장을 먼저 고르세요` : `카드 ${targets.min}~${targets.max}장을 먼저 고르세요`;
  }
  return null;
}

/** What the used boosts add to the next hand. */
export function boostEffects(charged: readonly CatalystId[] = []): readonly AppliedEffect[] {
  return charged.map((id) => {
    const { name, description, boost } = CATALYSTS[id];
    return { sourceId: id, sourceName: name, description, sourceKind: "catalyst", ...boost };
  });
}
