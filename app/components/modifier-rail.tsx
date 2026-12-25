"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";

import { CATALYST_SLOTS, CATALYSTS, catalystBlock } from "../../lib/game/catalysts";
import { CARD_COLORS, JOKER_CATALOG } from "../../lib/game/constants";
import { coresLink } from "../../lib/game/core-links";
import { catalystSellValue, sellValue } from "../../lib/game/engine";
import type { CardColor, CardRarity, CatalystId, JokerInstance, RunState, ScoreBreakdown } from "../../lib/game/types";
import { GROWING, PLATINGS, SCRAP_HEAT, grownFactor, isMirror, mirroredCore } from "../../lib/game/jokers";
import type { ScoreEvent } from "../../lib/game/score-events";
import { TROPHY_SLOTS, trophyInfo } from "../../lib/game/trophies";
import { rulesOf } from "../../lib/game/vouchers";
import { boxOf, flyCopy, flyToken, offscreen, type Box } from "../fx/flights";
import { EffectText, InfoCopy, catalystInfo, coreInfo, type CardInfo } from "./card-info";
import { useCoreDrag } from "./core-drag";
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
  onSellCore: (instanceId: string) => void;
  /** Moves a core `step` places along its row; cores work from left to right. */
  onMoveCore: (instanceId: string, step: number) => void;
  onSellCatalyst: (id: CatalystId) => void;
  /** Set during a round: a colour core may be tuned at any time in it. */
  onCoreColor?: (color: CardColor) => void;
  className?: string;
}

function safeId(value: string): string {
  return value.replace(/[^a-zA-Z0-9_-]/g, "-");
}

function workNote(cores: readonly JokerInstance[], index: number): string | undefined {
  const core = cores[index];
  const growing = GROWING[core.jokerId];
  if (isMirror(core)) {
    const copied = mirroredCore(cores, index);
    return copied ? `지금 비추는 코어: ${JOKER_CATALOG[copied.jokerId].name}` : "비출 수 있는 코어가 없음";
  }
  if (core.jokerId === "scrap-shark") return `지금 온도 +${(core.counter ?? 0) * SCRAP_HEAT}`;
  if (growing) return `지금 온도 ×${grownFactor(core)} (${core.counter ?? 0}/${growing.most})`;
  if (core.selectedColor) return `선택 색상: ${COLOR_LABELS[core.selectedColor]}`;
  if (core.jokerId === "reaction-glutton") return `누적 연료: +${core.counter ?? 0}`;
  return core.counter === undefined ? undefined : `연속 스택: ${core.counter}/5`;
}

function coreNote(cores: readonly JokerInstance[], index: number): string | undefined {
  const { plating } = cores[index];
  const metal = plating && `${PLATINGS[plating].name}: ${PLATINGS[plating].description}`;
  return [metal, workNote(cores, index)].filter(Boolean).join(" · ") || undefined;
}

function SellButton({ coins, disabled, onSell }: { readonly coins: number; readonly disabled: boolean; readonly onSell: () => void }) {
  return <button type="button" className="sx-btn is-sell" disabled={disabled} onClick={onSell}>판매 +{coins}¢</button>;
}

/** Tunes a colour core from inside its own description. */
function ColorPicker({ value, disabled, onChange }: { readonly value: CardColor; readonly disabled: boolean; readonly onChange: (color: CardColor) => void }) {
  return (
    <div className="color-call" role="group" aria-label="호출할 색">
      {CARD_COLORS.map((color) => (
        <button
          type="button"
          key={color}
          disabled={disabled}
          className={`${color}${value === color ? " active" : ""}`}
          aria-pressed={value === color}
          onClick={() => onChange(color)}
        >
          {COLOR_LABELS[color]}
        </button>
      ))}
    </div>
  );
}

function isForcedLandscape(): boolean {
  return typeof document !== "undefined" && document.documentElement.classList.contains("is-forced-landscape");
}

