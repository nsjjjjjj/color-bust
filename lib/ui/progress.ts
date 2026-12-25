import { BOSSES_TO_WIN } from "../game/bosses";
import { DECK_IDS, MAX_HEAT, deckOf } from "../game/decks";
import type { DeckId, RunState } from "../game/types";
import { collect, readCollection } from "./collection";

type HeatByDeck = Readonly<Partial<Record<DeckId, number>>>;

/** What the player has opened, kept on the device beside the settings. */
export interface Progress {
  readonly cleared: readonly DeckId[];
  /** Hottest level beaten with a cleared deck; missing means only the plain deck. */
  readonly heat: HeatByDeck;
  /** Everything ever held, for the collection screen. */
  readonly collected: readonly string[];
  readonly lastDeck: DeckId;
  /** Set once a guided run gets past stage 1. */
  readonly guideDone: boolean;
  /** That run, so it cannot switch the guide off again after a replay is asked for. */
  readonly taughtBy?: string;
  /** The run behind the latest unlock, whose result screen announces what opened. */
  readonly unlockedBy?: string;
}

export const NEW_PROGRESS: Progress = { cleared: [], heat: {}, collected: [], lastDeck: "core", guideDone: false };

/** The hottest level the player may start this deck at. */
export function openHeat({ cleared, heat }: Pick<Progress, "cleared" | "heat">, id: DeckId): number {
  return cleared.includes(id) ? Math.min(MAX_HEAT, (heat[id] ?? 0) + 1) : 0;
}

const heatOf = (levelOf: (id: DeckId) => unknown): HeatByDeck => Object.fromEntries(DECK_IDS.flatMap((id) => {
  const level = Number(levelOf(id));
  return Number.isInteger(level) && level > 0 ? [[id, Math.min(MAX_HEAT, level)]] : [];
}));

/** Reads a stored value of any age or shape. */
export function readProgress(stored: unknown): Progress {
  const { cleared, heat, collected, lastDeck, guideDone, taughtBy, unlockedBy } = (stored ?? {}) as Partial<Record<keyof Progress, unknown>>;
  return {
    cleared: Array.isArray(cleared) ? DECK_IDS.filter((id) => cleared.includes(id)) : [],
    heat: heatOf((id) => (heat as HeatByDeck | null | undefined)?.[id]),
    collected: readCollection(collected),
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
  const { id } = deckOf(run);
  const { heat = 0 } = run;
  const wins = hasClearedDeck(run) && (!progress.cleared.includes(id) || heat > (progress.heat[id] ?? 0));
  const learned = Boolean(run.guided) && run.ante > 1 && run.runId !== progress.taughtBy;
  const collected = collect(progress.collected, run);
  if (!wins && !learned && collected === progress.collected) return progress;
  return {
    ...progress,
    collected,
    ...(wins ? {
      cleared: DECK_IDS.filter((deck) => deck === id || progress.cleared.includes(deck)),
      heat: heat ? { ...progress.heat, [id]: heat } : progress.heat,
      unlockedBy: run.runId,
    } : {}),
    ...(learned ? { guideDone: true, taughtBy: run.runId } : {}),
  };
}

/** Unlocks from this device and from the account together; nothing opened is ever lost. */
export function mergeProgress(local: Progress, remote: Progress): Progress {
  const cleared = DECK_IDS.filter((id) => local.cleared.includes(id) || remote.cleared.includes(id));
  const heat = heatOf((id) => Math.max(local.heat[id] ?? 0, remote.heat[id] ?? 0));
  const collected = readCollection([...local.collected, ...remote.collected]);
  if (
    cleared.length === local.cleared.length
    && collected.length === local.collected.length
    && DECK_IDS.every((id) => heat[id] === local.heat[id])
    && (local.guideDone || !remote.guideDone)
  ) return local;
  return {
    ...local,
    cleared,
    heat,
    collected,
    lastDeck: local.lastDeck === NEW_PROGRESS.lastDeck ? remote.lastDeck : local.lastDeck,
    guideDone: local.guideDone || remote.guideDone,
  };
}
