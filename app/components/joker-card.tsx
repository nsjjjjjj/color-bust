"use client";

import { JOKER_CATALOG } from "../../lib/game/constants";
import type { JokerId } from "../../lib/game/types";
import { modArtPath } from "./pixel-art";

export type DisplayJoker = {
  id: string;
  name: string;
  description: string;
  rarity?: "common" | "uncommon" | "rare";
  price?: number;
};

const RARITY_LABEL = { common: "일반", uncommon: "고급", rare: "희귀" } as const;

export function JokerCard({
  joker,
  compact = false,
  actionLabel,
  disabled,
  onAction,
}: {
  joker: DisplayJoker;
  compact?: boolean;
  actionLabel?: string;
  disabled?: boolean;
  onAction?: () => void;
}) {
  const rarity = joker.rarity ?? "common";
  const hasPixelArt = joker.id in JOKER_CATALOG;
  return (
    <article className={`joker-card rarity-${rarity}${compact ? " is-compact" : ""}`}>
      <div className="joker-art" aria-hidden="true">
        {hasPixelArt ? (
          <img src={modArtPath(joker.id as JokerId)} alt="" className="joker-art-img" />
        ) : (
          <span>{joker.name.slice(0, 1)}</span>
        )}
        <i />
      </div>
      <div className="joker-copy">
        <div className="eyebrow-row">
          <span>{RARITY_LABEL[rarity]}</span>
          {typeof joker.price === "number" && <b>{joker.price}¢</b>}
        </div>
        <h3>{joker.name}</h3>
        <p>{joker.description}</p>
      </div>
      {actionLabel && (
        <button type="button" className="small-action" disabled={disabled} onClick={onAction}>
          {actionLabel}
        </button>
      )}
    </article>
  );
}

