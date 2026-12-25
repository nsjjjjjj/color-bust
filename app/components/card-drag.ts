import { useRef, type MouseEvent, type PointerEvent } from "react";

/** One entry per place on the table: the picked card's id, or null while the place is empty. */
export type Picks = readonly (string | null)[];
export const NO_PICKS: Picks = [null, null, null, null, null];

/** Where a dragged card was let go. `handCard` is the hand card under it, if any. */
export type DropTarget = { readonly slot: number } | { readonly handCard: string | null };

const DRAG_START_PX = 9;

type Held = { element: HTMLElement; pointerId: number; x: number; y: number; moving: boolean; over: HTMLElement | null };

/** The place, hand card, or hand under the pointer. Between two places the nearer one counts. */
function dropElement(x: number, y: number, held: HTMLElement): HTMLElement | null {
  const under = document.elementsFromPoint(x, y).filter((node) => !held.contains(node));
  const find = (selector: string) => under.map((node) => node.closest<HTMLElement>(selector)).find((node) => node && node !== held) ?? null;
  const place = find("[data-slot]");
  if (place) return place;
  const row = find(".rp-slots");
  if (row) {
    const distance = (node: HTMLElement) => {
      const box = node.getBoundingClientRect();
      return Math.hypot(x - box.left - box.width / 2, y - box.top - box.height / 2);
    };
    return [...row.querySelectorAll<HTMLElement>("[data-slot]")].reduce((best, node) => (distance(node) < distance(best) ? node : best));
  }
  return find(".deck-hand-card:not([data-selected])") ?? find(".deck-hand-stage");
}

/** Drags the cards marked with `data-<idKey>` inside the element that gets these handlers. A short press stays a click. */
export function useCardDrag(idKey: "cardId" | "pickId", disabled: boolean, onDrop: (id: string, target: DropTarget) => void) {
  const drag = useRef<Held | null>(null);
  const swallowClick = useRef(false);
  const selector = idKey === "cardId" ? "[data-card-id]" : "[data-pick-id]";

  function mark(over: HTMLElement | null) {
    if (!drag.current || drag.current.over === over) return;
    drag.current.over?.removeAttribute("data-drop-target");
    over?.setAttribute("data-drop-target", "");
    drag.current.over = over;
  }

  function finish(event: PointerEvent<HTMLElement>, commit: boolean) {
    const held = drag.current;
    if (!held || held.pointerId !== event.pointerId) return;
    const target = held.over;
    mark(null);
    drag.current = null;
    if (!held.moving) return;
    const { element } = held;
    // Playing or discarding by key can end the turn while a card is still held.
    if (commit && !disabled && element.isConnected && target?.isConnected) {
      onDrop(element.dataset[idKey]!, target.dataset.slot ? { slot: Number(target.dataset.slot) } : { handCard: target.dataset.cardId ?? null });
    }
    const { translate } = element.style;
    element.style.translate = "";
    element.removeAttribute("data-dragging");
    // It slides home, unless the drop sends it somewhere else in the next frame.
    const home = element.animate([{ translate }, { translate: "0px 0px" }], { duration: 170, easing: "cubic-bezier(.2, .8, .3, 1)" });
    home.id = "card-home";
    window.setTimeout(() => { swallowClick.current = false; }, 0);
  }

  return {
    onPointerDown(event: PointerEvent<HTMLElement>) {
      swallowClick.current = false;
      const element = (event.target as Element).closest<HTMLElement>(selector);
      // A press that was let go outside leaves its record behind; only a real drag blocks a new one.
      if (disabled || drag.current?.moving || !element || event.button !== 0) return;
      drag.current = { element, pointerId: event.pointerId, x: event.clientX, y: event.clientY, moving: false, over: null };
    },
    onPointerMove(event: PointerEvent<HTMLElement>) {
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
        event.currentTarget.setPointerCapture(event.pointerId);
        held.element.setAttribute("data-dragging", "");
      }
      // A phone held upright shows the game turned a quarter, so the finger's path turns with it.
      const turned = document.documentElement.classList.contains("is-forced-landscape");
      held.element.style.translate = turned ? `${dy}px ${-dx}px` : `${dx}px ${dy}px`;
      mark(dropElement(event.clientX, event.clientY, held.element));
    },
    onPointerUp: (event: PointerEvent<HTMLElement>) => finish(event, true),
    onPointerCancel: (event: PointerEvent<HTMLElement>) => finish(event, false),
    onClickCapture(event: MouseEvent<HTMLElement>) {
      if (!swallowClick.current) return;
      swallowClick.current = false;
      event.stopPropagation();
      event.preventDefault();
    },
  };
}
