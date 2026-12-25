"use client";

import { BOSS_IDS } from "../../lib/game/bosses";
import { ColorCard, type DisplayNumberCard } from "./color-card";
import { BossPortrait } from "./route-art";

const LOBBY_LOGO_CARDS: readonly DisplayNumberCard[] = [
  { id: "lobby-red-7", color: "red", value: 7 },
  { id: "lobby-yellow-2", color: "yellow", value: 2 },
  { id: "lobby-green-0", color: "green", value: 0 },
  { id: "lobby-blue-9", color: "blue", value: 9 },
];

const GLYPHS: Readonly<Record<string, readonly string[]>> = {
  M: [
    "##....##",
    "###..###",
    "########",
    "##.##.##",
    "##....##",
    "##....##",
    "##....##",
  ],
  E: [
    "######",
    "##....",
    "#####.",
    "#####.",
    "##....",
    "##....",
    "######",
  ],
  L: [
    "##....",
    "##....",
    "##....",
    "##....",
    "##....",
    "##....",
    "######",
  ],
  T: [
    "######",
    "######",
    "..##..",
    "..##..",
    "..##..",
    "..##..",
    "..##..",
  ],
  D: [
    "#####..",
    "######.",
    "##...##",
    "##...##",
    "##...##",
    "######.",
    "#####..",
  ],
  O: [
    ".#####.",
    "#######",
    "##...##",
    "##...##",
    "##...##",
    "#######",
    ".#####.",
  ],
  W: [
    "##....##",
    "##....##",
    "##....##",
    "##.##.##",
    "########",
    "###..###",
    "##....##",
  ],
  N: [
    "##...##",
    "###..##",
    "####.##",
    "##.####",
    "##..###",
    "##...##",
    "##...##",
  ],
};

const ROW_HEAT_COLORS = [
  "#fff5c2",
  "#ffd36b",
  "#ffa238",
  "#ff6a1f",
  "#dc4b15",
  "#a83211",
  "#732411",
] as const;

interface WordmarkRect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly fill: string;
}

function buildWordmarkRects(): { width: number; height: number; rects: readonly WordmarkRect[] } {
  const W = 40;
  const H = 24;
  const fillMap = new Map<string, string>();
  const setPx = (x: number, y: number, color: string) => {
    fillMap.set(`${x},${y}`, color);
  };

  const stampWord = (word: string, startX: number, startY: number) => {
    let cursorX = startX;
    for (const ch of word) {
      const glyph = GLYPHS[ch];
      if (!glyph) continue;
      for (let gy = 0; gy < glyph.length; gy += 1) {
        const row = glyph[gy];
        const color = ROW_HEAT_COLORS[gy] ?? "#ff6a1f";
        for (let gx = 0; gx < row.length; gx += 1) {
          if (row[gx] === "#") {
            setPx(cursorX + gx, startY + gy, color);
          }
        }
      }
      cursorX += glyph[0].length + 1;
    }
  };

  // MELT width = 29 -> startX = 5
  stampWord("MELT", 5, 2);
  // DOWN width = 32 -> startX = 4
  stampWord("DOWN", 4, 12);

  // Molten drips hanging off MELT and DOWN
  const drips: ReadonlyArray<readonly [number, number, string]> = [
    [6, 9, "#dc4b15"],
    [6, 10, "#ff6a1f"],
    [22, 9, "#ff6a1f"],
    [22, 10, "#ffd36b"],
    [30, 9, "#ff6a1f"],
    [30, 10, "#ffd36b"],
    [5, 19, "#c74a18"],
    [5, 20, "#ff6a1f"],
    [5, 21, "#ffd36b"],
    [15, 19, "#ff6a1f"],
    [15, 20, "#ffd36b"],
    [21, 19, "#c74a18"],
    [21, 20, "#ff6a1f"],
    [21, 21, "#ff6a1f"],
    [21, 22, "#ffd36b"],
    [34, 19, "#ff6a1f"],
    [34, 20, "#ffd36b"],
    [15, 22, "#ffd36b"],
    [34, 22, "#ff6a1f"],
  ];

  for (const [dx, dy, color] of drips) {
    setPx(dx, dy, color);
  }

  const shadowSet = new Set<string>();
  const outlineSet = new Set<string>();

  for (const key of fillMap.keys()) {
    const [xs, ys] = key.split(",");
    const x = Number(xs);
    const y = Number(ys);
    shadowSet.add(`${x + 1},${y + 2}`);
    shadowSet.add(`${x + 2},${y + 2}`);
    for (let oy = -1; oy <= 1; oy += 1) {
      for (let ox = -1; ox <= 1; ox += 1) {
        if (ox === 0 && oy === 0) continue;
        outlineSet.add(`${x + ox},${y + oy}`);
      }
    }
  }

  const rects: WordmarkRect[] = [];
  const emitRuns = (getColor: (x: number, y: number) => string | undefined) => {
    for (let y = 0; y < H; y += 1) {
      let x = 0;
      while (x < W) {
        const fill = getColor(x, y);
        if (!fill) {
          x += 1;
          continue;
        }
        let end = x + 1;
        while (end < W && getColor(end, y) === fill) end += 1;
        rects.push({ x, y, w: end - x, h: 1, fill });
        x = end;
      }
    }
  };

  emitRuns((x, y) => (shadowSet.has(`${x},${y}`) && !fillMap.has(`${x},${y}`) ? "#050608" : undefined));
  emitRuns((x, y) => (outlineSet.has(`${x},${y}`) && !fillMap.has(`${x},${y}`) ? "#0b0d10" : undefined));
  emitRuns((x, y) => fillMap.get(`${x},${y}`));

  return { width: W, height: H, rects };
}

