import { JOKER_CATALOG } from "./constants";
import type { JokerId } from "./types";

/** What a core feeds on or feeds. Two cores that share a topic work better together. */
type Topic =
  | "red" | "blue" | "green" | "yellow" | "one-colour" | "all-colours"
  | "zero" | "odd" | "even" | "low" | "seven" | "straight" | "same-rank" | "varied" | "repeated"
  /** Sends cards back to burn once more, and gives something for every burn. */
  | "sends-back" | "each-burn"
  | "reaction" | "chain" | "overcharge" | "poison" | "steam" | "acid" | "leftover"
  | "held" | "finish" | "coins" | "discards" | "last-hand" | "catalysts" | "thins" | "grows" | "opening" | "chance";

const TOPICS: Readonly<Record<JokerId, readonly Topic[]>> = {
  "zero-day": ["zero", "low", "each-burn"],
  redline: ["red", "each-burn"],
  "blue-buffer": ["blue"],
  "green-loop": ["same-rank"],
  "yellow-ticket": ["yellow", "coins"],
  "odd-signal": ["odd", "seven", "each-burn"],
  "even-signal": ["even", "zero", "each-burn"],
  "cache-hit": ["repeated"],
  "splash-mode": ["same-rank"],
  "spectrum-analyzer": ["all-colours"],
  "monochrome-monitor": ["one-colour"],
  "sequence-accelerator": ["straight"],
  "full-stack": ["same-rank"],
  "spare-battery": ["acid"],
  "last-commit": ["last-hand"],
  "version-control": ["varied"],
  "cmyk-core": ["all-colours"],
  "combo-compiler": ["varied"],
  "hot-swap": ["one-colour", "each-burn"],
  "null-pointer": ["zero"],
  "pattern-archive": ["repeated"],
  "discard-furnace": ["discards", "acid"],
  "deck-sculptor": ["thins"],
  "growth-ledger": [],
  "gold-bullion": ["coins"],
  "mint-press": ["coins"],
  "flush-dividend": ["coins", "one-colour", "straight"],
  "high-roller": ["coins"],
  "crimson-prism": ["one-colour"],
  "straight-reactor": ["straight"],
  "overload-forge": ["finish"],
  "minimalist-blade": ["same-rank"],
  "chromatic-lens": ["one-colour", "reaction"],
  "shortcut-bridge": ["straight"],
  "pocket-baron": ["held"],
  "ace-of-zeros": ["held", "zero"],
  "spark-hound": ["reaction"],
  "chain-spider": ["chain"],
  "thunder-bull": ["overcharge"],
  "plague-rat": ["poison"],
  "kettle-genie": ["held", "steam"],
  "storm-eel": ["chain"],
  "acid-snail": ["acid"],
  "crystal-hedgehog": ["leftover"],
  "ash-golem": ["leftover"],
  "chain-dragon": ["chain"],
  "prism-moth": ["reaction"],
  "reaction-glutton": ["reaction"],
  "coin-chemist": ["chain", "coins"],
  "coat-smith": ["finish"],
  "wax-fairy": ["finish", "each-burn"],
  "catalyst-ghost": ["catalysts"],
  "still-monk": ["one-colour"],
  "echo-bell": ["sends-back"],
  "imp-stoker": ["sends-back", "low"],
  "twin-piston": ["sends-back", "reaction"],
  "last-train": ["sends-back", "last-hand"],
  "gilt-parrot": ["sends-back", "finish"],
  "ember-fox": ["red", "each-burn"],
  "tide-drummer": ["blue", "each-burn"],
  "moss-giant": ["green", "each-burn"],
  "storm-cat": ["yellow", "each-burn"],
  "lucky-seven": ["seven", "each-burn"],
  "mirror-cog": [],
  maestro: ["sends-back", "each-burn"],
  ringleader: [],
  "scrap-shark": [],
  "perpetual-engine": ["chain"],
  "venom-brewer": ["poison"],
  "night-owl": ["held"],
  "ash-collector": ["thins"],
  "cell-vat": ["grows"],
  "medicine-rack": ["catalysts"],
  distiller: ["catalysts", "chain"],
  "eternal-flask": ["catalysts", "chance"],
  "catalyst-scholar": ["catalysts"],
  "frost-emperor": ["held", "blue"],
  "jackpot-gauge": ["yellow", "each-burn", "chance"],
  "loaded-gear": ["chance"],
  "demolition-hammer": ["thins", "opening"],
  "cell-doubler": ["grows", "opening"],
  "twin-mirror": [],
  "critical-break": ["opening"],
  "cracked-boiler": [],
  "pattern-professor": ["chance", "repeated"],
};

/** Both sides of a pair: one gives what the other needs. */
const PAIRS: readonly (readonly [Topic, Topic])[] = [["sends-back", "each-burn"], ["overcharge", "each-burn"]];

function feeds(from: JokerId, to: JokerId): boolean {
  if (from === "ringleader") return JOKER_CATALOG[to].rarity === "common";
  // A mirror is worth the more the stronger its neighbour.
  return (from === "mirror-cog" || from === "twin-mirror") && (JOKER_CATALOG[to].rarity === "rare" || JOKER_CATALOG[to].rarity === "legendary");
}

export function coresLink(a: JokerId, b: JokerId): boolean {
  if (a === b) return false;
  const [left, right] = [TOPICS[a], TOPICS[b]];
  return feeds(a, b) || feeds(b, a)
    || left.some((topic) => topic !== "sends-back" && topic !== "each-burn" && right.includes(topic))
    || PAIRS.some(([one, other]) => (left.includes(one) && right.includes(other)) || (left.includes(other) && right.includes(one)));
}

export const linkedCores = (id: JokerId, held: readonly JokerId[]): readonly JokerId[] => held.filter((other) => coresLink(id, other));

/** A core that works with one already held turns up more often than others of its rarity. */
const LINK_WEIGHT = 1.8;
export const linkWeight = (held: readonly JokerId[]) => (id: JokerId): number => (linkedCores(id, held).length ? LINK_WEIGHT : 1);
