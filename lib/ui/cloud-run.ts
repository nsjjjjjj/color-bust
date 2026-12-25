import type { RunState } from "../game/types";
import { playerHeader } from "./account";
import type { CloudRun, GameMode, GetRunResponse, UpsertRunResponse } from "../server/contracts";

export type SavedRun = { run: RunState; revision: number; updatedAt: string };

/** The account holds another unfinished run, and only the player can say which one stays. */
export class CloudConflict extends Error {
  constructor(readonly local: RunState, readonly remote: SavedRun) {
    super("다른 기기에서 진행하던 런이 있습니다.");
  }
}

const SIGNED_OUT = "로그인이 풀렸습니다. 다시 로그인해 주세요.";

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

/** Names one exact state of a run. */
export function stateKey(run: RunState): string {
  return `${run.runId}:${run.actionLog.length}`;
}

/**
 * Picks between the run on this device and the newest one in the account right
 * after sign-in. `sharedKey` is the last state this device saved to that account:
 * a device still standing there has nothing to lose, so the account wins.
 */
export function reconcile(local: RunState | null, remote: SavedRun | null, sharedKey: string | null): Reconciled {
  if (!remote || isOver(remote.run)) return "keep-local";
  if (!local) return "take-remote";
  if (continues(local, remote.run)) return "keep-local";
  // The run just ended here, so its result screen stays; the other run waits in the account.
  if (isOver(local)) return "keep-local";
  if (continues(remote.run, local) || sharedKey === stateKey(local)) return "take-remote";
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
  /** Unfinished runs in the account that this device did not play. */
  private readonly foreign: Record<GameMode, SavedRun | null> = { standard: null, endless: null };
  private queue: Promise<unknown> = Promise.resolve();
  private saved = "";

  constructor(
    private readonly playerId: string,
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
    const response = await this.fetcher(`/api/runs/${mode}`, {
      credentials: "same-origin",
      headers: playerHeader(this.playerId),
    });
    if (response.status === 401) throw new SignedOut(SIGNED_OUT);
    if (!response.ok) throw new Error("클라우드에서 진행을 불러오지 못했습니다.");
    const { run } = (await response.json()) as GetRunResponse;
    this.revisions[mode] = run?.revision ?? 0;
    const found = run && this.isRun(run.snapshot)
      ? { run: run.snapshot, revision: run.revision, updatedAt: run.updatedAt }
      : null;
    this.foreign[mode] = found && !isOver(found.run) ? found : null;
    return found;
  }

  /** Goes on with a run taken from the account. */
  adopt(run: RunState): void {
    this.foreign[run.mode] = null;
    this.saved = stateKey(run);
  }

  /** Keeps a state out of the account. */
  skip(run: RunState): void {
    this.saved = stateKey(run);
  }

  /** `replacing` is the run id the player agreed to give up; no other unfinished run is overwritten. */
  save(run: RunState, replacing?: string): Promise<void> {
    const task = this.queue.then(() => this.send(run, replacing));
    this.queue = task.catch(() => undefined);
    return task;
  }

  private async send(run: RunState, replacing?: string): Promise<void> {
    if (stateKey(run) === this.saved) return;
    this.guard(run, replacing);
    let response = await this.put(run);
    if (response.status === 409) {
      await this.load(run.mode);
      this.guard(run, replacing);
      response = await this.put(run);
    }
    if (response.status === 401) throw new SignedOut(SIGNED_OUT);
    if (!response.ok) throw new Error("클라우드 저장에 실패했습니다.");
    this.revisions[run.mode] = ((await response.json()) as UpsertRunResponse).revision;
    this.foreign[run.mode] = null;
    this.saved = stateKey(run);
  }

  /** Stays closed until the player chose, so saves already waiting cannot slip through. */
  private guard(run: RunState, replacing?: string): void {
    const other = this.foreign[run.mode];
    if (other && other.run.runId !== replacing && !continues(run, other.run)) throw new CloudConflict(run, other);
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
      headers: { "Content-Type": "application/json", ...playerHeader(this.playerId) },
      body,
      // Lets the last save finish while the page closes; browsers cap such bodies at 64 KB.
      keepalive: body.length < 30_000,
    });
  }
}
