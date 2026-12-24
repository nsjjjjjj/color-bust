"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

import { activeBoss } from "../../lib/game/bosses";
import {
  ROUND_INFO,
  ROUND_ORDER,
  ROUND_REWARDS,
} from "../../lib/game/constants";
import type { ScoreEvent } from "../../lib/game/score-events";
import type { RunState, ScoreBreakdown } from "../../lib/game/types";
import { RouteTrack } from "./route-track";

function useRollingNumber(target: number, active: boolean, durationMs = 170): number {
  const [display, setDisplay] = useState(target);
  const currentRef = useRef(target);

  useEffect(() => {
    if (!active) {
      currentRef.current = target;
      return;
    }
    const start = currentRef.current;
    if (start === target) return;
    let frameId = 0;
    let startedAt: number | null = null;
    const step = (now: number) => {
      startedAt ??= now;
      const t = Math.min(1, (now - startedAt) / durationMs);
      const eased = 1 - (1 - t) ** 3;
      const next = t === 1 ? target : start + (target - start) * eased;
      currentRef.current = next;
      setDisplay(next);
      if (t < 1) frameId = window.requestAnimationFrame(step);
    };
    frameId = window.requestAnimationFrame(step);
    return () => {
      if (frameId) window.cancelAnimationFrame(frameId);
    };
  }, [active, durationMs, target]);

  return active ? display : target;
}

const ROUND_LABELS: Readonly<Record<RunState["round"], string>> = {
  small: "첫 번째 목표",
  surge: "두 번째 목표",
  big: "세 번째 목표",
  boss: "스테이지 최종 목표",
};

function formatMultiplier(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  return Number.isInteger(rounded)
    ? rounded.toLocaleString()
    : rounded.toLocaleString(undefined, { maximumFractionDigits: 2 });
}

export type ScoreCelebrationTier = "normal" | "great" | "mega" | "overkill";

export interface GameLeftRailProps {
  run: RunState;
  breakdown?: ScoreBreakdown | null;
  scoreEvent?: ScoreEvent | null;
  scoreTier?: ScoreCelebrationTier;
  displayRoundScore?: number;
  transferRemainingScore?: number;
  isResolving?: boolean;
  isTransferring?: boolean;
  scorePhase?: "idle" | "selecting" | "moving" | "scoring" | "transferring" | "discarding" | "direct-discard";
  previewHandName?: string | null;
  showingLastHand?: boolean;
  onOpenHandGuide: () => void;
  onOpenDeckInspector: () => void;
  onOpenShortcutGuide: () => void;
  onOpenLobby: () => void;
  onOpenSettings: () => void;
  /** Optional in-run control, such as the Hot Swap color picker. */
  children?: ReactNode;
}

