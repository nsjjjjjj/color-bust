"use client";

import { useEffect } from "react";

import { bossForStage } from "../../lib/game/bosses";
import { targetFor } from "../../lib/game/decks";
import {
  ROUND_INFO,
  ROUND_ORDER,
  ROUND_REWARDS,
  SKIP_TAG_CATALOG,
  skipTagForRound,
  SUIT_INFO,
} from "../../lib/game/constants";
import type { RunState } from "../../lib/game/types";
import { SuitPixelIcon } from "./pixel-art";
import { BossPortrait, RoundEmblem, SkipTagArt } from "./route-art";

export interface RouteViewProps {
  readonly run: RunState;
  readonly disabled?: boolean;
  readonly onStart: () => void;
  readonly onSkip: () => void;
}

type CardPositionState = "done" | "current" | "upcoming";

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
  disabled = false,
  onStart,
  onSkip,
}: RouteViewProps) {
  const firstLesson = run.guided && run.roundNumber === 1;
  const canSkipCurrent = run.round !== "boss" && !firstLesson && Boolean(skipTagForRound(run.ante, run.round, run.seed));

  useEffect(() => {
    if (disabled) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.repeat) return;
      if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
      if (hasOpenDialog()) return;
      if (isInteractiveElement(document.activeElement)) return;
      if (event.key === "Enter") {
        event.preventDefault();
        onStart();
      } else if (event.key === " " && canSkipCurrent) {
        event.preventDefault();
        onSkip();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [canSkipCurrent, disabled, onSkip, onStart]);

  const currentIndex = ROUND_ORDER.indexOf(run.round);
  const stageBoss = bossForStage(run, run.ante);

  return (
    <section className="rf-select" data-round={run.round} aria-label="이번 스테이지 라운드 경로">
      <div className="rf-select__cards">
        {ROUND_ORDER.map((round, index) => {
          const state: CardPositionState =
            index < currentIndex ? "done" : index === currentIndex ? "current" : "upcoming";
          const isBoss = round === "boss";
          const target = targetFor(run, run.ante, round);
          const reward = ROUND_REWARDS[round];
          const skipTagId = skipTagForRound(run.ante, round, run.seed);
          const skipDef = skipTagId ? SKIP_TAG_CATALOG[skipTagId] : null;
          const mutedSuit = isBoss && stageBoss.mutedColor ? SUIT_INFO[stageBoss.mutedColor] : null;
          const title = isBoss ? stageBoss.bossName : ROUND_INFO[round].name;

          return (
            <article
              key={round}
              className={`rf-select__card is-${round} is-${state}`}
              data-round={round}
              data-state={state}
              style={{
                "--card-index": index,
                "--rise-order": state === "current" ? 3 : index < currentIndex ? index : index - 1,
              } as React.CSSProperties}
            >
              {state === "done" && (
                <span className="rf-select__stamp" aria-hidden="true">통과</span>
              )}
              {/* TOP action / status slot */}
              <div className="rf-select__top">
                {state === "current" ? (
                  <button
                    type="button"
                    className={`rf-select__start-btn${isBoss ? " is-boss" : ""}`}
                    disabled={disabled}
                    onClick={onStart}
                  >
                    <span>도전!</span>
                    <kbd className="rf-select__key" aria-hidden="true">Enter</kbd>
                  </button>
                ) : (
                  <div className={`rf-select__state-plate is-${state}`}>
                    {state === "done" ? "통과" : "예정"}
                  </div>
                )}
              </div>

              {/* Name plate */}
              <div className={`rf-select__nameplate is-${round}`}>
                <h2>{title}</h2>
              </div>

              {/* Emblem / Boss art */}
              <div className={`rf-select__art is-${round}`}>
                {isBoss ? (
                  <BossPortrait bossId={stageBoss.bossId} className="rf-select__art-svg" />
                ) : (
                  <RoundEmblem round={round} className="rf-select__art-svg" />
                )}
              </div>

              {/* Boss ability — ALWAYS visible on boss card */}
              {isBoss && (
                <div className="rf-select__boss-ability">
                  <div className="rf-select__boss-head">
                    <strong>{stageBoss.title}</strong>
                    {stageBoss.mutedColor && mutedSuit && (
                      <span className={`rf-select__muted is-${stageBoss.mutedColor}`}>
                        <SuitPixelIcon color={stageBoss.mutedColor} className="rf-select__muted-icon" />
                        <span>{mutedSuit.name}</span>
                      </span>
                    )}
                  </div>
                  <p>{stageBoss.description}</p>
                </div>
              )}

              {/* Target and reward */}
              <div className="rf-select__goal">
                <span className="rf-select__goal-label">목표 출력</span>
                <strong className="rf-select__goal-val">
                  <i aria-hidden="true">✦</i>{target.toLocaleString()}
                </strong>
                <span className="rf-select__reward">보상: <b>+{reward}¢</b></span>
              </div>

              {/* Skip section for non-boss cards */}
              {!isBoss && !firstLesson && skipTagId && skipDef && (
                <div className="rf-select__skip-area">
                  <span className="rf-select__or" aria-hidden="true">또는</span>
                  <div className="rf-select__skip-row">
                    <span
                      className="rf-select__skip-icon-box"
                      title={`${skipDef.name} (${skipDef.timing}) — ${skipDef.description}`}
                    >
                      <SkipTagArt tagId={skipTagId} className="rf-select__skip-svg" />
                    </span>
                    {state === "current" ? (
                      <button
                        type="button"
                        className="rf-select__skip-btn"
                        disabled={disabled}
                        onClick={onSkip}
                        title={`${skipDef.name} — ${skipDef.description} (보급소도 건너뜁니다)`}
                      >
                        <b>건너뛰기</b>
                        <small>{skipDef.name}</small>
                      </button>
                    ) : (
                      <div className="rf-select__skip-preview">
                        <b>{skipDef.name}</b>
                        <small>{skipDef.timing}</small>
                      </div>
                    )}
                  </div>
                  <p className="rf-select__skip-desc">{skipDef.description}</p>
                </div>
              )}

              {isBoss && (
                <div className="rf-select__boss-foot">
                  <span>건너뛰기 불가</span>
                </div>
              )}
            </article>
          );
        })}
      </div>
    </section>
  );
}
