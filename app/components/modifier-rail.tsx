"use client";

import { useEffect, useId, useState, type ReactNode } from "react";

import { CATALYST_SLOTS, catalystBlock } from "../../lib/game/catalysts";
import type { CardColor, CatalystId, JokerInstance, RunState, ScoreBreakdown } from "../../lib/game/types";
import type { ScoreEvent } from "../../lib/game/score-events";
import { trophyInfo } from "../../lib/game/trophies";
import { rulesOf } from "../../lib/game/vouchers";
import { InfoCopy, catalystInfo, coreInfo, type CardInfo } from "./card-info";
import { BossPortrait } from "./route-art";

const COLOR_LABELS: Readonly<Record<CardColor, string>> = {
  red: "빨강",
  blue: "파랑",
  green: "초록",
  yellow: "노랑",
};

export interface ModifierRailProps {
  run: RunState;
  /** The hand currently resolving, or the most recently resolved hand. */
  breakdown?: ScoreBreakdown | null;
  scoreEvent?: ScoreEvent | null;
  /** Hand cards picked right now; some catalysts act on them. */
  selectedCount: number;
  locked: boolean;
  cueCatalyst: boolean;
  onUseCatalyst: (id: CatalystId) => void;
  className?: string;
}

function safeId(value: string): string {
  return value.replace(/[^a-zA-Z0-9_-]/g, "-");
}

function coreNote(core: JokerInstance): string | undefined {
  if (core.selectedColor) return `선택 색상: ${COLOR_LABELS[core.selectedColor]}`;
  return core.counter === undefined ? undefined : `연속 스택: ${core.counter}/5`;
}

function firedValue({ multiplierMode, multiplier, value, reward }: ScoreEvent): string {
  if (multiplierMode === "multiplicative" && multiplier) return `×${Number(multiplier.toFixed(2))}`;
  if (multiplierMode === "additive" && multiplier) return `온도 +${multiplier}`;
  if (value) return `연료 +${value}`;
  return reward ? `+${reward}¢` : "발동!";
}

function isFineHoverPointer(): boolean {
  return typeof window !== "undefined"
    && window.matchMedia("(hover: hover) and (pointer: fine)").matches
    && !document.documentElement.classList.contains("is-forced-landscape");
}

function emptySlots(count: number, label: string): ReactNode {
  return Array.from({ length: Math.max(0, count) }, (_, index) => (
    <div className="modifier-rail-slot modifier-rail-empty-slot" role="img" aria-label={`빈 ${label} 슬롯`} key={`empty-${index}`}>
      <span aria-hidden="true">+</span>
    </div>
  ));
}

