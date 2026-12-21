"use client";

import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";

import {
  HAND_RULES,
  JOKER_CATALOG,
  JOKER_SLOT_LIMIT,
  UNO_MODULE_CATALOG,
  UNO_SLOT_LIMIT,
  bossDebuffForRun,
  targetForRound,
} from "../../lib/game/constants";
import {
  CARD_ENHANCEMENT_CONFIG,
  CARD_PACK_CONFIG,
  DECK_WORK_CONFIG,
  MINIMUM_RUN_DECK_SIZE,
  RESERVE_BONUS_CAP,
  RESERVE_BONUS_STEP,
} from "../../lib/game/garage-config";
import { PACK_DEFINITIONS } from "../../lib/game/packs";
import type {
  CardColor,
  CardRarity,
  DeckWorkShopOffer,
  GameCard,
  PackChoice,
  PackOpening,
  RunState,
  ShopOffer,
} from "../../lib/game/types";

import {
  cardFramePath,
  DeckWorkPixelArt,
  EnhancementPixelArt,
  MAYHEM_CARD_ART,
  modArtPath,
  packArtPath,
  PatternPixelArt,
  SuitPixelIcon,
} from "./pixel-art";

const COLOR_LABELS: Readonly<Record<CardColor, string>> = {
  red: "빨강",
  blue: "파랑",
  green: "초록",
  yellow: "노랑",
};

const RARITY_LABELS: Readonly<Record<CardRarity, string>> = {
  common: "COMMON",
  uncommon: "UNCOMMON",
  rare: "RARE",
  legendary: "LEGENDARY",
};

const ROUND_LABELS: Readonly<Record<RunState["round"], string>> = {
  small: "WARM-UP",
  big: "BREAKPOINT",
  boss: "MAYHEM ROUND",
};

type OfferPresentation = {
  readonly name: string;
  readonly effect: string;
  readonly detail: string;
  readonly category: string;
  readonly rarity: CardRarity;
  readonly symbol: string;
  readonly meta: string;
  readonly disabledReason?: string;
};

export interface GarageViewProps {
  readonly run: RunState;
  readonly notice?: string;
  readonly onBuy: (offer: ShopOffer) => void;
  readonly onReroll: () => void;
  readonly onSell: (instanceId: string) => void;
  readonly onNext: () => void;
  readonly onSelectDeckTarget: (offer: DeckWorkShopOffer, card: GameCard) => void;
  readonly onTakePack: (
    opening: PackOpening,
    choiceIds: readonly string[],
    targetCardId?: string,
  ) => void;
  readonly onPackOpen: () => void;
  readonly onPackReveal: (index: number) => void;
  readonly onOpenHands: () => void;
}

function normalizeTerminology(value: string): string {
  return value
    .replaceAll("조커", "MOD")
    .replaceAll("족보", "패턴")
    .replaceAll("칩", "POWER")
    .replaceAll("배수", "HYPE")
    .replaceAll("앤티", "STAGE");
}

function uniqueDeckCards(run: RunState): readonly GameCard[] {
  const source = run.deck ?? [...run.hand, ...run.drawPile, ...run.discardPile];
  const cards = new Map<string, GameCard>();
  source.forEach((card) => cards.set(card.id, card));
  return [...cards.values()];
}

function nextTargetLabel(run: RunState): string {
  if (run.round === "small") return "BREAKPOINT";
  if (run.round === "big") return "MAYHEM ROUND";
  return `STAGE ${run.ante + 1}`;
}

function modifierRarity(jokerId: Extract<ShopOffer, { kind: "joker" }>["jokerId"]): CardRarity {
  if (jokerId === "null-pointer" || jokerId === "ace-of-zeros") return "legendary";
  return JOKER_CATALOG[jokerId].rarity;
}

