"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

import { activeBoss, bossForStage } from "../../lib/game/bosses";
import {
  ROUND_INFO,
  ROUND_ORDER,
  ROUND_REWARDS,
  roundAfter,
  roundsUntilBoss,
} from "../../lib/game/constants";
import { targetFor } from "../../lib/game/decks";
import { RESERVE_BONUS_STEP } from "../../lib/game/garage-config";
import type { ScoreEvent } from "../../lib/game/score-events";
import type { RunState, ScoreBreakdown } from "../../lib/game/types";
import { rulesOf } from "../../lib/game/vouchers";
import { ClearBadgePixelArt } from "./pixel-art";
import { Counter, MoneyCounter } from "./counter";
import { BossPortrait } from "./route-art";
import { RouteTrack } from "./route-track";

export type RunFramePhase = "select" | "playing" | "reward" | "shop";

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
  phase?: RunFramePhase;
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
  discardsLeft: number;
  overlayHost?: HTMLDivElement | null;
  onOpenHandGuide: () => void;
  onOpenDeckInspector: () => void;
  onOpenSettings: () => void;
  onCoinTick?: (progress: number, last: boolean) => void;
}

function isReducedMotion(): boolean {
  if (typeof window === "undefined") return false;
  return (
    Boolean(document.querySelector(".app-shell.reduced-motion"))
    || window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

function renderSignContent(
  phase: RunFramePhase,
  run: RunState,
  onBossClick: () => void,
  bossExpanded: boolean,
): ReactNode {
  const bossDebuff = activeBoss(run);
  const roundTitle = bossDebuff ? bossDebuff.bossName : ROUND_INFO[run.round].name;

  if (phase === "select") {
    return (
      <div className="rf-sign rf-sign--select" aria-label="다음 라운드 선택">
        <span className="rf-sign__kicker">STAGE {run.ante}</span>
        <h2 id="mobile-run-rail-title" className="rf-sign__headline">
          다음 라운드를<br />고르세요
        </h2>
        <small className="rf-sign__sub">도전하거나 건너뛰어 보상을 챙기세요</small>
      </div>
    );
  }

  if (phase === "reward") {
    return (
      <div className="rf-sign rf-sign--reward" aria-label="목표 달성">
        <div className="rf-sign__badge" aria-hidden="true">
          <ClearBadgePixelArt />
        </div>
        <div className="rf-sign__copy">
          <span className="rf-sign__kicker">STAGE {run.ante} · {ROUND_INFO[run.round].name}</span>
          <h2 id="mobile-run-rail-title" className="rf-sign__headline">목표 달성</h2>
          <small className="rf-sign__sub">보상을 수령하세요</small>
        </div>
      </div>
    );
  }

  if (phase === "shop") {
    const { round, newStage } = roundAfter(run.round);
    const nextAnte = run.ante + Number(newStage);
    const nextTarget = targetFor(run, nextAnte, round);
    const nextBoss = bossForStage(run, nextAnte);
    const nextLeft = roundsUntilBoss(round);
    const nextLabel = round === "boss" ? nextBoss.bossName : ROUND_INFO[round].name;
    const rules = rulesOf(run);
    const interest = Math.min(rules.reserveCap, Math.floor(run.coins / RESERVE_BONUS_STEP));

    return (
      <div className="rf-sign rf-sign--shop" data-boss={round === "boss" || undefined} aria-label="연료 보급소">
        <div className="rf-sign__banner">
          <h2 id="mobile-run-rail-title">연료 보급소</h2>
          <span className="rf-sign__interest">이자 +{interest}¢<small>/{rules.reserveCap}¢</small></span>
        </div>
        <div className="rf-sign__next">
          <div className="rf-sign__next-top">
            <span className="rf-sign__next-kicker">다음 · S{nextAnte}</span>
            <strong className="rf-sign__next-name">{nextLabel}</strong>
            <b className="rf-sign__next-target">✦{nextTarget.toLocaleString()}</b>
          </div>
          <p className="rf-sign__next-boss">
            <em>{nextLeft === 0 ? "보스전" : `${nextLeft}R 뒤 ${nextBoss.bossName}`}</em>
            <span>{nextBoss.description}</span>
          </p>
        </div>
      </div>
    );
  }

  // phase === "playing"
  return (
    <div className={`mobile-run-rail-round${bossDebuff ? " is-boss-round" : ""}`}>
      {bossDebuff ? (
        <button
          type="button"
          className="mobile-run-rail-blind rf-boss-trigger"
          aria-expanded={bossExpanded}
          aria-label={`보스 ${bossDebuff.bossName} 상세 보기`}
          onClick={onBossClick}
        >
          <span className="mobile-run-rail-blind-mark" aria-hidden="true">
            <svg width="16" height="16" viewBox="0 0 9 9" shapeRendering="crispEdges" aria-hidden="true">
              <path fill="currentColor" d="M2 0h5v1h1v1h1v4H8v1H7v2H6V7H5v2H4V7H3v2H2V7H1V6H0V2h1V1h1V0zm0 3v2h2V3H2zm3 0v2h2V3H5z" />
            </svg>
          </span>
          <div className="mobile-run-rail-blind-copy">
            <span>{ROUND_LABELS[run.round]}</span>
            <h2 id="mobile-run-rail-title">{roundTitle}</h2>
            <div className="mobile-run-rail-round-effect">
              <strong>{bossDebuff.title}</strong>
              <p>{bossDebuff.description}</p>
            </div>
          </div>
        </button>
      ) : (
        <header className="mobile-run-rail-blind">
          <span className="mobile-run-rail-blind-mark" aria-hidden="true">
            {ROUND_ORDER.indexOf(run.round) + 1}
          </span>
          <div className="mobile-run-rail-blind-copy">
            <span>{ROUND_LABELS[run.round]}</span>
            <h2 id="mobile-run-rail-title">{roundTitle}</h2>
          </div>
        </header>
      )}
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
    </div>
  );
}

function RailSignSlot({
  phase,
  run,
  onBossClick,
  bossExpanded,
}: {
  readonly phase: RunFramePhase;
  readonly run: RunState;
  readonly onBossClick: () => void;
  readonly bossExpanded: boolean;
}) {
  const signKey = `${phase}:${run.ante}:${run.round}`;
  const currentContent = useMemo(
    () => renderSignContent(phase, run, onBossClick, bossExpanded),
    [bossExpanded, onBossClick, phase, run],
  );
  const [slot, setSlot] = useState<{
    readonly key: string;
    readonly content: ReactNode;
    readonly prevKey: string | null;
    readonly prevContent: ReactNode | null;
  }>(() => ({
    key: signKey,
    content: currentContent,
    prevKey: null,
    prevContent: null,
  }));

  if (slot.key !== signKey) {
    const reduced = isReducedMotion();
    setSlot({
      key: signKey,
      content: currentContent,
      prevKey: reduced ? null : slot.key,
      prevContent: reduced ? null : slot.content,
    });
  }

  useEffect(() => {
    if (!slot.prevKey) return;
    const timer = window.setTimeout(() => {
      setSlot((curr) => (curr.key === signKey ? { ...curr, prevKey: null, prevContent: null } : curr));
    }, 400);
    return () => window.clearTimeout(timer);
  }, [signKey, slot.prevKey]);

  const isAnimating = Boolean(slot.prevKey);
  const isBossPlaying = phase === "playing" && run.round === "boss";

  return (
    <section
      className={`rf-sign-slot is-phase-${phase}${isBossPlaying ? " is-boss-playing" : ""}`}
      data-sign-phase={phase}
      aria-labelledby="mobile-run-rail-title"
    >
      {isAnimating && slot.prevContent && (
        <div className="rf-sign-pane is-exiting" key={`out-${slot.prevKey}`} aria-hidden="true">
          {slot.prevContent}
        </div>
      )}
      <div
        className={`rf-sign-pane${isAnimating ? " is-entering" : ""}`}
        key={`in-${signKey}`}
      >
        {currentContent}
      </div>
    </section>
  );
}

export function GameLeftRail({
  run,
  phase = "playing",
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
  discardsLeft,
  overlayHost = null,
  onOpenHandGuide,
  onOpenDeckInspector,
  onOpenSettings,
  onCoinTick,
}: GameLeftRailProps) {
  const [bossDetailOpen, setBossDetailOpen] = useState(false);
  const stageBoss = bossForStage(run, run.ante);
  const isPlaying = phase === "playing";
  const isBossPlaying = isPlaying && run.round === "boss";

  useEffect(() => {
    if (!bossDetailOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as HTMLElement | null;
      if (!target?.closest(".rf-boss-popover, .route-track__boss-line, .rf-boss-trigger")) {
        setBossDetailOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setBossDetailOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [bossDetailOpen]);

  const toggleBossDetail = useMemo(() => () => setBossDetailOpen((v) => !v), []);
  const visibleRoundScore = isPlaying ? (displayRoundScore ?? run.score) : 0;
  const progress = isPlaying && run.target > 0 ? Math.min(100, (visibleRoundScore / run.target) * 100) : 0;
  const isSelecting = isPlaying && Boolean(previewHandName) && !isResolving;
  const canShowResult = isPlaying && !isSelecting && (isResolving || showingLastHand);
  const visibleBreakdown = canShowResult ? breakdown : null;
  const resolvedChips = visibleBreakdown
    ? visibleBreakdown.chips
    : 0;
  const resolvedMultiplier = visibleBreakdown
    ? visibleBreakdown.multiplier * visibleBreakdown.jokerXMultiplier
    : 0;
  const calculationStarted = isPlaying && (isResolving
    ? Boolean(scoreEvent) && scoreEvent?.type !== "hand-detected"
    : Boolean(visibleBreakdown));
  const chips = isResolving ? scoreEvent?.currentChips ?? 0 : resolvedChips;
  const multiplier = isResolving
    ? (scoreEvent?.currentMultiplier ?? 0) * (scoreEvent?.currentXMultiplier ?? 1)
    : resolvedMultiplier;
  const animatedChips = Math.round(useRollingNumber(chips, isPlaying && isResolving && calculationStarted, 165));
  const animatedMultiplier = useRollingNumber(multiplier, isPlaying && isResolving && calculationStarted, 165);
  const finalScoreRevealed = isPlaying && !isSelecting && (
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
  const handNameLabel = !isPlaying
    ? null
    : isSelecting
      ? "선택한 패턴"
      : isResolving
        ? "현재 계산"
        : showingLastHand
          ? "지난 점화"
          : null;
  const handName = !isPlaying
    ? "\u00a0"
    : isSelecting
      ? previewHandName
      : visibleBreakdown
        ? `${visibleBreakdown.handName} · 레벨 ${visibleBreakdown.handLevel}`
        : "카드를 선택하세요";
  const totalLabel = !isPlaying
    ? "\u00a0"
    : isSelecting
      ? "출력은 점화 후 공개"
      : isTransferring
        ? "라운드 출력으로 이동"
        : scorePhase === "discarding"
          ? "반영 완료"
          : showingLastHand
            ? "지난 출력"
            : "점화 후 공개";
  const previewAnnouncement = !isPlaying
    ? ""
    : isSelecting
      ? `선택한 패턴은 ${previewHandName}입니다. 출력은 점화하면 공개됩니다.`
      : scorePhase === "transferring"
        ? `${visibleBreakdown?.total.toLocaleString() ?? 0}만큼 라운드 출력에 더합니다.`
        : scorePhase === "discarding"
          ? `출력 ${visibleBreakdown?.total.toLocaleString() ?? 0} 반영을 완료했습니다.`
          : scoreEvent?.type === "final-score"
            ? `출력 ${visibleBreakdown?.total.toLocaleString() ?? 0} 확정.`
            : "";

  const bossPopover = bossDetailOpen && stageBoss ? (
    <div
      className="rf-boss-popover"
      role="dialog"
      aria-label={`보스 ${stageBoss.bossName} 정보`}
    >
      <div className="rf-boss-popover__head">
        <BossPortrait bossId={stageBoss.bossId} className="rf-boss-popover__portrait" />
        <div className="rf-boss-popover__titles">
          <small>STAGE {run.ante} BOSS</small>
          <strong>{stageBoss.bossName}</strong>
          <em>{stageBoss.title}</em>
        </div>
        <button
          type="button"
          className="rf-boss-popover__close"
          aria-label="보스 정보 닫기"
          onClick={() => setBossDetailOpen(false)}
        >
          ×
        </button>
      </div>
      <p className="rf-boss-popover__desc">{stageBoss.description}</p>
      <div className="rf-boss-popover__tip">
        <span>대응 팁</span>
        <p>{stageBoss.counterTip}</p>
      </div>
    </div>
  ) : null;

  return (
    <aside
      className={`mobile-run-rail game-left-rail pixel-panel${run.round === "boss" && isPlaying ? " is-boss" : ""}${isResolving ? " is-resolving" : ""}${isTransferring ? " is-transferring" : ""}`}
      data-score-phase={scorePhase}
      data-frame-phase={phase}
      aria-label="현재 라운드 정보와 게임 도구"
    >
      <RouteTrack
        run={run}
        hideBossLine={isBossPlaying}
        bossExpanded={bossDetailOpen}
        onBossClick={toggleBossDetail}
      />

      <RailSignSlot
        phase={phase}
        run={run}
        onBossClick={toggleBossDetail}
        bossExpanded={bossDetailOpen}
      />

      <section className={`mobile-run-rail-score${isTransferring ? " is-receiving" : ""}`} aria-label="현재 라운드 출력" data-score-receiving={isTransferring || undefined}>
        <div className="mobile-run-rail-current">
          <span>라운드 출력</span>
          <strong data-long={visibleRoundScore >= 1e6 ? 2 : visibleRoundScore >= 1e4 ? 1 : undefined}>{visibleRoundScore.toLocaleString()}</strong>
          <small className={`mobile-run-rail-score-target${!isPlaying ? " is-idle-hidden" : ""}`}>
            {isPlaying ? `목표 ${run.target.toLocaleString()}` : "\u00a0"}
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
        <strong className={`mobile-run-rail-hand-name${!isPlaying ? " is-idle-hidden" : ""}`}>
          {handNameLabel && <small>{handNameLabel}</small>}
          {handName}
        </strong>
        {(() => {
          const activeStat = !isResolving || !scoreEvent
            ? "idle"
            : scoreEvent.operation === "multiply-score"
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
        <output className={`mobile-run-rail-preview-total${!isPlaying ? " is-idle-hidden" : ""}${isTransferring ? " is-transferring" : ""}${finalScoreRevealed && isResolving ? " is-final-pop" : ""}`}>
          <span>{totalLabel}</span>
          <strong>{finalScoreRevealed ? visibleHandScore.toLocaleString() : isPlaying ? "—" : "\u00a0"}</strong>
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

      <section className="mobile-run-rail-lower" aria-label="런 자원과 메뉴">
        <div className="mobile-run-rail-lower-stats">
          <dl className="mobile-run-rail-resources" aria-label="남은 게임 자원">
            <div>
              <dt>점화</dt>
              <dd><Counter value={run.handsLeft} key={run.runId} /></dd>
            </div>
            <div className="rp-resource-discard">
              <dt>배출</dt>
              <dd><Counter value={discardsLeft} key={run.runId} /></dd>
            </div>
          </dl>

          <section className="mobile-run-rail-wallet" aria-label="보유 코인">
            <span>보유 금액</span>
            <strong><MoneyCounter value={run.coins} onTick={onCoinTick} key={run.runId} /></strong>
          </section>
        </div>

        <div className="mobile-run-rail-lower-actions">
          <nav className="mobile-run-rail-tools rail-tools-trio" aria-label="게임 도구">
            <button type="button" className="rail-tool-primary" onClick={onOpenDeckInspector}>
              <span aria-hidden="true">▤</span><b>런 정보</b>
            </button>
            <button type="button" className="rail-tool-mini" onClick={onOpenHandGuide} aria-label="패턴 보기">
              <span aria-hidden="true">♠</span><b>패턴</b>
            </button>
            <button type="button" className="rail-tool-primary rail-tool-settings" onClick={onOpenSettings}>
              <span aria-hidden="true">⚙</span><b>옵션</b>
            </button>
          </nav>
        </div>
      </section>

      {bossPopover && (overlayHost ? createPortal(bossPopover, overlayHost) : bossPopover)}
    </aside>
  );
}
