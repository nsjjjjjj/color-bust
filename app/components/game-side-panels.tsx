"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { bossForStage } from "../../lib/game/bosses";
import {
  HANDS_PER_ROUND,
  ROUND_INFO,
  ROUND_ORDER,
  ROUND_REWARDS,
  roundAfter,
  roundsUntilBoss,
} from "../../lib/game/constants";
import { deckOf, targetFor } from "../../lib/game/decks";
import { isEndless } from "../../lib/game/engine";
import { RESERVE_BONUS_STEP } from "../../lib/game/garage-config";
import type { ScoreEvent } from "../../lib/game/score-events";
import type { RunState, ScoreBreakdown } from "../../lib/game/types";
import { rulesOf } from "../../lib/game/vouchers";
import { blowTier } from "../../lib/ui/dial";
import { Counter, MoneyCounter } from "./counter";
import { BossPortrait } from "./route-art";
import { Lamps, MixPipes, OutputDial, shortNumber } from "./reactor-gauges";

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

const Skull = () => (
  <svg className="rg-skull" viewBox="0 0 9 9" shapeRendering="crispEdges" aria-hidden="true">
    <path fill="currentColor" d="M2 0h5v1h1v1h1v4H8v1H7v2H6V7H5v2H4V7H3v2H2V7H1V6H0V2h1V1h1V0zm0 3v2h2V3H2zm3 0v2h2V3H5z" />
  </svg>
);

