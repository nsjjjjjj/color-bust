"use client";

import { useEffect, useId, useState } from "react";

import { deckOf } from "../../lib/game/decks";
import {
  JOKER_CATALOG,
  UNO_MODULE_CATALOG,
  UNO_SLOT_LIMIT,
} from "../../lib/game/constants";
import type {
  AppliedEffect,
  CardColor,
  CommunityUnoCard,
  JokerId,
  JokerInstance,
  RunState,
  ScoreBreakdown,
  UnoModuleId,
} from "../../lib/game/types";
import type { ScoreEvent } from "../../lib/game/score-events";
import { trophyInfo } from "../../lib/game/trophies";
import { MAYHEM_CARD_ART, modArtPath } from "./pixel-art";
import { BossPortrait } from "./route-art";

const RARITY_LABELS = {
  common: "STANDARD",
  uncommon: "UNCOMMON",
  rare: "RARE",
} as const;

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
  className?: string;
}

function safeId(value: string): string {
  return value.replace(/[^a-zA-Z0-9_-]/g, "-");
}

function signed(value: number): string {
  return value > 0 ? `+${value}` : String(value);
}

function effectValue(effect: AppliedEffect): string {
  const values: string[] = [];
  if (effect.chips) values.push(`${signed(effect.chips)} POWER`);
  if (effect.multiplier) values.push(`${signed(effect.multiplier)} HEAT`);
  if (effect.xMultiplier && effect.xMultiplier !== 1) {
    values.push(`×${effect.xMultiplier.toFixed(2).replace(/0+$/, "").replace(/\.$/, "")}`);
  }
  if (effect.coins) values.push(`${signed(effect.coins)}¢`);
  return values.join(" · ") || effect.description;
}

function mayhemCopy(value: string): string {
  return value
    .replace(/UNO/g, "촉매")
    .replace(/칩/g, "POWER")
    .replace(/배수/g, "HEAT");
}

function jokerCondition(joker: JokerInstance): string {
  if (joker.selectedColor) return `선택 색상: ${COLOR_LABELS[joker.selectedColor]}`;
  if (joker.counter !== undefined) return `연속 스택: ${joker.counter}/5`;
  return `획득 라운드: ${joker.acquiredRound}`;
}

function jokerLevel(joker: JokerInstance): string {
  if (joker.counter !== undefined) return `연속 ${joker.counter}/5`;
  if (joker.selectedColor) return COLOR_LABELS[joker.selectedColor];
  return "패시브";
}

function moduleIds(card: CommunityUnoCard): readonly UnoModuleId[] {
  return [...card.positiveModules, ...card.negativeModules];
}

function unoPointTotal(card: CommunityUnoCard): number {
  return moduleIds(card).reduce(
    (total, moduleId) => total + UNO_MODULE_CATALOG[moduleId].points,
    0,
  );
}

function isFineHoverPointer(): boolean {
  return typeof window !== "undefined"
    && window.matchMedia("(hover: hover) and (pointer: fine)").matches
    && !document.documentElement.classList.contains("is-forced-landscape");
}

