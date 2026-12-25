import { MAX_PLAY_CARDS } from "./constants";
import { calculateHandScore } from "./scoring";
import type { AppliedEffect, GameCard, JokerId, RunState, ScoreBreakdown } from "./types";

/** One entry per place on the table; null while it is empty. */
export type Table = readonly (GameCard | null)[];

const layOf = (table: Table) => ({
  cards: table.filter((card): card is GameCard => card !== null),
  slots: table.flatMap((card, slot) => (card ? [slot] : [])),
});

const outcomeOf = (state: RunState, table: Table): ScoreBreakdown | null => {
  const { cards, slots } = layOf(table);
  return cards.length ? calculateHandScore(state, cards, slots).breakdown : null;
};

export interface ReactionPlan {
  /** Every reaction the cards on the table will set off, in order. */
  readonly reactions: readonly AppliedEffect[];
  /** Links of the chain, and the heat it adds on its own. */
  readonly chain: number;
  readonly burst: AppliedEffect | null;
  /** All of them together. */
  readonly fuel: number;
  readonly heat: number;
}

const NO_PLAN: ReactionPlan = { reactions: [], chain: 0, burst: null, fuel: 0, heat: 1 };

/** What the cards on the table will do to each other, by the same sums the hand is scored with. */
export function planReactions(state: RunState, table: Table): ReactionPlan {
  const effects = outcomeOf(state, table)?.appliedReactions ?? [];
  const reactions = effects.filter(({ sourceId }) => sourceId !== "chain-burst");
  if (!reactions.length) return NO_PLAN;
  return {
    reactions,
    chain: reactions.at(-1)!.chain ?? 0,
    burst: effects.find(({ sourceId }) => sourceId === "chain-burst") ?? null,
    fuel: effects.reduce((sum, { chips = 0 }) => sum + chips, 0),
    heat: effects.reduce((product, { xMultiplier = 1 }) => product * xMultiplier, 1),
  };
}

/** For each card still in hand, the reactions it would add from the next empty place. */
export function reactionHints(state: RunState, table: Table): ReadonlyMap<string, readonly AppliedEffect[]> {
  const free = table.indexOf(null);
  const hints = new Map<string, readonly AppliedEffect[]>();
  if (free < 0) return hints;
  const keyOf = ({ sourceId, sourceCardId, residueSlot }: AppliedEffect) => `${sourceId}:${sourceCardId}:${residueSlot ?? ""}`;
  const now = new Set(planReactions(state, table).reactions.map(keyOf));
  for (const card of state.hand) {
    if (table.some((laid) => laid?.id === card.id)) continue;
    const added = planReactions(state, table.map((laid, slot) => (slot === free ? card : laid)))
      .reactions.filter((effect) => !now.has(keyOf(effect)));
    if (added.length) hints.set(card.id, added);
  }
  return hints;
}

/** Cores that decide which cards make a pattern at all. */
const PATTERN_CORES: readonly JokerId[] = ["shortcut-bridge", "chromatic-lens"];

/** The run as the automatic order sees it: patterns, elements, and what the last hand left. Cores, catalysts, trophies, and coatings are for the player to use. */
const plainOf = (state: RunState): RunState => ({
  ...state,
  jokers: state.jokers.filter(({ jokerId }) => PATTERN_CORES.includes(jokerId)),
  charged: [],
  trophies: [],
});

/** The same cards, laid where pattern and reactions alone score the most; between equals the one with more left over, then the present one. */
export function bestTable(state: RunState, table: Table): Table {
  const { cards } = layOf(table);
  const plain = plainOf(state);
  const worthOf = (candidate: Table): readonly [number, number] => {
    const outcome = outcomeOf(plain, candidate.map((card) => card && { ...card, coating: undefined, enhancement: undefined }));
    if (!outcome) return [0, 0];
    const { draws, discards, poison, settled } = outcome.aftermath!;
    return [outcome.total, draws + discards + Number(poison > 0) + settled.length];
  };
  let best = table;
  let worth = worthOf(table);
  const lay = (laid: Table, left: readonly GameCard[]): void => {
    if (!left.length) {
      const value = worthOf(laid);
      if (value[0] > worth[0] || (value[0] === worth[0] && value[1] > worth[1])) [best, worth] = [laid, value];
      return;
    }
    const [card, ...rest] = left;
    for (let slot = 0; slot < MAX_PLAY_CARDS; slot += 1) {
      if (!laid[slot]) lay(laid.map((other, index) => (index === slot ? card : other)), rest);
    }
  };
  lay(Array<null>(MAX_PLAY_CARDS).fill(null), cards);
  return best;
}
