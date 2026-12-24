import { CATALYSTS } from "../../lib/game/catalysts";
import { JOKER_CATALOG } from "../../lib/game/constants";
import type { CardRarity, CatalystId, JokerId } from "../../lib/game/types";
import { catalystArtPath, modArtPath } from "./pixel-art";

const RARITY_LABELS: Readonly<Record<CardRarity, string>> = {
  common: "일반",
  uncommon: "고급",
  rare: "희귀",
  legendary: "전설",
};

/** Everything a detail panel shows about one card, in the shop and in play alike. */
export interface CardInfo {
  readonly art: string;
  readonly name: string;
  readonly kind: string;
  readonly rarity?: CardRarity;
  readonly effect: string;
  readonly note?: string;
}

export function coreInfo(jokerId: JokerId): CardInfo {
  const { name, description, rarity } = JOKER_CATALOG[jokerId];
  return { art: modArtPath(jokerId), name, kind: "코어", rarity, effect: description };
}

export function catalystInfo(id: CatalystId): CardInfo {
  const { name, description } = CATALYSTS[id];
  return { art: catalystArtPath(id), name, kind: "촉매 · 한 번 쓰면 사라짐", effect: description };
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
        {info.kind}{info.rarity ? ` · ${RARITY_LABELS[info.rarity]}` : ""}
      </small>
      <strong className="sx-info__name">{info.name}</strong>
      <p className="sx-info__effect"><EffectText text={info.effect} /></p>
      {info.note && <p className="sx-info__note"><EffectText text={info.note} /></p>}
    </>
  );
}
