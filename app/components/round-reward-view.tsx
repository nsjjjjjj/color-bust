"use client";

import { useEffect, useState } from "react";

import { ROUND_INFO } from "../../lib/game/constants";
import type { BossRewardChoice } from "../../lib/game/engine";
import { TROPHY_COINS, trophyInfo } from "../../lib/game/trophies";
import type { RoundReward, RunState } from "../../lib/game/types";
import { ClearBadgePixelArt } from "./pixel-art";
import { BossPortrait } from "./route-art";

type RewardLine = {
  readonly id: string;
  readonly label: string;
  readonly description: string;
  readonly value: number;
  readonly symbol: string;
};

export interface RoundRewardViewProps {
  readonly run: RunState;
  /** Defaults to run.pendingReward while the engine is in the reward phase. */
  readonly reward?: RoundReward | null;
  readonly notice?: string;
  readonly claiming?: boolean;
  readonly onClaim: (choice: BossRewardChoice) => void;
}

export function RoundRewardView({
  run,
  reward = run.pendingReward ?? null,
  notice = "",
  claiming = false,
  onClaim,
}: RoundRewardViewProps) {
  const [bossChoice, setBossChoice] = useState<BossRewardChoice>("trophy");

  useEffect(() => {
    setBossChoice("trophy");
  }, [run.runId, run.roundNumber, reward?.trophy?.bossId]);

  if (!reward) {
    return (
      <main className="dm-reward" aria-labelledby="dm-reward-title">
        <section className="dm-reward__card is-empty">
          <span>REWARD SIGNAL LOST</span>
          <h1 id="dm-reward-title">정산할 보상이 없습니다</h1>
          <p role="status">런 상태를 다시 확인해주세요.</p>
        </section>
      </main>
    );
  }

  const roundLabel = ROUND_INFO[run.round].name;
  const overflowCount = reward.overflow?.length ?? 0;
  const trophy = reward.trophy ?? null;
  const trophyDetails = trophy ? trophyInfo(trophy) : null;
  const trophyCoins = reward.trophyCoins ?? TROPHY_COINS;
  const effectiveTotal = reward.total + (trophy && bossChoice === "coins" ? trophyCoins : 0);

  const lines: readonly RewardLine[] = [
    {
      id: "base",
      label: "TARGET CLEAR",
      description: `${roundLabel} 기본 보상`,
      value: reward.baseCoins,
      symbol: "✓",
    },
    {
      id: "hands",
      label: "HAND BONUS",
      description: "남겨둔 핸드 보너스",
      value: reward.handBonus,
      symbol: "H",
    },
    {
      id: "reserve",
      label: "RESERVE",
      description: "보유 금액 예비금 보너스",
      value: reward.reserveBonus,
      symbol: "R",
    },
    {
      id: "mods",
      label: "코어 수입",
      description: "장착 코어가 생성한 수입",
      value: reward.modIncome,
      symbol: "M",
    },
    ...(overflowCount > 0
      ? [{
          id: "overflow",
          label: "오버플로우 결정",
          description: `남은 원소 ${overflowCount}쌍 충돌`,
          value: overflowCount,
          symbol: "◆",
        }]
      : []),
    ...(reward.tagBonus
      ? [{
          id: "bounty",
          label: "현상금",
          description: "보스 처치 현상금 보너스",
          value: reward.tagBonus,
          symbol: "★",
        }]
      : []),
  ];
  const destination = reward.nextPhase === "won" ? "결과 확인" : "보급소 입장";
  const roundMoment = [...(run.stats.mayhemMoments ?? [])]
    .reverse()
    .find((moment) => moment.ante === run.ante && moment.round === run.round);

  return (
    <main className="dm-reward" aria-labelledby="dm-reward-title">
      <div className="dm-reward__backdrop" aria-hidden="true">
        <i /><i /><i /><i />
      </div>
      <section className={`dm-reward__card${trophy ? " has-trophy" : ""}`}>
        <header className="dm-reward__header">
          <div className="dm-reward__clear-mark" aria-hidden="true">
            <ClearBadgePixelArt />
          </div>
          <div className="dm-reward__header-copy">
            <span>STAGE {run.ante} · {roundLabel}</span>
            <h1 id="dm-reward-title">TARGET CLEARED</h1>
            <p>획득한 코인을 확인하고 직접 지갑에 수령하세요.</p>
          </div>
        </header>

        <div className="dm-reward__wallets" aria-label="보상 전후 지갑">
          <div>
            <span>현재 지갑</span>
            <strong>{run.coins}¢</strong>
          </div>
          <span className="dm-reward__wallet-arrow" aria-hidden="true">→</span>
          <div className="is-after">
            <span>수령 후</span>
            <strong>{run.coins + effectiveTotal}¢</strong>
          </div>
        </div>

        <ol className="dm-reward__ledger" aria-label="라운드 보상 상세">
          {lines.map((line, index) => (
            <li
              className={`dm-reward__line${line.id === "overflow" ? " is-overflow" : ""}`}
              data-zero={line.value === 0 || undefined}
              style={{ animationDelay: `${index * 75}ms` }}
              key={line.id}
            >
              <span className="dm-reward__line-icon" aria-hidden="true">{line.symbol}</span>
              <span className="dm-reward__line-copy">
                <b>{line.label}</b>
                <small>{line.description}</small>
              </span>
              <output aria-label={`${line.description} ${line.value}코인`}>
                +{line.value}¢
              </output>
            </li>
          ))}
        </ol>

        {trophy && trophyDetails && (
          <section className="rp-trophy-choice" aria-label="보스 전리품 선택">
            <header className="rp-trophy-choice__head">
              <span>보스 전리품 선택</span>
              <small>둘 중 하나를 고른 뒤 수령하세요</small>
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
                  <em className="rp-trophy-option__tag">전리품 획득</em>
                  <strong>{trophyDetails.name}</strong>
                  <small>{trophyDetails.description}</small>
                </span>
                <i className="rp-trophy-option__mark" aria-hidden="true">
                  {bossChoice === "trophy" ? "선택" : ""}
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
                  <em className="rp-trophy-option__tag">전리품 매각</em>
                  <strong>+{trophyCoins}¢ 즉시 수령</strong>
                  <small>전리품 대신 보너스 코인을 받습니다</small>
                </span>
                <i className="rp-trophy-option__mark" aria-hidden="true">
                  {bossChoice === "coins" ? "선택" : ""}
                </i>
              </button>
            </div>
          </section>
        )}

        <section className="dm-reward__total" aria-label={`총 보상 ${effectiveTotal}코인`}>
          <div>
            <span>TOTAL PAYOUT</span>
            <small>{trophy && bossChoice === "trophy" ? "이번 라운드 총 획득 + 보스 전리품" : "이번 라운드 총 획득"}</small>
          </div>
          <output>+{effectiveTotal}¢</output>
        </section>

        {roundMoment && (
          <section className="dm-reward__mayhem-spotlight" aria-label="촉매 카드 활약 기록">
            <div className="dm-reward__mayhem-copy">
              <span>최고의 촉매</span>
              <strong>
                “{roundMoment.cardName}”
                {roundMoment.wasBoss ? " 덕분에 보스 클리어!" : " 덕분에 라운드 돌파!"}
              </strong>
              <small>
                {roundMoment.handName}에서 {roundMoment.scoreGain >= 0 ? `+${roundMoment.scoreGain.toLocaleString()}점 증폭` : `${roundMoment.scoreAfter.toLocaleString()}점 확정`}
              </small>
            </div>
          </section>
        )}

        <p className="dm-reward__notice" role="status" aria-live="polite">
          {notice || "보상은 수령 버튼을 누른 뒤 지갑에 반영됩니다."}
        </p>

        <button
          type="button"
          className="dm-reward__claim"
          disabled={claiming}
          aria-busy={claiming}
          onClick={() => onClaim(bossChoice)}
        >
          <span>
            {claiming
              ? "코인 전송 중"
              : trophy && bossChoice === "trophy"
                ? `+${effectiveTotal}¢ + 전리품 수령`
                : `+${effectiveTotal}¢ 수령`}
          </span>
          <strong>{claiming ? "잠시만 기다려주세요" : `${destination} →`}</strong>
        </button>
      </section>
    </main>
  );
}
