import { createHash } from "node:crypto";
import { ApiProblem } from "./api";
import { sql } from "./db";
import { nicknameKey } from "../account-rules";

/**
 * Accounts are Supabase Auth users. Players sign in with a nickname, and Supabase
 * wants an email, so each nickname maps to an address that cannot receive mail.
 * Tokens stay in cookies the page's scripts cannot read.
 */
export type Player = { id: string; nickname: string };
type Tokens = { access_token: string; refresh_token: string; expires_in: number };
/** app_metadata can only be written by this server, user_metadata also by the player. */
type AuthUser = { id: string; app_metadata?: { nickname?: unknown } };

const ACCESS = "meltdown_access";
const REFRESH = "meltdown_refresh";
const REFRESH_SECONDS = 60 * 60 * 24 * 90;

function emailFor(nickname: string): string {
  const digest = createHash("sha256").update(nicknameKey(nickname)).digest("hex").slice(0, 40);
  return `${digest}@players.meltdown.invalid`;
}

async function supabase(
  path: string,
  init: { method?: string; key?: string; bearer?: string; body?: unknown } = {},
): Promise<Response> {
  const url = process.env.SUPABASE_URL;
  const key = init.key ?? process.env.SUPABASE_ANON_KEY;
  if (!url || !key) throw new Error("Supabase settings are missing.");
  return fetch(`${url}/auth/v1${path}`, {
    method: init.method ?? "GET",
    headers: {
      apikey: key,
      Authorization: `Bearer ${init.bearer ?? key}`,
      ...(init.body === undefined ? {} : { "Content-Type": "application/json" }),
    },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    signal: AbortSignal.timeout(8_000),
  });
}

function cookie(name: string, value: string, maxAge: number): string {
  return `${name}=${value}; Path=/api; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Lax`;
}

export function readCookie(request: Request, name: string): string | null {
  for (const part of (request.headers.get("cookie") ?? "").split(";")) {
    const at = part.indexOf("=");
    if (at > 0 && part.slice(0, at).trim() === name) return part.slice(at + 1).trim() || null;
  }
  return null;
}

/** The signed-in player of one request, and the cookies its answer has to set. */
export class Session {
  readonly cookies: string[] = [];

  constructor(private readonly request: Request) {}

  async player(): Promise<Player | null> {
    const access = readCookie(this.request, ACCESS);
    const known = access ? await this.userOf(access) : null;
    if (known) return playerOf(known);

    const tokens = await this.refresh();
    return tokens && playerOf(tokens.user);
  }

  private async refresh(): Promise<(Tokens & { user: AuthUser }) | null> {
    const refresh = readCookie(this.request, REFRESH);
    if (!refresh) return null;
    const response = await supabase("/token?grant_type=refresh_token", {
      method: "POST",
      body: { refresh_token: refresh },
    });
    if (response.status >= 500 || response.status === 429) throw new Error(`Session refresh failed: ${response.status}`);
    if (!response.ok) {
      this.forget();
      return null;
    }
    const tokens = (await response.json()) as Tokens & { user: AuthUser };
    this.remember(tokens);
    return tokens;
  }

  /** The player the page believes to be; see playerHeader on the client. */
  async require(): Promise<Player> {
    const player = await this.player();
    if (!player || this.request.headers.get("x-player") !== player.id) {
      throw new ApiProblem(401, "AUTH_REQUIRED", "로그인이 필요합니다.");
    }
    return player;
  }

  async signUp(nickname: string, password: string): Promise<Player> {
    const response = await supabase("/admin/users", {
      method: "POST",
      key: process.env.SUPABASE_SERVICE_ROLE_KEY ?? "",
      body: { email: emailFor(nickname), password, email_confirm: true, app_metadata: { nickname } },
    });
    if (!response.ok) {
      const problem = (await response.json().catch(() => ({}))) as { error_code?: string };
      if (problem.error_code === "email_exists") {
        throw new ApiProblem(409, "NICKNAME_TAKEN", "이미 쓰고 있는 닉네임입니다.");
      }
      if (problem.error_code === "weak_password") {
        throw new ApiProblem(400, "INVALID_INPUT", "더 어려운 비밀번호를 써 주세요.");
      }
      throw new Error(`Account creation failed: ${response.status} ${problem.error_code ?? ""}`);
    }
    return this.signIn(nickname, password);
  }

  async signIn(nickname: string, password: string): Promise<Player> {
    const response = await supabase("/token?grant_type=password", {
      method: "POST",
      body: { email: emailFor(nickname), password },
    });
    if (response.status === 400) {
      throw new ApiProblem(401, "WRONG_LOGIN", "닉네임이나 비밀번호가 맞지 않습니다.");
    }
    if (response.status === 429) {
      throw new ApiProblem(429, "TOO_MANY_REQUESTS", "요청이 너무 많습니다. 잠시 뒤 다시 시도하세요.");
    }
    if (!response.ok) throw new Error(`Sign-in failed: ${response.status}`);
    const tokens = (await response.json()) as Tokens & { user: AuthUser };
    this.remember(tokens);
    return playerOf(tokens.user);
  }

  async signOut(): Promise<void> {
    try {
      const access = readCookie(this.request, ACCESS);
      const end = (bearer: string) => supabase("/logout?scope=local", { method: "POST", bearer });
      // An expired access token cannot end the session, so a fresh one does.
      if (!access || !(await end(access)).ok) {
        const tokens = await this.refresh();
        if (tokens) await end(tokens.access_token);
      }
    } finally {
      this.forget();
    }
  }

  private async userOf(access: string): Promise<AuthUser | null> {
    const response = await supabase("/user", { bearer: access });
    if (response.ok) return (await response.json()) as AuthUser;
    if (response.status >= 500 || response.status === 429) throw new Error(`Session check failed: ${response.status}`);
    return null;
  }

  private remember(tokens: Tokens): void {
    this.cookies.splice(0, Infinity,
      cookie(ACCESS, tokens.access_token, tokens.expires_in),
      cookie(REFRESH, tokens.refresh_token, REFRESH_SECONDS));
  }

  private forget(): void {
    this.cookies.splice(0, Infinity, cookie(ACCESS, "", 0), cookie(REFRESH, "", 0));
  }
}

/** Makes sure the game's own row exists, also after a sign-up that broke off halfway. */
async function playerOf(user: AuthUser): Promise<Player> {
  const nickname = user.app_metadata?.nickname;
  if (typeof nickname !== "string") throw new ApiProblem(401, "AUTH_REQUIRED", "로그인이 필요합니다.");
  await sql()`insert into game.players (id, nickname) values (${user.id}, ${nickname}) on conflict (id) do nothing`;
  return { id: user.id, nickname };
}
