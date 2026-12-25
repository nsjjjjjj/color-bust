"use client";

import {
  JOKER_CATALOG,
  RARITY_INFO,
  STARTER_MOD_META,
} from "../../lib/game/constants";
import type { JokerId, RunState } from "../../lib/game/types";
import { RarityFx } from "./card-info";
import { modArtPath } from "./pixel-art";

export interface StarterDraftModalProps {
  readonly run: RunState;
  readonly onPick: (jokerId: JokerId) => void;
  readonly onSkip: () => void;
}

export function StarterDraftModal({ run, onPick, onSkip }: StarterDraftModalProps) {
  const choices = run.starterModChoices ?? [];
  if (choices.length === 0) return null;

  return (
    <div
      className="dm-starter-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="dm-starter-title"
    >
      <section className="dm-starter-panel">
        <header className="dm-starter-header">
          <div className="dm-starter-header__copy">
            <h2 id="dm-starter-title">코어 하나를 고르세요</h2>
          </div>
        </header>

        <div className="dm-starter-grid">
          {choices.map((jokerId) => {
            const def = JOKER_CATALOG[jokerId];
            const meta = STARTER_MOD_META[jokerId];
            return (
              <article
                className="dm-starter-card"
                data-rarity={def.rarity}
                key={jokerId}
              >
                <RarityFx rarity={def.rarity} />
                <div className="dm-starter-card__top">
                  <span className="dm-starter-card__tag">{meta?.archetype ?? "빌드 코어"}</span>
                  {def.rarity !== "common" && (
                    <span className="sx-rarity-tag" data-rarity={def.rarity}>
                      {RARITY_INFO[def.rarity].name}
                    </span>
                  )}
                  <span className="dm-starter-card__free">무료</span>
                </div>
                <div className="dm-starter-card__art" aria-hidden="true">
                  <img src={modArtPath(jokerId)} alt="" />
                </div>
                <div className="dm-starter-card__body">
                  <h3>{def.name}</h3>
                  <p className="dm-starter-card__desc">{def.description}</p>
                </div>
                <button
                  type="button"
                  className="dm-starter-card__pick"
                  onClick={() => onPick(jokerId)}
                >
                  장착
                </button>
              </article>
            );
          })}
        </div>

        <footer className="dm-starter-footer">
          <button type="button" className="dm-starter-skip" onClick={onSkip}>
            코어 없이 시작
          </button>
        </footer>
      </section>
    </div>
  );
}
