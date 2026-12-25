"use client";

import { useId, useMemo, useState, type CSSProperties, type FocusEvent } from "react";

import { SUIT_INFO } from "../../lib/game/constants";
import type { CardColor, CardRank, GameCard } from "../../lib/game/types";
import { cardFramePath, SuitPixelIcon } from "./pixel-art";

export interface PileInspectorProps {
  /** Cards currently remaining in the draw pile. */
  readonly cards: readonly GameCard[];
  /** Opens the full DeckInspector dialog on click or tap. */
  readonly onOpenDetails: () => void;
  readonly className?: string;
  readonly disabled?: boolean;
  /**
   * The real run deck used as the baseline (draw + discard + hand) so each
   * color/rank slot can show current/total counts.
   */
  readonly referenceCards?: readonly GameCard[];
  /** Full run deck size, retained as a compact-counter fallback. */
  readonly totalCards?: number;
  /** Optional visible/accessible pile name override. */
  readonly label?: string;
}

export interface PileCardComparison {
  readonly color: CardColor;
  readonly rank: CardRank;
  readonly current: number;
  readonly total: number;
  readonly missing: number;
  readonly availability: PileCardAvailability;
}

export type PileCardAvailability = "available" | "partial" | "depleted" | "absent";

export interface PileColorComparison {
  readonly color: CardColor;
  readonly count: number;
  readonly current: number;
  readonly total: number;
  readonly missing: number;
  readonly symbol: string;
  readonly symbolName: "Blaze" | "Volt" | "Venom" | "Frost";
  readonly koreanLabel: string;
  readonly colorLabel: string;
}

export interface PilePreviewGroup {
  readonly color: CardColor;
  readonly cards: readonly PileCardComparison[];
}

export interface PileComparison {
  readonly current: number;
  readonly total: number;
  readonly missing: number;
  readonly colors: readonly PileColorComparison[];
  readonly groups: readonly PilePreviewGroup[];
  /** Always 40 color/rank cells, independently of duplicate counts. */
  readonly slots: readonly PileCardComparison[];
}

export const PILE_COLOR_ACCESSIBILITY: Readonly<
  Record<
    CardColor,
    {
      readonly symbol: string;
      readonly symbolName: "Blaze" | "Volt" | "Venom" | "Frost";
      readonly koreanLabel: string;
      readonly colorLabel: string;
    }
  >
> = {
  red: {
    symbol: "▲",
    symbolName: "Blaze",
    koreanLabel: SUIT_INFO.red.name,
    colorLabel: SUIT_INFO.red.colorName,
  },
  yellow: {
    symbol: "✦",
    symbolName: "Volt",
    koreanLabel: SUIT_INFO.yellow.name,
    colorLabel: SUIT_INFO.yellow.colorName,
  },
  green: {
    symbol: "◆",
    symbolName: "Venom",
    koreanLabel: SUIT_INFO.green.name,
    colorLabel: SUIT_INFO.green.colorName,
  },
  blue: {
    symbol: "❖",
    symbolName: "Frost",
    koreanLabel: SUIT_INFO.blue.name,
    colorLabel: SUIT_INFO.blue.colorName,
  },
};

const COLOR_ORDER: readonly CardColor[] = ["red", "yellow", "green", "blue"];
const RANK_ORDER: readonly CardRank[] = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];

function cardCountKey(color: CardColor, rank: CardRank): string {
  return `${color}:${rank}`;
}

function countCards(cards: readonly GameCard[]): ReadonlyMap<string, number> {
  const counts = new Map<string, number>();

  for (const card of cards) {
    const key = cardCountKey(card.color, card.rank);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }

  return counts;
}

/**
 * Compares a live pile with the real run deck in a bounded 4 × 10 matrix.
 * Duplicate cards are represented by counts rather than duplicate DOM nodes.
 */
