"use client";

import { bossForStage } from "../../lib/game/bosses";
import { targetFor } from "../../lib/game/decks";
import { isEndless } from "../../lib/game/engine";
import {
  ROUND_INFO,
  ROUND_ORDER,
  roundsUntilBoss as countRounds,
} from "../../lib/game/constants";
import type { RunState } from "../../lib/game/types";

export interface RouteTrackProps {
  readonly run: RunState;
  readonly hideBossLine?: boolean;
  readonly bossExpanded?: boolean;
  readonly onBossClick?: () => void;
}

function PixelSkull({ className }: { readonly className?: string }) {
  return (
    <svg
      className={className}
      width="11"
      height="11"
      viewBox="0 0 9 9"
      shapeRendering="crispEdges"
      aria-hidden="true"
    >
      <path
        fill="currentColor"
        d="M2 0h5v1h1v1h1v4H8v1H7v2H6V7H5v2H4V7H3v2H2V7H1V6H0V2h1V1h1V0zm0 3v2h2V3H2zm3 0v2h2V3H5z"
      />
    </svg>
  );
}

export function RouteTrack({
  run,
  hideBossLine = false,
  bossExpanded = false,
  onBossClick,
}: RouteTrackProps) {
  const currentIdx = ROUND_ORDER.indexOf(run.round);
  const stageBoss = bossForStage(run, run.ante);
  const stageBossTarget = targetFor(run, run.ante, "boss");
  const roundsUntilBoss = countRounds(run.round);
  const stageLabel = `STAGE ${run.ante}${isEndless(run) ? "/∞" : "/5"}`;
  const bossCountdown = roundsUntilBoss === 0 ? "보스전!" : `보스까지 ${roundsUntilBoss}라운드`;

  return (
    <section
      className={`route-track${run.round === "boss" ? " is-boss" : ""}`}
      aria-label={`${stageLabel} 진행도 · ${bossCountdown}`}
    >
      <div className="route-track__top">
        <strong className="route-track__stage">{stageLabel}</strong>
        <span className={`route-track__countdown${roundsUntilBoss === 0 ? " is-boss" : ""}`}>
          {bossCountdown}
        </span>
      </div>

      <ol className="route-track__nodes" aria-label="스테이지 라운드 경로">
        {ROUND_ORDER.map((roundType, idx) => {
          const state = idx < currentIdx ? "done" : idx === currentIdx ? "current" : "upcoming";
          const isBoss = roundType === "boss";
          const shortLabel = ROUND_INFO[roundType].name;
          const ariaName = isBoss && stageBoss
            ? `${stageBoss.bossName} (${ROUND_INFO.boss.name})`
            : ROUND_INFO[roundType].name;
          return (
            <li
              key={roundType}
              className={`route-track__node is-${state}${isBoss ? " is-boss-node" : ""}`}
              aria-current={state === "current" ? "step" : undefined}
              title={ariaName}
            >
              <span className="route-track__dot" aria-hidden="true">
                {state === "done" ? "✓" : isBoss ? <PixelSkull className="route-track__skull-svg" /> : idx + 1}
              </span>
              <span className="route-track__label">{shortLabel}</span>
            </li>
          );
        })}
      </ol>

      {stageBoss && !hideBossLine && (
        <button
          type="button"
          className="route-track__boss-line"
          aria-expanded={bossExpanded}
          aria-label={`보스 ${stageBoss.bossName} 상세 보기`}
          title={`${stageBoss.bossName} · ${stageBoss.description} (목표 ✦${stageBossTarget.toLocaleString()})`}
          onClick={onBossClick}
        >
          <PixelSkull className="route-track__boss-skull" />
          <strong className="route-track__boss-name">{stageBoss.bossName}</strong>
          <span className="route-track__boss-sep" aria-hidden="true">·</span>
          <span className="route-track__boss-title">{stageBoss.title}</span>
        </button>
      )}
    </section>
  );
}
