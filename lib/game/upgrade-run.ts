import { CATALYST_IDS, CATALYST_SLOTS } from "./catalysts";
import type { CatalystId, PackChoice, RunState, ShopOffer } from "./types";

/** Catalysts used to be permanent cards, saved whole under other names. */
interface OldCard {
  readonly id: string;
}
type SavedRun = Omit<RunState, "catalysts"> & {
  readonly communityUno?: readonly OldCard[];
  readonly catalysts?: readonly CatalystId[];
};

const catalystOf = (card: OldCard | undefined): CatalystId | undefined =>
  CATALYST_IDS.find((id) => card?.id === `community-${id}`);

/** Lets a run saved before one-use catalysts go on. Such a run no longer ranks. */
export function upgradeRun(saved: SavedRun): RunState {
  const { catalysts } = saved;
  if (catalysts) return { ...saved, catalysts };
  const offers = saved.shop?.offers.flatMap((offer): readonly ShopOffer[] => {
    if ((offer.kind as string) !== "community-uno") return [offer];
    const catalystId = catalystOf((offer as unknown as { card: OldCard }).card);
    return catalystId ? [{ id: offer.id, kind: "catalyst", price: offer.price, catalystId }] : [];
  });
  const choices = saved.packOpening?.choices.flatMap((choice): readonly PackChoice[] => {
    if (choice.kind !== "catalyst") return [choice];
    const catalystId = catalystOf((choice as unknown as { card: OldCard }).card);
    return catalystId ? [{ id: choice.id, kind: "catalyst", rarity: choice.rarity, catalystId }] : [];
  });
  return {
    ...saved,
    catalysts: (saved.communityUno ?? []).flatMap((card) => catalystOf(card) ?? []).slice(0, CATALYST_SLOTS),
    shop: saved.shop && offers ? { ...saved.shop, offers } : saved.shop,
    packOpening: saved.packOpening && choices ? { ...saved.packOpening, choices } : saved.packOpening,
    stats: { ...saved.stats, catalystsUsed: 0 },
  };
}