function offerPresentation(offer: ShopOffer, run: RunState): OfferPresentation {
  const shortfall = Math.max(0, offer.price - run.coins);
  let disabledReason = shortfall > 0 ? `${shortfall}¢ 부족` : undefined;

  if (offer.kind === "joker") {
    const definition = JOKER_CATALOG[offer.jokerId];
    if (run.jokers.some((joker) => joker.jokerId === offer.jokerId)) {
      disabledReason = "이미 장착한 MOD";
    } else if (run.jokers.length >= JOKER_SLOT_LIMIT) {
      disabledReason = "MOD 슬롯 가득 참";
    }
    return {
      category: "MODIFIER",
      rarity: modifierRarity(offer.jokerId),
      name: definition.name,
      effect: normalizeTerminology(definition.description),
      detail: `런 동안 모든 핸드에 적용 · ${run.jokers.length}/${JOKER_SLOT_LIMIT} 슬롯 사용 중`,
      symbol: definition.name.slice(0, 1),
      meta: `PASSIVE MOD · ${definition.price}¢ VALUE`,
      disabledReason,
    };
  }

  if (offer.kind === "deck-work") {
    const work = DECK_WORK_CONFIG[offer.work];
    const deckSize = uniqueDeckCards(run).length;
    if (offer.work === "remove" && deckSize <= MINIMUM_RUN_DECK_SIZE) {
      disabledReason = `덱 최소 ${MINIMUM_RUN_DECK_SIZE}장`;
    }
    return {
      category: "DECK LAB",
      rarity: offer.work === "remove" || offer.work === "clone" ? "rare" : "uncommon",
      name: work.name,
      effect: normalizeTerminology(work.description),
      detail: offer.targetColor
        ? `${COLOR_LABELS[offer.targetColor]} 채널로 재배선 · 대상 카드 선택 필요`
        : `현재 런 덱 ${deckSize}장 · 대상 카드 선택 필요`,
      symbol: work.symbol,
      meta: "ONE-SHOT DECK WORK",
      disabledReason,
    };
  }

  if (offer.kind === "card-pack") {
    const pack = CARD_PACK_CONFIG[offer.packKind];
    const definition = PACK_DEFINITIONS[offer.packKind];
    if (
      definition.contents === "modifier" &&
      run.jokers.length + definition.pickCount > JOKER_SLOT_LIMIT
    ) {
      disabledReason = "MOD 슬롯 부족";
    }
    if (
      definition.contents === "upgrade" &&
      !uniqueDeckCards(run).some((card) => !card.enhancement)
    ) {
      disabledReason = "강화할 기본 카드 없음";
    }
    return {
      category: "BOOSTER PACK",
      rarity: offer.packKind === "premium" || offer.packKind === "glitch"
        ? "legendary"
        : offer.packKind === "large" || offer.packKind === "modifier"
          ? "rare"
          : "uncommon",
      name: pack.name,
      effect: normalizeTerminology(pack.description),
      detail: `${definition.revealCount}개 공개 · ${definition.pickCount}개 선택 · 중복 없는 가중 추첨`,
      symbol: pack.symbol,
      meta: `${definition.contents.toUpperCase()} POOL`,
      disabledReason,
    };
  }

  if (offer.kind === "hand-upgrade") {
    const rule = HAND_RULES[offer.handType];
    const level = run.handLevels[offer.handType];
    return {
      category: "PATTERN CORE",
      rarity: level >= 4 ? "rare" : "uncommon",
      name: rule.name,
      effect: `Lv.${level} → Lv.${level + 1} · POWER +${rule.chipsPerLevel} · HYPE +${rule.multiplierPerLevel}`,
      detail: "이 런 동안 같은 패턴을 낼 때마다 영구 적용됩니다.",
      symbol: "▲",
      meta: `CURRENT LEVEL ${level}`,
      disabledReason,
    };
  }

  const alreadyOwned = run.communityUno.some((card) => card.id === offer.card.id);
  if (alreadyOwned) disabledReason = "이미 보유한 규칙";
  else if (run.communityUno.length >= UNO_SLOT_LIMIT) disabledReason = "MAYHEM 슬롯 가득 참";
  const posSummary = offer.card.positiveModules
    .map((id) => UNO_MODULE_CATALOG[id]?.description ?? id)
    .join(" · ");
  const negSummary = offer.card.negativeModules
    .map((id) => UNO_MODULE_CATALOG[id]?.name ?? id)
    .join(", ");
  return {
    category: "MAYHEM · 라운드당 1회",
    rarity: "rare",
    name: offer.card.name,
    effect: posSummary || `${offer.card.author} 제작 · 라운드당 1회 비장의 카드`,
    detail: `제작 ${offer.card.author} · 제약: ${negSummary} · 클릭 한 번으로 최적 색 자동 연결`,
    symbol: "M",
    meta: `MAYHEM SLOT ${run.communityUno.length}/${UNO_SLOT_LIMIT}`,
    disabledReason,
  };
}

function targetDisabledReason(
  offer: DeckWorkShopOffer,
  card: GameCard,
  deckSize: number,
): string | null {
  if (offer.work === "remove" && deckSize <= MINIMUM_RUN_DECK_SIZE) return `최소 ${MINIMUM_RUN_DECK_SIZE}장`;
  if (offer.work === "shift-up" && card.rank === 9) return "9는 상승 불가";
  if (offer.work === "shift-down" && card.rank === 0) return "0은 하강 불가";
  if (offer.work === "recolor" && offer.targetColor === card.color) return "이미 같은 색";
  if ((offer.work === "charge" || offer.work === "amplify") && card.enhancement) return "이미 강화됨";
  return null;
}

function OfferArtwork({ offer }: { readonly offer: ShopOffer }) {
  if (offer.kind === "joker") {
    return (
      <img
        src={modArtPath(offer.jokerId)}
        alt=""
        className="dm-shop-slot__sprite"
      />
    );
  }
  if (offer.kind === "card-pack") {
    return (
      <img
        src={packArtPath(offer.packKind)}
        alt=""
        className="dm-shop-slot__pack-img"
      />
    );
  }
  if (offer.kind === "deck-work") {
    return (
      <DeckWorkPixelArt
        work={offer.work}
        targetColor={offer.targetColor}
        className="dm-shop-slot__work-art"
      />
    );
  }
  if (offer.kind === "hand-upgrade") {
    return <PatternPixelArt handType={offer.handType} className="dm-shop-slot__pattern-art" />;
  }
  return <img src={MAYHEM_CARD_ART} alt="" className="dm-shop-slot__pack-img" />;
}

function DeckCard({
  card,
  selected = false,
  disabledReason,
  onClick,
}: {
  readonly card: GameCard;
  readonly selected?: boolean;
  readonly disabledReason?: string | null;
  readonly onClick?: () => void;
}) {
  const enhancement = card.enhancement
    ? CARD_ENHANCEMENT_CONFIG[card.enhancement]
    : null;
  const frameStyle = {
    backgroundImage: `url("${cardFramePath(card.color)}")`,
  } as CSSProperties;
  return (
    <button
      type="button"
      className="dm-deck-card"
      data-color={card.color}
      data-rarity={card.rarity ?? "common"}
      data-selected={selected || undefined}
      disabled={Boolean(disabledReason)}
      title={disabledReason ?? enhancement?.description ?? `${COLOR_LABELS[card.color]} ${card.rank}`}
      aria-label={`${COLOR_LABELS[card.color]} ${card.rank}${enhancement ? `, ${enhancement.name}` : ""}${selected ? ", 선택됨" : ""}`}
      onClick={onClick}
    >
      <span className="dm-deck-card__frame" style={frameStyle} aria-hidden="true" />
      <span className="dm-deck-card__corner">{card.rank}</span>
      <span className="dm-deck-card__suit" aria-hidden="true">
        <SuitPixelIcon color={card.color} />
      </span>
      <strong>{card.rank}</strong>
      <small>{enhancement?.name ?? COLOR_LABELS[card.color]}</small>
    </button>
  );
}

