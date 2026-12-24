"use client";

import { useEffect } from "react";
import { bossForStage } from "../../lib/game/bosses";
import { deckOf, targetFor } from "../../lib/game/decks";
import {
  ROUND_INFO,
  ROUND_ORDER,
  ROUND_REWARDS,
  SKIP_TAG_CATALOG,
  skipTagForRound,
  SUIT_INFO,
} from "../../lib/game/constants";
import type { RoundType, RunState } from "../../lib/game/types";
import { SuitPixelIcon } from "./pixel-art";
import { BossPortrait, RoundEmblem, SkipTagArt } from "./route-art";

export interface RouteViewProps {
  readonly run: RunState;
  readonly notice?: string;
  readonly onStart: () => void;
  readonly onSkip: () => void;
  readonly onOpenDeck: () => void;
  readonly onOpenGuide: () => void;
  readonly onOpenSettings: () => void;
  readonly onOpenLobby: () => void;
}

type CardPositionState = "done" | "current" | "upcoming";

function roundsUntilBossText(round: RoundType): string {
  if (round === "small") return "보스까지 2라운드";
  if (round === "big") return "보스까지 1라운드";
  return "보스전!";
}

function isInteractiveElement(el: Element | null): boolean {
  if (!el) return false;
  const tag = el.tagName.toLowerCase();
  if (tag === "button" || tag === "a" || tag === "input" || tag === "textarea" || tag === "select") {
    return true;
  }
  const role = el.getAttribute("role");
  return role === "button" || role === "link" || el.hasAttribute("contenteditable");
}

function hasOpenDialog(): boolean {
  return Boolean(
    document.querySelector('[role="dialog"], [aria-modal="true"], .modal-backdrop, .dm-starter-overlay'),
  );
}

