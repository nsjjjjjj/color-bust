import { useRef, type MouseEvent, type PointerEvent } from "react";
import { flushSync } from "react-dom";

const DRAG_START_PX = 9;
const GLIDE: KeyframeAnimationOptions = { duration: 170, easing: "cubic-bezier(.2, .8, .3, 1)" };

type Held = {
  readonly element: HTMLElement;
  readonly pointerId: number;
  readonly x: number;
  readonly y: number;
  /** Set once the press became a drag: every core in the row, where each stood, and the place the held one is over. */
  row: { readonly cores: readonly HTMLElement[]; readonly homes: readonly number[]; readonly from: number; to: number } | null;
};

/** How far a core is drawn from its place right now, also halfway through a slide. */
function shiftOf(element: HTMLElement): readonly [number, number] {
  const { translate } = getComputedStyle(element);
  const [x = 0, y = 0] = translate === "none" ? [] : translate.split(" ").map(parseFloat);
  return [x, y];
}

/**
 * Drags a core along its row while the others step aside for it. The element
 * that gets these handlers holds the cores; a short press stays a click.
 */
export function useCoreDrag(disabled: boolean, onLift: () => void, onMove: (instanceId: string, step: number) => void) {
  const drag = useRef<Held | null>(null);
  const swallowClick = useRef(false);

  /** Moves the held core under the pointer and the ones it passes one place over. */
  function follow(held: Held, event: PointerEvent<HTMLElement>) {
    const { row } = held;
    if (!row) return;
    // A phone held upright shows the game turned a quarter, so the finger's path turns with it.
    const turned = document.documentElement.classList.contains("is-forced-landscape");
    const dx = turned ? event.clientY - held.y : event.clientX - held.x;
    const dy = turned ? held.x - event.clientX : event.clientY - held.y;
    held.element.style.translate = `${dx}px ${dy}px`;
    const { cores, homes, from } = row;
    const at = homes[from] + dx;
    const to = homes.reduce((best, home, index) => (Math.abs(home - at) < Math.abs(homes[best] - at) ? index : best), from);
    if (to === row.to) return;
    row.to = to;
    cores.forEach((core, index) => {
      if (index === from) return;
      const place = index > from && index <= to ? index - 1 : index < from && index >= to ? index + 1 : index;
      core.style.translate = `${homes[place] - homes[index]}px 0px`;
    });
  }

  function finish(event: PointerEvent<HTMLElement>, commit: boolean) {
    const held = drag.current;
    if (!held || held.pointerId !== event.pointerId) return;
    drag.current = null;
    const { element, row } = held;
    if (!row) return;
    const seen = row.cores.map((core) => {
      const [x, y] = shiftOf(core);
      return [core.offsetLeft + x, y] as const;
    });
    for (const core of row.cores) core.style.translate = "";
    event.currentTarget.removeAttribute("data-sorting");
    // Playing by key can start the count while a core is still held.
    if (commit && !disabled && element.isConnected && row.to !== row.from) {
      flushSync(() => onMove(element.dataset.coreId!, row.to - row.from));
    }
    // Everything glides from where it was seen to where it now belongs.
    row.cores.forEach((core, index) => {
      const [x, y] = [seen[index][0] - core.offsetLeft, seen[index][1]];
      if (core.isConnected && Math.hypot(x, y) > 0.5) core.animate([{ translate: `${x}px ${y}px` }, { translate: "0px 0px" }], GLIDE);
    });
    window.setTimeout(() => {
      element.removeAttribute("data-dragging");
      swallowClick.current = false;
    }, 0);
  }

  return {
    onPointerDown(event: PointerEvent<HTMLElement>) {
      swallowClick.current = false;
      const element = (event.target as Element).closest(".modifier-rail-slot-trigger")?.closest<HTMLElement>("[data-core-id]");
      if (disabled || drag.current?.row || !element || event.button !== 0) return;
      drag.current = { element, pointerId: event.pointerId, x: event.clientX, y: event.clientY, row: null };
    },
    onPointerMove(event: PointerEvent<HTMLElement>) {
      const held = drag.current;
      if (!held || held.pointerId !== event.pointerId) return;
      if (!held.row) {
        if (event.buttons === 0) {
          drag.current = null;
          return;
        }
        if (Math.hypot(event.clientX - held.x, event.clientY - held.y) < DRAG_START_PX) return;
        const rail = event.currentTarget;
        swallowClick.current = true;
        rail.setPointerCapture(event.pointerId);
        // An open description widens its place in a full row; the places are read once it is gone.
        flushSync(onLift);
        const cores = [...rail.querySelectorAll<HTMLElement>("[data-core-id]")];
        const from = cores.indexOf(held.element);
        held.row = { cores, homes: cores.map((core) => core.offsetLeft), from, to: from };
        rail.setAttribute("data-sorting", "");
        held.element.setAttribute("data-dragging", "");
      }
      follow(held, event);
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
