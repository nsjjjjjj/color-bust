"use client";

import { useLayoutEffect, useRef, useState, type MouseEvent, type PointerEvent } from "react";
import { SUIT_INFO } from "../../lib/game/constants";
import type { CardColor, GameCard, RunState } from "../../lib/game/types";
import { cardFramePath } from "./pixel-art";

const SLOT_COUNT = 5;

const RESIDUE_INFO: Readonly<Record<CardColor, { readonly name: string }>> = {
  red: { name: "잔불" },
  yellow: { name: "전하" },
  green: { name: "독웅덩이" },
  blue: { name: "빙판" },
};

function ResiduePixelVisual({ color }: { readonly color: CardColor }) {
  switch (color) {
    case "red":
      return (
        <svg viewBox="0 0 12 12" shapeRendering="crispEdges" aria-hidden="true" className="rp-residue-svg is-red">
          <rect x="5" y="1" width="2" height="2" fill="#ffd36b" />
          <rect x="3" y="3" width="6" height="2" fill="#ff6a1f" />
          <rect x="2" y="5" width="8" height="3" fill="#e63e2e" />
          <rect x="4" y="4" width="4" height="3" fill="#ffd36b" />
          <rect x="1" y="8" width="10" height="2" fill="#8f2419" />
          <rect x="3" y="8" width="2" height="1" fill="#ff6a1f" />
          <rect x="7" y="8" width="2" height="1" fill="#ffd36b" />
        </svg>
      );
    case "yellow":
      return (
        <svg viewBox="0 0 12 12" shapeRendering="crispEdges" aria-hidden="true" className="rp-residue-svg is-yellow">
          <rect x="6" y="1" width="3" height="2" fill="#fff4a3" />
          <rect x="4" y="3" width="4" height="2" fill="#ffd447" />
          <rect x="2" y="5" width="8" height="2" fill="#ffd447" />
          <rect x="4" y="5" width="4" height="2" fill="#fffbe0" />
          <rect x="4" y="7" width="4" height="2" fill="#d99a16" />
          <rect x="3" y="9" width="3" height="2" fill="#ffd447" />
        </svg>
      );
    case "green":
      return (
        <svg viewBox="0 0 12 12" shapeRendering="crispEdges" aria-hidden="true" className="rp-residue-svg is-green">
          <rect x="3" y="2" width="2" height="2" fill="#8ef7a8" />
          <rect x="7" y="3" width="2" height="2" fill="#3fd27b" />
          <rect x="2" y="6" width="8" height="3" fill="#1e8a4c" />
          <rect x="1" y="7" width="10" height="3" fill="#3fd27b" />
          <rect x="3" y="7" width="3" height="1" fill="#b4ffcb" />
          <rect x="7" y="8" width="2" height="1" fill="#8ef7a8" />
        </svg>
      );
    case "blue":
      return (
        <svg viewBox="0 0 12 12" shapeRendering="crispEdges" aria-hidden="true" className="rp-residue-svg is-blue">
          <rect x="5" y="1" width="2" height="10" fill="#4fd0e0" />
          <rect x="1" y="5" width="10" height="2" fill="#4fd0e0" />
          <rect x="3" y="3" width="6" height="6" fill="#2185b0" />
          <rect x="4" y="4" width="4" height="4" fill="#a8f4ff" />
          <rect x="5" y="5" width="2" height="2" fill="#f1fdff" />
        </svg>
      );
  }
}

function SettledCrystalIcon() {
  return (
    <svg viewBox="0 0 10 10" shapeRendering="crispEdges" aria-hidden="true" className="rp-settled-svg">
      <rect x="4" y="0" width="2" height="1" fill="#e8fff6" />
      <rect x="3" y="1" width="4" height="2" fill="#9af5dc" />
      <rect x="2" y="3" width="6" height="4" fill="#4fd0e0" />
      <rect x="3" y="3" width="3" height="2" fill="#e8fff6" />
      <rect x="3" y="7" width="4" height="2" fill="#2185b0" />
      <rect x="4" y="9" width="2" height="1" fill="#17484f" />
    </svg>
  );
}

