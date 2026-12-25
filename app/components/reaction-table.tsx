"use client";

import { useMemo } from "react";

import { activeBoss, isMutedBy } from "../../lib/game/bosses";
import { SUIT_INFO } from "../../lib/game/constants";
import { previewHand } from "../../lib/game/engine";
import { reactionBetween } from "../../lib/game/reactions";
import type { AppliedEffect, CardColor, GameCard, RunState, ScoreBreakdown } from "../../lib/game/types";
import { coatingSummary } from "./card-info";
import { coatingArtPath, SuitPixelIcon } from "./pixel-art";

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
  /** One short line a first run shows while nothing reacts. */
  readonly hint?: string;
  /** Slots that just hardened after the previous hand. */
  readonly justSettledSlots?: readonly number[];
}

export function ReactionTable({
  run,
  selectedIds,
  selectedCards,
  hint,
  justSettledSlots,
}: ReactionTableProps) {
  const residues = run.residues ?? [];

  const preview: ScoreBreakdown | null = useMemo(() => {
    if (run.phase !== "playing" || selectedIds.length === 0) return null;
    try {
      return previewHand(run, selectedIds);
    } catch {
      return null;
    }
  }, [run, selectedIds]);

  const appliedReactions: readonly AppliedEffect[] = useMemo(
    () => preview?.appliedReactions ?? [],
    [preview],
  );

  const { reactions, chainBurst, chainCount } = useMemo(() => {
    const list: AppliedEffect[] = [];
    let burst: AppliedEffect | null = null;
    for (const effect of appliedReactions) {
      if (effect.sourceId === "chain-burst") {
        burst = effect;
      } else {
        list.push(effect);
      }
    }
    const lastChain = appliedReactions.length > 0
      ? (appliedReactions[appliedReactions.length - 1]?.chain ?? list.length)
      : 0;
    return { reactions: list, chainBurst: burst, chainCount: lastChain };
  }, [appliedReactions]);

  const aftermathChips = useMemo(() => {
    const after = preview?.aftermath;
    if (!after) return [];
    const chips: Array<{ readonly tone: "draw" | "discard" | "poison" | "settled"; readonly label: string }> = [];
    if (after.draws > 0) chips.push({ tone: "draw", label: `카드 +${after.draws}` });
    if (after.discards > 0) chips.push({ tone: "discard", label: `배출 +${after.discards}` });
    if (after.poison > 0) chips.push({ tone: "poison", label: `독 +${after.poison}` });
    if (after.settled.length > 0) chips.push({ tone: "settled", label: "원소 굳음" });
    return chips;
  }, [preview]);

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
  const boss = activeBoss(run);

  const hasSummary = chainCount > 0 || aftermathChips.length > 0;

  return (
    <div
      className="rp-table"
      data-selected-count={selectedCards.length}
      data-chain-count={chainCount}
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
          const isMuted = Boolean(card && isMutedBy(boss, card));
          const isSettled = Boolean(residue?.settled);
          const isJustSettled = Boolean(justSettledSlots?.includes(slotIndex));
          const cardCoating = card ? coatingSummary(card) : null;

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
                  isSettled ? "is-settled" : "",
                  isJustSettled ? "is-just-settled" : "",
                  isNext ? "is-next" : "",
                  residueReaction ? "is-residue-hit" : "",
                  isMuted ? "is-muted" : "",
                ].filter(Boolean).join(" ")}
                data-slot={slotIndex}
                title={cardCoating ?? (isSettled ? `굳은 ${RESIDUE_INFO[residue!.color].name} · 라운드 끝까지 유지` : undefined)}
              >
                <span className="rp-slot-index" aria-hidden="true">{slotIndex + 1}</span>
                {isSettled && (
                  <span
                    className="rp-slot-settled-mark"
                    title="굳은 원소 (라운드 끝까지 유지)"
                    aria-label="굳은 원소"
                  >
                    <SettledCrystalIcon />
                  </span>
                )}
                {card?.coating && (
                  <img
                    src={coatingArtPath(card.coating)}
                    alt=""
                    className="rp-slot-coating"
                    draggable={false}
                    aria-hidden="true"
                  />
                )}

                {card ? (
                  <div className="rp-slot-card">
                    <span className="rp-slot-card-head">
                      <SuitPixelIcon color={card.color} className="rp-slot-suit" />
                      <strong className="rp-slot-rank">{card.rank}</strong>
                    </span>
                    <small className="rp-slot-suit-name">{SUIT_INFO[card.color].name}</small>
                  </div>
                ) : residue ? (
                  <div className={`rp-slot-residue is-${residue.color}${isSettled ? " is-settled" : ""}`}>
                    <ResiduePixelVisual color={residue.color} />
                    <span className="rp-slot-residue-name">{RESIDUE_INFO[residue.color].name}</span>
                  </div>
                ) : (
                  <span className="rp-slot-placeholder" aria-hidden="true">·</span>
                )}

                {residue && card && (
                  <span
                    className={`rp-slot-residue-tag is-${residue.color}${residueReaction ? " is-hit" : ""}${isSettled ? " is-settled" : ""}`}
                    title={residueReaction ? residueReaction.description : `${isSettled ? "굳은 " : "잔류 "}${RESIDUE_INFO[residue.color].name}`}
                  >
                    {residueReaction ? `⚡${residueReaction.sourceName}` : RESIDUE_INFO[residue.color].short}
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <div className={`rp-summary${chainBurst ? " is-burst" : hasSummary ? " is-active" : hint ? "" : " is-idle"}`} aria-live="polite">
        {hasSummary ? (
          <>
            {chainCount > 0 && (
              <span className="rp-summary-chain">
                <b>{chainCount}연쇄</b>
                {reactions.length > 0 && (
                  <>
                    <i aria-hidden="true">·</i>
                    <span className="rp-summary-names">{reactions.map((effect) => effect.sourceName).join(" → ")}</span>
                  </>
                )}
              </span>
            )}
            {aftermathChips.length > 0 && (
              <span className="rp-summary-chips">
                {aftermathChips.map((chip) => (
                  <span className={`rp-aftermath-chip is-${chip.tone}`} key={chip.tone}>
                    {chip.label}
                  </span>
                ))}
              </span>
            )}
            {chainBurst && (
              <strong className="rp-summary-burst">
                {chainCount}연쇄 폭주 ×{formatMultiplier(chainBurst.xMultiplier ?? 1.1)}
              </strong>
            )}
          </>
        ) : hint ? <span className="rp-summary-hint">{hint}</span> : null}
      </div>
    </div>
  );
}
