import { rankChipValue } from "./constants";
import type { AppliedEffect, GameCard, ScoreBreakdown } from "./types";

export type ScoreEventType =
  | "hand-detected"
  | "base-score"
  | "card-score"
  | "card-effect"
  | "joker-effect"
  | "reaction-effect"
  | "trophy-effect"
  | "aggregate-adjustment"
  | "catalyst-effect"
  | "table-effect"
  | "final-score";

export type ScoreEventEmphasis = "subtle" | "normal" | "strong" | "final";

export type ScoreMultiplierMode = "base" | "additive" | "multiplicative";

export type ScoreEventOperation =
  | "announce"
  | "set-base"
  | "add-chips"
  | "add-multiplier"
  | "multiply-score"
  | "set-score";

/**
 * A presentation-safe scoring step. The UI may animate these events in order
 * without having to reproduce any game rules.
 */
export interface ScoreEvent {
  readonly id: string;
  readonly type: ScoreEventType;
  readonly label: string;
  readonly description: string;
  /** Chip/score delta, except on the base and final events where it is the value. */
  readonly value?: number;
  /** Additive multiplier delta, x-multiplier factor, or the base multiplier. */
  readonly multiplier?: number;
  readonly multiplierMode?: ScoreMultiplierMode;
  readonly operation: ScoreEventOperation;
  readonly sourceCardId?: string;
  readonly sourceEffectId?: string;
  /** Presentation ownership. Anchored card/core events stay on the same card beat. */
  readonly sourceKind?: "pattern" | "card" | "mod" | "catalyst" | "reaction" | "trophy" | "table";
  /** Non-score rewards such as coins are exposed without changing currentTotal. */
  readonly reward?: number;
  /** Reactions only; see AppliedEffect. */
  readonly partnerCardId?: string;
  readonly residueSlot?: number;
  readonly chain?: number;
  readonly emphasis: ScoreEventEmphasis;
  /** The score that should be visible after this event has finished. */
  readonly currentTotal: number;
  /** Presentation snapshot after this event; consumers never recalculate rules. */
  readonly currentChips: number;
  readonly currentMultiplier: number;
  readonly currentXMultiplier: number;
  /** Present on the final event for consumers that store a completed result. */
  readonly total?: number;
}

interface RunningScore {
  chips: number;
  multiplier: number;
  xMultiplier: number;
}

const COLOR_NAMES: Readonly<Record<GameCard["color"], string>> = {
  red: "빨강",
  blue: "파랑",
  green: "초록",
  yellow: "노랑",
};

function scoreFor(state: RunningScore): number {
  return Math.floor(
    Math.max(0, state.chips) *
      Math.max(0, state.multiplier) *
      Math.max(0, state.xMultiplier),
  );
}

function closeEnough(left: number, right: number): boolean {
  return Math.abs(left - right) <= Number.EPSILON * Math.max(1, left, right) * 8;
}

function effectEmphasis(effect: AppliedEffect): ScoreEventEmphasis {
  if (
    (effect.xMultiplier !== undefined && effect.xMultiplier !== 1) ||
    Math.abs(effect.multiplier ?? 0) >= 2 ||
    Math.abs(effect.chips ?? 0) >= 20
  ) {
    return "strong";
  }
  if (
    effect.chips === undefined &&
    effect.multiplier === undefined &&
    effect.xMultiplier === undefined
  ) {
    return "subtle";
  }
  return "normal";
}

function operationForEffect(effect: AppliedEffect): ScoreEventOperation {
  if (effect.xMultiplier !== undefined) return "multiply-score";
  if (effect.multiplier !== undefined) return "add-multiplier";
  if (effect.chips !== undefined) return "add-chips";
  return "announce";
}

function multiplierForEffect(
  effect: AppliedEffect,
): Pick<ScoreEvent, "multiplier" | "multiplierMode"> {
  if (effect.xMultiplier !== undefined) {
    return {
      multiplier: effect.xMultiplier,
      multiplierMode: "multiplicative",
    };
  }
  if (effect.multiplier !== undefined) {
    return {
      multiplier: effect.multiplier,
      multiplierMode: "additive",
    };
  }
  return {};
}

