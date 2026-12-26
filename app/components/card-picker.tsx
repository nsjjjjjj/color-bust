"use client";

import { useEffect, useId, useMemo, useRef, useState, type CSSProperties, type RefObject } from "react";

import { SUIT_INFO } from "../../lib/game/constants";
import { CARD_ENHANCEMENT_CONFIG } from "../../lib/game/garage-config";
import type { GameCard } from "../../lib/game/types";
import { coatingSummary } from "./card-info";
import { cardFaceImage, coatingArtPath } from "./pixel-art";

export const COLOR_ORDER = ["red", "yellow", "green", "blue"] as const;

export function NumberFace({ card }: { readonly card: GameCard }) {
  return (
    <span
      className="sx-face"
      data-color={card.color}
      data-enhancement={card.enhancement}
      data-coating={card.coating}
      style={{ backgroundImage: cardFaceImage(card) }}
    >
      <b className="dm-sr-only">{card.rank}</b>
      {card.coating && (
        <img
          src={coatingArtPath(card.coating)}
          alt=""
          className="sx-face__coating"
          draggable={false}
          aria-hidden="true"
        />
      )}
    </span>
  );
}

export function Tick({ label = "✓" }: { readonly label?: string | number }) {
  return <span className="sx-tick" aria-hidden="true">{label}</span>;
}

function cardDetail(card: GameCard): string {
  const coating = coatingSummary(card);
  return [
    card.enhancement
      ? `${CARD_ENHANCEMENT_CONFIG[card.enhancement].name} · ${CARD_ENHANCEMENT_CONFIG[card.enhancement].description}`
      : null,
    coating,
  ].filter(Boolean).join(" / ");
}

function cardChanged(before: GameCard, after: GameCard): boolean {
  return (
    before.color !== after.color
    || before.rank !== after.rank
    || before.enhancement !== after.enhancement
    || before.coating !== after.coating
  );
}

function faceKeyOf(card: GameCard): string {
  return `${card.color}-${card.rank}-${card.enhancement ?? ""}-${card.coating ?? ""}`;
}

export interface CardGridProps {
  readonly cards: readonly GameCard[];
  readonly layout: "hand" | "deck";
  readonly selectedIds: readonly string[];
  readonly max: number;
  readonly ordered?: boolean;
  /** Result cards when live preview is active; null/undefined shows the originals. */
  readonly previewCards?: readonly GameCard[] | null;
  readonly blocked?: (card: GameCard) => string | null;
  readonly onToggle: (card: GameCard, element: HTMLButtonElement) => void;
  readonly gridRef?: RefObject<HTMLDivElement | null>;
}

/**
 * Shared selectable card grid used by CardPicker and upgrade-pack targeting.
 * Card order always follows the original cards so items never jump while picking.
 */