export function ModifierRail({ run, breakdown, scoreEvent, className }: ModifierRailProps) {
  const reactId = safeId(useId());
  const [openTooltip, setOpenTooltip] = useState<string | null>(null);
  const appliedJokerEffects = breakdown?.appliedJokers ?? [];
  const appliedTrophyEffects = breakdown?.appliedTrophies ?? [];
  const appliedUno = breakdown?.uno;
  const trophies = run.trophies ?? [];
  const appliedCount = appliedJokerEffects.length + appliedTrophyEffects.length + (appliedUno ? 1 : 0);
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

  return (
    <aside className={outerClassName} aria-label="보유 효과와 이번 핸드 적용 상태">
      <header className="modifier-rail-header">
        <span className="modifier-rail-header-icon" aria-hidden="true">✦</span>
        <div className="modifier-rail-header-copy">
          <strong>보유 효과</strong>
          <small>
            코어 {run.jokers.length} · 촉매 {run.communityUno.length}
            {trophies.length > 0 ? ` · 전리품 ${trophies.length}` : ""}
          </small>
        </div>
      </header>

      <section className="modifier-rail-section" aria-labelledby={`${reactId}-jokers-title`}>
        <header className="modifier-rail-section-header">
          <h2 id={`${reactId}-jokers-title`}>코어</h2>
          <span>{run.jokers.length}/{deckOf(run).coreSlots}</span>
        </header>
        <div className="modifier-rail-slots modifier-rail-joker-slots">
          {run.jokers.slice(0, deckOf(run).coreSlots).map((joker) => {
            const definition = JOKER_CATALOG[joker.jokerId];
            const key = `joker-${joker.instanceId}`;
            const tooltipId = `${reactId}-${safeId(key)}-tooltip`;
            const effects = appliedJokerEffects.filter(
              (effect) => effect.sourceId === joker.jokerId,
            );
            const isCurrent = scoreEvent?.sourceKind === "mod"
              && scoreEvent.sourceEffectId === joker.jokerId;
            const isApplied = scoreEvent ? isCurrent : effects.length > 0;
            const isOpen = openTooltip === key;
            const statusLabel = isApplied ? "이번 핸드 적용됨" : "이번 핸드 미적용";

            return (
              <article
                className={`modifier-rail-slot modifier-rail-joker-slot modifier-rail-rarity-${definition.rarity}${isApplied ? " modifier-rail-slot-applied" : ""}${isCurrent ? " modifier-rail-slot-current" : ""}${isOpen ? " modifier-rail-slot-open" : ""}`}
                key={joker.instanceId}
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
                  className="modifier-rail-slot-trigger"
                  aria-label={`${definition.name}, ${RARITY_LABELS[definition.rarity]}, ${jokerCondition(joker)}, ${statusLabel}`}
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
                  <span className="modifier-rail-slot-icon" aria-hidden="true">
                    <img src={modArtPath(joker.jokerId)} alt="" className="modifier-rail-slot-sprite" />
                  </span>
                  <span className="modifier-rail-slot-copy">
                    <strong>{definition.name}</strong>
                    <small>{jokerLevel(joker)}</small>
                  </span>
                  <i className="modifier-rail-slot-status" aria-hidden="true">
                    {isApplied ? "적용" : "—"}
                  </i>
                </button>
                {isCurrent && scoreEvent && (
                  <span className="modifier-rail-fire-pop" aria-hidden="true">
                    {scoreEvent.multiplierMode === "multiplicative" && scoreEvent.multiplier
                      ? `×${scoreEvent.multiplier.toFixed(2).replace(/0+$/, "").replace(/\.$/, "")}`
                      : scoreEvent.multiplierMode === "additive" && scoreEvent.multiplier
                        ? `+${scoreEvent.multiplier} HEAT`
                        : scoreEvent.value
                          ? `+${scoreEvent.value} POWER`
                          : scoreEvent.reward
                            ? `+${scoreEvent.reward}¢`
                            : "발동!"}
                  </span>
                )}

                <div
                  className="modifier-rail-tooltip"
                  id={tooltipId}
                  role="tooltip"
                  hidden={!isOpen}
                >
                  <header className="modifier-rail-tooltip-header">
                    <span aria-hidden="true">
                      <img src={modArtPath(joker.jokerId)} alt="" className="modifier-rail-slot-sprite" />
                    </span>
                    <div>
                      <strong>{definition.name}</strong>
                      <small>{RARITY_LABELS[definition.rarity]} 코어</small>
                    </div>
                  </header>
                  <p className="modifier-rail-tooltip-description">{definition.description}</p>
                  <dl className="modifier-rail-tooltip-meta">
                    <div>
                      <dt>현재 조건</dt>
                      <dd>{jokerCondition(joker)}</dd>
                    </div>
                    <div>
                      <dt>이번 핸드</dt>
                      <dd>{statusLabel}</dd>
                    </div>
                  </dl>
                  {effects.length > 0 && (
                    <ul className="modifier-rail-tooltip-effects">
                      {effects.map((effect, index) => (
                        <li key={`${effect.sourceId}-${index}`}>
                          <span>{mayhemCopy(effect.description)}</span>
                          <b>{effectValue(effect)}</b>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </article>
            );
          })}

          {Array.from(
            { length: Math.max(0, deckOf(run).coreSlots - run.jokers.length) },
            (_, index) => (
              <div
                className="modifier-rail-slot modifier-rail-empty-slot"
                role="img"
                aria-label={`빈 코어 슬롯 ${run.jokers.length + index + 1}`}
                key={`empty-joker-${index}`}
              >
                <span aria-hidden="true">+</span>
                <small>빈 슬롯</small>
              </div>
            ),
          )}
        </div>
      </section>

      <section className="modifier-rail-section" aria-labelledby={`${reactId}-uno-title`}>
        <header className="modifier-rail-section-header">
          <h2 id={`${reactId}-uno-title`}>촉매 카드</h2>
          <span>{run.communityUno.length}/{UNO_SLOT_LIMIT}</span>
        </header>
        <div className="modifier-rail-slots modifier-rail-uno-slots">
          {run.communityUno.slice(0, UNO_SLOT_LIMIT).map((card) => {
            const key = `uno-${card.id}`;
            const tooltipId = `${reactId}-${safeId(key)}-tooltip`;
            const isApplied = appliedUno?.cardId === card.id;
            const isOpen = openTooltip === key;
            const points = unoPointTotal(card);
            const condition = run.unoUsedThisAnte
              ? "이번 라운드 사용 완료"
              : "사용 가능 · 라운드당 1회";
            const statusLabel = isApplied ? "이번 핸드 적용됨" : "이번 핸드 미적용";
            const appliedModuleIds = new Set(
              isApplied ? appliedUno.appliedEffects.map((effect) => effect.sourceId) : [],
            );

            return (
              <article
                className={`modifier-rail-slot modifier-rail-uno-slot${isApplied ? " modifier-rail-slot-applied" : ""}${run.unoUsedThisAnte ? " modifier-rail-slot-used" : ""}${isOpen ? " modifier-rail-slot-open" : ""}`}
                key={card.id}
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
                  className="modifier-rail-slot-trigger"
                  aria-label={`${card.name}, 촉매 카드, 균형 ${points}점, ${condition}, ${statusLabel}`}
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
                  <span className="modifier-rail-slot-icon modifier-rail-slot-icon-mayhem" aria-hidden="true">
                    <img src={MAYHEM_CARD_ART} alt="" className="modifier-rail-slot-card-art" />
                  </span>
                  <span className="modifier-rail-slot-copy">
                    <strong>{card.name}</strong>
                    <small>버전 {card.version} · {points > 0 ? "+" : ""}{points}</small>
                  </span>
                  <i className="modifier-rail-slot-status" aria-hidden="true">
                    {isApplied ? "적용" : run.unoUsedThisAnte ? "사용함" : "1회"}
                  </i>
                </button>

                <div
                  className="modifier-rail-tooltip"
                  id={tooltipId}
                  role="tooltip"
                  hidden={!isOpen}
                >
                  <header className="modifier-rail-tooltip-header">
                    <span className="modifier-rail-slot-icon-mayhem" aria-hidden="true">
                      <img src={MAYHEM_CARD_ART} alt="" className="modifier-rail-slot-card-art" />
                    </span>
                    <div>
                      <strong>{card.name}</strong>
                      <small>촉매 · 균형 {points}점</small>
                    </div>
                  </header>
                  <p className="modifier-rail-tooltip-description">
                    긍정 효과와 페널티를 합해 {points}점으로 균형을 맞춘 촉매 카드입니다.
                  </p>
                  <dl className="modifier-rail-tooltip-meta">
                    <div>
                      <dt>현재 조건</dt>
                      <dd>{condition}</dd>
                    </div>
                    <div>
                      <dt>이번 핸드</dt>
                      <dd>{statusLabel}</dd>
                    </div>
                  </dl>
                  <ul className="modifier-rail-tooltip-modules">
                    {moduleIds(card).map((moduleId) => {
                      const moduleDefinition = UNO_MODULE_CATALOG[moduleId];
                      const moduleApplied = appliedModuleIds.has(moduleId);
                      return (
                        <li
                          className={`modifier-rail-module modifier-rail-module-${moduleDefinition.kind}${moduleApplied ? " modifier-rail-module-applied" : ""}`}
                          key={moduleId}
                        >
                          <b>{signed(moduleDefinition.points)} · {moduleDefinition.name}</b>
                          <span>{mayhemCopy(moduleDefinition.description)}</span>
                          {isApplied && <i>{moduleApplied ? "적용" : "조건 불충족"}</i>}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              </article>
            );
          })}

          {Array.from(
            { length: Math.max(0, UNO_SLOT_LIMIT - run.communityUno.length) },
            (_, index) => (
              <div
                className="modifier-rail-slot modifier-rail-empty-slot modifier-rail-empty-uno-slot"
                role="img"
                aria-label={`빈 촉매 카드 슬롯 ${run.communityUno.length + index + 1}`}
                key={`empty-uno-${index}`}
              >
                <span aria-hidden="true">M</span>
                <small>빈 슬롯</small>
              </div>
            ),
          )}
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

      <section className="modifier-rail-summary" aria-live="polite" aria-label="이번 핸드 적용 효과 요약">
        <header className="modifier-rail-summary-header">
          <span>제출 결과</span>
          <strong>{breakdown ? `효과 ${appliedCount}개` : "비공개"}</strong>
        </header>
        {!breakdown && (
          <p className="modifier-rail-summary-empty">카드를 내면 적용 결과를 표시합니다.</p>
        )}
        {breakdown && appliedCount === 0 && (
          <p className="modifier-rail-summary-empty">현재 조건을 만족한 효과가 없습니다.</p>
        )}
        {breakdown && appliedCount > 0 && (
          <ul className="modifier-rail-summary-effects">
            {appliedJokerEffects.map((effect, index) => (
              <li key={`joker-effect-${effect.sourceId}-${index}`}>
                <span className="modifier-rail-summary-effect-icon" aria-hidden="true">
                  {effect.sourceId in JOKER_CATALOG ? (
                    <img src={modArtPath(effect.sourceId as JokerId)} alt="" className="modifier-rail-slot-sprite" />
                  ) : "M"}
                </span>
                <span>
                  <b>{effect.sourceName}</b>
                  <small>{mayhemCopy(effect.description)}</small>
                </span>
                <strong>{effectValue(effect)}</strong>
              </li>
            ))}
            {appliedUno && (
              <li className="modifier-rail-summary-uno-effect">
                <span className="modifier-rail-summary-effect-icon" aria-hidden="true">M</span>
                <span>
                  <b>{appliedUno.cardName}</b>
                  <small>{COLOR_LABELS[appliedUno.calledColor]} 호출</small>
                </span>
                <strong>{signed(appliedUno.scoreAfterUno - appliedUno.scoreBeforeUno)}</strong>
              </li>
            )}
          </ul>
        )}
      </section>
    </aside>
  );
}