/**
 * Converts an authoritative score breakdown into a deterministic animation
 * timeline. Aggregate events reconcile grouped/missing effect details with the
 * totals produced by the game engine, so the UI never drifts from game state.
 */
export function buildScoreEvents(
  breakdown: ScoreBreakdown,
  selectedCards: readonly GameCard[],
): readonly ScoreEvent[] {
  const events: ScoreEvent[] = [];
  let sequence = 0;
  let visibleTotal = 0;
  const running: RunningScore = {
    chips: 0,
    multiplier: 0,
    xMultiplier: 1,
  };

  const push = (
    event: Omit<
      ScoreEvent,
      "id" | "currentChips" | "currentMultiplier" | "currentXMultiplier"
    > & { readonly idHint: string },
  ): void => {
    const { idHint, ...scoreEvent } = event;
    sequence += 1;
    events.push({
      id: `score-${String(sequence).padStart(2, "0")}-${idHint}`,
      ...scoreEvent,
      currentChips: running.chips,
      currentMultiplier: running.multiplier,
      currentXMultiplier: running.xMultiplier,
    });
    visibleTotal = scoreEvent.currentTotal;
  };

  push({
    idHint: "hand",
    type: "hand-detected",
    label: breakdown.handName,
    description: `레벨 ${breakdown.handLevel} 조합 판정`,
    operation: "announce",
    sourceKind: "pattern",
    emphasis: "strong",
    currentTotal: 0,
  });

  running.chips = breakdown.baseChips;
  running.multiplier = breakdown.baseMultiplier;

  push({
    idHint: "base",
    type: "base-score",
    label: "패턴 기본 출력",
    description: `연료 ${breakdown.baseChips} × 온도 ${breakdown.baseMultiplier}`,
    value: breakdown.baseChips,
    multiplier: breakdown.baseMultiplier,
    multiplierMode: "base",
    operation: "set-base",
    sourceKind: "pattern",
    emphasis: "normal",
    currentTotal: scoreFor(running),
  });

  const scoringIds = new Set(breakdown.scoringCardIds);

  type IndexedEffect = {
    readonly effect: AppliedEffect;
    readonly index: number;
  };
  const indexedCardEffects: readonly IndexedEffect[] = (
    breakdown.appliedCardEffects ?? []
  ).map((effect, index) => ({ effect, index }));
  // Card by card: its core and trophies first, then the reaction it completes.
  // Catalysts belong to no card, so they land last.
  const indexedJokerEffects: readonly IndexedEffect[] = [
    ...breakdown.appliedJokers,
    ...(breakdown.appliedTrophies ?? []),
    ...(breakdown.appliedReactions ?? []),
    ...(breakdown.appliedCatalysts ?? []),
    ...(breakdown.appliedTable ?? []),
  ].map((effect, index) => ({ effect, index }));
  const anchoredEffectCardIds = new Set([
    ...indexedCardEffects.map(({ effect }) => effect.sourceCardId),
    ...indexedJokerEffects.map(({ effect }) => effect.sourceCardId),
  ].filter((cardId): cardId is string => Boolean(cardId)));
  const contributingCards = selectedCards.filter(
    (card) => scoringIds.has(card.id) || anchoredEffectCardIds.has(card.id),
  );
  const consumedCardEffects = new Set<number>();
  const consumedJokerEffects = new Set<number>();

  const applyEffect = (
    effect: AppliedEffect,
    index: number,
    phase: "card" | "joker",
  ): void => {
    running.chips += effect.chips ?? 0;
    running.multiplier += effect.multiplier ?? 0;
    running.xMultiplier *= effect.xMultiplier ?? 1;

    const sourceKind = effect.sourceKind ?? (phase === "card" ? "card" : "mod");
    push({
      idHint: `${phase}-${index}-${effect.sourceId}`,
      type: phase === "card"
        ? "card-effect"
        : sourceKind === "mod" || sourceKind === "card" ? "joker-effect" : `${sourceKind}-effect`,
      label: effect.sourceName,
      description: effect.description,
      value: effect.chips,
      ...multiplierForEffect(effect),
      operation: operationForEffect(effect),
      sourceCardId: effect.sourceCardId,
      sourceEffectId: effect.sourceId,
      sourceKind,
      reward: effect.coins,
      ...(effect.partnerCardId ? { partnerCardId: effect.partnerCardId } : {}),
      ...(effect.residueSlot === undefined ? {} : { residueSlot: effect.residueSlot }),
      ...(effect.chain ? { chain: effect.chain } : {}),
      emphasis: effectEmphasis(effect),
      currentTotal: scoreFor(running),
    });
  };

  for (const card of contributingCards) {
    if (scoringIds.has(card.id)) {
      const muted = breakdown.mutedCardIds?.includes(card.id) ?? false;
      const chips = muted ? 0 : rankChipValue(card.rank);
      running.chips += chips;
      push({
        idHint: `card-${card.id}`,
        type: "card-score",
        label: `${COLOR_NAMES[card.color]} ${card.rank}`,
        description: muted
          ? "보스 능력으로 침묵"
          : card.rank === 0
            ? "0 카드 특성으로 10칩 획득"
            : `숫자 카드 ${card.rank}에서 ${chips}칩 획득`,
        value: chips,
        operation: "add-chips",
        sourceCardId: card.id,
        sourceEffectId: card.id,
        sourceKind: "card",
        emphasis: muted ? "subtle" : card.rank === 0 ? "strong" : "normal",
        currentTotal: scoreFor(running),
      });
    }

    // A card's own enhancement resolves before every core triggered by that
    // card. This keeps the active card raised until its complete chain ends.
    for (const { effect, index } of indexedCardEffects) {
      if (effect.sourceCardId !== card.id) continue;
      consumedCardEffects.add(index);
      applyEffect(effect, index, "card");
    }
    for (const { effect, index } of indexedJokerEffects) {
      if (effect.sourceCardId !== card.id) continue;
      consumedJokerEffects.add(index);
      applyEffect(effect, index, "joker");
    }
  }

  // Defensive fallbacks preserve authoritative totals if an effect refers to
  // a card that is no longer in the submitted presentation payload.
  for (const { effect, index } of indexedCardEffects) {
    if (consumedCardEffects.has(index)) continue;
    applyEffect(effect, index, "card");
  }
  for (const { effect, index } of indexedJokerEffects) {
    if (consumedJokerEffects.has(index)) continue;
    applyEffect(effect, index, "joker");
  }

  const reconcileChips = (
    target: number,
    idHint: string,
    label: string,
  ): void => {
    const difference = target - running.chips;
    if (difference === 0) return;
    running.chips = target;
    push({
      idHint,
      type: "aggregate-adjustment",
      label,
      description: `세부 효과 합계를 실제 칩 총합 ${target}에 맞춤`,
      value: difference,
      operation: "add-chips",
      sourceEffectId: idHint,
      sourceKind: "pattern",
      emphasis: "subtle",
      currentTotal: scoreFor(running),
    });
  };

  const reconcileMultiplier = (
    target: number,
    idHint: string,
    label: string,
  ): void => {
    const difference = target - running.multiplier;
    if (difference === 0) return;
    running.multiplier = target;
    push({
      idHint,
      type: "aggregate-adjustment",
      label,
      description: `세부 효과 합계를 실제 온도 ${target}에 맞춤`,
      multiplier: difference,
      multiplierMode: "additive",
      operation: "add-multiplier",
      sourceEffectId: idHint,
      sourceKind: "pattern",
      emphasis: "subtle",
      currentTotal: scoreFor(running),
    });
  };

  const reconcileXMultiplier = (
    target: number,
    idHint: string,
    label: string,
  ): void => {
    if (closeEnough(running.xMultiplier, target)) {
      running.xMultiplier = target;
      return;
    }
    const factor = running.xMultiplier === 0 ? target : target / running.xMultiplier;
    running.xMultiplier = target;
    push({
      idHint,
      type: "aggregate-adjustment",
      label,
      description: `세부 효과 합계를 실제 온도 배율 ×${target}에 맞춤`,
      multiplier: factor,
      multiplierMode: "multiplicative",
      operation: "multiply-score",
      sourceEffectId: idHint,
      sourceKind: "pattern",
      emphasis: "subtle",
      currentTotal: scoreFor(running),
    });
  };

  const reconcileDisplayedScore = (
    target: number,
    idHint: string,
    label: string,
  ): void => {
    const calculated = scoreFor(running);
    if (calculated === target && visibleTotal === target) return;
    push({
      idHint,
      type: "aggregate-adjustment",
      label,
      description: `반올림·상한을 포함한 실제 출력 ${target}`,
      value: target - visibleTotal,
      operation: "set-score",
      sourceEffectId: idHint,
      sourceKind: "pattern",
      emphasis: "subtle",
      currentTotal: target,
    });
  };

  reconcileChips(
    breakdown.chips,
    "chip-total",
    "칩 효과 집계",
  );
  reconcileMultiplier(
    breakdown.multiplier,
    "multiplier-total",
    "온도 효과 집계",
  );
  reconcileXMultiplier(
    breakdown.jokerXMultiplier,
    "x-total",
    "온도 배율 효과 집계",
  );
  reconcileDisplayedScore(
    breakdown.total,
    "score-total",
    "효과 출력 확정",
  );

  if (visibleTotal !== breakdown.total) {
    push({
      idHint: "authoritative-total",
      type: "aggregate-adjustment",
      label: "최종 합계 보정",
      description: `게임 엔진의 실제 출력 ${breakdown.total}`,
      value: breakdown.total - visibleTotal,
      operation: "set-score",
      sourceEffectId: "authoritative-total",
      sourceKind: "pattern",
      emphasis: "subtle",
      currentTotal: breakdown.total,
    });
  }

  push({
    idHint: "final",
    type: "final-score",
    label: "최종 출력",
    description: `${breakdown.handName} 계산 완료`,
    value: breakdown.total,
    operation: "set-score",
    sourceKind: "pattern",
    emphasis: "final",
    currentTotal: breakdown.total,
    total: breakdown.total,
  });

  return events;
}