const WORDMARK_DATA = buildWordmarkRects();

function MeltdownWordmark() {
  return (
    <svg
      className="dm-lobby__wordmark"
      viewBox={`0 0 ${WORDMARK_DATA.width} ${WORDMARK_DATA.height}`}
      shapeRendering="crispEdges"
      aria-hidden="true"
    >
      {WORDMARK_DATA.rects.map((r, i) => (
        <rect key={i} x={r.x} y={r.y} width={r.w} height={r.h} fill={r.fill} />
      ))}
    </svg>
  );
}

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
  showFullscreen?: boolean;
  fullscreenActive?: boolean;
  onToggleFullscreen?: () => void;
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
  showFullscreen = false,
  fullscreenActive = false,
  onToggleFullscreen,
  onContinue,
  onStart,
  onOpenGuide,
  onOpenSettings,
  onOpenLeaderboard,
  onOpenGuestbook,
}: LobbyProps) {
  return (
    <main className="lobby-view dm-lobby">
      <div className="dm-lobby__topbar">
        {showFullscreen && onToggleFullscreen && (
          <button
            type="button"
            className="dm-lobby__fullscreen"
            onClick={onToggleFullscreen}
          >
            {fullscreenActive ? "전체화면 끄기" : "전체화면"}
          </button>
        )}
        <p className="dm-lobby__status" role="status">
          <span className={signedIn ? "is-on" : "is-off"} aria-hidden="true" />
          {signedIn ? "클라우드 저장 연결됨" : "게스트 · 기기 저장"}
        </p>
      </div>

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
                <img src="/art/backs/core.png" alt="" className="dm-lobby__card-back-img" />
              </span>
              <span className="dm-lobby__fan-card is-slot-4">
                <ColorCard card={LOBBY_LOGO_CARDS[2]} displayOnly revealScoreDetails={false} />
              </span>
              <span className="dm-lobby__fan-card is-slot-5">
                <ColorCard card={LOBBY_LOGO_CARDS[3]} displayOnly revealScoreDetails={false} />
              </span>
            </div>

            <h1 id="dm-lobby-title" className="dm-lobby__title">
              <span className="sr-only">MELTDOWN</span>
              <MeltdownWordmark />
            </h1>
          </div>

          <p className="dm-lobby__tagline">카드를 터뜨려 다섯 보스를 쓰러뜨려라</p>

          <ul className="dm-lobby__bosses" aria-label="만날 수 있는 보스들">
            {BOSS_IDS.map((bossId) => (
              <li key={bossId} className="dm-lobby__boss">
                <span className="dm-lobby__boss-frame">
                  <BossPortrait bossId={bossId} className="dm-lobby__boss-sprite" />
                </span>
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
                <small className="dm-lobby__btn-meta">덱 선택</small>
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
              패턴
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
