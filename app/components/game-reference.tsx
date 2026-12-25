"use client";

import { useState, type CSSProperties } from "react";

import { HAND_RULES, SUIT_INFO } from "../../lib/game/constants";
import { CARD_ENHANCEMENT_CONFIG } from "../../lib/game/garage-config";
import { CHAIN_BONUS, REACTIONS, reactionEffectText } from "../../lib/game/reactions";
import {
  HAND_TYPES,
  type CardColor,
  type GameCard,
  type RunState,
} from "../../lib/game/types";
import { VOUCHER_CATALOG } from "../../lib/game/vouchers";
import { coatingSummary } from "./card-info";
import { Modal } from "./modal";
import { cardFramePath, coatingArtPath, SuitPixelIcon, voucherArtPath } from "./pixel-art";

const bodyStyle: CSSProperties = {
  display: "grid",
  gap: 18,
  padding: 22,
};

const tableWrapStyle: CSSProperties = {
  overflowX: "auto",
  border: "1px solid var(--line)",
  borderRadius: 7,
};

const tableStyle: CSSProperties = {
  width: "100%",
  minWidth: 500,
  borderCollapse: "collapse",
  fontSize: 12,
  textAlign: "left",
};

const headerCellStyle: CSSProperties = {
  padding: "10px 12px",
  color: "var(--dim)",
  background: "#0c0f16",
  borderBottom: "1px solid var(--line)",
  font: "750 9px/1.3 ui-monospace, monospace",
  letterSpacing: ".06em",
  whiteSpace: "nowrap",
};

const cellStyle: CSSProperties = {
  padding: "10px 12px",
  borderBottom: "1px solid var(--line)",
  whiteSpace: "nowrap",
};

const numberStyle: CSSProperties = {
  fontFamily: "ui-monospace, monospace",
  fontWeight: 900,
  fontVariantNumeric: "tabular-nums",
};

export interface HandGuideProps {
  handLevels: RunState["handLevels"];
  stage?: number;
  /** The deck's reaction strength. */
  reactionPower?: number;
  onClose: () => void;
}

