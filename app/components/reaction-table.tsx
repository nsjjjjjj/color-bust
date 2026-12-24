"use client";

import { useMemo } from "react";

import { SUIT_INFO, bossDebuffForRun } from "../../lib/game/constants";
import { previewHand } from "../../lib/game/engine";
import { reactionBetween } from "../../lib/game/reactions";
import type { AppliedEffect, CardColor, GameCard, PlayHandOptions, RunState } from "../../lib/game/types";
import { SuitPixelIcon } from "./pixel-art";

const SLOT_COUNT = 5;

const RESIDUE_INFO: Readonly<Record<CardColor, { readonly name: string; readonly short: string }>> = {
  red: { name: "잔불", short: "잔불" },
  yellow: { name: "전하", short: "전하" },
  green: { name: "독웅덩이", short: "독웅덩이" },
  blue: { name: "빙판", short: "빙판" },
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

function formatMultiplier(value: number): string {
  return value.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
}

/**
 * Returns the IDs of unselected hand cards that would trigger a reaction with
 * the residue currently sitting in the next free table slot (index = selectedIds.length).
 */
export function reactiveCardIdsForNextSlot(
  run: RunState,
  hand: readonly GameCard[],
  selectedIds: readonly string[],
  disabled = false,
): ReadonlySet<string> {
  if (disabled || selectedIds.length >= SLOT_COUNT) return new Set<string>();
  const nextResidue = (run.residues ?? []).find((r) => r.slot === selectedIds.length);
  if (!nextResidue) return new Set<string>();
  const selected = selectedIds.flatMap((id) => hand.find((card) => card.id === id) ?? []);
  const ids = new Set<string>();
  for (const card of hand) {
    if (selected.includes(card) || !reactionBetween(nextResidue.color, card.color)) continue;
    // A card that would not score leaves the residue cold, so ask the real rules.
    const played = previewHand(run, [...selected, card].map(({ id }) => id));
    if (played.appliedReactions?.some((effect) => effect.sourceCardId === card.id && effect.residueSlot === nextResidue.slot)) {
      ids.add(card.id);
    }
  }
  return ids;
}

export interface ReactionTableProps {
  readonly run: RunState;
  readonly selectedIds: readonly string[];
  readonly selectedCards: readonly GameCard[];
  readonly previewOptions?: PlayHandOptions;
}

export function ReactionTable({
  run,
  selectedIds,
  selectedCards,
  previewOptions,
}: ReactionTableProps) {
  const residues = run.residues ?? [];

  const appliedReactions: readonly AppliedEffect[] = useMemo(() => {
    if (run.phase !== "playing" || selectedIds.length === 0) return [];
    try {
      return previewHand(run, selectedIds, previewOptions).appliedReactions ?? [];
    } catch {
      return [];
    }
  }, [run, selectedIds, previewOptions]);

  const { reactions, chainBurst } = useMemo(() => {
    const list: AppliedEffect[] = [];
    let burst: AppliedEffect | null = null;
    for (const effect of appliedReactions) {
      if (effect.sourceId === "chain-burst") {
        burst = effect;
      } else {
        list.push(effect);
      }
    }
    return { reactions: list, chainBurst: burst };
  }, [appliedReactions]);

  const residueReactionsBySlot = useMemo(() => {
    const map = new Map<number, AppliedEffect>();
    for (const effect of reactions) {
      if (effect.residueSlot !== undefined) {
        map.set(effect.residueSlot, effect);
      }
    }
    return map;
  }, [reactions]);

  const neighbourReactionsByTargetSlot = useMemo(() => {
    const map = new Map<number, AppliedEffect>();
    for (const effect of reactions) {
      if (effect.partnerCardId && effect.sourceCardId) {
        const slotIndex = selectedCards.findIndex((card) => card.id === effect.sourceCardId);
        if (slotIndex > 0) {
          map.set(slotIndex, effect);
        }
      }
    }
    return map;
  }, [reactions, selectedCards]);

  const nextFreeSlot = selectedCards.length < SLOT_COUNT ? selectedCards.length : -1;
  const mutedColor = bossDebuffForRun(run.ante, run.round, run.seed)?.mutedColor;

  return (
    <div
      className="rp-table"
      data-selected-count={selectedCards.length}
      data-chain-count={reactions.length}
      aria-label="원소 반응 슬롯"
    >
      <div className="rp-slots" role="list">
        {Array.from({ length: SLOT_COUNT }, (_, slotIndex) => {
          const residue = residues.find((item) => item.slot === slotIndex) ?? null;
          const card = selectedCards[slotIndex] ?? null;
          const residueReaction = residueReactionsBySlot.get(slotIndex) ?? null;
          const incomingReaction = slotIndex > 0
            ? neighbourReactionsByTargetSlot.get(slotIndex) ?? null
            : null;
          const isNext = slotIndex === nextFreeSlot;
          const isMuted = Boolean(card && mutedColor === card.color);

          return (
            <div className="rp-slot-unit" role="listitem" key={slotIndex}>
              {slotIndex > 0 && (
                <div
                  className={`rp-connector${incomingReaction ? " is-active" : ""}`}
                  aria-hidden={!incomingReaction}
                >
                  {incomingReaction ? (
                    <span className="rp-connector-pill" title={incomingReaction.description}>
                      <b>{incomingReaction.sourceName}</b>
                    </span>
                  ) : (
                    <span className="rp-connector-seam" />
                  )}
                </div>
              )}

              <div
                className={[
                  "rp-slot",
                  card ? `has-card is-${card.color}` : "is-empty",
                  residue ? `has-residue is-res-${residue.color}` : "",
                  isNext ? "is-next" : "",
                  residueReaction ? "is-residue-hit" : "",
                  isMuted ? "is-muted" : "",
                ].filter(Boolean).join(" ")}
                data-slot={slotIndex}
              >
                <span className="rp-slot-index" aria-hidden="true">{slotIndex + 1}</span>

                {card ? (
                  <div className="rp-slot-card">
                    <span className="rp-slot-card-head">
                      <SuitPixelIcon color={card.color} className="rp-slot-suit" />
                      <strong className="rp-slot-rank">{card.rank}</strong>
                    </span>
                    <small className="rp-slot-suit-name">{SUIT_INFO[card.color].name}</small>
                  </div>
                ) : residue ? (
                  <div className={`rp-slot-residue is-${residue.color}`}>
                    <ResiduePixelVisual color={residue.color} />
                    <span className="rp-slot-residue-name">{RESIDUE_INFO[residue.color].name}</span>
                  </div>
                ) : (
                  <span className="rp-slot-placeholder" aria-hidden="true">·</span>
                )}

                {residue && card && (
                  <span
                    className={`rp-slot-residue-tag is-${residue.color}${residueReaction ? " is-hit" : ""}`}
                    title={residueReaction ? residueReaction.description : `잔류 ${RESIDUE_INFO[residue.color].name}`}
                  >
                    {residueReaction ? `⚡${residueReaction.sourceName}` : RESIDUE_INFO[residue.color].short}
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <div className={`rp-summary${chainBurst ? " is-burst" : reactions.length > 0 ? " is-active" : ""}`} aria-live="polite">
        {reactions.length > 0 ? (
          <>
            <span className="rp-summary-chain">
              <b>{reactions.length}연쇄</b>
              <i aria-hidden="true">·</i>
              <span>{reactions.map((effect) => effect.sourceName).join(" → ")}</span>
            </span>
            {chainBurst && (
              <strong className="rp-summary-burst">
                {reactions.length}연쇄 폭주 ×{formatMultiplier(chainBurst.xMultiplier ?? 1.1)}
              </strong>
            )}
          </>
        ) : selectedCards.length > 0 ? (
          <span className="rp-summary-hint">
            예상 반응 없음 · 서로 다른 원소를 나란히 배치하면 반응 발동
          </span>
        ) : residues.length > 0 ? (
          <span className="rp-summary-hint">
            잔류 원소 {residues.length}칸 활성 · 해당 순번에 다른 원소 배치 시 반응
          </span>
        ) : (
          <span className="rp-summary-hint">
            선택 순서 1–5대로 계산 · 인접한 다른 원소끼리 원소 반응 발동
          </span>
        )}
      </div>
    </div>
  );
}
