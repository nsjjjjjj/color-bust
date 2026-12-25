import type { RunState } from "../game/types";
import type { CloudRun, GameMode, GetRunResponse, UpsertRunResponse } from "../server/contracts";

export type SavedRun = { run: RunState; revision: number; updatedAt: string };

/** The account holds another unfinished run, and only the player can say which one stays. */
export class CloudConflict extends Error {
  constructor(readonly local: RunState, readonly remote: SavedRun) {
    super("다른 기기에서 진행하던 런이 있습니다.");
  }
}

/** The session ran out or was closed elsewhere. */
export class SignedOut extends Error {}

export function isOver(run: Pick<RunState, "phase">): boolean {
  return run.phase === "won" || run.phase === "lost";
}

/** True when `later` is the same run, played on from exactly where `earlier` stands. */
export function continues(later: RunState, earlier: RunState): boolean {
  return later.runId === earlier.runId
    && later.actionLog.length >= earlier.actionLog.length
    && earlier.actionLog.every((action, index) => JSON.stringify(action) === JSON.stringify(later.actionLog[index]));
}

export type Reconciled = "keep-local" | "take-remote" | "ask";

/**
 * Picks between the run on this device and the one in the account right after
 * sign-in. `sharedRunId` is the last run this device saved to that account: if
 * the local run is that one and the account moved on, the local copy is stale.
 */
export function reconcile(
  local: RunState | null,
  remote: SavedRun | null,
  sharedRunId: string | null,
  localUpdatedAt: number,
): Reconciled {
  if (!remote || isOver(remote.run)) return "keep-local";
  if (!local) return "take-remote";
  if (continues(local, remote.run)) return "keep-local";
  // The run just ended here, so its result screen stays; the other run waits in the account.
  if (isOver(local)) return "keep-local";
  if (continues(remote.run, local)) return "take-remote";
  if (sharedRunId === local.runId && Date.parse(remote.updatedAt) > localUpdatedAt) return "take-remote";
  return "ask";
}

const MODES: readonly GameMode[] = ["standard", "endless"];

function statusOf(run: RunState): CloudRun["status"] {
  return run.phase === "won" || run.phase === "lost" ? run.phase : "active";
}

/**
 * Saves runs of one signed-in player. Saves go out one after another, so a slow
 * request can never be mistaken for a change made on another device.
 */
export class CloudRuns {
  private readonly revisions: Record<GameMode, number> = { standard: 0, endless: 0 };
  private queue: Promise<unknown> = Promise.resolve();
  private saved = "";

  constructor(
    private readonly isRun: (value: unknown) => value is RunState,
    private readonly fetcher: typeof fetch = (...input) => fetch(...input),
  ) {}

  /** Newest unfinished run in the account, or null. */
  async latest(): Promise<SavedRun | null> {
    const runs = await Promise.all(MODES.map((mode) => this.load(mode)));
    return runs
      .filter((entry) => entry !== null && !isOver(entry.run))
      .sort((a, b) => Date.parse(b!.updatedAt) - Date.parse(a!.updatedAt))[0] ?? null;
  }

  private async load(mode: GameMode): Promise<SavedRun | null> {
    const response = await this.fetcher(`/api/runs/${mode}`, { credentials: "same-origin" });
    if (!response.ok) throw new Error("클라우드에서 진행을 불러오지 못했습니다.");
    const { run } = (await response.json()) as GetRunResponse;
    this.revisions[mode] = run?.revision ?? 0;
    if (!run || !this.isRun(run.snapshot)) return null;
    return { run: run.snapshot, revision: run.revision, updatedAt: run.updatedAt };
  }

  /** Marks a state as already in the account, or as one that must not go there. */
  settle(run: RunState): void {
    this.saved = keyOf(run);
  }

  /** Forgets the saved revisions, so the next save asks before it replaces an unfinished run. */
  distrust(): void {
    this.revisions.standard = 0;
    this.revisions.endless = 0;
  }

  /** `overwrite` is the player's answer to a conflict. */
  save(run: RunState, overwrite = false): Promise<void> {
    const task = this.queue.then(() => this.send(run, overwrite));
    this.queue = task.catch(() => undefined);
    return task;
  }

  private async send(run: RunState, overwrite: boolean): Promise<void> {
    if (keyOf(run) === this.saved) return;
    let response = await this.put(run);
    if (response.status === 409) {
      const remote = await this.load(run.mode);
      if (!overwrite && remote && !isOver(remote.run) && !continues(run, remote.run)) {
        throw new CloudConflict(run, remote);
      }
      response = await this.put(run);
    }
    if (response.status === 401) throw new SignedOut("로그인이 만료되었습니다. 다시 로그인해 주세요.");
    if (!response.ok) throw new Error("클라우드 저장에 실패했습니다.");
    this.revisions[run.mode] = ((await response.json()) as UpsertRunResponse).revision;
    this.saved = keyOf(run);
  }

  private put(run: RunState): Promise<Response> {
    const body = JSON.stringify({
      expectedRevision: this.revisions[run.mode],
      operationId: crypto.randomUUID(),
      snapshot: run,
      score: run.stats.totalScore,
      ante: run.ante,
      status: statusOf(run),
      rulesetVersion: run.rules ?? run.version,
    });
    return this.fetcher(`/api/runs/${run.mode}`, {
      method: "PUT",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body,
      // Lets the last save finish while the page closes; browsers cap such bodies at 64 KB.
      keepalive: body.length < 30_000,
    });
  }
}

function keyOf(run: RunState): string {
  return `${run.runId}:${run.actionLog.length}`;
}
