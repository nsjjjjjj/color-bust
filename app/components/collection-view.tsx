"use client";

import { useMemo, useState } from "react";
import { JOKER_CATALOG, RARITY_INFO } from "../../lib/game/constants";
import { trophyInfo } from "../../lib/game/trophies";
import type { BossId, CardRarity, CatalystId, JokerId, VoucherId } from "../../lib/game/types";
import { VOUCHER_CATALOG } from "../../lib/game/vouchers";
import {
  COLLECTION,
  COLLECTION_KINDS,
  ownedOf,
  type CollectionKind,
} from "../../lib/ui/collection";
import { EffectText, catalystInfo, coreInfo } from "./card-info";
import { voucherArtPath } from "./pixel-art";
import { BossPortrait } from "./route-art";

const KIND_LABELS: Readonly<Record<CollectionKind, string>> = {
  core: "코어",
  catalyst: "촉매",
  coating: "코팅",
  voucher: "설비",
  trophy: "전리품",
};

const RARITY_ORDER: readonly CardRarity[] = ["legendary", "rare", "uncommon", "common"];

const CORE_TOTAL_BY_RARITY: Readonly<Record<CardRarity, number>> = {
  legendary: COLLECTION.core.filter((id) => JOKER_CATALOG[id].rarity === "legendary").length,
  rare: COLLECTION.core.filter((id) => JOKER_CATALOG[id].rarity === "rare").length,
  uncommon: COLLECTION.core.filter((id) => JOKER_CATALOG[id].rarity === "uncommon").length,
  common: COLLECTION.core.filter((id) => JOKER_CATALOG[id].rarity === "common").length,
};

interface CollectionItem {
  readonly id: string;
  readonly kind: CollectionKind;
  readonly name: string;
  readonly kindLabel: string;
  readonly effect: string;
  readonly rarity?: CardRarity;
  readonly art?: string;
  readonly bossId?: BossId;
}

function buildItem(kind: CollectionKind, id: string): CollectionItem {
  if (kind === "core") {
    const info = coreInfo(id as JokerId);
    return {
      id,
      kind,
      name: info.name,
      kindLabel: KIND_LABELS.core,
      effect: info.effect,
      rarity: info.rarity,
      art: info.art,
    };
  }
  if (kind === "catalyst" || kind === "coating") {
    const info = catalystInfo(id as CatalystId);
    return {
      id,
      kind,
      name: info.name,
      kindLabel: KIND_LABELS[kind],
      effect: info.effect,
      art: info.art,
    };
  }
  if (kind === "voucher") {
    const voucher = VOUCHER_CATALOG[id as VoucherId];
    return {
      id,
      kind,
      name: voucher.name,
      kindLabel: KIND_LABELS.voucher,
      effect: voucher.description,
      art: voucherArtPath(id as VoucherId),
    };
  }
  const bossId = id as BossId;
  const info = trophyInfo({ bossId });
  return {
    id,
    kind,
    name: info.name,
    kindLabel: KIND_LABELS.trophy,
    effect: info.description,
    bossId,
  };
}