export interface ReactionTableProps {
  readonly run: RunState;
  /** The picked cards in the order they will be played. */
  readonly picked: readonly GameCard[];
  readonly locked: boolean;
  readonly isMuted?: (card: GameCard) => boolean;
  /** Puts a picked card in another turn; the cards between move over. */
  readonly onMove: (id: string, to: number) => void;
  /** One short line that a first run shows. */
  readonly hint?: string;
  /** Places that just hardened after the previous hand. */
  readonly justSettledSlots?: readonly number[];
}

const DRAG_START_PX = 6;

type HeldPick = { id: string; element: HTMLElement; pointerId: number; x: number; y: number; moving: boolean; over: HTMLElement | null };

/** Drag a picked card to another place, or tap it and then tap the place. */
function useOrderDrag(picked: readonly GameCard[], locked: boolean, onMove: (id: string, to: number) => void) {
  const drag = useRef<HeldPick | null>(null);
  const swallowClick = useRef(false);
  const [liftedId, setLifted] = useState<string | null>(null);
  const lifted = !locked && picked.some((card) => card.id === liftedId) ? liftedId : null;

  function mark(over: HTMLElement | null) {
    const held = drag.current;
    if (!held || held.over === over) return;
    held.over?.removeAttribute("data-drop-target");
    over?.setAttribute("data-drop-target", "");
    held.over = over;
  }

  function finish(event: PointerEvent<HTMLUListElement>, commit: boolean) {
    const held = drag.current;
    if (!held || held.pointerId !== event.pointerId) return;
    const target = held.over;
    mark(null);
    drag.current = null;
    if (!held.moving) return;
    held.element.style.translate = "";
    held.element.removeAttribute("data-dragging");
    // The turn can end by key while a card is still held.
    if (commit && target && !locked && held.element.isConnected) onMove(held.id, Number(target.dataset.slot));
    window.setTimeout(() => { swallowClick.current = false; }, 0);
  }

  return {
    lifted,
    handlers: {
      onPointerDown(event: PointerEvent<HTMLUListElement>) {
        swallowClick.current = false;
        const element = (event.target as Element).closest<HTMLElement>("[data-pick-id]");
        if (locked || drag.current?.moving || !element || event.button !== 0) return;
        drag.current = { id: element.dataset.pickId!, element, pointerId: event.pointerId, x: event.clientX, y: event.clientY, moving: false, over: null };
      },
      onPointerMove(event: PointerEvent<HTMLUListElement>) {
        const held = drag.current;
        if (!held || held.pointerId !== event.pointerId) return;
        if (!held.moving && event.buttons === 0) {
          drag.current = null;
          return;
        }
        const dx = event.clientX - held.x;
        const dy = event.clientY - held.y;
        if (!held.moving) {
          if (Math.hypot(dx, dy) < DRAG_START_PX) return;
          held.moving = true;
          swallowClick.current = true;
          setLifted(null);
          event.currentTarget.setPointerCapture(event.pointerId);
          held.element.setAttribute("data-dragging", "");
        }
        // A phone held upright shows the game turned a quarter, so the finger's path turns with it.
        const turned = document.documentElement.classList.contains("is-forced-landscape");
        held.element.style.translate = turned ? `${dy}px ${-dx}px` : `${dx}px ${dy}px`;
        const along = turned ? event.clientY : event.clientX;
        const places = [...event.currentTarget.querySelectorAll<HTMLElement>("[data-slot]")];
        const distance = (place: HTMLElement) => {
          const box = place.getBoundingClientRect();
          return Math.abs(along - (turned ? box.top + box.height / 2 : box.left + box.width / 2));
        };
        mark(places.reduce((best, place) => (distance(place) < distance(best) ? place : best)));
      },
      onPointerUp: (event: PointerEvent<HTMLUListElement>) => finish(event, true),
      onPointerCancel: (event: PointerEvent<HTMLUListElement>) => finish(event, false),
      onClick(event: MouseEvent<HTMLUListElement>) {
        if (swallowClick.current) {
          swallowClick.current = false;
          return;
        }
        if (locked) return;
        const place = (event.target as Element).closest<HTMLElement>("[data-slot]");
        const id = (event.target as Element).closest<HTMLElement>("[data-pick-id]")?.dataset.pickId ?? null;
        if (!lifted) setLifted(id);
        else {
          if (place && id !== lifted) onMove(lifted, Number(place.dataset.slot));
          setLifted(null);
        }
      },
    },
  };
}

