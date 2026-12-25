import { createHash } from "node:crypto";
import { ApiProblem } from "./api";
import { sql } from "./db";

/** Counts a request against a limit and rejects it once the window is full. */
export async function throttle(
  parts: readonly string[],
  limit: number,
  windowSeconds: number,
): Promise<void> {
  const key = createHash("sha256").update(parts.join("\n")).digest("hex");
  const [row] = await sql()<{ hits: number }[]>`
    insert into game.throttle as t (key) values (${key})
    on conflict (key) do update set
      hits = case when t.window_start < now() - make_interval(secs => ${windowSeconds}) then 1 else t.hits + 1 end,
      window_start = case when t.window_start < now() - make_interval(secs => ${windowSeconds}) then now() else t.window_start end
    returning hits`;
  if (row.hits > limit) {
    throw new ApiProblem(429, "TOO_MANY_REQUESTS", "요청이 너무 많습니다. 잠시 뒤 다시 시도하세요.");
  }
}

export async function forgetOldCounters(): Promise<void> {
  await sql()`delete from game.throttle where window_start < now() - interval '1 day'`;
}

/** Vercel sets this header itself, so a caller cannot fake it. */
export function callerAddress(request: Request): string {
  return request.headers.get("x-real-ip") ?? "unknown";
}
