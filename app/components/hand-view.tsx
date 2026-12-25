"use client";

import type { GuideCue } from "../../lib/ui/guide-cue";
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type RefObject,
} from "react";

import type { ScoreEvent } from "../../lib/game/score-events";
import type { AppliedEffect, GameCard, ScoreBreakdown } from "../../lib/game/types";
import { boxOf, flipCard, flyIn, flyOut, offscreen, takePlace } from "../fx/flights";
import { HandLayoutManager, handLayoutManager, type HandLayoutVariant } from "../../lib/ui/hand-layout";
import { useCardDrag } from "./card-drag";
import { ColorCard } from "./color-card";
import { ReactionHint } from "./reaction-table";

function useMeasuredViewport(variant: HandLayoutVariant) {
  const elementRef = useRef<HTMLDivElement | null>(null);
  const [size, setSize] = useState({ width: 0, viewportHeight: 0, cardHeight: 0 });

  // Before the first paint: until then the cards lie in places that are only guessed.
  useLayoutEffect(() => {
    const element = elementRef.current;
    if (!element) return;

    const measure = () => {
      const forcedLandscape = document.documentElement.classList.contains("is-forced-landscape");
      const compactLandscape = document.documentElement.classList.contains("is-compact-landscape");
      const rawWidth = element.clientWidth || element.offsetWidth || element.getBoundingClientRect().width;
      const nextWidth = Math.max(1, rawWidth);
      const vvW = window.visualViewport?.width ?? window.innerWidth ?? 0;
      const vvH = window.visualViewport?.height ?? window.innerHeight ?? 0;
      const nextVh = Math.round(forcedLandscape ? Math.min(vvW, vvH) : vvH);
      let nextCardH = 0;
      // Phones pack the hand tighter than the card size would allow.
      if (variant === "played" || (
        !forcedLandscape
        && !compactLandscape
        && window.matchMedia("(min-width: 1001px) and (min-height: 600px)").matches
      )) {
        const probe = document.createElement("div");
        probe.style.cssText = "position:fixed;visibility:hidden;pointer-events:none;height:var(--card-h);";
        document.documentElement.appendChild(probe);
        nextCardH = probe.offsetHeight;
        probe.remove();
      }
      setSize((prev) =>
        prev.width === nextWidth
        && prev.viewportHeight === nextVh
        && Math.abs(prev.cardHeight - nextCardH) < 0.5
          ? prev
          : { width: nextWidth, viewportHeight: nextVh, cardHeight: nextCardH },
      );
    };
    measure();
    window.addEventListener("resize", measure);
    window.addEventListener("orientationchange", measure);
    window.visualViewport?.addEventListener("resize", measure);
    const classObserver = typeof MutationObserver === "undefined"
      ? null
      : new MutationObserver(measure);
    classObserver?.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    if (typeof ResizeObserver === "undefined") {
      return () => {
        classObserver?.disconnect();
        window.removeEventListener("resize", measure);
        window.removeEventListener("orientationchange", measure);
        window.visualViewport?.removeEventListener("resize", measure);
      };
    }

    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => {
      observer.disconnect();
      classObserver?.disconnect();
      window.removeEventListener("resize", measure);
      window.removeEventListener("orientationchange", measure);
      window.visualViewport?.removeEventListener("resize", measure);
    };
  }, [variant]);

  return {
    elementRef,
    width: size.width,
    viewportHeight: size.viewportHeight,
    cardHeight: size.cardHeight,
  };
}

