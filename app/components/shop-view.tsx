"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";

import { bossForStage } from "../../lib/game/bosses";
import { CATALYST_SLOTS, CATALYSTS } from "../../lib/game/catalysts";
import {
  HAND_RULES,
  JOKER_CATALOG,
  RARITY_INFO,
  ROUND_INFO,
  SUIT_INFO,
  roundAfter,
} from "../../lib/game/constants";
import { deckOf } from "../../lib/game/decks";
import {
  CARD_ENHANCEMENT_CONFIG,
  CARD_PACK_CONFIG,
  DECK_WORK_CONFIG,
  MINIMUM_RUN_DECK_SIZE,
} from "../../lib/game/garage-config";
import { PACK_DEFINITIONS } from "../../lib/game/packs";
import type {
  CardRarity,
  DeckWorkShopOffer,
  GameCard,
  HandType,
  PackChoice,
  PackOpening,
  RunState,
  ShopOffer,
  ShopState,
} from "../../lib/game/types";
import { VOUCHER_CATALOG, rulesOf } from "../../lib/game/vouchers";
import { boxOf, flyCopy, flyToken, offscreen } from "../fx/flights";
import { fx } from "../fx/stage";
import { InfoCopy, RarityFx, catalystInfo, coatingSummary, coreInfo, type CardInfo } from "./card-info";
import {
  ReactorCoreIcon,
  SuitPixelIcon,
  SupplyHatchIcon,
  cardFramePath,
  coatingArtPath,
  enhancementArtPath,
  packArtPath,
  patternArtPath,
  voucherArtPath,
  workArtPath,
} from "./pixel-art";

const COLOR_ORDER = ["red", "yellow", "green", "blue"] as const;

export interface ShopViewProps {
  readonly run: RunState;
  readonly shopOverride?: ShopState | null;
  readonly disabled?: boolean;
  readonly overlayHost?: HTMLDivElement | null;
  readonly onBuy: (offer: ShopOffer) => void;
  readonly onReroll: () => void;
  readonly onNext: () => void;
  readonly onSelectDeckTarget: (offer: DeckWorkShopOffer, card: GameCard) => void;
  /** An empty list closes the pack without taking anything. */
  readonly onTakePack: (choiceIds: readonly string[], targetCardId?: string) => void;
  readonly onPackOpen: () => void;
  readonly onPackReveal: (index: number) => void;
  /** An epic or legendary offer has just touched down on the counter. */
  readonly onRareLanding?: (rarity: "rare" | "legendary") => void;
}