function HighlightEffect({ text }: { readonly text: string }) {
  const parts = text.split(/([+]\d+\s*POWER|[+]\d+\s*HYPE|[+×x]\d+(?:\.\d+)?(?:\s*MAYHEM)?|\d+코인|[+]\d+¢|Lv\.\d+\s*→\s*Lv\.\d+)/g);
  return (
    <>
      {parts.map((part, idx) => {
        if (!part) return null;
        if (/POWER/.test(part)) {
          return <b key={idx} className="dm-hl-chips">{part}</b>;
        }
        if (/HYPE/.test(part)) {
          return <b key={idx} className="dm-hl-mult">{part}</b>;
        }
        if (/[×x]\d|MAYHEM/.test(part)) {
          return <b key={idx} className="dm-hl-xmult">{part}</b>;
        }
        if (/코인|¢|Lv\./.test(part)) {
          return <b key={idx} className="dm-hl-gold">{part}</b>;
        }
        return <span key={idx}>{part}</span>;
      })}
    </>
  );
}

function ShopSlot({
  offer,
  run,
  sold,
  selected,
  purchasing,
  shelf = "top",
  onSelect,
  onBuy,
}: {
  readonly offer: ShopOffer;
  readonly run: RunState;
  readonly sold: boolean;
  readonly selected: boolean;
  readonly purchasing: boolean;
  readonly shelf?: "top" | "bottom";
  readonly onSelect: () => void;
  readonly onBuy: () => void;
}) {
  const item = offerPresentation(offer, run);
  const disabled = Boolean(item.disabledReason) || sold;
  return (
    <article
      className="dm-shop-slot dm-balatro-card-slot"
      data-shelf={shelf}
      data-kind={offer.kind}
      data-rarity={item.rarity}
      data-selected={selected || undefined}
      data-sold={sold || undefined}
      data-purchasing={purchasing || undefined}
    >
      <div className="dm-shop-card-stage">
        {!sold && (
          <span
            className={`dm-shop-price-tag${item.disabledReason ? " is-disabled" : ""}`}
            aria-hidden="true"
          >
            {offer.price}¢
          </span>
        )}
        <button
          type="button"
          className="dm-shop-slot__select"
          disabled={sold}
          aria-pressed={selected}
          aria-label={`${item.name}, ${item.effect}, ${offer.price}코인${sold ? ", 판매 완료" : ""}`}
          onClick={(event) => {
            onSelect();
            event.currentTarget.blur();
          }}
        >
          <span className="dm-shop-slot__art" aria-hidden="true">
            <OfferArtwork offer={offer} />
          </span>
        </button>

        {!sold && (
          <div className="dm-shop-tooltip" role="tooltip">
            <div className="dm-shop-tooltip__head">
              <span className="dm-shop-tooltip__rarity" data-rarity={item.rarity}>
                {RARITY_LABELS[item.rarity]}
              </span>
              <small>{item.category}</small>
            </div>
            <strong className="dm-shop-tooltip__name">{item.name}</strong>
            <p className="dm-shop-tooltip__effect">
              <HighlightEffect text={item.effect} />
            </p>
            <span className="dm-shop-tooltip__detail">{item.detail}</span>
            {item.disabledReason && (
              <em className="dm-shop-tooltip__warn">{item.disabledReason}</em>
            )}
          </div>
        )}
      </div>

      <footer className="dm-shop-slot__foot">
        <strong className="dm-shop-slot__title">{item.name}</strong>
        <button
          type="button"
          className={`dm-shop-slot__buy${item.disabledReason ? " is-unaffordable" : ""}`}
          disabled={disabled || purchasing}
          aria-label={
            sold
              ? `${item.name} 판매 완료`
              : `${item.name} ${offer.kind === "card-pack" ? "열기" : offer.kind === "deck-work" ? "선택" : "구매"} ${offer.price}코인`
          }
          onClick={onBuy}
        >
          {sold ? (
            <span className="dm-shop-slot__buy-label">SOLD</span>
          ) : purchasing ? (
            <span className="dm-shop-slot__buy-label">적용 중…</span>
          ) : (
            <span className="dm-shop-slot__buy-label">
              {item.disabledReason
                ? item.disabledReason
                : offer.kind === "card-pack"
                  ? "열기"
                  : offer.kind === "deck-work"
                    ? "선택"
                    : "구매"}
            </span>
          )}
        </button>
      </footer>
      {sold && <div className="dm-shop-slot__sold" aria-label="판매 완료">SOLD</div>}
    </article>
  );
}

function DeckTargetOverlay({
  run,
  offer,
  onClose,
  onSelect,
}: {
  readonly run: RunState;
  readonly offer: DeckWorkShopOffer;
  readonly onClose: () => void;
  readonly onSelect: (card: GameCard) => void;
}) {
  const cards = uniqueDeckCards(run);
  return (
    <div className="dm-garage-overlay" role="dialog" aria-modal="true" aria-labelledby="dm-target-title">
      <section className="dm-garage-dialog dm-target-dialog">
        <header>
          <div><span>DECK LAB</span><h2 id="dm-target-title">{DECK_WORK_CONFIG[offer.work].name}</h2></div>
          <button type="button" onClick={onClose}>닫기</button>
        </header>
        <p>{normalizeTerminology(DECK_WORK_CONFIG[offer.work].description)}</p>
        <div className="dm-deck-grid">
          {cards.map((card) => (
            <DeckCard
              card={card}
              disabledReason={targetDisabledReason(offer, card, cards.length)}
              key={card.id}
              onClick={() => onSelect(card)}
            />
          ))}
        </div>
      </section>
    </div>
  );
}

