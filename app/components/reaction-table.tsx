"use client";

import { useLayoutEffect, useRef } from "react";
import type { ReactionPlan } from "../../lib/game/plan";
import { CHAIN_BONUS, REACTIONS } from "../../lib/game/reactions";
import type { AppliedEffect, CardColor, GameCard, RunState } from "../../lib/game/types";
import { boxOf, flipCard, flyIn, flyOut, offscreen, takePlace } from "../fx/flights";
import { useCardDrag } from "./card-drag";
import { ColorCard } from "./color-card";

export const DISCARD_STEP_MS = 45;
export const DISCARD_FLIGHT_MS = 300;

/** Read out only; on screen the shape says it. */
const RESIDUE_NAMES: Readonly<Record<CardColor, string>> = { red: "잔불", yellow: "전하", green: "독웅덩이", blue: "빙판" };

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

const reactionOf = ({ sourceId }: AppliedEffect) => REACTIONS.find(({ id }) => id === sourceId)!;
const heatText = (heat: number) => `×${Number(heat.toFixed(2))}`;

/** Fuel and heat in the colours the gauge on the left gives them. */
function Gains({ fuel = 0, heat = 1, words = false }: { readonly fuel?: number; readonly heat?: number; readonly words?: boolean }) {
  return (
    <>
      {fuel > 0 && <em className="is-fuel">{words && "연료 "}+{fuel}</em>}
      {heat > 1 && <em className="is-heat">{words && "온도 "}{heatText(heat)}</em>}
    </>
  );
}

/** A reaction that will fire, where its two sides touch. */
function ReactionTag({ effect }: { readonly effect: AppliedEffect }) {
  const reaction = reactionOf(effect);
  return (
    <span
      className={`rp-react${effect.residueSlot === undefined ? "" : " on-residue"}`}
      data-a={reaction.colors[0]}
      data-b={reaction.colors[1]}
      title={effect.description}
    >
      <b>{reaction.name}</b>
      <span><Gains fuel={effect.chips} heat={effect.xMultiplier} /></span>
    </span>
  );
}

/** On a hand card: what it sets off when it is laid on the next place. */
export function ReactionHint({ effects }: { readonly effects: readonly AppliedEffect[] }) {
  const reaction = reactionOf(effects.at(-1)!);
  return (
    <span className="rp-hint-tag" data-a={reaction.colors[0]} data-b={reaction.colors[1]}>
      <b>{effects.length > 1 ? `반응 ${effects.length}개` : reaction.name}</b>
    </span>
  );
}

/** All reactions of the cards on the table, added up. */
export function ReactionSum({ plan }: { readonly plan: ReactionPlan }) {
  if (!plan.reactions.length) return null;
  const next = CHAIN_BONUS.findLast(({ length }) => length > plan.chain);
  const traits = [...new Set(plan.reactions.map(reactionOf).filter(({ id }) => id !== "chain-bolt").map(({ traitShort }) => traitShort))];
  return (
    <p className="rp-sum">
      <b>{plan.chain}연쇄</b>
      <Gains fuel={plan.fuel} heat={plan.heat} words />
      {traits.map((trait) => <span key={trait}>{trait}</span>)}
      {next && <small>{next.length}연쇄부터 {heatText(next.factor)}</small>}
    </p>
  );
}

export interface ReactionTableProps {
  readonly run: RunState;
  /** What the cards laid so far will set off. */
  readonly plan: ReactionPlan;
  /** The card on each place, or null while it is empty. */
  readonly picked: readonly (GameCard | null)[];
  readonly locked: boolean;
  readonly isMuted?: (card: GameCard) => boolean;
  readonly discardingIds?: readonly string[];
  readonly onPlace: (id: string, slot: number) => void;
  /** Back to the hand; `instead` is the hand card that takes the place over. */
  readonly onReturn: (id: string, instead?: string | null) => void;
  /** One short line that a first run shows. */
  readonly hint?: string;
  /** Places that just hardened after the previous hand. */
  readonly justSettledSlots?: readonly number[];
}

const NONE: readonly string[] = [];

