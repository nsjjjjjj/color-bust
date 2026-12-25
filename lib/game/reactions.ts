import type { Luck } from "./luck";
import type { MuteTest } from "./bosses";
import { TRIGGER_FACTOR, reburn } from "./coatings";
import type { Aftermath, AppliedEffect, CardColor, GameCard, ReactionId, Residue } from "./types";

export type { ReactionId } from "./types";

/** POWER per stage that every later hand of the round gains from one toxic blast. */
export const POISON_PER_STAGE = 4;
const BOLT_LINKS = 2;

export interface ReactionDefinition {
  readonly id: ReactionId;
  readonly name: string;
  readonly colors: readonly [CardColor, CardColor];
  /** POWER per stage, so a reaction keeps its weight as targets grow. */
  readonly powerPerStage: number;
  /** Share added to the MELT multiplier; 0.06 means ×1.06. */
  readonly boost: number;
  /** What only this reaction does, in full and as a few words for the table. */
  readonly trait: string;
  readonly traitShort: string;
}

/**
 * One reaction per pair of suits. Their score is worth about the same; the
 * trait is what makes one of them the right call for a given table.
 */
export const REACTIONS: readonly ReactionDefinition[] = [
  { id: "overcharge", name: "과부하", colors: ["red", "yellow"], powerPerStage: 0, boost: 0.06, trait: "뒤 카드가 한 번 더 연소 (숫자·강화·코팅)", traitShort: "한 번 더 연소" },
  { id: "toxic-blast", name: "맹독 폭발", colors: ["red", "green"], powerPerStage: 3, boost: 0, trait: "독이 쌓여 이번 라운드의 다음 점화마다 연료 추가", traitShort: "독 쌓기" },
  { id: "steam-burst", name: "증기 폭풍", colors: ["red", "blue"], powerPerStage: 2, boost: 0.03, trait: "점화 후 카드를 1장 더 뽑음", traitShort: "카드 +1" },
  { id: "chain-bolt", name: "연쇄 번개", colors: ["yellow", "blue"], powerPerStage: 0, boost: 0.06, trait: `연쇄를 ${BOLT_LINKS}번으로 계산`, traitShort: `연쇄 +${BOLT_LINKS}` },
  { id: "acid-current", name: "산성 전류", colors: ["yellow", "green"], powerPerStage: 3, boost: 0, trait: "배출 1회 회복 (라운드마다 1번)", traitShort: "배출 +1" },
  { id: "crystallize", name: "맹독 결정", colors: ["green", "blue"], powerPerStage: 2, boost: 0.03, trait: "뒤 카드의 원소가 그 자리에 굳어 라운드 끝까지 남음", traitShort: "원소 굳히기" },
];

export function reactionBetween(left: CardColor, right: CardColor): ReactionDefinition | null {
  return REACTIONS.find(({ colors: [a, b] }) => (a === left && b === right) || (a === right && b === left)) ?? null;
}

/** Chains this long earn a bonus on top of their reactions. */
export const CHAIN_BONUS: readonly { readonly length: number; readonly factor: number }[] = [
  { length: 7, factor: 1.35 },
  { length: 5, factor: 1.2 },
  { length: 3, factor: 1.1 },
];
/** Only a chain that earns the highest bonus ends in an explosion; roughly one hand in six gets there. */
export const BLAST_CHAIN = CHAIN_BONUS[0].length;
const RESIDUE_SLOTS = 2;

export interface TriggeredReaction {
  readonly reaction: ReactionDefinition;
  /** The card that completes the reaction. */
  readonly cardId: string;
  /** The neighbour it met, or null when it landed on a residue. */
  readonly partnerId: string | null;
  /** The table slot of a residue that reacted. */
  readonly slot?: number;
  /** A conductive card took part, so the chain grows by one more link. */
  readonly conducted?: boolean;
}

export interface ReactionInput {
  /** Every submitted card in play order. */
  readonly playedCards: readonly GameCard[];
  /** The table slot of each played card; without it they lie from the first slot on. */
  readonly slots?: readonly number[];
  readonly scoringIds: ReadonlySet<string>;
  readonly residues?: readonly Residue[];
  readonly isMuted?: MuteTest;
}

const conducts = (...cards: readonly GameCard[]) => (cards.some(({ coating }) => coating === "conductive") ? { conducted: true } : {});

/**
 * Resolves the scoring cards left to right; a card that scores nothing never reacts. A card first meets the residue in its slot,
 * then the previous reacting card. Neighbour reactions fire once per kind, and
 * a muted card neither reacts nor bridges.
 */