function layoutStyle(
  cardCount: number,
  availableWidth: number,
  variant: HandLayoutVariant,
  viewportHeight = 0,
  cardHeight = 0,
) {
  if (cardHeight > 0) {
    const cardW = cardHeight * (2 / 3);
    const rotMargin = variant === "hand" ? 16 : 8;
    const rawWidth = availableWidth || Math.max(320, Math.min(1280, cardCount * cardW));
    const usableWidth = Math.max(cardW, rawWidth - rotMargin * 2);
    const liftSelected = viewportHeight < 760 ? -20 : -26;
    const liftHover = viewportHeight < 760 ? -14 : -18;
    const manager = new HandLayoutManager({
      cardAspectRatio: 2 / 3,
      minimumCardWidth: cardW,
      maximumHandCardWidth: cardW,
      maximumPlayedCardWidth: cardW,
      maximumOverlapRatio: 0.74,
      hoverLift: liftHover,
      selectedLift: liftSelected,
      scoreLift: -12,
      hoverScale: 1,
      selectedScale: 1,
      scoreScale: 1,
      maximumFanDrop: viewportHeight < 760 ? 5 : 8,
    });
    const rawLayout = manager.calculate({
      cardCount,
      availableWidth: usableWidth,
      variant,
      preferredCardWidth: cardW,
    });
    const layout = {
      ...rawLayout,
      cards: rawLayout.cards.map((card) => ({
        ...card,
        x: card.x + rotMargin,
      })),
    };
    return {
      layout,
      style: {
        ...manager.containerVariables(layout),
        height: `${layout.height}px`,
      } as CSSProperties,
    };
  }
  const fallbackWidth = Math.max(320, Math.min(1040, cardCount * 132));
  const isShortLandscape = viewportHeight > 0 && viewportHeight < 520 && availableWidth > viewportHeight;
  const isLargeDesktop = viewportHeight >= 960 && availableWidth >= 860;
  const preferredCardWidth = isShortLandscape
    ? Math.max(
        50,
        Math.min(
          variant === "played" ? 72 : 76,
          Math.floor(viewportHeight * (variant === "played" ? 0.18 : 0.19)),
        ),
      )
    : undefined;
  const manager = isLargeDesktop
    ? new HandLayoutManager({
        maximumHandCardWidth: Math.max(136, Math.min(210, Math.round(viewportHeight * 0.145))),
        maximumPlayedCardWidth: Math.max(142, Math.min(220, Math.round(viewportHeight * 0.155))),
      })
    : handLayoutManager;
  const layout = manager.calculate({
    cardCount,
    availableWidth: availableWidth || fallbackWidth,
    variant,
    preferredCardWidth,
  });
  return {
    layout,
    style: {
      ...manager.containerVariables(layout),
      height: `${layout.height}px`,
    } as CSSProperties,
  };
}

const DEAL_STEP_MS = 55;
export const SUBMIT_STEP_MS = 40;
export const SUBMIT_FLIGHT_MS = 160;

const cardElements = (host: HTMLElement | null) => [...(host?.querySelectorAll<HTMLElement>("[data-card-id]") ?? [])];

/** New cards fly in from the deck, taken back ones from the table, and recoloured ones turn over. */
function useHandMotion(
  hostRef: RefObject<HTMLDivElement | null>,
  cards: readonly GameCard[],
  selectedIds: readonly string[],
  onDeal?: (step: number) => void,
) {
  const shownRef = useRef<ReadonlyMap<string, GameCard>>(new Map());
  const pickedRef = useRef(selectedIds);
  const dealRef = useRef(onDeal);
  const timersRef = useRef(new Set<number>());
  useEffect(() => {
    dealRef.current = onDeal;
  });

  useLayoutEffect(() => {
    const host = hostRef.current;
    const before = shownRef.current;
    shownRef.current = new Map(cards.map((card) => [card.id, card]));
    if (!host) return;
    const elements = cardElements(host);
    for (const element of elements) {
      const old = before.get(element.dataset.cardId!);
      const now = shownRef.current.get(element.dataset.cardId!);
      if (old && now && (old.color !== now.color || old.coating !== now.coating)) flipCard(element);
    }
    const drawn = elements.filter((element) => !before.has(element.dataset.cardId!));
    const pile = document.querySelector(".deck-pile-dock .deck-pile-card");
    if (drawn.length === 0 || !pile) return;

    const deal = () => {
      const back = getComputedStyle(host).getPropertyValue("--deck-back");
      drawn.forEach((element, step) => {
        element.style.removeProperty("visibility");
        const origin = takePlace(element.dataset.cardId!);
        flyIn(element, origin ?? boxOf(pile), { delay: step * DEAL_STEP_MS, duration: 340, spin: origin ? 0 : 7, arc: 34, back: origin ? undefined : back });
        const timer = window.setTimeout(() => {
          timersRef.current.delete(timer);
          dealRef.current?.(step);
        }, step * DEAL_STEP_MS);
        timersRef.current.add(timer);
      });
    };
    // While the whole table still rises into place, the first deal waits for it.
    const rising = host.closest(".rf-stage-panel")?.getAnimations() ?? [];
    if (rising.length === 0) return deal();
    for (const element of drawn) element.style.visibility = "hidden";
    let waiting = true;
    Promise.allSettled(rising.map(({ finished }) => finished)).then(() => {
      if (!waiting) return;
      waiting = false;
      deal();
    });
    return () => {
      if (!waiting) return;
      waiting = false;
      for (const element of drawn) element.style.removeProperty("visibility");
      // Not dealt yet, so the next pass still counts them as new.
      shownRef.current = new Map([...shownRef.current].filter(([id]) => before.has(id)));
    };
  }, [cards, hostRef]);

  // A card taken back from the table slides to the place that waited for it.
  useLayoutEffect(() => {
    const before = pickedRef.current;
    pickedRef.current = selectedIds;
    for (const element of cardElements(hostRef.current)) {
      const id = element.dataset.cardId!;
      if (!before.includes(id) || selectedIds.includes(id)) continue;
      const origin = takePlace(id);
      if (origin) flyIn(element, origin, { duration: 190, arc: 14 });
    }
  }, [selectedIds, hostRef]);

  useEffect(() => () => {
    for (const timer of timersRef.current) window.clearTimeout(timer);
  }, []);
}

