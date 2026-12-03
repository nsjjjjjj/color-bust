"use client";

import { useEffect, useId, useRef, useState, type CSSProperties, type PointerEvent } from "react";
import { cardFramePath, SuitPixelIcon } from "./pixel-art";

export type DisplayNumberCard = {
  id: string;
  color: "red" | "blue" | "green" | "yellow";
  value: number;
  enhancement?: "charged" | "amplified" | "minted" | "overclocked";
};

const COLOR_LABELS = {
  red: "빨강",
  blue: "파랑",
  green: "초록",
  yellow: "노랑",
} as const;

const COLOR_SUITS = {
  red: { label: "불꽃" },
  yellow: { label: "불티" },
  green: { label: "잎사귀" },
  blue: { label: "물방울" },
} as const;

const ENHANCEMENT_LABELS = {
  charged: "충전 · 득점 시 +18 POWER",
  amplified: "증폭 · 득점 시 +2 HYPE",
  minted: "민트 · 득점 시 +1¢",
  overclocked: "오버클럭 · 득점 시 +30 POWER, +3 HYPE",
} as const;

export function ColorCard({
  card,
  selected = false,
  shortcut,
  chipValue,
  scoring,
  resolving = false,
  displayOnly = false,
  revealScoreDetails,
  disabled = false,
  onClick,
}: {
  card: DisplayNumberCard;
  selected?: boolean;
  shortcut?: number;
  chipValue?: number;
  scoring?: boolean;
  resolving?: boolean;
  displayOnly?: boolean;
  /** Score contribution is hidden in the hand and revealed only after play. */
  revealScoreDetails?: boolean;
  disabled?: boolean;
  onClick?: () => void;
}) {
  const [infoOpen, setInfoOpen] = useState(false);
  const longPressTimer = useRef<number | null>(null);
  const suppressNextClick = useRef(false);
  const tooltipId = useId();
  const suit = COLOR_SUITS[card.color];
  const resolvedChipValue = chipValue ?? (card.value === 0 ? 10 : card.value + 1);
  const scoreDetailsVisible = revealScoreDetails ?? displayOnly;
  const enhancementLabel = card.enhancement
    ? ENHANCEMENT_LABELS[card.enhancement]
    : null;
  const frameStyle = {
    backgroundImage: `url("${cardFramePath(card.color)}")`,
  } as CSSProperties;

  useEffect(() => () => {
    if (longPressTimer.current !== null) {
      window.clearTimeout(longPressTimer.current);
    }
  }, []);

  function clearLongPress() {
    if (longPressTimer.current !== null) {
      window.clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
  }

  function handlePointerDown(event: PointerEvent<HTMLButtonElement>) {
    if (displayOnly || event.pointerType === "mouse") return;
    clearLongPress();
    longPressTimer.current = window.setTimeout(() => {
      suppressNextClick.current = true;
      setInfoOpen(true);
    }, 460);
  }

  return (
    <button
      type="button"
      className={`number-card card-${card.color}${card.enhancement ? ` enhancement-${card.enhancement}` : ""}${selected ? " is-selected" : ""}${scoreDetailsVisible && scoring === true ? " is-scoring" : ""}${scoreDetailsVisible && scoring === false ? " is-kicker" : ""}${resolving ? " is-resolving" : ""}${infoOpen ? " is-info-open" : ""}${displayOnly ? " is-display-only" : ""}`}
      aria-pressed={selected}
      aria-label={`${suit.label} ${COLOR_LABELS[card.color]} ${card.value} 카드${enhancementLabel ? `, ${enhancementLabel}` : ""}${scoreDetailsVisible ? `, ${resolvedChipValue} 파워` : ""}${selected ? ", 선택됨" : ""}${scoreDetailsVisible && scoring === false ? ", 패턴 비기여 카드" : ""}`}
      aria-describedby={tooltipId}
      disabled={disabled}
      tabIndex={displayOnly ? -1 : undefined}
      onPointerDown={handlePointerDown}
      onPointerUp={clearLongPress}
      onPointerCancel={clearLongPress}
      onPointerLeave={() => {
        clearLongPress();
        if (!displayOnly) setInfoOpen(false);
      }}
      onBlur={() => setInfoOpen(false)}
      onContextMenu={(event) => {
        if (displayOnly) return;
        event.preventDefault();
        setInfoOpen(true);
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") setInfoOpen(false);
      }}
      onClick={() => {
        clearLongPress();
        if (suppressNextClick.current) {
          suppressNextClick.current = false;
          return;
        }
        setInfoOpen(false);
        onClick?.();
      }}
    >
      <span className="card-pixel-frame" style={frameStyle} aria-hidden="true" />
      {shortcut !== undefined && <kbd className="card-shortcut" aria-hidden="true">{shortcut}</kbd>}
      <span className="card-corner top">{card.value}</span>
      <span className={`card-suit card-suit-${card.color}`} aria-hidden="true">
        <SuitPixelIcon color={card.color} className="card-suit-svg" />
      </span>
      <span className="card-number">{card.value}</span>
      <span className="card-corner bottom">{card.value}</span>
      {card.enhancement && (
        <span className="card-enhancement-badge" aria-hidden="true">
          {card.enhancement === "charged" ? "P+" : card.enhancement === "amplified" ? "H+" : card.enhancement === "minted" ? "¢" : "OC"}
        </span>
      )}
      <span className="card-type-label" aria-hidden="true">
        <SuitPixelIcon color={card.color} className="card-mini-suit-svg" />
        {suit.label}
      </span>
      {scoreDetailsVisible && <span className="card-chip-value" aria-hidden="true">{resolvedChipValue}P</span>}
      <span id={tooltipId} className="card-hover-info" role="tooltip">
        <b>{card.value} · {suit.label}</b>
        <small>
          {suit.label} {COLOR_LABELS[card.color]}
          {scoreDetailsVisible ? ` · ${resolvedChipValue} POWER` : ""}
          {enhancementLabel ? ` · ${enhancementLabel}` : ""}
        </small>
      </span>
    </button>
  );
}