export function reactionsFor({ playedCards, slots, scoringIds, residues = [], isMuted }: ReactionInput): readonly TriggeredReaction[] {
  const seen = new Set<ReactionId>();
  const triggered: TriggeredReaction[] = [];
  let previous: GameCard | null = null;
  playedCards.forEach((card, index) => {
    const slot = slots?.[index] ?? index;
    if (!scoringIds.has(card.id)) return;
    if (isMuted?.(card)) {
      previous = null;
      return;
    }
    const residue = residues.find((candidate) => candidate.slot === slot);
    const onResidue = residue ? reactionBetween(residue.color, card.color) : null;
    if (onResidue) triggered.push({ reaction: onResidue, cardId: card.id, partnerId: null, slot, ...conducts(card) });
    const withNeighbour = previous ? reactionBetween(previous.color, card.color) : null;
    if (withNeighbour && previous && !seen.has(withNeighbour.id)) {
      seen.add(withNeighbour.id);
      triggered.push({ reaction: withNeighbour, cardId: card.id, partnerId: previous.id, ...conducts(card, previous) });
    }
    previous = card;
  });
  return triggered;
}

/**
 * The table after a hand: hardened elements stay, a crystallized or settling
 * card hardens its own, and the last scoring cards leave theirs for one hand.
 */
export function residuesAfter(
  { playedCards, slots, scoringIds, residues = [], isMuted }: ReactionInput,
  triggered: readonly TriggeredReaction[] = [],
): readonly Residue[] {
  const crystallized = new Set(triggered.filter(({ reaction }) => reaction.id === "crystallize").map(({ cardId }) => cardId));
  const laid = playedCards.map((card, index) => ({ card, slot: slots?.[index] ?? index }));
  const burned = laid
    .filter(({ card }) => scoringIds.has(card.id) && !isMuted?.(card));
  const table = new Map<number, Residue>();
  for (const { card, slot } of burned.slice(-RESIDUE_SLOTS)) table.set(slot, { slot, color: card.color });
  for (const residue of residues) if (residue.settled) table.set(residue.slot, residue);
  laid.forEach(({ card, slot }) => {
    const settles = card.coating === "settling" && burned.some((item) => item.slot === slot);
    if (table.get(slot)?.settled) return;
    if (settles || crystallized.has(card.id)) table.set(slot, { slot, color: card.color, settled: true });
  });
  return [...table.values()].sort((a, b) => a.slot - b.slot);
}

export function chainFactor(length: number): number {
  return CHAIN_BONUS.find((bonus) => length >= bonus.length)?.factor ?? 1;
}

/** How this run's cores and catalysts bend the reactions of one hand. */
export interface ReactionTuning {
  /** Links a chain bolt counts for. */
  readonly boltLinks?: number;
  /** Links added before the first reaction. */
  readonly extraLinks?: number;
}

const linksOf = ({ reaction, conducted }: TriggeredReaction, { boltLinks = BOLT_LINKS }: ReactionTuning) =>
  (reaction.id === "chain-bolt" ? boltLinks : 1) + Number(conducted ?? false);

export function chainLength(triggered: readonly TriggeredReaction[], tuning: ReactionTuning = {}): number {
  return triggered.reduce((links, item) => links + linksOf(item, tuning), tuning.extraLinks ?? 0);
}

/** `power` is the deck's reaction strength. */
export function reactionEffectText(reaction: ReactionDefinition, stage: number, power = 1): string {
  return [
    reaction.powerPerStage ? `연료 +${reaction.powerPerStage * stage * power}` : "",
    reaction.boost ? `온도 ×${Number((1 + reaction.boost * power).toFixed(2))}` : "",
  ].filter(Boolean).join(" · ");
}