export function comparePileToReference(
  currentCards: readonly GameCard[],
  referenceCards: readonly GameCard[] = currentCards,
): PileComparison {
  const currentCounts = countCards(currentCards);
  const referenceCounts = countCards(referenceCards);
  const slots = COLOR_ORDER.flatMap((color) =>
    RANK_ORDER.map((rank): PileCardComparison => {
      const current = currentCounts.get(cardCountKey(color, rank)) ?? 0;
      const total = Math.max(
        current,
        referenceCounts.get(cardCountKey(color, rank)) ?? 0,
      );
      const missing = Math.max(0, total - current);
      const availability: PileCardAvailability = total === 0
        ? "absent"
        : current === 0
          ? "depleted"
          : current < total
            ? "partial"
            : "available";

      return { color, rank, current, total, missing, availability };
    }),
  );
  const groups = COLOR_ORDER.map((color) => ({
    color,
    cards: slots.filter((slot) => slot.color === color),
  }));
  const colors = groups.map((group): PileColorComparison => {
    const current = group.cards.reduce((sum, card) => sum + card.current, 0);
    const total = group.cards.reduce((sum, card) => sum + card.total, 0);
    return {
      color: group.color,
      count: current,
      current,
      total,
      missing: Math.max(0, total - current),
      ...PILE_COLOR_ACCESSIBILITY[group.color],
    };
  });
  const current = colors.reduce((sum, color) => sum + color.current, 0);
  const total = colors.reduce((sum, color) => sum + color.total, 0);

  return {
    current,
    total,
    missing: Math.max(0, total - current),
    colors,
    groups,
    slots,
  };
}

function buildAccessibleDescription(
  label: string,
  comparison: PileComparison,
  fallbackTotal?: number,
): string {
  const total = fallbackTotal ?? comparison.total;
  const colors = comparison.colors
    .map((item) => `${item.koreanLabel} ${item.colorLabel} ${item.current}/${item.total}장`)
    .join(", ");
  return `${label}, ${comparison.current}/${total}장 남음. ${colors}. 탭하거나 클릭하면 덱을 엽니다.`;
}

function DrawPilePreview({
  comparison,
  hasReferenceCards,
  popoverId,
  fallbackTotal,
}: {
  comparison: PileComparison;
  hasReferenceCards: boolean;
  popoverId: string;
  fallbackTotal?: number;
}) {
  const displayedTotal = fallbackTotal ?? comparison.total;

  return (
    <div className={`deck-pile-draw-preview${hasReferenceCards ? " has-reference-deck" : " is-current-only"}`}>
      <aside className="deck-pile-draw-summary" aria-label="덱 남은 수 요약">
        <div className="deck-pile-overall">
          <span>전체 남음</span>
          <strong>
            <b>{comparison.current}</b>
            <i aria-hidden="true">/</i>
            <small>{displayedTotal}</small>
          </strong>
          <em>
            {!hasReferenceCards
              ? "현재 덱 기준"
              : comparison.missing > 0
                ? `${comparison.missing}장 사용·손패`
                : "전체 대기 중"}
          </em>
        </div>

        <div className="deck-pile-color-counts deck-pile-color-comparison" aria-label="색상별 남은 카드 수">
          {comparison.colors.map((item) => (
            <div
              className={`deck-pile-color deck-pile-color-${item.color}${item.current === 0 ? " is-depleted" : ""}`}
              key={item.color}
              title={`${item.symbolName} · ${item.koreanLabel} ${item.colorLabel} ${item.current}/${item.total}장 남음`}
            >
              <span className="deck-pile-color-symbol" aria-hidden="true">{item.symbol}</span>
              <span className="deck-pile-color-copy">
                <b>{item.koreanLabel}</b>
                <small>{item.colorLabel} · {item.symbolName}</small>
              </span>
              <strong className="deck-pile-color-count">
                <b>{item.current}</b><small>/{item.total}</small>
              </strong>
            </div>
          ))}
        </div>
      </aside>

      <section className="deck-pile-card-matrix" aria-label="색상과 숫자별 덱 현황">
        <header className="deck-pile-mini-header">
          <span>카드별 현황</span>
          <small>남은 수 / 전체 수</small>
        </header>

        <div className="deck-pile-mini-groups" data-no-zero={comparison.slots.every(({ rank, total }) => rank !== 0 || total === 0) || undefined}>
          {comparison.groups.map((group) => {
            const colorInfo = PILE_COLOR_ACCESSIBILITY[group.color];
            const groupLabelId = `${popoverId}-${group.color}-cards`;
            const colorSummary = comparison.colors.find((item) => item.color === group.color);

            return (
              <div
                className={`deck-pile-mini-group deck-pile-mini-group-${group.color}`}
                key={group.color}
                style={{ "--face": `url("${cardFramePath(group.color)}")` } as CSSProperties}
                role="group"
                aria-labelledby={groupLabelId}
              >
                <span className="deck-pile-mini-group-label" id={groupLabelId}>
                  <i aria-hidden="true">{colorInfo.symbol}</i>
                  <SuitPixelIcon color={group.color} className="deck-pile-mini-group-icon" />
                  <b>{colorInfo.koreanLabel}</b>
                  <small>{colorSummary?.current ?? 0}/{colorSummary?.total ?? 0}</small>
                </span>
                <div className="deck-pile-mini-grid" role="list">
                  {group.cards.map((card) => (
                    <span
                      className={`deck-pile-mini-card deck-pile-mini-card-${card.color} is-${card.availability}`}
                      data-availability={card.availability}
                      data-color={card.color}
                      data-current={card.current}
                      data-rank={card.rank}
                      data-total={card.total}
                      key={`${card.color}-${card.rank}`}
                      role="listitem"
                      aria-label={`${colorInfo.koreanLabel} ${colorInfo.colorLabel} ${card.rank}, ${card.current}/${card.total}장 남음`}
                      title={`${colorInfo.symbolName} · ${colorInfo.koreanLabel} ${colorInfo.colorLabel} ${card.rank} · ${card.current}/${card.total}`}
                    >
                      <b>{card.rank}</b>
                      <i aria-hidden="true">{colorInfo.symbol}</i>
                      <small className="deck-pile-mini-card-ratio" aria-hidden="true">
                        <b>{card.current}</b>/<span>{card.total}</span>
                      </small>
                    </span>
                  ))}
                </div>
              </div>
            );
          })}
        </div>

        <p className="deck-pile-reference-note">
          {hasReferenceCards
            ? "색상 카드 = 안 쓴 카드 · 회색 카드 = 손패/쓴 카드"
            : "전체 런 덱 기준 정보가 연결되면 빠진 카드도 표시됩니다."}
        </p>
      </section>
    </div>
  );
}