function DeckViewer({
  run,
  onSell,
  onClose,
}: {
  readonly run: RunState;
  readonly onSell: (instanceId: string) => void;
  readonly onClose: () => void;
}) {
  const cards = uniqueDeckCards(run);
  return (
    <div className="dm-garage-overlay" role="dialog" aria-modal="true" aria-labelledby="dm-deck-view-title">
      <section className="dm-garage-dialog dm-deck-viewer">
        <header>
          <div><span>RUN INVENTORY</span><h2 id="dm-deck-view-title">VIEW DECK</h2></div>
          <button type="button" onClick={onClose}>GARAGE로</button>
        </header>
        <div className="dm-deck-viewer__summary">
          <b>숫자 카드 {cards.length}</b><b>MOD {run.jokers.length}/{JOKER_SLOT_LIMIT}</b><b>MAYHEM {run.communityUno.length}/{UNO_SLOT_LIMIT}</b>
        </div>
        <div className="dm-deck-grid">
          {cards.map((card) => <DeckCard card={card} key={card.id} />)}
        </div>
        <div className="dm-owned-mods">
          {run.jokers.map((joker) => {
            const definition = JOKER_CATALOG[joker.jokerId];
            const refund = Math.max(1, Math.floor(definition.price / 2));
            return (
              <article key={joker.instanceId} data-rarity={modifierRarity(joker.jokerId)}>
                <i aria-hidden="true">
                  <img src={modArtPath(joker.jokerId)} alt="" className="dm-owned-mods__sprite" />
                </i>
                <div><strong>{definition.name}</strong><small>{normalizeTerminology(definition.description)}</small></div>
                <button type="button" onClick={() => onSell(joker.instanceId)}>판매 +{refund}¢</button>
              </article>
            );
          })}
        </div>
      </section>
    </div>
  );
}

function choiceCopy(choice: PackChoice): {
  readonly name: string;
  readonly effect: string;
  readonly symbol: string;
} {
  if (choice.kind === "card") {
    const enhancement = choice.card.enhancement
      ? CARD_ENHANCEMENT_CONFIG[choice.card.enhancement]
      : null;
    return {
      name: `${COLOR_LABELS[choice.card.color]} ${choice.card.rank}`,
      effect: enhancement?.description ?? "기본 숫자 카드",
      symbol: String(choice.card.rank),
    };
  }
  if (choice.kind === "modifier") {
    const definition = JOKER_CATALOG[choice.jokerId];
    return {
      name: definition.name,
      effect: normalizeTerminology(definition.description),
      symbol: definition.name.slice(0, 1),
    };
  }
  const enhancement = CARD_ENHANCEMENT_CONFIG[choice.enhancement];
  return { name: enhancement.name, effect: enhancement.description, symbol: choice.enhancement === "overclocked" ? "OC" : "UP" };
}

function normalizedPackChoices(opening: PackOpening): readonly PackChoice[] {
  return opening.choices.map((choice) => {
    if ("kind" in choice) return choice;
    const legacyCard = choice as unknown as GameCard;
    return {
      id: legacyCard.id,
      kind: "card" as const,
      rarity: legacyCard.rarity ?? (legacyCard.enhancement ? "uncommon" : "common"),
      card: legacyCard,
    };
  });
}

function PackChoiceCard({
  choice,
  index,
  revealed,
  selected,
  disabled,
  onToggle,
}: {
  readonly choice: PackChoice;
  readonly index: number;
  readonly revealed: boolean;
  readonly selected: boolean;
  readonly disabled: boolean;
  readonly onToggle: () => void;
}) {
  const copy = choiceCopy(choice);
  return (
    <button
      type="button"
      className="dm-pack-choice"
      data-kind={choice.kind}
      data-rarity={choice.rarity}
      data-revealed={revealed || undefined}
      data-selected={selected || undefined}
      disabled={!revealed || disabled}
      style={{ "--reveal-index": index } as CSSProperties}
      aria-label={revealed ? `${copy.name}, ${copy.effect}${selected ? ", 선택됨" : ""}` : `숨겨진 카드 ${index + 1}`}
      aria-pressed={revealed ? selected : undefined}
      onClick={onToggle}
    >
      <span className="dm-pack-choice__back"><b>DECK<br />MAYHEM</b></span>
      <span className="dm-pack-choice__front">
        <small>{RARITY_LABELS[choice.rarity]}</small>
        {choice.kind === "card" ? (
          <span className="dm-pack-choice__number" data-color={choice.card.color}>
            <i style={{ backgroundImage: `url("${cardFramePath(choice.card.color)}")` }} />
            <span className="dm-pack-choice__suit" aria-hidden="true">
              <SuitPixelIcon color={choice.card.color} />
            </span>
            <b>{copy.symbol}</b>
          </span>
        ) : choice.kind === "modifier" ? (
          <span className="dm-pack-choice__icon">
            <img src={modArtPath(choice.jokerId)} alt="" className="dm-pack-choice__sprite" />
          </span>
        ) : (
          <span className="dm-pack-choice__icon">
            <EnhancementPixelArt enhancement={choice.enhancement} className="dm-pack-choice__enh-svg" />
          </span>
        )}
        <strong>{copy.name}</strong>
        <span>{copy.effect}</span>
      </span>
      {selected && <em>SELECTED</em>}
    </button>
  );
}

