"use client";

import type { CardColor, RunState } from "../../lib/game/types";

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
  /** One short line that a first run shows. */
  readonly hint?: string;
  /** Places that just hardened after the previous hand. */
  readonly justSettledSlots?: readonly number[];
}

/** The waiting table: empty but for the elements the last hand left, each where the card played in that turn will land. */
export function ReactionTable({ run, hint, justSettledSlots }: ReactionTableProps) {
  const residues = run.residues ?? [];
  return (
    <div className="rp-table">
      <ul className="rp-slots" aria-label="테이블에 남은 원소">
        {Array.from({ length: SLOT_COUNT }, (_, slot) => {
          const residue = residues.find((item) => item.slot === slot);
          if (!residue) return <li className="rp-slot" key={slot} aria-hidden="true" />;
          const { name } = RESIDUE_INFO[residue.color];
          return (
            <li
              className={`rp-slot is-${residue.color}${residue.settled ? " is-settled" : ""}${justSettledSlots?.includes(slot) ? " is-just-settled" : ""}`}
              key={slot}
              title={`${slot + 1}번째로 내는 카드와 반응${residue.settled ? " · 라운드 끝까지 유지" : ""}`}
            >
              <ResiduePixelVisual color={residue.color} />
              <span className="rp-slot-name">{residue.settled && <SettledCrystalIcon />}{name}</span>
              <small className="rp-slot-order">{slot + 1}번째</small>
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
