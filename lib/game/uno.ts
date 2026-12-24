import {
  HAND_RULES,
  UNO_MODULE_CATALOG,
  UNO_SCORE_CAP,
  rankChipValue,
} from "./constants";
import type {
  AppliedEffect,
  CardColor,
  CommunityUnoCard,
  GameCard,
  UnoModuleId,
  UnoScoreBreakdown,
  UnoValidationResult,
} from "./types";

export function validateCommunityUnoCard(
  card: CommunityUnoCard,
): UnoValidationResult {
  const errors: string[] = [];

  if (!card.id.trim()) errors.push("카드 ID가 필요합니다.");
  if (!card.name.trim()) errors.push("카드 이름이 필요합니다.");
  if (!card.author.trim()) errors.push("제작자 이름이 필요합니다.");
  if (!Number.isInteger(card.version) || card.version < 1) {
    errors.push("버전은 1 이상의 정수여야 합니다.");
  }

  if (card.positiveModules.length < 1 || card.positiveModules.length > 2) {
    errors.push("긍정 모듈은 1~2개여야 합니다.");
  }
  if (card.negativeModules.length < 1 || card.negativeModules.length > 2) {
    errors.push("부정 모듈은 1~2개여야 합니다.");
  }

  const allModuleIds = [...card.positiveModules, ...card.negativeModules];
  if (new Set(allModuleIds).size !== allModuleIds.length) {
    errors.push("같은 모듈을 중복해서 장착할 수 없습니다.");
  }

  for (const moduleId of card.positiveModules) {
    if (UNO_MODULE_CATALOG[moduleId]?.kind !== "positive") {
      errors.push(`${moduleId}은(는) 유효한 긍정 모듈이 아닙니다.`);
    }
  }
  for (const moduleId of card.negativeModules) {
    if (UNO_MODULE_CATALOG[moduleId]?.kind !== "negative") {
      errors.push(`${moduleId}은(는) 유효한 부정 모듈이 아닙니다.`);
    }
  }

  const pointTotal = allModuleIds.reduce(
    (total, moduleId) => total + (UNO_MODULE_CATALOG[moduleId]?.points ?? 0),
    0,
  );
  if (pointTotal !== 0) {
    errors.push(`모듈 포인트 합은 0이어야 합니다. 현재 합: ${pointTotal}`);
  }

  return { valid: errors.length === 0, pointTotal, errors };
}

export function assertValidCommunityUnoCard(card: CommunityUnoCard): void {
  const validation = validateCommunityUnoCard(card);
  if (!validation.valid) {
    throw new Error(`Invalid community UNO card: ${validation.errors.join(" ")}`);
  }
}

export interface ApplyUnoInput {
  readonly card: CommunityUnoCard;
  readonly calledColor: CardColor;
  readonly scoringCards: readonly GameCard[];
  readonly chipsBeforeUno: number;
  readonly multiplierBeforeUno: number;
  readonly jokerXMultiplier: number;
  readonly scoreBeforeUno: number;
  readonly handsLeftBeforePlay: number;
}

function effect(
  sourceId: string,
  description: string,
  values: Partial<Pick<AppliedEffect, "chips" | "multiplier" | "xMultiplier">>,
): AppliedEffect {
  const definition =
    sourceId === "color-call"
      ? undefined
      : UNO_MODULE_CATALOG[sourceId as UnoModuleId];
  return {
    sourceId,
    sourceName: definition?.name ?? "Color Call",
    description,
    ...values,
  };
}

const COLOR_LABELS_KO: Readonly<Record<CardColor, string>> = {
  red: "빨강",
  blue: "파랑",
  green: "초록",
  yellow: "노랑",
};

/**
 * Picks the strongest linked color for the given cards (most frequent color,
 * breaking ties by highest total numeric POWER).
 */
export function pickOptimalMayhemColor(
  cards: readonly GameCard[],
  fallback: CardColor = "red",
): CardColor {
  if (cards.length === 0) return fallback;
  const stats = new Map<CardColor, { count: number; power: number }>();
  for (const card of cards) {
    const entry = stats.get(card.color) ?? { count: 0, power: 0 };
    entry.count += 1;
    entry.power += rankChipValue(card.rank);
    stats.set(card.color, entry);
  }
  let bestColor = fallback;
  let bestCount = -1;
  let bestPower = -1;
  for (const [color, entry] of stats.entries()) {
    if (
      entry.count > bestCount ||
      (entry.count === bestCount && entry.power > bestPower)
    ) {
      bestColor = color;
      bestCount = entry.count;
      bestPower = entry.power;
    }
  }
  return bestColor;
}