function PackOpeningController({
  opening,
  run,
  onTake,
  onPackOpen,
  onPackReveal,
}: {
  readonly opening: PackOpening;
  readonly run: RunState;
  readonly onTake: (choiceIds: readonly string[], targetCardId?: string) => void;
  readonly onPackOpen: () => void;
  readonly onPackReveal: (index: number) => void;
}) {
  const [phase, setPhase] = useState<"sealed" | "opening" | "revealing" | "selecting">("sealed");
  const [revealedCount, setRevealedCount] = useState(0);
  const [selectedIds, setSelectedIds] = useState<readonly string[]>([]);
  const [targetCardId, setTargetCardId] = useState<string | null>(null);
  const timers = useRef<number[]>([]);
  const config = CARD_PACK_CONFIG[opening.packKind];
  const definition = PACK_DEFINITIONS[opening.packKind];
  const choices = useMemo(() => normalizedPackChoices(opening), [opening]);
  const pickCount = opening.pickCount ?? 1;
  const upgradePack = definition.contents === "upgrade";
  const targetCards = useMemo(
    () => uniqueDeckCards(run).filter((card) => !card.enhancement),
    [run],
  );

  useEffect(() => () => {
    timers.current.forEach((timer) => window.clearTimeout(timer));
  }, []);

  function openPack() {
    if (phase !== "sealed") return;
    onPackOpen();
    setPhase("opening");
    timers.current.push(window.setTimeout(() => {
      setPhase("revealing");
      choices.forEach((_, index) => {
        timers.current.push(window.setTimeout(() => {
          setRevealedCount(index + 1);
          onPackReveal(index);
          if (index === choices.length - 1) setPhase("selecting");
        }, 230 * index));
      });
    }, 520));
  }

  function toggleChoice(choiceId: string) {
    setSelectedIds((current) => {
      if (current.includes(choiceId)) return current.filter((id) => id !== choiceId);
      if (current.length >= pickCount) return current;
      return [...current, choiceId];
    });
  }

  const selectionFilled = selectedIds.length === pickCount;
  const takeEnabled = selectionFilled && (!upgradePack || Boolean(targetCardId));

  return (
    <div className="dm-pack-overlay" role="dialog" aria-modal="true" aria-labelledby="dm-pack-title" data-phase={phase}>
      <section className="dm-pack-stage">
        <header>
          <span>BOOSTER OPENING</span>
          <h2 id="dm-pack-title">{config.name}</h2>
          <p>Choose {pickCount} of {choices.length} · Selected {selectedIds.length} / {pickCount}</p>
        </header>

        {phase === "sealed" || phase === "opening" ? (
          <button type="button" className="dm-sealed-pack" data-opening={phase === "opening" || undefined} onClick={openPack}>
            <img src={packArtPath(opening.packKind)} alt="" className="dm-sealed-pack__art" />
            <span className="dm-sealed-pack__label">
              <strong>{config.name}</strong>
              <small>{phase === "opening" ? "OPENING…" : "CLICK TO OPEN"}</small>
            </span>
          </button>
        ) : (
          <div className="dm-pack-choices">
            {choices.map((choice, index) => (
              <PackChoiceCard
                choice={choice}
                index={index}
                revealed={index < revealedCount}
                selected={selectedIds.includes(choice.id)}
                disabled={phase !== "selecting"}
                key={choice.id}
                onToggle={() => toggleChoice(choice.id)}
              />
            ))}
          </div>
        )}

        {phase === "selecting" && upgradePack && selectionFilled && (
          <section className="dm-pack-targets" aria-label="강화를 적용할 카드 선택">
            <strong>강화를 적용할 덱 카드</strong>
            <div className="dm-deck-grid">
              {targetCards.map((card) => (
                <DeckCard card={card} selected={targetCardId === card.id} key={card.id} onClick={() => setTargetCardId(card.id)} />
              ))}
            </div>
          </section>
        )}

        <footer>
          <span>RARITY WEIGHT · {Object.entries(definition.weights).filter(([, weight]) => weight > 0).map(([rarity, weight]) => `${rarity.toUpperCase()} ${weight}`).join(" / ")}</span>
          <button type="button" disabled={!takeEnabled} onClick={() => onTake(selectedIds, targetCardId ?? undefined)}>
            TAKE {pickCount}
          </button>
        </footer>
      </section>
    </div>
  );
}

function upcomingRoundInfo(run: RunState) {
  const nextRound: RunState["round"] =
    run.round === "small" ? "big" : run.round === "big" ? "boss" : "small";
  const nextAnte = run.round === "boss" ? run.ante + 1 : run.ante;
  const nextTarget = targetForRound(nextAnte, nextRound);
  const nextBoss = bossDebuffForRun(nextAnte, nextRound, run.seed);
  const stageBoss = bossDebuffForRun(nextAnte, "boss", run.seed);
  const stageBossTarget = targetForRound(nextAnte, "boss");
  const roundsUntilBoss = nextRound === "boss" ? 0 : nextRound === "big" ? 1 : 2;
  return {
    nextAnte,
    nextRound,
    nextTarget,
    nextBoss,
    stageBoss,
    stageBossTarget,
    roundsUntilBoss,
  };
}