export function CardGrid({
  cards,
  layout,
  selectedIds,
  max,
  ordered = false,
  previewCards = null,
  blocked,
  onToggle,
  gridRef,
}: CardGridProps) {
  const full = selectedIds.length >= max;

  const { previewMap, added } = useMemo(() => {
    if (!previewCards) return { previewMap: null, added: [] as readonly GameCard[] };
    const originalIds = new Set(cards.map((card) => card.id));
    const map = new Map<string, GameCard>();
    const extras: GameCard[] = [];
    for (const card of previewCards) {
      if (originalIds.has(card.id)) map.set(card.id, card);
      else extras.push(card);
    }
    return { previewMap: map, added: extras };
  }, [cards, previewCards]);

  const deckRows = useMemo(() => {
    if (layout !== "deck") return [];
    return COLOR_ORDER.map((color) => ({
      color,
      cards: cards.filter((card) => card.color === color).sort((a, b) => a.rank - b.rank),
      added: added.filter((card) => card.color === color),
    })).filter((row) => row.cards.length > 0 || row.added.length > 0);
  }, [layout, cards, added]);

  const renderCard = (card: GameCard) => {
    const pickIndex = selectedIds.indexOf(card.id);
    const picked = pickIndex >= 0;
    const reason = blocked?.(card) ?? null;
    const after = previewMap ? previewMap.get(card.id) : card;
    const destroyed = previewMap !== null && !after;
    const shown = after ?? card;
    const changed = !destroyed && cardChanged(card, shown);
    const detail = cardDetail(shown);

    return (
      <button
        type="button"
        key={card.id}
        className="sx-grid__card"
        data-card-id={card.id}
        data-destroyed={destroyed || undefined}
        disabled={Boolean(reason)}
        aria-pressed={picked}
        title={reason ?? (detail || undefined)}
        aria-label={`${SUIT_INFO[shown.color].name} ${shown.rank}${detail ? `, ${detail}` : ""}${destroyed ? ", 파괴 예정" : ""}`}
        onClick={(event) => onToggle(card, event.currentTarget)}
      >
        <span
          key={changed ? faceKeyOf(shown) : "orig"}
          className={`sx-grid__face${changed ? " is-changed" : ""}`}
        >
          <NumberFace card={shown} />
        </span>
        {destroyed && <span className="sx-grid__destroyed" aria-hidden="true">✕</span>}
        {picked && <Tick label={ordered ? pickIndex + 1 : "✓"} />}
      </button>
    );
  };

  const renderAdded = (copy: GameCard) => {
    const detail = cardDetail(copy);
    return (
      <span
        key={copy.id}
        className="sx-grid__added"
        title={detail || undefined}
        aria-label={`${SUIT_INFO[copy.color].name} ${copy.rank}${detail ? `, ${detail}` : ""}, 복제 추가`}
      >
        <NumberFace card={copy} />
      </span>
    );
  };

  if (layout === "hand") {
    const total = cards.length + added.length;
    // Balance 10+ cards into two centred rows instead of a lopsided 9+1 wrap.
    const handStyle: CSSProperties | undefined =
      total > 9 ? ({ "--hand-cols": Math.ceil(total / 2) } as CSSProperties) : undefined;
    return (
      <div
        ref={gridRef}
        className="sx-grid is-hand"
        data-full={full || undefined}
        data-wrapped={total > 9 || undefined}
        style={handStyle}
      >
        {cards.map(renderCard)}
        {added.map(renderAdded)}
      </div>
    );
  }

  return (
    <div ref={gridRef} className="sx-grid is-deck" data-full={full || undefined}>
      {deckRows.map((row) => (
        <div className="sx-grid__row" key={row.color}>
          {row.cards.map(renderCard)}
          {row.added.map(renderAdded)}
        </div>
      ))}
    </div>
  );
}

export interface CardPickerProps {
  readonly title: string;
  readonly art?: string;
  readonly effect: string;
  readonly cards: readonly GameCard[];
  readonly layout: "hand" | "deck";
  readonly min: number;
  readonly max: number;
  /** The first pick means something else than the later ones: picks carry their number 1, 2, 3… instead of a tick. */
  readonly ordered?: boolean;
  /** Cards as they would be after using it on these picks (same ids; an id that is missing is destroyed; a new id is an added copy). Null when it cannot be worked out. */
  readonly preview?: (cardIds: readonly string[]) => readonly GameCard[] | null;
  /** Why a card cannot be picked. */
  readonly blocked?: (card: GameCard) => string | null;
  readonly confirmLabel: string;
  readonly onConfirm: (cardIds: readonly string[], pickedElement: HTMLElement | null) => void;
  readonly onCancel: () => void;
}

/**
 * Full-screen card selection overlay shared by hand catalysts and shop deck works.
 * The caller portals it into the overlay host.
 */