/** Picked cards slide in from the hand or their old place, turn over when recoloured, and leave when discarded. */
function usePickMotion(picked: readonly (GameCard | null)[], discardingIds: readonly string[]) {
  const listRef = useRef<HTMLUListElement | null>(null);
  const shownRef = useRef<ReadonlyMap<string, GameCard>>(new Map());
  useLayoutEffect(() => {
    const before = shownRef.current;
    shownRef.current = new Map(picked.flatMap((card) => (card ? [[card.id, card]] : [])));
    for (const element of listRef.current?.querySelectorAll<HTMLElement>("[data-pick-id]") ?? []) {
      const id = element.dataset.pickId!;
      const old = before.get(id);
      const now = shownRef.current.get(id);
      const origin = takePlace(id);
      if (origin) {
        for (const animation of element.getAnimations()) if (animation.id === "card-home") animation.cancel();
        flyIn(element, origin, { duration: 190, arc: old ? 0 : 14 });
      } else if (old && now && (old.color !== now.color || old.coating !== now.coating)) flipCard(element);
    }
  }, [picked]);
  useLayoutEffect(() => {
    [...(listRef.current?.querySelectorAll<HTMLElement>("[data-pick-id]") ?? [])]
      .filter((element) => discardingIds.includes(element.dataset.pickId!))
      .forEach((element, step) => {
        const from = boxOf(element);
        flyOut(element, { ...offscreen(from), y: from.y - 90 + step * 26 }, { delay: step * DISCARD_STEP_MS, duration: DISCARD_FLIGHT_MS, spin: 150 + step * 24, arc: 70, scale: 0.8 });
      });
  }, [discardingIds]);
  return listRef;
}

/** The waiting table: five numbered places for the cards of the next hand, and what the last hand left on them. */
export function ReactionTable({ run, plan, picked, locked, isMuted, discardingIds = NONE, onPlace, onReturn, hint, justSettledSlots }: ReactionTableProps) {
  const residues = run.residues ?? [];
  const listRef = usePickMotion(picked, discardingIds);
  const drag = useCardDrag("pickId", locked, (id, target) => {
    if ("slot" in target) onPlace(id, target.slot);
    else onReturn(id, target.handCard);
  });
  const next = picked.indexOf(null);
  return (
    <div className="rp-table">
      <ul className="rp-slots" ref={listRef} aria-label="카드를 놓는 칸" {...drag}>
        {picked.map((card, slot) => {
          const residue = residues.find((item) => item.slot === slot);
          return (
            <li
              className={`rp-slot${card ? " has-card" : ""}${slot === next ? " is-next" : ""}${residue ? ` is-${residue.color}` : ""}${residue?.settled ? " is-settled" : ""}${residue && justSettledSlots?.includes(slot) ? " is-just-settled" : ""}`}
              data-slot={slot}
              key={slot}
              title={residue && !card ? `${slot + 1}번 칸에 놓는 카드와 반응${residue.settled ? " · 라운드 끝까지 유지" : ""}` : undefined}
            >
              {residue && !card && <ResiduePixelVisual color={residue.color} />}
              {card && (
                <div className="rp-pick" data-pick-id={card.id} key={card.id}>
                  <ColorCard card={{ ...card, value: card.rank }} muted={isMuted?.(card)} disabled={locked} onClick={() => onReturn(card.id)} />
                </div>
              )}
              {card && !locked && plan.reactions
                .filter(({ sourceCardId }) => sourceCardId === card.id)
                .map((effect) => <ReactionTag effect={effect} key={`${effect.sourceId}${effect.residueSlot ?? ""}`} />)}
              <span className="rp-slot-tab">
                <b>{slot + 1}</b>
                {/* Under a card only the sign on the tab still shows what lies there. */}
                {residue && (card || residue.settled) && <span>{residue.settled && <SettledCrystalIcon />}{card && <ResiduePixelVisual color={residue.color} />}</span>}
                {residue && <span className="dm-sr-only">{RESIDUE_NAMES[residue.color]}</span>}
              </span>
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
