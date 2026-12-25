"use client";

import { useEffect, useState } from "react";
import { DECKS, HEAT_LEVELS, MAX_HEAT, deckAfter, isDeckOpen, type DeckDefinition } from "../../lib/game/decks";
import type { DeckId } from "../../lib/game/types";
import { openHeat } from "../../lib/ui/progress";

export interface DeckSelectProps {
  readonly cleared: readonly DeckId[];
  readonly heat: Readonly<Partial<Record<DeckId, number>>>;
  readonly initialDeck: DeckId;
  readonly initialMode: "standard" | "endless";
  readonly onStart: (deckId: DeckId, mode: "standard" | "endless", heat: number) => void;
  readonly onClose: () => void;
}

export function deckBackPath(id: DeckId): string {
  return `/art/backs/${id}.png`;
}

function prerequisiteDeck(id: DeckId): DeckDefinition | null {
  return DECKS.find((deck) => deckAfter(deck.id)?.id === id) ?? null;
}

function PixelPadlock({ className }: { readonly className: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 12 14"
      shapeRendering="crispEdges"
      aria-hidden="true"
    >
      {/* Shackle outline & metal */}
      <rect x="3" y="0" width="6" height="1" fill="#0b0d10" />
      <rect x="2" y="1" width="2" height="5" fill="#0b0d10" />
      <rect x="8" y="1" width="2" height="5" fill="#0b0d10" />
      <rect x="3" y="1" width="6" height="1" fill="#a9adab" />
      <rect x="3" y="2" width="1" height="4" fill="#a9adab" />
      <rect x="8" y="2" width="1" height="4" fill="#7c8387" />
      {/* Lock body */}
      <rect x="0" y="5" width="12" height="9" fill="#0b0d10" />
      <rect x="1" y="6" width="10" height="7" fill="#3a4248" />
      <rect x="1" y="6" width="10" height="1" fill="#636d74" />
      <rect x="1" y="12" width="10" height="1" fill="#20252a" />
      {/* Brass rim & keyhole */}
      <rect x="2" y="7" width="8" height="5" fill="#242a2f" />
      <rect x="5" y="8" width="2" height="2" fill="#ffd36b" />
      <rect x="5" y="10" width="2" height="2" fill="#c79a4b" />
    </svg>
  );
}

function PixelClearedStamp({ className }: { readonly className: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 14 14"
      shapeRendering="crispEdges"
      aria-hidden="true"
    >
      {/* Octagonal gold wax/brass seal */}
      <rect x="3" y="0" width="8" height="14" fill="#0b0d10" />
      <rect x="0" y="3" width="14" height="8" fill="#0b0d10" />
      <rect x="1" y="1" width="12" height="12" fill="#0b0d10" />
      <rect x="3" y="1" width="8" height="12" fill="#c79a4b" />
      <rect x="1" y="3" width="12" height="8" fill="#c79a4b" />
      <rect x="2" y="2" width="10" height="10" fill="#ffd36b" />
      <rect x="3" y="3" width="8" height="8" fill="#241908" />
      {/* Crisp pixel checkmark */}
      <rect x="4" y="7" width="1" height="2" fill="#ffd36b" />
      <rect x="5" y="8" width="1" height="2" fill="#ffd36b" />
      <rect x="6" y="7" width="1" height="2" fill="#ffd36b" />
      <rect x="7" y="6" width="1" height="2" fill="#ffd36b" />
      <rect x="8" y="5" width="1" height="2" fill="#ffd36b" />
      <rect x="9" y="4" width="1" height="2" fill="#fff5c2" />
    </svg>
  );
}

function PixelHeatFlame({ className }: { readonly className: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 10 12"
      shapeRendering="crispEdges"
      aria-hidden="true"
    >
      <rect x="4" y="0" width="2" height="1" fill="#0b0d10" />
      <rect x="3" y="1" width="4" height="1" fill="#0b0d10" />
      <rect x="2" y="2" width="6" height="2" fill="#0b0d10" />
      <rect x="1" y="4" width="8" height="5" fill="#0b0d10" />
      <rect x="2" y="9" width="6" height="2" fill="#0b0d10" />
      <rect x="3" y="11" width="4" height="1" fill="#0b0d10" />
      <rect x="4" y="1" width="2" height="2" fill="#ff6a1f" />
      <rect x="3" y="3" width="4" height="2" fill="#ff6a1f" />
      <rect x="2" y="5" width="6" height="4" fill="#ff6a1f" />
      <rect x="3" y="9" width="4" height="1" fill="#dc4b15" />
      <rect x="4" y="4" width="2" height="2" fill="#ffd36b" />
      <rect x="3" y="6" width="4" height="3" fill="#ffd36b" />
      <rect x="4" y="7" width="2" height="2" fill="#fff5c2" />
    </svg>
  );
}

const HEAT_OPTIONS = Array.from({ length: MAX_HEAT + 1 }, (_, level) => level);