function isReducedMotion(): boolean {
  if (typeof window === "undefined") return false;
  return (
    Boolean(document.querySelector(".app-shell.reduced-motion"))
    || window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

function runDeck(run: RunState): readonly GameCard[] {
  return run.deck ?? [...run.hand, ...run.drawPile, ...run.discardPile];
}

function offerRarity(offer: ShopOffer): CardRarity | undefined {
  if (offer.kind === "joker") return JOKER_CATALOG[offer.jokerId].rarity;
  if (offer.kind === "catalyst") return CATALYSTS[offer.catalystId].rarity;
  return undefined;
}

function patternButton(): HTMLElement | null {
  return document.querySelector<HTMLElement>('.game-left-rail button[aria-label="패턴 보기"]');
}

function flashPatternButton(button: Element | null): void {
  if (!(button instanceof HTMLElement) || isReducedMotion()) return;
  button.classList.remove("is-pattern-flash");
  void button.offsetWidth;
  button.classList.add("is-pattern-flash");
  window.setTimeout(() => button.classList.remove("is-pattern-flash"), 450);
}

function freeCoreSlot(): Element | null {
  return (
    document.querySelector(".modifier-rail-section:first-child .modifier-rail-empty-slot")
    ?? document.querySelector(".modifier-rail-section:first-child .modifier-rail-slots")
  );
}

function freeCatalystSlot(): Element | null {
  return (
    document.querySelector(".modifier-rail-section.is-catalysts .modifier-rail-empty-slot")
    ?? document.querySelector(".modifier-rail-section.is-catalysts .modifier-rail-slots")
  );
}

function destinationForOffer(offer: ShopOffer, root: HTMLElement | null): Element | null {
  switch (offer.kind) {
    case "joker":
      return freeCoreSlot();
    case "catalyst":
      return freeCatalystSlot();
    case "deck-work":
      return document.querySelector(".deck-pile-dock");
    case "voucher":
      return (
        root?.querySelector(".sx-installed-inline")
        ?? root?.querySelector(".sx-box.is-voucher .sx-voucher-body")
        ?? null
      );
    case "hand-upgrade":
      return patternButton();
    case "card-pack":
      return null;
  }
}

function destinationForPackChoice(choice: PackChoice): Element | null {
  switch (choice.kind) {
    case "modifier":
      return freeCoreSlot();
    case "catalyst":
      return freeCatalystSlot();
    case "pattern":
      return patternButton();
    case "card":
    case "upgrade":
      return document.querySelector(".deck-pile-dock");
  }
}

function patternInfo(handType: HandType, level: number): CardInfo {
  const rule = HAND_RULES[handType];
  return {
    art: patternArtPath(handType),
    name: rule.name,
    kind: `패턴 · ${rule.recipe}`,
    effect: `Lv.${level} → Lv.${level + 1} · 연료 +${rule.chipsPerLevel} · 온도 +${rule.multiplierPerLevel}`,
  };
}

function offerInfo(offer: ShopOffer, run: RunState): CardInfo {
  switch (offer.kind) {
    case "joker":
      return coreInfo(offer.jokerId);
    case "catalyst":
      return catalystInfo(offer.catalystId);
    case "hand-upgrade":
      return patternInfo(offer.handType, run.handLevels[offer.handType]);
    case "deck-work": {
      const { name, description } = DECK_WORK_CONFIG[offer.work];
      return {
        art: workArtPath(offer.work, offer.targetColor),
        name,
        kind: "덱 개조",
        effect: offer.targetColor ? `선택한 카드를 ${SUIT_INFO[offer.targetColor].name} 원소로 바꿉니다.` : description,
      };
    }
    case "card-pack": {
      const { name, description } = CARD_PACK_CONFIG[offer.packKind];
      return { art: packArtPath(offer.packKind), name, kind: "카드팩", effect: description };
    }
    case "voucher": {
      const { name, description } = VOUCHER_CATALOG[offer.voucherId];
      return { art: voucherArtPath(offer.voucherId), name, kind: "노심 설비", effect: description, note: "이번 런 내내 유지" };
    }
  }
}

/** Why an offer cannot be bought right now, or null. Slots come before money: money may still come. */
function blockedReason(offer: ShopOffer, run: RunState): string | null {
  const { coreSlots } = rulesOf(run);
  const coresFull = (count: number) => run.jokers.length + count > coreSlots;
  const catalystsFull = run.catalysts.length >= CATALYST_SLOTS;
  if (offer.kind === "joker" && coresFull(1)) return "코어 슬롯 가득";
  if (offer.kind === "catalyst" && run.catalysts.includes(offer.catalystId)) return "이미 가지고 있음";
  if (offer.kind === "catalyst" && catalystsFull) return "촉매 슬롯 가득";
  if (offer.kind === "deck-work" && offer.work === "remove" && runDeck(run).length <= MINIMUM_RUN_DECK_SIZE) {
    return `덱 최소 ${MINIMUM_RUN_DECK_SIZE}장`;
  }
  if (offer.kind === "card-pack") {
    const { contents, pickCount } = PACK_DEFINITIONS[offer.packKind];
    if (contents === "modifier" && coresFull(pickCount)) return "코어 슬롯 가득";
    if (contents === "catalyst" && catalystsFull) return "촉매 슬롯 가득";
    if (contents === "upgrade" && runDeck(run).every((card) => card.enhancement)) return "강화할 카드 없음";
  }
  return run.coins < offer.price ? `${offer.price - run.coins}¢ 부족` : null;
}

function targetBlockedReason(offer: DeckWorkShopOffer, card: GameCard): string | null {
  if (offer.work === "shift-up" && card.rank === 9) return "9는 올릴 수 없음";
  if (offer.work === "shift-down" && card.rank === 0) return "0은 내릴 수 없음";
  if (offer.work === "recolor" && offer.targetColor === card.color) return "이미 같은 원소";
  if ((offer.work === "charge" || offer.work === "amplify") && card.enhancement) return "이미 강화됨";
  return null;
}

function NumberFace({ card }: { readonly card: GameCard }) {
  return (
    <span
      className="sx-face"
      data-color={card.color}
      data-enhancement={card.enhancement}
      data-coating={card.coating}
      style={{ backgroundImage: `url("${cardFramePath(card.color)}")` }}
    >
      <SuitPixelIcon color={card.color} className="sx-face__suit" />
      <b>{card.rank}</b>
      {card.coating && (
        <img
          src={coatingArtPath(card.coating)}
          alt=""
          className="sx-face__coating"
          draggable={false}
          aria-hidden="true"
        />
      )}
      {card.enhancement && <small>{CARD_ENHANCEMENT_CONFIG[card.enhancement].name}</small>}
    </span>
  );
}

function Tick() {
  return <span className="sx-tick" aria-hidden="true">✓</span>;
}

/** Says in words which card is about to be changed, and into what. */
function PickedLine({ card, change }: { readonly card: GameCard | undefined; readonly change: string }) {
  return (
    <p className="sx-picked" role="status">
      {card ? <><b>{SUIT_INFO[card.color].name} {card.rank}</b>에 {change} 적용</> : `${change} — 적용할 카드를 고르세요`}
    </p>
  );
}

/** The whole deck as small cards, one row per element, to pick a target from. */
function DeckPicker({
  cards,
  selectedId,
  blocked = () => null,
  onPick,
}: {
  readonly cards: readonly GameCard[];
  readonly selectedId?: string | null;
  readonly blocked?: (card: GameCard) => string | null;
  readonly onPick: (card: GameCard, element: HTMLButtonElement) => void;
}) {
  return (
    <div className="sx-picker" data-picked={selectedId ? "" : undefined}>
      {COLOR_ORDER.map((color) => {
        const suit = cards.filter((card) => card.color === color).sort((a, b) => a.rank - b.rank);
        return suit.length > 0 && (
          <div className="sx-picker__row" key={color}>
            {suit.map((card) => {
              const reason = blocked(card);
              const coating = coatingSummary(card);
              const detail = [
                card.enhancement ? `${CARD_ENHANCEMENT_CONFIG[card.enhancement].name} · ${CARD_ENHANCEMENT_CONFIG[card.enhancement].description}` : null,
                coating,
              ].filter(Boolean).join(" / ");
              return (
                <button
                  type="button"
                  key={card.id}
                  disabled={Boolean(reason)}
                  aria-pressed={selectedId === card.id}
                  title={reason ?? (detail || undefined)}
                  aria-label={`${SUIT_INFO[color].name} ${card.rank}${detail ? `, ${detail}` : ""}`}
                  onClick={(event) => onPick(card, event.currentTarget)}
                >
                  <NumberFace card={card} />
                  {selectedId === card.id && <Tick />}
                </button>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}

type PanelSide = "below" | "above";

/** A card-sized cell. Hover or tap brings up the detail panel. */
function CardCell({
  id,
  info,
  price,
  sold = false,
  active,
  dealDelayMs,
  dealKey,
  flashing = false,
  onHover,
  onToggle,
}: {
  readonly id: string;
  readonly info: CardInfo;
  readonly price?: { readonly value: number; readonly short: boolean };
  readonly sold?: boolean;
  readonly active: boolean;
  readonly dealDelayMs?: number;
  readonly dealKey?: number;
  readonly flashing?: boolean;
  readonly onHover: (id: string | null) => void;
  readonly onToggle: (id: string) => void;
}) {
  const rarity = sold ? undefined : info.rarity;
  const showTag = !sold && rarity && rarity !== "common";
  const cellStyle: CSSProperties | undefined =
    dealDelayMs !== undefined ? ({ "--deal-delay": `${dealDelayMs}ms` } as CSSProperties) : undefined;

  return (
    <div
      className={`sx-cell${dealDelayMs !== undefined ? " is-dealing" : ""}${flashing ? " is-rarity-flash" : ""}`}
      style={cellStyle}
      data-cell={id}
      data-deal-key={dealKey}
      data-rarity={rarity}
      data-active={active || undefined}
      data-sold={sold || undefined}
    >
      {price && !sold && (
        <span className="sx-badges">
          <span className="sx-price" data-short={price.short || undefined}>{price.value}¢</span>
          {showTag && (
            <span className="sx-rarity-tag" data-rarity={rarity}>
              {RARITY_INFO[rarity].name}
            </span>
          )}
        </span>
      )}
      <button
        type="button"
        className="sx-card"
        data-rarity={rarity}
        disabled={sold}
        aria-expanded={active}
        aria-label={`${info.name}, ${info.effect}${price ? `, ${price.value}코인` : ""}${sold ? ", 구매함" : ""}`}
        // A card dealt under a resting pointer keeps quiet until the pointer really moves.
        onPointerMove={(event) => event.pointerType === "mouse" && (event.movementX || event.movementY) && onHover(id)}
        onPointerLeave={(event) => event.pointerType === "mouse" && onHover(null)}
        onClick={() => onToggle(id)}
      >
        <RarityFx rarity={rarity} />
        <img src={info.art} alt="" draggable={false} />
      </button>
      <span className="sx-name">{sold ? "구매함" : info.name}</span>
    </div>
  );
}

function PackOpeningView({
  opening,
  run,
  onTake,
  onOpen,
  onReveal,
}: {
  readonly opening: PackOpening;
  readonly run: RunState;
  readonly onTake: (choiceIds: readonly string[], targetCardId?: string) => void;
  readonly onOpen: () => void;
  readonly onReveal: (index: number) => void;
}) {
  const choices = useMemo(() => opening.choices.map((choice): PackChoice => {
    if ("kind" in choice) return choice;
    const card = choice as unknown as GameCard;
    return { id: card.id, kind: "card", rarity: card.rarity ?? "common", card };
  }), [opening]);
  const [revealed, setRevealed] = useState(-1);
  const [picked, setPicked] = useState<readonly string[]>([]);
  const [targetId, setTargetId] = useState<string | null>(null);
  const packRef = useRef<HTMLElement>(null);
  const pickCount = opening.pickCount ?? 1;
  const needsTarget = PACK_DEFINITIONS[opening.packKind].contents === "upgrade";
  const ready = revealed >= choices.length;
  const filled = picked.length === pickCount;
  const targets = runDeck(run).filter((card) => !card.enhancement);
  const pickedNames = choices.filter(({ id }) => picked.includes(id)).map((choice) => describe(choice).name).join(" · ");
  const cues = useRef({ onOpen, onReveal });

  useEffect(() => {
    const timers = [
      window.setTimeout(() => cues.current.onOpen(), 60),
      window.setTimeout(() => setRevealed(0), 620),
      ...choices.map((_, index) => window.setTimeout(() => {
        cues.current.onReveal(index);
        setRevealed(index + 1);
      }, 760 + index * 210)),
    ];
    return () => timers.forEach((timer) => window.clearTimeout(timer));
  }, [choices]);

  function describe(choice: PackChoice): CardInfo {
    switch (choice.kind) {
      case "modifier": return coreInfo(choice.jokerId);
      case "catalyst": return catalystInfo(choice.catalystId);
      case "pattern": return patternInfo(choice.handType, run.handLevels[choice.handType]);
      case "upgrade": {
        const { name, description } = CARD_ENHANCEMENT_CONFIG[choice.enhancement];
        return { art: enhancementArtPath(choice.enhancement), name, kind: "카드 강화", rarity: choice.rarity, effect: description };
      }
      case "card": {
        const { enhancement, color, rank } = choice.card;
        const coating = coatingSummary(choice.card);
        const parts = [
          enhancement ? CARD_ENHANCEMENT_CONFIG[enhancement].description : null,
          coating,
        ].filter(Boolean);
        return {
          art: "",
          name: `${SUIT_INFO[color].name} ${rank}`,
          kind: "숫자 카드",
          rarity: choice.rarity,
          effect: parts.length > 0 ? parts.join(" · ") : "덱에 추가됩니다",
        };
      }
    }
  }

  function toggle(id: string) {
    if (picked.includes(id)) setPicked(picked.filter((other) => other !== id));
    else setPicked([...picked, id].slice(-pickCount));
  }

  function finishPack(chosenIds: readonly string[], target?: string) {
    const host = packRef.current;
    if (host) {
      let dropIndex = 0;
      for (const choice of choices) {
        const cardEl = host.querySelector<HTMLElement>(`[data-choice-id="${CSS.escape(choice.id)}"] .sx-choice__card`);
        if (!cardEl) continue;
        if (chosenIds.includes(choice.id)) {
          const dest = destinationForPackChoice(choice);
          if (dest) {
            flyCopy(cardEl, boxOf(dest), {
              duration: 340,
              arc: 28,
              spin: choice.kind === "pattern" ? 0 : -6,
              onLand: choice.kind === "pattern" ? () => flashPatternButton(dest) : undefined,
            });
          }
        } else {
          flyCopy(cardEl, offscreen(boxOf(cardEl), "bottom"), {
            delay: dropIndex * 45,
            duration: 280,
            spin: (dropIndex % 2 === 0 ? -1 : 1) * 12,
            fade: true,
          });
          dropIndex += 1;
        }
      }
    }
    onTake(chosenIds, target);
  }

  return (
    <div className="sx-overlay" role="dialog" aria-modal="true" aria-labelledby="sx-pack-title">
      <section className="sx-pack" ref={packRef} data-target={needsTarget && filled ? "" : undefined} data-filled={filled ? "" : undefined}>
        <header>
          <h2 id="sx-pack-title">{CARD_PACK_CONFIG[opening.packKind].name}</h2>
          <p>{choices.length}장 중 {pickCount}장 선택 · {picked.length}/{pickCount}</p>
        </header>

        {revealed < 0 ? (
          <div className="sx-pack__sealed"><img src={packArtPath(opening.packKind)} alt="" /></div>
        ) : (
          <div className="sx-pack__choices">
            {choices.map((choice, index) => {
              const info = describe(choice);
              const shown = index < revealed;
              const rarity = shown ? choice.rarity : undefined;
              return (
                <button
                  type="button"
                  key={choice.id}
                  className="sx-choice"
                  data-choice-id={choice.id}
                  data-shown={shown || undefined}
                  disabled={!ready}
                  aria-pressed={picked.includes(choice.id)}
                  aria-label={shown ? `${info.name}, ${info.effect}` : `뒤집힌 카드 ${index + 1}`}
                  onClick={() => toggle(choice.id)}
                >
                  <span className="sx-choice__card" data-rarity={rarity} data-shown={shown || undefined}>
                    <RarityFx rarity={rarity} />
                    {!shown && <img className="sx-choice__back" src={`/art/backs/${deckOf(run).id}.png`} alt="" />}
                    {choice.kind === "card" ? <NumberFace card={choice.card} /> : <img src={info.art} alt="" />}
                    {picked.includes(choice.id) && <Tick />}
                  </span>
                  <span className="sx-info"><InfoCopy info={info} /></span>
                </button>
              );
            })}
          </div>
        )}

        {needsTarget && filled && (
          <div className="sx-pack__target">
            <PickedLine card={targets.find(({ id }) => id === targetId)} change={pickedNames} />
            <DeckPicker cards={targets} selectedId={targetId} onPick={(card) => setTargetId(card.id)} />
          </div>
        )}

        <footer>
          <button type="button" className="sx-btn" disabled={!ready} onClick={() => finishPack([])}>받지 않기</button>
          <button
            type="button"
            className="sx-btn is-go"
            disabled={!ready || !filled || (needsTarget && !targetId)}
            onClick={() => finishPack(picked, targetId ?? undefined)}
          >
            받기
          </button>
        </footer>
      </section>
    </div>
  );
}

const NO_OFFERS: readonly ShopOffer[] = [];
const PANEL_GAP = 8;

/** Compute staggered drop delays, placing rare & legendary offers last with a beat of silence. */
function buildDealSchedule(batch: readonly ShopOffer[], baseDelayMs: number): ReadonlyMap<string, number> {
  const normal: ShopOffer[] = [];
  const rare: ShopOffer[] = [];
  const legendary: ShopOffer[] = [];
  for (const item of batch) {
    const r = offerRarity(item);
    if (r === "legendary") legendary.push(item);
    else if (r === "rare") rare.push(item);
    else normal.push(item);
  }
  const map = new Map<string, number>();
  let cursor = baseDelayMs;
  for (const item of normal) {
    map.set(item.id, cursor);
    cursor += 60;
  }
  for (const item of rare) {
    cursor += 200;
    map.set(item.id, cursor);
    cursor += 90;
  }
  for (const item of legendary) {
    cursor += 260;
    map.set(item.id, cursor);
    cursor += 110;
  }
  return map;
}

export function ShopView({
  run,
  shopOverride,
  disabled = false,
  overlayHost = null,
  onBuy,
  onReroll,
  onNext,
  onSelectDeckTarget,
  onTakePack,
  onPackOpen,
  onPackReveal,
  onRareLanding,
}: ShopViewProps) {
  const shop = run.shop ?? shopOverride ?? null;
  const offers = shop?.offers ?? NO_OFFERS;
  const sold = new Set(shop?.soldOfferIds ?? []);
  const rack = offers.filter(({ kind }) => kind !== "card-pack" && kind !== "voucher");
  const packs = offers.filter(({ kind }) => kind === "card-pack");
  const voucher = offers.find(({ kind }) => kind === "voucher");
  const rerollCost = shop?.rerollCost ?? 0;
  const shopId = shop?.id ?? "";
  const rerolls = shop?.rerolls ?? 0;

  const [hovered, setHovered] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [targetOffer, setTargetOffer] = useState<DeckWorkShopOffer | null>(null);
  const [targetPick, setTargetPick] = useState<GameCard | null>(null);
  const [panelStyle, setPanelStyle] = useState<CSSProperties>({ visibility: "hidden" });
  const [flashingIds, setFlashingIds] = useState<ReadonlySet<string>>(() => new Set());
  const rootRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const hoverTimer = useRef(0);

  // Deal schedule: full counter on shop entry, rack-only on reroll.
  const dealSchedule = useMemo(() => {
    if (isReducedMotion() || offers.length === 0) return new Map<string, number>();
    const batch = rerolls > 0
      ? rack
      : [...rack, ...(voucher ? [voucher] : []), ...packs];
    const baseDelay = rerolls > 0 ? 40 : 160;
    return buildDealSchedule(batch, baseDelay);
    // Recompute only when the shop or reroll batch changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shopId, rerolls]);

  // Trigger landing flash & fx.hit for rare / legendary offers in the current deal batch.
  useEffect(() => {
    if (isReducedMotion() || dealSchedule.size === 0) return;
    const timers: number[] = [];
    for (const item of offers) {
      const delay = dealSchedule.get(item.id);
      if (delay === undefined) continue;
      const rarity = offerRarity(item);
      if (rarity !== "rare" && rarity !== "legendary") continue;
      const landAt = delay + 170;
      const startTimer = window.setTimeout(() => {
        setFlashingIds((prev) => {
          const next = new Set(prev);
          next.add(item.id);
          return next;
        });
        const cardEl = rootRef.current?.querySelector<HTMLElement>(`[data-cell="${CSS.escape(item.id)}"] .sx-card`);
        onRareLanding?.(rarity);
        fx.hit({
          shake: rarity === "legendary" ? 0.36 : 0.16,
          surge: rarity === "legendary" ? 0.68 : 0.34,
          theme: rarity === "legendary" ? "gold" : "void",
          color: rarity === "legendary" ? "#ffd36b" : "#b66dff",
          from: cardEl,
          power: rarity === "legendary" ? 1.8 : 1.1,
        });
        const endTimer = window.setTimeout(() => {
          setFlashingIds((prev) => {
            if (!prev.has(item.id)) return prev;
            const next = new Set(prev);
            next.delete(item.id);
            return next;
          });
        }, rarity === "legendary" ? 580 : 480);
        timers.push(endTimer);
      }, landAt);
      timers.push(startTimer);
    }
    return () => {
      timers.forEach((timer) => window.clearTimeout(timer));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shopId, rerolls]);

  const activeId = selected ?? hovered;
  const offer = offers.find(({ id }) => id === activeId && !sold.has(id));
  const info = offer ? offerInfo(offer, run) : null;
  const blocked = offer ? blockedReason(offer, run) : null;
  const side: PanelSide = offer && (offer.kind === "card-pack" || offer.kind === "voucher") ? "above" : "below";

  const next = useMemo(() => {
    const { round, newStage } = roundAfter(run.round);
    const ante = run.ante + Number(newStage);
    return { round, ante, boss: bossForStage(run, ante) };
  }, [run]);
  const nextLabel = next.round === "boss" ? next.boss.bossName : ROUND_INFO[next.round].name;

  useEffect(() => () => {
    window.clearTimeout(hoverTimer.current);
  }, []);

  useEffect(() => {
    if (!selected) return;
    const close = (event: Event) => {
      if (event instanceof KeyboardEvent ? event.key === "Escape" : !(event.target as HTMLElement | null)?.closest(".sx-cell, .sx-panel")) {
        setSelected(null);
      }
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, [selected]);

  // Offsets, not client rects: a portrait phone shows the whole app rotated.
  useLayoutEffect(() => {
    const root = rootRef.current;
    const panel = panelRef.current;
    const card = activeId ? root?.querySelector<HTMLElement>(`[data-cell="${CSS.escape(activeId)}"] .sx-card`) : null;
    if (!root || !panel || !card) return;
    let left = card.offsetWidth / 2;
    let top = 0;
    for (let node: HTMLElement | null = card; node && node !== root; node = node.offsetParent as HTMLElement | null) {
      left += node.offsetLeft;
      top += node.offsetTop;
    }
    const maxLeft = root.clientWidth - panel.offsetWidth - PANEL_GAP;
    const wantedTop = side === "above" ? top - panel.offsetHeight - PANEL_GAP : top + card.offsetHeight + PANEL_GAP;
    setPanelStyle({
      left: Math.max(PANEL_GAP, Math.min(maxLeft, left - panel.offsetWidth / 2)),
      top: Math.max(PANEL_GAP, Math.min(root.clientHeight - panel.offsetHeight - PANEL_GAP, wantedTop)),
    });
  }, [activeId, side, info?.effect, blocked]);

  /** Leaving a card waits a moment, so the pointer can reach the panel. */
  function hover(id: string | null) {
    window.clearTimeout(hoverTimer.current);
    if (id) setHovered(id);
    else hoverTimer.current = window.setTimeout(() => setHovered(null), 140);
  }

  function clearActive() {
    window.clearTimeout(hoverTimer.current);
    setSelected(null);
    setHovered(null);
  }

  function handleReroll() {
    clearActive();
    const cards = rootRef.current?.querySelectorAll<HTMLElement>(".sx-rack .sx-cell:not([data-sold]) .sx-card");
    cards?.forEach((cardEl, index) => {
      flyCopy(cardEl, offscreen(boxOf(cardEl), index % 2 === 0 ? "top" : "bottom"), {
        delay: index * 35,
        duration: 260,
        spin: (index % 2 === 0 ? -1 : 1) * 14,
        fade: true,
      });
    });
    onReroll();
  }

  function buy(wanted: ShopOffer) {
    if (disabled) return;
    clearActive();
    if (wanted.kind === "deck-work") {
      setTargetOffer(wanted);
      return;
    }
    const cardEl = rootRef.current?.querySelector<HTMLElement>(`[data-cell="${CSS.escape(wanted.id)}"] .sx-card`);
    const walletEl = document.querySelector(".mobile-run-rail-wallet");
    if (cardEl && walletEl) {
      flyToken(`−${wanted.price}¢`, walletEl, cardEl, { duration: 240, arc: 22 });
    }
    if (cardEl && wanted.kind !== "card-pack") {
      const dest = destinationForOffer(wanted, rootRef.current);
      if (dest) {
        flyCopy(cardEl, boxOf(dest), {
          duration: 320,
          arc: 28,
          spin: wanted.kind === "voucher" ? 0 : -6,
          onLand: wanted.kind === "hand-upgrade" ? () => flashPatternButton(dest) : undefined,
        });
      }
    }
    onBuy(wanted);
  }

  const offerCell = (wanted: ShopOffer): ReactNode => (
    <CardCell
      key={`${wanted.id}:${rerolls}`}
      id={wanted.id}
      info={offerInfo(wanted, run)}
      price={{ value: wanted.price, short: run.coins < wanted.price }}
      sold={sold.has(wanted.id)}
      active={activeId === wanted.id}
      dealDelayMs={dealSchedule.get(wanted.id)}
      dealKey={rerolls}
      flashing={flashingIds.has(wanted.id)}
      onHover={hover}
      onToggle={(cellId) => setSelected((current) => (current === cellId ? null : cellId))}
    />
  );

  const installedVouchers = run.vouchers ?? [];

  function closeTarget() {
    setTargetOffer(null);
    setTargetPick(null);
  }

  const overlays = (
    <>
      {targetOffer && (
        <div className="sx-overlay" role="dialog" aria-modal="true" aria-labelledby="sx-target-title">
          <section className="sx-pack">
            <header>
              <h2 id="sx-target-title">{DECK_WORK_CONFIG[targetOffer.work].name}</h2>
              <p>{offerInfo(targetOffer, run).effect}</p>
            </header>
            <PickedLine card={targetPick ?? undefined} change={DECK_WORK_CONFIG[targetOffer.work].name} />
            <DeckPicker
              cards={runDeck(run)}
              selectedId={targetPick?.id}
              blocked={(card) => targetBlockedReason(targetOffer, card)}
              onPick={setTargetPick}
            />
            <footer>
              <button type="button" className="sx-btn" onClick={closeTarget}>돌아가기</button>
              <button
                type="button"
                className="sx-btn is-go"
                disabled={!targetPick}
                onClick={(event) => {
                  if (!targetPick) return;
                  const cardEl = event.currentTarget.closest(".sx-pack")?.querySelector<HTMLElement>('.sx-picker [aria-pressed="true"]');
                  const walletEl = document.querySelector(".mobile-run-rail-wallet");
                  const deckEl = document.querySelector(".deck-pile-dock");
                  if (walletEl && cardEl) flyToken(`−${targetOffer.price}¢`, walletEl, cardEl, { duration: 240 });
                  if (deckEl && cardEl) flyCopy(cardEl, boxOf(deckEl), { duration: 320, arc: 24, fade: true });
                  closeTarget();
                  onSelectDeckTarget(targetOffer, targetPick);
                }}
              >
                적용 {targetOffer.price}¢
              </button>
            </footer>
          </section>
        </div>
      )}

      {run.packOpening && (
        <PackOpeningView
          key={run.packOpening.offerId}
          opening={run.packOpening}
          run={run}
          onOpen={onPackOpen}
          onReveal={onPackReveal}
          onTake={onTakePack}
        />
      )}
    </>
  );

  return (
    <div className="sx-shop rf-shop" ref={rootRef} aria-label="연료 보급소 진열대">
      <div className="sx-counter">
        <div className="sx-actions">
          <button
            type="button"
            className="sx-next-btn"
            data-boss={next.round === "boss" || undefined}
            disabled={disabled || Boolean(run.packOpening)}
            onClick={onNext}
          >
            <span className="sx-act__head">
              <ReactorCoreIcon className="sx-act__icon" />
              <span className="sx-act__title">노심 재가동</span>
            </span>
            <span className="sx-act__sub">다음: {nextLabel}</span>
          </button>
          <button
            type="button"
            className="sx-reroll-btn"
            disabled={disabled || !shop || run.coins < rerollCost || Boolean(run.packOpening)}
            onClick={handleReroll}
          >
            <span className="sx-act__head">
              <SupplyHatchIcon className="sx-act__icon" />
              <span className="sx-act__title">재보급</span>
            </span>
            <span className="sx-coin-plate">{rerollCost}¢</span>
          </button>
        </div>

        <section className="sx-row sx-rack" data-count={rack.length} aria-label="진열대">
          {rack.map(offerCell)}
        </section>

        <section className="sx-box is-voucher" aria-label="노심 설비">
          <h2>노심 설비</h2>
          <div className="sx-voucher-body">
            <div className="sx-row">
              {voucher ? offerCell(voucher) : <p className="sx-empty">다음 스테이지에<br />새 설비 입고</p>}
            </div>
            {installedVouchers.length > 0 && (
              <ul className="sx-installed-inline" aria-label="설치한 설비">
                {installedVouchers.map((id) => (
                  <li key={id} title={`${VOUCHER_CATALOG[id].name} · ${VOUCHER_CATALOG[id].description}`}>
                    <img src={voucherArtPath(id)} alt={`${VOUCHER_CATALOG[id].name}, ${VOUCHER_CATALOG[id].description}`} />
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        <section className="sx-box is-packs" aria-label="카드팩">
          <h2>카드팩</h2>
          <div className="sx-row">
            {packs.length > 0 ? packs.map(offerCell) : <p className="sx-empty">곧 입고됩니다</p>}
          </div>
        </section>
      </div>

      {info && !run.packOpening && (
        <div
          className="sx-panel sx-info"
          ref={panelRef}
          style={panelStyle}
          onPointerEnter={() => activeId && hover(activeId)}
          onPointerLeave={(event) => event.pointerType === "mouse" && hover(null)}
        >
          <InfoCopy info={info} />
          {offer && (
            <button type="button" className="sx-btn is-go" disabled={disabled || Boolean(blocked)} onClick={() => buy(offer)}>
              {blocked ?? `${offer.kind === "card-pack" ? "열기" : offer.kind === "deck-work" ? "카드 고르기" : "구매"} ${offer.price}¢`}
            </button>
          )}
        </div>
      )}

      {overlayHost ? createPortal(overlays, overlayHost) : overlays}
    </div>
  );
}