export function GameLeftRail({
  run,
  breakdown,
  scoreEvent,
  scoreTier = "normal",
  displayRoundScore,
  transferRemainingScore,
  isResolving = false,
  isTransferring = false,
  scorePhase = "idle",
  previewHandName = null,
  showingLastHand = false,
  onOpenHandGuide,
  onOpenDeckInspector,
  onOpenShortcutGuide,
  onOpenLobby,
  onOpenSettings,
  children,
}: GameLeftRailProps) {
  const bossDebuff = activeBoss(run);
  const visibleRoundScore = displayRoundScore ?? run.score;
  const progress = run.target > 0 ? Math.min(100, (visibleRoundScore / run.target) * 100) : 0;
  const roundTitle = bossDebuff ? bossDebuff.bossName : ROUND_INFO[run.round].name;
  const isSelecting = Boolean(previewHandName) && !isResolving;
  const canShowResult = !isSelecting && (isResolving || showingLastHand);
  const visibleBreakdown = canShowResult ? breakdown : null;
  const resolvedChips = visibleBreakdown
    ? visibleBreakdown.chipsBeforeUno + (visibleBreakdown.uno?.chipDelta ?? 0)
    : 0;
  const resolvedMultiplier = visibleBreakdown
    ? (visibleBreakdown.multiplierBeforeUno + (visibleBreakdown.uno?.multiplierDelta ?? 0))
      * visibleBreakdown.jokerXMultiplier
      * (visibleBreakdown.uno?.xMultiplier ?? 1)
    : 0;
  const calculationStarted = isResolving
    ? Boolean(scoreEvent) && scoreEvent?.type !== "hand-detected"
    : Boolean(visibleBreakdown);
  const chips = isResolving ? scoreEvent?.currentChips ?? 0 : resolvedChips;
  const multiplier = isResolving
    ? (scoreEvent?.currentMultiplier ?? 0) * (scoreEvent?.currentXMultiplier ?? 1)
    : resolvedMultiplier;
  const animatedChips = Math.round(useRollingNumber(chips, isResolving && calculationStarted, 165));
  const animatedMultiplier = useRollingNumber(multiplier, isResolving && calculationStarted, 165);
  const finalScoreRevealed = !isSelecting && (
    showingLastHand
    || scoreEvent?.type === "final-score"
    || scorePhase === "transferring"
    || scorePhase === "discarding"
  );
  const visibleHandScore = isTransferring
    ? transferRemainingScore ?? visibleBreakdown?.total ?? 0
    : scorePhase === "discarding"
      ? 0
      : visibleBreakdown?.total ?? 0;
  const handNameLabel = isSelecting
    ? "선택한 패턴"
    : isResolving
      ? "현재 계산"
      : showingLastHand
        ? "지난 점화"
        : "점화 결과";
  const handName = isSelecting
    ? previewHandName
    : visibleBreakdown
      ? `${visibleBreakdown.handName} · 레벨 ${visibleBreakdown.handLevel}`
      : "카드를 선택하세요";
  const totalLabel = isSelecting
    ? "출력은 점화 후 공개"
    : isTransferring
      ? "라운드 출력으로 이동"
      : scorePhase === "discarding"
        ? "반영 완료"
        : showingLastHand
          ? "지난 출력"
          : "점화 후 공개";
  const previewAnnouncement = isSelecting
    ? `선택한 패턴은 ${previewHandName}입니다. 출력은 점화하면 공개됩니다.`
    : scorePhase === "transferring"
      ? `${visibleBreakdown?.total.toLocaleString() ?? 0}만큼 라운드 출력에 더합니다.`
      : scorePhase === "discarding"
        ? `출력 ${visibleBreakdown?.total.toLocaleString() ?? 0} 반영을 완료했습니다.`
        : scoreEvent?.type === "final-score"
          ? `출력 ${visibleBreakdown?.total.toLocaleString() ?? 0} 확정.`
          : "";

  return (
    <aside
      className={`mobile-run-rail game-left-rail pixel-panel${run.round === "boss" ? " is-boss" : ""}${isResolving ? " is-resolving" : ""}${isTransferring ? " is-transferring" : ""}`}
      data-score-phase={scorePhase}
      aria-label="현재 라운드 정보와 게임 도구"
    >
      <RouteTrack run={run} />

      <section className="mobile-run-rail-round" aria-labelledby="mobile-run-rail-title">
        <header className="mobile-run-rail-blind">
          <span className="mobile-run-rail-blind-mark" aria-hidden="true">
            {run.round !== "boss" ? ROUND_ORDER.indexOf(run.round) + 1 : (
              <svg width="16" height="16" viewBox="0 0 9 9" shapeRendering="crispEdges" aria-hidden="true">
                <path fill="currentColor" d="M2 0h5v1h1v1h1v4H8v1H7v2H6V7H5v2H4V7H3v2H2V7H1V6H0V2h1V1h1V0zm0 3v2h2V3H2zm3 0v2h2V3H5z" />
              </svg>
            )}
          </span>
          <div className="mobile-run-rail-blind-copy">
            <span>{ROUND_LABELS[run.round]}</span>
            <h2 id="mobile-run-rail-title">{roundTitle}</h2>
            {bossDebuff && (
              <div className="mobile-run-rail-round-effect">
                <b>보스 능력</b>
                <strong>{bossDebuff.title}</strong>
                <p>{bossDebuff.description}</p>
              </div>
            )}
          </div>
        </header>
        <div className="mobile-run-rail-round-goal">
          <div>
            <span>목표 출력</span>
            <strong><i aria-hidden="true">✦</i>{run.target.toLocaleString()}</strong>
          </div>
          <div>
            <span>클리어 보상</span>
            <strong>{ROUND_REWARDS[run.round]}¢ <small>+ 남은 점화</small></strong>
          </div>
        </div>
      </section>

      <section className={`mobile-run-rail-score${isTransferring ? " is-receiving" : ""}`} aria-label="현재 라운드 출력" data-score-receiving={isTransferring || undefined}>
        <div className="mobile-run-rail-current">
          <span>라운드 출력</span>
          <strong>{visibleRoundScore.toLocaleString()}</strong>
          <small className="mobile-run-rail-score-target">
            목표 {run.target.toLocaleString()}
          </small>
        </div>
        <div className="mobile-run-rail-progress-wrap" aria-hidden="true">
          <div
            className={`mobile-run-rail-progress-fill${progress >= 100 ? " is-cleared" : ""}`}
            style={{ width: `${progress}%` }}
          />
        </div>
        <progress
          className="mobile-run-rail-progress dm-sr-only"
          max={100}
          value={progress}
          aria-label={`목표 출력 진행률 ${Math.floor(progress)}%`}
        >
          {Math.floor(progress)}%
        </progress>
      </section>

      <section className="mobile-run-rail-preview" aria-label="선택 또는 제출한 점화 결과" data-score-visibility={isSelecting ? "hand-only" : isTransferring ? "transferring" : finalScoreRevealed ? "settled" : "calculation"}>
        <strong className="mobile-run-rail-hand-name">
          <small>{handNameLabel}</small>
          {handName}
        </strong>
        {(() => {
          const activeStat = !isResolving || !scoreEvent
            ? "idle"
            : scoreEvent.operation === "multiply-score" || scoreEvent.type === "uno-result"
              ? "xmult"
              : scoreEvent.operation === "add-multiplier"
                ? "mult"
                : scoreEvent.operation === "add-chips"
                  ? "chips"
                  : scoreEvent.type === "final-score"
                    ? "final"
                    : "base";
          const bigFlame = calculationStarted && (
            scoreTier === "mega"
            || scoreTier === "overkill"
            || activeStat === "xmult"
            || activeStat === "final"
            || multiplier >= 8
          );
          return (
            <div
              className={`mobile-run-rail-equation${bigFlame ? " is-flaming" : ""}${scoreTier !== "normal" ? ` is-tier-${scoreTier}` : ""}`}
              data-active-stat={activeStat}
              data-score-tier={scoreTier}
            >
              <div className={`mobile-run-rail-chips${activeStat === "chips" ? " is-hit" : ""}`}>
                <span>연료</span>
                <strong key={activeStat === "chips" ? `chips-${scoreEvent?.id}` : "chips-steady"} className={activeStat === "chips" ? "is-tick" : undefined}>
                  {calculationStarted ? animatedChips.toLocaleString() : "—"}
                </strong>
              </div>
              <b className="mobile-run-rail-equation-sign" aria-hidden="true">×</b>
              <div className={`mobile-run-rail-mult${activeStat === "mult" || activeStat === "xmult" ? " is-hit" : ""}${activeStat === "xmult" ? " is-xmult" : ""}`}>
                <span>온도</span>
                <strong key={activeStat === "mult" || activeStat === "xmult" ? `mult-${scoreEvent?.id}` : "mult-steady"} className={activeStat === "xmult" ? "is-xmult-tick" : activeStat === "mult" ? "is-tick" : undefined}>
                  {calculationStarted ? formatMultiplier(animatedMultiplier) : "—"}
                </strong>
              </div>
            </div>
          );
        })()}
        <output className={`mobile-run-rail-preview-total${isTransferring ? " is-transferring" : ""}${finalScoreRevealed && isResolving ? " is-final-pop" : ""}`}>
          <span>{totalLabel}</span>
          <strong>{finalScoreRevealed ? visibleHandScore.toLocaleString() : "—"}</strong>
        </output>
        {finalScoreRevealed && visibleBreakdown?.comboRecipe && visibleBreakdown.comboRecipe.length > 1 && (
          <div className="rail-combo-recipe" aria-label="출력 핵심 조합">
            <span>핵심 원인</span>
            <b>{visibleBreakdown.comboRecipe.join(" × ")}</b>
          </div>
        )}
        <span className="dm-sr-only" role="status" aria-live="polite">{previewAnnouncement}</span>
        {scoreEvent && (
          <div className={`mobile-run-rail-score-event event-${scoreEvent.emphasis}`} key={scoreEvent.id} aria-live="assertive">
            <span>{scoreEvent.label}</span>
            <b>{scoreEvent.description}</b>
          </div>
        )}
      </section>

      {children && (
        <section className="mobile-run-rail-hot-swap" aria-labelledby="mobile-run-rail-hot-swap-title">
          <h3 id="mobile-run-rail-hot-swap-title">색상 변경</h3>
          {children}
        </section>
      )}

      <section className="mobile-run-rail-lower" aria-label="런 자원과 메뉴">
        <div className="mobile-run-rail-lower-actions">
          <nav className="mobile-run-rail-tools mobile-run-rail-run-info" aria-label="런 정보">
            <button type="button" className="rail-tool-primary" onClick={onOpenDeckInspector}>
              <span aria-hidden="true">▤</span><b>런 정보</b><kbd>K</kbd>
            </button>
          </nav>
          <nav className="mobile-run-rail-tools mobile-run-rail-options" aria-label="옵션과 도움말">
            <button type="button" className="rail-tool-primary" onClick={onOpenSettings}>
              <span aria-hidden="true">⚙</span><b>옵션</b>
            </button>
            <button type="button" className="rail-tool-mini" onClick={onOpenLobby} aria-label="로비로 이동">
              <span aria-hidden="true">⌂</span><b>로비</b>
            </button>
            <button type="button" className="rail-tool-mini" onClick={onOpenHandGuide} aria-label="패턴 보기">
              <span aria-hidden="true">♠</span><b>패턴</b><kbd>H</kbd>
            </button>
            <button type="button" className="rail-tool-mini" onClick={onOpenShortcutGuide} aria-label="단축키 도움말">
              <span aria-hidden="true">?</span><b>도움말</b><kbd>?</kbd>
            </button>
          </nav>
        </div>

        <div className="mobile-run-rail-lower-stats">
          <dl className="mobile-run-rail-resources" aria-label="남은 게임 자원">
            <div>
              <dt>점화</dt>
              <dd>{run.handsLeft}</dd>
            </div>
            <div>
              <dt>배출</dt>
              <dd>{run.discardsLeft}</dd>
            </div>
          </dl>

          <section className="mobile-run-rail-wallet" aria-label="보유 코인">
            <span>보유 금액</span>
            <strong>{run.coins}¢</strong>
          </section>
        </div>
      </section>
    </aside>
  );
}
