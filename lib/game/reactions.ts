import type { MuteTest } from "./bosses";
import type { AppliedEffect, CardColor, GameCard, Residue } from "./types";

export type ReactionId = "toxic-blast" | "overcharge" | "steam-burst" | "chain-bolt" | "acid-current" | "crystallize";

export interface ReactionDefinition {
  readonly id: ReactionId;
  readonly name: string;
  readonly colors: readonly [CardColor, CardColor];
  /** POWER per stage, so a reaction keeps its weight as targets grow. */
  readonly powerPerStage: number;
  /** Share added to the MELT multiplier; 0.06 means ×1.06. */
  readonly boost: number;
}

/**
 * One reaction per pair of suits. POWER, MELT, and mixed reactions are worth
 * about the same, so the choice is which ones an arrangement can reach.
 */
export const REACTIONS: readonly ReactionDefinition[] = [
  { id: "toxic-blast", name: "맹독 폭발", colors: ["red", "green"], powerPerStage: 3, boost: 0 },
  { id: "acid-current", name: "산성 전류", colors: ["yellow", "green"], powerPerStage: 3, boost: 0 },
  { id: "overcharge", name: "과부하", colors: ["red", "yellow"], powerPerStage: 0, boost: 0.06 },
  { id: "chain-bolt", name: "연쇄 번개", colors: ["yellow", "blue"], powerPerStage: 0, boost: 0.06 },
  { id: "steam-burst", name: "증기 폭풍", colors: ["red", "blue"], powerPerStage: 2, boost: 0.03 },
  { id: "crystallize", name: "맹독 결정", colors: ["green", "blue"], powerPerStage: 2, boost: 0.03 },
];

export function reactionBetween(left: CardColor, right: CardColor): ReactionDefinition | null {
  return REACTIONS.find(({ colors: [a, b] }) => (a === left && b === right) || (a === right && b === left)) ?? null;
}

/** Chains this long earn a bonus on top of their reactions. */
export const CHAIN_BONUS: readonly { readonly length: number; readonly factor: number }[] = [
  { length: 5, factor: 1.2 },
  { length: 3, factor: 1.1 },
];
const RESIDUE_SLOTS = 2;

export interface TriggeredReaction {
  readonly reaction: ReactionDefinition;
  /** The card that completes the reaction. */
  readonly cardId: string;
  /** The neighbour it met, or null when it landed on a residue. */
  readonly partnerId: string | null;
  /** The table slot of a residue that reacted. */
  readonly slot?: number;
}

export interface ReactionInput {
  /** Every submitted card in play order; a card's index is its table slot. */
  readonly playedCards: readonly GameCard[];
  readonly scoringIds: ReadonlySet<string>;
  readonly residues?: readonly Residue[];
  readonly isMuted?: MuteTest;
}

/**
 * Resolves cards left to right. A card first meets the residue in its slot,
 * then the previous scoring card. Neighbour reactions fire once per kind, and
 * a muted card neither reacts nor bridges.
 */
export function reactionsFor({ playedCards, scoringIds, residues = [], isMuted }: ReactionInput): readonly TriggeredReaction[] {
  const seen = new Set<ReactionId>();
  const triggered: TriggeredReaction[] = [];
  let previous: GameCard | null = null;
  playedCards.forEach((card, slot) => {
    if (!scoringIds.has(card.id)) return;
    if (isMuted?.(card)) {
      previous = null;
      return;
    }
    const residue = residues.find((candidate) => candidate.slot === slot);
    const onResidue = residue ? reactionBetween(residue.color, card.color) : null;
    if (onResidue) triggered.push({ reaction: onResidue, cardId: card.id, partnerId: null, slot });
    const withNeighbour = previous ? reactionBetween(previous.color, card.color) : null;
    if (withNeighbour && previous && !seen.has(withNeighbour.id)) {
      seen.add(withNeighbour.id);
      triggered.push({ reaction: withNeighbour, cardId: card.id, partnerId: previous.id });
    }
    previous = card;
  });
  return triggered;
}

/** The last scoring cards leave their element in the slots they occupied. */
export function residuesAfter({ playedCards, scoringIds, isMuted }: Omit<ReactionInput, "residues">): readonly Residue[] {
  return playedCards
    .map((card, slot) => ({ card, slot }))
    .filter(({ card }) => scoringIds.has(card.id) && !isMuted?.(card))
    .slice(-RESIDUE_SLOTS)
    .map(({ card, slot }) => ({ slot, color: card.color }));
}

export function chainFactor(length: number): number {
  return CHAIN_BONUS.find((bonus) => length >= bonus.length)?.factor ?? 1;
}

