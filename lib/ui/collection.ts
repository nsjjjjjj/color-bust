import { BOSS_IDS } from "../game/bosses";
import { CATALYSTS, CATALYST_IDS } from "../game/catalysts";
import { JOKER_IDS } from "../game/constants";
import type { RunState } from "../game/types";
import { VOUCHER_IDS } from "../game/vouchers";

/** Everything a player can come to own, by kind. An entry is saved as `kind:id`. */
export const COLLECTION = {
  core: JOKER_IDS,
  catalyst: CATALYST_IDS.filter((id) => !CATALYSTS[id].coating),
  coating: CATALYST_IDS.filter((id) => CATALYSTS[id].coating),
  voucher: VOUCHER_IDS,
  trophy: BOSS_IDS,
} as const satisfies Readonly<Record<string, readonly string[]>>;

export type CollectionKind = keyof typeof COLLECTION;
export const COLLECTION_KINDS = Object.keys(COLLECTION) as CollectionKind[];

const entry = (kind: CollectionKind, id: string) => `${kind}:${id}`;
const EVERY_ENTRY = COLLECTION_KINDS.flatMap((kind) => COLLECTION[kind].map((id) => entry(kind, id)));

/** The known entries of a stored list, in catalogue order. */
export function readCollection(stored: unknown): readonly string[] {
  return Array.isArray(stored) ? EVERY_ENTRY.filter((item) => stored.includes(item)) : [];
}

export function ownedOf<Kind extends CollectionKind>(collected: readonly string[], kind: Kind): readonly (typeof COLLECTION)[Kind][number][] {
  return COLLECTION[kind].filter((id) => collected.includes(entry(kind, id)));
}

/** Adds what the run holds now; the same list when nothing in it is new. Saves from older versions may lack lists or hold retired cards. */
export function collect(collected: readonly string[], run: Pick<RunState, "jokers" | "catalysts" | "vouchers" | "trophies">): readonly string[] {
  const held = [
    ...run.jokers.map(({ jokerId }) => entry("core", jokerId)),
    ...(run.catalysts ?? []).map((id) => entry(CATALYSTS[id]?.coating ? "coating" : "catalyst", id)),
    ...(run.vouchers ?? []).map((id) => entry("voucher", id)),
    ...(run.trophies ?? []).map(({ bossId }) => entry("trophy", bossId)),
  ].filter((item) => EVERY_ENTRY.includes(item));
  return held.every((item) => collected.includes(item)) ? collected : readCollection([...collected, ...held]);
}
