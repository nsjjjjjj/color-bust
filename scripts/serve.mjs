/**
 * Serves the Vercel build with its API on one local address.
 *
 *   npm run build:vercel && npx vercel env run -- node scripts/serve.mjs [port]
 *
 * It talks to the real database.
 */
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import server from "../server-dist/api.mjs";

const root = fileURLToPath(new URL("../dist-vercel/", import.meta.url));
const port = Number(process.argv[2] ?? 4173);
const types = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml",
  ".png": "image/png", ".woff2": "font/woff2", ".wav": "audio/wav", ".m4a": "audio/mp4",
  ".webmanifest": "application/manifest+json",
};

createServer(async (incoming, outgoing) => {
  const url = new URL(incoming.url, `http://localhost:${port}`);
  if (url.pathname.startsWith("/api/")) {
    const body = ["GET", "HEAD"].includes(incoming.method) ? undefined : Buffer.concat(await incoming.toArray());
    const answer = await server.fetch(new Request(url, { method: incoming.method, headers: incoming.headers, body }));
    outgoing.writeHead(answer.status, { "content-type": "application/json", "set-cookie": answer.headers.getSetCookie() });
    outgoing.end(Buffer.from(await answer.arrayBuffer()));
    return;
  }
  const wanted = normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.[/\\])+/, "");
  const path = join(root, wanted === "/" ? "index.html" : wanted);
  const file = (await readFile(path).catch(() => null)) ?? (await readFile(join(root, "index.html")));
  outgoing.writeHead(200, { "content-type": types[extname(path)] ?? "text/html; charset=utf-8" });
  outgoing.end(file);
}).listen(port, "127.0.0.1", () => console.log(`http://localhost:${port}`));