/** `power` is the deck's reaction strength. */
export function reactionEffectText(reaction: ReactionDefinition, stage: number, power = 1): string {
  return [
    reaction.powerPerStage ? `+${reaction.powerPerStage * stage * power} POWER` : "",
    reaction.boost ? `MELT ×${1 + reaction.boost * power}` : "",
  ].filter(Boolean).join(" · ");
}

export function reactionEffects(triggered: readonly TriggeredReaction[], stage: number, power = 1): readonly AppliedEffect[] {
  const effects: AppliedEffect[] = triggered.map(({ reaction, cardId, partnerId, slot }, index) => ({
    sourceId: reaction.id,
    sourceName: reaction.name,
    description: `${slot === undefined ? "원소 반응" : "잔류 반응"} · ${reactionEffectText(reaction, stage, power)}`,
    ...(reaction.powerPerStage ? { chips: reaction.powerPerStage * stage * power } : {}),
    ...(reaction.boost ? { xMultiplier: 1 + reaction.boost * power } : {}),
    sourceCardId: cardId,
    ...(partnerId ? { partnerCardId: partnerId } : {}),
    ...(slot === undefined ? {} : { residueSlot: slot }),
    chain: index + 1,
    sourceKind: "reaction",
  }));
  const factor = chainFactor(triggered.length);
  if (factor > 1) {
    effects.push({
      sourceId: "chain-burst",
      sourceName: `${triggered.length}연쇄 폭주`,
      description: `연쇄 보너스 · MELT ×${factor}`,
      xMultiplier: factor,
      chain: triggered.length,
      sourceKind: "reaction",
    });
  }
  return effects;
}

/** Most crystals one cleared round can spill. */
export const OVERFLOW_CAP = 3;

/**
 * Cards still in hand collide in pairs once the target is passed. Every half
 * target scored beyond the goal lets one more pair crystallize into a coin.
 */
export function overflowPairs(
  cardsLeft: readonly GameCard[],
  score: number,
  target: number,
): readonly (readonly [string, string])[] {
  const allowed = Math.min(OVERFLOW_CAP, 1 + Math.floor((score - target) / (target / 2)));
  const byColor = new Map<CardColor, GameCard[]>();
  for (const card of cardsLeft) byColor.set(card.color, [...(byColor.get(card.color) ?? []), card]);
  const pairs: (readonly [string, string])[] = [];
  // Taking from the two largest elements never strands a pair, whatever order the hand is in.
  while (pairs.length < allowed) {
    const [first, second] = [...byColor.values()].sort((a, b) => b.length - a.length);
    if (!first?.length || !second?.length) break;
    pairs.push([first.shift()!.id, second.shift()!.id]);
  }
  return pairs;
}

/**
 * Longest chain any legal play from this hand could reach, kickers included:
 * they score nothing but can push a card onto a residue. The table announces a
 * rare high chain after a draw without saying which cards make it.
 */
export function bestChainLength(
  hand: readonly GameCard[],
  scoringIdsOf: (cards: readonly GameCard[]) => ReadonlySet<string>,
  residues: readonly Residue[] = [],
  isMuted?: MuteTest,
): number {
  let best = 0;
  const seen = new Set<string>();
  /** Only what a reaction can see: the scoring colours, muted cards, or a kicker. */
  const kindIn = (scoringIds: ReadonlySet<string>) => (card: GameCard) =>
    !scoringIds.has(card.id) ? "kicker" : isMuted?.(card) ? "muted" : card.color;
  const arrange = (order: readonly GameCard[], left: readonly GameCard[], scoringIds: ReadonlySet<string>): void => {
    if (left.length === 0) {
      best = Math.max(best, reactionsFor({ playedCards: order, scoringIds, residues, isMuted }).length);
      return;
    }
    const kindOf = kindIn(scoringIds);
    left.forEach((card, index) => {
      if (left.findIndex((other) => kindOf(other) === kindOf(card)) !== index) return;
      arrange([...order, card], left.filter((other) => other !== card), scoringIds);
    });
  };
  const choose = (from: number, picked: readonly GameCard[]): void => {
    if (picked.length > 0) {
      const scoringIds = scoringIdsOf(picked);
      const makeup = picked.map(kindIn(scoringIds)).sort().join();
      if (!seen.has(makeup)) {
        seen.add(makeup);
        arrange([], picked, scoringIds);
      }
    }
    if (picked.length === 5) return;
    for (let i = from; i < hand.length; i += 1) choose(i + 1, [...picked, hand[i]]);
  };
  choose(0, []);
  return best;
}