export function reactionEffects(
  triggered: readonly TriggeredReaction[],
  cards: readonly GameCard[],
  stage: number,
  deckPower = 1,
  tuning: ReactionTuning = {},
  luck?: Luck,
): readonly AppliedEffect[] {
  let chain = tuning.extraLinks ?? 0;
  const cardOf = (id: string | null) => cards.find((card) => card.id === id);
  const burns = new Map<string, number>();
  const effects: AppliedEffect[] = triggered.map((item) => {
    const { reaction, cardId, partnerId, slot } = item;
    const card = cardOf(cardId);
    const triggers = card?.coating === "trigger" || cardOf(partnerId)?.coating === "trigger";
    const power = deckPower * (triggers ? TRIGGER_FACTOR : 1);
    let again: ReturnType<typeof reburn> = {};
    if (reaction.id === "overcharge" && card) {
      const burned = burns.get(card.id) ?? 1;
      again = reburn(card, burned, luck);
      burns.set(card.id, burned + 1);
    }
    const chips = reaction.powerPerStage * stage * power + (again.chips ?? 0);
    const boost = (1 + reaction.boost * power) * (again.xMultiplier ?? 1);
    chain += linksOf(item, tuning);
    return {
      sourceId: reaction.id,
      sourceName: reaction.name,
      description: `${slot === undefined ? "원소 반응" : "잔류 반응"} · ${reactionEffectText(reaction, stage, power)} · ${reaction.traitShort}`,
      ...(chips ? { chips } : {}),
      ...(again.multiplier ? { multiplier: again.multiplier } : {}),
      ...(boost === 1 ? {} : { xMultiplier: boost }),
      ...(again.coins ? { coins: again.coins } : {}),
      sourceCardId: cardId,
      ...(partnerId ? { partnerCardId: partnerId } : {}),
      ...(slot === undefined ? {} : { residueSlot: slot }),
      chain,
      sourceKind: "reaction",
    };
  });
  const factor = chainFactor(chain);
  if (factor > 1) {
    effects.push({
      sourceId: "chain-burst",
      sourceName: `${chain}연쇄 폭주`,
      description: `연쇄 보너스 · 온도 ×${factor}`,
      xMultiplier: factor,
      chain,
      sourceKind: "reaction",
    });
  }
  return effects;
}

/** What the traits leave for the rest of the round. */
export function aftermathOf(
  triggered: readonly TriggeredReaction[],
  after: readonly Residue[],
  before: readonly Residue[],
  { stage, power, acidSpent, freeAcid, poisonFactor, extraDraws, drawRoom }: {
    readonly stage: number;
    readonly power: number;
    readonly acidSpent: boolean;
    /** The acid snail lifts the once-a-round limit. */
    readonly freeAcid: boolean;
    readonly poisonFactor: number;
    /** Added to each steam burst. */
    readonly extraDraws: number;
    /** Cards the hand can still take after its usual refill. */
    readonly drawRoom: number;
  },
): Aftermath {
  const count = (id: ReactionId) => triggered.filter(({ reaction }) => reaction.id === id).length;
  const acid = count("acid-current");
  return {
    draws: Math.min(count("steam-burst") * (1 + extraDraws), drawRoom),
    discards: freeAcid ? acid : Math.min(acid, acidSpent ? 0 : 1),
    poison: count("toxic-blast") * POISON_PER_STAGE * stage * power * poisonFactor,
    settled: after
      .filter(({ slot, settled }) => settled && !before.some((residue) => residue.slot === slot && residue.settled))
      .map(({ slot }) => slot),
  };
}

/** Most crystals one cleared round can spill. */
export const OVERFLOW_CAP = 1;

/**
 * Cards still in hand collide in pairs when the target is beaten by far: every
 * half target scored beyond the goal crystallizes one pair into a coin.
 */
export function overflowPairs(
  cardsLeft: readonly GameCard[],
  score: number,
  target: number,
): readonly (readonly [string, string])[] {
  const allowed = Math.min(OVERFLOW_CAP, Math.floor((score - target) / (target / 2)));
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
 * Longest chain any play without empty places could reach, kickers included:
 * they score nothing but can push a card onto a residue. The table announces a
 * rare high chain after a draw without saying which cards make it.
 */
export function bestChainLength(
  hand: readonly GameCard[],
  scoringIdsOf: (cards: readonly GameCard[]) => ReadonlySet<string>,
  residues: readonly Residue[] = [],
  isMuted?: MuteTest,
  tuning: ReactionTuning = {},
): number {
  let best = 0;
  const seen = new Set<string>();
  /** Only what a reaction can see: a kicker, a muted card, or the colour and whether it conducts. */
  const kindIn = (scoringIds: ReadonlySet<string>) => (card: GameCard) =>
    !scoringIds.has(card.id) ? "kicker" : isMuted?.(card) ? "muted" : `${card.color}${card.coating === "conductive" ? "+" : ""}`;
  const arrange = (order: readonly GameCard[], left: readonly GameCard[], scoringIds: ReadonlySet<string>): void => {
    if (left.length === 0) {
      best = Math.max(best, chainLength(reactionsFor({ playedCards: order, scoringIds, residues, isMuted }), tuning));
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
