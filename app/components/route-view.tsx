"use client";

import type { RunState } from "../../lib/game/types";

export interface RouteViewProps {
  readonly run: RunState;
  readonly notice?: string;
  readonly onStart: () => void;
  readonly onSkip: () => void;
  readonly onOpenDeck: () => void;
  readonly onOpenGuide: () => void;
  readonly onOpenSettings: () => void;
  readonly onOpenLobby: () => void;
}

export function RouteView({ run, onStart, onSkip }: RouteViewProps) {
  return (
    <main className="dm-route">
      <button type="button" onClick={onStart}>도전</button>
      {run.round !== "boss" && <button type="button" onClick={onSkip}>건너뛰기</button>}
    </main>
  );
}
