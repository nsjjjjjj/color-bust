"use client";

import { useEffect, useId, useRef, useState, type CSSProperties, type PointerEvent } from "react";
import { SUIT_INFO } from "../../lib/game/constants";
import { CARD_ENHANCEMENT_CONFIG } from "../../lib/game/garage-config";
import type { CoatingId } from "../../lib/game/types";
import { coatingSummary } from "./card-info";
import { cardFramePath, coatingArtPath, SuitPixelIcon } from "./pixel-art";

export type DisplayNumberCard = {
  id: string;
  color: "red" | "blue" | "green" | "yellow";
  value: number;
  enhancement?: "charged" | "amplified" | "minted" | "overclocked";
  coating?: CoatingId;
  coatingUses?: number;
};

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
  muted = false,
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
  muted?: boolean;
  onClick?: () => void;
}) {
  const [infoOpen, setInfoOpen] = useState(false);
  const longPressTimer = useRef<number | null>(null);
  const suppressNextClick = useRef(false);
  const tooltipId = useId();
  const suit = SUIT_INFO[card.color];
  const resolvedChipValue = chipValue ?? (card.value === 0 ? 10 : card.value + 1);
  const scoreDetailsVisible = revealScoreDetails ?? displayOnly;
  const enhancementLabel = card.enhancement
    ? `${CARD_ENHANCEMENT_CONFIG[card.enhancement].name} · ${CARD_ENHANCEMENT_CONFIG[card.enhancement].description}`
    : null;
  const coatingLabel = coatingSummary(card);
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
      className={`number-card card-${card.color}${card.enhancement ? ` enhancement-${card.enhancement}` : ""}${card.coating ? ` has-coating coating-${card.coating}` : ""}${selected ? " is-selected" : ""}${scoreDetailsVisible && scoring === true ? " is-scoring" : ""}${scoreDetailsVisible && scoring === false ? " is-kicker" : ""}${resolving ? " is-resolving" : ""}${muted ? " is-boss-muted" : ""}${infoOpen ? " is-info-open" : ""}${displayOnly ? " is-display-only" : ""}`}
      aria-pressed={selected}
      aria-label={`${suit.name} ${suit.colorName} ${card.value} 카드${enhancementLabel ? `, ${enhancementLabel}` : ""}${coatingLabel ? `, ${coatingLabel}` : ""}${muted ? ", 보스 디버프로 무력화됨" : ""}${scoreDetailsVisible ? `, 연료 ${resolvedChipValue}` : ""}${selected ? ", 선택됨" : ""}${scoreDetailsVisible && scoring === false ? ", 패턴 비기여 카드" : ""}`}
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
      <span className="card-corner top" aria-hidden="true">
        <span className="card-corner-rank">{card.value}</span>
        <SuitPixelIcon color={card.color} className="card-corner-suit" />
      </span>
      <span className="card-number" aria-hidden="true">{card.value}</span>
      <span className="card-corner bottom" aria-hidden="true">
        <span className="card-corner-rank">{card.value}</span>
        <SuitPixelIcon color={card.color} className="card-corner-suit" />
      </span>
      {muted && <span className="card-muted-badge" aria-hidden="true">간섭</span>}
      {card.enhancement && (
        <span className="card-enhancement-badge" aria-hidden="true">
          {card.enhancement === "charged" ? "⚡" : card.enhancement === "amplified" ? "★" : card.enhancement === "minted" ? "¢" : "◈"}
        </span>
      )}
      {card.coating && (
        <img
          src={coatingArtPath(card.coating)}
          alt=""
          className="card-coating-stamp"
          draggable={false}
          aria-hidden="true"
        />
      )}
      <span className="card-suit-strip" aria-hidden="true">
        <SuitPixelIcon color={card.color} className="card-strip-suit" />
      </span>
      {scoreDetailsVisible && <span className="card-chip-value" aria-hidden="true">{resolvedChipValue}P</span>}
      <span id={tooltipId} className="card-hover-info" role="tooltip">
        <b>{card.value} · {suit.name}</b>
        <small>
          {suit.name} {suit.colorName}
          {muted ? " · 보스 간섭(연료/강화 무효)" : ""}
          {scoreDetailsVisible ? ` · 연료 ${resolvedChipValue}` : ""}
          {enhancementLabel ? ` · ${enhancementLabel}` : ""}
          {coatingLabel ? ` · ${coatingLabel}` : ""}
        </small>
      </span>
    </button>
  );
}
