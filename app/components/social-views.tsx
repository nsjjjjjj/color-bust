"use client";

import { useEffect, useState } from "react";
import type {
  GameMode,
  LeaderboardEntry,
  ListLeaderboardResponse,
} from "../../lib/server/contracts";

type Loaded<T> = { readonly state: "loading" | "failed" } | { readonly state: "ready"; readonly data: T };

async function load<T>(path: string): Promise<Loaded<T>> {
  try {
    const response = await fetch(path, { credentials: "same-origin" });
    if (response.ok) return { state: "ready", data: (await response.json()) as T };
  } catch {
    // Offline, or an answer that is not JSON: the same to the player.
  }
  return { state: "failed" };
}

const FAILED = "서버에 연결하지 못했습니다. 인터넷 연결을 확인해 주세요.";

export function LeaderboardView({ initialMode }: { initialMode: GameMode }) {
  const [mode, setMode] = useState<GameMode>(initialMode);
  const [lists, setLists] = useState<Partial<Record<GameMode, Loaded<ListLeaderboardResponse>>>>({});
  const list = lists[mode] ?? { state: "loading" };
  const entries: LeaderboardEntry[] = list.state === "ready" ? list.data.entries : [];

  useEffect(() => {
    let cancelled = false;
    load<ListLeaderboardResponse>(`/api/leaderboard?mode=${mode}`).then((result) => {
      if (!cancelled) setLists((current) => ({ ...current, [mode]: result }));
    });
    return () => { cancelled = true; };
  }, [mode]);

  return (
    <section className="content-view leaderboard-view">
      <div className="view-heading">
        <div>
          <span className="kicker">전체 기록</span>
          <h1>{mode === "endless" ? "무한 모드 랭킹" : "5 STAGE 랭킹"}</h1>
          <p>같은 규칙으로 플레이하고 서버가 확인한 기록만 올라갑니다.</p>
        </div>
        <div className="segmented">
          <button type="button" className={mode === "endless" ? "active" : ""} onClick={() => setMode("endless")}>무한</button>
          <button type="button" className={mode === "standard" ? "active" : ""} onClick={() => setMode("standard")}>5 스테이지</button>
        </div>
      </div>
      <div className="leaderboard-table" role="table" aria-label="랭킹">
        <div className="leaderboard-row table-head" role="row"><span>순위</span><span>플레이어</span><span>도달</span><span>출력</span></div>
        {entries.map((entry) => (
          <div className={`leaderboard-row rank-${entry.rank}${entry.mine ? " is-mine" : ""}`} role="row" key={entry.rank}>
            <span className="rank-number">{String(entry.rank).padStart(2, "0")}</span>
            <span><i className="player-avatar">{entry.displayName.slice(0, 1)}</i><b>{entry.displayName}</b>{entry.mine && <small>나</small>}</span>
            <span>STAGE {entry.ante}</span>
            <strong>{entry.score.toLocaleString()}</strong>
          </div>
        ))}
        {entries.length === 0 && (
          <p className="social-empty" role="status">
            {list.state === "loading" ? "불러오는 중…" : list.state === "failed" ? FAILED : "아직 기록이 없습니다. 첫 번째로 이름을 올려 보세요!"}
          </p>
        )}
      </div>
      <div className="rank-rule"><b>기록 올리는 법</b><p>런이 끝난 화면에서 로그인하고 기록을 올리면, 서버가 그 판을 처음부터 다시 계산해 맞을 때만 등록합니다.</p></div>
    </section>
  );
}
