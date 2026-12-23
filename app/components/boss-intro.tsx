"use client";

import { useEffect } from "react";
import { bossDebuffForRun } from "../../lib/game/constants";
import type { RunState } from "../../lib/game/types";
import { BossPortrait } from "./route-art";

const INTRO_MS = 2_300;

/** Name card that slams in when a boss round starts. Any tap or key dismisses it. */
export function BossIntro({ run, onDone }: { readonly run: RunState; readonly onDone: () => void }) {
  const boss = bossDebuffForRun(run.ante, "boss", run.seed);

  useEffect(() => {
    const timer = window.setTimeout(onDone, INTRO_MS);
    // Captured first, so the key that closes the card never also plays one.
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (!event.repeat) onDone();
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("keydown", onKey, true);
    };
  }, [onDone]);

  if (!boss) return null;
  return (
    <button type="button" className="dm-boss-intro" onClick={onDone} aria-label={`보스 ${boss.bossName}. ${boss.description} 눌러서 시작`}>
      <span className="dm-boss-intro__band" aria-hidden="true" />
      <BossPortrait bossId={boss.bossId} className="dm-boss-intro__portrait" />
      <span className="dm-boss-intro__copy">
        <small>STAGE {run.ante} BOSS</small>
        <strong>{boss.bossName}</strong>
        <b>{boss.title}</b>
        <span>{boss.description}</span>
      </span>
    </button>
  );
}
