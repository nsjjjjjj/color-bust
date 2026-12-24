"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";

import { bossForStage } from "../../lib/game/bosses";
import {
  HAND_RULES,
  JOKER_CATALOG,
  ROUND_INFO,
  SUIT_INFO,
  UNO_MODULE_CATALOG,
  UNO_SLOT_LIMIT,
  roundAfter,
  roundsUntilBoss,
} from "../../lib/game/constants";
import { sellValue } from "../../lib/game/engine";
import { deckOf, targetFor } from "../../lib/game/decks";
import {
  CARD_ENHANCEMENT_CONFIG,
  CARD_PACK_CONFIG,
  DECK_WORK_CONFIG,
  MINIMUM_RUN_DECK_SIZE,
  RESERVE_BONUS_STEP,
} from "../../lib/game/garage-config";
import { PACK_DEFINITIONS } from "../../lib/game/packs";
import type {
  CardRarity,
  CommunityUnoCard,
  DeckWorkShopOffer,
  GameCard,
  HandType,
  JokerId,
  PackChoice,
  PackOpening,
  RunState,
  ShopOffer,
} from "../../lib/game/types";
import { VOUCHER_CATALOG, rulesOf } from "../../lib/game/vouchers";
import {
  ReactorCoreIcon,
  SuitPixelIcon,
  SupplyHatchIcon,
  cardFramePath,
  catalystArtPath,
  enhancementArtPath,
  modArtPath,
  packArtPath,
  patternArtPath,
  voucherArtPath,
  workArtPath,
} from "./pixel-art";

const RARITY_LABELS: Readonly<Record<CardRarity, string>> = {
  common: "일반",
  uncommon: "고급",
  rare: "희귀",
  legendary: "전설",
};

const COLOR_ORDER = ["red", "yellow", "green", "blue"] as const;

/** Everything the detail panel shows about one card. */
interface CardInfo {
  readonly art: string;
  readonly name: string;
  readonly kind: string;
  readonly rarity?: CardRarity;
  readonly effect: string;
  readonly note?: string;
}

export interface ShopViewProps {
  readonly run: RunState;
  readonly notice?: string;
  readonly onBuy: (offer: ShopOffer) => void;
  readonly onReroll: () => void;
  readonly onSell: (instanceId: string) => void;
  readonly onNext: () => void;
  readonly onSelectDeckTarget: (offer: DeckWorkShopOffer, card: GameCard) => void;
  /** An empty list closes the pack without taking anything. */
  readonly onTakePack: (choiceIds: readonly string[], targetCardId?: string) => void;
  readonly onPackOpen: () => void;
  readonly onPackReveal: (index: number) => void;
  readonly onOpenHands: () => void;
  readonly onOpenDeck: () => void;
}

function runDeck(run: RunState): readonly GameCard[] {
  return run.deck ?? [...run.hand, ...run.drawPile, ...run.discardPile];
}

function coreInfo(jokerId: JokerId): CardInfo {
  const { name, description, rarity } = JOKER_CATALOG[jokerId];
  return { art: modArtPath(jokerId), name, kind: "코어", rarity, effect: description };
}