export function CardPicker({
  title,
  art,
  effect,
  cards,
  layout,
  min,
  max,
  ordered = false,
  preview,
  blocked,
  confirmLabel,
  onConfirm,
  onCancel,
}: CardPickerProps) {
  const titleId = useId();
  const dialogRef = useRef<HTMLElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const [picked, setPicked] = useState<readonly string[]>([]);

  const validPicked = useMemo(() => {
    const ids = new Set(cards.map((card) => card.id));
    return picked.filter((id) => ids.has(id));
  }, [cards, picked]);

  const canConfirm = validPicked.length >= min && validPicked.length <= max;

  const previewCards = useMemo(() => {
    if (!preview || !canConfirm) return null;
    try {
      return preview(validPicked);
    } catch {
      return null;
    }
  }, [preview, canConfirm, validPicked]);

  function toggleCard(card: GameCard) {
    setPicked((current) => {
      if (current.includes(card.id)) return current.filter((id) => id !== card.id);
      if (current.length >= max) {
        return max <= 1 ? [card.id] : [...current.slice(0, max - 1), card.id];
      }
      return [...current, card.id];
    });
  }

  function handleConfirm() {
    if (!canConfirm) return;
    const firstId = validPicked[0];
    const pickedElement = firstId && gridRef.current
      ? gridRef.current.querySelector<HTMLElement>(`[data-card-id="${CSS.escape(firstId)}"]`)
      : null;
    onConfirm(validPicked, pickedElement);
  }

  // Keep latest callbacks accessible from the stable capture-phase key listener.
  const actionsRef = useRef({ confirm: handleConfirm, cancel: onCancel });
  useEffect(() => {
    actionsRef.current = { confirm: handleConfirm, cancel: onCancel };
  });

  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const firstCard = gridRef.current?.querySelector<HTMLButtonElement>("button:not(:disabled)");
    (firstCard ?? cancelRef.current)?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopImmediatePropagation();
        actionsRef.current.cancel();
        return;
      }
      if (event.key === "Enter") {
        event.stopImmediatePropagation();
        // On one of the two buttons it presses that button.
        if ((event.target as HTMLElement | null)?.closest?.(".sx-cp__foot")) return;
        event.preventDefault();
        actionsRef.current.confirm();
        return;
      }
      if (event.key === "Tab" && dialogRef.current) {
        const focusable = [
          ...dialogRef.current.querySelectorAll<HTMLElement>(
            'button:not(:disabled), [tabindex]:not([tabindex="-1"])',
          ),
        ];
        if (focusable.length > 0) {
          const first = focusable[0];
          const last = focusable[focusable.length - 1];
          if (event.shiftKey && document.activeElement === first) {
            event.preventDefault();
            last.focus();
          } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault();
            first.focus();
          }
        }
        return;
      }
      if (event.key === " ") return;
      if (
        !event.metaKey
        && !event.ctrlKey
        && !event.altKey
        && (/^[0-9a-zA-Z]$/.test(event.key) || /^(Key[A-Z]|Digit[0-9])$/.test(event.code))
      ) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    };

    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      opener?.focus();
    };
  }, []);

  return (
    <div
      className="sx-overlay"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) actionsRef.current.cancel();
      }}
    >
      <section
        ref={dialogRef}
        className={`sx-pack sx-cp is-${layout}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <header className="sx-cp__head">
          {art && <img className="sx-cp__art" src={art} alt="" draggable={false} />}
          <div className="sx-cp__title">
            <h2 id={titleId}>{title}</h2>
            <p className="sx-cp__effect">{effect}</p>
          </div>
          <span className="sx-cp__count" data-ready={canConfirm || undefined} aria-live="polite">
            {validPicked.length}/{max}
          </span>
        </header>

        <CardGrid
          gridRef={gridRef}
          cards={cards}
          layout={layout}
          selectedIds={validPicked}
          max={max}
          ordered={ordered}
          previewCards={previewCards}
          blocked={blocked}
          onToggle={toggleCard}
        />

        <footer className="sx-cp__foot">
          <button ref={cancelRef} type="button" className="sx-btn" onClick={onCancel}>돌아가기</button>
          <button type="button" className="sx-btn is-go" disabled={!canConfirm} onClick={handleConfirm}>
            {confirmLabel}
          </button>
        </footer>
      </section>
    </div>
  );
}
