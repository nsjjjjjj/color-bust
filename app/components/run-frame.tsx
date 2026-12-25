"use client";

import { useEffect, useId, useMemo, useState, type ReactNode } from "react";

import { SKIP_TAG_CATALOG } from "../../lib/game/constants";
import type { ScoreEvent } from "../../lib/game/score-events";
import type {
  CardColor,
  CatalystId,
  GameCard,
  RunState,
  ScoreBreakdown,
  SkipTagId,
} from "../../lib/game/types";
import {
  GameLeftRail,
  type RunFramePhase,
  type ScoreCelebrationTier,
} from "./game-side-panels";
import { ModifierRail } from "./modifier-rail";
import { PileInspector } from "./pile-inspector";
import { SkipTagArt } from "./route-art";

export interface RunFrameProps {
  readonly run: RunState;
  readonly phase: RunFramePhase;
  readonly notice: string;
  readonly selectedCount: number;
  readonly breakdown: ScoreBreakdown | null;
  readonly scoreEvent: ScoreEvent | null;
  readonly scoreTier: ScoreCelebrationTier;
  readonly displayRoundScore: number;
  readonly transferRemainingScore?: number;
  readonly isResolving: boolean;
  readonly isTransferring: boolean;
  readonly isDiscarding: boolean;
  readonly scorePhase: "idle" | "selecting" | "moving" | "scoring" | "transferring" | "discarding" | "direct-discard";
  readonly previewHandName: string | null;
  readonly showingLastHand: boolean;
  /** What the counter shows: a discard won by a reaction counts once its hand is over. */
  readonly discardsLeft: number;
  readonly inputLocked: boolean;
  readonly cueCatalyst: boolean;
  readonly drawPile: readonly GameCard[];
  readonly deckReferenceCards: readonly GameCard[];
  /** Set while a colour core may still be tuned this round. */
  readonly onCoreColor?: (color: CardColor) => void;
  readonly onUseCatalyst: (id: CatalystId) => void;
  readonly onSellCore: (instanceId: string) => void;
  readonly onMoveCore: (instanceId: string, step: -1 | 1) => void;
  readonly onSellCatalyst: (id: CatalystId) => void;
  readonly onOpenGuide: () => void;
  readonly onOpenDeck: () => void;
  readonly onOpenSettings: () => void;
  /** Every step of the wallet spinning up; `progress` runs to 1. */
  readonly onCoinTick?: (progress: number, last: boolean) => void;
  readonly renderStage: (args: {
    readonly phase: RunFramePhase;
    readonly transitioning: boolean;
    readonly overlayHost: HTMLDivElement | null;
  }) => ReactNode;
}

