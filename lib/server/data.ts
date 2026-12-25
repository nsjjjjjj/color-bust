import { RULESET_VERSION } from "../game/constants";
import { RunReplayError, verifyFinishedRun, type VerifiedResult } from "../game/replay";
import { mergeProgress, readProgress as parseProgress } from "../ui/progress";
import { ApiProblem } from "./api";
import type {
  CloudRun,
  GameMode,
  GuestbookEntry,
  JsonRecord,
  JsonValue,
  LeaderboardEntry,
  ListGuestbookResponse,
  SubmitLeaderboardResponse,
  UpsertRunRequest,
} from "./contracts";
import { sql } from "./db";

export async function readProgress(playerId: string): Promise<JsonValue> {
  const [row] = await sql()<{ progress: JsonValue }[]>`select progress from game.players where id = ${playerId}`;
  return row?.progress ?? null;
}

export async function isNicknameFree(key: string): Promise<boolean> {
  const rows = await sql()`select 1 from game.players where lower(nickname) = ${key}`;
  return rows.length === 0;
}

/** Two devices may each have opened something, so unlocks only ever add up. */
export async function writeProgress(playerId: string, value: JsonRecord): Promise<void> {
  const progress = parseProgress(value);
  await sql().begin(async (step) => {
    const [row] = await step<{ progress: JsonValue }[]>`
      select progress from game.players where id = ${playerId} for update`;
    const { cleared, heat, collected } = mergeProgress(progress, parseProgress(row?.progress));
    await step`
      update game.players set progress = ${JSON.stringify({ ...progress, cleared, heat, collected })}::text::json where id = ${playerId}`;
  });
}

type RunRow = Omit<CloudRun, "updatedAt"> & { updated_at: Date; operation_id: string };

async function findRun(playerId: string, mode: GameMode): Promise<RunRow | null> {
  const [row] = await sql()<RunRow[]>`
    select mode, revision, snapshot, status, updated_at, operation_id
    from game.runs where player_id = ${playerId} and mode = ${mode}`;
  return row ?? null;
}

export async function getRun(playerId: string, mode: GameMode): Promise<CloudRun | null> {
  const row = await findRun(playerId, mode);
  return row && {
    mode: row.mode,
    revision: row.revision,
    snapshot: row.snapshot,
    status: row.status,
    updatedAt: row.updated_at.toISOString(),
  };
}

/** Saves over exactly the revision the client last saw; anything else is a conflict. */
export async function saveRun(playerId: string, mode: GameMode, input: UpsertRunRequest): Promise<number> {
  const revision = input.expectedRevision + 1;
  // Sent as text: the driver's own JSON type is jsonb, which reorders keys.
  const snapshot = JSON.stringify(input.snapshot);
  const written = input.expectedRevision === 0
    ? await sql()`
        insert into game.runs
          (player_id, mode, revision, operation_id, snapshot, score, ante, status, ruleset_version)
        values (${playerId}, ${mode}, ${revision}, ${input.operationId}, ${snapshot}::text::json,
          ${input.score}, ${input.ante}, ${input.status}, ${input.rulesetVersion})
        on conflict do nothing`
    : await sql()`
        update game.runs set
          revision = ${revision}, operation_id = ${input.operationId}, snapshot = ${snapshot}::text::json,
          score = ${input.score}, ante = ${input.ante}, status = ${input.status},
          ruleset_version = ${input.rulesetVersion}, updated_at = now()
        where player_id = ${playerId} and mode = ${mode} and revision = ${input.expectedRevision}`;
  if (written.count === 1) return revision;

  const current = await findRun(playerId, mode);
  // The same save sent twice, because its first answer got lost on the way.
  if (current?.operation_id === input.operationId) return current.revision;
  throw new ApiProblem(409, "REVISION_CONFLICT", "다른 기기에서 진행이 바뀌었습니다.", {
    mode,
    currentRevision: current?.revision ?? 0,
  });
}