export function PileInspector({
  cards,
  onOpenDetails,
  className,
  disabled = false,
  referenceCards,
  totalCards,
  label = "덱",
}: PileInspectorProps) {
  const [previewOpen, setPreviewOpen] = useState(false);
  const popoverId = useId();
  const comparison = useMemo(
    () => comparePileToReference(cards, referenceCards ?? cards),
    [cards, referenceCards],
  );
  const displayedTotal = referenceCards ? comparison.total : (totalCards ?? comparison.total);
  const description = buildAccessibleDescription(label, comparison, displayedTotal);

  function handleBlur(event: FocusEvent<HTMLDivElement>) {
    const nextTarget = event.relatedTarget;
    if (!(nextTarget instanceof Node) || !event.currentTarget.contains(nextTarget)) {
      setPreviewOpen(false);
    }
  }

  return (
    <div
      className={`deck-pile-inspector deck-pile-draw${comparison.current === 0 ? " deck-pile-empty" : ""}${className ? ` ${className}` : ""}`}
      onPointerEnter={() => setPreviewOpen(true)}
      onPointerLeave={() => setPreviewOpen(false)}
      onFocusCapture={() => setPreviewOpen(true)}
      onBlurCapture={handleBlur}
    >
      <button
        type="button"
        className="deck-pile-button"
        aria-label={description}
        aria-describedby={popoverId}
        aria-controls={popoverId}
        aria-expanded={previewOpen}
        aria-haspopup="dialog"
        disabled={disabled}
        title={description}
        onClick={onOpenDetails}
        onKeyDown={(event) => {
          if (event.key === "Escape") setPreviewOpen(false);
        }}
      >
        <span className="deck-pile-button-label">{label}</span>
        <span className="deck-pile-card deck-pile-card-back" aria-hidden="true">
          <i>{comparison.current > 0 ? "◇" : "—"}</i>
        </span>
        <strong className="deck-pile-count">{`${comparison.current}/${displayedTotal}`}</strong>
        <span className="deck-pile-open-hint">상세 보기</span>
      </button>

      <section
        id={popoverId}
        className="deck-pile-popover deck-pile-popover-draw"
        role="tooltip"
        aria-label={`${label} 구성 미리보기`}
        hidden={!previewOpen}
      >
        <header className="deck-pile-popover-header">
          <span>{label}</span>
          <strong>{`${comparison.current}/${displayedTotal}장`}</strong>
        </header>

        <DrawPilePreview
          comparison={comparison}
          fallbackTotal={displayedTotal}
          hasReferenceCards={referenceCards !== undefined}
          popoverId={popoverId}
        />

        <p className="deck-pile-popover-hint">클릭하면 덱을 봅니다.</p>
      </section>
    </div>
  );
}