function clampPanelToViewport(panel: HTMLElement, margin = 8): void {
  panel.style.setProperty("--panel-shift-x", "0px");
  panel.style.setProperty("--panel-shift-y", "0px");
  const rect = panel.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return;

  let shiftX = 0;
  let shiftY = 0;
  if (isForcedLandscape()) {
    // 90deg clockwise rotation:
    // local +X -> physical +Y (top -> bottom)
    // local +Y -> physical -X (right -> left)
    const maxY = window.innerHeight - margin;
    if (rect.top < margin) shiftX = margin - rect.top;
    else if (rect.bottom > maxY) shiftX = maxY - rect.bottom;

    const maxX = window.innerWidth - margin;
    if (rect.left < margin) shiftY = -(margin - rect.left);
    else if (rect.right > maxX) shiftY = -(maxX - rect.right);
  } else {
    const maxX = window.innerWidth - margin;
    if (rect.left < margin) shiftX = margin - rect.left;
    else if (rect.right > maxX) shiftX = maxX - rect.right;

    const maxY = window.innerHeight - margin;
    if (rect.top < margin) shiftY = margin - rect.top;
    else if (rect.bottom > maxY) shiftY = maxY - rect.bottom;
  }

  if (Math.abs(shiftX) > 0.5) panel.style.setProperty("--panel-shift-x", `${Math.round(shiftX)}px`);
  if (Math.abs(shiftY) > 0.5) panel.style.setProperty("--panel-shift-y", `${Math.round(shiftY)}px`);
}

function emptySlots(count: number, label: string): ReactNode {
  return Array.from({ length: Math.max(0, count) }, (_, index) => (
    <div className="modifier-rail-slot modifier-rail-empty-slot" role="img" aria-label={`빈 ${label} 슬롯`} key={`empty-${index}`}>
      <span aria-hidden="true">+</span>
    </div>
  ));
}

function shrinkOutSnapshot(snapshot: { readonly box: Box; readonly clone: HTMLElement }): void {
  const host = document.querySelector<HTMLElement>(".app-shell");
  if (!host || snapshot.box.width <= 0 || snapshot.box.height <= 0) return;
  const ghost = snapshot.clone.cloneNode(true) as HTMLElement;
  Object.assign(ghost.style, {
    position: "absolute",
    left: `${snapshot.box.x}px`,
    top: `${snapshot.box.y}px`,
    width: `${snapshot.box.width}px`,
    height: `${snapshot.box.height}px`,
    margin: "0",
    pointerEvents: "none",
  });
  host.append(ghost);
  flyCopy(ghost, snapshot.box, { scale: 0.2, fade: true, duration: 240 });
  ghost.remove();
}

