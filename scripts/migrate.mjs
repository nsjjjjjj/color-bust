/**
 * Applies supabase/migrations in order. Every file is safe to run again.
 *
 *   npx vercel env run -- node scripts/migrate.mjs
 *
 * `vercel env run` hands the database address to this process only, so it is
 * never written to a file.
 */
import { readdir, readFile } from "node:fs/promises";
import postgres from "postgres";

const url = new URL(process.env.POSTGRES_URL_NON_POOLING ?? "");
url.search = "";
const sql = postgres(url.href, { ssl: "require", max: 1, onnotice: () => undefined });
const folder = new URL("../supabase/migrations/", import.meta.url);
for (const name of (await readdir(folder)).filter((file) => file.endsWith(".sql")).sort()) {
  await sql.begin(async (step) => step.unsafe(await readFile(new URL(name, folder), "utf8")));
  console.log("applied", name);
}
await sql.end();