export interface MayhemModulePreview {
  readonly id: UnoModuleId;
  readonly name: string;
  readonly description: string;
  readonly kind: "positive" | "negative";
  readonly triggered: boolean;
}

export interface MayhemActivationPreview {
  readonly color: CardColor;
  readonly isAutoColor: boolean;
  readonly matchingCount: number;
  readonly estimatedPowerDelta: number;
  readonly estimatedHypeDelta: number;
  readonly estimatedXMultiplier: number;
  readonly positiveStatuses: readonly MayhemModulePreview[];
  readonly negativeStatuses: readonly MayhemModulePreview[];
  readonly readyLabel: string;
}

/**
 * Computes a live, zero-side-effect preview of what a catalyst card will do for
 * the player's currently selected cards so they know instantly before pressing Play.
 */
export function previewMayhemActivation(
  card: CommunityUnoCard,
  selectedCards: readonly GameCard[],
  handsLeft: number,
  manualColor: CardColor | null = null,
): MayhemActivationPreview {
  const color = manualColor ?? pickOptimalMayhemColor(selectedCards, "red");
  const isAutoColor = manualColor === null;
  const matchingCount = selectedCards.filter((c) => c.color === color).length;
  const offColorCount = Math.max(0, selectedCards.length - matchingCount);
  const distinctColors = new Set(selectedCards.map((c) => c.color)).size;
  const hasSelection = selectedCards.length > 0;
  const narrowBand = card.negativeModules.includes("narrow-band");
  const singleChannelHalved =
    card.negativeModules.includes("single-channel") && matchingCount < 2;
  const weakStart = card.negativeModules.includes("weak-start");

  const baseColorPower = Math.min(matchingCount * 6, narrowBand ? 18 : 30);
  let posPower = 0;
  let posHype = 0;
  let xMult = 1;

  const positiveStatuses: MayhemModulePreview[] = card.positiveModules.map((id) => {
    const def = UNO_MODULE_CATALOG[id];
    let triggered = false;
    switch (id) {
      case "color-burst":
        triggered = matchingCount >= 2;
        if (triggered) {
          posPower += 24;
          posHype += 2;
        }
        break;
      case "number-echo":
        triggered = hasSelection;
        if (triggered) {
          const maxRankPower = Math.max(...selectedCards.map((c) => rankChipValue(c.rank)));
          posPower += Math.min(20, maxRankPower * 2);
          posHype += 2;
        }
        break;
      case "steady-mult":
        triggered = true;
        posHype += 4;
        break;
      case "low-frequency": {
        const lowCount = selectedCards.filter((c) => c.rank <= 3).length;
        triggered = lowCount > 0;
        if (triggered) {
          posPower += lowCount * 10;
          posHype += lowCount;
        }
        break;
      }
      case "double-call":
        triggered = matchingCount > 0;
        if (triggered) {
          posPower += Math.min(5, matchingCount) * 10;
          posHype += Math.min(5, matchingCount);
        }
        break;
      case "spectrum-drive":
        triggered = distinctColors >= 3;
        if (triggered) {
          posHype += 6;
          xMult *= 1.25;
        }
        break;
      case "precision-boost":
        triggered = selectedCards.length === 5;
        if (triggered) xMult *= 1.55;
        break;
      case "last-signal":
        triggered = handsLeft <= 2;
        if (triggered) xMult *= 1.65;
        break;
    }
    return { id, name: def.name, description: def.description, kind: "positive", triggered };
  });

  if (singleChannelHalved) {
    posPower = Math.floor(posPower * 0.5);
    posHype = Math.floor(posHype * 0.5);
    if (xMult > 1) xMult = Number((1 + (xMult - 1) * 0.5).toFixed(2));
  }
  if (weakStart) {
    posPower = Math.floor(posPower * 0.65);
  }

  let negPower = 0;
  let negHype = 0;
  const negativeStatuses: MayhemModulePreview[] = card.negativeModules.map((id) => {
    const def = UNO_MODULE_CATALOG[id];
    let triggered = false;
    switch (id) {
      case "off-color-tax":
        triggered = offColorCount > 0;
        negPower -= Math.min(20, offColorCount * 5);
        break;
      case "signal-loss":
        triggered = true;
        negPower -= 14;
        break;
      case "mult-drain":
        triggered = true;
        negHype -= 2;
        break;
      case "narrow-band":
        triggered = matchingCount * 6 > 18;
        break;
      case "glass-output":
        triggered = true;
        xMult *= 0.82;
        break;
      case "single-channel":
        triggered = hasSelection && matchingCount < 2;
        break;
      case "weak-start":
        triggered = posPower > 0;
        break;
      case "hard-cap":
        triggered = true;
        break;
    }
    return { id, name: def.name, description: def.description, kind: "negative", triggered };
  });

  const triggeredCount = positiveStatuses.filter((s) => s.triggered).length;
  const readyLabel = !hasSelection
    ? "카드를 고르면 자동 색 연결"
    : triggeredCount === positiveStatuses.length
      ? "최적 발동 준비!"
      : triggeredCount > 0
        ? "발동 가능"
        : "기본 색 연결 적용";

  return {
    color,
    isAutoColor,
    matchingCount,
    estimatedPowerDelta: baseColorPower + posPower + negPower,
    estimatedHypeDelta: posHype + negHype,
    estimatedXMultiplier: Number(xMult.toFixed(2)),
    positiveStatuses,
    negativeStatuses,
    readyLabel,
  };
}