export function CollectionView({ collected }: { readonly collected: readonly string[] }) {
  const [activeKind, setActiveKind] = useState<CollectionKind>("core");
  const [selectedByKind, setSelectedByKind] = useState<Partial<Record<CollectionKind, string>>>({});

  const counts = useMemo(() => {
    const byKind = Object.fromEntries(
      COLLECTION_KINDS.map((kind) => [
        kind,
        { owned: ownedOf(collected, kind).length, total: COLLECTION[kind].length },
      ]),
    ) as Record<CollectionKind, { owned: number; total: number }>;
    const owned = COLLECTION_KINDS.reduce((sum, kind) => sum + byKind[kind].owned, 0);
    const total = COLLECTION_KINDS.reduce((sum, kind) => sum + byKind[kind].total, 0);
    return { byKind, owned, total };
  }, [collected]);

  const items = useMemo<readonly CollectionItem[]>(() => {
    const ownedIds = ownedOf(collected, activeKind);
    if (activeKind === "core") {
      const rank = (id: JokerId) => RARITY_ORDER.indexOf(JOKER_CATALOG[id].rarity);
      return [...(ownedIds as readonly JokerId[])]
        .sort((a, b) => rank(a) - rank(b))
        .map((id) => buildItem("core", id));
    }
    return ownedIds.map((id) => buildItem(activeKind, id));
  }, [activeKind, collected]);

  const coreOwnedByRarity = useMemo(() => {
    const ownedCores = ownedOf(collected, "core") as readonly JokerId[];
    return Object.fromEntries(
      RARITY_ORDER.map((rarity) => [
        rarity,
        ownedCores.filter((id) => JOKER_CATALOG[id].rarity === rarity).length,
      ]),
    ) as Record<CardRarity, number>;
  }, [collected]);

  const selectedId = selectedByKind[activeKind];
  const activeItem = items.find((item) => item.id === selectedId) ?? items[0] ?? null;

  const selectItem = (id: string) => {
    setSelectedByKind((current) => (current[activeKind] === id ? current : { ...current, [activeKind]: id }));
  };

  return (
    <section className="content-view collection-view" aria-labelledby="collection-heading">
      <header className="col-header">
        <div className="col-header__title">
          <h1 id="collection-heading">컬렉션</h1>
          <output className="col-total" aria-label={`전체 수집 ${counts.owned} / ${counts.total}`}>
            {counts.owned} / {counts.total}
          </output>
        </div>

        <div className="col-tabs" role="tablist" aria-label="컬렉션 분류">
          {COLLECTION_KINDS.map((kind) => {
            const { owned, total } = counts.byKind[kind];
            const pct = total > 0 ? Math.round((owned / total) * 100) : 0;
            const selected = activeKind === kind;
            return (
              <button
                key={kind}
                type="button"
                role="tab"
                id={`col-tab-${kind}`}
                aria-selected={selected}
                aria-controls={`col-panel-${kind}`}
                className="col-tab"
                onClick={() => setActiveKind(kind)}
              >
                <span className="col-tab__top">
                  <span className="col-tab__label">{KIND_LABELS[kind]}</span>
                  <span className="col-tab__count">{owned} / {total}</span>
                </span>
                <span className="col-tab__bar" aria-hidden="true">
                  <span className="col-tab__fill" style={{ width: `${pct}%` }} />
                </span>
              </button>
            );
          })}
        </div>

        {activeKind === "core" && (
          <ul className="col-rarities" aria-label="등급별 코어 수집 현황">
            {RARITY_ORDER.map((rarity) => (
              <li key={rarity} className="col-rarity" data-rarity={rarity}>
                <span className="col-rarity__dot" aria-hidden="true" />
                <span>{RARITY_INFO[rarity].name}</span>
                <b>{coreOwnedByRarity[rarity]} / {CORE_TOTAL_BY_RARITY[rarity]}</b>
              </li>
            ))}
          </ul>
        )}
      </header>

      <div
        id={`col-panel-${activeKind}`}
        role="tabpanel"
        aria-labelledby={`col-tab-${activeKind}`}
        className={`col-body${items.length === 0 ? " is-empty" : ""}`}
      >
        {items.length === 0 ? (
          <p className="col-empty" role="status">아직 얻은 카드가 없습니다.</p>
        ) : (
          <>
            <div className="col-grid">
              {items.map((item) => {
                const isSelected = activeItem?.id === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`col-card${isSelected ? " is-selected" : ""}${item.bossId ? " is-trophy" : ""}`}
                    data-rarity={item.rarity}
                    aria-pressed={isSelected}
                    onClick={() => selectItem(item.id)}
                    onMouseEnter={() => selectItem(item.id)}
                    onFocus={() => selectItem(item.id)}
                  >
                    <span className="col-card__art">
                      {item.bossId ? (
                        <BossPortrait bossId={item.bossId} className="col-card__boss" />
                      ) : (
                        <img src={item.art} alt="" className="col-card__img" draggable={false} />
                      )}
                    </span>
                    <span className="col-card__name">{item.name}</span>
                  </button>
                );
              })}
            </div>

            {activeItem && (
              <aside className="col-detail" aria-label="카드 상세 정보" data-rarity={activeItem.rarity}>
                <div className="col-detail__head">
                  <div className={`col-detail__art${activeItem.bossId ? " is-trophy" : ""}`} data-rarity={activeItem.rarity}>
                    {activeItem.bossId ? (
                      <BossPortrait bossId={activeItem.bossId} className="col-detail__boss" />
                    ) : (
                      <img src={activeItem.art} alt={activeItem.name} className="col-detail__img" draggable={false} />
                    )}
                  </div>
                  <div className="col-detail__meta">
                    <span className="col-detail__kind" data-rarity={activeItem.rarity}>
                      {activeItem.kindLabel}
                      {activeItem.rarity ? ` · ${RARITY_INFO[activeItem.rarity].name}` : ""}
                    </span>
                    <h2 className="col-detail__name">{activeItem.name}</h2>
                  </div>
                </div>
                <p className="col-detail__effect">
                  <EffectText text={activeItem.effect} />
                </p>
              </aside>
            )}
          </>
        )}
      </div>
    </section>
  );
}