export function DeckSelect({
  cleared,
  heat,
  initialDeck,
  initialMode,
  onStart,
  onClose,
}: DeckSelectProps) {
  const [selectedId, setSelectedId] = useState<DeckId>(initialDeck);
  const [mode, setMode] = useState<"standard" | "endless">(initialMode);
  const [selectedHeat, setSelectedHeat] = useState(0);

  const selectedIndex = Math.max(
    0,
    DECKS.findIndex((deck) => deck.id === selectedId),
  );
  const selectedDeck = DECKS[selectedIndex] ?? DECKS[0];
  const selectedOpen = isDeckOpen(selectedDeck.id, cleared);
  const selectedCleared = cleared.includes(selectedDeck.id);
  const selectedBeatenHeat = heat[selectedDeck.id] ?? 0;
  const maxSelectableHeat = openHeat({ cleared, heat }, selectedDeck.id);
  const chosenHeat = selectedCleared ? Math.min(selectedHeat, maxSelectableHeat) : 0;
  const requiredDeck = selectedOpen ? null : prerequisiteDeck(selectedDeck.id);

  const selectDeck = (id: DeckId) => {
    setSelectedId(id);
    setSelectedHeat(0);
  };

  const highestOpenIndex = DECKS.reduce(
    (highest, deck, idx) => (isDeckOpen(deck.id, cleared) ? idx : highest),
    0,
  );
  const unlockRatio = DECKS.length > 1 ? highestOpenIndex / (DECKS.length - 1) : 0;

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      // The confirm dialog over this screen handles its own keys.
      if (document.querySelector('[role="dialog"]')) return;
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        const prev = DECKS[Math.max(0, selectedIndex - 1)];
        if (prev) selectDeck(prev.id);
        return;
      }
      if (event.key === "ArrowRight") {
        event.preventDefault();
        const next = DECKS[Math.min(DECKS.length - 1, selectedIndex + 1)];
        if (next) selectDeck(next.id);
        return;
      }
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key === "Enter") {
        const target = event.target as HTMLElement | null;
        const isNonLadderButton = Boolean(
          target?.closest("button") && !target.closest(".deck-select__node"),
        );
        if (!isNonLadderButton) {
          event.preventDefault();
          if (selectedOpen) {
            onStart(selectedDeck.id, mode, chosenHeat);
          }
        }
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [chosenHeat, mode, onClose, onStart, selectedDeck.id, selectedIndex, selectedOpen]);

  const startLabel = selectedOpen
    ? "시작"
    : requiredDeck
      ? `${requiredDeck.name} 클리어 시 해금`
      : "잠김";

  return (
    <main className="deck-select" aria-label="덱 선택">
      <div className="deck-select__stage">
        <section className="deck-select__showcase" aria-labelledby="deck-select-name">
          <div className="deck-select__visual">
            <div
              className={`deck-select__stack${selectedOpen ? "" : " is-locked"}${selectedCleared ? " is-cleared" : ""}`}
            >
              <span className="deck-select__stack-layer is-back-2" aria-hidden="true">
                <img
                  key={`${selectedDeck.id}-l2`}
                  src={deckBackPath(selectedDeck.id)}
                  alt=""
                  className="deck-select__card-img"
                />
              </span>
              <span className="deck-select__stack-layer is-back-1" aria-hidden="true">
                <img
                  key={`${selectedDeck.id}-l1`}
                  src={deckBackPath(selectedDeck.id)}
                  alt=""
                  className="deck-select__card-img"
                />
              </span>
              <span className="deck-select__hero-card">
                <img
                  key={`${selectedDeck.id}-top`}
                  src={deckBackPath(selectedDeck.id)}
                  alt={selectedDeck.name}
                  className="deck-select__card-img"
                />
                {!selectedOpen && (
                  <span className="deck-select__lock-overlay" aria-hidden="true">
                    <PixelPadlock className="deck-select__padlock deck-select__padlock--hero" />
                  </span>
                )}
                {selectedCleared && (
                  <span className="deck-select__stamp deck-select__stamp--hero" aria-label="클리어 완료">
                    <PixelClearedStamp className="deck-select__stamp-icon" />
                  </span>
                )}
                {selectedBeatenHeat > 0 && (
                  <span
                    className="deck-select__heat-badge deck-select__heat-badge--hero"
                    aria-label={`최고 과열 ${selectedBeatenHeat} 클리어`}
                  >
                    <PixelHeatFlame className="deck-select__flame-icon" />
                    <span>{selectedBeatenHeat}</span>
                  </span>
                )}
              </span>
            </div>
          </div>

          <div className="deck-select__info">
            <h1 id="deck-select-name" className="deck-select__name">
              {selectedDeck.name}
            </h1>

            <div className="deck-select__traits">
              {selectedDeck.perk || selectedDeck.penalty ? (
                <>
                  {selectedDeck.perk && (
                    <p className="deck-select__trait deck-select__trait--perk">
                      <span className="deck-select__trait-sign" aria-hidden="true">+</span>
                      <span>{selectedDeck.perk}</span>
                    </p>
                  )}
                  {selectedDeck.penalty && (
                    <p className="deck-select__trait deck-select__trait--penalty">
                      <span className="deck-select__trait-sign" aria-hidden="true">-</span>
                      <span>{selectedDeck.penalty}</span>
                    </p>
                  )}
                </>
              ) : (
                <p className="deck-select__trait deck-select__trait--neutral">
                  균형 잡힌 기본 덱
                </p>
              )}
            </div>

            <div className="deck-select__heat">
              {selectedCleared ? (
                <>
                  <div className="deck-select__heat-pips" role="group" aria-label="과열 단계">
                    {HEAT_OPTIONS.map((level) => {
                      const locked = level > maxSelectableHeat;
                      const pressed = chosenHeat === level;
                      return (
                        <button
                          key={level}
                          type="button"
                          className={`deck-select__heat-pip${locked ? " is-locked" : ""}`}
                          disabled={locked}
                          aria-pressed={pressed}
                          aria-label={level === 0 ? "기본 난이도" : `과열 ${level}${locked ? " (잠김)" : ""}`}
                          onClick={() => setSelectedHeat(level)}
                        >
                          {level === 0 ? "기본" : String(level)}
                        </button>
                      );
                    })}
                  </div>
                  {chosenHeat > 0 && (
                    <ul className="deck-select__heat-rules" aria-label="적용 중인 과열 규칙">
                      {HEAT_LEVELS.slice(0, chosenHeat).map((rule, index) => (
                        <li key={index} className="deck-select__heat-rule">
                          <span>과열 {index + 1}:</span> {rule.description}
                        </li>
                      ))}
                    </ul>
                  )}
                </>
              ) : (
                <p className="deck-select__heat-locked">이 덱을 깨면 과열 1이 열립니다</p>
              )}
            </div>

            <div className="deck-select__mode" role="group" aria-label="게임 모드">
              <button
                type="button"
                className="deck-select__mode-btn"
                aria-pressed={mode === "standard"}
                aria-label="보스 5 모드"
                onClick={() => setMode("standard")}
              >
                보스 5
              </button>
              <button
                type="button"
                className="deck-select__mode-btn"
                aria-pressed={mode === "endless"}
                aria-label="무한 모드"
                onClick={() => setMode("endless")}
              >
                무한
              </button>
            </div>

            <div className="deck-select__actions">
              <button
                type="button"
                className="deck-select__btn deck-select__btn--back"
                aria-label="뒤로"
                onClick={onClose}
              >
                뒤로
              </button>
              <button
                type="button"
                className="deck-select__btn deck-select__btn--start"
                disabled={!selectedOpen}
                aria-label={startLabel}
                onClick={() => {
                  if (selectedOpen) {
                    onStart(selectedDeck.id, mode, chosenHeat);
                  }
                }}
              >
                {startLabel}
              </button>
            </div>
          </div>
        </section>

        <nav
          className="deck-select__ladder"
          aria-label="덱 목록"
          style={{ "--unlock-ratio": unlockRatio } as React.CSSProperties}
        >
          <span className="deck-select__rail" aria-hidden="true">
            <span className="deck-select__rail-fill" />
          </span>

          {DECKS.map((deck) => {
            const open = isDeckOpen(deck.id, cleared);
            const isCleared = cleared.includes(deck.id);
            const beatenHeat = heat[deck.id] ?? 0;
            const isSelected = deck.id === selectedDeck.id;
            const statusText = isCleared
              ? beatenHeat > 0
                ? `클리어됨, 과열 ${beatenHeat}`
                : "클리어됨"
              : open
                ? "해금됨"
                : "잠김";

            return (
              <button
                key={deck.id}
                type="button"
                className={`deck-select__node${open ? "" : " is-locked"}${isCleared ? " is-cleared" : ""}${isSelected ? " is-selected" : ""}`}
                aria-pressed={isSelected}
                aria-label={`${deck.name} (${statusText})`}
                onClick={() => selectDeck(deck.id)}
              >
                <span className="deck-select__node-frame">
                  <img
                    src={deckBackPath(deck.id)}
                    alt=""
                    className="deck-select__card-img"
                  />
                  {!open && (
                    <span className="deck-select__lock-overlay" aria-hidden="true">
                      <PixelPadlock className="deck-select__padlock deck-select__padlock--mini" />
                    </span>
                  )}
                  {isCleared && (
                    <span className="deck-select__stamp deck-select__stamp--mini" aria-hidden="true">
                      <PixelClearedStamp className="deck-select__stamp-icon" />
                    </span>
                  )}
                  {beatenHeat > 0 && (
                    <span className="deck-select__heat-badge deck-select__heat-badge--mini" aria-hidden="true">
                      <PixelHeatFlame className="deck-select__flame-icon" />
                      <span>{beatenHeat}</span>
                    </span>
                  )}
                </span>
              </button>
            );
          })}
        </nav>
      </div>
    </main>
  );
}