export function ModifierRail({ run, breakdown, scoreEvent, selectedCount, locked, cueCatalyst, onUseCatalyst, className }: ModifierRailProps) {
  const reactId = safeId(useId());
  const [openTooltip, setOpenTooltip] = useState<string | null>(null);
  const appliedTrophyEffects = breakdown?.appliedTrophies ?? [];
  const trophies = run.trophies ?? [];
  const { coreSlots } = rulesOf(run);
  const anyTrophyCurrent = scoreEvent?.sourceKind === "trophy";
  const outerClassName = [
    "modifier-rail-root",
    trophies.length > 0 ? "has-trophies" : "",
    className,
  ].filter(Boolean).join(" ");

  useEffect(() => {
    if (openTooltip === null) return;
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as HTMLElement | null;
      if (!target?.closest(".modifier-rail-slot")) {
        setOpenTooltip(null);
      }
    };
    document.addEventListener("pointerdown", handlePointerDown);
    return () => document.removeEventListener("pointerdown", handlePointerDown);
  }, [openTooltip]);

  const showTooltip = (key: string) => setOpenTooltip(key);
  const hideTooltip = (key: string) => {
    setOpenTooltip((current) => (current === key ? null : current));
  };
  const toggleTooltip = (key: string) => {
    setOpenTooltip((current) => (current === key ? null : key));
  };

  /** One held card: its art, and the same detail panel the shop shows. */
  const slot = (key: string, info: CardInfo, state: string, extra?: ReactNode, action?: ReactNode, catalystId?: CatalystId) => {
    const isOpen = openTooltip === key;
    const panelId = `${reactId}-${safeId(key)}`;
    return (
      <article
        className={`modifier-rail-slot${state}${isOpen ? " modifier-rail-slot-open" : ""}`}
        key={key}
        data-catalyst={catalystId}
        onMouseEnter={() => isFineHoverPointer() && showTooltip(key)}
        onMouseLeave={() => isFineHoverPointer() && hideTooltip(key)}
      >
        <button
          type="button"
          className="modifier-rail-slot-trigger"
          aria-label={`${info.name}, ${info.kind}`}
          aria-describedby={panelId}
          aria-expanded={isOpen}
          onKeyDown={(event) => event.key === "Escape" && hideTooltip(key)}
          onClick={() => (isFineHoverPointer() ? showTooltip(key) : toggleTooltip(key))}
        >
          <span className="modifier-rail-slot-icon" aria-hidden="true">
            <img src={info.art} alt="" className="modifier-rail-slot-sprite" />
          </span>
        </button>
        {extra}
        <div className="modifier-rail-panel" id={panelId} hidden={!isOpen}>
          <div className="sx-panel sx-info">
            <InfoCopy info={info} />
            {action}
          </div>
        </div>
      </article>
    );
  };

  return (
    <aside className={outerClassName} aria-label="보유한 코어와 촉매">
      <section className="modifier-rail-section" aria-labelledby={`${reactId}-cores-title`}>
        <header className="modifier-rail-section-header">
          <h2 id={`${reactId}-cores-title`}>코어</h2>
          <span>{run.jokers.length}/{coreSlots}</span>
        </header>
        <div className="modifier-rail-slots">
          {run.jokers.map((core) => {
            const isCurrent = scoreEvent?.sourceKind === "mod" && scoreEvent.sourceEffectId === core.jokerId;
            const isApplied = scoreEvent ? isCurrent : breakdown?.appliedJokers.some(({ sourceId }) => sourceId === core.jokerId);
            return slot(
              core.instanceId,
              { ...coreInfo(core.jokerId), note: coreNote(core) },
              `${isApplied ? " modifier-rail-slot-applied" : ""}${isCurrent ? " modifier-rail-slot-current" : ""}`,
              isCurrent && scoreEvent && <span className="modifier-rail-fire-pop" aria-hidden="true">{firedValue(scoreEvent)}</span>,
            );
          })}
          {emptySlots(coreSlots - run.jokers.length, "코어")}
        </div>
      </section>

      <section className={`modifier-rail-section is-catalysts${cueCatalyst ? " is-cue" : ""}`} aria-labelledby={`${reactId}-catalysts-title`}>
        <header className="modifier-rail-section-header">
          <h2 id={`${reactId}-catalysts-title`}>촉매</h2>
          <span>{run.catalysts.length}/{CATALYST_SLOTS}</span>
        </header>
        <div className="modifier-rail-slots">
          {run.catalysts.map((id) => {
            const blocked = catalystBlock(run, id, selectedCount);
            return slot(id, catalystInfo(id), blocked ? "" : " is-usable", null, (
              <button
                type="button"
                className="sx-btn is-go"
                disabled={locked || Boolean(blocked)}
                onClick={() => { setOpenTooltip(null); onUseCatalyst(id); }}
              >
                {blocked ?? "사용"}
              </button>
            ), id);
          })}
          {emptySlots(CATALYST_SLOTS - run.catalysts.length, "촉매")}
        </div>
      </section>

      {trophies.length > 0 && (
        <section className="modifier-rail-section rp-trophy-section" aria-labelledby={`${reactId}-trophies-title`}>
          <header className="modifier-rail-section-header">
            <h2 id={`${reactId}-trophies-title`}>전리품</h2>
            <span>{trophies.length}</span>
          </header>

          {/* Desktop / tablet individual trophy badges */}
          <div className="rp-trophy-badges">
            {trophies.map((trophy, index) => {
              const info = trophyInfo(trophy);
              const effectId = `trophy-${trophy.bossId}`;
              const key = `trophy-${trophy.bossId}-${trophy.color ?? "base"}-${index}`;
              const tooltipId = `${reactId}-${safeId(key)}-tooltip`;
              const isCurrent = scoreEvent?.sourceKind === "trophy"
                && scoreEvent.sourceEffectId === effectId;
              const isApplied = scoreEvent
                ? isCurrent
                : appliedTrophyEffects.some((effect) => effect.sourceId === effectId);
              const isOpen = openTooltip === key;

              return (
                <article
                  className={`modifier-rail-slot rp-trophy-slot${isApplied ? " modifier-rail-slot-applied" : ""}${isCurrent ? " modifier-rail-slot-current rp-trophy-current" : ""}${isOpen ? " modifier-rail-slot-open" : ""}`}
                  key={key}
                  onMouseEnter={() => {
                    if (isFineHoverPointer()) showTooltip(key);
                  }}
                  onMouseLeave={(event) => {
                    if (isFineHoverPointer() && !event.currentTarget.contains(event.currentTarget.ownerDocument.activeElement)) {
                      hideTooltip(key);
                    }
                  }}
                >
                  <button
                    type="button"
                    className="rp-trophy-badge"
                    aria-label={`${info.name}, 보스 전리품, ${info.description}`}
                    aria-describedby={tooltipId}
                    aria-controls={tooltipId}
                    aria-expanded={isOpen}
                    onKeyDown={(event) => {
                      if (event.key === "Escape") {
                        event.preventDefault();
                        hideTooltip(key);
                      }
                    }}
                    onClick={(event) => {
                      toggleTooltip(key);
                      event.currentTarget.blur();
                    }}
                  >
                    <BossPortrait bossId={trophy.bossId} className="rp-trophy-portrait" />
                  </button>

                  <div
                    className="modifier-rail-tooltip rp-trophy-tooltip"
                    id={tooltipId}
                    role="tooltip"
                    hidden={!isOpen}
                  >
                    <header className="modifier-rail-tooltip-header">
                      <span aria-hidden="true">
                        <BossPortrait bossId={trophy.bossId} className="rp-trophy-tooltip-portrait" />
                      </span>
                      <div>
                        <strong>{info.name}</strong>
                        <small>보스 전리품</small>
                      </div>
                    </header>
                    <p className="modifier-rail-tooltip-description">{info.description}</p>
                  </div>
                </article>
              );
            })}
          </div>

          {/* Compact phone counter badge */}
          <article
            className={`modifier-rail-slot rp-trophy-compact${anyTrophyCurrent ? " modifier-rail-slot-current rp-trophy-current" : ""}${openTooltip === "trophy-compact" ? " modifier-rail-slot-open" : ""}`}
          >
            <button
              type="button"
              className="rp-trophy-compact-trigger"
              aria-label={`보유 전리품 ${trophies.length}개 보기`}
              aria-controls={`${reactId}-trophy-compact-tooltip`}
              aria-expanded={openTooltip === "trophy-compact"}
              onKeyDown={(event) => {
                if (event.key === "Escape") {
                  event.preventDefault();
                  hideTooltip("trophy-compact");
                }
              }}
              onClick={(event) => {
                toggleTooltip("trophy-compact");
                event.currentTarget.blur();
              }}
            >
              <BossPortrait bossId={trophies[0].bossId} className="rp-trophy-portrait" />
              <b>×{trophies.length}</b>
            </button>

            <div
              className="modifier-rail-tooltip rp-trophy-compact-tooltip"
              id={`${reactId}-trophy-compact-tooltip`}
              role="tooltip"
              hidden={openTooltip !== "trophy-compact"}
            >
              <header className="rp-trophy-compact-head">
                <strong>보유 보스 전리품 ({trophies.length})</strong>
              </header>
              <ul className="rp-trophy-compact-list">
                {trophies.map((trophy, index) => {
                  const info = trophyInfo(trophy);
                  return (
                    <li key={`compact-${trophy.bossId}-${trophy.color ?? "base"}-${index}`}>
                      <BossPortrait bossId={trophy.bossId} className="rp-trophy-tooltip-portrait" />
                      <div>
                        <b>{info.name}</b>
                        <small>{info.description}</small>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          </article>
        </section>
      )}
    </aside>
  );
}
