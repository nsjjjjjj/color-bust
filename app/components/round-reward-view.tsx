"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { ROUND_INFO } from "../../lib/game/constants";
import type { BossRewardChoice } from "../../lib/game/engine";
import { TROPHY_COINS, TROPHY_SLOTS, trophyInfo } from "../../lib/game/trophies";
import type { RoundReward, RunState } from "../../lib/game/types";
import { flyToken } from "../fx/flights";
import { BossPortrait } from "./route-art";

type RewardLine = {
  readonly id: string;
  readonly label: string;
  readonly value: number;
  readonly symbol: string;
  readonly negative?: boolean;
};

export interface RoundRewardViewProps {
  readonly run: RunState;
  /** Defaults to run.pendingReward while the engine is in the reward phase. */
  readonly reward?: RoundReward | null;
  readonly claiming?: boolean;
  readonly onTick?: (step: number) => void;
  readonly onClaim: (choice: BossRewardChoice, dropTrophy: number) => void;
}

/** Receipts already built once won't replay if the view remounts. */
let playedReceipt = "";

const INITIAL_DELAY_MS = 140;
const LINE_STAGGER_MS = 170;
const TYPE_MS = 95;
const DOTS_START_MS = 70;
const COINS_START_MS = 120;
const COIN_STEP_MS = 28;
const MAX_COIN_MARKS = 6;
const BUTTON_COUNT_MS = 260;

