"use client";

import { bossDebuffForRun } from "../../lib/game/constants";
import { ColorCard, type DisplayNumberCard } from "./color-card";
import { BossPortrait } from "./route-art";

const LOBBY_LOGO_CARDS: readonly DisplayNumberCard[] = [
  { id: "lobby-red-7", color: "red", value: 7 },
  { id: "lobby-yellow-2", color: "yellow", value: 2 },
  { id: "lobby-green-0", color: "green", value: 0 },
  { id: "lobby-blue-9", color: "blue", value: 9 },
];

const LOBBY_BOSSES = ([1, 2, 3, 4, 5] as const).map((ante) => {
  const info = bossDebuffForRun(ante, "boss", "lobby")!;
  return {
    ante,
    bossId: info.bossId,
    bossName: info.bossName,
  };
});

export type RunSummary = {
  ante: number;
  roundLabel: string;
  score: number;
  target: number;
  mode: "standard" | "endless";
};

export interface LobbyProps {
  savedRun: RunSummary | null;
  signedIn: boolean;
  onContinue: () => void;
  onStart: (mode: "standard" | "endless") => void;
  onOpenGuide: () => void;
  onOpenSettings: () => void;
  onOpenLeaderboard: () => void;
  onOpenGuestbook: () => void;
}

export function Lobby({
  savedRun,
  signedIn,
  onContinue,
  onStart,
  onOpenGuide,
  onOpenSettings,
  onOpenLeaderboard,
  onOpenGuestbook,
}: LobbyProps) {
  return (
    <main className="lobby-view dm-lobby">
      <p className="dm-lobby__status" role="status">
        <span className={signedIn ? "is-on" : "is-off"} aria-hidden="true" />
        {signedIn ? "클라우드 저장 연결됨" : "게스트 · 기기 저장"}
      </p>

      <div className="dm-lobby__stage">
        <section className="dm-lobby__hero" aria-labelledby="dm-lobby-title">
          <div className="dm-lobby__lockup">
            <div className="dm-lobby__fan" aria-hidden="true">
              <span className="dm-lobby__fan-card is-slot-1">
                <ColorCard card={LOBBY_LOGO_CARDS[0]} displayOnly revealScoreDetails={false} />
              </span>
              <span className="dm-lobby__fan-card is-slot-2">
                <ColorCard card={LOBBY_LOGO_CARDS[1]} displayOnly revealScoreDetails={false} />
              </span>
              <span className="dm-lobby__fan-card is-slot-3 is-back">
                <img src="/art/card-back.png" alt="" className="dm-lobby__card-back-img" />
              </span>
              <span className="dm-lobby__fan-card is-slot-4">
                <ColorCard card={LOBBY_LOGO_CARDS[2]} displayOnly revealScoreDetails={false} />
              </span>
              <span className="dm-lobby__fan-card is-slot-5">
                <ColorCard card={LOBBY_LOGO_CARDS[3]} displayOnly revealScoreDetails={false} />
              </span>
            </div>

            <h1 id="dm-lobby-title" className="dm-lobby__title">
              <span className="dm-lobby__title-deck">DECK</span>
              <strong className="dm-lobby__title-mayhem">MAYHEM</strong>
            </h1>
          </div>

          <p className="dm-lobby__tagline">카드를 터뜨려 다섯 보스를 쓰러뜨려라</p>

          <ul className="dm-lobby__bosses" aria-label="다섯 스테이지 보스 예고">
            {LOBBY_BOSSES.map((boss) => (
              <li
                key={boss.ante}
                className={`dm-lobby__boss${boss.ante === 5 ? " is-final" : ""}`}
              >
                <span className="dm-lobby__boss-frame">
                  <BossPortrait bossId={boss.bossId} className="dm-lobby__boss-sprite" />
                </span>
                <span className="dm-lobby__boss-stage">S{boss.ante}</span>
                <span className="dm-lobby__boss-name">{boss.bossName}</span>
              </li>
            ))}
          </ul>
        </section>

        <nav className="dm-lobby__menu" aria-label="메인 메뉴">
          <div className={`dm-lobby__primary${savedRun ? " has-saved" : ""}`}>
            {savedRun ? (
              <>
                <button
                  type="button"
                  className="dm-lobby__btn dm-lobby__btn--primary dm-lobby__btn--continue"
                  onClick={onContinue}
                >
                  <span className="dm-lobby__btn-label">이어하기</span>
                  <small className="dm-lobby__btn-meta">
                    STAGE {savedRun.ante} · {savedRun.roundLabel} · {savedRun.score.toLocaleString()} / {savedRun.target.toLocaleString()}
                  </small>
                </button>
                <button
                  type="button"
                  className="dm-lobby__btn dm-lobby__btn--new-inline"
                  onClick={() => onStart("standard")}
                >
                  <span className="dm-lobby__btn-label">새 게임</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                className="dm-lobby__btn dm-lobby__btn--primary"
                onClick={() => onStart("standard")}
              >
                <span className="dm-lobby__btn-label">새 게임</span>
                <small className="dm-lobby__btn-meta">5 STAGE · 기본 런</small>
              </button>
            )}
          </div>

          <div className="dm-lobby__secondary">
            <button
              type="button"
              className="dm-lobby__btn dm-lobby__btn--secondary"
              onClick={() => onStart("endless")}
            >
              무한 모드
            </button>
            <button
              type="button"
              className="dm-lobby__btn dm-lobby__btn--secondary"
              onClick={onOpenSettings}
            >
              설정
            </button>
          </div>

          <div className="dm-lobby__utility">
            <button
              type="button"
              className="dm-lobby__btn dm-lobby__btn--small"
              onClick={onOpenGuide}
            >
              족보
            </button>
            <button
              type="button"
              className="dm-lobby__btn dm-lobby__btn--small"
              onClick={onOpenLeaderboard}
            >
              랭킹
            </button>
            <button
              type="button"
              className="dm-lobby__btn dm-lobby__btn--small"
              onClick={onOpenGuestbook}
            >
              평가
            </button>
          </div>
        </nav>
      </div>
    </main>
  );
}
