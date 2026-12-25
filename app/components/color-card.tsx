"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent } from "react";
import { COATINGS } from "../../lib/game/coatings";
import { SUIT_INFO } from "../../lib/game/constants";
import { CARD_ENHANCEMENT_CONFIG } from "../../lib/game/garage-config";
import type { CoatingId } from "../../lib/game/types";
import { EffectText, coatingProgress, coatingSummary } from "./card-info";
import { cardFramePath, SuitPixelIcon } from "./pixel-art";

export type DisplayNumberCard = {
  id: string;
  color: "red" | "blue" | "green" | "yellow";
  value: number;
  enhancement?: "charged" | "amplified" | "minted" | "overclocked";
  coating?: CoatingId;
  coatingUses?: number;
};

const LONG_PRESS_MS = 460;
const LONG_PRESS_MOVE_PX = 10;
const TOUCH_INFO_AUTO_CLOSE_MS = 4000;

function isForcedLandscape(): boolean {
  return typeof document !== "undefined" && document.documentElement.classList.contains("is-forced-landscape");
}

function clampHorizontalToViewport(el: HTMLElement, margin = 8): void {
  el.style.setProperty("--tip-shift-x", "0px");
  const rect = el.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return;

  const stage = el.closest<HTMLElement>(".deck-play-table, .rf-stage-panel");
  const bounds = stage?.getBoundingClientRect();

  let shift = 0;
  if (isForcedLandscape()) {
    // 90deg clockwise rotation: local +X maps to physical +Y (top -> bottom).
    const minY = Math.max(margin, (bounds?.top ?? 0) + margin);
    const maxY = Math.min(window.innerHeight - margin, (bounds?.bottom ?? window.innerHeight) - margin);
    if (rect.top < minY) shift = minY - rect.top;
    else if (rect.bottom > maxY) shift = maxY - rect.bottom;
  } else {
    const minX = Math.max(margin, (bounds?.left ?? 0) + margin);
    const maxX = Math.min(window.innerWidth - margin, (bounds?.right ?? window.innerWidth) - margin);
    if (rect.left < minX) shift = minX - rect.left;
    else if (rect.right > maxX) shift = maxX - rect.right;
  }

  if (Math.abs(shift) > 0.5) {
    el.style.setProperty("--tip-shift-x", `${Math.round(shift)}px`);
  }
}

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
  const autoCloseTimer = useRef<number | null>(null);
  const pressOrigin = useRef<{ x: number; y: number } | null>(null);
  const suppressNextClick = useRef(false);
  const tooltipRef = useRef<HTMLSpanElement | null>(null);
  const tooltipId = useId();
  const suit = SUIT_INFO[card.color];
  const resolvedChipValue = chipValue ?? (card.value === 0 ? 10 : card.value + 1);
  const scoreDetailsVisible = revealScoreDetails ?? displayOnly;
  const enhancement = card.enhancement ? CARD_ENHANCEMENT_CONFIG[card.enhancement] : null;
  const coating = card.coating ? COATINGS[card.coating] : null;
  const progress = card.coating ? coatingProgress(card) : null;
  const enhancementLabel = enhancement ? `${enhancement.name} · ${enhancement.description}` : null;
  const coatingLabel = coatingSummary(card);
  const frameStyle = {
    backgroundImage: `url("${cardFramePath(card.color)}")`,
  } as CSSProperties;

  function clearLongPress() {
    if (longPressTimer.current !== null) {
      window.clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
    pressOrigin.current = null;
  }

  function clearAutoClose() {
    if (autoCloseTimer.current !== null) {
      window.clearTimeout(autoCloseTimer.current);
      autoCloseTimer.current = null;
    }
  }

  function openTouchInfo() {
    clearAutoClose();
    setInfoOpen(true);
    autoCloseTimer.current = window.setTimeout(() => {
      autoCloseTimer.current = null;
      setInfoOpen(false);
    }, TOUCH_INFO_AUTO_CLOSE_MS);
  }

  useEffect(() => () => {
    clearLongPress();
    clearAutoClose();
  }, []);

  // Close touch-opened info on the next tap anywhere.
  useEffect(() => {
    if (!infoOpen) return;
    const handleDocPointerDown = () => {
      clearAutoClose();
      setInfoOpen(false);
    };
    document.addEventListener("pointerdown", handleDocPointerDown);
    return () => document.removeEventListener("pointerdown", handleDocPointerDown);
  }, [infoOpen]);

  // Keep the tooltip inside the viewport on PC, phones, and rotated portrait.
  useLayoutEffect(() => {
    if (!infoOpen || !tooltipRef.current) return;
    clampHorizontalToViewport(tooltipRef.current);
  }, [infoOpen, card.id, card.enhancement, card.coating, card.coatingUses, muted]);

  function handlePointerDown(event: PointerEvent<HTMLButtonElement>) {
    suppressNextClick.current = false;
    if (displayOnly || event.pointerType === "mouse") return;
    clearLongPress();
    pressOrigin.current = { x: event.clientX, y: event.clientY };
    longPressTimer.current = window.setTimeout(() => {
      longPressTimer.current = null;
      suppressNextClick.current = true;
      openTouchInfo();
    }, LONG_PRESS_MS);
  }

  function handlePointerMove(event: PointerEvent<HTMLButtonElement>) {
    if (longPressTimer.current === null || !pressOrigin.current) return;
    const dist = Math.hypot(
      event.clientX - pressOrigin.current.x,
      event.clientY - pressOrigin.current.y,
    );
    if (dist >= LONG_PRESS_MOVE_PX) {
      clearLongPress();
    }
  }

  function handlePointerEnter(event: PointerEvent<HTMLButtonElement>) {
    if (displayOnly || event.pointerType !== "mouse" || isForcedLandscape()) return;
    if (tooltipRef.current) {
      window.requestAnimationFrame(() => {
        if (tooltipRef.current) clampHorizontalToViewport(tooltipRef.current);
      });
    }
  }

  return (
    <button
      type="button"
      className={`number-card card-${card.color}${card.enhancement ? ` enhancement-${card.enhancement}` : ""}${card.coating ? ` has-coating coating-${card.coating}` : ""}${selected ? " is-selected" : ""}${disabled ? " is-disabled" : ""}${scoreDetailsVisible && scoring === true ? " is-scoring" : ""}${scoreDetailsVisible && scoring === false ? " is-kicker" : ""}${resolving ? " is-resolving" : ""}${muted ? " is-boss-muted" : ""}${infoOpen ? " is-info-open" : ""}${displayOnly ? " is-display-only" : ""}`}
      aria-pressed={selected}
      aria-disabled={disabled || undefined}
      aria-label={`${suit.name} ${suit.colorName} ${card.value} 카드${enhancementLabel ? `, ${enhancementLabel}` : ""}${coatingLabel ? `, ${coatingLabel}` : ""}${muted ? ", 보스 디버프로 무력화됨" : ""}${scoreDetailsVisible ? `, 연료 ${resolvedChipValue}` : ""}${selected ? ", 선택됨" : ""}${scoreDetailsVisible && scoring === false ? ", 패턴 비기여 카드" : ""}`}
      aria-describedby={tooltipId}
      tabIndex={displayOnly ? -1 : undefined}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={clearLongPress}
      onPointerCancel={clearLongPress}
      onPointerEnter={handlePointerEnter}
      onPointerLeave={(event) => {
        clearLongPress();
        if (!displayOnly && event.pointerType === "mouse") {
          clearAutoClose();
          setInfoOpen(false);
        }
      }}
      onBlur={() => {
        clearAutoClose();
        setInfoOpen(false);
      }}
      onContextMenu={(event) => {
        if (displayOnly) return;
        event.preventDefault();
        openTouchInfo();
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          clearAutoClose();
          setInfoOpen(false);
        }
      }}
      onClick={() => {
        clearLongPress();
        if (suppressNextClick.current) {
          suppressNextClick.current = false;
          return;
        }
        clearAutoClose();
        setInfoOpen(false);
        if (disabled || displayOnly) return;
        onClick?.();
      }}
    >
      <span className="card-pixel-frame" style={frameStyle} aria-hidden="true" />
      {coating && (
        <span
          className="card-coating-film"
          data-coating-rarity={coating.rarity}
          aria-hidden="true"
        />
      )}
      {card.enhancement && <span className="card-enhancement-frame" aria-hidden="true" />}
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
      <span className="card-suit-strip" aria-hidden="true">
        <SuitPixelIcon color={card.color} className="card-strip-suit" />
      </span>
      {scoreDetailsVisible && <span className="card-chip-value" aria-hidden="true">{resolvedChipValue}P</span>}
      <span ref={tooltipRef} id={tooltipId} className="card-hover-info" role="tooltip">
        <span className="card-info-head">
          <span>{card.value} · {suit.name}</span>
          <span className="card-info-suit">{suit.colorName}</span>
        </span>
        <span className="card-info-list">
          {scoreDetailsVisible && (
            <span className="card-info-line is-fuel">
              <span className="card-info-tag">기본 연료</span> — <EffectText text={`연료 +${resolvedChipValue}`} />
            </span>
          )}
          {enhancement && card.enhancement && (
            <span className={`card-info-line is-enh-${card.enhancement}`}>
              <span className="card-info-tag">{enhancement.name}</span> — <EffectText text={enhancement.description} />
            </span>
          )}
          {coating && card.coating && (
            <span className={`card-info-line is-coat-${card.coating}`}>
              <span className="card-info-tag">{coating.name} 코팅</span> — <EffectText text={coating.description} />
              {progress && <span className="card-info-uses">{progress}</span>}
            </span>
          )}
          {muted && (
            <span className="card-info-line is-muted">
              <span className="card-info-tag">보스 간섭</span> — 연료·강화 무효
            </span>
          )}
          {!scoreDetailsVisible && !enhancement && !coating && !muted && (
            <span className="card-info-line">기본 {suit.colorName} 원소 카드</span>
          )}
        </span>
      </span>
    </button>
  );
}
