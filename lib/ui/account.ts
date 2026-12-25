import type { ApiErrorResponse, MeResponse, NicknameResponse, UserProfile } from "../server/contracts";

export type Account = { user: UserProfile; progress: unknown };

/**
 * Says whose data a request is about. The cookie alone cannot: another tab may
 * have signed in to a different account since.
 */
export function playerHeader(playerId: string): Record<string, string> {
  return { "X-Player": playerId };
}

async function ask(path: string, body?: unknown): Promise<Account | null> {
  const response = await fetch(path, body === undefined
    ? { credentials: "same-origin" }
    : {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
  const answer = (await response.json().catch(() => null)) as MeResponse | ApiErrorResponse | null;
  if (!response.ok || !answer || "error" in answer) {
    // 4xx messages are written for players; anything else is a server fault.
    const known = answer && "error" in answer && response.status < 500 ? answer.error.message : null;
    throw new Error(known ?? "서버에 연결하지 못했습니다. 잠시 뒤 다시 시도하세요.");
  }
  return answer.user && { user: answer.user, progress: answer.progress };
}

export const loadAccount = () => ask("/api/me");
export const logIn = (nickname: string, password: string) => ask("/api/auth/login", { nickname, password });
export const signUp = (nickname: string, password: string) => ask("/api/auth/signup", { nickname, password });
export const logOut = () => ask("/api/auth/logout", {});

/** Null when the server could not say; signing up settles it then. */
export async function isNicknameFree(nickname: string, signal: AbortSignal): Promise<boolean | null> {
  const response = await fetch(`/api/nickname?name=${encodeURIComponent(nickname)}`, { signal }).catch(() => null);
  if (!response?.ok) return null;
  return ((await response.json().catch(() => null)) as NicknameResponse | null)?.free ?? null;
}