export function GarageView({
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
}: GarageViewProps) {
  const offers = useMemo(() => run.shop?.offers ?? [], [run.shop?.offers]);
  const soldIds = useMemo(() => new Set(run.shop?.soldOfferIds ?? []), [run.shop?.soldOfferIds]);
  const [selectedOfferId, setSelectedOfferId] = useState<string | null>(null);
  const [selectedTrayKey, setSelectedTrayKey] = useState<string | null>(null);
  const [targetOfferId, setTargetOfferId] = useState<string | null>(null);
  const [deckOpen, setDeckOpen] = useState(false);
  const [purchasingId, setPurchasingId] = useState<string | null>(null);
  const purchaseTimer = useRef<number | null>(null);
  const targetOffer = offers.find(
    (offer): offer is DeckWorkShopOffer => offer.kind === "deck-work" && offer.id === targetOfferId,
  );
  const visibleSelectedOfferId = offers.some((offer) => offer.id === selectedOfferId)
    ? selectedOfferId
    : null;
  const visibleSelectedTrayKey = (
    run.jokers.some((joker) => `mod:${joker.instanceId}` === selectedTrayKey)
    || run.communityUno.some((card) => `mayhem:${card.id}` === selectedTrayKey)
  )
    ? selectedTrayKey
    : null;

  const mainOffers = useMemo(
    () => offers.filter((offer) => offer.kind !== "deck-work" && offer.kind !== "card-pack"),
    [offers],
  );
  const deckLabOffers = useMemo(
    () => offers.filter((offer) => offer.kind === "deck-work"),
    [offers],
  );
  const packOffers = useMemo(
    () => offers.filter((offer) => offer.kind === "card-pack"),
    [offers],
  );
  const mainHasSelected = mainOffers.some((offer) => offer.id === visibleSelectedOfferId);
  const voucherHasSelected = deckLabOffers.some((offer) => offer.id === visibleSelectedOfferId);
  const packsHasSelected = packOffers.some((offer) => offer.id === visibleSelectedOfferId);
  const bottomHasSelected = voucherHasSelected || packsHasSelected;
  const upcoming = useMemo(() => upcomingRoundInfo(run), [run]);
  const reservePreview = Math.min(RESERVE_BONUS_CAP, Math.floor(run.coins / RESERVE_BONUS_STEP));
  const emptyModSlots = Math.max(0, JOKER_SLOT_LIMIT - run.jokers.length);
  const emptyUnoSlots = Math.max(0, UNO_SLOT_LIMIT - run.communityUno.length);
  const handLevelValues = Object.values(run.handLevels);
  const maxHandLevel = handLevelValues.reduce((max, level) => Math.max(max, level), 1);
  const totalHandUpgrades = handLevelValues.reduce((sum, level) => sum + Math.max(0, level - 1), 0);

  useEffect(() => () => {
    if (purchaseTimer.current !== null) window.clearTimeout(purchaseTimer.current);
  }, []);

  useEffect(() => {
    if (selectedOfferId === null && selectedTrayKey === null) return;
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as HTMLElement | null;
      if (!target?.closest(".dm-balatro-card-slot, .dm-tray-mod, .dm-tray-mayhem")) {
        setSelectedOfferId(null);
        setSelectedTrayKey(null);
      }
    };
    document.addEventListener("pointerdown", handlePointerDown);
    return () => document.removeEventListener("pointerdown", handlePointerDown);
  }, [selectedOfferId, selectedTrayKey]);

  function purchase(offer: ShopOffer) {
    if (purchasingId || soldIds.has(offer.id)) return;
    setSelectedTrayKey(null);
    if (offer.kind === "deck-work") {
      setTargetOfferId(offer.id);
      return;
    }
    if (purchaseTimer.current !== null) {
      window.clearTimeout(purchaseTimer.current);
      purchaseTimer.current = null;
    }
    setPurchasingId(offer.id);
    purchaseTimer.current = window.setTimeout(() => {
      onBuy(offer);
      purchaseTimer.current = window.setTimeout(() => {
        purchaseTimer.current = null;
        setPurchasingId(null);
        setSelectedOfferId(null);
      }, 220);
    }, 220);
  }

  return (
    <main className="dm-garage dm-balatro-shop" aria-labelledby="dm-garage-title">
      <div className="dm-garage__backdrop" aria-hidden="true"><i /><i /><i /></div>

      <aside className="dm-balatro-sidebar" aria-label="상점 상태 및 진행">
        <div className="dm-shop-signboard">
          <div className="dm-shop-awning" aria-hidden="true"><i /><i /><i /><i /><i /><i /><i /></div>
          <em className="dm-shop-open-pill" aria-label="영업 중">OPEN</em>
          <div className="dm-shop-marquee">
            <div className="dm-shop-marquee__top">
              <span className="dm-shop-lantern" aria-hidden="true" />
              <span className="dm-shop-marquee__sub">ARCADE EMPORIUM</span>
              <span className="dm-shop-lantern" aria-hidden="true" />
            </div>
            <h1 id="dm-garage-title">SHOP</h1>
            <small>고딕 아케이드 상점 · 빌드 강화</small>
            <div className="dm-shop-bulbs" aria-hidden="true">
              <i /><i /><i /><i /><i /><i /><i /><i />
            </div>
          </div>
        </div>

        <section className={`dm-shop-upcoming${upcoming.nextBoss ? " is-boss" : ""}`} aria-label="다음 라운드 정보">
          <div className="dm-shop-upcoming__head">
            <span>STAGE {upcoming.nextAnte} · 다음 라운드</span>
            <strong>{ROUND_LABELS[upcoming.nextRound]}</strong>
          </div>
          <div className="dm-shop-upcoming__target">
            <span>목표 점수</span>
            <b>✦ {upcoming.nextTarget.toLocaleString()}</b>
          </div>
          {upcoming.stageBoss && (
            <div className={`dm-shop-upcoming__debuff${upcoming.roundsUntilBoss === 0 ? " is-imminent" : " is-forecast"}`}>
              <div className="dm-shop-upcoming__debuff-head">
                <span>
                  {upcoming.roundsUntilBoss === 0
                    ? "다음 라운드 보스 디버프!"
                    : `STAGE ${upcoming.nextAnte} 보스 예고`}
                </span>
                <em>
                  {upcoming.roundsUntilBoss === 0
                    ? "BOSS"
                    : `✦${upcoming.stageBossTarget.toLocaleString()} · ${upcoming.roundsUntilBoss}R 뒤`}
                </em>
              </div>
              <b>{upcoming.stageBoss.title}</b>
              <small>{upcoming.stageBoss.description}</small>
              <p className="dm-shop-upcoming__tip">대비: {upcoming.stageBoss.counterTip}</p>
            </div>
          )}
        </section>

        <section className="dm-shop-wallet-card" aria-label="보유 자금" key={run.coins}>
          <div>
            <span>보유 금액</span>
            <strong>{run.coins}¢</strong>
          </div>
          <small>예비금 이자 +{reservePreview}¢ (최대 +{RESERVE_BONUS_CAP}¢)</small>
        </section>

        <nav className="dm-garage-actions dm-balatro-actions" aria-label="Garage 도구">
          <button type="button" className="is-next" disabled={Boolean(run.packOpening)} onClick={onNext}>
            <span>다음 라운드</span>
            <b>{nextTargetLabel(run)} →</b>
          </button>
          <button
            type="button"
            className="is-reroll"
            disabled={!run.shop || run.coins < run.shop.rerollCost || Boolean(run.packOpening)}
            onClick={() => { setSelectedOfferId(null); setSelectedTrayKey(null); onReroll(); }}
          >
            <span>리롤 REROLL</span>
            <b>{run.shop?.rerollCost ?? 0}¢</b>
          </button>
          <button
            type="button"
            className="is-hands"
            onClick={() => {
              setSelectedOfferId(null);
              setSelectedTrayKey(null);
              onOpenHands();
            }}
          >
            <span>패턴 레벨</span>
            <b>{totalHandUpgrades > 0 ? `최고 Lv.${maxHandLevel}` : "Lv.1"}</b>
          </button>
          <button
            type="button"
            className="is-deck"
            onClick={() => {
              setSelectedOfferId(null);
              setSelectedTrayKey(null);
              setDeckOpen(true);
            }}
          >
            <span>VIEW DECK</span>
            <b>{uniqueDeckCards(run).length}장</b>
          </button>
        </nav>
      </aside>

      <div className="dm-balatro-main">
        <section
          className="dm-balatro-tray"
          data-has-selected={visibleSelectedTrayKey ? "true" : undefined}
          aria-label="보유 중인 MOD와 메이헴 카드"
        >
          <div className="dm-balatro-tray__group dm-balatro-tray__mods">
            <header>
              <span>보유 MOD</span>
              <b>{run.jokers.length}/{JOKER_SLOT_LIMIT}</b>
            </header>
            <div className="dm-balatro-tray__slots">
              {run.jokers.map((joker) => {
                const def = JOKER_CATALOG[joker.jokerId];
                const rarity = modifierRarity(joker.jokerId);
                const refund = Math.max(1, Math.floor(def.price / 2));
                const effectText = normalizeTerminology(def.description);
                const trayKey = `mod:${joker.instanceId}`;
                const isTraySelected = visibleSelectedTrayKey === trayKey;
                return (
                  <article
                    className="dm-tray-mod"
                    key={joker.instanceId}
                    data-rarity={rarity}
                    data-selected={isTraySelected ? "true" : undefined}
                  >
                    <button
                      type="button"
                      className="dm-tray-mod__trigger"
                      aria-pressed={isTraySelected}
                      aria-label={`${def.name} 설명 및 판매 (${refund}코인) ${isTraySelected ? "닫기" : "보기"}`}
                      onClick={(event) => {
                        setSelectedOfferId(null);
                        setSelectedTrayKey((current) => current === trayKey ? null : trayKey);
                        event.currentTarget.blur();
                      }}
                    >
                      <span className="dm-tray-mod__art" aria-hidden="true">
                        <img src={modArtPath(joker.jokerId)} alt="" />
                      </span>
                      <span className="dm-tray-mod__info">
                        <strong>{def.name}</strong>
                      </span>
                    </button>
                    <div className="dm-shop-tooltip dm-tray-tooltip" role="tooltip">
                      <div className="dm-shop-tooltip__head">
                        <span className="dm-shop-tooltip__rarity" data-rarity={rarity}>
                          {RARITY_LABELS[rarity]}
                        </span>
                        <small>보유 MOD</small>
                      </div>
                      <strong className="dm-shop-tooltip__name">{def.name}</strong>
                      <p className="dm-shop-tooltip__effect">
                        <HighlightEffect text={effectText} />
                      </p>
                      <button
                        type="button"
                        className="dm-tray-tooltip__sell"
                        onClick={() => {
                          setSelectedTrayKey(null);
                          onSell(joker.instanceId);
                        }}
                      >
                        <span>판매</span>
                        <b>+{refund}¢</b>
                      </button>
                    </div>
                  </article>
                );
              })}
              {Array.from({ length: emptyModSlots }).map((_, idx) => (
                <div className="dm-tray-slot-empty" key={`empty-mod-${idx}`} aria-hidden="true">
                  <span>MOD 빈 슬롯</span>
                </div>
              ))}
            </div>
          </div>

          <div className="dm-balatro-tray__group dm-balatro-tray__mayhem">
            <header>
              <span>메이헴 카드</span>
              <b>{run.communityUno.length}/{UNO_SLOT_LIMIT}</b>
            </header>
            <div className="dm-balatro-tray__slots">
              {run.communityUno.map((card) => {
                const trayKey = `mayhem:${card.id}`;
                const isTraySelected = visibleSelectedTrayKey === trayKey;
                const posSummary = card.positiveModules
                  .map((id) => normalizeTerminology(UNO_MODULE_CATALOG[id]?.description ?? id))
                  .join(" · ");
                const negSummary = card.negativeModules
                  .map((id) => UNO_MODULE_CATALOG[id]?.name ?? id)
                  .join(", ");
                return (
                  <article
                    className="dm-tray-mayhem"
                    key={card.id}
                    data-selected={isTraySelected ? "true" : undefined}
                  >
                    <button
                      type="button"
                      className="dm-tray-mayhem__trigger"
                      aria-pressed={isTraySelected}
                      aria-label={`${card.name} 효과 ${isTraySelected ? "닫기" : "보기"}`}
                      onClick={(event) => {
                        setSelectedOfferId(null);
                        setSelectedTrayKey((current) => current === trayKey ? null : trayKey);
                        event.currentTarget.blur();
                      }}
                    >
                      <img src={MAYHEM_CARD_ART} alt="" />
                      <strong>{card.name}</strong>
                    </button>
                    <div className="dm-shop-tooltip dm-tray-tooltip dm-tray-tooltip--mayhem" role="tooltip">
                      <div className="dm-shop-tooltip__head">
                        <span className="dm-shop-tooltip__rarity" data-rarity="rare">MAYHEM</span>
                        <small>제작 {card.author}</small>
                      </div>
                      <strong className="dm-shop-tooltip__name">{card.name}</strong>
                      <p className="dm-shop-tooltip__effect">
                        <HighlightEffect text={posSummary || "라운드당 1회 발동하는 비장의 효과"} />
                      </p>
                      <span className="dm-shop-tooltip__detail">
                        {negSummary ? `제약: ${negSummary} · ` : ""}라운드당 1회 사용
                      </span>
                    </div>
                  </article>
                );
              })}
              {Array.from({ length: emptyUnoSlots }).map((_, idx) => (
                <div className="dm-tray-slot-empty is-mayhem" key={`empty-uno-${idx}`} aria-hidden="true">
                  <span>M</span>
                </div>
              ))}
            </div>
          </div>
        </section>

        <p
          className="dm-garage-notice"
          data-has-notice={notice ? "true" : undefined}
          role="status"
          aria-live="polite"
        >
          {notice || "카드를 눌러 상세 효과 확인 · 보유 MOD를 누르면 설명과 판매 버튼이 표시됩니다"}
        </p>

        <section
          className="dm-shop-floor dm-shop-floor--main"
          data-has-selected={mainHasSelected ? "true" : undefined}
          aria-label="메인 진열대"
        >
          <div className="dm-shop-shelf-awning" aria-hidden="true" />
          <header>
            <div className="dm-shop-floor__title">
              <span className="dm-shop-lantern is-sm" aria-hidden="true" />
              <div><span>MAIN COUNTER · 오늘의 진열</span><h2>진열대</h2></div>
            </div>
            <p>{offers.length - soldIds.size} AVAILABLE · {soldIds.size} SOLD</p>
          </header>
          <div className="dm-shop-grid dm-shop-grid--main">
            {mainOffers.map((offer) => (
              <ShopSlot
                offer={offer}
                run={run}
                sold={soldIds.has(offer.id)}
                selected={visibleSelectedOfferId === offer.id}
                purchasing={purchasingId === offer.id}
                shelf="top"
                key={offer.id}
                onSelect={() => {
                  setSelectedTrayKey(null);
                  setSelectedOfferId((current) => current === offer.id ? null : offer.id);
                }}
                onBuy={() => purchase(offer)}
              />
            ))}
          </div>
        </section>

        <div
          className="dm-shop-bottom-row"
          data-has-selected={bottomHasSelected ? "true" : undefined}
        >
          <section
            className="dm-shop-floor dm-shop-floor--voucher"
            data-has-selected={voucherHasSelected ? "true" : undefined}
            aria-label="덱 개조 작업"
          >
            <header>
              <div><span>DECK LAB</span><h2>덱 개조</h2></div>
            </header>
            <div className="dm-shop-grid dm-shop-grid--voucher">
              {deckLabOffers.map((offer) => (
                <ShopSlot
                  offer={offer}
                  run={run}
                  sold={soldIds.has(offer.id)}
                  selected={visibleSelectedOfferId === offer.id}
                  purchasing={purchasingId === offer.id}
                  shelf="bottom"
                  key={offer.id}
                  onSelect={() => {
                    setSelectedTrayKey(null);
                    setSelectedOfferId((current) => current === offer.id ? null : offer.id);
                  }}
                  onBuy={() => purchase(offer)}
                />
              ))}
            </div>
          </section>

          <section
            className="dm-shop-floor dm-shop-floor--packs"
            data-has-selected={packsHasSelected ? "true" : undefined}
            aria-label="부스터 팩"
          >
            <header>
              <div><span>BOOSTER PACKS</span><h2>부스터 팩</h2></div>
              <p>개봉 후 카드·MOD·강화 선택</p>
            </header>
            <div className="dm-shop-grid dm-shop-grid--packs">
              {packOffers.map((offer) => (
                <ShopSlot
                  offer={offer}
                  run={run}
                  sold={soldIds.has(offer.id)}
                  selected={visibleSelectedOfferId === offer.id}
                  purchasing={purchasingId === offer.id}
                  shelf="bottom"
                  key={offer.id}
                  onSelect={() => {
                    setSelectedTrayKey(null);
                    setSelectedOfferId((current) => current === offer.id ? null : offer.id);
                  }}
                  onBuy={() => purchase(offer)}
                />
              ))}
            </div>
          </section>
        </div>
      </div>

      {targetOffer && (
        <DeckTargetOverlay
          run={run}
          offer={targetOffer}
          onClose={() => setTargetOfferId(null)}
          onSelect={(card) => {
            onSelectDeckTarget(targetOffer, card);
            setTargetOfferId(null);
            setSelectedOfferId(null);
          }}
        />
      )}
      {deckOpen && (
        <DeckViewer
          run={run}
          onSell={(instanceId) => {
            setDeckOpen(false);
            onSell(instanceId);
          }}
          onClose={() => setDeckOpen(false)}
        />
      )}
      {run.packOpening && (
        <PackOpeningController
          key={run.packOpening.offerId}
          opening={run.packOpening}
          run={run}
          onPackOpen={onPackOpen}
          onPackReveal={onPackReveal}
          onTake={(choiceIds, targetCardId) => onTakePack(run.packOpening!, choiceIds, targetCardId)}
        />
      )}
    </main>
  );
}