function isReducedMotion(): boolean {
  if (typeof window === "undefined") return false;
  return (
    Boolean(document.querySelector(".app-shell.reduced-motion"))
    || window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

export function RoundRewardView({
  run,
  reward = run.pendingReward ?? null,
  claiming = false,
  onTick,
  onClaim,
}: RoundRewardViewProps) {
  const [bossChoice, setBossChoice] = useState<BossRewardChoice>("trophy");
  const [dropTrophy, setDropTrophy] = useState(0);
  const claimBtnRef = useRef<HTMLButtonElement>(null);
  const hurriedRef = useRef(false);
  const onTickRef = useRef(onTick);
  useEffect(() => {
    onTickRef.current = onTick;
  }, [onTick]);

  const receiptKey = reward
    ? `${run.runId}:${run.roundNumber}:${reward.total}:${reward.baseCoins}:${reward.incomeCut ?? 0}`
    : "";

  const lines = useMemo<readonly RewardLine[]>(() => {
    if (!reward) return [];
    const roundLabel = ROUND_INFO[run.round].name;
    const overflowCount = reward.overflow?.length ?? 0;
    const allLines: RewardLine[] = [
      {
        id: "base",
        label: `${roundLabel} 기본 보상`,
        value: reward.baseCoins,
        symbol: "✓",
      },
      {
        id: "hands",
        label: "남은 점화",
        value: reward.handBonus,
        symbol: "점",
      },
      {
        id: "reserve",
        label: "이자",
        value: reward.reserveBonus,
        symbol: "¢",
      },
      {
        id: "mods",
        label: "코어 수입",
        value: reward.modIncome,
        symbol: "코",
      },
      ...(overflowCount > 0
        ? [{
            id: "overflow",
            label: `오버플로우 결정 (${overflowCount}쌍)`,
            value: overflowCount,
            symbol: "◆",
          }]
        : []),
      ...(reward.tagBonus
        ? [{
            id: "bounty",
            label: "보스 현상금",
            value: reward.tagBonus,
            symbol: "★",
          }]
        : []),
    ];
    const positive = allLines.filter((line) => line.value > 0);
    if (reward.incomeCut && reward.incomeCut > 0) {
      positive.push({
        id: "income-cut",
        label: "수입 절반",
        value: reward.incomeCut,
        symbol: "−",
        negative: true,
      });
    }
    return positive;
  }, [reward, run.round]);

  const trophy = reward?.trophy ?? null;
  const trophyDetails = trophy ? trophyInfo(trophy) : null;
  const trophyCoins = reward?.trophyCoins ?? TROPHY_COINS;
  const effectiveTotal = (reward?.total ?? 0) + (trophy && bossChoice === "coins" ? trophyCoins : 0);
  const crowded = trophy && bossChoice === "trophy" && (run.trophies?.length ?? 0) >= TROPHY_SLOTS ? run.trophies ?? [] : [];

  const totalDurationMs = useMemo(() => {
    if (lines.length === 0) return INITIAL_DELAY_MS + BUTTON_COUNT_MS;
    const lastIndex = lines.length - 1;
    const lastMarks = Math.min(MAX_COIN_MARKS, Math.max(1, lines[lastIndex].value));
    const lastLineEnd = INITIAL_DELAY_MS + lastIndex * LINE_STAGGER_MS + COINS_START_MS + lastMarks * COIN_STEP_MS + 70;
    return lastLineEnd + BUTTON_COUNT_MS;
  }, [lines]);

  const buttonStartMs = totalDurationMs - BUTTON_COUNT_MS;

  const skipImmediately = !reward || playedReceipt === receiptKey || isReducedMotion();
  const [elapsedMs, setElapsedMs] = useState<number>(() => (skipImmediately ? totalDurationMs : 0));
  const [finished, setFinished] = useState<boolean>(() => skipImmediately);

  const finishNow = useCallback(() => {
    if (receiptKey) playedReceipt = receiptKey;
    setElapsedMs(totalDurationMs);
    setFinished(true);
  }, [receiptKey, totalDurationMs]);

  useEffect(() => {
    if (!reward || finished) return;
    let frameId = 0;
    let startedAt: number | null = null;
    let lastTickStep = -1;

    const tickThresholds: number[] = [];
    lines.forEach((line, index) => {
      const base = INITIAL_DELAY_MS + index * LINE_STAGGER_MS;
      tickThresholds.push(base + 10);
      const marks = Math.min(MAX_COIN_MARKS, Math.max(1, line.value));
      for (let m = 0; m < marks; m += 1) {
        tickThresholds.push(base + COINS_START_MS + m * COIN_STEP_MS);
      }
    });
    tickThresholds.push(buttonStartMs);

    const step = (now: number) => {
      startedAt ??= now;
      const elapsed = now - startedAt;

      while (lastTickStep + 1 < tickThresholds.length && elapsed >= tickThresholds[lastTickStep + 1]) {
        lastTickStep += 1;
        onTickRef.current?.(lastTickStep);
      }

      if (elapsed >= totalDurationMs) {
        if (receiptKey) playedReceipt = receiptKey;
        setElapsedMs(totalDurationMs);
        setFinished(true);
        return;
      }
      setElapsedMs(elapsed);
      frameId = window.requestAnimationFrame(step);
    };

    frameId = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(frameId);
  }, [buttonStartMs, finished, lines, receiptKey, reward, totalDurationMs]);

  useEffect(() => {
    if (finished || !reward) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      finishNow();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [finishNow, finished, reward]);

  const handleClaim = () => {
    // The tap that hurried the receipt along must not also take the reward.
    if (hurriedRef.current) {
      hurriedRef.current = false;
      return;
    }
    if (!finished) {
      finishNow();
      return;
    }
    const wallet = document.querySelector(".mobile-run-rail-wallet");
    const button = claimBtnRef.current;
    if (button && wallet) {
      const tokenCount = Math.min(8, Math.max(1, effectiveTotal));
      for (let i = 0; i < tokenCount; i += 1) {
        flyToken("¢", button, wallet, {
          delay: i * 42,
          duration: 300,
          arc: 22 + (i % 3) * 12,
        });
      }
    }
    onClaim(bossChoice, dropTrophy);
  };

  if (!reward) {
    return (
      <section className="rf-reward" aria-label="라운드 보상 정산">
        <div className="rf-reward__panel is-empty">
          <p role="status">정산할 보상이 없습니다.</p>
        </div>
      </section>
    );
  }

  const buttonReady = finished || elapsedMs >= buttonStartMs;
  const buttonProgress = finished
    ? 1
    : buttonReady
      ? Math.min(1, (elapsedMs - buttonStartMs) / Math.max(1, BUTTON_COUNT_MS))
      : 0;
  const displayedTotal = Math.round(effectiveTotal * (1 - (1 - buttonProgress) ** 2));

  const claimFullText = claiming
    ? "수령 중..."
    : trophy && bossChoice === "trophy"
      ? `+${effectiveTotal}¢ + 전리품 수령`
      : `+${effectiveTotal}¢ 수령`;
  const claimDisplayText = claiming
    ? "수령 중..."
    : trophy && bossChoice === "trophy"
      ? `+${displayedTotal}¢ + 전리품 수령`
      : `+${displayedTotal}¢ 수령`;

  return (
    <section
      className="rf-reward"
      aria-label="라운드 보상 정산"
      onPointerDown={() => {
        hurriedRef.current = !buttonReady;
        if (!finished) finishNow();
      }}
    >
      <div className={`rf-reward__panel${trophy ? " has-trophy" : ""}`}>
        <button
          ref={claimBtnRef}
          type="button"
          className={`rf-reward__claim${buttonReady ? " is-shown" : " is-waiting"}`}
          disabled={claiming}
          aria-busy={claiming}
          aria-label={claimFullText}
          onClick={handleClaim}
        >
          <span aria-hidden="true">{claimDisplayText}</span>
        </button>

        <ol className="rf-reward__ledger" aria-label="라운드 보상 상세">
          {lines.map((line, index) => {
            const lineStart = INITIAL_DELAY_MS + index * LINE_STAGGER_MS;
            const local = finished ? 9999 : elapsedMs - lineStart;
            const visible = finished || local >= 0;
            const typedCount = finished
              ? line.label.length
              : visible
                ? Math.min(line.label.length, Math.max(1, Math.ceil((local / TYPE_MS) * line.label.length)))
                : 0;
            const dotsShown = finished || local >= DOTS_START_MS;
            const marksTotal = Math.min(MAX_COIN_MARKS, Math.max(1, line.value));
            const coinsElapsed = local - COINS_START_MS;
            const marksShown = finished
              ? marksTotal
              : coinsElapsed >= 0
                ? Math.min(marksTotal, Math.floor(coinsElapsed / COIN_STEP_MS) + 1)
                : 0;
            const numberShown = finished || coinsElapsed >= marksTotal * COIN_STEP_MS + 25;
            const sign = line.negative ? "−" : "+";

            return (
              <li
                className={`rf-reward__line${line.id === "overflow" ? " is-overflow" : ""}${line.negative ? " is-cut" : ""}${visible ? " is-visible" : " is-pending"}`}
                key={line.id}
              >
                <span className="dm-sr-only">
                  {line.label} {line.negative ? `마이너스 ${line.value}` : `플러스 ${line.value}`}코인
                </span>
                <span className="rf-reward__line-icon" aria-hidden="true">{line.symbol}</span>
                <b className="rf-reward__line-label" aria-hidden="true">
                  {line.label.slice(0, typedCount)}
                </b>
                <span className={`rf-reward__dots${dotsShown ? " is-drawn" : ""}`} aria-hidden="true" />
                <output className="rf-reward__line-val" aria-hidden="true">
                  {marksShown > 0 && (
                    <span className="rf-reward__coin-pips">
                      {Array.from({ length: marksShown }, (_, pip) => (
                        <i className="rf-reward__coin-pip" key={pip}>¢</i>
                      ))}
                    </span>
                  )}
                  <span className={`rf-reward__line-num${numberShown ? " is-shown" : ""}`}>
                    {sign}{line.value}¢
                  </span>
                </output>
              </li>
            );
          })}
        </ol>

        {trophy && trophyDetails && (
          <section className="rp-trophy-choice rf-reward__trophy" aria-label="보스 전리품 선택">
            <header className="rp-trophy-choice__head">
              <span>보스 전리품 선택</span>
              <small>둘 중 하나 선택</small>
            </header>
            <div className="rp-trophy-choice__grid" role="radiogroup" aria-label="전리품 또는 코인 선택">
              <button
                type="button"
                role="radio"
                aria-checked={bossChoice === "trophy"}
                className={`rp-trophy-option is-trophy${bossChoice === "trophy" ? " is-selected" : ""}`}
                onClick={() => setBossChoice("trophy")}
              >
                <span className="rp-trophy-option__art" aria-hidden="true">
                  <BossPortrait bossId={trophy.bossId} className="rp-trophy-option__portrait" />
                </span>
                <span className="rp-trophy-option__copy">
                  <em className="rp-trophy-option__tag">전리품</em>
                  <strong>{trophyDetails.name}</strong>
                  <small>{trophyDetails.description}</small>
                </span>
                <i className="rp-trophy-option__mark" aria-hidden="true">
                  {bossChoice === "trophy" ? "✓" : ""}
                </i>
              </button>

              <button
                type="button"
                role="radio"
                aria-checked={bossChoice === "coins"}
                className={`rp-trophy-option is-sell${bossChoice === "coins" ? " is-selected" : ""}`}
                onClick={() => setBossChoice("coins")}
              >
                <span className="rp-trophy-option__coin" aria-hidden="true">
                  <b>+{trophyCoins}¢</b>
                </span>
                <span className="rp-trophy-option__copy">
                  <em className="rp-trophy-option__tag">매각</em>
                  <strong>+{trophyCoins}¢</strong>
                  <small>전리품 대신 코인 획득</small>
                </span>
                <i className="rp-trophy-option__mark" aria-hidden="true">
                  {bossChoice === "coins" ? "✓" : ""}
                </i>
              </button>
            </div>
            {crowded.length > 0 && (
              <div className="rp-trophy-evict" role="radiogroup" aria-label="버릴 전리품 선택">
                <span className="rp-trophy-evict__title">버릴 전리품</span>
                {crowded.map((held, index) => {
                  const { name, description } = trophyInfo(held);
                  return (
                    <button
                      type="button"
                      role="radio"
                      aria-checked={dropTrophy === index}
                      className="rp-trophy-evict__option"
                      key={`${held.bossId}-${index}`}
                      onClick={() => setDropTrophy(index)}
                    >
                      <BossPortrait bossId={held.bossId} className="rp-trophy-evict__portrait" />
                      <span><b>{name}</b><small>{description}</small></span>
                      <em>{dropTrophy === index ? "버림" : "보관"}</em>
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        )}
      </div>
    </section>
  );
}
