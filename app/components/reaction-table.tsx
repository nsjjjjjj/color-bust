"use client";

import { activeBoss, isMutedBy } from "../../lib/game/bosses";
import type { CardColor, GameCard, RunState } from "../../lib/game/types";
import { coatingSummary } from "./card-info";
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
  readonly selectedCards: readonly GameCard[];
  /** One short line that a first run shows. */
  readonly hint?: string;
  /** Slots that just hardened after the previous hand. */
  readonly justSettledSlots?: readonly number[];
}

export function ReactionTable({
  run,
  selectedCards,
  hint,
  justSettledSlots,
}: ReactionTableProps) {
  const residues = run.residues ?? [];

  const nextFreeSlot = selectedCards.length < SLOT_COUNT ? selectedCards.length : -1;
  const boss = activeBoss(run);

  return (
    <div
      className="rp-table"
      data-selected-count={selectedCards.length}
      aria-label="원소 반응 슬롯"
    >
      <div className="rp-slots" role="list">
        {Array.from({ length: SLOT_COUNT }, (_, slotIndex) => {
          const residue = residues.find((item) => item.slot === slotIndex) ?? null;
          const card = selectedCards[slotIndex] ?? null;
          const isNext = slotIndex === nextFreeSlot;
          const isMuted = Boolean(card && isMutedBy(boss, card));
          const isSettled = Boolean(residue?.settled);
          const isJustSettled = Boolean(justSettledSlots?.includes(slotIndex));
          const cardCoating = card ? coatingSummary(card) : null;

          return (
            <div className="rp-slot-unit" role="listitem" key={slotIndex}>
              <div
                className={[
                  "rp-slot",
                  card ? `has-card is-${card.color}` : "is-empty",
                  residue ? `has-residue is-res-${residue.color}` : "",
                  isSettled ? "is-settled" : "",
                  isJustSettled ? "is-just-settled" : "",
                  isNext ? "is-next" : "",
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
                {card ? (
                  <div className="rp-slot-card">
                    <span className="rp-slot-card-head">
                      <SuitPixelIcon color={card.color} className="rp-slot-suit" />
                      <strong className="rp-slot-rank">{card.rank}</strong>
                    </span>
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
                  <span className={`rp-slot-residue-tag is-${residue.color}${isSettled ? " is-settled" : ""}`}>
                    {RESIDUE_INFO[residue.color].short}
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <p className={`rp-summary${hint ? "" : " is-idle"}`} aria-live="polite">
        {hint && <span className="rp-summary-hint">{hint}</span>}
      </p>
    </div>
  );
}
