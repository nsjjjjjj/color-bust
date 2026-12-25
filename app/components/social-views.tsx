"use client";

import { useEffect, useState } from "react";
import type {
  ApiErrorResponse,
  CreateGuestbookResponse,
  GameMode,
  LeaderboardEntry,
  ListGuestbookResponse,
  ListLeaderboardResponse,
} from "../../lib/server/contracts";
import { enqueueSync } from "../../lib/offline";
import { playerHeader } from "../../lib/ui/account";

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

export function GuestbookView({ playerId, onSignIn }: { playerId: string | null; onSignIn: () => void }) {
  const [list, setList] = useState<Loaded<ListGuestbookResponse>>({ state: "loading" });
  const [message, setMessage] = useState("");
  const [rating, setRating] = useState(5);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const reviews = list.state === "ready" ? list.data : null;

  useEffect(() => {
    let cancelled = false;
    load<ListGuestbookResponse>("/api/guestbook").then((result) => {
      if (!cancelled) setList(result);
    });
    return () => { cancelled = true; };
  }, []);

  async function submit() {
    const body = { message: message.trim(), rating };
    if (!playerId || body.message.length < 2) return;
    const operationId = crypto.randomUUID();
    setBusy(true);
    try {
      const response = await fetch("/api/guestbook", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", "Idempotency-Key": operationId, ...playerHeader(playerId) },
        body: JSON.stringify(body),
      });
      const answer = (await response.json()) as CreateGuestbookResponse | ApiErrorResponse;
      if ("error" in answer) {
        setNotice(response.status < 500 ? answer.error.message : "평가를 등록하지 못했습니다. 잠시 뒤 다시 시도하세요.");
        return;
      }
      setMessage("");
      setNotice("평가가 등록되었습니다. 고마워요!");
      setList(await load<ListGuestbookResponse>("/api/guestbook"));
    } catch {
      await enqueueSync({ url: "/api/guestbook", method: "POST", body, operationId, playerId });
      setMessage("");
      setNotice("연결이 끊겨 기기에 보관했습니다. 연결되면 자동으로 보냅니다.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="content-view guestbook-view">
      <div className="view-heading"><div><span className="kicker">런 평가</span><h1>플레이 평가소</h1><p>한 판을 마친 플레이어들의 평가입니다.</p></div><div className="rating-summary"><strong>{reviews?.average ? reviews.average.toFixed(1) : "–"}</strong><span>★★★★★</span><small>{reviews?.total ?? 0}개의 평가</small></div></div>
      <div className="guestbook-layout">
        <form className="guestbook-form" onSubmit={(event) => { event.preventDefault(); submit(); }}>
          <span className="kicker">평가 남기기</span><h2>어땠나요?</h2>
          <div className="star-input" aria-label="별점 선택">{[1,2,3,4,5].map((value) => <button type="button" key={value} aria-label={`${value}점`} className={value <= rating ? "active" : ""} onClick={() => setRating(value)}>★</button>)}</div>
          <textarea value={message} maxLength={300} onChange={(event) => setMessage(event.target.value)} placeholder="재미있었던 빌드, 불편했던 점, 다음에 보고 싶은 카드를 알려주세요." />
          {notice && <p className="form-note">{notice}</p>}
          {playerId
            ? <button className="primary-button full" disabled={busy || message.trim().length < 2}>평가 남기기</button>
            : <button type="button" className="primary-button full" onClick={onSignIn}>로그인하고 평가 남기기</button>}
        </form>
        <div className="guestbook-list">
          {!reviews?.entries.length && (
            <p className="social-empty" role="status">{list.state === "loading" ? "불러오는 중…" : list.state === "failed" ? FAILED : "아직 평가가 없습니다. 첫 평가를 남겨 주세요!"}</p>
          )}
          {reviews?.entries.map((entry) => <article key={entry.id} className="guest-entry"><header><i>{entry.authorName.slice(0,1)}</i><div><b>{entry.authorName}</b><span>{"★".repeat(entry.rating)}{"☆".repeat(5-entry.rating)}</span></div><time>{new Date(entry.createdAt).toLocaleDateString("ko-KR")}</time></header><p>{entry.message}</p></article>)}
        </div>
      </div>
    </section>
  );
}