/** The notice plate: where the stage stands, which boss waits, and what this phase asks for. */
function StagePlate({ phase, run, bossExpanded, onBossClick }: {
  readonly phase: RunFramePhase;
  readonly run: RunState;
  readonly bossExpanded: boolean;
  readonly onBossClick: () => void;
}) {
  // The counter already sells for the round after this one.
  const inShop = phase === "shop";
  const after = roundAfter(run.round);
  const round = inShop ? after.round : run.round;
  const ante = run.ante + Number(inShop && after.newStage);
  const boss = bossForStage(run, ante);
  const left = roundsUntilBoss(round);
  const at = ROUND_ORDER.indexOf(round);
  const fighting = phase === "playing" && round === "boss";
  const rules = rulesOf(run);
  return (
    <section className={`rg-plate rg-stage${left === 0 ? " is-boss" : ""}`} aria-labelledby="rail-stage-title">
      <div className="rg-stage-top">
        <strong>STAGE {ante}{isEndless(run) ? "/∞" : "/5"}</strong>
        <span className={left === 0 ? "is-boss" : undefined}>{left === 0 ? "보스전!" : `보스까지 ${left}라운드`}</span>
      </div>
      <ol className="rg-steps" aria-label="스테이지 라운드 경로">
        {ROUND_ORDER.map((type, index) => (
          <li
            key={type}
            className={index < at ? "is-done" : index === at ? "is-current" : undefined}
            aria-current={index === at ? "step" : undefined}
            title={type === "boss" ? boss.bossName : ROUND_INFO[type].name}
          >
            <span aria-hidden="true">{type === "boss" ? <Skull /> : index < at ? "✓" : index + 1}</span>
            {index === at && <b>{ROUND_INFO[type].name}</b>}
          </li>
        ))}
      </ol>
      <div className="rg-stage-note" key={`${phase}:${run.ante}:${run.round}`}>
        <h2 id="rail-stage-title" className={phase === "playing" ? "dm-sr-only" : undefined}>
          {phase === "select" ? "다음 라운드를 고르세요" : phase === "reward" ? "목표 달성!" : inShop ? "연료 보급소" : ROUND_INFO[round].name}
        </h2>
        {phase === "playing" && <p><span>클리어 보상</span><b>{ROUND_REWARDS[round]}¢ + 남은 점화</b></p>}
        {inShop && <p><span>이자 <small>최대 {rules.reserveCap}¢</small></span><b>+{Math.min(rules.reserveCap, Math.floor(run.coins / RESERVE_BONUS_STEP))}¢</b></p>}
        {inShop && <p><span>다음 목표</span><b>{targetFor(run, ante, round).toLocaleString()}</b></p>}
      </div>
      <button
        type="button"
        className="rg-boss"
        aria-expanded={bossExpanded}
        aria-label={`보스 ${boss.bossName} 상세 보기`}
        title={`${boss.bossName} · ${boss.description}`}
        onClick={onBossClick}
      >
        <Skull />
        <strong>{boss.bossName}</strong>
        <span>{fighting ? boss.description : boss.title}</span>
      </button>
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
  const stageBoss = bossForStage(run, run.ante + Number(phase === "shop" && roundAfter(run.round).newStage));
  const isPlaying = phase === "playing";

  useEffect(() => {
    if (!bossDetailOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as HTMLElement | null;
      if (!target?.closest(".rf-boss-popover, .rg-boss")) {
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
  const share = isPlaying && run.target > 0 ? visibleRoundScore / run.target : 0;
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
  // The sum climbs with every step, then runs out into the round's output down to nothing.
  const climbing = isPlaying && isResolving && calculationStarted;
  const climbedTotal = Math.round(useRollingNumber(climbing ? scoreEvent?.currentTotal ?? 0 : 0, climbing, 165));
  const visibleHandScore = isTransferring
    ? transferRemainingScore ?? visibleBreakdown?.total ?? 0
    : scorePhase === "discarding"
      ? 0
      : climbedTotal;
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
    ? "노심 대기"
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
          <small>STAGE {run.ante + Number(phase === "shop" && roundAfter(run.round).newStage)} BOSS</small>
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
  const heatHit = activeStat === "mult" || activeStat === "xmult";
  const flaming = calculationStarted && (
    scoreTier === "mega"
    || scoreTier === "overkill"
    || activeStat === "xmult"
    || activeStat === "final"
    || multiplier >= 8
  );

  return (
    <aside
      className="mobile-run-rail game-left-rail pixel-panel"
      data-score-phase={scorePhase}
      data-frame-phase={phase}
      aria-label="현재 라운드 정보와 게임 도구"
    >
      <div className={`rg${isPlaying ? "" : " is-idle"}`}>
        <StagePlate phase={phase} run={run} bossExpanded={bossDetailOpen} onBossClick={toggleBossDetail} />

        <section className={`rg-plate rg-output${isTransferring ? " is-receiving" : ""}`} aria-label="현재 라운드 출력">
          <div className="rg-head">
            <span>라운드 출력</span>
            {isPlaying && <b>목표 {run.target >= 1e7 ? shortNumber(run.target) : run.target.toLocaleString()}</b>}
          </div>
          <OutputDial share={share} goal={isPlaying ? run.target : 0} />
          <div className="rg-readout">
            <strong data-long={visibleRoundScore >= 1e6 ? 2 : visibleRoundScore >= 1e4 ? 1 : undefined}>{visibleRoundScore.toLocaleString()}</strong>
            <small>{isPlaying ? `${Math.floor(share * 100).toLocaleString()}%` : "대기"}</small>
          </div>
          <progress className="dm-sr-only" max={100} value={Math.min(100, share * 100)} aria-label={`목표 출력 진행률 ${Math.floor(share * 100)}%`} />
        </section>

        <section className={`rg-plate rg-mix is-tier-${scoreTier}${flaming ? " is-flaming" : ""}`} aria-label="선택 또는 제출한 점화 결과">
          <div className="rg-head rg-hand">
            <strong>{handNameLabel && <small>{handNameLabel}</small>}{handName}</strong>
            <output className={`rg-total${scoreEvent?.type === "final-score" ? " is-final" : ""}`} aria-label={totalLabel}>
              {(climbing || isTransferring || scorePhase === "discarding") && (
                <b data-long={visibleHandScore >= 1e7 ? 2 : visibleHandScore >= 1e5 ? 1 : undefined} data-heat={blowTier(visibleHandScore, run.target) || undefined}>{visibleHandScore.toLocaleString()}</b>
              )}
            </output>
          </div>
          <MixPipes fuel={calculationStarted ? animatedChips : 0} heat={calculationStarted ? animatedMultiplier : 0} />
          <div className="rg-pair">
            <div className={`rg-fuel${activeStat === "chips" ? " is-hit" : ""}`}>
              <span>연료</span>
              <strong key={activeStat === "chips" ? `chips-${scoreEvent?.id}` : "steady"}>{calculationStarted ? animatedChips.toLocaleString() : "—"}</strong>
            </div>
            <b aria-hidden="true">×</b>
            <div className={`rg-heat${heatHit ? " is-hit" : ""}`}>
              <span>온도</span>
              <strong key={heatHit ? `mult-${scoreEvent?.id}` : "steady"}>{calculationStarted ? formatMultiplier(animatedMultiplier) : "—"}</strong>
            </div>
          </div>
          <span className="dm-sr-only" role="status" aria-live="polite">{previewAnnouncement}</span>
        </section>

        <div className="rg-stock">
          <dl className="rg-plate rg-turns" aria-label="남은 게임 자원">
            <div>
              <dt>점화</dt>
              <dd><Counter value={run.handsLeft} key={run.runId} /></dd>
              <Lamps kind="ignite" left={run.handsLeft} rack={HANDS_PER_ROUND} />
            </div>
            <div>
              <dt>배출</dt>
              <dd><Counter value={discardsLeft} key={run.runId} /></dd>
              <Lamps kind="vent" left={discardsLeft} rack={deckOf(run).discards} />
            </div>
          </dl>
          <section className="rg-plate rg-wallet" aria-label="보유 코인">
            <span><i>보유 </i>금액</span>
            <strong data-long={run.coins >= 1000 || undefined}><MoneyCounter value={run.coins} onTick={onCoinTick} key={run.runId} /></strong>
          </section>
        </div>

        <nav className="rg-switches" aria-label="게임 도구">
          <button type="button" onClick={onOpenDeckInspector}>런 정보</button>
          <button type="button" onClick={onOpenHandGuide} aria-label="패턴 보기">패턴</button>
          <button type="button" onClick={onOpenSettings}>옵션</button>
        </nav>
      </div>

      {bossPopover && (overlayHost ? createPortal(bossPopover, overlayHost) : bossPopover)}
    </aside>
  );
}
