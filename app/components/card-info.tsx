import { CATALYSTS } from "../../lib/game/catalysts";
import { COATINGS, VOLATILE_USES, burnEffects } from "../../lib/game/coatings";
import { JOKER_CATALOG, RARITY_INFO } from "../../lib/game/constants";
import { linkedCores } from "../../lib/game/core-links";
import type { CardRarity, CatalystId, GameCard, JokerId, JokerInstance } from "../../lib/game/types";
import { catalystArtPath, modArtPath } from "./pixel-art";

/** Everything a detail panel shows about one card, in the shop and in play alike. */
export interface CardInfo {
  readonly art: string;
  readonly name: string;
  readonly kind: string;
  readonly rarity?: CardRarity;
  readonly effect: string;
  readonly note?: string;
  /** Held cores this one works together with. */
  readonly links?: readonly string[];
}

export function coreInfo(jokerId: JokerId, held: readonly JokerInstance[] = []): CardInfo {
  const { name, description, rarity } = JOKER_CATALOG[jokerId];
  const links = linkedCores(jokerId, held.map((core) => core.jokerId)).map((id) => JOKER_CATALOG[id].name);
  return { art: modArtPath(jokerId), name, kind: "코어", rarity, effect: description, links };
}

export function catalystInfo(id: CatalystId): CardInfo {
  const { name, description, coating, rarity } = CATALYSTS[id];
  return {
    art: catalystArtPath(id),
    name,
    kind: coating ? "촉매 · 카드에 바르는 코팅" : "촉매 · 한 번 쓰면 사라짐",
    rarity,
    effect: description,
  };
}

/** Decorative sheen / glow / sparks layers for rare & legendary cards. */
export function RarityFx({ rarity }: { readonly rarity?: CardRarity }) {
  if (rarity !== "rare" && rarity !== "legendary") return null;
  return (
    <>
      {rarity === "legendary" && <span className="rarity-glow" aria-hidden="true" />}
      <span className="rarity-sheen" aria-hidden="true" />
      {rarity === "legendary" && (
        <span className="rarity-sparks" aria-hidden="true">
          <i />
          <i />
          <i />
          <i />
        </span>
      )}
    </>
  );
}

/** Progress text for counting coatings ("연료 +12", "2번 남음"), or null. */
export function coatingProgress(card: Pick<GameCard, "coating" | "coatingUses">): string | null {
  if (card.coating === "growth") {
    const nextChips = burnEffects([{ id: "", color: "red", rank: 0, coating: "growth", coatingUses: card.coatingUses }])[0]?.chips;
    return nextChips ? `연료 +${nextChips}` : null;
  }
  if (card.coating === "volatile") {
    const left = Math.max(0, VOLATILE_USES - (card.coatingUses ?? 0));
    return `${left}번 남음`;
  }
  return null;
}

/** Short plain label for tooltips and aria-label on coated cards. */
export function coatingSummary(card: Pick<GameCard, "coating" | "coatingUses">): string | null {
  if (!card.coating) return null;
  const { name, description } = COATINGS[card.coating];
  const progress = coatingProgress(card);
  return `${name} · ${description}${progress ? ` (${progress})` : ""}`;
}

/** Colours the numbers the way the rail does: fuel blue, temperature red, coins gold. */
export function EffectText({ text }: { readonly text: string }) {
  const parts = text.split(/(연료 [+-]\d+|온도(?: 배율)? [+×-][\d.]+|[+×-][\d.]+[¢%]?|\d+¢|Lv\.\d+ → Lv\.\d+)/g);
  return parts.map((part, index) => {
    const tone = /^연료/.test(part) ? "fuel" : /^온도|^×/.test(part) ? "heat" : /¢$|^Lv/.test(part) ? "coin" : null;
    return tone && index % 2 === 1 ? <b className={`sx-tone is-${tone}`} key={index}>{part}</b> : part;
  });
}

export function InfoCopy({ info }: { readonly info: CardInfo }) {
  return (
    <>
      <small className="sx-info__kind" data-rarity={info.rarity}>
        {info.kind}{info.rarity ? ` · ${RARITY_INFO[info.rarity].name}` : ""}
      </small>
      <strong className="sx-info__name">{info.name}</strong>
      <p className="sx-info__effect"><EffectText text={info.effect} /></p>
      {info.note && <p className="sx-info__note"><EffectText text={info.note} /></p>}
      {info.links && info.links.length > 0 && <p className="sx-info__links"><b>연계</b> {info.links.join(" · ")}</p>}
    </>
  );
}