export function RouteView({
  run,
  notice,
  onStart,
  onSkip,
  onOpenDeck,
  onOpenGuide,
  onOpenSettings,
  onOpenLobby,
}: RouteViewProps) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Enter" || event.defaultPrevented || event.repeat) return;
      if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
      if (hasOpenDialog()) return;
      if (isInteractiveElement(document.activeElement)) return;
      event.preventDefault();
      onStart();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onStart]);

  const currentIndex = ROUND_ORDER.indexOf(run.round);
  const stageBoss = bossForStage(run, run.ante);
  const heldTags = run.tags ?? [];
  const deck = deckOf(run);
  // A first run meets skipping only after it has played a round.
  const firstLesson = run.guided && run.roundNumber === 1;
  const stageLabel = run.mode === "endless" ? `STAGE ${run.ante} · ENDLESS` : `STAGE ${run.ante} / 5`;
  const bossCountdown = roundsUntilBossText(run.round);

  const stageNodes = run.mode === "endless"
    ? Array.from({ length: 5 }, (_, idx) => run.ante + idx)
    : [1, 2, 3, 4, 5];

  return (
    <main className="dm-route" data-round={run.round}>
      <div className="dm-route__backdrop" aria-hidden="true">
        <i />
        <i />
        <i />
      </div>

      {/* Header */}
      <header className="dm-route__header">
        <div className="dm-route__stage-meta">
          <h1 className="dm-route__stage-title">{stageLabel}</h1>
          <span
            className={
              run.round === "boss"
                ? "dm-route__countdown is-boss"
                : "dm-route__countdown"
            }
          >
            {bossCountdown}
          </span>
          <div className="dm-route__deck" title={[deck.name, deck.perk, deck.penalty].filter(Boolean).join(" · ")}>
            <i aria-hidden="true" />
            <span>
              <strong>{deck.name}</strong>
              {deck.penalty && <small>{deck.penalty}</small>}
            </span>
          </div>
        </div>

        <div className="dm-route__wallet" aria-label={`보유 코인 ${run.coins}코인`}>
          <span className="dm-route__wallet-label">COINS</span>
          <strong className="dm-route__wallet-value">{run.coins}¢</strong>
        </div>

        <nav className="dm-route__nav" aria-label="런 메뉴">
          <button type="button" className="dm-route__nav-btn" onClick={onOpenDeck}>
            덱
          </button>
          <button type="button" className="dm-route__nav-btn" onClick={onOpenGuide}>
            패턴
          </button>
          <button type="button" className="dm-route__nav-btn" onClick={onOpenSettings}>
            설정
          </button>
          <button type="button" className="dm-route__nav-btn is-lobby" onClick={onOpenLobby}>
            로비
          </button>
        </nav>
      </header>

      {/* Notice + Held Tags Subbar */}
      {(notice || heldTags.length > 0) && (
        <div className="dm-route__subbar">
          {notice && (
            <p className="dm-route__notice" role="status" aria-live="polite">
              {notice}
            </p>
          )}
          {heldTags.length > 0 && (
            <section className="dm-route__held-tags" aria-label="보유 중인 건너뛰기 보상">
              <span className="dm-route__held-label">보유 태그</span>
              <ul className="dm-route__held-list">
                {heldTags.map((tagId, idx) => {
                  const def = SKIP_TAG_CATALOG[tagId];
                  return (
                    <li
                      key={`${tagId}-${idx}`}
                      className="dm-route__held-chip"
                      title={`${def.name} (${def.timing}) — ${def.description}`}
                    >
                      <SkipTagArt tagId={tagId} className="dm-route__held-icon" />
                      <strong>{def.name}</strong>
                      <em>{def.timing}</em>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
        </div>
      )}

      {/* Three Round Cards */}
      <section className="dm-route__cards" aria-label="이번 스테이지 라운드 경로">
        {ROUND_ORDER.map((round, index) => {
          const state: CardPositionState =
            index < currentIndex ? "done" : index === currentIndex ? "current" : "upcoming";
          const isBoss = round === "boss";
          const target = targetFor(run, run.ante, round);
          const reward = ROUND_REWARDS[round];
          const skipTagId = skipTagForRound(run.ante, round, run.seed);
          const skipDef = skipTagId ? SKIP_TAG_CATALOG[skipTagId] : null;
          const statusLabel =
            state === "done"
              ? "통과"
              : state === "current"
                ? isBoss
                  ? "보스전!"
                  : "진행 가능"
                : "대기";

          const mutedSuit = isBoss && stageBoss.mutedColor ? SUIT_INFO[stageBoss.mutedColor] : null;

          return (
            <article
              key={round}
              className={`dm-route__card is-${round} is-${state}`}
              data-round={round}
              data-state={state}
              style={{ "--card-index": index } as React.CSSProperties}
            >
              <div className="dm-route__card-head">
                <span className="dm-route__card-kicker">
                  {isBoss ? "BOSS" : ROUND_INFO[round].name}
                </span>
                <span className={`dm-route__status-pill is-${state}`}>{statusLabel}</span>
              </div>

              <div className="dm-route__card-hero">
                <div className={`dm-route__art-frame is-${round}`}>
                  {isBoss ? (
                    <BossPortrait bossId={stageBoss.bossId} className="dm-route__hero-svg" />
                  ) : (
                    <RoundEmblem round={round} className="dm-route__hero-svg" />
                  )}
                </div>

                <div className="dm-route__card-identity">
                  <h2 className="dm-route__card-title">
                    {isBoss ? stageBoss.bossName : ROUND_INFO[round].koreanName}
                  </h2>

                  <dl className="dm-route__card-stats">
                    <div className="dm-route__stat is-target">
                      <dt>목표 점수</dt>
                      <dd>{target.toLocaleString()}</dd>
                    </div>
                    <div className="dm-route__stat is-reward">
                      <dt>보상</dt>
                      <dd>+{reward}¢</dd>
                    </div>
                  </dl>
                </div>
              </div>

              {/* Boss Debuff Panel — ALWAYS shown on boss card */}
              {isBoss && (
                <div className="dm-route__boss-debuff">
                  <div className="dm-route__boss-debuff-top">
                    <strong>{stageBoss.title}</strong>
                    {stageBoss.mutedColor && mutedSuit && (
                      <span
                        className={`dm-route__muted-suit is-${stageBoss.mutedColor}`}
                        title={`${mutedSuit.name} (${mutedSuit.colorName}) 무력화`}
                      >
                        <SuitPixelIcon
                          color={stageBoss.mutedColor}
                          className="dm-route__muted-suit-icon"
                        />
                        <span>{mutedSuit.name}</span>
                      </span>
                    )}
                  </div>
                  <p className="dm-route__boss-debuff-desc">{stageBoss.description}</p>
                </div>
              )}

              {/* Actions & Skip Panels */}
              <div className="dm-route__card-actions">
                {state === "current" && (
                  <button
                    type="button"
                    className={
                      isBoss
                        ? "dm-route__start-btn is-boss"
                        : "dm-route__start-btn"
                    }
                    onClick={onStart}
                  >
                    <span>도전!</span>
                    <kbd className="dm-route__key-hint" aria-hidden="true">
                      Enter
                    </kbd>
                  </button>
                )}

                {state === "done" && (
                  <div className="dm-route__done-stamp" aria-label="클리어 완료">
                    PASSED
                  </div>
                )}

                {/* Current non-boss skip panel */}
                {!isBoss && state === "current" && !firstLesson && skipTagId && skipDef && (
                  <div className="dm-route__skip-panel">
                    <div className="dm-route__skip-head">
                      <span className="dm-route__skip-kicker">건너뛰면 받는 보상</span>
                      <span className="dm-route__timing-chip">{skipDef.timing}</span>
                    </div>
                    <div className="dm-route__skip-body">
                      <div className="dm-route__skip-icon-box">
                        <SkipTagArt tagId={skipTagId} className="dm-route__skip-svg" />
                      </div>
                      <div className="dm-route__skip-copy">
                        <strong>{skipDef.name}</strong>
                        <p>{skipDef.description}</p>
                      </div>
                    </div>
                    <div className="dm-route__skip-footer">
                      <span className="dm-route__skip-warn">보급소도 건너뜁니다</span>
                      <button
                        type="button"
                        className="dm-route__skip-btn"
                        onClick={onSkip}
                      >
                        건너뛰기
                      </button>
                    </div>
                  </div>
                )}

                {/* Upcoming non-boss skip preview */}
                {!isBoss && state === "upcoming" && !firstLesson && skipTagId && skipDef && (
                  <div className="dm-route__skip-preview">
                    <div className="dm-route__skip-head">
                      <span className="dm-route__skip-kicker">건너뛰기 보상 미리보기</span>
                      <span className="dm-route__timing-chip">{skipDef.timing}</span>
                    </div>
                    <div className="dm-route__skip-body">
                      <div className="dm-route__skip-icon-box is-small">
                        <SkipTagArt tagId={skipTagId} className="dm-route__skip-svg" />
                      </div>
                      <div className="dm-route__skip-copy">
                        <strong>{skipDef.name}</strong>
                        <p>{skipDef.description}</p>
                      </div>
                    </div>
                  </div>
                )}

                {/* Boss cannot be skipped */}
                {isBoss && state !== "done" && (
                  <div className="dm-route__no-skip">건너뛰기 불가</div>
                )}
              </div>
            </article>
          );
        })}
      </section>

      {/* Bottom Stage Strip */}
      <footer className="dm-route__stages" aria-label="스테이지 진행 경로">
        <ol className="dm-route__stage-list">
          {stageNodes.map((stageNum) => {
            const nodeState: CardPositionState =
              stageNum < run.ante ? "done" : stageNum === run.ante ? "current" : "upcoming";
            // Later bosses stay a surprise until their stage begins.
            const nodeBoss = stageNum <= run.ante ? bossForStage(run, stageNum) : null;
            const nodeTarget = targetFor(run, stageNum, "boss");
            return (
              <li
                key={stageNum}
                className={`dm-route__stage-node is-${nodeState}`}
                aria-current={nodeState === "current" ? "step" : undefined}
              >
                <div className="dm-route__stage-portrait">
                  {nodeBoss
                    ? <BossPortrait bossId={nodeBoss.bossId} className="dm-route__stage-svg" />
                    : <span className="dm-route__stage-unknown" aria-hidden="true">?</span>}
                </div>
                <div className="dm-route__stage-info">
                  <div className="dm-route__stage-row">
                    <strong>BOSS {stageNum}</strong>
                    {nodeState === "done" && <span className="dm-route__stage-done">클리어</span>}
                  </div>
                  <span className="dm-route__stage-boss">{nodeBoss ? nodeBoss.bossName : "???"}</span>
                  <span className="dm-route__stage-target">{nodeTarget.toLocaleString()}</span>
                </div>
              </li>
            );
          })}
        </ol>
      </footer>
    </main>
  );
}