export function HandView({
  cards,
  selectedIds,
  resolving,
  scoreEvent = null,
  isMuted,
  hints,
  cue,
  onToggleCard,
  onPlaceCard,
  onDeal,
}: {
  cards: readonly GameCard[];
  selectedIds: readonly string[];
  resolving: boolean;
  scoreEvent?: ScoreEvent | null;
  isMuted?: (card: GameCard) => boolean;
  /** Reactions each card would add on the next place. */
  hints?: ReadonlyMap<string, readonly AppliedEffect[]>;
  cue?: GuideCue;
  onToggleCard: (id: string) => void;
  /** A card was dropped on one of the five places. */
  onPlaceCard: (id: string, slot: number) => void;
  /** Called as each new card leaves the deck. */
  onDeal?: (step: number) => void;
}) {
  const { elementRef, width, viewportHeight, cardHeight } = useMeasuredViewport("hand");
  const { layout, style } = useMemo(
    () => layoutStyle(cards.length, width, "hand", viewportHeight, cardHeight),
    [cards.length, width, viewportHeight, cardHeight],
  );
  useHandMotion(elementRef, cards, selectedIds, onDeal);
  const drag = useCardDrag("cardId", resolving, (id, target) => {
    if ("slot" in target) onPlaceCard(id, target.slot);
  });

  return (
    <div
      {...drag}
      className="hand-zone mobile-table-hand deck-hand-layout"
      ref={elementRef}
      style={style}
      data-card-count={cards.length}
      data-selection-state={selectedIds.length > 0 ? "selecting" : "idle"}
      data-full={selectedIds.length >= 5 || undefined}
    >
      {cards.map((card, index) => {
        // A picked card lies on the table; here only its empty place stays.
        const selected = selectedIds.includes(card.id);
        const isHeldSource = Boolean(scoreEvent?.sourceCardId === card.id);
        const slot = layout.cards[index];
        if (!slot) return null;
        const cardStyle = handLayoutManager.cardVariables(slot) as CSSProperties;

        return (
          <div
            className={`deck-hand-card${isHeldSource ? " is-held-source" : ""}${cue?.pick?.includes(card.id) ? " is-cue-pick" : cue?.drop?.includes(card.id) ? " is-cue-drop" : ""}`}
            data-selected={selected || undefined}
            data-held-source={isHeldSource || undefined}
            data-card-id={card.id}
            key={card.id}
            style={cardStyle}
          >
            <ColorCard
              card={{ ...card, value: card.rank }}
              resolving={isHeldSource}
              muted={isMuted?.(card)}
              disabled={resolving || selected}
              onClick={() => onToggleCard(card.id)}
            />
            {!resolving && !selected && hints?.has(card.id) && <ReactionHint effects={hints.get(card.id)!} />}
          </div>
        );
      })}
    </div>
  );
}