function isReducedMotion(): boolean {
  if (typeof window === "undefined") return false;
  return (
    Boolean(document.querySelector(".app-shell.reduced-motion"))
    || window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

function isFineHoverPointer(): boolean {
  return (
    typeof window !== "undefined"
    && window.matchMedia("(hover: hover) and (pointer: fine)").matches
    && !document.documentElement.classList.contains("is-forced-landscape")
  );
}

function HeldSkipTags({ tags }: { readonly tags: readonly SkipTagId[] }) {
  const reactId = useId();
  const [openKey, setOpenKey] = useState<string | null>(null);

  useEffect(() => {
    if (!openKey) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as HTMLElement | null;
      if (!target?.closest(".rf-tags-col")) {
        setOpenKey(null);
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [openKey]);

  if (tags.length === 0) return null;

  return (
    <section className="rf-tags-col" aria-label="보유 태그">
      <ul className="rf-tags-list">
        {tags.map((tagId, idx) => {
          const key = `${tagId}-${idx}`;
          const def = SKIP_TAG_CATALOG[tagId];
          const isOpen = openKey === key;
          const tipId = `${reactId}-tag-${idx}`;
          return (
            <li
              key={key}
              className={`rf-tag-item${isOpen ? " is-open" : ""}`}
              onMouseEnter={() => isFineHoverPointer() && setOpenKey(key)}
              onMouseLeave={() => isFineHoverPointer() && setOpenKey((curr) => (curr === key ? null : curr))}
            >
              <button
                type="button"
                className="rf-tag-btn"
                aria-label={`${def.name} (${def.timing}) — ${def.description}`}
                aria-describedby={tipId}
                aria-expanded={isOpen}
                onKeyDown={(event) => {
                  if (event.key === "Escape") setOpenKey(null);
                }}
                onClick={() => (isFineHoverPointer() ? setOpenKey(key) : setOpenKey((curr) => (curr === key ? null : key)))}
              >
                <SkipTagArt tagId={tagId} className="rf-tag-icon" />
              </button>
              <div className="rf-tag-popover" id={tipId} role="tooltip" hidden={!isOpen}>
                <div className="rf-tag-popover__head">
                  <strong>{def.name}</strong>
                  <em>{def.timing}</em>
                </div>
                <p>{def.description}</p>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

const LEAVE_MS = 200;
const ENTER_MS = 360;

export function RunFrame({
  run,
  phase,
  notice,
  selectedCount,
  breakdown,
  scoreEvent,
  scoreTier,
  displayRoundScore,
  transferRemainingScore,
  isResolving,
  isTransferring,
  isDiscarding,
  scorePhase,
  previewHandName,
  showingLastHand,
  discardsLeft,
  inputLocked,
  cueCatalyst,
  drawPile,
  deckReferenceCards,
  onCoreColor,
  onUseCatalyst,
  onSellCore,
  onMoveCore,
  onSellCatalyst,
  onOpenGuide,
  onOpenDeck,
  onOpenSettings,
  onCoinTick,
  renderStage,
}: RunFrameProps) {
  const [stageState, setStageState] = useState<{
    readonly displayedPhase: RunFramePhase;
    readonly targetPhase: RunFramePhase;
    readonly anim: "idle" | "leaving" | "entering";
  }>({
    displayedPhase: phase,
    targetPhase: phase,
    anim: "idle",
  });
  const [overlayHost, setOverlayHost] = useState<HTMLDivElement | null>(null);

  if (phase !== stageState.targetPhase) {
    const reduced = isReducedMotion();
    setStageState({
      displayedPhase: reduced ? phase : stageState.displayedPhase,
      targetPhase: phase,
      anim: reduced ? "idle" : "leaving",
    });
  }

  const { displayedPhase, anim: stageAnim, targetPhase } = stageState;

  useEffect(() => {
    if (stageAnim === "leaving") {
      const timer = window.setTimeout(() => {
        setStageState((curr) => ({
          displayedPhase: curr.targetPhase,
          targetPhase: curr.targetPhase,
          anim: "entering",
        }));
      }, LEAVE_MS);
      return () => window.clearTimeout(timer);
    }
    if (stageAnim === "entering") {
      const timer = window.setTimeout(() => {
        setStageState((curr) => (curr.anim === "entering" ? { ...curr, anim: "idle" } : curr));
      }, ENTER_MS);
      return () => window.clearTimeout(timer);
    }
    return undefined;
  }, [stageAnim, targetPhase]);

  const isPlaying = phase === "playing";
  const fullDeck = useMemo(
    () => run.deck ?? deckReferenceCards,
    [run.deck, deckReferenceCards],
  );
  const visiblePileCards = isPlaying ? drawPile : fullDeck;
  const visiblePileRef = isPlaying ? deckReferenceCards : fullDeck;
  const heldTags = run.tags ?? [];

  const headerStatus = notice
    || (isPlaying && selectedCount > 0 ? `${selectedCount}/5 카드 선택됨` : "");

  return (
    <main
      className={`game-view play-screen deck-game-view rf-run-frame${isResolving ? " is-resolving-score" : ""}${isDiscarding ? " is-discarding-hand" : ""}`}
      data-frame-phase={phase}
      data-displayed-phase={displayedPhase}
      data-stage-anim={stageAnim}
      data-score-phase={isPlaying ? scorePhase : "idle"}
      data-score-tier={isPlaying ? scoreTier : "normal"}
      data-last-hand={(isPlaying && !isResolving && run.handsLeft === 1) || undefined}
      aria-busy={isPlaying ? inputLocked : stageAnim === "leaving"}
    >
      <div className="rotate-hint" role="note">
        <span aria-hidden="true">↻</span> 가로 화면에서 카드 테이블을 더 넓게 볼 수 있어요.
      </div>
      <div
        className="mobile-game-shell deck-game-shell"
        data-lesson={run.guided && run.ante === 1 ? run.roundNumber : undefined}
      >
        <GameLeftRail
          run={run}
          phase={phase}
          breakdown={isPlaying ? breakdown : null}
          scoreEvent={isPlaying ? scoreEvent : null}
          scoreTier={isPlaying ? scoreTier : "normal"}
          displayRoundScore={isPlaying ? displayRoundScore : 0}
          transferRemainingScore={isPlaying ? transferRemainingScore : undefined}
          isResolving={isPlaying && isResolving}
          isTransferring={isPlaying && isTransferring}
          scorePhase={isPlaying ? scorePhase : "idle"}
          previewHandName={isPlaying ? previewHandName : null}
          showingLastHand={isPlaying && showingLastHand}
          discardsLeft={discardsLeft}
          overlayHost={overlayHost}
          onOpenHandGuide={onOpenGuide}
          onOpenDeckInspector={onOpenDeck}
          onOpenSettings={onOpenSettings}
          onCoinTick={onCoinTick}
        />

        <section
          className={`felt-table play-felt deck-play-table rf-play-table${isPlaying && scoreTier !== "normal" ? ` is-tier-${scoreTier}` : ""}`}
          data-score-tier={isPlaying ? scoreTier : "normal"}
          data-frame-phase={phase}
          aria-label={
            phase === "select"
              ? "라운드 선택"
              : phase === "reward"
                ? "라운드 보상 정산"
                : phase === "shop"
                  ? "연료 보급소"
                  : "카드 플레이 테이블"
          }
        >
          <header className="deck-stage-header">
            <div>
              <span>
                {phase === "select"
                  ? "경로 선택"
                  : phase === "reward"
                    ? "보상 정산"
                    : phase === "shop"
                      ? "연료 보급소"
                      : "플레이 공간"}
              </span>
              <strong>MELTDOWN</strong>
            </div>
            <p role="status" aria-live="polite">{headerStatus}</p>
          </header>

          <ModifierRail
            run={run}
            breakdown={isPlaying ? breakdown : null}
            scoreEvent={isPlaying ? scoreEvent : null}
            selectedCount={isPlaying ? selectedCount : 0}
            locked={isPlaying ? inputLocked : stageAnim === "leaving"}
            cueCatalyst={isPlaying && cueCatalyst}
            canUseCatalysts={isPlaying}
            onUseCatalyst={onUseCatalyst}
            onCoreColor={isPlaying ? onCoreColor : undefined}
            onSellCore={onSellCore}
            onMoveCore={onMoveCore}
            onSellCatalyst={onSellCatalyst}
            className="deck-modifier-rail"
          />

          <div className="rf-middle" data-displayed-phase={displayedPhase}>
            <div
              className={`rf-stage-panel is-phase-${displayedPhase}${stageAnim !== "idle" ? ` is-${stageAnim}` : ""}`}
              data-stage-anim={stageAnim}
              key={displayedPhase}
            >
              {renderStage({
                phase: displayedPhase,
                transitioning: stageAnim === "leaving",
                overlayHost,
              })}
            </div>
          </div>

          <aside className="deck-pile-dock" aria-label="덱">
            <HeldSkipTags tags={heldTags} />
            <PileInspector
              cards={visiblePileCards}
              referenceCards={visiblePileRef}
              totalCards={visiblePileRef.length}
              onOpenDetails={onOpenDeck}
              disabled={isPlaying && inputLocked}
            />
          </aside>
        </section>
      </div>

      <div className="rf-overlay-host" ref={setOverlayHost} />
    </main>
  );
}