export function applyCommunityUno(input: ApplyUnoInput): UnoScoreBreakdown {
  assertValidCommunityUnoCard(input.card);

  const calledCount = input.scoringCards.filter(
    (card) => card.color === input.calledColor,
  ).length;
  const offColorCount = input.scoringCards.length - calledCount;
  const scoringColors = new Set(input.scoringCards.map((card) => card.color));
  const narrowBand = input.card.negativeModules.includes("narrow-band");
  const singleChannelHalved =
    input.card.negativeModules.includes("single-channel") && calledCount < 2;
  const colorCallCap = narrowBand ? 18 : 30;
  const colorCallChips = Math.min(calledCount * 6, colorCallCap);
  const appliedEffects: AppliedEffect[] = [
    effect(
      "color-call",
      `${COLOR_LABELS_KO[input.calledColor]} 색상 연결 (${calledCount}장)`,
      { chips: colorCallChips },
    ),
  ];

  let positiveChips = 0;
  let positiveMult = 0;
  let positiveXMult = 1;

  for (const moduleId of input.card.positiveModules) {
    switch (moduleId) {
      case "color-burst":
        if (calledCount >= 2) {
          positiveChips += 24;
          positiveMult += 2;
          appliedEffects.push(
            effect(moduleId, "연결 색 2장 이상 공명", { chips: 24, multiplier: 2 }),
          );
        }
        break;
      case "number-echo": {
        const chips = Math.min(
          20,
          Math.max(...input.scoringCards.map((card) => rankChipValue(card.rank))) * 2,
        );
        positiveChips += chips;
        positiveMult += 2;
        appliedEffects.push(
          effect(moduleId, "최고 숫자 POWER 2배 공명", { chips, multiplier: 2 }),
        );
        break;
      }
      case "steady-mult":
        positiveMult += 4;
        appliedEffects.push(effect(moduleId, "고정 HEAT 증폭", { multiplier: 4 }));
        break;
      case "low-frequency": {
        const lowCount = input.scoringCards.filter((card) => card.rank <= 3).length;
        if (lowCount > 0) {
          const chips = lowCount * 10;
          positiveChips += chips;
          positiveMult += lowCount;
          appliedEffects.push(
            effect(moduleId, `0~3 저숫자 ${lowCount}장 공명`, { chips, multiplier: lowCount }),
          );
        }
        break;
      }
      case "double-call": {
        const count = Math.min(5, calledCount);
        if (count > 0) {
          const chips = count * 10;
          positiveChips += chips;
          positiveMult += count;
          appliedEffects.push(
            effect(moduleId, `연결 색 ${count}장 이중 점화`, { chips, multiplier: count }),
          );
        }
        break;
      }
      case "spectrum-drive":
        if (scoringColors.size >= 3) {
          positiveMult += 6;
          positiveXMult *= 1.25;
          appliedEffects.push(
            effect(moduleId, "3색 이상 스펙트럼 발동", { multiplier: 6, xMultiplier: 1.25 }),
          );
        }
        break;
      case "precision-boost":
        if (input.scoringCards.length === 5) {
          positiveXMult *= 1.55;
          appliedEffects.push(effect(moduleId, "5장 정밀 득점", { xMultiplier: 1.55 }));
        }
        break;
      case "last-signal":
        if (input.handsLeftBeforePlay <= 2) {
          positiveXMult *= 1.65;
          appliedEffects.push(effect(moduleId, "막판 최후의 섬광", { xMultiplier: 1.65 }));
        }
        break;
    }
  }

  if (singleChannelHalved) {
    const lostChips = positiveChips - Math.floor(positiveChips * 0.5);
    const lostMult = positiveMult - Math.floor(positiveMult * 0.5);
    positiveChips -= lostChips;
    positiveMult -= lostMult;
    if (positiveXMult > 1) {
      positiveXMult = Number((1 + (positiveXMult - 1) * 0.5).toFixed(2));
    }
    appliedEffects.push(
      effect("single-channel", "연결 색 2장 미만 · 긍정 효과 절반 적용", {
        ...(lostChips ? { chips: -lostChips } : {}),
        ...(lostMult ? { multiplier: -lostMult } : {}),
      }),
    );
  }

  if (input.card.negativeModules.includes("weak-start")) {
    const reduction = positiveChips - Math.floor(positiveChips * 0.65);
    positiveChips -= reduction;
    if (reduction) {
      appliedEffects.push(effect("weak-start", "긍정 POWER 35% 감소", { chips: -reduction }));
    }
  }

  let chipDelta = colorCallChips + positiveChips;
  let multiplierDelta = positiveMult;
  let xMultiplier = positiveXMult;
  let capMultiplier = UNO_SCORE_CAP;

  for (const moduleId of input.card.negativeModules) {
    switch (moduleId) {
      case "off-color-tax": {
        const chips = Math.min(offColorCount * 5, 20);
        chipDelta -= chips;
        if (chips) appliedEffects.push(effect(moduleId, "비연결 색 세금", { chips: -chips }));
        break;
      }
      case "signal-loss":
        chipDelta -= 14;
        appliedEffects.push(effect(moduleId, "고정 출력 손실", { chips: -14 }));
        break;
      case "mult-drain":
        multiplierDelta -= 2;
        appliedEffects.push(effect(moduleId, "열 누출", { multiplier: -2 }));
        break;
      case "narrow-band":
        appliedEffects.push(effect(moduleId, "색상 연결 기본 상한 +18 POWER", {}));
        break;
      case "glass-output":
        xMultiplier *= 0.82;
        appliedEffects.push(effect(moduleId, "불안정한 유리 출력", { xMultiplier: 0.82 }));
        break;
      case "single-channel":
      case "weak-start":
        break;
      case "hard-cap":
        capMultiplier = 1.6;
        appliedEffects.push(effect(moduleId, "촉매 상승 상한 ×1.60", {}));
        break;
    }
  }

  const unoChips = Math.max(1, input.chipsBeforeUno + chipDelta);
  const unoMultiplier = Math.max(1, input.multiplierBeforeUno + multiplierDelta);
  const uncappedScore = Math.floor(
    unoChips * unoMultiplier * input.jokerXMultiplier * xMultiplier,
  );
  const maximumScore = Math.floor(input.scoreBeforeUno * capMultiplier);
  // A valid catalyst card never makes a hand worse than playing without it.
  const scoreAfterUno = Math.max(
    input.scoreBeforeUno,
    Math.min(uncappedScore, maximumScore),
  );

  return {
    cardId: input.card.id,
    cardName: input.card.name,
    calledColor: input.calledColor,
    colorCallChips,
    chipDelta,
    multiplierDelta,
    xMultiplier,
    capMultiplier,
    scoreBeforeUno: input.scoreBeforeUno,
    uncappedScore,
    scoreAfterUno,
    appliedEffects,
  };
}

/** Useful to preview a card in the builder without duplicating the score rules. */
export function describeUnoModule(moduleId: string): string {
  const definition = UNO_MODULE_CATALOG[moduleId as keyof typeof UNO_MODULE_CATALOG];
  return definition?.description ?? "알 수 없는 모듈";
}

/** A small exported guard for UIs that accept untyped JSON from the API. */
export function isKnownUnoModule(moduleId: string): boolean {
  return moduleId in UNO_MODULE_CATALOG;
}

export const UNO_BASE_DESCRIPTION =
  "라운드당 1회 · 클릭 한 번으로 선택한 카드의 최적 색을 자동 연결(장당 +6 POWER, 최대 +30)하며 최대 ×2.25까지 점수를 증폭합니다.";

export const UNO_BUILDER_RULE =
  "긍정 모듈 1~2개와 부정 모듈 1~2개를 선택하고 포인트 합을 0으로 맞춥니다.";

export const UNO_HAND_REFERENCE = HAND_RULES;
