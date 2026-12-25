import { BOSSES_TO_WIN } from "../game/bosses";
import { DECK_IDS, deckOf } from "../game/decks";
import type { DeckId, RunState } from "../game/types";

/** What the player has opened, kept on the device beside the settings. */
export interface Progress {
  readonly cleared: readonly DeckId[];
  readonly lastDeck: DeckId;
  /** Set once a guided run gets past stage 1. */
  readonly guideDone: boolean;
  /** That run, so it cannot switch the guide off again after a replay is asked for. */
  readonly taughtBy?: string;
  /** The run behind the latest first win, whose result screen announces the new deck. */
  readonly unlockedBy?: string;
}

export const NEW_PROGRESS: Progress = { cleared: [], lastDeck: "core", guideDone: false };

/** Reads a stored value of any age or shape. */
export function readProgress(stored: unknown): Progress {
  const { cleared, lastDeck, guideDone, taughtBy, unlockedBy } = (stored ?? {}) as Partial<Record<keyof Progress, unknown>>;
  return {
    cleared: Array.isArray(cleared) ? DECK_IDS.filter((id) => cleared.includes(id)) : [],
    lastDeck: DECK_IDS.includes(lastDeck as DeckId) ? (lastDeck as DeckId) : "core",
    guideDone: guideDone === true,
    ...(typeof taughtBy === "string" ? { taughtBy } : {}),
    ...(typeof unlockedBy === "string" ? { unlockedBy } : {}),
  };
}

/** A deck counts as cleared once five bosses fell, in either mode. */
export function hasClearedDeck(run: Pick<RunState, "phase" | "ante">): boolean {
  return run.phase === "won" || run.ante > BOSSES_TO_WIN;
}

/** Progress after this state of a run; the same object when nothing changed. */
export function progressAfter(progress: Progress, run: RunState): Progress {
  const id = deckOf(run).id;
  const wins = hasClearedDeck(run) && !progress.cleared.includes(id);
  const learned = Boolean(run.guided) && run.ante > 1 && run.runId !== progress.taughtBy;
  if (!wins && !learned) return progress;
  return {
    ...progress,
    ...(wins ? { cleared: DECK_IDS.filter((deck) => deck === id || progress.cleared.includes(deck)), unlockedBy: run.runId } : {}),
    ...(learned ? { guideDone: true, taughtBy: run.runId } : {}),
  };
}

/** Unlocks from this device and from the account together; nothing opened is ever lost. */
export function mergeProgress(local: Progress, remote: Progress): Progress {
  const cleared = DECK_IDS.filter((id) => local.cleared.includes(id) || remote.cleared.includes(id));
  if (cleared.length === local.cleared.length && (local.guideDone || !remote.guideDone)) return local;
  return {
    ...local,
    cleared,
    lastDeck: local.lastDeck === NEW_PROGRESS.lastDeck ? remote.lastDeck : local.lastDeck,
    guideDone: local.guideDone || remote.guideDone,
  };
}
