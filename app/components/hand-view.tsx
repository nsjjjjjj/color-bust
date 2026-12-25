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

import { rankChipValue } from "../../lib/game/constants";
import type { ScoreEvent } from "../../lib/game/score-events";
import type { GameCard, ScoreBreakdown } from "../../lib/game/types";
import { boxOf, flipCard, flyIn, flyOut, offscreen, takePlace } from "../fx/flights";
import { HandLayoutManager, handLayoutManager, type HandLayoutVariant } from "../../lib/ui/hand-layout";
import { ColorCard } from "./color-card";

function useMeasuredViewport() {
  const elementRef = useRef<HTMLDivElement | null>(null);
  const [size, setSize] = useState({ width: 0, viewportHeight: 0, desktopCardHeight: 0 });

  useEffect(() => {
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
      if (
        !forcedLandscape
        && !compactLandscape
        && window.matchMedia("(min-width: 1100px) and (min-height: 600px) and (pointer: fine)").matches
      ) {
        const probe = document.createElement("div");
        probe.style.cssText = "position:fixed;visibility:hidden;pointer-events:none;height:var(--card-h);";
        document.documentElement.appendChild(probe);
        nextCardH = probe.getBoundingClientRect().height;
        probe.remove();
      }
      setSize((prev) =>
        prev.width === nextWidth
        && prev.viewportHeight === nextVh
        && Math.abs(prev.desktopCardHeight - nextCardH) < 0.5
          ? prev
          : { width: nextWidth, viewportHeight: nextVh, desktopCardHeight: nextCardH },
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
  }, []);

  return {
    elementRef,
    width: size.width,
    viewportHeight: size.viewportHeight,
    desktopCardHeight: size.desktopCardHeight,
  };
}

function layoutStyle(
  cardCount: number,
  availableWidth: number,
  variant: HandLayoutVariant,
  viewportHeight = 0,
  desktopCardHeight = 0,
) {
  if (desktopCardHeight > 0) {
    const cardW = desktopCardHeight * (2 / 3);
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

function shortcutFor(index: number): number | undefined {
  if (index < 9) return index + 1;
  if (index === 9) return 0;
  return undefined;
}

const NONE: readonly string[] = [];
const DEAL_STEP_MS = 55;
export const SUBMIT_STEP_MS = 40;
export const SUBMIT_FLIGHT_MS = 230;
export const DISCARD_STEP_MS = 45;
export const DISCARD_FLIGHT_MS = 300;

const cardElements = (host: HTMLElement | null) => [...(host?.querySelectorAll<HTMLElement>("[data-card-id]") ?? [])];

/** New cards fly in from the deck, discarded ones leave the table, and recoloured ones turn over. */
function useHandMotion(
  hostRef: RefObject<HTMLDivElement | null>,
  cards: readonly GameCard[],
  discardingIds: readonly string[],
  onDeal?: (step: number) => void,
) {
  const shownRef = useRef<ReadonlyMap<string, GameCard>>(new Map());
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
    let live = true;
    Promise.allSettled(rising.map(({ finished }) => finished)).then(() => live && deal());
    return () => {
      live = false;
      for (const element of drawn) element.style.removeProperty("visibility");
      // Not dealt yet, so the next pass still counts them as new.
      shownRef.current = new Map([...shownRef.current].filter(([id]) => before.has(id)));
    };
  }, [cards, hostRef]);

  useLayoutEffect(() => {
    cardElements(hostRef.current)
      .filter((element) => discardingIds.includes(element.dataset.cardId!))
      .forEach((element, step) => {
        const from = boxOf(element);
        flyOut(element, { ...offscreen(from), y: from.y - 90 + step * 26 }, { delay: step * DISCARD_STEP_MS, duration: DISCARD_FLIGHT_MS, spin: 150 + step * 24, arc: 70, scale: 0.8 });
      });
  }, [discardingIds, hostRef]);

  useEffect(() => () => {
    for (const timer of timersRef.current) window.clearTimeout(timer);
  }, []);
}

export function HandView({
  cards,
  selectedIds,
  reactiveIds,
  discardingIds = NONE,
  resolving,
  scoreEvent = null,
  isMuted,
  cue,
  onToggleCard,
  onDeal,
}: {
  cards: readonly GameCard[];
  selectedIds: readonly string[];
  reactiveIds?: ReadonlySet<string>;
  discardingIds?: readonly string[];
  resolving: boolean;
  scoreEvent?: ScoreEvent | null;
  isMuted?: (card: GameCard) => boolean;
  cue?: GuideCue;
  onToggleCard: (id: string) => void;
  /** Called as each new card leaves the deck. */
  onDeal?: (step: number) => void;
}) {
  const { elementRef, width, viewportHeight, desktopCardHeight } = useMeasuredViewport();
  const { layout, style } = useMemo(
    () => layoutStyle(cards.length, width, "hand", viewportHeight, desktopCardHeight),
    [cards.length, width, viewportHeight, desktopCardHeight],
  );
  const heldFeedback = cardFeedback(scoreEvent);
  useHandMotion(elementRef, cards, discardingIds, onDeal);

  return (
    <div
      className="hand-zone mobile-table-hand deck-hand-layout"
      ref={elementRef}
      style={style}
      data-card-count={cards.length}
      data-selection-state={selectedIds.length > 0 ? "selecting" : "idle"}
    >
      {cards.map((card, index) => {
        const orderIndex = selectedIds.indexOf(card.id);
        const selected = orderIndex >= 0;
        const reactive = !selected && !resolving && Boolean(reactiveIds?.has(card.id));
        const discarding = discardingIds.includes(card.id);
        const isHeldSource = Boolean(scoreEvent?.sourceCardId === card.id);
        const slot = layout.cards[index];
        if (!slot) return null;
        const cardStyle = handLayoutManager.cardVariables(slot) as CSSProperties;

        return (
          <div
            className={`deck-hand-card${reactive ? " is-reactive" : ""}${isHeldSource ? " is-held-source" : ""}${cue?.pick?.includes(card.id) ? " is-cue-pick" : cue?.drop?.includes(card.id) ? " is-cue-drop" : ""}`}
            data-selected={selected || undefined}
            data-select-order={selected ? orderIndex + 1 : undefined}
            data-reactive={reactive || undefined}
            data-discarding={discarding || undefined}
            data-held-source={isHeldSource || undefined}
            data-card-id={card.id}
            key={card.id}
            style={cardStyle}
          >
            {selected && (
              <span className="rp-select-order" aria-hidden="true">
                {orderIndex + 1}
              </span>
            )}
            <ColorCard
              card={{ ...card, value: card.rank }}
              selected={selected}
              resolving={isHeldSource}
              shortcut={shortcutFor(index)}
              muted={isMuted?.(card)}
              disabled={resolving || (!selected && selectedIds.length >= 5)}
              onClick={() => onToggleCard(card.id)}
            />
            {isHeldSource && (
              <span
                className={`dm-card-hit-ring is-${heldFeedback?.tone ?? "coins"}`}
                key={`held-ring-${scoreEvent?.id ?? card.id}`}
                aria-hidden="true"
              />
            )}
            {isHeldSource && scoreEvent && heldFeedback && (
              <output
                className={`deck-card-score-popup deck-card-score-popup-${heldFeedback.kind} score-pop-${heldFeedback.tone} is-fresh`}
                data-feedback-kind={heldFeedback.kind}
                data-score-tone={heldFeedback.tone}
                key={scoreEvent.id}
              >
                <b>{heldFeedback.value}</b>
                <small>{heldFeedback.unit}</small>
              </output>
            )}
          </div>
        );
      })}
    </div>
  );
}

type CardFeedback = {
  readonly value: string;
  readonly unit: string;
  readonly kind: "card" | "enhancement" | "mod";
  readonly tone: "chips" | "mult" | "xmult" | "coins";
};

function signed(value: number): string {
  return `${value >= 0 ? "+" : ""}${value.toLocaleString()}`;
}

function compactMultiplier(value: number): string {
  return value.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
}

function cardFeedback(event: ScoreEvent | null): CardFeedback | null {
  if (!event?.sourceCardId) return null;

  const values: string[] = [];
  const units: string[] = [];
  let tone: CardFeedback["tone"] = "chips";
  if (event.value !== undefined && event.operation !== "set-score") {
    values.push(signed(event.value));
    units.push("연료");
    tone = "chips";
  }
  if (event.multiplierMode === "additive" && event.multiplier !== undefined) {
    values.push(signed(event.multiplier));
    units.push("온도");
    tone = "mult";
  } else if (
    event.multiplierMode === "multiplicative"
    && event.multiplier !== undefined
  ) {
    values.push(`×${compactMultiplier(event.multiplier)}`);
    units.push("온도 배율");
    tone = "xmult";
  }
  if (event.reward !== undefined) {
    values.push(`${signed(event.reward)}¢`);
    units.push("MONEY");
    if (values.length === 1) tone = "coins";
  }
  if (values.length === 0) return null;

  return {
    value: values.join(" / "),
    unit: [...new Set(units)].join(" · "),
    kind: event.sourceKind === "mod"
      ? "mod"
      : event.type === "card-effect" ? "enhancement" : "card",
    tone,
  };
}

export function PlayedCardsView({
  cards,
  breakdown,
  scoreEvents,
  scoreEvent,
  scoreEventIndex,
  playbackPhase,
}: {
  cards: readonly GameCard[];
  breakdown: ScoreBreakdown;
  scoreEvents: readonly ScoreEvent[];
  scoreEvent: ScoreEvent | null;
  scoreEventIndex: number;
  playbackPhase: "moving" | "scoring" | "transferring" | "discarding";
}) {
  const { elementRef, width, viewportHeight, desktopCardHeight } = useMeasuredViewport();
  const { layout, style } = useMemo(
    () => layoutStyle(cards.length, width, "played", viewportHeight, desktopCardHeight),
    [cards.length, width, viewportHeight, desktopCardHeight],
  );
  const feedback = cardFeedback(scoreEvent);

  // Played cards come from their places in the hand and leave past the deck.
  useLayoutEffect(() => {
    const elements = cardElements(elementRef.current);
    if (playbackPhase === "moving") {
      elements.forEach((element, step) => {
        const origin = takePlace(element.dataset.cardId!);
        if (origin) flyIn(element, origin, { delay: step * SUBMIT_STEP_MS, duration: SUBMIT_FLIGHT_MS, arc: 30 });
      });
    } else if (playbackPhase === "discarding") {
      elements.forEach((element, step) => {
        const from = boxOf(element);
        flyOut(element, { ...offscreen(from), y: from.y + 40 }, { delay: step * 30, duration: 330, spin: 40 + step * 12, arc: 46, scale: 0.8 });
      });
    }
  }, [elementRef, playbackPhase]);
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

  const isReactionEvent = playbackPhase === "scoring" && scoreEvent?.type === "reaction-effect";
  const reactionSourceIndex = isReactionEvent && scoreEvent?.sourceCardId
    ? cards.findIndex((card) => card.id === scoreEvent.sourceCardId)
    : -1;
  const reactionPartnerIndex = isReactionEvent && scoreEvent?.partnerCardId
    ? cards.findIndex((card) => card.id === scoreEvent.partnerCardId)
    : -1;

  return (
    <div
      className="deck-resolve-cards deck-played-layout"
      ref={elementRef}
      style={style}
      data-score-phase={playbackPhase}
      data-score-event-index={playbackPhase === "moving" ? undefined : scoreEventIndex}
    >
      {cards.map((card, index) => {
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
        const isReactingSource = isReactionEvent && scoreEvent?.sourceCardId === card.id;
        const isReactingPartner = isReactionEvent
          && Boolean(scoreEvent?.partnerCardId)
          && scoreEvent?.partnerCardId === card.id;
        const isReacting = isReactingSource || isReactingPartner;
        const reactDir = isReactingSource
          ? reactionPartnerIndex >= 0
            ? (reactionPartnerIndex < index ? "left" : "right")
            : "up"
          : isReactingPartner && reactionSourceIndex >= 0
            ? (reactionSourceIndex < index ? "left" : "right")
            : undefined;
        // Find the most recent scoring event for this card within the last 2 steps so popups smoothly float & fade!
        let trailingEvent: ScoreEvent | null = null;
        if (!isSource && playbackPhase === "scoring") {
          for (let lookback = 1; lookback <= 2; lookback += 1) {
            const candidate = scoreEvents[scoreEventIndex - lookback];
            if (candidate?.sourceCardId === card.id) {
              trailingEvent = candidate;
              break;
            }
          }
        }
        const activePopupEvent = isSource ? scoreEvent : trailingEvent;
        const activePopupFeedback = isSource ? feedback : cardFeedback(trailingEvent);
        const hitKind = isSource ? feedback?.kind : undefined;
        const slot = layout.cards[index];
        if (!slot) return null;
        const presentation = handLayoutManager.presentation(slot, { scoring: isSource });
        const cardStyle = {
          ...handLayoutManager.cardVariables(slot),
          ...handLayoutManager.presentationVariables(presentation),
        } as CSSProperties;

        return (
          <div
            className={`deck-resolve-card deck-played-card${isSource ? " is-source" : ""}${isReacting ? " is-reacting" : ""}`}
            data-scoring={isSource || undefined}
            data-card-id={card.id}
            data-card-score-state={cardScoreState}
            data-hit-kind={hitKind}
            data-score-tone={isSource ? feedback?.tone : undefined}
            data-source-kind={isSource ? scoreEvent?.sourceKind : undefined}
            data-react-dir={reactDir}
            data-score-order={scorePosition ? scorePosition.order + 1 : undefined}
            style={cardStyle}
            key={card.id}
          >
            <ColorCard
              card={{ ...card, value: card.rank }}
              chipValue={rankChipValue(card.rank)}
              scoring={isScoringCard}
              resolving={isSource}
              displayOnly
            />
            {isSource && (
              <span
                className={`dm-card-hit-ring is-${feedback?.tone ?? "chips"}`}
                key={`ring-${scoreEvent?.id ?? card.id}`}
                aria-hidden="true"
              />
            )}
            {activePopupEvent && activePopupFeedback && (
              <output
                className={`deck-card-score-popup deck-card-score-popup-${activePopupFeedback.kind} score-pop-${activePopupFeedback.tone}${isSource ? " is-fresh" : " is-trailing"}`}
                data-feedback-kind={activePopupFeedback.kind}
                data-score-tone={activePopupFeedback.tone}
                key={activePopupEvent.id}
              >
                <b>{activePopupFeedback.value}</b>
                <small>{activePopupFeedback.unit}</small>
              </output>
            )}
          </div>
        );
      })}
    </div>
  );
}