function catalystInfo(card: CommunityUnoCard): CardInfo {
  const text = (ids: CommunityUnoCard["positiveModules"] | CommunityUnoCard["negativeModules"]) =>
    ids.map((id) => UNO_MODULE_CATALOG[id]?.description ?? id).join(" · ");
  return {
    art: catalystArtPath(card.id),
    name: card.name,
    kind: "촉매 · 라운드당 1회",
    effect: text(card.positiveModules),
    note: `대가: ${text(card.negativeModules)}`,
  };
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
    case "community-uno":
      return catalystInfo(offer.card);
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
  const catalystsFull = run.communityUno.length >= UNO_SLOT_LIMIT;
  if (offer.kind === "joker" && coresFull(1)) return "코어 슬롯 가득";
  if (offer.kind === "community-uno" && catalystsFull) return "촉매 슬롯 가득";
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

/** Colours the numbers the way the rail does: fuel blue, temperature red, coins gold. */
export function EffectText({ text }: { readonly text: string }) {
  const parts = text.split(/(연료 [+-]\d+|온도(?: 배율)? [+×-][\d.]+|[+×-][\d.]+[¢%]?|\d+¢|Lv\.\d+ → Lv\.\d+)/g);
  return parts.map((part, index) => {
    const tone = /^연료/.test(part) ? "fuel" : /^온도|^×/.test(part) ? "heat" : /¢$|^Lv/.test(part) ? "coin" : null;
    return tone && index % 2 === 1 ? <b className={`sx-tone is-${tone}`} key={index}>{part}</b> : part;
  });
}

function InfoCopy({ info }: { readonly info: CardInfo }) {
  return (
    <>
      <small className="sx-info__kind" data-rarity={info.rarity}>
        {info.kind}{info.rarity ? ` · ${RARITY_LABELS[info.rarity]}` : ""}
      </small>
      <strong className="sx-info__name">{info.name}</strong>
      <p className="sx-info__effect"><EffectText text={info.effect} /></p>
      {info.note && <p className="sx-info__note"><EffectText text={info.note} /></p>}
    </>
  );
}

function NumberFace({ card }: { readonly card: GameCard }) {
  return (
    <span className="sx-face" data-color={card.color} data-enhancement={card.enhancement} style={{ backgroundImage: `url("${cardFramePath(card.color)}")` }}>
      <SuitPixelIcon color={card.color} className="sx-face__suit" />
      <b>{card.rank}</b>
      {card.enhancement && <small>{CARD_ENHANCEMENT_CONFIG[card.enhancement].name}</small>}
    </span>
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
  readonly onPick: (card: GameCard) => void;
}) {
  return (
    <div className="sx-picker">
      {COLOR_ORDER.map((color) => {
        const suit = cards.filter((card) => card.color === color).sort((a, b) => a.rank - b.rank);
        return suit.length > 0 && (
          <div className="sx-picker__row" key={color}>
            {suit.map((card) => {
              const reason = blocked(card);
              return (
                <button
                  type="button"
                  key={card.id}
                  disabled={Boolean(reason)}
                  aria-pressed={selectedId === card.id}
                  title={reason ?? undefined}
                  aria-label={`${SUIT_INFO[color].name} ${card.rank}${card.enhancement ? `, ${CARD_ENHANCEMENT_CONFIG[card.enhancement].name}` : ""}`}
                  onClick={() => onPick(card)}
                >
                  <NumberFace card={card} />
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
  busy = false,
  active,
  onHover,
  onToggle,
}: {
  readonly id: string;
  readonly info: CardInfo;
  readonly price?: { readonly value: number; readonly short: boolean };
  readonly sold?: boolean;
  readonly busy?: boolean;
  readonly active: boolean;
  readonly onHover: (id: string | null) => void;
  readonly onToggle: (id: string) => void;
}) {
  return (
    <div className="sx-cell" data-cell={id} data-active={active || undefined} data-sold={sold || undefined} data-busy={busy || undefined}>
      {price && !sold && <span className="sx-price" data-short={price.short || undefined}>{price.value}¢</span>}
      <button
        type="button"
        className="sx-card"
        disabled={sold}
        aria-expanded={active}
        aria-label={`${info.name}, ${info.effect}${price ? `, ${price.value}코인` : ""}${sold ? ", 구매함" : ""}`}
        onPointerEnter={(event) => event.pointerType === "mouse" && onHover(id)}
        onPointerLeave={(event) => event.pointerType === "mouse" && onHover(null)}
        onClick={() => onToggle(id)}
      >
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
  const pickCount = opening.pickCount ?? 1;
  const needsTarget = PACK_DEFINITIONS[opening.packKind].contents === "upgrade";
  const ready = revealed >= choices.length;
  const filled = picked.length === pickCount;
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
      case "catalyst": return catalystInfo(choice.card);
      case "pattern": return patternInfo(choice.handType, run.handLevels[choice.handType]);
      case "upgrade": {
        const { name, description } = CARD_ENHANCEMENT_CONFIG[choice.enhancement];
        return { art: enhancementArtPath(choice.enhancement), name, kind: "카드 강화", rarity: choice.rarity, effect: description };
      }
      case "card": {
        const { enhancement, color, rank } = choice.card;
        return {
          art: "",
          name: `${SUIT_INFO[color].name} ${rank}`,
          kind: "숫자 카드",
          rarity: choice.rarity,
          effect: enhancement ? CARD_ENHANCEMENT_CONFIG[enhancement].description : "덱에 추가됩니다",
        };
      }
    }
  }

  function toggle(id: string) {
    if (picked.includes(id)) setPicked(picked.filter((other) => other !== id));
    else setPicked([...picked, id].slice(-pickCount));
  }

  return (
    <div className="sx-overlay" role="dialog" aria-modal="true" aria-labelledby="sx-pack-title">
      <section className="sx-pack" data-target={needsTarget && filled ? "" : undefined}>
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
              return (
                <button
                  type="button"
                  key={choice.id}
                  className="sx-choice"
                  data-shown={shown || undefined}
                  disabled={!ready}
                  aria-pressed={picked.includes(choice.id)}
                  aria-label={shown ? `${info.name}, ${info.effect}` : `뒤집힌 카드 ${index + 1}`}
                  onClick={() => toggle(choice.id)}
                >
                  <span className="sx-choice__card">
                    <img className="sx-choice__back" src={`/art/backs/${deckOf(run).id}.png`} alt="" />
                    {choice.kind === "card" ? <NumberFace card={choice.card} /> : <img src={info.art} alt="" />}
                  </span>
                  <span className="sx-info"><InfoCopy info={info} /></span>
                </button>
              );
            })}
          </div>
        )}

        {needsTarget && filled && (
          <div className="sx-pack__target">
            <strong>강화할 카드</strong>
            <DeckPicker cards={runDeck(run).filter((card) => !card.enhancement)} selectedId={targetId} onPick={(card) => setTargetId(card.id)} />
          </div>
        )}

        <footer>
          <button type="button" className="sx-btn" disabled={!ready} onClick={() => onTake([])}>받지 않기</button>
          <button
            type="button"
            className="sx-btn is-go"
            disabled={!ready || !filled || (needsTarget && !targetId)}
            onClick={() => onTake(picked, targetId ?? undefined)}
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

export function ShopView({
  run,
  notice = "",
  onBuy,
  onReroll,
  onSell,
  onNext,
  onSelectDeckTarget,
  onTakePack,
  onPackOpen,
  onPackReveal,
  onOpenHands,
  onOpenDeck,
}: ShopViewProps) {
  const rules = rulesOf(run);
  const offers = run.shop?.offers ?? NO_OFFERS;
  const sold = new Set(run.shop?.soldOfferIds ?? []);
  const rack = offers.filter(({ kind }) => kind !== "card-pack" && kind !== "voucher");
  const packs = offers.filter(({ kind }) => kind === "card-pack");
  const voucher = offers.find(({ kind }) => kind === "voucher");
  const rerollCost = run.shop?.rerollCost ?? 0;

  const [hovered, setHovered] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [targetOffer, setTargetOffer] = useState<DeckWorkShopOffer | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [panelStyle, setPanelStyle] = useState<CSSProperties>({ visibility: "hidden" });
  const rootRef = useRef<HTMLElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const hoverTimer = useRef(0);
  const buyTimer = useRef(0);

  const activeId = selected ?? hovered;
  const offer = offers.find(({ id }) => id === activeId && !sold.has(id));
  const core = run.jokers.find(({ instanceId }) => instanceId === activeId);
  const catalyst = run.communityUno.find(({ id }) => id === activeId);
  const info = offer ? offerInfo(offer, run) : core ? coreInfo(core.jokerId) : catalyst ? catalystInfo(catalyst) : null;
  const blocked = offer ? blockedReason(offer, run) : null;
  const side: PanelSide = offer && (offer.kind === "card-pack" || offer.kind === "voucher") ? "above" : "below";

  const next = useMemo(() => {
    const { round, newStage } = roundAfter(run.round);
    const ante = run.ante + Number(newStage);
    return { round, ante, target: targetFor(run, ante, round), boss: bossForStage(run, ante), left: roundsUntilBoss(round) };
  }, [run]);
  const nextLabel = next.round === "boss" ? next.boss.bossName : ROUND_INFO[next.round].name;

  useEffect(() => () => {
    window.clearTimeout(hoverTimer.current);
    window.clearTimeout(buyTimer.current);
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

  function buy(wanted: ShopOffer) {
    if (busyId) return;
    clearActive();
    if (wanted.kind === "deck-work") {
      setTargetOffer(wanted);
      return;
    }
    setBusyId(wanted.id);
    buyTimer.current = window.setTimeout(() => {
      setBusyId(null);
      onBuy(wanted);
    }, 200);
  }

  const cell = (id: string, cellInfo: CardInfo, wanted?: ShopOffer): ReactNode => (
    <CardCell
      key={id}
      id={id}
      info={cellInfo}
      price={wanted && { value: wanted.price, short: run.coins < wanted.price }}
      sold={sold.has(id)}
      busy={busyId === id}
      active={activeId === id}
      onHover={hover}
      onToggle={(cellId) => setSelected((current) => (current === cellId ? null : cellId))}
    />
  );
  const offerCell = (wanted: ShopOffer) => cell(wanted.id, offerInfo(wanted, run), wanted);
  const emptySlots = (count: number, label: string) =>
    Array.from({ length: Math.max(0, count) }, (_, index) => <div className="sx-slot" key={`${label}-${index}`} aria-hidden="true"><span>{label}</span></div>);

  return (
    <main className="sx-shop" ref={rootRef} aria-labelledby="sx-title">
      <aside className="sx-rail">
        <div className="sx-sign">
          <h1 id="sx-title">연료 보급소</h1>
          <small>노심을 강화하세요</small>
        </div>

        <section className="sx-next" data-boss={next.round === "boss" || undefined} aria-label="다음 라운드">
          <small>다음 · STAGE {next.ante}</small>
          <strong>{nextLabel}</strong>
          <span>목표 출력 <b>{next.target.toLocaleString()}</b></span>
          <p>
            <em>{next.left === 0 ? "보스전" : `${next.left}라운드 뒤 ${next.boss.bossName}`}</em>
            {next.boss.description}
          </p>
        </section>

        <section className="sx-wallet" aria-label="보유 코인">
          <strong key={run.coins}>{run.coins}¢</strong>
          <small>이자 +{Math.min(rules.reserveCap, Math.floor(run.coins / RESERVE_BONUS_STEP))}¢ (최대 {rules.reserveCap}¢)</small>
        </section>

        <button type="button" className="sx-btn is-hands" onClick={onOpenHands}>패턴 레벨</button>

        {(run.vouchers?.length ?? 0) > 0 && (
          <section className="sx-installed">
            <small>설치한 설비</small>
            <ul>
              {run.vouchers!.map((id) => (
                <li key={id} title={`${VOUCHER_CATALOG[id].name} · ${VOUCHER_CATALOG[id].description}`}>
                  <img src={voucherArtPath(id)} alt={`${VOUCHER_CATALOG[id].name}, ${VOUCHER_CATALOG[id].description}`} />
                </li>
              ))}
            </ul>
          </section>
        )}

        <p className="sx-notice" role="status" aria-live="polite">{notice}</p>
      </aside>

      <div className="sx-main">
        <section className="sx-owned" aria-label="보유 카드">
          <div className="sx-tray">
            <div className="sx-row">
              {run.jokers.map((joker) => cell(joker.instanceId, coreInfo(joker.jokerId)))}
              {emptySlots(rules.coreSlots - run.jokers.length, "코어")}
            </div>
            <small>코어 {run.jokers.length}/{rules.coreSlots}</small>
          </div>
          <div className="sx-tray is-catalyst">
            <div className="sx-row">
              {run.communityUno.map((card) => cell(card.id, catalystInfo(card)))}
              {emptySlots(UNO_SLOT_LIMIT - run.communityUno.length, "촉매")}
            </div>
            <small>촉매 {run.communityUno.length}/{UNO_SLOT_LIMIT}</small>
          </div>
        </section>

        <div className="sx-stand">
          <div className="sx-counter">
            <div className="sx-actions">
              <button
                type="button"
                className="sx-next-btn"
                data-boss={next.round === "boss" || undefined}
                disabled={Boolean(run.packOpening || busyId)}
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
                disabled={!run.shop || run.coins < rerollCost || Boolean(run.packOpening || busyId)}
                onClick={() => { clearActive(); onReroll(); }}
              >
                <span className="sx-act__head">
                  <SupplyHatchIcon className="sx-act__icon" />
                  <span className="sx-act__title">재보급</span>
                </span>
                <span className="sx-coin-plate">{rerollCost}¢</span>
              </button>
            </div>
            <section className="sx-row sx-rack" aria-label="진열대">{rack.map(offerCell)}</section>
            <section className="sx-box is-voucher" aria-label="노심 설비">
              <h2>노심 설비</h2>
              <div className="sx-row">
                {voucher ? offerCell(voucher) : <p className="sx-empty">다음 스테이지에<br />새 설비 입고</p>}
              </div>
            </section>
            <section className="sx-box is-packs" aria-label="카드팩">
              <h2>카드팩</h2>
              <div className="sx-row">
                {packs.length > 0 ? packs.map(offerCell) : <p className="sx-empty">곧 입고됩니다</p>}
              </div>
            </section>
          </div>

          <button type="button" className="sx-deck" onClick={onOpenDeck} aria-label={`덱 보기, ${runDeck(run).length}장`}>
            <img src={`/art/backs/${deckOf(run).id}.png`} alt="" />
            <span>덱 {runDeck(run).length}장</span>
          </button>
        </div>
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
            <button type="button" className="sx-btn is-go" disabled={Boolean(blocked)} onClick={() => buy(offer)}>
              {blocked ?? `${offer.kind === "card-pack" ? "열기" : offer.kind === "deck-work" ? "카드 고르기" : "구매"} ${offer.price}¢`}
            </button>
          )}
          {core && (
            <button type="button" className="sx-btn is-sell" onClick={() => { clearActive(); onSell(core.instanceId); }}>
              판매 +{sellValue(core)}¢
            </button>
          )}
        </div>
      )}

      {targetOffer && (
        <div className="sx-overlay" role="dialog" aria-modal="true" aria-labelledby="sx-target-title">
          <section className="sx-pack">
            <header>
              <h2 id="sx-target-title">{DECK_WORK_CONFIG[targetOffer.work].name}</h2>
              <p>{offerInfo(targetOffer, run).effect}</p>
            </header>
            <DeckPicker
              cards={runDeck(run)}
              blocked={(card) => targetBlockedReason(targetOffer, card)}
              onPick={(card) => { setTargetOffer(null); onSelectDeckTarget(targetOffer, card); }}
            />
            <footer><button type="button" className="sx-btn" onClick={() => setTargetOffer(null)}>돌아가기</button></footer>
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
    </main>
  );
}
