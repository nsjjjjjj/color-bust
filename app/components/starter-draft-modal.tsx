"use client";

import { bossForStage } from "../../lib/game/bosses";
import { targetFor } from "../../lib/game/decks";
import {
  JOKER_CATALOG,
  STARTER_MOD_META,
} from "../../lib/game/constants";
import type { JokerId, RunState } from "../../lib/game/types";
import { modArtPath } from "./pixel-art";

export interface StarterDraftModalProps {
  readonly run: RunState;
  readonly onPick: (jokerId: JokerId) => void;
  readonly onSkip: () => void;
}

export function StarterDraftModal({ run, onPick, onSkip }: StarterDraftModalProps) {
  const choices = run.starterModChoices ?? [];
  if (choices.length === 0) return null;

  const stageBoss = bossForStage(run, run.ante);
  const bossTarget = targetFor(run, run.ante, "boss");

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
            <span className="dm-starter-kicker">STAGE {run.ante} · 스타터 코어</span>
            <h2 id="dm-starter-title">이번 판 빌드 방향 선택</h2>
            <p>서로 다른 성향의 스타터 코어 3개 중 1개를 무료로 장착하고 런을 시작하세요.</p>
          </div>
          {stageBoss && (
            <aside className="dm-starter-boss-forecast" aria-label="이번 스테이지 보스 예고">
              <div className="dm-starter-boss-forecast__head">
                <span>STAGE {run.ante} 보스 예고</span>
                <b>✦ {bossTarget.toLocaleString()}</b>
              </div>
              <strong>{stageBoss.title}</strong>
              <small>{stageBoss.counterTip}</small>
            </aside>
          )}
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
                <div className="dm-starter-card__top">
                  <span className="dm-starter-card__tag">{meta?.archetype ?? "빌드 코어"}</span>
                  <span className="dm-starter-card__free">FREE</span>
                </div>
                <div className="dm-starter-card__art" aria-hidden="true">
                  <img src={modArtPath(jokerId)} alt="" />
                </div>
                <div className="dm-starter-card__body">
                  <h3>{def.name}</h3>
                  <b>{meta?.headline ?? def.name}</b>
                  <p className="dm-starter-card__desc">{def.description}</p>
                  {meta && (
                    <div className="dm-starter-card__goal">
                      <span>이번 판 목표</span>
                      <small>{meta.goal}</small>
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  className="dm-starter-card__pick"
                  onClick={() => onPick(jokerId)}
                >
                  이 빌드로 시작 →
                </button>
              </article>
            );
          })}
        </div>

        <footer className="dm-starter-footer">
          <span>선택한 스타터 코어는 보급소에서 언제든 판매하고 다른 빌드로 전환할 수 있습니다.</span>
          <button type="button" className="dm-starter-skip" onClick={onSkip}>
            코어 없이 시작
          </button>
        </footer>
      </section>
    </div>
  );
}
