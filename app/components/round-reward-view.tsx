"use client";

import { useState } from "react";

import { ROUND_INFO } from "../../lib/game/constants";
import type { BossRewardChoice } from "../../lib/game/engine";
import { TROPHY_COINS, trophyInfo } from "../../lib/game/trophies";
import type { RoundReward, RunState } from "../../lib/game/types";
import { BossPortrait } from "./route-art";

type RewardLine = {
  readonly id: string;
  readonly label: string;
  readonly value: number;
  readonly symbol: string;
};

export interface RoundRewardViewProps {
  readonly run: RunState;
  /** Defaults to run.pendingReward while the engine is in the reward phase. */
  readonly reward?: RoundReward | null;
  readonly claiming?: boolean;
  readonly onClaim: (choice: BossRewardChoice) => void;
}

export function RoundRewardView({
  run,
  reward = run.pendingReward ?? null,
  claiming = false,
  onClaim,
}: RoundRewardViewProps) {
  const [bossChoice, setBossChoice] = useState<BossRewardChoice>("trophy");

  if (!reward) {
    return (
      <section className="rf-reward" aria-label="라운드 보상 정산">
        <div className="rf-reward__panel is-empty">
          <p role="status">정산할 보상이 없습니다.</p>
        </div>
      </section>
    );
  }

  const roundLabel = ROUND_INFO[run.round].name;
  const overflowCount = reward.overflow?.length ?? 0;
  const trophy = reward.trophy ?? null;
  const trophyDetails = trophy ? trophyInfo(trophy) : null;
  const trophyCoins = reward.trophyCoins ?? TROPHY_COINS;
  const effectiveTotal = reward.total + (trophy && bossChoice === "coins" ? trophyCoins : 0);

  const allLines: readonly RewardLine[] = [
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

  const lines = allLines.filter((line) => line.value > 0);

  return (
    <section className="rf-reward" aria-label="라운드 보상 정산">
      <div className={`rf-reward__panel${trophy ? " has-trophy" : ""}`}>
        <button
          type="button"
          className="rf-reward__claim"
          disabled={claiming}
          aria-busy={claiming}
          onClick={() => onClaim(bossChoice)}
        >
          {claiming
            ? "수령 중..."
            : trophy && bossChoice === "trophy"
              ? `+${effectiveTotal}¢ + 전리품 수령`
              : `+${effectiveTotal}¢ 수령`}
        </button>

        <ol className="rf-reward__ledger" aria-label="라운드 보상 상세">
          {lines.map((line, index) => (
            <li
              className={`rf-reward__line${line.id === "overflow" ? " is-overflow" : ""}`}
              style={{ animationDelay: `${140 + index * 90}ms` }}
              key={line.id}
            >
              <span className="rf-reward__line-icon" aria-hidden="true">{line.symbol}</span>
              <b className="rf-reward__line-label">{line.label}</b>
              <span className="rf-reward__dots" aria-hidden="true" />
              <output className="rf-reward__line-val" aria-label={`${line.label} ${line.value}코인`}>
                +{line.value}¢
              </output>
            </li>
          ))}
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
          </section>
        )}
      </div>
    </section>
  );
}