export async function listReviews(limit: number): Promise<ListGuestbookResponse> {
  const [entries, [summary]] = await Promise.all([
    sql()<ReviewRow[]>`
      select r.id, p.nickname, r.message, r.rating, r.created_at
      from game.reviews r join game.players p on p.id = r.player_id
      order by r.created_at desc, r.id limit ${limit}`,
    sql()<{ total: number; average: number | null }[]>`
      select count(*)::int as total, avg(rating)::float8 as average from game.reviews`,
  ]);
  return { entries: entries.map(toReview), total: summary.total, average: summary.average };
}

type ReviewRow = { id: string; nickname: string; message: string; rating: number; created_at: Date };

function toReview(row: ReviewRow): GuestbookEntry {
  return {
    id: row.id,
    authorName: row.nickname,
    message: row.message,
    rating: row.rating,
    createdAt: row.created_at.toISOString(),
  };
}

export async function createReview(
  playerId: string,
  operationId: string,
  message: string,
  rating: number,
): Promise<GuestbookEntry> {
  const [row] = await sql()<ReviewRow[]>`
    with saved as (
      insert into game.reviews (player_id, operation_id, message, rating)
      values (${playerId}, ${operationId}, ${message}, ${rating})
      on conflict (player_id, operation_id) do update set message = excluded.message, rating = excluded.rating
      returning *
    )
    select s.id, p.nickname, s.message, s.rating, s.created_at
    from saved s join game.players p on p.id = s.player_id`;
  return toReview(row);
}

/** Standard runs rank by score; endless runs by the stage reached, then score. */
function rankingOrder(mode: GameMode) {
  return mode === "standard"
    ? sql()`score desc, updated_at, player_id`
    : sql()`ante desc, score desc, updated_at, player_id`;
}

export async function listRankings(
  mode: GameMode,
  limit: number,
  viewerId: string | null,
): Promise<LeaderboardEntry[]> {
  const rows = await sql()<{ rank: number; nickname: string; score: number; ante: number; player_id: string }[]>`
    with ranked as (
      select player_id, score, ante, (row_number() over (order by ${rankingOrder(mode)}))::int as rank
      from game.rankings where mode = ${mode} and ruleset_version = ${RULESET_VERSION}
    )
    select r.rank, r.score, r.ante, r.player_id, p.nickname
    from ranked r join game.players p on p.id = r.player_id
    where r.rank <= ${limit} or r.player_id = ${viewerId}
    order by r.rank`;
  return rows.map((row) => ({
    rank: row.rank,
    displayName: row.nickname,
    mode,
    score: row.score,
    ante: row.ante,
    mine: row.player_id === viewerId,
  }));
}

export async function submitRanking(playerId: string, snapshot: JsonRecord): Promise<SubmitLeaderboardResponse> {
  const { mode, score, ante } = verify(snapshot);
  // A result under older rules is hidden, so any new one replaces it.
  const written = await sql()`
    insert into game.rankings as r (player_id, mode, ruleset_version, score, ante)
    values (${playerId}, ${mode}, ${RULESET_VERSION}, ${score}, ${ante})
    on conflict (player_id, mode) do update set
      ruleset_version = excluded.ruleset_version, score = excluded.score, ante = excluded.ante, updated_at = now()
    where r.ruleset_version <> excluded.ruleset_version
      or (excluded.mode = 'standard' and excluded.score > r.score)
      or (excluded.mode = 'endless' and (excluded.ante, excluded.score) > (r.ante, r.score))`;
  const own = (await listRankings(mode, 0, playerId))[0];
  return { mode, rank: own.rank, improved: written.count === 1 };
}

/** The client writes the whole snapshot, so only what a replay reaches counts. */
function verify(snapshot: JsonRecord): VerifiedResult {
  try {
    return verifyFinishedRun(snapshot);
  } catch (error) {
    if (!(error instanceof RunReplayError)) throw error;
    throw new ApiProblem(422, "RUN_UNVERIFIED", error.message);
  }
}