export function PlayedCardsView({
  cards,
  slots,
  breakdown,
  scoreEvents,
  scoreEvent,
  scoreEventIndex,
  playbackPhase,
}: {
  cards: readonly GameCard[];
  /** The place each card was laid on; the empty ones stay empty. */
  slots: readonly number[];
  breakdown: ScoreBreakdown;
  scoreEvents: readonly ScoreEvent[];
  scoreEvent: ScoreEvent | null;
  scoreEventIndex: number;
  playbackPhase: "moving" | "scoring" | "transferring" | "discarding";
}) {
  const { elementRef, width, viewportHeight, cardHeight } = useMeasuredViewport("played");
  const { layout, style } = useMemo(
    () => layoutStyle(5, width, "played", viewportHeight, cardHeight),
    [width, viewportHeight, cardHeight],
  );

  // Played cards already lie on the table: they are pressed down where they are, and leave past the deck.
  const measured = width > 0;
  useLayoutEffect(() => {
    if (!measured) return;
    const elements = cardElements(elementRef.current);
    if (playbackPhase === "moving") {
      elements.forEach((element, step) => {
        const origin = takePlace(element.dataset.cardId!);
        if (origin) flyIn(element, origin, { delay: step * SUBMIT_STEP_MS, duration: SUBMIT_FLIGHT_MS });
      });
    } else if (playbackPhase === "discarding") {
      elements.forEach((element, step) => {
        const from = boxOf(element);
        flyOut(element, { ...offscreen(from), y: from.y + 40 }, { delay: step * 30, duration: 330, spin: 40 + step * 12, arc: 46, scale: 0.8 });
      });
    }
  }, [elementRef, playbackPhase, measured]);
  const cardScorePositions = useMemo(() => {
    const positions = new Map<string, {
      firstEventIndex: number;
      lastEventIndex: number;
      order: number;
    }>();
    let order = 0;
    scoreEvents.forEach((event, eventIndex) => {
      if (!event.sourceCardId) return;
      const existing = positions.get(event.sourceCardId);
      if (existing) {
        positions.set(event.sourceCardId, {
          ...existing,
          lastEventIndex: eventIndex,
        });
        return;
      }
      positions.set(event.sourceCardId, {
        firstEventIndex: eventIndex,
        lastEventIndex: eventIndex,
        order,
      });
      order += 1;
    });
    return positions;
  }, [scoreEvents]);

  return (
    <div
      className="deck-resolve-cards deck-played-layout"
      ref={elementRef}
      style={style}
      data-score-phase={playbackPhase}
      data-score-event-index={playbackPhase === "moving" ? undefined : scoreEventIndex}
    >
      {/* Laid down only where they belong: a card moved afterwards would slide there. */}
      {measured && cards.map((card, index) => {
        const scorePosition = cardScorePositions.get(card.id);
        const isScoringCard = breakdown.scoringCardIds.includes(card.id)
          || Boolean(scorePosition);
        const cardScoreState = playbackPhase === "moving"
          ? "moving"
          : playbackPhase === "discarding"
            ? "discarding"
            : playbackPhase === "transferring"
              ? isScoringCard ? "scored" : "kicker"
            : !isScoringCard
              ? "kicker"
              : scoreEvent?.sourceCardId === card.id
                ? "active"
                : scorePosition && scorePosition.lastEventIndex < scoreEventIndex
                  ? "scored"
                  : "pending";
        const isSource = cardScoreState === "active";
        // The boss's word lands when the card's turn comes; until then it looks like any other.
        const isMuted = (breakdown.mutedCardIds?.includes(card.id) ?? false)
          && cardScoreState !== "moving" && cardScoreState !== "pending";
        const slot = layout.cards[slots[index]];
        if (!slot) return null;
        const presentation = handLayoutManager.presentation(slot, { scoring: isSource });
        const cardStyle = {
          ...handLayoutManager.cardVariables(slot),
          ...handLayoutManager.presentationVariables(presentation),
        } as CSSProperties;

        return (
          <div
            className={`deck-resolve-card deck-played-card${isSource ? " is-source" : ""}`}
            data-scoring={isSource || undefined}
            data-card-id={card.id}
            data-card-score-state={cardScoreState}
            data-source-kind={isSource ? scoreEvent?.sourceKind : undefined}
            data-score-order={scorePosition ? scorePosition.order + 1 : undefined}
            style={cardStyle}
            key={card.id}
          >
            <ColorCard
              card={{ ...card, value: card.rank }}
              scoring={isScoringCard}
              resolving={isSource}
              muted={isMuted}
              displayOnly
            />
            {isMuted && <span className="played-mute-badge" aria-hidden="true">무력화</span>}
          </div>
        );
      })}
    </div>
  );
}
