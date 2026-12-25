import { cleanNickname, nicknameKey, nicknameProblem, passwordProblem } from "../account-rules";
import {
  ApiProblem,
  assertOnlyKeys,
  enumValue,
  invalid,
  json,
  parseLimit,
  readJsonObject,
  requiredInteger,
  requiredRecord,
  requiredString,
  routeError,
  strictSearchParams,
} from "./api";
import type {
  CreateGuestbookResponse,
  GetRunResponse,
  ListLeaderboardResponse,
  MeResponse,
  NicknameResponse,
  UpsertRunResponse,
} from "./contracts";
import {
  createReview,
  getRun,
  isNicknameFree,
  listRankings,
  listReviews,
  readProgress,
  saveRun,
  submitRanking,
  writeProgress,
} from "./data";
import { Session, type Player } from "./session";
import { callerAddress, forgetOldCounters, throttle } from "./throttle";

const MODES = ["standard", "endless"] as const;
const STATUSES = ["active", "won", "lost", "abandoned"] as const;
const OPERATION_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{7,127}$/;
const MINUTE = 60;
const HOUR = 60 * MINUTE;

type Route = (request: Request, session: Session) => Promise<Response>;

const ROUTES: Record<string, Route> = {
  "GET /api/me": async (_request, session) => me(await session.player()),

  "GET /api/nickname": async (request) => {
    const name = strictSearchParams(request, ["name"]).get("name") ?? "";
    const problem = nicknameProblem(name);
    if (problem) invalid(problem);
    await throttle(["nickname", callerAddress(request)], 120, 10 * MINUTE);
    return json<NicknameResponse>({ free: await isNicknameFree(nicknameKey(name)) });
  },

  // Vercel calls this once a day (vercel.json). The query also counts as use,
  // and Supabase pauses a free database after a week without any.
  "GET /api/upkeep": async () => {
    await forgetOldCounters();
    return json({ ok: true });
  },

  "POST /api/auth/signup": async (request, session) => {
    const { nickname, password } = await credentials(request);
    const problem = nicknameProblem(nickname) ?? passwordProblem(password);
    if (problem) invalid(problem);
    // Generous, because whole mobile networks share one address.
    await throttle(["signup", callerAddress(request)], 20, HOUR);
    return me(await session.signUp(nickname, password));
  },

  "POST /api/auth/login": async (request, session) => {
    const { nickname, password } = await credentials(request);
    const address = callerAddress(request);
    await throttle(["login", address], 60, 10 * MINUTE);
    await throttle(["login", address, nicknameKey(nickname)], 10, 10 * MINUTE);
    return me(await session.signIn(nickname, password));
  },

  "POST /api/auth/logout": async (_request, session) => {
    await session.signOut();
    return me(null);
  },

  "PUT /api/progress": async (request, session) => {
    const player = await session.require();
    const body = await readJsonObject(request);
    assertOnlyKeys(body, ["progress"]);
    const progress = requiredRecord(body.progress, "progress");
    if (JSON.stringify(progress).length > 4_000) invalid("progress is too large.");
    await writeProgress(player.id, progress);
    return json({ ok: true });
  },

  "GET /api/leaderboard": async (request, session) => {
    const params = strictSearchParams(request, ["mode", "limit"]);
    const mode = enumValue(params.get("mode") ?? "standard", "mode", MODES);
    const viewer = await session.player();
    const entries = await listRankings(mode, parseLimit(params.get("limit")), viewer?.id ?? null);
    return json<ListLeaderboardResponse>({ mode, entries });
  },

  "POST /api/leaderboard": async (request, session) => {
    const player = await session.require();
    await throttle(["rank", player.id], 30, HOUR);
    const body = await readJsonObject(request);
    assertOnlyKeys(body, ["snapshot"]);
    return json(await submitRanking(player.id, requiredRecord(body.snapshot, "snapshot")));
  },

  "GET /api/guestbook": async (request) => {
    const params = strictSearchParams(request, ["limit"]);
    return json(await listReviews(parseLimit(params.get("limit"))));
  },

  "POST /api/guestbook": async (request, session) => {
    const player = await session.require();
    await throttle(["review", player.id], 10, HOUR);
    const body = await readJsonObject(request);
    assertOnlyKeys(body, ["message", "rating"]);
    const operationId = requiredString(
      request.headers.get("idempotency-key") ?? crypto.randomUUID(),
      "Idempotency-Key",
      { max: 128, pattern: OPERATION_ID },
    );
    const entry = await createReview(
      player.id,
      operationId,
      requiredString(body.message, "message", { min: 2, max: 300 }),
      requiredInteger(body.rating, "rating", 1, 5),
    );
    return json<CreateGuestbookResponse>({ entry }, { status: 201 });
  },
};

for (const mode of MODES) {
  ROUTES[`GET /api/runs/${mode}`] = async (_request, session) => {
    const player = await session.require();
    return json<GetRunResponse>({ run: await getRun(player.id, mode) });
  };
  ROUTES[`PUT /api/runs/${mode}`] = async (request, session) => {
    const player = await session.require();
    const body = await readJsonObject(request);
    assertOnlyKeys(body, ["expectedRevision", "operationId", "snapshot", "score", "ante", "status", "rulesetVersion"]);
    const revision = await saveRun(player.id, mode, {
      expectedRevision: requiredInteger(body.expectedRevision, "expectedRevision", 0, 2_147_483_646),
      operationId: requiredString(body.operationId, "operationId", { max: 128, pattern: OPERATION_ID }),
      snapshot: requiredRecord(body.snapshot, "snapshot"),
      score: requiredInteger(body.score, "score", 0, Number.MAX_SAFE_INTEGER),
      ante: requiredInteger(body.ante, "ante", 1, 1_000_000),
      status: enumValue(body.status, "status", STATUSES),
      rulesetVersion: requiredInteger(body.rulesetVersion, "rulesetVersion", 1, 1_000_000),
    });
    return json<UpsertRunResponse>({ revision });
  };
}

async function me(player: Player | null): Promise<Response> {
  return json<MeResponse>({
    user: player && { id: player.id, displayName: player.nickname },
    progress: player ? await readProgress(player.id) : null,
  });
}

async function credentials(request: Request): Promise<{ nickname: string; password: string }> {
  const body = await readJsonObject(request);
  assertOnlyKeys(body, ["nickname", "password"]);
  if (typeof body.nickname !== "string" || typeof body.password !== "string" || body.password.length > 200) {
    invalid("닉네임과 비밀번호를 입력해 주세요.");
  }
  return { nickname: cleanNickname(body.nickname).slice(0, 60), password: body.password };
}

export async function handleApi(request: Request): Promise<Response> {
  const session = new Session(request);
  let response: Response;
  try {
    const url = new URL(request.url);
    const origin = request.headers.get("origin");
    if (request.method !== "GET" && origin && new URL(origin).host !== (request.headers.get("host") ?? url.host)) {
      throw new ApiProblem(403, "INVALID_INPUT", "Requests from other sites are not accepted.");
    }
    const route = ROUTES[`${request.method} ${url.pathname}`];
    if (!route) throw new ApiProblem(404, "NOT_FOUND", "No such API route.");
    response = await route(request, session);
  } catch (error) {
    response = routeError(error);
  }
  for (const value of session.cookies) response.headers.append("Set-Cookie", value);
  return response;
}