export function ModifierRail({
  run,
  breakdown,
  scoreEvent,
  selectedCount,
  locked,
  cueCatalyst,
  onUseCatalyst,
  onSellCore,
  onMoveCore,
  onSellCatalyst,
  onCoreColor,
  className,
}: ModifierRailProps) {
  const reactId = safeId(useId());
  const rootRef = useRef<HTMLElement>(null);
  const [openTooltip, setOpenTooltip] = useState<string | null>(null);
  const hoveredRef = useRef<string | null>(null);
  const arrivalTimersRef = useRef<Map<string, number>>(new Map());
  const prevRunIdRef = useRef<string>(run.runId);
  const prevCoreIdsRef = useRef<readonly string[] | null>(null);
  const prevCatalystIdsRef = useRef<readonly CatalystId[] | null>(null);
  const coreSnapshotsRef = useRef<Map<string, { readonly box: Box; readonly clone: HTMLElement }>>(new Map());
  const soldCoreIdsRef = useRef<Set<string>>(new Set());

  const appliedTrophyEffects = breakdown?.appliedTrophies ?? [];
  const trophies = run.trophies ?? [];
  const { coreSlots } = rulesOf(run);
  const anyTrophyCurrent = scoreEvent?.sourceKind === "trophy";
  const anyTrophyApplied = scoreEvent ? anyTrophyCurrent : appliedTrophyEffects.length > 0;
  // Runs from before the two-trophy limit may still hold more.
  const trophyCols = trophies.length <= 2 ? 1 : trophies.length <= 4 ? 2 : 3;
  const outerClassName = [
    "modifier-rail-root",
    "has-trophies",
    className,
  ].filter(Boolean).join(" ");

  // Clean up arrival timers on unmount.
  useEffect(() => () => {
    arrivalTimersRef.current.forEach((timer) => window.clearTimeout(timer));
    arrivalTimersRef.current.clear();
  }, []);

  // Track core & catalyst arrivals and core-only departures between renders (skipping first mount & run switches).
  useLayoutEffect(() => {
    const currentCoreIds = run.jokers.map((core) => core.instanceId);
    const currentCatalystIds = run.catalysts;

    const isSameRun = prevRunIdRef.current === run.runId;
    const prevCores = prevCoreIdsRef.current;
    const prevCatalysts = prevCatalystIdsRef.current;

    if (isSameRun && prevCores !== null && prevCatalysts !== null) {
      const prevCoreSet = new Set(prevCores);
      const prevCatSet = new Set(prevCatalysts);
      const currentCoreSet = new Set(currentCoreIds);

      const newlyArrived: string[] = [];
      for (const id of currentCoreIds) {
        if (!prevCoreSet.has(id)) newlyArrived.push(id);
      }
      for (const id of currentCatalystIds) {
        if (!prevCatSet.has(id)) newlyArrived.push(id);
      }

      if (newlyArrived.length > 0 && rootRef.current) {
        const root = rootRef.current;
        // Bought or picked in the shop, the card is still on its way over.
        const wait = run.phase === "shop" ? 300 : 0;
        for (const key of newlyArrived) {
          const el = root.querySelector<HTMLElement>(
            `[data-core-id="${CSS.escape(key)}"], [data-catalyst="${CSS.escape(key)}"]`,
          );
          if (!el) continue;
          el.classList.remove("is-arriving");
          void el.offsetWidth;
          el.style.setProperty("--arrive-delay", `${wait}ms`);
          el.classList.add("is-arriving");
          const existing = arrivalTimersRef.current.get(key);
          if (existing) window.clearTimeout(existing);
          const timer = window.setTimeout(() => {
            arrivalTimersRef.current.delete(key);
            el.classList.remove("is-arriving");
          }, 440 + wait);
          arrivalTimersRef.current.set(key, timer);
        }
      }

      // Departures: cores only (catalyst burn is handled by game-app).
      for (const oldId of prevCores) {
        if (!currentCoreSet.has(oldId)) {
          if (soldCoreIdsRef.current.has(oldId)) {
            soldCoreIdsRef.current.delete(oldId);
          } else {
            const snapshot = coreSnapshotsRef.current.get(oldId);
            if (snapshot) shrinkOutSnapshot(snapshot);
          }
          coreSnapshotsRef.current.delete(oldId);
        }
      }
    } else if (!isSameRun) {
      coreSnapshotsRef.current.clear();
      soldCoreIdsRef.current.clear();
    }

    prevRunIdRef.current = run.runId;
    prevCoreIdsRef.current = currentCoreIds;
    prevCatalystIdsRef.current = currentCatalystIds;

    // Cache live core snapshots for any future removal.
    const root = rootRef.current;
    if (root) {
      for (const core of run.jokers) {
        const el = root.querySelector<HTMLElement>(`[data-core-id="${CSS.escape(core.instanceId)}"]`);
        if (el) {
          const clone = el.cloneNode(true) as HTMLElement;
          clone.querySelector(".modifier-rail-panel")?.remove();
          coreSnapshotsRef.current.set(core.instanceId, { box: boxOf(el), clone });
        }
      }
    }
  }, [run.runId, run.jokers, run.catalysts, run.phase]);

  useEffect(() => {
    if (openTooltip === null) return;
    const handlePointerDown = (event: globalThis.PointerEvent) => {
      const target = event.target as HTMLElement | null;
      if (!target?.closest(".modifier-rail-slot")) {
        setOpenTooltip(null);
      }
    };
    document.addEventListener("pointerdown", handlePointerDown);
    return () => document.removeEventListener("pointerdown", handlePointerDown);
  }, [openTooltip]);

  useLayoutEffect(() => {
    if (openTooltip === null || !rootRef.current) return;
    const panel = rootRef.current.querySelector<HTMLElement>(".modifier-rail-slot-open .modifier-rail-panel");
    if (panel) clampPanelToViewport(panel);
  }, [openTooltip, run.jokers, run.catalysts, trophies.length]);

  const openCore = run.jokers.find(({ instanceId }) => instanceId === openTooltip);

  const hideTooltip = (key: string) => {
    setOpenTooltip((current) => (current === key ? null : current));
  };
  const hoverTooltip = ({ type, pointerType }: PointerEvent, key: string) => {
    if (pointerType !== "mouse" || isForcedLandscape()) return;
    const resting = type === "pointerenter";
    hoveredRef.current = resting ? key : null;
    // The core just let go lies under the pointer; its description waits for the next visit.
    if (resting && !rootRef.current?.querySelector("[data-sorting], [data-dragging]")) setOpenTooltip(key);
    else hideTooltip(key);
  };
  /** A mouse opens a card by resting on it, so its click must not close it again; a tap turns it on and off. */
  const pressTooltip = (key: string) => setOpenTooltip((current) => (current === key && hoveredRef.current !== key ? null : key));

  const coreDrag = useCoreDrag(locked || run.jokers.length < 2, () => setOpenTooltip(null), onMoveCore);
  /** The arrow keys do for the keyboard what dragging does for the pointer. */
  const nudgeCore = (event: KeyboardEvent, instanceId: string) => {
    const step = event.key === "ArrowLeft" ? -1 : event.key === "ArrowRight" ? 1 : 0;
    const to = run.jokers.findIndex((core) => core.instanceId === instanceId) + step;
    if (step === 0 || locked || !run.jokers[to]) return;
    event.preventDefault();
    onMoveCore(instanceId, step);
  };

  /** The sold card leaves at once and its coins fly to the wallet. */
  const flySale = (slotEl: HTMLElement | null | undefined, coins: number) => {
    setOpenTooltip(null);
    const walletEl = document.querySelector(".rg-wallet");
    if (slotEl) {
      flyCopy(slotEl, offscreen(boxOf(slotEl), "top"), {
        duration: 280,
        spin: 24,
        scale: 0.72,
        fade: true,
      });
      if (walletEl) {
        flyToken(`+${coins}¢`, slotEl, walletEl, { duration: 280, arc: 24 });
        const pips = Math.min(3, Math.max(1, Math.floor(coins / 2)));
        for (let i = 0; i < pips; i += 1) {
          flyToken("¢", slotEl, walletEl, { delay: 50 + i * 45, duration: 260, arc: 18 + i * 8 });
        }
      }
    }
  };
  const handleSellCore = (core: JokerInstance) => {
    soldCoreIdsRef.current.add(core.instanceId);
    flySale(rootRef.current?.querySelector<HTMLElement>(`[data-core-id="${CSS.escape(core.instanceId)}"]`), sellValue(core));
    onSellCore(core.instanceId);
  };
  const handleSellCatalyst = (id: CatalystId) => {
    flySale(rootRef.current?.querySelector<HTMLElement>(`[data-catalyst="${CSS.escape(id)}"]`), catalystSellValue(id));
    onSellCatalyst(id);
  };

  /** One held card: its art, and the same detail panel the shop shows. */
  const slot = (
    key: string,
    info: CardInfo,
    state: string,
    rarity: CardRarity | undefined,
    extra?: ReactNode,
    action?: ReactNode,
    catalystId?: CatalystId,
    coreId?: string,
    plating?: JokerInstance["plating"],
  ) => {
    const isOpen = openTooltip === key;
    const panelId = `${reactId}-${safeId(key)}`;
    return (
      <article
        className={`modifier-rail-slot${state}${isOpen ? " modifier-rail-slot-open" : ""}`}
        key={key}
        data-rarity={rarity}
        data-catalyst={catalystId}
        data-core-id={coreId}
        data-plating={plating}
        onPointerEnter={(event) => hoverTooltip(event, key)}
        onPointerLeave={(event) => hoverTooltip(event, key)}
      >
        <button
          type="button"
          className="modifier-rail-slot-trigger"
          aria-label={`${info.name}, ${info.kind}`}
          aria-describedby={panelId}
          aria-expanded={isOpen}
          onKeyDown={(event) => {
            if (event.key === "Escape") hideTooltip(key);
            else if (coreId) nudgeCore(event, coreId);
          }}
          onClick={() => pressTooltip(key)}
        >
          <span className="modifier-rail-slot-icon" aria-hidden="true">
            <img src={info.art} alt="" className="modifier-rail-slot-sprite" draggable={false} />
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
    <aside ref={rootRef} className={outerClassName} aria-label="보유한 코어와 촉매">
      <section className="modifier-rail-section" aria-labelledby={`${reactId}-cores-title`}>
        <header className="modifier-rail-section-header">
          <h2 id={`${reactId}-cores-title`}>코어</h2>
          <span>{run.jokers.length}/{coreSlots}</span>
        </header>
        <div className="modifier-rail-slots is-cores" data-sortable={!locked && run.jokers.length > 1 ? "" : undefined} {...coreDrag}>
          {run.jokers.map((core, index) => {
            const isCurrent = scoreEvent?.sourceKind === "mod" && scoreEvent.sourceEffectId === core.jokerId;
            const isApplied = scoreEvent ? isCurrent : breakdown?.appliedJokers.some(({ sourceId }) => sourceId === core.jokerId);
            const tunable = core.jokerId === "hot-swap" && onCoreColor;
            const action = (
              <>
                {tunable && <ColorPicker value={core.selectedColor ?? "red"} disabled={locked} onChange={tunable} />}
                <SellButton coins={sellValue(core)} disabled={locked} onSell={() => handleSellCore(core)} />
              </>
            );
            const selectedColor = core.selectedColor ?? "red";
            const extra = tunable && (
              <span className={`modifier-rail-tune-chip is-${selectedColor}`} aria-hidden="true">
                <i className="modifier-rail-tune-dot" />
                <span>{COLOR_LABELS[selectedColor]}</span>
              </span>
            );
            return slot(
              core.instanceId,
              { ...coreInfo(core.jokerId, run.jokers), note: coreNote(run.jokers, index) },
              `${isApplied ? " modifier-rail-slot-applied" : ""}${isCurrent ? " modifier-rail-slot-current" : ""}${tunable ? " is-tunable" : ""}${openCore && coresLink(openCore.jokerId, core.jokerId) ? " is-linked" : ""}`,
              JOKER_CATALOG[core.jokerId].rarity,
              extra,
              action,
              undefined,
              core.instanceId,
              core.plating,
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
            const usable = run.phase === "playing" || (CATALYSTS[id].anywhere && (run.phase === "shop" || run.phase === "select"));
            const blocked = catalystBlock(run, id, selectedCount);
            return slot(
              id,
              catalystInfo(id),
              blocked ? "" : " is-usable",
              CATALYSTS[id].rarity,
              null,
              <>
                {usable && (
                  <button
                    type="button"
                    className="sx-btn is-go"
                    disabled={locked || Boolean(blocked)}
                    onClick={() => { setOpenTooltip(null); onUseCatalyst(id); }}
                  >
                    {blocked ?? "사용"}
                  </button>
                )}
                <SellButton coins={catalystSellValue(id)} disabled={locked} onSell={() => handleSellCatalyst(id)} />
              </>,
              id,
            );
          })}
          {emptySlots(CATALYST_SLOTS - run.catalysts.length, "촉매")}
        </div>
      </section>

      <section className="modifier-rail-section rp-trophy-section" aria-labelledby={`${reactId}-trophies-title`}>
          <header className="modifier-rail-section-header">
            <h2 id={`${reactId}-trophies-title`}>전리품</h2>
            <span>{trophies.length}/{TROPHY_SLOTS}</span>
          </header>

          <div className="modifier-rail-slots rp-trophy-slots">
            <article
              className={`modifier-rail-slot rp-trophy-card${anyTrophyApplied ? " modifier-rail-slot-applied" : ""}${anyTrophyCurrent ? " modifier-rail-slot-current rp-trophy-current" : ""}${openTooltip === "trophies" ? " modifier-rail-slot-open" : ""}`}
              onPointerEnter={(event) => hoverTooltip(event, "trophies")}
              onPointerLeave={(event) => hoverTooltip(event, "trophies")}
            >
              <button
                type="button"
                className="modifier-rail-slot-trigger rp-trophy-trigger"
                aria-label={trophies.length ? `보유 전리품 ${trophies.length}개 보기` : "빈 전리품 칸"}
                aria-describedby={`${reactId}-trophies-panel`}
                aria-expanded={openTooltip === "trophies"}
                onKeyDown={(event) => event.key === "Escape" && hideTooltip("trophies")}
                onClick={() => pressTooltip("trophies")}
              >
                <span className="rp-trophy-grid" data-cols={trophyCols} aria-hidden="true">
                  {trophies.map((trophy, index) => {
                    const effectId = `trophy-${trophy.bossId}`;
                    const isCurrent = scoreEvent?.sourceKind === "trophy"
                      && scoreEvent.sourceEffectId === effectId;
                    const isApplied = scoreEvent
                      ? isCurrent
                      : appliedTrophyEffects.some((effect) => effect.sourceId === effectId);
                    return (
                      <span
                        key={`${trophy.bossId}-${trophy.color ?? "base"}-${index}`}
                        className={`rp-trophy-cell${isApplied ? " is-applied" : ""}${isCurrent ? " is-current" : ""}`}
                      >
                        <BossPortrait bossId={trophy.bossId} className="rp-trophy-portrait" />
                      </span>
                    );
                  })}
                  {Array.from({ length: Math.max(0, TROPHY_SLOTS - trophies.length) }, (_, index) => (
                    <span className="rp-trophy-cell is-empty" key={`empty-${index}`}>+</span>
                  ))}
                </span>
              </button>

              <div className="modifier-rail-panel" id={`${reactId}-trophies-panel`} hidden={openTooltip !== "trophies"}>
                <ul className="sx-panel sx-info rp-trophy-list">
                  {trophies.length === 0 && <li className="is-empty">보스를 이기면 전리품을 하나 받을 수 있습니다</li>}
                  {trophies.map((trophy, index) => {
                    const { name, description } = trophyInfo(trophy);
                    return (
                      <li key={`${trophy.bossId}-${trophy.color ?? "base"}-${index}`}>
                        <BossPortrait bossId={trophy.bossId} className="rp-trophy-list-portrait" />
                        <div>
                          <strong className="sx-info__name">{name}</strong>
                          <p className="sx-info__effect"><EffectText text={description} /></p>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            </article>
          </div>
        </section>
    </aside>
  );
}