/** What one kind of source brought to a hand, in the order it joined in. */
export interface ScoreShare {
  readonly label: string;
  readonly chips: number;
  readonly multiplier: number;
  readonly xMultiplier: number;
}

const SHARE_LABELS: Partial<Record<NonNullable<ScoreEvent["sourceKind"]>, string>> = {
  card: "카드",
  reaction: "반응",
  mod: "코어",
  catalyst: "촉매",
  trophy: "전리품",
  table: "독",
};

/** Adds the steps of a hand up by source, so a total can be read back to what was done. */
export function scoreShares(events: readonly ScoreEvent[]): readonly ScoreShare[] {
  const shares = new Map<string, ScoreShare>();
  for (const event of events) {
    if (event.operation === "announce" || event.operation === "set-score") continue;
    const label = event.operation === "set-base"
      ? events[0].label
      : (event.sourceKind && SHARE_LABELS[event.sourceKind]) ?? event.label;
    const { chips, multiplier, xMultiplier } = shares.get(label) ?? { chips: 0, multiplier: 0, xMultiplier: 1 };
    shares.set(label, {
      label,
      chips: chips + (event.value ?? 0),
      multiplier: multiplier + (event.multiplierMode === "multiplicative" ? 0 : event.multiplier ?? 0),
      xMultiplier: xMultiplier * (event.multiplierMode === "multiplicative" ? event.multiplier ?? 1 : 1),
    });
  }
  return [...shares.values()];
}