/** Cards that changed places slide there from where they were. */
function usePickSlide(picked: readonly GameCard[]) {
  const listRef = useRef<HTMLUListElement | null>(null);
  const places = useRef(new Map<string, number>());
  useLayoutEffect(() => {
    const list = listRef.current;
    const before = places.current;
    places.current = new Map(picked.map((card, index) => [card.id, index]));
    if (!list || list.closest(".reduced-motion")) return;
    const slots = list.querySelectorAll<HTMLElement>("[data-slot]");
    const step = slots[1].offsetLeft - slots[0].offsetLeft;
    picked.forEach((card, index) => {
      const from = before.get(card.id);
      const element = slots[index]?.querySelector<HTMLElement>("[data-pick-id]");
      if (from === undefined || from === index) return;
      element?.animate([{ translate: `${(from - index) * step}px 0` }, { translate: "0 0" }], { duration: 180, easing: "cubic-bezier(.2, .8, .3, 1)" });
    });
  }, [picked]);
  return listRef;
}

/** The waiting table: five numbered places. Each holds the card picked for that turn and what the last hand left there. */
export function ReactionTable({ run, picked, locked, isMuted, onMove, hint, justSettledSlots }: ReactionTableProps) {
  const residues = run.residues ?? [];
  const listRef = usePickSlide(picked);
  const { lifted, handlers } = useOrderDrag(picked, locked, onMove);
  return (
    <div className="rp-table">
      <ul className={`rp-slots${lifted ? " is-placing" : ""}`} ref={listRef} aria-label="내는 순서" {...handlers}>
        {Array.from({ length: SLOT_COUNT }, (_, slot) => {
          const residue = residues.find((item) => item.slot === slot);
          const card = picked[slot];
          return (
            <li
              className={`rp-slot${card ? " has-card" : ""}${slot === picked.length ? " is-next" : ""}${residue ? ` is-${residue.color}` : ""}${residue?.settled ? " is-settled" : ""}${residue && justSettledSlots?.includes(slot) ? " is-just-settled" : ""}`}
              data-slot={slot}
              key={slot}
              title={residue ? `${slot + 1}번째로 내는 카드와 반응${residue.settled ? " · 라운드 끝까지 유지" : ""}` : undefined}
            >
              <b className="rp-slot-order">{slot + 1}</b>
              {card && (
                <button
                  type="button"
                  className={`rp-pick is-${card.color}${isMuted?.(card) ? " is-muted" : ""}`}
                  data-pick-id={card.id}
                  data-lifted={lifted === card.id || undefined}
                  key={card.id}
                  disabled={locked}
                  aria-pressed={lifted === card.id}
                  aria-label={`${slot + 1}번째 ${SUIT_INFO[card.color].name} ${card.rank}, 순서 옮기기`}
                  style={{ backgroundImage: `url(${cardFramePath(card.color)})` }}
                >
                  {card.rank}
                </button>
              )}
              {residue && (
                <span className="rp-slot-residue">
                  <ResiduePixelVisual color={residue.color} />
                  <span className="rp-slot-name">{residue.settled && <SettledCrystalIcon />}{RESIDUE_INFO[residue.color].name}</span>
                </span>
              )}
            </li>
          );
        })}
      </ul>

      <p className={`rp-summary${hint ? "" : " is-idle"}`} aria-live="polite">
        {hint && <span className="rp-summary-hint">{hint}</span>}
      </p>
    </div>
  );
}