export function HandGuide({ handLevels, stage = 1, reactionPower = 1, onClose }: HandGuideProps) {
  return (
    <Modal title="패턴 레벨 가이드" onClose={onClose} wide>
      <div className="dm-hand-guide" style={bodyStyle}>
        <p className="dm-hand-guide__intro" style={{ margin: 0, color: "var(--muted)", fontSize: 11, lineHeight: 1.6 }}>
          출력 = 연료 × 온도. 레벨이 오르면 둘 다 커집니다.
        </p>
        <div className="dm-hand-guide__wrap" style={tableWrapStyle}>
          <table className="dm-hand-guide__table" style={tableStyle}>
            <caption style={{ position: "absolute", width: 1, height: 1, overflow: "hidden", clip: "rect(0 0 0 0)" }}>
              패턴별 기본 연료, 기본 온도, 현재 레벨과 현재 능력치
            </caption>
            <thead>
              <tr>
                <th scope="col" style={headerCellStyle}>패턴</th>
                <th scope="col" style={headerCellStyle}>현재 레벨</th>
                <th scope="col" style={headerCellStyle}>현재 연료 × 온도</th>
                <th scope="col" className="dm-hand-guide__base-col" style={headerCellStyle}>기본 연료</th>
                <th scope="col" className="dm-hand-guide__base-col" style={headerCellStyle}>기본 온도</th>
              </tr>
            </thead>
            <tbody>
              {HAND_TYPES.map((type) => {
                const rule = HAND_RULES[type];
                const level = Math.max(1, handLevels[type] ?? 1);
                const levelOffset = level - 1;
                const currentChips = rule.baseChips + rule.chipsPerLevel * levelOffset;
                const currentMultiplier = rule.baseMultiplier + rule.multiplierPerLevel * levelOffset;
                const isUpgraded = level > 1;

                return (
                  <tr key={type} className={isUpgraded ? "dm-hand-guide__row is-upgraded" : "dm-hand-guide__row"}>
                    <th scope="row" style={{ ...cellStyle, fontWeight: 800 }}>{rule.name}<small style={{ display: "block", marginTop: 3, color: "var(--muted)", fontWeight: 400 }}>{rule.recipe}</small></th>
                    <td style={{ ...cellStyle, ...numberStyle }}>
                      <span className={isUpgraded ? "dm-hand-guide__level is-upgraded" : "dm-hand-guide__level"}>
                        Lv.{level}
                      </span>
                    </td>
                    <td style={{ ...cellStyle, ...numberStyle }}>
                      <span style={{ color: "var(--blue)" }}>{currentChips}</span>
                      {" × "}
                      <span style={{ color: "var(--red)" }}>{currentMultiplier}</span>
                    </td>
                    <td className="dm-hand-guide__base-col" style={{ ...cellStyle, ...numberStyle, color: "var(--blue)" }}>{rule.baseChips}</td>
                    <td className="dm-hand-guide__base-col" style={{ ...cellStyle, ...numberStyle, color: "var(--red)" }}>×{rule.baseMultiplier}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <section className="rp-guide-reactions" aria-labelledby="rp-guide-reactions-title">
          <header className="rp-guide-reactions__head">
            <h3 id="rp-guide-reactions-title">원소 반응</h3>
            <small>스테이지 {stage} 기준 · 선택한 순서대로 인접한 서로 다른 원소가 반응</small>
          </header>

          <ul className="rp-guide-reaction-list">
            {REACTIONS.map((reaction) => (
              <li className="rp-guide-reaction-row" key={reaction.id}>
                <span className="rp-guide-reaction-pair">
                  {reaction.colors.map((color, idx) => (
                    <span className="rp-guide-suit-wrap" key={color}>
                      {idx > 0 && <i className="rp-guide-plus" aria-hidden="true">+</i>}
                      <span className={`rp-guide-suit-chip is-${color}`}>
                        <SuitPixelIcon color={color} className="rp-guide-suit-icon" />
                        <span>{SUIT_INFO[color].name}</span>
                      </span>
                    </span>
                  ))}
                </span>
                <span className="rp-guide-arrow" aria-hidden="true">→</span>
                <strong className="rp-guide-reaction-name">{reaction.name}</strong>
                <span className="rp-guide-reaction-effect">{reactionEffectText(reaction, stage, reactionPower)}</span>
                <span className="rp-guide-reaction-trait">{reaction.trait}</span>
              </li>
            ))}
          </ul>

          <dl className="rp-guide-rules">
            <div>
              <dt>잔류 원소</dt>
              <dd>마지막에 연소한 카드 두 장의 원소가 테이블에 남아, 다음 점화에 같은 순서로 낸 다른 원소 카드와 반응합니다.</dd>
            </div>
            <div>
              <dt>연쇄 보너스</dt>
              <dd>한 점화에서 원소 반응이 이어지면 연쇄 폭주가 발동해 추가 온도 배율({[...CHAIN_BONUS].reverse().map(({ length, factor }) => `${length}연쇄 ×${factor}`).join(", ")})을 얻습니다. 연쇄 번개는 한 번에 2연쇄로 계산됩니다.</dd>
            </div>
            <div>
              <dt>코팅</dt>
              <dd>코팅 촉매로 숫자 카드 1장에 영구 효과를 바릅니다. 강화와 함께 붙일 수 있으며, 이미 코팅된 카드에 다시 바르면 새 코팅으로 바뀝니다.</dd>
            </div>
            <div>
              <dt>오버플로우 결정</dt>
              <dd>라운드를 클리어할 때 손패에 남은 서로 다른 원소 카드들이 쌍으로 충돌해 쌍당 1¢로 결정화됩니다. 기본 한 쌍이고, 목표를 절반 넘길 때마다 한 쌍씩 늘어 최대 세 쌍입니다.</dd>
            </div>
            <div>
              <dt>보스 전리품</dt>
              <dd>보스를 처치하면 보스의 규칙을 아군 효과로 바꾼 전리품을 하나 줍니다. 최대 2개까지 가지고, 필요 없으면 받지 않아도 됩니다.</dd>
            </div>
          </dl>
        </section>
      </div>
    </Modal>
  );
}

export type DeckFilter = "all" | "unused" | "used";

export interface DeckInspectorProps {
  drawPile: readonly GameCard[];
  discardPile: readonly GameCard[];
  hand: readonly GameCard[];
  /** Reactor parts bought this run. */
  vouchers?: RunState["vouchers"];
  onClose: () => void;
}

const COLOR_ORDER: readonly CardColor[] = ["red", "yellow", "green", "blue"];

type CardLocation = "unused" | "hand" | "used";

function PileCard({ card, state = "unused" }: { card: GameCard; state?: CardLocation }) {
  const suit = SUIT_INFO[card.color];
  const suffix = state === "used" ? ", 쓴 카드" : state === "hand" ? ", 손패" : "";
  const enhancement = card.enhancement
    ? `, ${CARD_ENHANCEMENT_CONFIG[card.enhancement].name} · ${CARD_ENHANCEMENT_CONFIG[card.enhancement].description}`
    : "";
  const coating = coatingSummary(card);
  const label = `${suit.name} ${card.rank}${enhancement}${coating ? `, ${coating}` : ""}${suffix}`;
  const stateClass = state === "used" ? " is-spent" : state === "hand" ? " is-hand" : "";
  return (
    <li
      className={`pile-view__card is-${card.color}${stateClass}${card.coating ? " has-coating" : ""}`}
      style={{ backgroundImage: `url("${cardFramePath(card.color)}")` }}
      title={label}
      aria-label={label}
    >
      <b>{card.rank}</b>
      {card.coating && (
        <img
          src={coatingArtPath(card.coating)}
          alt=""
          className="pile-view__coating"
          draggable={false}
          aria-hidden="true"
        />
      )}
    </li>
  );
}

export function DeckInspector({ drawPile, discardPile, hand, vouchers = [], onClose }: DeckInspectorProps) {
  const [filter, setFilter] = useState<DeckFilter>("all");
  const hasRoundState = hand.length > 0 || discardPile.length > 0;
  const activeFilter: DeckFilter = hasRoundState ? filter : "all";
  const handIds = new Set(hand.map(({ id }) => id));
  const usedIds = new Set(discardPile.map(({ id }) => id));
  const deck = [...drawPile, ...hand, ...discardPile];

  const visibleCards = activeFilter === "unused"
    ? drawPile
    : activeFilter === "used"
      ? discardPile
      : deck;

  const filters: readonly { id: DeckFilter; label: string; count: number }[] = [
    { id: "all", label: "전체", count: deck.length },
    { id: "unused", label: "안 쓴 카드", count: drawPile.length },
    { id: "used", label: "쓴 카드", count: discardPile.length },
  ];

  const emptyText = activeFilter === "used"
    ? "아직 쓴 카드가 없습니다."
    : activeFilter === "unused"
      ? "안 쓴 카드가 없습니다."
      : "카드가 없습니다.";

  return (
    <Modal title="덱" onClose={onClose} wide>
      <div className="pile-view" data-filter={activeFilter}>
        <p className="pile-view__summary">
          {hasRoundState ? (
            <>
              <span>안 쓴 카드 <b>{drawPile.length}</b></span>
              <i aria-hidden="true">·</i>
              <span className="is-hand">손패 <b>{hand.length}</b></span>
              <i aria-hidden="true">·</i>
              <span className="is-spent">쓴 카드 <b>{discardPile.length}</b></span>
            </>
          ) : (
            <span>전체 <b>{deck.length}</b>장</span>
          )}
        </p>

        {vouchers.length > 0 && (
          <ul className="pile-view__gear" aria-label="설치한 노심 설비">
            {vouchers.map((id) => (
              <li key={id}>
                <img src={voucherArtPath(id)} alt="" />
                <span><b>{VOUCHER_CATALOG[id].name}</b><small>{VOUCHER_CATALOG[id].description}</small></span>
              </li>
            ))}
          </ul>
        )}

        {hasRoundState && (
          <div className="pile-view__filters" role="group" aria-label="덱 카드 필터">
            {filters.map(({ id, label, count }) => (
              <button type="button" key={id} aria-pressed={activeFilter === id} onClick={() => setFilter(id)}>
                <span>{label}</span>
                <b>{count}</b>
              </button>
            ))}
          </div>
        )}

        {visibleCards.length === 0 ? (
          <p className="pile-view__empty">{emptyText}</p>
        ) : (
          <div className="pile-view__suits">
            {COLOR_ORDER.map((color) => {
              const allOfColor = deck.filter((card) => card.color === color);
              if (allOfColor.length === 0) return null;
              const cards = visibleCards
                .filter((card) => card.color === color)
                .sort((a, b) => a.rank - b.rank);
              if (cards.length === 0 && activeFilter !== "all") return null;
              const shownCount = activeFilter === "all"
                ? drawPile.filter((card) => card.color === color).length
                : cards.length;
              return (
                <section className="pile-view__suit" key={color}>
                  <h3>
                    <SuitPixelIcon color={color} className="pile-view__icon" />
                    <span>{SUIT_INFO[color].name}</span>
                    {hasRoundState ? (
                      <b>{shownCount}<small>/{allOfColor.length}</small></b>
                    ) : (
                      <b>{allOfColor.length}<small>장</small></b>
                    )}
                  </h3>
                  <ul>
                    {cards.map((card) => {
                      const state: CardLocation = activeFilter !== "all"
                        ? "unused"
                        : usedIds.has(card.id)
                          ? "used"
                          : handIds.has(card.id)
                            ? "hand"
                            : "unused";
                      return <PileCard card={card} state={state} key={card.id} />;
                    })}
                  </ul>
                </section>
              );
            })}
          </div>
        )}
      </div>
    </Modal>
  );
}

export interface ShortcutDefinition {
  readonly keys: readonly string[];
  readonly description: string;
}

export const DEFAULT_SHORTCUTS: readonly ShortcutDefinition[] = [
  { keys: ["1–8"], description: "해당 위치의 손패를 선택하거나 해제" },
  { keys: ["Enter"], description: "선택한 카드로 점화" },
  { keys: ["D"], description: "선택한 카드 배출" },
  { keys: ["S"], description: "현재 손패를 숫자순·색상순으로 한 번 정렬" },
  { keys: ["H"], description: "패턴 가이드 열기" },
  { keys: ["K"], description: "덱 보기" },
  { keys: ["?"], description: "단축키 도움말 열기" },
  { keys: ["Esc"], description: "열린 창 닫기 또는 카드 선택 해제" },
] as const;

export interface ShortcutGuideProps {
  onClose: () => void;
  shortcuts?: readonly ShortcutDefinition[];
}

export function ShortcutGuide({ onClose, shortcuts = DEFAULT_SHORTCUTS }: ShortcutGuideProps) {
  return (
    <Modal title="키보드 단축키" onClose={onClose}>
      <div style={bodyStyle}>
        <p style={{ margin: 0, color: "var(--muted)", fontSize: 11, lineHeight: 1.6 }}>
          입력창에 포커스가 있을 때는 게임 단축키가 작동하지 않습니다.
        </p>
        <dl style={{ display: "grid", gap: 8, margin: 0 }}>
          {shortcuts.map((shortcut) => (
            <div
              key={`${shortcut.keys.join("+")}-${shortcut.description}`}
              style={{
                display: "grid",
                gridTemplateColumns: "minmax(90px, auto) 1fr",
                alignItems: "center",
                gap: 14,
                padding: 11,
                border: "1px solid var(--line)",
                borderRadius: 6,
                background: "var(--panel-2)",
              }}
            >
              <dt style={{ display: "flex", flexWrap: "wrap", gap: 5 }}>
                {shortcut.keys.map((key) => (
                  <kbd
                    key={key}
                    style={{
                      minWidth: 30,
                      padding: "6px 8px",
                      border: "1px solid #555e72",
                      borderRadius: 4,
                      background: "#090c12",
                      boxShadow: "inset 0 -2px 0 rgba(255,255,255,.08)",
                      font: "800 10px/1 ui-monospace, monospace",
                      textAlign: "center",
                    }}
                  >
                    {key}
                  </kbd>
                ))}
              </dt>
              <dd style={{ margin: 0, color: "var(--muted)", fontSize: 11, lineHeight: 1.45 }}>
                {shortcut.description}
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </Modal>
  );
}
